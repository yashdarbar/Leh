// What the motorcycle looks like: a light trail bike made for the mountains, as one meets them on the way to Khardung La. A
// round lamp in front under a small windscreen, a high mudguard like a beak, a tank between steel rails that take the knock
// when it falls, one cylinder with its fins in the open, a tall thin front wheel and a wide back one, on spokes. At the back
// two canvas bags on steel frames, a watertight bag across them with the sleeping mat on top, a net, a can of petrol and a
// string of prayer flags.
//
// Five things move on their own: the fork with the handlebar on it, the front wheel's leg in the fork (and the rubber
// boots over it, which are pressed together with it), the arm the back wheel hangs on, and the two wheels. All sizes are
// metres, in the bike's frame: x to its left, y up, z ahead.
import * as THREE from 'three';
import { toCreasedNormals } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { ROUND, around, raised, sheet, span, through, type Face, type P2, type P3 } from './jeepbody';
import { Parts, V, box, castAsOne, cyl, rb } from './parts';
import { clothRoll, dome, facetBowl, facets, planar } from './realparts';
import { loft, mirrored, rod, skin, tint, tube } from './shapes';

const PI = Math.PI, { lerp, clamp, smoothstep } = THREE.MathUtils;

/** its colours, by the P key (the first is the one it comes in), and that of the stripe over the tank */
export const PAINTS = [
  { name: 'Glacier white', color: 0xdedcd4, stripe: 0x27323a, rough: 0.4, metal: 0, coat: 1 },
  { name: 'Night black', color: 0x0e0f11, stripe: 0x8b8c88, rough: 0.32, metal: 0.35, coat: 1 },
  { name: 'Ladakh red', color: 0x8e1a16, stripe: 0xcfc9ba, rough: 0.38, metal: 0.15, coat: 1 },
  { name: 'Army olive', color: 0x31381f, stripe: 0x15170f, rough: 0.72, metal: 0, coat: 0.15 },
  { name: 'Pangong blue', color: 0x1b5486, stripe: 0xc9cbc8, rough: 0.33, metal: 0.4, coat: 1 },
  { name: 'Desert sand', color: 0xb99b72, stripe: 0x2e2820, rough: 0.55, metal: 0.1, coat: 0.6 },
  { name: 'Prayer-flag yellow', color: 0xd4920f, stripe: 0x17181a, rough: 0.4, metal: 0.05, coat: 1 },
];

/** the axles as it stands, and the two wheels' real radii */
export const FRONT = { y: 0.347, z: 0.76, r: 0.347 }, REAR = { y: 0.328, z: -0.75, r: 0.328 };
/** the fork: a point on the line it turns about, and how far that leans back (rad) */
const HEAD: P3 = [0, 0.95, 0.4], RAKE = 0.462;
/** where the arm of the back wheel turns */
const PIVOT: P3 = [0, 0.42, -0.17];
/** the middle of the left hand's grip, and the outer end of the bar */
const GRIP: P3 = [0.345, 1.131, 0.274], BAR_END: P3 = [0.405, 1.127, 0.253];

export type Mats = Record<'paint' | 'stripe' | 'trim' | 'rubber' | 'steel' | 'cast' | 'alloy' | 'chrome' | 'can' | 'gap' | 'fins' | 'mirror' | 'rear' | 'vinyl' | 'canvas' | 'cloth' | 'sheeting' | 'amber' | 'glass' | 'lens' | 'lamp' | 'tail' | 'face' | 'plate' | 'plate1' | 'tyre' | 'rim' | 'hub' | 'spoke' | 'disc', THREE.Material>;

/** what the bags are made of */
const CANVAS = 0x6d5b3f, BOUND = 0x33291c, WEB = 0x24221e, DRY = 0x3f4630, ENDS = 0x191a18, MAT = 0x35454d, PETROL = 0x7d2018;
/** blue, white, red, green, yellow: always these five, always in this order */
const FLAGS = [0x2b5590, 0xd8d4c8, 0x96302a, 0x2f6d47, 0xc79a35];

const I = new THREE.Matrix4();

// --- how its parts are made ---------------------------------------------------------------------------------
/** an outline with its corners rounded off */
function rounded(p: P2[], r: number, n = 5): P2[] {
  return p.flatMap((c, i) => {
    const a = p[(i + p.length - 1) % p.length], b = p[(i + 1) % p.length], la = Math.hypot(a[0] - c[0], a[1] - c[1]), lb = Math.hypot(b[0] - c[0], b[1] - c[1]), ra = Math.min(r, la * 0.48) / la, rc = Math.min(r, lb * 0.48) / lb;
    const from: P2 = [lerp(c[0], a[0], ra), lerp(c[1], a[1], ra)], to: P2 = [lerp(c[0], b[0], rc), lerp(c[1], b[1], rc)];
    return span(0, 1, n).map((t): P2 => [(1 - t) ** 2 * from[0] + 2 * t * (1 - t) * c[0] + t * t * to[0], (1 - t) ** 2 * from[1] + 2 * t * (1 - t) * c[1] + t * t * to[1]]);
  });
}
/** a tube's path with straight runs, and a bend of this size at each corner */
function bent(p: P3[], r: number, n = 5): P3[] {
  return p.flatMap((c, i): P3[] => {
    if (!i || i === p.length - 1) return [c];
    const C = V(...c), a = V(...p[i - 1]).sub(C), b = V(...p[i + 1]).sub(C), la = a.length(), lb = b.length(), A = a.multiplyScalar(Math.min(r, la * 0.45) / la).add(C), B = b.multiplyScalar(Math.min(r, lb * 0.45) / lb).add(C);
    return span(0, 1, n).map((t) => V(0, 0, 0).addScaledVector(A, (1 - t) ** 2).addScaledVector(C, 2 * t * (1 - t)).addScaledVector(B, t * t).toArray() as P3);
  });
}
/** parts smaller than this (m) are left out of the shadow */
const LEAST = 0.055;
const circle = (z: number, y: number, r: number, n = 28): P2[] => Array.from({ length: n }, (_, i) => [z + r * Math.cos((i / n) * 2 * PI), y + r * Math.sin((i / n) * 2 * PI)]);
/** the line a string would take round these discs */
function round(...discs: [z: number, y: number, r: number][]): P2[] {
  const p = discs.flatMap(([z, y, r]) => circle(z, y, r, 44)).sort((a, b) => a[0] - b[0] || a[1] - b[1]), half = (q: P2[]) => {
    const h: P2[] = [];
    for (const c of q) { while (h.length > 1) { const [a, b] = h.slice(-2); if ((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]) > 1e-9) break; h.pop(); } h.push(c); }
    return h.slice(0, -1);
  };
  return [...half(p), ...half(p.reverse())];
}
/** a flat part, seen from the side: its outline (z, y), from x0 out to x1, its edges rounded off a little */
function slab(p: P2[], x0: number, x1: number, bevel = 0.004, holes: P2[][] = []) {
  const at = ([z, y]: P2) => new THREE.Vector2(-z, y), s = new THREE.Shape(p.map(at));
  for (const h of holes) s.holes.push(new THREE.Path(h.map(at)));
  const g = new THREE.ExtrudeGeometry(s, { depth: x1 - x0 - 2 * bevel, bevelEnabled: bevel > 0, bevelSize: bevel, bevelOffset: -bevel, bevelThickness: bevel, bevelSegments: 2, steps: 1 });
  return toCreasedNormals(g, 0.7).translate(0, 0, x0 + bevel).rotateY(PI / 2);
}
/** something turned on a lathe, standing on a and pointing to b: how far along it (m), and how thick there */
function spindle(a: P3, b: P3, prof: P2[], n = 20) {
  const way = V(...b).sub(V(...a)).normalize();
  return new THREE.LatheGeometry(prof.map(([t, r]) => new THREE.Vector2(r, t)), n).applyQuaternion(new THREE.Quaternion().setFromUnitVectors(V(0, 1, 0), way)).translate(...a);
}
/** a bolt with its washer, its head pointing along `to` */
function bolt(P: Parts, m: Mats, at: P3, to: P3, r = 0.006) {
  const b: P3 = [at[0] + to[0], at[1] + to[1], at[2] + to[2]];
  P.addM(m.alloy, spindle(at, b, [[0, r * 1.55], [r * 0.25, r * 1.55], [r * 0.25, 0]], 9), I);
  P.addM(m.chrome, spindle(at, b, [[r * 0.2, r], [r * 0.95, r], [r * 1.1, r * 0.82], [r * 1.1, r * 0.45], [r * 0.6, r * 0.42], [r * 0.6, 0]], 6), I);
}
/** a flat band along a path: across it (a direction), how wide and how thick */
function ribbon(p: P3[], across: P3, w: number, thick = 0.0022, steps = 4, up: P3 | null = null) {
  const c = new THREE.CatmullRomCurve3(p.map((q) => V(...q)), false, 'centripetal'), A = V(...across).normalize(), n = (p.length - 1) * steps, t = V(0, 0, 0), o = V(0, 0, 0), q = V(0, 0, 0);
  const sec: P2[] = [[-1, 0], [-1, 1], [1, 1], [1, 0]];
  const g = skin(4, n, true, (u, v, out) => { c.getPoint(v, q); c.getTangent(v, t); o.crossVectors(t, A).normalize(); const [e, d] = sec[Math.round(u * 4) % 4]; out.copy(q).addScaledVector(A, (e * w) / 2).addScaledVector(o, d * thick); }, true);
  // (the way it faces: out from what it goes round)
  if (up) { c.getTangent(0.5, t); o.crossVectors(t, A); if (o.dot(V(...up)) < 0) return ribbon([...p].reverse(), across, w, thick, steps); }
  return toCreasedNormals(g, 0.6);
}
/** the frame of a buckle: four bars and the one the strap goes round. It lies in the plane of `a` (across the strap) and `b` (along it) */
function buckle(at: P3, a: P3, b: P3, w: number, h: number, r = 0.0019) {
  const c = (i: number, j: number): P3 => [0, 1, 2].map((k) => at[k] + a[k] * i * w * 0.5 + b[k] * j * h * 0.5) as P3;
  return [tube([c(-1, -0.7), c(-0.8, -1), c(0.8, -1), c(1, -0.7), c(1, 0.7), c(0.8, 1), c(-0.8, 1), c(-1, 0.7)], r, 6, 3, true), rod(c(-1, 0), c(1, 0), r * 0.9, r * 0.9, 6)];
}

