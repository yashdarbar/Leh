// A fire's flames and its sparks: the big one at the New Year party (party.ts), and the small one in camp (campfire.ts). Neither
// has a lamp of its own; what they light up is told to the ground and to all things round them.
import * as THREE from 'three';

type Of<K extends string> = Record<K, { value: number }>;

/** the flames: upright sheets that turn to you, with tongues that rise in them. uBig: how big they are all together; quick: how
 *  fast the tongues go (a small fire's are quicker) */
export function flameSheets(uniforms: Of<'uFire' | 'uTime' | 'uBig'>, quick = 1.9) {
  return new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, uniforms,
    vertexShader: /* glsl */ `
      attribute vec4 aSheet; // across (-1..1), up (0..1), its number, how big
      uniform float uBig;
      varying vec3 vUv;
      void main() {
        vec3 right = normalize(vec3(viewMatrix[0][0], 0.0, viewMatrix[2][0]));
        float big = aSheet.w * uBig;
        vec3 p = position + right * aSheet.x * big * 0.78 + vec3(0.0, aSheet.y * big * 1.75, 0.0);
        vUv = aSheet.xyz;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      uniform float uFire, uTime;
      varying vec3 vUv;
      float hash(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
      float noise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y); }
      void main() {
        float x = vUv.x, y = vUv.y, s = vUv.z * 17.3, t = uTime * ${quick.toFixed(2)};
        float slow = noise(vec2(x * 1.6 + s, y * 1.7 - t)), quick = noise(vec2(x * 4.2 - s, y * 3.4 - t * 1.9)), tip = noise(vec2(x * 9.0 + s * 2.0, y * 6.0 - t * 2.9));
        x += (slow - 0.5) * 0.85 * y + (quick - 0.5) * 0.3 * y;
        float body = 1.0 - abs(x) / (0.2 + 0.72 * pow(max(1.0 - y, 0.0), 0.8) * smoothstep(-0.12, 0.2, y));
        float k = body - y * (0.35 + 0.95 * quick) + 0.42 * (tip - 0.5) * (0.3 + y);
        float f = smoothstep(0.0, 0.5, k) * smoothstep(0.0, 0.07, y) * smoothstep(1.0, 0.75, y);
        vec3 c = mix(vec3(1.0, 0.13, 0.01), vec3(1.0, 0.4, 0.07), smoothstep(0.05, 0.55, k));
        c = mix(c, vec3(1.0, 0.68, 0.26), smoothstep(0.5, 1.0, k) * (1.0 - y));
        gl_FragColor = vec4(c * f * uFire * 0.8, 1.0);
      }`,
  });
}

/** and the sparks that go up from them. small: how far they fly, next to those of the big fire; size: how big one is (m); red: seen from close by, where
 *  a pale one looks like a crumb */
export function sparkPoints(uniforms: Of<'uFire' | 'uTime' | 'uScale'>, small = 1, size = 0.04, red = false) {
  return new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms,
    vertexShader: /* glsl */ `
      attribute float aId;
      uniform float uTime, uScale;
      varying float vK;
      void main() {
        float r = fract(aId * 0.618), life = fract(uTime * (0.16 + 0.16 * r) + r * 7.0), way = aId * 2.399 + 0.6 * sin(uTime * 0.7 + aId);
        vec3 p = position + ${small.toFixed(3)} * vec3(cos(way) * (0.25 + life * 1.1) + life * life * 1.4, 0.7 + life * (3.6 + 2.2 * r), sin(way) * (0.25 + life * 1.1) + life * life * 0.7);
        p.xz += ${(0.12 * small).toFixed(4)} * vec2(sin(uTime * 4.0 + aId * 3.0), cos(uTime * 3.3 + aId * 5.0));
        vec4 q = modelViewMatrix * vec4(p, 1.0);
        vK = (1.0 - life) * smoothstep(0.0, 0.08, life) * step(0.35, fract(aId * 0.377 + floor(uTime * (0.16 + 0.16 * r) + r * 7.0) * 0.31));
        gl_Position = projectionMatrix * q;
        float px = ${size.toFixed(4)} * uScale / -q.z;
        vK *= min(1.0, px * 0.6);
        gl_PointSize = max(px, 1.6);
      }`,
    fragmentShader: `uniform float uFire; varying float vK; void main() { vec2 q = gl_PointCoord * 2.0 - 1.0; float r = dot(q, q); if (r > 1.0) discard; gl_FragColor = vec4(vec3(1.0, ${red ? '0.27, 0.035' : '0.45, 0.12'}) * vK * uFire * 1.8 * (1.0 - r), 1.0); }`,
  });
}

/** a thin smoke over a small fire: one sheet that turns to you, `tall` metres high, that the wind bends to one side.
 *  uSmoke: how thick; uGrey: its colour, which is that of the light round it */
export function smokeSheet(uniforms: Of<'uSmoke' | 'uTime'> & { uGrey: { value: THREE.Color } }, tall = 2.6) {
  return new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms,
    vertexShader: /* glsl */ `
      attribute vec2 aAt; // across (-1..1), up (0..1)
      varying vec2 vAt;
      void main() {
        vec3 right = normalize(vec3(viewMatrix[0][0], 0.0, viewMatrix[2][0]));
        vec3 p = position + right * aAt.x * (0.16 + 0.42 * aAt.y) + vec3(0.7 * aAt.y * aAt.y, aAt.y * ${tall.toFixed(2)}, 0.35 * aAt.y * aAt.y);
        vAt = aAt;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      uniform float uSmoke, uTime;
      uniform vec3 uGrey;
      varying vec2 vAt;
      float hash(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
      float noise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y); }
      void main() {
        float x = vAt.x, y = vAt.y, t = uTime * 0.55;
        x += (noise(vec2(3.0, y * 2.2 - t)) - 0.5) * 1.1 * y;
        float puff = noise(vec2(x * 1.7 + 5.0, y * 4.0 - t * 1.6)) * 0.65 + noise(vec2(x * 4.0, y * 8.0 - t * 2.4)) * 0.35;
        float a = (1.0 - smoothstep(0.15, 0.95, abs(x))) * smoothstep(0.0, 0.16, y) * (1.0 - smoothstep(0.35, 1.0, y)) * smoothstep(0.25, 0.75, puff);
        gl_FragColor = vec4(uGrey, a * uSmoke);
      }`,
  });
}
