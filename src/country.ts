import * as THREE from 'three';
import type { Layout } from './layout';
import { H_SCALE } from './layout';
import { Simplex2, smoothstep, clamp } from './noise';
import type { Steps } from './breath';

// What kind of mountains stand where. Every stretch of the road has its own country, as the real one does: how high and
// steep it stands, how broken it is, what stone it is made of. Each kind is set out below as numbers, read off the
// reference photos (docs/reference), and pinned to places along the road, on one side of it or on both. Anywhere on the
// map, and out to the horizon, the land is the kind pinned nearest, changing over from one to the next.

/** how the numbers of one kind of country lie in the grid */
const KEYS = ['high', 'steep', 'crag', 'tooth', 'round', 'cut', 'wide', 'band', 'streak', 'dark', 'snow', 'mixed'] as const;
type Key = (typeof KEYS)[number];
type Tone = 'a' | 'b' | 'vein' | 'sand';
const TONES: Tone[] = ['a', 'b', 'vein', 'sand'];

interface Kind {
  /** how high it stands (1: the middling brown hills) and the steepest slope its rock holds (rise over run) */
  high: number; steep: number;
  /** how much of it is bare broken rock, 0..1; how far its crags stand out, m; how round its crests are worn, 0..1 */
  crag: number; tooth: number; round: number;
  /** how deep the gullies in its faces are cut, and how wide the valley in front of it lies open (1: as the road has it) */
  cut: number; wide: number;
  /** its slopes, changing from a to b from mountain to mountain; the second stone in it; the sand at its foot */
  a: number; b: number; vein: number; sand: number;
  /** how much the second stone shows: in beds across the crags, in streaks down the scree, as whole hills of it (0..1) */
  band: number; streak: number; mixed: number;
  /** how much darker its crags are than its slopes, 0..1; how far the snow comes down below the usual line, m */
  dark: number; snow: number;
}

