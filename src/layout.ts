// World layout built from the real Leh -> Pangong road (OpenStreetMap, ODbL).
// Horizontal 1:25, vertical 1:12, so the HUD can show real km and altitude.
import gpx from '../docs/reference/routes/pangong-tso-road-leh-spangmik.gpx?raw';
import gpxKhardung from '../docs/reference/routes/khardung-la-road-leh-to-nubra.gpx?raw';
import { Polyline, resampleSmooth, smoothSeries } from './polyline';
import { Simplex2, smoothstep, lerp } from './noise';
import { Roads, type Branch, type Yard } from './roads';
import { Ford } from './ford';
import { TrailGround } from './trail';
import { atOnce, type Steps } from './breath';

export const H_SCALE = 25;
export const V_SCALE = 12;
export const E0 = 3200;
// (the map's heights are smoothed, which takes 60 m off the top of Chang La: given back up there, so that the
// altimeter and the signs agree on 5,360 m)
export const toRealAlt = (y: number) => { const a = y * V_SCALE + E0; return a + 60 * smoothstep(4500, 5300, a); };
export const toRealKm = (s: number) => (s * H_SCALE) / 1000;
export const ROAD_HALF = 3.6;
/** the road to Khardung La: how far it swings round to the east (radians), how high its top is, how far it runs on past it (m) */
const SWING = 0.36, KHARDUNG_TOP = (5299 - E0) / V_SCALE, PAST = 34;

const LAT0 = 34.03;
const LON0 = 78.0;
const M_LAT = 110950;
const M_LON = Math.cos((LAT0 * Math.PI) / 180) * 111320;
export function project(lat: number, lon: number): [number, number] {
  return [((lon - LON0) * M_LON) / H_SCALE, (-(lat - LAT0) * M_LAT) / H_SCALE];
}

export interface Place {
  name: string;
  sub: string;
  s: number; // where the banner shows: how far along the road (roads.ts)
}
/** the place itself, along the road: its banner comes up some way before it, as you come from Leh */
export const placeSpot = (p: Place) => p.s + (p.s < 0 ? -45 : 45);
export interface Hill { x: number; z: number; r: number; h: number; base: number }
export interface Village { name: string; x: number; z: number; r: number; houses: number; side: number; s: number; green: boolean }

export interface Green { x: number; z: number; r: number; s: number }

/** What the road is like at a place. All 0..1. */
export interface Surface {
  /** 0: laid this year, black. 1: bleached grey by the sun, its stones showing */
  age: number;
  /** cracks, potholes, crumbled edges */
  broken: number;
  /** squares of newer tar where it has been mended */
  mended: number;
  /** how much is left of the painted lines: down the middle, along the edges; and whether those are yellow or white */
  centre: number;
  edge: number;
  yellow: number;
}

/** A road off the main one that you may take or leave: up to a pass, and back the same way. */
export interface Side {
  /** it runs on from the main road's beginning (s = 0 there), the other way */
  road: Polyline;
  /** where it goes, and how far along the top is */
  name: string;
  sTop: number;
  dirt: (s: number) => number;
  surface: (s: number) => Surface;
}

export interface Layout {
  road: Polyline;
  /** Leh to Khardung La */
  side: Side;
  /** Both roads as one line, through Leh. How far along it a place is (s) tells which road it is on: from 0 up it is the
   *  road to Pangong, below 0 the one to Khardung La. */
  line: Polyline;
  /** this line, and every road that branches off it */
  roads: Roads;
  /** the stream that runs over the road before Pangong */
  ford: Ford;
  river: Polyline;
  /** The Indus itself. (`river` is the line it was first given, straight on past Upshi to the south; the land is made round that,
   *  and what grows and lies by it is dealt out along it. From the bend on the river comes down its gorge instead, from the
   *  high plains in the east, and the valley straight on is a dry one: riverland.ts.) */
  indus: Polyline;
  lake: Polyline;
  lakeHalfWidth: number;
  lakeLevel: number;
  riverSide: number;
  places: Place[];
  hills: Record<string, Hill>;
  villages: Village[];
  /** where there are fields: round the villages, and on the flat land by the Indus */
  greens: Green[];
  sKm: (km: number) => number;
  sChangLa: number;
  /** the highway on up the Indus from Karu, and how far along it Upshi is, and the viewpoint on the way there (m) */
  upshi: { branch: Branch; at: number; view: number };
  /** the road over the Indus to Hemis: where the monastery comes in sight and the viewpoint above the river (m along it), and the
   *  two yards at its end, where you park and the court of the monastery itself */
  hemis: { branch: Branch; at: number; view: number; park: Yard; court: Yard };
  /** the trail from Spangmik to the top of the mountain above it: where the top is and the viewpoint over the lake (m along it),
   *  and the level yard up there */
  trail: { branch: Branch; at: number; view: number; yard: Yard };
  /** the road on from Upshi, up the Indus and over the high plains to the lake, where it comes out at the end of the main road:
   *  how far along the river it is by its side, the places on the way (m along it), and where the river's new line begins (s) */
  plains: { branch: Branch; leaves: number; chumathang: number; nyoma: number; tsagaLa: number; chushul: number; shore: number; bend: number };
  valleyWidth: (s: number) => number;
  /** how much of the tar is gone, 0..1: what is left is gravel. The wheels feel it, and road.ts draws it (s: along any road) */
  dirt: (s: number) => number;
  surface: (s: number) => Surface;
  bounds: { x0: number; z0: number; x1: number; z1: number };
  /** how far every point of the two roads over the passes was moved to open their hairpins: all x, then all z */
  bends: Float64Array[];
}

