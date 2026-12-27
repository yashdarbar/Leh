import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { Colliders } from './colliders';
import type { Scatter } from './scatter';
import { Jeep } from './jeep';
import type { Ride } from './ride';
import type { ChaseCam } from './camera';
import type { Clock } from './clock';
import type { Hud } from './hud';
import type { Sound } from './sound';
import { box, can, lanternGeometry, paint, rod } from './camp';
import { eveningOf } from './daytime';
import { TAP } from './jeepsound';
import { SAG, WHEELS, WR, type Ground, type World } from './vehicle';

// Flat tyres. The stones lying off the road are the ones you see, and a wheel driven over them slowly comes to no harm.
// Fast, each one wears at the tyres, the bigger the more, until one is cut. The air goes, the wheel sags and drags,
// and the jeep limps on for as long as you like. Stopped on level ground, E changes the wheel: hold it to undo the nuts,
// to work the jack, to tighten the nuts again and to let the jack down. The spare goes on; the old tyre is plugged and
// takes its place on the tailgate, so there is always a spare. It costs time, nothing else. Only the jeep has all this:
// in anything else no tyre is ever cut, and a flat one on the jeep waits until you are back in it.
//
// Everything the hands do is drawn in the frame of the standing jeep, `work`: x to its left, z ahead, y = 0 about where
// the ground is. Only the picture of the jeep is jacked up (Jeep.jack); its physics stands on four wheels all along.

const { clamp, lerp, smoothstep } = THREE.MathUtils;
const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const NAME = ['front left', 'front right', 'rear left', 'rear right'];

/** how many hard knocks from stones the tyres take before one is cut (a number in between, a new one each time) */
const TAKES = [14, 32];
/** no harm comes to them for so long (s) after setting out, and after a wheel was changed */
const CALM = [45, 180];
/** how long the air takes to go (s) */
const LEAK = 6;
/** where the frame's rail runs, over the jack */
const RAIL = { x: 0.5, y: 0.42 };
/** the wheel's height off the ground on the jack, and the body's there, with a whole tyre on it (m) */
const CLEAR = 0.05, RAISE = 0.15;
const PUMPS = 6;
/** the nuts, in the order they are done: always the one across */
const NUTS = [0, 3, 1, 4, 2, 5];

type Step = 'none' | 'set' | 'loosen' | 'jack' | 'swap' | 'tighten' | 'lower' | 'stow';
/** how long each takes (s); while the key is held, those the hands do */
const SECS = { none: 1, set: 2.4, loosen: 3.6, jack: 3.2, swap: 1, tighten: 3.2, lower: 1.4, stow: 1 };
const HELD: Partial<Record<Step, string>> = { loosen: 'Hold to loosen the nuts', jack: 'Hold to jack it up', tighten: 'Hold to tighten the nuts', lower: 'Hold to let the jack down' };

/** a place on a carried wheel's way: where, which way its face looks (0: +x, half a turn: -x), how far it lies over, and
 *  how much it still belongs to the jacked-up jeep (0..1) */
interface Node { p: THREE.Vector3; face: number; lie: number; near: number }
/** a wheel in the hands: its mesh, how far it has rolled, where it was last */
interface Carried { g: THREE.Group; roll: number; was: THREE.Vector3 | null }

