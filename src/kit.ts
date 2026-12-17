// Kit of parts from research-notes.md: Ladakhi house, monastery blocks,
// chorten, mani wall, prayer flags, signboards. Static parts are merged into
// one vertex-coloured mesh per area.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';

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
};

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
  spire: new THREE.LatheGeometry(
    [[0.0, 0], [0.26, 0], [0.24, 0.12], [0.2, 0.14], [0.19, 0.26], [0.16, 0.28], [0.15, 0.4], [0.12, 0.42], [0.11, 0.54], [0.08, 0.56], [0.06, 0.8], [0.14, 0.84], [0.0, 1.0]].map(([r, y]) => new THREE.Vector2(r, y)),
    10,
  ),
};
for (const g of Object.values(cache)) {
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

export type Ground = (x: number, z: number) => number;

export class Merge {
  private geos: THREE.BufferGeometry[] = [];
  tris = 0;

  add(kind: keyof typeof cache, color: number, m: THREE.Matrix4, jitter = 0) {
    const g = cache[kind].clone();
    g.applyMatrix4(m);
    const n = g.attributes.position.count;
    const col = new Float32Array(n * 3);
    tmpC.setHex(color);
    if (jitter) tmpC.offsetHSL(0, 0, (Math.random() - 0.5) * jitter);
    for (let i = 0; i < n; i++) { col[i * 3] = tmpC.r; col[i * 3 + 1] = tmpC.g; col[i * 3 + 2] = tmpC.b; }
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    this.tris += (g.index ? g.index.count : n) / 3;
    this.geos.push(g);
  }

  /** Box placed by its local frame: centre (lx, ly, lz) relative to an origin rotated by ry. */
  local(kind: keyof typeof cache, color: number, ox: number, oy: number, oz: number, ry: number,
    lx: number, ly: number, lz: number, sx: number, sy: number, sz: number, jitter = 0) {
    const c = Math.cos(ry), s = Math.sin(ry);
    this.add(kind, color, mat(ox + lx * c + lz * s, oy + ly, oz - lx * s + lz * c, ry, sx, sy, sz), jitter);
  }

  build(material: THREE.Material, castShadow = true): THREE.Mesh | null {
    if (!this.geos.length) return null;
    const geo = mergeGeometries(this.geos, false)!;
    this.geos.forEach((g) => g.dispose());
    this.geos = [];
    geo.computeBoundingSphere();
    const mesh = new THREE.Mesh(geo, material);
    mesh.castShadow = castShadow;
    mesh.receiveShadow = true;
    mesh.matrixAutoUpdate = false;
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
 *  (x, y, z). Filled as the props are built. */
export const NIGHT_SPOTS = { panes: [] as number[], porch: [] as number[] };

function windows(M: Merge, x: number, base: number, z: number, ry: number, w: number, d: number, floors: number, rnd: () => number, faces = 4) {
  const cr = Math.cos(ry), sr = Math.sin(ry);
  for (let f = 0; f < floors; f++) {
    const y = base + 1.6 + f * 2.9;
    for (let face = 0; face < faces; face++) {
      const along = face % 2 === 0 ? w : d;
      const count = Math.max(1, Math.floor(along / 3.2));
      for (let k = 0; k < count; k++) {
        if (rnd() < 0.25 && f === 0) continue;
        const t = (k + 0.5) / count - 0.5;
        const fa = face * (Math.PI / 2);
        const half = face % 2 === 0 ? d / 2 : w / 2;
        const lx = t * along, lz = half + 0.02;
        const c = Math.cos(fa), s = Math.sin(fa);
        const wx = lx * c + lz * s, wz = -lx * s + lz * c;
        M.local('box', COL.frame, x, y, z, ry, wx, 0, wz, face % 2 === 0 ? 0.95 : 0.14, 1.05, face % 2 === 0 ? 0.14 : 0.95);
        M.local('box', COL.lintel, x, y + 0.66, z, ry, wx, 0, wz, face % 2 === 0 ? 1.35 : 0.2, 0.2, face % 2 === 0 ? 0.2 : 1.35);
        // the pane, just proud of the frame, for the night
        const nlx = s, nlz = c, px = wx + nlx * 0.08, pz = wz + nlz * 0.08;
        NIGHT_SPOTS.panes.push(x + px * cr + pz * sr, y, z - px * sr + pz * cr, nlx * cr + nlz * sr, -nlx * sr + nlz * cr);
      }
    }
  }
}

/** Whitewashed flat-roof house with brushwood roof band. Returns footprint radius. */
export function house(M: Merge, g: Ground, x: number, z: number, ry: number, rnd: () => number, opts: { w?: number; d?: number; floors?: number; color?: number } = {}) {
  const w = opts.w ?? 7 + rnd() * 5;
  const d = opts.d ?? 6 + rnd() * 4;
  const floors = opts.floors ?? (rnd() < 0.6 ? 2 : 1);
  const h = floors * 2.9 + 0.4;
  const [lo, hi] = groundSpan(g, x, z, ry, w, d);
  const base = hi - 0.2;
  const color = opts.color ?? (rnd() < 0.82 ? COL.white : COL.mud);
  const bottom = lo - 1.2;
  M.add('rbox', color, mat(x, (bottom + base + h) / 2, z, ry, w, base + h - bottom, d), 0.04);
  // plinth in mud colour where the slope exposes it
  if (base - lo > 0.6) M.add('box', COL.mud, mat(x, (bottom + base) / 2, z, ry, w + 0.3, base - bottom, d + 0.3));
  // brushwood band along the roof edge
  M.add('box', COL.brush, mat(x, base + h + 0.22, z, ry, w + 0.25, 0.5, d + 0.25), 0.05);
  M.add('box', color, mat(x, base + h + 0.05, z, ry, w - 0.6, 0.2, d - 0.6));
  // fodder stack on a roof corner
  if (rnd() < 0.6) M.local('rbox', 0xa88a56, x, base + h + 0.7, z, ry, w * 0.28, 0, -d * 0.25, w * 0.3, 1.0, d * 0.35, 0.08);
  windows(M, x, base, z, ry, w, d, floors, rnd);
  // door
  M.local('box', COL.wood, x, base + 1.05, z, ry, w * 0.2, 0, d / 2 + 0.03, 1.1, 2.1, 0.12);
  // a bulb over the door on some houses
  if (rnd() < 0.45) {
    const lx = w * 0.2, lz = d / 2 + 0.35;
    NIGHT_SPOTS.porch.push(x + lx * Math.cos(ry) + lz * Math.sin(ry), base + 2.45, z - lx * Math.sin(ry) + lz * Math.cos(ry));
  }
  return { r: Math.max(w, d) * 0.55, roof: base + h + 0.5, w, d };
}

/** Chorten: stepped base, bulb, spire. s is overall scale (1 = ~4.5 m). */
export function chorten(M: Merge, g: Ground, x: number, z: number, s: number, ry = 0) {
  const y0 = Math.min(g(x, z), g(x + 1.2 * s, z), g(x - 1.2 * s, z), g(x, z + 1.2 * s), g(x, z - 1.2 * s)) - 0.5;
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
  private idx: number[] = [];
  private line: number[] = [];
  readonly uniforms = { uTime: { value: 0 } };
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
      if (prev) this.line.push(prev.x, prev.y, prev.z, p.x, p.y, p.z);
      prev = p;
      if (k === n) break;
      const c = Flags.COLORS[k % 5].clone().multiplyScalar(0.82);
      const w = size * 0.5, h = size * 0.85;
      const base = this.pos.length / 3;
      const ph = Math.random() * 6.28;
      const corners: [number, number][] = [[-w, 0], [w, 0], [w, -h], [-w, -h]];
      const q = p.clone().addScaledVector(dir, size * 0.6);
      for (const [u, v] of corners) {
        this.pos.push(q.x + dir.x * u, q.y + v, q.z + dir.z * u);
        this.col.push(c.r, c.g, c.b);
        this.flut.push(-v / h);
        this.phase.push(ph + t * 9.0);
      }
      this.idx.push(base, base + 2, base + 1, base, base + 3, base + 2);
    }
  }

  build(): THREE.Group {
    const group = new THREE.Group();
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    geo.setAttribute('aFlutter', new THREE.Float32BufferAttribute(this.flut, 1));
    geo.setAttribute('aPhase', new THREE.Float32BufferAttribute(this.phase, 1));
    const nrm = new Float32Array(this.pos.length);
    for (let i = 1; i < nrm.length; i += 3) nrm[i] = 1;
    geo.setAttribute('normal', new THREE.BufferAttribute(nrm, 3));
    geo.setIndex(this.idx);
    geo.computeBoundingSphere();
    const m = new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide });
    m.onBeforeCompile = (sh) => {
      sh.uniforms.uTime = this.uniforms.uTime;
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', '#include <common>\nuniform float uTime;\nattribute float aFlutter;\nattribute float aPhase;')
        .replace('#include <begin_vertex>', `#include <begin_vertex>
float fl = aFlutter;
float wv = sin(uTime * 7.0 + aPhase) * 0.5 + sin(uTime * 13.0 + aPhase * 1.7) * 0.25;
transformed.x += fl * (0.16 + wv * 0.1);
transformed.z += fl * (0.07 + wv * 0.12);
transformed.y += fl * wv * 0.05;`);
    };
    const mesh = new THREE.Mesh(geo, m);
    mesh.frustumCulled = false;
    group.add(mesh);
    const lg = new THREE.BufferGeometry();
    lg.setAttribute('position', new THREE.Float32BufferAttribute(this.line, 3));
    group.add(new THREE.LineSegments(lg, new THREE.LineBasicMaterial({ color: 0x3a3430 })));
    return group;
  }
}

/** A signboard on two posts with canvas-drawn text. */
export function signboard(lines: { text: string; size: number; color?: string }[], bg: string, w: number, h: number) {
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
  const group = new THREE.Group();
  const board = new THREE.Mesh(new THREE.BoxGeometry(w, h, 0.12), [
    ...Array(4).fill(new THREE.MeshLambertMaterial({ color: 0x2a2a2a })),
    new THREE.MeshLambertMaterial({ map: tex }),
    new THREE.MeshLambertMaterial({ color: 0x2a2a2a }),
  ]);
  board.position.y = 1.8 + h / 2;
  board.castShadow = true;
  group.add(board);
  const postMat = new THREE.MeshLambertMaterial({ color: 0x3b3b3b });
  for (const sx of [-w * 0.38, w * 0.38]) {
    const p = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 1.8 + h, 8), postMat);
    p.position.set(sx, (1.8 + h) / 2 - 0.4, -0.08);
    p.castShadow = true;
    group.add(p);
  }
  return group;
}
