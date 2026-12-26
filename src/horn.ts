import type { Layout } from './layout';
import { Polyline, resampleSmooth, smoothSeries, makeNearest } from './polyline';
import { Simplex2, clamp, lerp, smoothstep } from './noise';

// Ser Kangri ("the golden snow mountain"), the sharp peak over Chang La: the one mountain that is not left to the
// weather (erode.ts) but set down by hand on the ridge east of the pass. Four faces run up to a point. South-west of it a
// shoulder stands out, with a flat place on top, and a track goes up to it: from the road just past the top of the pass,
// along the foot of the north face, then to and fro up the back, where the slope is gentler. The shoulder is on that side
// so that the road sees it beside the point, not in front of it, and so that nothing stands between it and the sunset.
//
// It stands on the finished land, so nothing outside its foot is changed by it. It is on that side of the road because
// the evening sun comes from the other: it lights the face you see on the way up, and the long shadow falls away
// behind.

const TIP = { x: -84, z: 44, y: 336 };
/** the shoulder: which way it lies from the tip, how far out, how far under it, and how wide its flat place is */
const SIDE = { x: -0.53, z: 0.848 }, OUT = 42, UNDER = 54, WIDE = 11;
/** the four faces: which way each looks, how steep it is at the tip and at its foot, and how soon it eases (m) */
const FACES = [
  { x: 0.12, z: -0.993, top: 2.3, foot: 0.66, ease: 27 },
  { x: 0.999, z: 0.05, top: 2.1, foot: 0.62, ease: 21 }, // (the back, where the track goes up)
  { x: -0.25, z: 0.968, top: 2.2, foot: 0.68, ease: 27 },
  { x: -0.97, z: -0.24, top: 2.3, foot: 0.7, ease: 27 },
] as const;
const SHOULDER = { top: 1.25, foot: 0.72, ease: 20 };
const FOOT = 9; // over how much height the foot runs out into the land round it
/** past so far from the tip (m) the faces steepen again, so that where the land falls away too they still reach it */
const EDGE = 150, STEEPER = 0.0026;
/** the track: half its width, how steep its banks are, and how far out they reach (m) */
export const TRACK_HALF = 3.4;
const BENCH = 4.4, BANK = 1.7, BANKS = 26;
/** its bends, from the road to the flat place (metres from the tip); `along`: metres past the top of the pass */
const ALONG = 50;
export const BENDS = [
  [-104, -173], [-49, -168], [25, -143], [94, -112], [142, -93], [115, -1], [109, 53], [96, 58], [93, 56],
  [88, 52], [81, -41], [68, -45], [59, -37], [65, -5], [41, 50], [3, 37], [-6, 40],
] as const;

/** how far a face has come down, t metres out from the tip */
const fall = (t: number, f: { top: number; foot: number; ease: number }) => (t <= 0 ? t * f.top : f.foot * t + (f.top - f.foot) * f.ease * (1 - Math.exp(-t / f.ease)));

export type Ground = (x: number, z: number) => number;

export class Horn {
  readonly name = 'Ser Kangri';
  readonly place = 'Chang La';
  readonly tip = TIP;
  readonly flat = { x: TIP.x + SIDE.x * OUT, z: TIP.z + SIDE.z * OUT, y: TIP.y - UNDER, r: WIDE };
  readonly track: Polyline;
  private noise = new Simplex2(6060);
  private nr = makeNearest();

  constructor(L: Layout, bends: readonly (readonly number[])[] = BENDS) {
    const from = L.road.at(L.sChangLa + ALONG);
    const xs = [from[0], ...bends.map((b) => TIP.x + b[0]), this.flat.x], zs = [from[2], ...bends.map((b) => TIP.z + b[1]), this.flat.z];
    const line = resampleSmooth(xs, zs, xs.map(() => 0), 2);
    // it leaves the road on the level of its shoulder, for as long as it runs beside it; then it climbs evenly, but comes
    // level on to the flat place, and eases in the tight bends
    const n = line.x.length, rate: number[] = [], beside: number[] = [];
    for (let i = 0; i < n && L.road.nearest(line.x[i], line.z[i], 14, this.nr); i++) beside.push(this.nr.y - 0.14);
    const n0 = beside.length - 1;
    for (let i = 0; i < n; i++) {
      const a = Math.max(0, i - 4), b = Math.min(n - 1, i + 4);
      const h0 = Math.atan2(line.z[i] - line.z[a], line.x[i] - line.x[a]), h1 = Math.atan2(line.z[b] - line.z[i], line.x[b] - line.x[i]);
      const turn = Math.abs(((h1 - h0 + 3 * Math.PI) % (2 * Math.PI)) - Math.PI) / 8; // (radians to the metre)
      rate.push((1 - 0.35 * smoothstep(0.03, 0.08, turn)) * smoothstep(-2, 14, (i - n0) * 2) * smoothstep(8, 22, (n - 1 - i) * 2));
    }
    const even = smoothSeries(rate, 3), up: number[] = [0];
    for (let i = 1; i < n; i++) up.push(up[i - 1] + (i > n0 ? even[i] : 0));
    const y0 = beside[n0], k = (this.flat.y - y0) / up[n - 1];
    this.track = new Polyline(line.x, line.z, smoothSeries(up.map((v, i) => (i < n0 ? beside[i] : y0 + v * k)), 2), 16);
  }

