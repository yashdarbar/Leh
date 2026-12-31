// The top of Chang La: snow ploughed up along the road, prayer flags strung over it and heaped on the stones round
// the chorten, tall banners, a tin tea stall with its benches, parked motorbikes, an army hut, and dry snow blowing
// through it all. (The chorten, the mani wall and the board are in props.ts; the snow on the ground is in rock.ts and
// the wet road in road.ts.)
import * as THREE from 'three';
import type { Layout } from './layout';
import { ROAD_HALF } from './layout';
import type { Terrain } from './terrain';
import { WHEELS, type Colliders } from './colliders';
import { makeNearest, type Polyline } from './polyline';
import { mulberry32, Simplex2 } from './noise';
import { Merge, Flags, mat, COL, NIGHT_SPOTS } from './kit';
import { K } from './buildmat';
import { noiseTexture } from './noisetex';
import { atTimes, inGrey, numAtTimes } from './daytime';
import { PASS_WIND, passAt, passHigh, passSnow, uPassTime, uStall } from './passair';
import { buildSnowfall, flurry } from './snowfall';
import { GUST_GLSL, uGust } from './wind';

/** places along the pass: metres past the top, and metres out from the road's middle (+ is the chorten's side) */
type Spot = { x: number; z: number; y: number; yaw: number };
const HEAP = { ds: 0, a: 17, r: 5.2 }; // the stones round the chorten
const STALL = { ds: 7, a: -13.6 };
const HUT = { ds: -24, a: -17 };
/** kept clear of the boulders and shrubs that are strewn everywhere (ds, a, radius) */
const CLEAR = [[HEAP.ds, HEAP.a, 6], [STALL.ds, STALL.a, 6.5], [HUT.ds, HUT.a, 6], [-6, -16, 6], [0, -9.5, 4], [6, -9.5, 4.5], [13, 15, 7], [-9, 11, 3]];

export function passSpots(L: Layout) {
  const p = [0, 0, 0, 0, 0];
  const at = (ds: number, a: number): Spot => { L.road.at(L.sChangLa + ds, p); return { x: p[0] - p[4] * a, y: p[1], z: p[2] + p[3] * a, yaw: Math.atan2(p[3], p[4]) }; };
  const keep = CLEAR.map(([ds, a, r]) => ({ ...at(ds, a), r }));
  return { at, cleared: (x: number, z: number, r: number) => keep.some((k) => Math.hypot(k.x - x, k.z - z) < k.r + r) };
}

/** Snow pushed up along both sides of a road, from one place to another (`at`: metres along, metres out from its middle);
 *  `stand`: how much of it there is, 0..1. */
