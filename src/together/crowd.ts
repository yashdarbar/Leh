// What the others look like: their vehicles and themselves on foot, drawn many at once. Nobody near is ever drawn with more
// than a few thousand triangles, and somebody far off with a few hundred: a hundred people cost about as much as one real jeep.
// Their lamps do not light the road (there is only one real lamp in this game, yours): they are drawn as a glow, which can be
// seen from the other end of the valley.
import * as THREE from 'three';
import type { Camp } from '../camp';
import { clamp } from '../noise';
import { PHONE } from '../quality';
import { Bench, stance } from './bench';
import { Camps, FRONT, type Place } from './camps';
import { Lanterns } from './lanterns';
import { Many, pose, skin, type Coat } from './many';
import { SITS, STEPS, STOOL, type Model, type Models } from './models';
import type { Person } from './person';

/** how many are drawn in full and how many more with less, per kind; and how far each goes (m) */
const NEAR = PHONE ? 3 : 6, NEAR_TO = PHONE ? 24 : 42, MID = PHONE ? 10 : 24, MID_TO = PHONE ? 110 : 190, FAR_TO = 3200;
/** lamps can be seen this far (m); the shade under somebody is drawn up to here */
const LAMP_TO = 9000, SHADE_TO = 90;
/** how bright the lantern is that somebody works by */
const LANTERN = 1.1;
const MOST = 100;
/** everybody's jacket and cap, on foot and on the motorcycle */
const JACKETS = [0x34383b, 0x6b4333, 0x344658, 0x4b5038, 0x7a6434, 0x55313a, 0x39534f, 0x6a655a], CAPS = [0x6b3428, 0x23262a, 0x7d6a45, 0x3a4f5f, 0x5c5f61, 0x414b36];
const clothes = (id: number) => { _c1.set(JACKETS[id % JACKETS.length]); _c2.set(CAPS[(id * 5 + 1) % CAPS.length]); return Object.assign(_cloth, { paint: _c1, trim: _c2 }); };

/** what the light needs to know: what they reflect, and how much of it */
export interface Sky { tex: THREE.Texture | null; k: number }

/** the glow of their lamps: a square for each that always faces the eye */
export class Glows {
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
    const most = [NEAR, MID], per = model.at.length / model.wheels[0].length + (model.change ? 1 : 0); // (and the spare)
    this.body = model.body.map((g, i) => new Many(g, mat, most[i], i === 0 || !PHONE, 'painted'));
    this.wheels = model.wheels.map((w, i) => w.map((g) => new Many(g, mat, most[i] * per, i === 0, 'wheel')));
    this.rider = model.rider?.map((g, i) => new Many(g, mat, most[i], i === 0 || !PHONE, 'painted')) ?? null;
    this.far = new Many(model.far, mat, MOST, false, 'painted');
    this.riderFar = model.riderFar ? new Many(model.riderFar, mat, MOST, false, 'painted') : null;
    this.parts = [...this.body, ...this.wheels.flat(), ...(this.rider ?? []), this.far, ...(this.riderFar ? [this.riderFar] : [])];
  }
}

export class Crowd {
  /** all of it. It is moved along with the eye, and everybody has their place from there: so far from the middle of the map the
   *  card's numbers are too coarse to put somebody down without a tremble */
  readonly group = new THREE.Group();
  private fleets: Record<string, Fleet> = {};
  private walkers: Many[];
  private mat: THREE.MeshStandardMaterial; private matWalk: THREE.MeshStandardMaterial; private matCloth: THREE.MeshStandardMaterial;
  private glows = new Glows(MOST * 4);
  private bench: Bench; private lanterns: Lanterns;
  readonly camps: Camps;
  private shades: THREE.InstancedMesh;
  /** everybody of whom there is word, nearest first */
  readonly order: Person[] = [];
  /** the nearest vehicles drawn now, with where they stand now and a moment ago: for the picture's sharpness (upscale.ts) */
  readonly moving: { id: number; now: THREE.Matrix4; was: THREE.Matrix4; half: THREE.Vector3; mid: THREE.Vector3 }[] = [];
  private stood = new Map<number, THREE.Matrix4>();

