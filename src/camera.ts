import * as THREE from 'three';
import type { Ride } from './ride';

const { lerp, clamp } = THREE.MathUtils;
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
// Where the two cameras behind it stand is the vehicle's own (Kind.views). Its wheels: how far down the lower half of the
// screen the back wheels sit (1 is its bottom edge). The vehicle goes low in the picture and the horizon under the middle,
// so the mountains and the sky get the larger part of it.
// the shake: a spring the size of a head on a neck (about 5 a second), knocked by the wheels and by crashes
const SHAKE_K = 990, SHAKE_C = 17;
const _want = new THREE.Vector3(), _at = new THREE.Vector3(), _seat = new THREE.Vector3();

/** Chase camera with mouse orbit that drifts back behind the car, plus a hood view. */
export class ChaseCam {
  mode = 0;
  private yaw = 0;
  private pos = new THREE.Vector3();
  // how far round the mouse has turned it: less than 0 is to the right, in every camera
  private orbitYaw = 0;
  private orbitPitch = 0;
  private dragging = false;
  /** the finger that turns it (the others may be on the thumbs' controls), and where it was (px) */
  private finger = -1; private fx = 0; private fy = 0;
  private taken = false;
  /** on foot (walker.ts) the mouse turns the head and not this camera: rad to the right, and down */
  look: ((right: number, down: number) => void) | null = null;
  private idle = 0;
  private zoom = 1;
  private first = true;
  private tilt = 0;
  // the look: how far up it points, how far round towards the road ahead, and how high the skyline stands (three
  // directions, looked at in turn)
  private pitch = 0;
  private lead = 0;
  private sky = [0, 0, 0];
  private skyAt = 0;
  // the shake: the hardest knock from a wheel (m/s) and from the body since the last frame, and the spring
  private knock = 0;
  private crash = 0;
  private offY = 0; private velY = 0; private offX = 0; private velX = 0; private way = 0;

  constructor(readonly camera: THREE.PerspectiveCamera, dom: HTMLElement) {
    dom.addEventListener('pointerdown', (e) => {
      if (e.pointerType === 'touch') {
        if (this.finger >= 0 && !e.isPrimary) return; // (one is enough)
        this.finger = e.pointerId; this.fx = e.clientX; this.fy = e.clientY;
      }
      this.dragging = true;
      if (!this.taken) dom.setPointerCapture(e.pointerId);
    });
    const up = (e: PointerEvent) => {
      if (e.pointerType === 'touch') { if (e.pointerId !== this.finger) return; this.finger = -1; }
      this.dragging = false; this.idle = 0;
    };
    dom.addEventListener('pointerup', up);
    dom.addEventListener('pointercancel', up);
    dom.addEventListener('pointermove', (e) => {
      let mx = e.movementX, my = e.movementY;
      if (e.pointerType === 'touch') { // (a phone's browser counts movementX in dots of its own)
        if (e.pointerId !== this.finger) return;
        mx = e.clientX - this.fx; my = e.clientY - this.fy; this.fx = e.clientX; this.fy = e.clientY;
      }
      if (!this.dragging || this.taken) return;
      if (this.look) return this.look(mx * 0.005, my * 0.004);
      this.orbitYaw -= mx * 0.006;
      if (this.mode !== 2) this.orbitYaw = wrap(this.orbitYaw); // (outside, once round is back where it was)
      this.orbitPitch = THREE.MathUtils.clamp(this.orbitPitch + my * 0.004, -0.25, 0.9);
    });
    // the mouse is taken (in the driver's seat the head only turns so far)
    dom.addEventListener('mousemove', (e) => {
      if (!this.taken) return;
      if (this.look) return this.look(e.movementX * 0.0025, e.movementY * 0.0022);
      const by = e.movementX * 0.003;
      this.orbitYaw = this.mode === 2 ? clamp(this.orbitYaw - by, -Math.PI, Math.PI) : wrap(this.orbitYaw - by);
      this.orbitPitch = clamp(this.orbitPitch + e.movementY * 0.002, -0.25, 0.9);
      this.idle = 0;
    });
    dom.addEventListener('wheel', (e) => { if (!this.look) this.zoom = THREE.MathUtils.clamp(this.zoom * (1 + Math.sign(e.deltaY) * 0.1), 0.6, 2.2); }, { passive: true });
  }

