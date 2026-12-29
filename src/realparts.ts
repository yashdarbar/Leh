// Parts that every real vehicle has and that one knows at a glance whether they are right: tyres with separate blocks of
// rubber, wheels with a depth, lamps with a mirror behind the glass.
//
// A wheel's own frame: x along its axle, `side` (+1 or -1) is the way out.
import * as THREE from 'three';
import { ROUND, around, raised, sheet, span, type Face, type P2, type P3 } from './jeepbody';
import { Parts, cyl } from './parts';
import { solid } from './shapes';

const PI = Math.PI, { lerp, clamp, smoothstep } = THREE.MathUtils;

/** a solid with flat sides, from its faces (each a row of points round it): every one is turned to look away from the middle */
export function facets(faces: P3[][], mid: P3) {
  const p: number[] = [], a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), n = new THREE.Vector3(), m = new THREE.Vector3(...mid);
  for (const f of faces) for (let i = 1; i < f.length - 1; i++) {
    a.set(...f[0]); b.set(...f[i]); c.set(...f[i + 1]);
    n.copy(b).sub(a).cross(c.clone().sub(a));
    if (n.dot(a.clone().sub(m)) < 0) { const t = b.clone(); b.copy(c); c.copy(t); }
    p.push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
  g.computeVertexNormals();
  return g;
}

/** what stands on a tyre's side, raised a little: its size and make (no real one). Black is the plain rubber */
export function sidewallTexture(words: string) {
  const cv = document.createElement('canvas');
  cv.width = 2048; cv.height = 128;
  const c = cv.getContext('2d')!;
  c.fillStyle = '#b4b4b4'; c.fillRect(0, 0, 2048, 128);
  // (ribs that run round it, above and below the words)
  c.fillStyle = '#d6d6d6';
  for (const y of [16, 24, 104, 112]) c.fillRect(0, y, 2048, 3);
  c.fillStyle = '#f4f4f4';
  c.font = 'bold 44px Arial, sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle';
  for (const x of [512, 1536]) c.fillText(words, x, 64);
  c.fillStyle = '#c4c4c4';
  for (const x of [0, 1024]) for (let i = -9; i < 10; i++) c.fillRect(x + i * 13 + (x ? 0 : 0), 44, 5, 40);
  const t = new THREE.CanvasTexture(cv);
  t.anisotropy = 8;
  t.wrapS = THREE.RepeatWrapping;
  return t;
}

