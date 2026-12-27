// The rider's helmet, of the kind made for long rides on bad roads: a shell with a chin bar that stands out in front, a real
// opening for the eyes with a rubber edge and the visor set back into it, a peak that is screwed on at the sides, air
// intakes on the brow and in the chin bar, an outlet at the back, and a lining that closes round the neck.
//
// All of it goes by one surface: how far round (h, rad: 0 ahead, + to the left) and how far down (f, in rows of OUTLINE)
// a point is. The opening is cut out of that, and whatever sits on the shell follows it. The middle of the head is 0.
import * as THREE from 'three';
import { V } from './parts';
import { skin, tint, tube } from './shapes';

const { smoothstep, degToRad: rad } = THREE.MathUtils;
const { sin, cos, abs, min, max, sqrt, PI } = Math;

const WHITE = 0xe4e1d8, DARK = 0x22262b, BLACK = 0x0b0c0d, GREY = 0x454b51, RUBBER = 0x151617, LINING = 0x1a1b1d;

/** from the crown down to the neck (m): how high, half as wide, how far to the front and to the back; and how much further
 *  out the chin bar is */
const OUTLINE = [
  [0.158, 0, 0, 0, 0], [0.1545, 0.03, 0.034, 0.036, 0], [0.146, 0.055, 0.062, 0.066, 0], [0.13, 0.079, 0.089, 0.095, 0], [0.108, 0.099, 0.109, 0.119, 0],
  [0.082, 0.1125, 0.1235, 0.136, 0], [0.05, 0.121, 0.133, 0.1475, 0.001], [0.015, 0.124, 0.138, 0.152, 0.006], [-0.02, 0.1235, 0.138, 0.15, 0.018],
  [-0.045, 0.12, 0.135, 0.145, 0.036], [-0.063, 0.1155, 0.13, 0.139, 0.05], [-0.079, 0.11, 0.124, 0.132, 0.055], [-0.092, 0.104, 0.117, 0.125, 0.052], [-0.1, 0.098, 0.11, 0.118, 0.046],
];
const END = OUTLINE.length - 1;

const row = [0, 0, 0, 0, 0];
/** the outline between its rows (over the crown it goes on down the other side) */
function level(f: number) {
  const i = max(0, min(END - 1, Math.floor(f))), t = f - i, b = OUTLINE[i], c = OUTLINE[i + 1], d = OUTLINE[i + 2];
  for (let k = 0; k < 5; k++) {
    const p1 = b[k], p2 = c[k], p0 = i ? OUTLINE[i - 1][k] : k ? -p2 : p2, p3 = d ? d[k] : 2 * p2 - p1;
    row[k] = p1 + 0.5 * t * (p2 - p0 + t * (2 * p0 - 5 * p1 + 4 * p2 - p3 + t * (3 * (p1 - p2) + p3 - p0)));
  }
  return row;
}

/** a point of the surface. chin: with the chin bar (the visor lies behind it) */
function at(h: number, f: number, o: THREE.Vector3, chin = 1) {
  const [y, x, front, back, bar] = level(f), c = cos(h);
  return o.set(x * sin(h), y, c > 0 ? (front + chin * bar * smoothstep(c, 0.45, 1)) * c : back * c);
}
const _a = V(0, 0, 0), _b = V(0, 0, 0), _n = V(0, 0, 0);
/** which way it faces there */
function facing(h: number, f: number, chin = 1) {
  if (f < 0.05) return _n.set(0, 1, 0);
  const e = 0.02, g = min(f, END - e);
  at(h, g + e, _a, chin).sub(at(h, g - e, _b, chin));
  _n.copy(_a);
  at(h + e, g, _a, chin).sub(at(h - e, g, _b, chin));
  return _n.cross(_a).normalize();
}

/** where on the surface the point is that is x to the left, and `turn` degrees round the head from ahead (90: up, 180: back) */
function over(x: number, turn: number): [number, number] {
  const back = turn > 90, want = rad(back ? 180 - turn : turn);
  let lo = 0, hi = 12;
  for (let k = 0; k < 30; k++) { const f = (lo + hi) / 2; if (level(f)[1] < abs(x) || Math.atan2(row[0] - 0.01, (back ? row[3] : row[2]) * sqrt(max(0, 1 - (x / row[1]) ** 2))) > want) lo = f; else hi = f; }
  const s = max(-1, min(1, x / (level(hi)[1] || 1)));
  return [Math.atan2(s, (back ? -1 : 1) * sqrt(1 - s * s)), hi];
}

