// The one who rides the motorcycle: a jacket with a bright yoke and a grey stripe over the back, trousers, boots, gloves
// and a white helmet with a peak.
//
// A pose is where the hips, the hands and the feet are and which way the back and the head are turned. The rest follows:
// knees and elbows bend as far as they must (two bones and the distance between their ends), and the clothes are drawn over
// the bones anew for every pose, with their folds, so nothing comes apart at a joint however far it bends. Any pose can go
// over into any other. All of it is in the bike's own frame.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { V, rb } from './parts';
import { loft, skin, tint, tube } from './shapes';

const { lerp, clamp, smoothstep } = THREE.MathUtils;

const JACKET = 0x2a3036, YOKE = 0xa8431a, STRIPE = 0xc4c6c0, TROUSERS = 0x5a5140, BOOT = 0x1b1917, GLOVE = 0x17181a, PAD = 0x1d2125;
/** how long the bones are (m) */
const SPINE = 0.5, UPPER = 0.29, FORE = 0.265, THIGH = 0.44, SHIN = 0.43;

/** [0] is the left one, [1] the right */
type Two<T> = [T, T];
const two = <T>(make: () => T): Two<T> => [make(), make()];

export class Pose {
  hip = V(0, 0.93, -0.27);
  /** how the back stands (y along it, z ahead), and how much more it is bent forward at its top (rad) */
  back = new THREE.Quaternion();
  bend = 0;
  head = new THREE.Quaternion();
  /** the middle of what each hand holds (x: along it, outwards), and the ankles (z: to the toes) */
  hand = two(() => V(0, 0, 0));
  palm = two(() => new THREE.Quaternion());
  foot = two(() => V(0, 0, 0));
  sole = two(() => new THREE.Quaternion());
  /** which way the elbows and the knees point */
  elbow = two(() => V(0, 0, 0));
  knee = two(() => V(0, 0, 1));

  copy(o: Pose) { return this.mix(o, 1); }

  /** k of the way over to another */
  mix(o: Pose, k: number) {
    this.hip.lerp(o.hip, k); this.back.slerp(o.back, k); this.head.slerp(o.head, k);
    this.bend = lerp(this.bend, o.bend, k);
    for (const i of [0, 1] as const) {
      this.hand[i].lerp(o.hand[i], k); this.palm[i].slerp(o.palm[i], k); this.elbow[i].lerp(o.elbow[i], k);
      this.foot[i].lerp(o.foot[i], k); this.sole[i].slerp(o.sole[i], k); this.knee[i].lerp(o.knee[i], k);
    }
    return this;
  }

  /** the whole of it turned by q and put down at p */
  move(q: THREE.Quaternion, p: THREE.Vector3) {
    this.hip.applyQuaternion(q).add(p); this.back.premultiply(q); this.head.premultiply(q);
    for (const i of [0, 1] as const) {
      this.hand[i].applyQuaternion(q).add(p); this.palm[i].premultiply(q); this.elbow[i].applyQuaternion(q);
      this.foot[i].applyQuaternion(q).add(p); this.sole[i].premultiply(q); this.knee[i].applyQuaternion(q);
    }
    return this;
  }

  /** a mirror for each side: x to the left is + for [0] and - for [1] */
  hands(x: number, y: number, z: number, turn: [number, number, number] = [0, 0, 0]) {
    for (const [i, s] of [[0, 1], [1, -1]] as const) { this.hand[i].set(s * x, y, z); this.palm[i].setFromEuler(_e.set(turn[0], turn[1] * s, turn[2] * s, 'YXZ')); }
    return this;
  }
  feet(x: number, y: number, z: number, down = 0, out = 0.12) {
    for (const [i, s] of [[0, 1], [1, -1]] as const) { this.foot[i].set(s * x, y, z); this.sole[i].setFromEuler(_e.set(down, out * s, 0, 'YXZ')); }
    return this;
  }
  points(elbow: [number, number, number], knee: [number, number, number]) {
    for (const [i, s] of [[0, 1], [1, -1]] as const) { this.elbow[i].set(elbow[0] * s, elbow[1], elbow[2]); this.knee[i].set(knee[0] * s, knee[1], knee[2]); }
    return this;
  }
}

