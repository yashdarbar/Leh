import * as THREE from 'three';
import { SUN_DIR } from './terrain';
import { Simplex2 } from './noise';
import { noiseTexture } from './noisetex';
import { nightU, atNight, numAtNight, NIGHT_SKY } from './night';

// Ladakh air is thin and dry: a deep cobalt zenith, a pale horizon, distant ranges that turn blue
// rather than grey, and a hot white sun.
export const HAZE = new THREE.Color(0xb4cbe6);
const ZENITH = new THREE.Color(0x0b3a9e);
const MID = new THREE.Color(0x3a7bd8);
const SUN_HAZE = new THREE.Color(0xffe2bc);
/** the blue the far ranges take on (linear, about as bright as a sunlit slope) */
const AIR_BLUE = new THREE.Color(0x6f92c9).multiplyScalar(0.95);

// the blue and the sun's warmth are given as ratios to the fog's own colour, so they darken with it at night
const AIR_RATIO = new THREE.Color(AIR_BLUE.r / HAZE.r, AIR_BLUE.g / HAZE.g, AIR_BLUE.b / HAZE.b);
const SUN_RATIO = new THREE.Color(SUN_HAZE.r / HAZE.r, SUN_HAZE.g / HAZE.g, SUN_HAZE.b / HAZE.b).multiplyScalar(1.25);

const v3 = (v: THREE.Vector3) => `vec3(${v.x.toFixed(5)}, ${v.y.toFixed(5)}, ${v.z.toFixed(5)})`;
const c3 = (c: THREE.Color) => `vec3(${c.r.toFixed(5)}, ${c.g.toFixed(5)}, ${c.b.toFixed(5)})`;

// --- aerial perspective, for every material that uses fog ------------------------------------------
// Exponential height fog integrated along the view ray: thick in the valleys, thin over the passes, so
// summits stay crisp against the sky while the valley floors far off sink into blue. Toward the sun the
// haze warms. fogDensity is used as a plain (not squared) density.
const FOG_FALL = 1 / 95; // per unit of height (a unit is 12 m of real altitude)
THREE.ShaderChunk.fog_pars_vertex = /* glsl */ `
#ifdef USE_FOG
  varying vec3 vFogView;
#endif`;
THREE.ShaderChunk.fog_vertex = /* glsl */ `
#ifdef USE_FOG
  vFogView = mvPosition.xyz;
#endif`;
THREE.ShaderChunk.fog_pars_fragment = /* glsl */ `
#ifdef USE_FOG
  uniform vec3 fogColor;
  varying vec3 vFogView;
  #ifdef FOG_EXP2
    uniform float fogDensity;
  #else
    uniform float fogNear;
    uniform float fogFar;
  #endif
#endif`;
THREE.ShaderChunk.fog_fragment = /* glsl */ `
#ifdef USE_FOG
  {
    float fd = length(vFogView);
    vec3 fdir = (vec4(vFogView / max(fd, 1e-3), 0.0) * viewMatrix).xyz;
    #ifdef FOG_EXP2
      float k = ${FOG_FALL.toFixed(6)};
      float dy = fdir.y * fd;
      float hf = exp(-k * max(cameraPosition.y, 0.0)) * (abs(k * dy) > 1e-3 ? (1.0 - exp(-k * dy)) / (k * dy) : 1.0);
      float fogFactor = 1.0 - exp(-fogDensity * fd * hf);
    #else
      float fogFactor = smoothstep(fogNear, fogFar, fd);
    #endif
    float fsun = max(dot(fdir, ${v3(SUN_DIR)}), 0.0);
    #ifdef FOG_EXP2
      // aerial perspective first: thin dry air scatters blue, so the ranges go blue-grey with distance well
      // before they go pale (every far shot of the route: Pangong's far shore, the Stok range from Leh)
      float blueF = 1.0 - exp(-fogDensity * 2.6 * fd * hf);
      gl_FragColor.rgb = mix(gl_FragColor.rgb, fogColor * ${c3(AIR_RATIO)}, blueF * 0.62);
    #endif
    vec3 fcol = mix(fogColor, fogColor * ${c3(SUN_RATIO)}, pow(fsun, 6.0) * 0.55);
    gl_FragColor.rgb = mix(gl_FragColor.rgb, fcol, fogFactor * 0.85);
  }
#endif`;

