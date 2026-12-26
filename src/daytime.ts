import * as THREE from 'three';

// The time of day. Everything that lights the world (colours, strengths) is registered here with its values through
// the evening, and setTime(p) slides them all at once: nothing is rebuilt. The sun itself moves too, and the
// mountains' shadows are worked out again as it goes down (sunshade.ts).
//
// p runs through the stages: 0 a clear afternoon, 1 the golden hour, 2 sunset, 3 dusk (the sun is down and the
// west still glows), 4 a clear moonlit night. The moon then stands where the afternoon's sun stood. Then back the same
// way with the sun in the east: 5 dawn, 6 sunrise, 7 morning, 8 late morning, and over noon to the next afternoon (9).
// The colours are given for 0 to 4 and used again in the morning.
//
// On a grey day (weather.ts) some of them are drawn towards other values, by as much as it is grey.

/** the stages by name; the empty ones are only passed through */
export const STAGES = ['Day', 'Golden hour', 'Sunset', 'Dusk', 'Night', '', 'Sunrise', 'Morning', ''];
export const DAY_LENGTH = 9;
/** the same light in the evening's terms, 0 day .. 4 night */
export const eveningOf = (p: number) => (p <= 4 ? p : Math.max(0, 8 - p));

const dirOf = (azDeg: number, elDeg: number, out = new THREE.Vector3()) => {
  const a = THREE.MathUtils.degToRad(azDeg), e = THREE.MathUtils.degToRad(elDeg);
  return out.set(Math.cos(a) * Math.cos(e), Math.sin(e), Math.sin(a) * Math.cos(e));
};
// where the sun stands at each stage: azimuth (from east, through south; 180 is west) and height, in degrees.
// The afternoon's is high enough that the valley floors are in the light, low enough that the ridges still model
// each other with shadow. It sets in the north-west: up the length of Pangong, and down the Indus valley.
// It rises in the north-east, behind the Pangong range.
const SUN_AZ = [160.1, 193, 213, 218, 220, 322, 330, 350, 380, 520.1];
const SUN_EL = [38, 15.5, 5.6, -5, -14, -5, 5.6, 17, 38, 38];
/** where the moon stands */
export const MOON_DIR = dirOf(SUN_AZ[0], SUN_EL[0]);
/** towards the light that casts the shadows: the sun, then (after dusk) the moon */
export const LIGHT_DIR = dirOf(SUN_AZ[0], SUN_EL[0]);
/** towards the sun, also when it is below the horizon */
export const SUN_POS = dirOf(SUN_AZ[0], SUN_EL[0]);

type Key = THREE.Color | [hex: number, k: number];
type ColTw = { c: THREE.Color; at: THREE.Color[] };
type NumTw = { set: (v: number) => void; at: number[]; grey: number };
const cols: ColTw[] = [];
const nums: NumTw[] = [];
const greys: { c: THREE.Color; to: THREE.Color; lum: number }[] = [];

// Light fades by ratios, not steps: halfway between 3.4 and 0.3 should look halfway, which is their geometric
// mean (about 1), not 1.85. So both colours and strengths are blended in log space where they can be.
const glerp = (a: number, b: number, t: number) => (a > 1e-5 && b > 1e-5 ? a * Math.pow(b / a, t) : a + (b - a) * t);
// how far towards its night value something is at each stage, when only day and night are given
const FADE = [0, 0.04, 0.3, 0.74, 1];
const col = (k: Key) => (Array.isArray(k) ? new THREE.Color(k[0]).multiplyScalar(k[1]) : new THREE.Color().copy(k));

/** Give a colour its night value (hex or colour, times k). Its day value is whatever it holds now. */
export function atNight(c: THREE.Color, night: number | THREE.Color, k = 1) {
  const a = new THREE.Color().copy(c), b = new THREE.Color(night).multiplyScalar(k);
  cols.push({ c, at: FADE.map((t) => new THREE.Color().setRGB(glerp(a.r, b.r, t), glerp(a.g, b.g, t), glerp(a.b, b.b, t))) });
}
/** Give a colour its values at the golden hour, sunset, dusk and night. Its day value is whatever it holds now. */
export function atTimes(c: THREE.Color, golden: Key, sunset: Key, dusk: Key, night: Key) {
  cols.push({ c, at: [new THREE.Color().copy(c), col(golden), col(sunset), col(dusk), col(night)] });
}
const lumOf = (c: THREE.Color) => 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b;
/**
 * Give a colour its value on a grey afternoon. It has to have its other times already. (It darkens as they do.)
 */
export function inGrey(c: THREE.Color, hex: number, k = 1) {
  const day = cols.find((q) => q.c === c)!.at[0];
  greys.push({ c, to: new THREE.Color(hex).multiplyScalar(k), lum: lumOf(day) });
}
/** A number (a light's strength, the exposure) with its day and night values; set is called with the blend. grey: what a grey day multiplies it by */
export function numAtNight(day: number, night: number, set: (v: number) => void, grey = 1) {
  nums.push({ set, at: FADE.map((t) => glerp(day, night, t)), grey });
  set(day);
}
export function numAtTimes(at: [number, number, number, number, number], set: (v: number) => void, grey = 1) {
  nums.push({ set, at, grey });
  set(at[0]);
}

/** the light changes hands from the sun to the moon here, while neither gives any */
const HANDOVER = 3;
let now = -1;
export const timeNow = () => now;

/** p: the time of day, in stages. grey: how grey a day it is, 0..1 */
export function setTime(p: number, grey = 0) {
  now = p;
  const q = eveningOf(p), i = Math.min(3, Math.floor(q)), t = q - i;
  for (const k of cols) {
    const a = k.at[i], b = k.at[i + 1];
    k.c.setRGB(glerp(a.r, b.r, t), glerp(a.g, b.g, t), glerp(a.b, b.b, t));
  }
  if (grey > 0) for (const g of greys) {
    const l = lumOf(g.c) / g.lum;
    g.c.setRGB(g.c.r + (g.to.r * l - g.c.r) * grey, g.c.g + (g.to.g * l - g.c.g) * grey, g.c.b + (g.to.b * l - g.c.b) * grey);
  }
  for (const n of nums) n.set(glerp(n.at[i], n.at[i + 1], t) * (1 + (n.grey - 1) * grey));
  const j = Math.min(DAY_LENGTH - 1, Math.floor(p)), f = p - j;
  dirOf(THREE.MathUtils.lerp(SUN_AZ[j], SUN_AZ[j + 1], f), THREE.MathUtils.lerp(SUN_EL[j], SUN_EL[j + 1], f) + (j === 8 ? 20 * Math.sin(Math.PI * f) : 0), SUN_POS);
  if (q < HANDOVER) {
    LIGHT_DIR.copy(SUN_POS);
    // the last light comes from just above the horizon
    if (LIGHT_DIR.y < 0.03) { LIGHT_DIR.y = 0.03; LIGHT_DIR.normalize(); }
  } else LIGHT_DIR.copy(MOON_DIR);
}
