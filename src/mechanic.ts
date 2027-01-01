// You, changing a wheel: where you stand or crouch, where you look, and what each of your hands does, seen with your own
// eyes. It is the motorcycle's rider (rider.ts) without the helmet, and with hands of its own (hands.ts): you see your sleeves
// and your gloves, the ground sees a whole person's shadow.
//
// flat.ts says every frame where to be (`stand`) and what the hands do (`bar`, `flat`, `pinch`; nothing said: they hang), each
// under a name. While the name is the same the place may move and you move with it; under a new name you go over to it, in a time
// that is given. So a step of the work only says what it is like, not how it is reached. The fingers have a time of their own:
// a hand opens on its way to a thing and closes on it when it is there, one finger a little after the other.
// All places are in the frame of the work.
import * as THREE from 'three';
import { GRIPS, Hand as Glove, NUT_AT, NUT_TO, PALM, type GripName } from './hands';
import { FORE, Pose, Rider, UPPER } from './rider';

const { clamp, lerp } = THREE.MathUtils;
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const ease = (k: number) => { k = clamp(k, 0, 1); return k * k * (3 - 2 * k); };
/** how far below the eyes the shoulders are, how far out, and how far an arm reaches (to the wrist; rider.ts) */
const DROP = 0.26, WIDE = 0.185, REACH = 0.54;
/** how wide you see (degrees, up and down) */
const FOV = 66;
/** a stride (m) */
const STRIDE = 0.72;

/** how thick the bars are for which there is a grip (their radius; wheeltools.ts) */
const THICK = { brace: 0.0088, lever: 0.0145, plug: 0.0115 };
type Bar = keyof typeof THICK;

