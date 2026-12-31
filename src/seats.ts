// What there is to sit on (C, on foot: walker.ts). Two kinds. What was made for it, a chair, a bench, a log by the fire, a
// block of the parapet, says so itself when it is built (add). A rock, a low wall or a step does not: for those the tops of
// everything round you are drawn into a small square of cells, as if looked at from above, and the best place in it is one
// that is near, before you, at the height of a seat and level enough.
import type { Scatter } from './scatter';
import type { Walls } from './walls';

/** m: how far off it may be, and how high over your feet, from and to. What was built, no higher than a bed: a table is no seat */
const REACH = 1.2, LOW = 0.24, HIGH = 0.95, BUILT = 0.7;
/** what is beside you or behind you has to be nearer */
const ASIDE = 0.3;
/** the square: so wide is a cell (m), and so many of them */
const CELL = 0.1, HALF = 14, N = HALF * 2 + 1;
/** how much lower or higher it may be a hand's breadth further on (m), and those places, in cells: all but two of them */
const FALLS = 0.14, RISES = 0.1, ROUND = [2, 0, -2, 0, 0, 2, 0, -2, 1, 1, 1, -1, -1, 1, -1, -1], EVEN = 6;

export interface Seat {
  x: number; z: number;
  /** its top (m, as all heights) */
  y: number;
  /** the way it faces, if it has a back */
  face: number | null;
}

export class Seats {
  /** x, y, z, the way its length runs, half of that length, the way it faces (none: NaN) */
  private made: number[] = [];
  /** the same for what is not there for good: the camp's stools (camp.ts puts them here and takes them away) */
  readonly loose: number[] = [];
  private stone = new Float32Array(N * N);
  private built = new Float32Array(N * N);

  /** one made for it: the middle of its top. long: how far you can move along it (m), and `along` which way (as a box is turned: that is its x) */
  add(x: number, y: number, z: number, more: { along?: number; long?: number; face?: number } = {}) {
    this.made.push(x, y, z, more.along ?? 0, (more.long ?? 0) / 2, more.face ?? NaN);
  }
  get count() { return this.made.length / 6; }

  /** the best one for somebody whose feet are there and who looks that way. free: whether one can be reached, and nothing is over it */
  find(x: number, z: number, feet: number, yaw: number, scatter: Pick<Scatter, 'over'>, walls: Walls, free: (s: Seat) => boolean): Seat | null {
    const s = Math.sin(yaw), c = Math.cos(yaw), { stone, built } = this, all: { seat: Seat; k: number }[] = [];
    /** how far that is for you, as you stand (m) */
    const far = (dx: number, dz: number) => { const d = Math.hypot(dx, dz); return d > REACH ? 9 : d + (d < 0.05 ? 0 : ASIDE * (1 - (dx * s + dz * c) / d)); };
    for (const made of [this.made, this.loose]) for (let i = 0; i < made.length; i += 6) {
      const [mx, y, mz, along, half, face] = [made[i], made[i + 1], made[i + 2], made[i + 3], made[i + 4], made[i + 5]];
      if (Math.abs(mx - x) > REACH + half || Math.abs(mz - z) > REACH + half || y - feet < LOW - 0.1 || y - feet > HIGH) continue;
      const ax = Math.cos(along), az = -Math.sin(along), u = Math.max(-half, Math.min(half, (x - mx) * ax + (z - mz) * az)), px = mx + ax * u, pz = mz + az * u, k = far(px - x, pz - z);
      if (k < REACH + 0.1) all.push({ seat: { x: px, y, z: pz, face: Number.isNaN(face) ? null : face }, k: k - 0.4 });
    }
    scatter.over(x, z, CELL, N, stone.fill(-1e9));
    walls.over(x, z, CELL, N, built.fill(-1e9), feet + 1.9);
    const top = (i: number) => Math.max(stone[i], built[i]);
    for (let a = 2; a < N - 2; a++) for (let b = 2; b < N - 2; b++) {
      const i = a * N + b, y = top(i), h = y - feet;
      if (h < LOW || h > (built[i] >= stone[i] ? BUILT : HIGH)) continue;
      const dx = (a - HALF) * CELL, dz = (b - HALF) * CELL, k = far(dx, dz);
      if (k >= REACH + 0.1) continue;
      let even = 0, sum = y, rough = 0;
      for (let q = 0; q < ROUND.length; q += 2) { const d = top(i + ROUND[q] * N + ROUND[q + 1]) - y; if (d > -FALLS && d < RISES) { even++; sum += y + d; rough += Math.abs(d); } }
      if (even >= EVEN) all.push({ seat: { x: x + dx, y: sum / (even + 1), z: z + dz, face: null }, k: k + Math.abs(h - 0.45) * 0.4 + (rough / even) * 2 + (8 - even) * 0.05 });
    }
    all.sort((a, b) => a.k - b.k);
    for (const { seat } of all) if (free(seat)) return seat;
    return null;
  }
}
