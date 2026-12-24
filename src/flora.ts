// Trees and shrubs built the way games build them: a branch skeleton dressed in many small cards,
// each card a cluster of leaves cut out of a texture. Light comes through the gaps, the crown has
// a ragged edge, and the cards move in the wind.
import * as THREE from 'three';
import { mulberry32 } from './noise';
import { noiseTexture } from './noisetex';
import { SUN_GLSL } from './light';

export type TreeKind = 'poplar' | 'willow' | 'bush' | 'shrub';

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
  const n = shape === 'round' ? 95 : 120;
  for (let k = 0; k < n; k++) {
    const r = Math.pow(rnd(), 0.7) * S * 0.42;
    const a = rnd() * Math.PI * 2;
    const x = C + Math.cos(a) * r, y = C + Math.sin(a) * r;
    const rot = a + (rnd() - 0.5) * 1.6;
    const len = shape === 'round' ? 13 + rnd() * 9 : 22 + rnd() * 12;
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
function limb(P: Parts, a: THREE.Vector3, b: THREE.Vector3, r0: number, r1: number, sides: number, bark: THREE.Color) {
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
  for (const [c, r, dark] of [[a, r0, 0.8], [b, r1, 1]] as [THREE.Vector3, number, number][]) {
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
function card(P: Parts, rnd: () => number, p: THREE.Vector3, size: number, c: THREE.Vector3, R: THREE.Vector3, droop: number) {
  const out = new THREE.Vector3().subVectors(p, c).divide(R);
  const rad = out.length();
  out.normalize();
  const rn = new THREE.Vector3(rnd() * 2 - 1, rnd() * 2 - 1, rnd() * 2 - 1).normalize();
  const n = out.clone().multiplyScalar(0.55).addScaledVector(rn, 0.75).normalize();
  const t1 = new THREE.Vector3(0, 1, 0).cross(n);
  if (t1.lengthSq() < 1e-4) t1.set(1, 0, 0);
  t1.normalize();
  const t2 = new THREE.Vector3().crossVectors(n, t1);
  const spin = rnd() * Math.PI * 2;
  const u = t1.clone().multiplyScalar(Math.cos(spin)).addScaledVector(t2, Math.sin(spin));
  const v = new THREE.Vector3().crossVectors(n, u);
  const h = size / 2;
  const corners = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
  const ph = rnd();
  const vert = (k: number) => {
    const [a, b] = corners[k];
    const q = p.clone().addScaledVector(u, a * h).addScaledVector(v, b * h);
    q.y -= droop * (b + 1) * 0.5 * h; // cards hang a little
    const sn = new THREE.Vector3().subVectors(q, c).divide(R).normalize();
    const nn = sn.multiplyScalar(0.8).addScaledVector(out, 0.2).normalize();
    // occlusion: inner cards and the underside of the crown are darker
    const ao = THREE.MathUtils.clamp(0.55 + 0.45 * Math.min(1, rad), 0.5, 1) * (0.75 + 0.25 * THREE.MathUtils.smoothstep(sn.y, -0.8, 0.6));
    return { q, nn, uv: [(a + 1) / 2, (b + 1) / 2], ao };
  };
  const vs = [0, 1, 2, 3].map(vert);
  const v0 = P.pos.length / 3;
  P.idx.push(v0, v0 + 1, v0 + 2, v0, v0 + 2, v0 + 3);
  for (const w of vs) {
    P.pos.push(w.q.x, w.q.y, w.q.z);
    P.nor.push(w.nn.x, w.nn.y, w.nn.z);
    P.uv.push(0.02 + w.uv[0] * 0.92, 0.02 + w.uv[1] * 0.92); // stay clear of the bark texel
    P.col.push(w.ao, w.ao, w.ao);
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
  const rnd = mulberry32(1000 + variant * 31 + kind.length * 7);
  const P = newParts();
  const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
  // far: the distant stand-in, a third of the cards, half as big again, no branches
  const dens = (low ? 0.55 : 1) * (far ? 0.33 : 1), grow = (low ? 1.28 : 1) * (far ? 1.55 : 1);
  const branches = far ? 0 : low ? 0.45 : 1;
  const bark = new THREE.Color(kind === 'poplar' ? 0x8d8676 : 0x5e5246);

  if (kind === 'poplar') {
    // Lombardy-style poplar: one straight leader, steep branches all the way up, a narrow spire
    const H = 12.5 + rnd() * 2;
    const lean = V((rnd() - 0.5) * 0.4, 0, (rnd() - 0.5) * 0.4);
    let prev = V(0, 0, 0);
    for (let k = 1; k <= 4; k++) {
      const p = V(lean.x * (k / 4) ** 2, (H * 0.92 * k) / 4, lean.z * (k / 4) ** 2);
      limb(P, prev, p, 0.24 * (1 - (k - 1) / 4.6), 0.24 * (1 - k / 4.6), 6, bark);
      prev = p;
    }
    const nb = Math.round(18 * branches);
    for (let k = 0; k < nb; k++) {
      const y = 2.2 + (k / nb) * (H - 3.5);
      const a = rnd() * Math.PI * 2, tilt = 0.28 + rnd() * 0.22;
      const len = (1.1 + 1.6 * Math.sin(Math.PI * Math.min(1, (y - 1.5) / (H - 2.5)))) * (0.8 + rnd() * 0.4);
      const a0 = V(lean.x * (y / H) ** 2, y, lean.z * (y / H) ** 2);
      limb(P, a0, a0.clone().add(V(Math.cos(a) * Math.sin(tilt) * len, Math.cos(tilt) * len, Math.sin(a) * Math.sin(tilt) * len)), 0.06, 0.02, 4, bark);
    }
    const c = V(lean.x * 0.5, H * 0.56, lean.z * 0.5), R = V(1.75, H * 0.47, 1.75);
    const n = Math.round(165 * dens);
    for (let k = 0; k < n; k++) {
      const p = inShell(rnd, c, R, 0.35);
      // spire: narrow towards the top, and a touch towards the bottom
      const f = (p.y - c.y) / R.y;
      const taper = f > 0 ? 1 - 0.62 * f * f : 1 - 0.25 * f * f;
      p.x = c.x + (p.x - c.x) * taper;
      p.z = c.z + (p.z - c.z) * taper;
      card(P, rnd, p, (1.25 + rnd() * 0.5) * grow, c, R, 0.15);
    }
  } else if (kind === 'willow') {
    // pollarded willow: a short thick bole and a dome of shoots
    const H = 2.3 + rnd() * 0.8;
    const top = V((rnd() - 0.5) * 0.5, H, (rnd() - 0.5) * 0.5);
    limb(P, V(0, -0.2, 0), V(top.x * 0.5, H * 0.5, top.z * 0.5), 0.42, 0.33, 7, bark);
    limb(P, V(top.x * 0.5, H * 0.5, top.z * 0.5), top, 0.33, 0.36, 7, bark);
    const nb = Math.round(14 * branches);
    for (let k = 0; k < nb; k++) {
      const a = (k / nb) * Math.PI * 2 + rnd() * 0.4, tilt = 0.35 + rnd() * 0.55;
      const len = 1.8 + rnd() * 1.4;
      limb(P, top, top.clone().add(V(Math.cos(a) * Math.sin(tilt) * len, Math.cos(tilt) * len, Math.sin(a) * Math.sin(tilt) * len)), 0.09, 0.03, 4, bark);
    }
    const lumps = [[0, 1.9, 0, 2.7, 2.0, 2.7], [1.3, 1.4, 0.8, 1.8, 1.5, 1.8], [-1.2, 1.6, -0.9, 1.9, 1.6, 1.9], [0.3, 2.6, -0.6, 1.6, 1.2, 1.6]];
    const n = Math.round(200 * dens);
    for (let k = 0; k < n; k++) {
      const l = lumps[Math.floor(rnd() * lumps.length)];
      const c = V(top.x + l[0], top.y + l[1], top.z + l[2]), R = V(l[3], l[4], l[5]);
      const p = inShell(rnd, c, R, 0.4);
      card(P, rnd, p, (1.45 + rnd() * 0.6) * grow, V(top.x, top.y + 1.9, top.z), V(2.9, 2.3, 2.9), 0.35);
    }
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
  geo.userData.shape = kind === 'willow' ? 'narrow' : 'round';
  geo.userData.small = kind === 'bush' || kind === 'shrub';
  return geo;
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

/** Cut-out leaves that sway, shade as a volume, and glow when the sun is behind them. */
export function foliage(shape: 'round' | 'narrow', low = false): THREE.Material {
  const key = shape + (low ? '-low' : '');
  const hit = matCache.get(key);
  if (hit) return hit;
  const m = new THREE.MeshLambertMaterial({ vertexColors: true, map: leafTexture(shape), alphaTest: 0.5, side: THREE.DoubleSide });
  if (low) m.defines = { LOW: 1 };
  // the high tier draws into a multisampled target: soft leaf edges from alpha-to-coverage
  else m.alphaToCoverage = true;
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uTime = floraTime;
    sh.uniforms.tNoise = { value: noiseTexture() };
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', `#include <common>
uniform float uTime;
attribute float leaf;
attribute float sway;
varying float vLeaf;
varying vec3 vLeafW;
varying vec3 vObjP;
#ifdef LOW
varying float vSun;
uniform vec4 uShadeA, uShadeB;
uniform vec3 uLightDir;
uniform highp sampler2D tShade[2];
uniform sampler2D tCloud;
uniform vec2 uCloudMove;
${SUN_GLSL}
#endif`)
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
#ifdef USE_INSTANCING
  ip = instanceMatrix[3].xyz;
#endif
  float ph = ip.x * 0.071 + ip.z * 0.053;
  float h = max(position.y, 0.0);
  // the whole tree leans and recovers in the gusts; the cards flutter
  float gust = 0.6 + 0.4 * sin(uTime * 0.37 + ph * 0.5);
  float s = (sin(uTime * 1.1 + ph) * 0.6 + sin(uTime * 2.3 + ph * 1.7) * 0.25) * gust;
  transformed.xz += vec2(0.8, 0.6) * s * 0.0022 * h * h;
  transformed += leaf * normal * sin(uTime * 7.0 + sway * 40.0 + ph) * 0.045 * gust;
  mat4 im = mat4(1.0);
#ifdef USE_INSTANCING
  im = instanceMatrix;
#endif
  vLeafW = (modelMatrix * im * vec4(transformed, 1.0)).xyz;
#ifdef LOW
  vSun = ridgeSun(vLeafW) * cloudSun(vLeafW);
#endif
}`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
uniform sampler2D tNoise;
varying float vLeaf;
varying vec3 vLeafW;
varying vec3 vObjP;
#ifdef LOW
varying float vSun; // (the leaves are small: their corners will do)
#else
#define vSun (ridgeSun(vLeafW) * cloudSun(vLeafW))
#endif`)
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
#ifndef LOW
{
  // patches of light and dark foliage across the crown
  float cl = texture2D(tNoise, vObjP.xy * 0.19 + vObjP.z * 0.11).r * 0.6 + texture2D(tNoise, vObjP.zy * 0.47 + 0.3).r * 0.4;
  diffuseColor.rgb *= mix(1.0, 0.72 + 0.55 * cl, vLeaf);
}
#endif`)
      .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
{
  vec3 vd = normalize(vLeafW - cameraPosition);
  float tr = max(dot(vd, uLightDir), 0.0);
  tr *= tr * tr;
  reflectedLight.directDiffuse += diffuseColor.rgb * directionalLights[0].color * vec3(0.3, 0.29, 0.2) * tr * 1.1 * vLeaf * vSun;
}`);
  };
  m.customProgramCacheKey = () => 'foliage-' + key;
  matCache.set(key, m);
  return m;
}

