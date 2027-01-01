// The jeep as it looks from outside. (From the driver's seat you see the body in jeep.ts, which that view was built
// round; Jeep.seenFrom swaps the two.)
//
// The sheet metal is a few formulas: how far out the side stands at a height and a place along it, how high the bonnet
// and the wings are, where the canvas hangs. Everything on the body (shut lines, windows, flares, hinges) is laid on
// those same formulas, so it follows their curves. What the rest of the game knows of the jeep stays put: the wheels,
// the lamps, the spare, the chassis rails (the jack goes under them) and the rack's rails (the lantern hangs there).
//
// (How sheets, lines and pipes are made is shared with the camper van, vanmodel.ts.)
//
// Body frame as in vehicle.ts: +x left, +y up, +z forward. Only the +x half is worked out; `two` adds its mirror image.
import * as THREE from 'three';
import { Parts, box, cyl, rb as rounded } from './parts';
import { WHEELS } from './vehicle';
import { along, band, clothRoll, dome, facetBowl, planar, ring, rows, seam } from './realparts';
import { loft, tint } from './shapes';
import type { Steps } from './breath';

export type P3 = [number, number, number];
export type P2 = [number, number];
/** a surface: a point for every u, v */
export type Face = (u: number, v: number) => P3;
export type Mats = Record<'paint' | 'trim' | 'steel' | 'chrome' | 'gun' | 'gloss' | 'gap' | 'fins' | 'mirror' | 'glass' | 'vinyl' | 'lens' | 'lamp' | 'tail' | 'rev' | 'amber' | 'canvas' | 'binding' | 'load' | 'red' | 'plate', THREE.Material>;

const { clamp, lerp, smoothstep, smootherstep } = THREE.MathUtils;
const PI = Math.PI;
/** (thin strips get by with a simpler rounding) */
const rb = (w: number, h: number, d: number, r: number, seg = Math.min(w, h, d) < 0.05 ? 1 : 2) => rounded(w, h, d, r, seg);
export const span = (a: number, b: number, n: number) => Array.from({ length: n + 1 }, (_, i) => lerp(a, b, i / n));

// --- how sheets, lines and pipes are made -------------------------------------------------------------------
/** a smooth curve through points (x rising) that never overshoots them */
export function through(p: P2[]) {
  const d = p.slice(1).map(([x, y], i) => (y - p[i][1]) / (x - p[i][0]));
  const m = p.map((_, i) => (i === 0 ? d[0] : i === d.length ? d[i - 1] : d[i - 1] * d[i] <= 0 ? 0 : (2 * d[i - 1] * d[i]) / (d[i - 1] + d[i])));
  return (x: number) => {
    let i = 0;
    while (i < p.length - 2 && x > p[i + 1][0]) i++;
    const h = p[i + 1][0] - p[i][0], t = clamp((x - p[i][0]) / h, 0, 1), s = t * t * (3 - 2 * t);
    return lerp(p[i][1], p[i + 1][1], s) + h * t * (1 - t) * ((1 - t) * m[i] - t * m[i + 1]);
  };
}

/** the way f faces at u, v: across both its directions there (where one of them shrinks to nothing, from close by) */
function facing(f: Face, u: number, v: number, [u0, u1, v0, v1]: number[]): THREE.Vector3 {
  const a = new THREE.Vector3(), b = new THREE.Vector3(), q = new THREE.Vector3(), eu = (u1 - u0) * 1e-3, ev = (v1 - v0) * 1e-3;
  for (const k of [0, 0.02, 0.08]) {
    const s = lerp(u, (u0 + u1) / 2, k), t = lerp(v, (v0 + v1) / 2, k);
    a.set(...f(Math.min(s + eu, u1), t)).sub(q.set(...f(Math.max(s - eu, u0), t)));
    b.set(...f(s, Math.min(t + ev, v1))).sub(q.set(...f(s, Math.max(t - ev, v0))));
    const la = a.length(), lb = b.length();
    if (la > 1e-9 && lb > 1e-9 && q.crossVectors(a, b).length() > 0.02 * la * lb) return q.normalize();
  }
  return new THREE.Vector3(0, 1, 0);
}

/** a curved panel over us × vs (both rising), facing away from the point `from` */
export function sheet(f: Face, us: number[], vs: number[], from: P3 = [0, 1, 0]) {
  const n = us.length, pos: number[] = [], nor: number[] = [], idx: number[] = [], over = [us[0], us[n - 1], vs[0], vs[vs.length - 1]];
  let out = 0;
  for (const v of vs) for (const u of us) {
    const p = f(u, v), q = facing(f, u, v, over);
    out += q.x * (p[0] - from[0]) + q.y * (p[1] - from[1]) + q.z * (p[2] - from[2]);
    pos.push(...p); nor.push(q.x, q.y, q.z);
  }
  for (let j = 0; j < vs.length - 1; j++) for (let i = 0; i < n - 1; i++) {
    const a = j * n + i, b = a + 1, c = a + n, d = c + 1;
    if (out > 0) idx.push(a, b, c, b, d, c); else idx.push(a, c, b, b, c, d);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(out > 0 ? nor : nor.map((x) => -x), 3));
  g.setIndex(idx);
  return g;
}

/** f, lifted off itself by `off` (away from `from`) */
export function raised(f: Face, off: number, from: P3): Face {
  return (u, v) => {
    const p = f(u, v), q = facing(f, u, v, [u - 1, u + 1, v - 1, v + 1]), s = q.x * (p[0] - from[0]) + q.y * (p[1] - from[1]) + q.z * (p[2] - from[2]) < 0 ? -off : off;
    return [p[0] + q.x * s, p[1] + q.y * s, p[2] + q.z * s];
  };
}