type Where = (u: number, v: number) => [h: number, f: number, off?: number];
/** a sheet that lies on the surface, or a little off it: u to the left, v down, as one looks at it from outside. flat:
 *  shaded like the surface itself */
function sheet(color: number, nu: number, nv: number, where: Where, flat = true, chin = 1, closed = false) {
  const nor: number[] = [];
  const g = skin(nu, nv, closed, (u, v, o) => {
    const [h, f, off = 0] = where(u, v), n = facing(h, f, chin);
    nor.push(n.x, n.y, n.z);
    const { x, y, z } = n;
    at(h, f, o, chin);
    o.x += x * off; o.y += y * off; o.z += z * off;
  });
  if (flat) g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  return tint(g, color);
}

// --- the opening for the eyes: a wide oval with nearly straight edges
const WIDE = rad(75), MIDDLE = 7.05, TALL = 1.55, SQUARE = 2.7;
const gap = (h: number, wide = WIDE) => TALL * max(0, 1 - (abs(h) / wide) ** SQUARE) ** (1 / SQUARE);
/** across it, closer together towards its corners */
const across = (u: number, wide = WIDE) => wide * sin((0.5 - u) * PI);

function shell() {
  const front = 24, n = front + 26;
  const round = (u: number) => { const i = u * n; return i <= front ? across(i / front) : -WIDE - ((i - front) / (n - front)) * 2 * (PI - WIDE); };
  return [
    sheet(WHITE, n, 14, (u, v) => { const h = round(u); return [h, v * (MIDDLE - (abs(h) < WIDE ? gap(h) : 0))]; }, true, 1, true),
    sheet(WHITE, n, 11, (u, v) => { const h = round(u), top = MIDDLE + (abs(h) < WIDE ? gap(h) : 0); return [h, top + v * (END - top)]; }, true, 1, true),
  ];
}

/** the rubber round the opening, and the shell's thickness in to the visor */
function rim() {
  const n = 26, edge = (k: number): [number, number] => { const u = ((k / n) % 2 + 2) % 2, h = across(u > 1 ? 2 - u : u); return [h, MIDDLE + (u > 1 ? gap(h) : -gap(h))]; };
  // (out over the shell's edge, and in; then down to the visor)
  const cut: [out: number, off: number, chin: number][] = [[0.0035, 0.0002, 1], [0.002, 0.0026, 1], [-0.001, 0.0024, 1], [-0.0025, -0.001, 1], [-0.004, -0.0065, 0]];
  const p = V(0, 0, 0);
  const g = skin(2 * n, cut.length - 1, true, (u, v, o) => {
    const k = u * 2 * n, [out, off, chin] = cut[Math.round(v * (cut.length - 1))], [h, f] = edge(k), [h0, f0] = edge(k - 0.05), [h1, f1] = edge(k + 0.05);
    // (away from the middle, square to the edge; a row is about 33 mm)
    const a = (h1 - h0) * 0.125, b = (f1 - f0) * 0.033, l = Math.hypot(a, b) || 1;
    const hh = h - ((b / l) * out) / 0.125, ff = f + ((a / l) * out) / 0.033;
    at(hh, ff, p, chin);
    o.copy(facing(hh, ff, chin)).multiplyScalar(off).add(p);
  });
  return tint(g, RUBBER);
}

/** the visor, 5 mm back in the opening */
export function visor() {
  const wide = WIDE * 1.035;
  return sheet(0xffffff, 26, 10, (u, v) => { const h = across(u, wide); return [h, MIDDLE + 1.05 * gap(h, wide) * (2 * v - 1), -0.005]; }, true, 0);
}

/** a table of 7 along the peak, from its middle to where it is screwed on */
const along = (list: number[][], t: number, k: number) => {
  const x = min(1, abs(t)) * 6, i = min(5, Math.floor(x)), q = x - i, p1 = list[i][k], p2 = list[i + 1][k], p0 = i ? list[i - 1][k] : k ? list[1][k] : -list[1][k], p3 = i < 5 ? list[i + 2][k] : 2 * p2 - p1;
  return p1 + 0.5 * q * (p2 - p0 + q * (2 * p0 - 5 * p1 + 4 * p2 - p3 + q * (3 * (p1 - p2) + p3 - p0)));
};
/** its back edge, along the shell (degrees round, rows down), and its front one (m) */
const BACK = [[0, 3.75], [15, 3.78], [30, 3.9], [46, 4.2], [61, 4.75], [76, 5.6], [91, 6.5]];
const FRONT = [[0, 0.123, 0.213], [0.034, 0.1215, 0.2095], [0.066, 0.116, 0.197], [0.093, 0.104, 0.171], [0.112, 0.087, 0.135], [0.1235, 0.064, 0.089], [0.1295, 0.037, 0.036]];

