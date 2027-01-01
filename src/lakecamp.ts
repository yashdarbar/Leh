import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import type { Layout } from './layout';
import type { Terrain } from './terrain';
import { WHEELS, type Colliders } from './colliders';
import { Merge, NIGHT_SPOTS, type Flags } from './kit';
import { K } from './buildmat';
import { mulberry32 } from './noise';
import { noiseTexture } from './noisetex';
import { atNight } from './daytime';
import { tentGeometry } from './camp';
import type { Steps } from './breath';

// The tent camps at Spangmik, on the slope above the shore of Pangong Tso, as they stand there every summer: rows of
// cottage tents that face the lake. Each has a room of ochre canvas, and over it on a steel frame, not touching it, a white
// fly with rounded shoulders, which comes down in front in two gathered curtains and makes a porch. Each stands level on
// its own low terrace of stones, with a step or two up to it. Beside them a bigger one to eat in, the cook's bell tent,
// and a patch of coloured dome tents for those who brought their own.
//
// Where they stand is known before the stones and shrubs are dealt out (`taken`), what they are is built after it all.

const { clamp, lerp, smoothstep } = THREE.MathUtils;
const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

/** the kinds of cottage. H, E, R: half as wide as the fly is, how high its edge hangs, how high its ridge is; w: half the
 *  room's width; the steel bows from front to back; where the room starts and ends; the doorway's half width and height */
const SLEEP = { H: 2.12, E: 1.66, R: 3.42, w: 1.72, bows: [3.2, 1.62, -0.88, -3.4], front: 1.6, back: -3.3, door: 0.5, high: 1.95, x: 2.5, z: [-3.85, 3.8] };
const DINE = { H: 3.25, E: 1.9, R: 4.15, w: 2.8, bows: [5, 3.3, 0.65, -2, -4.7], front: 3.28, back: -4.6, door: 1.05, high: 2.15, x: 3.65, z: [-5.15, 5.6] };
type Shape = typeof SLEEP;

const FLY = 0xebe8e0, HEM = 0xd9d5ca, CANVAS = 0xb5a27a, SEAM = 0x85734f, SKIRT = 0xd3c3b0, LINER = 0xc4bda8, NET = 0x4d4636, STEEL = 0x35373a, ROPE = 0xd8d2c0, PEG = 0x6f7276;
const DUST = new THREE.Color(0xb39a7a);
const BLANKETS = [0x7a2b2b, 0x2f4d78, 0x3d6247, 0x8a5a2a, 0x5b3560];
const DOMES = [[0xd9633a, 0xa8452a, 0x6e3020], [0x3f78c4, 0x2a5290, 0x1f3a66], [0xe0b03c, 0xb08022, 0x6b5020], [0x4f8a5a, 0x35633f, 0x25452c], [0xc8c4b8, 0x8f8c84, 0x55534e], [0xb8443c, 0x842e2a, 0x552020]];

interface Place { kind: 'sleep' | 'dine' | 'bell' | 'dome'; x: number; z: number; ry: number; w: number; d: number; k: number }
export interface LakeCamps { places: Place[]; poles: { x: number; z: number }[]; taken: (x: number, z: number, r: number) => boolean }

/** where they stand: m along the road from its end, off it on the side of the land */
export function planLakeCamps(L: Layout, T: Terrain): LakeCamps {
  const rnd = mulberry32(2611), land = L.riverSide, p = [0, 0, 0, 0, 0], places: Place[] = [], poles: { x: number; z: number }[] = [];
  const at = (m: number, off: number) => { L.road.at(L.road.length + m, p); return { x: p[0] - p[4] * land * off, z: p[2] + p[3] * land * off, ry: Math.atan2(p[4] * land, -p[3] * land) }; };
  const put = (kind: Place['kind'], m: number, off: number, w: number, d: number, turn: number) => {
    const q = at(m, off);
    // (never on a road or in its cutting)
    if (T.offCut(q.x, q.z) < Math.max(w, d) / 2 + 1.5) return;
    places.push({ kind, x: q.x, z: q.z, ry: q.ry + turn, w, d, k: places.length });
  };
  const sleep = (m: number, off: number) => put('sleep', m, off, SLEEP.x * 2, SLEEP.z[1] - SLEEP.z[0], (rnd() - 0.5) * 0.05);
  // the camp between the trail and the road up the Indus: two rows, those behind looking out between those in front
  for (let i = 0; i < 8; i++) if (i !== 3 && i !== 4) sleep(-64 + i * 7.3, 25 + (rnd() - 0.5) * 0.5);
  put('dine', -38.45, 25.6, DINE.x * 2, DINE.z[1] - DINE.z[0], 0);
  for (let i = 0; i < 6; i++) if (i !== 3) sleep(-60.3 + i * 7.3, 40);
    // the one before the trail: a row, the cook's tent, and the domes
  put('bell', -147.5, 38.5, 5.4, 5.4, -0.3);
  for (let i = 0; i < 6; i++) sleep(-138 + i * 7.3, 25.5 + (rnd() - 0.5) * 0.5);
  for (const [m, off] of [[-151, 17], [-157.5, 21.5], [-150.5, 26], [-165, 16.5], [-164, 26.5], [-157, 32]]) put('dome', m + rnd() * 1.4, off + rnd() * 1.2, 3.6, 3.6, (rnd() - 0.5) * 1.3);
  for (const [from, to] of [[-65, -10], [-137, -108]]) for (let m = from; m <= to; m += 6.8) { const q = at(m, 12.6); if (T.offCut(q.x, q.z) > 2) poles.push(q); }
  return {
    places, poles,
    taken: (x, z, r) => {
      for (const q of places) {
        const dx = x - q.x, dz = z - q.z;
        if (Math.abs(dx) + Math.abs(dz) > 22 + r) continue;
        const c = Math.cos(q.ry), s = Math.sin(q.ry), u = dx * c - dz * s, v = dx * s + dz * c;
        // (and what lies before the door is cleared away)
        if (Math.abs(u) < q.w / 2 + 0.9 + r && v > -q.d / 2 - 0.9 - r && v < q.d / 2 + (q.kind === 'dome' ? 0.9 : 2.6) + r) return true;
      }
      return false;
    },
  };
}

