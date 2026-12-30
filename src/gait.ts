// How your head moves when you go on foot (walker.ts, and the walk to the vehicle in opening.ts). There are no legs and no hands to see, so
// this is all that says that somebody walks: the head rises over the leg that carries it and drops onto the next one, a little
// to that side and forward; the heel is felt; no two steps are the same, less so on loose ground; the knees take the stairs;
// and standing still, you breathe.
//
// It moves nobody. It is told how fast the feet really go, and says where the eyes are and when a heel comes down.
import { clamp } from './noise';

/** m/s */
export const WALK = 1.7, RUN = 4.2;
/** how soon the knees have taken a step up or down (1/s) */
const KNEES = 16;
/** how far ahead the eyes rest while you walk (m). That spot stays still in the picture: the head tips and turns against its own movement */
export const GAZE = 7;

const { sin, cos, PI } = Math;
const mix = (a: number, b: number, k: number) => a + (b - a) * k;
/** how step n differs from the others, -1..1; always the same for the same n */
const odd = (n: number) => { const q = sin(n * 127.1 + 11.7) * 43758.5453; return (q - Math.floor(q)) * 2 - 1; };

export class Gait {
  /** the eyes, off their place over the feet (m): to the right, up, and ahead, the way the feet go */
  right = 0; up = 0; ahead = 0;
  /** the head (rad): turned left, tipped back, leaning left. (A camera's own y, x and z) */
  yaw = 0; pitch = 0; roll = 0;
  /** steps taken: a heel comes down at every whole number; and steps a second */
  private steps = 0; private rate = 0;
  /** all 0..1: how much of a walk it is, how much of a run, how loose the ground is, how much out of breath you are */
  private walk = 0; private fast = 0; private loose = 0; private puff = 0;
  private breath = 0;
  /** how far the eyes are behind the feet (m), and how fast that changes */
  private knee = 0; private kneeV = 0;

  /** calm: none of it but the knees, for whoever asks their computer for less movement */
  constructor(private calm = matchMedia('(prefers-reduced-motion: reduce)').matches) {}

  /** standing, from now on */
  rest() { this.rate = this.walk = this.fast = this.puff = this.knee = this.kneeV = 0; this.steps = Math.ceil(this.steps); this.pose(GAZE); }

  /** the ground under the feet is suddenly this much higher (m) */
  rise(d: number) { this.knee = clamp(this.knee - d, -0.6, 0.6); }

  /** down on the ground again, this fast (m/s): the rest of you goes on falling until the knees have it */
  land(v: number) { this.kneeV -= Math.min(v, 7); }

  /** Once a frame. speed: m/s; loose: 0 a floor .. 1 stones; far: how far away it is what you look at (m); air: falling. True when a heel comes down */
  update(dt: number, speed: number, loose = 0, far = GAZE, air = false) {
    const soon = (k: number) => 1 - Math.exp(-dt * k), n = Math.floor(this.steps), u = this.steps - n;
    const fast = clamp((speed - WALK) / (RUN - WALK), 0, 1);
    // the faster, the longer the step and the more of them, as people do it: 2 a second walking, not quite 3 running. When you
    // stop, the other foot comes up beside the first; and from standing, the first step is a short one
    const going = !air && speed > 0.12;
    if (going && this.walk < 0.03 && u < 0.12) this.steps = n + 0.4;
    this.rate += ((going ? Math.min(2.85, 1.65 * speed ** 0.42) * (1 + 0.05 * odd(n)) : !air && u > 0.12 ? Math.min(2.2, 9 * (1.04 - u)) : 0) - this.rate) * soon(14);
    this.steps = going ? this.steps + dt * this.rate : Math.min(n + 1, this.steps + (u > 0.12 ? dt * this.rate : 0));
    const heel = Math.floor(this.steps) !== n;

    this.walk += ((air ? 0 : clamp(speed / WALK, 0, 1)) - this.walk) * soon(7);
    this.fast += (fast - this.fast) * soon(5);
    this.loose += (loose - this.loose) * soon(3);
    this.puff += (fast - this.puff) * soon(fast > this.puff ? 0.1 : 0.07);
    this.breath = (this.breath + dt * 2 * PI * mix(0.27, 0.7, this.puff)) % (2 * PI);

    // (exactly the same at any frame rate)
    if (heel) this.kneeV -= this.walk * mix(0.05, 0.15, this.fast) * (1 - 0.4 * this.loose) * (this.calm ? 0 : 1);
    const a = this.kneeV + KNEES * this.knee, e = Math.exp(-KNEES * dt);
    this.knee = (this.knee + a * dt) * e;
    this.kneeV = a * e - KNEES * this.knee;
    this.pose(far);
    return heel;
  }

  private pose(far: number) {
    this.right = this.ahead = this.yaw = this.pitch = this.roll = 0;
    this.up = this.knee;
    if (this.calm) return;
    const { walk, fast, loose, puff, steps } = this, n = Math.floor(steps), u = steps - n, over = u * u * (3 - 2 * u);
    /** something that differs from step to step, and slides from one to the next */
    const vary = (seed: number) => mix(odd(n + seed), odd(n + 1 + seed), over);
    // lowest a moment after the heel is down (later when running: that is when the leg bends), highest over the standing leg;
    // the way down is a dip and the way over the top a round one
    const low = mix(0.12, 0.22, fast), a = 2 * PI * (u - low), size = walk * (1 + 0.13 * vary(0));
    const bob = size * mix(0.023, 0.035, fast) * -(cos(a) + 0.15 * cos(2 * a)) + walk * loose * 0.006 * vary(50);
    const side = walk * (2 - walk) * mix(0.019, 0.011, fast) * sin(PI * (steps - low));
    this.right = side;
    this.up += bob - walk * mix(0.012, 0.03, fast) + mix(0.0025, 0.008, puff) * (1 - 0.6 * walk) * sin(this.breath);
    this.ahead = size * mix(0.011, 0.014, fast) * sin(a);
    this.yaw = side / far;
    this.pitch = -bob / far + mix(0.0003, 0.0024, puff) * (1 - 0.6 * walk) * sin(this.breath - 0.6);
    this.roll = -side * mix(0.17, 0.42, fast) + walk * loose * 0.002 * vary(90);
  }
}
