// What the inside of the temples is painted with: a material that takes its light from the box that hallbake.ts worked out
// (daylight by the door and the openings, the butter lamps, what the walls throw back) and not from the sun and sky outside.
// The hall is built in its own frame, so a place in it is simply `position`.
import * as THREE from 'three';
import { noiseTexture } from './noisetex';
import { atTimes, inGrey } from './daytime';

/** what things in there are made of */
export const I = { paint: 0, wood: 1, floor: 2, gold: 3, cloth: 4, pleats: 5, picture: 6, sticks: 7, hanging: 8, day: 9, brass: 10 } as const;

/** the light that comes in from outside, through the day; and the sun itself, where it falls in by the door */
export const daylight = { sky: new THREE.Color(0xe6edf6), sun: new THREE.Color(0xfff0da).multiplyScalar(2.4) };
atTimes(daylight.sky, [0xffe6c4, 0.85], [0xffc296, 0.5], [0x7286b8, 0.13], [0x6a86c4, 0.02]);
inGrey(daylight.sky, 0xc9d2dc, 0.8);
atTimes(daylight.sun, [0xffd09a, 2.0], [0xffa060, 0.9], [0xffa060, 0], [0xffa060, 0]);

/** b: the boxes of light (hallbake.ts), where they begin and how far they go */
export function hallMaterial(b: { day: THREE.Data3DTexture; lamp: THREE.Data3DTexture; back: THREE.Data3DTexture; lo: THREE.Vector3; size: THREE.Vector3 }, paintings: THREE.Texture, door: { x: number; w: number; h: number; z: number }) {
  return new THREE.ShaderMaterial({
    vertexColors: true,
    side: THREE.DoubleSide,
    uniforms: {
      tDay: { value: b.day }, tLamp: { value: b.lamp }, tBack: { value: b.back }, uLo: { value: b.lo }, uSize: { value: b.size },
      tPaint: { value: paintings }, tNoise: { value: noiseTexture() }, uDay: { value: daylight.sky }, uLamp: { value: new THREE.Color() },
      uSun: { value: new THREE.Color() }, uSunDir: { value: new THREE.Vector3(0, 1, 0) }, uDoor: { value: new THREE.Vector4(door.x, door.w / 2, door.h, door.z) }, uEye: { value: new THREE.Vector3() },
    },
    vertexShader: /* glsl */ `
      attribute float aKind;
      attribute float aFree;
      varying vec3 vP, vN, vC;
      varying vec2 vT;
      varying float vK, vF;
      void main() {
        vP = position; vN = normal; vC = color; vT = uv; vK = aKind; vF = aFree;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      precision highp sampler3D;
      // in there the eyes open up: how much more they make of the daylight
      #define EYES 7.0
      uniform sampler3D tDay, tLamp, tBack;
      uniform sampler2D tPaint, tNoise;
      uniform vec3 uLo, uSize, uDay, uLamp, uSun, uSunDir, uEye;
      uniform vec4 uDoor;
      varying vec3 vP, vN, vC;
      varying vec2 vT;
      varying float vK, vF;
      float hash12(vec2 p) { vec3 p3 = fract(vec3(p.xyx) * 0.1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
      // the light on a surface turned to n, from the four numbers of a spot
      float lit(vec4 v, vec3 n) {
        float r = length(v.xyz), k = min(r / max(v.w, 1e-6), 0.98), q = 0.5 + 0.5 * dot(v.xyz, n) / max(r, 1e-6);
        float a = (1.0 - k) / (1.0 + k);
        return v.w * (a + (1.0 - a) * (2.0 + 2.0 * k) * pow(q, 1.0 + 2.0 * k));
      }
      // what is seen of it in something shiny, looking along r
      float seen(vec4 v, vec3 r) { float l = length(v.xyz); return v.w * 0.55 + 7.0 * l * pow(max(0.5 + 0.5 * dot(v.xyz, r) / max(l, 1e-6), 0.0), 9.0); }
      // the bright doorway, seen from p along d: 0 or 1, soft at the edges
      float doorway(vec3 p, vec3 d, float soft) {
        if (d.z < 0.02) return 0.0;
        float t = (uDoor.w - p.z) / d.z;
        vec2 h = p.xy + d.xy * t;
        float s = soft * t + 0.01;
        return smoothstep(-s, s, uDoor.y - abs(h.x - uDoor.x)) * smoothstep(-s, s, uDoor.z - h.y) * smoothstep(-s, s, h.y);
      }
      void main() {
        int kind = int(vK + 0.5);
        vec3 N = normalize(vN), V = normalize(vP - uEye);
        if (dot(N, V) > 0.0) N = -N;
        vec2 uv = abs(N.y) > 0.7 ? vP.xz : vec2(abs(N.x) > abs(N.z) ? vP.z : vP.x, vP.y);
        vec3 c = vC;
        float free = vF, shine = 0.0;
        if (kind == 0) c *= 0.8 + 0.3 * texture2D(tNoise, uv * 0.3).r + 0.1 * texture2D(tNoise, uv * 1.7).a;
        else if (kind == 1) { c *= 0.72 + 0.32 * texture2D(tNoise, vec2(uv.x * 2.6, uv.y * 0.35)).r + 0.22 * texture2D(tNoise, uv * 0.8).a; shine = 0.05; }
        else if (kind == 2) {
          // wide boards, worn smooth by socks and butter
          float b = vP.x / 0.21, id = floor(b), f = fract(b), len = vP.z / 2.6 + hash12(vec2(id, 3.0)), jd = abs(fract(len) - 0.5) * 2.6;
          float gap = smoothstep(0.0, 0.03, f) * smoothstep(1.0, 0.97, f) * smoothstep(0.0, 0.006, jd);
          float gr = texture2D(tNoise, vec2(vP.x * 2.3 + id * 0.37, vP.z * 0.16)).r;
          c *= (0.62 + 0.5 * gr) * (0.82 + 0.3 * hash12(vec2(id, floor(len + 0.5)))) * mix(0.35, 1.0, gap);
          shine = 0.16 * gap * (0.4 + texture2D(tNoise, vP.xz * 0.21).a);
        }
        else if (kind == 3) { c *= 0.86 + 0.22 * texture2D(tNoise, uv * 1.9).r; shine = 1.0; }
        else if (kind == 4) { float w = texture2D(tNoise, uv * vec2(0.9, 0.25)).r; c *= 0.7 + 0.5 * w; c *= 0.94 + 0.06 * sin(uv.x * 900.0) * sin(uv.y * 900.0); }
        else if (kind == 5) { float a = abs(N.y) > 0.7 ? 0.0 : (vT.x + vT.y > 0.0 ? vT.x : uv.x); float p = 0.5 + 0.5 * sin(a * 74.0 + 1.6 * texture2D(tNoise, vec2(a * 0.7, uv.y * 0.2)).r); c *= 0.5 + 0.62 * p; }
        else if (kind == 6 || kind == 8) {
          c *= texture2D(tPaint, vT).rgb;
          float n = texture2D(tNoise, uv * 0.42).a;
          if (kind == 6) c *= 0.74 + 0.4 * n; else c *= 0.82 + 0.3 * texture2D(tNoise, vec2(uv.x * 0.9, uv.y * 0.12)).r;
        }
        else if (kind == 7) {
          // peeled willow sticks, side by side, slanting one way and then the other between the joists (these run along z; with
          // vT.x 1 along x)
          vec2 h = vT.x > 0.5 ? vP.zx : vP.xz;
          float s = floor(h.x / 0.62 + 0.5), e = mod(s, 2.0) * 2.0 - 1.0, q = (h.y + e * h.x * 0.8) / 0.042, r = fract(q) * 2.0 - 1.0;
          c *= (0.55 + 0.6 * hash12(vec2(floor(q), s))) * (0.35 + 0.75 * sqrt(max(0.0, 1.0 - r * r)));
        }
        else if (kind == 9) { gl_FragColor = vec4(uDay * c * 1.6 * (0.75 + 0.35 * texture2D(tNoise, uv * 0.4).r), 1.0); return; }
        else if (kind == 10) shine = 0.8;

        vec3 g = (vP + N * 0.2 - uLo) / uSize;
        vec4 d = texture(tDay, g), l = texture(tLamp, g);
        vec2 b = texture(tBack, g).rg;
        // (what comes back off red walls, wood and gold is warm)
        vec3 day = uDay * EYES, back = (day * b.r + uLamp * b.g) * vec3(1.5, 1.08, 0.82), E = (day * lit(d, N) + uLamp * lit(l, N)) * mix(1.0, free, 0.6) + back * free;
        // (the eye takes in the bright spots round the lamps and the dark of the corners at once; a picture can't)
        E /= 1.0 + 0.8 * dot(E, vec3(0.3, 0.6, 0.1));
        float s = uSun.r > 0.001 ? doorway(vP, uSunDir, 0.006) * max(dot(N, uSunDir), 0.0) : 0.0;
        vec3 o = c * (E + uSun * s);
        if (shine > 0.0) {
          vec3 R = reflect(V, N);
          float f = pow(1.0 - max(dot(-V, N), 0.0), 5.0), w = doorway(vP, R, kind == 2 ? 0.09 : 0.05);
          vec3 env = day * (seen(d, R) * 0.8 + w * 0.05) + uLamp * seen(l, R) + back;
          env /= 1.0 + 0.8 * dot(env, vec3(0.3, 0.6, 0.1));
          if (kind == 3 || kind == 10) {
            // (polished: the dark and the bright of a crowded room run over it)
            float m = smoothstep(0.32, 0.68, texture2D(tNoise, vec2(R.x + R.z * 0.6, R.y * 1.6 - R.z * 0.3) * 0.17).r);
            o = (o * 0.3 + c * env * mix(0.35, 2.0, m) * mix(0.4, 1.0, free * free)) * (kind == 3 ? vec3(1.0, 1.22, 1.1) : vec3(1.0));
          }
          else o += env * shine * (0.35 + 2.5 * f) * free;
        }
        // (old paint, under the smoke of many lamps)
        gl_FragColor = vec4(mix(vec3(dot(o, vec3(0.3, 0.6, 0.1))), o, kind == 3 ? 1.0 : 0.8), 1.0);
      }`,
  });
}