// --- cloth ------------------------------------------------------------------------------------------------
/**
 * Canvas: it hangs in soft folds, lets some of the sun through where nothing is behind it (aThin), is darker on its inner
 * side, and at night glows in its own colour from the lamp inside.
 *   aCloth: across the folds and down them (m), and how deep they are;  aLamp: how much of the lamp's light it gets
 */
function clothMaterial(glow: { value: THREE.Color }) {
  const m = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uGlow = glow;
    sh.uniforms.tNoise = { value: noiseTexture() };
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec3 aCloth;\nattribute vec2 aLamp;\nvarying vec3 vCloth;\nvarying vec2 vLamp;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvCloth = aCloth;\nvLamp = aLamp;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform vec3 uGlow;\nuniform sampler2D tNoise;\nvarying vec3 vCloth;\nvarying vec2 vLamp;')
      .replace('#include <color_fragment>', `#include <color_fragment>
float hang = texture2D(tNoise, vCloth.xy * vec2(0.55, 0.09)).r, crease = texture2D(tNoise, vCloth.xy * vec2(1.7, 0.5) + 0.37).a;
{
  // the sun has bleached it here and there, the dust runs down it
  float worn = texture2D(tNoise, vCloth.xy * 0.11 + 0.6).a, run = texture2D(tNoise, vCloth.xy * vec2(1.3, 0.05) + 0.2).a;
  diffuseColor.rgb *= 0.9 + 0.16 * worn + 0.05 * crease;
  diffuseColor.rgb *= mix(vec3(1.0), vec3(0.86, 0.8, 0.71), smoothstep(0.5, 0.85, run) * 0.6);
  diffuseColor.rgb *= 1.0 + (hang - 0.5) * 0.7 * min(vCloth.z * 2.0, 1.0);
  if (!gl_FrontFacing) diffuseColor.rgb *= 0.72;
}`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
if (vCloth.z > 0.0) {
  float far = length(vViewPosition), h = (hang * 0.16 + crease * 0.035) * vCloth.z * (1.0 - smoothstep(40.0, 120.0, far));
  vec3 px = dFdx(-vViewPosition), py = dFdy(-vViewPosition), r1 = cross(py, normal), r2 = cross(normal, px);
  float det = dot(px, r1) * faceDirection;
  normal = normalize(abs(det) * normal - sign(det) * (dFdx(h) * r1 + dFdy(h) * r2));
}`)
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += diffuseColor.rgb * uGlow * vLamp.y * (gl_FrontFacing ? 1.0 : 1.9);')
      .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
#if NUM_DIR_LIGHTS > 0
{
  float through = max(-dot(normal, directionalLights[0].direction), 0.0) * vLamp.x;
  if (through > 0.0) reflectedLight.directDiffuse += diffuseColor.rgb * vec3(1.0, 0.93, 0.8) * directionalLights[0].color * (through * 0.3 * RECIPROCAL_PI)
#ifdef USE_FOG
    * ridgeSun(fogWorld()) * cloudSun(fogWorld())
#endif
    ;
}
#endif`);
  };
  m.customProgramCacheKey = () => 'lakecamp';
  return m;
}

interface Look {
  /** the way its outer side faces */
  out: THREE.Vector3;
  color: number | ((u: number, v: number, p: THREE.Vector3, c: THREE.Color) => void);
  /** how deep the folds are; across and down them (m), if not across the cloth and down it */
  fold?: number; along?: (p: THREE.Vector3) => [number, number];
  thin?: number; lamp?: (p: THREE.Vector3) => number;
}

/** pieces of cloth, each a sheet of so many squares, laid together in one mesh */
class Cloth {
  private pos: number[] = []; private nor: number[] = []; private col: number[] = []; private cloth: number[] = []; private lamp: number[] = []; private idx: number[] = [];
  at = new THREE.Matrix4();
  get tris() { return this.idx.length / 3; }

  sheet(f: (u: number, v: number) => THREE.Vector3, us: number[], vs: number[], look: Look) {
    const n = us.length, P = vs.flatMap((v) => us.map((u) => f(u, v))), N = P.map(() => V(0, 0, 0)), tri: number[] = [];
    for (let j = 1; j < vs.length; j++) for (let i = 1; i < n; i++) { const d = j * n + i, b = d - 1, a = b - n; tri.push(a, a + 1, b, b, a + 1, d); }
    const sum = V(0, 0, 0), e = V(0, 0, 0), h = V(0, 0, 0);
    for (let k = 0; k < tri.length; k += 3) {
      const [a, b, c] = [tri[k], tri[k + 1], tri[k + 2]];
      e.subVectors(P[b], P[a]).cross(h.subVectors(P[c], P[a]));
      N[a].add(e); N[b].add(e); N[c].add(e); sum.add(e);
    }
    const turn = sum.dot(look.out) < 0, base = this.pos.length / 3, c = new THREE.Color(), across = look.along ?? ((p) => [Math.abs(look.out.x) > 0.7 ? p.z : p.x, p.y]);
    P.forEach((p, k) => {
      if (typeof look.color === 'number') c.set(look.color); else look.color(us[k % n], vs[Math.floor(k / n)], p, c.setRGB(1, 1, 1));
      this.col.push(c.r, c.g, c.b);
      this.cloth.push(...across(p), look.fold ?? 0);
      this.lamp.push(look.thin ?? 0, look.lamp?.(p) ?? 0);
      this.nor.push(...N[k].multiplyScalar(turn ? -1 : 1).transformDirection(this.at).toArray());
      this.pos.push(...p.applyMatrix4(this.at).toArray());
    });
    for (let k = 0; k < tri.length; k += 3) this.idx.push(base + tri[k], base + tri[k + (turn ? 2 : 1)], base + tri[k + (turn ? 1 : 2)]);
  }

