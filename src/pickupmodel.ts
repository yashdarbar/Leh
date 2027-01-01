// What the pickup looks like: a long four-door truck with an open back, a step along each side, black plastic over its
// wheels and a hoop behind the cab with prayer flags on it. In the back lies what you camp with: two boxes, the rolled
// tent, blue water cans, a gas bottle, chairs, a bag, and the tin box with the kitchen.
//
// The sheet metal is a few formulas, as on the camper van (vanmodel.ts): `body` is its outline seen from above at any
// height, along the side and round the corners; `rear` is the back of the cab. Everything else is laid on those.
//
// It has an inside for the driver's view, which is also what you see through its windows. The walls are two skins, one
// facing out and one facing in, so nothing is swapped when you sit at the wheel.
//
// Body frame as in vehicle.ts: +x left, +y up, +z forward. Only the +x half is worked out; `two` adds its mirror image.
import * as THREE from 'three';
import { ROUND, around, pad, pipe, raised, sheet, span, straight, through, type Face, type P2, type P3 } from './jeepbody';
import { Parts, box, castAsOne, cyl, rb as rounded } from './parts';
import { along, bowl, castWheel, dome, frame, planar, ring, rows, seam, tyre } from './realparts';
import { inward, loft, mirrored, solid, tint } from './shapes';
import type { Steps } from './breath';

export type PickupMats = Record<'paint' | 'trim' | 'steel' | 'chrome' | 'rim' | 'alloy' | 'glass' | 'lens' | 'lamp' | 'tail' | 'rev' | 'amber' | 'plate' | 'tyre' | 'dash' | 'face' | 'cab' | 'load' | 'gun' | 'gloss' | 'net' | 'strip' | 'gap' | 'decal' | 'hub' | 'disc' | 'nut' | 'bright', THREE.Material>;

const { clamp, lerp, smoothstep } = THREE.MathUtils;
const PI = Math.PI;
const rb = (w: number, h: number, d: number, r: number, seg = Math.min(w, h, d) < 0.05 ? 1 : 2) => rounded(w, h, d, r, seg);

// --- the shape ------------------------------------------------------------------------------------------------
/** the axles, the tyre; the wheel arches: their radius and middle; the body's foot */
export const AXLES = [1.55, -1.55], TYRE = 0.39;
/** its tyre's shape; and where the middle of the spare is, lying under the back */
export const SHAPE = { R: TYRE, half: 0.127, rim: 0.226, blocks: 30 }, SPARE: P3 = [0, 0.4, -2.24];
const AR = 0.5, AY = 0.41, BOT = 0.5, DZ = Math.sqrt(AR * AR - (BOT - AY) ** 2), A0 = Math.atan2(BOT - AY, DZ);
/** the nose and how round its corners are; where the side ends and the corner begins */
const NOSE = 2.36, RN = 0.3, ZC = NOSE - RN;
/** the back of the cab, likewise; between the front doors and the back ones */
const RT = 0.07, ZT = -0.97 + RT, BP = -0.13;
/** the open back: from where to where, its corners, half its width inside, its floor and its rail */
const BED: P2 = [-1, -2.72], RB = 0.08, ZB = BED[1] + RB, IN_X = 0.7, FLOOR_B = 0.76, RAIL = 1.21;
/** the waist, where the windows begin, and where the roof does */
const H0 = 1.17, H1 = 1.68;
/** a point in the cab, and one in the back, that the walls face away from; the cab's floor */
const IN: P3 = [0, 1.15, 0], IN_B: P3 = [0, 0.95, -1.8], FLOOR = 0.56;

/** half its width at its widest: full along the side, narrower to the nose */
const belt = (z: number) => 0.915 - 0.06 * clamp((z - 0.9) / 1.3, 0, 1) ** 2;
/** the sides are tucked in below, and lean in above the waist; the nose leans back above the lamps */
const inset = (y: number) => (y < 0.95 ? 0.045 * ((0.95 - y) / 0.45) ** 2 : y < H0 ? 0.03 * ((y - 0.95) / 0.22) ** 2 : 0.03 + 0.27 * (y - H0) + 0.045 * ((y - H0) / 0.51) ** 2);
/** two lines pressed along its side, sharp enough to catch the light: under the door handles, and above the sill */
const LINE = 1.0, SILL = 0.665;
const pressed = (s: number, y: number) => {
  const a = LINE - y, b = SILL - y;
  const up = 0.013 * (a > 0 ? Math.max(0, 1 - a / 0.2) ** 2.2 : Math.max(0, 1 + a / 0.08) ** 1.5) * smoothstep(s, ZB + 0.12, ZB + 0.45) * (1 - smoothstep(s, ZC - 0.35, ZC + 0.2));
  const low = 0.016 * (b > 0 ? smoothstep(b, 0, 0.035) : 0) * (1 - smoothstep(Math.abs(s - 0.04), 0.74, 0.95));
  return up + low;
};
const lean = (y: number) => 0.08 * (Math.max(0, y - 0.85) / 0.3) ** 2;
const XN = belt(NOSE) - RN;
/** round it at a height. s: along the side it is z; past ZC round the corner (+1) and to the middle of the nose (+2); before
 *  ZB round the corner of the open back (-1) and along the post beside the tailgate (-2) */
const body: Face = (s, y) => {
  const i = inset(y) - pressed(s, y);
  if (s > ZC) {
    const a = (Math.min(s - ZC, 1) * PI) / 2, t = Math.max(0, s - ZC - 1), z = ZC + RN * Math.sin(a) - lean(y) * Math.sin(a);
    return t > 0 ? [XN * (1 - t), y, z + 0.05 * (1 - (1 - t) ** 2) ** 2] : [belt(ZC + RN * Math.sin(a)) - RN * (1 - Math.cos(a)) - i * Math.cos(a), y, z];
  }
  if (s < ZB) {
    const a = (Math.min(ZB - s, 1) * PI) / 2, t = Math.max(0, ZB - s - 1);
    return [t > 0 ? lerp(belt(ZB) - i - RB, IN_X, t) : belt(ZB) - i - RB * (1 - Math.cos(a)), y, ZB - RB * Math.sin(a)];
  }
  return [belt(s) - i, y, s];
};
/** the same, but by how far along it is, also round the nose's corner */
const beside: Face = (z, y) => body(z <= ZC ? z : ZC + Math.asin(Math.min(1, (z - ZC) / RN)) / (PI / 2), y);
/** the body's lower edge: the sill, or the arch over a wheel */
const foot = (s: number) => AXLES.reduce((y, a) => (Math.abs(s - a) < DZ ? AY + Math.sqrt(AR * AR - (s - a) ** 2) : y), BOT);
/** the back of the cab: where its corner begins at a height (it leans forward above the waist); k round the corner (1) and to the middle (2) */
const zt = (y: number) => ZT + 0.1 * clamp((y - H0) / (H1 - H0), 0, 1);
const rear: Face = (k, y) => {
  const z = zt(y), a = (Math.min(k, 1) * PI) / 2, w = body(z, y)[0];
  return [k > 1 ? (w - RT) * (2 - k) : w - RT * (1 - Math.cos(a)), y, z - RT * Math.sin(a)];
};

/** the windscreen: how far forward it is at a height, and how far back it bends to the pillars */
const wz = (y: number) => 1.14 - 1.216 * (y - H0), BOW = 0.16, SQ = 2.6;
const bend = (x: number) => BOW * (1 - Math.max(0, 1 - Math.abs(x) ** SQ) ** (1 / SQ));
/** where the side's front edge meets it */
const pillar = (y: number) => wz(y) - BOW;
/** u from one pillar (0) to the other (1), v from its foot to the roof; and the back window's wall likewise */
const screen: Face = (u, v) => {
  const y = lerp(H0, H1, v), k = 2 * u - 1, x = Math.sign(k) * (1 - (1 - Math.abs(k)) ** SQ);
  return [x * body(pillar(y), y)[0], y, wz(y) - bend(x)];
};
const backScreen: Face = (u, v) => { const y = lerp(H0, H1, v), p = rear(1, y); return [(2 * u - 1) * p[0], y, p[2]]; };