  /** the mouse is taken or given back (display.ts). While it is, it turns the camera with no button held; holding one keeps
   *  the view from drifting back, and so does standing still. */
  mouse(on: boolean) { this.taken = on; this.dragging = false; this.idle = 0; }

  /** the next frame starts afresh behind it (another vehicle, or somewhere else) */
  cut() { this.first = true; }

  /** the same, looking straight ahead again */
  ahead() { this.orbitYaw = this.orbitPitch = 0; this.cut(); }

  cycle() { this.mode = (this.mode + 1) % 3; this.first = true; this.orbitYaw = wrap(this.orbitYaw); }

  // somewhere else to look from for a while (the arrival at the lake): it swings round the jeep to get there, and back
  private stagePos = new THREE.Vector3();
  private stageAt = new THREE.Vector3();
  private staged = false;
  private stageK = 0;
  private stageSecs = 5;
  private stageLow = 2;
  /** secs: how long it takes to get there; low: how near the ground it may come (m) */
  stage(pos: THREE.Vector3 | null, at?: THREE.Vector3, secs = 5, low = 2) {
    this.staged = !!pos;
    if (pos && at) { this.stagePos.copy(pos); this.stageAt.copy(at); this.stageSecs = secs; this.stageLow = low; }
  }
  /** how far it still is from the stage to behind the jeep: 1 on the stage, 0 there */
  get swing() { return this.stageK; }
  /** what it follows stands somewhere else at once, and is seen there just as it was here: the stage comes along (from and to: where
   *  it was and is, and which way it faced and faces) */
  carry(from: THREE.Vector3, was: number, to: THREE.Vector3, yaw: number) {
    const c = Math.cos(yaw - was), s = Math.sin(yaw - was);
    for (const p of [this.stagePos, this.stageAt]) { p.sub(from); p.set(p.x * c + p.z * s, p.y, p.z * c - p.x * s).add(to); }
    this.cut();
  }
  /** the same on foot, from your eyes and back to them, round `middle` (after Walker.see) */
  fromEyes(dt: number, middle: THREE.Vector3, groundAt: (x: number, z: number) => number) { this.toStage(dt, middle, groundAt, 0); }
  private toStage(dt: number, j: THREE.Vector3, groundAt: (x: number, z: number) => number, least = 4) {
    this.stageK = this.staged ? Math.min(1, this.stageK + dt / this.stageSecs) : Math.max(0, this.stageK - dt / 2.2);
    if (this.stageK === 0) return;
    const cam = this.camera, k = this.stageK * this.stageK * (3 - 2 * this.stageK), a = cam.position, b = this.stagePos;
    const ra = Math.hypot(a.x - j.x, a.z - j.z), rb = Math.hypot(b.x - j.x, b.z - j.z), wa = Math.atan2(a.x - j.x, a.z - j.z), wb = Math.atan2(b.x - j.x, b.z - j.z);
    // (looking past the jeep all the way: from what it was looking at to what it will)
    cam.getWorldDirection(_at).multiplyScalar(ra + 30).add(a).lerp(this.stageAt, k);
    const w = wa + wrap(wb - wa) * k, r = lerp(Math.max(ra, least), rb, k);
    a.set(j.x + Math.sin(w) * r, lerp(a.y, b.y, k), j.z + Math.cos(w) * r);
    a.y = Math.max(a.y, groundAt(a.x, a.z) + lerp(1.1, this.stageLow, k));
    cam.up.set(0, 1, 0);
    cam.lookAt(_at);
    cam.fov += (46 - cam.fov) * k;
    cam.updateProjectionMatrix();
  }

  /** after each step of the physics (a knock lasts only a step or two, so once a frame would miss most of them) */
  feel(jeep: Ride, dt: number) {
    for (const w of jeep.phys.wheels) if (w.contact) this.knock = Math.max(this.knock, (w.prevLen - w.len) / dt);
    this.crash = Math.max(this.crash, jeep.phys.crash);
  }

