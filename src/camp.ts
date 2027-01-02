import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { Layout } from './layout';
import { ROAD_HALF } from './layout';
import type { Terrain } from './terrain';
import type { Colliders } from './colliders';
import type { Scatter } from './scatter';
import type { Ride } from './ride';
import type { Ground, World } from './vehicle';
import type { ChaseCam } from './camera';
import type { Clock } from './clock';
import type { Hud } from './hud';
import type { Midnight } from './midnight';
import { byTouch } from './quality';
import { uBare, uHearth } from './cover';
import { CampFire, FIRE_ROUND, PILE } from './campfire';
import { out } from './walls';
import type { Walker } from './walker';
import { HIGHEST, STRIDE, type Camped } from './together/camped';
import { eveningOf } from './daytime';
import { makeNearest } from './polyline';

// A camp, at any hour, from what you drive or on foot. F pitches the tent. By day it stands there and the day goes on as it
// would; F waits for the night. From the golden hour on the evening runs on by itself, with the camera toward the sunset,
// until the stars are out. There the clock waits for as long as you like to sit. F again, and the night goes by until
// sunrise; once more, and the tent is packed. X packs it at any time.
//
// There are two kinds. Beside the jeep, if there is dry and level ground right there: the kitchen between the two, and the
// lantern on its roof rack. Otherwise, and always on foot, it stands by itself (Spot.lone): where you look, or as near as it
// fits, with its kitchen beside the door and the lantern on a pole.
//
// So far you look at it from outside. A walking key gets you on your feet in it, and you see it through your own eyes (the walker,
// walker.ts): there is a fire to light, two stools to sit on, and the tent to sleep in. What F does then depends on what is at
// hand. R shows it from outside again.
//
// Either lantern is the jeep's own headlight, borrowed while the headlamps are out (Ride.lend).
//
// One that has a home in it (Kind.home: the camper van) needs no tent. What goes up is its own (Ride.house): the roof, and an
// awning beside it, with the kitchen and the lantern under that. All that is about the tent here is then about the awning.

const { clamp, lerp, smoothstep } = THREE.MathUtils;
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const _v = V(0, 0, 0);
const PACK: [string, string] = ['Pack up', 'X'], WALK: [string, string] = ['Walk about', 'W'], SEE: [string, string] = ['See the camp', 'R'];

/** in the clock's stages: from when to when the evening runs on by itself once the tent is up (before and after, it is day) */
const FROM = 0.95, DAWN = 5.2;
const NIGHT = 4, SUNRISE = 6;
/** how fast it runs while you are up and about: there is time to light the fire and to sit by it until the stars are out (stages a second) */
const SLOW = 0.05;
/** which way the evening's camera looks, toward the sunset; and the fire lies that way from the stools, if it can */
const WEST = Math.atan2(-0.84, -0.54);
/** how steep the ground under the tent may be, and how far (m) it may stand off a flat sheet: beside the jeep, and at worst */
const LEVEL = 0.15, BUMPY = 0.12, STEEP = 0.5, ROUGH = 0.36;
/** which way the camera looks: at night the Milky Way's core, low in the south (night.ts); in the morning the sunrise; and at
 *  midnight at the New Year party the lake */
const SOUTH = Math.atan2(0.15, 1), EAST = Math.atan2(0.87, -0.5), LAKE = Math.atan2(0.79, -0.61);
/** the tent: half its width, its height, how far back from its middle it goes */
export const TW = 1.05; const TH = 1.38, TL = 1.32;
/** how far off the camera stands and how high, and half the height of what it sees (the camera's own stage view: 46 degrees) */
const BACK = 14.5, EYE = 2.05, HALF = Math.tan(THREE.MathUtils.degToRad(23));

/** the kitchen's place, from the jeep's middle: out to the tent's side, and forward */
export const KIT = [2.15, 1.35];
/** its two stools, from the middle of the box, and how each is turned */
export const STOOLS = [[0.95, 0.25, 0.5], [-0.35, 0.95, -0.4]] as const;
/** with a home: the camera a little further off and higher; and an awning can do with worse ground than a bed */
const HOME = { back: 17, eye: 2.3, level: 0.2, bumpy: 0.24 };
/** what is at hand (m): the fire, standing and sitting; the tent's door; a stool. And how far off you are no longer in camp */
const AT_FIRE = [2.05, 3.2], AT_DOOR = 1.3, AT_STOOL = 1.2, NEAR = 14;
/** the fire's distance to the nearer stool, and to the other one no more than this (m) */
const WARMTH = [0.95, 1.2, 1.9, 3];
/** the awning's legs, in the van's own frame (van.ts): out to the side, and along */
export const LEGS = [3.2, -2.05, 0.57];
/** stones and shrubs up to this high you clear away for a tent by itself (m) */
export const LOOSE = 0.8;
/** by itself: the kitchen and the lantern's pole from the middle of the tent (across, and out in front of its door), how high the
 *  lantern hangs, how far off the camera stands; and how far from you it goes up, on foot and from the jeep */
export const LONE = { kit: [2.3, 1.9], pole: [1.15, 2.15], high: 1.4, back: 10.5, foot: [3.7, 4.5, 5.5, 6.7, 8, 10, 12], jeep: [4.6, 5.6, 6.8, 8.2, 10, 12, 14] };

export interface Spot { x: number; z: number; y: number; yaw: number; side: number; normal: THREE.Vector3; lone?: boolean }
/** you, if you are on foot (walker.ts) */
export interface Foot { pos: THREE.Vector3; yaw: number; speed: number; sits?: boolean; hint?: string | null }
type State = 'off' | 'day' | 'evening' | 'stars' | 'sleep' | 'morning';

/** tent cloth, lit from inside by as much as `glow` in its own colour */
export function tentCloth(glow: { value: THREE.Color }, side: THREE.Side = THREE.FrontSide) {
  const m = new THREE.MeshLambertMaterial({ vertexColors: true, side });
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uGlow = glow;
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform vec3 uGlow;')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += diffuseColor.rgb * uGlow;');
  };
  m.customProgramCacheKey = () => 'tent';
  return m;
}

// --- the things ----------------------------------------------------------------------------------------
/** one colour all over (hex, times k), and nothing but what the merged meshes need */
export function paint(g: THREE.BufferGeometry, hex: number, k = 1) {
  const q = g.index ? g.toNonIndexed() : g, c = new THREE.Color(hex).multiplyScalar(k), n = q.attributes.position.count, col = new Float32Array(n * 3);
  for (const a of Object.keys(q.attributes)) if (a !== 'position' && a !== 'normal') q.deleteAttribute(a);
  for (let i = 0; i < n; i++) col.set([c.r, c.g, c.b], i * 3);
  q.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return q;
}
export function rod(a: THREE.Vector3, b: THREE.Vector3, r: number, hex: number) {
  const d = b.clone().sub(a), g = new THREE.CylinderGeometry(r, r, d.length(), 5);
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(V(0, 1, 0), d.normalize())).translate((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2);
  return paint(g, hex);
}
export const box = (w: number, h: number, d: number, x: number, y: number, z: number, hex: number) => paint(new THREE.BoxGeometry(w, h, d).translate(x, y, z), hex);
export const can = (r: number, h: number, x: number, y: number, z: number, hex: number, r1 = r) => paint(new THREE.CylinderGeometry(r1, r, h, 14).translate(x, y, z), hex);

/**
 * A mountain tent: two long poles crossed over it, the fly stretched tight between them, and in front a porch with one
 * side rolled back. x across, z along it with the door at +z, y = 0 on the ground (the cloth goes a little under it, as
 * the ground is never quite flat). The cloth, and what holds it up. The colours of its cloth can be others (the tents by the
 * lake), and fine below 1 makes it of fewer pieces.
 */
