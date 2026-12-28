// Where a motorcycle that fell is stood up again (R). It mostly lies against the very rock it ran into, so not simply where
// it is and the way it points: on the nearest spot with room for it, and from there facing the way out that is nearest to
// where it was heading. Only looked for when R is pressed.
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
