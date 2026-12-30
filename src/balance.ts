// How the motorcycle keeps its balance, and loses it. Under it is the same rigid body on four springs as every vehicle's
// (vehicle.ts), with its wheels close together: two side by side for each one you see, so it cannot fall by itself. Here a
// steering key asks for a lean, not for a turn of the handlebar: the bike leans as far as the ground will hold it, and the
// bar turns just as much as that lean needs at that speed. So it goes tight round a hairpin and wide at speed, and never
// slides out of a bend. A hard crash puts it on its side until you pick it up.
import * as THREE from 'three';
import { clamp } from './noise';
import { Vehicle, gripOf, type Controls, type Spec } from './vehicle';

const G = 9.81;

/** a light trail bike with its rider and bags: one cylinder, six gears and a crawler for the mountainsides */
export const BIKE: Spec = {
  mass: 285, com: [0, 0.27, 0], inertia: [85, 150, 40],
  wheels: [[0.28, 0.76], [-0.28, 0.76], [0.28, -0.75], [-0.28, -0.75]], wr: 0.34,
  mount: 0.592, rest: 0.33, maxLen: 0.43, bump: 0.06,
  spring: 9000, damp: [560, 860], stop: 58000, arb: [4000, 4000],
  lock: [0.62, 0.02], air: 0.4,
  floor: 0.5, draft: 0.3, dampFloat: 360, paddle: 1300, wade: 230, keel: 420,
  gears: [5.2, 3.3, 2.25, 1.7, 1.36, 1.13, 0.96], reverse: 3.3, final: 7, eta: 0.9,
  idle: 1500, limit: 8800, curve: [[0, 16], [1500, 26], [2500, 33], [4000, 38], [5500, 40], [7000, 37], [8000, 33], [8900, 24]], peak: 40,
  up: [4300, 7700], down: 2700, kick: [4300, 7500], low: [7200, 3000], judge: 4500, held: 6000, stall: [2300, 4200], drag: [3, 0.0009],
  hull: [
    [0, 0.2, 0.2], [0, 0.2, -0.2], [0.12, 0.5, 1.02], [-0.12, 0.5, 1.02], [0.12, 0.55, -1.0], [-0.12, 0.55, -1.0],
    [0.4, 0.62, -0.72], [-0.4, 0.62, -0.72], [0.36, 1.1, 0.3], [-0.36, 1.1, 0.3], [0.24, 1.0, -0.72], [-0.24, 1.0, -0.72], [0, 1.72, -0.12],
  ],
  circles: [0.72, 0, -0.75], round: 0.42,
};
export const BASE = BIKE.wheels[0][1] - BIKE.wheels[2][1];

/** a knock (m/s) that throws it down; how far over it then lies; and how hard it scrapes to a stop on its side (parts of g) */
const HARD = 8.5;
export const LIES = 1.07;
const SCRAPE = 0.55;
/** the lean of a bike that rests on the rider's foot, and on its side stand */
const FOOT = 0.075, STAND = 0.17;
/** how much of the ground's grip it leans on in a bend */
const HOLD = 0.92;
/** no more lean than this from the ground (the pegs would touch) */
const PEGS = 0.86;
/** the tyres creep sideways in a bend: so much more turn of the bar for each g (rad) */
const CREEP = 0.0095;

const smooth = (x: number, a: number, b: number) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const _l = new THREE.Vector3(), _u = new THREE.Vector3();

export class Balance {
  /** how far it leans, from upright (rad, + to its left) */
  roll = 0;
  /** down on its side, and how far down it has got, 0..1; to its left (1) or right (-1) */
  fallen = false;
  down = 0;
  side = 1;
  /** 0..1: at a standstill, held up by a foot (the left one if `foot` is 1, the right if -1), and off the road, stood up on the pegs */
  halt = 1;
  foot = 1;
  up = 0;
  /** parked on its side stand, 0..1 (nobody on it) */
  parked = 0;
  leave = false;
  /** how far the ground under it leans, the same way (+: it drops to the bike's left) */
  bank = 0;
  /** the lean asked for */
  private ask = 0;
  private ctl: Controls = { throttle: 0, steer: 0, handbrake: false, bar: 0, wide: 0 };

  constructor(readonly phys: Vehicle) {}

  reset() {
    this.fallen = false;
    this.phys.limp = 0;
    this.down = this.ask = this.up = 0;
    this.halt = 1;
    this.across();
    this.foot = this.bank > 0.12 ? -1 : 1;
    this.roll = this.foot * FOOT;
  }

