import * as THREE from 'three';
import type { Layout } from './layout';
import { ROAD_HALF } from './layout';
import { FIELD_GLSL } from './fields';
import { makeNearest } from './polyline';
import { Simplex2, smoothstep, lerp, clamp } from './noise';
import { noiseTexture } from './noisetex';

// a late-morning sun, about 38° up: high enough that the valley floors are in the light, as in nearly
// every photo of the route, low enough that the ridges still model each other with shadow
export const SUN_DIR = new THREE.Vector3(-0.845, 0.7, 0.306).normalize();
const CELL = 8;
const CHUNK = 80;
// The banks of the river and the lake shore are cut finer too, and rounded, so the waterline is a curve.
// Along the road the 8 m cells are cut into 2 m ones, so the ground can lie flat under the tarmac and fall away
// right beside it (an 8 m triangle on a slope would cut through a 7 m road). By ROAD_OUT metres from the road the
// fine ground has met the coarse grid, so the two join without a gap.
const SUB = 4;
const SV = SUB + 1;
const ROAD_FLAT = 5.8;
const ROAD_OUT = 15;
const ROAD_BED = 0.14; // how far the ground lies under the road's centreline height
const SHORE_IN = 8, SHORE_OUT = 16; // metres from the waterline
const PATCH_COLS = 256;

const C = (hex: number) => new THREE.Color(hex);
const PAL = {
  // matched to the reference photos of the route: dry, pale, sun-bleached slopes whose hue only shifts a
  // little from range to range (tan, khaki, grey-brown, a mauve-grey), with darker rock showing where it's steep
  gravel: C(0xafa089),
  floor: C(0xbcab8e),
  ochre: C(0xa88d6e),
  rust: C(0x8e735f),
  purple: C(0x7e7174),
  khaki: C(0x998c77),
  rock: C(0x5f5650),
  dark: C(0x6f625a),
  scree: C(0x8b8176),
  snow: C(0xf3f6fa),
  field1: C(0x6a9a32),
  field2: C(0x8fb243),
  field3: C(0xb9ad4d),
  fallow: C(0x9d8a6a),
  meadow: C(0x8a9c55),
  shore: C(0xd9cfb8),
  lakeBed: C(0xcfc6ad),
  riverBed: C(0x9a968a),
  shoulder: C(0xa3967f),
};
/** fields are drawn at this colour, and the shader swaps in each plot's crop */
const FIELD_BASE = C(0x7a9a38);

/** Repeated separable box blur (close to a Gaussian) over a grid, in place. */
function blur(a: Float32Array, nx: number, nz: number, r: number, passes: number) {
  const tmp = new Float32Array(Math.max(nx, nz));
  const run = (n: number, at: (q: number) => number) => {
    let s = 0;
    for (let q = -r; q <= r; q++) s += a[at(clamp(q, 0, n - 1))];
    for (let q = 0; q < n; q++) {
      tmp[q] = s / (2 * r + 1);
      s += a[at(Math.min(n - 1, q + r + 1))] - a[at(Math.max(0, q - r))];
    }
    for (let q = 0; q < n; q++) a[at(q)] = tmp[q];
  };
  for (let p = 0; p < passes; p++) {
    for (let j = 0; j < nz; j++) run(nx, (i) => j * nx + i);
    for (let i = 0; i < nx; i++) run(nz, (j) => j * nx + i);
  }
}

/** GLSL twin of Terrain.heightAt; needs tHeight, tPatch, tPatchH and uGrid (x0, z0, nx, nz). */
export const GROUND_H_GLSL = /* glsl */ `
uniform highp sampler2D tPatch;
uniform highp sampler2D tPatchH;
float triH(vec4 h, vec2 u) {
  if (u.x + u.y < 1.0) return h.x + (h.w - h.x) * u.x + (h.y - h.x) * u.y;
  return h.z + (h.y - h.z) * (1.0 - u.x) + (h.w - h.z) * (1.0 - u.y);
}
vec4 quadH(highp sampler2D t, ivec2 i) {
  return vec4(texelFetch(t, i, 0).r, texelFetch(t, i + ivec2(0, 1), 0).r, texelFetch(t, i + ivec2(1, 1), 0).r, texelFetch(t, i + ivec2(1, 0), 0).r);
}
float groundH(vec2 xz) {
  vec2 f = clamp((xz - uGrid.xy) / ${CELL.toFixed(1)}, vec2(0.0), uGrid.zw - 1.001);
  ivec2 i = ivec2(floor(f));
  vec2 u = f - vec2(i);
  int p = int(texelFetch(tPatch, i, 0).r);
  if (p < 0) return triH(quadH(tHeight, i), u);
  u *= ${SUB.toFixed(1)};
  ivec2 a = min(ivec2(u), ivec2(${SUB - 1}));
  return triH(quadH(tPatchH, ivec2(p % ${PATCH_COLS}, p / ${PATCH_COLS}) * ${SV} + a), u - vec2(a));
}
`;

export class Terrain {
  readonly nx: number;
  readonly nz: number;
  readonly x0: number;
  readonly z0: number;
  readonly heights: Float32Array;
  /** per grid cell: which fine patch covers it (-1: none), and the patches' heights, SV x SV each */
  readonly patchOf: Int32Array;
  patchH = new Float32Array(0);
  patchTex!: THREE.DataTexture;
  patchHTex!: THREE.DataTexture;
  readonly group = new THREE.Group();
  readonly material: THREE.MeshLambertMaterial;
  readonly uniforms = { uTime: { value: 0 } };
  /** per grid point: field, meadow, dry tufts, pebbles (0..255) */
  cover!: Uint8Array;
  /** grid textures for things placed on the GPU (ground cover): height, cover, ground colour + sun */
  heightTex!: THREE.DataTexture;
  coverTex!: THREE.DataTexture;
  groundTex!: THREE.DataTexture;

