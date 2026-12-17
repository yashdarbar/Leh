// The 4x4: a procedural model plus an arcade vehicle model on the heightfield.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { clamp } from './noise';

export interface Ground {
  h: number;
  road: boolean;
  water: number; // water depth over the ground, 0 if dry
  dirt: number; // 0 tarmac .. 1 loose
}
export interface World {
  ground(x: number, z: number, out: Ground): Ground;
  altitude(y: number): number;
  collide(x: number, z: number, r: number, fn: (nx: number, nz: number, pen: number) => void): void;
  clampToMap(x: number, z: number): [number, number] | null;
}
export interface Controls { throttle: number; steer: number; handbrake: boolean }

const G = 9.81;
const WHEELBASE = 2.45;
const TRACK = 1.64;
const WR = 0.42;
const WHEELS: [number, number][] = [[TRACK / 2, 1.25], [-TRACK / 2, 1.25], [TRACK / 2, -1.2], [-TRACK / 2, -1.2]];

function tyreGeometry() {
  const prof = [[0.25, -0.15], [0.34, -0.165], [0.4, -0.145], [0.425, -0.09], [0.43, 0], [0.425, 0.09], [0.4, 0.145], [0.34, 0.165], [0.25, 0.15]];
  const g = new THREE.LatheGeometry(prof.map(([r, y]) => new THREE.Vector2(r, y)), 24);
  g.rotateZ(Math.PI / 2);
  return g;
}

export class Jeep {
  readonly group = new THREE.Group(); // position + yaw + terrain pitch/roll
  private body = new THREE.Group(); // extra sway from acceleration
  private wheelPivots: THREE.Group[] = [];
  private wheelSpins: THREE.Group[] = [];
  private wheelY = [0, 0, 0, 0];

  pos = new THREE.Vector3();
  vel = new THREE.Vector3();
  yaw = 0;
  yawRate = 0;
  steer = 0;
  onGround = true;
  pitch = 0;
  roll = 0;
  private bodyPitch = 0;
  private bodyPitchV = 0;
  private bodyRoll = 0;
  private bodyRollV = 0;
  private spin = 0;
  private lastAccel = 0;
  private lastLat = 0;

  // read by HUD / camera / effects
  speed = 0;
  forwardSpeed = 0;
  surface: Ground = { h: 0, road: true, water: 0, dirt: 0 };
  impact = 0;
  inWaterTime = 0;

  private g4: Ground[] = [0, 1, 2, 3].map(() => ({ h: 0, road: true, water: 0, dirt: 0 }));

  /** the headlamps' light on the ground (one spot between the two lamps: at any distance they light the same
   *  ground), and the lamps' and tail lights' own glow */
  readonly headlight = new THREE.SpotLight(0xfff0d8, 0, 200, 0.5, 0.55, 2);
  private lampMat!: THREE.MeshBasicMaterial;
  private tailMat!: THREE.MeshBasicMaterial;

  constructor() {
    this.buildModel();
    this.group.add(this.body);
    // low beams: a little below level, so the road ahead is bright and the far ground falls off
    this.headlight.position.set(0, 1.12, 2.1);
    this.headlight.target.position.set(0, -0.6, 26);
    this.body.add(this.headlight, this.headlight.target);
  }

  /** k: 0 off, 1 on (night). Lit lamps run hot so they bloom; the tail lights a deep red. */
  setLamps(k: number) {
    this.headlight.intensity = 1300 * k;
    this.lampMat.color.setRGB(1.0, 0.96, 0.85).multiplyScalar(1 + 24 * k);
    this.tailMat.color.set(0x9c1c14).lerp(new THREE.Color(0xff2412).multiplyScalar(5), k);
  }

  /** where the two headlamps are and which way they point, in world space */
  lampPose(a: THREE.Vector3, b: THREE.Vector3, dir: THREE.Vector3) {
    this.body.updateWorldMatrix(true, false);
    a.set(-0.58, 1.12, 2.06).applyMatrix4(this.body.matrixWorld);
    b.set(0.58, 1.12, 2.06).applyMatrix4(this.body.matrixWorld);
    dir.set(0, -0.023, 1).transformDirection(this.body.matrixWorld);
  }