/** a ring of a sleeve, a trouser leg or the jacket: how far along (0..1 of the first bone, 1..2 of the second), its size
 *  across and front to back, how much its middle is pushed forward, its colour, and how deep the folds are there */
type Ring = [t: number, w: number, d: number, off: number, color: number, fold: number];

const ARM: Ring[] = [
  [-0.24, 0.03, 0.03, 0, YOKE, 0], [-0.19, 0.056, 0.056, 0, YOKE, 0], [-0.08, 0.074, 0.074, 0, YOKE, 0], [0.08, 0.078, 0.076, 0, YOKE, 0.2], [0.24, 0.071, 0.071, 0, YOKE, 0.5], [0.38, 0.066, 0.067, 0, YOKE, 0.7],
  [0.38, 0.0665, 0.0675, 0, STRIPE, 0.7], [0.45, 0.0645, 0.0655, 0, STRIPE, 0.7],
  [0.45, 0.064, 0.065, 0, JACKET, 0.8], [0.62, 0.06, 0.062, 0, JACKET, 1], [0.78, 0.058, 0.061, 0, JACKET, 1.2],
  [0.78, 0.061, 0.066, -0.004, PAD, 0.4], [0.92, 0.062, 0.069, -0.007, PAD, 0.4], [1.08, 0.061, 0.068, -0.006, PAD, 0.4], [1.22, 0.058, 0.063, -0.003, PAD, 0.4],
  [1.22, 0.055, 0.058, 0, JACKET, 1.2], [1.4, 0.054, 0.055, 0, JACKET, 0.9], [1.6, 0.05, 0.05, 0, JACKET, 0.8], [1.76, 0.046, 0.045, 0, JACKET, 0.5], [1.76, 0.048, 0.047, 0, PAD, 0.2], [1.84, 0.047, 0.045, 0, PAD, 0.1], [1.86, 0.03, 0.03, 0, PAD, 0],
];
const LEG: Ring[] = [
  [-0.12, 0.05, 0.06, 0, TROUSERS, 0], [-0.04, 0.088, 0.1, 0, TROUSERS, 0.2], [0.12, 0.094, 0.103, 0, TROUSERS, 0.8], [0.3, 0.088, 0.096, 0, TROUSERS, 0.7], [0.48, 0.082, 0.088, 0, TROUSERS, 0.6], [0.66, 0.076, 0.08, 0, TROUSERS, 0.8], [0.8, 0.071, 0.075, 0, TROUSERS, 1],
  [0.8, 0.072, 0.079, 0.004, PAD, 0.2], [0.92, 0.07, 0.079, 0.008, PAD, 0.2], [1.08, 0.068, 0.077, 0.009, PAD, 0.2], [1.2, 0.067, 0.072, 0.004, PAD, 0.2],
  [1.2, 0.066, 0.07, 0, TROUSERS, 1.2], [1.3, 0.067, 0.071, -0.004, TROUSERS, 1.4], [1.42, 0.069, 0.072, -0.004, TROUSERS, 1],
  [1.44, 0.06, 0.064, -0.004, BOOT, 0], [1.46, 0.063, 0.068, -0.005, BOOT, 0], [1.6, 0.059, 0.066, -0.006, BOOT, 0.1], [1.78, 0.05, 0.057, -0.004, BOOT, 0.3], [1.94, 0.045, 0.054, 0, BOOT, 0.4], [2.04, 0.04, 0.048, 0, BOOT, 0],
];
/** (t along the back: 0 the hips, 1 the neck) */
const TORSO: Ring[] = [
  [-0.24, 0.06, 0.07, 0, TROUSERS, 0], [-0.2, 0.12, 0.1, 0, TROUSERS, 0], [-0.1, 0.162, 0.127, 0, TROUSERS, 0.4], [0.02, 0.17, 0.128, 0, TROUSERS, 0.6],
  [0.02, 0.18, 0.137, 0, JACKET, 0.3], [0.05, 0.181, 0.137, 0, JACKET, 0.4], [0.14, 0.173, 0.13, 0.002, JACKET, 1.2], [0.26, 0.163, 0.122, 0.004, JACKET, 1.5], [0.38, 0.164, 0.122, 0.004, JACKET, 1.3], [0.52, 0.174, 0.127, 0.002, JACKET, 0.9],
  [0.52, 0.1745, 0.1275, 0.002, STRIPE, 0.7], [0.59, 0.181, 0.129, 0, STRIPE, 0.6],
  [0.59, 0.181, 0.129, 0, YOKE, 0.6], [0.7, 0.19, 0.129, -0.003, YOKE, 0.5], [0.81, 0.192, 0.124, -0.008, YOKE, 0.3], [0.9, 0.177, 0.112, -0.01, YOKE, 0.2], [0.965, 0.138, 0.093, -0.006, YOKE, 0], [1.01, 0.092, 0.078, 0, YOKE, 0],
  [1.01, 0.08, 0.077, 0.002, JACKET, 0], [1.06, 0.073, 0.074, 0.005, JACKET, 0], [1.13, 0.072, 0.073, 0.012, JACKET, 0], [1.16, 0.055, 0.056, 0.014, JACKET, 0],
];
const ROUND = 16;

