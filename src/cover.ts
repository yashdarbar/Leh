// Ground cover drawn around the camera: crops in the village fields, grass on the river banks and
// lake meadows, dry tufts on the desert, and pebbles on the bare ground and road shoulders.
// Nothing is stored per blade. A grid of tiles follows the camera; each tile is the same small
// mesh, and the vertex shader decides from world position (via the terrain's baked textures)
// whether a blade grows there, how tall, what colour, and where the ground is.
import * as THREE from 'three';
import type { Terrain } from './terrain';
import { NEAR_H_GLSL } from './closeup';
import { ROAD_HALF } from './layout';
import { noiseTexture } from './noisetex';
import { FIELD_GLSL } from './fields';
import { mulberry32 } from './noise';
import { GUST_GLSL, uGust } from './wind';

/** a ring's tiles (their places round the camera), and the instances that draw those in view */
interface Ring { tile: number; all: Float32Array; geo: THREE.InstancedBufferGeometry }

const CELL = 8;
/** where the tent stands nothing grows through it (camp.ts): the middle, and how far round (less than nothing: no tent) */
export const uBare = { value: new THREE.Vector3(0, 0, -1) };
/** the same for the fire beside it (campfire.ts) */
export const uHearth = { value: new THREE.Vector3(0, 0, -1) };

interface RingOpts { tile: number; fadeIn: [number, number]; fadeOut: [number, number]; roots: number; blades: number; levels: number; wide: number }

/** Shared by every ring: terrain lookups and the camera-following tile origin. */
const COMMON = /* glsl */ `
uniform sampler2D tGround;
uniform sampler2D tNoise;
uniform vec4 uGrid;      // x0, z0, nx, nz
uniform vec3 uCam;
uniform vec2 uFwd;       // camera forward on the ground
uniform float uTime;
uniform float uTile;
uniform vec2 uIn;        // fade in over this distance range (far rings)
uniform vec2 uOut;       // fade out over this range
uniform vec3 uBare;      // the ground under the tent
uniform vec3 uHearth;    // and round the fire
attribute vec2 aTile;
attribute vec4 aRoot;
varying float vT;
varying vec3 vGW;
vec3 gPos;
vec3 gNrm;
${FIELD_GLSL}
float hh1(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
${NEAR_H_GLSL}
float bare(vec2 xz) { return (uBare.z < 0.0 ? 1.0 : smoothstep(uBare.z, uBare.z + 0.5, distance(xz, uBare.xy))) * (uHearth.z < 0.0 ? 1.0 : smoothstep(uHearth.z, uHearth.z + 0.3, distance(xz, uHearth.xy))); }
vec2 gridUV(vec2 xz) { return ((xz - uGrid.xy) / ${CELL.toFixed(1)} + 0.5) / uGrid.zw; }
// where this element sits: the tile's world origin plus its spot in the tile, jittered per tile
vec2 rootXZ(out float behind) {
  vec2 tileO = (floor(uCam.xz / uTile) + aTile) * uTile;
  vec2 c = tileO + 0.5 * uTile - uCam.xz;
  behind = dot(c, uFwd) < -uTile * 1.5 && dot(c, c) > uTile * uTile * 4.0 ? 1.0 : 0.0;
  vec2 j = vec2(hh1(tileO + aRoot.xy * 3.1), hh1(tileO.yx + aRoot.yx * 2.7)) - 0.5;
  vec2 xz = tileO + aRoot.xy + j * 0.6;
  // nothing grows past the map's edge
  vec2 cell = (xz - uGrid.xy) / 8.0;
  if (min(cell.x, cell.y) < 0.0 || cell.x > uGrid.z - 1.0 || cell.y > uGrid.w - 1.0) behind = 1.0;
  return xz;
}
`;

