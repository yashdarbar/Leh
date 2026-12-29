import * as THREE from 'three';
import type { Layout } from './layout';
import type { Terrain } from './terrain';
import { mulberry32 } from './noise';
import { flash, flashAt } from './light';
import { BANG } from './bangs';

// The fireworks at midnight (midnight.ts says when). Small ones, as a few friends would bring them along: they go up from
// three places on the open slope under the yard, on the side of the lake, and burst a hundred metres off, a little above you,
// with the lake and the far mountains behind. Far below some are let off on the shore at Spangmik too.
//
// All of it is worked out beforehand, once, and laid down as points in the order they are lit. Where a spark is and how
// bright, the graphics card finds from the time alone; so when the time stands still (the photo mode), they do too.
//
// Each burst throws its light on the snow, the stones, the tent and all else that takes light (light.ts: `flash`), and its bang
// comes as much later as sound needs to get to you.

const { smoothstep } = THREE.MathUtils;
/** metres a second */
const SOUND = 340;

/** what one can do: round, with a short tail to each star; round with long tails; gold that hangs and falls slowly; and that,
 *  going out in crackling white sparks */
const ROUND = 0, TAILS = 1, WILLOW = 2, CRACKLE = 3;
/** the other points: a shell on its way up, and the glow round a burst */
const RISE = 4, GLOW = 5;
/** how many stars, how long a tail each draws (s), how long it burns (s), how soon the air holds it back, and how fast it sinks (m/s) */
interface Kind { stars: number; tail: number; life: number; drag: number; fall: number }
const KINDS: Kind[] = [
  { stars: 72, tail: 0.16, life: 1.8, drag: 2.5, fall: 2.6 },
  { stars: 62, tail: 0.42, life: 2.2, drag: 2.2, fall: 3 },
  { stars: 60, tail: 1, life: 3.6, drag: 1.7, fall: 5.2 },
  { stars: 54, tail: 0.6, life: 3, drag: 1.9, fall: 4.2 },
];
/** the five colours of the prayer flags, as fire can make them; and gold */
const BLUE = [0.12, 0.3, 1.25], WHITE = [0.95, 0.92, 0.85], RED = [1.15, 0.07, 0.04], GREEN = [0.08, 0.95, 0.18], YELLOW = [1.05, 0.6, 0.06], GOLD = [1.05, 0.46, 0.1];
const FIVE = [BLUE, WHITE, RED, GREEN, YELLOW];

interface Shell { at: number; x: number; y: number; z: number; r: number; kind: number; col: number[]; up: number; from: [number, number, number] }
/** something to hear: when it sounds where it is, and what (bangs.ts) */
interface Noise { at: number; x: number; y: number; z: number; kind: number; loud: number; gone: boolean }
export interface Bang { kind: number; loud: number; pan: number }