/** one length of cloth over two bones (or the back): its rings in the big skin, and the shape of each: x and z of its points */
interface Cloth { rings: Ring[]; first: number; shape: Float64Array }

export class Rider {
  readonly group = new THREE.Group();
  private geo = new THREE.BufferGeometry();
  private pos: Float32Array;
  private nor: Float32Array;
  private idx: Uint16Array;
  private cloths: Record<'armL' | 'armR' | 'legL' | 'legR' | 'torso', Cloth>;
  /** boots and gloves, which keep their shape: their points in the skin, and as they were made */
  private solids: { first: number; p: Float32Array; n: Float32Array }[] = [];
  /** how much of the skin is only arms and gloves (they come first): all that is drawn for the rider's own eyes */
  private armsOnly = 0;
  private headGroup = new THREE.Group();
  private heads: THREE.Mesh[] = [];
  private own = false;

  constructor(cloth: THREE.Material, shell: THREE.Material, visor: THREE.Material) {
    const colors: number[] = [], idx: number[] = [], c = new THREE.Color();
    let n = 0;
    const lay = (rings: Ring[], seed: number, turn = 2.3, square = 2.1): Cloth => {
      const first = n;
      for (const [r, ring] of rings.entries()) {
        c.set(ring[4]);
        for (let i = 0; i < ROUND; i++) colors.push(c.r, c.g, c.b);
        if (r) for (let i = 0; i < ROUND; i++) {
          const a = n - ROUND + i, b = n - ROUND + ((i + 1) % ROUND), d = n + i, e = n + ((i + 1) % ROUND);
          idx.push(a, b, d, b, e, d);
        }
        n += ROUND;
      }
      // (the folds stay where they are in the cloth, so this is worked out only once)
      const shape = new Float64Array(rings.length * ROUND * 2), e = 2 / square;
      for (const [r, [t, w, d, off, , fold]] of rings.entries()) for (let i = 0; i < ROUND; i++) {
        const co = COS[i], si = SIN[i], k = 1 + fold * 0.026 * (Math.sin(seed + r * turn + i * 1.9) + 0.7 * Math.sin(t * 31 + i * 0.8));
        shape[(r * ROUND + i) * 2] = Math.sign(co) * Math.abs(co) ** e * w * k;
        shape[(r * ROUND + i) * 2 + 1] = off - Math.sign(si) * Math.abs(si) ** e * d * k;
      }
      return { rings, first, shape };
    };
    const solid = (g: THREE.BufferGeometry) => {
      const p = g.attributes.position.array as Float32Array, k = g.attributes.color.array as Float32Array;
      this.solids.push({ first: n, p: new Float32Array(p), n: new Float32Array(g.attributes.normal.array) });
      for (const i of g.index!.array) idx.push(n + i);
      for (const v of k) colors.push(v);
      n += p.length / 3;
    };
    const armL = lay(ARM, 0), armR = lay(ARM, 1.7);
    solid(glove(1)); solid(glove(-1));
    this.armsOnly = idx.length;
    const torso = lay(TORSO, 0, 1.9, 2.5), legL = lay(LEG, 3), legR = lay(LEG, 3 + 1.3);
    solid(boot()); solid(boot());
    this.cloths = { armL, armR, torso, legL, legR };
    this.pos = new Float32Array(n * 3);
    this.nor = new Float32Array(n * 3);
    this.idx = new Uint16Array(idx);
    this.geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    this.geo.setAttribute('normal', new THREE.BufferAttribute(this.nor, 3).setUsage(THREE.DynamicDrawUsage));
    this.geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
    this.geo.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(n * 2), 2));
    this.geo.setIndex(new THREE.BufferAttribute(this.idx, 1));
    const mesh = new THREE.Mesh(this.geo, cloth);
    this.wear(mesh, () => this.armsOnly);
    this.group.add(mesh, this.headGroup);
    for (const [g, m] of [[helmet(), shell], [face(), visor]] as const) {
      const h = new THREE.Mesh(g, m);
      this.wear(h, () => 0);
      this.heads.push(h);
      this.headGroup.add(h);
    }
  }

  /** the rider's own eyes see the arms and no more, but the shadow on the ground is a whole one's */
  private wear(m: THREE.Mesh, own: () => number) {
    m.castShadow = m.receiveShadow = true;
    m.frustumCulled = false;
    const g = m.geometry;
    m.onBeforeShadow = () => g.setDrawRange(0, Infinity);
    m.onAfterShadow = () => g.setDrawRange(0, this.own ? own() : Infinity);
  }

  /** seen from inside the helmet, or from outside */
  inside(own: boolean) {
    this.own = own;
    this.geo.setDrawRange(0, own ? this.armsOnly : Infinity);
    for (const h of this.heads) h.geometry.setDrawRange(0, own ? 0 : Infinity);
  }

  /** the rider in this pose. `arms`: where the shoulders are for the rider's own eyes, which are not quite where a head would be */
  draw(p: Pose, arms: THREE.Vector3 | null = null) {
    // --- the back: a bow from the hips up, as long as it is
    const n = 24;
    _x.set(1, 0, 0).applyQuaternion(p.back);
    let at = _p.copy(p.hip);
    for (let i = 0; i <= n; i++) {
      const s = spine[i];
      s.t = (i / n) * 1.4 - 0.24;
      s.q.copy(p.back).multiply(_q.setFromAxisAngle(X, p.bend * clamp(s.t, 0, 1)));
      s.y.set(0, 1, 0).applyQuaternion(s.q);
    }
    // (from the hips, t = 0, both ways)
    const zero = Math.round((0.24 / 1.4) * n), step = (1.4 / n) * SPINE;
    spine[zero].p.copy(at);
    for (let i = zero + 1; i <= n; i++) { at = spine[i].p.copy(spine[i - 1].p).addScaledVector(spine[i - 1].y, step * 0.5).addScaledVector(spine[i].y, step * 0.5); }
    for (let i = zero - 1; i >= 0; i--) spine[i].p.copy(spine[i + 1].p).addScaledVector(spine[i + 1].y, -step);
    const torso = this.cloths.torso;
    for (const [r, ring] of torso.rings.entries()) {
      const f = clamp((ring[0] + 0.24) / 1.4, 0, 1) * n, i = Math.min(n - 1, Math.floor(f)), a = spine[i], b = spine[i + 1], k = f - i;
      _c.lerpVectors(a.p, b.p, k);
      _q.copy(a.q).slerp(b.q, k);
      _u.set(1, 0, 0).applyQuaternion(_q); _w.set(0, 0, 1).applyQuaternion(_q);
      this.ring(torso, r, _c, _u, _w);
    }
    const top = spine[Math.round((1.24 / 1.4) * n)];

    // --- the head on its neck
    this.headGroup.quaternion.copy(p.head);
    this.headGroup.position.copy(top.p).addScaledVector(top.y, 0.05).add(_c.set(0, 0.115, 0.028).applyQuaternion(p.head));

    // --- arms and legs
    for (const i of [0, 1] as const) {
      const s = i ? -1 : 1;
      const root = _a.set(s * 0.176, -0.055, -0.004).applyQuaternion(top.q).add(top.p);
      if (arms) root.set(s * arms.x, arms.y, arms.z);
      const wrist = _b.set(0, 0.03, -0.072).applyQuaternion(p.palm[i]).add(p.hand[i]);
      // (the shoulder comes forward for a hand that is far away)
      const far = root.distanceTo(wrist) - (UPPER + FORE - 0.012);
      if (far > 0) root.addScaledVector(_c.subVectors(wrist, root).normalize(), Math.min(far, 0.09));
      this.limb(i ? this.cloths.armR : this.cloths.armL, root, wrist, UPPER, FORE, p.elbow[i], -1);
      this.stiff(i, p.palm[i], p.hand[i]);
      const hipJ = _a.set(s * 0.086, -0.025, 0.005).applyQuaternion(p.back).add(p.hip);
      this.limb(i ? this.cloths.legR : this.cloths.legL, hipJ, p.foot[i], THIGH, SHIN, p.knee[i], 1);
      this.stiff(2 + i, p.sole[i], p.foot[i]);
    }
    this.normals();
    this.geo.attributes.position.needsUpdate = this.geo.attributes.normal.needsUpdate = true;
  }

  /** a limb from its root to its end: the joint between bends to the side `hint` points to. front: which side of it the bend's
   *  own direction is (a knee's front is 1, an elbow's back -1) */
  private limb(cloth: Cloth, root: THREE.Vector3, end: THREE.Vector3, a: number, b: number, hint: THREE.Vector3, front: number) {
    const way = _c.subVectors(end, root), d = clamp(way.length(), Math.abs(a - b) + 0.02, a + b - 0.003);
    way.normalize();
    const side = _u.copy(hint).addScaledVector(way, -hint.dot(way));
    if (side.lengthSq() < 1e-6) side.set(0, 0, 1).addScaledVector(way, -way.z);
    side.normalize();
    const x = (a * a - b * b + d * d) / (2 * d), h = Math.sqrt(Math.max(0, a * a - x * x));
    const mid = _m.copy(root).addScaledVector(way, x).addScaledVector(side, h);
    const last = _l.copy(root).addScaledVector(way, d);
    // across the limb: the same all along it, square to the plane it bends in
    const across = _x.crossVectors(way, side).normalize();
    const d1 = _d1.subVectors(mid, root).normalize(), d2 = _d2.subVectors(last, mid).normalize();
    const R = 0.3; // (the part of each bone that the joint's bow takes)
    for (const [r, ring] of cloth.rings.entries()) {
      const t = ring[0], o = _o, dir = _dir;
      if (t < 1 - R || t > 1 + R) {
        if (t < 1) { o.copy(root).addScaledVector(d1, t * a); dir.copy(d1); } else { o.copy(mid).addScaledVector(d2, (t - 1) * b); dir.copy(d2); }
      } else {
        const k = (t - 1 + R) / (2 * R), p0 = _p.copy(mid).addScaledVector(d1, -R * a), p2 = _q2.copy(mid).addScaledVector(d2, R * b);
        o.copy(p0).multiplyScalar((1 - k) * (1 - k)).addScaledVector(mid, 2 * k * (1 - k)).addScaledVector(p2, k * k);
        dir.subVectors(mid, p0).multiplyScalar(1 - k).addScaledVector(p2.sub(mid), k).normalize();
      }
      const fwd = _w.crossVectors(across, dir).normalize().multiplyScalar(front);
      // (rings go round the way the skin faces out: for a limb that runs down as well as for one that runs up)
      this.ring(cloth, r, o, _v.copy(across).multiplyScalar(front), fwd);
    }
  }

  /** a ring of points round c: u across, f to the front */
  private ring({ first, shape }: Cloth, r: number, c: THREE.Vector3, u: THREE.Vector3, f: THREE.Vector3) {
    const P = this.pos;
    for (let i = r * ROUND, to = i + ROUND, v = (first + i) * 3; i < to; i++, v += 3) {
      const x = shape[i * 2], z = shape[i * 2 + 1];
      P[v] = c.x + u.x * x + f.x * z; P[v + 1] = c.y + u.y * x + f.y * z; P[v + 2] = c.z + u.z * x + f.z * z;
    }
  }

  /** a boot or a glove, put where it belongs */
  private stiff(i: number, q: THREE.Quaternion, at: THREE.Vector3) {
    const { first, p, n } = this.solids[i], [a, b, c, , d, e, f, , g, h, j, , x, y, z] = _mat.compose(at, q, ONE).elements, P = this.pos, N = this.nor;
    for (let k = 0, o = first * 3; k < p.length; k += 3, o += 3) {
      const px = p[k], py = p[k + 1], pz = p[k + 2], nx = n[k], ny = n[k + 1], nz = n[k + 2];
      P[o] = a * px + d * py + g * pz + x; P[o + 1] = b * px + e * py + h * pz + y; P[o + 2] = c * px + f * py + j * pz + z;
      N[o] = a * nx + d * ny + g * nz; N[o + 1] = b * nx + e * ny + h * nz; N[o + 2] = c * nx + f * ny + j * nz;
    }
  }

  /** which way the cloth faces, from the triangles round each point */
  private normals() {
    const P = this.pos, N = this.nor, I = this.idx;
    const { armL, armR, torso, legL, legR } = this.cloths;
    for (const pair of [[armL, armR], [torso, legL, legR]]) {
      const from = pair[0].first, last = pair[pair.length - 1], till = last.first + last.rings.length * ROUND;
      N.fill(0, from * 3, till * 3);
      const i0 = pair[0] === armL ? 0 : this.armsOnly;
      for (let i = i0; i < I.length; i += 3) {
        const a = I[i] * 3, b = I[i + 1] * 3, c = I[i + 2] * 3;
        if (a >= till * 3) break;
        const ux = P[b] - P[a], uy = P[b + 1] - P[a + 1], uz = P[b + 2] - P[a + 2], vx = P[c] - P[a], vy = P[c + 1] - P[a + 1], vz = P[c + 2] - P[a + 2];
        const x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx;
        N[a] += x; N[a + 1] += y; N[a + 2] += z; N[b] += x; N[b + 1] += y; N[b + 2] += z; N[c] += x; N[c + 1] += y; N[c + 2] += z;
      }
      for (let v = from * 3; v < till * 3; v += 3) { const l = 1 / (Math.sqrt(N[v] * N[v] + N[v + 1] * N[v + 1] + N[v + 2] * N[v + 2]) || 1); N[v] *= l; N[v + 1] *= l; N[v + 2] *= l; }
    }
  }
}