// --- the wheels ---------------------------------------------------------------------------------------------
/** the word on a tyre's side has its place there: how far out it begins and ends */
/** a trail tyre: round across, with blocks of rubber standing on it, two rows down the middle and one over each shoulder */
function knobbly(P: Parts, mat: THREE.Material, R: number, w: number, rim: number, blocks: number, deep: number) {
  const h = w / 2, A = 1.1, k = h / Math.sin(A);
  /** a place across the tread: a from -A to A, d under the top of the blocks */
  const over = (a: number, d: number): P2 => [(k - d * 0.6) * Math.sin(a), R - d - k * (1 - Math.cos(a)) * 0.62];
  const [, edge] = over(A, deep), wall: P2[] = [[h * 0.68, rim - 0.003], [h * 0.8, rim + 0.004], [h * 0.86, rim + 0.012], [h * 0.84, rim + 0.0135], [h * 0.97, lerp(rim, edge, 0.5)], [h * 1.0, lerp(rim, edge, 0.75)], [h * 0.985, edge - 0.002]];
  const mid = span(-A, A, 12).map((a) => over(a, deep)), prof = [...wall.map(([x, r]): P2 => [-x, r]), ...mid, ...[...wall].reverse()];
  const g = new THREE.LatheGeometry(prof.map(([x, r]) => new THREE.Vector2(r, x)), 72), uv = g.attributes.uv, p = g.attributes.position;
  for (let i = 0; i < p.count; i++) { const r = Math.hypot(p.getX(i), p.getZ(i)), x = p.getY(i); uv.setXY(i, x > 0 ? -uv.getX(i) : uv.getX(i), clamp((r - rim - 0.012) / (edge - rim - 0.014), 0, 1)); }
  P.add(mat, g.rotateZ(PI / 2));
  const step = (2 * PI) / blocks, put = (f: number, a: number, d: number): P3 => { const [x, r] = over(a, d); return [x, Math.cos(f) * r, Math.sin(f) * r]; };
  for (let i = 0; i < blocks; i++) for (const s of [-1, 1]) for (const out of [0, 1]) {
    // (the middle ones lean, so the two rows make an arrow; those outside are longer by turns)
    const f0 = (i + (s > 0 ? 0.5 : 0) + (out ? 0.5 : 0)) * step, q = step * (out ? 0.33 : 0.36), as = out ? [0.53, 0.82, i % 2 ? 1.13 : 1.22] : [0.05, 0.24, 0.45], lean = out ? -0.1 : 0.32;
    const side = (e: number) => [put(f0 + (e * q * 1.12 + lean * step * (as[0] - 0.25)) * 1, s * (as[0] - 0.02), deep + 0.001), ...as.map((a) => put(f0 + e * q * (out && a > 1 ? 0.86 : 1) + lean * step * (a - 0.25), s * a, 0)), put(f0 + e * q * 1.1 + lean * step * (as[2] - 0.25), s * (as[2] + 0.02), deep + 0.001)];
    const X = side(-1), Y = side(1);
    P.add(mat, facets([...X.slice(1).map((_, j) => [X[j], X[j + 1], Y[j + 1], Y[j]]), X, Y], put(f0, s * as[1], deep + 0.012)));
  }
}
/** a brake disc with its holes, on a black star with floating rivets. x: where along the axle */
function disc(P: Parts, m: Mats, x: number, r0: number, r1: number, inner: number, arms: number) {
  const holes = [circle(0, 0, r0, 60)], n = Math.round(r1 * 200);
  for (let i = 0; i < n; i++) for (const [j, k] of [0.24, 0.52, 0.8].entries()) { const a = ((i + j * 0.3) / n) * 2 * PI, r = lerp(r0, r1, k); holes.push(circle(Math.cos(a) * r, Math.sin(a) * r, 0.0032, 7)); }
  P.addM(m.disc, slab(circle(0, 0, r1, 60), x - 0.002, x + 0.002, 0, holes), I);
  const star: P2[] = [];
  for (let i = 0; i < arms; i++) for (const [t, r] of [[-0.32, inner + 0.012], [-0.14, r0 - 0.008], [-0.1, r0 + 0.002], [0.1, r0 + 0.002], [0.14, r0 - 0.008], [0.32, inner + 0.012]]) { const a = ((i + t) / arms) * 2 * PI; star.push([Math.cos(a) * r, Math.sin(a) * r]); }
  P.addM(m.hub, slab(star, x - 0.0035, x + 0.0035, 0.001, [circle(0, 0, inner - 0.008, 24)]), I);
  for (let i = 0; i < arms; i++) { const a = (i / arms) * 2 * PI, y = Math.sin(a) * (r0 - 0.001), z = Math.cos(a) * (r0 - 0.001); P.addM(m.spoke, rod([x - 0.0045, y, z], [x + 0.0045, y, z], 0.0045, 0.0045, 10), I); }
}
/** a spoked wheel, its axle along x through its middle */
function wheel(m: Mats, { r }: { r: number }, w: number, rim: number, blocks: number, hub: number) {
  const g = new THREE.Group(), P = new Parts();
  knobbly(P, m.tyre, r, w, rim, blocks, 0.0075);
  const h = w * 0.36, turn = (p: P2[], n: number) => new THREE.LatheGeometry(p.map(([x, q]) => new THREE.Vector2(q, x)), n).rotateZ(-PI / 2);
  // (a rolled edge, a step, and the bed the spokes go into)
  const half: P2[] = [[h + 0.001, rim + 0.007], [h + 0.0045, rim + 0.0055], [h + 0.0045, rim - 0.002], [h + 0.001, rim - 0.006], [h * 0.8, rim - 0.0095], [h * 0.62, rim - 0.0185], [h * 0.3, rim - 0.0215]];
  P.add(m.rim, turn([...half.map(([x, q]): P2 => [-x, q]), ...[...half].reverse()].reverse(), 72));
  P.add(m.hub, turn([[-hub - 0.012, 0.018], [-hub - 0.01, 0.03], [-hub - 0.004, 0.034], [-hub - 0.004, 0.05], [-hub + 0.003, 0.05], [-hub + 0.005, 0.034], [-hub * 0.5, 0.027], [hub * 0.5, 0.027], [hub - 0.005, 0.034], [hub - 0.003, 0.05], [hub + 0.004, 0.05], [hub + 0.004, 0.034], [hub + 0.01, 0.03], [hub + 0.012, 0.018]].reverse() as P2[], 32));
  // the spokes: from each flange of the hub, leaning forward and back by turns, each screwed into its nipple at the rim
  for (let i = 0; i < 36; i++) {
    const s = i % 2 ? 1 : -1, a = (i / 36) * PI * 2, b = a + (i % 4 < 2 ? 1 : -1) * 0.52, R = rim - 0.019;
    const from: P3 = [s * (hub + (i % 4 < 2 ? 0.004 : -0.004)), Math.cos(b) * 0.045, Math.sin(b) * 0.045], to: P3 = [s * h * 0.22, Math.cos(a) * R, Math.sin(a) * R], near = from.map((v, k) => lerp(to[k], v, 0.075)) as P3;
    P.addM(m.spoke, rod(from, to, 0.0019, 0.0019, 5), I);
    P.addM(m.spoke, rod(to, near, 0.0042, 0.003, 6), I);
  }
  return { g, P };
}

// --- the tank -----------------------------------------------------------------------------------------------
const TANK = {
  top: through([[-0.135, 0.885], [-0.07, 0.93], [0.02, 0.988], [0.12, 1.028], [0.22, 1.042], [0.3, 1.03], [0.345, 0.998], [0.365, 0.955]]),
  foot: through([[-0.135, 0.848], [-0.07, 0.828], [0.02, 0.815], [0.12, 0.808], [0.24, 0.812], [0.32, 0.836], [0.365, 0.9]]),
  half: through([[-0.135, 0.068], [-0.07, 0.1], [0.02, 0.132], [0.12, 0.163], [0.22, 0.17], [0.3, 0.15], [0.345, 0.1], [0.365, 0.05]]),
};
/** its left half: z along it, a from the middle of its top (0) down to its lower edge (1). The knees have their hollows in it */
const tank: Face = (z, a) => {
  const T = TANK.top(z), B = TANK.foot(z), W = TANK.half(z), mid = lerp(B, T, 0.46), e = 2 / 3;
  let x: number, y: number;
  if (a < 0.62) { const t = (a / 0.62) * (PI / 2); x = W * Math.max(0, Math.sin(t)) ** e; y = mid + (T - mid) * Math.max(0, Math.cos(t)) ** e; }
  else { const t = (a - 0.62) / 0.38; x = W * (1 - 0.09 * t * t); y = lerp(mid, B, t); }
  const line = 0.085 + 0.42 * (y - 0.9), hollow = smoothstep(line - z, 0, 0.015) * smoothstep(T - 0.03 - y, 0, 0.03) * smoothstep(z, -0.16, -0.1);
  return [x - 0.017 * hollow * smoothstep(x, 0.03, 0.09), y, z];
};
/** its top, by x and z */
const lid: Face = (x, z) => { const T = TANK.top(z), mid = lerp(TANK.foot(z), T, 0.46); return [x, mid + (T - mid) * Math.max(0, 1 - Math.abs(x / TANK.half(z)) ** 3) ** (1 / 3), z]; };

// --- the bags -----------------------------------------------------------------------------------------------
/** A canvas bag at the side: once round it with k (0..1 the outer side going up, 1..2 the top, 2..3 the inner side, 3..4 the
 *  bottom), t along it (0..1; a little more at either end closes it), off: over the cloth. It is full, so it bulges, and sags */
const BAG = { x: 0.31, w: 0.095, y: [0.602, 0.884], z: [-0.93, -0.5] };
function bagOf(k: number, t: number, off = 0): P3 {
  const [[u, v]] = around(((k % 4) + 4) % 4, 5.5), [y0, y1] = BAG.y, [z0, z1] = BAG.z, L = z1 - z0, q = clamp(t, 0, 1), r = 0.034;
  const end = Math.min(q, 1 - q) * L, shut = t < 0 ? 1 + t : t > 1 ? 2 - t : 1, pull = end < r ? r - Math.sqrt(Math.max(0, r * r - (r - end) ** 2)) : 0;
  const full = Math.sin(PI * q) ** 0.7, z = z0 + L * q, hw = (BAG.w - pull * 0.9 + off) * shut, hh = ((y1 - y0) / 2 - pull * 0.9 + off) * shut;
  let x = BAG.x + u * hw, y = (y0 + y1) / 2 + v * hh;
  const face = Math.max(0, u) ** 3 * (1 - v * v);
  x += shut * (0.012 * full * face + 0.0032 * (Math.sin(z * 47 + y * 23) + 0.6 * Math.sin(z * 83 - y * 61 + 1)) * Math.max(0, u) * (1 - v ** 4));
  y -= shut * (0.011 * full * Math.max(0, -v) + 0.004 * Math.sin(z * 38) * Math.max(0, v));
  return [x, y, z + (t < 0 ? -off : t > 1 ? off : 0)];
}
function saddlebag(P: Parts, m: Mats, s: number) {
  const put = (mat: THREE.Material, g: THREE.BufferGeometry, c?: number) => { const q = c === undefined ? g : tint(g, c); P.addM(mat, s > 0 ? q : mirrored(q), I); };
  const mid: P3 = [BAG.x, 0.74, -0.715], ts = [-1, -0.5, 0, 0.006, 0.02, 0.045, 0.08, ...span(0.13, 0.87, 18), 0.92, 0.955, 0.98, 0.994, 1, 1.5, 2];
  const ks = [0, 1, 2, 3].flatMap((i) => [0, 0.03, 0.1, 0.2, 0.35, 0.5, 0.65, 0.8, 0.9, 0.97].map((q) => i + q)).concat(4);
  put(m.canvas, sheet((k, t) => bagOf(k, t), ks, ts, mid), CANVAS);
  // the edges of its two ends, bound with a strip
  for (const t of [0.052, 0.948]) put(m.canvas, tube(ks.slice(0, -1).filter((_, i) => i % 2 === 0).map((k) => bagOf(k, t, 0.0014)), 0.0034, 6, 3, true), BOUND);
  // the mouth, rolled up along the top
  const top = BAG.y[1] + 0.012;
  put(m.canvas, clothRoll(0.0235, 0.4, [-0.1, 0.108]).scale(1, 0.86, 1.25).rotateY(PI / 2).translate(BAG.x + 0.012, top, -0.715), CANVAS);
  put(m.canvas, ribbon(span(-0.905, -0.525, 8).map((z): P3 => [BAG.x + 0.043, top - 0.012 + 0.002 * Math.sin(z * 40), z]), [0.5, -0.85, 0], 0.012, 0.002, 2), BOUND);
  // two straps over the roll and round it, their buckles, and what is left of them hanging down
  for (const z of [-0.82, -0.61]) {
    const out = (k: number, off: number): P3 => bagOf(k, (z + 0.93) / 0.43, off), y = (k: number) => out(k, 0)[1];
    const path: P3[] = [[BAG.x - 0.084, 0.8, z], [BAG.x - 0.082, 0.868, z], [BAG.x - 0.05, 0.893, z], [BAG.x - 0.018, top + 0.0195, z], [BAG.x + 0.012, top + 0.0235, z], [BAG.x + 0.04, top + 0.0125, z], [BAG.x + 0.066, 0.878, z], [out(0.96, 0.004)[0] + 0.003, 0.853, z], out(0.74, 0.005), out(0.5, 0.005), out(0.28, 0.005), out(0.1, 0.005), out(3.95, 0.004), out(3.75, 0.004), out(3.4, 0.004)];
    put(m.cloth, ribbon(path, [0, 0, 1], 0.026, 0.0024, 4, [1, 0, 0]), BOUND);
    const b = out(0.62, 0.0095);
    for (const g of buckle(b, [0, 0, 1], [0, 1, 0], 0.036, 0.03)) put(m.chrome, g);
    put(m.cloth, ribbon([[b[0] - 0.001, b[1], z], [b[0] + 0.003, y(0.52), z], [b[0] + 0.0035, y(0.4), z + 0.001], [b[0] + 0.008, y(0.27), z + 0.004]], [0, 0, 1], 0.0235, 0.002, 4, [1, 0, 0]), BOUND);
    put(m.cloth, ribbon([[b[0] + 0.0005, y(0.515), z], [b[0] + 0.0052, y(0.5), z], [b[0] + 0.0052, y(0.46), z], [b[0] + 0.0005, y(0.445), z]], [0, 0, 1], 0.029, 0.002, 3, [1, 0, 0]), BOUND);
  }
  // a pocket between them, with its flap and a stud
  const c: P2 = [0.36, 0.5], h: P2 = [0.27, 0.176], pocket = (deep: number, lift = 0): Face => (k, q) => { const [[a, b]] = around(k, 6); return bagOf(c[0] + h[0] * b * Math.min(q, 1), c[1] + h[1] * a * Math.min(q, 1), lift + deep * (q >= 1 ? 2 - q : (1 - q ** 9) * 0.12 + 0.88 + 0.12 * Math.sin(q * 3))); };
  put(m.canvas, sheet(pocket(0.021), ROUND, [0, 0.4, 0.7, 0.86, 0.94, 0.98, 1, 1.4, 2], [0, 0.74, -0.715]), CANVAS);
  const flap: Face = (u, v) => bagOf(lerp(0.47, 0.655, v), 0.5 + u * (0.184 - 0.012 * (1 - v) ** 4), 0.0265 - 0.012 * smoothstep(v, 0.75, 1) + 0.002 * Math.sin(u * 5 + 1));
  put(m.canvas, sheet(flap, span(-1, 1, 14), span(0, 1, 7), [0, 0.74, -0.715]), CANVAS);
  put(m.canvas, tube([[-1, 1], [-1, 0.5], [-0.99, 0.1], [-0.93, 0], [-0.5, 0], [0, 0], [0.5, 0], [0.93, 0], [0.99, 0.1], [1, 0.5], [1, 1]].map(([u, v]) => flap(u, v)), 0.0027, 5, 3), BOUND);
  put(m.chrome, new THREE.SphereGeometry(0.006, 12, 8).scale(0.5, 1, 1).translate(...flap(0, 0.14)));
}