/** the shells, by when they burst (s after midnight) */
function programme(L: Layout, T: Terrain): Shell[] {
  const { x: X, y: Y, z: Z } = L.trail.yard, rnd = mulberry32(2027), shells: Shell[] = [], between = (a: number, b: number) => a + (b - a) * rnd();
  /** by the compass from the middle of the yard, in degrees, and how far off (m) */
  const to = (az: number, d: number): [number, number] => { const a = (az * Math.PI) / 180; return [X + Math.sin(a) * d, Z - Math.cos(a) * d]; };
  const add = (at: number, az: number, d: number, y: number, r: number, kind: number, col: number[], [fx, fz]: [number, number], up: number) => {
    const [x, z] = to(az, d);
    shells.push({ at, x, y, z, r, kind, col, up, from: [fx, T.heightAt(fx, fz) + 0.5, fz] });
  };
  /** the three places on the slope */
  const PLACES = [to(24, 78), to(52, 76), to(80, 80)];
  const near = (at: number, place: number, high: number, r: number, kind: number, col = FIVE[Math.floor(rnd() * 5)]) => add(at, 24 + 28 * place + between(-6, 6), between(92, 106), Y + high, r, kind, col, PLACES[place], between(1.9, 2.2));
  near(0, 1, 30, 18, WILLOW, GOLD); // the one for midnight itself
  // one after the other, from one side to the other, each a little different
  const ORDER = [0, 2, 1, 2, 0, 1, 0, 2, 1, 0, 2, 1, 0, 2];
  let t = 2.1;
  ORDER.forEach((place, i) => {
    near(t, place, between(17, 30), between(10, 14), [ROUND, TAILS, ROUND, CRACKLE, TAILS, ROUND, WILLOW][i % 7], i % 7 === 6 || i % 7 === 3 ? GOLD : FIVE[i % 5]);
    if (i % 5 === 4) near(t + 0.35, 2 - place, between(15, 25), between(8, 11), ROUND, FIVE[(i + 2) % 5]); // (now and then two)
    t += between(1.3, 2);
  });
  // and all together at the end
  t += 0.8;
  for (let i = 0; i < 9; i++) near(t + i * 0.42 + between(0, 0.14), [1, 0, 2][i % 3], between(15, 32), between(10, 14), [TAILS, ROUND, ROUND][i % 3], FIVE[(i * 2) % 5]);
  t += 4.6;
  for (const place of [0, 2, 1]) near(t + (place === 1 ? 0.9 : 0.1 * place), place, place === 1 ? 33 : 27, place === 1 ? 18 : 16, place === 1 ? CRACKLE : WILLOW, GOLD);
  // those of the village: from its shore, out over the water
  for (let k = 0, s = 1.4; s < t; k++, s += between(2.2, 5)) add(s, between(16, 44), between(570, 660), L.lakeLevel + between(48, 74), between(8, 11), k % 3 === 2 ? TAILS : ROUND, FIVE[Math.floor(rnd() * 5)], to(between(26, 34), 455), 2.1);
  return shells.sort((a, b) => a.at - a.up - (b.at - b.up));
}

/** where a star is so long after its burst: the air holds it back; then it only sinks, and drifts with the wind */
const PATH = /* glsl */ `
uniform float uAge, uScale;
uniform vec2 uDrift;
uniform vec3 uKind[4]; // how long a tail, how soon the air holds it back, how fast it sinks
attribute vec3 aFrom; // where it bursts
attribute vec3 aWay;  // which way it flies and how far; for a shell going up: where it comes from
attribute vec4 aFire; // when it is lit, for how long, its number, what it is
attribute vec3 aCol;
vec3 path(float age, vec3 k) {
  float e = 1.0 - exp(-k.y * age), slow = age - e / k.y;
  vec3 p = aFrom + aWay * e;
  p.y -= k.z * slow;
  p.xz += uDrift * slow;
  return p;
}
float hash(float n) { return fract(sin(n) * 43758.5453); }
/** white at first, then its colour, and redder as it dies */
vec3 burn(float age) {
  float gone = age / aFire.y;
  vec3 c = mix(vec3(1.0, 0.9, 0.75) * 1.4, aCol, smoothstep(0.0, 0.16, age));
  return mix(c, c * vec3(1.0, 0.45, 0.25), smoothstep(0.6, 1.0, gone)) * (1.0 - smoothstep(0.42, 1.0, gone)) * (0.75 + 0.5 * hash(aFire.z));
}
/** (whatever isn't burning is put where nobody sees it) */
void none() { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); }`;

