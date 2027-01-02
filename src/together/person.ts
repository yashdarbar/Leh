// Somebody else on the road. Word of where they are comes a few times a second, late, and not evenly. So they are shown a
// moment behind, where there is word from before and after, and glide along a curve between the two; the worse their line,
// the longer that moment is. If word stops coming they roll on a little the way they went, and wait.
import * as THREE from 'three';
import { clamp, lerp } from '../noise';
import { Told, type Camped } from './camped';
import { JOB } from './doing';
import { state, type Card, type State } from './wire';

/** a jump further than this is not driven but made at once (m) */
const JUMP = 60;
/** how far they are carried on without word (s) */
const ON = 0.35;

export class Person {
  readonly id: number;
  name: string; ride: string; paint: number;
  /** their microphone is on */
  voice: boolean;
  /** where they are shown now */
  readonly now: State = state();
  /** there has been word of where they are */
  known = false;
  /** how far their wheels have turned (m) */
  rolled = 0;
  /** on foot: how far along in their stride (rad), and how much of one it is (0 standing, 1 walking) */
  stride = 0; pace = 0;
  /** at a flat tyre: how long this part of the work goes on, and how long their hands have been busy with it (s); how far the jack is under, and how flat the tyre is (0..1) */
  since = 0; toil = 0; jack = 0; sag = 0;
  /** their camp (camped.ts), also while it comes down again; how far it is up, how bright its lantern is (0..1) */
  readonly told = new Told(); camp: Camped | null = null; up = 0; lamp = 0;
  /** how far from you they are (m), set by whoever looks at them */
  away = Infinity;
  /** you two have been apart since one of you came there: only then do you bump into each other. And how long you have been touching (s) */
  solid = false; touching = 0;
  /** and their tent, with all that stands by it: who of you two is stopped by it, since they have been clear of it: nobody, you on foot, or what you drive */
  firm: 0 | 1 | 2 = 0;

  private past: State[] = [];
  /** their clock: how far ahead of ours it is at best (that is, the quickest word there has been), and how late word comes beyond that */
  private ahead = -Infinity; private late = 0;
  /** how long there is between words (ms); and there was a longer pause before the last one */
  private gap = 100; private slow = false;
  /** the moment that is shown, by their clock */
  private at = 0;

  constructor(c: Card) { this.id = c.id; this.name = c.name; this.ride = c.ride; this.paint = c.paint; this.voice = c.voice; }

  /** where others hear them from, and how far off they are reckoned to be */
  get where() { return this.now.foot ? this.now.feet : this.now.pos; }
  /** how long ago the last word came (ms) */
  quiet(now: number) { return this.past.length ? now + this.ahead - this.past[this.past.length - 1].time : Infinity; }

  /** there is word of them. now: our clock (ms) */
  hear(s: State, now: number) {
    // (word of a camp comes in pieces. At work on a wheel there is none of it, and it stays as it was)
    if (s.part >= 0) { this.told.take(s.part, s.foot ? s.feet : s.pos); if (this.told.flat >= 0) { s.job = JOB.flat; s.which = this.told.flat; } } else if (s.job <= JOB.flat) this.told.end();
    const last = this.past[this.past.length - 1];
    // (their clock goes round every 65 seconds)
    if (last) {
      const d = (s.time - (last.time & 0xffff)) & 0xffff;
      s.time = last.time + d;
      if (d === 0) return;
      const gap = clamp(d, 50, 1500), slow = gap > this.gap * 1.5;
      if (d > 60000) { this.past.length = 0; this.ahead = -Infinity; }
      // (of somebody who stands still there is word only once in a while, and nothing is missed by it. And one lost word is no slow line)
      else if (!slow || (this.slow && last.vel.lengthSq() > 0.01)) this.gap = lerp(this.gap, gap, slow ? 0.5 : 0.25);
      this.slow = slow;
    }
    const ahead = s.time - now;
    // (they were away for long, asleep: begin again)
    if (this.ahead - ahead > 4000) { this.past.length = 0; this.ahead = -Infinity; this.at = s.time; }
    // (the two clocks do not go quite the same, so the best of long ago counts a little less by and by)
    this.ahead = Math.max(ahead, this.ahead - 0.02 * this.gap);
    const late = this.ahead - ahead;
    this.late = late > this.late ? lerp(this.late, late, 0.5) : lerp(this.late, late, 0.03);
    if (this.past.length && s.pos.distanceToSquared(this.past[this.past.length - 1].pos) > JUMP * JUMP) { this.past.length = 0; this.at = s.time; this.solid = false; }
    this.past.push(s);
    if (this.past.length > 24) this.past.shift();
    if (!this.known) { this.known = true; this.at = s.time; this.show(s, s, 0, 0); this.jack = this.under; this.sag = s.job < 0 ? 0 : 1; }
  }

