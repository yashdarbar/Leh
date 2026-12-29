// The brake lights. A pressed brake does not just turn the red glass a little brighter: behind it a second bulb comes on, five
// times as strong as the tail light's. So the glass gets a hot middle, there is a red glow round it in the air, and red light
// falls on what is behind (the road, a wall, the spare wheel): that last part is in light.ts, for every surface.
import * as THREE from 'three';
import { tailAt, tailOut, tailWay } from './light';

type XYZ = [number, number, number];

/** the bulbs behind the red glass, on the left (the right side has the same; x = 0: there is only the one), in the body's own
 *  frame; and how far round a bulb its glass goes (m): red glass further off only shines back, and has no light of its own */
export interface Tail { bulbs: XYZ[]; reach: number }

const gl = (n: number) => n.toFixed(4);
const { smoothstep } = THREE.MathUtils;

export class StopLamps {
  /** the glow round the lamps */
  readonly glow: THREE.Mesh;
  /** how bright the brakes make the glass, and the bulb in it */
  private lit = { value: new THREE.Vector2() };
  private mat: THREE.ShaderMaterial;
  private mid = new THREE.Vector3();

  constructor(private tail: Tail) {
    // a square round each lamp that always faces the eye
    const lamp = tail.bulbs.reduce((v, b) => v.add(new THREE.Vector3(...b)), new THREE.Vector3()).divideScalar(tail.bulbs.length), sides = lamp.x > 0 ? [1, -1] : [0];
    this.mid.copy(lamp);
    const at: number[] = [], corner: number[] = [], idx: number[] = [];
    for (const s of sides) {
      const b = at.length / 3;
      for (const [u, v] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { at.push(lamp.x * s, lamp.y, lamp.z); corner.push(u, v); }
      idx.push(b, b + 1, b + 2, b, b + 2, b + 3);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(at, 3));
    geo.setAttribute('corner', new THREE.Float32BufferAttribute(corner, 2));
    geo.setIndex(idx);
    this.mat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
      uniforms: { uGlow: { value: 0 }, uWide: { value: 0.4 } },
      vertexShader: /* glsl */ `
        attribute vec2 corner;
        uniform float uWide;
        varying vec2 vAt;
        varying float vSeen;
        void main() {
          vec4 p = modelViewMatrix * vec4(position, 1.0);
          float far = max(length(p.xyz), 0.01);
          vec3 back = normalize((modelViewMatrix * vec4(0.0, 0.0, -1.0, 0.0)).xyz);
          vSeen = smoothstep(0.0, 0.55, dot(back, -p.xyz / far)) * exp(-0.0008 * far) * smoothstep(0.3, 1.2, far);
          p.xyz *= 1.0 - 0.3 / max(far, 1.0); // (in front of the body)
          p.xy += corner * uWide;
          vAt = corner;
          gl_Position = projectionMatrix * p;
        }`,
      fragmentShader: /* glsl */ `
        uniform float uGlow;
        varying vec2 vAt;
        varying float vSeen;
        void main() {
          float r2 = dot(vAt, vAt);
          if (r2 > 1.0) discard;
          float edge = (1.0 - r2) * (1.0 - r2);
          gl_FragColor = vec4(vec3(1.0, 0.012, 0.006) * uGlow * vSeen * edge * (exp(-r2 * 26.0) + 0.3 * exp(-r2 * 5.0)), 1.0);
        }`,
    });
    this.glow = new THREE.Mesh(geo, this.mat);
    this.glow.frustumCulled = false;
    this.glow.visible = false;
    this.glow.renderOrder = 3;
  }

  /** the red glass, with the brake bulbs in it */
  glass<T extends THREE.MeshStandardMaterial>(m: T): T {
    const { bulbs, reach } = this.tail;
    m.onBeforeCompile = (sh) => {
      sh.uniforms.uStop = this.lit;
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vGlassP;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvGlassP = position;');
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', '#include <common>\nuniform vec2 uStop;\nvarying vec3 vGlassP;')
        .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
{
  float glass = 0.0, bulb = 0.0, d;
${bulbs.map(([x, y, z]) => `  d = length(vec3(abs(vGlassP.x) - ${gl(x)}, vGlassP.y - ${gl(y)}, vGlassP.z - ${gl(z)})) / ${gl(reach)};
  glass = max(glass, 1.0 - smoothstep(0.85, 1.0, d)); bulb += exp(-d * d * 7.0);`).join('\n')}
  totalEmissiveRadiance += glass * (uStop.x * vec3(1.15, 0.006, 0.004) + uStop.y * vec3(3.4, 0.22, 0.12) * bulb);
}`);
    };
    m.customProgramCacheKey = () => `stop ${reach} ${bulbs.join(' ')}`;
    return m;
  }

  /** braking: 0..1, how hard; night: 0..1, how much the lamps are on */
  update(body: THREE.Object3D, braking: number, night: number) {
    // (a switch at the pedal: on as soon as it is touched)
    const on = smoothstep(braking, 0.02, 0.2);
    this.lit.value.set(on * (1 - 0.45 * night), on * (1 - 0.84 * night)); // (the night's exposure makes it up)
    this.glow.visible = on > 0.004;
    this.mat.uniforms.uGlow.value = on * (0.9 - 0.2 * night);
    this.mat.uniforms.uWide.value = (0.42 + 0.33 * night) * Math.min(1, 0.5 + this.tail.reach * 3.2); // (smaller round a small lamp)
    // and the light on what is behind: the tail lights' at night, faintly, and the brakes'
    tailAt.w = 0.3 * night + on * (0.9 + 3.6 * night);
    if (tailAt.w <= 0) return;
    body.updateWorldMatrix(true, false);
    const v = this.mid;
    tailWay.set(0, 0, 1).transformDirection(body.matrixWorld);
    tailOut.set(v.x, 0, 0).applyMatrix4(body.matrixWorld);
    const { x, y, z } = tailOut.sub(_o.setFromMatrixPosition(body.matrixWorld));
    _o.set(0, v.y, v.z - 0.03).applyMatrix4(body.matrixWorld);
    tailAt.x = _o.x; tailAt.y = _o.y; tailAt.z = _o.z;
    tailOut.set(x, y, z);
  }
}
const _o = new THREE.Vector3();