function peak(bright: number) {
  const from = V(0, 0, 0), to = V(0, 0, 0), side = V(0, 0, 0), n = V(0, 0, 0);
  const edges = (t: number) => {
    const s = t < 0 ? -1 : 1, h = rad(along(BACK, t, 0)) * s, f = along(BACK, t, 1);
    from.copy(facing(h, f)).multiplyScalar(0.0045 + 0.004 * (1 - t * t)).add(at(h, f, _a));
    to.set(along(FRONT, t, 0) * s, along(FRONT, t, 1), along(FRONT, t, 2));
  };
  /** t: -1 .. 1 to the left, v: 0 at the shell .. 1 at the front edge; deep: under its top side */
  const point = (t: number, v: number, deep: number, o: THREE.Vector3) => {
    edges(t + 0.01); side.lerpVectors(from, to, 0.5);
    edges(t - 0.01); side.sub(_b.lerpVectors(from, to, 0.5));
    edges(t);
    n.subVectors(to, from).cross(side).normalize();
    // (bowed, with a fold down each half of it that keeps it stiff)
    const rise = sin(PI * v) * (0.007 * (1 - t * t) + 0.004 * Math.exp(-(((abs(t) - 0.29) / 0.075) ** 2)));
    return o.lerpVectors(from, to, v).addScaledVector(n, rise - deep);
  };
  const THICK = 0.0035, list: THREE.BufferGeometry[] = [];
  const part = (color: number, a: number, b: number, nu: number) => {
    const nor: number[] = [], dt = V(0, 0, 0), dv = V(0, 0, 0), q = V(0, 0, 0), e = 0.01;
    const g = skin(nu, 8, false, (u, v, o) => {
      const t = a + (b - a) * u;
      point(t + e, v, 0, dt).sub(point(t - e, v, 0, q)); point(t, v + e, 0, dv).sub(point(t, v - e, 0, q));
      dv.cross(dt).normalize().toArray(nor, nor.length);
      point(t, v, 0, o);
    });
    g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
    list.push(tint(g, color));
  };
  // (the band that goes over the helmet goes on over the peak)
  part(WHITE, 1, 0.2, 14); part(bright, 0.2, 0.11, 2); part(DARK, 0.11, -0.11, 4); part(bright, -0.11, -0.2, 2); part(WHITE, -0.2, -1, 14);
  list.push(tint(skin(32, 5, false, (u, v, o) => { point(2 * u - 1, v, THICK, o); }), DARK));
  for (const v of [0, 1]) list.push(tint(skin(40, 1, false, (u, k, o) => { point(v ? 1 - 2 * u : 2 * u - 1, v, k * THICK, o); }), v ? GREY : DARK));
  // the screws it hangs on, one on each side
  for (const s of [1, -1]) for (const [r0, r1, high, x, color] of [[0.0165, 0.02, 0.009, 0.129, DARK], [0.0075, 0.0085, 0.004, 0.1345, GREY]]) list.push(tint(new THREE.CylinderGeometry(r0, r1, high, 20).rotateZ((-s * PI) / 2).translate(s * x, 0.033, 0.016), color));
  return list;
}

/** an air scoop on the shell: it rises to its mouth, which is dark. x: its middle; from .. to: degrees round the head, the mouth is at `to` */
function scoop(x: number, half: number, from: number, to: number, high: number) {
  const s = to > from ? 1 : -1, top = (p: number, q: number): [number, number, number] => [...over(x + half * p * (0.72 + 0.28 * q), from + (to - from) * q), 0.0012 + high * smoothstep(q, 0, 0.8) * max(0, 1 - abs(p) ** 5) ** 0.5];
  return [
    sheet(DARK, 10, 7, (u, v) => top((2 * u - 1) * s, v), false),
    // (the mouth: a dark face, from its edge down to the shell)
    sheet(BLACK, 10, 1, (u, v) => { const [h, f, off] = top((2 * u - 1) * s, 1); return [h, f, off * (1 - v)]; }, false),
  ];
}

