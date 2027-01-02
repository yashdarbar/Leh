// The fire in camp (camp.ts): a ring of stones, five logs leaning together in it, and a pile of spare ones beside it. Hold F
// near it and it catches; it burns down by itself, and every log you put on makes it higher again. While you sleep it burns
// down to its embers, and those last until morning.
//
// It has no lamp of its own (one more of those would cost every surface in the game something, lit or not): its light is told to
// all of them (fireAt in light.ts), as the light of a firework is.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { atTimes } from './daytime';
import { fireAt } from './light';
import { flameSheets, smokeSheet, sparkPoints } from './flames';
import { mulberry32 } from './noise';

const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const { clamp, lerp, smoothstep } = THREE.MathUtils;

/** the ring's middle line, and what nobody walks through (m, from the middle of it) */
const RING = 0.37;
export const FIRE_ROUND = 0.47;
/** from the middle of the fire to the middle of the pile of wood (m, along its own x) */
export const PILE = 0.86;
/** logs in the fire when it is laid, and spare ones beside it */
const LAID = 5, SPARE = 8;
/** how long you hold F until it burns, how long until its flames are full (s) */
const CATCH = 2.2, RISE = 11;
/** what a log is worth, laid and put on later; all five of the first ones last a bit over five minutes. And no more goes on at once than this */
const WORTH = 0.2, MORE = 0.4, BURNS = 1 / 320, FULL = 1.25;
/** asleep, the whole night goes by in a few seconds */
const NIGHTLY = 1 / 4.5;
/** the way of a log from your hands into the fire (s) */
const THROW = 0.5;

interface Log {
  /** in the pile, on its way, or in the fire */
  in: 'pile' | 'air' | 'fire';
  /** which way it lies in the fire (rad), and how steep when it is fresh */
  way: number; lean: number;
  /** how thick, how long (m) */
  r: number; long: number;
  worth: number;
  /** how black it is (0..1); how much of it has burned (0..1, then on to 2: the last of it falls to ash) */
  char: number; gone: number;
  /** how long it has been in the air (s) */
  t: number;
}

/** stones round it, soot on their inner side, and the ash in the middle */
function ringGeometry() {
  const rnd = mulberry32(77), all: THREE.BufferGeometry[] = [], c = new THREE.Color(), v = V(0, 0, 0);
  const colour = (g: THREE.BufferGeometry, fn: (p: THREE.Vector3) => void) => {
    const q = g.index ? g.toNonIndexed() : g, p = q.attributes.position, col = new Float32Array(p.count * 3);
    q.computeVertexNormals();
    q.deleteAttribute('uv');
    for (let i = 0; i < p.count; i++) { fn(v.fromBufferAttribute(p, i)); col.set([c.r, c.g, c.b], i * 3); }
    q.setAttribute('color', new THREE.BufferAttribute(col, 3));
    all.push(q);
  };
  const n = 10;
  for (let k = 0; k < n; k++) {
    const a = ((k + 0.3 * rnd()) / n) * Math.PI * 2, w = 0.105 + 0.035 * rnd(), h = 0.075 + 0.035 * rnd(), d = 0.085 + 0.03 * rnd(), hue = [0x8d8377, 0x7b746d, 0x9a8a78, 0x6f6a66][Math.floor(rnd() * 4)];
    const g = new THREE.IcosahedronGeometry(1, 1), p = g.attributes.position, bump = [rnd() * 6, rnd() * 6, rnd() * 6];
    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i);
      const q = 1 + 0.13 * Math.sin(v.x * 3.1 + bump[0]) * Math.sin(v.y * 2.7 + bump[1]) + 0.1 * Math.sin(v.z * 4.3 + bump[2]);
      p.setXYZ(i, v.x * q, v.y * q, v.z * q);
    }
    g.scale(w, h, d).rotateY(rnd() * 0.6 - 0.3 - a + Math.PI / 2).translate(Math.cos(a) * RING, h * 0.55, Math.sin(a) * RING);
    colour(g, (at) => { const r = Math.hypot(at.x, at.z); c.set(hue).multiplyScalar(lerp(0.3, 1, smoothstep(r, RING - 0.07, RING + 0.03)) * lerp(0.8, 1, smoothstep(at.y, 0, 0.05))); });
  }
  // (the ash lies a little higher in the middle, and goes under the stones)
  const rings = [0, 0.4, 0.75, 1], pos: number[] = [];
  const at = (r: number, k: number) => { const a = (k / 18) * Math.PI * 2; return [Math.cos(a) * r * RING, 0.045 * (1 - r * r) - 0.012 + 0.006 * Math.sin(a * 5 + r * 9), Math.sin(a) * r * RING]; };
  for (let r = 1; r < rings.length; r++) for (let k = 0; k < 18; k++) {
    const [a, b, d, e] = [at(rings[r - 1], k), at(rings[r - 1], k + 1), at(rings[r], k), at(rings[r], k + 1)];
    if (r > 1) pos.push(...a, ...b, ...e);
    pos.push(...a, ...e, ...d);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  colour(g, (p) => { c.set(0x2b2622).lerp(new THREE.Color(0x8c857d), 0.55 * smoothstep(Math.sin(p.x * 41) * Math.sin(p.z * 37) + 0.4 * Math.sin(p.x * 90 + p.z * 70), 0.05, 0.9)); });
  return mergeGeometries(all, false)!;
}

