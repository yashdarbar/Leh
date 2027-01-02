// Kit of parts from research-notes.md: Ladakhi house, monastery blocks,
// chorten, mani wall, prayer flags, signboards. Static parts are merged into
// one vertex-coloured mesh per area.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { K } from './buildmat';
import { atNight, atTimes } from './daytime';
import { GUST_GLSL, uGust } from './wind';

/** the low tier leaves out the smallest pieces (block ends over the lintels, sills) */
let LOW = false;
export function setKitQuality(low: boolean) { LOW = low; }
/** the low tier's plainer shapes for some of the parts below */
const PLAIN: { [k: string]: THREE.BufferGeometry | undefined } = {};

export const COL = {
  white: 0xeee8dc,
  white2: 0xe2d9c8,
  mud: 0xc2a47e,
  ochre: 0xc79a5c,
  maroon: 0x7c2622,
  brush: 0x6a4a33,
  frame: 0x26211f,
  lintel: 0x8a3a26,
  wood: 0x6b4630,
  gold: 0xd9a63a,
  stone: 0x77706a,
  chortenRed: 0xa8473a,
  black: 0x1b1917,
  footing: 0x8c8379,
};
/** what a colour is made of, unless the caller says otherwise */
const KIND_OF = new Map<number, number>([
  [COL.brush, K.brush], [COL.frame, K.wood], [COL.wood, K.wood], [COL.lintel, K.wood], [COL.gold, K.gold],
  [COL.stone, K.stone], [COL.footing, K.stone], [COL.black, K.paint], [0xa88a56, K.brush],
]);
/** window frames: mostly bare dark wood, some painted */
const FRAME_COLS = [0x3e2a1d, 0x3e2a1d, 0x4a3222, 0x2f6b4f, 0x2d5d8a, 0x7a2a22];
const DENTIL_COLS = [0x8a3a26, 0x2f6b4f, 0x2d5d8a, 0xb8862c];

const cache = {
  box: new THREE.BoxGeometry(1, 1, 1),
  rbox: new RoundedBoxGeometry(1, 1, 1, 2, 0.12),
  cyl: new THREE.CylinderGeometry(1, 1, 1, 14, 1),
  cylLo: new THREE.CylinderGeometry(1, 1, 1, 7, 1),
  cone: new THREE.ConeGeometry(1, 1, 14, 1),
  sphere: new THREE.SphereGeometry(1, 16, 10),
  sphereLo: new THREE.SphereGeometry(1, 10, 7),
  hemi: new THREE.SphereGeometry(1, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2),
  chortenDome: new THREE.LatheGeometry(
    [[0.0, 0], [0.62, 0], [0.8, 0.12], [0.86, 0.38], [0.8, 0.66], [0.6, 0.9], [0.34, 1.04], [0.0, 1.08]].map(([r, y]) => new THREE.Vector2(r, y)),
    16,
  ),
  plane: new THREE.PlaneGeometry(1, 1),
  // four-sided pyramid, edges square to a box under it
  pyr: new THREE.ConeGeometry(Math.SQRT1_2, 1, 4, 1).rotateY(Math.PI / 4),
  torus: new THREE.TorusGeometry(1, 0.14, 6, 20),
  // a window or door surround, wider at the foot, the way they are painted round every opening in Ladakh
  trap: (() => { const g = new THREE.BoxGeometry(1, 1, 1); const p = g.attributes.position; for (let i = 0; i < p.count; i++) if (p.getY(i) > 0) p.setX(i, p.getX(i) * 0.78); return g; })(),
  // a window frame: the four sides, a mullion and a transom (unit size, depth 1)
  winFrame: (() => {
    const parts = [
      new THREE.BoxGeometry(0.12, 1, 1).translate(-0.44, 0, 0), new THREE.BoxGeometry(0.12, 1, 1).translate(0.44, 0, 0),
      new THREE.BoxGeometry(1, 0.12, 1).translate(0, 0.44, 0), new THREE.BoxGeometry(1, 0.12, 1).translate(0, -0.44, 0),
      new THREE.BoxGeometry(0.06, 0.9, 0.6).translate(0, 0, -0.2), new THREE.BoxGeometry(0.9, 0.06, 0.6).translate(0, 0.16, -0.2),
    ];
    return mergeGeometries(parts.map((g) => { g.deleteAttribute('uv'); return g; }), false)!;
  })(),
  spire: new THREE.LatheGeometry(
    [[0.0, 0], [0.26, 0], [0.24, 0.12], [0.2, 0.14], [0.19, 0.26], [0.16, 0.28], [0.15, 0.4], [0.12, 0.42], [0.11, 0.54], [0.08, 0.56], [0.06, 0.8], [0.14, 0.84], [0.0, 1.0]].map(([r, y]) => new THREE.Vector2(r, y)),
    10,
  ),
};
PLAIN.rbox = new RoundedBoxGeometry(1, 1, 1, 1, 0.1);
PLAIN.cyl = new THREE.CylinderGeometry(1, 1, 1, 9, 1);
PLAIN.sphere = new THREE.SphereGeometry(1, 11, 7);
for (const g of [...Object.values(cache), ...(Object.values(PLAIN) as THREE.BufferGeometry[])]) {
  g.deleteAttribute('uv');
  if (!g.index) {
    const idx: number[] = [];
    for (let i = 0; i < g.attributes.position.count; i++) idx.push(i);
    g.setIndex(idx);
  }
}

