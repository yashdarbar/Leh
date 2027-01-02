import { clamp, lerp, smoothstep } from './noise';

// The gullies and ribs in the mountains' sides, as real ground and not only as light and shade. The land is made on a grid of
// 8 m (terrain.ts), and the relief map (relief.ts) paints what is finer than that onto it. From the valley nobody can tell, but
// on the mountain itself it was a row of flat triangles with gullies painted on them. So the same carving is worked out here
// once more, as heights, on a grid of 4 m: how far the real ground lies above or below the flat triangles of the coarse one.
// closeup.ts draws it near the camera, and the wheels and feet are on it (Terrain.heightAt).
//
// Worked out when the site is built, and sent with the land (landfile.ts): a byte a point.

/** how wide the widest gullies are (m), how deep, and how much of that depth the ground really has (the rest is only light) */
export const WAVE = 66, DEEP = 6.5;
const REAL = 0.62;
/** what one step of a byte stands for (m) */
export const GRAIN = 0.06;
/** how sharp the backs between the gullies are: 0 as round as their beds .. 1 a knife's edge */
export const SHARP = 0.6;

/** cubic B-spline of a grid at (fx, fz) in cells */
export function splineAt(a: Float32Array, nx: number, nz: number, fx: number, fz: number) {
  const i = Math.floor(fx), j = Math.floor(fz), u = fx - i, v = fz - j, s = 1 - u, t = 1 - v;
  const w0 = s * s * s, w3 = u * u * u, w1 = 3 * w3 - 6 * u * u + 4, w2 = 6 - w0 - w1 - w3;
  const row = (q: number) => {
    const o = clamp(q, 0, nz - 1) * nx, at = (p: number) => a[o + (p < 0 ? 0 : p >= nx ? nx - 1 : p)];
    return w0 * at(i - 1) + w1 * at(i) + w2 * at(i + 1) + w3 * at(i + 2);
  };
  const z3 = v * v * v, z0 = t * t * t, z1 = 3 * z3 - 6 * v * v + 4, z2 = 6 - z0 - z1 - z3;
  return (z0 * row(j - 1) + z1 * row(j) + z2 * row(j + 1) + z3 * row(j + 2)) / 36;
}

// --- the same as in relief.ts (CARVE), number for number as near as a processor and a graphics card agree
const f = Math.fround, fract = (v: number) => v - Math.floor(v);
let hx = 0, hy = 0;
function h2(x: number, y: number) {
  let a = f(fract(f(x * f(0.1031)))), b = f(fract(f(y * f(0.103)))), c = f(fract(f(x * f(0.0973))));
  const d = f(f(f(a * f(b + f(33.33))) + f(b * f(c + f(33.33)))) + f(c * f(a + f(33.33))));
  a = f(a + d); b = f(b + d); c = f(c + d);
  hx = fract(f(f(a + b) * c)); hy = fract(f(f(a + c) * b));
}
export function vn(x: number, y: number) {
  const i = Math.floor(x), j = Math.floor(y);
  let u = x - i, v = y - j;
  u = u * u * (3 - 2 * u); v = v * v * (3 - 2 * v);
  h2(i, j); const a = hx; h2(i + 1, j); const b = hx; h2(i, j + 1); const c = hx; h2(i + 1, j + 1);
  return (a + (b - a) * u) * (1 - v) + (c + (hx - c) * u) * v;
}
const out = [0, 0, 0];
/** stripes across (dx, dy): how high, and its slope */
function stripes(x: number, y: number, dx: number, dy: number) {
  const ix = Math.floor(x), iy = Math.floor(y), fx = x - ix, fy = y - iy;
  let c = 0, s = 0, wt = 0;
  for (let i = -2; i <= 1; i++) for (let j = -2; j <= 1; j++) {
    h2(ix - i, iy - j);
    const px = fx + i - hx * 0.5, py = fy + j - hy * 0.5, w = Math.exp(-2 * (px * px + py * py)), m = (px * dx + py * dy) * 6.2832;
    c += Math.cos(m) * w; s += Math.sin(m) * w; wt += w;
  }
  c /= wt; s /= wt;
  const l = Math.hypot(c, s), k = 1 / Math.max(l, 0.45), n = c * k;
  out[0] = lerp(n, 1 - 2 * Math.sqrt(Math.max(0, (1 - n) * 0.5)) + 0.27, SHARP);
  out[1] = -s * 6.2832 * dx; out[2] = -s * 6.2832 * dy;
}

export interface Broad { nx: number; nz: number; x0: number; z0: number; cell: number; heights: Float32Array }

/**
 * How far the real ground is off the coarse grid's flat triangles, in GRAINs, for every point of a grid twice as fine.
 * own: how much of it each point of the coarse grid may have, 0..1 (none by the roads, the water and the houses: there the
 * ground was made with care, and stays); rock: how craggy it is there and how deep its gullies are cut (country.ts).
 */
