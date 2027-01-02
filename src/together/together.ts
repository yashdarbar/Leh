// Driving together: everybody who plays is on this same map, in one room (server/), from the moment they set off. Nobody has to
// join anything. All there is to set is your name, if you like, and the voices: your own microphone, those of all others, and
// that of each of them. This is all of it in one place: the line to the room (net.ts), who is there and what they look like (person.ts, crowd.ts, tags.ts),
// what you hear of them (voice.ts, noises.ts), the sheet with the switches (panel.ts), and what you yourself send: where you
// are, some twelve times a second. Nobody asked for it, so it is quiet: it tells you once that you are not alone, and says
// nothing when it can't reach the room. The game loads it while the start screen shows (door.ts).
//
// Nobody finds out more of you than you say: you go by the name you wrote, or a made-up one, new each time, and the room keeps
// nothing. What voices would give away is in voice.ts.
import * as THREE from 'three';
import './together.css';
import { clamp } from '../noise';
import { H_SCALE, ROAD_HALF } from '../layout';
import { BY_ROAD, kmText, type Other } from '../goal';
import { makeNearest } from '../polyline';
import { worded } from '../quality';
import { roomBy } from '../spot';
import type { Ground } from '../vehicle';
import { out } from '../walls';
import { HEALTH } from './address';
import { FAR, Telling } from './camped';
import type { Place } from './camps';
import { Crowd } from './crowd';
import { JOB } from './doing';
import type { Berth, Beside, Host } from './door';
import { fetchModels } from './models';
import { Net, type End } from './net';
import { Noises } from './noises';
import { Panel, RIDES } from './panel';
import type { Person } from './person';
import { Tags } from './tags';
import { Voice } from './voice';
import { pack, state } from './wire';

/** how often where you are is sent (ms): while anything moves; no sooner than, when a lamp or the horn goes on; and when all is
 *  still, or nobody else is there */
const OFTEN = 80, SOON = 35, SELDOM = 1000;
/** on the road beside each other (m): how far from the middle; how far apart one behind the other; how close is too close */
const LANE = ROAD_HALF * 0.47, STEP = 9, TIGHT = 5;
/** you come to somebody: so far behind them (m), and rather that than to have them behind you, unless it is so much further. And no
 *  nearer to a summit than this, which you have to climb yourself */
const BEHIND = 11, RATHER = 30, SUMMIT = 22;
/** everybody begins at the same spot: so nobody is in your way until you are this far from where you began (m) */
const START = 200;
/** how long somebody can be in your way until you get through them (s) */
const PATIENCE = 4;
/** nobody is stopped by somebody of whom there has been no word for so long (ms) */
const LOST = 4000;
/** how long the game is not on the screen before you give up your place (ms); and how long until what could not be loaded is tried again (ms) */
const AWAY = 3 * 60e3, LATER = 20e3;

const get = (key: string) => { try { return localStorage.getItem(key); } catch { return null; } };
const keep = (key: string, value: string) => { try { localStorage.setItem(key, value); } catch { /* (then not) */ } };

/** somebody close by, as circles on the ground: their vehicle's, and their own if they have got out */
interface Close { p: Person; y: number; rounds: number[]; feet: boolean; hit: boolean }

/** and a camp close by: each thing that stands there (camps.ts: Place.solid) */
interface Tent { p: Person; q: Place }

export class Together {
  /** the name you wrote ('': none), and what you are called without one */
  name = get('jullay.together.name') ?? ''; readonly traveller = `Traveller ${100 + Math.floor(Math.random() * 900)}`;
  readonly net: Net; readonly voice: Voice; readonly panel: Panel;
  private noises: Noises;
  private crowd: Crowd | null = null; private tags: Tags | null = null; private making: Promise<void> | null = null;
  /** your own clock (ms), evened out as the game's time is: what you send is dated by it */
  private own = performance.now();
  private mine = state(); private sent = 0; private stirred = 0; private told = ''; private was = state();
  private foot = new THREE.Vector3(); private walk = new THREE.Vector3(); private walking = false;
  private close: Close[] = []; private tents: Tent[] = []; private pitched = new WeakMap<Person, Place>();
  /** your camp, a piece at a time */
  private tell = new Telling();
  /** who was there before you: you make room for them, and not they for you. And when you came, until that is done */
  private first = new Set<number>(); private came = 0;
  /** where you set off */
  private home = new THREE.Vector3();
  private near = makeNearest();
  /** you gave up your place for now: you stood still for long, or the game is not on the screen */
  private resting = false;
  /** you have been told that you are not alone, how to talk, and where your name goes */
  private greeted = false;

