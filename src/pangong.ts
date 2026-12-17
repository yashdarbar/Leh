import * as THREE from 'three';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import type { Layout } from './layout';
import type { Terrain } from './terrain';
import { SUN_DIR } from './terrain';
import { makeNearest } from './polyline';
import { mulberry32 } from './noise';
import type { Tier } from './quality';
import { atNight } from './night';

// Pangong Tso: the air over the lake, drawn as a volume.
//
// Techniques ported from One Revolution (github.com/crossps/one-revolution-3js, MIT, © 2026 crossps),
// web/air.js and web/post.js, cut down to run in real time and only round the lake:
//   - a ray march through the air at half resolution: height haze broken up by a baked 3D noise,
//     two-lobe Henyey-Greenstein scattering, steps packed near the eye, interleaved-gradient jitter
//   - mist lying on the water ("mist sleeping on the river"), marched separately inside its thin slab
//   - light shafts: each step asks whether the sun reaches it. The film taps its shadow map; here the sun
//     never moves, so the answer is baked once per 8-unit cell as the height below which the ridges
//     towards the sun hide it. One texture read a step, and the shafts are a whole range wide.
//   - a depth-aware bilateral upsample back to full size (in post.ts's finish pass)
// The finish pass also takes, round the lake only: a Karis-weighted bright pass, the anamorphic streak,
// luma-weighted grain with a 1/255 dither, and a grade of its own. The sky takes their self-shadowed clouds.

/** How strongly the Pangong look applies, 0 away from the lake .. 1 on its shore. */
export function pangongZone(L: Layout) {
  const nr = makeNearest();
  return (x: number, z: number) => {
    if (!L.lake.nearest(x, z, 1100, nr)) return 0;
    return 1 - THREE.MathUtils.smoothstep(nr.d, 420, 1000);
  };
}

const HALF = (v: number) => {
  // float32 → half, for a filterable half-float data texture
  return THREE.DataUtils.toHalfFloat(v);
};

/**
 * One RGBA texture over the lake and the ranges round it:
 *   r: the height below which the sun is hidden by the ground towards it (the shafts)
 *   g: water (1 over the lake, softening onto the shore), where the mist lies
 *   b: the ground's height
 */
function bakeZone(L: Layout, T: Terrain) {
  let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9;
  for (let i = 0; i < L.lake.n; i++) {
    x0 = Math.min(x0, L.lake.x[i]); x1 = Math.max(x1, L.lake.x[i]);
    z0 = Math.min(z0, L.lake.z[i]); z1 = Math.max(z1, L.lake.z[i]);
  }
  const pad = 900, C = 8;
  x0 = Math.max(T.x0, x0 - pad); z0 = Math.max(T.z0, z0 - pad);
  x1 = Math.min(T.x0 + T.width, x1 + pad); z1 = Math.min(T.z0 + T.depth, z1 + pad);
  const nx = Math.ceil((x1 - x0) / C) + 1, nz = Math.ceil((z1 - z0) / C) + 1;

  let hMax = -1e9;
  for (let k = 0; k < T.heights.length; k++) hMax = Math.max(hMax, T.heights[k]);
  const hl = Math.hypot(SUN_DIR.x, SUN_DIR.z), dx = SUN_DIR.x / hl, dz = SUN_DIR.z / hl, rise = SUN_DIR.y / hl;

  const top = new Float32Array(nx * nz), water = new Float32Array(nx * nz), ground = new Float32Array(nx * nz);
  const nl = makeNearest();
  for (let j = 0; j < nz; j++) {
    for (let i = 0; i < nx; i++) {
      const x = x0 + i * C, z = z0 + j * C, k = j * nx + i;
      const h = T.heightAt(x, z);
      ground[k] = h;
      // the highest ground along the line to the sun, brought down by how far the sun's ray climbs to it
      let t = 4, m = -1e3;
      while (true) {
        const c = T.heightAt(x + dx * t, z + dz * t) - rise * t;
        if (c > m) m = c;
        if (hMax - rise * t < m || t > 1400) break;
        t += 6;
      }
      top[k] = m;
      const near = L.lake.nearest(x, z, L.lakeHalfWidth + 120, nl) && nl.d < L.lakeHalfWidth + 100;
      water[k] = near ? THREE.MathUtils.smoothstep(L.lakeLevel - h, -1.5, 0.6) : 0;
    }
  }
  // let the mist spill a little way onto the shore
  const soft = new Float32Array(water);
  for (let pass = 0; pass < 3; pass++) {
    for (let j = 1; j < nz - 1; j++) for (let i = 1; i < nx - 1; i++) {
      let s = 0;
      for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) s += water[(j + b) * nx + i + a];
      soft[j * nx + i] = s / 9;
    }
    water.set(soft);
  }
  const data = new Uint16Array(nx * nz * 4);
  for (let k = 0; k < nx * nz; k++) {
    data[k * 4] = HALF(top[k]); data[k * 4 + 1] = HALF(water[k]); data[k * 4 + 2] = HALF(ground[k]); data[k * 4 + 3] = HALF(1);
  }
  const tex = new THREE.DataTexture(data, nx, nz, THREE.RGBAFormat, THREE.HalfFloatType);
  tex.minFilter = tex.magFilter = THREE.LinearFilter;
  tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.needsUpdate = true;
  return { tex, origin: new THREE.Vector2(x0, z0), size: new THREE.Vector2((nx - 1) * C, (nz - 1) * C) };
}

