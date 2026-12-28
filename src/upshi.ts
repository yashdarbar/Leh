// Upshi, where the road to Manali leaves the Indus: a bazaar along the foot of the rocks, with its shops, eating places and
// houses round an open yard in the mouth of the side valley, chortens and a mani wall on the river's side, poplars, a police
// check post. Beyond it a slope has come down over the road, and nobody goes on: a barrier, and the rocks.
import * as THREE from 'three';
import type { Layout } from './layout';
import { H_SCALE } from './layout';
import type { Terrain } from './terrain';
import { WHEELS, type Colliders } from './colliders';
import { mulberry32 } from './noise';
import { Merge, Flags, mat, COL, NIGHT_SPOTS, NIGHT_LATE, chorten, house, maniWall, boardPicture, signboard } from './kit';
import { K } from './buildmat';
import { motorbike } from './pass';
import { numAtTimes } from './daytime';

type Kind = Parameters<Merge['add']>[0];
type Part = (kind: Kind, col: number, lx: number, ly: number, lz: number, sx: number, sy: number, sz: number, k: number, rx?: number, rz?: number, turn?: number) => void;
/** a shop: what is written over it (and under that, smaller), the board's colour, and its shutter's: down, or (open) rolled up */
interface Shop { name: string; sells: string; board: string; shutter: number; open: boolean }

