import * as THREE from 'three';
import { atTimes } from './daytime';
import { noiseTexture } from './noisetex';
import { SUN_GLSL } from './light';
import { WIND, WIND_SPEED, gustAt } from './wind';

// The dust a jeep raises on a dirt road, and in white the smoke of its tyres on tarmac.
//
// Each puff is a flat card turned to the camera, with a ragged cloud drawn on it: the noise eats into it from the edge,
// further as it ages, so it frays and thins out instead of fading as a disc. It leaves the wheel small and thick, swells,
// slows in the air and then goes with the wind (wind.ts: the same gusts as in the grass and the trees), so that a long trail hangs
// over the road behind and leans away from it. The side towards the sun is lit, and against a low sun it glows.

export interface DustOpts { color?: number; opacity?: number; /** how wide a puff gets (m) */ wide?: number; /** how long it lasts (s) */ life?: number; count?: number; /** how much of the wind it takes */ light?: number; /** how far behind the wheel it starts (m), so that it does not hide the tyre */ behind?: number }

export class Dust {
  readonly mesh: THREE.Mesh;
  private geo = new THREE.InstancedBufferGeometry();
  private n: number;
  private life: number;
  private wide: number;
  private light: number;
  private behind: number;
  // each puff: where it is, how it moves, its age and life (s), its size at first and at last, its turn, the ground
  // under it, and the colour of the earth it came from
  private p: { x: number; y: number; z: number; vx: number; vy: number; vz: number; age: number; life: number; r0: number; r1: number; turn: number; spin: number; seed: number; ground: number; tint: number[] }[] = [];
  private place: THREE.InstancedBufferAttribute;
  private look: THREE.InstancedBufferAttribute;
  private tint: THREE.InstancedBufferAttribute;
  private next = 0;
  private wheel = 0;
  private acc = 0;

