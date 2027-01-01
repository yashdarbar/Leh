// What the others look like: their vehicles and themselves on foot, drawn many at once. Nobody near is ever drawn with more
// than a few thousand triangles, and somebody far off with a few hundred: a hundred people cost about as much as one real jeep.
// Their lamps do not light the road (there is only one real lamp in this game, yours): they are drawn as a glow, which can be
// seen from the other end of the valley.
import * as THREE from 'three';
import { clamp } from '../noise';
import { PHONE } from '../quality';
import { STEPS, type Model, type Models } from './models';
import type { Person } from './person';

/** how many are drawn in full and how many more with less, per kind; and how far each goes (m) */
const NEAR = PHONE ? 3 : 6, NEAR_TO = PHONE ? 24 : 42, MID = PHONE ? 10 : 24, MID_TO = PHONE ? 110 : 190, FAR_TO = 3200;
/** lamps can be seen this far (m); the shade under somebody is drawn up to here */
const LAMP_TO = 9000, SHADE_TO = 90;
const MOST = 100;
/** everybody's jacket and cap, on foot and on the motorcycle */
const JACKETS = [0x34383b, 0x6b4333, 0x344658, 0x4b5038, 0x7a6434, 0x55313a, 0x39534f, 0x6a655a], CAPS = [0x6b3428, 0x23262a, 0x7d6a45, 0x3a4f5f, 0x5c5f61, 0x414b36];
const clothes = (id: number) => { _c1.set(JACKETS[id % JACKETS.length]); _c2.set(CAPS[(id * 5 + 1) % CAPS.length]); return Object.assign(_cloth, { paint: _c1, trim: _c2 }); };

/** what the light needs to know: what they reflect, and how much of it */
export interface Sky { tex: THREE.Texture | null; k: number }

/** one shape, many times */
class Many {
  readonly mesh: THREE.InstancedMesh;
  private n = 0;
  private paint?: THREE.InstancedBufferAttribute; private trim?: THREE.InstancedBufferAttribute; private lamp?: THREE.InstancedBufferAttribute;
  constructor(geo: THREE.BufferGeometry, mat: THREE.Material, readonly most: number, shadow: boolean, painted: boolean) {
    const m = (this.mesh = new THREE.InstancedMesh(geo, mat, most));
    m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    m.castShadow = shadow; m.receiveShadow = true;
    // (three makes the table of poses for as many as there are now)
    if (geo.morphAttributes.position) m.setMorphAt(0, _pose as unknown as THREE.Mesh);
    m.frustumCulled = false; m.visible = false; m.count = 0;
    m.matrixAutoUpdate = false;
    if (painted) {
      const a = (name: string, size: number) => { const q = new THREE.InstancedBufferAttribute(new Float32Array(most * size), size).setUsage(THREE.DynamicDrawUsage); geo.setAttribute(name, q); return q; };
      this.paint = a('iPaint', 4); this.trim = a('iTrim', 4); this.lamp = a('iLamp', 3);
    }
  }
  begin() { this.n = 0; }
  add(m: THREE.Matrix4, look?: Coat): number {
    if (this.n >= this.most) return -1;
    const i = this.n++;
    this.mesh.setMatrixAt(i, m);
    if (look && this.paint) {
      this.paint.setXYZW(i, look.paint.r, look.paint.g, look.paint.b, look.rough);
      this.trim!.setXYZW(i, look.trim.r, look.trim.g, look.trim.b, look.metal);
      this.lamp!.setXYZ(i, look.lamps, look.brake, look.reverse);
    }
    return i;
  }
  end() {
    const m = this.mesh;
    m.count = this.n; m.visible = this.n > 0;
    if (!this.n) return;
    m.instanceMatrix.needsUpdate = true;
    for (const a of [this.paint, this.trim, this.lamp]) if (a) a.needsUpdate = true;
  }
}
interface Coat { paint: THREE.Color; trim: THREE.Color; rough: number; metal: number; lamps: number; brake: number; reverse: number }