  constructor(private h: Host, private changed: () => void) {
    this.net = new Net({
      hello: () => this.dress(),
      onRoom: (note) => this.in(note.people.map((c) => c.id), note.ice, note.relay),
      onIn: () => { this.sent = 0; this.tell.again(); this.seen(); },
      onOut: (p) => { this.voice.gone(p.id); this.first.delete(p.id); this.seen(); },
      onChange: () => this.seen(),
      onSay: (from, what) => this.voice.heard(from, what),
      onEnd: (how) => this.out(how),
      onMood: () => { if (this.net.mood === 'again') this.voice.end(); this.seen(); },
    });
    this.voice = new Voice({
      you: () => this.net.you, people: () => this.net.people,
      say: (to, what) => this.net.tell({ t: 'say', to, what }),
      onMic: () => { this.net.tell({ t: 'voice', on: this.voice.mic }); this.seen(); },
    });
    this.voice.hear = get('jullay.together.hear') !== 'no';
    this.noises = new Noises(this.voice);
    this.panel = new Panel(this);
    let away: ReturnType<typeof setTimeout> | undefined;
    document.addEventListener('visibilitychange', () => {
      clearTimeout(away);
      if (!document.hidden) return this.wake();
      this.post(true, 0, true);
      away = setTimeout(() => this.rest(), AWAY);
    });
    for (const e of ['keydown', 'pointerdown', 'pointermove', 'wheel']) addEventListener(e, () => this.wake(), { capture: true, passive: true });
    // (a browser lets a page play something only after a tap or a key: the next one, as soon as somebody is there)
    for (const e of ['keydown', 'click', 'pointerup', 'touchend']) addEventListener(e, () => { if (this.here && this.net.people.size) this.voice.wake(); }, { capture: true, passive: true });
  }

  /** in the room, or on the way back into it */
  get here() { return this.net.mood === 'in' || this.net.mood === 'again'; }

  // --- coming and going by itself (door.ts)

  /** on the start screen: if somebody is there already, their shapes are made ready now, while there is time for it */
  look() {
    fetch(HEALTH, { signal: AbortSignal.timeout(8000) }).then((r) => r.json()).then((h: { people: number }) => { if (h.people) void this.ready(); }).catch(() => {});
  }
  /** you set off: from now on you are with the others */
  drive() {
    this.home.copy(this.h.me());
    // (no tent of yours goes up in somebody's camp, or right by what they drive)
    this.h.camp.taken = (x, z, r) => this.here && (this.camped(x, z, r) || [...this.net.people.values()].some((p) => p.known && Math.hypot(p.now.pos.x - x, p.now.pos.z - z) < r + 2.4));
    this.net.join();
  }
  /** your place is free for somebody else, until you are back */
  private rest() {
    if (!document.hidden || this.net.mood === 'out') return;
    this.resting = true;
    this.net.leave();
  }
  private wake() {
    if (!this.resting || document.hidden) return;
    this.resting = false;
    this.net.join();
  }

  // --- your name, and the switches (panel.ts)

  /** what the others see of you now: the room has the last word on what a name may be */
  get called() { return this.net.name || this.name || this.traveller; }
  /** you wrote another name, or none */
  call(name: string) {
    this.name = name; keep('jullay.together.name', name);
    this.net.name = '';
    this.dressed();
    this.seen();
  }

