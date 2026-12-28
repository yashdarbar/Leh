// The stream that runs over the road just before Pangong Tso, as streams do at many places in Ladakh, where there is no
// bridge but a dip in the road that the water has washed the tar out of.
//
// The land already had its dry bed here (terrain.ts found it: the way the melt water of the slopes above takes). So the
// stream comes up out of the gravel of that bed, runs beside the road, crosses it at a slant in a sheet no deeper than a
// hand is long, drops off its edge in a little white water, and sinks into the gravel of the hollow below.
//
// Everything that has to know about it asks here: the land, which is cut for it (terrain.ts), the road (layout.ts, the dip
// is made here), the water you see (fordwater.ts), and the water the wheels and the feet feel (main.ts).
import type { Polyline } from './polyline';
import { Polyline as Line, makeNearest, resampleSmooth } from './polyline';
import { ROAD_HALF } from './layout';
import { clamp, lerp, smoothstep } from './noise';

/** Along the bed, downstream. x, z; the water's height over the lake's; half its width; how deep it is in the middle (all m) */
const COURSE: [number, number, number, number, number][] = [
  [1358.5, 252, 1.4, 0.7, 0.05],
  [1351.8, 244.5, 1.06, 1.2, 0.14],
  [1347.6, 236, 0.8, 1.5, 0.18],
  [1343.4, 228.5, 0.55, 1.5, 0.2],
  [1341.8, 220, 0.42, 1.9, 0.24],
  [1338.6, 211.8, 0.31, 1.6, 0.18],
  [1334.6, 204.5, 0.22, 1.9, 0.22],
  [1331, 197.5, 0.15, 1.8, 0.2],
  [1327.4, 190.5, 0.09, 2.1, 0.22],
  [1324.9, 183, 0.05, 3.2, 0.2],
  [1322.6, 175.4, -0.1, 4.2, 0.18], // (on the road)
  [1320.5, 168, -0.22, 3.2, 0.2],
  [1318.7, 163.6, -0.55, 2.2, 0.16],
  [1315.4, 158.8, -1.1, 1.8, 0.18],
  [1309.4, 155.7, -1.42, 1.6, 0.2],
  [1302.6, 153, -1.58, 1.8, 0.22],
  [1295, 149, -1.82, 1.4, 0.18],
  [1288.2, 143.2, -2.12, 1.4, 0.18],
  [1284.6, 135, -2.34, 1.5, 0.16],
  [1279.4, 127, -2.54, 1.2, 0.12],
  [1272, 121.6, -2.66, 0.7, 0.05],
];
/** where it crosses: the middle of the road there */
const CROSS = { x: 1322.6, z: 175.4 };
/** the dip in the road: how deep, how far it reaches either way, and how far on its middle is (the road climbs here: so its
 *  lowest place is where the water runs) (m) */
const DIP = 0.34, REACH = 12.5, ON = 3;
/** how deep the sheet on the tar is in the middle */
const SHEET = 0.15;
/** The old beach ridge (terrain.ts) that keeps the lake out of the hollow the road comes through had a gap here, and the
 *  lake's level stood across the road. From one end of the gap to the other: the ridge goes on, this high over the lake. */
const GAP = { x0: 1331.5, z0: 150, x1: 1342, z1: 171, high: 1.1, half: 3, out: 11 };
/** the land changes no further than this from the stream (m) */
const FAR = 15;

export class Ford {
  readonly line: Polyline;
  /** where on the road to Pangong it is */
  readonly s: number;
  /** how far along the stream the middle of the road is */
  readonly over: number;
  readonly box: { x0: number; z0: number; x1: number; z1: number };
  private half: number[] = [];
  private deep: number[] = [];
  private nl = makeNearest();
  private nr = makeNearest();

