import * as THREE from 'three';
import type { Flags } from './kit';
import type { WheelState } from './vehicle';
import { SUN_GLSL } from './light';
import { atTimes } from './daytime';
import { noiseTexture } from './noisetex';
import { uDryHalf, uDryMid, uJeep } from './passair';

// What the tyres throw up on the trail above Spangmik (trail.ts): lumps of mud, crumbs of snow, chips of ice where they
// slip on it, and small stones. (The fine snow in the air is a Dust: main.ts.)
//
// Each is a small card with a lump drawn on it. It gets its place, its way and its colour when it leaves the wheel, and the
// graphics card works out the rest by itself, as with the water (splash.ts).

const G = 9.81;
type Kind = 'mud' | 'snow' | 'ice' | 'stones';
/** of each: how big (m), its colour, how many a second at a walk and for each m/s more, and for each m/s of slip; how high it flies */
const KINDS: Record<Kind, { size: [number, number]; color: number[]; rate: [number, number, number]; up: number }> = {
  mud: { size: [0.014, 0.055], color: [0.13, 0.094, 0.068], rate: [3, 9, 14], up: 0.36 },
  snow: { size: [0.01, 0.04], color: [0.8, 0.84, 0.9], rate: [0, 5.5, 13], up: 0.24 },
  ice: { size: [0.006, 0.02], color: [0.56, 0.68, 0.76], rate: [0, 0, 11], up: 0.26 },
  stones: { size: [0.008, 0.024], color: [0.2, 0.18, 0.16], rate: [0, 0.9, 4], up: 0.24 },
};

export class Clods {
  readonly mesh: THREE.Mesh;
  private n: number;
  private next = 0;
  private due = 0;
  private last = -99;
  private from: THREE.InstancedBufferAttribute; private go: THREE.InstancedBufferAttribute; private look: THREE.InstancedBufferAttribute;
  private time = { value: 0 };