/** the bonnet's height, with a flat raised middle; the shoulder along its edge */
const mid = through([[0.9, 1.235], [1.2, 1.23], [1.5, 1.215], [1.8, 1.185], [2.05, 1.145], [2.25, 1.1], [2.42, 1.045]]);
const lid = (x: number, z: number) => mid(clamp(z, 0.9, 2.42)) - 0.025 * (x / 0.88) ** 2 + 0.02 * smoothstep(0.56 - Math.abs(x) - 0.03 * (z - 1), 0, 0.07) * smoothstep(2.3 - z, 0, 0.35);
const EDGE = 0.045, S0 = pillar(H0), W0 = body(S0, H0)[0];
const drop = (q: number) => EDGE * (1 - Math.sqrt(1 - (1 - Math.min(q, 1)) ** 2));
/** how far in from the outline a point is, seen from above */
const within = (x: number, z: number) => RN - Math.hypot(Math.max(0, x - belt(z) + 0.03 + RN), Math.max(0, z - ZC - 0.05 * (1 - Math.min(1, x / XN) ** 2) ** 2));
/** (round the nose, which already leans back there, the edge starts a little way into its bend) */
const bent = (s: number) => 0.05 * clamp(s - ZC, 0, 1) ** 2;
const rim = (s: number) => { if (s <= S0) return H0; const [x, , z] = body(s, 1.05); return Math.min(H0, lid(x, z) - drop(bent(s))); };
/** the bonnet: s along its edge as in `body`, t from there (0) in to the foot of the windscreen (1) */
const bonnet: Face = (s, t) => {
  const p = body(s, rim(s)), f = s < ZC ? (0.18 * (s - S0)) / (ZC - S0) : s < ZC + 1 ? 0.18 + 0.15 * (s - ZC) : 0.33 + 0.67 * (s - ZC - 1);
  const u = 1 - f, qx = W0 * u, qz = wz(lerp(lid(qx, 1.06), H0, u ** 8)) - bend(u), x = lerp(p[0], qx, t), z = lerp(p[2], qz, t);
  return [x, lid(x, z) - drop(bent(s) + Math.max(0, within(x, z) - within(p[0], p[2])) / 0.075), z];
};
/** the lower body: s as in `body`, v from its foot (0) past the top of the arches (1) to its top edge (2: the bonnet, the windows, the rail of the open back) */
const OVER = 0.94, UP2 = 1.03;
const skirt: Face = (s, v) => {
  if (v <= 1) return body(s, lerp(foot(s), OVER, v));
  const top = s < BED[0] + 0.02 ? RAIL : rim(s), q = v - 1, k = smoothstep(s, ZC - 0.1, ZC + 0.6);
  return body(s, lerp(q < 0.7 ? lerp(OVER, UP2, q / 0.7) : lerp(UP2, top, (q - 0.7) / 0.3), lerp(OVER, top, q), k));
};

/** the roof: k from the middle of the windscreen's top (0) to the pillar (1), along the side (2), round the corner (3) to the
 *  middle of the back (4); e from that edge (0) in to the middle (1) */
const eaves = (k: number): P3 => (k < 1 ? screen(0.5 + 0.5 * k, 1) : k < 2 ? body(lerp(pillar(H1), zt(H1), k - 1), H1) : rear(k - 2, H1));
const roof: Face = (k, e) => {
  const [x, , z] = eaves(k), c = -0.22 + 0.45 * (z + 0.19), d = e * Math.hypot(x, z - c), px = x * (1 - e);
  return [px, H1 + 0.05 * Math.sqrt(1 - (1 - Math.min(d / 0.12, 1)) ** 2) + 0.05 * smoothstep(d, 0, 0.28) * (1 - 0.5 * (px / 0.7) ** 2), lerp(z, c, e)];
};
/** a panel of the side above the waist, between two edges: 0..1 back from the front one, 0..1 up */
const panel = (z0: (y: number) => number, z1: (y: number) => number): Face => (a, b) => { const y = lerp(H0, H1, b); return body(lerp(z0(y), z1(y), a), y); };
const frontPanel = panel(pillar, () => BP), rearPanel = panel(() => BP, zt);
/** the nose as (across, up) */
const nose: Face = (x, y) => { const p = body(ZC + 2 - Math.min(1, Math.abs(x) / XN), y); return [x, y, p[2]]; };

/** how far the inner skin is from the outer one */
const WALL = 0.045;
/** the wall inside, below the windows (it stops above a wheel arch): s along the cab, v up */
const lining: Face = (s, v) => { const [x, y, z] = body(s, lerp(Math.max(FLOOR, foot(s) + 0.02), H0, v)); return [x - WALL, y, z]; };
/** a bar along the outline (a bumper): s along it, k round it. y: its height, h, d: half its height and depth, out: how far off */
const bar = (y: number, h: number, d: number, out: number, s0: number): Face => (k, s) => {
  const a = body(s - 0.004, y), b = body(s + 0.004, y), p = body(s, y), l = Math.hypot(b[0] - a[0], b[2] - a[2]), nx = (b[2] - a[2]) / l, nz = -(b[0] - a[0]) / l, [[c, n]] = around(k, 9);
  // (it closes to a round end)
  const e = Math.sqrt(1 - (1 - clamp((s - s0) / 0.03, 0, 1)) ** 2), o = lerp(0.014 * c, out + c * d, smoothstep(s - s0, 0, 0.62)) * (c > 0 ? 0.3 + 0.7 * e : 1);
  return [p[0] + nx * o, y + n * h * e, p[2] + nz * o];
};
/** f, lifted off itself by as much as `off` says: a lamp that stands out of the sheet and sinks into it at its edges */
const puffed = (f: Face, off: (u: number, v: number) => number, from: P3): Face => (u, v) => raised(f, off(u, v), from)(u, v);

// --- colours ---------------------------------------------------------------------------------------------------
const GREY = 0x2d2c2b, CEIL = 0x8f8a80, SEAT = 0x3b3530, SEAM = 0x6b3a24, MAT = 0x1d1c1b;
const ORANGE = 0x9c4a22, TIN = 0x8f9294, OLIVE = 0x4a5038, WATER = 0x2b4d74, RED = 0x86281e, STRAP = 0x8f7434;
/** the five colours of prayer flags, in their order */
const FLAGS = [0x3f5f8a, 0xd2ccbc, 0x96382e, 0x4f7a55, 0xb8923a];

/** what moves, besides the wheels */
export interface PickupParts {
  /** the tailgate turns down about its foot */
  gate: THREE.Group;
  /** the rolled tent and the box with the kitchen: not there while the camp is up */
  camp: THREE.Group;
  /** the steering wheel and the two needles */
  wheel: THREE.Group; needles: THREE.Object3D[];
}