export interface TyreShape {
  R: number; half: number; rim: number; blocks: number; deep?: number;
  /** its sides in many small pieces, for one that has to bend (slack.ts) */
  soft?: boolean;
}
/** an all-terrain tyre: the carcass, two rows of blocks down the middle, and lugs over each shoulder and down its side */
export function tyre(Q: Parts, mat: THREE.Material, { R, half, rim, blocks, deep = 0.013, soft = false }: TyreShape) {
  const h = half, line: P2[] = [[rim - 0.004, h - 0.03], [rim + 0.006, h - 0.014], [rim + 0.018, h - 0.006], [rim + 0.022, h - 0.007], [lerp(rim, R, 0.45), h], [lerp(rim, R, 0.62), h + 0.001], [R - 0.045, h - 0.004], [R - 0.028, h - 0.012], [R - deep - 0.006, h - 0.026], [R - deep, h - 0.045], [R - deep + 0.002, h * 0.4]];
  const wall = soft ? line.flatMap((a, i): P2[] => { const b = line[i + 1] ?? a, n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 0.012)); return i === line.length - 1 ? [a] : span(0, 1, n).slice(0, -1).map((t): P2 => [lerp(a[0], b[0], t), lerp(a[1], b[1], t)]); }) : line;
  const prof = [...wall.map(([r, x]): P2 => [r, -x]), ...[...wall].reverse()];
  const g = new THREE.LatheGeometry(prof.map(([r, x]) => new THREE.Vector2(r, x)), soft ? 192 : 72), uv = g.attributes.uv, p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const r = Math.hypot(p.getX(i), p.getZ(i)), x = p.getY(i);
    uv.setXY(i, x > 0 ? -uv.getX(i) : uv.getX(i), clamp((r - rim - 0.01) / (R - 0.05 - rim), 0, 1));
  }
  Q.add(mat, g.rotateZ(PI / 2));
  const at = (a: number, x: number, r: number): P3 => [x, Math.cos(a) * r, Math.sin(a) * r], step = (2 * PI) / blocks, crown = (x: number) => R - 0.007 * (x / h) ** 2;
  // the middle: blocks with one corner cut off, turned a little, the two rows half a step apart
  for (const s of [-1, 1]) for (let k = 0; k < blocks; k++) {
    const a0 = (k + (s > 0 ? 0.5 : 0)) * step, w = step * 0.44;
    const top: P2[] = [[-w, 0.012], [w * 0.55, 0.004], [w, 0.022], [w * 0.95, h * 0.46], [-w * 0.6, h * 0.52], [-w, h * 0.4]];
    const mid: P2 = [0, h * 0.26], up = top.map(([a, x]) => at(a0 + a * s, s * x, crown(x))), low = top.map(([a, x]) => at(a0 + lerp(a, mid[0], -0.12) * s, s * lerp(x, mid[1], -0.1), R - deep - 0.002));
    Q.add(mat, facets([up, ...up.map((_, i) => { const j = (i + 1) % up.length; return [up[i], up[j], low[j], low[i]]; })], at(a0, s * mid[1], R - deep)));
  }
  // the shoulders: long and short lugs by turns
  for (const s of [-1, 1]) for (let k = 0; k < blocks; k++) {
    const long = k % 2 === 0, a0 = (k + (s > 0 ? 0.05 : 0.55)) * step, w = step * (long ? 0.41 : 0.37);
    const line: P2[] = [[h * (long ? 0.6 : 0.64), R - deep - 0.002], [h * (long ? 0.62 : 0.66), crown(h * 0.62)], [h - 0.018, crown(h) - 0.001], [h + 0.003, R - 0.024], [h + 0.004, R - (long ? 0.05 : 0.036)], [h - 0.006, R - (long ? 0.062 : 0.046)]];
    const [A, B] = [-1, 1].map((e) => line.map(([x, r], i) => at(a0 + e * w * (i === 0 ? 1.1 : i > 3 ? 0.8 : 1) + s * 0.012 * (x / h), s * x, r)));
    const under = at(a0, s * h * 0.75, R - deep - 0.02);
    Q.add(mat, facets([...line.slice(1).map((_, i) => [A[i], A[i + 1], B[i + 1], B[i]]), [...A], [...B]], under));
  }
}

const turned = (side: number, p: P2[], n = 48) => new THREE.LatheGeometry(p.map(([r, x]) => new THREE.Vector2(r, x)), n).rotateZ(-side * (PI / 2));

/** a pressed steel wheel: a dished disc with eight windows in it, on a rim with a deep well */
export function steelWheel(Q: Parts, m: { rim: THREE.Material; dark: THREE.Material; steel: THREE.Material; nut: THREE.Material }, R: number, half: number, side: number) {
  barrel(Q, m, R, half, side);
  const N = 8, r0 = 0.078, r1 = R - 0.014, w0 = lerp(r0, r1, 0.3), w1 = lerp(r0, r1, 0.87), W = 0.0385;
  /** how far out the disc stands: flat at the hub, up over a rounded shoulder, and back in to the rim */
  const dish = (r: number) => half * 0.36 + 0.02 * smoothstep(r, r0, w0) - 0.034 * smoothstep(r, w0 + 0.02, r1) ** 1.3;
  const open = (r: number) => { const k = clamp((r - (w0 + w1) / 2) / ((w1 - w0) / 2), -1, 1); return W * (0.86 + 0.2 * k) * Math.max(0, 1 - Math.abs(k) ** 3.2) ** (1 / 3.2); };
  const ks = [...span(r0, w0, 2), ...[0.004, 0.02, 0.06, 0.12, 0.25, 0.5, 0.75, 0.88, 0.94, 0.98, 0.996, 1].map((t) => lerp(w0, w1, t)), r1];
  const put = (r: number, a: number, d = 0): P3 => [side * (dish(r) - d), Math.cos(a) * r, Math.sin(a) * r];
  for (let k = 0; k < N; k++) {
    const a = (k / N) * 2 * PI, b = ((k + 1) / N) * 2 * PI;
    // (the edge of a window is rolled in)
    Q.add(m.rim, sheet((r, q) => { const o = open(r) / r, e = 0.006 * Math.max(0, 1 - Math.min(q, 1 - q) / 0.12) ** 2 * (o > 0 ? 1 : 0); return put(r, lerp(a + o, b - o, q), e); }, ks, [0, 0.05, 0.12, 0.35, 0.65, 0.88, 0.95, 1], [-side, 0, 0]));
    for (const e of [-1, 1]) {
      const c = e > 0 ? a : b, from = put((w0 + w1) / 2, c);
      Q.add(m.rim, sheet((r, t) => { const p = put(r, c + (e * open(r)) / r, 0.006 + 0.014 * t); return p; }, ks.slice(2, -1), [0, 1], [from[0] * 3 - 2 * from[0], from[1] + (Math.sin(c) * -e) * -1, from[2] + Math.cos(c) * -e]));
    }
  }
  hub(Q, m, side * half * 0.36, side, 5, 0.052);
}

