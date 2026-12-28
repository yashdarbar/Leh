// The two halls behind the great front at Hemis, as rooms: floor, walls, painted pillars, the raised middle that the light
// falls into, rows of low seats, thrones, the golden Buddha, lamps, books, drums. Each in a frame of its own: the doorway's
// middle at x 0, the floor at y 0, the way out along +z. halls.ts puts them where they belong and opens their doors.
//
// After the real ones (sahapedia.org and the pictures travellers took before that was forbidden): in the middle temple a
// gilded Shakyamuni with blue hair, a lacquered throne right before him, stupas, the old masters, books along the right wall,
// a middle that rises through two storeys with a gallery round it; in the great assembly hall the thrones at the end, the
// glazed cupboard of the masters across from the door, a great thangka hanging from the rafters, the fierce protectors on the
// wall with the door. Both are smaller here than there (the building is only 12 m deep), so there are fewer pillars and seats.
import * as THREE from 'three';
import { mulberry32 } from './noise';
import { spot, type Picture } from './paintings';
import { buddha, master, skin, features, type Figure } from './sculpt';
import { I } from './hallmat';
import type { Box, Lamp, Opening } from './hallbake';

type V = [number, number, number];
const H = Math.PI / 2;
const RED = 0x7a2219, DARK = 0x4a1712, WOOD = 0x5a3320, BLUE = 0x24488c, GREEN = 0x2f7350, YELLOW = 0xd8a23a, GILT = 0xe0a640, WHITE = 0xe9dfca, OCHRE = 0xbf8f4e, BRASS = 0xd9a552, STICKS = 0xb08a58;

/** Everything that is in a room, as one heap of triangles; and what of it stands in the way of the light and of feet */
export class Room {
  pos: number[] = []; nor: number[] = []; col: number[] = []; uv: number[] = []; kind: number[] = []; free: number[] = []; idx: number[] = [];
  /** for the light (hallbake.ts) */
  boxes: Box[] = []; openings: Opening[] = []; lamps: Lamp[] = [];
  /** for whoever walks here: middle x, middle z, width, depth; as high as a man */
  solid: [number, number, number, number][] = [];
  flames: number[] = [];
  private M = new THREE.Matrix4();
  private c = new THREE.Color();
  readonly rnd: () => number;
  constructor(readonly lo: THREE.Vector3, readonly hi: THREE.Vector3, readonly door: { x: number; w: number; h: number; z: number }, readonly low: boolean, seed: number) { this.rnd = mulberry32(seed); }

  /** what fn builds: moved, turned (about y) and made bigger or smaller */
  at(x: number, y: number, z: number, ry: number, fn: () => void, s = 1) {
    const was = this.M;
    this.M = was.clone().multiply(new THREE.Matrix4().makeRotationY(ry).scale(new THREE.Vector3(s, s, s)).setPosition(x, y, z));
    fn();
    this.M = was;
  }
  private point(x: number, y: number, z: number) { return new THREE.Vector3(x, y, z).applyMatrix4(this.M); }
  private turn(x: number, y: number, z: number) { return new THREE.Vector3(x, y, z).transformDirection(this.M); }
  private vertex(p: V, n: V, u: number, v: number, kind: number, free = -1) {
    const a = this.point(...p), b = this.turn(...n);
    this.pos.push(a.x, a.y, a.z); this.nor.push(b.x, b.y, b.z); this.col.push(this.c.r, this.c.g, this.c.b); this.uv.push(u, v); this.kind.push(kind); this.free.push(free);
    return this.pos.length / 3 - 1;
  }