  constructor(low: boolean, lamp: Flags['uniforms']) {
    const n = (this.n = low ? 110 : 260), geo = new THREE.InstancedBufferGeometry();
    const attr = (size: number) => new THREE.InstancedBufferAttribute(new Float32Array(n * size).fill(-99), size).setUsage(THREE.DynamicDrawUsage) as THREE.InstancedBufferAttribute;
    geo.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3));
    geo.setIndex([0, 1, 2, 0, 2, 3]);
    geo.setAttribute('aFrom', (this.from = attr(4)));
    geo.setAttribute('aGo', (this.go = attr(4)));
    geo.setAttribute('aLook', (this.look = attr(4)));
    geo.instanceCount = n;
    const lit = new THREE.Color(), shade = new THREE.Color();
    atTimes(lit, [0xffe8cc, 1.5], [0xffcfa8, 0.75], [0x8090c8, 0.12], [0xa8b4d8, 0.09]);
    atTimes(shade, [0xb0bce8, 0.5], [0x9ca4d8, 0.26], [0x8090c8, 0.13], [0x8090c8, 0.055]);
    this.mesh = new THREE.Mesh(geo, new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, fog: true,
      uniforms: {
        ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog), uTime: this.time, uLit: { value: lit }, uShade: { value: shade }, tNoise: { value: noiseTexture() },
        uJeep, uDryMid, uDryHalf, uHead: lamp.uHead, uHeadTo: lamp.uHeadTo,
      },
      vertexShader: /* glsl */ `
        attribute vec4 aFrom; // where it left the wheel, and when
        attribute vec4 aGo;   // its way (m/s), and how long it lasts (s)
        attribute vec4 aLook; // its size, its colour in one number, a number of its own, the ground's height
        uniform float uTime;
        uniform mat4 uJeep;
        uniform vec3 uDryMid, uDryHalf, uLightDir;
        uniform vec4 uHead, uHeadTo, uShadeA, uShadeB, uCloudMove;
        uniform highp sampler2D tShade[2];
        uniform sampler2D tCloud;
        varying vec2 vC;
        varying vec3 vTint, vToSun, vLook; // vLook: its number, the sun on it, the lamps on it
        #include <fog_pars_vertex>
        ${SUN_GLSL}
        void main() {
          float t = uTime - aFrom.w;
          gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
          vC = position.xy; vTint = vec3(0.0); vToSun = mat3(viewMatrix) * uLightDir; vLook = vec3(0.0);
          vec4 mvPosition = vec4(0.0, 0.0, -1.0, 1.0);
          if (t >= 0.0 && t < aGo.w) {
            float way = (1.0 - exp(-0.7 * t)) / 0.7;
            vec3 p = aFrom.xyz + aGo.xyz * way;
            p.y = max(p.y - ${(G / 2).toFixed(3)} * t * t, aLook.w + aLook.x * 0.4); // (and there it lies, for the moment that is left)
            vec3 j = abs((uJeep * vec4(p, 1.0)).xyz - uDryMid) - uDryHalf; // (none comes in where you sit)
            mvPosition = viewMatrix * vec4(p, 1.0);
            // never less than a pixel or so wide, but thinner then; and gone at its end
            float r = aLook.x * (1.0 - smoothstep(aGo.w - 0.15, aGo.w, t)), turn = aLook.z * 40.0 + t * (aLook.z - 0.5) * 30.0;
            mvPosition.xy += mat2(cos(turn), sin(turn), -sin(turn), cos(turn)) * position.xy * r;
            float k = floor(aLook.y / 65536.0);
            vTint = vec3(k, floor((aLook.y - k * 65536.0) / 256.0), mod(aLook.y, 256.0)) / 255.0;
            vec3 to = p - uHead.xyz;
            float d2 = dot(to, to);
            vLook = vec3(aLook.z, ridgeSun(p) * cloudSun(p), uHead.w * 0.16 / max(d2, 6.0) * smoothstep(uHeadTo.w, min(uHeadTo.w + 0.07, 1.0), dot(to, uHeadTo.xyz) / sqrt(d2)));
            if (max(j.x, max(j.y, j.z)) > -0.05 && mvPosition.z < -0.6) gl_Position = projectionMatrix * mvPosition;
          }
          #include <fog_vertex>
        }`,
      fragmentShader: /* glsl */ `
        uniform vec3 uLit, uShade;
        uniform sampler2D tNoise;
        varying vec2 vC;
        varying vec3 vTint, vToSun, vLook;
        #include <fog_pars_fragment>
        void main() {
          vec4 n = texture2D(tNoise, vC * 0.09 + vLook.x * 7.7);
          float edge = 0.5 + 0.9 * (n.r - 0.25), r = length(vC) / clamp(edge, 0.35, 0.98), f = fwidth(r), a = 1.0 - smoothstep(1.0 - f, 1.0 + 0.5 * f, r);
          if (a < 0.02) discard;
          vec3 nrm = normalize(vec3(vC + (n.gb - 0.5) * 1.6, sqrt(max(1.0 - r * r, 0.0)) + 0.2));
          vec3 c = vTint * (uShade * (0.8 + 0.25 * nrm.y) + uLit * vLook.y * max(dot(nrm, vToSun), 0.0) + min(vLook.z, 1.6) * vec3(1.0, 0.9, 0.72) * max(nrm.z, 0.0));
          gl_FragColor = vec4(c, a);
          #include <colorspace_fragment>
          #include <fog_fragment>
        }`,
    }));
    this.mesh.frustumCulled = false;
    this.mesh.matrixAutoUpdate = false;
    this.mesh.visible = false;
  }

  /** wheels: those of the vehicle; v: its way (m/s); wide: half as wide as one of its tyres (m) */
  update(t: number, dt: number, wheels: WheelState[], v: THREE.Vector3, wide: number) {
    this.time.value = t;
    const speed = Math.hypot(v.x, v.z), start = this.next, R = Math.random;
    for (const w of wheels) {
      const l = w.contact && w.g.water < 0.02 ? w.g.lies : null;
      if (!l || (speed < 1.2 && w.slip < 1)) continue;
      const fx = Math.sin(w.steer), fast = Math.min(speed, 14), slip = Math.min(w.slip, 8);
      for (const kind in KINDS) {
        const k = KINDS[kind as Kind], much = l[kind as Kind];
        if (much < 0.1) continue;
        this.due += dt * (this.n / 260) * much * (k.rate[0] + k.rate[1] * fast + k.rate[2] * slip) * Math.min(1, wide / 0.09);
        while (this.due >= 1) {
          this.due--;
          // off the back of the tyre: with the vehicle, but slower, and a little to the sides
          const back = R() * dt, s = Math.max(speed, 0.1), dx = v.x / s, dz = v.z / s, on = speed * (0.35 + 0.4 * R()) - slip * 0.45 * R(), out = (R() - 0.5) * (1 + 0.3 * fast + 0.3 * slip) + fx;
          const rise = (0.5 + k.up * (fast + 0.8 * slip) * R()) * (0.6 + 0.6 * R()), size = k.size[0] + (k.size[1] - k.size[0]) * R() ** 2.2, tone = 0.72 + 0.5 * R(), c = k.color.map((q) => Math.round(Math.min(1, q * tone) * 255));
          const o = (this.next++ % this.n) * 4, q = wide * (R() * 2 - 1);
          (this.from.array as Float32Array).set([w.hit.x - v.x * back + dz * q, w.hit.y + 0.05 + 0.08 * R(), w.hit.z - v.z * back - dx * q, t - back], o);
          (this.go.array as Float32Array).set([dx * on + dz * out, rise, dz * on - dx * out, Math.min(1.6, (2 * rise) / G + 0.3 + 0.3 * R())], o);
          (this.look.array as Float32Array).set([size, c[0] * 65536 + c[1] * 256 + c[2], R(), w.hit.y], o);
          this.last = t;
        }
      }
    }
    this.mesh.visible = t - this.last < 1.7;
    if (this.next !== start) for (const a of [this.from, this.go, this.look]) a.needsUpdate = true;
  }
}
