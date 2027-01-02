import * as THREE from 'three';
import type { Terrain } from './terrain';

// The ground round the camera, drawn as it really is (carving.ts): in tiles with a point every 2 m close by and every 4 m
// further off, where the pieces of the whole land (terrain.ts) have one every 8 m. A tile of 4 m ground is either drawn
// itself or as the four of 2 m ground in it; a piece of the land either itself or as four tiles of 4 m.
//
// Nothing pops: towards the end of its reach every point of a tile sinks into the coarser ground around it, by its distance from
// the eye, and is part of it when the one takes the other's place. So there are no cracks either. (Continuous
// distance-dependent level of detail, after Filip Strugar.)
//
// The 2 m ground along the roads, the banks and on the summits stays with the pieces of the land. A tile leaves it out.

/** the real ground's heights round the camera, every 2 m, and how far it is to the middle of the road there (99: far): for what
 *  grows and lies on it (cover.ts). So many points each way; what goes out at one end comes in at the other */
const LAT = 256, BLOCK = 32, AROUND = 112;
export const NEAR_H_GLSL = /* glsl */ `
uniform highp sampler2D tNearH;
// the ground's height, how far it is to the middle of the road, and how the ground leans (dh/dx, dh/dz)
vec4 groundHere(vec2 xz) {
  vec2 f = (xz - uGrid.xy) * 0.5; ivec2 i = ivec2(floor(f)); vec2 u = f - vec2(i);
  vec2 b = texelFetch(tNearH, (i + ivec2(0, 1)) & ${LAT - 1}, 0).rg, d = texelFetch(tNearH, (i + ivec2(1, 0)) & ${LAT - 1}, 0).rg;
  bool one = u.x + u.y < 1.0;
  vec2 a = texelFetch(tNearH, (one ? i : i + 1) & ${LAT - 1}, 0).rg;
  vec2 x = one ? d - a : a - b, z = one ? b - a : a - d;
  return vec4(one ? a + x * u.x + z * u.y : a - x * (1.0 - u.x) - z * (1.0 - u.y), x.x * 0.5, z.x * 0.5);
}
`;

const SIDE = 40, W = SIDE + 1, POINTS = W * W; // steps along a tile's side
/** cells of 8 m to a tile's side, by kind: 2 m steps, 4 m steps */
const CELLS = [10, 20];

interface Tile { key: number; kind: 0 | 1; ci: number; cj: number; mesh: THREE.Mesh; own: THREE.BufferAttribute; used: number; empty: boolean }

/** the ground's own material, with points that sink into the coarser ground */
function sinking(from: THREE.MeshLambertMaterial, eye: { value: THREE.Vector3 }, reach: THREE.Vector2) {
  const m = from.clone(), make = from.onBeforeCompile, key = from.customProgramCacheKey();
  m.defines = { ...from.defines };
  m.onBeforeCompile = (sh, r) => {
    make.call(from, sh, r);
    sh.uniforms.uEye = eye; sh.uniforms.uSink = { value: reach };
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float aLow;\nuniform vec3 uEye;\nuniform vec2 uSink;')
      .replace('#include <begin_vertex>', 'vec3 transformed = vec3(position.x, mix(position.y, aLow, smoothstep(uSink.x, uSink.y, distance(vec3(position.x, aLow, position.z), uEye))), position.z);');
  };
  m.customProgramCacheKey = () => `${key}-near`;
  return m;
}

export class Closeup {
  /** how far off each kind is drawn (m) */
  private readonly reach: [number, number];
  private readonly eye = { value: new THREE.Vector3(1e9, 0, 0) };
  private readonly tiles = new Map<number, Tile>();
  private readonly spare: [Tile[], Tile[]] = [[], []];
  private readonly mats: THREE.MeshLambertMaterial[];
  private readonly whole: THREE.BufferAttribute;
  private frame = 0;
  private readonly last = new THREE.Vector3(1e9, 0, 0);
  private readonly box = new THREE.Box3();
  // what a tile's points are made from: the values at the corners of the 8 m grid
  private readonly grid = new Float32Array(21 * 21 * 10);

  constructor(private readonly T: Terrain, low: boolean) {
    this.reach = low ? [84, 320] : [120, 520];
    this.mats = this.reach.map((r) => sinking(T.material, this.eye, new THREE.Vector2(r * 0.6, r * 0.97)));
    const idx = new Uint16Array(SIDE * SIDE * 6);
    this.whole = new THREE.BufferAttribute(idx, 1);
    for (let b = 0, p = 0; b < SIDE; b++) for (let a = 0; a < SIDE; a++) p = quad(idx, p, a, b);
    this.heights = new THREE.DataTexture(this.lattice, LAT, LAT, THREE.RGFormat, THREE.FloatType);
    this.heights.needsUpdate = true;
    // (one of each kind from the start, so that its shader is made behind the loading screen)
    for (const k of [0, 1] as const) this.spare[k].push(this.make(k));
  }

