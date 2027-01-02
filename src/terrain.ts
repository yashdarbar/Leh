import * as THREE from 'three';
import type { Layout } from './layout';
import { ROAD_HALF } from './layout';
import { makeNearest, type Polyline } from './polyline';
import { Simplex2, smoothstep, lerp, clamp } from './noise';
import { rockMaterial } from './rock';
import { passAt, setPass, uPass } from './passair';
import type { ReliefMap } from './relief';
import { Far, FAR_CELL, FAR_PIECE } from './far';
import { noiseAt } from './noisetex';
import { erode, settle, cubicAt, type Relief } from './erode';
import { Country } from './country';
import { plotAt } from './fields';
import { Khardung } from './khardung';
import { Cutting } from './cutting';
import { Riverland } from './riverland';
import { Crown } from './crown';
import { findTops, type Top } from './peaks';
import { roundHills } from './knolls';
import { carve, fineHeights } from './carving';
import { Closeup } from './closeup';
import type { Land } from './landfile';
import { atOnce, breath, gently, late, type Steps } from './breath';

const CELL = 8;
const CHUNK = 40;
// The banks of the river and the lake shore are cut finer too, and rounded, so the waterline is a curve.
// Along the road the 8 m cells are cut into 2 m ones, so the ground can lie flat under the tarmac and fall away
// right beside it (an 8 m triangle on a slope would cut through a 7 m road). By ROAD_OUT metres from the road the
// fine ground has met the coarse grid, so the two join without a gap.
const SUB = 4;
const SV = SUB + 1;
/** The ground with fewer triangles from a distance on (m): what may be off in height (a pixel or two there), and the
 *  biggest square of cells that may become one. */
interface Lod { from: number; height: number; max: number }
const LODS: Lod[] = [
  { from: 150, height: 0.25, max: 4 },
  { from: 320, height: 0.4, max: 8 },
  { from: 650, height: 0.8, max: 8 },
  { from: 1300, height: 1.7, max: 16 },
];
/** the screen they are made for: so many pixels high; and as far as shadows are drawn, and a little (m) */
const FULL = 1500, SHADED = 75;
const ROAD_FLAT = 5.8;
const ROAD_OUT = 15;
const ROAD_BED = 0.14; // how far the ground lies under the road's centreline height
const SHORE_IN = 8, SHORE_OUT = 16; // metres from the waterline
const PATCH_COLS = 256;

/** a piece of the land, CHUNK cells square: what is drawn of it (from near, and from further and further off), once it is made;
 *  its box; and which cells of the grid it is, `fine` those with 2 m ground */
interface Piece { mesh: THREE.Mesh; geos: THREE.BufferGeometry[]; /** the same without all that the tiles near the camera draw (closeup.ts) */ rest: THREE.BufferGeometry[]; box: THREE.Box3; ci: number; cj: number; w: number; d: number; fine: number[] }
const VIEW = new THREE.Frustum(), PV = new THREE.Matrix4(), ONE = new THREE.Vector3(1, 1, 1), TALL = new THREE.Box3(), LOW = new THREE.Vector3(), HIGH = new THREE.Vector3();

const C = (hex: number) => new THREE.Color(hex);
const PAL = {
  // (the mountains' own colours, place by place, are in country.ts)
  gravel: C(0xafa089),
  floor: C(0xbcab8e),
  scree: C(0x8b8176),
  snow: C(0xf3f6fa),
  // round the fields: the bare earth between them, with dry grass in it; and the river banks and lake meadows, damp and dry
  fallow: C(0x9c8d6c),
  meadow: C(0x7f8560),
  hay: C(0xa39a6c),
  shore: C(0xd9cfb8),
  lakeBed: C(0xcfc6ad),
  riverBed: C(0x9a968a),
  shoulder: C(0xa3967f),
  // the valley floors: grey gravel, sand off the red hills
  grey: C(0x958e84),
  rusty: C(0xb08e6c),
};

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

/** GLSL twin of Terrain.heightAt; needs tHeight, tPatch, tPatchH (height, distance to the road) and uGrid (x0, z0, nx, nz). */
export const GROUND_H_GLSL = /* glsl */ `
uniform highp sampler2D tPatch;
uniform highp sampler2D tPatchH;
float triH(vec4 h, vec2 u) {
  if (u.x + u.y < 1.0) return h.x + (h.w - h.x) * u.x + (h.y - h.x) * u.y;
  return h.z + (h.y - h.z) * (1.0 - u.x) + (h.w - h.z) * (1.0 - u.y);
}
vec2 triH2(vec2 a, vec2 b, vec2 c, vec2 d, vec2 u) { return u.x + u.y < 1.0 ? a + (d - a) * u.x + (b - a) * u.y : c + (b - c) * (1.0 - u.x) + (d - c) * (1.0 - u.y); }
vec4 quadH(highp sampler2D t, ivec2 i) {
  return vec4(texelFetch(t, i, 0).r, texelFetch(t, i + ivec2(0, 1), 0).r, texelFetch(t, i + ivec2(1, 1), 0).r, texelFetch(t, i + ivec2(1, 0), 0).r);
}
// the ground's height, and how far it is to the middle of the road (99 if the road isn't near)
vec2 groundRoad(vec2 xz) {
  vec2 f = clamp((xz - uGrid.xy) / ${CELL.toFixed(1)}, vec2(0.0), uGrid.zw - 1.001);
  ivec2 i = ivec2(floor(f));
  vec2 u = f - vec2(i);
  int p = int(texelFetch(tPatch, i, 0).r);
  if (p < 0) return vec2(triH(quadH(tHeight, i), u), 99.0);
  u *= ${SUB.toFixed(1)};
  ivec2 a = min(ivec2(u), ivec2(${SUB - 1}));
  ivec2 q = ivec2(p % ${PATCH_COLS}, p / ${PATCH_COLS}) * ${SV} + a;
  return triH2(texelFetch(tPatchH, q, 0).rg, texelFetch(tPatchH, q + ivec2(0, 1), 0).rg, texelFetch(tPatchH, q + ivec2(1, 1), 0).rg, texelFetch(tPatchH, q + ivec2(1, 0), 0).rg, u - vec2(a));
}
float groundH(vec2 xz) { return groundRoad(xz).x; }
`;

/** the points of a grid (w by d, its first at ox, oz) that lie in a box */
const within = (b: Cutting['box'], w: number, d: number, cell: number, ox: number, oz: number) => ({
  i0: Math.max(0, Math.floor((b.x0 - ox) / cell)), j0: Math.max(0, Math.floor((b.z0 - oz) / cell)), i1: Math.min(w - 1, Math.ceil((b.x1 - ox) / cell)), j1: Math.min(d - 1, Math.ceil((b.z1 - oz) / cell)),
});

/** the ground's heights: the grid's, which fine patch covers a cell of it (-1: none), and the patches' own */
export interface Surface { readonly heights: Float32Array; readonly patchOf: Int32Array; readonly patchH: Float32Array }

export class Terrain implements Surface {
  readonly nx: number;
  readonly nz: number;
  readonly x0: number;
  readonly z0: number;
  readonly heights: Float32Array;
  /** the lie of the land: the same before the gullies were cut into it (carving.ts). The light, the colours and where things stand
   *  go by this one; what stands there stands on the other */
  broad!: Float32Array<ArrayBuffer>;
  lie!: Surface;
  /** the real ground's heights, every 4 m; and where it is round between its points (1): not at the edge of a patch, which is straight */
  private fine!: Float32Array<ArrayBuffer>;
  private round!: Uint8Array;
  private detailed!: Int8Array<ArrayBuffer>;
  private close!: Closeup;
  /** how much of each grid point is field, as on its mesh */
  private sown!: Uint8Array;
  /** per grid cell: which fine patch covers it (-1: none), and the patches' heights, SV x SV each */
  readonly patchOf: Int32Array;
  patchH = new Float32Array(0);
  /** how far each of those points is from the middle of the road */
  private patchR = new Float32Array(0);
  patchTex!: THREE.DataTexture;
  patchHTex!: THREE.DataTexture;
  readonly group = new THREE.Group();
  /** the mountains under the road from Leh to Khardung La, set down on the finished land; and the land as it lay before that.
   *  What is dealt out over the whole map by chance goes by the latter, so that they change nothing anywhere else. */
  readonly khardung: Khardung;
  /** and the valley of the road from Upshi to the lake, opened through the mountains the same way */
  readonly riverland: Riverland;
  /** the roads cut into the finished land: that one, then every branch (roads.ts) */
  readonly cuttings: Cutting[];
  before!: Surface & { readonly beds: Float32Array };
  /** the summits worth a climb (peaks.ts), and the level places on them */
  tops: Top[] = [];
  crowns: Crown[] = [];
  /** the ranges beyond the map */
  far!: Far;
  readonly material: THREE.MeshLambertMaterial;
  readonly farMaterial: THREE.MeshLambertMaterial;
  /** the far ranges under the jeep, when it has gone out past the map */
  readonly roamMaterial: THREE.MeshLambertMaterial;
  private farPieces: THREE.Mesh[] = [];
  private frames = 0;
  /** the map's ground from some way off: its slope and colour from textures */
  readonly gridMaterial: THREE.MeshLambertMaterial;
  private gridU = { slope: { value: null as THREE.Texture | null }, ground: { value: null as THREE.Texture | null }, box: { value: new THREE.Vector4() } };
  /** where the fields are, for the shaders that draw them (fields.ts) */
  readonly fields = { cover: { value: null as THREE.Texture | null }, box: this.gridU.box };
  /** the fine relief of the map and of the far ranges (relief.ts), baked once there is a renderer */
  readonly relief: { value: ReliefMap | null } = { value: null };
  readonly rubble: { value: THREE.Texture | null } = { value: null };
  /** and how the mountains' sides look from the air: scree, and rock breaking through it */
  readonly slopes: { value: THREE.Texture | null } = { value: null };
  readonly crags: { value: THREE.Texture | null } = { value: null };
  readonly farRelief: { value: ReliefMap | null } = { value: null };
  /** per grid point: field, meadow, dry tufts, pebbles (0..255) */
  cover!: Uint8Array;
  /** what kind of mountains stand where */
  readonly kind: Country;
  /** per grid point: cragginess (0..1), and how deep the gullies are cut (1: middling) */
  crag!: Float32Array;
  /** grid textures for things placed on the GPU (ground cover): height, cover, ground colour */
  heightTex!: THREE.DataTexture;
  coverTex!: THREE.DataTexture;
  groundTex!: THREE.DataTexture;

  constructor(private L: Layout, private low = false) {
    const b = L.bounds;
    this.x0 = b.x0;
    this.z0 = b.z0;
    // (a whole number of the far ranges' 40 m cells, and an even number of its own)
    this.nx = Math.ceil((b.x1 - b.x0) / CELL / 10) * 10 + 1;
    this.nz = Math.ceil((b.z1 - b.z0) / CELL / 10) * 10 + 1;
    this.heights = new Float32Array(this.nx * this.nz);
    setPass(L.road.at(L.sChangLa), L.side.road.at(L.side.sTop));
    this.khardung = new Khardung(L);
    this.riverland = new Riverland(L);
    this.cuttings = [this.khardung.cutting, ...L.roads.branches.map((b) => new Cutting(b.road, b.bench && ((s, side) => b.bench!(s - b.road.start, side)), b.span && [b.road.start + b.span[0], b.road.start + b.span[1]], b.yards))];
    this.patchOf = new Int32Array(this.nx * this.nz).fill(-1);
    // (out to the horizon: the far ranges end 7.2 km past the map)
    this.kind = new Country(L, this.x0 - 7300, this.z0 - 7300, this.x0 + this.width + 7300, this.z0 + this.depth + 7300);
    const country = this.kind.textures();
    this.material = rockMaterial({ low, far: false, country, relief: this.relief, rubble: this.rubble, slopes: this.slopes, crags: this.crags, fields: this.fields });
    this.gridMaterial = rockMaterial({ low, far: false, country, grid: this.gridU, relief: this.relief, rubble: this.rubble, slopes: this.slopes, crags: this.crags, fields: this.fields });
    this.farMaterial = rockMaterial({ low, far: true, country, relief: this.farRelief, rubble: this.rubble, slopes: this.slopes, crags: this.crags, fields: this.fields });
    this.roamMaterial = rockMaterial({ low, far: true, close: true, country, relief: this.farRelief, rubble: this.rubble, slopes: this.slopes, crags: this.crags, fields: this.fields });
  }

