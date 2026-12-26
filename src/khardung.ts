import type { Layout } from './layout';
import { ROAD_HALF } from './layout';
import { makeNearest } from './polyline';
import { Simplex2, clamp, lerp, smoothstep } from './noise';
import { erode, settle, type Relief } from './erode';

// The land under the road from Leh to Khardung La. The main map knows nothing of that road: north of Leh its hills stand
// some 50 m high, and the pass is at 175. So here the land is lifted to meet the road, as a broad arm of the Ladakh range
// that rises from the town to a crest with the pass in it, and runs out past the edge of the map. The old hills are still
// there, riding on it; then water cuts new valleys into its flanks (erode.ts), and last the road is cut in.
//
// Like Ser Kangri (horn.ts) it is set down on the finished land, so nothing outside it is changed by it.

type Ground = (x: number, z: number) => number;

/** the crest: how far it stands over the pass either side of it (m), at so many metres along it; and how broad it is */
const CREST = { over: 62, broad: 95, gap: 34, rise: 120, long: 420 };
/** how far from the road the land is lifted all the way, and where that ends (m) */
const FULL = 50, NONE = 345;
/** how far the spurs and hollows in its flanks stand out (m) */
const SPURS = 46;
/** how near the Indus it may come (m from the river's middle) */
const RIVER = 46, BANKS_OF_IT = 190;
/** and how near the palace hill's middle (m) */
const PALACE = 84, PALACE_FAR = 190;
/** the bed: how wide it is each side of the middle, and how steep the banks beside it are, and how far out they reach */
const BENCH = 6, BANK = 1.15, REACH = 30, UNDER = 0.14;
/** on top of the pass it is wider by this much, to pull over on: from so far before the top, over so many metres */
const WIDER = 6.5, FROM = 66, OVER = 22;

export class Khardung {
  /** what may change: a box round it (m); its north side lies outside the map */
  readonly box: { x0: number; z0: number; x1: number; z1: number };
  readonly top: { x: number; z: number; y: number };
  private nr = makeNearest();
  /** along the road, every so many metres: where it is, and how much too low the land there was */
  private low: { x: number; z: number; need: number }[] = [];
  private along: { x: number; z: number };
  private noise = new Simplex2(5359);

  constructor(private L: Layout) {
    const R = L.side.road, p = R.at(L.side.sTop);
    this.top = { x: p[0], z: p[2], y: p[1] };
    // (the crest runs square across the road)
    this.along = { x: -p[4], z: p[3] };
    let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
    for (let i = 0; i < R.n; i++) { x0 = Math.min(x0, R.x[i]); x1 = Math.max(x1, R.x[i]); z0 = Math.min(z0, R.z[i]); z1 = Math.max(z1, R.z[i]); }
    this.box = { x0: x0 - 120, z0: z0 - 560, x1: x1 + 560, z1: z1 + 40 };
  }

  near(x: number, z: number) { const b = this.box; return x > b.x0 && x < b.x1 && z > b.z0 && z < b.z1; }

  /** Take the measure of the land under the road, as an average over `wide` metres round it; `land` is its height anywhere. */
  measure(land: Ground, wide: number) {
    const R = this.L.side.road, p = [0, 0, 0, 0, 0];
    this.low = [];
    for (let s = 4; s < R.length; s += 12) {
      R.at(s, p);
      let h = 0, n = 0;
      for (let r = 0; r <= 3; r++) for (let a = 0; a < (r ? 10 : 1); a++, n++) h += land(p[0] + (r / 3) * wide * Math.cos(a * 0.628), p[2] + (r / 3) * wide * Math.sin(a * 0.628));
      this.low.push({ x: p[0], z: p[2], need: p[1] - h / n });
    }
  }

  /** how much too low the land round here is (m), counting from `full` to `none` metres off the road less and less */
  private need(x: number, z: number, full: number, none: number) {
    let w = 0, sum = 0, near = 0;
    for (const p of this.low) {
      const q = (x - p.x) ** 2 + (z - p.z) ** 2, k = 1 / (q + (full * full) / 2) ** 2;
      w += k; sum += k * p.need;
      near += 1 / (q + 25) ** 3;
    }
    // (a distance to the road without the creases that the distance to a winding line has)
    return (sum / w) * (1 - smoothstep(full, none, near ** (-1 / 6) * 1.35));
  }
  /** nothing changes at the Indus, nor on the main road, nor on the hill the palace of Leh stands on */
  private spare(x: number, z: number) {
    const { L, nr } = this;
    return (L.river.nearest(x, z, BANKS_OF_IT + 20, nr) ? smoothstep(RIVER, BANKS_OF_IT, nr.d) : 1) * (L.road.nearest(x, z, 160, nr) ? smoothstep(20, 150, nr.d) : 1)
      * smoothstep(PALACE, PALACE_FAR, Math.hypot(x - L.hills.palace.x, z - L.hills.palace.z));
  }

