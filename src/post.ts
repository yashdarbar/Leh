import * as THREE from 'three';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import type { Tier } from './quality';
import { SUN_POS, MOON_DIR, atTimes, numAtTimes } from './daytime';
import { nightU } from './night';
import type { PangongAir } from './pangong';
import type { Pass } from './rehearse';
import { Upscale } from './upscale';

// The scene is drawn once, in linear HDR, into a half-float target. Then:
//   bloom: the brightest bits (sun, glints on water, sunlit snow) at 1/4 and 1/8 size, blurred
//   finish: one full-screen pass that does sun shafts through the ridges, a little ambient occlusion
//   (high tier), the lens glare, ACES, a colour grade and vignette.
// All that at a part of the screen's size (scale). upscale.ts then brings it up to the full size over time, sharpens it
// and adds the grain.
// Ideas taken from Spacify's finish pass (post.ts) and the three.js AAA graphics checklist.

const VERT = /* glsl */ `
  out vec2 vUv;
  void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`;

function pass(frag: string, uniforms: Record<string, THREE.IUniform>, defines: Record<string, string | number> = {}) {
  return new THREE.ShaderMaterial({
    glslVersion: THREE.GLSL3,
    uniforms,
    defines,
    vertexShader: VERT,
    fragmentShader: frag,
    depthTest: false,
    depthWrite: false,
  });
}

const BRIGHT = /* glsl */ `
  uniform sampler2D tSrc;
  uniform vec2 uTexel;
  uniform float uThreshold, uKaris;
  in vec2 vUv;
  out vec4 outColor;
  // Karis average (One Revolution's post.js, after Jimenez): each tap weighted 1/(1+luma), so one glint
  // on the water can't flicker the whole bloom. Only round Pangong (uKaris is the zone).
  float kw(vec3 c) { return mix(1.0, 1.0 / (1.0 + dot(c, vec3(0.2126, 0.7152, 0.0722))), uKaris); }
  vec3 tap(vec2 uv) {
    vec3 c = texture(tSrc, uv).rgb;
    // NaNs and pinpricks far brighter than anything round them would smear into squares
    if (!(all(greaterThanEqual(c, vec3(0.0))) && all(lessThanEqual(c, vec3(65000.0))))) c = vec3(0.0);
    return min(c, vec3(24.0));
  }
  void main() {
    vec2 o = uTexel;
    vec3 a = tap(vUv + vec2(-o.x, -o.y)), b = tap(vUv + vec2(o.x, -o.y)), d = tap(vUv + vec2(-o.x, o.y)), e = tap(vUv + vec2(o.x, o.y));
    float wa = kw(a), wb = kw(b), wd = kw(d), we = kw(e);
    vec3 c = (a * wa + b * wb + d * wd + e * we) / (wa + wb + wd + we);
    float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
    float k = max(l - uThreshold, 0.0);
    k = k * k / (k + 0.6); // a soft knee
    outColor = vec4(c * (k / max(l, 1e-4)), 1.0);
  }`;

const BLUR = /* glsl */ `
  uniform sampler2D tSrc;
  uniform vec2 uDir;
  in vec2 vUv;
  out vec4 outColor;
  void main() {
    // 9 taps of a Gaussian folded into 5 bilinear reads
    vec3 c = texture(tSrc, vUv).rgb * 0.2270270270;
    c += texture(tSrc, vUv + uDir * 1.3846153846).rgb * 0.3162162162;
    c += texture(tSrc, vUv - uDir * 1.3846153846).rgb * 0.3162162162;
    c += texture(tSrc, vUv + uDir * 3.2307692308).rgb * 0.0702702703;
    c += texture(tSrc, vUv - uDir * 3.2307692308).rgb * 0.0702702703;
    outColor = vec4(c, 1.0);
  }`;

