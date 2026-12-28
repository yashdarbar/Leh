// The road to Hemis: the steel bridge that takes it over the Indus, hung with prayer flags; and at its end, in a gorge that
// can't be seen from the highway, the monastery. A long white front three storeys high under a dark red band, with red
// wooden balconies, broad steps and rows of prayer wheels; before it a paved court with galleries on two sides and three
// tall flag poles; a gate with golden roofs over the steps down to where you park, a white wing beside that, and the monks'
// small houses up the rocks on either side.
import * as THREE from 'three';
import type { Layout } from './layout';
import type { Yard } from './roads';
import type { Terrain } from './terrain';
import { WHEELS, type Colliders } from './colliders';
import { mulberry32 } from './noise';
import { Merge, Flags, mat, COL, NIGHT_SPOTS, boardPicture, chorten, shapeOf, house, ladakhWindow, leaningBlock, maniWall, onFace, signboard } from './kit';
import { K } from './buildmat';
import { motorbike } from './pass';
import { DECK, BENEATH } from './road';
import { cut, WAYS } from './halls';
import { DOOR } from './hall';

type Kind = Parameters<Merge['add']>[0];
const H = Math.PI / 2;

export function buildHemis(L: Layout, T: Terrain, colliders: Colliders, low: boolean, material: THREE.Material, flags: Flags, tree: (x: number, z: number, kind: 'poplar' | 'willow', rnd: () => number) => void) {
  const group = new THREE.Group(), rnd = mulberry32(7129), { branch: { road, span }, park, court } = L.hemis, p = [0, 0, 0, 0, 0];
  const g = (x: number, z: number) => T.heightAt(x, z), V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
  /** metres along the road, and metres out from its middle (+: its right as you drive to Hemis) */
  const at = (m: number, a: number) => { road.at(road.start + m, p); return { x: p[0] - p[4] * a, y: p[1], z: p[2] + p[3] * a, yaw: Math.atan2(p[3], p[4]) }; };
  const pole = (M: Merge, x: number, z: number, high: number, r = 0.06) => {
    const y = g(x, z);
    M.base = y;
    M.add('cylLo', 0x5a4a3a, mat(x, y + high / 2 - 0.4, z, 0, r, high + 0.8, r), 0.08, K.wood);
    colliders.later(x, z, 0.3);
    return V(x, y + high, z);
  };
  const sign = (m: number, a: number, lines: Parameters<typeof signboard>[0], bg: string, w: number, h: number) => {
    const s = at(m, a), b = signboard(lines, bg, w, h);
    b.position.set(s.x, g(s.x, s.z) - 0.4, s.z);
    b.rotation.y = s.yaw + Math.PI - Math.sign(a) * 0.2; // (to those on their way there, turned a little to the road)
    group.add(b);
    colliders.later(s.x, s.z, w * 0.36);
  };

  // --- the bridge: panels of steel lattice bolted together, a deck of steel plates between them ---------------
  {
    const M = new Merge(), [from, to] = span!, n = Math.round((to - from) / 3.05), long = (to - from) / n;
    const STEEL = 0x74837d, PLATE = 0x54585a, SIDE = DECK - 0.12, TOP = 0.95, FOOT = -0.68;
    /** a beam from one point to another */
    const bar = (a: THREE.Vector3, b: THREE.Vector3, wide: number, high: number, col = STEEL, yaw = 0) => {
      const dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z, flat = Math.hypot(dx, dz);
      M.add('box', col, mat((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2, flat > 1e-3 ? Math.atan2(dx, dz) : yaw, wide, high, Math.hypot(flat, dy), -Math.atan2(dy, flat)), 0.03, K.tin);
    };
    const on = (m: number, a: number, up: number) => { const s = at(m, a); return V(s.x, s.y + up, s.z); };
    M.base = -1e4; // (no mud on it)
    for (let k = 0; k < n; k++) {
      const m = from + k * long, e = m + long, mid = m + long / 2, yaw = at(mid, 0).yaw;
      // (the plates lap over one another a little, so that no light comes through where it bends)
      bar(on(m - 0.12, 0, -0.09), on(e + 0.12, 0, -0.09), DECK * 2 - 0.3, 0.16, PLATE);
      bar(on(m, -DECK - 0.55, -0.42), on(m, DECK + 0.55, -0.42), 0.14, 0.3);
      if (!low) for (const a of [-2.9, -1, 1, 2.9]) bar(on(m, a, -0.24), on(e, a, -0.24), 0.1, 0.16);
      for (const side of [-1, 1]) {
        const a = SIDE * side, q = (f: number, up: number) => on(m + f * long, a, up), half = (TOP + FOOT) / 2;
        for (const up of [TOP, FOOT]) bar(q(-0.01, up), q(1.01, up), 0.2, 0.12);
        for (const f of [0, 0.5]) bar(q(f, FOOT), q(f, TOP), 0.1, 0.1, STEEL, yaw);
        if (low) { bar(q(0, FOOT), q(1, TOP), 0.07, 0.07); bar(q(0, TOP), q(1, FOOT), 0.07, 0.07); }
        else for (const f of [0, 0.5]) for (const up of [TOP, FOOT]) { bar(q(f, half), q(f + 0.25, up), 0.07, 0.07); bar(q(f + 0.25, up), q(f + 0.5, half), 0.07, 0.07); }
        // the kerb, and a stay out to the beam under the deck
        bar(on(m, (DECK - 0.5) * side, 0.1), on(e, (DECK - 0.5) * side, 0.1), 0.16, 0.2, k % 2 ? 0xd8b02a : 0x26282a);
        bar(q(0, TOP - 0.15), on(m, (DECK + 0.5) * side, -0.4), 0.06, 0.06);
      }
    }
    for (const side of [-1, 1]) bar(on(to, SIDE * side, FOOT), on(to, SIDE * side, TOP), 0.1, 0.1);
    // its railings stop the jeep on the deck, not one that floats by under it
    for (let m = from - 0.6; m <= to + 0.6; m += 0.7) for (const side of [-1, 1]) { const s = at(m, side * (DECK + 0.1)); colliders.later(s.x, s.z, 0.5, { above: s.y - BENEATH }); }
    // the stone feet it stands on, and a white post at each corner
    for (const [end, dir] of [[from, 1], [to, -1]]) {
      const s = at(end + dir * 0.7, 0), lo = Math.min(...[-5, 0, 5].map((a) => { const q = at(end + dir * 2.4, a); return g(q.x, q.z); })) - 1.2;
      M.base = lo + 1.2;
      M.add('box', COL.footing, mat(s.x, (lo + s.y - 0.6) / 2, s.z, s.yaw, DECK * 2 + 1.6, s.y - 0.6 - lo, 3.2), 0, K.stone);
      M.add('box', 0xb4aea4, mat(s.x, s.y - 0.62, s.z, s.yaw, DECK * 2 + 1.9, 0.24, 3.5), 0, K.plaster);
      for (const m of [0.2, 1.6]) for (let a = -4.8; a <= 4.9; a += 1.2) { const c = at(end + dir * m, a); colliders.later(c.x, c.z, 0.8, { below: c.y - BENEATH }); }
      for (const side of [-1, 1]) {
        const c = at(end - dir * 0.9, side * (DECK + 0.35)), y = Math.min(g(c.x, c.z), c.y);
        M.base = y;
        M.add('box', COL.white, mat(c.x, (y - 0.8 + c.y + 1.15) / 2, c.z, c.yaw, 0.62, c.y + 1.95 - y, 0.62), 0, K.plaster);
        M.add('box', 0xd8b02a, mat(c.x, c.y + 0.8, c.z, c.yaw, 0.65, 0.22, 0.65), 0, K.paint);
        M.add('pyr', COL.white, mat(c.x, c.y + 1.26, c.z, c.yaw, 0.74, 0.24, 0.74), 0, K.plaster);
        colliders.later(c.x, c.z, 0.5);
      }
    }
    // the flags: over the road at both ends, and in swags all along the rails
    const post = (m: number, a: number) => { const s = at(m, a); return pole(M, s.x, s.z, s.y + 5.6 - g(s.x, s.z)); };
    for (const [m, dir] of [[from - 2.2, 1], [to + 2.2, -1]]) {
      const l = post(m, -DECK - 1), r = post(m, DECK + 1);
      flags.string(l, r, 0.05, 0.36);
      flags.string(V(l.x, l.y - 0.5, l.z), V(r.x, r.y - 0.4, r.z), 0.08, 0.3);
      flags.string(l, on(m + dir * (2.2 + long * 3), -SIDE, TOP + 0.05), 0.04, 0.3);
      flags.string(r, on(m + dir * (2.2 + long * 3), SIDE, TOP + 0.05), 0.04, 0.3);
    }
    for (const side of [-1, 1]) for (let k = 0; k + 2 <= n; k += 2) flags.string(on(from + k * long, side * (SIDE + 0.12), TOP + 0.05), on(from + (k + 2) * long, side * (SIDE + 0.12), TOP + 0.05), 0.07 + rnd() * 0.05, 0.26);
    sign(from - 17, DECK + 1.9, [{ text: 'INDUS BRIDGE', size: 58 }, { text: 'DRIVE SLOWLY · ONE AT A TIME', size: 28, color: '#3a3a3a' }], '#f3c623', 3, 1.3);
    const all = M.build(material);
    if (all) group.add(all);
  }

  // --- the monastery ------------------------------------------------------------------------------------------
  const M = new Merge(), RED = 0x7a2a22, WOOD = 0x6e2a1c, OCHRE = 0xc98f4a, BLUE = 0x2d5d8a, YELLOW = 0xd9a63a, CLOTH = 0xece6da;
  /** a frame of its own: the middle of something, and the way it faces (+z) */
  const frame = (x: number, y: number, z: number, ry: number) => {
    const c = Math.cos(ry), s = Math.sin(ry), to = (lx: number, lz: number) => [x + lx * c + lz * s, z - lx * s + lz * c] as const;
    const part = (kind: Kind, col: number, lx: number, ly: number, lz: number, sx: number, sy: number, sz: number, k: number = K.plaster, rx = 0, rz = 0, turn = 0) => {
      const [px, pz] = to(lx, lz);
      M.add(kind, col, mat(px, y + ly, pz, ry + turn, sx, sy, sz, rx, rz), 0, k);
    };
    const within = (lx: number, lz: number, up = 0, turn = 0) => { const [px, pz] = to(lx, lz); return frame(px, y + up, pz, ry + turn); };
    // (what stops the jeep; and for those on foot the walls, floors and steps as they stand: walls.ts)
    const solid = (lx: number, lz: number, r: number) => colliders.later(...to(lx, lz), r, WHEELS);
    const wall = (lx: number, lz: number, w: number, d: number, top?: number, bottom?: number) => colliders.walls.add(...to(lx, lz), ry, w, d, top === undefined ? undefined : y + top, bottom === undefined ? undefined : y + bottom);
    const point = (lx: number, ly: number, lz: number) => { const [px, pz] = to(lx, lz); return V(px, y + ly, pz); };
    return { x, y, z, ry, to, part, within, solid, wall, point };
  };
  type Frame = ReturnType<typeof frame>;
  const yard = (q: Yard) => frame(q.x, q.y, q.z, q.ry);

  /** a white building: walls that lean in, a dark red band with white spots round the top, a white edge, a flat mud roof. Its front's
   *  distance from its middle at each height, and where the roof is. ways: doorways through its front, at these u */
  const LEAN = 0.02, SILL = 0.07;
  const block = (F: Frame, W: number, high: number, D: number, band: number, sides = [0, 1, 3], ways: number[] = []) => {
    M.base = F.y;
    const up = (high - 1.2) / 2, walls = ways.reduce((g, u) => cut(g, [u - DOOR.w / 2, u + DOOR.w / 2, 0.05 - up, SILL + DOOR.h - up]), leaningBlock(W, high + 1.2, D, LEAN, 0.01) as THREE.BufferGeometry);
    M.addGeometry(walls.applyMatrix4(mat(F.x, F.y + (high - 1.2) / 2, F.z, F.ry)), COL.white);
    const tw = W - 2 * LEAN * (high + 1.2), td = D - 2 * LEAN * (high + 1.2);
    F.part('box', COL.maroon, 0, high + band / 2, 0, tw + 0.14, band, td + 0.14, K.brush);
    for (const f of sides) {
      const long = f % 2 ? td : tw, n = Math.round(long / 1.25);
      for (let k = 0; k < n; k++) M.add('cylLo', COL.white, onFace(F.x, F.z, F.ry, f, (f % 2 ? tw : td) / 2 + 0.07, ((k + 0.5) / n - 0.5) * long, F.y + high + band * 0.52, 0.02, 0.15, 0.05, 0.15).multiply(new THREE.Matrix4().makeRotationX(H)), 0, K.paint);
    }
    F.part('box', COL.brush, 0, high + band + 0.07, 0, tw + 0.5, 0.14, td + 0.5, K.wood);
    F.part('box', COL.white, 0, high + band + 0.23, 0, tw + 0.4, 0.2, td + 0.4);
    F.part('box', COL.mud, 0, high + band + 0.34, 0, tw - 0.5, 0.05, td - 0.5);
    return { half: (f: number, up: number) => (f % 2 ? W : D) / 2 - LEAN * (up + 1.2), roof: high + band + 0.36, tw, td };
  };
  const window = (F: Frame, half: (f: number, up: number) => number, f: number, u: number, up: number, size: number) => ladakhWindow(M, F.x, F.z, F.ry, f, half(f, up), u, F.y + up, size, RED, COL.lintel);
  /** a balcony of red wood two storeys high, glazed, dark panels under the panes (rabsal) */
  const balcony = (F: Frame, half: number, u: number, up: number, wide: number, tiers = 2) => {
    const TIER = 2.35, high = TIER * tiers, out = 0.95, z = half + out / 2, front = half + out;
    F.part('box', WOOD, u, up + high / 2, z, wide, high, out, K.wood);
    for (const e of [-0.36, 0, 0.36]) F.part('box', COL.lintel, u + e * wide, up - 0.16, z - 0.1, 0.2, 0.34, out * 0.8, K.wood);
    F.part('box', YELLOW, u, up - 0.02, z, wide + 0.12, 0.1, out + 0.08, K.dentil);
    const n = Math.max(2, Math.round(wide / 0.85));
    for (let t = 0; t < tiers; t++) {
      const y = up + t * TIER;
      F.part('box', 0x2a1712, u, y + 0.45, front, wide - 0.2, 0.62, 0.05, K.wood);
      F.part('plane', 0x1b2127, u, y + 1.5, front + 0.012, wide - 0.2, 1.3, 1, K.glass);
      for (let k = 0; k <= n; k++) F.part('box', WOOD, u + (k / n - 0.5) * (wide - 0.1), y + TIER / 2, front + 0.04, 0.1, TIER, 0.1, K.wood);
      for (const h of [0.82, 1.7, 2.24]) F.part('box', h > 2 ? BLUE : WOOD, u, y + h, front + 0.04, wide, h > 2 ? 0.14 : 0.08, 0.12, h > 2 ? K.dentil : K.wood);
      for (const e of [-1, 1]) { const [x, , w] = F.point(u + e * (wide / 2 + 0.012), 0, z).toArray(); M.add('plane', 0x1b2127, mat(x, F.y + y + 1.5, w, F.ry + e * H, out - 0.2, 1.2, 1), 0, K.glass); }
      const [x, z0] = F.to(u, front + 0.06);
      NIGHT_SPOTS.panes.push(x, F.y + y + 1.42, z0, Math.sin(F.ry), Math.cos(F.ry));
    }
    F.part('box', CLOTH, u, up + high - 0.02, front + 0.12, wide + 0.1, 0.34, 0.04, K.cloth);
    F.part('box', COL.brush, u, up + high + 0.16, z, wide + 0.4, 0.22, out + 0.35, K.brush);
    F.part('box', COL.white, u, up + high + 0.31, z, wide + 0.46, 0.1, out + 0.4);
  };
  /** a double door in its black frame, a white cloth with the wheel on it hung before it. into: the hall behind it (then the
   *  leaves and the cloth are not built here but in halls.ts, where they open) */
  const door = (F: Frame, half: number, u: number, wide: number, high: number, into = -1) => {
    if (into < 0) {
      F.part('trap', COL.black, u, high / 2, half + 0.03, wide * 1.7, high * 1.18, 0.06, K.paint);
      F.part('box', RED, u, high / 2, half + 0.08, wide, high, 0.08, K.wood);
    } else {
      const frame = shapeOf('trap').scale(wide * 1.7, high * 1.18, 0.06).translate(u, high / 2, half + 0.03), side = (wide - DOOR.w) / 2, at = F.within(u, 0, SILL);
      M.addGeometry(cut(frame, [u - DOOR.w / 2, u + DOOR.w / 2, 0.05, SILL + DOOR.h], true).applyMatrix4(mat(F.x, F.y, F.z, F.ry)), COL.black, 0, K.paint);
      for (const e of [-1, 1]) F.part('box', RED, u + (e * (wide - side)) / 2, high / 2, half + 0.08, side, high, 0.08, K.wood);
      WAYS.push({ which: into, x: at.x, y: at.y, z: at.z, ry: at.ry, out: half, material });
    }
    F.part('box', COL.lintel, u, high + 0.12, half + 0.18, wide * 1.35, 0.2, 0.36, K.wood);
    F.part('box', BLUE, u, high + 0.3, half + 0.24, wide * 1.5, 0.16, 0.48, K.dentil);
    if (into >= 0) return;
    const cy = high * 0.56, c = half + 0.2;
    F.part('box', CLOTH, u, cy, c, wide * 0.94, high * 0.86, 0.03, K.cloth);
    F.part('torus', COL.black, u, cy + 0.1, c + 0.03, wide * 0.2, wide * 0.2, 0.12, K.paint);
    for (let k = 0; k < 4; k++) F.part('box', COL.black, u, cy + 0.1, c + 0.03, 0.05, wide * 0.42, 0.03, K.paint, 0, (k * Math.PI) / 4);
    for (const e of [-1, 1]) for (const f of [-1, 1]) F.part('box', COL.black, u + e * wide * 0.37, cy + f * high * 0.34, c + 0.02, wide * 0.13, wide * 0.13, 0.03, K.paint, 0, Math.PI / 4);
  };
  /** what stands on the corners of the roofs: a striped victory banner of cloth, or a dark one with a trident */
  const banner = (F: Frame, lx: number, up: number, lz: number, plain = false) => {
    if (plain) {
      F.part('cylLo', COL.black, lx, up + 0.45, lz, 0.24, 0.9, 0.24, K.cloth);
      F.part('cylLo', CLOTH, lx, up + 0.5, lz, 0.26, 0.16, 0.26, K.cloth);
      F.part('cylLo', 0xb8281f, lx, up + 1.25, lz, 0.035, 0.75, 0.035, K.paint);
      F.part('box', 0xb8281f, lx, up + 1.35, lz, 0.4, 0.05, 0.05, K.paint);
      for (const e of [-0.18, 0.18]) F.part('box', 0xb8281f, lx + e, up + 1.5, lz, 0.045, 0.32, 0.045, K.paint);
      return;
    }
    [YELLOW, BLUE, CLOTH, 0xb8281f, YELLOW].forEach((col, k) => F.part('cylLo', col, lx, up + 0.3 + k * 0.32, lz, 0.4 - k * 0.012, 0.33, 0.4 - k * 0.012, K.cloth));
    F.part('hemi', COL.gold, lx, up + 1.74, lz, 0.42, 0.24, 0.42, K.gold);
    F.part('spire', COL.gold, lx, up + 1.9, lz, 0.5, 0.8, 0.5, K.gold);
  };
  /** a flight of steps down from an edge (the front of it at lz) */
  const steps = (F: Frame, u: number, wide: number, lz: number, top: number, bottom: number, deep = 0.34) => {
    const n = Math.round((top - bottom) / 0.2), h = (top - bottom) / n;
    for (let k = 0; k < n; k++) { const out = (k + 1) * deep; F.part('box', k % 2 ? 0xe4dccc : COL.white, u, (top - (k + 1) * h + bottom - 0.5) / 2 + h / 2, lz + out / 2 - 0.2, wide, top - (k + 1) * h - bottom + 0.5 + h, out + 0.4); F.wall(u, lz + out / 2 - 0.2, wide, out + 0.4, top - k * h); }
    return n * deep;
  };

  const C = yard(court), P = yard(park), WIDE = court.w / 2, DEEP = court.d / 2;
  {
    // the court's paving: worn slabs, grey and a little purple
    const w = 27, from = -5, to = DEEP - 0.6, step = low ? 6.5 : 2.4;
    M.base = -1e4;
    const nu = Math.round(w / step), nv = Math.round((to - from) / step);
    for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) {
      const du = w / nu, dv = (to - from) / nv, k = rnd();
      C.part('box', [0x8d8288, 0x978c8c, 0x857d85, 0x9c928c][Math.floor(k * 4)], -w / 2 + (i + 0.5) * du, 0.02 + rnd() * 0.015, from + (j + 0.5) * dv, du - 0.05, 0.12, dv - 0.05, K.paint);
    }
    C.part('box', 0x5f574f, 0, -0.03, (from + to) / 2, w, 0.12, to - from, K.paint);
  }
  // the great hall, on its terrace at the back of the court
  const roofs: THREE.Vector3[] = [];
  {
    const UP = 1.5, back = -DEEP + 1, D = 12, W = 30, front = back + D, lip = front + 2.7;
    M.base = C.y;
    C.part('box', COL.white2, 0, UP / 2 - 0.7, (back + lip) / 2, W + 1, UP + 1.4, lip - back);
    C.part('box', 0xb4aaa0, 0, UP + 0.02, lip - 1.35, W + 1.1, 0.1, 2.8, K.paint);
    C.wall(0, (back + lip) / 2, W + 1.1, lip - back, UP + 0.07);
    steps(C, -0.8, 15, lip, UP, 0, 0.36);
    const F = C.within(0, back + D / 2, UP), { half, roof, tw, td } = block(F, W, 9.9, D, 1.5, undefined, DOORS);
    for (const u of DOORS) { door(F, half(0, 1.5), u, 2.3, 3.1, DOORS.indexOf(u)); balcony(F, half(0, 6.5), u, 4.35, 3.4); NIGHT_SPOTS.porch.push(...F.point(u, 3.75, D / 2 + 0.55).toArray()); }
    balcony(F, half(0, 6.5), -11.3, 4.35, 3);
    for (const u of [8.2, 10.8, 13.4]) balcony(F, half(0, 6.5), u, 4.35, 2.3);
    for (const [u, rows] of [[-14.1, 3], [-8.2, 3], [-0.7, 3], [6.1, 3], [-11.3, 1], [9.5, 1], [12.4, 1]]) for (let r = 0; r < rows; r++) window(F, half, 0, u, 1.7 + r * 3.1, 0.95);
    for (const f of [1, 3]) for (let r = 0; r < 3; r++) for (const u of [-3.6, 0, 3.6]) window(F, half, f, u, 1.7 + r * 3.1, 0.95);
    // on the roof: a smaller storey set back, the wheel between two deer over the front, banners, spires
    const S = F.within(0.5, -1.6, roof - 0.1), small = block(S, 13, 2.7, 6, 0.8);
    for (const u of [-4.6, -2.3, 0, 2.3, 4.6]) window(S, small.half, 0, u, 1.35, 0.95);
    for (const e of [-1, 1]) { banner(S, e * 5.9, small.roof, 2.3, true); S.part('spire', COL.gold, e * 2.6, small.roof - 0.05, 0, 0.9, 1.7, 0.9, K.gold); }
    const edge = td / 2 - 0.45;
    F.part('torus', COL.gold, -0.7, roof + 0.95, edge, 0.62, 0.62, 0.62, K.gold);
    F.part('cylLo', COL.gold, -0.7, roof + 0.95, edge, 0.12, 0.2, 0.12, K.gold, H);
    for (const e of [-1, 1]) F.part('rbox', COL.gold, -0.7 + e * 1.15, roof + 0.4, edge, 0.75, 0.6, 0.4, K.gold);
    for (const e of [-1, 1]) for (const f of [-1, 1]) banner(F, e * (tw / 2 - 0.6), roof - 0.05, f * edge);
    for (const u of [-10, -6, 5, 9.5]) banner(F, u, roof - 0.05, edge, true);
    for (const e of [-1, 1]) roofs.push(F.point(e * (tw / 2 - 0.6), roof + 2.6, edge));
    // rows of prayer wheels on either side of the steps
    for (const [a, b] of [[-15.2, -8.7], [7.1, 15.2]]) {
      const w = b - a, u = (a + b) / 2, z = lip + 0.42, n = Math.floor(w / 0.58);
      C.wall(u, z, w + 0.24, 0.9);
      M.base = C.y;
      C.part('box', RED, u, 0.75, z - 0.3, w, 1.3, 0.12, K.wood);
      C.part('box', OCHRE, u, 0.2, z, w, 0.4, 0.74);
      C.part('box', RED, u, 1.46, z, w, 0.14, 0.7, K.wood);
      C.part('box', COL.white, u, 1.62, z, w + 0.24, 0.18, 0.9);
      for (let k = 0; k <= n; k += 3) C.part('box', RED, a + (k / n) * w, 0.9, z + 0.26, 0.09, 1.0, 0.09, K.wood);
      for (let k = 0; k < n; k++) C.part('cylLo', [COL.gold, 0xb8281f, COL.gold, 0x2f6b4f][k % 4], a + ((k + 0.5) / n) * w, 0.93, z + 0.04, 0.18, 0.72, 0.18, K.gold, 0, 0, rnd());
    }
    // white walls close the gaps to the rock on either side
    for (const e of [-1, 1]) { C.part('box', COL.white, e * (W / 2 + 1.7), 2, front - 1.2, 3.6, 5.4, 0.7); C.wall(e * (W / 2 + 1.7), front - 1.2, 3.6, 0.7); }
    for (const u of [-11, -4, 4, 11]) C.solid(u, back + D / 2, 5.5);
    // on foot you can go in (halls.ts): its walls, with the two doorways, one wall between the halls, and at both ends rooms that stay shut
    const gap = DOOR.w / 2 - 0.06, wall = (a: number, b: number, z0: number, z1: number) => F.wall((a + b) / 2, (z0 + z1) / 2, b - a, z1 - z0);
    wall(-W / 2, DOORS[0] - gap, 5.4, D / 2); wall(DOORS[0] + gap, DOORS[1] - gap, 5.4, D / 2); wall(DOORS[1] + gap, W / 2, 5.4, D / 2);
    wall(-W / 2, W / 2, -D / 2, -5.45); wall(-W / 2, -9.45, -D / 2, D / 2); wall(0.25, 0.65, -D / 2, D / 2); wall(14.1, W / 2, -D / 2, D / 2);
    // by each door a board, and the shoes of those who are inside
    const ask = new THREE.MeshLambertMaterial({ map: boardPicture([{ text: 'PLEASE TAKE OFF', size: 46, color: '#f1dfae' }, { text: 'YOUR SHOES', size: 46, color: '#f1dfae' }, { text: 'NO PHOTOS INSIDE', size: 34, color: '#ffffff' }], '#6e2119', 0.84, 0.52) });
    for (const [k, u] of [-2.18, 0.72].entries()) {
      const z = half(0, 1.5) + 0.03, b = new THREE.Mesh(new THREE.PlaneGeometry(0.84, 0.52), ask);
      F.part('box', COL.wood, u, 1.62, z - 0.02, 0.92, 0.6, 0.05, K.wood);
      b.position.copy(F.point(u, 1.62, z + 0.012));
      b.rotation.y = F.ry;
      group.add(b);
      if (!low) for (let i = 0; i < 5; i++) for (const e of [-1, 1]) {
        const s = Math.sin(i * 7.3 + k * 4.1), x = u - 0.62 + i * 0.31 + e * 0.055, zz = D / 2 + 0.24 + 0.06 * s + e * 0.015 * (i % 3), col = [0x2a2320, 0x5a3320, 0x3a4452, 0x7a2a22, 0x8a7a62][(i + k * 2) % 5];
        F.part('rbox', col, x, SILL + 0.035, zz, 0.09, 0.07, 0.27, K.cloth, 0, 0, 0.12 * s); F.part('rbox', col, x, SILL + 0.075, zz - 0.07, 0.085, 0.09, 0.12, K.cloth, 0, 0, 0.12 * s); F.part('box', 0x15110f, x, SILL + 0.122, zz - 0.07, 0.05, 0.004, 0.08, K.paint, 0, 0, 0.12 * s);
      }
    }
  }
  // the galleries on either side of the court
  for (const side of [-1, 1]) {
    const W = 20.4, D = 4.2, F = C.within(side * (WIDE - 0.5 - D / 2), 6.9, 0, -side * H), FLOOR = 3.25, TOP = 6.5, n = 8;
    M.base = F.y;
    F.part('box', OCHRE, 0, TOP / 2 - 0.3, -D / 2 + 0.17, W - 0.1, TOP + 0.6, 0.32);
    for (const e of [-1, 1]) F.part('box', COL.white, e * (W / 2 - 0.15), TOP / 2 - 0.3, 0, 0.3, TOP + 0.6, D);
    F.part('box', COL.footing, 0, 0.05, 0.05, W + 0.1, 0.5, D + 0.2, K.stone);
    F.part('box', COL.wood, 0, FLOOR - 0.1, 0, W - 0.1, 0.2, D - 0.1, K.wood);
    F.part('box', RED, 0, FLOOR - 0.14, D / 2 + 0.02, W + 0.05, 0.36, 0.14, K.wood);
    F.part('box', YELLOW, 0, FLOOR + 0.09, D / 2 + 0.04, W + 0.06, 0.1, 0.16, K.dentil);
    F.part('box', BLUE, 0, TOP - 0.12, D / 2, W + 0.05, 0.26, 0.14, K.dentil);
    F.part('box', COL.maroon, 0, TOP + 0.36, 0, W + 0.3, 0.72, D + 0.36, K.brush);
    F.part('box', COL.white, 0, TOP + 0.79, 0, W + 0.5, 0.16, D + 0.56);
    F.part('box', COL.mud, 0, TOP + 0.88, 0, W - 0.4, 0.05, D - 0.4);
    for (let k = 0; k < 17; k++) F.part('cylLo', COL.white, ((k + 0.5) / 17 - 0.5) * W, TOP + 0.36, D / 2 + 0.2, 0.13, 0.05, 0.13, K.paint, H);
    for (const base of [0.3, FLOOR]) {
      [0xb8281f, YELLOW, BLUE].forEach((col, k) => F.part('box', col, 0, base + 0.95 + k * 0.1, -D / 2 + 0.33, W - 0.6, 0.1, 0.03, K.paint));
      const high = base === FLOOR ? TOP - 0.25 - FLOOR : FLOOR - 0.32 - base;
      for (let k = 0; k < n; k++) {
        const u = (k / (n - 1) - 0.5) * (W - 0.7), y = base + high;
        F.part('box', RED, u, base + high / 2, D / 2 - 0.16, 0.24, high, 0.24, K.wood);
        F.part('box', BLUE, u, y - 0.12, D / 2 - 0.14, 1.3, 0.16, 0.3, K.wood);
        F.part('box', YELLOW, u, y - 0.28, D / 2 - 0.14, 0.75, 0.16, 0.28, K.wood);
      }
    }
    // paintings along the wall below, windows above, the railing
    for (let k = 0; k < 5; k++) {
      const u = (k / 4 - 0.5) * (W - 4.4);
      F.part('box', YELLOW, u, 2.15, -D / 2 + 0.33, 2.5, 1.35, 0.04, K.paint);
      F.part('box', [BLUE, 0x2f6b4f, 0x8a2f24, 0x2f6b4f, BLUE][k], u, 2.15, -D / 2 + 0.36, 2.3, 1.15, 0.04, K.cloth);
      F.part('cylLo', COL.gold, u, 2.2, -D / 2 + 0.39, 0.36, 0.03, 0.36, K.gold, H);
      ladakhWindow(M, F.x, F.z, F.ry, 0, -D / 2 + 0.32, u, F.y + FLOOR + 1.75, 0.85, RED, COL.lintel);
    }
    for (const y of [0.35, 0.98]) F.part('box', RED, 0, FLOOR + y, D / 2 - 0.12, W - 0.5, 0.1, 0.1, K.wood);
    if (!low) for (let u = -W / 2 + 0.6; u < W / 2 - 0.4; u += 0.42) F.part('box', RED, u, FLOOR + 0.66, D / 2 - 0.12, 0.05, 0.6, 0.05, K.wood);
    F.wall(0, 0.05, W + 0.1, D + 0.2, 0.3);
    F.wall(0, -D / 2 + 0.17, W - 0.1, 0.32);
    for (const e of [-1, 1]) F.wall(e * (W / 2 - 0.15), 0, 0.3, D);
    for (let k = 0; k < n; k++) F.wall((k / (n - 1) - 0.5) * (W - 0.7), D / 2 - 0.16, 0.24, 0.24);
    for (const u of [-6, 0, 6]) { F.solid(u, 0, 3.2); NIGHT_SPOTS.porch.push(...F.point(u, 2.7, D / 2 - 0.5).toArray()); }
  }
  // three tall poles, their cloths down to the ground
  for (const [u, v, high, cloth] of [[-6.4, 3.6, 11.4, 0x2f62c0], [0.4, 1.4, 12.6, 0xb8322a], [7, 3.6, 11, 0x2f8a4a]]) {
    C.part('box', COL.white, u, 0.5, v, 1.5, 1.1, 1.5);
    C.part('box', COL.white2, u, 1.15, v, 1.15, 0.3, 1.15);
    C.wall(u, v, 1.5, 1.5);
    C.part('cylLo', 0x7a5a3c, u, high / 2 + 0.6, v, 0.12, high, 0.12, K.wood);
    C.part('cylLo', COL.gold, u, high + 1.25, v, 0.22, 0.34, 0.22, K.gold);
    C.part('sphereLo', COL.gold, u, high + 1.55, v, 0.16, 0.2, 0.16, K.gold);
    flags.banner(C.point(u, high + 0.9, v), high - 2, 0.75, cloth);
    if (cloth === 0xb8322a) flags.banner(C.point(u, high + 0.9, v), high * 0.42, 0.8, 0x2f8a4a);
  }
  // the edge of the court above the place where you park: a white wall, the steps, and over them the gate with its golden roofs
  {
    const z = DEEP - 0.1, drop = park.y - court.y, GATE = 4.6;
    M.base = P.y;
    C.part('box', COL.white2, 0, drop / 2 - 0.44, z + 0.2, court.w + 1, 1 - drop, 2.3);
    C.wall(0, z + 0.2, court.w + 1, 2.3, 0.06);
    for (const e of [-1, 1]) {
      const a = GATE + 0.4, b = WIDE + 0.6, w = b - a, u = (e * (a + b)) / 2;
      C.part('box', COL.white, u, 0.45, z + 0.75, w, 1.2, 0.7);
      C.part('box', COL.maroon, u, 1.14, z + 0.75, w + 0.06, 0.2, 0.76, K.brush);
      C.part('box', COL.white, u, 1.28, z + 0.75, w + 0.12, 0.1, 0.9);
      C.part('rbox', COL.white, e * (GATE + 0.3), 0.3, z + 1.3, 1, 2.6, 2.2);
      C.wall(u, z + 0.75, w + 0.12, 0.9);
      C.wall(e * (GATE + 0.3), z + 1.3, 1, 2.2);
    }
    const out = steps(C, 0, GATE * 2 - 0.4, z + 1.3, 0.06, drop, 0.38);
    M.base = C.y;
    for (const e of [-1, 1]) for (const f of [-1, 1]) {
      C.part('box', COL.stone, e * 3.1, 0.2, z + f * 0.8, 0.62, 0.4, 0.62, K.stone);
      C.part('box', RED, e * 3.1, 2.3, z + f * 0.8, 0.36, 4.1, 0.36, K.wood);
      C.part('box', BLUE, e * 3.1, 4.05, z + f * 0.8, 1.7, 0.24, 0.42, K.wood);
      C.wall(e * 3.1, z + f * 0.8, 0.62, 0.62);
    }
    for (const f of [-1, 1]) C.part('box', YELLOW, 0, 4.3, z + f * 0.8, 7.2, 0.3, 0.36, K.dentil);
    C.part('box', RED, 0, 4.66, z, 7.5, 0.44, 2.3, K.wood);
    C.part('box', BLUE, 0, 4.93, z, 7.9, 0.14, 2.7, K.dentil);
    const eaves = (up: number, w: number, d: number, high: number) => { C.part('box', 0xb8862c, 0, up, z, w, 0.12, d, K.gold); C.part('pyr', COL.gold, 0, up + 0.06 + high / 2, z, w * 1.02, high, d * 1.02, K.gold); };
    eaves(5.08, 9, 4.4, 1.5);
    C.part('box', RED, 0, 6.35, z, 4, 1, 1.7, K.wood);
    C.part('box', BLUE, 0, 6.8, z, 4.5, 0.14, 2.1, K.dentil);
    eaves(6.92, 5.4, 2.9, 1.2);
    C.part('spire', COL.gold, 0, 7.9, z, 1.1, 1.7, 1.1, K.gold);
    NIGHT_SPOTS.porch.push(...C.point(0, 4.0, z).toArray());
    // (nobody drives up there; on foot it is the way in)
    for (let u = -WIDE; u <= WIDE; u += 1.1) C.solid(u, z + (Math.abs(u) < GATE ? out + 0.4 : 0.8), 0.8);
  }
  // the white wing beside the place where you park, with the museum in it
  {
    const F = P.within(-10.4, -4.2, 0, H), W = 18, D = 7.4, { half, roof, tw, td } = block(F, W, 9.3, D, 1.2);
    door(F, half(0, 1.4), 0, 1.8, 2.6);
    balcony(F, half(0, 5.6), 0, 4, 3.2);
    for (let r = 0; r < 3; r++) for (const u of [-7.3, -5, -2.8, 2.8, 5, 7.3]) if (r || Math.abs(u) > 3) window(F, half, 0, u, 1.7 + r * 2.95, 0.95);
    for (const f of [1, 3]) for (let r = 0; r < 3; r++) for (const u of [-1.9, 1.9]) window(F, half, f, u, 1.7 + r * 2.95, 0.9);
    for (const e of [-1, 1]) banner(F, e * (tw / 2 - 0.5), roof - 0.05, td / 2 - 0.45);
    for (const u of [-3.5, 3.5]) banner(F, u, roof - 0.05, td / 2 - 0.4, true);
    roofs.push(F.point(-tw / 2 + 0.5, roof + 2.6, td / 2 - 0.45), F.point(tw / 2 - 0.5, roof + 2.6, td / 2 - 0.45));
    const picture = new THREE.Mesh(new THREE.PlaneGeometry(2.7, 0.52), new THREE.MeshLambertMaterial({ map: boardPicture([{ text: 'HEMIS MUSEUM', size: 50, color: '#f1dfae' }], '#6e2119', 2.7, 0.52) }));
    picture.position.copy(F.point(0, 3.32, half(0, 3.3) + 0.5));
    picture.rotation.y = F.ry;
    group.add(picture);
    NIGHT_SPOTS.porch.push(...F.point(1.7, 2.9, D / 2 + 0.4).toArray());
    for (const u of [-6.6, -3.3, 0, 3.3, 6.6]) F.solid(u, 0, 3.7);
    F.wall(0, 0, W, D);
    [[6.2, 0x23262a], [7.7, 0x7a1f1a]].forEach(([u, col], i) => { const b = F.point(u, 0, D / 2 + 1.5); motorbike(M, b.x, g(b.x, b.z), b.z, F.ry + 0.35, col, i); colliders.later(b.x, b.z, 0.7); });
  }

  // --- round it: chortens and a mani wall at the way in, poplars, the monks' houses up the rocks, and a shrine above them all ---
  for (const x of [-1128.6, -1132.4, -1136.2]) { chorten(M, g, x, 592.9, 0.8, 0); colliders.later(x, 592.9, 1.2); }
  maniWall(M, g, -1143.2, 592.8, 0, 8.4);
  for (let x = -1147; x <= -1139.4; x += 1.5) colliders.later(x, 592.8, 0.95);
  for (const [x, z] of [[-1130.6, 615.4], [-1128.8, 618.2], [-1127.6, 614.8], [-1130.8, 619], [-1126.4, 617.4]]) tree(x, z, 'poplar', rnd);
  for (const [x, z] of [[-1053, 434.5], [-1057.5, 453.5], [-1050, 455]]) tree(x, z, 'willow', rnd);
  for (let k = 0; k < 9; k++) { const x = -1132 + k * 0.85, z = 613.2; M.base = g(x, z); M.add('sphereLo', COL.white, mat(x, g(x, z) + 0.12, z, rnd() * 3, 0.26 + rnd() * 0.08, 0.24, 0.24), 0, K.plaster); }
  for (const [x, z, w, d, floors, color] of HOUSES) {
    // each looks straight down its slope, and is built into it: from the lowest ground under it, its back wall in the hill
    const ry = Math.atan2(g(x - 3, z) - g(x + 3, z), g(x, z - 3) - g(x, z + 3)), c = Math.cos(ry), s = Math.sin(ry);
    let low = Infinity;
    for (const u of [-w / 2, 0, w / 2]) low = Math.min(low, g(x + u * c + (d / 2) * s, z - u * s + (d / 2) * c));
    const hs = house(M, () => low, x, z, ry, rnd, { w, d, floors, color });
    colliders.later(x, z, hs.r, WHEELS);
    colliders.walls.add(x, z, ry, w + 0.18, d + 0.18, hs.roof);
  }
  {
    const [x, z] = SHRINE, F = frame(x, g(x, z) + 0.3, z, H * 0.7), { half, roof } = block(F, 5.4, 3.4, 4.4, 0.8);
    M.base = F.y;
    F.part('box', COL.footing, 0, -1.6, 0, 5.8, 3.6, 4.8, K.stone);
    door(F, half(0, 1), 0, 1.1, 1.9);
    F.part('spire', COL.gold, 0, roof - 0.05, 0, 1.2, 2, 1.2, K.gold);
    F.solid(0, 0, 3);
    F.wall(0, 0, 5.8, 4.8);
    // flags from it down over the gorge, and from the roofs up to the rocks
    const top = F.point(0, roof + 1.6, 0), tie = (a: THREE.Vector3, tx: number, tz: number, sag = 0.03) => flags.string(a, V(tx, g(tx, tz) + 1.2, tz), sag, 0.36);
    for (const [tx, tz] of TIES) tie(top, tx, tz);
    tie(roofs[1], -1172, 577);
    tie(roofs[0], -1172, 634);
    flags.string(roofs[0], C.point(-WIDE + 3, 9.4, 8), 0.05, 0.34);
    flags.string(roofs[1], C.point(WIDE - 3, 9.4, 8), 0.05, 0.34);
    for (const e of [-1, 1]) C.part('cylLo', 0x5a4a3a, e * (WIDE - 3), 8.4, 8, 0.06, 2.4, 0.06, K.wood);
  }
  sign(L.hemis.at - 9, -6.8, [{ text: 'HEMIS MONASTERY', size: 50 }, { text: 'PARK HERE · WALK ROUND THE SHRINES TO THE LEFT', size: 24 }], '#f2ede1', 3.4, 1.4);

  const all = M.build(material);
  if (all) group.add(all);
  return group;
}

/** the doors of the great front, along it: to the middle temple and to the assembly hall */
const DOORS = [-4.6, 3.2];

/** the monks' houses: where they stand, width, depth, storeys, colour */
const HOUSES: [number, number, number, number, number, number][] = [
  [-1135, 579, 6.4, 4.4, 2, COL.white], [-1127, 580.5, 5.2, 4, 2, COL.white], [-1142, 569.5, 5.8, 4.2, 2, COL.white], [-1148.5, 566.5, 5.2, 4, 2, COL.white], [-1157, 567, 6, 4.2, 2, COL.white], [-1143, 560.5, 4.6, 3.8, 2, COL.maroon],
  [-1116.5, 618, 6, 4.4, 2, COL.white], [-1107.5, 621.5, 5.4, 4.2, 2, COL.white], [-1114, 627, 5.6, 4.2, 2, COL.white], [-1106, 630.5, 5, 4, 1, COL.mud], [-1112.5, 636, 5.2, 4, 2, COL.white], [-1186, 639.5, 5, 4, 1, COL.maroon],
];
const SHRINE: [number, number] = [-1153, 558.5];
const TIES: [number, number][] = [[-1123.5, 541], [-1126, 531], [-1181, 566]];
