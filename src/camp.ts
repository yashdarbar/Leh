import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { Layout } from './layout';
import { ROAD_HALF } from './layout';
import type { Terrain } from './terrain';
import type { Colliders } from './colliders';
import type { Scatter } from './scatter';
import type { Jeep, Ground, World } from './jeep';
import type { ChaseCam } from './camera';
import type { Clock } from './clock';
import type { Hud } from './hud';
import { eveningOf } from './daytime';
import { makeNearest } from './polyline';

// A night out. From the golden hour until dawn, on dry and level ground off the road, E pitches the tent beside the
// jeep: the engine stops, the camera swings out toward the sunset and the evening runs on until the stars are out. There
// the clock waits for as long as you like to sit. E again, and the night goes by until sunrise; once more, and the tent
// is packed and the engine starts.
//
// The lantern on the roof rack is the jeep's own headlight, borrowed while the headlamps are out: one more real light
// would cost every surface in the game something, all day long.

const { clamp, lerp, smoothstep } = THREE.MathUtils;
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

/** the hours for it, in the clock's stages: from the golden hour until dawn is near */
export const FROM = 0.95, UNTIL = 4.7;
const NIGHT = 4, SUNRISE = 6;
/** how steep the ground under the tent may be, and how far (m) it may stand off a flat sheet */
const LEVEL = 0.15, BUMPY = 0.12;
/** which way the camera looks: at night the Milky Way's core, low in the south (night.ts); in the morning the sunrise */
const SOUTH = Math.atan2(0.15, 1), EAST = Math.atan2(0.87, -0.5);
/** the tent: half its width, its height, half its length */
const TW = 1.05, TH = 1.38, TL = 1.32;
/** how far off the camera stands and how high, and half the height of what it sees (the camera's own stage view: 46 degrees) */
const BACK = 14.5, EYE = 2.05, HALF = Math.tan(THREE.MathUtils.degToRad(23));

/** the kitchen's place, from the jeep's middle: out to the tent's side, and forward */
const KIT = [2.15, 1.35];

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
function paint(g: THREE.BufferGeometry, hex: number, k = 1) {
  const q = g.index ? g.toNonIndexed() : g, c = new THREE.Color(hex).multiplyScalar(k), n = q.attributes.position.count, col = new Float32Array(n * 3);
  for (const a of Object.keys(q.attributes)) if (a !== 'position' && a !== 'normal') q.deleteAttribute(a);
  for (let i = 0; i < n; i++) col.set([c.r, c.g, c.b], i * 3);
  q.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return q;
}
function rod(a: THREE.Vector3, b: THREE.Vector3, r: number, hex: number) {
  const d = b.clone().sub(a), g = new THREE.CylinderGeometry(r, r, d.length(), 5);
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(V(0, 1, 0), d.normalize())).translate((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2);
  return paint(g, hex);
}
const box = (w: number, h: number, d: number, x: number, y: number, z: number, hex: number) => paint(new THREE.BoxGeometry(w, h, d).translate(x, y, z), hex);
const can = (r: number, h: number, x: number, y: number, z: number, hex: number, r1 = r) => paint(new THREE.CylinderGeometry(r1, r, h, 14).translate(x, y, z), hex);