// the long blue streak an anamorphic lens draws from a hot point (One Revolution, post.js): two wide
// horizontal blurs of the bloom at 1/4 × 1/8 size
const STREAK = /* glsl */ `
  uniform sampler2D tSrc;
  uniform float uStep;
  in vec2 vUv;
  out vec4 outColor;
  void main() {
    vec3 s = vec3(0.0); float ws = 0.0;
    for (int i = -7; i <= 7; i++) {
      float w = exp(-float(i * i) / 22.0);
      s += texture(tSrc, vUv + vec2(float(i) * uStep, 0.0)).rgb * w; ws += w;
    }
    outColor = vec4(s / ws, 1.0);
  }`;

// sun shafts: the bright sky carried along the line from the sun, cut off by anything standing in front of it, so
// light streams through the notches between ridges and past the poplars. They are soft, so they are drawn at 1/4
// size with jittered steps and then blurred; at full size this was the dearest thing in a view of the sunset.
const RAYS = /* glsl */ `
  uniform sampler2D tScene, tDepth;
  uniform vec2 uSun;
  in vec2 vUv;
  out vec4 outColor;
  void main() {
    vec2 st = (uSun - vUv) / float(RAY_STEPS);
    vec2 uv = vUv + st * fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
    float acc = 0.0, w = 1.0;
    for (int i = 0; i < RAY_STEPS; i++) {
      vec2 q = clamp(uv, vec2(0.002), vec2(0.998));
      float sky = step(0.99999, textureLod(tDepth, q, 0.0).r);
      float l = dot(textureLod(tScene, q, 0.0).rgb, vec3(0.2126, 0.7152, 0.0722));
      acc += sky * smoothstep(0.9, 3.0, l) * w;
      w *= RAY_FADE;
      uv += st;
    }
    outColor = vec4(acc / float(RAY_STEPS), 0.0, 0.0, 1.0);
  }`;