const GRASS_MAIN = /* glsl */ `
void coverMain() {
  float behind;
  vec2 xz = rootXZ(behind);
  float t = position.x, side = position.y, bi = position.z;
  float d = length(xz - uCam.xz);
  float fade = smoothstep(uIn.x, uIn.y, d) * (1.0 - smoothstep(uOut.x, uOut.y, d));
  float y0 = 0.0;
  vec3 col = vec3(0.0);
  vec3 tip = vec3(0.0);
  float hgt = 0.0, wid = 0.0, lean = 0.0;
  float about = 0.0, ear = 0.0; // how far its blades stand from the root (m), and how much they thicken at the top
  vec4 grd = vec4(0.5);
  if (behind < 0.5 && fade > 0.0) {
    vec2 uv = gridUV(xz);
    vec4 cov = texture2D(tCover, uv);
    grd = texture2D(tGround, uv);
    float r1 = hh1(xz * 1.37), r2 = hh1(xz * 2.91 + 5.0), r3 = hh1(xz * 0.71 + 11.0);
    Field F = fieldAt(xz);
    float patchN = texture2D(tNoise, xz / 37.0).a;
    // grass grows in patches with edges, never as a thin scatter of single blades
    float meadD = smoothstep(0.32, 0.5, cov.g * (0.45 + 0.9 * patchN)) * 0.95;
    float tuftD = cov.b * 0.07 * smoothstep(0.35, 0.65, texture2D(tNoise, xz / 23.0 + 0.4).r);
    float crop = F.on * smoothstep(0.6, 0.95, F.edge + (r1 - 0.5) * 0.2);
    if (crop > 0.5 && F.high > 0.0) {
      // it stands thin here and thick there, each blade in its own place about the root
      float thin = smoothstep(0.62, 0.8, texture2D(tNoise, xz / 31.0).a * 0.7 + texture2D(tNoise, xz / 5.3).r * 0.3);
      hgt = 0.68 * F.high * (0.78 + 0.44 * r2) * (1.0 - 0.45 * thin);
      about = 0.3;
      col = F.col * mix(0.82, 1.18, r3);
      if (F.kind < 0.5) {
        // barley: upright and close, the ears heavy and pale once it ripens
        wid = 0.034; lean = 0.1 + 0.22 * F.ripe; ear = 0.35 + 0.5 * F.ripe;
        tip = mix(col, vec3(0.56, 0.44, 0.23), 0.25 + 0.45 * F.ripe);
      } else if (F.kind < 1.5) {
        // cut: stiff stalks a hand high
        wid = 0.02; lean = 0.18; tip = col * 1.15;
      } else if (F.kind < 2.5) {
        // peas and alfalfa: low, tangled and leafy, a few of them in flower
        wid = 0.075; lean = 0.75; ear = 0.6; tip = mix(col * 1.2, vec3(0.30, 0.20, 0.42), step(0.86, r2) * step(0.55, F.high));
      } else {
        // mustard: thin stalks under a haze of yellow flowers
        wid = 0.03; lean = 0.24; ear = 0.9; col *= vec3(0.6, 0.8, 0.7); tip = vec3(0.60, 0.47, 0.06);
      }
    } else if (F.on > 0.5 && crop <= 0.5) {
      // the banks between the plots: rank grass, half of it dry
      if (r1 < 1.5 * patchN - 0.2) {
        hgt = 0.1 + 0.24 * r2; wid = 0.024; lean = 0.5; about = 0.24;
        col = mix(vec3(0.145, 0.165, 0.078), vec3(0.38, 0.32, 0.18), smoothstep(0.2, 0.7, r3 * 0.6 + (1.0 - patchN) * 0.4)); tip = col * 1.25;
      }
    } else if (meadD > 0.02 && r1 < meadD) {
      // river and lake meadow: short, soft, greener in the damp patches
      hgt = (0.18 + 0.26 * r2) * (0.7 + 0.6 * patchN);
      wid = 0.034; lean = 0.32; about = 0.26;
      col = mix(vec3(0.125, 0.165, 0.066), vec3(0.34, 0.30, 0.15), smoothstep(0.4, 0.75, hh1(floor(xz / 3.0)) * 0.35 + r3 * 0.35 + (1.0 - patchN) * 0.3)); tip = col * 1.3;
    } else if (tuftD > 0.0 && r1 < tuftD) {
      // a tussock of dry desert grass: a fountain of thin straw blades
      hgt = 0.38 + 0.4 * r2;
      wid = 0.024; lean = 0.55;
      col = mix(vec3(0.42, 0.33, 0.17), vec3(0.62, 0.52, 0.30), r3); tip = col * 1.2;
    }
    vec4 gr = groundHere(xz);
    y0 = gr.x;
    // nothing on the road, and it stands shorter at the road's edge
    hgt *= fade * bare(xz) * smoothstep(${(ROAD_HALF + 0.7).toFixed(1)}, ${(ROAD_HALF + 2).toFixed(1)}, gr.y + r2 * 0.6);
  }
  float ang = hh1(xz * 3.7 + bi) * 6.2832 + bi * 2.39996;
  vec2 dir = vec2(cos(ang), sin(ang));
  // wind: gusts roll across the valley (wind.ts), each blade swings on its own phase
  float wv = (0.18 + 0.85 * min(gustAt(xz), 1.6)) * (0.65 + 0.35 * sin(uTime * 2.3 + dot(xz, vec2(0.41, 0.29)) + bi));
  vec2 bend = dir * lean * (0.6 + 0.4 * hh1(xz + bi)) + vec2(0.8, 0.6) * wv * 0.42;
  vec3 p;
  float hb = hh1(xz * 5.3 + bi * 1.7);
  hgt *= 0.8 + 0.4 * hb;
  // what bears an ear or a flower is a thin stalk, thick near the top; every third is a leaf, lower down (and far off
  // it is all one)
  if (uWide > 1.5 || mod(bi, 3.0) > 1.5) { hgt *= mix(1.0, uWide > 1.5 ? 0.92 : 0.72, min(1.0, ear * 3.0)); ear = 0.0; }
  else if (ear > 0.0) t = pow(t, 0.62);
  p.xz = xz + dir * about * sqrt(hb) + bend * hgt * t * t;
  p.y = y0 + hgt * t * (1.0 - 0.35 * dot(bend, bend) * t) - 0.03;
  // the blade's flat side turns partly towards the camera so it never goes edge-on and vanishes
  vec2 tc = normalize(uCam.xz - xz + 1e-3);
  vec2 sv = normalize(mix(vec2(-dir.y, dir.x), vec2(-tc.y, tc.x), 0.55) + 1e-4);
  p.xz += sv * side * wid * uWide * (ear > 0.0 ? (0.28 + 1.1 * ear * smoothstep(0.55, 0.8, t)) * (1.0 - smoothstep(0.8, 1.0, t)) + 0.05 : 1.0 - 0.7 * t);
  gPos = p;
  gNrm = normalize(vec3(bend.x * 0.6 * t, 1.0, bend.y * 0.6 * t));
  // colour: earth at the root, darker down in the stand, sun-bleached tips
  vec3 c = mix(grd.rgb * 0.75, col, smoothstep(0.0, 0.45, t));
  c *= mix(0.45, 1.0, smoothstep(0.0, 0.85, t));
  c = mix(c, tip, smoothstep(0.3, 0.9, t) * (0.35 + 0.65 * ear));
  vColor = vec4(c, 1.0);
  vT = t;
  vGW = p;
}
`;

