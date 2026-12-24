import * as THREE from 'three';
import { mulberry32 } from './noise';

// One baked, tiling noise texture shared by the terrain, sky and clouds (sampling is far cheaper
// than hashing noise per pixel, which matters on integrated GPUs).
//   r: fbm height, 5 octaves          g, b: its slope (d/du, d/dv), mapped 0..1
//   a: a second, independent fbm (clouds, cloud shadows, patches)
const N = 256;

function lattice(seed: number, period: number) {
  const rnd = mulberry32(seed);
  const v = new Float32Array(period * period);
  for (let i = 0; i < v.length; i++) v[i] = rnd();
  return (x: number, y: number) => {
    const xi = Math.floor(x), yi = Math.floor(y);
    const fx = x - xi, fy = y - yi;
    const ux = fx * fx * fx * (fx * (fx * 6 - 15) + 10), uy = fy * fy * fy * (fy * (fy * 6 - 15) + 10);
    const x0 = ((xi % period) + period) % period, y0 = ((yi % period) + period) % period;
    const x1 = (x0 + 1) % period, y1 = (y0 + 1) % period;
    const a = v[y0 * period + x0], b = v[y0 * period + x1], c = v[y1 * period + x0], d = v[y1 * period + x1];
    return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy;
  };
}

function fbm(seed: number, base: number, octaves: number) {
  const layers = Array.from({ length: octaves }, (_, o) => ({ f: lattice(seed + o * 101, base << o), p: base << o }));
  return (u: number, v: number) => {
    let s = 0, a = 0.5, norm = 0;
    for (const { f, p } of layers) {
      s += a * f(u * p, v * p);
      norm += a;
      a *= 0.5;
    }
    return s / norm;
  };
}

let tex: THREE.DataTexture | null = null;

export function noiseTexture(): THREE.DataTexture {
  if (tex) return tex;
  const h = fbm(7, 4, 5);
  const h2 = fbm(31, 4, 5);
  const H = new Float32Array(N * N);
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) H[j * N + i] = h(i / N, j / N);
  // stretch the contrast so the full 0..1 range is used
  let lo = 1, hi = 0;
  for (const x of H) { lo = Math.min(lo, x); hi = Math.max(hi, x); }
  const data = new Uint8Array(N * N * 4);
  for (let j = 0; j < N; j++) {
    for (let i = 0; i < N; i++) {
      const k = j * N + i;
      const at = (ii: number, jj: number) => (H[((jj + N) % N) * N + ((ii + N) % N)] - lo) / (hi - lo);
      const v = at(i, j);
      // slope per texel, scaled to fit: steep enough at 1 texel ~ 0.5 of the range
      const dx = (at(i + 1, j) - at(i - 1, j)) * 0.5 * 8;
      const dy = (at(i, j + 1) - at(i, j - 1)) * 0.5 * 8;
      data[k * 4] = Math.round(v * 255);
      data[k * 4 + 1] = Math.round(THREE.MathUtils.clamp(dx * 0.5 + 0.5, 0, 1) * 255);
      data[k * 4 + 2] = Math.round(THREE.MathUtils.clamp(dy * 0.5 + 0.5, 0, 1) * 255);
      data[k * 4 + 3] = Math.round(h2(i / N, j / N) * 255);
    }
  }
  tex = new THREE.DataTexture(data, N, N, THREE.RGBAFormat);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.generateMipmaps = true;
  tex.anisotropy = 4;
  tex.colorSpace = THREE.NoColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/** The same picture read on the CPU (bilinear, tiling), for what only has to be known at the corners. */
export function noiseAt(channel: 0 | 1 | 2 | 3, u: number, v: number) {
  const d = noiseTexture().image.data as Uint8Array;
  const x = u * N - 0.5, y = v * N - 0.5, i = Math.floor(x), j = Math.floor(y), fx = x - i, fy = y - j;
  const at = (a: number, b: number) => d[((b & (N - 1)) * N + (a & (N - 1))) * 4 + channel];
  return (at(i, j) * (1 - fx) * (1 - fy) + at(i + 1, j) * fx * (1 - fy) + at(i, j + 1) * (1 - fx) * fy + at(i + 1, j + 1) * fx * fy) / 255;
}

let white: THREE.DataTexture | null = null;

/** Plain white noise, tiling: the bridge game's sand, weed and froth are painted with this very picture. */
export function whiteNoise(): THREE.DataTexture {
  if (white) return white;
  let s = 12345;
  const d = new Uint8Array(N * N * 4);
  for (let i = 0; i < d.length; i++) {
    s = (Math.imul(s, 1664525) + 1013904223) | 0;
    d[i] = Math.floor(((s >>> 0) / 4294967296) * 256);
  }
  white = new THREE.DataTexture(d, N, N, THREE.RGBAFormat);
  white.wrapS = white.wrapT = THREE.RepeatWrapping;
  white.magFilter = THREE.LinearFilter;
  white.minFilter = THREE.LinearMipmapLinearFilter;
  white.generateMipmaps = true;
  white.needsUpdate = true;
  return white;
}
