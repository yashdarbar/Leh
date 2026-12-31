// Your own hands in leather work gloves, made to be looked at from arm's length: they change the wheels (mechanic.ts).
//
// The shape is one skin over bones and flesh: a hand laid flat is written down as distances (`flesh`), melted together where a
// real one is, and small squares are drawn over it, once. Every point of the skin knows which finger it is on, how far along
// it, and where round it. A grip bends the line inside each finger, in a small bow at every joint, and the skin goes with it:
// so nothing comes apart or gets thin, however far a finger bends. The wrist bends the same way, to where the forearm goes.
//
// All of it is the left hand, and the right one is its mirror. Its frame is the rider's (rider.ts): z to the fingers, y out of
// the back of the hand, the thumb on the side of -x; the wrist is at WRIST, and the palm looks down on y = PALM.
import * as THREE from 'three';
import { noiseAt } from './noisetex';

const { smoothstep, clamp, lerp } = THREE.MathUtils;
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);

/** where the palm is, on which things lie; and the wrist */
export const PALM = 0.0135;
const WRIST = V(0, 0.03, -0.072);

/** a finger: its first joint, which way it goes and which way its nail looks; how far along it the other two joints are, and
 *  the middle of its tip; how thick it is at each of these four */
interface Digit { at: THREE.Vector3; x: THREE.Vector3; y: THREE.Vector3; z: THREE.Vector3; joints: [number, number, number]; tip: number; r: number[]; bow: number[] }
const digit = (at: number[], way: number[], nail: number[], a: number, b: number, tip: number, r: number[], bow: number[]): Digit => {
  const z = V(...way).normalize(), y = V(...nail), x = V().crossVectors(y.addScaledVector(z, -y.dot(z)).normalize(), z);
  return { at: V(...at), x, y, z, joints: [0, a, b], tip, r, bow };
};
const fan = (deg: number) => [Math.sin((deg * Math.PI) / 180), 0, Math.cos((deg * Math.PI) / 180)], BACK = [0, 1, 0], BOW = [0.02, 0.016, 0.013];
/** the thumb, and the fingers from it to the little one */
export const DIGITS: Digit[] = [
  digit([-0.024, 0.022, -0.052], [-0.5, -0.22, 0.84], [-0.6, 0.75, -0.1], 0.044, 0.077, 0.1, [0.0145, 0.0128, 0.0122, 0.0106], [0.024, 0.018, 0.015]),
  digit([-0.0315, 0.031, 0.019], fan(-9), BACK, 0.044, 0.07, 0.08, [0.0118, 0.0109, 0.0101, 0.0093], BOW),
  digit([-0.01, 0.0335, 0.021], fan(-1.5), BACK, 0.048, 0.077, 0.0885, [0.012, 0.0111, 0.0103, 0.0095], BOW),
  digit([0.0115, 0.032, 0.015], fan(6), BACK, 0.044, 0.071, 0.082, [0.0116, 0.0107, 0.01, 0.0092], BOW),
  digit([0.0305, 0.0275, 0.005], fan(16), BACK, 0.034, 0.055, 0.0645, [0.0107, 0.0098, 0.0091, 0.0084], BOW),
];

