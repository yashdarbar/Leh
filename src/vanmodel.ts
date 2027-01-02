// What the camper van looks like: a tall van on small wheels with a short sloping nose, painted below the waist and cream
// above it, a sliding door on each side, curtains in the windows. On its roof lies a lid that lifts at the front, with cloth
// walls under it; along each side hangs a rolled-up awning.
//
// The sheet metal is a few formulas, as on the jeep (jeepbody.ts): `body` is the outline of the van seen from above at any
// height, all the way round from the middle of the nose to the middle of the tail. Everything else is laid on it.
//
// It has an inside: the cab for the driver's view, and behind a curtain a small home, seen through the windows and the open
// door. The walls are two skins, one facing out and one facing in, so nothing is swapped when you sit at the wheel.
//
// Body frame as in vehicle.ts: +x left, +y up, +z forward. Only the +x half is worked out; `two` adds its mirror image.
import * as THREE from 'three';
import { ROUND, around, line, pad, pipe, raised, sheet, span, straight, through, type Face, type P2, type P3 } from './jeepbody';
import { along, dome, facetBowl, frame, planar, ring, rows, seam, steelWheel, tyre } from './realparts';
import { Parts, V, box, castAsOne, cyl, rb as rounded } from './parts';
import { inward, loft, mirrored, solid, tint } from './shapes';
import type { Steps } from './breath';

export type VanMats = Record<'paint' | 'top' | 'trim' | 'rubber' | 'steel' | 'alloy' | 'gun' | 'gloss' | 'gap' | 'net' | 'mirror' | 'chrome' | 'glass' | 'screen' | 'lens' | 'lamp' | 'tail' | 'rev' | 'amber' | 'plate' | 'tyre' | 'rim' | 'hub' | 'disc' | 'dash' | 'face' | 'bulb' | 'solar' | 'home' | 'cloth' | 'awning', THREE.Material>;

const { clamp, lerp, smoothstep } = THREE.MathUtils;
const PI = Math.PI;
const rb = (w: number, h: number, d: number, r: number, seg = Math.min(w, h, d) < 0.05 ? 1 : 2) => rounded(w, h, d, r, seg);

// --- a lamp without a light -----------------------------------------------------------------------------------
/** a lamp: its colour times its strength, and where it hangs (in the frame of the mesh it lights) */
export interface Lamp { glow: { value: THREE.Color }; at: { value: THREE.Vector3 } }

/** Cloth and wood that a lamp close by lights up, cloth from either side. It is worked out here, in the material, for this
 *  lamp alone: one more light in the scene would cost every surface in the game something, all day long. */
