// New Year on the top above Spangmik (NEWYEAR.md): a sign of light bulbs, strings of lights from a mast, a fire, a tea tent,
// rows of butter lamps with dough ibex on the steps between them, a pile of stones with prayer flags on the highest spot,
// and wrapped gifts, five of which you can open on foot.
//
// The lights come on at sunset and go out after sunrise. None of them is a real lamp (one more of those would cost every
// surface in the game something): the bulbs and the flames are points of light, what they throw on the snow is worked out
// here once and laid over it, and the fire borrows the tea stall's glow (passair.ts) from Chang La while you are up here.
//
// All places are given from the middle of the yard: a metres to the east, b metres to the south. The north and the east side
// stay open, for the lake and the sunrise, and so does the middle, to turn round and to camp.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { ROAD_HALF, type Layout } from './layout';
import type { Terrain } from './terrain';
import { WHEELS, type Colliders } from './colliders';
import { mulberry32, smoothstep } from './noise';
import { COL, Merge, boardPicture, mat, shapeOf, type Flags } from './kit';
import { K } from './buildmat';
import { numAtTimes } from './daytime';
import { STALL_GLSL, uStall } from './passair';
import { tentCloth } from './camp';
import { flameMaterial } from './hallmat';
import { topOf } from './trailmarks';

type V3 = THREE.Vector3;
const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const { lerp } = THREE.MathUtils;

// --- letters made of strokes: each a line of points in a box 1 high ------------------------------------------------------
type P2 = [number, number];
const arc = (cx: number, cy: number, rx: number, ry: number, from: number, to: number, n: number): P2[] =>
  Array.from({ length: n + 1 }, (_, i) => { const a = THREE.MathUtils.degToRad(lerp(from, to, i / n)); return [cx + rx * Math.cos(a), cy + ry * Math.sin(a)]; });
const BOWL: P2[] = [[0, 0], [0, 1], [0.26, 1], ...arc(0.26, 0.75, 0.25, 0.25, 75, -75, 6), [0.26, 0.5], [0, 0.5]];
const GLYPHS: { [c: string]: { w: number; s: P2[][] } } = {
  2: { w: 0.62, s: [[...arc(0.31, 0.69, 0.3, 0.31, 172, -32, 11), [0.02, 0], [0.62, 0]]] },
  0: { w: 0.64, s: [arc(0.32, 0.5, 0.32, 0.5, 90, 450, 22)] },
  7: { w: 0.6, s: [[[0, 1], [0.6, 1], [0.2, 0]]] },
  A: { w: 0.58, s: [[[0, 0], [0.29, 1], [0.58, 0]], [[0.12, 0.34], [0.46, 0.34]]] },
  Y: { w: 0.56, s: [[[0, 1], [0.28, 0.5], [0.56, 1]], [[0.28, 0.5], [0.28, 0]]] },
  H: { w: 0.5, s: [[[0, 0], [0, 1]], [[0.5, 0], [0.5, 1]], [[0, 0.5], [0.5, 0.5]]] },
  V: { w: 0.56, s: [[[0, 1], [0.28, 0], [0.56, 1]]] },
  P: { w: 0.51, s: [BOWL] },
  N: { w: 0.54, s: [[[0, 0], [0, 1], [0.54, 0], [0.54, 1]]] },
  E: { w: 0.44, s: [[[0.44, 1], [0, 1], [0, 0], [0.44, 0]], [[0, 0.5], [0.38, 0.5]]] },
  W: { w: 0.78, s: [[[0, 1], [0.2, 0], [0.39, 0.8], [0.58, 0], [0.78, 1]]] },
  R: { w: 0.52, s: [BOWL, [[0.24, 0.5], [0.52, 0]]] },
};

/** a flat bar along a line of points, wide, from z0 (its back) to z1 (its face) */
function bar(p: P2[], wide: number, z0: number, z1: number) {
  const n = p.length, shut = Math.hypot(p[0][0] - p[n - 1][0], p[0][1] - p[n - 1][1]) < 1e-3, side: P2[] = [], pos: number[] = [];
  const dir = (i: number): P2 => { const a = p[(i + n) % n], b = p[(i + 1 + n) % n], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return [(b[0] - a[0]) / l, (b[1] - a[1]) / l]; };
  for (let i = 0; i < n; i++) {
    const before = i ? dir(i - 1) : shut ? dir(n - 2) : dir(0), after = i < n - 1 ? dir(i) : shut ? dir(0) : dir(n - 2);
    let x = -(before[1] + after[1]), y = before[0] + after[0];
    const l = Math.hypot(x, y) || 1;
    x /= l; y /= l;
    const k = (wide / 2) * Math.min(1.7, 1 / Math.max(0.2, -x * after[1] + y * after[0]));
    side.push([x * k, y * k]);
  }
  const quad = (...q: number[][]) => { for (const i of [0, 1, 2, 0, 2, 3]) pos.push(...q[i]); };
  // (the ends go half its width further than the line)
  const at = (i: number, e: number, z: number) => { const d = shut ? [0, 0] : i === 0 ? dir(0).map((v) => -v) : i === n - 1 ? dir(n - 2) : [0, 0]; return [p[i][0] + side[i][0] * e + d[0] * wide * 0.5, p[i][1] + side[i][1] * e + d[1] * wide * 0.5, z]; };
  for (let i = 0; i < n - 1; i++) {
    quad(at(i, -1, z1), at(i + 1, -1, z1), at(i + 1, 1, z1), at(i, 1, z1));
    quad(at(i, 1, z0), at(i + 1, 1, z0), at(i + 1, -1, z0), at(i, -1, z0));
    quad(at(i, 1, z1), at(i + 1, 1, z1), at(i + 1, 1, z0), at(i, 1, z0));
    quad(at(i, -1, z0), at(i + 1, -1, z0), at(i + 1, -1, z1), at(i, -1, z1));
  }
  if (!shut) { quad(at(0, 1, z1), at(0, 1, z0), at(0, -1, z0), at(0, -1, z1)); quad(at(n - 1, -1, z1), at(n - 1, -1, z0), at(n - 1, 1, z0), at(n - 1, 1, z1)); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.computeVertexNormals();
  return g;
}

/** places along a line, about `step` apart, from its beginning to its end */
function along(p: P2[], step: number) {
  const long = p.slice(1).map((q, i) => Math.hypot(q[0] - p[i][0], q[1] - p[i][1])), all = long.reduce((a, b) => a + b, 0), n = Math.max(1, Math.round(all / step)), out: P2[] = [];
  for (let k = 0; k <= n; k++) {
    let d = (all * k) / n, i = 0;
    while (i < long.length - 1 && d > long[i]) d -= long[i++];
    const t = Math.min(1, d / (long[i] || 1));
    out.push([lerp(p[i][0], p[i + 1][0], t), lerp(p[i][1], p[i + 1][1], t)]);
  }
  return out;
}

// --- what the things are drawn with ------------------------------------------------------------------------------------
/** how far the lights are on, 0..1, and how the fire burns (about 1) */
const uOn = { value: 0 }, uFire = { value: 0 }, uTime = { value: 0 }, uScale = { value: 1 };

/** Everything that stands among the lights. How much of the light of the bulbs a part gets is what Merge calls its kind; and
 *  the fire's comes from where the fire is. */
function litMaterial() {
  const m = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, { uOn, uStall });
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float aKind;\nvarying float vGets;\nvarying vec3 vAtW, vNorW;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvGets = aKind;\nvAtW = (modelMatrix * vec4(position, 1.0)).xyz;\nvNorW = mat3(modelMatrix) * normal;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>\nuniform float uOn;\nvarying float vGets;\nvarying vec3 vAtW, vNorW;${STALL_GLSL}`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
{ vec3 nw = normalize(vNorW) * (gl_FrontFacing ? 1.0 : -1.0);
  totalEmissiveRadiance += diffuseColor.rgb * (vec3(1.0, 0.6, 0.25) * uOn * vGets * (0.5 + 0.28 * nw.y) + stallLight(vAtW, nw)); }`);
  };
  m.customProgramCacheKey = () => 'party';
  return m;
}

/** the bulbs: a round glow each, never under two pixels, so that from the village they stay a crown of points on the mountain */
function bulbMaterial() {
  return new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { uOn, uTime, uScale },
    vertexShader: /* glsl */ `
      attribute vec3 aCol;
      attribute vec2 aSize; // how wide its glow is (m), and how much it twinkles
      uniform float uScale, uTime;
      varying vec3 vCol;
      varying float vFar;
      void main() {
        vec4 q = modelViewMatrix * vec4(position, 1.0);
        float d = length(q.xyz), px = aSize.x * uScale / max(-q.z, 0.1), id = fract(position.x * 7.13 + position.y * 3.71 + position.z * 5.37) * 6.2832;
        q.xyz *= 1.0 - 0.06 / max(d, 0.5); // (in front of its glass)
        gl_Position = projectionMatrix * q;
        vFar = 1.0 - smoothstep(2.0, 7.0, px);
        vCol = aCol * min(1.0, px * 0.62) * exp(-0.0003 * d) * (1.0 - aSize.y * (0.5 + 0.5 * sin(uTime * 1.7 + id * 5.0)));
        gl_PointSize = clamp(px, 2.0, 220.0);
      }`,
    fragmentShader: /* glsl */ `
      uniform float uOn;
      varying vec3 vCol;
      varying float vFar;
      void main() {
        vec2 q = gl_PointCoord * 2.0 - 1.0;
        float r2 = dot(q, q);
        if (r2 > 1.0) discard;
        gl_FragColor = vec4(vCol * uOn * mix(1.5 * exp(-r2 * 30.0) + 0.13 * exp(-r2 * 4.5) * (1.0 - r2), 0.75 * (1.0 - r2), vFar), 1.0);
      }`,
  });
}

/** the light on the snow: that of all the bulbs (a colour at each corner), and the fire's, which moves. Laid over the ground
 *  alone, before the things that stand on it are drawn, so that it is not on their feet: it isn't called transparent, for those
 *  come last. But on the trail it has to, as the trail's own soft edges do (road.ts). */