export function* buildPickup(group: THREE.Group, m: PickupMats): Steps<PickupParts> {
  const P = new Parts(), both = [-1, 1];
  const two = (mat: THREE.Material, g: THREE.BufferGeometry, Q = P) => { Q.add(mat, g); Q.add(mat, mirrored(g)); };
  /** something in the cab, or of the load, in its colour */
  const own = (g: THREE.BufferGeometry, color: number) => tint(g.index ? g.toNonIndexed() : g, color);
  const cab: Put = (g, color, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) => { P.add(m.cab, own(g, color), x, y, z, rx, ry, rz); };
  const arch = (za: number) => span(A0, PI - A0, 20).map((a) => za - AR * Math.cos(a));
  const turn = (a: number, b: number, n = 6) => span(a, b, n).slice(1);
  /** a gap between two panels, on both sides of it */
  const slot = (f: Face, path: P2[], w: number, from: P3, twice = true, off = 0.0022) => { const [s, l] = seam(f, path, w, from, off); if (twice) { two(m.gap, s); two(m.paint, l); } else { P.add(m.gap, s); P.add(m.paint, l); } };
  const fine = (path: P2[], step = 0.024) => path.flatMap((p, i): P2[] => { const q = path[i + 1]; return q ? span(0, 1, Math.max(1, Math.ceil(Math.hypot(q[0] - p[0], q[1] - p[1]) / step))).slice(0, -1).map((t): P2 => [lerp(p[0], q[0], t), lerp(p[1], q[1], t)]) : [p]; });

  yield;
  // --- the cab's lower half and the wings; its back; the bonnet; the roof
  // (rows close together at the two pressed lines)
  const UP = [0, 0.05, 0.14, 0.22, 0.29, 0.33, 0.365, 0.374, 0.383, 0.41, 0.46, 0.55, 0.68, 0.82, 1, 1.2, 1.34, 1.42, 1.455, 1.466, 1.477, 1.5, 1.56, 1.63, 1.7, 1.78, 1.86, 1.93, 1.975, 2];
  two(m.paint, sheet(skirt, [ZT, -0.8, -0.7, -0.6, -0.45, BP, 0.3, 0.6, 0.7, 0.8, 0.9, ...arch(AXLES[0]), ZC, ...turn(ZC, ZC + 1, 8), ...turn(ZC + 1, ZC + 2, 5)], UP, IN));
  two(m.paint, sheet(rear, [...span(0, 1, 5), 2], [BOT, 0.7, 0.95, H0], IN));
  two(m.paint, sheet(rear, span(0, 1, 5), [H0, 1.34, 1.51, H1], IN));
  two(m.paint, sheet(bonnet, [S0, 1.05, 1.15, 1.25, 1.35, 1.45, 1.55, 1.65, 1.75, 1.84, 1.93, 2, ZC, ...turn(ZC, ZC + 1, 12), ...[0.03, 0.055, 0.08, 0.105, 0.13, 0.155, 0.18, 0.24, 0.4, 0.6, 0.8, 1].map((j) => ZC + 1 + j)], [0, 0.004, 0.01, 0.018, 0.03, 0.045, 0.065, 0.08, 0.1, 0.13, 0.16, 0.25, 0.36, 0.5, 0.65, 0.8, 0.92, 1], IN));
  // (where it opens: along its shoulders and across above the lamps)
  {
    const at = [...span(S0 + 0.08, ZC, 26), ...turn(ZC, ZC + 1, 12), ...turn(ZC + 1, ZC + 2, 10)].map((s): P2 => {
      let a = 0, b = 1; const p = bonnet(s, 0), in0 = within(p[0], p[2]);
      for (let i = 0; i < 18; i++) { const t = (a + b) / 2, q = bonnet(s, t); if (within(q[0], q[2]) - in0 < 0.07) a = t; else b = t; }
      return [s, a];
    });
    slot(bonnet, at, 0.007, IN, true, 0.0035);
  }
  two(m.paint, sheet(roof, [...span(0, 1, 12), ...span(1, 2, 6).slice(1), ...span(2, 3, 5).slice(1), 3.5, 4], [0, 0.006, 0.02, 0.05, 0.09, 0.13, 0.18, 0.3, 0.55, 0.8, 1], IN));
  two(m.trim, sheet((k, e) => { const p = eaves(k); return [p[0] + 0.002, p[1] + lerp(-0.006, 0.008, e), p[2]]; }, span(1, 2, 8), [0, 1], IN));

  yield;
  // --- the open back: its sides and posts, the liner in it (black, with ribs), boxes over the wheels, a cap along each rail
  two(m.paint, sheet(skirt, [ZB - 2, ZB - 1.5, ...span(ZB - 1, ZB, 5), ZB + 0.12, ZB + 0.2, ZB + 0.28, ZB + 0.36, -2.1, ...arch(AXLES[1]), BED[0]], UP, IN_B));
  const long = BED[0] - BED[1], half = (BED[0] + BED[1]) / 2;
  for (const sx of both) {
    P.add(m.trim, box(0.02, RAIL - FLOOR_B, long - 0.004), sx * IN_X, (RAIL + FLOOR_B) / 2, half);
    P.add(m.trim, rb(0.2, 0.2, 0.96, 0.03), sx * 0.61, FLOOR_B + 0.1, AXLES[1]);
    P.add(m.trim, rb(0.198, 0.03, long + 0.012, 0.012), sx * 0.785, RAIL + 0.004, half);
    P.add(m.steel, rb(0.02, 0.02, 1.4, 0.006), sx * (IN_X - 0.02), RAIL - 0.1, half);
  }
  P.add(m.trim, box(1.72, RAIL - BOT, 0.03), 0, (RAIL + BOT) / 2, BED[0] - 0.014);
  P.add(m.trim, rb(1.72, 0.03, 0.07, 0.01), 0, RAIL + 0.004, BED[0] - 0.035);
  P.add(m.trim, box(1.42, 0.02, long), 0, FLOOR_B - 0.01, half);
  for (let x = -0.6; x < 0.65; x += 0.15) P.add(m.trim, rb(0.05, 0.014, long - 0.06, 0.005), x, FLOOR_B + 0.004, half);

  yield;
  // --- the wheel arches: the hollow, the black plastic over the edge, a flap behind the wheel
  const OUT = 0.05, WIDE = 0.062;
  for (const za of AXLES) {
    const as = span(A0, PI - A0, 24), D = za > 0 ? 0.42 : 0.5, from: P3 = [0.6, 0.45, za];
    const lip = (a: number, r = AR): P2 => [za - r * Math.cos(a), AY + r * Math.sin(a)];
    const edge = (a: number, r: number, off: number): P3 => { const [z, y] = lip(a, r), p = beside(z, y); return [p[0] + off, y, p[2]]; };
    two(m.trim, inward(sheet((a, t) => { const p = edge(a, AR - 0.007 * Math.min(t / 0.05, 1), OUT); return [lerp(p[0], D, t), p[1], p[2]]; }, as, [0, 0.05, 0.12, 1], from)));
    two(m.trim, sheet((a, t) => { const [z, y] = lip(a); return [D, lerp(y, BOT - 0.06, t), z]; }, as, [0, 1], [0, 0.6, za]));
    // (round over its outer edge, and so far down into the sheet that no gap shows)
    two(m.trim, sheet((a, t) => edge(a, AR + WIDE * t, OUT * Math.sqrt(1 - Math.max(0, (t - 0.45) / 0.55) ** 2) - 0.004), as, [0, 0.25, 0.45, 0.65, 0.8, 0.9, 0.96, 1], from));
    for (const a of [A0, PI - A0]) two(m.trim, sheet((t, e) => { const p = edge(a, AR + WIDE * t, OUT * Math.sqrt(1 - Math.max(0, (t - 0.45) / 0.55) ** 2) - 0.004); return [lerp(p[0] - OUT, p[0], e), p[1], p[2]]; }, [0, 0.45, 0.8, 1], [0, 1], [0.8, 0.9, za]));
    two(m.trim, rb(0.25, 0.3, 0.014, 0.006).rotateX(0.06).translate(0.79, 0.37, za - 0.53));
  }

  yield;
  // --- underneath: the frame, the engine's pan, the tank, the exhaust, the back springs, the spare
  for (const [a, b] of [[ZT - 0.05, AXLES[0] - DZ], [AXLES[0] + DZ, NOSE - 0.08]]) P.add(m.trim, box(a > 0 ? 1.36 : 1.66, 0.02, b - a), 0, BOT + 0.012, (a + b) / 2);
  P.add(m.trim, box(0.86, 0.02, 1.4), 0, BOT, AXLES[0]);
  // (behind the axle the rails make room for the spare between them, and the cross beams run over it with its winch)
  for (const sx of both) { P.add(m.steel, box(0.09, 0.15, 3.95), sx * 0.43, 0.46, 0.275); P.add(m.steel, box(0.065, 0.15, 1.05), sx * 0.4425, 0.46, -2.225); }
  P.add(m.steel, box(0.86, 0.1, 0.09), 0, 0.46, -0.9);
  for (const z of [-2, -2.6]) P.add(m.steel, box(0.95, 0.07, 0.08), 0, 0.57, z);
  P.add(m.steel, box(0.14, 0.05, 0.6), 0, 0.585, -2.3); P.add(m.steel, cyl(0.011, 0.011, 0.1, 6), 0, 0.525, SPARE[2]);
  P.add(m.steel, rb(0.5, 0.14, 0.7, 0.05), 0, 0.42, 1.35);
  P.add(m.trim, rb(0.42, 0.22, 0.95, 0.05), 0.68, 0.44, -0.4);
  P.add(m.steel, cyl(0.035, 0.035, 2.5, 10), 0, 0.42, -0.35, PI / 2);
  P.add(m.steel, pipe([[-0.3, 0.42, 1], [-0.3, 0.38, 0], [-0.32, 0.38, -0.9], [-0.33, 0.6, -1.5], [-0.62, 0.52, -2.1], [-0.72, 0.42, -2.5], [-0.74, 0.42, -2.78]], 0.032, 30));
  P.add(m.steel, rb(0.24, 0.16, 0.6, 0.07), -0.3, 0.39, -0.35);
  two(m.steel, pipe([[0.56, 0.52, AXLES[1] + 0.68], [0.56, 0.35, AXLES[1] + 0.3], [0.56, 0.315, AXLES[1]], [0.56, 0.35, AXLES[1] - 0.3], [0.56, 0.52, AXLES[1] - 0.68]], 0.028, 14, false, 5));

  yield;
  // --- the windows. A panel with a hole in it, the inner skin with the same hole, a rubber seal round it, and the glass
  const loop = (n: number) => [0, 1, 2, 3].flatMap((i) => span(0, 1, n).slice(0, n).map((t) => i + 0.5 - 0.5 * Math.cos(t * PI))).concat(4);
  const window = (f: Face, c: P2, h: P2, o: { one?: boolean; n?: number; sq?: number; ts?: number[]; seal?: number; border?: number }) => {
    const { one = false, n = 8, sq = 11, ts = [0, 0.3, 0.65, 1], seal = 0.007, border = 0.018 } = o, ks = loop(n), inner = raised(f, -WALL, IN);
    const put = (mat: THREE.Material, g: THREE.BufferGeometry) => { if (one) P.add(mat, g); else two(mat, g); };
    const edge = (k: number, g = 1): P2 => { const [p] = around(k, sq); return [c[0] + h[0] * p[0] * g, c[1] + h[1] * p[1] * g]; };
    const at = (k: number, t: number): P2 => { const [, q] = around(k, sq), [a, b] = edge(k); return [lerp(a, 0.5 + 0.5 * q[0], t), lerp(b, 0.5 + 0.5 * q[1], t)]; };
    put(m.paint, sheet((k, t) => f(...at(k, t)), ks, ts, IN));
    put(m.cab, own(inward(sheet((k, t) => inner(...at(k, t)), ks, ts, IN)), GREY));
    put(m.cab, own(sheet((k, t) => { const a = f(...edge(k)), b = inner(...edge(k)); return [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)]; }, ks, [0, 1], f(...c)), 0x161514));
    put(m.trim, pipe(ks.slice(0, -1).map((k) => f(...edge(k))), seal, ks.length * 2, true, 5));
    const pane = raised(f, -0.01, IN);
    put(m.glass, sheet((k, t) => pane(...edge(k, t)), ks, [0, 0.35, 0.7, 1], IN));
    const over = raised(f, -0.008, IN), inn = (k: number, t: number): P2 => { const [x, y] = edge(k), dx = x - c[0], dy = y - c[1]; return [c[0] + dx * (1 - (border * t) / h[0]), c[1] + dy * (1 - (border * 1.4 * t) / h[1])]; };
    put(m.gloss, sheet((k, t) => over(...inn(k, t)), ks, [0, 1], IN));
  };
  window(frontPanel, [0.515, 0.475], [0.455, 0.43], {});
  window(rearPanel, [0.47, 0.475], [0.425, 0.43], {});
  window(backScreen, [0.5, 0.46], [0.44, 0.36], { one: true, n: 10 });
  window(screen, [0.5, 0.505], [0.35, 0.45], { one: true, n: 14, sq: 8, ts: [0, 0.12, 0.3, 0.5, 0.7, 0.85, 1], seal: 0.009, border: 0.03 });
  // the black post between the doors; a moulding along the foot of the windows
  two(m.gloss, sheet(raised(body, 0.004, IN), [BP - 0.05, BP, BP + 0.05], span(H0 + 0.005, H1 - 0.012, 5), IN));
  two(m.trim, pipe(span(ZT - 0.01, S0 - 0.03, 14).map((s) => { const p = body(s, H0); return [p[0], p[1], p[2]]; }), 0.009, 28, false, 6));
  // the cowl, two wipers
  {
    const along = [...span(S0 + 0.12, ZC, 6), ...turn(ZC, ZC + 1, 5), ...turn(ZC + 1, ZC + 2, 6)], under = (s: number): P3 => { const p = bonnet(s, 1); return [p[0], p[1] + 0.002, p[2] + 0.01]; };
    two(m.trim, pipe(along.map(under), 0.024, 40, false, 6));
    // (the glass goes on down behind it: a wall there, or from the driver's seat one looks in under the bonnet and out to the lit road)
    two(m.trim, sheet((s, t) => { const p = under(s), y = lerp(p[1], H0 - 0.01, t); return [p[0], y, p[2] + 1.216 * (p[1] - y) + 0.004]; }, along, [0, 0.5, 1], [0, 1, 2]));
    const on = raised(screen, 0.02, IN);
    for (const [u0, u1] of [[0.36, 0.49], [0.51, 0.66]]) {
      P.add(m.trim, straight(on(u0, 0.12), on((u0 + u1) / 2 + 0.03, 0.19), 0.008, 5));
      P.add(m.trim, pipe(span(u0 - 0.03, u1 + 0.02, 5).map((u, i) => on(u, 0.175 + i * 0.012)), 0.009, 12, false, 5));
    }
  }

  yield;
  // --- the doors: shut lines, handles; mirrors; the filler; side lamps; a step along each side
  const cut = (path: P2[]) => slot(body, fine(path), 0.0075, IN);
  cut([[0.93, H0 - 0.012], [0.94, 1.02], [0.935, 0.8], [0.925, 0.66], [0.9, 0.59], [0.85, 0.562], [0.3, 0.555], [BP, 0.555], [-0.6, 0.555], [-0.72, 0.565], [-0.8, 0.61], [-0.835, 0.7], [-0.845, 0.95], [-0.845, H0 - 0.012]]);
  cut([[BP, 0.555], [BP, 0.85], [BP, H0 - 0.01]]);
  for (const z of [BP + 0.15, -0.7]) {
    // (a hollow for the fingers, and over it the handle, thicker at its foot)
    two(m.gloss, pad(body, [z, 1.082], [0.07, 0.027], 0.003, 4, IN));
    two(m.trim, rb(0.018, 0.03, 0.185, 0.009, 3).translate(body(z, 1.085)[0] + 0.028, 1.085, z));
    for (const e of [-0.075, 0.075]) two(m.trim, rb(0.034, 0.028, 0.03, 0.008).translate(body(z, 1.085)[0] + 0.014, 1.085, z + e));
  }
  // (the mirrors: a black shell, blunt to the wind, its glass behind)
  two(m.trim, straight([0.86, 1.195, 0.83], [0.985, 1.225, 0.815], 0.021, 8));
  two(m.trim, loft([[0.755, 1.032, 1.272, 0.1, 0.078, 0.074, 4.5], [0.772, 1.032, 1.272, 0.104, 0.082, 0.077, 4.5], [0.83, 1.03, 1.27, 0.101, 0.079, 0.073, 4], [0.862, 1.024, 1.266, 0.088, 0.064, 0.058, 3.4], [0.878, 1.016, 1.262, 0.055, 0.036, 0.034, 3]], 28, 3));
  two(m.gloss, rb(0.19, 0.14, 0.006, 0.002).translate(1.032, 1.274, 0.754));
  two(m.chrome, rb(0.172, 0.124, 0.006, 0.002).translate(1.032, 1.274, 0.7515));
  two(m.amber, rb(0.045, 0.01, 0.012, 0.004).rotateY(-0.75).translate(1.098, 1.258, 0.853));
  slot(body, span(0, 4, 40).map((k): P2 => { const [p] = around(k, 5); return [-2.33 + 0.077 * p[0], 0.86 + 0.077 * p[1]]; }), 0.005, IN_B, false);
  // (what it is, on both sides of the back)
  for (const sx of both) {
    const f = raised(body, 0.003, IN_B), g = sheet((a, b) => f(-2.33 + (a - 0.5) * 0.27, 1.1 + (b - 0.5) * 0.085), span(0, 1, 6), span(0, 1, 5), IN_B), uv = new Float32Array(42 * 2);
    for (let i = 0; i < 42; i++) { const a = (i % 7) / 6; uv[2 * i] = sx > 0 ? 1 - a : a; uv[2 * i + 1] = Math.floor(i / 7) / 5; }
    g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    P.add(m.decal, sx > 0 ? g : mirrored(g));
  }
  // (a thin aerial on the wing)
  P.add(m.trim, cyl(0.009, 0.013, 0.03, 10), 0.74, 1.2, 1.08);
  P.add(m.trim, straight([0.74, 1.2, 1.08], [0.75, 1.86, 0.86], 0.0028, 5));
  two(m.trim, rb(0.17, 0.045, 1.86, 0.018).translate(0.94, 0.43, 0.02));
  for (const x of [0.89, 0.93, 0.97]) two(m.steel, box(0.016, 0.006, 1.6).translate(x, 0.455, 0.02));
  for (const z of [-0.7, 0, 0.7]) two(m.steel, straight([0.92, 0.42, z], [0.5, 0.46, z], 0.016, 6));

  yield;
  // --- the nose: a dark grille between lamps that run round the corners; the bumper, painted above and black below
  {
    const c: P2 = [0, 0.92], h: P2 = [0.425, 0.094], wide = (y: number) => 1 + 0.04 * y;
    P.add(m.net, planar(pad((x, y) => nose(x * wide((y - c[1]) / h[1]), y), c, h, 0.004, 9, IN), 7));
    // (three bars across, each with a sharp upper edge, and a frame round it all)
    for (const [y, r0, r1] of [[0.965, 0.0105, 0.026], [0.92, 0.0145, 0.032], [0.875, 0.0105, 0.026]]) {
      const sec: P2[] = [[-r0, 0], [-r0, r1 * 0.75], [-r0 * 0.4, r1], [r0 * 0.75, r1 * 0.94], [r0, r1 * 0.6], [r0, 0]];
      P.add(y === 0.92 ? m.gun : m.gloss, solid(sheet((x, k) => { const [dy, d] = along(sec, k), p = nose(x, y + dy); return [x, y + dy, p[2] + 0.002 + d]; }, span(-0.415, 0.415, 10), rows(5), [0, y, 0])));
    }
    P.add(m.gun, frame(nose, c, h, [[0.02, 0], [0.018, 0.022], [0.012, 0.03], [0.001, 0.028], [-0.004, 0.02], [-0.004, 0]], IN, 9, wide));
  }
  {
    const L0 = ZC + 0.34, L1 = ZC + 1.22;
    /** a from the wing (0) to the grille (1), b up */
    const at = (a: number, b: number): P2 => [lerp(L0, L1, a), lerp(lerp(0.94, 0.842, smoothstep(a, 0, 0.7)), lerp(1.0, 1.006, a), b)];
    const lamp: Face = (a, b) => body(...at(a, b)), side = (a: number, b: number) => Math.min(1, Math.min(a, 1 - a) / 0.045, Math.min(b, 1 - b) / 0.12), as = [0, 0.022, 0.045, ...span(0.12, 0.88, 14), 0.955, 0.978, 1], bs = [0, 0.06, 0.12, 0.5, 0.88, 0.94, 1];
    two(m.gloss, sheet(puffed(lamp, (a, b) => 0.007 * side(a, b) - 0.002, IN), as, bs, IN));
    two(m.lens, sheet(puffed(lamp, (a, b) => 0.032 * Math.sqrt(side(a, b)) - 0.002, IN), as, bs, IN));
    // (inside: a lip of dull metal under the lamps, the strip of light along it and up its inner end, and two lamps with a thick
    // glass each: dark by day)
    two(m.gun, sheet(puffed(lamp, (_a, b) => 0.008 + 0.012 * smoothstep(0.3 - b, 0, 0.12), IN), span(0.07, 0.95, 14), [0.12, 0.18, 0.24, 0.3], IN));
    two(m.strip, pipe([...span(0.08, 0.93, 14).map((a) => raised(lamp, 0.0205, IN)(a, 0.16)), raised(lamp, 0.02, IN)(0.952, 0.24), raised(lamp, 0.019, IN)(0.955, 0.75)], 0.0045, 40, false, 5));
    for (const [a, k] of [[0.52, 1], [0.8, 0.94]]) {
      const [x, y, z] = lamp(a, 0.61), n = raised(lamp, 1, IN)(a, 0.61), turnY = Math.atan2(n[0] - x, n[2] - z) * 0.55;
      for (const sx of both) {
        const put = (mat: THREE.Material, g: THREE.BufferGeometry, d: number) => P.add(mat, g, sx * (x + Math.sin(turnY) * d), y, z + Math.cos(turnY) * d, 0, sx * turnY);
        put(m.gun, ring([[0.05 * k, 0], [0.05 * k, 0.012], [0.046 * k, 0.016], [0.041 * k, 0.014], [0.036 * k, 0.004]]), 0.004);
        put(m.lamp, new THREE.CircleGeometry(0.037 * k, 22), 0.009);
        put(m.lens, dome(0.036 * k, 0.013), 0.009);
      }
    }
    two(m.amber, sheet(puffed(lamp, () => 0.012, IN), span(0.07, 0.19, 4), [0.45, 0.8], IN));
  }
  const ENDS = [0, 0.008, 0.02, 0.04, 0.06], S1 = ZC + 0.02;
  const bumper = (mat: THREE.Material, f: Face, s0: number) => two(mat, solid(sheet(f, ROUND, [...ENDS.map((d) => s0 + d), ...span(s0 + 0.16, ZC + 1, 7), ...turn(ZC + 1, ZC + 2, 4)], [0, 0.55, 0])));
  bumper(m.paint, bar(0.735, 0.085, 0.055, 0.038, S1), S1);
  bumper(m.trim, bar(0.55, 0.11, 0.06, 0.03, S1), S1);
  // (its middle: the lower half of the grille, black, with the plate on it)
  {
    const low: Face = (x, y) => { const p = nose(x, y); return [x, y, p[2] + 0.097]; }, c: P2 = [0, 0.7], h: P2 = [0.5, 0.088], wide = (y: number) => 1 - 0.1 * y;
    P.add(m.net, planar(pad((x, y) => low(x * wide((y - c[1]) / h[1]), y), c, h, 0.004, 9, IN), 7));
    P.add(m.trim, frame(low, c, h, [[0.03, 0], [0.028, 0.012], [0.018, 0.024], [0.002, 0.022], [-0.004, 0.012], [-0.004, 0]], IN, 9, wide));
    for (const y of [0.655, 0.745]) P.add(m.trim, solid(sheet((x, k) => { const [dy, d] = along([[-0.009, 0], [-0.007, 0.018], [0.006, 0.02], [0.009, 0]], k), p = low(x, y + dy); return [x, y + dy, p[2] + d]; }, span(-0.5, 0.5, 8), rows(3), [0, y, 0])));
  }
  P.add(m.trim, rb(0.53, 0.13, 0.024, 0.006), 0, 0.7, 2.53);
  P.add(m.plate, new THREE.PlaneGeometry(0.5, 0.11), 0, 0.7, 2.5425);
  // (below it a plate of dull metal that takes the stones, with slots in it, and one hook to be pulled out by)
  {
    const skid: Face = (x, t) => { const y = lerp(0.612, 0.425, t), w = lerp(0.44, 0.33, t); return [x * w, y, nose(x * w, 0.6)[2] + 0.1 - 0.07 * Math.max(0, t - 0.8)]; };
    P.add(m.alloy, sheet(skid, [-1, -0.985, -0.6, 0, 0.6, 0.985, 1], [0, 0.03, 0.4, 0.78, 0.82, 1], IN));
    P.add(m.alloy, rb(0.7, 0.012, 0.42, 0.005), 0, 0.422, 2.24, -0.1);
    for (const x of [-0.5, -0.17, 0.17, 0.5]) P.add(m.gap, pad(raised(skid, 0.002, IN), [x, 0.4], [0.11, 0.09], 0.001, 5, IN));
    P.add(m.steel, new THREE.TorusGeometry(0.03, 0.01, 7, 18), 0.4, 0.44, 2.45, 0, PI / 2);
  }
  // (the fog lamps, deep in a black hollow at each corner)
  {
    const off = raised(body, 0.09, IN), c: P2 = [ZC + 0.84, 0.59], h: P2 = [0.23, 0.058];
    two(m.gloss, pad(off, c, h, 0.003, 7, IN));
    two(m.trim, frame(off, c, h, [[0.03, 0], [0.024, 0.012], [0.004, 0.018], [-0.006, 0.004]], IN, 7));
    const [x, y, z] = off(ZC + 0.82, 0.59);
    for (const sx of both) {
      const put = (mat: THREE.Material, g: THREE.BufferGeometry, d: number) => P.add(mat, g, sx * (x + 0.45 * d), y, z + 0.89 * d, 0, sx * 0.42);
      put(m.trim, ring([[0.044, 0], [0.042, 0.018], [0.036, 0.021], [0.034, 0.019]]), 0.002);
      put(m.gun, bowl(0.035, 0.014, 0.018), 0.018);
      put(m.lamp, new THREE.CircleGeometry(0.019, 14), 0.0075);
      put(m.lens, dome(0.035, 0.007), 0.019);
    }
  }

  yield;
  // --- the tail: lamps round the corners, a bumper you can step on with the plate in it
  {
    const at = (a: number, b: number): P2 => [lerp(ZB + 0.055, ZB - 1.9, a), lerp(0.83, 1.13, b)], f: Face = (a, b) => body(...at(a, b));
    const side = (a: number, b: number) => Math.sqrt(Math.min(1, Math.min(a, 1 - a) / 0.05, Math.min(b, 1 - b) / 0.06)), g = (off: number) => puffed(f, (a, b) => off * side(a, b) - 0.002, IN_B);
    const as = [0, 0.012, 0.028, 0.05, ...span(0.12, 0.5, 6), 0.7, 0.9, 0.95, 0.975, 1];
    two(m.trim, sheet(g(0.012), as, [0, 0.02, 0.06, 0.94, 0.98, 1], IN_B));
    // (red above and below, between them the turn lamp at the corner and the white one beside it; one clear glass over all)
    const glow = (mat: THREE.Material, a0: number, a1: number, b0: number, b1: number) => two(mat, sheet(puffed(f, (a, b) => 0.004 + 0.012 * Math.sqrt(Math.min(1, Math.min(a - a0, a1 - a) / 0.02 + 0.1, Math.min(b - b0, b1 - b) / 0.025 + 0.1)), IN_B), [a0, a0 + 0.01, a0 + 0.02, ...span(a0 + 0.06, a1 - 0.06, 7), a1 - 0.02, a1 - 0.01, a1], [b0, b0 + 0.012, b0 + 0.025, (b0 + b1) / 2, b1 - 0.025, b1 - 0.012, b1], IN_B));
    glow(m.tail, 0.05, 0.95, 0.6, 0.95);
    glow(m.tail, 0.05, 0.95, 0.05, 0.33);
    glow(m.amber, 0.05, 0.47, 0.365, 0.565);
    glow(m.rev, 0.51, 0.95, 0.365, 0.565);
    two(m.lens, sheet(g(0.024), as, [0, 0.02, 0.06, 0.94, 0.98, 1], IN_B));
  }
  P.add(m.trim, rb(1.5, 0.05, 0.13, 0.014), 0, 0.625, -2.785);
  P.add(m.trim, rb(1.1, 0.012, 0.09, 0.004), 0, 0.652, -2.79);
  P.add(m.trim, rb(1.3, 0.13, 0.1, 0.03), 0, 0.54, -2.78);
  for (const sx of both) P.add(m.trim, rb(0.3, 0.165, 0.14, 0.03, 3), sx * 0.74, 0.56, -2.775, 0, sx * 0.1);
  P.add(m.gun, rb(1.1, 0.02, 0.012, 0.005), 0, 0.625, -2.853);
  P.add(m.trim, rb(0.54, 0.128, 0.02, 0.006), 0, 0.54, -2.83);
  P.add(m.plate, new THREE.PlaneGeometry(0.5, 0.11), 0, 0.54, -2.8415, 0, PI);
  P.add(m.trim, box(1.42, 0.17, 0.02), 0, 0.68, BED[1] + 0.03);

  yield;
  // --- on top: two rails along the roof; the hoop behind the cab, its stays, and prayer flags along it
  for (const sx of both) {
    P.add(m.trim, pipe([[sx * 0.6, 1.735, 0.16], [sx * 0.602, 1.79, 0.08], [sx * 0.605, 1.805, -0.1], [sx * 0.605, 1.805, -0.5], [sx * 0.602, 1.785, -0.68], [sx * 0.6, 1.725, -0.76]], 0.015, 34, false, 7));
  }
  const ZR = BED[0] - 0.17;
  P.add(m.trim, pipe([[0.8, RAIL + 0.01, ZR], [0.79, 1.4, ZR], [0.755, 1.6, ZR], [0.68, 1.715, ZR], [0.5, 1.75, ZR], [0, 1.755, ZR], [-0.5, 1.75, ZR], [-0.68, 1.715, ZR], [-0.755, 1.6, ZR], [-0.79, 1.4, ZR], [-0.8, RAIL + 0.01, ZR]], 0.034, 70, false, 9));
  P.add(m.trim, straight([-0.77, 1.44, ZR], [0.77, 1.44, ZR], 0.02, 8));
  for (const x of [-0.5, -0.25, 0, 0.25, 0.5]) P.add(m.trim, straight([x, 1.44, ZR], [x, 1.75, ZR], 0.01, 6));
  for (const sx of both) {
    P.add(m.trim, pipe([[sx * 0.745, 1.62, ZR], [sx * 0.765, 1.55, ZR - 0.25], [sx * 0.79, 1.32, ZR - 0.75], [sx * 0.8, RAIL + 0.01, ZR - 0.98]], 0.028, 26, false, 8));
    for (const z of [ZR, ZR - 0.98]) P.add(m.trim, rb(0.13, 0.02, 0.16, 0.006), sx * 0.795, RAIL + 0.026, z);
  }
  const load: Put = (g, color, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) => { P.add(m.load, own(g, color), x, y, z, rx, ry, rz); };
  const hang = (t: number): P3 => { const k = t * 3; return [lerp(-0.64, 0.64, t), 1.705 - 0.05 * Math.sin((k % 1) * PI), ZR - 0.05]; };
  load(pipe(span(0, 1, 18).map(hang), 0.004, 40, false, 4), 0xd8d0bc);
  for (let k = 0; k < 12; k++) {
    const [x, y, z] = hang((k + 0.5) / 12);
    // (a little blown back, each its own way)
    const blow = 0.03 + 0.04 * Math.abs(Math.sin(k * 2.7)), lift = 0.016 * Math.sin(k * 1.9);
    load(sheet((a, b) => [x + a * (0.047 - 0.007 * b * (1 + Math.sin(k * 3.1))) + lift * b, y - 0.005 * (1 - a * a) - b * (0.122 - blow * 0.35 * b), z - blow * b * b - 0.011 * b * Math.sin(a * 3 + k * 1.7 + b * 2)], span(-1, 1, 7), span(0, 1, 6), [x, y, 0]), FLAGS[k % 5]);
  }

  gear(load);
  inside(P, m, cab);
  P.build(group);
  castAsOne(group, THREE.DoubleSide);

  yield;
  // --- the tent and the kitchen, which go out to the camp
  const camp = new THREE.Group(), K = new Parts();
  campGear((g, color, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) => { K.add(m.load, own(g, color), x, y, z, rx, ry, rz); });
  K.build(camp);
  castAsOne(camp, THREE.DoubleSide);
  group.add(camp);

  yield;
  // --- the tailgate, about its hinge at the foot: a painted plate with a pressed panel in it, a handle; black inside
  const gate = new THREE.Group(), G = new Parts(), gw = IN_X - 0.008, gh = RAIL - 0.745, shut: Face = (x, y) => [x, y, -0.012 - 0.016 * Math.sqrt(clamp(Math.min(gw - Math.abs(x), y, gh - y) / 0.02, 0, 1)) + 0.009 * smoothstep(0.55 - Math.abs(x), 0, 0.03) * smoothstep(0.12 - Math.abs(y - 0.2), 0, 0.03)];
  G.add(m.paint, rb(gw * 2, gh, 0.036, 0.006), 0, gh / 2, 0.006);
  G.add(m.paint, sheet(shut, [-gw, -gw + 0.004, -gw + 0.02, -0.56, -0.55, -0.535, -0.52, -0.5, 0, 0.5, 0.52, 0.535, 0.55, 0.56, gw - 0.02, gw - 0.004, gw], [0, 0.004, 0.02, 0.07, 0.08, 0.095, 0.11, 0.13, 0.2, 0.28, 0.29, 0.305, 0.32, 0.33, gh - 0.02, gh - 0.004, gh], [0, 0.2, 1]));
  G.add(m.trim, rb(gw * 2 + 0.004, 0.026, 0.062, 0.01), 0, gh + 0.006, 0);
  G.add(m.trim, rb(gw * 2 - 0.05, gh - 0.05, 0.012, 0.005), 0, gh / 2, 0.026);
  for (const y of [0.1, 0.2, 0.3]) G.add(m.trim, rb(gw * 2 - 0.12, 0.03, 0.012, 0.005), 0, y, 0.034);
  G.add(m.gloss, rb(0.22, 0.055, 0.014, 0.006), 0, gh - 0.072, -0.03);
  G.add(m.trim, rb(0.19, 0.026, 0.02, 0.008), 0, gh - 0.062, -0.04);
  G.build(gate);
  gate.position.set(...HINGE);
  castAsOne(gate);
  group.add(gate);

  yield;
  // --- at the wheel
  const wheel = new THREE.Group(), S = new Parts();
  S.add(m.dash, new THREE.TorusGeometry(0.188, 0.0155, 10, 40));
  for (const a of [PI * 0.5, PI * 1.1, PI * 1.9]) S.add(m.dash, rb(0.04, 0.17, 0.018, 0.008), Math.cos(a - PI) * 0.1, Math.sin(a - PI) * 0.1, -0.008, 0, 0, a - PI / 2);
  S.add(m.dash, rb(0.13, 0.105, 0.04, 0.03, 3), 0, -0.004, -0.014);
  for (const sx of both) S.add(m.steel, rb(0.03, 0.026, 0.01, 0.004), sx * 0.1, 0.02, -0.02);
  S.build(wheel, false);
  wheel.position.set(...WHEEL);
  wheel.rotation.x = TILT;
  group.add(wheel);
  const orange = new THREE.MeshBasicMaterial({ color: 0xff5a28 });
  const needles = DIALS.map((d) => {
    const pin = new THREE.Group(), n = new THREE.Mesh(box(0.004, 0.044, 0.002).translate(0, 0.016, 0), orange);
    pin.add(n);
    pin.position.set(...d);
    pin.rotation.x = FACING;
    pin.translateZ(-0.005);
    // (it is seen from behind the wheel, so x runs the other way)
    pin.rotateY(PI);
    group.add(pin);
    return n;
  });
  return { gate, camp, wheel, needles };
}
/** the tailgate's hinge */
export const HINGE: P3 = [0, 0.745, -2.692];

