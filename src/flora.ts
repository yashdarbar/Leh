// Trees and shrubs built the way games build them: a branch skeleton dressed in many small cards,
// each card a cluster of leaves cut out of a texture. Light comes through the gaps, the crown has
// a ragged edge, and the cards move in the wind.
import * as THREE from 'three';
import { mulberry32 } from './noise';
import { noiseTexture } from './noisetex';
import { SUN_GLSL } from './light';
import { GUST_GLSL, uGust } from './wind';

// The trees of a Ladakhi village: Lombardy poplars, tall and close, leaves nearly to the ground; broader poplars; plots
// of young ones in rows, grown for roof poles; willows, most of them cut back to a bole every few years for their rods,
// some let grow from the ground up; and apricots by the houses.
export type TreeKind = 'poplar' | 'broad' | 'young' | 'willow' | 'osier' | 'apricot' | 'bush' | 'shrub';
const SEED: Record<TreeKind, number> = { poplar: 42, willow: 42, bush: 28, shrub: 35, broad: 61, young: 77, osier: 83, apricot: 95 };

// --- leaf textures --------------------------------------------------------------------------
const texCache = new Map<string, THREE.Texture>();

/** A cluster of leaves on twigs, grey so the instance colour tints it. A solid square in the
 *  top-right corner is the bark's texel. */
export function leafTexture(shape: 'round' | 'narrow'): THREE.Texture {
  const hit = texCache.get(shape);
  if (hit) return hit;
  const S = 256;
  const cv = document.createElement('canvas');
  cv.width = cv.height = S;
  const g = cv.getContext('2d')!;
  const rnd = mulberry32(shape === 'round' ? 7 : 9);
  const C = S / 2;
  // twigs
  g.lineCap = 'round';
  for (let k = 0; k < 6; k++) {
    const a = rnd() * Math.PI * 2;
    g.strokeStyle = 'rgb(70,64,56)';
    g.lineWidth = 2.2;
    g.beginPath();
    g.moveTo(C + Math.cos(a) * 8, C + Math.sin(a) * 8);
    g.lineTo(C + Math.cos(a) * S * 0.38, C + Math.sin(a) * S * 0.38);
    g.stroke();
  }
  // leaves: denser and darker towards the middle of the cluster
  const n = shape === 'round' ? 235 : 210;
  for (let k = 0; k < n; k++) {
    const r = Math.pow(rnd(), 0.7) * S * 0.42;
    const a = rnd() * Math.PI * 2;
    const x = C + Math.cos(a) * r, y = C + Math.sin(a) * r;
    const rot = a + (rnd() - 0.5) * 1.6;
    const len = shape === 'round' ? 9 + rnd() * 7 : 16 + rnd() * 9;
    const wid = shape === 'round' ? len * (0.7 + rnd() * 0.2) : len * (0.18 + rnd() * 0.08);
    const v = Math.min(255, Math.round(165 + 55 * (r / (S * 0.42)) + rnd() * 45));
    g.save();
    g.translate(x, y);
    g.rotate(rot);
    g.fillStyle = `rgb(${v},${v},${v})`;
    g.beginPath();
    if (shape === 'round') {
      // poplar: a pointed, roughly triangular leaf
      g.moveTo(0, -len * 0.5);
      g.quadraticCurveTo(wid * 0.75, -len * 0.05, 0, len * 0.5);
      g.quadraticCurveTo(-wid * 0.75, -len * 0.05, 0, -len * 0.5);
    } else {
      g.ellipse(0, 0, wid * 0.5, len * 0.5, 0, 0, Math.PI * 2);
    }
    g.fill();
    // lit edge on one side, a vein
    g.strokeStyle = `rgba(255,255,255,${0.12 + rnd() * 0.1})`;
    g.lineWidth = 1;
    g.beginPath();
    g.moveTo(0, -len * 0.45);
    g.lineTo(0, len * 0.4);
    g.stroke();
    g.restore();
  }
  // bark texel
  g.fillStyle = '#fff';
  g.fillRect(S - 12, 0, 12, 12);

  // bleed colour into the transparent pixels so mipmaps don't darken the leaf edges
  const img = g.getImageData(0, 0, S, S);
  const d = img.data;
  for (let i = 0; i < d.length; i += 4) if (d[i + 3] < 10) { d[i] = d[i + 1] = d[i + 2] = 175; d[i + 3] = 0; }
  // flip rows: DataTexture has v=0 at the first row
  const flip = new Uint8Array(d.length);
  for (let y = 0; y < S; y++) flip.set(d.subarray((S - 1 - y) * S * 4, (S - y) * S * 4), y * S * 4);
  const tex = new THREE.DataTexture(flip, S, S, THREE.RGBAFormat);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  texCache.set(shape, tex);
  return tex;
}
const BARK_UV = [0.977, 0.977];

