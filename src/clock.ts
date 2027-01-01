import { clamp } from './noise';
import { DAY_LENGTH, STAGES } from './daytime';

// The clock that moves the sun. The day runs by itself (about 25 minutes from one afternoon to the next). On the trip
// out from Leh it keeps an eye on the road: the sun goes slower for someone who stops to look around and quicker for
// someone in a hurry, so that the lake comes into sight near sunset either way. After that it just runs.

/** seconds from each stage to the next: afternoon, golden hour, sunset, dusk, night, dawn, sunrise, morning, noon */
const SECS = [270, 210, 150, 70, 200, 90, 110, 130, 260];
/** what a watch says at each stage (hours; past 24 is the next day) */
const HOURS = [15.5, 17.75, 18.85, 19.5, 21, 29, 29.8, 31.2, 33.5, 39.5];
/** the time of day (in stages) at the first sight of the lake, and the end of the road */
const AT_LAKE = 1.75, LAKE = 0.9;
/** how long a whole day takes (s) */
const WHOLE = SECS.reduce((a, b) => a + b);
/** midnight, in stages */
export const MIDNIGHT = 4 + (24 - HOURS[4]) / (HOURS[5] - HOURS[4]);

export class Clock {
  /** the time of day, in stages (daytime.ts), 0 to DAY_LENGTH */
  time: number;
  stopped = localStorage.getItem('jullay.sun') === 'stopped';
  /** the camp sits under the stars (camp.ts): no time passes until it says so */
  held = false;
  /** you drive together with others, under the same sun (together/): the seconds it goes by, the same for all. It can't be stopped then. null: it is yours */
  shared: (() => number) | null = null;
  /** it was somewhere else, and hurries there */
  private late = false;
  /** how fast it goes, against its own pace (midnight.ts) */
  ease = 1;
  /** N was pressed, or the camp's night goes by: it slides on to this stage, so many stages a second (0: N's own pace) */
  private to: number | null = null;
  private pace = 0;
  /** still on the way out from Leh, with the sun in step with the road */
  private trip: boolean;

  constructor(time: number, trip: boolean) { this.time = time; this.trip = trip; }

  get sliding() { return this.to !== null || (this.late && !!this.shared); }
  /** it stands still because you want it to */
  get still() { return this.stopped && !this.shared; }
  /** how long until midnight at the clock's own pace (s); less than nothing once it has passed */
  get toMidnight() { return (MIDNIGHT - this.time) * this.perStage; }
  /** the seconds it has for the stage midnight is in, from nightfall to dawn */
  readonly perStage = SECS[4];

  /** on to the next stage; returns its name */
  next() {
    const from = this.to ?? this.time;
    let k = Math.floor(from + 0.15) + 1;
    while (k < DAY_LENGTH && !STAGES[k]) k++;
    this.to = k;
    this.pace = 0;
    this.trip = false;
    return STAGES[k % DAY_LENGTH];
  }

  /** on to midnight, at the pace it has by itself, whether it stands still or not */
  strike() { this.runTo(MIDNIGHT + 1e-4, 1 / SECS[4]); }

  /** run on to this stage, tomorrow's if today's has passed */
  runTo(stage: number, pace = 0) {
    while (stage <= this.time) stage += DAY_LENGTH;
    this.to = stage;
    this.pace = pace;
    this.trip = false;
  }

  /** no longer in step with the road (somebody has gone a long way along it at once: jump.ts); the time stays as it is */
  loose() { this.trip = false; }

  toggle() {
    this.stopped = !this.stopped;
    localStorage.setItem('jullay.sun', this.stopped ? 'stopped' : 'moving');
    return this.stopped ? 'The sun stands still' : 'The sun moves on';
  }

  /** road: how far along it the jeep has come, 0..1. Returns whether the time has moved. */
  tick(dt: number, road: number) {
    if (this.to !== null) {
      this.time = Math.min(this.to, this.time + dt * (this.pace || (this.time < 4 ? 0.22 : 0.4)));
      if (this.time >= this.to) this.to = null;
    } else if (this.shared && !this.held) this.follow(dt, this.shared());
    else if (this.stopped || this.held) return false;
    else {
      let k = 1 / SECS[Math.floor(this.time)];
      if (this.trip) {
        const want = road < LAKE ? (AT_LAKE * road) / LAKE : AT_LAKE + (2 - AT_LAKE) * ((road - LAKE) / (1 - LAKE));
        k *= clamp(1 + 3.5 * (want - this.time), 0.15, 2.5);
        if (this.time >= 2) this.trip = false;
      }
      this.time += dt * k * this.ease;
    }
    if (this.time >= DAY_LENGTH) { this.time -= DAY_LENGTH; if (this.to !== null) this.to -= DAY_LENGTH; }
    return true;
  }

  /** with everybody else's sun, which has gone on for so many seconds */
  private follow(dt: number, secs: number) {
    let k = 0, s = secs % WHOLE;
    while (s >= SECS[k]) s -= SECS[k++];
    const gap = (k + s / SECS[k] - this.time + DAY_LENGTH) % DAY_LENGTH;
    this.trip = false;
    this.late = false;
    // (a little ahead of it: slower, never back)
    if (gap > DAY_LENGTH - 0.3) this.time += (dt * 0.3) / SECS[Math.floor(this.time)];
    else if (gap < 0.02) this.time += gap;
    else { this.late = true; this.time += Math.min(gap, dt * Math.max(this.time < 4 ? 0.22 : 0.4, gap / 8)); }
  }

  /** "5:40 pm" */
  get watch() {
    const i = Math.floor(this.time), h = HOURS[i] + (HOURS[i + 1] - HOURS[i]) * (this.time - i);
    const m = Math.floor((h * 60) / 5) * 5, hr = Math.floor(m / 60) % 24;
    return `${((hr + 11) % 12) + 1}:${String(m % 60).padStart(2, '0')} ${hr < 12 ? 'am' : 'pm'}`;
  }
}