/** 64³ tiling fbm in one channel: what breaks the haze and the mist into banks and wisps. */
function bakeNoise3() {
  const N = 64;
  const rnd = mulberry32(4242);
  const lat = (P: number) => { const v = new Float32Array(P * P * P); for (let i = 0; i < v.length; i++) v[i] = rnd(); return v; };
  const octs = [4, 8, 16, 32].map((P) => ({ P, v: lat(P) }));
  const out = new Uint8Array(N * N * N);
  const sm = (f: number) => f * f * (3 - 2 * f);
  for (let z = 0; z < N; z++) for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    let s = 0, a = 0.5, norm = 0;
    for (const { P, v } of octs) {
      const fx = (x / N) * P, fy = (y / N) * P, fz = (z / N) * P;
      const ix = Math.floor(fx), iy = Math.floor(fy), iz = Math.floor(fz);
      const ux = sm(fx - ix), uy = sm(fy - iy), uz = sm(fz - iz);
      const g = (i: number, j: number, k: number) => v[(((k % P) * P) + (j % P)) * P + (i % P)];
      const l = (j: number, k: number) => g(ix, j, k) + (g(ix + 1, j, k) - g(ix, j, k)) * ux;
      const p = (k: number) => l(iy, k) + (l(iy + 1, k) - l(iy, k)) * uy;
      s += a * (p(iz) + (p(iz + 1) - p(iz)) * uz);
      norm += a; a *= 0.5;
    }
    const n = s / norm; // ~0.5 ± 0.2
    out[(z * N + y) * N + x] = Math.max(0, Math.min(255, Math.round(((n - 0.5) * 2.2 + 0.5) * 255)));
  }
  const tex = new THREE.Data3DTexture(out, N, N, N);
  tex.format = THREE.RedFormat;
  tex.type = THREE.UnsignedByteType;
  tex.minFilter = tex.magFilter = THREE.LinearFilter;
  tex.wrapS = tex.wrapT = tex.wrapR = THREE.RepeatWrapping;
  tex.unpackAlignment = 1;
  tex.needsUpdate = true;
  return tex;
}