const PEBBLE_MAIN = /* glsl */ `
void coverMain() {
  float behind;
  vec2 xz = rootXZ(behind);
  float d = length(xz - uCam.xz);
  float fade = 1.0 - smoothstep(uOut.x, uOut.y, d);
  vec4 grd = vec4(0.5);
  float size = 0.0;
  float y0 = 0.0;
  vec2 lean = vec2(0.0);
  float r1 = hh1(xz * 1.91), r2 = hh1(xz * 3.17 + 2.0), r3 = hh1(xz * 0.57 + 9.0);
  if (behind < 0.5 && fade > 0.0) {
    vec2 uv = gridUV(xz);
    vec4 cov = texture2D(tCover, uv);
    grd = texture2D(tGround, uv);
    float dens = cov.a * (0.55 + 0.45 * texture2D(tNoise, xz / 19.0).r);
    if (r1 < dens) size = (0.04 + 0.16 * pow(r2, 3.0)) * (r3 > 0.97 ? 2.2 : 1.0) * fade;
    vec4 gr = groundHere(xz);
    y0 = gr.x; lean = gr.zw;
    size *= bare(xz) * step(${(ROAD_HALF + 0.4).toFixed(1)}, gr.y);
  }
  float a = r3 * 6.2832, ca = cos(a), sa = sin(a);
  vec3 sc = size * vec3(1.0 + 0.6 * r2, 0.45 + 0.35 * r1, 0.8 + 0.5 * r3);
  vec3 q = position * sc;
  q = vec3(ca * q.x - sa * q.z, q.y, sa * q.x + ca * q.z);
  // (it lies on the slope, not level in the air over it)
  q.y += dot(q.xz, lean);
  gPos = vec3(xz.x, y0 - size * 0.12, xz.y) + q;
  vec3 n = normal / max(sc, vec3(1e-4));
  gNrm = normalize(vec3(ca * n.x - sa * n.z, n.y, sa * n.x + ca * n.z) - vec3(lean.x, 0.0, lean.y) * n.y);
  // stones are of the ground they lie on, a little greyer, and each its own shade
  float lum = dot(grd.rgb, vec3(0.3, 0.59, 0.11));
  vec3 c = mix(grd.rgb, vec3(lum), 0.12) * mix(0.74, 1.16, hh1(xz * 7.3));
  c *= mix(vec3(1.0), vec3(1.06, 0.97, 0.92), step(0.8, r2));
  vColor = vec4(c, 1.0);
  vT = 0.0;
  vGW = gPos;
}
`;