const FINISH = /* glsl */ `
  uniform sampler2D tScene, tDepth, tBloomA, tBloomB, tAir, tStreak, tRays;
  uniform float uTime, uAspect, uExposure, uBloom, uSunSeen, uRays, uZone, uAirOn, uNight, uIn, uLampOn;
  uniform vec2 uSun, uTexel, uProj, uNearFar;
  uniform vec3 uRaysCol, uGlareCol, uLampA, uLampB, uLampD, uLampCol, uLampAir;
  in vec2 vUv;
  out vec4 outColor;

  // distance along the view of a (standard, 0 near .. 1 far) depth
  float viewW(float d) {
    float n = uNearFar.x, f = uNearFar.y;
    return n * f / (f - d * (f - n));
  }
  vec3 eyeAt(vec2 uv) {
    float w = viewW(texture(tDepth, uv).r);
    return vec3((uv * 2.0 - 1.0) / uProj * w, -w);
  }

  // light a lamp pours into clear air along a ray from the eye, out to t1 (One Revolution, air.js: the integral of
  // 1/d² along the ray, in closed form)
  float lampFog(vec3 rd, vec3 L, float t1) {
    vec3 q = -L; float b = dot(rd, q), c = dot(q, q), h = sqrt(max(c - b * b, 0.0004));
    return (atan((t1 + b) / h) - atan(b / h)) / h;
  }
  // the jeep's headlight beams in the night air: a few steps along the view ray, packed toward the eye, each
  // taking the light of the cones there (1/d², a soft edge): one from each headlamp, turned a little outward, as
  // on the ground (light.ts). Dust and the thin air are what shows them.
  vec3 beams(vec2 uv) {
    float w = viewW(texture(tDepth, uv).r);
    vec3 P = vec3((uv * 2.0 - 1.0) / uProj * w, -w);
    float tmax = min(length(P), 70.0);
    vec3 rd = normalize(P);
    float j = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))) + uTime * 0.618);
    float acc = 0.0, tPrev = 0.0;
    vec3 out1 = (uLampB - uLampA) * 0.06, DA = normalize(uLampD - out1), DB = normalize(uLampD + out1);
    for (int i = 0; i < BEAM_STEPS; i++) {
      float u = (float(i) + j) / float(BEAM_STEPS);
      float t = tmax * u * u;
      float dt = t - tPrev; tPrev = t;
      vec3 va = rd * t - uLampA, vb = rd * t - uLampB;
      vec2 d2 = vec2(dot(va, va), dot(vb, vb));
      acc += dot(smoothstep(vec2(uLampAir.x), vec2(uLampAir.y), vec2(dot(va, DA), dot(vb, DB)) * inversesqrt(d2)) / (d2 + 0.8), vec2(0.5)) * dt;
    }
    acc *= uLampAir.z;
    // and the glow round the lamps themselves, when they face the eye
    float face = max(dot(normalize(-(uLampA + uLampB)), uLampD), 0.0);
    float glow = (lampFog(rd, uLampA, tmax) + lampFog(rd, uLampB, tmax)) * 0.5 * uLampAir.z * pow(face, 3.0);
    return uLampCol * (acc * 0.06 + glow * 0.02);
  }

#ifdef SSAO
  // McGuire's scalable AO, one pass, from the depth alone: creases at the foot of walls, under the jeep,
  // between boulders. Near things only (within 120 m), a metre's reach.
  float occlusion(vec2 uv) {
    float d = texture(tDepth, uv).r;
    if (d >= 1.0) return 1.0;
    float w = viewW(d);
    if (w > 120.0) return 1.0;
    vec3 P = vec3((uv * 2.0 - 1.0) / uProj * w, -w);
    vec3 r = eyeAt(uv + vec2(uTexel.x, 0.0)) - P, l = P - eyeAt(uv - vec2(uTexel.x, 0.0));
    vec3 u = eyeAt(uv + vec2(0.0, uTexel.y)) - P, b = P - eyeAt(uv - vec2(0.0, uTexel.y));
    vec3 N = cross(abs(r.z) < abs(l.z) ? r : l, abs(u.z) < abs(b.z) ? u : b);
    N *= inversesqrt(max(dot(N, N), 1e-24));
    if (dot(N, P) > 0.0) N = -N;
    const float R = 1.1;
    float px = min(R * uProj.y * 0.5 / (w * uTexel.y), 48.0);
    if (px < 2.0) return 1.0;
    float spin = 6.2832 * fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
    float sum = 0.0;
    for (int i = 0; i < 12; i++) {
      float t = (float(i) + 0.5) / 12.0, a = t * 43.98 + spin;
      vec2 s = clamp(uv + vec2(cos(a), sin(a)) * t * px * uTexel, vec2(0.0), vec2(1.0));
      vec3 v = eyeAt(s) - P;
      float vv = dot(v, v), f = max(R * R - vv, 0.0);
      sum += f * f * f * max((dot(v, N) - 0.002 * w - 0.01) / (vv + 0.01), 0.0);
    }
    float o = max(0.0, 1.0 - sum * 5.0 / 12.0 / (R * R * R * R * R * R));
    return mix(o, 1.0, smoothstep(70.0, 120.0, w));
  }
#endif

  // ACES fitted (Stephen Hill), as three.js has it
  vec3 RRTAndODTFit(vec3 v) {
    vec3 a = v * (v + 0.0245786) - 0.000090537;
    vec3 b = v * (0.983729 * v + 0.4329510) + 0.238081;
    return a / b;
  }
  vec3 aces(vec3 color) {
    const mat3 ACESInputMat = mat3(vec3(0.59719, 0.07600, 0.02840), vec3(0.35458, 0.90834, 0.13383), vec3(0.04823, 0.01566, 0.83777));
    const mat3 ACESOutputMat = mat3(vec3(1.60475, -0.10208, -0.00327), vec3(-0.53108, 1.10813, -0.07276), vec3(-0.07367, -0.00605, 1.07602));
    color *= uExposure / 0.6;
    color = ACESInputMat * color;
    color = RRTAndODTFit(color);
    color = ACESOutputMat * color;
    return clamp(color, 0.0, 1.0);
  }
  vec3 toSRGB(vec3 c) {
    return mix(c * 12.92, pow(c, vec3(0.41666)) * 1.055 - 0.055, step(0.0031308, c));
  }

  void main() {
    vec2 d = vUv - 0.5;
    float r2 = dot(d, d);
#ifdef LOW
    vec3 c = texture(tScene, vUv).rgb;
#else
    // a faint colour fringe toward the corners
    vec2 off = d * r2 * 0.0012;
    vec3 c = vec3(texture(tScene, vUv + off).r, texture(tScene, vUv).g, texture(tScene, vUv - off).b);
#endif
    if (!(all(greaterThanEqual(c, vec3(0.0))) && all(lessThanEqual(c, vec3(65000.0))))) c = vec3(0.0);

    // Pangong's air, marched at half size: brought back up weighting the four nearest by how close their
    // depth is to this pixel's, so the mist doesn't bleed over the jeep or a ridge's edge (One Revolution, air.js)
    if (uAirOn > 0.5) {
      vec2 hs = vec2(textureSize(tAir, 0));
      vec2 p = vUv * hs - 0.5, f = fract(p), i0 = floor(p);
      float z0 = viewW(texture(tDepth, vUv).r);
      vec4 acc = vec4(0.0); float ws = 0.0;
      for (int y = 0; y < 2; y++) for (int x = 0; x < 2; x++) {
        vec2 uv = (i0 + vec2(x, y) + 0.5) / hs;
        float z = viewW(texture(tDepth, uv).r);
        float w = (x == 0 ? 1.0 - f.x : f.x) * (y == 0 ? 1.0 - f.y : f.y);
        float rel = abs(z - z0) / max(min(z, z0), 1e-3);
        w *= 1.0 / (1.0 + rel * rel * 60.0) + 1e-4;
        acc += texture(tAir, uv) * w; ws += w;
      }
      acc /= ws;
      c = c * acc.a + acc.rgb;
    }

#ifdef SSAO
    // it's the shade's light that is occluded: where the sun falls straight on, much less of it shows
    c *= mix(occlusion(vUv), 1.0, smoothstep(0.1, 0.9, dot(c, vec3(0.2126, 0.7152, 0.0722))));
#endif

    if (uLampOn > 0.001) c += beams(vUv) * uLampOn;

    // bloom
    c += (texture(tBloomA, vUv).rgb * 0.55 + texture(tBloomB, vUv).rgb * 0.45) * uBloom;
    if (uZone > 0.001) c += texture(tStreak, vUv).rgb * vec3(0.28, 0.5, 1.0) * 0.9 * uZone;

    // sun shafts (RAYS)
    if (uRays > 0.001) c += uRaysCol * texture(tRays, vUv).r * uRays * exp(-length((uSun - vUv) * vec2(uAspect, 1.0)) * 1.6);

    // glare when looking toward the sun
    if (uSunSeen > 0.001) {
      vec2 sd = (vUv - uSun) * vec2(uAspect, 1.0);
      float glare = exp(-length(sd) * 3.2) * 0.12 + exp(-length(sd) * 12.0) * 0.25;
      float streak = exp(-abs(sd.y) * 260.0) * exp(-abs(sd.x) * 3.0) * 0.35;
      c += (uGlareCol * glare + uGlareCol * vec3(0.7, 0.93, 1.47) * streak) * uSunSeen;
    }

    c = toSRGB(aces(max(c, 0.0)));

    // grade: clean and close to the photos — a little more colour (a touch more at Pangong for the lake's
    // blues), a faint cool lift in the shade, warm highlights, a gentle S
    float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
    // by night the eye sees less colour (rods take over), and what's dark goes blue
    c = mix(vec3(l), c, mix(mix(1.1, 1.14, uZone), 0.7, uNight * (1.0 - uIn))); // (uIn: in a hall, by the light of lamps)
    c += uNight * (1.0 - uIn) * vec3(-0.012, 0.0, 0.03) * (1.0 - smoothstep(0.0, 0.5, l));
    c = (c - 0.5) * 1.04 + 0.5;
    c = clamp(c, 0.0, 1.0);
    c = mix(c, c * c * (3.0 - 2.0 * c), 0.1);
    c = c * vec3(1.025, 1.0, 0.975) + vec3(0.0, 0.008, 0.02) * (1.0 - c);
    c = mix(c, vec3(0.02, 0.03, 0.05), smoothstep(0.18, 0.7, r2) * 0.3); // vignette
    // (how far off it is goes along: upscale.ts asks where it was a frame ago)
    outColor = vec4(c, viewW(texture(tDepth, vUv).r));
  }`;

