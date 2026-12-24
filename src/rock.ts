import * as THREE from 'three';
import { FIELD_GLSL } from './fields';
import { noiseTexture } from './noisetex';
import type { ReliefMap } from './relief';

// The ground's surface, for the map and for the far ranges. The vertices carry the broad colour of the country;
// each pixel takes its fine shape from the relief map (relief.ts) and decides from that what lies there:
// pale loose scree in the gullies, dark banded rock on the ribs, gravel on the flats, and snow above the snow line,
// caught in the gullies and on the shaded side, off the steep ribs.
export function rockMaterial(o: { low: boolean; far: boolean; relief: { value: ReliefMap | null }; rubble: { value: THREE.Texture | null }; time: { value: number }; fieldBase: THREE.Color }) {
  const mat = new THREE.MeshLambertMaterial({ vertexColors: true });
  mat.defines = {};
  if (o.low) mat.defines.LOW = 1;
  if (o.far) mat.defines.FAR = 1;
  const noise = noiseTexture();
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.tNoise = { value: noise };
    sh.uniforms.uTime = o.time;
    sh.uniforms.tRelief = { value: o.relief.value!.tex };
    sh.uniforms.tRubble = o.rubble;
    sh.uniforms.uRelBox = { value: o.relief.value!.box };
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec2 cover;\nvarying vec2 vCover;\nvarying vec3 vWPos;\nvarying vec3 vWNorm;')
      .replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\nvCover = cover;\nvWPos = (modelMatrix * vec4(transformed, 1.0)).xyz;\nvWNorm = normal;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
uniform sampler2D tNoise, tRelief, tRubble;
uniform vec4 uRelBox;
uniform float uTime;
varying vec2 vCover;
varying vec3 vWPos;
varying vec3 vWNorm;
${FIELD_GLSL}
// height and its slope from the baked noise: (h, dh/du, dh/dv)
vec3 nz3(vec2 uv) { vec4 t = texture2D(tNoise, uv); return vec3(t.r, (t.g * 2.0 - 1.0) * 32.0, (t.b * 2.0 - 1.0) * 32.0); }
vec3 tN;      // the surface normal with all its detail (world)
float tOpen;  // how much of the sky it sees
float tSnow;`)
      .replace('#include <color_fragment>', `#include <color_fragment>
{
  vec3 P = vWPos;
  float dist = length(P - cameraPosition);
  vec3 n0 = normalize(vWNorm);
  vec4 rel = texture2D(tRelief, (P.xz - uRelBox.xy) * uRelBox.zw);
  float g = rel.b;
  vec2 sl = -n0.xz / max(n0.y, 0.2) + (rel.rg - 0.5) * 5.0;
  float s0 = 1.0 - n0.y;                       // the slope at large
  float hill = smoothstep(0.03, 0.14, s0);     // off the flats
#ifndef FAR
  // stones and rubble, near enough to see: small ones underfoot, thicker in some places than in others, and blocks
  // among them on the slopes
  float grit = 0.5;
  {
    float lie = smoothstep(0.35, 0.65, texture2D(tNoise, P.xz / 97.0).a);
    vec4 a = texture2D(tRubble, mat2(0.8, -0.6, 0.6, 0.8) * P.xz / 23.0);
    vec4 b = texture2D(tRubble, P.xz / 4.7);
    float ka = mix(0.05, mix(0.55, 1.0, lie), hill), kb = mix(0.35, 0.8, max(lie, hill)) * (1.0 - 0.75 * smoothstep(20.0, 90.0, dist));
    sl += ((a.rg - 0.5) * mat2(0.8, -0.6, 0.6, 0.8) * ka * 1.5 + (b.rg - 0.5) * kb) * (1.0 - vCover.x);
    grit = 0.5 + (a.b - 0.5) * ka + (b.b - 0.5) * kb;
  }
#endif
  tN = normalize(vec3(-sl.x, 1.0, -sl.y));
  float steep = 1.0 - tN.y;
  tOpen = rel.a;

  // rock on the ribs, loose scree between and below them
  float broad = texture2D(tNoise, P.xz / 620.0 + 0.5).r;
  float rock = smoothstep(0.17, 0.36, steep + (g - 0.5) * 0.22 + (broad - 0.5) * 0.34
    // and the crests, which nothing covers, are bare crag
    + 0.13 * smoothstep(0.86, 0.985, rel.a)) * hill;
  // the beds the rock was laid down in, tilted and folded: bands of colour along the crags
  float fold = texture2D(tNoise, P.xz / 900.0).a * 95.0 + texture2D(tNoise, P.xz / 210.0 + 0.2).r * 16.0;
  float bed = P.y + dot(P.xz, vec2(0.16, -0.11)) + fold;
  float b1 = texture2D(tNoise, vec2(bed / 260.0, 0.37)).r, b2 = texture2D(tNoise, vec2(bed / 57.0, 0.71)).a;
  vec3 base = diffuseColor.rgb;
  vec3 rk = base * mix(vec3(0.5, 0.46, 0.46), vec3(0.84, 0.76, 0.68), smoothstep(0.35, 0.65, b1));
  rk *= 0.8 + 0.42 * smoothstep(0.36, 0.64, b2);
  vec3 sc = base * mix(0.9, 1.13, smoothstep(0.65, 0.3, g)) * mix(vec3(1.0), vec3(1.05, 1.0, 0.95), broad);
  // long streaks of different stone run down the scree from the crags they fell off
  sc = mix(sc, rk, 0.35 * smoothstep(0.52, 0.72, g) * hill);
  diffuseColor.rgb = mix(sc, rk, rock);
#ifndef FAR
  diffuseColor.rgb *= 1.0 + (grit - 0.5) * mix(0.55, 0.85, hill);
#endif
  // the snow: the line wanders, stands higher on the sunny south, and reaches down the gullies
  float line = 212.0 + 60.0 * (texture2D(tNoise, P.xz / 1900.0 + 0.3).a - 0.5) + 34.0 * tN.z + 80.0 * (g - 0.42);
  tSnow = smoothstep(line - 5.0, line + 12.0, P.y) * (1.0 - smoothstep(0.24, 0.4, steep - 0.0011 * max(P.y - 230.0, 0.0)));
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.86, 0.89, 0.94), tSnow);
#ifndef FAR
  // village fields: each plot its own crop, rows across it, earth bunds between plots
  if (vCover.x > 0.01) {
    float edge, rows;
    vec4 plot = fieldPlot(P.xz, edge, rows);
    vec3 crop = plot.rgb * (0.93 + 0.1 * sin(rows * 4.2)) * (1.0 - 0.12 * smoothstep(0.0, 0.5, plot.a) * (1.0 - smoothstep(30.0, 140.0, dist)) * grit);
    vec3 bund = vec3(0.34, 0.27, 0.19) * (0.9 + 0.2 * grit);
    crop = mix(bund, crop, smoothstep(0.35, 0.9, edge));
    vec3 fb = vec3(${o.fieldBase.r.toFixed(4)}, ${o.fieldBase.g.toFixed(4)}, ${o.fieldBase.b.toFixed(4)});
    // keep the ground's shading but take the crop's colour
    vec3 L3 = vec3(0.3, 0.59, 0.11);
    vec3 tgt = crop * (dot(diffuseColor.rgb, L3) / dot(fb, L3));
    diffuseColor.rgb = mix(diffuseColor.rgb, tgt, smoothstep(0.0, 0.6, vCover.x));
  }
