import * as THREE from 'three';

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

/** Adjusts render resolution to hold the frame rate. */
export class DynamicResolution {
  scale: number;
  private acc = 0;
  private frames = 0;
  private cool = 0;

  constructor(private renderer: THREE.WebGLRenderer, private max: number, tier: Tier) {
    this.scale = Math.min(devicePixelRatio, max) * (tier === 'low' ? 0.75 : 1);
    renderer.setPixelRatio(this.scale);
  }

  sample(dt: number) {
    this.acc += dt;
    this.frames++;
    this.cool -= dt;
    if (this.acc < 1 || this.cool > 0) return;
    const ms = (this.acc / this.frames) * 1000;
    this.acc = 0;
    this.frames = 0;
    const top = Math.min(devicePixelRatio, this.max);
    let next = this.scale;
    if (ms > 21) next = Math.max(0.5, this.scale - 0.1);
    else if (ms < 14.5) next = Math.min(top, this.scale + 0.05);
    if (next !== this.scale) {
      this.scale = next;
      this.renderer.setPixelRatio(next);
      this.cool = 1.5;
    }
  }
}