/** a raised piece with a sloping edge: from the middle (h in degrees, f) this far to each side, narrower at its foot */
function pad(color: number, h: number, f: number, dh: number, df: number, high: number, off = 0, foot = 1, lean = 0, nu = 10, nv = 6) {
  // (its slope is in the first and the last step)
  const soft = (k: number, n: number) => { const i = Math.round(k * n); return i === 0 || i === n ? [i ? 1 : -1, 0] : [((i - 1) / (n - 2)) * 1.72 - 0.86, 1]; };
  return sheet(color, nu, nv, (u, v) => { const [a, ka] = soft(u, nu), [b, kb] = soft(v, nv); return [rad(h - a * dh * (1 + ((foot - 1) * (b + 1)) / 2) + lean * b), f + df * b, off + high * ka * kb]; }, false);
}

/** the helmet without its visor. `bright`: the colour of its stripes, the same as on the jacket */
export function helmet(bright: number) {
  const list = [...shell(), rim(), ...peak(bright)];
  // --- the band over the crown, from the opening (on under the peak) down the back
  const strip = (color: number, x0: number, x1: number, nu: number) => list.push(sheet(color, nu, 30, (u, v) => [...over(x0 + (x1 - x0) * u, 26 + v * 176), 0.0005]));
  strip(DARK, -0.022, 0.022, 4); strip(bright, 0.022, 0.043, 2); strip(bright, -0.043, -0.022, 2);
  // --- on each side a wedge that runs out to the back
  for (const s of [1, -1]) for (const [color, down, thick] of [[bright, 0, 0.72], [DARK, 1.12, 0.2]]) list.push(sheet(color, 14, 4, (u, v) => { const k = s > 0 ? 1 - u : u; return [rad(100 + 62 * k) * s, 8.9 + down - 3.4 * k + thick * (1 - k) * (2 * v - 1), 0.0005]; }));
  // --- air: in over the brow, out at the back
  list.push(...scoop(0, 0.019, 88, 62, 0.009), ...scoop(0.068, 0.011, 84, 62, 0.007), ...scoop(-0.068, 0.011, 84, 62, 0.007), ...scoop(0, 0.05, 126, 152, 0.011));
  // --- and in through the chin bar, behind two bars, with a slot on each side
  list.push(pad(DARK, 0, 10.55, 21, 1.5, 0.003, 0, 0.72, 0, 12, 10), pad(BLACK, 0, 10.55, 15, 0.92, 0.0004, 0.0036, 0.74, 0, 12, 8));
  for (const f of [10.25, 10.85]) list.push(pad(GREY, 0, f, 14.4 - (f - 10.25) * 2.4, 0.14, 0.0028, 0.0034, 1, 0, 12, 4));
  for (const s of [1, -1]) list.push(pad(DARK, 41 * s, 10.3, 8.5, 0.72, 0.0022, 0, 1, -5 * s, 8), pad(BLACK, 41 * s, 10.3, 6, 0.36, 0.0003, 0.0028, 1, -2.6 * s, 8));
  // --- the little tab to push the visor up with
  list.push(sheet(DARK, 6, 3, (u, v) => { const a = 1 - 2 * u; return [rad(7 * a), 8.2 + 0.3 * v, -0.0045 + 0.004 * sin(PI * v * 0.6) * (1 - a ** 4)]; }, false, 0));
  // --- its lower edge, and the lining in to the neck
  const ring = Array.from({ length: 36 }, (_, i) => at((i / 36) * 2 * PI, END, _a).toArray() as [number, number, number]);
  list.push(tint(tube(ring, 0.004, 6, 1, true), RUBBER));
  const roll: [k: number, y: number][] = [[0, -0.1], [0.12, -0.105], [0.45, -0.107], [0.8, -0.101], [1, -0.086], [1.05, -0.055], [0, -0.05]];
  list.push(tint(skin(28, roll.length - 1, true, (u, v, o) => {
    const i = Math.round(v * (roll.length - 1)), [k, y] = roll[i], h = -u * 2 * PI;
    if (i === roll.length - 1) return void o.set(0, y, -0.012);
    at(h, END, _a);
    o.set(_a.x + (0.076 * sin(h) - _a.x) * k, y, _a.z + (0.076 * cos(h) - 0.012 - _a.z) * k);
  }), LINING));
  return list;
}
