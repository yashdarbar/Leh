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

/** Waits until the graphics card has done all it was given. Only for measuring: it costs the time it takes. */
export function settle(r: THREE.WebGLRenderer) {
  const gl = r.getContext() as WebGL2RenderingContext;
  r.setRenderTarget(null);
  gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, _px);
}
const _px = new Uint8Array(4);

/**
 * Sets how much of the screen's size the scene is drawn at (upscale.ts brings it up to the full size), to hold the
 * frame rate.
 *
 * Pictures reach the screen on its ticks, 60 a second: a frame that isn't ready for one waits for the next, so the
 * choices are 60 a second, 30, and unsteady mixtures of them, which are what the eye takes for lagging. A machine that can
 * keep to 60 is held there. One that can't gets a steady 30: a picture on every second tick and never in between
 * (`due`), with as much detail as leaves it ready in time.
 *
 * Which of the two it is, and how large the scene can be, is measured behind the loading screen (`measure`): a few pictures
 * small, a few large. So the start screen and the first swing of the camera already run as well as they ever will, and the
 * sampling afterwards only follows what changes: another place, a warm phone, a busy computer.
 *
 * A phone's screen has two or three dots to each of the page's, all of them too small to miss but not too small to
 * see when they are not there. So its finished picture is made twice as fine as the page (ratio), out of scenes that
 * are drawn no larger than the chip can manage: here `size` counts the scene's dots to one of the page's, and can go
 * well past 1. The picture comes first there: with fewer than 415 thousand dots whatever is small goes soft, and first of
 * all the vehicle (SHARP). Only a phone that can't do 22 a second with that, and is quicker with less, gets less (SOFT).
 * And where smaller pictures turn out no quicker, because something else holds the phone up, the large one comes back.
 */
const SOFT = 3e5, SHARP = 4.15e5, FIRST = 6.5e5, MOST_AT_30 = 9.4e5, MOST = 1.2e6;
/** the size that makes so many dots of this page */
const sizeFor = (dots: number) => Math.sqrt(dots / (innerWidth * innerHeight));

export class DynamicResolution {
  /** the scene's size: of the canvas's on a computer, of the page's on a phone */
  size: number;
  private low: number;
  private high: number;
  private step: number;
  private acc = 0;
  private frames = 0;
  private cool = 3;
  private wait = 0;
  /** a size that proved too much, and for how much longer it isn't tried again (s) */
  private bad = 9;
  private badFor = 0;
  /** going for a steady 30 */
  private steady: boolean;
  /** a phone's finished picture: the most dots to one of the page's; for how much longer it stays coarse (s) */
  private most = 2;
  private coarse = 0;
  private slow = 0;
  /** smaller pictures are being tried since this one (its size, and how slow it was); and for how much longer that isn't done again (s) */
  private since: { size: number; ms: number } | null = null;
  private vain = 0;
  private vainly = 0;
  /** the last picture, to ask the card whether it is done with it: when the next one is begun (`behind`: how many weren't), and at 30
   *  also on the tick in between (`early`: how many were, of those `asked` about) */
  private gl: WebGL2RenderingContext | null = null;
  private fence: WebGLSync | null = null;
  private behind = 0;
  private early = 0;
  private asked = 0;
  private between = false;
  /** and how long the game's own work took for them, all together (ms) */
  private own = 0;
  private begun = 0;
  /** at 30 with room to spare, for so many looks in a row: then 60 is worth a try; and for how much longer it isn't (s) */
  private ease = 0;
  private noSixty = 0;
  private sulk = 30;
  /** never more than sixty: on a phone, and on a fast screen whose every tick is too much for this machine */
  private sixtyAtMost: boolean;

  /** what `measure` found, for the box of ?speed=1 */
  found = '';

  constructor(private tier: Tier, private phone = PHONE) {
    this.low = phone ? Math.min(2, sizeFor(SHARP)) : 0.6;
    this.high = phone ? Math.max(this.low, Math.min(2, sizeFor(MOST))) : 1;
    this.step = phone ? 0.1 : 0.05;
    this.size = phone ? Math.min(this.high, sizeFor(FIRST)) : tier === 'low' ? 0.7 : 1;
    this.steady = tier === 'low';
    this.sixtyAtMost = phone;
  }

  /** the canvas's dots to one of the page's */
  get ratio() {
    if (!this.phone) return Math.min(devicePixelRatio, this.tier === 'low' ? 1 : 1.75);
    // (a tablet's screen has so many that twice as fine would be too much work: 2.4 million at the most)
    return Math.max(1, Math.min(devicePixelRatio, this.most, Math.sqrt(2.4e6 / (innerWidth * innerHeight))));
  }

