import * as THREE from 'three';
import type { Colliders } from './colliders';
import type { Scatter } from './scatter';
import type { Ride } from './ride';
import type { Clock } from './clock';
import type { Hud } from './hud';
import type { Sound } from './sound';
import { lanternGeometry } from './camp';
import { clothes } from './clothes';
import { eveningOf } from './daytime';
import { HOLLOW, NUT_AT, NUT_TO, PALM, leather, prepare } from './hands';
import { TAP } from './jeepsound';
import { Mechanic } from './mechanic';
import { Rider } from './rider';
import { LIMP } from './slack';
import { JOB } from './together/doing';
import { SAG, type Ground, type World } from './vehicle';
import { Tyred } from './wheelset';
import { BODY, BRACE, LEVER, PLUGGER, SOCKET, brace, hub, jack, lever, nut, nutAngle, plugger } from './wheeltools';

// Flat tyres. The stones lying off the road are the ones you see, and a wheel driven over them slowly comes to no harm.
// Fast, each one wears at the tyres, the bigger the more, until one is cut. The air goes, the wheel sags and drags,
// and the car limps on for as long as you like. Stopped on level ground, F changes the wheel. You get out and do it with your
// own hands, seen with your own eyes (mechanic.ts): the jack goes under, the nuts are loosened with the wheel still on the
// ground, it is jacked up, the nuts come off, the wheel too; the spare is fetched (from the jeep's tailgate, or from under the
// back of the pickup) and put on, let down, and its nuts tightened. The old tyre is plugged and takes its place, so there is
// always a spare. The heavy work (nuts, jack) goes on only while F is held. It costs time, nothing else. What is not built on
// wheelset.ts never has a tyre cut. Each vehicle has tyres of its own: a flat one waits until you are back in it.
//
// Everything the hands do is drawn in the frame of the standing car, `work`: x to its left, z ahead, y = 0 about where the
// ground is. Only the picture of the car is jacked up (Tyred.jack); its physics stands on four wheels all along.

const { clamp, lerp, smoothstep } = THREE.MathUtils;
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const NAME = ['front left', 'front right', 'rear left', 'rear right'];

/** how many hard knocks from stones the tyres take before one is cut (a number in between, a new one each time) */
const TAKES = [14, 32];
/** no harm comes to them for so long (s) after setting out, and after a wheel was changed */
const CALM = [45, 180];
/** how long the air takes to go (s) */
const LEAK = 6;
/** how far out the jack stands before it is pushed under */
const READY = 0.95;
/** the wheel's height off the ground on the jack, and the body's there, with a whole tyre on it (m) */
const CLEAR = 0.05, RAISE = 0.15;
const PUMPS = 5;
/** at the end: when the jack is away, how long each plug takes, and when the old tyre is whole (s) */
const STOW = { jack: 1.7, plug: 0.66, whole: 1.7 + 0.8 + 3 * 0.66 + 0.2 };
/** for a spare under the back: how far behind it you are, down on your knees, and how high your eyes are then (m); and how far round to its near edge you take hold of it (rad) */
const UNDER = { back: 1.26, eyes: 0.5 }, NEAREST = 1.05;
/** how far the brace is turned for each (rad, to either side of level) */
const HEAVE = 0.65;
/** a nut taken off, or put on, by hand (s); how far it comes along its bolt meanwhile (m), and how far the hand turns it (rad, from here to there) */
const EACH = 0.5, OUT = 0.022, TWIST = [-0.55, 0.65];
/** half as long as a nut is (m) */
const HALF = 0.01;

type Step = 'none' | 'set' | 'loosen' | 'jack' | 'off' | 'swap' | 'on' | 'lower' | 'tighten' | 'stow';
/** what is done while the key is held: how long it takes (each: for one nut), and how long until the hands are ready for it (s) */
const HELD: Partial<Record<Step, { secs?: number; each?: number; ready: number; say: string }>> = {
  loosen: { each: 0.72, ready: 0.95, say: 'Hold to loosen the nuts' }, jack: { secs: 2.8, ready: 1, say: 'Hold to jack it up' },
  lower: { secs: 1.5, ready: 0.75, say: 'Hold to let the jack down' }, tighten: { each: 0.64, ready: 0.95, say: 'Hold to tighten the nuts' },
};

/** a place on a carried wheel's way: where, which way its face looks (0: +x, half a turn: -x), how far it lies over, how much
 *  it still belongs to the jacked-up car (0..1); where you are then, from it (x, z), how high your eyes are, and whether you roll it on
 *  or have it in both hands on the way there; and how many times as long it takes there as elsewhere */
interface Node { p: THREE.Vector3; face: number; lie: number; near: number; by: [number, number, number]; roll: boolean; care?: number }
/** a wheel in the hands: its mesh, how far it has rolled, where it was last; and how it is just now */
interface Carried { g: THREE.Group; roll: number; was: THREE.Vector3 | null; more: number; face: number; lie: number; p: number }
/** where a loose nut is */
type Where = 'stud' | 'fist' | 'palm' | 'ground';
/** the tyres of one vehicle, and what they have been through */
interface Tyres {
  /** the wheel that is flat, or -1; its air is still going */
  which: number; leaking: boolean;
  /** what the tyres have taken, and what they can; how long nothing will happen to them (s) */
  wear: number; takes: number; calm: number;
  /** the stone under each wheel, and where each was a moment ago */
  stones: number[]; from: THREE.Vector3[];
  /** the cut in the tyre: where round the wheel, and how much the tyre was rubbed since; how the spare sits in its place: turned by so much since it was put there */
  hole: number; rub: number; spareRoll: number;
  /** the old wheel and the spare, for the hands; and what a wheel leaves bare (made with the first cut) */
  old: Carried; new: Carried; bare: THREE.Group | null;
  /** how many of the materials made here reflect its sky */
  mats: number;
}

export class Flat {
  readonly work = new THREE.Group();
  step: Step = 'none';
  /** breakdowns wanted (F; kept between visits) */
  enabled = localStorage.getItem('jullay.breakdowns') !== 'off';
  /** the tyres of each vehicle that was driven, and of the one you are in */
  private all = new Map<Tyred, Tyres>();
  private own!: Tyres;
  // the job: how far this step is (0..1), seconds in it, the light
  private k = 0;
  private t = 0;
  private dark = 0;
  private lamp = 0;
  private borrowed = false;
  private count = 0;
  /** your hands are at it (not waiting for the key) */
  private busyHands = false;
  private said: string | null = null;
  /** the last one you drove that can have a flat tyre; and you are in it now */
  private jeep!: Tyred;
  private here = false;
  /** the wheel's place: which side (+1 left), where along the car, where the jack is from there (+1 ahead), and the jack's own place */
  private s = 1;
  private z = 0;
  private d = 1;
  private jz = 0;
  /** what the hands have done so far: the jack in (0..1) and its ram up to the frame, the wheel jacked up, the lever; the brace taken up, and turned */
  private inK = 0;
  private ramK = 0;
  private jackUp = 0;
  private handle = 0;
  private wield = { up: 0, phi: 0, at: V(), to: V() };
  /** how the hub is turned; the part of the way the swap is at, and when that began; the way round to the spare */
  private turned = 0;
  private leg = 0;
  private since = 0;
  private way: THREE.CatmullRomCurve3 | null = null;
  private nuts: { m: THREE.Mesh; at: Where; out: number }[] = [];
  private pool: { m: THREE.Mesh; at: Where; out: number }[] = [];
  /** you light your work with the lantern, or (away from it) with the torch on your head; and how far it is lit */
  private torch = false;
  private lit = { torch: false, k: 1 };
  // everything there is to see: made when the first tyre is cut
  private put = (g: THREE.Object3D, geo: THREE.BufferGeometry, mat: THREE.Material) => { const m = new THREE.Mesh(geo, mat); m.castShadow = m.receiveShadow = true; g.add(m); return m; };
  private me: Mechanic | null = null;
  private rider!: Rider;
  private mats: THREE.MeshStandardMaterial[] = [];
  private jackG = new THREE.Group();
  private ram = new THREE.Group();
  private head!: THREE.Mesh;
  private lever = new THREE.Group();
  private brace = new THREE.Group();
  private tool = new THREE.Group();
  private plug!: THREE.Mesh;
  private lantern = new THREE.Group();
  private glass = new THREE.MeshBasicMaterial({ vertexColors: true });
  /** called when it has made something new to draw: a chance to get it ready before it is seen */
  ready: (() => void) | null = null;
  private g: Ground = { h: 0, road: false, water: 0, dirt: 0 };