/**
 * The finish pass, undone: the light that comes out of it (by day, away from the corners) as the screen colour s.
 * The water is worked out as the bridge game shows it, through a softer curve than ACES, and is put back through
 * this so that it reaches the screen in the same colours.
 */
export const UNFINISH_GLSL = /* glsl */ `
  vec3 unfinish(vec3 s) {
    s = (s - 0.5) / 1.04 + 0.5;
    s = mix(vec3(dot(s, vec3(0.2126, 0.7152, 0.0722))), s, 1.0 / 1.12);
    s = clamp(s, 0.0, 0.94);
    vec3 c = mix(s / 12.92, pow((s + 0.055) / 1.055, vec3(2.4)), step(0.04045, s));
    c = mat3(vec3(0.64304, 0.05927, 0.00596), vec3(0.31119, 0.93144, 0.06393), vec3(0.04578, 0.00929, 0.93012)) * c;
    vec3 a = 1.0 - 0.983729 * c, b = 0.0245786 - 0.4329510 * c, d = 0.000090537 + 0.238081 * c;
    c = (sqrt(b * b + 4.0 * a * d) - b) / (2.0 * a);
    c = mat3(vec3(1.76474, -0.14703, -0.03634), vec3(-0.67578, 1.16025, -0.16244), vec3(-0.08896, -0.01322, 1.19877)) * c;
    return max(c, 0.0) * 0.6;
  }`;