  constructor(private road: Polyline, readonly lake: number) {
    const c = resampleSmooth(COURSE.map((p) => p[0]), COURSE.map((p) => p[1]), COURSE.map((p) => p[2]), 0.5);
    // (water only runs down)
    for (let i = 1; i < c.y.length; i++) c.y[i] = Math.min(c.y[i], c.y[i - 1] - 0.0005);
    this.line = new Line(c.x, c.z, c.y.map((y) => y + lake), 8);
    // the widths and the depths, from one of the points above to the next
    const at = COURSE.map(([x, z]) => (this.line.nearest(x, z, 4, this.nl), this.nl.s));
    for (let i = 0, k = 0; i < this.line.n; i++) {
      const s = this.line.s[i];
      while (k < at.length - 2 && s > at[k + 1]) k++;
      const t = smoothstep(at[k], at[k + 1], s), ends = smoothstep(0, 7, s) * (1 - smoothstep(this.line.length - 9, this.line.length, s));
      // (no two metres of a bank are alike)
      const uneven = 1 + 0.13 * Math.sin(s * 0.83) + 0.1 * Math.sin(s * 1.91 + 1);
      this.half.push(lerp(COURSE[k][3], COURSE[k + 1][3], t) * uneven * lerp(0.4, 1, ends));
      this.deep.push(lerp(COURSE[k][4], COURSE[k + 1][4], t) * ends);
    }
    this.line.nearest(CROSS.x, CROSS.z, 4, this.nl);
    this.over = this.nl.s;
    road.nearest(CROSS.x, CROSS.z, 12, this.nr);
    this.s = this.nr.s;
    const xs = [...c.x, GAP.x0, GAP.x1], zs = [...c.z, GAP.z0, GAP.z1], m = GAP.out + 4;
    this.box = { x0: Math.min(...xs) - m, z0: Math.min(...zs) - m, x1: Math.max(...xs) + m, z1: Math.max(...zs) + m };
  }

  near(x: number, z: number, by = 0) { const b = this.box; return x > b.x0 - by && x < b.x1 + by && z > b.z0 - by && z < b.z1 + by; }

  /** how much lower the road runs here than it did (m) */
  private dipAt(s: number) { const d = Math.abs(s - this.s - ON); return d < REACH ? DIP * Math.cos((d / REACH) * (Math.PI / 2)) ** 2 : 0; }
  /** The road goes down into the stream and up again. Done when the land is there already (it was made from the road as it
   *  was, and so was everything that lies on it), on every line that has this road in it. */
  dip(...lines: Polyline[]) { for (const l of lines) for (let i = 0; i < l.n; i++) l.y[i] -= this.dipAt(l.s[i]); }

  /** how much of the road is washed out here, 0..1 */
  washed(s: number) { return s < 0 ? 0 : 1 - smoothstep(5.5, 10, Math.abs(s - this.s)); }

  /** the stream beside a place: how far to its middle, half its width there, its level, its depth. null: too far off */
  private beside(x: number, z: number, r: number) {
    const n = this.nl;
    if (!this.near(x, z) || !this.line.nearest(x, z, r, n)) return null;
    // (at its two ends it isn't cut off square: from there on it is as far to it as to the end)
    const i = Math.min(n.i, this.line.n - 2), t = clamp((n.s - this.line.s[i]) / Math.max(1e-6, this.line.s[i + 1] - this.line.s[i]), 0, 1);
    return { d: n.d, half: lerp(this.half[i], this.half[i + 1], t), y: n.y, deep: lerp(this.deep[i], this.deep[i + 1], t), s: n.s };
  }