  /** your own voice: off until you switch it on, each time you play */
  async mic(on: boolean) {
    if (!this.here) return;
    this.voice.wake();
    const no = await this.voice.turn(on);
    if (!this.here) return void this.voice.turn(false); // (out of the room meanwhile)
    if (this.panel.on) { this.panel.say(no ?? ''); this.panel.show(); } else this.h.say(no ?? (this.voice.mic ? 'Microphone on. Those near you can hear you' : 'Microphone off'), no ? 5 : 3);
    this.changed();
  }
  /** everybody else's */
  hear(on: boolean) { this.voice.hear = on; keep('jullay.together.hear', on ? 'yes' : 'no'); }
  way(p: Person) { const d = this.voice.far(p); return d < 60 ? 'close enough to talk' : `${kmText((d * H_SCALE) / 1000)} away`; }
  /** go to them: why not, or null */
  go(p: Person) {
    const no = this.h.why(), to = this.other(p.id);
    if (no) return `To go there, ${no}`;
    if (!to) return 'One moment: there is no word yet of where they are';
    if (this.voice.far(p) < 20) return `${p.name} is right beside you`;
    this.panel.close();
    this.h.go(to);
    return null;
  }
  onOpen() {
    this.wake();
    this.greeted ||= this.net.people.size > 0;
    this.h.onOpen();
  }
  onClose() { this.h.onClose(); this.changed(); }

  // --- for the maps

  others(): Other[] { return this.here ? [...this.net.people.keys()].map((id) => this.other(id)).filter((o) => !!o) : []; }
  other(id: number): Other | null {
    const p = this.net.people.get(id);
    const camp = p?.told.camp, home = !!p && !!camp && Math.hypot(camp.x - p.where.x, camp.z - p.where.z) < 25;
    return p?.known ? { id, name: p.name, what: p.now.job > 0 ? 'Changing a wheel' : home ? 'In camp' : p.now.foot ? 'On foot' : RIDES[p.ride] ?? RIDES.jeep, x: p.where.x, y: p.where.y, z: p.where.z } : null;
  }

  // --- in and out

  private in(before: number[], ice?: RTCIceServer[], relay?: boolean) {
    const { net, voice } = this;
    this.first = new Set(before);
    this.came = performance.now();
    this.sent = this.stirred = 0;
    this.tell.again();
    voice.begin(ice, !!relay);
    if (voice.mic) net.tell({ t: 'voice', on: true });
    this.dressed();
    this.seen();
  }
  private out(how: End) {
    this.voice.end(); void this.voice.turn(false);
    this.noises.end();
    this.h.sound.duck(1);
    this.close.length = this.tents.length = 0;
    if (this.crowd) this.h.scene.remove(this.crowd.group);
    this.tags?.update([], this.h.camera, false);
    if (how === 'idle') this.resting = true;
    this.seen();
  }
  /** their shapes, and the shaders for them: only once there is somebody */
  private ready() {
    return (this.making ??= (async () => {
      const g: Ground = { h: 0, road: false, water: 0, dirt: 0 }, crowd = new Crowd(await fetchModels(), (x, z) => this.h.world.ground(x, z, g).h, this.h.tidy);
      crowd.update([], this.h.camera, 0, this.h.sky(), this.h.camp);
      crowd.show(true);
      await this.h.warm(crowd.group);
      crowd.show(false);
      this.tags = new Tags(crowd, this.h.landAt);
      this.crowd = crowd;
    })().catch((e) => { console.error(e); setTimeout(() => { this.making = null; }, LATER); }));
  }

  private seen() { this.panel?.show(); this.changed(); }

  private dress() { const j = this.h.jeep; return { name: this.name || this.traveller, ride: j.kind.id, paint: j.paintIndex }; }
  /** you drive something else, or in another colour, or have another name */
  dressed() { const d = this.dress(); if (this.net.mood === 'in') this.net.tell({ t: 'dress', ...d }); }

  // --- every picture

