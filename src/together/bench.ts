// Somebody else changes a wheel. Word of it says little: which part of the work it is (doing.ts), which wheel, where they stand, which
// way they look and how high their eyes are. From that it is drawn here much as they see it themselves (flat.ts): the tyre without
// air, the jack under the frame with its lever, the brace on the nuts, the bare hub; the wheel in their hands, which is where they
// look, and the one that lies there meanwhile. Not every nut: you see it from a few steps away at best.
//
// Places are in the frame of their vehicle: x to its left, z ahead. How high things lie is taken from the ground under them.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { LIMP } from '../slack';
import { SAG } from '../vehicle';
import { JOB } from './doing';
import { Many } from './many';
import { BENT, LEFT, LOW, RIGHT, type Model } from './models';
import type { Person } from './person';

const { clamp, lerp, smoothstep } = THREE.MathUtils;
/** how far out the jack stands before it is pushed under, and how high it is (m) */
const READY = 0.95, BODY = 0.207;
/** how long a nut takes with the brace, and with the fingers, and one stroke of the jack (s); how far the brace turns to either side (rad) */
const HEAVE = 0.72, EACH = 0.5, STROKE = 0.56, TURN = 0.65;
/** how far in front of them a wheel is that they carry or roll (m); how high it lies on its side */
const AHEAD = 0.65, LIES = 0.14;

/** how high the jack's lever is just now (0..1); and how the brace is turned (-1..1) */
const lever = (p: Person) => { const f = (p.toil / STROKE) % 1; return p.now.job !== JOB.jack ? 0 : f < 0.35 ? smoothstep(f, 0, 0.35) : 1 - smoothstep(f, 0.35, 0.9); };
const brace = (p: Person) => Math.cos((p.toil / HEAVE) * 2 * Math.PI);
const nuts = (job: number) => job === JOB.loosen || job === JOB.tighten;

/** how they stand or crouch at it: weights of the poses (models.ts), added to those of their walk */
export function stance(p: Person, w: number[]) {
  const { high, job } = p.now, bent = clamp((1.5 - high) / 0.23, 0, 1), down = clamp((1.27 - high) / 0.37, 0, 1);
  for (let i = 0; i < w.length; i++) w[i] *= (1 - 0.35 * bent) * (1 - down);
  w[BENT] = bent * (1 - down);
  // what each hand does: how far up it is
  let left = 0, right = 0;
  if (nuts(job)) { left = 0.5 - 0.5 * brace(p); right = 1 - left; }
  else if (job === JOB.off || job === JOB.on) { left = 0.35; right = 0.35 + 0.3 * Math.sin((p.toil / EACH) * 2 * Math.PI); }
  else if (job === JOB.jack || job === JOB.lower) left = right = 0.5 * lever(p);
  else if (job === JOB.plug) right = 0.14 + 0.14 * Math.sin((p.toil / 0.66) * 2 * Math.PI);
  w[LEFT] = left * down; w[RIGHT] = right * down; w[LOW] = (1 - left - right) * down;
}

export type Piece = [g: THREE.BufferGeometry, rgb: number, rough: number, metal: number];
/** pieces made into one, with the look that the shared material wants (many.ts) */
export function made(list: Piece[]) {
  return mergeGeometries(list.map(([g, rgb, rough, metal]) => {
    const a = g.index ? g.toNonIndexed() : g, n = a.attributes.position.count, look = new Uint8Array(n * 4), shine = new Uint8Array(n * 4);
    a.deleteAttribute('uv');
    for (let i = 0; i < n; i++) { look.set([(rgb >> 16) & 255, (rgb >> 8) & 255, rgb & 255, 0], i * 4); shine.set([rough * 255, metal * 255, 0, 0], i * 4); }
    a.setAttribute('aLook', new THREE.BufferAttribute(look, 4, true)); a.setAttribute('aShine', new THREE.BufferAttribute(shine, 4, true));
    return a;
  }), false)!;
}
const box = (w: number, h: number, d: number, x = 0, y = 0, z = 0) => new THREE.BoxGeometry(w, h, d).translate(x, y, z);
const pole = (r: number, h: number, n = 10) => new THREE.CylinderGeometry(r, r, h, n);
const RED = 0x7a1610, STEEL = 0x8d9195, WORN = 0x6b6d6f;

export class Bench {
  readonly parts: Many[];
  private jack: Many; private ram: Many; private bar: Many; private cross: Many; private hub: Many; private stand: Many;