/** the jack, standing on a plank: y = 0 on the ground; its ram (1 m, to be scaled) and its handle (along +x) apart */
export function jackGeometry() {
  const red = 0xa8281c, steel = 0x8f949a;
  return {
    solid: mergeGeometries([box(0.3, 0.035, 0.22, 0, 0.017, 0, 0x8a6a42), can(0.075, 0.025, 0, 0.047, 0, red), can(0.055, 0.16, 0, 0.135, 0, red), can(0.042, 0.02, 0, 0.225, 0, steel), box(0.07, 0.05, 0.05, 0.06, 0.085, 0, red)], false)!,
    ram: mergeGeometries([can(0.026, 1, 0, 0.5, 0, steel)], false)!,
    handle: mergeGeometries([rod(V(0, 0, 0), V(0.92, 0, 0), 0.012, steel), rod(V(0.78, 0, 0), V(0.95, 0, 0), 0.019, 0x1d1d1d)], false)!,
  };
}
/** the wheel brace: a cross, its socket on the nut at 0, its arms out at +x */
export function braceGeometry() {
  const steel = 0xa4a8ac, g = [rod(V(-0.01, 0, 0), V(0.13, 0, 0), 0.016, steel)];
  for (const [y, z] of [[1, 0], [0, 1]]) g.push(rod(V(0.13, -0.2 * y, -0.2 * z), V(0.13, 0.2 * y, 0.2 * z), 0.011, steel));
  for (const [y, z] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) g.push(rod(V(0.13, 0.17 * y, 0.17 * z), V(0.13, 0.21 * y, 0.21 * z), 0.017, steel));
  return mergeGeometries(g, false)!;
}
/** what a wheel leaves bare: the brake disc and the hub with its studs, looking to +x */
export function hubGeometry() {
  const g = [paint(new THREE.CylinderGeometry(0.155, 0.155, 0.022, 26).rotateZ(Math.PI / 2).translate(-0.02, 0, 0), 0x77797c), paint(new THREE.CylinderGeometry(0.085, 0.095, 0.07, 18).rotateZ(Math.PI / 2).translate(0.02, 0, 0), 0x4c4640), paint(new THREE.CylinderGeometry(0.035, 0.04, 0.05, 12).rotateZ(Math.PI / 2).translate(0.07, 0, 0), 0x2c2a28)];
  for (let k = 0; k < 6; k++) { const a = (k / 6) * Math.PI * 2 + 0.5; g.push(rod(V(0.05, Math.cos(a) * 0.065, Math.sin(a) * 0.065), V(0.11, Math.cos(a) * 0.065, Math.sin(a) * 0.065), 0.008, 0xb0b4b8)); }
  return mergeGeometries(g, false)!;
}

export class Flat {
  readonly work = new THREE.Group();
  /** the wheel that is flat, or -1 */
  which = -1;
  step: Step = 'none';
  /** breakdowns wanted (F; kept between visits) */
  enabled = localStorage.getItem('jullay.breakdowns') !== 'off';
  /** what the tyres have taken, and what they can */
  wear = 0;
  private takes = 0;
  private calm = CALM[0];
  private leaking = false;
  private stones = [-1, -1, -1, -1];
  private from = WHEELS.map(() => V(0, 1e9, 0));
  // the job: how far this step is (0..1), seconds in it, the light
  private k = 0;
  private t = 0;
  private age = 0;
  private dark = 0;
  private lamp = 0;
  private borrowed = false;
  private count = 0;
  private said: string | null = null;
  private jackUp = 0;
  private handle = 0;
  private jeep!: Jeep;
  /** you are in the jeep */
  private here = false;
  private old!: Carried;
  private new!: Carried;
  private jack = new THREE.Group();
  private ram: THREE.Mesh;
  private lever = new THREE.Group();
  private brace: THREE.Mesh;
  private bare: THREE.Mesh;
  private lantern = new THREE.Group();
  private glass = new THREE.MeshBasicMaterial({ vertexColors: true });
  // the camera: the way it looks from (an angle off square to the jeep's side)
  private side = 0;
  private pos = V(0, 0, 0);
  private look = V(0, 0, 0);
  private g: Ground = { h: 0, road: false, water: 0, dirt: 0 };