  /** how far the land is lifted at a place, before water and the road have cut into it (m) */
  lift(x: number, z: number) {
    if (!this.near(x, z)) return 0;
    const { top, along, noise } = this;
    let up = Math.max(0, this.need(x, z, FULL, NONE));
    // the crest: up either side of the pass, then sinking away
    const rx = x - top.x, rz = z - top.z, a = Math.abs(rx * along.x + rz * along.z), b = Math.abs(rx * along.z - rz * along.x);
    const wave = 0.8 + 0.5 * noise.noise(x / 130, z / 130);
    up += CREST.over * wave * smoothstep(CREST.gap, CREST.rise, a) * (1 - smoothstep(CREST.rise, CREST.long, a)) * Math.exp(-((b / CREST.broad) ** 2));
    // spurs and hollows
    up += (noise.ridged(x / 210 + 3, z / 210, 3) - 0.42) * SPURS * smoothstep(15, 70, up);
    return Math.max(0, up) * this.spare(x, z);
  }
  /** how far it is brought back to the road afterwards (m, up or down) */
  mend(x: number, z: number) { return this.near(x, z) ? this.need(x, z, 22, 130) * this.spare(x, z) : 0; }

  /**
   * Lift a piece of the land, whose corner is at x0, z0, and let water at it. `g.h` comes in as the old land, and what is
   * not lifted stays as it was. `edge`: where this piece joins another, that one's height, and how much it counts here
   * (1: just that).
   */
  raise(g: Relief, x0: number, z0: number, high: Ground, steep: Ground, edge?: (x: number, z: number) => [height: number, counts: number]) {
    const { nx, nz, cell, h } = g, N = nx * nz, up = new Float32Array(N);
    for (let k = 0; k < N; k++) {
      const x = x0 + (k % nx) * cell, z = z0 + ((k / nx) | 0) * cell, [other, w] = edge ? edge(x, z) : [0, 0];
      up[k] = this.lift(x, z);
      h[k] = lerp(h[k] + up[k], other, w * smoothstep(0, 12, up[k]));
      g.uk[k] = high(x, z); g.talus[k] = steep(x, z);
      if (w === 1) h[k] = other;
      if (w === 1 || up[k] < 0.3) g.fixed[k] = 1;
    }
    const lifted = h.slice();
    erode(g, 5, 0.3);
    settle(g, 2);
    for (let k = 0; k < N; k++) if (!g.fixed[k]) h[k] = lerp(lifted[k], h[k], smoothstep(1, 16, up[k]));
  }

  /** how far outside the road's edge a place is (m; less than 0: on it) */
  off(x: number, z: number) { return this.near(x, z) && this.L.side.road.nearest(x, z, 40, this.nr) ? this.nr.d - ROAD_HALF : 99; }

  /** how wide the bed is each side of the middle, so far along the road (m) */
  private bench(s: number) { return BENCH + WIDER * smoothstep(this.L.side.sTop - FROM, this.L.side.sTop - FROM + OVER, s); }

  /** where the ground is cut into 2 m cells for the road: 1, falling to 0 where they join the 8 m ones; `r`: anywhere within r of here */
  fine(x: number, z: number, r = 0) { return this.near(x, z) && this.L.side.road.nearest(x, z, 32 + r, this.nr) ? 1 - smoothstep(8, 14, this.nr.d - r - this.bench(this.nr.s)) : 0; }

  /** The ground here with the road cut into it, and banked up under it; `land`: without. */
  cut(x: number, z: number, land: number) {
    const R = this.L.side.road, nr = this.nr;
    if (!this.near(x, z) || !R.nearest(x, z, REACH, nr)) return land;
    const d = nr.d, reach = d + 24, y = nr.y, bench = this.bench(nr.s);
    // the height of the road round here: between two legs of it, something of both
    let w = 0, sum = 0;
    for (let i = 0; i < R.n; i++) {
      const dx = R.x[i] - x, dz = R.z[i] - z, q = dx * dx + dz * dz;
      if (q > reach * reach) continue;
      const k = 1 / ((q + 1) * (q + 1));
      w += k; sum += k * R.y[i];
    }
    const bed = lerp(y, w > 0 ? sum / w : y, smoothstep(BENCH, BENCH + 4, d)) - UNDER, bank = BANK * Math.max(0, d - bench);
    return lerp(clamp(land, bed - bank, bed + bank), land, smoothstep(REACH - 10, REACH, d));
  }
}