const tmpM = new THREE.Matrix4();
const tmpQ = new THREE.Quaternion();
const tmpE = new THREE.Euler();
const tmpC = new THREE.Color();

export function mat(x: number, y: number, z: number, ry = 0, sx = 1, sy = 1, sz = 1, rx = 0, rz = 0) {
  tmpE.set(rx, ry, rz, 'YXZ');
  tmpQ.setFromEuler(tmpE);
  return tmpM.clone().compose(new THREE.Vector3(x, y, z), tmpQ, new THREE.Vector3(sx, sy, sz));
}

/** one of the shapes above, to be worked on before it is added (Merge.addGeometry) */
export const shapeOf = (kind: keyof typeof cache) => cache[kind].clone();

export type Ground = (x: number, z: number) => number;

/** A shape in its place, only to be merged into others: as clone().applyMatrix4(m), but tens of thousands of parts are put down
 *  while the game loads, and that copies each one's numbers three times over. */
const turned = new THREE.Matrix3();
function placed(g: THREE.BufferGeometry, m: THREE.Matrix4) {
  const p = g.attributes.position.array, q = g.attributes.normal.array, n = p.length, pos = new Float32Array(n), nor = new Float32Array(n), out = new THREE.BufferGeometry();
  const e = m.elements, t = turned.getNormalMatrix(m).elements;
  for (let i = 0; i < n; i += 3) {
    const x = p[i], y = p[i + 1], z = p[i + 2], a = q[i], b = q[i + 1], c = q[i + 2];
    pos[i] = e[0] * x + e[4] * y + e[8] * z + e[12]; pos[i + 1] = e[1] * x + e[5] * y + e[9] * z + e[13]; pos[i + 2] = e[2] * x + e[6] * y + e[10] * z + e[14];
    const u = t[0] * a + t[3] * b + t[6] * c, v = t[1] * a + t[4] * b + t[7] * c, w = t[2] * a + t[5] * b + t[8] * c, k = 1 / (Math.sqrt(u * u + v * v + w * w) || 1);
    nor[i] = u * k; nor[i + 1] = v * k; nor[i + 2] = w * k;
  }
  out.setIndex(g.index);
  out.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  return out;
}

/** the meshes of small parts, shown only from near by */
const smallParts: THREE.Mesh[] = [];
export function showSmallParts(eye: THREE.Vector3, reach: number) {
  for (const m of smallParts) { const s = m.geometry.boundingSphere!; m.visible = s.center.distanceTo(eye) - s.radius < reach; }
}

export class Merge {
  private geos: THREE.BufferGeometry[] = [];
  /** window frames, block ends, rails: thinner than a pixel from a few hundred metres, and not drawn from there on */
  private small: THREE.BufferGeometry[] = [];
  tris = 0;
  /** the ground level of whatever is being built (the foot of its walls gets the mud splash) */
  base = -1e4;

  add(kind: keyof typeof cache, color: number, m: THREE.Matrix4, jitter = 0, matKind?: number) {
    this.addGeometry(placed((LOW && PLAIN[kind]) || cache[kind], m), color, jitter, matKind, kind === 'winFrame');
  }

  /** a geometry already in place (indexed, no uv) */
  addGeometry(g: THREE.BufferGeometry, color: number, jitter = 0, matKind?: number, small = false) {
    const n = g.attributes.position.count;
    if (!g.index) g.setIndex(Array.from({ length: n }, (_, i) => i));
    const col = new Float32Array(n * 3);
    tmpC.setHex(color);
    if (jitter) tmpC.offsetHSL(0, 0, (Math.random() - 0.5) * jitter);
    for (let i = 0; i < n; i++) { col[i * 3] = tmpC.r; col[i * 3 + 1] = tmpC.g; col[i * 3 + 2] = tmpC.b; }
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    g.setAttribute('aKind', new THREE.BufferAttribute(new Float32Array(n).fill(matKind ?? KIND_OF.get(color) ?? K.plaster), 1));
    g.setAttribute('aBase', new THREE.BufferAttribute(new Float32Array(n).fill(this.base), 1));
    this.tris += (g.index ? g.index.count : n) / 3;
    g.computeBoundingBox();
    const s = g.boundingBox!.getSize(new THREE.Vector3()).toArray().sort((a, b) => a - b);
    (small || (s[1] < 0.34 && s[2] < 2.4) ? this.small : this.geos).push(g);
  }

  /** Box placed by its local frame: centre (lx, ly, lz) relative to an origin rotated by ry. */
  local(kind: keyof typeof cache, color: number, ox: number, oy: number, oz: number, ry: number,
    lx: number, ly: number, lz: number, sx: number, sy: number, sz: number, jitter = 0, matKind?: number) {
    const c = Math.cos(ry), s = Math.sin(ry);
    this.add(kind, color, mat(ox + lx * c + lz * s, oy + ly, oz - lx * s + lz * c, ry, sx, sy, sz), jitter, matKind);
  }

  /** all of it as one mesh, for something that moves (small parts are looked for where they were built) */
  whole(material: THREE.Material): THREE.Mesh {
    this.geos.push(...this.small.splice(0));
    return this.build(material)!;
  }

