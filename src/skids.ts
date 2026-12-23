// Tyre marks: where a tyre slides, spins or locks it leaves a mark, black rubber on the tarmac, a darker rut in
// the gravel. One ring buffer of quads for all four wheels; the oldest are overwritten, and every mark fades
// over a couple of minutes.
import * as THREE from 'three';
import type { WheelState } from './vehicle';

const N = 3000; // quads
const W = 0.24; // tread width

export class Skids {
  readonly mesh: THREE.Mesh;
  private pos = new Float32Array(N * 4 * 3);
  private col = new Float32Array(N * 4 * 4);
  private born = new Float32Array(N * 4);
  private next = 0;
  private last: (THREE.Vector3 | null)[] = [null, null, null, null];
  private lastA = [0, 0, 0, 0];
  private t = 0;
  private dirty = { lo: N, hi: -1 };
  readonly uTime = { value: 0 };

  constructor() {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('aCol', new THREE.BufferAttribute(this.col, 4).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('aBorn', new THREE.BufferAttribute(this.born, 1).setUsage(THREE.DynamicDrawUsage));
    const idx = new Uint32Array(N * 6);
    for (let i = 0; i < N; i++) idx.set([i * 4, i * 4 + 1, i * 4 + 2, i * 4 + 2, i * 4 + 1, i * 4 + 3], i * 6);
    geo.setIndex(new THREE.BufferAttribute(idx, 1));
    this.born.fill(-1e6);
    const mat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      fog: true,
      polygonOffset: true,
      polygonOffsetFactor: -3,
      polygonOffsetUnits: -3,
      uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, { uTime: { value: 0 } }]),
      vertexShader: /* glsl */ `
        attribute vec4 aCol;
        attribute float aBorn;
        uniform float uTime;
        varying vec4 vCol;
        varying vec2 vUv;
        #include <fog_pars_vertex>
        void main() {
          vCol = aCol;
          vCol.a *= 1.0 - smoothstep(60.0, 150.0, uTime - aBorn);
          vUv = vec2(float(gl_VertexID % 2), 0.0);
          vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
          gl_Position = projectionMatrix * mvPosition;
          #include <fog_vertex>
        }`,
      fragmentShader: /* glsl */ `
        varying vec4 vCol;
        varying vec2 vUv;
        #include <fog_pars_fragment>
        void main() {
          // soft edges across the tread, a little tread pattern along it
          float e = smoothstep(0.0, 0.25, vUv.x) * smoothstep(1.0, 0.75, vUv.x);
          gl_FragColor = vec4(vCol.rgb, vCol.a * e);
          #include <colorspace_fragment>
          #include <fog_fragment>
        }`,
    });
    this.uTime.value = 0;
    mat.uniforms.uTime = this.uTime;
    this.mesh = new THREE.Mesh(geo, mat);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 1;
  }

  /** forget where each wheel last left a mark (after a teleport) */
  reset() { this.last = [null, null, null, null]; }

  update(dt: number, wheels: WheelState[], ground: THREE.Vector3) {
    this.t += dt;
    this.uTime.value = this.t;
    for (let i = 0; i < 4; i++) {
      const w = wheels[i];
      const road = w.g.road && w.g.dirt < 0.5;
      // on loose ground the tyres dig a rut just by turning hard; on tarmac only a real slide marks it
      const k = w.contact && w.g.water < 0.2 ? Math.min(1, Math.max(0, (w.slip - (road ? 1.2 : 0.6)) / (road ? 4 : 3))) : 0;
      if (k <= 0.02) { this.last[i] = null; continue; }
      const p = w.hit;
      const prev = this.last[i];
      if (!prev) { this.last[i] = p.clone(); this.lastA[i] = k; continue; }
      const d = prev.distanceTo(p);
      if (d < 0.35) continue;
      if (d > 3) { this.last[i] = p.clone(); continue; }
      // a quad from the last point to this one, flat on the ground
      const dir = new THREE.Vector3().subVectors(p, prev).normalize();
      const side = new THREE.Vector3().crossVectors(ground, dir).normalize().multiplyScalar(W / 2);
      const lift = 0.025;
      const q = this.next++ % N;
      const o = q * 12;
      const put = (j: number, v: THREE.Vector3, s: number) => {
        this.pos[o + j * 3] = v.x + side.x * s + ground.x * lift;
        this.pos[o + j * 3 + 1] = v.y + side.y * s + ground.y * lift;
        this.pos[o + j * 3 + 2] = v.z + side.z * s + ground.z * lift;
      };
      put(0, prev, -1); put(1, prev, 1); put(2, p, -1); put(3, p, 1);
      const [r, g, b, a] = road ? [0.03, 0.03, 0.03, 0.55] : [0.22, 0.17, 0.12, 0.45];
      for (let j = 0; j < 4; j++) {
        const ka = j < 2 ? this.lastA[i] : k;
        this.col.set([r, g, b, a * ka], q * 16 + j * 4);
        this.born[q * 4 + j] = this.t;
      }
      this.dirty.lo = Math.min(this.dirty.lo, q);
      this.dirty.hi = Math.max(this.dirty.hi, q);
      prev.copy(p);
      this.lastA[i] = k;
    }
    if (this.dirty.hi >= 0) {
      const g = this.mesh.geometry;
      for (const [name, size] of [['position', 12], ['aCol', 16], ['aBorn', 4]] as const) {
        const at = g.attributes[name] as THREE.BufferAttribute;
        at.clearUpdateRanges();
        at.addUpdateRange(this.dirty.lo * size, (this.dirty.hi - this.dirty.lo + 1) * size);
        at.needsUpdate = true;
      }
      this.dirty.lo = N; this.dirty.hi = -1;
    }
  }
}