  constructor(mat: THREE.Material, most: number, private floor: (x: number, z: number) => number) {
    const many = (...list: Piece[]) => new Many(made(list), mat, most, true);
    // (as in wheeltools.ts: the jack on its plank; its ram, 1 m high; the lever, out along x; the brace with its cross bar along y; the disc and the hub, the wheel's side along x)
    this.jack = many([box(0.3, 0.034, 0.2, 0, 0.017), 0x6f5334, 1, 0], [box(0.128, 0.018, 0.108, 0.008, 0.042), RED, 0.55, 0], [pole(0.0485, 0.14, 14).translate(0, 0.12, 0), RED, 0.55, 0], [pole(0.032, 0.02, 12).translate(0, 0.197, 0), WORN, 0.42, 0.85], [box(0.05, 0.034, 0.036, 0.056, 0.064), RED, 0.55, 0]);
    this.ram = many([pole(0.0205, 1, 10).translate(0, 0.5, 0), STEEL, 0.4, 0.85]);
    this.bar = many([pole(0.0105, 0.76, 8).rotateZ(Math.PI / 2).translate(0.38, 0, 0), 0x5c5f62, 0.42, 0.85], [pole(0.0145, 0.2, 8).rotateZ(Math.PI / 2).translate(0.82, 0, 0), 0x201f1e, 0.7, 0]);
    this.cross = many([pole(0.0088, 0.34, 8).rotateZ(Math.PI / 2).translate(0.17, 0, 0), STEEL, 0.42, 0.85], [pole(0.0088, 0.4, 8).translate(0.17, 0, 0), STEEL, 0.42, 0.85],
      ...[[0.17, 0.19], [0.17, -0.19]].map(([x, y]): Piece => [pole(0.0158, 0.04, 8).translate(x, y, 0), WORN, 0.42, 0.85]), ...[0.02, 0.32].map((x): Piece => [pole(0.0158, 0.04, 8).rotateZ(Math.PI / 2).translate(x, 0, 0), WORN, 0.42, 0.85]));
    this.hub = many([pole(0.15, 0.018, 24).rotateZ(Math.PI / 2).translate(-0.025, 0, 0), 0xa3a5a6, 0.42, 0.85], [pole(0.077, 0.05, 18).rotateZ(Math.PI / 2).translate(0.005, 0, 0), 0x4b3a2e, 0.9, 0.2], [pole(0.034, 0.04, 12).rotateZ(Math.PI / 2).translate(0.04, 0, 0), 0x2b2c2d, 0.6, 0.3]);
    this.stand = many([pole(0.058, 0.07, 12).translate(0, 0.035, 0), 0x2d4a3a, 0.5, 0.2], [pole(0.05, 0.03, 12).translate(0, 0.27, 0), 0x2d4a3a, 0.5, 0.2], ...[0, 2.1, 4.2].map((a): Piece => [pole(0.004, 0.2, 5).translate(0.05 * Math.cos(a), 0.17, 0.05 * Math.sin(a)), 0x9a9c9e, 0.4, 0.5]));
    this.parts = [this.jack, this.ram, this.bar, this.cross, this.hub, this.stand];
  }

  /** is wheel i off its hub? */
  bare(p: Person, i: number) { const { job, which } = p.now; return i === which && (job === JOB.away || job === JOB.fetch || job === JOB.spare); }

  /** how deep the tyre of wheel i is pressed in (m), which hangs or stands at m (from `from`) */
  flat(p: Person, M: Model, i: number, m: THREE.Matrix4, from: THREE.Vector3) {
    const { job, which } = p.now;
    if (!M.change || job < 0 || job > JOB.off || i !== which) return 0;
    if (job === JOB.flat) return SAG * p.sag;
    // (less and less, as it is jacked up)
    const e = m.elements;
    return clamp(M.wr - (e[13] + from.y - this.floor(e[12] + from.x, e[14] + from.z)), LIMP, SAG);
  }