  get width() { return (this.nx - 1) * CELL; }
  get depth() { return (this.nz - 1) * CELL; }

  /** land: as it was worked out before (landfile.ts), or null: then it is worked out here, which takes many times as long */
  async build(land: Land | null = null) {
    await gently(this.kind.fill());
    const { dRoad, dRiver, dLake } = land ? this.take(land) : this.shape(), noise = new Simplex2(1234), noise2 = new Simplex2(98);
    await breath();
    this.cutGullies();
    await breath();
    const normals = this.computeNormals();
    const colors = await this.computeColors(normals, dRoad, dRiver, dLake, noise, noise2);
    this.cutUp(normals, colors);
    this.close = new Closeup(this, this.low);
    await breath();
    await this.buildFar(noise, noise2);
    this.makeTextures(colors, normals);
    await breath();
  }

  /** The land as it was worked out before. */
  private take(l: Land): Land {
    this.heights.set(l.heights); this.patchOf.set(l.patchOf); this.detailed = l.detail;
    this.patchH = l.patchH; this.patchR = l.patchR;
    this.before = l.before;
    this.floors = l.floors;
    this.far = new Far(this.x0, this.z0, ((this.nx - 1) * CELL) / FAR_CELL, ((this.nz - 1) * CELL) / FAR_CELL, l.far);
    this.movedBy(l.moved);
    this.tops = l.tops; this.crowns = l.crowns.map(Crown.from);
    this.L.ford.dip(this.L.road, this.L.line);
    return l;
  }

  /** where the valley from Upshi to the lake has moved the ground (1), for the map's points in its box */
  private movedBy(by: Uint8Array<ArrayBuffer>) {
    const { riverland: V } = this, at = within(V.box, this.nx, this.nz, CELL, this.x0, this.z0), wide = at.i1 - at.i0 + 1;
    V.movedAt = by;
    V.moved = (px, pz) => {
      const i = Math.round((px - this.x0) / CELL), j = Math.round((pz - this.z0) / CELL);
      return i >= at.i0 && i <= at.i1 && j >= at.j0 && j <= at.j1 && by[(j - at.j0) * wide + i - at.i0] > 0;
    };
  }

  /** Work the land out: the whole of its shape, and how far each point of it is from the road and the water. It changes the
   *  road too, where the stream runs over it. Long: a browser only does it if the finished land hasn't come. */
  shape(): Land {
    const { L, nx, nz } = this;
    atOnce(this.kind.fill());
    const N = nx * nz;
    const noise = new Simplex2(1234);
    const noise2 = new Simplex2(98);
    const H = this.heights;
    const dRoad = new Float32Array(N);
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

    // pass 1: the valley floors, and how far up the mountains' flank each point lies (0 on the floor .. 1)
    const floorH = new Float32Array(N);
    const ramp = new Float32Array(N);
    const roadY = new Float32Array(N);
    // where two legs of a hairpin run side by side: the other leg's height, and how much
    // a point lies between the two (0 = beside one leg only, 1 = squarely between them)
    const road2Y = new Float32Array(N);
    const road2W = new Float32Array(N);
    const nr2 = makeNearest(), qa = [0, 0, 0, 0, 0], qb = [0, 0, 0, 0, 0];
    const RS = L.road.s;
    const baseAt = (x: number, z: number) => {
      let ws = 0, wy = 0;
      for (let m = 0; m < bx.length; m++) {
        const dx = bx[m] - x, dz = bz[m] - z;
        const q = dx * dx + dz * dz + 22500;
        const w = 1 / (q * q);
        ws += w; wy += w * by[m];
      }
      return wy / ws;
    };
    for (let j = 0; j < nz; j++) {
      for (let i = 0; i < nx; i++) {
        const k = j * nx + i;
        const x = this.x0 + i * CELL;
        const z = this.z0 + j * CELL;

        const found = L.road.nearest(x, z, 320, nr);
        const d = found ? nr.d : 1e4;
        const W = (found ? L.valleyWidth(nr.s) : 120) * this.kind.get('wide', x, z);
        const near = found ? smoothstep(20, 300, d) : 1;
        const base = near < 1 ? lerp(nr.y, near > 0 ? baseAt(x, z) : 0, near) : baseAt(x, z);

        // valley floor: alluvial fans rising gently away from the road
        floorH[k] = base
          + noise.fbm(x / 90, z / 90, 3) * 3 * smoothstep(12, 50, d) + noise2.noise(x / 37, z / 37) * 0.8 * smoothstep(14, 45, d)
          + Math.min(d, W) * 0.05;

        let r = smoothstep(W * 0.36, W * 1.15, d);
        let ld = 1e4, rd = 1e4;
        if (L.lake.nearest(x, z, 420, nl)) ld = nl.d - L.lakeHalfWidth;
        if (L.river.nearest(x, z, 260, nv)) rd = nv.d;
        if (ld < 110) { r *= smoothstep(18, 80, ld); floorH[k] = lerp(L.lakeLevel + 1.5, floorH[k], smoothstep(0, 110, ld)); }
        if (rd < 90) { r *= smoothstep(24, 70, rd); floorH[k] = lerp(nv.y + 1.5, floorH[k], smoothstep(10, 90, rd)); }
        ramp[k] = r;
        dRiver[k] = rd;
        dLake[k] = ld;
        dRoad[k] = d;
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

    // the mountains (erode.ts): how high the country stands and how steep its rock holds are the place's own
    // (country.ts), and change a little from range to range. First the whole land out to the horizon on a coarse grid,
    // then the map itself, finer and finer, starting from what the coarser one found.
    const ukAt = (x: number, z: number) => 34 * this.kind.get('high', x, z) * (0.72 + 0.56 * smoothstep(-0.6, 0.6, noise2.noise(x / 1500, z / 1500)));
    const talusAt = (x: number, z: number) => this.kind.get('steep', x, z) * (0.88 + 0.22 * smoothstep(-0.6, 0.6, noise2.noise(x / 1250 + 31, z / 1250)) + 0.1 * noise.noise(x / 210, z / 210));
    const F = FAR_CELL / CELL;
    const far = (this.far = new Far(this.x0, this.z0, (nx - 1) / F, (nz - 1) / F,
      { baseAt, floor: (i, j) => { const k = j * F * nx + i * F; return { h: floorH[k], ramp: ramp[k] }; }, ukAt, talusAt }));
    const level = (step: number, from: Relief | null): Relief => {
      const mx = (nx - 1) / step + 1, mz = (nz - 1) / step + 1, M = mx * mz;
      const g: Relief = { nx: mx, nz: mz, cell: CELL * step, h: new Float32Array(M), fixed: new Uint8Array(M), uk: new Float32Array(M), talus: new Float32Array(M) };
      for (let j = 0; j < mz; j++) for (let i = 0; i < mx; i++) {
        const q = j * mx + i, k = j * step * nx + i * step;
        const x = this.x0 + i * step * CELL, z = this.z0 + j * step * CELL;
        const rim = i === 0 || j === 0 || i === mx - 1 || j === mz - 1;
        const r = ramp[k];
        g.uk[q] = ukAt(x, z) * (0.25 + 0.75 * r);
        g.talus[q] = talusAt(x, z) * (0.1 + 0.9 * r) + 0.05 * noise.noise(x / 47, z / 47) * r;
        g.fixed[q] = rim || r <= 0 ? 1 : 0;
        g.h[q] = rim ? far.linear(x, z) : r <= 0 ? floorH[k]
          : Math.max(floorH[k], from ? cubicAt(from.h, from.nx, from.nz, i / 2, j / 2) : far.cubic(x, z)) + noise.noise(x / (22 * step), z / (22 * step)) * 1.6 * step * r;
      }
      return g;
    };
    const mid = level(2, null);
    erode(mid, 14);
    const fine = level(1, mid);
    erode(fine, 6);
    settle(fine, 2);
    const mount = fine.h;
    // some country is worn round, by frost and its own rubble (Chang La)
    const worn = mount.slice();
    blur(worn, nx, nz, 4, 2);
    for (let k = 0; k < N; k++) if (ramp[k] > 0) {
      const w = this.kind.get('round', this.x0 + (k % nx) * CELL, this.z0 + ((k / nx) | 0) * CELL) * smoothstep(0, 0.4, ramp[k]);
      if (w > 0.01) mount[k] = lerp(mount[k], worn[k], w);
    }
    // the hardest ranges don't weather to smooth faces: they stand in broken crags
    for (let j = 1; j < nz - 1; j++) for (let i = 1; i < nx - 1; i++) {
      const k = j * nx + i, x = this.x0 + i * CELL, z = this.z0 + j * CELL;
      if (ramp[k] < 0.3) continue;
      const c = this.cragAt(x, z, noise2) * smoothstep(0.3, 0.9, ramp[k]) * smoothstep(8, 50, mount[k] - floorH[k]);
      if (c > 0.01) mount[k] += (noise.ridged(x / 88, z / 88, 3) - 0.42) * this.kind.get('tooth', x, z) * c;
    }

    // pass 2: put it together, then carve hills, lake, river and road bed
    for (let j = 0; j < nz; j++) {
      for (let i = 0; i < nx; i++) {
        const k = j * nx + i;
        const x = this.x0 + i * CELL;
        const z = this.z0 + j * CELL;
        const d = dRoad[k];
        const ry = roadY[k];
        let h = mount[k];

        // hills under landmarks, flat-topped
        for (const hl of hills) {
          const hx = x - hl.x, hz = z - hl.z;
          if (hx * hx + hz * hz > hl.r * hl.r * 2.3) continue;
          const dh = Math.hypot(hx, hz) / hl.r;
          if (dh < 1.5) {
            const bump = hl.base + hl.h * (1 - smoothstep(0.25, 1.6, dh)) + noise.noise(x / 30, z / 30) * 1.5 * smoothstep(0.3, 1, dh);
            const t = smoothstep(1.5, 1.0, dh) * smoothstep(24, 45, d);
            h = Math.max(h, lerp(h, bump, t));
          }
        }

        // Pangong basin
        const ld = dLake[k];
        if (ld < 50) {
          const bed = L.lakeLevel - 1.4 - 30 * smoothstep(0, 120, -ld);
          h = lerp(bed, h, smoothstep(-6, 48, ld));
          // where the road comes in the country behind the shore lies lower than the lake: an old beach ridge of
          // gravel, like the real ones round the lake, holds the water back
          const low = 1 - smoothstep(1, 3, ry - L.lakeLevel);
          if (low > 0 && ld > 0) h = Math.max(h, lerp(h, L.lakeLevel - 1.4 + 3.1 * smoothstep(0, 10, ld) - 7 * smoothstep(18, 46, ld), low));
        }

        // Indus channel
        const rd = dRiver[k];
        if (rd < 260 && L.river.nearest(x, z, 260, nv)) {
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

        // (the rim lies along the far ranges' mesh)
        H[k] = i === 0 || j === 0 || i === nx - 1 || j === nz - 1 ? far.linear(x, z) : h;
      }
    }

    this.streams(dRoad, dRiver, dLake, ramp);
    this.refine();
    this.lift(ukAt, talusAt);
    // (and so near to the river's new line as well)
    for (let k = 0; k < N; k++) dRiver[k] = Math.min(dRiver[k], this.riverland.wet(this.x0 + (k % nx) * CELL, this.z0 + ((k / nx) | 0) * CELL, 260));
    this.soften(dRoad, dRiver, dLake);
    this.wear();
    this.wash();
    // (how far a point of the 2 m ground is from the road is only for what grows there: to a few centimetres, and half the size)
    for (let k = 0; k < this.patchR.length; k++) this.patchR[k] = Math.round(this.patchR[k] * 32) / 32;
    this.detailed = carve(this.grid, this.wild(dRoad, dRiver, dLake), this.rockiness(noise2));
    return {
      heights: this.heights, detail: this.detailed, patchOf: this.patchOf, patchH: this.patchH, patchR: this.patchR, before: this.before as Land['before'], floors: this.floors, far: far.h,
      moved: this.riverland.movedAt, dRoad, dRiver, dLake, tops: this.tops, crowns: this.crowns.map((c) => c.plain),
    };
  }

  private get grid() { return { nx: this.nx, nz: this.nz, x0: this.x0, z0: this.z0, cell: CELL, heights: this.heights }; }

  /** how craggy it is at each grid point, and how deep its gullies are cut */
  private rockiness(n: Simplex2) {
    const out = new Float32Array(this.nx * this.nz * 2);
    for (let k = 0; k < this.nx * this.nz; k++) { const x = this.x0 + (k % this.nx) * CELL, z = this.z0 + ((k / this.nx) | 0) * CELL; out[k * 2] = this.cragAt(x, z, n); out[k * 2 + 1] = this.kind.get('cut', x, z); }
    return out;
  }

  /** How much of the mountains' gullies may really be cut into each grid point (carving.ts): all of it out in the wild, none
   *  where the ground was made for something: along the roads, by the water, on the summits' level tops and the lower hills' round
   *  ones, in the villages. */
  private wild(dRoad: Float32Array, dRiver: Float32Array, dLake: Float32Array) {
    const { nx, nz, patchOf, L } = this, N = nx * nz, far = new Float32Array(N).fill(99);
    for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
      const k = j * nx + i;
      if (!i || !j || i === nx - 1 || j === nz - 1) far[k] = 0;
      if (patchOf[k] >= 0) far[k] = far[k + 1] = far[k + nx] = far[k + nx + 1] = 0;
    }
    // (how many cells it is to the nearest of those: there and back over the grid)
    const S = Math.SQRT2, near = (k: number, q: number, by: number) => { if (far[q] + by < far[k]) far[k] = far[q] + by; };
    for (let k = nx + 1; k < N; k++) { near(k, k - 1, 1); near(k, k - nx, 1); near(k, k - nx - 1, S); near(k, k - nx + 1, S); }
    for (let k = N - nx - 2; k >= 0; k--) { near(k, k + 1, 1); near(k, k + nx, 1); near(k, k + nx + 1, S); near(k, k + nx - 1, S); }
    const kept = [...Object.values(L.hills).map((h) => ({ x: h.x, z: h.z, r: h.r * 1.4 })), ...L.villages, ...L.places.map((p) => { const q = L.roads.at(p.s); return { x: q[0], z: q[2], r: 45 }; })];
    const out = new Float32Array(N);
    for (let k = 0; k < N; k++) {
      let w = smoothstep(1.5, 6.5, far[k]) * smoothstep(24, 60, dRiver[k]) * smoothstep(8, 40, dLake[k]) * smoothstep(10, 30, dRoad[k]) * (1 - this.rounded[k]);
      if (w <= 0) continue;
      const x = this.x0 + (k % nx) * CELL, z = this.z0 + ((k / nx) | 0) * CELL;
      for (const v of kept) { const d = Math.hypot(v.x - x, v.z - z); if (d < v.r + 50) w *= smoothstep(v.r, v.r + 50, d); }
      out[k] = w;
    }
    return out;
  }

  /** Cut the gullies into the land: the grid's own points go along, so that they show from afar too. */
  private cutGullies() {
    const { nx, nz, heights: H, patchOf } = this;
    this.broad = H.slice();
    this.lie = { heights: this.broad, patchOf, patchH: this.patchH };
    this.fine = fineHeights(H, nx, nz, this.detailed);
    for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) H[j * nx + i] = this.fine[2 * j * (2 * nx - 1) + 2 * i];
    const R = (this.round = new Uint8Array(nx * nz).fill(1));
    for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
      const k = j * nx + i;
      if (!i || !j || i === nx - 1 || j === nz - 1) R[k] = 0;
      if (patchOf[k] >= 0) R[k] = R[k + 1] = R[k + nx] = R[k + nx + 1] = 0;
    }
  }

