// The jeep's physics: one rigid body (mass, inertia, centre of mass) on four spring-damper wheels.
//
// Each wheel casts a ray down its suspension leg onto the ground. The spring and damper push the body up at that
// corner, so pitch under braking, squat under power, roll in corners and the bounce over a crest all come out of
// the springs instead of being drawn on. Each tyre then makes a grip force from how fast its contact patch slides
// (a Pacejka-style curve: grip rises with slip angle, peaks, then falls away as the tyre lets go), scaled by the
// load on that wheel and the surface under it, and capped by the friction circle (braking or driving uses up grip
// the tyre could have used for turning). Weight transfer, understeer, a tail that steps out on gravel, handbrake
// turns, jumps and rollovers follow from that.
//
// The engine has a torque curve, an automatic five-speed box with a torque converter, engine braking, and loses
// power with altitude. Under ~2 m/s the tyres switch to a static-friction model so the jeep parks on a slope
// without creeping and steers like it is on rails at walking pace.
//
// Body frame: +x left, +y up, +z forward; the model's origin is on the ground between the wheels.
import * as THREE from 'three';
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
export const WR = 0.42; // tyre radius
export const WHEELBASE = 2.45;
export const TRACK = 1.64;
export const WHEELS: [number, number][] = [[TRACK / 2, 1.25], [-TRACK / 2, 1.25], [TRACK / 2, -1.2], [-TRACK / 2, -1.2]];

const MASS = 1750;
const COM = new THREE.Vector3(0, 0.64, 0.03);
/** inverse principal inertia, body frame: x pitch, y yaw, z roll */
const INV_I = new THREE.Vector3(1 / 2900, 1 / 3100, 1 / 1150);
// suspension: the leg runs down from MOUNT_Y; length is mount to wheel centre
export const MOUNT_Y = 0.58;
const REST = 0.255, MAX_LEN = 0.36, BUMP = 0.03;
const K_SPRING = 40000, C_BUMP = 3000, C_REB = 4500, K_STOP = 260000;
export const STATIC_LEN = REST - (MASS * G) / 4 / K_SPRING;
const ARB = [5500, 2800]; // anti-roll bars, front and rear (front stiffer: it pushes a little wide before the tail goes)
const ROLL_K = 0.12; // tyre forces act this far up from the ground towards the centre of mass (less roll moment)
const M_EFF = MASS / 4;

// drivetrain: five forward gears, reverse, a final drive; diesel torque curve (Nm against rpm)
const GEARS = [0, 3.0, 1.9, 1.35, 1.0, 0.78];
const REV = 3.4;
const FD = 6.6;
const ETA = 0.85;
export const IDLE = 850;
export const REDLINE = 4200;
const LIMIT = 4300;
const CURVE: [number, number][] = [[0, 180], [1000, 230], [1500, 340], [2000, 380], [2800, 380], [3500, 340], [4000, 285], [4400, 200]];
function engineTorque(rpm: number) {
  for (let i = 1; i < CURVE.length; i++) {
    if (rpm <= CURVE[i][0]) {
      const [r0, t0] = CURVE[i - 1], [r1, t1] = CURVE[i];
      return t0 + ((t1 - t0) * (rpm - r0)) / (r1 - r0);
    }
  }
  return CURVE[CURVE.length - 1][1];
}

const smooth = (x: number, a: number, b: number) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

export interface WheelState {
  lx: number; lz: number; front: boolean;
  len: number; prevLen: number; contact: boolean;
  load: number; steer: number;
  /** spin angle and rate (rad, rad/s) for the model */
  spin: number; rate: number;
  /** how hard the tyre is sliding, m/s (skid marks, smoke, dust) */
  slip: number;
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

// points on the body that can touch the ground when it rolls or bottoms out (body frame)
const HULL: [number, number, number][] = [
  [0.9, 0.5, 2.05], [-0.9, 0.5, 2.05], [0.9, 0.5, -2.0], [-0.9, 0.5, -2.0],
  [0.86, 1.3, 2.05], [-0.86, 1.3, 2.05],
  [0.86, 2.15, 0.45], [-0.86, 2.15, 0.45], [0.86, 2.15, -1.6], [-0.86, 2.15, -1.6],
  [0.72, 2.5, -0.6], [-0.72, 2.5, -0.6], [0, 2.5, -0.6],
];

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