/** one log, 1 long along y from its outer end up to the one in the middle of the fire, and 1 thick: bark, and both ends sawn */
function logGeometry() {
  const n = 8, tube = new THREE.CylinderGeometry(1, 1.12, 1, n, 5).translate(0, 0.5, 0).toNonIndexed(), p = tube.attributes.position, nor = tube.attributes.normal, col: number[] = [], c = new THREE.Color();
  for (let i = 0; i < p.count; i++) {
    const end = Math.abs(nor.getY(i)) > 0.9, a = Math.atan2(p.getZ(i), p.getX(i));
    c.set(end ? 0xc7a272 : 0x6b5340);
    if (!end) c.multiplyScalar(0.82 + 0.3 * Math.sin(a * 3 + 1) * Math.sin(p.getY(i) * 9 + a));
    col.push(c.r, c.g, c.b);
  }
  tube.deleteAttribute('uv');
  tube.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  return tube;
}

/** what burns: black from its inner end on, and between the cracks it glows. uHot: how much */
function logMaterial(uHot: { value: number }, uTime: { value: number }) {
  const m = new THREE.MeshLambertMaterial({ vertexColors: true });
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uHot = uHot; sh.uniforms.uTime = uTime;
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float aBurn;\nvarying float vBurn;\nvarying vec3 vWood;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvBurn = aBurn;\nvWood = vec3(position.xz, position.y + float(gl_InstanceID) * 1.7);');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
uniform float uHot, uTime;
varying float vBurn;
varying vec3 vWood;
float woodHash(vec3 p) { p = fract(p * 0.1031); p += dot(p, p.zyx + 31.32); return fract((p.x + p.y) * p.z); }
float woodNoise(vec3 p) { vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(woodHash(i), woodHash(i + vec3(1, 0, 0)), f.x), mix(woodHash(i + vec3(0, 1, 0)), woodHash(i + vec3(1, 1, 0)), f.x), f.y),
    mix(mix(woodHash(i + vec3(0, 0, 1)), woodHash(i + vec3(1, 0, 1)), f.x), mix(woodHash(i + vec3(0, 1, 1)), woodHash(i + vec3(1, 1, 1)), f.x), f.y), f.z); }
float woodChar;`)
      .replace('#include <color_fragment>', `#include <color_fragment>
{
  float along = fract(vWood.z / 1.7) * 1.7; // (0 its outer end, 1 the one in the fire)
  woodChar = smoothstep(0.0, 0.3, vBurn * 1.5 - 1.2 * (1.0 - along) + 0.35 * (woodNoise(vWood * vec3(2.0, 2.0, 9.0)) - 0.5)) * step(0.001, vBurn);
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.018, 0.016, 0.015) + 0.05 * smoothstep(0.55, 0.8, woodNoise(vWood * vec3(3.0, 3.0, 22.0))), woodChar);
}`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
{
  float crack = 1.0 - smoothstep(0.02, 0.2, abs(woodNoise(vWood * vec3(2.6, 2.6, 13.0)) - 0.5));
  float breath = 0.55 + 0.75 * woodNoise(vec3(vWood.xy * 1.5, vWood.z * 4.0 - uTime * 0.6));
  totalEmissiveRadiance += vec3(1.0, 0.2, 0.025) * (uHot * woodChar * breath * (0.16 + 1.5 * crack));
}`);
  };
  m.customProgramCacheKey = () => 'firewood';
  return m;
}