/** how the fingers are held. For each: bent, spread (to the little finger's side) and rolled at its first joint, bent at the other two (rad) */
export type Grip = number[][];
/** The grips, found by closing the fingers of this very hand round the thing until they touch it (the test tool grips.ts) */
export const GRIPS = {
  // round a bar: the arms of the brace, the end of the jack's lever, and the handle of the plug tool, which sticks out between two fingers
  brace: [[0.31, -0.53, 0.45, 0.88, 1.04], [1.6, -0.01, 0, 1.66, 0.71], [1.6, -0.05, 0.01, 1.71, 0.73], [1.45, -0.08, 0.02, 1.74, 0.77], [0.87, -0.06, 0.02, 1.77, 0.43]],
  lever: [[0.66, -0.6, 0.86, 0.44, 0.82], [1.37, -0.12, 0.02, 1.29, 0.62], [1.44, -0.1, 0.02, 1.27, 0.81], [1.24, -0.06, 0.02, 1.32, 0.7], [0.71, 0.03, 0.01, 1.35, 0.45]],
  plug: [[0.43, -0.53, 0.49, 0.68, 0.98], [1.48, -0.24, -0.11, 1.51, 0.51], [1.3, -0.34, -0.12, 1.72, 0.23], [1.14, 0.21, 0.12, 1.7, 0.37], [0.78, 0.02, 0.02, 1.58, 0.44]],
  // a nut in the tips of the thumb and two fingers; and let go of
  nut: [[0.69, -0.06, 1.04, -0.02, 0.06], [0.63, 0.2, 0.06, 0.87, 0.25], [0.64, 0.1, -0.03, 1.05, 0.38], [0.98, 0, 0, 1, 0.6], [1.02, 0, 0, 1.08, 0.65]],
  let: [[0.42, -0.2, 0.9, 0.02, 0.04], [0.42, 0.16, 0.05, 0.6, 0.2], [0.45, 0.08, -0.02, 0.75, 0.3], [0.8, 0, 0, 0.85, 0.5], [0.88, 0, 0, 0.95, 0.55]],
  // flat on the side of a tyre, and over its tread
  flat: [[-0.3, 0.12, 0, 0.1, 0.12], [0.1, -0.05, 0, 0.02, 0], [0.12, -0.01, 0, 0.01, 0], [0.12, 0.02, 0, 0.01, 0], [0.09, 0.05, 0, 0.02, 0]],
  drape: [[-0.2, 0.05, -0.1, 0.12, 0.15], [0.24, -0.04, 0, 0.08, 0.01], [0.27, -0.01, 0, 0.11, 0], [0.25, 0.02, 0, 0.07, 0.01], [0.18, 0.05, 0, 0.02, 0.01]],
  // the hollow of the hand with the nuts in it, and the same turned over them on the ground
  cup: [[0.12, 0.1, 0.35, 0.25, 0.3], [0.42, 0.02, 0, 0.4, 0.28], [0.4, 0, 0, 0.42, 0.3], [0.46, -0.03, 0, 0.45, 0.32], [0.55, -0.1, 0, 0.5, 0.35]],
  heap: [[-0.1, -0.04, 0.2, 0.35, 0.4], [0.05, -0.02, 0, 0.75, 0.47], [0.04, 0, 0, 0.75, 0.46], [0.07, 0.02, 0, 0.75, 0.46], [0.12, 0.04, 0, 0.75, 0.47]],
  // nothing in it: hanging down, and opening for what comes next
  rest: [[0.15, -0.05, 0.3, 0.25, 0.3], [0.34, 0, 0, 0.5, 0.28], [0.42, 0, 0, 0.58, 0.32], [0.5, 0, 0, 0.62, 0.36], [0.56, -0.02, 0, 0.62, 0.38]],
  wide: [[-0.15, -0.35, 0.3, 0.15, 0.15], [0.2, -0.05, 0, 0.34, 0.18], [0.24, -0.01, 0, 0.36, 0.2], [0.28, 0.03, 0, 0.4, 0.22], [0.3, 0.08, 0, 0.42, 0.22]],
} satisfies Record<string, Grip>;
/** where the middle of the nut is in the grip `nut`, and which way it looks from there: away from the hand */
export const NUT_AT = [-0.0225, -0.0391, 0.0387], NUT_TO = [0, -0.76, 0.65];
/** and where they lie in the hollow of the hand, six at the most */
export const HOLLOW = [[-0.013, 0.0035, -0.036], [0.012, 0.0035, -0.034], [-0.001, 0.0035, -0.012], [0.023, 0.0035, -0.011], [-0.024, 0.0035, -0.011], [0.011, 0.0035, 0.01]];
export type GripName = keyof typeof GRIPS;

// --- the shape ----------------------------------------------------------------------------------------------
/** a bone with flesh round it, from a to b, as thick as ra there and rb here */
type Bone = { x: number; y: number; z: number; u: number; v: number; w: number; l: number; r: number; dr: number };
const bone = (a: THREE.Vector3, b: THREE.Vector3, ra: number, rb: number): Bone => ({ x: a.x, y: a.y, z: a.z, u: b.x - a.x, v: b.y - a.y, w: b.z - a.z, l: 1 / a.distanceToSquared(b), r: ra, dr: rb - ra });
const off = (o: Bone, x: number, y: number, z: number) => {
  const dx = x - o.x, dy = y - o.y, dz = z - o.z, t = clamp((dx * o.u + dy * o.v + dz * o.w) * o.l, 0, 1), a = dx - t * o.u, b = dy - t * o.v, c = dz - t * o.w;
  return Math.sqrt(a * a + b * b + c * c) - o.r - t * o.dr;
};
/** the nearer of the two, melted together over k */
const melt = (a: number, b: number, k: number) => { const h = Math.max(0, k - Math.abs(a - b)) / k; return Math.min(a, b) - h * h * k * 0.25; };
const along = (d: Digit, s: number) => V().copy(d.at).addScaledVector(d.z, s);
const chain = (d: Digit) => { const at = [0, d.joints[1], d.joints[2], d.tip]; return [0, 1, 2].map((i) => bone(along(d, at[i]), along(d, at[i + 1]), d.r[i], d.r[i + 1])); };
const THUMB = chain(DIGITS[0]), FINGERS = DIGITS.slice(1).map(chain);
const HAND: Bone[] = [
  ...DIGITS.slice(1).map((d) => bone(V(d.at.x * 0.6, 0.0305, -0.058), d.at, 0.0155, d.r[0] + 0.0012)),
  // the pads: under the fingers, of the thumb, on the outer edge
  bone(V(-0.029, 0.0245, 0.006), V(0.029, 0.0235, -0.008), 0.0112, 0.0108), bone(V(-0.019, 0.022, -0.054), V(-0.031, 0.0215, -0.022), 0.0128, 0.0118), bone(V(0.02, 0.024, -0.055), V(0.0295, 0.0235, -0.02), 0.0125, 0.012),
];
/** the skin between thumb and hand */
const WEB = bone(along(DIGITS[0], 0.036), V(-0.031, 0.028, -0.004), 0.0072, 0.008);
/** the wrist and the cuff: [how far along, half as wide, half as thick] */
const CUFF = [[-0.05, 0.031, 0.0195], [-0.066, 0.0308, 0.0208], [-0.078, 0.0312, 0.0222], [-0.094, 0.0352, 0.0272], [-0.13, 0.0395, 0.0322]];
function cuff(x: number, y: number, z: number) {
  let i = 0;
  while (i < CUFF.length - 2 && z < CUFF[i + 1][0]) i++;
  const [z0, a0, b0] = CUFF[i], [z1, a1, b1] = CUFF[i + 1], t = clamp((z - z0) / (z1 - z0), 0, 1), a = lerp(a0, a1, t), b = lerp(b0, b1, t);
  return Math.max((Math.hypot(x / a, (y - WRIST.y) / b) - 1) * b, z - CUFF[0][0], CUFF[CUFF.length - 1][0] - z);
}
const least = (list: Bone[], x: number, y: number, z: number) => { let d = 1; for (const o of list) d = Math.min(d, off(o, x, y, z)); return d; };
const thumb = (x: number, y: number, z: number) => least(THUMB, x, y, z);
/** everything but the thumb */
function rest(x: number, y: number, z: number) {
  let d = 1, f = 1;
  for (const o of HAND) d = melt(d, off(o, x, y, z), 0.011);
  d = melt(d, cuff(x, y, z), 0.014);
  for (const o of FINGERS) f = Math.min(f, least(o, x, y, z));
  return melt(d, f, 0.008);
}
/** how far a point is from the skin of a hand laid flat (below 0: inside). The leather is a little loose on it */
function flesh(x: number, y: number, z: number) {
  const d = melt(melt(rest(x, y, z), thumb(x, y, z), 0.014), off(WEB, x, y, z), 0.012);
  return Math.abs(d) > 0.004 ? d : d - 0.00055 * Math.sin(x * 260 + 1.7 * Math.sin(z * 170)) * Math.sin(z * 210 + 1.3 * Math.sin(y * 240 + 2)) * Math.sin(y * 190 + x * 120);
}

