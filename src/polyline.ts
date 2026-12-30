// A dense 2D polyline (x/z in metres, with a height per point) plus a grid
// index for fast nearest-point queries. Used for the road, the river and the
// lake centreline.

export interface Nearest {
  d: number; // horizontal distance to the line
  s: number; // arc length at the closest point
  y: number; // interpolated height at the closest point
  i: number; // segment index
  side: number; // +1 / -1: which side of the line the query point is on
  tx: number; // unit tangent at the closest point
  tz: number;
}

export function makeNearest(): Nearest {
  return { d: Infinity, s: 0, y: 0, i: 0, side: 1, tx: 1, tz: 0 };
}

export class Polyline {
  readonly n: number;
  readonly x: Float32Array;
  readonly z: Float32Array;
  readonly y: Float32Array;
  readonly s: Float32Array;
  /** how far along its last point is (and its first, unless the line begins at 0) */
  readonly length: number;
  readonly start: number;

  /** unit tangent at each vertex (across its two neighbours) */
  private vx: Float32Array;
  private vz: Float32Array;
  private cell: number;
  private gx0 = 0;
  private gz0 = 0;
  private gnx = 0;
  private gnz = 0;
  private cellStart!: Int32Array;
  private cellItems!: Int32Array;
  /** how many cells every cell is from the nearest one with a point in it (rings of the grid, 0: it has one itself) */
  private apart!: Uint16Array;

  constructor(xs: ArrayLike<number>, zs: ArrayLike<number>, ys: ArrayLike<number>, cell = 32, start = 0) {
    this.n = xs.length;
    this.x = Float32Array.from(xs);
    this.z = Float32Array.from(zs);
    this.y = Float32Array.from(ys);
    this.s = new Float32Array(this.n);
    this.s[0] = start;
    for (let i = 1; i < this.n; i++) {
      this.s[i] = this.s[i - 1] + Math.hypot(this.x[i] - this.x[i - 1], this.z[i] - this.z[i - 1]);
    }
    this.start = this.s[0];
    this.length = this.s[this.n - 1];
    this.vx = new Float32Array(this.n);
    this.vz = new Float32Array(this.n);
    for (let i = 0; i < this.n; i++) {
      const a = Math.max(0, i - 1), b = Math.min(this.n - 1, i + 1);
      const ex = this.x[b] - this.x[a], ez = this.z[b] - this.z[a], l = Math.hypot(ex, ez) || 1;
      this.vx[i] = ex / l; this.vz[i] = ez / l;
    }
    this.cell = cell;
    this.buildGrid();
  }

  private buildGrid() {
    let minX = Infinity, minZ = Infinity, maxX = -Infinity, maxZ = -Infinity;
    for (let i = 0; i < this.n; i++) {
      minX = Math.min(minX, this.x[i]); maxX = Math.max(maxX, this.x[i]);
      minZ = Math.min(minZ, this.z[i]); maxZ = Math.max(maxZ, this.z[i]);
    }
    const c = this.cell;
    this.gx0 = minX - c;
    this.gz0 = minZ - c;
    this.gnx = Math.ceil((maxX - minX) / c) + 3;
    this.gnz = Math.ceil((maxZ - minZ) / c) + 3;
    const counts = new Int32Array(this.gnx * this.gnz + 1);
    const cellOf = new Int32Array(this.n);
    for (let i = 0; i < this.n; i++) {
      const cx = Math.floor((this.x[i] - this.gx0) / c);
      const cz = Math.floor((this.z[i] - this.gz0) / c);
      cellOf[i] = cz * this.gnx + cx;
      counts[cellOf[i] + 1]++;
    }
    for (let k = 1; k < counts.length; k++) counts[k] += counts[k - 1];
    this.cellStart = counts;
    this.cellItems = new Int32Array(this.n);
    const fill = counts.slice();
    for (let i = 0; i < this.n; i++) this.cellItems[fill[cellOf[i]]++] = i;
    // (once down the grid and once back up: that is enough for a distance in rings)
    const W = this.gnx, H = this.gnz, far = (this.apart = new Uint16Array(W * H).fill(65535));
    for (let k = 0; k < W * H; k++) if (counts[k + 1] > counts[k]) far[k] = 0;
    for (const way of [1, -1]) {
      for (let q = 0; q < W * H; q++) {
        const k = way > 0 ? q : W * H - 1 - q, i = k % W, j = (k / W) | 0, b = j - way;
        let v = far[k];
        if (i - way >= 0 && i - way < W) v = Math.min(v, far[k - way] + 1);
        if (b >= 0 && b < H) for (let a = Math.max(0, i - 1); a <= Math.min(W - 1, i + 1); a++) v = Math.min(v, far[b * W + a] + 1);
        far[k] = v;
      }
    }
  }