export class Post {
  readonly target: THREE.WebGLRenderTarget;
  private bA: THREE.WebGLRenderTarget;
  private bB: THREE.WebGLRenderTarget;
  private bC: THREE.WebGLRenderTarget;
  private bD: THREE.WebGLRenderTarget;
  private sA: THREE.WebGLRenderTarget;
  private sB: THREE.WebGLRenderTarget;
  private streak: THREE.ShaderMaterial;
  private rA: THREE.WebGLRenderTarget;
  private rB: THREE.WebGLRenderTarget;
  private rays: THREE.ShaderMaterial;
  /** the Pangong air pass, and how far into its zone the camera is (0..1) */
  air: PangongAir | null = null;
  zone = 0;
  private quad = new FullScreenQuad();
  private bright: THREE.ShaderMaterial;
  private blur: THREE.ShaderMaterial;
  private finish: THREE.ShaderMaterial;
  private size = new THREE.Vector2(-1, -1);
  private tmp = new THREE.Vector3();
  private sunW = new THREE.Vector3();
  exposure = 1.0;
  private low: boolean;
  /** the size the scene is drawn at, as a part of the screen's (quality.ts) */
  scale = 0.75;
  /** the height the scene is drawn at, in pixels */
  get height() { return this.target.height; }
  readonly upscale: Upscale;
  /** whether the sun's disc itself is in view past the ridges (0..1; set by main each frame) */
  sunOpen = 1;
  /** in a room, 0..1: the night's cold look stays outside */
  indoors = 0;
  /** the jeep's headlamps (world space; set by main each frame) and how strongly they're on (0..1) */
  readonly lampA = new THREE.Vector3();
  readonly lampB = new THREE.Vector3();
  readonly lampDir = new THREE.Vector3(0, 0, 1);
  /** the cosines at the edge of their light in the air and where it is full, and how many lamps there are (Kind.beam.air) */
  readonly lampAir = new THREE.Vector3();
  lampOn = 0;