  /** earth: the colour of the ground at a place, if the dust takes after it */
  constructor({ color = 0xcdb69a, opacity = 0.38, wide = 2.9, life = 4.4, count = 150, light = 1, behind = 0 }: DustOpts = {}, private earth?: (x: number, z: number, out: number[]) => void) {
    this.n = count; this.life = life; this.wide = wide; this.light = light; this.behind = behind;
    // lit by the sun where it reaches, by the sky alone in the ridges' shade
    const c = new THREE.Color(color), shade = c.clone().multiply(new THREE.Color(0xc0d0f0)).multiplyScalar(0.55);
    const by = (hex: number, k: number) => new THREE.Color(hex).multiply(c).multiplyScalar(k);
    atTimes(c, by(0xffe8cc, 0.8), by(0xffdcc4, 0.36), by(0x8090c8, 0.12), by(0xa8b4d8, 0.08));
    atTimes(shade, by(0xa8b4e8, 0.34), by(0x98a0d8, 0.16), by(0x8090c8, 0.12), by(0x8090c8, 0.05));
    const attr = (size: number) => new THREE.InstancedBufferAttribute(new Float32Array(count * size), size).setUsage(THREE.DynamicDrawUsage) as THREE.InstancedBufferAttribute;
    this.geo.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3));
    this.geo.setIndex([0, 1, 2, 0, 2, 3]);
    this.geo.setAttribute('aPlace', (this.place = attr(4)));
    this.geo.setAttribute('aLook', (this.look = attr(4)));
    this.geo.setAttribute('aTint', (this.tint = attr(3)));
    this.geo.instanceCount = 0;
    this.mesh = new THREE.Mesh(this.geo, new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      fog: true,
      uniforms: { ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog), uColor: { value: c }, uShade: { value: shade }, uOpacity: { value: opacity }, tNoise: { value: noiseTexture() } },
      vertexShader: /* glsl */ `
        attribute vec4 aPlace; // x, y, z, radius
        attribute vec4 aLook;  // age 0..1, turn, seed, the ground's height
        attribute vec3 aTint;
        uniform vec4 uShadeA, uShadeB;
        uniform vec3 uLightDir;
        uniform highp sampler2D tShade[2];
        uniform sampler2D tCloud;
        uniform vec4 uCloudMove;
        varying vec2 vC, vQ;
        varying vec3 vTint, vLight, vWay;
        varying vec4 vPuff; // age, seed, sun, how much of it the camera sees
        varying float vUp;
        #include <fog_pars_vertex>
        ${SUN_GLSL}
        void main() {
          vec4 mvPosition = viewMatrix * vec4(aPlace.xyz, 1.0);
          float far = -mvPosition.z;
          vC = position.xy;
          float s = sin(aLook.y), c = cos(aLook.y);
          vQ = mat2(c, s, -s, c) * position.xy;
          mvPosition.xy += position.xy * aPlace.w;
          vUp = aPlace.y + (transpose(mat3(viewMatrix)) * vec3(position.xy * aPlace.w, 0.0)).y - aLook.w;
          vTint = aTint;
          vLight = mat3(viewMatrix) * uLightDir;
          vWay = mvPosition.xyz;
          // (one right in front of the camera would only be a veil over everything)
          vPuff = vec4(aLook.x, aLook.z, ridgeSun(aPlace.xyz) * cloudSun(aPlace.xyz), smoothstep(1.5, 6.0, far));
          gl_Position = vPuff.w > 0.0 ? projectionMatrix * mvPosition : vec4(2.0, 2.0, 2.0, 1.0);
          #include <fog_vertex>
        }`,
      fragmentShader: /* glsl */ `
        uniform vec3 uColor, uShade;
        uniform float uOpacity;
        uniform sampler2D tNoise;
        varying vec2 vC, vQ;
        varying vec3 vTint, vLight, vWay;
        varying vec4 vPuff;
        varying float vUp;
        #include <fog_pars_fragment>
        void main() {
          float r2 = dot(vC, vC), age = vPuff.x;
          if (r2 > 1.0) discard;
          vec4 big = texture2D(tNoise, vQ * 0.16 + vPuff.y), fine = texture2D(tNoise, vQ * 0.42 + vPuff.y * 3.7 + age * 0.12);
          float n = big.r * 0.6 + fine.r * 0.4;
          float thick = (1.0 - r2) * 1.25 - (1.0 - smoothstep(0.25, 0.75, n)) * mix(0.55, 1.2, age);
          float a = smoothstep(0.0, 0.75, thick);
          a *= smoothstep(0.0, 0.05, age) * pow(1.0 - age, 1.25) * smoothstep(-0.05, 0.6, vUp) * vPuff.w * uOpacity;
          if (a < 0.004) discard;
          // round, and lumpy: lit from the sun's side; thin edges against the sun let it through
          vec3 nrm = normalize(vec3(vC + (vec2(big.g, big.b) - 0.5) * 1.4, sqrt(1.0 - r2) + 0.25));
          float lit = 0.62 + 0.5 * dot(nrm, vLight);
          float through = pow(max(dot(normalize(vWay), vLight), 0.0), 5.0) * (1.0 - 0.6 * clamp(thick, 0.0, 1.0));
          vec3 c = mix(uShade, uColor * (lit + 1.1 * through), vPuff.z) * vTint;
          gl_FragColor = vec4(c, a);
          #include <colorspace_fragment>
          #include <fog_fragment>
        }`,
    }));
    this.mesh.frustumCulled = false;
    this.mesh.matrixAutoUpdate = false;
    this.mesh.visible = false;
  }

  /** rate: how hard the wheels are raising it (0 to about 200) */
  update(dt: number, emitters: THREE.Vector3[], rate: number, carVel: THREE.Vector3) {
    this.acc += 30 * (1 - Math.exp(-rate / 60)) * dt * (this.n / 150);
    const R = Math.random, base = _base, lag = this.behind / Math.max(1, Math.hypot(carVel.x, carVel.z));
    while (this.acc > 1 && emitters.length) {
      this.acc -= 1;
      const e = emitters[this.wheel++ % emitters.length], back = R() * dt + lag, tint = [1, 1, 1];
      if (this.earth) {
        this.earth(e.x, e.z, base);
        const l = (base[0] + base[1] + base[2]) / 3 + 1e-3;
        tint[0] = 0.5 + 0.5 * (base[0] / l) / 1.31; tint[1] = 0.5 + 0.5 * (base[1] / l) / 1.03; tint[2] = 0.5 + 0.5 * (base[2] / l) / 0.66;
      }
      this.p[this.next++ % this.n] = {
        x: e.x - carVel.x * back + (R() - 0.5) * 0.4, y: e.y + 0.15, z: e.z - carVel.z * back + (R() - 0.5) * 0.4,
        vx: carVel.x * 0.28 + (R() - 0.5) * 1.8, vy: 0.5 + R() * 1.1, vz: carVel.z * 0.28 + (R() - 0.5) * 1.8,
        age: 0, life: this.life * (0.65 + 0.7 * R()), r0: 0.35 + 0.25 * R(), r1: this.wide * (0.7 + 0.6 * R()), turn: R() * 6.28, spin: (R() - 0.5) * 0.5, seed: R(), ground: e.y - 0.1, tint,
      };
    }
    const P = this.place.array as Float32Array, A = this.look.array as Float32Array, C = this.tint.array as Float32Array, slow = Math.exp(-dt * 1.5);
    let k = 0;
    for (const q of this.p) {
      if ((q.age += dt) > q.life) continue;
      const a = q.age / q.life;
      // the wind takes it once its own way is spent; it comes in gusts, and is stronger a little above the ground
      const w = this.light * (0.35 + 1.8 * gustAt(q.x, q.z)) * (0.5 + 0.5 * Math.min(1, (q.y - q.ground) / 1.5));
      q.vx = WIND.x * w + (q.vx - WIND.x * w) * slow; q.vz = WIND.y * w + (q.vz - WIND.y * w) * slow; q.vy = 0.12 + (q.vy - 0.12) * slow;
      q.x += q.vx * dt; q.y += q.vy * dt; q.z += q.vz * dt;
      P.set([q.x, q.y, q.z, q.r0 + (q.r1 - q.r0) * (1 - Math.exp(-2.6 * a)) / 0.926], k * 4);
      A.set([a, q.turn + q.spin * q.age, q.seed, q.ground], k * 4);
      C.set(q.tint, k * 3);
      k++;
    }
    this.geo.instanceCount = k;
    this.mesh.visible = k > 0;
    if (k) for (const at of [this.place, this.look, this.tint]) at.needsUpdate = true;
  }
}
const _base: number[] = [];