  build(material: THREE.Material, castShadow = true): THREE.Mesh | null {
    const make = (geos: THREE.BufferGeometry[]) => {
      const geo = mergeGeometries(geos, false)!;
      geos.forEach((g) => g.dispose());
      geos.length = 0;
      geo.computeBoundingSphere();
      const mesh = new THREE.Mesh(geo, material);
      mesh.castShadow = castShadow;
      mesh.receiveShadow = true;
      mesh.matrixAutoUpdate = false;
      return mesh;
    };
    if (!this.geos.length) return this.small.length ? make(this.small) : null;
    const mesh = make(this.geos);
    if (this.small.length) {
      const fine = make(this.small);
      smallParts.push(fine);
      mesh.add(fine);
    }
    return mesh;
  }
}

function groundSpan(g: Ground, x: number, z: number, ry: number, w: number, d: number) {
  const c = Math.cos(ry), s = Math.sin(ry);
  let lo = Infinity, hi = -Infinity;
  for (const [a, b] of [[-w / 2, -d / 2], [w / 2, -d / 2], [-w / 2, d / 2], [w / 2, d / 2], [0, 0]]) {
    const y = g(x + a * c + b * s, z - a * s + b * c);
    lo = Math.min(lo, y); hi = Math.max(hi, y);
  }
  return [lo, hi];
}

/** Where the night's lights go (nightlights.ts): window panes (x, y, z, normal x, normal z) and bulbs over doors
 *  (x, y, z). And the lanterns beside the trail above Spangmik and on the porches of the tents there (x, y, z, turned how far), with the light that each throws on the ground
 *  (triangles: x, y, z and how bright). Filled as the props are built. */
export const NIGHT_SPOTS = { panes: [] as number[], porch: [] as number[], lanterns: [] as number[], pools: [] as number[] };
/** from where on these were added later, so that which of the others are lit stays as it was */
export const NIGHT_LATE = { panes: Infinity, porch: Infinity };

/** A matrix for a part on one face of a block (face 0 front +z, 1 +x, 2 back, 3 -x): u along the face, at
 *  height y, n out from a face that stands `half` from the centre; the part's +z points out of the face. */
export function onFace(x: number, z: number, ry: number, face: number, half: number, u: number, y: number, n: number, sx: number, sy: number, sz: number) {
  const fa = face * (Math.PI / 2);
  const lz = half + n;
  const wx = u * Math.cos(fa) + lz * Math.sin(fa), wz = -u * Math.sin(fa) + lz * Math.cos(fa);
  const c = Math.cos(ry), s = Math.sin(ry);
  return mat(x + wx * c + wz * s, y, z - wx * s + wz * c, ry + fa, sx, sy, sz);
}

/** A Ladakhi window: the black surround, a wooden frame (bare or painted) with its panes, a two-tier lintel with
 *  the little block ends, a sill. Registers its pane for the night's lights. */
export function ladakhWindow(M: Merge, x: number, z: number, ry: number, face: number, half: number, u: number, y: number, size: number, frameCol: number, dentilCol: number, glazed = true) {
  const W = 0.95 * size, H = 1.1 * size;
  M.add('trap', COL.black, onFace(x, z, ry, face, half, u, y - 0.06 * size, 0.012, W * 1.6, H * 1.32, 0.03), 0, K.paint);
  // glass, or (old buildings) a dark opening behind the frame
  M.add('plane', glazed ? 0x1b2127 : 0x0d0b0a, onFace(x, z, ry, face, half, u, y, 0.03, W * 0.86, H * 0.86, 1), 0, glazed ? K.glass : K.paint);
  M.add('winFrame', frameCol, onFace(x, z, ry, face, half, u, y, 0.07, W, H, 0.1), 0, K.wood);
  M.add('box', COL.lintel, onFace(x, z, ry, face, half, u, y + H / 2 + 0.08, 0.1, W * 1.45, 0.11, 0.2), 0, K.wood);
  if (!LOW) {
    M.add('box', dentilCol, onFace(x, z, ry, face, half, u, y + H / 2 + 0.18, 0.13, W * 1.62, 0.09, 0.26), 0, K.dentil);
    M.add('box', COL.wood, onFace(x, z, ry, face, half, u, y - H / 2 - 0.04, 0.09, W * 1.18, 0.06, 0.18), 0, K.wood);
  }
  // the pane, just proud of the frame, for the night
  const fa = face * (Math.PI / 2) + ry;
  const p = new THREE.Vector3().setFromMatrixPosition(onFace(x, z, ry, face, half, u, y, 0.1, 1, 1, 1));
  NIGHT_SPOTS.panes.push(p.x, p.y, p.z, Math.sin(fa), Math.cos(fa));
}

/** A rounded box whose walls lean in as they rise (the battered walls of Ladakhi and Tibetan building), centred
 *  at the origin: inset `lean` metres per metre of height on every side. */
export function leaningBlock(w: number, h: number, d: number, lean = 0.025, round = 0.035) {
  const g = new RoundedBoxGeometry(1, 1, 1, 2, round);
  g.deleteAttribute('uv');
  g.scale(w, h, d);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const t = p.getY(i) / h + 0.5;
    const ix = 1 - (2 * lean * h * t) / w, iz = 1 - (2 * lean * h * t) / d;
    p.setXYZ(i, p.getX(i) * ix, p.getY(i), p.getZ(i) * iz);
  }
  return g;
}