export function buildSky(scene: THREE.Scene, center: THREE.Vector3, low: boolean) {
  scene.fog = new THREE.FogExp2(HAZE.getHex(), 0.00025);
  scene.background = HAZE.clone();
  const noise = noiseTexture();
  // the night's air: a deep blue-black, a shade lighter low down where the starlight and airglow pile up
  atNight((scene.fog as THREE.FogExp2).color, 0x1b2645, 0.55);
  atNight(scene.background as THREE.Color, 0x1b2645, 0.55);

  const skyMat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    uniforms: {
      uSun: { value: SUN_DIR.clone() },
      uZenith: { value: ZENITH.clone() },
      uMid: { value: MID.clone() },
      uHorizon: { value: HAZE.clone() },
      uSunHaze: { value: SUN_HAZE.clone() },
      uTime: { value: 0 },
      uZone: { value: 0 },
      tNoise: { value: noise },
      uNight: nightU.uNight,
      uGalaxy: nightU.uGalaxy,
      uSunK: { value: 1 },
      uCloudK: { value: new THREE.Color(1, 1, 1) },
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
      uniform vec3 uSun, uZenith, uMid, uHorizon, uSunHaze, uCloudK;
      uniform float uTime, uZone, uSunK;
      uniform sampler2D tNoise;
      varying vec3 vDir;
      ${NIGHT_SKY}
      float cloudAt(vec2 uv) {
        float c = texture2D(tNoise, uv).a * 0.62 + texture2D(tNoise, uv * 2.7 + 0.31).r * 0.28
#ifndef LOW
          + texture2D(tNoise, uv * 7.3 + 0.77).r * 0.10
#endif
          ;
        return c;
      }
      void main() {
        vec3 d = normalize(vDir);
        float e = max(d.y, 0.0);
        float sd = max(dot(d, uSun), 0.0);
        // the gradient: pale at the horizon, deepening fast to a dark cobalt overhead (thin air)
        vec3 col = mix(uHorizon, uMid, smoothstep(0.0, 0.22, pow(e, 0.8)));
        col = mix(col, uZenith, smoothstep(0.18, 0.9, e));
        // the sky lightens and warms round the sun
        col = mix(col, uSunHaze * 1.3, pow(sd, 6.0) * 0.35 * (1.0 - e * 0.5));
        col += (vec3(1.0, 0.9, 0.75) * pow(sd, 48.0) * 0.9
              + vec3(1.0, 0.96, 0.9) * pow(sd, 600.0) * 6.0
              + vec3(1.0, 0.98, 0.94) * smoothstep(0.99955, 0.99975, sd) * 60.0) * uSunK; // the disc, hot enough to bloom
        // the night's sky: the Milky Way, stars, the moon where the sun was (night.ts)
        col += nightSky(d, uSun);

        // fair-weather clouds: a broken field of puffs, lit from the sun side, grey-blue underneath
        if (d.y > 0.0) {
          vec2 uv = d.xz / (d.y + 0.1) * 0.085 + vec2(uTime * 0.0006, uTime * 0.0002);
          float c = cloudAt(uv);
          // crisp-edged puffs, as in the photos: Ladakh's dry air gives cumulus hard bright edges
          float cov = smoothstep(0.52, 0.64, c) * smoothstep(0.0, 0.12, d.y);
          // light: compare with the density a little toward the sun
          float c2 = cloudAt(uv + uSun.xz * 0.012);
          float lit = clamp(0.55 + (c - c2) * 9.0, 0.0, 1.0);
          // self-shadowed (after One Revolution): two more looks along the way to the sun; the cloud in
          // between dims the light, exp(-o·1.25), so the puffs get grey bellies and bright tops.
          // Pangong gets the full effect, everywhere else most of it.
          {
            vec2 q = d.xz / (d.y + 0.1), sq = uSun.xz / (max(uSun.y, 0.05) + 0.1);
            vec2 to = sq - q; to *= 0.42 / (length(to) + 0.3); to *= 0.085;
            float o = smoothstep(0.5, 0.7, cloudAt(uv + to)) + 0.7 * smoothstep(0.5, 0.7, cloudAt(uv + to * 2.2));
            lit = mix(lit, clamp(exp(-o * 1.25) * 1.15, 0.0, 1.0), mix(0.75, 1.0, uZone));
          }
          vec3 shade = mix(vec3(0.55, 0.62, 0.74), vec3(1.0), lit);
          vec3 cc = shade * mix(vec3(1.05), vec3(1.5, 1.32, 1.12), pow(sd, 3.0));
          // thin edges catch the light (silver lining) toward the sun
          cc += vec3(1.0, 0.9, 0.75) * pow(sd, 8.0) * (1.0 - smoothstep(0.5, 0.65, c)) * 2.0;
          // by moonlight: dim grey-blue; and fewer of them, a clear night
          cc *= uCloudK;
          cov *= 1.0 - 0.55 * uNight;
          // far clouds sink into the horizon haze
          cc = mix(cc, uHorizon * 1.05, 1.0 - smoothstep(0.0, 0.25, d.y));
          col = mix(col, cc, cov * 0.96);
        }
        // below the horizon (seen past the edge of the world): the haze
        col = mix(col, uHorizon * 0.9, smoothstep(0.0, -0.06, d.y));
        gl_FragColor = vec4(col, 1.0);
      }`,
  });
  const sky = new THREE.Mesh(new THREE.SphereGeometry(11000, 48, 24), skyMat);
  sky.frustumCulled = false;
  sky.renderOrder = -1;
  scene.add(sky);

  // two rings of far ranges, each a lit band of real 3D peaks: the nearer darker and crisper,
  // the farther paler and bluer, so the horizon reads in layers
  const ringK = { value: new THREE.Color(1, 1, 1) };
  // moonlight on the far ranges: what the sun gave them, much dimmer and bluer (the snow then reads blue-white)
  atNight(ringK.value, 0x93a6d6, 0.1);
  const ringMat = ringMaterial(noise, ringK);
  for (const [R, seed, scale] of [[6400, 5, 1], [9300, 11, 1.25]] as const) {
    const ring = new THREE.Mesh(buildRing(R, seed, scale), ringMat);
    ring.position.copy(center);
    ring.matrixAutoUpdate = false;
    ring.updateMatrix();
    ring.frustumCulled = false;
    scene.add(ring);
  }

  const hemi = new THREE.HemisphereLight(0x9fc2ff, 0x9a7656, 1.25);
  scene.add(hemi);
  atNight(hemi.color, 0x46598f);
  atNight(hemi.groundColor, 0x2a2622);
  numAtNight(1.25, 0.16, (v) => { hemi.intensity = v; });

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
  // the moon: a full moon, cold white, standing where the sun stood (night.ts says why)
  atNight(sun.color, 0xaec2ff);
  numAtNight(3.4, 0.42, (v) => { sun.intensity = v; });

  // the sky by night: near-black overhead, deep blue lower, a faint lighter band at the horizon
  const su = skyMat.uniforms;
  atNight(su.uZenith.value, 0x050a1c, 0.5);
  atNight(su.uMid.value, 0x0c1430, 0.5);
  atNight(su.uHorizon.value, 0x1b2645, 0.55);
  atNight(su.uSunHaze.value, 0x2a3866, 0.5);
  atNight(su.uCloudK.value, 0x8a98b8, 0.07);
  numAtNight(1, 0, (v) => { su.uSunK.value = v; });

  return {
    dome: sky,
    sun,
    zone: skyMat.uniforms.uZone,
    update(t: number, focus: THREE.Vector3) {
      skyMat.uniforms.uTime.value = t;
      sky.position.copy(focus);
      // the shadow camera follows the car, snapped to texels so edges don't crawl
      const size = sun.shadow.mapSize.x;
      const texel = 110 / size;
      const fx = Math.round(focus.x / texel) * texel;
      const fz = Math.round(focus.z / texel) * texel;
      sun.target.position.set(fx, focus.y, fz);
      sun.position.set(fx + SUN_DIR.x * 200, focus.y + SUN_DIR.y * 200, fz + SUN_DIR.z * 200);
    },
  };
}

/** The far ranges: baked light, with the snow line broken per pixel into streaks down the gullies and
 *  rock ribs between them, so the peaks read as snow on rock and not as white domes. */
function ringMaterial(noise: THREE.Texture, lightK: { value: THREE.Color }) {
  const mat = new THREE.MeshBasicMaterial({ vertexColors: true, fog: true });
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.tNoise = { value: noise };
    sh.uniforms.uLightK = lightK;
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec3 snowCol;\nattribute float snowAmt;\nattribute vec2 ruv;\nvarying vec3 vSnowCol;\nvarying float vSnowAmt;\nvarying vec2 vRuv;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvSnowCol = snowCol;\nvSnowAmt = snowAmt;\nvRuv = ruv;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform sampler2D tNoise;\nuniform vec3 uLightK;\nvarying vec3 vSnowCol;\nvarying float vSnowAmt;\nvarying vec2 vRuv;')
      .replace('#include <color_fragment>', `#include <color_fragment>
{
  // gullies run straight down the faces: noise stretched tall, two sizes
  float n = texture2D(tNoise, vec2(vRuv.x / 140.0, vRuv.y / 700.0)).r * 0.65
          + texture2D(tNoise, vec2(vRuv.x / 45.0, vRuv.y / 200.0) + 0.37).r * 0.35;
  float m = smoothstep(0.44, 0.56, vSnowAmt + (n - 0.5) * 0.95);
  diffuseColor.rgb = mix(diffuseColor.rgb, vSnowCol, m);
  // the light was baked from the sun; the moon stands in the same place, so the night only scales it
  diffuseColor.rgb *= uLightK;
}`);
  };
  return mat;
}

/** A band of mountains around the world, lit by the sun and baked into vertex colours. */
function buildRing(R: number, seed: number, scale: number) {
  const n = new Simplex2(seed);
  const seg = 1500, rows = 13;
  const depth = 0.07; // the band runs this fraction of R inward
  const pos = new Float32Array((seg + 1) * rows * 3);
  const idx: number[] = [];
  for (let i = 0; i <= seg; i++) {
    const a = (i / seg) * Math.PI * 2;
    const ca = Math.cos(a), sa = Math.sin(a);
    for (let r = 0; r < rows; r++) {
      const t = r / (rows - 1); // 0 outer edge (base), 1 inner edge (base)
      const rr = R * (1 - depth * t);
      // ridge lines along the band, peaks along the ridges, spurs running down from them
      const u = a * R / 900, v = t * 3;
      const ridge = 1 - Math.abs(n.noise(u * 1.0, v * 0.9 + seed));
      const spur = 1 - Math.abs(n.noise(u * 3.1 + 9, v * 2.0));
      const massif = 0.55 + 0.45 * n.noise(u * 0.23 + 3, seed);
      const prof = Math.sin(Math.PI * Math.min(1, Math.max(0, t * 1.1 - 0.05))); // zero at both edges
      let h = (Math.pow(ridge, 2.4) * 0.7 + Math.pow(spur, 3) * 0.3) * massif * prof;
      // a sharper, finer ridged layer on the high ground: arêtes and horns rather than domes
      const crest = Math.pow(1 - Math.abs(n.noise(u * 4.6 + 2, v * 3.4 + 1)), 4);
      h = h * 980 * scale + crest * 150 * scale * prof * massif + n.noise(u * 9, v * 6) * 30;
      const k = (i * rows + r) * 3;
      pos[k] = ca * rr; pos[k + 1] = h - 160; pos[k + 2] = sa * rr;
    }
  }
  for (let i = 0; i < seg; i++) {
    for (let r = 0; r < rows - 1; r++) {
      const a = i * rows + r, b = (i + 1) * rows + r;
      idx.push(a, b, a + 1, b, b + 1, a + 1);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  // bake: Lambert from the sun plus a bluish sky fill, once for the rock and once for snow; how much snow
  // lies here (above a line that drops on north faces, thinning on the steepest walls) goes in snowAmt and
  // the shader breaks its edge into streaks down the gullies
  const nor = g.attributes.normal as THREE.BufferAttribute;
  const col = new Float32Array(pos.length), scol = new Float32Array(pos.length);
  const amt = new Float32Array(pos.length / 3), ruv = new Float32Array((pos.length / 3) * 2);
  const snow = new THREE.Color(0xf4f7fb), rockA = new THREE.Color(0x7d6a5e), rockB = new THREE.Color(0x5f5866);
  const sunC = new THREE.Color(0xfff0de), skyC = new THREE.Color(0x9fc2ff);
  const c = new THREE.Color(), alb = new THREE.Color();
  for (let i = 0; i < pos.length / 3; i++) {
    const x = pos[i * 3], y = pos[i * 3 + 1] + 160, z = pos[i * 3 + 2];
    let nx = nor.getX(i), ny = nor.getY(i), nz = nor.getZ(i);
    const tone = 0.5 + 0.5 * n.noise(x / 700, z / 700);
    alb.copy(rockA).lerp(rockB, tone);
    const line = 330 * scale + 90 * n.noise(x / 400 + 5, z / 400) - 120 * nz;
    amt[i] = THREE.MathUtils.smoothstep(y, line - 40, line + 120) * (1 - THREE.MathUtils.smoothstep(1 - ny, 0.6, 0.85));
    const l = Math.hypot(nx, ny, nz); nx /= l; ny /= l; nz /= l;
    const dl = Math.max(0, nx * SUN_DIR.x + ny * SUN_DIR.y + nz * SUN_DIR.z);
    c.copy(sunC).multiplyScalar(3.4 * dl).add(skyC.clone().multiplyScalar(1.25 * (0.6 + 0.4 * ny))).multiplyScalar(1 / Math.PI);
    col[i * 3] = c.r * alb.r; col[i * 3 + 1] = c.g * alb.g; col[i * 3 + 2] = c.b * alb.b;
    scol[i * 3] = c.r * snow.r; scol[i * 3 + 1] = c.g * snow.g; scol[i * 3 + 2] = c.b * snow.b;
    ruv[i * 2] = Math.atan2(z, x) * R; ruv[i * 2 + 1] = y;
  }
  g.setAttribute('snowCol', new THREE.BufferAttribute(scol, 3));
  g.setAttribute('snowAmt', new THREE.BufferAttribute(amt, 1));
  g.setAttribute('ruv', new THREE.BufferAttribute(ruv, 2));
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return g;
}