  /** the game goes on. acc: how much later it is now than where everything stands (s) */
  frame(dt: number, acc: number) {
    const { h } = this;
    if (!this.here) return;
    this.tick(dt);
    for (const p of this.net.people.values()) p.update(dt, performance.now());
    // --- how fast you walk
    const w = h.walker, out = w.on || h.flat.on, at = w.on ? w.pos : _feet;
    if (out) {
      if (!w.on) h.flat.you(at);
      if (this.walking && dt > 0) { _v.subVectors(at, this.foot).divideScalar(dt); if (_v.lengthSq() < 100) this.walk.lerp(_v, Math.min(1, dt * 10)); else this.walk.set(0, 0, 0); } else this.walk.set(0, 0, 0);
      this.foot.copy(at);
    }
    this.walking = out;
    this.about(dt);
    this.post(false, acc);
    this.hearAll(dt, h.sound.loudness);
    const { people } = this.net, now = performance.now();
    // (the room tells at once where everybody is)
    if (this.came && (now - this.came > 500 || [...this.first].every((id) => people.get(id)?.known))) { this.came = 0; this.makeRoom(); }
    if (!this.greeted && people.size && h.quiet()) {
      this.greeted = true;
      const talk = this.voice.can ? worded(' Press U to talk to whoever is near', ' To talk to whoever is near, tap the microphone') : '';
      const name = this.name ? '' : worded(talk ? ', or O to write your name' : ' Press O to write your name', `${talk && '.'} To write your name, open the menu`);
      h.say(`${people.size === 1 ? 'Somebody else is' : `${people.size} others are`} on this road too.${talk}${name}`, name ? 8 : 6);
    }
  }

  /** the game waits; still: also for what is in the picture (the photo mode) */
  wait(dt: number, still: boolean) {
    if (!this.here) return;
    this.tick(dt);
    if (!still) for (const p of this.net.people.values()) p.update(dt, performance.now());
    this.post(true, 0);
    this.hearAll(dt, 0);
  }

  /** the others in the picture, now that the camera stands where it will */
  draw() {
    const { crowd, tags, h } = this;
    if (!crowd || !tags || !this.here) return;
    if (!crowd.group.parent) h.scene.add(crowd.group);
    h.camera.updateMatrixWorld();
    crowd.update(this.net.people.values(), h.camera, h.night(), h.sky(), h.camp);
    tags.update(crowd.order, h.camera, h.names());
  }
  /** the nearest vehicles of the others, and how they moved (upscale.ts) */
  get group() { return this.here ? this.crowd?.group ?? null : null; }
  get moving() { return this.here ? this.crowd?.moving ?? NONE : NONE; }

  private tick(dt: number) {
    const now = performance.now();
    if (!this.crowd && this.net.people.size) void this.ready();
    this.own += dt * 1000;
    this.own = Math.abs(now - this.own) > 250 ? now : this.own + (now - this.own) * 0.02;
  }

  private hearAll(dt: number, loud: number) {
    const { h, voice } = this, e = h.camera.matrixWorld.elements, k = Math.hypot(e[0], e[2]) || 1, me = h.me();
    voice.stand(me.x, me.y, me.z, e[0] / k, e[2] / k);
    this.noises.update(this.net.people.values(), dt, loud);
    h.sound.duck(voice.spoken ? 0.45 : 1);
  }

  // --- where you are, for the others

