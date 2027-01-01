// What stands far off, drawn with fewer triangles.
//
// A monastery has thirty thousand triangles. From half a kilometre away a pixel of the screen is as wide as one of its
// windows, and on a phone as its door: most of those triangles are then smaller than a pixel, and the graphics card
// works on every one of them to show nothing. So whatever is large has a few lighter versions of itself, each good to so
// many centimetres (its grain), and wears the lightest whose grain is less than half a pixel where it stands. That
// depends on the screen and the lens: a phone changes over sooner than a big monitor, and a zoomed-in photo later.
//
// The lighter versions of buildings are worked out here, by letting corners that lie closer together than the grain
// become one. They share the corners of the full one, so each costs no more than a list of numbers. It is done
// bit by bit while the game runs, the nearest first; until then the full one is drawn.
import * as THREE from 'three';
import type { Steps } from './breath';

/** how coarse the lighter versions are (m) */
const GRAINS = [0.05, 0.13, 0.33, 0.8];
/** not worth it for less (triangles) */
const LEAST = 500;

interface Level { grain: number; geo: THREE.BufferGeometry }
interface One { mesh: THREE.Mesh; at: THREE.Vector3; r: number; levels: Level[] }

export class Lighter {
  private list: One[] = [];
  private todo: One[] = [];
  private work: Steps | null = null;
  private eye = new THREE.Vector3(1e9, 0, 0);
  private wide = 0;

  /** this one wears these from a distance on: the full one first (grain 0), then lighter and lighter */
  put(mesh: THREE.Mesh, levels: Level[]) {
    const im = mesh as THREE.InstancedMesh, own = im.isInstancedMesh ? im.boundingSphere : (mesh.geometry.boundingSphere ?? (mesh.geometry.computeBoundingSphere(), mesh.geometry.boundingSphere));
    const s = own!.clone().applyMatrix4(mesh.matrixWorld), one: One = { mesh, at: s.center, r: s.radius, levels };
    this.list.push(one);
    return one;
  }

  /** everything large in here that stands still gets lighter versions, in time. (Call when it is all in its place.) asIs: in
   *  userData, for what its shader moves about */
  thin(root: THREE.Object3D) {
    root.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh || (m as THREE.InstancedMesh).isInstancedMesh || m.userData.asIs || m.userData.forSun || !m.frustumCulled || Array.isArray(m.material) || (m.material as THREE.ShaderMaterial).isShaderMaterial) return;
      const g = m.geometry;
      if (g.drawRange.count !== Infinity || g.groups.length || (g.index ?? g.attributes.position).count / 3 < LEAST || this.list.some((q) => q.mesh === m)) return;
      this.todo.push(this.put(m, [{ grain: 0, geo: g }]));
    });
  }

  /** work at them for so long (ms) */
  make(ms: number) {
    if (!this.work) {
      if (!this.todo.length) return;
      const far = (q: One) => q.at.distanceTo(this.eye) - q.r;
      let n = 0;
      this.todo.forEach((q, i) => { if (far(q) < far(this.todo[n])) n = i; });
      this.work = this.lighten(this.todo.splice(n, 1)[0]);
    }
    for (const end = performance.now() + ms; performance.now() < end;) if (this.work.next().done) { this.work = null; this.wide = 0; break; }
  }

  private *lighten(one: One): Steps {
    const full = one.levels[0].geo;
    let from = full.index?.array;
    if (!from) { from = new Uint32Array(full.attributes.position.count); for (let i = 0; i < from.length; i++) from[i] = i; yield; }
    for (const grain of GRAINS) {
      if ((2 * one.r) / grain > 8000) continue;
      const idx: Uint32Array = yield* cluster(full, from, grain);
      // (hardly any fewer: not worth another one)
      if (idx.length > from.length * 0.8) continue;
      const geo = new THREE.BufferGeometry();
      for (const k in full.attributes) geo.setAttribute(k, full.attributes[k]);
      geo.setIndex(new THREE.BufferAttribute(full.attributes.position.count < 65536 ? new Uint16Array(idx) : idx, 1));
      geo.boundingSphere = full.boundingSphere;
      geo.boundingBox = full.boundingBox;
      one.levels.push({ grain, geo });
      from = idx;
      if (idx.length < 300) break;
    }
  }

  /** once a frame. high: how many pixels the picture is high */
  update(camera: THREE.PerspectiveCamera, high: number) {
    // half a pixel, one metre off
    const half = 1 / (high * camera.projectionMatrix.elements[5]), e = camera.position;
    if (Math.abs(half / this.wide - 1) < 0.02 && e.distanceToSquared(this.eye) < 4) return;
    this.wide = half;
    this.eye.copy(e);
    for (const { mesh, at, r, levels } of this.list) {
      const fine = half * Math.max(0, at.distanceTo(e) - r);
      let k = levels.length - 1;
      while (k > 0 && levels[k].grain > fine) k--;
      if (mesh.geometry !== levels[k].geo) mesh.geometry = levels[k].geo;
    }
  }
}

/** The triangles that are left when corners in the same cell of `grain` are one. Each cell keeps a corner for every way its
 *  surfaces face and for every colour, so that edges stay sharp and nothing takes its neighbour's paint. */
function* cluster(g: THREE.BufferGeometry, from: ArrayLike<number>, grain: number): Steps<Uint32Array> {
  const p = g.attributes.position, n = g.attributes.normal, c = g.attributes.color, kind = g.attributes.aKind, P = p.array, N = n?.array, C = c?.array, K = kind?.array;
  const count = p.count, cell = new Float64Array(count), to = new Int32Array(count).fill(-1);
  let size = 1024;
  while (size < count * 2) size *= 2;
  const keys = new Float64Array(size).fill(-1), vals = new Int32Array(size);
  yield;
  if (!g.boundingBox) { g.computeBoundingBox(); yield; }
  const { min } = g.boundingBox!, k = 1 / grain;
  const out = new Uint32Array(from.length);
  let m = 0;
  const one = (i: number) => {
    if (to[i] >= 0) return to[i];
    const at = (Math.floor((P[i * 3] - min.x) * k) * 8192 + Math.floor((P[i * 3 + 2] - min.z) * k)) * 4096 + Math.floor((P[i * 3 + 1] - min.y) * k);
    let look = 0;
    if (N) look = Math.round(N[i * 3] * 1.4 + 1.4) * 9 + Math.round(N[i * 3 + 1] * 1.4 + 1.4) * 3 + Math.round(N[i * 3 + 2] * 1.4 + 1.4);
    if (C) for (let q = 0; q < 3; q++) look = look * 4 + Math.min(3, Math.floor(C[i * c.itemSize + q] * 4));
    if (K) look = look * 12 + Math.floor(K[i]); // (what it is made of; some have a shade of it behind the point)
    cell[i] = at;
    const key = at * 32768 + (look % 32768);
    let h = (Math.abs(Math.floor((at % 1048573) * 31 + look * 131)) || 0) % size; // (a whole number whatever comes in, or the search below never ends)
    while (keys[h] !== -1 && keys[h] !== key) h = (h + 1) % size;
    if (keys[h] === -1) { keys[h] = key; vals[h] = i; }
    return (to[i] = vals[h]);
  };
  for (let t = 0; t + 2 < from.length; t += 3) {
    if (t % 1536 === 1533) yield;
    const a = one(from[t]), b = one(from[t + 1]), d = one(from[t + 2]);
    if (cell[a] === cell[b] || cell[b] === cell[d] || cell[d] === cell[a]) continue;
    out[m++] = a; out[m++] = b; out[m++] = d;
  }
  return out.slice(0, m);
}
