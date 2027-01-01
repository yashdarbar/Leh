import * as THREE from 'three';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import { LIGHT_DIR } from './daytime';
import { PHONE } from './quality';
import type { Pass } from './rehearse';

// The picture at full size, put together over time.
//
// The scene is drawn smaller than the screen (quality.ts decides how much), and each frame is shifted by a different
// fraction of a pixel, so over some frames every spot of the full-size picture has been looked at. This pass keeps
// that full-size picture: it finds where each pixel's surface stood in the last one (from its depth and how the
// camera moved; the jeep moves on its own), takes the old colour from there and folds the new sample in. Edges come
// out smooth and fine detail comes back, for far less than drawing every pixel.
//
// What has come into view since, or changed colour, must not drag its old picture along: the old colour is held to
// the range of the new samples round it.
const VERT = /* glsl */ `
  out vec2 vUv;
  void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`;

// Where a pixel's surface was a frame ago is a matrix times (its ray × its distance, 1). The ray part is the same
// straight ramp over the whole screen, so the corners work it out and the pixels only scale and add.
const RESOLVE_VERT = /* glsl */ `
  uniform mat4 uRe, uReJeep, uToJeep; // from this frame's view to the last one's screen: the land, the jeep; to the jeep
  uniform vec2 uProj;
  out vec2 vUv;
  out vec3 vLand, vJeep, vBox;
#ifdef OTHERS
  out vec3 vRay;
#endif
  void main() {
    vUv = uv;
    vec4 ray = vec4((uv * 2.0 - 1.0) / uProj, -1.0, 0.0);
    vLand = (uRe * ray).xyw; vJeep = (uReJeep * ray).xyw; vBox = (uToJeep * ray).xyz;
#ifdef OTHERS
    vRay = ray.xyz;
#endif
    gl_Position = vec4(position.xy, 0.0, 1.0);
  }`;

