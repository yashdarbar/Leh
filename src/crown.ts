import { clamp, lerp, smoothstep } from './noise';

// The very top of a summit. As the mountains are made it is a single point of the 8 m grid, a spike whose sides fall away
// from under anything that is put on it. So the tip is worn down to a small place that is almost level, longer along the
// ridge than across it, and from its rounded edge the ground goes down in one line to the mountain's own side.

const WAYS = 48;
/** how far out the mountain is as it was (m), and over how much of that it turns into it */
const OUT = 18, FADE = 4;
/** the level place: how far it reaches across the ridge and along it (m), on a gentle mountain; on a steep one it is smaller, or
 *  the top would be a table; and how much is worn off the tip, at the least and at the most */
const SHORT = 4.2, LONG = 6.8, STEEP = 0.72, WORN = [0.25, 4.4];
/** how wide its rounded edge is (m) */
const ROUND = 4.5;

/** the larger (k > 0) or the smaller (k < 0) of the two, rounded off where they are nearly the same */
const soft = (a: number, b: number, k: number) => {
  const w = Math.abs(k), h = w > 0 ? Math.max(0, w - Math.abs(a - b)) / w : 0;
  return k > 0 ? Math.max(a, b) + (h * h * w) / 4 : Math.min(a, b) - (h * h * w) / 4;
};

export class Crown {
  static readonly OUT = OUT;
  /** how high the level place lies */
  readonly y: number;
  /** each way round from +x: how far it is to the edge, and how steeply the ground goes down from there */
  private readonly far: number[];
  private readonly down: number[];

  constructor(readonly x: number, readonly z: number, was: (x: number, z: number) => number) {
    const top = was(x, z), ways = Array.from({ length: WAYS }, (_, k) => (k / WAYS) * Math.PI * 2);
    const fall = (r: number) => ways.map((a) => top - was(x + Math.cos(a) * r, z + Math.sin(a) * r)), mean = (v: number[]) => v.reduce((p, q) => p + q, 0) / WAYS;
    const lean = mean(fall(6)) / 6, size = lerp(1, STEEP, smoothstep(0.5, 1.4, lean));
    this.y = top - clamp((1.7 + 0.8 * lean) * lean, WORN[0], WORN[1]);
    // (a ridge is where it falls the least; a little to both sides counts too, so that the edge is a round line)
    const f = fall(11), m = mean(f), round = f.map((_, k) => mean(f.map((v, i) => { const d = Math.min((i - k + WAYS) % WAYS, (k - i + WAYS) % WAYS); return d <= 4 ? (v * WAYS) / 9 : 0; })));
    this.far = round.map((v, k) => size * lerp(LONG, SHORT, smoothstep(0.35, 1.3, v / m)) + 0.35 * Math.sin(ways[k] * 3 + x) + 0.25 * Math.sin(ways[k] * 5 + z));
    const end = fall(OUT);
    this.down = this.far.map((r, k) => Math.max(0, this.y - (top - end[k])) / (OUT - r - ROUND / 2));
  }

  /** one that was worked out before (landfile.ts) */
  static from(c: { x: number; z: number; y: number; far: number[]; down: number[] }): Crown { return Object.assign(Object.create(Crown.prototype) as Crown, c); }
  get plain() { const { x, z, y, far, down } = this; return { x, z, y, far, down }; }

  private way(v: number[], x: number, z: number) {
    const a = (Math.atan2(z - this.z, x - this.x) / (Math.PI * 2) + 1) * WAYS, k = Math.floor(a);
    return lerp(v[k % WAYS], v[(k + 1) % WAYS], a - k);
  }

  /** how far it is from the edge of the level place (m, below 0 on it) */
  off(x: number, z: number) { return Math.hypot(x - this.x, z - this.z) - this.way(this.far, x, z); }

  /** how much the land at a place is this top's: 1, and further out down to 0 */
  own(x: number, z: number) {
    const d = (x - this.x) ** 2 + (z - this.z) ** 2;
    return d < OUT * OUT ? 1 - smoothstep(OUT - FADE, OUT, Math.sqrt(d)) : 0;
  }

  /** the land's height here, which was h */
  worn(x: number, z: number, h: number) {
    const d = Math.hypot(x - this.x, z - this.z), w = this.own(x, z);
    if (w <= 0) return h;
    // (not quite level: a little higher in the middle)
    const t = d - this.way(this.far, x, z), y = this.y - 0.012 * d;
    if (t <= 0) return y;
    const low = y - this.way(this.down, x, z) * (t < ROUND ? (t * t) / (2 * ROUND) : t - ROUND / 2), k = Math.min(1.2, t * 0.5);
    return lerp(h, soft(soft(h, low, k), y + 0.12 * t, -k), w);
  }
}