  /**
   * Nearest point on the line within maxR. Returns false (out.d = Infinity) if none.
   * `accept` can rule vertices out (given the vertex index and squared distance).
   */
  nearest(px: number, pz: number, maxR: number, out: Nearest, accept?: (i: number, d2: number) => boolean): boolean {
    const c = this.cell, W = this.gnx, H = this.gnz;
    const cx = Math.floor((px - this.gx0) / c);
    const cz = Math.floor((pz - this.gz0) / c);
    const maxRing = Math.ceil(maxR / c);
    let best = -1;
    let bestD2 = maxR * maxR;
    // the first ring that has a point in it: the grid is mostly empty, and most of what asks is far from the line
    const ix0 = cx < 0 ? 0 : cx >= W ? W - 1 : cx, iz0 = cz < 0 ? 0 : cz >= H ? H - 1 : cz;
    const first = Math.max(Math.abs(cx - ix0), Math.abs(cz - iz0), this.apart[iz0 * W + ix0]);
    if (first > maxRing) { out.d = Infinity; return false; }
    // how near the edge of its own cell the place is: a ring is at least that and its number of cells less one away
    const u = px - this.gx0 - cx * c, v = pz - this.gz0 - cz * c, rim = Math.min(u, c - u, v, c - v) - 1e-3;
    for (let r = first; r <= maxRing; r++) {
      // once the ring is farther than the best hit, nothing closer remains
      const least = (r - 1) * c + rim;
      if (least > 0 && least * least > bestD2) break;
      const z0 = cz - r < 0 ? 0 : cz - r, z1 = cz + r >= H ? H - 1 : cz + r;
      for (let iz = z0; iz <= z1; iz++) {
        const edge = iz === cz - r || iz === cz + r, step = edge || r === 0 ? 1 : 2 * r;
        let ix = cx - r;
        if (edge && ix < 0) ix = 0;
        const end = Math.min(W - 1, cx + r);
        for (; ix <= end; ix += step) {
          if (ix < 0) continue;
          const k = iz * W + ix;
          for (let m = this.cellStart[k], to = this.cellStart[k + 1]; m < to; m++) {
            const i = this.cellItems[m];
            const dx = this.x[i] - px;
            const dz = this.z[i] - pz;
            const d2 = dx * dx + dz * dz;
            if (d2 < bestD2 && (!accept || accept(i, d2))) { bestD2 = d2; best = i; }
          }
        }
      }
    }
    if (best < 0) { out.d = Infinity; return false; }
    // refine against the two segments touching the nearest vertex
    out.d = Infinity;
    for (let i = Math.max(0, best - 1); i <= Math.min(this.n - 2, best); i++) this.projectSegment(i, px, pz, out);
    if (this.n === 1) { out.d = Math.sqrt(bestD2); out.s = this.start; out.y = this.y[0]; out.i = 0; }
    else this.smoothAlong(px, pz, out);
    return true;
  }

  /**
   * On the inside of a bend the closest point jumps from segment to segment, and on a slope the height jumps with
   * it. Find instead which cross-line the point is on, where the cross-lines turn evenly from vertex to vertex (as
   * the rows of the road mesh do): then s and y change without a step. Left alone past the centre of the bend.
   */
  private smoothAlong(px: number, pz: number, out: Nearest) {
    const f = (i: number) => (px - this.x[i]) * this.vx[i] + (pz - this.z[i]) * this.vz[i];
    let i = out.i;
    for (let k = 0; k < 5; k++) {
      const a = f(i), b = f(i + 1);
      if (a >= 0 && b <= 0) {
        const t = a - b > 1e-6 ? a / (a - b) : 0;
        out.s = this.s[i] + (this.s[i + 1] - this.s[i]) * t;
        out.y = this.y[i] + (this.y[i + 1] - this.y[i]) * t;
        return;
      }
      i += a < 0 ? -1 : 1;
      if (i < 0 || i > this.n - 2) return;
    }
  }

  private projectSegment(i: number, px: number, pz: number, out: Nearest) {
    const ax = this.x[i], az = this.z[i];
    const bx = this.x[i + 1], bz = this.z[i + 1];
    const ex = bx - ax, ez = bz - az;
    const len2 = ex * ex + ez * ez || 1e-9;
    let t = ((px - ax) * ex + (pz - az) * ez) / len2;
    t = t < 0 ? 0 : t > 1 ? 1 : t;
    const qx = ax + ex * t, qz = az + ez * t;
    const d = Math.hypot(px - qx, pz - qz);
    if (d < out.d) {
      const len = Math.sqrt(len2);
      out.d = d;
      out.i = i;
      out.s = this.s[i] + len * t;
      out.y = this.y[i] + (this.y[i + 1] - this.y[i]) * t;
      out.tx = ex / len;
      out.tz = ez / len;
      out.side = ex * (pz - az) - ez * (px - ax) >= 0 ? 1 : -1;
    }
  }