type Put = (g: THREE.BufferGeometry, color: number, x?: number, y?: number, z?: number, rx?: number, ry?: number, rz?: number) => void;

// --- what lies in the back ------------------------------------------------------------------------------------
function gear(load: Put) {
  // a metal box with ribs and corners, and an olive one beside it, each with a lid and two catches
  for (const [x, color, dark] of [[0.262, TIN, 0x6f7376], [-0.262, OLIVE, 0x2c3120]]) {
    const y = FLOOR_B + 0.012, z = -1.45;
    load(rb(0.49, 0.32, 0.5, 0.018), color, x, y + 0.16, z);
    load(rb(0.505, 0.075, 0.515, 0.02), color, x, y + 0.352, z);
    load(box(0.498, 0.006, 0.508), dark, x, y + 0.317, z);
    for (const q of [-0.15, 0, 0.15]) load(rb(0.014, 0.26, 0.012, 0.004), color, x + q, y + 0.15, z - 0.253);
    for (const q of [-0.13, 0.13]) load(rb(0.045, 0.07, 0.014, 0.004), dark, x + q, y + 0.315, z - 0.262);
    load(rb(0.13, 0.018, 0.02, 0.006), dark, x, y + 0.2, z - 0.262);
  }
  // the sleeping mats, rolled, behind the tent's roll
  load(roll(0.085, 1.02), 0x35506e, 0, 1.24, -1.6);
  for (const x of [-0.3, 0.3]) load(cyl(0.088, 0.088, 0.03, 18), 0x22262b, x, 1.24, -1.6, 0, 0, PI / 2);
  // two blue cans of water, each with its handle and cap
  for (const x of [0.38, 0.16]) {
    load(rb(0.19, 0.38, 0.34, 0.035, 3), WATER, x, FLOOR_B + 0.2, -1.93);
    load(rb(0.194, 0.02, 0.3, 0.008), 0x1b4d80, x, FLOOR_B + 0.2, -1.93);
    load(pipe([[x, FLOOR_B + 0.38, -1.82], [x, FLOOR_B + 0.43, -1.85], [x, FLOOR_B + 0.43, -1.99], [x, FLOOR_B + 0.38, -2.02]], 0.014, 12, false, 6), WATER);
    load(cyl(0.03, 0.03, 0.035, 14), 0xe6e2d6, x, FLOOR_B + 0.4, -2.06);
  }
  // a small red gas bottle; two chairs, folded, upright against the side; a blanket roll and a big soft bag behind them
  load(new THREE.LatheGeometry([[0, 0], [0.12, 0], [0.132, 0.025], [0.135, 0.06], [0.135, 0.25], [0.12, 0.3], [0.07, 0.33], [0.03, 0.34], [0.03, 0.37], [0, 0.37]].map(([r, y]) => new THREE.Vector2(r, y)), 22), RED, -0.12, FLOOR_B + 0.012, -1.93);
  load(new THREE.TorusGeometry(0.075, 0.009, 6, 20), 0x7d1f16, -0.12, FLOOR_B + 0.4, -1.93, PI / 2);
  for (const a of [0, 2.1, 4.2]) load(cyl(0.007, 0.007, 0.08, 5), 0x7d1f16, -0.12 + 0.07 * Math.cos(a), FLOOR_B + 0.36, -1.93 + 0.07 * Math.sin(a));
  for (const x of [-0.34, -0.42]) {
    load(rb(0.022, 0.44, 0.46, 0.01), x < -0.4 ? 0x3f5a78 : 0x7a4a2a, x, FLOOR_B + 0.26, -1.95, 0, 0, 0.06);
    for (const z of [-0.22, 0.22]) load(cyl(0.011, 0.011, 0.56, 7), 0x8f949a, x, FLOOR_B + 0.29, -1.95 + z, 0, 0, 0.06);
  }
  load(loft([[-2.62, 0.3, 0.92, 0.1, 0.1, 0.12, 3], [-2.56, 0.3, 0.93, 0.27, 0.15, 0.155, 3.2], [-2.35, 0.3, 0.935, 0.31, 0.17, 0.165, 3.4], [-2.2, 0.3, 0.93, 0.28, 0.15, 0.155, 3.2], [-2.14, 0.3, 0.92, 0.1, 0.1, 0.12, 3]], 22, 4), 0x6e3626);
  for (const x of [0.17, 0.43]) load(rb(0.035, 0.345, 0.5, 0.05, 3), 0x2c2a27, x, 0.938, -2.37);
  load(pipe([[0.17, 1.09, -2.3], [0.2, 1.2, -2.34], [0.4, 1.2, -2.4], [0.43, 1.09, -2.44]], 0.013, 14, false, 6), 0x2c2a27);
  // two straps over the boxes, from side to side
  for (const z of [-1.228, -1.69]) {
    const over = 1.16;
    load(sheet((t, w) => { const x = lerp(-0.69, 0.69, t), k = Math.min(1, (0.69 - Math.abs(x)) / 0.19); return [x, lerp(1.13, over, k) + 0.004, z + w * 0.02]; }, [0, 0.1376, 0.14, 0.5, 0.86, 0.8624, 1], [-1, 1], [0, 0, z]), STRAP);
  }
}
/** a roll of cloth lying across: its ends show how it is wound */
function roll(r: number, long: number) {
  return new THREE.LatheGeometry([[0, -long / 2 + 0.01], [r * 0.3, -long / 2 + 0.012], [r * 0.34, -long / 2], [r * 0.62, -long / 2 + 0.002], [r * 0.66, -long / 2 + 0.012], [r * 0.7, -long / 2], [r * 0.95, -long / 2 + 0.006], [r, -long / 2 + 0.02], [r * 0.985, -long / 6], [r * 1.01, 0], [r * 0.985, long / 6], [r, long / 2 - 0.02], [r * 0.95, long / 2 - 0.006], [r * 0.7, long / 2], [r * 0.66, long / 2 - 0.012], [r * 0.62, long / 2 - 0.002], [r * 0.34, long / 2], [r * 0.3, long / 2 - 0.012], [0, long / 2 - 0.01]].map(([a, y]) => new THREE.Vector2(a, y)), 20).rotateZ(PI / 2);
}
/** the tent, rolled up in two straps, on top of the boxes; and the tin box with the kitchen by the tailgate */
function campGear(put: Put) {
  put(roll(0.115, 1.08), ORANGE, 0, 1.285, -1.4);
  for (const x of [-0.32, 0.32]) put(cyl(0.119, 0.119, 0.032, 22), 0x2a2622, x, 1.285, -1.4, 0, 0, PI / 2);
  const y = FLOOR_B + 0.012, x = -0.32, z = -2.42;
  put(rb(0.5, 0.26, 0.34, 0.012), 0x4a5236, x, y + 0.13, z);
  put(rb(0.515, 0.04, 0.355, 0.012), 0x5b6444, x, y + 0.265, z);
  for (const q of [-0.16, 0.16]) put(rb(0.035, 0.07, 0.012, 0.004), 0x9a9da0, x + q, y + 0.235, z - 0.176);
  put(rb(0.12, 0.014, 0.018, 0.005), 0x9a9da0, x, y + 0.16, z - 0.18);
  // (a kettle on it, black from the fire)
  put(new THREE.LatheGeometry([[0, 0], [0.075, 0], [0.085, 0.02], [0.08, 0.07], [0.05, 0.105], [0.02, 0.112], [0.012, 0.13], [0, 0.132]].map(([r, h]) => new THREE.Vector2(r, h)), 20), 0x2a2a2c, x + 0.08, y + 0.285, z);
  put(pipe([[x + 0.15, y + 0.33, z], [x + 0.2, y + 0.36, z], [x + 0.215, y + 0.4, z]], 0.011, 10, false, 6), 0x2a2a2c);
  put(pipe([[x + 0.015, y + 0.375, z], [x + 0.03, y + 0.45, z], [x + 0.13, y + 0.45, z], [x + 0.145, y + 0.375, z]], 0.006, 14, false, 5), 0x8a8d90);
}

