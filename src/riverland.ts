import type { Layout } from './layout';
import { makeNearest, type Polyline } from './polyline';
import { Simplex2, clamp, lerp, smoothstep } from './noise';
import { erode, settle, type Relief } from './erode';

// The land along the road from Upshi to the lake. The main map knows nothing of it: there the Indus comes straight up from the
// south, and between it and the lake stand mountains. So here a valley is opened through them, on the finished land: narrow
// where the river has cut its gorge, wide on the high plains round Nyoma and Chushul, and only a gap at the pass, Tsaga La. The
// mountains either side stay the ones that stood there: only what reaches into the valley is taken away, and then water cuts
// new gullies into the sides that this leaves (erode.ts). Last the river gets its bed, and the road is cut in (cutting.ts).
//
// Nothing changes on the main road, on the trail above Spangmik, in Upshi, or in the lake.

type Ground = (x: number, z: number) => number;
/** a piece of the valley's floor: its middle, its height, how far it reaches (m); how steep the mountains beside it are, and how
 *  long their foot is, over which the ground rises to that (m) */
interface Floor { x: number; z: number; y: number; r: number; steep: number; foot: number }

/** how far from its floor the valley can change the land, at most (m) */
const FAR = 520;
/** the bed of the river, under its line (m) */
const BED = 2.4;

export class Riverland {
  /** what may change on the map (m); its south side lies outside it */
  readonly box: { x0: number; z0: number; x1: number; z1: number };
  private floors: Floor[] = [];
  private noise = new Simplex2(1977);
  private nr = makeNearest();
  /** the bend, where the river leaves its old line, and where its own bed begins, a little before that */
  private bend: number;
  private from: number;
  /** where that part of the river is (m) */
  private stream = { x0: Infinity, z0: Infinity, x1: -Infinity, z1: -Infinity };

  constructor(private L: Layout) {
    const { plains: P, indus } = L, R = P.branch.road, a = [0, 0, 0, 0, 0], b = makeNearest();
    this.bend = P.bend; this.from = P.bend - 44;
    // how wide the valley is, how steep its sides, how long their foot, by how far along the road it is: beside the road, and
    // beside the river
    const wide: [m: number, road: number, river: number, steep: number, foot: number][] = [[0, 12, 14, 0.8, 16], [480, 10, 14, 0.95, 12], [900, 11, 15, 1, 12], [P.chumathang - 90, 12, 16, 0.95, 14], [P.chumathang, 24, 22, 0.8, 26], [P.chumathang + 110, 12, 16, 0.95, 14],
      [1640, 16, 22, 0.8, 24], [1860, 42, 62, 0.55, 70], [2100, 72, 96, 0.5, 90], [P.nyoma + 60, 84, 112, 0.5, 90], [P.leaves, 62, 110, 0.55, 70], [P.leaves + 130, 24, 60, 0.7, 36], [P.tsagaLa - 60, 15, 0, 0.72, 26], [P.tsagaLa + 40, 16, 0, 0.72, 28],
      [P.tsagaLa + 200, 40, 0, 0.55, 50], [P.chushul - 40, 92, 0, 0.48, 80], [P.chushul + 60, 78, 0, 0.5, 70], [P.shore - 20, 26, 0, 0.6, 34], [P.shore + 160, 13, 0, 0.62, 30], [R.length - R.start, 12, 0, 0.6, 30]];
    const at = (m: number, c: 1 | 2 | 3 | 4) => { let k = 0; while (k < wide.length - 2 && m > wide[k + 1][0]) k++; return lerp(wide[k][c], wide[k + 1][c], smoothstep(wide[k][0], wide[k + 1][0], m)); };
    for (let m = 0; m <= R.length - R.start; m += 12) {
      R.at(R.start + m, a);
      const steep = at(m, 3), foot = at(m, 4);
      this.floors.push({ x: a[0], z: a[2], y: a[1], r: at(m, 1), steep, foot });
      if (m > P.leaves || !indus.nearest(a[0], a[2], 170, b)) continue;
      // (and the ground between the road and the river)
      const px = a[0], py = a[1], pz = a[2], d = b.d, low = b.y + 1.6;
      indus.at(b.s, a);
      for (const f of [1 / 3, 2 / 3]) this.floors.push({ x: lerp(px, a[0], f), z: lerp(pz, a[2], f), y: lerp(py, low, f), r: Math.max(10, d / 5), steep, foot });
    }
    for (let s = P.bend - 30; s <= indus.length; s += 12) {
      indus.at(s, a);
      const m = R.nearest(a[0], a[2], 190, b) && b.s < R.start + P.leaves ? b.s - R.start : P.leaves;
      this.floors.push({ x: a[0], z: a[2], y: a[1] + 1.6, r: at(m, 2), steep: at(m, 3), foot: at(m, 4) });
    }
    const w = this.stream;
    for (let s = this.from; s <= indus.length; s += 2) { indus.at(s, a); w.x0 = Math.min(w.x0, a[0]); w.x1 = Math.max(w.x1, a[0]); w.z0 = Math.min(w.z0, a[2]); w.z1 = Math.max(w.z1, a[2]); }
    let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
    for (const f of this.floors) { x0 = Math.min(x0, f.x); x1 = Math.max(x1, f.x); z0 = Math.min(z0, f.z); z1 = Math.max(z1, f.z); }
    this.box = { x0: x0 - FAR - 60, z0: z0 - FAR - 60, x1: x1 + FAR + 60, z1: z1 + FAR + 200 };
  }