/** a thin line laid on f along a path in its u, v: a shut line, a seam */
export function line(f: Face, path: P2[], w: number, off = 0.002, from: P3 = [0, 1, 0]) {
  const on = raised(f, off, from), pos: number[] = [], nor: number[] = [], idx: number[] = [], q = new THREE.Vector3(), t = new THREE.Vector3();
  path.forEach(([u, v], i) => {
    const p = on(u, v), n = q.set(...p).sub(t.set(...f(u, v))).normalize().clone(), a = path[Math.max(0, i - 1)], b = path[Math.min(path.length - 1, i + 1)];
    t.set(...on(...b)).sub(q.set(...on(...a))).normalize();
    q.crossVectors(n, t).setLength(w / 2);
    for (const s of [1, -1]) { pos.push(p[0] + q.x * s, p[1] + q.y * s, p[2] + q.z * s); nor.push(n.x, n.y, n.z); }
    if (i) { const k = 2 * i; idx.push(k - 2, k - 1, k, k - 1, k + 1, k); }
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setIndex(idx);
  return g;
}

/** once round a rounded rectangle, k in 0..4 (a corner at every whole number), and the same on the square it is cut from */
export function around(k: number, n: number): [P2, P2] {
  const i = Math.floor(k) % 4, q = -1 + 2 * (k - Math.floor(k)), [x, y] = ([[1, q], [-q, 1], [-1, -q], [q, -1]] as P2[])[i];
  const s = Math.pow(Math.abs(x) ** n + Math.abs(y) ** n, -1 / n);
  return [[x * s, y * s], [x, y]];
}
export const ROUND = [0, 1, 2, 3].flatMap((i) => span(0, 1, 6).slice(0, 6).map((t) => i + 0.5 - 0.5 * Math.cos(t * PI))).concat(4);
/** a rounded patch on f, middle c and half size h in its u, v */
export const pad = (f: Face, c: P2, h: P2, off: number, n = 5, from: P3 = [0, 1, 0]) => {
  const on = raised(f, off, from);
  return sheet((k, t) => { const [p] = around(k, n); return on(c[0] + h[0] * p[0] * t, c[1] + h[1] * p[1] * t); }, ROUND, [0, 0.5, 1], from);
};

const curve = (p: P3[], closed = false) => new THREE.CatmullRomCurve3(p.map((q) => new THREE.Vector3(...q)), closed, 'centripetal');
export const pipe = (p: P3[], r: number, seg = p.length * 4, closed = false, sides = 8) => new THREE.TubeGeometry(curve(p, closed), seg, r, sides, closed);
export const straight = (a: P3, b: P3, r: number, sides = 8) => new THREE.TubeGeometry(new THREE.LineCurve3(new THREE.Vector3(...a), new THREE.Vector3(...b)), 1, r, sides);
/** the mirror image on the jeep's other side */
function flipX(geo: THREE.BufferGeometry) {
  const g = geo.index ? geo.toNonIndexed() : geo.clone();
  for (const a of Object.values(g.attributes) as THREE.BufferAttribute[]) {
    const s = a.itemSize, d = a.array as Float32Array;
    if (s === 3) for (let i = 0; i < d.length; i += 3) d[i] *= -1;
    // (and each triangle the other way round, so that it still faces out)
    for (let i = 0; i < d.length; i += 3 * s) for (let k = 0; k < s; k++) { const t = d[i + s + k]; d[i + s + k] = d[i + 2 * s + k]; d[i + 2 * s + k] = t; }
  }
  return g;
}

// --- the shape ----------------------------------------------------------------------------------------------
/** the wheel arches: their radius and middle; the body's foot */
const AR = 0.56, AY = 0.5, BOT = 0.58, DZ = Math.sqrt(AR * AR - (BOT - AY) ** 2), A0 = Math.atan2(BOT - AY, DZ);
const NOSE = 2.03, TAIL = -2.035;
const AXLES = [WHEELS[0][1], WHEELS[2][1]];
/** how far a corner of radius r has fallen back, d past its start */
const corner = (d: number, r: number) => (d <= 0 ? 0 : r - Math.sqrt(Math.max(0, r * r - Math.min(d, r) ** 2)));
/** half the body's width at its widest: full at the doors, narrower to the nose and a little to the tail */
const belt = (z: number) => 0.893 - 0.093 * clamp((z - 0.3) / 1.73, 0, 1) ** 1.6 - 0.022 * clamp((-z - 0.3) / 1.73, 0, 1) ** 1.6;
/** the side: out most a little under the waist, leaning in above it and tucked in below, with a crease and a sill */
const side = (y: number, z: number) => belt(z) - corner(z - NOSE + 0.07, 0.07) - corner(TAIL + 0.09 - z, 0.09)
  - (y < 0.98 ? 0.03 * ((0.98 - y) / 0.4) ** 2 : 0.035 * ((y - 0.98) / 0.38) ** 2)
  - 0.009 * smoothstep(y, 1.15, 1.17) * smoothstep(-z, -0.62, -0.5) - 0.012 * smoothstep(-y, -0.72, -0.68);
/** the side's lower edge: the sill, or the arch over a wheel */
const foot = (z: number) => AXLES.reduce((y, a) => (Math.abs(z - a) < DZ ? AY + Math.sqrt(AR * AR - (z - a) ** 2) : y), BOT);

/** along the middle of the bonnet; the wings beside it, which sweep up into the doors; where the one steps down to the other */
const mid = through([[0.56, 1.354], [0.9, 1.343], [1.25, 1.322], [1.6, 1.29], [1.85, 1.25], [1.97, 1.217], [2.03, 1.18]]);
const wing = through([[0.56, 1.347], [0.66, 1.337], [0.8, 1.26], [0.95, 1.2], [1.1, 1.19], [1.6, 1.185], [1.85, 1.155], [2.03, 1.09]]);
const edge = through([[0.56, 0.745], [1.2, 0.7], [1.7, 0.65], [2.03, 0.6]]);
/** the front from above: a crowned bonnet with a raised middle, a step, the wing */
const top = (x: number, z: number) => {
  const e = edge(z), k = Math.min(Math.abs(x) / e, 1), dome = 0.022 * smoothstep(-Math.abs(x), -0.34, -0.24) * smoothstep(z, 0.74, 0.95) * smoothstep(-z, -1.95, -1.7);
  return lerp(mid(z) - 0.03 * k * k + dome, wing(z) - 0.12 * Math.max(0, Math.abs(x) - e), smootherstep(Math.abs(x), e - 0.01, e + 0.045));
};
/** the front half: u from the middle of the bonnet out (1 its edge, 2 past the step, 3 the shoulder) and down the side to its foot */
const front: Face = (u, z) => {
  const e = edge(z), r = 0.05;
  let y = wing(z) - 0.07, xs = 0;
  for (let k = 0; k < 3; k++) { xs = side(y, z) - r; y = top(xs, z) - r; }
  if (u >= 4) { const h = lerp(y, foot(z), u - 4); return [side(h, z), h, z]; }
  if (u >= 3) { const a = ((u - 3) * PI) / 2; return [xs + r * Math.sin(a), y + r * Math.cos(a), z]; }
  const x = u < 1 ? u * (e - 0.02) : u < 2 ? e - 0.02 + (u - 1) * 0.075 : lerp(Math.min(e + 0.055, xs), xs, u - 2);
  return [x, top(x, z), z];
};
const DECK = 1.385, RAIL = 1.335;
/** the tub: u across the floor of the cabin (1 its edge), over the rail (2) and down the side to its foot (4) */
const tub: Face = (u, z) => {
  const s = side(RAIL, z), d = Math.min(0.79, s - 0.05), y = u < 3 ? lerp(RAIL, 1.1, u - 2) : lerp(1.1, foot(z), u - 3);
  if (u < 1) return [u * d, DECK, z];
  if (u < 2) { const a = ((u - 1) * PI) / 2; return [d + (s - d) * Math.sin(a), RAIL + (DECK - RAIL) * Math.cos(a), z]; }
  return [side(y, z), y, z];
};
const tail: Face = (u, y) => [u * (y > RAIL ? tub(1 + Math.acos((y - RAIL) / (DECK - RAIL)) / (PI / 2), TAIL)[0] : side(y, TAIL)), y, TAIL];
/** the side as (along, up) */
const flank: Face = (z, y) => [side(y, z), y, z];
const lid: Face = (x, z) => [x, top(x, z), z];

/** a flare over the wheel at za: a round the arch, t from the body (0) out over the lip (5) and back in under it (7) */
const flareR = through([[0, 0.645], [1, 0.635], [2, 0.61], [3, 0.585], [4, 0.565], [5, 0.549], [6, 0.543], [7, 0.546]]);
const flareX = through([[0, -0.004], [1, 0.02], [2, 0.075], [3, 0.118], [4, 0.134], [5, 0.13], [6, 0.1], [7, -0.02]]);
const FLARE: P2 = [0.08, PI - 0.08];
const flare = (za: number): Face => (a, t) => {
  const r = flareR(t), x = flareX(t), y = AY + r * Math.sin(a), z = za + r * Math.cos(a), d = Math.max(0, Math.min(a - FLARE[0], FLARE[1] - a));
  // (it tapers to its ends, and closes round them)
  const k = lerp(0.3, 1, smoothstep(d, 0, 0.7)) * Math.sqrt(1 - (1 - Math.min(d / 0.1, 1)) ** 2);
  return [side(y, z) + (x > 0 ? x * k : x), y, z];
};

// the canvas: walls that lean in from the body's rail (H0) to H1, rounded behind, and over them a roof stretched on hoops
const H0 = 1.362, H1 = 1.955, RC = 0.16;
const up = (y: number) => clamp((y - H0) / (H1 - H0), 0, 1);
const half = (y: number, z: number) => belt(z) - 0.0325 - 0.055 * up(y) ** 1.5;
/** its front edge runs up the windscreen's frame, its back leans forward */
const fore = (y: number) => 0.57 - 0.2447 * (y - 1.34);
const aft = (y: number) => -2.02 + 0.115 * up(y);
/** the wall at a height: k along the side (0..1), round the corner (..2) and to the middle of the back (3) */
const wall: Face = (k, y) => {
  const zc = aft(y) + RC, X = half(y, zc) - RC, a = ((k - 1) * PI) / 2;
  if (k < 1) { const z = lerp(fore(y), zc, k); return [half(y, z), y, z]; }
  return k < 2 ? [X + RC * Math.cos(a), y, zc - RC * Math.sin(a)] : [X * (3 - k), y, aft(y)];
};
/** the seam behind the doors, and the three panels with a window in each: 0..1 along, 0..1 up; the canvas gives a little */
const SEAM = -0.56;
const give = (a: number, b: number) => 0.007 * Math.sin(PI * a) * Math.sin(PI * b);
const panel = (z0: (y: number) => number, z1: (y: number) => number): Face => (a, b) => { const y = lerp(H0, H1, b), z = lerp(z0(y), z1(y), a); return [half(y, z) + give(a, b), y, z]; };
const doorPanel = panel(fore, () => SEAM), rearPanel = panel(() => SEAM, (y) => aft(y) + RC);
const backPanel: Face = (a, b) => { const y = lerp(H0, H1, b); return [(1 - 2 * a) * (half(y, aft(y) + RC) - RC), y, aft(y) - give(a, b)]; };
/** the roof: k as in `wall`, e from its edge (0) to the middle (1) */
const roof: Face = (k, e) => {
  const d = e * 0.806, r = Math.max(RC - d, 0.0005), zb = aft(H1), zc = zb + d + r, X = half(H1, zc) * (1 - e) - r, a = ((k - 1) * PI) / 2;
  const zf = lerp(fore(H1), 0.455, smoothstep(d, 0, 0.12));
  let x = X * (3 - k), z = zb + d;
  if (k < 1) { z = lerp(zf, zc, k); x = half(H1, z) * (1 - e); } else if (k < 2) { x = X + r * Math.cos(a); z = zc - r * Math.sin(a); }
  const w = 1 - (x / 0.806) ** 4, shoulder = 0.135 * Math.sqrt(1 - (1 - Math.min(d / 0.12, 1)) ** 2);
  const crown = 0.088 * w * smoothstep(z, zb, zb + 0.55) * smoothstep(-z, -0.455, 0.05), sag = 0.01 * w * (0.5 - 0.5 * Math.cos((2 * PI * (z - 0.42)) / 0.7));
  return [x, H1 + shoulder + crown - sag, z];
};

/** a bar across the jeep, thick in the middle and swept back to its rounded ends: s along it, k round it */
const beam = (xm: number, zc: number, sweep: number, y: number, h: number, d: number): Face => (k, s) => {
  const q = Math.abs(s), t = smoothstep(q, 0.5, 1), [[c, n]] = around(k, 5), end = Math.sqrt(Math.max(0, 1 - Math.max(0, (q - 0.95) / 0.05) ** 2));
  return [s * xm, y + 0.03 * t + n * (h - 0.03 * t) * end, zc - sweep * t + c * (d - 0.02 * t) * end];
};
const beamGeo = (f: Face, y: number, z: number) => sheet(f, ROUND, [-1, -0.997, -0.985, -0.965, -0.93, ...span(-0.85, 0.85, 14), 0.93, 0.965, 0.985, 0.997, 1], [0, y, z]);

/** canvas is woven: its threads run true on whichever way a piece faces */
function weave(geo: THREE.BufferGeometry) {
  const g = geo.index ? geo.toNonIndexed() : geo, p = g.attributes.position, n = g.attributes.normal, uv = new Float32Array(p.count * 2);
  for (let i = 0; i < p.count; i += 3) {
    const x = Math.abs(n.getX(i) + n.getX(i + 1) + n.getX(i + 2)), y = Math.abs(n.getY(i) + n.getY(i + 1) + n.getY(i + 2)), z = Math.abs(n.getZ(i) + n.getZ(i + 1) + n.getZ(i + 2));
    for (let k = i; k < i + 3; k++) uv.set((x > y && x > z ? [p.getZ(k), p.getY(k)] : z > y ? [p.getX(k), p.getY(k)] : [p.getX(k), p.getZ(k)]).map((v) => v * 0.42), k * 2);
  }
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  return g;
}

/** a closed outline from corners [x, y, radius] */
function outline<T extends THREE.Path>(shape: T, c: P3[]) {
  c.forEach(([x, y, r], i) => {
    const [ax, ay] = c[(i + c.length - 1) % c.length], [bx, by] = c[(i + 1) % c.length], la = Math.hypot(ax - x, ay - y), lb = Math.hypot(bx - x, by - y);
    const p: P2 = [x + ((ax - x) / la) * r, y + ((ay - y) / la) * r], q: P2 = [x + ((bx - x) / lb) * r, y + ((by - y) / lb) * r];
    if (i) shape.lineTo(...p); else shape.moveTo(...p);
    shape.quadraticCurveTo(x, y, ...q);
  });
  shape.closePath();
  return shape;
}

/** a path with no step longer than d */
const fine = (p: P2[], d: number): P2[] => p.flatMap((a, i): P2[] => { const b = p[i + 1]; if (!b) return [a]; const n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / d)); return span(0, 1, n).slice(0, -1).map((t): P2 => [lerp(a[0], b[0], t), lerp(a[1], b[1], t)]); });

