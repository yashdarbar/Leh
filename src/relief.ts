import * as THREE from 'three';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import { SHARP } from './carving';
import large from './assets/scree.webp';
import small from './assets/scree-small.webp';
import slope from './assets/slope.webp';
import slopeSmall from './assets/slope-small.webp';
import crag from './assets/crag.webp';
import cragSmall from './assets/crag-small.webp';

// The finer carving the ground's mesh is too coarse to hold, baked once on the GPU into a map over the land:
//   rg  the slope it adds (dh/dx, dh/dz), ±2.5
//   b   where in it a point lies: 0 the bed of a gully .. 1 the back of a rib. On the valley floors: 0 the bed of a dry
//       stream, 0.5 sand, 1 a pavement of dark stones
//   a   how much of the sky the point sees over the ridges round it
// The gullies run straight down whatever slope they are on, and smaller ones branch into bigger ones: stripes laid
// across the contour in every cell of a jittered grid and blended, each size following the slope the last one left
// (the erosion filter by Clay John and Rune Skovbo Johansen). One look-up a pixel then stands in for all of it.
const COMMON = /* glsl */ `
  precision highp float;
  uniform highp sampler2D tH;
  uniform vec2 uN, uO, uSize;
  uniform float uCell, uTexel;
  out vec4 outColor;
  float hRaw(ivec2 i) { return texelFetch(tH, clamp(i, ivec2(0), ivec2(uN) - 1), 0).r; }
  // cubic B-spline: smooth, so the mesh's 8 m facets don't show in the light
  float hAt(vec2 p) {
    vec2 f = (p - uO) / uCell; ivec2 i = ivec2(floor(f)); vec2 u = f - vec2(i), v = 1.0 - u;
    vec4 wx = vec4(v.x * v.x * v.x, 3.0 * u.x * u.x * u.x - 6.0 * u.x * u.x + 4.0, 0.0, u.x * u.x * u.x);
    wx.z = 6.0 - wx.x - wx.y - wx.w;
    vec4 wy = vec4(v.y * v.y * v.y, 3.0 * u.y * u.y * u.y - 6.0 * u.y * u.y + 4.0, 0.0, u.y * u.y * u.y);
    wy.z = 6.0 - wy.x - wy.y - wy.w;
    float s = 0.0;
    for (int b = 0; b < 4; b++) for (int a = 0; a < 4; a++) s += wx[a] * wy[b] * hRaw(i + ivec2(a - 1, b - 1));
    return s / 36.0;
  }
  float hLin(vec2 p) {
    vec2 f = clamp((p - uO) / uCell, vec2(0.0), uN - 1.001); ivec2 i = ivec2(f); vec2 u = f - vec2(i);
    return mix(mix(hRaw(i), hRaw(i + ivec2(1, 0)), u.x), mix(hRaw(i + ivec2(0, 1)), hRaw(i + ivec2(1, 1)), u.x), u.y);
  }`;