  constructor(private world: World, private colliders: Pick<Colliders, 'free'>, private scatter: Pick<Scatter, 'stoneOn' | 'stoneSize'>, ride: Ride, private day: Clock,
    private chase: Pick<ChaseCam, 'stage'>, private hud: Pick<Hud, 'message' | 'prompt' | 'camped'>, private sound: Pick<Sound, 'leak' | 'tap'>) {
    const plain = new THREE.MeshLambertMaterial({ vertexColors: true });
    const mesh = (geo: THREE.BufferGeometry, mat: THREE.Material = plain, shadow = true) => { const m = new THREE.Mesh(geo, mat); m.castShadow = m.receiveShadow = shadow; return m; };
    const j = jackGeometry(), l = lanternGeometry(false);
    this.ram = mesh(j.ram);
    this.lever.add(mesh(j.handle));
    this.jack.add(mesh(j.solid), this.ram, this.lever);
    this.brace = mesh(braceGeometry());
    this.bare = mesh(hubGeometry());
    this.lantern.add(mesh(l.solid), mesh(l.glass, this.glass, false));
    this.work.add(this.jack, this.brace, this.bare, this.lantern);
    this.work.visible = false;
    this.take(ride);
    this.again();
  }

  /** what you drive from now on */
  take(ride: Ride) {
    this.here = ride instanceof Jeep;
    this.say(null);
    if (!(ride instanceof Jeep) || ride === this.jeep) return;
    this.jeep = ride;
    this.old = { g: ride.wheelCopy(), roll: 0, was: null };
    this.new = { g: ride.wheelCopy(), roll: 0, was: null };
    this.work.add(this.old.g, this.new.g);
  }

  /** at work on it: the jeep stands, the engine is off */
  get on() { return this.step !== 'none'; }
  /** a tyre is flat (then there is no camping: the wheel first) */
  get busy() { return this.here && this.which >= 0; }
  /** how much of the jeep's own lamps is left */
  get headlamps() { return 1 - smoothstep(this.dark, 0, 0.5); }

  private again() { this.wear = 0; this.takes = lerp(TAKES[0], TAKES[1], Math.random()); }

  /** F: breakdowns or none */
  toggle() {
    if (this.on) return 'Finish the wheel first';
    if (!this.here) return 'Only the jeep gets flat tyres';
    this.enabled = !this.enabled;
    localStorage.setItem('jullay.breakdowns', this.enabled ? 'on' : 'off');
    if (this.enabled) return 'Flat tyres: on';
    const had = this.which >= 0;
    if (had) this.jeep.phys.wheels[this.which].flat = 0;
    this.which = -1; this.leaking = false;
    this.say(null);
    return had ? 'Flat tyres: off. The tyre is whole again' : 'Flat tyres: off';
  }

  /** a tyre is cut: its air is gone in a few seconds */
  cut(i: number) {
    if (!this.here || this.which >= 0) return;
    this.which = i;
    this.leaking = true;
    this.hud.message(`A sharp stone has cut the ${NAME[i]} tyre`, 4);
  }

  /** the wheels on the stones, once a frame */
  private roll() {
    const { jeep, scatter } = this, v = jeep.speed;
    for (const [i, w] of jeep.phys.wheels.entries()) {
      const a = this.from[i], b = w.hit;
      if (w.contact && !w.g.road && w.g.water < 0.1 && v > 7 && a.distanceToSquared(b) < 9) {
        const s = scatter.stoneOn(a.x, a.z, b.x, b.z);
        if (s >= 0 && s !== this.stones[i] && this.calm <= 0) {
          this.wear += smoothstep(scatter.stoneSize(s), 0.12, 0.42) * clamp((v - 7) / 11, 0, 1.4);
          if (this.wear > this.takes) { this.cut(i); break; }
        }
        this.stones[i] = s;
      }
      a.copy(b);
    }
  }

  /** why the wheel can't be changed here, or null */
  why(): string | null {
    const p = this.jeep.phys, w = p.wheels[this.which], s = Math.sign(w.lx);
    if (this.jeep.speed > 0.5) return 'Stop first, then change the wheel';
    if (p.afloat > 0.05 || w.g.water > 0.12) return 'Out of the water first, then change the wheel';
    if (p.contacts < 4 || p.up.y < 0.95) return 'Too steep to jack it up here. Find flatter ground';
    const q = p.toWorld(s * 1.9, 0, w.lz, _a);
    if (!this.colliders.free(q.x, q.z, 0.8) || Math.abs(this.world.ground(q.x, q.z, this.g).h - q.y) > 0.6) return `No room beside the ${NAME[this.which]} wheel here. Move on a little`;
    return null;
  }