  constructor(private L: Layout, private low = false) {
    const b = L.bounds;
    this.x0 = b.x0;
    this.z0 = b.z0;
    this.nx = Math.ceil((b.x1 - b.x0) / CELL) + 1;
    this.nz = Math.ceil((b.z1 - b.z0) / CELL) + 1;
    this.heights = new Float32Array(this.nx * this.nz);
    this.patchOf = new Int32Array(this.nx * this.nz).fill(-1);
    this.material = this.makeMaterial();
  }

  get width() { return (this.nx - 1) * CELL; }
  get depth() { return (this.nz - 1) * CELL; }

  build() {
    const { L, nx, nz } = this;
    const N = nx * nz;
    const noise = new Simplex2(1234);
    const noise2 = new Simplex2(98);
    const H = this.heights;
    const dRoad = new Float32Array(N);
    const sRoad = new Float32Array(N);
    const dRiver = new Float32Array(N);
    const dLake = new Float32Array(N);
    const nr = makeNearest(), nv = makeNearest(), nl = makeNearest();

    // regional baseline: inverse-distance blend of road heights, so terrain
    // far from any road still sits at a sensible level
    const bx: number[] = [], bz: number[] = [], by: number[] = [];
    for (let i = 0; i < L.road.n; i += 32) { bx.push(L.road.x[i]); bz.push(L.road.z[i]); by.push(L.road.y[i]); }
    bx.push(...L.lake.x.filter((_, i) => i % 20 === 0));
    bz.push(...L.lake.z.filter((_, i) => i % 20 === 0));
    while (by.length < bx.length) by.push(L.lakeLevel + 6);

    const hills = Object.values(L.hills);
    const b = L.bounds;

    // pass 1: valley floor and the raw mountain layer
    const floorH = new Float32Array(N);
    const mount = new Float32Array(N);
    const ridge = new Float32Array(N);
    const mfac = new Float32Array(N);
    const roadY = new Float32Array(N);
    // where two legs of a hairpin run side by side: the other leg's height, and how much
    // a point lies between the two (0 = beside one leg only, 1 = squarely between them)
    const road2Y = new Float32Array(N);
    const road2W = new Float32Array(N);
    const nr2 = makeNearest(), qa = [0, 0, 0, 0, 0], qb = [0, 0, 0, 0, 0];
    const RS = L.road.s;
    for (let j = 0; j < nz; j++) {
      for (let i = 0; i < nx; i++) {
        const k = j * nx + i;
        const x = this.x0 + i * CELL;
        const z = this.z0 + j * CELL;

        const found = L.road.nearest(x, z, 320, nr);
        const d = found ? nr.d : 1e4;

        let ws = 0, wy = 0;
        for (let m = 0; m < bx.length; m++) {
          const dx = bx[m] - x, dz = bz[m] - z;
          const q = dx * dx + dz * dz + 22500;
          const w = 1 / (q * q);
          ws += w; wy += w * by[m];
        }
        const B = wy / ws;
        const W = found ? L.valleyWidth(nr.s) : 120;
        const base = found ? lerp(nr.y, B, smoothstep(20, 300, d)) : B;

        // valley floor: alluvial fans rising gently away from the road
        floorH[k] = base
          + noise.fbm(x / 90, z / 90, 3) * 3 * smoothstep(12, 50, d)
          + Math.min(d, W) * 0.05;

        // mountains: domain-warped ridged noise, relief capped so peaks stay Ladakh-sized.
        // Four octaves only: a fifth is finer than the grid and turns peaks into needles.
        const wx = x + 70 * noise2.noise(x / 600, z / 600);
        const wz = z + 70 * noise2.noise(z / 600 + 7, x / 600);
        const m = noise.ridged(wx / 430, wz / 430, 4);
        const relief = clamp(272 - base, 60, 230) * (0.72 + 0.38 * (0.5 + 0.5 * noise2.noise(x / 1100, z / 1100)));
        let mh = Math.pow(m, 1.2) * relief;
        // soft cap: tall summits round over into broad massifs instead of standing as cones
        if (mh > 110) mh = 110 + (mh - 110) / (1 + (mh - 110) / 90);
        // fade out towards the road before blurring, so a thin strip between two loops of
        // road gets averaged with the valleys on both sides instead of standing as a cone
        mfac[k] = smoothstep(W * 0.3, W * 1.5, d);
        mount[k] = (mh + noise.fbm(x / 260, z / 260, 3) * 14) * mfac[k];
        ridge[k] = m;
        dRoad[k] = d;
        sRoad[k] = nr.s;
        roadY[k] = nr.y;
        if (d < 26) {
          const sA = nr.s;
          const other = (m: number, d2: number) => Math.abs(RS[m] - sA) > 1.4 * Math.sqrt(d2) + 6;
          if (L.road.nearest(x, z, 34, nr2, other)) {
            L.road.at(sA, qa);
            L.road.at(nr2.s, qb);
            const cos = ((qa[0] - x) * (qb[0] - x) + (qa[2] - z) * (qb[2] - z)) / Math.max(1e-3, d * nr2.d);
            const f = ROAD_HALF + 1.2;
            const a = Math.max(0, d - f), b2 = Math.max(0, nr2.d - f);
            // d can be ~0 on the road itself, where the angle means nothing: then a = 0 anyway
            road2W[k] = clamp((-cos - 0.2) / 0.5, 0, 1) * (a / Math.max(1e-3, a + b2));
            road2Y[k] = nr2.y;
          }
        }
      }
    }

    // the nearest road point jumps between loops of the road; blur the floor so that seam isn't a step
    blur(floorH, nx, nz, 3, 2);

    // round the crests: blur the mountain layer, more on the high ground than the foothills
    const soft = new Float32Array(mount);
    blur(soft, nx, nz, 2, 3);
    const wide = new Float32Array(mount);
    blur(wide, nx, nz, 5, 3);
    blur(ridge, nx, nz, 2, 2);
    for (let k = 0; k < N; k++) {
      const h = lerp(mount[k], soft[k], 0.65);
      mount[k] = lerp(h, wide[k] * 1.08, 0.8 * smoothstep(40, 140, h));
    }

    // pass 2: put it together, then carve hills, lake, river and road bed
    for (let j = 0; j < nz; j++) {
      for (let i = 0; i < nx; i++) {
        const k = j * nx + i;
        const x = this.x0 + i * CELL;
        const z = this.z0 + j * CELL;
        const d = dRoad[k];
        const ry = roadY[k];
        const m = ridge[k];
        // the blur bleeds a little mountain towards the road; keep the valley floor clear
        let h = floorH[k] + mount[k] * Math.min(1, mfac[k] * 4);

        // map edge: a wall of high ground so the world never ends in a cliff
        const e = Math.min(x - b.x0, b.x1 - x, z - b.z0, b.z1 - z);
        h += smoothstep(420, 0, e) * (120 + 60 * m);

        // hills under landmarks, flat-topped
        for (const hl of hills) {
          const dh = Math.hypot(x - hl.x, z - hl.z) / hl.r;
          if (dh < 1.5) {
            const bump = hl.base + hl.h * (1 - smoothstep(0.25, 1.6, dh)) + noise.noise(x / 30, z / 30) * 1.5 * smoothstep(0.3, 1, dh);
            const t = smoothstep(1.5, 1.0, dh) * smoothstep(24, 45, d);
            h = Math.max(h, lerp(h, bump, t));
          }
        }

        // Pangong basin
        let ld = 1e4;
        if (L.lake.nearest(x, z, 420, nl)) ld = nl.d - L.lakeHalfWidth;
        if (ld < 50) {
          const bed = L.lakeLevel - 1.4 - 30 * smoothstep(0, 120, -ld);
          h = lerp(bed, h, smoothstep(-6, 48, ld));
        }

        // Indus channel
        let rd = 1e4;
        if (L.river.nearest(x, z, 260, nv)) {
          rd = nv.d;
          const bed = nv.y - 2.4;
          h = lerp(bed, h, smoothstep(5, 30, rd));
          // where the river runs under high ground, open a valley rather than a slot:
          // banks no steeper than about 40 degrees, blended so the shoulder is rounded
          const bank = bed + 3 + Math.max(0, rd - 10) * 0.85;
          const k2 = 12, t = clamp(0.5 + 0.5 * (bank - h) / k2, 0, 1);
          h = lerp(bank, h, t) - k2 * t * (1 - t);
        }

        // road bed: flat and a touch below the tarmac ribbon
        // between two legs of a hairpin the bed is a bank from one leg down to the other
        if (d < 26) h = lerp(lerp(ry, road2Y[k], road2W[k]) - 0.25, h, smoothstep(9, 26, d));

        H[k] = h;
        dRiver[k] = rd;
        dLake[k] = ld;
      }
    }

    const normals = this.computeNormals();
    this.refine();
    const colors = this.computeColors(normals, dRoad, dRiver, dLake, noise, noise2);
    const sun = this.bakeSun();
    this.buildChunks(normals, colors, sun);
    this.makeTextures(colors, sun);
  }