  constructor(private renderer: THREE.WebGLRenderer, tier: Tier) {
    const high = tier === 'high';
    this.low = !high;
    this.upscale = new Upscale(!high);
    const opts = { type: THREE.HalfFloatType, depthBuffer: false } as const;
    this.target = new THREE.WebGLRenderTarget(1, 1, {
      type: THREE.HalfFloatType,
      samples: high ? 4 : 0,
      depthTexture: new THREE.DepthTexture(1, 1, THREE.FloatType),
    });
    if (!high) {
      // eleven bits a colour, floating, in four bytes: half the memory traffic. (Too coarse for smooth gradients by
      // itself; the sky adds a little noise, which the passes after this one average away.)
      this.target.texture.format = THREE.RGBFormat;
      this.target.texture.type = THREE.UnsignedInt101111Type;
      this.target.texture.internalFormat = 'R11F_G11F_B10F';
    }
    this.bA = new THREE.WebGLRenderTarget(1, 1, opts);
    this.bB = new THREE.WebGLRenderTarget(1, 1, opts);
    this.bC = new THREE.WebGLRenderTarget(1, 1, opts);
    this.bD = new THREE.WebGLRenderTarget(1, 1, opts);
    this.sA = new THREE.WebGLRenderTarget(1, 1, opts);
    this.sB = new THREE.WebGLRenderTarget(1, 1, opts);
    this.streak = pass(STREAK, { tSrc: { value: null }, uStep: { value: 0.01 } });
    this.bright = pass(BRIGHT, { tSrc: { value: null }, uTexel: { value: new THREE.Vector2() }, uThreshold: { value: 1.6 }, uKaris: { value: 0 } });
    this.blur = pass(BLUR, { tSrc: { value: null }, uDir: { value: new THREE.Vector2() } });
    this.rA = new THREE.WebGLRenderTarget(1, 1, opts);
    this.rB = new THREE.WebGLRenderTarget(1, 1, opts);
    // (the light fades by the same share over the whole way, however many steps it takes)
    const steps = high ? 36 : 24, fade = Math.pow(0.95, (high ? 24 : 14) / steps);
    this.rays = pass(RAYS, { tScene: { value: this.target.texture }, tDepth: { value: this.target.depthTexture }, uSun: { value: new THREE.Vector2() } }, { RAY_STEPS: steps, RAY_FADE: fade.toFixed(5) });
    const defs: Record<string, string | number> = { BEAM_STEPS: high ? 12 : 8 };
    if (!high) defs.LOW = 1;
    this.finish = pass(FINISH, {
      tScene: { value: this.target.texture },
      tDepth: { value: this.target.depthTexture },
      tBloomA: { value: this.bA.texture },
      tBloomB: { value: this.bD.texture },
      tAir: { value: null },
      tStreak: { value: this.sB.texture },
      tRays: { value: this.rA.texture },
      uZone: { value: 0 },
      uAirOn: { value: 0 },
      uNight: nightU.uNight,
      uIn: { value: 0 },
      uLampOn: { value: 0 },
      uLampA: { value: new THREE.Vector3() },
      uLampB: { value: new THREE.Vector3() },
      uLampD: { value: new THREE.Vector3(0, 0, -1) }, uLampAir: { value: this.lampAir },
      uLampCol: { value: new THREE.Color(1.0, 0.9, 0.74) },
      uTime: { value: 0 },
      uAspect: { value: 1 },
      uExposure: { value: 1 },
      uBloom: { value: 0.32 },
      uSun: { value: new THREE.Vector2(0.5, 0.5) },
      uSunSeen: { value: 0 },
      uRays: { value: 0.55 },
      uRaysCol: { value: new THREE.Color(1.0, 0.82, 0.62) },
      uGlareCol: { value: new THREE.Color(1.0, 0.86, 0.68) },
      uTexel: { value: new THREE.Vector2() },
      uProj: { value: new THREE.Vector2(1, 1) },
      uNearFar: { value: new THREE.Vector2(0.1, 1000) },
    }, defs);
    const u = this.finish.uniforms;
    atTimes(u.uRaysCol.value, [0xffc070, 1], [0xff7a38, 1.1], [0xb05040, 0.3], [0xa0b0e0, 0.6]);
    atTimes(u.uGlareCol.value, [0xffc684, 1.2], [0xff8a44, 1.3], [0xb05040, 0.2], [0xffeed8, 0.9]);
    numAtTimes([0.32, 0.4, 0.5, 0.42, 0.32], (v) => { u.uBloom.value = v; });
  }