  constructor(private world: World, private colliders: Pick<Colliders, 'free'>, private scatter: Pick<Scatter, 'stoneOn' | 'stoneSize'>, ride: Ride, private day: Clock,
    private hud: Pick<Hud, 'message' | 'prompt' | 'camped'>, private sound: Pick<Sound, 'leak' | 'tap'>) {
    const l = lanternGeometry(false), solid = new THREE.Mesh(l.solid, new THREE.MeshLambertMaterial({ vertexColors: true }));
    solid.castShadow = solid.receiveShadow = true;
    this.lantern.add(solid, new THREE.Mesh(l.glass, this.glass));
    this.work.add(this.lantern);
    this.work.visible = false;
    this.take(ride);
  }

  /** the wheel that is flat, or -1 */
  get which() { return this.own?.which ?? -1; }

  /** what you drive from now on */
  take(ride: Ride) {
    this.here = ride instanceof Tyred;
    this.say(null);
    if (!(ride instanceof Tyred) || ride === this.jeep) return;
    this.jeep = ride;
    if (this.own) { const { old, new: other, bare } = this.own; this.work.remove(old.g, other.g); if (bare) this.work.remove(bare); }
    let own = this.all.get(ride);
    if (!own) {
      const [old, other] = [0, 1].map((): Carried => ({ g: ride.wheelCopy(), roll: 0, was: null, more: 0, face: 0, lie: 0, p: 0 }));
      own = { which: -1, leaking: false, wear: 0, takes: 0, calm: CALM[0], stones: [-1, -1, -1, -1], from: ride.kind.spec.wheels.map(() => V(0, 1e9, 0)), hole: 0, rub: 0, spareRoll: 0, old, new: other, bare: null, mats: 0 };
      this.all.set(ride, own);
    }
    this.own = own;
    if (!own.takes) this.again();
    this.work.add(own.old.g, own.new.g);
    if (own.bare) this.work.add(own.bare);
    while (own.mats < this.mats.length) { const m = this.mats[own.mats++]; ride.adopt(m, m.userData.env); }
  }

  /** the tools, and you */
  private make() {
    const { own, jeep, put } = this, { n, r, x } = jeep.change.nuts;
    if (!this.me) this.tooling();
    while (this.pool.length < n) this.pool.push({ m: put(this.work, this.pool[0]?.m.geometry ?? nut(), this.mats[0]), at: 'stud', out: 0 });
    this.nuts = this.pool.slice(0, n);
    if (own.bare) return;
    this.work.add((own.bare = new THREE.Group()));
    put(own.bare, hub(n, r, x), this.mats[0]);
    // (the rubber of its flat tyre is made ready with the rest)
    jeep.limp(own.old.g, true);
    this.ready?.();
  }
  private tooling() {
    const std = (p: THREE.MeshStandardMaterialParameters, env = 1) => { const m = this.jeep.adopt(new THREE.MeshStandardMaterial({ vertexColors: true, ...p }), env); this.own.mats = this.mats.push(m); return m; };
    const metal = std({ roughness: 0.42, metalness: 0.85 }), painted = std({ roughness: 0.55 }, 0.8), cloth = std({ ...clothes(), roughness: 0.92 }), hide = std({ ...leather(), roughness: 0.7 }, 0.8);
    const { put } = this, j = jack(), l = lever(), p = plugger();
    put(this.jackG, j.body, painted); put(this.jackG, j.metal, metal);
    put(this.ram, j.ram, metal); this.head = put(this.jackG, j.head, metal);
    put(this.lever, l.metal, metal); put(this.lever, l.grip, painted);
    this.lever.position.set(SOCKET.x, SOCKET.y, 0); this.ram.position.y = BODY - 0.01;
    this.jackG.add(this.ram, this.lever);
    put(this.brace, brace(), metal);
    put(this.tool, p.metal, metal); put(this.tool, p.grip, painted); this.plug = put(this.tool, p.plug, painted);
    this.rider = new Rider(cloth, cloth, cloth, false);
    this.me = new Mechanic(this.rider, hide, this.work, (x, z) => this.floor(x, z), () => { const { eye } = this.me!; this.sound.tap(this.world.ground(eye.x, eye.z, this.g).road ? TAP.step : TAP.stone); });
    this.work.add(this.jackG, this.brace, this.tool, this.me.group);
  }

  /** at work on it: the car stands, the engine is off */
  get on() { return this.step !== 'none'; }
  /** a tyre is flat (then there is no camping: the wheel first) */
  get busy() { return this.here && this.which >= 0; }
  /** how far the work is, as the others see it (together/doing.ts), or -1: no tyre is flat */
  get part(): number {
    if (!this.busy) return -1;
    const { step, t } = this;
    if (step === 'none') return JOB.flat;
    if (step === 'swap') return [JOB.away, JOB.fetch, JOB.spare][this.leg];
    if (step === 'set') return t < 1.75 ? JOB.set : JOB.loosen;
    if (step === 'stow') return t < 0.95 ? JOB.tighten : t < STOW.jack ? JOB.clear : t < STOW.whole ? JOB.plug : JOB.back;
    return JOB[step];
  }
  /** and you at it: where your feet are, which way you look, how high your eyes are, and if your hands are busy */
  you(feet: THREE.Vector3) { const me = this.me!; me.feet(feet); return { face: me.facing, high: me.height, busy: this.busyHands }; }
  /** down at the wheel, on the side the light (from `sun`) does not reach: how far your eyes get used to the shade (0..1) */
  shade(sun: THREE.Vector3) { return this.on && !this.torch ? smoothstep(-this.s * _a.set(1, 0, 0).applyQuaternion(this.jeep.phys.q).dot(sun), -0.15, 0.25) * (1 - smoothstep(eveningOf(this.day.time), 1.7, 2.7)) : 0; }
  /** how much of the car's own lamps is left */
  get headlamps() { return 1 - smoothstep(this.dark, 0, 0.5); }

  private again() { this.own.wear = 0; this.own.takes = lerp(TAKES[0], TAKES[1], Math.random()); }