/** the one material of all of them: each point knows its own look, each vehicle its paint and its lamps */
function skin(morph: boolean) {
  const m = new THREE.MeshStandardMaterial({ roughness: 1, metalness: 1 });
  m.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', `#include <common>
attribute vec4 aLook, aShine, iPaint, iTrim;
attribute vec3 iLamp;
varying vec3 vTint, vGlow;
varying vec2 vShine;`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
{
  float kind = floor(aLook.w * 255.0 + 0.5);
  vTint = mix(aLook.rgb / 12.92, pow((aLook.rgb + 0.055) / 1.055, vec3(2.4)), step(0.04045, aLook.rgb));
  vShine = aShine.xy;
  vGlow = vec3(0.0);
  if (kind == 1.0) { vTint = iPaint.rgb; vShine = vec2(iPaint.w, iTrim.w); }
  else if (kind == 2.0) { vTint = iTrim.rgb; vShine.x = iPaint.w; }
  else if (kind == 3.0) vGlow = vec3(1.0, 0.96, 0.85) * 14.0 * iLamp.x;
  else if (kind == 4.0) vGlow = vec3(1.0, 0.012, 0.006) * (0.4 * iLamp.x + iLamp.y * (1.6 - 0.9 * iLamp.x));
  else if (kind == 5.0) vGlow = vec3(3.0 * iLamp.z);
}`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vTint, vGlow;\nvarying vec2 vShine;')
      .replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb *= vTint;')
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor *= vShine.x;')
      .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\nmetalnessFactor *= vShine.y;')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += vGlow;');
  };
  m.customProgramCacheKey = () => `others ${morph}`;
  return m;
}

/** the glow of their lamps: a square for each that always faces the eye */
class Glows {
  readonly mesh: THREE.Mesh;
  private geo = new THREE.InstancedBufferGeometry();
  private at: THREE.InstancedBufferAttribute; private way: THREE.InstancedBufferAttribute; private col: THREE.InstancedBufferAttribute;
  private n = 0;
  constructor(private most: number) {
    this.geo.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3));
    this.geo.setIndex([0, 1, 2, 0, 2, 3]);
    const a = (name: string, size: number) => { const q = new THREE.InstancedBufferAttribute(new Float32Array(most * size), size).setUsage(THREE.DynamicDrawUsage); this.geo.setAttribute(name, q); return q; };
    this.at = a('iAt', 3); this.way = a('iWay', 3); this.col = a('iCol', 4);
    this.mesh = new THREE.Mesh(this.geo, new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
      vertexShader: /* glsl */ `
        attribute vec3 iAt, iWay;
        attribute vec4 iCol; // (its colour and strength, and how wide it is)
        varying vec2 vAt;
        varying vec3 vCol;
        void main() {
          vec4 p = modelViewMatrix * vec4(iAt, 1.0);
          float far = max(length(p.xyz), 0.01);
          float face = dot(normalize((modelViewMatrix * vec4(iWay, 0.0)).xyz), -p.xyz / far);
          // (never smaller than a point that can be seen, but then no brighter for it)
          float wide = max(iCol.w, far * 0.0016);
          vCol = iCol.rgb * smoothstep(0.02, 0.6, face) * (0.35 + 0.65 * pow(max(face, 0.0), 6.0)) * exp(-0.00028 * far) * smoothstep(0.3, 1.5, far) * mix(1.0, iCol.w / wide, 0.6);
          p.xyz *= 1.0 - min(0.35 + 0.004 * far, 6.0) / max(far, 1.0); // (in front of the body)
          p.xy += position.xy * wide;
          vAt = position.xy;
          gl_Position = projectionMatrix * p;
        }`,
      fragmentShader: /* glsl */ `
        varying vec2 vAt;
        varying vec3 vCol;
        void main() {
          float r2 = dot(vAt, vAt);
          if (r2 > 1.0) discard;
          float edge = (1.0 - r2) * (1.0 - r2);
          gl_FragColor = vec4(vCol * edge * (exp(-r2 * 26.0) + 0.16 * exp(-r2 * 5.0)), 1.0);
        }`,
    }));
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 3;
    this.mesh.matrixAutoUpdate = false;
  }
  begin() { this.n = 0; }
  add(at: THREE.Vector3, way: THREE.Vector3, r: number, g: number, b: number, wide: number) {
    if (this.n >= this.most) return;
    const i = this.n++;
    this.at.setXYZ(i, at.x, at.y, at.z); this.way.setXYZ(i, way.x, way.y, way.z); this.col.setXYZW(i, r, g, b, wide);
  }
  end() {
    this.geo.instanceCount = this.n;
    this.mesh.visible = this.n > 0;
    if (this.n) this.at.needsUpdate = this.way.needsUpdate = this.col.needsUpdate = true;
  }
}

