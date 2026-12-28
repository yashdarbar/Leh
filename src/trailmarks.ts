// What stands and lies beside the trail above Spangmik, to show the way: piles of flat stones, strings of small prayer
// flags, and lanterns on posts, which are lit at night (nightlights.ts). And the loose stones on the bends, those big enough
// to have a shape of their own (the rest is drawn: trail.ts).
import * as THREE from 'three';
import { ROAD_HALF, type Layout } from './layout';
import type { Terrain } from './terrain';
import type { Colliders } from './colliders';
import { mulberry32, smoothstep } from './noise';
import { Merge, NIGHT_SPOTS, mat, type Flags } from './kit';
import { K } from './buildmat';

const LIFT = 0.04; // (the road's surface over its line: road.ts)

/** how high it is at a place by the trail: the trail's own surface, and over its edge the ground (and `on`: what lies on it there) */
export function topOf(L: Layout, T: Terrain, on = { ice: 0, mud: 0, stones: 0, snow: 0 }, near = { d: 0, s: 0, y: 0, i: 0, side: 1, tx: 1, tz: 0 }) {
  const { lies } = L.trail.branch;
  return (x: number, z: number) => {
    const g = T.heightAt(x, z);
    if (!L.roads.nearest(x, z, 9, near)) return g;
    const over = lies ? lies.under(x, z, near, on) : 0;
    return THREE.MathUtils.lerp(near.y + LIFT + over, g, smoothstep(ROAD_HALF + 0.3, ROAD_HALF + 1.4, near.d));
  };
}

