import * as THREE from 'three';
import type { Layout } from './layout';
import type { Terrain } from './terrain';
import { GROUND_H_GLSL } from './terrain';
import { makeNearest } from './polyline';
import { noiseTexture, whiteNoise } from './noisetex';
import { UNFINISH_GLSL } from './post';
import { makeWaves, TILE } from './waves';
import { atTimes, inGrey, numAtTimes, LIGHT_DIR } from './daytime';

// The water of the bridge game (apps/web/src/rendering/water there), itself a port of water-world by Techartist (MIT,
// LICENSES/water-world.txt): its ripples, optics, sand, weed, net of light, froth and mirror, with the same numbers.
// One shader draws both Pangong and the Indus. There is one flat sheet and nothing under it is drawn for it. Each
// pixel of the surface
//  - takes its ripples from the wave field (waves.ts); on the river the whole field is carried along by the current;
//  - bends its line of sight down into the water there (Snell) and follows it to the bed. The bed is lit by the sun
//    through the water (red lost first with depth), with the moving net of focused sunlight on it, the jeep's
//    shadow, ripples in pale sand and dark meadows of weed, and the water between it and the eye adds its own
//    colour. So the turquoise shallows and the deep blue further out are not painted: they come out of the depth;
//  - lays what the water mirrors over that, more of it at grazing angles: the sky from its own colours, the
//    mountains from a mirrored camera (the lake only, when near), and the sun's (or the moon's) glitter;
//  - and foam on top: wavelets breaking on the beach, white water where the river runs quick and thin, and the
//    rings and froth the jeep's wheels throw up.
// What is ours: the ridges' shade, the evening's colours, broader waves far off (the lake is seen from high up the
// road, where the small tile would show), and the way to the screen. The bridge game shows its water through a
// softer curve than our finish pass, so the colours are worked out as they look there and put back through
// unfinish() (post.ts), which makes them come out the same here.

// ---------- rings where something hit the water: (x, z, time it happened, strength) ----------
const RINGS = 12;
const rings = Array.from({ length: RINGS }, () => new THREE.Vector4(0, 0, -100, 0));
const ringsOn = { value: 0 };
let nextRing = 0, clock = 0;
// how far the evening's glow has come up in the sky
const eve = { value: 0 };
numAtTimes([0, 0.45, 1, 0.8, 0], (v) => { eve.value = v; });
/** water that moves in its own way when something strikes it: the stream over the road (fordwater.ts). True: it was that water */
let stream: ((x: number, z: number, strength: number) => boolean) | null = null;
export const leaveTo = (fn: typeof stream) => { stream = fn; };
/** Rings spreading on the water, and a patch of froth, where something struck it. */
export function addRipple(x: number, z: number, strength = 1) {
  if (stream?.(x, z, strength)) return;
  rings[nextRing].set(x, z, clock, strength);
  nextRing = (nextRing + 1) % RINGS;
}

// (what the stream over the road, fordwater.ts, has in common with the lake and the river)
/** how the bridge game puts its water on the screen */
export const SCREEN_GLSL = /* glsl */ `
  // Khronos PBR Neutral and the sRGB curve: how the bridge game puts its water on the screen
  vec3 toScreen(vec3 c) {
    c = max(c, 0.0);
    float x = min(c.r, min(c.g, c.b));
    c -= x < 0.08 ? x - 6.25 * x * x : 0.04;
    float peak = max(c.r, max(c.g, c.b));
    if (peak >= 0.76) {
      float d = 0.24, np = 1.0 - d * d / (peak + d - 0.76);
      c *= np / peak;
      c = mix(c, vec3(np), 1.0 - 1.0 / (0.15 * (peak - np) + 1.0));
    }
    c = clamp(c, 0.0, 1.0);
    return mix(c * 12.92, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c));
  }
`;
/** the noise that froth is torn by */
export const FROTH_GLSL = /* glsl */ `
  float fHash(vec2 p) { p = fract(p * vec2(0.1031, 0.1030)); p += dot(p, p.yx + 33.33); return fract((p.x + p.y) * p.x); }
  float fNoise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(fHash(i), fHash(i + vec2(1.0, 0.0)), f.x), mix(fHash(i + vec2(0.0, 1.0)), fHash(i + vec2(1.0, 1.0)), f.x), f.y); }
`;
/** what the water mirrors of the sky */
export const SKY_GLSL = /* glsl */ `
  // the sky the water mirrors: no cloud shapes, which ripples would only smear into streaks
  vec3 skyIn(vec3 d) {
    float e = degrees(asin(clamp(d.y, 0.0, 1.0)));
    float mu = max(dot(d, uSun), 0.0), az = max(dot(normalize(d.xz + 1e-5), normalize(uSun.xz + 1e-5)), 0.0);
    vec3 c = mix(uSky, uHorizon, exp(-e / 15.0));
    c += vec3(0.055, 0.105, 0.035) * uHorizon * exp(-e / 7.0) * az * az; // paler horizon under the sun
    c += uGlint * (0.10 * pow(mu, 6.0) + 0.55 * pow(mu, 48.0)); // wide glare round the sun
    // the evening's glow along the horizon under the sun
    float side = 0.5 + 0.5 * dot(normalize(d.xz + 1e-4), normalize(uSunSky.xz));
    return mix(c, uAirSun * 0.95, uEve * side * side * side * exp(-max(d.y, 0.0) * 6.0) * 0.85);
  }
`;

