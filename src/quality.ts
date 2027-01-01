import * as THREE from 'three';

export type Tier = 'low' | 'high';

const asked = new URLSearchParams(location.search);

/** Is the screen worked with a finger: a phone or a tablet? ?phone=1 / ?phone=0 overrides. */
export const PHONE = asked.has('phone') ? asked.get('phone') !== '0' : matchMedia('(pointer: coarse)').matches;

/** the same thing said twice: to who has keys and a mouse, and to who has only fingers */
export const worded = (keys: string, touch: string) => (PHONE ? touch : keys);
/** what is said about the key R (ride.ts, motorcycle.ts), to who has none: the button that does the same is gold then */
export const byTouch = (says: string) => (PHONE ? says.replace('Press R', 'Tap the gold button').replace('R again: back', 'Tap the road button to go back').replace(': press R', ': tap the gold button') : says);

/** the screen's dots to one of the page's, for the small drawings on the page (the maps, the photo's frame) */
export const fineness = () => Math.min(PHONE ? 3 : 2, devicePixelRatio);

/** Integrated and mobile GPUs get the low tier. ?q=low / ?q=high overrides. */
export function detectTier(): Tier {
  const q = asked.get('q');
  if (q === 'low' || q === 'high') return q;
  if (PHONE) return 'low'; // (whatever its chip is called)
  try {
    const gl = document.createElement('canvas').getContext('webgl2');
    const ext = gl?.getExtension('WEBGL_debug_renderer_info');
    const name = ext ? String(gl!.getParameter(ext.UNMASKED_RENDERER_WEBGL)) : '';
    if (/intel|uhd|iris|mali|adreno|powervr|apple gpu|swiftshader|llvmpipe/i.test(name)) return 'low';
  } catch { /* fall through */ }
  return 'high';
}

/**
 * Let the surfaces be drawn with finer copies of their pictures (of stone, tar, cloth) than a small scene asks for: put
 * together over some frames, the finished picture has room for the detail. by: in steps of half the size, less than 0.
 * (Only where the copy is chosen by the chip, and only in fragment shaders: this stands in one of three's chunks that
 * all its lit materials take in, and no vertex shader does.)
 */
export function finerPictures(by: number) {
  THREE.ShaderChunk.dithering_pars_fragment = `#undef texture2D\n#define texture2D(s, uv) texture(s, uv, ${by.toFixed(2)})\n${THREE.ShaderChunk.dithering_pars_fragment}`;
}

/** how large the scene is drawn, and the finished picture (the canvas) */
export interface Sizes {
  /** the scene's size: of the canvas's on a computer, of the page's on a phone */
  readonly size: number;
  /** the canvas's dots to one of the page's */
  readonly ratio: number;
  /** how large the scene is drawn, as a part of the canvas's size */
  readonly scale: number;
  /** once a picture, dt: how long the last one took (s). Returns the scale to draw this one at */
  sample(dt: number): number;
}

export const sizesFor = (tier: Tier, phone = PHONE): Sizes => (phone ? new PhoneResolution() : new DynamicResolution(tier));

/**
 * Sets how much of the screen's size the scene is drawn at (upscale.ts brings it up to the full size), to hold the
 * frame rate.
 *
 * Pictures reach the screen on its ticks, 60 a second: a frame that isn't ready for one waits for the next, so the
 * choices are 60 a second, 30, 20, and unsteady mixtures of them. A machine that can keep to 60 is held there (or not
 * far under: the picture is what this game is for). One that can't is held to a steady 30, with as much detail as
 * leaves nearly every frame ready in time; drawing smaller than that would gain nothing but a restless picture.
 */
class DynamicResolution implements Sizes {
  size: number;
  private low = 0.6;
  private high: number;
  private acc = 0;
  private frames = 0;
  private cool = 3;
  private wait = 0;
  /** a size that proved too much, and for how much longer it isn't tried again (s) */
  private bad = 9;
  private badFor = 0;
  /** going for a steady 30 */
  private steady: boolean;

  constructor(private tier: Tier) {
    this.high = tier === 'low' ? 0.85 : 1;
    this.size = tier === 'low' ? 0.7 : 1;
    this.steady = tier === 'low';
  }

  get ratio() { return Math.min(devicePixelRatio, this.tier === 'low' ? 1 : 1.75); }
  get scale() { return this.size; }

  sample(dt: number) {
    this.cool -= dt;
    if ((this.badFor -= dt) < 0) this.bad = 9;
    if (this.cool > 0) { this.acc = this.frames = 0; return this.size; }
    this.acc += dt;
    this.frames++;
    if (this.acc < 1.5) return this.size;
    const ms = (this.acc / this.frames) * 1000, step = 0.05;
    this.acc = this.frames = 0;
    // (a 60 Hz screen never shows a frame quicker than 16.7 ms, so there is no asking for less)
    if (ms < 20.5) this.steady = false;
    if (ms > (this.steady ? 34.5 : 25.5)) {
      this.bad = this.size; this.badFor = 20;
      // as small as it goes and still nowhere near 60: then 30, properly
      if (!this.steady && this.size <= this.low) { this.steady = true; this.bad = 9; }
      this.set(this.size - (ms > (this.steady ? 39 : 32) ? 2 * step : step));
      this.wait = 0;
    } else if (ms < (this.steady ? 32.4 : 20.5)) {
      // (a few quiet seconds first)
      if (++this.wait >= 2 && this.size + step < this.bad - 0.001) { this.set(this.size + step); this.wait = 0; }
    } else this.wait = 0;
    return this.size;
  }

  private set(s: number) {
    s = Math.round(Math.max(this.low, Math.min(this.high, s)) * 100) / 100;
    if (s === this.size) return;
    this.size = s;
    this.cool = 0.7;
  }
}