const COS = Array.from({ length: ROUND }, (_, i) => Math.cos((i / ROUND) * 2 * Math.PI)), SIN = Array.from({ length: ROUND }, (_, i) => Math.sin((i / ROUND) * 2 * Math.PI));
const X = V(1, 0, 0), ONE = V(1, 1, 1), _mat = new THREE.Matrix4(), _e = new THREE.Euler(), _q = new THREE.Quaternion();
const _a = V(0, 0, 0), _b = V(0, 0, 0), _c = V(0, 0, 0), _m = V(0, 0, 0), _l = V(0, 0, 0), _o = V(0, 0, 0), _p = V(0, 0, 0), _q2 = V(0, 0, 0);
const _u = V(0, 0, 0), _v = V(0, 0, 0), _w = V(0, 0, 0), _x = V(0, 0, 0), _d1 = V(0, 0, 0), _d2 = V(0, 0, 0), _dir = V(0, 0, 0);
const spine = Array.from({ length: 25 }, () => ({ t: 0, p: V(0, 0, 0), y: V(0, 1, 0), q: new THREE.Quaternion() }));

/** many shapes as one, each in its own colour */
const one = (list: THREE.BufferGeometry[]) => {
  const g = mergeGeometries(list.map((l) => { const c = l.index ? l : l.clone(); for (const k of Object.keys(c.attributes)) if (!['position', 'normal', 'color'].includes(k)) c.deleteAttribute(k); if (!c.index) c.setIndex([...Array(c.attributes.position.count).keys()]); return c; }))!;
  g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
  return g;
};