/** the stars themselves; what goes up; and the glow */
const DOTS = [PATH + /* glsl */ `
varying vec3 vCol;
varying float vSoft;
void main() {
  float age = uAge - aFire.x, gone = age / aFire.y, wide = 1.0;
  gl_PointSize = 1.0;
  vCol = vec3(0.0);
  vSoft = 0.0;
  if (age < 0.0 || gone >= 1.0) { none(); return; }
  vec3 p, c;
  if (aFire.w > 4.5) { // a flash as it bursts, and smoke that is lit by its stars for a while
    p = aFrom + vec3(uDrift.x, 0.0, uDrift.y) * age;
    c = mix(vec3(1.0, 0.86, 0.66) * 2.2, aCol * 0.07, smoothstep(0.0, 0.14, age)) * (1.0 - gone) * (1.0 - gone);
    wide = aWay.x * (0.45 + 0.55 * smoothstep(0.0, 0.3, age));
    vSoft = 1.0;
  } else if (aFire.w > 3.5) { // on its way up, slower and slower
    float lag = aFire.z, q = 1.0 - gone;
    p = aFrom + aWay * q * q;
    p.x += 0.25 * sin(uAge * 9.0 + aFrom.z);
    c = aCol * (0.5 + 0.5 * hash(floor(uAge * 30.0) + lag * 91.0)) * exp(-lag * 5.0) * smoothstep(1.0, 0.92, gone) * 1.2;
    wide = 0.7;
  } else {
    p = path(age, uKind[int(aFire.w + 0.5)]);
    c = burn(age) * 1.6;
    if (aFire.w > 1.5) c *= 0.5 + 0.7 * hash(aFire.z + floor(uAge * 20.0)); // (gold flickers)
    if (aFire.w > 2.5) c = mix(c, vec3(1.0, 0.93, 0.8) * 9.0 * step(0.84, hash(aFire.z * 1.7 + floor(uAge * 26.0))) * (1.0 - gone), smoothstep(0.5, 0.62, gone));
    wide = 1.15 * (1.0 - 0.3 * gone);
  }
  vec4 q = modelViewMatrix * vec4(p, 1.0);
  float px = wide * uScale / max(-q.z, 0.1);
  gl_Position = projectionMatrix * q;
  gl_PointSize = clamp(px, 2.5, 512.0);
  // (a far one is never smaller than that, but dimmer)
  vCol = c * min(1.0, px * px * 0.16) * exp(-0.0003 * length(q.xyz));
}`, /* glsl */ `
varying vec3 vCol;
varying float vSoft;
void main() {
  vec2 q = gl_PointCoord * 2.0 - 1.0;
  float r2 = dot(q, q);
  if (r2 > 1.0) discard;
  float core = exp(-r2 * 14.0);
  vec3 c = vCol * (0.3 * exp(-r2 * 3.0) + 1.5 * core) + 0.16 * core * dot(vCol, vec3(0.3333)); // (its middle is a little whiter)
  gl_FragColor = vec4(mix(c, vCol * exp(-r2 * 2.2), vSoft) * (1.0 - r2), 1.0);
}`];

/** the tail each star draws: a band along the way it has come, that always shows its broad side */
const TAIL = [PATH + /* glsl */ `
uniform vec2 uView; // the picture's width and height, in the same measure as uScale
varying vec3 vCol;
varying float vSide;
void main() {
  // position: x how far down the tail (0 at the star .. 1), y which side of its middle
  vec3 k = uKind[int(aFire.w + 0.5)];
  float lag = position.x * k.x, now = uAge - aFire.x, age = now - lag;
  vCol = vec3(0.0);
  vSide = position.y;
  if (now < 0.0 || now > aFire.y + k.x) { none(); return; }
  age = max(age, 0.0);
  vec3 p = path(age, k);
  p.y -= 0.8 * lag * smoothstep(0.0, 0.3, age);
  vec4 q = modelViewMatrix * vec4(p, 1.0), q2 = modelViewMatrix * vec4(path(age + 0.03, k), 1.0);
  if (q.z > -0.5 || q2.z > -0.5) { none(); return; }
  float px = 0.13 * (1.0 - 0.55 * position.x) * uScale / -q.z, thick = max(px, 0.75);
  gl_Position = projectionMatrix * q;
  vec4 to = projectionMatrix * q2;
  vec2 way = (to.xy / to.w - gl_Position.xy / gl_Position.w) * uView;
  way = dot(way, way) > 1e-8 ? normalize(way) : vec2(0.0, 1.0);
  gl_Position.xy += vec2(-way.y, way.x) * position.y * thick * 2.0 / uView * gl_Position.w;
  vCol = burn(age) * (1.0 - position.x) * exp(-1.6 * position.x) * 1.1 * min(1.0, px / 0.75) * exp(-0.0003 * length(q.xyz));
}`, /* glsl */ `
varying vec3 vCol;
varying float vSide;
void main() { gl_FragColor = vec4(vCol * (1.0 - vSide * vSide), 1.0); }`];

