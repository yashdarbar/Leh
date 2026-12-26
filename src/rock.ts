import * as THREE from 'three';
import { FIELD_GLSL } from './fields';
import { noiseTexture } from './noisetex';
import type { ReliefMap } from './relief';
import type { CountryMap } from './country';
import { PASS_GLSL, uPass, uPass2, uStall, STALL_GLSL, HORN_GLSL, HORN_ICE, uHorn } from './passair';

// The ground's surface, for the map and for the far ranges. The vertices carry the broad colour of the country;
// each pixel takes its fine shape from the relief map (relief.ts) and decides from that what lies there:
// pale loose scree in the gullies, dark banded rock on the ribs, gravel on the flats, and snow above the snow line,
// caught in the gullies and on the shaded side, off the steep ribs. (Round Chang La it comes down to the road.)
//
// Three kinds: the ground near by (its slope and colour from the vertices), the same ground further off (from textures
// of the grid, so that its triangles can be few and nobody sees it in the light), and the far ranges (with `close`,
// the piece of them the jeep is driving on: stones underfoot there too).
export function rockMaterial(o: { low: boolean; far: boolean; country: CountryMap; close?: boolean; grid?: { slope: { value: THREE.Texture | null }; ground: { value: THREE.Texture | null }; box: { value: THREE.Vector4 } }; relief: { value: ReliefMap | null }; rubble: { value: THREE.Texture | null }; fields: { cover: { value: THREE.Texture | null }; box: { value: THREE.Vector4 } } }) {
  const mat = new THREE.MeshLambertMaterial({ vertexColors: !o.grid });
  mat.defines = {};
  if (o.grid) mat.defines.GRID = 1;
  if (o.low) mat.defines.LOW = 1;
  if (o.far) mat.defines.FAR = 1;
  if (!o.far || o.close) mat.defines.STONES = 1;
  const noise = noiseTexture();
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.tNoise = { value: noise };
    sh.uniforms.uPass = uPass;
    sh.uniforms.uPass2 = uPass2;
    sh.uniforms.uStall = uStall;
    if (!o.far) sh.uniforms.uHorn = uHorn;
    sh.uniforms.tRelief = { value: o.relief.value!.tex };
    if (o.grid) { sh.uniforms.tSlope = o.grid.slope; sh.uniforms.tGround = o.grid.ground; sh.uniforms.uGrid = o.grid.box; }
    sh.uniforms.tRubble = o.rubble;
    sh.uniforms.tCover = o.fields.cover; sh.uniforms.uCovBox = o.fields.box;
    sh.uniforms.tStone = o.country.stone; sh.uniforms.tWays = o.country.ways; sh.uniforms.uCountry = o.country.box;
    sh.uniforms.uRelBox = { value: o.relief.value!.box };
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\n#ifndef FAR\nattribute vec4 cover;\nvarying vec4 vCover;\n#endif\nvarying vec3 vWPos;\n#ifndef GRID\nvarying vec3 vWNorm;\n#endif')
      .replace('#include <beginnormal_vertex>', '#ifdef GRID\nvec3 objectNormal = vec3(0.0, 1.0, 0.0);\n#else\n#include <beginnormal_vertex>\n#endif')
      .replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\n#ifndef FAR\nvCover = cover;\n#endif\nvWPos = (modelMatrix * vec4(transformed, 1.0)).xyz;\n#ifndef GRID\nvWNorm = normal;\n#endif');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
uniform sampler2D tNoise, tRelief, tRubble, tStone, tWays;
uniform vec4 uRelBox, uCountry;
#ifndef FAR
varying vec4 vCover; // how much of it is field; and three slow noises, known at the corners: broad, snow line, fold
#endif
varying vec3 vWPos;
#ifdef GRID
uniform sampler2D tSlope, tGround;
uniform vec4 uGrid;
#else
varying vec3 vWNorm;
#endif
${FIELD_GLSL}${PASS_GLSL}${STALL_GLSL}${o.far ? '' : HORN_GLSL}
// height and its slope from the baked noise: (h, dh/du, dh/dv)
vec3 nz3(vec2 uv) { vec4 t = texture2D(tNoise, uv); return vec3(t.r, (t.g * 2.0 - 1.0) * 32.0, (t.b * 2.0 - 1.0) * 32.0); }
vec3 tN;      // the surface normal with all its detail (world)
float tOpen;  // how much of the sky it sees
float tSnow;`)
      .replace('#include <color_fragment>', `#include <color_fragment>
{
  vec3 P = vWPos;
  float dist = length(P - cameraPosition);
#ifdef GRID
  vec2 cell = (P.xz - uGrid.xy) * uGrid.zw;
  vec2 lie0 = texture2D(tSlope, cell).rg;      // how the ground leans here (dh/dx, dh/dz)
  float up = inversesqrt(1.0 + dot(lie0, lie0));
  diffuseColor.rgb = texture2D(tGround, cell).rgb;
#else
  vec3 n0 = normalize(vWNorm);
  float up = n0.y;
  vec2 lie0 = -n0.xz / max(n0.y, 0.2);
#endif
  vec4 rel = texture2D(tRelief, (P.xz - uRelBox.xy) * uRelBox.zw);
  float g = rel.b;
  vec2 sl = lie0 + (rel.rg - 0.5) * 5.0;
  float s0 = 1.0 - up;                       // the slope at large
  float hill = smoothstep(0.03, 0.14, s0);     // off the flats
  // on the flats: the beds of dry streams, full of pale cobbles, and pavements of dark stones
  float bed = (1.0 - hill) * smoothstep(0.38, 0.16, g), pave = (1.0 - hill) * smoothstep(0.58, 0.9, g);
#ifdef STONES
#ifdef FAR
  const float farmed = 0.0;
#else
  float farmed = vCover.x;
#endif
  // stones and rubble, near enough to see: small ones underfoot, thicker in some places than in others, and blocks
  // among them on the slopes
  float grit = 0.5;
  if (dist < 260.0) { // (further off they are finer than a pixel)
    float lie = smoothstep(0.35, 0.65, texture2D(tNoise, P.xz / 97.0).a);
    vec4 a = texture2D(tRubble, mat2(0.8, -0.6, 0.6, 0.8) * P.xz / 23.0);
    vec4 b = texture2D(tRubble, P.xz / 4.7);
    float ka = mix(0.05 + 0.6 * bed + 0.3 * pave, mix(0.55, 1.0, lie), hill), kb = mix(0.35, 0.8, max(max(lie, hill), max(bed, pave))) * (1.0 - 0.75 * smoothstep(20.0, 90.0, dist));
    sl += ((a.rg - 0.5) * mat2(0.8, -0.6, 0.6, 0.8) * ka * 1.5 + (b.rg - 0.5) * kb) * (1.0 - farmed);
    grit = 0.5 + (a.b - 0.5) * ka + (b.b - 0.5) * kb;
  }
#endif
  tN = normalize(vec3(-sl.x, 1.0, -sl.y));
  float steep = 1.0 - tN.y;
  tOpen = rel.a;

  // rock on the ribs, loose scree between and below them
#ifdef FAR
  float broad = texture2D(tNoise, P.xz / 620.0 + 0.5).r;
#else
  float broad = vCover.y;
#endif
  float rock = smoothstep(0.17, 0.36, steep + (g - 0.5) * 0.22 + (broad - 0.5) * 0.34
    // and the crests, which nothing covers, are bare crag
    + 0.13 * smoothstep(0.86, 0.985, rel.a)) * hill;
  // what the mountains here are made of (country.ts): the second stone (a: how much of it lies in beds); how much runs
  // down in streaks, how dark the crags stand, how far down the snow comes
  vec2 here = (P.xz - uCountry.xy) * uCountry.zw;
  vec4 stone = texture2D(tStone, here);
  vec3 ways = texture2D(tWays, here).rgb;
  vec3 base = diffuseColor.rgb;
  vec3 sc = base * mix(0.9, 1.13, smoothstep(0.65, 0.3, g)) * mix(vec3(1.0), vec3(1.05, 1.0, 0.95), broad);
  if (hill > 0.0) {
    // the beds the rock was laid down in, tilted and folded: bands of colour along the crags
#ifdef FAR
    float fold = texture2D(tNoise, P.xz / 900.0).a * 95.0 + texture2D(tNoise, P.xz / 210.0 + 0.2).r * 16.0;
#else
    float fold = vCover.w * 95.0 + texture2D(tNoise, P.xz / 210.0 + 0.2).r * 16.0;
#endif
    float bed = P.y + dot(P.xz, vec2(0.16, -0.11)) + fold;
    float b1 = texture2D(tNoise, vec2(bed / 260.0, 0.37)).r, b2 = texture2D(tNoise, vec2(bed / 57.0, 0.71)).a;
    vec3 rk = base * mix(mix(vec3(0.8, 0.76, 0.74), vec3(1.02, 0.97, 0.92), smoothstep(0.35, 0.65, b1)), mix(vec3(0.4, 0.36, 0.37), vec3(0.78, 0.69, 0.61), smoothstep(0.35, 0.65, b1)), ways.y);
    float leaf = 0.8 + 0.42 * smoothstep(0.36, 0.64, b2);
    rk *= leaf;
    // whole beds of it are of the second stone
    float other = stone.a * smoothstep(0.47, 0.6, b1 * 0.7 + b2 * 0.3);
    rk = mix(rk, stone.rgb * leaf * 0.9, other);
    sc = mix(sc, stone.rgb, other * 0.55 * hill);
    // long streaks run down the scree from the crags: the crags' own stone, and in the gullies the second one
    sc = mix(sc, rk, 0.35 * smoothstep(0.52, 0.72, g) * hill);
    sc = mix(sc, stone.rgb * 1.06, ways.x * 0.75 * smoothstep(0.46, 0.27, g) * smoothstep(0.36, 0.6, b1 * 0.35 + broad * 0.65) * hill);
    sc = mix(sc, rk, rock);
  }
  sc = mix(sc, vec3(dot(sc, vec3(0.3, 0.59, 0.11))) * vec3(1.1, 0.99, 0.84), bed * 0.55);
  sc *= mix(vec3(1.0), vec3(0.74, 0.69, 0.67), pave);
  diffuseColor.rgb = sc;
#ifdef STONES
  diffuseColor.rgb *= 1.0 + (grit - 0.5) * mix(0.55, 0.85, max(hill, max(bed, pave)));
#endif
  // the snow: the line wanders, stands higher on the sunny south, and reaches down the gullies
  tSnow = 0.0;
  if (P.y > 90.0) {
#ifdef FAR
    float wander = texture2D(tNoise, P.xz / 1900.0 + 0.3).a;
#else
    float wander = vCover.z;
#endif
    float line = 212.0 + 60.0 * (wander - 0.5) + 34.0 * tN.z + 80.0 * (g - 0.42) - ways.z;
    // round Chang La it lies lower, in the drifts the wind has left, and is trodden away at the very top
    float cold = atPass(P.xz), lies = 1.0, crust = 0.5;
    if (cold > 0.0) {
      vec4 d1 = texture2D(tNoise, P.xz / 67.0), d2 = texture2D(tNoise, P.xz / 17.0 + 0.4);
      crust = d2.a;
      line += cold * (44.0 * (d1.r * 0.6 + d2.r * 0.4 - 0.5) + 16.0 * (1.0 - smoothstep(12.0, 30.0, min(distance(P.xz, uPass.xy), distance(P.xz, uPass2.xy)))) - uPass.w);
      // the wind has scoured the ribs and the open ground: bare stones, in patches with ragged edges
      float scour = d1.a * 0.55 + d2.r * 0.3 + texture2D(tNoise, P.xz / 3.7).r * 0.15 * (1.0 - smoothstep(60.0, 220.0, dist)) + 0.55 * (g - 0.45);
      lies = 1.0 - cold * smoothstep(0.5, 0.57, scour) * (1.0 - smoothstep(215.0, 260.0, P.y));
    }
    float held = steep - 0.0011 * max(P.y - 230.0, 0.0);
#ifndef FAR
    if (cold > 0.0) held -= ${HORN_ICE.toFixed(2)} * atHorn(P.xz); // (the peak over the pass is iced up)
#endif
    tSnow = lies * smoothstep(line - 5.0, line + 12.0, P.y) * (1.0 - smoothstep(0.24, 0.4, held));
    // (the bare ground between is dark and damp with what has melted)
    if (cold > 0.0) diffuseColor.rgb *= mix(vec3(1.0), vec3(0.6, 0.58, 0.58), cold * smoothstep(line - 26.0, line + 4.0, P.y) * (0.55 + 0.45 * smoothstep(0.35, 0.6, crust)));
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.86, 0.89, 0.94) * (1.0 - cold * 0.26 * crust), tSnow);
#ifdef STONES
    // (near enough to walk on: the stones are under it, and its own surface is combed by the wind)
    if (cold * tSnow > 0.0) {
      vec2 comb = dist < 90.0 ? (texture2D(tNoise, vec2(dot(P.xz, vec2(0.93, 0.36)) / 9.0, dot(P.xz, vec2(-0.36, 0.93)) / 2.6)).bg - 0.5) * 0.5 * (1.0 - smoothstep(40.0, 90.0, dist)) : vec2(0.0);
      tN = normalize(mix(tN, normalize(vec3(-lie0.x - comb.x * 0.36, 1.0, -lie0.y + comb.x * 0.93)), cold * tSnow * 0.8));
    }
#endif
  }