function tiles(tile: number, range: number) {
  const out: number[] = [];
  const n = Math.ceil(range / tile) + 1;
  for (let j = -n; j <= n; j++) for (let i = -n; i <= n; i++) {
    const cx = (i + 0.5) * tile, cz = (j + 0.5) * tile;
    if (Math.hypot(cx, cz) < range + tile) out.push(i, j);
  }
  return out;
}

/** Blades for one tile: `roots` stratified spots, each a tuft of `blades` blades with `levels` rows of vertices. */
function grassTile(o: RingOpts, seed: number) {
  const rnd = mulberry32(seed);
  const pos: number[] = [], root: number[] = [], idx: number[] = [];
  const g = Math.ceil(Math.sqrt(o.roots));
  let v = 0;
  for (let r = 0; r < o.roots; r++) {
    const gx = r % g, gz = Math.floor(r / g);
    const x = ((gx + rnd()) / g) * o.tile, z = ((gz + rnd()) / g) * o.tile;
    const ra = rnd(), rb = rnd();
    for (let b = 0; b < o.blades; b++) {
      const base = v;
      for (let l = 0; l < o.levels; l++) {
        const t = l / o.levels;
        for (const side of [-1, 1]) { pos.push(t, side, b); root.push(x, z, ra, rb); v++; }
      }
      pos.push(1, 0, b); root.push(x, z, ra, rb); v++;
      for (let l = 0; l < o.levels - 1; l++) {
        const a = base + l * 2;
        idx.push(a, a + 1, a + 3, a, a + 3, a + 2);
      }
      const a = base + (o.levels - 1) * 2;
      idx.push(a, a + 1, a + 2);
    }
  }
  return { pos, root, idx };
}

function pebbleTile(tile: number, n: number, seed: number) {
  const rnd = mulberry32(seed);
  const proto = new THREE.IcosahedronGeometry(1, 0).toNonIndexed();
  const pp = proto.attributes.position;
  const pos: number[] = [], nor: number[] = [], root: number[] = [];
  const g = Math.ceil(Math.sqrt(n));
  for (let r = 0; r < n; r++) {
    const x = (((r % g) + rnd()) / g) * tile, z = ((Math.floor(r / g) + rnd()) / g) * tile;
    const ra = rnd(), rb = rnd();
    // knock it about a little so it reads as a stone, and shade it with its edges worn
    const jit = Array.from({ length: 12 }, () => 0.78 + rnd() * 0.44);
    const tri: THREE.Vector3[] = [];
    for (let i = 0; i < pp.count; i++) {
      const p = new THREE.Vector3().fromBufferAttribute(pp, i);
      // the same corner always gets the same push, so faces stay closed
      const k = Math.abs(Math.round(p.x * 7 + p.y * 13 + p.z * 29)) % 12;
      p.multiplyScalar(jit[k]);
      if (p.y < 0) p.y *= 0.4;
      tri.push(p);
      if (tri.length === 3) {
        const nn = new THREE.Vector3().subVectors(tri[1], tri[0]).cross(new THREE.Vector3().subVectors(tri[2], tri[0])).normalize();
        for (const q of tri) { const w = q.clone().normalize().multiplyScalar(0.8).add(nn).normalize(); pos.push(q.x, q.y, q.z); nor.push(w.x, w.y, w.z); root.push(x, z, ra, rb); }
        tri.length = 0;
      }
    }
  }
  return { pos, nor, root };
}