  /** halt: the game waits, so nothing of it moves. at once: also if it isn't time yet */
  private post(halt: boolean, acc: number, atOnce = false) {
    if (this.net.mood !== 'in') return;
    const now = performance.now(), since = now - this.sent, { h, mine: s, was } = this, j = h.jeep, w = h.walker, { flat } = h;
    if (since < SOON && !atOnce) return;
    // (whoever changes a wheel has got out, too)
    s.foot = w.on || flat.on; s.sits = w.on && w.sits;
    s.job = flat.part; s.which = Math.max(0, flat.which);
    s.lamps = h.lamps(); s.brake = !s.foot && j.phys.braking > 0.1; s.reverse = !s.foot && j.phys.gear < 0; s.horn = !halt && h.sound.horn; s.talking = this.voice.talking;
    s.pos.copy(j.group.position); s.turn.copy(j.group.quaternion); s.feet.copy(w.pos); s.face = w.yaw; s.high = 0; s.busy = false;
    if (flat.on) { const you = flat.you(s.feet); s.face = you.face; s.high = you.high; s.busy = you.busy && !halt; }
    if (halt) s.vel.set(0, 0, 0); else if (s.foot) s.vel.copy(this.walk); else s.vel.copy(j.vel);
    s.steer = j.phys.steer;
    const mine = h.camp.shown, by = s.foot ? s.feet : s.pos, camp = mine && Math.hypot(mine.x - by.x, mine.z - by.z) < FAR ? mine : null;
    this.tell.set(camp, s.job === JOB.flat ? s.which : -1);
    if (this.tell.hurry) this.stirred = now;
    const flags = `${!!camp}${s.foot}${s.sits}${s.lamps}${s.brake}${s.reverse}${s.horn}${s.talking}${s.job}${s.busy}`;
    if (s.pos.distanceToSquared(was.pos) > 1e-4 || Math.abs(s.turn.dot(was.turn)) < 0.999998 || Math.abs(s.steer - was.steer) > 0.02 || (s.foot && (s.feet.distanceToSquared(was.feet) > 1e-4 || Math.abs(s.face - was.face) > 0.03 || Math.abs(s.high - was.high) > 0.01))) this.stirred = now;
    const some = this.net.people.size > 0;
    if (!atOnce && (flags === this.told || !some) && since < (some && now - this.stirred < 1000 ? OFTEN : SELDOM)) return;
    this.lifts();
    s.time = this.own - acc * 1000;
    // (at work on a wheel there is no room for it, and they keep what they know)
    s.part = s.job > JOB.flat ? -1 : this.tell.piece();
    this.net.state(pack(s));
    this.sent = now; this.told = flags;
    was.pos.copy(s.pos); was.turn.copy(s.turn); was.feet.copy(s.feet); was.steer = s.steer; was.face = s.face; was.high = s.high;
  }

  /** how high each wheel is, against where it is in what the others see (they have none of your springs) */
  private lifts() {
    const { lift } = this.mine, j = this.h.jeep, m = this.crowd?.model(j.kind.id);
    lift.fill(0);
    if (!m) return;
    const v = j as unknown as { model?: { front?: THREE.Object3D; rear?: THREE.Object3D }; wheelSpins?: THREE.Object3D[]; spins?: THREE.Object3D[] };
    const wheels = v.model?.front && v.model.rear ? [v.model.front, v.model.rear] : v.wheelSpins?.length ? v.wheelSpins : v.spins ?? [];
    _m.copy(j.group.matrixWorld).invert();
    for (let i = 0; i < Math.min(4, wheels.length, m.at.length); i++) lift[i] = clamp(_v.setFromMatrixPosition(wheels[i].matrixWorld).applyMatrix4(_m).y - m.at[i][1], -0.4, 0.4);
  }

  // --- bumping into each other

  /** who is so close that you could */
  private about(dt: number) {
    const { h, close } = this, me = h.me(), j = h.jeep.pos, now = performance.now();
    for (const c of close) {
      // (stuck in each other, or somebody who won't move: after a while you get through)
      c.p.touching = c.hit ? c.p.touching + dt : Math.max(0, c.p.touching - dt);
      if (c.p.touching > PATIENCE) { c.p.solid = false; c.p.touching = 0; }
    }
    close.length = 0;
    this.camps();
    // (at the start there may be a whole row of them on the road, also some who have gone for tea)
    if (me.distanceToSquared(this.home) < START * START) { for (const p of this.net.people.values()) p.solid = false; return; }
    for (const p of this.net.people.values()) {
      if (!p.known || p.quiet(now) > LOST) continue;
      const s = p.now, by = (q: THREE.Vector3) => Math.min(Math.hypot(q.x - me.x, q.z - me.z), Math.hypot(q.x - j.x, q.z - j.z)), d = by(s.pos), on = s.foot ? by(s.feet) : 99;
      if (d > 16 && on > 6) { p.solid = true; continue; }
      if (!this.crowd) continue;
      const { half, mid } = this.crowd.model(p.ride), r = half[0], long = half[2] - r, n = Math.max(2, Math.ceil((2 * long) / (1.3 * r)) + 1);
      if (d > half[2] + 4 && on > 1.5) p.solid = true;
      _v.set(0, 0, 1).applyQuaternion(s.turn);
      const rounds: number[] = [];
      for (let i = 0; i < n; i++) { const at = mid[2] + long * ((2 * i) / (n - 1) - 1); rounds.push(s.pos.x + _v.x * at, s.pos.z + _v.z * at, r); }
      close.push({ p, y: s.pos.y, rounds, feet: false, hit: false });
      if (s.foot) close.push({ p, y: s.feet.y, rounds: [s.feet.x, s.feet.z, 0.3], feet: true, hit: false });
    }
  }