  /** something ready-made: a tent (camp.ts) in its own colours, or a thing in one */
  add(g: THREE.BufferGeometry, fold: number, thin: number, lamp: (y: number) => number, hex?: number) {
    const { position: P, normal: N, color: C } = g.attributes, base = this.pos.length / 3, p = V(0, 0, 0), c = new THREE.Color(hex);
    for (let k = 0; k < P.count; k++) {
      p.fromBufferAttribute(P, k);
      this.cloth.push(p.x + p.z, p.y, fold); this.lamp.push(thin, lamp(p.y)); if (hex === undefined) c.fromBufferAttribute(C as THREE.BufferAttribute, k); this.col.push(c.r, c.g, c.b);
      this.pos.push(...p.applyMatrix4(this.at).toArray());
      this.nor.push(...p.fromBufferAttribute(N, k).transformDirection(this.at).toArray());
    }
    if (g.index) for (const k of g.index.array) this.idx.push(base + k); else for (let k = 0; k < P.count; k++) this.idx.push(base + k);
  }

  build(material: THREE.Material, shadows: boolean) {
    const g = new THREE.BufferGeometry();
    for (const [name, a, n] of [['position', this.pos, 3], ['normal', this.nor, 3], ['color', this.col, 3], ['aCloth', this.cloth, 3], ['aLamp', this.lamp, 2]] as const) g.setAttribute(name, new THREE.Float32BufferAttribute(a, n));
    g.setIndex(this.idx);
    g.computeBoundingSphere();
    const m = new THREE.Mesh(g, material);
    m.castShadow = shadows; m.receiveShadow = true; m.matrixAutoUpdate = false;
    return m;
  }
}

const steps = (a: number, b: number, n: number) => Array.from({ length: n + 1 }, (_, i) => lerp(a, b, i / n));