/** one kind of vehicle, in its three degrees of detail */
class Fleet {
  readonly parts: Many[];
  readonly body: Many[]; readonly wheels: Many[][]; readonly rider: Many[] | null; readonly far: Many; readonly riderFar: Many | null;
  constructor(readonly model: Model, mat: THREE.Material) {
    const most = [NEAR, MID], per = model.at.length / model.wheels[0].length;
    this.body = model.body.map((g, i) => new Many(g, mat, most[i], i === 0 || !PHONE, true));
    this.wheels = model.wheels.map((w, i) => w.map((g) => new Many(g, mat, most[i] * per, i === 0, false)));
    this.rider = model.rider?.map((g, i) => new Many(g, mat, most[i], i === 0 || !PHONE, true)) ?? null;
    this.far = new Many(model.far, mat, MOST, false, true);
    this.riderFar = model.riderFar ? new Many(model.riderFar, mat, MOST, false, true) : null;
    this.parts = [...this.body, ...this.wheels.flat(), ...(this.rider ?? []), this.far, ...(this.riderFar ? [this.riderFar] : [])];
  }
}

export class Crowd {
  /** all of it. It is moved along with the eye, and everybody has their place from there: so far from the middle of the map the
   *  card's numbers are too coarse to put somebody down without a tremble */
  readonly group = new THREE.Group();
  private fleets: Record<string, Fleet> = {};
  private walkers: Many[];
  private mat = skin(false); private matWalk = skin(true);
  private glows = new Glows(MOST * 4);
  private shades: THREE.InstancedMesh;
  /** everybody of whom there is word, nearest first */
  readonly order: Person[] = [];
  /** the nearest vehicles drawn now, with where they stand now and a moment ago: for the picture's sharpness (upscale.ts) */
  readonly moving: { id: number; now: THREE.Matrix4; was: THREE.Matrix4; half: THREE.Vector3; mid: THREE.Vector3 }[] = [];
  private stood = new Map<number, THREE.Matrix4>();