export class Fireworks {
  readonly group = new THREE.Group();
  private shells: Shell[];
  private noises: Noise[] = [];
  /** when each shell is lit, and when all of it has gone out (s after the first burst) */
  private span: { on: number; off: number }[] = [];
  /** how long before that the first is lit, and how long it all takes (s) */
  readonly ahead: number;
  readonly lasts: number;
  /** when the first of them bursts, by the game's own time (s) */
  private from = Infinity;
  private uniforms = {
    uAge: { value: -99 }, uScale: { value: 1 }, uView: { value: new THREE.Vector2(16, 9) }, uDrift: { value: new THREE.Vector2(1.5, 0.6) },
    uKind: { value: KINDS.map((k) => new THREE.Vector3(k.tail, k.drag, k.fall)) },
  };
  private right = new THREE.Vector3();
  /** (its shaders are made ready in the first few pictures, or the first burst would come late) */
  private warm = 4;

  constructor(L: Layout, T: Terrain, low: boolean) {
    this.shells = programme(L, T);
    const rnd = mulberry32(31), list = () => ({ from: [] as number[], way: [] as number[], fire: [] as number[], col: [] as number[] }), dots = list(), tails = list();
    const put = (to: typeof dots, s: Shell, way: number[], when: number, life: number, id: number, kind: number, col = s.col) => { to.from.push(s.x, s.y, s.z); to.way.push(...way); to.fire.push(when, life, id, kind); to.col.push(...col); };
    for (const [i, s] of this.shells.entries()) {
      const K = KINDS[s.kind], n = Math.round(K.stars * (low ? 0.7 : 1)), lit = s.at - s.up, turn = rnd() * 6.28;
      const up = [s.from[0] - s.x, s.from[1] - s.y, s.from[2] - s.z], trace = low ? 12 : 22;
      for (let i = 0; i < trace; i++) put(dots, s, up, lit + (i * 0.4) / trace, s.up - (i * 0.4) / trace, (i * 0.4) / trace, RISE, GOLD);
      put(dots, s, [s.r * 2, 0, 0], s.at, 1.7, 0, GLOW);
      for (let i = 0; i < n; i++) {
        // evenly all round, as the seeds of a sunflower are, and no two quite as fast
        const h = 1 - (2 * (i + 0.5)) / n, a = turn + i * 2.39996, w = Math.sqrt(1 - h * h), k = s.r * (0.88 + 0.2 * rnd()), life = K.life * (0.82 + 0.3 * rnd());
        const way = [Math.cos(a) * w * k, h * k + (s.kind >= WILLOW ? 0.25 * s.r : 0), Math.sin(a) * w * k], id = rnd() * 100;
        put(dots, s, way, s.at, life, id, s.kind);
        put(tails, s, way, s.at, life, id, s.kind);
      }
      this.span.push({ on: lit, off: s.at + K.life * 1.12 + K.tail });
      const sound = (at: number, kind: number, loud: number, [x, y, z]: number[]) => this.noises.push({ at, x, y, z, kind, loud, gone: false });
      sound(lit, i % 6 === 3 ? BANG.whistle : BANG.lift, 1, s.from); sound(s.at, s.kind >= WILLOW ? BANG.gold : BANG.burst, s.r / 13, [s.x, s.y, s.z]);
      if (s.kind === CRACKLE) sound(s.at + K.life * 0.55, BANG.sparks, s.r / 13, [s.x, s.y, s.z]);
    }
    this.ahead = -this.span[0].on;
    this.lasts = Math.max(...this.span.map((s) => s.off));

    const { uniforms } = this, look = { transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms };
    const dotGeo = new THREE.BufferGeometry(), tailGeo = new THREE.InstancedBufferGeometry();
    dotGeo.setAttribute('position', new THREE.Float32BufferAttribute(dots.from, 3)); // (three.js counts by it)
    for (const [name, size] of [['from', 3], ['way', 3], ['fire', 4], ['col', 3]] as const) {
      const a = `a${name[0].toUpperCase()}${name.slice(1)}`;
      dotGeo.setAttribute(a, new THREE.Float32BufferAttribute(dots[name], size));
      tailGeo.setAttribute(a, new THREE.InstancedBufferAttribute(new Float32Array(tails[name]), size));
    }
    // the band: finer near the star, where it is bright
    const cuts = low ? 4 : 7, band: number[] = [], idx: number[] = [];
    for (let i = 0; i <= cuts; i++) { const u = (i / cuts) ** 1.3; band.push(u, -1, 0, u, 1, 0); if (i < cuts) idx.push(2 * i, 2 * i + 1, 2 * i + 2, 2 * i + 2, 2 * i + 1, 2 * i + 3); }
    tailGeo.setAttribute('position', new THREE.Float32BufferAttribute(band, 3));
    tailGeo.setIndex(idx);
    tailGeo.instanceCount = tails.fire.length / 4;
    this.group.add(
      new THREE.Points(dotGeo, new THREE.ShaderMaterial({ ...look, vertexShader: DOTS[0], fragmentShader: DOTS[1] })),
      new THREE.Mesh(tailGeo, new THREE.ShaderMaterial({ ...look, side: THREE.DoubleSide, vertexShader: TAIL[0], fragmentShader: TAIL[1] })),
    );
    for (const o of this.group.children) { o.frustumCulled = false; o.renderOrder = 8; } // (all round there, and only drawn while they burn; over the lake)
  }

