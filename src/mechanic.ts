// You, changing a wheel: where you stand or crouch, where you look, and what each of your hands does, seen with your own
// eyes. It is the motorcycle's rider (rider.ts) without the helmet: you see your sleeves and your gloves, the ground
// sees a whole person's shadow.
//
// flat.ts says every frame where to be (`stand`) and what the hands do (`bar`, `flat`; nothing said: they hang), each under a
// name. While the name is the same the place may move and you move with it; under a new name you go over to it, in a time that
// is given. So a step of the work only says what it is like, not how it is reached. All places are in the frame of the work.
import * as THREE from 'three';
import { Pose, Rider } from './rider';

const { clamp, lerp } = THREE.MathUtils;
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const ease = (k: number) => { k = clamp(k, 0, 1); return k * k * (3 - 2 * k); };
/** how far below the eyes the shoulders are, how far out, and how far an arm reaches (to the wrist; rider.ts) */
const DROP = 0.26, WIDE = 0.185, REACH = 0.54;
/** how wide you see (degrees, up and down) */
const FOV = 66;
/** a stride (m) */
const STRIDE = 0.72;

type Hold = { name: string; kind: 'rest' | 'bar' | 'flat'; p: THREE.Vector3; a: THREE.Vector3; b: THREE.Vector3; round: number };
interface Hand { want: Hold; told: boolean; name: string; since: number; secs: number; from: Grip; now: Grip }
interface Grip { p: THREE.Vector3; q: THREE.Quaternion; open: number }
const grip = (): Grip => ({ p: V(), q: new THREE.Quaternion(), open: 0.4 });

export class Mechanic {
  readonly group: THREE.Group;
  private pose = new Pose();
  // where the feet are and how high the eyes are over them; on the way there from `was`
  private at = V();
  private high = 1.5;
  private was = { x: 0, z: 0, h: 1.5 };
  private to = { x: 0, z: 0, h: 1.5 };
  private look = V();
  private name = '';
  private since = 0;
  private secs = 1;
  /** how fast it walks (m/s), how many steps it has taken */
  private pace = 0;
  private steps = 0;
  private age = 0;
  // which way the eyes and the body are turned (in the world; the body comes after)
  private yaw = 0; private yawV = 0; private pitch = 0; private pitchV = 0; private body = 0; private bodyV = 0;
  private free = new THREE.Vector2();
  private idle = 9;
  private hands: Hand[] = [0, 1].map(() => ({ want: { name: 'rest', kind: 'rest' as const, p: V(), a: V(), b: V(), round: 0 }, told: false, name: 'rest', since: 1, secs: 0.3, from: grip(), now: grip() }));
  private arms = V(WIDE, 1.2, 0);
  /** how far you bend over to what your hands are at (m) */
  private lean = 0;
  private leanV = 0;
  /** where the eyes are and where they look, in the world */
  readonly eye = V();
  readonly ahead = V(0, 0, 1);
  /** by how much a hand could not reach what it should hold (m), at worst: for the tests */
  short = 0;

  constructor(private rider: Rider, private work: THREE.Object3D, private floor: (x: number, z: number) => number, private step: () => void) {
    this.group = rider.group;
    rider.inside(true);
  }

  get x() { return this.at.x; }
  get z() { return this.at.z; }

  /** a new job: you are there at once */
  begin(x: number, z: number, h: number, look: THREE.Vector3) {
    this.look.copy(look); // (first: `look` may be anybody's vector)
    this.name = ''; this.free.set(0, 0); this.pace = this.lean = this.leanV = this.short = 0;
    for (const o of [this.was, this.to]) { o.x = x; o.z = z; o.h = h; }
    this.at.set(x, this.floor(x, z), z); this.high = h;
    for (const h of this.hands) { h.name = h.want.name = 'rest'; h.want.kind = 'rest'; h.since = 9; h.told = false; }
    this.turn(0);
  }

  /** be there, with your eyes h (m) over the ground, and look at `look` */
  stand(name: string, x: number, z: number, h: number, look: THREE.Vector3, secs = 0.7) {
    if (name !== this.name) { this.name = name; this.since = 0; this.secs = secs; this.was.x = this.at.x; this.was.z = this.at.z; this.was.h = this.high; }
    this.to.x = x; this.to.z = z; this.to.h = h; this.look.copy(look);
  }
  private tell(i: number, name: string, kind: Hold['kind'], p: THREE.Vector3, a: THREE.Vector3, b: THREE.Vector3 | null, secs: number, round = 0) {
    const h = this.hands[i], w = h.want;
    h.told = true; w.name = name; w.kind = kind; w.p.copy(p); w.a.copy(a); if (b) w.b.copy(b); else w.b.set(0, 0, 0); w.round = round;
    if (name !== h.name) h.secs = secs;
  }
  /** hand i (0 left, 1 right) round a bar at p. x: along the bar, to the left of the back of the hand (away from the left thumb, along the right one).
   *  It takes hold from where the arm comes, or with its fingers to `on`; and is then turned by `round` about the bar (rad) */
  bar(i: number, name: string, p: THREE.Vector3, x: THREE.Vector3, secs = 0.28, round = 0, on: THREE.Vector3 | null = null) { this.tell(i, name, 'bar', p, x, on, secs, round); }
  /** hand i open on a surface at p that faces `out`, its fingers to `on` */
  flat(i: number, name: string, p: THREE.Vector3, out: THREE.Vector3, on: THREE.Vector3, secs = 0.28) { this.tell(i, name, 'flat', p, out, on, secs); }
  /** where a hand is just now, and which way (in the frame of the work): for what it carries */
  held(i: number, p: THREE.Vector3, q: THREE.Quaternion) {
    const n = this.hands[i].now;
    p.copy(n.p).applyQuaternion(this.group.quaternion).add(this.group.position); q.copy(this.group.quaternion).multiply(n.q);
  }