  constructor(models: Models) {
    for (const [id, m] of Object.entries(models.kinds)) this.fleets[id] = new Fleet(m, this.mat);
    this.walkers = models.walker.map((g, i) => new Many(g, this.matWalk, i ? MOST : NEAR * 2, i === 0, true));
    const cv = document.createElement('canvas');
    cv.width = cv.height = 64;
    const c = cv.getContext('2d')!, gr = c.createRadialGradient(32, 32, 4, 32, 32, 32);
    gr.addColorStop(0, '#fff'); gr.addColorStop(0.5, '#bbb'); gr.addColorStop(1, '#000');
    c.fillStyle = gr; c.fillRect(0, 0, 64, 64);
    this.shades = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0x000000, alphaMap: new THREE.CanvasTexture(cv), transparent: true, opacity: 0.62, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }), 40);
    this.shades.frustumCulled = false; this.shades.renderOrder = 1; this.shades.count = 0; this.shades.matrixAutoUpdate = false;
    this.group.add(...this.all.map((m) => m.mesh), this.shades, this.glows.mesh);
    this.group.matrixAutoUpdate = false;
  }
  private get all() { return [...Object.values(this.fleets).flatMap((f) => f.parts), ...this.walkers]; }

  model(ride: string) { return (this.fleets[ride] ?? this.fleets.jeep).model; }

  /** a drawing of each shape, so that the card has made itself ready before the first of them comes by */
  show(all: boolean) { for (const m of this.all) { m.mesh.visible = all; m.mesh.count = all ? 1 : 0; } this.shades.visible = all; this.shades.count = all ? 1 : 0; this.glows.mesh.visible = all; }

  /** night: 0..1, how much the lamps are needed; sky: what they reflect */
  update(people: Iterable<Person>, camera: THREE.PerspectiveCamera, night: number, sky: Sky) {
    for (const m of [this.mat, this.matWalk]) {
      if (m.envMap !== sky.tex) { m.needsUpdate ||= !m.envMap !== !sky.tex; m.envMap = sky.tex; }
      m.envMapIntensity = sky.k;
    }
    const all = this.all;
    for (const m of all) m.begin();
    this.glows.begin();
    const from = this.group.position.set(Math.round(camera.position.x), Math.round(camera.position.y), Math.round(camera.position.z));
    this.group.updateMatrix(); this.group.matrixWorldNeedsUpdate = true;
    _frustum.setFromProjectionMatrix(_m.multiplyMatrices(camera.projectionMatrix, _m2.copy(camera.matrixWorld).invert()));
    // (through a long lens what is far away is near)
    const lens = Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2) / 0.5;

    const order = this.order;
    order.length = 0;
    for (const p of people) if (p.known) { p.away = p.where.distanceTo(camera.position); order.push(p); }
    order.sort((a, b) => a.away - b.away);
    this.moving.length = 0;
    let shades = 0;
    for (const p of order) {
      const f = this.fleets[p.ride] ?? this.fleets.jeep, M = f.model, s = p.now, d = s.pos.distanceTo(camera.position), look = d * lens;
      if (s.foot && p.away * lens < 600) this.walk(p, from);
      if (d > LAMP_TO) continue;
      const at = _at.compose(_p.copy(s.pos).sub(from), s.turn, _one), lit = s.lamps ? night : 0;
      if (lit > 0 || s.brake) this.lamps(at, M, lit, s.brake);
      // (near ones also when they are behind you: their shadow may not be)
      if (look > FAR_TO || (d > 60 && !_frustum.intersectsSphere(_ball.set(s.pos, 4)))) continue;
      const P = M.paints[p.paint % M.paints.length] ?? M.paints[0];
      _coat.paint = P.rgb; _coat.trim = P.stripe; _coat.rough = P.rough; _coat.metal = P.metal; _coat.lamps = lit; _coat.brake = s.brake ? 1 : 0; _coat.reverse = s.reverse ? 1 : 0;
      let lod = look < NEAR_TO ? 0 : look < MID_TO ? 1 : 2;
      while (lod < 2 && f.body[lod].add(at, _coat) < 0) lod++;
      if (lod === 2) { f.far.add(at, _coat); if (!s.foot) f.riderFar?.add(at, clothes(p.id)); } else {
        if (!s.foot) f.rider?.[lod].add(at, clothes(p.id));
        const W = f.wheels[lod], spin = p.rolled / M.wr;
        M.at.forEach(([x, y, z], i) => {
          const bike = W.length > 1, flip = !bike && x < 0;
          _q.setFromAxisAngle(Y, (flip ? Math.PI : 0) + (bike || i > 1 ? 0 : s.steer)).multiply(_q2.setFromAxisAngle(X, flip ? -spin : spin));
          W[bike ? i : 0].add(_w.compose(_p.set(x, y + s.lift[i], z), _q, _one).premultiply(at));
        });
      }
      if (d < SHADE_TO && shades < this.shades.instanceMatrix.count) {
        // (flat on the ground, also under a motorcycle that leans)
        _f.set(0, 0, 1).applyQuaternion(s.turn);
        _l.set(_f.z, 0, -_f.x);
        if (_l.lengthSq() > 0.01) {
          _l.normalize(); _u.crossVectors(_f, _l);
          this.shades.setMatrixAt(shades++, _w.makeBasis(_l.multiplyScalar(M.shade[0]), _u, _f.multiplyScalar(M.shade[1])).setPosition(_p.copy(s.pos).sub(from).addScaledVector(_u, 0.03)));
        }
      }
      // --- for the picture's sharpness: how it moved since the last one
      if (this.moving.length < 4 && look < 90) {
        const now = new THREE.Matrix4().compose(s.pos, s.turn, _one);
        this.moving.push({ id: p.id, now, was: this.stood.get(p.id) ?? now, half: _p.fromArray(M.half).clone(), mid: new THREE.Vector3().fromArray(M.mid) });
      }
    }
    this.stood.clear();
    for (const m of this.moving) this.stood.set(m.id, m.now);
    this.shades.count = shades; this.shades.visible = shades > 0;
    if (shades) this.shades.instanceMatrix.needsUpdate = true;
    for (const m of all) m.end();
    for (const w of this.walkers) if (w.mesh.visible && w.mesh.morphTexture) w.mesh.morphTexture.needsUpdate = true;
    this.glows.end();
  }

  private walk(p: Person, from: THREE.Vector3) {
    const s = p.now;
    _q.setFromAxisAngle(Y, s.face);
    _w.compose(_p.copy(s.feet).sub(from), _q, _one);
    const look = clothes(p.id), k = this.walkers[0], i = p.away < NEAR_TO * 0.6 ? k.add(_w, look) : -1, m = i >= 0 ? k : this.walkers[1], j = i >= 0 ? i : m.add(_w, look);
    if (j < 0) return;
    // (the first of the other poses is the first moment of the walk; the last one sits)
    const w = _pose.morphTargetInfluences;
    w.fill(0);
    if (s.sits) w[STEPS] = 1;
    else { const t = (p.stride / (2 * Math.PI)) * STEPS, a = Math.floor(t) % STEPS, f = t - Math.floor(t); w[a] += p.pace * (1 - f); w[(a + 1) % STEPS] += p.pace * f; }
    m.mesh.setMorphAt(j, _pose as unknown as THREE.Mesh);
  }

  private lamps(at: THREE.Matrix4, M: Model, lit: number, brake: boolean) {
    _f.set(0, -0.02, 1).transformDirection(at); _u.set(0, 0.05, -1).transformDirection(at);
    const sides = M.lamp[0] > 0.05 ? [1, -1] : [0], back = M.tail[0] > 0.05 ? [1, -1] : [0];
    if (lit > 0) for (const s of sides) this.glows.add(_p.set(M.lamp[0] * s, M.lamp[1], M.lamp[2] + 0.06).applyMatrix4(at), _f, 2.6 * lit, 2.3 * lit, 1.8 * lit, 0.75);
    const red = 0.3 * lit + (brake ? 1 - 0.25 * lit : 0);
    for (const s of back) this.glows.add(_p.set(M.tail[0] * s, M.tail[1], M.tail[2] - 0.05).applyMatrix4(at), _u, red, 0.014 * red, 0.008 * red, clamp(0.34 + 0.2 * lit, 0, 1));
  }
}

const X = new THREE.Vector3(1, 0, 0), Y = new THREE.Vector3(0, 1, 0), _one = new THREE.Vector3(1, 1, 1);
const _at = new THREE.Matrix4(), _w = new THREE.Matrix4(), _m = new THREE.Matrix4(), _m2 = new THREE.Matrix4(), _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion();
const _p = new THREE.Vector3(), _f = new THREE.Vector3(), _l = new THREE.Vector3(), _u = new THREE.Vector3(), _ball = new THREE.Sphere(), _frustum = new THREE.Frustum();
const _c1 = new THREE.Color(), _c2 = new THREE.Color(), _coat: Coat = { paint: _c1, trim: _c2, rough: 1, metal: 0, lamps: 0, brake: 0, reverse: 0 }, _cloth: Coat = { ..._coat, rough: 0.9 };
/** (only its weights are read) */
const _pose = { morphTargetInfluences: new Array<number>(STEPS + 1).fill(0) };
