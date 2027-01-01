import * as THREE from 'three';
import type { Steps } from './breath';
import { mulberry32 } from './noise';

// What the road is made of, baked once into two tiling pictures laid flat over the world (x, z), so that they need no
// seam along the bends:
//   tar    TAR_M metres square.  r: the grain (stone chips in the bitumen)   g: cracks, each with its own turn to open
//          (how high it is: the higher, the sooner it shows)                 b, a: the slope of both
//   grit   GRIT_M metres square. Loose stones, a pebble to a fist in size:
//          r, g: the slope of the stone   b: its turn to lie there, so that a density picks whole stones   a: its shade
export const TAR_M = 4, GRIT_M = 3;

function picture(data: Uint8Array, n: number, aniso: number) {
  const t = new THREE.DataTexture(data, n, n, THREE.RGBAFormat);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = aniso;
  t.colorSpace = THREE.NoColorSpace;
  t.needsUpdate = true;
  return t;
}
const byte = (v: number) => (v <= 0 ? 0 : v >= 1 ? 255 : Math.round(v * 255));

/** smooth noise on a lattice of p points a side, tiling, read at texel (i, j) of n */
function soft(rnd: () => number, p: number, n: number) {
  const v = Float32Array.from({ length: p * p }, rnd), out = new Float32Array(n * n), k = p / n;
  for (let j = 0; j < n; j++) {
    const y = j * k, y0 = Math.floor(y), fy = y - y0, uy = fy * fy * (3 - 2 * fy), a = (y0 % p) * p, b = ((y0 + 1) % p) * p;
    for (let i = 0; i < n; i++) {
      const x = i * k, x0 = Math.floor(x), fx = x - x0, ux = fx * fx * (3 - 2 * fx), x1 = (x0 + 1) % p;
      const t = v[a + x0] + (v[a + x1] - v[a + x0]) * ux, u = v[b + x0] + (v[b + x1] - v[b + x0]) * ux;
      out[j * n + i] = t + (u - t) * uy;
    }
  }
  return out;
}

export function* tarPicture(n: number, aniso: number): Steps<THREE.DataTexture> {
  const rnd = mulberry32(4471), px = TAR_M / n;
  const chip = soft(rnd, (n >> 8) * 80, n);
  yield;
  const fine = soft(rnd, n >> 1, n), wx = soft(rnd, 26, n);
  yield;
  const wy = soft(rnd, 26, n), wide = soft(rnd, 7, n);
  yield;
  const crack = new Float32Array(n * n);
  // a net of cracks: the borders between cells of c a side. Each border opens in its own turn (between lo and hi).
  const net = function* (c: number, width: number, lo: number, hi: number, bend: number): Steps {
    const X = Float32Array.from({ length: c * c }, () => 0.12 + 0.76 * rnd()), Y = Float32Array.from({ length: c * c }, () => 0.12 + 0.76 * rnd());
    const id = Float32Array.from({ length: c * c }, () => rnd() * 97), size = TAR_M / c, w = width / size;
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      if (!i && j % 32 === 0) yield;
      const q = j * n + i, x = (i / n) * c + (wx[q] - 0.5) * bend + (fine[q] - 0.5) * 0.06, y = (j / n) * c + (wy[q] - 0.5) * bend + (chip[q] - 0.5) * 0.06;
      const xi = Math.floor(x), yi = Math.floor(y), fx = x - xi, fy = y - yi;
      let d1 = 9, d2 = 9, k1 = 0, k2 = 0;
      for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) {
        const k = ((yi + b + c) % c) * c + ((xi + a + c) % c), dx = a + X[k] - fx, dy = b + Y[k] - fy, d = dx * dx + dy * dy;
        if (d < d1) { d2 = d1; k2 = k1; d1 = d; k1 = k; } else if (d < d2) { d2 = d; k2 = k; }
      }
      const gap = (Math.sqrt(d2) - Math.sqrt(d1)) * 0.5;
      if (gap > w) continue;
      const turn = lo + (hi - lo) * ((id[k1] + id[k2]) % 1), v = turn * (1 - (gap / w) ** 2 * 0.6);
      if (v > crack[q]) crack[q] = v;
    }
  };
  yield* net(20, 0.012, 0.3, 0.72, 0.5); // crocodile skin, a hand across
  yield* net(4, 0.018, 0.62, 1, 0.34); // and the long cracks, which come first
  yield;
  const H = new Float32Array(n * n), data = new Uint8Array(n * n * 4);
  for (let q = 0; q < H.length; q++) {
    const c = chip[q] * 0.4 + fine[q] * 0.6;
    H[q] = Math.min(1, Math.max(0, 0.5 + (c - 0.5) * 1.75 + (wide[q] - 0.5) * 0.16));
  }
  yield;
  const bump = 0.0045 / px; // (the chips stand a few millimetres proud)
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const q = j * n + i, l = j * n + ((i + n - 1) % n), r = j * n + ((i + 1) % n), u = ((j + n - 1) % n) * n + i, d = ((j + 1) % n) * n + i;
    data[q * 4] = byte(H[q]);
    data[q * 4 + 1] = byte(crack[q]);
    data[q * 4 + 2] = byte(0.5 + (H[r] - H[l]) * bump * 0.25);
    data[q * 4 + 3] = byte(0.5 + (H[d] - H[u]) * bump * 0.25);
  }
  return picture(data, n, aniso);
}