  private buildModel() {
    const paint = new THREE.MeshPhongMaterial({ color: 0xb0302a, shininess: 60, specular: 0x444444 });
    const black = new THREE.MeshLambertMaterial({ color: 0x1e1e1e });
    const canvas = new THREE.MeshLambertMaterial({ color: 0x5b5544 });
    const steel = new THREE.MeshPhongMaterial({ color: 0x9a9a9a, shininess: 80 });
    const glass = new THREE.MeshPhongMaterial({ color: 0x1c2a36, shininess: 120, specular: 0x888888 });
    const lamp = (this.lampMat = new THREE.MeshBasicMaterial({ color: 0xfff4d8 }));
    const tail = (this.tailMat = new THREE.MeshBasicMaterial({ color: 0x9c1c14 }));
    const olive = new THREE.MeshLambertMaterial({ color: 0x4b5a2c });
    const orange = new THREE.MeshLambertMaterial({ color: 0xd76a26 });
    const B = this.body;
    const add = (geo: THREE.BufferGeometry, m: THREE.Material, x: number, y: number, z: number, rx = 0) => {
      const mesh = new THREE.Mesh(geo, m);
      mesh.position.set(x, y, z);
      mesh.rotation.x = rx;
      mesh.castShadow = true;
      B.add(mesh);
      return mesh;
    };
    const rb = (w: number, h: number, d: number, r = 0.08) => new RoundedBoxGeometry(w, h, d, 3, r);
    const box = (w: number, h: number, d: number) => new THREE.BoxGeometry(w, h, d);

    add(rb(1.74, 0.72, 3.7, 0.14), paint, 0, 0.98, 0.05);
    add(rb(1.64, 0.3, 1.3, 0.12), paint, 0, 1.42, 1.18);
    add(rb(1.4, 0.58, 0.1, 0.04), black, 0, 1.06, 1.92);
    for (let k = 0; k < 7; k++) add(box(0.06, 0.42, 0.04), steel, (k - 3) * 0.16, 1.08, 1.98);
    for (const sx of [-0.58, 0.58]) {
      add(new THREE.CylinderGeometry(0.14, 0.14, 0.08, 18), lamp, sx, 1.12, 1.97, Math.PI / 2);
      add(new THREE.TorusGeometry(0.15, 0.025, 6, 18), steel, sx, 1.12, 2.0);
      add(box(0.12, 0.1, 0.05), tail, sx * 1.25, 1.1, -1.84);
    }
    add(box(1.95, 0.2, 0.3), black, 0, 0.62, 1.98);
    add(box(1.9, 0.2, 0.26), black, 0, 0.62, -1.86);
    // bull bar
    for (const sx of [-0.45, 0.45]) add(new THREE.CylinderGeometry(0.035, 0.035, 0.7, 8), steel, sx, 0.92, 2.14);
    const bar = add(new THREE.CylinderGeometry(0.035, 0.035, 1.0, 8), steel, 0, 1.25, 2.14);
    bar.rotation.z = Math.PI / 2;
    // fender flares
    for (const [x, z] of WHEELS) add(rb(0.26, 0.2, 1.05, 0.08), black, Math.sign(x) * 0.9, 0.98, z);
    // windscreen
    const ws = new THREE.Group();
    ws.position.set(0, 1.55, 0.56);
    ws.rotation.x = -0.22;
    B.add(ws);
    const frame = new THREE.Mesh(rb(1.62, 0.68, 0.08, 0.04), paint);
    frame.position.y = 0.32;
    frame.castShadow = true;
    ws.add(frame);
    const gl = new THREE.Mesh(box(1.42, 0.5, 0.1), glass);
    gl.position.y = 0.34;
    ws.add(gl);
    // soft top with dark side windows
    add(rb(1.68, 0.88, 2.0, 0.16), canvas, 0, 1.86, -0.6);
    for (const sx of [-0.85, 0.85]) {
      add(box(0.02, 0.38, 0.75), glass, sx, 1.95, -0.2);
      add(box(0.02, 0.38, 0.6), glass, sx, 1.95, -1.05);
      add(box(0.08, 0.12, 0.2), black, sx * 1.08, 1.55, 0.6);
    }
    // roof rack with jerry cans, a duffel and a rolled tent
    add(box(1.5, 0.05, 1.7), black, 0, 2.34, -0.6);
    for (const sx of [-0.72, 0.72]) add(box(0.05, 0.12, 1.7), black, sx, 2.4, -0.6);
    add(rb(0.34, 0.46, 0.2, 0.04), olive, -0.45, 2.6, -1.2);
    add(rb(0.34, 0.46, 0.2, 0.04), olive, -0.45, 2.6, -0.95);
    add(rb(0.7, 0.34, 0.5, 0.15), orange, 0.25, 2.54, -1.1);
    const roll = add(new THREE.CylinderGeometry(0.17, 0.17, 1.2, 12), olive, 0.1, 2.52, -0.2);
    roll.rotation.z = Math.PI / 2;
    // spare wheel on the tailgate
    const spare = new THREE.Mesh(tyreGeometry(), black);
    spare.rotation.y = Math.PI / 2;
    spare.position.set(0, 1.18, -2.0);
    spare.castShadow = true;
    B.add(spare);
    add(new THREE.CylinderGeometry(0.24, 0.24, 0.1, 16), steel, 0, 1.18, -2.06, Math.PI / 2);
    add(rb(1.5, 0.3, 0.6, 0.06), black, 0, 0.66, 0.1);

    const tyre = tyreGeometry();
    const rim = new THREE.CylinderGeometry(0.25, 0.25, 0.22, 18).rotateZ(Math.PI / 2);
    const hub = new THREE.CylinderGeometry(0.08, 0.08, 0.26, 10).rotateZ(Math.PI / 2);
    const spoke = new THREE.BoxGeometry(0.06, 0.4, 0.06);
    const lug = new THREE.BoxGeometry(0.3, 0.07, 0.12);
    for (const [x, z] of WHEELS) {
      const pivot = new THREE.Group();
      pivot.position.set(x, WR, z);
      const sp = new THREE.Group();
      pivot.add(sp);
      const t = new THREE.Mesh(tyre, black);
      t.castShadow = true;
      sp.add(t, new THREE.Mesh(rim, steel), new THREE.Mesh(hub, black));
      for (let k = 0; k < 5; k++) {
        const s = new THREE.Mesh(spoke, steel);
        s.rotation.x = (k / 5) * Math.PI;
        s.position.x = Math.sign(x) * 0.08;
        sp.add(s);
      }
      // tread lugs so the spin is visible
      for (let k = 0; k < 18; k++) {
        const a = (k / 18) * Math.PI * 2;
        const l = new THREE.Mesh(lug, black);
        l.position.set(0, Math.cos(a) * 0.42, Math.sin(a) * 0.42);
        l.rotation.x = -a;
        sp.add(l);
      }
      this.group.add(pivot);
      this.wheelPivots.push(pivot);
      this.wheelSpins.push(sp);
    }
  }