/** where the picture of the leather lies on it: the hand from above, and beside it from below */
const LAID = { x0: -0.095, x1: 0.061, z0: -0.131, z1: 0.125 };
/** the step of the bent lines (m), and where along a finger they begin */
export const DS = 0.0025, FROM = -0.015;

interface Skin {
  n: number; index: number[]; uv: Float32Array; color: Float32Array; pos: Float32Array; nor: Float32Array;
  /** the fingers each point goes with: from `first[i]` to `first[i + 1]` which one (-1: the hand), how much, from which row of its bent line on,
   *  and where: across, out, how far to the next row; and its normal there */
  first: Uint32Array; who: Int8Array; much: Float32Array; row: Uint16Array; at: Float32Array;
  /** which row of the bent wrist it goes with (0: it does not) */
  cuffed: Float32Array;
}
let made: Skin | null = null;
function* sew(): Generator<void, void> {
  const C = 0.0031, x0 = -0.1, y0 = -0.018, z0 = -0.134, nx = 54, ny = 28, nz = 85, F = new Float32Array(nx * ny * nz), at = (i: number, j: number, k: number) => (k * ny + j) * nx + i;
  // (most of the room is far from the hand: block by block)
  const B = 4;
  for (let k = 0; k < nz; k += B) for (let j = 0; j < ny; j += B) for (let i = 0; i < nx; i += B) {
    const m = (B - 1) / 2, d = flesh(x0 + (i + m) * C, y0 + (j + m) * C, z0 + (k + m) * C), near = Math.abs(d) < 0.0135;
    for (let c = k; c < Math.min(nz, k + B); c++) for (let b = j; b < Math.min(ny, j + B); b++) for (let a = i; a < Math.min(nx, i + B); a++) F[at(a, b, c)] = near ? flesh(x0 + a * C, y0 + b * C, z0 + c * C) : d;
    if (!i) yield;
  }
  // a point in every little cube the skin goes through, and four of them make a square
  const cell = new Int32Array(F.length).fill(-1), P: number[] = [], N: number[] = [], e = 0.0006;
  const slope = (p: number[]) => { const [x, y, z] = p, g = [flesh(x + e, y, z) - flesh(x - e, y, z), flesh(x, y + e, z) - flesh(x, y - e, z), flesh(x, y, z + e) - flesh(x, y, z - e)], l = 1 / (Math.hypot(...g) || 1); return g.map((v) => v * l); };
  for (let k = 0; k < nz - 1; k++) for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) {
    if (!i && !(j % 7)) yield;
    let n = 0, x = 0, y = 0, z = 0;
    for (let q = 0; q < 12; q++) {
      const [a, b] = EDGES[q], [ax, ay, az] = CORNER[a], [bx, by, bz] = CORNER[b], f = F[at(i + ax, j + ay, k + az)], g = F[at(i + bx, j + by, k + bz)];
      if (f < 0 === g < 0) continue;
      const t = f / (f - g);
      x += i + lerp(ax, bx, t); y += j + lerp(ay, by, t); z += k + lerp(az, bz, t); n++;
    }
    if (!n) continue;
    const p = [x0 + (x / n) * C, y0 + (y / n) * C, z0 + (z / n) * C];
    // (and on to the skin itself)
    for (let r = 0; r < 2; r++) { const d = flesh(p[0], p[1], p[2]), g = slope(p); for (let c = 0; c < 3; c++) p[c] -= g[c] * d; }
    cell[at(i, j, k)] = P.length / 3; P.push(...p); N.push(...slope(p));
  }
  const tri: number[] = [], square = (a: number, b: number, c: number, d: number) => {
    // (split along its shorter diagonal, and turned right side out)
    const far = (u: number, v: number) => Math.hypot(P[u * 3] - P[v * 3], P[u * 3 + 1] - P[v * 3 + 1], P[u * 3 + 2] - P[v * 3 + 2]);
    for (const t of far(a, c) < far(b, d) ? [[a, b, c], [a, c, d]] : [[a, b, d], [b, c, d]]) {
      _a.fromArray(P, t[0] * 3); _b.fromArray(P, t[1] * 3).sub(_a); _c.fromArray(P, t[2] * 3).sub(_a); _b.cross(_c); _c.fromArray(N, t[0] * 3).add(_a.fromArray(N, t[1] * 3));
      if (_b.dot(_c) < 0) tri.push(t[0], t[2], t[1]); else tri.push(...t);
    }
  };
  for (let k = 1; k < nz - 1; k++) for (let j = 1; j < ny - 1; j++) for (let i = 1; i < nx - 1; i++) {
    if (i === 1 && j === 1) yield;
    const f = F[at(i, j, k)] < 0;
    if (f !== F[at(i + 1, j, k)] < 0) square(cell[at(i, j, k)], cell[at(i, j - 1, k)], cell[at(i, j - 1, k - 1)], cell[at(i, j, k - 1)]);
    if (f !== F[at(i, j + 1, k)] < 0) square(cell[at(i, j, k)], cell[at(i - 1, j, k)], cell[at(i - 1, j, k - 1)], cell[at(i, j, k - 1)]);
    if (f !== F[at(i, j, k + 1)] < 0) square(cell[at(i, j, k)], cell[at(i - 1, j, k)], cell[at(i - 1, j - 1, k)], cell[at(i, j - 1, k)]);
  }
  // the back of the hand and its palm have a picture each: a point on the edge is there twice
  const twin = new Map<number, number>(), index: number[] = [], pos: number[] = [], nor: number[] = [], uv: number[] = [], color: number[] = [];
  yield;
  for (let t = 0; t < tri.length; t += 3) {
    if (!(t % 600)) yield;
    const below = N[tri[t] * 3 + 1] + N[tri[t + 1] * 3 + 1] + N[tri[t + 2] * 3 + 1] < 0 ? 1 : 0;
    for (let c = 0; c < 3; c++) {
      const v = tri[t + c], key = v * 2 + below;
      let to = twin.get(key);
      if (to === undefined) {
        twin.set(key, (to = pos.length / 3));
        const p = P.slice(v * 3, v * 3 + 3), n = N.slice(v * 3, v * 3 + 3);
        pos.push(...p); nor.push(...n);
        uv.push((below + (p[0] - LAID.x0) / (LAID.x1 - LAID.x0)) / 2, (p[2] - LAID.z0) / (LAID.z1 - LAID.z0));
        // (it is darker down between the fingers)
        const open = clamp(flesh(p[0] + n[0] * 0.011, p[1] + n[1] * 0.011, p[2] + n[2] * 0.011) / 0.011, 0, 1), k = 0.42 + 0.58 * open;
        color.push(k, k, k);
      }
      index.push(to);
    }
  }
  const n = pos.length / 3, first = new Uint32Array(n + 1), who: number[] = [], much: number[] = [], on: number[] = [], row: number[] = [], cuffed = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    if (!(i % 300)) yield;
    const [x, y, z] = pos.slice(i * 3, i * 3 + 3), list = goes(x, y, z);
    for (const [d, w] of list) {
      who.push(d); much.push(w);
      if (d < 0) { on.push(0, 0, 0, 0, 0, 0); row.push(0); continue; }
      const g = DIGITS[d], f = clamp((_a.set(x, y, z).sub(g.at).dot(g.z) - FROM) / DS, 0, COUNT[d] - 1.001), k = Math.floor(f); _b.fromArray(nor, i * 3);
      on.push(_a.dot(g.x), _a.dot(g.y), f - k, _b.dot(g.x), _b.dot(g.y), _b.dot(g.z)); row.push(k * ROW);
    }
    first[i + 1] = who.length;
    cuffed[i] = clamp((WRIST.z + 0.02 - z) / DS, 0, 38.99);
  }
  made = { n, index, uv: new Float32Array(uv), color: new Float32Array(color), pos: new Float32Array(pos), nor: new Float32Array(nor), first, who: new Int8Array(who), much: new Float32Array(much), at: new Float32Array(on), row: new Uint16Array(row), cuffed };
}
const CORNER = [[0, 0, 0], [1, 0, 0], [0, 1, 0], [1, 1, 0], [0, 0, 1], [1, 0, 1], [0, 1, 1], [1, 1, 1]], EDGES = [[0, 1], [2, 3], [4, 5], [6, 7], [0, 2], [1, 3], [4, 6], [5, 7], [0, 4], [1, 5], [2, 6], [3, 7]];