  /** The land as the stream and the ridge have it, where it was h high. flat: how far the bed lies under the road's middle, and
   *  from how far off the road to how far the ground beside it is its own (terrain.ts). */
  land(x: number, z: number, h: number, bed: number, flat: number, out: number) {
    let g = h;
    const nr = this.nr, road = this.road.nearest(x, z, out, nr) ? nr.d : Infinity;
    // the road's bed goes down with the road
    if (road < out) g -= this.dipAt(nr.s) * (1 - smoothstep(flat, out, road));
    const under = nr.y - bed;
    // the ridge goes on across its gap
    {
      const ex = GAP.x1 - GAP.x0, ez = GAP.z1 - GAP.z0, t = clamp(((x - GAP.x0) * ex + (z - GAP.z0) * ez) / (ex * ex + ez * ez), 0, 1);
      const d = Math.hypot(x - GAP.x0 - ex * t, z - GAP.z0 - ez * t) + 0.7 * Math.sin(x * 0.45) * Math.sin(z * 0.38 + 1);
      const top = this.lake + GAP.high + 0.14 * Math.sin(x * 0.31 + z * 0.23);
      if (g < top) g = lerp(g, top, (1 - smoothstep(GAP.half, GAP.out, d)) * smoothstep(flat + 0.5, flat + 7, road));
    }
    const b = this.beside(x, z, FAR);
    if (b) {
      const n = b.d - b.half;
      let c: number;
      if (n < 0) c = b.y - b.deep * (1 - (b.d / b.half) ** 2);
      else {
        // its banks: a low bar of gravel where the ground beside it lies lower than the water; else up to the ground
        const bar = b.y + 0.08 * smoothstep(0, 1.1, n) - 0.34 * Math.max(0, n - 1.8), bank = b.y + 0.02 + 0.05 * smoothstep(0, 1, n) + 0.3 * Math.max(0, n - 0.5);
        c = clamp(g, Math.min(bar, bank), bank);
      }
      c = lerp(c, g, smoothstep(FAR - 5, FAR, b.d));
      // (beside the road it may cut into the bed of it, but not stand over it)
      if (road < flat + 2.5) c = lerp(road < 4.2 ? Math.min(under, c) : Math.min(c, g), c, smoothstep(flat, flat + 2.5, road));
      g = lerp(g, c, smoothstep(0, 5, b.s) * (1 - smoothstep(this.line.length - 6, this.line.length, b.s)));
    }
    return g;
  }

  /** how much the land here is the stream's or the ridge's, and has its own lie in the light, 0..1 */
  own(x: number, z: number) {
    if (!this.near(x, z)) return 0;
    const t = clamp(((x - GAP.x0) * (GAP.x1 - GAP.x0) + (z - GAP.z0) * (GAP.z1 - GAP.z0)) / ((GAP.x1 - GAP.x0) ** 2 + (GAP.z1 - GAP.z0) ** 2), 0, 1);
    const gap = Math.hypot(x - lerp(GAP.x0, GAP.x1, t), z - lerp(GAP.z0, GAP.z1, t));
    const b = this.beside(x, z, FAR);
    return Math.max(1 - smoothstep(GAP.out - 3, GAP.out + 1, gap), b ? 1 - smoothstep(FAR - 5, FAR, b.d) : 0);
  }

  /** how far it is from the water's edge (less than 0: in it); 99: far off */
  offEdge(x: number, z: number) { const b = this.beside(x, z, FAR); return b ? b.d - b.half : 99; }

  /** The height of the water's face here, also a little past its edge, where it lies under the ground (or the road); null: none.
   *  lift: how far the tar lies over the road's line. */
  face(x: number, z: number, lift: number): number | null {
    const b = this.beside(x, z, 9);
    if (!b || b.d > b.half + 2.2) return null;
    const nr = this.nr;
    if (!this.road.nearest(x, z, 8, nr)) return b.y;
    // on the road it is a sheet that goes with the tar
    const sheet = nr.y + lift + SHEET * (1 - (b.d / b.half) ** 2);
    return lerp(sheet, b.y, smoothstep(ROAD_HALF - 0.1, ROAD_HALF + 2.4, nr.d));
  }

  /** half its width, so far along it */
  halfAt(s: number) { this.line.at(s, _p); this.line.nearest(_p[0], _p[2], 2, this.nl); return this.half[Math.min(this.nl.i, this.half.length - 1)]; }
}
const _p = [0, 0, 0, 0, 0];