  /** Cut the cells along the road and the waterlines into 2 m ones; lay the ground flat under the tarmac. */
  private refine() {
    const { nx, nz, patchOf } = this, road = this.L.road, nr = makeNearest();
    const cells: number[] = [];
    // how much a point belongs to a waterline (0 from `out` metres off it)
    const { lake, river, lakeHalfWidth } = this.L;
    const shoreDist = (x: number, z: number) => {
      let d = river.nearest(x, z, 40, nr) ? Math.max(0, nr.d - 10) : 1e4;
      if (lake.nearest(x, z, lakeHalfWidth + 40, nr)) d = Math.min(d, Math.abs(nr.d - lakeHalfWidth));
      return d;
    };
    const shoreK = (x: number, z: number) => 1 - smoothstep(SHORE_IN, SHORE_OUT, shoreDist(x, z));
    for (let j = 0; j < nz - 1; j++) for (let i = 0; i < nx - 1; i++) {
      const x = this.x0 + (i + 0.5) * CELL, z = this.z0 + (j + 0.5) * CELL;
      if (road.nearest(x, z, ROAD_OUT + CELL * 0.75, nr) || shoreDist(x, z) < SHORE_OUT + CELL * 0.75) { patchOf[j * nx + i] = cells.length; cells.push(j * nx + i); }
    }
    const H = new Float32Array(cells.length * SV * SV);
    cells.forEach((k, p) => {
      const i = k % nx, j = (k / nx) | 0;
      for (let v = 0; v < SV; v++) for (let u = 0; u < SV; u++) {
        const x = this.x0 + (i + u / SUB) * CELL, z = this.z0 + (j + v / SUB) * CELL;
        let h = this.triMix(this.heights, 1, 0, i, j, u / SUB, v / SUB);
        const wk = shoreK(x, z);
        if (wk > 0) h = lerp(h, this.smoothAt(i, j, u / SUB, v / SUB), wk);
        if (road.nearest(x, z, ROAD_OUT + 1, nr)) h = lerp(nr.y - ROAD_BED, h, smoothstep(ROAD_FLAT, ROAD_OUT, nr.d));
        H[(p * SV + v) * SV + u] = h;
      }
    });
    this.patchH = H;
    this.shoreK = shoreK;
  }
  private shoreK: (x: number, z: number) => number = () => 0;

