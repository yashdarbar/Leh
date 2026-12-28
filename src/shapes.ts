// Shapes that are drawn by a line or by slices, for the vehicles and the motorcycle's rider: a skin over cross-sections,
// a tube along a curve, a rod between two points, a bent sheet. And the number plates and the dials.
import * as THREE from 'three';
import { V } from './parts';

type P3 = [number, number, number];

/** a surface over a grid of points, `nu` round and `nv` along; closed: the last of a row joins the first */
export function skin(nu: number, nv: number, closed: boolean, at: (u: number, v: number, out: THREE.Vector3) => void, caps = false) {
  const p: number[] = [], idx: number[] = [], o = V(0, 0, 0), w = closed ? nu : nu + 1;
  for (let v = 0; v <= nv; v++) for (let u = 0; u < w; u++) { at(u / nu, v / nv, o); p.push(o.x, o.y, o.z); }
  for (let v = 0; v < nv; v++) for (let u = 0; u < nu; u++) {
    const a = v * w + u, b = v * w + ((u + 1) % w), c = a + w, d = b + w;
    idx.push(a, b, c, b, d, c);
  }
  if (caps) for (const v of [0, nv]) {
    const mid = V(0, 0, 0), first = p.length / 3;
    for (let u = 0; u < w; u++) mid.add(V(p[(v * w + u) * 3], p[(v * w + u) * 3 + 1], p[(v * w + u) * 3 + 2]));
    mid.divideScalar(w);
    p.push(mid.x, mid.y, mid.z);
    for (let u = 0; u < nu; u++) { const a = v * w + u, b = v * w + ((u + 1) % w); if (v) idx.push(a, b, first); else idx.push(b, a, first); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/** one slice of a loft: where along z, its middle (x, y), half its width, its height above and below the middle; and how
 *  square it is (2: an ellipse, more: a box with round corners) */
export type Slice = [z: number, x: number, y: number, w: number, up: number, down: number, sq?: number];

/** a smooth skin over slices along z, closed at both ends */
export function loft(slices: Slice[], seg = 20, steps = 4) {
  if (slices[0][0] > slices[slices.length - 1][0]) slices = [...slices].reverse();
  const n = slices.length - 1, s: number[][] = slices.map(([z, x, y, w, up, down, sq = 2.6]) => [z, x, y, w, up, down, sq]), a = [0, 0, 0, 0, 0, 0, 0];
  return skin(seg, n * steps, true, (u, v, out) => {
    const f = v * n, i = Math.min(n - 1, Math.floor(f)), t = f - i;
    for (let k = 0; k < 7; k++) {
      const p1 = s[i][k], p2 = s[i + 1][k], p0 = i ? s[i - 1][k] : 2 * p1 - p2, p3 = i < n - 1 ? s[i + 2][k] : 2 * p2 - p1;
      a[k] = p1 + 0.5 * t * (p2 - p0 + t * (2 * p0 - 5 * p1 + 4 * p2 - p3 + t * (3 * (p1 - p2) + p3 - p0)));
      if (k === 0) a[k] = Math.min(Math.max(a[k], Math.min(p1, p2)), Math.max(p1, p2));
      else if (k > 2 && k < 6) a[k] = Math.max(a[k], 0.001);
    }
    const c = Math.cos(u * 2 * Math.PI), d = Math.sin(u * 2 * Math.PI), e = 2 / a[6];
    out.set(a[1] + a[3] * Math.sign(c) * Math.abs(c) ** e, a[2] + (d > 0 ? a[4] : a[5]) * Math.sign(d) * Math.abs(d) ** e, a[0]);
  }, true);
}

/** a round tube through these points */
export const tube = (pts: P3[], r: number, seg = 8, steps = 5, closed = false) =>
  new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map((p) => V(...p)), closed, 'centripetal'), (pts.length - (closed ? 0 : 1)) * steps, r, seg, closed);

/** a straight rod from a to b, with closed ends */
export function rod(a: P3, b: P3, r0: number, r1 = r0, seg = 10) {
  const from = V(...a), way = V(...b).sub(from), h = way.length();
  return new THREE.CylinderGeometry(r1, r0, h, seg).translate(0, h / 2, 0).applyQuaternion(new THREE.Quaternion().setFromUnitVectors(V(0, 1, 0), way.divideScalar(h))).translate(...a);
}

/** all of one colour (for materials with vertexColors, so that many colours are one draw) */
export function tint(g: THREE.BufferGeometry, color: number) {
  const n = g.attributes.position.count, a = new Float32Array(n * 3), c = new THREE.Color(color);
  for (let i = 0; i < n; i++) c.toArray(a, i * 3);
  g.setAttribute('color', new THREE.BufferAttribute(a, 3));
  return g;
}

/** the other side's: across from it */
export function mirrored(g: THREE.BufferGeometry) {
  const out = (g.index ? g.toNonIndexed() : g.clone()).scale(-1, 1, 1);
  for (const a of Object.values(out.attributes) as THREE.BufferAttribute[]) for (let i = 0; i < a.count; i += 3) for (let k = 0; k < a.itemSize; k++) {
    const t = a.getComponent(i + 1, k);
    a.setComponent(i + 1, k, a.getComponent(i + 2, k)); a.setComponent(i + 2, k, t);
  }
  return out;
}

/** an Indian number plate, in one line or two */
export function plateTexture(lines: string[]) {
  const cv = document.createElement('canvas'), h = lines.length > 1 ? 256 : 112;
  cv.width = 512; cv.height = h;
  const c = cv.getContext('2d')!;
  c.fillStyle = '#f4f3ee'; c.fillRect(0, 0, 512, h);
  c.strokeStyle = '#111'; c.lineWidth = 7; c.strokeRect(6, 6, 500, h - 12);
  c.fillStyle = '#1d4fa0'; c.fillRect(12, 12, 44, h - 24);
  c.fillStyle = '#fff'; c.font = 'bold 21px Arial, sans-serif'; c.textAlign = 'center'; c.fillText('IND', 34, h - 24);
  c.fillStyle = '#111'; c.textBaseline = 'middle';
  c.font = `bold ${lines.length > 1 ? 104 : 74}px "Arial Narrow", Arial, sans-serif`;
  lines.forEach((l, i) => c.fillText(l, 284, lines.length > 1 ? 72 + i * 114 : 60, 430));
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

/** the same sheet, seen from its other side */
export function inward(g: THREE.BufferGeometry) {
  const i = g.index!.array, n = g.attributes.normal.array;
  for (let k = 0; k < i.length; k += 3) { const t = i[k + 1]; i[k + 1] = i[k + 2]; i[k + 2] = t; }
  for (let k = 0; k < n.length; k++) n[k] *= -1;
  return g;
}

/** a closed shape, turned right side out */
export function solid(g: THREE.BufferGeometry) {
  const i = g.index!.array, [a, b, c] = [V(0, 0, 0), V(0, 0, 0), V(0, 0, 0)], p = g.attributes.position as THREE.BufferAttribute;
  let v = 0;
  for (let k = 0; k < i.length; k += 3) v += a.fromBufferAttribute(p, i[k]).dot(b.fromBufferAttribute(p, i[k + 1]).cross(c.fromBufferAttribute(p, i[k + 2])));
  return v < 0 ? inward(g) : g;
}

/** the angle a dial's hand stands at, for 0..1 of its scale (0 is straight up) */
export const swing = (k: number) => 2.3 - 4.6 * THREE.MathUtils.clamp(k, 0, 1);
/** the two dials side by side: revs (their full scale and the red), and speed */
export function dialsTexture(full: number, red: number, speed: number) {
  const cv = document.createElement('canvas');
  cv.width = 512; cv.height = 256;
  const c = cv.getContext('2d')!;
  c.fillStyle = '#0b0c0e'; c.fillRect(0, 0, 512, 256);
  c.textAlign = 'center'; c.textBaseline = 'middle';
  const dial = (x0: number, end: number, step: number, every: number, what: (v: number) => string, name: string) => {
    for (let v = 0, k = 0; v <= end + 1e-6; v += step, k++) {
      const a = -Math.PI / 2 - swing(v / end), big = k % every === 0, x = Math.cos(a), y = Math.sin(a), r = big ? 94 : 103;
      c.lineWidth = big ? 5 : 3; c.beginPath(); c.moveTo(x0 + x * r, 128 + y * r); c.lineTo(x0 + x * 114, 128 + y * 114); c.stroke();
      if (big) c.fillText(what(v), x0 + x * 72, 128 + y * 72);
    }
    c.font = '18px Arial, sans-serif'; c.fillText(name, x0, 182);
  };
  c.strokeStyle = '#c23a1e'; c.lineWidth = 10; c.beginPath(); c.arc(128, 128, 109, -Math.PI / 2 - swing(red / full), -Math.PI / 2 - swing(1)); c.stroke();
  c.strokeStyle = c.fillStyle = '#efece2';
  c.font = 'bold 32px Arial, sans-serif'; dial(128, full, 500, 2, (v) => String(v / 1000), 'x1000');
  c.font = 'bold 28px Arial, sans-serif'; dial(384, speed, 10, 2, String, 'km/h');
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}