/** bends: those, if they are known already (landfile.ts): they take longer than all the rest */
export const buildLayout = (bends?: Float64Array[]) => atOnce(layOut(bends));
/** the same bit by bit (breath.ts) */
export function* layOut(bends?: Float64Array[]): Steps<Layout> {
  // --- road ---------------------------------------------------------------
  const pts = [...gpx.matchAll(/<trkpt lat="([\d.]+)" lon="([\d.]+)"><ele>(-?[\d.]+)<\/ele>/g)];
  const px: number[] = [], pz: number[] = [], pe: number[] = [];
  for (const m of pts) {
    const [x, z] = project(+m[1], +m[2]);
    px.push(x); pz.push(z); pe.push((+m[3] - E0) / V_SCALE);
  }
  const py = smoothSeries(pe, 1.6);
  yield;
  const fine = resampleSmooth(px, pz, py, 2);
  const opened = openHairpins(fine.x, fine.z, smoothSeries(fine.y, 6), 2, 27, bends?.[0]);
  // an even gradient: no crest or dip along the climb sharp enough to unsettle the jeep
  const road = new Polyline(opened.x, opened.z, smoothSeries(opened.y, 12), 24);
  yield;

  const sKm = (km: number) => Math.min(road.length, (km * 1000) / H_SCALE);
  const wp = (lat: number, lon: number) => {
    const [x, z] = project(lat, lon);
    let best = 0, bd = Infinity;
    for (let i = 0; i < road.n; i += 2) {
      const d = Math.hypot(road.x[i] - x, road.z[i] - z);
      if (d < bd) { bd = d; best = i; }
    }
    return road.s[best];
  };
  const sKaru = wp(33.925139, 77.734379);
  const sTangtse = wp(34.03015, 78.16773);
  let sChangLa = 0;
  for (let i = 0, top = -Infinity; i < road.n; i++) if (road.y[i] > top) { top = road.y[i]; sChangLa = road.s[i]; }
  const altAt = (s: number) => Math.round(toRealAlt(road.at(s)[1]) / 10) * 10;
  const fmt = (n: number) => n.toLocaleString('en-IN');

  // which side of the road a real place is on
  const sideOf = (lat: number, lon: number) => {
    const [x, z] = project(lat, lon);
    const out = { d: 0, s: 0, y: 0, i: 0, side: 1, tx: 1, tz: 0 };
    road.nearest(x, z, 4000, out);
    return out.side;
  };
  const hillSide = sideOf(34.0556, 77.6676); // Thiksey sits on the north bank
  const riverSide = -hillSide;

  // A point d metres off the road at s. side matches Polyline's Nearest.side:
  // +1 is along the normal (-tz, tx).
  const off = (s: number, side: number, d: number) => {
    const p = road.at(s);
    return { x: p[0] - p[4] * d * side, z: p[2] + p[3] * d * side, y: p[1] };
  };

  const sShey = sKm(15);
  const sThiksey = sKm(19.5);
  const sChemrey = sKaru + sKm(8);
  const sSakti = sKaru + sKm(12);
  const sDurbuk = sTangtse - sKm(9);
  const sLukung = road.length - sKm(13);

  // --- hills that carry buildings ----------------------------------------
  const lehBase = road.y[0];
  const palace = off(sKm(0.4), hillSide, 125);
  const stupa = off(sKm(1.2), riverSide, 135);
  const shey = off(sShey, hillSide, 78);
  const thiksey = off(sThiksey, hillSide, 92);
  const chemrey = off(sChemrey, riverSide, 85);
  const hills: Record<string, Hill> = {
    palace: { x: palace.x, z: palace.z, r: 62, h: 42, base: lehBase + 2 },
    stupa: { x: stupa.x, z: stupa.z, r: 55, h: 34, base: lehBase - 4 },
    shey: { x: shey.x, z: shey.z, r: 42, h: 22, base: shey.y + 1 },
    thiksey: { x: thiksey.x, z: thiksey.z, r: 60, h: 34, base: thiksey.y + 1 },
    chemrey: { x: chemrey.x, z: chemrey.z, r: 48, h: 30, base: chemrey.y + 2 },
  };

  // --- villages ------------------------------------------------------------
  const v = (name: string, s: number, side: number, offD: number, r: number, houses: number, green = true): Village => {
    const p = off(s, side, offD);
    return { name, x: p.x, z: p.z, r, houses, side, s, green };
  };
  const villages: Village[] = [
    v('Leh', sKm(0.6), riverSide, 45, 60, 34),
    v('Leh', sKm(2.2), hillSide, 40, 45, 18),
    v('Shey', sShey + 12, hillSide, 38, 34, 9),
    v('Thiksey', sThiksey + 20, hillSide, 40, 38, 12),
    v('Karu', sKaru, hillSide, 36, 45, 14),
    v('Sakti', sSakti, riverSide, 38, 50, 14),
    v('Durbuk', sDurbuk, hillSide, 34, 34, 7),
    v('Tangtse', sTangtse, riverSide, 36, 48, 13),
    v('Spangmik', road.length - 30, -riverSide, 34, 34, 8, false),
  ];

  // the fields run on from Shey past Thiksey almost to Karu, between the road and the river; and there are more below Chemrey
  const greens: Green[] = villages.filter((q) => q.green);
  for (const [s, side, d, r] of [[sKm(12.8), riverSide, 44, 30], [sShey, riverSide, 46, 38], [sKm(17.2), riverSide, 44, 36], [sThiksey, riverSide, 46, 40],
    [sKm(22), riverSide, 44, 34], [sKm(25.5), riverSide, 42, 28], [sChemrey - sKm(1), -riverSide, 40, 34], [sChemrey - sKm(2.2), riverSide, 42, 32]]) greens.push({ ...off(s, side, d), r, s });

  // --- Indus river: offset from the Leh -> Karu stretch ----------------------
  const noise = new Simplex2(77);
  const rStart = sKm(5), rEnd = sKaru - sKm(1);
  const rx: number[] = [], rz: number[] = [], ry: number[] = [];
  for (let s = rStart; s <= rEnd; s += 8) {
    const d = 88 + 22 * noise.noise(s * 0.004, 3.1);
    const p = off(s, riverSide, d);
    rx.push(p.x); rz.push(p.z); ry.push(p.y - 3.2);
  }
  // run the river out past both ends so it leaves the map
  const extend = (xs: number[], zs: number[], ys: number[], atStart: boolean, len: number, turn?: [number, number]) => {
    const n = xs.length;
    const [i0, i1] = atStart ? [5, 0] : [n - 6, n - 1];
    const dx = xs[i1] - xs[i0], dz = zs[i1] - zs[i0];
    const l = Math.hypot(dx, dz);
    let ux = dx / l, uz = dz / l, x = xs[i1], z = zs[i1];
    for (let k = 1; k <= len / 8; k++) {
      // swing round towards `turn` over the first 200 m or so
      if (turn) { ux += (turn[0] - ux) * 0.06; uz += (turn[1] - uz) * 0.06; const m = Math.hypot(ux, uz); ux /= m; uz /= m; }
      x += ux * 8; z += uz * 8;
      if (atStart) { xs.unshift(x); zs.unshift(z); ys.unshift(ys[0] - 0.04 * 8); }
      else { xs.push(x); zs.push(z); ys.push(ys[ys.length - 1] + 0.04 * 8); }
    }
  };
  extend(rx, rz, ry, true, 1600);
  // upstream of Karu the Indus comes from Upshi, to the south-east, while the road turns north-east for the pass
  extend(rx, rz, ry, false, 1700, [0.6, 0.8]);
  const rxs = smoothSeries(rx, 4), rzs = smoothSeries(rz, 4);
  // water only flows one way: the Indus runs from Karu (end) towards Leh (start)
  const rys = smoothSeries(ry, 6);
  for (let i = 1; i < rys.length; i++) rys[i] = Math.max(rys[i], rys[i - 1] + 0.01);
  const riverFine = resampleSmooth(rxs, rzs, rys, 4);
  const river = new Polyline(riverFine.x, riverFine.z, riverFine.y, 32);

  // --- Pangong Tso: a long basin beside the last stretch of road ------------
  const lakeSide = sideOf(33.935, 78.49);
  const lakeHalfWidth = 150;
  const lx: number[] = [], lz: number[] = [];
  for (let s = sLukung; s <= road.length; s += 10) {
    const p = off(s, lakeSide, 32 + lakeHalfWidth);
    lx.push(p.x); lz.push(p.z);
  }
  extend(lx, lz, lx.map(() => 0), false, 900);
  const lxs = smoothSeries(lx, 6), lzs = smoothSeries(lz, 6);
  const lakeFine = resampleSmooth(lxs, lzs, lxs.map(() => 0), 6);
  const lake = new Polyline(lakeFine.x, lakeFine.z, lakeFine.y, 32);
  const lakeLevel = (4225 - E0) / V_SCALE;

  // --- places shown as banners --------------------------------------------
  const P = (name: string, sub: string, s: number): Place => ({ name, sub, s });
  const places: Place[] = [
    P('Leh', `Jullay! · ${fmt(altAt(0))} m`, 0),
    P('Shey', `Old palace above the Indus · ${fmt(altAt(sShey))} m`, sShey - 40),
    P('Thiksey', `Monastery on the ridge · ${fmt(altAt(sThiksey))} m`, sThiksey - 50),
    P('Karu', `Turn off the Indus for Chang La · ${fmt(altAt(sKaru))} m`, sKaru - 40),
    P('Sakti', `Last fields before the climb · ${fmt(altAt(sSakti))} m`, sSakti - 40),
    P('Chang La', `${fmt(altAt(sChangLa))} m · the pass`, sChangLa - 60),
    P('Durbuk', `${fmt(altAt(sDurbuk))} m`, sDurbuk - 40),
    P('Tangtse', `${fmt(altAt(sTangtse))} m`, sTangtse - 40),
    P('Pangong Tso', `First sight of the lake · ${fmt(altAt(sLukung))} m`, sLukung - 20),
    P('Spangmik', `Where both roads to the lake meet · camps on the shore · ${fmt(altAt(road.length))} m`, road.length - 60),
  ];

  // --- valley width and road surface by stretch -----------------------------
  const wTable: [number, number][] = [
    [0, 130], [sKm(5), 190], [sKaru - sKm(4), 200], [sKaru + sKm(2), 120], [sSakti + sKm(2), 90],
    [sChangLa - sKm(14), 55], [sChangLa - sKm(3), 100], [sChangLa + sKm(4), 100], [sChangLa + sKm(14), 55],
    [sDurbuk, 80], [sTangtse, 110], [sLukung, 80], [road.length, 80],
  ];
  const valleyWidth = (s: number) => {
    for (let k = 1; k < wTable.length; k++) {
      if (s <= wTable[k][0]) {
        const [s0, w0] = wTable[k - 1], [s1, w1] = wTable[k];
        return lerp(w0, w1, smoothstep(0, 1, (s - s0) / Math.max(1, s1 - s0)));
      }
    }
    return wTable[wTable.length - 1][1];
  };
  // The road itself, stretch by stretch: from here on, how old it is, how broken, how much of it has worn down to gravel
  // in places, how often it has been mended, and what is left of its lines (middle, edges, yellow edges).
  //   the town's old street; the good highway up the Indus; an old hill road to Sakti; the broken climb, with no lines;
  //   the pass (gravel, below); the way down, much mended; Durbuk and Tangtse; the rough last valley; new tar by the lake
  const sTable: [number, number, number, number, number, number, number, number][] = [
    //                      age  broken gravel mended centre edge yellow
    [0,                     0.6, 0.34, 0.1, 0.8, 0.5, 0.4, 1],
    [sKm(4),                0.24, 0.07, 0, 0.18, 0.95, 0.85, 1],
    [sKaru + sKm(0.8),      0.66, 0.42, 0.35, 0.75, 0.42, 0, 0],
    [sSakti + sKm(1.5),     0.92, 0.85, 1, 0.55, 0, 0, 0],
    [sChangLa + sKm(8),     0.8, 0.7, 0.9, 0.95, 0, 0, 0],
    [sDurbuk - sKm(2),      0.5, 0.26, 0, 0.6, 0.62, 0.5, 0],
    [sTangtse + sKm(3),     0.78, 0.55, 0.6, 0.6, 0.2, 0, 0],
    [sLukung - sKm(3),      0, 0, 0, 0, 1, 1, 0],
  ];
  /** one column of the table: it changes over some metres, and the tar itself (its age) from one metre to the next */
  const column = (s: number, c: number, over: number) => {
    let k = sTable.length - 1;
    while (k > 0 && s < sTable[k][0]) k--;
    const next = sTable[k + 1], prev = sTable[k - 1], here = sTable[k][c];
    if (next && next[0] - s < over) return lerp((here + next[c]) / 2, here, (next[0] - s) / over);
    if (prev && s - sTable[k][0] < over) return lerp((here + prev[c]) / 2, here, (s - sTable[k][0]) / over);
    return here;
  };
  const surface = (s: number): Surface => {
    const w = ford.washed(s); // (the stream has broken the tar up and taken the lines with it)
    return {
      age: column(s, 1, 1), broken: Math.max(column(s, 2, 14), 0.9 * w), mended: column(s, 4, 6) * (1 - w), centre: column(s, 5, 4) * (1 - w), edge: column(s, 6, 4) * (1 - w), yellow: column(s, 7, 1),
    };
  };
  // 0 = tar, 1 = gravel: over the pass, and in patches where the road is bad
  const dirt = (s: number) => {
    const pass = 1 - smoothstep(sKm(6), sKm(16), Math.abs(s - sChangLa));
    const patch = smoothstep(0.35, 0.6, noise.noise(s * 0.012, 9.7));
    return Math.max(Math.min(1, pass * 0.9 + patch * 0.7 * column(s, 3, 14)), 0.8 * ford.washed(s));
  };

  yield;
  const [side, sideBends] = khardungLa(road, noise, bends?.[1]);
  // (the second in the list, by how far it is from Leh)
  places.splice(1, 0, P(side.name, `The high pass above Leh · ${fmt(Math.round(toRealAlt(side.road.at(side.sTop)[1]) / 10) * 10)} m`, 45 - side.sTop));
  yield;
  const S = side.road, back = (v: Float32Array, w: Float32Array) => [...v.slice(1).reverse(), ...w];
  const line = new Polyline(back(S.x, road.x), back(S.z, road.z), back(S.y, road.y), 24, -S.length);
  const roads = new Roads(line);
  yield;
  const ford = new Ford(road, lakeLevel);
  const upshi = toUpshi(roads, river, sKaru - 28);
  const sUpshi = upshi.branch.road.start + upshi.at;
  const hemis = toHemis(roads, sKaru - 50);
  yield;
  const trail = aboveSpangmik(roads, 5441);
  yield;
  const { indus, plains } = upTheIndus(roads, river, lake, upshi.branch);
  const up = (m: number) => plains.branch.road.start + m - 45, high = (m: number) => `${fmt(Math.round(toRealAlt(plains.branch.road.at(plains.branch.road.start + m)[1]) / 10) * 10)} m`;
  places.splice(places.findIndex((p) => p.name === 'Karu') + 1, 0,
    P('Hemis', 'The great monastery, hidden in its gorge', hemis.branch.road.start + hemis.at), P('Upshi', `Where the road to Manali leaves the Indus`, sUpshi - 45),
    P('Chumathang', 'In the gorge of the Indus', up(plains.chumathang)), P('Nyoma', `The high plains above the gorge · ${high(plains.nyoma)}`, up(plains.nyoma)),
    P('Tsaga La', `${high(plains.tsagaLa)} · the low pass to Chushul`, up(plains.tsagaLa)), P('Chushul', `The wide plain behind the lake · ${high(plains.chushul)}`, up(plains.chushul)));
  places.push(P('Spangmik Top', `The end of the trail, high above the lake · ${fmt(Math.round(toRealAlt(trail.yard.y) / 10) * 10)} m`, trail.branch.road.start + trail.at - 45));

  // --- map bounds -----------------------------------------------------------
  let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
  const grow = (x: number, z: number) => { x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z); };
  for (let i = 0; i < road.n; i += 10) grow(road.x[i], road.z[i]);
  for (let i = 0; i < lake.n; i += 10) grow(lake.x[i], lake.z[i]);
  const M = 650;
  const bounds = { x0: x0 - M, z0: z0 - M, x1: x1 + M, z1: z1 + M };

  return {
    road, side, line, roads, ford, river, indus, lake, lakeHalfWidth, lakeLevel, riverSide, places, hills, villages, greens,
    sKm, sChangLa, upshi, hemis, trail, plains, valleyWidth, bounds, bends: [opened.moved, sideBends],
    dirt: (s) => { const b = roads.on(s); return b ? b.dirt(s - b.road.start) : s < 0 ? side.dirt(-s) : dirt(s); },
    surface: (s) => { const b = roads.on(s); return b ? b.surface(s - b.road.start) : s < 0 ? side.surface(-s) : surface(s); },
  };
}

