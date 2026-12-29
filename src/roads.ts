import type { Surface } from './layout';
import { lerp, smoothstep } from './noise';
import { Polyline, makeNearest, type Nearest } from './polyline';
import type { TrailGround } from './trail';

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
/** where two roads are one tar, the height goes over from one's to the other's within so much nearer to it (m) */
const JOIN = 3;

/** A level place made beside a road: a rectangle, w across and d deep, facing `ry`. */
export interface Yard { x: number; y: number; z: number; ry: number; w: number; d: number }

/** A road that leaves another somewhere along it. */
export interface Branch {
  /** where it goes */
  name: string;
  /** its line, beginning where it leaves; its s are already the net's */
  road: Polyline;
  /** where it leaves the older road (s, on that one) */
  from: number;
  /** it doesn't end anywhere: its last point is this place on an older road */
  to?: number;
  /** as in Layout, but by the metres along this road */
  dirt: (m: number) => number;
  surface: (m: number) => Surface;
  /** how wide its bed is on this side of the middle (Nearest.side), where it is wider than others are (cutting.ts) */
  bench?: (m: number, side: number) => number;
  /** where it is carried over a bridge (from, to: metres along it), and the ground is let alone */
  span?: [number, number];
  /** the level places at its end */
  yards?: Yard[];
  /** nobody has built it up: rocks lie along its edge where others have painted blocks and walls (road.ts) */
  rough?: boolean;
  /** what lies on it, but for gravel (trail.ts) */
  lies?: TrailGround;
}

export class Roads {
  readonly branches: Branch[] = [];
  private nr = makeNearest();

  constructor(readonly main: Polyline) {}

  /** A new road through these points, a metre or two apart; the first is where it leaves, at `from`, a road there is already.
   *  (Their heights hold away from the older roads: beside one it is level with that, or there would be a step between them.) */
  add(name: string, from: number, x: ArrayLike<number>, z: ArrayLike<number>, y: ArrayLike<number>, dirt: Branch['dirt'], surface: Branch['surface'], bench?: Branch['bench'], more: Pick<Branch, 'span' | 'yards' | 'rough' | 'to'> = {}) {
    const nr = makeNearest();
    y = Array.from(y, (h, i) => (this.nearest(x[i], z[i], FREE, nr) ? lerp(nr.y, h, smoothstep(LEVEL, FREE, nr.d)) : h));
    const branch: Branch = { name, from, dirt, surface, bench, ...more, road: new Polyline(x, z, y, 24, ROOM * (this.branches.length + 1)) };
    this.branches.push(branch);
    this.join();
    return branch;
  }