const VERT = /* glsl */ `
  varying vec3 vW;
  #ifdef RIVER
  attribute vec4 flow; // distance along the river, across it, and the unit tangent (x, z)
  varying vec4 vFlow;
  #endif
  #include <fog_pars_vertex>
  void main() {
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vW = wp.xyz;
    #ifdef RIVER
    vFlow = flow;
    #endif
    vec4 mvPosition = viewMatrix * wp;
    gl_Position = projectionMatrix * mvPosition;
    #include <fog_vertex>
  }`;

const FRAG = /* glsl */ `
  uniform float uTime, uMirror, uHaze, uRingOn, uEve;
  uniform vec3 uSun, uSunCol, uSkyFill, uAbsorb, uScatter, uSand, uSky, uHorizon, uGlint;
  uniform sampler2D tNoise, tWhite, tWaves, tCaust, tDepth, tRefl;
  uniform vec4 uDepthBox;
  uniform mat4 uReflMat;
  uniform vec4 uRing[${RINGS}];
  varying vec3 vW;
  #include <common>
  #include <fog_pars_fragment>
  #include <shadowmap_pars_fragment>
  #if defined(USE_SHADOWMAP) && NUM_DIR_LIGHT_SHADOWS > 0
  uniform mat4 directionalShadowMatrix[NUM_DIR_LIGHT_SHADOWS];
  #endif
  ${UNFINISH_GLSL}
  vec4 waveAt(vec2 p) { return texture2D(tWaves, p / ${TILE.toFixed(1)}); }
  #ifdef RIVER
  varying vec4 vFlow;
  uniform highp sampler2D tHeight;
  uniform vec4 uGrid;
  ${GROUND_H_GLSL}
  float depthAt(vec2 p) { return vW.y - groundH(p); }
  #else
  float depthAt(vec2 p) { return texture2D(tDepth, (p - uDepthBox.xy) * uDepthBox.zw).r; }
  #endif
  float n1(vec2 p) { return texture2D(tWhite, p).r; }
  float nS(vec2 p) { vec2 x = p * 256.0 - 0.5, i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f); return textureLod(tWhite, (i + 0.5 + f) / 256.0, 0.0).r; }

${SCREEN_GLSL}
  vec2 ringSlope(vec2 p) {
    vec2 s = vec2(0.0);
    for (int i = 0; i < ${RINGS}; i++) {
      float age = uTime - uRing[i].z;
      if (age < 0.0 || age > 6.0 || uRing[i].w <= 0.0) continue;
      vec2 d = p - uRing[i].xy;
      float r = length(d) + 1e-4, front = 1.05 * age + 0.2, k = (r - front) / (0.3 + 0.22 * age);
      s += (d / r) * cos((r - front) * 9.0) * exp(-k * k - age * 0.75) * uRing[i].w * 0.6;
    }
    return s;
  }
  // White water where it was struck: full cover while it is thick, then gaps open and it breaks into islands.
${FROTH_GLSL}  float ringFoam(vec2 p) {
    float f = 0.0;
    for (int i = 0; i < ${RINGS}; i++) {
      float age = uTime - uRing[i].z;
      if (age < 0.0 || age > 5.0 || uRing[i].w <= 0.0) continue;
      float r = length(p - uRing[i].xy), a = r / (0.42 + 0.25 * age), b = (r - 0.2 - 0.62 * age) / (0.1 + 0.07 * age);
      f += uRing[i].w * (exp(-a * a - age * 0.8) * 1.15 + exp(-b * b - age * 1.5) * 0.9);
    }
    if (f < 0.02) return 0.0;
    f = min(f, 0.52); // (a wheel's wash is lace, never a solid sheet)
    vec2 q = p + 0.1 * vec2(fNoise(p * 2.7 + 7.3), fNoise(p * 2.7 + 21.1));
    float n = 0.5 * fNoise(q * 6.0) + 0.3 * fNoise(q * 14.0 + 3.7) + 0.2 * fNoise(q * 33.0 + 9.1);
    float th = 1.0 - 1.25 * f;
    return smoothstep(th, th + 0.2, n) * min(1.0, f * 4.0) * 0.94;
  }

${SKY_GLSL}
  // The bed: pale rippled sand and, on the lake's shelf, meadows of weed
  vec3 bedColor(vec2 q, float depth, float dist) {
    vec3 sand = uSand * 0.97;
    if (dist < 110.0 && depth < 14.0) { // the fine things are only worked out where they can be seen
      float mott = n1(q * 0.011) * 0.6 + n1(q * 0.045) * 0.4;
      sand = uSand * (0.90 + 0.14 * mott);
      if (dist < 40.0) {
  #ifdef RIVER
        // pebbles
        float peb = texture2D(tNoise, q * 0.35).r * 0.55 + texture2D(tNoise, q * 0.93 + 0.4).r * 0.45;
        sand *= 1.0 + (mix(0.62, 1.2, smoothstep(0.36, 0.64, peb)) - 1.0) * (1.0 - smoothstep(14.0, 40.0, dist));
  #else
        float warp = n1(q * 0.021) * 6.0 + n1(q * 0.07) * 1.6;
        float rip = sin(dot(q, vec2(0.55, 0.83)) * 14.0 + warp * 3.0) * 0.5 + sin(dot(q, vec2(0.62, 0.78)) * 23.0 + warp * 4.0) * 0.25;
        sand *= 1.0 + 0.055 * rip * (1.0 - smoothstep(14.0, 40.0, dist));
  #endif
        sand *= 0.97 + 0.06 * textureLod(tWhite, q * 0.9, 0.0).g * (1.0 - smoothstep(6.0, 18.0, dist));
      }
    }
  #ifndef RIVER
    if (depth > 1.5 && depth < 16.0) {
      float m = nS(q * 0.00044 + 0.31) * 0.55 + nS(q * 0.0015 + 0.70) * 0.30 + nS(q * 0.0048 + 0.2) * 0.15;
      float edge = (nS(q * 0.0164) - 0.5) * 0.05 + (n1(q * 0.084) - 0.5) * 0.02;
      float grass = smoothstep(0.575, 0.60, m + edge) * smoothstep(1.5, 2.3, depth) * (1.0 - smoothstep(9.0, 16.0, depth));
      if (grass > 0.0) {
        vec3 gcol = mix(vec3(0.060, 0.175, 0.120), vec3(0.120, 0.250, 0.135), nS(q * 0.0124 + 0.6)) * (0.88 + 0.24 * n1(q * 0.3));
        sand = mix(sand, gcol, grass * 0.82);
      }
    }
  #endif
    return sand;
  }

  void main() {
    vec3 P = vW;
    vec3 toCam = cameraPosition - P;
    float dist = length(toCam);
    vec3 V = toCam / dist;
    float dHere = depthAt(P.xz);
    float open = ridgeSun(P + vec3(0.0, 0.5, 0.0)); // out of the mountains' shadow

    // --- ripples
  #ifdef RIVER
    // the field rides the current, in the river's own frame (along, across)
    vec2 T = normalize(vFlow.zw), B = vec2(-T.y, T.x);
    vec2 fp = vec2(vFlow.x + uTime * 1.9, vFlow.y);
    vec4 w1 = waveAt(fp), w2 = waveAt(mat2(0.83, -0.56, 0.56, 0.83) * (fp + vec2(uTime * 0.5, 0.0)) * 0.41 + 3.7);
    // boils and seams: long lazy bends in the surface, drawn out along the flow
    vec4 boil = texture2D(tNoise, vec2(fp.x * 0.021, fp.y * 0.06));
    float quick = 0.8 + 0.6 * smoothstep(1.7, 0.25, dHere); // thin water runs quick and broken
    vec2 sBed = (w1.xy + w1.zw * 0.6) * quick, sTop = (w1.xy + w1.zw + w2.xy * 0.7 + (boil.gb * 2.0 - 1.0) * 0.45) * quick;
    sBed = T * sBed.x + B * sBed.y;
    vec2 slope = T * sTop.x + B * sTop.y;
  #else
    vec4 w1 = waveAt(P.xz), w2 = waveAt(mat2(0.83, -0.56, 0.56, 0.83) * P.xz * 0.29 + 3.7);
    vec2 sBed = w1.xy + w1.zw * 0.6;
    // far off the eye would see the tile repeat: broader waves, turned another way, take over there, with patches of
    // calm and of breeze wandering over them
    float away = smoothstep(70.0, 380.0, dist);
    vec4 w3 = waveAt(mat2(0.36, 0.93, -0.93, 0.36) * P.xz * 0.113 + 1.9);
    float gust = texture2D(tNoise, P.xz / 1400.0 + uTime * vec2(0.0016, 0.0007)).a * 0.7 + texture2D(tNoise, P.xz / 380.0 - uTime * vec2(0.0011, 0.0024)).r * 0.3;
    vec2 slope = (w1.xy * (1.0 - 0.7 * away) + w1.zw + w2.xy * 0.7 * (1.0 - 0.4 * away) + w3.xy * 0.8 * away) * mix(1.0, mix(0.6, 1.25, smoothstep(0.38, 0.68, gust)), away);
  #endif
    vec2 rs = vec2(0.0);
    float foam = 0.0;
    if (uRingOn > 0.5 && dist < 90.0) { rs = ringSlope(P.xz); foam = ringFoam(P.xz); }
    slope += rs;

    // --- the bed, seen through the surface: bend the line of sight, find where it lands
    vec2 bend = sBed * (1.0 - smoothstep(60.0, 220.0, dist)) + rs;
    vec3 Tw = refract(-V, normalize(vec3(-bend.x, 1.0, -bend.y)), 0.75);
    Tw.y = min(Tw.y, -0.3);
    vec2 run = Tw.xz / -Tw.y;
    float depth = max(dHere, 0.02);
  #ifndef RIVER
    depth = max(depthAt(P.xz + run * depth), 0.02);
  #endif
    vec2 q = P.xz + run * depth;
  #ifndef RIVER
    depth = max(depthAt(q), 0.02);
  #endif
    float pathView = depth * length(Tw) / -Tw.y;
    // the sun's way down through the water
    vec3 Lw = normalize(-refract(-uSun, vec3(0.0, 1.0, 0.0), 0.75));
    vec2 back = Lw.xz / Lw.y * depth;
    float pathSun = depth / Lw.y;

    // what stands between the sun and the bed: back up its ray to the surface, then the shadow map from there
    float lit = open;
  #if defined(USE_SHADOWMAP) && NUM_DIR_LIGHT_SHADOWS > 0
    if (dist < 110.0 && depth < 14.0) {
      vec4 sc = directionalShadowMatrix[0] * vec4(q.x + back.x, P.y + 0.05, q.y + back.y, 1.0);
      if (all(greaterThan(sc.xyz, vec3(0.0))) && all(lessThan(sc.xyz, vec3(1.0)))) {
        // softer the deeper it falls
        vec2 st = min(0.7 + 0.45 * depth, 2.0) / directionalLightShadows[0].shadowMapSize;
        float sh = 0.0;
        for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) sh += texture(directionalShadowMap[0], vec3(sc.xy + vec2(i, j) * st, sc.z + directionalLightShadows[0].shadowBias));
        lit *= smoothstep(0.08, 0.92, sh / 9.0);
      }
    }
  #endif

    // the net of focused sunlight
    float caust = 1.0;
    if (dist < 110.0 && depth < 14.0) {
      vec2 cuv = (q + back) / ${TILE.toFixed(1)};
      float focus = abs(log2(max(depth, 0.05) / 2.2));
      float c1 = texture2D(tCaust, cuv, 0.6 + focus * 0.35).r; // (a shade softer than the grid that casts it)
      float c2 = texture2D(tCaust, mat2(0.80, -0.60, 0.60, 0.80) * cuv * 0.43 + 0.31, 1.8 + focus * 0.5).r;
      caust = mix(1.0, c1 * mix(1.0, c2, 0.4), 1.25 * mix(0.55, 1.0, smoothstep(0.15, 1.0, depth)));
      caust = mix(caust, 1.0, smoothstep(40.0, 110.0, dist));
    }
    vec3 sunL = uSunCol * 0.86 * max(Lw.y, 0.0) * lit * caust * exp(-uAbsorb * pathSun);
    vec3 skyL = uSkyFill * exp(-uAbsorb * depth) * mix(0.45, 1.0, lit);
    vec3 body = bedColor(q, depth, dist) * (sunL + skyL) * exp(-uAbsorb * pathView);
    // the water between the bed and the eye
    body += uScatter * (1.0 - exp(-uHaze * (pathView + pathSun * 0.5) * vec3(0.7, 1.0, 1.25))) * mix(0.42, 1.0, lit);

    // --- the surface: ripples too small to see far off still roughen the mirror, so grazing rays meet tilted facets
    vec3 N = normalize(vec3(-slope.x, 1.0, -slope.y));
    float lost = smoothstep(18.0, 160.0, dist);
    float cosV = max(dot(N, V), 0.0);
    cosV = sqrt(cosV * cosV + 0.012 * lost + 0.0009);
    float F = 0.02 + 0.98 * pow(1.0 - min(cosV, 1.0), 5.0);
    vec3 R = reflect(-V, N);
    R.y = abs(R.y) + 0.04 + 0.05 * lost;
    R = normalize(R);
    vec3 refl = skyIn(R);
  #ifndef RIVER
    if (uMirror > 0.001) {
      vec4 rc = uReflMat * vec4(P, 1.0);
      vec2 ruv = rc.xy / rc.w + vec2(slope.x * 0.022, slope.y * 0.075) * (0.2 + 0.8 / (1.0 + dist * 0.035));
      // (the mirror holds only the land, premultiplied)
      vec4 m = texture2D(tRefl, clamp(ruv, 0.001, 0.999)) * uMirror;
      refl = refl * (1.0 - m.a * 0.55) + m.rgb * 0.55;
    }
  #endif
    float sd = max(dot(reflect(-V, N), uSun), 0.0);
    // a tight hot core on each facet close by; with a low sun, far off, the facets blur into a path of light
    vec3 glint = uGlint * open * (pow(sd, 700.0) * 26.0 + pow(sd, 70.0) * 0.5 * lost * uEve);

    // --- foam
  #ifdef RIVER
    {
      vec2 fq = vec2(fp.x * 0.05, fp.y * 0.21);
      float str = texture2D(tNoise, fq + slope * 0.03).r * 0.45 + texture2D(tNoise, fq * 3.1 + slope * 0.06 + 0.4).r * 0.3 + texture2D(tNoise, vec2(fp.x * 0.42, fp.y * 0.9) + slope * 0.08).r * 0.25;
      // where it froths stays put (stones below) while the froth itself streams through
      float rapid = smoothstep(0.5, 0.66, texture2D(tNoise, vec2(vFlow.x * 0.006, vFlow.y * 0.012) + 0.2).a);
      float bank = 1.0 - smoothstep(0.05, 0.5, dHere);
      float white = smoothstep(0.5, 0.68, str) * (0.03 + 0.72 * rapid + 0.5 * bank) * (1.0 - 0.4 * lost);
      if (white > 0.02) { // torn into streaks and islands of bubbles, as the froth behind a wheel is
        vec2 fr = fp + slope * 0.5;
        float n = 0.45 * fNoise(fr * vec2(0.9, 2.6)) + 0.33 * fNoise(fr * vec2(2.6, 6.0) + 3.7) + 0.22 * fNoise(fr * vec2(7.0, 13.0) + 9.1);
        float th = 1.0 - 0.95 * white;
        n = mix(n, 0.5, lost);
        foam = max(foam, mix(smoothstep(th - 0.12, th + 0.16, n), white * 0.6, lost) * 0.9);
      }
    }
  #else
    if (dHere < 0.4) {
      // breaking wavelets travel toward shallower water, following the actual beach
      float wash = 1.0 - smoothstep(0.02, 0.32, dHere);
      vec2 fr = P.xz + slope * 0.5;
      float froth = 0.4 * fNoise(fr * 2.1) + 0.36 * fNoise(fr * 5.3 + 3.7) + 0.24 * fNoise(fr * 13.0 + 9.1);
      float crest = sin(dHere * 36.0 + uTime * 2.3 + sin(P.x * 0.8 + P.z * 0.6) + slope.y * 8.0);
      float bubbles = smoothstep(0.46, 0.86, froth * 1.25 + 0.26 * crest);
      foam = max(foam, wash * (0.15 + 0.7 * bubbles));
    }
  #endif
    vec3 white = uSunCol * 0.95 * open + uSkyFill * 1.7;

    // the mirror layer at coverage F (or foam at full cover) over the bed, as the bridge game's screen shows them
    float a = mix(F, 1.0, foam);
    vec3 col = unfinish(mix(toScreen(body), toScreen(mix(refl, white, foam)), a)) + glint * (1.0 - foam);

    // the edge comes and goes with the wavelets, and leaves the ground behind it dark and wet
    float lap = 0.035 * sin(uTime * 1.3 + P.x * 0.35 + P.z * 0.27) + 0.02 * sin(uTime * 2.1 - P.x * 0.8 + P.z * 0.6);
    float in01 = smoothstep(-0.02, 0.09, dHere + lap);
    float wet = smoothstep(-0.28, -0.04, dHere) * 0.38;
    gl_FragColor = vec4(mix(vec3(0.02, 0.018, 0.015), col, max(in01, 0.0001)), max(in01, wet));
    #include <fog_fragment>
  }`;

