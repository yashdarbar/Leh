import type { Ride } from './ride';
import type { Hud } from './hud';
import { PHONE } from './quality';

// How high the gearbox may go. It changes by itself, up and down, but no higher than the gear you choose, and in that one it
// keeps its speed, down a slope too (`most` and `pace` in vehicle.ts). Q goes one up and E one down, a number goes straight
// to that gear, and 0 lets it use them all. Each vehicle keeps its own, also for the next time you play.

/** before you have chosen one: a speed to look around at, about 50 km/h (the motorcycle a little over 60) */
const FIRST = 3;
const KEPT = 'jullay.gear.';
/** pressing on in the highest gear for so long (s), it tells you the keys, once, if you have never used them */
const PATIENCE = 6;

export class Gears {
  private ride!: Ride;
  /** (?gear=2 picks one by the address, 0 all of them, and nothing is kept) */
  private asked = new URLSearchParams(location.search).get('gear');
  private known = this.asked !== null;
  private held = 0;

  constructor(private hud: Hud) {}

  private get all() { return this.ride.phys.spec.gears.length - 1; }

  /** the vehicle you drive now */
  take(ride: Ride) {
    this.ride = ride;
    const kept = this.asked ?? localStorage.getItem(KEPT + ride.kind.id);
    if (kept !== null) this.known = true;
    const n = kept === null ? FIRST : Number(kept);
    this.set(n >= 1 && n <= this.all ? Math.floor(n) : n === 0 ? this.all : FIRST);
  }

  private set(n: number) {
    this.ride.phys.most = n;
    this.held = 0;
    this.hud.gears(this.all, n);
  }

  /** a key went down: was it one of these? */
  key(code: string) {
    const digit = /^Digit(\d)$/.exec(code), now = Math.min(this.ride.phys.most, this.all);
    if (code !== 'KeyQ' && code !== 'KeyE' && !digit) return false;
    const n = digit ? Number(digit[1]) || this.all : now + (code === 'KeyQ' ? 1 : -1);
    if (digit && n > this.all) { this.hud.message(`It has ${this.all} gears`); return true; }
    this.set(Math.max(1, Math.min(this.all, n)));
    this.known = true;
    if (this.asked === null) localStorage.setItem(KEPT + this.ride.kind.id, String(this.ride.phys.most));
    const pace = this.ride.phys.pace * 0.985; // (on the flat it stays just under it)
    this.hud.message(Number.isFinite(pace) ? `Highest gear ${this.ride.phys.most}, about ${Math.round(pace * 3.6)} km/h` : `All ${this.all} gears, as fast as it goes`);
    return true;
  }

  /** gas: you are pressing on */
  update(dt: number, gas: boolean) {
    if (this.known) return;
    this.held = gas && this.ride.speed > 0.92 * this.ride.phys.pace ? this.held + dt : 0;
    if (this.held < PATIENCE || !this.hud.quiet) return;
    this.known = true;
    this.hud.message(PHONE ? 'The arrows by the numbers are your gears: up to go faster' : 'Press Q to go faster, E to go slower', 6);
  }
}