const RESOLVE = /* glsl */ `
  uniform sampler2D tCur;    // the finished picture, small; a: distance along the view
  uniform sampler2D tHist;   // the last full-size picture
  uniform vec2 uIn, uOut, uJit;
  uniform mat4 uRe, uReJeep, uToJeep;
  uniform vec3 uBoxMid, uBoxHalf, uLean; // uLean: how far the jeep's shadow slides sideways per metre down; z: how fast the jeep goes
  uniform float uKeep, uFrame;
  in vec2 vUv;
  in vec3 vLand, vJeep, vBox;
#ifdef OTHERS
  // the vehicles of those you drive together with: each as the jeep
  in vec3 vRay;
  uniform mat4 uReO[OTHERS], uToO[OTHERS];
  uniform vec3 uMidO[OTHERS], uHalfO[OTHERS], uLeanO[OTHERS];
#endif
  out vec4 outColor;

  // the last picture, read with a sharp (Catmull-Rom) filter so that it doesn't soften a little more every frame
  vec3 history(vec2 uv) {
    vec2 p = uv * uOut, c = floor(p - 0.5) + 0.5, f = p - c;
    vec2 w0 = f * (-0.5 + f * (1.0 - 0.5 * f)), w3 = f * f * (-0.5 + 0.5 * f), w2 = f * (0.5 + f * (2.0 - 1.5 * f)), w12 = 1.0 - w0 - w3;
    vec2 t = 1.0 / uOut, t0 = (c - 1.0) * t, t12 = (c + w2 / w12) * t, t3 = (c + 2.0) * t;
    vec2 a = vec2(w0.x, w3.x) * w12.y, b = vec2(w0.y, w3.y) * w12.x;
    float m = w12.x * w12.y;
    vec3 s = textureLod(tHist, t12, 0.0).rgb * m
      + textureLod(tHist, vec2(t0.x, t12.y), 0.0).rgb * a.x + textureLod(tHist, vec2(t3.x, t12.y), 0.0).rgb * a.y
      + textureLod(tHist, vec2(t12.x, t0.y), 0.0).rgb * b.x + textureLod(tHist, vec2(t12.x, t3.y), 0.0).rgb * b.y;
    return s / (m + a.x + a.y + b.x + b.y);
  }

  // A phone's picture is made from scenes half its size (quality.ts). Each of its pixels takes only from the samples that
  // fell close by (fine), and waits for them, or it would be as soft as those scenes are.
  #ifdef FINE
    #define TAP_FINE w *= w; fine += s.rgb * w; wf += w;
    #define ON_LAND (onJeep ? 0.0 : 1.0)
  #else
    #define TAP_FINE
    #define ON_LAND 1.0
  #endif
  #define TAP(o) { vec4 s = texelFetch(tCur, clamp(c + o, ivec2(0), hi), 0); vec2 d = at + vec2(o); \
    float w = max(1.0 - 0.36 * dot(d, d), 0.0); w *= w; w *= w; \
    sum += s.rgb * w; ws += w; TAP_FINE m1 += s.rgb; m2 += s.rgb * s.rgb; near = min(near, s.a); }

  void main() {
    vec2 q = vUv * uIn;
    ivec2 hi = ivec2(uIn) - 1, c = ivec2(q + uJit);
    vec2 at = vec2(c) + 0.5 - uJit - q;   // from this pixel to the nearest sample, in small pixels
    vec3 sum = vec3(0.0), m1 = vec3(0.0), m2 = vec3(0.0);
    float ws = 0.0, near = 1e9;
  #ifdef FINE
    vec3 fine = vec3(0.0);
    float wf = 0.0;
  #endif
    TAP(ivec2(0))
  #ifdef FINE
    float wc = wf;
  #else
    float wc = ws;
  #endif
    TAP(ivec2(1, 0)) TAP(ivec2(-1, 0)) TAP(ivec2(0, 1)) TAP(ivec2(0, -1))
  #if TAPS > 5
    TAP(ivec2(1, 1)) TAP(ivec2(-1, 1)) TAP(ivec2(1, -1)) TAP(ivec2(-1, -1))
  #endif
    vec3 cur = sum / ws;

    // where this was a frame ago (by the nearest thing round here, so that edges take their front's motion)
    vec3 B = vBox * near + uToJeep[3].xyz - uBoxMid, J = abs(B);
    bool onJeep = J.x < uBoxHalf.x && J.y < uBoxHalf.y && J.z < uBoxHalf.z;
    vec3 was = onJeep ? vJeep * near + uReJeep[3].xyw : vLand * near + uRe[3].xyw;
  #ifdef OTHERS
    float thrown = 0.0;
    if (!onJeep) {
      vec4 V = vec4(vRay * near, 1.0);
      for (int i = 0; i < OTHERS; i++) {
        vec3 b = (uToO[i] * V).xyz - uMidO[i], j = abs(b);
        if (j.x < uHalfO[i].x && j.y < uHalfO[i].y && j.z < uHalfO[i].z) { onJeep = true; was = (uReO[i] * V).xyw; break; }
        vec2 s = abs(b.xz - uLeanO[i].xy * b.y) - uHalfO[i].xz - uHalfO[i].y * abs(uLeanO[i].xy);
        thrown = max(thrown, uLeanO[i].z * clamp(1.0 - 1.5 * max(s.x, s.y), 0.0, 1.0));
      }
    }
  #endif
    vec2 h = was.xy / was.z * 0.5 + 0.5, off = abs(h - 0.5);
    if (uKeep < 0.5 || was.z <= 0.0 || max(off.x, off.y) > 0.5) { outColor = vec4(cur, ON_LAND); return; }

  #ifdef FINE
    // what has just come out from behind the vehicle: the last picture has the vehicle there, and its colours would lie in
    // stripes along the road, one for each frame
    float anew = abs(textureLod(tHist, h, 0.0).a - ON_LAND);
  #endif
    vec3 old = history(h);
    vec2 go = (h - vUv) * uOut;
    float moved = min(dot(go, go) * 0.01, 1.0);
    // The jeep's shadow goes with the jeep, over ground that stays: there the old picture is soon wrong and would leave
    // streaks, so it counts for less. (In its shadow: slid towards the sun to the jeep's middle, it's inside the jeep.)
    vec2 S = abs(B.xz - uLean.xy * B.y) - uBoxHalf.xz - uBoxHalf.y * abs(uLean.xy);
    float shade = onJeep ? 0.0 : uLean.z * clamp(1.0 - 1.5 * max(S.x, S.y), 0.0, 1.0);
  #ifdef OTHERS
    if (!onJeep) shade = max(shade, thrown);
  #endif
    // hold it to what the samples round here allow: loosely while the view stands still, tightly in motion
    m1 *= 1.0 / float(TAPS);
    vec3 sd = sqrt(max(m2 * (1.0 / float(TAPS)) - m1 * m1, 0.0)) * mix(2.0, 1.1, moved) * (1.0 - 0.4 * shade) + 0.004;
    vec3 far = old - m1, r = abs(far) / sd;
    old = m1 + far / max(1.0, max(r.x, max(r.y, r.z)));
    // a sample that fell close to this pixel counts for more than one that fell between
  #ifdef FINE
    vec3 col = mix(old, mix(fine / wf, cur, shade), mix(mix(0.05, 0.11, moved) * (0.1 + 1.1 * wc), SHADE, shade));
    col = mix(col, cur, smoothstep(0.1, 0.5, anew));
  #else
    vec3 col = mix(old, cur, mix(mix(0.05, 0.11, moved) * (0.25 + 1.1 * wc), 0.5, shade));
  #endif
    // (ten bits a colour: a little noise keeps slow changes from sticking)
    float n = fract(52.9829189 * fract(dot(gl_FragCoord.xy + 5.588238 * uFrame, vec2(0.06711056, 0.00583715))));
    outColor = vec4(col + (n - 0.5) / 1023.0, ON_LAND);
  }`;