/** The road from Leh up to Khardung La, from its real line as far as the top of the pass (khardung.ts raises the land under it). */
function khardungLa(main: Polyline, noise: Simplex2, bends?: Float64Array): [Side, Float64Array] {
  const all = [...gpxKhardung.matchAll(/<trkpt lat="([\d.]+)" lon="([\d.]+)"><ele>(-?[\d.]+)<\/ele>/g)].map((m) => [...project(+m[1], +m[2]), (+m[3] - E0) / V_SCALE]);
  let top = 0;
  while (all[top + 1][2] > all[top][2] || all[top + 1][2] < 150) top++;
  // The Indus runs out of the map close to where the real pass would lie, 200 m under it. So the road swings round to the
  // east as it climbs, on to the hills.
  const [ox, oz] = all[0], px: number[] = [], pz: number[] = [], py: number[] = [];
  for (const [x, z, y] of all.slice(0, top + 1)) {
    const dx = x - ox, dz = z - oz, a = SWING * smoothstep(40, 420, Math.hypot(dx, dz)), c = Math.cos(a), s = Math.sin(a);
    px.push(ox + dx * c - dz * s); pz.push(oz + dx * s + dz * c); py.push(y);
  }
  const fine = resampleSmooth(px, pz, smoothSeries(py, 1.2), 2), opened = openHairpins(fine.x, fine.z, smoothSeries(fine.y, 6), 2, 30, bends);
  // it leaves the main road's beginning as if the two were one, and runs on level for a little past the top
  const n = opened.x.length, out = Math.hypot(opened.x[n - 1] - opened.x[n - 12], opened.z[n - 1] - opened.z[n - 12]);
  const cx: number[] = [], cz: number[] = [], cy: number[] = [], p = [0, 0, 0, 0, 0];
  for (const s of [36, 24, 12, 0]) { main.at(s, p); cx.push(p[0]); cy.push(p[1]); cz.push(p[2]); }
  for (let i = 24; i < n; i += i < n - 4 ? 3 : 1) { cx.push(opened.x[i]); cz.push(opened.z[i]); cy.push(opened.y[i]); }
  for (const d of [12, 24, PAST]) { cx.push(opened.x[n - 1] + ((opened.x[n - 1] - opened.x[n - 12]) / out) * d); cz.push(opened.z[n - 1] + ((opened.z[n - 1] - opened.z[n - 12]) / out) * d); cy.push(opened.y[n - 1]); }
  const line = resampleSmooth(cx, cz, cy, 2);
  let from = 0;
  for (let i = 1; i < 40; i++) if (Math.hypot(line.x[i] - main.x[0], line.z[i] - main.z[0]) < Math.hypot(line.x[from] - main.x[0], line.z[from] - main.z[0])) from = i;
  // an even climb, easier in the bends, that leaves on the main road's level and comes level over the top
  const x = [main.x[0], ...line.x.slice(from + 1)], z = [main.z[0], ...line.z.slice(from + 1)], m = x.length, rate: number[] = [];
  for (let i = 0; i < m; i++) {
    const a = Math.max(0, i - 4), b = Math.min(m - 1, i + 4);
    const h0 = Math.atan2(z[i] - z[a], x[i] - x[a]), h1 = Math.atan2(z[b] - z[i], x[b] - x[i]);
    const turn = Math.abs(((h1 - h0 + 3 * Math.PI) % (2 * Math.PI)) - Math.PI) / 8; // (radians to the metre)
    rate.push((1 - 0.25 * smoothstep(0.02, 0.07, turn)) * smoothstep(-14, 40, i * 2) * smoothstep(PAST - 4, PAST + 60, (m - 1 - i) * 2));
  }
  const even = smoothSeries(rate, 5), up = [0];
  for (let i = 1; i < m; i++) up.push(up[i - 1] + even[i]);
  const road = new Polyline(x, z, up.map((v) => main.y[0] + (v / up[m - 1]) * (KHARDUNG_TOP - main.y[0])), 24);
  const sTop = road.length - PAST;

  // Town street; a good hill road, most of it laid new, up to South Pullu; the last climb, always being mended, broken by
  // frost and water; gravel over the top
  //                      from  age  broken gravel mended centre edge
  const table: number[][] = [[0, 0.6, 0.34, 0.1, 0.8, 0.5, 0.4], [150, 0.3, 0.12, 0, 0.3, 0.8, 0.7], [sTop * 0.62, 0.72, 0.6, 0.55, 0.85, 0.12, 0], [sTop - 170, 0.85, 0.85, 1, 0.5, 0, 0]];
  const column = (s: number, c: number, over: number) => {
    let v = table[0][c];
    for (let k = 1; k < table.length; k++) v = lerp(v, table[k][c], smoothstep(table[k][0] - over, table[k][0] + over, s));
    return v;
  };
  return [{
    road, name: 'Khardung La', sTop,
    dirt: (s) => Math.min(1, 0.9 * smoothstep(sTop - 190, sTop - 60, s) + smoothstep(0.3, 0.55, noise.noise(s * 0.014, 31.7)) * 0.75 * column(s, 3, 14)),
    surface: (s) => ({ age: column(s, 1, 1), broken: column(s, 2, 14), mended: column(s, 4, 6), centre: column(s, 5, 4), edge: column(s, 6, 4), yellow: 1 }),
  }, opened.moved];
}