/** what lies on the rack, in the colours it has after some summers up here; the five colours of prayer flags, in their order */
const CAN = 0x353a26, CAN_DARK = 0x23271a, BAG = 0x643420, TARP = 0x4b4c36, WEB = 0x1f1e1c, ROPE = 0x77715f, WOOD = 0x7a5c3a, BLADE = 0x3a3c3d;
/** where straps pull the canvas down, along its side */
const PULLED = [0.6, 0.75, 0.9];
export const pulled = () => ({ y: H0, z: PULLED.map((k) => wall(k, H0 + 0.05)[2]) });
const FLAGS = [0x3f5f8a, 0xd2ccbc, 0x96382e, 0x4f7a55, 0xb8923a];

// --- putting it together --------------------------------------------------------------------------------------
export function* exterior(P: Parts, m: Mats): Steps {
  const both = [-1, 1];
  const two = (mat: THREE.Material, g: THREE.BufferGeometry) => { P.add(mat, g); P.add(mat, flipX(g)); };
  const arch = (za: number) => span(A0, PI - A0, 24).map((a) => za - AR * Math.cos(a));
  const bolt = (mat: THREE.Material, p: P3, r = 0.009) => two(mat, new THREE.SphereGeometry(r, 5, 3).translate(...p));
  const MID: P3 = [0, 1, 0];
  /** where two panels meet: a dark slot between two rolled edges */
  const slot = (f: Face, path: P2[], w: number, twice = true, off = 0.0022) => { const [s, l] = seam(f, path, w, MID, off); if (twice) { two(m.gap, s); two(m.paint, l); } else { P.add(m.gap, s); P.add(m.paint, l); } };
  const load = (g: THREE.BufferGeometry, color: number, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) => { P.add(m.load, tint(g.index ? g.toNonIndexed() : g, color), x, y, z, rx, ry, rz); };

  yield;
  // --- the sheet metal: bonnet, wings and scuttle; the tub; the tail; dark inside the arches and underneath
  two(m.paint, sheet(front, [0, 0.15, 0.28, 0.36, 0.42, 0.48, 0.54, 0.7, 0.85, ...span(1, 2, 8), 2.4, 2.7, ...span(3, 4, 5), 4.15, 4.35, 4.6, 4.8, 5],
    [0.56, 0.6, 0.64, 0.67, ...arch(AXLES[0]), 1.85, 1.9, 1.935, ...span(0, 1, 5).map((t) => NOSE - 0.07 + 0.07 * Math.sin((t * PI) / 2))]));
  two(m.paint, sheet(tub, [0, ...span(1, 2, 5), ...[1.28, 1.22, 1.18, 1.17, 1.16, 1.15, 1.14].map((y) => 2 + (RAIL - y) / (RAIL - 1.1)), ...[1.1, 1, 0.92, 0.84, 0.76, 0.72, 0.7, 0.68, 0.63, BOT].map((y) => 3 + (1.1 - y) / (1.1 - BOT))],
    [...span(1, 0, 5).map((t) => TAIL + 0.09 - 0.09 * Math.sin((t * PI) / 2)), -1.88, -1.82, ...arch(AXLES[1]), -0.6, ...span(-0.5, 0.5, 5), 0.585]));
  P.add(m.paint, sheet(tail, span(-1, 1, 4), [BOT, 0.63, 0.7, 0.8, 0.98, 1.1, 1.22, RAIL, 1.35, 1.365, 1.378, DECK]));
  for (const za of AXLES) {
    const rim = (a: number): P2 => [za - AR * Math.cos(a), AY + AR * Math.sin(a)], as = span(A0, PI - A0, 24), IN = 0.44;
    two(m.trim, sheet((a, t) => { const [z, y] = rim(a); return [lerp(side(y, z), IN, t), y, z]; }, as, [0, 1], [0.7, 5, za]));
    two(m.trim, sheet((a, t) => { const [z, y] = rim(a); return [IN, lerp(y, BOT, t), z]; }, as, [0, 1], [0, 0.8, za]));
  }
  P.add(m.trim, box(0.88, 0.02, 4), 0, BOT + 0.01, 0);
  for (const [a, b] of [[-2.0, AXLES[1] - DZ], [AXLES[1] + DZ, AXLES[0] - DZ], [AXLES[0] + DZ, 1.98]]) P.add(m.trim, box(1.62, 0.02, b - a), 0, BOT + 0.01, (a + b) / 2);

  // the bonnet's shut line, its vents, hinges and rubber latches; the grating under the windscreen
  slot(lid, span(0.735, 1.99, 60).map((z): P2 => [edge(z) + 0.05, z]), 0.007, true, 0.003);
  slot(lid, span(-0.79, 0.79, 70).map((x): P2 => [x, 0.735]), 0.007, false, 0.003);
  P.add(m.trim, pad(lid, [0, 0.71], [0.52, 0.014], 0.003, 8));
  two(m.trim, pad(lid, [0.15, 1.24], [0.05, 0.15], 0.003));
  for (const sx of both) {
    for (const z of [1.15, 1.21, 1.27, 1.33]) P.add(m.steel, rb(0.084, 0.01, 0.026, 0.004), sx * 0.15, top(0.15, z) + 0.008, z, 0.5);
    P.add(m.steel, rb(0.05, 0.014, 0.15, 0.006), sx * 0.45, top(0.45, 0.76) + 0.006, 0.76);
    P.add(m.trim, rb(0.04, 0.1, 0.05, 0.014), sx * (edge(1.74) + 0.028), top(edge(1.74), 1.74) - 0.03, 1.74);
    P.add(m.steel, rb(0.07, 0.055, 0.06, 0.015), sx * 0.79, 1.35, 0.665);
  }

  yield;
  // --- the flares, bolted on, with the turn lamps in the front ones; mud flaps; steps between the wheels
  for (const za of AXLES) {
    const f = flare(za);
    two(m.trim, sheet(f, [0, 0.006, 0.03, 0.1].map((d) => FLARE[0] + d).concat(span(0.26, PI - 0.26, 20), [0.1, 0.03, 0.006, 0].map((d) => FLARE[1] - d)), [0, 1, 2, 2.6, 3.2, 3.8, 4.4, 5, 5.6, 6.2, 7], [0, AY, za]));
    for (const a of span(0.5, PI - 0.5, 7)) bolt(m.steel, f(a, 1.35), 0.01);
    if (za > 0) { two(m.gloss, pad(f, [0.5, 2.3], [0.092, 0.78], 0.004, 7, [0, AY, za])); two(m.amber, pad(f, [0.5, 2.3], [0.078, 0.62], 0.009, 7, [0, AY, za])); }
    for (const sx of both) {
      P.add(m.trim, rb(0.25, 0.36, 0.014, 0.006), sx * 0.8, 0.405, za - 0.63, 0.08);
      P.add(m.steel, rb(0.22, 0.02, 0.022, 0.006), sx * 0.8, 0.25, za - 0.643, 0.08);
    }
  }
  two(m.steel, pipe([[0.5, 0.52, 0.55], [0.8, 0.505, 0.55], [0.9, 0.5, 0.5], [0.925, 0.5, 0.4], [0.925, 0.5, -0.36], [0.9, 0.5, -0.46], [0.8, 0.505, -0.51], [0.5, 0.52, -0.51]], 0.04, 30, false, 8));
  for (const sx of both) {
    P.add(m.steel, rb(0.1, 0.014, 0.76, 0.006), sx * 0.915, 0.54, 0.02);
    for (const z of span(-0.32, 0.36, 8)) P.add(m.trim, box(0.084, 0.006, 0.03), sx * 0.915, 0.549, z);
  }

  yield;
  // --- the doors: shut lines, hinges, handles, mirrors; the fuel filler on the left, behind
  const cut = new THREE.Path().moveTo(0.5, 1.345).lineTo(0.5, 0.86).quadraticCurveTo(0.5, 0.745, 0.39, 0.745).lineTo(-0.34, 0.745).quadraticCurveTo(-0.52, 0.745, -0.52, 0.93).lineTo(-0.52, 1.345);
  slot(flank, fine(cut.getPoints(10).map((p): P2 => [p.x, p.y]), 0.025), 0.007);
  two(m.trim, pad(flank, [-0.36, 1.23], [0.085, 0.032], 0.002));
  for (const sx of both) {
    P.add(m.gloss, rb(0.016, 0.026, 0.13, 0.008), sx * (side(1.235, -0.36) + 0.017), 1.237, -0.36);
    P.add(m.gun, cyl(0.011, 0.011, 0.006, 14), sx * (side(1.175, -0.4) + 0.002), 1.175, -0.4, 0, 0, PI / 2);
    for (const y of [0.88, 1.24]) {
      P.add(m.paint, rb(0.022, 0.05, 0.17, 0.01), sx * (side(y, 0.47) + 0.008), y, 0.47);
      P.add(m.steel, cyl(0.014, 0.014, 0.075, 10), sx * (side(y, 0.53) + 0.016), y, 0.535);
      for (const z of [0.4, 0.45]) P.add(m.steel, cyl(0.009, 0.009, 0.01, 6), sx * (side(y, z) + 0.021), y, z, 0, 0, PI / 2);
    }
    // the mirror on its bent arm
    P.add(m.trim, pipe([[0.84, 1.33, 0.52], [0.9, 1.36, 0.52], [0.97, 1.4, 0.5], [1.03, 1.46, 0.49]].map(([x, y, z]): P3 => [sx * x, y, z]), 0.012, 12, false, 6));
    P.add(m.trim, rb(0.155, 0.2, 0.085, 0.036, 3), sx * 1.05, 1.51, 0.48, 0, sx * -0.08);
    P.add(m.chrome, rb(0.125, 0.166, 0.006, 0.003), sx * 1.047, 1.51, 0.436, 0, sx * -0.08);
  }
  P.add(m.steel, pad(flank, [-1.79, 1.05], [0.068, 0.068], 0.004, 2));
  P.add(m.trim, pad(flank, [-1.79, 1.05], [0.054, 0.054], 0.007, 2));
  P.add(m.steel, rb(0.02, 0.016, 0.07, 0.006), side(1.05, -1.79) + 0.014, 1.05, -1.79, 0.5);

  yield;
  // --- the face: a curved grille with rounded shoulders round the lamps
  const swept = (g: THREE.BufferGeometry) => {
    const p = g.attributes.position, n = g.attributes.normal, q = new THREE.Vector3();
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i);
      p.setZ(i, p.getZ(i) - 0.073 * x * x);
      q.set(n.getX(i) + 0.146 * x * n.getZ(i), n.getY(i), n.getZ(i)).normalize();
      n.setXYZ(i, q.x, q.y, q.z);
    }
    return g;
  };
  const face = new THREE.Shape();
  face.moveTo(-0.74, 0.6);
  for (const x of span(-0.6, 0.74, 9)) face.lineTo(x, 0.6);
  face.quadraticCurveTo(0.77, 0.6, 0.77, 0.63).lineTo(0.77, 1.03).absarc(0.61, 1.03, 0.16, 0, PI / 2, false).quadraticCurveTo(0, 1.21, -0.61, 1.19).absarc(-0.61, 1.03, 0.16, PI / 2, PI, false).lineTo(-0.77, 0.63).quadraticCurveTo(-0.77, 0.6, -0.74, 0.6);
  for (const sx of both) face.holes.push(new THREE.Path().absarc(sx * 0.6, 1.02, 0.15, 0, PI * 2, true));
  for (let k = 0; k < 6; k++) face.holes.push(outline(new THREE.Path(), [[-0.046, 0.735, 0.044], [0.046, 0.735, 0.044], [0.046, 1.166, 0.044], [-0.046, 1.166, 0.044]].map(([x, y, r]): P3 => [x + (k - 2.5) * 0.12, y, r])));
  P.add(m.paint, swept(new THREE.ExtrudeGeometry(face, { depth: 0.05, bevelEnabled: true, bevelThickness: 0.016, bevelSize: 0.016, bevelSegments: 3, curveSegments: 10 }).translate(0, 0, 2.016)));
  // (behind it the radiator, a hand deeper, in its shroud)
  P.add(m.gap, box(0.9, 0.5, 0.01), 0, 0.94, 1.925);
  P.add(m.fins, planar(new THREE.PlaneGeometry(0.8, 0.5), 16), 0, 0.95, 1.945);
  for (const y of [0.7, 1.19]) P.add(m.trim, box(0.86, 0.012, 0.1), 0, y, 1.975);
  for (const sx of both) P.add(m.trim, box(0.012, 0.5, 0.1), sx * 0.425, 0.945, 1.975);
  for (const sx of both) {
    // round headlamps: a painted collar, a black bezel, a thin bright ring; a deep bowl of small mirrors with the bulb in it
    // behind a clear glass
    const x = sx * 0.6, z = 2.056;
    P.add(m.paint, ring([[0.19, -0.014], [0.187, 0.006], [0.179, 0.018], [0.17, 0.022], [0.16, 0.021]], 48), x, 1.02, z);
    P.add(m.gloss, ring([[0.165, 0.01], [0.164, 0.036], [0.159, 0.044], [0.149, 0.045], [0.141, 0.037], [0.138, 0.018]], 48), x, 1.02, z);
    P.add(m.chrome, ring([[0.14, 0.026], [0.138, 0.035], [0.133, 0.036], [0.129, 0.026]], 48), x, 1.02, z);
    P.add(m.mirror, facetBowl(0.13, 0.082, 0.021), x, 1.02, z + 0.027);
    P.add(m.chrome, cyl(0.011, 0.017, 0.04, 14), x, 1.02, z - 0.034, PI / 2);
    P.add(m.lamp, new THREE.SphereGeometry(0.0155, 12, 8), x, 1.02, z - 0.006);
    P.add(m.lens, dome(0.131, 0.022), x, 1.02, z + 0.029);
  }

  /** a bow with a pin through it, to tow by: it hangs from a lug */
  const shackle = (x: number, y: number, z: number, s: number) => {
    P.add(m.red, pipe([[-0.021, 0.004, 0], [-0.03, -0.022, 0.004 * s], [-0.026, -0.052, 0.01 * s], [0, -0.066, 0.013 * s], [0.026, -0.052, 0.01 * s], [0.03, -0.022, 0.004 * s], [0.021, 0.004, 0]], 0.0085, 26, false, 8), x, y, z);
    P.add(m.gun, cyl(0.007, 0.007, 0.075, 10), x, y, z, 0, 0, PI / 2);
    for (const e of both) P.add(m.red, cyl(0.0135, 0.0135, 0.013, 12), x + e * 0.022, y, z, 0, 0, PI / 2);
    P.add(m.gun, cyl(0.012, 0.012, 0.01, 6), x + 0.038, y, z, 0, 0, PI / 2);
  };
  yield;
  // --- the front bumper: swept back at its ends, with the winch, a low hoop, tow rings, fog lamps and the plate
  P.add(m.steel, beamGeo(beam(0.98, 2.1, 0.1, 0.54, 0.105, 0.115), 0.54, 2.1));
  P.add(m.steel, rb(0.6, 0.014, 0.17, 0.006), 0, 0.648, 2.13);
  load(ring(span(-0.16, 0.16, 30).map((x, i): P2 => [(i % 2 ? 0.0505 : 0.045) + 0.002 * Math.sin(i * 1.7), x]).reverse(), 14).rotateY(PI / 2), ROPE, 0, 0.708, 2.16);
  for (const sx of both) {
    P.add(m.trim, rb(0.1, 0.125, 0.14, 0.035, 3), sx * 0.215, 0.712, 2.155);
    P.add(m.chrome, cyl(0.013, 0.013, 0.07, 8), sx * 0.085, 0.688, 2.236);
    P.add(m.steel, rb(0.03, 0.09, 0.07, 0.01), sx * 0.5, 0.53, 2.225);
    shackle(sx * 0.5, 0.512, 2.262, 1);
    P.add(m.gloss, ring([[0.071, -0.05], [0.069, 0.026], [0.064, 0.033], [0.057, 0.032], [0.054, 0.016]]), sx * 0.76, 0.555, 2.155);
    P.add(m.mirror, facetBowl(0.054, 0.018, 0.012, 16, 4), sx * 0.76, 0.555, 2.172);
    P.add(m.lamp, new THREE.SphereGeometry(0.0125, 10, 8), sx * 0.76, 0.555, 2.158);
    P.add(m.lens, dome(0.055, 0.008, 24), sx * 0.76, 0.555, 2.173);
    P.add(m.trim, rb(0.3, 0.012, 0.11, 0.005), sx * 0.76, 0.65, 2.045, 0, sx * 0.13);
  }
  P.add(m.steel, rb(0.25, 0.075, 0.024, 0.01), 0, 0.688, 2.222);
  P.add(m.gun, new THREE.TorusGeometry(0.022, 0.007, 7, 14, PI * 1.5), 0, 0.655, 2.252, 0, PI / 2);
  P.add(m.steel, pipe([[-0.37, 0.6, 2.15], [-0.37, 0.76, 2.185], [-0.365, 0.86, 2.2], [-0.33, 0.915, 2.205], [-0.27, 0.93, 2.205], [0.27, 0.93, 2.205], [0.33, 0.915, 2.205], [0.365, 0.86, 2.2], [0.37, 0.76, 2.185], [0.37, 0.6, 2.15]], 0.019, 34));
  P.add(m.trim, rb(0.54, 0.135, 0.012, 0.005), 0, 0.53, 2.215);
  P.add(m.plate, new THREE.PlaneGeometry(0.5, 0.11), 0, 0.53, 2.2225);
  P.add(m.gun, rb(0.8, 0.012, 0.56, 0.005), 0, 0.412, 1.85, -0.16);
  for (const sx of both) P.add(m.gun, rb(0.012, 0.13, 0.56, 0.005), sx * 0.4, 0.472, 1.85, -0.16);

  yield;
  // --- the snorkel, out of the right-hand wing and up beside the windscreen; the antenna on the left wing
  const breath: P3[] = [[-0.8, 1.15, 1.0], [-0.812, 1.26, 0.94], [-0.87, 1.42, 0.78], [-0.905, 1.62, 0.64], [-0.907, 1.85, 0.565], [-0.9, 2.08, 0.505]], way = curve(breath);
  P.add(m.trim, pipe(breath, 0.043, 28, false, 12));
  P.add(m.trim, rb(0.115, 0.05, 0.16, 0.022, 3), -0.795, 1.2, 1.0);
  for (const t of [0.42, 0.72]) { const a = way.getPointAt(t), b = way.getPointAt(t + 0.02); P.add(m.steel, straight([a.x, a.y, a.z], [b.x, b.y, b.z], 0.047, 14)); }
  P.add(m.trim, rb(0.12, 0.15, 0.17, 0.045, 4), -0.9, 2.13, 0.515);
  for (let k = 0; k < 4; k++) P.add(m.steel, rb(0.084, 0.012, 0.012, 0.004), -0.9, 2.085 + k * 0.03, 0.6);
  P.add(m.trim, cyl(0.006, 0.01, 1.0, 5), 0.84, 1.82, 0.7, -0.12);
  P.add(m.trim, cyl(0.012, 0.022, 0.09, 10), 0.84, 1.31, 0.762, -0.12);

  yield;
  // --- the windscreen: a frame with round corners, narrower at the top, in a rubber seal; wipers
  const lean = new THREE.Matrix4().makeRotationX(-0.24).setPosition(0, 1.34, 0.6);
  const ws = (mat: THREE.Material, g: THREE.BufferGeometry, x = 0, y = 0, z = 0, rz = 0) => P.addM(mat, g, lean.clone().multiply(new THREE.Matrix4().makeRotationZ(rz).setPosition(x, y, z)));
  const pane: P3[] = [[-0.762, 0.078, 0.05], [0.762, 0.078, 0.05], [0.722, 0.682, 0.085], [-0.722, 0.682, 0.085]];
  const frame = outline(new THREE.Shape(), [[-0.837, 0.008, 0.04], [0.837, 0.008, 0.04], [0.787, 0.75, 0.13], [-0.787, 0.75, 0.13]]);
  frame.holes.push(outline(new THREE.Path(), pane));
  ws(m.paint, new THREE.ExtrudeGeometry(frame, { depth: 0.048, bevelEnabled: true, bevelThickness: 0.015, bevelSize: 0.015, bevelSegments: 3, curveSegments: 10 }), 0, 0, -0.024);
  // (a cowl sweeps up from the bonnet to the foot of the glass, in front of the dashboard)
  const cowlZ = through([[0, 0.688], [1, 0.668], [2, 0.652], [3, 0.64], [4, 0.618], [5, 0.572]]), cowlY = through([[0, 1.318], [1, 1.362], [2, 1.41], [3, 1.455], [4, 1.477], [5, 1.483]]);
  P.add(m.paint, sheet((x, t) => { const y = cowlY(t); return [x, y, lerp(0.602 - 0.2447 * (y - 1.34), cowlZ(t), Math.sqrt(1 - clamp((Math.abs(x) - 0.785) / 0.04, 0, 1) ** 2))]; },
    [-0.825, -0.822, -0.812, -0.8, -0.785, ...span(-0.6, 0.6, 6), 0.785, 0.8, 0.812, 0.822, 0.825], span(0, 5, 10), [0, 1.36, 0.5]));
  const shape = outline(new THREE.Shape(), pane);
  ws(m.glass, new THREE.ExtrudeGeometry(shape, { depth: 0.01, bevelEnabled: false, curveSegments: 10 }), 0, 0, 0.002);
  ws(m.trim, pipe(shape.getPoints(6).slice(0, -1).map((p): P3 => [p.x * 0.985, lerp(0.38, p.y, 0.975), 0.014]), 0.009, 96, true, 6));
  // (inside it: the mirror, and a permit stuck in a corner)
  ws(m.trim, rb(0.22, 0.062, 0.03, 0.014, 3), 0, 0.6, -0.085);
  ws(m.trim, cyl(0.007, 0.007, 0.07, 8).rotateX(PI / 2 - 0.5), 0, 0.64, -0.045);
  P.addM(m.load, tint(new THREE.PlaneGeometry(0.085, 0.06).toNonIndexed(), 0xb9b7a6), lean.clone().multiply(new THREE.Matrix4().setPosition(0.62, 0.62, -0.004)));
  for (const x of [-0.42, 0.24]) {
    ws(m.trim, cyl(0.016, 0.02, 0.03, 10).rotateX(PI / 2), x, 0.128, 0.066);
    ws(m.trim, pipe([[x, 0.13, 0.08], [x + 0.1, 0.15, 0.065], [x + 0.22, 0.19, 0.04]], 0.006, 10, false, 5));
    ws(m.trim, box(0.44, 0.014, 0.014), x + 0.2, 0.195, 0.027, 0.1);
  }

  yield;
  // --- the canvas top: door, rear and back panels with clear windows sewn in, the corners, the roof
  const turn = [0, 1, 2, 3].flatMap((i) => span(0, 1, 14).slice(0, 14).map((t) => i + 0.5 - 0.5 * Math.cos(t * PI))).concat(4);
  const hung = (f: Face, c: P2, h: P2, mirror: boolean) => {
    const put = (mat: THREE.Material, g: THREE.BufferGeometry) => (mirror ? two(mat, g) : P.add(mat, g));
    const at = (k: number, t: number): P3 => { const [p, q] = around(k, 5.5); return f(lerp(c[0] + h[0] * p[0], 0.5 + 0.5 * q[0], t), lerp(c[1] + h[1] * p[1], 0.5 + 0.5 * q[1], t)); };
    put(m.canvas, weave(sheet(at, turn, [0, 0.12, 0.4, 0.7, 1], [0, 1.6, -0.75])));
    put(m.vinyl, sheet((k, t) => { const [p] = around(k, 5.5); return f(c[0] + h[0] * p[0] * t, c[1] + h[1] * p[1] * t); }, turn, [0, 0.4, 0.75, 1], [0, 1.6, -0.75]));
    // (a strip of webbing sewn round it)
    const on = raised((a, b) => f(a, b), 0.0035, [0, 1.6, -0.75]);
    put(m.binding, sheet((k, t) => { const [p] = around(k, 5.5), s = along([[0.955, -1], [0.958, 1], [1.075, 1], [1.08, -1]], t), q: P2 = [c[0] + h[0] * p[0] * (1 + (s[0] - 1) * 0.8), c[1] + h[1] * p[1] * s[0]]; return s[1] > 0 ? on(...q) : f(...q); }, turn, rows(3), [0, 1.6, -0.75]));
  };
  hung(doorPanel, [0.49, 0.56], [0.4, 0.33], true);
  hung(rearPanel, [0.5, 0.56], [0.41, 0.33], true);
  hung(backPanel, [0.5, 0.62], [0.36, 0.28], false);
  two(m.canvas, weave(sheet(wall, span(1, 2, 6), span(H0, H1, 6), [0, 1.6, -0.75])));
  two(m.canvas, weave(sheet(roof, [...span(0, 1, 28), ...span(1, 2, 5).slice(1), ...span(2, 3, 5).slice(1)], [...span(0, PI / 2, 6).map((a) => (0.12 * (1 - Math.cos(a))) / 0.806), 0.24, 0.36, 0.5, 0.66, 0.83, 1], [0, 1.6, -0.75])));
  // its hem on the body's rail, held by studs; the piping over the walls; the seals at the windscreen; the seam behind the doors; the lip on the windscreen
  const hem = [...span(0, 1, 12), ...span(1, 2, 5).slice(1), ...span(2, 3, 5).slice(1)];
  two(m.binding, pipe(hem.map((k) => wall(k, H0 + 0.006)), 0.011, 60, false, 6));
  two(m.binding, pipe(hem.map((k) => wall(k, H1)), 0.0055, 60, false, 5));
  two(m.trim, pipe(span(H0 - 0.02, H1, 5).map((y): P3 => [half(y, 0.55) - 0.011, y, fore(y) - 0.004]), 0.015, 10, false, 6));
  two(m.binding, line(doorPanel, span(0, 1, 10).map((b): P2 => [0.985, b]), 0.026, 0.003));
  two(m.trim, pipe(span(0, 1, 14).map((e) => roof(0, e)), 0.011, 30, false, 6));
  for (const k of [0.1, 0.22, 0.34, 0.6, 0.72, 0.84, 0.96, 1.5, 2.3, 2.7]) { const [x, , z] = wall(k, H0); bolt(m.gun, [x + (k < 2 ? 0.012 : 0), H0 + 0.004, z - (k > 1.2 ? 0.012 : 0)], 0.007); }
  // short straps with a buckle each that pull the canvas down to hooks on the body
  for (const k of PULLED) {
    const [x, , z] = wall(k, H0 + 0.05);
    two(m.binding, rb(0.005, 0.15, 0.026, 0.002).translate(x + 0.012, H0 - 0.004, z));
    two(m.gun, rb(0.009, 0.026, 0.036, 0.003).translate(x + 0.015, H0 - 0.03, z));
  }

  yield;
  // --- the tail: gate, lamps, the carrier's arms, the plate; bumper, tow ball, tow rings, exhaust
  const gate: Face = (x, y) => [x, y, TAIL];
  slot(gate, fine([[0.655, 1.34], [0.655, 0.78], [0.649, 0.75], [0.635, 0.73], [0.614, 0.716], [0.585, 0.71], [-0.585, 0.71], [-0.614, 0.716], [-0.635, 0.73], [-0.649, 0.75], [-0.655, 0.78], [-0.655, 1.34]], 0.05), 0.007, false);
  for (const sx of both) {
    P.add(m.trim, rb(0.15, 0.4, 0.1, 0.03, 3), sx * 0.752, 1.0, -2.032);
    P.add(m.tail, rb(0.114, 0.17, 0.03, 0.014, 2), sx * 0.752, 1.092, -2.08);
    P.add(m.amber, rb(0.114, 0.062, 0.03, 0.012), sx * 0.752, 0.967, -2.08);
    P.add(m.rev, rb(0.114, 0.075, 0.03, 0.012), sx * 0.752, 0.889, -2.08);
    P.add(m.lens, rb(0.128, 0.31, 0.012, 0.006), sx * 0.752, 1.013, -2.098);
    shackle(sx * 0.45, 0.478, -2.212, -1);
    P.add(m.steel, rb(0.03, 0.08, 0.06, 0.01), sx * 0.45, 0.495, -2.175);
    P.add(m.trim, rb(0.42, 0.012, 0.12, 0.005), sx * 0.6, 0.6, -2.07, 0, sx * 0.06);
  }
  for (const y of [0.99, 1.25]) {
    P.add(m.steel, rb(0.68, 0.045, 0.028, 0.01), -0.3, y, -2.058);
    P.add(m.steel, cyl(0.018, 0.018, 0.075, 10), -0.655, y, -2.058);
  }
  P.add(m.steel, rb(0.28, 0.34, 0.022, 0.01), 0, 1.12, -2.05);
  P.add(m.steel, cyl(0.075, 0.1, 0.09, 18), 0, 1.12, -2.095, PI / 2);
  P.add(m.trim, rb(0.05, 0.13, 0.035, 0.014), 0.57, 1.06, -2.05);
  P.add(m.trim, rb(0.54, 0.135, 0.016, 0.006), 0.42, 0.74, -2.044);
  P.add(m.plate, new THREE.PlaneGeometry(0.5, 0.11), 0.42, 0.74, -2.054, 0, PI);
  P.add(m.steel, beamGeo(beam(0.96, -2.08, -0.08, 0.5, 0.095, 0.105), 0.5, -2.08));
  P.add(m.steel, rb(0.085, 0.085, 0.16, 0.012), 0, 0.455, -2.22);
  P.add(m.chrome, new THREE.SphereGeometry(0.026, 12, 8), 0, 0.54, -2.265);
  P.add(m.steel, cyl(0.013, 0.016, 0.04, 8), 0, 0.51, -2.265);
  P.add(m.steel, pipe([[-0.5, 0.45, -1.5], [-0.54, 0.37, -1.75], [-0.56, 0.36, -1.98], [-0.565, 0.355, -2.14]], 0.03, 16));
  P.add(m.gun, ring([[0.037, -0.05], [0.037, 0.04], [0.034, 0.042], [0.031, 0.038], [0.03, -0.05]], 20), -0.566, 0.353, -2.17, 0, PI);
  P.add(m.gap, new THREE.CircleGeometry(0.031, 16), -0.566, 0.353, -2.17, 0, PI);

  yield;
  // --- underneath: the chassis rails, the fuel tank, the prop shafts' tunnel
  for (const sx of [-0.5, 0.5]) P.add(m.steel, box(0.1, 0.16, 3.7), sx, 0.5, 0.05);
  P.add(m.trim, rb(0.75, 0.22, 0.6, 0.04), 0.1, 0.45, -0.95);
  P.add(m.steel, cyl(0.035, 0.035, 0.9, 10), -0.05, 0.47, 0.75, PI / 2);
  P.add(m.steel, rb(0.34, 0.2, 0.7, 0.06), 0, 0.5, 0.1);

  yield;
  // --- the rack: a basket of tube on legs down to the body, and what it carries
  const loop = (x: number, z0: number, z1: number, y: number, r: number): P3[] => [0, 1, 2, 3].flatMap((i): P3[] => {
    const sx = i < 2 ? 1 : -1, sz = i === 0 || i === 3 ? 1 : -1, cx = sx * (x - r), cz = sz > 0 ? z1 - r : z0 + r;
    return span(0, PI / 2, 3).map((a): P3 => { const b = i % 2 ? PI / 2 - a : a; return [cx + sx * r * Math.sin(b), y, cz + sz * r * Math.cos(b)]; });
  });
  P.add(m.steel, pipe(loop(0.8, -1.9, 0.4, 2.22, 0.1), 0.02, 60, true));
  P.add(m.steel, pipe(loop(0.8, -1.9, 0.4, 2.34, 0.1), 0.013, 60, true, 5));
  for (const z of [0.25, -0.02, -0.3, -0.62, -0.95, -1.3, -1.58, -1.8]) P.add(m.steel, rb(1.58, 0.018, 0.06, 0.006), 0, 2.212, z);
  for (const z of [0.28, -0.1, -0.56, -0.98, -1.4, -1.78]) two(m.steel, straight([0.8, 2.22, z], [0.8, 2.34, z], 0.009, 6));
  for (const x of [-0.4, 0, 0.4]) for (const z of [0.4, -1.9]) P.add(m.steel, straight([x, 2.22, z], [x, 2.34, z], 0.009, 6));
  for (const z of [SEAM, -1.72]) {
    two(m.steel, pipe([[0.8, 2.22, z], [0.846, 2.18, z], [0.866, 2.07, z], [0.876, 1.9, z], [0.894, 1.6, z], [0.903, 1.37, z], [0.889, 1.26, z]], 0.017, 16, false, 6));
    for (const sx of both) P.add(m.steel, rb(0.02, 0.1, 0.075, 0.008), sx * (side(1.255, z) + 0.008), 1.255, z);
  }
  two(m.steel, pipe([[0.772, 2.22, 0.372], [0.75, 2.15, 0.4], [0.735, 2.07, 0.42]], 0.015, 8));
  // two cans of fuel, pressed steel with a cross in each side, tied down together
  for (const z of [-1.55, -1.27]) {
    load(rb(0.36, 0.46, 0.17, 0.045, 3), CAN, -0.48, 2.452, z);
    for (const s of both) for (const a of [-0.62, 0.62]) load(rb(0.028, 0.4, 0.01, 0.005), CAN, -0.48, 2.432, z + s * 0.085, 0, 0, a);
    load(rb(0.364, 0.008, 0.05, 0.003), CAN_DARK, -0.48, 2.452, z);
    for (const s of [-0.045, 0, 0.045]) load(pipe([[-0.6, 2.672, z + s], [-0.58, 2.712, z + s], [-0.46, 2.712, z + s], [-0.44, 2.672, z + s]], 0.008, 14, false, 6), CAN);
    load(cyl(0.03, 0.034, 0.04, 14), CAN_DARK, -0.35, 2.695, z, 0, 0, -0.3);
    load(rb(0.05, 0.012, 0.024, 0.004), CAN_DARK, -0.34, 2.722, z, 0, 0, -0.3);
  }
  for (const y of [2.34, 2.56]) load(rb(0.368, 0.026, 0.466, 0.012), WEB, -0.48, y, -1.41);
  // a soft bag, sunk a little into itself, with its zip along the top, two straps round it and handles
  const sack: [number, number, number, number, number][] = [[-0.345, 0.05, 0.03, 0.05, 2.4], [-0.335, 0.125, 0.09, 0.115, 2.8], [-0.29, 0.168, 0.13, 0.148, 3], [-0.18, 0.166, 0.128, 0.15, 3], [-0.08, 0.178, 0.143, 0.15, 3], [0.06, 0.18, 0.14, 0.15, 3], [0.18, 0.163, 0.122, 0.15, 3], [0.28, 0.17, 0.128, 0.148, 3], [0.33, 0.125, 0.088, 0.115, 2.8], [0.342, 0.05, 0.03, 0.05, 2.4]];
  load(loft(sack.map(([z, w, up, down, sq]) => [z, 0, 0, w, up, down, sq]), 28, 4).rotateY(PI / 2), BAG, 0.3, 2.378, -1.35);
  for (const x of [-0.18, 0.18]) load(band(x, 0.03, (a) => { const c = Math.cos(a), d = Math.sin(a), e = 2 / 3; return [(d > 0 ? 0.129 : 0.151) * Math.sign(d) * Math.abs(d) ** e, 0.168 * Math.sign(c) * Math.abs(c) ** e]; }, [x, 0, 0]), WEB, 0.3, 2.378, -1.35);
  load(rb(0.5, 0.006, 0.016, 0.003), WEB, 0.3, 2.518, -1.35);
  for (const s of both) load(pipe([[0.12, 2.5, -1.35 + s * 0.07], [0.17, 2.545, -1.35 + s * 0.05], [0.3, 2.553, -1.35 + s * 0.035], [0.43, 2.545, -1.35 + s * 0.05], [0.48, 2.5, -1.35 + s * 0.07]], 0.009, 18, false, 6), WEB);
  // the tent and its sheet, rolled and tied
  const ties = [-0.4, 0, 0.4];
  load(clothRoll(0.152, 1.3, ties), TARP, 0.05, 2.378, -0.3);
  for (const x of ties) load(cyl(0.1445, 0.1445, 0.028, 30), WEB, 0.05 + x, 2.378, -0.3, 0, 0, PI / 2);
  // prayer flags from the aerial back along the rack, blown about by the wind of the drive
  const p0: P3 = [0.84, 2.29, 0.64], p1: P3 = [0.812, 2.24, -1.85], hang = (t: number): P3 => { const k = t * 2; return [lerp(p0[0], p1[0], t), lerp(p0[1], p1[1], t) - 0.07 * Math.sin((k % 1) * PI), lerp(p0[2], p1[2], t)]; };
  load(pipe(span(0, 1, 24).map(hang), 0.003, 50, false, 4), 0xb9b19c);
  for (let k = 0; k < 15; k++) {
    const [x, y, z] = hang((k + 0.5) / 15), blow = 0.02 + 0.035 * Math.abs(Math.sin(k * 2.7)), lift = 0.03 + 0.03 * Math.sin(k * 1.9), shade = new THREE.Color(FLAGS[k % 5]);
    const flag = sheet((a, b) => [x + 0.004 + blow * b * b + 0.012 * b * Math.sin(a * 3 + k * 1.7 + b * 2), y - 0.004 * (1 - a * a) - b * (0.128 - 0.02 * lift * b), z + a * (0.056 - 0.006 * b * (1 + Math.sin(k * 3.1))) - lift * b], span(-1, 1, 8), span(0, 1, 7), [0, y, z]).toNonIndexed(), q = flag.attributes.position, c = new Float32Array(q.count * 3);
    // (printed: darker in the middle, in lines)
    for (let i = 0; i < q.count; i++) { const v = clamp((y - q.getY(i)) / 0.128, 0, 1), u = Math.abs((q.getZ(i) - z + lift * v) / 0.056), ink = u < 0.7 && v > 0.15 && v < 0.85 ? 0.72 + 0.16 * Math.sin(i * 2.3) : 1; c.set([shade.r * ink, shade.g * ink, shade.b * ink], i * 3); }
    flag.setAttribute('color', new THREE.BufferAttribute(c, 3));
    P.add(m.load, flag);
  }
  // a shovel, strapped along the right-hand rail
  load(straight([-0.845, 2.285, -0.1], [-0.845, 2.285, -1.1], 0.015), WOOD);
  load(new THREE.TorusGeometry(0.042, 0.011, 6, 14), BLADE, -0.845, 2.285, -0.055, PI / 2, 0, PI / 2);
  for (const from of [-0.7, -1]) load(sheet((x, t) => [-0.845 - 0.018 * (1 - x * x), 2.285 + x * 0.095 * (1 - 0.75 * t ** 4), lerp(-1.1, -1.4, t)], span(-1, 1, 6), span(0, 1, 6), [from, 2.285, -1.25]), BLADE);
  for (const z of [-0.35, -0.95]) P.add(m.trim, rb(0.075, 0.05, 0.03, 0.012), -0.825, 2.28, z);
}