  /** E: true if it was for the wheel */
  press() {
    if (!this.busy) return false;
    if (this.on) return true;
    const no = this.why();
    if (no) { this.hud.message(no); return true; }
    this.leaking = false;
    this.jeep.phys.wheels[this.which].flat = 1;
    this.work.visible = true;
    this.old.g.visible = this.new.g.visible = this.bare.visible = this.brace.visible = false;
    this.jackUp = this.handle = this.lamp = 0;
    this.go('set');
    this.pose();
    this.aim();
    this.hud.camped(true);
    return true;
  }

  private go(s: Step) { this.step = s; this.k = this.t = this.count = 0; }
  private say(text: string | null, key = '') { if (text !== this.said) { this.said = text; this.hud.prompt(text, key); } }
  /** a knock each time `n` goes up by one */
  private tap(n: number, kind: number) { if (Math.floor(n) > this.count) { this.count = Math.floor(n); this.sound.tap(kind); } }

  /** once a frame, after the jeep's lamps are set (open: the game is on, and nothing else has hold of the jeep) */
  update(dt: number, open: boolean, held: boolean) {
    const { jeep } = this;
    this.sound.leak = 0;
    if (!this.here) return;
    if (!this.on) {
      if (this.which < 0) {
        if (open && this.enabled) { if (jeep.speed > 1) this.calm -= dt; this.roll(); }
      } else {
        const w = jeep.phys.wheels[this.which];
        if (this.leaking) { w.flat = Math.min(1, w.flat + dt / LEAK); this.sound.leak = Math.sqrt(1 - w.flat); this.leaking = w.flat < 1; }
        const stopped = jeep.speed < 0.3 && open;
        if (!open) this.say(null); else if (stopped && this.why() === null) this.say('Change the wheel', 'E'); else this.say(stopped ? this.why() : `Flat tyre, ${NAME[this.which]}. Stop on level ground to change it`);
      }
    } else this.job(dt, held);
    this.dark = clamp(this.dark + dt * (this.on ? 0.9 : -1.4), 0, 1);
    this.light(dt);
  }

  // --- the job ------------------------------------------------------------------------------------------
  private job(dt: number, held: boolean) {
    const { jeep, sound } = this, i = this.which, w = jeep.phys.wheels[i], what = HELD[this.step];
    this.pose();
    this.t += dt; this.age += dt;
    if (!what || held) this.k = Math.min(1, this.k + dt / SECS[this.step]);
    const k = this.k;
    if (what) this.say(what, 'E'); else this.say({ set: 'Getting out the jack…', swap: 'The spare goes on…', stow: 'Plugging the old tyre…' }[this.step as 'set' | 'swap' | 'stow']);
    this.brace.visible = false;

    if (this.step === 'set') {
      this.jackUp = 0;
      this.tap(k * 1.5, TAP.iron);
      if (k === 1) this.go('loosen');
    } else if (this.step === 'loosen' || this.step === 'tighten') {
      this.nuts(k, this.step === 'loosen' ? 1 : -1);
      if (k === 1) this.go(this.step === 'loosen' ? 'jack' : 'lower');
    } else if (this.step === 'jack') {
      // each stroke: the handle up, then down, and the ram a little higher
      const n = Math.min(k * PUMPS, PUMPS - 1e-6), f = n % 1;
      this.jackUp = (Math.floor(n) + smoothstep(f, 0.35, 0.9)) / PUMPS;
      this.handle = f < 0.35 ? smoothstep(f, 0, 0.35) : 1 - smoothstep(f, 0.35, 0.9);
      this.tap(k * PUMPS + 0.45, TAP.jack);
      if (k === 1) { this.jackUp = 1; this.handle = 0; this.begin(); }
    } else if (this.step === 'swap') this.swap(w);
    else if (this.step === 'lower') {
      this.jackUp = 1 - smoothstep(k, 0, 1);
      this.tap(k * 3, TAP.jack);
      if (k === 1) { sound.tap(TAP.down); this.go('stow'); }
    } else if (this.step === 'stow') this.stow();
    if (!this.on) return; // (that was the last of it)

    const J = jeep.jack;
    J.wheel = i;
    J.lift = this.jackUp * (CLEAR + SAG * w.flat);
    J.body = this.jackUp * (RAISE + 0.08 * w.flat);
    this.tools();
    this.watch();
  }

