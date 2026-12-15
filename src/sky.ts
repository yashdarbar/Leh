import * as THREE from 'three';
import { SUN_DIR } from './terrain';
import { Simplex2 } from './noise';
import { noiseTexture } from './noisetex';

// Ladakh air is thin and dry: a deep cobalt zenith, a pale horizon, distant ranges that turn blue
// rather than grey, and a hot white sun.
export const HAZE = new THREE.Color(0xb4cbe6);
const ZENITH = new THREE.Color(0x0b3a9e);
const MID = new THREE.Color(0x3a7bd8);
const SUN_HAZE = new THREE.Color(0xffe2bc);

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
    vec3 fcol = mix(fogColor, ${c3(SUN_HAZE)} * 1.25, pow(fsun, 6.0) * 0.55);
    gl_FragColor.rgb = mix(gl_FragColor.rgb, fcol, fogFactor);
  }
#endif`;

export function buildSky(scene: THREE.Scene, center: THREE.Vector3, low: boolean) {
  scene.fog = new THREE.FogExp2(HAZE.getHex(), 0.0003);
  scene.background = HAZE.clone();
  const noise = noiseTexture();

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
      tNoise: { value: noise },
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
      uniform vec3 uSun, uZenith, uMid, uHorizon, uSunHaze;
      uniform float uTime;
      uniform sampler2D tNoise;
      varying vec3 vDir;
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
        col += vec3(1.0, 0.9, 0.75) * pow(sd, 48.0) * 0.9;
        col += vec3(1.0, 0.96, 0.9) * pow(sd, 600.0) * 6.0;
        col += vec3(1.0, 0.98, 0.94) * smoothstep(0.99955, 0.99975, sd) * 60.0; // the disc, hot enough to bloom

        // fair-weather clouds: a broken field of puffs, lit from the sun side, grey-blue underneath
        if (d.y > 0.0) {
          vec2 uv = d.xz / (d.y + 0.1) * 0.085 + vec2(uTime * 0.0006, uTime * 0.0002);
          float c = cloudAt(uv);
          float cov = smoothstep(0.5, 0.72, c) * smoothstep(0.0, 0.12, d.y);
          // light: compare with the density a little toward the sun
          float c2 = cloudAt(uv + uSun.xz * 0.012);
          float lit = clamp(0.55 + (c - c2) * 9.0, 0.0, 1.0);
          vec3 shade = mix(vec3(0.55, 0.62, 0.74), vec3(1.0), lit);
          vec3 cc = shade * mix(vec3(1.05), vec3(1.5, 1.32, 1.12), pow(sd, 3.0));
          // thin edges catch the light (silver lining) toward the sun
          cc += vec3(1.0, 0.9, 0.75) * pow(sd, 8.0) * (1.0 - smoothstep(0.5, 0.65, c)) * 2.0;
          // far clouds sink into the horizon haze
          cc = mix(cc, uHorizon * 1.05, 1.0 - smoothstep(0.0, 0.25, d.y));
          col = mix(col, cc, cov * 0.92);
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
  const ringMat = new THREE.MeshBasicMaterial({ vertexColors: true, fog: true });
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

  const sun = new THREE.DirectionalLight(0xfff0de, 3.7);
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

  return {
    sun,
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

/** A band of mountains around the world, lit by the sun and baked into vertex colours. */
function buildRing(R: number, seed: number, scale: number) {
  const n = new Simplex2(seed);
  const seg = 900, rows = 9;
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
      h = h * 980 * scale + n.noise(u * 9, v * 6) * 30;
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
  // bake: Lambert from the sun plus a bluish sky fill, snow above a line that drops on north faces
  const nor = g.attributes.normal as THREE.BufferAttribute;
  const col = new Float32Array(pos.length);
  const snow = new THREE.Color(0xf4f7fb), rockA = new THREE.Color(0x8a7466), rockB = new THREE.Color(0x6c6478);
  const sunC = new THREE.Color(0xfff0de), skyC = new THREE.Color(0x9fc2ff);
  const c = new THREE.Color(), alb = new THREE.Color();
  for (let i = 0; i < pos.length / 3; i++) {
    const x = pos[i * 3], y = pos[i * 3 + 1] + 160, z = pos[i * 3 + 2];
    let nx = nor.getX(i), ny = nor.getY(i), nz = nor.getZ(i);
    const tone = 0.5 + 0.5 * n.noise(x / 700, z / 700);
    alb.copy(rockA).lerp(rockB, tone);
    const line = 330 * scale + 90 * n.noise(x / 400 + 5, z / 400) - 120 * nz;
    const sn = THREE.MathUtils.smoothstep(y, line, line + 80) * (1 - THREE.MathUtils.smoothstep(1 - ny, 0.55, 0.8));
    alb.lerp(snow, sn);
    const l = Math.hypot(nx, ny, nz); nx /= l; ny /= l; nz /= l;
    const dl = Math.max(0, nx * SUN_DIR.x + ny * SUN_DIR.y + nz * SUN_DIR.z);
    c.copy(sunC).multiplyScalar(3.7 * dl).add(skyC.clone().multiplyScalar(1.25 * (0.6 + 0.4 * ny)));
    c.multiply(alb).multiplyScalar(1 / Math.PI);
    col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b;
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return g;
}