/** the watertight bag that lies across: a once round it, x along it. Its ends are rolled shut */
const LONG = { y: 1.013, z: -0.752, up: 0.079, deep: 0.124, x: 0.334 };
const TIES = [-0.172, 0.172];
function longBag(a: number, x: number, off = 0): P3 {
  const X = Math.abs(x), e = 2 / 2.5, c = Math.cos(a), s = Math.sin(a), end = smoothstep(X, 0.225, LONG.x) ** 1.25;
  let k = 1 + 0.012 * Math.sin(x * 31 + a) + 0.01 * Math.sin(x * 17 - 2 * a);
  for (const t of TIES) k -= 0.06 * Math.exp(-(((x - t) / 0.03) ** 2)) * (s > 0 ? 1 : 0.2);
  k += 0.05 * Math.sin(9 * a + 1.6 * Math.sin(3 * a) + (x > 0 ? 0 : 2)) * smoothstep(X, 0.226, 0.285);
  const up = lerp(LONG.up * k, 0.0085, end), deep = lerp(LONG.deep * k, 0.108, end);
  return [x, LONG.y - 0.02 * end + (up + off) * Math.sign(s) * Math.abs(s) ** e, LONG.z + (deep + off) * Math.sign(c) * Math.abs(c) ** e];
}

export class BikeModel {
  /** the fork and the handlebar turn about y; the leg slides along y; the arm swings about x; the wheels spin about x */
  private fork = new THREE.Group();
  private leg = new THREE.Group();
  /** the rubber boots between the two: pressed together as the leg goes up */
  private boots = new THREE.Group();
  private arm = new THREE.Group();
  private front!: THREE.Group;
  private rear!: THREE.Group;
  private needle = new THREE.Group();
  private stand = new THREE.Group();
  /** the hands' places on the bar: left, right */
  private grips = [new THREE.Object3D(), new THREE.Object3D()];

  constructor(readonly group: THREE.Group, m: Mats) {
    this.body(m);
    this.steering(m);
    this.back(m);
  }

  private body(m: Mats) {
    const P = new Parts(), one = (mat: THREE.Material, g: THREE.BufferGeometry) => { P.addM(mat, g, I); }, both = (mat: THREE.Material, g: THREE.BufferGeometry) => { P.addM(mat, g, I); P.addM(mat, mirrored(g), I); };
    const B = new THREE.Group();
    this.group.add(B);

    this.frame(m, P, one, both);
    this.tankAndSeat(m, P, one, both);
    this.engine(m, P, one);
    this.nose(m, P, one, both);
    this.tail(m, P, one, both);
    this.luggage(m, P, one, both);

    P.build(B, true, LEAST);
    castAsOne(B);

    // the side stand, folded back along the frame or down
    this.stand.position.set(0.125, 0.285, -0.03);
    const S = new Parts();
    S.addM(m.steel, spindle([0, 0.012, 0], [0, -1, 0], [[0, 0], [0, 0.014], [0.03, 0.014], [0.04, 0.011], [0.29, 0.0095], [0.302, 0]], 12), I);
    S.addM(m.steel, slab(rounded([[-0.03, -0.004], [0.034, -0.004], [0.028, 0.004], [-0.024, 0.004]], 0.004, 2), -0.024, 0.024, 0.001).translate(0, -0.29, 0), I);
    S.addM(m.steel, rod([0.012, -0.2, 0], [0.034, -0.215, 0.006], 0.005, 0.005, 8), I);
    S.build(this.stand, true, LEAST);
    B.add(this.stand);
  }

  /** two rails under the engine, two up to the seat, the cross tubes, and the bars that take the knock */
  private frame(m: Mats, P: Parts, one: Add, both: Add) {
    both(m.steel, tube([[0.03, 0.93, 0.37], [0.055, 0.8, 0.335], [0.1, 0.52, 0.275], [0.115, 0.31, 0.19], [0.12, 0.27, 0.05], [0.12, 0.28, -0.1], [0.125, 0.4, -0.2], [0.12, 0.62, -0.23], [0.1, 0.79, -0.17]], 0.016, 10, 5));
    both(m.steel, tube([[0.1, 0.78, -0.16], [0.115, 0.79, -0.4], [0.11, 0.83, -0.62], [0.09, 0.85, -0.98]], 0.013, 9, 4));
    both(m.steel, tube([[0.12, 0.55, -0.22], [0.125, 0.68, -0.42], [0.11, 0.82, -0.62]], 0.012));
    one(m.steel, rod([-0.115, 0.79, -0.4], [0.115, 0.79, -0.4], 0.012));
    one(m.steel, tube([[0, 0.9, 0.36], [0, 0.86, 0.2], [0, 0.82, 0], [0, 0.79, -0.17]], 0.022, 10));
    // the plates the arm of the back wheel and the pegs are bolted to
    const lug = rounded([[-0.13, 0.52], [-0.2, 0.53], [-0.225, 0.43], [-0.2, 0.33], [-0.135, 0.3], [-0.1, 0.34], [-0.125, 0.42]], 0.02);
    both(m.steel, slab(lug, 0.118, 0.129, 0.002));
    for (const s of [-1, 1]) {
      bolt(P, m, [s * 0.129, PIVOT[1], PIVOT[2]], [s, 0, 0], 0.012);
      bolt(P, m, [s * 0.129, 0.5, -0.175], [s, 0, 0]);
      bolt(P, m, [s * 0.129, 0.335, -0.155], [s, 0, 0]);
      bolt(P, m, [s * 0.128, 0.795, -0.395], [s, 0, 0], 0.005);
      bolt(P, m, [s * 0.123, 0.822, -0.61], [s, 0, 0], 0.005);
    }
    // the rack over the tail: a hoop with three bars across it
    both(m.steel, tube([[0.115, 0.86, -0.6], [0.135, 0.925, -0.66], [0.135, 0.925, -0.9], [0.09, 0.925, -1.0], [0, 0.925, -1.02]], 0.0095, 9));
    for (const z of [-0.7, -0.8, -0.9]) one(m.steel, rod([-0.135, 0.925, z], [0.135, 0.925, z], 0.0065, 0.0065, 8));
    both(m.steel, rod([0.095, 0.848, -0.93], [0.13, 0.922, -0.93], 0.0075, 0.0075, 8));
    // the rails round the tank and the bars round the engine, with a rubber pad where they touch the road first
    both(m.steel, tube(bent([[0.06, 0.93, 0.44], [0.1, 0.985, 0.47], [0.2, 0.992, 0.345], [0.216, 0.965, 0.175], [0.216, 0.845, 0.135], [0.196, 0.795, 0.2], [0.135, 0.785, 0.335], [0.05, 0.79, 0.35]], 0.04), 0.0105, 10, 3));
    // (between them in front a flat plate with ribs pressed into it, held by a clip on each tube)
    const plate = (off: number): Face => (u, v) => { const z = lerp(lerp(0.215, 0.235, v), lerp(0.325, 0.372, v), u); return [lerp(0.2 - 0.62 * Math.max(0, z - 0.235), 0.21 - 0.35 * Math.max(0, z - 0.22) - 1.1 * Math.max(0, z - 0.33) ** 1.2, v) + off, lerp(0.806, 0.978, v) - 0.012 * u * (1 - v), z]; }, all = span(0, 1, 8);
    both(m.trim, sheet(plate(0.002), all, all, [0, 0.9, 0.2]));
    both(m.trim, sheet(plate(-0.002), all, all, [1, 0.9, 0.5]));
    for (let i = 0; i < 4; i++) both(m.steel, sheet((k, t) => { const [[a, b]] = around(k, 4), u = 0.2 + i * 0.2 + 0.055 * a * t, v = 0.5 + 0.3 * b * t; return plate(0.002 + 0.0035 * (t > 0.99 ? 0 : 1))(u, v); }, ROUND, [0, 0.8, 1], [0, 0.9, 0.2]));
    both(m.steel, tube(bent([[0.075, 0.725, 0.33], [0.205, 0.705, 0.335], [0.287, 0.575, 0.29], [0.287, 0.465, 0.262], [0.215, 0.345, 0.215], [0.115, 0.32, 0.2]], 0.055), 0.0125, 10, 3));
    both(m.trim, tube([[0.287, 0.548, 0.2832], [0.287, 0.52, 0.2761], [0.287, 0.49, 0.2684]], 0.0175, 10, 4));
    for (const s of [-1, 1]) { bolt(P, m, [s * 0.09, 0.722, 0.343], [0, 0, 1], 0.0055); bolt(P, m, [s * 0.133, 0.325, 0.205], [s, 0, 0], 0.0055); for (const [x, y, z] of [[0.211, 0.955, 0.25], [0.193, 0.955, 0.335], [0.197, 0.826, 0.24]]) bolt(P, m, [s * (x + 0.001), y, z], [s, 0, 0], 0.0046); }
    // the pegs: a steel frame with teeth, and rubber in it; the levers for the feet
    for (const s of [-1, 1]) {
      one(m.steel, rod([s * 0.13, 0.35, -0.12], [s * 0.19, 0.358, -0.095], 0.011));
      one(m.alloy, slab(rounded([[-0.058, 0.35], [-0.126, 0.35], [-0.126, 0.372], [-0.058, 0.372]], 0.008), s > 0 ? 0.188 : -0.288, s > 0 ? 0.288 : -0.188, 0.003));
      one(m.rubber, rb(0.082, 0.012, 0.046, 0.004).translate(s * 0.238, 0.3735, -0.092));
      for (let i = 0; i < 6; i++) for (const z of [-0.063, -0.121]) one(m.alloy, new THREE.ConeGeometry(0.0055, 0.011, 4).translate(s * (0.198 + i * 0.016), 0.376, z));
      one(m.steel, tube([[s * 0.13, 0.52, -0.38], [s * 0.15, 0.5, -0.4], [s * 0.205, 0.505, -0.42]], 0.009));
      one(m.rubber, rod([s * 0.16, 0.5025, -0.405], [s * 0.222, 0.5075, -0.4265], 0.0135, 0.0135, 12));
    }
    one(m.alloy, tube([[0.135, 0.34, -0.02], [0.152, 0.336, 0.05], [0.158, 0.36, 0.09], [0.17, 0.365, 0.092]], 0.0065));
    one(m.rubber, rod([0.166, 0.365, 0.092], [0.212, 0.366, 0.093], 0.0095, 0.0095, 12));
    one(m.alloy, tube([[-0.14, 0.34, -0.05], [-0.17, 0.33, 0.03], [-0.175, 0.35, 0.08]], 0.0075));
    one(m.alloy, slab(rounded([[0.062, 0.348], [0.102, 0.352], [0.1, 0.36], [0.062, 0.357]], 0.003), -0.216, -0.166, 0.0015));
    // its stand under the middle, folded up, and the spring of the other
    both(m.steel, rod([0.1, 0.26, -0.13], [0.115, 0.235, -0.3], 0.01, 0.01, 8));
    one(m.steel, rod([-0.115, 0.235, -0.3], [0.115, 0.235, -0.3], 0.01, 0.01, 8));
  }