  /** the frame of the work: the jeep as its physics has it, not as it hangs on the jack */
  private pose() {
    const { work, jeep } = this;
    work.position.copy(jeep.pos);
    work.quaternion.copy(jeep.phys.q);
    work.updateMatrixWorld(true);
    _inv.copy(work.matrixWorld).invert();
    // the hub, as the picture has it
    const pivot = jeep.wheelSpins[this.which].parent!;
    jeep.group.updateMatrixWorld(true);
    _m.multiplyMatrices(_inv, pivot.matrixWorld).decompose(this.hub, _q, _s);
    this.tilt.copy(jeep.phys.q).invert().multiply(jeep.group.quaternion);
    this.rack.setFromMatrixPosition(_m.multiplyMatrices(_inv, jeep.spare.matrixWorld));
  }
  private hub = V(0, 0, 0);
  private rack = V(0, 0, 0);
  /** how the jacked-up body leans against the work's frame */
  private tilt = new THREE.Quaternion();
  /** the ground there, in the work's frame */
  private floor(x: number, z: number) {
    const p = _a.set(x, 0, z).applyMatrix4(this.work.matrixWorld);
    return clamp((this.world.ground(p.x, p.z, this.g).h - p.y) / this.jeep.phys.up.y, -1, 1);
  }

  private nuts(k: number, way: number) {
    const s = Math.sign(WHEELS[this.which][0]), n = Math.min(k * 6, 6 - 1e-6), i = Math.floor(n), f = n - i, spin = this.jeep.phys.wheels[this.which].spin, b = this.brace;
    const nut = (j: number, out: THREE.Vector3) => { const a = (NUTS[j] / 6) * Math.PI * 2 + 0.5 + spin; return out.set(s * 0.13, Math.cos(a) * 0.065, Math.sin(a) * 0.065); };
    // from the last nut to this one, and round
    const go = smoothstep(f, 0, 0.25);
    nut(i, b.position);
    if (i > 0) b.position.lerp(nut(i - 1, _a), 1 - go);
    b.position.x += s * 0.07 * Math.sin(Math.PI * go);
    const turn = smoothstep(f, 0.25, 0.97) * Math.PI * 1.5;
    b.quaternion.setFromAxisAngle(_x, way * s * turn).multiply(_q.setFromAxisAngle(_y, s > 0 ? 0 : Math.PI));
    b.position.applyQuaternion(this.tilt).add(this.hub);
    b.quaternion.premultiply(this.tilt);
    b.visible = true;
    this.tap(i * 3 + clamp((f - 0.25) / 0.72, 0, 1) * 3, TAP.nut);
  }

  // --- the wheels in the hands ----------------------------------------------------------------------------
  private node(x: number, up: number, z: number, face: number, lie = 0, near = 0): Node { return { p: V(x, this.floor(x, z) + up, z), face, lie, near }; }
  private offHub(out: number, face: number): Node { return { p: V(Math.sign(WHEELS[this.which][0]) * out, 0, 0).applyQuaternion(this.tilt).add(this.hub), face, lie: 0, near: 1 }; }
  private offRack(back: number): Node { return { p: V(0, 0, -back).applyQuaternion(this.tilt).add(this.rack), face: Math.PI / 2, lie: 0, near: 1 }; }