/** which fingers a point of the skin goes with, and how much (-1: with the hand) */
function goes(x: number, y: number, z: number) {
  const t = smoothstep(rest(x, y, z) - thumb(x, y, z), -0.011, 0.012), list: [number, number][] = [], p = _a.set(x, y, z);
  // the two nearest fingers: on the skin between them it is a little of both
  const near = DIGITS.slice(1).map((d, i) => { const q = _b.subVectors(p, d.at), s = q.dot(d.z); return { i: i + 1, s, d: Math.hypot(q.dot(d.x), q.dot(d.y), Math.max(0, s - d.tip), Math.max(0, FROM - s)) }; }).sort((a, b) => a.d - b.d), [a, b] = near;
  const w = 0.5 + 0.5 * clamp((b.d - a.d) / lerp(0.011, 0.001, smoothstep(a.s, 0.006, 0.024)), 0, 1);
  let hand = 0;
  for (const [f, k] of [[a, w], [b, 1 - w]] as const) if (f.s <= FROM) hand += k * (1 - t); else if (k * (1 - t) > 0.01) list.push([f.i, k * (1 - t)]);
  const g = DIGITS[0];
  if (_b.subVectors(p, g.at).dot(g.z) <= FROM) hand += t; else if (t > 0.01) list.push([0, t]);
  if (hand > 0.01) list.push([-1, hand]);
  const all = list.reduce((s, [, k]) => s + k, 0);
  return list.map(([d, k]): [number, number] => [d, k / all]);
}

