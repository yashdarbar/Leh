// The lower hills, worn round. What water and crags make of the land (erode.ts) bends all at once along its crests: right for a
// mountain, but on a hill you can drive up it is an edge that a car hangs on. So at the very end the lower ones lose the worst
// of their edges, and most of all their tops: there is room to drive over, or to stop and look about. Hollows stay as they are,
// and so do the big mountains, from foot to top.

import { clamp, lerp, smoothstep } from './noise';

/** hills up to so high are rounded in full, and from so high on not at all (m): their edges, and their tops */
const EDGE = [90, 150], TOP = [110, 170];
/** how much of what stands out of the ground round it goes, on an edge */
const WORN = 0.7;
/** the gullies that are cut later (carving.ts) keep away from a rounded top: none so near to it, and all of them from so far on (in cells) */
const CLEAR = [1.5, 5];
/** how high a hill is is asked for in squares of so many cells: the highest within NEAR of them, over the lowest within FAR */
const B = 4, NEAR = 5, FAR = 9;

/** the highest (or lowest) of all within r squares, in place */
function most(a: Float32Array, w: number, d: number, r: number, of: (a: number, b: number) => number) {
  const t = new Float32Array(Math.max(w, d)), run = (n: number, at: (q: number) => number) => {
    for (let q = 0; q < n; q++) { let m = a[at(q)]; for (let p = Math.max(0, q - r); p <= Math.min(n - 1, q + r); p++) m = of(m, a[at(p)]); t[q] = m; }
    for (let q = 0; q < n; q++) a[at(q)] = t[q];
  };
  for (let j = 0; j < d; j++) run(w, (i) => j * w + i);
  for (let i = 0; i < w; i++) run(d, (j) => j * w + i);
}
/** the mean of each and its eight neighbours */
function mean(a: Float32Array, nx: number, nz: number) {
  const b = a.slice();
  for (let j = 1; j < nz - 1; j++) for (let k = j * nx + 1; k < (j + 1) * nx - 1; k++)
    b[k] = (a[k - nx - 1] + a[k - nx] + a[k - nx + 1] + a[k - 1] + a[k] + a[k + 1] + a[k + nx - 1] + a[k + nx] + a[k + nx + 1]) / 9;
  return b;
}

/** Takes the edges off the lower hills in a grid of heights. free: how much of it may change at a point (0: none, 1: all). Says how
 *  near each point is to a top that was rounded (1: on it, 0: far off). */
export function roundHills(h: Float32Array, nx: number, nz: number, free: (k: number) => number): Float32Array {
  const w = Math.ceil(nx / B), d = Math.ceil(nz / B), hi = new Float32Array(w * d).fill(-1e9), lo = new Float32Array(w * d).fill(1e9);
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) { const q = ((j / B) | 0) * w + ((i / B) | 0), y = h[j * nx + i]; if (y > hi[q]) hi[q] = y; if (y < lo[q]) lo[q] = y; }
  most(hi, w, d, NEAR, Math.max); most(lo, w, d, FAR, Math.min);
  const high = mean(hi, w, d), foot = mean(lo, w, d), was = h.slice(), round = mean(was, nx, nz);
  // the tops: where the ground falls away to all sides, or is the highest for 16 m round; and the points next to them, or one of
  // those would be the next sharp tip
  const tip = new Float32Array(nx * nz), near = new Float32Array(nx * nz), R = Math.ceil(CLEAR[1]);
  for (let j = 3; j < nz - 3; j++) for (let i = 3; i < nx - 3; i++) {
    const k = j * nx + i, r = round[k];
    if (was[k] <= r) continue;
    let t = smoothstep(-1, 0.5, Math.min(r - round[k - 2], r - round[k + 2], r - round[k - 2 * nx], r - round[k + 2 * nx])), best = t < 1;
    for (let b = -2; b <= 2 && best; b++) for (let a = -2; a <= 2; a++) if (was[k + b * nx + a] > was[k]) { best = false; break; }
    if (best) t = 1;
    if (t > 0) for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) { const q = k + b * nx + a; if (t > tip[q]) tip[q] = t; }
  }
  for (let j = 2; j < nz - 2; j++) for (let i = 2; i < nx - 2; i++) {
    const k = j * nx + i, over = was[k] - round[k];
    if (over <= 0) continue;
    const fx = clamp((i + 0.5) / B - 0.5, 0, w - 1.001), fz = clamp((j + 0.5) / B - 0.5, 0, d - 1.001), a = fx | 0, b = fz | 0, u = fx - a, v = fz - b, q = b * w + a;
    const at = (g: Float32Array) => lerp(lerp(g[q], g[q + 1], u), lerp(g[q + w], g[q + w + 1], u), v), y = was[k], base = at(foot);
    if (y - base >= TOP[1]) continue;
    // (a top is as high as it is itself, whatever stands behind it; an edge belongs to the highest hill near by)
    const low = 1 - smoothstep(TOP[0], TOP[1], y - base), f = free(k), top = tip[k] * low * f;
    if (top > 0.1) for (let p = Math.max(0, j - R); p <= Math.min(nz - 1, j + R); p++) for (let o = Math.max(0, i - R); o <= Math.min(nx - 1, i + R); o++) {
      const t = top * (1 - smoothstep(CLEAR[0], CLEAR[1], Math.hypot(o - i, p - j))), n = p * nx + o;
      if (t > near[n]) near[n] = t;
    }
    const s = lerp(WORN * (1 - smoothstep(EDGE[0], EDGE[1], at(high) - base)), low, tip[k]);
    // (in steps of 1.5 cm: nobody sees them, and the file of the land stays small, landfile.ts)
    if (s > 0.01) h[k] = y - Math.round(over * s * f * 64) / 64;
  }
  return near;
}