/** a glove round a bar: the bar is x, the wrist behind and above it. s: 1 the left hand, -1 the right (where the thumb is) */
function glove(s: number) {
  const list: THREE.BufferGeometry[] = [];
  // the back of the hand, from the cuff to the knuckles
  list.push(tint(loft([[-0.1, 0, 0.034, 0.034, 0.026, 0.026, 2.4], [-0.075, 0, 0.034, 0.041, 0.031, 0.03, 2.4], [-0.05, 0, 0.034, 0.037, 0.023, 0.024, 2.6], [-0.018, 0, 0.034, 0.045, 0.018, 0.022, 3], [0.012, 0, 0.032, 0.047, 0.014, 0.02, 3], [0.026, 0, 0.026, 0.044, 0.01, 0.014, 3]], 16, 3), GLOVE));
  list.push(tint(rb(0.074, 0.012, 0.022, 0.005).rotateX(0.35).translate(0, 0.047, 0.012), PAD));
  // four fingers over it and back
  for (let i = 0; i < 4; i++) {
    const x = -0.034 + i * 0.0225, pts: [number, number, number][] = [];
    for (let k = 0; k <= 5; k++) { const a = 1.15 - k * 0.72; pts.push([x, 0.0295 * Math.sin(a), 0.0295 * Math.cos(a) + 0.002]); }
    list.push(tint(tube(pts, 0.0112, 7, 2), GLOVE));
  }
  list.push(tint(tube([[-s * 0.03, 0.03, -0.03], [-s * 0.045, 0.006, -0.03], [-s * 0.042, -0.018, -0.012], [-s * 0.03, -0.026, 0.008]], 0.0125, 7, 3), GLOVE));
  return one(list);
}