// --- the leather ---------------------------------------------------------------------------------------------
/** what the gloves are made of: brown leather, sewn along the fingers, with a second layer on the palm; old, and greasy from work */
let cloth: { map: THREE.DataTexture; normalMap: THREE.DataTexture } | null = null;
function* tan(): Generator<void, void> {
  const W = 320, H = 536, wide = (LAID.x1 - LAID.x0) / W, long = (LAID.z1 - LAID.z0) / H, up = new Float32Array(W * 2 * H), rgb = new Uint8Array(W * 2 * H * 4), nor = new Uint8Array(W * 2 * H * 4);
  const line = (d: number, w: number) => { const q = (d * d) / (w * w); return q > 9 ? 0 : Math.exp(-q); }, ridge = (n: number) => { const q = 1 - Math.abs(2 * n - 1); return q * q; };
  const flat = DIGITS.map((d) => { const m = Math.hypot(d.z.x, d.z.z); return { d, m, x: d.z.x / m, z: d.z.z / m }; });
  const seg = (x: number, z: number, [ax, az, bx, bz]: number[]) => { const u = bx - ax, v = bz - az, t = clamp(((x - ax) * u + (z - az) * v) / (u * u + v * v), 0, 1); return Math.hypot(x - ax - t * u, z - az - t * v); };
  // three tucks on the back, from between the knuckles
  const tucks = [1, 2, 3].map((i) => { const a = DIGITS[i].at, b = DIGITS[i + 1].at, x = (a.x + b.x) / 2; return [x, (a.z + b.z) / 2 - 0.008, x * 0.74, -0.042]; });
  for (let below = 0; below < 2; below++) for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
    if (!i) yield;
    const x = LAID.x0 + (i + 0.5) * wide, z = LAID.z0 + (j + 0.5) * long, k = j * W * 2 + below * W + i;
    // the finger it is on: how far along it, how far to its side, how far in from its edge
    let on = -1, s = 0, u = 0, edge = -1, r = 0;
    for (let n = 0; n < 5; n++) {
      const { d, m, x: a, z: b } = flat[n], dx = x - d.at.x, dz = z - d.at.z, q = (dx * a + dz * b) / m;
      if (q < -0.01) continue;
      const [, p1, p2] = d.joints, R = q < p1 ? lerp(d.r[0], d.r[1], clamp(q / p1, 0, 1)) : q < p2 ? lerp(d.r[1], d.r[2], (q - p1) / (p2 - p1)) : lerp(d.r[2], d.r[3], clamp((q - p2) / (d.tip - p2), 0, 1)), c = dx * b - dz * a, e = R - Math.hypot(c, Math.max(0, q - d.tip));
      if (e > edge) { on = n; s = q; u = c; edge = e; r = R; }
    }
    const f = on < 0 || (on === 0 && x > -0.036) ? 0 : smoothstep(s, on ? 0.008 : 0.034, on ? 0.022 : 0.046), g = 1 - f;
    let h = 0, dark = 0, pale = 0, thread = 0;
    /** a seam: two edges of leather turned in, and the stitches beside it. t: how far along it */
    const seam = (d: number, t: number, k: number) => { h += k * (0.0005 * line(Math.abs(d) - 0.0013, 0.0009) - 0.0008 * line(d, 0.0006)); dark += 0.75 * k * line(d, 0.0007); if (Math.abs((((t / 0.0036) % 1) + 1) % 1 - 0.5) < 0.31) thread += k * line(d - 0.0021, 0.0005); };
    const n1 = noiseAt(0, x * 7 + 0.3 * below, z * 7), n2 = noiseAt(3, x * 5 + 0.37, z * 5 + 0.21 * below), n3 = noiseAt(0, x * 21 + 0.1, z * 21 + 0.4 * below), fine = noiseAt(3, x * 46, z * 46 + 0.5 * below);
    // the leather itself: its grain, and the small folds of use
    h += 0.00014 * (fine - 0.5) + 0.0003 * ridge(n1) * (0.35 + 0.65 * g) + 0.00013 * ridge(n3);
    dark += 0.09 * (1 - ridge(n1)) + 0.06 * (1 - ridge(n3));
    if (f > 0) {
      const { joints: [, p1, p2], tip } = flat[on].d;
      // it folds across at every joint: several small folds on the back, one or two deep ones inside
      for (const [p, big] of [[on ? 0.021 : 0.03, 0.4], [p1, 1], [p2, 0.8]]) {
        const bent = s - p + 9 * u * u * (below ? -1 : 1) + 0.0012 * (n3 - 0.5);
        if (Math.abs(bent) > 0.014) continue;
        if (below) { const l = line(bent, 0.0011) + 0.6 * line(bent - 0.0042, 0.0009); h -= f * big * 0.0008 * l; dark += f * big * 0.5 * l; }
        else { const l = line(bent, 0.0008) + 0.8 * line(bent - 0.0034, 0.0008) + 0.8 * line(bent + 0.0034, 0.0008) + 0.45 * line(bent - 0.0068, 0.0008) + 0.45 * line(bent + 0.0068, 0.0008); h -= f * big * 0.0004 * l; dark += f * big * 0.26 * l; pale += f * big * 0.5 * line(s - p, 0.007) * line(u, r * 0.6); }
      }
      // sewn along both sides and round the tip
      seam(edge - (below ? 0.0016 : 0.0024), s, f * (below ? 0.8 : 1));
      // what touches everything is worn dark and smooth
      const pad = smoothstep(s, tip - 0.02, tip + 0.002);
      dark += f * (below ? 0.34 : 0.24) * pad * (0.4 + n2);
      pale += f * 0.2 * line(u, r * 0.35) * (below ? 0 : 1);
    }
    if (g > 0) {
      if (!below) {
        for (const [q, l] of tucks.entries()) { const d = seg(x, z, l), k = g * smoothstep(z, -0.046, -0.038); h += k * 0.0011 * line(d, 0.0012); dark += k * 0.5 * line(d - 0.0019, 0.0008); if (((z / 0.0036 + q * 0.3) % 1 + 1) % 1 < 0.62) thread += 0.7 * k * line(d - 0.0008, 0.0005); }
        // worn pale over the knuckles, and folds behind them
        for (const d of DIGITS.slice(1)) { const q = Math.hypot(x - d.at.x, (z - d.at.z - 0.002) * 1.1); pale += g * 0.45 * line(q, 0.0075); }
        // drawn together by a rubber band over the wrist
        const band = line(z + 0.073, 0.009); h += 0.00045 * band * Math.sin(x * 1300 + 5 * n1); dark += band * (0.12 - 0.12 * Math.sin(x * 1300 + 5 * n1));
        for (const q of [-0.0665, -0.073, -0.0795]) { h -= 0.0006 * line(z - q, 0.0007); dark += 0.3 * line(z - q, 0.0008); }
      } else {
        // the second layer, sewn on
        const q = Math.max(Math.abs(x - 0.0045 - 0.12 * z) - 0.0335, Math.abs(z + 0.0205) - 0.0285), c = Math.hypot(Math.max(0, Math.abs(x - 0.0045 - 0.12 * z) - 0.0255), Math.max(0, Math.abs(z + 0.0205) - 0.0205)) - 0.008, d = q > -0.008 ? c : q;
        h += g * 0.0007 * smoothstep(d, 0.0006, -0.0006); seam(d + 0.0022, x + z, g * 0.7); dark += g * (0.3 * line(d - 0.0005, 0.0009) + 0.16 * smoothstep(d, 0, -0.002));
        // the lines of the palm, and the grease on it
        for (const [cx, cz, R, k] of [[-0.052, -0.05, 0.043, 1], [0.006, 0.055, 0.062, 0.8], [-0.012, 0.062, 0.079, 0.6]]) { const l = line(Math.hypot(x - cx, z - cz) - R + 0.003 * (n3 - 0.5), 0.0013); h -= g * k * 0.0009 * l; dark += g * k * 0.45 * l; }
        dark += g * 0.28 * smoothstep(n2, 0.42, 0.72) * smoothstep(z, -0.06, -0.03);
      }
      // round the thumb's root
      const t = Math.hypot(x + 0.043, z + 0.033) - 0.0235; seam(t, Math.atan2(z + 0.033, x + 0.043) * 0.0235, g * 0.8 * smoothstep(x, -0.045, -0.036));
      // the loose cuff
      const cuff = smoothstep(z, -0.083, -0.092); h += cuff * 0.0006 * Math.sin(z * 420 + 4 * n1 + 18 * x);
    }
    up[k] = h;
    // brown, darker in every fold and where the grease is, pale where it is rubbed; and dust
    const worn = clamp(pale, 0, 1) * 0.55, deep = Math.exp(-1.05 * dark - 0.3 * smoothstep(n2, 0.45, 0.8)), v = (0.86 + 0.28 * n1 + 0.14 * (fine - 0.5)) * deep, w = clamp(thread, 0, 1) * 0.7;
    for (let c = 0; c < 3; c++) rgb[k * 4 + c] = clamp(lerp(lerp(HIDE[c], RUBBED[c], worn) * v + GREASE[c] * (1 - deep) * 0.6, THREAD[c], w), 0, 255);
    rgb[k * 4 + 3] = 255;
  }
  for (let j = 0; j < H; j++) for (let i = 0; i < W * 2; i++) {
    if (!i && !(j % 6)) yield;
    const lo = i < W ? 0 : W, at = (a: number, b: number) => up[clamp(b, 0, H - 1) * W * 2 + clamp(a, lo, lo + W - 1)], k = (j * W * 2 + i) * 4;
    const sx = -(at(i + 1, j) - at(i - 1, j)) / (2 * wide), sy = -(at(i, j + 1) - at(i, j - 1)) / (2 * long), l = 1 / Math.sqrt(sx * sx + sy * sy + 1);
    nor[k] = Math.round((sx * l * 0.5 + 0.5) * 255); nor[k + 1] = Math.round((sy * l * 0.5 + 0.5) * 255); nor[k + 2] = Math.round((l * 0.5 + 0.5) * 255); nor[k + 3] = 255;
  }
  const tex = (d: Uint8Array) => { const t = new THREE.DataTexture(d, W * 2, H, THREE.RGBAFormat); t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 8; t.needsUpdate = true; return t; };
  const map = tex(rgb), normalMap = tex(nor);
  map.colorSpace = THREE.SRGBColorSpace;
  cloth = { map, normalMap };
}
let work: Generator<void, void> | null = null;
/** Makes the gloves, for so many ms and no longer: a little in every frame, long before anyone sees them. True when all is done */
export function prepare(ms = Infinity) {
  if (made && cloth) return true;
  work ??= (function* () { yield* sew(); yield* tan(); })();
  const from = performance.now();
  while (!work.next().done) if (performance.now() - from > ms) return false;
  work = null;
  return true;
}
export function leather() { prepare(); return cloth!; }
const HIDE = [158, 121, 80], RUBBED = [188, 152, 108], GREASE = [44, 37, 31], THREAD = [206, 188, 152];

