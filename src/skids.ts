// What the tyres leave behind. On loose ground, two tracks wherever the jeep goes, pressed in deeper where a wheel
// spins or slides; on the tarmac black rubber, but only where a tyre slides, spins or locks. One ring buffer of quads:
// the oldest are overwritten, and all of them fade in the end.
//
// A mark only darkens (or, along a rut's edge, lightens) what it lies on, so it needs no light of its own: it is right
// in the sun, in the ridges' shade, on sand, on snow, and at night.
import * as THREE from 'three';
import type { WheelState } from './vehicle';

const N = 9000; // quads
const W = 0.34; // m: the jeep's tread and the edges it pushes up
const STEP = 0.35, ROLL = 0.75; // m from one quad to the next: sliding, and just rolling along

export class Skids {
  readonly mesh: THREE.Mesh;
  private pos = new Float32Array(N * 4 * 3);
  /** 0 rubber .. 1 rut; how strong; how far along the track (m); when it was made */
  private mark = new Float32Array(N * 4 * 4);
  private next = 0;
  private last: (THREE.Vector3 | null)[] = [null, null, null, null];
  private lastA = [0, 0, 0, 0];
  private along = [0, 0, 0, 0];
  private t = 0;
  private dirty = { lo: N, hi: -1 };
  private uTime = { value: 0 };

  constructor() {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('aMark', new THREE.BufferAttribute(this.mark, 4).setUsage(THREE.DynamicDrawUsage));
    const idx = new Uint32Array(N * 6);
    for (let i = 0; i < N; i++) idx.set([i * 4, i * 4 + 2, i * 4 + 1, i * 4 + 1, i * 4 + 2, i * 4 + 3], i * 6);
    geo.setIndex(new THREE.BufferAttribute(idx, 1));
    geo.setDrawRange(0, 0);
    const mat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.CustomBlending, blendSrc: THREE.DstColorFactor, blendDst: THREE.ZeroFactor,
      polygonOffset: true,
      polygonOffsetFactor: -3,
      polygonOffsetUnits: -3,
      uniforms: { uTime: this.uTime },
      vertexShader: /* glsl */ `
        attribute vec4 aMark;
        uniform float uTime;
        varying vec4 vMark;
        varying vec2 vAt;
        void main() {
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          float age = uTime - aMark.w;
          vMark = vec4(aMark.x, aMark.y * (1.0 - smoothstep(110.0, 240.0, age)) * exp(mv.z / 130.0), aMark.z, -mv.z);
          vAt = vec2(float(gl_VertexID % 2) * 2.0 - 1.0, 0.0);
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: /* glsl */ `
        varying vec4 vMark;
        varying vec2 vAt;
        void main() {
          float x = abs(vAt.x);
          float tread = 1.0 - smoothstep(0.55, 0.72, x), edge = smoothstep(0.62, 0.78, x) * (1.0 - smoothstep(0.84, 1.0, x));
          // the blocks of the tyre, pressed into the sand; too fine to see from further off
          float block = smoothstep(0.35, 0.6, abs(fract(vMark.z * 7.0 + (vAt.x > 0.0 ? 0.0 : 0.5) + x * 0.6) * 2.0 - 1.0));
          float near = 1.0 - smoothstep(9.0, 24.0, vMark.w);
          vec3 rut = mix(vec3(1.0), vec3(0.66, 0.62, 0.6) * mix(1.0, 0.84 + 0.3 * block, near), tread) * (1.0 + 0.14 * edge);
          vec3 rubber = mix(vec3(1.0), vec3(0.24), 1.0 - smoothstep(0.5, 0.8, x));
          gl_FragColor = vec4(mix(vec3(1.0), mix(rubber, rut, vMark.x), vMark.y), 1.0);
        }`,
    });
    this.mesh = new THREE.Mesh(geo, mat);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 1;
  }

  /** forget where each wheel last left a mark (after a teleport) */
  reset() { this.last = [null, null, null, null]; }

  update(dt: number, wheels: WheelState[], ground: THREE.Vector3, speed: number, width = W) {
    this.t += dt;
    this.uTime.value = this.t;
    for (let i = 0; i < wheels.length; i++) {
      const w = wheels[i];
      const road = w.g.road && w.g.dirt < 0.5;
      const slide = Math.min(1, Math.max(0, (w.slip - (road ? 1.2 : 0.6)) / (road ? 4 : 3)));
      // (the back wheels roll over what the front ones left)
      const l = w.g.lies, soft = l ? 1 - l.ice : 1; // (nothing stays on ice; in mud and snow it goes deep)
      const roll = !road && !w.front && speed > 0.3 ? (w.g.road ? 0.3 + (l ? 0.45 * l.mud + 0.25 * l.snow - 0.2 * l.stones : 0) : 0.62) * soft : 0;
      const k = w.contact && w.g.water < 0.12 ? Math.max(road ? slide * 0.8 : slide * soft, roll) : 0;
      if (k <= 0.02) { this.last[i] = null; continue; }
      const p = w.hit;
      const prev = this.last[i];
      if (!prev) { this.last[i] = p.clone(); this.lastA[i] = 0; continue; }
      const d = prev.distanceTo(p);
      if (d < (k > roll ? STEP : ROLL)) continue;
      if (d > 4) { this.last[i] = p.clone(); continue; }
      // a quad from the last point to this one, flat on the ground
      const dir = _d.subVectors(p, prev).normalize();
      const side = _s.crossVectors(ground, dir).normalize().multiplyScalar(width / 2);
      const lift = 0.025;
      const q = this.next++ % N;
      const put = (j: number, v: THREE.Vector3, s: number, a: number, far: number) => {
        this.pos[(q * 4 + j) * 3] = v.x + side.x * s + ground.x * lift;
        this.pos[(q * 4 + j) * 3 + 1] = v.y + side.y * s + ground.y * lift;
        this.pos[(q * 4 + j) * 3 + 2] = v.z + side.z * s + ground.z * lift;
        this.mark.set([road ? 0 : 1, a, far, this.t], (q * 4 + j) * 4);
      };
      const from = this.along[i];
      this.along[i] = (from + d) % 1000;
      put(0, prev, -1, this.lastA[i], from); put(1, prev, 1, this.lastA[i], from); put(2, p, -1, k, from + d); put(3, p, 1, k, from + d);
      this.dirty.lo = Math.min(this.dirty.lo, q);
      this.dirty.hi = Math.max(this.dirty.hi, q);
      prev.copy(p);
      this.lastA[i] = k;
    }
    if (this.dirty.hi >= 0) {
      const g = this.mesh.geometry;
      g.setDrawRange(0, Math.min(this.next, N) * 6);
      for (const [name, size] of [['position', 12], ['aMark', 16]] as const) {
        const at = g.attributes[name] as THREE.BufferAttribute;
        at.clearUpdateRanges();
        at.addUpdateRange(this.dirty.lo * size, (this.dirty.hi - this.dirty.lo + 1) * size);
        at.needsUpdate = true;
      }
      this.dirty.lo = N; this.dirty.hi = -1;
    }
  }
}
const _d = new THREE.Vector3(), _s = new THREE.Vector3();