const lc = (hex: number, k = 1) => new THREE.Color(hex).multiplyScalar(k);

export interface Look { absorb: [number, number, number]; scatter: [number, number, number]; nightScatter: [number, number, number]; haze: number; sand: number }
// the bridge game's clear water over pale sand. Pangong, brackish and with next to nothing living in it, really is as clear
const PANGONG: Look = { absorb: [0.52, 0.07, 0.028], scatter: [0.002, 0.13, 0.5], nightScatter: [0.002, 0.012, 0.04], haze: 0.085, sand: 0xefe7d5 };
// the Indus outside the melt season: as clear, greener, with a little silt in it
export const INDUS: Look = { absorb: [0.6, 0.11, 0.12], scatter: [0.011, 0.145, 0.19], nightScatter: [0.003, 0.011, 0.016], haze: 0.2, sand: 0xd6ccb8 };

export function waterMaterial(look: Look, defines: Record<string, number>, textures: Record<string, THREE.Texture | null>, box: THREE.Vector4, vertexShader = VERT, fragmentShader = FRAG) {
  const mat = new THREE.ShaderMaterial({
    transparent: true,
    fog: true,
    lights: true, // for the sun's shadow map: what stands in the water shades the bed
    depthWrite: false,
    defines,
    uniforms: THREE.UniformsUtils.merge([
      THREE.UniformsLib.fog,
      THREE.UniformsLib.lights,
      {
        uTime: { value: 0 },
        uMirror: { value: 0 },
        uSun: { value: null },
        // the light and the sky as the bridge game has them by day
        uSunCol: { value: new THREE.Color(1.0, 0.965, 0.9) },
        uSkyFill: { value: new THREE.Color(0.16, 0.24, 0.36) },
        uAbsorb: { value: new THREE.Vector3(...look.absorb) },
        uScatter: { value: new THREE.Color(...look.scatter) },
        uHaze: { value: look.haze },
        uSand: { value: lc(look.sand) },
        uSky: { value: new THREE.Color(0.065, 0.34, 0.76) },
        uHorizon: { value: new THREE.Color(0.55, 0.83, 0.99) },
        uGlint: { value: new THREE.Color(1.0, 0.965, 0.9) },
        uReflMat: { value: new THREE.Matrix4() },
      },
    ]),
    vertexShader,
    fragmentShader,
  });
  // (these go in after the merge: UniformsUtils.merge clones what it is given)
  const u = mat.uniforms;
  for (const [k, v] of Object.entries(textures)) u[k] = { value: v };
  u.uSun = { value: LIGHT_DIR };
  u.tNoise = { value: noiseTexture() };
  u.tWhite = { value: whiteNoise() };
  u.uDepthBox = { value: box };
  u.uGrid = { value: box };
  u.uRing = { value: rings };
  u.uRingOn = ringsOn;
  u.uEve = eve;
  // the evening: gold, then the whole surface takes the burning sky; by moonlight a cold dim light down through the
  // water, the deep blue nearly black
  const sc = u.uScatter.value as THREE.Color, sk = (k: number, r = 1) => new THREE.Color(sc.r * k * r, sc.g * k, sc.b * k);
  atTimes(u.uSunCol.value, [0xffc98c, 1.1], [0xff8a48, 0.8], [0xff7a50, 0.001], [0xaec2ff, 0.06]);
  atTimes(u.uSkyFill.value, [0x9db0e0, 0.34], [0x8c86c0, 0.2], [0x5468a8, 0.11], [0x46598f, 0.06]);
  atTimes(sc, sk(0.72, 1.6), sk(0.34, 3), sk(0.1, 2), new THREE.Color(...look.nightScatter));
  atTimes(u.uSky.value, [0x3a6cb0, 0.8], [0x3e5a9c, 0.55], [0x1e2f62, 0.42], [0x0c1430, 0.5]);
  atTimes(u.uHorizon.value, [0xb8b0b8, 0.8], [0xb898a4, 0.52], [0x6070a0, 0.38], [0x1b2645, 0.55]);
  atTimes(u.uGlint.value, [0xffc070, 1.7], [0xff7a34, 2.2], [0xc0563c, 0.002], [0xb4c6ff, 0.07]); // (at dusk neither sun nor moon is there to glitter)
  // under a grey sky
  inGrey(u.uSunCol.value, 0xe4e6ea, 0.22);
  inGrey(u.uSkyFill.value, 0xb4c0cc, 0.6);
  inGrey(u.uSky.value, 0xa0acba, 0.72);
  inGrey(u.uHorizon.value, 0xc2c8d0, 0.7);
  inGrey(u.uGlint.value, 0xf0f0f0, 0.03);
  return mat;
}