type Hold = { name: string; kind: 'rest' | 'bar' | 'flat' | 'pinch'; grip: GripName; p: THREE.Vector3; a: THREE.Vector3; b: THREE.Vector3; round: number };
interface Hand { want: Hold; told: boolean; name: string; since: number; secs: number; from: Place; now: Place; fingers: Fingers }
interface Place { p: THREE.Vector3; q: THREE.Quaternion }
/** the fingers on their way from one grip to another. wide: they open first */
interface Fingers { to: GripName; from: number[][]; now: number[][]; since: number; secs: number; wide: boolean }
const place = (): Place => ({ p: V(), q: new THREE.Quaternion() });
const fingers = (): Fingers => ({ to: 'rest', from: GRIPS.rest.map((l) => l.slice()), now: GRIPS.rest.map((l) => l.slice()), since: 9, secs: 0.3, wide: false });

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
  private hands: Hand[] = [0, 1].map(() => ({ want: { name: 'rest', kind: 'rest' as const, grip: 'rest' as const, p: V(), a: V(), b: V(), round: 0 }, told: false, name: 'rest', since: 1, secs: 0.3, from: place(), now: place(), fingers: fingers() }));
  private gloves: Glove[];
  private arms = V(WIDE, 1.2, 0);
  /** which way the elbows point: to where the hands need them */
  private elbows = [V(0.65, -0.75, -0.2), V(-0.65, -0.75, -0.2)];
  /** how far you bend over to what your hands are at (m) */
  private lean = 0;
  private leanV = 0;
  /** where the eyes are and where they look, in the world */
  readonly eye = V();
  readonly ahead = V(0, 0, 1);
  /** by how much a hand could not reach what it should hold (m), at worst: for the tests */
  short = 0;

  constructor(private rider: Rider, leather: THREE.Material, private work: THREE.Object3D, private floor: (x: number, z: number) => number, private step: () => void) {
    this.group = rider.group;
    this.gloves = [new Glove(1, leather), new Glove(-1, leather)];
    for (const g of this.gloves) this.group.add(g.mesh);
    rider.inside(true);
  }

  get x() { return this.at.x; }
  get z() { return this.at.z; }
  // for the others, who see you from outside (together/): how high the eyes are over the feet; where those are; and the way to what you look at (in the world)
  get height() { return this.high; }
  feet(to: THREE.Vector3) { return to.copy(this.at).applyMatrix4(this.work.matrixWorld); }
  get facing() { const d = _p.copy(this.look).sub(this.at).transformDirection(this.work.matrixWorld); return d.x * d.x + d.z * d.z > 1e-4 ? Math.atan2(d.x, d.z) : this.body; }

  /** a new job: you are there at once */
  begin(x: number, z: number, h: number, look: THREE.Vector3) {
    this.look.copy(look); // (first: `look` may be anybody's vector)
    this.name = ''; this.free.set(0, 0); this.pace = this.lean = this.leanV = this.short = 0;
    for (const o of [this.was, this.to]) { o.x = x; o.z = z; o.h = h; }
    this.at.set(x, this.floor(x, z), z); this.high = h;
    for (const h of this.hands) { h.name = h.want.name = 'rest'; h.want.kind = h.want.grip = 'rest'; h.since = 9; h.told = false; h.fingers = fingers(); }
    this.turn(0);
  }

  /** be there, with your eyes h (m) over the ground, and look at `look` */
  stand(name: string, x: number, z: number, h: number, look: THREE.Vector3, secs = 0.7) {
    if (name !== this.name) { this.name = name; this.since = 0; this.secs = secs; this.was.x = this.at.x; this.was.z = this.at.z; this.was.h = this.high; }
    this.to.x = x; this.to.z = z; this.to.h = h; this.look.copy(look);
  }
  private tell(i: number, name: string, kind: Hold['kind'], grip: GripName, p: THREE.Vector3, a: THREE.Vector3, b: THREE.Vector3 | null, secs: number, round = 0) {
    const h = this.hands[i], w = h.want;
    h.told = true; w.name = name; w.kind = kind; w.grip = grip; w.p.copy(p); w.a.copy(a); if (b) w.b.copy(b); else w.b.set(0, 0, 0); w.round = round;
    if (name !== h.name) h.secs = secs;
  }
  /** hand i (0 left, 1 right) round a bar at p. x: along the bar, to the left of the back of the hand (away from the left thumb, along the right one).
   *  It takes hold from where the arm comes, or with its fingers to `on` */
  bar(i: number, name: string, grip: Bar, p: THREE.Vector3, x: THREE.Vector3, secs = 0.28, on: THREE.Vector3 | null = null) { this.tell(i, name, 'bar', grip, p, x, on, secs); }
  /** hand i with its palm on a surface at p that faces `out`, its fingers to `on` */
  flat(i: number, name: string, grip: GripName, p: THREE.Vector3, out: THREE.Vector3, on: THREE.Vector3, secs = 0.28) { this.tell(i, name, 'flat', grip, p, out, on, secs); }
  /** the fingertips of hand i round a nut whose middle is at p and which looks `out` towards you; the hand comes from the side where `from` points,
   *  turned on by `round` about the nut (rad). grip: 'nut', or 'let' when it lets go of it */
  pinch(i: number, name: string, grip: 'nut' | 'let', p: THREE.Vector3, out: THREE.Vector3, from: THREE.Vector3, secs = 0.13, round = 0) { this.tell(i, name, 'pinch', grip, p, out, from, secs, round); }
  /** where something in a hand is just now (`at` in the left hand's own frame, or mirrored in the right one's), and how the hand is turned: in the frame of the work */
  held(i: number, at: readonly number[], p: THREE.Vector3, q: THREE.Quaternion) {
    const n = this.hands[i].now;
    p.set(i ? -at[0] : at[0], at[1], at[2]).applyQuaternion(n.q).add(n.p).applyQuaternion(this.group.quaternion).add(this.group.position); q.copy(this.group.quaternion).multiply(n.q);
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
      if (!hand.told) { w.name = 'rest'; w.kind = w.grip = 'rest'; }
      hand.told = false;
      if (w.name !== hand.name) { hand.name = w.name; hand.since = 0; if (w.kind === 'rest') hand.secs = 0.35; hand.from.p.copy(now.p); hand.from.q.copy(now.q); }
      hand.since += dt;
      S.set(s * WIDE, h - DROP, -0.05);
      if (w.kind === 'rest') {
        const swing = Math.min(1, this.pace) * 0.12 * Math.sin(this.steps * Math.PI) * s;
        _p.set(s * 0.21, h - 0.7 + Math.abs(swing) * 0.3, 0.16 + swing);
        _y.set(s * 0.85, 0.5, 0.1).normalize(); this.ease(s, _y, _z.set(0, -0.45, 0.9), 0.2);
        basis(_y, _z);
      } else {
        _p.copy(w.p).sub(at).applyQuaternion(back);
        if (w.kind === 'bar') {
          const X = _x.copy(w.a).applyQuaternion(back).normalize(), Z = w.b.lengthSq() ? _z.copy(w.b).applyQuaternion(back) : _z.subVectors(_p, S);
          Z.addScaledVector(X, -Z.dot(X)).normalize();
          const Y = _y.crossVectors(Z, X);
          basis(Y, Z);
          // (the bar lies against the palm)
          _p.addScaledVector(Y, THICK[w.grip as Bar] - PALM);
        } else if (w.kind === 'flat') {
          const Y = _y.copy(w.a).applyQuaternion(back).normalize();
          this.ease(s, Y, _z.copy(w.b).applyQuaternion(back), 0.35);
          basis(Y, _z);
          _p.addScaledVector(Y, -PALM);
        } else {
          // the nut's own axis, and the way the hand comes over it: here, and in the hand
          const o = _y.copy(w.a).applyQuaternion(back).normalize(), f = _z.copy(w.b).applyQuaternion(back); f.addScaledVector(o, -f.dot(o)).normalize();
          _q2.setFromRotationMatrix(_mat.makeBasis(o, f, _x.crossVectors(o, f)));
          _q2.premultiply(_q3.setFromAxisAngle(o, w.round)).multiply(NUT_Q);
          _p.sub(_w.set(s * NUT_AT[0], NUT_AT[1], NUT_AT[2]).applyQuaternion(_q2));
        }
      }
      // over to it from where it was, a little back from things on the way
      const k = ease(hand.since / hand.secs);
      now.p.lerpVectors(hand.from.p, _p, k);
      now.p.addScaledVector(_z.subVectors(S, now.p).normalize(), 0.045 * Math.sin(Math.PI * k));
      now.q.copy(hand.from.q).slerp(_q2, k);
      this.pose.hand[i].copy(now.p); this.pose.palm[i].copy(now.q);
      this.close(hand, dt);
      // the elbow goes behind the hand, so that the wrist is bent as little as may be; but not into your ribs, nor high up
      const e = this.elbows[i]; _w.set(0, 0, -1.4).applyQuaternion(now.q).add(_z.set(s * 0.33, -0.38, -0.1));
      _w.set(s * Math.max(s * _w.x, -0.05), Math.min(_w.y, 0.35), _w.z).normalize();
      e.lerp(_w, 1 - Math.exp(-dt * 12));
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
    for (const i of [0, 1]) p.elbow[i].copy(this.elbows[i]);
    this.rider.draw(p, this.arms);
    for (const i of [0, 1] as const) this.gloves[i].draw(p.hand[i], p.palm[i], this.hands[i].fingers.now, this.rider.fore[i]);
  }

  /** a hand that lies on something at _p, its back to y and its fingers to z, turns on it to where its arm comes from: until its wrist is
   *  bent sideways by no more than `most` (rad) */
  private ease(s: number, y: THREE.Vector3, z: THREE.Vector3, most: number) {
    z.addScaledVector(y, -z.dot(y)).normalize();
    // (the elbow, as it would be: down, and out to the side)
    const root = _x.set(s * this.arms.x, this.arms.y, this.arms.z), way = _w.subVectors(_p, root), d = clamp(way.length(), 0.1, UPPER + FORE - 0.01), a = (UPPER * UPPER - FORE * FORE + d * d) / (2 * d), side = _e.set(s * 0.65, -0.75, -0.2);
    way.normalize(); side.addScaledVector(way, -side.dot(way)).normalize();
    root.addScaledVector(way, a).addScaledVector(side, Math.sqrt(Math.max(0, UPPER * UPPER - a * a)));
    const from = _w.subVectors(_p, root); from.addScaledVector(y, -from.dot(y));
    if (from.lengthSq() < 1e-3) return;
    const turn = Math.atan2(_x.crossVectors(z, from).dot(y), z.dot(from));
    z.applyAxisAngle(y, Math.sign(turn) * clamp(Math.abs(turn) - most, 0, 1.1));
  }

  /** the fingers go from the grip they had to the one that is wanted */
  private close({ want, secs, name, since, fingers: f }: Hand, dt: number) {
    if (want.grip !== f.to) {
      for (let d = 0; d < 5; d++) for (let j = 0; j < 5; j++) f.from[d][j] = f.now[d][j];
      f.to = want.grip; f.since = 0;
      // (a hand that is already there only moves its fingers)
      f.wide = want.name === name && since < 0.05 && want.kind === 'bar'; f.secs = since < 0.05 ? secs : 0.09;
    }
    f.since += dt;
    const u = f.since / f.secs, goal = GRIPS[f.to];
    for (let d = 0; d < 5; d++) {
      const e = ease(f.wide ? (u - 0.5 - 0.09 * d) / 0.62 : u - 0.05 * d), wide = f.wide ? ease(u / 0.5) : 0;
      for (let j = 0; j < 5; j++) { const from = lerp(f.from[d][j], GRIPS.wide[d][j], wide); f.now[d][j] = lerp(from, goal[d][j], e); }
    }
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

const ACROSS = V(1, 0, 0), UP = V(0, 1, 0), _s = V(), _p = V(), _x = V(), _y = V(), _z = V(), _w = V(), _e = V(), _mat = new THREE.Matrix4();
/** from the frame of a nut in the fingers (x: out of it towards you, y: to where the hand comes from) to the hand's */
const NUT_Q = (() => { const o = V(...NUT_TO).negate(), f = V(0, 0.03, -0.072).sub(V(...NUT_AT)); f.x = 0; f.addScaledVector(o, -f.dot(o)).normalize(); return new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(o, f, V().crossVectors(o, f))).invert(); })();
const _q = new THREE.Quaternion(), _q1 = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _q3 = new THREE.Quaternion();
/** how far down you can look with the head turned by `a`, and the shoulder stays below the picture (rad; half of FOV, and its thickness) */
const low = (a: number) => 0.82 - Math.atan((WIDE * Math.sin(a) - 0.05 * Math.cos(a)) / DROP);
/** the hand whose back faces y and whose fingers go to z (as nearly as may be), into _q2 */
function basis(y: THREE.Vector3, z: THREE.Vector3) {
  y.normalize(); z.addScaledVector(y, -z.dot(y)).normalize();
  _q2.setFromRotationMatrix(_mat.makeBasis(_x.crossVectors(y, z), y, z));
}