export function tentGeometry(look = { fly: 0xd9633a, hem: 0xa8452a, sleeve: 0x6e3020 }, fine = 1) {
  const cloth: THREE.BufferGeometry[] = [], gear: THREE.BufferGeometry[] = [];
  const FLY = look.fly, HEM = look.hem, SLEEVE = look.sleeve, INNER = 0xf0e2c4, NET = 0x9c9282, DARK = 0x4a4038, ALLOY = 0x9aa0a6, CORD = 0xe8dfc8, PEG = 0xc9b24a;
  /** the dome itself: half its length, and its middle (the porch is in front of it) */
  const B = 1.15, MID = B - TL;
  /** how the poles bend: x how far out (1 at the ground), y how high */
  const bend = new THREE.CatmullRomCurve3([V(1.015, -0.12, 0), V(1, 0, 0), V(0.955, 0.25, 0), V(0.865, 0.56, 0), V(0.7, 0.91, 0), V(0.46, 1.2, 0), V(0.21, 1.345, 0), V(0, TH, 0)]);
  const upTo = (y: number) => { let a = 0, b = 1; for (let k = 0; k < 24; k++) { const m = (a + b) / 2; if (bend.getPoint(m).y < y) a = m; else b = m; } return a; };
  const FOOT = upTo(0), SKIRT = upTo(0.17);
  /** the four sides (0 the front, 1 the left, 2, 3): u from pole to pole, v up. Between the poles the cloth draws in, with a few creases */
  const side = (k: number, u: number, v: number, out = 0) => {
    const { x: q, y } = bend.getPoint(v), slack = Math.sin(Math.PI * v) * (1 - u * u);
    const r = q * (1 - 0.022 * (1 - u * u) - 0.05 * slack) + 0.006 * slack * (Math.sin(7 * u + 5 * v + k) + 0.6 * Math.sin(13 * u - 8 * v)) + out, s = k > 1 ? -1 : 1;
    return k % 2 ? V(s * TW * r, y, MID + s * B * q * u) : V(s * TW * q * u, y, MID + s * B * r);
  };
  /** a piece of cloth: dusty at its foot */
  const c = new THREE.Color(), dust = new THREE.Color(0xb39a7a);
  const piece = (f: (u: number, v: number) => THREE.Vector3, [u0, u1, mu]: number[], [v0, v1, mv]: number[], hex: number) => {
    const nu = Math.max(2, Math.round(mu * fine)), nv = Math.max(1, Math.round(mv * fine));
    const pos: number[] = [], col: number[] = [], idx: number[] = [];
    for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) {
      const p = f(lerp(u0, u1, i / nu), lerp(v0, v1, j / nv));
      c.set(hex).lerp(dust, 0.4 * (1 - smoothstep(p.y, 0, 0.3)));
      pos.push(p.x, p.y, p.z); col.push(c.r, c.g, c.b);
      if (i && j) { const d = j * (nu + 1) + i, b = d - 1, a = b - nu - 1; idx.push(a, a + 1, b, b, a + 1, d); }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setIndex(idx);
    g.computeVertexNormals();
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    cloth.push(g.toNonIndexed());
  };
  const tube = (to: THREE.BufferGeometry[], p: THREE.Vector3[], r: number, hex: number, seg = p.length * 2) => to.push(paint(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(p), Math.round(seg * fine), r, fine < 1 ? 4 : 6), hex));
  const steps = (a: number, b: number, n: number) => Array.from({ length: n + 1 }, (_, i) => lerp(a, b, i / n));

  for (let k = 0; k < 4; k++) {
    piece((u, v) => side(k, u, v), [-1, 1, 20], [0, SKIRT, 2], HEM);
    piece((u, v) => side(k, u, v), [-1, 1, 20], [SKIRT, 1, 14], FLY);
    // a hooded vent high on each long side
    if (k % 2) {
      piece((u, v) => side(k, u * 0.2, lerp(0.63, 0.74, v), 0.006), [-1, 1, 6], [0, 1, 2], DARK);
      piece((u, v) => side(k, u * 0.24, lerp(0.61, 0.78, v), 0.008 + 0.075 * (1 - v) * Math.sqrt(1 - u * u)), [-1, 1, 8], [0, 1, 4], HEM);
    }
  }
  // the poles, in their sleeves along the four edges; bare at the foot, where each stands in a loop with a peg through it;
  // and from halfway up each a cord to a peg further out
  for (const k of [0, 1]) tube(cloth, [...steps(SKIRT, 0.985, 11).map((v) => side(k, 1, v, 0.006)), ...steps(0.985, SKIRT, 11).map((v) => side(k + 2, 1, v, 0.006))], 0.017, SLEEVE, 44);
  const peg = (x: number, z: number) => { const l = Math.hypot(x, z), ox = x / l, oz = z / l; gear.push(rod(V(x + ox * 0.05, 0.09, z + oz * 0.05), V(x - ox * 0.03, -0.12, z - oz * 0.03), 0.01, PEG), rod(V(x + ox * 0.05, 0.085, z + oz * 0.05), V(x + ox * 0.012, 0.075, z + oz * 0.012), 0.008, PEG)); };
  for (let k = 0; k < 4; k++) {
    const foot = side(k, 1, FOOT), hold = side(k, 1, 0.5, 0.02), sx = Math.sign(foot.x), sz = Math.sign(foot.z - MID), x = 1.68 * sx, z = sz > 0 ? 1.1 : -1.68, end = V(x, 0.05, z);
    gear.push(rod(foot.clone().setY(-0.08), side(k, 1, SKIRT + 0.02), 0.01, ALLOY), rod(hold, end, 0.006, CORD));
    const slide = hold.clone().lerp(end, 0.72);
    gear.push(rod(slide, slide.clone().lerp(end, 0.12), 0.013, DARK));
    peg(x, z);
    peg(foot.x + 0.05 * sx, foot.z + 0.05 * sz);
  }

  // the porch: an arch on the front (s from its top down to the ground and under it), and out to a ridge that comes down
  // to a peg. Its left side is closed; the right one is rolled up under a hood, and shows the pale inner tent with its door
  const AW = 0.8, AH = 1.1, NOSE = 1.52;
  const arch = (s: number, w: number, h: number) => { const a = Math.min(s, 1) * Math.PI / 2; return [w * Math.sin(a), s > 1 ? 1 - s : h * Math.cos(a)]; };
  const onFront = (x: number, y: number, out: number) => { const v = upTo(y); return side(0, x / (TW * bend.getPoint(v).x), v, out); };
  const crest = onFront(0, AH, 0.045).z, ridge = (y: number) => V(0, y, lerp(NOSE, crest, y / AH) - 0.05 * Math.sin(Math.PI * clamp(y / AH, 0, 1)));
  const wing = (sx: number) => (t: number, s: number) => {
    const [x, y] = arch(s, AW, AH), p = onFront(sx * x, y, 0.016).lerp(ridge(y), t), slack = Math.sin(Math.PI * t) * Math.sin(Math.PI * Math.min(s, 1)) * smoothstep(s, 0.25, 0.7);
    return p.add(V(-sx, 0, -1).multiplyScalar(slack * (0.018 + 0.005 * Math.sin(8 * s + 11 * t))));
  };
  const HOOD = 0.36, sHem = 0.9;
  piece(wing(-1), [0, 1, 8], [0, sHem, 12], FLY);
  piece(wing(-1), [0, 1, 8], [sHem, 1.1, 2], HEM);
  piece(wing(1), [0, 1, 8], [0, HOOD, 4], FLY);
  tube(cloth, steps(0, 1, 9).map((s) => ridge(arch(s, AW, AH)[1])), 0.009, SLEEVE);
  tube(cloth, steps(0, 1, 8).map((t) => wing(1)(t, HOOD)), 0.012, HEM);
  tube(cloth, steps(HOOD - 0.02, 0.86, 8).map((s) => { const [x, y] = arch(s, AW, AH); return onFront(x, y, 0.045); }), 0.045, FLY);
  for (const s of [0.45, 0.6, 0.76]) { const [x, y] = arch(s, AW, AH), p = onFront(x, y, 0.045), d = onFront(...(arch(s + 0.02, AW, AH) as [number, number]), 0.045).sub(p).normalize(); gear.push(paint(new THREE.TorusGeometry(0.046, 0.007, 4, 12).applyQuaternion(new THREE.Quaternion().setFromUnitVectors(V(0, 0, 1), d)).translate(p.x, p.y, p.z), DARK)); }
  peg(0, NOSE + 0.04);
  const inner = (w: number, h: number, out: number) => (u: number, s: number) => { const [x, y] = arch(s, w, h); return onFront(u * x, y, out); };
  piece(inner(AW - 0.025, AH - 0.035, 0.008), [-1, 1, 12], [0, 1.1, 14], INNER);
  piece(inner(0.44, 0.9, 0.012), [-1, 1, 8], [0.02, 0.58, 5], NET);
  const zip = inner(0.52, 0.98, 0.014);
  tube(cloth, [...steps(0.97, 0.03, 10).map((s) => zip(-1, s)), ...steps(0.03, 0.97, 10).map((s) => zip(1, s))], 0.006, DARK, 40);
  gear.push(paint(new THREE.BoxGeometry(1.16, 0.12, 0.36).translate(0, -0.038, MID + B + 0.13), 0x4b5350));
  return { cloth: mergeGeometries(cloth, false)!, gear: mergeGeometries(gear, false)! };
}