// --- the cab ----------------------------------------------------------------------------------------------------
/** the steering wheel and how flat it lies; the two dials (revs, speed) and how far they lean back */
const WHEEL: P3 = [-0.4, 1.125, 0.58], TILT = 0.42, FACING = 0.3, DIALS: P3[] = [[-0.337, 1.176, 0.742], [-0.463, 1.176, 0.742]];

function inside(P: Parts, m: PickupMats, cab: Put) {
  const both = [-1, 1];
  // the dashboard, from the foot of the windscreen over its edge and down
  const dz = through([[1, 0.96], [2, 0.8], [3, 0.745], [4, 0.735], [5, 0.77], [6, 0.86]]), dy = through([[0, 1.15], [1, 1.168], [2, 1.165], [3, 1.138], [4, 1.07], [5, 0.84], [6, 0.64]]);
  const dash: Face = (x, t) => { const s = W0 - 0.04, back = wz(1.15) - bend(x / s) - 0.05; return [x, dy(t), t < 1 ? lerp(back, dz(1), t) : Math.min(dz(t), back)]; };
  P.add(m.dash, sheet(dash, [-0.855, -0.8, -0.68, ...span(-0.5, 0.5, 6), 0.68, 0.8, 0.855], span(0, 6, 18), [0, 0.8, 2]));
  // the hood over the dials, their faces and rims
  P.add(m.dash, loft([[0.752, -0.4, 1.174, 0.142, 0.078, 0.09, 3.4], [0.757, -0.4, 1.174, 0.148, 0.084, 0.09, 3.4], [0.78, -0.4, 1.17, 0.15, 0.086, 0.09, 3.4], [0.88, -0.4, 1.15, 0.15, 0.075, 0.1, 3.4], [1, -0.4, 1.12, 0.14, 0.05, 0.08, 3]], 24, 3));
  DIALS.forEach(([x, y, z], i) => {
    const g = new THREE.CircleGeometry(0.052, 28), uv = g.attributes.uv;
    for (let k = 0; k < uv.count; k++) uv.setX(k, (uv.getX(k) + i) / 2);
    P.add(m.face, g, x, y, z, FACING, PI, 0);
    P.add(m.chrome, new THREE.TorusGeometry(0.054, 0.004, 5, 28), x, y, z, FACING, PI, 0);
  });
  // the column with its stalks; vents; a dark screen in the middle with a silver frame, knobs under it; the glove box and a bar to hold on to
  P.add(m.dash, straight([-0.4, 1.12, 0.6], [-0.4, 1.02, 0.86], 0.04, 12));
  P.add(m.dash, straight([-0.4, 1.1, 0.63], [-0.57, 1.125, 0.6], 0.008, 6));
  P.add(m.dash, straight([-0.4, 1.1, 0.63], [-0.23, 1.125, 0.6], 0.008, 6));
  for (const x of [-0.74, 0.74]) P.add(m.alloy, new THREE.TorusGeometry(0.046, 0.006, 6, 22), x, 1.09, 0.735);
  for (const x of [-0.74, 0.74]) for (const y of [-0.02, 0, 0.02]) P.add(m.steel, box(0.075, 0.004, 0.012), x, 1.09 + y, 0.735);
  P.add(m.alloy, rb(0.285, 0.17, 0.02, 0.014), 0, 1.075, 0.737, 0.08);
  P.add(m.steel, rb(0.265, 0.15, 0.02, 0.01), 0, 1.075, 0.731, 0.08);
  for (const x of [-0.085, 0, 0.085]) P.add(m.alloy, cyl(0.022, 0.024, 0.03, 18), x, 0.945, 0.735, PI / 2);
  P.add(m.trim, rb(0.4, 0.008, 0.012, 0.004), 0.47, 1.0, 0.738);
  P.add(m.alloy, rb(0.1, 0.012, 0.012, 0.004), 0.47, 0.965, 0.742);
  P.add(m.dash, pipe([[0.3, 1.1, 0.745], [0.32, 1.105, 0.71], [0.62, 1.105, 0.71], [0.64, 1.1, 0.745]], 0.012, 20, false, 7));
  // between the seats: the gear lever and the short one for the four wheels, an arm rest, two steel cups
  P.add(m.dash, rb(0.24, 0.2, 0.9, 0.04, 3), 0, 0.7, 0.36);
  P.add(m.dash, rb(0.22, 0.12, 0.36, 0.05, 3), 0, 0.84, 0.0);
  for (const [x, z, h] of [[-0.035, 0.5, 0.17], [0.05, 0.42, 0.1]]) {
    P.add(m.dash, new THREE.ConeGeometry(0.045, 0.06, 14), x, 0.82, z);
    P.add(m.alloy, straight([x, 0.82, z], [x, 0.82 + h, z - 0.02], 0.007, 6));
    P.add(m.dash, new THREE.SphereGeometry(0.024, 12, 8), x, 0.83 + h, z - 0.021);
  }
  for (const x of [-0.045, 0.045]) P.add(m.alloy, cyl(0.034, 0.028, 0.07, 16), x, 0.82, 0.27);
  // the walls below the windows, arm rests, pockets; the pillars; the seats: cushion, back, head rest, and the bench behind
  for (const sx of both) {
    cab(pipe(span(H0 - 0.02, H1, 6).map((y): P3 => [sx * (body(pillar(y), y)[0] - 0.05), y, pillar(y) - 0.03]), 0.024, 16, false, 7), GREY);
    for (const [s0, s1] of [[ZT, BP], [BP, S0]]) {
      const g = tint(inward(sheet(lining, span(s0 + 0.004, s1 - 0.004, 8), [0, 0.4, 0.7, 1], IN)).toNonIndexed(), GREY);
      P.add(m.cab, sx > 0 ? g : mirrored(g));
    }
    // (what closes it where two walls meet: behind the seam between the doors, and round the corner to the back)
    cab(sheet((s, v) => { const p = lining(s, v); return [sx * (p[0] + 0.004), p[1], p[2]]; }, [BP - 0.02, BP + 0.02], [0, 0.4, 0.7, 1], IN), 0x161514);
    cab(sheet((k, v) => { const y = lerp(FLOOR, H1, v), z = zt(y), x = body(z, y)[0]; return [sx * lerp(x - WALL - 0.004, x - 0.135, k * k), y, lerp(z + 0.035, z - RT + WALL + 0.006, 1 - (1 - k) ** 2)]; }, span(0, 1, 6), span(0, 1, 8), IN), GREY);
    for (const z of [0.38, -0.45]) {
      cab(rb(0.075, 0.05, 0.46, 0.02), 0x3a3835, sx * 0.825, 0.99, z);
      cab(rb(0.012, 0.16, 0.42, 0.005), SEAM, sx * 0.85, 1.085, z);
      P.add(m.alloy, rb(0.012, 0.022, 0.09, 0.005), sx * 0.838, 1.1, z + 0.1);
    }
    cab(rb(0.32, 0.018, 0.14, 0.008), CEIL, sx * 0.38, 1.675, 0.36, 0.42);
    cab(rb(0.46, 0.2, 0.46, 0.03), MAT, sx * 0.4, 0.66, 0.04);
    cab(rb(0.5, 0.15, 0.5, 0.06, 3), SEAT, sx * 0.4, 0.81, 0.06, -0.08);
    cab(rb(0.48, 0.6, 0.13, 0.055, 3), SEAT, sx * 0.4, 1.13, -0.24, -0.16);
    cab(rb(0.25, 0.16, 0.09, 0.04, 3), SEAT, sx * 0.4, 1.5, -0.3, -0.12);
    for (const q of [-0.13, 0.13]) { cab(rb(0.012, 0.5, 0.134, 0.004), SEAM, sx * 0.4 + q, 1.13, -0.239, -0.16); cab(rb(0.012, 0.154, 0.46, 0.004), SEAM, sx * 0.4 + q, 0.811, 0.06, -0.08); }
    cab(rb(0.23, 0.13, 0.08, 0.035, 3), SEAT, sx * 0.4, 1.4, -0.8, -0.12);
  }
  cab(rb(1.36, 0.17, 0.44, 0.06, 3), SEAT, 0, 0.79, -0.56, -0.06);
  cab(rb(1.36, 0.52, 0.12, 0.05, 3), SEAT, 0, 1.08, -0.79, -0.12);
  cab(box(1.71, 0.02, 1.9), MAT, 0, FLOOR, 0.02); // (into the walls)
  cab(box(0.84, 0.02, 0.6), MAT, 0, FLOOR, 1.1);
  cab(box(1.66, 0.62, 0.02), MAT, 0, 0.86, 1.03);
  cab(box(1.66, 0.62, 0.02), MAT, 0, 0.86, ZT - 0.02);
  // the ceiling (down over the top of the windows' frames), a lamp in it
  const above = () => inward(sheet((k, e) => { const p = roof(k, e); return [p[0], p[1] - 0.03 - 0.018 * smoothstep(e, 0, 0.2), p[2]]; }, [...span(0, 1, 12), ...span(1, 2, 6).slice(1), ...span(2, 3, 4).slice(1), 3.5, 4], [0, 0.05, 0.1, 0.2, 0.6, 1], IN));
  cab(above(), CEIL);
  cab(mirrored(above()), CEIL);
  P.add(m.lens, rb(0.12, 0.012, 0.08, 0.005), 0, 1.722, 0.2);
  // the mirror, with a white scarf over it: a khatag, given for a good journey
  P.add(m.trim, rb(0.2, 0.056, 0.026, 0.018), 0, 1.622, 0.535, 0, PI);
  P.add(m.chrome, rb(0.184, 0.042, 0.006, 0.002), 0, 1.622, 0.521);
  P.add(m.trim, straight([0, 1.63, 0.54], [0, 1.69, 0.5], 0.008, 6));
  for (const [x, long, k] of [[0.075, 0.14, 0], [0.045, 0.105, 1.4]]) {
    cab(sheet((a, b) => [x + 0.017 * a * (1 - 0.25 * b), 1.654 - b * long, 0.534 + 0.02 * Math.sin(Math.min(1, b * 5) * 1.57) * (k ? -1 : 1) + 0.007 * Math.sin(a * 2.4 + b * 5 + k)], [-1, -0.4, 0.4, 1], [0, 0.1, 0.2, 0.5, 0.8, 1], [x, 1.5, 0]), 0xf1eee4);
  }
}

