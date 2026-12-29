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
import { eveningOf } from './daytime';
import { makeNearest } from './polyline';

// A night out. From the golden hour until dawn, on dry and level ground off the road, E pitches the tent beside the
// jeep: the engine stops, the camera swings out toward the sunset and the evening runs on until the stars are out. There
// the clock waits for as long as you like to sit. E again, and the night goes by until sunrise; once more, and the tent
// is packed and the engine starts.
//
// The lantern on the roof rack is the jeep's own headlight, borrowed while the headlamps are out (Ride.lend).
//
// One that has a home in it (Kind.home: the camper van) needs no tent. What goes up is its own (Ride.house): the roof, and an
// awning beside it, with the kitchen and the lantern under that. All that is about the tent here is then about the awning.

const { clamp, lerp, smoothstep } = THREE.MathUtils;
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

/** the hours for it, in the clock's stages: from the golden hour until dawn is near */
export const FROM = 0.95, UNTIL = 4.7;
const NIGHT = 4, SUNRISE = 6;
/** how steep the ground under the tent may be, and how far (m) it may stand off a flat sheet */
const LEVEL = 0.15, BUMPY = 0.12;
/** which way the camera looks: at night the Milky Way's core, low in the south (night.ts); in the morning the sunrise; and at
 *  midnight at the New Year party the lake */
const SOUTH = Math.atan2(0.15, 1), EAST = Math.atan2(0.87, -0.5), LAKE = Math.atan2(0.79, -0.61);
/** the tent: half its width, its height, how far back from its middle it goes */
const TW = 1.05, TH = 1.38, TL = 1.32;
/** how far off the camera stands and how high, and half the height of what it sees (the camera's own stage view: 46 degrees) */
const BACK = 14.5, EYE = 2.05, HALF = Math.tan(THREE.MathUtils.degToRad(23));

/** the kitchen's place, from the jeep's middle: out to the tent's side, and forward */
const KIT = [2.15, 1.35];
/** its two stools, from the middle of the box, and how each is turned */
const STOOLS = [[0.95, 0.25, 0.5], [-0.35, 0.95, -0.4]] as const;
/** with a home: the camera a little further off and higher; and an awning can do with worse ground than a bed */
const HOME = { back: 17, eye: 2.3, level: 0.2, bumpy: 0.24 };