  place(x: number, z: number, yaw: number, world: World) {
    this.pos.set(x, world.ground(x, z, this.surface).h, z);
    this.vel.set(0, 0, 0);
    this.yaw = yaw;
    this.yawRate = 0;
    this.steer = 0;
    this.onGround = true;
    this.inWaterTime = 0;
    this.sampleWheels(world);
    const [ps, rs] = this.slopes();
    this.pitch = -Math.atan(ps);
    this.roll = Math.atan(rs);
    this.syncObject();
  }

  private sampleWheels(world: World) {
    const c = Math.cos(this.yaw), s = Math.sin(this.yaw);
    for (let i = 0; i < 4; i++) {
      const [lx, lz] = WHEELS[i];
      world.ground(this.pos.x + lx * c + lz * s, this.pos.z - lx * s + lz * c, this.g4[i]);
    }
  }

  private slopes(): [number, number] {
    const h = this.g4.map((g) => g.h);
    return [((h[0] + h[1]) - (h[2] + h[3])) / 2 / 2.45, ((h[0] + h[2]) - (h[1] + h[3])) / 2 / TRACK];
  }

  step(dt: number, ctl: Controls, world: World) {
    const fx = Math.sin(this.yaw), fz = Math.cos(this.yaw);
    const sx = Math.cos(this.yaw), sz = -Math.sin(this.yaw);
    let vf = this.vel.x * fx + this.vel.z * fz;
    let vs = this.vel.x * sx + this.vel.z * sz;

    this.sampleWheels(world);
    world.ground(this.pos.x, this.pos.z, this.surface);
    const [pslope, rslope] = this.slopes();
    const onRoad = this.g4.filter((g) => g.road).length >= 2;
    const loose = onRoad ? Math.max(...this.g4.map((g) => g.dirt)) * 0.5 : 1;
    const water = this.surface.water;

    // steering: less lock at speed
    const maxSteer = 0.58 / (1 + Math.abs(vf) * 0.055);
    this.steer += (ctl.steer * maxSteer - this.steer) * Math.min(1, dt * 7);

    let accF = 0, accS = 0;
    if (this.onGround) {
      const sinP = pslope / Math.sqrt(1 + pslope * pslope);
      const sinR = rslope / Math.sqrt(1 + rslope * rslope);
      // thin air: the engine loses about a quarter of its power by the top of a pass
      const alt = world.altitude(this.pos.y);
      const power = 1 - 0.27 * clamp((alt - 3200) / 2200, 0, 1);
      const vmax = (onRoad ? 34 : 24) * (water > 0.3 ? 0.3 : 1);
      let drive = 0, brake = 0;
      if (ctl.throttle > 0) {
        if (vf < -0.5) brake = 1; else drive = ctl.throttle * 7.2 * power * Math.max(0, 1 - Math.pow(Math.max(0, vf) / vmax, 2));
      } else if (ctl.throttle < 0) {
        if (vf > 0.5) brake = 1; else drive = ctl.throttle * 4.5 * power * Math.max(0, 1 - Math.pow(Math.max(0, -vf) / 9, 2));
      }
      const rolling = (onRoad ? 0.25 : 0.7) + loose * 0.5 + water * 3.0;
      accF = drive - G * sinP - 0.0022 * vf * Math.abs(vf);
      const resist = rolling + brake * 11 + (ctl.handbrake ? 5 : 0);
      // resistance only ever slows the car, never reverses it
      const vNext = vf + accF * dt;
      const cut = resist * dt;
      vf = Math.abs(vNext) <= cut ? 0 : vNext - Math.sign(vNext) * cut;
      // hold on slopes when idle
      if (ctl.throttle === 0 && Math.abs(vf) < 0.4 && Math.abs(sinP) < 0.4) vf = 0;

      // lateral grip: sliding when asked for more than the tyres can give
      const grip = G * (onRoad ? 1.05 - loose * 0.25 : 0.72) * (ctl.handbrake ? 0.38 : 1) * (water > 0.3 ? 0.5 : 1);
      const latG = -G * sinR;
      const want = -vs / dt - latG;
      accS = latG + clamp(want, -grip, grip);
      vs += accS * dt;

      // yaw from the bicycle model, limited by grip
      let target = (vf * Math.tan(this.steer)) / WHEELBASE;
      const lim = (grip * 1.1) / Math.max(1, Math.abs(vf));
      target = clamp(target, -lim, lim);
      if (ctl.handbrake && Math.abs(vf) > 5) target *= 1.6;
      this.yawRate += (target - this.yawRate) * Math.min(1, dt * 9);
    } else {
      this.yawRate *= 1 - dt * 0.5;
    }
    this.yaw += this.yawRate * dt;
    this.lastAccel = accF;
    this.lastLat = vf * this.yawRate;

    // keep the world velocity: after the heading turns, the old direction of
    // travel shows up as sideways speed and the tyres pull it round next step
    const nfx = Math.sin(this.yaw), nfz = Math.cos(this.yaw);
    this.vel.x = fx * vf + sx * vs;
    this.vel.z = fz * vf + sz * vs;

    this.pos.x += this.vel.x * dt;
    this.pos.z += this.vel.z * dt;

    // collisions: three circles along the body
    this.impact = 0;
    for (const off of [1.25, 0, -1.2]) {
      const cx = this.pos.x + nfx * off, cz = this.pos.z + nfz * off;
      world.collide(cx, cz, 1.0, (nx, nz, pen) => {
        this.pos.x += nx * pen;
        this.pos.z += nz * pen;
        const vn = this.vel.x * nx + this.vel.z * nz;
        if (vn < 0) {
          this.vel.x -= nx * vn * 1.25;
          this.vel.z -= nz * vn * 1.25;
          this.vel.multiplyScalar(0.8);
          this.impact = Math.max(this.impact, -vn);
        }
      });
    }
    const clamped = world.clampToMap(this.pos.x, this.pos.z);
    if (clamped) { this.pos.x = clamped[0]; this.pos.z = clamped[1]; this.vel.multiplyScalar(0.5); }

    // vertical: follow the ground, leave it over crests, land with a thump
    this.sampleWheels(world);
    const hNew = (this.g4[0].h + this.g4[1].h + this.g4[2].h + this.g4[3].h) / 4;
    if (this.onGround) {
      const gvy = (hNew - this.pos.y) / dt;
      if (gvy < this.vel.y - G * dt - 2.2 && Math.hypot(this.vel.x, this.vel.z) > 7) {
        this.onGround = false;
        this.vel.y -= G * dt;
        this.pos.y += this.vel.y * dt;
      } else {
        this.vel.y = clamp(gvy, -30, 4);
        this.pos.y = hNew;
      }
    } else {
      this.vel.y -= G * dt;
      this.pos.y += this.vel.y * dt;
      if (this.pos.y <= hNew) {
        this.impact = Math.max(this.impact, -this.vel.y * 0.6);
        this.bodyPitchV += this.vel.y * 0.08;
        this.pos.y = hNew;
        this.vel.y = 0;
        this.onGround = true;
      }
    }

    // chassis follows the ground plane under the wheels
    const [ps2, rs2] = this.slopes();
    const k = Math.min(1, dt * (this.onGround ? 14 : 1.5));
    this.pitch += (-Math.atan(ps2) - this.pitch) * k;
    this.roll += (Math.atan(rs2) - this.roll) * k;

    this.speed = Math.hypot(this.vel.x, this.vel.z);
    this.forwardSpeed = this.vel.x * nfx + this.vel.z * nfz;
    this.spin += (this.forwardSpeed / WR) * dt;
    this.inWaterTime = water > 1.1 ? this.inWaterTime + dt : 0;

    // body sway: springs driven by acceleration and cornering
    const tp = clamp(-this.lastAccel * 0.012, -0.06, 0.06);
    const tr = clamp(this.lastLat * 0.009, -0.07, 0.07);
    this.bodyPitchV += ((tp - this.bodyPitch) * 120 - this.bodyPitchV * 12) * dt;
    this.bodyRollV += ((tr - this.bodyRoll) * 110 - this.bodyRollV * 11) * dt;
    this.bodyPitch += this.bodyPitchV * dt;
    this.bodyRoll += this.bodyRollV * dt;
    // road buzz off the tarmac
    const rough = (onRoad ? loose * 0.3 : 1) * Math.min(1, this.speed / 15);
    for (let i = 0; i < 4; i++) {
      const [lx, lz] = WHEELS[i];
      const plane = this.pos.y + lz * ps2 + lx * rs2;
      const target = clamp(this.g4[i].h - plane, -0.22, 0.2) + (Math.random() - 0.5) * 0.04 * rough;
      this.wheelY[i] += (target - this.wheelY[i]) * Math.min(1, dt * 20);
    }
  }