const KINDS = {
  // Leh, the town's side: low jagged hills of pale granite, half buried in sand
  leh: { high: 0.72, steep: 0.86, crag: 0.95, tooth: 15, round: 0, cut: 1.15, wide: 0.9, a: 0xc2aa86, b: 0xab9273, vein: 0x8a7560, sand: 0xc6b290, band: 0.1, streak: 0.25, mixed: 0.1, dark: 0.45, snow: 0 },
  // Shey to Karu, the same side: browner, crags on top of long ramps of blown sand
  shey: { high: 0.8, steep: 0.74, crag: 0.75, tooth: 17, round: 0.05, cut: 1, wide: 1, a: 0xa38b6c, b: 0x89745e, vein: 0xbda582, sand: 0xbda887, band: 0.12, streak: 0.5, mixed: 0.15, dark: 0.7, snow: 0 },
  // the Ladakh range behind them: high grey-brown slopes
  ladakh: { high: 1.2, steep: 0.72, crag: 0.45, tooth: 12, round: 0.1, cut: 0.9, wide: 1, a: 0x8d8071, b: 0x786c60, vein: 0x9d8468, sand: 0xa89a84, band: 0.2, streak: 0.35, mixed: 0.15, dark: 0.6, snow: 14 },
  // Stok, across the Indus: a high wall of blue-grey and mauve, cut into deep even gullies, snow along the top
  stok: { high: 1.5, steep: 0.92, crag: 0.6, tooth: 16, round: 0, cut: 1.45, wide: 1.25, a: 0x6f6875, b: 0x5d5f6b, vein: 0x8c6a62, sand: 0x9d968c, band: 0.45, streak: 0.35, mixed: 0.2, dark: 0.75, snow: 34 },
  // the same wall's west end, lower: the evening sun comes over it into the valley
  stokend: { high: 0.72, steep: 0.6, crag: 0.55, tooth: 13, round: 0, cut: 1.4, wide: 1.4, a: 0x776e76, b: 0x67666f, vein: 0x8c6a62, sand: 0xa59c8f, band: 0.4, streak: 0.35, mixed: 0.2, dark: 0.7, snow: 34 },
  // down the Indus from Leh: low hills either side of the open valley, so that the evening sun comes in
  indus: { high: 0.5, steep: 0.55, crag: 0.4, tooth: 9, round: 0.1, cut: 1.1, wide: 1.5, a: 0xa8947a, b: 0x8c7d70, vein: 0x7a6a62, sand: 0xbba98a, band: 0.2, streak: 0.3, mixed: 0.15, dark: 0.55, snow: 0 },
  // Chemrey and Sakti: pinkish-brown rubble, one steep three-cornered face behind the other
  chemrey: { high: 1.05, steep: 0.88, crag: 0.85, tooth: 20, round: 0, cut: 1.3, wide: 1, a: 0xa3866f, b: 0x8d7161, vein: 0x6b5a53, sand: 0xb79f84, band: 0.12, streak: 0.3, mixed: 0.12, dark: 0.7, snow: 0 },
  // Chang La: huge smooth slopes of frost-broken stone, worn round, hardly a gully in them
  changla: { high: 1.08, steep: 0.57, crag: 0.05, tooth: 6, round: 0.75, cut: 0.32, wide: 1, a: 0x8f7f6c, b: 0x957a5c, vein: 0x6b6059, sand: 0x988a78, band: 0.05, streak: 0.4, mixed: 0.2, dark: 0.4, snow: 0 },
  // the way down to Durbuk: grey granite, sharp and blocky
  granite: { high: 0.86, steep: 0.76, crag: 0.95, tooth: 19, round: 0, cut: 0.85, wide: 1, a: 0x8f8c88, b: 0x7c7873, vein: 0xa08a77, sand: 0xa59f94, band: 0.05, streak: 0.4, mixed: 0.08, dark: 0.55, snow: 8 },
  // Tangtse: wine-red and purple-brown, long straight slopes of scree with pale streaks running down them
  tangtse: { high: 1.25, steep: 0.68, crag: 0.2, tooth: 9, round: 0.3, cut: 0.7, wide: 1, a: 0x7d5d58, b: 0x89705f, vein: 0xb8a593, sand: 0xa38f7a, band: 0.15, streak: 0.9, mixed: 0.12, dark: 0.55, snow: 6 },
  // the last gorge before the lake: cream-white rock on the left hand, a dark grey slope on the right
  cream: { high: 0.95, steep: 0.95, crag: 0.9, tooth: 17, round: 0, cut: 1.1, wide: 0.85, a: 0xddd0b8, b: 0xccb999, vein: 0x96735a, sand: 0xc6baa2, band: 0.3, streak: 0.3, mixed: 0.08, dark: 0.3, snow: 0 },
  slate: { high: 1.35, steep: 0.72, crag: 0.55, tooth: 14, round: 0.1, cut: 0.9, wide: 0.9, a: 0x625d5c, b: 0x6d615a, vein: 0x8b7c6e, sand: 0x9a9083, band: 0.15, streak: 0.55, mixed: 0.1, dark: 0.7, snow: 6 },
  // Pangong, the far shore: cream and ochre pyramids, banded and streaked, with dark red hills among them
  pangong: { high: 1.3, steep: 0.86, crag: 0.4, tooth: 14, round: 0, cut: 1.25, wide: 1, a: 0xccb592, b: 0xb0906a, vein: 0x745749, sand: 0xcdc0a5, band: 0.75, streak: 0.8, mixed: 0.42, dark: 0.45, snow: 4 },
  // the Pangong range, on Spangmik's side: dark brown flanks under high snow
  spangmik: { high: 1.12, steep: 0.6, crag: 0.5, tooth: 14, round: 0.1, cut: 1.05, wide: 1, a: 0x6d564b, b: 0x7b6656, vein: 0x9a826a, sand: 0xa99a83, band: 0.2, streak: 0.5, mixed: 0.15, dark: 0.7, snow: 30 },
} satisfies Record<string, Kind>;

/** where each kind is pinned: km along the road (from, to, every), metres off it, on which side (T: the town's and later
 *  the lake's side, F: the other one, B: both) */
