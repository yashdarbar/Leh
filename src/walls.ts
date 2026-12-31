// Walls, floors and steps for somebody on foot. What you drive is stopped by circles (colliders.ts): quick, and right for
// a jeep that only has to be kept off a house. On foot you want to walk along the wall, up the steps and between the
// pillars, so for that there are boxes, each turned its own way. Nobody but the walker (walker.ts) asks for them.
//
// One rule makes a box a wall, a step or a floor: one whose top is no more than a high STEP above your feet is stood on,
// any other is in the way, unless your head goes under it.

/** the highest thing you step up on without climbing (m) */
export const STEP = 0.5;

interface Box { x: number; z: number; cos: number; sin: number; hw: number; hd: number; bottom: number; top: number }

const holds = (b: Box, x: number, z: number) => { const dx = x - b.x, dz = z - b.z; return Math.abs(dx * b.cos - dz * b.sin) <= b.hw && Math.abs(dx * b.sin + dz * b.cos) <= b.hd; };

export class Walls {
  private cell = 8;
  private map = new Map<number, Box[]>();
  count = 0;

  private key(cx: number, cz: number) { return (cx + 8192) * 16384 + (cz + 8192); }

  /** w wide and d deep, its front turned to ry; from `bottom` up to `top` (none given: no way over or under it). The box it
   *  gives back is for a door: with its top far down it is in nobody's way */
  add(x: number, z: number, ry: number, w: number, d: number, top = 1e9, bottom = -1e9) {
    const cos = Math.cos(ry), sin = Math.sin(ry), hw = w / 2, hd = d / 2, b: Box = { x, z, cos, sin, hw, hd, bottom, top }, s = this.cell;
    const ex = Math.abs(cos) * hw + Math.abs(sin) * hd, ez = Math.abs(sin) * hw + Math.abs(cos) * hd;
    for (let cx = Math.floor((x - ex) / s); cx <= Math.floor((x + ex) / s); cx++) for (let cz = Math.floor((z - ez) / s); cz <= Math.floor((z + ez) / s); cz++) {
      const k = this.key(cx, cz), list = this.map.get(k);
      if (list) list.push(b); else this.map.set(k, [b]);
    }
    this.count++;
    return b;
  }

  /** the highest floor here that feet at this height can stand on; -1e9 if there is none */
  floor(x: number, z: number, feet: number) {
    let top = -1e9;
    for (const b of this.map.get(this.key(Math.floor(x / this.cell), Math.floor(z / this.cell))) ?? []) {
      if (b.top > feet + STEP || b.top <= top) continue;
      const dx = x - b.x, dz = z - b.z;
      if (Math.abs(dx * b.cos - dz * b.sin) <= b.hw && Math.abs(dx * b.sin + dz * b.cos) <= b.hd) top = b.top;
    }
    return top;
  }

  /** The tops of the boxes round a place, for a seat (seats.ts): into a square of n by n cells, each `cell` wide, with its middle
   *  there; x runs from row to row. Nothing that only begins above `head` */
  over(x: number, z: number, cell: number, n: number, top: Float32Array, head: number) {
    const half = (n - 1) / 2;
    for (let a = 0; a < n; a++) for (let b = 0; b < n; b++) {
      const px = x + (a - half) * cell, pz = z + (b - half) * cell, i = a * n + b;
      for (const q of this.map.get(this.key(Math.floor(px / this.cell), Math.floor(pz / this.cell))) ?? []) if (q.top > top[i] && q.bottom < head && holds(q, px, pz)) top[i] = q.top;
    }
  }

  /** is there a wall there that is higher than y? */
  tall(x: number, z: number, y: number) {
    return (this.map.get(this.key(Math.floor(x / this.cell), Math.floor(z / this.cell))) ?? []).some((b) => b.bottom < y && b.top > y && holds(b, x, z));
  }

  /** every box that stands in the way of somebody r round and `tall` high, and the way out of it (the shortest) */
  push(x: number, z: number, r: number, feet: number, tall: number, fn: (nx: number, nz: number, pen: number) => void) {
    const s = this.cell, seen = new Set<Box>();
    for (let cx = Math.floor((x - r) / s); cx <= Math.floor((x + r) / s); cx++) for (let cz = Math.floor((z - r) / s); cz <= Math.floor((z + r) / s); cz++) {
      for (const b of this.map.get(this.key(cx, cz)) ?? []) {
        if (b.top <= feet + STEP || b.bottom >= feet + tall || seen.has(b)) continue;
        seen.add(b);
        out(b.x, b.z, b.cos, b.sin, b.hw, b.hd, x, z, r, fn);
      }
    }
  }
}

/** the way out of one box for a circle (also for the vehicle you left standing) */
export function out(bx: number, bz: number, cos: number, sin: number, hw: number, hd: number, x: number, z: number, r: number, fn: (nx: number, nz: number, pen: number) => void) {
  const dx = x - bx, dz = z - bz, u = dx * cos - dz * sin, v = dx * sin + dz * cos;
  const pu = Math.min(hw, Math.max(-hw, u)), pv = Math.min(hd, Math.max(-hd, v));
  let nu = u - pu, nv = v - pv, pen = 0;
  const far = Math.hypot(nu, nv);
  if (far >= r) return;
  if (far > 1e-6) { nu /= far; nv /= far; pen = r - far; }
  // (inside it: out through the nearest side)
  else if (hw - Math.abs(u) < hd - Math.abs(v)) { nu = u < 0 ? -1 : 1; nv = 0; pen = hw - Math.abs(u) + r; }
  else { nu = 0; nv = v < 0 ? -1 : 1; pen = hd - Math.abs(v) + r; }
  fn(nu * cos + nv * sin, nv * cos - nu * sin, pen);
}
