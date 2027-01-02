import * as THREE from 'three';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import { PASS_GLSL, uPass, uPass2 } from './passair';
import { Simplex2, clamp, mulberry32, smoothstep } from './noise';
import type { Steps } from './breath';
import type { Scatter } from './scatter';
import type { Terrain } from './terrain';
import data from './assets/rocks.dat?url';
import large from './assets/rocks.webp';
import small from './assets/rocks-small.webp';

// The rock that breaks out of the mountains' sides, and the blocks that lie about: real ones, scanned (Poly Haven, CC0).
// A scan has a hundred thousand triangles. Here each is left with a few hundred, and what they have lost is in a picture: how
// the surface really leans at every spot of it, and how light it is. The crags are sheets, seen from the front, with their edges
// bent back into the hill; the boulders are seen from above, down to where they lie in the ground (so neither has a seam).

const CRAGS = 3; // the first three are crags, the others boulders
/** in the file, for each shape its three steps of detail: its size over 32767, where its points begin and how many they are, where its
 *  triangles begin and how many corners they have, and half its width */
const SHAPES: [size: number, points: number, n: number, corners: number, m: number, half: number][] = [
  [6.00241, 0, 768, 6144, 4362, 5.516], [6.00241, 14868, 245, 16828, 1353, 5.516], [5.72249, 19536, 68, 20080, 357, 5.516],
  [10.09268, 20796, 786, 27084, 4446, 10.2945], [10.09268, 35976, 258, 38040, 1419, 10.2945], [10.02726, 40880, 76, 41488, 390, 10.2945],
  [2.54046, 42268, 606, 47116, 3420, 2.5913], [2.54046, 53956, 187, 55452, 1044, 2.5913], [2.48818, 57540, 57, 57996, 303, 2.5913],
  [1.04861, 58604, 182, 60060, 1080, 1], [1.03907, 62220, 57, 62676, 330, 1], [1.03907, 63336, 20, 63496, 108, 1],
  [1.04671, 63712, 182, 65168, 1080, 1], [1.04671, 67328, 57, 67784, 330, 1], [1.04671, 68444, 20, 68604, 108, 1],
  [1.04558, 68820, 182, 70276, 1080, 1], [1.04558, 72436, 57, 72892, 330, 1], [1.04506, 73552, 20, 73712, 108, 1],
];

export interface Rocks { crags: THREE.BufferGeometry[]; boulders: THREE.BufferGeometry[]; material: THREE.Material }

/** the scans on their way: null if they don't arrive (then the boulders are made by chance, and the slopes stay bare) */
export async function fetchRocks(low: boolean) {
  try {
    const [d, t] = await Promise.all([fetch(data).then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error(r.statusText)))), new THREE.TextureLoader().loadAsync(low ? small : large)]);
    t.generateMipmaps = false; t.minFilter = THREE.LinearFilter;
    return { d, t };
  } catch { return null; }
}

export function makeRocks(renderer: THREE.WebGLRenderer, got: Awaited<ReturnType<typeof fetchRocks>>): Rocks | null {
  if (!got || got.d.byteLength < 70000) return null;
  const all = Array.from({ length: SHAPES.length / 3 }, (_, n) => {
    const levels = [0, 1, 2].map((l) => shape(got.d, n, SHAPES[n * 3 + l]));
    const [near] = levels;
    // (how far off the next is taken: so many times as far as it is big)
    near.userData.levels = n < CRAGS ? [{ geo: levels[1], from: 15 }, { geo: levels[2], from: 46 }] : [{ geo: levels[1], from: 15 }, { geo: levels[2], from: 42 }];
    near.userData[n < CRAGS ? 'crag' : 'rock'] = true;
    near.userData.scan = true;
    near.userData.foot = foot(near, n < CRAGS);
    return near;
  });
  return { crags: all.slice(0, CRAGS), boulders: all.slice(CRAGS), material: material(unpack(renderer, got.t)) };
}