  /** the mouse turns the head a little (rad to the right, and down) */
  peer(right: number, down: number) { this.free.x = clamp(this.free.x - right, -1, 1); this.free.y = clamp(this.free.y - down, -0.6, 0.9); this.idle = 0; }

  /** once a frame, when all has been said */
  update(dt: number) {
    this.age += dt; this.since += dt;
    const { at, was, to, group } = this, e = ease(this.since / this.secs), x = lerp(was.x, to.x, e), z = lerp(was.z, to.z, e), way = Math.hypot(x - at.x, z - at.z);
    this.pace += (Math.min(3, way / Math.max(dt, 1e-3)) - this.pace) * Math.min(1, dt * 7);
    const before = Math.floor(this.steps);
    this.steps += way / STRIDE;
    if (Math.floor(this.steps) > before && this.pace > 0.5) this.step();
    this.high = lerp(was.h, to.h, e);
    at.set(x, this.floor(x, z), z);
    this.turn(dt);

    // the body stands upright, however the ground lies
    group.position.copy(at);
    group.quaternion.copy(this.work.quaternion).invert().multiply(_q.setFromAxisAngle(UP, this.body));
    const back = _q1.copy(group.quaternion).invert(), h = this.high, S = _s;

    // --- the hands
    let far = 0;
    for (const i of [0, 1] as const) {
      const hand = this.hands[i], w = hand.want, s = i ? -1 : 1, now = hand.now;
      if (!hand.told) { w.name = 'rest'; w.kind = 'rest'; }
      hand.told = false;
      if (w.name !== hand.name) { hand.name = w.name; hand.since = 0; if (w.kind === 'rest') hand.secs = 0.35; hand.from.p.copy(now.p); hand.from.q.copy(now.q); hand.from.open = now.open; }
      hand.since += dt;
      S.set(s * WIDE, h - DROP, -0.05);
      let open = 0;
      if (w.kind === 'rest') {
        const swing = Math.min(1, this.pace) * 0.12 * Math.sin(this.steps * Math.PI) * s;
        _p.set(s * 0.21, h - 0.7 + Math.abs(swing) * 0.3, 0.16 + swing); open = 0.35;
        basis(_y.set(s * 0.85, 0.5, 0.1), _z.set(0, -0.45, 0.9));
      } else {
        _p.copy(w.p).sub(at).applyQuaternion(back);
        if (w.kind === 'bar') {
          const X = _x.copy(w.a).applyQuaternion(back).normalize(), Z = w.b.lengthSq() ? _z.copy(w.b).applyQuaternion(back) : _z.subVectors(_p, S);
          Z.addScaledVector(X, -Z.dot(X)).normalize();
          basis(_y.crossVectors(Z, X), Z);
          if (w.round) _q2.multiply(_q3.setFromAxisAngle(ACROSS, w.round));
        } else {
          const Y = _y.copy(w.a).applyQuaternion(back).normalize();
          basis(Y, _z.copy(w.b).applyQuaternion(back)); open = 1;
          _p.addScaledVector(Y, -0.008);
        }
      }
      // over to it from where it was, a little back from things on the way
      const k = ease(hand.since / hand.secs);
      now.p.lerpVectors(hand.from.p, _p, k);
      now.p.addScaledVector(_z.subVectors(S, now.p).normalize(), 0.045 * Math.sin(Math.PI * k));
      now.q.copy(hand.from.q).slerp(_q2, k);
      now.open = lerp(hand.from.open, open, k);
      this.pose.hand[i].copy(now.p); this.pose.palm[i].copy(now.q); this.rider.open[i] = now.open;
      far = Math.max(far, _w.set(0, 0.03, -0.072).applyQuaternion(now.q).add(now.p).distanceTo(S) - REACH);
    }
    // what is too far away for the arms you bend over to, head and shoulders
    this.short = Math.max(this.short, far - 0.39);
    for (let left = dt; left > 1e-4; left -= 0.012) { const h = Math.min(left, 0.012); this.leanV += (100 * (clamp(far, 0, 0.32) - this.lean) - 20 * this.leanV) * h; this.lean += this.leanV * h; }
    this.arms.set(WIDE, h - DROP - this.lean * 0.45, -0.05 + this.lean * 0.95);

    // --- the rest of the body, for its shadow
    const low = clamp((1.5 - h) / 0.75, 0, 1), bow = lerp(0.1, 0.8, low), p = this.pose, stride = Math.min(1, this.pace / 1.5) * 0.24 * Math.sin(this.steps * Math.PI);
    p.hip.set(0, Math.max(0.22, h - 0.72 * Math.cos(bow)), -0.74 * Math.sin(bow));
    p.bend = bow * 0.5; p.back.setFromAxisAngle(ACROSS, bow - p.bend * 0.5); p.head.setFromAxisAngle(ACROSS, 0.4 * low);
    p.feet(0.11 + 0.05 * low, 0.095, p.hip.z * (1 - low) + low * (p.hip.z + 0.24), 0, 0.2).points([0.65, -0.75, -0.2], [0.3, 0.1, 1]);
    p.foot[0].z += stride; p.foot[1].z -= stride;
    this.rider.draw(p, this.arms);
  }