// --- a hand --------------------------------------------------------------------------------------------------
/** the bent line of a finger, a row for every step along it: its middle, its three axes, and how far a knuckle stands out */
export const ROW = 13, COUNT = DIGITS.map((d) => Math.ceil((d.tip + 0.0125 - FROM) / DS) + 2);
export function bent(d: Digit, [flex, side, roll, second, third]: number[], n: number, to: Float32Array) {
  const at = _a.copy(d.at).addScaledVector(d.z, FROM), was = _b.copy(d.z), [, p1, p2] = d.joints;
  _m.makeBasis(d.x, d.y, d.z); _q.setFromRotationMatrix(_m);
  for (let k = 0; k < n; k++) {
    const s = FROM + k * DS, w = [0, p1, p2].map((p, i) => smoothstep(s, p - d.bow[i] / 2, p + d.bow[i] / 2));
    _q1.copy(_q).multiply(_q2.setFromAxisAngle(Y, side * w[0])).multiply(_q2.setFromAxisAngle(X, flex * w[0])).multiply(_q2.setFromAxisAngle(Z, roll * w[0])).multiply(_q2.setFromAxisAngle(X, second * w[1] + third * w[2]));
    const z = _c.set(0, 0, 1).applyQuaternion(_q1);
    if (k) at.addScaledVector(was, DS / 2).addScaledVector(z, DS / 2);
    was.copy(z);
    at.toArray(to, k * ROW); z.toArray(to, k * ROW + 9);
    _c.set(1, 0, 0).applyQuaternion(_q1).toArray(to, k * ROW + 3); _c.set(0, 1, 0).applyQuaternion(_q1).toArray(to, k * ROW + 6);
    to[k * ROW + 12] = 0.1 * Math.sin(clamp(flex, 0, 2) / 2) * Math.exp(-((s / 0.009) ** 2)) + 0.24 * Math.sin(clamp(second, 0, 2) / 2) * Math.exp(-(((s - p1) / 0.0065) ** 2)) + 0.2 * Math.sin(clamp(third, 0, 2) / 2) * Math.exp(-(((s - p2) / 0.0055) ** 2));
  }
}