/** a boot from the ankle down: z to the toes */
function boot() {
  return one([
    tint(loft([[-0.082, 0, -0.03, 0.022, 0.03, 0.035, 2.6], [-0.065, 0, -0.02, 0.038, 0.05, 0.046, 2.6], [-0.02, 0, -0.005, 0.043, 0.055, 0.062, 2.6], [0.03, 0, -0.018, 0.043, 0.042, 0.05, 2.6], [0.09, 0, -0.036, 0.048, 0.027, 0.032, 2.8], [0.15, 0, -0.043, 0.047, 0.022, 0.025, 2.8], [0.19, 0, -0.047, 0.034, 0.014, 0.02, 2.6], [0.2, 0, -0.05, 0.016, 0.006, 0.012, 2.4]], 16, 3), BOOT),
    tint(loft([[-0.09, 0, -0.073, 0.026, 0.011, 0.012, 4], [-0.07, 0, -0.073, 0.043, 0.012, 0.012, 4], [0.02, 0, -0.073, 0.043, 0.01, 0.012, 4], [0.11, 0, -0.073, 0.052, 0.01, 0.012, 4], [0.18, 0, -0.071, 0.042, 0.01, 0.012, 4], [0.207, 0, -0.069, 0.02, 0.009, 0.01, 4]], 16, 2), 0x0d0c0b),
    tint(rb(0.096, 0.012, 0.022, 0.004).translate(0, 0.02, 0.048).rotateX(0.35), 0x3a3834),
  ]);
}