// --- geometry -----------------------------------------------------------------------------------
interface Parts { pos: number[]; nor: number[]; uv: number[]; col: number[]; leaf: number[]; sway: number[]; idx: number[] }
const newParts = (): Parts => ({ pos: [], nor: [], uv: [], col: [], leaf: [], sway: [], idx: [] });

/** A tapered limb from a to b: a few sided prism, bark coloured. */
function limb(P: Parts, a: THREE.Vector3, b: THREE.Vector3, r0: number, r1: number, sides: number, bark: THREE.Color, foot = 0.8) {
  const ax = new THREE.Vector3().subVectors(b, a);
  ax.normalize();
  const t1 = new THREE.Vector3(1, 0, 0);
  if (Math.abs(ax.x) > 0.9) t1.set(0, 0, 1);
  t1.cross(ax).normalize();
  const t2 = new THREE.Vector3().crossVectors(ax, t1);
  const ring = (c: THREE.Vector3, r: number, k: number) => {
    const ang = (k / sides) * Math.PI * 2;
    const n = t1.clone().multiplyScalar(Math.cos(ang)).addScaledVector(t2, Math.sin(ang));
    return { p: c.clone().addScaledVector(n, r), n };
  };
  // two rings of shared vertices: base (darker) and tip
  const v0 = P.pos.length / 3;
  for (const [c, r, dark] of [[a, r0, foot], [b, r1, 1]] as [THREE.Vector3, number, number][]) {
    for (let k = 0; k < sides; k++) {
      const q = ring(c, r, k);
      P.pos.push(q.p.x, q.p.y, q.p.z);
      P.nor.push(q.n.x, q.n.y, q.n.z);
      P.uv.push(BARK_UV[0], BARK_UV[1]);
      P.col.push(bark.r * dark, bark.g * dark, bark.b * dark);
      P.leaf.push(0);
      P.sway.push(0);
    }
  }
  for (let k = 0; k < sides; k++) {
    const k1 = (k + 1) % sides;
    P.idx.push(v0 + k, v0 + sides + k, v0 + sides + k1, v0 + k, v0 + sides + k1, v0 + k1);
  }
}

/** A leaf card centred on p. Normals point out of the crown (centre c, radii R) so the crown
 *  shades as one soft volume instead of a pile of flat cards. */