function glowMaterial(trail: boolean) {
  return new THREE.ShaderMaterial({
    transparent: trail, depthWrite: false, blending: THREE.AdditiveBlending, polygonOffset: true, polygonOffsetFactor: trail ? -3 : -1, polygonOffsetUnits: trail ? -8 : -4, uniforms: { uOn, uFire },
    vertexShader: 'attribute vec4 aLit; varying vec4 vLit; varying vec2 vAt; void main() { vec4 v = modelViewMatrix * vec4(position, 1.0); vAt = position.xz; vLit = aLit * exp(-0.0012 * -v.z); gl_Position = projectionMatrix * v; }',
    fragmentShader: /* glsl */ `
      uniform float uOn, uFire;
      varying vec4 vLit;
      varying vec2 vAt;
      float hash(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
      float lumps(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y); }
      void main() {
        // (snow is never flat: it takes the light unevenly)
        float fine = 1.0 - smoothstep(0.1, 0.5, fwidth(vAt.x) + fwidth(vAt.y));
        float k = 0.72 + 0.3 * lumps(vAt * 1.3) + 0.26 * fine * (lumps(vAt * 5.0) - 0.4) + 0.14 * fine * (lumps(vAt * 15.0) - 0.5);
        gl_FragColor = vec4((vLit.rgb * uOn + vec3(1.0, 0.42, 0.11) * vLit.a * uFire) * k, 1.0);
      }`,
  });
}

/** the flames: upright sheets that turn to you, with tongues that rise in them */
function fireMaterial() {
  return new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, uniforms: { uFire, uTime },
    vertexShader: /* glsl */ `
      attribute vec4 aSheet; // across (-1..1), up (0..1), its number, how big
      varying vec3 vUv;
      void main() {
        vec3 right = normalize(vec3(viewMatrix[0][0], 0.0, viewMatrix[2][0]));
        vec3 p = position + right * aSheet.x * aSheet.w * 0.78 + vec3(0.0, aSheet.y * aSheet.w * 1.75, 0.0);
        vUv = aSheet.xyz;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      uniform float uFire, uTime;
      varying vec3 vUv;
      float hash(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
      float noise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y); }
      void main() {
        float x = vUv.x, y = vUv.y, s = vUv.z * 17.3, t = uTime * 1.9;
        float slow = noise(vec2(x * 1.6 + s, y * 1.7 - t)), quick = noise(vec2(x * 4.2 - s, y * 3.4 - t * 1.9)), tip = noise(vec2(x * 9.0 + s * 2.0, y * 6.0 - t * 2.9));
        x += (slow - 0.5) * 0.85 * y + (quick - 0.5) * 0.3 * y;
        float body = 1.0 - abs(x) / (0.2 + 0.72 * pow(max(1.0 - y, 0.0), 0.8) * smoothstep(-0.12, 0.2, y));
        float k = body - y * (0.35 + 0.95 * quick) + 0.42 * (tip - 0.5) * (0.3 + y);
        float f = smoothstep(0.0, 0.5, k) * smoothstep(0.0, 0.07, y) * smoothstep(1.0, 0.75, y);
        vec3 c = mix(vec3(1.0, 0.13, 0.01), vec3(1.0, 0.4, 0.07), smoothstep(0.05, 0.55, k));
        c = mix(c, vec3(1.0, 0.68, 0.26), smoothstep(0.5, 1.0, k) * (1.0 - y));
        gl_FragColor = vec4(c * f * uFire * 0.8, 1.0);
      }`,
  });
}
/** and the sparks that go up from them */
function sparkMaterial() {
  return new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { uFire, uTime, uScale },
    vertexShader: /* glsl */ `
      attribute float aId;
      uniform float uTime, uScale;
      varying float vK;
      void main() {
        float r = fract(aId * 0.618), life = fract(uTime * (0.16 + 0.16 * r) + r * 7.0), way = aId * 2.399 + 0.6 * sin(uTime * 0.7 + aId);
        vec3 p = position + vec3(cos(way) * (0.25 + life * 1.1) + life * life * 1.4, 0.7 + life * (3.6 + 2.2 * r), sin(way) * (0.25 + life * 1.1) + life * life * 0.7);
        p.xz += 0.12 * vec2(sin(uTime * 4.0 + aId * 3.0), cos(uTime * 3.3 + aId * 5.0));
        vec4 q = modelViewMatrix * vec4(p, 1.0);
        vK = (1.0 - life) * smoothstep(0.0, 0.08, life) * step(0.35, fract(aId * 0.377 + floor(uTime * (0.16 + 0.16 * r) + r * 7.0) * 0.31));
        gl_Position = projectionMatrix * q;
        float px = 0.04 * uScale / -q.z;
        vK *= min(1.0, px * 0.6);
        gl_PointSize = max(px, 1.6);
      }`,
    fragmentShader: 'uniform float uFire; varying float vK; void main() { vec2 q = gl_PointCoord * 2.0 - 1.0; float r = dot(q, q); if (r > 1.0) discard; gl_FragColor = vec4(vec3(1.0, 0.45, 0.12) * vK * uFire * 1.8 * (1.0 - r), 1.0); }',
  });
}

// --- the party ------------------------------------------------------------------------------------------------------------
/** what is in the five that open, in the order they stand in `OPENS` */
const INSIDE = [
  ['A khatak', 'A white scarf, given for luck on the road'],
  ['Dried apricots', 'Sweet ones, from the villages down the Indus'],
  ['Woollen socks', 'Knitted at home. You will want them up here'],
  ['A butter lamp', 'A small one of brass, to light at home'],
  ['Prayer flags', 'A new string of five colours, for your next pass'],
];

export interface Party {
  /** what stands still, and what moves or shines */
  group: THREE.Group; live: THREE.Group;
  /** once a frame. eve: how late it is (daytime.ts), 0 day .. 4 night */
  update: (t: number, dt: number, camera: THREE.PerspectiveCamera, viewH: number, eve: number) => void;
  /** is there a gift within reach that is still shut? */
  reach: (at: V3) => boolean;
  /** open it: what was in it, or null */
  open: (at: V3) => string | null;
  /** which of the five are open */
  found: Set<number>;
}

