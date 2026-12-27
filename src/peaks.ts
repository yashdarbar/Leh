import type { Layout } from './layout';
import { toRealAlt } from './layout';
import type { Terrain } from './terrain';
import { makeNearest } from './polyline';

// The summits worth a climb: along the whole road, the highest top standing over each stretch of it, near enough to see
// and to reach. They are named after the place below, as hills are ("ri" is a mountain, "kangri" one with snow on it).
// They are looked for on the land as it lay before the mountains under Khardung La were raised (khardung.ts), so that they
// are the same ones as ever.

export interface Peak { name: string; x: number; z: number; y: number; alt: number; reached: boolean }

const FROM = 110, TO = 620; // how far from the road (m)
const APART = 420;

/** a summit's place: y is how high its tip was, s where along the road it stands */
export interface Top { x: number; z: number; y: number; s: number }

export function findTops(L: Layout, T: Pick<Terrain, 'nx' | 'nz' | 'x0' | 'z0' | 'before'>): Top[] {
  const { nx, nz } = T, H = T.before.heights, nr = makeNearest(), W = 9;
  const tops: (Top & { score: number })[] = [];
  for (let j = W + 6; j < nz - W - 6; j += 1) for (let i = W + 6; i < nx - W - 6; i += 1) {
    const k = j * nx + i, y = H[k];
    if (y <= H[k - 1] || y <= H[k + 1] || y <= H[k - nx] || y <= H[k + nx]) continue;
    let top = true;
    for (let b = -W; b <= W && top; b++) for (let a = -W; a <= W; a++) if (H[k + b * nx + a] > y) { top = false; break; }
    if (!top) continue;
    const x = T.x0 + i * 8, z = T.z0 + j * 8;
    if (!L.road.nearest(x, z, TO, nr) || nr.d < FROM) continue;
    const over = y - nr.y;
    if (over < 45) continue;
    // high over the road, and not too far off it
    tops.push({ x, z, y, s: nr.s, score: over - nr.d * 0.12 });
  }
  tops.sort((a, b) => b.score - a.score);
  const picked: typeof tops = [];
  for (const t of tops) if (picked.length < 9 && picked.every((p) => Math.hypot(p.x - t.x, p.z - t.z) > APART && Math.abs(p.s - t.s) > 280)) picked.push(t);
  return picked.sort((a, b) => a.s - b.s);
}

export function findPeaks(L: Layout, T: Terrain): Peak[] {
  const picked = T.tops;
  const done = new Set<string>(JSON.parse(localStorage.getItem('jullay.peaks') ?? '[]') as string[]);
  // each place gives its name once, in the order they come along the road, to the summits they fit best:
  // cost[i][j] is the least the first i summits can be off, with the first j places to choose from
  const places = L.places.filter((p) => p.s >= 0 && !L.roads.on(p.s)).sort((a, b) => a.s - b.s), cost = [places.map(() => 0).concat(0)];
  for (let i = 1; i <= picked.length; i++) {
    cost.push([Infinity]);
    for (let j = 1; j <= places.length; j++) cost[i].push(Math.min(cost[i][j - 1], cost[i - 1][j - 1] + (picked[i - 1].s - places[j - 1].s) ** 2));
  }
  const named = new Map<(typeof picked)[number], (typeof places)[number]>();
  for (let i = picked.length, j = places.length; i > 0; j--) if (cost[i][j] < cost[i][j - 1]) named.set(picked[--i], places[j - 1]);
  return picked.map((t) => {
    const place = named.get(t)!;
    const name = `${place.name.replace(/ (La|Tso)$/, '')} ${t.y > 215 ? 'Kangri' : 'Ri'}`;
    const y = T.heightAt(t.x, t.z); // (its tip is worn off: crown.ts)
    return { name, x: t.x, z: t.z, y, alt: Math.round(toRealAlt(y) / 10) * 10, reached: done.has(name) };
  });
}

export const savePeaks = (list: Peak[]) => localStorage.setItem('jullay.peaks', JSON.stringify(list.filter((p) => p.reached).map((p) => p.name)));