export function carve(B: Broad, own: Float32Array, rock: Float32Array): Int8Array<ArrayBuffer> {
  const { nx, nz, cell, heights: H } = B, NX = 2 * nx - 1, NZ = 2 * nz - 1, D = new Int8Array(NX * NZ);
  // the crests come out of the coarse grid as a zigzag, one point up and the next one down: that goes first
  const soft = H.slice();
  for (const o of [1, nx]) {
    const from = soft.slice();
    for (let j = 1; j < nz - 1; j++) for (let i = 1; i < nx - 1; i++) { const k = j * nx + i; soft[k] = from[k] * 0.5 + (from[k - o] + from[k + o]) * 0.25; }
  }
  for (let J = 0; J < NZ; J++) for (let I = 0; I < NX; I++) {
    const i = I >> 1, j = J >> 1, a = I & 1, b = J & 1, k = j * nx + i, e = k + a, g = k + b * nx, c = g + a;
    const w = (own[k] + own[e] + own[g] + own[c]) / 4;
    if (w <= 0) continue;
    const flat = a && b ? (H[e] + H[g]) / 2 : (H[k] + H[c]) / 2, fx = I / 2, fz = J / 2;
    const x = B.x0 + fx * cell, z = B.z0 + fz * cell, E = 0.8;
    let gx = (splineAt(H, nx, nz, fx + E, fz) - splineAt(H, nx, nz, fx - E, fz)) / (2 * E * cell), gz = (splineAt(H, nx, nz, fx, fz + E) - splineAt(H, nx, nz, fx, fz - E)) / (2 * E * cell);
    const s0 = Math.hypot(gx, gz);
    let h = splineAt(soft, nx, nz, fx, fz);
    if (s0 > 0.1) {
      const mean = (o: number) => (rock[k * 2 + o] + rock[e * 2 + o] + rock[g * 2 + o] + rock[c * 2 + o]) / 4;
      const cut = smoothstep(0.1, 0.42, s0) * lerp(0.35, 1.15, smoothstep(0.3, 0.7, vn(x / (WAVE * 7), z / (WAVE * 7)))) * mean(1);
      const px = (x / WAVE) * 0.8, pz = (z / WAVE) * 0.8, wx = (vn(px, pz) - 0.5) * 0.9, wz = (vn(px + 19, pz + 19) - 0.5) * 0.9;
      let A = DEEP, F = 1 / WAVE, sum = 0, tot = 0, ht = 0;
      // (the finer ones, from 9 m down, are too small for this grid: they stay light and shade)
      for (let o = 0; o < 3; o++) {
        const gl = Math.max(Math.hypot(gx, gz), 1e-3), q = lerp(0.85, 1.25, vn(x * F * 0.35 + o * 7, z * F * 0.35 + o * 7)) / gl;
        stripes(x * F + wx * (1 + o), z * F + wz * (1 + o), -gz * q, gx * q);
        ht += A * out[0]; sum += out[0] * 0.72 ** o; tot += 0.72 ** o;
        gx += out[1] * A * F * 0.55 * cut; gz += out[2] * A * F * 0.55 * cut;
        A *= 0.5; F *= 1.95;
      }
      const crag = mean(0) * smoothstep(0.22, 0.6, s0) * smoothstep(-0.5, 0.5, sum / tot + (vn((x / WAVE) * 1.3 + 5, (z / WAVE) * 1.3 + 5) - 0.5) * 1.6);
      let cr = 0, ca = 1, cw = 1, cx = (x * 2.4) / WAVE + wx, cz = (z * 2.4) / WAVE + wz;
      for (let o = 0; o < 3; o++) {
        let r = 1 - Math.abs(vn(cx, cz) * 2 - 1); r *= r;
        cr += r * ca * cw; cw = clamp(r * 1.6, 0, 1); ca *= 0.5;
        const t = (0.8 * cx + 0.6 * cz) * 2.1 + 3.7; cz = (-0.6 * cx + 0.8 * cz) * 2.1 + 3.7; cx = t;
      }
      h += (ht * cut * (1 - 0.4 * crag) + (cr - 0.6) * DEEP * 0.95 * crag) * REAL;
    }
    D[J * NX + I] = Math.round(clamp(((h - flat) * w) / GRAIN, -127, 127));
  }
  return D;
}

/** The fine grid's heights: the coarse one's flat triangles, and how far the ground is off them. */
export function fineHeights(H: Float32Array, nx: number, nz: number, D: Int8Array): Float32Array<ArrayBuffer> {
  const NX = 2 * nx - 1, NZ = 2 * nz - 1, F = new Float32Array(NX * NZ);
  for (let J = 0, q = 0; J < NZ; J++) for (let I = 0; I < NX; I++, q++) {
    const a = I & 1, b = J & 1, k = (J >> 1) * nx + (I >> 1);
    F[q] = (a && b ? (H[k + 1] + H[k + nx]) / 2 : (H[k] + H[k + a + b * nx]) / 2) + D[q] * GRAIN;
  }
  return F;
}