  /** how large the scene is drawn, as a part of the canvas's size */
  get scale() { return this.phone ? Math.min(1, this.size / this.ratio) : this.size; }

  /** (the largest only at 60: a phone that is busy enough at 30 would get hot over what hardly shows) */
  private get top() { return this.phone && this.steady ? Math.max(this.low, Math.min(this.high, sizeFor(MOST_AT_30))) : this.high; }
  /** less than sharp, for a minute and a half at least */
  private soften() { this.low = Math.min(2, sizeFor(SOFT)); this.most = 1.5; this.coarse = 90; }
  private sharpen() { this.low = Math.min(2, sizeFor(SHARP)); this.most = 2; if (this.size < this.low) this.size = this.low; }

  /** pictures a second it is going for */
  get goal() { return this.steady ? 30 : 60; }

  /**
   * How fast is this machine? `time`: draws a few pictures at a size and says how long one took (ms). A part of that is the same for
   * any size (a), the rest goes with the number of dots (b).
   */
  async measure(time: (size: number) => Promise<number>) {
    // (the two added up, its own work and the card's, which at best go on side by side; and a little is kept back: a phone gets
    // slower as it gets warm, and the browser has to lay the page over the picture)
    const SIXTY = this.phone ? 12.5 : 13.5, THIRTY = this.phone ? 25 : 27;
    const s0 = this.low, s1 = Math.min(this.high, this.low * 1.6);
    // (large, small and both again: a card that was idle is slow at first, and would make the one that comes first look bad)
    let t0 = Infinity, t1 = Infinity;
    for (let k = 0; k < 2; k++) {
      t1 = Math.min(t1, await time(s1));
      if (t1 > 250) { t0 = t1 * 0.7; break; } // (far too slow at any size: no need to make anybody wait for the rest)
      t0 = Math.min(t0, await time(s0));
      if (t0 > 60) break; // (clear enough)
    }
    // (at the very least a third of it goes with the number of dots: less than that was chance)
    const dots = s1 * s1 - s0 * s0, b = Math.max((t1 - t0) / dots, (0.33 * t1) / (s1 * s1)), a = Math.max(0, t1 - b * s1 * s1);
    const fits = (ms: number) => Math.sqrt(Math.max(0, ms - a) / b), least = this.low;
    // (a good card that seems too slow for sixty is more likely busy with something else just now: `sixty` finds out)
    this.steady = this.tier === 'low' && fits(SIXTY) < least;
    // (and it starts no lower than this)
    const want = Math.max(fits(this.steady ? THIRTY : SIXTY), this.tier === 'high' ? 0.8 : 0);
    // (softer than that only if it is really slow, and if it helps)
    if (this.phone && a + b * s0 * s0 > 45 && b * (s0 * s0 - sizeFor(SOFT) ** 2) > 0.07 * (a + b * s0 * s0)) { this.since = { size: s0, ms: a + b * s0 * s0 }; this.soften(); this.size = this.low; }
    // (at 30 a phone starts well sharp: that it is slow need not be for the dots, and if it is, they are soon fewer)
    else this.size = Math.max(this.low, Math.min(this.top, Math.round(Math.max(want, this.phone && this.steady ? sizeFor(FIRST) : 0) * 20) / 20));
    this.cool = 1.5;
    this.found = `${a.toFixed(1)} + ${b.toFixed(1)} ms`;
  }

