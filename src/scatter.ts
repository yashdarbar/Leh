import * as THREE from 'three';

// Trees, bushes, boulders: thousands of things from a handful of shapes.
//
// Each shape is one instanced draw for the whole map. Which of its copies go into it is chosen on the way: those in
// view, not behind a hill (hidden.ts looks at them a patch of land at a time) and near enough to be worth it, each with
// its light stand-in from a distance on (the scanned rocks have two: rocks.ts). The choice holds for a few metres or degrees of the camera's movement, then it
// is made again; nothing about it is worked out per frame.

const PATCH = 100; // m
const RIM = 0.12; // how much wider than the view the choice is (radians), so it lasts through a small turn

/** its shapes, from the finest to the lightest; from how far off each is taken (m, or so many times its own size: `sized`), how many
 *  of it there can be, and how many there are now */
interface Kind { near: THREE.InstancedMesh; forms: THREE.InstancedMesh[]; from: number[]; sized: boolean; room: number[]; n: number[]; radius: number; top: number; girth: number }
/** far: how far off anything in it is still drawn (m) */
interface Patch { x: number; z: number; d: number; far: number; lo: number; hi: number; r: number; items: number[]; seen: { visible: boolean }; box: THREE.Box3 }

export class Scatter {
  readonly group = new THREE.Group();
  readonly patches: Patch[] = [];
  private kinds: Kind[] = [];
  private kindOf = new Map<THREE.BufferGeometry, number>();
  private count: number[] = [];
  // the copies: their kind, place, size, how far off they are still drawn, and which of the two shapes they wear
  private kind: number[] = [];
  private at: number[] = [];
  private reach: number[] = [];
  private isFar: number[] = [];
  private mats: number[] = [];
  private cols: number[] = [];

  private eye = new THREE.Vector3(1e9, 0, 0);
  private look = new THREE.Vector3();
  private fov = 0;
  private age = 0;
  private wide = new THREE.PerspectiveCamera();
  private frustum = new THREE.Frustum();
  private pm = new THREE.Matrix4();

  /** shadows: whether these throw them (then what stands near by is kept even out of view) */
  constructor(private material: (g: THREE.BufferGeometry) => THREE.Material, private shadows: boolean, private receive: (g: THREE.BufferGeometry) => boolean, private lod: number) {}

  /** where nothing may lie (r: about how big it is), and the things that were left out for it */
  keepOff: ((x: number, z: number, r: number) => boolean) | null = null;
  readonly left: { x: number; z: number }[] = [];

  /** reach: how far off it is still drawn (m). Says whether it lies there: not if it was left out. */
  add(geo: THREE.BufferGeometry, m: THREE.Matrix4, c: THREE.Color, reach = 1e9) {
    const x = m.elements[12], z = m.elements[14];
    if (this.keepOff?.(x, z, geo.attributes.leaf ? 0.7 : Math.min(2, m.getMaxScaleOnAxis()))) { this.left.push({ x, z }); return false; }
    let k = this.kindOf.get(geo);
    if (k === undefined) { this.kindOf.set(geo, (k = this.count.length)); this.count.push(0); }
    this.count[k]++;
    const e = m.elements;
    this.kind.push(k); this.at.push(e[12], e[13], e[14], m.getMaxScaleOnAxis()); this.reach.push(reach); this.isFar.push(0);
    this.mats.push(...e); this.cols.push(c.r, c.g, c.b);
    return true;
  }