/** The highway goes straight on at Karu, where the road to Pangong turns off for the pass: up the right bank of the Indus, round
 *  the spurs that come down to the water and into the mouths of the valleys between them, as far as Upshi. */
function toUpshi(roads: Roads, river: Polyline, from: number): Layout['upshi'] {
  //                    along the river, how far from its middle, how high above it (m)
  const way: [number, number, number][] = [[2740, 64, 3.2], [2780, 52, 5.1], [2840, 38, 7.2], [2885, 36, 8], [2950, 49, 9.8], [3025, 37, 8.8], [3080, 47, 10.2], [3148, 37, 9.6], [3210, 50, 12], [3262, 43, 11.2]];
  const HOME = 3208, VIEW = 365, x: number[] = [], z: number[] = [], y: number[] = [], p = [0, 0, 0, 0, 0];
  for (const m of [-12, -6, 0, 6, 12, 18]) { roads.main.at(from + Math.min(0, m), p); x.push(p[0] + p[3] * Math.max(0, m)); z.push(p[2] + p[4] * Math.max(0, m)); y.push(p[1]); }
  for (let s = way[0][0], k = 0; s <= way[way.length - 1][0]; s += 6) {
    while (s > way[k + 1][0]) k++;
    const [a, d0, h0] = way[k], [b, d1, h1] = way[k + 1], t = smoothstep(0, 1, (s - a) / (b - a));
    river.at(s, p);
    x.push(p[0] + p[4] * lerp(d0, d1, t)); z.push(p[2] - p[3] * lerp(d0, d1, t)); y.push(p[1] + lerp(h0, h1, t));
  }
  const fine = resampleSmooth(x, z, y, 2), sx = smoothSeries(fine.x, 5), sz = smoothSeries(fine.z, 5), sy = smoothSeries(fine.y, 9);
  // (from the very place on the main road where it leaves, in line with it)
  roads.main.at(from, p);
  let i0 = 0;
  for (let i = 1; i < 30; i++) if (Math.hypot(sx[i] - p[0], sz[i] - p[2]) < Math.hypot(sx[i0] - p[0], sz[i0] - p[2])) i0 = i;
  const rx = [p[0], ...sx.slice(i0 + 1)], rz = [p[2], ...sz.slice(i0 + 1)], ry = [p[1], ...sy.slice(i0 + 1)];
  river.at(HOME, p);
  const home = new Polyline(rx, rz, ry), nr = { d: 0, s: 0, y: 0, i: 0, side: 1, tx: 1, tz: 0 };
  home.nearest(p[0], p[2], 90, nr);
  const at = nr.s, end = home.length;
  const branch = roads.add('Upshi', from, rx, rz, ry,
    () => 0,
    (m) => { const v = smoothstep(at - 60, at - 20, m); return { age: 0.24 + 0.3 * v, broken: 0.07 + 0.25 * v, mended: 0.18 + 0.4 * v, centre: 0.95 - 0.5 * v, edge: 0.85 - 0.6 * v, yellow: 1 }; },
    // (level ground for the bazaar either side, and more of it in the mouth of the valley behind; and a place to pull over on the way)
    (m, side) => lerp(6, side > 0 ? 12 : 13, smoothstep(at - 54, at - 34, m) * (1 - 0.4 * smoothstep(end - 8, end, m)))
      + (side > 0 ? 6.5 * (1 - smoothstep(13, 24, Math.abs(m - VIEW))) : 12 * smoothstep(at - 26, at + 4, m) * (1 - smoothstep(at + 12, at + 40, m))));
  return { branch, at, view: VIEW };
}

