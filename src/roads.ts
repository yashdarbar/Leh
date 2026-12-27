import type { Surface } from './layout';
import { lerp, smoothstep } from './noise';
import { Polyline, makeNearest, type Nearest } from './polyline';

// All the roads there are, as one net. One number, s, says where on it a place is, and which road that is:
//
//   the main line     its own metres: the road to Pangong from 0 up, the one to Khardung La below 0 (Layout.line)
//   every branch      a stretch of numbers to itself, far above those: the first begins at 10,000, the next at 20,000 …
//
// So two of these numbers may only be compared, or taken from one another, if they are known to be on the same road.
// How far it is from any place to any other, and which way: `apart` and `way`.

/** the numbers each branch has to itself */
export const ROOM = 10000;
/** beside an older road a branch lies as high as that does: so near to it (m), and by here it has its own height */
const LEVEL = 9, FREE = 34;

/** A road that leaves another somewhere along it. */
export interface Branch {
  /** where it goes */
  name: string;
  /** its line, beginning where it leaves; its s are already the net's */
  road: Polyline;
  /** where it leaves the older road (s, on that one) */
  from: number;
  /** as in Layout, but by the metres along this road */
  dirt: (m: number) => number;
  surface: (m: number) => Surface;
}

export class Roads {
  readonly branches: Branch[] = [];
  private nr = makeNearest();

  constructor(readonly main: Polyline) {}

  /** A new road through these points, a metre or two apart; the first is where it leaves, at `from`, a road there is already.
   *  (Their heights hold away from the older roads: beside one it is level with that, or there would be a step between them.) */
  add(name: string, from: number, x: ArrayLike<number>, z: ArrayLike<number>, y: ArrayLike<number>, dirt: Branch['dirt'], surface: Branch['surface']) {
    const nr = makeNearest();
    y = Array.from(y, (h, i) => (this.nearest(x[i], z[i], FREE, nr) ? lerp(nr.y, h, smoothstep(LEVEL, FREE, nr.d)) : h));
    const branch: Branch = { name, from, dirt, surface, road: new Polyline(x, z, y, 24, ROOM * (this.branches.length + 1)) };
    this.branches.push(branch);
    return branch;
  }

  /** every road's line, the main one first */
  get lines() { return [this.main, ...this.branches.map((b) => b.road)]; }

  /** the branch a place is on; null: it is on the main line */
  on(s: number): Branch | null { return s < ROOM ? null : this.branches[Math.floor(s / ROOM) - 1] ?? null; }
  line(s: number) { return this.on(s)?.road ?? this.main; }

  /** Point at s: [x, y, z, tx, tz] */
  at(s: number, out?: number[]) { return this.line(s).at(s, out); }
  /** the place so many metres further along the same road, or its end */
  along(s: number, by: number) { const { start, length } = this.line(s); return Math.max(start, Math.min(length, s + by)); }

  /** The nearest point on any road within r, as Polyline.nearest */
  nearest(x: number, z: number, r: number, out: Nearest) {
    this.main.nearest(x, z, r, out);
    for (const { road } of this.branches) {
      // (a hair nearer isn't enough: where a branch leaves, the two lie on each other, and there it is the older road)
      if (road.nearest(x, z, Math.min(r, out.d + 1), this.nr) && this.nr.d < out.d - 0.01) Object.assign(out, this.nr);
    }
    return out.d < Infinity;
  }

  /** The way by road between two places, in stretches: `leg` is told of each, its road and from where to where on it. */
  way(a: number, b: number, leg: (road: Polyline, from: number, till: number) => void) {
    // (a branch leaves an older road, whose numbers are lower: so off the road with the higher ones, until both are on one)
    while (this.on(a) !== this.on(b)) {
      if (a < b) [a, b] = [b, a];
      const { road, from } = this.on(a)!;
      leg(road, road.start, a);
      a = from;
    }
    leg(this.line(a), Math.min(a, b), Math.max(a, b));
  }
  /** how far it is by road from one place to another (m) */
  apart(a: number, b: number) {
    let d = 0;
    this.way(a, b, (_, from, till) => { d += till - from; });
    return d;
  }
  /** and from Leh */
  fromLeh(s: number) { return this.apart(0, s); }
  /** do you come by p on the way from a to b? (not if you set out from it) */
  passes(a: number, b: number, p: number) {
    let by = false;
    if (a !== p) this.way(a, b, (road, from, till) => { by ||= road === this.line(p) && p >= from && p <= till; });
    return by;
  }
  /** where you left the main line to get here (on it: here) */
  trunk(s: number) {
    for (let b = this.on(s); b; b = this.on(s)) s = b.from;
    return s;
  }
}