export class Hand {
  readonly mesh: THREE.Mesh;
  private pos: THREE.BufferAttribute;
  private nor: THREE.BufferAttribute;
  private lines = COUNT.map((n) => new Float32Array(n * ROW));
  private wrist = new Float32Array(40 * 12);

  constructor(private side: 1 | -1, mat: THREE.Material) {
    prepare();
    const s = made!, g = new THREE.BufferGeometry();
    g.setAttribute('position', (this.pos = new THREE.BufferAttribute(s.pos.slice(), 3).setUsage(THREE.DynamicDrawUsage)));
    g.setAttribute('normal', (this.nor = new THREE.BufferAttribute(s.nor.slice(), 3).setUsage(THREE.DynamicDrawUsage)));
    g.setAttribute('uv', new THREE.BufferAttribute(s.uv, 2)); g.setAttribute('color', new THREE.BufferAttribute(s.color, 3)); g.setIndex(s.index);
    this.mesh = new THREE.Mesh(g, mat);
    this.mesh.castShadow = this.mesh.receiveShadow = true;
    this.mesh.frustumCulled = false;
    this.mesh.scale.x = side;
  }

  /** the hand at p, turned as q, its fingers held like this; the forearm goes from the wrist to where `fore` points */
  draw(p: THREE.Vector3, q: THREE.Quaternion, grip: Grip, fore: THREE.Vector3) {
    const { mesh, lines, wrist, side } = this, s = made!, P = this.pos.array as Float32Array, N = this.nor.array as Float32Array;
    mesh.position.copy(p); mesh.quaternion.copy(q);
    for (const [i, d] of DIGITS.entries()) bent(d, grip[i], COUNT[i], lines[i]);
    // the wrist: the same, backwards
    const to = _d.copy(fore).applyQuaternion(_q3.copy(q).invert()).normalize(); to.x *= side;
    _q3.setFromUnitVectors(_c.set(0, 0, -1), to);
    const at = _a.copy(WRIST); at.z += 0.02; const was = _b.set(0, 0, -1);
    for (let k = 0; k < 40; k++) {
      _q1.identity().slerp(_q3, smoothstep(k * DS, 0.002, 0.038));
      const z = _c.set(0, 0, -1).applyQuaternion(_q1);
      if (k) at.addScaledVector(was, DS / 2).addScaledVector(z, DS / 2);
      was.copy(z);
      at.toArray(wrist, k * 12); z.negate().toArray(wrist, k * 12 + 9);
      _c.set(1, 0, 0).applyQuaternion(_q1).toArray(wrist, k * 12 + 3); _c.set(0, 1, 0).applyQuaternion(_q1).toArray(wrist, k * 12 + 6);
    }
    const { pos, nor, first, who, much, row, at: A, cuffed } = s, W = wrist;
    for (let i = 0, o = 0, e = 0; i < s.n; i++, o += 3) {
      let x = 0, y = 0, z = 0, a = 0, b = 0, c = 0;
      for (const to = first[i + 1]; e < to; e++) {
        const w = much[e];
        if (who[e] < 0) { x += w * pos[o]; y += w * pos[o + 1]; z += w * pos[o + 2]; a += w * nor[o]; b += w * nor[o + 1]; c += w * nor[o + 2]; continue; }
        const L = lines[who[e]], t = e * 6, h = w * A[t + 2], l = w - h, j = row[e], m = j + ROW, u = A[t], n0 = A[t + 3], n1 = A[t + 4], n2 = A[t + 5];
        const v = A[t + 1] > 0 ? A[t + 1] * (1 + L[j + 12]) : A[t + 1];
        const Xx = L[j + 3] * l + L[m + 3] * h, Xy = L[j + 4] * l + L[m + 4] * h, Xz = L[j + 5] * l + L[m + 5] * h, Yx = L[j + 6] * l + L[m + 6] * h, Yy = L[j + 7] * l + L[m + 7] * h, Yz = L[j + 8] * l + L[m + 8] * h;
        x += L[j] * l + L[m] * h + Xx * u + Yx * v; y += L[j + 1] * l + L[m + 1] * h + Xy * u + Yy * v; z += L[j + 2] * l + L[m + 2] * h + Xz * u + Yz * v;
        a += Xx * n0 + Yx * n1 + (L[j + 9] * l + L[m + 9] * h) * n2; b += Xy * n0 + Yy * n1 + (L[j + 10] * l + L[m + 10] * h) * n2; c += Xz * n0 + Yz * n1 + (L[j + 11] * l + L[m + 11] * h) * n2;
      }
      if (cuffed[i] > 0) {
        const k = Math.floor(cuffed[i]), h = cuffed[i] - k, l = 1 - h, j = k * 12, m = j + 12, u = x, v = y - WRIST.y, n0 = a, n1 = b, n2 = c;
        const Xx = W[j + 3] * l + W[m + 3] * h, Xy = W[j + 4] * l + W[m + 4] * h, Xz = W[j + 5] * l + W[m + 5] * h, Yx = W[j + 6] * l + W[m + 6] * h, Yy = W[j + 7] * l + W[m + 7] * h, Yz = W[j + 8] * l + W[m + 8] * h;
        x = W[j] * l + W[m] * h + Xx * u + Yx * v; y = W[j + 1] * l + W[m + 1] * h + Xy * u + Yy * v; z = W[j + 2] * l + W[m + 2] * h + Xz * u + Yz * v;
        a = Xx * n0 + Yx * n1 + (W[j + 9] * l + W[m + 9] * h) * n2; b = Xy * n0 + Yy * n1 + (W[j + 10] * l + W[m + 10] * h) * n2; c = Xz * n0 + Yz * n1 + (W[j + 11] * l + W[m + 11] * h) * n2;
      }
      P[o] = x; P[o + 1] = y; P[o + 2] = z; N[o] = a; N[o + 1] = b; N[o + 2] = c;
    }
    this.pos.needsUpdate = this.nor.needsUpdate = true;
  }
}
const X = V(1, 0, 0), Y = V(0, 1, 0), Z = V(0, 0, 1), _a = V(), _b = V(), _c = V(), _d = V(), _m = new THREE.Matrix4();
const _q = new THREE.Quaternion(), _q1 = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _q3 = new THREE.Quaternion();