  // The real ground at the points of the 4 m grid (fineAt) and of the 2 m one (finest), and the coarser ground's triangles there
  fineAt(I: number, J: number) { const NX = 2 * this.nx - 1, NZ = 2 * this.nz - 1; return this.fine[(J < 0 ? 0 : J >= NZ ? NZ - 1 : J) * NX + (I < 0 ? 0 : I >= NX ? NX - 1 : I)]; }
  between8(I: number, J: number) {
    const { nx, nz, heights: H } = this, i = Math.min(I >> 1, nx - 1), j = Math.min(J >> 1, nz - 1), a = I & 1 && i < nx - 1 ? 1 : 0, b = J & 1 && j < nz - 1 ? nx : 0, k = j * nx + i;
    return a && b ? (H[k + 1] + H[k + b]) / 2 : (H[k] + H[k + a + b]) / 2;
  }
  between4(I: number, J: number) {
    const i = I >> 1, j = J >> 1, a = I & 1, b = J & 1;
    return a && b ? (this.fineAt(i + 1, j) + this.fineAt(i, j + 1)) / 2 : a || b ? (this.fineAt(i, j) + this.fineAt(i + a, j + b)) / 2 : this.fineAt(i, j);
  }
  finest(I: number, J: number) {
    const i = I >> 1, j = J >> 1, a = I & 1, b = J & 1;
    if (!a && !b) return this.fineAt(i, j);
    // (straight, where it meets a patch)
    const { nx, round: R } = this, ci = Math.min(I >> 2, nx - 2), cj = Math.min(J >> 2, this.nz - 2), k = cj * nx + ci, u = I / 4 - ci, v = J / 4 - cj;
    const r = R[k] + R[k + 1] + R[k + nx] + R[k + nx + 1] === 4 ? 1 : (R[k] * (1 - u) + R[k + 1] * u) * (1 - v) + (R[k + nx] * (1 - u) + R[k + nx + 1] * u) * v;
    if (r <= 0) return this.between4(I, J);
    let y: number;
    if (a && b) {
      const row = (q: number) => 9 * (this.fineAt(i, q) + this.fineAt(i + 1, q)) - this.fineAt(i - 1, q) - this.fineAt(i + 2, q);
      y = (9 * (row(j) + row(j + 1)) - row(j - 1) - row(j + 2)) / 256;
    } else if (a) y = (9 * (this.fineAt(i, j) + this.fineAt(i + 1, j)) - this.fineAt(i - 1, j) - this.fineAt(i + 2, j)) / 16;
    else y = (9 * (this.fineAt(i, j) + this.fineAt(i, j + 1)) - this.fineAt(i, j - 1) - this.fineAt(i, j + 2)) / 16;
    return r < 1 ? lerp(this.between4(I, J), y, r) : y;
  }
  /** the ground's height at a point of the 2 m grid, and how far it is from the middle of the road (99: far) */
  nearAt(I: number, J: number, out: Float32Array, o: number) {
    const { nx, nz, patchOf } = this, i = Math.min(I >> 2, nx - 2), j = Math.min(J >> 2, nz - 2), u = Math.min(4, I - i * 4), v = Math.min(4, J - j * 4), p = patchOf[j * nx + i];
    if (p < 0) { out[o] = this.finest(I, J); out[o + 1] = 99; return; }
    const k = (p * SV + v) * SV + u;
    out[o] = this.patchH[k]; out[o + 1] = this.patchR[k];
  }
  /** those round the camera, for the shaders of what stands on the ground (closeup.ts) */
  get nearHeights() { return this.close.heights; }
  /** what the ground's shader wants to know at a grid point: how it leans (3), its colour (3), and its cover (4) */
  corner(i: number, j: number, out: Float32Array, o: number) {
    const { nx, nz, broad: H } = this, k = j * nx + i, g = this.groundTex.image.data as Uint8Array;
    const ax = H[j * nx + Math.max(0, i - 1)] - H[j * nx + Math.min(nx - 1, i + 1)], az = H[Math.max(0, j - 1) * nx + i] - H[Math.min(nz - 1, j + 1) * nx + i], l = Math.hypot(ax, 2 * CELL, az);
    out[o] = ax / l; out[o + 1] = (2 * CELL) / l; out[o + 2] = az / l;
    for (let c = 0; c < 3; c++) out[o + 3 + c] = g[k * 4 + c] / 255;
    const [b, s, t] = this.slow(this.x0 + i * CELL, this.z0 + j * CELL);
    out[o + 6] = this.sown[k] / 255; out[o + 7] = b; out[o + 8] = s; out[o + 9] = t;
  }

  /** per grid point: how much it lies in a dry stream bed, and whether the ground there is its own (not lake or river) */
  floors!: Float32Array;

  /**
   * The dry streams that cross the valley floors: where the melt water of a whole side valley must run on its way down.
   * Found as rivers are (erode.ts): every point drains to its lowest neighbour, and where enough of the land has come
   * together there is a bed, cut a little into the ground.
   */
  private streams(dRoad: Float32Array, dRiver: Float32Array, dLake: Float32Array, ramp: Float32Array) {
    const { nx, nz, heights: H } = this, N = nx * nz;
    const g: Relief = { nx, nz, cell: CELL, h: H.slice(), fixed: new Uint8Array(N), uk: new Float32Array(N), talus: new Float32Array(N) };
    for (let k = 0; k < N; k++) if (dRiver[k] < 14 || dLake[k] < 0) g.fixed[k] = 1;
    const area = erode(g, 1, 0);
    const bed = new Float32Array(N);
    for (let j = 1; j < nz - 1; j++) for (let i = 1; i < nx - 1; i++) {
      const k = j * nx + i, a = area[k];
      if (a < 9000) continue;
      const lean = Math.hypot(H[k + 1] - H[k - 1], H[k + nx] - H[k - nx]) / (2 * CELL);
      const b = smoothstep(9000, 60000, a) * (1 - smoothstep(0.24, 0.42, lean)) * smoothstep(8, 14, dRoad[k]) * smoothstep(12, 22, dRiver[k]) * smoothstep(2, 14, dLake[k]);
      // (the big ones are wider)
      const w = a > 220000 ? 1 : 0;
      for (let q = -w; q <= w; q++) for (let p = -w; p <= w; p++) { const m = k + q * nx + p; bed[m] = Math.max(bed[m], b * (p || q ? 0.7 : 1)); }
    }
    blur(bed, nx, nz, 1, 1);
    this.floors = new Float32Array(N * 2);
    for (let k = 0; k < N; k++) {
      const b = Math.min(1, bed[k] * 1.9);
      this.floors[k * 2] = b;
      this.floors[k * 2 + 1] = smoothstep(9, 16, dRiver[k]) * smoothstep(3, 22, dLake[k]);
      if (b > 0.01 && ramp[k] < 1) H[k] -= 0.9 * smoothstep(0.2, 0.8, b);
    }
  }

  /** how far the ground here has been raised by the mountains under Khardung La (m) */
  raised(x: number, z: number) { return this.khardung.near(x, z) ? this.heightAt(x, z, this.lie) - this.heightAt(x, z, this.before) : 0; }

  /** how far outside the edge of the nearest of the roads cut into the land a place is (m; 99: far) */
  offCut(x: number, z: number) { let d = 99; for (const c of this.cuttings) d = Math.min(d, c.off(x, z)); return d; }

  /** how much a point lies in a dry stream bed, 0..1 (as the land lay before the road to Khardung La) */
  bedAt(x: number, z: number) {
    const i = Math.round((x - this.x0) / CELL), j = Math.round((z - this.z0) / CELL);
    return i < 0 || j < 0 || i >= this.nx || j >= this.nz ? 0 : this.before.beds[j * this.nx + i];
  }