  /** Y: breakdowns or none */
  toggle() {
    if (this.on) return 'Finish the wheel first';
    if (!this.here) return 'Only the jeep and the pickup get flat tyres';
    this.enabled = !this.enabled;
    localStorage.setItem('jullay.breakdowns', this.enabled ? 'on' : 'off');
    if (this.enabled) return 'Flat tyres: on';
    const had = this.which >= 0;
    for (const [ride, own] of this.all) { if (own.which >= 0) ride.phys.wheels[own.which].flat = 0; own.which = -1; own.leaking = false; }
    this.say(null);
    return had ? 'Flat tyres: off. The tyre is whole again' : 'Flat tyres: off';
  }

  /** a tyre is cut: its air is gone in a few seconds */
  cut(i: number) {
    if (!this.here || this.which >= 0) return;
    const { own } = this;
    own.which = i;
    own.leaking = true;
    this.make();
    own.hole = Math.random() * 6; own.rub = 0;
    this.jeep.limp(this.jeep.spare, false);
    this.jeep.slack.plugs = 0;
    this.torn();
    this.hud.message(`A sharp stone has cut the ${NAME[i]} tyre`, 4);
  }

  /** the cut, and what driving on it did to the tyre */
  private torn() { const { jeep, own } = this; jeep.slack.cut(own.hole, Math.sign(jeep.kind.spec.wheels[own.which][0]), 1, Math.min(1, own.rub)); }

