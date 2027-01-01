// The ranges out to the horizon: the same eroded country as the map itself, carried on for another 7 km on every
// side on a 40 m grid, higher the further out it lies. The map's own 8 m ground is cut out of the middle, and its
// rim is laid exactly along this mesh's edges, so the two meet without a seam.
import { erode, settle, cubicAt, type Relief } from './erode';
import { Simplex2, smoothstep, lerp, clamp } from './noise';

export const FAR_CELL = 40;
const PAD = 180; // cells beyond the map on each side
export const FAR_PIECE = 60; // cells to a piece of its mesh
const FINE = 1500; // pieces within this far of the map keep every cell, the others every second one
/** how far past the map the jeep can go, m: there are still ranges ahead of it at the end */
export const ROAM = 4000;
const FAR_COARSE = 2;

/** baseAt: how high the country stands; floor(i, j): the map's valley floor there and whether it is one (ramp 0) */
interface FarFrom {
  baseAt: (x: number, z: number) => number;
  floor: (i: number, j: number) => { h: number; ramp: number };
  ukAt: (x: number, z: number) => number;
  talusAt: (x: number, z: number) => number;
}

export class Far {
  readonly nx: number;
  readonly nz: number;
  readonly x0: number;
  readonly z0: number;
  readonly h: Float32Array;
  /** the map's own rectangle, in this grid's cells */
  readonly i0 = PAD;
  readonly j0 = PAD;
  readonly i1: number;
  readonly j1: number;

  /** mapNx, mapNz: the map in cells of 40 m; from: what it is raised from, or its heights if they are known already */
  constructor(mapX0: number, mapZ0: number, mapNx: number, mapNz: number, from: FarFrom | Float32Array) {
    this.i1 = PAD + mapNx;
    this.j1 = PAD + mapNz;
    this.nx = mapNx + 2 * PAD + 1;
    this.nz = mapNz + 2 * PAD + 1;
    this.x0 = mapX0 - PAD * FAR_CELL;
    this.z0 = mapZ0 - PAD * FAR_CELL;
    this.h = from instanceof Float32Array ? from : this.raise(from);
  }

  private raise({ baseAt, floor, ukAt, talusAt }: FarFrom) {
    const noise = new Simplex2(77);

    const make = (step: number, from: Relief | null): Relief => {
      const nx = Math.floor((this.nx - 1) / step) + 1, nz = Math.floor((this.nz - 1) / step) + 1, N = nx * nz;
      const g: Relief = { nx, nz, cell: FAR_CELL * step, h: new Float32Array(N), fixed: new Uint8Array(N), uk: new Float32Array(N), talus: new Float32Array(N) };
      for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
        const k = j * nx + i, I = i * step, J = j * step;
        const x = this.x0 + I * FAR_CELL, z = this.z0 + J * FAR_CELL;
        const out = Math.hypot(Math.max(this.i0 - I, 0, I - this.i1), Math.max(this.j0 - J, 0, J - this.j1)) * FAR_CELL;
        let ramp = 1, base: number;
        if (out === 0) {
          const f = floor(I - this.i0, J - this.j0);
          base = f.h; ramp = f.ramp;
        } else {
          base = baseAt(x, z);
          // broad valleys wander between the ranges
          const v = Math.abs(noise.noise(x / 3400, z / 3400) + 0.25 * noise.noise(x / 1100 + 9, z / 1100));
          ramp = Math.max(smoothstep(0.03, 0.16, v), 1 - smoothstep(200, 700, out));
        }
        const grand = 1 + 1.1 * smoothstep(600, 5200, out);
        g.uk[k] = ukAt(x, z) * (0.25 + 0.75 * ramp) * grand;
        g.talus[k] = talusAt(x, z) * (0.1 + 0.9 * ramp) * (1 + 0.12 * smoothstep(600, 4000, out));
        g.fixed[k] = ramp <= 0 || i === 0 || j === 0 || i === nx - 1 || j === nz - 1 ? 1 : 0;
        g.h[k] = g.fixed[k] ? base : from
          ? Math.max(base, cubicAt(from.h, from.nx, from.nz, I / FAR_COARSE, J / FAR_COARSE)) + noise.noise(x / 90, z / 90) * 5
          : base + 20 + 60 * noise.ridged(x / 1500, z / 1500, 3) + 12 * noise.noise(x / 230, z / 230);
      }
      return g;
    };
    const a = make(FAR_COARSE, null);
    erode(a, 34);
    const b = make(1, a);
    erode(b, 9);
    settle(b, 1, 0.05);
    return b.h;
  }

  /** height of the far mesh's own surface along the grid's lines (straight between its points) */
  linear(x: number, z: number) {
    const fx = clamp((x - this.x0) / FAR_CELL, 0, this.nx - 1.001), fz = clamp((z - this.z0) / FAR_CELL, 0, this.nz - 1.001);
    const i = Math.floor(fx), j = Math.floor(fz), u = fx - i, v = fz - j, k = j * this.nx + i, h = this.h;
    return lerp(lerp(h[k], h[k + 1], u), lerp(h[k + this.nx], h[k + this.nx + 1], u), v);
  }
  /** cells between the mesh's points in the piece that starts at ci, cj */
  step(ci: number, cj: number) {
    const P = FAR_PIECE;
    return Math.hypot(Math.max(this.i0 - ci - P, 0, ci - this.i1), Math.max(this.j0 - cj - P, 0, cj - this.j1)) * FAR_CELL < FINE ? 1 : 2;
  }
  /** height of a point i, j of the piece at ci, cj: a fine piece beside a coarse one lays its edge along that one's */
  point(ci: number, cj: number, i: number, j: number) {
    const { nx, nz, h } = this, P = FAR_PIECE, k = j * nx + i, a = i - ci, b = j - cj;
    if (this.step(ci, cj) === 1) {
      const lr = a === 0 ? this.step(ci - P, cj) : a === P ? this.step(ci + P, cj) : 1;
      if (lr === 2 && b % 2 === 1 && j < nz - 1) return (h[k - nx] + h[k + nx]) / 2;
      const tb = b === 0 ? this.step(ci, cj - P) : b === P ? this.step(ci, cj + P) : 1;
      if (tb === 2 && a % 2 === 1 && i < nx - 1) return (h[k - 1] + h[k + 1]) / 2;
    }
    return h[k];
  }
  /** height of the mesh as it is drawn, for the wheels: the same triangles */
  surface(x: number, z: number) {
    const { nx, nz } = this, P = FAR_PIECE;
    const fx = clamp((x - this.x0) / FAR_CELL, 0, nx - 1.001), fz = clamp((z - this.z0) / FAR_CELL, 0, nz - 1.001);
    const ci = Math.floor(fx / P) * P, cj = Math.floor(fz / P) * P, st = this.step(ci, cj);
    const i = ci + Math.floor((fx - ci) / st) * st, j = cj + Math.floor((fz - cj) / st) * st;
    const u = (fx - i) / st, v = (fz - j) / st, i1 = Math.min(nx - 1, i + st), j1 = Math.min(nz - 1, j + st);
    const a = this.point(ci, cj, i, j), b = this.point(ci, cj, i, j1), c = this.point(ci, cj, i1, j1), d = this.point(ci, cj, i1, j);
    return u + v < 1 ? a + (d - a) * u + (b - a) * v : c + (b - c) * (1 - u) + (d - c) * (1 - v);
  }
  cubic(x: number, z: number) {
    return cubicAt(this.h, this.nx, this.nz, (x - this.x0) / FAR_CELL, (z - this.z0) / FAR_CELL);
  }
}