const UP = new THREE.Vector3(0, 1, 0);
/** What the lake mirrors: the scene drawn from a camera stood upside down under the water, at a fraction of the
 *  screen's size, only while the lake is near (water-world's mirror).
 *
 *  The lake's bed has to stay out of it. The camera's near side is laid along the water for that (Lengyel's way, as in
 *  three's own Reflector): what lies below is cut off before it is drawn. (A clipping plane does the same, but every
 *  material then needs a second shader just for the mirror: a hundred of them, one stutter each.) */
class Mirror {
  readonly rt = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter });
  readonly cam = new THREE.PerspectiveCamera();
  readonly mat = new THREE.Matrix4();
  private plane = new THREE.Plane();
  private cut = new THREE.Vector4(); private q = new THREE.Vector4();
  private a = new THREE.Vector3(); private b = new THREE.Vector3(); private c = new THREE.Vector3();
  private rot = new THREE.Matrix4();
  private bias = new THREE.Matrix4().set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1);
  private size = new THREE.Vector2();
  private keep = new THREE.Color();

  constructor(private level: number, private scale: number) {}

  /** the near side of its view along the water's face */
  private trim() {
    const { cam, cut, q } = this, e = cam.projectionMatrix.elements, { normal: n, constant } = this.plane.set(UP, 0.05 - this.level).applyMatrix4(cam.matrixWorldInverse);
    cut.set(n.x, n.y, n.z, constant);
    q.set((Math.sign(n.x) + e[8]) / e[0], (Math.sign(n.y) + e[9]) / e[5], -1, (1 + e[10]) / e[14]);
    cut.multiplyScalar(2 / cut.dot(q));
    e[2] = cut.x; e[6] = cut.y; e[10] = cut.z + 1; e[14] = cut.w;
    cam.projectionMatrixInverse.copy(cam.projectionMatrix).invert();
  }

  render(renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.PerspectiveCamera, hide: THREE.Object3D[]) {
    renderer.getDrawingBufferSize(this.size);
    const w = Math.max(2, Math.round(this.size.x * this.scale)), h = Math.max(2, Math.round(this.size.y * this.scale));
    if (this.rt.width !== w || this.rt.height !== h) this.rt.setSize(w, h);
    const L = this.level, cam = this.cam;
    this.a.copy(camera.position); this.a.y = 2 * L - this.a.y;
    this.rot.extractRotation(camera.matrixWorld);
    this.b.set(0, 0, -1).applyMatrix4(this.rot).add(camera.position); this.b.y = 2 * L - this.b.y;
    this.c.set(0, 1, 0).applyMatrix4(this.rot); this.c.y = -this.c.y;
    cam.position.copy(this.a); cam.up.copy(this.c); cam.lookAt(this.b);
    cam.fov = camera.fov; cam.aspect = camera.aspect; cam.near = camera.near; cam.far = camera.far;
    cam.updateProjectionMatrix(); cam.updateMatrixWorld();
    this.mat.copy(this.bias).multiply(cam.projectionMatrix).multiply(cam.matrixWorldInverse);
    this.trim();

    const vis = hide.map((o) => o.visible);
    for (const o of hide) o.visible = false;
    const prev = renderer.getRenderTarget(), prevA = renderer.getClearAlpha(), sm = renderer.shadowMap.autoUpdate;
    renderer.getClearColor(this.keep);
    renderer.shadowMap.autoUpdate = false;
    const bg = scene.background;
    scene.background = null; // alpha 0 where there is no land: the water fills in its own clean sky there
    renderer.setClearColor(0x000000, 0);
    renderer.setRenderTarget(this.rt);
    renderer.clear();
    renderer.render(scene, cam);
    scene.background = bg;
    renderer.shadowMap.autoUpdate = sm;
    renderer.setRenderTarget(prev);
    renderer.setClearColor(this.keep, prevA);
    hide.forEach((o, i) => { o.visible = vis[i]; });
  }
}