/** the embers under the logs: a glow on the ash */
function emberMaterial(uniforms: { uHot: { value: number }; uTime: { value: number } }) {
  return new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
    vertexShader: 'varying vec2 vAt; void main() { vAt = position.xz; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: /* glsl */ `
      uniform float uHot, uTime;
      varying vec2 vAt;
      float hash(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
      float noise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y); }
      void main() {
        float r = length(vAt) / ${(RING * 0.8).toFixed(3)};
        float coal = smoothstep(0.42, 0.75, noise(vAt * 34.0) * 0.6 + noise(vAt * 71.0 + 9.0) * 0.4), breath = 0.6 + 0.7 * noise(vAt * 7.0 + vec2(uTime * 0.35, -uTime * 0.2));
        float k = uHot * breath * (0.12 + coal) * (1.0 - smoothstep(0.35, 1.0, r + 0.25 * (noise(vAt * 13.0) - 0.5)));
        gl_FragColor = vec4(vec3(1.0, 0.21, 0.03) * k * 1.5, 1.0);
      }`,
  });
}

/** how big a spark is in the picture: the same for every fire */
const uScale = { value: 1000 };
const smokeGrey = new THREE.Color(0xb9bcc2).multiplyScalar(0.8);
atTimes(smokeGrey, [0xb8a48c, 0.6], [0x8f7060, 0.4], [0x3c4256, 0.3], [0x1a2030, 0.35]);

export class CampFire {
  readonly group = new THREE.Group();
  /** it burns, or did: from now on wood is all it needs */
  lit = false;
  /** how far you have got lighting it (0..1) */
  kindle = 0;
  /** how high the flames are (0..1 and a bit), and how much glows under them */
  flame = 0;
  ember = 0;
  /** where it is */
  readonly at = V(0, 0, 0);
  private logs: Log[] = [];
  private wood: THREE.InstancedMesh;
  private burn: THREE.InstancedBufferAttribute;
  private uFire = { value: 0 };
  private uBig = { value: 0 };
  private uTime = { value: 0 };
  private uSpark = { value: 0 };
  private uHot = { value: 0 };
  private uSmoke = { value: 0 };
  /** sheets that are of no use while nothing burns */
  private bright = new THREE.Group();
  private since = 0;
  /** a burst of sparks when a log falls into it (0..1) */
  private burst = 0;
  /** since the logs were last put in their places (s) */
  private set = 9;
  private age = 0;

  /** few: for a phone, fewer sparks */
  constructor(plain: THREE.Material, few = false) {
    const mesh = (g: THREE.BufferGeometry, m: THREE.Material, r = 0, y = 0) => { const q = new THREE.Mesh(g, m); if (r) g.boundingSphere = new THREE.Sphere(V(0, y, 0), r); q.frustumCulled = false; return q; };
    const ring = mesh(ringGeometry(), plain);
    ring.castShadow = ring.receiveShadow = true;
    this.wood = new THREE.InstancedMesh(logGeometry(), logMaterial(this.uHot, this.uTime), LAID + SPARE);
    this.wood.castShadow = this.wood.receiveShadow = true;
    this.wood.frustumCulled = false;
    this.wood.boundingSphere = new THREE.Sphere(V(0.3, 0.4, 0), 2);
    this.burn = new THREE.InstancedBufferAttribute(new Float32Array(LAID + SPARE), 1).setUsage(THREE.DynamicDrawUsage);
    this.wood.geometry.setAttribute('aBurn', this.burn);
    const coals = mesh(new THREE.CircleGeometry(RING * 0.86, 20).rotateX(-Math.PI / 2).translate(0, 0.045, 0), emberMaterial({ uHot: this.uHot, uTime: this.uTime }));
    // the flames: a high one in the middle and lower ones round it. x, y, z, how big
    const pos: number[] = [], sheet: number[] = [], up = 5;
    [[0, 0.02, 0, 0.46], [0.1, 0.03, 0.05, 0.33], [-0.09, 0.03, 0.07, 0.31], [0.02, 0.03, -0.1, 0.35], [-0.05, 0.02, -0.03, 0.4]].forEach(([x, y, z, big], i) => {
      for (let j = 0; j < up; j++) for (const [a, b] of [[-1, j], [1, j], [1, j + 1], [-1, j], [1, j + 1], [-1, j + 1]]) { pos.push(x, y, z); sheet.push(a, b / up, i + 1.37, big); }
    });
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('aSheet', new THREE.Float32BufferAttribute(sheet, 4));
    const n = few ? 9 : 16, dots = new THREE.BufferGeometry();
    dots.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(n * 3), 3));
    dots.setAttribute('aId', new THREE.Float32BufferAttribute(Array.from({ length: n }, (_, i) => i + 1), 1));
    const sparks = new THREE.Points(dots, sparkPoints({ uFire: this.uSpark, uTime: this.uTime, uScale }, 0.34, 0.016, true));
    dots.boundingSphere = new THREE.Sphere(V(0.2, 1.1, 0.1), 1.6);
    sparks.frustumCulled = false;
    const veil = new THREE.BufferGeometry(), at: number[] = [], rows = 8;
    for (let j = 0; j < rows; j++) for (const [a, b] of [[-1, j], [1, j], [1, j + 1], [-1, j], [1, j + 1], [-1, j + 1]]) at.push(a, b / rows);
    veil.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array((at.length / 2) * 3).map((_, i) => (i % 3 === 1 ? 0.15 : 0)), 3));
    veil.setAttribute('aAt', new THREE.Float32BufferAttribute(at, 2));
    this.bright.add(mesh(veil, smokeSheet({ uSmoke: this.uSmoke, uTime: this.uTime, uGrey: { value: smokeGrey } }), 2, 1.3), mesh(geo, flameSheets({ uFire: this.uFire, uTime: this.uTime, uBig: this.uBig }, 2.6), 0.9, 0.4), sparks);
    this.group.add(ring, this.wood, coals, this.bright);
    this.lay();
  }

  /** a fresh one: the ring there, the wood in it, none of it lit. normal: how the ground lies; toPile: how it is turned (rad, about
   *  the way up), and with it the pile, which lies along its x */
  build(x: number, y: number, z: number, normal: THREE.Vector3, toPile: number) {
    this.at.set(x, y, z);
    this.group.position.copy(this.at);
    this.group.quaternion.setFromUnitVectors(V(0, 1, 0), normal).multiply(new THREE.Quaternion().setFromAxisAngle(V(0, 1, 0), toPile));
    // (the flames know nothing of that: they turn to you by themselves, and go straight up)
    this.bright.quaternion.copy(this.group.quaternion).invert();
    this.lay();
  }

  private lay() {
    const rnd = mulberry32(5);
    this.lit = false; this.kindle = this.flame = this.ember = this.burst = 0; this.since = 0; this.set = 9;
    this.logs = Array.from({ length: LAID + SPARE }, (_, i) => ({
      in: i < LAID ? 'fire' as const : 'pile' as const, way: i * 2.4 + 0.5 * rnd(), lean: 0.62 + 0.12 * rnd(), r: (i < LAID ? 0.03 : 0.036) + 0.008 * rnd(), long: (i < LAID ? 0.4 : 0.44) + 0.05 * rnd(),
      worth: i < LAID ? WORTH : MORE, char: 0, gone: 0, t: 0,
    }));
  }

  /** what is still to burn */
  get fuel() { return this.logs.reduce((s, l) => s + (l.in === 'pile' ? 0 : l.worth * Math.max(0, 1 - l.gone)), 0); }
  get spare() { return this.logs.reduce((s, l) => s + (l.in === 'pile' ? 1 : 0), 0); }
  /** another log would do it good, and there is one */
  get wants() { return this.lit && this.spare > 0 && this.fuel < FULL && !this.logs.some((l) => l.in === 'air'); }

  /** a log more. from: your hands */
  feed(from: THREE.Vector3) {
    if (!this.wants) return false;
    // (from the top of the pile)
    const log = this.logs.filter((l) => l.in === 'pile').pop()!;
    log.in = 'air'; log.t = 0;
    this.hands.copy(from);
    this.group.updateWorldMatrix(true, false);
    this.group.worldToLocal(this.hands);
    return true;
  }
  private hands = V(0, 0, 0);

  /** where a log is: in the pile, in the air, or in the fire */
  private place(i: number, out: THREE.Matrix4) {
    const l = this.logs[i], q = CampFire.q, p = CampFire.p, up = CampFire.up;
    if (l.in === 'pile') {
      const k = i - LAID, row = k < 4 ? 0 : k < 7 ? 1 : 2, col = k - [0, 4, 7][row], n = [4, 3, 1][row];
      p.set(PILE + (col - (n - 1) / 2) * 0.088, 0.034 + row * 0.068, -l.long / 2 + 0.03 * Math.sin(k * 5));
      q.setFromEuler(CampFire.e.set(Math.PI / 2, 0.05 * Math.sin(k * 3), 0));
      return out.compose(p, q, CampFire.s.set(l.r, l.long, l.r));
    }
    // leaning together, the outer ends on the ash inside the stones; as they burn away they get shorter and lie down
    const g = Math.min(1, l.gone), last = Math.max(0, 1 - Math.max(0, l.gone - 1)), lean = lerp(l.lean, 0.12, smoothstep(g, 0.1, 0.8)), long = l.long * lerp(1, 0.34, g), r = lerp(0.25, 0.17, g);
    up.set(-Math.cos(l.way) * Math.cos(lean), Math.sin(lean), -Math.sin(l.way) * Math.cos(lean));
    q.setFromUnitVectors(CampFire.y, up);
    p.set(Math.cos(l.way) * r, 0.035, Math.sin(l.way) * r);
    if (l.in === 'air') {
      const k = clamp(l.t / THROW, 0, 1);
      p.lerp(this.hands, 1 - k); p.y += 0.7 * k * (1 - k);
      q.multiply(CampFire.q2.setFromAxisAngle(CampFire.x, 1.6 * (1 - k)));
    }
    return out.compose(p, q, CampFire.s.set(l.r * lerp(1, 0.72, g) * Math.max(0.01, last), long * Math.max(0.01, last), l.r * lerp(1, 0.72, g) * Math.max(0.01, last)));
  }
  private static q = new THREE.Quaternion(); private static q2 = new THREE.Quaternion(); private static p = V(0, 0, 0); private static s = V(0, 0, 0); private static up = V(0, 0, 0);
  private static x = V(1, 0, 0); private static y = V(0, 1, 0); private static e = new THREE.Euler(); private static m = new THREE.Matrix4();

  /** once a frame while it is there. t: the game's time (s); hold: you are lighting it; asleep: the night goes by. Tells what happened: it caught, or a log fell into it */
  update(dt: number, t: number, hold: boolean, asleep: boolean): 'caught' | 'fell' | null {
    let news: 'caught' | 'fell' | null = null;
    this.uTime.value = t % 3600;
    this.since += dt; this.set += dt; this.age += dt;
    if (!this.lit) {
      this.kindle = clamp(this.kindle + dt * (hold ? 1 / CATCH : -1.4), 0, 1);
      if (this.kindle === 1) { this.lit = true; this.since = 0; news = 'caught'; }
    }
    let air = false;
    for (const l of this.logs) if (l.in === 'air') { air = true; l.t += dt; if (l.t >= THROW) { l.in = 'fire'; this.burst = 1; news = 'fell'; } }
    const before = this.fuel;
    if (this.lit) {
      // all that lie in it burn, each as fast as the others
      const burning = this.logs.filter((l) => l.in === 'fire' && l.gone < 1), eats = (asleep ? NIGHTLY : BURNS * (0.7 + 0.35 * before)) * dt;
      for (const l of this.logs) if (l.in === 'fire') {
        l.char = Math.min(1, l.char + dt / (asleep ? 3 : 45));
        if (l.gone < 1) l.gone = Math.min(1, l.gone + eats / burning.length / l.worth); else l.gone = Math.min(2, l.gone + dt / 90);
      }
    }
    // the flames: from a small one to all of them as it catches, and lower with what is left. A log more, and they grow again
    const full = this.lit ? smoothstep(before, 0, 0.3) * (0.5 + 0.42 * Math.min(1.4, before)) * (0.16 + 0.84 * smoothstep(this.since, 0, RISE)) : 0.14 * smoothstep(this.kindle, 0.35, 1);
    this.flame += (full - this.flame) * (1 - Math.exp(-dt * (this.lit ? 0.9 : 5)));
    const glow = this.lit ? Math.max(0.3, smoothstep(before, 0, 0.35)) * smoothstep(this.since, 0, RISE * 1.6) : 0;
    this.ember += (glow - this.ember) * (1 - Math.exp(-dt * (glow > this.ember ? 1 : 1 / 40)));
    this.burst = Math.max(0, this.burst - dt / 1.6);
    this.burns(air || !!news);
    return news;
  }

  /** The fire of somebody else (together/camps.ts), of which there is word only now and then: how high it burns (0..1), and if it glows. at once:
   *  you have not seen it until now */
  seen(dt: number, t: number, high: number, glows: boolean, atOnce = false) {
    this.uTime.value = t % 3600;
    this.set += dt; this.age += dt; this.since = 99;
    this.lit = glows; this.kindle = high > 0 ? 1 : 0;
    const ember = glows ? (high > 0 ? 1 : 0.4) : 0, go = (rate: number) => (atOnce ? 1 : 1 - Math.exp(-dt * rate));
    this.flame += (high - this.flame) * go(0.9);
    this.ember += (ember - this.ember) * go(0.5);
    if (glows) for (const l of this.logs) if (l.in === 'fire') l.char = Math.min(1, l.char + (atOnce ? 0.7 : dt / 45));
    this.burns(atOnce);
  }

  /** all of it that can be seen, as it burns now. moved: a log lies somewhere else */
  private burns(moved: boolean) {
    this.uBig.value = 0.25 + 0.85 * this.flame + 0.12 * this.burst;
    this.uFire.value = this.flame < 0.003 ? 0 : Math.min(1.25, 0.5 + 0.85 * this.flame) * smoothstep(this.flame, 0, 0.1);
    this.uSpark.value = 0.7 * smoothstep(this.flame, 0.25, 0.8) + 3.2 * smoothstep(this.burst, 0, 0.7);
    this.uHot.value = 1.5 * this.ember + 0.5 * this.burst;
    this.uSmoke.value = 0.3 * smoothstep(this.kindle, 0.05, 0.5) * (this.lit ? 0.35 + 0.65 * (1 - smoothstep(this.since, 4, RISE * 1.5)) : 1) + 0.12 * this.burst;
    this.bright.visible = this.kindle > 0 || this.flame > 0.003;
    // (nobody sees them creep: a few times a second is enough)
    if (moved || this.set > 0.25) {
      this.set = 0;
      for (let i = 0; i < this.logs.length; i++) { this.wood.setMatrixAt(i, this.place(i, CampFire.m)); this.burn.setX(i, this.logs[i].in === 'fire' ? this.logs[i].char : 0); }
      this.wood.instanceMatrix.needsUpdate = this.burn.needsUpdate = true;
    }
  }

  /** its light on all round it. k: how much of the camp is up */
  shine(k: number) {
    const t = this.age, flicker = 0.88 + 0.08 * Math.sin(t * 9.7) + 0.06 * Math.sin(t * 23.7 + 1) + 0.08 * Math.sin(t * 3.7), w = k * (4.2 * this.flame * flicker + 0.35 * this.ember + 1.2 * this.burst * this.flame);
    fireAt.set(this.at.x + 0.03 * Math.sin(t * 6.1), this.at.y + 0.2 + 0.3 * this.flame, this.at.z + 0.03 * Math.sin(t * 7.3 + 2), w < 0.002 ? 0 : w);
  }
  /** and none of it */
  dark() { fireAt.w = 0; }

  /** how loud it crackles (0..1) */
  get loud() { return Math.min(1, 0.95 * this.flame + 0.08 * this.ember + 0.7 * this.burst); }

  /** for the size of its sparks. tall: the picture's height (its pixels) */
  sees(camera: THREE.PerspectiveCamera, tall: number) { uScale.value = tall / (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2))); }
}