  /** nothing of it lies further than this from the tip, east, west, north or south (m) */
  readonly reach = 336;
  near(x: number, z: number) { return Math.abs(x - TIP.x) < this.reach && Math.abs(z - TIP.z) < this.reach; }

  /** how far outside the track and the flat place a point is (m; less than 0: on them) */
  off(x: number, z: number) {
    if (!this.near(x, z)) return 99;
    const e = Math.hypot(x - this.flat.x, z - this.flat.z) - WIDE;
    return this.track.nearest(x, z, 40, this.nr) ? Math.min(e, this.nr.d - TRACK_HALF) : Math.min(e, 99);
  }

  /** how much a point needs ground finer than the land's 8 m (terrain.ts): along the track, round the flat place and at
   *  the tip; 0 from some way off, where the two kinds of ground meet. `r`: anywhere within so far of it (m) */
  fine(x: number, z: number, r = 0) {
    if (!this.near(x, z)) return 0;
    const e = Math.hypot(x - this.flat.x, z - this.flat.z) - WIDE, d = this.track.nearest(x, z, 16 + r, this.nr) ? this.nr.d : 99;
    return Math.max(1 - smoothstep(10, 16, d - r), 1 - smoothstep(36, 46, Math.hypot(x - TIP.x, z - TIP.z) - r), 1 - smoothstep(10, 18, e - r));
  }

  /** the bare mountain, before the track was cut; `land` is the height of the ground it stands on */
  shape(x: number, z: number, land: number) {
    const rx = x - TIP.x, rz = z - TIP.z, r = Math.hypot(rx, rz), n = this.noise;
    let down = -Infinity, back = 0;
    for (const f of FACES) { const d = fall(rx * f.x + rz * f.z, f); if (d > down) { down = d; back = f === FACES[1] ? 1 : 0; } }
    const e = Math.max(0, Math.hypot(x - this.flat.x, z - this.flat.z) - WIDE), arm = UNDER + fall(e, SHOULDER);
    if (arm < down) { down = arm; back = 0; }
    down += STEEPER * Math.max(0, r - EDGE) ** 2;
    // buttresses and hollows, spreading from the tip; the back, where the track is, is smoother
    const c = rx / (r + 4), s = rz / (r + 4), far = r / 130;
    const rib = n.ridged(c * 1.5 + 11 + far, s * 1.5 - far * 0.6, 2) - 0.45, crag = n.ridged(x / 41, z / 41, 3) - 0.42;
    const out = smoothstep(18, 60, r) * (1 - 0.6 * smoothstep(95, 170, r));
    const h = TIP.y - down + (rib * 10 * out + crag * 7 * smoothstep(3, 26, r) * (1 - 0.6 * smoothstep(80, 150, r))) * lerp(1, 0.3, back) * smoothstep(0, 14, e);
    // on to the land round it, with a rounded foot
    const t = clamp(0.5 + (h - land) / (2 * FOOT), 0, 1);
    return t <= 0 ? land : lerp(land, h, t) + FOOT * t * (1 - t);
  }

  /** the ground here, with the track and the flat place cut into it */
  height(x: number, z: number, land: number) {
    if (!this.near(x, z)) return land;
    let h = this.shape(x, z, land);
    const T = this.track;
    if (T.nearest(x, z, BANKS, this.nr)) {
      // the height of the track round here: between two legs of it, something of both
      const d = this.nr.d, reach = d + 24, i0 = this.nr.i;
      let w = 0, sum = 0;
      for (let i = 0; i < T.n; i++) {
        const dx = T.x[i] - x, dz = T.z[i] - z, q = dx * dx + dz * dz;
        if (q > reach * reach) continue;
        const k = 1 / ((q + 1) * (q + 1));
        w += k; sum += k * T.y[i];
      }
      const bed = lerp(this.nr.y, w > 0 ? sum / w : T.y[i0], smoothstep(BENCH * 0.6, BENCH + 2, d)), bank = BANK * Math.max(0, d - BENCH);
      const cut = clamp(h, bed - bank, bed + bank);
      h = lerp(cut, h, smoothstep(BANKS - 8, BANKS, d));
    }
    const f = this.flat, e = Math.max(0, Math.hypot(x - f.x, z - f.z) - f.r);
    return clamp(h, f.y - 2 * e, f.y + 3 * e);
  }
}
