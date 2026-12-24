import * as THREE from 'three';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import type { Terrain } from './terrain';
import { FAR_CELL } from './far';
import { LIGHT_DIR } from './daytime';
import { boxNear, boxFar, shareTexture } from './light';

// The shadows of the mountains. For every point of the ground: the height below which the ridges towards the sun
// hide it (r), and half the width of the shadow's soft edge there (g; the sun is a disc, so a far ridge's shadow
// is softer). One look-up then tells anything at any height whether the sun reaches it. Drawn on the GPU in one
// pass, so it can be done again whenever the sun has moved: at sunset you see the shade climb the slopes.
const FRAG = /* glsl */ `
  precision highp float;
  uniform highp sampler2D tH;
  uniform sampler2D tFar;
  uniform vec2 uN, uO, uFarO, uFarS;
  uniform float uCell, uReach, uUseFar;
  uniform vec3 uSun;
  in vec2 vUv;
  out vec4 outColor;
  float hAt(vec2 p) {
    vec2 f = clamp((p - uO) / uCell, vec2(0.0), uN - 1.001);
    ivec2 i = ivec2(f); vec2 u = f - vec2(i);
    return mix(mix(texelFetch(tH, i, 0).r, texelFetch(tH, i + ivec2(1, 0), 0).r, u.x),
               mix(texelFetch(tH, i + ivec2(0, 1), 0).r, texelFetch(tH, i + ivec2(1, 1), 0).r, u.x), u.y);
  }
  void main() {
    vec2 p = uO + floor(gl_FragCoord.xy) * uCell;
    float l = length(uSun.xz), rise = uSun.y / l;
    vec2 d = uSun.xz / l;
    vec2 hi = uO + (uN - 1.0) * uCell;
    float top = -1000.0, at = 0.0, t = uCell * 1.25;
    for (int i = 0; i < STEPS; i++) {
      vec2 q = p + d * t;
      if (t > uReach || any(lessThan(q, uO)) || any(greaterThan(q, hi))) break;
      float c = hAt(q) - rise * t;
      if (c > top) { top = c; at = t; }
      t += max(uCell * 0.75, t * 0.045);
    }
    if (uUseFar > 0.5) {
      // from there on, what the far ranges hide
      vec2 q = p + d * t;
      vec2 f = texture(tFar, (q - uFarO) * uFarS).rg;
      float c = f.r - rise * t;
      if (c > top) { top = c; at = t + (f.g - 1.2) / 0.012; }
    }
    outColor = vec4(top, 1.2 + 0.012 * min(at, 2500.0), 0.0, 1.0);
  }`;

export class SunShade {
  private near: THREE.WebGLRenderTarget;
  private far: THREE.WebGLRenderTarget;
  private quad = new FullScreenQuad();
  private mNear: THREE.ShaderMaterial;
  private mFar: THREE.ShaderMaterial;
  private last = new THREE.Vector3();

  constructor(private renderer: THREE.WebGLRenderer, T: Terrain, farTex: THREE.Texture) {
    const F = T.far;
    const rt = (w: number, h: number) => new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, format: THREE.RGFormat, depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter });
    this.near = rt(T.nx, T.nz);
    this.far = rt(F.nx, F.nz);
    const box = (v: THREE.Vector4, x0: number, z0: number, c: number, nx: number, nz: number) => v.set(x0 - c / 2, z0 - c / 2, 1 / (nx * c), 1 / (nz * c));
    box(boxNear, T.x0, T.z0, T.width / (T.nx - 1), T.nx, T.nz);
    box(boxFar, F.x0, F.z0, FAR_CELL, F.nx, F.nz);
    shareTexture(0, this.near.texture);
    shareTexture(1, this.far.texture);
    const mk = (h: THREE.Texture, nx: number, nz: number, x0: number, z0: number, cell: number, reach: number, useFar: boolean) => new THREE.ShaderMaterial({
      glslVersion: THREE.GLSL3, depthTest: false, depthWrite: false, defines: { STEPS: 90 },
      uniforms: {
        tH: { value: h }, tFar: { value: useFar ? this.far.texture : null }, uUseFar: { value: useFar ? 1 : 0 },
        uN: { value: new THREE.Vector2(nx, nz) }, uO: { value: new THREE.Vector2(x0, z0) }, uCell: { value: cell }, uReach: { value: reach },
        uFarO: { value: new THREE.Vector2(boxFar.x, boxFar.y) }, uFarS: { value: new THREE.Vector2(boxFar.z, boxFar.w) },
        uSun: { value: LIGHT_DIR },
      },
      vertexShader: 'out vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
      fragmentShader: FRAG,
    });
    this.mFar = mk(farTex, F.nx, F.nz, F.x0, F.z0, FAR_CELL, 7000, false);
    this.mNear = mk(T.heightTex, T.nx, T.nz, T.x0, T.z0, T.width / (T.nx - 1), 900, true);
  }

  /** redraw the shade if the light has moved since */
  update(force = false) {
    if (!force && this.last.distanceToSquared(LIGHT_DIR) < 1e-7) return;
    this.last.copy(LIGHT_DIR);
    const r = this.renderer, prev = r.getRenderTarget();
    for (const [m, t] of [[this.mFar, this.far], [this.mNear, this.near]] as const) {
      this.quad.material = m;
      r.setRenderTarget(t);
      this.quad.render(r);
    }
    r.setRenderTarget(prev);
  }
}