function card(P: Parts, rnd: () => number, p: THREE.Vector3, size: number, c: THREE.Vector3, R: THREE.Vector3, droop: number, tall = 1) {
  const out = new THREE.Vector3().subVectors(p, c).divide(R);
  const rad = out.length();
  out.normalize();
  const rn = new THREE.Vector3(rnd() * 2 - 1, rnd() * 2 - 1, rnd() * 2 - 1).normalize();
  const n = out.clone().multiplyScalar(0.55).addScaledVector(rn, 0.75);
  if (tall > 1) n.y *= 0.35; // (a tuft on an upright branch stands up)
  n.normalize();
  const t1 = new THREE.Vector3(0, 1, 0).cross(n);
  if (t1.lengthSq() < 1e-4) t1.set(1, 0, 0);
  t1.normalize();
  const t2 = new THREE.Vector3().crossVectors(n, t1);
  const spin = tall > 1 ? (rnd() - 0.5) * 0.7 : rnd() * Math.PI * 2;
  const u = t1.clone().multiplyScalar(Math.cos(spin)).addScaledVector(t2, Math.sin(spin));
  const v = new THREE.Vector3().crossVectors(n, u);
  const h = size / 2, warm = (rnd() - 0.5) * 0.22, lit = 0.9 + rnd() * 0.2;
  const corners = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
  const ph = rnd();
  const vert = (k: number) => {
    const [a, b] = corners[k];
    const q = p.clone().addScaledVector(u, a * h).addScaledVector(v, b * h * tall);
    q.y -= droop * (b + 1) * 0.5 * h; // cards hang a little
    const sn = new THREE.Vector3().subVectors(q, c).divide(R).normalize();
    const nn = sn.multiplyScalar(0.8).addScaledVector(out, 0.2);
    nn.y += 0.22;
    nn.normalize();
    // occlusion: inner cards and the underside of the crown are darker
    const ao = THREE.MathUtils.clamp(0.62 + 0.38 * Math.min(1, rad), 0.5, 1) * (0.8 + 0.2 * THREE.MathUtils.smoothstep(sn.y, -0.8, 0.6));
    return { q, nn, uv: [(a + 1) / 2, (b + 1) / 2], ao };
  };
  const vs = [0, 1, 2, 3].map(vert);
  const v0 = P.pos.length / 3;
  P.idx.push(v0, v0 + 1, v0 + 2, v0, v0 + 2, v0 + 3);
  for (const w of vs) {
    P.pos.push(w.q.x, w.q.y, w.q.z);
    P.nor.push(w.nn.x, w.nn.y, w.nn.z);
    P.uv.push(0.02 + w.uv[0] * 0.92, 0.02 + w.uv[1] * 0.92); // stay clear of the bark texel
    P.col.push(w.ao * lit * (1 + warm), w.ao * lit, w.ao * lit * (1 - warm));
    P.leaf.push(1);
    P.sway.push(ph);
  }
}

/** A point inside an ellipsoid shell, biased to the outside. */
function inShell(rnd: () => number, c: THREE.Vector3, R: THREE.Vector3, inner: number) {
  for (;;) {
    const d = new THREE.Vector3(rnd() * 2 - 1, rnd() * 2 - 1, rnd() * 2 - 1);
    const l = d.length();
    if (l > 1 || l < 1e-3) continue;
    d.multiplyScalar((inner + (1 - inner) * Math.pow(rnd(), 0.45)) / l);
    return d.multiply(R).add(c);
  }
}

function toGeometry(P: Parts) {
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(P.pos, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(P.nor, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(P.uv, 2));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(P.col, 3));
  geo.setAttribute('leaf', new THREE.Float32BufferAttribute(P.leaf, 1));
  geo.setAttribute('sway', new THREE.Float32BufferAttribute(P.sway, 1));
  geo.setIndex(P.idx);
  geo.computeBoundingSphere();
  return geo;
}

