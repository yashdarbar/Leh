import * as THREE from 'three';
import { GUST_GLSL } from './wind';

// Chang La's own weather, shared by everything that shows it: the ground and the stones (snow lies lower here than
// anywhere else on the road), the tar (wet, with slush at its edges), the snow blown over it, and the wheels (no dust).

/** the pass: x, z, how far its cold reaches (m), and how much lower the snow line is at the top (m) */
export const uPass = { value: new THREE.Vector4(0, 0, 1, 0) };
export const setPass = (x: number, z: number) => { uPass.value.set(x, z, 660, 72); };
/** the time, for what the wind moves (s) */
export const uPassTime = { value: 0 };
/** from the world to the jeep: no snow falls inside it */
export const uJeep = { value: new THREE.Matrix4() };

/** how much of the pass's cold there is at a place: 1 at the top, 0 from some way down */
export const passAt = (x: number, z: number) => {
  const p = uPass.value;
  return p.w === 0 ? 0 : 1 - THREE.MathUtils.smoothstep(Math.hypot(x - p.x, z - p.y) / p.z, 0.15, 1);
};
export const PASS_GLSL = /* glsl */ `
uniform vec4 uPass;
float atPass(vec2 p) { return uPass.w == 0.0 ? 0.0 : 1.0 - smoothstep(0.15, 1.0, distance(p, uPass.xy) / uPass.z); }`;

/** Ser Kangri, the peak over the pass (horn.ts): x, z, and how far from its tip the ice on it reaches (m). There snow holds
 *  on to steeper rock than anywhere else, by this much (rock.ts) */
export const uHorn = { value: new THREE.Vector3(0, 0, 1) };
export const HORN_ICE = 0.13;
/** how much a place belongs to the peak: 1 round the tip, 0 from its foot on */
export const atHorn = (x: number, z: number) => 1 - THREE.MathUtils.smoothstep(Math.hypot(x - uHorn.value.x, z - uHorn.value.y) / uHorn.value.z, 0.37, 1);
export const HORN_GLSL = /* glsl */ `
uniform vec3 uHorn;
float atHorn(vec2 p) { return 1.0 - smoothstep(0.37, 1.0, distance(p, uHorn.xy) / uHorn.z); }`;

/** the bulb under the tea stall's eave: where it hangs, and how strongly it burns (0 by day). It is not a real light (one
 *  more of those would cost every surface in the game something), only a glow worked out for what stands round it. */
export const uStall = { value: new THREE.Vector4(0, 0, 0, 0) };
export const STALL_GLSL = /* glsl */ `
uniform vec4 uStall;
vec3 stallLight(vec3 p, vec3 n) {
  vec3 d = uStall.xyz - p;
  float r2 = dot(d, d);
  if (uStall.w < 0.001 || r2 > 260.0) return vec3(0.0);
  return vec3(1.0, 0.6, 0.28) * uStall.w * (0.2 + 0.8 * max(dot(n, d) / sqrt(r2), 0.0)) / (r2 + 0.6) * (1.0 - smoothstep(90.0, 260.0, r2));
}`;

/** how much of the pass's snowfall reaches a place: thick on the top, the last flakes some way down either side */
export const passSnow = (x: number, y: number, z: number) => THREE.MathUtils.smoothstep(passAt(x, z), 0.05, 0.6) * THREE.MathUtils.smoothstep(y, 118, 152);

/** how far up to the pass a height is: the wet road and the blowing snow are only near the top */
export const passHigh = (y: number) => THREE.MathUtils.smoothstep(y, 138, 162);

/** where the wind goes over the pass (x, z), m/s */
export const PASS_WIND = new THREE.Vector2(6.2, 2.4);
/** snow driven low over the ground: long thin streaks, running with the wind (0..1); needs tNoise, uPassTime and uGust */
export const DRIFT_GLSL = /* glsl */ `${GUST_GLSL}
uniform float uPassTime;
float snowDrift(vec2 p) {
  const vec2 w = vec2(0.9326, 0.3610); // the wind's way
  vec2 q = vec2(dot(p, w), dot(p, vec2(-w.y, w.x)));
  float gust = texture2D(tNoise, q / 90.0 - vec2(uPassTime * 0.05, 0.0)).a;
  float veil = texture2D(tNoise, vec2(q.x / 34.0 - uPassTime * 0.17, q.y / 5.5 + 0.02 * sin(q.x * 0.4))).r;
  return smoothstep(0.5, 0.85, veil) * smoothstep(0.42, 0.66, gust) * (0.45 + 0.9 * min(gustAt(p), 1.4));
}`;