const PRESENT = /* glsl */ `
  uniform sampler2D tSrc;
#ifdef SOFT
  uniform sampler2D tSoft;
  SOFT_COC
  in vec2 vUv;
#endif
  uniform float uFrame, uSharp;
  out vec4 outColor;
  void main() {
    ivec2 p = ivec2(gl_FragCoord.xy);
    vec3 c = texelFetch(tSrc, p, 0).rgb;
    // sharpened where there is room for it, after AMD's contrast-adaptive sharpening: least at edges that are strong already
    // (past the picture's rim a fetch gives 0; the vignette hides that one pixel)
    vec3 n = texelFetchOffset(tSrc, p, 0, ivec2(0, 1)).rgb, s = texelFetchOffset(tSrc, p, 0, ivec2(0, -1)).rgb;
    vec3 e = texelFetchOffset(tSrc, p, 0, ivec2(1, 0)).rgb, w = texelFetchOffset(tSrc, p, 0, ivec2(-1, 0)).rgb;
    float lo = min(c.g, min(min(n.g, s.g), min(e.g, w.g))), up = max(c.g, max(max(n.g, s.g), max(e.g, w.g)));
    float k = -uSharp * sqrt(clamp(min(lo, 1.0 - up) / max(up, 1e-3), 0.0, 1.0));
    c = (c + (n + s + e + w) * k) / (1.0 + 4.0 * k);
#ifdef SOFT
    vec2 h = 0.5 / vec2(textureSize(tSoft, 0));
    vec4 b = 0.25 * (texture(tSoft, vUv + h) + texture(tSoft, vUv - h) + texture(tSoft, vUv + vec2(h.x, -h.y)) + texture(tSoft, vUv + vec2(-h.x, h.y)));
    // (how much is worked out for the four samples round here and blended, or the edges would show the steps of the smaller picture)
    vec2 q = (vUv + uShift) * vec2(textureSize(tDepth, 0)) - 0.5, f = fract(q);
    ivec2 at = ivec2(floor(q)), hi = textureSize(tDepth, 0) - 1;
    #define SOFTNESS(o) smoothstep(0.6, 2.6, abs(size(texelFetch(tDepth, clamp(at + o, ivec2(0), hi), 0).a)))
    float k4 = mix(mix(SOFTNESS(ivec2(0)), SOFTNESS(ivec2(1, 0)), f.x), mix(SOFTNESS(ivec2(0, 1)), SOFTNESS(ivec2(1, 1)), f.x), f.y);
    c = mix(c, b.rgb, max(k4, smoothstep(0.0, 0.1, b.a)));
#endif
    // a whisper of grain, easing off in deep shade and bright sky; it also keeps the big smooth gradients (sky, water)
    // from banding
    float g = fract(52.9829189 * fract(dot(gl_FragCoord.xy + vec2(5.588238, 3.17) * uFrame, vec2(0.06711056, 0.00583715))));
    outColor = vec4(c + (g - 0.5) * (0.0095 - 0.0045 * abs(c.g * 2.0 - 1.0)), 1.0);
  }`;

