// The top of Khardung La: a wide gravel shelf to pull over on, with the yellow board, a chorten on its stones, prayer flags
// over the road, a café, a couple of motorbikes, and snow ploughed up beside the last bends. The road over to Nubra is shut:
// a barrier, and the snow the plough has left behind it. (The land: khardung.ts; the snow on it, the wet road and the
// weather come with the pass: passair.ts.)
import * as THREE from 'three';
import type { Layout } from './layout';
import type { Terrain } from './terrain';
import { WHEELS, type Colliders } from './colliders';
import { mulberry32 } from './noise';
import { Merge, Flags, mat, COL, chorten, house, signboard } from './kit';
import { K } from './buildmat';
import { motorbike, ploughed } from './pass';

/** the stones' own (m: where and how big; shade: 0..1, which stone; snow: a lump of that instead) */
type Stone = (m: THREE.Matrix4, shade: number, snow?: boolean) => void;

export function buildKhardungTop(L: Layout, T: Terrain, colliders: Colliders, low: boolean, material: THREE.Material, flags: Flags, stone: Stone) {
  const group = new THREE.Group(), rnd = mulberry32(5359), M = new Merge(), { road, sTop } = L.side, p = [0, 0, 0, 0, 0];
  const g = (x: number, z: number) => T.heightAt(x, z);
  const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
  /** metres past the top, and metres out from the road's middle (+: the mountain's side, -: the side with the view) */
  const at = (ds: number, a: number) => { road.at(sTop + ds, p); return { x: p[0] - p[4] * a, y: p[1], z: p[2] + p[3] * a, yaw: Math.atan2(p[3], p[4]) }; };
  const solid = (x: number, z: number, r: number) => colliders.later(x, z, r);

  // --- the snow ploughed up beside the last bends, as far as the shelf ---------------------------
  const smooth = THREE.MathUtils.smoothstep, FROM = -250, TO = -44;
  const stand = (ds: number) => smooth(ds, FROM, FROM + 90) * (1 - smooth(ds, TO - 12, TO - 2));
  group.add(ploughed(T, L.line, at, FROM, TO, low, 537, stand));
  for (let k = 0; k < (low ? 24 : 45); k++) {
    const side = rnd() < 0.5 ? -1 : 1, ds = FROM + 60 + rnd() * (TO - FROM - 70), s = at(ds, side * (4.35 + rnd() * rnd() * 1.3)), sc = 0.1 + rnd() * rnd() * 0.3, tip = rnd() - 0.5;
    stone(mat(s.x, g(s.x, s.z) + sc * 0.25, s.z, rnd() * 6.28, sc * 1.3, sc, sc * 1.1, tip, tip), 0.5, true);
  }

  // --- the board, turned a little towards those who come up ------------------------------------
  {
    const s = at(-9, 9), sign = signboard([
      { text: 'KHARDUNG LA', size: 78 },
      { text: 'ALTITUDE 5,359 M · 17,582 FT', size: 32 },
      { text: 'BORDER ROADS · PROJECT HIMANK', size: 24, color: '#3a3a3a' },
    ], '#f3c623', 5, 2.6);
    sign.position.set(s.x, g(s.x, s.z) - 0.3, s.z);
    sign.rotation.y = s.yaw + Math.PI - 0.5;
    group.add(sign);
    solid(s.x, s.z, 1.6);
  }

  // --- the chorten on its heap of stones, and its mast -------------------------------------------
  const c = at(6, 10), heap = (r: number) => 1.1 * Math.exp(-((r / 2.4) ** 2));
  chorten(M, g, c.x, c.z, 1.05);
  for (let k = 0; k < 20; k++) {
    const r = 1.6 + Math.sqrt(rnd()) * 2.2, a = k * 2.4 + rnd() * 0.7, x = c.x + Math.cos(a) * r, z = c.z + Math.sin(a) * r, sc = 0.35 + rnd() * 0.45;
    stone(mat(x, g(x, z) + heap(r) - sc * 0.35, z, rnd() * 6.28, sc * (0.9 + rnd() * 0.5), sc * (0.7 + rnd() * 0.4), sc, (rnd() - 0.5) * 0.6, (rnd() - 0.5) * 0.6), rnd());
  }
  solid(c.x, c.z, 3.3);
  const pole = (ds: number, a: number, high: number, r = 0.06) => {
    const s = at(ds, a), y = g(s.x, s.z);
    M.base = y;
    M.add('cylLo', 0x5a4a3a, mat(s.x, y + high / 2 - 0.3, s.z, 0, r, high + 0.6, r, (rnd() - 0.5) * 0.05, (rnd() - 0.5) * 0.05), 0.08, K.wood);
    solid(s.x, s.z, 0.3);
    return V(s.x, y + high, s.z);
  };
  const mast = pole(6, 11.9, 8.4, 0.08);

  // --- flags: over the road from pole to pole, along both sides, and from the mast ----------------
  const WHERE = [-3, 1.5, 12, 17, 27], right = WHERE.map((ds, i) => pole(ds, 6.7 + (i % 2) * 0.6, 6.3 + rnd() * 0.8)), left = WHERE.map((ds, i) => pole(ds + 1, -6.9 - (i % 2) * 0.6, 6.3 + rnd() * 0.8));
  for (const row of [right, left]) for (let i = 0; i + 1 < row.length; i++) flags.string(row[i], row[i + 1], 0.07, 0.36);
  right.forEach((q, i) => {
    flags.string(q, left[i], 0.055, 0.36);
    if (i + 1 < left.length) flags.string(q.clone().setY(q.y - 0.25), left[i + 1], 0.05, 0.34);
    flags.string(mast, q, 0.045, 0.36);
  });
  // (and up to the rocks over the shelf)
  for (let k = 0; k < (low ? 7 : 12); k++) {
    const s = at(-8 + k * (low ? 5.4 : 3.1), 19 + rnd() * 9);
    flags.string(mast.clone().setY(mast.y - rnd() * 1.5), V(s.x, g(s.x, s.z) + 0.35, s.z), 0.05, 0.3 + rnd() * 0.14);
    if (k % 2 === 0) stone(mat(s.x, g(s.x, s.z) + 0.05, s.z, rnd() * 6, 0.45, 0.4, 0.45), rnd());
  }
  // tall banners along the edge of the shelf, against the sky
  [[-6, 0x2f62c0], [3, 0xeeebe2], [12, 0xc23028], [21, 0x2e8c48], [30, 0xe4b22c]].forEach(([ds, cloth], i) => {
    const h = 7.4 + (i % 3) * 0.6, top = pole(ds, -11.6, h, 0.07);
    flags.banner(V(top.x, top.y - 0.15, top.z), h - 1.3, 0.62, cloth);
    M.add('sphereLo', COL.gold, mat(top.x, top.y + 0.02, top.z, 0, 0.12, 0.12, 0.12));
  });

  // --- the café, its board, and the motorbikes of whoever is in it ---------------------------------
  {
    const s = at(21, 10), ry = s.yaw + Math.PI / 2, hs = house(M, g, s.x, s.z, ry, rnd, { w: 8, d: 4.6, floors: 1, color: 0x9fb7a8 });
    colliders.later(s.x, s.z, hs.r, WHEELS);
    colliders.walls.add(s.x, s.z, ry, hs.w + 0.18, hs.d + 0.18, hs.roof);
    const q = at(13.6, 7.6), board = signboard([{ text: 'CAFÉ AT THE TOP', size: 58, color: '#f4efe2' }, { text: 'HOT TEA · MAGGI · MOMOS', size: 36, color: '#f4efe2' }], '#7c2622', 2.4, 0.9);
    board.scale.setScalar(0.8);
    board.position.set(q.x, g(q.x, q.z), q.z);
    board.rotation.y = q.yaw + Math.PI - 0.7;
    group.add(board);
    solid(q.x, q.z, 0.8);
    [[8.5, -8.6, 0.5, 0x23262a], [10.1, -8.9, 0.62, 0x7a1f1a]].forEach(([ds, a, turn, col], i) => {
      const b = at(ds, a);
      motorbike(M, b.x, g(b.x, b.z), b.z, b.yaw + Math.PI / 2 - turn, col, i);
      solid(b.x, b.z, 0.7);
    });
  }

  // --- the end: a barrier across the road, and the snow that nobody has cleared --------------------
  {
    const far = road.length - sTop;
    for (let k = 0; k < 13; k++) {
      const a = -3.9 + k * 0.65, s = at(far - 2, a);
      M.base = s.y;
      M.add('box', k % 2 ? 0xe9e4da : 0xb8281f, mat(s.x, s.y + 1.05, s.z, s.yaw, 0.652, 0.16, 0.07), 0, K.paint);
      if (k % 4 === 0) { M.add('box', 0x3a3633, mat(s.x, s.y + 0.5, s.z, s.yaw, 0.1, 1.1, 0.1), 0, K.wood); M.add('box', 0x3a3633, mat(s.x, s.y + 0.06, s.z, s.yaw, 0.12, 0.08, 0.9), 0, K.wood); }
      if (k % 2 === 0) solid(s.x, s.z, 0.45);
    }
    const s = at(far - 1.6, 5.9), sign = signboard([{ text: 'NUBRA VALLEY', size: 62 }, { text: 'ROAD CLOSED · SNOW AHEAD', size: 34, color: '#a3231b' }], '#f3c623', 2.8, 1.3);
    sign.position.set(s.x, g(s.x, s.z) - 0.5, s.z);
    sign.rotation.y = s.yaw + Math.PI - 0.25;
    group.add(sign);
    solid(s.x, s.z, 1);
    // (lumps of old snow, piled up right across)
    for (let k = 0; k < (low ? 26 : 44); k++) {
      const side = (rnd() + rnd() - 1) * 7.5, on = rnd() * rnd() * 4.5, e = at(far, side), x = e.x + Math.sin(e.yaw) * (1.6 + on), z = e.z + Math.cos(e.yaw) * (1.6 + on), sc = 0.45 + rnd() * 0.75;
      stone(mat(x, g(x, z) + sc * 0.22, z, rnd() * 6.28, sc * 1.3, sc * 0.95, sc * 1.1, (rnd() - 0.5) * 0.5, (rnd() - 0.5) * 0.5), 0.5, true);
    }
    for (const a of [-4.5, -1.5, 1.5, 4.5]) { const e = at(far, a); solid(e.x + Math.sin(e.yaw) * 3.4, e.z + Math.cos(e.yaw) * 3.4, 1.5); }
  }

  const all = M.build(material);
  if (all) group.add(all);
  return group;
}