/**
 * The same for a phone, where the picture comes first. Its screen has two or three dots to each of the page's, too small
 * to see but not too small to miss. So the finished picture is twice as fine as the page, and the scene in it is drawn
 * with at least 415 thousand dots: with fewer, whatever is small in the picture goes soft, and first of all the vehicle.
 *
 * Many phones are not held up by the dots but by the work before them (what stands where, which thing is drawn next), and
 * that takes as long for a small picture as for a large one. So when it's slow, a smaller picture is only tried: if that
 * doesn't make it quicker, the large one comes back, and stays.
 */
const STEPS: readonly (readonly [dots: number, fine: number])[] = [
  // the scene's dots, in thousands; the canvas's to one of the page's, each way
  [1200, 2.5], [1200, 2], [940, 2], [780, 2], [650, 2], [520, 2], [415, 2],
  // only for a phone that can't do 22 a second otherwise
  [415, 1.5], [300, 1.5],
];
const FIRST = 4, SHARP = 6, LAST = STEPS.length - 1;

class PhoneResolution implements Sizes {
  private at = FIRST;
  private took: number[] = [];
  private sum = 0;
  private now = 0;
  /** nothing is measured before this (s): the start has much else to do, and a change of size too */
  private from = 3;
  private quiet = 0;
  /** going for 60 a second, not 30; and when that may be tried again */
  private sixty = false;
  private sixtyFrom = 0;
  /** when it last went up a step; for each step that was too much: when it may be tried again, and how often it was */
  private rose = -99;
  private shut = STEPS.map(() => ({ till: 0, times: 0 }));
  /** smaller pictures being tried: how slow each was (ms). And when that may be done again */
  private tries: { at: number; ms: number }[] = [];
  private triesFrom = 0;
  private vain = 0;
  /** nothing makes it quicker than this here (ms; 0: it's as quick as it should be) */
  private allow = 0;

  get ratio() {
    // (a tablet's page is so large that twice as fine would be too much work: 2.4 million dots at the most)
    return Math.max(1, Math.min(devicePixelRatio, STEPS[this.at][1], Math.sqrt(2.4e6 / (innerWidth * innerHeight))));
  }
  get size() { return Math.min(this.ratio, Math.sqrt((STEPS[this.at][0] * 1e3) / (innerWidth * innerHeight))); }
  get scale() { return this.size / this.ratio; }

  sample(dt: number) {
    this.now += dt;
    if (this.now < this.from) return this.scale;
    this.took.push(dt);
    this.sum += dt;
    if (this.sum < 1.5) return this.scale;
    // (without the slowest in ten: now and then something new is made, and that is no reason to draw smaller)
    const q = this.took.sort((a, b) => a - b), n = Math.ceil(q.length * 0.9);
    let ms = 0;
    for (let i = 0; i < n; i++) ms += (q[i] * 1000) / n;
    this.took = [];
    this.sum = 0;
    this.judge(ms);
    return this.scale;
  }

  private judge(ms: number) {
    const { at, now } = this, up = at - 1;
    if (this.tries.length) { this.tried(ms); return; }
    if (ms < 32) this.allow = 0;
    if (ms < 20.5 && at <= FIRST && now > this.sixtyFrom) this.sixty = true;
    const limit = this.sixty ? 25.5 : Math.max(34.5, this.allow);
    if (ms > limit) {
      this.quiet = 0;
      if (this.sixty && at >= FIRST) { this.sixty = false; this.sixtyFrom = now + 60; } // (then 30, and sharp)
      else if ((at < SHARP || (at < LAST && ms > 45)) && (this.sixty || now < this.rose + 12)) { // (the last step up was one too many)
        this.shut[at].till = now + 30 * 2 ** Math.min(4, this.shut[at].times++);
        this.go(at + 1);
      } else if (at < LAST && now > this.triesFrom) { this.tries.push({ at, ms }); this.smaller(ms > limit * 1.15 ? 3 : 1, ms); }
      return;
    }
    // is there room for more? (The screen's ticks hide how much is left, so the next step is simply tried, now and then)
    // (the two largest only at 60: a phone that is busy enough at 30 would get hot over what hardly shows)
    if (up < (this.sixty ? 0 : 2) || now < this.shut[up].till || ms > (this.sixty ? 20.5 : limit * 0.98)) this.quiet = 0;
    else if (++this.quiet >= 2) { this.quiet = 0; this.rose = now; this.go(up); }
  }

  /** try a smaller picture; false: there is none that would do */
  private smaller(by: number, ms: number) {
    if (this.at < SHARP) this.go(Math.min(SHARP, this.at + by));
    else if (this.at < LAST && ms > 45 && (ms > 60 || ms < this.tries[0].ms * 0.93)) this.go(LAST); // (a soft one only where smaller ones do help)
    else return false;
    return true;
  }

  private tried(ms: number) {
    const t = this.tries;
    if (t[t.length - 1].at !== this.at) t.push({ at: this.at, ms });
    if (ms > 34.5 && this.smaller(2, ms)) return;
    // the largest that is about as quick as the quickest
    const most = Math.max(34.5, Math.min(...t.map((o) => o.ms)) * 1.07), best = t.find((o) => o.ms <= most)!;
    this.allow = ms > 34.5 ? most : 0;
    this.vain = best.at === t[0].at ? this.vain + 1 : 0;
    this.triesFrom = this.now + (this.vain ? 45 * 2 ** Math.min(3, this.vain - 1) : 10);
    this.tries = [];
    this.go(best.at);
  }

  private go(at: number) {
    if (at === this.at) return;
    this.at = at;
    this.from = this.now + 0.5;
  }
}