const LEAN = 0.025;

/** Whitewashed flat-roof house: stone footing, walls that lean in, Ladakhi windows and door, the brushwood band
 *  along the roof and what lives on a roof (fodder, a water tank, a solar panel, a dish, a flag pole).
 *  Returns footprint radius, roof height and (sometimes) the top of a flag pole. */
export function house(M: Merge, g: Ground, x: number, z: number, ry: number, rnd: () => number, opts: { w?: number; d?: number; floors?: number; color?: number } = {}) {
  const w = opts.w ?? 7 + rnd() * 5;
  const d = opts.d ?? 6 + rnd() * 4;
  const floors = opts.floors ?? (rnd() < 0.6 ? 2 : 1);
  const h = floors * 2.9 + 0.4;
  const [lo, hi] = groundSpan(g, x, z, ry, w, d);
  const base = hi - 0.2;
  const color = opts.color ?? (rnd() < 0.82 ? COL.white : COL.mud);
  const bottom = lo - 1.2;
  M.base = lo;
  // stone footing, a little wider than the wall, showing above the ground all round
  const foot = base + 0.42;
  M.add('box', COL.footing, mat(x, (bottom + foot) / 2, z, ry, w + 0.18, foot - bottom, d + 0.18), 0.05, K.stone);
  // the walls
  const wallH = base + h - foot;
  M.addGeometry(leaningBlock(w, wallH, d, LEAN).applyMatrix4(mat(x, foot + wallH / 2, z, ry)), color, 0.04);
  const halfAt = (face: number, y: number) => (face % 2 === 0 ? d : w) / 2 - LEAN * (y - foot);
  const top = base + h;
  const tw = w - 2 * LEAN * wallH, td = d - 2 * LEAN * wallH;
  // the brushwood band along the roof edge, a mud cap over it, the roof inside the parapet
  M.add('box', COL.brush, mat(x, top + 0.26, z, ry, tw + 0.32, 0.52, td + 0.32), 0.06);
  M.add('box', COL.mud, mat(x, top + 0.55, z, ry, tw + 0.36, 0.07, td + 0.36), 0.03);
  M.add('box', color, mat(x, top + 0.3, z, ry, tw - 0.25, 0.25, td - 0.25));
  // wooden rain spouts through the parapet
  for (const u of [-0.3, 0.3]) M.add('box', COL.wood, onFace(x, z, ry, 1, tw / 2, u * td, top + 0.15, 0.3, 0.14, 0.12, 0.7), 0, K.wood);

  // the roof's clutter
  const roofY = top + 0.42;
  if (rnd() < 0.6) M.local('rbox', 0xa88a56, x, roofY + 0.5, z, ry, tw * 0.26, 0, -td * 0.22, tw * 0.3, 1.0, td * 0.35, 0.08);
  if (rnd() < 0.38) {
    M.local('box', 0x6a6a68, x, roofY + 0.25, z, ry, -tw * 0.28, 0, td * 0.18, 1.1, 0.5, 1.1, 0, K.tin);
    M.local('cyl', 0x1c1d1f, x, roofY + 1.0, z, ry, -tw * 0.28, 0, td * 0.18, 0.55, 1.0, 0.55, 0, K.tin);
    M.local('cyl', 0x1c1d1f, x, roofY + 1.52, z, ry, -tw * 0.28, 0, td * 0.18, 0.2, 0.06, 0.2, 0, K.tin);
  }
  if (rnd() < 0.32) {
    // a solar panel, tilted up towards the southern sky
    const c = Math.cos(ry), s = Math.sin(ry), lx = tw * 0.12, lz = -td * 0.05;
    M.add('box', 0x1a2a46, mat(x + lx * c + lz * s, roofY + 0.75, z - lx * s + lz * c, Math.PI * 0.85, 1.7, 0.05, 1.05, -0.55), 0, K.glass);
    M.add('box', 0x8a8c8e, mat(x + lx * c + lz * s, roofY + 0.4, z - lx * s + lz * c, Math.PI * 0.85, 1.6, 0.7, 0.06), 0, K.tin);
  }
  if (rnd() < 0.15) {
    M.local('cyl', 0x8a8c8e, x, roofY + 0.5, z, ry, tw * 0.35, 0, -td * 0.35, 0.04, 1.0, 0.04, 0, K.tin);
    M.add('hemi', 0xd8d8d4, mat(x + 0, roofY + 1.1, z, ry + 2.4, 0.45, 0.16, 0.45, -1.1).premultiply(new THREE.Matrix4().makeTranslation(
      tw * 0.35 * Math.cos(ry) - td * 0.35 * Math.sin(ry), 0, -tw * 0.35 * Math.sin(ry) - td * 0.35 * Math.cos(ry))), 0, K.tin);
  }
  let pole: THREE.Vector3 | undefined;
  if (rnd() < 0.5) {
    // a little white altar on a corner with a pole of flags (lhatho)
    const lx = -tw * 0.42, lz = -td * 0.42, c = Math.cos(ry), s = Math.sin(ry);
    M.local('rbox', COL.white, x, roofY + 0.3, z, ry, lx, 0, lz, 0.6, 0.6, 0.6);
    M.local('cyl', COL.wood, x, roofY + 1.6, z, ry, lx, 0, lz, 0.04, 2.6, 0.04, 0, K.wood);
    pole = new THREE.Vector3(x + lx * c + lz * s, roofY + 2.8, z - lx * s + lz * c);
  }

  // a glazed sun room across the upper floor of some two-storey houses (as in much of Leh now)
  const sun = floors === 2 && rnd() < 0.3;
  const sw = w * 0.55, su = -w * 0.1, sy = foot + 2.9 + 1.25;
  if (sun) {
    const half = halfAt(0, sy);
    const fc = FRAME_COLS[3 + Math.floor(rnd() * 3)];
    M.add('box', 0x1d2930, onFace(x, z, ry, 0, half, su, sy, 0.32, sw, 2.3, 0.64), 0, K.glass);
    for (let k = 0; k <= 5; k++) M.add('box', fc, onFace(x, z, ry, 0, half, su + (k / 5 - 0.5) * sw, sy, 0.65, 0.09, 2.32, 0.08), 0, K.wood);
    for (const dy of [-1.12, 0.35, 1.12]) M.add('box', fc, onFace(x, z, ry, 0, half, su, sy + dy, 0.65, sw + 0.06, 0.09, 0.08), 0, K.wood);
    M.add('box', COL.brush, onFace(x, z, ry, 0, half, su, sy + 1.3, 0.38, sw + 0.3, 0.22, 0.8), 0, K.brush);
    NIGHT_SPOTS.panes.push(...new THREE.Vector3().setFromMatrixPosition(onFace(x, z, ry, 0, half, su, sy, 0.7, 1, 1, 1)).toArray(), Math.sin(ry), Math.cos(ry));
  }

  // windows
  const frameCol = FRAME_COLS[Math.floor(rnd() * FRAME_COLS.length)];
  const dentil = DENTIL_COLS[Math.floor(rnd() * DENTIL_COLS.length)];
  const du = w * 0.2;
  for (let f = 0; f < floors; f++) {
    const y = foot + 1.25 + f * 2.9;
    for (let face = 0; face < 4; face++) {
      const along = face % 2 === 0 ? w : d;
      const count = Math.max(1, Math.floor(along / 3.2));
      for (let k = 0; k < count; k++) {
        if (rnd() < 0.25 && f === 0) continue;
        const u = ((k + 0.5) / count - 0.5) * along;
        if (face === 0 && f === 0 && Math.abs(u - du) < 1.4) continue; // the door
        if (sun && face === 0 && f === 1 && Math.abs(u - su) < sw / 2 + 0.6) continue;
        ladakhWindow(M, x, z, ry, face, halfAt(face, y), u, y, f === 0 ? 0.9 : 1, frameCol, dentil);
      }
    }
  }
  // the door: surround, frame, a two-tier lintel, a small brushwood hood, stone steps down to the ground
  {
    const y = foot + 1.05, half = halfAt(0, y);
    M.add('trap', COL.black, onFace(x, z, ry, 0, half, du, y + 0.05, 0.012, 1.75, 2.45, 0.03), 0, K.paint);
    M.add('box', COL.wood, onFace(x, z, ry, 0, half, du, y, 0.03, 0.98, 2.08, 0.08), 0, K.wood);
    M.add('winFrame', frameCol, onFace(x, z, ry, 0, half, du, y, 0.06, 1.2, 2.25, 0.12), 0, K.wood);
    M.add('box', COL.lintel, onFace(x, z, ry, 0, half, du, y + 1.22, 0.1, 1.6, 0.12, 0.22), 0, K.wood);
    M.add('box', dentil, onFace(x, z, ry, 0, half, du, y + 1.33, 0.14, 1.8, 0.1, 0.3), 0, K.dentil);
    M.add('box', COL.brush, onFace(x, z, ry, 0, half, du, y + 1.5, 0.3, 1.9, 0.2, 0.62), 0, K.brush);
    const stepH = foot - lo;
    M.add('box', COL.footing, onFace(x, z, ry, 0, half, du, foot - stepH / 2 - 0.4, 0.45, 1.5, stepH + 0.8, 0.9), 0.05, K.stone);
    if (stepH > 0.45) M.add('box', COL.footing, onFace(x, z, ry, 0, half, du, lo + 0.1 - 0.4, 1.1, 1.6, 0.8, 0.6), 0.05, K.stone);
  }
  // a bulb over the door on some houses
  if (rnd() < 0.45) {
    const p = new THREE.Vector3().setFromMatrixPosition(onFace(x, z, ry, 0, halfAt(0, foot + 2.4), du, foot + 2.45, 0.35, 1, 1, 1));
    NIGHT_SPOTS.porch.push(p.x, p.y, p.z);
  }
  return { r: Math.max(w, d) * 0.55, roof: top + 0.6, w, d, pole };
}

