// The surface of every building: one Phong material for all the merged villages and monasteries, with the
// detail drawn per pixel from what each part is made of (aKind) and how high it stands above its own ground
// (aBase). No textures from photos: it is all the shared noise texture, worked differently per material.
//   0 plaster: lime-wash blotches, rain streaks, mud splashed up the foot of the wall, patches where the plaster
//     has come away and the mud bricks show, a lumpy hand-laid surface
//   1 wood: grain, a dull sheen           2 brushwood / hay: the cut ends of stacked twigs, deep and rough
//   3 gold: metallic, shining, the sky in it   4 stone: coursed stones with dark joints
//   5 glass: dark, the sky reflected, a sharp sun glint     6 black paint (the window surrounds)
//   7 tin, plastic                        8 cloth, pleated     9 the row of little block ends over a lintel
//   10 corrugated iron sheets, painted, rusting
import * as THREE from 'three';
import { noiseTexture } from './noisetex';
import { numAtNight } from './daytime';
import { uStall, STALL_GLSL } from './passair';

export const K = { plaster: 0, wood: 1, brush: 2, gold: 3, stone: 4, glass: 5, paint: 6, tin: 7, cloth: 8, dentil: 9, sheet: 10 } as const;

export function buildingMaterial(low: boolean) {
  const m = new THREE.MeshPhongMaterial({ vertexColors: true, specular: 0xffffff, shininess: 20 });
  const uSkyK = { value: 1 };
  numAtNight(1, 0.05, (v) => { uSkyK.value = v; });
  m.onBeforeCompile = (sh) => {
    sh.uniforms.tNoise = { value: noiseTexture() };
    sh.uniforms.uSkyK = uSkyK;
    sh.uniforms.uStall = uStall;
    if (low) sh.defines = { ...(sh.defines ?? {}), LOW: 1 };
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', `#include <common>
attribute float aKind;
attribute float aBase;
varying float vKind;
varying float vBase;
varying vec3 vW;
varying vec3 vWN;`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
vKind = aKind;
vBase = aBase;
vW = (modelMatrix * vec4(position, 1.0)).xyz;
vWN = normalize(mat3(modelMatrix) * normal);`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
uniform sampler2D tNoise;
uniform float uSkyK;
varying float vKind;
varying float vBase;
varying vec3 vW;
varying vec3 vWN;
${STALL_GLSL}
float bH = 0.0, kSpec = 0.03, kShine = 14.0, isGold = 0.0, isGlass = 0.0;
float hash12(vec2 p) { vec3 p3 = fract(vec3(p.xyx) * 0.1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
vec3 bumpN(vec3 pos, vec3 n, vec2 dH, float face) {
  vec3 sx = dFdx(pos), sy = dFdy(pos);
  vec3 r1 = cross(sy, n), r2 = cross(n, sx);
  float det = dot(sx, r1) * face;
  vec3 g = sign(det) * (dH.x * r1 + dH.y * r2);
  return normalize(abs(det) * n - g);
}`)
      .replace('#include <color_fragment>', `#include <color_fragment>
{
  vec3 N = normalize(vWN);
  float wall = 1.0 - smoothstep(0.5, 0.8, abs(N.y));
  vec2 tg = normalize(vec2(-N.z, N.x) + vec2(1e-4, 0.0));
  vec2 uv = abs(N.y) > 0.7 ? vW.xz : vec2(dot(vW.xz, tg), vW.y);
  float h = vW.y - vBase;
  int kind = int(vKind + 0.5);
  vec3 c = diffuseColor.rgb;
  if (kind == 0) {
    float n1 = texture2D(tNoise, uv * 0.085).r, n2 = texture2D(tNoise, uv * 0.5 + 0.31).r, n3 = texture2D(tNoise, uv * 2.2 + 0.77).a;
    c *= 0.78 + 0.28 * n1 + 0.12 * n2 + 0.06 * n3;
    // older coats of lime wash showing through, creamier
    c *= mix(vec3(1.0), vec3(1.0, 0.92, 0.8), smoothstep(0.45, 0.8, n1) * 0.75);
    // rain streaks down the walls
    float streak = texture2D(tNoise, vec2(uv.x * 0.8 + 0.13, vW.y * 0.03)).a;
    c *= 1.0 - 0.24 * smoothstep(0.5, 0.8, streak) * wall;
    // mud splashed up the foot of the wall
    float foot = (1.0 - smoothstep(0.0, 0.9 + 1.3 * n2, h)) * wall;
    c = mix(c, c * vec3(0.64, 0.53, 0.4), foot * 0.9);
#ifndef LOW
    // where the plaster has come away: the mud bricks underneath
    float chip = smoothstep(0.64, 0.67, texture2D(tNoise, uv * 0.15 + 5.3).a) * (1.0 - smoothstep(0.8, 3.2, h)) * wall;
    vec2 b = uv / vec2(0.44, 0.17);
    b.x += 0.5 * mod(floor(b.y), 2.0);
    vec2 f = fract(b);
    float joint = smoothstep(0.0, 0.08, f.y) * smoothstep(1.0, 0.92, f.y) * smoothstep(0.0, 0.04, f.x) * smoothstep(1.0, 0.96, f.x);
    vec3 brick = vec3(0.6, 0.48, 0.36) * (0.8 + 0.3 * hash12(floor(b)));
    c = mix(c, mix(brick * 0.55, brick, joint), chip);
    bH += (n2 * 0.6 + n3 * 0.4) * 0.045 - chip * (0.03 + 0.02 * (1.0 - joint));
#endif
  } else if (kind == 1) {
    vec2 q = abs(N.y) > 0.7 ? vW.xz : uv;
    float gr = texture2D(tNoise, vec2(q.x * 0.5, q.y * 9.0)).r * 0.6 + texture2D(tNoise, vec2(q.x * 9.0, q.y * 0.5) + 0.4).r * 0.4;
    c *= 0.72 + 0.45 * gr;
    bH += gr * 0.008;
    kSpec = 0.08; kShine = 24.0;
  } else if (kind == 2) {
    // twig ends stacked in the band
    float t1 = texture2D(tNoise, vec2(uv.x * 2.8, vW.y * 6.5)).r;
    float t2 = texture2D(tNoise, vec2(uv.x * 9.0 + 0.4, vW.y * 2.2 + abs(N.y) * vW.x)).a;
    float tw = t1 * 0.65 + t2 * 0.35;
    c *= 0.4 + 1.15 * tw * tw;
    bH += tw * 0.07;
    kSpec = 0.0;
  } else if (kind == 3) {
    c *= 0.78 + 0.3 * texture2D(tNoise, uv * 1.7).r;
    kSpec = 1.0; kShine = 70.0; isGold = 1.0;
  } else if (kind == 4) {
    // rubble stone laid in mud: irregular stones (jittered cells, wider than tall), dark joints, each stone its
    // own shade, a little proud of the joints
    if (distance(vW, cameraPosition) > 110.0) {
      // (from here the joints are finer than a pixel: the stones' colours are enough)
      c *= 0.66 + 0.42 * texture2D(tNoise, uv * vec2(0.42, 0.7)).r;
    } else {
    vec2 sp = uv / vec2(0.48, 0.28);
    vec2 ip = floor(sp), fp = fract(sp);
    float d1 = 8.0, d2 = 8.0;
    vec2 id = vec2(0.0);
    for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {
      vec2 o = vec2(float(i), float(j));
      vec2 cell = ip + o;
      vec2 rr = o + 0.5 + 0.8 * (vec2(hash12(cell), hash12(cell + 17.3)) - 0.5) - fp;
      float dd = dot(rr, rr);
      if (dd < d1) { d2 = d1; d1 = dd; id = cell; } else if (dd < d2) d2 = dd;
    }
    float edge = sqrt(d2) - sqrt(d1);
    float joint = smoothstep(0.05, 0.2, edge + 0.06 * (texture2D(tNoise, uv * 1.7).r - 0.5));
    vec3 st = c * (0.62 + 0.6 * hash12(id)) * (0.85 + 0.3 * texture2D(tNoise, uv * 1.3 + id * 0.13).r);
    st *= mix(vec3(1.0), vec3(1.1, 0.97, 0.84), hash12(id + 3.1));
    c = mix(c * vec3(0.5, 0.45, 0.38), st, joint);
    bH += joint * 0.03 + (0.6 - sqrt(d1)) * 0.025 * joint;
    }
    kSpec = 0.03;
  } else if (kind == 5) {
    c *= 0.4;
    kSpec = 0.9; kShine = 140.0; isGlass = 1.0;
  } else if (kind == 6) {
    c *= 0.85 + 0.25 * texture2D(tNoise, uv * 0.9).r;
    kSpec = 0.1; kShine = 30.0;
  } else if (kind == 7) {
    c *= 0.92 + 0.12 * texture2D(tNoise, uv * 0.7).r;
    kSpec = 0.35; kShine = 40.0;
  } else if (kind == 8) {
    float pl = 0.5 + 0.5 * sin(uv.x * 60.0);
    c *= 0.74 + 0.3 * pl;
    bH += pl * 0.012;
    kSpec = 0.02;
  } else if (kind == 9) {
    float dd = step(0.45, fract(uv.x * 5.0));
    c *= mix(0.5, 1.08, dd);
    bH += dd * 0.04;
    kSpec = 0.05;
  } else if (kind == 10) {
    // the ribs run up the wall and down the slope of a roof; each sheet a little different, rust from the edges in
    float u = dot(vW.xz, tg), rib = sin(u * 42.0), near = 1.0 - smoothstep(25.0, 60.0, distance(vW, cameraPosition));
    float n1 = texture2D(tNoise, vec2(u * 0.35, vW.y * 0.2 + dot(vW.xz, vec2(-tg.y, tg.x)) * 0.2)).a, n2 = texture2D(tNoise, vec2(u * 1.9, vW.y * 0.7)).r;
    c *= 0.86 + 0.16 * hash12(vec2(floor(u / 0.85), 3.0)) + 0.13 * rib * near;
    c = mix(c, vec3(0.21, 0.095, 0.045) * (0.7 + 0.7 * n2), 0.75 * smoothstep(0.5, 0.68, n1 * 0.7 + n2 * 0.3));
    bH += rib * 0.012 * near;
    kSpec = 0.14; kShine = 22.0;
  }
  diffuseColor.rgb = c;
}`)
      .replace('#include <specularmap_fragment>', '#include <specularmap_fragment>\nspecularStrength = kSpec;')
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
#ifndef LOW
normal = bumpN(-vViewPosition, normal, vec2(dFdx(bH), dFdy(bH)) * 1.5, faceDirection);
#endif`)
      .replace('#include <lights_phong_fragment>', `#include <lights_phong_fragment>
material.specularShininess = kShine;
if (isGold > 0.5) material.specularColor = diffuseColor.rgb * 2.2;`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
totalEmissiveRadiance += diffuseColor.rgb * stallLight(vW, normalize(vWN));
if (isGlass + isGold > 0.5) {
  // glass and gold hold the sky
  vec3 Nw = normalize(vWN);
  vec3 Vd = normalize(vW - cameraPosition);
  vec3 R = reflect(Vd, Nw);
  float fres = 0.04 + 0.96 * pow(1.0 - clamp(dot(-Vd, Nw), 0.0, 1.0), 5.0);
  vec3 sky = R.y > 0.0 ? mix(vec3(0.62, 0.72, 0.84), vec3(0.16, 0.32, 0.62), sqrt(R.y)) : vec3(0.34, 0.29, 0.24);
  totalEmissiveRadiance += (isGlass * sky * (0.1 + 0.75 * fres) + isGold * sky * diffuseColor.rgb * 0.6) * uSkyK;
}`);
  };
  m.customProgramCacheKey = () => `building3-${low ? 1 : 0}`;
  return m;
}