  readonly wheels: WheelState[] = WHEELS.map(([lx, lz], i) => ({
    lx, lz, front: i < 2, len: STATIC_LEN, prevLen: STATIC_LEN, contact: true, load: 0, steer: 0,
    spin: 0, rate: 0, slip: 0, locked: false, g: { h: 0, road: true, water: 0, dirt: 0 }, hit: new THREE.Vector3(),
  }));

  steer = 0;
  /** -1 reverse, 1..5 */
  gear = 1;
  rpm = IDLE;
  throttle = 0;
  /** 0..1, for the brake lights */
  braking = 0;
  impact = 0;
  private shiftT = 0;
  private hold = new THREE.Vector3();
  private lastGood = new THREE.Vector3();

  get contacts() { let n = 0; for (const w of this.wheels) if (w.contact) n++; return n; }

  /** body point -> world */
  toWorld(bx: number, by: number, bz: number, out: THREE.Vector3) {
    return out.set(bx - COM.x, by - COM.y, bz - COM.z).applyQuaternion(this.q).add(this.x);
  }
  /** where the model's origin is */
  origin(out: THREE.Vector3) { return this.toWorld(0, 0, 0, out); }

  place(x: number, z: number, yaw: number, world: World) {
    const g: Ground = { h: 0, road: true, water: 0, dirt: 0 };
    const c = Math.cos(yaw), s = Math.sin(yaw);
    const h = WHEELS.map(([lx, lz]) => world.ground(x + lx * c + lz * s, z - lx * s + lz * c, g).h);
    const ps = ((h[0] + h[1]) - (h[2] + h[3])) / 2 / WHEELBASE;
    const rs = ((h[0] + h[2]) - (h[1] + h[3])) / 2 / TRACK;
    this.q.setFromEuler(_e.set(-Math.atan(ps), yaw, Math.atan(rs), 'YXZ'));
    const y = (h[0] + h[1] + h[2] + h[3]) / 4;
    this.x.copy(COM).applyQuaternion(this.q).add(_p.set(x, y + 0.01, z));
    this.v.set(0, 0, 0);
    this.w.set(0, 0, 0);
    this.steer = 0;
    this.gear = 1;
    this.rpm = IDLE;
    this.throttle = 0;
    this.shiftT = 0;
    for (const w of this.wheels) { w.len = w.prevLen = STATIC_LEN; w.contact = true; w.rate = 0; w.slip = 0; }
    this.hold.copy(this.x);
    this.lastGood.copy(this.x);
    this.axes();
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
    out.copy(vec).applyQuaternion(_q).multiply(INV_I).applyQuaternion(this.q);
    return out;
  }

