// How a vehicle drives: one rigid body (mass, inertia, centre of mass) on four spring-damper wheels. Its numbers are its Spec.
//
// Each wheel casts a ray down its suspension leg onto the ground. The spring and damper push the body up at that
// corner, so pitch under braking, squat under power, roll in corners and the bounce over a crest all come out of
// the springs instead of being drawn on. Each tyre then makes a grip force from how fast its contact patch slides
// (it rises with the slip angle up to a peak and stays there), scaled by the load on that wheel and the surface under
// it, and capped by the friction circle.
//
// It is made to be driven with keys, which are all or nothing, so it keeps its line: a steering key never asks for more
// than the ground holds at that speed, and held all the way over it slows it down until the bend is made. A bend has
// first call on the grip and the brakes and the engine get what it leaves, the tail is held behind the front, and a bend
// alone never tips it over. Loose ground, snow and water still make the bends wider and the way to a stop longer. On a
// mountainside most of this fades out, and it is as it stands.
//
// The engine has a torque curve, an automatic five-speed box with a torque converter, engine braking, and loses
// power with altitude. Under ~2 m/s the tyres switch to a static-friction model so the jeep parks on a slope
// without creeping and steers like it is on rails at walking pace.
//
// It can go anywhere. Off the road a low gear pulls it up slopes no road would take, and past about 30 degrees the
// jeep is pressed onto the slope, a little more the steeper it gets: that gives the tyres the grip to climb and keeps
// it from tipping over backwards or sideways. In deep water it floats, and its wheels paddle it along.
//
// A tyre can lose its air (flat.ts says when): its wheel then rides lower, drags to its side and holds less.
//
// Body frame: +x left, +y up, +z forward; the model's origin is on the ground between the wheels.
import * as THREE from 'three';
import { clamp, lerp } from './noise';
import type { Lying } from './trail';

export interface Ground {
  h: number;
  road: boolean;
  water: number; // water depth over the ground, 0 if dry
  dirt: number; // 0 tarmac .. 1 loose
  lies?: Lying | null; // snow, ice, mud or broken stones on it (trail.ts)
}
/** how well a tyre holds on this ground */
export const gripOf = (g: Ground) => {
  const mu = g.road ? 1 - 0.28 * g.dirt : 0.78, l = g.lies;
  return l ? lerp(lerp(lerp(lerp(mu, 0.66, l.stones), 0.5, l.mud), 0.42, l.snow), 0.2, l.ice) : mu;
};
export interface World {
  ground(x: number, z: number, out: Ground): Ground;
  altitude(y: number): number;
  collide(x: number, z: number, r: number, fn: (nx: number, nz: number, pen: number) => void): void;
  clampToMap(x: number, z: number): [number, number] | null;
}
/** throttle: how far down the driver wants the pedal, 1 forwards .. -1 brake, then reverse. (A key is all or nothing: the foot takes its time) */
/** steer: a key, left 1 .. right -1. For one that steers by itself (balance.ts), bar: how far the front wheels are to be turned (rad), and
 *  wide: too fast for the bend that is asked for, 0..1 */
export interface Controls { throttle: number; steer: number; handbrake: boolean; bar?: number; wide?: number }

const G = 9.81;

/** Everything that makes one vehicle drive unlike another. The jeep's are below; the others keep theirs beside their models.
 *  All in metres, kilograms, newtons and seconds, in the body's frame. A pair is [front, rear] unless it says otherwise. */
export interface Spec {
  mass: number;
  /** the centre of mass, and how hard it is to turn about it: pitch, yaw, roll (kg m²) */
  com: [number, number, number]; inertia: [number, number, number];
  /** the wheels, x and z: front left, front right, rear left, rear right; the tyre's radius */
  wheels: [number, number][]; wr: number;
  /** suspension: the leg runs down from this height; its lengths (to the wheel's centre) at rest, let down, and at the bump stop */
  mount: number; rest: number; maxLen: number; bump: number;
  /** a wheel's spring, its damper going in and coming out, the bump stop; the anti-roll bars */
  spring: number; damp: [number, number]; stop: number; arb: [number, number];
  /** the front wheels' lock at a standstill (rad), and how much less of it there is per m/s */
  lock: [number, number];
  /** air drag, N per (m/s)² */
  air: number;
  /** afloat: water holds it up from `floor` and it sits `draft` deeper than that; its damping, the pull of its wheels, and the
   *  water's drag, along and sideways */
  floor: number; draft: number; dampFloat: number; paddle: number; wade: number; keel: number;
  /** gearbox: the forward gears (the first is low range, for the mountains), reverse, the final drive, what of the pull gets through */
  gears: number[]; reverse: number; final: number; eta: number;
  /** the engine: rpm at idle and at the limiter, its torque (Nm against rpm) and the most there is of it */
  idle: number; limit: number; curve: [number, number][]; peak: number;
  /** when the box changes, rpm: up (light foot, heavy foot), down, down for a kick (under this, if the gear below stays under that), into
   *  low range under, out of it over; and the rpm first gear's pull is judged by */
  up: [number, number]; down: number; kick: [number, number]; low: [number, number]; judge: number;
  /** in the highest gear you let it use, if it has more (gears.ts), the engine turns so fast and no faster (rpm) */
  held: number;
  /** the torque converter: how far it lets the engine run up over idle, and the rpm at which it has caught up */
  stall: [number, number];
  /** what the engine holds back with off the throttle: Nm, and more per rpm */
  drag: [number, number];
  /** points on the body that can touch the ground when it rolls or bottoms out */
  hull: [number, number, number][];
  /** the circles along the body that meet houses, trees and rocks: where, and how wide */
  circles: number[]; round: number;
}