  /** The coarse heights rounded off with a cubic B-spline. */
  private smoothAt(i: number, j: number, u: number, v: number) {
    const w = (t: number) => [(1 - t) ** 3 / 6, (3 * t ** 3 - 6 * t * t + 4) / 6, (-3 * t ** 3 + 3 * t * t + 3 * t + 1) / 6, t ** 3 / 6];
    const wu = w(u), wv = w(v);
    let h = 0;
    for (let b = 0; b < 4; b++) for (let a = 0; a < 4; a++) {
      h += wu[a] * wv[b] * this.heights[clamp(j + b - 1, 0, this.nz - 1) * this.nx + clamp(i + a - 1, 0, this.nx - 1)];
    }
    return h;
  }

  /** A grid value at (u, v) in cell (i, j), interpolated over the same two triangles as the mesh. */
  private triMix(a: ArrayLike<number>, size: number, c: number, i: number, j: number, u: number, v: number) {
    const k = j * this.nx + i;
    const A = a[k * size + c], B = a[(k + this.nx) * size + c], C2 = a[(k + this.nx + 1) * size + c], D = a[(k + 1) * size + c];
    return u + v < 1 ? A + (D - A) * u + (B - A) * v : C2 + (B - C2) * (1 - u) + (D - C2) * (1 - v);
  }

  private makeTextures(colors: Float32Array, sun: Float32Array) {
    const { nx, nz } = this;
    const lin = (t: THREE.DataTexture) => {
      t.magFilter = t.minFilter = THREE.LinearFilter;
      t.generateMipmaps = false;
      t.needsUpdate = true;
      return t;
    };
    this.heightTex = new THREE.DataTexture(this.heights, nx, nz, THREE.RedFormat, THREE.FloatType);
    this.heightTex.needsUpdate = true;
    this.patchTex = new THREE.DataTexture(Float32Array.from(this.patchOf), nx, nz, THREE.RedFormat, THREE.FloatType);
    this.patchTex.needsUpdate = true;
    // the fine patches, tiled PATCH_COLS across
    const n = this.patchH.length / (SV * SV), w = PATCH_COLS * SV, rows = Math.max(1, Math.ceil(n / PATCH_COLS));
    const pd = new Float32Array(w * rows * SV);
    for (let p = 0; p < n; p++) for (let v = 0; v < SV; v++) for (let u = 0; u < SV; u++) {
      pd[(((p / PATCH_COLS) | 0) * SV + v) * w + (p % PATCH_COLS) * SV + u] = this.patchH[(p * SV + v) * SV + u];
    }
    this.patchHTex = new THREE.DataTexture(pd, w, rows * SV, THREE.RedFormat, THREE.FloatType);
    this.patchHTex.needsUpdate = true;
    this.coverTex = lin(new THREE.DataTexture(this.cover, nx, nz, THREE.RGBAFormat));
    const gd = new Uint8Array(nx * nz * 4);
    for (let k = 0; k < nx * nz; k++) {
      for (let c = 0; c < 3; c++) gd[k * 4 + c] = Math.min(255, Math.round(colors[k * 3 + c] * 255));
      gd[k * 4 + 3] = Math.round(sun[k] * 255);
    }
    this.groundTex = lin(new THREE.DataTexture(gd, nx, nz, THREE.RGBAFormat));
  }

  private computeNormals(): Float32Array {
    const { nx, nz, heights: H } = this;
    const out = new Float32Array(nx * nz * 3);
    for (let j = 0; j < nz; j++) {
      for (let i = 0; i < nx; i++) {
        const hl = H[j * nx + Math.max(0, i - 1)], hr = H[j * nx + Math.min(nx - 1, i + 1)];
        const hd = H[Math.max(0, j - 1) * nx + i], hu = H[Math.min(nz - 1, j + 1) * nx + i];
        const x = hl - hr, y = 2 * CELL, z = hd - hu;
        const l = Math.hypot(x, y, z);
        const k = (j * nx + i) * 3;
        out[k] = x / l; out[k + 1] = y / l; out[k + 2] = z / l;
      }
    }
    return out;
  }