/** Chorten: stepped base, bulb, spire. s is overall scale (1 = ~4.5 m). */
export function chorten(M: Merge, g: Ground, x: number, z: number, s: number, ry = 0) {
  const y0 = Math.min(g(x, z), g(x + 1.2 * s, z), g(x - 1.2 * s, z), g(x, z + 1.2 * s), g(x, z - 1.2 * s)) - 0.5;
  M.base = y0 + 0.5;
  let y = y0;
  const step = (w: number, h: number, c = COL.white) => { M.add('rbox', c, mat(x, y + h / 2, z, ry, w * s, h * s + (y === y0 ? 0.5 : 0), w * s)); y += h * s + (y === y0 ? 0.5 : 0); };
  step(2.6, 0.7);
  step(2.15, 0.45);
  step(1.8, 0.4);
  step(1.5, 0.3);
  M.add('chortenDome', COL.white, mat(x, y, z, ry, 1.0 * s, 1.15 * s, 1.0 * s));
  y += 1.1 * s;
  M.add('box', COL.white2, mat(x, y + 0.18 * s, z, ry, 0.62 * s, 0.36 * s, 0.62 * s));
  y += 0.36 * s;
  M.add('spire', COL.chortenRed, mat(x, y, z, ry, 1.0 * s, 1.5 * s, 1.0 * s));
  M.add('sphere', COL.gold, mat(x, y + 1.52 * s, z, 0, 0.09 * s, 0.09 * s, 0.09 * s));
  return 1.4 * s;
}