export function gritPicture(n: number, aniso: number) {
  const rnd = mulberry32(9127), data = new Uint8Array(n * n * 4), per = n / GRIT_M;
  for (let q = 0; q < n * n; q++) { data[q * 4] = data[q * 4 + 1] = 128; data[q * 4 + 3] = 128; }
  // pebbles, stones and a few big ones; painted from the last to come to the first, so the first ones lie whole on top
  const COUNT = 5200, ord = Array.from({ length: COUNT }, (_, k) => (k + 1) / COUNT);
  for (const turn of ord) {
    const big = rnd(), r = (big > 0.985 ? 0.034 + 0.02 * rnd() : big > 0.8 ? 0.016 + 0.014 * rnd() : 0.007 + 0.008 * rnd()) * per;
    const cx = rnd() * n, cy = rnd() * n, long = 0.65 + 0.35 * rnd(), a0 = rnd() * Math.PI, ca = Math.cos(a0), sa = Math.sin(a0);
    // a stone: a flat top and five or six sides that slope off it
    const sides = 5 + Math.floor(rnd() * 2), nx: number[] = [], ny: number[] = [], nr: number[] = [];
    for (let k = 0; k < sides; k++) { const a = ((k + 0.7 * rnd()) / sides) * Math.PI * 2; nx.push(Math.cos(a)); ny.push(Math.sin(a)); nr.push(0.8 + 0.2 * rnd()); }
    const shade = 0.25 + 0.5 * rnd(), tx = (rnd() - 0.5) * 0.35, ty = (rnd() - 0.5) * 0.35, R = Math.ceil(r + 1);
    for (let y = -R; y <= R; y++) for (let x = -R; x <= R; x++) {
      const u = (x * ca + y * sa) / r, v = (-x * sa + y * ca) / (r * long);
      let m = 0, k0 = 0;
      for (let k = 0; k < sides; k++) { const d = (u * nx[k] + v * ny[k]) / nr[k]; if (d > m) { m = d; k0 = k; } }
      if (m > 1) continue;
      const q = ((((Math.round(cy) + y) % n) + n) % n) * n + ((((Math.round(cx) + x) % n) + n) % n);
      const side = m > 0.6 ? 1 : 0, sx = tx + side * 1.0 * nx[k0], sy = ty + side * 1.0 * ny[k0]; // (outwards and down)
      data[q * 4] = byte(0.5 - 0.5 * (sx * ca - sy * sa));
      data[q * 4 + 1] = byte(0.5 - 0.5 * (sx * sa + sy * ca));
      data[q * 4 + 2] = byte(turn);
      data[q * 4 + 3] = byte(shade + (m > 0.88 ? -0.14 : 0));
    }
  }
  return picture(data, n, aniso);
}