  /** whose camp is so near. It stops you from when you are clear of it: it may have been pitched right where you are */
  private camps() {
    const { h, tents, crowd } = this, foot = h.walker.on || h.flat.on, me = h.me(), j = h.jeep.pos, by = foot ? me : j, as = foot ? 1 : 2;
    tents.length = 0;
    if (!crowd) return;
    for (const p of this.net.people.values()) {
      const q = p.up > 0.3 && p.told.camp ? crowd.camps.place(p) : null;
      if (!q) { p.firm = 0; continue; }
      // (and so again when something of it has moved)
      if (this.pitched.get(p) !== q) { this.pitched.set(p, q); p.firm = 0; }
      if (Math.hypot(q.x - by.x, q.z - by.z) > 16) { p.firm = as; continue; }
      if (p.firm !== as && !this.stands(q, by.x, by.z, foot ? 0.4 : 2.3)) p.firm = as;
      if (p.firm === as) tents.push({ p, q });
    }
  }
  /** does something of that camp stand within r of there? */
  private stands({ solid: s }: Place, x: number, z: number, r: number) {
    let yes = false;
    for (let i = 0; i < s.length && !yes; i += 7) out(s[i], s[i + 1], s[i + 2], s[i + 3], s[i + 4], s[i + 5], x, z, r + s[i + 6], () => { yes = true; });
    return yes;
  }
  /** and of anybody's? */
  private camped(x: number, z: number, r: number) {
    for (const p of this.net.people.values()) { const q = p.told.camp && this.crowd ? this.crowd.camps.place(p) : null; if (q && Math.hypot(q.x - x, q.z - z) < r + 12 && this.stands(q, x, z, r)) return true; }
    return false;
  }

  /** a circle (x, z, r) at the height y: what of the others it runs into. foot: it is you, walking. (A vehicle is not stopped by people: they get out of its way) */
  push(x: number, z: number, r: number, y: number, fn: (nx: number, nz: number, pen: number) => void, foot: boolean) {
    for (const { p, q: { y: at, solid: s } } of this.tents) {
      if (p.firm !== (foot ? 1 : 2) || Math.abs(at - y) > 3) continue;
      for (let i = 0; i < s.length; i += 7) out(s[i], s[i + 1], s[i + 2], s[i + 3], s[i + 4], s[i + 5], x, z, r + s[i + 6], (nx, nz, pen) => fn(nx, nz, Math.min(pen, 0.2)));
    }
    for (const c of this.close) {
      if (!c.p.solid || (c.feet && !foot) || Math.abs(c.y - y) > 3) continue;
      for (let i = 0; i < c.rounds.length; i += 3) {
        const dx = x - c.rounds[i], dz = z - c.rounds[i + 1], d = Math.hypot(dx, dz), pen = r + c.rounds[i + 2] - d;
        if (pen <= 0) continue;
        c.hit = true;
        // (not all of it at once: somebody may have come from nowhere)
        fn(d > 1e-4 ? dx / d : 1, d > 1e-4 ? dz / d : 0, Math.min(pen, 0.2));
      }
    }
  }

  // --- a place on the road among the others

  /** does nobody's vehicle stand there, and no tent? */
  private free(x: number, y: number, z: number) {
    for (const p of this.net.people.values()) { const q = p.now.pos; if (p.known && Math.abs(q.y - y) < 4 && Math.hypot(q.x - x, q.z - z) < TIGHT) return false; }
    return !this.camped(x, z, 3);
  }