  /** the tank with its stripe and its cap, the covers under the seat, the seat in two steps */
  private tankAndSeat(m: Mats, P: Parts, one: Add, both: Add) {
    const zs = [-0.135, -0.13, -0.12, ...span(-0.105, 0.34, 40), 0.35, 0.357, 0.362, 0.365], as = [...span(0, 0.62, 18), ...span(0.62, 1, 9).slice(1)], core: P3 = [0, 0.9, 0.12];
    both(m.paint, sheet((a, z) => tank(z, a), as, zs, core));
    // its two ends, and the welded lip that runs round its lower edge
    for (const z of [-0.135, 0.365]) both(m.paint, sheet((a, t) => { const p = tank(z, a); return [p[0] * t, lerp(0.5 * (TANK.top(z) + TANK.foot(z)), p[1], t), z + (z > 0 ? 0.006 : -0.004) * (1 - t * t)]; }, span(0, 1, 16), [0, 0.5, 1], core));
    both(m.paint, sheet((z, t) => { const [x, y] = tank(z, 1); return [x + [-0.004, 0.0065, 0.0065, -0.004][Math.round(t)], y + [0.002, 0.002, -0.0015, -0.0015][Math.round(t)], z]; }, zs, [0, 1, 2, 3], [0.1, 0.83, 0.12]));
    one(m.trim, sheet((x, z) => [x * (tank(z, 1)[0] - 0.003), TANK.foot(z) + 0.004, z], [-1, 0, 1], zs, [0, 2, 0.1]));
    // the stripe: a broad one over the middle and a thin one on each side of it, sunk in the lacquer
    const long = span(-0.125, 0.35, 30), over = raised(lid, 0.0006, [0, 0.8, 0.12]);
    one(m.stripe, sheet(over, span(-0.034, 0.034, 6), long, [0, 0.8, 0.12]));
    both(m.stripe, sheet(over, [0.0405, 0.0455], long, [0, 0.8, 0.12]));
    // and a second colour on its side, ahead of the knee, with a thin line before it
    const side = raised(tank, 0.0006, core), field = (z0: number, z1: number): Face => (u, v) => { const a = lerp(0.96, 0.5, v), y = tank(0.2, a)[1], from = 0.102 + 0.42 * (y - 0.9), to = lerp(0.327, 0.3, v); return side(lerp(from + z0, z1 < 0 ? to : from + z1, u), a); };
    both(m.stripe, sheet(field(0.014, -1), span(0, 1, 18), span(0, 1, 14), core));
    both(m.stripe, sheet(field(0, 0.006), [0, 1], span(0, 1, 14), core));
    // the cap: a ring with its screws, a lid with a hinge, and the lock
    const cap = new THREE.Matrix4().makeRotationX(-0.06).setPosition(0, 1.0365, 0.17), on = (mat: THREE.Material, g: THREE.BufferGeometry) => P.addM(mat, g, cap), flat = (p: P2[], n = 32) => new THREE.LatheGeometry(p.map(([y, r]) => new THREE.Vector2(r, y)), n);
    on(m.steel, flat([[0, 0.047], [0.004, 0.0465], [0.0055, 0.044], [0.0055, 0.035], [0.003, 0.034]]));
    on(m.alloy, flat([[0.003, 0.0335], [0.0075, 0.033], [0.009, 0.0305], [0.0095, 0]]));
    on(m.steel, rb(0.018, 0.003, 0.011, 0.0014).translate(0, 0.0105, 0.004));
    on(m.gap, new THREE.PlaneGeometry(0.0022, 0.007).rotateX(-PI / 2).translate(0, 0.0124, 0.004));
    for (let i = 0; i < 6; i++) { const a = (i / 6) * 2 * PI + 0.3; on(m.chrome, cyl(0.0028, 0.0028, 0.002, 8).translate(Math.cos(a) * 0.0395, 0.0062, Math.sin(a) * 0.0395)); }
    // under it, dark: the box for the air, the wires
    both(m.trim, loft([[0.27, 0.06, 0.8, 0.05, 0.04, 0.05, 3], [0.14, 0.075, 0.79, 0.05, 0.04, 0.07, 3], [0, 0.075, 0.78, 0.04, 0.04, 0.06, 3], [-0.13, 0.07, 0.76, 0.045, 0.04, 0.1, 3], [-0.3, 0.06, 0.74, 0.045, 0.05, 0.12, 3], [-0.42, 0.05, 0.75, 0.04, 0.04, 0.08, 3]], 16, 3));
    both(m.rubber, tube([[0.1, 0.8, 0.29], [0.125, 0.765, 0.2], [0.13, 0.74, 0.08], [0.11, 0.73, -0.06], [0.1, 0.75, -0.16]], 0.007, 7));

    // the covers at its sides: pressed plastic, with slanting ribs and three screws
    const outline = rounded([[-0.165, 0.792], [-0.43, 0.792], [-0.445, 0.772], [-0.375, 0.655], [-0.232, 0.588], [-0.205, 0.6]], 0.018);
    both(m.trim, slab(outline, 0.121, 0.137, 0.005));
    both(m.trim, slab(rounded([[-0.19, 0.775], [-0.405, 0.775], [-0.353, 0.678], [-0.24, 0.62], [-0.218, 0.63]], 0.012), 0.13, 0.1395, 0.002));
    for (let i = 0; i < 4; i++) both(m.trim, slab(rounded([[-0.225 - i * 0.034, 0.755], [-0.243 - i * 0.034, 0.755], [-0.263 - i * 0.026, 0.69 + i * 0.004], [-0.245 - i * 0.026, 0.683 + i * 0.004]], 0.004, 3), 0.136, 0.143, 0.002));
    for (const s of [-1, 1]) for (const [z, y] of [[-0.18, 0.778], [-0.418, 0.779], [-0.228, 0.605]]) bolt(P, m, [s * 0.137, y, z], [s, 0, 0], 0.0042);

    // the seat: a low part for the rider and a step up behind it, each with a seam round its cover
    const seat = (p: [z: number, w: number, top: number, foot: number][]) => {
      const z0 = p[0][0], z1 = p[p.length - 1][0], w = through(p.map(([z, a]): P2 => [z, a])), t = through(p.map(([z, , a]): P2 => [z, a])), f = through(p.map(([z, , , a]): P2 => [z, a]));
      const at = (z: number, a: number, off = 0): P3 => { const c = Math.cos(a), s = Math.sin(a), e = 2 / 3.4, m = lerp(f(z), t(z), 0.45); return [(w(z) + off) * Math.sign(c) * Math.abs(c) ** e, m + (s > 0 ? t(z) - m + off : m - f(z) + off) * Math.sign(s) * Math.abs(s) ** e, z]; };
      one(m.vinyl, sheet((a, z) => at(z, a), span(0, 2 * PI, 48), span(z0, z1, 26), [0, 0.84, (z0 + z1) / 2]));
      for (const z of [z0, z1]) one(m.vinyl, sheet((a, k) => { const q = at(z, a); return [q[0] * k, lerp(lerp(f(z), t(z), 0.45), q[1], k), z]; }, span(0, 2 * PI, 32), [0, 1], [0, 0.84, (z0 + z1) / 2]));
      both(m.vinyl, tube(span(z0 + 0.012, z1 - 0.01, 12).map((z) => at(z, 0.95, 0.0002)), 0.0024, 5, 3));
    };
    seat([[-0.52, 0.128, 0.852, 0.79], [-0.47, 0.142, 0.849, 0.772], [-0.38, 0.15, 0.845, 0.765], [-0.27, 0.139, 0.84, 0.765], [-0.17, 0.11, 0.854, 0.785], [-0.09, 0.08, 0.878, 0.82], [-0.05, 0.055, 0.888, 0.845]]);
    seat([[-0.87, 0.08, 0.9, 0.862], [-0.84, 0.098, 0.908, 0.85], [-0.7, 0.122, 0.912, 0.83], [-0.56, 0.132, 0.907, 0.815], [-0.51, 0.128, 0.896, 0.82], [-0.495, 0.115, 0.878, 0.83]]);
  }

  /** one cylinder, leaning a little, on its case; a cover on either side; what hangs in front of it and under it; the exhaust */
  private engine(m: Mats, P: Parts, one: Add) {
    one(m.cast, slab(rounded([[0.19, 0.3], [0.235, 0.4], [0.2, 0.475], [0.02, 0.5], [-0.12, 0.535], [-0.185, 0.5], [-0.195, 0.36], [-0.12, 0.285], [0.05, 0.262]], 0.03), -0.098, 0.098, 0.01));
    // (the seam down its middle, where its two halves meet, and ribs that keep it stiff)
    one(m.cast, slab(rounded([[0.194, 0.296], [0.24, 0.4], [0.204, 0.48], [0.02, 0.505], [-0.12, 0.54], [-0.19, 0.504], [-0.2, 0.357], [-0.12, 0.28], [0.05, 0.257]], 0.03), -0.0035, 0.0035, 0.001));
    for (const z of [0.12, 0.155, 0.19]) one(m.cast, rb(0.15, 0.17, 0.006, 0.002, 1).translate(0, 0.385, z + 0.03));
    // the covers: the left one over the dynamo and the chain's little wheel, the right one over the clutch
    const screws = (p: P2[], x: number, n: number) => { const c = p.reduce((q, [z, y]): P2 => [q[0] + z / p.length, q[1] + y / p.length], [0, 0] as P2); for (let i = 0; i < n; i++) { const [z, y] = p[Math.round((i / n) * p.length) % p.length], k = 1 - 0.0085 / Math.hypot(z - c[0], y - c[1]); bolt(P, m, [x, c[1] + (y - c[1]) * k, c[0] + (z - c[0]) * k], [Math.sign(x), 0, 0], 0.0036); } };
    const left = round([0.055, 0.4, 0.098], [-0.105, 0.445, 0.062]), right = round([-0.02, 0.41, 0.104], [0.115, 0.375, 0.06]);
    one(m.cast, slab(left, 0.09, 0.121, 0.005));
    one(m.cast, slab(round([0.055, 0.4, 0.083], [-0.1, 0.443, 0.047]), 0.115, 0.134, 0.009));
    one(m.cast, slab(right, -0.123, -0.09, 0.005));
    one(m.cast, slab(round([-0.02, 0.41, 0.088], [0.112, 0.377, 0.044]), -0.138, -0.115, 0.009));
    screws(left, 0.121, 9); screws(right, -0.123, 9);
    const boss = (x: number, y: number, z: number, r: number) => { const s = Math.sign(x), to: P3 = [x + s, y, z]; one(m.alloy, spindle([x, y, z], to, [[0, r], [0.004, r], [0.0055, r - 0.002], [0.0055, r - 0.006], [0.003, r - 0.008]], 32)); one(m.cast, spindle([x, y, z], to, [[0.003, r - 0.008], [0.004, 0]], 32)); };
    boss(0.133, 0.4, 0.055, 0.05); boss(-0.137, 0.41, -0.02, 0.056); boss(-0.137, 0.377, 0.112, 0.025);
    // (a star of thin ribs in the big one)
    for (let i = 0; i < 6; i++) { const a = (i / 6) * PI; one(m.alloy, rb(0.0035, 0.0045, 0.07, 0.001, 1).rotateX(a).translate(0.1365, 0.4, 0.055)); }

    // the cylinder: thin fins, cut away at the corners, the shaft for the chain at its right; the head and the cover on it
    const up = new THREE.Matrix4().makeRotationX(0.16).setPosition(0, 0.485, 0.1), on = (mat: THREE.Material, g: THREE.BufferGeometry) => P.addM(mat, g, up);
    /** a flat piece lying across the cylinder, y0 to y1 up it */
    const layer = (w: number, d: number, y0: number, y1: number, r: number, bevel: number, x = 0, z = 0) => slab(rounded([[-d / 2 + z, -w / 2 + x], [d / 2 + z, -w / 2 + x], [d / 2 + z, w / 2 + x], [-d / 2 + z, w / 2 + x]], r), y0, y1, bevel).rotateZ(PI / 2).scale(1, 1, 1);
    on(m.cast, layer(0.142, 0.142, 0, 0.2, 0.04, 0));
    for (let i = 0; i < 9; i++) on(m.cast, layer(0.19 - 0.004 * Math.abs(i - 4), 0.186, 0.022 + i * 0.0148, 0.0252 + i * 0.0148, 0.03, 0.0005));
    on(m.cast, layer(0.036, 0.09, 0, 0.2, 0.012, 0.002, 0.088));
    on(m.cast, layer(0.186, 0.184, 0.162, 0.205, 0.028, 0.004));
    for (let i = 0; i < 3; i++) on(m.cast, layer(0.196, 0.194, 0.168 + i * 0.0135, 0.1712 + i * 0.0135, 0.03, 0.0005));
    on(m.alloy, layer(0.17, 0.168, 0.204, 0.2075, 0.028, 0.0005));
    on(m.cast, layer(0.168, 0.166, 0.207, 0.252, 0.034, 0.01));
    on(m.cast, layer(0.1, 0.12, 0.244, 0.264, 0.03, 0.006));
    for (const x of [-0.07, 0.07]) for (const z of [-0.066, 0.066]) on(m.chrome, cyl(0.0055, 0.0055, 0.012, 6).translate(x, 0.256, z));
    // the plug and its lead, the pipe for the oil, the rubber the air comes through
    one(m.rubber, tube([[0.1, 0.63, 0.12], [0.128, 0.645, 0.115], [0.135, 0.68, 0.09], [0.11, 0.735, 0.05], [0.07, 0.77, 0.02]], 0.0055, 7));
    one(m.rubber, spindle([0.085, 0.622, 0.121], [0.13, 0.647, 0.115], [[0, 0.01], [0.02, 0.011], [0.024, 0.009], [0.044, 0.009], [0.048, 0.005]], 12));
    one(m.alloy, tube([[-0.1, 0.45, 0.12], [-0.118, 0.5, 0.135], [-0.115, 0.6, 0.13], [-0.1, 0.665, 0.115]], 0.0045, 7));
    one(m.rubber, rod([0, 0.665, 0.02], [0, 0.655, -0.055], 0.036, 0.034, 18));
    one(m.alloy, slab(rounded([[-0.05, 0.61], [-0.11, 0.605], [-0.11, 0.7], [-0.05, 0.705]], 0.012), -0.05, 0.05, 0.004));
    one(m.rubber, rod([0, 0.655, -0.1], [0, 0.66, -0.17], 0.034, 0.042, 18));

    // the cooler in front, in its frame, with its hoses
    const cool = new THREE.Matrix4().makeRotationX(0.2).setPosition(0, 0.675, 0.352), at = (mat: THREE.Material, g: THREE.BufferGeometry) => P.addM(mat, g, cool);
    at(m.fins, planar(new THREE.PlaneGeometry(0.17, 0.13), 14).translate(0, 0, 0.0142));
    at(m.trim, rb(0.176, 0.136, 0.026, 0.003, 1));
    for (const s of [-1, 1]) { at(m.steel, rb(0.022, 0.15, 0.032, 0.006).translate(s * 0.096, 0, 0)); at(m.steel, rb(0.19, 0.008, 0.032, 0.003, 1).translate(0, s * 0.072, 0)); }
    one(m.rubber, tube([[0.095, 0.605, 0.36], [0.1, 0.56, 0.335], [0.085, 0.51, 0.27], [0.06, 0.475, 0.22]], 0.0085, 8));

    // the plate that takes the stones: its nose turned up, its sides folded, slots in it so that the mud falls out
    const pan = (u: number, v: number): P3 => {
      const a = clamp((v - 0.6) / 0.4, 0, 1), w = 0.122 - 0.026 * a, f = Math.abs(u), wall = clamp((f - 0.72) / 0.28, 0, 1), z = -0.17 + 0.42 * v - 0.012 * a;
      return [Math.sign(u) * (w * Math.min(1, f / 0.72) + 0.012 * wall), 0.226 + 0.2 * a ** 1.7 + (0.055 * (1 - a) + 0.012) * wall ** 1.2 + 0.004 * smoothstep(f, 0.6, 0.75), z - 0.02 * a * f * f];
    };
    const us = [-1, -0.9, -0.8, -0.74, -0.7, -0.6, -0.4, -0.2, 0, 0.2, 0.4, 0.6, 0.7, 0.74, 0.8, 0.9, 1], vs = span(0, 1, 18);
    one(m.alloy, sheet(pan, us, vs, [0, 0.6, -0.05]));
    one(m.alloy, sheet((u, v) => { const p = pan(u, v); return [p[0] * 0.98, p[1] + 0.004, p[2] - 0.003 * v]; }, us, vs, [0, -2, 0.5]));
    const pressed = raised(pan, 0.0012, [0, 0.6, -0.05]);
    for (const x of [-0.42, -0.21, 0, 0.21, 0.42]) one(m.gap, sheet((k, t) => { const [[a, b]] = around(k, 3); return pressed(x + 0.045 * a * t, 0.83 + 0.085 * b * t); }, ROUND, [0, 1], [0, 0.6, -0.05]));
    for (const x of [-0.5, 0.5]) for (const v of [0.1, 0.58]) { const p = pan(x, v); bolt(P, m, [p[0], p[1] - 0.0005, p[2]], [0, -1, 0], 0.006); }

    // the exhaust: down in front of the engine and back along its right side, to the can under the bag
    one(m.alloy, spindle([-0.03, 0.695, 0.195], [-0.036, 0.675, 0.28], [[0, 0.032], [0.014, 0.032], [0.016, 0.026], [0.03, 0.026]], 20));
    one(m.can, tube([[-0.03, 0.7, 0.215], [-0.045, 0.655, 0.31], [-0.075, 0.5, 0.335], [-0.12, 0.35, 0.26], [-0.155, 0.305, 0.08], [-0.165, 0.33, -0.12], [-0.175, 0.4, -0.31], [-0.185, 0.435, -0.4]], 0.021, 14, 7));
    const from: P3 = [-0.1825, 0.424, -0.365], to: P3 = [-0.2125, 0.5455, -0.915], L = Math.hypot(...from.map((v, i) => to[i] - v));
    one(m.can, spindle(from, to, [[0, 0.0235], [0.012, 0.0245], [0.05, 0.045], [0.062, 0.0505], [0.07, 0.0512], [L - 0.065, 0.0535]], 32));
    one(m.steel, spindle(from, to, [[L - 0.068, 0.0535], [L - 0.066, 0.0555], [L - 0.05, 0.0555], [L - 0.018, 0.046], [L - 0.004, 0.038], [L, 0.034], [L, 0.018], [L - 0.03, 0.0165], [L - 0.03, 0]], 32));
    for (const t of [0.085, 0.3]) one(m.steel, spindle(from, to, [[t, 0.0525], [t, 0.0548], [t + 0.016, 0.055], [t + 0.016, 0.053]], 32));
    // (the guard over the hot pipe, with its slots)
    const pipe: Face = (a, t) => { const c = new THREE.CatmullRomCurve3([V(-0.156, 0.306, 0.07), V(-0.165, 0.33, -0.12), V(-0.175, 0.4, -0.31), V(-0.182, 0.425, -0.37)], false, 'centripetal').getPoint(t); return [c.x - 0.0285 * Math.cos(a), c.y + 0.0285 * Math.sin(a), c.z]; }, ends = [0, 0.03, 0.08, 0.2, 0.35, 0.5, 0.65, 0.8, 0.92, 0.97, 1];
    one(m.trim, sheet((a, t) => pipe(a, lerp(0.12, 0.96, t)), span(-0.95, 1.25, 10), ends, [-0.16, 0.36, -0.15]));
    for (let i = 0; i < 7; i++) one(m.gap, sheet((k, t) => { const [[a, b]] = around(k, 3); const q = pipe(0.15 + 0.5 * a * t, 0.22 + i * 0.1 + 0.016 * b * t); return [q[0] - 0.0008, q[1], q[2]]; }, ROUND, [0, 1], [-0.1, 0.36, -0.15]));
    one(m.steel, slab(rounded([[-0.60, 0.53], [-0.64, 0.54], [-0.6, 0.74], [-0.575, 0.74]], 0.008), -0.168, -0.163, 0.001));
    bolt(P, m, [-0.168, 0.555, -0.617], [-1, 0, 0], 0.006);
  }

