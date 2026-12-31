import type { Layout } from './layout';
import type { Spot } from './goal';
import { makeNearest } from './polyline';

// "Go there" on the big map (bigmap.ts): the screen goes dark for a moment, and you stand on the road at that place.
// Nothing can be pressed until the light comes back; meanwhile the land there is made, and the rest of what is first
// seen of it.

/** seconds: until it is dark, dark (at the least), and until all is light again */
const OUT = 0.35, DARK = 0.3, IN = 0.6;
/** no nearer to a road's end than this (m) */
const ROOM = 14;

/** where on the roads you come to: where a place begins, beside a viewpoint, and else what is nearest by road */
export function landing(L: Layout, to: Spot) {
  const place = to.kind === 'place' ? L.places.find((p) => p.name === to.name) : undefined;
  if (place && !place.s) return ROOM; // (Leh, where the drive begins)
  let s = place ? place.s : to.s;
  if (s === null) { const n = makeNearest(); L.roads.nearest(to.x, to.z, 12000, n); s = n.s; }
  const road = L.roads.line(s);
  return Math.min(road.length - ROOM, Math.max(road.start + ROOM, s));
}

export class Jump {
  private stage: '' | 'out' | 'dark' | 'in' = '';
  private k = 0;
  private shade = 0;
  private to: Spot | null = null;
  private veil = document.createElement('div');

  /** arrive: it is dark, so put everything there. (Made before all else that listens for keys: it gets them first) */
  constructor(private arrive: (to: Spot) => void) {
    this.veil.id = 'veil';
    this.veil.hidden = true;
    document.body.append(this.veil);
    addEventListener('keydown', (e) => { if (this.on) e.stopImmediatePropagation(); }, true);
  }

  /** on the way: nothing else can be done */
  get on() { return this.stage === 'out' || this.stage === 'dark'; }
  /** there, and nobody sees it yet: time for everything that takes some */
  get dark() { return this.stage === 'dark'; }

  go(to: Spot) {
    if (this.on) return;
    this.to = to;
    this.next('out');
    this.show(this.shade);
  }

  /** once a frame, before all else in it */
  update(dt: number) {
    if (!this.stage) return;
    this.k += dt;
    if (this.stage === 'out') {
      // (a frame later than the dark itself, so that it is on the screen before the long one)
      if (this.shade < 1) return this.show(Math.min(1, this.k / OUT));
      this.next('dark');
      this.arrive(this.to!);
    } else if (this.stage === 'dark') { if (this.k >= DARK) this.next('in'); }
    else { this.show(Math.max(0, 1 - this.k / IN)); if (!this.shade) this.next(''); }
  }

  private next(stage: Jump['stage']) {
    this.stage = stage;
    this.k = 0;
    this.veil.hidden = !stage;
    this.veil.style.pointerEvents = this.on ? 'auto' : 'none';
  }

  private show(k: number) { this.shade = k; this.veil.style.opacity = k.toFixed(3); }
}