#endif
}`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
normal = normalize((viewMatrix * vec4(tN, 0.0)).xyz);
float cloudShade;
{
  // cloud shadows drifting over the mountains
  vec2 cuv = (vWPos.xz + vec2(uTime * 7.0, uTime * 2.5)) / 2600.0;
  float cl = texture2D(tNoise, cuv).a * 0.8 + texture2D(tNoise, cuv * 2.3 + 0.31).r * 0.2;
  cloudShade = 1.0 - 0.5 * smoothstep(0.55, 0.64, cl) * smoothstep(0.1, 0.45, uLightDir.y);
}`)
      .replace('#include <lights_fragment_begin>', THREE.ShaderChunk.lights_fragment_begin.replace(
        'directLight.color *= ridgeSun( fogWorld() );', 'directLight.color *= ridgeSun( vWPos ) * cloudShade;'))
      .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
// the sky's fill, less of it deep in the valleys; and what the lit slopes across the valley send back
reflectedLight.indirectDiffuse *= 0.3 + 0.75 * tOpen * tOpen;
reflectedLight.indirectDiffuse += diffuseColor.rgb * uAirSun * (1.0 - tOpen) * 0.1;`);
  };
  mat.customProgramCacheKey = () => `rock-${o.low ? 1 : 0}${o.far ? 1 : 0}`;
  return mat;
}