  /** the lamp they work by: where it is (from `from`); true: it is the torch on their head (flat.ts: they have that on when they are away from the lantern) */
  lamp(p: Person, M: Model, at: THREE.Matrix4, from: THREE.Vector3, to: THREE.Vector3) {
    const { job, which, feet, high, face } = p.now, [x, , z] = M.at[which] ?? M.at[0];
    if ((job >= JOB.away && job <= JOB.spare) || job >= JOB.plug) { to.copy(feet).sub(from).y += high + 0.08; to.x += 0.26 * Math.sin(face); to.z += 0.26 * Math.cos(face); return true; }
    this.place(at, from, Math.sign(x) * 1.3, 0, z > 0 ? z - 1.2 : z - 1, to);
    this.stand.add(_m.makeTranslation(to));
    to.y += 0.17;
    return false;
  }

  /** the spare in its place, or wherever it is; and all there is to see of the work. at: their vehicle, from `from`; wheels: what its wheels are drawn with */
  draw(p: Person, M: Model, at: THREE.Matrix4, from: THREE.Vector3, wheels: Many) {
    const s = p.now, { job } = s, C = M.change!, hub = M.at[s.which];
    if (job < JOB.spare) wheels.add(_m.multiplyMatrices(at, C.spare));
    if (job < JOB.set || !hub) return;
    const side = Math.sign(hub[0]), hz = hub[2], face = side > 0 ? 0 : Math.PI, out = _v.set(0, 0, 0);

    // --- the jack, its ram up to the rail, its lever
    const under = smoothstep(p.jack, 0, 1), jz = hz + (hz > 0 ? -C.jack[0] : C.jack[1]);
    this.place(at, from, side * lerp(READY, C.rail[0], under), 0, jz, out);
    const rail = _a.set(side * C.rail[0], C.rail[1], jz).applyMatrix4(at).y - out.y - BODY, up = lerp(0.012, clamp(rail, 0.012, 0.5), smoothstep(p.jack, 0.8, 1));
    _q.setFromRotationMatrix(at);
    const turn = _q1.copy(_q).multiply(_q2.setFromAxisAngle(Y, face));
    this.jack.add(_m.compose(out, turn, _one));
    this.ram.add(_m.compose(_a.set(0, BODY - 0.01, 0).applyQuaternion(turn).add(out), turn, _s.set(1, up + 0.01, 1)));
    this.bar.add(_m.compose(_a.set(0.078, 0.088, 0).applyQuaternion(turn).add(out), _q2.setFromAxisAngle(Z, 0.1 + 0.42 * lever(p)).premultiply(turn), _one));

    // --- the brace: on the nuts, or on the ground beside the wheel
    const y = hub[1] + s.lift[s.which];
    if (nuts(job) && p.since > (job === JOB.loosen ? 1.9 : 0.5)) {
      const phi = (job === JOB.loosen ? 1 : -1) * TURN * brace(p);
      _a.set(hub[0] + side * 0.1, y, hz).applyMatrix4(at);
      this.cross.add(_m.compose(_a, _q2.setFromAxisAngle(X, phi + Math.PI / 2).premultiply(turn), _one));
    } else this.cross.add(_m.compose(this.place(at, from, side * 1.03, 0.017, hz + (hz > 0 ? 0.55 : -0.55), _a), _q2.setFromAxisAngle(X, Math.PI / 2).premultiply(turn), _one));

    // --- what is off the car
    const { R } = C;
    if (this.bare(p, s.which)) this.hub.add(_m.compose(_a.set(hub[0] + side * 0.03, y, hz).applyMatrix4(at), turn, _one));
    // the old one, face up beside the front of where it was; on its way there, and up again from there
    if (job >= JOB.away) {
      const lies = this.lying(at, from, side, hz, _b);
      if (job === JOB.away) {
        const f = this.local(p, at, from), far = clamp((f.z - hz) / 0.9, 0, 1), on = clamp((side * f.x - side * hub[0] - 0.64) / 0.5, 0, 1), lie = (Math.PI / 2) * smoothstep(far, 0.35, 1);
        _h.set(hub[0], y, hz).applyMatrix4(at);
        this.place(at, from, f.x - side * 0.63, R * Math.cos(lie) + LIES * Math.sin(lie), f.z + 0.3 * far, _a);
        _a.y = lerp(_h.y, _a.y, Math.max(on, smoothstep(far, 0, 0.3)));
        this.wheel(wheels, at, _a, face, lie, 0, R);
      } else if (job < JOB.back) this.wheel(wheels, at, lies, face, Math.PI / 2, 0, R);
      else this.carried(p, M, at, from, wheels, side, smoothstep(p.since, 0.3, 0.95), lies);
    }
    if (job === JOB.spare) this.carried(p, M, at, from, wheels, side, 1, null);
  }