  /** dt: s; now: our clock (ms) */
  update(dt: number, now: number) {
    this.camps(dt);
    const q = this.past, n = q.length;
    if (!n) return;
    const want = now + this.ahead - clamp(this.gap * 1.25 + this.late * 1.4 + 20, 90, 1900), off = want - this.at;
    if (Math.abs(off) > 2500) this.at = want;
    else this.at += dt * 1000 * (1 + clamp(off / 400, -0.35, 0.6));
    while (q.length > 2 && q[1].time <= this.at) q.shift();
    const a = q[0], b = q[1] ?? a, span = b.time - a.time, x = this.now.pos.x, y = this.now.pos.y, z = this.now.pos.z, fx = this.now.feet.x, fz = this.now.feet.z, foot = this.now.foot, { job } = this.now;
    const k = span > 0 ? (this.at - a.time) / span : 0;
    if (k <= 1) this.show(a, b, Math.max(0, k), span / 1000);
    else this.show(b, b, 0, 0, Math.min(ON, (this.at - b.time) / 1000));
    // --- how far the wheels have turned, and the legs
    const p = this.now.pos;
    _f.set(0, 0, 1).applyQuaternion(this.now.turn);
    const d = (p.x - x) * _f.x + (p.y - y) * _f.y + (p.z - z) * _f.z;
    if (Math.abs(d) < 5) this.rolled += d;
    const step = foot && this.now.foot ? Math.hypot(this.now.feet.x - fx, this.now.feet.z - fz) : 0, v = dt > 0 && step < 2 ? step / dt : 0;
    this.pace += (clamp(v / 1.1, 0, 1) - this.pace) * Math.min(1, dt * 9);
    // (a longer stride when they run)
    if (step < 2) this.stride = (this.stride + (step * 4.6) / Math.max(1, v / 2.2)) % (2 * Math.PI);
    // --- the work at a flat tyre
    if (this.now.job !== job) this.since = this.toil = 0;
    this.since += dt;
    if (this.now.busy) this.toil += dt;
    this.jack += clamp(this.under - this.jack, -dt / 0.7, dt / 0.7);
    this.sag = this.now.job < 0 ? 0 : Math.min(1, this.sag + dt / 4);
  }
  /** the tent, or the van's roof, goes up, or comes down */
  private camps(dt: number) {
    const { camp } = this.told;
    if (camp) this.camp = camp;
    if (!this.camp) return;
    const home = this.ride === 'van' && !this.camp.lone;
    this.up = clamp(this.up + dt * (camp ? (home ? 0.3 : 0.8) : home ? -1.1 : -1.6), 0, 1);
    this.lamp += ((camp?.lamp ? 1 : 0) - this.lamp) * Math.min(1, dt * 1.6);
    if (!camp && this.up === 0) { this.camp = null; this.lamp = 0; }
  }
  private get under() { const { job } = this.now; return job >= JOB.loosen && job <= JOB.tighten ? 1 : 0; }

  /** k of the way from a to b, which are `span` seconds apart; on: so long after b (s) */
  private show(a: State, b: State, k: number, span: number, on = 0) {
    const s = this.now, near = k < 0.5 ? a : b;
    for (const f of ['foot', 'lamps', 'brake', 'horn', 'reverse', 'talking', 'sits', 'busy'] as const) s[f] = near[f];
    s.job = near.job; s.which = near.which; s.high = a.high && b.high ? lerp(a.high, b.high, k) : near.high;
    s.time = this.at;
    if (span > 0) {
      // (a curve that leaves a the way they went there, and comes to b the same)
      const k2 = k * k, k3 = k2 * k, h1 = k3 - 2 * k2 + k, h2 = k3 - k2, h3 = -2 * k3 + 3 * k2;
      // (word that is far apart says little of the way between: a straighter one then)
      const pull = span * clamp(1.4 - span * 0.6, 0.3, 1);
      const along = (to: THREE.Vector3, p: THREE.Vector3, q: THREE.Vector3, own: boolean) => { for (const c of ['x', 'y', 'z'] as const) to[c] = p[c] + (q[c] - p[c]) * (own ? h3 : k) + (own ? pull * (a.vel[c] * h1 + b.vel[c] * h2) : 0); };
      // (how fast they go is said of the vehicle, or of whoever has got out of it)
      along(s.pos, a.pos, b.pos, !a.foot && !b.foot);
      if (a.foot && b.foot) along(s.feet, a.feet, b.feet, true);
      s.vel.lerpVectors(a.vel, b.vel, k);
      s.turn.slerpQuaternions(a.turn, b.turn, k);
    } else {
      s.pos.copy(a.pos); s.feet.copy(a.feet);
      (a.foot ? s.feet : s.pos).addScaledVector(a.vel, on * (1 - on / (2 * ON)));
      s.vel.copy(a.vel).multiplyScalar(1 - on / ON);
      s.turn.copy(a.turn);
    }
    s.steer = lerp(a.steer, b.steer, k);
    for (let i = 0; i < 4; i++) s.lift[i] = lerp(a.lift[i], b.lift[i], k);
    if (a.foot && b.foot) {
      s.face = a.face + Math.atan2(Math.sin(b.face - a.face), Math.cos(b.face - a.face)) * k;
    } else if (near.foot) { s.feet.copy(near.feet); s.face = near.face; }
  }
}
const _f = new THREE.Vector3();
