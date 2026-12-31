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

/**
 * Sets how much of the screen's size the scene is drawn at (upscale.ts brings it up to the full size), to hold the
 * frame rate.
 *
 * Pictures reach the screen on its ticks, 60 a second: a frame that isn't ready for one waits for the next, so the
 * choices are 60 a second, 30, 20, and unsteady mixtures of them. A machine that can keep to 60 is held there (or not
 * far under: the picture is what this game is for). One that can't is held to a steady 30, with as much detail as
 * leaves nearly every frame ready in time; drawing smaller than that would gain nothing but a restless picture.
 *
 * A phone's screen has two or three dots to each of the page's, all of them too small to miss but not too small to
 * see when they are not there. So its finished picture is made twice as fine as the page (ratio), out of scenes that
 * are drawn no larger than the chip can manage: here `size` counts the scene's dots to one of the page's, and can go
 * well past 1. If even the smallest scenes are too slow, the finished picture gets coarser too.
 */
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

  constructor(private tier: Tier, private phone = PHONE) {
    [this.low, this.high] = phone ? [0.6, 1.5] : tier === 'low' ? [0.6, 0.85] : [0.6, 1];
    this.step = phone ? 0.1 : 0.05;
    // (a small screen starts finer than a tablet's, for the same work)
    this.size = phone ? Math.round(Math.min(0.9, Math.max(0.7, Math.sqrt(3.2e5 / (innerWidth * innerHeight)))) * 10) / 10 : tier === 'low' ? 0.7 : 1;
    this.steady = tier === 'low';
  }

  /** the canvas's dots to one of the page's */
  get ratio() {
    if (!this.phone) return Math.min(devicePixelRatio, this.tier === 'low' ? 1 : 1.75);
    // (a tablet's screen has so many that twice as fine would be too much work: 2.4 million at the most)
    return Math.max(1, Math.min(devicePixelRatio, this.most, Math.sqrt(2.4e6 / (innerWidth * innerHeight))));
  }

  /** how large the scene is drawn, as a part of the canvas's size */
  get scale() { return this.phone ? Math.min(1, this.size / this.ratio) : this.size; }

  /** returns the size to draw at */
  sample(dt: number) {
    this.cool -= dt;
    this.coarse -= dt;
    if ((this.badFor -= dt) < 0) this.bad = 9;
    if (this.cool > 0) { this.acc = this.frames = 0; return this.scale; }
    this.acc += dt;
    this.frames++;
    if (this.acc < 1.5) return this.scale;
    const ms = (this.acc / this.frames) * 1000, step = this.step;
    this.acc = this.frames = 0;
    // (a 60 Hz screen never shows a frame quicker than 16.7 ms, so there is no asking for less)
    if (ms < 20.5) this.steady = false;
    if (ms > (this.steady ? 34.5 : 25.5)) {
      // (nothing left to make smaller, and still slow twice running: a coarser canvas, for a minute and a half at least)
      if (!this.phone || !this.steady || this.size > this.low || ms < 37) this.slow = 0;
      else if (++this.slow >= 2 && this.most > 1) { this.most -= 0.5; this.coarse = 90; this.slow = 0; this.cool = 0.7; }
      this.bad = this.size; this.badFor = 20;
      // as small as it goes and still nowhere near 60: then 30, properly
      if (!this.steady && this.size <= this.low) { this.steady = true; this.bad = 9; }
      this.set(this.size - (ms > (this.steady ? 39 : 32) ? 2 * step : step));
      this.wait = 0;
    } else if (ms < (this.steady ? 32.4 : 20.5)) {
      this.slow = 0;
      // (a few quiet seconds first)
      if (++this.wait >= 2) {
        if (this.phone && this.most < 2 && this.coarse < 0 && this.size >= 0.9) { this.most += 0.5; this.cool = 0.7; this.wait = 0; }
        else if (this.size + step < this.bad - 0.001) { this.set(this.size + step); this.wait = 0; }
      }
    } else this.wait = this.slow = 0;
    return this.scale;
  }

  private set(s: number) {
    s = Math.round(Math.max(this.low, Math.min(this.high, s)) * 100) / 100;
    if (s === this.size) return;
    this.size = s;
    this.cool = 0.7;
  }
}