/** Mani wall: a long low wall capped with carved stones. */
export function maniWall(M: Merge, g: Ground, x: number, z: number, ry: number, len: number) {
  const c = Math.cos(ry), s = Math.sin(ry);
  const pieces = Math.ceil(len / 4);
  for (let k = 0; k < pieces; k++) {
    const t = (k + 0.5) / pieces - 0.5;
    const px = x + t * len * c, pz = z - t * len * s;
    const gy = g(px, pz);
    M.base = gy;
    M.add('rbox', COL.white2, mat(px, gy + 0.45, pz, ry, len / pieces + 0.05, 1.8, 1.5), 0.03);
    M.add('rbox', COL.stone, mat(px, gy + 1.45, pz, ry, len / pieces + 0.05, 0.35, 1.3), 0.08);
  }
}

/** Prayer flags: one merged, wind-animated mesh for every string in the world. */
export class Flags {
  private pos: number[] = [];
  private col: number[] = [];
  private flut: number[] = [];
  private phase: number[] = [];
  private page: number[] = []; // across and down the cloth, one page of print to each whole number down
  private idx: number[] = [];
  private line: number[] = [];
  private mid: number[] = []; // each piece of string's own middle, twice
  /** (uHead, uHeadTo: the jeep's lamps, for the flags have none of three's lights: x, y, z and strength; the way they point and the edge of the cone) */
  readonly uniforms = {
    uTime: { value: 0 }, uGust, uLit: { value: new THREE.Color(1, 1, 1) }, uShade: { value: new THREE.Color(0.62, 0.66, 0.78) },
    uHead: { value: new THREE.Vector4() }, uHeadTo: { value: new THREE.Vector4(0, 0, 1, 1) },
  };
  /** the jeep's lamps, once a frame */
  lamps(l: THREE.SpotLight) {
    const h = this.uniforms.uHead.value, d = this.uniforms.uHeadTo.value, a = l.matrixWorld.elements, b = l.target.matrixWorld.elements;
    h.set(a[12], a[13], a[14], l.intensity * 12 ** (2 - l.decay)); // (these take it to thin out with the square: right at 12 m)
    const x = b[12] - a[12], y = b[13] - a[13], z = b[14] - a[14], n = Math.hypot(x, y, z) || 1;
    d.set(x / n, y / n, z / n, Math.cos(l.angle));
  }
  private static FADED = new THREE.Color(0xb9b3a8);
  private static COLORS = [0x2f6fd0, 0xf1f0ea, 0xd2352c, 0x2f9a4a, 0xf0c02e].map((h) => new THREE.Color(h));

  string(a: THREE.Vector3, b: THREE.Vector3, sag = 0.12, size = 0.34) {
    const len = a.distanceTo(b);
    const n = Math.max(2, Math.floor(len / (size * 1.25)));
    const dir = b.clone().sub(a).setY(0).normalize();
    let prev: THREE.Vector3 | null = null;
    for (let k = 0; k <= n; k++) {
      const t = k / n;
      const p = a.clone().lerp(b, t);
      p.y -= Math.sin(t * Math.PI) * len * sag;
      if (prev) {
        this.line.push(prev.x, prev.y, prev.z, p.x, p.y, p.z);
        const m = [(prev.x + p.x) / 2, (prev.y + p.y) / 2, (prev.z + p.z) / 2];
        this.mid.push(...m, ...m);
      }
      prev = p;
      if (k === n) break;
      // (some of them newer than others: the sun bleaches them)
      const c = Flags.COLORS[k % 5].clone().multiplyScalar(0.82).lerp(Flags.FADED, 0.04 + 0.26 * Math.random() ** 2);
      const w = size * 0.5, h = size * 0.85;
      const base = this.pos.length / 3;
      const ph = Math.random() * 6.28;
      const corners: [number, number][] = [[-w, 0], [w, 0], [w, -h], [-w, -h]];
      const q = p.clone().addScaledVector(dir, size * 0.6);
      for (const [u, v] of corners) {
        this.pos.push(q.x + dir.x * u, q.y + v, q.z + dir.z * u);
        this.col.push(c.r, c.g, c.b);
        this.flut.push(-v / h);
        this.page.push(u / size + 0.5, -v / h);
        this.phase.push(ph + t * 9.0);
      }
      this.idx.push(base, base + 2, base + 1, base, base + 3, base + 2);
    }
  }