  private computeColors(
    N: Float32Array, dRoad: Float32Array, dRiver: Float32Array, dLake: Float32Array,
    noise: Simplex2, noise2: Simplex2,
  ): Float32Array {
    const { nx, nz, heights: H, L } = this;
    const out = new Float32Array(nx * nz * 3);
    const cover = (this.cover = new Uint8Array(nx * nz * 4));
    const c = new THREE.Color(), t1 = new THREE.Color(), t2 = new THREE.Color();
    for (let j = 0; j < nz; j++) {
      for (let i = 0; i < nx; i++) {
        const k = j * nx + i;
        const x = this.x0 + i * CELL, z = this.z0 + j * CELL;
        const h = H[k];
        const ny = N[k * 3 + 1], nzn = N[k * 3 + 2];
        const slope = 1 - ny;

        // rock hue changes mountain to mountain: ochre, rust, purple-grey, khaki
        const a = 0.5 + 0.5 * noise2.noise(x / 700, z / 700);
        const a2 = 0.5 + 0.5 * noise2.noise(x / 520 + 40, z / 520);
        const bb = 0.5 + 0.5 * noise.noise(x / 900 - 20, z / 900);
        t1.copy(PAL.ochre).lerp(PAL.rust, smoothstep(0.35, 0.75, a));
        t2.copy(PAL.purple).lerp(PAL.khaki, smoothstep(0.3, 0.7, a2));
        c.copy(t1).lerp(t2, smoothstep(0.35, 0.7, bb));
        // and some whole ranges are darker, a brown-grey granite (the near ranges at Pangong, the Chang La flanks)
        const dk = smoothstep(0.58, 0.82, 0.5 + 0.5 * noise2.noise(x / 1300 + 11, z / 1300 - 4));
        c.lerp(PAL.dark, dk * 0.65);

        // gentle ground is pale scree and gravel, steep ground is dark rock
        c.lerp(PAL.floor, (1 - smoothstep(0.05, 0.22, slope)) * 0.85);
        // scree fans: the mid slopes below the crags are pale loose talus, the classic Ladakh skirt
        // (the same rock as above them, broken up and paler)
        c.multiplyScalar(1 + 0.14 * smoothstep(0.1, 0.2, slope) * (1 - smoothstep(0.3, 0.46, slope)));
        c.lerp(PAL.rock, smoothstep(0.45, 0.75, slope) * 0.6);
        // up high the ground is frost-shattered grey-brown scree, not the valleys' sandy gravel (Chang La)
        c.lerp(PAL.scree, smoothstep(135, 180, h) * 0.6);
        const fine = noise.noise(x / 40, z / 40) * 0.06;
        c.multiplyScalar(1 + fine);

        // snow on the high tops, lower on north faces
        const line = 205 + 18 * noise.noise(x / 300, z / 300) + 22 * nzn;
        const snow = smoothstep(line, line + 16, h) * (1 - smoothstep(0.5, 0.75, slope));
        c.lerp(PAL.snow, snow);

        // green: village fields (a patchwork, drawn in the shader) and grassy Indus banks
        let field = 0;
        for (const v of L.villages) {
          if (!v.green) continue;
          const dv = Math.hypot(x - v.x, z - v.z);
          field = Math.max(field, 1 - smoothstep(v.r * 0.9, v.r * 1.9 + 20 * noise.noise(x / 50, z / 50), dv));
        }
        let meadow = 1 - smoothstep(14, 46 + 14 * noise.noise(x / 60, z / 60), dRiver[k]);
        const flat = 1 - smoothstep(0.08, 0.18, slope);
        const offRoad = smoothstep(9, 15, dRoad[k]);
        field *= flat * offRoad;
        meadow *= flat * offRoad * (1 - field) * smoothstep(10, 14, dRiver[k]);
        if (field > 0.01) c.lerp(FIELD_BASE, field);
        if (meadow > 0.01) {
          t1.copy(PAL.meadow).lerp(PAL.field3, smoothstep(0.2, 0.8, noise.noise(x / 35, z / 35) * 0.5 + 0.5) * 0.35);
          c.lerp(t1, meadow);
        }

        // lake meadows near the shore
        const ld = dLake[k];
        if (ld < 60) {
          const mead = (1 - smoothstep(6, 45, ld)) * smoothstep(0, 6, ld) * smoothstep(0.1, 0.5, noise.noise(x / 45, z / 45) + 0.4) * (1 - smoothstep(0.05, 0.14, slope));
          c.lerp(PAL.meadow, mead * 0.9);
          meadow = Math.max(meadow, mead * 0.8);
          c.lerp(PAL.shore, (1 - smoothstep(0, 7, Math.abs(ld - 1))) * 0.85);
          c.lerp(PAL.lakeBed, 1 - smoothstep(-8, -2, ld));
        }
        c.lerp(PAL.riverBed, 1 - smoothstep(8, 13, dRiver[k]));
        c.lerp(PAL.shoulder, (1 - smoothstep(7, 13, dRoad[k])) * 0.9);

        // what grows and lies on the ground here (drawn near the camera by the ground cover)
        const dr = dRoad[k];
        const wet = smoothstep(8, 11, dRiver[k]) * smoothstep(-1, 2, ld);
        const bare = (1 - field) * (1 - meadow) * (1 - snow) * wet;
        const tufts = bare * (1 - smoothstep(0.22, 0.45, slope)) * smoothstep(ROAD_HALF + 1.5, ROAD_HALF + 5, dr)
          * (1 - smoothstep(170, 225, h)) * smoothstep(-0.2, 0.4, noise.noise(x / 70 + 9, z / 70));
        const peb = (1 - field * 0.9) * (1 - snow) * smoothstep(-1, 1, ld) * smoothstep(ROAD_HALF + 0.3, ROAD_HALF + 1.2, dr)
          * (1 - smoothstep(0.5, 0.8, slope)) * (0.45 + 0.55 * (1 - smoothstep(8, 16, dr)) + 0.5 * (1 - smoothstep(9, 14, dRiver[k])));
        cover[k * 4] = Math.round(field * 255);
        cover[k * 4 + 1] = Math.round(Math.min(1, meadow) * 255);
        cover[k * 4 + 2] = Math.round(clamp(tufts, 0, 1) * 255);
        cover[k * 4 + 3] = Math.round(clamp(peb, 0, 1) * 255);

        out[k * 3] = c.r; out[k * 3 + 1] = c.g; out[k * 3 + 2] = c.b;
      }
    }
    // cavity darkening: valleys and gullies a little darker than ridges
    const ao = new Float32Array(nx * nz);
    const R = 3;
    for (let j = 0; j < nz; j++) {
      for (let i = 0; i < nx; i++) {
        let sum = 0, n = 0;
        for (let dj = -R; dj <= R; dj += R) for (let di = -R; di <= R; di += R) {
          const ii = clamp(i + di, 0, nx - 1), jj = clamp(j + dj, 0, nz - 1);
          sum += H[jj * nx + ii]; n++;
        }
        ao[j * nx + i] = clamp(1 - ((sum / n) - H[j * nx + i]) / 40, 0.72, 1.06);
      }
    }
    for (let k = 0; k < nx * nz; k++) {
      out[k * 3] *= ao[k]; out[k * 3 + 1] *= ao[k]; out[k * 3 + 2] *= ao[k];
    }
    return out;
  }