// Out of focus (the photo mode). Each spot of the picture becomes a disc, as large as it is far from what the lens is on;
// this gathers the discs that reach each pixel, at half size. What stands behind never spreads over what stands before
// it; what is before the focus does spread, over everything. For that every pixel must know how large the discs in front of it
// are, however thin the thing (a pole, a flag line): NEAR finds the largest in each tile of the picture, SPREAD hands it to
// the tiles it reaches.
const COC = /* glsl */ `
  uniform sampler2D tDepth;
  uniform vec2 uShift;  // where this frame's samples fell
  uniform float uFocus, uDeep, uGain, uMost; // m; all this far before and behind it is sharp too; the disc's radius for what is endlessly far, and at the most (full-size pixels)
  float size(float d) { float o = d - uFocus; return clamp(uGain * sign(o) * max(abs(o) - uDeep, 0.0) / max(d, 0.05), -uMost, uMost); } // (less than 0: before the focus)
  float disc(vec2 uv) { return size(texture(tDepth, uv + uShift).a); }`;
const TILE = 8;
const NEAR = /* glsl */ `
  ${COC}
  out vec4 outColor;
  void main() {
    ivec2 at = ivec2(gl_FragCoord.xy) * TILE, hi = textureSize(tDepth, 0) - 1;
    float near = 1e9;
    for (int i = 0; i < TILE * TILE; i++) near = min(near, texelFetch(tDepth, min(at + ivec2(i % TILE, i / TILE), hi), 0).a);
    outColor = vec4(max(0.0, -size(near)));
  }`;
const SPREAD = /* glsl */ `
  uniform sampler2D tNear;
  uniform float uTile; // full-size pixels
  uniform int uReach;
  out vec4 outColor;
  void main() {
    ivec2 p = ivec2(gl_FragCoord.xy), hi = textureSize(tNear, 0) - 1;
    float R = 0.0;
    for (int y = -uReach; y <= uReach; y++) for (int x = -uReach; x <= uReach; x++) {
      float s = texelFetch(tNear, clamp(p + ivec2(x, y), ivec2(0), hi), 0).r;
      if (s > (length(vec2(x, y)) - 2.0) * uTile) R = max(R, s);
    }
    outColor = vec4(R);
  }`;
// rgb: the soft picture; a: how much of it is spread over from in front
const DEFOCUS = /* glsl */ `
  uniform sampler2D tSrc, tNear;
  uniform vec2 uOut;
  uniform int uTaps;
  ${COC}
  in vec2 vUv;
  out vec4 outColor;
  // (lamps and the sun's glints are brighter than the screen can show: brought back, so that they open into bright discs)
  vec3 lit(vec2 uv) { vec3 c = textureLod(tSrc, uv, 0.0).rgb; c *= c; return c / (1.12 - min(max(c.r, max(c.g, c.b)), 1.0)); }
  void main() {
    float own = disc(vUv), wide = abs(own), R = max(wide, texture(tNear, vUv).r);
    vec2 px = 1.0 / uOut;
    // (four neighbours look at four different sets of spots, and the last pass takes the four together)
    ivec2 g = ivec2(gl_FragCoord.xy) & 1;
    float turn = float(g.x + 2 * g.y);
    vec3 back = lit(vUv) * 0.02, front = vec3(0.0);
    float wb = 0.02, wf = 0.0;
    if (R > 0.75) for (int i = 0; i < uTaps; i++) {
      float a = float(i) * 2.39996 + turn * 1.5708, r = R * sqrt((float(i) + (turn + 0.5) * 0.25) / float(uTaps));
      vec2 uv = vUv + vec2(cos(a), sin(a)) * r * px;
      float s = disc(uv), soft = 0.75 + R * 0.06;
      vec3 c = lit(uv);
      if (s < own - 1.0 && s < 0.0) { float w = smoothstep(-soft, soft, -s - r) * R * R / (s * s); front += c * w; wf += w; } // (a larger disc is thinner)
      else { float w = smoothstep(-soft, soft, min(abs(s), wide) - r); back += c * w; wb += w; }
    }
    float over = min(1.0, wf / float(uTaps));
    vec3 c = mix(back / wb, front / max(wf, 1e-4), over);
    outColor = vec4(sqrt(c * 1.12 / (1.0 + max(c.r, max(c.g, c.b)))), over);
  }`;