/** What the gusts lift off the bare valley floors round the camera: a few thin low puffs that run with the wind as a
 *  front goes by. bare: whether there is loose dry ground at a place, and how high it lies. */
export class LandDust {
  readonly dust: Dust;
  private at: THREE.Vector3[] = [];
  private spots = [0, 1, 2, 3].map(() => new THREE.Vector3());
  private way = new THREE.Vector3();
  private vel = new THREE.Vector3(WIND.x * WIND_SPEED, 0, WIND.y * WIND_SPEED);

  constructor(low: boolean, earth: (x: number, z: number, out: number[]) => void, private bare: (x: number, z: number) => number | null) {
    this.dust = new Dust({ opacity: 0.15, wide: 6.5, life: 4.6, count: low ? 22 : 44, light: 2.2 }, earth);
  }

  update(dt: number, camera: THREE.Camera, jeep: THREE.Vector3) {
    this.at.length = 0;
    const f = camera.getWorldDirection(this.way), yaw = Math.atan2(f.x, f.z);
    for (const p of this.spots) {
      const a = yaw + (Math.random() - 0.5) * 2.2, r = 16 + 64 * Math.random(), x = camera.position.x + Math.sin(a) * r, z = camera.position.z + Math.cos(a) * r;
      if (gustAt(x, z) < 0.85 || Math.hypot(x - jeep.x, z - jeep.z) < 14) continue;
      const y = this.bare(x, z);
      if (y !== null) this.at.push(p.set(x, y, z));
    }
    this.dust.update(dt, this.at, this.at.length ? 60 * this.at.length : 0, this.vel);
  }
}