/** a ridge tent: x across, z along it with the door at +z, y = 0 on the ground. The cloth, and what holds it up. */
export function tentGeometry() {
  const cloth: THREE.BufferGeometry[] = [], FLY = 0xd9633a, HEM = 0xb04a28, WALL = 0xcf5c34, DOOR = 0xf0e2c4;
  // the fly sheet: hung from the ridge, sagging a little along it and down its sides, its hem just into the ground
  const NU = 10, NV = 8;
  const at = (u: number, v: number) => { const a = Math.abs(v) * 1.08, h = TH - 0.06 * (1 - u * u); return V(Math.sign(v) * TW * a, h * (1 - a) - 0.08 * Math.sin(Math.PI * Math.min(a, 1)), u * TL); };
  for (const side of [-1, 1]) {
    for (const [v0, v1, hex] of [[0, 6 / NV, FLY], [6 / NV, 1, HEM]] as const) {
      const pos: number[] = [], idx: number[] = [], rows = Math.round((v1 - v0) * NV);
      for (let j = 0; j <= rows; j++) for (let i = 0; i <= NU; i++) { const p = at((i / NU) * 2 - 1, side * Math.max(1e-6, lerp(v0, v1, j / rows))); pos.push(p.x, p.y, p.z); }
      for (let j = 0; j < rows; j++) for (let i = 0; i < NU; i++) { const a = j * (NU + 1) + i, b = a + NU + 1; if (side > 0) idx.push(a, a + 1, b, b, a + 1, b + 1); else idx.push(a, b, a + 1, a + 1, b, b + 1); }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      g.setIndex(idx);
      g.computeVertexNormals();
      cloth.push(paint(g, hex));
    }
  }
  // the ends, a little inside it: the door is the pale inner tent, and glows the brighter for it
  const end = (z: number, tri: [number, number][], hex: number) => {
    const o = z > 0 ? tri : [tri[0], tri[2], tri[1]], g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(o.flatMap(([x, y]) => [x, y, z + Math.sign(z) * 0.1 * (1 - y / TH)]), 3));
    g.computeVertexNormals();
    cloth.push(paint(g, hex));
  };
  const top: [number, number] = [0, TH - 0.04], w = TW * 0.97, zf = TL - 0.16;
  end(zf, [top, [-w, -0.06], [-0.42, -0.06]], WALL);
  end(zf, [top, [-0.42, -0.06], [0.42, -0.06]], DOOR);
  end(zf, [top, [0.42, -0.06], [w, -0.06]], WALL);
  end(-zf, [top, [-w, -0.06], [w, -0.06]], WALL);

  const gear: THREE.BufferGeometry[] = [];
  for (const s of [-1, 1]) {
    const z = s * (TL + 0.02);
    gear.push(rod(V(0, -0.1, z), V(0, TH + 0.07, z), 0.017, 0x8f949a));
    for (const x of [-0.75, 0.75]) {
      gear.push(rod(V(0, TH, z), V(x, 0.02, z + s * 0.85), 0.007, 0xe8dfc8), rod(V(x, 0.1, z + s * 0.9), V(x, -0.08, z + s * 0.82), 0.012, 0xc9b24a));
    }
  }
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
  for (const [x, z, a] of [[0.95, 0.25, 0.5], [-0.35, 0.95, -0.4]] as const) {
    const c = Math.cos(a), s = Math.sin(a), P = (px: number, y: number, pz: number) => V(x + px * c + pz * s, y, z - px * s + pz * c);
    g.push(paint(new THREE.BoxGeometry(0.4, 0.025, 0.34).rotateY(a).translate(x, 0.41, z), 0x3f5a78));
    for (const q of [-0.16, 0.16]) g.push(rod(P(-0.17, -0.05, q), P(0.17, 0.4, q), 0.012, 0x8f949a), rod(P(0.17, -0.05, q), P(-0.17, 0.4, q), 0.012, 0x8f949a));
  }
  return { solid: mergeGeometries(g, false)!, flame: paint(new THREE.CylinderGeometry(0.075, 0.03, 0.045, 12, 1, true).translate(-0.12, 0.51, 0), 0x3f86ff) };
}