  /** where a wheel is on its way after t seconds at `pace` m/s; true at the end. It rolls as far as it goes. */
  private carry(c: Carried, way: Node[], t: number, pace: number) {
    const cost = [0];
    for (let i = 1; i < way.length; i++) { const a = way[i - 1], b = way[i]; cost.push(cost[i - 1] + Math.max(a.p.distanceTo(b.p), 0.2 + 0.45 * Math.abs(a.face - b.face) + 0.4 * Math.abs(a.lie - b.lie))); }
    // (gently off, and gently home)
    const all = cost[cost.length - 1], T = all / pace + 0.6, u = clamp(t / T, 0, 1), e = 0.3 / T, d = (u < e ? (u * u) / (2 * e) : u > 1 - e ? 1 - e - ((1 - u) * (1 - u)) / (2 * e) : u - e / 2) / (1 - e) * all;
    let i = 1;
    while (i < way.length - 1 && d > cost[i]) i++;
    const f = clamp((d - cost[i - 1]) / (cost[i] - cost[i - 1]), 0, 1), a = way[i - 1], b = way[i], p0 = way[Math.max(0, i - 2)].p, p3 = way[Math.min(way.length - 1, i + 1)].p;
    // a smooth line through the places
    const cr = (q0: number, q1: number, q2: number, q3: number) => { const m1 = (q2 - q0) / 2, m2 = (q3 - q1) / 2, f2 = f * f, f3 = f2 * f; return (2 * f3 - 3 * f2 + 1) * q1 + (f3 - 2 * f2 + f) * m1 * 0.6 + (3 * f2 - 2 * f3) * q2 + (f3 - f2) * m2 * 0.6; };
    const p = c.g.position.set(cr(p0.x, a.p.x, b.p.x, p3.x), cr(p0.y, a.p.y, b.p.y, p3.y), cr(p0.z, a.p.z, b.p.z, p3.z));
    const s = f * f * (3 - 2 * f), face = lerp(a.face, b.face, s), lie = lerp(a.lie, b.lie, s), near = lerp(a.near, b.near, s);
    // (over every rise on the way; and tipping over, or up again, it stands on its edge)
    p.y = Math.max(p.y, this.floor(p.x, p.z) + WR * Math.cos(lie) + 0.14 * Math.sin(lie) - 0.01);
    if (c.was) c.roll += (((p.x - c.was.x) * Math.sin(face) + (p.z - c.was.z) * Math.cos(face)) / WR) * (1 - near) * Math.cos(lie);
    (c.was ??= V(0, 0, 0)).copy(p);
    c.g.quaternion.setFromAxisAngle(_y, face).multiply(_q.setFromAxisAngle(_z, lie)).multiply(_q.setFromAxisAngle(_x, c.roll)).premultiply(_r.identity().slerp(this.tilt, near));
    return u === 1;
  }

  /** where the old wheel lies meanwhile: ahead of the hub, face up */
  private lying(): Node { const [x, z] = WHEELS[this.which]; return this.node(x + Math.sign(x) * 0.78, 0.14, z + (z > 0 ? 0.98 : 1.2), this.face, Math.PI / 2); }
  private get face() { return WHEELS[this.which][0] > 0 ? 0 : Math.PI; }

  /** jacked up: both wheels come off their places */
  private begin() {
    const { jeep, old } = this, w = jeep.phys.wheels[this.which];
    this.go('swap');
    old.roll = w.lx > 0 ? w.spin : -w.spin; old.was = null;
    this.new.roll = this.spareRoll; this.new.was = null;
    jeep.wheelSpins[this.which].visible = jeep.spare.visible = false;
    old.g.visible = this.new.g.visible = this.bare.visible = true;
    this.carry(old, [this.offHub(0, this.face), this.offHub(0.3, this.face)], 0, 1);
    this.carry(this.new, [this.offRack(0), this.offRack(0.35)], 0, 1);
  }
  /** how the spare sits on the tailgate: turned by so much since it was put there */
  private spareRoll = 0;