/** the rim seen from outside: its flange, the bead, and the well behind; and the brake disc in it */
function barrel(Q: Parts, m: { rim: THREE.Material; dark: THREE.Material; steel: THREE.Material }, R: number, half: number, side: number) {
  const h = half - 0.012;
  // (from its outer edge in: seen from outside, all of it faces the axle)
  Q.add(m.rim, turned(side, [[R + 0.009, h - 0.012], [R + 0.014, h - 0.004], [R + 0.012, h + 0.001], [R + 0.004, h - 0.003], [R - 0.004, h - 0.012], [R - 0.01, h * 0.72], [R - 0.016, h * 0.5], [R - 0.012, h * 0.3], [R - 0.012, -h * 0.5]], 64));
  Q.add(m.dark, turned(side, [[R - 0.012, -h * 0.35], [0, -h * 0.35]], 32));
  Q.add(m.steel, turned(side, [[0.15, -0.01], [0.152, 0.006], [0.148, 0.012], [0.075, 0.012], [0.07, 0.002]], 40));
}
/** the middle: a ring of nuts and the cap over the bearing */
function hub(Q: Parts, m: { rim: THREE.Material; dark: THREE.Material; steel: THREE.Material; nut: THREE.Material }, x: number, side: number, nuts: number, at: number) {
  Q.add(m.rim, turned(side, [[0.082, -0.012], [0.08, 0], [0.074, 0.003], [0.036, 0.003], [0.034, 0]], 32), x);
  Q.add(m.dark, turned(side, [[0.036, 0], [0.035, 0.022], [0.031, 0.028], [0.02, 0.031], [0, 0.032]], 24), x);
  for (let k = 0; k < nuts; k++) {
    const a = ((k + 0.5) / nuts) * 2 * PI, y = Math.cos(a) * at, z = Math.sin(a) * at;
    Q.add(m.dark, turned(side, [[0.0165, 0.0035], [0.0155, 0.005], [0, 0.005]], 14), x, y, z);
    Q.add(m.nut, turned(side, [[0.0105, 0.004], [0.0105, 0.016], [0.008, 0.02], [0, 0.021]], 6), x, y, z);
  }
}