  /** what the keys ask for, as the bike does it */
  ride(dt: number, ctl: Controls): Controls {
    const p = this.phys, c = this.ctl, vf = p.v.dot(p.fwd);
    if (this.fallen) {
      c.throttle = c.bar = c.wide = this.ask = 0; c.handbrake = true;
      p.limp = SCRAPE;
      return c;
    }
    const g = p.wheels[0].g, most = Math.atan(HOLD * (g.lies ? Math.min(gripOf(g), gripOf(p.wheels[2].g)) : gripOf(g)));
    // (over it goes as fast as a rider throws it, and it comes up again faster: let go of the key, and it is soon straight)
    const want = ctl.steer * most, up = Math.abs(want) < Math.abs(this.ask) || want * this.ask < 0;
    this.ask += clamp((want - this.ask) * (up ? 10 : 8), up ? -5 : -3.8, up ? 5 : 3.8) * dt;
    const max = BIKE.lock[0] / (1 + Math.abs(vf) * BIKE.lock[1]);
    c.bar = clamp(Math.tan(this.ask) * ((BASE * G) / Math.max(vf * vf, 0.5) + CREEP), -max, max);
    c.handbrake = ctl.handbrake;
    // (leant over as far as it goes, and still too fast for a tight bend: vehicle.ts slows it down)
    c.wide = ctl.steer !== 0 ? clamp((vf - 9) / 4, 0, 1) * clamp((Math.abs(this.ask) / most - 0.7) / 0.3, 0, 1) : 0;
    // what of the tyres' grip the bend takes is not there for the engine and the brakes, and the rider's hand knows it
    const spent = (HOLD * Math.tan(this.ask)) / Math.tan(most), ease = Math.sqrt(1 - spent * spent);
    // it has no reverse: the rider walks it back
    c.throttle = ctl.throttle < 0 && vf < 0 ? ctl.throttle * clamp((1.9 + vf) * 1.6, 0, 1) : clamp(ctl.throttle, -ease, ease);
    return c;
  }

  /** after each step of the physics */
  settle(dt: number) {
    const p = this.phys, vf = p.v.dot(p.fwd), v = Math.abs(vf);
    if (!this.fallen && (p.crash > HARD || p.up.dot(p.ground) < 0.4)) { this.fallen = true; this.side = this.roll < 0 ? -1 : 1; }
    this.across();
    this.down = this.fallen ? Math.min(1, this.down + dt * 1.9) : 0;
    const on = p.contacts >= 2, still = on && p.afloat < 0.3 ? 1 - smooth(vf < 0 ? v * 0.4 : v, 0.5, 1.7) : 0;
    this.halt += (still - this.halt) * Math.min(1, dt * 7);
    if (this.halt < 0.05) this.foot = this.bank > 0.12 ? -1 : 1; // (the other foot, if the ground falls away on this side)
    this.parked += ((this.leave ? 1 : 0) - this.parked) * Math.min(1, dt * 3);
    // halfway between the lean this bend needs and the push it really gives
    const bend = Math.atan(Math.tan(p.steer) / ((BASE * G) / Math.max(vf * vf, 1e-3) + CREEP)), push = Math.atan((vf * p.w.y) / G);
    let want = on ? 0.5 * (bend + push) * (1 - this.halt) : this.roll;
    want += this.halt * (this.foot * FOOT + (STAND - this.foot * FOOT) * this.parked);
    this.roll += (clamp(want, -PEGS + this.bank, PEGS + this.bank) - this.roll) * Math.min(1, dt * 9);
    // off the road, and not too slow, the rider stands on the pegs
    const rough = !p.wheels[0].g.road && !p.wheels[2].g.road && v > 4 && p.throttle < 1.1 ? 1 : 0;
    this.up += (rough - this.up) * Math.min(1, dt * (rough ? 1.6 : 2.6));
  }

  /** as it is drawn: the lean with the fall in it */
  get lies() { const k = this.down * this.down * (3 - 2 * this.down); return this.roll + (this.bank + this.side * LIES - this.roll) * k; }

  private across() {
    const f = this.phys.fwd, n = this.phys.ground;
    _l.set(f.z, 0, -f.x);
    if (_l.lengthSq() < 1e-6) return;
    _u.crossVectors(f, _l.normalize());
    this.bank = Math.atan2(n.dot(_l), n.dot(_u));
  }
}