const PINS: [keyof typeof KINDS, number, number, number, number, 'T' | 'F' | 'B'][] = [
  ['leh', -2, 8, 3, 240, 'T'],
  ['leh', 1, 1, 1, 130, 'F'],
  ['indus', -22, -6, 4, 0, 'T'],
  ['indus', -22, -8, 7, 500, 'B'],
  ['shey', 12, 31, 4, 260, 'T'],
  ['ladakh', 0, 28, 7, 1500, 'T'],
  ['ladakh', 4, 24, 10, 3600, 'T'],
  ['stokend', 0, 12, 4, 400, 'F'],
  ['stokend', 0, 8, 8, 1300, 'F'],
  ['stok', 18, 32, 3.5, 420, 'F'],
  ['stok', 16, 32, 8, 1700, 'F'],
  ['chemrey', 36, 47, 3.5, 210, 'B'],
  ['changla', 53, 73, 4, 200, 'B'],
  ['changla', 67, 67, 1, 900, 'B'],
  ['granite', 78, 91, 4, 210, 'B'],
  ['granite', 76, 91, 5, 620, 'T'],
  ['tangtse', 96, 113, 4, 220, 'B'],
  ['cream', 117, 122, 2.5, 200, 'T'],
  ['slate', 117, 122, 2.5, 200, 'F'],
  ['pangong', 127, 139, 4, 520, 'T'],
  ['pangong', 127, 147, 10, 1700, 'T'],
  ['spangmik', 126, 142, 4, 240, 'F'],
  ['spangmik', 128, 144, 8, 1400, 'F'],
];

const CELL = 80;

export class Country {
  private nx: number;
  private nz: number;
  private g: Record<Key, Float32Array>;
  private t: Record<Tone, Float32Array>;
  /** it is all filled in (fill): until then no number of it is right */
  private full = false;
  private maps = { stone: { value: null as THREE.Texture | null }, ways: { value: null as THREE.Texture | null }, box: { value: new THREE.Vector4() } };
  private pins: { x: number; z: number; k: number }[] = [];

  /** over x0, z0 .. x1, z1 */
  constructor(L: Layout, private x0: number, private z0: number, x1: number, z1: number) {
    const nx = (this.nx = Math.ceil((x1 - x0) / CELL) + 1), nz = (this.nz = Math.ceil((z1 - z0) / CELL) + 1), N = nx * nz;
    this.maps.box.value.set(x0 - CELL / 2, z0 - CELL / 2, 1 / (nx * CELL), 1 / (nz * CELL));
    const names = Object.keys(KINDS) as (keyof typeof KINDS)[];
    const town = -L.riverSide, end = L.road.length;
    for (const [name, from, to, every, off, side] of PINS) for (let km = from; km <= to + 1e-6; km += every) {
      const s = (km * 1000) / H_SCALE, p = L.road.at(clamp(s, 0, end)), past = s - clamp(s, 0, end); // (beyond either end: straight on)
      for (const sd of side === 'B' ? [1, -1] : [side === 'T' ? town : -town]) {
        this.pins.push({ x: p[0] + p[3] * past - p[4] * off * sd, z: p[2] + p[4] * past + p[3] * off * sd, k: names.indexOf(name) });
      }
    }
    this.g = Object.fromEntries(KEYS.map((k) => [k, new Float32Array(N)])) as Record<Key, Float32Array>;
    this.t = Object.fromEntries(TONES.map((k) => [k, new Float32Array(N * 3)])) as Record<Tone, Float32Array>;
  }