const halton = (i: number, b: number) => { let f = 1, r = 0; while (i > 0) { f /= b; r += f * (i % b); i = Math.floor(i / b); } return r; };
const STEPS = 32;
const SHIFTS = Array.from({ length: STEPS }, (_, i) => [halton(i + 1, 2) - 0.5, halton(i + 1, 3) - 0.5] as const);

/** ten bits a colour in four bytes: half the memory traffic of half floats, which is what the small chips lack */
function tenBit() {
  const rt = new THREE.WebGLRenderTarget(1, 1, { depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter });
  rt.texture.internalFormat = 'RGB10_A2';
  rt.texture.type = 'UNSIGNED_INT_2_10_10_10_REV' as unknown as THREE.TextureDataType;
  return rt;
}

const _a = new THREE.Vector3(), _b = new THREE.Vector3();
const mk = (vert: string, frag: string, uniforms: Record<string, THREE.IUniform>, defines = {}) => new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, depthTest: false, depthWrite: false, uniforms, defines, vertexShader: vert, fragmentShader: frag });

/** the vehicle of somebody you drive together with (together/crowd.ts): where it stands now and in the last picture, and the box round it */
export interface Mover { now: THREE.Matrix4; was: THREE.Matrix4; mid: THREE.Vector3; half: THREE.Vector3 }
/** so many of them at once: the nearest */
const OTHERS = PHONE ? 2 : 4;