/** the jeep: five forward gears and low range, a diesel */
export const JEEP: Spec = {
  mass: 1750, com: [0, 0.64, 0.03], inertia: [2900, 3100, 1150],
  wheels: [[0.82, 1.25], [-0.82, 1.25], [0.82, -1.2], [-0.82, -1.2]], wr: 0.42,
  mount: 0.58, rest: 0.255, maxLen: 0.36, bump: 0.03,
  spring: 40000, damp: [3000, 4500], stop: 260000,
  arb: [5500, 2800], // (front stiffer: it pushes a little wide before the tail goes)
  lock: [0.6, 0.05], air: 0.85,
  floor: 0.5, draft: 0.36, dampFloat: 2200, paddle: 9000, wade: 1500, keel: 2600,
  gears: [4.6, 3.0, 1.9, 1.35, 1.0, 0.78], reverse: 3.4, final: 6.6, eta: 0.85,
  idle: 850, limit: 4300, curve: [[0, 180], [1000, 230], [1500, 340], [2000, 380], [2800, 380], [3500, 340], [4000, 285], [4400, 200]], peak: 380,
  up: [2400, 3650], down: 1250, kick: [1900, 3300], low: [3600, 1500], judge: 2400, held: 3000, stall: [1300, 2150], drag: [18, 0.012],
  hull: [
    [0.9, 0.5, 2.05], [-0.9, 0.5, 2.05], [0.9, 0.5, -2.0], [-0.9, 0.5, -2.0],
    [0.86, 1.3, 2.05], [-0.86, 1.3, 2.05],
    [0.86, 2.15, 0.45], [-0.86, 2.15, 0.45], [0.86, 2.15, -1.6], [-0.86, 2.15, -1.6],
    [0.72, 2.5, -0.6], [-0.72, 2.5, -0.6], [0, 2.5, -0.6],
  ],
  circles: [1.3, 0, -1.25], round: 1.0,
};
/** a wheel's leg as the vehicle stands: mount to wheel centre */
export const standing = (s: Spec) => s.rest - (s.mass * G) / 4 / s.spring;

// the jeep's own, for its model and its flat tyres
export const WHEELS = JEEP.wheels, WR = JEEP.wr, MOUNT_Y = JEEP.mount, STATIC_LEN = standing(JEEP);
export const TRACK = 1.64;

/** how hard it holds back in the highest gear it may use, at most, in parts of g (enough for the steepest road, and a little over) */
const HOLD_BACK = 0.22;
const ROLL_K = 0.12; // tyre forces act this far up from the ground towards the centre of mass (less roll moment)
/** a flat tyre: how much lower its wheel rides (m) and how unevenly it rolls (m) */
export const SAG = 0.09, LUMP = 0.012;

function engineTorque(curve: [number, number][], rpm: number) {
  for (let i = 1; i < curve.length; i++) {
    if (rpm <= curve[i][0]) {
      const [r0, t0] = curve[i - 1], [r1, t1] = curve[i];
      return t0 + ((t1 - t0) * (rpm - r0)) / (r1 - r0);
    }
  }
  return curve[curve.length - 1][1];
}

// the driver's foot, per second (the second number: and so much more the further down the pedal is). The throttle is all the
// way down after 1.6 s. Let go of, it is half up in 0.4 s and all the way in 1.4, so tapping the key holds it part-way down.
// The brake is down in half a second. For the other pedal the foot is lifted at once
const GAS_DOWN = [0.45, 0.35], GAS_UP = [0.15, 1.8], BRAKE_DOWN = 2, BRAKE_UP = 5, LIFT = 8;
const foot = (now: number, want: number, down: number, up: number) => (want > now ? Math.min(want, now + down) : Math.max(want, now - up));

/** How it keeps its line. SIDE: a tyre holds this much better sideways than along, and never lets go of what it holds. TURN: how much of the
 *  ground's grip a steering key held down asks for (in parts of g), so the tyres always have some left. The wheel goes over at TO a second
 *  (1 is all the way), and back at BACK, so a tap turns it a little and holding it turns it all the way. EASE: held there at a speed that
 *  makes the bend wide, it takes the engine off and brakes this hard (1 is the whole pedal), and lets go with the key */
const SIDE = 1.35, TURN = 0.95, TO = [3.4, 2.2], BACK = 5.5, EASE = 0.4;

const smooth = (x: number, a: number, b: number) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

export interface WheelState {
  lx: number; lz: number; front: boolean;
  len: number; prevLen: number; contact: boolean;
  load: number; steer: number;
  /** spin angle and rate (rad, rad/s) for the model */
  spin: number; rate: number;
  /** how hard the tyre is sliding, m/s (skid marks, smoke, dust) */
  slip: number;
  /** how much of its air has gone, 0..1 (flat.ts) */
  flat: number;
  locked: boolean;
  g: Ground;
  hit: THREE.Vector3;
}

// scratch
const _f = new THREE.Vector3(), _s = new THREE.Vector3(), _n = new THREE.Vector3(), _p = new THREE.Vector3();
const _r = new THREE.Vector3(), _t = new THREE.Vector3(), _u = new THREE.Vector3(), _a = new THREE.Vector3(), _b = new THREE.Vector3();
const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _e = new THREE.Euler();

export class Vehicle {
  /** centre of mass, world */
  readonly x = new THREE.Vector3();
  readonly v = new THREE.Vector3();
  readonly q = new THREE.Quaternion();
  /** angular velocity, world */
  readonly w = new THREE.Vector3();
  readonly F = new THREE.Vector3();
  readonly T = new THREE.Vector3();
  readonly right = new THREE.Vector3(1, 0, 0);
  readonly up = new THREE.Vector3(0, 1, 0);
  readonly fwd = new THREE.Vector3(0, 0, 1);
  readonly ground = new THREE.Vector3(0, 1, 0); // the plane under the wheels

  readonly wheels: WheelState[];