export function lamplit(lamp: Lamp) {
  const m = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });
  m.userData.lamp = lamp;
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uLamp = lamp.glow; sh.uniforms.uLampAt = lamp.at;
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vLampP;\nvarying vec3 vLampN;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvLampP = position;\nvLampN = objectNormal;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform vec3 uLamp;\nuniform vec3 uLampAt;\nvarying vec3 vLampP;\nvarying vec3 vLampN;')
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
{
  vec3 l = uLampAt - vLampP;
  float d2 = dot(l, l);
  totalEmissiveRadiance += diffuseColor.rgb * uLamp * (0.3 + abs(dot(normalize(vLampN), l)) / sqrt(d2 + 1e-4)) / (0.5 + d2);
}`);
  };
  m.customProgramCacheKey = () => 'lamplit';
  return m;
}

// --- the shape ------------------------------------------------------------------------------------------------
/** the axles, the tyre; the wheel arches: their radius and middle; the body's foot */
export const AXLES = [1.67, -1.68], TYRE = 0.37;
const AR = 0.475, AY = 0.37, BOT = 0.47, DZ = Math.sqrt(AR * AR - (BOT - AY) ** 2), A0 = Math.atan2(BOT - AY, DZ);
const NOSE = 2.56, TAIL = -2.98;
/** its corners, front and back: how round; and where the straight side ends */
const RN = 0.26, RT = 0.1, ZC = NOSE - RN, ZT = TAIL + RT;
/** the waist, where the windows (and the cream paint) begin, and where the roof does */
const H0 = 1.3, H1 = 2.3;
/** the sliding door, from its back edge to its front edge */
const DOOR: P2 = [-0.56, 0.62];
/** a point inside, that the walls face away from */
const IN: P3 = [0, 1.4, -0.3];
/** the floor inside */
const FLOOR = 0.62;

/** half the van's width at its widest: full along the side, narrower to the nose */
const belt = (z: number) => 0.945 - 0.13 * clamp((z - 1.3) / 1.26, 0, 1) ** 2 - 0.015 * clamp(-z - 2, 0, 1) ** 2;
/** the sides lean in above and are tucked in below; the nose leans back above the lamps */
const inset = (y: number) => (y < 0.95 ? 0.035 * ((0.95 - y) / 0.5) ** 2 : 0.075 * (Math.max(0, y - 1.1) / 1.2) ** 2);
/** a channel pressed into the side along the waist (it runs out over the front wheel and at the corner behind) */
const PRESS: P2 = [1.17, 1.232];
const press = (s: number, y: number) => 0.007 * (smoothstep(y, PRESS[0], PRESS[0] + 0.012) - smoothstep(y, PRESS[1] - 0.012, PRESS[1])) * smoothstep(-s, -1.8, -1.45) * smoothstep(s, ZT + 0.02, ZT + 0.2);
const lean = (y: number) => 0.09 * (Math.max(0, y - 0.8) / 0.35) ** 2;
const XN = belt(NOSE) - RN, XT = belt(ZT) - RT;
/** round the van at a height. s: along the side it is z; past ZC round the corner (+1) and to the middle of the nose (+2);
 *  before ZT the same way to the middle of the tail */
const body: Face = (s, y) => {
  const i = inset(y);
  if (s > ZC) {
    const a = (Math.min(s - ZC, 1) * PI) / 2, t = Math.max(0, s - ZC - 1), z = ZC + RN * Math.sin(a) - lean(y) * Math.sin(a);
    return t > 0 ? [XN * (1 - t), y, z + 0.045 * (1 - (1 - t) ** 2) ** 2] : [belt(ZC + RN * Math.sin(a)) - RN * (1 - Math.cos(a)) - i * Math.cos(a), y, z];
  }
  if (s < ZT) {
    const a = (Math.min(ZT - s, 1) * PI) / 2, t = Math.max(0, ZT - s - 1), z = ZT - RT * Math.sin(a) + 0.05 * Math.sin(a) * Math.max(0, y - H0);
    return [t > 0 ? (XT - i) * (1 - t) : belt(ZT) - i - RT * (1 - Math.cos(a)), y, z];
  }
  return [belt(s) - i - press(s, y), y, s];
};
/** the body's lower edge: the sill, or the arch over a wheel */
const foot = (s: number) => AXLES.reduce((y, a) => (Math.abs(s - a) < DZ ? AY + Math.sqrt(AR * AR - (s - a) ** 2) : y), BOT);

/** the windscreen: how far forward it is at a height, and how far back it bends to the pillars */
const wz = (y: number) => 2.02 - 0.736 * (y - H0), BOW = 0.2, SQ = 2.6;
const bend = (x: number) => BOW * (1 - Math.max(0, 1 - Math.abs(x) ** SQ) ** (1 / SQ));
/** where the side's front edge meets it */
const pillar = (y: number) => wz(y) - BOW;
/** u from one pillar (0) to the other (1), v from its foot to the roof */
const screen: Face = (u, v) => {
  const y = lerp(H0, H1, v), k = 2 * u - 1, x = Math.sign(k) * (1 - (1 - Math.abs(k)) ** SQ);
  return [x * body(pillar(y), y)[0], y, wz(y) - bend(x)];
};

/** the bonnet's height, along the middle and out to the sides; the shoulder below its round edge */
const mid = through([[1.7, 1.405], [1.82, 1.405], [2, 1.375], [2.2, 1.315], [2.42, 1.225], [2.62, 1.105]]);
const lid = (x: number, z: number) => mid(clamp(z, 1.7, 2.62)) - 0.035 * (x / 0.85) ** 2;
const EDGE = 0.07, S0 = pillar(H0);
/** (round the nose, which already leans back there, the edge starts a little way into its bend) */
const bent = (s: number) => 0.045 * clamp(s - ZC, 0, 1) ** 2;
const drop = (q: number) => EDGE * (1 - Math.sqrt(1 - (1 - Math.min(q, 1)) ** 2));
const rim = (s: number) => { if (s <= S0) return H0; const [x, , z] = body(s, 1.15); return Math.min(H0, lid(x, z) - drop(bent(s))); };
/** the bonnet: s along its edge as in `body`, t from there (0) in to the foot of the windscreen (1) */
const bonnet: Face = (s, t) => {
  const p = body(s, rim(s)), f = s < ZC ? (0.25 * (s - S0)) / (ZC - S0) : s < ZC + 1 ? 0.25 + 0.25 * (s - ZC) : 0.5 + 0.5 * (s - ZC - 1);
  const w = body(S0, H0)[0], qx = w * (1 - f), qz = wz(1.34) - bend(qx / w), x = lerp(p[0], qx, t), z = lerp(p[2], qz, t), d = Math.hypot(p[0] - qx, p[2] - qz) * t;
  return [x, lid(x, z) - drop(bent(s) + d / 0.09), z];
};
/** the lower body: s as in `body`, v from its foot (0) to a level line over the arches (0.5) and on to its top edge (1) */
const LEVEL = 0.93;
const skirt: Face = (s, v) => body(s, v < 0.5 ? lerp(foot(s), LEVEL, 2 * v) : lerp(LEVEL, rim(s), 2 * v - 1));

/** the roof: k from the middle of the windscreen's top (0) to the pillar (1), along the side (2), round the corner (3) to the
 *  middle of the tail (4); e from that edge (0) in to the middle (1) */
const eaves = (k: number): P3 => (k < 1 ? screen(0.5 + 0.5 * k, 1) : k < 2 ? body(lerp(pillar(H1), ZT, k - 1), H1) : body(ZT - (k - 2), H1));
const roof: Face = (k, e) => {
  const [x, , z] = eaves(k), c = clamp(z, -2.3, 0.4), d = e * Math.hypot(x, z - c);
  return [x * (1 - e), H1 + 0.15 * Math.sqrt(1 - (1 - Math.min(d / 0.2, 1)) ** 2) + 0.07 * smoothstep(d, 0, 0.85), lerp(z, c, e)];
};

/** a panel of the side above the waist, between two edges: 0..1 back from the front one, 0..1 up */
const panel = (z0: (y: number) => number, z1: (y: number) => number): Face => (a, b) => { const y = lerp(H0, H1, b); return body(lerp(z0(y), z1(y), a), y); };
const cabPanel = panel(pillar, () => DOOR[1]), doorPanel = panel(() => DOOR[1], () => DOOR[0]), midPanel = panel(() => DOOR[0], () => -1.72), backPanel = panel(() => -1.72, () => ZT);
const tailPanel: Face = (a, b) => body(ZT - 1 - a, lerp(H0, H1, b));
/** the nose as (across, up), and on round its corners */
const nose: Face = (x, y) => {
  const w = Math.abs(x);
  if (w <= XN) return [x, y, body(ZC + 2 - w / XN, y)[2]];
  let a = 0, b = 1;
  for (let i = 0; i < 22; i++) { const t = (a + b) / 2; if (body(ZC + t, y)[0] > w) a = t; else b = t; }
  return [x, y, body(ZC + a, y)[2]];
};
/** the black panel across the nose, with the lamps and the grille in it: its middle, half its size; where round the corner it ends;
 *  the lamps in it */
const PANEL = { c: [0, 0.9] as P2, h: [body(ZC + 0.56, 0.9)[0], 0.122] as P2, s: ZC + 0.56 };
const LX = 0.545, LR = 0.104;

/** how far the inner skin is from the outer one */
const WALL = 0.05;
/** the wall inside, below the windows (it stops above a wheel arch): s along the van, v up */
const lining: Face = (s, v) => { const [x, y, z] = body(s, lerp(Math.max(FLOOR, foot(s) + 0.02), H0, v)); return [x - WALL, y, z]; };

// --- colours of the home ----------------------------------------------------------------------------------------
const CURTAIN = 0xb39a6c, CREAM = 0xd8ccb0, WOOD = 0xa67a48, DARKWOOD = 0x6e4c2c, OCHRE = 0xdca552, RED = 0x8e2f22, GREY = 0x6d675e, SEAT = 0x4a3b30, MAT = 0x35312c;

/** what moves, besides the wheels */
export interface VanParts {
  /** the lid on the roof turns about its back edge; the cloth under it is drawn full up, and squeezed flat below that */
  lid: THREE.Group; cloth: THREE.Mesh;
  /** the sliding doors, left and right */
  doors: THREE.Group[];
  /** the awning, rolled out to the left (turned round for the right): its cloth, and two legs with a cord each */
  awning: THREE.Group; legs: THREE.Mesh[]; cords: THREE.Mesh[];
  /** the steering wheel, the two needles, and the prayer wheel on the dashboard */
  wheel: THREE.Group; needles: THREE.Object3D[]; prayer: THREE.Object3D;
}
/** the lid's hinge, how far it opens (rad) */
export const HINGE = V(0, 2.51, -2.3), OPEN = 0.33;
const LONG = 2.94;
/** the awning: where it is rolled up; how far it reaches, how much it falls; from where to where along the van */
export const AWNING = { x: 0.95, y: 2.35, reach: 2.25, fall: 0.3, z: [-2.1, 0.62] as P2 };

export function* buildVan(group: THREE.Group, m: VanMats): Steps<VanParts> {
  const P = new Parts(), both = [-1, 1];
  const two = (mat: THREE.Material, g: THREE.BufferGeometry, Q = P) => { Q.add(mat, g); Q.add(mat, mirrored(g)); };
  /** something of the home's, in its colour */
  const own = (g: THREE.BufferGeometry, color: number) => tint(g.index ? g.toNonIndexed() : g, color);
  const home = (g: THREE.BufferGeometry, color: number, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) => P.add(m.home, own(g, color), x, y, z, rx, ry, rz);
  const arch = (za: number) => span(A0, PI - A0, 24).map((a) => za - AR * Math.cos(a));
  /** a gap between two panels of this paint, on both sides of the van (1), or on the left (2) or as it is (0) */
  const slot = (f: Face, path: P2[], w: number, paint = m.paint, sides = 1, off = 0.0022) => { const [s, l] = seam(f, path, w, IN, off); if (sides === 1) { two(m.gap, s); two(paint, l); } else { P.add(m.gap, s); P.add(paint, l); } };
  const fine = (path: P2[], step = 0.03) => path.flatMap((p, i): P2[] => { const q = path[i + 1]; return q ? span(0, 1, Math.max(1, Math.ceil(Math.hypot(q[0] - p[0], q[1] - p[1]) / step))).slice(0, -1).map((t): P2 => [lerp(p[0], q[0], t), lerp(p[1], q[1], t)]) : [p]; });
  /** a moulding that runs along the body: its section as [out, up] from a line at this height, from s0 to s1 (it closes at the ends asked for) */
  const rail = (y: number, sec: P2[], ends: number[] = []): Face => (t, s) => {
    const [d, h] = along(sec, t), a = body(s - 0.004, y + h), b = body(s + 0.004, y + h), p = body(s, y + h), l = Math.hypot(b[0] - a[0], b[2] - a[2]) || 1;
    const e = ends.reduce((q, s0) => q * Math.sqrt(1 - (1 - clamp(Math.abs(s - s0) / 0.05, 0, 1)) ** 2), 1), o = d > 0 ? d * e : d;
    return [p[0] + ((b[2] - a[2]) / l) * o, y + h, p[2] - ((b[0] - a[0]) / l) * o];
  };
  const moulding = (mat: THREE.Material, y: number, sec: P2[], ss: number[], ends: number[] = []) => two(mat, sheet(rail(y, sec, ends), rows(sec.length - 1), ss, IN));

  yield;
  // --- the lower body: before and behind the doorway; the bonnet; the roof; the corners behind
  // (rows close together where the channel is pressed in)
  const UP = [0, 0.03, 0.09, 0.18, 0.28, 0.39, 0.5, 0.6, 0.7, 0.78, 0.815, 0.826, 0.836, 0.846, 0.87, 0.892, 0.902, 0.912, 0.925, 0.96, 1];
  const turn = (a: number, b: number, n = 6) => span(a, b, n).slice(1);
  two(m.paint, sheet(skirt, [...span(DOOR[1], 1.15, 3), ...arch(AXLES[0]), S0 + 0.36, 2.22, ZC, ...span(ZC, PANEL.s, 5).slice(1)], UP, IN));
  // (the nose, open where the panel with the lamps is)
  {
    const [lo, hi] = [PANEL.c[1] - PANEL.h[1], PANEL.c[1] + PANEL.h[1]], ss = [...span(PANEL.s, ZC + 1, 5), ...turn(ZC + 1, ZC + 2, 6)];
    two(m.paint, sheet(body, ss, [BOT, 0.55, 0.65, 0.72, lo], IN));
    two(m.paint, sheet((s, t) => body(s, lerp(hi, rim(s), t)), ss, [0, 0.3, 0.6, 1], IN));
  }
  two(m.paint, sheet(skirt, [...span(ZT - 2, ZT - 1, 4), ...turn(ZT - 1, ZT), ...span(ZT + 0.02, ZT + 0.2, 6), -2.5, -2.3, ...arch(AXLES[1]), -1, DOOR[0]], UP, IN));
  two(m.paint, sheet(bonnet, [S0, 1.9, 2, 2.1, 2.2, ZC, ...turn(ZC, ZC + 1), ...turn(ZC + 1, ZC + 2, 6)], [...[0, 0.02, 0.05, 0.1, 0.16, 0.24], 0.4, 0.6, 0.8, 1], IN));
  two(m.top, sheet(roof, [...span(0, 1, 10), ...span(1, 2, 8).slice(1), ...span(2, 3, 5).slice(1), 3.5, 4], [0, 0.005, 0.02, 0.05, 0.1, 0.16, 0.23, 0.35, 0.55, 0.8, 1], IN));
  two(m.top, sheet(body, span(ZT - 1, ZT, 5), [H0, 1.6, 2, H1], IN));
  for (const za of AXLES) {
    const lip = (a: number): P2 => [za - AR * Math.cos(a), AY + AR * Math.sin(a)], as = span(A0, PI - A0, 20), D = 0.47;
    two(m.trim, sheet((a, t) => { const [z, y] = lip(a); return [lerp(body(z, y)[0], D, t), y, z]; }, as, [0, 1], [0.7, 5, za]));
    two(m.trim, sheet((a, t) => { const [z, y] = lip(a); return [D, lerp(y, BOT, t), z]; }, as, [0, 1], [0, 0.8, za]));
    // (the same from inside)
    two(m.home, own(sheet((a, t) => { const z = za - (AR + 0.015) * Math.cos(a), y = AY + (AR + 0.015) * Math.sin(a); return t < 1 ? [lerp(body(z, y)[0] - WALL, D - 0.015, t), y, z] : [D - 0.015, lerp(y, BOT, t - 1), z]; }, as, [0, 1, 2], [0.7, -5, za]), 0x3b3732));
    // a black moulding round the arch, and a rubber flap behind the wheel
    const sec: P2[] = [[-0.004, -0.03], [-0.006, 0.02], [-0.001, 0.03], [0.036, 0.024], [0.046, 0.008], [0.048, -0.004]];
    two(m.trim, sheet((a, t) => { const [r, d] = along(sec, t), z = za - (AR + r) * Math.cos(a), y = AY + (AR + r) * Math.sin(a); return [body(z, y)[0] + d, y, z]; }, span(A0 - 0.02, PI - A0 + 0.02, 30), rows(5), [0.6, 0.45, za]));
    for (const sx of both) { P.add(m.rubber, rb(0.24, 0.3, 0.012, 0.005), sx * 0.8, 0.355, za - 0.53, 0.06); P.add(m.steel, rb(0.24, 0.022, 0.018, 0.004), sx * 0.8, 0.49, za - 0.522, 0.06); }
  }
  // underneath
  for (const [a, b] of [[TAIL + 0.08, AXLES[1] - DZ], [AXLES[1] + DZ, AXLES[0] - DZ], [AXLES[0] + DZ, NOSE - 0.12]]) P.add(m.trim, box(1.72, 0.02, b - a), 0, BOT + 0.02, (a + b) / 2);
  P.add(m.trim, box(1, 0.02, 5.3), 0, BOT + 0.02, -0.2);
  for (const sx of both) P.add(m.steel, box(0.09, 0.14, 5), sx * 0.42, 0.42, -0.2);
  P.add(m.trim, rb(0.6, 0.22, 0.95, 0.05), 0.42, 0.37, -0.35);
  P.add(m.steel, cyl(0.035, 0.035, 2.6, 10), 0, 0.37, 0, PI / 2);
  P.add(m.steel, pipe([[-0.62, 0.36, 0.6], [-0.62, 0.34, -0.8], [-0.6, 0.5, -1.65], [-0.6, 0.36, -2.4], [-0.6, 0.35, -3.03]], 0.032, 24));
  // the leaf springs the axles hang on
  for (const za of AXLES) two(m.steel, pipe([[0.6, 0.44, za + 0.6], [0.6, 0.33, za + 0.25], [0.6, 0.31, za], [0.6, 0.33, za - 0.25], [0.6, 0.44, za - 0.6]], 0.026, 14, false, 5));

  yield;
  // --- lines and strips: a moulding where the two colours meet, a cream line in the channel under it, a rubber strip low on the
  // side that takes the knocks, the gutter along the roof, the sills
  const WAIST: P2[] = [[-0.004, -0.012], [0.007, -0.011], [0.01, -0.004], [0.01, 0.004], [0.006, 0.011], [-0.004, 0.013]];
  const KNOCK: P2[] = [[-0.004, -0.03], [0.008, -0.028], [0.014, -0.016], [0.014, 0.016], [0.008, 0.028], [-0.004, 0.03]];
  const SILL: P2[] = [[-0.03, -0.035], [0.006, -0.034], [0.012, -0.02], [0.012, 0.012], [0.004, 0.026], [-0.004, 0.028]];
  const lineY = (PRESS[0] + PRESS[1]) / 2, knockY = 0.7;
  const along2 = (Q: Parts, s0: number, s1: number, only = 0, ends: number[] = []) => {
    const put = (mat: THREE.Material, g: THREE.BufferGeometry) => { if (only) Q.add(mat, only > 0 ? g : mirrored(g)); else two(mat, g, Q); }, ss = [s0, s0 + 0.004, s0 + 0.012, s0 + 0.03, ...span(s0 + 0.05, s1 - 0.05, 8), s1 - 0.03, s1 - 0.012, s1 - 0.004, s1];
    put(m.trim, sheet(rail(H0, WAIST), rows(5), span(s0, s1, 10), IN));
    put(m.top, line(body, span(s0, s1, 12).map((s): P2 => [s, lineY]), 0.024, 0.001, IN));
    put(m.rubber, sheet(rail(knockY, KNOCK, ends.concat(s0, s1)), rows(5), ss, IN));
    put(m.trim, sheet(rail(BOT, SILL), rows(5), span(s0, s1, 8), IN));
  };
  along2(P, DOOR[1] + 0.006, AXLES[0] - DZ - 0.03);
  along2(P, AXLES[1] + DZ + 0.03, DOOR[0] - 0.006);
  moulding(m.trim, H0, WAIST, span(AXLES[0] - DZ - 0.03, S0, 8));
  two(m.top, line(body, span(AXLES[0] - DZ - 0.03, 2.34, 24).map((s): P2 => [s, rim(s) - (H0 - lineY)]), 0.024, 0.0018, IN));
  // (behind, they go round the corner to the middle of the tail)
  const tail = [ZT - 2, ZT - 1.4, ...span(ZT - 1, ZT, 8), ...span(ZT + 0.1, AXLES[1] + DZ + 0.03, 10)];
  moulding(m.trim, H0, WAIST, tail);
  two(m.top, line(body, [ZT - 2, ZT - 1.5, ...span(ZT - 1, ZT, 9), ...span(ZT + 0.02, ZT + 0.2, 6), ...span(ZT + 0.25, AXLES[1] + DZ + 0.03, 14)].map((s): P2 => [s, lineY]), 0.024, 0.0014, IN));
  moulding(m.rubber, knockY, KNOCK, [ZT + 0.02, ZT + 0.024, ZT + 0.032, ZT + 0.05, ZT + 0.07, ...span(ZT + 0.2, AXLES[1] - DZ - 0.13, 5), AXLES[1] - DZ - 0.1, AXLES[1] - DZ - 0.082, AXLES[1] - DZ - 0.074, AXLES[1] - DZ - 0.07], [ZT + 0.02, AXLES[1] - DZ - 0.07]);
  // the gutter: a small sheet-metal channel under the edge of the roof
  {
    const G: P2[] = [[-0.002, -0.014], [0.012, -0.01], [0.017, -0.002], [0.017, 0.007], [0.013, 0.007], [0.012, 0.0], [-0.004, -0.001]], ks = [...span(0, 1, 10), ...turn(1, 2, 14), ...turn(2, 3, 8), 3.5, 4];
    two(m.top, sheet((t, k) => {
      const [d, h] = along(G, t), p = eaves(k), a = eaves(Math.max(0, k - 0.004)), b = eaves(Math.min(4, k + 0.004)), l = Math.hypot(b[0] - a[0], b[2] - a[2]) || 1;
      return [p[0] - ((b[2] - a[2]) / l) * d, p[1] + h + 0.004, p[2] + ((b[0] - a[0]) / l) * d];
    }, rows(6), ks, IN));
  }

  yield;
  // --- the windows. A panel with a hole in it, the inner skin with the same hole, a rubber seal round it, the glass, and curtains
  const loop = (n: number) => [0, 1, 2, 3].flatMap((i) => span(0, 1, n).slice(0, n).map((t) => i + 0.5 - 0.5 * Math.cos(t * PI))).concat(4);
  const window = (f: Face, c: P2, h: P2, o: { Q?: Parts; side?: number; n?: number; curtain?: boolean; lining?: number; sq?: number; slide?: boolean }) => {
    const { Q = P, side = 0, n = 8, curtain = true, lining = CREAM, sq = 8, slide = curtain } = o, ks = loop(n), inner = raised(f, -WALL, IN);
    const put = (mat: THREE.Material, g: THREE.BufferGeometry) => { if (side) Q.add(mat, side > 0 ? g : mirrored(g)); else two(mat, g, Q); };
    const edge = (k: number, g = 1): P2 => { const [p] = around(k, sq); return [c[0] + h[0] * p[0] * g, c[1] + h[1] * p[1] * g]; };
    const at = (k: number, t: number): P2 => { const [, q] = around(k, sq), [a, b] = edge(k); return [lerp(a, 0.5 + 0.5 * q[0], t), lerp(b, 0.5 + 0.5 * q[1], t)]; };
    put(m.top, sheet((k, t) => f(...at(k, t)), ks, [0, 0.2, 0.6, 1], IN));
    put(m.home, own(inward(sheet((k, t) => inner(...at(k, t)), ks, [0, 1], IN)), lining));
    put(m.home, own(sheet((k, t) => { const a = f(...edge(k)), b = inner(...edge(k)); return [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)]; }, ks, [0, 1], f(...c)), 0x2a2824));
    // (a fat rubber round the hole, the glass a little way in, and a black band along its edge)
    const lift = raised(f, 0.002, IN), pane = raised(f, -0.011, IN), over = raised(f, -0.009, IN), B = 0.022;
    put(m.rubber, pipe(ks.slice(0, -1).map((k) => lift(...edge(k))), 0.012, ks.length * 2, true, 6));
    put(m.glass, sheet((k, t) => pane(...edge(k, t)), ks, [0, 0.35, 0.7, 1], IN));
    const W = Math.hypot(f(c[0] + 0.1, c[1])[0] - f(c[0], c[1])[0], f(c[0] + 0.1, c[1])[2] - f(c[0], c[1])[2]) * 10;
    const inn = (k: number, t: number): P2 => { const [x, y] = edge(k), dx = x - c[0], dy = y - c[1]; return [c[0] + dx * (1 - (B * t) / (h[0] * W)), c[1] + dy * (1 - (B * t) / h[1])]; };
    put(m.gloss, sheet((k, t) => over(...inn(k, t)), ks, [0, 1], IN));
    // (the front half slides back over the other: the bar where they meet, and its small catch)
    if (slide) {
      const bar = raised(f, -0.004, IN), w = 0.011 / W, y0 = c[1] - h[1] + 0.012, y1 = c[1] + h[1] - 0.012;
      put(m.rubber, sheet((a, b) => bar(c[0] + a, b), [-w, w], [y0, c[1], y1], IN));
      put(m.trim, pad(bar, [c[0] - 2.2 * w, c[1] - 0.04], [0.012 / W, 0.022], 0.003, 5, IN));
    }
    if (!curtain) return;
    // (two, drawn back a little, in soft folds, with a red band at the foot; and the rail they hang on)
    for (const w of [0, 1]) for (const [b0, b1, color] of [[-1.12, -0.86, RED], [-0.86, 1.08, CURTAIN]]) {
      put(m.home, own(sheet((a, b) => {
        const u = w ? lerp(0.3, 1.1, a) : lerp(-1.1, -0.3, a), hang = 0.4 + 0.6 * smoothstep(-b, -1.1, 0.6), q = 0.09 + 0.011 * hang * Math.sin((u * 6 + w) * PI * 1.5) + 0.004 * hang * Math.sin(u * 31 + w * 2);
        return raised(f, -q, IN)(c[0] + h[0] * u, c[1] + h[1] * b);
      }, span(0, 1, 26), [b0, (b0 + b1) / 2, b1], IN), color));
    }
    const rail = raised(f, -0.085, IN);
    put(m.chrome, straight(rail(c[0] - h[0] * 1.15, c[1] + h[1] * 1.06), rail(c[0] + h[0] * 1.15, c[1] + h[1] * 1.06), 0.007, 5));
  };
  window(cabPanel, [0.545, 0.485], [0.4, 0.37], { curtain: false, lining: GREY });
  window(midPanel, [0.5, 0.52], [0.42, 0.33], {});
  window(backPanel, [0.49, 0.52], [0.42, 0.33], {});
  window(tailPanel, [0.52, 0.5], [0.4, 0.34], {});
  // the windscreen, all in one, with its cowl and two wipers
  {
    const c: P2 = [0.5, 0.52], h: P2 = [0.3, 0.42], inner = raised(screen, -WALL, IN), ks = loop(14), sq = 8;
    const edge = (k: number, g = 1): P2 => { const [p] = around(k, sq); return [c[0] + h[0] * p[0] * g, c[1] + h[1] * p[1] * g]; };
    const at = (k: number, t: number): P2 => { const [, q] = around(k, sq), [a, b] = edge(k); return [lerp(a, 0.5 + 0.5 * q[0], t), lerp(b, 0.5 + 0.5 * q[1], t)]; };
    P.add(m.top, sheet((k, t) => screen(...at(k, t)), ks, [0, 0.12, 0.3, 0.5, 0.7, 0.85, 1], IN));
    home(inward(sheet((k, t) => inner(...at(k, t)), ks, [0, 0.35, 0.7, 1], IN)), GREY);
    home(sheet((k, t) => { const a = screen(...edge(k)), b = inner(...edge(k)); return [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)]; }, ks, [0, 1], screen(...c)), 0x24221f);
    P.add(m.rubber, pipe(ks.slice(0, -1).map((k) => raised(screen, 0.002, IN)(...edge(k))), 0.017, 130, true, 6));
    const pane = raised(screen, -0.012, IN), over = raised(screen, -0.01, IN);
    P.add(m.screen, sheet((k, t) => pane(...edge(k, t)), ks, [0, 0.3, 0.65, 1], IN));
    P.add(m.gloss, sheet((k, t) => { const [x, y] = edge(k), dx = x - c[0], dy = y - c[1]; return over(c[0] + dx * (1 - 0.06 * t), c[1] + dy * (1 - 0.085 * t)); }, ks, [0, 1], IN));
    P.add(m.trim, pipe(span(0.12, 0.88, 16).map((u) => { const [x, , z] = screen(u, 0.055); return [x, lid(x, z) + 0.004, z + 0.008]; }), 0.02, 40, false, 6));
    // (the black grille in front of it, where the cab gets its air)
    const deck: Face = (x, t) => { const [, , z] = screen(0.5 + 0.5 * Math.sign(x) * (1 - (1 - Math.min(0.999, Math.abs(x) / 0.86)) ** (1 / SQ)), 0.055), q = z + lerp(0.018, 0.085, t); return [x, lid(x, q) + 0.003, q]; };
    P.add(m.trim, sheet(deck, span(-0.62, 0.62, 16), [0, 0.5, 1], IN));
    for (let i = 0; i < 26; i++) { const x = -0.6 + i * 0.048; if (Math.abs(x) > 0.1) P.add(m.gap, sheet(raised(deck, 0.0015, IN), [x - 0.015, x + 0.015], [0.25, 0.8], IN)); }
    const on = raised(screen, 0.022, IN);
    // (each: the nut it turns on, an arm that gets thinner, a blade held by a small bow)
    for (const [u0, u1] of [[0.34, 0.47], [0.5, 0.64]]) {
      const root = on(u0, 0.055), tip = on((u0 + u1) / 2 + 0.035, 0.158);
      P.add(m.trim, new THREE.SphereGeometry(0.019, 10, 7), ...root);
      P.add(m.trim, straight(root, [lerp(root[0], tip[0], 0.3), lerp(root[1], tip[1], 0.3) + 0.002, lerp(root[2], tip[2], 0.3) + 0.006], 0.0095, 6));
      P.add(m.trim, straight([lerp(root[0], tip[0], 0.28), lerp(root[1], tip[1], 0.28) + 0.002, lerp(root[2], tip[2], 0.28) + 0.006], tip, 0.0055, 5));
      const blade = (off: number) => span(u0 - 0.055, u1 + 0.03, 8).map((u, i) => raised(screen, off, IN)(u, 0.135 + i * 0.006));
      P.add(m.rubber, pipe(blade(0.007), 0.0055, 16, false, 4));
      P.add(m.trim, pipe(blade(0.016).slice(2, 7), 0.0065, 12, false, 5));
    }
  }

  yield;
  // --- the sliding doors: each a piece of the side with a window in it; the frame it closes, the rail it slides on, a step
  const doors = [1, -1].map((side) => {
    const Q = new Parts(), D = new THREE.Group(), g = 0.005, put = (mat: THREE.Material, geo: THREE.BufferGeometry) => Q.add(mat, side > 0 ? geo : mirrored(geo));
    put(m.paint, sheet(skirt, span(DOOR[0] + g, DOOR[1] - g, 6), [0.02, ...UP.slice(1)], IN));
    put(m.home, own(inward(sheet(raised(skirt, -WALL, IN), span(DOOR[0] + g, DOOR[1] - g, 2), [0.04, 0.5, 1], IN)), WOOD));
    window((a, b) => doorPanel(lerp(g, 1 - g, a), b), [0.5, 0.52], [0.42, 0.33], { Q, side });
    along2(Q, DOOR[0] + 0.008, DOOR[1] - 0.008, side);
    // (its edge all round, so that it is not paper-thin when it stands open)
    for (const z of [DOOR[0] + g, DOOR[1] - g]) put(m.trim, sheet((y, t) => { const [x] = body(z, y); return [x - 0.003 - t * WALL, y, z]; }, [BOT + 0.03, 0.9, H0, 1.8, H1 - 0.01], [0, 1], [0, 1.4, (DOOR[0] + DOOR[1]) / 2]));
    // (a pull handle in a black dish, and the lock under it)
    const hz = DOOR[1] - 0.095, hx = body(hz, 1.02)[0];
    put(m.trim, frame(body, [hz, 1.02], [0.036, 0.085], [[0.012, 0], [0.009, 0.006], [0.0, 0.005], [-0.006, 0.0012]], IN, 5));
    put(m.gap, pad(body, [hz, 1.02], [0.036, 0.085], 0.0014, 5, IN));
    put(m.trim, pipe([[hx + 0.004, 0.955, hz], [hx + 0.026, 0.965, hz], [hx + 0.032, 0.99, hz], [hx + 0.033, 1.05, hz], [hx + 0.026, 1.075, hz], [hx + 0.004, 1.085, hz]], 0.0095, 20, false, 7));
    put(m.gun, cyl(0.012, 0.012, 0.01, 14).rotateZ(PI / 2).translate(body(hz, 0.885)[0] + 0.003, 0.885, hz));
    Q.build(D);
    group.add(D);
    castAsOne(D, THREE.DoubleSide);
    return D;
  });
  for (const z of DOOR) two(m.trim, pipe([BOT + 0.03, 0.8, 1.1, 1.5, 1.9, H1 - 0.03].map((y) => { const p = body(z, y); return [p[0] - 0.034, y, z]; }), 0.03, 14, false, 6));
  two(m.trim, straight([body(0, H1)[0] - 0.034, H1 - 0.02, DOOR[0]], [body(0, H1)[0] - 0.034, H1 - 0.02, DOOR[1]], 0.03, 6));
  // (the rail it runs in: a black slot in a pressed frame)
  slot(body, fine([[DOOR[0] - 0.02, 1.06], [-1.76, 1.06]]), 0.022);
  two(m.steel, line(body, [[DOOR[0] - 0.02, 1.054], [-1.75, 1.054]], 0.005, 0.0035, IN));
  two(m.steel, rb(0.2, 0.02, 0.72, 0.008).translate(0.95, 0.375, 0.03));
  for (const z of [-0.22, 0.28]) two(m.steel, straight([0.92, 0.37, z], [0.8, 0.47, z], 0.012, 6));
  for (const x of [0.875, 0.905, 0.935, 0.965, 0.995]) two(m.rubber, rb(0.013, 0.008, 0.68, 0.003).translate(x, 0.387, 0.03));
  two(m.alloy, rb(0.008, 0.028, 0.725, 0.003).translate(1.052, 0.376, 0.03));

  yield;
  // --- the cab's doors: shut lines, handles; big mirrors on arms; the filler; side lamps
  const cut: P2[] = [[DOOR[1] + 0.05, H1 - 0.05], ...span(H0, 0.62, 5).map((y): P2 => [DOOR[1] + 0.05, y]), [DOOR[1] + 0.07, 0.565], [DOOR[1] + 0.13, 0.555], [1.06, 0.555], ...span(0.35, 1.45, 8).map((a): P2 => [AXLES[0] - (AR + 0.05) * Math.cos(a), AY + (AR + 0.05) * Math.sin(a)]), [1.72, 1], [1.74, H0 - 0.02]];
  slot(body, fine(cut.slice(1)), 0.0065);
  slot(body, fine([cut[0], [DOOR[1] + 0.05, H0 + 0.012]]), 0.0065, m.top);
  // (its handle: a flap over a dish; the lock beside it; two hinges by the front edge)
  {
    const z = DOOR[1] + 0.185, y = 1.075, x = body(z, y)[0];
    two(m.trim, frame(body, [z, y], [0.088, 0.032], [[0.01, 0], [0.008, 0.005], [0, 0.005], [-0.006, 0.0012]], IN, 5));
    two(m.gap, pad(body, [z, y], [0.088, 0.032], 0.0014, 5, IN));
    two(m.trim, pipe([[x + 0.003, y + 0.008, z - 0.072], [x + 0.019, y + 0.01, z - 0.062], [x + 0.024, y + 0.01, z - 0.03], [x + 0.024, y + 0.01, z + 0.03], [x + 0.019, y + 0.01, z + 0.062], [x + 0.003, y + 0.008, z + 0.072]], 0.0095, 20, false, 7));
    two(m.gun, cyl(0.011, 0.011, 0.01, 14).rotateZ(PI / 2).translate(body(z + 0.13, y)[0] + 0.003, y, z + 0.13));
    for (const q of [0.98, 1.13]) two(m.paint, rb(0.022, 0.05, 0.05, 0.007).translate(body(1.745, q)[0] + 0.004, q, 1.752));
  }
  // side lamps, each in a black foot; a red one behind
  const sideLamp = (mat: THREE.Material, s: number, y: number, w: number) => { two(m.trim, pad(body, [s, y], [w + 0.01, 0.026], 0.006, 6, IN)); two(mat, solid(sheet((k, t) => raised(body, 0.004 + 0.014 * Math.sqrt(1 - t * t), IN)(s + w * around(k, 6)[0][0] * t, y + 0.018 * around(k, 6)[0][1] * t), ROUND, [0, 0.5, 0.8, 0.95, 1], IN))); };
  sideLamp(m.amber, 2.13, 1.0, 0.05);
  sideLamp(m.amber, -2.6, 0.6, 0.045);
  // the filler, behind a flap
  slot(body, fine(span(0, 4, 40).map((k): P2 => { const [p] = around(k, 4); return [-1.0 + 0.085 * p[0], 0.86 + 0.085 * p[1]]; }), 1), 0.005, m.paint, 0);
  P.add(m.gun, cyl(0.009, 0.009, 0.008, 12), body(-1.05, 0.86)[0] + 0.002, 0.86, -1.05, 0, 0, PI / 2);
  // the outlet of the fridge: slats in a cream frame (on the left)
  {
    const c: P2 = [-2.52, 0.9], h: P2 = [0.17, 0.1];
    P.add(m.gap, pad(body, c, h, 0.0015, 12, IN));
    P.add(m.top, frame(body, c, h, [[0.02, 0], [0.018, 0.008], [0.004, 0.011], [-0.004, 0.009], [-0.004, 0.001]], IN, 12));
    for (let i = 0; i < 7; i++) { const y = c[1] - 0.082 + i * 0.0273; P.add(m.top, sheet((z, t) => { const p = body(z, y + 0.014 * (1 - t)); return [p[0] + 0.002 + 0.009 * t, p[1], z]; }, [c[0] - h[0], c[0] + h[0]], [0, 1], [0, y + 0.3, c[0]])); }
  }
  // the mirrors: tall, on two arms, a flat glass above and a round-sighted one below
  for (const y of [1.5, 1.8]) {
    const a = body(1.5, y)[0], z0 = y > 1.6 ? 1.43 : 1.585;
    two(m.trim, pipe([[a - 0.012, y, z0], [a + 0.05, y + 0.004, z0 + 0.03], [1.04, y + 0.006, 1.655], [1.115, y, 1.68]], 0.0105, 18, false, 7));
    two(m.trim, rb(0.02, 0.05, 0.06, 0.008).translate(a, y, z0));
  }
  two(m.trim, loft([[1.622, 1.128, 1.65, 0.098, 0.188, 0.188, 5], [1.628, 1.128, 1.65, 0.102, 0.192, 0.192, 5], [1.66, 1.128, 1.65, 0.101, 0.19, 0.19, 4.5], [1.7, 1.127, 1.65, 0.092, 0.178, 0.178, 3.6], [1.722, 1.126, 1.65, 0.07, 0.15, 0.15, 3], [1.73, 1.125, 1.65, 0.03, 0.09, 0.09, 2.6]], 32, 5));
  two(m.gap, rb(0.186, 0.364, 0.004, 0.0015).translate(1.128, 1.65, 1.6215));
  two(m.chrome, rb(0.172, 0.235, 0.004, 0.0015).translate(1.128, 1.707, 1.6185));
  two(m.chrome, rb(0.172, 0.1, 0.004, 0.0015).rotateX(-0.12).translate(1.128, 1.525, 1.6185));

  yield;
  // --- the nose: a black panel right across it, set in a little, with the round lamps in it and the grille between them; the
  // turn lamps at its corners; the bumper and the plate
  {
    const { c, h } = PANEL, back = (d: number): Face => (x, y) => { const p = nose(x, y); return [x, y, p[2] - d]; }, IN_N: P3 = [0, 0.9, 0], f = back(0.012), [lo, hi] = [c[1] - h[1] - 0.004, c[1] + h[1] + 0.004];
    // (round each lamp a square with a round hole; beyond it, and between lamp and grille, plain pieces)
    const cell: P2 = [0.129, h[1] + 0.004], G = 0.398;
    two(m.trim, sheet((k, t) => { const [p, q] = around(k, 2); return f(LX + lerp(LR * p[0], cell[0] * q[0], t), 0.9 + lerp(LR * p[1], cell[1] * q[1], t)); }, loop(8), [0, 0.5, 1], IN_N));
    two(m.trim, sheet(f, span(LX + cell[0], h[0] + 0.004, 4), [lo, 0.9, hi], IN_N));
    two(m.trim, sheet(f, [G, LX - cell[0]], [lo, 0.9, hi], IN_N));
    P.add(m.paint, frame(nose, c, [h[0] - 0.004, h[1] - 0.003], [[0.028, -0.004], [0.022, 0.006], [0.012, 0.009], [0.002, 0.006], [-0.001, -0.014]], IN_N, 16));
    // the grille: a net deep behind four slats, each with a sharp upper edge
    P.add(m.net, planar(sheet(back(0.05), span(-G, G, 8), [lo, 0.9, hi], IN_N), 7));
    for (const sx of both) P.add(m.trim, sheet((t, y) => { const p = nose(sx * G, y); return [p[0], y, p[2] - lerp(0.012, 0.052, t)]; }, [0, 1], [lo, 0.9, hi], [sx * 2, 0.9, 2.5]));
    for (let i = 0; i < 4; i++) {
      const y = 0.8285 + i * 0.0477, sec: P2[] = [[-0.006, -0.046], [-0.0115, -0.012], [-0.008, 0.001], [0.006, 0.004], [0.0105, -0.001], [0.0105, -0.012], [0.004, -0.046]];
      P.add(m.gun, solid(sheet((x, k) => { const [dy, d] = along(sec, k), p = nose(x, y + dy); return [x, y + dy, p[2] + d]; }, span(-G, G, 12), rows(6), [0, y, 0])));
    }
    for (const x of [-0.133, 0.133]) P.add(m.trim, box(0.008, 2 * h[1], 0.03), x, 0.9, nose(x, 0.9)[2] - 0.03);
    P.add(m.trim, frame(nose, [0, 0.9], [G - 0.004, h[1] - 0.008], [[0.012, -0.013], [0.011, 0.004], [0.002, 0.007], [-0.004, 0.003], [-0.004, -0.02]], IN_N, 14));
    // the turn lamps, at the corners
    const turnLamp = (off: number, w: number, tall: number): Face => (k, t) => { const [p] = around(k, 7); return raised(body, off * Math.sqrt(1 - Math.min(1, t) ** 6) - 0.006, IN_N)(ZC + 0.685 + w * p[0] * t, 0.9 + tall * p[1] * t); };
    two(m.amber, sheet(turnLamp(0.012, 0.088, 0.078), ROUND, [0, 0.4, 0.7, 0.85, 0.94, 0.98, 1], IN_N));
    two(m.lens, sheet(turnLamp(0.022, 0.1, 0.09), ROUND, [0, 0.4, 0.7, 0.85, 0.94, 0.98, 1], IN_N));
  }
  for (const sx of both) {
    // (a deep bowl of small mirrors with the bulb in it, in a dull ring, behind a clear glass)
    const x = sx * LX, y = 0.9, z = nose(LX, 0.9)[2] + 0.002;
    P.add(m.gloss, ring([[LR + 0.006, -0.02], [LR + 0.004, 0.006], [LR - 0.001, 0.014], [LR - 0.008, 0.013], [LR - 0.011, -0.002]], 44), x, y, z);
    P.add(m.gun, ring([[LR - 0.01, 0], [LR - 0.012, 0.009], [LR - 0.016, 0.009], [LR - 0.018, -0.002]], 44), x, y, z);
    P.add(m.mirror, facetBowl(LR - 0.017, 0.06, 0.018), x, y, z + 0.001);
    P.add(m.chrome, cyl(0.009, 0.014, 0.034, 12), x, y, z - 0.042, PI / 2);
    P.add(m.lamp, new THREE.SphereGeometry(0.0135, 12, 8), x, y, z - 0.02);
    P.add(m.lens, dome(LR - 0.016, 0.017), x, y, z + 0.005);
  }
  // the front bumper: pressed steel, dark, with a step along its top, a rubber strip across its face, and end pieces that go
  // round to the wheels; fog lamps sunk in it
  {
    const S: P2[] = [[-0.03, -0.12], [0.03, -0.118], [0.05, -0.1], [0.064, -0.05], [0.066, 0.02], [0.06, 0.055], [0.045, 0.066], [0.04, 0.1], [0.03, 0.112], [-0.04, 0.115]], R: P2[] = [[0.05, -0.022], [0.072, -0.02], [0.078, -0.012], [0.078, 0.012], [0.072, 0.02], [0.05, 0.022]];
    const ss = [2.17, 2.174, 2.182, 2.196, 2.22, ZC, ...turn(ZC, ZC + 1, 10), ...turn(ZC + 1, ZC + 2, 5)];
    moulding(m.steel, 0.57, S, ss, [2.17]);
    moulding(m.rubber, 0.6, R, ss.map((s) => Math.max(s, 2.24)).filter((s, i, a) => s !== a[i - 1]), []);
    two(m.trim, sheet(rail(0.462, [[-0.05, -0.05], [0.0, -0.05], [0.03, 0.0]]), [0, 1, 2], ss.slice(5), IN));
    for (const sx of both) {
      const x = sx * 0.47, y = 0.53, z = body(ZC + 2 - 0.47 / XN, 0.53)[2] + 0.062;
      P.add(m.gloss, ring([[0.056, -0.02], [0.054, 0.008], [0.049, 0.012], [0.042, 0.009], [0.04, 0.002]], 30), x, y, z);
      P.add(m.mirror, facetBowl(0.041, 0.009, 0.01, 16, 4), x, y, z + 0.0105);
      P.add(m.lamp, new THREE.SphereGeometry(0.0095, 10, 8), x, y, z + 0.005);
      P.add(m.lens, dome(0.0415, 0.007, 24), x, y, z + 0.0115);
    }
    // (a ring to be towed by)
    P.add(m.steel, new THREE.TorusGeometry(0.028, 0.009, 7, 18), 0.34, 0.435, 2.6, 0, PI / 2);
  }
  P.add(m.trim, rb(0.54, 0.135, 0.02, 0.006), 0, 0.555, 2.69);
  P.add(m.plate, new THREE.PlaneGeometry(0.5, 0.11), 0, 0.555, 2.7025);
  for (const x of [-0.19, 0.19]) P.add(m.gun, cyl(0.006, 0.006, 0.004, 8), x, 0.602, 2.703, PI / 2);
  slot((x, z) => [x, lid(x, z), z], fine([[0.72, 1.9], [0.71, 2], [0.685, 2.14], [0.64, 2.27], [0.56, 2.37], [0.41, 2.43], [0.2, 2.46], [0, 2.465]], 0.03), 0.0065);

  yield;
  // --- the tail: two doors, lamps one above the other at the corners, a step, a ladder to the roof
  slot((x, y) => [x, y, body(ZT - 1.5, y)[2]], fine([[0, 0.62], [0, H0 - 0.012]]), 0.007, m.paint, 0);
  slot((x, y) => [x, y, body(ZT - 1.5, y)[2]], fine([[0, H0 + 0.014], [0, H1 - 0.02]]), 0.007, m.top, 0);
  slot(body, fine([[ZT - 1.04, 0.62], [ZT - 1.04, H0 - 0.012]]), 0.007);
  slot(body, fine([[ZT - 1.04, H0 + 0.014], [ZT - 1.04, H1 - 0.05]]), 0.007, m.top);
  slot(body, fine([[ZT - 2, 0.62], [ZT - 1.04, 0.62]], 0.1), 0.007);
  for (const sx of both) {
    const x = sx * 0.775, z = TAIL - 0.004;
    P.add(m.trim, rb(0.135, 0.44, 0.05, 0.018, 3), x, 0.96, z);
    // (each a coloured glass with a ribbed face over it)
    for (const [mat, y, tall] of [[m.tail, 1.077, 0.17], [m.amber, 0.934, 0.09], [m.rev, 0.84, 0.072]] as const) {
      P.add(m.gun, rb(0.112, tall, 0.012, 0.005), x, y, z - 0.022);
      P.add(mat, rb(0.102, tall - 0.01, 0.026, 0.01, 3), x, y, z - 0.024);
      for (let i = 0; i < 5; i++) P.add(mat, cyl(0.0032, 0.0032, tall - 0.03, 5), x + (i - 2) * 0.019, y, z - 0.0365);
    }
    P.add(m.lens, rb(0.124, 0.43, 0.034, 0.014, 3), x, 0.96, z - 0.028);
    for (const y of [0.78, 1.14, 1.95]) for (const e of [-0.022, 0, 0.022]) P.add(y < H0 ? m.paint : m.top, cyl(0.0115, 0.0115, 0.02, 9), sx * 0.807, y + e, body(ZT - 1, y)[2] - (y < 1.2 ? 0.004 : 0.012));
    // (a red glass that shines back, low at each corner)
    P.add(m.trim, rb(0.1, 0.036, 0.012, 0.005), sx * 0.7, 0.545, TAIL - 0.085);
    P.add(m.tail, rb(0.088, 0.026, 0.012, 0.004), sx * 0.7, 0.545, TAIL - 0.089);
  }
  moulding(m.steel, 0.53, [[-0.03, -0.07], [0.055, -0.068], [0.07, -0.05], [0.074, 0.0], [0.066, 0.045], [0.05, 0.055], [-0.04, 0.056]], [ZT - 2, ZT - 1.5, ...span(ZT - 1, ZT, 7), -2.72, -2.6, -2.5, -2.476, -2.462, -2.454, -2.45], [-2.45]);
  P.add(m.rubber, rb(1.3, 0.01, 0.075, 0.004), 0, 0.59, TAIL - 0.03);
  for (const x of [-0.45, 0, 0.45]) P.add(m.gap, box(0.3, 0.003, 0.006), x, 0.5955, TAIL - 0.03);
  P.add(m.trim, rb(0.54, 0.135, 0.02, 0.006), 0.34, 0.76, TAIL - 0.008);
  P.add(m.plate, new THREE.PlaneGeometry(0.5, 0.11), 0.34, 0.76, TAIL - 0.0195, 0, PI);
  P.add(m.trim, rb(0.34, 0.03, 0.04, 0.01), 0.34, 0.845, TAIL - 0.02);
  P.add(m.gap, pad((x, y) => [x, y, body(ZT - 1.9, y)[2]], [0.09, 1.06], [0.034, 0.07], 0.0014, 5, IN));
  P.add(m.trim, pipe([[0.09, 0.995, TAIL + 0.004], [0.09, 1.0, TAIL - 0.02], [0.09, 1.03, TAIL - 0.03], [0.09, 1.09, TAIL - 0.028], [0.09, 1.12, TAIL - 0.018], [0.09, 1.125, TAIL + 0.004]], 0.009, 18, false, 7));
  for (const x of [-0.24, -0.6]) {
    P.add(m.alloy, pipe([[x, 0.72, TAIL - 0.02], [x, 0.76, TAIL - 0.09], [x, 1.3, TAIL - 0.09], [x, 2.2, TAIL - 0.045], [x, 2.44, TAIL - 0.02], [x, 2.53, TAIL + 0.08], [x, 2.53, TAIL + 0.34], [x, 2.46, TAIL + 0.42]], 0.0145, 50, false, 8));
    for (const y of [0.72, 1.62]) P.add(m.trim, rb(0.05, 0.07, 0.012, 0.004), x, y, body(ZT - 1.5, y)[2] - 0.006);
    P.add(m.trim, straight([x, 1.62, TAIL + 0.02], [x, 1.62, TAIL - 0.075], 0.011, 7));
  }
  for (const y of [0.95, 1.22, 1.49, 1.76, 2.03, 2.3]) { const z = TAIL - (y < 1.3 ? 0.09 : lerp(0.09, 0.045, (y - 1.3) / 0.9)); P.add(m.alloy, cyl(0.012, 0.012, 0.36, 9), -0.42, y, z, 0, 0, PI / 2); P.add(m.rubber, rb(0.27, 0.006, 0.02, 0.002), -0.42, y + 0.0125, z); }

  yield;
  // --- the awnings, rolled up along the edge of the roof (the cloth that comes out is below)
  const [A0z, A1z] = AWNING.z, AL = A1z - A0z, AM = (A0z + A1z) / 2;
  // (a drawn aluminium case: its front rail, which goes out with the cloth, sits in it with a gap all round)
  {
    const C: P2[] = [[-0.056, -0.052], [0.03, -0.056], [0.046, -0.046], [0.049, -0.03], [0.045, -0.029], [0.045, -0.024], [0.053, -0.022], [0.056, 0.01], [0.05, 0.04], [0.036, 0.057], [0.01, 0.062], [-0.056, 0.06]];
    two(m.top, sheet((t, z) => { const [x, y] = along(C, t); return [0.93 + x, 2.375 + y, z]; }, rows(C.length - 1, 0.06), span(A0z - 0.03, A1z + 0.03, 4), [0.93, 2.375, AM]));
    two(m.gap, box(0.004, 0.006, AL + 0.05).translate(0.9745, 2.3485, AM));
    for (const z of [A0z - 0.04, A1z + 0.04]) two(m.top, rb(0.126, 0.132, 0.024, 0.01, 3).translate(0.929, 2.379, z));
    for (const z of [A0z + 0.35, AM, A1z - 0.35]) two(m.gun, rb(0.07, 0.03, 0.09, 0.006).translate(0.86, 2.31, z));
  }

  cab(P, m, home);
  living(P, m, home);
  P.build(group);
  castAsOne(group, THREE.DoubleSide);

  yield;
  // --- the lid, with a panel that makes electricity and a round vent; under it the cloth
  const top = new THREE.Group(), L = new Parts(), [, hy, hz] = HINGE.toArray();
  const LID = loft([[-2.4, 0, 2.565, 0.58, 0.03, 0.03, 4], [-2.35, 0, 2.57, 0.7, 0.055, 0.05, 5], [-2.1, 0, 2.575, 0.74, 0.07, 0.055, 6], [-0.8, 0, 2.58, 0.75, 0.085, 0.06, 6], [0.4, 0, 2.575, 0.745, 0.08, 0.058, 6], [0.66, 0, 2.57, 0.71, 0.06, 0.05, 5], [0.73, 0, 2.565, 0.6, 0.03, 0.03, 4]], 36, 4);
  L.add(m.top, LID, 0, -hy, -hz);
  // (a rubber lies between it and the roof; two catches hold it in front; a frame of aluminium round the panel)
  L.add(m.rubber, loft([[-2.36, 0, 2.52, 0.6, 0.012, 0.012, 5], [-2.3, 0, 2.52, 0.7, 0.014, 0.012, 6], [0.5, 0, 2.52, 0.7, 0.014, 0.012, 6], [0.66, 0, 2.52, 0.6, 0.012, 0.012, 5]], 36, 4), 0, -hy, -hz);
  L.add(m.top, loft([[-2.34, 0, 2.5, 0.58, 0.01, 0.07, 5], [-2.28, 0, 2.5, 0.685, 0.01, 0.09, 7], [0.48, 0, 2.5, 0.685, 0.01, 0.09, 7], [0.63, 0, 2.5, 0.58, 0.01, 0.07, 5]], 36, 4), 0, -hy, -hz);
  for (const sx of both) L.add(m.trim, rb(0.05, 0.05, 0.03, 0.008), sx * 0.4, 2.555 - hy, 0.735 - hz);
  L.add(m.alloy, rb(1.12, 0.022, 0.03, 0.004), 0, 2.676 - hy, -0.655 - hz);
  L.add(m.alloy, rb(1.12, 0.022, 0.03, 0.004), 0, 2.676 - hy, -1.985 - hz);
  for (const sx of both) L.add(m.alloy, rb(0.03, 0.022, 1.36, 0.004), sx * 0.545, 2.676 - hy, -1.32 - hz);
  L.add(m.steel, rb(1.1, 0.012, 1.34, 0.004), 0, 2.668 - hy, -1.32 - hz);
  L.add(m.trim, pipe([[0.42, 2.69 - hy, -0.64 - hz], [0.44, 2.672 - hy, -0.5 - hz], [0.42, 2.668 - hy, -0.3 - hz], [0.3, 2.67 - hy, -0.2 - hz]], 0.005, 16, false, 5));
  L.add(m.solar, box(1.06, 0.006, 1.3), 0, 2.681 - hy, -1.32 - hz);
  L.add(m.trim, cyl(0.13, 0.15, 0.05, 20), 0, 2.675 - hy, 0.02 - hz);
  L.add(m.top, new THREE.SphereGeometry(0.2, 24, 8, 0, PI * 2, 0, 0.7), 0, 2.555 - hy, 0.02 - hz);
  L.build(top);
  top.position.copy(HINGE);
  castAsOne(top);
  group.add(top);
  const cloth = new THREE.Mesh(roofCloth(), m.cloth);
  cloth.position.copy(HINGE);
  cloth.castShadow = cloth.receiveShadow = true;
  cloth.visible = false;
  group.add(cloth);

  yield;
  // --- the awning, out to the left: striped, with a scalloped edge and a string of small lamps; it stands on two legs
  const awning = new THREE.Group(), W = new Parts();
  W.add(m.awning, awningCloth());
  W.add(m.steel, cyl(0.018, 0.018, AL + 0.04, 8), AWNING.reach, -AWNING.fall - 0.01, AM, PI / 2);
  for (const z of [A0z + 0.05, A1z - 0.05]) W.add(m.steel, straight([0, -0.02, z], [AWNING.reach, -AWNING.fall - 0.02, z], 0.012, 6));
  const hung = (t: number): P3 => { const k = t * 6; return [AWNING.reach + 0.03, -AWNING.fall - 0.05 - 0.13 * Math.sin((k % 1) * PI), lerp(A0z + 0.04, A1z - 0.04, t)]; };
  W.add(m.trim, pipe(span(0, 1, 36).map(hung), 0.004, 72, false, 4));
  for (let k = 0; k < 24; k++) { const [x, y, z] = hung((k + 0.5) / 24); W.add(m.bulb, new THREE.SphereGeometry(0.021, 8, 6).scale(1, 1.3, 1), x, y - 0.026, z); }
  W.build(awning);
  for (const o of awning.children) if ((o as THREE.Mesh).material === m.bulb) o.castShadow = o.receiveShadow = false;
  castAsOne(awning, THREE.DoubleSide);
  awning.visible = false;
  group.add(awning);
  const leg = new THREE.CylinderGeometry(0.016, 0.016, 1, 8).translate(0, -0.5, 0), cord = new THREE.CylinderGeometry(0.004, 0.004, 1, 4).translate(0, -0.5, 0);
  const pole = (g: THREE.BufferGeometry, mat: THREE.Material) => { const o = new THREE.Mesh(g, mat); o.castShadow = true; o.visible = false; group.add(o); return o; };
  const legs = [0, 1].map(() => pole(leg, m.chrome)), cords = [0, 1].map(() => pole(cord, m.top));

  yield;
  // --- at the wheel
  const wheel = new THREE.Group(), S = new Parts();
  S.add(m.dash, new THREE.TorusGeometry(0.2, 0.0155, 10, 40));
  for (const a of [PI / 2, PI * 1.17, PI * 1.83]) S.add(m.dash, rb(0.036, 0.19, 0.018, 0.008), Math.cos(a - PI) * 0.1, Math.sin(a - PI) * 0.1, -0.008, 0, 0, a - PI / 2);
  S.add(m.dash, cyl(0.052, 0.062, 0.04, 20), 0, 0, -0.012, PI / 2);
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
  const prayer = new THREE.Mesh(own(prayerWheel(), 0xb98a32), m.home);
  prayer.position.set(0.16, 1.475, 1.62);
  group.add(prayer);

  return { lid: top, cloth, doors, awning, legs, cords, wheel, needles, prayer };
}

// --- the cab -------------------------------------------------------------------------------------------------------
type Home = (g: THREE.BufferGeometry, color: number, x?: number, y?: number, z?: number, rx?: number, ry?: number, rz?: number) => void;
/** the steering wheel and how flat it lies; the two dials (revs, speed) and how far they lean back */
export const WHEEL: P3 = [-0.45, 1.505, 1.43];
const TILT = 0.72, FACING = 0.3, DIALS: P3[] = [[-0.387, 1.505, 1.608], [-0.513, 1.505, 1.608]];

function cab(P: Parts, m: VanMats, home: Home) {
  const both = [-1, 1];
  // the dashboard, from the foot of the windscreen over its edge and down
  const dz = through([[1, 1.66], [2, 1.55], [3, 1.49], [4, 1.478], [5, 1.5], [6, 1.6]]), dy = through([[0, 1.36], [1, 1.395], [2, 1.392], [3, 1.366], [4, 1.3], [5, 1.05], [6, 0.86]]);
  const dash: Face = (x, t) => { const s = body(S0, 1.35)[0] - 0.05, back = wz(1.36) - bend(x / s) - 0.03; return [x, dy(t), t < 1 ? lerp(back, dz(1), t) : dz(t)]; };
  P.add(m.dash, sheet(dash, [-0.885, -0.82, -0.7, ...span(-0.5, 0.5, 6), 0.7, 0.82, 0.885], span(0, 6, 18), [0, 1, 2]));
  // the hood over the dials, their faces and rims
  P.add(m.dash, loft([[1.63, -0.45, 1.5, 0.145, 0.082, 0.1, 3.4], [1.7, -0.45, 1.49, 0.15, 0.085, 0.1, 3.4], [1.82, -0.45, 1.44, 0.14, 0.05, 0.08, 3]], 24, 3));
  DIALS.forEach(([x, y, z], i) => {
    const g = new THREE.CircleGeometry(0.052, 28), uv = g.attributes.uv;
    for (let k = 0; k < uv.count; k++) uv.setX(k, (uv.getX(k) + i) / 2);
    P.add(m.face, g, x, y, z, FACING, PI, 0);
    P.add(m.chrome, new THREE.TorusGeometry(0.054, 0.004, 5, 28), x, y, z, FACING, PI, 0);
  });
  // the column with its stalks, vents, a radio, the glove box; a small cloth under the prayer wheel
  P.add(m.dash, straight([-0.45, 1.5, 1.44], [-0.45, 1.3, 1.66], 0.04, 12));
  P.add(m.dash, straight([-0.45, 1.475, 1.47], [-0.62, 1.5, 1.44], 0.008, 6));
  P.add(m.dash, straight([-0.45, 1.475, 1.47], [-0.28, 1.5, 1.44], 0.008, 6));
  for (const x of [-0.72, -0.14, 0.14, 0.72]) {
    P.add(m.trim, rb(0.15, 0.06, 0.02, 0.01), x, 1.33, 1.478);
    for (const y of [-0.014, 0, 0.014]) P.add(m.steel, box(0.13, 0.003, 0.012), x, 1.33 + y, 1.468);
  }
  P.add(m.trim, rb(0.2, 0.06, 0.02, 0.006), 0, 1.24, 1.48);
  P.add(m.chrome, rb(0.09, 0.012, 0.01, 0.004), 0.45, 1.25, 1.475);
  home(rb(0.15, 0.006, 0.15, 0.003), RED, 0.16, 1.398, 1.62);
  // the lining below the windows, the floor, the ceiling with its visors, the mirror
  for (const sx of both) {
    home(pipe(span(H0 - 0.02, H1, 6).map((y): P3 => [sx * (body(pillar(y), y)[0] - 0.052), y, pillar(y) - 0.03]), 0.035, 16, false, 7), GREY);
    const g = tint(inward(sheet(lining, [DOOR[1], 0.9, ...span(1.15, S0, 12)], [0, 0.4, 0.7, 1], IN)).toNonIndexed(), GREY);
    P.add(m.home, sx > 0 ? g : mirrored(g));
    home(rb(0.07, 0.05, 0.62, 0.02), 0x3b3732, sx * 0.85, 1.06, 1.05);
    home(rb(0.36, 0.022, 0.15, 0.01), 0x8f8778, sx * 0.42, 2.285, 1.2, 0.35);
    // the seats: base, cushion, back, headrest
    home(rb(0.44, 0.36, 0.42, 0.03), MAT, sx * 0.45, 0.8, 0.8);
    home(rb(0.5, 0.15, 0.5, 0.06, 3), SEAT, sx * 0.45, 1.04, 0.83, -0.06);
    home(rb(0.48, 0.62, 0.14, 0.06, 3), SEAT, sx * 0.45, 1.4, 0.56, -0.12);
    home(rb(0.26, 0.17, 0.1, 0.04, 3), SEAT, sx * 0.45, 1.82, 0.5, -0.12);
  }
  home(box(1.72, 0.02, 0.8), MAT, 0, FLOOR, 0.8);
  home(box(0.92, 0.02, 0.6), MAT, 0, FLOOR, 1.48);
  home(box(0.92, 0.3, 0.02), MAT, 0, FLOOR + 0.14, 1.76);
  home(box(1.76, 0.48, 0.02), MAT, 0, 1.1, 1.76);
  P.add(m.trim, rb(0.25, 0.075, 0.03, 0.02), 0, 2.1, 1.375, 0, PI);
  P.add(m.chrome, rb(0.23, 0.058, 0.006, 0.002), 0, 2.1, 1.358);
  P.add(m.trim, straight([0, 2.12, 1.38], [0, 2.24, 1.3], 0.008, 6));
  // small prayer flags across the top of the windscreen, in their five colours
  const FLAGS = [0x2f5fa8, 0xe8e4d8, 0xb8322a, 0x3f8a4a, 0xd9a62e], N = 11, hang = (t: number): P3 => [lerp(-0.66, 0.66, t), 2.235 - 0.075 * Math.sin(t * PI), 1.24 + 0.05 * Math.sin(t * PI)];
  home(pipe(span(0, 1, 8).map(hang), 0.003, 20, false, 4), 0xd8d0bc);
  for (let k = 0; k < N; k++) {
    const [x, y, z] = hang((k + 0.5) / N);
    home(sheet((a, b) => [x + a * 0.045, y - b * 0.085, z + 0.008 * b * Math.sin(a * 2 + k * 1.7)], [-1, 0, 1], [0, 0.5, 1], [x, y, 0]), FLAGS[k % 5]);
  }
}

/** a small prayer wheel for the dashboard: a drum between two beaded rims, on a stem, with a knob */
function prayerWheel() {
  return new THREE.LatheGeometry([[0, -0.075], [0.034, -0.075], [0.034, -0.066], [0.008, -0.058], [0.008, -0.045], [0.031, -0.043], [0.034, -0.036], [0.029, -0.03], [0.029, -0.01], [0.031, -0.008], [0.031, 0.004], [0.029, 0.006], [0.029, 0.026], [0.034, 0.032], [0.031, 0.039], [0.012, 0.05], [0.006, 0.062], [0.009, 0.069], [0, 0.076]].map(([r, y]) => new THREE.Vector2(r, y)), 14);
}

// --- the home behind it ----------------------------------------------------------------------------------------------
/** a curtain behind the seats; a bed across the back over drawers; a cupboard on each side with the kitchen things; a rug */
function living(P: Parts, m: VanMats, home: Home) {
  const both = [-1, 1], fold = (x: number) => 0.016 * Math.sin(x * 38);
  home(sheet((x, y) => [x, y, 0.36 + fold(x) * (0.5 + 0.5 * smoothstep(-y, -2.2, -1))], span(-0.86, 0.86, 60), [FLOOR + 0.02, 0.95, 2.26], [0, 1.4, 2]), RED);
  home(box(1.76, 0.02, 1.56), WOOD, 0, FLOOR, -0.41);
  for (let x = -0.6; x < 0.7; x += 0.2) home(box(0.008, 0.004, 1.5), DARKWOOD, x, FLOOR + 0.011, -0.4);
  home(rb(0.8, 0.012, 0.86, 0.005), RED, 0, FLOOR + 0.018, -0.18);
  home(rb(0.6, 0.012, 0.66, 0.005), 0xc99a4c, 0, FLOOR + 0.022, -0.18);
  home(rb(0.46, 0.012, 0.52, 0.005), 0x35506e, 0, FLOOR + 0.026, -0.18);
  // walls below the windows, and the ceiling
  for (const sx of both) {
    const g = tint(inward(sheet(lining, [ZT, -2.4, ...span(-2.2, -1.15, 18), DOOR[0]], [0, 0.5, 1], IN)).toNonIndexed(), WOOD);
    P.add(m.home, sx > 0 ? g : mirrored(g));
  }
  home(box(1.74, 0.02, 1.68), WOOD, 0, 0.97, -2.03);
  home(box(1.72, 0.012, 3.95), CREAM, 0, H1 - 0.02, -0.87);
  for (const x of [-0.42, 0, 0.42]) home(box(0.03, 0.016, 3.2), WOOD, x, H1 - 0.03, -1.24);
  // the bed
  home(rb(1.68, 0.36, 0.03, 0.01), WOOD, 0, 0.8, -1.185);
  for (const x of [-0.42, 0.42]) { home(rb(0.72, 0.24, 0.02, 0.008), 0xb88a56, x, 0.8, -1.166); P.add(m.chrome, rb(0.12, 0.014, 0.014, 0.005), x, 0.86, -1.15); }
  home(rb(1.66, 0.16, 1.6, 0.05, 3), 0xe6dfcf, 0, 1.06, -2.03);
  home(rb(1.69, 0.13, 1.05, 0.05, 3), RED, 0, 1.095, -1.74);
  for (const z of [-1.4, -1.62, -1.84]) home(rb(1.695, 0.132, 0.05, 0.02), OCHRE, 0, 1.096, z);
  for (const sx of both) home(rb(0.58, 0.15, 0.34, 0.07, 3), sx > 0 ? 0xf0ead9 : OCHRE, sx * 0.4, 1.2, -2.6, 0.25);
  // the cupboards: a stove and a pot on the one, plates and mugs on the other
  for (const sx of both) {
    home(rb(0.36, 0.62, 0.56, 0.015), 0xb88a56, sx * 0.69, 0.93, -0.88);
    home(rb(0.4, 0.03, 0.6, 0.01), DARKWOOD, sx * 0.68, 1.25, -0.88);
    for (const y of [0.78, 1.06]) { home(rb(0.012, 0.22, 0.5, 0.004), 0xc99d68, sx * 0.506, y, -0.88); P.add(m.chrome, rb(0.012, 0.012, 0.1, 0.004), sx * 0.494, y + 0.06, -0.88); }
  }
  P.add(m.steel, rb(0.28, 0.02, 0.26, 0.008), 0.68, 1.275, -0.9);
  P.add(m.chrome, cyl(0.085, 0.08, 0.11, 18), 0.68, 1.34, -0.9);
  P.add(m.chrome, cyl(0.088, 0.088, 0.01, 18), 0.68, 1.4, -0.9);
  home(cyl(0.035, 0.03, 0.08, 12), 0x2f5fa8, -0.62, 1.305, -0.78);
  home(cyl(0.035, 0.03, 0.08, 12), 0xe9e4d8, -0.72, 1.305, -0.72);
  home(cyl(0.05, 0.05, 0.2, 14), 0xb8322a, -0.7, 1.365, -1.02);
  // the lamp, on a cord from the ceiling
  P.add(m.trim, cyl(0.004, 0.004, 0.13, 4), LAMP.x, LAMP.y + 0.13, LAMP.z);
  P.add(m.trim, cyl(0.02, 0.075, 0.06, 16), LAMP.x, LAMP.y + 0.055, LAMP.z);
  P.add(m.bulb, new THREE.SphereGeometry(0.036, 12, 8), LAMP.x, LAMP.y, LAMP.z);
}
/** the lamp in the home; the one up under the lid (in the cloth's own frame) */
export const LAMP = V(0, 2.05, -0.35), LOFT = V(0, 0.3, 1.9);

/** the cloth under the lid, full up, from the hinge: y up, z forward. Three walls that rise to the front, a window of netting in
 *  each with its flap rolled up over it */
export function roofCloth() {
  const SAND = 0xdcb980, HEM = 0xa8452a, NET = 0x7d6c55, list: THREE.BufferGeometry[] = [], W = 0.66, slope = Math.tan(OPEN);
  const add = (g: THREE.BufferGeometry, color: number) => list.push(tint(g.index ? g.toNonIndexed() : g, color));
  /** the wall at d forward of the hinge (or across the front), v of the way up; it bellies out, and creases where it folds */
  const side = (off: number): Face => (d, v) => { const h = d * slope, s = Math.sin(PI * v); return [W + off + 0.035 * s * Math.min(1, h) + 0.008 * Math.sin(v * PI * 6) * s, v * h, d]; };
  const front = (off: number): Face => (x, v) => { const h = LONG * slope, s = Math.sin(PI * v); return [x, v * h, LONG + off + (0.035 * s + 0.008 * Math.sin(v * PI * 6) * s) * (1 - (x / W) ** 4)]; };
  const wall = (f: (off: number) => Face, us: number[], c: P2, h: P2, mirror: boolean) => {
    const put = (g: THREE.BufferGeometry, color: number) => { add(g, color); if (mirror) add(mirrored(g), color); }, q = f(0), from: P3 = [0, 0.4, 1.5];
    put(sheet(q, us, [0, 0.03, 0.07], from), HEM);
    put(sheet(q, us, span(0.07, 1, 13), from), SAND);
    put(sheet((k, t) => { const [p] = around(k, 6); return f(0.006)(c[0] + h[0] * p[0] * t, c[1] + h[1] * p[1] * t); }, ROUND, [0, 0.5, 1], from), NET);
    put(pipe(ROUND.slice(0, -1).map((k) => { const [p] = around(k, 6); return f(0.008)(c[0] + h[0] * p[0], c[1] + h[1] * p[1]); }), 0.009, 48, true, 5), HEM);
    put(pipe(span(-1.05, 1.05, 5).map((a) => f(0.03)(c[0] + h[0] * a, c[1] + h[1] * 1.12)), 0.028, 12, false, 7), HEM);
  };
  wall(side, [0.06, ...span(0.3, LONG, 12)], [2.2, 0.5], [0.42, 0.24], true);
  wall(front, span(-W, W, 10), [0, 0.5], [0.4, 0.24], false);
  const n = list.reduce((a, g) => a + g.attributes.position.count, 0), out = new THREE.BufferGeometry();
  for (const k of ['position', 'normal', 'color']) {
    const a = new Float32Array(n * 3);
    let at = 0;
    for (const g of list) { a.set(g.attributes[k].array, at); at += g.attributes[k].array.length; }
    out.setAttribute(k, new THREE.BufferAttribute(a, 3));
  }
  return out;
}

/** the awning's cloth, from where it is rolled up (0, 0) out along x and down: stripes across, a little slack, a scalloped edge */
export function awningCloth() {
  const N = 14, { reach, fall, z: [z0, z1] } = AWNING, pos: number[] = [], nor: number[] = [], col: number[] = [], c = new THREE.Color();
  const at = (u: number, w: number): P3 => [reach * u, -fall * u - 0.05 * Math.sin(PI * u) * (0.6 + 0.4 * Math.cos((w - 0.5) * PI)), lerp(z0, z1, w)];
  const quad = (a: P3, b: P3, d: P3, e: P3, color: THREE.Color) => {
    const n = V(...b).sub(V(...a)).cross(V(...d).sub(V(...a))).normalize();
    for (const p of [a, b, d, b, e, d]) { pos.push(...p); nor.push(n.x, n.y, n.z); color.toArray(col, col.length); }
  };
  for (let k = 0; k < N; k++) {
    c.set(k % 2 ? 0xe9dfc6 : 0xb5452c);
    const w0 = k / N, w1 = (k + 1) / N;
    for (let i = 0; i < 8; i++) quad(at(i / 8, w1), at((i + 1) / 8, w1), at(i / 8, w0), at((i + 1) / 8, w0), c);
    // the edge that hangs down, round below each stripe
    const drop = (t: number) => 0.07 + 0.055 * Math.sin(PI * t);
    for (let i = 0; i < 6; i++) {
      const p = at(1, lerp(w0, w1, i / 6)), q = at(1, lerp(w0, w1, (i + 1) / 6));
      quad(q, [q[0] + 0.012, q[1] - drop((i + 1) / 6), q[2]], p, [p[0] + 0.012, p[1] - drop(i / 6), p[2]], c);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  return g;
}

// --- a wheel ------------------------------------------------------------------------------------------------------------
/** a pressed steel wheel, silver once, on a tyre for bad roads; side: which way is out */
export function buildWheel(parent: THREE.Object3D, side: number, m: VanMats) {
  const Q = new Parts();
  tyre(Q, m.tyre, { R: TYRE, half: 0.115, rim: 0.214, blocks: 30, deep: 0.0115 });
  steelWheel(Q, { rim: m.rim, dark: m.hub, steel: m.disc, nut: m.disc }, 0.214, 0.115, side);
  Q.build(parent);
  castAsOne(parent);
}

/** an axle: a beam between two wheels with the gears in the middle; it goes up and down with them */
export function buildAxle(half: number, m: VanMats) {
  const Q = new Parts(), g = new THREE.Group();
  Q.add(m.steel, cyl(0.04, 0.04, half * 2, 10), 0, 0, 0, 0, 0, PI / 2);
  Q.add(m.steel, new THREE.SphereGeometry(0.115, 14, 10), 0, 0, 0);
  Q.add(m.steel, cyl(0.05, 0.09, 0.16, 12), 0, 0, 0.13, PI / 2);
  Q.build(g);
  castAsOne(g);
  return g;
}

// --- the roof's panel -------------------------------------------------------------------------------------------------------
/** the panel on the roof that makes electricity: dark cells between thin silver lines */
export function solarTexture() {
  const cv = document.createElement('canvas');
  cv.width = cv.height = 256;
  const c = cv.getContext('2d')!;
  c.fillStyle = '#0d1626'; c.fillRect(0, 0, 256, 256);
  c.strokeStyle = '#7f8a99';
  for (let k = 0; k <= 6; k++) { c.lineWidth = 3; c.beginPath(); c.moveTo(k * 42.6, 0); c.lineTo(k * 42.6, 256); c.moveTo(0, k * 42.6); c.lineTo(256, k * 42.6); c.stroke(); }
  c.strokeStyle = '#33415a'; c.lineWidth = 1;
  for (let k = 0; k < 36; k++) { c.beginPath(); c.moveTo(k * 7.1, 0); c.lineTo(k * 7.1, 256); c.stroke(); }
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