export class Upscale {
  /** the finished picture at the scene's size, for resolve() to take in */
  readonly input = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, depthBuffer: false, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter });
  private hist = [tenBit(), tenBit()];
  private quad = new FullScreenQuad();
  private resolve: THREE.ShaderMaterial;
  private present: THREE.ShaderMaterial;
  /** out of focus: how far off the picture is sharp (m), and how much the rest is blurred (0..1; 0 costs nothing) */
  focus = 10;
  blur = 0;
  /** for the picture that is kept: many more looks at it, too slow to do every frame */
  fine = false;
  /** a box round the vehicle, in its own frame: its middle, and half its size */
  readonly boxMid = new THREE.Vector3();
  readonly boxHalf = new THREE.Vector3();
  /** the others' vehicles that are near, nearest first; none: then nothing here is any different */
  others: readonly Mover[] = [];
  private many: THREE.ShaderMaterial | null = null;
  private soft: Record<'to' | 'tiles' | 'reach', THREE.WebGLRenderTarget> & Record<'near' | 'spread' | 'gather' | 'present', THREE.ShaderMaterial> | null = null;
  private frame = 0;
  private keep = false;
  private shift = [0, 0] as readonly [number, number];
  private prevVP = new THREE.Matrix4();
  private prevJeep = new THREE.Matrix4();
  private prevPos = new THREE.Vector3();
  private vp = new THREE.Matrix4();
  private inv = new THREE.Matrix4();
  private pos = new THREE.Vector3();
  private jeepPos = new THREE.Vector3();
  private jeepWas = new THREE.Vector3();
  private sun = new THREE.Vector3();
  private p8 = 0;
  private p9 = 0;

  constructor(private low: boolean) {
    this.resolve = mk(RESOLVE_VERT, RESOLVE, {
      tCur: { value: this.input.texture }, tHist: { value: null },
      uIn: { value: new THREE.Vector2() }, uOut: { value: new THREE.Vector2() }, uJit: { value: new THREE.Vector2() }, uProj: { value: new THREE.Vector2() },
      uRe: { value: new THREE.Matrix4() }, uReJeep: { value: new THREE.Matrix4() }, uToJeep: { value: new THREE.Matrix4() },
      // what you drive with all it carries, down to just above where its tyres meet the ground (Kind.whole)
      uBoxMid: { value: this.boxMid }, uBoxHalf: { value: this.boxHalf }, uLean: { value: new THREE.Vector3() },
      uKeep: { value: 0 }, uFrame: { value: 0 },
    }, PHONE ? { TAPS: 5, FINE: 1, SHADE: 0.3 } : { TAPS: low ? 5 : 9 });
    this.present = mk(VERT, PRESENT, { tSrc: { value: null }, uFrame: { value: 0 }, uSharp: { value: 0.15 } });
  }

  /** the same as `resolve`, while others are near */
  get company() {
    const each = <V>(f: () => V) => ({ value: Array.from({ length: OTHERS }, f) });
    return (this.many ??= mk(RESOLVE_VERT, RESOLVE, {
      ...this.resolve.uniforms,
      uReO: each(() => new THREE.Matrix4()), uToO: each(() => new THREE.Matrix4()),
      uMidO: each(() => new THREE.Vector3()), uHalfO: each(() => new THREE.Vector3()), uLeanO: each(() => new THREE.Vector3()),
    }, { ...this.resolve.defines, OTHERS }));
  }
  private meet(camera: THREE.PerspectiveCamera) {
    const u = this.company.uniforms;
    for (let i = 0; i < OTHERS; i++) {
      const o = this.others[i];
      if (!o) { u.uHalfO.value[i].set(-1, -1, -1); u.uLeanO.value[i].set(0, 0, 0); continue; }
      this.inv.copy(o.now).invert();
      u.uToO.value[i].multiplyMatrices(this.inv, camera.matrixWorld);
      u.uReO.value[i].multiplyMatrices(this.prevVP, o.was).multiply(u.uToO.value[i]);
      u.uMidO.value[i].copy(o.mid); u.uHalfO.value[i].copy(o.half);
      this.lean(u.uLeanO.value[i], _a.setFromMatrixPosition(o.now).distanceTo(_b.setFromMatrixPosition(o.was)));
    }
    return this.company;
  }
  /** how far the shadow of what `inv` belongs to slides per metre down, and how fast it goes (by: m since the last picture) */
  private lean(out: THREE.Vector3, by: number) {
    this.sun.copy(LIGHT_DIR).transformDirection(this.inv);
    // (a low sun throws it a long way; four metres out for each one up is enough)
    const down = Math.max(this.sun.y, 0.25 * Math.hypot(this.sun.x, this.sun.z), 1e-3);
    out.set(this.sun.x / down, this.sun.z / down, THREE.MathUtils.smoothstep(by, 0.01, 0.12));
  }

  /** the next frame's picture has nothing to do with the last one's */
  cut() { this.keep = false; }

  setSize(iw: number, ih: number, w: number, h: number) {
    if (this.input.width !== iw || this.input.height !== ih) this.input.setSize(iw, ih);
    if (this.hist[0].width !== w || this.hist[0].height !== h) { for (const t of this.hist) t.setSize(w, h); this.keep = false; }
  }

  /** shift the camera by this frame's fraction of a pixel; unshift() after the scene is drawn */
  shiftCamera(camera: THREE.PerspectiveCamera) {
    this.shift = SHIFTS[this.frame++ % STEPS];
    const e = camera.projectionMatrix.elements;
    this.p8 = e[8]; this.p9 = e[9];
    e[8] -= (2 * this.shift[0]) / this.input.width;
    e[9] -= (2 * this.shift[1]) / this.input.height;
  }
  unshift(camera: THREE.PerspectiveCamera) {
    const e = camera.projectionMatrix.elements;
    e[8] = this.p8; e[9] = this.p9;
  }

  get passes(): Pass[] { return [[this.resolve, this.hist[0]], [this.present, null]]; }

  render(r: THREE.WebGLRenderer, camera: THREE.PerspectiveCamera, jeep: THREE.Matrix4) {
    const u = this.resolve.uniforms;
    this.vp.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    this.pos.setFromMatrixPosition(camera.matrixWorld);
    if (this.pos.distanceTo(this.prevPos) > 12) this.keep = false; // a jump (R, another camera), not a move
    this.hist.reverse();
    u.tHist.value = this.hist[1].texture;
    u.uIn.value.set(this.input.width, this.input.height);
    u.uOut.value.set(this.hist[0].width, this.hist[0].height);
    u.uJit.value.set(this.shift[0], this.shift[1]);
    u.uProj.value.set(camera.projectionMatrix.elements[0], camera.projectionMatrix.elements[5]);
    u.uRe.value.multiplyMatrices(this.prevVP, camera.matrixWorld);
    this.inv.copy(jeep).invert();
    u.uToJeep.value.multiplyMatrices(this.inv, camera.matrixWorld);
    u.uReJeep.value.multiplyMatrices(this.prevVP, this.prevJeep).multiply(u.uToJeep.value);
    this.jeepPos.setFromMatrixPosition(jeep);
    this.lean(u.uLean.value, this.jeepPos.distanceTo(this.jeepWas));
    this.jeepWas.copy(this.jeepPos);
    u.uKeep.value = this.keep ? 1 : 0;
    u.uFrame.value = this.frame % 64;
    this.quad.material = this.others.length ? this.meet(camera) : this.resolve;
    r.setRenderTarget(this.hist[0]);
    this.quad.render(r);
    const show = this.blur > 0 ? this.defocus(r) : this.present;
    show.uniforms.tSrc.value = this.hist[0].texture;
    show.uniforms.uFrame.value = this.frame % 64;
    this.quad.material = show;
    r.setRenderTarget(null);
    this.quad.render(r);
    this.prevVP.copy(this.vp);
    this.prevJeep.copy(jeep);
    this.prevPos.copy(this.pos);
    this.keep = true;
  }

  /** the soft picture, and what lays it under the sharp one */
  private defocus(r: THREE.WebGLRenderer) {
    const h = this.hist[0], at = () => ({ tDepth: { value: this.input.texture }, uShift: { value: new THREE.Vector2() }, uFocus: { value: 1 }, uDeep: { value: 0 }, uGain: { value: 0 }, uMost: { value: 1 } });
    const s = (this.soft ??= {
      to: new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, depthBuffer: false }),
      tiles: new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, depthBuffer: false }),
      reach: new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, depthBuffer: false }),
      near: mk(VERT, NEAR, at(), { TILE }),
      spread: mk(VERT, SPREAD, { tNear: { value: null }, uTile: { value: 8 }, uReach: { value: 4 } }),
      gather: mk(VERT, DEFOCUS, { tSrc: { value: null }, tNear: { value: null }, uOut: { value: new THREE.Vector2() }, uTaps: { value: 32 }, ...at() }),
      present: mk(VERT, PRESENT.replace('SOFT_COC', () => COC), { tSrc: { value: null }, tSoft: { value: null }, uFrame: { value: 0 }, uSharp: { value: 0.15 }, ...at() }, { SOFT: 1 }),
    });
    const w = Math.max(1, h.width >> 1), t = Math.max(1, h.height >> 1);
    if (s.to.width !== w || s.to.height !== t) s.to.setSize(w, t);
    const tw = Math.ceil(this.input.width / TILE), th = Math.ceil(this.input.height / TILE);
    if (s.tiles.width !== tw || s.tiles.height !== th) { s.tiles.setSize(tw, th); s.reach.setSize(tw, th); }
    for (const m of [s.near, s.gather, s.present]) {
      m.uniforms.uShift.value.set(this.shift[0] / this.input.width, this.shift[1] / this.input.height);
      m.uniforms.uFocus.value = this.focus;
      m.uniforms.uDeep.value = Math.min(1.5, this.focus * 0.25); // (enough for the whole jeep)
      // (as with a real lens: the nearer it is set and the more it is zoomed in, the softer the distance. Set on far
      // mountains, all but the nearest is sharp)
      m.uniforms.uGain.value = 0.026 * this.blur * h.height * Math.min(1, (7 * this.resolve.uniforms.uProj.value.y) / this.focus);
      m.uniforms.uMost.value = 0.03 * this.blur * h.height;
    }
    const tile = (TILE * h.height) / this.input.height;
    s.spread.uniforms.tNear.value = s.tiles.texture;
    s.spread.uniforms.uTile.value = tile;
    s.spread.uniforms.uReach.value = Math.min(12, Math.ceil((0.03 * this.blur * h.height) / tile) + 1);
    for (const [m, to] of [[s.near, s.tiles], [s.spread, s.reach]] as const) { this.quad.material = m; r.setRenderTarget(to); this.quad.render(r); }
    s.gather.uniforms.uTaps.value = this.fine ? 160 : this.low ? 28 : 56;
    s.gather.uniforms.tNear.value = s.reach.texture;
    s.gather.uniforms.tSrc.value = h.texture;
    s.gather.uniforms.uOut.value.set(h.width, h.height);
    s.present.uniforms.tSoft.value = s.to.texture;
    this.quad.material = s.gather;
    r.setRenderTarget(s.to);
    this.quad.render(r);
    return s.present;
  }
}
