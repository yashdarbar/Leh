import type { Top } from './peaks';
import { breath } from './breath';

// The land as a file. To raise the mountains takes a phone half a minute, and they come out the same every time. So it is done
// once, when the site is built (vite.config.ts, bake.ts), and everybody else gets what came of it: every number exactly as it
// was worked out, to the last bit.
//
// Packed small: of each number only how far it is off a guess made from those before it (the slope goes on as it was), and of
// all those first the lowest bytes, then the next, so that the nothings lie together. Then gzip.

/** everything that raising the land leaves behind (terrain.ts) */
export interface Land {
  heights: Float32Array;
  /** how far the real ground is off that, on a grid twice as fine (carving.ts) */
  detail: Int8Array<ArrayBuffer>;
  patchOf: Int32Array;
  patchH: Float32Array<ArrayBuffer>;
  patchR: Float32Array<ArrayBuffer>;
  before: { heights: Float32Array; patchOf: Int32Array; patchH: Float32Array; beds: Float32Array };
  floors: Float32Array;
  far: Float32Array;
  /** where the valley from Upshi to the lake moved the ground (riverland.ts) */
  moved: Uint8Array<ArrayBuffer>;
  /** per grid point: how far the road, the rivers and the lake are */
  dRoad: Float32Array;
  dRiver: Float32Array;
  dLake: Float32Array;
  tops: Top[];
  crowns: { x: number; z: number; y: number; far: number[]; down: number[] }[];
}
/** the land, and how far the hairpins of the two roads over the passes were opened (layout.ts) */
export interface LandFile { land: Land; bends: Float64Array[] }

interface Head { nx: number; farNx: number; bends: number[]; moved: number; tops: Top[]; crowns: Land['crowns']; sizes: Record<string, number> }

const POINTS = 25; // of a patch of 2 m ground, 5 by 5
const one = new Float32Array(1), bits = new Int32Array(one.buffer);
const asBits = (a: Float32Array | Int32Array) => new Int32Array(a.buffer, a.byteOffset, a.length);
/** what the k-th number is most likely to be, as its bits */
type Guess = (k: number) => number;
const float = (v: number) => { one[0] = v; return bits[0]; };
const grid = (a: Float32Array, w: number): Guess => (k) => float(k % w ? (k < w ? a[k - 1] : a[k - 1] + a[k - w] - a[k - w - 1]) : k ? a[k - w] : 0);
const patch = (a: Float32Array): Guess => (k) => {
  const u = k % 5, v = ((k % POINTS) - u) / 5;
  return float(u && v ? a[k - 1] + a[k - 5] - a[k - 6] : u > 1 ? 2 * a[k - 1] - a[k - 2] : v > 1 ? 2 * a[k - 5] - a[k - 10] : u ? a[k - 1] : v ? a[k - 5] : k ? a[k - POINTS] : 0);
};
const like = (b: Float32Array): Guess => { const o = asBits(b); return (k) => o[k]; };
const plain: Guess = () => 0;
/** the patches' numbers: mostly each is the one after the last. -1 is no patch */
const count = (a: Int32Array): Guess => { let last = -1; return (k) => { if (k && a[k - 1] >= 0) last = a[k - 1]; return last + 1; }; };

/** the arrays, in the order they lie in the file, and how each is guessed */
const PARTS: [keyof Land | 'beforeH' | 'beforePatchH' | 'beds', (l: Land, h: Head) => [Float32Array | Int32Array, Guess]][] = [
  ['heights', (l, h) => [l.heights, grid(l.heights, h.nx)]],
  ['beforeH', (l) => [l.before.heights, like(l.heights)]],
  ['patchOf', (l) => [l.patchOf, count(l.patchOf)]],
  ['patchH', (l) => [l.patchH, patch(l.patchH)]],
  ['beforePatchH', (l) => [l.before.patchH, like(l.patchH)]],
  ['patchR', (l) => [l.patchR, patch(l.patchR)]],
  ['floors', (l) => [l.floors, plain]],
  ['beds', (l) => [l.before.beds, plain]],
  ['far', (l, h) => [l.far, grid(l.far, h.farNx)]],
  ['dRoad', (l, h) => [l.dRoad, grid(l.dRoad, h.nx)]],
  ['dRiver', (l, h) => [l.dRiver, grid(l.dRiver, h.nx)]],
  ['dLake', (l, h) => [l.dLake, grid(l.dLake, h.nx)]],
];

