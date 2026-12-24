export type Tier = 'low' | 'high';

/** Integrated and mobile GPUs get the low tier. ?q=low / ?q=high overrides. */
export function detectTier(): Tier {
  const q = new URLSearchParams(location.search).get('q');
  if (q === 'low' || q === 'high') return q;
  try {
    const gl = document.createElement('canvas').getContext('webgl2');
    const ext = gl?.getExtension('WEBGL_debug_renderer_info');
    const name = ext ? String(gl!.getParameter(ext.UNMASKED_RENDERER_WEBGL)) : '';
    if (/intel|uhd|iris|mali|adreno|powervr|apple gpu|swiftshader|llvmpipe/i.test(name)) return 'low';
  } catch { /* fall through */ }
  return 'high';
}

/**
 * Sets how much of the screen's size the scene is drawn at (upscale.ts brings it up to the full size), to hold the
 * frame rate. The picture is what this game is for, so it gives up speed down to about 40 fps before it gives up
 * detail, and it always tries to climb back: a stretch of road that was too much once is tried again later.
 */
export class DynamicResolution {
  scale: number;
  private low: number;
  private high: number;
  private acc = 0;
  private frames = 0;
  private cool = 3;
  private wait = 0;
  /** a size that proved too much, and for how much longer it isn't tried again (s) */
  private bad = 9;
  private badFor = 0;

  constructor(tier: Tier) {
    [this.low, this.high] = tier === 'low' ? [0.6, 0.85] : [0.6, 1];
    this.scale = tier === 'low' ? 0.75 : 1;
  }

  /** returns the size to draw at */
  sample(dt: number) {
    this.cool -= dt;
    if ((this.badFor -= dt) < 0) this.bad = 9;
    if (this.cool > 0) { this.acc = this.frames = 0; return this.scale; }
    this.acc += dt;
    this.frames++;
    if (this.acc < 1) return this.scale;
    const ms = (this.acc / this.frames) * 1000;
    this.acc = this.frames = 0;
    if (ms > 25.5) {
      this.bad = this.scale; this.badFor = 20;
      this.set(this.scale - (ms > 32 ? 0.1 : 0.05));
      this.wait = 0;
    } else if (ms < 20.5) {
      // (a few quiet seconds first; a 60 Hz screen never shows a frame quicker than 16.7 ms, so there is no asking for less)
      if (++this.wait >= 3 && this.scale + 0.05 < this.bad - 0.001) { this.set(this.scale + 0.05); this.wait = 0; }
    } else this.wait = 0;
    return this.scale;
  }

  private set(s: number) {
    s = Math.round(Math.max(this.low, Math.min(this.high, s)) * 100) / 100;
    if (s === this.scale) return;
    this.scale = s;
    this.cool = 0.7;
  }
}