/** a cast wheel: six pairs of spokes with a groove between the two, dished in to the hub */
export function castWheel(Q: Parts, m: { rim: THREE.Material; dark: THREE.Material; steel: THREE.Material; nut: THREE.Material; bright: THREE.Material }, R: number, half: number, side: number) {
  barrel(Q, m, R, half, side);
  const N = 6, out = half - 0.03, X = (t: number) => out * (0.7 + 0.3 * t * t) - 0.006;
  for (let k = 0; k < N; k++) for (const s of [-1, 1]) {
    const a = (k / N) * 2 * PI + s * 0.12, b = (k / N) * 2 * PI + s * 0.215, mid: P3 = [side * X(0.5) * 0.7, Math.cos(a) * 0.13, Math.sin(a) * 0.13];
    // a spoke's section: a flat face with a sharp edge, its sides leaning back
    const face = (t: number, e: number, d: number): P3 => { const r = lerp(0.062, R - 0.01, t), w = lerp(a, b, t ** 0.8) + (e * lerp(0.021, 0.0135, t)) / r; return [side * (X(t) - d), Math.cos(w) * r, Math.sin(w) * r]; };
    const ts = [0, 0.25, 0.5, 0.75, 0.92, 1], sec: P2[] = [[-1.35, 0.034], [-1.04, 0.003], [-0.92, 0], [0.92, 0], [1.04, 0.003], [1.35, 0.034]];
    for (let i = 0; i < 5; i++) Q.add(i === 2 ? m.bright : m.rim, sheet((t, q) => face(t, lerp(sec[i][0], sec[i + 1][0], q), lerp(sec[i][1], sec[i + 1][1], q)), ts, [0, 1], [mid[0] - side * 0.05, mid[1], mid[2]]));
  }
  Q.add(m.bright, turned(side, [[R + 0.003, half - 0.0135], [R - 0.004, half - 0.0225], [R - 0.012, half - 0.034]], 64));
  Q.add(m.rim, turned(side, [[0.088, X(0) - 0.045], [0.082, X(0) - 0.004], [0.074, X(0) + 0.001], [0.036, X(0) + 0.001]], 36));
  hub(Q, m, side * X(0), side, 6, 0.055);
}

/** a ring round +z with this section (radius, how far out) */
export const ring = (p: P2[], n = 36) => new THREE.LatheGeometry(p.map(([r, z]) => new THREE.Vector2(r, z)), n).rotateX(PI / 2);
/** a glass over a round lamp, bulging out by `out` */
export const dome = (r: number, out: number, n = 32) => ring(span(0, 1, 7).map((t): P2 => [Math.max(1e-4, r * (1 - t)), out * (1 - (1 - t) ** 2)]), n);