  /** a long narrow banner down a pole from `top`, its free edge out in the wind */
  banner(top: THREE.Vector3, high: number, wide: number, hex: number) {
    const rows = Math.round(high * 2.6), c = new THREE.Color(hex).multiplyScalar(0.78).lerp(Flags.FADED, 0.16), ph = Math.random() * 6.28, b0 = this.pos.length / 3;
    for (let k = 0; k <= rows; k++) {
      const t = k / rows;
      for (const e of [0, 0.5, 1]) {
        this.pos.push(top.x + e * wide * 0.85, top.y - t * high - e * (0.05 + 0.06 * Math.sin(k * 1.9)), top.z + e * wide * 0.4);
        this.col.push(c.r, c.g, c.b);
        this.flut.push(e * e * 2.2);
        this.phase.push(ph - t * high * 1.35 - e * 0.9);
        this.page.push(e, (t * high) / (wide * 1.3));
      }
      if (k < rows) for (const j of [0, 1]) { const a = b0 + k * 3 + j; this.idx.push(a, a + 1, a + 3, a + 1, a + 4, a + 3); }
    }
  }

  build(): THREE.Group {
    const group = new THREE.Group();
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    geo.setAttribute('aFlutter', new THREE.Float32BufferAttribute(this.flut, 1));
    geo.setAttribute('aPhase', new THREE.Float32BufferAttribute(this.phase, 1));
    geo.setAttribute('aPage', new THREE.Float32BufferAttribute(this.page, 2));
    const nrm = new Float32Array(this.pos.length);
    for (let i = 1; i < nrm.length; i += 3) nrm[i] = 1;
    geo.setAttribute('normal', new THREE.BufferAttribute(nrm, 3));
    const m = new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide });
    // thin cloth, as bright from behind as from before: in the sun, and in the shade of the ridges
    atTimes(this.uniforms.uLit.value, [0xffdcb4, 0.95], [0xffb480, 0.85], [0x7c8cd0, 0.2], [0x8a9cd8, 0.075]);
    atTimes(this.uniforms.uShade.value, [0xa4acd8, 0.55], [0xa4a0d8, 0.46], [0x7c8cd0, 0.2], [0x8a9cd8, 0.05]);
    m.onBeforeCompile = (sh) => {
      Object.assign(sh.uniforms, this.uniforms);
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', '#include <common>\nuniform float uTime;\nattribute float aFlutter;\nattribute float aPhase;\nattribute vec2 aPage;\nvarying vec2 vPage;\nvarying float vFold;\nvarying float vLamp;\nuniform vec4 uHead;\nuniform vec4 uHeadTo;' + GUST_GLSL)
        .replace('#include <begin_vertex>', `#include <begin_vertex>
float fl = aFlutter;
// a lull lets it hang; a gust (wind.ts) lifts it out along the wind and sets it snapping
float gust = min(gustAt(position.xz), 1.7);
float wv = (sin(uTime * 7.0 + aPhase) * 0.5 + sin(uTime * 13.0 + aPhase * 1.7) * 0.25) * (0.35 + 1.25 * gust);
float out1 = 0.05 + 0.22 * gust / (0.55 + 0.45 * gust);
transformed.x += fl * (out1 * 0.86 + wv * 0.08);
transformed.z += fl * (out1 * 0.5 + wv * 0.1);
transformed.y += min(fl, 1.0) * out1 * out1 * 1.6 + fl * wv * 0.05;
vPage = aPage;
vec3 toMe = transformed - uHead.xyz;
float far2 = dot(toMe, toMe);
vLamp = uHead.w * 0.2 / max(far2, 4.0) * smoothstep(uHeadTo.w, min(uHeadTo.w + 0.07, 1.0), dot(toMe, uHeadTo.xyz) / sqrt(far2));
vFold = 1.0 + 0.2 * min(fl, 1.0) * wv;`);
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', '#include <common>\nvarying vec2 vPage;\nvarying float vFold;\nvarying float vLamp;\nuniform vec3 uLit;\nuniform vec3 uShade;')
        .replace('#include <color_fragment>', `#include <color_fragment>
{
  // lines of prayers printed round a darker figure in the middle; from afar only a little duller for it
  vec2 q = vec2(vPage.x, fract(vPage.y)), m = smoothstep(vec2(0.08), vec2(0.13), q) * smoothstep(vec2(0.08), vec2(0.13), 1.0 - q);
  float fine = 1.0 - smoothstep(0.25, 0.7, fwidth(vPage.y) * 9.0);
  float lines = smoothstep(-0.2, 0.3, sin(q.y * 56.5)) * step(0.3, fract(sin(dot(floor(vec2(q.x * 19.0, q.y * 9.0)), vec2(12.99, 78.23))) * 43758.5));
  float ink = mix(0.38, max(lines * 0.75, 1.0 - smoothstep(0.13, 0.17, length((q - 0.5) * vec2(1.0, 0.8)))), fine);
  diffuseColor.rgb *= (1.0 - 0.42 * ink * m.x * m.y) * vFold;
  diffuseColor.rgb *= mix(uShade, uLit, ridgeSun(fogWorld()) * cloudSun(fogWorld())) + min(vLamp, 2.0) * vec3(1.0, 0.9, 0.7);
}`);
    };
    // (a mesh for each stretch of the country, over the same corners: they hang all along the way, and those behind you needn't be drawn)
    const STRETCH = 200, by = new Map<string, number[]>(), at = this.pos, box = new THREE.Box3(), v = new THREE.Vector3();
    for (let i = 0; i < this.idx.length; i += 3) {
      const a = this.idx[i] * 3, key = `${Math.floor(at[a] / STRETCH)}:${Math.floor(at[a + 2] / STRETCH)}`, l = by.get(key), t = [this.idx[i], this.idx[i + 1], this.idx[i + 2]];
      if (l) l.push(...t); else by.set(key, t);
    }
    for (const idx of by.values()) {
      const g = new THREE.BufferGeometry();
      for (const k in geo.attributes) g.setAttribute(k, geo.attributes[k]);
      g.setIndex(idx);
      box.makeEmpty();
      for (const i of idx) box.expandByPoint(v.set(at[i * 3], at[i * 3 + 1], at[i * 3 + 2]));
      g.boundingBox = box.expandByScalar(2.5).clone(); // (as far as the wind carries them)
      g.boundingSphere = box.getBoundingSphere(new THREE.Sphere());
      const mesh = new THREE.Mesh(g, m);
      mesh.userData.asIs = true;
      group.add(mesh);
    }
    const lg = new THREE.BufferGeometry();
    lg.setAttribute('position', new THREE.Float32BufferAttribute(this.line, 3));
    const string = new THREE.LineBasicMaterial({ color: 0x3a3430 });
    atNight(string.color, 0x20222c, 0.12);
    lg.setAttribute('aMid', new THREE.Float32BufferAttribute(this.mid, 3));
    // a line is a pixel wide however far it is: from afar they would be a black tangle with the flags lost in it
    string.onBeforeCompile = (sh) => {
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', '#include <common>\nattribute vec3 aMid;')
        .replace('#include <project_vertex>', `#include <project_vertex>
if (distance(aMid, cameraPosition) > 45.0 + 50.0 * fract(aMid.x * 3.7 + aMid.z * 5.3)) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);`);
    };
    const strings = new THREE.LineSegments(lg, string);
    group.add(strings);
    return group;
  }
}