  private swap(w: { flat: number; spin: number; lx: number }) {
    const { jeep, face } = this, [x, z] = WHEELS[this.which], s = Math.sign(x), quarter = Math.PI / 2;
    const down = this.carry(this.old, [this.offHub(0, face), this.offHub(0.32, face), this.node(x + s * 0.6, WR + 0.01, z + 0.35, face, 0.12), this.lying()], this.t, 1.25);
    if (down) this.tap(1, TAP.wheel);
    const t = Math.max(0, this.t - 0.7);
    const way = [this.offRack(0), this.offRack(0.4), this.node(s * 0.5, 0.72, -3.0, quarter), this.node(s * 1.4, WR, -3.0, (face + quarter) / 2), this.node(s * 2.0, WR, -2.3, face)];
    if (z > 0) way.push(this.node(s * 2.0, WR, -1, face), this.node(s * 1.95, WR, z - 1.1, face));
    way.push(this.node(s * 1.62, WR, z - 0.08, face), this.offHub(0.3, face), this.offHub(0, face));
    // the tyre is whole as soon as the flat one is out of the way (with the wheel in the air nobody sees it come)
    w.flat = 1 - smoothstep(this.t, 1.2, 3.2);
    if (!this.carry(this.new, way, t, 1.9) || w.flat > 0) return;
    this.sound.tap(TAP.iron);
    w.spin = s > 0 ? this.new.roll : -this.new.roll;
    jeep.wheelSpins[this.which].visible = true;
    this.new.g.visible = this.bare.visible = false;
    this.go('tighten');
  }

  private stow() {
    const { jeep, face, old } = this, [x, z] = WHEELS[this.which], s = Math.sign(x), quarter = Math.PI / 2, l = this.lying();
    const way = [l, this.node(s * 1.95, WR, l.p.z - 0.25, face), this.node(s * 2.0, WR, Math.min(-0.6, z), face), this.node(s * 2.0, WR, -2.3, face), this.node(s * 1.4, WR, -3.0, (face + quarter) / 2), this.node(s * 0.5, 0.72, -3.0, quarter), this.offRack(0.4), this.offRack(0)];
    const home = this.carry(old, way, this.t, 2.5);
    this.tap(this.t > 0.35 ? 1 : 0, TAP.wheel);
    if (!home) return;
    // on its carrier, turned the way it came
    this.spareRoll = old.roll;
    jeep.spare.quaternion.setFromAxisAngle(_y, quarter).multiply(_q.setFromAxisAngle(_x, old.roll));
    jeep.spare.visible = true;
    old.g.visible = false;
    this.sound.tap(TAP.iron);
    this.done();
  }

  private done() {
    this.go('none');
    this.which = -1;
    this.jeep.jack.lift = this.jeep.jack.body = 0;
    this.calm = CALM[1];
    this.again();
    this.say(null);
    this.hud.camped(false);
    this.chase.stage(null);
    this.hud.message('Good to go. The old tyre is plugged, and rides on the back as your spare', 5);
  }

  /** the jack under the frame's rail, the bare hub, the lantern */
  private tools() {
    const { jack, ram, lever, lantern, step, jeep } = this, [x, z] = WHEELS[this.which], s = Math.sign(x), h = this.t;
    const inK = step === 'set' ? smoothstep(this.k, 0.25, 0.9) : step === 'stow' ? 1 - smoothstep(h, 0.1, 0.6) : 1;
    const jz = z > 0 ? z - 0.55 : z + 0.6, jx = s * RAIL.x;
    // slid in from the side
    const px = jx + s * (1 - inK) * 1.1;
    jack.position.set(px, this.floor(px, jz), jz);
    jack.rotation.y = s > 0 ? 0 : Math.PI;
    jack.visible = inK > 0.01;
    jack.scale.setScalar(clamp(inK * 3, 0.01, 1));
    const rail = _a.set(jx, RAIL.y, jz).applyQuaternion(this.tilt).y + this.raised(jeep);
    ram.position.y = 0.2;
    ram.scale.y = lerp(0.05, Math.max(0.05, rail - this.floor(jx, jz) - 0.2), step === 'set' ? smoothstep(this.k, 0.85, 1) : step === 'stow' ? 1 - smoothstep(h, 0, 0.15) : 1);
    lever.position.set(0.07, 0.09, 0);
    lever.rotation.z = 0.1 + 0.42 * this.handle;
    this.bare.position.copy(this.hub);
    this.bare.quaternion.copy(this.tilt).multiply(_q.setFromAxisAngle(_y, this.face));
    const lz = z > 0 ? z - 1.2 : z - 0.72;
    lantern.position.set(s * 1.3, this.floor(s * 1.3, lz) + 0.1, lz);
    lantern.visible = this.lamp > 0.02;
  }
  /** how far the body's own origin hangs above the work's (Jeep.syncObject) */
  private raised(jeep: Jeep) { return _b.copy(jeep.group.position).sub(jeep.pos).dot(jeep.phys.up); }