  /** Work out every cell of it. To be done before anything is asked of it. */
  *fill(): Steps {
    if (this.full) return;
    const { nx, nz, x0, z0, pins } = this, names = Object.keys(KINDS) as (keyof typeof KINDS)[];
    const rgb = Object.fromEntries(TONES.map((t) => [t, names.map((n) => new THREE.Color(KINDS[n][t]))])) as Record<Tone, THREE.Color[]>;
    const noise = new Simplex2(401), w = new Float64Array(names.length), near = new Float64Array(names.length);
    const P = pins.length, px = Float64Array.from(pins, (p) => p.x), pz = Float64Array.from(pins, (p) => p.z), pk = Uint8Array.from(pins, (p) => p.k);
    for (let j = 0; j < nz; j++, yield) for (let i = 0; i < nx; i++) {
      const q = j * nx + i, X = x0 + i * CELL, Z = z0 + j * CELL;
      // the borders between them wander
      const x = X + 110 * noise.noise(X / 620, Z / 620), z = Z + 110 * noise.noise(X / 620 + 40, Z / 620);
      near.fill(Infinity);
      let sum = 0;
      for (let p = 0; p < P; p++) {
        const dx = x - px[p], dz = z - pz[p], d = dx * dx + dz * dz + 12000, n = pk[p];
        // (the nearest pin of a kind speaks for it: how many there are makes no difference)
        if (d < near[n]) near[n] = d;
      }
      for (let n = 0; n < w.length; n++) { const d = near[n]; sum += w[n] = 1 / (d * d * d); }
      for (let n = 0; n < names.length; n++) {
        const v = w[n] / sum, K = KINDS[names[n]];
        if (v < 1e-3) continue;
        for (const key of KEYS) this.g[key][q] += v * K[key];
        for (const t of TONES) { const c = rgb[t][n], o = this.t[t]; o[q * 3] += v * c.r; o[q * 3 + 1] += v * c.g; o[q * 3 + 2] += v * c.b; }
      }
    }
    yield;
    this.paint();
    this.full = true;
  }

  private i = 0;
  private u = 0;
  private v = 0;
  private place(x: number, z: number) {
    const fx = clamp((x - this.x0) / CELL, 0, this.nx - 1.001), fz = clamp((z - this.z0) / CELL, 0, this.nz - 1.001);
    const i = Math.floor(fx), j = Math.floor(fz);
    this.i = j * this.nx + i; this.u = fx - i; this.v = fz - j;
  }
  /** one of its numbers at a place */
  get(key: Key, x: number, z: number) {
    this.place(x, z);
    const { i, u, v, nx } = this, a = this.g[key];
    return (a[i] * (1 - u) + a[i + 1] * u) * (1 - v) + (a[i + nx] * (1 - u) + a[i + nx + 1] * u) * v;
  }
  /** one of its colours at a place */
  tone(key: Tone, x: number, z: number, out: THREE.Color) {
    this.place(x, z);
    const { i, u, v, nx } = this, a = this.t[key];
    const at = (o: number) => (a[i * 3 + o] * (1 - u) + a[(i + 1) * 3 + o] * u) * (1 - v) + (a[(i + nx) * 3 + o] * (1 - u) + a[(i + nx + 1) * 3 + o] * u) * v;
    return out.setRGB(at(0), at(1), at(2), THREE.LinearSRGBColorSpace);
  }

  /** what the ground's shader needs of it, on the same grid: the second stone and how much of it lies in beds; then how
   *  much runs down in streaks, how dark the crags are, and how far down the snow comes (m). (The pictures come with fill.) */
  textures() { return this.maps; }
  private paint() {
    const { nx, nz, g, t } = this, N = nx * nz, half = THREE.DataUtils.toHalfFloat;
    const a = new Uint16Array(N * 4), b = new Uint16Array(N * 4);
    for (let k = 0; k < N; k++) {
      for (let c = 0; c < 3; c++) a[k * 4 + c] = half(t.vein[k * 3 + c]);
      a[k * 4 + 3] = half(g.band[k]);
      b[k * 4] = half(g.streak[k]); b[k * 4 + 1] = half(g.dark[k]); b[k * 4 + 2] = half(g.snow[k]); b[k * 4 + 3] = half(1);
    }
    const tex = (d: Uint16Array<ArrayBuffer>) => {
      const T = new THREE.DataTexture(d, nx, nz, THREE.RGBAFormat, THREE.HalfFloatType);
      T.magFilter = T.minFilter = THREE.LinearFilter;
      T.needsUpdate = true;
      return T;
    };
    this.maps.stone.value = tex(a); this.maps.ways.value = tex(b);
  }
  /** how much whole hills of the second stone there are at a place, from a slow noise 0..1 */
  static hills(mixed: number, n: number) { return smoothstep(0.98 - mixed, 1.2 - mixed, n) * Math.min(1, mixed * 3); }
}
export type CountryMap = ReturnType<Country['textures']>;
