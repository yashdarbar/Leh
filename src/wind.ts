import * as THREE from 'three';

// One wind for everything it moves: the grass, the trees, the prayer flags, the dust, the snow blown over the pass, and
// what you hear of it. Gusts come down the wind as long uneven fronts, some 60 to 140 m from one to the next, so you can
// watch one cross a field, bend the poplars behind it and reach the flags. The shaders and the CPU work out the very same
// gust from a few sines, so whatever stands side by side moves together.

/** the way it blows (x, z), over the whole land */
export const WIND = new THREE.Vector2(0.8, 0.6);
/** how fast the fronts come (m/s) */
export const WIND_SPEED = 9;
/** where the long and the short waves of it have got to, and how strong it blows just now; the last is not used */
export const uGust = { value: new THREE.Vector4(0, 0, 1, 0) };
const TAU = Math.PI * 2;

/** once a frame: the time (s), and the day's wind (1 on a fair afternoon) */
export function blow(t: number, day = 1) {
  // it freshens for a minute and drops again
  const swell = 1 + 0.32 * Math.sin(t * 0.083 + 1.9 * Math.sin(t * 0.031));
  uGust.value.set(((WIND_SPEED * t) / 22) % TAU, ((WIND_SPEED * 0.86 * t) / 9.3) % TAU, swell * day, 0);
}

/** the gust at a place now: near 0 in a lull, about 1 as a front goes by, more on a windy day */
export function gustAt(x: number, z: number) {
  const a = x * 0.8 + z * 0.6, c = z * 0.8 - x * 0.6, u = uGust.value;
  const w = 0.65 * Math.sin(a / 22 - u.x + 1.2 * Math.sin(c / 41)) + 0.35 * Math.sin(a / 9.3 - u.y + 1.7 * Math.sin(c / 23 + a / 57));
  return u.z * THREE.MathUtils.smoothstep(w, -0.8, 1.05);
}
export const GUST_GLSL = /* glsl */ `
uniform vec4 uGust;
float gustAt(vec2 p) {
  float a = dot(p, vec2(0.8, 0.6)), c = dot(p, vec2(-0.6, 0.8));
  float w = 0.65 * sin(a / 22.0 - uGust.x + 1.2 * sin(c / 41.0)) + 0.35 * sin(a / 9.3 - uGust.y + 1.7 * sin(c / 23.0 + a / 57.0));
  return uGust.z * smoothstep(-0.8, 1.05, w);
}`;