const CARVE = /* glsl */ `
  ${COMMON}
  uniform float uWave, uDeep;
  uniform highp sampler2D tCrag;
#ifdef FLOORS
  uniform highp sampler2D tBed;
#endif
  vec2 h2(vec2 p) { vec3 q = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973)); q += dot(q, q.yzx + 33.33); return fract((q.xx + q.yz) * q.zy); }
  float vn(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(h2(i).x, h2(i + vec2(1, 0)).x, f.x), mix(h2(i + vec2(0, 1)).x, h2(i + vec2(1, 1)).x, f.x), f.y); }
  // stripes across dir: (height -1..1, its slope). Evened out where they run into each other, so that no gully fades away in
  // the middle of a slope, and with sharper backs than beds, as rain leaves them (carving.ts does the same in heights)
  vec3 stripes(vec2 p, vec2 dir) {
    vec2 ip = floor(p), fp = fract(p), cs = vec2(0.0); float wt = 0.0;
    for (int i = -2; i <= 1; i++) for (int j = -2; j <= 1; j++) {
      vec2 o = vec2(i, j), pp = fp + o - h2(ip - o) * 0.5;
      float w = exp(-dot(pp, pp) * 2.0), m = dot(pp, dir) * 6.2832;
      cs += vec2(cos(m), sin(m)) * w; wt += w;
    }
    cs /= wt;
    float n = cs.x / max(length(cs), 0.45);
    return vec3(mix(n, 1.27 - 2.0 * sqrt(max(0.0, (1.0 - n) * 0.5)), ${SHARP.toFixed(2)}), -cs.y * 6.2832 * dir);
  }
#ifdef FLOORS
  // The valley floors. x: how much a point lies in a dry stream bed: the streams' lines (terrain.ts) pulled about,
  // with bars of gravel left standing in the wide ones. y: whether the ground here is its own (not lake, not river)
  vec2 bedAt(vec2 p) {
    vec2 w = (vec2(vn(p / 26.0), vn(p / 26.0 + 31.0)) - 0.5) * 17.0 + (vec2(vn(p / 8.0), vn(p / 8.0 + 9.0)) - 0.5) * 5.0;
    vec2 f = clamp((p + w - uO) / uCell, vec2(0.0), uN - 1.001); ivec2 i = ivec2(f); vec2 u = f - vec2(i);
    vec2 b = mix(mix(texelFetch(tBed, i, 0).rg, texelFetch(tBed, i + ivec2(1, 0), 0).rg, u.x),
                 mix(texelFetch(tBed, i + ivec2(0, 1), 0).rg, texelFetch(tBed, i + ivec2(1, 1), 0).rg, u.x), u.y);
    float c = smoothstep(0.3, 0.5, b.x + (vn(p / 13.0 + 77.0) - 0.5) * 0.3);
    c *= 1.0 - 0.9 * smoothstep(0.55, 0.66, vn(p / 11.0 + 5.0) * 0.72 + vn(p / 4.3) * 0.28) * smoothstep(0.35, 0.6, b.x);
    return vec2(c, b.y);
  }
  // (height, and what lies there: -1 a stream bed .. 0 sand .. 1 a pavement of dark stones the wind has swept clean)
  vec2 floorAt(vec2 p) {
    vec2 b = bedAt(p);
    float hum = (vn(p / 23.0 + 3.0) - 0.5) * 1.0 + (vn(p / 9.0) - 0.5) * 0.35;
    float pave = smoothstep(0.47, 0.6, vn(p / 52.0 + 13.0) * 0.58 + vn(p / 19.0) * 0.27 + vn(p / 5.5) * 0.15);
    return vec2(hum * (1.0 - b.x) - 0.6 * b.x, mix(pave, -1.0, b.x)) * b.y;
  }
#endif
  void main() {
    vec2 p = uO + gl_FragCoord.xy * uTexel - 0.5 * uTexel;
    float e = uCell * 0.8;
    vec2 g = vec2(hAt(p + vec2(e, 0)) - hAt(p - vec2(e, 0)), hAt(p + vec2(0, e)) - hAt(p - vec2(0, e))) / (2.0 * e);
    float s0 = length(g);
    // only the slopes are cut; how deeply changes from place to place, and some faces are left smooth scree
    vec2 cf = clamp((p - uO) / uCell, vec2(0.0), uN - 1.001); ivec2 ci = ivec2(cf); vec2 cu = cf - vec2(ci);
    vec2 rockHere = mix(mix(texelFetch(tCrag, ci, 0).rg, texelFetch(tCrag, ci + ivec2(1, 0), 0).rg, cu.x),
                        mix(texelFetch(tCrag, ci + ivec2(0, 1), 0).rg, texelFetch(tCrag, ci + ivec2(1, 1), 0).rg, cu.x), cu.y);
    float cut = smoothstep(0.1, 0.42, s0) * mix(0.35, 1.15, smoothstep(0.3, 0.7, vn(p / (uWave * 7.0)))) * rockHere.y;
    vec2 warp = (vec2(vn(p / uWave * 0.8), vn(p / uWave * 0.8 + 19.0)) - 0.5) * 0.9;
    float a = uDeep, f = 1.0 / uWave, h = 0.0, sum = 0.0, tot = 0.0;
    vec2 gg = g;
    for (int o = 0; o < 5; o++) {
      float gl = max(length(gg), 1e-3);
      vec2 dir = vec2(-gg.y, gg.x) / gl * mix(0.85, 1.25, vn(p * f * 0.35 + float(o) * 7.0));
      vec3 r = stripes(p * f + warp * (1.0 + float(o)), dir);
      // sharp backs, rounded beds
      float x = r.x;
      h += a * x; sum += x * pow(0.72, float(o)); tot += pow(0.72, float(o));
      gg += r.yz * a * f * 0.55 * cut;
      a *= 0.5; f *= 1.95;
    }
    // where the rock is hard: broken crag, sharp-edged, thickest on the ribs and the steep
    float crag = rockHere.x * smoothstep(0.22, 0.6, s0) * smoothstep(-0.5, 0.5, sum / tot + (vn(p / uWave * 1.3 + 5.0) - 0.5) * 1.6);
    float cr = 0.0, ca = 1.0, cw = 1.0; vec2 cq = p * 2.4 / uWave + warp;
    for (int o = 0; o < 4; o++) {
      float r = 1.0 - abs(vn(cq) * 2.0 - 1.0); r *= r;
      cr += r * ca * cw; cw = clamp(r * 1.6, 0.0, 1.0); ca *= 0.5; cq = mat2(0.8, -0.6, 0.6, 0.8) * cq * 2.1 + 3.7;
    }
    float rough = (vn(p * 3.1 / uWave) + vn(p * 7.3 / uWave) * 0.5 + vn(p * 15.0 / uWave) * 0.25 - 0.87) * uDeep * 0.3 * smoothstep(0.25, 0.6, s0);
    outColor = vec4(h * cut * (1.0 - 0.4 * crag) + rough + (cr - 0.6) * uDeep * 0.95 * crag, sum / tot * cut + crag * (0.25 + 0.55 * (cr - 0.5)), s0, 1.0);
#ifdef FLOORS
    float lie = 1.0 - smoothstep(0.2, 0.48, s0);
    if (lie > 0.0) { vec2 f = floorAt(p); outColor.rg = mix(outColor.rg, vec2(outColor.r + f.x, f.y * 0.8), lie); }
#endif
  }`;