/** At the same crossroads the road to Hemis turns off to the right: over the Indus by a steel bridge, up the slope on its other
 *  side, and round the foot of a spur into the gorge where the monastery lies, out of sight from the highway. */
function toHemis(roads: Roads, from: number): Layout['hemis'] {
  //           (on the map: x, z and height)                                              the bridge
  const way = [[-998.5, 428, 10.9], [-1003, 436, 11], [-1012, 441, 11.2], [-1024, 442.5, 11.5], [-1044, 443.5, 12.2], [-1064, 444.5, 12.9], [-1086, 445.6, 13.4], [-1106, 446.6, 13.8],
    [-1117, 450, 14.8], [-1124, 459, 16.6], [-1126, 472, 18.7], [-1124, 492, 21.8], [-1121, 512, 24.9], [-1118, 532, 28], [-1115, 552, 31.1], [-1112, 570, 33.8], [-1111, 584, 35.8], [-1116, 596, 37.4], [-1126, 602, 38.6], [-1136, 604, 39], [-1140, 604.4, 39]];
  const x: number[] = [], z: number[] = [], y: number[] = [], p = [0, 0, 0, 0, 0];
  for (const m of [-12, -6, 0, 5]) { roads.main.at(from + m, p); x.push(p[0]); y.push(p[1]); z.push(p[2]); }
  for (const q of way) { x.push(q[0]); z.push(q[1]); y.push(q[2]); }
  const fine = resampleSmooth(x, z, y, 2), rx = smoothSeries(fine.x, 3).slice(6), rz = smoothSeries(fine.z, 3).slice(6), ry = smoothSeries(fine.y, 5).slice(6);
  roads.main.at(from, p);
  rx[0] = p[0]; ry[0] = p[1]; rz[0] = p[2];
  const line = new Polyline(rx, rz, ry), nr = { d: 0, s: 0, y: 0, i: 0, side: 1, tx: 1, tz: 0 }, along = (px: number, pz: number) => { line.nearest(px, pz, 60, nr); return nr.s; };
  const end = line.length, span: [number, number] = [along(-1064.5, 444.5), along(-1107, 446.6)], VIEW = along(-1121, 512), top = line.at(end)[1] - 0.14;
  const park: Yard = { x: -1138, z: 605, y: top, ry: Math.PI / 2, w: 28, d: 27 }, court: Yard = { x: -1171, z: 605, y: top + 1.2, ry: Math.PI / 2, w: 36, d: 40 };
  const branch = roads.add('Hemis', from, rx, rz, ry,
    (m) => smoothstep(end - 24, end - 5, m),
    (m) => { const v = smoothstep(span[1], span[1] + 40, m); return { age: 0.45 + 0.15 * v, broken: 0.2 + 0.2 * v, mended: 0.4 + 0.2 * v, centre: 0.7 - 0.5 * v, edge: 0.5 - 0.4 * v, yellow: 0 }; },
    // (a place to pull over above the river)
    (m, side) => 6 + (side < 0 ? 6.5 * (1 - smoothstep(13, 24, Math.abs(m - VIEW))) : 0), { span, yards: [park, court] });
  return { branch, at: along(-1113, 591), view: VIEW, park, court };
}