  near(x: number, z: number) { const b = this.box; return x > b.x0 && x < b.x1 && z > b.z0 && z < b.z1; }
  /** how far from the middle of the river's new line (m; 999: far) */
  wet(x: number, z: number, r = 60) {
    const w = this.stream;
    return x > w.x0 - r && x < w.x1 + r && z > w.z0 - r && z < w.z1 + r && this.L.indus.nearest(x, z, r, this.nr) && this.nr.s > this.from ? this.nr.d : 999;
  }

  /** is a place in the river's new bed, or on ground that was cut away or filled up for the valley? Nothing that was dealt out for
   *  the old land belongs there. */
  gone(x: number, z: number) { return this.near(x, z) && (this.wet(x, z) < 11 || this.moved(x, z)); }
  /** did the valley move the ground here by more than a stone would hide (terrain.ts says) */
  moved: (x: number, z: number) => boolean = () => false;
  /** ... for every point of the map's grid in the box, row by row: that is all there is to know of it (landfile.ts) */
  movedAt = new Uint8Array(0);

  /** how much of it may change here: nothing on the roads that were there before, nor in the lake, nor on the river's banks before the bend */
  private spare(x: number, z: number) {
    const { L, nr } = this, ld = L.lake.nearest(x, z, 260, nr) ? nr.d - L.lakeHalfWidth : 999;
    let k = smoothstep(2, 26, ld);
    const off = (R: Polyline, near: number, far: number) => { if (k > 0 && R.nearest(x, z, far, nr)) k *= smoothstep(near, far, nr.d); };
    off(L.road, 24, 80); off(L.trail.branch.road, 24, 80); off(L.upshi.branch.road, 34, 110);
    if (k > 0 && L.river.nearest(x, z, 60, nr)) k *= lerp(smoothstep(20, 60, nr.d), 1, smoothstep(this.from + 4, this.bend, nr.s));
    return k;
  }

  /** how far up the mountains' foot the last place asked for was (0: on the floor .. 1) */
  private rise = 0;
  /** the floors that can matter for a few places side by side, six numbers for each: x, its square distance across them, y, r, steep, foot */
  private row = new Float64Array(0);
  private rows = 0;
  /** ... for those from x0 to x1, at z, out of these */
  private line(floors: Floor[], x0: number, x1: number, z: number) {
    if (this.row.length < floors.length * 6) this.row = new Float64Array(floors.length * 6);
    let n = 0;
    for (const f of floors) {
      if (f.x < x0 - FAR || f.x > x1 + FAR) continue;
      this.row.set([f.x, (z - f.z) * (z - f.z), f.y, f.r, f.steep, f.foot], n);
      n += 6;
    }
    this.rows = n;
  }

