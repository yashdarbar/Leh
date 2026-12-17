import * as THREE from 'three';
import { NOISE3 } from './glslnoise';

// The night (N, or ?night=1), after spacify's Isles (src/isles/night.ts there): over three seconds the clear
// afternoon turns into a clear moonlit night. Nothing is rebuilt. Every colour and strength that lights the
// world is registered here with its night value, and setNight(k) slides them all at once. The sky's shader adds
// what only shows at night: the Milky Way (baked once into a cube), stars, the moon and its halo, now and then a
// falling star.
//
// The moon stands where the sun stood (SUN_DIR). That is a choice, not a shortcut: every shadow baked from the sun
// (the ridges' shade on the terrain, Pangong's shafts, the lit faces of the far ranges) is then right by moonlight
// too, so the night keeps the day's shape instead of going flat.

export const nightU = {
  uNight: { value: 0 },
  uGalaxy: { value: null as THREE.Texture | null },
};

type ColTw = { c: THREE.Color; day: THREE.Color; night: THREE.Color };
type NumTw = { set: (v: number) => void; day: number; night: number };
const cols: ColTw[] = [];
const nums: NumTw[] = [];

/** Give a colour its night value (hex or colour, times k). Its day value is whatever it holds now. */
export function atNight(c: THREE.Color, night: number | THREE.Color, k = 1) {
  cols.push({ c, day: c.clone(), night: new THREE.Color(night).multiplyScalar(k) });
}
/** A number (a light's strength, the exposure) with its day and night values; set is called with the blend. */
export function numAtNight(day: number, night: number, set: (v: number) => void) {
  nums.push({ set, day, night });
  set(day);
}

// Light fades by ratios, not steps: halfway between 3.4 and 0.3 should look halfway, which is their geometric
// mean (about 1), not 1.85. So both colours and strengths are blended in log space where they can be.
const glerp = (a: number, b: number, t: number) => (a > 1e-5 && b > 1e-5 ? a * Math.pow(b / a, t) : a + (b - a) * t);

/** k: 0 day, 1 night. */
export function setNight(k: number) {
  nightU.uNight.value = k;
  for (const t of cols) t.c.setRGB(glerp(t.day.r, t.night.r, k), glerp(t.day.g, t.night.g, k), glerp(t.day.b, t.night.b, k));
  for (const n of nums) n.set(glerp(n.day, n.night, k));
}

/** What only shows at night, added over the sky's colour looking along d. Needs uTime, tNoise and uSun (the moon). */
export const NIGHT_SKY = /* glsl */ `
  uniform float uNight;
  uniform samplerCube uGalaxy;
  float nh(vec3 p) { p = fract(p * vec3(0.1031, 0.103, 0.0973)); p += dot(p, p.yzx + 33.33); return fract((p.x + p.y) * p.z); }
  // one star a cell (cells of a grid through the sky's ball), most faint, a few bright, twinkling. Never drawn
  // smaller than a pixel (px), but dimmed to keep its light when it has to be drawn bigger, so they don't crawl.
  vec3 starLayer(vec3 d, float n, float dens, float px) {
    vec3 g = floor(d * n);
    float h = nh(g);
    if (h > dens) return vec3(0.0);
    vec3 s = normalize(g + 0.25 + 0.5 * vec3(nh(g + 1.7), nh(g + 3.1), nh(g + 5.3)));
    vec3 dd = d - s;
    float b = nh(g + 9.7);
    float w = max(px * 0.75, 9e-4);
    float k = exp(-dot(dd, dd) / (w * w)) * pow(9e-4 / w, 1.5);
    // twinkle: thin, dry air steadies them, so only a little, and more low down
    float tw = 1.0 + (0.08 + 0.3 * (1.0 - smoothstep(0.0, 0.35, d.y))) * sin(uTime * (3.0 + 5.0 * b) + h * 60.0);
    k *= (0.12 + 6.0 * pow(b, 10.0)) * tw;
    return mix(vec3(0.72, 0.82, 1.15), vec3(1.15, 0.94, 0.74), nh(g + 2.3)) * k;
  }
  vec3 nightSky(vec3 d, vec3 moonDir) {
    if (uNight <= 0.001) return vec3(0.0);
    float px = length(fwidth(d));
    float above = smoothstep(-0.01, 0.1, d.y);
    // seen through less air higher up: the low sky's stars are dimmer and redder
    float air = mix(0.35, 1.0, smoothstep(0.0, 0.4, d.y));
    vec3 add = vec3(0.0);
    vec4 g = textureCube(uGalaxy, d);
    add += g.rgb * g.rgb * 0.16;
    add += (starLayer(d, 80.0, 0.13, px) + starLayer(d, 210.0, 0.03 + 0.25 * g.a, px) * 0.5) * 0.5;
    add *= air * vec3(1.0, 0.97, 0.92 + 0.08 * air);
    // a falling star, now and then (one 7 s slot in four)
    float slot = floor(uTime / 7.0), ph = fract(uTime / 7.0) / 0.09;
    if (ph < 1.0 && nh(vec3(slot, 7.0, 8.0)) < 0.25) {
      vec3 a = normalize(vec3(nh(vec3(slot, 1.0, 2.0)) - 0.5, 0.5 + 0.4 * nh(vec3(slot, 3.0, 4.0)), nh(vec3(slot, 5.0, 6.0)) - 0.5));
      vec3 t = normalize(cross(a, vec3(0.3, 1.0, 0.2))) * 0.35;
      vec3 head = a + t * ph, tail = a + t * max(ph - 0.3, 0.0);
      vec3 ab = head - tail, ap = d - tail;
      float s = clamp(dot(ap, ab) / max(dot(ab, ab), 1e-6), 0.0, 1.0);
      float l = length(ap - ab * s);
      float w = max(px * 0.6, 8e-4);
      add += vec3(0.85, 0.92, 1.0) * exp(-l * l / (w * w)) * s * s * sin(ph * 3.14159) * 1.4;
    }
    add *= above;
    // the moon, full: grey seas on a bright disc, a little darker toward the rim; a halo round it in the haze
    float md = dot(d, moonDir), ang = sqrt(max(2.0 - 2.0 * md, 0.0));
    const float MR = 0.0125;
    if (ang < MR * 1.2) {
      vec3 mx = normalize(cross(moonDir, vec3(0.0, 1.0, 0.0))), my = cross(mx, moonDir);
      vec2 q = vec2(dot(d, mx), dot(d, my)) / MR;
      float r2 = dot(q, q);
      float sea = smoothstep(0.5, 0.66, texture2D(tNoise, q * 0.16 + vec2(0.31, 0.57)).a * 0.7 + texture2D(tNoise, q * 0.4 + 0.2).r * 0.3);
      float crater = 0.9 + 0.1 * texture2D(tNoise, q * 0.9 + 0.7).r;
      vec3 alb = mix(vec3(1.0, 0.98, 0.94), vec3(0.6, 0.62, 0.68), sea * 0.75) * crater;
      float limb = 0.7 + 0.3 * sqrt(max(1.0 - r2, 0.0));
      float disc = 1.0 - smoothstep(0.92, 1.0, r2);
      add = add * (1.0 - disc) + alb * limb * disc * 2.4;
    }
    add += vec3(0.62, 0.72, 0.95) * (exp(-ang * 40.0) * 0.08 + exp(-ang * 7.0) * 0.012);
    return add * uNight;
  }
`;