/** One tree model. Several variants of each kind are made so a row of trees isn't a row of clones. */
export function treeGeo(kind: TreeKind, variant: number, low: boolean, far = false): THREE.BufferGeometry {
  const rnd = mulberry32(1000 + variant * 31 + SEED[kind]);
  const P = newParts();
  const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
  // far: the distant stand-in, a third of the cards, half as big again, no branches
  const dens = (low ? 0.55 : 1) * (far ? 0.33 : 1), grow = (low ? 1.28 : 1) * (far ? 1.55 : 1);
  const branches = far ? 0 : low ? 0.45 : 1;
  const bark = new THREE.Color({ poplar: 0xa39d8c, broad: 0x8c8574, young: 0x9aa08a, willow: 0x776a5a, osier: 0x6a5c4a, apricot: 0x4f4038, bush: 0x5e5246, shrub: 0x5e5246 }[kind]);
  /** a bough: rising from a, tilted from upright, len long */
  const bough = (a: THREE.Vector3, turn: number, tilt: number, len: number, r0: number, r1: number, sides = 4) => {
    const b = a.clone().add(V(Math.cos(turn) * Math.sin(tilt) * len, Math.cos(tilt) * len, Math.sin(turn) * Math.sin(tilt) * len));
    limb(P, a, b, r0, r1, sides, bark);
    return b;
  };
  /** a trunk in n pieces along a slight curve, spreading at the root */
  const trunk = (H: number, r: number, lean: THREE.Vector3, n: number, sides: number) => {
    const at = (t: number) => V(lean.x * t * t, H * t, lean.z * t * t);
    const foot = Math.min(0.5, r * 2.6);
    limb(P, V(0, -0.35, 0), V(0, foot, 0), r * 1.75, r, sides, bark);
    let prev = V(0, foot, 0);
    for (let k = 1; k <= n; k++) { const p = at(Math.max(k / n, foot / H)); limb(P, prev, p, r * (1 - (k - 1) / (n + 0.6)), r * (1 - k / (n + 0.6)), sides, bark, 1); prev = p; }
    return at;
  };
  /** leaves over some lumps (middle x, y, z and radii x, y, z), as one crown */
  const crown = (n: number, lumps: number[][], c: THREE.Vector3, R: THREE.Vector3, size: number, droop: number, tall = 1, inner = 0.45) => {
    const big = lumps.map((l) => l[3] * l[4] + l[4] * l[5]), all = big.reduce((a, b) => a + b, 0);
    for (let k = 0; k < Math.round(n * dens); k++) {
      let w = rnd() * all, i = 0;
      while (i < lumps.length - 1 && (w -= big[i]) > 0) i++;
      const l = lumps[i];
      card(P, rnd, inShell(rnd, V(l[0], l[1], l[2]), V(l[3], l[4], l[5]), inner), size * (0.82 + rnd() * 0.36) * grow, c, R, droop, tall);
    }
  };

  if (kind === 'poplar' || kind === 'young') {
    // Lombardy poplar: one straight leader, steep branches all the way up, a narrow spire with leaves nearly to the ground
    const young = kind === 'young';
    const H = young ? 5.6 + rnd() * 1.2 : 12.5 + rnd() * 2, wide = young ? 0.62 : 1.45 + rnd() * 0.25;
    const lean = V((rnd() - 0.5) * 0.4, 0, (rnd() - 0.5) * 0.4), at = trunk(H * 0.93, young ? 0.055 : 0.17, lean, far || young ? 2 : 4, far || young ? 4 : 7);
    const y0 = young ? 0.9 : 1.0 + rnd() * 0.5;
    // how wide the spire is at a height: soon at its widest, then drawn in slowly to the tip
    const span = (f: number) => wide * Math.min(1, 0.42 + 2.4 * f) * Math.pow(1 - Math.pow(f, 2.1), 0.72);
    for (let k = 0, nb = Math.round((young ? 5 : 20) * branches); k < nb; k++) {
      const f = 0.02 + 0.8 * (k / nb), a0 = at((y0 + f * (H - y0) * 0.9) / H);
      bough(a0, k * 2.4 + rnd(), 0.2 + rnd() * 0.2, (young ? 0.9 : 1.6 + 1.5 * span(f) / wide) * (0.8 + rnd() * 0.4), young ? 0.02 : 0.055, 0.015);
    }
    const c = V(lean.x * 0.4, (y0 + H) / 2, lean.z * 0.4), R = V(wide, (H - y0) / 2, wide);
    for (let k = 0, n = Math.round((young ? 42 : 125) * dens), a = 0; k < n; k++) {
      let f = rnd();
      while (rnd() * wide > span(f) + 0.12 * wide) f = rnd();
      a += 2.4 + rnd() * 0.5;
      // (the edge is ragged: here and there a tuft stands out of it)
      const r = span(f) * (0.3 + 0.7 * Math.pow(rnd(), 0.55)) * (rnd() < 0.12 ? 1.22 : 1), y = y0 + f * (H - y0), l = Math.pow(y / H, 2);
      card(P, rnd, V(lean.x * l + Math.cos(a) * r, y, lean.z * l + Math.sin(a) * r), (young ? 0.72 : 1.08) * (0.8 + rnd() * 0.45) * (1 - 0.35 * f) * grow, c, R, 0, 1.35);
    }
  } else if (kind === 'broad') {
    // the broader poplar: a trunk that forks, and a high uneven crown
    const H = 9.5 + rnd() * 1.6, fork = 2.6 + rnd() * 0.6;
    trunk(fork, 0.23, V((rnd() - 0.5) * 0.3, 0, (rnd() - 0.5) * 0.3), 2, far ? 4 : 7);
    const lumps: number[][] = [[0, H - 2.4, 0, 1.7, 2.4, 1.7]], n = 5;
    for (let k = 0; k < n; k++) {
      const a = (k / n) * 6.28 + rnd() * 0.8, y = fork + 1.6 + rnd() * 3, out = 1.1 + rnd() * 0.5;
      lumps.push([Math.cos(a) * out, y + 0.6, Math.sin(a) * out, 1.45, 1.6 + rnd() * 0.5, 1.45]);
      if (!far) limb(P, V(0, fork - 0.4, 0), V(Math.cos(a) * out, y + 0.5, Math.sin(a) * out), 0.12, 0.04, 5, bark);
    }
    if (!far) limb(P, V(0, fork - 0.3, 0), V(0, H - 1.6, 0), 0.17, 0.05, 5, bark, 1);
    crown(125, lumps, V(0, H * 0.6, 0), V(2.6, H * 0.42, 2.6), 1.25, 0.12, 1.12);
  } else if (kind === 'willow') {
    // a pollard: a bole a little over head height, swollen where it has been cut, and a sheaf of rods straight up from it
    const H = 1.9 + rnd() * 0.7, top = V((rnd() - 0.5) * 0.6, H, (rnd() - 0.5) * 0.6), s = far ? 4 : 7;
    limb(P, V(0, -0.35, 0), V(top.x * 0.2, 0.4, top.z * 0.2), 0.42, 0.25, s, bark);
    limb(P, V(top.x * 0.2, 0.4, top.z * 0.2), V(top.x, H - 0.25, top.z), 0.25, 0.24, s, bark, 1);
    limb(P, V(top.x, H - 0.25, top.z), V(top.x, H + 0.12, top.z), 0.24, 0.36, s, bark, 1);
    const nb = Math.round(17 * branches), up = 2.6 + rnd() * 0.9, wave = rnd() * 6.28;
    for (let k = 0; k < nb; k++) bough(top, k * 2.4 + rnd() * 0.5, 0.12 + 0.8 * Math.sqrt(k / nb), up * (0.6 + rnd() * 0.3), 0.045, 0.015);
    // (like a shuttlecock: narrow where the rods leave the bole, widest near the top, and nowhere quite even)
    const c = V(top.x, H + up * 0.45, top.z), R = V(2.3, up * 0.62, 2.3);
    for (let k = 0, n = Math.round(95 * dens), a = rnd(); k < n; k++) {
      a += 2.4 + rnd() * 0.5;
      const uneven = 1 + 0.2 * Math.sin(a * 2 + wave) + 0.13 * Math.sin(a * 5 + wave * 3);
      const f = Math.pow(rnd(), 0.8), r = (0.55 + 1.75 * Math.pow(f, 0.75)) * uneven * Math.sqrt(Math.max(0, 1 - Math.pow(Math.max(0, f - 0.5) / 0.55, 2))) * (0.35 + 0.65 * Math.sqrt(rnd()));
      card(P, rnd, V(top.x + Math.cos(a) * r, H - 0.1 + f * up * (1 + 0.17 * uneven), top.z + Math.sin(a) * r), (1.0 + rnd() * 0.45) * grow, c, R, 0.05, 1.25);
    }
  } else if (kind === 'osier') {
    // a willow never cut back: several stems from the ground, leaves hanging almost to it
    const H = 5.6 + rnd() * 1.4, lumps: number[][] = [], n = 4;
    for (let k = 0; k < n; k++) {
      const a = (k / n) * 6.28 + rnd(), out = 0.9 + rnd() * 0.6, y = H * (0.5 + 0.16 * rnd());
      const mid = bough(V(Math.cos(a) * 0.15, -0.3, Math.sin(a) * 0.15), a, 0.3 + rnd() * 0.15, H * 0.36, 0.15, 0.1, far ? 3 : 5);
      if (!far) for (let i = 0; i < 3 * branches; i++) bough(mid, a + (rnd() - 0.5) * 2, 0.2 + rnd() * 0.45, H * 0.27, 0.07, 0.02);
      lumps.push([Math.cos(a) * out, y, Math.sin(a) * out, 1.7, H * 0.3, 1.7], [Math.cos(a + 0.6) * out * 1.5, H * 0.26, Math.sin(a + 0.6) * out * 1.5, 1.2, H * 0.2, 1.2]);
    }
    lumps.push([0, H * 0.74, 0, 1.5, H * 0.25, 1.5]);
    crown(120, lumps, V(0, H * 0.45, 0), V(2.9, H * 0.55, 2.9), 1.3, 0.35, 1, 0.5);
  } else if (kind === 'apricot') {
    // low and round, dark leaves on a crooked black trunk
    const fork = 1.0 + rnd() * 0.3, H = 4.0 + rnd() * 0.8, lumps: number[][] = [[0, H - 1.2, 0, 1.4, 1.1, 1.4]], n = 5;
    trunk(fork, 0.17, V((rnd() - 0.5) * 0.5, 0, (rnd() - 0.5) * 0.5), 1, far ? 4 : 6);
    for (let k = 0; k < n; k++) {
      const a = (k / n) * 6.28 + rnd() * 0.7, out = 1.15 + rnd() * 0.35, y = 1.9 + rnd() * 0.8;
      if (!far) limb(P, V(0, fork - 0.15, 0), V(Math.cos(a) * out, y, Math.sin(a) * out), 0.09, 0.03, 4, bark);
      lumps.push([Math.cos(a) * out, y + 0.25, Math.sin(a) * out, 1.15, 0.95, 1.15]);
    }
    crown(80, lumps, V(0, H * 0.58, 0), V(2.3, H * 0.42, 2.3), 1.05, 0.15, 1, 0.5);
  } else {
    // bush (sea buckthorn by the water) or shrub (a dry desert shrub): a few stems, a low dome
    const big = kind === 'bush';
    const c = V(0, big ? 0.85 : 0.4, 0), R = big ? V(1.3, 1.0, 1.3) : V(0.6, 0.42, 0.6);
    for (let k = 0; k < (far ? 0 : big ? 6 : 4); k++) {
      const a = rnd() * Math.PI * 2;
      limb(P, V(0, -0.1, 0), V(Math.cos(a) * R.x * 0.6, c.y + R.y * 0.6, Math.sin(a) * R.z * 0.6), big ? 0.06 : 0.03, 0.02, 3, bark);
    }
    const n = Math.round((big ? 60 : 36) * dens);
    for (let k = 0; k < n; k++) {
      const p = inShell(rnd, c, R, 0.3);
      if (p.y < 0.05) p.y = 0.05 + rnd() * 0.2;
      card(P, rnd, p, (big ? 0.95 : 0.55) * (0.8 + rnd() * 0.4) * grow, c, R, 0.1);
    }
  }
  const geo = toGeometry(P);
  // its shadow is as thick with half the leaves
  const wood = P.leaf.indexOf(1), first = P.idx.findIndex((i) => i >= wood);
  geo.userData.cast = first + Math.ceil((P.idx.length - first) / 12) * 6;
  geo.userData.shape = kind === 'willow' || kind === 'osier' ? 'narrow' : 'round';
  geo.userData.small = kind === 'bush' || kind === 'shrub';
  return geo;
}