/** the flames: a small bright drop of light each, with a glow round it */
export function flameMaterial() {
  return new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    uniforms: { uScale: { value: 1 }, uK: { value: 1 }, uTime: { value: 0 } },
    vertexShader: /* glsl */ `
      attribute float aSize;
      uniform float uScale, uTime;
      varying float vK;
      void main() {
        float id = position.x * 7.0 + position.z * 13.0;
        vK = 0.84 + 0.1 * sin(uTime * 9.0 + id * 5.0) + 0.06 * sin(uTime * 23.0 + id);
        vec4 q = modelViewMatrix * vec4(position + vec3(0.0015 * sin(uTime * 5.0 + id), 0.0, 0.0), 1.0);
        gl_Position = projectionMatrix * q;
        gl_PointSize = max(2.0, aSize * uScale / -q.z);
      }`,
    fragmentShader: /* glsl */ `
      uniform float uK;
      varying float vK;
      void main() {
        vec2 p = gl_PointCoord * 2.0 - 1.0;
        float r2 = dot(p, p);
        if (r2 > 1.0) discard;
        // the flame: a drop, narrow at the top, about a sixth of the glow
        vec2 f = vec2(p.x / (0.075 * (1.0 - smoothstep(-0.3, 0.12, -p.y) * 0.75)), (p.y + 0.06) / 0.19);
        float core = 1.0 - smoothstep(0.55, 1.0, length(f));
        gl_FragColor = vec4((vec3(1.0, 0.72, 0.34) * core * 5.0 + vec3(1.0, 0.42, 0.12) * (exp(-r2 * 9.0) * 0.22 + 0.02 * (1.0 - r2))) * uK * vK, 1.0);
      }`,
  });
}
