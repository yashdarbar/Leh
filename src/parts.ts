// What the jeep is put together from: a few shapes, a collector that merges parts by material, and the one shadow for
// all of them.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { PHONE } from './quality';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

export const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
export const rb = (w: number, h: number, d: number, r = 0.04, seg = 2) => new RoundedBoxGeometry(w, h, d, seg, Math.min(r, w / 2, h / 2, d / 2) * 0.999);
export const box = (w: number, h: number, d: number) => new THREE.BoxGeometry(w, h, d);
export const cyl = (r0: number, r1: number, h: number, seg = 16) => new THREE.CylinderGeometry(r0, r1, h, seg);

/** Collects parts per material, then merges each material's parts into one mesh. */
export class Parts {
  private map = new Map<THREE.Material, THREE.BufferGeometry[]>();
  private m = new THREE.Matrix4();
  private q = new THREE.Quaternion();
  private e = new THREE.Euler();
  add(mat: THREE.Material, geo: THREE.BufferGeometry, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) {
    this.q.setFromEuler(this.e.set(rx, ry, rz, 'YXZ'));
    this.m.compose(V(x, y, z), this.q, V(1, 1, 1));
    return this.addM(mat, geo, this.m);
  }
  addM(mat: THREE.Material, geo: THREE.BufferGeometry, m: THREE.Matrix4) {
    let g = geo.clone().applyMatrix4(m);
    if (g.index) g = g.toNonIndexed();
    for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv', 'color'].includes(k)) g.deleteAttribute(k);
    if (!g.attributes.uv) g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
    let list = this.map.get(mat);
    if (!list) this.map.set(mat, (list = []));
    list.push(g);
    return g;
  }
  /** least: parts smaller than this (radius, m) throw no shadow; it is too coarse to show them */
  build(parent: THREE.Object3D, shadows = true, least = 0) {
    for (const [mat, all] of this.map) {
      const big = (g: THREE.BufferGeometry) => { g.computeBoundingSphere(); return g.boundingSphere!.radius >= least; }, casts = least ? all.filter(big) : all, list = least ? [...casts, ...all.filter((g) => !big(g))] : all;
      const mesh = new THREE.Mesh(mergeGeometries(list, false)!, mat);
      mesh.castShadow = shadows && !(mat as THREE.MeshStandardMaterial).transparent;
      mesh.receiveShadow = shadows;
      if (least) { mesh.userData.casts = casts.reduce((n, g) => n + g.attributes.position.count, 0); mesh.castShadow &&= casts.length > 0; }
      parent.add(mesh);
      list.forEach((g) => g.dispose());
    }
    this.map.clear();
  }
}

/** The spots of a shadow's picture are five to ten centimetres wide (sky.ts), and a vehicle has a hundred thousand triangles, most of
 *  them smaller than this (m). What lies closer together than that becomes one point for the sun. */
const GRAIN = PHONE ? 0.045 : 0.028;
/** the same solid out of far fewer triangles: corners that share a cell of `grain` become one, in their middle */
function coarse(p: THREE.BufferAttribute, grain: number) {
  const a = p.array as Float32Array, n = p.count, cells = new Map<number, number>(), to = new Uint32Array(n), sum: number[] = [], many: number[] = [];
  const at = (v: number) => Math.round(v / grain) + 1024;
  for (let i = 0; i < n; i++) {
    const x = a[i * 3], y = a[i * 3 + 1], z = a[i * 3 + 2], key = (at(x) * 4096 + at(y)) * 4096 + at(z);
    let c = cells.get(key);
    if (c === undefined) { cells.set(key, (c = many.length)); many.push(0); sum.push(0, 0, 0); }
    to[i] = c; many[c]++;
    sum[c * 3] += x; sum[c * 3 + 1] += y; sum[c * 3 + 2] += z;
  }
  const idx: number[] = [], had = new Set<number>(), m = many.length;
  for (let t = 0; t + 2 < n; t += 3) {
    let i = to[t], j = to[t + 1], k = to[t + 2];
    if (i === j || j === k || k === i) continue;
    // (the same three corners the same way round are the same triangle, whichever of them comes first)
    while (i > j || i > k) [i, j, k] = [j, k, i];
    const key = (i * m + j) * m + k;
    if (had.has(key)) continue;
    had.add(key);
    idx.push(i, j, k);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(Float32Array.from(sum, (v, q) => v / many[(q / 3) | 0]), 3));
  g.setIndex(idx);
  return g;
}

/**
 * One mesh that throws the shadow of everything solid under `o`, in its place: the shadow needs no materials, so what is
 * dozens of draws for the eye is one for the sun. (In the picture itself it draws nothing.) side: both, for thin sheets.
 */
export function castAsOne(o: THREE.Object3D, side: THREE.Side = THREE.FrontSide) {
  const list: THREE.BufferGeometry[] = [], at = new THREE.Matrix4();
  o.updateMatrixWorld(true);
  const inv = o.matrixWorld.clone().invert();
  o.traverse((m) => {
    if (!(m instanceof THREE.Mesh) || !m.castShadow || m.userData.forSun) return;
    m.castShadow = false;
    const g = new THREE.BufferGeometry(), from = m.geometry as THREE.BufferGeometry;
    const p = (from.index ? from.toNonIndexed() : from).attributes.position, n = m.userData.casts;
    g.setAttribute('position', n === undefined ? p.clone() : new THREE.BufferAttribute((p.array as Float32Array).slice(0, n * 3), 3));
    list.push(g.applyMatrix4(at.multiplyMatrices(inv, m.matrixWorld)));
  });
  const geo = coarse(mergeGeometries(list, false)!.attributes.position as THREE.BufferAttribute, GRAIN);
  geo.setDrawRange(0, 0);
  const mesh = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false, side }));
  mesh.castShadow = mesh.userData.forSun = true;
  mesh.onBeforeShadow = () => geo.setDrawRange(0, Infinity);
  mesh.onAfterShadow = () => geo.setDrawRange(0, 0);
  o.add(mesh);
}