  private shake(dt: number, jeep: Ride) {
    const push = Math.min(5, Math.max(0, this.knock - 0.6)) * 24;
    if (this.crash > 1) {
      const k = Math.min(12, this.crash) * 0.13;
      this.velY -= k; this.velX += (Math.random() < 0.5 ? -1 : 1) * k * 0.6;
    }
    this.knock = this.crash = 0;
    for (let left = Math.min(dt, 0.1); left > 0; left -= 0.008) {
      const h = Math.min(left, 0.008);
      this.velY += (-SHAKE_K * this.offY - SHAKE_C * this.velY - push) * h; this.offY += this.velY * h;
      this.velX += (-SHAKE_K * this.offX - SHAKE_C * this.velX) * h; this.offX += this.velX * h;
    }
    // loose ground: a fine tremble that quickens with the speed
    let loose = 0;
    for (const w of jeep.phys.wheels) if (w.contact && w.g.water < 0.3) loose += ((w.g.road ? w.g.dirt : 0.8) * (w.g.lies ? 1 - w.g.lies.ice - 0.6 * w.g.lies.snow - 0.4 * w.g.lies.mud + 0.8 * w.g.lies.stones : 1)) / 4;
    this.way = (this.way + jeep.speed * dt) % 1000;
    const a = loose * Math.min(1, jeep.speed / 16) * 0.01, d = this.way;
    return [this.offX + a * (Math.sin(d * 1.9) + Math.sin(d * 3.1 + 1)), this.offY + a * (Math.sin(d * 2.3 + 2) + Math.sin(d * 3.7))];
  }