export function* buildWater(L: Layout, T: Terrain, renderer: THREE.WebGLRenderer, low: boolean) {
  const group = new THREE.Group();

  // Pangong: a grid over the basin, triangles above dry ground dropped
  const waves = makeWaves(renderer, LIGHT_DIR, low);
  const mirror = new Mirror(L.lakeLevel, low ? 1 / 4 : 1 / 2);
  let lake: THREE.ShaderMaterial, river: THREE.ShaderMaterial;
  /** is the lake's water drawn over this place? (it lies nowhere else, however low the land) */
  let lakeAt: (x: number, z: number) => boolean;
  {
    let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
    for (let i = 0; i < L.lake.n; i++) {
      x0 = Math.min(x0, L.lake.x[i]); x1 = Math.max(x1, L.lake.x[i]);
      z0 = Math.min(z0, L.lake.z[i]); z1 = Math.max(z1, L.lake.z[i]);
    }
    const pad = L.lakeHalfWidth + 60;
    x0 -= pad; z0 -= pad; x1 += pad; z1 += pad;
    const cell = 6;
    const w = Math.ceil((x1 - x0) / cell) + 1, d = Math.ceil((z1 - z0) / cell) + 1;
    const pos: number[] = [], idx: number[] = [];
    const nl = makeNearest();
    const vid = new Int32Array(w * d).fill(-1);
    const depthAt = new Float32Array(w * d);
    for (let j = 0; j < d; j++, yield) for (let i = 0; i < w; i++) {
      const x = x0 + i * cell, z = z0 + j * cell;
      const near = L.lake.nearest(x, z, pad + 20, nl) && nl.d < pad;
      depthAt[j * w + i] = near ? L.lakeLevel - T.heightAt(x, z) : -99;
    }
    // Only what the lake can reach is lake: the road comes in through a hollow behind the shore that lies a little
    // below the water's level but is dry. Fill outward from the middle of the lake and drop the rest.
    const wet = new Uint8Array(w * d), queue: number[] = [];
    for (let i = 0; i < L.lake.n; i++) queue.push(Math.round((L.lake.z[i] - z0) / cell) * w + Math.round((L.lake.x[i] - x0) / cell));
    while (queue.length) {
      const k = queue.pop()!;
      if (wet[k] || depthAt[k] <= 0) continue;
      wet[k] = 1;
      const i = k % w;
      if (i > 0) queue.push(k - 1);
      if (i < w - 1) queue.push(k + 1);
      if (k >= w) queue.push(k - w);
      if (k < w * (d - 1)) queue.push(k + w);
    }
    const shore = (i: number, j: number) => { // within a cell of the lake proper
      for (let b = Math.max(0, j - 1); b <= Math.min(d - 1, j + 1); b++) for (let a = Math.max(0, i - 1); a <= Math.min(w - 1, i + 1); a++) if (wet[b * w + a]) return true;
      return false;
    };
    const vert = (i: number, j: number) => {
      const k = j * w + i;
      if (vid[k] < 0) {
        vid[k] = pos.length / 3;
        pos.push(x0 + i * cell, L.lakeLevel, z0 + j * cell);
      }
      return vid[k];
    };
    // the bed's depth for the shader: the same basin, sampled finer
    const dc = Math.max(3, Math.max(x1 - x0, z1 - z0) / 2048);
    const dw = Math.ceil((x1 - x0) / dc) + 1, dd = Math.ceil((z1 - z0) / dc) + 1;
    const dData = new Uint16Array(dw * dd);
    for (let j = 0; j < dd; j++, yield) for (let i = 0; i < dw; i++) {
      const x = x0 + i * dc, z = z0 + j * dc;
      dData[j * dw + i] = THREE.DataUtils.toHalfFloat(Math.max(-4, Math.min(60, L.lakeLevel - T.heightAt(x, z))));
    }
    const depthTex = new THREE.DataTexture(dData, dw, dd, THREE.RedFormat, THREE.HalfFloatType);
    depthTex.magFilter = depthTex.minFilter = THREE.LinearFilter;
    depthTex.needsUpdate = true;
    // (texel centres: uv = (p - origin) / extent, with half a texel either side)
    const box = new THREE.Vector4(x0 - dc / 2, z0 - dc / 2, 1 / (dw * dc), 1 / (dd * dc));
    const mat = (lake = waterMaterial(PANGONG, {}, { tWaves: waves.tex, tCaust: waves.caust, tDepth: depthTex, tRefl: mirror.rt.texture }, box));
    const drawn = new Uint8Array(w * d);
    for (let j = 0; j < d - 1; j++, yield) for (let i = 0; i < w - 1; i++) {
      const ks = [j * w + i, (j + 1) * w + i, (j + 1) * w + i + 1, j * w + i + 1];
      if (Math.max(...ks.map((k) => depthAt[k])) < -0.4 || !(shore(i, j) || shore(i + 1, j + 1))) continue;
      const [a, b, c, e] = [vert(i, j), vert(i, j + 1), vert(i + 1, j + 1), vert(i + 1, j)];
      idx.push(a, b, e, b, c, e);
      drawn[j * w + i] = 1;
    }
    lakeAt = (x, z) => { const i = Math.floor((x - x0) / cell), j = Math.floor((z - z0) / cell); return i >= 0 && j >= 0 && i < w - 1 && j < d - 1 && drawn[j * w + i] === 1; };
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setIndex(idx);
    geo.computeBoundingSphere();
    const m = new THREE.Mesh(geo, mat);
    m.renderOrder = 2;
    m.receiveShadow = true;
    group.add(m);
  }

  // Indus: a ribbon along the river line; the shader finds the bed (and so the water's edge) from the terrain
  {
    const mat = (river = waterMaterial(INDUS, { RIVER: 1 }, {
      tWaves: waves.tex, tCaust: waves.caust, tHeight: T.heightTex, tPatch: T.patchTex, tPatchH: T.patchHTex,
    }, new THREE.Vector4(T.x0, T.z0, T.nx, T.nz)));
    const R = L.indus;
    const across = [-15, -8, 0, 8, 15];
    const pos: number[] = [], fl: number[] = [], idx: number[] = [];
    const step = 4;
    let rows = 0;
    const pt = [0, 0, 0, 0, 0];
    for (let s = 0; s <= R.length; s += step) {
      R.at(s, pt);
      for (const a of across) {
        pos.push(pt[0] - pt[4] * a, pt[1] - 0.7, pt[2] + pt[3] * a);
        fl.push(s, a, pt[3], pt[4]);
      }
      rows++;
    }
    const W = across.length;
    for (let r = 0; r < rows - 1; r++) for (let c = 0; c < W - 1; c++) {
      const a = r * W + c, b = (r + 1) * W + c;
      idx.push(a, a + 1, b, b, a + 1, b + 1); // facing up
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('flow', new THREE.Float32BufferAttribute(fl, 4));
    geo.setIndex(idx);
    geo.computeBoundingSphere();
    const m = new THREE.Mesh(geo, mat);
    m.renderOrder = 2;
    m.receiveShadow = true;
    group.add(m);
  }

  // On the low tier the mirror is redrawn every other frame, which halves what it costs (waves.ts does the same with
  // the net of sunlight). It is skipped while the lake is off screen.
  let frame = 0;
  const lakeMesh = group.children[0] as THREE.Mesh;
  const frustum = new THREE.Frustum(), pv = new THREE.Matrix4(), sphere = new THREE.Sphere();
  /** whether the lake can be seen at all, or stands behind a hill (hidden.ts keeps this up to date) */
  const lakeSeen = { visible: true };
  return {
    group, lakeSeen, lakeAt, ripples: { tWaves: waves.tex, tCaust: waves.caust }, lakeBox: new THREE.Box3().setFromBufferAttribute(lakeMesh.geometry.attributes.position as THREE.BufferAttribute),
    /** near: whether there is water close enough to see its ripples */
    update(t: number, near: boolean) {
      frame++;
      clock = t;
      ringsOn.value = rings.some((r) => r.w > 0 && t - r.z < 6) ? 1 : 0;
      lake.uniforms.uTime.value = river.uniforms.uTime.value = t;
      if (near) waves.update(t);
    },
    /** what the mirror's picture is drawn into (rehearse.ts) */
    mirrored: mirror.rt,
    /** draw what the lake mirrors (call before the frame is drawn); k: how much of the mirror to use (0 off) */
    mirror(scene: THREE.Scene, camera: THREE.PerspectiveCamera, hide: THREE.Object3D[], k: number) {
      lake.uniforms.uMirror.value = k;
      if (k <= 0) return;
      // (with the eye in the water there is nothing to mirror)
      if ((low && frame % 2 === 0) || !lakeSeen.visible || camera.position.y < L.lakeLevel + 0.02) return;
      pv.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
      frustum.setFromProjectionMatrix(pv);
      if (!frustum.intersectsSphere(sphere.copy(lakeMesh.geometry.boundingSphere!))) return;
      hide.push(group);
      mirror.render(renderer, scene, camera, hide);
      lake.uniforms.uReflMat.value.copy(mirror.mat);
    },
  };
}