  /** Point at arc length s: [x, y, z, tx, tz]. */
  at(s: number, out: number[] = [0, 0, 0, 0, 0]): number[] {
    s = Math.max(this.start, Math.min(this.length, s));
    let lo = 0, hi = this.n - 1;
    while (hi - lo > 1) {
      const mid = (lo + hi) >> 1;
      if (this.s[mid] <= s) lo = mid; else hi = mid;
    }
    const seg = this.s[hi] - this.s[lo] || 1e-9;
    const t = (s - this.s[lo]) / seg;
    out[0] = this.x[lo] + (this.x[hi] - this.x[lo]) * t;
    out[1] = this.y[lo] + (this.y[hi] - this.y[lo]) * t;
    out[2] = this.z[lo] + (this.z[hi] - this.z[lo]) * t;
    const ex = this.x[hi] - this.x[lo], ez = this.z[hi] - this.z[lo];
    const l = Math.hypot(ex, ez) || 1;
    out[3] = ex / l;
    out[4] = ez / l;
    return out;
  }
}

/** Resample a sparse polyline into an evenly spaced, smooth one (centripetal Catmull-Rom). */
export function resampleSmooth(
  px: number[], pz: number[], py: number[], spacing: number,
): { x: number[]; z: number[]; y: number[] } {
  const n = px.length;
  const xs: number[] = [], zs: number[] = [], ys: number[] = [];
  const get = (i: number) => {
    const k = Math.max(0, Math.min(n - 1, i));
    return [px[k], pz[k], py[k]];
  };
  // dense sampling first, then even-spacing pass
  const dx: number[] = [], dz: number[] = [], dy: number[] = [];
  for (let i = 0; i < n - 1; i++) {
    const p0 = get(i - 1), p1 = get(i), p2 = get(i + 1), p3 = get(i + 2);
    const segLen = Math.hypot(p2[0] - p1[0], p2[1] - p1[1]);
    const steps = Math.max(2, Math.ceil(segLen / (spacing * 0.25)));
    const kt = (a: number[], b: number[]) => Math.sqrt(Math.max(1e-4, Math.hypot(b[0] - a[0], b[1] - a[1])));
    const t0 = 0, t1 = t0 + kt(p0, p1), t2 = t1 + kt(p1, p2), t3 = t2 + kt(p2, p3);
    for (let k = 0; k < steps; k++) {
      const t = t1 + ((t2 - t1) * k) / steps;
      const v: number[] = [0, 0, 0];
      for (let c = 0; c < 3; c++) {
        const a1 = ((t1 - t) * p0[c] + (t - t0) * p1[c]) / (t1 - t0);
        const a2 = ((t2 - t) * p1[c] + (t - t1) * p2[c]) / (t2 - t1);
        const a3 = ((t3 - t) * p2[c] + (t - t2) * p3[c]) / (t3 - t2);
        const b1 = ((t2 - t) * a1 + (t - t0) * a2) / (t2 - t0);
        const b2 = ((t3 - t) * a2 + (t - t1) * a3) / (t3 - t1);
        v[c] = ((t2 - t) * b1 + (t - t1) * b2) / (t2 - t1);
      }
      // height is linear between points so the smoothed elevation stays put
      v[2] = p1[2] + (p2[2] - p1[2]) * (k / steps);
      dx.push(v[0]); dz.push(v[1]); dy.push(v[2]);
    }
  }
  const last = get(n - 1);
  dx.push(last[0]); dz.push(last[1]); dy.push(last[2]);

  let acc = 0;
  xs.push(dx[0]); zs.push(dz[0]); ys.push(dy[0]);
  for (let i = 1; i < dx.length; i++) {
    const seg = Math.hypot(dx[i] - dx[i - 1], dz[i] - dz[i - 1]);
    acc += seg;
    while (acc >= spacing) {
      const t = 1 - (acc - spacing) / seg;
      xs.push(dx[i - 1] + (dx[i] - dx[i - 1]) * t);
      zs.push(dz[i - 1] + (dz[i] - dz[i - 1]) * t);
      ys.push(dy[i - 1] + (dy[i] - dy[i - 1]) * t);
      acc -= spacing;
    }
  }
  xs.push(last[0]); zs.push(last[1]); ys.push(last[2]);
  return { x: xs, z: zs, y: ys };
}

/** Gaussian smoothing of a 1D series, ends clamped. */
export function smoothSeries(v: number[], sigma: number): number[] {
  const r = Math.ceil(sigma * 3);
  const w: number[] = [];
  for (let k = -r; k <= r; k++) w.push(Math.exp(-(k * k) / (2 * sigma * sigma)));
  return v.map((_, i) => {
    let a = 0, ws = 0;
    for (let k = -r; k <= r; k++) {
      const j = Math.max(0, Math.min(v.length - 1, i + k));
      a += v[j] * w[k + r];
      ws += w[k + r];
    }
    return a / ws;
  });
}