const AIR = /* glsl */ `
  precision highp sampler3D;
  uniform sampler2D tDepth, tZone, tHist;
  uniform sampler3D tNoise3;
  uniform mat4 uCamWorld, uPrevVP;
  uniform float uHistK;
  uniform vec3 uCamPos, uSun, uSunCol, uAmb, uMistCol;
  uniform vec2 uProj, uNearFar, uZoneO, uZoneS;
  uniform float uTime, uSeed, uStrength, uLake, uHaze, uMist;
  in vec2 vUv;
  out vec4 outColor;

  float ign(vec2 p) { return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715)))); }
  float hg(float mu, float g) { return (1.0 - g * g) / pow(1.0 + g * g - 2.0 * g * mu, 1.5); }
  float viewW(float d) { float n = uNearFar.x, f = uNearFar.y; return n * f / (f - d * (f - n)); }
  vec4 zone(vec3 p) {
    vec2 uv = (p.xz - uZoneO) / uZoneS;
    if (any(lessThan(uv, vec2(0.0))) || any(greaterThan(uv, vec2(1.0)))) return vec4(-1e3, 0.0, -1e3, 0.0);
    return textureLod(tZone, uv, 0.0);
  }
  // sunlit, or under the shadow a ridge throws towards it
  float sunVis(vec4 z, float y) { return smoothstep(z.r - 2.5, z.r + 2.5, y); }

  void main() {
    vec3 rv = normalize(vec3((vUv * 2.0 - 1.0) / uProj, -1.0));
    vec3 rd = normalize(mat3(uCamWorld) * rv);
    float d = textureLod(tDepth, vUv, 0.0).r;
    float tHit = d >= 1.0 ? 1e6 : viewW(d) / -rv.z;
    float jit = fract(ign(gl_FragCoord.xy) + uSeed * 0.61803);

    float mu = dot(rd, uSun);
    float ph = (0.62 * hg(mu, 0.76) * 0.22 + 0.38 * hg(mu, 0.2)) / 12.566;
    vec3 sunS = uSunCol * ph;
    vec3 L = vec3(0.0);
    float T = 1.0;

    // --- haze, with the shafts in it. Most steps near the eye.
    {
      float t1 = min(tHit, 2400.0);
      float pw = 1.7;
      for (int i = 0; i < AIR_STEPS; i++) {
        float u = (float(i) + jit) / float(AIR_STEPS);
        float t = t1 * pow(u, pw);
        float ds = t1 * pw * pow(max(u, 0.004), pw - 1.0) / float(AIR_STEPS);
        vec3 p = uCamPos + rd * t;
        float n = textureLod(tNoise3, p / vec3(230.0, 70.0, 230.0) + vec3(uTime * 0.0021, 0.0, uTime * 0.0013), 0.0).r;
        float sig = uHaze * exp(-max(p.y - uLake, 0.0) / 34.0) * (0.3 + 1.4 * n);
        vec4 z = zone(p);
        vec3 S = sunS * sunVis(z, p.y) + uAmb;
        // the game's own height fog already dims the distance; this layer adds the light in the air
        // (and the shade of the ridges across it), and takes away only a little
        L += T * (1.0 - exp(-sig * ds)) * S;
        T *= exp(-sig * ds * 0.3);
      }
    }

    // --- mist on the water: march only the thin slab it lies in
    if (uMist > 0.0) {
      float y0 = uLake - 0.2, y1 = uLake + 3.5;
      float ta, tb;
      if (abs(rd.y) < 1e-4) { ta = 0.0; tb = (uCamPos.y > y0 && uCamPos.y < y1) ? 1e6 : -1.0; }
      else {
        float a = (y0 - uCamPos.y) / rd.y, b = (y1 - uCamPos.y) / rd.y;
        ta = max(min(a, b), 0.0); tb = max(a, b);
      }
      tb = min(min(tb, tHit), ta + 600.0);
      if (tb > ta) {
        float len = tb - ta, ds = len / float(MIST_STEPS);
        vec3 Lm = vec3(0.0); float Tm = 1.0;
        for (int i = 0; i < MIST_STEPS; i++) {
          float t = ta + (float(i) + jit) * ds;
          vec3 p = uCamPos + rd * t;
          vec4 z = zone(p);
          if (z.g < 0.01) continue;
          float h = p.y - uLake;
          float a = textureLod(tNoise3, p / vec3(150.0, 11.0, 150.0) + vec3(uTime * 0.006, -uTime * 0.002, uTime * 0.004), 0.0).r;
          float b = textureLod(tNoise3, p / vec3(19.0, 4.0, 19.0) + vec3(uTime * 0.017, 0.0, -uTime * 0.011), 0.0).r;
          // banks (a) torn into wisps (b), thinning towards the shore
          float wisp = smoothstep(0.52, 0.9, a * 0.7 + b * 0.45) * smoothstep(0.15, 0.8, z.g);
          // far off the banks would pile into one white wall; the height fog has the distance anyway
          float sig = uMist * exp(-max(h, 0.0) / 1.0) * wisp * (1.0 - smoothstep(150.0, 600.0, t));
          if (sig < 1e-6) continue;
          float lit = sunVis(z, p.y);
          vec3 S = uSunCol * (ph + 0.03) * lit + uMistCol * (0.55 + 0.45 * lit);
          float e = exp(-sig * ds);
          Lm += Tm * (1.0 - e) * S;
          Tm *= e;
        }
        L += T * Lm;
        T *= Tm;
      }
    }
    vec4 cur = vec4(L * uStrength, mix(1.0, T, uStrength));
    // the jittered steps differ each frame; blend with the last frame's answer at the same place in the
    // world (found through last frame's camera) and the grain averages away
    vec3 P = uCamPos + rd * min(tHit, 900.0);
    vec4 q = uPrevVP * vec4(P, 1.0);
    vec2 pv = q.xy / q.w * 0.5 + 0.5;
    if (uHistK > 0.0 && q.w > 0.0 && all(greaterThan(pv, vec2(0.0))) && all(lessThan(pv, vec2(1.0)))) {
      // where the history comes from another surface (the jeep, which keeps its place on screen while the
      // land slides past behind it), it's someone else's air: don't take it
      float w0 = d >= 1.0 ? 1e5 : viewW(d), w1 = textureLod(tDepth, pv, 0.0).r;
      w1 = w1 >= 1.0 ? 1e5 : viewW(w1);
      float rel = abs(w1 - w0) / min(w1, w0);
      cur = mix(cur, textureLod(tHist, pv, 0.0), uHistK * (1.0 - smoothstep(0.08, 0.3, rel)));
    }
    outColor = cur;
  }`;