/** Just before the end of the road in Spangmik a trail turns off between the tents: up a dry stream's gully, and in long legs with
 *  tight bends between them to the top of the mountain behind the village. (There is no such trail in the real land; the
 *  mountain is the one that stood there already.) */
function aboveSpangmik(roads: Roads, from: number): Layout['trail'] {
  //           (each corner: x, z, how wide its bend is, and the height there: from the road, up the gully;
  const way = [[1640.3, 477.1, 9, 92.6], [1625, 484.3, 30, 92.5], [1600, 504, 40, 93.4], [1558, 537, 45, 101.7], [1492, 592, 30, 115], [1485, 627, 11, 120.1], [1505, 641, 11, 122.1],
    // over the end of the spur;
    [1513, 609, 18, 125], [1561, 587, 30, 129.1], [1596, 614, 30, 129.2], [1626, 635, 13, 129.1], [1596, 646, 11, 130.5], [1558, 613, 13, 136.6], [1532, 635, 14, 140.5], [1524, 670, 27, 145.1],
    // across the shaded side of the mountain and back;
    [1496, 703, 20, 149.6], [1417, 718, 11, 151.9], [1414, 740, 11, 153.4], [1478, 732, 39, 161.3], [1523, 730, 37, 167.6], [1567, 702, 20, 170.2], [1597, 714, 28, 170.3], [1647, 741, 22, 170.6], [1657, 765, 23, 172.9],
    // and again, higher up;
    [1648, 792, 13, 173.9], [1620, 794, 11, 175.2], [1637, 760, 15, 177.9], [1610, 749, 14, 181], [1569, 742, 17, 186.5], [1544, 758, 40, 189.6], [1488, 779, 41, 194.1], [1431, 796, 11, 194.1], [1429, 816, 11, 195.1],
    // along the ridge, with the lake below; to the top)
    [1447, 815, 21, 196.6], [1486, 804, 16, 202.1], [1522, 795, 21, 207.3], [1549, 793, 11, 210.1], [1545, 843, 45, 212.6], [1563, 877, 11, 217.4], [1550, 900, 11, 219], [1524, 855, 22, 225.2],
    // (nearly level round the nose of the ridge, where one can stop)
    [1520.3, 842.7, 9, 226.8], [1515, 825, 12, 227.4], [1500.3, 836.2, 9, 227.9], [1490, 844, 30, 229.7], [1452, 862, 34, 236.2], [1413, 874, 11, 241], [1423, 893, 11, 242.6], [1446, 890, 16, 245.3], [1456, 884, 30, 245.8], [1468, 884, 0, 246.1]];
  const p = roads.main.at(from), line = roundCorners([[p[0], p[2], 0, p[1]], ...way]), y = smoothSeries(line.y, 5);
  y[0] = p[1];
  const road = new Polyline(line.x, line.z, y), nr = { d: 0, s: 0, y: 0, i: 0, side: 1, tx: 1, tz: 0 }, end = road.length;
  road.nearest(1513, 834, 30, nr);
  const VIEW = nr.s, yard: Yard = { x: 1476, z: 887.5, y: road.at(end)[1] - 0.14, ry: 0, w: 40, d: 26 };
  const branch = roads.add('Spangmik Top', from, line.x, line.z, y,
    (m) => smoothstep(1, 12, m),
    () => ({ age: 0.8, broken: 0.75, mended: 0, centre: 0, edge: 0, yellow: 0 }),
    // (a place to pull over, outside the bend from which one sees the whole lake and all of Spangmik)
    (m, side) => 6 + (side > 0 ? 6.5 * (1 - smoothstep(13, 24, Math.abs(m - VIEW))) : 0), { yards: [yard], rough: true });
  branch.lies = new TrailGround(branch.road, yard);
  return { branch, at: end, view: VIEW, yard };
}

/** On from Upshi the road stays with the Indus: up its gorge, past the hot springs of Chumathang, and out on the high plains at
 *  Nyoma. There it leaves the river, goes over a low pass, Tsaga La, to Chushul, and along the shore of the lake to where the road
 *  over Chang La comes to its end. The places come in their real order; the land between them is much shorter than the real one,
 *  which would lie far outside the map. */