  /** the lamp in its cup, the cowl and the windscreen over it, the beak under it, the turn lamps, the plate */
  private nose(m: Mats, P: Parts, one: Add, both: Add) {
    const dir = new THREE.Matrix4().makeRotationX(0.03).setPosition(0, 0.93, 0.565), on = (mat: THREE.Material, g: THREE.BufferGeometry) => P.addM(mat, g, dir), turn = (p: P2[], n = 44) => new THREE.LatheGeometry(p.map(([z, r]) => new THREE.Vector2(r, z)), n).rotateX(PI / 2);
    on(m.trim, turn([[-0.062, 0], [-0.062, 0.03], [-0.05, 0.062], [-0.025, 0.083], [0.01, 0.0935], [0.05, 0.0965], [0.0585, 0.0965], [0.061, 0.0945], [0.061, 0.0885], [0.052, 0.0865]]));
    on(m.mirror, facetBowl(0.0865, 0.052, 0.02, 26, 6).translate(0, 0, 0.052));
    on(m.gap, new THREE.CircleGeometry(0.0205, 20).translate(0, 0, 0.004));
    on(m.lamp, new THREE.SphereGeometry(0.0115, 14, 10).translate(0, 0, 0.02));
    // (a little cap before the bulb, on three wires: it keeps the light off the eyes of those who come the other way)
    on(m.chrome, turn([[0.03, 0.0001], [0.034, 0.012], [0.03, 0.0165], [0.018, 0.017]], 20));
    for (let i = 0; i < 3; i++) { const a = (i / 3) * 2 * PI + PI / 2; on(m.chrome, rod([Math.cos(a) * 0.0165, Math.sin(a) * 0.0165, 0.024], [Math.cos(a) * 0.05, Math.sin(a) * 0.05, 0.018], 0.0013, 0.0013, 5)); }
    on(m.lens, dome(0.0885, 0.02, 40).translate(0, 0, 0.0535));
    both(m.steel, rod([0.075, 0.93, 0.55], [0.075, 0.9, 0.42], 0.01));
    both(m.steel, tube([[0.085, 0.99, 0.545], [0.095, 1.07, 0.53], [0.09, 1.17, 0.505]], 0.0065));
    // the windscreen, held by two screws on each side, and under it a painted cowl round the top of the lamp
    const w = (v: number) => 0.135 + 0.035 * Math.sin(v * 2.2) - 0.045 * v * v, screen: Face = (x, v) => [x * w(v), 0.995 + 0.3 * v - 0.025 * x * x * v, 0.605 - 0.125 * v - 0.075 * x * x];
    one(m.glass, sheet(screen, span(-1, 1, 16), span(0, 1, 9), [0, 1.1, 0.3]));
    one(m.glass, tube([...span(0.12, 1, 6).map((v) => screen(-1, v)), ...span(-0.9, 0.9, 12).map((x) => screen(x, 1)), ...span(1, 0.12, 6).map((v) => screen(1, v))], 0.0022, 5, 2));
    const cowl: Face = (a, v) => {
      const r = lerp(0.1005, 0.124, v), c = Math.cos(a), up = Math.max(0, c) ** 2;
      return [Math.sin(a) * (r + 0.012 * v), 0.93 + c * r + 0.028 * up * v, 0.622 - 0.004 * v - 0.115 * v * (1 - 0.55 * up) - 0.03 * v * v * (1 - up)];
    };
    const wide = span(-1.95, 1.95, 40), deepK = [0, 0.04, 0.12, 0.3, 0.55, 0.8, 0.96, 1];
    one(m.paint, sheet(cowl, wide, deepK, [0, 0.93, 0.5]));
    one(m.trim, sheet((a, v) => { const p = cowl(a, v); return [p[0] * 0.98, 0.93 + (p[1] - 0.93) * 0.98, p[2] - 0.002]; }, wide, [0, 0.5, 1], [0, 0.93, 3]));
    for (const a of [-1.1, 1.1, -0.72, 0.72]) { const p = cowl(a, 0.78), n = V(p[0], p[1] - 0.93, 0.05).normalize(); bolt(P, m, p, [n.x, n.y, n.z], 0.0042); }

    // the beak: high over the wheel, arched, with a crease down its middle and its edges turned down
    const line = through([[0.44, 0.79], [0.54, 0.811], [0.64, 0.82], [0.74, 0.813], [0.83, 0.79], [0.92, 0.75]]);
    const beak: Face = (u, v) => {
      const z = lerp(0.45, 0.92, v), f = Math.abs(u), half = (0.094 - 0.03 * v ** 1.5) * Math.sqrt(1 - clamp((v - 0.78) / 0.22, 0, 1) ** 2.2 * 0.96), lip = clamp((f - 0.86) / 0.14, 0, 1) * (1 - 0.8 * smoothstep(v, 0.82, 1));
      return [Math.sign(u) * half * (Math.min(f, 0.86) / 0.86 + 0.02 * lip), line(z) + 0.0045 * Math.max(0, 1 - f / 0.3) - 0.02 * Math.min(1, f / 0.86) ** 2 * (1 - 0.7 * smoothstep(v, 0.85, 1)) - 0.016 * lip, z - 0.02 * f * f * v];
    };
    const bu = [-1, -0.93, -0.86, -0.8, -0.6, -0.4, -0.3, -0.15, 0, 0.15, 0.3, 0.4, 0.6, 0.8, 0.86, 0.93, 1], bv = [...span(0, 0.8, 14), 0.84, 0.88, 0.92, 0.955, 0.98, 1];
    one(m.paint, sheet(beak, bu, bv, [0, 0.2, 0.7]));
    one(m.trim, sheet((u, v) => { const p = beak(u, v); return [p[0] * 0.985, p[1] - 0.003, p[2] - 0.002]; }, bu, bv, [0, 2, 0.7]));
    both(m.steel, rod([0.055, 0.8, 0.52], [0.05, 0.85, 0.44], 0.007, 0.007, 8));
    for (const x of [-0.045, 0.045]) for (const v of [0.12, 0.3]) { const p = beak(x / 0.075, v); bolt(P, m, p, [0, 1, 0], 0.0042); }

    // the turn lamps, each in a black shell on a rubber stalk
    for (const s of [-1, 1]) blinker(m, one, [s * 0.09, 0.895, 0.53], [s * 0.2, 0.9, 0.535], 1);
    // the plate, standing on the beak
    P.add(m.trim, rb(0.213, 0.052, 0.005, 0.002, 1), 0, 0.8435, 0.664, -0.22);
    P.add(m.plate1, new THREE.PlaneGeometry(0.205, 0.045), 0, 0.8442, 0.6675, -0.22);
    both(m.steel, rod([0.05, 0.815, 0.655], [0.05, 0.835, 0.6605], 0.004, 0.004, 6));
  }