const FINISH = /* glsl */ `
  ${COMMON}
  uniform highp sampler2D tC;
  uniform float uReach;
  float c(ivec2 i) { return texelFetch(tC, clamp(i, ivec2(0), ivec2(uSize) - 1), 0).r; }
  void main() {
    ivec2 i = ivec2(gl_FragCoord.xy);
    vec2 sl = vec2(c(i + ivec2(1, 0)) - c(i - ivec2(1, 0)), c(i + ivec2(0, 1)) - c(i - ivec2(0, 1))) / (2.0 * uTexel);
    vec4 C = texelFetch(tC, i, 0);
    vec2 p = uO + (gl_FragCoord.xy - 0.5) * uTexel;
    float h0 = hLin(p) + 1.0, open = 0.0;
    for (int k = 0; k < 10; k++) {
      float an = (float(k) + 0.5) * 0.62832; vec2 d = vec2(cos(an), sin(an));
      float m = 0.0, t = uCell * 1.5;
      for (int q = 0; q < 6; q++) { m = max(m, (hLin(p + d * t) - h0) / t); t *= 1.75; if (t > uReach) break; }
      float s = m / sqrt(1.0 + m * m);
      open += 1.0 - s * s;
    }
    float ao = open / 10.0;
    outColor = vec4(clamp(sl / 5.0 + 0.5, 0.0, 1.0), clamp(C.g * 0.62 + 0.5, 0.0, 1.0), clamp(ao, 0.0, 1.0));
  }`;

export interface ReliefMap { tex: THREE.Texture; /** x0, z0, 1/width, 1/depth */ box: THREE.Vector4 }