  private resize(w: number, h: number) {
    this.size.set(w, h);
    this.target.setSize(w, h);
    const qw = Math.max(1, w >> 2), qh = Math.max(1, h >> 2);
    const ew = Math.max(1, w >> 3), eh = Math.max(1, h >> 3);
    this.bA.setSize(qw, qh); this.bB.setSize(qw, qh);
    this.bC.setSize(ew, eh); this.bD.setSize(ew, eh);
    this.sA.setSize(qw, eh); this.sB.setSize(qw, eh);
    this.rA.setSize(qw, qh); this.rB.setSize(qw, qh);
  }

  private run(mat: THREE.ShaderMaterial, to: THREE.WebGLRenderTarget | null) {
    this.quad.material = mat;
    this.renderer.setRenderTarget(to);
    this.quad.render(this.renderer);
  }

  /** how far off what stands at this spot of the screen is, along the view (0..1 across and up; m) */
  distance(u: number, v: number) {
    const t = this.upscale.input, at = (k: number, n: number) => Math.min(n - 1, Math.max(0, Math.floor(k * n))), b = new Uint16Array(4);
    this.renderer.readRenderTargetPixels(t, at(u, t.width), at(v, t.height), 1, 1, b);
    return THREE.DataUtils.fromHalfFloat(b[3]);
  }

  /** the size to draw the scene at, for the screen as it is now; call before anything of the frame is drawn */
  fit() {
    const v = this.renderer.getDrawingBufferSize(this.out);
    const w = Math.max(1, Math.round(v.x * this.scale)), h = Math.max(1, Math.round(v.y * this.scale));
    if (w !== this.size.x || h !== this.size.y) this.resize(w, h);
    this.upscale.setSize(w, h, v.x, v.y);
  }
  private out = new THREE.Vector2();

  /** everything it does after the scene is drawn, and where to (rehearse.ts) */
  get passes(): Pass[] {
    this.fit();
    return [[this.bright, this.bA], [this.blur, this.bB], [this.streak, this.sA], [this.rays, this.rA], [this.finish, this.upscale.input], ...this.upscale.passes];
  }