/** The Milky Way, baked once into a cube: a band along a great circle, warm and broad toward its core (low in the
 *  south, as Ladakh sees it on summer nights), a dark rift of dust along it, and the dust of faint stars thick in it.
 *  rgb: its light, as the square root (the darks' sake in 8 bits); a: how far into the band. */
export function bakeGalaxy(renderer: THREE.WebGLRenderer, size: number) {
  const target = new THREE.WebGLCubeRenderTarget(size, {
    type: THREE.UnsignedByteType,
    generateMipmaps: true,
    minFilter: THREE.LinearMipmapLinearFilter,
    magFilter: THREE.LinearFilter,
    depthBuffer: false,
  });
  const material = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthTest: false,
    depthWrite: false,
    vertexShader: /* glsl */ `
      varying vec3 vDir;
      void main() { vDir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: /* glsl */ `
      precision highp float;
      varying vec3 vDir;
      ${NOISE3}
      void main() {
        vec3 dir = normalize(vDir);
        // the core low in the south (+z), the band arching up over the sky toward the north-east
        vec3 C = normalize(vec3(0.15, 0.22, 1.0));
        vec3 A = normalize(vec3(0.55, 0.75, -0.35));
        vec3 GN = normalize(cross(C, A));
        vec3 D = cross(GN, C);
        float lat = dot(dir, GN), lon = atan(dot(dir, D), dot(dir, C));
        float core = exp(-lon * lon * 1.6);
        float w = 0.1 + 0.11 * core + 0.03 * fbm(dir * 2.0 + 5.0, 3);
        float band = exp(-lat * lat / (w * w));
        float n1 = fbm(dir * 3.2, 5) * 0.5 + 0.5, n2 = fbm(dir * 11.0 + 3.0, 4) * 0.5 + 0.5;
        float glow = band * (0.25 + 0.75 * n1) * (0.45 + 1.6 * core) * (0.7 + 0.6 * n2);
        float rift = exp(-pow((lat + 0.025 * sin(lon * 5.0) + 0.02 * fbm(dir * 7.0, 3)) / (0.03 + 0.04 * core), 2.0));
        rift *= smoothstep(0.3, 0.6, fbm(dir * 6.0 + 7.0, 4) * 0.5 + 0.7);
        glow *= 1.0 - 0.8 * rift;
        vec3 col = mix(vec3(0.55, 0.64, 1.0), vec3(1.0, 0.8, 0.6), core) * glow;
        col += vec3(0.9, 0.4, 0.55) * smoothstep(0.6, 0.86, fbm(dir * 4.0 + 11.0, 4) * 0.5 + 0.5) * band * core * 0.25;
        float st = hash13(floor(dir * 1100.0));
        col += vec3(1.0) * step(1.0 - (0.0015 + 0.06 * band * n2), st) * (0.12 + 0.45 * band);
        gl_FragColor = vec4(sqrt(clamp(col * 0.7, 0.0, 1.0)), band);
      }`,
  });
  const scene = new THREE.Scene();
  const box = new THREE.Mesh(new THREE.BoxGeometry(2, 2, 2), material);
  scene.add(box);
  const cam = new THREE.CubeCamera(0.1, 10, target);
  const prev = renderer.getRenderTarget();
  cam.update(renderer, scene);
  renderer.setRenderTarget(prev);
  box.geometry.dispose();
  material.dispose();
  return target.texture;
}