  /** Cut the cells along the road and the waterlines into 2 m ones; lay the ground flat under the tarmac. */
  private refine() {
    const { nx, nz, patchOf } = this, road = this.L.road, nr = makeNearest();
    const cells: number[] = [];
    for (let j = 0; j < nz - 1; j++) for (let i = 0; i < nx - 1; i++) {
      const x = this.x0 + (i + 0.5) * CELL, z = this.z0 + (j + 0.5) * CELL;
      if (road.nearest(x, z, ROAD_OUT + CELL * 0.75, nr) || this.shoreDist(x, z) < SHORE_OUT + CELL * 0.75) { patchOf[j * nx + i] = cells.length; cells.push(j * nx + i); }
    }
    const H = new Float32Array(cells.length * SV * SV), R = new Float32Array(H.length).fill(99);
    cells.forEach((k, p) => {
      const i = k % nx, j = (k / nx) | 0;
      for (let v = 0; v < SV; v++) for (let u = 0; u < SV; u++) {
        const x = this.x0 + (i + u / SUB) * CELL, z = this.z0 + (j + v / SUB) * CELL;
        let h = this.triMix(this.heights, 1, 0, i, j, u / SUB, v / SUB);
        const wk = this.shore(x, z);
        if (wk > 0) h = lerp(h, this.smoothAt(i, j, u / SUB, v / SUB), wk);
        if (road.nearest(x, z, 40, nr)) { R[(p * SV + v) * SV + u] = nr.d; h = lerp(nr.y - ROAD_BED, h, smoothstep(ROAD_FLAT, ROAD_OUT, nr.d)); }
        H[(p * SV + v) * SV + u] = h;
      }
    });
    this.patchH = H;
    this.patchR = R;
  }

  /** how far it is to the edge of the river or the lake (m) */
  private shoreDist(x: number, z: number) {
    const { lake, river, lakeHalfWidth } = this.L, nr = this.ns;
    let d = river.nearest(x, z, 40, nr) ? Math.max(0, nr.d - 10) : 1e4;
    if (lake.nearest(x, z, lakeHalfWidth + 40, nr)) d = Math.min(d, Math.abs(nr.d - lakeHalfWidth));
    return d;
  }
  private ns = makeNearest();
  /** how much a point belongs to that waterline, 0..1 (0 from SHORE_OUT metres off it) ... */
  private shore(x: number, z: number) { return 1 - smoothstep(SHORE_IN, SHORE_OUT, this.shoreDist(x, z)); }
  /** ... or to the banks of the river in the valley from Upshi to the lake */
  private bank(x: number, z: number) { return 1 - smoothstep(SHORE_IN, SHORE_OUT, Math.max(0, this.riverland.wet(x, z) - 10)); }

  /** a piece of a grid of heights (w by d, its first point at ox, oz), as erode.ts takes it; `back` puts it in again */
  private piece(h: Float32Array, w: number, d: number, cell: number, ox: number, oz: number, box: Cutting['box']) {
    const at = within(box, w, d, cell, ox, oz), { i0, j0 } = at, mx = at.i1 - i0 + 1, mz = at.j1 - j0 + 1, M = mx * mz;
    const g: Relief = { nx: mx, nz: mz, cell, h: new Float32Array(M), fixed: new Uint8Array(M), uk: new Float32Array(M), talus: new Float32Array(M) };
    for (let j = 0; j < mz; j++) g.h.set(h.subarray((j0 + j) * w + i0, (j0 + j) * w + i0 + mx), j * mx);
    return { at, g, x: ox + i0 * cell, z: oz + j0 * cell, back: () => { for (let j = 0; j < mz; j++) h.set(g.h.subarray(j * mx, (j + 1) * mx), (j0 + j) * w + i0); } };
  }

  /** Raise the mountains under the road to Khardung La, in the map and past its edge, and cut that road into them; then the
   *  branches into the land they cross. */
  private lift(high: (x: number, z: number) => number, steep: (x: number, z: number) => number) {
    const { nx, nz, khardung: K, heights: H, patchOf, far: F } = this;
    const before = (this.before = { heights: H.slice(), patchOf: patchOf.slice(), patchH: this.patchH, beds: this.floors.filter((_, k) => k % 2 === 0) });
    K.measure((x, z) => (this.inBounds(x, z) ? this.heightAt(x, z, before) : F.surface(x, z)), 60);
    const lifted = (h: Float32Array, w: number, d: number, cell: number, ox: number, oz: number, edge?: (x: number, z: number) => [number, number]) => {
      const p = this.piece(h, w, d, cell, ox, oz, K.box);
      K.raise(p.g, p.x, p.z, high, steep, edge);
      p.back();
      return p.at;
    };
    lifted(F.h, F.nx, F.nz, FAR_CELL, F.x0, F.z0);
    const at = lifted(H, nx, nz, CELL, this.x0, this.z0, (x, z) => (z <= this.z0 ? [F.linear(x, z), 1] : z < this.z0 + 140 ? [F.cubic(x, z), 1 - smoothstep(0, 140, z - this.z0)] : [0, 0]));

    // (the water has taken some of it away again: under the road it goes back to where the road is)
    K.measure((x, z) => cubicAt(H, nx, nz, (x - this.x0) / CELL, (z - this.z0) / CELL), 14);
    for (let j = Math.max(1, at.j0); j <= at.j1; j++) for (let i = at.i0; i <= at.i1; i++) H[j * nx + i] += K.mend(this.x0 + i * CELL, this.z0 + j * CELL);

    this.cuttings.forEach((c, k) => {
      if (c.road === this.L.plains.branch.road) this.openValley(high, steep);
      if (k) this.carve(c, within(c.box, nx, nz, CELL, this.x0, this.z0), H.slice(), [this.L.line, ...this.cuttings.slice(1, k).map((q) => q.road)]);
      else this.carve(c, at, before.heights, [this.L.road]);
    });
  }

  /** Open the valley up the Indus and over to the lake, in the map and past its south edge, and give the river its bed there. */
  private openValley(high: (x: number, z: number) => number, steep: (x: number, z: number) => number) {
    const { nx, nz, riverland: V, heights: H, patchOf, far: F } = this, S = SV * SV, was = H.slice(), z1 = this.z0 + this.depth;
    const beyond = this.piece(F.h, F.nx, F.nz, FAR_CELL, F.x0, F.z0, V.box);
    V.carve(beyond.g, beyond.x, beyond.z, high, steep);
    beyond.back();
    const { at, g, x, z, back } = this.piece(H, nx, nz, CELL, this.x0, this.z0, V.box);
    V.carve(g, x, z, high, steep, (px, pz) => (pz >= z1 ? [F.linear(px, pz), 1] : pz > z1 - 140 ? [F.cubic(px, pz), 1 - smoothstep(0, 140, z1 - pz)] : [0, 0]));
    back();
    for (let j = at.j0; j <= at.j1; j++) for (let i = at.i0; i <= at.i1; i++) {
      const k = j * nx + i, px = this.x0 + i * CELL, pz = this.z0 + j * CELL, wet = V.wet(px, pz);
      if (j < nz - 1) H[k] = V.bed(px, pz, H[k]);
      // (the old streams are gone with the ground they ran on)
      this.floors[k * 2] *= 1 - smoothstep(0.3, 2, Math.abs(H[k] - was[k]));
      this.floors[k * 2 + 1] *= smoothstep(9, 16, wet);
    }
    // (by how much it moved the ground, at the corners of the map's cells)
    const wide = at.i1 - at.i0 + 1, by = new Uint8Array(wide * (at.j1 - at.j0 + 1));
    for (let j = at.j0; j <= at.j1; j++) for (let i = at.i0; i <= at.i1; i++) by[(j - at.j0) * wide + i - at.i0] = Math.fround(Math.abs(H[j * nx + i] - was[j * nx + i])) > 2.5 ? 1 : 0;
    this.movedBy(by);
    // its banks in 2 m cells, like those further down; and those that were there already, where the ground has moved
    const cells: number[] = [], S1 = this.patchH.length / S;
    let count = S1;
    for (let j = at.j0; j < at.j1; j++) for (let i = at.i0; i < at.i1; i++) {
      const k = j * nx + i, fine = V.wet(this.x0 + (i + 0.5) * CELL, this.z0 + (j + 0.5) * CELL) - 10 < SHORE_OUT + CELL * 0.75;
      if (patchOf[k] < 0 && fine) patchOf[k] = count++;
      if (patchOf[k] >= 0 && (fine || [k, k + 1, k + nx, k + nx + 1].some((q) => H[q] !== was[q]))) cells.push(k);
    }
    const P = new Float32Array(count * S), R = new Float32Array(count * S).fill(99);
    P.set(this.patchH); R.set(this.patchR);
    for (const k of cells) {
      const i = k % nx, j = (k / nx) | 0;
      for (let v = 0; v < SV; v++) for (let u = 0; u < SV; u++) {
        const o = (patchOf[k] * SV + v) * SV + u, w = this.bank(this.x0 + (i + u / SUB) * CELL, this.z0 + (j + v / SUB) * CELL);
        let h = this.triMix(H, 1, 0, i, j, u / SUB, v / SUB);
        if (patchOf[k] < S1) h += P[o] - this.triMix(was, 1, 0, i, j, u / SUB, v / SUB);
        P[o] = w > 0 ? lerp(h, this.smoothAt(i, j, u / SUB, v / SUB), w) : h;
      }
    }
    this.patchH = P;
    this.patchR = R;
  }

  /** Cut one road into the land. at: the part of the grid that may have changed since its heights were `was`; others: the roads
   *  that lie there already. */
  private carve(C: Cutting, at: { i0: number; j0: number; i1: number; j1: number }, was: Float32Array, others: Polyline[]) {
    const { nx, heights: H, patchOf } = this, S = SV * SV, nr = makeNearest(), ns = makeNearest();
    /** the ground with all these roads in it: each has the ground that lies nearer to it */
    const cut = (x: number, z: number, h: number) => {
      const out = C.cut(x, z, h);
      if (out === h) return out;
      let d = Infinity, y = 0;
      for (const o of others) if (o.nearest(x, z, 60, nr) && nr.d < d) { d = nr.d; y = nr.y; }
      if (d === Infinity) return out;
      C.road.nearest(x, z, 60, ns);
      return lerp(d < ROAD_OUT ? lerp(y - ROAD_BED, h, smoothstep(ROAD_FLAT, ROAD_OUT, d)) : h, out, smoothstep(-3, 3, d - ns.d));
    };
    const cells: number[] = [], S1 = this.patchH.length / S;
    let count = S1;
    for (let j = Math.max(1, at.j0); j <= at.j1; j++) for (let i = at.i0; i <= at.i1; i++) {
      const k = j * nx + i;
      H[k] = cut(this.x0 + i * CELL, this.z0 + j * CELL, H[k]);
      // (no stream runs under it any more)
      this.floors[k * 2] *= 1 - smoothstep(0.3, 2, Math.abs(H[k] - was[k]));
    }
    for (let j = at.j0; j < at.j1; j++) for (let i = at.i0; i < at.i1; i++) {
      const k = j * nx + i, fine = C.fine(this.x0 + (i + 0.5) * CELL, this.z0 + (j + 0.5) * CELL, CELL * 0.75) > 0;
      if (patchOf[k] < 0 && fine) patchOf[k] = count++;
      if (patchOf[k] >= 0 && (fine || [k, k + 1, k + nx, k + nx + 1].some((q) => H[q] !== was[q]))) cells.push(k);
    }
    const P = new Float32Array(count * S), R = new Float32Array(count * S).fill(99);
    P.set(this.patchH); R.set(this.patchR);
    for (const k of cells) {
      const i = k % nx, j = (k / nx) | 0, old = patchOf[k] < S1;
      for (let v = 0; v < SV; v++) for (let u = 0; u < SV; u++) {
        const x = this.x0 + (i + u / SUB) * CELL, z = this.z0 + (j + v / SUB) * CELL, o = (patchOf[k] * SV + v) * SV + u, w = C.fine(x, z);
        // (where the ground was fine already, along an older road or the river, what it was, and what has changed since)
        let h = this.triMix(H, 1, 0, i, j, u / SUB, v / SUB);
        if (old) {
          h += P[o] - this.triMix(was, 1, 0, i, j, u / SUB, v / SUB);
          // (but the bed of an older road stays where it is, whatever moves beside it; at Leh, where the road to Khardung La
          // leaves, nothing moves enough to matter)
          let d = ROAD_OUT;
          if (C !== this.khardung.cutting) for (const q of others) if (q.nearest(x, z, ROAD_OUT, nr)) d = Math.min(d, nr.d);
          if (d < ROAD_OUT) h = lerp(P[o], h, smoothstep(ROAD_FLAT, ROAD_OUT, d));
        }
        P[o] = w > 0 ? lerp(h, cut(x, z, h), w) : h;
        if (C.road.nearest(x, z, 40, ns)) R[o] = Math.min(R[o], ns.d);
      }
    }
    this.patchH = P;
    this.patchR = R;
  }