  steer = 0;
  /** how far over the driver has the wheel, -1..1, and the grip under the front tyres, smoothed */
  private turned = 0;
  /** how much too fast it is for the bend the driver wants, 0..1 */
  private wide = 0;
  private grip = 1;
  /** -1 reverse, 0 low range, 1..5 */
  gear = 1;
  /** the highest gear it may use: all it has, unless you choose (gears.ts) */
  most = Infinity;
  rpm: number;
  /** the two pedals: how far each is down, 0..1 */
  throttle = 0;
  brake = 0;
  /** 0..1, for the brake lights */
  braking = 0;
  /** for the sound (sound.ts) and the camera's shake: how hard the engine pulls, 0..1 and a little over (below 0 it holds the jeep back), how
   *  hard the body hit something, m/s, and how fast it scrapes along the ground, m/s */
  load = 0;
  crash = 0;
  scrape = 0;
  /** how much of its weight the water carries, 0..1 */
  afloat = 0;
  /** more than 0 for one that is drawn lying on its side (balance.ts): how hard it scrapes to a stop, in parts of g */
  limp = 0;
  private shiftT = 0;
  /** how hard the wheels pushed the way the gear goes, N, a step ago */
  private push = 0;
  /** the slope it is on, smoothed */
  private lean = new THREE.Vector3(0, 1, 0);
  private hold = new THREE.Vector3();
  private lastGood = new THREE.Vector3();
  // from the Spec: the centre of mass, one over the inertia, a wheel's share of the mass, the springs as it stands, how far the
  // wheels are apart, along and across, and the lift of the water per metre and wheel
  private com: THREE.Vector3;
  private inv: THREE.Vector3;
  private share: number;
  readonly stand: number;
  private base: number;
  private track: number;
  private lift: number;

  constructor(readonly spec: Spec = JEEP) {
    const { mass, com, inertia: [ix, iy, iz], wheels: w } = spec;
    this.com = new THREE.Vector3(...com);
    this.inv = new THREE.Vector3(1 / ix, 1 / iy, 1 / iz);
    this.share = mass / 4;
    this.stand = standing(spec);
    this.base = w[0][1] - w[2][1];
    this.track = w[0][0] - w[1][0];
    this.lift = (mass * G) / 4 / spec.draft;
    this.rpm = spec.idle;
    this.wheels = w.map(([lx, lz], i) => ({
      lx, lz, front: i < 2, len: this.stand, prevLen: this.stand, contact: true, load: 0, steer: 0,
      spin: 0, rate: 0, slip: 0, flat: 0, locked: false, g: { h: 0, road: true, water: 0, dirt: 0 }, hit: new THREE.Vector3(),
    }));
  }

  /** the speed it holds when `most` is as high as it may go (m/s): no end to it in its last gear */
  get pace() {
    const S = this.spec;
    return this.most < S.gears.length - 1 ? ((S.held * Math.PI) / 30) * (S.wr / (S.gears[this.most] * S.final)) : Infinity;
  }

  get contacts() { let n = 0; for (const w of this.wheels) if (w.contact) n++; return n; }

  /** body point -> world */
  toWorld(bx: number, by: number, bz: number, out: THREE.Vector3) {
    return out.set(bx - this.com.x, by - this.com.y, bz - this.com.z).applyQuaternion(this.q).add(this.x);
  }
  /** where the model's origin is */
  origin(out: THREE.Vector3) { return this.toWorld(0, 0, 0, out); }

  place(x: number, z: number, yaw: number, world: World) {
    const g: Ground = { h: 0, road: true, water: 0, dirt: 0 };
    const c = Math.cos(yaw), s = Math.sin(yaw);
    let level = -Infinity;
    const h = this.spec.wheels.map(([lx, lz]) => {
      world.ground(x + lx * c + lz * s, z - lx * s + lz * c, g);
      if (g.water > 0) level = Math.max(level, g.h + g.water);
      return g.h;
    });
    const ps = ((h[0] + h[1]) - (h[2] + h[3])) / 2 / this.base;
    const rs = ((h[0] + h[2]) - (h[1] + h[3])) / 2 / this.track;
    this.q.setFromEuler(_e.set(-Math.atan(ps), yaw, Math.atan(rs), 'YXZ'));
    const y = Math.max((h[0] + h[1] + h[2] + h[3]) / 4, level - this.spec.floor - this.spec.draft); // (afloat, if it is deep there)
    this.x.copy(this.com).applyQuaternion(this.q).add(_p.set(x, y + 0.01, z));
    this.v.set(0, 0, 0);
    this.w.set(0, 0, 0);
    this.steer = this.turned = this.wide = 0;
    this.grip = gripOf(g);
    this.gear = 1;
    this.rpm = this.spec.idle;
    this.throttle = this.brake = this.push = 0;
    this.shiftT = 0;
    for (const w of this.wheels) { w.len = w.prevLen = this.stand; w.contact = true; w.rate = 0; w.slip = 0; }
    this.hold.copy(this.x);
    this.lastGood.copy(this.x);
    this.afloat = 0;
    this.axes();
    this.lean.copy(this.up);
  }

  private axes() {
    _m.makeRotationFromQuaternion(this.q);
    const e = _m.elements;
    this.right.set(e[0], e[1], e[2]);
    this.up.set(e[4], e[5], e[6]);
    this.fwd.set(e[8], e[9], e[10]);
  }

  private force(f: THREE.Vector3, p: THREE.Vector3) {
    this.F.add(f);
    _r.subVectors(p, this.x);
    this.T.add(_t.crossVectors(_r, f));
  }

  /** world inverse inertia times a world vector */
  private invI(vec: THREE.Vector3, out: THREE.Vector3) {
    _q.copy(this.q).invert();
    out.copy(vec).applyQuaternion(_q).multiply(this.inv).applyQuaternion(this.q);
    return out;
  }