  /** the wheels on the stones, once a frame */
  private roll() {
    const { jeep, scatter, own } = this, v = jeep.speed;
    for (const [i, w] of jeep.phys.wheels.entries()) {
      const a = own.from[i], b = w.hit;
      if (w.contact && !w.g.road && w.g.water < 0.1 && v > 7 && a.distanceToSquared(b) < 9) {
        const s = scatter.stoneOn(a.x, a.z, b.x, b.z);
        if (s >= 0 && s !== own.stones[i] && own.calm <= 0) {
          own.wear += smoothstep(scatter.stoneSize(s), 0.12, 0.42) * clamp((v - 7) / 11, 0, 1.4);
          if (own.wear > own.takes) { this.cut(i); break; }
        }
        own.stones[i] = s;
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

  /** F: true if it was for the wheel */
  press() {
    if (!this.busy) return false;
    if (this.on) return true;
    const no = this.why();
    if (no) { this.hud.message(no); return true; }
    const { own } = this, near = this.jeep.change.jack;
    own.leaking = false;
    const w = this.jeep.phys.wheels[own.which], s = (this.s = Math.sign(w.lx));
    w.flat = 1;
    this.make();
    this.z = w.lz; this.d = w.lz > 0 ? -1 : 1; this.jz = w.lz + (w.lz > 0 ? -near[0] : near[1]);
    this.turned = w.spin;
    // (the cut is where your hands will have room for it)
    own.hole = -s * 2.05 - w.spin; this.torn();
    this.work.visible = true;
    own.old.g.visible = own.new.g.visible = own.bare!.visible = this.tool.visible = false;
    for (const n of this.pool) { n.m.visible = false; n.at = 'stud'; n.out = 0; }
    this.inK = this.ramK = this.jackUp = this.handle = this.lamp = this.leg = this.wield.up = 0;
    this.torch = this.lit.torch = false; this.lit.k = 1;
    this.go('set');
    this.pose();
    this.look(this.me!.begin.bind(this.me!));
    this.hud.camped(true);
    return true;
  }

  /** the mouse, while you are at it: you look about a little */
  peer(right: number, down: number) { this.me?.peer(right, down); }
  /** the picture is seen with your eyes */
  see(camera: THREE.PerspectiveCamera) { this.shown = true; this.me!.see(camera); }
  /** it is seen from somewhere else (the camera for photos): there is nobody in the picture */
  set shown(yes: boolean) { if (this.me) this.me.group.visible = yes; }

  private go(s: Step) { this.step = s; this.k = this.t = this.count = this.leg = this.since = 0; }
  private say(text: string | null, key = '') { if (text !== this.said) { this.said = text; this.hud.prompt(text, key); } }
  /** a knock each time `n` goes up by one */
  private tap(n: number, kind: number) { if (Math.floor(n) > this.count) { this.count = Math.floor(n); this.sound.tap(kind); } }

  /** once a frame, after the car's lamps are set (open: the game is on, and nothing else has hold of the car) */
  update(dt: number, open: boolean, held: boolean) {
    const { jeep, own } = this;
    this.sound.leak = 0;
    if (!this.here) return;
    if (!this.on) {
      if (this.which < 0) {
        if (open && this.enabled) {
          prepare(1.5); // (your gloves are made on the way, little by little: they are there before the first tyre is cut)
          if (jeep.speed > 1) own.calm -= dt;
          this.roll();
        }
      } else {
        const w = jeep.phys.wheels[this.which];
        if (own.leaking) { w.flat = Math.min(1, w.flat + dt / LEAK); this.sound.leak = Math.sqrt(1 - w.flat); own.leaking = w.flat < 1; }
        if (jeep.speed > 0.5) { own.rub += (jeep.speed * dt * w.flat) / 80; this.torn(); }
        const stopped = jeep.speed < 0.3 && open;
        if (!open) this.say(null); else if (stopped && this.why() === null) this.say('Change the wheel', 'F'); else this.say(stopped ? this.why() : `Flat tyre, ${NAME[this.which]}. Stop on level ground to change it`);
      }
    } else this.job(dt, held);
    this.dark = clamp(this.dark + dt * (this.on ? 2 : -1.4), 0, 1);
    this.light(dt);
  }

  // --- the job ------------------------------------------------------------------------------------------
  private job(dt: number, held: boolean) {
    const { jeep, step } = this, i = this.which, w = jeep.phys.wheels[i], what = HELD[step];
    this.pose();
    this.t += dt;
    this.busyHands = !what || (held && this.t >= what.ready);
    if (what) { if (this.busyHands) this.k = Math.min(1, this.k + dt / (what.secs ?? what.each! * this.nuts.length)); this.say(what.say, 'F'); }

    if (step === 'set') this.set();
    else if (step === 'loosen') { this.heave(1); if (this.k === 1) this.go('jack'); }
    else if (step === 'jack') this.pump();
    else if (step === 'off') this.unscrew();
    else if (step === 'swap') this.swap(w);
    else if (step === 'on') this.screw();
    else if (step === 'lower') {
      this.byLever(0.7); if (this.t > 0.2) this.onLever();
      this.jackUp = 1 - smoothstep(this.k, 0, 1); this.ramK = 1;
      this.tap(this.k * 3, TAP.jack);
      if (this.k === 1) { this.sound.tap(TAP.down); this.go('tighten'); }
    } else if (step === 'tighten') { this.heave(-1); if (this.k === 1) this.go('stow'); }
    else if (step === 'stow') this.stow();
    if (!this.on) return; // (that was the last of it)

    const J = jeep.jack;
    J.wheel = i;
    J.lift = this.jackUp * (CLEAR + SAG * w.flat);
    J.body = this.jackUp * (RAISE + 0.08 * w.flat);
    this.tools();
    this.me!.update(dt);
    this.inHand();
  }

  /** 0..1 between these two moments of the step, gently */
  private during(a: number, b: number) { return smoothstep(this.t, a, b); }

  // --- where you are, and what the hands hold ---
  /** crouched at the end of the jack's lever */
  private byLever(secs: number) {
    const { s, d, z, jz } = this;
    this.me!.stand('lever', this.jackX + s * 1.42, jz - d * 0.1, 1.0, _a.set(this.jackX + s * 0.5, 0.17, lerp(jz, z, 0.28)), secs);
  }
  private onLever() {
    const a = 0.1 + 0.42 * this.handle, x = this.jackX + this.s * SOCKET.x, y = this.floor(this.jackX, this.jz) + SOCKET.y;
    for (const i of [0, 1]) {
      const r = LEVER - (i ? 0.07 : 0.19);
      this.me!.bar(i, 'lever', 'lever', _a.set(x + this.s * r * Math.cos(a), y + r * Math.sin(a), this.jz), _b.set(this.s * Math.cos(a), Math.sin(a), 0).multiplyScalar(i ? -1 : 1), 0.35);
    }
  }
  private get jackX() { return this.s * lerp(READY, this.jeep.change.rail.x, this.inK); }
  /** crouched in front of the wheel (in: how much nearer) */
  private byWheel(secs: number, nearer = 0) { this.me!.stand('wheel', this.s * (1.62 - nearer), this.z, 0.88 - nearer * 0.6, _a.set(this.s * 0.95, this.hub.y + 0.02, this.z), secs); }
  /** both hands on the brace's cross bar */
  private onBrace(secs = 0.3) {
    const { wield: { at, up, phi }, s } = this, bar = _b.set(0, Math.sin(phi * up), s * Math.cos(phi * up));
    for (const i of [0, 1]) this.me!.bar(i, 'brace', 'brace', _a.copy(at).addScaledVector(_x, s * BRACE.bar).addScaledVector(bar, (i ? -1 : 1) * BRACE.grip), bar, secs);
  }
  /** the brace is somewhere between its place on the ground (up = 0) and this one */
  private lift(up: number, to: THREE.Vector3 | null) {
    const w = this.wield, { s, z, d } = this;
    if (to) w.to.copy(to);
    w.up = up;
    const gx = s * 1.03, gz = z - d * 0.55;
    w.at.set(gx, this.floor(gx + s * 0.17, gz) + 0.017, gz).lerp(w.to, up);
    w.at.x += s * 0.1 * Math.sin(Math.PI * up);
  }
  /** the middle of stud j, so far out from the hub's own middle */
  private stud(j: number, out: number, to: THREE.Vector3) {
    const { n, r } = this.jeep.change.nuts, a = nutAngle(j, n) + this.turned;
    return to.set(this.s * out, Math.cos(a) * r, Math.sin(a) * r).applyQuaternion(this.tilt).add(this.hub);
  }

  // --- the steps ---
  /** bent over in front of the flat tyre */
  private look(be: (x: number, z: number, h: number, at: THREE.Vector3) => void) { be(this.s * 2.05, this.z - this.d * 0.3, 1.2, _a.set(this.s * 0.95, 0.22, this.z + this.d * 0.08)); }
  /** a look at it; then the jack is pushed under the frame, and turned up to it */
  private set() {
    const { t } = this;
    this.say('Pushing the jack under…');
    if (t > 0.9) this.byLever(0.85); else this.look((x, z, h, at) => this.me!.stand('look', x, z, h, at));
    if (t > 1.25) this.onLever();
    this.inK = this.during(1.75, 2.5); this.ramK = this.during(2.5, 2.95);
    this.lift(0, null);
    this.tap(this.inK > 0.1 ? 1 : 0, TAP.iron);
    if (t > 3.05) this.go('loosen');
  }

  /** the brace on one nut after the other. way: 1 to loosen (each is stuck, and then gives), -1 to tighten (each gets stiff) */
  private heave(way: number) {
    const { t, wield } = this, { n: N, x, order } = this.jeep.change.nuts, n = Math.min(this.k * N, N - 1e-6), i = Math.floor(n), f = n - i;
    const go = i ? smoothstep(f, 0, 0.28) : 1, h = clamp((f - 0.3) / 0.62, 0, 1), gives = (h: number) => 0.08 * Math.min(1, h / 0.35) + 0.92 * smoothstep(h, 0.35, 0.95), turn = way > 0 ? gives(h) : 1 - gives(1 - h);
    const pull = Math.sin(Math.PI * clamp(way > 0 ? h / 0.5 : h * 2 - 1, 0, 1)), out = x + 0.004;
    this.stud(order[i], out, _c);
    if (i) _c.lerp(this.stud(order[i - 1], out, _d), 1 - go);
    _c.x += this.s * 0.06 * Math.sin(Math.PI * go);
    wield.phi = way * HEAVE * (h > 0 ? 1 - 2 * turn : 2 * go - 1);
    this.lift(this.during(0.35, 0.9), _c);
    this.byWheel(0.65, 0.05 * pull);
    if (t > 0.05) this.onBrace();
    this.tap(i + (h > (way > 0 ? 0.42 : 0.75) ? 1 : 0), TAP.nut);
  }
  /** the brace goes back on the ground */
  private layBrace() { this.lift(1 - this.during(0, 0.4), null); if (this.t < 0.38) this.onBrace(); }

  /** each stroke: the lever up, then down, and the ram a little higher */
  private pump() {
    const { t, k } = this, n = Math.min(k * PUMPS, PUMPS - 1e-6), f = n % 1;
    this.layBrace();
    if (t > 0.2) this.byLever(0.75); else this.byWheel(0.5);
    if (t > 0.4) this.onLever();
    this.jackUp = (Math.floor(n) + smoothstep(f, 0.35, 0.9)) / PUMPS;
    this.handle = f < 0.35 ? smoothstep(f, 0, 0.35) : 1 - smoothstep(f, 0.35, 0.9);
    this.tap(k * PUMPS + 0.45, TAP.jack);
    if (k < 1) return;
    this.jackUp = 1; this.handle = 0;
    this.jeep.nuts(this.jeep.wheelSpins[this.which], false);
    for (const n of this.nuts) { n.m.visible = true; n.at = 'stud'; n.out = 0; }
    this.go('off');
  }

  /** where the left hand holds the nuts, and where they lie meanwhile */
  private cup(to: THREE.Vector3) { return to.set(this.s * 0.31, -0.17, this.s * 0.11).add(this.hub); }
  private heap(to: THREE.Vector3) { const x = this.s * 1.2, z = this.z - this.d * 0.27; return to.set(x, this.floor(x, z), z); }
  private palm(up: boolean) {
    const s = this.s;
    if (up) this.me!.flat(0, 'cup', 'cup', this.cup(_a), _b.set(s * 0.25, -1, 0), _d.set(-s, 0, -s * 0.55), 0.32);
    else this.me!.flat(0, 'heap', 'heap', this.heap(_a).setY(_a.y + 2 * HALF), _y, _d.set(-s, 0, -s * 0.3), 0.32);
  }
  /** the fingertips of the right hand round nut j on its bolt, so far out, and turned by so much */
  private pinch(name: string, j: number, out: number, round: number) {
    this.stud(j, this.jeep.change.nuts.x + 0.003 + out + HALF, _a);
    this.me!.pinch(1, name, 'nut', _a, _b.set(this.s, 0, 0).applyQuaternion(this.tilt), _d.set(0, -0.55, -this.s), 0.13, round);
  }
  /** the right hand over the left one, where nut j lies in it; let: its fingers open */
  private overPalm(name: string, j: number, let_: boolean) {
    this.me!.held(0, HOLLOW[j], _a, _q);
    _a.y += 0.012;
    this.me!.pinch(1, name, let_ ? 'let' : 'nut', _a, _b.set(this.s * 0.62, 0.78, 0), _d.set(this.s * 0.2, 0, -this.s), 0.13);
  }

  /** jacked up: the nuts come off with the fingers, one after the other into the left hand, and on to the ground */
  private unscrew() {
    const t = this.t - 0.5, i = Math.floor(t / EACH), f = t / EACH - i, { n: N, order } = this.jeep.change.nuts, all = N * EACH;
    this.say('Taking the nuts off…');
    this.byWheel(0.65);
    this.palm(t < all + 0.05);
    if (t > 0 && i < N) {
      const j = order[i], n = this.nuts[j];
      n.out = OUT * smoothstep(f, 0.3, 0.64);
      if (f < 0.68) this.pinch(`off${i}`, j, n.out, lerp(TWIST[0], TWIST[1], n.out / OUT)); else { this.overPalm(`drop${i}`, j, f >= 0.94); n.at = f < 0.94 ? 'fist' : 'palm'; }
      this.tap(i + (f > 0.3 ? 1 : 0), TAP.nut);
    }
    if (t > all) for (const n of this.nuts) n.at = t > all + 0.36 ? 'ground' : 'palm';
    if (t > all + 0.55) this.begin();
  }
  /** and back on again */
  private screw() {
    const t = this.t - 0.85, i = Math.floor(t / EACH), f = t / EACH - i, { n: N, order } = this.jeep.change.nuts;
    this.say('Putting the nuts back…');
    this.byWheel(0.5);
    if (t < N * EACH) this.palm(t > -0.42);
    if (t > -0.45) for (const n of this.nuts) if (n.at === 'ground') n.at = 'palm';
    if (t > 0 && i < N) {
      const j = order[i], n = this.nuts[j];
      if (i) this.nuts[order[i - 1]].at = 'stud';
      n.out = OUT * (1 - smoothstep(f, 0.5, 0.92));
      if (f < 0.24) this.overPalm(`take${i}`, j, f < 0.08); else { n.at = f < 0.46 ? 'fist' : 'stud'; this.pinch(`on${i}`, j, n.out, lerp(TWIST[0], TWIST[1], n.out / OUT)); }
      this.tap(i + (f > 0.55 ? 1 : 0), TAP.nut);
    }
    if (t < N * EACH + 0.1) return;
    for (const n of this.nuts) n.m.visible = false;
    this.jeep.nuts(this.jeep.wheelSpins[this.which], true);
    this.go('lower');
  }

  /** the flat one off and on the ground, round to the back, and forward again with the spare */
  private swap(w: { flat: number; spin: number }) {
    const { jeep, s, leg, own } = this, me = this.me!, t = this.t - this.since, { under } = jeep.change;
    const next = () => { this.leg++; this.since = this.t; this.count = 0; };
    if (leg === 0) {
      this.say('Taking the flat tyre off…');
      const down = this.carry(own.old, this.wayOff(), t - 0.35, 1.35, 1);
      this.torch = own.old.p > 0.35; // (in your hands it is in its own shadow)
      if (down) { this.sound.tap(TAP.wheel); next(); }
    } else if (leg === 1) {
      this.say('Getting the spare…');
      if (!this.way) this.way = new THREE.CatmullRomCurve3([V(me.x, 0, me.z), V(s * 2.2, 0, Math.min(me.z - 0.8, -1.7)), V(s * 1.6, 0, under ? -3.4 : -3.1), V(this.rack.x, 0, this.rack.z - (under ? UNDER.back : 0.68))], false, 'centripetal');
      const len = this.way.getLength(), T = len / 2.5 + 0.35, e = glide(t, T, 0.35), p = this.way.getPointAt(e, _a), l = this.way.getPointAt(Math.min(1, e + 0.3), _b);
      this.torch = true;
      if (e < 0.6) l.y = 1; else l.copy(this.rack);
      me.stand('walk', p.x, p.z, lerp(0.85, 1.5, smoothstep(t, 0, 0.6)) - (under ? (1.5 - UNDER.eyes) * smoothstep(e, 0.72, 1) : 0.08 * smoothstep(e, 0.8, 1)), l, 0.01);
      // the tyre is whole as soon as the flat one is out of the way (with the wheel in the air nobody sees it come)
      w.flat = 1 - smoothstep(e, 0.1, 0.9);
      if (t < T) return;
      this.way = null;
      jeep.spare.visible = false; own.new.g.visible = true;
      own.new.roll = own.spareRoll;
      this.fit();
      next();
      this.carry(own.new, this.wayOn(), 0, 1, 1);
    } else {
      this.say('The spare goes on…');
      w.flat = 0;
      const home = this.carry(own.new, this.wayOn(), t - 0.3, 2, 1);
      this.torch = own.new.p < 0.72;
      if (!home) return;
      this.sound.tap(TAP.iron);
      w.spin = s * own.new.roll;
      jeep.wheelSpins[own.which].visible = true;
      own.new.g.visible = own.bare!.visible = false;
      this.go('on');
    }
  }
  /** off the studs, and on to the ground, face up */
  private wayOff() {
    const { s, z, face } = this, { R } = this.jeep.change, by: Node['by'] = [s * 0.64, 0, 0.88];
    const way = [this.offHub(0, by), this.offHub(0.32, by), this.node(s * 1.53, R + 0.05, z + 0.35, face, [s * 0.62, -0.04, 0.95], 0.12)];
    // (the jack of a rear wheel has its lever there)
    if (z < 0) way.push(this.node(s * 1.6, R + 0.22, z + 0.72, face, [s * 0.62, -0.1, 0.98], 0.2));
    way.push(this.lying());
    return way;
  }
  /** from its place at the back, round the corner, along the side and on to the studs */
  private wayOn() {
    const { s, z, face } = this, { R, under } = this.jeep.change, on: Node['by'] = [s * 0.1, -0.64, 1.3], up: Node['by'] = [s * 0.64, 0, 0.88];
    const way = [...this.out(), this.node(s * 1.4, R, under ? -3.4 : -3.0, (face + Math.PI / 2) / 2, [-s * 0.35, -0.55, under ? 1.15 : 1.3]), this.node(s * 2.0, R, under ? -2.6 : -2.3, face, on, 0, true)];
    if (z > 0) way.push(this.node(s * 2.0, R, -1, face, on, 0, true), this.node(s * 1.95, R, z - 1.1, face, on, 0, true));
    way.push(this.node(s * 1.62, R, z - 0.08, face, [s * 0.62, -0.05, 1], 0, true), this.offHub(0.3, up), this.offHub(0, up));
    return way;
  }
  /** out of its place, and on to its edge behind the car: off the tailgate and down; or let down from under the back, pulled out flat, and stood up */
  private out(): Node[] {
    const { s } = this, { R, under } = this.jeep.change, quarter = Math.PI / 2, at: Node['by'] = [0, -0.68, 1.42];
    if (!under) return [this.offRack(0, 0, at), this.offRack(0.4, 0, at), this.node(s * 0.5, 0.72, -3.0, quarter, [0, -0.66, 1.3])];
    const { eyes, back } = UNDER, slow = (n: Node) => ({ ...n, care: 1.7 });
    return [slow(this.offRack(0, 0, [0, -back, eyes])), slow(this.offRack(0.04, 0.2, [0, -back, eyes])), slow(this.node(0, 0.14, -3.2, quarter, [0, -0.8, 0.84], -quarter)), this.node(s * 0.06, R, -3.34, quarter, [0, -0.66, 1.06]), this.node(s * 0.5, R, -3.4, quarter, [0, -0.6, 1.1])];
  }
  /** the spare has to come to the hub with its holes over the studs: how much more it has to turn on the way there */
  private fit() { this.arrive(this.own.new, this.wayOn(), 2, (2 * Math.PI) / this.nuts.length, (c) => this.s * this.turned - c.roll); }
  /** makes a wheel turn as much more on its way as it lacks (`off`, any number of `one`s apart) at the end of it */
  private arrive(c: Carried, way: Node[], pace: number, one: number, off: (c: Carried) => number) {
    const { roll } = c;
    c.was = null; c.more = 0;
    for (let t = 0; !this.carry(c, way, t, pace, 0); t += 0.01);
    const lack = off(c);
    c.roll = roll; c.was = null; c.more = lack - one * Math.round(lack / one);
  }

  /** the jack is pulled out; the old tyre is plugged, rolled round and put where the spare was */
  private stow() {
    const { jeep, s, face, own, t } = this, { old } = own, { R, under } = jeep.change, me = this.me!, CUT = jeep.slack.at, l = this.lying(), P = STOW.jack, EVERY = STOW.plug, C = STOW.whole;
    if (t < P) {
      this.say('Taking the jack away…');
      this.layBrace();
      if (t > 0.2) this.byLever(0.7); else this.byWheel(0.5);
      if (t > 0.4) this.onLever();
      this.ramK = 1 - this.during(0.75, 0.95); this.inK = 1 - this.during(0.95, 1.55);
      this.tap(t > 1 ? 1 : 0, TAP.iron);
      return;
    }
    this.torch = true;
    // the cut lies in front of you, with the wheel on its back; the plugs go in side by side along it, aslant
    const n = (t - P - 0.8) / EVERY, i = clamp(Math.floor(n), 0, 2), f = clamp(n - i, 0, 1), to = this.cutTo(_r3), hole = _c.copy(l.p).addScaledVector(to, CUT - (i - 1) * 0.0077).add(_a.set(to.z, 0, -to.x).multiplyScalar((i - 1) * 0.011));
    hole.y += 0.126;
    if (t < C) {
      this.say('Plugging the old tyre…');
      me.stand('plug', l.p.x + s * 0.76, l.p.z - s * 0.03, 0.86, _a.copy(l.p).addScaledVector(to, CUT - 0.05), 0.75);
      const depth = n < 0 ? -0.07 : lerp(-0.055, 0.036, smoothstep(f, 0.12, 0.5)) - 0.091 * smoothstep(f, 0.66, 0.95), into = _d.set(-s * 0.2, -0.74, s * 0.64).normalize(); // (your hand comes from the right of the cut, so that you see it)
      me.flat(0, 'steady', 'drape', _a.set(l.p.x + s * 0.21, l.p.y + 0.122, l.p.z + s * 0.2), _b.set(0, 1, 0), _r3.set(-s, 0, -s * 0.1), 0.4);
      me.bar(1, 'plug', 'plug', _a.copy(hole).addScaledVector(into, depth - PLUGGER), _b.set(-s * 0.4, 0.6, s * 0.6).cross(into), 0.78, into); // (there when you are)
      this.tool.visible = true;
      this.plug.visible = f < 0.55 || n < 0;
      if (n > 0) { jeep.slack.plugs = i + (f > 0.45 ? 1 : 0); this.tap(i + (f > 0.3 ? 1 : 0), TAP.soft); }
      // (and a little air from the bottle)
      const air = this.during(C - 0.6, C + 0.1);
      this.sag = 1 - air; this.sound.leak = air > 0 ? 0.25 : 0;
      return;
    }
    this.say(under ? 'The old tyre goes under the back…' : 'The old tyre goes on the back…');
    this.tool.visible = false; this.sag = 0;
    const back: Node['by'] = [s * 0.1, 0.64, 1.3], rz = Math.min(-0.6, this.z);
    const way = [l, this.node(s * 1.95, R, l.p.z - 0.25, face, [s * 0.45, 0.35, 1.15])];
    if (this.z > 0) way.push(this.node(s * 2.0, R, rz, face, back, 0, true));
    way.push(this.node(s * 2.0, R, under ? -2.6 : -2.3, face, back, 0, true), this.node(s * 1.4, R, under ? -3.4 : -3.0, (face + Math.PI / 2) / 2, [s * 0.5, -0.36, under ? 1.12 : 1.25]), ...this.out().reverse());
    const home = this.carry(old, way, t - C - 0.3, 2.5, -1);
    this.tap(this.t > C + 0.8 ? 5 : 0, TAP.wheel);
    if (!home) return;
    // on its carrier, turned the way it came, and with the plugs in it
    own.spareRoll = old.roll;
    jeep.stowed(old.roll, jeep.spare.quaternion);
    jeep.limp(old.g, false); jeep.limp(jeep.spare, true); jeep.slack.stand(0, 0);
    jeep.spare.visible = true;
    old.g.visible = false;
    this.sound.tap(TAP.iron);
    this.done();
  }
  /** how far the old tyre is without air (0..1) */
  private sag = 1;

  /** the frame of the work: the car as its physics has it, not as it hangs on the jack */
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

  // --- the wheels in the hands ----------------------------------------------------------------------------
  private node(x: number, up: number, z: number, face: number, by: Node['by'], lie = 0, roll = false): Node { return { p: V(x, this.floor(x, z) + up, z), face, lie, near: 0, by, roll }; }
  private offHub(out: number, by: Node['by']): Node { return { p: V(this.s * out, 0, 0).applyQuaternion(this.tilt).add(this.hub), face: this.face, lie: 0, near: 1, by, roll: false }; }
  private offRack(back: number, down: number, by: Node['by']): Node { return { p: V(0, -down, -back).applyQuaternion(this.tilt).add(this.rack), face: Math.PI / 2, lie: this.jeep.change.under ? -Math.PI / 2 : 0, near: 1, by, roll: false }; }

  /** where a wheel is on its way after t seconds at `pace` m/s, and you with it; true at the end. It rolls as far as it goes.
   *  ahead: 1 if you roll it towards the car's front, -1 towards its back, 0: only the wheel, nobody is there yet */
  private carry(c: Carried, way: Node[], t: number, pace: number, ahead: number) {
    const cost = [0], { R } = this.jeep.change;
    for (let i = 1; i < way.length; i++) { const a = way[i - 1], b = way[i]; cost.push(cost[i - 1] + Math.max(a.care ?? 1, b.care ?? 1) * Math.max(a.p.distanceTo(b.p), 0.2 + 0.45 * Math.abs(a.face - b.face) + 0.4 * Math.abs(a.lie - b.lie))); }
    // (gently off, and gently home)
    const all = cost[cost.length - 1], T = all / pace + 0.6, u = glide(t, T, 0.3), d = u * all;
    let i = 1;
    while (i < way.length - 1 && d > cost[i]) i++;
    const f = clamp((d - cost[i - 1]) / (cost[i] - cost[i - 1]), 0, 1), a = way[i - 1], b = way[i], p0 = way[Math.max(0, i - 2)].p, p3 = way[Math.min(way.length - 1, i + 1)].p;
    // a smooth line through the places
    const cr = (q0: number, q1: number, q2: number, q3: number) => { const m1 = (q2 - q0) / 2, m2 = (q3 - q1) / 2, f2 = f * f, f3 = f2 * f; return (2 * f3 - 3 * f2 + 1) * q1 + (f3 - 2 * f2 + f) * m1 * 0.6 + (3 * f2 - 2 * f3) * q2 + (f3 - f2) * m2 * 0.6; };
    const p = c.g.position.set(cr(p0.x, a.p.x, b.p.x, p3.x), cr(p0.y, a.p.y, b.p.y, p3.y), cr(p0.z, a.p.z, b.p.z, p3.z));
    const s = f * f * (3 - 2 * f), face = lerp(a.face, b.face, s), lie = lerp(a.lie, b.lie, s), near = lerp(a.near, b.near, s);
    // (over every rise on the way; and tipping over, or up again, it stands on its edge)
    p.y = Math.max(p.y, this.floor(p.x, p.z) + R * Math.cos(lie) + 0.14 * Math.abs(Math.sin(lie)) - 0.01);
    if (c.was) c.roll += (((p.x - c.was.x) * Math.sin(face) + (p.z - c.was.z) * Math.cos(face)) / R) * (1 - near) * Math.cos(lie);
    (c.was ??= V()).copy(p);
    const more = c.more * smoothstep(u, 0.2, 0.75);
    c.g.quaternion.setFromAxisAngle(_y, face).multiply(_q.setFromAxisAngle(_z, lie)).multiply(_q.setFromAxisAngle(_x, c.roll + more)).premultiply(_r.identity().slerp(this.tilt, near));
    c.face = face; c.lie = lie; c.p = u;
    if (u === 1) { c.roll += c.more; c.more = 0; }
    if (ahead) this.hold(c, ahead, b.roll, lerp(a.by[0], b.by[0], s), lerp(a.by[1], b.by[1], s), lerp(a.by[2], b.by[2], s));
    return u === 1;
  }

  /** you are so far from the wheel, and have it in both hands, or roll it along in front of you */
  private hold(c: Carried, ahead: number, roll: boolean, dx: number, dz: number, h: number) {
    const me = this.me!, { R } = this.jeep.change, p = c.g.position, lie = c.lie, co = Math.cos(lie), along = _a.set(Math.sin(c.face), 0, Math.cos(c.face)), face = _b.set(Math.cos(c.face) * co, Math.sin(lie), -Math.sin(c.face) * co);
    if (Math.sign(along.z || 1) !== ahead) along.negate();
    if (Math.abs(along.z) < 0.02) along.set(1, 0, 0);
    _d.copy(p); if (roll) _d.addScaledVector(along, 0.55).setY(p.y - 0.05); else _d.y += 0.06 * co;
    me.stand(c === this.own.old ? (ahead > 0 ? 'down' : 'home') : 'spare', p.x + dx, p.z + dz, h, _d, 0.45);
    if (roll) {
      // hand over hand, on the tread as it comes round, and back again
      for (const i of [0, 1]) {
        const n = (Math.abs(c.roll) * 0.62 + i * 0.5) % 1, back = clamp((n - 0.62) / 0.38, 0, 1), a = n < 0.62 ? lerp(-0.85, 0.2, n / 0.62) : lerp(0.2, -0.85, back * back * (3 - 2 * back));
        const out = _c.copy(along).multiplyScalar(Math.sin(a)).setY(Math.cos(a));
        _d.copy(p).addScaledVector(out, R + 0.004 + 0.06 * Math.sin(Math.PI * back)).addScaledVector(_r3.set(along.z, 0, -along.x), i ? -0.062 : 0.062);
        me.flat(i, 'roll', 'drape', _d, out, along, 0.25);
      }
      return;
    }
    // on both sides of the tread, a little below the middle
    // (one that lies with its outer side down is under the car: you have it by the edge that is nearest to you)
    const side = Math.sign(dz * -along.x + dx * along.z) || 1, under = Math.max(0, -Math.sin(lie)), low = 0.22 * co - NEAREST * under;
    for (const i of [0, 1]) {
      const out = _c.copy(along).multiplyScalar((i ? -1 : 1) * side * Math.cos(low)); out.y -= Math.sin(low);
      if (under) { _s.set(under * Math.cos(c.face), co, -under * Math.sin(c.face)); out.y += Math.sin(low); out.addScaledVector(_s, -Math.sin(low)); }
      _d.copy(p).addScaledVector(out, R + 0.002).addScaledVector(face, 0.045);
      _r3.copy(face).negate();
      if (under) _r3.multiplyScalar(co).addScaledVector(along, (i ? -1 : 1) * side * -Math.sin(low) * under).addScaledVector(_s, -Math.cos(low) * under).normalize();
      me.flat(i, 'sides', 'flat', _d, out, _r3, 0.3);
    }
  }

  /** where the old wheel lies meanwhile: ahead of the hub, face up */
  private lying(): Node { return this.node(this.s * 1.6, 0.14, this.z + 1.2, this.face, [this.s * 0.62, -0.3, 0.85], Math.PI / 2); }
  private get face() { return this.s > 0 ? 0 : Math.PI; }

  /** the nuts are off: the old wheel comes away in your hands */
  private begin() {
    const { jeep, own, s } = this, { old } = own, w = jeep.phys.wheels[own.which];
    this.go('swap');
    old.roll = s * w.spin; old.was = null; old.more = 0;
    jeep.limp(old.g, true);
    // (the copy's outer side is +x: its cut is the other way round on the right of the car)
    jeep.slack.cut(s * own.hole, 1, 1, Math.min(1, own.rub));
    jeep.nuts(old.g, false); jeep.nuts(own.new.g, false);
    jeep.wheelSpins[own.which].visible = false;
    old.g.visible = own.bare!.visible = true;
    this.sag = 1;
    // (the cut comes to lie where you will plug it)
    this.arrive(old, this.wayOff(), 1.35, 2 * Math.PI, () => Math.atan2(_a.copy(this.cutTo(_c)).dot(_b.set(0, 0, 1).applyQuaternion(old.g.quaternion)), _a.dot(_b.set(0, 1, 0).applyQuaternion(old.g.quaternion))) - s * own.hole);
    this.carry(old, [this.offHub(0, [0, 0, 0]), this.offHub(0.3, [0, 0, 0])], 0, 1, 0);
  }
  /** from the middle of the old wheel on its back, the cut is this way: towards you, and a little to your right */
  private cutTo(to: THREE.Vector3) { return to.set(this.s * 0.87, 0, -this.s * 0.49); }

  private done() {
    this.go('none');
    this.own.which = -1;
    this.jeep.jack.lift = this.jeep.jack.body = 0;
    this.own.calm = CALM[1];
    this.again();
    this.say(null);
    this.hud.camped(false);
    this.hud.message(`Good to go. The old tyre is plugged, and rides ${this.jeep.change.under ? 'under' : 'on'} the back as your spare`, 5);
  }

  // --- the tools ------------------------------------------------------------------------------------------
  /** the jack, the brace, the bare hub, the lantern; and the tyre without air, wherever it is */
  private tools() {
    const { jackG, ram, lever, lantern, jeep, s, z, jz, wield } = this, { old, bare } = this.own, { rail: at } = jeep.change, jx = this.jackX, y = this.floor(jx, jz);
    jackG.position.set(jx, y, jz);
    jackG.rotation.y = this.face;
    const rail = _a.set(s * at.x, at.y, jz).applyQuaternion(this.tilt).y + this.raised(jeep), up = lerp(0.012, Math.max(0.012, rail - y - BODY - 0.039), this.ramK);
    ram.scale.y = up + 0.01;
    this.head.position.y = BODY + up;
    lever.rotation.z = 0.1 + 0.42 * this.handle;
    const phi = wield.phi * wield.up, c = Math.cos(phi), n = Math.sin(phi);
    this.brace.position.copy(wield.at);
    this.brace.quaternion.setFromRotationMatrix(_m.makeBasis(_a.set(s, 0, 0), _b.set(0, n, s * c), _c.set(0, -c, s * n)));
    if (bare!.visible) {
      bare!.position.copy(this.hub);
      bare!.quaternion.copy(this.tilt).multiply(_q.setFromAxisAngle(_y, this.face)).multiply(_q.setFromAxisAngle(_x, s * this.turned));
    }
    // (the car comes up as its tyre is whole again, and this frame with it: the wheel on the ground stays there)
    if (old.p === 1) old.g.position.y = this.lying().p.y;
    if (old.g.visible) jeep.slack.stand(old.roll, LIMP * this.sag * Math.cos(old.lie));
    const lz = z > 0 ? z - 1.2 : z - 1;
    lantern.position.set(s * 1.3, this.floor(s * 1.3, lz) + 0.1, lz);
    lantern.visible = this.lamp > 0.02;
  }
  /** what the hands have in them, once it is known where they are */
  private inHand() {
    const me = this.me!, { s } = this, { n: N, x: X } = this.jeep.change.nuts;
    if (this.tool.visible) {
      me.held(1, HANDLE, this.tool.position, _q);
      // out between the fingers; the bar for the fist lies in it
      _a.set(0, 0, -1).applyQuaternion(_q); _b.set(1, 0, 0).applyQuaternion(_q);
      this.tool.quaternion.setFromRotationMatrix(_m.makeBasis(_a, _b, _c.crossVectors(_a, _b)));
      this.tool.position.addScaledVector(_a, -PLUGGER);
    }
    for (const [j, n] of this.nuts.entries()) {
      const { m } = n;
      if (!m.visible) continue;
      if (n.at === 'stud') {
        this.stud(j, X + 0.003 + n.out, m.position);
        m.quaternion.copy(this.tilt).multiply(_q.setFromAxisAngle(_y, this.face)).multiply(_q.setFromAxisAngle(_x, s * (nutAngle(j, N) + this.turned) + (n.out / OUT) * (TWIST[1] - TWIST[0])));
      } else if (n.at === 'fist') {
        me.held(1, NUT_AT, m.position, m.quaternion);
        m.quaternion.multiply(IN_TIPS);
        m.position.addScaledVector(_a.set(1, 0, 0).applyQuaternion(m.quaternion), -HALF);
      } else if (n.at === 'palm') {
        // (on their ends, a little this way and that; they look the same way when the hand is turned over the ground)
        me.held(0, HOLLOW[j], m.position, m.quaternion);
        m.quaternion.multiply(_q.setFromAxisAngle(_z, 0.18 * Math.sin(j * 5) - Math.PI / 2)).multiply(_q.setFromAxisAngle(_x, j * 1.3));
        m.position.addScaledVector(_a.set(1, 0, 0).applyQuaternion(m.quaternion), -HALF);
      } else {
        const [x, , z] = HOLLOW[j];
        _d.set(-s, 0, -s * 0.3).normalize();
        this.heap(m.position).add(_a.set(_d.z * x + _d.x * z, 2 * HALF - 0.0005, _d.z * z - _d.x * x));
        m.quaternion.setFromAxisAngle(_z, -Math.PI / 2).multiply(_q.setFromAxisAngle(_x, j * 1.3));
      }
    }
  }
  /** how far the body's own origin hangs above the work's (Tyred.onJack) */
  private raised(jeep: Tyred) { return _b.copy(jeep.group.position).sub(jeep.pos).dot(jeep.phys.up); }

  private light(dt: number) {
    const e = eveningOf(this.day.time), dusk = this.on ? smoothstep(e, 1.7, 2.7) : 0, { s, z, lit, me } = this;
    this.lamp += (dusk - this.lamp) * Math.min(1, dt * 5);
    if (this.dark > 0.5 && (this.on || this.borrowed)) {
      // (there is one lamp for both: it goes out in one place before it is lit in the other)
      if (lit.torch !== this.torch) { lit.k -= dt * 5; if (lit.k <= 0) { lit.torch = this.torch; lit.k = 0; } } else lit.k = Math.min(1, lit.k + dt * 4);
      const q = this.lamp * smoothstep(this.dark, 0.5, 1);
      this.glass.color.setScalar(0.35 + 8 * q);
      if (this.on) {
        if (lit.torch) { _a.copy(me!.eye).setY(me!.eye.y + 0.1).applyMatrix4(_inv).toArray(this.lamped[0]); _a.copy(me!.eye).addScaledVector(me!.ahead, 6).applyMatrix4(_inv).toArray(this.lamped[1]); }
        else this.lamped = [[s * 1.75, 0.62, z > 0 ? z - 1.1 : z - 0.95], [s * 0.75, 0.35, z + 0.15]];
      }
      if (lit.torch) this.jeep.lend(this.lamped[0], this.lamped[1], 0.66, 5.5 * q * lit.k, 0xfff1d8, 1); else this.jeep.lend(this.lamped[0], this.lamped[1], 1.15, 6 * q * lit.k);
      this.borrowed = true;
    } else if (this.borrowed) { this.jeep.giveBack(); this.borrowed = false; }
    // the last of the work is put away
    this.work.visible = this.on;
  }
  private lamped = [[0, 0, 0], [0, 0, 1]];
}

/** how far along you are after t of T seconds (0..1): up to speed in e seconds, and as gently to a stop */
function glide(t: number, T: number, e: number) {
  const u = clamp(t / T, 0, 1), k = e / T;
  return u === 1 ? 1 : (u < k ? (u * u) / (2 * k) : u > 1 - k ? 1 - k - ((1 - u) * (1 - u)) / (2 * k) : u - k / 2) / (1 - k);
}

/** the handle of the plug tool in the hand, and how a nut is turned in the tips of its fingers */
const HANDLE = [0, PALM - 0.0115, 0], IN_TIPS = new THREE.Quaternion().setFromUnitVectors(V(1, 0, 0), V(...NUT_TO).normalize().negate());
const _a = V(), _b = V(), _c = V(), _d = V(), _r3 = V(), _s = V(), _x = V(1, 0, 0), _y = V(0, 1, 0), _z = V(0, 0, 1);
const _q = new THREE.Quaternion(), _r = new THREE.Quaternion(), _m = new THREE.Matrix4(), _inv = new THREE.Matrix4();