  /** a free one from s on, every few metres, on the left first, or null. look: the way you face (1 or -1 along the road); skip: not the
   *  first so many; dir: the way to go on looking */
  private berth(s: number, look: number, skip: number, dir = look): Berth | null {
    const { L } = this.h, on = (at: number) => { const { start, length } = L.roads.line(at); return clamp(at, start + 14, length - 14); };
    const at = (q: number, side: number): Berth => {
      const p = L.roads.at(q), yaw = Math.atan2(p[3] * look, p[4] * look);
      return { s: q, yaw, x: p[0] + Math.cos(yaw) * LANE * side, y: p[1], z: p[2] - Math.sin(yaw) * LANE * side };
    };
    for (let k = 0, q = on(s); k < 60; k++) {
      for (const side of [1, -1]) { const b = at(q, side); if (this.free(b.x, b.y, b.z) && skip-- <= 0) return b; }
      const next = on(L.roads.along(q, dir * STEP));
      if (next === q) break;
      q = next;
    }
    return null;
  }

  /** you have just set off, and somebody stands there already (everybody begins at the same spot): a little further on, then */
  private makeRoom() {
    const at = this.h.starting();
    if (!at) return;
    // (somebody who is moving will be gone in a moment)
    const j = this.h.jeep, taken = [...this.net.people.values()].some((p) => this.first.has(p.id) && p.known && p.now.vel.lengthSq() < 9 && p.now.pos.distanceTo(j.pos) < TIGHT);
    if (!taken) return;
    const p = this.h.L.roads.at(at.s), look = Math.sin(j.yaw) * p[3] + Math.cos(j.yaw) * p[4] < 0 ? -1 : 1;
    // (not always the nearest: several may set off at the same moment)
    const from = this.h.L.roads.along(at.s, look * STEP), to = this.berth(from, look, Math.floor(Math.random() * 3)) ?? this.berth(from, look, 0);
    if (to) this.h.park(to);
  }

  /** it is dark, and you come to this one: where to stand, as they are now. On the road a little behind them, looking the way they do;
   *  by them on open ground if they have left it; or on the road nearest to them, if there is no room up there. null: no word of them */
  beside(id: number): Beside | null {
    const who = this.net.people.get(id), { world, peaks, L: { roads } } = this.h, n = this.near;
    if (this.net.mood !== 'in' || !who?.known) return null;
    const { x, y, z } = who.where, far = (b: Berth | null) => (b ? Math.hypot(b.x - x, b.z - z) : 1e9);
    _v.set(0, 0, 1).applyQuaternion(who.now.turn);
    const face = who.now.foot ? who.now.face : Math.atan2(_v.x, _v.z);
    roads.nearest(x, z, 12000, n);
    const room = n.d > BY_ROAD ? roomBy(world, x, y, z, face, (px, pz) => this.free(px, y, pz) && peaks.every((p) => Math.hypot(p.x - px, p.z - pz) > SUMMIT)) : null;
    let to: Berth, behind = false;
    if (room) to = { s: n.s, x: room[0], y: room[1], z: room[2], yaw: room[3] };
    else {
      const p = roads.at(n.s), look = Math.sin(face) * p[3] + Math.cos(face) * p[4] < 0 ? -1 : 1;
      const [back, on] = [-look, look].map((dir) => this.berth(roads.along(n.s, dir * BEHIND), look, 0, dir));
      behind = far(on) + RATHER < far(back);
      // (full in both directions: then in the middle of it all. Nobody is in anybody's way, see below)
      to = (behind ? on : back) ?? { s: n.s, x: p[0], y: p[1], z: p[2], yaw: Math.atan2(p[3] * look, p[4] * look) };
    }
    for (const p of this.net.people.values()) if (Math.hypot(p.now.pos.x - to.x, p.now.pos.z - to.z) < 30) { p.solid = false; p.touching = 0; p.firm = 0; }
    return { ...to, far: far(to), behind };
  }
}
const NONE: Crowd['moving'] = [];
const _v = new THREE.Vector3(), _feet = new THREE.Vector3(), _m = new THREE.Matrix4();
