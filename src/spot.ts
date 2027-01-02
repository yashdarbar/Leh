// Where a motorcycle that fell is stood up again (R). It mostly lies against the very rock it ran into, so not simply where
// it is and the way it points: on the nearest spot with room for it, and from there facing the way out that is nearest to
// where it was heading. Only looked for when R is pressed.
// And where a car can stand near another player who has left the road, when you go to them (together/together.ts).
import type { Ground, World } from './vehicle';

/** how far off it looks, ring by ring (m) */
const RINGS = [0, 1.5, 3, 4.5, 6, 8, 11];
const ROUND = 12, FACES = 16;
/** room for the bike: a little more than its own circles (balance.ts) */
const BODY = [0.75, 0, -0.75], WIDE = 0.6;

/** how steep it may be there (m per m), along the bike and across it; and ahead: so far (m) a way so wide, and no steeper than this */
interface Want { rings: number[]; along: number; across: number; far: number; wide: number; steep: number }
/** good ground, if there is some a step or two away; else a mountainside will do: a climb is not lost by a fall */
const WANTS: Want[] = [{ rings: RINGS.slice(0, 3), along: 0.42, across: 0.36, far: 9, wide: 0.75, steep: 0.5 }, { rings: RINGS, along: 1.25, across: 1.25, far: 5, wide: 0.6, steep: 1.35 }];

/** x, z and the way it faces, or null: no such place near it */
export function standingRoom(world: World, x: number, z: number, yaw: number): [number, number, number] | null {
  const g: Ground = { h: 0, road: false, water: 0, dirt: 0 };
  const high = (px: number, pz: number) => world.ground(px, pz, g).h;
  const taken = (px: number, pz: number, r: number) => { let hit = false; world.collide(px, pz, r, () => { hit = true; }); return hit; };
  const fits = (px: number, pz: number, a: number, w: Want) => {
    const s = Math.sin(a), c = Math.cos(a);
    if (BODY.some((o) => taken(px + s * o, pz + c * o, WIDE))) return false;
    if (Math.abs(high(px + s * 0.8, pz + c * 0.8) - high(px - s * 0.8, pz - c * 0.8)) > 1.6 * w.along) return false;
    if (Math.abs(high(px + c * 0.5, pz - s * 0.5) - high(px - c * 0.5, pz + s * 0.5)) > w.across) return false;
    // and it can ride off
    for (let d = 1, h = high(px, pz); d <= w.far; d++) {
      const qx = px + s * d, qz = pz + c * d, k = high(qx, qz);
      if (g.water > 0.4 || Math.abs(k - h) > w.steep || taken(qx, qz, w.wide)) return false;
      h = k;
    }
    return true;
  };
  const here = high(x, z);
  for (const w of WANTS) for (const r of w.rings) {
    let best: [number, number, number] | null = null, least = Infinity;
    for (let i = 0; i < (r ? ROUND : 1); i++) {
      const a = (i * 2 * Math.PI) / ROUND, px = x + Math.sin(a) * r, pz = z + Math.cos(a) * r;
      if (Math.abs(high(px, pz) - here) > w.steep * r + 0.3 || g.water > 0.2) continue; // (not down a cliff, nor off a bridge)
      // the way it was heading, then a little to either side of that, and so on round
      for (let k = 0; k < FACES; k++) {
        const turn = ((k % 2 ? 1 : -1) * Math.ceil(k / 2) * 2 * Math.PI) / FACES;
        if (Math.abs(turn) >= least) break;
        if (fits(px, pz, yaw + turn, w)) { least = Math.abs(turn); best = [px, pz, yaw + turn]; break; }
      }
    }
    if (best) return best;
  }
  return null;
}

/** how far from them it looks (m); how long and how wide a place has to be to either side of its middle; and how steep it may be, along and across */
const ROUNDS = [9, 12, 16], LONG = 2.9, BROAD = 1.25, ALONG = 0.28, ACROSS = 0.2;

/** open ground with room for any of the vehicles, by somebody who stands at x, y, z and looks that way (face): behind them if it
 *  can be, else round about, and always looking at them, more or less. x, y, z and the way it faces; or null: there is none.
 *  free: may one stand there, for all else? */
export function roomBy(world: World, x: number, y: number, z: number, face: number, free: (x: number, z: number) => boolean): [number, number, number, number] | null {
  const g: Ground = { h: 0, road: false, water: 0, dirt: 0 };
  /** how high it is there, or nothing if it is wet */
  const high = (px: number, pz: number) => { const { h, water } = world.ground(px, pz, g); return water > 0 ? NaN : h; };
  const fits = (px: number, pz: number, a: number, h: number) => {
    const s = Math.sin(a), c = Math.cos(a), at = (u: number, v: number) => high(px + s * u + c * v, pz + c * u - s * v);
    for (const u of [-1.7, 0, 1.7]) { let hit = false; world.collide(px + s * u, pz + c * u, BROAD + 0.1, () => { hit = true; }); if (hit) return false; }
    const [fl, fr, bl, br] = [at(LONG, BROAD), at(LONG, -BROAD), at(-LONG, BROAD), at(-LONG, -BROAD)];
    // (so that it is also false where one of them is wet)
    return Math.abs(fl + fr - bl - br) < 4 * LONG * ALONG && Math.abs(fl + bl - fr - br) < 4 * BROAD * ACROSS && Math.abs((fl + fr + bl + br) / 4 - h) < 0.35;
  };
  for (const r of ROUNDS) for (let k = 0; k < 16; k++) {
    const a = face + Math.PI + ((k & 1 ? -1 : 1) * ((k + 1) >> 1) * Math.PI) / 8, px = x + Math.sin(a) * r, pz = z + Math.cos(a) * r, h = high(px, pz);
    if (!(Math.abs(h - y) < 0.3 * r) || !free(px, pz)) continue;
    for (const turn of [0, 0.4, -0.4, 0.9, -0.9]) if (fits(px, pz, a + Math.PI + turn, h)) return [px, h, pz, a + Math.PI + turn];
  }
  return null;
}
