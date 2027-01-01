import type * as THREE from 'three';
import type { Post } from './post';
import type { Sound } from './sound';
import { PHONE, type DynamicResolution, type Tier } from './quality';

/**
 * How fast the game runs on this device, in a corner of the screen: only with ?speed=1 in the address. To be read off a
 * phone, where there is nothing else to measure with.
 */
export class SpeedNote {
  static readonly asked = new URLSearchParams(location.search).get('speed') === '1';
  private box = document.createElement('div');
  private chip = 'unknown chip';
  private loaded = performance.now() / 1000;
  private from = 0;
  private count = 0;
  private worst = 0;
  private work = 0;
  /** the slowest second since the start (after the first ten, in which much is still being made) */
  private least = Infinity;

  constructor(private renderer: THREE.WebGLRenderer, private post: Post, private dynres: DynamicResolution, private tier: Tier, private sound: Sound) {
    const gl = renderer.getContext(), ext = gl.getExtension('WEBGL_debug_renderer_info');
    if (ext) this.chip = String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL));
    // (on a phone the little map has the corner, so it goes below that)
    this.box.style.cssText = `position:fixed;left:max(${PHONE ? 16 : 8}px,env(safe-area-inset-left));top:${PHONE ? 'calc(max(12px,env(safe-area-inset-top)) + 112px)' : '8px'};z-index:99;padding:6px 10px;border-radius:8px;background:rgba(0,0,0,.72);color:#fff;font:${PHONE ? 10 : 12}px/1.4 ui-monospace,monospace;white-space:pre;pointer-events:none`;
    document.body.appendChild(this.box);
  }

  /** once a picture. now: ms; dt: how long the last one took (s); done: when the game's own work for this one was over (ms) */
  tick(now: number, dt: number, done: number) {
    if (!this.from) this.from = now;
    this.count++;
    this.work += done - now;
    this.worst = Math.max(this.worst, dt);
    const gone = (now - this.from) / 1000;
    if (gone < 1) return;
    const fps = this.count / gone, c = this.renderer.domElement, t = this.post.target;
    if (performance.now() / 1000 > this.loaded + 10) this.least = Math.min(this.least, fps);
    this.box.textContent = [
      `${fps.toFixed(0)} pictures a second${this.least < 1e3 ? ` (least ${this.least.toFixed(0)})` : ''}`,
      `slowest one ${(this.worst * 1000).toFixed(0)} ms, the processor's part ${(this.work / this.count).toFixed(0)} ms`,
      `drawn ${t.width} x ${t.height}, shown ${c.width} x ${c.height}`,
      `screen ${Math.round(innerWidth * devicePixelRatio)} x ${Math.round(innerHeight * devicePixelRatio)} (${devicePixelRatio.toFixed(2)})`,
      `loaded in ${this.loaded.toFixed(0)} s, ${this.tier}, size ${this.dynres.size.toFixed(2)}, for ${this.dynres.goal} a second (${this.dynres.found})`,
      this.sound.says,
      this.chip,
    ].join('\n');
    this.from = now;
    this.count = this.worst = this.work = 0;
  }
}