  /** the lamp, the turn lamps, the mudguard with the plate on it */
  private tail(m: Mats, P: Parts, one: Add, both: Add) {
    one(m.paint, loft([[-0.8, 0, 0.862, 0.092, 0.02, 0.03, 3], [-0.9, 0, 0.866, 0.09, 0.024, 0.028, 3.2], [-0.985, 0, 0.868, 0.083, 0.025, 0.025, 3.4], [-1.02, 0, 0.868, 0.079, 0.0245, 0.0245, 3.4]], 28, 3));
    one(m.trim, loft([[-1.0, 0, 0.868, 0.081, 0.0265, 0.0265, 3.4], [-1.035, 0, 0.868, 0.078, 0.025, 0.025, 3.4]], 28, 2));
    one(m.tail, loft([[-1.056, 0, 0.868, 0.058, 0.014, 0.014, 3], [-1.05, 0, 0.868, 0.068, 0.019, 0.019, 3.2], [-1.03, 0, 0.868, 0.072, 0.021, 0.021, 3.4]], 28, 3));
    for (let i = -3; i <= 3; i++) one(m.tail, rb(0.0014, 0.032, 0.004, 0.0005, 1).translate(i * 0.0165, 0.868, -1.0555));
    const guard = (inner: number): Face => (x, v) => { const a = 0.3 + v * 1.05, f = Math.abs(x); return [x * (0.083 - 0.012 * v), 0.36 + (0.47 - inner) * Math.cos(a) - 0.022 * x * x - 0.012 * clamp((f - 0.85) / 0.15, 0, 1), -0.75 - (0.42 - inner) * Math.sin(a) + 0.012 * x * x]; }, xs = [-1, -0.92, -0.85, -0.5, 0, 0.5, 0.85, 0.92, 1];
    one(m.trim, sheet(guard(0), xs, span(0, 1, 14), [0, 0.36, -0.75]));
    one(m.trim, sheet(guard(0.004), xs, span(0, 1, 14), [0, 2, -3]));
    both(m.trim, rod([0.028, 0.85, -0.98], [0.02, 0.715, -1.105], 0.009, 0.007, 8));
    P.add(m.trim, rb(0.208, 0.108, 0.006, 0.003), 0, 0.66, -1.127, -0.28);
    P.add(m.plate, new THREE.PlaneGeometry(0.198, 0.099).rotateY(PI), 0, 0.6595, -1.1308, -0.28);
    P.add(m.trim, rb(0.062, 0.022, 0.022, 0.006), 0, 0.728, -1.118, -0.28);
    P.add(m.tail, rb(0.046, 0.012, 0.008, 0.003), 0, 0.727, -1.1295, -0.28);
    for (const s of [-1, 1]) { bolt(P, m, [s * 0.075, 0.697, -1.1205], [0, 0.276, -0.96], 0.0035); blinker(m, one, [s * 0.06, 0.822, -1.0], [s * 0.168, 0.822, -1.01], -1); }
  }

  private luggage(m: Mats, P: Parts, one: Add, both: Add) {
    // the frames the side bags hang on
    both(m.steel, tube([[0.115, 0.83, -0.5], [0.19, 0.825, -0.515], [0.207, 0.8, -0.52], [0.207, 0.64, -0.535], [0.207, 0.618, -0.56], [0.207, 0.612, -0.87], [0.207, 0.635, -0.9], [0.205, 0.81, -0.93], [0.19, 0.838, -0.935], [0.1, 0.848, -0.94]], 0.0085, 9, 4));
    both(m.steel, rod([0.207, 0.72, -0.528], [0.207, 0.72, -0.915], 0.006, 0.006, 8));
    for (const s of [1, -1]) saddlebag(P, m, s);

    // the watertight bag across them, its ends black and rolled shut
    const X = LONG.x, ring = span(0, 2 * PI, 72), core: P3 = [0, LONG.y, LONG.z];
    one(m.sheeting, tint(sheet((a, x) => longBag(a, x), ring, span(-0.228, 0.228, 34), core), DRY));
    for (const s of [-1, 1]) {
      const xs = [0.222, 0.236, 0.25, 0.265, 0.28, 0.295, 0.31, 0.322, X].map((x) => s * x);
      one(m.sheeting, tint(sheet((a, x) => longBag(a, x, 0.0012), ring, s > 0 ? xs : xs.reverse(), core), ENDS));
      one(m.sheeting, tint(clothRoll(0.0155, 0.212, []).rotateY(PI / 2).translate(s * (X + 0.004), LONG.y - 0.014, LONG.z), ENDS));
      for (const z of [-0.075, 0.075]) one(m.cloth, tint(ribbon([[s * (X - 0.05), 1.045, LONG.z + z], [s * (X - 0.018), 1.02, LONG.z + z], [s * (X + 0.012), 1.012, LONG.z + z], [s * (X + 0.022), 0.997, LONG.z + z], [s * (X + 0.01), 0.982, LONG.z + z]], [0, 0, 1], 0.02, 0.002, 4, [s, 1, 0]), WEB));
    }
    // (the strip along which it is welded)
    one(m.sheeting, tint(sheet((a, x) => longBag(a, x, 0.0011), [2.42, 2.5, 2.58], span(-0.222, 0.222, 30), core), ENDS));

    // the mat, rolled up, on top of it
    const top: P3 = [0, 1.1315, -0.728], r = 0.0445;
    one(m.cloth, tint(clothRoll(r, 0.52, TIES).translate(...top), MAT));
    // two straps round both, down to the rack: a buckle behind, and the end of the strap hanging from it
    for (const x of TIES) {
      const on = (a: number): P3 => longBag(a, x, 0.002), over = (a: number): P3 => [x, top[1] + Math.sin(a) * (r - 0.002), top[2] + Math.cos(a) * (r - 0.002)];
      one(m.cloth, tint(ribbon([[x, 0.93, -0.655], [x, 0.94, -0.632], on(-0.25), on(0.15), on(0.55), over(0.15), over(0.6), over(1.1), over(1.57), over(2.05), over(2.55), over(3.0), on(2.42), on(2.7), on(3.0), on(3.4), [x, 0.94, -0.862], [x, 0.93, -0.845]], [1, 0, 0], 0.026, 0.0024, 4, [0, 1, 0]), WEB));
      const b = longBag(2.66, x, 0.006), d = V(...longBag(2.56, x)).sub(V(...longBag(2.78, x))).normalize();
      for (const g of buckle(b, [1, 0, 0], [d.x, d.y, d.z], 0.036, 0.034)) one(m.chrome, g);
      one(m.trim, rb(0.027, 0.006, 0.026, 0.002, 1).rotateX(-0.85).translate(b[0], b[1] + 0.002, b[2] - 0.004));
      one(m.cloth, tint(ribbon([b, [x + 0.002, b[1] - 0.03, b[2] - 0.022], [x + 0.004, b[1] - 0.07, b[2] - 0.028], [x + 0.002, b[1] - 0.11, b[2] - 0.022], [x + 0.008, b[1] - 0.145, b[2] - 0.028]], [1, 0, 0], 0.024, 0.0018, 4, [0, 0, -1]), WEB));
    }
    // a net of rubber cord over what is left
    for (const s of [-1, 1]) for (let i = -2; i <= 2; i++) one(m.rubber, tube(span(0, 1, 9).map((t): P3 => { const x = i * 0.062 + s * (t - 0.5) * 0.17; return longBag(lerp(1.95, 3.3, t), clamp(x, -0.152, 0.152), 0.0026); }), 0.0021, 5, 2));
    for (const a of [1.95, 3.3]) one(m.rubber, tube(span(-0.152, 0.152, 8).map((x) => longBag(a, x, 0.0026)), 0.003, 5, 2));

    // a can of petrol behind it, on the rack, held by a strap
    const can = new THREE.Matrix4().makeRotationX(0.03).setPosition(-0.095, 1.012, -0.942), put = (mat: THREE.Material, g: THREE.BufferGeometry) => P.addM(mat, g, can);
    const flat = (p: P2[], d: number, b: number) => slab(p.map(([x, y]): P2 => [x, y]), -d / 2, d / 2, b).rotateY(PI / 2);
    put(m.sheeting, tint(flat(rounded([[-0.085, -0.078], [0.085, -0.078], [0.085, 0.05], [0.05, 0.078], [-0.085, 0.078]], 0.018), 0.066, 0.01), PETROL));
    for (const s of [-1, 1]) for (const [a, b] of [[-1, -1], [-1, 1]]) put(m.sheeting, tint(rb(0.15, 0.009, 0.004, 0.0018, 1).rotateZ(Math.atan2(0.1 * b, 0.13)).translate(0, -0.006, s * 0.0335 * -a), PETROL));
    put(m.sheeting, tint(tube([[-0.066, 0.072, 0], [-0.062, 0.1, 0], [-0.045, 0.106, 0], [0.008, 0.106, 0], [0.022, 0.099, 0], [0.025, 0.074, 0]], 0.0075, 8, 4), PETROL));
    put(m.sheeting, tint(spindle([0.058, 0.058, 0], [0.072, 0.075, 0], [[0, 0.018], [0.014, 0.018], [0.014, 0.0205], [0.034, 0.0205], [0.036, 0.018], [0.036, 0]], 16), 0x151515));
    one(m.cloth, tint(ribbon([[-0.14, 0.932, -0.9], [-0.14, 1.0, -0.905], [-0.14, 1.088, -0.908], [-0.14, 1.0965, -0.942], [-0.14, 1.088, -0.976], [-0.14, 1.0, -0.98], [-0.14, 0.932, -0.978]], [1, 0, 0], 0.022, 0.002, 4, [0, 1, 0]), WEB));

    // the prayer flags: a set of five on a cord, from the end of the bag to the can
    const a = V(0.33, 1.066, -0.868), b = V(-0.03, 1.108, -0.95), cord = (t: number) => a.clone().lerp(b, t).add(V(0, -0.034 * 4 * t * (1 - t), -0.012 * 4 * t * (1 - t)));
    one(m.cloth, tint(tube(span(0, 1, 10).map((t) => cord(t).toArray() as P3), 0.0018, 5, 2), 0xcfc8b6));
    for (let i = 0; i < 5; i++) {
      const t0 = 0.045 + i * 0.187, t1 = t0 + 0.172, flag: Face = (u, v) => { const p = cord(lerp(t0, t1, u)), q = v * v; return [p.x + 0.006 * q * Math.sin(i * 2.1), p.y - v * (0.078 - 0.004 * Math.sin(u * 7 + i)), p.z - 0.004 - 0.016 * q + 0.0075 * v * Math.sin(u * 6.5 + i * 1.7 + v * 1.4) + 0.004 * q * Math.sin(u * 13 + i)]; };
      for (const s of [1, -1]) one(m.cloth, printed(sheet((u, v) => { const p = flag(u, v); return [p[0], p[1], p[2] - s * 0.0004]; }, span(0, 1, 12), span(0, 1, 10), [0.15, 1, s > 0 ? 3 : -5]), FLAGS[i], 13));
    }
  }