  /** how near each point is to a rounded top of a lower hill (1: on it), for the gullies to keep away from */
  private rounded!: Float32Array;
  /** Take the edges off the lower hills, so that you can drive over their tops and stop there (knolls.ts). The roads and what was
   *  cut for them, the water, the hills that carry buildings and the summits stay as they are; so does the land as it was before
   *  (`before`), so that what is dealt out by chance lies where it always did. */
  private soften(dRoad: Float32Array, dRiver: Float32Array, dLake: Float32Array) {
    const { nx, nz, heights: H, patchOf } = this, was = H.slice(), hills = Object.values(this.L.hills);
    this.tops = findTops(this.L, this);
    this.rounded = roundHills(H, nx, nz, (k) => {
      let f = smoothstep(14, 30, dRoad[k]) * smoothstep(20, 40, dRiver[k]) * smoothstep(10, 50, dLake[k]);
      if (f <= 0) return 0;
      const x = this.x0 + (k % nx) * CELL, z = this.z0 + ((k / nx) | 0) * CELL;
      for (const h of hills) f *= smoothstep(1.2, 1.7, Math.hypot(x - h.x, z - h.z) / h.r);
      for (const t of this.tops) f *= smoothstep(28, 46, Math.hypot(x - t.x, z - t.z));
      return f > 0 ? f * smoothstep(12, 28, this.offCut(x, z)) : 0;
    });
    // the 2 m ground goes down with it
    const P = (this.patchH = this.patchH.slice()), down = was.map((h, k) => h - H[k]);
    for (let j = 0; j < nz - 1; j++) for (let i = 0; i < nx - 1; i++) {
      const k = j * nx + i;
      if (patchOf[k] < 0 || !(down[k] + down[k + 1] + down[k + nx] + down[k + nx + 1])) continue;
      for (let v = 0; v < SV; v++) for (let u = 0; u < SV; u++) P[(patchOf[k] * SV + v) * SV + u] -= this.triMix(down, 1, 0, i, j, u / SUB, v / SUB);
    }
  }

  /** Wear the tips of the summits down, so that there is room to stand on them (crown.ts), in 2 m ground. */
  private wear() {
    const { nx, heights: H, patchOf } = this, S = SV * SV, was: Surface = { heights: H.slice(), patchOf: patchOf.slice(), patchH: this.patchH };
    this.crowns = this.tops.map((t) => new Crown(t.x, t.z, (x, z) => this.heightAt(x, z, was)));
    const cells: [number, Crown][] = [], n = Math.ceil(Crown.OUT / CELL);
    let count = this.patchH.length / S;
    for (const c of this.crowns) {
      const ci = Math.round((c.x - this.x0) / CELL), cj = Math.round((c.z - this.z0) / CELL);
      for (let j = cj - n; j <= cj + n; j++) for (let i = ci - n; i <= ci + n; i++) {
        const k = j * nx + i, x = this.x0 + i * CELL, z = this.z0 + j * CELL;
        H[k] = c.worn(x, z, H[k]);
        if (Math.hypot(clamp(c.x, x, x + CELL) - c.x, clamp(c.z, z, z + CELL) - c.z) >= Crown.OUT) continue;
        if (patchOf[k] < 0) patchOf[k] = count++;
        cells.push([k, c]);
      }
    }
    const P = new Float32Array(count * S), R = new Float32Array(count * S).fill(99);
    P.set(this.patchH); R.set(this.patchR);
    for (const [k, c] of cells) {
      const i = k % nx, j = (k / nx) | 0;
      for (let v = 0; v < SV; v++) for (let u = 0; u < SV; u++) {
        const x = this.x0 + (i + u / SUB) * CELL, z = this.z0 + (j + v / SUB) * CELL, w = c.own(x, z);
        // (further out the 8 m grid's own planes, as its neighbours have them)
        P[(patchOf[k] * SV + v) * SV + u] = lerp(this.triMix(H, 1, 0, i, j, u / SUB, v / SUB), c.worn(x, z, this.heightAt(x, z, was)), w);
      }
    }
    this.patchH = P;
    this.patchR = R;
  }

  /** Let the stream before Pangong run over the road (ford.ts): its bed and its banks, the dip in the road, and the beach
   *  ridge beside it, all in 2 m ground. */
  private wash() {
    const { nx, heights: H, patchOf } = this, S = SV * SV, F = this.L.ford, was: Surface = { heights: H.slice(), patchOf: patchOf.slice(), patchH: this.patchH };
    F.dip(this.L.road, this.L.line);
    const land = (x: number, z: number) => F.land(x, z, this.heightAt(x, z, was), ROAD_BED, ROAD_FLAT, ROAD_OUT);
    const at = within(F.box, nx, this.nz, CELL, this.x0, this.z0), cells: number[] = [], nr = makeNearest();
    let count = this.patchH.length / S;
    for (let j = at.j0; j < at.j1; j++) for (let i = at.i0; i < at.i1; i++) {
      const k = j * nx + i, x = this.x0 + i * CELL, z = this.z0 + j * CELL;
      let moved = false;
      for (let v = 0; v < SV && !moved; v++) for (let u = 0; u < SV; u++) {
        const px = x + (u / SUB) * CELL, pz = z + (v / SUB) * CELL;
        if (Math.abs(land(px, pz) - this.heightAt(px, pz, was)) > 1e-4) { moved = true; break; }
      }
      if (!moved) continue;
      if (patchOf[k] < 0) patchOf[k] = count++;
      cells.push(k);
    }
    const P = new Float32Array(count * S), R = new Float32Array(count * S).fill(99);
    P.set(this.patchH); R.set(this.patchR);
    for (const k of cells) {
      const i = k % nx, j = (k / nx) | 0;
      for (let v = 0; v < SV; v++) for (let u = 0; u < SV; u++) {
        const x = this.x0 + (i + u / SUB) * CELL, z = this.z0 + (j + v / SUB) * CELL, o = (patchOf[k] * SV + v) * SV + u;
        P[o] = land(x, z);
        if (this.L.road.nearest(x, z, 40, nr)) R[o] = Math.min(R[o], nr.d);
        // (stones may lie in the stream, but no grass grows in it: to the ground cover it is as near to the road as that)
        R[o] = Math.min(R[o], ROAD_HALF + 0.5 + Math.max(0, F.offEdge(x, z) + 0.6));
        if (u % SUB === 0 && v % SUB === 0) H[(j + v / SUB) * nx + i + u / SUB] = P[o];
      }
    }
    this.patchH = P;
    this.patchR = R;
  }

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

  private makeTextures(colors: Float32Array, normals: Float32Array) {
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
    const pd = new Float32Array(w * rows * SV * 2);
    for (let p = 0; p < n; p++) for (let v = 0; v < SV; v++) for (let u = 0; u < SV; u++) {
      const o = ((((p / PATCH_COLS) | 0) * SV + v) * w + (p % PATCH_COLS) * SV + u) * 2, k = (p * SV + v) * SV + u;
      pd[o] = this.patchH[k]; pd[o + 1] = this.patchR[k];
    }
    this.patchHTex = new THREE.DataTexture(pd, w, rows * SV, THREE.RGFormat, THREE.FloatType);
    this.patchHTex.needsUpdate = true;
    this.coverTex = lin(new THREE.DataTexture(this.cover, nx, nz, THREE.RGBAFormat));
    const gd = new Uint8Array(nx * nz * 4);
    for (let k = 0; k < nx * nz; k++) {
      for (let c = 0; c < 3; c++) gd[k * 4 + c] = Math.min(255, Math.round(colors[k * 3 + c] * 255));
      gd[k * 4 + 3] = 255;
    }
    this.groundTex = lin(new THREE.DataTexture(gd, nx, nz, THREE.RGBAFormat));
    // the ground's lean at every grid point, for the pieces far off
    const sl = new Uint16Array(nx * nz * 2), half = THREE.DataUtils.toHalfFloat;
    for (let k = 0; k < nx * nz; k++) {
      sl[k * 2] = half(-normals[k * 3] / Math.max(normals[k * 3 + 1], 0.2));
      sl[k * 2 + 1] = half(-normals[k * 3 + 2] / Math.max(normals[k * 3 + 1], 0.2));
    }
    this.gridU.slope.value = lin(new THREE.DataTexture(sl, nx, nz, THREE.RGFormat, THREE.HalfFloatType));
    this.gridU.ground.value = this.groundTex;
    this.fields.cover.value = this.coverTex;
    this.gridU.box.value.set(this.x0 - CELL / 2, this.z0 - CELL / 2, 1 / (nx * CELL), 1 / (nz * CELL));
  }

