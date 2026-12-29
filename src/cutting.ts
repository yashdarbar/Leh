import { ROAD_HALF } from './layout';
import { makeNearest, type Polyline } from './polyline';
import { clamp, lerp, smoothstep } from './noise';
import type { Yard } from './roads';

// A road cut into the finished land: a level bed, and banks up or down to the ground beside it. The road to Pangong isn't
// one of these (the land is made round it: terrain.ts); all the others are.

/** the bed: how wide it is each side of the middle, how steep the banks beside it are, how far out they reach, and how far
 *  the ground lies under the tar (m) */
export const BENCH = 6;
const BANK = 1.15, REACH = 30, UNDER = 0.14;
/** how steeply the ground falls away under the ends of a bridge, and how far at least it stays under the deck */
const SPILL = 1.8, CLEAR = 1.9;
/** a yard: how steep the rock is where one is cut into a mountainside, and the ground where it is banked up; how far out that goes (m) */
const ROCK = 2.6, FILL = 1.1, OUT = 34;

export class Cutting {
  /** all of it lies in here (m) */
  readonly box: { x0: number; z0: number; x1: number; z1: number };
  private nr = makeNearest();
  /** the widest the bed gets */
  private most = BENCH;
  /** the furthest any two neighbouring points of the road lie apart (m) */
  private stride = 0.5;

  /** bench: how wide the bed is, so far along the road, on this side of it (Nearest.side); span: from where to where there is a bridge
   *  under it (s); yards: the level places beside it */
  constructor(readonly road: Polyline, private bench: (s: number, side: number) => number = () => BENCH, private span: [number, number] | null = null, private yards: Yard[] = []) {
    let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
    for (let i = 0; i < road.n; i++) { x0 = Math.min(x0, road.x[i]); x1 = Math.max(x1, road.x[i]); z0 = Math.min(z0, road.z[i]); z1 = Math.max(z1, road.z[i]); }
    for (let i = 1; i < road.n; i++) this.stride = Math.max(this.stride, Math.hypot(road.x[i] - road.x[i - 1], road.z[i] - road.z[i - 1]));
    for (let i = 0; i < road.n; i++) for (const side of [-1, 1]) this.most = Math.max(this.most, bench(road.s[i], side));
    const m = Math.max(40, this.reach(this.most));
    this.box = { x0: x0 - m, z0: z0 - m, x1: x1 + m, z1: z1 + m };
    const b = this.box;
    for (const q of yards) {
      const r = Math.hypot(q.w, q.d) / 2 + OUT;
      b.x0 = Math.min(b.x0, q.x - r); b.x1 = Math.max(b.x1, q.x + r); b.z0 = Math.min(b.z0, q.z - r); b.z1 = Math.max(b.z1, q.z + r);
    }
  }

  /** how far outside this yard a place is (m; less than 0: how far inside) */
  private beside(q: Yard, x: number, z: number) {
    const c = Math.cos(q.ry), s = Math.sin(q.ry), dx = x - q.x, dz = z - q.z;
    const a = Math.abs(dx * c - dz * s) - q.w / 2, b = Math.abs(dx * s + dz * c) - q.d / 2;
    return a > 0 && b > 0 ? Math.hypot(a, b) : Math.max(a, b);
  }

  /** beside a bed so wide, how far out the banks reach */
  private reach(bench: number) { return REACH + 1.6 * Math.max(0, bench - 13); }
  private near(x: number, z: number, r: number) { const b = this.box; return x > b.x0 && x < b.x1 && z > b.z0 && z < b.z1 && this.road.nearest(x, z, r, this.nr); }

  /** how far outside the road's edge, or a yard's, a place is (m; less than 0: on it) */
  off(x: number, z: number) {
    let d = this.near(x, z, 40) ? this.nr.d - ROAD_HALF : 99;
    for (const q of this.yards) { const e = this.beside(q, x, z); if (e < 36) d = Math.min(d, e); }
    return d;
  }

  /** where the ground is cut into 2 m cells for the road: 1, falling to 0 where they join the 8 m ones; `r`: anywhere within r of here */
  fine(x: number, z: number, r = 0) {
    let k = this.near(x, z, Math.max(32, this.most + 14) + r) ? 1 - smoothstep(8, 14, this.nr.d - r - this.bench(this.nr.s, this.nr.side)) : 0;
    for (const q of this.yards) k = Math.max(k, 1 - smoothstep(20, 28, this.beside(q, x, z) - r));
    return k;
  }

  /** The ground here with the road cut into it, and banked up under it; `land`: without. */
  cut(x: number, z: number, land: number) {
    const R = this.road, nr = this.nr;
    for (const q of this.yards) {
      const e = this.beside(q, x, z);
      if (e < OUT) land = lerp(clamp(land, q.y - FILL * Math.max(0, e), q.y + ROCK * Math.max(0, e)), land, smoothstep(OUT - 10, OUT, e));
    }
    if (!this.near(x, z, this.reach(this.most))) return land;
    const d = nr.d, reach = d + 24, y = nr.y, bench = this.bench(nr.s, nr.side), out = this.reach(bench);
    // the height of the road round here: between two legs of it, something of both
    let w = 0, sum = 0;
    for (let i = 0; i < R.n; i++) {
      const dx = R.x[i] - x, dz = R.z[i] - z, q = dx * dx + dz * dz;
      // (from so far off, the next few points can't be in reach either)
      if (q > reach * reach) { i += Math.floor((Math.sqrt(q) - reach) / (this.stride * 1.001)); continue; }
      const k = 1 / ((q + 1) * (q + 1));
      w += k; sum += k * R.y[i];
    }
    const bed = lerp(y, w > 0 ? sum / w : y, smoothstep(BENCH, BENCH + 4, d)) - UNDER, bank = BANK * Math.max(0, d - bench);
    // (a bridge: how far in from its nearer end)
    const under = this.span ? SPILL * Math.max(0, Math.min(nr.s - this.span[0], this.span[1] - nr.s)) : 0;
    return lerp(clamp(land, bed - bank - under, bed + bank - Math.min(under, CLEAR)), land, smoothstep(out - 10, out, d));
  }
}