  render(scene: THREE.Scene, camera: THREE.PerspectiveCamera, jeep: THREE.Matrix4, t: number) {
    const r = this.renderer;
    r.info.autoReset = false;
    r.info.reset();
    this.fit();
    const v = this.size;

    r.setRenderTarget(this.target);
    camera.updateMatrixWorld();
    this.upscale.shiftCamera(camera);
    r.render(scene, camera);
    this.upscale.unshift(camera);

    // Pangong's air, from the depth just drawn
    // (on the low setting it comes in nearer the lake: it costs the same however faint it is)
    const z = this.zone, breath = this.low ? THREE.MathUtils.smoothstep(z, 0.3, 1) : z;
    const airOn = !!this.air && breath > 0.003;
    if (airOn) this.air!.render(r, this.target.depthTexture!, camera, v.x, v.y, t, breath);
    else this.air?.idle();

    // bloom: 1/4 size, blurred (ends in bA); then down to 1/8 and blurred again, wider (ends in bD)
    const b = this.bright.uniforms;
    b.tSrc.value = this.target.texture;
    b.uTexel.value.set(1 / v.x, 1 / v.y);
    b.uKaris.value = z;
    this.run(this.bright, this.bA);
    const u = this.blur.uniforms;
    u.tSrc.value = this.bA.texture; u.uDir.value.set(1 / this.bA.width, 0);
    this.run(this.blur, this.bB);
    u.tSrc.value = this.bB.texture; u.uDir.value.set(0, 1 / this.bB.height);
    this.run(this.blur, this.bA);
    u.tSrc.value = this.bA.texture; u.uDir.value.set(2 / this.bA.width, 0);
    this.run(this.blur, this.bC);
    u.tSrc.value = this.bC.texture; u.uDir.value.set(0, 1 / this.bC.height);
    this.run(this.blur, this.bD);
    if (z > 0.001) {
      const st = this.streak.uniforms;
      st.tSrc.value = this.bA.texture; st.uStep.value = 4 / this.sA.width;
      this.run(this.streak, this.sA);
      st.tSrc.value = this.sA.texture; st.uStep.value = 17 / this.sA.width;
      this.run(this.streak, this.sB);
    }

    // where the sun is on screen, and how much of it you're facing
    const f = this.finish.uniforms;
    this.sunW.copy(nightU.uNight.value > 0.6 ? MOON_DIR : SUN_POS).multiplyScalar(5000).add(camera.position);
    this.tmp.copy(this.sunW).project(camera);
    const facing = this.tmp.z < 1 ? 1 : 0;
    const sx = this.tmp.x * 0.5 + 0.5, sy = this.tmp.y * 0.5 + 0.5;
    f.uSun.value.set(sx, sy);
    const edge = Math.max(Math.abs(sx - 0.5), Math.abs(sy - 0.5));
    // the glare only while the sun itself is on screen; the shafts fade out a little past the edge
    // (fading out as the sun nears the edge; by night the moon's glare is a fraction of it)
    const dayK = (1 - 0.85 * nightU.uNight.value) * this.sunOpen;
    f.uSunSeen.value = facing * (1 - THREE.MathUtils.smoothstep(edge, 0.45, 0.62)) * dayK;
    f.uRays.value = facing * (1 - THREE.MathUtils.smoothstep(edge, 0.55, 1.3)) * 0.6 * dayK;
    if (f.uRays.value > 0.001) {
      this.rays.uniforms.uSun.value.copy(f.uSun.value);
      this.run(this.rays, this.rA);
      u.tSrc.value = this.rA.texture; u.uDir.value.set(1 / this.rA.width, 0);
      this.run(this.blur, this.rB);
      u.tSrc.value = this.rB.texture; u.uDir.value.set(0, 1 / this.rA.height);
      this.run(this.blur, this.rA);
    }
    // the headlamps, into view space
    f.uLampOn.value = this.lampOn;
    if (this.lampOn > 0.001) {
      f.uLampA.value.copy(this.lampA).applyMatrix4(camera.matrixWorldInverse);
      f.uLampB.value.copy(this.lampB).applyMatrix4(camera.matrixWorldInverse);
      f.uLampD.value.copy(this.lampDir).transformDirection(camera.matrixWorldInverse);
    }
    f.uTime.value = t % 100;
    f.uAspect.value = v.x / v.y;
    f.uExposure.value = this.exposure;
    f.uIn.value = this.indoors;
    f.uZone.value = z;
    f.uAirOn.value = airOn ? 1 : 0;
    f.tAir.value = airOn ? this.air!.target.texture : null;
    f.uTexel.value.set(1 / v.x, 1 / v.y);
    f.uProj.value.set(camera.projectionMatrix.elements[0], camera.projectionMatrix.elements[5]);
    f.uNearFar.value.set(camera.near, camera.far);
    this.run(this.finish, this.upscale.input);
    this.upscale.render(r, camera, jeep);
  }
}