  /**
   * groundAt: the ground with the road on it; landAt: the bare land (quicker). ahead: the way to the road some
   * distance ahead (a yaw), or null off the road. view: 0..1, a big view is opening: stand back and look up a little.
   */
  update(dt: number, jeep: Ride, groundAt: (x: number, z: number) => number, landAt: (x: number, z: number) => number, ahead: number | null = null, view = 0) {
    const cam = this.camera;
    const sp = jeep.speed;
    const [sx, sy] = this.shake(dt, jeep);

    if (!this.dragging && !(this.taken && sp < 2)) {
      this.idle += dt;
      if (this.idle > 1.5) {
        const k = Math.min(1, dt * 1.8);
        this.orbitYaw *= 1 - k;
        this.orbitPitch *= 1 - k;
      }
    }
    const near = this.mode === 2 ? 0.12 : 0.4;
    if (cam.near !== near) { cam.near = near; cam.updateProjectionMatrix(); }

    if (this.mode === 2) {
      // the driver's seat: the dash, the wheel turning, the bonnet ahead, the head rolling
      // and pitching with the body
      const { at: [ex, ey, ez], to: [tx, ty, tz] } = jeep.kind.eye, p = _seat.set(ex + sx * 0.5, ey + sy * 0.5, ez), from = jeep.head ?? jeep.group;
      from.localToWorld(p);
      const t = _at.set(tx + this.orbitYaw * 8, ty - this.orbitPitch * 6, tz);
      from.localToWorld(t);
      cam.position.copy(p);
      cam.up.set(0, 1, 0).applyQuaternion(from.quaternion);
      cam.lookAt(t);
      cam.up.set(0, 1, 0);
      if (cam.fov !== 70) { cam.fov = 70; cam.updateProjectionMatrix(); }
      this.toStage(dt, jeep.pos, groundAt);
      return;
    }

    // follow the direction of travel when moving forward, the heading otherwise
    let target = jeep.yaw;
    if (jeep.forwardSpeed > 2) target = Math.atan2(jeep.vel.x, jeep.vel.z);
    this.yaw += wrap(target - this.yaw) * Math.min(1, dt * (this.first ? 100 : 3.2));

    const m = jeep.kind.views[this.mode];
    const dist = (m.dist + sp * 0.05) * this.zoom * (1 + 0.14 * view);
    const yaw = this.yaw + this.orbitYaw;
    const pitch = 0.18 + this.orbitPitch;
    const want = _want.set(
      jeep.pos.x - Math.sin(yaw) * Math.cos(pitch) * dist,
      jeep.pos.y + m.height * this.zoom + Math.sin(pitch) * dist * 0.6,
      jeep.pos.z - Math.cos(yaw) * Math.cos(pitch) * dist,
    );
    // on a mountainside it leans with the slope: from lower down looking up a climb, from higher up looking down one
    // (not on the road, which climbs 0.177 at its steepest)
    const g = jeep.phys.ground, up = -(g.x * Math.sin(yaw) + g.z * Math.cos(yaw)) / Math.max(g.y, 0.35);
    const tilt = Math.sign(up) * Math.min(1.3, Math.max(0, Math.abs(up) - 0.18));
    this.tilt += (tilt - this.tilt) * Math.min(1, dt * (this.first ? 100 : 2));
    want.y -= this.tilt * dist * 0.9;
    const jump = this.first;
    if (jump) { this.pos.copy(want); this.first = false; }
    this.pos.lerp(want, Math.min(1, dt * 7));
    const floor = groundAt(this.pos.x, this.pos.z) + 1.1;
    if (this.pos.y < floor) this.pos.y = floor;
    // no ridge between it and the jeep
    for (const f of [0.3, 0.55, 0.8]) {
      const land = landAt(lerp(this.pos.x, jeep.pos.x, f), lerp(this.pos.z, jeep.pos.z, f)) + 0.5;
      const over = land - lerp(this.pos.y, jeep.pos.y + m.look, f);
      if (over > 0) this.pos.y += Math.min(over / (1 - f), 12);
    }

    const fov = 52 + Math.min(11, sp * 0.36);
    if (Math.abs(cam.fov - fov) > 0.05) { cam.fov += (fov - cam.fov) * (jump ? 1 : Math.min(1, dt * 3)); cam.updateProjectionMatrix(); }

    // --- where it looks. Round: at the jeep, and part of the way to where the road goes next, so a bend opens up
    // before the jeep turns into it. (Not while the mouse has turned the camera.)
    const free = 1 - Math.min(1, Math.abs(this.orbitYaw) * 1.6);
    const lead = ahead === null ? 0 : clamp(wrap(ahead - this.yaw) * 0.42, -0.3, 0.3);
    this.lead += (lead - this.lead) * (jump ? 1 : Math.min(1, dt * 2.2));
    const dx = jeep.pos.x - this.pos.x, dz = jeep.pos.z - this.pos.z, flat = Math.max(2.5, Math.hypot(dx, dz));
    const round = Math.atan2(dx, dz) + this.lead * free;
    // Up: as far as keeps the wheels where they belong near the foot of the screen, and further, if there is room,
    // where the skyline stands high
    const half = Math.tan(THREE.MathUtils.degToRad(cam.fov) / 2), down = Math.atan2(this.pos.y - jeep.pos.y, flat - 1.5);
    for (let i = jump ? 3 : 1; i-- > 0;) {
      const k = (this.skyAt = (this.skyAt + 1) % 3), a = round + (k - 1) * 0.35;
      let top = -0.3;
      for (let q = 70; q < 6000; q *= 1.17) top = Math.max(top, (landAt(this.pos.x + Math.sin(a) * q, this.pos.z + Math.cos(a) * q) - this.pos.y) / q);
      this.sky[k] += (Math.atan(top) - this.sky[k]) * (jump ? 1 : Math.min(1, dt * 6));
    }
    const low = Math.atan(half * (m.wheels + 0.03 * view)) - down, most = Math.atan(half * 0.93) - down;
    const high = Math.max(...this.sky) - Math.atan(half * 0.7);
    const look = this.orbitPitch > 0.02 ? low : clamp(high, low, Math.max(low, most));
    this.pitch += (look - this.pitch) * (jump ? 1 : Math.min(1, dt * 5));

    cam.position.set(this.pos.x + sx * Math.cos(round), this.pos.y + sy, this.pos.z - sx * Math.sin(round));
    cam.lookAt(_at.set(Math.sin(round), Math.tan(this.pitch + sy * 0.05), Math.cos(round)).add(cam.position));
    if (Math.abs(sx) > 1e-4) cam.rotateZ(sx * 0.12);
    this.toStage(dt, jeep.pos, groundAt);
  }
}