/** stone: a flat stone or a lump, seen from far (props.ts) */
export function buildParty(L: Layout, T: Terrain, colliders: Colliders, low: boolean, material: THREE.Material, flags: Flags,
  lying: (m: THREE.Matrix4, shade: number, snow?: boolean) => THREE.BufferGeometry): Party {
  const { x: X, y: Y, z: Z } = L.trail.yard, rnd = mulberry32(2027 * 7), group = new THREE.Group(), live = new THREE.Group();
  /** a stone; the lamps shine on it too, once they are all there */
  const stones: [THREE.BufferGeometry, THREE.Matrix4][] = [], stone = (m: THREE.Matrix4, shade: number) => { stones.push([lying(m, shade), m.clone()]); };
  /** wood, stone and metal; and all that is to be seen well among the lights (its `kind` is how much of their light it gets) */
  const M = new Merge(), P = new Merge(), lit = litMaterial();
  const g = (a: number, b: number) => T.heightAt(X + a, Z + b), at = (a: number, h: number, b: number) => V(X + a, g(a, b) + h, Z + b);
  const block = (a: number, b: number, r: number) => colliders.later(X + a, Z + b, r);
  type Kind = Parameters<Merge['add']>[0];
  /** a pole or a beam from one place to another */
  const pole = (to: Merge, a: V3, b: V3, r: number, col: number, k: number, kind: Kind = 'cylLo', r2 = r) => {
    const d = b.clone().sub(a), q = new THREE.Quaternion().setFromUnitVectors(V(0, 1, 0), d.clone().normalize());
    to.addGeometry(shapeOf(kind).applyMatrix4(new THREE.Matrix4().compose(a.clone().add(b).multiplyScalar(0.5), q, V(r, d.length(), r2))), col, 0.06, k);
  };
  /** a frame of its own at (a, b), its front (+z) turned to ry: parts, and places in it */
  const frame = (a: number, b: number, ry: number, y = g(a, b)) => {
    const c = Math.cos(ry), s = Math.sin(ry), x = (lx: number, lz: number) => X + a + lx * c + lz * s, z = (lx: number, lz: number) => Z + b - lx * s + lz * c;
    return {
      y, ry, x, z, m: mat(X + a, y, Z + b, ry),
      to: (lx: number, ly: number, lz: number) => V(x(lx, lz), y + ly, z(lx, lz)),
      /** how much lower or higher than its middle the ground is there */
      down: (lx: number, lz: number) => T.heightAt(x(lx, lz), z(lx, lz)) - y,
      put: (to: Merge, kind: Kind, col: number, lx: number, ly: number, lz: number, sx: number, sy: number, sz: number, k: number, rx = 0, rz = 0, turn = 0, jitter = 0.04) => {
        to.base = y - 0.4;
        to.add(kind, col, mat(x(lx, lz), y + ly, z(lx, lz), ry + turn, sx, sy, sz, rx, rz), jitter, k);
      },
      block: (lx: number, lz: number, r: number) => colliders.later(x(lx, lz), z(lx, lz), r),
    };
  };
  const TIMBER = 0x6a5140, PLANK = 0x8a6a48, IRON = 0x2a2725, BRASS = 0xc99a3c, CREAM = 0xf3e8cf, RED = 0xa8281c, DEEP = 0x5f1713;
  /** the five colours of the prayer flags: as paint, and as light */
  const FIVE = [0x2f6fd0, 0xf1f0ea, 0xd2352c, 0x2f9a4a, 0xf0c02e], GLOW: [number, number, number][] = [[0.3, 0.6, 1.5], [1.15, 1.0, 0.8], [1.6, 0.22, 0.12], [0.3, 1.25, 0.35], [1.4, 0.8, 0.16]];
  const WARM: [number, number, number] = [1.35, 0.8, 0.34];

  // --- the bulbs: where, what colour, how wide the glow, how much it twinkles; and what each gives to the snow below --------
  const bulbs = { pos: [] as number[], col: [] as number[], size: [] as number[] }, lamps: { x: number; y: number; z: number; c: [number, number, number]; k: number }[] = [];
  const glass = new THREE.OctahedronGeometry(1, 0);
  glass.deleteAttribute('uv');
  const bulb = (p: V3, c: [number, number, number], bright: number, wide: number, twinkle: number, gives: number, r = 0.034) => {
    bulbs.pos.push(p.x, p.y, p.z); bulbs.col.push(c[0] * bright, c[1] * bright, c[2] * bright); bulbs.size.push(wide, twinkle);
    if (gives) lamps.push({ x: p.x, y: p.y, z: p.z, c: [c[0], c[1] * 0.78, c[2] * 0.6], k: gives });
    // (by day a small thing of coloured glass)
    P.addGeometry(glass.clone().applyMatrix4(mat(p.x, p.y, p.z, 0, r, r * 1.35, r)), new THREE.Color(Math.min(1, 0.25 + c[0] * 0.5), Math.min(1, 0.25 + c[1] * 0.5), Math.min(1, 0.25 + c[2] * 0.5)).getHex(), 0, 1.2);
  };
  const wire: number[] = [];
  /** a string of them between two poles. five: in the colours of the flags */
  const string = (a: V3, b: V3, sag: number, five: boolean) => {
    const long = a.distanceTo(b), n = Math.max(3, Math.round(long / (five ? 0.62 : 0.72)));
    let last = a;
    for (let k = 1; k <= n; k++) {
      const t = k / n, p = a.clone().lerp(b, t);
      p.y -= Math.sin(Math.PI * t) * long * sag;
      wire.push(last.x, last.y, last.z, p.x, p.y, p.z);
      last = p;
      if (k < n) bulb(V(p.x, p.y - 0.07, p.z), five ? GLOW[k % 5] : WARM, five ? 2.6 : 2.3, 0.62, five ? 0.25 : 0.12, 1);
    }
  };

  // --- the sign ---------------------------------------------------------------------------------------------------------------
  // On the south side, turned a little to the west: right for those who come up the trail, for those in the yard, and for the
  // village. Open between the letters, with the sky behind them.
  const S = frame(8, 9, Math.atan2(-0.42, -0.91)), face = new Merge(), POSTS = [-4.75, -1.6, 1.6, 4.75];
  POSTS.forEach((u, i) => {
    const high = i === 1 || i === 2 ? 7.95 : 6.6, foot = S.down(u, -0.17);
    pole(M, S.to(u, foot - 0.6, -0.17), S.to(u, high, -0.17), 0.085, TIMBER, K.wood);
    pole(M, S.to(u, high * 0.72, -0.22), S.to(u, S.down(u, -2.5) - 0.3, -2.5), 0.06, TIMBER, K.wood);
    // (nobody digs a hole up here: the feet are held by stones)
    for (const [v, n] of [[-0.17, 8], [-2.5, 7]]) for (let k = 0; k < n; k++) { const t = (k / n) * 6.28 + rnd(), d = 0.24 + rnd() * 0.1, s = 0.13 + rnd() * 0.1, lx = u + Math.cos(t) * d, lz = v + Math.sin(t) * d; stone(mat(S.x(lx, lz), S.y + S.down(lx, lz) + s * 0.4, S.z(lx, lz), rnd() * 6.28, s * 1.3, s, s), rnd()); }
    S.block(u, -0.17, 0.4); S.block(u, -2.5, 0.36);
  });
  for (const [h, w] of [[2.42, 9.9], [3.24, 9.9], [3.62, 9.9], [6.22, 9.9], [6.72, 4.4], [7.62, 4.4]]) S.put(M, 'box', TIMBER, 0, h, -0.075, w, 0.075, 0.07, K.wood);
  for (const [u, v] of [[0, 1], [2, 3]]) { pole(M, S.to(POSTS[u], 3.7, -0.26), S.to(POSTS[v], 6.1, -0.26), 0.035, TIMBER, K.wood); pole(M, S.to(POSTS[v], 3.7, -0.29), S.to(POSTS[u], 6.1, -0.29), 0.035, TIMBER, K.wood); }
  /** a line of it, h high with its foot at y: painted bars, a lighter bar on each, and bulbs along that */
  const write = (text: string, y: number, h: number, thick: number, gap: number, step: number, wide: number, colours: [number, number, number][], bright: number, inlay: number) => {
    const wide1 = [...text].reduce((w, c) => w + (c === ' ' ? 0.42 : GLYPHS[c].w + gap), -gap) * h;
    let x = -wide1 / 2, n = 0;
    for (const c of text) {
      if (c === ' ') { x += 0.42 * h; continue; }
      const seen: P2[] = [], light = colours[n++ % colours.length];
      for (const s of GLYPHS[c].s) {
        const p = s.map(([u, v]): P2 => [x + u * h, y + v * h]);
        P.addGeometry(bar(p, thick, 0, thick * 0.3 + 0.03).applyMatrix4(S.m), DEEP, 0, 0.35);
        face.addGeometry(bar(p, thick * 0.62, 0.01, thick * 0.3 + 0.045).applyMatrix4(S.m), inlay, 0, 0);
        for (const q of along(p, step)) {
          if (seen.some((o) => Math.hypot(o[0] - q[0], o[1] - q[1]) < step * 0.55)) continue;
          seen.push(q);
          bulb(S.to(q[0], q[1], thick * 0.3 + 0.075), light, bright, wide, 0.1, h > 2 ? 0.7 : 0, h > 2 ? 0.045 : 0.026);
        }
      }
      x += (GLYPHS[c].w + gap) * h;
    }
  };
  write('2027', 3.55, 2.75, 0.4, 0.17, 0.215, 0.56, [[1.4, 0.82, 0.34]], 2.2, 0xf6d58a);
  write('HAPPY NEW YEAR', 2.4, 0.86, 0.15, 0.2, 0.128, 0.24, [[1.25, 0.95, 0.62]], 1.7, CREAM);
  write('HAVEN', 6.72, 0.9, 0.16, 0.32, 0.132, 0.27, GLOW, 2.2, CREAM);
  const faceGlow = { value: new THREE.Color(0, 0, 0) }, letters = face.build(tentCloth(faceGlow));
  if (letters) group.add(letters);

  // --- the mast with the sun and the moon on it, the poles round the yard, and the strings between them ------------------------
  const HIGH = 10.6, mast = [9.6, -2.2] as const, top = at(mast[0], HIGH, mast[1]);
  pole(M, at(mast[0], -0.5, mast[1]), at(mast[0], HIGH + 0.5, mast[1]), 0.1, TIMBER, K.wood);
  block(mast[0], mast[1], 0.5);
  for (let k = 0; k < 15; k++) { const t = k * 2.4 + rnd(), d = 0.2 + 0.42 * rnd(), s = 0.15 + rnd() * 0.12, a = mast[0] + Math.cos(t) * d, b = mast[1] + Math.sin(t) * d; stone(mat(X + a, g(a, b) + s * 0.5 + 0.28 * (1 - d / 0.62), Z + b, rnd() * 6.28, s * 1.3, s * 0.8, s), rnd()); }
  {
    // (as on every chorten: the sun lying in the moon. It is turned to the village)
    const q = frame(mast[0], mast[1], Math.atan2(0.36, -0.93)), moon = arc(0, HIGH + 1.1, 0.62, 0.62, 200, 340, 12), sun = arc(0, HIGH + 1.32, 0.3, 0.3, 90, 450, 14);
    P.addGeometry(bar(moon, 0.15, -0.04, 0.04).applyMatrix4(q.m), COL.gold, 0, 0.9);
    P.addGeometry(bar(sun, 0.1, -0.04, 0.04).applyMatrix4(q.m), COL.gold, 0, 0.9);
    q.put(P, 'cyl', COL.gold, 0, HIGH + 1.32, 0, 0.27, 0.05, 0.27, 0.9, Math.PI / 2);
    for (const [line, step, c] of [[moon, 0.15, [1.2, 1.05, 0.85]], [sun, 0.14, [1.5, 0.7, 0.2]]] as [P2[], number, [number, number, number]][]) for (const [u, v] of along(line, step)) bulb(q.to(u, v, 0), c, 3, 0.6, 0.15, 0.5);
  }
  const stand = (a: number, b: number, h = 4.9) => {
    const lean = V((rnd() - 0.5) * 0.14, 0, (rnd() - 0.5) * 0.14);
    pole(M, at(a, -0.5, b), at(a, h, b).add(lean), 0.06, TIMBER, K.wood);
    for (let k = 0; k < 8; k++) { const t = k * 0.785 + rnd() * 0.5, s = 0.13 + rnd() * 0.09, u = a + Math.cos(t) * 0.25, v = b + Math.sin(t) * 0.25; stone(mat(X + u, g(u, v) + s * 0.4, Z + v, rnd() * 6.28, s * 1.25, s, s), rnd()); }
    block(a, b, 0.36);
    return at(a, h - 0.05, b).add(lean);
  };
  // (the first two are the way in: the trail comes up between them)
  const west = stand(-17.2, 3.4, 5.2), north = [stand(-16.6, -9.6, 5.2), stand(-5.4, -11.4), stand(6, -11.5), stand(17.2, -9.6)], east = stand(17.9, 0.6);
  const signW = S.to(4.75, 6.5, -0.17), signE = S.to(-4.75, 6.5, -0.17); // (its right end is the western one)
  for (const p of [...north, east, signW, signE]) string(top, p, 0.045, false);
  const tentTop = at(-8.2, 3.35, 10.4);
  string(west, north[0], 0.045, true);
  for (let k = 0; k < 3; k++) string(north[k], north[k + 1], 0.05, true);
  string(north[3], east, 0.05, true); string(east, signE, 0.05, true);
  string(west, tentTop, 0.05, true); string(tentTop, signW, 0.05, true);

  // --- the fire: logs leaning together in a ring of stones, and logs to sit on round it --------------------------------------
  const F = frame(-1.2, 6.2, 0.3), flame = F.to(0, 0.12, 0);
  for (let k = 0; k < 13; k++) { const t = (k / 13) * 6.28 + rnd() * 0.2, s = 0.17 + rnd() * 0.08; stone(mat(F.x(Math.cos(t) * 0.95, Math.sin(t) * 0.95), F.y + s * 0.45, F.z(Math.cos(t) * 0.95, Math.sin(t) * 0.95), rnd() * 6.28, s * 1.3, s, s), rnd()); }
  F.put(P, 'cyl', 0x14100e, 0, 0.03, 0, 0.86, 0.07, 0.86, 0.1);
  for (let k = 0; k < 9; k++) { const t = (k / 9) * 6.28 + rnd() * 0.3, r = 0.56 + rnd() * 0.12, e = 0.1 + rnd() * 0.08; pole(P, F.to(Math.cos(t) * r, 0.05, Math.sin(t) * r), F.to(-Math.cos(t) * e, 0.95 + rnd() * 0.25, -Math.sin(t) * e), 0.055 + rnd() * 0.025, k % 3 ? 0x2c201a : 0x1a1411, 0.05); }
  F.block(0, 0, 1.05);
  for (const [t, w] of [[0.15, 1.9], [1.75, 1.7], [3.0, 1.9], [5.3, 1.6]]) {
    const u = Math.cos(t) * 2.75, v = Math.sin(t) * 2.75, h = F.down(u, v), e = V(-Math.sin(t), 0, Math.cos(t));
    pole(M, F.to(u - (e.x * w) / 2, h + 0.27, v - (e.z * w) / 2), F.to(u + (e.x * w) / 2, h + 0.27, v + (e.z * w) / 2), 0.19, 0x5e4838, K.wood, 'cyl');
    // (a blanket on it)
    for (const [c, k, r] of [[[0x8a2f28, 0x2d5d7a, 0x7a6a3a, 0x6a2f4a][Math.floor(t) % 4], 0.21, 0.205], [0xe3d3ae, 0.19, 0.21], [[0x5f1713, 0x1c3a55, 0x54481f, 0x45182f][Math.floor(t) % 4], 0.13, 0.213]]) pole(P, F.to(u - e.x * w * k, h + 0.275, v - e.z * w * k), F.to(u + e.x * w * k, h + 0.275, v + e.z * w * k), r, c, 0.4, 'cyl');
    for (const k of [-0.55, 0, 0.55]) F.block(u + e.x * k, v + e.z * k, 0.24);
    colliders.seats.add(F.x(u, v), F.y + h + 0.47, F.z(u, v), { along: F.ry + Math.atan2(-e.z, e.x), long: w - 0.4 });
  }
  for (let k = 0; k < 12; k++) { const j = k % 4, r = Math.floor(k / 4), a = 1.95 + j * 0.2 + (r % 2) * 0.1, b = 9.35; pole(M, V(X + a, g(a, b) + 0.11 + r * 0.17, Z + b - 0.4), V(X + a, g(a, b) + 0.11 + r * 0.17, Z + b + 0.4), 0.095, 0x5e4838, K.wood); }
  block(2.3, 9.35, 0.55);

  // --- the tea tent: white cotton with blue sewn on, open to the fire ------------------------------------------------------------
  const E = frame(-8.2, 10, Math.atan2(0.5, -0.86)), cloth: THREE.BufferGeometry[] = [], W = 5.8, D = 3.7, OUT = 1.35, EAVE = 1.95, RIDGE = 3.0, BLUE = 0x1f3f8f, COTTON = 0xf1ece0;
  /** a sheet with its corners at a, b, c, d (round it), hanging in by `slack`; n: which way is out (0 for a flat one) */
  const sheet = (q: V3[], hex: number, slack = 0, nu = 8, nv = 5) => {
    const geo = new THREE.PlaneGeometry(1, 1, nu, nv), p = geo.attributes.position, [a, b, c, d] = q;
    for (let i = 0; i < p.count; i++) {
      const u = p.getX(i) + 0.5, v = p.getY(i) + 0.5, w = a.clone().lerp(b, u).lerp(d.clone().lerp(c, u), v);
      w.y -= slack * Math.sin(Math.PI * u) * Math.sin(Math.PI * v) * (0.8 + 0.2 * Math.sin(u * 19 + v * 7));
      p.setXYZ(i, w.x, w.y, w.z);
    }
    geo.computeVertexNormals();
    const gets = new Float32Array(p.count);
    for (let i = 0; i < p.count; i++) gets[i] = 1.15 / (0.75 + (p.getX(i) - 0.2) ** 2 * 0.55 + (p.getY(i) - 2.45) ** 2 * 1.1 + (p.getZ(i) - 0.35) ** 2 * 0.7);
    geo.setAttribute('aKind', new THREE.BufferAttribute(gets, 1));
    const dye = new THREE.Color(hex);
    geo.setAttribute('color', new THREE.Float32BufferAttribute(Array.from({ length: p.count }, () => [dye.r, dye.g, dye.b]).flat(), 3));
    geo.deleteAttribute('uv');
    cloth.push(geo.applyMatrix4(E.m));
  };
  /** a strip sewn on, a finger's width off the cloth */
  const strip = (a: V3, b: V3, wide: number, up: V3, hex: number) => { const w = up.clone().multiplyScalar(wide); sheet([a, b, b.clone().add(w), a.clone().add(w)], hex, 0, 6, 1); };
  {
    const h = W / 2, back = -D / 2, front = D / 2, fold = 0.35, roof = (z: number) => (z > fold ? lerp(RIDGE, EAVE, (z - fold) / (front + OUT - fold)) : lerp(RIDGE, 1.7, (fold - z) / (fold - back)));
    sheet([V(-h, EAVE, front + OUT), V(h, EAVE, front + OUT), V(h, RIDGE, fold), V(-h, RIDGE, fold)], COTTON, 0.1, 14, 6);
    sheet([V(h, 1.7, back), V(-h, 1.7, back), V(-h, RIDGE, fold), V(h, RIDGE, fold)], COTTON, 0.08, 14, 5);
    sheet([V(h, -0.15, back - 0.25), V(-h, -0.15, back - 0.25), V(-h, 1.7, back), V(h, 1.7, back)], COTTON, 0, 10, 4);
    for (const e of [-1, 1]) {
      // the sides: up to the roof, and open under the part that is stretched out in front
      sheet([V(e * h, -0.15, back - 0.2), V(e * h, -0.15, front), V(e * h, roof(front), front), V(e * h, 1.7, back)], COTTON, 0, 8, 4);
      sheet([V(e * h, 1.7, back), V(e * h, roof(front), front), V(e * h, RIDGE, fold), V(e * h, RIDGE, fold)], COTTON, 0, 6, 3);
      const o = e * (h + 0.012);
      strip(V(o, 0.05, back - 0.2), V(o, 0.05, front), 0.16, V(0, 1, 0), BLUE);
      strip(V(o, 0.1, front - 0.16), V(o, roof(front) - 0.05, front - 0.16), 0.13, V(0, 0, 1), BLUE);
    }
    // blue along the edges of the roof, and the knot without an end in the middle of it
    const slope = V(0, RIDGE - EAVE, fold - front - OUT).normalize(), n = V(0, -slope.z, slope.y), on = (u: number, v: number) => V(u, EAVE, front + OUT).addScaledVector(slope, v).addScaledVector(n, 0.03 - 0.1 * Math.sin((Math.PI * (u + h)) / W) * Math.sin((Math.PI * v) / 3.0) * 0.9);
    const line = (u0: number, v0: number, u1: number, v1: number, w: number) => { const l = Math.hypot(u1 - u0, v1 - v0), pu = (-(v1 - v0) / l) * w * 0.5, pv = ((u1 - u0) / l) * w * 0.5; for (let k = 0, m = Math.ceil(l / 0.7); k < m; k++) { const p = (t: number, s: number) => on(lerp(u0, u1, t) + pu * s, lerp(v0, v1, t) + pv * s); sheet([p(k / m, -1), p((k + 1) / m, -1), p((k + 1) / m, 1), p(k / m, 1)], BLUE, 0, 1, 1); } };
    line(-h + 0.12, 0.14, h - 0.12, 0.14, 0.16); line(-h + 0.12, 2.7, h - 0.12, 2.7, 0.14);
    for (const e of [-1, 1]) line(e * (h - 0.12), 0.1, e * (h - 0.12), 2.75, 0.16);
    const r = 0.27;
    for (const k of [-1, 0, 1]) { line(-r * 1.5 + k * r * 0.75, 1.42 - r * 1.5 - k * r * 0.75, r * 1.5 + k * r * 0.75, 1.42 + r * 1.5 - k * r * 0.75, 0.07); line(-r * 1.5 - k * r * 0.75, 1.42 + r * 1.5 - k * r * 0.75, r * 1.5 - k * r * 0.75, 1.42 - r * 1.5 - k * r * 0.75, 0.07); }
    for (const [u, v] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) { const a = 2.25 * r; line(u ? u * a : -0.75 * r, 1.42 + (v ? v * a : -0.75 * r), u ? u * a : 0.75 * r, 1.42 + (v ? v * a : 0.75 * r), 0.07); }
    for (const e of [-1, 1]) for (const v of [0.62, 2.2]) for (const d of [0.1, 0.2]) { line(e * 2.0 - d, v, e * 2.0, v + d, 0.05); line(e * 2.0, v + d, e * 2.0 + d, v, 0.05); line(e * 2.0 + d, v, e * 2.0, v - d, 0.05); line(e * 2.0, v - d, e * 2.0 - d, v, 0.05); }
    // the pleats along its front edge, in the five colours
    for (let k = 0, m = 36; k < m; k++) { const u = lerp(-h, h, k / m), w = W / m, z = front + OUT + 0.01, q = (k % 2) * 0.05; sheet([V(u, EAVE - 0.3, z + q), V(u + w, EAVE - 0.3, z + 0.05 - q), V(u + w, EAVE + 0.02, z), V(u, EAVE + 0.02, z)], FIVE[Math.floor(k / 2) % 5], 0, 1, 1); }
    // its poles, and the ropes to stones outside
    for (const u of [-h, 0, h]) { pole(M, E.to(u, E.down(u, front + OUT) - 0.4, front + OUT), E.to(u, EAVE + 0.08, front + OUT), 0.035, TIMBER, K.wood); E.block(u, front + OUT, 0.12); }
    for (const u of [-h + 0.1, h - 0.1]) pole(M, E.to(u, -0.3, fold), E.to(u, RIDGE - 0.02, fold), 0.04, TIMBER, K.wood);
    pole(M, E.to(-h, RIDGE - 0.03, fold), E.to(h, RIDGE - 0.03, fold), 0.035, TIMBER, K.wood);
    for (const [u, z0, y0, u1, z1] of [[-h, front + OUT, EAVE, -h - 0.9, front + OUT + 1.3], [h, front + OUT, EAVE, h + 0.9, front + OUT + 1.3], [-h, back, 1.7, -h - 0.7, back - 1.4], [h, back, 1.7, h + 0.7, back - 1.4]]) {
      const a = E.to(u, y0, z0), b = E.to(u1, E.down(u1, z1) + 0.1, z1), s = 0.2 + rnd() * 0.06;
      pole(P, a, b, 0.008, 0xd8d0bc, 0.5);
      stone(mat(b.x, b.y + 0.02, b.z, rnd() * 6, s * 1.3, s, s), rnd());
    }
    // --- in it: rugs, low painted tables with cups, the stove with the soup and the tea, the churn
    for (const [u, v, w, d, c, e] of [[-1.35, 0.35, 2.5, 0.95, 0x8a2320, 0xd9a63a], [-1.35, -1.25, 2.5, 0.8, 0x27466f, 0xd8c08a], [1.35, 1.55, 2.0, 0.8, 0x7a2a1f, 0xd9a63a]]) {
      const y = E.down(u, v) + 0.03;
      E.put(P, 'box', c, u, y, v, w, 0.05, d, 0.8); E.put(P, 'box', e, u, y + 0.004, v, w - 0.16, 0.05, d - 0.16, 0.8); E.put(P, 'box', c, u, y + 0.008, v, w - 0.24, 0.05, d - 0.24, 0.8);
      for (const k of [-0.32, 0, 0.32]) { E.put(P, 'box', e, u + k * w, y + 0.012, v, 0.22, 0.05, 0.22, 0.8, 0, 0, Math.PI / 4); E.put(P, 'box', c, u + k * w, y + 0.016, v, 0.12, 0.05, 0.12, 0.8, 0, 0, Math.PI / 4); }
    }
    const table = (u: number, v: number, w: number) => {
      const y = E.down(u, v);
      E.put(P, 'box', 0x6d1f18, u, y + 0.36, v, w, 0.05, 0.46, 1.5);
      E.put(P, 'box', 0x8a2a1c, u, y + 0.19, v, w - 0.08, 0.3, 0.38, 1.4);
      for (const e of [-1, 1]) { E.put(P, 'box', 0x2c6848, u, y + 0.2, v + e * 0.192, w - 0.2, 0.2, 0.012, 1.5); for (let k = -2; k <= 2; k++) { E.put(P, 'box', COL.gold, u + (k * (w - 0.3)) / 5, y + 0.2, v + e * 0.2, 0.1, 0.1, 0.012, 1.5, 0, Math.PI / 4); E.put(P, 'box', 0x24488c, u + (k * (w - 0.3)) / 5, y + 0.2, v + e * 0.204, 0.05, 0.05, 0.012, 1.5, 0, Math.PI / 4); } }
      for (let k = 0; k < 4; k++) { const x0 = u + ((k + 0.5) / 4 - 0.5) * (w - 0.25), z0 = v + (k % 2 ? 0.1 : -0.1); E.put(P, 'cyl', 0xf4efe2, x0, y + 0.415, z0, 0.042, 0.055, 0.042, 1.7); E.put(P, 'cyl', 0xd9b07c, x0, y + 0.443, z0, 0.036, 0.004, 0.036, 1.7); }
      E.put(P, 'cyl', 0xc9a26a, u, y + 0.41, v, 0.13, 0.05, 0.13, 1.6);
      for (let k = 0; k < 5; k++) E.put(P, 'cyl', 0xb8803f, u + 0.05 * Math.cos(k * 1.3), y + 0.44 + k * 0.012, v + 0.05 * Math.sin(k * 1.3), 0.075, 0.022, 0.075, 1.6); // (khambir, the round bread)
      E.block(u, v, 0.35);
    };
    table(-1.35, -0.42, 1.7);
    const sy = E.down(1.5, -0.55);
    E.put(P, 'box', 0x35302c, 1.5, sy + 0.34, -0.55, 1.25, 0.56, 0.6, 0.9);
    for (const u of [1.05, 1.95]) for (const v of [-0.78, -0.32]) E.put(P, 'box', 0x24201d, u, sy + 0.05, v, 0.06, 0.18, 0.06, 0.8);
    E.put(P, 'box', 0xff7a28, 1.5, sy + 0.34, -0.246, 0.34, 0.2, 0.012, 2.6); // (the fire in its door)
    E.put(P, 'cyl', 0xa9adb0, 1.2, sy + 0.78, -0.55, 0.23, 0.32, 0.23, 1.3); E.put(P, 'cyl', 0xd8a860, 1.2, sy + 0.925, -0.55, 0.21, 0.04, 0.21, 1.5); // (thukpa)
    for (let k = 0; k < 9; k++) E.put(P, 'box', [0x4a8a3a, 0xd86a2a, 0xefe0b8][k % 3], 1.2 + Math.cos(k * 2.4) * 0.05 * (k % 4), sy + 0.95, -0.55 + Math.sin(k * 2.4) * 0.05 * (k % 4), 0.05, 0.012, 0.02, 1.6, 0, 0, k);
    pole(P, E.to(1.27, sy + 0.9, -0.5), E.to(1.46, sy + 1.3, -0.42), 0.012, 0xb9bcbd, 1.4);
    E.put(P, 'sphere', 0xb06a34, 1.83, sy + 0.77, -0.55, 0.17, 0.16, 0.17, 1.4); E.put(P, 'cylLo', BRASS, 1.83, sy + 0.95, -0.55, 0.06, 0.06, 0.06, 1.4); pole(P, E.to(1.96, sy + 0.78, -0.5), E.to(2.13, sy + 0.95, -0.44), 0.02, BRASS, 1.4);
    E.block(1.5, -0.55, 0.6);
    pole(M, E.to(1.95, sy + 0.6, -0.72), E.to(1.95, 3.35, -0.72), 0.05, IRON, K.tin);
    // the churn: a tall wooden barrel in brass bands, with its stick
    const cy = E.down(0.35, -0.9);
    E.put(P, 'cyl', 0x7a4a2a, 0.35, cy + 0.42, -0.9, 0.1, 0.82, 0.1, 1.3);
    for (const h1 of [0.06, 0.3, 0.55, 0.8]) E.put(P, 'cyl', BRASS, 0.35, cy + h1, -0.9, 0.107, 0.04, 0.107, 1.4);
    pole(P, E.to(0.35, cy + 0.8, -0.9), E.to(0.37, cy + 1.28, -0.9), 0.014, PLANK, 1.3);
    // sacks along the back, and a lamp under the ridge
    for (const [u, c] of [[-0.15, 0xb9a27a], [0.85, 0xa8936c], [2.45, 0xc0aa82]]) E.put(P, 'rbox', c, u, E.down(u, -1.5) + 0.24, -1.5, 0.42, 0.5, 0.34, 1.2, 0, 0, rnd());
    bulb(E.to(0.2, RIDGE - 0.42, fold), WARM, 3, 0.9, 0.05, 5, 0.05); pole(P, E.to(0.2, RIDGE - 0.36, fold), E.to(0.2, RIDGE - 0.04, fold), 0.006, 0x1a1816, 0);
    // what there is
    const menu = boardPicture([{ text: 'BUTTER TEA', size: 74, color: '#f4e6c4' }, { text: 'THUKPA', size: 74, color: '#ffce6a' }, { text: 'KHAMBIR', size: 74, color: '#f4e6c4' }, { text: 'for all who come up', size: 40, color: '#e8a08a' }], '#3a1512', 1.0, 0.78);
    const board = new THREE.Mesh(new THREE.PlaneGeometry(1.0, 0.78), new THREE.MeshLambertMaterial({ map: menu, emissive: 0xffc890, emissiveMap: menu }));
    numAtTimes([0, 0.05, 0.3, 0.42, 0.42], (v) => { (board.material as THREE.MeshLambertMaterial).emissiveIntensity = v; });
    const turn = -0.32, bp = E.to(-h - 0.85, E.down(-h - 0.85, 2.3) + 0.78, 2.3);
    board.position.copy(bp); board.rotation.set(-0.12, E.ry - turn, 0, 'YXZ');
    group.add(board);
    const Q = frame(bp.x - X, bp.z - Z, E.ry - turn);
    Q.put(M, 'box', TIMBER, 0, 0.78, -0.03, 1.08, 0.86, 0.035, K.wood, -0.12);
    for (const e of [-0.45, 0.45]) { pole(M, Q.to(e, -0.05, 0.1), Q.to(e, 1.16, -0.09), 0.025, TIMBER, K.wood); pole(M, Q.to(e, -0.05, -0.55), Q.to(e, 1.1, -0.1), 0.02, TIMBER, K.wood); }
    Q.block(0, -0.15, 0.4);
    // on foot you walk in from the front; wheels stay out of all of it
    const half = E.to(0, 0, back - 0.1);
    for (const [u, v] of [[-1.7, -0.3], [0, -0.3], [1.7, -0.3], [-1.9, 1.4], [0, 1.6], [1.9, 1.4]]) colliders.later(E.x(u, v), E.z(u, v), 1.45, WHEELS);
    colliders.walls.add(half.x, half.z, E.ry, W, 0.2);
    for (const e of [-1, 1]) { const w = E.to(e * h, 0, 0); colliders.walls.add(w.x, w.z, E.ry, 0.12, D); }
  }
  const tent = new THREE.Mesh(mergeGeometries(cloth, false)!, lit);
  tent.castShadow = tent.receiveShadow = true;
  tent.matrixAutoUpdate = false;
  group.add(tent);
  numAtTimes([0.2, 0.22, 0.42, 0.42, 0.34], (v) => { faceGlow.value.setRGB(v, v * 0.68, v * 0.36); });

  // --- butter lamps in rows on steps of stone, and on the top one what is made of dough at Losar: ibex, a sun and a moon ----------
  const flames: number[] = [], sizes: number[] = [];
  const lamp = (p: V3, s: number, gives: number) => {
    P.add('cone', BRASS, mat(p.x, p.y + s * 0.34, p.z, 0, s * 0.5, s * 0.75, s * 0.5), 0.05, 0.8);
    P.add('cylLo', BRASS, mat(p.x, p.y + s * 0.86, p.z, 0, s * 0.62, s * 0.55, s * 0.62), 0.05, 0.9);
    P.add('cylLo', 0xf0d890, mat(p.x, p.y + s * 1.12, p.z, 0, s * 0.54, s * 0.08, s * 0.54), 0, 1.8);
    flames.push(p.x, p.y + s * 1.2 + 0.035, p.z); sizes.push(0.42);
    if (gives) lamps.push({ x: p.x, y: p.y + s * 1.2 + 0.1, z: p.z, c: [1.3, 0.6, 0.2], k: gives });
  };
  const A = frame(-15.4, 8.7, Math.atan2(0.62, -0.78)), WIDE = 4.4, STEPS = [[0.28, 0.62], [0.56, 0.1], [0.86, -0.44]] as const;
  STEPS.forEach(([h, v], i) => {
    const w = WIDE - i * 0.55;
    A.put(M, 'box', 0x8c8379, 0, h / 2 - 0.2, v, w, h + 0.4, 0.56, K.stone);
    A.put(P, 'box', 0x8f867a, 0, h + 0.015, v, w + 0.08, 0.05, 0.62, 0.55);
  });
  {
    const rows: [number, number, number, number][] = [[0.28, 0.78, 21, 0], [0.28, 0.58, 20, 0.5], [0.56, 0.26, 18, 0], [0.56, 0.06, 17, 0.5], [0.86, -0.24, 15, 0]];
    rows.forEach(([h, v, n, off], i) => { const w = WIDE - 0.24 - (i > 3 ? 1.1 : i > 1 ? 0.55 : 0); for (let k = 0; k < n; k++) lamp(A.to(((k + 0.5) / n - 0.5) * w + off * 0.02, h + 0.04, v + (rnd() - 0.5) * 0.015), 0.062, k % 3 ? 0 : 0.5); });
    // an ibex, s high to its back: the horns are most of it
    const ibex = (u: number, v: number, s: number, turn: number) => {
      const DOUGH = 0xe3c793, at0 = new THREE.Matrix4().multiplyMatrices(A.m, mat(u, 0.9, v, turn, s, s, s)), part = (kind: Kind, x: number, y: number, z: number, sx: number, sy: number, sz: number, rx = 0, rz = 0) => P.add(kind, DOUGH, at0.clone().multiply(mat(x, y, z, 0, sx, sy, sz, rx, rz)), 0.05, 1.1);
      part('sphere', 0, 0.78, 0, 0.27, 0.27, 0.52); part('sphereLo', 0, 0.9, 0.3, 0.2, 0.26, 0.24);
      for (const e of [-1, 1]) for (const f of [-0.3, 0.32]) part('cylLo', e * 0.15, 0.32, f, 0.075, 0.68, 0.085);
      part('cylLo', 0, 1.12, 0.48, 0.125, 0.5, 0.15, 0.5); part('sphereLo', 0, 1.4, 0.68, 0.125, 0.135, 0.22, 0.35); part('cone', 0, 0.98, -0.52, 0.06, 0.18, 0.06, -0.9); part('cone', 0, 1.2, 0.8, 0.05, 0.16, 0.05, 3.1);
      for (const e of [-1, 1]) {
        const horn = new THREE.TubeGeometry(new THREE.CatmullRomCurve3([V(e * 0.06, 1.48, 0.62), V(e * 0.12, 1.86, 0.5), V(e * 0.2, 2.02, 0.16), V(e * 0.27, 1.9, -0.2), V(e * 0.3, 1.62, -0.38)]), 9, 0.055, 5);
        horn.deleteAttribute('uv');
        P.addGeometry(horn.applyMatrix4(at0), DOUGH, 0.05, 1.1);
        part('sphereLo', e * 0.13, 1.44, 0.58, 0.07, 0.04, 0.05);
      }
    };
    ibex(0, -0.5, 0.21, 0.5); ibex(-0.55, -0.48, 0.16, 0.9); ibex(0.55, -0.48, 0.16, 0.2); ibex(-0.98, -0.5, 0.12, -0.4); ibex(0.96, -0.5, 0.12, 1.2);
    for (const e of [-1, 1]) A.put(P, 'cyl', 0xe3c793, e * 1.4, 1.03, -0.56, 0.12, 0.03, 0.12, 1.1, Math.PI / 2 - 0.2);
    A.put(P, 'cyl', 0x8f1f18, 1.46, 1.06, -0.54, 0.1, 0.032, 0.1, 0.9, Math.PI / 2 - 0.2);
    // white scarves over the edge of each step, the ends hanging down in front
    const silk = (u: number, h: number, v: number, long: number, wide: number) => {
      const geo = new THREE.PlaneGeometry(1, 1, 4, 10), p = geo.attributes.position, ph = rnd() * 6;
      for (let i = 0; i < p.count; i++) { const x = p.getX(i), row = Math.round((0.5 - p.getY(i)) * 10), d = row < 4 ? row * 0.1 : 0.3 + ((row - 3) / 7) * long, hang = Math.max(0, d - 0.3); p.setXYZ(i, u + x * wide * (1 + 0.1 * hang), h + 0.012 - hang, v - 0.3 + Math.min(d, 0.3) + 0.012 + 0.012 * Math.sin(x * 21 + ph) + 0.02 * hang); }
      geo.deleteAttribute('uv'); geo.computeVertexNormals();
      P.addGeometry(geo.applyMatrix4(A.m), 0xf6f4ee, 0, 1.0);
    };
    for (const u of [-1.5, 0, 1.5]) silk(u, 0.9, -0.13, 0.27, 0.24);
    for (const u of [-1.75, -0.7, 0.7, 1.75]) silk(u, 0.6, 0.41, 0.24, 0.22);
    for (const u of [-0.75, 0.75]) A.block(u, -0.1, 0.95);
    for (const u of [-1.7, 1.7]) A.block(u, 0.1, 0.75);
  }

  // --- the highest spot: a pile of stones with a bundle of twigs on it, and prayer flags out to all sides ------------------------
  let peak = [-30, 13], high = -1e9;
  for (let a = -34; a <= -26; a += 0.5) for (let b = 10; b <= 17; b += 0.5) { const h = g(a, b) - 0.02 * Math.hypot(a + 29, b - 13); if (h > high) { high = h; peak = [a, b]; } }
  {
    const [a, b] = peak;
    for (let row = 0, y = g(a, b) - 0.15; row < 9; row++) {
      const r = 1.02 - row * 0.075, n = Math.round(r * 9), h = 0.17 + rnd() * 0.03;
      for (let k = 0; k < n; k++) { const t = (k / n) * 6.28 + row * 0.4, s = 0.25 + rnd() * 0.07; stone(mat(X + a + Math.cos(t) * (r - 0.16), y + h * 0.5, Z + b + Math.sin(t) * (r - 0.16), -t + (rnd() - 0.5) * 0.4, s * 0.9, h * 0.62, s * 1.1, (rnd() - 0.5) * 0.1, (rnd() - 0.5) * 0.1), rnd()); }
      stone(mat(X + a, y + h * 0.5, Z + b, rnd() * 6, r * 0.8, h * 0.6, r * 0.8), rnd());
      y += h;
      if (row === 8) {
        const q = V(X + a, y, Z + b);
        pole(M, V(q.x, q.y - 1.2, q.z), V(q.x, q.y + 3.1, q.z), 0.055, TIMBER, K.wood);
        for (let k = 0; k < 34; k++) { const t = rnd() * 6.28, d = 0.1 + rnd() * 0.16, l = 0.55 + rnd() * 0.5; pole(P, V(q.x + Math.cos(t) * d * 0.7, q.y - 0.1, q.z + Math.sin(t) * d * 0.7), V(q.x + Math.cos(t) * (d + l * 0.42), q.y + l, q.z + Math.sin(t) * (d + l * 0.42)), 0.011 + rnd() * 0.006, k % 3 ? 0x5a4632 : 0x4d5a38, 0.3); }
        // (tied round with white and red cloth; and somebody has laid the horns of an ibex on it)
        P.add('cyl', 0xf1eee4, mat(q.x, q.y + 0.13, q.z, 0, 0.27, 0.15, 0.27), 0, 0.5); P.add('cyl', RED, mat(q.x, q.y + 0.26, q.z, 0, 0.29, 0.07, 0.29), 0, 0.5);
        for (const e of [-1, 1]) {
          const c = new THREE.CatmullRomCurve3([V(e * 0.06, 0.02, 0.62), V(e * 0.16, 0.3, 0.7), V(e * 0.3, 0.52, 0.58), V(e * 0.44, 0.55, 0.32), V(e * 0.52, 0.42, 0.1)]), horn = new THREE.TubeGeometry(c, 12, 0.04, 6);
          horn.deleteAttribute('uv');
          P.addGeometry(horn.applyMatrix4(mat(q.x, q.y - 0.12, q.z, 0.9)), 0x4a3c30, 0.05, 0.4);
        }
        flags.banner(V(q.x, q.y + 3.0, q.z), 2.1, 0.5, 0xf1f0ea);
        const tip = V(q.x, q.y + 2.95, q.z);
        for (const [u, v, h1] of [[-38, 9.5, 1.2], [-37, 19, 1.2], [-27.5, 22, 1.2], [-21.5, 17.5, 1.3], [-23.5, 7.6, 1.3]]) {
          const end = at(u, h1, v);
          pole(M, at(u, -0.4, v), at(u, h1 + 0.05, v), 0.04, TIMBER, K.wood);
          for (let k = 0; k < 6; k++) { const t = k * 1.05 + rnd(), s = 0.12 + rnd() * 0.08, x = u + Math.cos(t) * 0.2, z = v + Math.sin(t) * 0.2; stone(mat(X + x, g(x, z) + s * 0.4, Z + z, rnd() * 6, s * 1.2, s, s), rnd()); }
          block(u, v, 0.28);
          flags.string(tip, end, 0.05, 0.32);
        }
        flags.string(tip, west, 0.05, 0.32);
      }
    }
    block(a, b, 1.05);
    // butter lamps round its foot, and
    for (let k = 0; k < 13; k++) { const t = (k / 13) * 6.28, u = a + Math.cos(t) * 1.28, v = b + Math.sin(t) * 1.28; stone(mat(X + u, g(u, v) + 0.02, Z + v, t, 0.17, 0.07, 0.17), rnd()); lamp(V(X + u, g(u, v) + 0.07, Z + v), 0.066, k % 2 ? 0.8 : 0); }
    // the way up to it: a butter lamp in the lee of a stone at every step, on both sides
    for (let k = 0; k < 11; k++) for (const e of [-1, 1]) {
      const t = k / 10, u = lerp(-18.6, a + 1.7, t), v = lerp(7.4, b - 0.7, t) + e * 0.85 + 0.4 * Math.sin(t * 3.1), s = 0.15 + rnd() * 0.04;
      stone(mat(X + u, g(u, v) + 0.03, Z + v, rnd() * 6, s * 1.4, 0.075, s * 1.4), rnd());
      stone(mat(X + u - 0.21, g(u, v) + s * 0.55, Z + v + e * 0.05, rnd() * 6, s, s, s * 1.1), rnd());
      lamp(V(X + u, g(u, v) + 0.085, Z + v), 0.07, 0.9);
    }
  }

  // --- the gifts -----------------------------------------------------------------------------------------------------------------
  const PAPER: [number, number][] = [[0xb3221c, 0xe8c15a], [0x1f4a9a, 0xf0ede4], [0x1f7a48, 0xd8322a], [0xf0ebdf, 0xb3221c], [0xd9a029, 0x7a1f1a], [0x6a2a6a, 0xe8c15a]];
  /** the paper, a ribbon both ways round it, a rim where the lid begins, and a bow. (0, 0, 0): the middle of its foot */
  const wrap = (to: Merge, m: THREE.Matrix4, w: number, h: number, d: number, k: number, part: 'all' | 'box' | 'lid') => {
    const [paper, ribbon] = PAPER[k], G = 0.95, L0 = h * 0.76, put = (kind: Kind, c: number, x: number, y: number, z: number, sx: number, sy: number, sz: number, rx = 0, rz = 0, ry = 0, gets = G) => to.add(kind, c, m.clone().multiply(mat(x, y, z, ry, sx, sy, sz, rx, rz)), 0, gets), r = Math.min(w, d) * 0.16;
    if (part !== 'lid') { put('box', paper, 0, L0 / 2, 0, w, L0, d); put('box', ribbon, 0, L0 / 2, 0, r, L0, d + 0.012); put('box', ribbon, 0, L0 / 2, 0, w + 0.012, L0, r); }
    if (part === 'box') { put('box', 0x2a120f, 0, L0 + 0.001, 0, w * 0.92, 0.004, d * 0.92, 0, 0, 0, 0.6); return; }
    const y = part === 'lid' ? 0 : L0, H = h - L0;
    put('box', paper, 0, y + H / 2, 0, w + 0.03, H, d + 0.03); put('box', ribbon, 0, y + H / 2, 0, r, H + 0.012, d + 0.044); put('box', ribbon, 0, y + H / 2, 0, w + 0.044, H + 0.012, r);
    const b = Math.min(0.17, Math.min(w, d) * 0.3);
    for (const e of [-1, 1]) { put('torus', ribbon, e * b * 0.75, y + H + b * 0.42, 0, b * 0.62, b * 0.4, b * 1.5, 0, e * 0.5); put('box', ribbon, e * b * 0.7, y + H + 0.012, b * 0.75, b * 0.36, 0.008, b * 1.3, 0.1, 0, e * 0.6); }
    put('sphereLo', ribbon, 0, y + H + b * 0.2, 0, b * 0.26, b * 0.24, b * 0.26);
  };
  const gift = (a: number, b: number, w: number, h: number, d: number, k: number, up = 0) => { wrap(P, mat(X + a, g(a, b) + up, Z + b, rnd() * 6.28), w, h, d, k, 'all'); if (!up) block(a, b, Math.max(w, d) * 0.6); };
  // a heap of them under the sign, some at the mast, and a few by the lamps
  for (const [u, v, w, h, d, k, up] of [[-1.6, 1.0, 0.72, 0.5, 0.6, 0], [-0.7, 0.95, 0.5, 0.62, 0.5, 1], [0.15, 1.05, 0.62, 0.42, 0.52, 4], [-1.15, 1.72, 0.42, 0.3, 0.36, 2], [-0.35, 1.7, 0.36, 0.36, 0.36, 3], [1.0, 0.9, 0.46, 0.46, 0.46, 2], [-1.55, 0.98, 0.42, 0.3, 0.38, 3, 0.5], [0.12, 1.02, 0.34, 0.26, 0.3, 0, 0.42], [1.75, 1.25, 0.6, 0.3, 0.42, 5]]) gift(S.x(u, v) - X, S.z(u, v) - Z, w, h, d, k, up);
  for (const [a, b, w, h, k] of [[8.6, -1.3, 0.5, 0.42, 4], [9.3, -0.95, 0.36, 0.34, 1], [8.45, -2.35, 0.4, 0.5, 0], [-12.4, 10.9, 0.44, 0.36, 1], [-12.75, 10.35, 0.32, 0.28, 0]]) gift(a, b, w, h, w * 0.9, k);
  /** the five that open: where, which way, how big, which paper */
  const near = [peak[0] + 1.75, peak[1] - 1.25], OPENS: [number, number, number, number, number, number, number][] = [[S.x(2.75, 1.7) - X, S.z(2.75, 1.7) - Z, 0.4, 0.5, 0.4, 0.42, 0], [2.4, 4.4, 0.9, 0.44, 0.36, 0.4, 3], [-17, 6.3, 2.4, 0.46, 0.38, 0.38, 2], [near[0], near[1], 1.1, 0.4, 0.34, 0.36, 4], [15.7, -8.3, 0.5, 0.46, 0.4, 0.42, 1]];
  const opens = OPENS.map(([a, b, turn, w, h, d, k], i) => {
    const y = g(a, b), box = new Merge(), lid = new Merge(), thing = new Merge(), O = new THREE.Matrix4(), root = new THREE.Group();
    wrap(box, O, w, h, d, k, 'box'); wrap(lid, O, w, h, d, k, 'lid');
    const put = (kind: Kind, c: number, x: number, yy: number, z: number, sx: number, sy: number, sz: number, rx = 0, rz = 0, ry = 0) => thing.add(kind, c, mat(x, yy, z, ry, sx, sy, sz, rx, rz), 0.03, 1.5);
    if (i === 0) for (let q = 0; q < 5; q++) put('rbox', 0xf7f5ef, (q % 2) * 0.012, 0.012 + q * 0.018, 0, 0.3, 0.016, 0.17, 0, 0, (q - 2) * 0.05);
    if (i === 1) { put('sphere', 0xc2a878, 0, 0.08, 0, 0.12, 0.09, 0.1); put('cyl', 0xb89a66, 0, 0.155, 0, 0.09, 0.03, 0.085); for (let q = 0; q < 16; q++) put('sphereLo', q % 3 ? 0xd9792a : 0xb85a1c, Math.cos(q * 2.4) * 0.021 * Math.sqrt(q) , 0.178 - 0.0012 * q, Math.sin(q * 2.4) * 0.02 * Math.sqrt(q), 0.024, 0.017, 0.022); }
    if (i === 2) for (const e of [-1, 1]) { put('rbox', 0x9a8f80, e * 0.075, 0.09, -0.05, 0.085, 0.16, 0.075); put('rbox', 0x9a8f80, e * 0.075, 0.035, 0.03, 0.085, 0.07, 0.2); for (const [yy, c] of [[0.155, 0xa8281c], [0.125, 0xf0ebdf], [0.095, 0x24488c]]) put('rbox', c, e * 0.075, yy, -0.05, 0.09, 0.02, 0.08); }
    if (i === 3) { put('cone', BRASS, 0, 0.045, 0, 0.07, 0.09, 0.07); put('cyl', BRASS, 0, 0.115, 0, 0.075, 0.07, 0.075); put('cyl', 0xf0d890, 0, 0.152, 0, 0.066, 0.008, 0.066); put('cylLo', 0x2a1c12, 0, 0.17, 0, 0.004, 0.035, 0.004); }
    if (i === 4) for (let q = 0; q < 10; q++) put('box', FIVE[q % 5], (q - 4.5) * 0.004, 0.02 + q * 0.012, (q % 2) * 0.01, 0.22, 0.01, 0.2, 0, 0, (q % 3) * 0.08);
    const parts = [box, lid, thing].map((q) => { const o = q.whole(lit); o.matrixAutoUpdate = true; o.renderOrder = 7.5; root.add(o); return o; });
    parts[2].visible = false;
    root.position.set(X + a, y, Z + b); root.rotation.y = turn;
    live.add(root);
    block(a, b, Math.max(w, d) * 0.58);
    return { at: V(X + a, y, Z + b), w, h, lid: parts[1], thing: parts[2], shut: h * 0.76, k: 0, open: false };
  });
  const pose = (o: (typeof opens)[number]) => {
    // the lid goes up, over, and comes to lean against the box; what is in it comes up to the rim
    const e = o.k * o.k * (3 - 2 * o.k), up = Math.sin(Math.PI * Math.min(1, e * 1.05)) * 0.34, side = o.w / 2 + 0.13;
    o.lid.position.set(side * e, lerp(o.shut, 0.1, e * e) + up, 0);
    o.lid.rotation.z = -1.22 * e;
    o.thing.position.y = lerp(o.shut * 0.3, o.shut + 0.015, smoothstep(0.35, 1, o.k));
    o.thing.visible = o.k > 0.12;
  };
  opens.forEach(pose);

  // --- all of it put together ---------------------------------------------------------------------------------------------------------
  for (const m of [M.build(material), P.build(lit)]) if (m) group.add(m);
  group.traverse((o) => { o.renderOrder = 7.5; }); // (after the light on the snow)
  const points = (attrs: { [k: string]: [number[], number] }, m: THREE.Material) => {
    const geo = new THREE.BufferGeometry();
    for (const [k, [v, n]] of Object.entries(attrs)) geo.setAttribute(k, new THREE.Float32BufferAttribute(v, n));
    geo.computeBoundingSphere();
    geo.boundingSphere!.radius += 1;
    return new THREE.Points(geo, m);
  };
  const shine = new THREE.Group();
  shine.add(points({ position: [bulbs.pos, 3], aCol: [bulbs.col, 3], aSize: [bulbs.size, 2] }, bulbMaterial()));
  const wicks = flameMaterial();
  shine.add(points({ position: [flames, 3], aSize: [sizes, 1] }, wicks));
  {
    const at0: number[] = [], sh: number[] = [], idx: number[] = [];
    [[0, 0, 0, 1.34], [0.24, 0, -0.16, 1.0], [-0.26, 0, 0.12, 0.92], [0.06, 0, 0.26, 0.74], [-0.1, 0, -0.28, 0.8]].forEach(([x, y, z, s], k) => {
      const b = at0.length / 3;
      for (const [u, v] of [[-1, 0], [1, 0], [1, 1], [-1, 1]]) { at0.push(flame.x + x, flame.y + y, flame.z + z); sh.push(u, v, k + 1, s); }
      idx.push(b, b + 1, b + 2, b, b + 2, b + 3);
    });
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(at0, 3)); geo.setAttribute('aSheet', new THREE.Float32BufferAttribute(sh, 4)); geo.setIndex(idx);
    geo.boundingSphere = new THREE.Sphere(flame.clone().setY(flame.y + 1), 2.2);
    shine.add(new THREE.Mesh(geo, fireMaterial()));
    const n = low ? 26 : 46, sparks = points({ position: [Array.from({ length: n }, () => flame.toArray()).flat(), 3], aId: [Array.from({ length: n }, (_, i) => i + 1), 1] }, sparkMaterial());
    sparks.geometry.boundingSphere!.set(flame.clone().setY(flame.y + 3), 4.5);
    shine.add(sparks);
  }
  {
    // the light on the ground, at the corners of a net over the yard and the way up to the stones. Its corners lie a metre apart on
    // the ground's own grid, and its squares are cut the same way, so that it lies flat on the ground's triangles, creases and all
    const ground = topOf(L, T), snap = (v: number, o: number) => o + Math.round(v - o), step = 1;
    const a0 = snap(X - 37, T.x0) - X, b0 = snap(Z - 17, T.z0) - Z, nu = 61, nv = 38, a1 = a0 + nu, b1 = b0 + nv, pos: number[] = [], out: number[] = [], land: number[] = [], way: number[] = [], near = { d: 0, s: 0, y: 0, i: 0, side: 1, tx: 1, tz: 0 };
    for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) {
      const a = lerp(a0, a1, i / nu), b = lerp(b0, b1, j / nv), x = X + a, z = Z + b, y = ground(x, z), sum = [0, 0, 0];
      for (const q of lamps) {
        const h = Math.max(0.12, q.y - y), d2 = (q.x - x) ** 2 + (q.z - z) ** 2 + h * h;
        if (d2 > 200) continue;
        const e = (q.k * h) / (d2 * Math.sqrt(d2) + 0.02);
        sum[0] += q.c[0] * e; sum[1] += q.c[1] * e; sum[2] += q.c[2] * e;
      }
      const edge = Math.min(1, Math.min(a - a0, a1 - a, b - b0, b1 - b) / 5), d = Math.hypot(x - flame.x, z - flame.z), soft = (v: number) => (v * 0.085) / (1 + v * 0.16);
      pos.push(x, y + 0.03, z);
      out.push(soft(sum[0]) * edge, soft(sum[1]) * edge, soft(sum[2]) * edge, ((0.2 * edge) / (1 + d * d * 0.05)) * (1 - smoothstep(12, 19, d)));
      if (i < nu && j < nv) { const k = j * (nu + 1) + i, q = step / 2; (L.roads.nearest(x + q, z + q, 9, near) && near.d < ROAD_HALF + 1.4 ? way : land).push(k, k + nu + 1, k + 1, k + 1, k + nu + 1, k + nu + 2); }
    }
    const at0 = new THREE.Float32BufferAttribute(pos, 3), lit0 = new THREE.Float32BufferAttribute(out, 4);
    for (const idx of [land, way]) {
      const geo = new THREE.BufferGeometry(), net = new THREE.Mesh(geo, glowMaterial(idx === way));
      geo.setAttribute('position', at0); geo.setAttribute('aLit', lit0); geo.setIndex(idx);
      geo.computeBoundingSphere();
      net.renderOrder = idx === way ? 0 : 7; // (the land comes at 6: terrain.ts)
      shine.add(net);
    }
  }
  // and on the stones, which are the land's own (rock.ts), and know nothing of lamps: a skin of light over each
  const skin = new THREE.Mesh(new THREE.BufferGeometry(), glowMaterial(false));
  {
    const pos: number[] = [], out: number[] = [], v = new THREE.Vector3(), n = new THREE.Vector3(), turn = new THREE.Matrix3();
    for (const [geo, m] of stones) {
      turn.getNormalMatrix(m);
      const at0 = geo.getAttribute('position'), up = geo.getAttribute('normal'), idx = geo.index, mid = new THREE.Vector3().setFromMatrixPosition(m), by = lamps.filter((q) => (q.x - mid.x) ** 2 + (q.y - mid.y) ** 2 + (q.z - mid.z) ** 2 < 90);
      let most = 0;
      for (let k = 0; k < (idx ?? at0).count; k++) {
        const i = idx ? idx.getX(k) : k, sum = [0, 0, 0];
        v.fromBufferAttribute(at0, i).applyMatrix4(m); n.fromBufferAttribute(up, i).applyMatrix3(turn).normalize();
        const far = (x: number, y: number, z: number) => Math.max(0.12, Math.sqrt((x - v.x) * (x - v.x) + (y - v.y) * (y - v.y) + (z - v.z) * (z - v.z)));
        const on = (x: number, y: number, z: number, d: number) => Math.max(0, ((x - v.x) * n.x + (y - v.y) * n.y + (z - v.z) * n.z) / d + 0.15);
        for (const q of by) {
          const d = far(q.x, q.y, q.z), c = on(q.x, q.y, q.z, d), w = d * d + 0.02;
          if (c > 0) for (let e = 0; e < 3; e++) sum[e] += (q.k * q.c[e] * c) / w;
        }
        const d = far(flame.x, flame.y + 0.6, flame.z), c = on(flame.x, flame.y + 0.6, flame.z, d), soft = (e: number) => (e * 0.034) / (1 + e * 0.1);
        pos.push(v.x, v.y, v.z);
        const lit = [...sum.map(soft), ((0.16 * c) / (1 + d * d * 0.05)) * (1 - smoothstep(12, 19, d))];
        out.push(...lit);
        most = Math.max(most, ...lit);
        if (k % 3 < 2) continue;
        if (most < 0.03) { pos.length -= 9; out.length -= 12; } // (a side that gets next to none)
        most = 0;
      }
    }
    skin.geometry.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); skin.geometry.setAttribute('aLit', new THREE.Float32BufferAttribute(out, 4));
    skin.geometry.computeBoundingSphere();
    skin.renderOrder = 7;
    shine.add(skin);
  }
  const lines = new THREE.BufferGeometry();
  lines.setAttribute('position', new THREE.Float32BufferAttribute(wire, 3));
  const wires = new THREE.LineSegments(lines, new THREE.LineBasicMaterial({ color: 0x1b1a1a }));
  live.add(shine, wires);

  // --- while you are there ---------------------------------------------------------------------------------------------------------------
  const middle = V(X, Y + 3, Z), stall = uStall.value, hearth = new THREE.Vector4(flame.x, flame.y + 1.15, flame.z, 0), found = new Set<number>();
  const within = (p: V3) => { let best = -1, least = 1.7; opens.forEach((o, i) => { const d = Math.hypot(o.at.x - p.x, o.at.z - p.z); if (!o.open && d < least && Math.abs(o.at.y - p.y) < 1.5) { least = d; best = i; } }); return best; };
  return {
    group, live, found,
    update(t, dt, camera, viewH, eve) {
      const far = camera.position.distanceTo(middle), on = smoothstep(1.25, 1.95, eve);
      live.visible = far < 2200;
      // (the one glow there is for what stands round a lamp: the fire's here, the tea stall's everywhere else)
      const mine = far < 260;
      uStall.value = mine ? hearth : stall;
      if (!live.visible) return;
      uOn.value = on;
      uTime.value = t % 3600;
      uFire.value = on * (0.9 + 0.07 * Math.sin(t * 9.1) + 0.06 * Math.sin(t * 23.7 + 1) + 0.07 * Math.sin(t * 3.3));
      hearth.w = 2.6 * uFire.value;
      uScale.value = viewH / (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2));
      wicks.uniforms.uScale.value = uScale.value; wicks.uniforms.uTime.value = uTime.value; wicks.uniforms.uK.value = on;
      shine.visible = on > 0.002;
      skin.visible = mine;
      wires.visible = far < 110;
      for (const o of opens) if (o.open && o.k < 1) { o.k = Math.min(1, o.k + dt / 0.9); pose(o); }
    },
    reach: (p) => within(p) >= 0,
    open(p) {
      const i = within(p);
      if (i < 0) return null;
      opens[i].open = true;
      found.add(i);
      return `${INSIDE[i][0]}. ${INSIDE[i][1]}  ·  ${found.size === INSIDE.length ? 'that was the last of the five' : `${found.size} of ${INSIDE.length}`}`;
    },
  };
}