  /** the first is to burst at `t` (s, the game's own time) */
  start(t: number) { this.from = t; for (const n of this.noises) n.gone = false; }
  stop() { this.from = Infinity; }
  /** are any still to come, or burning? */
  busy(t: number) { return t > this.from - this.ahead - 1 && t < this.from + this.lasts; }

  /** once a frame, whether time goes by or not */
  update(t: number, camera: THREE.PerspectiveCamera, viewH: number) {
    const age = t - this.from, on = age > -this.ahead && age < this.lasts, u = this.uniforms;
    this.group.visible = on || this.warm-- > 0;
    flash.setRGB(0, 0, 0); flashAt.w = 0;
    if (!on) return;
    u.uAge.value = age;
    u.uScale.value = viewH / (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2));
    u.uView.value.set(viewH * camera.aspect, viewH);
    // the light they give, all those that burn now together: a blink as each bursts, then that of its stars
    let sum = 0, x = 0, y = 0, z = 0;
    this.span.forEach((q, i) => {
      const s = this.shells[i], d = age - s.at;
      if (d < 0 || age > q.off || s.y < camera.position.y - 80) return; // (those by the lake are too far off to light anything up here)
      const K = KINDS[s.kind], k = (s.r / 13) ** 2, blink = 1.1 * k * Math.exp(-d / 0.07), glow = k * 0.45 * (1 - smoothstep(d / K.life, 0.35, 1)) * Math.exp(-d / (K.life * 0.6)), e = blink + glow;
      flash.r += blink * 0.95 + glow * s.col[0]; flash.g += blink * 0.8 + glow * s.col[1]; flash.b += blink * 0.6 + glow * s.col[2];
      sum += e; x += s.x * e; y += s.y * e; z += s.z * e;
    });
    if (sum > 1e-3) flashAt.set(x / sum, y / sum, z / sum, 1);
  }

  /** what reaches the ear now, or null; ask once a frame, as time goes by */
  heard(t: number, camera: THREE.Camera): Bang | null {
    const age = t - this.from;
    if (!(age > -this.ahead)) return null;
    for (const n of this.noises) {
      if (n.gone || age < n.at) continue;
      const x = n.x - camera.position.x, y = n.y - camera.position.y, z = n.z - camera.position.z, d = Math.max(1, Math.hypot(x, y, z)), late = age - n.at - d / SOUND;
      if (late < 0) continue;
      n.gone = true;
      if (late > 0.5) continue; // (you came nearer meanwhile, or could hear nothing: too late to be true)
      const r = this.right.setFromMatrixColumn(camera.matrixWorld, 0);
      return { kind: n.kind, loud: n.loud * Math.min(1.4, 100 / d), pan: (x * r.x + y * r.y + z * r.z) / d };
    }
    return null;
  }
}