function shape(d: ArrayBuffer, n: number, [size, points, count, corners, m, half]: (typeof SHAPES)[number]) {
  const q = new Int16Array(d, points, count * 4), pos = new Float32Array(count * 3), uv = new Float32Array(count * 2), edge = new Float32Array(count), crag = n < CRAGS, geo = new THREE.BufferGeometry();
  const s = size / 32767 / half;
  for (let i = 0; i < count; i++) {
    const x = (pos[i * 3] = q[i * 4] * s), y = (pos[i * 3 + 1] = q[i * 4 + 1] * s), z = (pos[i * 3 + 2] = q[i * 4 + 2] * s);
    let u = x, v = y;
    if (!crag) { const h = Math.max(0, y + 0.45), l = Math.abs(x) + h + Math.abs(z); u = (x + z) / l; v = (x - z) / l; }
    // (its square in the picture, and not quite to the edge of that)
    uv[i * 2] = ((n % 3) + 0.5 + clamp(u, -0.98, 0.98) * 0.5) / 3; uv[i * 2 + 1] = (Math.floor(n / 3) + 0.5 + clamp(v, -0.98, 0.98) * 0.5) / 2;
    edge[i] = q[i * 4 + 3];
  }
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  geo.setAttribute('aEdge', new THREE.BufferAttribute(Float32Array.from({ length: count * 2 }, (_, i) => (i & 1 ? (crag ? 1 : 0) : edge[i >> 1])), 2));
  geo.setIndex(new THREE.BufferAttribute(new Uint16Array(d, corners, m).slice(), 1));
  geo.computeVertexNormals();
  geo.computeBoundingSphere(); geo.computeBoundingBox();
  return geo;
}

/** those of its points that no one may see: the edge of a crag's sheet, and the rim of a boulder's open underside */
function foot(geo: THREE.BufferGeometry, crag: boolean) {
  const { position: p, aEdge } = geo.attributes, low = geo.boundingBox!.min.y + 0.06, out: number[] = [];
  for (let i = 0; i < p.count; i++) if (crag ? aEdge.getX(i) > 0.5 : p.getY(i) < low) out.push(p.getX(i), p.getY(i), p.getZ(i));
  return out;
}

/** The picture's three parts lie side by side: how it leans two ways, and how light it is. Here they come together in one. */
function unpack(renderer: THREE.WebGLRenderer, scan: THREE.Texture) {
  const { width, height } = scan.image as HTMLImageElement, w = width / 3;
  const rt = new THREE.WebGLRenderTarget(w, height, { type: THREE.UnsignedByteType, depthBuffer: false, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, anisotropy: 4 });
  const m = new THREE.ShaderMaterial({
    glslVersion: THREE.GLSL3, depthTest: false, depthWrite: false, uniforms: { tScan: { value: scan }, uW: { value: w } },
    vertexShader: 'void main() { gl_Position = vec4(position.xy, 0.0, 1.0); }',
    fragmentShader: `precision highp float; uniform sampler2D tScan; uniform float uW; out vec4 c;
      void main() { ivec2 i = ivec2(gl_FragCoord.xy), w = ivec2(int(uW), 0); c = vec4(texelFetch(tScan, i, 0).r, texelFetch(tScan, i + w, 0).r, texelFetch(tScan, i + 2 * w, 0).r, 1.0); }`,
  });
  const quad = new FullScreenQuad(m), prev = renderer.getRenderTarget();
  renderer.setRenderTarget(rt); quad.render(renderer); renderer.setRenderTarget(prev);
  m.dispose(); quad.dispose(); scan.dispose();
  return rt.texture;
}