  /** a wheel on its way between the back of the car and the hub, in the hands or rolled along, in front of whoever brings it. k: 0..1, how far it
   *  has been picked up from where it lay */
  private carried(p: Person, M: Model, at: THREE.Matrix4, from: THREE.Vector3, wheels: Many, side: number, k: number, lay: THREE.Vector3 | null) {
    const { high, which, job, lift } = p.now, C = M.change!, { R, under, rack } = C, hub = M.at[which], f = this.local(p, at, from), d = _d;
    // (down on the knees behind the car, to get at the one under it: that is further away)
    const knees = under && f.z < -2.5 ? clamp((1.06 - high) / 0.56, 0, 1) : 0, far = lerp(AHEAD, 1.26, knees), x = f.x + d.x * far, z = f.z + d.z * far;
    const back = z < -1.9 ? 1 - smoothstep(Math.abs(x), 0.8, 2) : 0, face = lerp(side > 0 ? 0 : Math.PI, Math.PI / 2, back), flat = knees * back > 0 ? smoothstep(knees, 0.05, 0.35) : 0, lie = (-Math.PI / 2) * flat;
    this.place(at, from, x, R * Math.cos(lie) + LIES * flat, z, _a);
    // its place at the back, and the hub, are not on the ground
    const home = (1 - smoothstep(Math.abs(x), 0.25, 0.8)) * (1 - smoothstep(Math.abs(z - rack[2]), under ? 0.05 : 0.35, under ? 0.5 : 0.9)), on = job === JOB.spare ? (1 - smoothstep(side * (x - hub[0]), 0.05, 0.5)) * (1 - smoothstep(Math.abs(z - hub[2]), 0.15, 0.6)) : 0;
    if (home > 0) _a.lerp(_h.set(...rack).applyMatrix4(at), home);
    if (on > 0) _a.lerp(_h.set(hub[0], hub[1] + lift[which], hub[2]).applyMatrix4(at), on);
    if (lay && k < 1) _a.lerpVectors(lay, _h.copy(_a), k);
    this.wheel(wheels, at, _a, face, lerp(Math.PI / 2, lie, k), (z * Math.cos(face) + x * Math.sin(face)) / R, R);
  }

  /** one loose wheel: which way its face looks (0: to the car's left), how far it lies over, how far it has rolled (rad) */
  private wheel(wheels: Many, at: THREE.Matrix4, to: THREE.Vector3, face: number, lie: number, roll: number, R: number) {
    _q.setFromRotationMatrix(at).multiply(_q2.setFromAxisAngle(Y, face)).multiply(_q2.setFromAxisAngle(Z, lie)).multiply(_q2.setFromAxisAngle(X, roll));
    wheels.add(_m.compose(to, _q, _one), null, R, LIMP);
  }
  private lying(at: THREE.Matrix4, from: THREE.Vector3, side: number, z: number, to: THREE.Vector3) { return this.place(at, from, side * 1.6, LIES, z + 1.2, to); }

  /** so high over the ground, there beside the car */
  private place(at: THREE.Matrix4, from: THREE.Vector3, x: number, up: number, z: number, to: THREE.Vector3) {
    to.set(x, 0, z).applyMatrix4(at);
    to.y = clamp(this.floor(to.x + from.x, to.z + from.z) - from.y, to.y - 1, to.y + 1) + up;
    return to;
  }
  /** where they stand, in the car's frame (into _f), and which way they look (into _d) */
  private local(p: Person, at: THREE.Matrix4, from: THREE.Vector3) {
    _inv.copy(at).invert();
    _d.set(Math.sin(p.now.face), 0, Math.cos(p.now.face)).transformDirection(_inv).setY(0).normalize();
    return _f.copy(p.now.feet).sub(from).applyMatrix4(_inv);
  }
}

const V = () => new THREE.Vector3(), X = new THREE.Vector3(1, 0, 0), Y = new THREE.Vector3(0, 1, 0), Z = new THREE.Vector3(0, 0, 1), _one = new THREE.Vector3(1, 1, 1);
const _a = V(), _b = V(), _d = V(), _f = V(), _h = V(), _s = V(), _v = V(), _m = new THREE.Matrix4(), _inv = new THREE.Matrix4(), _q = new THREE.Quaternion(), _q1 = new THREE.Quaternion(), _q2 = new THREE.Quaternion();