function material(T: Terrain, main: string, opts: { tile: number; fadeIn: [number, number]; fadeOut: [number, number]; wide: number }, grass: boolean) {
  const m = new THREE.MeshLambertMaterial({ vertexColors: true, side: grass ? THREE.DoubleSide : THREE.FrontSide });
  const u = {
    tNearH: { value: T.nearHeights },
    tCover: T.fields.cover,
    uCovBox: T.fields.box,
    tGround: { value: T.groundTex },
    tNoise: { value: noiseTexture() },
    uGrid: { value: new THREE.Vector4(T.x0, T.z0, T.nx, T.nz) },
    uCam: { value: new THREE.Vector3() },
    uFwd: { value: new THREE.Vector2(0, 1) },
    uTime: { value: 0 },
    uGust, uBare, uHearth,
    uTile: { value: opts.tile },
    uIn: { value: new THREE.Vector2(...opts.fadeIn) },
    uOut: { value: new THREE.Vector2(...opts.fadeOut) },
    uWide: { value: opts.wide },
  };
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, u);
    sh.vertexShader = sh.vertexShader
      .replace('#include <clipping_planes_pars_vertex>', `#include <clipping_planes_pars_vertex>\nuniform float uWide;\n${GUST_GLSL}\n${COMMON}\n${main}`)
      .replace('#include <color_vertex>', 'coverMain();')
      .replace('#include <beginnormal_vertex>', 'vec3 objectNormal = gNrm;')
      .replace('#include <begin_vertex>', 'vec3 transformed = gPos;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying float vT;\nvarying vec3 vGW;${grass ? '' : '\nuniform sampler2D tNoise;'}`)
      // (the grain of a stone)
      .replace('#include <color_fragment>', `#include <color_fragment>${grass ? '' : '\ndiffuseColor.rgb *= 0.62 + 0.76 * texture2D(tNoise, vGW.xz * 1.9 + vGW.y * vec2(1.3, 0.7)).r;'}`)
      .replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\nnormal = normalize(vNormal);')
      .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
{
  // light through the blades when looking towards the sun
  vec3 vd = normalize(vGW - cameraPosition);
  float tr = pow(max(dot(vd, uLightDir), 0.0), 4.0);
  reflectedLight.directDiffuse += diffuseColor.rgb * directionalLights[0].color * vec3(0.3, 0.3, 0.22) * tr * vT * 1.4 * ridgeSun(vGW) * cloudSun(vGW);
}`);
  };
  m.customProgramCacheKey = () => 'cover-' + (grass ? 'g' : 'p');
  return { m, u };
}

export class GroundCover {
  readonly group = new THREE.Group();
  private uniforms: ReturnType<typeof material>['u'][] = [];
  private fwd = new THREE.Vector3();
  private rings: Ring[] = [];

  constructor(T: Terrain, low: boolean) {
    const rings: RingOpts[] = low
      ? [
          { tile: 4, fadeIn: [-2, -1], fadeOut: [20, 26], roots: 40, blades: 3, levels: 2, wide: 1.2 },
          { tile: 8, fadeIn: [18, 25], fadeOut: [46, 56], roots: 18, blades: 3, levels: 1, wide: 2.3 },
        ]
      : [
          // (close by, finer and thicker: a crop is thousands of thin stalks)
          { tile: 4, fadeIn: [-2, -1], fadeOut: [10, 15], roots: 190, blades: 5, levels: 3, wide: 0.5 },
          { tile: 4, fadeIn: [9, 14], fadeOut: [28, 36], roots: 80, blades: 4, levels: 2, wide: 0.85 },
          { tile: 8, fadeIn: [26, 34], fadeOut: [75, 90], roots: 28, blades: 3, levels: 1, wide: 1.9 },
        ];
    rings.forEach((o, k) => {
      const t = grassTile(o, 50 + k);
      const geo = new THREE.InstancedBufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(t.pos, 3));
      // unused (the shader makes the normal) but without it three.js compiles the material flat-shaded
      geo.setAttribute('normal', new THREE.Float32BufferAttribute(new Float32Array(t.pos.length), 3));
      geo.setAttribute('aRoot', new THREE.Float32BufferAttribute(t.root, 4));
      geo.setIndex(t.idx);
      this.ring(geo, o.tile, o.fadeOut[1]);
      const { m, u } = material(T, GRASS_MAIN, o, true);
      this.uniforms.push(u);
      this.group.add(this.mesh(geo, m));
    });
    {
      const tile = 4, range = low ? 34 : 40;
      const t = pebbleTile(tile, low ? 10 : 12, 77);
      const geo = new THREE.InstancedBufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(t.pos, 3));
      geo.setAttribute('normal', new THREE.Float32BufferAttribute(t.nor, 3));
      geo.setAttribute('aRoot', new THREE.Float32BufferAttribute(t.root, 4));
      this.ring(geo, tile, range);
      const { m, u } = material(T, PEBBLE_MAIN, { tile, fadeIn: [-2, -1], fadeOut: [range - 8, range], wide: 1 }, false);
      this.uniforms.push(u);
      this.group.add(this.mesh(geo, m));
    }
  }

  private ring(geo: THREE.InstancedBufferGeometry, tile: number, range: number) {
    const all = new Float32Array(tiles(tile, range));
    const a = new THREE.InstancedBufferAttribute(all.slice(), 2);
    a.setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('aTile', a);
    geo.instanceCount = all.length / 2;
    this.rings.push({ tile, all, geo });
  }

  private mesh(geo: THREE.BufferGeometry, m: THREE.Material) {
    const mesh = new THREE.Mesh(geo, m);
    mesh.frustumCulled = false;
    mesh.receiveShadow = true;
    mesh.matrixAutoUpdate = false;
    return mesh;
  }

  update(t: number, camera: THREE.PerspectiveCamera) {
    camera.getWorldDirection(this.fwd);
    const fl = Math.hypot(this.fwd.x, this.fwd.z) || 1;
    // the tiles between the two sides of the view (when it looks steeply down, all of them)
    const fx = this.fwd.x / fl, fz = this.fwd.z / fl;
    const half = Math.atan(Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * camera.aspect / Math.max(0.2, fl)), cs = Math.cos(half), sn = Math.sin(half);
    const steep = Math.abs(this.fwd.y) > 0.7;
    for (const { tile, all, geo } of this.rings) {
      const a = geo.getAttribute('aTile') as THREE.InstancedBufferAttribute, out = a.array as Float32Array;
      const ox = Math.floor(camera.position.x / tile) * tile - camera.position.x, oz = Math.floor(camera.position.z / tile) * tile - camera.position.z;
      const r = tile * 0.95;
      let n = 0;
      for (let k = 0; k < all.length; k += 2) {
        const x = ox + (all[k] + 0.5) * tile, z = oz + (all[k + 1] + 0.5) * tile;
        const f = x * fx + z * fz, s = Math.abs(x * fz - z * fx);
        if (!steep && s * cs - f * sn > r) continue;
        out[n++] = all[k]; out[n++] = all[k + 1];
      }
      geo.instanceCount = n / 2;
      a.clearUpdateRanges();
      a.addUpdateRange(0, n);
      a.needsUpdate = true;
    }
    for (const u of this.uniforms) {
      u.uTime.value = t;
      u.uCam.value.copy(camera.position);
      u.uFwd.value.set(this.fwd.x / fl, this.fwd.z / fl);
    }
  }
}