/** Sheaves of barley leant together to dry on a cut field. */
export function stook(variant: number) {
  const rnd = mulberry32(400 + variant), P = newParts(), V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
  const n = 5 + variant;
  for (let k = 0; k < n; k++) {
    const a = (k / n) * 6.28 + rnd() * 0.4, c = Math.cos(a), s = Math.sin(a), tie = 0.62 + rnd() * 0.08, straw = new THREE.Color(0xc2a468).multiplyScalar(0.85 + rnd() * 0.3);
    const foot = V(c * 0.42, 0, s * 0.42), band = V(c * 0.13, tie, s * 0.13);
    limb(P, foot, band, 0.17, 0.075, 6, straw.clone().multiplyScalar(0.8));
    limb(P, band, V(c * 0.02 - s * 0.1, tie + 0.42 + rnd() * 0.1, s * 0.02 + c * 0.1), 0.075, 0.17, 6, straw);
    limb(P, V(c * 0.02 - s * 0.1, tie + 0.4, s * 0.02 + c * 0.1), V(c * 0.04 - s * 0.1, tie + 0.62, s * 0.04 + c * 0.1), 0.17, 0.02, 6, straw);
  }
  return toGeometry(P);
}

/** n variants of a kind, each carrying its distant stand-in in userData.far */
export function treeGeos(kind: TreeKind, n: number, low: boolean) {
  return Array.from({ length: n }, (_, v) => {
    const g = treeGeo(kind, v, low);
    g.userData.far = treeGeo(kind, v, low, true);
    return g;
  });
}