  build() {
    // (the stand-ins are further off than shadows are drawn)
    const make = (geo: THREE.BufferGeometry, n: number, off = false) => {
      const im = new THREE.InstancedMesh(geo, this.material(geo), n);
      im.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      im.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(n * 3), 3).setUsage(THREE.DynamicDrawUsage);
      im.castShadow = this.shadows && !off;
      im.receiveShadow = this.receive(geo) && !off;
      const some = geo.userData.cast as number | undefined;
      if (some && im.castShadow) {
        im.onBeforeShadow = () => geo.setDrawRange(0, some);
        im.onAfterShadow = () => geo.setDrawRange(0, Infinity);
      }
      im.frustumCulled = false;
      im.matrixAutoUpdate = false;
      im.count = 0;
      this.group.add(im);
      return im;
    };
    for (const [geo, k] of this.kindOf) {
      const far = geo.userData.far as THREE.BufferGeometry | undefined, levels = geo.userData.levels as { geo: THREE.BufferGeometry; from: number }[] | undefined, all = this.count[k];
      if (far) { far.userData.shape = geo.userData.shape; far.userData.small = geo.userData.small; far.userData.off = true; }
      geo.computeBoundingSphere();
      geo.computeBoundingBox();
      const s = geo.boundingSphere!, b = geo.boundingBox!, near = make(geo, levels ? Math.min(all, 400) : all), forms = [near], from = [0];
      if (far) { forms.push(make(far, all, true)); from.push((geo.attributes.leaf ? 72 : 95) * this.lod); }
      // (only so many are ever near enough for the finer ones)
      levels?.forEach((l, i) => { l.geo.userData.scan = true; forms.push(make(l.geo, i ? all : Math.min(all, 2500), i > 0)); from.push(l.from * this.lod); });
      this.kinds[k] = { near, forms, from, sized: !!levels, room: forms.map((m) => m.instanceMatrix.count), n: forms.map(() => 0), radius: s.radius + s.center.length(), top: s.center.y + s.radius,
        girth: Math.min((s.radius + s.center.length()) * 0.6, Math.max(-b.min.x, b.max.x, -b.min.z, b.max.z)) }; // (a poplar is high, not wide)
    }
    const byPlace = new Map<string, Patch>();
    for (let i = 0; i < this.kind.length; i++) {
      const x = this.at[i * 4], y = this.at[i * 4 + 1], z = this.at[i * 4 + 2], K = this.kinds[this.kind[i]], s = this.at[i * 4 + 3];
      const px = Math.floor(x / PATCH), pz = Math.floor(z / PATCH), key = `${px}:${pz}`;
      let p = byPlace.get(key);
      if (!p) byPlace.set(key, (p = { x: (px + 0.5) * PATCH, z: (pz + 0.5) * PATCH, d: 0, far: 0, lo: 1e9, hi: -1e9, r: 0, items: [], seen: { visible: true }, box: new THREE.Box3() }));
      p.items.push(i);
      p.far = Math.max(p.far, this.reach[i]);
      p.lo = Math.min(p.lo, y - 1); p.hi = Math.max(p.hi, y + K.top * s);
      p.box.expandByPoint(this.look.set(x - K.radius * s, y, z - K.radius * s)).expandByPoint(this.look.set(x + K.radius * s, y + K.top * s, z + K.radius * s));
    }
    // (those seen from furthest first, so that a patch far off is soon done with)
    for (const p of byPlace.values()) { p.items.sort((a, b) => this.reach[b] - this.reach[a]); this.patches.push(p); }
    this.look.set(0, 0, 0);
    return this.group;
  }

  /** whether nothing taller than `tall` stands within r of a place (for the tent) */
  clear(x: number, z: number, r: number, tall: number) {
    for (const p of this.patches) {
      if (x < p.box.min.x - r || x > p.box.max.x + r || z < p.box.min.z - r || z > p.box.max.z + r) continue;
      for (const i of p.items) {
        const K = this.kinds[this.kind[i]], s = this.at[i * 4 + 3];
        if (K.top * s > tall && Math.hypot(this.at[i * 4] - x, this.at[i * 4 + 2] - z) < r + K.girth * s) return false;
      }
    }
    return true;
  }

  /** the small things there, nothing taller than `tall`, are put aside for good: you clear the ground before you pitch a tent */
  tidy(x: number, z: number, r: number, tall: number) {
    for (const p of this.patches) {
      if (x < p.box.min.x - r || x > p.box.max.x + r || z < p.box.min.z - r || z > p.box.max.z + r) continue;
      p.items = p.items.filter((i) => {
        const K = this.kinds[this.kind[i]], s = this.at[i * 4 + 3];
        if (K.top * s > tall || Math.hypot(this.at[i * 4] - x, this.at[i * 4 + 2] - z) >= r + K.girth * s) return true;
        this.at[i * 4 + 3] = 0; // (no wheel minds it any more)
        this.age = 99;
        return false;
      });
    }
  }

  /** is it in a bush there? (a tree has room under it) */
  bush(x: number, z: number) {
    for (const p of this.patches) {
      if (x < p.box.min.x || x > p.box.max.x || z < p.box.min.z || z > p.box.max.z) continue;
      for (const i of p.items) {
        const K = this.kinds[this.kind[i]], s = this.at[i * 4 + 3];
        if (K.top * s > 0.4 && K.top * s < 1.9 && Math.hypot(this.at[i * 4] - x, this.at[i * 4 + 2] - z) < K.girth * s && K.near.geometry.attributes.leaf) return true;
      }
    }
    return false;
  }

  /** How high the rocks and the dry-stone walls reach round a place, for a seat (seats.ts): into a square of n by n cells, each
   *  `cell` wide, with its middle there; x runs from row to row. They are looked at from above, triangle by triangle, so it is
   *  what you see */
  over(x: number, z: number, cell: number, n: number, top: Float32Array) {
    const half = (n - 1) / 2, r = half * cell * 1.42, v = _v, { at, mats } = this;
    for (const p of this.patches) {
      if (x < p.box.min.x - r || x > p.box.max.x + r || z < p.box.min.z - r || z > p.box.max.z + r) continue;
      for (const i of p.items) {
        const K = this.kinds[this.kind[i]], geo = K.near.geometry;
        if (Math.hypot(at[i * 4] - x, at[i * 4 + 2] - z) > r + K.radius * at[i * 4 + 3] || !(geo.userData.rock || geo.userData.wall || geo.userData.crag)) continue;
        const { position } = geo.attributes, { index } = geo, m = i * 16;
        for (let t = 0, k = index ? index.count : position.count; t + 2 < k; t += 3) {
          for (let c = 0; c < 3; c++) {
            const q = index ? index.getX(t + c) : t + c, a = position.getX(q), b = position.getY(q), d = position.getZ(q);
            v[c * 3] = (mats[m] * a + mats[m + 4] * b + mats[m + 8] * d + mats[m + 12] - x) / cell + half;
            v[c * 3 + 1] = mats[m + 1] * a + mats[m + 5] * b + mats[m + 9] * d + mats[m + 13];
            v[c * 3 + 2] = (mats[m + 2] * a + mats[m + 6] * b + mats[m + 10] * d + mats[m + 14] - z) / cell + half;
          }
          const [ax, ay, az, bx, by, bz, cx, cy, cz] = v, area = (bx - ax) * (cz - az) - (cx - ax) * (bz - az);
          if (Math.abs(area) < 1e-6) continue;
          for (let a = Math.max(0, Math.ceil(Math.min(ax, bx, cx))), a1 = Math.min(n - 1, Math.floor(Math.max(ax, bx, cx))); a <= a1; a++) {
            for (let b = Math.max(0, Math.ceil(Math.min(az, bz, cz))), b1 = Math.min(n - 1, Math.floor(Math.max(az, bz, cz))); b <= b1; b++) {
              const u = ((a - ax) * (cz - az) - (cx - ax) * (b - az)) / area, w = ((bx - ax) * (b - az) - (a - ax) * (bz - az)) / area;
              if (u >= -1e-4 && w >= -1e-4 && u + w <= 1.0001) top[a * n + b] = Math.max(top[a * n + b], ay + (by - ay) * u + (cy - ay) * w);
            }
          }
        }
      }
    }
  }

  // where the stones lie, for the wheels: which copies are in each square of the ground
  private stones: Map<number, number[]> | null = null;
  /** the biggest stone a wheel rolls over on its way from one place to the next (-1: none), and how big one is (m) */
  stoneOn(x0: number, z0: number, x1: number, z1: number) {
    const Q = 6, key = (i: number, j: number) => (i + 8192) * 16384 + j + 8192, { at } = this;
    if (!this.stones) {
      this.stones = new Map();
      const rock = new Set([...this.kindOf].filter(([geo]) => geo.userData.rock).map(([, k]) => k));
      for (let i = 0; i < this.kind.length; i++) {
        if (!rock.has(this.kind[i])) continue;
        const k = key(Math.floor(at[i * 4] / Q), Math.floor(at[i * 4 + 2] / Q)), l = this.stones.get(k);
        if (l) l.push(i); else this.stones.set(k, [i]);
      }
    }
    const R = 1.2, dx = x1 - x0, dz = z1 - z0, l2 = dx * dx + dz * dz;
    let best = -1;
    for (let a = Math.floor((Math.min(x0, x1) - R) / Q), a1 = Math.floor((Math.max(x0, x1) + R) / Q); a <= a1; a++) {
      for (let b = Math.floor((Math.min(z0, z1) - R) / Q), b1 = Math.floor((Math.max(z0, z1) + R) / Q); b <= b1; b++) {
        for (const i of this.stones.get(key(a, b)) ?? []) {
          const px = at[i * 4] - x0, pz = at[i * 4 + 2] - z0, s = at[i * 4 + 3], t = l2 > 0 ? THREE.MathUtils.clamp((px * dx + pz * dz) / l2, 0, 1) : 0;
          if (Math.hypot(px - dx * t, pz - dz * t) < 0.1 + 0.6 * s && (best < 0 || s > at[best * 4 + 3])) best = i;
        }
      }
    }
    return best;
  }
  stoneSize(i: number) { return this.at[i * 4 + 3]; }

  update(camera: THREE.PerspectiveCamera) {
    const f = _f.set(0, 0, -1).transformDirection(camera.matrixWorld), e = camera.position;
    // (it also looks again now and then for what has come out from behind a hill)
    if (++this.age < 12 && e.distanceToSquared(this.eye) < 9 && f.dot(this.look) > Math.cos(RIM * 0.6) && Math.abs(camera.fov - this.fov) < 2) return;
    this.age = 0;
    this.eye.copy(e); this.look.copy(f); this.fov = camera.fov;
    const w = this.wide;
    w.position.copy(e); w.quaternion.copy(camera.quaternion);
    w.fov = camera.fov + THREE.MathUtils.radToDeg(RIM) * 2; w.aspect = camera.aspect * 1.06; w.near = camera.near; w.far = camera.far;
    w.updateProjectionMatrix(); w.updateMatrixWorld(true);
    this.frustum.setFromProjectionMatrix(this.pm.multiplyMatrices(w.projectionMatrix, w.matrixWorldInverse));
    const P = this.frustum.planes, { at, kind, kinds, reach, isFar, mats, cols } = this;
    for (const K of kinds) K.n.fill(0);
    // (the nearest first: what they hide need not be painted)
    for (const p of this.patches) p.d = Math.hypot(p.x - e.x, p.z - e.z);
    this.patches.sort((a, b) => a.d - b.d);
    for (const p of this.patches) {
      if (!p.seen.visible) continue;
      const close = this.shadows && p.d < 140;
      if (!close && !this.frustum.intersectsBox(p.box)) continue;
      const least = p.box.distanceToPoint(e);
      for (const i of p.items) {
        if (reach[i] < least) break;
        const K = kinds[kind[i]], x = at[i * 4], y = at[i * 4 + 1], z = at[i * 4 + 2], s = at[i * 4 + 3];
        const d = Math.hypot(x - e.x, y - e.y, z - e.z);
        if (d > reach[i]) continue;
        if (!close || d > 75) {
          const r = K.radius * s + 3;
          let out = false;
          for (let q = 0; q < 5; q++) { const n = P[q].normal; if (n.x * x + n.y * y + n.z * z + P[q].constant < -r) { out = true; break; } }
          if (out) continue;
        }
        let which = 0;
        const last = K.forms.length - 1, was = isFar[i];
        if (last) {
          const by = K.sized ? d / s : d;
          while (which < last && by > K.from[which + 1] * (was > which ? 0.95 : 1.05)) which++;
          isFar[i] = which;
          while (which < last && K.n[which] >= K.room[which]) which++;
        }
        const m = K.forms[which], n = K.n[which]++, M = m.instanceMatrix.array, C = m.instanceColor!.array;
        for (let q = 0; q < 16; q++) M[n * 16 + q] = mats[i * 16 + q];
        C[n * 3] = cols[i * 3]; C[n * 3 + 1] = cols[i * 3 + 1]; C[n * 3 + 2] = cols[i * 3 + 2];
      }
    }
    for (const K of kinds) for (let w = 0; w < K.forms.length; w++) {
      const m = K.forms[w], n = K.n[w];
      m.count = n; m.visible = n > 0;
      if (!n) continue;
      for (const [a, size] of [[m.instanceMatrix, 16], [m.instanceColor!, 3]] as const) { a.clearUpdateRanges(); a.addUpdateRange(0, n * size); a.needsUpdate = true; }
    }
  }
}
const _f = new THREE.Vector3(), _v = new Array<number>(9).fill(0);