function upTheIndus(roads: Roads, river: Polyline, lake: Polyline, upshi: Branch): Pick<Layout, 'indus' | 'plains'> {
  const p = [0, 0, 0, 0, 0], nr = { d: 0, s: 0, y: 0, i: 0, side: 1, tx: 1, tz: 0 };
  // the river's new line, upstream: round the bend, up the gorge, and over the plains
  river.nearest(-497, 1322, 90, nr);
  const bend = nr.s;
  river.at(bend, p);
  const bed = roundCorners([[p[0], p[2], 0, 0], [p[0] + p[3] * 104, p[2] + p[4] * 104, 92, 0], [-262, 1492, 80, 0], [-128, 1432, 70, 0], [10, 1512, 75, 0], [128, 1568, 80, 0], [262, 1482, 75, 0], [392, 1446, 80, 0], [520, 1524, 70, 0],
    [660, 1592, 90, 0], [800, 1532, 90, 0], [930, 1498, 110, 0], [1080, 1562, 110, 0], [1240, 1604, 130, 0], [1390, 1584, 120, 0], [1530, 1628, 120, 0], [1640, 1712, 160, 0], [1760, 1960, 0, 0]]);
  const n0 = river.s.findIndex((s) => s > bend), x = [...river.x.slice(0, n0)], z = [...river.z.slice(0, n0)], y = [...river.y.slice(0, n0)];
  // (it falls fast in the gorge, and hardly at all on the plains)
  for (let i = 2; i < bed.x.length; i += 2) { const m = i * 2; x.push(bed.x[i]); z.push(bed.z[i]); y.push(p[1] + 0.026 * Math.min(m, 1150) + 0.004 * Math.max(0, m - 1150)); }
  const indus = new Polyline(x, z, smoothSeries(y, 8), 32);

  // The road. Beside the river first, on its left as you go up: how far along that from the bend, how far from its middle, how
  // high above it (m)
  const start = upshi.road.length, main = roads.main, end = main.length, rx: number[] = [], rz: number[] = [], ry: number[] = [];
  const put = (px: number, pz: number, py: number) => { rx.push(px); rz.push(pz); ry.push(py); };
  const by: [number, number, number][] = [[-330, 45, 10.6], [-240, 38, 8.6], [-150, 50, 9.4], [-60, 40, 8], [40, 38, 8.4], [150, 44, 10.5], [260, 37, 9], [380, 46, 8.2], [500, 38, 10.5], [610, 40, 12], [720, 36, 8.6], [830, 48, 7.2], [940, 38, 9.4],
    [1050, 38, 10.4], [1160, 46, 7.6], [1290, 40, 6.2], [1420, 58, 5], [1560, 74, 4.4], [1700, 80, 4], [1830, 84, 3.8]];
  for (const m of [0, 6, 12, 18]) { upshi.road.at(start, p); put(p[0] + p[3] * m, p[2] + p[4] * m, p[1]); }
  river.nearest(p[0], p[2], 120, nr);
  for (let m = nr.s - bend + 40, k = 0; m <= by[by.length - 1][0]; m += 6) {
    while (m > by[k + 1][0]) k++;
    const [a, d0, h0] = by[k], [b, d1, h1] = by[k + 1], f = smoothstep(0, 1, (m - a) / (b - a)), d = lerp(d0, d1, f);
    indus.at(bend + m, p);
    put(p[0] + p[4] * d, p[2] - p[3] * d, p[1] + lerp(h0, h1, f));
  }
  // up to the pass and down to Chushul, and round the end of the lake
  const over = roundCorners([[rx[rx.length - 1], rz[rz.length - 1], 0, ry[ry.length - 1]], [1590, 1510, 60, 88.4], [1655, 1452, 45, 92.5], [1735, 1470, 40, 98.5], [1792, 1406, 40, 105.5], [1872, 1420, 50, 112.5], [1938, 1456, 60, 118.6], [1996, 1440, 50, 119.4],
    [2050, 1392, 50, 114], [2130, 1414, 70, 106], [2225, 1398, 45, 97.5], [2236, 1330, 45, 93.4], [2168, 1258, 90, 91.5], [2128, 1196, 0, 90.4]]);
  for (let i = 4; i < over.x.length; i += 3) put(over.x[i], over.z[i], over.y[i]);
  // along the shore: so far along the lake's middle line, how far from the water, how high the road
  main.at(end, p);
  const q = [...p];
  lake.nearest(q[0], q[2], 400, nr);
  const home = nr.s, away = nr.d - 150, side = nr.side;
  lake.nearest(2128, 1196, 400, nr);
  const from = nr.s - home;
  const shore: [number, number, number][] = [[from - 30, nr.d - 150, 90.2], [from * 0.86, 44, 89.6], [from * 0.72, 28, 88.9], [from * 0.56, 47, 90.4], [from * 0.42, 30, 89.2], [from * 0.27, 42, 90.6], [from * 0.13, away + 3, 91], [24, away, q[1]]];
  for (let m = shore[0][0], k = 0; m >= 24; m -= 6) {
    while (m < shore[k + 1][0]) k++;
    const [a, d0, h0] = shore[k], [b, d1, h1] = shore[k + 1], f = smoothstep(0, 1, (m - a) / (b - a)), d = (150 + lerp(d0, d1, f)) * side;
    lake.at(home + m, p);
    put(p[0] - p[4] * d, p[2] + p[3] * d, lerp(h0, h1, f));
  }
  for (const m of [12, 6, 0]) put(q[0] + q[3] * m, q[2] + q[4] * m, q[1]);
  const fine = resampleSmooth(rx, rz, ry, 2), sx = smoothSeries(fine.x, 5), sz = smoothSeries(fine.z, 5), sy = smoothSeries(fine.y, 9), n = sx.length;
  // (it begins and ends in the very places where the others do, in line with them)
  upshi.road.at(start, p);
  for (let i = 0; i < 24; i++) for (const [at, i0, out] of [[p, i, 1], [q, n - 1 - i, 1]] as const) {
    const w = smoothstep(5, 23, i), m = i * 2 * out;
    sx[i0] = lerp(at[0] + at[3] * m, sx[i0], w); sz[i0] = lerp(at[2] + at[4] * m, sz[i0], w); sy[i0] = lerp(at[1], sy[i0], w);
  }
  const line = new Polyline(sx, sz, sy), along = (px: number, pz: number) => { line.nearest(px, pz, 160, nr); return nr.s; };
  const leaves = along(1590, 1510), tsagaLa = along(1968, 1450), chushul = along(2225, 1398), beach = along(2128, 1196);
  // Good tar up the river and over the plains, always being mended in the gorge; then the pass, where it gives out; gravel to
  // Chushul and on to the lake, with what is left of some old tar in it along the shore, and new tar from the first camps on
  //                      from  age  broken gravel mended centre edge
  const table: number[][] = [[0, 0.5, 0.3, 0, 0.55, 0.45, 0.25], [60, 0.42, 0.24, 0.1, 0.6, 0.7, 0.5], [along(930, 1450), 0.24, 0.08, 0, 0.2, 0.9, 0.8], [leaves + 120, 0.55, 0.4, 0.3, 0.6, 0.3, 0.1], [tsagaLa - 60, 0.85, 0.8, 1, 0.4, 0, 0],
    [beach + 120, 0.82, 0.75, 0.9, 0.5, 0, 0], [line.length - 330, 0.6, 0.4, 0.35, 0.6, 0.2, 0], [line.length - 60, 0, 0, 0, 0, 1, 1]];
  const column = (m: number, c: number, wide: number) => { let v = table[0][c]; for (let k = 1; k < table.length; k++) v = lerp(v, table[k][c], smoothstep(table[k][0] - wide, table[k][0] + wide, m)); return v; };
  const patch = new Simplex2(4660);
  const branch = roads.add('Pangong Tso', start, sx, sz, sy,
    (m) => Math.max(0.92 * smoothstep(tsagaLa - 150, tsagaLa - 60, m) * (1 - smoothstep(beach - 40, beach + 60, m)), smoothstep(0.1, 0.45, patch.noise(m * 0.013, 5.3)) * 0.85 * column(m, 3, 20)),
    (m) => ({ age: column(m, 1, 1), broken: column(m, 2, 14), mended: column(m, 4, 6), centre: column(m, 5, 4), edge: column(m, 6, 4), yellow: 1 - smoothstep(line.length - 62, line.length - 60, m) }),
    undefined, { to: end });
  return { indus, plains: { branch, leaves, chumathang: along(300, 1420), nyoma: along(1300, 1520), tsagaLa, chushul, shore: beach, bend } };
}

/** Straight legs with round bends between them, a point every 2 m. Each corner: x, z, how wide its bend is, and the height there. */
function roundCorners(way: number[][]) {
  const x: number[] = [], z: number[] = [], y: number[] = [], n = way.length;
  // (the line in small steps, and how far along each corner is)
  const fx: number[] = [], fz: number[] = [], fs: number[] = [], at = [0];
  const put = (px: number, pz: number) => { const k = fx.length; fs.push(k ? fs[k - 1] + Math.hypot(px - fx[k - 1], pz - fz[k - 1]) : 0); fx.push(px); fz.push(pz); };
  put(way[0][0], way[0][1]);
  for (let i = 1; i < n - 1; i++) {
    const [ax, az] = way[i - 1], [bx, bz, r] = way[i], [cx, cz] = way[i + 1];
    const h0 = Math.atan2(bz - az, bx - ax), h1 = Math.atan2(cz - bz, cx - bx), turn = Math.atan2(Math.sin(h1 - h0), Math.cos(h1 - h0)), back = r * Math.tan(Math.abs(turn) / 2);
    const steps = Math.max(1, Math.ceil((r * Math.abs(turn)) / 0.25)), step = (2 * r * Math.sin(Math.abs(turn) / steps / 2)), first = fs.length;
    let px = bx - Math.cos(h0) * back, pz = bz - Math.sin(h0) * back;
    put(px, pz);
    for (let k = 0; k < steps; k++) { const h = h0 + (turn * (k + 0.5)) / steps; put((px += Math.cos(h) * step), (pz += Math.sin(h) * step)); }
    at.push((fs[first] + fs[fs.length - 1]) / 2);
  }
  put(way[n - 1][0], way[n - 1][1]);
  const long = fs[fs.length - 1], m = Math.round(long / 2);
  at.push(long);
  for (let i = 0, k = 0, c = 0; i <= m; i++) {
    const s = (long * i) / m;
    while (k < fs.length - 2 && fs[k + 1] < s) k++;
    while (c < n - 2 && at[c + 1] < s) c++;
    const t = (s - fs[k]) / (fs[k + 1] - fs[k] || 1);
    x.push(lerp(fx[k], fx[k + 1], t)); z.push(lerp(fz[k], fz[k + 1], t)); y.push(lerp(way[c][3], way[c + 1][3], (s - at[c]) / (at[c + 1] - at[c])));
  }
  return { x, z, y };
}