  /** an impulse j (world) at point p */
  private impulse(j: THREE.Vector3, p: THREE.Vector3) {
    this.v.addScaledVector(j, 1 / MASS);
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
    const { up, fwd } = this;
    this.F.set(0, -MASS * G, 0);
    this.T.set(0, 0, 0);
    this.impact = 0;
    const sp = Math.hypot(this.v.x, this.v.z);
    const vf = this.v.dot(fwd);

    // --- steering: less lock at speed, Ackermann on the front pair ---------------------------
    const maxSteer = 0.6 / (1 + Math.abs(vf) * 0.05);
    this.steer += (ctl.steer * maxSteer - this.steer) * Math.min(1, dt * 6);
    const tanS = Math.tan(this.steer);
    for (const w of this.wheels) w.steer = w.front ? Math.atan((WHEELBASE * tanS) / (WHEELBASE - w.lx * tanS)) : 0;

    // --- pedals: S brakes until stopped, then reverses (and W the other way) ----------------
    let drive = 0, brake = 0;
    if (ctl.throttle > 0) {
      if (this.gear < 0) { if (vf < -0.8) brake = 1; else { this.gear = 1; drive = 1; } } else drive = 1;
    } else if (ctl.throttle < 0) {
      if (this.gear > 0) { if (vf > 0.8) brake = 1; else { this.gear = -1; this.shiftT = 0; drive = 1; } } else drive = 1;
    }
    this.throttle += (drive - this.throttle) * Math.min(1, dt * (drive > this.throttle ? 4.5 : 10));
    // parked: hold it on the brakes (an automatic's hill-hold)
    const parked = drive === 0 && sp < 0.45 && this.contacts >= 3;
    this.braking = Math.max(brake, ctl.handbrake ? 0.5 : 0);

    // --- engine and gearbox ----------------------------------------------------------------
    const alt = world.altitude(this.x.y);
    const power = 1 - 0.27 * clamp((alt - 3200) / 2200, 0, 1); // thin air: about a quarter gone at the top of a pass
    const ratio = this.gear > 0 ? GEARS[this.gear] : REV;
    const dirSign = this.gear > 0 ? 1 : -1;
    const coupled = (Math.max(0, vf * dirSign) / WR) * (30 / Math.PI) * ratio * FD;
    if (this.gear > 0 && this.shiftT <= 0) {
      if (this.gear < 5 && coupled > (this.throttle > 0.6 ? 3650 : 2400)) { this.gear++; this.shiftT = 0.22; }
      else if (this.gear > 1 && (coupled < 1250 || (this.throttle > 0.95 && coupled < 1900 && (coupled * GEARS[this.gear - 1]) / GEARS[this.gear] < 3300))) { this.gear--; this.shiftT = 0.2; }
    }
    if (this.gear > 1 && sp < 1) this.gear = 1;
    this.shiftT -= dt;
    // the torque converter lets the engine run up to its stall speed before the wheels catch up
    const target = Math.max(coupled, IDLE + this.throttle * 1300 * clamp(1 - coupled / 2150, 0, 1));
    this.rpm += (clamp(target, IDLE * 0.9, LIMIT + 50) - this.rpm) * Math.min(1, dt * (this.shiftT > 0 ? 6 : 9));
    const conv = 1 + 0.6 * clamp(1 - coupled / Math.max(this.rpm, 1), 0, 1);
    let crank = engineTorque(this.rpm) * this.throttle * power * conv;
    if (coupled > LIMIT) crank = 0;
    if (this.shiftT > 0) crank *= 0.15;
    // off the throttle, the engine holds the jeep back (going down Chang La in gear)
    if (this.throttle < 0.05 && coupled > IDLE * 1.15) crank = -(18 + coupled * 0.012);
    const wheelForce = (crank * ratio * FD * ETA * dirSign) / WR; // all four wheels together

    // --- suspension: a ray down each leg -----------------------------------------------------
    const upright = up.y > 0.45;
    let maxH = -Infinity;
    for (let i = 0; i < 4; i++) {
      const w = this.wheels[i];
      const m = this.toWorld(w.lx, MOUNT_Y, w.lz, _a);
      w.prevLen = w.len;
      if (upright) {
        const h0 = world.ground(m.x, m.z, w.g).h;
        const t0 = (m.y - h0) / up.y;
        const hx = m.x - up.x * t0, hz = m.z - up.z * t0;
        const h = world.ground(hx, hz, w.g).h;
        w.hit.set(hx, h, hz);
        const len = (m.y - h) / up.y - WR;
        // a leg buried far past its bump stop means the body is on the ground: the hull points take that
        w.contact = len < MAX_LEN && len > -0.25;
        w.len = w.contact ? Math.max(len, -0.04) : Math.min(MAX_LEN, w.prevLen + dt * 3);
      } else {
        w.hit.set(m.x, world.ground(m.x, m.z, w.g).h, m.z);
        w.contact = false;
        w.len = MAX_LEN;
      }
      maxH = Math.max(maxH, w.hit.y);
    }
    // the ground plane under the four wheels
    _a.subVectors(this.wheels[0].hit, this.wheels[3].hit);
    _b.subVectors(this.wheels[1].hit, this.wheels[2].hit);
    const n = this.ground.crossVectors(_a, _b).normalize();
    if (n.y < 0) n.negate();
    if (!(n.y > 0.2)) n.set(0, 1, 0);

    const loads = [0, 0, 0, 0];
    for (let i = 0; i < 4; i++) {
      const w = this.wheels[i];
      if (!w.contact) continue;
      const rate = clamp((w.len - w.prevLen) / dt, -6, 6);
      let f = K_SPRING * (REST - w.len) - (rate < 0 ? C_BUMP : C_REB) * rate;
      if (w.len < BUMP) {
        f += K_STOP * (BUMP - w.len) - (rate < 0 ? 9000 * rate : 0);
        this.impact = Math.max(this.impact, -rate * 1.5);
      }
      loads[i] = f;
    }
    for (let a = 0; a < 2; a++) {
      const l = this.wheels[a * 2], r = this.wheels[a * 2 + 1];
      const d = ((l.contact ? REST - l.len : 0) - (r.contact ? REST - r.len : 0)) * ARB[a];
      if (l.contact) loads[a * 2] += d;
      if (r.contact) loads[a * 2 + 1] -= d;
    }

    // --- tyres ---------------------------------------------------------------------------------
    const rearDrive = ctl.handbrake ? 0 : 1;
    const driveShare = 1 / (2 + 2 * rearDrive);
    const bTotal = (parked ? 1.4 : brake) * 1.05 * MASS * G;
    for (let i = 0; i < 4; i++) {
      const w = this.wheels[i];
      w.locked = !w.front && ctl.handbrake;
      const N = (w.load = Math.max(0, loads[i]));
      if (!w.contact) {
        w.slip = 0;
        const free = w.locked ? 0 : w.rate * (1 - dt * 0.6) + this.throttle * dirSign * 25 * dt;
        w.rate = clamp(free, -80, 80);
        continue;
      }
      // suspension force up the leg, at the wheel
      const wc = this.toWorld(w.lx, MOUNT_Y, w.lz, _p).addScaledVector(up, -w.len);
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
      let mu = gw.road ? 1.0 - 0.28 * gw.dirt : 0.78;
      let crr = gw.road ? 0.015 + 0.035 * gw.dirt : 0.16;
      if (gw.water > 0.3) { mu *= 0.65; crr += 0.08 * Math.min(gw.water, 1.2); }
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
          fx = clamp(-M_EFF * (vl / dt) + M_EFF * G * _f.y, -lim, lim);
          fy = clamp(-M_EFF * (vs / dt) + M_EFF * G * _s.y, -lim, lim);
        }
        w.rate = 0;
      } else {
        // sideways: Pacejka-style at speed, static friction at walking pace
        const vla = Math.abs(vl);
        const alpha = Math.atan2(vs, Math.max(vla, 1.5));
        const B = 1.86 / peak;
        let fp = -lim * Math.sin(1.45 * Math.atan(B * alpha));
        const cap = (M_EFF * Math.abs(vs)) / dt;
        fp = clamp(fp, -cap, cap);
        const fst = clamp(-M_EFF * (vs / dt) + M_EFF * G * _s.y, -lim, lim);
        const low = 1 - smooth(vla, 1.2, 3.5);
        fy = fp + (fst - fp) * low;
        if (Math.abs(alpha) > peak * 1.3) w.slip = Math.abs(vs) * smooth(Math.abs(alpha), peak * 1.3, peak * 3);

        // along: engine, brakes, rolling resistance
        fx = wheelForce * (w.front ? driveShare : driveShare * rearDrive);
        const bw = bTotal * (w.front ? 0.31 : 0.19);
        if (bw > 0) {
          fx += clamp(-M_EFF * (vl / dt) + M_EFF * G * _f.y - fx, -(bw + crr * N), bw + crr * N);
        } else {
          fx -= Math.sign(vl) * Math.min(crr * N, (M_EFF * vla) / dt);
        }
        // the friction circle: grip spent driving or braking is grip not there for turning
        const tot = Math.hypot(fx, fy);
        let spinning = 0;
        if (tot > lim) {
          const k = lim / tot;
          if (Math.abs(fx) > lim * 0.9 && drive) spinning = Math.min(1, Math.abs(fx) / lim - 0.9);
          fx *= k; fy *= k;
        }
        w.slip = Math.max(w.slip, spinning * 8);
        w.rate = vl / WR + spinning * dirSign * 30;
      }
      // tyre forces act part-way up towards the centre of mass, which keeps roll moments believable
      _p.copy(w.hit).addScaledVector(up, ROLL_K * _r.subVectors(this.x, w.hit).dot(up));
      this.force(_u.copy(_f).multiplyScalar(fx).addScaledVector(_s, fy), _p);
    }

    // --- air, water ---------------------------------------------------------------------------
    const vv = this.v.length();
    this.F.addScaledVector(this.v, -0.85 * vv);
    const wet = this.wheels.reduce((a, w) => Math.max(a, w.g.water), 0);
    if (wet > 0.15) this.F.addScaledVector(this.v, -1500 * Math.min(wet, 1.2));

    // --- stability aid: damps a spin the driver did not ask for (off with the handbrake) -----
    if (!ctl.handbrake && sp > 6 && this.contacts >= 3) {
      const beta = Math.atan2(this.v.dot(this.right), Math.abs(vf));
      const want = clamp((vf * tanS) / WHEELBASE, -9 / Math.max(sp, 1), 9 / Math.max(sp, 1));
      const wy = this.w.dot(up);
      const over = Math.abs(wy) > Math.abs(want) && Math.abs(beta) > 0.1;
      if (over) this.T.addScaledVector(up, -(wy - want) * 2.2 * smooth(Math.abs(beta), 0.1, 0.35) / INV_I.y);
    }

    // --- integrate --------------------------------------------------------------------------------
    this.v.addScaledVector(this.F, dt / MASS);
    this.w.add(this.invI(this.T, _u).multiplyScalar(dt));
    this.w.multiplyScalar(1 - dt * 0.1);
    if (this.w.length() > 14) this.w.setLength(14);
    if (this.v.length() > 80) this.v.setLength(80);

    // --- the body on the ground (rolled over, or nosing into a bank): impulses, which stay stable however
    // many corners touch at once
    let deepest = 0;
    for (const [bx, by, bz] of HULL) {
      const p = this.toWorld(bx, by, bz, _p);
      if (p.y - maxH > 0.4) continue;
      const pen = world.ground(p.x, p.z, _hullG).h - p.y;
      if (pen <= 0) continue;
      deepest = Math.max(deepest, pen);
      const vn = this.pointVel(p, _t).dot(n);
      if (vn >= 0) continue;
      _r.subVectors(p, this.x);
      const k = 1 / MASS + n.dot(_a.crossVectors(this.invI(_u.crossVectors(_r, n), _u), _r));
      const j = (-1.15 * vn) / k;
      this.impulse(_b.copy(n).multiplyScalar(j), p);
      if (-vn > 2) this.impact = Math.max(this.impact, -vn);
      // scraping: Coulomb friction against the way the point slides
      const pv = this.pointVel(p, _t);
      _a.copy(pv).addScaledVector(n, -pv.dot(n));
      const vt = _a.length();
      if (vt < 1e-4) continue;
      _a.divideScalar(vt);
      _r.subVectors(p, this.x);
      const kt = 1 / MASS + _a.dot(_b.crossVectors(this.invI(_u.crossVectors(_r, _a), _u), _r));
      this.impulse(_a.multiplyScalar(-Math.min(0.55 * j, vt / kt)), p);
    }
    if (deepest > 0) this.x.addScaledVector(n, Math.min(deepest, 0.2) * 0.25);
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
    for (const off of [1.3, 0, -1.25]) {
      const cx = this.x.x + this.fwd.x * off, cz = this.x.z + this.fwd.z * off;
      world.collide(cx, cz, 1.0, (nx, nz, pen) => {
        this.x.x += nx * pen;
        this.x.z += nz * pen;
        const p = _a.set(cx - nx * 1.0, this.x.y, cz - nz * 1.0);
        const pv = this.pointVel(p, _b);
        const vn = pv.x * nx + pv.z * nz;
        if (vn >= 0) return;
        _n.set(nx, 0, nz);
        _r.subVectors(p, this.x);
        const k = 1 / MASS + _n.dot(_t.crossVectors(this.invI(_u.crossVectors(_r, _n), _u), _r));
        const j = (-(1.25) * vn) / k;
        this.impulse(_u.copy(_n).multiplyScalar(j), p);
        // scraping along the wall
        const pv2 = this.pointVel(p, _b);
        _t.copy(pv2).addScaledVector(_n, -pv2.dot(_n)).setY(0);
        const vt = _t.length();
        if (vt > 1e-3) this.impulse(_t.multiplyScalar(-Math.min(0.3 * j, (vt * MASS) / 4) / vt), p);
        this.impact = Math.max(this.impact, -vn);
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