  /** Is a picture due on this tick? since: how long ago the last one was begun (ms) */
  due(since: number) {
    // (a phone's screen may tick 120 times a second. Sixty are enough: twice as many would only heat it, and then it slows down)
    const now = since >= (this.steady ? 28 : this.sixtyAtMost ? 10 : 0);
    if (this.fence && (now || (since > 12 && !this.between))) {
      const done = this.gl!.getSyncParameter(this.fence, this.gl!.SYNC_STATUS) === this.gl!.SIGNALED;
      if (now) { if (!done) this.behind++; this.drop(); } else { this.between = true; this.asked++; if (done) this.early++; }
    }
    if (now) this.begun = performance.now();
    return now;
  }
  /** a picture was given to the card */
  drawn(r: THREE.WebGLRenderer) {
    this.own += performance.now() - this.begun;
    this.drop();
    this.gl = r.getContext() as WebGL2RenderingContext;
    this.fence = this.gl.fenceSync(this.gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
  }
  private drop() { if (this.fence) this.gl!.deleteSync(this.fence); this.fence = null; this.between = false; }

  /** returns the size to draw at */
  sample(dt: number) {
    this.cool -= dt;
    this.coarse -= dt;
    this.noSixty -= dt;
    this.vain -= dt;
    if ((this.badFor -= dt) < 0) this.bad = 9;
    if (this.cool > 0) { this.clear(); return this.scale; }
    this.acc += dt;
    this.frames++;
    if (this.acc < 1) return this.scale;
    // (Pictures come late. The card was still at the last one when the next was begun, and not because that took the processor all the
    // time there is? Then it is the card. If not, smaller ones would come just as late, only blurred)
    const ms = (this.acc / this.frames) * 1000, room = this.asked > 8 ? this.early / this.asked : 0, card = this.behind > this.frames * 0.25 && this.own < this.frames * (this.steady ? 27 : 14.5);
    this.clear();
    if (this.steady) this.thirty(ms, room, card); else this.sixty(ms, card);
    return this.scale;
  }
  private clear() { this.acc = this.frames = this.behind = this.early = this.asked = this.own = 0; }

  /** card: it is the graphics card that is late */
  private sixty(ms: number, card: boolean) {
    const { step } = this;
    // (a screen with 120 ticks a second, and now one of them is missed and now not: that stumbles more than an even sixty)
    if (!this.sixtyAtMost && ms > 9.2 && ms < 15.5) { this.sixtyAtMost = true; this.cool = 0.5; return; }
    // (a 60 Hz screen never shows a frame quicker than 16.7 ms: more than that is a frame missed now and then)
    if (ms > 18.6) {
      this.wait = 0;
      // as small as it goes and still missing many, or not for the card's sake: then 30, properly. (A good computer that is busy for a
      // moment isn't given up so soon)
      if (!card || this.size <= this.low + 0.001) { if (ms > (this.tier === 'high' ? 24 : 21)) { if (++this.slow >= (this.tier === 'high' ? 4 : 2)) this.hold30(card); } else this.slow = 0; return; }
      this.fail(ms > 22 ? 3 * step : step);
    } else if (ms < 17.4) {
      this.slow = 0;
      // (a few quiet seconds first)
      if (++this.wait >= 4 && this.size + step < this.bad - 0.001) { this.set(this.size + step); this.wait = 0; }
    } else this.wait = 0;
  }

  /** room: for how many of the pictures the card was done by the tick in between */
  private thirty(ms: number, room: number, card: boolean) {
    const { step } = this;
    if (ms > 35.5) {
      this.wait = this.ease = 0;
      if (!card || this.vain > 0) return;
      if (!this.phone) { if (this.size > this.low + 0.001) this.fail(ms > 42 ? 3 * step : step); return; }
      if (this.most < 2 && !this.since && this.size <= this.low + 0.001) return; // (it has been tried, and it helps)
      this.since ??= { size: this.size, ms };
      const helps = ms < this.since.ms * 0.93;
      if (this.size > this.low + 0.001) this.fail(ms > 42 ? 3 * step : step);
      else if (this.most === 2 && ms > 45 && (helps || ms > 60)) { this.soften(); this.fail(3 * step); }
      else if (++this.slow >= 2) {
        // (as small as it gets. If that was no help, back to the large one, and each time it is longer before this is tried again)
        if (!helps) { const { size } = this.since; if (this.most < 2) this.sharpen(); this.set(size); this.vain = 45 * 2 ** Math.min(3, this.vainly++); }
        this.slow = 0;
        this.since = null;
      }
      return;
    }
    this.slow = 0;
    this.since = null;
    if (room < 0.9) { this.wait = this.ease = 0; return; }
    // done in half the time, at a size worth looking at: then sixty it is. (A phone that idled while it was measured looks slower
    // than it is)
    if (this.noSixty < 0 && this.most === 2 && this.size >= this.low) {
      if (++this.ease >= 2) { this.steady = false; this.ease = this.wait = 0; this.bad = 9; this.drop(); this.cool = 0.7; }
      return;
    }
    if (++this.wait < 2) return;
    this.wait = 0;
    if (this.phone && this.most < 2 && this.coarse < 0 && this.size >= sizeFor(SHARP) - 0.001) { this.sharpen(); this.cool = 0.7; }
    else if (this.size + step < this.bad - 0.001) this.set(this.size + step);
  }

  /** sixty is too much: twice the time for each, so it can be finer again. (And each time that happens it waits longer to try) */
  private hold30(card: boolean) {
    this.steady = true;
    this.slow = this.wait = this.ease = 0;
    this.bad = 9;
    this.noSixty = this.sulk = Math.min(600, this.sulk * 2);
    this.since = null;
    if (card) this.set(this.low * 1.25);
    this.cool = 0.7;
  }
  private fail(by: number) { this.bad = this.size; this.badFor = 45; this.set(this.size - by); }

  private set(s: number) {
    s = Math.round(Math.max(this.low, Math.min(this.top, s)) * 100) / 100;
    if (s === this.size) return;
    this.size = s;
    this.cool = 0.7;
  }
}