  /** every place where one road becomes another: a branch's first point and the place it leaves the older road at are the same, and
   *  so are its last one and the place it comes out at, if it does */
  private nodes: number[] = [];
  /** from the one to the other of those: how far it is by road (m), and which to go to first */
  private long: number[][] = [];
  private next: number[][] = [];
  private join() {
    const same: [number, number][] = [];
    for (const { road, from, to } of this.branches) { same.push([road.start, from]); if (to !== undefined) same.push([road.length, to]); }
    const N = (this.nodes = same.flat()), n = N.length;
    this.long = N.map((a, i) => N.map((b, j) => (i === j || (i ^ 1) === j ? 0 : this.on(a) === this.on(b) ? Math.abs(a - b) : Infinity)));
    this.next = N.map(() => N.map((_, j) => j));
    for (let k = 0; k < n; k++) for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
      const d = this.long[i][k] + this.long[k][j];
      if (d < this.long[i][j] - 1e-6) { this.long[i][j] = d; this.next[i][j] = this.next[i][k]; }
    }
  }

  /** every road's line, the main one first */
  get lines() { return [this.main, ...this.branches.map((b) => b.road)]; }

  /** the branch a place is on; null: it is on the main line */
  on(s: number): Branch | null { return s < ROOM ? null : this.branches[Math.floor(s / ROOM) - 1] ?? null; }
  line(s: number) { return this.on(s)?.road ?? this.main; }
  /** is there a bridge under the road here? (`by`: or so many metres off one) */
  bridged(s: number, by = 0) {
    const b = this.on(s), m = s - (b?.road.start ?? 0);
    return !!b?.span && m > b.span[0] - by && m < b.span[1] + by;
  }

  /** Point at s: [x, y, z, tx, tz] */
  at(s: number, out?: number[]) { return this.line(s).at(s, out); }
  /** the place so many metres further along the same road, and along the one that goes on from its end; or its end */
  along(s: number, by: number) {
    const road = this.line(s), { start, length } = road, to = s + by, over = to > length ? to - length : to < start ? start - to : 0;
    if (!over) return to;
    const end = to > length ? length : start, k = this.nodes.findIndex((e, i) => e === end && this.on(e) === this.on(s) && this.tip(this.nodes[i ^ 1]));
    if (k < 0) return end;
    const go = this.nodes[k ^ 1], next = this.line(go);
    return go === next.start ? Math.min(next.length, go + over) : Math.max(next.start, go - over);
  }
  /** does another road go on from here, the last point of this one? */
  goesOn(s: number) { return this.tip(s) && this.nodes.some((e, i) => e === s && this.tip(this.nodes[i ^ 1])); }
  /** is this the first or the last point of its road? */
  private tip(s: number) { const { start, length } = this.line(s); return s === start || s === length; }
  /** do these two begin or end in each other's first or last point, so that they are one road with another name? */
  butt(a: Polyline, b: Polyline) {
    return this.nodes.some((e, i) => { const o = this.nodes[i ^ 1]; return this.line(e) === a && this.line(o) === b && this.tip(e) && this.tip(o); });
  }

  /** The nearest point on any road within r, as Polyline.nearest. (Between two roads its height is something of both.) */
  nearest(x: number, z: number, r: number, out: Nearest) {
    const nr = this.nr;
    this.main.nearest(x, z, r, out);
    for (const { road } of this.branches) {
      if (!road.nearest(x, z, Math.min(r, out.d + JOIN), nr)) continue;
      const y = out.d < Infinity ? lerp(out.y, nr.y, smoothstep(-JOIN, JOIN, out.d - nr.d)) : nr.y;
      // (a hair nearer isn't enough: where a branch leaves, the two lie on each other, and there it is the older road)
      if (nr.d < out.d - 0.01) Object.assign(out, nr);
      out.y = y;
    }
    return out.d < Infinity;
  }

  /** How far a place that is near this road (one of `lines`) is from the middle of the next one: less than 0 on one side of
   *  that, more on the other, and 99 if there is none within r. (Behind the place where a branch leaves the two are the
   *  same, and part from each other in this alone.) */
  other(of: Polyline, x: number, z: number, r: number) {
    let best = 99;
    const nr = this.nr;
    for (const road of this.lines) {
      if (road === of || !road.nearest(x, z, r, nr) || this.butt(of, road)) continue;
      let d = nr.d * nr.side;
      if (road !== this.main && nr.i === 0) {
        const back = (road.x[0] - x) * nr.tx + (road.z[0] - z) * nr.tz;
        if (back > 0) { of.nearest(x, z, r, nr); d = nr.d * nr.side; d += Math.sign(d) * back * 0.3; }
      }
      if (Math.abs(d) < Math.abs(best)) best = d;
    }
    return best;
  }

  /** The shortest way by road between two places, in stretches: `leg` is told of each, its road and from where to where on it. */
  way(a: number, b: number, leg: (road: Polyline, from: number, till: number) => void) {
    const { nodes: N, long } = this, ra = this.on(a), rb = this.on(b), stretch = (p: number, q: number) => leg(this.line(p), Math.min(p, q), Math.max(p, q));
    let best = ra === rb ? Math.abs(a - b) : Infinity, i = -1, j = -1;
    for (let p = 0; p < N.length; p++) if (this.on(N[p]) === ra) for (let q = 0; q < N.length; q++) if (this.on(N[q]) === rb) {
      const d = Math.abs(a - N[p]) + long[p][q] + Math.abs(b - N[q]);
      if (d < best - 1e-6) { best = d; i = p; j = q; }
    }
    if (i < 0) return stretch(a, b);
    stretch(a, N[i]);
    for (let k = i; k !== j; ) { const n = this.next[k][j]; if ((k ^ 1) !== n) stretch(N[k], N[n]); k = n; }
    stretch(N[j], b);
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
  /** how far on you are between where the main line begins and where it ends, as a place on it: a road that comes out on it again
   *  goes evenly from where you left it to there */
  abreast(s: number) {
    const b = this.on(s), at = this.trunk(s);
    return b?.to === undefined ? at : lerp(at, this.trunk(b.to), (s - b.road.start) / (b.road.length - b.road.start));
  }
}