/** the mirror bowl of a round lamp: open to +z, its rim at 0 */
export const bowl = (r: number, deep: number, hole = 0.02, n = 40) => ring(span(0, 1, 9).map((t): P2 => { const q = lerp(r, hole, t); return [q, -deep * (1 - (q / r) ** 2)]; }), n);
/** rows for a section with n sharp corners: two close together at each, so that the light does not run round it as round a bar of soap */
export const rows = (n: number, e = 0.03) => [0, ...Array.from({ length: n - 1 }, (_, i) => [i + 1 - e, i + 1 + e]).flat(), n];
/** a place t (0 to its last corner) along a line with corners */
export const along = (p: P2[], t: number): P2 => { const i = Math.min(p.length - 2, Math.max(0, Math.floor(t))), k = t - i; return [lerp(p[i][0], p[i + 1][0], k), lerp(p[i][1], p[i + 1][1], k)]; };
/** a frame round a rounded patch on f (middle c, half size h): its section as [how far out from the patch's edge, how far off f] */
export const frame = (f: Face, c: P2, h: P2, sec: P2[], from: P3, n = 9, wide: (y: number) => number = () => 1) => solid(sheet((k, t) => {
  const [p] = around(k, n), [o, d] = along(sec, t), v = c[1] + (h[1] + o) * p[1];
  return raised(f, d, from)(c[0] + (h[0] + o) * p[0] * wide(p[1]), v);
}, ROUND, rows(sec.length - 1), from));
/** its picture laid on from the front: k repeats a metre */
export function planar(g: THREE.BufferGeometry, k: number) {
  const p = g.attributes.position, uv = new Float32Array(p.count * 2);
  for (let i = 0; i < p.count; i++) { uv[i * 2] = p.getX(i) * k; uv[i * 2 + 1] = p.getY(i) * k; }
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  return g;
}
/** the net behind a grille: small six-sided holes. 8 across and 7 rows in one tile */
export function netTexture() {
  const cv = document.createElement('canvas'), N = 256;
  cv.width = cv.height = N;
  const c = cv.getContext('2d')!, w = N / 8, h = N / 8;
  c.fillStyle = '#5a5c60'; c.fillRect(0, 0, N, N);
  c.fillStyle = '#050505';
  for (let j = -1; j < 9; j++) for (let i = -1; i < 9; i++) {
    const x = (i + (j % 2 ? 0.5 : 0)) * w + w / 2, y = j * h + h / 2;
    c.beginPath();
    for (let q = 0; q < 6; q++) c.lineTo(x + Math.sin((q * PI) / 3) * w * 0.44, y + Math.cos((q * PI) / 3) * h * 0.52);
    c.fill();
  }
  const t = new THREE.CanvasTexture(cv);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
/** words on clear film */
export function decalTexture(words: string, color: string, edge: string) {
  const cv = document.createElement('canvas');
  cv.width = 512; cv.height = 160;
  const c = cv.getContext('2d')!;
  c.font = 'italic 900 150px "Arial Black", Arial, sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle';
  c.lineJoin = 'round'; c.lineWidth = 16; c.strokeStyle = edge; c.strokeText(words, 256, 88, 470);
  c.fillStyle = color; c.fillText(words, 256, 88, 470);
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  return t;
}
/** where two panels meet: a dark slot, and on both sides of it the sheet's rolled edge, which catches the light */
export function seam(f: Face, path: P2[], w: number, from: P3, off = 0.0022, lip = 0.005): [slot: THREE.BufferGeometry, lips: THREE.BufferGeometry] {
  const on = raised(f, off, from), q = new THREE.Vector3(), t = new THREE.Vector3();
  const strip = (cols: [at: number, tilt: number][][]) => {
    const pos: number[] = [], nor: number[] = [], idx: number[] = [];
    for (const col of cols) {
      const base = pos.length / 3;
      path.forEach(([u, v], i) => {
        const p = on(u, v), n = q.set(...p).sub(t.set(...f(u, v))).normalize().clone(), a = path[Math.max(0, i - 1)], b = path[Math.min(path.length - 1, i + 1)];
        const s = new THREE.Vector3(...on(...b)).sub(q.set(...on(...a))).normalize().cross(n).negate();
        for (const [at, tilt] of col) { pos.push(p[0] + s.x * at, p[1] + s.y * at, p[2] + s.z * at); q.copy(n).addScaledVector(s, tilt).normalize(); nor.push(q.x, q.y, q.z); }
        if (i) { const k = base + 2 * i; idx.push(k - 2, k, k - 1, k - 1, k, k + 1); }
      });
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
    g.setIndex(idx);
    // (each triangle the way its normals look)
    const P = g.attributes.position as THREE.BufferAttribute, N = g.attributes.normal as THREE.BufferAttribute, A = new THREE.Vector3(), B = new THREE.Vector3(), C = new THREE.Vector3(), I = g.index!.array;
    for (let i = 0; i < I.length; i += 3) {
      A.fromBufferAttribute(P, I[i]); B.fromBufferAttribute(P, I[i + 1]).sub(A); C.fromBufferAttribute(P, I[i + 2]).sub(A);
      if (B.cross(C).dot(A.fromBufferAttribute(N, I[i])) < 0) { const k = I[i + 1]; I[i + 1] = I[i + 2]; I[i + 2] = k; }
    }
    return g;
  };
  return [strip([[[-w / 2, 0], [w / 2, 0]]]), strip([[[-w / 2 - lip, 0], [-w / 2, 1]], [[w / 2, -1], [w / 2 + lip, 0]]])];
}

/** the shade right under it, and dark where each tyre stands: [x, z] of the wheels, half a tyre's width, the size of the patch (m) */
export function contactTexture(wheels: P2[], half: number, [w, l]: P2) {
  const cv = document.createElement('canvas'), k = 128 / l;
  cv.width = Math.round(w * k); cv.height = 128;
  const c = cv.getContext('2d')!, W = cv.width, H = 128;
  c.fillStyle = '#000'; c.fillRect(0, 0, W, H);
  // (soft boxes, drawn as many thin layers one over the other: no canvas filter needed)
  const soft = (x: number, y: number, hw: number, hh: number, edge: number, a: number) => { const n = 14; for (let i = 0; i < n; i++) { const e = edge * (1 - (2 * i) / (n - 1)); c.fillStyle = `rgba(255,255,255,${1 - (1 - a) ** (1 / n)})`; c.beginPath(); c.roundRect(x - hw - e, y - hh - e, 2 * (hw + e), 2 * (hh + e), Math.max(1, Math.min(hw, hh) * 0.6 + e)); c.fill(); } };
  soft(W / 2, H / 2, W / 2 - 0.5 * k, H / 2 - 0.55 * k, 0.32 * k, 0.72);
  for (const [x, z] of wheels) { soft(W / 2 + x * k, H / 2 + z * k, half * k, 0.16 * k, 0.17 * k, 0.6); soft(W / 2 + x * k, H / 2 + z * k, half * k, 0.1 * k, 0.05 * k, 0.8); }
  return new THREE.CanvasTexture(cv);
}
/** what is seen through a grille: a radiator, flat tubes with thin fins between them */
export function finsTexture() {
  const cv = document.createElement('canvas');
  cv.width = cv.height = 128;
  const c = cv.getContext('2d')!;
  c.fillStyle = '#17181a'; c.fillRect(0, 0, 128, 128);
  c.fillStyle = '#3b3d3f'; for (let x = 0; x < 128; x += 4) c.fillRect(x, 0, 1.4, 128);
  for (let y = 0; y < 128; y += 32) { c.fillStyle = '#55585b'; c.fillRect(0, y, 128, 7); c.fillStyle = '#0c0c0d'; c.fillRect(0, y + 7, 128, 4); }
  const t = new THREE.CanvasTexture(cv);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
/** a mirror bowl made of many small flat mirrors, as a lamp with a clear glass has it */
export function facetBowl(r: number, deep: number, hole: number, round = 20, rows = 5) {
  const g = ring(span(0, 1, rows).map((t): P2 => { const q = lerp(r, hole, t); return [q, -deep * (1 - (q / r) ** 2)]; }), round).toNonIndexed();
  g.computeVertexNormals();
  // (no two of them look quite the same way: that is what makes such a lamp glitter)
  const n = g.attributes.normal, v = new THREE.Vector3(), h = (k: number) => { const s = Math.sin(k * 127.1) * 43758.5453; return s - Math.floor(s) - 0.5; };
  for (let i = 0; i < n.count; i += 6) for (let k = 0; k < 6; k++) { v.fromBufferAttribute(n, i + k); v.x += 0.34 * h(i); v.y += 0.34 * h(i + 1); v.normalize(); n.setXYZ(i + k, v.x, v.y, v.z); }
  return g;
}
/** cloth rolled up and tied: it lies along x, pulled in where the straps are, not quite round and flat where it lies */
export function clothRoll(r: number, long: number, ties: number[]) {
  const end = (s: number): P2[] => [[0.0001, 0.012], [r * 0.26, 0.014], [r * 0.3, 0], [r * 0.52, 0.004], [r * 0.56, 0.014], [r * 0.6, 0.001], [r * 0.8, 0.005], [r * 0.84, 0.015], [r * 0.87, 0.004], [r * 0.95, 0.008], [r, 0.03]].map(([q, d]): P2 => [q, s * (long / 2 - d)]);
  const n = Math.round(long / 0.03), prof = [...end(-1), ...span(-long / 2 + 0.05, long / 2 - 0.05, n).map((x): P2 => [r, x]), ...end(1).reverse()];
  const g = new THREE.LatheGeometry(prof.map(([q, x]) => new THREE.Vector2(q, x)), 30), p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getY(i), a = Math.atan2(p.getX(i), p.getZ(i)), q = Math.hypot(p.getX(i), p.getZ(i)) / r;
    let k = 1 + 0.02 * Math.sin(2 * a + x * 3) + 0.014 * Math.sin(5 * a - x * 9) + 0.012 * Math.sin(x * 23 + a);
    for (const t of ties) k -= 0.075 * Math.exp(-(((x - t) / 0.035) ** 2)) * q;
    p.setX(i, p.getX(i) * k); p.setZ(i, p.getZ(i) * k);
  }
  g.computeVertexNormals();
  return g.rotateZ(PI / 2);
}
/** a flat band round something that lies along x: its middle, how far it is round it (a radius for each direction) */
export const band = (x: number, wide: number, at: (a: number) => P2, from: P3) => solid(sheet((a, t) => { const [y, z] = at(a), [e, d] = along([[-1, -0.003], [-1, 0.0035], [1, 0.0035], [1, -0.003]], t), l = Math.hypot(y - from[1], z - from[2]) || 1; return [x + (e * wide) / 2, y + ((y - from[1]) / l) * d, z + ((z - from[2]) / l) * d]; }, span(0, 2 * PI, 32), rows(3), from));
export { around, ROUND, cyl, solid };