/** a tin box with the stove, its pot and two mugs on it, and two stools; the flame apart */
export function kitchenGeometry() {
  const g: THREE.BufferGeometry[] = [];
  g.push(box(0.62, 0.36, 0.38, 0, 0.17, 0, 0x4a5236), box(0.64, 0.03, 0.4, 0, 0.35, 0, 0x5b6444));
  g.push(can(0.06, 0.09, -0.12, 0.41, 0, 0x2f5fa8), can(0.02, 0.05, -0.12, 0.475, 0, 0xb8a060));
  for (let k = 0; k < 3; k++) { const a = k * 2.094; g.push(rod(V(-0.12, 0.48, 0), V(-0.12 + Math.cos(a) * 0.09, 0.53, Math.sin(a) * 0.09), 0.005, 0x9a9da0)); }
  g.push(can(0.1, 0.12, -0.12, 0.595, 0, 0xb4b8bc), can(0.104, 0.012, -0.12, 0.661, 0, 0xc8ccd0), can(0.012, 0.03, -0.12, 0.68, 0, 0x202020), rod(V(-0.22, 0.6, 0), V(-0.38, 0.63, 0.04), 0.009, 0x202020));
  g.push(can(0.035, 0.08, 0.14, 0.405, 0.08, 0xe9e4d8, 0.04), can(0.035, 0.08, 0.22, 0.405, -0.05, 0x2f5fa8, 0.04));
  for (const [x, z, a] of STOOLS) {
    const c = Math.cos(a), s = Math.sin(a), P = (px: number, y: number, pz: number) => V(x + px * c + pz * s, y, z - px * s + pz * c);
    g.push(paint(new THREE.BoxGeometry(0.4, 0.025, 0.34).rotateY(a).translate(x, 0.41, z), 0x3f5a78));
    for (const q of [-0.16, 0.16]) g.push(rod(P(-0.17, -0.05, q), P(0.17, 0.4, q), 0.012, 0x8f949a), rod(P(0.17, -0.05, q), P(-0.17, 0.4, q), 0.012, 0x8f949a));
  }
  return { solid: mergeGeometries(g, false)!, flame: paint(new THREE.CylinderGeometry(0.075, 0.03, 0.045, 12, 1, true).translate(-0.12, 0.51, 0), 0x3f86ff) };
}

/** y = 0 is the middle of its glass; it hangs by an arm reaching back (-x) to the rack, or stands without one */
export function lanternGeometry(arm = true) {
  const metal = 0x2c3a30, g = [can(0.055, 0.03, 0, -0.085, 0, metal), can(0.06, 0.02, 0, 0.075, 0, metal), can(0.05, 0.05, 0, 0.11, 0, metal, 0.02), rod(V(0, 0.13, 0), V(0, 0.22, 0), 0.006, metal)];
  if (arm) g.push(rod(V(0.02, 0.22, 0), V(-0.28, 0.22, 0), 0.012, metal));
  for (let k = 0; k < 4; k++) { const a = k * 1.571 + 0.78; g.push(rod(V(Math.cos(a) * 0.056, -0.08, Math.sin(a) * 0.056), V(Math.cos(a) * 0.056, 0.07, Math.sin(a) * 0.056), 0.004, metal)); }
  return { solid: mergeGeometries(g, false)!, glass: paint(new THREE.CylinderGeometry(0.042, 0.042, 0.13, 14), 0xffb468) };
}

/** what it hangs on where there is no roof rack: a pole in the ground, and an arm */
export function poleGeometry() {
  const h = 0x8f949a, x = -0.24;
  return mergeGeometries([rod(V(x, -LONE.high - 0.25, 0), V(x, 0.26, 0), 0.011, h), rod(V(x, 0.26, 0), V(x + 0.06, 0.31, 0), 0.009, h), rod(V(x + 0.06, 0.31, 0), V(0, 0.31, 0), 0.009, h), rod(V(0, 0.31, 0), V(0, 0.21, 0), 0.006, h)], false)!;
}