  /** a flat piece from corner o along u and v; its front is u x v. pic: a picture on it (win: only this part of the picture;
   *  without one, win is given on as it is). cell: how far apart its points are, for the dark in the corners */
  sheet(o: V, u: V, v: V, color: number, kind: number, pic?: Picture | null, win: [number, number, number, number] = [0, 0, 1, 1], cell = 0.8) {
    const lu = Math.hypot(...u), lv = Math.hypot(...v), nu = Math.max(1, Math.ceil(lu / cell)), nv = Math.max(1, Math.ceil(lv / cell));
    const n: V = [(u[1] * v[2] - u[2] * v[1]) / (lu * lv), (u[2] * v[0] - u[0] * v[2]) / (lu * lv), (u[0] * v[1] - u[1] * v[0]) / (lu * lv)], r = pic ? spot(pic) : [0, 0, 1, 1];
    this.c.setHex(color);
    const first = this.pos.length / 3;
    for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) {
      const a = i / nu, b = j / nv, s = win[0] + (win[2] - win[0]) * a, t = win[1] + (win[3] - win[1]) * b;
      this.vertex([o[0] + u[0] * a + v[0] * b, o[1] + u[1] * a + v[1] * b, o[2] + u[2] * a + v[2] * b], n, r[0] + (r[2] - r[0]) * s, r[1] + (r[3] - r[1]) * t, kind);
    }
    for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const k = first + i + j * (nu + 1); this.idx.push(k, k + 1, k + nu + 2, k, k + nu + 2, k + nu + 1); }
  }
  /** a picture again and again along u, n times (its own shape kept if n is left out) */
  tile(o: V, u: V, v: V, pic: Picture, shape: number, n = Math.max(1, Math.round(Math.hypot(...u) / (Math.hypot(...v) * shape))), color = 0xffffff, kind: number = I.picture) {
    for (let k = 0; k < n; k++) this.sheet([o[0] + (u[0] * k) / n, o[1] + (u[1] * k) / n, o[2] + (u[2] * k) / n], [u[0] / n, u[1] / n, u[2] / n], v, color, kind, pic, undefined, 0.55);
  }

  /** a block, from corner to corner. on: the faces with a picture (x, X, y, Y, z, Z: capitals the far side), and how often */
  box(x0: number, x1: number, y0: number, y1: number, z0: number, z1: number, color: number, kind: number, on: { [face: string]: [Picture, number] } = {}, skip = '') {
    const w = x1 - x0, h = y1 - y0, d = z1 - z0, faces: [string, V, V, V][] = [
      ['X', [x1, y0, z1], [0, 0, -d], [0, h, 0]], ['x', [x0, y0, z0], [0, 0, d], [0, h, 0]], ['Y', [x0, y1, z1], [w, 0, 0], [0, 0, -d]],
      ['y', [x0, y0, z0], [w, 0, 0], [0, 0, d]], ['Z', [x0, y0, z1], [w, 0, 0], [0, h, 0]], ['z', [x1, y0, z0], [-w, 0, 0], [0, h, 0]],
    ];
    for (const [f, o, u, v] of faces) {
      if (skip.includes(f)) continue;
      const p = on[f];
      if (p) this.tile(o, u, v, p[0], 1, p[1]); else this.sheet(o, u, v, color, kind);
    }
  }
  /** the same by its middle and its foot */
  put(x: number, y: number, z: number, w: number, h: number, d: number, color: number, kind: number, on?: { [face: string]: [Picture, number] }, skip?: string) { this.box(x - w / 2, x + w / 2, y, y + h, z - d / 2, z + d / 2, color, kind, on, skip); }

  /** turned on a lathe: how far out at which height, n round. bend: how a cloth's folds are counted round it (m) */
  lathe(x: number, y: number, z: number, line: [number, number][], color: number, kind: number, n = 10, cut = 0) {
    this.c.setHex(color);
    const first = this.pos.length / 3, m = line.length;
    line.forEach(([r, h], j) => {
      const a = line[Math.max(0, j - 1)], b = line[Math.min(m - 1, j + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
      for (let i = 0; i <= n; i++) {
        const t = ((i % n) / n) * Math.PI * 2 + (n === 4 ? Math.PI / 4 : 0), c = Math.cos(t), s = Math.sin(t), q = r * (cut && i % 2 ? 1 - cut : 1);
        this.vertex([x + c * q, y + h, z + s * q], [(c * (b[1] - a[1])) / l, -(b[0] - a[0]) / l, (s * (b[1] - a[1])) / l], kind === I.pleats ? (i / n) * Math.PI * 2 * r + 0.01 : 0, 0, kind);
      }
    });
    for (let j = 0; j + 1 < m; j++) for (let i = 0; i < n; i++) { const k = first + i + j * (n + 1); this.idx.push(k, k + n + 1, k + 1, k + 1, k + n + 1, k + n + 2); }
  }
  /** a board sawn to a shape (x, y corners, counter-clockwise), d thick about z, a picture over its two faces */
  board(line: [number, number][], d: number, color: number, kind: number, pic?: Picture, faceKind: number = I.picture) {
    const xs = line.map((p) => p[0]), ys = line.map((p) => p[1]), x0 = Math.min(...xs), y0 = Math.min(...ys), w = Math.max(...xs) - x0, h = Math.max(...ys) - y0;
    const tris = THREE.ShapeUtils.triangulateShape(line.map(([x, y]) => new THREE.Vector2(x, y)), []), r = pic ? spot(pic) : [0, 0, 0, 0];
    for (const e of [1, -1]) {
      this.c.setHex(pic ? 0xffffff : color);
      const first = this.pos.length / 3;
      for (const [x, y] of line) this.vertex([x, y, (e * d) / 2], [0, 0, e], r[0] + ((r[2] - r[0]) * (x - x0)) / w, r[1] + ((r[3] - r[1]) * (y - y0)) / h, pic ? faceKind : kind);
      for (const [a, b, c] of tris) this.idx.push(first + a, first + (e > 0 ? b : c), first + (e > 0 ? c : b));
    }
    for (let k = 0; k < line.length; k++) { const [ax, ay] = line[k], [bx, by] = line[(k + 1) % line.length]; this.sheet([ax, ay, d / 2], [0, 0, -d], [bx - ax, by - ay, 0], color, kind); }
  }
  /** a figure (sculpt.ts) in its skin, at x y z of the hall, looking out of it, s times its size */
  *figure(g: THREE.BufferGeometry, x: number, y: number, z: number, s = 1): Generator<void> {
    const p = g.attributes.position.array, n = g.attributes.normal.array, c = g.attributes.color.array, k = g.attributes.aKind.array, f = g.attributes.aFree.array, first = this.pos.length / 3, ix = g.index!.array;
    for (let i = 0; i < k.length; i++) {
      const j = i * 3;
      this.pos.push(x + p[j] * s, y + p[j + 1] * s, z + p[j + 2] * s); this.nor.push(n[j], n[j + 1], n[j + 2]); this.col.push(c[j], c[j + 1], c[j + 2]); this.uv.push(0, 0); this.kind.push(k[i]); this.free.push(f[i]);
      if (i % 4000 === 3999) yield;
    }
    yield;
    for (let i = 0; i < ix.length; i++) this.idx.push(first + ix[i]);
    yield;
  }

  /** something stands here: the light can't go through it (shade), nor can you (feet) */
  stands(x0: number, x1: number, y0: number, y1: number, z0: number, z1: number, { shade = true, feet = true } = {}) {
    const a = this.point(x0, y0, z0), b = this.point(x1, y1, z1), lo = a.clone().min(b), hi = a.clone().max(b);
    if (shade) this.boxes.push([lo.x, lo.y, lo.z, hi.x, hi.y, hi.z]);
    if (feet) this.solid.push([(lo.x + hi.x) / 2, (lo.z + hi.z) / 2, hi.x - lo.x, hi.z - lo.z]);
  }
  /** a butter lamp: a brass cup on a foot, full of butter, and its flame. k: what it gives to the room's light (0: it is counted with another) */
  lamp(x: number, y: number, z: number, s = 0.075, k = 0) {
    this.lathe(x, y, z, [[0, 0], [0.48, 0], [0.42, 0.12], [0.13, 0.3], [0.15, 0.55], [0.5, 0.75], [0.62, 1], [0.55, 1]].map(([r, h]) => [r * s, h * s * 1.25]), BRASS, I.brass, 8);
    this.lathe(x, y, z, [[0.56 * s, 1.18 * s], [0, 1.2 * s]], 0xe8c878, I.paint, 8);
    const p = this.point(x, y + s * 1.25 + 0.02, z);
    this.flames.push(p.x, p.y, p.z);
    if (k) this.lamps.push({ at: this.point(x, y + s * 1.25 + 0.09, z), k });
  }
}

// --- what both halls are built of ------------------------------------------------------------------------------
/** heights: the dark red foot of the walls, the paintings up to here, the ceiling along the sides, the one over the middle */
const FOOT = 1.0, TOP = 3.6, CEIL = 4.2, SKY = 7.9;

/** a wall from o along u (its front is u x up), with its bands. what: the paintings on it, each with its share of the length and the part of the picture */
function wall(R: Room, o: V, u: V, what: [Picture, number, number, number][]) {
  const l = Math.hypot(...u), e: V = [u[0] / l, 0, u[2] / l], n: V = [-e[2], 0, e[0]], on = (a: number, y: number, d = 0): V => [o[0] + e[0] * a + n[0] * d, y, o[2] + e[2] * a + n[2] * d];
  R.sheet(on(0, 0), u, [0, FOOT, 0], 0x5c1c15, I.paint, null, undefined, 0.45);
  [0xc9962f, 0x2c6848, 0x234a8a].forEach((c, k) => R.sheet(on(0, FOOT + k * 0.045), u, [0, 0.045, 0], c, I.paint, null, undefined, 0.8));
  const total = what.reduce((s, w) => s + w[1], 0), y = FOOT + 0.135;
  let a = 0;
  for (const [pic, share, w0, w1] of what) { const w = (l * share) / total; R.sheet(on(a, y), [e[0] * w, 0, e[2] * w], [0, TOP - y, 0], 0xe6dccb, I.picture, pic, [w0, 0, w1, 1], 0.45); a += w; }
  // over them a frieze of pleated cloth in three layers, and the wall up to the ceiling
  R.sheet(on(0, TOP - 0.02), u, [0, CEIL - TOP + 0.02, 0], 0x6a2018, I.paint, null, undefined, 0.8);
  ([[TOP + 0.33, 0.2, 0.05, 0x9a241b], [TOP + 0.17, 0.2, 0.04, 0x24488c], [TOP + 0.02, 0.19, 0.03, 0xcf9a35]] as const).forEach(([h, high, d, c]) => R.sheet(on(0, h, d), u, [0, high, 0], c, I.pleats, null, [0, 0, 0, 0], 0.8));
  R.sheet(on(0, TOP + 0.5, 0.06), u, [0, 0.09, 0], YELLOW, I.cloth);
}

/** a painted pillar with its two brackets, under a beam that runs along z */
function pillar(R: Room, x: number, z: number, high = CEIL) {
  const top = high - 0.34;
  R.at(x, 0, z, 0, () => {
    R.lathe(0, 0, 0, [[0.25, 0], [0.25, 0.1], [0.2, 0.14], [0.2, 0.18]], 0x8c8379, I.paint, 4);
    // (eight-sided, and every other edge cut in: bundled out of several, as they are there)
    R.lathe(0, 0, 0, [[0.155, 0.16], [0.15, 1.2], [0.125, top - 0.52]], 0x8a2a1c, I.wood, 16, 0.13);
    for (const [y, r, c] of [[1.42, 0.158, YELLOW], [1.36, 0.156, BLUE], [top - 0.86, 0.142, GREEN], [top - 0.8, 0.144, YELLOW]] as const) R.lathe(0, y, 0, [[r, 0], [r, 0.055]], c, I.paint, 16, 0.08);
    // the cloth that hangs from it: strips of silk, one over the other
    for (let k = 0; k < 4; k++) R.lathe(0, top - 1.02 - k * 0.26, 0, [[0.2 - k * 0.004, 0], [0.17, 0.3]], [0xa8281c, BLUE, YELLOW, GREEN][k], I.pleats, 14);
    R.lathe(0, 0, 0, [[0.13, top - 0.54], [0.2, top - 0.46], [0.2, top - 0.4], [0.15, top - 0.36]], GILT, I.paint, 12);
    R.at(0, 0, 0, H, () => {
      const arm = (w: number, h: number): [number, number][] => [[-0.13, 0], [0.13, 0], [0.2, h * 0.3], [w * 0.62, h * 0.38], [w * 0.75, h * 0.62], [w, h * 0.72], [w, h], [-w, h], [-w, h * 0.72], [-w * 0.75, h * 0.62], [-w * 0.62, h * 0.38], [-0.2, h * 0.3]];
      R.at(0, top - 0.38, 0, 0, () => R.board(arm(0.36, 0.16), 0.25, GREEN, I.paint, 'bracket'));
      R.at(0, top - 0.24, 0, 0, () => R.board(arm(0.78, 0.25), 0.23, BLUE, I.paint, 'bracket'));
    });
    R.stands(-0.15, 0.15, 0, top, -0.15, 0.15);
  });
}
/** a painted beam from x0 to x1 (along x), under the ceiling */
const beam = (R: Room, x0: number, x1: number, z: number, high = CEIL) => { const n = Math.max(1, Math.round((x1 - x0) / 2.7)); R.box(x0, x1, high - 0.34, high, z - 0.13, z + 0.13, 0x6d1f18, I.wood, { z: ['beam', n], Z: ['beam', n] }, 'Y'); };

/** a ceiling of willow sticks on joists, seen from below; the joists run along z */
function ceiling(R: Room, x0: number, x1: number, z0: number, z1: number, y: number, along = 0) {
  R.sheet([x0, y, z0], [x1 - x0, 0, 0], [0, 0, z1 - z0], STICKS, I.sticks, null, [along, 0, along, 0], 0.7);
  const cell = 0.62;
  if (along) { for (let k = Math.ceil(z0 / cell - 0.5); (k + 0.5) * cell < z1 - 0.05; k++) if ((k + 0.5) * cell > z0 + 0.05) R.put((x0 + x1) / 2, y - 0.12, (k + 0.5) * cell, x1 - x0, 0.12, 0.1, WOOD, I.wood, {}, 'YxX'); }
  else for (let k = Math.ceil(x0 / cell - 0.5); (k + 0.5) * cell < x1 - 0.05; k++) if ((k + 0.5) * cell > x0 + 0.05) R.put((k + 0.5) * cell, y - 0.12, (z0 + z1) / 2, 0.1, 0.12, z1 - z0, WOOD, I.wood, {}, 'YzZ');
}

/** The raised middle, from x0 to x1 and z0 to z1: its walls over the beams, painted below, a gallery with a railing, openings
 *  for the light over that. closed: the side at z0 is a wall of the building (no openings, no gallery there) */
function lantern(R: Room, x0: number, x1: number, z0: number, z1: number, along: number, closed: boolean) {
  const LEDGE = 5.25, LOW = 5.85, HIGH = 7.15, w = x1 - x0, d = z1 - z0;
  const side = (o: V, u: V, light: boolean) => {
    const l = Math.hypot(...u), e: V = [u[0] / l, 0, u[2] / l], n: V = [-e[2], 0, e[0]], on = (a: number, y: number, k = 0): V => [o[0] + e[0] * a + n[0] * k, y, o[2] + e[2] * a + n[2] * k];
    const m = Math.max(1, Math.round(l / 2.4));
    for (let k = 0; k < m; k++) R.sheet(on((k * l) / m, CEIL), [(u[0]) / m, 0, u[2] / m], [0, 0.85, 0], 0xe6dccb, I.picture, 'thousand', [0, 4 / 6, 1, 1], 0.6);
    R.sheet(on(0, CEIL + 0.85), u, [0, 0.14, 0], YELLOW, I.paint);
    if (!light) { R.sheet(on(0, CEIL + 0.99), u, [0, SKY - CEIL - 0.99, 0], 0x9c3a26, I.paint, null, undefined, 0.6); return; }
    R.sheet(on(0, CEIL + 0.99), u, [0, LOW - CEIL - 0.99, 0], OCHRE, I.paint, null, undefined, 0.6);
    R.sheet(on(0, HIGH), u, [0, SKY - HIGH, 0], OCHRE, I.paint, null, undefined, 0.6);
    // the openings: white cloth or paper over a lattice, so that you see the day in them, not the sky
    const edge = 0.35, len = l - edge * 2, c = Math.max(2, Math.round(len / 0.72));
    for (const a of [0, l - edge]) R.sheet(on(a, LOW), [e[0] * edge, 0, e[2] * edge], [0, HIGH - LOW, 0], OCHRE, I.paint);
    R.sheet(on(edge, LOW, -0.08), [e[0] * len, 0, e[2] * len], [0, HIGH - LOW, 0], WHITE, I.day);
    R.openings.push({ at: new THREE.Vector3(...on(edge, LOW)), u: new THREE.Vector3(e[0] * len, 0, e[2] * len), v: new THREE.Vector3(0, HIGH - LOW, 0), nu: Math.max(2, Math.round(len / 1.6)), nv: 1, k: 1, sky: true });
    const post = (a: number, y: number, long: number, high: number, k = 0.05) => R.at(...on(a, y), Math.atan2(-e[2], e[0]), () => R.box(-long / 2, long / 2, 0, high, -0.09, k, RED, I.wood));
    for (let k = 0; k <= c; k++) post(edge + (k / c) * len, LOW, k % c ? 0.06 : 0.12, HIGH - LOW);
    for (const y of [LOW - 0.05, (LOW + HIGH) / 2, HIGH - 0.05]) post(l / 2, y, len + 0.1, y > LOW + 0.1 && y < HIGH - 0.1 ? 0.05 : 0.1);
    // the gallery: a ledge you could walk on, its railing, cloth hung from its edge
    post(l / 2, LEDGE - 0.12, l, 0.12, 0.42);
    R.sheet(on(0, LEDGE - 0.36, 0.43), u, [0, 0.26, 0], 0x9a241b, I.pleats, null, [0, 0, 0, 0]);
    R.sheet(on(0, LEDGE - 0.12, 0.435), u, [0, 0.13, 0], YELLOW, I.paint);
    const rail = (a: number, y: number, long: number, high: number) => R.at(...on(a, y, 0.38), Math.atan2(-e[2], e[0]), () => R.box(-long / 2, long / 2, 0, high, -0.022, 0.022, RED, I.wood));
    for (const y of [0.14, 0.52]) rail(l / 2, LEDGE + y, l - 0.76, 0.05);
    for (let k = 0, q = Math.round((l - 0.76) / (R.low ? 0.5 : 0.24)); k <= q; k++) rail(0.38 + (k / q) * (l - 0.76), LEDGE, 0.035, 0.52);
  };
  side([x0, 0, z1], [0, 0, -d], true); // (looks to +x)
  side([x1, 0, z0], [0, 0, d], true);
  side([x1, 0, z1], [-w, 0, 0], true);
  side([x0, 0, z0], [w, 0, 0], !closed);
  ceiling(R, x0, x1, z0, z1, SKY, along);
  // the roof round it
  const { lo, hi } = R, t = { feet: false };
  if (x0 > lo.x) R.stands(lo.x, x0, CEIL, SKY, lo.z, hi.z, t);
  if (x1 < hi.x) R.stands(x1, hi.x, CEIL, SKY, lo.z, hi.z, t);
  if (z0 > lo.z) R.stands(x0, x1, CEIL, SKY, lo.z, z0, t);
  if (z1 < hi.z) R.stands(x0, x1, CEIL, SKY, z1, hi.z, t);
}

/** A row of low seats along z, from z0 to z1, facing -x: a long narrow table at x, and behind it the bench with its rugs. */
function row(R: Room, x: number, z0: number, z1: number, back = 0.7) {
  const l = z1 - z0, n = Math.max(1, Math.round(l / 1.5)), m = Math.round(l / 0.75);
  // the table: red, its front carved and painted, gilt along the edge
  R.box(x, x + 0.33, 0.06, 0.4, z0, z1, RED, I.wood, { x: ['bracket', Math.round(l / 0.6)] });
  R.box(x - 0.03, x + 0.36, 0.4, 0.445, z0 - 0.03, z1 + 0.03, 0x8a2a1c, I.wood);
  R.box(x - 0.035, x - 0.028, 0.405, 0.44, z0 - 0.03, z1 + 0.03, GILT, I.gold);
  // the bench
  const s = x + 0.4;
  R.box(s, s + back, 0, 0.14, z0, z1, DARK, I.wood);
  R.box(s + 0.02, s + back - 0.02, 0.14, 0.27, z0 + 0.02, z1 - 0.02, 0x6d1c18, I.cloth);
  for (let k = 0; k < n; k++) { const a = z0 + 0.03 + (k / n) * (l - 0.06), w = (l - 0.06) / n - 0.03, r = (k + Math.round(x * 3)) % 2 ? 'rug0' : 'rug1'; R.sheet([s, 0.285, a], [0, 0, w], [back, 0, 0], 0xe8dccb, I.picture, r, undefined, 0.4); R.sheet([s - 0.004, 0.13, a], [0, 0, w], [0.004, 0.155, 0], 0xb0a08c, I.picture, r, [0, 0, 1, 0.16]); }
  // on the table: the books they read from, a cup here, a bell there; on the bench a folded cloak
  for (let k = 0; k < m; k++) {
    const z = z0 + ((k + 0.5) / m) * l, q = R.rnd(), t = 0.445;
    if (q < 0.45) R.at(x + 0.16, t, z, (R.rnd() - 0.5) * 0.12, () => { const c = [0x8a2a1e, 0xb8782a, 0x6d2a3a][Math.floor(R.rnd() * 3)]; R.box(-0.055, 0.055, 0, 0.05, -0.24, 0.24, c, I.cloth); if (q < 0.2) { R.box(-0.05, 0.05, 0.052, 0.058, -0.225, 0.225, 0xe4d6b4, I.paint); for (const e of [-1.5, -0.5, 0.5, 1.5]) R.box(e * 0.02 - 0.003, e * 0.02 + 0.003, 0.058, 0.0585, -0.2, 0.2, 0x4a3a2a, I.paint, {}, 'y'); } });
    if (q > 0.35 && q < 0.75) R.lathe(x + 0.13 + R.rnd() * 0.08, t, z + 0.31, [[0.022, 0], [0.024, 0.012], [0.045, 0.05], [0.042, 0.05], [0, 0.03]], [0x3a2415, 0xe0d4bc, 0x7a4a2a][k % 3], I.paint, 8);
    if (q > 0.8) { R.lathe(x + 0.12, t, z - 0.1, [[0.034, 0], [0.028, 0.03], [0.02, 0.05], [0.006, 0.055], [0.008, 0.1], [0, 0.11]], BRASS, I.brass, 8); }
    if (R.rnd() < 0.4) R.at(s + 0.38, 0.285, z, R.rnd() * 3, () => { R.lathe(0, 0, 0, [[0.27, 0], [0.29, 0.06], [0.22, 0.17], [0.1, 0.22], [0, 0.23]], [0x6d1c18, 0x7d2018, 0x5c1816][k % 3], I.cloth, 9, 0.2); });
  }
  R.stands(x, x + 0.33, 0, 0.44, z0, z1);
  R.stands(s, s + back, 0, 0.28, z0, z1);
  // (nobody squeezes in between the table and the bench)
  R.stands(x + 0.3, s + 0.05, 0, 1.2, z0, z1, { shade: false });
}

/** a lama's throne, looking along +z: high, a gilt and painted back, a seat of cushions, silk down its front. s: how high it is */
function throne(R: Room, high: number, wide = 1.0) {
  const w = wide / 2;
  R.box(-w - 0.04, w + 0.04, 0, 0.1, -0.44, 0.44, DARK, I.wood);
  R.box(-w, w, 0.1, high, -0.4, 0.4, RED, I.wood, { Z: ['bracket', 1], x: ['bracket', 1], X: ['bracket', 1] });
  R.box(-w - 0.05, w + 0.05, high, high + 0.06, -0.45, 0.45, GILT, I.gold);
  R.box(-w + 0.04, w - 0.04, high + 0.06, high + 0.2, -0.36, 0.38, 0xa8281c, I.cloth);
  R.sheet([-w + 0.06, high + 0.205, 0.37], [wide - 0.12, 0, 0], [0, 0, -0.7], 0xf0e2c8, I.picture, 'rug0', undefined, 0.3);
  // a silk hanging over the front, and a white scarf laid on the seat
  R.sheet([-0.27, high - 0.42, 0.462], [0.54, 0, 0], [0, 0.52, 0], 0xffffff, I.hanging, 'silk');
  R.sheet([-0.27, high - 0.46, 0.463], [0.54, 0, 0], [0, 0.05, 0], 0x9a241b, I.pleats);
  R.box(-0.36, 0.36, high + 0.21, high + 0.222, 0.1, 0.2, 0xf4efe4, I.cloth);
  for (const e of [-1, 1]) R.box(e * 0.36 - 0.045, e * 0.36 + 0.045, high - 0.15, high + 0.215, 0.455, 0.468, 0xf4efe4, I.cloth);
  // the back
  R.at(0, high + 0.06, -0.4, 0, () => {
    R.board([[-w, 0], [w, 0], [w, 0.5], [w * 0.86, 0.62], [w * 0.8, 0.78], [w * 0.4, 0.84], [w * 0.2, 0.98], [0, 1.04], [-w * 0.2, 0.98], [-w * 0.4, 0.84], [-w * 0.8, 0.78], [-w * 0.86, 0.62], [-w, 0.5]], 0.08, GILT, I.gold);
    R.sheet([-w * 0.72, 0.16, 0.043], [w * 1.44, 0, 0], [0, 0.56, 0], 0xffffff, I.hanging, 'silk', [0, 0, 1, 0.8]);
    for (const e of [-1, 1]) R.lathe(e * w, 0.5, 0, [[0.05, 0], [0.06, 0.06], [0.02, 0.1], [0.03, 0.14], [0, 0.2]], GILT, I.gold, 8);
  });
  for (const e of [-1, 1]) R.box(e * w - 0.04, e * w + 0.04, high + 0.06, high + 0.36, -0.38, 0.2, RED, I.wood);
  R.stands(-w, w, 0, high + 0.2, -0.45, 0.45);
  R.stands(-w, w, high, high + 0.95, -0.45, -0.34, { feet: false });
}

/** a small white and gold stupa */
function stupa(R: Room) {
  R.lathe(0, 0, 0, [[0.4, 0], [0.4, 0.07], [0.34, 0.09], [0.34, 0.24], [0.4, 0.27], [0.4, 0.31], [0.3, 0.33], [0.3, 0.39], [0.24, 0.4], [0.24, 0.46], [0.19, 0.47], [0.19, 0.52]], GILT, I.gold, 4);
  R.lathe(0, 0.5, 0, [[0.15, 0], [0.2, 0.12], [0.21, 0.22], [0.15, 0.31], [0.06, 0.34]], 0xe8e2d6, I.brass, 14);
  R.lathe(0, 0.83, 0, [[0.09, 0], [0.09, 0.07], [0.075, 0.08], [0.07, 0.16], [0.055, 0.17], [0.05, 0.25], [0.036, 0.26], [0.028, 0.36], [0.075, 0.38], [0.05, 0.42], [0.02, 0.44], [0.03, 0.48], [0, 0.55]], GILT, I.gold, 10);
}
/** a banner of coloured cloth rings, hanging from above */
const banner = (R: Room, x: number, y: number, z: number, long: number, r = 0.17) => { for (let k = 0, n = Math.round(long / 0.3); k < n; k++) R.lathe(x, y - (k + 1) * 0.3, z, [[r + 0.035, 0], [r, 0.34]], [0xa8281c, YELLOW, BLUE, 0xe4dac4, GREEN][k % 5], I.pleats, 12); R.lathe(x, y - 0.02, z, [[r + 0.02, 0], [0.02, 0.12]], GILT, I.gold, 12); };
/** a cloth painting between two sticks, hung at x, y (its top), z, its front to +z of the frame */
const thangka = (R: Room, pic: Picture, w: number, h: number) => {
  R.sheet([-w / 2, -h, 0], [w, 0, 0], [0, h, 0], 0xffffff, I.hanging, pic, undefined, 0.5);
  R.sheet([w / 2, -h, -0.012], [-w, 0, 0], [0, h, 0], 0x5a2a22, I.cloth, null, undefined, 0.6);
  for (const y of [0, -h]) { R.put(0, y - 0.018, 0, w + 0.1, 0.036, 0.036, DARK, I.wood); for (const e of [-1, 1]) R.put(e * (w / 2 + 0.06), y - 0.025, 0, 0.05, 0.05, 0.05, GILT, I.gold); }
};
/** offerings for a table: seven bowls of water, cones of butter and flour */
const bowls = (R: Room, x: number, y: number, z: number, wide: number, n = 7) => { for (let k = 0; k < n; k++) { const a = x + ((k + 0.5) / n - 0.5) * wide; R.lathe(a, y, z, [[0.03, 0], [0.032, 0.012], [0.055, 0.055], [0.052, 0.055]], BRASS, I.brass, 9); R.lathe(a, y, z, [[0.051, 0.05], [0, 0.05]], 0xb8c4c8, I.brass, 9); } };
const torma = (R: Room, x: number, y: number, z: number, s = 1) => R.at(x, y, z, 0, () => {
  R.lathe(0, 0, 0, [[0.09, 0], [0.085, 0.05], [0.06, 0.16], [0.03, 0.27], [0, 0.31]], 0x9a2c1e, I.paint, 9);
  for (const [h, r] of [[0.08, 0.042], [0.18, 0.03]]) { R.lathe(0, h, 0, [[0.086 - h * 0.3, -0.012], [0.09 - h * 0.3, 0], [0.086 - h * 0.3, 0.012]], WHITE, I.paint, 9); R.at(0, h + 0.03, 0.075 - h * 0.17, 0, () => R.board([0, 1, 2, 3, 4, 5, 6, 7].map((k) => [Math.cos((k * Math.PI) / 4) * r, Math.sin((k * Math.PI) / 4) * r] as [number, number]), 0.012, WHITE, I.paint)); }
}, s);

/** the wood round the doorway on the inside, and its reveal through the wall */
function doorway(R: Room, out: number) {
  const { x, w, h, z } = R.door, a = x - w / 2, b = x + w / 2, deep = out - z;
  for (const [e, q] of [[a, 1], [b, -1]]) { R.sheet([e, 0, q > 0 ? out : z], [0, 0, -q * deep], [0, h, 0], 0x5a1d14, I.wood); R.box(q > 0 ? e - 0.16 : e, q > 0 ? e : e + 0.16, 0, h + 0.16, z - 0.05, z + 0.01, RED, I.wood); }
  R.sheet([a, h, z], [w, 0, 0], [0, 0, deep], 0x5a1d14, I.wood);
  R.box(a, b, h, h + 0.16, z - 0.05, z + 0.01, RED, I.wood);
  R.tile([b + 0.2, h + 0.16, z - 0.06], [-w - 0.4, 0, 0], [0, 0.26, 0], 'beam', 8, 1);
  R.box(a, b, -0.06, 0.03, z - 0.04, out + 0.02, WOOD, I.wood);
  R.openings.push({ at: new THREE.Vector3(a, 0, z + 0.02), u: new THREE.Vector3(0, h, 0), v: new THREE.Vector3(w, 0, 0), nu: 5, nv: 4, k: 1, sky: false });
}
/** the wall that the door is in, on either side of it, and over it */
function front(R: Room, left: [Picture, number, number, number][], right: [Picture, number, number, number][]) {
  const { lo, hi, door: { x, w, h, z } } = R, a = x - w / 2, b = x + w / 2;
  wall(R, [a, 0, z], [lo.x - a, 0, 0], left);
  wall(R, [hi.x, 0, z], [b - hi.x, 0, 0], right);
  R.sheet([b, h, z], [-w, 0, 0], [0, CEIL - h, 0], 0x6a2018, I.paint);
}

// --- the middle temple (Dukhang Barpa), behind the door on the left ----------------------------------------------
function* middleTemple(R: Room): Generator<void> {
  const { lo: { x: L, z: B }, hi: { x: W, z: F } } = R, MID = 2.3, END = 2.8;
  R.sheet([L, 0, F], [W - L, 0, 0], [0, 0, B - F], 0x8a5c3a, I.floor, null, undefined, 0.4);
  wall(R, [L, 0, F], [0, 0, B - F], [['buddhas', 1, 0, 1], ['masters', 1, 0, 1]]);
  wall(R, [W, 0, B], [0, 0, F - B], [['thousand', 1, 0, 1], ['thousand', 1, 0, 1], ['arhats', 2, 0, 1]]);
  wall(R, [L, 0, B], [W - L, 0, 0], [['arhats', 1, 0, 1], ['buddhas', 1, 0, 1]]);
  front(R, [['fierce', 1, 0.02, 0.74]], [['fierce', 1, 0.26, 0.98]]);
  doorway(R, 5.97);
  ceiling(R, L, -MID, B, F, CEIL, 1); ceiling(R, MID, W, B, F, CEIL, 1); ceiling(R, -MID, MID, END, F, CEIL, 1);
  lantern(R, -MID, MID, B, END, 1, true);
  yield;
  for (const e of [-1, 1]) R.at(e * MID, 0, 0, H, () => beam(R, -F, -B, 0)); // (turned: its x is the hall's -z)
  beam(R, -MID, MID, END);
  for (const e of [-1, 1]) for (const z of [END, -0.1, -3]) pillar(R, e * MID, z);
  yield;
  // the seats, in two rows on either side of the way to the Buddha, with a runner between them
  const from = -1.2, to = 3.3;
  for (const e of [0, 1]) R.at(0, 0, e * (from + to), e * Math.PI, () => { row(R, 0.97, from, to); row(R, 2.52, from, to, 0.62); });
  R.sheet([-0.55, 0.008, 4.7], [1.1, 0, 0], [0, 0, -6.1], 0x7d1f1a, I.cloth, null, undefined, 0.5);
  for (const e of [-1, 1]) R.sheet([e * 0.47 - 0.025, 0.011, 4.7], [0.05, 0, 0], [0, 0, -6.1], YELLOW, I.cloth, null, undefined, 1.5);
  R.at(0, 0, -2.2, 0, () => throne(R, 0.6), 0.84);
  yield;
  // the altar: steps of it painted, the Buddha on his lotus, stupas beside him
  R.box(-1.95, 1.95, 0, 0.95, B, -4.05, RED, I.wood, { Z: ['bracket', 4], x: ['bracket', 1], X: ['bracket', 1] });
  R.box(-2.0, 2.0, 0.95, 1.03, B, -4.0, GILT, I.gold);
  R.stands(-1.95, 1.95, 0, 1.0, B, -4.05);
  R.at(0, 0, -4.72, 0, () => {
    // (petals up, petals down)
    const ring = (n: number, y: number, up: number, col: number) => { for (let k = 0; k < n; k++) { const a = ((k + 0.5) / n) * Math.PI * 2, x = Math.sin(a) * 1.06, z = Math.cos(a) * 0.58; if (z < -0.35) continue; R.at(x, y, z, Math.atan2(Math.sin(a) * 0.58, Math.cos(a) * 1.06), () => R.lathe(0, 0, 0, [[0.05, 0], [0.13, up * 0.4], [0.11, up * 0.75], [0, up]], col, I.gold, 7)); } };
    ring(22, 1.17, 0.18, GILT); ring(22, 1.17, -0.15, 0xc98a30);
    R.stands(-1.0, 1.0, 1.0, 1.9, -0.5, 0.45, { feet: false }); R.stands(-0.42, 0.42, 1.9, 3.5, -0.35, 0.18, { feet: false });
    for (const [y, s, z] of [[2.45, 1.32, -0.68], [3.27, 0.62, -0.62]]) R.at(0, y + 0.1, z, 0, () => { R.board(Array.from({ length: 28 }, (_, k) => { const a = (k / 28) * Math.PI * 2; return [Math.cos(a) * s * 0.92, Math.sin(a) * s] as [number, number]; }), 0.05, GILT, I.gold, 'halo'); });
  });
  for (const e of [-1, 1]) { R.at(e * 1.52, 1.03, -4.75, 0, () => stupa(R), 1.05); for (const z of [-4.2]) torma(R, e * 1.42, 1.03, z); torma(R, e * 1.7, 1.03, -4.22, 0.8); }
  // the lamps: a table of its own before the altar
  R.box(-1.5, 1.5, 0, 0.86, -3.98, -3.62, RED, I.wood, { Z: ['bracket', 3] });
  R.box(-1.55, 1.55, 0.86, 0.9, -4.0, -3.58, BRASS, I.brass);
  R.stands(-1.55, 1.55, 0, 0.9, -4.0, -3.58);
  bowls(R, 0, 0.9, -3.66, 1.3);
  for (let j = 0; j < 2; j++) for (let k = 0; k < 13; k++) { const x = (k - 6) * 0.225 + (j ? 0.1 : 0); if (x > 1.45) continue; R.lamp(x, 0.9, -3.9 + j * 0.12, 0.06 + (k % 3 === 0 ? 0.012 : 0), j === 0 && k % 3 === 0 ? 5 : 0); }
  for (const e of [-1, 1]) { R.lamp(e * 1.75, 0, -3.72, 0.36, 7); R.stands(e * 1.75 - 0.2, e * 1.75 + 0.2, 0, 0.42, -3.92, -3.52, { shade: false }); banner(R, e * 1.35, 5.1, -3.2, 1.9); }
  yield;
  // the old masters on either side, before the wall
  for (const e of [-1, 1]) {
    R.box(e * 3.35 - 0.72, e * 3.35 + 0.72, 0, 1.0, B, -4.5, RED, I.wood, { Z: ['bracket', 2] });
    R.box(e * 3.35 - 0.76, e * 3.35 + 0.76, 1.0, 1.06, B, -4.46, GILT, I.gold);
    R.stands(e * 3.35 - 0.76, e * 3.35 + 0.76, 0, 1.0, B, -4.46);
    R.stands(e * 3.35 - 0.42, e * 3.35 + 0.42, 1.0, 2.2, B + 0.1, -4.7, { feet: false });
    for (const k of [-1, 1]) R.lamp(e * 3.35 + k * 0.5, 1.06, -4.6, 0.07, k * e > 0 ? 3 : 0);
    // small thangkas between the pillars, turned to the way
    for (const [z, p] of [[1.35, e < 0 ? 'thangka0' : 'thangka2'], [-1.55, e < 0 ? 'thangka3' : 'thangka1']] as [number, Picture][]) R.at(e * 2.3, 3.74, z, -e * H, () => thangka(R, p, 0.86, 1.29));
  }
  // the books: the words of the Buddha, each a stack of long loose leaves between two boards, wrapped in cloth, their ends to the room
  const x = W, z0 = -3.9, z1 = -0.6, cols = 9, rows = R.low ? 6 : 9, cw = (z1 - z0) / cols, ch = 2.5 / rows;
  R.box(x - 0.52, x, 0, 0.16, z0 - 0.05, z1 + 0.05, DARK, I.wood);
  R.box(x - 0.03, x, 0.16, 2.72, z0, z1, 0x3a1710, I.wood);
  for (let k = 0; k <= cols; k++) R.put(x - 0.25, 0.16, z0 + k * cw, 0.5, 2.56, 0.035, RED, I.wood);
  for (let k = 0; k <= rows; k++) R.box(x - 0.5, x, 0.16 + k * ch, 0.19 + k * ch, z0, z1, RED, I.wood);
  R.box(x - 0.54, x, 2.72, 2.86, z0 - 0.06, z1 + 0.06, RED, I.wood, { x: ['beam', 3] });
  R.stands(x - 0.52, x, 0, 2.86, z0 - 0.05, z1 + 0.05);
  for (let i = 0; i < cols; i++) for (let j = 0; j < rows; j++) {
    if (R.rnd() < 0.06) continue;
    const c = [0x8a2a1e, 0xb0701f, 0x9c3a20, 0x6d2a3a, 0xc08a2a][Math.floor(R.rnd() * 5)], w = cw * (0.62 + R.rnd() * 0.16), h = ch * (0.55 + R.rnd() * 0.2), y = 0.19 + j * ch, z = z0 + (i + 0.5) * cw, out = 0.44 + R.rnd() * 0.05;
    R.box(x - out, x - 0.05, y, y + h, z - w / 2, z + w / 2, c, I.cloth, {}, 'Xy');
    R.box(x - out - 0.008, x - out, y + 0.015, y + h * 0.86, z - 0.045, z + 0.045, [BLUE, YELLOW, GREEN, WHITE][(i * 3 + j) % 4], I.cloth, {}, 'X');
  }
}

// --- the great assembly hall (Dukhang Chenmo), behind the door on the right -----------------------------------------
function* assemblyHall(R: Room): Generator<void> {
  const { lo: { x: L, z: B }, hi: { x: W, z: F } } = R, X0 = 1.7, X1 = 8.1, Z = 2.4;
  R.sheet([L, 0, F], [W - L, 0, 0], [0, 0, B - F], 0x855637, I.floor, null, undefined, 0.45);
  wall(R, [L, 0, F], [0, 0, B - F], [['thousand', 1, 0, 1], ['thousand', 1, 0, 1], ['thousand', 1, 0, 1], ['thousand', 1, 0, 1]]);
  wall(R, [W, 0, B], [0, 0, F - B], [['masters', 1, 0, 1], ['buddhas', 1, 0, 1]]);
  wall(R, [L, 0, B], [W - L, 0, 0], [['arhats', 1, 0, 1], ['buddhas', 1, 0, 1], ['masters', 1, 0, 1]]);
  front(R, [['fierce', 1, 0.02, 0.28]], [['fierce', 1, 0, 1], ['fierce', 1, 0, 1]]);
  doorway(R, 5.97);
  ceiling(R, L, W, B, -Z, CEIL); ceiling(R, L, W, Z, F, CEIL); ceiling(R, L, X0, -Z, Z, CEIL); ceiling(R, X1, W, -Z, Z, CEIL);
  lantern(R, X0, X1, -Z, Z, 0, false);
  yield;
  for (const e of [-1, 1]) beam(R, L, W, e * Z);
  for (const x of [X0, X1]) R.at(x, 0, 0, H, () => beam(R, -Z, Z, 0));
  for (const e of [-1, 1]) for (const x of [X0, 3.83, 5.97, X1]) R.at(x, 0, e * Z, H, () => pillar(R, 0, 0));
  yield;
  // the seats run the length of the hall, to the thrones at its end
  const from = 2.1, to = 7.7;
  for (const e of [-1, 1]) R.at(0, 0, 0, e * H, () => { const a = e > 0 ? from : -to, b = e > 0 ? to : -from; row(R, 0.97, a, b); row(R, 2.78, a, b, 0.62); });
  R.sheet([1.2, 0.008, 0.55], [7.6, 0, 0], [0, 0, -1.1], 0x7d1f1a, I.cloth, null, undefined, 0.5);
  for (const e of [-1, 1]) R.sheet([1.2, 0.011, e * 0.47 + 0.025], [7.6, 0, 0], [0, 0, -0.05], YELLOW, I.cloth, null, undefined, 1.5);
  R.at(10.1, 0, 0, -H, () => throne(R, 1.05, 1.15));
  R.at(10.15, 0, -1.55, -H, () => throne(R, 0.62)); R.at(10.15, 0, 1.55, -H, () => throne(R, 0.62));
  R.box(9.0, 9.35, 0, 0.7, -0.5, 0.5, RED, I.wood, { x: ['bracket', 1] }); R.box(8.97, 9.38, 0.7, 0.74, -0.54, 0.54, GILT, I.gold);
  R.stands(8.97, 9.38, 0, 0.72, -0.54, 0.54);
  R.at(9.17, 0.74, 0, H, () => bowls(R, 0, 0, -0.08, 0.7, 5));
  for (const e of [-1, 1]) R.lamp(9.2, 0.74, e * 0.42, 0.09, 5);
  yield;
  // the great thangka from the rafters, over the thrones; banners beside it, and along the middle
  R.at(7.62, 7.72, 0, -H, () => thangka(R, 'great', 2.5, 3.75));
  for (const e of [-1, 1]) { banner(R, 7.3, 6.9, e * 1.65, 2.4); banner(R, 2.55, 7.6, e * 1.5, 2.1); }
  // the cupboard of the masters: painted wood, three shelves of gilt figures, a lamp before it
  const cz = -4.72, C0 = -1.95, C1 = 2.15;
  R.box(C0, C1, 0, 0.7, B, cz + 0.1, RED, I.wood, { Z: ['bracket', 4] });
  R.box(C0 - 0.04, C1 + 0.04, 0.7, 0.76, B, cz + 0.14, GILT, I.gold);
  R.box(C0, C1, 0.76, 3.1, B, B + 0.05, 0x24386a, I.paint);
  for (let k = 0; k <= 5; k++) R.box(C0 + (k / 5) * (C1 - C0) - 0.03, C0 + (k / 5) * (C1 - C0) + 0.03, 0.76, 3.1, B, cz, RED, I.wood);
  for (let j = 0; j <= 3; j++) { const y = 0.76 + j * 0.78 - (j === 3 ? 0.04 : 0.025); R.box(C0, C1, y, y + 0.045, B, cz + 0.01, RED, I.wood); R.box(C0, C1, y + 0.005, y + 0.04, cz + 0.01, cz + 0.02, GILT, I.gold); }
  R.box(C0 - 0.08, C1 + 0.08, 3.1, 3.4, B, cz + 0.08, RED, I.wood, { Z: ['beam', 2] });
  R.stands(C0 - 0.04, C1 + 0.04, 0, 0.75, B, cz + 0.14); R.stands(C0, C1, 0.75, 3.2, B, cz - 0.3, { feet: false });
  R.box(-0.9, 1.1, 0, 0.8, -4.35, -4.05, RED, I.wood, { Z: ['bracket', 2] }); R.box(-0.94, 1.14, 0.8, 0.84, -4.38, -4.02, BRASS, I.brass);
  R.stands(-0.94, 1.14, 0, 0.82, -4.4, -4.02);
  for (let k = 0; k < 9; k++) R.lamp(0.1 + (k - 4) * 0.215, 0.84, -4.22, 0.065, k % 3 === 1 ? 6 : 0);
  bowls(R, 0.1, 0.84, -4.09, 1.2);
  // thangkas along the back, over the paintings
  ([[3.2, 'thangka1'], [4.9, 'thangka3'], [6.6, 'thangka0'], [8.3, 'thangka2']] as [number, Picture][]).forEach(([x, p]) => R.at(x, 3.5, B + 0.07, 0, () => thangka(R, p, 1.05, 1.58)));
  // the big drum in its frame, and the two long horns beside it
  R.at(9.6, 0, 3.6, -H * 0.8, () => {
    R.lathe(0, 0, 0, [[0.3, 0], [0.32, 0.06], [0.05, 0.12], [0.045, 0.95]], RED, I.wood, 10);
    const n = 24, r = 0.52;
    R.at(0, 1.42, 0, 0, () => {
      const ring = Array.from({ length: n }, (_, k) => [Math.cos((k / n) * Math.PI * 2) * r, Math.sin((k / n) * Math.PI * 2) * r] as [number, number]);
      R.board(ring, 0.3, GREEN, I.paint, 'drum');
      for (const e of [-1, 1]) R.at(0, 0, e * 0.14, 0, () => R.board(ring.map(([x, y]) => [x * 1.03, y * 1.03] as [number, number]), 0.03, RED, I.wood));
    });
  });
  R.stands(9.25, 9.95, 0, 1.95, 3.2, 4.0);
  for (const e of [0, 1]) R.at(5.6 + e * 0.1, 0, 4.72 + e * 0.32, H, () => {
    // (each lies on two small stands, its mouth to the door)
    for (const z of [-1.0, 0.95]) R.put(0, 0, z, 0.2, z < 0 ? 0.3 : 0.38, 0.1, RED, I.wood);
    const line: [number, number][] = [[0.012, 1.2], [0.018, 1.17], [0.02, 0.5], [0.034, 0.48], [0.034, 0.44], [0.036, -0.25], [0.052, -0.27], [0.052, -0.32], [0.058, -0.95], [0.085, -1.15], [0.15, -1.3]];
    const first = R.pos.length / 3;
    R.lathe(0, 0, 0, line, 0xc98a4a, I.brass, 10);
    // (laid down: its length along z)
    lay(R, first, 0.42);
  });
  R.stands(4.25, 7.0, 0, 0.5, 4.55, 5.2);
}
/** turns what was built from `first` on from standing up to lying along the hall's x, at height y */
function lay(R: Room, first: number, y: number) {
  const n = R.pos.length / 3;
  let x = 0, z = 0;
  for (let i = first; i < n; i++) { x += R.pos[i * 3] / (n - first); z += R.pos[i * 3 + 2] / (n - first); }
  for (let i = first; i < n; i++) {
    const a = R.pos[i * 3] - x, b = R.pos[i * 3 + 1], c = R.nor[i * 3], d = R.nor[i * 3 + 1];
    R.pos[i * 3] = x + b; R.pos[i * 3 + 1] = y - a; R.nor[i * 3] = d; R.nor[i * 3 + 1] = -c;
  }
}

/** the figures, each in its place (they take longest, and come after the light) */
function* figures(R: Room, which: number): Generator<void> {
  const step = R.low ? 1.6 : 1, lama = (h: number, r: number): Figure => master(h, r);
  if (which === 0) {
    const [lo, hi] = buddha.box, at = (g: THREE.BufferGeometry) => R.figure(g, 0, 1.29, -4.72);
    yield* at(yield* skin(buddha, 0.024 * step, [lo, [hi[0], 1.6, hi[2]]]));
    yield* at(yield* skin(buddha, 0.0115 * step, [[-0.28, 1.57, -0.3], [0.28, 2.42, 0.32]]));
    yield* at(features(buddha));
    for (const [x, robes] of [[-3.35, 0x7a1d17], [3.35, 0x8f3a1a]]) {
      const f = lama(0xb0281c, robes), [l, h] = f.box, body = yield* skin(f, 0.034 * step, [l, [h[0], 1.6, h[2]]]), top = yield* skin(f, 0.018 * step, [[-0.3, 1.55, -0.34], [0.3, h[1], 0.36]]);
      for (const g of [body, top, features(f)]) yield* R.figure(g, x, 1.07, -5.0, 0.62);
    }
  } else {
    const s = [yield* skin(lama(0xb0281c, 0x7a1d17), 0.075 * step), yield* skin(buddha, 0.075 * step), yield* skin(lama(0xc98a2a, 0x8f3a1a), 0.075 * step)];
    for (let j = 0; j < 3; j++) for (let k = 0; k < 5; k++) yield* R.figure(s[(k + j) % 2 ? 0 : (k * 2 + j) % 3], -1.95 + ((k + 0.5) / 5) * 4.1, 0.79 + j * 0.78, -5.1, 0.24);
  }
}

/** its measures: the two doors are 7.8 m apart, one wall between the halls */
export const HALL = [
  { lo: new THREE.Vector3(-4.85, 0, -5.45), hi: new THREE.Vector3(4.85, SKY, 5.4), build: middleTemple },
  { lo: new THREE.Vector3(-2.55, 0, -5.45), hi: new THREE.Vector3(10.9, SKY, 5.4), build: assemblyHall },
];
export const DOOR = { w: 2.1, h: 3.0 };

/** a hall without its figures: for the light */
export function* room(which: number, low: boolean): Generator<void, Room> {
  const { lo, hi, build } = HALL[which], R = new Room(lo, hi, { x: 0, w: DOOR.w, h: DOOR.h, z: hi.z }, low, 91 + which);
  yield* build(R);
  return R;
}
export { figures };