  /** floor: how high the ground is there; tidy: clear away the stones there */
  constructor(models: Models, floor: (x: number, z: number) => number, tidy: (x: number, z: number, r: number) => void) {
    const cv = document.createElement('canvas');
    cv.width = cv.height = 64;
    const c = cv.getContext('2d')!, gr = c.createRadialGradient(32, 32, 4, 32, 32, 32);
    gr.addColorStop(0, '#fff'); gr.addColorStop(0.5, '#bbb'); gr.addColorStop(1, '#000');
    c.fillStyle = gr; c.fillRect(0, 0, 64, 64);
    this.lanterns = new Lanterns(floor);
    this.mat = skin(false, this.lanterns.lit); this.matWalk = skin(true, this.lanterns.lit); this.matCloth = skin(false, this.lanterns.lit, THREE.DoubleSide);
    this.bench = new Bench(this.mat, NEAR, floor);
    this.camps = new Camps(this.mat, this.matCloth, floor, tidy);
    for (const [id, m] of Object.entries(models.kinds)) this.fleets[id] = new Fleet(m, this.mat);
    this.walkers = models.walker.map((g, i) => new Many(g, this.matWalk, i ? MOST : NEAR * 2, i === 0, 'painted'));
    this.shades = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0x000000, alphaMap: new THREE.CanvasTexture(cv), transparent: true, opacity: 0.62, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }), 40);
    this.shades.frustumCulled = false; this.shades.renderOrder = 1; this.shades.count = 0; this.shades.matrixAutoUpdate = false;
    this.group.add(...this.all.map((m) => m.mesh), this.camps.group, this.shades, this.lanterns.pools, this.glows.mesh);
    this.group.matrixAutoUpdate = false;
  }
  private get all() { return [...Object.values(this.fleets).flatMap((f) => f.parts), ...this.walkers, ...this.bench.parts]; }

  model(ride: string) { return (this.fleets[ride] ?? this.fleets.jeep).model; }

  /** a drawing of each shape, so that the card has made itself ready before the first of them comes by */
  show(all: boolean) { this.camps.show(all); for (const m of [...this.all, ...this.camps.parts]) { m.mesh.visible = all; m.mesh.count = all ? 1 : 0; } this.shades.visible = all; this.shades.count = all ? 1 : 0; this.glows.mesh.visible = all; this.lanterns.pools.visible = all; this.lanterns.pools.count = all ? 1 : 0; }

  /** night: 0..1, how much the lamps are needed; sky: what they reflect; own: your camp */
  update(people: Iterable<Person>, camera: THREE.PerspectiveCamera, night: number, sky: Sky, own: Pick<Camp, 'stands' | 'warms'>) {
    for (const m of [this.mat, this.matWalk, this.matCloth]) {
      if (m.envMap !== sky.tex) { m.needsUpdate ||= !m.envMap !== !sky.tex; m.envMap = sky.tex; }
      m.envMapIntensity = sky.k;
    }
    const all = [...this.all, ...this.camps.parts], { camps } = this;
    for (const m of all) m.begin();
    camps.begin(); this.glows.begin(); this.lanterns.begin();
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
    const seen = (x: number, y: number, z: number, r: number) => _frustum.intersectsSphere(_ball.set(_p.set(x, y, z), r));
    for (const p of order) {
      const f = this.fleets[p.ride] ?? this.fleets.jeep, M = f.model, s = p.now, d = s.pos.distanceTo(camera.position), look = d * lens;
      camps.draw(p, from, camera.position, lens, night, this.glows, this.lanterns, seen);
      const seat = camps.seat(p), rides = !s.foot && !seat;
      if (!rides && p.away * lens < 600) this.walk(p, from, seat);
      if (d > LAMP_TO) continue;
      const at = _at.compose(_p.copy(s.pos).sub(from), s.turn, _one), lit = s.lamps ? night : 0;
      if (lit > 0 || s.brake) this.lamps(at, M, lit, s.brake);
      // (they see what they do there by a lantern, or by the torch on their head)
      if (s.job > 0 && night > 0 && M.change) {
        const torch = this.bench.lamp(p, M, at, from, _p), x = Math.sin(s.face), z = Math.cos(s.face);
        // (the torch shines where they look: you see it only when that is towards you)
        if (torch) _u.set(x, -0.35, z); else _u.copy(camera.position).sub(from).sub(_p);
        this.glows.add(_p, _u, 3 * night, 2.4 * night, 1.5 * night, 0.3);
        if (d < 150) this.lanterns.add(_p, from, (torch ? 0.7 : 1) * LANTERN * night, _p.x + (torch ? 0.9 * x : 0), _p.z + (torch ? 0.9 * z : 0));
      }
      // (near ones also when they are behind you: their shadow may not be)
      if (look > FAR_TO || (d > 60 && !_frustum.intersectsSphere(_ball.set(s.pos, 4)))) continue;
      const P = M.paints[p.paint % M.paints.length] ?? M.paints[0];
      _coat.paint = P.rgb; _coat.trim = P.stripe; _coat.rough = P.rough; _coat.metal = P.metal; _coat.lamps = lit; _coat.brake = s.brake ? 1 : 0; _coat.reverse = s.reverse ? 1 : 0;
      let lod = look < NEAR_TO ? 0 : look < MID_TO ? 1 : 2;
      while (lod < 2 && f.body[lod].add(at, _coat) < 0) lod++;
      if (lod === 2) { f.far.add(at, _coat); if (rides) f.riderFar?.add(at, clothes(p.id)); } else {
        if (rides) f.rider?.[lod].add(at, clothes(p.id));
        const W = f.wheels[lod], spin = p.rolled / M.wr, { bench } = this;
        if (M.change) bench.draw(p, M, at, from, W[0]);
        M.at.forEach(([x, y, z], i) => {
          if (bench.bare(p, i)) return;
          const bike = W.length > 1, flip = !bike && x < 0;
          _q.setFromAxisAngle(Y, (flip ? Math.PI : 0) + (bike || i > 1 ? 0 : s.steer)).multiply(_q2.setFromAxisAngle(X, flip ? -spin : spin));
          _w.compose(_p.set(x, y + s.lift[i], z), _q, _one).premultiply(at);
          W[bike ? i : 0].add(_w, null, M.wr, bench.flat(p, M, i, _w, from));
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
    camps.end(from, own);
    for (const m of all) m.end();
    for (const w of this.walkers) if (w.mesh.visible && w.mesh.morphTexture) w.mesh.morphTexture.needsUpdate = true;
    this.glows.end(); this.lanterns.end();
  }

  /** seat: the stool they sit on */
  private walk(p: Person, from: THREE.Vector3, seat: Place['stools'][0] | null) {
    const s = p.now;
    _q.setFromAxisAngle(Y, seat ? seat.face : s.face);
    if (seat) _p.set(seat.x + FRONT * Math.sin(seat.face), seat.y, seat.z + FRONT * Math.cos(seat.face)); else _p.copy(s.feet);
    _w.compose(_p.sub(from), _q, _one);
    const look = clothes(p.id), k = this.walkers[0], i = p.away < NEAR_TO * 0.6 ? k.add(_w, look) : -1, m = i >= 0 ? k : this.walkers[1], j = i >= 0 ? i : m.add(_w, look);
    if (j < 0) return;
    // (the first of the other poses is the first moment of the walk)
    const w = pose.morphTargetInfluences;
    w.fill(0);
    if (seat) w[STOOL] = 1;
    else if (s.sits) w[SITS] = 1;
    else { const t = (p.stride / (2 * Math.PI)) * STEPS, a = Math.floor(t) % STEPS, f = t - Math.floor(t); w[a] += p.pace * (1 - f); w[(a + 1) % STEPS] += p.pace * f; if (s.high) stance(p, w); }
    m.mesh.setMorphAt(j, pose as unknown as THREE.Mesh);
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