/** each of these bytes as how far it is off its neighbour (way 1), or back again, in place (-1) */
function ridden(a: Int8Array<ArrayBuffer>, w: number, way: 1 | -1) {
  const b = way > 0 ? a.slice() : a;
  for (let k = 0; k < a.length; k++) {
    const g = k % w ? (k < w ? a[k - 1] : (a[k - 1] + a[k - w]) >> 1) : k ? a[k - w] : 0;
    b[k] = way > 0 ? a[k] - g : a[k] + g;
  }
  return new Uint8Array(b.buffer);
}

export function pack({ land, bends }: LandFile, nx: number, farNx: number): Uint8Array {
  const head: Head = { nx, farNx, bends: bends.map((b) => b.length), moved: land.moved.length, tops: land.tops, crowns: land.crowns, sizes: {} };
  const out: Uint8Array[] = [];
  for (const [name, part] of PARTS) {
    const [a, guess] = part(land, head), v = asBits(a), n = v.length, bytes = new Uint8Array(n * 4);
    for (let k = 0; k < n; k++) {
      const d = (v[k] - guess(k)) | 0, z = (d << 1) ^ (d >> 31);
      for (let b = 0; b < 4; b++) bytes[b * n + k] = z >>> (b * 8);
    }
    head.sizes[name] = n;
    out.push(bytes);
  }
  out.push(land.moved, ridden(land.detail, 2 * nx - 1, 1), ...bends.map((b) => new Uint8Array(b.buffer, b.byteOffset, b.byteLength)));
  const text = new TextEncoder().encode(JSON.stringify(head)), all = new Uint8Array(4 + text.length + out.reduce((s, b) => s + b.length, 0));
  new DataView(all.buffer).setUint32(0, text.length, true);
  all.set(text, 4);
  let at = 4 + text.length;
  for (const b of out) { all.set(b, at); at += b.length; }
  return all;
}

export async function unpack(file: ArrayBuffer): Promise<LandFile> {
  const all = new Uint8Array(file), long = new DataView(file).getUint32(0, true), head = JSON.parse(new TextDecoder().decode(all.subarray(4, 4 + long))) as Head;
  const { sizes } = head, f = (name: string) => new Float32Array(sizes[name]);
  const land: Land = {
    heights: f('heights'), detail: new Int8Array((2 * head.nx - 1) * (2 * (sizes.heights / head.nx) - 1)), patchOf: new Int32Array(sizes.patchOf), patchH: f('patchH'), patchR: f('patchR'),
    before: { heights: f('beforeH'), patchOf: new Int32Array(sizes.patchOf), patchH: f('beforePatchH'), beds: f('beds') },
    floors: f('floors'), far: f('far'), moved: new Uint8Array(head.moved), dRoad: f('dRoad'), dRiver: f('dRiver'), dLake: f('dLake'), tops: head.tops, crowns: head.crowns,
  };
  let at = 4 + long;
  for (const [, part] of PARTS) {
    const [a, guess] = part(land, head), v = asBits(a), n = v.length, b = all.subarray(at, at + n * 4), n2 = n * 2, n3 = n * 3;
    for (let k = 0; k < n; k++) {
      const z = b[k] | (b[n + k] << 8) | (b[n2 + k] << 16) | (b[n3 + k] << 24);
      v[k] = ((z >>> 1) ^ -(z & 1)) + guess(k);
    }
    at += n * 4;
    await breath();
  }
  // (the patches that were there before are the first ones)
  const first = land.before.patchH.length / POINTS;
  land.before.patchOf.set(land.patchOf.map((p) => (p < first ? p : -1)));
  land.moved.set(all.subarray(at, (at += head.moved)));
  const fineNx = 2 * head.nx - 1;
  land.detail.set(all.subarray(at, (at += land.detail.length)));
  ridden(land.detail, fineNx, -1);
  await breath();
  const bends = head.bends.map((n) => new Float64Array(file.slice(at, (at += n * 8))));
  return { land, bends };
}

/** The land from the site. null if it isn't there, or this browser can't unpack it: then it has to be worked out here. */
export async function fetchLand(url: string): Promise<LandFile | null> {
  if (!url || typeof DecompressionStream === 'undefined') return null;
  try {
    const r = await fetch(url);
    if (!r.ok || !r.body) return null;
    return await unpack(await new Response(r.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer());
  } catch (e) {
    console.warn('The land did not arrive, so it is worked out here.', e);
    return null;
  }
}