  /** the fork, with all that turns with the handlebar */
  private steering(m: Mats) {
    const rest = new THREE.Matrix4().makeRotationX(-RAKE).setPosition(...HEAD), home = rest.clone().invert();
    this.fork.rotation.order = 'XYZ';
    this.fork.position.set(...HEAD);
    const holder = new THREE.Group(), legs = new THREE.Group();
    for (const g of [holder, legs]) { g.matrixAutoUpdate = false; g.matrix.copy(home); }
    this.fork.add(holder, this.leg, this.boots);
    this.leg.add(legs);
    this.group.add(this.fork);
    const P = new Parts(), Q = new Parts(), both = (to: Parts, mat: THREE.Material, g: THREE.BufferGeometry) => { to.addM(mat, g, I); to.addM(mat, mirrored(g), I); };
    // (a leg runs from the clamps down to the axle, a little ahead of the line the fork turns about)
    const down = (t: number, x = 0.098): P3 => [x, FRONT.y + 0.05 + t * Math.cos(RAKE), FRONT.z - 0.022 - t * Math.sin(RAKE)];
    both(P, m.chrome, rod(down(0.24), down(0.5), 0.0195, 0.0195, 16));
    both(P, m.cast, spindle(down(0.47), down(0.7), [[0, 0.0205], [0, 0.0265], [0.19, 0.0265], [0.196, 0.024], [0.2, 0.012], [0.2, 0]], 20));
    // the two clamps: a bridge from leg to leg, slit and screwed
    const bridge = (y: number, thick: number) => { const g = slab(round([-0.098, 0.056, 0.036], [0.098, 0.056, 0.036], [0, 0.0, 0.034]).map(([a, b]): P2 => [a, b]), -thick / 2, thick / 2, 0.004); return g.applyMatrix4(new THREE.Matrix4().set(0, 0, -1, 0, 1, 0, 0, y, 0, 1, 0, 0, 0, 0, 0, 1)).applyMatrix4(rest); };
    P.addM(m.cast, bridge(-0.146, 0.034), I);
    P.addM(m.cast, bridge(-0.014, 0.026), I);
    for (const s of [-1, 1]) for (const y of [-0.154, -0.138, -0.014]) { const p = V(s * 0.09, y, 0.0915).applyMatrix4(rest), q = V(0, 0, 1).transformDirection(rest); bolt(P, m, [p.x, p.y, p.z], [q.x, q.y, q.z], 0.0045); }
    { const p = V(0, 0, 0).applyMatrix4(rest), q = V(0, 1, 0).transformDirection(rest); bolt(P, m, [p.x, p.y, p.z], [q.x, q.y, q.z], 0.014); }
    // the lower legs: cast, with a collar at the top, a lug for the mudguard, and the foot that holds the axle
    both(Q, m.cast, spindle(down(-0.085), down(0.3), [[0, 0], [0, 0.014], [0.008, 0.023], [0.03, 0.026], [0.085, 0.0275], [0.13, 0.0265], [0.3, 0.0285], [0.335, 0.029], [0.34, 0.032], [0.356, 0.032], [0.36, 0.029], [0.36, 0.02]], 22));
    for (const s of [-1, 1]) {
      Q.addM(m.cast, spindle([s * 0.07, FRONT.y, FRONT.z], [s, FRONT.y, FRONT.z], [[0, 0.022], [0.052, 0.022], [0.054, 0.019], [0.054, 0]], 18), I);
      bolt(Q, m, [s * 0.124, FRONT.y, FRONT.z], [s, 0, 0], 0.0105);
      Q.addM(m.cast, slab(rounded([[FRONT.z - 0.07, FRONT.y + 0.235], [FRONT.z - 0.02, FRONT.y + 0.26], [FRONT.z - 0.045, FRONT.y + 0.31], [FRONT.z - 0.12, FRONT.y + 0.3]], 0.01), s > 0 ? 0.066 : -0.076, s > 0 ? 0.076 : -0.066, 0.002), I);
      // (a strip that shines back in a lamp's light)
      const a = down(0.15, s * 0.127), b = down(0.205, s * 0.127);
      Q.addM(m.trim, ribbon([down(0.142, s * 0.1255), down(0.17, s * 0.1255), down(0.198, s * 0.1255), down(0.213, s * 0.1255)], [0, Math.sin(RAKE), Math.cos(RAKE)], 0.024, 0.003, 2, [s, 0, 0]), I);
      Q.addM(m.amber, ribbon([a, down(0.17, s * 0.127), down(0.19, s * 0.127), b], [0, Math.sin(RAKE), Math.cos(RAKE)], 0.017, 0.0035, 2, [s, 0, 0]), I);
    }
    // the brake's hand on its disc: two halves, screwed together, the hose up to the lever
    const [hy, hz] = [FRONT.y + 0.095, FRONT.z - 0.1], hand = round([hz + 0.012, hy + 0.04, 0.022], [hz - 0.02, hy - 0.004, 0.022], [hz - 0.03, hy - 0.045, 0.018], [hz + 0.012, hy, 0.018]);
    Q.addM(m.cast, slab(hand, 0.07, 0.093, 0.005), I);
    Q.addM(m.cast, slab(round([hz + 0.006, hy + 0.034, 0.016], [hz - 0.026, hy - 0.04, 0.014]), 0.046, 0.056, 0.003), I);
    Q.addM(m.cast, slab(round([hz - 0.018, hy + 0.03, 0.01], [hz - 0.046, hy - 0.036, 0.01]), 0.05, 0.09, 0.003), I);
    for (const [z, y] of [[hz + 0.002, hy + 0.024], [hz - 0.022, hy - 0.018]]) Q.addM(m.alloy, spindle([0.0925, y, z], [1, y, z], [[0, 0.0145], [0.003, 0.0145], [0.0045, 0.012], [0.0045, 0.008], [0.002, 0.007], [0.002, 0]], 18), I);
    bolt(Q, m, [0.093, hy + 0.05, hz + 0.02], [1, 0, 0], 0.005); bolt(Q, m, [0.093, hy - 0.055, hz - 0.032], [1, 0, 0], 0.005);
    Q.addM(m.rubber, tube([[0.09, hy + 0.03, hz - 0.02], [0.108, hy + 0.09, hz - 0.05], [0.112, FRONT.y + 0.27, FRONT.z - 0.175], [0.108, FRONT.y + 0.4, FRONT.z - 0.24]], 0.0048, 7, 6), I);
    // the low mudguard close over the wheel, black, with its stays
    const guard = (inner: number): Face => (x, v) => { const a = -0.52 + v * 1.9, f = Math.abs(x), r = 0.362 - inner + 0.016 * (1 - f ** 2.4); return [x * (0.062 + 0.005 * Math.sin(v * 3)), FRONT.y + r * Math.cos(a), FRONT.z - r * Math.sin(a)]; }, gx = [-1, -0.94, -0.85, -0.7, -0.45, -0.2, 0, 0.2, 0.45, 0.7, 0.85, 0.94, 1];
    Q.addM(m.trim, sheet(guard(0), gx, span(0, 1, 26), [0, FRONT.y, FRONT.z]), I);
    Q.addM(m.trim, sheet(guard(0.0035), gx, span(0, 1, 26), [0, 3, FRONT.z]), I);
    both(Q, m.steel, tube([[0.062, FRONT.y + 0.335, FRONT.z + 0.12], [0.075, FRONT.y + 0.27, FRONT.z + 0.05], [0.082, FRONT.y + 0.235, FRONT.z - 0.05]], 0.0045, 7));
    Q.addM(m.steel, rod([-0.115, FRONT.y, FRONT.z], [0.115, FRONT.y, FRONT.z], 0.01), I);

    // --- the handlebar, the grips, the levers, the guards before the hands, the mirrors, the cables
    P.addM(m.steel, tube([[-0.27, 1.134, 0.3], [-0.17, 1.12, 0.334], [-0.09, 1.072, 0.345], [0, 1.068, 0.345], [0.09, 1.072, 0.345], [0.17, 1.12, 0.334], [0.27, 1.134, 0.3]], 0.0125, 12, 8), I);
    P.add(m.cast, rb(0.1, 0.026, 0.044, 0.008), 0, 1.044, 0.343);
    for (const s of [-1, 1]) {
      P.add(m.cast, rb(0.03, 0.034, 0.042, 0.008), s * 0.034, 1.071, 0.345);
      for (const z of [0.33, 0.36]) bolt(P, m, [s * 0.034, 1.0875, z], [0, 1, 0], 0.0042);
    }
    both(P, m.steel, rod([0.26, 1.1345, 0.3035], BAR_END, 0.0115));
    // (the rubber of a grip: a collar at its inner end, rings round it)
    const gripAt: P3 = [0.285, 1.134, 0.295], rings: P2[] = [[0, 0.0125], [0, 0.0235], [0.004, 0.0235], [0.006, 0.0175]];
    for (let i = 0; i < 15; i++) rings.push([0.0085 + i * 0.0074, 0.0163], [0.0095 + i * 0.0074, 0.0176], [0.0135 + i * 0.0074, 0.0176], [0.0145 + i * 0.0074, 0.0163]);
    rings.push([0.1195, 0.0178], [0.122, 0.0165], [0.122, 0.01]);
    both(P, m.rubber, spindle(gripAt, [0.4, 1.127, 0.2545], rings, 18));
    both(P, m.alloy, spindle([0.4, 1.127, 0.2545], [0.414, 1.126, 0.25], [[0, 0.012], [0, 0.0185], [0.011, 0.0185], [0.0145, 0.0155], [0.0145, 0]], 20));
    // the switches, each in its clamp; the lever before the grip, with a ball at its end
    both(P, m.trim, slab(rounded([[-0.024, -0.02], [0.022, -0.02], [0.024, 0.018], [-0.02, 0.02]], 0.009), -0.024, 0.024, 0.004).rotateY(0.34).translate(0.256, 1.136, 0.305));
    for (const [x, y, c] of [[0.245, 1.146, 'amber'], [0.262, 1.146, 'trim'], [0.254, 1.129, 'trim']] as const) both(P, m[c], rb(0.012, 0.008, 0.007, 0.002, 1).translate(x, y, 0.2865 - (x - 0.245) * 0.35));
    P.add(m.sheeting, tint(rb(0.013, 0.01, 0.008, 0.002, 1), 0x8a1a14), -0.247, 1.147, 0.286, 0, 0.34);
    both(P, m.alloy, tube([[0.24, 1.13, 0.332], [0.268, 1.125, 0.342], [0.3, 1.121, 0.345], [0.35, 1.119, 0.334], [0.4, 1.12, 0.316]], 0.0052, 8, 5));
    both(P, m.alloy, new THREE.SphereGeometry(0.0085, 12, 8).translate(0.405, 1.12, 0.314));
    both(P, m.cast, rb(0.034, 0.024, 0.034, 0.006).translate(0.232, 1.128, 0.326));
    P.add(m.trim, rb(0.05, 0.028, 0.036, 0.009), -0.226, 1.162, 0.336); P.add(m.trim, rb(0.054, 0.007, 0.04, 0.003, 1), -0.226, 1.178, 0.336);
    const shield = (side: number, off: number) => skin(18, 8, false, (u, v, o) => {
      const t = side > 0 ? u : 1 - u, a = -0.35 + t * 2.0, h = (0.017 + 0.03 * smoothstep(t, 0, 0.5) - 0.016 * smoothstep(t, 0.62, 1)) * (v - 0.5) * 2;
      o.set(0.302 + 0.118 * Math.cos(a) - off, 1.145 + h, 0.262 + 0.122 * Math.sin(a) - 0.02 * (v - 0.5) ** 2 * 4 - off);
    });
    both(P, m.trim, shield(-1, 0)); both(P, m.trim, shield(1, 0.004));
    both(P, m.trim, tube(span(0, 1, 12).map((t): P3 => { const a = -0.35 + t * 2; return [0.301 + 0.118 * Math.cos(a), 1.145, 0.261 + 0.122 * Math.sin(a)]; }), 0.0055, 7, 2));
    // the mirrors: round, on bent stalks with a nut at the foot
    both(P, m.steel, tube([[0.235, 1.145, 0.318], [0.238, 1.185, 0.32], [0.262, 1.245, 0.325], [0.315, 1.31, 0.32]], 0.005, 8, 6));
    both(P, m.steel, spindle([0.235, 1.14, 0.318], [0.2365, 1.2, 0.319], [[0, 0.0095], [0.014, 0.0095], [0.016, 0.006]], 6));
    const look = new THREE.Matrix4().makeRotationY(-0.16).setPosition(0.345, 1.335, 0.322), face = (p: P2[]) => new THREE.LatheGeometry(p.map(([z, q]) => new THREE.Vector2(q, z)), 36).rotateX(-PI / 2).scale(1, 0.86, 1).applyMatrix4(look);
    // (in its own frame y points back to the rider: the glass is there, sunk in its rim)
    both(P, m.trim, face([[-0.02, 0.0001], [-0.0195, 0.02], [-0.015, 0.043], [-0.006, 0.057], [0.003, 0.0615], [0.0075, 0.0615], [0.0085, 0.06], [0.0075, 0.0585], [0.0055, 0.058]]));
    both(P, m.rear, face([[0.0045, 0.0582], [0.0082, 0.047], [0.0112, 0.034], [0.0132, 0.018], [0.0139, 0]]));
    both(P, m.steel, new THREE.SphereGeometry(0.0105, 12, 8).translate(0.318, 1.312, 0.336));
    for (const p of [
      [[0.232, 1.128, 0.345], [0.16, 1.105, 0.43], [0.07, 0.99, 0.455], [0.06, 0.8, 0.4]], [[-0.24, 1.128, 0.33], [-0.15, 1.12, 0.45], [-0.06, 0.97, 0.47], [-0.05, 0.8, 0.41]],
      [[-0.226, 1.13, 0.345], [-0.13, 1.09, 0.44], [0.03, 1.02, 0.455], [0.104, 0.92, 0.475], [0.108, 0.78, 0.54]], [[0.18, 1.105, 0.325], [0.1, 1.05, 0.36], [0.05, 0.98, 0.4], [0.045, 0.84, 0.39]],
    ] as P3[][]) P.addM(m.rubber, tube(p, 0.004, 7, 8), I);

    // --- the round dial, facing the rider
    const dial = new THREE.Group();
    dial.position.set(0, 1.135, 0.415);
    dial.rotation.x = -0.86;
    const D = new Parts();
    D.add(m.trim, cyl(0.064, 0.05, 0.036, 32), 0, -0.019, 0);
    D.add(m.chrome, new THREE.TorusGeometry(0.0615, 0.004, 8, 36), 0, 0, 0, PI / 2);
    D.add(m.face, new THREE.CircleGeometry(0.059, 36), 0, 0.0005, 0, -PI / 2, 0, PI);
    D.build(dial);
    const n = new THREE.Mesh(rb(0.0035, 0.002, 0.05, 0.001, 1).translate(0, 0.004, 0.017), new THREE.MeshBasicMaterial({ color: 0xff4a1c }));
    this.needle.add(n);
    dial.add(this.needle);
    P.add(m.steel, rb(0.05, 0.02, 0.09, 0.006), 0, 1.09, 0.39, 0.5);
    P.build(holder, true, LEAST);
    Q.build(legs, true, LEAST);
    holder.add(dial);
    castAsOne(holder);
    castAsOne(legs);

    // the boots, hung from the clamp (y: down along the leg from there)
    const F = new Parts(), folds: P2[] = [[0, 0.0305], [0.008, 0.0305]], N = 13;
    for (let i = 0; i < N; i++) { const a = 0.011 + (i / N) * (BOOT - 0.022), s = (BOOT - 0.022) / N; folds.push([a, 0.0268], [a + s * 0.28, 0.0325], [a + s * 0.5, 0.0342], [a + s * 0.72, 0.0325]); }
    folds.push([BOOT - 0.01, 0.0268], [BOOT - 0.008, 0.0325], [BOOT, 0.0325]);
    both(F, m.rubber, spindle([0.098, 0, 0.0558], [0.098, -1, 0.0558], folds, 20));
    F.build(this.boots, true, LEAST);
    this.boots.position.y = -0.163;

    // where the hands hold it: x along the bar to its end, z ahead
    const way = V(...BAR_END).sub(V(...GRIP)).normalize();
    for (const [i, s] of [1, -1].entries()) {
      const g = this.grips[i], x = V(way.x, way.y * s, way.z * s), y = V(0, 1, 0).addScaledVector(x, -x.y).normalize(), z = V(0, 0, 0).crossVectors(x, y);
      g.position.set(s * GRIP[0], GRIP[1], GRIP[2]);
      g.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, y, z));
      holder.add(g);
    }

    const { g, P: W } = wheel(m, FRONT, 0.092, 0.262, 44, 0.046);
    this.front = g;
    disc(W, m, 0.0625, 0.116, 0.15, 0.04, 8);
    W.build(g, true, LEAST);
    castAsOne(g);
    g.position.set(0, FRONT.y, FRONT.z).applyMatrix4(home);
    this.leg.add(g);
  }

  /** the arm, the back wheel, the chain */
  private back(m: Mats) {
    const P = new Parts(), z = REAR.z - PIVOT[2], y = REAR.y - PIVOT[1];
    this.arm.position.set(...PIVOT);
    for (const s of [-1, 1]) {
      P.addM(m.steel, loft([[z - 0.05, s * 0.118, y, 0.012, 0.02, 0.02, 5], [z + 0.06, s * 0.118, y, 0.013, 0.027, 0.024, 5], [-0.14, s * 0.105, -0.012, 0.015, 0.034, 0.03, 5], [0.02, s * 0.1, 0, 0.018, 0.03, 0.03, 4]], 28, 4), I);
      // the end of the arm: the slot the axle sits in, the screw that pulls the chain tight, the nut
      P.addM(m.alloy, slab(rounded([[z - 0.034, y - 0.016], [z + 0.034, y - 0.016], [z + 0.034, y + 0.016], [z - 0.034, y + 0.016]], 0.005), s > 0 ? 0.129 : -0.133, s > 0 ? 0.133 : -0.129, 0.001), I);
      P.addM(m.alloy, rod([s * 0.118, y, z - 0.05], [s * 0.118, y, z - 0.072], 0.0045, 0.0045, 8), I);
      bolt(P, m, [s * 0.133, y, z], [s, 0, 0], 0.0115);
    }
    P.addM(m.steel, rod([-0.13, y, z], [0.13, y, z], 0.009), I);
    P.add(m.steel, rb(0.2, 0.055, 0.06, 0.02), 0, -0.01, -0.12);
    // the spring that holds it up, from the arm to the frame: a rod, its reservoir, and the wire wound round it
    P.addM(m.chrome, rod([0, 0.0, -0.118], [0, 0.17, -0.093], 0.008), I);
    P.addM(m.cast, spindle([0, 0.13, -0.099], [0, 0.29, -0.075], [[0, 0.02], [0.1, 0.02], [0.105, 0.036], [0.115, 0.036], [0.12, 0.02], [0.16, 0.014]], 18), I);
    const foot = V(0, 0.025, -0.114), way = V(0, 0.205, 0.03);
    P.addM(m.alloy, new THREE.TubeGeometry(new (class extends THREE.Curve<THREE.Vector3> { constructor() { super(); } getPoint(t: number, o = V(0, 0, 0)) { const a = t * 7.5 * 2 * PI; return o.copy(foot).addScaledVector(way, t).add(V(Math.cos(a) * 0.031, 0, Math.sin(a) * 0.031)); } })(), 130, 0.0058, 7), I);
    P.addM(m.cast, spindle([0, 0.018, -0.115], [0, 0.03, -0.1135], [[0, 0.0], [0, 0.036], [0.006, 0.036], [0.006, 0]], 20), I);
    // the chain, link by link, over both sprockets; the guard over it
    for (const [a, b] of [[0.05, 0.092], [-0.05, -0.092]]) {
      const from = V(0.092, a, 0.0), to = V(0.092, y + b, z), d = to.clone().sub(from), n = Math.round(d.length() / 0.0165), tilt = Math.atan2(-d.y, d.z);
      for (let i = 0; i < n; i++) { const c = from.clone().addScaledVector(d, (i + 0.5) / n); for (const s of [-1, 1]) P.addM(m.steel, box(0.0018, 0.0125, 0.0195).rotateX(tilt).translate(c.x + s * (i % 2 ? 0.0062 : 0.0042), c.y, c.z), I); }
      P.addM(m.steel, rod(from.toArray() as P3, to.toArray() as P3, 0.0036, 0.0036, 6), I);
    }
    const cover = (inner: number): Face => (u, t) => { const c = lerp(0.066, y + 0.118, t), zz = lerp(-0.04, z + 0.005, t); return [0.081 + (0.032 - inner) * u ** 0.6, c - 0.05 * u ** 3 - inner, zz]; };
    P.addM(m.trim, sheet(cover(0), [0, 0.2, 0.45, 0.65, 0.8, 0.9, 1], span(0, 1, 8), [0.05, -0.2, -0.3]), I);
    P.addM(m.trim, sheet(cover(0.003), [0, 0.2, 0.45, 0.65, 0.8, 0.9, 1], span(0, 1, 8), [0.3, 0.6, -0.3]), I);
    // the back brake's hand, on the right
    P.addM(m.cast, slab(round([z + 0.075, y + 0.07, 0.02], [z + 0.1, y + 0.02, 0.02]), -0.108, -0.068, 0.005), I);
    P.addM(m.cast, slab(round([z + 0.0, y, 0.026], [z + 0.09, y + 0.045, 0.016]), -0.107, -0.1, 0.002), I);
    P.addM(m.rubber, tube([[-0.1, y + 0.08, z + 0.09], [-0.112, y + 0.09, z + 0.16], [-0.112, 0.035, -0.2], [-0.106, 0.04, -0.03]], 0.0045, 7, 5), I);
    P.build(this.arm, true, LEAST);
    castAsOne(this.arm);
    const { g, P: W } = wheel(m, REAR, 0.14, 0.222, 36, 0.056);
    this.rear = g;
    disc(W, m, -0.0855, 0.083, 0.112, 0.036, 6);
    // the big toothed wheel for the chain
    const teeth: P2[] = [];
    for (let i = 0; i < 42; i++) for (const [t, r] of [[-0.3, 0.0905], [-0.12, 0.0985], [0.12, 0.0985], [0.3, 0.0905]]) { const a = ((i + t) / 42) * 2 * PI; teeth.push([Math.cos(a) * r, Math.sin(a) * r]); }
    const cut = Array.from({ length: 6 }, (_, i) => { const a = (i / 6) * 2 * PI; return circle(Math.cos(a) * 0.063, Math.sin(a) * 0.063, 0.0145, 14); });
    W.addM(m.spoke, slab(teeth, 0.0895, 0.0945, 0.0008, [circle(0, 0, 0.03, 24), ...cut]), I);
    W.build(g, true, LEAST);
    castAsOne(g);
    g.position.set(0, y, z);
    this.arm.add(g);
    this.group.add(this.arm);
  }

  /** steer: how far the bar is turned; how much higher than at rest each wheel is held (m), and how far it has rolled (rad);
   *  rpm, of a dial that ends at `full`; stand: the side stand, 0 folded .. 1 down */
  pose(steer: number, front: number, rear: number, spinF: number, spinR: number, rpm: number, full: number, stand: number) {
    this.fork.rotation.set(-RAKE, steer, 0);
    this.leg.position.y = front / Math.cos(RAKE);
    this.boots.scale.y = Math.max(0.15, 1 - this.leg.position.y / BOOT);
    this.front.rotation.x = spinF;
    const long = PIVOT[2] - REAR.z;
    this.arm.rotation.x = Math.asin(Math.max(-0.6, Math.min(0.6, rear / long)));
    this.rear.rotation.x = spinR - this.arm.rotation.x;
    this.needle.rotation.y = 2.3 - 4.6 * Math.max(0, Math.min(1, rpm / full));
    this.stand.rotation.set(1.42 * (1 - stand), 0, 0.42 * stand);
  }

  /** where a hand holds the bar (0 left, 1 right), in the bike's frame */
  grip(i: number, at: THREE.Vector3, q: THREE.Quaternion) {
    const g = this.grips[i];
    _m.copy(g.matrix.compose(g.position, g.quaternion, g.scale));
    this.fork.updateMatrix();
    _m.premultiply(g.parent!.matrix).premultiply(this.fork.matrix).decompose(at, q, _s);
  }
}
const _m = new THREE.Matrix4(), _s = new THREE.Vector3();
type Add = (mat: THREE.Material, g: THREE.BufferGeometry) => void;
/** how long the fork's rubber boots are at rest */
const BOOT = 0.21;

