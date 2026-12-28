import * as THREE from 'three';
import type { Flags } from './kit';
import type { WheelState } from './vehicle';
import { SUN_GLSL } from './light';
import { atTimes, inGrey } from './daytime';
import { noiseTexture } from './noisetex';
import { uDryHalf, uDryMid, uJeep } from './passair';

// The water a wheel throws up: sheets of drops that go out low to both sides of it, a few thrown up behind, and with more
// speed a fine spray that hangs in the air for a moment.
//
// Every card is a handful of drops. It gets its place, its way and its time when it leaves the wheel; from then on the
// graphics card works out where it is by itself (thrown, held back by the air, pulled down), so a splash costs next to nothing.

const G = 9.81;

export class Splash {
  readonly mesh: THREE.Mesh;
  private n: number;
  private next = 0;
  private due = 0;
  private last = -99;
  private geo = new THREE.InstancedBufferGeometry();
  private from: THREE.InstancedBufferAttribute; private go: THREE.InstancedBufferAttribute; private look: THREE.InstancedBufferAttribute;
  private time = { value: 0 };

  constructor(low: boolean, lamp: Flags['uniforms']) {
    const n = (this.n = low ? 150 : 340), attr = (size: number) => new THREE.InstancedBufferAttribute(new Float32Array(n * size).fill(-99), size).setUsage(THREE.DynamicDrawUsage) as THREE.InstancedBufferAttribute;
    this.geo.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3));
    this.geo.setIndex([0, 1, 2, 0, 2, 3]);
    this.geo.setAttribute('aFrom', (this.from = attr(4)));
    this.geo.setAttribute('aGo', (this.go = attr(4)));
    this.geo.setAttribute('aLook', (this.look = attr(4)));
    this.geo.instanceCount = n;
    const lit = new THREE.Color(1.0, 0.99, 0.97), shade = new THREE.Color(0xb4c8e4).multiplyScalar(0.62);
    atTimes(lit, [0xffdfba, 0.9], [0xf4b89c, 0.42], [0x8090c8, 0.14], [0xa8b4d8, 0.09]);
    atTimes(shade, [0xa8b4e0, 0.42], [0x9ca4d8, 0.22], [0x8090c8, 0.14], [0x8090c8, 0.06]);
    inGrey(shade, 0xd4d8e0, 0.7);
    this.mesh = new THREE.Mesh(this.geo, new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, fog: true,
      uniforms: {
        ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog), uTime: this.time, uLit: { value: lit }, uShade: { value: shade }, tNoise: { value: noiseTexture() },
        uJeep, uDryMid, uDryHalf, uHead: lamp.uHead, uHeadTo: lamp.uHeadTo,
      },
      vertexShader: /* glsl */ `
        attribute vec4 aFrom; // where it left the wheel, and when
        attribute vec4 aGo;   // its way (m/s), and how long it lasts (s)
        attribute vec4 aLook; // how wide it is, a number of its own, how much of it is only mist, the water's height
        uniform float uTime;
        uniform mat4 uJeep;
        uniform vec3 uDryMid, uDryHalf, uLightDir;
        uniform vec4 uHead, uHeadTo, uShadeA, uShadeB, uCloudMove;
        uniform highp sampler2D tShade[2];
        uniform sampler2D tCloud;
        varying vec2 vC;
        varying vec4 vLook; // age 0..1, its number, mist, how much of it is above the water
        varying vec3 vShine; // the sun on it, the lamps on it, the sun behind it
        #include <fog_pars_vertex>
        ${SUN_GLSL}
        void main() {
          float t = uTime - aFrom.w, age = t / max(aGo.w, 0.01), mist = aLook.z;
          gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
          vC = position.xy; vLook = vec4(age, aLook.y, mist, 1.0); vShine = vec3(0.0);
          vec4 mvPosition = vec4(0.0, 0.0, -1.0, 1.0);
          if (t >= 0.0 && age < 1.0) {
            float drag = mix(1.1, 4.5, mist), way = (1.0 - exp(-drag * t)) / drag;
            vec3 p = aFrom.xyz + aGo.xyz * way;
            p.y -= 0.5 * ${G.toFixed(2)} * mix(1.0, 0.12, mist) * t * t;
            vec3 v = aGo.xyz * exp(-drag * t); v.y -= ${G.toFixed(2)} * mix(1.0, 0.12, mist) * t;
            float r = aLook.x * (1.0 + mix(1.6, 2.4, mist) * sqrt(age));
            vec3 j = abs((uJeep * vec4(p, 1.0)).xyz - uDryMid) - uDryHalf; // (none comes in where you sit)
            mvPosition = viewMatrix * vec4(p, 1.0);
            vec2 on = (mat3(viewMatrix) * v).xy; // drawn out the way it flies
            float s = length(on);
            vec2 a = s > 0.1 ? on / s : vec2(1.0, 0.0);
            float draw = 1.0 + min(s * 0.09, 0.9) * (1.0 - mist);
            mvPosition.xy += a * position.x * r * draw + vec2(-a.y, a.x) * position.y * r;
            vLook.w = smoothstep(-0.12, 0.05, p.y - aLook.w) * smoothstep(0.7, 1.8, -mvPosition.z) * step(-0.05, max(j.x, max(j.y, j.z)));
            vec3 to = p - uHead.xyz, eye = normalize(p - cameraPosition);
            float d2 = dot(to, to);
            vShine = vec3(ridgeSun(p) * cloudSun(p), uHead.w * 0.2 / max(d2, 6.0) * smoothstep(uHeadTo.w, min(uHeadTo.w + 0.07, 1.0), dot(to, uHeadTo.xyz) / sqrt(d2)), pow(max(dot(eye, uLightDir), 0.0), 6.0));
            if (vLook.w > 0.01) gl_Position = projectionMatrix * mvPosition;
          }
          #include <fog_vertex>
        }`,
      fragmentShader: /* glsl */ `
        uniform vec3 uLit, uShade;
        uniform sampler2D tNoise;
        varying vec2 vC;
        varying vec4 vLook;
        varying vec3 vShine;
        #include <fog_pars_fragment>
        float hash(vec2 p) { p = fract(p * vec2(0.1031, 0.1030)); p += dot(p, p.yx + 33.33); return fract((p.x + p.y) * p.x); }
        // drops, one to a square, of all sizes; too far off to tell them apart: as much of them as there is
        float drops(vec2 q, float some) {
          vec2 i = floor(q), f = fract(q) - 0.5;
          float h = hash(i), r = 0.1 + 0.26 * hash(i + 31.7) * hash(i + 11.3), far = fwidth(q.x) + fwidth(q.y);
          float d = length(f - (vec2(hash(i + 5.1), hash(i + 9.7)) - 0.5) * 0.5);
          return mix(step(h, some) * smoothstep(r + 0.05, r - 0.03, d), some * 0.09, smoothstep(0.5, 1.4, far));
        }
        void main() {
          float r2 = dot(vC, vC);
          if (r2 > 1.0) discard;
          float age = vLook.x, mist = vLook.z, rim = 1.0 - r2;
          // a thin torn skin of water at first; it falls apart into drops; and the finest of it hangs there as mist
          vec4 a = texture2D(tNoise, vC * vec2(0.12, 0.3) + vLook.y * 7.3), b = texture2D(tNoise, vC * vec2(0.4, 0.9) + vLook.y * 3.1 + 0.4);
          float n = a.r * 0.5 + b.r * 0.5, th = mix(0.42, 0.72, smoothstep(0.0, 0.5, age)) + 0.14 * r2;
          float skin = smoothstep(th, th + 0.12, n) * 0.5 * (1.0 - smoothstep(0.15, 0.6, age));
          vec2 q = vC * vec2(4.2, 5.6) * (1.0 - 0.25 * age) + vLook.y * 57.0;
          float wet = max(drops(q, 0.75 * rim + 0.1), 0.85 * drops(q * 2.3 + 3.3, 0.7 * rim)) * 0.8;
          float veil = rim * rim * (0.35 + n) * mix(0.05 * (1.0 - age), 0.12, mist);
          float k = (max(skin, wet) * (1.0 - mist) + veil) * vLook.w * smoothstep(0.0, 0.08, age) * (1.0 - smoothstep(0.6, 1.0, age));
          if (k < 0.004) discard;
          vec3 c = mix(uShade, uLit * (0.6 + 0.4 * wet + 0.25 * b.g), vShine.x) + uLit * vShine.x * vShine.z * 0.9 + min(vShine.y, 1.4) * vec3(1.0, 0.9, 0.72) * 0.8;
          gl_FragColor = vec4(c, k);
          #include <colorspace_fragment>
          #include <fog_fragment>
        }`,
    }));
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 3; // (over the water it came out of)
    this.mesh.matrixAutoUpdate = false;
    this.mesh.visible = false;
  }

  /** wheels: those of the vehicle; v: its way (m/s); wide: half as wide as one of its tyres (m) */
  update(t: number, dt: number, wheels: WheelState[], v: THREE.Vector3, wide: number) {
    this.time.value = t;
    const speed = Math.hypot(v.x, v.z), R = Math.random, start = this.next;
    if (speed > 1.6) {
      const fx = v.x / speed, fz = v.z / speed, hard = Math.min(1, (speed - 1.2) / 9);
      for (let i = 0; i < wheels.length; i++) {
        const w = wheels[i], deep = w.g.water;
        if (!w.contact || deep < 0.03 || deep > 0.7) continue;
        this.due += dt * (this.n / 340) * (30 + 26 * Math.min(speed, 13)) * Math.min(1, deep / 0.1) * (w.front ? 1 : 0.7) * Math.min(1, wide / 0.09);
        while (this.due >= 1) {
          this.due--;
          // to both sides, more of it low and far, some of it up behind the tyre
          const side = R() < 0.5 ? -1 : 1, back = R() * dt, mist = R() < 0.1 + 0.16 * hard ? 1 : 0, up = R() < 0.24 ? 1 : 0;
          const out = side * (up ? 0.25 : 1) * (0.7 + 0.42 * speed * (0.35 + 0.65 * R())), on = speed * (up ? 0.3 + 0.3 * R() : 0.32 + 0.4 * R()), rise = Math.min(4.6, (0.7 + speed * (up ? 0.34 : 0.21)) * (0.45 + 0.75 * R()));
          const k = this.next++ % this.n, o = k * 4, x = w.hit.x - v.x * back + fz * side * wide * R(), z = w.hit.z - v.z * back - fx * side * wide * R(), top = w.g.h + deep;
          (this.from.array as Float32Array).set([x, top + 0.02, z, t - back], o);
          (this.go.array as Float32Array).set([fx * on + fz * out, rise, fz * on - fx * out, mist ? 0.7 + 0.5 * R() : Math.min(1.1, (2 * rise) / G + 0.12 + 0.1 * R())], o);
          (this.look.array as Float32Array).set([mist ? 0.22 + 0.2 * hard : 0.07 + 0.1 * R() + 0.09 * hard, R(), mist, top], o);
          this.last = t;
        }
      }
    }
    this.mesh.visible = t - this.last < 1.6;
    if (this.next !== start) for (const a of [this.from, this.go, this.look]) a.needsUpdate = true;
  }
}