  /** The land here with the valley opened through it (`line` first). */
  private open(x: number, z: number, old: number) {
    let w = 0, y = 0, steep = 0, foot = 0, sum = 0, near = FAR * FAR, most = -1e9;
    const { row, rows } = this;
    for (let m = 0; m < rows; m += 6) {
      const dx = x - row[m], q = dx * dx + row[m + 1];
      if (q > FAR * FAR) continue;
      const u = 1 - q / (FAR * FAR), v = u / (q + 90), k = v * v, inside = (row[m + 3] - Math.sqrt(q)) / 9;
      w += k; y += k * row[m + 2]; steep += k * row[m + 4]; foot += k * row[m + 5];
      // (those so much further out than another count for nothing here)
      if (inside > most - 22) sum += Math.exp(inside);
      if (inside > most) most = inside;
      near = Math.min(near, q);
    }
    this.rise = 1;
    if (!w) return old;
    y /= w; steep /= w; foot /= w;
    const n = this.noise, d = Math.sqrt(near);
    // how far outside the floor it is, without creases; and spurs that reach down into the valley, and bays between them
    let e = -9 * Math.log(sum + 1e-30) + 4;
    e += (n.ridged(x / 170 + 7, z / 170, 3) - 0.45) * -46 * smoothstep(4, 60, e);
    const out = Math.max(0, e), floor = y + (n.fbm(x / 80, z / 80, 3) * 2.2 + 0.012 * d) * smoothstep(14, 60, d);
    // (and steeper the higher they get)
    const top = floor + steep * (out < foot ? (out * out) / (2 * foot) : out - foot / 2) + 0.0035 * Math.max(0, out - 50) ** 2, low = floor - 0.4 * out;
    this.rise = smoothstep(0, foot * 1.4, out);
    // (rounded where it meets the mountain)
    const round = 1 + 16 * smoothstep(0, 50, out), t = clamp(0.5 + (0.5 * (top - old)) / round, 0, 1);
    return lerp(old, Math.max(low, lerp(top, old, t) - round * t * (1 - t)), this.spare(x, z) * (1 - smoothstep(FAR - 110, FAR - 10, d)));
  }

  /** Open the valley in a piece of the land, whose corner is at x0, z0, and let water at its sides. `edge`: where this piece joins
   *  another, that one's height, and how much it counts here (1: just that). */
  carve(g: Relief, x0: number, z0: number, high: Ground, steep: Ground, edge?: (x: number, z: number) => [height: number, counts: number]) {
    const { nx, nz, cell, h } = g, N = nx * nz, was = h.slice();
    for (let j = 0; j < nz; j++) {
      const z = z0 + j * cell, row = this.floors.filter((f) => Math.abs(f.z - z) < FAR);
      for (let i = 0; i < nx; i++) {
        const k = j * nx + i, x = x0 + i * cell, [other, w] = edge ? edge(x, z) : [0, 0];
        if (i % 24 === 0) this.line(row, x, x + 24 * cell, z);
        h[k] = this.open(x, z, h[k]);
        const moved = Math.abs(h[k] - was[k]);
        h[k] = w === 1 ? other : lerp(h[k], other, w * smoothstep(0, 12, moved));
        g.uk[k] = high(x, z) * (0.08 + 0.92 * this.rise); g.talus[k] = steep(x, z) * (0.1 + 0.9 * this.rise);
        if (w === 1 || moved < 0.3) g.fixed[k] = 1;
      }
    }
    // (the floor, and what is hardly above it, is given: the water runs down to it)
    const opened = h.slice();
    for (let j = 0; j < nz; j++) {
      const z = z0 + j * cell, row = this.floors.filter((f) => Math.abs(f.z - z) < 150);
      for (let i = 0; i < nx; i++) {
        const k = j * nx + i, x = x0 + i * cell;
        if (!g.fixed[k] && row.some((f) => (f.x - x) ** 2 + (f.z - z) ** 2 < (f.r + 4) ** 2)) g.fixed[k] = 1;
      }
    }
    erode(g, 5, 0.3);
    settle(g, 2);
    for (let k = 0; k < N; k++) if (!g.fixed[k]) h[k] = lerp(opened[k], h[k], smoothstep(1, 16, Math.abs(opened[k] - was[k])));
  }

  /** The river's bed in it, as wide and deep as further down (terrain.ts); and where it came from before, the end of a dry valley. */
  bed(x: number, z: number, h: number) {
    const { L, nr } = this;
    if (!this.near(x, z)) return h;
    const wet = L.indus.nearest(x, z, 90, nr) ? nr.d : 999, s = nr.s, y = nr.y;
    if (L.river.nearest(x, z, 34, nr) && nr.s > this.bend) {
      const dry = nr.y + 0.9 + 1.2 * smoothstep(8, 30, nr.d) + n3(this.noise, x, z), k = smoothstep(14, 34, wet) * (1 - smoothstep(24, 34, nr.d));
      h = lerp(h, Math.max(h, dry), k);
    }
    if (wet > 90 || s < this.from) return h;
    const bed = y - BED;
    h = lerp(bed, h, smoothstep(5, 30, wet));
    const bank = bed + 3 + Math.max(0, wet - 10) * 0.85, k = 12, t = clamp(0.5 + (0.5 * (bank - h)) / k, 0, 1);
    return lerp(bank, h, t) - k * t * (1 - t);
  }
}
const n3 = (n: Simplex2, x: number, z: number) => 0.35 * n.noise(x / 9, z / 9);