/** stone: one that is seen from far, or a lump of snow; chip: one that is not */
export function buildTrailMarks(L: Layout, T: Terrain, colliders: Colliders, low: boolean, material: THREE.Material, flags: Flags,
  stone: (m: THREE.Matrix4, shade: number, snow?: boolean) => void, chip: (m: THREE.Matrix4, shade: number) => void) {
  const { road, lies } = L.trail.branch, long = road.length - road.start, rnd = mulberry32(3112), M = new Merge(), p = [0, 0, 0, 0, 0];
  const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z), on = { ice: 0, mud: 0, stones: 0, snow: 0 }, near = { d: 0, s: 0, y: 0, i: 0, side: 1, tx: 1, tz: 0 };
  /** m metres up the trail, a metres to the side of its middle */
  const at = (m: number, a: number) => { road.at(road.start + m, p); return { x: p[0] - p[4] * a, y: p[1], z: p[2] + p[3] * a, yaw: Math.atan2(p[3], p[4]) }; };
  const high = topOf(L, T, on, near);
  /** to which side of it the ground falls away (at a place where it does), and is it free there? */
  const falls = (m: number) => { const [l, r] = [-1, 1].map((k) => { const q = at(m, k * 13); return T.heightAt(q.x, q.z); }); return l < r ? -1 : 1; };
  const clear = (x: number, z: number, r: number) => colliders.free(x, z, r) && (!L.roads.nearest(x, z, 9, near) || near.d > ROAD_HALF + 0.7);
  const view = L.trail.view, wide = (m: number, side: number) => side > 0 && m > view - 28 && m < view + 28; // (where you pull over for the view)
  /** how much snow there is about, 0..1 */
  const white = (m: number) => smoothstep(1230, 1340, m);

  // --- piles of flat stones, a stride from the edge, each stone laid on the last ------------------------------------------
  const cairn = (m: number, side: number, tall: number) => {
    const q = at(m, side * (ROAD_HALF + 1.55 + rnd() * 0.35));
    if (wide(m, side) || !clear(q.x, q.z, 0.6)) return false;
    let y = high(q.x, q.z) - 0.08, r = 0.27 + 0.12 * tall + rnd() * 0.06;
    const n = Math.round(4 + 3 * tall);
    for (let k = 0; k < n; k++) {
      const h = r * (0.34 + rnd() * 0.2), e = k ? 0.12 * r : 0;
      stone(mat(q.x + (rnd() - 0.5) * e * 2, y + h * 0.7, q.z + (rnd() - 0.5) * e * 2, rnd() * 6.28, r * (1 + rnd() * 0.2), h, r * (0.85 + rnd() * 0.2), (rnd() - 0.5) * 0.12, (rnd() - 0.5) * 0.12), rnd());
      y += h * 1.22; r *= 0.78 + rnd() * 0.08;
    }
    // (up where it snows, a cap of it)
    if (white(m) > 0.4) stone(mat(q.x, y + 0.01, q.z, rnd() * 6.28, r * 1.15, r * 0.4, r * 1.15), 0.5, true);
    // and a few that fell off, or that somebody left for the next one
    for (let k = 0; k < 4; k++) { const a = rnd() * 6.28, d = 0.45 + rnd() * 0.35, s = 0.07 + rnd() * 0.09, x = q.x + Math.cos(a) * d, z = q.z + Math.sin(a) * d; stone(mat(x, high(x, z) + s * 0.2, z, rnd() * 6.28, s * 1.3, s * 0.7, s), rnd()); }
    colliders.later(q.x, q.z, 0.4);
    return true;
  };
  for (let m = 78; m < long - 24; m += 62 + rnd() * 34) { const s = falls(m); if (!cairn(m, s, rnd())) cairn(m + 6, -s, rnd()); }

  // --- small prayer flags: over the trail from pole to pole where a new part of it begins, and along its edge on the level ----
  const pole = (m: number, a: number, h: number) => {
    const q = at(m, a), y = high(q.x, q.z);
    M.base = y;
    M.add('cylLo', 0x5a4a3a, mat(q.x, y + h / 2 - 0.25, q.z, 0, 0.055, h + 0.5, 0.055, (rnd() - 0.5) * 0.06, (rnd() - 0.5) * 0.06), 0.08, K.wood);
    for (let k = 0; k < 5; k++) { const b = k * 1.26 + rnd() * 0.5, s = 0.13 + rnd() * 0.08, x = q.x + Math.cos(b) * 0.24, z = q.z + Math.sin(b) * 0.24; stone(mat(x, high(x, z) + s * 0.45, z, rnd() * 6.28, s * 1.2, s, s), rnd()); }
    colliders.later(q.x, q.z, 0.3);
    return V(q.x, y + h, q.z);
  };
  for (const m of [70, 320, 604, 876, 1168, 1352]) {
    const a = ROAD_HALF + 1.7, l = pole(m, -a, 5.5 + rnd() * 0.4), r = pole(m + 1.2, a, 5.5 + rnd() * 0.4), l2 = pole(m + 6, -a, 5.2 + rnd() * 0.4), r2 = pole(m + 7.4, a, 5.2 + rnd() * 0.4);
    flags.string(l, r, 0.05, 0.3); flags.string(l2, r2, 0.05, 0.3); flags.string(l, r2.clone().setY(r2.y - 0.2), 0.05, 0.28);
    flags.string(l, l2, 0.07, 0.28); flags.string(r, r2, 0.07, 0.28);
  }
  for (const [from, to] of [[588, 598], [818, 866], [900, 912], [1178, 1218]]) {
    let last: THREE.Vector3 | null = null;
    const s = falls((from + to) / 2);
    for (let m = from; m <= to; m += 9.5) { const top: THREE.Vector3 = pole(m, s * (ROAD_HALF + 1.9), 1.9 + rnd() * 0.3); if (last) flags.string(last, top, 0.06, 0.24); last = top; }
  }

  // --- the lanterns ----------------------------------------------------------------------------------------------------
  const IRON = 0x24211f;
  const lantern = (m: number, side: number) => {
    const q = at(m, side * (ROAD_HALF + 1.35));
    if (wide(m, side) || !clear(q.x, q.z, 0.4)) return false;
    const y = high(q.x, q.z), h = 1.62 + rnd() * 0.12, ry = q.yaw + (side > 0 ? Math.PI : 0) + (rnd() - 0.5) * 0.3, lean = (rnd() - 0.5) * 0.07;
    M.base = y;
    const part = (kind: Parameters<Merge['local']>[0], c: number, lx: number, ly: number, lz: number, sx: number, sy: number, sz: number, k: number = K.tin) => M.local(kind, c, q.x, y, q.z, ry, lx, ly, lz, sx, sy, sz, 0.05, k);
    M.add('cylLo', 0x54453a, mat(q.x, y + h / 2 - 0.2, q.z, ry, 0.04, h + 0.4, 0.04, lean, 0), 0.08, K.wood);
    // an arm towards the trail, and it hangs from that: a tin lid, a pane on each side, a floor
    part('box', 0x54453a, 0.13, h - 0.06, 0, 0.42, 0.045, 0.045, K.wood);
    const x = 0.29, b = h - 0.42;
    part('box', IRON, x, h - 0.13, 0, 0.012, 0.12, 0.012);
    part('box', IRON, x, b + 0.25, 0, 0.1, 0.05, 0.1); part('box', IRON, x, b + 0.205, 0, 0.2, 0.035, 0.2); part('box', IRON, x, b, 0, 0.18, 0.03, 0.18);
    for (const [u, w] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) part('box', IRON, x + u * 0.076, b + 0.1, w * 0.076, 0.014, 0.19, 0.014);
    part('box', 0xe8c98e, x, b + 0.095, 0, 0.135, 0.17, 0.135, K.cloth);
    const c = Math.cos(ry), s = Math.sin(ry), lx = q.x + x * c, lz = q.z - x * s;
    NIGHT_SPOTS.lanterns.push(lx, y + b + 0.095, lz, ry);
    // and the light it throws on the ground round its foot: more of it comes back from snow
    const R = 3.2, n = low ? 6 : 9, bright = 0.32 + 0.68 * white(m), grid: number[][] = [];
    for (let j = 0; j <= n; j++) for (let i = 0; i <= n; i++) {
      const u = (i / n) * 2 - 1, w = (j / n) * 2 - 1, gx = lx + u * R, gz = lz + w * R, d2 = (u * u + w * w) * R * R;
      grid.push([gx, high(gx, gz) + 0.05, gz, bright * Math.max(0, 1 - Math.sqrt(d2) / R) ** 1.4 / (1 + d2 * 0.5)]);
    }
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const k = j * (n + 1) + i; for (const v of [k, k + n + 1, k + 1, k + 1, k + n + 1, k + n + 2]) NIGHT_SPOTS.pools.push(...grid[v]); }
    colliders.later(q.x, q.z, 0.22);
    return true;
  };
  for (let m = 44, k = 0; m < long - 6; k++) {
    const side = k % 2 ? 1 : -1;
    if (!lantern(m, side) && !lantern(m + 2.5, side)) lantern(m, -side);
    m += m < 400 ? 34 : m < 1300 ? 29 : 24; // (closer together where it gets white and steep)
  }

  // --- the loose stones on the bends, as big as a fist or a loaf: most at the sides, where the wheels have thrown them --------
  if (lies) for (let k = 0, n = low ? 900 : 2600; k < n; k++) {
    const m = 412 + rnd() * 925, middle = rnd() < 0.16, a = middle ? (rnd() - 0.5) * 0.7 : (rnd() < 0.5 ? -1 : 1) * (1.55 + 2.4 * rnd() ** 0.6), q = at(m, a), sc = (Math.abs(a) > 2.9 ? 0.05 + 0.1 * rnd() ** 2 : 0.035 + 0.035 * rnd()), y = high(q.x, q.z);
    if (rnd() > on.stones * 1.5 || on.ice + on.snow > 0.4) continue;
    chip(mat(q.x, y + sc * 0.3, q.z, rnd() * 6.28, sc * (1 + rnd() * 0.5), sc * (0.6 + rnd() * 0.4), sc, (rnd() - 0.5) * 0.5, (rnd() - 0.5) * 0.5), rnd());
  }

  const all = M.build(material), group = new THREE.Group();
  if (all) group.add(all);
  return group;
}