  /** NEAR_H_GLSL's picture, and which block of the map each part of it holds */
  readonly heights: THREE.DataTexture;
  private readonly lattice = new Float32Array(LAT * LAT * 2);
  private readonly holds = new Int32Array((LAT / BLOCK) ** 2).fill(-1);
  private level() {
    const { T, lattice: L, holds } = this, e = this.eye.value, size = BLOCK * 2, wide = Math.ceil(T.width / size) + 1, n = LAT / BLOCK;
    const at = (v: number, o: number) => Math.floor((v - o) / size);
    for (let j = Math.max(0, at(e.z - AROUND, T.z0)); j <= at(Math.min(e.z + AROUND, T.z0 + T.depth), T.z0); j++) for (let i = Math.max(0, at(e.x - AROUND, T.x0)); i <= at(Math.min(e.x + AROUND, T.x0 + T.width), T.x0); i++) {
      const slot = (j % n) * n + (i % n), key = j * wide + i;
      if (holds[slot] === key) continue;
      holds[slot] = key;
      for (let b = 0; b < BLOCK; b++) for (let a = 0; a < BLOCK; a++) T.nearAt(i * BLOCK + a, j * BLOCK + b, L, (((j % n) * BLOCK + b) * LAT + (i % n) * BLOCK + a) * 2);
      this.heights.needsUpdate = true;
      if (!this.rush) return; // (one at a time: they are wanted well before they are seen)
    }
  }

  /** the furthest it is drawn: pieces of the land nearer than this may be drawn as tiles */
  get far() { return this.reach[1]; }

  /** To be called for each picture, before `split`. */
  begin(eye: THREE.Vector3) {
    this.frame++;
    this.eye.value.copy(eye);
    // (somewhere else at once: all of it is made before it is seen; on the way, a little at a time and well ahead)
    this.rush = this.last.distanceToSquared(eye) > 900;
    this.last.copy(eye);
    this.left = this.rush ? 1e9 : 1;
    this.level();
  }
  hurry() { this.last.set(1e9, 0, 0); }
  private rush = false;
  private left = 0;

  /** Draw the piece of the land at ci, cj (w by d points) as tiles? Says whether it is: not if one of them isn't made yet. seen: no
   *  hill hides it. */
  split(ci: number, cj: number, w: number, d: number, seen: boolean) {
    const n = CELLS[1], at: [number, number][] = [];
    for (let b = 0; b < d - 1; b += n) for (let a = 0; a < w - 1; a += n) at.push([ci + a, cj + b]);
    let all = true;
    for (const [i, j] of at) if (!this.get(1, i, j)) all = false;
    if (!all) return false;
    for (const [i, j] of at) {
      const t = this.get(1, i, j)!, off = this.off(t), m = CELLS[0];
      let fine = off < this.reach[0] + 30;
      if (fine) {
        // (asked for a little before they are wanted)
        const four: Tile[] = [];
        for (let b = 0; b < n; b += m) for (let a = 0; a < n; a += m) if (i + a < this.T.nx - 1 && j + b < this.T.nz - 1) { const q = this.get(0, i + a, j + b); if (q) four.push(q); else fine = false; }
        if (fine && off < this.reach[0]) { for (const q of four) this.show(q, seen); continue; }
      }
      this.show(t, seen);
    }
    return true;
  }

  /** put away what wasn't asked for this time */
  end() {
    for (const t of this.tiles.values()) if (t.used !== this.frame) {
      t.mesh.visible = false;
      if (this.frame - t.used > 240) { this.tiles.delete(t.key); this.spare[t.kind].push(t); }
    }
    for (const t of this.shown) t.mesh.visible = true;
    this.shown.length = 0;
  }
  private readonly shown: Tile[] = [];
  private show(t: Tile, seen: boolean) { if (seen && !t.empty) this.shown.push(t); }

  private off(t: Tile) { return this.box.copy(t.mesh.geometry.boundingBox!).distanceToPoint(this.eye.value); }

  private get(kind: 0 | 1, ci: number, cj: number): Tile | null {
    const key = (cj * this.T.nx + ci) * 2 + kind;
    let t = this.tiles.get(key);
    if (!t) {
      if (this.left <= 0) return null;
      this.left--;
      t = this.spare[kind].pop() ?? this.make(kind);
      t.key = key; t.ci = ci; t.cj = cj;
      this.fill(t);
      this.tiles.set(key, t);
    }
    if (t.used !== this.frame) { t.used = this.frame; t.mesh.visible = false; }
    return t;
  }

  private make(kind: 0 | 1): Tile {
    const geo = new THREE.BufferGeometry(), at = (name: string, a: THREE.TypedArray, n: number, norm = false) => geo.setAttribute(name, new THREE.BufferAttribute(a, n, norm).setUsage(THREE.DynamicDrawUsage));
    at('position', new Float32Array(POINTS * 3), 3);
    at('aLow', new Float32Array(POINTS), 1);
    at('normal', new Int16Array(POINTS * 4), 4, true);
    at('color', new Float32Array(POINTS * 3), 3);
    at('cover', new Uint16Array(POINTS * 4), 4, true);
    geo.setIndex(this.whole);
    geo.boundingBox = new THREE.Box3(new THREE.Vector3(), new THREE.Vector3());
    geo.boundingSphere = new THREE.Sphere();
    const mesh = new THREE.Mesh(geo, this.mats[kind]);
    mesh.renderOrder = kind ? 5 : 4.9; // (after all that stands on it, as the pieces of the land; the nearest first)
    mesh.receiveShadow = kind === 0;
    mesh.matrixAutoUpdate = false;
    mesh.visible = false;
    this.T.group.add(mesh);
    return { key: -1, kind, ci: 0, cj: 0, mesh, own: new THREE.BufferAttribute(new Uint16Array(SIDE * SIDE * 6), 1).setUsage(THREE.DynamicDrawUsage), used: -1, empty: false };
  }