// --- material ---------------------------------------------------------------------------------
const matCache = new Map<string, THREE.Material>();
export const floraTime = { value: 0 };

/** Cut-out leaves that sway, shade as a volume, and glow when the sun is behind them. off: for those far off, where the
 *  finest of it doesn't show. */
export function foliage(shape: 'round' | 'narrow', low = false, off = false): THREE.Material {
  const key = shape + (low ? '-low' : off ? '-off' : '');
  const hit = matCache.get(key);
  if (hit) return hit;
  const m = new THREE.MeshLambertMaterial({ vertexColors: true, map: leafTexture(shape), alphaTest: 0.5, side: THREE.DoubleSide });
  if (low || off) m.defines = { PLAIN: 1 };
  // the high tier draws into a multisampled target: soft leaf edges from alpha-to-coverage
  if (!low) m.alphaToCoverage = true;
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uTime = floraTime;
    sh.uniforms.uGust = uGust;
    sh.uniforms.tNoise = { value: noiseTexture() };
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', `#include <common>
uniform float uTime;
attribute float leaf;
attribute float sway;
varying float vLeaf;
varying vec3 vLeafW;
varying vec3 vObjP;
varying float vSun;
uniform vec4 uShadeA, uShadeB;
uniform vec3 uLightDir;
uniform highp sampler2D tShade[2];
uniform sampler2D tCloud;
uniform vec4 uCloudMove;
${SUN_GLSL}${GUST_GLSL}`)
      .replace('#include <color_vertex>', `
vColor = vec4(1.0);
#ifdef USE_COLOR
vColor.rgb *= color;
#endif
#ifdef USE_INSTANCING_COLOR
vColor.rgb *= mix(vec3(1.0), instanceColor.rgb, leaf);
#endif`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
vLeaf = leaf;
vObjP = position;
{
  vec3 ip = vec3(0.0);
  vec2 way = vec2(0.8, 0.6); // the wind's, as the tree itself is turned
#ifdef USE_INSTANCING
  ip = instanceMatrix[3].xyz;
  way = vec2(dot(instanceMatrix[0].xz, way), dot(instanceMatrix[2].xz, way)) / length(instanceMatrix[0].xyz);
#endif
  float ph = ip.x * 0.071 + ip.z * 0.053;
  float h = max(position.y, 0.0);
  // the whole tree leans over as a gust comes by, rocks in it and recovers; the cards flutter
  float gust = min(gustAt(ip.xz), 1.8);
  float s = (sin(uTime * 1.1 + ph) * 0.6 + sin(uTime * 2.3 + ph * 1.7) * 0.25) * (0.35 + 0.6 * gust);
  transformed.xz += way * (s + 0.75 * gust) * 0.0022 * h * h;
  transformed += leaf * normal * sin(uTime * 7.0 + sway * 40.0 + ph) * 0.045 * (0.25 + 0.8 * gust);
  mat4 im = mat4(1.0);
#ifdef USE_INSTANCING
  im = instanceMatrix;
#endif
  vLeafW = (modelMatrix * im * vec4(transformed, 1.0)).xyz;
  vSun = ridgeSun(vLeafW) * cloudSun(vLeafW);
}`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
uniform sampler2D tNoise;
varying float vLeaf;
varying vec3 vLeafW;
varying vec3 vObjP;
varying float vSun; // (the leaves are small: their corners will do)`)
      .replace('#include <lights_fragment_begin>', THREE.ShaderChunk.lights_fragment_begin.replace('ridgeSun( fogWorld() ) * cloudSun( fogWorld() )', 'vSun'))
      .replace('#include <alphatest_fragment>', `
{
  // keep distant crowns full: mipmapped alpha fades, so the cut-off drops with distance
  float dd = length(vLeafW - cameraPosition);
  float thr = mix(0.5, 0.22, smoothstep(25.0, 220.0, dd));
#ifdef ALPHA_TO_COVERAGE
  if (vLeaf > 0.5) {
    float fw = max(fwidth(diffuseColor.a), 1e-4);
    diffuseColor.a = clamp((diffuseColor.a - thr) / fw + 0.5, 0.0, 1.0);
    if (diffuseColor.a <= 0.0) discard;
  } else diffuseColor.a = 1.0;
#else
  if (vLeaf > 0.5 && diffuseColor.a < thr) discard;
#endif
}`)
      .replace('#include <normal_fragment_begin>', `#include <normal_fragment_begin>
// leaf normals point out of the crown on both faces of a card
if (vLeaf > 0.5) normal = normalize(vNormal);`)
      .replace('#include <color_fragment>', `#include <color_fragment>
#ifndef PLAIN
{
  // patches of light and dark foliage across the crown
  float cl = texture2D(tNoise, vObjP.xy * 0.19 + vObjP.z * 0.11).r * 0.6 + texture2D(tNoise, vObjP.zy * 0.47 + 0.3).r * 0.4;
  // and on the bark, long cracks and grey blotches
  float bk = texture2D(tNoise, vec2(dot(vObjP.xz, vec2(1.7, 1.3)), vObjP.y * 0.21)).r * 0.6 + texture2D(tNoise, vec2(vObjP.x - vObjP.z, vObjP.y) * 0.8).a * 0.4;
  diffuseColor.rgb *= mix(0.45 + 1.0 * bk, 0.72 + 0.55 * cl, vLeaf);
}
#endif`)
      .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
{
  vec3 vd = normalize(vLeafW - cameraPosition);
  float tr = max(dot(vd, uLightDir), 0.0);
  tr *= tr * tr;
  reflectedLight.directDiffuse += diffuseColor.rgb * directionalLights[0].color * (vec3(0.3, 0.29, 0.2) * tr * 1.1 + vec3(0.07, 0.075, 0.045)) * vLeaf * vSun;
  // (and light from the sky and the bright ground gets in among the leaves from all round)
  reflectedLight.indirectDiffuse *= 1.0 + 0.7 * vLeaf;
}`);
  };
  m.customProgramCacheKey = () => 'foliage-' + key;
  matCache.set(key, m);
  return m;
}