  /** an impulse j (world) at point p */
  private impulse(j: THREE.Vector3, p: THREE.Vector3) {
    this.v.addScaledVector(j, 1 / this.spec.mass);
    _r.subVectors(p, this.x);
    this.w.add(this.invI(_t.crossVectors(_r, j), _u));
  }

  /** velocity of a world point on the body */
  private pointVel(p: THREE.Vector3, out: THREE.Vector3) {
    _r.subVectors(p, this.x);
    return out.crossVectors(this.w, _r).add(this.v);
  }

  step(dt: number, ctl: Controls, world: World) {
    this.axes();
    const { up, fwd, spec: S, share: M4 } = this;
    this.F.set(0, -S.mass * G, 0);
    this.T.set(0, 0, 0);
    this.crash = this.scrape = 0;
    const sp = Math.hypot(this.v.x, this.v.z);
    const vf = this.v.dot(fwd);

    // --- steering: never more than the ground holds at this speed, so the tyres don't slide; Ackermann on the front pair -----
    // (on a mountainside it is as it stands, a sideways slope takes its own share of the grip)
    const level = smooth(this.lean.y, 0.8, 0.92), side = lerp(1, SIDE, level);
    this.grip += (Math.min(gripOf(this.wheels[0].g), gripOf(this.wheels[1].g)) - this.grip) * Math.min(1, dt * 8);
    let wide = ctl.wide ?? 0;
    if (ctl.bar === undefined) {
      const back = ctl.steer * this.turned <= 0 && this.turned !== 0, by = (back ? BACK : lerp(TO[0], TO[1], smooth(sp, 6, 28))) * dt;
      this.turned = back ? this.turned - Math.sign(this.turned) * Math.min(Math.abs(this.turned), by) : clamp(ctl.steer, this.turned - by, this.turned + by);
      const most = S.lock[0] / (1 + Math.abs(vf) * S.lock[1]), can = Math.atan((this.base * TURN * this.grip * G) / Math.max(vf * vf, 1));
      this.steer = this.turned * Math.min(most, can);
      if (ctl.steer !== 0) wide = smooth(Math.abs(this.turned), 0.7, 1) * (1 - smooth(can / most, 0.35, 0.75));
    } else this.steer += (ctl.bar - this.steer) * Math.min(1, dt * 12);
    this.wide += ((vf > 0 ? wide * level : 0) - this.wide) * Math.min(1, dt * 7);
    const tanS = Math.tan(this.steer);
    for (const w of this.wheels) w.steer = w.front ? Math.atan((this.base * tanS) / (this.base - w.lx * tanS)) : 0;

    // --- pedals: S brakes until stopped, then reverses (and W the other way) ----------------
    const ask = Math.abs(ctl.throttle);
    let gas = 0, stop = 0;
    if (ctl.handbrake) stop = 1; // (Space: the brake, whatever else is held, and it never goes over into reverse)
    else if (ctl.throttle > 0) {
      if (this.gear < 0 && vf < -0.8) stop = ask;
      else { gas = ask; if (this.gear < 0) { this.gear = 1; this.throttle = 0; } }
    } else if (ctl.throttle < 0) {
      if (this.gear >= 0 && vf > 0.8) stop = ask;
      else { gas = ask; if (this.gear >= 0) { this.gear = -1; this.shiftT = 0; this.throttle = 0; } }
    }
    const dirSign = this.gear >= 0 ? 1 : -1, up1 = fwd.y * dirSign, off = gas === 0 && this.throttle < 0.05;
    // pulling away up a slope: until the engine pulls harder than the slope does, it is held on the brakes, or it would
    // roll back while the pedal goes down. (All the way down and still too weak: then it rolls)
    const weak = !off && stop === 0 && this.throttle < 0.97 && vf * dirSign < 0.1 && this.push < S.mass * G * up1;
    // parked: hold it on the brakes (an automatic's hill-hold)
    const parked = off ? sp < 0.45 && this.contacts >= (up.y < 0.9 ? 2 : 3) : weak && vf * dirSign > -0.95;
    if (weak && !parked) stop = 0.7;
    // on a mountainside it brakes by itself when you let go of the pedals, or it would run away down the slope
    if (gas === 0 && !parked && this.lean.y < 0.84 && (off || up1 < -0.2)) stop = Math.max(stop, 0.7);
    this.throttle = foot(this.throttle, gas, (GAS_DOWN[0] + GAS_DOWN[1] * this.throttle) * dt, (stop > 0 ? LIFT : GAS_UP[0] + GAS_UP[1] * this.throttle) * dt);
    this.brake = foot(this.brake, stop, BRAKE_DOWN * dt, (gas > 0 ? LIFT : BRAKE_UP) * dt);
    const brake = this.brake;
    this.braking = brake;

    // --- engine and gearbox ----------------------------------------------------------------
    const alt = world.altitude(this.x.y);
    const offRoad = !this.wheels.some((w) => w.contact && w.g.road);
    // the pull the slope and the loose ground ask for, and what first gear has: beyond that it takes low range
    const need = offRoad ? S.mass * G * (clamp((-dirSign * (this.lean.x * fwd.x + this.lean.z * fwd.z)) / Math.max(this.lean.y, 0.3), 0, 1) + 0.17) : 0;
    const thin = 1 - 0.27 * clamp((alt - 3200) / 2200, 0, 1); // thin air: about a quarter gone at the top of a pass
    const pull = (g: number, rpm: number) => (engineTorque(S.curve, rpm) * g * S.final * S.eta * thin) / S.wr;
    const steep = need > 0.7 * pull(S.gears[1], S.judge);
    const lowRange = this.gear === 0 || (this.gear < 0 && steep);
    const power = lowRange ? 1 : thin;
    const ratio = this.gear >= 0 ? S.gears[this.gear] : steep ? S.gears[0] : S.reverse;
    const coupled = (Math.max(0, vf * dirSign) / S.wr) * (30 / Math.PI) * ratio * S.final;
    const top = Math.min(S.gears.length - 1, this.most), over = vf - this.pace;
    if (this.gear >= 0 && this.shiftT <= 0) {
      const next = S.gears[Math.min(top, this.gear + 1)], after = (coupled * next) / ratio;
      // (off the road it only changes up if the next gear can hold the slope)
      const holds = !offRoad || pull(next, after) > need * 1.1;
      // (you chose a lower one: down to it one by one, each as soon as the engine can take it)
      if (this.gear > top) { if ((coupled * S.gears[this.gear - 1]) / ratio < S.limit * 0.97) { this.gear--; this.shiftT = 0.2; } }
      else if (this.gear === 1 && steep && (coupled * S.gears[0]) / ratio < S.low[0]) { this.gear = 0; this.shiftT = 0.15; }
      else if (this.gear === 0) { if (!steep && holds && coupled > S.low[1]) { this.gear = 1; this.shiftT = 0.15; } }
      else if (this.gear < top && holds && coupled > (this.throttle > 0.6 ? S.up[1] : S.up[0])) { this.gear++; this.shiftT = 0.22; }
      else if (this.gear > 1 && (coupled < S.down || (this.throttle > 0.95 && coupled < S.kick[0] && (coupled * S.gears[this.gear - 1]) / S.gears[this.gear] < S.kick[1]))) { this.gear--; this.shiftT = 0.2; }
    }
    if (this.gear > 1 && sp < 1) this.gear = 1;
    this.shiftT -= dt;
    // the torque converter lets the engine run up to its stall speed before the wheels catch up
    const target = Math.max(coupled, S.idle + this.throttle * S.stall[0] * clamp(1 - coupled / S.stall[1], 0, 1));
    this.rpm += (clamp(target, S.idle * 0.9, S.limit + 50) - this.rpm) * Math.min(1, dt * (this.shiftT > 0 ? 6 : 9));
    const conv = 1 + 0.6 * clamp(1 - coupled / Math.max(this.rpm, 1), 0, 1);
    let crank = engineTorque(S.curve, this.rpm) * this.throttle * power * conv;
    if (coupled > S.limit) crank = 0;
    if (this.shiftT > 0) crank *= 0.15;
    // off the throttle, the engine holds the jeep back (going down Chang La in gear)
    if (this.throttle < 0.05 && coupled > S.idle * 1.15) crank = -(S.drag[0] + coupled * S.drag[1]);
    // in the highest gear it may use: the engine pulls up to its pace and no further. Faster than that, down a slope or
    // just out of a higher gear, it holds back as hard as it takes, but never with more than part of the tyres' grip, and
    // with less in a bend. (Shared out as the brakes are: an engine's drag on all four wheels alike swings the tail out)
    let hold = 0, drag = 0;
    if (this.gear >= top && over > -0.1 * this.pace) {
      if (crank > 0) crank *= clamp((-10 * over) / this.pace, 0, 1);
      if (over > 0) {
        const k = Math.min(1, over);
        crank *= 1 - k;
        drag = k * (S.drag[0] + Math.min(coupled, S.limit) * S.drag[1]);
        let mu = 1;
        for (const w of this.wheels) if (w.contact) mu = Math.min(mu, gripOf(w.g));
        const side = vf * this.w.dot(up), spare = Math.sqrt(Math.max(0, (0.6 * mu * G) ** 2 - side * side));
        hold = S.mass * Math.min(HOLD_BACK * G * Math.min(1, over / 1.6), spare);
      }
    }
    this.load = (crank - drag) / S.peak;
    this.push = (crank * ratio * S.final * S.eta) / S.wr; // all four wheels together
    const wheelForce = this.push * dirSign * (this.push > 0 ? 1 - this.wide : 1);

    // --- suspension: a ray down each leg -----------------------------------------------------
    const upright = up.y > 0.45 || (up.y > 0.2 && up.dot(this.lean) > 0.7);
    let maxH = -Infinity, buried = 0;
    for (let i = 0; i < 4; i++) {
      const w = this.wheels[i];
      const m = this.toWorld(w.lx, S.mount, w.lz, _a);
      w.prevLen = w.len;
      if (upright) {
        // where the leg meets the ground: from the ground under its top and under a point part-way down it, straight
        // on to where the two cross (exact on a flat slope, however steep)
        const gap = m.y - world.ground(m.x, m.z, w.g).h;
        let t = gap * up.y;
        const f = m.y - up.y * t - world.ground(m.x - up.x * t, m.z - up.z * t, w.g).h;
        if (Math.abs(gap - f) > 1e-3) t += clamp((f * t) / (gap - f), -0.6, 0.6);
        w.hit.set(m.x - up.x * t, m.y - up.y * t, m.z - up.z * t);
        const len = t - (S.wr - w.flat * (SAG + LUMP * Math.cos(w.spin)));
        // a leg buried far past its bump stop means the body is on the ground: the hull points take that
        // (and it is lifted out again below, or it would sit there with no wheel to drive on)
        w.contact = len < S.maxLen && len > -0.25;
        if (len <= -0.25 && up.dot(this.lean) > 0.6) buried = Math.max(buried, -0.2 - len);
        w.len = w.contact ? Math.max(len, -0.04) : Math.min(S.maxLen, w.prevLen + dt * 3);
      } else {
        w.hit.set(m.x, world.ground(m.x, m.z, w.g).h, m.z);
        w.contact = false;
        w.len = S.maxLen;
      }
      maxH = Math.max(maxH, w.hit.y);
    }
    // the ground plane under the four wheels
    _a.subVectors(this.wheels[0].hit, this.wheels[3].hit);
    _b.subVectors(this.wheels[1].hit, this.wheels[2].hit);
    const n = this.ground.crossVectors(_a, _b).normalize();
    if (n.y < 0) n.negate();
    if (!(n.y > 0.2)) n.set(0, 1, 0);
    this.lean.lerp(n, Math.min(1, dt * 7)).normalize();

    const loads = [0, 0, 0, 0];
    for (let i = 0; i < 4; i++) {
      const w = this.wheels[i];
      if (!w.contact) continue;
      const rate = clamp((w.len - w.prevLen) / dt, -6, 6);
      let f = S.spring * (S.rest - w.len) - (rate < 0 ? S.damp[0] : S.damp[1]) * rate;
      if (w.len < S.bump) {
        // (soft on the way back out, so a hard landing doesn't throw it up again)
        const out = smooth(this.pointVel(w.hit, _p).dot(n), 0.2, 1.5);
        f += S.stop * (S.bump - w.len) * (1 - 0.65 * out) - (rate < 0 ? 9000 * rate : 0);
      }
      loads[i] = f;
    }
    for (let a = 0; a < 2; a++) {
      const l = this.wheels[a * 2], r = this.wheels[a * 2 + 1];
      const d = ((l.contact ? S.rest - l.len : 0) - (r.contact ? S.rest - r.len : 0)) * S.arb[a];
      if (l.contact) loads[a * 2] += d;
      if (r.contact) loads[a * 2 + 1] -= d;
    }

    // --- tyres ---------------------------------------------------------------------------------
    // off the road the axles are locked together: the pull goes to the wheels that stand on something
    let stood = 0;
    if (offRoad) for (const [i, w] of this.wheels.entries()) if (w.contact) stood += Math.max(0, loads[i]);
    const bTotal = (parked ? 1.4 : Math.max(brake, EASE * this.wide)) * 1.05 * S.mass * G;
    // a bend alone never tips it over: as the wheels on the inside go light, the push of the tyres goes up to the centre of mass
    const inner = Math.min(loads[0] + loads[2], loads[1] + loads[3]) / Math.max(loads[0] + loads[1] + loads[2] + loads[3], 1);
    const lever = lerp(ROLL_K, 1, (1 - smooth(inner, 0.1, 0.3)) * level);
    for (let i = 0; i < 4; i++) {
      const w = this.wheels[i];
      w.locked = !w.front && this.limp > 0;
      const N = (w.load = Math.max(0, loads[i]));
      if (!w.contact) {
        w.slip = 0;
        const free = w.locked ? 0 : w.rate * (1 - dt * 0.6) + this.throttle * dirSign * 25 * dt;
        w.rate = clamp(free, -80, 80);
        continue;
      }
      // suspension force up the leg, at the wheel
      const wc = this.toWorld(w.lx, S.mount, w.lz, _p).addScaledVector(up, -w.len);
      this.force(_u.copy(up).multiplyScalar(N), wc);

      // the tyre's own axes, in the ground plane
      const cs = Math.cos(w.steer), sn = Math.sin(w.steer);
      _f.copy(fwd).multiplyScalar(cs).addScaledVector(this.right, sn);
      _f.addScaledVector(n, -_f.dot(n)).normalize();
      _s.crossVectors(n, _f);
      const cv = this.pointVel(w.hit, _t);
      const vl = cv.dot(_f), vs = cv.dot(_s);

      // the surface
      const gw = w.g;
      let mu = gripOf(gw);
      let crr = gw.road ? 0.015 + 0.035 * gw.dirt : 0.16;
      if (gw.lies) { const l = gw.lies; crr = Math.max(crr, 0.075 * l.stones, 0.15 * l.mud, 0.06 * l.snow) * (1 - 0.6 * l.ice); }
      if (gw.water > 0.3) { mu *= 0.65; crr += 0.08 * Math.min(gw.water, 1.2); }
      // a flat one drags, the more the faster it goes, and holds less
      if (w.flat > 0) { mu *= 1 - 0.25 * w.flat; crr += w.flat * Math.min(0.07 + 0.014 * Math.abs(vl), 0.3); }
      const peak = gw.road ? 0.13 : 0.18;
      const lim = mu * N;

      let fx = 0, fy = 0;
      w.slip = 0;
      if (w.locked) {
        // a locked tyre slides: all its grip goes against the way the patch is moving
        const vt = Math.hypot(vl, vs);
        if (vt > 0.5) {
          const k = (mu * 0.8 * N) / vt;
          fx = -vl * k; fy = -vs * k;
          w.slip = vt;
        } else {
          fx = clamp(-M4 * (vl / dt) + M4 * G * _f.y, -lim, lim);
          fy = clamp(-M4 * (vs / dt) + M4 * G * _s.y, -lim, lim);
        }
        w.rate = 0;
      } else {
        // sideways: Pacejka-style at speed, static friction at walking pace
        const vla = Math.abs(vl);
        const alpha = Math.atan2(vs, Math.max(vla, 1.5));
        const B = 1.86 / peak;
        // (past its peak a real tyre lets go: this one doesn't, so there is always a way back out of a slide)
        const most = lim * side;
        let fp = -Math.sign(alpha) * most * Math.sin(Math.min(Math.PI / 2, 1.45 * Math.atan(B * Math.abs(alpha))));
        const cap = (M4 * Math.abs(vs)) / dt;
        fp = clamp(fp, -cap, cap);
        const fst = clamp(-M4 * (vs / dt) + M4 * G * _s.y, -most, most);
        const low = 1 - smooth(vla, 1.2, 3.5);
        fy = fp + (fst - fp) * low;
        if (Math.abs(alpha) > peak * 1.3) w.slip = Math.abs(vs) * smooth(Math.abs(alpha), peak * 1.3, peak * 3);

        // along: engine, brakes, rolling resistance
        fx = wheelForce * (stood > 0 ? N / stood : 0.25);
        const bw = bTotal * (w.front ? 0.4 : 0.19);
        if (bw > 0) {
          fx += clamp(-M4 * (vl / dt) + M4 * G * _f.y - fx, -(bw + crr * N), bw + crr * N);
          // (never quite all the grip there is, and less at the back, which goes light as the jeep stops)
          if (brake > 0) { const b = lim * (w.front ? 0.97 : 0.84); fx = clamp(fx, -b, b); }
          else if (hold > 0) fx -= hold * (w.front ? 0.34 : 0.16);
        } else {
          fx -= Math.sign(vl) * Math.min(crr * N, (M4 * vla) / dt);
          if (hold > 0) fx -= hold * (w.front ? 0.34 : 0.16);
        }
        // the friction circle, and holding the line comes first: the brakes and the engine get what the bend leaves of the grip.
        // (Not on a mountainside, or a wheel across the slope would have nothing left to climb with)
        if (level > 0 && vla > 1) {
          const left = lim * Math.sqrt(Math.max(0.06, 1 - (fy / Math.max(most, 1)) ** 2));
          if (Math.abs(fx) > left) fx = lerp(fx, Math.sign(fx) * left, level * smooth(vla, 1, 3));
        }
        const tot = Math.hypot(fx, fy / side);
        let spinning = 0;
        if (tot > lim) {
          const k = lim / tot;
          if (Math.abs(fx) > lim * 0.9 && this.throttle > 0.05) spinning = Math.min(1, Math.abs(fx) / lim - 0.9);
          fx *= k; fy *= k;
        }
        w.slip = Math.max(w.slip, spinning * 8);
        w.rate = vl / S.wr + spinning * dirSign * 30;
      }
      // tyre forces act part-way up towards the centre of mass, which keeps roll moments believable
      const high = _r.subVectors(this.x, w.hit).dot(up);
      this.force(_u.copy(_f).multiplyScalar(fx), _p.copy(w.hit).addScaledVector(up, ROLL_K * high));
      this.force(_u.copy(_s).multiplyScalar(fy), _p.copy(w.hit).addScaledVector(up, lever * high));
    }

    // --- a steep slope: pressed onto it --------------------------------------------------------
    const cosL = this.lean.y, sinL = Math.sqrt(Math.max(0, 1 - cosL * cosL));
    const press = clamp(1.85 * sinL - cosL, 0, 1.6) * Math.min(1, this.contacts / 2);
    if (press > 0 && up.dot(this.lean) > 0.4) this.F.addScaledVector(this.lean, -press * S.mass * G);
    // off the road, a jeep tipping over or flying is turned gently back to lie along the ground
    if (offRoad && this.contacts < 4 && upright && !ctl.handbrake) {
      _a.crossVectors(up, n);
      const tilt = _a.length();
      if (tilt > 0.12) {
        const k = this.contacts ? 45 : 9;
        _b.copy(this.w).addScaledVector(n, -this.w.dot(n)).multiplyScalar(-3.2);
        _b.addScaledVector(_a, (k * (tilt - 0.12)) / tilt).applyQuaternion(_q.copy(this.q).invert()).divide(this.inv).applyQuaternion(this.q);
        this.T.add(_b);
      }
    }

    // --- air, water ---------------------------------------------------------------------------
    const vv = this.v.length();
    this.F.addScaledVector(this.v, -S.air * vv);
    let wet = 0, held = 0;
    for (const w of this.wheels) {
      if (w.g.water <= 0) continue;
      const level = w.g.h + w.g.water;
      const p = this.toWorld(w.lx, 0, w.lz, _p);
      wet = Math.max(wet, Math.min(w.g.water, level - p.y));
      // the hull pushes back up once the water is over the floor
      this.toWorld(w.lx, S.floor, w.lz, p);
      const sub = clamp(level - p.y, 0, 1.4);
      if (sub <= 0) continue;
      const f = Math.max(0, this.lift * sub - S.dampFloat * this.pointVel(p, _t).y);
      held += this.lift * sub;
      this.force(_u.set(0, f, 0), p);
    }
    if (wet > 0.15) this.F.addScaledVector(this.v, -S.wade * Math.min(wet, 1.2));
    this.afloat = clamp(held / (S.mass * G), 0, 1);
    if (this.afloat > 0.2) {
      const k = this.afloat;
      _f.set(fwd.x, 0, fwd.z).normalize();
      this.F.addScaledVector(_f, S.paddle * k * this.throttle * dirSign);
      // no sliding sideways like a puck, and the front wheels steer it
      _s.set(_f.z, 0, -_f.x);
      this.F.addScaledVector(_s, -S.keel * k * this.v.dot(_s));
      const turn = clamp(vf * 0.35, -0.7, 0.7) * (this.steer / 0.5);
      this.T.y += ((turn - this.w.y) * 2.5 * k) / this.inv.y;
      this.T.x -= (this.w.x * 1.4 * k) / this.inv.x; this.T.z -= (this.w.z * 1.4 * k) / this.inv.z;
    }

    // --- keeping its line: turned round just as fast as the front wheels say, and more firmly the more the tail goes sideways ---
    if (this.limp === 0 && sp > 2 && this.contacts >= 2) {
      const wy = this.w.dot(up), tail = Math.atan2(this.v.dot(this.right) + wy * S.wheels[2][1], Math.max(Math.abs(vf), 2));
      const can = (side * this.grip * G) / sp, want = clamp((vf * tanS) / this.base, -can, can);
      let k = lerp(2, 9, smooth(Math.abs(tail), 0.04, 0.2));
      for (const w of this.wheels) if (w.flat > 0) k = Math.min(k, 9 * smooth(Math.abs(tail), 0.1, 0.35)); // (a flat tyre still pulls to its side)
      this.T.addScaledVector(up, (-(wy - want) * k * smooth(sp, 2, 5) * level) / this.inv.y);
    }

    // --- one that lies on its side: only the picture lies, and under it this body is brought back level and kept so, however it
    // came down. Else its wheels come round under it with their springs pressed in, and throw it over again and again
    if (this.limp > 0) {
      _a.crossVectors(up, n);
      if (up.dot(n) < 0) { if (_a.lengthSq() < 1e-6) _a.copy(fwd); _a.normalize(); }
      _b.copy(this.w).multiplyScalar(-9).addScaledVector(_a, 40).applyQuaternion(_q.copy(this.q).invert()).divide(this.inv).applyQuaternion(this.q);
      this.T.add(_b);
    }

    // --- integrate --------------------------------------------------------------------------------
    this.v.addScaledVector(this.F, dt / S.mass);
    this.w.add(this.invI(this.T, _u).multiplyScalar(dt));
    this.w.multiplyScalar(1 - dt * 0.1);
    if (this.w.length() > 14) this.w.setLength(14);
    if (this.v.length() > 80) this.v.setLength(80);

    // --- the body on the ground (rolled over, or nosing into a bank): impulses, which stay stable however
    // many corners touch at once
    let deepest = 0;
    for (const [bx, by, bz] of S.hull) {
      const p = this.toWorld(bx, by, bz, _p);
      if (p.y - maxH > 0.4) continue;
      const pen = world.ground(p.x, p.z, _hullG).h - p.y;
      if (pen <= 0) continue;
      deepest = Math.max(deepest, pen);
      const vn = this.pointVel(p, _t).dot(n);
      if (vn >= 0) continue;
      _r.subVectors(p, this.x);
      const k = 1 / S.mass + n.dot(_a.crossVectors(this.invI(_u.crossVectors(_r, n), _u), _r));
      const j = (-1.15 * vn) / k;
      this.impulse(_b.copy(n).multiplyScalar(j), p);
      this.crash = Math.max(this.crash, -vn);
      // scraping: Coulomb friction against the way the point slides
      const pv = this.pointVel(p, _t);
      _a.copy(pv).addScaledVector(n, -pv.dot(n));
      const vt = _a.length();
      this.scrape = Math.max(this.scrape, vt);
      if (vt < 1e-4) continue;
      _a.divideScalar(vt);
      _r.subVectors(p, this.x);
      const kt = 1 / S.mass + _a.dot(_b.crossVectors(this.invI(_u.crossVectors(_r, _a), _u), _r));
      this.impulse(_a.multiplyScalar(-Math.min(0.55 * j, vt / kt)), p);
    }
    if (this.limp > 0 && (deepest > 0 || this.contacts > 0)) {
      this.w.multiplyScalar(Math.max(0, 1 - 4 * dt));
      this.v.multiplyScalar(Math.max(0, 1 - (this.limp * G * dt) / Math.max(this.v.length(), 1e-3)));
    }
    if (deepest > 0) this.x.addScaledVector(n, Math.min(deepest, 0.2) * 0.25);
    if (buried > 0) this.x.addScaledVector(n, Math.min(buried, dt * 2.5));
    this.x.addScaledVector(this.v, dt);
    const wx = this.w.x * dt * 0.5, wy = this.w.y * dt * 0.5, wz = this.w.z * dt * 0.5;
    const q = this.q;
    _q.set(wx, wy, wz, 0).multiply(q);
    q.set(q.x + _q.x, q.y + _q.y, q.z + _q.z, q.w + _q.w).normalize();

    // parked and settled: pin it, so a resting jeep never creeps
    if (parked && this.v.lengthSq() < 0.0025 && this.w.lengthSq() < 0.0025) {
      this.x.x = this.hold.x; this.x.z = this.hold.z;
    } else this.hold.copy(this.x);

    // --- houses, trees, rocks, posts: three circles along the body ----------------------------
    this.axes();
    for (const off of S.circles) {
      const cx = this.x.x + this.fwd.x * off, cz = this.x.z + this.fwd.z * off;
      world.collide(cx, cz, S.round, (nx, nz, pen) => {
        this.x.x += nx * pen;
        this.x.z += nz * pen;
        const p = _a.set(cx - nx * S.round, this.x.y, cz - nz * S.round);
        const pv = this.pointVel(p, _b);
        const vn = pv.x * nx + pv.z * nz;
        if (vn >= 0) return;
        _n.set(nx, 0, nz);
        _r.subVectors(p, this.x);
        const k = 1 / S.mass + _n.dot(_t.crossVectors(this.invI(_u.crossVectors(_r, _n), _u), _r));
        const j = (-(1.25) * vn) / k;
        this.impulse(_u.copy(_n).multiplyScalar(j), p);
        // scraping along the wall
        const pv2 = this.pointVel(p, _b);
        _t.copy(pv2).addScaledVector(_n, -pv2.dot(_n)).setY(0);
        const vt = _t.length();
        if (vt > 1e-3) this.impulse(_t.multiplyScalar(-Math.min(0.3 * j, (vt * S.mass) / 4) / vt), p);
        this.crash = Math.max(this.crash, -vn);
      });
    }
    const clamped = world.clampToMap(this.x.x, this.x.z);
    if (clamped) { this.x.x = clamped[0]; this.x.z = clamped[1]; this.v.multiplyScalar(0.5); }

    // something went badly wrong (it should not): put it back where it was
    if (!Number.isFinite(this.x.x + this.x.y + this.x.z + this.q.x + this.w.x + this.v.x)) {
      this.x.copy(this.lastGood); this.v.set(0, 0, 0); this.w.set(0, 0, 0); this.q.identity();
    } else this.lastGood.copy(this.x);

    for (const w of this.wheels) w.spin += w.rate * dt;
  }
}
const _hullG: Ground = { h: 0, road: false, water: 0, dirt: 0 };
