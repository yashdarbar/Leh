import { ROAD_HALF } from './layout';
import { makeNearest, type Polyline } from './polyline';
import { clamp, lerp, smoothstep } from './noise';

// A road cut into the finished land: a level bed, and banks up or down to the ground beside it. The road to Pangong isn't
// one of these (the land is made round it: terrain.ts); all the others are.

/** the bed: how wide it is each side of the middle, how steep the banks beside it are, how far out they reach, and how far
 *  the ground lies under the tar (m) */
export const BENCH = 6;
const BANK = 1.15, REACH = 30, UNDER = 0.14;

export class Cutting {
  /** all of it lies in here (m) */
  readonly box: { x0: number; z0: number; x1: number; z1: number };
  private nr = makeNearest();
  /** the widest the bed gets */
  private most = BENCH;

  /** bench: how wide the bed is, so far along the road, on this side of it (Nearest.side) */
  constructor(readonly road: Polyline, private bench: (s: number, side: number) => number = () => BENCH) {
    let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
    for (let i = 0; i < road.n; i++) { x0 = Math.min(x0, road.x[i]); x1 = Math.max(x1, road.x[i]); z0 = Math.min(z0, road.z[i]); z1 = Math.max(z1, road.z[i]); }
    for (let i = 0; i < road.n; i++) for (const side of [-1, 1]) this.most = Math.max(this.most, bench(road.s[i], side));
    const m = Math.max(40, this.reach(this.most));
    this.box = { x0: x0 - m, z0: z0 - m, x1: x1 + m, z1: z1 + m };
  }

  /** beside a bed so wide, how far out the banks reach */
  private reach(bench: number) { return REACH + 1.6 * Math.max(0, bench - 13); }
  private near(x: number, z: number, r: number) { const b = this.box; return x > b.x0 && x < b.x1 && z > b.z0 && z < b.z1 && this.road.nearest(x, z, r, this.nr); }

  /** how far outside the road's edge a place is (m; less than 0: on it) */
  off(x: number, z: number) { return this.near(x, z, 40) ? this.nr.d - ROAD_HALF : 99; }

  /** where the ground is cut into 2 m cells for the road: 1, falling to 0 where they join the 8 m ones; `r`: anywhere within r of here */
  fine(x: number, z: number, r = 0) { return this.near(x, z, Math.max(32, this.most + 14) + r) ? 1 - smoothstep(8, 14, this.nr.d - r - this.bench(this.nr.s, this.nr.side)) : 0; }

  /** The ground here with the road cut into it, and banked up under it; `land`: without. */
  cut(x: number, z: number, land: number) {
    const R = this.road, nr = this.nr;
    if (!this.near(x, z, this.reach(this.most))) return land;
    const d = nr.d, reach = d + 24, y = nr.y, bench = this.bench(nr.s, nr.side), out = this.reach(bench);
    // the height of the road round here: between two legs of it, something of both
    let w = 0, sum = 0;
    for (let i = 0; i < R.n; i++) {
      const dx = R.x[i] - x, dz = R.z[i] - z, q = dx * dx + dz * dz;
      if (q > reach * reach) continue;
      const k = 1 / ((q + 1) * (q + 1));
      w += k; sum += k * R.y[i];
    }
    const bed = lerp(y, w > 0 ? sum / w : y, smoothstep(BENCH, BENCH + 4, d)) - UNDER, bank = BANK * Math.max(0, d - bench);
    return lerp(clamp(land, bed - bank, bed + bank), land, smoothstep(out - 10, out, d));
  }
}