export function bakeRelief(
  renderer: THREE.WebGLRenderer, hTex: THREE.Texture,
  /** how craggy it is and how deep its gullies are cut, two numbers a grid point */
  crag: Float32Array,
  o: { nx: number; nz: number; x0: number; z0: number; cell: number; texel: number; wave: number; deep: number },
  /** for the map: its dry stream beds, and where the ground is its own, two numbers a grid point */
  floors?: Float32Array,
): ReliefMap {
  const W = (o.nx - 1) * o.cell, D = (o.nz - 1) * o.cell;
  const w = Math.min(4096, Math.ceil(W / o.texel)), h = Math.min(4096, Math.ceil(D / o.texel));
  const base = () => ({
    tH: { value: hTex }, uN: { value: new THREE.Vector2(o.nx, o.nz) }, uO: { value: new THREE.Vector2(o.x0, o.z0) },
    uSize: { value: new THREE.Vector2(w, h) }, uCell: { value: o.cell }, uTexel: { value: W / w },
  });
  const mat = (frag: string, u: Record<string, THREE.IUniform>) => new THREE.ShaderMaterial({
    glslVersion: THREE.GLSL3, depthTest: false, depthWrite: false, uniforms: { ...base(), ...u },
    vertexShader: 'void main() { gl_Position = vec4(position.xy, 0.0, 1.0); }', fragmentShader: frag,
  });
  const a = new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, depthBuffer: false, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter });
  const b = new THREE.WebGLRenderTarget(w, h, { type: THREE.UnsignedByteType, depthBuffer: false, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, anisotropy: 4 });
  const quad = new FullScreenQuad(), prev = renderer.getRenderTarget();
  const cTex = new THREE.DataTexture(crag as Float32Array<ArrayBuffer>, o.nx, o.nz, THREE.RGFormat, THREE.FloatType);
  cTex.needsUpdate = true;
  const m1 = mat(CARVE, { tCrag: { value: cTex }, uWave: { value: o.wave }, uDeep: { value: o.deep } });
  let bTex: THREE.DataTexture | null = null;
  if (floors) {
    bTex = new THREE.DataTexture(floors as Float32Array<ArrayBuffer>, o.nx, o.nz, THREE.RGFormat, THREE.FloatType);
    bTex.needsUpdate = true;
    m1.defines.FLOORS = 1; m1.uniforms.tBed = { value: bTex };
  }
  const m2 = mat(FINISH, { tC: { value: a.texture }, uReach: { value: o.cell * 45 } });
  quad.material = m1; renderer.setRenderTarget(a); quad.render(renderer);
  quad.material = m2; renderer.setRenderTarget(b); quad.render(renderer);
  renderer.setRenderTarget(prev);
  a.dispose(); cTex.dispose(); bTex?.dispose(); m1.dispose(); m2.dispose(); quad.dispose();
  return { tex: b.texture, box: new THREE.Vector4(o.x0, o.z0, 1 / W, 1 / D) };
}

// Rubble: broken stones of every size lying on each other, seen from above, as one tile. rg: their slope (±2),
// b: their shade (each stone its own), a: how much of the ground here is stone rather than grit. Its average is
// even all over, so far off it melts into plain ground instead of showing a repeating pattern.
const RUBBLE = /* glsl */ `
  precision highp float;
  out vec4 outColor;
  uniform float uS;
  vec3 h3(vec2 p) { vec3 q = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973)); q += dot(q, q.yxz + 33.33); return fract((q.xxy + q.yzz) * q.zyx); }
  // (height, shade) of the stones of one size, n of them across the tile
  vec2 layer(vec2 uv, float n, float dens, float seed) {
    vec2 p = uv * n, ip = floor(p), fp = fract(p);
    vec2 best = vec2(0.0, 0.5);
    for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {
      vec2 o = vec2(i, j), c = mod(ip + o, n) + seed;
      vec3 r = h3(c), r2 = h3(c + 41.7);
      if (r2.x > dens) continue;
      vec2 d = o + 0.2 + 0.6 * r.xy - fp;
      float a = r.z * 6.2832; d = mat2(cos(a), -sin(a), sin(a), cos(a)) * d; d.x *= 0.65 + 0.5 * r2.y;
      // an angular block: the nearest of five chance faces
      float m = 0.0;
      for (int k = 0; k < 5; k++) { float b = (float(k) + 0.7 * h3(c + float(k) * 3.1).x) * 1.2566; m = max(m, dot(d, vec2(cos(b), sin(b)))); }
      float R = 0.26 + 0.22 * r2.z;
      float h = min((R - m) * 1.9, R * 0.8 - dot(d, d) * 0.9) + dot(d, r.xy - 0.5) * 0.7;
      if (R - m > 0.0 && h > best.x) best = vec2(h, r2.y);
    }
    return best;
  }
  vec2 ground(vec2 uv) {
    vec2 h = vec2(0.0, 0.5);
    vec2 a = layer(uv, 11.0, 0.13, 3.0), b = layer(uv, 23.0, 0.26, 57.0), c = layer(uv, 47.0, 0.55, 131.0), e = layer(uv, 97.0, 0.85, 211.0);
    a.x *= 1.0 / 11.0; b.x *= 1.0 / 23.0; c.x *= 1.0 / 47.0; e.x *= 1.0 / 97.0;
    h = e; if (c.x > h.x) h = c; if (b.x > h.x) h = b; if (a.x > h.x) h = a;
    return h;
  }
  void main() {
    vec2 uv = gl_FragCoord.xy / uS; float t = 1.0 / uS;
    vec2 g = ground(uv);
    vec2 sl = vec2(ground(uv + vec2(t, 0)).x - ground(uv - vec2(t, 0)).x, ground(uv + vec2(0, t)).x - ground(uv - vec2(0, t)).x) / (2.0 * t);
    // dark where stones leave a gap down to the grit
    float gap = smoothstep(0.0, 0.012, g.x);
    outColor = vec4(clamp(sl * 0.25 + 0.5, 0.0, 1.0), mix(0.28, 0.42 + 0.4 * g.y, gap), smoothstep(0.004, 0.02, g.x));
  }`;