  /** March towards the sun across the heightfield: soft, long mountain shadows. */
  private bakeSun(): Float32Array {
    const { nx, nz } = this;
    const out = new Float32Array(nx * nz);
    const hx = SUN_DIR.x, hz = SUN_DIR.z;
    const hl = Math.hypot(hx, hz);
    const dx = hx / hl, dz = hz / hl;
    const rise = SUN_DIR.y / hl;
    for (let j = 0; j < nz; j++) {
      for (let i = 0; i < nx; i++) {
        const x = this.x0 + i * CELL, z = this.z0 + j * CELL;
        const h0 = this.heights[j * nx + i] + 0.6;
        let vis = 1;
        let t = 6;
        while (t < 2200 && vis > 0) {
          const th = this.heightAt(x + dx * t, z + dz * t);
          const ray = h0 + t * rise;
          vis = Math.min(vis, clamp(0.5 + (ray - th) / (0.05 * t + 2), 0, 1));
          if (ray > 330) break;
          t *= 1.13;
        }
        out[j * nx + i] = vis;
      }
    }
    // soften
    const tmp = new Float32Array(out);
    for (let j = 1; j < nz - 1; j++) {
      for (let i = 1; i < nx - 1; i++) {
        let s = 0;
        for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) s += tmp[(j + dj) * nx + i + di];
        out[j * nx + i] = s / 9;
      }
    }
    return out;
  }

  private buildChunks(N: Float32Array, Cc: Float32Array, sun: Float32Array) {
    const { nx, nz, patchOf } = this;
    const nr = makeNearest();
    for (let cj = 0; cj < nz - 1; cj += CHUNK) {
      for (let ci = 0; ci < nx - 1; ci += CHUNK) {
        const w = Math.min(CHUNK, nx - 1 - ci) + 1;
        const d = Math.min(CHUNK, nz - 1 - cj) + 1;
        const fine: number[] = [];
        for (let j = 0; j < d - 1; j++) for (let i = 0; i < w - 1; i++) {
          const k = (cj + j) * nx + ci + i;
          if (patchOf[k] >= 0) fine.push(k);
        }
        const nv = w * d + fine.length * SV * SV;
        const pos = new Float32Array(nv * 3);
        const nor = new Float32Array(nv * 3);
        const col = new Float32Array(nv * 3);
        const sv = new Float32Array(nv);
        const cv = new Float32Array(nv * 2);
        for (let j = 0; j < d; j++) {
          for (let i = 0; i < w; i++) {
            const g = (cj + j) * nx + ci + i;
            const l = j * w + i;
            pos[l * 3] = this.x0 + (ci + i) * CELL;
            pos[l * 3 + 1] = this.heights[g];
            pos[l * 3 + 2] = this.z0 + (cj + j) * CELL;
            for (let c = 0; c < 3; c++) { nor[l * 3 + c] = N[g * 3 + c]; col[l * 3 + c] = Cc[g * 3 + c]; }
            sv[l] = sun[g];
            cv[l * 2] = this.cover[g * 4] / 255;
            cv[l * 2 + 1] = this.cover[g * 4 + 1] / 255;
          }
        }
        const idx = new Uint32Array(((w - 1) * (d - 1) - fine.length + fine.length * SUB * SUB) * 6);
        let p = 0;
        const quad = (a: number, row: number) => {
          // must match heightAt's split: (a,b,d) and (b,c,d)
          const bq = a + row, cq = a + row + 1, dq = a + 1;
          idx[p++] = a; idx[p++] = bq; idx[p++] = dq;
          idx[p++] = bq; idx[p++] = cq; idx[p++] = dq;
        };
        for (let j = 0; j < d - 1; j++) for (let i = 0; i < w - 1; i++) {
          if (patchOf[(cj + j) * nx + ci + i] < 0) quad(j * w + i, w);
        }
        // the 2 m ground along the road
        let l = w * d;
        for (const k of fine) {
          const i = k % nx, j = (k / nx) | 0, h0 = patchOf[k] * SV * SV, l0 = l;
          for (let v = 0; v < SV; v++) for (let u = 0; u < SV; u++, l++) {
            const fu = u / SUB, fv = v / SUB;
            const x = this.x0 + (i + fu) * CELL, z = this.z0 + (j + fv) * CELL;
            pos[l * 3] = x; pos[l * 3 + 1] = this.patchH[h0 + v * SV + u]; pos[l * 3 + 2] = z;
            // its own slope near the road, turning into the coarse grid's where they join
            const near = Math.max(this.L.road.nearest(x, z, ROAD_OUT + 1, nr) ? 1 - smoothstep(ROAD_OUT - 4, ROAD_OUT, nr.d) : 0, this.shoreK(x, z));
            const e = CELL / SUB;
            let ax = 0, ay = 1, az = 0;
            if (near > 0) {
              ax = this.heightAt(x - e, z) - this.heightAt(x + e, z); ay = 2 * e; az = this.heightAt(x, z - e) - this.heightAt(x, z + e);
              const m = Math.hypot(ax, ay, az);
              ax /= m; ay /= m; az /= m;
            }
            nor[l * 3] = lerp(this.triMix(N, 3, 0, i, j, fu, fv), ax, near);
            nor[l * 3 + 1] = lerp(this.triMix(N, 3, 1, i, j, fu, fv), ay, near);
            nor[l * 3 + 2] = lerp(this.triMix(N, 3, 2, i, j, fu, fv), az, near);
            for (let c = 0; c < 3; c++) col[l * 3 + c] = this.triMix(Cc, 3, c, i, j, fu, fv);
            sv[l] = this.triMix(sun, 1, 0, i, j, fu, fv);
            cv[l * 2] = this.triMix(this.cover, 4, 0, i, j, fu, fv) / 255;
            cv[l * 2 + 1] = this.triMix(this.cover, 4, 1, i, j, fu, fv) / 255;
          }
          for (let v = 0; v < SUB; v++) for (let u = 0; u < SUB; u++) quad(l0 + v * SV + u, SV);
        }
        const geo = new THREE.BufferGeometry();
        geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
        geo.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
        geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
        geo.setAttribute('sunVis', new THREE.BufferAttribute(sv, 1));
        geo.setAttribute('cover', new THREE.BufferAttribute(cv, 2));
        geo.setIndex(new THREE.BufferAttribute(idx, 1));
        geo.computeBoundingSphere();
        geo.computeBoundingBox();
        const mesh = new THREE.Mesh(geo, this.material);
        mesh.receiveShadow = true;
        mesh.matrixAutoUpdate = false;
        this.group.add(mesh);
      }
    }
  }

  /** Height of the rendered surface (same triangle split as the mesh). */
  heightAt(x: number, z: number): number {
    const fx = clamp((x - this.x0) / CELL, 0, this.nx - 1.001);
    const fz = clamp((z - this.z0) / CELL, 0, this.nz - 1.001);
    const i = Math.floor(fx), j = Math.floor(fz);
    let u = fx - i, v = fz - j;
    const nx = this.nx, patch = this.patchOf[j * nx + i];
    if (patch >= 0) {
      const P = this.patchH;
      u *= SUB; v *= SUB;
      const a = Math.min(SUB - 1, Math.floor(u)), b = Math.min(SUB - 1, Math.floor(v));
      u -= a; v -= b;
      const k = (patch * SV + b) * SV + a;
      const pa = P[k], pb = P[k + SV], pc = P[k + SV + 1], pd = P[k + 1];
      if (u + v < 1) return pa + (pd - pa) * u + (pb - pa) * v;
      return pc + (pb - pc) * (1 - u) + (pd - pc) * (1 - v);
    }
    const H = this.heights;
    const ha = H[j * nx + i], hb = H[(j + 1) * nx + i], hc = H[(j + 1) * nx + i + 1], hd = H[j * nx + i + 1];
    if (u + v < 1) return ha + (hd - ha) * u + (hb - ha) * v;
    return hc + (hb - hc) * (1 - u) + (hd - hc) * (1 - v);
  }

  slopeAt(x: number, z: number): number {
    const e = 2;
    const gx = (this.heightAt(x + e, z) - this.heightAt(x - e, z)) / (2 * e);
    const gz = (this.heightAt(x, z + e) - this.heightAt(x, z - e)) / (2 * e);
    return Math.hypot(gx, gz);
  }

  inBounds(x: number, z: number, margin = 0) {
    return x > this.x0 + margin && z > this.z0 + margin && x < this.x0 + this.width - margin && z < this.z0 + this.depth - margin;
  }

  private makeMaterial() {
    const mat = new THREE.MeshLambertMaterial({ vertexColors: true });
    if (this.low) mat.defines = { LOW: 1 };
    const noise = noiseTexture();
    mat.onBeforeCompile = (sh) => {
      sh.uniforms.tNoise = { value: noise };
      sh.uniforms.uTime = this.uniforms.uTime;
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', '#include <common>\nattribute float sunVis;\nattribute vec2 cover;\nvarying float vSunVis;\nvarying vec2 vCover;\nvarying vec3 vWPos;\nvarying vec3 vWNorm;')
        .replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\nvSunVis = sunVis;\nvCover = cover;\nvWPos = (modelMatrix * vec4(transformed, 1.0)).xyz;\nvWNorm = normal;');
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', `#include <common>
uniform sampler2D tNoise;
uniform float uTime;
varying float vSunVis;
varying vec2 vCover;
varying vec3 vWPos;
varying vec3 vWNorm;
${FIELD_GLSL}
float th(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float tn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f);
  return mix(mix(th(i), th(i+vec2(1,0)), f.x), mix(th(i+vec2(0,1)), th(i+vec2(1,1)), f.x), f.y); }
// height and its slope from the baked noise: (h, dh/du, dh/dv)
vec3 nz3(vec2 uv) { vec4 t = texture2D(tNoise, uv); return vec3(t.r, (t.g * 2.0 - 1.0) * 32.0, (t.b * 2.0 - 1.0) * 32.0); }
vec3 tN;     // the surface normal with rock detail (world)
float tH;    // detail height, 0 in the gullies .. 1 on the ribs
float tOut;  // bare rock outcrop
// Rock detail in three projections. On the steep sides the pattern is stretched downhill, which reads as
// the rills and talus chutes that score every Ladakh slope.
void octave(vec3 p, vec3 bw, float f, float A, float fade, float sv, inout vec3 dn, inout float hh, float hw) {
  vec3 t = nz3(p.xz * f);
  vec3 sx = nz3(vec2(p.z, p.y * sv) * f + 0.37);
  vec3 sz = nz3(vec2(p.x, p.y * sv) * f + 0.71);
  float k = A * f * fade;
  dn += bw.y * vec3(-t.y, 0.0, -t.z) * k;
  dn += bw.x * vec3(0.0, -sx.z * sv, -sx.y) * k;
  dn += bw.z * vec3(-sz.y, -sz.z * sv, 0.0) * k;
  hh += (bw.y * t.x + bw.x * sx.x + bw.z * sz.x) * hw * fade;
}
void terrainDetail(vec3 p, vec3 n, float dist) {
  vec3 bw = pow(abs(n), vec3(3.0));
  bw /= (bw.x + bw.y + bw.z);
  vec3 dn = vec3(0.0);
  float hh = 0.0;
  float steep = smoothstep(0.12, 0.45, 1.0 - n.y);
  float sv = mix(1.0, 0.28, steep);
  octave(p, bw, 1.0 / 210.0, 16.0, 1.0, sv, dn, hh, 0.45);
  octave(p, bw, 1.0 / 46.0, 4.2, 1.0 - smoothstep(900.0, 2200.0, dist), sv, dn, hh, 0.35);
#ifndef LOW
  octave(p, bw, 1.0 / 9.5, 0.55, 1.0 - smoothstep(60.0, 260.0, dist), sv, dn, hh, 0.2);
#endif
  tN = normalize(n + dn * mix(0.35, 1.0, smoothstep(0.03, 0.3, 1.0 - n.y)));
  tH = clamp(hh / (0.45 + 0.35 * (1.0 - smoothstep(900.0, 2200.0, dist)) + 0.0001) * 1.0, 0.0, 1.0);
  tOut = smoothstep(0.58, 0.7, texture2D(tNoise, p.xz / 330.0 + 0.5).r) * smoothstep(0.18, 0.4, 1.0 - n.y);
}`)
        .replace('#include <color_fragment>', `#include <color_fragment>
{
  vec3 n0 = normalize(vWNorm);
  float dist = length(vWPos - cameraPosition);
  terrainDetail(vWPos, n0, dist);
  float steep = smoothstep(0.25, 0.6, 1.0 - n0.y);
  float lum = dot(diffuseColor.rgb, vec3(0.299, 0.587, 0.114));
  float snowy = smoothstep(0.75, 0.88, lum);
  // strata: bands of colour across the cliffs, folded a little
  float warp = tn(vWPos.xz * 0.012) * 9.0 + tn(vWPos.xz * 0.05) * 2.0;
  // the beds dip: a gently tilted plane, not contour lines
  float bed = vWPos.y + dot(vWPos.xz, vec2(0.045, -0.03)) + warp * 1.6;
  float band = sin(bed * 0.5) * 0.5 + 0.5;
  float band2 = sin((bed + warp) * 1.7) * 0.5 + 0.5;
  vec3 strata = mix(vec3(1.0), mix(vec3(0.95, 0.94, 0.97), vec3(1.03, 1.0, 0.96), band) * (0.98 + 0.04 * band2), steep);
  diffuseColor.rgb *= mix(strata, vec3(1.0), snowy);
  // summer snow lies in the gullies and the rock ribs between them stay bare (tH: 0 gully .. 1 rib),
  // more so on the steep faces — snow on rock, not white domes
  float bare = smoothstep(0.4, 0.7, tH + 0.45 * steep - 0.12);
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.3, 0.27, 0.25), snowy * bare * 0.85);
  // gullies darker, ribs paler (on the slopes; the flats stay an even gravel); bare outcrops darker and greyer
  float slopeK = smoothstep(0.04, 0.3, 1.0 - n0.y);
  diffuseColor.rgb *= mix(mix(0.93, 1.05, tH), mix(0.74, 1.16, tH), slopeK);
  diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(0.62, 0.6, 0.62), tOut * (1.0 - snowy) * 0.8);
  // fine grain near the camera