  /** the ground of a tile (about half a millisecond) */
  private fill(t: Tile) {
    const { T, grid: G } = this, n = CELLS[t.kind], N = n + 1, k = SIDE / n, step = 8 / k, geo = t.mesh.geometry;
    for (let b = 0, o = 0; b < N; b++) for (let a = 0; a < N; a++, o += 10) T.corner(Math.min(T.nx - 1, t.ci + a), Math.min(T.nz - 1, t.cj + b), G, o);
    const [pos, low, nor, col, cov] = ['position', 'aLow', 'normal', 'color', 'cover'].map((q) => geo.getAttribute(q) as THREE.BufferAttribute);
    const P = pos.array as Float32Array, Lo = low.array as Float32Array, No = nor.array as Int16Array, Co = col.array as Float32Array, Cv = cov.array as Uint16Array;
    let min = Infinity, max = -Infinity;
    const X = T.x0 + t.ci * 8, Z = T.z0 + t.cj * 8;
    for (let b = 0, q = 0; b < W; b++) for (let a = 0; a < W; a++, q++) {
      const y = t.kind ? T.fineAt((t.ci << 1) + a, (t.cj << 1) + b) : T.finest((t.ci << 2) + a, (t.cj << 2) + b);
      const lo = t.kind ? T.between8((t.ci << 1) + a, (t.cj << 1) + b) : T.between4((t.ci << 2) + a, (t.cj << 2) + b);
      P[q * 3] = X + a * step; P[q * 3 + 1] = y; P[q * 3 + 2] = Z + b * step;
      Lo[q] = lo;
      if (y < min) min = y; if (y > max) max = y; if (lo < min) min = lo; if (lo > max) max = lo;
      // everything else lies over the 8 m triangles as it does on the pieces of the land
      const ia = Math.min(n - 1, (a / k) | 0), ib = Math.min(n - 1, (b / k) | 0), u = a / k - ia, v = b / k - ib, A = (ib * N + ia) * 10, B = A + N * 10, D = A + 10, C = B + 10;
      const one = u + v < 1, wa = one ? 1 - u - v : 0, wc = one ? 0 : u + v - 1, wb = one ? v : 1 - u, wd = one ? u : 1 - v;
      const at = (c: number) => G[A + c] * wa + G[B + c] * wb + G[C + c] * wc + G[D + c] * wd;
      No[q * 4] = at(0) * 32767; No[q * 4 + 1] = at(1) * 32767; No[q * 4 + 2] = at(2) * 32767;
      Co[q * 3] = at(3); Co[q * 3 + 1] = at(4); Co[q * 3 + 2] = at(5);
      for (let c = 0; c < 4; c++) Cv[q * 4 + c] = at(6 + c) * 65535;
    }
    for (const a of [pos, low, nor, col, cov]) a.needsUpdate = true;
    // without what the pieces of the land keep for themselves, and what lies past the map's edge
    let holes = 0;
    const gone = (i: number, j: number) => i >= T.nx - 1 || j >= T.nz - 1 || T.patchOf[j * T.nx + i] >= 0;
    for (let b = 0; b < n; b++) for (let a = 0; a < n; a++) if (gone(t.ci + a, t.cj + b)) holes++;
    if (holes) {
      const idx = t.own.array as Uint16Array;
      let p = 0;
      for (let b = 0; b < n; b++) for (let a = 0; a < n; a++) {
        if (gone(t.ci + a, t.cj + b)) continue;
        for (let v = 0; v < k; v++) for (let u = 0; u < k; u++) p = quad(idx, p, a * k + u, b * k + v);
      }
      t.own.needsUpdate = true;
      geo.setIndex(t.own);
      geo.setDrawRange(0, p);
    } else { geo.setIndex(this.whole); geo.setDrawRange(0, Infinity); }
    t.empty = holes === n * n;
    geo.boundingBox!.min.set(X, min, Z); geo.boundingBox!.max.set(X + n * 8, max, Z + n * 8);
    geo.boundingBox!.getBoundingSphere(geo.boundingSphere!);
  }
}

/** two triangles, split as Terrain.heightAt splits a cell */
function quad(idx: Uint16Array, p: number, a: number, b: number) {
  const k = b * W + a;
  idx[p] = k; idx[p + 1] = k + W; idx[p + 2] = k + 1; idx[p + 3] = k + W; idx[p + 4] = k + W + 1; idx[p + 5] = k + 1;
  return p + 6;
}
