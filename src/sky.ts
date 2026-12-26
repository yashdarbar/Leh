import * as THREE from 'three';
import { noiseTexture } from './noisetex';
import { nightU, NIGHT_SKY } from './night';
import { SUN_POS, LIGHT_DIR, MOON_DIR, atTimes, inGrey, numAtTimes } from './daytime';
import { HAZE } from './light';

// Ladakh air is thin and dry: a deep cobalt zenith, a pale horizon, distant ranges that turn blue rather than
// grey, and a hot white sun. In the evening the low sky under the sun burns from yellow to red, the clouds are lit
// from beneath, and opposite the sun the earth's own shadow climbs, blue-grey, with a band of pink over it.
const ZENITH = new THREE.Color(0x0b3a9e);
const MID = new THREE.Color(0x3a7bd8);
const SUN_HAZE = new THREE.Color(0xffe2bc);
/** how thick the air is on a plain fair day */
const AIR = 0.00025;

export function buildSky(scene: THREE.Scene, low: boolean) {
  const fog = new THREE.FogExp2(HAZE.getHex(), AIR);
  scene.fog = fog;
  scene.background = HAZE.clone();
  const noise = noiseTexture();
  for (const c of [fog.color, scene.background as THREE.Color]) {
    atTimes(c, [0xdcc8b8, 0.72], [0xb49a9c, 0.4], [0x506090, 0.3], [0x1b2645, 0.55]);
    inGrey(c, 0xc2c8d0, 0.68);
  }

  const skyMat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    uniforms: {
      uSun: { value: SUN_POS },
      uLit: { value: LIGHT_DIR },
      uMoon: { value: MOON_DIR },
      uZenith: { value: ZENITH.clone() },
      uMid: { value: MID.clone() },
      uHorizon: { value: new THREE.Color().copy(HAZE) },
      uSunHaze: { value: SUN_HAZE.clone() },
      uDisc: { value: new THREE.Color(1.0, 0.98, 0.94) },
      uEve: { value: 0 },
      uTime: { value: 0 },
      uZone: { value: 0 },
      uDay: { value: new THREE.Vector4() }, // where the clouds began today (x, y), how grey it is, more cloud or less
      tNoise: { value: noise },
      uNight: nightU.uNight,
      uGalaxy: nightU.uGalaxy,
      uCloudLit: { value: new THREE.Color(1.08, 1.06, 1.04) },
      uCloudSun: { value: new THREE.Color(1.5, 1.32, 1.12) },
      uCloudShade: { value: new THREE.Color(0.5, 0.57, 0.7) },
    },
    defines: low ? { LOW: 1 } : {},
    vertexShader: /* glsl */ `
      varying vec3 vDir;
      void main() {
        vDir = normalize((modelMatrix * vec4(position, 0.0)).xyz);
        vec4 p = projectionMatrix * viewMatrix * vec4((modelMatrix * vec4(position, 1.0)).xyz, 1.0);
        gl_Position = p.xyww;
      }`,
    fragmentShader: /* glsl */ `
      uniform vec3 uSun, uLit, uMoon, uZenith, uMid, uHorizon, uSunHaze, uDisc, uCloudLit, uCloudSun, uCloudShade;
      uniform float uTime, uZone, uEve;
      uniform vec4 uDay;
      uniform sampler2D tNoise;
      varying vec3 vDir;
      ${NIGHT_SKY}
      // the clouds' density: big shapes, then finer and finer billows eating into their edges
      float cloudBig(vec2 uv) { return texture2D(tNoise, uv).a * 0.62 + texture2D(tNoise, uv * 2.7 + 0.31).r * 0.38; }
      float cloudAt(vec2 uv) {
        return texture2D(tNoise, uv).a * 0.54 + texture2D(tNoise, uv * 2.7 + 0.31).r * 0.26 + texture2D(tNoise, uv * 7.3 + 0.77).r * 0.13
          + texture2D(tNoise, uv * 19.0 + 0.13).a * 0.07;
      }
      void main() {
        vec3 d = normalize(vDir);
        float e = max(d.y, 0.0);
        float sd = max(dot(d, uSun), 0.0);
        // the gradient: pale at the horizon, deepening fast to a dark cobalt overhead (thin air)
        vec3 col = mix(uHorizon, uMid, smoothstep(0.0, 0.22, pow(e, 0.8)));
        col = mix(col, uZenith, smoothstep(0.18, 0.9, e));
        float side = 0.5 + 0.5 * dot(normalize(d.xz + 1e-5), normalize(uSun.xz));
        if (uEve > 0.001) {
          // the evening: yellow, then orange, then red toward the horizon under the sun, spreading round it
          float s2 = side * side;
          col = mix(col, vec3(1.0, 0.72, 0.42) * dot(uSunHaze, vec3(0.45)), uEve * s2 * side * exp(-e * 4.8) * 0.75);
          col = mix(col, uSunHaze, uEve * mix(0.25, 1.0, s2 * side) * exp(-e * 11.0) * 0.9);
          // opposite: the belt of Venus over the earth's shadow
          float opp = (1.0 - side) * (1.0 - side), q = (e - 0.17) / 0.1;
          col = mix(col, vec3(0.86, 0.5, 0.56) * dot(uHorizon, vec3(0.6)), uEve * opp * exp(-q * q) * 0.7);
          col = mix(col, uMid * 0.75, uEve * opp * exp(-e * 13.0) * 0.6);
        }
        // the sky lightens and warms round the sun
        float up = smoothstep(-0.12, 0.05, uSun.y);
        col = mix(col, uSunHaze * 1.3, pow(sd, 6.0) * 0.35 * (1.0 - e * 0.5) * (1.0 - uNight));
        col += uDisc * (vec3(1.0, 0.9, 0.75) * pow(sd, 48.0) * mix(0.9, 0.35, uEve)
              + pow(sd, 600.0) * mix(6.0, 2.2, uEve)
              + smoothstep(0.99955, 0.99975, sd) * 60.0) * up; // the disc, hot enough to bloom
        // the night's sky: the Milky Way, stars, the moon (night.ts)
        col += nightSky(d, uMoon);

        if (d.y > 0.0) {
          vec2 pl = d.xz / (d.y + 0.1);
          // high ice cloud, combed out by the wind: thin by day, and what catches fire last in the evening
          {
            vec2 q = mat2(0.86, -0.5, 0.5, 0.86) * d.xz / (d.y + 0.16);
            float st = texture2D(tNoise, vec2(q.x * 0.022, q.y * 0.11) + uTime * 0.0002).a * 0.6 + texture2D(tNoise, vec2(q.x * 0.09, q.y * 0.5) + 0.4).r * 0.4;
            float where = texture2D(tNoise, q * 0.017 + 0.63).r;
            float ci = smoothstep(0.42, 0.75, st) * smoothstep(0.4, 0.66, where) * smoothstep(0.03, 0.2, d.y);
            vec3 cw = mix(uCloudLit, uCloudSun, uEve * side * side + pow(sd, 4.0) * (1.0 - uEve));
            col = mix(col, cw, ci * mix(0.32, 0.75, uEve) * (1.0 - 0.7 * uNight));
          }
          // fair-weather cumulus: a broken field of puffs with hard bright edges, as in Ladakh's dry air
          // (on a grey day a whole lid of it, with a hole here and there; never less than usual for the sunset to light)
          vec2 uv = pl * 0.1 + vec2(uTime * 0.0006, uTime * 0.0002) + uDay.xy;
          float c = cloudAt(uv), more = mix(uDay.w, max(uDay.w, 0.0), uEve) + 0.19 * uDay.z, deep = 0.13 * uDay.z;
          float cov = smoothstep(0.535, 0.585, c + more) * smoothstep(0.015, 0.11, d.y);
          if (cov > 0.0) {
            // self-shadowed (after One Revolution): looks along the way to the sun; the cloud in between dims the
            // light, so the puffs get grey bellies and bright tops
            vec2 sq = uLit.xz / (max(uLit.y, 0.05) + 0.1);
            vec2 to = sq - pl; to *= 0.42 / (length(to) + 0.3); to *= 0.1;
            float thick = smoothstep(0.54, 0.74, c + deep);
            float o = smoothstep(0.5, 0.7, cloudBig(uv + to) + deep) + 0.7 * smoothstep(0.5, 0.7, cloudBig(uv + to * 2.2) + deep);
            float lit = clamp(exp(-(o * 0.8 + thick * 0.9)) * 1.25 + (c - cloudAt(uv + normalize(to + 1e-5) * 0.006)) * 6.0, 0.0, 1.0);
            // a low sun shines in under them: it is the bellies that burn
            lit = mix(lit, 0.25 + 0.75 * smoothstep(0.9, 0.1, thick * 0.6 + o * 0.25), uEve);
            vec3 cc = mix(uCloudShade, mix(uCloudLit, uCloudSun, mix(pow(sd, 3.0), side * side * side, uEve)), lit);
            // thin edges catch the light toward the sun
            cc += uCloudSun * pow(sd, 8.0) * (1.0 - smoothstep(0.54, 0.64, c + more * 0.6)) * 1.2 * up;
            cov *= 1.0 - 0.55 * uNight;
            // far clouds sink into the horizon haze
            cc = mix(cc, col, (1.0 - smoothstep(0.0, 0.22, d.y)) * 0.7);
            col = mix(col, cc, cov * 0.97);
          }
        }
        // below the horizon (seen past the edge of the world): the haze
        col = mix(col, uHorizon * 0.9, smoothstep(0.0, -0.06, d.y));
#ifdef LOW
        // (a grain of noise, as fine as the steps of the picture it is drawn into)
        col *= 1.0 + (fract(52.9829189 * fract(dot(gl_FragCoord.xy + 5.588238 * mod(floor(uTime * 60.0), 64.0), vec2(0.06711056, 0.00583715)))) - 0.5) * vec3(0.02, 0.02, 0.04);
#endif
        gl_FragColor = vec4(col, 1.0);
      }`,
  });
  const sky = new THREE.Mesh(new THREE.SphereGeometry(11000, 48, 24), skyMat);
  sky.frustumCulled = false;
  sky.renderOrder = 9; // after everything solid: only what shows past the ridges has to be worked out
  scene.add(sky);

  const hemi = new THREE.HemisphereLight(0x9fc2ff, 0x9a7656, 1.25);
  scene.add(hemi);
  atTimes(hemi.color, [0xaabdee, 1], [0x93a0dc, 1], [0x7088cc, 1], [0x46598f, 1]);
  atTimes(hemi.groundColor, [0xa87c58, 1], [0x8c6858, 1], [0x5a4c60, 1], [0x2a2622, 1]);
  // (with the sun low, most of what you drive on is in some ridge's shade, lit by the whole bright sky)
  numAtTimes([1.25, 1.2, 1.15, 0.82, 0.2], (v) => { hemi.intensity = v; }, 1.35);
  inGrey(hemi.color, 0xc8d2e0);

  const sun = new THREE.DirectionalLight(0xfff0de, 3.4);
  sun.castShadow = true;
  sun.shadow.camera.left = -55;
  sun.shadow.camera.right = 55;
  sun.shadow.camera.top = 55;
  sun.shadow.camera.bottom = -55;
  sun.shadow.camera.near = 1;
  sun.shadow.camera.far = 400;
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.5;
  scene.add(sun, sun.target);
  // redder the lower it stands, and at the last only on the summits; then the moon, full and cold white
  atTimes(sun.color, [0xffd09a, 1], [0xffae74, 1], [0xff9c78, 1], [0xaec2ff, 1]);
  numAtTimes([3.4, 3.5, 3.4, 0, 0.42], (v) => { sun.intensity = v; });

  const su = skyMat.uniforms;
  atTimes(su.uZenith.value, [0x123c94, 0.85], [0x1c3a7c, 0.5], [0x122254, 0.38], [0x050a1c, 0.5]);
  atTimes(su.uMid.value, [0x5a86c8, 0.85], [0x5c7cc0, 0.55], [0x35509a, 0.42], [0x0c1430, 0.5]);
  atTimes(su.uHorizon.value, [0xdcc8b8, 0.8], [0xc4a4a4, 0.52], [0x6070a0, 0.38], [0x1b2645, 0.55]);
  atTimes(su.uSunHaze.value, [0xffc880, 1.25], [0xff8a3a, 1.25], [0xe0703c, 0.55], [0x2a3866, 0.5]);
  atTimes(su.uDisc.value, [0xffe0a8, 1], [0xffb060, 0.9], [0xff6030, 0.3], [0xff6030, 0.001]);
  atTimes(su.uCloudLit.value, [0xffe2c0, 1.05], [0xf4aa94, 0.75], [0x7a6c94, 0.3], [0x8a98b8, 0.075]);
  atTimes(su.uCloudSun.value, [0xffd090, 1.7], [0xff8038, 1.75], [0xd0605a, 0.5], [0x8a98b8, 0.1]);
  atTimes(su.uCloudShade.value, [0x9c98b4, 0.75], [0x665a80, 0.42], [0x303a62, 0.24], [0x4c5878, 0.05]);
  numAtTimes([0, 0.45, 1, 0.8, 0], (v) => { su.uEve.value = v; }, 0.4);
  inGrey(su.uZenith.value, 0x6c84a8, 0.8);
  inGrey(su.uMid.value, 0x90a2ba, 0.85);
  inGrey(su.uHorizon.value, 0xc2c8d0, 0.7);
  inGrey(su.uSunHaze.value, 0xd6d8dc, 0.85);
  inGrey(su.uDisc.value, 0xfff4e4, 0.12);
  inGrey(su.uCloudLit.value, 0xd2d6dc, 0.95);
  inGrey(su.uCloudSun.value, 0xe4e2de, 0.95);
  inGrey(su.uCloudShade.value, 0x9aa4b2, 0.62);

  return {
    dome: sky,
    sun,
    zone: skyMat.uniforms.uZone,
    update(t: number, focus: THREE.Vector3, w: { grey: number; cloud: number; air: number; from: readonly [number, number] }, mist: number) {
      skyMat.uniforms.uTime.value = t;
      skyMat.uniforms.uDay.value.set(w.from[0], w.from[1], w.grey, w.cloud);
      // on a grey day the far ranges fade out; where it snows, the near ones too
      fog.density = AIR * w.air * (1 + 2.2 * w.grey) * (1 + 1.6 * mist);
      sky.position.copy(focus);
      // the shadow camera follows the car, snapped to texels so edges don't crawl
      const size = sun.shadow.mapSize.x;
      const texel = 110 / size;
      const fx = Math.round(focus.x / texel) * texel;
      const fz = Math.round(focus.z / texel) * texel;
      sun.target.position.set(fx, focus.y, fz);
      sun.position.set(fx + LIGHT_DIR.x * 200, focus.y + LIGHT_DIR.y * 200, fz + LIGHT_DIR.z * 200);
    },
  };
}