type BoardLine = { text: string; size: number; color?: string };

/** The face of a signboard w by h m: lines of text (sizes in 1/512 of its width) in a dark frame. */
export function boardPicture(lines: BoardLine[], bg: string, w: number, h: number) {
  const cv = document.createElement('canvas');
  cv.width = 512;
  cv.height = Math.round((512 * h) / w);
  const ctx = cv.getContext('2d')!;
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, cv.width, cv.height);
  ctx.strokeStyle = '#1b1b1b';
  ctx.lineWidth = 10;
  ctx.strokeRect(8, 8, cv.width - 16, cv.height - 16);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const total = lines.reduce((a, l) => a + l.size * 1.25, 0);
  let y = (cv.height - total) / 2;
  for (const l of lines) {
    ctx.fillStyle = l.color ?? '#151515';
    ctx.font = `800 ${l.size}px "Arial Black", Arial, sans-serif`;
    y += l.size * 0.62;
    ctx.fillText(l.text, cv.width / 2, y, cv.width - 40);
    y += l.size * 0.63;
  }
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

/** A signboard on two posts with canvas-drawn text. */
export function signboard(lines: BoardLine[], bg: string, w: number, h: number) {
  const tex = boardPicture(lines, bg, w, h);
  const group = new THREE.Group();
  // All of it is one mesh that wears the picture (there are forty of these, and each would be eight draws): its back, its edges and
  // its posts take one dark spot of the picture's frame, each as light as it is to be
  const { width, height } = tex.image as HTMLCanvasElement, frame = new THREE.Color(0x1b1b1b).r;
  const dark = (g: THREE.BufferGeometry, hex: number, from: number, to: number) => {
    const n = g.attributes.position.count, k = new THREE.Color(hex).r / frame, col = new Float32Array(n * 3).fill(1), uv = g.attributes.uv;
    for (let i = 0; i < n; i++) if (i < from || i >= to) { uv.setXY(i, 8 / width, 1 - 8 / height); col.fill(k, i * 3, i * 3 + 3); }
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    return g;
  };
  // (the fifth side of a box is its front: points 16 to 19)
  const parts = [dark(new THREE.BoxGeometry(w, h, 0.12), 0x2a2a2a, 16, 20).translate(0, 1.8 + h / 2, 0)];
  for (const sx of [-w * 0.38, w * 0.38]) parts.push(dark(new THREE.CylinderGeometry(0.07, 0.07, 1.8 + h, 8), 0x3b3b3b, 0, 0).translate(sx, (1.8 + h) / 2 - 0.4, -0.08));
  const geo = mergeGeometries(parts, false)!;
  geo.clearGroups();
  const board = new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ map: tex, vertexColors: true }));
  board.castShadow = true;
  group.add(board);
  return group;
}