/**
 * The real Chang La hairpins are 100-200 m apart; at 1:25 that puts the two legs of a
 * bend closer together than the road is wide, so they overlap with one leg 4 m above
 * the other. Relax the line until no two points are closer than they would be on a
 * circle of diameter `gap`: legs end up at least `gap` apart and every bend has a radius
 * the jeep can drive round. The shift is smoothed along the road, then resampled.
 */
function openHairpins(xs: number[], zs: number[], y: number[], spacing: number, gap: number, known?: Float64Array) {
  const n = xs.length, moved = known ?? shiftApart(xs, zs, spacing, gap);
  return { ...resampleSmooth(xs.map((v, i) => v + moved[i]), zs.map((v, i) => v + moved[n + i]), y, spacing), moved };
}
/** how far each point moves: all x, then all z */
function shiftApart(xs: number[], zs: number[], spacing: number, gap: number) {
  const n = xs.length, R = gap / 2, x = Float64Array.from(xs), z = Float64Array.from(zs);
  // the chord two points P apart along the road must at least have
  const need = (P: number) => (P >= Math.PI * R ? gap : 2 * R * Math.sin(P / (2 * R)));
  const ox = new Float64Array(n), oz = new Float64Array(n);
  const fx = new Float64Array(n), fz = new Float64Array(n), cnt = new Float64Array(n);
  const tmp = new Float64Array(n);
  const W = [0.06, 0.24, 0.4, 0.24, 0.06];
  // pairs that are, or could soon be, too close: found on a grid of the current positions
  let pi: number[] = [], pk: number[] = [], pr: number[] = [];
  const C = gap + 2, grid = new Map<number, number[]>();
  const buildPairs = () => {
    pi = []; pk = []; pr = [];
    grid.clear();
    for (let i = 0; i < n; i++) {
      const key = Math.floor((x[i] + ox[i]) / C) * 65536 + Math.floor((z[i] + oz[i]) / C);
      let l = grid.get(key);
      if (!l) grid.set(key, (l = []));
      l.push(i);
    }
    for (let i = 0; i < n; i++) {
      const xi = x[i] + ox[i], zi = z[i] + oz[i];
      const cx = Math.floor(xi / C), cz = Math.floor(zi / C);
      for (let gx = cx - 1; gx <= cx + 1; gx++) {
        for (let gz = cz - 1; gz <= cz + 1; gz++) {
          const l = grid.get(gx * 65536 + gz);
          if (!l) continue;
          for (const k of l) {
            if (k < i + 2) continue;
            const r = need((k - i) * spacing);
            const ex = x[k] + ox[k] - xi, ez = z[k] + oz[k] - zi;
            if (ex * ex + ez * ez < (r + 2) * (r + 2)) { pi.push(i); pk.push(k); pr.push(r); }
          }
        }
      }
    }
  };
  const smooth = (a: Float64Array) => {
    const end = (i: number) => {
      let v = 0;
      for (let k = -2; k <= 2; k++) v += a[Math.min(n - 1, Math.max(0, i + k))] * W[k + 2];
      tmp[i] = v;
    };
    for (let i = 0; i < Math.min(2, n); i++) { end(i); end(n - 1 - i); }
    // (written out: this runs thousands of times over the whole road, before anything can be seen)
    for (let i = 2; i < n - 2; i++) tmp[i] = a[i - 2] * 0.06 + a[i - 1] * 0.24 + a[i] * 0.4 + a[i + 1] * 0.24 + a[i + 2] * 0.06;
    a.set(tmp);
  };
  // bends tighter than the minimum radius relax towards the chord across them
  const K = 3, reach = K * spacing, sag = (reach * reach) / (2 * R * 0.92);
  const mx = new Float64Array(n), mz = new Float64Array(n);
  const unkink = () => {
    mx.fill(0); mz.fill(0);
    for (let i = K; i < n - K; i++) {
      const a = i - K, b = i + K;
      const ex = (x[a] + ox[a] + x[b] + ox[b]) / 2 - x[i] - ox[i], ez = (z[a] + oz[a] + z[b] + oz[b]) / 2 - z[i] - oz[i];
      if (ex * ex + ez * ez < sag * sag * 0.999) continue;
      const e = Math.hypot(ex, ez);
      if (e > sag) { const f = (1 - sag / e) * 0.5; mx[i] = ex * f; mz[i] = ez * f; }
    }
    smooth(mx); smooth(mz);
    for (let i = 0; i < n; i++) { ox[i] += mx[i]; oz[i] += mz[i]; }
  };
  for (let it = 0; it < 900; it++) {
    if (it % 10 === 0) buildPairs();
    fx.fill(0); fz.fill(0); cnt.fill(0);
    let worst = 0;
    for (let p = 0; p < pi.length; p++) {
      const i = pi[p], k = pk[p], r = pr[p];
      const dx = x[k] + ox[k] - x[i] - ox[i], dz = z[k] + oz[k] - z[i] - oz[i];
      if (dx * dx + dz * dz > r * r * 1.0001) continue;
      const d = Math.sqrt(dx * dx + dz * dz) || 1e-6;
      if (d >= r) continue;
      worst = Math.max(worst, r - d);
      const push = ((r - d) * 0.5) / d;
      fx[i] -= dx * push; fz[i] -= dz * push; cnt[i]++;
      fx[k] += dx * push; fz[k] += dz * push; cnt[k]++;
    }
    if (worst < 0.3) break;
    for (let i = 0; i < n; i++) if (cnt[i]) { ox[i] += (fx[i] / cnt[i]) * 1.7; oz[i] += (fz[i] / cnt[i]) * 1.7; }
    smooth(ox); smooth(oz);
    unkink(); unkink();
  }
  for (let k = 0; k < 60; k++) unkink();
  const moved = new Float64Array(n * 2);
  moved.set(ox); moved.set(oz, n);
  return moved;
}