export function buildUpshi(L: Layout, T: Terrain, colliders: Colliders, low: boolean, material: THREE.Material, flags: Flags,
  stone: (m: THREE.Matrix4, shade: number) => void, tree: (x: number, z: number, kind: 'poplar' | 'willow', rnd: () => number) => void) {
  const group = new THREE.Group(), rnd = mulberry32(6137), M = new Merge(), { branch: { road }, at: HERE } = L.upshi, p = [0, 0, 0, 0, 0];
  const g = (x: number, z: number) => T.heightAt(x, z), H = Math.PI / 2;
  const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
  /** metres past the middle of the village, and metres out from the road's middle (+: the river's side, -: the rocks') */
  const at = (ds: number, a: number) => { road.at(road.start + HERE + ds, p); return { x: p[0] - p[4] * a, y: p[1], z: p[2] + p[3] * a, yaw: Math.atan2(p[3], p[4]) }; };
  /** which way a house there turns to face the road */
  const facing = (yaw: number, a: number) => yaw + (a < 0 ? -H : H);
  const solid = (x: number, z: number, r: number) => colliders.later(x, z, r);
  // (its lights come after all the others: nightlights.ts)
  NIGHT_LATE.panes = NIGHT_SPOTS.panes.length;
  NIGHT_LATE.porch = NIGHT_SPOTS.porch.length;

  /** something W by D on the ground there: its parts by its own frame (+z: its front), and where that is on the map */
  const stand = (ds: number, a: number, W: number, D: number, turn = 0) => {
    const s = at(ds, a), ry = facing(s.yaw, a) + turn, cs = Math.cos(ry), sn = Math.sin(ry);
    const to = (lx: number, lz: number) => [s.x + lx * cs + lz * sn, s.z - lx * sn + lz * cs] as const;
    let hi = -1e9, lo = 1e9;
    for (const [u, v] of [[-1, -1], [1, -1], [-1, 1], [1, 1], [0, 0]]) { const h = g(...to((u * W) / 2, (v * D) / 2)); hi = Math.max(hi, h); lo = Math.min(lo, h); }
    M.base = lo;
    const part: Part = (kind, col, lx, ly, lz, sx, sy, sz, k, rx = 0, rz = 0, turned = 0) => { const [x, z] = to(lx, lz); M.add(kind, col, mat(x, hi + ly, z, ry + turned, sx, sy, sz, rx, rz), 0, k); };
    return { to, part, hi, lo, ry };
  };

  // --- the painted boards: all of them one picture ------------------------------------------------
  const boards: { lines: Parameters<typeof boardPicture>[0]; bg: string; m: THREE.Matrix4 }[] = [], BW = 3, BH = 0.56;
  const board = (name: string, small: string, bg: string, m: THREE.Matrix4) => boards.push({ lines: [{ text: name, size: Math.min(50, 800 / name.length), color: '#fff6df' }, { text: small, size: 23, color: '#ffe08a' }], bg, m });

  // --- shops in a row: whitewashed, with piers between them, a tin roof on posts before them ------
  const GOODS = [0xe8b81f, 0xd8342a, 0x2c7fc4, 0xf0ede4, 0x3f9a4a, 0xe27a22, 0x8a4a9a], TIN = 0x7d8f8c, PLANK = 0x8a6a48, WOOD = 0x6b4a32;
  const shops = (ds: number, a: number, wall: number, row: Shop[], D = 4.4) => {
    const B = 3.4, W = row.length * B, { to, part, hi, lo, ry } = stand(ds, a, W, D), F = D / 2, deep = 1.25;
    part('box', COL.footing, 0, (lo - 0.9 - hi) / 2 + 0.06, 0, W + 0.24, hi - lo + 1.02, D + 0.24, K.stone);
    part('box', wall, 0, 1.6, -deep / 2, W, 3.2, D - deep, K.plaster);
    for (let k = 0; k <= row.length; k++) part('box', wall, (k / row.length - 0.5) * (W - 0.3), 1.6, F - deep / 2 - 0.02, 0.3, 3.2, deep, K.plaster);
    part('box', wall, 0, 2.87, F - 0.14, W - 0.02, 0.66, 0.24, K.plaster);
    part('box', wall, 0, 3.12, F - deep / 2, W - 0.02, 0.16, deep, K.plaster);
    part('box', COL.brush, 0, 3.4, 0, W + 0.3, 0.42, D + 0.3, K.brush);
    part('box', COL.mud, 0, 3.65, 0, W + 0.36, 0.08, D + 0.36, K.plaster);
    // the sheets over the front, held down with stones
    const out = 1.25, tilt = 0.2;
    part('box', TIN, 0, 2.42, F + out / 2, W + 0.2, 0.045, out + 0.15, K.sheet, tilt);
    for (let k = 0; k <= row.length; k++) part('cylLo', WOOD, (k / row.length - 0.5) * (W - 0.1), 1.05, F + out - 0.06, 0.055, 2.5, 0.055, K.wood);
    for (let k = 0; k < row.length * 2; k++) { const v = 0.25 + rnd() * 0.75; part('sphereLo', 0x7d746a, (rnd() - 0.5) * (W - 0.4), 2.44 - (v - out / 2) * tilt + 0.05, F + v, 0.13 + rnd() * 0.06, 0.1, 0.13, K.stone, 0, 0, rnd() * 3); }
    row.forEach((shop, k) => {
      const u = ((k + 0.5) / row.length - 0.5) * W, wide = B - 0.34, [bx, bz] = to(u, F + 0.03);
      board(shop.name, shop.sells, shop.board, mat(bx, hi + 2.93, bz, ry));
      if (!shop.open) { part('box', shop.shutter, u, 1.28, F - 0.2, wide, 2.55, 0.05, K.sheet); part('box', 0x3a3633, u, 0.1, F - 0.17, wide, 0.09, 0.08, K.tin); return; }
      part('box', 0x15110e, u, 1.3, F - deep + 0.03, wide, 2.6, 0.03, K.paint); // (dark inside)
      part('cylLo', shop.shutter, u, 2.42, F - 0.2, 0.16, wide, 0.16, K.sheet, 0, H);
      for (const h of [0.75, 1.3, 1.85]) {
        part('box', PLANK, u, h, F - deep + 0.22, wide - 0.2, 0.04, 0.34, K.wood);
        for (let i = 0, n = low ? 6 : 11; i < n; i++) if (rnd() < 0.9) part('box', GOODS[Math.floor(rnd() * 7)], u + ((i + 0.5) / n - 0.5) * (wide - 0.35), h + 0.15, F - deep + 0.22, 0.13 + rnd() * 0.07, 0.19 + rnd() * 0.1, 0.16, K.paint);
      }
      // the counter, and what stands on it
      part('box', shop.shutter, u - 0.45, 0.48, F - 0.28, wide - 0.95, 0.94, 0.4, K.sheet);
      part('box', PLANK, u - 0.45, 0.97, F - 0.26, wide - 0.85, 0.05, 0.52, K.wood);
      for (let i = 0; i < 4; i++) part('box', GOODS[Math.floor(rnd() * 7)], u - 1.3 + i * 0.4, 1.1, F - 0.26, 0.22, 0.2, 0.26, K.paint, 0, 0, (rnd() - 0.5) * 0.4);
      const lamp = to(u, F + 0.25);
      NIGHT_SPOTS.porch.push(lamp[0], hi + 2.2, lamp[1]);
    });
    // on the roof: wood for the winter, a water tank
    for (let k = 0; k < row.length; k++) {
      const u = ((k + 0.5) / row.length - 0.5) * W;
      if (k % 3 !== 1) part('rbox', 0xa88a56, u, 4.0, -F * 0.45, 2.2 + rnd() * 0.8, 0.7, 1.1, K.brush, 0, 0, (rnd() - 0.5) * 0.1);
      else { part('cyl', 0x1c1d1f, u, 4.2, -F * 0.3, 0.52, 1.0, 0.52, K.tin); part('cyl', 0x1c1d1f, u, 4.73, -F * 0.3, 0.2, 0.08, 0.2, K.tin); }
    }
    for (let u = -W / 2 + D * 0.42; u < W / 2; u += 2.4) colliders.later(...to(Math.min(u, W / 2 - D * 0.42), 0), D * 0.5, WHEELS);
    colliders.walls.add(...to(0, 0), ry, W + 0.24, D + 0.24);
  };
  shops(-26, -9.9, COL.white, [
    { name: 'GENERAL STORE', sells: 'RICE · FLOUR · BISCUITS · TORCHES', board: '#1f5b8f', shutter: 0x3f6f86, open: true },
    { name: 'INDUS DHABA', sells: 'DAL · RICE · THUKPA · MOMOS', board: '#a3231b', shutter: 0x7a2a22, open: true },
    { name: 'WOOL & CARPETS', sells: 'SHAWLS · CAPS · SOCKS', board: '#5b2a63', shutter: 0x5d7a4a, open: false },
  ]);
  shops(31, -9.9, 0xe0cfae, [
    { name: 'HIGHWAY DHABA', sells: 'HOT FOOD · BEDS FOR THE NIGHT', board: '#a3231b', shutter: 0x2f6b4f, open: true },
    { name: 'TYRE WORKS', sells: 'PUNCTURES · AIR · WELDING', board: '#1d1d1f', shutter: 0x2d5d8a, open: true },
    { name: 'APRICOT SHOP', sells: 'DRIED APRICOTS · NUTS · OIL', board: '#b8641a', shutter: 0x8a5a2a, open: false },
  ]);
  shops(29.5, 9.2, 0xcfd6d2, [
    { name: 'TEA BY THE RIVER', sells: 'TEA · BUTTER TEA · MAGGI', board: '#1f6b4a', shutter: 0x3f6f86, open: true },
    { name: 'FRUIT & GREENS', sells: 'FRESH FROM THE VALLEY', board: '#2f6b1f', shutter: 0x5d7a4a, open: true },
  ], 3.2);

  // --- tables, plastic chairs, gas bottles and cans before the eating places; old tyres -------------
  const table = (ds: number, a: number) => {
    const { part, to } = stand(ds, a, 0.8, 0.8);
    part('cyl', PLANK, 0, 0.72, 0, 0.5, 0.06, 0.5, K.wood);
    part('cylLo', WOOD, 0, 0.33, 0, 0.15, 0.76, 0.15, K.wood);
    for (let k = 0; k < 3; k++) part('cylLo', 0xc98a4a, -0.15 + k * 0.17, 0.8, (k % 2) * 0.16, 0.035, 0.1, 0.035, K.glass);
    solid(...to(0, 0), 0.5);
    for (let k = 0, turn = rnd() * 6; k < 3; k++) {
      const t = turn + k * 2.1 + rnd() * 0.4, u = Math.sin(t) * 0.95, v = Math.cos(t) * 0.95, col = rnd() < 0.7 ? 0xb5281f : 0x2a5f9c, c = Math.cos(t + Math.PI), s = Math.sin(t + Math.PI);
      const q = (lx: number, ly: number, lz: number, sx: number, sy: number, sz: number) => part('box', col, u + lx * c + lz * s, ly, v - lx * s + lz * c, sx, sy, sz, K.tin, 0, 0, t + Math.PI);
      q(0, 0.43, 0, 0.44, 0.04, 0.44); q(0, 0.68, -0.21, 0.44, 0.46, 0.035);
      for (const e of [-1, 1]) for (const f of [-1, 1]) q(e * 0.19, 0.2, f * 0.19, 0.04, 0.44, 0.04);
    }
  };
  for (const [ds, a] of [[-18.6, -7.6], [22.6, -8.2], [22.4, -11.4], [24, 8.6], [23.6, 11]]) table(ds, a);
  for (const [ds, a, n] of [[-20.3, -10.6, 2], [25, -12.4, 3]]) {
    const { part, to } = stand(ds, a, 0.8, 0.5);
    for (let k = 0; k < n; k++) part('cylLo', 0xb23327, -0.4 + k * 0.4, 0.33, 0, 0.17, 0.66, 0.17, K.tin);
    for (let k = 0; k < 2; k++) part('rbox', 0x2f6fb5, -0.2 + k * 0.4, 0.2, 0.55, 0.24, 0.44, 0.34, K.tin, 0, 0, rnd());
    solid(...to(0, 0), 0.6);
  }
  {
    const { part, to } = stand(31, -6.1, 0.7, 0.7);
    for (let k = 0; k < 4; k++) part('torus', 0x17181a, (rnd() - 0.5) * 0.08, 0.1 + k * 0.19, 0, 0.29, 0.29, 0.5, K.paint, H);
    solid(...to(0, 0), 0.4);
  }

  // --- the houses: two on the road, two at the back of the yard -------------------------------------
  const roofs: THREE.Vector3[] = [];
  for (const [ds, a, w, d, floors, color, turn] of [[-13.4, -10.5, 8, 5.8, 2, COL.white, 0], [-1.6, -18.6, 8, 5.6, 2, COL.white, 0.12], [17.2, -18, 8.4, 5.8, 2, COL.mud, -0.1], [43.4, -9.8, 7, 5, 1, COL.white, 0]]) {
    const s = at(ds, a), ry = facing(s.yaw, a) + turn, hs = house(M, g, s.x, s.z, ry, rnd, { w, d, floors, color });
    colliders.later(s.x, s.z, hs.r, WHEELS);
    colliders.walls.add(s.x, s.z, ry, hs.w + 0.18, hs.d + 0.18, hs.roof);
    roofs.push(V(s.x, hs.roof + 1.3, s.z));
  }

  // --- chortens: a big one at the back of the yard, three small ones and a mani wall by the river -----
  const pole = (ds: number, a: number, high: number, r = 0.06) => {
    const s = at(ds, a), y = g(s.x, s.z);
    M.base = y;
    M.add('cylLo', 0x5a4a3a, mat(s.x, y + high / 2 - 0.3, s.z, 0, r, high + 0.6, r, (rnd() - 0.5) * 0.05, (rnd() - 0.5) * 0.05), 0.08, K.wood);
    solid(s.x, s.z, 0.3);
    return V(s.x, y + high, s.z);
  };
  {
    const c = at(7.6, -19.4);
    chorten(M, g, c.x, c.z, 1.1, c.yaw);
    solid(c.x, c.z, 1.7);
    const mast = pole(7.6, -21.6, 9, 0.08);
    for (const r of [roofs[1], roofs[2]]) flags.string(mast, r, 0.06, 0.34);
    for (const [ds, a] of [[2.6, -12.6], [12.6, -12.4], [3.4, -26], [12, -26.5]]) { const s = at(ds, a); flags.string(mast, V(s.x, g(s.x, s.z) + 0.6, s.z), 0.05, 0.32); }
    for (const ds of [-7.4, -4.6, -1.8]) { const s = at(ds, 9.4); chorten(M, g, s.x, s.z, 0.62, s.yaw); solid(s.x, s.z, 1); }
    const w = at(-17.5, 8.9);
    maniWall(M, g, w.x, w.z, w.yaw - H, 12);
    for (let u = -5; u <= 5; u += 2) solid(w.x + Math.sin(w.yaw) * u, w.z + Math.cos(w.yaw) * u, 0.95);
  }

  // --- flags: over the road at either end of the bazaar, and along the edge above the river -------------
  for (const ds of [-38, 20.5]) flags.string(pole(ds, 6.3, 6.6), pole(ds + 1, -6.4, 6.6), 0.055, 0.36);
  {
    const edge = [1.5, 7, 12.5, 18].map((ds, i) => pole(ds, 11.2, 4.6 + (i % 2) * 0.5));
    for (let i = 0; i + 1 < edge.length; i++) flags.string(edge[i], edge[i + 1], 0.07, 0.34);
    [[4.2, 0x2f62c0], [9.8, 0xeeebe2], [15.4, 0xc23028]].forEach(([ds, cloth], i) => {
      const h = 6.6 + (i % 2) * 0.6, top = pole(ds, 11.4, h, 0.065);
      flags.banner(V(top.x, top.y - 0.15, top.z), h - 1.4, 0.55, cloth);
      M.add('sphereLo', COL.gold, mat(top.x, top.y + 0.02, top.z, 0, 0.11, 0.11, 0.11));
    });
  }

  // --- poplars round the yard and up the valley's mouth, willows by the river's edge ----------------------
  for (const [ds, a, n] of [[-7.4, -12.6, 3], [-8, -17.6, 2], [22.4, -15.4, 3], [4.4, -24, 4], [11.6, -24.4, 4], [38.6, -8.4, 2], [48.8, -9, 2]])
    for (let k = 0; k < n; k++) { const s = at(ds + (rnd() - 0.5) * 2, a - k * 1.5 + (rnd() - 0.5) * 0.7); tree(s.x, s.z, 'poplar', rnd); }
  for (const [ds, a] of [[-34, 10.4], [-29.5, 11], [-10.6, 11.4], [38.5, 10.8]]) { const s = at(ds, a); tree(s.x, s.z, 'willow', rnd); }

  // --- motorbikes by the tea stall, loaded for the road over the passes: across from the yard, which is
  //     kept clear, as the road ends here and this is where you turn round ---------------------------------
  [[14.6, 8.3, 0.5, 0x23262a], [16.3, 8.6, 0.62, 0x2c5a3a], [18, 8.4, 0.45, 0x7a1f1a]].forEach(([ds, a, turn, col], i) => {
    const b = at(ds, a);
    motorbike(M, b.x, g(b.x, b.z), b.z, b.yaw + H - turn, col, i);
    solid(b.x, b.z, 0.7);
  });

  // --- the board before the village; the check post; the barrier, and what has come down behind it ---------
  const sign = (ds: number, a: number, lines: Parameters<typeof signboard>[0], w: number, h: number) => {
    const s = at(ds, a), b = signboard(lines, '#f3c623', w, h);
    b.position.set(s.x, g(s.x, s.z) - 0.4, s.z);
    b.rotation.y = s.yaw + Math.PI - Math.sign(a) * 0.25; // (to those who come up the valley, turned a little to the road)
    group.add(b);
    solid(s.x, s.z, w * 0.36);
  };
  sign(-41.5, -7.4, [{ text: 'UPSHI', size: 96 }, { text: `LEH ${Math.round((L.roads.fromLeh(road.start + HERE) * H_SCALE) / 1000)} KM BEHIND YOU`, size: 36, color: '#3a3a3a' }], 3.6, 1.7);
  {
    const { part, to, hi, lo, ry } = stand(44.8, 8.6, 3.2, 2.8), WALL = 0xe6e2d6;
    part('box', COL.footing, 0, (lo - 0.9 - hi) / 2 + 0.06, 0, 3.4, hi - lo + 1.02, 3, K.stone);
    part('box', WALL, 0, 1.35, 0, 3.2, 2.5, 2.8, K.plaster);
    part('box', 0x2d5d8a, 0, 0.5, 0, 3.24, 0.5, 2.84, K.paint);
    part('box', 0xb8281f, 0, 0.8, 0, 3.24, 0.12, 2.84, K.paint);
    part('box', 0x86452f, 0, 2.72, 0.2, 3.9, 0.05, 3.8, K.sheet, 0.09);
    part('plane', 0x1b2127, 0.55, 1.55, 1.42, 1.1, 0.9, 1, K.glass);
    part('winFrame', 0x2f6b4f, 0.55, 1.55, 1.43, 1.25, 1.05, 0.1, K.wood);
    part('box', 0x4a3222, -0.9, 1.08, 1.41, 0.85, 1.95, 0.05, K.wood);
    const b = to(0, 1.5);
    board('POLICE CHECK POST', 'STOP · SHOW YOUR PAPERS', '#1c3f78', mat(b[0], hi + 2.32, b[1], ry, 0.86, 0.86, 1));
    solid(...to(0, 0), 1.9);
    const [x, , z] = [to(-0.4, 1.6)[0], 0, to(-0.4, 1.6)[1]];
    NIGHT_SPOTS.porch.push(x, hi + 2.05, z);
  }
  {
    const far = road.length - road.start - HERE, END = far - 6;
    for (let k = 0; k < 13; k++) {
      const a = -3.9 + k * 0.65, s = at(END, a);
      M.base = s.y;
      M.add('box', k % 2 ? 0xe9e4da : 0xb8281f, mat(s.x, s.y + 1.05, s.z, s.yaw, 0.652, 0.16, 0.07), 0, K.paint);
      if (k % 4 === 0) { M.add('box', 0x3a3633, mat(s.x, s.y + 0.5, s.z, s.yaw, 0.1, 1.1, 0.1), 0, K.wood); M.add('box', 0x3a3633, mat(s.x, s.y + 0.06, s.z, s.yaw, 0.12, 0.08, 0.9), 0, K.wood); }
      if (k % 2 === 0) solid(s.x, s.z, 0.45);
    }
    sign(END + 0.4, 6, [{ text: 'MANALI · TSO MORIRI', size: 42 }, { text: 'ROAD CLOSED · ROCKS AHEAD', size: 32, color: '#a3231b' }], 3, 1.3);
    // the rocks that came down: biggest in the middle, where they came from the slope, smaller out to the edges
    const past = (on: number, a: number) => { const e = at(far, a); return [e.x + Math.sin(e.yaw) * on, e.z + Math.cos(e.yaw) * on] as const; };
    const rock = (on: number, a: number, sc: number, up: number) => {
      const [x, z] = past(on, a);
      stone(mat(x, g(x, z) + up, z, rnd() * 6.28, sc * (0.9 + rnd() * 0.45), sc * (0.75 + rnd() * 0.4), sc, (rnd() - 0.5) * 0.7, (rnd() - 0.5) * 0.7), rnd());
    };
    for (let a = -10.5; a <= 9.5; a += 2) { const sc = 1.15 + rnd() * 0.85 - Math.max(0, a + 2) * 0.06; rock(2.2 + rnd() * 1.6, a, sc, sc * 0.12); solid(...past(3, a), 1.25); }
    for (let k = 0; k < (low ? 45 : 85); k++) {
      const a = -14 + rnd() * 23.5, on = 0.8 + rnd() * rnd() * 11, sc = 0.22 + rnd() * rnd() * 1.1;
      rock(on, a, sc, sc * 0.1 + (on > 2 && on < 5 && rnd() < 0.4 ? 0.6 : 0));
    }
    for (let k = 0; k < (low ? 14 : 28); k++) rock(-1.6 + rnd() * 2.8, -7 + rnd() * 13, 0.1 + rnd() * 0.18, 0.03);
  }

  // --- all the boards together -----------------------------------------------------------------------
  {
    const cv = document.createElement('canvas'), h = Math.round((512 * BH) / BW), pos: number[] = [], nor: number[] = [], uv: number[] = [], idx: number[] = [], q = new THREE.Vector3();
    cv.width = 512; cv.height = h * boards.length;
    const ctx = cv.getContext('2d')!;
    boards.forEach(({ lines, bg, m }, k) => {
      const one = boardPicture(lines, bg, BW, BH);
      ctx.drawImage(one.image as HTMLCanvasElement, 0, k * h);
      one.dispose();
      for (const [u, v] of [[0, 0], [1, 0], [1, 1], [0, 1]]) {
        pos.push(...q.set((u - 0.5) * BW, (v - 0.5) * BH, 0).applyMatrix4(m).toArray());
        nor.push(m.elements[8], m.elements[9], m.elements[10]);
        uv.push(u, 1 - (k + 1 - v) / boards.length);
      }
      idx.push(...[0, 1, 2, 0, 2, 3].map((i) => i + k * 4));
    });
    const geo = new THREE.BufferGeometry(), map = new THREE.CanvasTexture(cv);
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    geo.setIndex(idx);
    map.colorSpace = THREE.SRGBColorSpace;
    map.anisotropy = 4;
    const paint = new THREE.MeshLambertMaterial({ map, emissive: 0xffc890, emissiveMap: map });
    numAtTimes([0, 0, 0, 0.16, 0.2], (v) => { paint.emissiveIntensity = v; }); // (the lamps under the tin light them at night)
    group.add(new THREE.Mesh(geo, paint));
  }

  const all = M.build(material);
  if (all) group.add(all);
  return group;
}