  /** the eyes turn to what they look at, as a head does: gently off, and gently home */
  private turn(dt: number) {
    const { work, eye } = this, busy = Math.min(1, this.pace / 1.4), a = this.steps * Math.PI;
    eye.copy(this.at).applyMatrix4(work.matrixWorld);
    eye.y += this.high - this.lean * 0.45 - 0.018 * busy * Math.cos(2 * a);
    const side = 0.012 * busy * Math.sin(a);
    eye.x += Math.cos(this.yaw) * side + Math.sin(this.body) * this.lean * 0.95; eye.z += Math.cos(this.body) * this.lean * 0.95 - Math.sin(this.yaw) * side;
    const d = _p.copy(this.look).applyMatrix4(work.matrixWorld).sub(eye), yaw = Math.atan2(d.x, d.z), pitch = Math.atan2(d.y, Math.hypot(d.x, d.z));
    if (dt === 0) { this.yaw = this.body = yaw; this.pitch = pitch; this.yawV = this.pitchV = this.bodyV = 0; return; }
    const near = (from: number, a: number) => from + Math.atan2(Math.sin(a - from), Math.cos(a - from));
    for (let left = dt; left > 1e-4; left -= 0.012) {
      const h = Math.min(left, 0.012);
      this.yawV += (81 * (near(this.yaw, yaw) - this.yaw) - 18 * this.yawV) * h; this.yaw += this.yawV * h;
      this.pitchV += (81 * (pitch - this.pitch) - 18 * this.pitchV) * h; this.pitch += this.pitchV * h;
      this.bodyV += (49 * (near(this.body, yaw) - this.body) - 14 * this.bodyV) * h; this.body += this.bodyV * h;
    }
    // (the mouse has let go of it for a while: back to the work)
    this.idle += dt;
    if (this.idle > 1.5) this.free.multiplyScalar(Math.exp(-dt * 1.6));
    const up = this.up;
    this.ahead.set(Math.sin(this.yaw + this.free.x) * Math.cos(up), Math.sin(up), Math.cos(this.yaw + this.free.x) * Math.cos(up));
  }
  /** how far up they look (rad). Turned aside by the mouse the head comes up: else you would look at the end of your own sleeve */
  private get up() {
    const most = low(Math.abs(this.free.x)) + Math.max(0, -this.pitch - low(0));
    return clamp(Math.max(this.pitch + this.free.y, -most) + 0.004 * Math.sin(this.age * 1.6), -1.5, 1.2);
  }

  /** the camera is your eyes */
  see(camera: THREE.PerspectiveCamera) {
    camera.position.copy(this.eye);
    camera.rotation.set(this.up, this.yaw + this.free.x + Math.PI, 0, 'YXZ');
    if (camera.near !== 0.1 || camera.fov !== FOV) { camera.near = 0.1; camera.fov = FOV; camera.updateProjectionMatrix(); }
    camera.updateMatrixWorld();
  }
}

const ACROSS = V(1, 0, 0), UP = V(0, 1, 0), _s = V(), _p = V(), _x = V(), _y = V(), _z = V(), _w = V(), _mat = new THREE.Matrix4();
const _q = new THREE.Quaternion(), _q1 = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _q3 = new THREE.Quaternion();
/** how far down you can look with the head turned by `a`, and the shoulder stays below the picture (rad; half of FOV, and its thickness) */
const low = (a: number) => 0.82 - Math.atan((WIDE * Math.sin(a) - 0.05 * Math.cos(a)) / DROP);
/** the hand whose back faces y and whose fingers go to z (as nearly as may be), into _q2 */
function basis(y: THREE.Vector3, z: THREE.Vector3) {
  y.normalize(); z.addScaledVector(y, -z.dot(y)).normalize();
  _q2.setFromRotationMatrix(_mat.makeBasis(_x.crossVectors(y, z), y, z));
}