export function ploughed(T: Terrain, road: Polyline, at: (ds: number, a: number) => { x: number; z: number }, from: number, to: number, low: boolean, seed: number, stand: (ds: number, side: number) => number) {
  const noise = new Simplex2(seed), nr = makeNearest(), g = (x: number, z: number) => T.heightAt(x, z);
  const step = low ? 2.4 : 1.5, rows = Math.round((to - from) / step) + 1;
  // (metres from the road's middle, and how much of the bank's height is there; dirtiest at the road's side)
  const shape = [[4.72, -0.3], [4.95, 0.34], [5.35, 0.8], [5.9, 1], [6.6, 0.74], [7.5, 0.32], [8.7, -0.3]], W = shape.length;
  const pos: number[] = [], foot: number[] = [], thin: number[] = [], idx: number[] = [];
  for (const side of [-1, 1]) {
    const first = pos.length / 3;
    for (let r = 0; r < rows; r++) {
      const ds = r * step + from;
      const lump = 0.62 + 0.5 * noise.noise(ds / 23, side * 7) + 0.3 * noise.noise(ds / 6.1, side * 3 + 40);
      const high = 1.05 * stand(ds, side) * Math.max(0, lump);
      const out = 0.3 * noise.noise(ds / 9, side * 5 + 9);
      for (let k = 0; k < W; k++) {
        const a = side * (4.72 + (shape[k][0] - 4.72) * (0.3 + 0.7 * Math.min(1, high / 0.7)) + (k === 0 ? 0 : (out + 0.22 * noise.noise(ds / 2.3, side * 9 + k * 0.4)) * Math.min(1, 0.4 + k / 5)) + (k > 3 ? high * 0.5 : 0));
        const s = at(ds, a);
        let h = shape[k][1] < 0 ? shape[k][1] : high * shape[k][1] * (1 + 0.42 * noise.noise(s.x / 1.9, s.z / 1.9) + 0.3 * noise.noise(s.x / 0.83, s.z / 0.83));
        // nothing where the bank has run out, or where another bend of the road passes
        if (high < 0.14 || (road.nearest(s.x, s.z, 9, nr) && nr.d < Math.abs(a) - 0.5)) h = Math.min(h, -0.3) - 0.2;
        pos.push(s.x, g(s.x, s.z) + h, s.z);
        thin.push(Math.max(k === W - 1 ? 1 : k === W - 2 ? 0.6 : k === W - 3 ? 0.2 : 0, 1 - high / 0.45));
        foot.push(k <= 1 ? 1 : k === 2 ? 0.62 : k === 3 ? 0.25 : 0);
      }
    }
    for (let r = 0; r < rows - 1; r++) for (let k = 0; k < W - 1; k++) {
      const a = first + r * W + k, b = a + W;
      if (side > 0) idx.push(a, a + 1, b, b, a + 1, b + 1); else idx.push(a, b, a + 1, b, b + 1, a + 1);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('aFoot', new THREE.Float32BufferAttribute(foot, 1));
  geo.setAttribute('aThin', new THREE.Float32BufferAttribute(thin, 1));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  geo.computeBoundingSphere();
  const m = new THREE.Mesh(geo, snowBank());
  m.receiveShadow = true;
  m.castShadow = !low;
  m.matrixAutoUpdate = false;
  return m;
}

export function buildPass(L: Layout, T: Terrain, colliders: Colliders, low: boolean, material: THREE.Material, flags: Flags, stone: (m: THREE.Matrix4, shade: number, snow?: boolean) => void) {
  const group = new THREE.Group();
  const rnd = mulberry32(5360);
  const g = (x: number, z: number) => T.heightAt(x, z);
  const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
  const { at } = passSpots(L);
  const M = new Merge();

  // --- the snow ploughed up along both sides of the road ---------------------------------------
  {
    const reach = 250;
    const open = (ds: number, side: number) => { // how much of it stands: not before the stall, the chorten, the board
      const gap = (a: number, b: number) => THREE.MathUtils.smoothstep(ds, a - 5, a) * (1 - THREE.MathUtils.smoothstep(ds, b, b + 5));
      return (1 - (side < 0 ? gap(-13, 15) : gap(-9, 21))) * (1 - (side < 0 ? 0.6 * gap(-35, -26) : 0)) * (1 - THREE.MathUtils.smoothstep(Math.abs(ds), reach - 90, reach - 5));
    };
    group.add(ploughed(T, L.road, at, -reach, reach, low, 536, open));
    // lumps that have rolled off it
    for (let k = 0; k < (low ? 70 : 130); k++) {
      const side = rnd() < 0.5 ? -1 : 1, ds = (rnd() * 2 - 1) * (reach - 60), a = side * (4.35 + rnd() * rnd() * 1.3), sc = 0.1 + rnd() * rnd() * 0.3, turn = rnd() * 6.28, tip = rnd() - 0.5;
      if (open(ds, side) < 0.6) continue;
      const s = at(ds, a);
      stone(mat(s.x, g(s.x, s.z) + sc * 0.25, s.z, turn, sc * 1.3, sc, sc * 1.1, tip, tip), 0.5, true);
    }
  }

  // --- the heap of stones round the chorten, and the flags laid over it and strung from it --------
  const c = at(HEAP.ds, HEAP.a);
  const heap = (r: number) => 1.75 * Math.exp(-((r / 3.4) ** 2)); // its height
  for (let k = 0; k < 34; k++) {
    const r = 1.9 + Math.sqrt(rnd()) * (HEAP.r - 1.7), a = k * 2.4 + rnd() * 0.7, x = c.x + Math.cos(a) * r, z = c.z + Math.sin(a) * r, sc = 0.45 + rnd() * 0.65;
    stone(mat(x, g(x, z) + heap(r) - sc * 0.35, z, rnd() * 6.28, sc * (0.9 + rnd() * 0.5), sc * (0.7 + rnd() * 0.4), sc, (rnd() - 0.5) * 0.6, (rnd() - 0.5) * 0.6), rnd());
  }
  colliders.add(c.x, c.z, 4.3);
  const onHeap = (r: number, a: number, up: number) => { const x = c.x + Math.cos(a) * r, z = c.z + Math.sin(a) * r; return V(x, g(x, z) + heap(r) + up, z); };
  for (let k = 0; k < (low ? 52 : 80); k++) {
    // old strings tangled over the stones
    const a = rnd() * 6.28, r = 1.7 + rnd() * 2.6, b = a + (rnd() - 0.5) * 1.7;
    flags.string(onHeap(r, a, 0.45 + rnd() * 0.5), onHeap(1.6 + rnd() * 4.4, b, 0.35 + rnd() * 0.3), 0.03, 0.3 + rnd() * 0.12);
  }
  const mastTop = V(c.x, g(c.x, c.z) + 8.6, c.z);

  // poles along both sides of the road, strings from each to the next, and over the road from side to side
  const pole = (ds: number, a: number, high: number, r = 0.06) => {
    const s = at(ds, a), y = g(s.x, s.z);
    M.base = y;
    M.add('cylLo', 0x5a4a3a, mat(s.x, y + high / 2 - 0.3, s.z, 0, r, high + 0.6, r, (rnd() - 0.5) * 0.05, (rnd() - 0.5) * 0.05), 0.08, K.wood);
    colliders.add(s.x, s.z, 0.3);
    return V(s.x, y + high, s.z);
  };
  const right = [-27, -20.5, 1.5, 15.5, 23, 31].map((ds, i) => pole(ds, 7.4 + (i % 2) * 0.7, 6.4 + rnd() * 0.8));
  const left = [-22, -17.5, 3, 14.5, 20.5, 27.5].map((ds, i) => pole(ds, -7.6 - (i % 2) * 0.6, 6.4 + rnd() * 0.8));
  for (const row of [right, left]) for (let i = 0; i + 1 < row.length; i++) {
    flags.string(row[i], row[i + 1], 0.07, 0.36);
    if (i % 2 === 0) flags.string(row[i].clone().setY(row[i].y - 0.5), row[i + 1].clone().setY(row[i + 1].y - 0.4), 0.1, 0.32);
  }
  for (let i = 0; i < right.length; i++) {
    flags.string(right[i], left[i], 0.055, 0.36);
    if (i + 1 < left.length) flags.string(right[i].clone().setY(right[i].y - 0.25), left[i + 1], 0.05, 0.34);
    if (i > 0 && i % 2 === 0) flags.string(right[i].clone().setY(right[i].y - 0.1), left[i - 1], 0.05, 0.34);
  }
  for (const p of [...right, left[1], left[2], left[3]]) flags.string(mastTop, p, 0.045, 0.36);
  // and out from the chorten's mast to the ground on every side but the road's
  for (let k = 0; k < (low ? 14 : 22); k++) {
    const a = k * 2.4 + rnd() * 0.4, r = 10 + rnd() * 13, x = c.x + Math.cos(a) * r, z = c.z + Math.sin(a) * r;
    if (L.road.nearest(x, z, 30, near) && near.d < ROAD_HALF + 5) continue;
    flags.string(mastTop.clone().setY(mastTop.y - rnd() * 1.5), V(x, g(x, z) + 0.35, z), 0.05, 0.3 + rnd() * 0.14);
    if (k % 3 === 0) stone(mat(x, g(x, z) + 0.05, z, rnd() * 6, 0.45, 0.4, 0.45), rnd());
  }

  // tall poles with a long narrow banner down each (darchor)
  const cloths = [0x2f62c0, 0xeeebe2, 0xc23028, 0x2e8c48, 0xe4b22c];
  [[-11, 10.5, 7.4], [-14.5, 15, 8.6], [-9, 21.5, 7.8], [8, 21, 8.2], [14, 19.5, 9], [20, 17.5, 7.6], [24.5, 13.5, 8.4], [17.5, -11.5, 7.2], [-14, -12.2, 7.8]].forEach(([ds, a, h], i) => {
    const top = pole(ds, a, h, 0.07);
    flags.banner(V(top.x, top.y - 0.15, top.z), h - 1.3, 0.62, cloths[i % 5]);
    M.add('sphereLo', COL.gold, mat(top.x, top.y + 0.02, top.z, 0, 0.12, 0.12, 0.12));
  });

  // --- the tea stall ---------------------------------------------------------------------------
  {
    const s = at(STALL.ds, STALL.a), ry = s.yaw - Math.PI / 2; // (its front, +z, towards the road)
    const cs = Math.cos(ry), sn = Math.sin(ry), W = 6.4, D = 3.8;
    const to = (lx: number, lz: number) => [s.x + lx * cs + lz * sn, s.z - lx * sn + lz * cs] as const;
    let y = -1e9, lo = 1e9;
    for (const [u, v] of [[-W / 2, -D / 2], [W / 2, -D / 2], [-W / 2, D / 2], [W / 2, D / 2], [0, 0]]) { const h = g(...to(u, v)); y = Math.max(y, h); lo = Math.min(lo, h); }
    y += 0.12;
    M.base = lo;
    const part = (kind: Parameters<Merge['add']>[0], col: number, lx: number, ly: number, lz: number, sx: number, sy: number, sz: number, k: number, rx = 0, rz = 0, turn = 0, jitter = 0) => {
      const [x, z] = to(lx, lz);
      M.add(kind, col, mat(x, y + ly, z, ry + turn, sx, sy, sz, rx, rz), jitter, k);
    };
    const TIN = 0x6d8f93, WOOD = 0x6b4a32, PLANK = 0x8a6a48;
    part('box', COL.footing, 0, (lo - 0.8 - y) / 2 + 0.05, 0, W + 0.3, y - lo + 0.9, D + 0.3, K.stone);
    // tin walls on a timber frame: the back, the sides, and the front as high as the counter, open above it
    part('box', TIN, 0, 1.15, -D / 2, W, 2.2, 0.06, K.sheet);
    part('box', TIN, -W / 2, 1.2, 0, 0.06, 2.3, D, K.sheet);
    part('box', TIN, W / 2, 1.2, 0, 0.06, 2.3, D, K.sheet);
    part('box', 0x3f6f86, -W * 0.13, 0.55, D / 2 - 0.05, W * 0.72, 1.0, 0.07, K.sheet);
    part('box', TIN, -W * 0.13, 2.36, D / 2 - 0.02, W * 0.76, 0.34, 0.06, K.sheet);
    for (const u of [-W / 2, W * 0.235, W / 2]) part('box', WOOD, u, 1.27, D / 2, 0.11, 2.5, 0.11, K.wood);
    for (const u of [-W / 2, W / 2]) part('box', WOOD, u, 1.12, -D / 2, 0.11, 2.2, 0.11, K.wood);
    part('box', 0x15110e, 0, 1.1, -D / 2 + 0.05, W - 0.1, 2.1, 0.03, K.paint); // (dark inside)
    part('box', PLANK, -W * 0.13, 1.09, D / 2 + 0.02, W * 0.74, 0.07, 0.62, K.wood);
    // the roof: sheets sloping to the back, held down with stones, snow left on the shaded half
    const tilt = -0.13;
    part('box', 0x86452f, 0, 2.55, 0.12, W + 0.7, 0.06, D + 1.25, K.sheet, tilt);
    for (let k = 0; k < 9; k++) { const u = (rnd() - 0.5) * (W - 0.4), v = (rnd() - 0.5) * (D - 0.3); part('sphereLo', 0x7d746a, u, 2.62 + v * 0.13, v, 0.16 + rnd() * 0.08, 0.12, 0.15, K.stone, 0, 0, rnd() * 3); }
    part('rbox', 0xdfe5ee, -0.9, 2.42, -1.35, W * 0.62, 0.2, 1.7, K.plaster, tilt);
    part('rbox', 0xdfe5ee, 1.9, 2.4, -1.65, W * 0.36, 0.14, 1.0, K.plaster, tilt);
    // the stove's pipe
    part('cylLo', 0x3a3633, W * 0.36, 2.9, -D * 0.28, 0.075, 1.5, 0.075, K.tin);
    part('cone', 0x3a3633, W * 0.36, 3.72, -D * 0.28, 0.17, 0.16, 0.17, K.tin);
    // on the counter: two kettles on a stove, glasses, jars, packets; more of it on the shelves behind
    part('box', 0x3c3a38, -2.1, 1.2, D / 2 - 0.02, 0.85, 0.16, 0.4, K.tin);
    for (const u of [-2.32, -1.9]) {
      part('sphere', 0xb9bcbd, u, 1.42, D / 2 - 0.02, 0.15, 0.14, 0.15, K.tin);
      part('cylLo', 0xb9bcbd, u, 1.55, D / 2 - 0.02, 0.06, 0.07, 0.06, K.tin);
      part('cylLo', 0xb9bcbd, u + 0.17, 1.45, D / 2 - 0.02, 0.022, 0.18, 0.022, K.tin, 0, -0.9);
    }
    for (let k = 0; k < 6; k++) part('cylLo', 0xc98a4a, -1.35 + k * 0.11, 1.18, D / 2 + 0.1 - (k % 2) * 0.12, 0.035, 0.1, 0.035, K.glass);
    const goods = [0xe8b81f, 0xd8342a, 0xe8b81f, 0x2c7fc4, 0xf0ede4, 0x3f9a4a, 0xe27a22];
    for (let k = 0; k < 8; k++) part('box', goods[k % 7], -0.5 + k * 0.17, 1.22, D / 2 - 0.04 + (rnd() - 0.5) * 0.1, 0.13, 0.17 + rnd() * 0.08, 0.1, K.paint, 0, 0, (rnd() - 0.5) * 0.5);
    for (const h of [1.05, 1.5, 1.95]) {
      part('box', PLANK, -0.6, h, -D / 2 + 0.24, 4.2, 0.04, 0.34, K.wood);
      for (let k = 0; k < (low ? 11 : 19); k++) part('box', goods[Math.floor(rnd() * 7)], -2.55 + k * (low ? 0.39 : 0.215), h + 0.14, -D / 2 + 0.24, 0.12 + rnd() * 0.06, 0.18 + rnd() * 0.08, 0.14, K.paint);
    }
    // gas, water, a drum of kerosene
    part('cylLo', 0xb23327, W / 2 + 0.4, 0.33, -0.9, 0.17, 0.62, 0.17, K.tin);
    part('rbox', 0x2f6fb5, W / 2 + 0.42, 0.18, -0.35, 0.24, 0.42, 0.34, K.tin);
    part('rbox', 0x2f6fb5, W / 2 + 0.46, 0.18, 0.1, 0.24, 0.42, 0.34, K.tin, 0, 0, 0.4);
    // planks to sit on before it, tables of old cable drums, red plastic chairs
    const down = (lx: number, lz: number) => g(...to(lx, lz)) - y; // (they stand on the ground)
    for (const [u, v] of [[-3.6, 4.0], [0.2, 3.7]]) {
      const h = down(u, v);
      part('cyl', PLANK, u, h + 0.7, v, 0.5, 0.06, 0.5, K.wood);
      part('cylLo', WOOD, u, h + 0.35, v, 0.16, 0.7, 0.16, K.wood);
      for (let k = 0; k < 3; k++) part('cylLo', 0xc98a4a, u - 0.15 + k * 0.17, h + 0.78, v + (k % 2) * 0.16, 0.035, 0.1, 0.035, K.glass);
    }
    for (const [u, v, w] of [[-1.7, 3.4, 1.9], [2.4, 3.3, 1.8]]) {
      const h = down(u, v);
      part('box', PLANK, u, h + 0.45, v, w, 0.06, 0.3, K.wood);
      for (const e of [-1, 1]) part('box', COL.footing, u + e * w * 0.38, h + 0.18, v, 0.26, 0.48, 0.28, K.stone);
      const [x, z] = to(u, v);
      colliders.seats.add(x, y + h + 0.48, z, { along: ry, long: w - 0.4 });
    }
    for (const [u, v, t, col] of [[-4.5, 4.1, 1.3, 0xb5281f], [-3.5, 4.95, 3.0, 0xb5281f], [0.3, 4.6, 2.9, 0x2a5f9c], [1.2, 3.8, -1.7, 0xb5281f]]) {
      const h = down(u, v), c2 = Math.cos(t), s2 = Math.sin(t);
      const q = (lx: number, ly: number, lz: number, sx: number, sy: number, sz: number) => part('box', col, u + lx * c2 + lz * s2, h + ly, v - lx * s2 + lz * c2, sx, sy, sz, K.tin, 0, 0, t);
      q(0, 0.43, 0, 0.44, 0.04, 0.44); q(0, 0.68, -0.21, 0.44, 0.46, 0.035);
      for (const e of [-1, 1]) for (const f of [-1, 1]) q(e * 0.19, 0.2, f * 0.19, 0.04, 0.44, 0.04);
      const [x, z] = to(u, v);
      colliders.seats.add(x, y + h + 0.45, z, { face: ry + t });
    }
    const [sx, sz] = to(0, 0);
    colliders.add(sx, sz, 2.4, WHEELS);
    for (const u of [-2.4, 2.4]) colliders.add(...to(u, 0), 2.0, WHEELS);
    colliders.walls.add(sx, sz, ry, W + 0.3, D + 0.3);
    // its board over the front, a lamp under the eave, flags along the edge
    const board = signPlane(low);
    const [bx, bz] = to(-0.2, D / 2 + 0.74);
    board.position.set(bx, y + 3.02, bz);
    board.rotation.set(0, ry, 0);
    board.updateMatrix();
    board.matrixAutoUpdate = false;
    group.add(board);
    part('box', WOOD, -0.2, 3.02, D / 2 + 0.7, 5.1, 0.86, 0.05, K.wood);
    const lamp = to(-0.6, D / 2 + 0.3);
    NIGHT_SPOTS.porch.push(lamp[0], y + 2.25, lamp[1]);
    const glow = uStall.value.set(lamp[0], y + 2.2, lamp[1], 0); // (kept: the fire above Spangmik borrows the uniform, party.ts)
    numAtTimes([0, 0, 0, 3.4, 3.4], (v) => { glow.w = v; });
    const l = to(-W / 2 - 0.3, D / 2 + 0.72), r = to(W / 2 + 0.3, D / 2 + 0.72);
    flags.string(V(l[0], y + 2.66, l[1]), V(r[0], y + 2.66, r[1]), 0.015, 0.2);
    flags.string(V(r[0], y + 2.8, r[1]), left[3], 0.05, 0.3);
    flags.string(V(l[0], y + 2.8, l[1]), left[2], 0.05, 0.3);
  }

  // --- motorbikes on their stands, loaded for the road ------------------------------------------
  [[-2.6, -8.7, 0.5, 0x7a1f1a], [-1.1, -8.9, 0.62, 0x23262a], [0.5, -8.6, 0.42, 0x2f4a3a]].forEach(([ds, a, turn, col], i) => {
    const s = at(ds, a);
    motorbike(M, s.x, g(s.x, s.z), s.z, s.yaw - Math.PI / 2 - turn, col, i);
    colliders.add(s.x, s.z, 0.7);
  });

  // --- the army's hut (a white half-barrel), oil drums, painted stones round the chorten ----------
  {
    const s = at(HUT.ds, HUT.a), y = Math.min(g(s.x + 2, s.z + 2), g(s.x - 2, s.z - 2), g(s.x, s.z));
    M.base = y;
    M.add('cyl', 0xe4e6e2, mat(s.x, y + 0.15, s.z, s.yaw + Math.PI / 2, 2.35, 8, 2.35, 0, Math.PI / 2), 0, K.sheet);
    const f = V(Math.sin(s.yaw), 0, Math.cos(s.yaw)); // (its end, up the road)
    M.add('box', 0x3d5a46, mat(s.x + f.x * 4.02, y + 1.05, s.z + f.z * 4.02, s.yaw, 0.95, 1.9, 0.06), 0, K.wood);
    M.add('box', 0x1b2127, mat(s.x + f.x * 4.02 + f.z * 1.25, y + 1.35, s.z + f.z * 4.02 - f.x * 1.25, s.yaw, 0.6, 0.6, 0.05), 0, K.glass);
    for (const e of [-2.2, 0, 2.2]) colliders.add(s.x + f.x * e, s.z + f.z * e, 2.4);
    for (let k = 0; k < 6; k++) {
      const d = at(-13.5 + (k % 3) * 0.75, -17.5 - Math.floor(k / 3) * 0.72), h = g(d.x, d.z);
      M.add('cyl', k === 4 ? 0x8a3a24 : 0x44604c, mat(d.x, h + 0.42, d.z, rnd() * 6, 0.29, 0.88, 0.29), 0.05, K.tin);
    }
    const d = at(-12.4, -19.6);
    colliders.add(d.x, d.z, 1.2);
    for (let k = 0; k < 15; k++) {
      const q = at(-9 + k * 2.1, 10.2 + Math.sin(k * 1.3) * 0.12), h = g(q.x, q.z);
      M.add('sphereLo', k % 3 ? 0xdedacf : 0x9c4a3a, mat(q.x, h + 0.05, q.z, rnd() * 6, 0.24 + rnd() * 0.06, 0.2, 0.2, rnd() * 0.4), 0.05, K.plaster);
    }
  }
  const all = M.build(material);
  if (all) group.add(all);

  const blown = blownSnow(low);
  group.add(blown.points);
  const falling = buildSnowfall(low, flags.uniforms);
  group.add(falling.points);

  return {
    group, falling,
    update(t: number, camera: THREE.PerspectiveCamera, viewH: number, grey: number) {
      uPassTime.value = t;
      blown.update(t, camera, passAt(camera.position.x, camera.position.z) * passHigh(camera.position.y), T.groundAt(camera.position.x, camera.position.z), viewH);
      falling.update(camera, flurry(t, grey) * passSnow(camera.position.x, camera.position.y, camera.position.z), viewH);
    },
  };
}
const near = makeNearest();

/** Snow pushed off a road: lumpy, grey with grit at the foot, in the layers of one ploughing after another. */
function snowBank() {
  const m = new THREE.MeshLambertMaterial();
  m.onBeforeCompile = (sh) => {
    sh.uniforms.tNoise = { value: noiseTexture() };
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float aFoot;\nattribute float aThin;\nvarying float vThin;\nvarying float vFoot;\nvarying vec3 vBankW;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvFoot = aFoot;\nvThin = aThin;\nvBankW = position;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform sampler2D tNoise;\nvarying float vThin;\nvarying float vFoot;\nvarying vec3 vBankW;')
      .replace('#include <color_fragment>', `#include <color_fragment>
{
  vec3 P = vBankW;
  float n1 = texture2D(tNoise, P.xz / 7.3).r, n2 = texture2D(tNoise, P.xz / 1.7 + P.y * 0.3).r, n3 = texture2D(tNoise, P.xz / 0.7 + 0.3).a;
  // it melts away raggedly where it is thin
  float melt = vThin + (n2 - 0.5) * 0.9 + (n1 - 0.5) * 0.5;
  if (melt > 0.72) discard;
  float layer = texture2D(tNoise, vec2(P.y * 0.9 + n1 * 0.5, P.x * 0.012 + P.z * 0.012)).a;
  vec3 snow = vec3(0.84, 0.87, 0.92) * (0.84 + 0.2 * n2);
  float grime = smoothstep(0.25, 0.95, vFoot + (n2 - 0.5) * 0.9 + (n1 - 0.5) * 0.7) * 0.9;
  grime = max(grime, 0.6 * smoothstep(0.5, 0.62, layer) * (0.3 + vFoot));
  grime = max(grime, 0.75 * smoothstep(0.66, 0.74, n3) * (0.25 + 0.75 * vFoot));
  diffuseColor.rgb = mix(snow, vec3(0.27, 0.235, 0.205) * (0.7 + 0.6 * n3), clamp(grime, 0.0, 0.9));
  // (the last of it is wet and full of sand, so that it ends on the ground and not like torn paper)
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.3, 0.235, 0.17) * (0.75 + 0.5 * n3), 0.92 * smoothstep(0.5, 0.71, melt));
}`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
{
  vec2 lump = (texture2D(tNoise, vBankW.xz / 4.1).gb - 0.5) * 1.3 + (texture2D(tNoise, vBankW.xz / 1.3 + 0.6).gb - 0.5) * 1.3;
  normal = normalize(normal - (viewMatrix * vec4(lump.x, 0.0, lump.y, 0.0)).xyz);
}`);
  };
  m.customProgramCacheKey = () => 'snowbank';
  return m;
}

/** The stall's painted board. */
function signPlane(low: boolean) {
  const cv = document.createElement('canvas');
  cv.width = low ? 512 : 1024; cv.height = cv.width * 0.16;
  const x = cv.getContext('2d')!, k = cv.width / 1024;
  x.fillStyle = '#b3261e'; x.fillRect(0, 0, cv.width, cv.height);
  x.fillStyle = '#f3ead2'; x.fillRect(8 * k, 8 * k, cv.width - 16 * k, 5 * k); x.fillRect(8 * k, cv.height - 13 * k, cv.width - 16 * k, 5 * k);
  x.textAlign = 'center'; x.textBaseline = 'middle';
  x.fillStyle = '#ffe27a'; x.font = `900 ${74 * k}px "Arial Black", Arial, sans-serif`;
  x.fillText('CHANG LA TEA STALL', cv.width / 2, 62 * k, cv.width - 60 * k);
  x.fillStyle = '#ffffff'; x.font = `700 ${36 * k}px Arial, sans-serif`;
  x.fillText('HOT TEA  ·  BUTTER TEA  ·  MAGGI  ·  MOMOS', cv.width / 2, 124 * k, cv.width - 60 * k);
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  const m = new THREE.MeshLambertMaterial({ map: tex, emissive: 0xffc890, emissiveMap: tex });
  numAtTimes([0, 0, 0, 0.16, 0.2], (v) => { m.emissiveIntensity = v; }); // (its own bulb, behind the board's edge)
  return new THREE.Mesh(new THREE.PlaneGeometry(5, 0.8), m);
}

/** A loaded touring motorbike on its side stand; its front is +z before it is turned by ry. */
export function motorbike(M: Merge, x: number, y: number, z: number, ry: number, paint: number, n: number) {
  const at = mat(x, y, z, ry).multiply(mat(0, 0, 0, 0, 1, 1, 1, 0, 0.16)); // (leaning on the stand)
  const add = (kind: Parameters<Merge['add']>[0], col: number, lx: number, ly: number, lz: number, sx: number, sy: number, sz: number, k: number, rx = 0, rz = 0, turn = 0) =>
    M.add(kind, col, at.clone().multiply(mat(lx, ly, lz, turn, sx, sy, sz, rx, rz)), 0, k);
  M.base = y - 1;
  const BLACK = 0x17181a, STEEL = 0xa9adb0, DARK = 0x3a3c3f, H = Math.PI / 2;
  for (const wz of [0.72, -0.68]) {
    add('torus', BLACK, 0, 0.34, wz, 0.29, 0.29, 0.42, K.paint, 0, 0, H);
    add('cylLo', STEEL, 0, 0.34, wz, 0.075, 0.13, 0.075, K.tin, 0, H);
    add('box', paint, 0, 0.7, wz * 1.0, 0.13, 0.035, 0.46, K.tin, wz > 0 ? -0.1 : 0.2);
  }
  for (const e of [-0.09, 0.09]) add('cylLo', STEEL, e, 0.7, 0.58, 0.026, 0.8, 0.026, K.tin, -0.36);
  add('box', DARK, 0, 0.42, 0.02, 0.24, 0.3, 0.44, K.tin);
  add('cylLo', STEEL, 0, 0.66, 0.1, 0.1, 0.26, 0.11, K.tin, 0.25);
  add('cylLo', STEEL, 0.17, 0.33, -0.42, 0.045, 0.85, 0.045, K.tin, H + 0.1);
  add('box', DARK, 0, 0.62, -0.18, 0.06, 0.05, 1.0, K.tin, -0.12);
  add('sphere', paint, 0, 0.88, 0.17, 0.155, 0.135, 0.3, K.tin);
  add('rbox', BLACK, 0, 0.85, -0.36, 0.27, 0.11, 0.7, K.paint, 0.06);
  add('sphere', STEEL, 0, 0.94, 0.6, 0.1, 0.1, 0.09, K.glass);
  add('cylLo', DARK, 0, 1.1, 0.4, 0.016, 0.78, 0.016, K.tin, 0, H);
  for (const e of [-1, 1]) {
    add('cylLo', BLACK, e * 0.34, 1.1, 0.4, 0.024, 0.13, 0.024, K.paint, 0, H);
    add('box', DARK, e * 0.25, 1.24, 0.42, 0.13, 0.08, 0.02, K.glass);
    add('rbox', n === 1 ? 0x4d5538 : 0x22252a, e * 0.27, 0.62, -0.6, 0.2, 0.36, 0.44, K.cloth);
  }
  add('cylLo', [0xd9772a, 0x2f6fb5, 0x6b7a3a][n % 3], 0, 1.02, -0.68, 0.14, 0.56, 0.14, K.cloth, 0, H);
  add('cylLo', DARK, -0.22, 0.17, -0.05, 0.016, 0.42, 0.016, K.tin, 0, -0.5);
}

/** Dry snow carried on the wind near the camera: small flecks in a box that goes along with it, wrapped round. */
function blownSnow(low: boolean) {
  const n = low ? 1200 : 2400, seed = new Float32Array(n * 4), rnd = mulberry32(77);
  for (let i = 0; i < seed.length; i++) seed[i] = rnd();
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3));
  geo.setAttribute('aSeed', new THREE.BufferAttribute(seed, 4));
  const lit = new THREE.Color(1.0, 0.98, 0.95), shade = new THREE.Color(0x9fb4e0).multiplyScalar(0.62);
  atTimes(lit, [0xffdfba, 0.9], [0xffb890, 0.42], [0x8090c8, 0.13], [0xa8b4d8, 0.09]);
  atTimes(shade, [0x98a8dc, 0.4], [0x8c98d4, 0.18], [0x8090c8, 0.13], [0x8090c8, 0.06]);
  inGrey(shade, 0xc8ced8, 0.78);
  const u = { ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog), uTime: uPassTime, uGust, uCam: { value: new THREE.Vector3() }, uFloor: { value: 0 }, uK: { value: 0 }, uH: { value: 1 }, uLit: { value: lit }, uShade: { value: shade }, uWind: { value: PASS_WIND } };
  const points = new THREE.Points(geo, new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, fog: true, uniforms: u,
    vertexShader: /* glsl */ `
      attribute vec4 aSeed;
      uniform float uTime, uFloor, uK, uH;
      uniform vec3 uCam;
      uniform vec2 uWind;
      ${GUST_GLSL}
      varying float vA;
      #include <fog_pars_vertex>
      void main() {
        const vec2 box = vec2(46.0, 46.0);
        float fast = 0.75 + 0.6 * aSeed.w;
        vec2 p = aSeed.xy * box + uWind * uTime * fast + 1.1 * vec2(sin(uTime * 1.3 + aSeed.z * 40.0), cos(uTime * 1.1 + aSeed.w * 50.0));
        p = mod(p - uCam.xz, box) - 0.5 * box;
        // most of it runs close to the ground
        float up = aSeed.z * aSeed.z * 6.5 + 0.35 * sin(uTime * 1.7 + aSeed.x * 60.0);
        vec3 w = vec3(uCam.x + p.x, uFloor + up, uCam.z + p.y);
        vec4 mvPosition = viewMatrix * vec4(w, 1.0);
        gl_Position = projectionMatrix * mvPosition;
        float px = (0.04 + 0.07 * aSeed.w * aSeed.w) * uH / max(-mvPosition.z, 0.3);
        // it comes in gusts, and fades out at the edge of the box and right before the eye
        vA = uK * clamp(0.25 + 0.85 * gustAt(w.xz), 0.2, 1.0) * (1.0 - smoothstep(15.0, 22.0, length(p))) * smoothstep(0.8, 2.6, -mvPosition.z) * min(1.0, 0.35 + px / 2.4) * (1.0 - 0.4 * aSeed.z);
        gl_PointSize = clamp(px, 1.6, 9.0);
        #include <fog_vertex>
      }`,
    fragmentShader: /* glsl */ `
      uniform vec3 uLit, uShade;
      varying float vA;
      #include <fog_pars_fragment>
      void main() {
        float a = vA * smoothstep(0.5, 0.15, length(gl_PointCoord - 0.5));
        if (a < 0.01) discard;
        gl_FragColor = vec4(mix(uShade, uLit, ridgeSun(fogWorld()) * cloudSun(fogWorld())), a * 0.85);
        #include <colorspace_fragment>
        #include <fog_fragment>
      }`,
  }));
  points.frustumCulled = false;
  points.visible = false;
  let floor: number | null = null;
  return {
    points,
    update(_t: number, camera: THREE.PerspectiveCamera, k: number, ground: number, viewH: number) {
      const on = THREE.MathUtils.smoothstep(k, 0.3, 0.85);
      points.visible = on > 0.01;
      if (!points.visible) { floor = null; return; }
      floor = floor === null || Math.abs(floor - ground) > 6 ? ground : floor + (ground - floor) * 0.08;
      u.uFloor.value = floor;
      u.uCam.value.copy(camera.position);
      u.uK.value = on;
      u.uH.value = viewH / (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2));
    },
  };
}