/** y = 0 is the middle of its glass; it hangs by an arm reaching back (-x) to the rack */
export function lanternGeometry() {
  const metal = 0x2c3a30, g = [can(0.055, 0.03, 0, -0.085, 0, metal), can(0.06, 0.02, 0, 0.075, 0, metal), can(0.05, 0.05, 0, 0.11, 0, metal, 0.02), rod(V(0, 0.13, 0), V(0, 0.22, 0), 0.006, metal), rod(V(0.02, 0.22, 0), V(-0.28, 0.22, 0), 0.012, metal)];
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
  private glow = { value: new THREE.Color(0, 0, 0) };
  private flame = new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide });
  private glass = new THREE.MeshBasicMaterial({ vertexColors: true });
  /** the tent goes up and comes down; the jeep's lamps go out, then the lantern comes up, and back; the lantern's light */
  private up = 0;
  private dark = 0;
  private lamp = 0;
  private spot: Spot | null = null;
  private still = 0;
  private asked = false;
  private since = 0;
  // the camera: the way it looks, where to, how fast it is turning, and what for
  private az = 0;
  private goal = 0;
  private turn = 0;
  private view = '';
  private pitch = 0;
  private mid = V(0, 0, 0);
  private pos = V(0, 0, 0);
  private at = V(0, 0, 0);
  private own: { pos: THREE.Vector3; to: THREE.Vector3; color: THREE.Color; angle: number; penumbra: number } | null = null;
  private warm = 4;
  private nr = makeNearest();
  private g: Ground = { h: 0, road: false, water: 0, dirt: 0 };

  constructor(private L: Layout, private T: Terrain, private world: World, private colliders: Colliders, private scatter: Pick<Scatter, 'clear'>,
    private jeep: Jeep, private day: Clock, private chase: Pick<ChaseCam, 'stage'>, private hud: Pick<Hud, 'message' | 'prompt' | 'camped'>) {
    const plain = new THREE.MeshLambertMaterial({ vertexColors: true });
    const add = (to: THREE.Object3D, geo: THREE.BufferGeometry, mat: THREE.Material, shadow = true) => {
      const m = new THREE.Mesh(geo, mat);
      m.castShadow = m.receiveShadow = shadow;
      m.frustumCulled = false;
      to.add(m);
    };
    const t = tentGeometry(), k = kitchenGeometry(), l = lanternGeometry();
    add(this.tent, t.cloth, tentCloth(this.glow, THREE.DoubleSide));
    add(this.tent, t.gear, plain);
    add(this.kitchen, k.solid, plain);
    add(this.kitchen, k.flame, this.flame, false);
    add(this.lantern, l.solid, plain);
    add(this.lantern, l.glass, this.glass, false);
    this.group.add(this.tent, this.kitchen, this.lantern);
    // (drawn for the first few frames, deep under the ground, so that its shaders are ready before they are wanted)
    this.group.position.copy(jeep.pos).y -= 60;
  }

  /** camped: the jeep stands, and the keys that would move it or the time do nothing */
  get on() { return this.state !== 'off'; }
  /** the engine is off */
  get quiet() { return this.on; }
  /** how much of the jeep's own lamps is left */
  get headlamps() { return 1 - smoothstep(this.dark, 0, 0.5); }

  /** E: whatever comes next */
  press() {
    if (this.state === 'off') {
      const t = this.day.time;
      if (t < FROM || t >= 7) return this.hud.message('Too early to camp. Wait for the golden hour, or press N to move the time on', 4);
      if (t >= UNTIL) return this.hud.message('The night is nearly over. Camp again this evening', 4);
      if (this.jeep.speed > 0.5) return this.hud.message('Stop first, then camp');
      const s = this.find();
      if (typeof s === 'string') return this.hud.message(s);
      this.pitchAt(s);
    } else if (this.state === 'stars') {
      this.go('sleep');
      this.day.runTo(SUNRISE, 0.2);
    } else if (this.state === 'morning') {
      this.go('off');
      this.still = 0; this.spot = null; this.asked = false;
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
    tent.quaternion.setFromUnitVectors(V(0, 1, 0), s.normal).multiply(new THREE.Quaternion().setFromAxisAngle(V(0, 1, 0), s.yaw));
    // the kitchen between the tent and the jeep, toward the jeep's nose
    const x = jeep.pos.x + KIT[0] * s.side * c + KIT[1] * sn, z = jeep.pos.z - KIT[0] * s.side * sn + KIT[1] * c;
    kitchen.position.set(x, this.T.groundAt(x, z) + 0.01, z);
    kitchen.rotation.y = jeep.yaw + 0.35 * s.side;
    // and the lantern on the roof rack
    jeep.group.updateWorldMatrix(true, false);
    jeep.group.localToWorld(lantern.position.set(1.08 * s.side, 2.0, -0.35));
    lantern.quaternion.copy(jeep.group.quaternion).multiply(new THREE.Quaternion().setFromAxisAngle(V(0, 1, 0), s.side > 0 ? 0 : Math.PI));
    this.spot = s;
    this.mid.set((jeep.pos.x + s.x) / 2, (jeep.pos.y + s.y) / 2, (jeep.pos.z + s.z) / 2);
    this.view = ''; this.turn = 0;
    this.hud.camped(true);
  }

  /** a place for the tent beside the jeep, or why there is none */
  find(): Spot | string {
    const { L, T, jeep, world, g, nr } = this, j = jeep.pos, c = Math.cos(jeep.yaw), sn = Math.sin(jeep.yaw);
    if (jeep.phys.afloat > 0.05 || world.ground(j.x, j.z, g).water > 0.05) return 'You can\'t camp in the water';
    if (L.road.nearest(j.x, j.z, 14, nr) && nr.d < ROAD_HALF + 1.4) return 'Get off the road first, then camp';
    if (jeep.phys.up.y < 0.96) return 'Too steep to camp here';
    if (L.villages.some((v) => v.green && Math.hypot(v.x - j.x, v.z - j.z) < v.r * 1.6)) return 'These are the village\'s fields. Camp further on';
    const no = { steep: 0, wet: 0, near: 0, full: 0 };
    let best: Spot | null = null, least = 1e9;
    for (const side of [1, -1]) {
      const kx = j.x + side * KIT[0] * c + KIT[1] * sn, kz = j.z - side * KIT[0] * sn + KIT[1] * c, room = this.colliders.free(kx, kz, 0.9) && this.scatter.clear(kx, kz, 0.8, 0.3);
      for (const out of [4.15, 5]) for (const along of [-0.5, 0.7, -1.7, 1.9]) {
        const x = j.x + side * out * c + along * sn, z = j.z - side * out * sn + along * c;
        if (L.road.nearest(x, z, 14, nr) && nr.d < ROAD_HALF + 3.2) { no.near++; continue; }
        if (!room || !this.colliders.free(x, z, 2) || !this.scatter.clear(x, z, 1.7, 0.3)) { no.full++; continue; }
        // the flat sheet that fits the ground there best, and how far the ground leaves it
        const R = 1.7, h: number[] = [];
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
        if (slope > LEVEL || off > BUMPY) { no.steep++; continue; }
        const cost = slope * 4 + off * 6 + Math.abs(along) * 0.1 + (out - 4.15) * 0.25;
        if (cost >= least) continue;
        least = cost;
        best = { x, z, y: sum - 0.02, side, yaw: Math.atan2(-side * c, side * sn) + 0.12, normal: V(-gx, 1, -gz).normalize() };
      }
    }
    if (best) return best;
    const why = (Object.keys(no) as (keyof typeof no)[]).sort((a, b) => no[b] - no[a])[0];
    return { steep: 'The ground is too steep or rough to camp here', wet: 'Too wet to camp here', near: 'A little further from the road, then camp', full: 'No room for the tent here' }[why];
  }

  /** once a frame, before the camera (open: the game is on, and nothing else has hold of the jeep) */
  update(dt: number, open: boolean) {
    const { jeep, day, hud } = this, e = eveningOf(day.time);
    if (this.warm > 0 && --this.warm === 0) this.group.traverse((o) => { o.frustumCulled = true; });
    this.since += dt;

    if (this.state === 'off') {
      // standing on a good spot at the right hour: say so
      this.still = open && jeep.speed < 0.3 && jeep.phys.contacts >= 3 && day.time >= FROM && day.time < UNTIL ? this.still + dt : 0;
      if (this.still === 0) this.asked = false;
      else if (this.still > 0.8 && !this.asked) { this.asked = true; this.spot = null; const s = this.find(); if (typeof s !== 'string') this.spot = s; }
      hud.prompt(this.asked && this.spot ? 'Camp here for the night' : null, 'E');
    } else if (this.state === 'evening') {
      if (!day.sliding && this.since > 4) this.go('stars');
      else hud.prompt(day.sliding ? 'Night is falling…' : 'Pitching the tent…');
    } else if (this.state === 'stars') hud.prompt('Sleep until sunrise', 'E');
    else if (this.state === 'sleep') {
      if (!day.sliding) { day.held = false; this.go('morning'); } else hud.prompt('Sleeping…');
    } else hud.prompt('Pack up and drive on', 'E');

    const on = this.on;
    this.up = clamp(this.up + dt * (on ? 0.8 : -1.6), 0, 1);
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

  /** the lantern: its glass, the tent's glow, and the light it throws (call after the jeep's lamps are set) */
  private light() {
    const hl = this.jeep.headlight, t = this.since, waver = 1 + 0.025 * Math.sin(t * 9.1) + 0.02 * Math.sin(t * 13.7 + 1), k = this.lamp * smoothstep(this.dark, 0.5, 1);
    this.glow.value.set(0xffb070).multiplyScalar(0.34 * k * waver);
    this.glass.color.setScalar(0.35 + 8 * k * waver);
    this.flame.color.setScalar(this.state === 'sleep' ? 0 : 2.6);
    if (this.dark > 0.5 && this.spot) {
      this.own ??= { pos: hl.position.clone(), to: hl.target.position.clone(), color: hl.color.clone(), angle: hl.angle, penumbra: hl.penumbra };
      const s = this.spot.side;
      hl.position.set(1.12 * s, 2.0, -0.35);
      hl.target.position.set(3.3 * s, 0, 0.1);
      hl.color.set(0xffb066);
      hl.angle = 1.2; hl.penumbra = 0.85;
      hl.intensity = 11 * k * waver;
    } else if (this.own) {
      const o = this.own;
      hl.position.copy(o.pos); hl.target.position.copy(o.to); hl.color.copy(o.color);
      hl.angle = o.angle; hl.penumbra = o.penumbra;
      this.own = null;
    }
  }

  /** the camera: low behind the camp, toward the sunset, then the Milky Way, then the sunrise */
  private look(dt: number) {
    const t = this.day.time, view = this.state === 'morning' || (this.state === 'sleep' && t > 4.7) ? 'east' : this.state === 'evening' && t < 3.2 ? 'west' : 'south';
    if (view !== this.view) {
      this.goal = this.aim(view === 'west' ? Math.atan2(-0.84, -0.54) : view === 'east' ? EAST : SOUTH);
      if (!this.view) { this.az = this.goal; this.pitch = 0.1; }
      this.view = view;
    }
    this.turn += (clamp(wrap(this.goal - this.az) * 0.8, -0.34, 0.34) - this.turn) * Math.min(1, dt * 1.4);
    this.az = wrap(this.az + this.turn * dt);
    const a = this.az + 0.09 * Math.sin(this.since * 0.07), { mid, pos, at } = this, tent = this.tent.position, j = this.jeep.pos;
    pos.set(mid.x - Math.sin(a) * BACK, mid.y + EYE, mid.z - Math.cos(a) * BACK);
    pos.y = Math.max(pos.y, this.T.groundAt(pos.x, pos.z) + 2);
    // up at the stars as far as keeps the foot of the tent and the jeep's wheels in the picture
    const down = Math.max(...[tent, j].map((p) => Math.atan2(pos.y - p.y + 0.1, Math.max(3, Math.hypot(p.x - pos.x, p.z - pos.z) - 1.9))));
    const pitch = Math.min(view === 'south' ? 0.3 : 0.12, Math.atan(HALF * 0.93) - down);
    this.pitch += (pitch - this.pitch) * Math.min(1, dt * 0.7);
    at.set(pos.x + Math.sin(a) * 60, pos.y + Math.tan(this.pitch) * 60, pos.z + Math.cos(a) * 60);
    this.chase.stage(pos, at);
  }

  /** the best way to look near `want`: the tent in sight, nothing in front of it, and the sky not all mountain */
  aim(want: number) {
    const { mid, T, jeep } = this, tent = this.tent.position;
    let best = want, least = 1e9;
    for (let k = -5; k <= 5; k++) {
      const a = want + k * 0.2, sx = Math.sin(a), cz = Math.cos(a), x = mid.x - sx * BACK, z = mid.z - cz * BACK;
      let cost = Math.abs(k) * 0.2;
      const y = Math.max(mid.y + EYE, T.groundAt(x, z) + 2);
      if (y > mid.y + 5) cost += 1.5; // (up on a bank, looking down)
      if (!this.colliders.free(x, z, 1)) cost += 2;
      for (const f of [0.25, 0.5, 0.75]) if (T.groundAt(lerp(x, tent.x, f), lerp(z, tent.z, f)) > lerp(y, tent.y + 0.6, f)) cost += 1.5;
      // the jeep between the eye and the tent
      const dx = tent.x - x, dz = tent.z - z, l = Math.hypot(dx, dz), q = clamp(((jeep.pos.x - x) * dx + (jeep.pos.z - z) * dz) / (l * l), 0, 1);
      if (q < 0.95) cost += 1.4 * (1 - smoothstep(Math.hypot(x + dx * q - jeep.pos.x, z + dz * q - jeep.pos.z), 1.2, 2.8));
      let sky = 0;
      for (let r = 40; r < 5000; r *= 1.3) sky = Math.max(sky, (T.groundAt(x + sx * r, z + cz * r) - y) / r);
      cost += 2 * smoothstep(sky, 0.3, 0.6);
      if (cost < least) { least = cost; best = a; }
    }
    return best;
  }
}