// --- the camp --------------------------------------------------------------------------------------------
export class Camp {
  readonly group = new THREE.Group();
  state: State = 'off';
  private tent = new THREE.Group();
  private kitchen = new THREE.Group();
  private lantern = new THREE.Group();
  /** the arm it hangs by from the jeep's rack, or not (it stands) */
  private hung!: THREE.Mesh;
  private stood!: THREE.Mesh;
  private pole!: THREE.Mesh;
  private glow = { value: new THREE.Color(0, 0, 0) };
  private flame = new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide });
  private glass = new THREE.MeshBasicMaterial({ vertexColors: true });
  /** the tent goes up and comes down; the jeep's lamps go out, then the lantern comes up, and back; the lantern's light */
  private up = 0;
  private dark = 0;
  private lamp = 0;
  /** a home's door: how far open; which side the camp is on; whether it is not all put away yet */
  private door = 0;
  private side = 1;
  private out = false;
  private spot: Spot | null = null;
  /** you came on foot: what you drive stays as it is, and so do you (until the camera is back with you) */
  afoot = false;
  /** you are up and about in it, and see it through your own eyes. Else you look at it from outside */
  about = false;
  /** the fire, and whether there was a place for one */
  readonly fire: CampFire;
  private hearth = false;
  /** which way from it the spare wood lies (rad); how high it burns, as the others know it (Camped.flame) */
  private wood = 0;
  private high = 0;
  /** what stands in your way in it: x, z, cos and sin of how it is turned, half its width and half its depth (m) */
  private solid: number[] = [];
  private stools: THREE.Vector3[] = [];
  /** where you stand to get into the tent, or into the van */
  private door0 = V(0, 0, 0);
  /** what F does where you are now; how long you have been up, and stood still (s); the evening is to go by quickly after all */
  private hand: 'light' | 'wood' | 'door' | null = null;
  private upFor = 0;
  private idle = 0;
  private hurry = false;
  /** you are still walking about and it is packed from outside: into what you drive (main.ts) */
  drive: (() => void) | null = null;
  /** a piece of wood has come down in the fire (main.ts: its sound) */
  thud: (() => void) | null = null;
  /** how far you have gone from the lantern: then the one lamp there is, is your head torch again (0..1) */
  private gone = 0;
  /** a gift at your feet (the New Year party): F opens it first (main.ts) */
  gift = false;
  /** does something of somebody else stand so near there? (together.ts) */
  taken: ((x: number, z: number, r: number) => boolean) | null = null;
  /** under a roof, where no tent goes up (main.ts) */
  indoors = false;
  /** on foot: what F would do here (main.ts writes it, beside what X does) */
  offer: string | null = null;
  /** the way you looked when you pitched it */
  private way = 0;
  private rolled = false;
  private still = 0;
  private asked = false;
  private good = false;
  private offered: string | null | undefined;
  private since = 0;
  /** how long the camp has stood (s) */
  private age = 0;
  // the camera: the way it looks, where to, how fast it is turning, and what for
  private az = 0;
  private goal = 0;
  private turn = 0;
  private view = '';
  private pitch = 0;
  /** how near it comes (1: as far off as ever), and is to come */
  private near = 1;
  private nearer = 1;
  private mid = V(0, 0, 0);
  private pos = V(0, 0, 0);
  private at = V(0, 0, 0);
  private borrowed = false;
  private warm = 4;
  /** the fireworks at the New Year party, for whoever camps up there (main.ts) */
  midnight: Pick<Midnight, 'here' | 'awaited' | 'watched' | 'soon'> | null = null;
  private show = false;
  private nr = makeNearest();
  private g: Ground = { h: 0, road: false, water: 0, dirt: 0 };

  constructor(private L: Layout, private T: Terrain, private world: World, private colliders: Colliders, private scatter: Pick<Scatter, 'clear' | 'tidy'>,
    /** what you drive (main.ts changes it) */
    public jeep: Ride, private day: Clock, private chase: Pick<ChaseCam, 'stage'>, private hud: Pick<Hud, 'message' | 'prompt' | 'camped'>, few = false) {
    const plain = new THREE.MeshLambertMaterial({ vertexColors: true });
    const add = (to: THREE.Object3D, geo: THREE.BufferGeometry, mat: THREE.Material, shadow = true): THREE.Mesh => {
      const m = new THREE.Mesh(geo, mat);
      m.castShadow = m.receiveShadow = shadow;
      m.frustumCulled = false;
      to.add(m);
      return m;
    };
    const t = tentGeometry(), k = kitchenGeometry(), l = lanternGeometry();
    add(this.tent, t.cloth, tentCloth(this.glow, THREE.DoubleSide));
    add(this.tent, t.gear, plain);
    add(this.kitchen, k.solid, plain);
    add(this.kitchen, k.flame, this.flame, false);
    this.hung = add(this.lantern, l.solid, plain);
    this.stood = add(this.lantern, lanternGeometry(false).solid, plain);
    this.pole = add(this.lantern, poleGeometry(), plain);
    add(this.lantern, l.glass, this.glass, false);
    this.fire = new CampFire(plain, few);
    this.group.add(this.tent, this.kitchen, this.lantern, this.fire.group);
    // (drawn for the first few frames, deep under the ground, so that its shaders are ready before they are wanted)
    this.group.position.copy(jeep.pos).y -= 60;
  }

  /** camped: the jeep stands, and the keys that would move it or the time do nothing */
  get on() { return this.state !== 'off'; }
  /** the engine is off */
  get quiet() { return this.on; }
  /** all is put away again */
  get packed() { return !this.on && this.dark === 0 && this.up === 0 && !this.out; }
  /** how much of the jeep's own lamps is left */
  get headlamps() { return Math.max(1 - smoothstep(this.dark, 0, 0.5), smoothstep(this.gone, 0.5, 1)); }

  /** the camp has a home for a tent */
  private get home() { return this.spot?.lone ? undefined : this.jeep.kind.home; }
  /** how far off the camera stands */
  private get back() { return this.spot?.lone ? LONE.back : this.home ? HOME.back : BACK; }

  /** the camera is still on its way between your eyes and the view from outside, or may be */
  get gliding() { return this.on || this.since < 2.4; }
  /** something of it still stands; and its fire throws light (or else that of somebody else may: together/camps.ts) */
  get stands() { return this.on || this.up > 0; }
  get warms() { return this.hearth && this.up > 0 && (this.fire.flame > 0.01 || this.fire.ember > 0.01); }
  /** what the others need to know of it (together/camped.ts), or null: it is packed up */
  get shown(): Camped | null {
    const { spot: s, stools: [p, q], fire: { at, flame, ember } } = this;
    if (!this.on || !s || !p) return null;
    // (it flares up and dies down all the time: only when it is more than that)
    const high = flame < 0.02 ? (ember > 0.05 ? 1 : 0) : 2 + Math.min(1, flame) * (HIGHEST - 2);
    if (high < 2 || this.high < 2 || Math.abs(high - this.high) > 0.75) this.high = Math.round(high);
    const steps = (x: number, a: number, b: number) => Math.round((x - (a + b) / 2) / STRIDE);
    return {
      lone: !!s.lone, side: s.side, x: s.x, z: s.z, yaw: s.yaw,
      fire: this.hearth ? { a: steps(at.x, p.x, q.x), b: steps(at.z, p.z, q.z), pile: Math.round((this.wood / Math.PI) * 6) } : null,
      flame: this.hearth ? this.high : 0, lamp: this.lamp > 0.5,
    };
  }
  /** how loud the fire is (0..1) */
  get crackle() { return this.hearth ? this.fire.loud * this.up : 0; }
  /** something in it is at hand, for F */
  get busy() { return this.about && this.hand !== null; }

  /** what of it is in the way of somebody r round (walker.ts) */
  push(x: number, z: number, r: number, fn: (nx: number, nz: number, pen: number) => void) {
    if (!this.on) return;
    const q = this.solid;
    for (let i = 0; i < q.length; i += 6) out(q[i], q[i + 1], q[i + 2], q[i + 3], q[i + 4], q[i + 5], x, z, r, fn);
    if (this.hearth) out(this.fire.at.x, this.fire.at.z, 1, 0, 0, 0, x, z, r + FIRE_ROUND, fn);
  }

  /** a walking key: on your feet in it. Where you stood if you came on foot, else by the fire. False if that can't be now */
  rise(you: Walker) {
    if (!this.on || this.about || this.state === 'sleep') return false;
    if (!you.on || !this.within(you.pos, NEAR * 2)) {
      const to = this.hearth ? this.fire.at : this.kitchen.position, spots: THREE.Vector3[] = [];
      // (from the side the camera is on, if there is room)
      for (const r of [1.9, 1.65, 2.3]) for (let k = 0; k < 16; k++) { const a = this.az + Math.PI + ((k & 1 ? -1 : 1) * ((k + 1) >> 1) * Math.PI) / 8; spots.push(V(to.x + Math.sin(a) * r, this.kitchen.position.y, to.z + Math.cos(a) * r)); }
      if (!you.rise(this.jeep, spots, V(to.x, to.y + 0.4, to.z))) { this.hud.message('There is no room to walk about here'); return false; }
    }
    if (!this.afoot) this.jeep.sleep(true); // (you are not to be seen on a stool as well)
    this.about = true;
    this.upFor = this.idle = 0;
    this.chase.stage(null);
    this.hud.camped(true, true);
    if (!this.hearth) this.hud.message('No good place for a fire here');
    return true;
  }

  /** R: seen from outside again */
  outside() {
    if (!this.about) return;
    this.about = false; this.hand = null;
    if (!this.afoot) this.jeep.sleep(false);
    this.hud.camped(true);
  }

  /** not yet out of it */
  holds(p: THREE.Vector3) { return this.within(p, NEAR); }
  private within(p: THREE.Vector3, d: number) { return Math.hypot(p.x - this.mid.x, p.z - this.mid.z) < d; }

  /** F: whatever comes next, or, while you are up, whatever is at hand. foot: you, if you are not in what you drive; way: the way you look */
  press(foot: Foot | null = null, way = foot?.yaw ?? this.jeep.yaw) {
    if (this.state === 'off') {
      if (!this.packed) return; // (the last one is still coming down)
      if (!foot && this.jeep.speed > 0.5) return this.hud.message('Stop first, then camp');
      if (this.show) return this.hud.message('Camp when the fireworks are over');
      const s = this.find(foot, way);
      if (typeof s === 'string') return this.hud.message(s);
      this.way = way;
      this.pitchAt(s, foot && foot.pos);
    } else if (this.about && foot) {
      if (this.hand === 'wood') {
        this.fire.feed(_v.set(foot.pos.x + Math.sin(foot.yaw) * 0.45, foot.pos.y + (foot.sits ? 0.75 : 1.05), foot.pos.z + Math.cos(foot.yaw) * 0.45));
        if (!this.fire.spare) this.hud.message('That was the last of the wood');
      } else if (this.hand === 'door') this.next();
    } else this.next();
  }

  private next() {
    if (this.state === 'day') {
      this.go('evening');
      this.day.held = true;
      this.day.runTo(NIGHT);
    } else if (this.state === 'stars') {
      // (up there nobody sleeps through midnight)
      if (this.midnight?.soon() || this.show) return;
      this.outside();
      this.go('sleep');
      if (!this.afoot) this.jeep.sleep(true);
      this.day.runTo(SUNRISE, 0.2);
    } else if (this.state === 'morning') this.pack();
    else if (this.state === 'evening') this.hurry = true;
  }

  /** X: the tent comes down, whatever the hour (not while you sleep in it), and the fire goes out. If you are up, you stay on foot */
  pack() {
    if (!this.on || this.state === 'sleep') return;
    // (the evening was running on for the camp: it stops where it is)
    if (this.state === 'evening' && this.day.sliding) this.day.runTo(this.day.time + 0.02);
    this.go('off');
    this.day.held = false;
    const stay = this.about;
    this.about = false; this.hand = null;
    this.colliders.seats.loose.length = 0;
    if (!this.afoot) { this.jeep.ready(); if (stay) this.jeep.leave(true); else this.drive?.(); }
    this.still = 0; this.asked = false; this.offered = undefined; this.offer = null;
    this.chase.stage(null);
    this.hud.camped(false);
  }

  private go(s: State) { this.state = s; this.since = 0; this.hurry = false; }

  private pitchAt(s: Spot, you: THREE.Vector3 | null) {
    const foot = !!you;
    const { jeep, tent, kitchen, lantern, day } = this, c = Math.cos(jeep.yaw), sn = Math.sin(jeep.yaw), late = day.time >= FROM && day.time < DAWN;
    this.go(late ? 'evening' : 'day');
    day.held = late;
    if (late && day.time < NIGHT) day.runTo(NIGHT);
    this.afoot = foot;
    this.spot = s;
    this.age = 0;
    this.view = ''; this.turn = 0;
    this.group.position.set(0, 0, 0);
    tent.position.set(s.x, s.y, s.z);
    tent.visible = !this.home;
    this.side = s.side;
    tent.quaternion.setFromUnitVectors(V(0, 1, 0), s.normal).multiply(new THREE.Quaternion().setFromAxisAngle(V(0, 1, 0), s.yaw));
    this.pole.visible = !!s.lone;
    this.hud.camped(true);
    if (s.lone) {
      const [x, z] = this.beside(s, LONE.kit), [px, pz] = this.beside(s, LONE.pole);
      for (const [a, b, r] of [[s.x, s.z, 1.6], [x, z, 0.8], [px, pz, 0.1]]) this.scatter.tidy(a, b, r, LOOSE);
      kitchen.position.set(x, this.T.groundAt(x, z) + 0.01, z);
      kitchen.rotation.y = s.yaw + 0.5 * s.side;
      lantern.position.set(px, this.T.groundAt(px, pz) + LONE.high, pz);
      lantern.rotation.set(0, s.yaw + (s.side > 0 ? 0 : Math.PI), 0);
      this.hung.visible = false; this.stood.visible = true;
      this.seat(foot);
      this.mid.addVectors(tent.position, kitchen.position).multiplyScalar(0.5);
      // (a crop would hide the kitchen too)
      if (this.T.inField(s.x, s.z)) uBare.value.set(this.mid.x, this.mid.z, 3.6); else uBare.value.set(s.x, s.z, 1.75);
      return this.furnish(s, you);
    }
    if (!this.home) uBare.value.set(s.x, s.z, 1.75);
    // the kitchen between the tent and the jeep, toward the jeep's nose
    const kit = jeep.kind.home?.kitchen ?? KIT, x = jeep.pos.x + kit[0] * s.side * c + kit[1] * sn, z = jeep.pos.z - kit[0] * s.side * sn + kit[1] * c;
    kitchen.position.set(x, this.T.groundAt(x, z) + 0.01, z);
    kitchen.rotation.y = jeep.yaw + 0.35 * s.side;
    this.seat(false);
    // and the lantern on the roof rack, or on top of the bags, or under the awning
    jeep.group.updateWorldMatrix(true, false);
    const stands = jeep.kind.lantern;
    this.hung.visible = !stands; this.stood.visible = !!stands;
    jeep.group.localToWorld(stands ? lantern.position.set(...this.hook(s.side)) : lantern.position.set(1.08 * s.side, 2.0, -0.35));
    lantern.quaternion.copy(jeep.group.quaternion).multiply(new THREE.Quaternion().setFromAxisAngle(V(0, 1, 0), s.side > 0 ? 0 : Math.PI));
    this.mid.set((jeep.pos.x + s.x) / 2, (jeep.pos.y + s.y) / 2, (jeep.pos.z + s.z) / 2);
    this.furnish(s, you);
  }

  /** the stools; and one who rides on the outside goes over to one of them, unless he came on foot */
  private seat(foot: boolean) {
    const { kitchen } = this;
    kitchen.scale.setScalar(1);
    kitchen.updateWorldMatrix(true, false);
    this.stools = STOOLS.map(([x, z]) => kitchen.localToWorld(V(x, 0, z)));
    if (!foot) this.jeep.rest(this.stools.map((p) => p.clone()), kitchen.localToWorld(V(-0.12, 0, 0)));
  }

  /** what is there for somebody who walks about in it: the fire, the seats, and what stands in the way */
  private furnish(s: Spot, you: THREE.Vector3 | null) {
    const { jeep, kitchen, home, solid, fire, stools } = this, at = this.fireplace(s, you), c = Math.cos(s.yaw), sn = Math.sin(s.yaw);
    solid.length = 0;
    const block = (x: number, z: number, yaw: number, w: number, d: number) => { solid.push(x, z, Math.cos(yaw), Math.sin(yaw), w, d); };
    if (home) {
      const jc = Math.cos(jeep.yaw), js = Math.sin(jeep.yaw), of = (x: number, z: number) => [jeep.pos.x + x * jc + z * js, jeep.pos.z - x * js + z * jc];
      for (const z of LEGS.slice(1)) { const [x, y] = of(LEGS[0] * s.side, z); block(x, y, jeep.yaw, 0.03, 0.03); }
      const [x, z] = of((jeep.kind.whole.half[0] + 0.55) * s.side, 0.05);
      this.door0.set(x, jeep.pos.y, z);
    } else {
      // (the dome, and the porch before it)
      block(s.x - 0.17 * sn, s.z - 0.17 * c, s.yaw, TW, 1.17);
      block(s.x + 1.2 * sn, s.z + 1.2 * c, s.yaw, 0.45, 0.24);
      this.door0.set(s.x + 1.85 * sn, s.y, s.z + 1.85 * c);
    }
    block(kitchen.position.x, kitchen.position.z, kitchen.rotation.y, 0.33, 0.21);
    stools.forEach((p, i) => block(p.x, p.z, kitchen.rotation.y + STOOLS[i][2], 0.2, 0.17));
    if (s.lone) { const [x, z] = this.beside(s, LONE.pole), y = this.lantern.rotation.y; block(x - 0.24 * Math.cos(y), z + 0.24 * Math.sin(y), 0, 0.02, 0.02); }
    this.hearth = !!at;
    fire.group.visible = !!at;
    if (at) {
      const px = at.x + Math.cos(at.pile) * PILE, pz = at.z - Math.sin(at.pile) * PILE;
      this.scatter.tidy(at.x, at.z, 0.6, LOOSE); this.scatter.tidy(px, pz, 0.35, LOOSE);
      fire.build(at.x, at.y, at.z, at.normal, at.pile);
      this.wood = at.pile;
      block(px, pz, at.pile, 0.18, 0.22);
      // (in a field all round it, or it would burn behind the crop)
      uHearth.value.set(lerp(at.x, px, 0.4), lerp(at.z, pz, 0.4), this.T.inField(at.x, at.z) ? 2.2 : 0.95);
    }
    const loose = this.colliders.seats.loose;
    loose.length = 0;
    for (const p of stools) loose.push(p.x, p.y + 0.42, p.z, 0, 0, at ? Math.atan2(at.x - p.x, at.z - p.z) : NaN);
  }

  /** a place for the fire: before the stools, rather toward the sunset, well off the tent and all that burns, on level ground. And which way
   *  from it the wood lies (rad, as rotation.y). Or none */
  private fireplace(s: Spot, you: THREE.Vector3 | null) {
    const { kitchen, jeep, stools, home, scatter } = this, [near, best0, far, most] = WARMTH, c = Math.cos(s.yaw), sn = Math.sin(s.yaw), jc = Math.cos(jeep.yaw), js = Math.sin(jeep.yaw);
    const mx = (stools[0].x + stools[1].x) / 2, mz = (stools[0].z + stools[1].z) / 2, off = (x: number, z: number, p: { x: number; z: number }) => Math.hypot(x - p.x, z - p.z);
    const [polex, polez] = this.beside(s, LONE.pole), porch = V(s.x + 1.2 * sn, 0, s.z + 1.2 * c);
    /** how near something r round may come to the tent, or to the awning's cloth and its cords (m, from their edge) */
    const clearOf = (x: number, z: number, tent: number, awning: number) => {
      if (!home) return off(x, z, s) > 1.4 + tent && off(x, z, porch) > 0.2 + tent;
      const u = ((x - jeep.pos.x) * jc - (z - jeep.pos.z) * js) * s.side, v = (x - jeep.pos.x) * js + (z - jeep.pos.z) * jc;
      return u > LEGS[0] + awning || v < LEGS[1] - awning || v > LEGS[2] + awning || u < 0;
    };
    let best: { x: number; z: number; y: number; normal: THREE.Vector3; pile: number } | null = null, least = 1e9;
    for (let a = -16; a <= 16; a++) for (let b = -16; b <= 16; b++) {
      const x = mx + a * 0.2, z = mz + b * 0.2, d = [off(x, z, stools[0]), off(x, z, stools[1])].sort((p, q) => p - q);
      if (d[0] < near || d[0] > far || d[1] > most || off(x, z, kitchen.position) < 1 || (you && off(x, z, you) < 1.1) || (s.lone && off(x, z, V(polex, 0, polez)) < 0.8) || !clearOf(x, z, 1.2, 0.75)) continue;
      const l = off(x, z, { x: mx, z: mz }) || 1;
      let cost = Math.abs(d[0] - best0) * 0.5 + Math.max(0, d[1] - 1.7) * 0.6 + 0.35 * (1 - ((x - mx) * Math.sin(WEST) + (z - mz) * Math.cos(WEST)) / l);
      if (cost >= least || this.byRoad(x, z, 0.8) || !this.empty(x, z, 0.8, 0.5, LOOSE) || !this.apart(x, z, 1.25)) continue;
      const u = this.under(x, z, 0.5);
      if (!u || u.slope > 0.42 || u.off > 0.14 || Math.abs(u.y - kitchen.position.y) > 0.9) continue;
      cost += u.slope * 2 + u.off * 5 + (scatter.clear(x, z, 0.5, 0.25) ? 0 : 0.2);
      if (cost >= least) continue;
      // the wood: where it is in nobody's way
      let pile = NaN, worst = 1e9;
      for (let k = 0; k < 12; k++) {
        const w = (k / 12) * Math.PI * 2, px = x + Math.cos(w) * PILE, pz = z - Math.sin(w) * PILE, free = Math.min(off(px, pz, stools[0]), off(px, pz, stools[1])), box = off(px, pz, kitchen.position);
        if (free < 0.75 || box < 0.75 || (you && off(px, pz, you) < 0.7) || (s.lone && off(px, pz, V(polex, 0, polez)) < 0.45) || !clearOf(px, pz, 0.55, 0.3) || !this.empty(px, pz, 0.45, 0.25, LOOSE)) continue;
        if (Math.abs(this.T.groundAt(px, pz) - (u.y - (u.normal.x * (px - x) + u.normal.z * (pz - z)) / u.normal.y)) > 0.09) continue;
        const bad = Math.abs(free - 1.1) + 0.3 * Math.abs(box - 1.3);
        if (bad < worst) { worst = bad; pile = w; }
      }
      if (Number.isNaN(pile)) continue;
      least = cost;
      best = { x, z, y: u.y, normal: u.normal, pile };
    }
    return best;
  }

  /** a place beside a tent that stands by itself: so far across, on the side of its kitchen, and out in front */
  private beside(s: Spot, [across, out]: readonly number[]) {
    const c = Math.cos(s.yaw), sn = Math.sin(s.yaw);
    return [s.x + s.side * across * c + out * sn, s.z - s.side * across * sn + out * c];
  }

  /** what you pitch it round, for the camera on its way there and back */
  get centre() { return this.mid; }

  /** where the lantern stands, or hangs under the awning (in the vehicle's own frame) */
  private hook(side: number): [number, number, number] { const [x, y, z] = this.jeep.kind.lantern!; return [x * side, y, z]; }

  /** a place for the tent, or why there is none: beside what you drive, or by itself as near as it fits */
  find(foot: Foot | null = null, way = foot?.yaw ?? this.jeep.yaw): Spot | string {
    const { jeep } = this;
    if (this.indoors) return 'Go outside first, then camp';
    if (foot) return this.byItself(foot.pos, way, LONE.foot);
    if (jeep.down) return byTouch(jeep.words.first ?? 'Turn it back up first: press R');
    if (jeep.phys.afloat > 0.05) return 'You can\'t camp in the water';
    return this.byTheJeep() ?? this.byItself(jeep.pos, way, LONE.jeep);
  }

  /** the ground under a tent r round: the flat sheet that fits it best, and how far the ground leaves it; or what is wrong with it */
  private under(x: number, z: number, R: number) {
    const { L, T, world, g, nr } = this, h: number[] = [];
    let sum = 0, gx = 0, gz = 0;
    for (let k = 0; k < 8; k++) {
      const px = x + Math.cos(k * 0.7854) * R, pz = z + Math.sin(k * 0.7854) * R, y = T.groundAt(px, pz);
      h.push(y); sum += y / 8;
      gx += (y * Math.cos(k * 0.7854)) / (4 * R); gz += (y * Math.sin(k * 0.7854)) / (4 * R);
      if (world.ground(px, pz, g).water > 0) return null;
    }
    // (not where the lake's waves run up either)
    if (Math.abs(sum - L.lakeLevel) < 0.35 && L.lake.nearest(x, z, L.lakeHalfWidth + 40, nr)) return null;
    let off = Math.abs(T.groundAt(x, z) - sum);
    for (let k = 0; k < 8; k++) off = Math.max(off, Math.abs(h[k] - sum - R * (gx * Math.cos(k * 0.7854) + gz * Math.sin(k * 0.7854))));
    return { y: sum, off, slope: Math.hypot(gx, gz), normal: V(-gx, 1, -gz).normalize() };
  }

  /** is it on a road, or nearer to one than this? */
  private byRoad(x: number, z: number, r: number) { return this.L.roads.nearest(x, z, 14, this.nr) && this.nr.d < ROAD_HALF + r; }
  /** is it further than r from what you drive? */
  private apart(x: number, z: number, r: number) {
    const { jeep } = this, { mid: [mx, , mz], half: [hx, , hz] } = jeep.kind.whole, c = Math.cos(jeep.yaw), s = Math.sin(jeep.yaw), dx = x - jeep.pos.x, dz = z - jeep.pos.z;
    return Math.hypot(Math.max(0, Math.abs(dx * c - dz * s - mx) - hx), Math.max(0, Math.abs(dx * s + dz * c - mz) - hz)) > r;
  }
  /** does nothing stand there, what you drive neither? */
  private empty(x: number, z: number, r: number, stones: number, tall = 0.3) { return this.apart(x, z, r) && this.colliders.free(x, z, r) && this.scatter.clear(x, z, stones, tall) && !this.taken?.(x, z, r); }

  /** a place where it stands by itself, its door toward you: straight ahead if it can, else round about, and the more level the better */
  private byItself(from: THREE.Vector3, way: number, dists: number[]): Spot | string {
    const { T, world, g } = this, no = { steep: 0, wet: 0, road: 0, full: 0 };
    let best: Spot | null = null, least = 1e9;
    for (const d of dists) for (let k = 0; k < 16; k++) {
      const turn = ((k & 1 ? -1 : 1) * ((k + 1) >> 1) * Math.PI) / 8, a = way + turn, x = from.x + Math.sin(a) * d, z = from.z + Math.cos(a) * d;
      const far = (d - dists[0]) * 0.22 + Math.abs(turn) * 0.35;
      if (far >= least) continue;
      if (this.byRoad(x, z, 1.5)) { no.road++; continue; }
      if (!this.empty(x, z, 1.9, 1.6, LOOSE)) { no.full++; continue; }
      const u = this.under(x, z, 1.7);
      if (!u) { no.wet++; continue; }
      if (u.slope > STEEP || u.off > ROUGH || Math.abs(u.y - from.y) > 1.6 + 0.5 * d) { no.steep++; continue; }
      // (rather where no stones have to go first)
      const cost = far + u.slope * 4 + u.off * 6 + (this.scatter.clear(x, z, 1.6, 0.3) ? 0 : 0.8);
      if (cost >= least) continue;
      // (on rough ground it stands a little lower, so that no daylight comes in under it)
      const s: Spot = { x, z, y: u.y - 0.02 - Math.max(0, u.off - 0.1), side: 1, yaw: a + Math.PI + 0.25, normal: u.normal, lone: true };
      const kit = [1, -1].some((side) => {
        s.side = side; s.yaw = a + Math.PI + 0.25 * side;
        const [kx, kz] = this.beside(s, LONE.kit), [px, pz] = this.beside(s, LONE.pole);
        return !this.byRoad(kx, kz, 0.9) && this.empty(kx, kz, 0.9, 0.8, LOOSE) && this.empty(px, pz, 0.15, 0.1, LOOSE) && Math.abs(T.groundAt(kx, kz) - u.y) < 1.1 && !(world.ground(kx, kz, g).water > 0) && Math.hypot(kx - from.x, kz - from.z) > 1.7;
      });
      if (!kit) { no.full++; continue; }
      least = cost;
      best = s;
    }
    if (best) return best;
    if (!this.byRoad(from.x, from.z, 0.5) && no.steep + no.wet + no.full) no.road = 0;
    const why = (Object.keys(no) as (keyof typeof no)[]).sort((a, b) => no[b] - no[a])[0];
    return { steep: 'The ground is too steep or rough for the tent here', wet: 'Too wet for the tent here', road: 'Not on the road. A little to the side, then camp', full: 'No room for the tent here' }[why];
  }

  /** a place right beside the jeep, or none */
  private byTheJeep(): Spot | null {
    const { T, jeep, world, g } = this, j = jeep.pos, c = Math.cos(jeep.yaw), sn = Math.sin(jeep.yaw);
    if (world.ground(j.x, j.z, g).water > 0.05 || this.byRoad(j.x, j.z, jeep.kind.home ? 1.9 : 1.4) || jeep.phys.up.y < 0.96) return null;
    let best: Spot | null = null, least = 1e9;
    // (an awning is always at the same place beside the van, and needs less room than a tent with its cords)
    const home = jeep.kind.home, kit = home?.kitchen ?? KIT, outs = home ? [home.awning[0]] : [4.15, 5], alongs = home ? [home.awning[1]] : [-0.5, 0.7, -1.7, 1.9], level = home ? HOME.level : LEVEL, bumpy = home ? HOME.bumpy : BUMPY;
    for (const side of [1, -1]) {
      const kx = j.x + side * kit[0] * c + kit[1] * sn, kz = j.z - side * kit[0] * sn + kit[1] * c, room = this.colliders.free(kx, kz, 0.9) && this.scatter.clear(kx, kz, 0.8, 0.3) && !this.taken?.(kx, kz, 0.9);
      for (const out of outs) for (const along of alongs) {
        const x = j.x + side * out * c + along * sn, z = j.z - side * out * sn + along * c;
        if (!room || this.byRoad(x, z, home ? 2.2 : 3.2) || (T.inField(x, z) && !home) || !this.colliders.free(x, z, home ? 1.5 : 2) || !this.scatter.clear(x, z, home ? 1.4 : 1.7, 0.3) || this.taken?.(x, z, home ? 1.5 : 2)) continue;
        const u = this.under(x, z, home ? 1.3 : 1.7);
        if (!u || u.slope > level || u.off > bumpy) continue;
        // (the awning rather on the side the camera looks from at night)
        const cost = u.slope * 4 + u.off * 6 + (home ? 0.5 * side * (c * Math.sin(SOUTH) - sn * Math.cos(SOUTH)) : Math.abs(along) * 0.1 + (out - 4.15) * 0.25);
        if (cost >= least) continue;
        least = cost;
        best = { x, z, y: u.y - 0.02, side, yaw: Math.atan2(-side * c, side * sn) + 0.12, normal: u.normal };
      }
    }
    return best;
  }

  /** what F does where you are, while you are up */
  private reach(foot: Foot): typeof this.hand {
    if (this.gift) return null;
    const { fire, door0 } = this, p = foot.pos;
    /** how near it is (1: just), and better if you look that way */
    const near = (x: number, z: number, most: number) => {
      const dx = x - p.x, dz = z - p.z, d = Math.hypot(dx, dz);
      return d > most || Math.abs(p.y - this.kitchen.position.y) > 2 ? 9 : d / most + (foot.sits ? 0 : 0.6 * (1 - (dx * Math.sin(foot.yaw) + dz * Math.cos(foot.yaw)) / Math.max(d, 0.01)));
    };
    const f = this.hearth && (!fire.lit || fire.wants) ? near(fire.at.x, fire.at.z, AT_FIRE[foot.sits ? 1 : 0]) : 9;
    const d = foot.sits || (this.state === 'evening' && (this.hurry || !this.day.sliding || this.up < 1)) || this.show ? 9 : near(door0.x, door0.z, AT_DOOR);
    return f === 9 && d === 9 ? null : f <= d ? (fire.lit ? 'wood' : 'light') : 'door';
  }

  /** what the keys do where you are, while you are up: as little as can be, and next to nothing once you sit */
  private tell(foot: Foot) {
    const { hand, hud, state } = this, lines: [string, string][] = [], still = this.idle > 1.2 || this.upFor < 9;
    if (this.gift) lines.push(['Open the gift', 'F']);
    else if (hand) lines.push([hand === 'light' ? 'Hold to light the fire' : hand === 'wood' ? 'Put wood on the fire' : state === 'stars' ? (this.midnight?.awaited ? 'Stay up until midnight' : 'Sleep until sunrise') : state === 'morning' ? (this.home ? 'Pack up' : 'Pack up the tent') : 'Wait for the night', 'F']);
    if (foot.sits) { if (foot.hint) lines.push([foot.hint, 'C']); }
    else {
      if (foot.hint || this.stools.some((p) => Math.hypot(p.x - foot.pos.x, p.z - foot.pos.z) < AT_STOOL)) lines.push(['Sit down', 'C']);
      if (still) { lines.push(SEE); if (this.within(foot.pos, NEAR) && !(hand === 'door' && state === 'morning')) lines.push(PACK); }
    }
    const [first, ...then] = lines;
    if (first) hud.prompt(...first, ...then); else hud.prompt(null);
  }

  /** once a frame, before the camera (open: the game is on, and nothing else has hold of the jeep). t: the game's own time (s);
   *  foot: you, if you are on foot; hold: F is down */
  update(dt: number, open: boolean, t = 0, foot: Foot | null = null, hold = false) {
    const { jeep, day, hud } = this, e = eveningOf(day.time);
    if (this.warm > 0 && --this.warm === 0) this.group.traverse((o) => { o.frustumCulled = true; });
    this.since += dt;
    this.age += dt;
    if (jeep.speed > 5) this.rolled = true;
    if (!this.on && this.since > 2.4) this.afoot = false;

    // at the New Year party the evening goes on until midnight has been; everywhere else the stars stand still
    this.show = !!this.midnight?.watched(t);
    if (this.state === 'evening' || this.state === 'stars') day.held = !this.midnight?.awaited;
    // (while you are up, the sunset takes its time)
    if (this.state === 'evening' && day.sliding && !this.midnight?.here) day.runTo(NIGHT, this.about && !this.hurry && day.time > 1 && day.time < NIGHT ? SLOW : 0);
    const up = this.about && foot;
    if (up) {
      this.upFor += dt;
      this.idle = foot.speed < 0.1 ? this.idle + dt : 0;
      // (what you hold F for stays the same until you let go)
      if (!hold || this.hand !== 'light' || this.fire.lit) this.hand = this.reach(foot);
      this.tell(foot);
    }

    if (this.state === 'off') {
      // standing on a good spot: say so (by day only once you have been on the way: the first keys are on the screen till then)
      const late = day.time >= FROM && day.time < DAWN;
      this.still = open && !this.show && (foot ? foot.speed < 0.1 : jeep.speed < 0.3 && jeep.phys.contacts >= 3 && (late || this.rolled)) ? this.still + dt : 0;
      if (this.still === 0) this.asked = this.good = false;
      else if (this.still > (late && !foot ? 0.8 : 1.3) && !this.asked) { this.asked = true; const s = this.find(foot); this.good = typeof s !== 'string' && (!!foot || !s.lone); }
      const words = this.good ? (late ? 'Camp here for the night' : jeep.kind.home && !foot ? 'Camp here' : 'Pitch the tent here') : null;
      this.offer = foot ? words : null;
      // (only when it changes: the flat tyre has the same line to write on)
      if (foot) this.offered = undefined;
      else if (words !== this.offered) { this.offered = words; hud.prompt(words, 'F'); }
    } else if (this.state === 'day') {
      // (the day has gone by, or N has moved it on)
      if (!day.sliding && day.time >= NIGHT && day.time < DAWN) this.go('stars');
      else if (!up) hud.prompt('Wait for the night', 'F', WALK, PACK);
    } else if (this.state === 'evening') {
      if (!day.sliding && this.since > 4) this.go('stars');
      else if (!up) hud.prompt(day.sliding ? (day.time < 1.5 || day.time >= DAWN ? 'The day goes by…' : 'Night is falling…') : this.home ? 'Raising the roof…' : 'Pitching the tent…', '', WALK);
    } else if (this.state === 'stars') { if (!up) hud.prompt(this.show ? null : this.midnight?.awaited ? 'Stay up until midnight' : 'Sleep until sunrise', 'F', WALK, PACK); }
    else if (this.state === 'sleep') {
      if (!day.sliding) { day.held = false; this.go('morning'); if (!this.afoot) jeep.sleep(false); } else hud.prompt('Sleeping…');
    } else if (!up) hud.prompt(this.afoot ? 'Pack up the tent' : 'Pack up and drive on', 'F', WALK);

    const on = this.on, home = !!this.home;
    this.up = clamp(this.up + dt * (on ? (home ? 0.3 : 0.8) : home ? -1.1 : -1.6), 0, 1);
    this.door = clamp(this.door + dt * (home && on && this.state !== 'sleep' && this.up > 0.4 ? 0.8 : -1.1), 0, 1);
    this.dark = clamp(this.dark + dt * (on ? 0.7 : -1.4), 0, 1);
    const lit = this.state === 'day' || this.state === 'evening' || this.state === 'stars' ? smoothstep(e, 1.5, 2.6) : 0;
    this.lamp += (lit - this.lamp) * Math.min(1, dt * 1.6);
    this.group.visible = this.warm > 0 || this.up > 0 || this.dark > 0.5;
    if (this.up > 0) {
      // (the poles lift the cloth: it stands up out of a flat heap, a little too far, and settles)
      const u = this.up, k = u * u * (3 - 2 * u) + 0.05 * Math.sin(Math.PI * u) * u;
      this.tent.scale.set(lerp(1.12, 1, k), Math.max(0.03, k), lerp(0.94, 1, k));
      const s = smoothstep(u, 0.35, 0.8);
      this.kitchen.scale.setScalar(Math.max(0.001, s));
      this.lantern.scale.setScalar(Math.max(0.001, s));
      if (this.hearth) {
        this.fire.group.scale.setScalar(Math.max(0.001, s));
        const now = this.fire.update(dt, t, hold && this.hand === 'light' && on, this.state === 'sleep');
        if (now === 'caught') { this.hand = null; if (this.about) this.view = ''; } else if (now === 'fell') this.thud?.();
        this.fire.shine(on ? s : s * this.up);
      }
    } else if (!on) { uBare.value.z = uHearth.value.z = -1; if (this.hearth) { this.hearth = false; this.fire.dark(); } }
    this.gone = clamp(this.gone + (up && !this.within(foot.pos, 13) ? dt : -dt) / 0.8, 0, 1);
    this.light();
    if (on) this.look(dt);
  }

  private floor = (x: number, z: number) => this.T.groundAt(x, z);

  /** the lantern: its glass, the tent's glow, and the light it throws (call after the jeep's lamps are set) */
  private light() {
    const t = this.since, waver = 1 + 0.025 * Math.sin(t * 9.1) + 0.02 * Math.sin(t * 13.7 + 1), k = this.lamp * smoothstep(this.dark, 0.5, 1), cast = k * (1 - smoothstep(this.gone, 0, 0.5));
    this.glow.value.set(0xffb070).multiplyScalar(0.34 * k * waver);
    this.glass.color.setScalar(0.35 + 8 * k * waver);
    this.flame.color.setScalar(this.state === 'sleep' ? 0 : 2.6);
    if (this.dark > 0.5 && this.spot && this.gone < 0.5) {
      const s = this.spot.side;
      if (this.spot.lone) {
        // (its place is told in the jeep's own frame, wherever that stands)
        const g = this.jeep.group, [x, z] = this.beside(this.spot, [1.3, 1.6]), from = this.lantern.position;
        g.updateWorldMatrix(true, false);
        this.jeep.lend(g.worldToLocal(_v.copy(from)).toArray(), g.worldToLocal(_v.set(x, from.y - LONE.high, z)).toArray(), 1.25, 9 * cast * waver);
      } else if (this.home) this.jeep.lend(this.hook(s), [2.7 * s, 0, -0.6], 1.25, 11 * cast * waver);
      else this.jeep.lend(this.jeep.kind.lantern ? this.hook(s) : [1.12 * s, 2.0, -0.35], [3.3 * s, 0, 0.1], 1.2, 11 * cast * waver);
      this.borrowed = true;
    } else if (this.borrowed) { this.jeep.giveBack(); this.borrowed = false; }
    // (once more at the end, when all is shut)
    if (this.home && (this.up > 0 || this.door > 0 || this.out)) {
      this.out = this.up > 0 || this.door > 0;
      this.jeep.house(this.side, this.up, this.door, k * waver, this.floor);
    }
  }

  /** the camera: low behind the camp, toward the sunset, then the Milky Way, then the sunrise */
  private look(dt: number) {
    const t = this.day.time, view = this.show ? 'lake' : this.state === 'day' ? 'day' : this.state === 'morning' || (this.state === 'sleep' && t > 4.7) ? 'east' : this.state === 'evening' && (t < 3.2 || t >= DAWN) ? 'west' : 'south';
    if (view !== this.view) {
      this.goal = this.aim(view === 'west' ? WEST : view === 'east' ? EAST : view === 'lake' ? LAKE : view === 'day' ? this.way : SOUTH, view === 'lake' ? 4 : 1);
      if (!this.view) { this.az = this.goal; this.near = this.nearer; this.pitch = 0.1; }
      // (between the things of the New Year party there isn't always a way round: then straight there)
      else if (this.midnight?.here && !this.around()) { this.az = this.goal; this.near = this.nearer; this.turn = 0; }
      this.view = view;
    }
    this.turn += (clamp(wrap(this.goal - this.az) * 0.8, -0.34, 0.34) - this.turn) * Math.min(1, dt * 1.4);
    this.az = wrap(this.az + this.turn * dt);
    this.near += (this.nearer - this.near) * Math.min(1, dt * 0.6);
    const a = this.az + 0.09 * Math.sin(this.age * 0.07), { mid, pos, at, home } = this, tent = this.tent.position, j = this.spot?.lone ? this.kitchen.position : this.jeep.pos, back = this.back * this.near;
    pos.set(mid.x - Math.sin(a) * back, mid.y + (home ? HOME.eye : EYE), mid.z - Math.cos(a) * back);
    pos.y = Math.max(pos.y, this.T.groundAt(pos.x, pos.z) + 2);
    // up at the stars as far as keeps the foot of the tent and the jeep's wheels in the picture
    const down = Math.max(...[tent, j].map((p) => Math.atan2(pos.y - p.y + 0.1, Math.max(3, Math.hypot(p.x - pos.x, p.z - pos.z) - (home ? 3.2 : 1.9)))));
    const pitch = Math.min(view === 'south' ? 0.3 : view === 'lake' ? 0.16 : 0.12, Math.atan(HALF * 0.93) - down);
    this.pitch += (pitch - this.pitch) * Math.min(1, dt * 0.7);
    at.set(pos.x + Math.sin(a) * 60, pos.y + Math.tan(this.pitch) * 60, pos.z + Math.cos(a) * 60);
    if (!this.about) this.chase.stage(pos, at);
  }

  /** can the camera get to where it is going, or does something stand on its way round? */
  private around() {
    const { mid, goal, az } = this, d = wrap(goal - az), n = Math.ceil(Math.abs(d) / 0.07);
    for (let i = 1; i <= n; i++) {
      const a = az + (d * i) / n, back = this.back * lerp(this.near, this.nearer, i / n);
      if (!this.colliders.free(mid.x - Math.sin(a) * back, mid.z - Math.cos(a) * back, 1.3)) return false;
    }
    return true;
  }

  /** the best way to look near `want`: the tent in sight, nothing in front of it, and the sky not all mountain (strict: how much
   *  it is worth to look just that way). At the New Year party it may come nearer, so as not to look at the back of the tea tent */
  aim(want: number, strict = 1) {
    const { mid, T, jeep, home } = this, tent = this.tent.position, eye = home ? HOME.eye : EYE, party = !!this.midnight?.here, lone = !!this.spot?.lone, wide = lone ? 8 : 5;
    let best = want, least = 1e9;
    this.nearer = 1;
    for (const near of party ? [1, 0.8, 0.62] : lone ? [1, 0.8] : [1]) for (let k = -wide; k <= wide; k++) {
      const back = this.back * near, a = want + k * 0.2, sx = Math.sin(a), cz = Math.cos(a), x = mid.x - sx * back, z = mid.z - cz * back;
      let cost = Math.abs(k) * 0.2 * strict + (1 - near) * 2;
      if (party) for (const side of [-0.32, 0, 0.32]) {
        let cloth = false;
        for (let d = 0; d < back; d += 0.8) this.colliders.query(x + Math.sin(a + side) * d, z + Math.cos(a + side) * d, 0.3, (c) => { cloth ||= !!c.wheels; });
        if (cloth) cost += side ? 1.2 : 2.5;
      }
      // (by itself it may stand anywhere, among trees too: none of them before the tent or the kitchen, least of all close to the eye)
      if (lone) for (const p of [tent, this.kitchen.position]) for (let f = 0.05; f < 0.85; f += 0.09) if (!this.colliders.free(lerp(x, p.x, f), lerp(z, p.z, f), lerp(1.7, 0.4, f))) { cost += 1.3; break; }
      const y = Math.max(mid.y + eye, T.groundAt(x, z) + 2);
      if (y > mid.y + 5) cost += 1.5; // (up on a bank, looking down)
      if (!this.colliders.free(x, z, 1)) cost += 2;
      for (const f of [0.25, 0.5, 0.75]) if (T.groundAt(lerp(x, tent.x, f), lerp(z, tent.z, f)) > lerp(y, tent.y + 0.6, f)) cost += 1.5;
      // the jeep between the eye and the tent
      const dx = tent.x - x, dz = tent.z - z, l = Math.hypot(dx, dz), q = clamp(((jeep.pos.x - x) * dx + (jeep.pos.z - z) * dz) / (l * l), 0, 1);
      if (home) cost += 1.2 * smoothstep((sx * (tent.x - jeep.pos.x) + cz * (tent.z - jeep.pos.z)) / home.awning[0], -0.3, 0.5); // (it hides its awning from behind)
      else if (q < 0.95) cost += 1.4 * (1 - smoothstep(Math.hypot(x + dx * q - jeep.pos.x, z + dz * q - jeep.pos.z), 1.2, 2.8));
      // (with a fire burning, the tent not before the fire)
      if (this.hearth && this.fire.lit) {
        const fx = this.fire.at.x - x, fz = this.fire.at.z - z, f = clamp((dx * fx + dz * fz) / (fx * fx + fz * fz), 0, 1);
        if (f < 1) cost += 0.8 * (1 - smoothstep(Math.hypot(fx * f - dx, fz * f - dz), 1.1, 1.9));
      }
      let sky = 0;
      for (let r = 40; r < 5000; r *= 1.3) sky = Math.max(sky, (T.groundAt(x + sx * r, z + cz * r) - y) / r);
      cost += 2 * smoothstep(sky, 0.3, 0.6);
      if (cost < least) { least = cost; best = a; this.nearer = near; }
    }
    return best;
  }
}