// --- a wheel ------------------------------------------------------------------------------------------------------------
/** a tyre for loose ground on a cast wheel of six double spokes; side: which way is out */
export function buildWheel(parent: THREE.Object3D, side: number, m: PickupMats) {
  const Q = new Parts();
  tyre(Q, m.tyre, SHAPE);
  castWheel(Q, { rim: m.rim, dark: m.hub, steel: m.disc, nut: m.nut, bright: m.bright }, SHAPE.rim, SHAPE.half, side);
  Q.build(parent);
  castAsOne(parent);
}

/** the back axle: a beam between two wheels with the gears in the middle; it goes up and down with them */
export function buildAxle(half: number, m: PickupMats) {
  const Q = new Parts(), g = new THREE.Group();
  Q.add(m.steel, cyl(0.042, 0.042, half * 2, 10), 0, 0, 0, 0, 0, PI / 2);
  Q.add(m.steel, new THREE.SphereGeometry(0.13, 14, 10), 0, 0, 0);
  Q.add(m.steel, cyl(0.05, 0.1, 0.18, 12), 0, 0, 0.14, PI / 2);
  Q.build(g);
  castAsOne(g);
  return g;
}

/** one front wheel's arm and drive shaft, from the frame (0) out to the wheel: it swings up and down with it */
export const ARM = { x: 0.3, y: 0.38, long: 0.4 };
export function buildArm(m: PickupMats) {
  const Q = new Parts(), g = new THREE.Group(), { long } = ARM;
  for (const z of [-0.2, 0.2]) Q.add(m.steel, straight([0, 0, z], [long, 0, 0], 0.024, 7));
  Q.add(m.steel, straight([0, 0.09, 0], [long, 0.09, 0], 0.02, 8));
  Q.build(g);
  castAsOne(g);
  return g;
}