/** Each is of its own colour (that of the rock it broke out of); dust and grit lie where it is level, and snow where snow lies. */
function material(picture: THREE.Texture) {
  const m = new THREE.MeshLambertMaterial();
  m.onBeforeCompile = (sh) => {
    sh.uniforms.tRocks = { value: picture };
    sh.uniforms.uPass = uPass; sh.uniforms.uPass2 = uPass2;
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec2 aEdge;\nvarying vec2 vPic;\nvarying vec2 vEdge;\nvarying mat3 vTurn;\nvarying vec3 vAt;\nvarying float vCold;' + PASS_GLSL)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
vPic = uv; vEdge = aEdge; vTurn = mat3(1.0); vCold = 0.0; vAt = position;
#ifdef USE_INSTANCING
mat3 own = mat3(instanceMatrix);
vTurn = mat3(own[0] / dot(own[0], own[0]), own[1] / dot(own[1], own[1]), own[2] / dot(own[2], own[2]));
vAt = (instanceMatrix * vec4(position, 1.0)).xyz;
vCold = atPass(instanceMatrix[3].xz) * smoothstep(120.0, 165.0, instanceMatrix[3].y);
#endif`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>\nuniform sampler2D tRocks;\nvarying vec2 vPic;\nvarying vec2 vEdge;\nvarying mat3 vTurn;\nvarying vec3 vAt;\nvarying float vCold;\nvec3 rN;
// the flat top of the first boulder once more, anywhere: as the grain of them all close by, and on the sides of a crag that no camera saw
vec3 grain(vec3 p, vec3 n, float size) {
  vec3 a = abs(n);
  vec2 w = (a.y > a.x && a.y > a.z ? p.xz : a.x > a.z ? p.zy : p.xy) / size;
  return texture2D(tRocks, (abs(fract(w) * 2.0 - 1.0) * 0.38 + vec2(0.31, 1.31)) / vec2(3.0, 2.0)).rgb - 0.5;
}`)
      .replace('#include <color_fragment>', `#include <color_fragment>
{
  vec3 t = texture2D(tRocks, vPic).rgb;
  vec2 q = t.rg * 2.0 - 1.0;
  float up = sqrt(max(0.0, 1.0 - min(1.0, dot(q, q))) + 0.04);
  rN = normalize(vTurn * (vEdge.y > 0.5 ? vec3(q, up) : vec3(q.x, up, q.y)));
  vec3 own = diffuseColor.rgb;
  float shade = t.b - 0.5, off = length(vAt - cameraPosition);
  if (vEdge.x > 0.03) {
    vec3 side = normalize((vec4(vNormal, 0.0) * viewMatrix).xyz), g = grain(vAt, side, 7.0);
    rN = normalize(side + vec3(g.r, 0.5 + g.g, -g.r) * vec3(1.2, 1.0, 1.2)); shade = g.b * 0.7 + 0.08;
  }
  if (off < 40.0) {
    vec3 g = grain(vAt, rN, 1.5) * (1.0 - smoothstep(15.0, 40.0, off));
    rN = normalize(rN + vec3(g.r, g.g, -g.r) * 0.9); shade += g.b * 0.75;
  }
  // (what is white as snow is a lump of snow)
  float stone = 1.0 - smoothstep(0.5, 0.7, own.g);
  diffuseColor.rgb = own * exp2(shade * mix(0.5, 2.0, stone));
  float dust = smoothstep(0.8, 0.97, rN.y - shade * 0.5) * stone;
  diffuseColor.rgb = mix(diffuseColor.rgb, own * vec3(1.3, 1.26, 1.2), dust * 0.7);
  float line = 212.0 + 34.0 * rN.z, snow = smoothstep(line - 4.0, line + 14.0, vAt.y) * smoothstep(0.62, 0.8, rN.y - shade * 0.4);
  snow = max(snow, smoothstep(0.45, 0.62, rN.y * 0.6 - shade * 0.5 + vCold * 0.35 - 0.12) * smoothstep(0.35, 0.7, vCold));
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.82, 0.85, 0.9), snow);
}`)
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\nnormal = normalize((viewMatrix * vec4(rN, 0.0)).xyz);');
  };
  m.customProgramCacheKey = () => 'scanned-rock';
  return m;
}

/** How far what nobody may see of a scan stands out of the ground where it would lie (m; 0: not at all) */
export function showing(T: Terrain, geo: THREE.BufferGeometry, { elements: m }: THREE.Matrix4) {
  const f = geo.userData.foot as number[] | undefined;
  let most = 0;
  for (let i = 0; f && i < f.length; i += 3) {
    const a = f[i], b = f[i + 1], d = f[i + 2], x = m[0] * a + m[4] * b + m[8] * d + m[12], y = m[1] * a + m[5] * b + m[9] * d + m[13] + 0.15, z = m[2] * a + m[6] * b + m[10] * d + m[14];
    if (y > rough(T, x, z) - 1.5) most = Math.max(most, y - T.groundAt(x, z));
  }
  return most;
}
/** the lie of the land: enough to say where a rock may be, and a tenth of the work of asking for its finest shape */
function rough({ heights, nx, nz, x0, z0, width }: Terrain, x: number, z: number) {
  const cell = width / (nx - 1), u = (x - x0) / cell, v = (z - z0) / cell, i = clamp(Math.floor(u), 0, nx - 2), j = clamp(Math.floor(v), 0, nz - 2), a = clamp(u - i, 0, 1), b = clamp(v - j, 0, 1), o = j * nx + i;
  return (heights[o] * (1 - a) + heights[o + 1] * a) * (1 - b) + (heights[o + nx] * (1 - a) + heights[o + nx + 1] * a) * b;
}

/** The tops of the lower hills that were worn round to drive over and to stop on (knolls.ts): x, z, x, z ... */
function roundTops({ heights: H, before: { heights: B }, nx, nz, x0, z0, width }: Terrain) {
  const cell = width / (nx - 1), R = Math.round(24 / cell), tops: number[] = [];
  for (let j = R; j < nz - R; j++) next: for (let i = R; i < nx - R; i++) {
    const k = j * nx + i;
    if (B[k] - H[k] < 0.3) continue;
    for (let b = -R; b <= R; b++) for (let a = -R; a <= R; a++) if (H[k + b * nx + a] > H[k]) continue next;
    tops.push(x0 + i * cell, z0 + j * cell);
  }
  return tops;
}

export interface Ground {
  T: Terrain; scatter: Scatter;
  /** nothing may lie within r of here: a road, water, a house, a field */
  kept(x: number, z: number, r: number): boolean;
  /** it stands in the way of wheels and feet */
  solid(x: number, z: number, r: number): void;
}

/** (The same ones on a phone as on a laptop: people who drive together meet the same rocks. So each square of the ground has dice of its
 *  own: a phone has fewer trees, and one that is in the way of a rock must not shift all that come after it.)
 *  Crags on the steep ribs, in groups and all lying the way the beds of that mountain lie, and the blocks that have come off
 *  them on the slopes below. */
export function* strewRocks({ T, scatter, kept: taken, solid }: Ground, { crags, boulders }: Rocks, low: boolean): Steps {
  const dice = (i: number, j: number, k: number) => mulberry32(Math.imul(i, 0x9e3779b1) ^ Math.imul(j, 0x85ebca6b) ^ k), n = new Simplex2(611), c = new THREE.Color(), bare = new THREE.Color();
  const X = new THREE.Vector3(), Y = new THREE.Vector3(), N = new THREE.Vector3(), M = new THREE.Matrix4(), turn = new THREE.Matrix4(), e = new THREE.Euler();
  const h = (x: number, z: number) => T.heightAt(x, z);
  const lean = (x: number, z: number, r: number, out: THREE.Vector3) => out.set((h(x - r, z) - h(x + r, z)) / (2 * r), 1, (h(x, z - r) - h(x, z + r)) / (2 * r)).normalize();
  const lie = (x: number, z: number) => rough(T, x, z);
  // (and none on a top that you can drive up to and park on)
  const tops = roundTops(T), kept = (x: number, z: number, r: number) => {
    for (let k = 0; k < tops.length; k += 2) if (Math.abs(tops[k] - x) < 14 + r && Math.hypot(tops[k] - x, tops[k + 1] - z) < 14 + r) return true;
    return taken(x, z, r);
  };
  const crops: { x: number; y: number; z: number; r: number }[] = [], A = 9.5, B = 9.5;
  for (let j = 1; j < T.depth / A - 1; j++) {
    yield;
    for (let i = 1; i < T.width / A - 1; i++) {
      const rnd = dice(i, j, 8848), x = T.x0 + (i + rnd()) * A, z = T.z0 + (j + rnd()) * A, by = rnd(), big = rnd(), s = T.slopeAt(x, z);
      if (s < 0.36) continue;
      const crag = T.cragginess(x, z), most = smoothstep(0.36, 0.8, s) * (0.22 + 0.78 * crag) * 1.25;
      if (by > most) continue;
      const group = smoothstep(-0.35, 0.55, n.noise(x / 120, z / 120) + 0.5 * n.noise(x / 37, z / 37));
      let round = 0; for (let k = 0; k < 6; k++) round += lie(x + Math.cos(k * 1.047) * 13, z + Math.sin(k * 1.047) * 13) / 6;
      if (by > most * group * (0.2 + 0.8 * smoothstep(-0.8, 1.6, lie(x, z) - round))) continue;
      const r = (1.8 + 7 * big ** 2.2) * (0.7 + 0.5 * crag);
      if (!T.inBounds(x, z, 20) || kept(x, z, r + 5)) continue;
      const k = (rnd() * crags.length) | 0, wide = 0.85 + rnd() * 0.4, high = 0.85 + rnd() * 0.35;
      // it stands steeper than the slope it comes out of: its foot in the ground, its head out of it
      lean(x, z, r * 0.8, N);
      const flat = Math.hypot(N.x, N.z) || 1, out = 0.2 + rnd() * 0.4, bend = rnd(), tip = rnd(), deep = rnd(), tone = 0.98 + rnd() * 0.18;
      Y.set(N.x / flat, 0, N.z / flat);
      T.rockAt(x, h(x, z), z, c).multiplyScalar(tone);
      N.multiplyScalar(1 - out).addScaledVector(Y, out).normalize();
      const fx = Y.x, fz = Y.z;
      X.set(0, 1, 0).cross(N).normalize(); Y.copy(N).cross(X);
      M.makeBasis(X, Y, N).multiply(turn.makeRotationFromEuler(e.set(0, (bend - 0.5) * 0.3, n.noise(x / 700 + 9, z / 700) * 0.55 + (tip - 0.5) * 0.16)));
      M.scale(X.set(r * wide, r * high, r * (0.85 + deep * 0.35))).setPosition(x, h(x, z) + r * 0.12, z);
      // (A sheet has no back. It goes as deep as it takes for the whole of its edge to be in the ground; and where there would be little left
      // of it, as on a crest, a few blocks stand instead)
      const sink = showing(T, crags[k], M);
      if (sink > r * 0.45) {
        for (let b = 0, along = 0, last = 0; b < 1 + Math.min(3, r / 2.2); b++) {
          const q = Math.min(2.6, r * (0.34 + 0.2 * deep)) * (b ? 0.45 + 0.5 * rnd() : 1);
          along = b ? (b & 1 ? 1 : -1) * (Math.abs(last) + q * 1.15) : 0; if (b & 1 || !b) last = along;
          const u = x + fz * along + fx * q * (rnd() - 0.5), v = z - fx * along + fz * q * (rnd() - 0.5);
          M.makeRotationFromEuler(e.set((bend - 0.5) * 0.4, (tip + b * 0.37) * 6.283, (out - 0.4) * 0.9)).scale(X.set(q * wide * 1.2, q * high, q)).setPosition(u, h(u, v) - q * (0.12 + 0.3 * s), v);
          const block = boulders[(k + b) % boulders.length];
          const down = showing(T, block, M);
          M.elements[13] -= down;
          if (down < q * 0.6 && !kept(u, v, q + 2) && scatter.add(block, M, c, q * (low ? 210 : 300))) { crops.push({ x: u, y: lie(u, v), z: v, r: q }); solid(u, v, q * 0.85); }
        }
        continue;
      }
      M.elements[13] -= sink;
      if (!scatter.add(crags[k], M, c, r * (low ? 110 : 160))) continue;
      crops.push({ x, y: lie(x, z), z, r });
      // (two rounds side by side: a crag is wider than it is deep)
      const ax = M.elements[0] / (r * wide), az = M.elements[2] / (r * wide), l = Math.hypot(ax, az) || 1;
      for (const sd of [-1, 1]) solid(x + (ax / l) * sd * r * wide * 0.42, z + (az / l) * sd * r * wide * 0.42, r * 0.42);
    }
  }
  // what has come off them
  const near = new Map<number, typeof crops>(), key = (x: number, z: number) => Math.floor((x - T.x0) / 40) * 4096 + Math.floor((z - T.z0) / 40);
  for (const q of crops) { const k = key(q.x, q.z), l = near.get(k); if (l) l.push(q); else near.set(k, [q]); }
  for (let j = 1; j < T.depth / B - 1; j++) {
    yield;
    for (let i = 1; i < T.width / B - 1; i++) {
      const rnd = dice(i, j, 611), x = T.x0 + (i + rnd()) * B, z = T.z0 + (j + rnd()) * B, by = rnd(), big = rnd(), s = T.slopeAt(x, z);
      if (s < 0.2 || s > 1.25) continue;
      // (thickest right under a crag)
      const most = smoothstep(0.2, 0.42, s);
      if (by > most * 1.17) continue;
      const y = lie(x, z);
      let under = 0;
      for (let a = -1; a < 2; a++) for (let b = -1; b < 2; b++) for (const q of near.get(key(x + a * 40, z + b * 40)) ?? []) { const d = Math.hypot(q.x - x, q.z - z); if (d < q.r * 0.8) under = -9; else if (q.y > y - 1) under = Math.max(under, 1 - d / (9 + q.r * 4)); }
      if (by > most * (0.07 + 0.2 * smoothstep(0, 0.6, n.noise(x / 60 + 31, z / 60)) + 0.9 * under)) continue;
      const r = (0.16 + 0.95 * big ** 3.2) * (1 + 0.5 * Math.max(0, under));
      if (!T.inBounds(x, z, 12) || kept(x, z, r + 2)) continue;
      lean(x, z, Math.max(1, r), N);
      // (it lies on the slope, leaning with it, its lower side no further out than its upper one)
      X.set(Math.cos(big * 51), 0, Math.sin(big * 51)); X.addScaledVector(N, -X.dot(N)).normalize();
      M.makeBasis(X, N, Y.copy(X).cross(N)).scale(X.set(r * (0.85 + rnd() * 0.4), r * (0.8 + rnd() * 0.5), r)).setPosition(x, h(x, z) - r * 0.04, z);
      const block = boulders[(rnd() * boulders.length) | 0];
      if (r > 0.5) M.elements[13] -= Math.min(r * 0.5, showing(T, block, M));
      const col: number[] = []; T.skin(x, z, col, []);
      T.rockAt(x, h(x, z), z, c).lerp(bare.setRGB(col[0], col[1], col[2], THREE.LinearSRGBColorSpace), 0.3 + 0.6 * rnd());
      if (scatter.add(block, M, c, r * (low ? 210 : 300)) && r > 0.55) solid(x, z, r * 0.8);
    }
  }
}
