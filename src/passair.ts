import * as THREE from 'three';
import { GUST_GLSL } from './wind';

// The high passes' own weather (Chang La's, and Khardung La's), shared by everything that shows it: the ground and the stones (snow lies lower here than
// anywhere else on the road), the tar (wet, with slush at its edges), the snow blown over it, and the wheels (no dust).

/** the two passes, Chang La and Khardung La: x, z, how far the cold reaches (m), and how much lower the snow line is at the
 *  top (m, the same for both) */
export const uPass = { value: new THREE.Vector4(0, 0, 1, 0) }, uPass2 = { value: new THREE.Vector4(0, 0, 1, 0) };
// (Khardung La's stops short of Leh, right under it)
export const setPass = (a: number[], b: number[]) => { uPass.value.set(a[0], a[2], 660, 72); uPass2.value.set(b[0], b[2], 420, 72); };
/** the time, for what the wind moves (s) */
export const uPassTime = { value: 0 };
/** from the world to the jeep (or whatever you drive), and the box in it where no snow falls: its middle and half its size (Kind.dry) */
export const uJeep = { value: new THREE.Matrix4() }, uDryMid = { value: new THREE.Vector3() }, uDryHalf = { value: new THREE.Vector3() };

/** how much of a pass's cold there is at a place: 1 at the top, 0 from some way down */
export const passAt = (x: number, z: number) => {
  const near = (p: THREE.Vector4) => (p.w === 0 ? 0 : 1 - THREE.MathUtils.smoothstep(Math.hypot(x - p.x, z - p.y) / p.z, 0.15, 1));
  return Math.max(near(uPass.value), near(uPass2.value));
};
export const PASS_GLSL = /* glsl */ `
uniform vec4 uPass, uPass2;
float atPass(vec2 p) { return uPass.w == 0.0 ? 0.0 : 1.0 - smoothstep(0.15, 1.0, min(distance(p, uPass.xy) / uPass.z, distance(p, uPass2.xy) / uPass2.z)); }`;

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