  syncObject() {
    this.group.position.copy(this.pos);
    this.group.rotation.set(this.pitch, this.yaw, this.roll, 'YXZ');
    this.body.rotation.set(this.bodyPitch, 0, this.bodyRoll);
    this.body.position.y = -Math.abs(this.bodyPitch) * 0.5;
    for (let i = 0; i < 4; i++) {
      const p = this.wheelPivots[i];
      p.position.y = WR + this.wheelY[i];
      p.rotation.y = i < 2 ? this.steer : 0;
      this.wheelSpins[i].rotation.x = this.spin;
    }
  }

  /** World positions of the rear tyre contact points (for dust). */
  rearContacts(out: THREE.Vector3[]) {
    for (let i = 0; i < 2; i++) {
      const [lx, lz] = WHEELS[i + 2];
      out[i].set(lx, 0.1, lz - 0.2);
      this.group.localToWorld(out[i]);
    }
    return out;
  }
}

/** Dust kicked up behind the wheels on gravel and dirt. */
export class Dust {
  readonly points: THREE.Points;
  private n = 220;
  private pos: Float32Array;
  private vel: Float32Array;
  private age: Float32Array;
  private life: Float32Array;
  private next = 0;
  private acc = 0;

  constructor() {
    this.pos = new Float32Array(this.n * 3);
    this.vel = new Float32Array(this.n * 3);
    this.age = new Float32Array(this.n).fill(99);
    this.life = new Float32Array(this.n).fill(1);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3));
    geo.setAttribute('aAge', new THREE.BufferAttribute(new Float32Array(this.n), 1));
    this.points = new THREE.Points(geo, new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      fog: true,
      uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, { uColor: { value: new THREE.Color(0xc8b493) } }]),
      vertexShader: /* glsl */ `
        attribute float aAge;
        varying float vA;
        #include <fog_pars_vertex>
        void main() {
          vA = aAge;
          vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
          gl_Position = projectionMatrix * mvPosition;
          gl_PointSize = (90.0 + aAge * 380.0) / -mvPosition.z;
          #include <fog_vertex>
        }`,
      fragmentShader: /* glsl */ `
        uniform vec3 uColor;
        varying float vA;
        #include <fog_pars_fragment>
        void main() {
          float d = length(gl_PointCoord - 0.5);
          float a = smoothstep(0.5, 0.1, d) * (1.0 - vA) * 0.32;
          if (a < 0.01) discard;
          gl_FragColor = vec4(uColor, a);
          #include <colorspace_fragment>
          #include <fog_fragment>
        }`,
    }));
    this.points.frustumCulled = false;
  }

  update(dt: number, emitters: THREE.Vector3[], rate: number, carVel: THREE.Vector3) {
    this.acc += rate * dt;
    while (this.acc > 1) {
      this.acc -= 1;
      const e = emitters[this.next & 1];
      const i = this.next++ % this.n;
      this.pos.set([e.x + (Math.random() - 0.5) * 0.4, e.y, e.z + (Math.random() - 0.5) * 0.4], i * 3);
      this.vel.set([carVel.x * 0.25 + (Math.random() - 0.5) * 1.6, 0.6 + Math.random() * 1.2, carVel.z * 0.25 + (Math.random() - 0.5) * 1.6], i * 3);
      this.age[i] = 0;
      this.life[i] = 1.2 + Math.random() * 1.4;
    }
    const ages = this.points.geometry.attributes.aAge as THREE.BufferAttribute;
    for (let i = 0; i < this.n; i++) {
      if (this.age[i] > this.life[i]) { ages.setX(i, 1); continue; }
      this.age[i] += dt;
      const d = 1 - dt * 1.4;
      this.vel[i * 3] *= d; this.vel[i * 3 + 1] *= d; this.vel[i * 3 + 2] *= d;
      this.pos[i * 3] += this.vel[i * 3] * dt;
      this.pos[i * 3 + 1] += this.vel[i * 3 + 1] * dt;
      this.pos[i * 3 + 2] += this.vel[i * 3 + 2] * dt;
      ages.setX(i, Math.min(1, this.age[i] / this.life[i]));
    }
    ages.needsUpdate = true;
    (this.points.geometry.attributes.position as THREE.BufferAttribute).needsUpdate = true;
  }
}