  private light(dt: number) {
    const e = eveningOf(this.day.time), lit = this.on && this.step !== 'stow' ? smoothstep(e, 1.7, 2.7) : 0;
    this.lamp += (lit - this.lamp) * Math.min(1, dt * 2.5);
    if (this.dark > 0.5 && (this.on || this.borrowed)) {
      const [x, z] = WHEELS[this.which < 0 ? 0 : this.which], s = Math.sign(x), q = this.lamp * smoothstep(this.dark, 0.5, 1);
      this.glass.color.setScalar(0.35 + 8 * q);
      if (this.which >= 0) this.lamped = [[s * 1.75, 0.62, z > 0 ? z - 1.1 : z - 0.65], [s * 0.75, 0.35, z + 0.15]];
      this.jeep.lend(this.lamped[0], this.lamped[1], 1.15, 4.5 * q);
      this.borrowed = true;
    } else if (this.borrowed) { this.jeep.giveBack(); this.borrowed = false; }
    // the last of the work is put away
    this.work.visible = this.on;
  }
  private lamped = [[0, 0, 0], [0, 0, 1]];

  // --- the camera -----------------------------------------------------------------------------------------
  private stand(a: number, out: THREE.Vector3) {
    const [x, z] = WHEELS[this.which], s = Math.sign(x);
    out.set(x + s * Math.cos(a) * 3.9, 0.6, z + Math.sin(a) * 3.9).applyMatrix4(this.work.matrixWorld);
    out.y = Math.max(out.y, this.world.ground(out.x, out.z, this.g).h + 1.05);
    return out;
  }
  /** a clear view of the wheel, from beside it and a little ahead or behind */
  private aim() {
    const [x, z] = WHEELS[this.which], w = V(x, 0.5, z).applyMatrix4(this.work.matrixWorld);
    let least = 1e9;
    for (const a of [0.45, -0.4, 0.7, -0.65, 0.1, 0.95, -0.9]) {
      const p = this.stand(a, _b);
      let cost = Math.abs(Math.abs(a) - 0.45) + (a < 0 ? 0.15 : 0) + Math.max(0, p.y - w.y - 1.2);
      if (!this.colliders.free(p.x, p.z, 0.6)) cost += 3;
      for (const f of [0.25, 0.5, 0.75]) { const gx = lerp(p.x, w.x, f), gz = lerp(p.z, w.z, f); if (this.world.ground(gx, gz, this.g).h > lerp(p.y, w.y, f) - 0.15) cost += 2; if (!this.colliders.free(gx, gz, 0.2)) cost += 1; }
      if (cost < least) { least = cost; this.side = a; }
    }
  }
  private watch() {
    const [x, z] = WHEELS[this.which];
    this.stand(this.side + 0.05 * Math.sin(this.age * 0.25), this.pos);
    this.look.set(x * 0.9, 0.78, z * 0.92).applyMatrix4(this.work.matrixWorld);
    this.chase.stage(this.pos, this.look, SECS.set, 1);
  }
}
const _a = V(0, 0, 0), _b = V(0, 0, 0), _s = V(0, 0, 0), _x = V(1, 0, 0), _y = V(0, 1, 0), _z = V(0, 0, 1);
const _q = new THREE.Quaternion(), _r = new THREE.Quaternion(), _m = new THREE.Matrix4(), _inv = new THREE.Matrix4();
