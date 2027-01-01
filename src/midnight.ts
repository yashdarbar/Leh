import type * as THREE from 'three';
import type { Layout } from './layout';
import type { Terrain } from './terrain';
import { MIDNIGHT, type Clock } from './clock';
import { Fireworks } from './fireworks';
import type { Hud } from './hud';
import { toRealAlt } from './layout';
import { clamp } from './noise';
import { makeNearest } from './polyline';
import { worded } from './quality';

// Midnight at the New Year party on top of the mountain above Spangmik (party.ts). Whoever is up there then, in what they
// drive, on foot or in camp, sees the last ten seconds counted, and the fireworks over the lake. Nobody else does: with
// nobody there the night goes by as it always did.
//
// It goes by the game's own clock (clock.ts), so it comes once each night. For whoever is on the way up the clock takes its
// time, so that they are there before it strikes. And N, or F in camp, goes straight to the last seconds.

/** how long it is counted (s); how long the greeting stays (s) */
const COUNT = 10, GREET = 9;
/** from here on (the clock's stages: dusk) it is worth waiting for */
const EVENING = 2.9;
/** how near the middle of the yard one has to be, and how near its height (m): the trail goes by close under it before its last bend */
const NEAR = 46, HIGH = 6.5;
/** what a slow driver needs for the trail (m/s), and what the clock goes at least */
const SLOW = 5, LEAST = 0.05;

export class Midnight {
  readonly fireworks: Fireworks;
  /** you are at the top */
  here = false;
  /** you are, and it is still to come tonight */
  awaited = false;
  /** the last seconds are being counted */
  counting = false;
  /** the clock has been asked to go there, and goes the last bit by itself */
  private asked = false;
  private striking = false;
  private greet = 0;
  private told = false;
  private nr = makeNearest();

  constructor(private L: Layout, T: Terrain, low: boolean, private day: Clock, private hud: Pick<Hud, 'count' | 'message' | 'quiet'>) {
    this.fireworks = new Fireworks(L, T, low);
  }

  /** there is something to look at over the lake, and you are there to see it */
  watched(t: number) { return this.counting || (this.here && this.fireworks.busy(t)); }

  /** straight to the last seconds, if you are there to see them; else null, and it is not for this file to say what happens */
  soon() {
    if (!this.awaited) return null;
    if (!this.counting && this.day.toMidnight > COUNT) { this.day.runTo(MIDNIGHT - (COUNT + 0.3) / this.day.perStage); this.asked = true; }
    return 'Nearly midnight';
  }

  /** once a frame, after the clock and before the camp. at: where you are; camped: it has a line of its own to say what F does */
  update(dt: number, t: number, at: THREE.Vector3, camped: boolean) {
    const { L, day, hud } = this, { yard, branch } = L.trail, left = day.toMidnight, was = this.counting;
    this.here = Math.hypot(at.x - yard.x, at.z - yard.z) < NEAR && Math.abs(at.y - yard.y) < HIGH;
    this.awaited = this.here && day.time > EVENING && left > 0;

    if (!day.sliding) {
      this.striking = false;
      if (this.asked) { this.asked = false; if (this.awaited) { day.strike(); this.striking = true; } }
    }
    // (nothing is counted while the sun stands still, or while N hurries it along)
    this.counting = this.awaited && left <= COUNT && (day.sliding ? this.striking : !day.still);
    if (this.counting) {
      this.told = true;
      // the first shell has to be on its way before midnight, to burst as it strikes
      if (left < this.fireworks.ahead && !this.fireworks.busy(t)) this.fireworks.start(t + left);
    }
    // it strikes
    if (was && !this.counting && this.here && left <= 0 && left > -1) this.greet = GREET;
    if (this.greet > 0) this.greet = day.sliding && !this.striking ? 0 : this.greet - dt;
    // (N in the middle of it: they don't go on into the sunrise)
    if (day.time > 5 && this.fireworks.busy(t)) this.fireworks.stop();
    hud.count(this.counting ? ['Midnight in', String(Math.ceil(left)), 'Look out over the lake']
      : this.greet > 0 ? ['', 'Happy New Year 2027', `Haven · ${(Math.round(toRealAlt(yard.y) / 10) * 10).toLocaleString('en-IN')} m, high above Pangong Tso`] : null);

    if (left <= 0 || day.time < 1) this.told = false;
    else if (this.awaited && !this.told && !camped && !day.sliding && hud.quiet && left > COUNT + 5) {
      this.told = true;
      hud.message(day.shared ? 'Midnight is not far off. Wait for it up here' : day.stopped ? worded('Press N for midnight', 'The sun stands still. For midnight, tap Next time of day in the menu') : worded('Midnight is not far off. Wait for it up here, or press N', 'Midnight is not far off. Wait for it up here'), 6);
    }

    // on the way up: no faster than you can be there
    day.ease = 1;
    if (!this.here && day.time >= 2 && left > COUNT && branch.road.nearest(at.x, at.z, 30, this.nr) && this.nr.s > branch.road.start + 60)
      day.ease = clamp((left - COUNT) / ((branch.road.start + L.trail.at - this.nr.s) / SLOW + 1), LEAST, 1);
  }
}
