// Static circle colliders on a grid: houses, trees, chortens, rocks, posts.
import { Seats } from './seats';
import { Walls } from './walls';

export interface Circle {
  x: number; z: number; r: number;
  /** it only stands in the way of what is higher up than this (a railing on a bridge), or of what is lower (the bridge's foot) */
  above?: number; below?: number;
  /** only wheels are stopped by it: for those on foot its real walls are in `walls` */
  wheels?: true;
}
export const WHEELS = { wheels: true } as const;
type More = Pick<Circle, 'above' | 'below' | 'wheels'>;
/** is something at this height stopped by it? */
export const meets = (c: Circle, y: number) => y > (c.above ?? -1e9) && y < (c.below ?? 1e9);

export class Colliders {
  private cell = 16;
  private map = new Map<number, Circle[]>();
  private late: Circle[] = [];
  /** the same buildings as they really stand, for those on foot (walls.ts) */
  readonly walls = new Walls();
  /** what was made to be sat on (seats.ts) */
  readonly seats = new Seats();

  private key(cx: number, cz: number) { return (cx + 4096) * 8192 + (cz + 4096); }

  add(x: number, z: number, r: number, more?: More) {
    const c: Circle = { x, z, r, ...more };
    const s = this.cell;
    for (let cx = Math.floor((x - r) / s); cx <= Math.floor((x + r) / s); cx++) {
      for (let cz = Math.floor((z - r) / s); cz <= Math.floor((z + r) / s); cz++) {
        const k = this.key(cx, cz);
        let list = this.map.get(k);
        if (!list) this.map.set(k, (list = []));
        list.push(c);
      }
    }
  }

  /** One that is only there once everything that is dealt out by chance has found its place (`settle`), so that it shifts none of it. */
  later(x: number, z: number, r: number, more?: More) { this.late.push({ x, z, r, ...more }); }
  settle() { for (const c of this.late.splice(0)) this.add(c.x, c.z, c.r, c); }

  /** take these away again */
  drop(which: (c: Circle) => boolean) {
    const out = new Set<Circle>();
    this.each((c) => { if (which(c)) out.add(c); });
    if (out.size) for (const [k, list] of this.map) if (list.some((c) => out.has(c))) this.map.set(k, list.filter((c) => !out.has(c)));
    return out.size;
  }

  /** every one there is so far */
  each(fn: (c: Circle) => void) { for (const c of new Set([...this.map.values()].flat())) fn(c); }

  /** Is the spot free of colliders (for placing new props)? */
  free(x: number, z: number, r: number) {
    let ok = true;
    this.query(x, z, r, () => { ok = false; });
    return ok;
  }

  query(x: number, z: number, r: number, fn: (c: Circle, nx: number, nz: number, pen: number) => void) {
    const s = this.cell;
    const seen = new Set<Circle>();
    for (let cx = Math.floor((x - r) / s); cx <= Math.floor((x + r) / s); cx++) {
      for (let cz = Math.floor((z - r) / s); cz <= Math.floor((z + r) / s); cz++) {
        const list = this.map.get(this.key(cx, cz));
        if (!list) continue;
        for (const c of list) {
          if (seen.has(c)) continue;
          seen.add(c);
          const dx = x - c.x, dz = z - c.z;
          const d = Math.hypot(dx, dz);
          const pen = c.r + r - d;
          if (pen > 0) fn(c, d > 1e-4 ? dx / d : 1, d > 1e-4 ? dz / d : 0, pen);
        }
      }
    }
  }
}