/** a turn lamp at the end of its stalk, looking ahead (1) or back (-1) */
function blinker(m: Mats, one: Add, from: P3, to: P3, way: number) {
  const s = Math.sign(to[0]);
  one(m.rubber, spindle(from, to, [[0, 0.011], [0.012, 0.0095], [0.05, 0.007], [0.1, 0.0085]], 12));
  const shell = loft([[-0.026, 0, 0, 0.006, 0.005, 0.005, 2.4], [-0.018, 0, 0, 0.019, 0.012, 0.012, 2.6], [0, 0, 0, 0.0255, 0.0165, 0.0165, 2.8], [0.012, 0, 0, 0.026, 0.017, 0.017, 2.8]], 20, 3), glass = loft([[0.011, 0, 0, 0.0245, 0.0157, 0.0157, 2.8], [0.02, 0, 0, 0.0225, 0.0142, 0.0142, 2.7], [0.0255, 0, 0, 0.014, 0.008, 0.008, 2.4]], 20, 3);
  for (const [mat, g] of [[m.trim, shell], [m.amber, glass]] as const) one(mat, (way < 0 ? g.rotateY(PI) : g).translate(to[0] + s * 0.012, to[1], to[2]));
}
/** a flag: its colour, and the darker print on it. n: how many points a row has */
function printed(g: THREE.BufferGeometry, color: number, n: number) {
  tint(g, color);
  const c = g.attributes.color, rows = c.count / n;
  for (let i = 0; i < c.count; i++) {
    const u = (i % n) / (n - 1), v = Math.floor(i / n) / (rows - 1), k = Math.max(Math.abs(u - 0.5) * 2.6, Math.abs(v - 0.5) * 2.4) < 1 ? 0.62 + 0.3 * (((i % n) + Math.floor(i / n)) % 2) : 1;
    c.setXYZ(i, c.getX(i) * k, c.getY(i) * k, c.getZ(i) * k);
  }
  return g;
}

/** the dial's face: thousands of turns a minute, 0 to `full`, red from `red` */
export function dialTexture(full: number, red: number) {
  const cv = document.createElement('canvas');
  cv.width = cv.height = 256;
  const c = cv.getContext('2d')!, at = (v: number) => -Math.PI / 2 - 2.3 + 4.6 * (v / full);
  c.fillStyle = '#0b0c0e'; c.fillRect(0, 0, 256, 256);
  c.strokeStyle = '#c23a1e'; c.lineWidth = 9; c.beginPath(); c.arc(128, 128, 108, at(red), at(full)); c.stroke();
  c.strokeStyle = c.fillStyle = '#efece2';
  c.font = 'bold 27px Arial, sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle';
  for (let v = 0; v <= full; v += 500) {
    const a = at(v), big = v % 1000 === 0, x = Math.cos(a), y = Math.sin(a), r = big ? 94 : 102;
    c.lineWidth = big ? 4 : 2; c.beginPath(); c.moveTo(128 + x * r, 128 + y * r); c.lineTo(128 + x * 112, 128 + y * 112); c.stroke();
    if (big) c.fillText(String(v / 1000), 128 + x * 74, 128 + y * 74);
  }
  c.font = '15px Arial, sans-serif'; c.fillText('x1000', 128, 176);
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}