/** the helmet: its middle is the head's; the peak, the chin, the stripe over it */
function helmet() {
  const shell = skin(36, 24, true, (u, v, o) => {
    // from the crown down to its rim; longer to the back, a chin that stands out in front
    const a = v * 2.42, h = u * Math.PI * 2, s = Math.sin(a), c = Math.cos(a), f = Math.cos(h) * s;
    const chin = smoothstep(f, 0.35, 0.95) * smoothstep(-c, 0.05, 0.6);
    o.set(Math.sin(h) * s * 0.124, c * 0.146 + 0.012, f * (f > 0 ? 0.142 + 0.045 * chin : 0.152));
    if (c < -0.35) { const k = smoothstep(-c, 0.35, 0.75); o.x *= 1 - 0.1 * k; o.z *= 1 - 0.08 * k * (1 - chin); }
  });
  // white, with a dark band down the middle that has a bright edge, and dark where the eyes look out
  const p = shell.attributes.position, col = new Float32Array(p.count * 3), c = new THREE.Color();
  for (let i = 0; i < p.count; i++) {
    const x = Math.abs(p.getX(i)), y = p.getY(i), z = p.getZ(i);
    c.set(y < -0.088 ? 0x1a1b1d : z < 0.02 && x < 0.022 ? 0x22262b : z < 0.02 && x < 0.043 ? YOKE : 0xe4e1d8);
    c.toArray(col, i * 3);
  }
  shell.setAttribute('color', new THREE.BufferAttribute(col, 3));
  const peak = (flip: boolean) => skin(12, 6, false, (u, v, o) => { const x = ((flip ? 1 - u : u) - 0.5) * 2; o.set(x * (0.098 - 0.012 * v), 0.102 - 0.03 * x * x + 0.012 * v - (flip ? 0 : 0.004), 0.096 + v * 0.115 - 0.035 * x * x * (0.4 + v)); });
  const vent = (s: number) => rb(0.02, 0.012, 0.05, 0.005).rotateX(-0.55).translate(s * 0.052, 0.128, -0.052);
  return one([shell, tint(peak(false), 0x22262b), tint(peak(true), 0xe4e1d8), tint(vent(1), 0x22262b), tint(vent(-1), 0x22262b), tint(rb(0.07, 0.012, 0.02, 0.005).translate(0, -0.078, 0.176), 0x22262b),
    ...[1, -1].map((s) => tint(new THREE.CylinderGeometry(0.018, 0.02, 0.012, 16).rotateZ((s * Math.PI) / 2).translate(s * 0.121, 0.03, 0.045), 0x22262b))]);
}

/** the dark glass before the eyes */
function face() {
  return one([tint(skin(24, 8, false, (u, v, o) => {
    const h = (u - 0.5) * 2.5, y = 0.076 - v * 0.112, r = Math.sqrt(Math.max(0, 1 - ((y - 0.012) / 0.146) ** 2));
    o.set(Math.sin(-h) * r * 0.1265, y, Math.cos(h) * r * 0.147 + 0.002);
  }), 0xffffff)]);
}