export class PangongAir {
  private rts: [THREE.WebGLRenderTarget, THREE.WebGLRenderTarget];
  readonly mat: THREE.ShaderMaterial;
  private quad: FullScreenQuad;
  private frame = 0;
  private prevVP = new THREE.Matrix4();
  private prevPos = new THREE.Vector3(1e9, 0, 0);
  private camPos = new THREE.Vector3();
  private lastStrength = 0;
  /** this frame's air (rgb: light added, a: what's left of the scene behind) */
  get target() { return this.rts[0]; }

  constructor(L: Layout, T: Terrain, tier: Tier) {
    const t0 = performance.now();
    const z = bakeZone(L, T);
    const n3 = bakeNoise3();
    console.info(`[pangong] baked in ${(performance.now() - t0).toFixed(0)} ms`);
    const high = tier === 'high';
    const mk = () => new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, depthBuffer: false });
    this.rts = [mk(), mk()];
    const lin = (hex: number, k: number) => new THREE.Color(hex).multiplyScalar(k);
    this.mat = new THREE.ShaderMaterial({
      glslVersion: THREE.GLSL3,
      depthTest: false,
      depthWrite: false,
      defines: { AIR_STEPS: high ? 18 : 10, MIST_STEPS: high ? 12 : 7 },
      uniforms: {
        tDepth: { value: null },
        tHist: { value: null },
        uPrevVP: { value: new THREE.Matrix4() },
        uHistK: { value: 0 },
        tZone: { value: z.tex },
        tNoise3: { value: n3 },
        uCamWorld: { value: new THREE.Matrix4() },
        uCamPos: { value: new THREE.Vector3() },
        uSun: { value: SUN_DIR.clone() },
        uSunCol: { value: lin(0xfff0de, 3.4) },
        uAmb: { value: lin(0xb4cbe6, 0.06) },
        uMistCol: { value: lin(0xdbe6f5, 0.8) },
        uProj: { value: new THREE.Vector2(1, 1) },
        uNearFar: { value: new THREE.Vector2(0.1, 1000) },
        uZoneO: { value: z.origin },
        uZoneS: { value: z.size },
        uTime: { value: 0 },
        uSeed: { value: 0 },
        uStrength: { value: 0 },
        uLake: { value: L.lakeLevel },
        uHaze: { value: 0.0005 },
        // the photos show the lake in clear air: only a faint breath of mist lies on the water, close by
        uMist: { value: 0.008 },
      },
      vertexShader: /* glsl */ `
        out vec2 vUv;
        void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`,
      fragmentShader: AIR,
    });
    this.quad = new FullScreenQuad(this.mat);
    // by moonlight the same air: the shafts and the mist lit cold and dim
    const u = this.mat.uniforms;
    atNight(u.uSunCol.value, 0xaec2ff, 0.34);
    atNight(u.uAmb.value, 0x1b2645, 0.03);
    atNight(u.uMistCol.value, 0x4a5a80, 0.12);
  }

  render(r: THREE.WebGLRenderer, depth: THREE.Texture, camera: THREE.PerspectiveCamera, w: number, h: number, t: number, strength: number) {
    const hw = Math.max(1, w >> 1), hh = Math.max(1, h >> 1);
    let fresh = false;
    if (this.rts[0].width !== hw || this.rts[0].height !== hh) { for (const rt of this.rts) rt.setSize(hw, hh); fresh = true; }
    // the one written last frame becomes the history
    this.rts.reverse();
    const u = this.mat.uniforms;
    this.camPos.setFromMatrixPosition(camera.matrixWorld);
    // no history after a resize, a jump (R, a new start) or coming back into the zone
    const jumped = this.camPos.distanceTo(this.prevPos) > 25 || this.lastStrength < 0.004;
    u.uHistK.value = fresh || jumped ? 0 : 0.82;
    u.tHist.value = this.rts[1].texture;
    u.uPrevVP.value.copy(this.prevVP);
    u.tDepth.value = depth;
    u.uCamWorld.value.copy(camera.matrixWorld);
    u.uCamPos.value.setFromMatrixPosition(camera.matrixWorld);
    u.uProj.value.set(camera.projectionMatrix.elements[0], camera.projectionMatrix.elements[5]);
    u.uNearFar.value.set(camera.near, camera.far);
    u.uTime.value = t;
    u.uSeed.value = (this.frame++ % 64);
    u.uStrength.value = strength;
    r.setRenderTarget(this.rts[0]);
    this.quad.render(r);
    this.prevVP.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    this.prevPos.copy(this.camPos);
    this.lastStrength = strength;
  }

  /** the zone was left: the next visit starts without history */
  idle() { this.lastStrength = 0; }
}