#ifdef LOW
  float grain = tn(vWPos.xz * 1.3);
#else
  float grain = tn(vWPos.xz * 0.9) * 0.6 + tn(vWPos.xz * 3.1) * 0.4;
#endif
  diffuseColor.rgb *= 1.0 + (grain - 0.5) * 0.16 * (1.0 - smoothstep(40.0, 160.0, dist));
  // pebbles and small stones speckle the gravel flats near the camera
#ifndef LOW
  float peb = texture2D(tNoise, mat2(0.8, -0.6, 0.6, 0.8) * vWPos.xz * 0.21).r * 0.6 + texture2D(tNoise, vWPos.xz * 0.53 + 0.4).r * 0.4;
  diffuseColor.rgb *= 1.0 - smoothstep(0.62, 0.78, peb) * 0.2 * (1.0 - slopeK) * (1.0 - smoothstep(15.0, 60.0, dist));
#endif
  // village fields: each plot its own crop, rows across it, earth bunds between plots
  if (vCover.x > 0.01) {
    float edge, rows;
    vec4 plot = fieldPlot(vWPos.xz, edge, rows);
    vec3 crop = plot.rgb * (0.93 + 0.1 * sin(rows * 4.2)) * (1.0 - 0.12 * smoothstep(0.0, 0.5, plot.a) * (1.0 - smoothstep(30.0, 140.0, dist)) * grain);
    vec3 bund = vec3(0.34, 0.27, 0.19) * (0.9 + 0.2 * grain);
    crop = mix(bund, crop, smoothstep(0.35, 0.9, edge));
    vec3 base = vec3(${FIELD_BASE.r.toFixed(4)}, ${FIELD_BASE.g.toFixed(4)}, ${FIELD_BASE.b.toFixed(4)});
    // keep the ground's shading (occlusion, grain) but take the crop's colour
    vec3 L3 = vec3(0.3, 0.59, 0.11);
    vec3 tgt = crop * (dot(diffuseColor.rgb, L3) / dot(base, L3));
    diffuseColor.rgb = mix(diffuseColor.rgb, tgt, smoothstep(0.0, 0.6, vCover.x));
  }
}`)
        .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
normal = normalize((viewMatrix * vec4(tN, 0.0)).xyz);
float sunMask;
{
  // cloud shadows drifting over the mountains
  vec2 cuv = (vWPos.xz + vec2(uTime * 7.0, uTime * 2.5)) / 2600.0;
#ifdef LOW
  float cl = texture2D(tNoise, cuv).a;
#else
  float cl = texture2D(tNoise, cuv).a * 0.8 + texture2D(tNoise, cuv * 2.3 + 0.31).r * 0.2;
#endif
  float cshadow = 1.0 - 0.45 * smoothstep(0.56, 0.68, cl);
  sunMask = vSunVis * cshadow;
}`)
        // the baked ridge shade and the cloud shadows dim the sun (or moon) only, never the jeep's headlamps
        .replace('#include <lights_fragment_begin>', THREE.ShaderChunk.lights_fragment_begin.replace(
          'getDirectionalLightInfo( directionalLight, directLight );',
          'getDirectionalLightInfo( directionalLight, directLight );\n\t\tdirectLight.color *= sunMask;'))
        .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
{
  // the sky's fill reaches less into the gullies
  reflectedLight.indirectDiffuse *= 0.72 + 0.38 * tH;
}`);
    };
    return mat;
  }
}
