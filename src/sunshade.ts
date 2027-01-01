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
// While the sun creeps along by the clock, a new one is worked out a strip at a time in the background, then blended
// in, so that no frame pays for it and no shadow jumps.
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
  // the one being worked out, for where the sun stood when it was begun; how far along that is (0..1), then the blend
  private next: [THREE.WebGLRenderTarget, THREE.WebGLRenderTarget];
  private sun = new THREE.Vector3().copy(LIGHT_DIR);
  private done = 0;
  private blending = 0;
  readonly mBlend: THREE.ShaderMaterial;

  constructor(private renderer: THREE.WebGLRenderer, T: Terrain, farTex: THREE.Texture) {
    const F = T.far;
    const rt = (w: number, h: number) => new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, format: THREE.RGFormat, depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter });
    this.near = rt(T.nx, T.nz);
    this.far = rt(F.nx, F.nz);
    this.next = [rt(F.nx, F.nz), rt(T.nx, T.nz)];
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
        uSun: { value: this.sun },
      },
      vertexShader: 'out vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
      fragmentShader: FRAG,
    });
    this.mFar = mk(farTex, F.nx, F.nz, F.x0, F.z0, FAR_CELL, 7000, false);
    this.mNear = mk(T.heightTex, T.nx, T.nz, T.x0, T.z0, T.width / (T.nx - 1), 900, true);
    this.mBlend = new THREE.ShaderMaterial({
      glslVersion: THREE.GLSL3, depthTest: false, depthWrite: false, transparent: true, blending: THREE.CustomBlending, blendSrc: THREE.SrcAlphaFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
      uniforms: { tNext: { value: null }, uK: { value: 1 } },
      vertexShader: 'void main() { gl_Position = vec4(position.xy, 0.0, 1.0); }',
      fragmentShader: 'precision highp float; uniform highp sampler2D tNext; uniform float uK; out vec4 o; void main() { o = vec4(texelFetch(tNext, ivec2(gl_FragCoord.xy), 0).rg, 0.0, uK); }',
    });
  }

  /** redraw the shade, all of it, if the light has moved since */
  update(force = false) {
    if (!force && this.last.distanceToSquared(LIGHT_DIR) < 1e-7) return;
    this.last.copy(LIGHT_DIR); this.sun.copy(LIGHT_DIR);
    this.done = this.blending = 0;
    this.mNear.uniforms.tFar.value = this.far.texture;
    this.draw(this.mFar, this.far); this.draw(this.mNear, this.near);
  }

  private draw(m: THREE.Material, t: THREE.WebGLRenderTarget, clear = true) {
    const r = this.renderer, prev = r.getRenderTarget(), auto = r.autoClear;
    r.autoClear = clear;
    this.quad.material = m;
    r.setRenderTarget(t);
    this.quad.render(r);
    r.setRenderTarget(prev);
    r.autoClear = auto;
  }

  /** once a frame while the sun creeps: a strip of the next one, or a step of the blend */
  creep() {
    const [far, near] = this.next;
    if (this.blending > 0) {
      // even steps from the old to the new: 1/n of what is left, n counting down
      const n = this.blending--;
      if (n % 2) return;
      this.mBlend.uniforms.uK.value = 2 / n;
      for (const [from, to] of [[far, this.far], [near, this.near]]) { this.mBlend.uniforms.tNext.value = from.texture; this.draw(this.mBlend, to, false); }
      return;
    }
    if (this.done === 0) {
      if (this.last.distanceToSquared(LIGHT_DIR) < 1e-7) return;
      this.last.copy(LIGHT_DIR); this.sun.copy(LIGHT_DIR);
      this.mNear.uniforms.tFar.value = far.texture;
    }
    // (the far ranges first: the near map reads them)
    const FAR = 12, ALL = 40, k = this.done;
    const [m, t, a, b] = k < FAR ? [this.mFar, far, k / FAR, (k + 1) / FAR] as const : [this.mNear, near, (k - FAR) / (ALL - FAR), (k + 1 - FAR) / (ALL - FAR)] as const;
    const y0 = Math.floor(a * t.height), y1 = Math.floor(b * t.height);
    t.scissorTest = true;
    t.scissor.set(0, y0, t.width, y1 - y0);
    this.draw(m, t);
    if (++this.done >= ALL) { this.done = 0; this.blending = 30; }
  }
}