// The same, off photographs (Poly Haven, CC0): real scree from close by, and whole slopes seen from the air. The three parts of each lie side by side in one
// grey picture: how the stones lean to the side and up, and how light they are.
const SCREE = /* glsl */ `
  precision highp float;
  uniform sampler2D tScan;
  uniform float uS;
  out vec4 outColor;
  float part(float n, vec2 uv) { float e = 0.5 / uS; return texture(tScan, vec2((n + clamp(uv.x, e, 1.0 - e)) / 3.0, uv.y)).r; }
  void main() {
    vec2 uv = gl_FragCoord.xy / uS, n = vec2(part(0.0, uv), part(1.0, uv)) * 2.0 - 1.0;
    float s = part(2.0, uv);
    vec2 sl = -n / sqrt(max(0.12, 1.0 - dot(n, n)));
    outColor = vec4(clamp(sl * 0.25 + 0.5, 0.0, 1.0), clamp(0.5 + (s - 0.42) * 1.15, 0.0, 1.0), smoothstep(0.25, 0.45, s));
  }`;
export function bakeRubble(renderer: THREE.WebGLRenderer, size: number, scan: THREE.Texture | null = null): THREE.Texture {
  const rt = new THREE.WebGLRenderTarget(size, size, {
    type: THREE.UnsignedByteType, depthBuffer: false, generateMipmaps: true, wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping,
    minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, anisotropy: 4,
  });
  const m = new THREE.ShaderMaterial({
    glslVersion: THREE.GLSL3, depthTest: false, depthWrite: false, uniforms: { uS: { value: size }, tScan: { value: scan } },
    vertexShader: 'void main() { gl_Position = vec4(position.xy, 0.0, 1.0); }', fragmentShader: scan ? SCREE : RUBBLE,
  });
  const quad = new FullScreenQuad(m), prev = renderer.getRenderTarget();
  renderer.setRenderTarget(rt); quad.render(renderer); renderer.setRenderTarget(prev);
  m.dispose(); quad.dispose(); scan?.dispose();
  return rt.texture;
}

/** The photographs: the small stones underfoot (2 m of ground), a slope of scree with blocks on it and one with the rock
 *  breaking through (80 m each, from the air). null for one that doesn't arrive: then stones are drawn by chance */
export function fetchScree(low: boolean) {
  const get = async (url: string) => {
    try {
      const t = await new THREE.TextureLoader().loadAsync(url);
      t.generateMipmaps = false; t.minFilter = THREE.LinearFilter;
      return t;
    } catch { return null; }
  };
  return Promise.all((low ? [small, slopeSmall, cragSmall] : [large, slope, crag]).map(get));
}