export function* buildLakeCamps(plan: LakeCamps, T: Terrain, colliders: Colliders, low: boolean, material: THREE.Material, flags: Flags): Steps<THREE.Group> {
  const group = new THREE.Group(), g = (x: number, z: number) => T.heightAt(x, z), { walls, seats } = colliders;
  const glow = { value: new THREE.Color(0, 0, 0) };
  atNight(glow.value, 0xffa65c, 0.34);
  const canvas = clothMaterial(glow);
  T.clearGrowth(plan.places, 14, (x, z) => plan.taken(x, z, 1.5));

  // (two meshes of each: those beyond the trail and those before it are seldom in view together)
  const first = plan.places.findIndex((q, k) => k > 0 && Math.hypot(q.x - plan.places[k - 1].x, q.z - plan.places[k - 1].z) > 60);
  for (const part of [plan.places.slice(0, first), plan.places.slice(first)]) {
    const C = new Cloth(), M = new Merge();
    for (const q of part) {
      yield;
      ({ sleep: () => cottage(C, M, q, SLEEP), dine: () => cottage(C, M, q, DINE), bell: () => bell(C, M, q), dome: () => dome(C, q) })[q.kind]();
    }
    yield;
    group.add(C.build(canvas, !low));
    const solid = M.build(material, !low);
    if (solid) group.add(solid);
  }
  // coloured flags on bamboo along the way in
  {
    const M = new Merge(), hue = [0xe0b41c, 0xc8322c, 0x6a4a9c, 0xe07a28, 0x2f8a4a];
    plan.poles.forEach(({ x, z }, k) => {
      const y = g(x, z), h = 2.7 + 0.35 * Math.sin(k * 2.7);
      M.addGeometry(rod(V(x, y - 0.3, z), V(x + 0.05 * Math.sin(k), y + h, z + 0.05 * Math.cos(k)), 0.02, 5), 0xb79a62, 0.1, K.wood);
      flags.banner(V(x + 0.05 * Math.sin(k), y + h - 0.05, z + 0.05 * Math.cos(k)), 0.62, 0.86, hue[k % 5]);
    });
    const m = M.build(material, !low);
    if (m) group.add(m);
  }
  return group;

  /** a pole, a rope: without ends, which nobody sees */
  function rod(a: THREE.Vector3, b: THREE.Vector3, r: number, sides = low ? 3 : 5, r1 = r) {
    const d = b.clone().sub(a), q = new THREE.CylinderGeometry(r1, r, d.length(), sides, 1, true);
    q.deleteAttribute('uv');
    return q.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(V(0, 1, 0), d.normalize())).translate((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2);
  }

  function cottage(C: Cloth, M: Merge, q: Place, S: Shape) {
    const rnd = mulberry32(5100 + q.k * 7), big = S === DINE, open = big || rnd() < 0.45, lit = big || open || rnd() < 0.6 ? 0.85 + rnd() * 0.3 : 0.06, worn = 0.94 + rnd() * 0.06, phase = rnd() * 6.28;
    const cos = Math.cos(q.ry), sin = Math.sin(q.ry), [zb, zf] = S.z, midZ = (zb + zf) / 2;
    /** its own x (across), z (the porch at +z), y from the terrace's top; as a place on the map (q is the terrace's middle) */
    const W = (x: number, z: number) => [q.x + x * cos + (z - midZ) * sin, q.z - x * sin + (z - midZ) * cos] as const;
    // the terrace: level with the highest ground under it
    let top = -1e9, front = 1e9, n = 0;
    for (const x of steps(-S.x, S.x, 4)) for (const z of steps(zb, zf, 8)) top = Math.max(top, g(...W(x, z)));
    top += 0.1;
    // (as many steps up to it as the ground needs where the lowest of them is)
    for (; n < 14; n++) { front = Math.min(...[-0.8, 0, 0.8].map((x) => g(...W(x, zf + 0.25 + 0.34 * n)))); if (top - front <= 0.2 * (n + 1)) break; }
    const [ox, oz] = W(0, 0);
    C.at.makeRotationY(q.ry).setPosition(ox, top, oz);
    const own = (x: number, y: number, z: number) => { const [a, b] = W(x, z); return V(a, top + y, b); };
    const pole = (a: THREE.Vector3, b: THREE.Vector3, r: number, hex = STEEL, kind: number = K.paint, sides?: number, small = false) => M.addGeometry(rod(a, b, r, sides), hex, 0, kind, small);
    const block = (hex: number, kind: number, x: number, y: number, z: number, w: number, h: number, d: number, turn = 0, shape: 'box' | 'rbox' = 'box', jitter = 0, tip = 0) => { const p = own(x, y, z); M.add(shape, hex, new THREE.Matrix4().compose(p, new THREE.Quaternion().setFromEuler(new THREE.Euler(tip, q.ry + turn, 0, 'YXZ')), V(w, h, d)), jitter, kind); };
    /** what the lamp shines on: furniture, bedding, rugs */
    const thing = (hex: number, x: number, y: number, z: number, w: number, h: number, d: number, lamp: number, turn = 0, tip = 0, round = 0) => {
      const b = round && !low ? new RoundedBoxGeometry(w, h, d, 1, round) : new THREE.BoxGeometry(w, h, d);
      C.add(b.applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(tip, turn, 0, 'YXZ')).setPosition(x, y, z)), 0, 0, () => lit * lamp, hex);
    };
    const wall = (x: number, z: number, w: number, d: number, y1 = 1e9, y0 = -1e9) => { const [a, b] = W(x, z); return walls.add(a, b, q.ry, w, d, y1 > 1e8 ? y1 : top + y1, y0 < -1e8 ? y0 : top + y0); };

    M.base = front - 0.4;
    const deep = top - Math.min(...steps(zb, zf, 6).flatMap((z) => [-S.x, S.x].map((x) => g(...W(x, z))))) + 0.3;
    block(0x9a8f80, K.stone, 0, -0.1 - deep / 2, midZ, S.x * 2, deep, zf - zb, 0, 'box', 0.05);
    M.base = -1e4;
    block(0xb7a488, K.plaster, 0, -0.06, midZ, S.x * 2 + 0.14, 0.12, zf - zb + 0.14, 0, 'box', 0.04);
    wall(0, midZ, S.x * 2 + 0.14, zf - zb + 0.14, 0);
    // the steps up to it
    const rise = top - front;
    for (let k = 1; k <= n; k++) {
      const y = -rise * (k / (n + 1)), z = zf + 0.07 + 0.34 * (k - 0.5), h = rise + y + 0.45;
      block(0x9a8f80, K.stone, 0, y - 0.05 - h / 2, z, 1.64, h, 0.342, 0, 'box', 0.05); block(0xb7a488, K.plaster, 0, y - 0.025, z + 0.01, 1.7, 0.05, 0.38, 0, 'box', 0.05);
      wall(0, z, 1.7, 0.36, y);
    }

    // --- the fly: s across from edge to edge (its ridge at 0), z along the ridge
    const curve = new THREE.CatmullRomCurve3([[0, 1], [0.04, 0.985], [0.4, 0.745], [0.78, 0.49], [0.925, 0.35], [0.985, 0.18], [1, 0]].map(([x, y]) => V(x * S.H, S.E + (S.R - S.E) * y, 0)), false, 'centripetal');
    const over = (s: number) => curve.getPointAt(Math.min(1, Math.abs(s)));
    /** how high the fly is above a place in the room */
    const roof = (x: number) => { let a = 0, b = 1; for (let k = 0; k < 18; k++) { const m = (a + b) / 2; if (curve.getPointAt(m).x < Math.abs(x)) a = m; else b = m; } return curve.getPointAt(a).y; };
    const B = S.bows, last = B.length - 1;
    const fly = (s: number, z: number) => {
      const p = over(s), i = clamp(B.findIndex((b) => z >= b - 1e-6), 1, last), w = clamp((B[i - 1] - z) / (B[i - 1] - B[i]), 0, 1), sag = Math.sin(Math.PI * w), edge = smoothstep(Math.abs(s), 0.8, 1);
      // between the bows it hangs through a little, is taken in under the shoulder, and its edge goes up in a shallow bow
      const crease = 0.012 * Math.sin(z * 5.1 + s * 9 + phase) * sag + 0.009 * Math.sin(z * 11 - s * 5 + phase * 2) * (0.3 + 0.7 * sag);
      return V(Math.sign(s) * (p.x - sag * 0.05 * smoothstep(Math.abs(s), 0.55, 1) + crease * edge), p.y - 0.055 * sag * (1 - edge) + 0.075 * sag * edge + crease * (1 - edge), z);
    };
    const zs = B.slice(1).flatMap((b, i) => steps(B[i], b, low ? 3 : big ? 6 : 5).slice(i ? 1 : 0)), ss = steps(-1, 1, low ? 14 : 24), sun = V(0, 1, 0);
    const white = (u: number, _v: number, p: THREE.Vector3, c: THREE.Color) => {
      // (grey where it lies on the steel, dusty along its edge)
      const on = Math.min(...B.map((b) => Math.abs(p.z - b)));
      c.set(FLY).multiplyScalar(worn * (1 - 0.1 * (1 - smoothstep(on, 0.05, 0.4)))).lerp(DUST, 0.16 * smoothstep(Math.abs(u), 0.72, 1));
    };
    const shine = (p: THREE.Vector3) => lit * 0.2 * smoothstep(p.y, 0.4, 1.8);
    C.sheet(fly, ss, zs, { out: sun, color: white, fold: 0.3, along: (p) => [p.z * 0.6, p.x], thin: 1, lamp: shine });

    // its front: a broad hem that follows the roof, and from the shoulders down to the terrace a gathered curtain on each side.
    // a from the ridge (0) over the shoulder (0.56) to the foot (1); b from the outer edge in
    const foot = (a: number) => { const k = (a - 0.56) / 0.44, p = over(0.86); return V(lerp(p.x, S.H - 0.1, Math.sin(k * 1.57)) + 0.07 * smoothstep(k, 0.75, 1), p.y * (1 - k) + 0.02, 0); };
    const rim = (a: number) => (a < 0.56 ? over((a / 0.56) * 0.86) : foot(a));
    const wide = (a: number) => (big ? 1.2 : 1) * (a < 0.56 ? lerp(0.17, 0.62, smoothstep(a, 0.1, 0.6) ** 1.5) : lerp(0.62, 0.2, smoothstep(a, 0.5, 0.86)) + 0.09 * smoothstep(a, 0.86, 1));
    const hem = (side: number, z0: number, face: number) => C.sheet((a, b) => {
      const p = rim(a), t = rim(Math.min(1, a + 0.09)).sub(rim(Math.max(0, a - 0.09))).normalize(), k = wide(a) * b, hang = smoothstep(a, 0.4, 0.75);
      return V(side * (p.x + t.y * k * (1 - 0.35 * hang) - 0.12 * k * hang), p.y - t.x * k, z0 + face * (0.012 + hang * 0.035 * Math.sin(b * 11 + side + phase) + 0.05 * hang * b));
    }, steps(0, 1, low ? 10 : 18), low ? [0, 0.5, 1] : [0, 0.25, 0.5, 0.75, 1], { out: V(0, 0, face), color: (a, b, p, c) => { c.set(b < 0.99 ? FLY : HEM).multiplyScalar(worn * 0.97).lerp(DUST, 0.45 * (1 - smoothstep(p.y, 0, 0.35)) + 0.1 * a); }, fold: 0.36, thin: 0.8, lamp: shine });
    for (const side of [-1, 1]) hem(side, B[0], 1);
    // and down each side, at every bow, a strap of the same cloth (round the corner in front and behind)
    for (const side of [-1, 1]) B.forEach((b, i) => {
      const lead = i === 0 ? -1 : i === last ? 1 : 0, half = i === 0 || i === last ? 0.24 : 0.17;
      C.sheet((u, v) => { const y = (S.E + 0.12) * (1 - v), w = half * (1 + 0.9 * (1 - v) ** 3 + 0.35 * v ** 4) * (1 - 0.28 * Math.sin(Math.PI * v)); return V(side * (S.H - 0.03 - 0.07 * smoothstep(v, 0, 0.6) + 0.07 * v ** 4 + 0.022 * Math.sin(u * 5 + i + phase)), y + 0.02, b + lead * w + u * w); },
        low ? [-1, 0, 1] : [-1, -0.5, 0, 0.5, 1], steps(0, 1, low ? 3 : 6), { out: V(side, 0, 0), color: (_u, _v, p, c) => { c.set(FLY).multiplyScalar(worn * 0.98).lerp(DUST, 0.45 * (1 - smoothstep(p.y, 0, 0.35))); }, fold: 0.26, thin: 0.8, lamp: shine });
    });

    // --- the room: panels of canvas sewn together, a pale skirt round its foot
    const h1 = roof(S.w) - 0.12, warm = (p: THREE.Vector3) => lit * (0.5 + 0.75 * Math.exp(-((p.y - 1.45) ** 2) * 1.1));
    /** (in the shade of the fly near the top) */
    const ochre = (seam: boolean, shade: number) => (_u: number, _v: number, p: THREE.Vector3, c: THREE.Color) => { c.set(seam ? SEAM : CANVAS).multiplyScalar(worn * (shade < 1 ? 1 : 1.18) * lerp(1, 0.8, shade * smoothstep(p.y, 0.9, 2.2))).lerp(DUST, 0.25 * (1 - smoothstep(p.y, 0.25, 0.7))); };
    const pale = (_u: number, _v: number, p: THREE.Vector3, c: THREE.Color) => { c.set(SKIRT).lerp(DUST, 0.75 * (1 - smoothstep(p.y, 0, 0.2))); };
    const TAPE = 0.02, panels = Math.round((S.front - S.back) / 1.24), pw = (S.front - S.back) / panels;
    const room = (f: (u: number, y: number) => THREE.Vector3, from: number, to: number, high: (u: number) => number, out: THREE.Vector3, cuts: number, shade: number, foot = true) => {
      const wide = (to - from) / cuts, rows = low ? 3 : 5;
      for (let k = 0; k < cuts; k++) {
        const a = from + k * wide, bulge = (u: number) => Math.sin(Math.PI * clamp((u - a) / wide, 0, 1));
        const face = (u: number, v: number) => { const y = lerp(foot ? 0.24 : 0, high(u), v); return f(u, y).addScaledVector(out, 0.045 * bulge(u) * Math.sin(Math.PI * v)); };
        C.sheet(face, steps(a + (k ? TAPE : 0), a + wide - TAPE, low ? 2 : 4), steps(0, 1, rows), { out, color: ochre(false, shade), fold: 0.24, thin: 0.25, lamp: warm });
        C.sheet(face, [a + wide - TAPE, a + wide + TAPE * (k < cuts - 1 ? 1 : 0)], steps(0, 1, rows), { out, color: ochre(true, shade), lamp: warm });
        if (foot) C.sheet((u, v) => f(u, v * 0.24).addScaledVector(out, 0.012), [a, a + wide], [0, 0.5, 1], { out, color: pale, lamp: (p) => 0.35 * warm(p) });
      }
    };
    for (const side of [-1, 1]) {
      const out = V(side, 0, 0);
      room((u, y) => V(side * S.w, y, u), S.back, S.front, () => h1, out, panels, 1);
      // a net window in some of the panels, its flap rolled up over it and tied
      for (let k = 0; k < panels; k++) if (k % 2 === (big ? k % 2 : 1)) {
        const z = S.back + (k + 0.5) * pw, x = side * (S.w + 0.05);
        C.sheet((u, v) => V(x, lerp(1.12, 1.62, v), z + u * 0.36), [-1, 1], [0, 1], { out, color: NET, lamp: () => lit * 3 });
        for (const [u0, u1, v0, v1] of [[-0.42, -0.35, 1.06, 1.68], [0.35, 0.42, 1.06, 1.68], [-0.42, 0.42, 1.06, 1.13]]) C.sheet((u, v) => V(x + side * 0.012, v, z + u), [u0, u1], [v0, v1], { out, color: SEAM, lamp: warm });
        C.sheet((u, v) => V(x + side * (0.05 * Math.sin(v * Math.PI)), 1.66 + 0.09 * -Math.cos(v * Math.PI), z + u * 0.44), low ? [-1, 1] : [-1, -0.5, 0, 0.5, 1], [0, 0.33, 0.67, 1], { out, color: CANVAS, fold: 0.5, lamp: warm });
      }
    }
    room((u, y) => V(u, y, S.back), -S.w, S.w, (u) => roof(u) - 0.12, V(0, 0, -1), big ? 5 : 3, 0.6);
    const D = S.door, plain = (u: number) => roof(u) - 0.12, ahead = V(0, 0, 1);
    room((u, y) => V(u, y, S.front), -S.w, -D, plain, ahead, big ? 2 : 1, 1);
    room((u, y) => V(u, y, S.front), D, S.w, plain, ahead, big ? 2 : 1, 1);
    C.sheet((u, v) => V(u, lerp(S.high, plain(u), v), S.front), steps(-D, D, low ? 2 : 6), [0, 0.5, 1], { out: ahead, color: ochre(false, 1), fold: 0.3, thin: 0.2, lamp: warm });
    // its ceiling, which is also what you see from the porch up under the fly
    C.sheet((u, z) => V(u * S.w, plain(u * S.w), z), steps(-1, 1, 8), [S.back, S.front], { out: sun, color: LINER, thin: 0.6, lamp: () => lit * 0.5 });
    const flap = (side: number, x0: (v: number) => number, x1: (v: number) => number, deep: number, thin: number) => C.sheet((u, v) => V(side * lerp(x0(v), x1(v), u), lerp(S.high + 0.03, 0.03, v), S.front + 0.035 + deep * (0.5 + 0.5 * Math.sin(u * 9 + phase + v * 0.8))),
      steps(0, 1, low ? 4 : 8), steps(0, 1, low ? 4 : 7), { out: ahead, color: (_u, _v, p, c) => { ochre(false, 0.8)(0, 0, p, c); c.multiplyScalar(1.08).lerp(DUST, 0.3 * (1 - smoothstep(p.y, 0, 0.3))); }, fold: 0.5, thin, lamp: warm });
    if (open) {
      // the door is tied back on both sides
      const tied = (v: number) => D + 0.04 - (big ? 0.8 : 0.42) * (v < 0.52 ? 1 - 0.66 * smoothstep(v, 0.05, 0.52) : lerp(0.34, 0.5, smoothstep(v, 0.52, 1)));
      for (const side of [-1, 1]) { flap(side, tied, () => D + 0.06, 0.05, 0.5); thing(SKIRT, side * (D + (big ? -0.12 : -0.05)), S.high * 0.48, S.front + 0.07, big ? 0.34 : 0.2, 0.05, 0.1, 0.8); }
    } else {
      for (const side of [-1, 1]) flap(side, () => 0, () => D + 0.06, 0.012, 0.25);
      C.sheet((u, v) => V(u * 0.016, lerp(S.high, 0.05, v), S.front + 0.055), [-1, 1], [0, 1], { out: ahead, color: SEAM, lamp: warm });
    }

    // --- the steel it hangs on, and the ropes that hold it
    const bent = [0, 0.4, 0.74, 0.9].map((s) => over(s).multiplyScalar(0.985)), leg = S.H - 0.13;
    B.forEach((b, i) => {
      for (const side of [-1, 1]) {
        const at = (p: THREE.Vector3) => own(side * p.x, p.y - 0.035, b - (i ? 0 : 0.05));
        if (i < 2 || i === last) for (let k = 1; k < bent.length; k++) pole(at(bent[k - 1]), at(bent[k]), 0.021);
        pole(own(side * leg, 0, b - (i ? 0 : 0.05)), own(side * leg, bent[3].y, b - (i ? 0 : 0.05)), 0.021);
        // a rope from the shoulder to a peg beyond the terrace
        const out = S.x + 0.75 + 0.15 * Math.sin(i * 3 + phase), z = b + (i === 0 ? 0.5 : i === last ? -0.5 : 0), [px, pz] = W(side * out, z), peg = V(px, g(px, pz), pz);
        pole(own(side * (S.H + 0.01), S.E + 0.1, b), peg.clone().setY(peg.y + 0.06), 0.007, ROPE, K.cloth, 3, true);
        pole(peg.clone().setY(peg.y - 0.1), peg.clone().setY(peg.y + 0.13), 0.012, PEG, K.tin, 4, true);
      }
    });
    for (const side of [-1, 1]) for (const k of [0, 1, 3]) if (k || side > 0) { const x = side * (bent[k].x - (k === 3 ? 0.09 : 0)), y = bent[k].y - (k === 3 ? 0.1 : 0.12); pole(own(x, y, B[0]), own(x, y, k === 3 ? B[last] : S.front), 0.018); }

    // --- those on foot: the canvas stops them, the doorway does not
    const thick = 0.12, long = S.front - S.back, mid = (S.front + S.back) / 2;
    for (const side of [-1, 1]) { wall(side * S.w, mid, thick, long); wall(side * (S.w + D) / 2, S.front, S.w - D, thick); }
    wall(0, S.back, S.w * 2, thick);
    if (!open) wall(0, S.front, D * 2, thick);
    // (and what drives is kept off the whole terrace)
    for (const z of steps(zb + S.x - 0.35, zf - S.x + 0.35, big ? 3 : 2)) colliders.later(...W(0, z), S.x + 0.15, WHEELS);

    // --- what is in it
    const cloth = BLANKETS[Math.floor(rnd() * BLANKETS.length)];
    thing(0x8c4a36, 0, 0.022, S.front + 0.4, D * 1.7, 0.024, 0.5, 0.3);
    // (coir matting over the porch's floor, in the shade close to the room)
    C.sheet((u, v) => V(u * (S.w + 0.05), 0.012, lerp(S.front, B[0] - 0.12, v)), [-1, 0, 1], [0, 0.3, 1], { out: sun, color: (u, v, _p, c) => { c.set(0xc99f6c).multiplyScalar(0.72 + 0.28 * Math.min(1, v * 2) - 0.05 * Math.abs(u)); }, lamp: () => lit * 0.25 });
    if (open) thing(0x9a5a4c, 0, 0.008, mid, S.w * 2 - 0.1, 0.016, long - 0.1, 0.8);
    const seat = (x: number, z: number, turn: number, hex: number) => {
      const c = Math.cos(turn), s = Math.sin(turn), part = (u: number, y: number, v: number, w: number, h: number, d: number, tip = 0) => thing(hex, x + u * c + v * s, y, z - u * s + v * c, w, h, d, big ? 0.7 : 0.4, turn, tip);
      part(0, 0.42, 0, 0.46, 0.035, 0.44); part(0, 0.7, -0.24, 0.44, 0.5, 0.03, -0.2);
      for (const u of [-0.24, 0.24]) { part(u, 0.62, -0.02, 0.045, 0.03, 0.44); for (const v of [-0.2, 0.19]) part(u, v < 0 ? 0.21 : 0.31, v, 0.04, v < 0 ? 0.42 : 0.62, 0.04); }
      wall(x, z, 0.5, 0.5, 0.75);
      const [a, b] = W(x, z);
      seats.add(a, top + 0.44, b, { face: q.ry + turn });
    };
    const drum = (x: number, z: number, r: number, h: number, y: number, hex: number, r1 = r) => C.add(new THREE.CylinderGeometry(r1, r, h, low ? 6 : 12).translate(x, y + h / 2, z), 0, 0, () => lit * 0.45, hex);
    if (big) {
      // three long tables, and chairs
      for (const x of [-1.75, 0, 1.75]) { const z = mid - 0.6; thing(0xe9e4d8, x, 0.62, z, 0.82, 0.26, 4.6, 0.75); thing(0x9b3a2e, x, 0.752, z, 0.26, 0.012, 4.62, 0.8); for (const v of [-2, 0, 2]) for (const u of [-0.32, 0.32]) thing(0x8a6844, x + u, 0.25, z + v, 0.05, 0.5, 0.05, 0.6); wall(x, z, 0.8, 4.6, 0.78); }
      for (const x of [-1.05, 0.7]) for (const z of steps(mid - 2.4, mid + 1.2, 3)) seat(x, z, x < 0 ? -1.57 : 1.57, 0xb8b2a4);
    } else {
      if (open) {
        // a bed with its pillow, and a trunk beside it
        const x = -S.w + 0.98, z = S.back + 1.35;
        thing(0x7d6042, x, 0.2, z, 1.62, 0.3, 2.06, 0.6); thing(0xe6e0d2, x, 0.43, z, 1.56, 0.2, 2, 0.75, 0, 0, 0.06); thing(cloth, x, 0.45, z + 0.32, 1.6, 0.22, 1.4, 1, 0, 0, 0.07);
        for (const u of [-0.38, 0.38]) thing(0xf0ece2, x + u, 0.58, z - 0.72, 0.62, 0.14, 0.4, 0.8, 0, 0, 0.06);
        thing(0x5f6e4a, S.w - 0.5, 0.2, S.back + 0.55, 0.8, 0.4, 0.5, 0.7); wall(x, z, 1.62, 2.06, 0.62); wall(S.w - 0.5, S.back + 0.55, 0.8, 0.5, 0.6);
      }
      // on the porch two chairs and a small table between them, looking out over the lake
      const x = rnd() < 0.5 ? -1 : 1, z = S.front + 0.72;
      seat(x * 1.5, z, -x * 0.15, 0xa78a60); seat(x * 0.62, z + 0.02, x * 0.1, 0xa78a60);
      drum(x * 1.06, z + 0.1, 0.03, 0.42, 0, STEEL); drum(x * 1.06, z + 0.1, 0.19, 0.03, 0.42, 0x8a6844);
      drum(x * 1.02, z + 0.1, 0.055, 0.15, 0.45, 0x9fa4a8, 0.035); for (const u of [0.1, -0.06]) drum(x * 1.06 + u, z + (u > 0 ? 0.05 : 0.2), 0.026, 0.06, 0.45, 0xe9e4d8, 0.032);
    }
    // a lantern under the porch's ridge, and the light it throws on the terrace
    const hang = own(0, S.R - 0.75, (S.front + B[0]) / 2), part = (y: number, w: number, h: number) => M.addGeometry(new THREE.BoxGeometry(w, h, w).deleteAttribute('uv').rotateY(q.ry).translate(hang.x, hang.y + y, hang.z), STEEL, 0, K.paint, true);
    pole(hang.clone(), own(0, S.R - 0.1, (S.front + B[0]) / 2), 0.006, STEEL, K.paint, 3, true);
    part(-0.1, 0.17, 0.03); part(0.1, 0.17, 0.03); part(0.135, 0.09, 0.04); part(0, 0.11, 0.17);
    if (lit > 0.5) {
      NIGHT_SPOTS.lanterns.push(hang.x, hang.y, hang.z, q.ry);
      const cu = low ? 4 : 6, cv = low ? 2 : 4, pool = (i: number, j: number) => { const u = lerp(-S.x, S.x, i / cu), v = lerp(S.front, zf, j / cv), p = own(u, 0.03, v); return [p.x, p.y, p.z, 0.62 / (1 + (u * u + (v - (S.front + B[0]) / 2) ** 2) * 0.55)]; };
      for (let j = 0; j < cv; j++) for (let i = 0; i < cu; i++) for (const [a, b] of [[0, 0], [0, 1], [1, 0], [1, 0], [0, 1], [1, 1]]) NIGHT_SPOTS.pools.push(...pool(i + a, j + b));
    }
  }

  /** the cook's: round, one pole in the middle, cotton gone grey, held by a ring of ropes */
  function bell(C: Cloth, M: Merge, q: Place) {
    const R = 2.25, WALL = 0.75, H = 3.1, n = low ? 12 : 16;
    let top = -1e9, lo = 1e9;
    for (let a = 0; a < 8; a++) for (const r of [0, R]) { const y = g(q.x + Math.cos(a * 0.785) * r, q.z + Math.sin(a * 0.785) * r); top = Math.max(top, y); lo = Math.min(lo, y); }
    const y0 = lerp(lo, top, 0.6);
    C.at.makeRotationY(q.ry).setPosition(q.x, y0, q.z);
    const at = (a: number, r: number, y: number) => V(Math.sin(a) * r, y, Math.cos(a) * r), foot = (a: number) => g(q.x + Math.sin(a + q.ry) * R, q.z + Math.cos(a + q.ry) * R) - y0 - 0.04, grey = (_u: number, _v: number, p: THREE.Vector3, c: THREE.Color) => { c.set(0xd9d4c6).lerp(DUST, 0.55 * (1 - smoothstep(p.y, 0, 0.8))); };
    const lamp = (p: THREE.Vector3) => 0.55 * smoothstep(p.y, 0, 1.5), way = (p: THREE.Vector3): [number, number] => [Math.atan2(p.x, p.z) * R, p.y];
    // (between its seams the cloth draws in: scalloped all round)
    const ring = steps(0, 1, n * 2), dip = (u: number) => 1 - 0.035 * Math.abs(Math.sin(u * n * Math.PI));
    for (const [from, to] of [[0, 0.5], [0.5, 1]]) {
      const us = ring.filter((u) => u >= from && u <= to), out = V(from ? -1 : 1, 0.3, 0).applyAxisAngle(V(0, 1, 0), 0);
      C.sheet((u, v) => at(u * 6.2832, lerp(R * 1.04, 0.07, v) * dip(u) * (1 - 0.1 * Math.sin(Math.PI * v)), lerp(WALL - 0.08, H, v)), us, steps(0, 1, 7), { out, color: grey, fold: 0.2, thin: 0.9, along: way, lamp });
      C.sheet((u, v) => at(u * 6.2832, R * dip(u) + 0.05 * v, lerp(WALL, foot(u * 6.2832), v)), us, [0, 0.5, 1], { out: V(out.x, 0, 0), color: grey, fold: 0.25, thin: 0.5, along: way, lamp });
    }
    // the door, a dark gap between its two halves
    C.sheet((u, v) => at(u * lerp(0.03, 0.13, v), (lerp(R * 1.04, 0.07, lerp(0.42, 0, v))) * (1 - 0.1 * Math.sin(Math.PI * lerp(0.42, 0, v))) + 0.03, lerp(lerp(WALL - 0.08, H, 0.42), WALL - 0.08, v)), [-1, 1], [0, 1], { out: V(0, 0, 1), color: 0x7c725c, lamp: () => 2.4 });
    C.sheet((u, v) => at(u * 0.13, R + 0.02 + 0.05 * v, lerp(WALL, foot(0), v)), [-1, 1], [0, 1], { out: V(0, 0, 1), color: 0x7c725c, lamp: () => 2 });
    const P = (a: number, r: number) => V(q.x + Math.sin(a) * r, 0, q.z + Math.cos(a) * r);
    for (let k = 0; k < 8; k++) {
      const a = (k + 0.5) * 0.7854 + q.ry, foot = P(a, R + 1.35), eave = P(a, R * 1.03).setY(y0 + WALL);
      foot.y = g(foot.x, foot.z);
      M.addGeometry(rod(eave, foot.clone().setY(foot.y + 0.06), 0.007, 3), ROPE, 0, K.cloth, true);
      M.addGeometry(rod(foot.clone().setY(foot.y - 0.1), foot.clone().setY(foot.y + 0.12), 0.013, 4), PEG, 0, K.tin, true);
    }
    M.addGeometry(rod(V(q.x, y0 + H - 0.15, q.z), V(q.x, y0 + H + 0.22, q.z), 0.03, 5), 0x7d6242, 0, K.wood);
    colliders.later(q.x, q.z, R + 0.1);
  }

  /** a mountain tent in one of the colours they come in */
  function dome(C: Cloth, q: Place) {
    const [fly, hem, sleeve] = DOMES[q.k % DOMES.length], { cloth, gear } = tentGeometry({ fly, hem, sleeve }, low ? 0.35 : 0.55);
    // (flat on the ground, as that leans)
    const e = 1.1, up = V(g(q.x - e, q.z) - g(q.x + e, q.z), 2 * e, g(q.x, q.z - e) - g(q.x, q.z + e)).normalize();
    C.at.makeRotationFromQuaternion(new THREE.Quaternion().setFromUnitVectors(V(0, 1, 0), up).multiply(new THREE.Quaternion().setFromAxisAngle(V(0, 1, 0), q.ry))).setPosition(q.x, g(q.x, q.z), q.z);
    const lit = q.k % 3 ? 1.3 : 0.05;
    C.add(cloth, 0.12, 0.6, (y) => lit * smoothstep(y, -0.3, 0.9));
    C.add(gear, 0, 0, () => 0);
    colliders.later(q.x, q.z, 1.35);
  }
}