#ifndef FAR
  // village fields: each plot its own crop, in rows, and banks of earth and grass between the plots
  if (vCover.x > 0.01) {
    Field F = fieldAt(P.xz);
    if (F.on > 0.0) {
      float near = 1.0 - smoothstep(30.0, 140.0, dist), px = max(fwidth(F.edge), 0.02);
      vec4 n1 = texture2D(tNoise, P.xz / 31.0), n2 = texture2D(tNoise, P.xz / 5.3);
      // it stands thin here and thick there; under the crop, close by, there is earth and shade
      float thin = smoothstep(0.62, 0.8, n1.a * 0.7 + n2.r * 0.3);
      vec3 earth = vec3(0.262, 0.187, 0.112) * (0.85 + 0.3 * n2.a);
      vec3 crop = mix(F.col * (0.86 + 0.28 * n1.r), F.kind > 3.5 ? F.col : mix(earth, F.col, 0.45), thin * 0.55);
      crop *= 1.0 + (F.kind > 3.5 || F.kind == 1.0 ? 0.16 : 0.07) * sin(F.rows * (F.kind > 3.5 ? 9.0 : 4.2) + 1.5 * n1.r) * (1.0 - smoothstep(60.0, 160.0, dist));
      crop *= 1.0 - 0.35 * near * smoothstep(0.3, 0.8, F.high);
      vec3 bank = mix(earth, vec3(0.262, 0.254, 0.125), smoothstep(0.35, 0.6, n2.r * 0.6 + n1.a * 0.4));
      crop = mix(bank, crop, smoothstep(0.45, 0.85 + px, F.edge));
      // (the lie of the ground still shows in it)
      vec3 L3 = vec3(0.3, 0.59, 0.11);
      crop *= mix(1.0, dot(diffuseColor.rgb, L3) / max(dot(base, L3), 1e-3), 0.7);
      diffuseColor.rgb = mix(diffuseColor.rgb, crop, smoothstep(0.0, 0.2 + px, F.edge));
    }
  }
#endif
}`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
normal = normalize((viewMatrix * vec4(tN, 0.0)).xyz);`)
      .replace('#include <lights_fragment_begin>', THREE.ShaderChunk.lights_fragment_begin.replace(
        'ridgeSun( fogWorld() ) * cloudSun( fogWorld() )', 'ridgeSun( vWPos ) * cloudSun( vWPos )'))
      .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
// the sky's fill, less of it deep in the valleys; and what the lit slopes across the valley send back
reflectedLight.indirectDiffuse *= 0.3 + 0.75 * tOpen * tOpen;
reflectedLight.indirectDiffuse += diffuseColor.rgb * uAirSun * (1.0 - tOpen) * 0.1;
#ifndef FAR
reflectedLight.indirectDiffuse += diffuseColor.rgb * stallLight(vWPos, tN);
#endif`);
  };
  mat.customProgramCacheKey = () => `rock-${o.low ? 1 : 0}${o.far ? 1 : 0}${o.grid ? 1 : 0}${o.close ? 1 : 0}`;
  return mat;
}