  private computeNormals(): Float32Array {
    const { nx, nz, broad: H } = this;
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

  private async computeColors(
    N: Float32Array, dRoad: Float32Array, dRiver: Float32Array, dLake: Float32Array,
    noise: Simplex2, noise2: Simplex2,
  ): Promise<Float32Array> {
    const { nx, nz, broad: H, L } = this;
    const out = new Float32Array(nx * nz * 3);
    const cover = (this.cover = new Uint8Array(nx * nz * 4)), was = (this.dealing = new Uint8Array(nx * nz * 4)), B = this.before.heights;
    this.crag = new Float32Array(nx * nz * 2);
    const c = new THREE.Color(), t1 = new THREE.Color();
    for (let j = 0; j < nz; j++) {
      if (late()) await breath();
      for (let i = 0; i < nx; i++) {
        const k = j * nx + i;
        const x = this.x0 + i * CELL, z = this.z0 + j * CELL;
        const h = H[k];
        const ny = N[k * 3 + 1], nzn = N[k * 3 + 2];
        const slope = 1 - ny;
        // (how far it is from the middle of any road)
        const cut = this.offCut(x, z), dr = Math.min(dRoad[k], ROAD_HALF + Math.max(0, cut));

        this.country(x, z, h, slope, noise, noise2, c);
        const fine = noise.noise(x / 40, z / 40) * 0.06;
        c.multiplyScalar(1 + fine);

        // snow is drawn in the shader (rock.ts); here only to keep the grass and stones off it
        const line = 205 + 18 * noise.noise(x / 300, z / 300) + 22 * nzn - uPass.value.w * passAt(x, z) - this.kind.get('snow', x, z);
        const snow = smoothstep(line, line + 16, h) * (1 - smoothstep(0.5, 0.75, slope));

        // green: village fields (a patchwork, drawn in the shader) and grassy Indus banks
        let field = 0;
        for (const v of L.greens) {
          const vx = x - v.x, vz = z - v.z, most = v.r * 1.9 + 40;
          if (vx * vx + vz * vz > most * most) continue;
          const dv = Math.hypot(vx, vz);
          field = Math.max(field, 1 - smoothstep(v.r * 0.9, v.r * 1.9 + 20 * noise.noise(x / 50, z / 50), dv));
        }
        let meadow = 1 - smoothstep(14, 46 + 14 * noise.noise(x / 60, z / 60), dRiver[k]);
        const flat = 1 - smoothstep(0.08, 0.18, slope), level = 1 - smoothstep(0.13, 0.24, slope); // (a field lies on a slope too, in steps)
        const offRoad = smoothstep(9, 15, dr);
        const sown = field * smoothstep(13, 19, dRiver[k]);
        field = sown * level * offRoad;
        meadow *= flat * offRoad * (1 - field) * smoothstep(10, 14, dRiver[k]);
        if (field > 0.01) c.lerp(PAL.fallow, field * 0.6);
        if (meadow > 0.01) {
          t1.copy(PAL.meadow).lerp(PAL.hay, smoothstep(0.2, 0.8, noise.noise(x / 35, z / 35) * 0.5 + 0.5) * 0.7);
          c.lerp(t1, meadow);
        }

        // the lake's beach, pale sand from the waterline up, and the meadows behind it
        const ld = dLake[k];
        const beach = ld < 26 ? (1 - smoothstep(0.7, 2.0, h - L.lakeLevel)) * (1 - smoothstep(14, 26, ld)) : 0;
        if (ld < 60) {
          const mead = (1 - beach) * (1 - smoothstep(6, 45, ld)) * smoothstep(0, 6, ld) * smoothstep(0.1, 0.5, noise.noise(x / 45, z / 45) + 0.4) * (1 - smoothstep(0.05, 0.14, slope));
          c.lerp(PAL.meadow, mead * 0.9);
          meadow = Math.max(meadow, mead * 0.8 * offRoad);
          c.lerp(PAL.shore, Math.max((1 - smoothstep(0, 7, Math.abs(ld - 1))) * 0.85, beach * 0.92));
          c.lerp(PAL.lakeBed, 1 - smoothstep(-8, -2, ld));
        }
        c.lerp(PAL.riverBed, 1 - smoothstep(8, 13, dRiver[k]));
        c.lerp(PAL.shoulder, (1 - smoothstep(7, 13, dr)) * 0.9);

        // what grows and lies on the ground here (drawn near the camera by the ground cover)
        const wet = smoothstep(8, 11, dRiver[k]) * smoothstep(-1, 2, ld);
        const bare = (1 - field) * (1 - meadow) * (1 - snow) * wet;
        const tufts = bare * (1 - beach) * (1 - smoothstep(0.22, 0.45, slope)) * smoothstep(ROAD_HALF + 1.5, ROAD_HALF + 5, dr)
          * (1 - smoothstep(170, 225, h)) * smoothstep(-0.2, 0.4, noise.noise(x / 70 + 9, z / 70));
        const peb = (1 - field * 0.9) * (1 - snow) * smoothstep(-1, 1, ld) * smoothstep(ROAD_HALF + 0.3, ROAD_HALF + 1.2, dr)
          * (1 - smoothstep(0.5, 0.8, slope)) * (0.45 + 0.55 * (1 - smoothstep(8, 16, dr)) + 0.5 * (1 - smoothstep(9, 14, dRiver[k])));
        cover[k * 4] = was[k * 4] = Math.round(field * 255);
        if (sown > 0 && (cut < 99 || this.khardung.near(x, z))) { // (and how it was before the road to Khardung La, and the branches)
          const ex = B[j * nx + Math.max(0, i - 1)] - B[j * nx + Math.min(nx - 1, i + 1)], ez = B[Math.max(0, j - 1) * nx + i] - B[Math.min(nz - 1, j + 1) * nx + i];
          was[k * 4] = Math.round(sown * (1 - smoothstep(0.13, 0.24, 1 - (2 * CELL) / Math.hypot(ex, 2 * CELL, ez))) * smoothstep(9, 15, dRoad[k]) * 255);
        }
        cover[k * 4 + 1] = Math.round(Math.min(1, meadow) * 255);
        cover[k * 4 + 2] = Math.round(clamp(tufts, 0, 1) * 255);
        cover[k * 4 + 3] = Math.round(clamp(peb, 0, 1) * 255);
        this.crag[k * 2] = this.cragAt(x, z, noise2);
        this.crag[k * 2 + 1] = this.kind.get('cut', x, z);

        out[k * 3] = c.r; out[k * 3 + 1] = c.g; out[k * 3 + 2] = c.b;
      }
    }
    return out;
  }

  /** how craggy the country is, 0 smooth scree .. 1 bare broken rock (the relief map uses the same) */
  private cragAt(x: number, z: number, n: Simplex2) { return clamp(this.kind.get('crag', x, z) * (1 + 0.65 * n.noise(x / 780 + 5, z / 780 - 12)), 0, 1); }

  /** The broad colour of the ground: the place's own stone (country.ts), a little different from mountain to mountain. */
  private country(x: number, z: number, h: number, slope: number, noise: Simplex2, noise2: Simplex2, c: THREE.Color) {
    const K = this.kind;
    const a = 0.5 + 0.5 * noise2.noise(x / 700, z / 700), a2 = 0.5 + 0.5 * noise2.noise(x / 520 + 40, z / 520);
    K.tone('a', x, z, c).lerp(K.tone('b', x, z, this.t1), smoothstep(0.3, 0.7, a));
    // and here and there a whole hill is of the second stone
    c.lerp(K.tone('vein', x, z, this.t1), Country.hills(K.get('mixed', x, z), 0.5 + 0.5 * noise.noise(x / 480 - 20, z / 480)));
    c.multiplyScalar(0.9 + 0.2 * a2);
    // gentle ground is the sand and gravel that came off them, here greyer, there redder
    const f1 = 0.5 + 0.5 * noise.noise(x / 230 + 7, z / 230), f2 = 0.5 + 0.5 * noise2.noise(x / 85, z / 85 + 3);
    K.tone('sand', x, z, this.t1).lerp(PAL.grey, smoothstep(0.45, 0.85, f1 * 0.65 + f2 * 0.35) * 0.6).lerp(PAL.rusty, smoothstep(0.45, 0.85, (1 - f1) * 0.65 + f2 * 0.35) * 0.45);
    c.lerp(this.t1, (1 - smoothstep(0.02, 0.13, slope)) * 0.85);
    // up high the ground is frost-shattered grey-brown scree, not the valleys' sandy gravel
    c.lerp(PAL.scree, smoothstep(150, 215, h) * 0.3);
  }
  /** cragginess and gullies of the far ranges' grid, for their relief map */
  farCrag(): Float32Array {
    const F = this.far, n = new Simplex2(98), out = new Float32Array(F.nx * F.nz * 2);
    for (let j = 0; j < F.nz; j++) for (let i = 0; i < F.nx; i++) {
      const x = F.x0 + i * FAR_CELL, z = F.z0 + j * FAR_CELL, k = (j * F.nx + i) * 2;
      out[k] = this.cragAt(x, z, n); out[k + 1] = this.kind.get('cut', x, z);
    }
    return out;
  }
  private t1 = new THREE.Color();

  /** The far ranges' mesh: 40 m cells near the map, 80 m ones further out, in pieces that can be culled. */
  private async buildFar(noise: Simplex2, noise2: Simplex2) {
    const F = this.far, { nx, nz, h } = F, P = FAR_PIECE;
    const nor = (i: number, j: number) => {
      const a = (q: number, w: number) => h[clamp(w, 0, nz - 1) * nx + clamp(q, 0, nx - 1)];
      return [(a(i - 1, j) - a(i + 1, j)) / (2 * FAR_CELL), 1, (a(i, j - 1) - a(i, j + 1)) / (2 * FAR_CELL)];
    };
    const inMap = (i: number, j: number) => i >= F.i0 && i < F.i1 && j >= F.j0 && j < F.j1;
    const c = new THREE.Color();
    for (let cj = 0; cj < nz - 1; cj += P) for (let ci = 0; ci < nx - 1; ci += P) {
      if (late()) await breath();
      const st = F.step(ci, cj);
      const ei = Math.min(nx - 1, ci + P), ej = Math.min(nz - 1, cj + P);
      const w = Math.ceil((ei - ci) / st) + 1, d = Math.ceil((ej - cj) / st) + 1;
      const pos = new Float32Array(w * d * 3), no = new Float32Array(w * d * 3), col = new Float32Array(w * d * 3);
      for (let b = 0; b < d; b++) for (let a = 0; a < w; a++) {
        const i = Math.min(ei, ci + a * st), j = Math.min(ej, cj + b * st), q = (b * w + a) * 3, y = F.point(ci, cj, i, j);
        const x = F.x0 + i * FAR_CELL, z = F.z0 + j * FAR_CELL, n = nor(i, j), l = Math.hypot(n[0], n[1], n[2]);
        pos[q] = x; pos[q + 1] = y; pos[q + 2] = z;
        no[q] = n[0] / l; no[q + 1] = n[1] / l; no[q + 2] = n[2] / l;
        this.country(x, z, y, 1 - 1 / l, noise, noise2, c);
        col[q] = c.r; col[q + 1] = c.g; col[q + 2] = c.b;
      }
      const idx: number[] = [];
      for (let b = 0; b < d - 1; b++) for (let a = 0; a < w - 1; a++) {
        if (inMap(ci + a * st, cj + b * st)) continue;
        const p = b * w + a;
        idx.push(p, p + w, p + 1, p + w, p + w + 1, p + 1);
      }
      if (!idx.length) continue;
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      geo.setAttribute('normal', new THREE.BufferAttribute(no, 3));
      geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
      geo.setIndex(idx);
      geo.computeBoundingSphere();
      geo.computeBoundingBox();
      const mesh = new THREE.Mesh(geo, this.farMaterial);
      mesh.renderOrder = 6;
      mesh.matrixAutoUpdate = false;
      this.farPieces.push(mesh);
      this.group.add(mesh);
    }
  }

  readonly chunks: Piece[] = [];

  /** how the screen's height compares with the one that LODS is made for */
  private sharp = 1;

  /** the ground near the camera is to be there for the next picture, all of it */
  hurry() { this.close.hurry(); }
  /** Pick each piece's triangles by how far off it is. high: how many pixels the picture is high */
  detail(eye: THREE.Vector3, high: number) {
    this.sharp = Math.min(1, high / FULL);
    this.close.begin(eye);
    for (const c of this.chunks) this.level(c, eye, true);
    this.close.end();
    // past the map's edge: stones underfoot and the jeep's shadow on the piece it is on (the stones stop at 260 m).
    // One piece wears it for the first frames whatever happens, so the shader is ready before it is needed.
    const warm = this.frames < 3 ? this.frames++ : -1;
    this.farPieces.forEach((m, n) => {
      const close = (warm >= 0 && n === 0) || m.geometry.boundingBox!.distanceToPoint(eye) < 270;
      m.frustumCulled = !(warm >= 0 && n === 0);
      m.material = close ? this.roamMaterial : this.farMaterial;
      m.receiveShadow = close;
    });
  }

  /** tiles: near by, it may be drawn as tiles of its real ground instead (closeup.ts) */
  private level(c: Piece, eye: THREE.Vector3, tiles = false) {
    if (!c.geos.length) return;
    const d = c.box.distanceToPoint(eye);
    let k = 0;
    // (with fewer pixels the difference is lost sooner; but the vehicle's shadow falls only on the full ground)
    while (k < LODS.length && d > Math.max(SHADED, LODS[k].from * this.sharp)) k++;
    c.mesh.frustumCulled = true; // (see `first`)
    const split = tiles && d < this.close.far && this.close.split(c.ci, c.cj, c.w, c.d, c.mesh.visible), geo = split ? c.rest[k] : c.geos[k];
    if (tiles) c.mesh.layers.mask = split && geo.drawRange.count === 0 ? 0 : 1;
    if (c.mesh.geometry === geo) return;
    c.mesh.geometry = geo;
    c.mesh.material = k ? this.gridMaterial : this.material;
    c.mesh.receiveShadow = k === 0; // (the shadow map reaches 55 m)
  }

  /** what the pieces still to be made are made from: the ground's slopes and colours, and its cover as it was when they were
   *  worked out (a field makes way for a house later on). null once they are all there. */
  private raw: { normals: Float32Array; colors: Float32Array; cover: Uint8Array } | null = null;
  /** the piece that is being made, a little each frame */
  private making: { c: Piece; work: Generator<void> } | null = null;

  /**
   * Make the pieces of land that aren't there yet: most of them can't be seen from where you set off, and nobody should
   * have to wait for those. What is in the camera's view is made at once; of the others a little each frame, for `ms` at
   * the most: first what no hill hides (hidden.ts), the nearest first. Says whether it is all there.
   */
  fill(camera: THREE.PerspectiveCamera, ms: number) {
    if (!this.raw) return true;
    const eye = camera.position;
    for (const c of this.wanted(camera)) this.finish(c, eye);
    const until = performance.now() + ms;
    do {
      if (!this.making) {
        let next: Piece | null = null, best = Infinity;
        for (const c of this.chunks) {
          if (c.geos.length) continue;
          const far = c.box.distanceToPoint(eye) + (c.mesh.visible ? 0 : 1e5);
          if (far < best) { best = far; next = c; }
        }
        if (!next) { this.raw = null; return true; }
        this.making = { c: next, work: this.make(next) };
      }
      if (this.making.work.next().done) { this.level(this.making.c, eye); this.making = null; }
    } while (performance.now() < until);
    return false;
  }
  /** the pieces in the camera's view that aren't there yet */
  private wanted(camera: THREE.PerspectiveCamera) {
    // (the camera's own matrix is still the last picture's)
    VIEW.setFromProjectionMatrix(PV.compose(camera.position, camera.quaternion, ONE).invert().premultiply(camera.projectionMatrix));
    // as wide as the view, but however high or low: the lake's mirror looks the same way, from under the ground
    const inView = ({ box }: Piece) => VIEW.intersectsBox(TALL.set(LOW.set(box.min.x, -1e4, box.min.z), HIGH.set(box.max.x, 1e4, box.max.z)));
    return this.chunks.filter((c) => !c.geos.length && c.mesh.visible && inView(c));
  }
  private finish(c: Piece, eye: THREE.Vector3) {
    const work = this.making?.c === c ? this.making.work : this.make(c);
    if (this.making?.c === c) this.making = null;
    while (!work.next().done);
    this.level(c, eye);
  }
  /** The piece of land at a place, there before the first picture and drawn wherever the camera looks, until it has: so that
   *  the ground's shaders are ready before they are needed. */
  *first(at: THREE.Vector3): Steps {
    const c = this.chunks.reduce((a, b) => (b.box.distanceToPoint(at) < a.box.distanceToPoint(at) ? b : a));
    if (!c.geos.length) { yield* this.make(c); this.level(c, at); }
    c.mesh.frustumCulled = false;
  }
  /** And all of them that can be seen from there, whichever way you look: when you set off the camera swings right round, and land
   *  that is only made as it comes into view makes it stumble. (What a hill hides is left for `fill`) */
  *seen(camera: THREE.PerspectiveCamera): Steps {
    for (const c of this.chunks) if (!c.geos.length && c.mesh.visible) { yield* this.make(c); this.level(c, camera.position); yield; }
  }

  /**
   * Triangles for a piece of ground seen from far off, over the same vertices: squares of 2 to 16 cells become one
   * wherever the ground there is flat enough that nobody could tell. The piece's rim keeps all its vertices, and
   * every square takes in the corners its neighbours have along its sides, so there are never cracks.
   */
  private coarser(w: number, d: number, pos: Float32Array, cv: Float32Array, patch: (i: number, j: number) => boolean, patches: { i: number; j: number; l: number }[], q: Lod) {
    const done = new Uint8Array((w - 1) * (d - 1)), used = new Uint8Array(w * d);
    const leaves: number[] = [], out: number[] = [];
    const fits = (i0: number, j0: number, B: number) => {
      for (let j = j0; j < j0 + B; j++) for (let i = i0; i < i0 + B; i++) if (done[j * (w - 1) + i] || patch(i, j)) return false;
      const a = j0 * w + i0, b = a + B * w, c = b + B, e = a + B;
      const mix = (A: Float32Array, n: number, o: number, fu: number, fv: number) => fu + fv < 1 ? A[a * n + o] + (A[e * n + o] - A[a * n + o]) * fu + (A[b * n + o] - A[a * n + o]) * fv
        : A[c * n + o] + (A[b * n + o] - A[c * n + o]) * (1 - fu) + (A[e * n + o] - A[c * n + o]) * (1 - fv);
      for (let v = 0; v <= B; v++) for (let u = 0; u <= B; u++) {
        const k = a + v * w + u, fu = u / B, fv = v / B;
        if (Math.abs(mix(pos, 3, 1, fu, fv) - pos[k * 3 + 1]) > q.height) return false;
        for (let o = 0; o < 4; o++) if (Math.abs(mix(cv, 4, o, fu, fv) - cv[k * 4 + o]) > (o ? 0.08 : 0.15)) return false;
      }
      return true;
    };
    for (let B = q.max; B >= 1; B >>= 1) for (let j = 0; j + B <= d - 1; j += B) for (let i = 0; i + B <= w - 1; i += B) {
      if (B > 1 ? !fits(i, j, B) : done[j * (w - 1) + i]) continue;
      for (let b = 0; b < B; b++) done.fill(1, (j + b) * (w - 1) + i, (j + b) * (w - 1) + i + B);
      const a = j * w + i;
      used[a] = used[a + B] = used[a + B * w] = used[a + B * w + B] = 1;
      if (B > 1 || !patch(i, j)) leaves.push(a, B);
    }
    for (let i = 0; i < w; i++) used[i] = used[(d - 1) * w + i] = 1;
    for (let j = 0; j < d; j++) used[j * w] = used[j * w + w - 1] = 1;
    const ring: number[] = [];
    for (let l = 0; l < leaves.length; l += 2) {
      const a = leaves[l], B = leaves[l + 1], b = a + B * w, c = b + B, e = a + B;
      ring.length = 0;
      for (let n = 0; n < B; n++) if (used[a + n * w]) ring.push(a + n * w);
      for (let n = 0; n < B; n++) if (used[b + n]) ring.push(b + n);
      for (let n = 0; n < B; n++) if (used[c - n * w]) ring.push(c - n * w);
      for (let n = 0; n < B; n++) if (used[e - n]) ring.push(e - n);
      if (ring.length === 4) { out.push(a, b, e, b, c, e); continue; }
      const m = a + (B >> 1) * (w + 1);
      for (let n = 0; n < ring.length; n++) out.push(m, ring[n], ring[(n + 1) % ring.length]);
    }
    const start = out.length;
    // the 2 m ground: a side keeps its points only where it isn't straight (the cell across it sees the same points and
    // decides the same), and the inside only where it isn't flat
    // (never so far off that the ground could come up through the road)
    const S = SUB, y = (k: number) => pos[k * 3 + 1], tol = Math.min(q.height * 0.5, 0.15);
    for (const { i, j, l } of patches) {
      const at = (u: number, v: number) => l + v * SV + u;
      const corner = [at(0, 0), at(0, S), at(S, S), at(S, 0)];
      const step = [SV, 1, -SV, -1], inner = [at(1, 1), at(1, S - 1), at(S - 1, S - 1), at(S - 1, 1)];
      const rim = [i === 0, j === d - 2, i === w - 2, j === 0];
      const straight = corner.map((c, k) => {
        if (rim[k]) return false;
        const h0 = y(c), h1 = y(corner[(k + 1) % 4]);
        for (let n = 1; n < S; n++) if (Math.abs(y(c + n * step[k]) - (h0 + ((h1 - h0) * n) / S)) > tol) return false;
        return true;
      });
      const [a, b, c, e] = corner;
      let flat = straight.every(Boolean);
      for (let v = 1; v < S && flat; v++) for (let u = 1; u < S; u++) {
        const fu = u / S, fv = v / S;
        const h = fu + fv < 1 ? y(a) + (y(e) - y(a)) * fu + (y(b) - y(a)) * fv : y(c) + (y(b) - y(c)) * (1 - fu) + (y(e) - y(c)) * (1 - fv);
        if (Math.abs(h - y(at(u, v))) > tol) flat = false;
      }
      if (flat) { out.push(a, b, e, b, c, e); continue; }
      for (let v = 1; v < S - 1; v++) for (let u = 1; u < S - 1; u++) out.push(at(u, v), at(u, v + 1), at(u + 1, v), at(u, v + 1), at(u + 1, v + 1), at(u + 1, v));
      for (let k = 0; k < 4; k++) {
        // the band between this side and the inside's
        const O = straight[k] ? [0, S] : Array.from({ length: SV }, (_, n) => n);
        let o = 0, n = 1;
        const P = (m: number) => corner[k] + m * step[k], I = (m: number) => inner[k] + (m - 1) * step[k];
        while (o < O.length - 1 || n < S - 1) {
          if (n >= S - 1 || (o < O.length - 1 && O[o + 1] <= n + 1 && O[o + 1] < S)) { out.push(I(n), P(O[o]), P(O[o + 1])); o++; }
          else { out.push(P(O[o]), I(n + 1), I(n)); n++; }
        }
      }
    }
    return { idx: new Uint32Array(out), start };
  }

  /** Cut the land into pieces. Here only where each one lies, and how high it reaches; what is drawn of it is made when it is
   *  wanted (`fill`). */
  private cutUp(normals: Float32Array, colors: Float32Array) {
    const { nx, nz, patchOf, patchH, heights: H } = this;
    this.raw = { normals, colors, cover: this.cover.slice() };
    this.sown = Uint8Array.from({ length: nx * nz }, (_, k) => this.cover[k * 4]);
    for (let cj = 0; cj < nz - 1; cj += CHUNK) {
      for (let ci = 0; ci < nx - 1; ci += CHUNK) {
        const w = Math.min(CHUNK, nx - 1 - ci) + 1, d = Math.min(CHUNK, nz - 1 - cj) + 1;
        const fine: number[] = [];
        let low = Infinity, high = -Infinity;
        for (let j = 0; j < d; j++) for (let i = 0; i < w; i++) {
          const k = (cj + j) * nx + ci + i, h = H[k];
          if (h < low) low = h;
          if (h > high) high = h;
          if (j < d - 1 && i < w - 1 && patchOf[k] >= 0) fine.push(k);
        }
        for (let J = 2 * cj; J <= 2 * (cj + d - 1); J++) for (let I = 2 * ci; I <= 2 * (ci + w - 1); I++) {
          const h = this.fine[J * (2 * nx - 1) + I];
          if (h < low) low = h;
          if (h > high) high = h;
        }
        for (const k of fine) for (let n = patchOf[k] * SV * SV, end = n + SV * SV; n < end; n++) {
          const h = patchH[n];
          if (h < low) low = h;
          if (h > high) high = h;
        }
        const x = (i: number) => Math.fround(this.x0 + i * CELL), z = (j: number) => Math.fround(this.z0 + j * CELL);
        const box = new THREE.Box3(new THREE.Vector3(x(ci), low, z(cj)), new THREE.Vector3(x(ci + w - 1), high, z(cj + d - 1)));
        const mesh = new THREE.Mesh(undefined, this.material);
        // the ground is the dearest thing to shade: drawn after the jeep, the houses, the trees and the road, so that
        // none of it is worked out under them (then the far ranges, then the sky)
        mesh.renderOrder = 5;
        mesh.receiveShadow = true;
        mesh.matrixAutoUpdate = false;
        this.chunks.push({ mesh, geos: [], rest: [], box, ci, cj, w, d, fine });
      }
    }
  }

  /** What is drawn of a piece of land. It takes some milliseconds: a step of it well under one, so that it can go on between the
   *  pictures. */
  private *make(c: Piece): Generator<void> {
    const { nx, patchOf } = this, { ci, cj, w, d, fine } = c, { normals: N, colors: Cc, cover } = this.raw!;
    const nr = makeNearest();
    const nv = w * d + fine.length * SV * SV;
    const pos = new Float32Array(nv * 3);
    const nor = new Float32Array(nv * 3);
    const col = new Float32Array(nv * 3);
    // how much of it is field, and the slow noises the ground's shader needs (rock.ts), which the corners can tell
    const cv = new Float32Array(nv * 4);
    const slow = (l: number, x: number, z: number) => cv.set(this.slow(x, z), l * 4 + 1);
    for (let j = 0; j < d; j++) {
      for (let i = 0; i < w; i++) {
        const g = (cj + j) * nx + ci + i;
        const l = j * w + i;
        pos[l * 3] = this.x0 + (ci + i) * CELL;
        pos[l * 3 + 1] = this.heights[g];
        pos[l * 3 + 2] = this.z0 + (cj + j) * CELL;
        for (let c = 0; c < 3; c++) { nor[l * 3 + c] = N[g * 3 + c]; col[l * 3 + c] = Cc[g * 3 + c]; }
        cv[l * 4] = cover[g * 4] / 255;
        slow(l, pos[l * 3], pos[l * 3 + 2]);
      }
      if (j % 8 === 7) yield;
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
        let near = Math.max(this.L.road.nearest(x, z, ROAD_OUT + 1, nr) ? 1 - smoothstep(ROAD_OUT - 4, ROAD_OUT, nr.d) : 0, this.shore(x, z), this.bank(x, z));
        for (const c of this.cuttings) near = Math.max(near, c.fine(x, z));
        for (const c of this.crowns) near = Math.max(near, c.own(x, z));
        near = Math.max(near, this.L.ford.own(x, z));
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
        cv[l * 4] = this.triMix(cover, 4, 0, i, j, fu, fv) / 255;
        slow(l, x, z);
      }
      for (let v = 0; v < SUB; v++) for (let u = 0; u < SUB; u++) quad(l0 + v * SV + u, SV);
      if ((l - w * d) % (4 * SV * SV) === 0) yield;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    geo.setAttribute('cover', new THREE.BufferAttribute(cv, 4));
    geo.setIndex(new THREE.BufferAttribute(idx, 1));
    geo.computeBoundingSphere();
    geo.boundingBox = c.box;
    // the same ground with fewer triangles, for further off
    const patches = fine.map((k, n) => ({ i: (k % nx) - ci, j: ((k / nx) | 0) - cj, l: w * d + n * SV * SV }));
    const geos = [geo], starts = [((w - 1) * (d - 1) - fine.length) * 6];
    for (const q of LODS) {
      yield;
      const g = new THREE.BufferGeometry();
      for (const n of ['position', 'normal', 'cover']) g.setAttribute(n, geo.getAttribute(n));
      const { idx, start } = this.coarser(w, d, pos, cv, (i, j) => patchOf[(cj + j) * nx + ci + i] >= 0, patches, q);
      g.setIndex(new THREE.BufferAttribute(idx, 1));
      starts.push(start);
      g.boundingSphere = geo.boundingSphere;
      g.boundingBox = geo.boundingBox;
      geos.push(g);
    }
    c.geos = geos;
    c.rest = geos.map((g, k) => {
      const q = new THREE.BufferGeometry();
      for (const [n, a] of Object.entries(g.attributes)) q.setAttribute(n, a);
      q.setIndex(g.index);
      q.setDrawRange(starts[k], g.index!.count - starts[k]);
      q.boundingSphere = g.boundingSphere; q.boundingBox = g.boundingBox;
      return q;
    });
    c.mesh.geometry = geo;
    this.group.add(c.mesh);
  }

  /** Height of the rendered surface (same triangle split as the mesh). */
  heightAt(x: number, z: number, land: Surface = this): number {
    const fx = clamp((x - this.x0) / CELL, 0, this.nx - 1.001);
    const fz = clamp((z - this.z0) / CELL, 0, this.nz - 1.001);
    const i = Math.floor(fx), j = Math.floor(fz);
    let u = fx - i, v = fz - j;
    const nx = this.nx, patch = land.patchOf[j * nx + i];
    if (patch >= 0) {
      const P = land.patchH;
      u *= SUB; v *= SUB;
      const a = Math.min(SUB - 1, Math.floor(u)), b = Math.min(SUB - 1, Math.floor(v));
      u -= a; v -= b;
      const k = (patch * SV + b) * SV + a;
      const pa = P[k], pb = P[k + SV], pc = P[k + SV + 1], pd = P[k + 1];
      if (u + v < 1) return pa + (pd - pa) * u + (pb - pa) * v;
      return pc + (pb - pc) * (1 - u) + (pd - pc) * (1 - v);
    }
    if (land === this) {
      // the real ground, as the tiles near the camera have it
      u *= 4; v *= 4;
      const a = Math.min(3, Math.floor(u)), b = Math.min(3, Math.floor(v)), I = i * 4 + a, J = j * 4 + b;
      u -= a; v -= b;
      const hb = this.finest(I, J + 1), hd = this.finest(I + 1, J);
      if (u + v < 1) { const h = this.finest(I, J); return h + (hd - h) * u + (hb - h) * v; }
      const h = this.finest(I + 1, J + 1);
      return h + (hb - h) * (1 - u) + (hd - h) * (1 - v);
    }
    const H = land.heights;
    const ha = H[j * nx + i], hb = H[(j + 1) * nx + i], hc = H[(j + 1) * nx + i + 1], hd = H[j * nx + i + 1];
    if (u + v < 1) return ha + (hd - ha) * u + (hb - ha) * v;
    return hc + (hb - hc) * (1 - u) + (hd - hc) * (1 - v);
  }

  /** What the ground's shader (rock.ts) wants to know at a point: its colour, and `cover` as on the ground's own mesh. */
  skin(x: number, z: number, col: number[], cover: number[]) {
    const fx = clamp((x - this.x0) / CELL, 0, this.nx - 1.001), fz = clamp((z - this.z0) / CELL, 0, this.nz - 1.001);
    const i = Math.floor(fx), j = Math.floor(fz), g = this.groundTex.image.data as Uint8Array;
    for (let c = 0; c < 3; c++) col.push(this.triMix(g, 4, c, i, j, fx - i, fz - j) / 255);
    cover.push(this.triMix(this.cover, 4, 0, i, j, fx - i, fz - j) / 255, ...this.slow(x, z));
  }

  /** the fields as they lay before the road to Khardung La: what is dealt out by chance goes by them, until it is `dealt` */
  private dealing: Uint8Array | null = null;
  dealt() { this.dealing = null; }
  /** the field a place lies in (fields.ts) */
  plotAt(x: number, z: number) { return plotAt(x, z, this.fieldiness); }
  /** whether a place is inside a field, further than `bank` metres from its edge */
  inField(x: number, z: number, bank = 0) { return this.fieldiness(x, z) >= 0.3 && ((p) => p.on && p.edge > bank)(this.plotAt(x, z)); }
  /** how green a place is, roughly: its field or its meadow, 0..1 */
  greenAt(x: number, z: number) {
    const i = clamp(Math.round((x - this.x0) / CELL), 0, this.nx - 1), j = clamp(Math.round((z - this.z0) / CELL), 0, this.nz - 1), k = (j * this.nx + i) * 4;
    return Math.max(this.cover[k], this.cover[k + 1]) / 255;
  }
  /** no field within r of here (a house stands on it) */
  noField(x: number, z: number, r: number) {
    const n = Math.ceil((r + 9) / CELL), ci = Math.round((x - this.x0) / CELL), cj = Math.round((z - this.z0) / CELL);
    for (let j = Math.max(0, cj - n); j <= Math.min(this.nz - 1, cj + n); j++) for (let i = Math.max(0, ci - n); i <= Math.min(this.nx - 1, ci + n); i++) {
      const k = (j * this.nx + i) * 4;
      for (const c of [this.cover, this.dealing]) if (c?.[k]) c[k] = Math.min(c[k], 255 * smoothstep(r + 1, r + 9, Math.hypot(this.x0 + i * CELL - x, this.z0 + j * CELL - z)));
    }
    this.coverTex.needsUpdate = true;
  }
  /** nothing grows where `bare` says so, within r of any of these (a lay-by) */
  clearGrowth(at: { x: number; z: number }[], r: number, bare: (x: number, z: number) => boolean) {
    for (const { x, z } of at) {
      const n = Math.ceil(r / CELL), ci = Math.round((x - this.x0) / CELL), cj = Math.round((z - this.z0) / CELL);
      for (let j = Math.max(0, cj - n); j <= Math.min(this.nz - 1, cj + n); j++) for (let i = Math.max(0, ci - n); i <= Math.min(this.nx - 1, ci + n); i++) {
        if (bare(this.x0 + i * CELL, this.z0 + j * CELL)) this.cover.fill(0, (j * this.nx + i) * 4, (j * this.nx + i) * 4 + 3);
      }
    }
    this.coverTex.needsUpdate = true;
  }
  private fieldiness = (x: number, z: number) => {
    const fx = clamp((x - this.x0) / CELL, 0, this.nx - 1.001), fz = clamp((z - this.z0) / CELL, 0, this.nz - 1.001), i = Math.floor(fx), j = Math.floor(fz), k = (j * this.nx + i) * 4, c = this.dealing ?? this.cover, n = this.nx * 4;
    return ((c[k] * (1 - fx + i) + c[k + 4] * (fx - i)) * (1 - fz + j) + (c[k + n] * (1 - fx + i) + c[k + n + 4] * (fx - i)) * (fz - j)) / 255;
  };

  /** the slow noises the ground's shader needs, which the corners can tell */
  private slow(x: number, z: number) {
    return [noiseAt(0, x / 620 + 0.5, z / 620 + 0.5), noiseAt(3, x / 1900 + 0.3, z / 1900 + 0.3), noiseAt(3, x / 900, z / 900)];
  }

  /** the ground anywhere: the map's, and past its edge the far ranges' */
  groundAt(x: number, z: number) { return this.inBounds(x, z) ? this.heightAt(x, z) : this.far.surface(x, z); }

  /** how craggy it is at a place (0..1), and what colour the rock is there: as the ground's shader paints it (rock.ts) */
  cragginess(x: number, z: number) {
    const i = clamp(Math.round((x - this.x0) / CELL), 0, this.nx - 1), j = clamp(Math.round((z - this.z0) / CELL), 0, this.nz - 1);
    return this.crag[(j * this.nx + i) * 2];
  }
  rockAt(x: number, y: number, z: number, out: THREE.Color) {
    const col: number[] = [], cover: number[] = [], K = this.kind, c = this.t1;
    this.skin(x, z, col, cover);
    const bed = y + x * 0.16 - z * 0.11 + cover[3] * 95 + noiseAt(0, x / 210 + 0.2, z / 210 + 0.2) * 16;
    const b1 = noiseAt(0, bed / 260, 0.37), b2 = noiseAt(3, bed / 57, 0.71), t = smoothstep(0.35, 0.65, b1), dark = K.get('dark', x, z), leaf = 0.8 + 0.42 * smoothstep(0.36, 0.64, b2);
    const own = [[0.8, 0.76, 0.74], [1.02, 0.97, 0.92], [0.4, 0.36, 0.37], [0.78, 0.69, 0.61]];
    col.forEach((v, k) => { col[k] = v * lerp(lerp(own[0][k], own[1][k], t), lerp(own[2][k], own[3][k], t), dark) * leaf; });
    K.tone('vein', x, z, c).multiplyScalar(leaf * 0.9);
    return out.setRGB(col[0], col[1], col[2], THREE.LinearSRGBColorSpace).lerp(c, K.get('band', x, z) * smoothstep(0.47, 0.6, b1 * 0.7 + b2 * 0.3));
  }

  /** how steep the lie of the land is */
  slopeAt(x: number, z: number, land: Surface = this.lie): number {
    const e = 2;
    const gx = (this.heightAt(x + e, z, land) - this.heightAt(x - e, z, land)) / (2 * e);
    const gz = (this.heightAt(x, z + e, land) - this.heightAt(x, z - e, land)) / (2 * e);
    return Math.hypot(gx, gz);
  }

  inBounds(x: number, z: number, margin = 0) {
    return x > this.x0 + margin && z > this.z0 + margin && x < this.x0 + this.width - margin && z < this.z0 + this.depth - margin;
  }
}
