// The figures in the temples: the golden Buddha, the old lamas. Each is a lump of round shapes melted into one another
// (a distance to the surface that can be asked for anywhere), and a skin is drawn over it, as fine as you like: fine for
// the face you stand before, coarse for the little ones in a cupboard. No model files.
//
// A figure sits at the origin, looks along +z, and is 2.3 m from its seat to the top of its head. Its own right is -x.
import * as THREE from 'three';

type V = [number, number, number];
/** what a spot on the figure is made of: colour, and kind (hallmat.ts) */
export type Paint = { color: number; kind: number };
export interface Figure { box: [V, V]; dist: (x: number, y: number, z: number) => number; paint: (x: number, y: number, z: number) => Paint }

const smin = (a: number, b: number, k: number) => { const h = Math.max(k - Math.abs(a - b), 0) / k; return Math.min(a, b) - h * h * k * 0.25; };
const smax = (a: number, b: number, k: number) => -smin(-a, -b, k);
/** an egg: not quite the true distance, but near enough close by */
const egg = (x: number, y: number, z: number, c: V, r: V) => {
  const a = (x - c[0]) / r[0], b = (y - c[1]) / r[1], d = (z - c[2]) / r[2], k0 = Math.hypot(a, b, d), k1 = Math.hypot(a / r[0], b / r[1], d / r[2]);
  return k0 < 1e-6 ? -Math.min(...r) : (k0 * (k0 - 1)) / k1;
};
/** a limb: from a to b, ra thick at one end and rb at the other */
const limb = (x: number, y: number, z: number, a: V, b: V, ra: number, rb: number) => {
  const bx = b[0] - a[0], by = b[1] - a[1], bz = b[2] - a[2], px = x - a[0], py = y - a[1], pz = z - a[2];
  const t = Math.min(1, Math.max(0, (px * bx + py * by + pz * bz) / (bx * bx + by * by + bz * bz)));
  return Math.hypot(px - bx * t, py - by * t, pz - bz * t) - (ra + (rb - ra) * t);
};

// --- the skin over it ------------------------------------------------------------------------------------------
/** The skin of a figure, `step` between its points (m). A generator: it gives way now and then, so that it can be drawn a bit
 *  at a time. In the end: points, normals, colours, kinds, how free the air is before each point (the dark in the folds),
 *  triangles. box: only this part of it */