export interface Spot { x: number; z: number; y: number; yaw: number; side: number; normal: THREE.Vector3 }
type State = 'off' | 'evening' | 'stars' | 'sleep' | 'morning';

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
  private still = 0;
  private asked = false;
  private offered: boolean | null = null;
  private since = 0;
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

  constructor(private L: Layout, private T: Terrain, private world: World, private colliders: Colliders, private scatter: Pick<Scatter, 'clear'>,
    /** what you drive (main.ts changes it) */
    public jeep: Ride, private day: Clock, private chase: Pick<ChaseCam, 'stage'>, private hud: Pick<Hud, 'message' | 'prompt' | 'camped'>) {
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
    add(this.lantern, l.glass, this.glass, false);
    this.group.add(this.tent, this.kitchen, this.lantern);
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
  get headlamps() { return 1 - smoothstep(this.dark, 0, 0.5); }

  /** E: whatever comes next */
  press() {
    if (this.state === 'off') {
      const t = this.day.time;
      if (t < FROM || t >= 7) return this.hud.message('Too early to camp. Wait for the golden hour, or press N to move the time on', 4);
      if (t >= UNTIL) return this.hud.message('The night is nearly over. Camp again this evening', 4);
      if (this.jeep.speed > 0.5) return this.hud.message('Stop first, then camp');
      if (this.show) return this.hud.message('Camp when the fireworks are over');
      const s = this.find();
      if (typeof s === 'string') return this.hud.message(s);
      this.pitchAt(s);
    } else if (this.state === 'stars') {
      // (up there nobody sleeps through midnight)
      if (this.midnight?.soon() || this.show) return;
      this.go('sleep');
      this.jeep.sleep(true);
      this.day.runTo(SUNRISE, 0.2);
    } else if (this.state === 'morning') {
      this.go('off');
      this.jeep.ready();
      this.still = 0; this.spot = null; this.asked = false; this.offered = null;
      this.chase.stage(null);
      this.hud.camped(false);
    }
  }

  private go(s: State) { this.state = s; this.since = 0; }

  private pitchAt(s: Spot) {
    const { jeep, tent, kitchen, lantern } = this, c = Math.cos(jeep.yaw), sn = Math.sin(jeep.yaw);
    this.go('evening');
    this.day.held = true;
    if (this.day.time < NIGHT) this.day.runTo(NIGHT);
    this.group.position.set(0, 0, 0);
    tent.position.set(s.x, s.y, s.z);
    tent.visible = !jeep.kind.home;
    this.side = s.side;
    tent.quaternion.setFromUnitVectors(V(0, 1, 0), s.normal).multiply(new THREE.Quaternion().setFromAxisAngle(V(0, 1, 0), s.yaw));
    // the kitchen between the tent and the jeep, toward the jeep's nose
    const kit = jeep.kind.home?.kitchen ?? KIT, x = jeep.pos.x + kit[0] * s.side * c + kit[1] * sn, z = jeep.pos.z - kit[0] * s.side * sn + kit[1] * c;
    kitchen.position.set(x, this.T.groundAt(x, z) + 0.01, z);
    kitchen.rotation.y = jeep.yaw + 0.35 * s.side;
    // (one who rides on the outside goes over to a stool there)
    kitchen.scale.setScalar(1);
    kitchen.updateWorldMatrix(true, false);
    jeep.rest(STOOLS.map(([sx, sz]) => kitchen.localToWorld(V(sx, 0, sz))), kitchen.localToWorld(V(-0.12, 0, 0)));
    // and the lantern on the roof rack, or on top of the bags, or under the awning
    jeep.group.updateWorldMatrix(true, false);
    const stands = jeep.kind.lantern;
    this.hung.visible = !stands; this.stood.visible = !!stands;
    jeep.group.localToWorld(stands ? lantern.position.set(...this.hook(s.side)) : lantern.position.set(1.08 * s.side, 2.0, -0.35));
    lantern.quaternion.copy(jeep.group.quaternion).multiply(new THREE.Quaternion().setFromAxisAngle(V(0, 1, 0), s.side > 0 ? 0 : Math.PI));
    this.spot = s;
    this.mid.set((jeep.pos.x + s.x) / 2, (jeep.pos.y + s.y) / 2, (jeep.pos.z + s.z) / 2);
    this.view = ''; this.turn = 0;
    this.hud.camped(true);
  }

  /** where the lantern stands, or hangs under the awning (in the vehicle's own frame) */
  private hook(side: number): [number, number, number] { const [x, y, z] = this.jeep.kind.lantern!; return [x * side, y, z]; }

  /** a place for the tent beside the jeep, or why there is none */
  find(): Spot | string {
    const { L, T, jeep, world, g, nr } = this, j = jeep.pos, c = Math.cos(jeep.yaw), sn = Math.sin(jeep.yaw);
    if (jeep.words.first && jeep.down) return jeep.words.first;
    if (jeep.phys.afloat > 0.05 || world.ground(j.x, j.z, g).water > 0.05) return 'You can\'t camp in the water';
    if (L.roads.nearest(j.x, j.z, 14, nr) && nr.d < ROAD_HALF + (jeep.kind.home ? 1.9 : 1.4)) return 'Get off the road first, then camp';
    if (jeep.phys.up.y < 0.96) return 'Too steep to camp here';
    if (T.inField(j.x, j.z) || L.villages.some((v) => v.green && Math.hypot(v.x - j.x, v.z - j.z) < v.r * 1.6)) return 'These are the village\'s fields. Camp further on';
    const no = { steep: 0, wet: 0, near: 0, full: 0 };
    let best: Spot | null = null, least = 1e9;
    // (an awning is always at the same place beside the van, and needs less room than a tent with its cords)
    const home = jeep.kind.home, kit = home?.kitchen ?? KIT, outs = home ? [home.awning[0]] : [4.15, 5], alongs = home ? [home.awning[1]] : [-0.5, 0.7, -1.7, 1.9], level = home ? HOME.level : LEVEL, bumpy = home ? HOME.bumpy : BUMPY;
    for (const side of [1, -1]) {
      const kx = j.x + side * kit[0] * c + kit[1] * sn, kz = j.z - side * kit[0] * sn + kit[1] * c, room = this.colliders.free(kx, kz, 0.9) && this.scatter.clear(kx, kz, 0.8, 0.3);
      for (const out of outs) for (const along of alongs) {
        const x = j.x + side * out * c + along * sn, z = j.z - side * out * sn + along * c;
        if (L.roads.nearest(x, z, 14, nr) && nr.d < ROAD_HALF + (home ? 2.2 : 3.2)) { no.near++; continue; }
        if (!room || T.inField(x, z) || !this.colliders.free(x, z, home ? 1.5 : 2) || !this.scatter.clear(x, z, home ? 1.4 : 1.7, 0.3)) { no.full++; continue; }
        // the flat sheet that fits the ground there best, and how far the ground leaves it
        const R = home ? 1.3 : 1.7, h: number[] = [];
        let wet = false, sum = 0;
        for (let k = 0; k < 8; k++) {
          const px = x + Math.cos(k * 0.7854) * R, pz = z + Math.sin(k * 0.7854) * R, y = T.groundAt(px, pz);
          h.push(y); sum += y / 8;
          if (world.ground(px, pz, g).water > 0) wet = true;
        }
        let gx = 0, gz = 0;
        for (let k = 0; k < 8; k++) { gx += (h[k] * Math.cos(k * 0.7854)) / (4 * R); gz += (h[k] * Math.sin(k * 0.7854)) / (4 * R); }
        // (not where the lake's waves run up either)
        if (wet || (Math.abs(sum - L.lakeLevel) < 0.35 && L.lake.nearest(x, z, L.lakeHalfWidth + 40, nr))) { no.wet++; continue; }
        let off = Math.abs(T.groundAt(x, z) - sum);
        for (let k = 0; k < 8; k++) off = Math.max(off, Math.abs(h[k] - sum - R * (gx * Math.cos(k * 0.7854) + gz * Math.sin(k * 0.7854))));
        const slope = Math.hypot(gx, gz);
        if (slope > level || off > bumpy) { no.steep++; continue; }
        // (the awning rather on the side the camera looks from at night)
        const cost = slope * 4 + off * 6 + (home ? 0.5 * side * (c * Math.sin(SOUTH) - sn * Math.cos(SOUTH)) : Math.abs(along) * 0.1 + (out - 4.15) * 0.25);
        if (cost >= least) continue;
        least = cost;
        best = { x, z, y: sum - 0.02, side, yaw: Math.atan2(-side * c, side * sn) + 0.12, normal: V(-gx, 1, -gz).normalize() };
      }
    }
    if (best) return best;
    const why = (Object.keys(no) as (keyof typeof no)[]).sort((a, b) => no[b] - no[a])[0];
    return { steep: 'The ground is too steep or rough to camp here', wet: 'Too wet to camp here', near: 'A little further from the road, then camp', full: jeep.kind.home ? 'No room for the awning here' : 'No room for the tent here' }[why];
  }

  /** once a frame, before the camera (open: the game is on, and nothing else has hold of the jeep). t: the game's own time (s) */
  update(dt: number, open: boolean, t = 0) {
    const { jeep, day, hud } = this, e = eveningOf(day.time);
    if (this.warm > 0 && --this.warm === 0) this.group.traverse((o) => { o.frustumCulled = true; });
    this.since += dt;

    // at the New Year party the evening goes on until midnight has been; everywhere else the stars stand still
    this.show = !!this.midnight?.watched(t);
    if (this.state === 'evening' || this.state === 'stars') day.held = !this.midnight?.awaited;

    if (this.state === 'off') {
      // standing on a good spot at the right hour: say so
      this.still = open && jeep.speed < 0.3 && jeep.phys.contacts >= 3 && day.time >= FROM && day.time < UNTIL && !this.show ? this.still + dt : 0;
      if (this.still === 0) this.asked = false;
      else if (this.still > 0.8 && !this.asked) { this.asked = true; this.spot = null; const s = this.find(); if (typeof s !== 'string') this.spot = s; }
      // (only when it changes: the flat tyre has the same line to write on)
      const offer = this.asked && !!this.spot;
      if (offer !== this.offered) { this.offered = offer; hud.prompt(offer ? 'Camp here for the night' : null, 'E'); }
    } else if (this.state === 'evening') {
      if (!day.sliding && this.since > 4) this.go('stars');
      else hud.prompt(day.sliding ? 'Night is falling…' : jeep.kind.home ? 'Raising the roof…' : 'Pitching the tent…');
    } else if (this.state === 'stars') hud.prompt(this.show ? null : this.midnight?.awaited ? 'Stay up until midnight' : 'Sleep until sunrise', 'E');
    else if (this.state === 'sleep') {
      if (!day.sliding) { day.held = false; this.go('morning'); jeep.sleep(false); } else hud.prompt('Sleeping…');
    } else hud.prompt('Pack up and drive on', 'E');

    const on = this.on, home = !!jeep.kind.home;
    this.up = clamp(this.up + dt * (on ? (home ? 0.3 : 0.8) : home ? -1.1 : -1.6), 0, 1);
    this.door = clamp(this.door + dt * (home && on && this.state !== 'sleep' && this.up > 0.4 ? 0.8 : -1.1), 0, 1);
    this.dark = clamp(this.dark + dt * (on ? 0.7 : -1.4), 0, 1);
    const lit = this.state === 'evening' || this.state === 'stars' ? smoothstep(e, 1.5, 2.6) : 0;
    this.lamp += (lit - this.lamp) * Math.min(1, dt * 1.6);
    this.group.visible = this.warm > 0 || this.up > 0 || this.dark > 0.5;
    if (this.up > 0) {
      // (the poles lift the cloth: it stands up out of a flat heap, a little too far, and settles)
      const u = this.up, k = u * u * (3 - 2 * u) + 0.05 * Math.sin(Math.PI * u) * u;
      this.tent.scale.set(lerp(1.12, 1, k), Math.max(0.03, k), lerp(0.94, 1, k));
      const s = smoothstep(u, 0.35, 0.8);
      this.kitchen.scale.setScalar(Math.max(0.001, s));
      this.lantern.scale.setScalar(Math.max(0.001, s));
    }
    this.light();
    if (on) this.look(dt);
  }

  private floor = (x: number, z: number) => this.T.groundAt(x, z);

  /** the lantern: its glass, the tent's glow, and the light it throws (call after the jeep's lamps are set) */
  private light() {
    const t = this.since, waver = 1 + 0.025 * Math.sin(t * 9.1) + 0.02 * Math.sin(t * 13.7 + 1), k = this.lamp * smoothstep(this.dark, 0.5, 1);
    this.glow.value.set(0xffb070).multiplyScalar(0.34 * k * waver);
    this.glass.color.setScalar(0.35 + 8 * k * waver);
    this.flame.color.setScalar(this.state === 'sleep' ? 0 : 2.6);
    if (this.dark > 0.5 && this.spot) {
      const s = this.spot.side;
      if (this.jeep.kind.home) this.jeep.lend(this.hook(s), [2.7 * s, 0, -0.6], 1.25, 11 * k * waver);
      else this.jeep.lend(this.jeep.kind.lantern ? this.hook(s) : [1.12 * s, 2.0, -0.35], [3.3 * s, 0, 0.1], 1.2, 11 * k * waver);
      this.borrowed = true;
    } else if (this.borrowed) { this.jeep.giveBack(); this.borrowed = false; }
    // (once more at the end, when all is shut)
    if (this.jeep.kind.home && (this.up > 0 || this.door > 0 || this.out)) {
      this.out = this.up > 0 || this.door > 0;
      this.jeep.house(this.side, this.up, this.door, k * waver, this.floor);
    }
  }

  /** the camera: low behind the camp, toward the sunset, then the Milky Way, then the sunrise */
  private look(dt: number) {
    const t = this.day.time, view = this.show ? 'lake' : this.state === 'morning' || (this.state === 'sleep' && t > 4.7) ? 'east' : this.state === 'evening' && t < 3.2 ? 'west' : 'south';
    if (view !== this.view) {
      this.goal = this.aim(view === 'west' ? Math.atan2(-0.84, -0.54) : view === 'east' ? EAST : view === 'lake' ? LAKE : SOUTH, view === 'lake' ? 4 : 1);
      if (!this.view) { this.az = this.goal; this.near = this.nearer; this.pitch = 0.1; }
      // (between the things of the New Year party there isn't always a way round: then straight there)
      else if (this.midnight?.here && !this.around()) { this.az = this.goal; this.near = this.nearer; this.turn = 0; }
      this.view = view;
    }
    this.turn += (clamp(wrap(this.goal - this.az) * 0.8, -0.34, 0.34) - this.turn) * Math.min(1, dt * 1.4);
    this.az = wrap(this.az + this.turn * dt);
    this.near += (this.nearer - this.near) * Math.min(1, dt * 0.6);
    const a = this.az + 0.09 * Math.sin(this.since * 0.07), { mid, pos, at } = this, tent = this.tent.position, j = this.jeep.pos, home = this.jeep.kind.home, back = (home ? HOME.back : BACK) * this.near;
    pos.set(mid.x - Math.sin(a) * back, mid.y + (home ? HOME.eye : EYE), mid.z - Math.cos(a) * back);
    pos.y = Math.max(pos.y, this.T.groundAt(pos.x, pos.z) + 2);
    // up at the stars as far as keeps the foot of the tent and the jeep's wheels in the picture
    const down = Math.max(...[tent, j].map((p) => Math.atan2(pos.y - p.y + 0.1, Math.max(3, Math.hypot(p.x - pos.x, p.z - pos.z) - (home ? 3.2 : 1.9)))));
    const pitch = Math.min(view === 'south' ? 0.3 : view === 'lake' ? 0.16 : 0.12, Math.atan(HALF * 0.93) - down);
    this.pitch += (pitch - this.pitch) * Math.min(1, dt * 0.7);
    at.set(pos.x + Math.sin(a) * 60, pos.y + Math.tan(this.pitch) * 60, pos.z + Math.cos(a) * 60);
    this.chase.stage(pos, at);
  }

  /** can the camera get to where it is going, or does something stand on its way round? */
  private around() {
    const { mid, goal, az } = this, d = wrap(goal - az), n = Math.ceil(Math.abs(d) / 0.07);
    for (let i = 1; i <= n; i++) {
      const a = az + (d * i) / n, back = (this.jeep.kind.home ? HOME.back : BACK) * lerp(this.near, this.nearer, i / n);
      if (!this.colliders.free(mid.x - Math.sin(a) * back, mid.z - Math.cos(a) * back, 1.3)) return false;
    }
    return true;
  }

  /** the best way to look near `want`: the tent in sight, nothing in front of it, and the sky not all mountain (strict: how much
   *  it is worth to look just that way). At the New Year party it may come nearer, so as not to look at the back of the tea tent */
  aim(want: number, strict = 1) {
    const { mid, T, jeep } = this, tent = this.tent.position, home = jeep.kind.home, eye = home ? HOME.eye : EYE, party = !!this.midnight?.here;
    let best = want, least = 1e9;
    this.nearer = 1;
    for (const near of party ? [1, 0.8, 0.62] : [1]) for (let k = -5; k <= 5; k++) {
      const back = (home ? HOME.back : BACK) * near, a = want + k * 0.2, sx = Math.sin(a), cz = Math.cos(a), x = mid.x - sx * back, z = mid.z - cz * back;
      let cost = Math.abs(k) * 0.2 * strict + (1 - near) * 2;
      if (party) for (const side of [-0.32, 0, 0.32]) {
        let cloth = false;
        for (let d = 0; d < back; d += 0.8) this.colliders.query(x + Math.sin(a + side) * d, z + Math.cos(a + side) * d, 0.3, (c) => { cloth ||= !!c.wheels; });
        if (cloth) cost += side ? 1.2 : 2.5;
      }
      const y = Math.max(mid.y + eye, T.groundAt(x, z) + 2);
      if (y > mid.y + 5) cost += 1.5; // (up on a bank, looking down)
      if (!this.colliders.free(x, z, 1)) cost += 2;
      for (const f of [0.25, 0.5, 0.75]) if (T.groundAt(lerp(x, tent.x, f), lerp(z, tent.z, f)) > lerp(y, tent.y + 0.6, f)) cost += 1.5;
      // the jeep between the eye and the tent
      const dx = tent.x - x, dz = tent.z - z, l = Math.hypot(dx, dz), q = clamp(((jeep.pos.x - x) * dx + (jeep.pos.z - z) * dz) / (l * l), 0, 1);
      if (home) cost += 1.2 * smoothstep((sx * (tent.x - jeep.pos.x) + cz * (tent.z - jeep.pos.z)) / home.awning[0], -0.3, 0.5); // (it hides its awning from behind)
      else if (q < 0.95) cost += 1.4 * (1 - smoothstep(Math.hypot(x + dx * q - jeep.pos.x, z + dz * q - jeep.pos.z), 1.2, 2.8));
      let sky = 0;
      for (let r = 40; r < 5000; r *= 1.3) sky = Math.max(sky, (T.groundAt(x + sx * r, z + cz * r) - y) / r);
      cost += 2 * smoothstep(sky, 0.3, 0.6);
      if (cost < least) { least = cost; best = a; this.nearer = near; }
    }
    return best;
  }
}