export function* skin(f: Figure, step: number, [lo, hi] = f.box): Generator<void, THREE.BufferGeometry> {
  const n = [0, 1, 2].map((i) => Math.ceil((hi[i] - lo[i]) / step) + 1), [nx, ny, nz] = n, val = new Float32Array(nx * ny * nz);
  // (in blocks of four: one that is far from the surface is only asked once)
  const Q = 4, far = Q * step * 1.5;
  for (let k = 0; k < nz; k += Q) for (let j = 0; j < ny; j += Q) {
    for (let l = 0; l < nx; l += Q) {
      const m = (Q - 1) / 2, d = f.dist(lo[0] + (l + m) * step, lo[1] + (j + m) * step, lo[2] + (k + m) * step), near = Math.abs(d) < far;
      for (let c = k; c < Math.min(nz, k + Q); c++) for (let b = j; b < Math.min(ny, j + Q); b++) for (let a = l; a < Math.min(nx, l + Q); a++) val[a + nx * (b + ny * c)] = near ? f.dist(lo[0] + a * step, lo[1] + b * step, lo[2] + c * step) : d;
    }
    yield;
  }
  const at = new Int32Array(nx * ny * nz).fill(-1), pos: number[] = [], nor: number[] = [], col: number[] = [], kind: number[] = [], free: number[] = [], idx: number[] = [], c = new THREE.Color(), sx = 1, sy = nx, sz = nx * ny;
  const corner = [0, sx, sy, sx + sy, sz, sx + sz, sy + sz, sx + sy + sz], edges = [[0, 1], [2, 3], [4, 5], [6, 7], [0, 2], [1, 3], [4, 6], [5, 7], [0, 4], [1, 5], [2, 6], [3, 7]];
  for (let k = 0; k < nz - 1; k++) {
    for (let j = 0; j < ny - 1; j++) for (let l = 0; l < nx - 1; l++) {
      const i = l + j * sy + k * sz;
      let inside = 0;
      for (let q = 0; q < 8; q++) if (val[i + corner[q]] < 0) inside++;
      if (inside === 0 || inside === 8) continue;
      let x = 0, y = 0, z = 0, m = 0;
      for (const [a, b] of edges) {
        const va = val[i + corner[a]], vb = val[i + corner[b]];
        if (va < 0 === vb < 0) continue;
        const t = va / (va - vb), e = b - a;
        x += (a & 1) + (e === 1 ? t : 0); y += ((a >> 1) & 1) + (e === 2 ? t : 0); z += ((a >> 2) & 1) + (e === 4 ? t : 0); m++;
      }
      const px = lo[0] + (l + x / m) * step, py = lo[1] + (j + y / m) * step, pz = lo[2] + (k + z / m) * step, e = step * 0.35;
      const gx = f.dist(px + e, py, pz) - f.dist(px - e, py, pz), gy = f.dist(px, py + e, pz) - f.dist(px, py - e, pz), gz = f.dist(px, py, pz + e) - f.dist(px, py, pz - e), g = Math.hypot(gx, gy, gz) || 1, p = f.paint(px, py, pz);
      at[i] = pos.length / 3;
      pos.push(px, py, pz); nor.push(gx / g, gy / g, gz / g); kind.push(p.kind);
      free.push(0.3 + 0.7 * Math.min(1, Math.max(0, f.dist(px + (gx / g) * 0.09, py + (gy / g) * 0.09, pz + (gz / g) * 0.09) / 0.09)));
      c.setHex(p.color); col.push(c.r, c.g, c.b);
      if (at[i] % 80 === 79) yield;
    }
    yield;
  }
  const quad = (a: number, b: number, q: number, d: number, flip: boolean) => { if (a < 0 || b < 0 || q < 0 || d < 0) return; if (flip) idx.push(a, q, b, a, d, q); else idx.push(a, b, q, a, q, d); };
  for (let k = 1; k < nz - 1; k++) for (let j = 1; j < ny - 1; j++) for (let l = 1; l < nx - 1; l++) {
    if (l === 1 && j === 1 && k % 6 === 0) yield;
    const i = l + j * sy + k * sz, v = val[i] < 0;
    if (v !== val[i + sx] < 0) quad(at[i - sy - sz], at[i - sz], at[i], at[i - sy], !v);
    if (v !== val[i + sy] < 0) quad(at[i - sx - sz], at[i - sx], at[i], at[i - sz], !v);
    if (v !== val[i + sz] < 0) quad(at[i - sx - sy], at[i - sy], at[i], at[i - sx], !v);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setAttribute('aKind', new THREE.Float32BufferAttribute(kind, 1));
  g.setAttribute('aFree', new THREE.Float32BufferAttribute(free, 1));
  g.setIndex(idx);
  return g;
}

// --- the seated body -------------------------------------------------------------------------------------------
/** Legs crossed, the left hand in the lap. earth: the right hand reaches down over the knee and touches the ground, as the
 *  Buddha's did; else both lie in the lap */
const legs = (x: number, y: number, z: number) => {
  const ax = Math.abs(x);
  let d = egg(x, y, z, [0, 0.24, -0.08], [0.52, 0.27, 0.4]);
  d = smin(d, limb(ax, y, z, [0.24, 0.24, 0.02], [0.8, 0.18, 0.3], 0.23, 0.17), 0.12);
  // (the shins, one before the other)
  d = smin(d, limb(x, y, z, [0.8, 0.17, 0.3], [-0.14, 0.16, 0.56], 0.155, 0.11), 0.06);
  d = smin(d, limb(x, y, z, [-0.8, 0.17, 0.3], [0.16, 0.26, 0.5], 0.155, 0.1), 0.05);
  return d;
};
const trunk = (x: number, y: number, z: number) => {
  let d = egg(x, y, z, [0, 0.58, -0.06], [0.33, 0.42, 0.25]);
  d = smin(d, egg(x, y, z, [0, 1.14, -0.07], [0.41, 0.42, 0.25]), 0.16);
  d = smin(d, limb(Math.abs(x), y, z, [0, 1.4, -0.08], [0.42, 1.37, -0.08], 0.17, 0.15), 0.12);
  return d;
};
/** the arm that reaches down, with its hand over the knee */
const reaching = (x: number, y: number, z: number) => {
  let d = smin(limb(x, y, z, [-0.48, 1.36, -0.08], [-0.68, 0.86, -0.02], 0.135, 0.105), limb(x, y, z, [-0.68, 0.86, -0.02], [-0.66, 0.5, 0.36], 0.105, 0.065), 0.05);
  d = smin(d, limb(x, y, z, [-0.66, 0.47, 0.38], [-0.67, 0.37, 0.47], 0.075, 0.07), 0.04);
  for (let i = 0; i < 4; i++) d = smin(d, limb(x, y, z, [-0.61 - i * 0.04, 0.37, 0.485], [-0.61 - i * 0.042, 0.14 + Math.abs(i - 1.4) * 0.02, 0.525], 0.024, 0.017), 0.014);
  return d;
};
const lap = (x: number, y: number, z: number, side: 1 | -1, up = 0) => {
  const u = x * side;
  let d = smin(limb(u, y, z, [0.48, 1.36, -0.08], [0.66, 0.84, 0.0], 0.14, 0.115), limb(u, y, z, [0.66, 0.84, 0.0], [0.24, 0.53 + up, 0.42], 0.115, 0.07), 0.05);
  d = smin(d, egg(u, y, z, [0.06, 0.49 + up, 0.46], [0.17, 0.045, 0.085]), 0.04);
  return d;
};

const GOLD = 3, CLOTH = 4, PAINTED = 0;
const face = { gold: 0xe2ac4c, line: 0x2a1b14, lip: 0xa8402e, white: 0xf0e6cf, blue: 0x1f3f93 };

/** the head is bent a little: it looks down at you, not out over your head. (From where a spot is to where it is on a head
 *  held straight, and that is how the head is described) */
const BENT = 0.2, BC = Math.cos(BENT), BS = Math.sin(BENT);
const nodY = (y: number, z: number) => 1.78 + (y - 1.78) * BC + z * BS, nodZ = (y: number, z: number) => z * BC - (y - 1.78) * BS;
/** the head: a calm face with half-closed eyes, long ears. The middle of it is at y 1.97 */
const head = (x: number, wy: number, wz: number) => {
  const ax = Math.abs(x), y = nodY(wy, wz), z = nodZ(wy, wz);
  let d = egg(x, y, z, [0, 1.98, 0], [0.198, 0.245, 0.215]);
  d = smin(d, egg(x, y, z, [0, 1.865, 0.05], [0.15, 0.14, 0.145]), 0.09);
  d = smin(d, egg(ax, y, z, [0.085, 1.895, 0.125], [0.062, 0.06, 0.06]), 0.05);
  d = smax(d, -egg(ax, y, z, [0.077, 1.978, 0.228], [0.056, 0.026, 0.03]), 0.03); // (the hollows of the eyes)
  d = smin(d, egg(ax, y, z, [0.077, 1.972, 0.183], [0.05, 0.024, 0.026]), 0.012);
  // the brows, one line with the nose
  d = smin(d, limb(ax, y, z, [0.02, 2.0, 0.214], [0.078, 2.03, 0.2], 0.009, 0.009), 0.025);
  d = smin(d, limb(ax, y, z, [0.078, 2.03, 0.2], [0.14, 2.005, 0.155], 0.009, 0.006), 0.025);
  d = smin(d, limb(x, y, z, [0, 2.01, 0.21], [0, 1.915, 0.243], 0.014, 0.024), 0.028);
  d = smin(d, egg(ax, y, z, [0.02, 1.91, 0.226], [0.016, 0.014, 0.018]), 0.014);
  // the mouth, hardly smiling
  d = smin(d, limb(ax, y, z, [0, 1.861, 0.207], [0.047, 1.866, 0.186], 0.011, 0.005), 0.012);
  d = smin(d, limb(ax, y, z, [0, 1.842, 0.203], [0.034, 1.847, 0.19], 0.013, 0.007), 0.012);
  d = smin(d, egg(x, y, z, [0, 1.785, 0.155], [0.045, 0.036, 0.04]), 0.04);
  // the ears
  d = smin(d, egg(ax, y, z, [0.205, 1.965, -0.005], [0.022, 0.07, 0.045]), 0.015);
  d = smin(d, limb(ax, y, z, [0.206, 1.93, 0.0], [0.2, 1.8, 0.012], 0.02, 0.022), 0.015);
  // the neck, with its three lines
  const neck = limb(x, wy, wz, [0, 1.42, -0.06], [0, 1.82, -0.01], 0.15, 0.115) + 0.004 * Math.cos(wy * 105);
  return smin(d, neck, 0.05);
};
/** tight blue curls, and the knot of them on top */
const curls = (x: number, wy: number, wz: number) => {
  const y = nodY(wy, wz), z = nodZ(wy, wz);
  const d = smin(egg(x, y, z, [0, 2.045, -0.028], [0.215, 0.215, 0.222]), egg(x, y, z, [0, 2.24, -0.035], [0.095, 0.1, 0.095]), 0.05);
  if (d > 0.05) return d;
  const cut = (z - 0.13) * 0.9 + (2.115 - y) * 1.1 - 0.02, a = Math.atan2(x, z + 0.03) * 13, b = y * 62;
  return smax(d, Math.min(cut, 0.4), 0.02) - 0.006 * Math.cos(a) * Math.cos(b) - 0.003;
};
/** The painted lines of the face, laid on the skin as thin strips (they are far finer than the skin's own points): eyes cast
 *  down, brows, lips, the mark between the brows */
export function features(f: Figure): THREE.BufferGeometry {
  const pos: number[] = [], nor: number[] = [], col: number[] = [], idx: number[] = [], c = new THREE.Color();
  /** a spot on a head held straight, seen from the front: where the skin is there, a hair before it; and the way it is turned */
  const on = (x: number, y: number) => {
    let z = 0.32, d = 0, X = x, Y = 0, Z = 0;
    for (let k = 0; k < 40; k++) { Y = 1.78 + (y - 1.78) * BC - z * BS; Z = (y - 1.78) * BS + z * BC; d = f.dist(X, Y, Z); if (d < 0.0004) break; z -= d * 0.7; }
    const e = 0.004, n = new THREE.Vector3(f.dist(X + e, Y, Z) - f.dist(X - e, Y, Z), f.dist(X, Y + e, Z) - f.dist(X, Y - e, Z), f.dist(X, Y, Z + e) - f.dist(X, Y, Z - e)).normalize();
    return [new THREE.Vector3(X, Y, Z).addScaledVector(n, 0.0035), n];
  };
  /** a strip from t = 0 to 1: its middle, and half its width */
  const strip = (color: number, m: number, at: (t: number) => [number, number, number]) => {
    c.setHex(color);
    for (let k = 0; k <= m; k++) {
      const [x, y, w] = at(k / m);
      for (const e of [-1, 1]) { const [p, n] = on(x, y + e * w); pos.push(p.x, p.y, p.z); nor.push(n.x, n.y, n.z); col.push(c.r, c.g, c.b); }
      if (k) { const q = pos.length / 3; idx.push(q - 4, q - 3, q - 2, q - 3, q - 1, q - 2); }
    }
  };
  for (const e of [-1, 1]) {
    // (u from the nose, -1, to the temple, 1)
    const u = (t: number) => t * 2 - 1, x = (t: number, half: number) => e * (0.078 + half * u(t));
    strip(face.white, 8, (t) => [x(t, 0.036), 1.9625 - 0.001 * u(t), 0.0042 * (1 - u(t) ** 2)]);
    strip(face.line, 4, (t) => [e * (0.076 + 0.011 * u(t)), 1.9625, 0.0042]);
    strip(face.line, 12, (t) => [x(t, 0.043), 1.9675 - 0.0045 * u(t) ** 2 + 0.002 * u(t), 0.0008 + 0.0024 * Math.sqrt(1 - Math.abs(u(t)) ** 3)]);
    strip(face.line, 14, (t) => [e * (0.084 + 0.06 * u(t)), 2.036 - 0.018 * u(t) ** 2 - 0.004 * u(t), 0.0006 + 0.0032 * (1 - Math.abs(u(t)) ** 2.5)]);
  }
  const v = (t: number) => t * 2 - 1;
  strip(face.lip, 14, (t) => { const a = Math.abs(v(t)); return [0.04 * v(t), 1.861 + 0.0045 * a * a - 0.002 * Math.exp(-a * a * 40), 0.0005 + 0.0062 * (1 - a ** 1.6)]; });
  strip(face.lip, 12, (t) => { const a = Math.abs(v(t)); return [0.031 * v(t), 1.846 + 0.006 * a * a, 0.0005 + 0.0068 * (1 - a * a)]; });
  strip(0x5a2018, 12, (t) => { const a = Math.abs(v(t)); return [0.043 * v(t), 1.8535 + 0.009 * a * a, 0.0012]; });
  strip(face.lip, 6, (t) => [0.009 * v(t), 2.05, 0.0095 * Math.sqrt(Math.max(0, 1 - v(t) ** 2))]);
  const n = pos.length / 3, g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setAttribute('aKind', new THREE.Float32BufferAttribute(new Array(n).fill(PAINTED), 1));
  g.setAttribute('aFree', new THREE.Float32BufferAttribute(new Array(n).fill(0.9), 1));
  g.setIndex(idx);
  return g;
}

/** Shakyamuni, touching the earth: gilded, hair blue, a robe over the left shoulder */
export const buddha: Figure = (() => {
  const bare = (x: number, y: number, z: number) => Math.min(reaching(x, y, z), head(x, y, z));
  /** under the robe: below the line from the left shoulder to under the right arm (and all of the back) */
  const robed = (x: number, y: number) => (y < 1.33 + 0.86 * x || x > 0.17) && y < 1.52 - Math.max(0, 0.16 - Math.abs(x)) * 0.3;
  const robe = (x: number, y: number, z: number) => {
    let d = smin(smin(trunk(x, y, z), lap(x, y, z, 1), 0.07), legs(x, y, z), 0.1);
    if (d < 0.05 && robed(x, y)) {
      // (its folds: down from the shoulder over the chest, round the arm, and in arcs over the shins)
      const f = y > 0.5 ? x * 0.75 - y * 0.62 + z * 0.25 : Math.hypot(x * 0.55, y + 0.35, (z - 0.3) * 0.8) * 1.15;
      d -= 0.014 + 0.007 * Math.sin(f * 78);
    }
    return d;
  };
  return {
    box: [[-1.04, -0.06, -0.52], [1.04, 2.42, 0.74]],
    dist: (x, y, z) => {
      let d = robe(x, y, z);
      if (y > 1.3) { d = smin(d, head(x, y, z), 0.035); if (y > 1.75) d = Math.min(d, curls(x, y, z)); d = Math.min(d, egg(x, nodY(y, z), nodZ(y, z), [0, 2.35, -0.035], [0.03, 0.045, 0.03])); }
      if (x < -0.2 && y < 1.6) d = smin(d, reaching(x, y, z), y > 0.9 ? 0.06 : 0.015);
      return d;
    },
    paint: (x, y, z) => {
      if (nodY(y, z) > 2.32) return { color: 0xc23a28, kind: GOLD };
      if (y > 1.8 && curls(x, y, z) < 0.006) return { color: face.blue, kind: PAINTED };
      const skin = y > 1.55 || bare(x, y, z) < 0.012 || !robed(x, y);
      return { color: skin ? face.gold : 0xc98a30, kind: GOLD };
    },
  };
})();

/** An old master: robes up to the neck, both hands in the lap, and the red hat with its brim turned up */
export const master = (hat: number, robes: number): Figure => ({
  box: [[-1.04, -0.06, -0.52], [1.04, 2.78, 0.74]],
  dist: (x, y, z) => {
    let d = smin(smin(trunk(x, y, z), Math.min(lap(x, y, z, 1), lap(x, y, z, -1, 0.05)), 0.09), legs(x, y, z), 0.12);
    if (d < 0.05) d -= 0.02 + 0.008 * Math.sin((y > 0.5 ? Math.abs(x) * 0.8 - y * 0.55 : Math.hypot(x * 0.55, y + 0.35, (z - 0.3) * 0.8) * 1.15) * 66);
    if (y > 1.3) {
      d = smin(d, head(x, y, z), 0.03);
      const hy = nodY(y, z), hz = nodZ(y, z), crown = smin(egg(x, hy, hz, [0, 2.12, -0.03], [0.235, 0.17, 0.24]), limb(x, hy, hz, [0, 2.2, -0.03], [0, 2.62, -0.06], 0.17, 0.035), 0.12);
      d = Math.min(d, smax(crown, 2.06 - hy + hz * 0.12, 0.02), smax(egg(x, hy, hz, [0, 2.13, 0.1], [0.24, 0.15, 0.17]), 2.055 - hy, 0.02));
    }
    return d;
  },
  paint: (x, y, z) => {
    const hy = nodY(y, z), hz = nodZ(y, z);
    if (hy > 2.05 + hz * 0.1) return { color: Math.abs(x) < 0.03 && hz > 0.1 ? 0xe2ac4c : hy < 2.1 ? 0xd9a63a : hat, kind: CLOTH };
    if (y > 1.5 || (Math.abs(x) < 0.24 && z > 0.36 && y > 0.42 && y < 0.62)) return { color: face.gold, kind: GOLD };
    return { color: y > 0.5 && Math.abs(x + (y - 1) * 0.35) < 0.13 ? 0xd9a63a : robes, kind: CLOTH };
  },
});
