import * as THREE from 'three';
import type { Layout } from './layout';
import type { Terrain } from './terrain';
import { GROUND_H_GLSL } from './terrain';
import { makeNearest } from './polyline';
import { noiseTexture } from './noisetex';
import { makeWaves, TILE } from './waves';
import { atTimes, numAtTimes, LIGHT_DIR } from './daytime';

// The water, after the sea in the bridge game (apps/web/src/rendering/water there), which is itself a port of
// water-world by Techartist (MIT, LICENSES/water-world.txt). One shader draws both Pangong and the Indus. There is
// one flat sheet and nothing under it is drawn for it. Each pixel of the surface
//  - takes its ripples from the wave field (waves.ts), crisp close by and calming with distance; on the river the
//    whole field is carried along by the current;
//  - bends its line of sight down into the water there (Snell) and follows it to the bed. The bed is lit by the sun
//    through the water (red lost first with depth), with the moving net of focused sunlight on it, pebbles and
//    dark drifts of weed, and the water between it and the eye adds its own colour. So Pangong's turquoise over the
//    pale shallows and its cobalt further out are not painted: they come out of how deep it is. The Indus is the
//    same with silt in it: a jade grey you can't see far into;
//  - adds what the water mirrors, more of it at grazing angles: a clean sky from its own colours, the mountains from
//    a mirrored camera (the lake only, when near), and the sun's (or the moon's) glitter;
//  - and foam on top: wavelets breaking toward the shallows, white water where the river runs quick and thin, and
//    the rings and froth the jeep's wheels throw up.

// ---------- rings where something hit the water: (x, z, time it happened, strength) ----------
const RINGS = 12;
const rings = Array.from({ length: RINGS }, () => new THREE.Vector4(0, 0, -100, 0));
const ringsOn = { value: 0 };
let nextRing = 0, clock = 0;
// how far the evening's glow has come up in the sky
const eve = { value: 0 };
numAtTimes([0, 0.45, 1, 0.8, 0], (v) => { eve.value = v; });
/** Rings spreading on the water, and a patch of froth, where something struck it. */
export function addRipple(x: number, z: number, strength = 1) {
  rings[nextRing].set(x, z, clock, strength);
  nextRing = (nextRing + 1) % RINGS;
}

const VERT = /* glsl */ `
  varying vec3 vW;
  #ifdef RIVER
  attribute vec4 flow; // distance along the river, across it, and the unit tangent (x, z)
  varying vec4 vFlow;
  #endif
  #include <fog_pars_vertex>
  void main() {
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vW = wp.xyz;
    #ifdef RIVER
    vFlow = flow;
    #endif
    vec4 mvPosition = viewMatrix * wp;
    gl_Position = projectionMatrix * mvPosition;
    #include <fog_vertex>
  }`;

const FRAG = /* glsl */ `
  uniform float uTime, uMirror, uHaze, uRingOn, uEve;
  uniform vec3 uSun, uSunCol, uSkyFill, uAbsorb, uScatter, uBed, uSky, uHorizon, uShore, uGlint;
  uniform sampler2D tNoise, tWaves, tCaust, tDepth, tRefl;
  uniform vec4 uDepthBox;
  uniform mat4 uReflMat;
  uniform vec4 uRing[${RINGS}];
  varying vec3 vW;
  #include <fog_pars_fragment>
  vec4 waveAt(vec2 p) { return texture2D(tWaves, p / ${TILE.toFixed(1)}); }
  #ifdef RIVER
  varying vec4 vFlow;
  uniform highp sampler2D tHeight;
  uniform vec4 uGrid;
  ${GROUND_H_GLSL}
  float depthAt(vec2 p) { return vW.y - groundH(p); }
  #else
  float depthAt(vec2 p) { return texture2D(tDepth, (p - uDepthBox.xy) * uDepthBox.zw).r; }
  #endif

  vec2 ringSlope(vec2 p) {
    vec2 s = vec2(0.0);
    for (int i = 0; i < ${RINGS}; i++) {
      float age = uTime - uRing[i].z;
      if (age < 0.0 || age > 6.0 || uRing[i].w <= 0.0) continue;
      vec2 d = p - uRing[i].xy;
      float r = length(d) + 1e-4, front = 1.05 * age + 0.2, k = (r - front) / (0.3 + 0.22 * age);
      s += (d / r) * cos((r - front) * 9.0) * exp(-k * k - age * 0.75) * uRing[i].w * 0.6;
    }
    return s;
  }
  float ringFoam(vec2 p) {
    float f = 0.0;
    for (int i = 0; i < ${RINGS}; i++) {
      float age = uTime - uRing[i].z;
      if (age < 0.0 || age > 5.0 || uRing[i].w <= 0.0) continue;
      float r = length(p - uRing[i].xy), a = r / (0.5 + 0.3 * age), b = (r - 0.2 - 0.62 * age) / (0.1 + 0.07 * age);
      f += uRing[i].w * (exp(-a * a - age * 0.8) * 1.15 + exp(-b * b - age * 1.5) * 0.9);
    }
    if (f < 0.02) return 0.0;
    f = min(f, 1.0);
    // lace, not a sheet: thin lines of bubbles round open cells, more of them where it is thick
    float n = texture2D(tNoise, p * 0.21).r * 0.55 + texture2D(tNoise, p * 0.74 + 0.3).r * 0.45;
    float lace = 1.0 - smoothstep(0.0, 0.03 + 0.075 * f, abs(n - 0.5));
    return lace * min(1.0, f * 2.0) * 0.75;
  }
  // a clean high-altitude sky for the water to mirror: no cloud shapes, which ripples would only smear into streaks
  vec3 skyIn(vec3 d) {
    vec3 c = mix(uSky, uHorizon, exp(-max(d.y, 0.0) * 4.2));
    float mu = max(dot(d, uSun), 0.0);
    c += uGlint * (0.1 * pow(mu, 6.0) + 0.5 * pow(mu, 48.0));
    // the evening's glow along the horizon under the sun
    float side = 0.5 + 0.5 * dot(normalize(d.xz + 1e-4), normalize(uSunSky.xz));
    return mix(c, uAirSun * 0.95, uEve * side * side * side * exp(-max(d.y, 0.0) * 6.0) * 0.85);
  }

  void main() {
    vec3 P = vW;
    vec3 toCam = cameraPosition - P;
    float dist = length(toCam);
    vec3 V = toCam / dist;
    float dHere = depthAt(P.xz);
    float open = ridgeSun(P + vec3(0.0, 0.5, 0.0)); // out of the mountains' shadow
    vec3 sunIn = uSunCol * open;

    // --- ripples
  #ifdef RIVER
    // the field rides the current, in the river's own frame (along, across), slower by the banks
    vec2 T = normalize(vFlow.zw), B = vec2(-T.y, T.x);
    vec2 fp = vec2(vFlow.x + uTime * 1.9, vFlow.y);
    vec4 w1 = waveAt(fp), w2 = waveAt(mat2(0.83, -0.56, 0.56, 0.83) * (fp + vec2(uTime * 0.5, 0.0)) * 0.41 + 3.7);
    // boils and seams: long lazy bends in the surface, drawn out along the flow
    vec4 boil = texture2D(tNoise, vec2(fp.x * 0.021, fp.y * 0.06));
    vec2 sl = w1.xy * 0.9 + w1.zw * 0.8 + w2.xy * 0.8 + (boil.gb * 2.0 - 1.0) * 0.55;
    vec2 slopeL = (T * sl.x + B * sl.y);
    vec2 slope = slopeL;
    float quick = smoothstep(1.7, 0.25, dHere); // thin water runs quick and broken
    slope *= 0.8 + 0.8 * quick;
  #else
    vec4 w1 = waveAt(P.xz), w2 = waveAt(mat2(0.83, -0.56, 0.56, 0.83) * P.xz * 0.29 + 3.7);
    // patches of calm and of breeze wander over the lake
    float gust = texture2D(tNoise, P.xz / 1400.0 + uTime * vec2(0.0016, 0.0007)).a * 0.7 + texture2D(tNoise, P.xz / 380.0 - uTime * vec2(0.0011, 0.0024)).r * 0.3;
    float breeze = mix(0.65, 1.2, smoothstep(0.38, 0.68, gust));
    vec2 slopeL = (w1.xy + w1.zw * 0.6) * breeze;
    // far off the eye would see the tile repeat: larger waves, turned another way, take over there
    float away = smoothstep(25.0, 140.0, dist);
    vec4 w3 = waveAt(mat2(0.36, 0.93, -0.93, 0.36) * P.xz * 0.113 + 1.9);
    vec2 slope = (w1.xy * (1.0 - 0.75 * away) + w1.zw + w2.xy * 0.7 * (1.0 - 0.35 * away) + w3.xy * 0.8 * away) * breeze;
  #endif
    vec2 rs = vec2(0.0);
    float foam = 0.0;
    if (uRingOn > 0.5 && dist < 90.0) { rs = ringSlope(P.xz); foam = ringFoam(P.xz); }
    slope += rs;

    // --- the bed, seen through the surface: bend the line of sight, find where it lands
    vec2 bend = slopeL * (1.0 - smoothstep(60.0, 220.0, dist)) + rs;
    vec3 Tw = refract(-V, normalize(vec3(-bend.x, 1.0, -bend.y)), 0.75);
    Tw.y = min(Tw.y, -0.3);
    vec2 run = Tw.xz / -Tw.y;
    float d0 = max(dHere, 0.02);
  #ifdef RIVER
    float depth = d0;
    vec2 q = P.xz + run * depth;
  #else
    float depth = max(depthAt(P.xz + run * d0), 0.02);
    vec2 q = P.xz + run * depth;
    depth = max(depthAt(q), 0.02);
  #endif
    float pathView = depth * length(Tw) / -Tw.y;
    vec3 Lw = normalize(-refract(-uSun, vec3(0.0, 1.0, 0.0), 0.75));
    float pathSun = depth / Lw.y;

    float mott = texture2D(tNoise, q * 0.011).r * 0.6 + texture2D(tNoise, q * 0.045).r * 0.4;
    vec3 bed = uBed * (0.84 + 0.28 * mott);
    // pebbles, and ripples drawn in the silt
    if (dist < 60.0) {
      float nearB = 1.0 - smoothstep(20.0, 60.0, dist);
      float peb = texture2D(tNoise, q * 0.35).r * 0.55 + texture2D(tNoise, q * 0.93 + 0.4).r * 0.45;
      bed *= 1.0 + (mix(0.62, 1.22, smoothstep(0.36, 0.64, peb)) - 1.0) * nearB * (1.0 - 0.6 * smoothstep(1.0, 3.5, depth));
    }
  #ifndef RIVER
    // drifts of weed out on the shelf: soft-edged, dark, clear of the beach
    float weed = texture2D(tNoise, q * 0.0045 + 0.31).a * 0.6 + texture2D(tNoise, q * 0.019 + 0.7).r * 0.4 + (mott - 0.5) * 0.12;
    weed = smoothstep(0.53, 0.59, weed) * smoothstep(1.6, 2.8, depth) * (1.0 - smoothstep(10.0, 17.0, depth));
    bed = mix(bed, vec3(0.07, 0.13, 0.085) * (0.8 + 0.5 * mott), weed * 0.72);
  #endif
    float caust = 1.0;
    if (dist < 110.0 && depth < 12.0) {
      vec2 cuv = (q + Lw.xz / Lw.y * depth) / ${TILE.toFixed(1)};
      float focus = abs(log2(max(depth, 0.05) / 2.2));
      float c1 = texture2D(tCaust, cuv, focus * 0.35).r;
      float c2 = texture2D(tCaust, mat2(0.8, -0.6, 0.6, 0.8) * cuv * 0.43 + 0.31, 1.8 + focus * 0.5).r;
      caust = mix(1.0, c1 * mix(1.0, c2, 0.4), 1.2 * mix(0.4, 1.0, smoothstep(0.1, 0.9, depth)) * (1.0 - smoothstep(40.0, 110.0, dist)));
    }
    vec3 light = sunIn * max(Lw.y, 0.0) * caust * exp(-uAbsorb * pathSun) + uSkyFill * exp(-uAbsorb * depth);
    vec3 body = bed * light * ${(1 / Math.PI).toFixed(5)} * exp(-uAbsorb * pathView);
    // the water between the bed and the eye
    body += uScatter * (1.0 - exp(-uHaze * (pathView + pathSun * 0.5) * vec3(0.7, 1.0, 1.25)));

    // --- the surface: ripples too small to see far off still roughen the mirror, so grazing rays meet tilted facets
    vec3 N = normalize(vec3(-slope.x, 1.0, -slope.y));
    float lost = smoothstep(18.0, 200.0, dist);
    float cosV = max(dot(N, V), 0.0);
    cosV = sqrt(cosV * cosV + 0.012 * lost + 0.0009);
    float F = 0.02 + 0.98 * pow(1.0 - min(cosV, 1.0), 5.0);
    vec3 R = reflect(-V, N);
    R.y = abs(R.y) + 0.04 + 0.05 * lost;
    R = normalize(R);
    vec3 refl = skyIn(R);
  #ifdef RIVER
    refl = mix(refl, uShore, (1.0 - smoothstep(0.06, 0.3, R.y)) * 0.6);
  #else
    float land = (1.0 - smoothstep(0.08, 0.2, R.y)) * 0.45;
    vec3 far = mix(refl, uShore, land);
    if (uMirror > 0.001) {
      vec4 rc = uReflMat * vec4(P, 1.0);
      vec2 ruv = rc.xy / rc.w + vec2(slope.x * 0.022, slope.y * 0.075) * (0.2 + 0.8 / (1.0 + dist * 0.035));
      vec4 m = texture2D(tRefl, clamp(ruv, 0.001, 0.999));
      // (the mirror holds only the land, premultiplied; half of it, less far off, as the wind's facets also show the sky above)
      float mk = 0.58 * (1.0 - 0.5 * lost);
      refl = mix(far, refl * (1.0 - m.a * mk) + m.rgb * mk, uMirror);
    } else refl = far;
  #endif
    float sd = max(dot(reflect(-V, N), uSun), 0.0);
    // a tight hot core on each facet close by; far off the facets are too small to see and blur into a sheen
    vec3 glint = uGlint * open * (pow(sd, 700.0) * 26.0 * (1.0 - 0.6 * lost) + pow(sd, 70.0) * 0.5 * lost);

    // --- foam
  #ifdef RIVER
    {
      vec2 fq = vec2(fp.x * 0.05, fp.y * 0.21);
      float str = texture2D(tNoise, fq + slope * 0.03).r * 0.45 + texture2D(tNoise, fq * 3.1 + slope * 0.06 + 0.4).r * 0.3 + texture2D(tNoise, vec2(fp.x * 0.42, fp.y * 0.9) + slope * 0.08).r * 0.25;
      // where it froths stays put (stones below) while the froth itself streams through
      float rapid = smoothstep(0.5, 0.66, texture2D(tNoise, vec2(vFlow.x * 0.006, vFlow.y * 0.012) + 0.2).a);
      float bank = 1.0 - smoothstep(0.05, 0.5, dHere);
      foam = max(foam, smoothstep(0.53, 0.66, str) * (0.05 + 0.8 * rapid + 0.5 * bank) * (1.0 - 0.5 * lost));
    }
  #else
    if (dHere < 0.8) {
      // wavelets breaking toward the shallows, following the real shape of the beach
      float wash = 1.0 - smoothstep(0.03, 0.42, dHere);
      vec2 fr = texture2D(tNoise, P.xz * 0.13 + slope * 0.05).ra;
      float crest = sin(dHere * 22.0 + uTime * 1.7 + (fr.y - 0.5) * 9.0 + slope.y * 6.0);
      float bub = smoothstep(0.5, 0.95, fr.x + 0.24 * crest + 0.2 * texture2D(tNoise, P.xz * 0.7).r);
      foam = max(foam, wash * (0.06 + 0.85 * bub) * (1.0 - 0.7 * lost));
    }
  #endif
    vec3 white = (sunIn * 0.62 + uSkyFill * 0.7) * ${(0.9 / Math.PI).toFixed(5)};
    vec3 col = mix(body * (1.0 - F) + refl * F + glint, white, foam);

    // the edge comes and goes with the wavelets, and leaves the ground behind it dark and wet
    float lap = 0.035 * sin(uTime * 1.3 + P.x * 0.35 + P.z * 0.27) + 0.02 * sin(uTime * 2.1 - P.x * 0.8 + P.z * 0.6);
    float in01 = smoothstep(-0.02, 0.09, dHere + lap);
    float wet = smoothstep(-0.28, -0.04, dHere) * 0.38;
    gl_FragColor = vec4(mix(vec3(0.02, 0.018, 0.015), col, max(in01, 0.0001)), max(in01, wet));
    #include <fog_fragment>
  }`;

const lc = (hex: number, k = 1) => new THREE.Color(hex).multiplyScalar(k);

interface Look { absorb: [number, number, number]; scatter: [number, number, number]; nightScatter: [number, number, number]; haze: number; bed: number }
// Pangong is brackish and very clear: red gone within a few metres, blue carrying far
const PANGONG: Look = { absorb: [0.46, 0.066, 0.028], scatter: [0.003, 0.1, 0.36], nightScatter: [0.002, 0.012, 0.04], haze: 0.095, bed: 0xc9c0a6 };
// the Indus carries glacial silt: a pale jade grey, the bed lost within a metre or two
const INDUS: Look = { absorb: [0.75, 0.42, 0.46], scatter: [0.105, 0.19, 0.172], nightScatter: [0.006, 0.013, 0.018], haze: 0.75, bed: 0xa39a86 };

function waterMaterial(look: Look, defines: Record<string, number>, textures: Record<string, THREE.Texture | null>, box: THREE.Vector4) {
  const mat = new THREE.ShaderMaterial({
    transparent: true,
    fog: true,
    depthWrite: false,
    defines,
    uniforms: THREE.UniformsUtils.merge([
      THREE.UniformsLib.fog,
      {
        uTime: { value: 0 },
        uMirror: { value: 0 },
        uSun: { value: null },
        uSunCol: { value: lc(0xfff0de, 3.4) },
        uSkyFill: { value: lc(0x9fc2ff, 1.25) },
        uAbsorb: { value: new THREE.Vector3(...look.absorb) },
        uScatter: { value: new THREE.Color(...look.scatter) },
        uHaze: { value: look.haze },
        uBed: { value: lc(look.bed) },
        // Ladakh's sky stays a strong blue right down to the ridges, so even the grazing reflection is blue
        uSky: { value: lc(0x2a6cc0) },
        uHorizon: { value: lc(0x82b0d8) },
        uShore: { value: lc(0x7d7064) },
        uGlint: { value: new THREE.Color(1.0, 0.93, 0.82) },
        uReflMat: { value: new THREE.Matrix4() },
      },
    ]),
    vertexShader: VERT,
    fragmentShader: FRAG,
  });
  // (these go in after the merge: UniformsUtils.merge clones what it is given)
  const u = mat.uniforms;
  for (const [k, v] of Object.entries(textures)) u[k] = { value: v };
  u.uSun = { value: LIGHT_DIR };
  u.tNoise = { value: noiseTexture() };
  u.uDepthBox = { value: box };
  u.uGrid = { value: box };
  u.uRing = { value: rings };
  u.uRingOn = ringsOn;
  u.uEve = eve;
  // the evening: gold, then the whole surface takes the burning sky; by moonlight a cold dim light down through the
  // water, the deep blue nearly black
  const sc = u.uScatter.value as THREE.Color, sk = (k: number, r = 1) => new THREE.Color(sc.r * k * r, sc.g * k, sc.b * k);
  atTimes(u.uSunCol.value, [0xffc98c, 3.0], [0xff8a48, 2.2], [0xff7a50, 0.001], [0xaec2ff, 0.34]);
  atTimes(u.uSkyFill.value, [0x9db0e0, 0.95], [0x8c86c0, 0.55], [0x5468a8, 0.3], [0x46598f, 0.16]);
  atTimes(sc, sk(0.72, 1.6), sk(0.34, 3), sk(0.16, 2), new THREE.Color(...look.nightScatter));
  atTimes(u.uSky.value, [0x3a6cb0, 0.8], [0x3e5a9c, 0.55], [0x1e2f62, 0.42], [0x0c1430, 0.5]);
  atTimes(u.uHorizon.value, [0xb8b0b8, 0.8], [0xb898a4, 0.52], [0x6070a0, 0.38], [0x1b2645, 0.55]);
  atTimes(u.uShore.value, [0x86705c, 0.75], [0x6a4c48, 0.45], [0x2a2c40, 0.4], [0x10131c, 0.5]);
  atTimes(u.uGlint.value, [0xffc070, 1.7], [0xff7a34, 2.2], [0xc0563c, 0.25], [0xb4c6ff, 0.1]);
  return mat;
}

/** What the lake mirrors: the scene drawn from a camera stood upside down under the water, at a fraction of the
 *  screen's size, only while the lake is near (water-world's mirror; the clip plane keeps the bed out of it). */
class Mirror {
  readonly rt = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter });
  readonly cam = new THREE.PerspectiveCamera();
  readonly mat = new THREE.Matrix4();
  private planes: THREE.Plane[];
  private a = new THREE.Vector3(); private b = new THREE.Vector3(); private c = new THREE.Vector3();
  private rot = new THREE.Matrix4();
  private bias = new THREE.Matrix4().set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1);
  private size = new THREE.Vector2();
  private keep = new THREE.Color();

  constructor(private level: number, private scale: number) {
    this.planes = [new THREE.Plane(new THREE.Vector3(0, 1, 0), -(level - 0.05))];
  }

  render(renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.PerspectiveCamera, hide: THREE.Object3D[]) {
    renderer.getDrawingBufferSize(this.size);
    const w = Math.max(2, Math.round(this.size.x * this.scale)), h = Math.max(2, Math.round(this.size.y * this.scale));
    if (this.rt.width !== w || this.rt.height !== h) this.rt.setSize(w, h);
    const L = this.level, cam = this.cam;
    this.a.copy(camera.position); this.a.y = 2 * L - this.a.y;
    this.rot.extractRotation(camera.matrixWorld);
    this.b.set(0, 0, -1).applyMatrix4(this.rot).add(camera.position); this.b.y = 2 * L - this.b.y;
    this.c.set(0, 1, 0).applyMatrix4(this.rot); this.c.y = -this.c.y;
    cam.position.copy(this.a); cam.up.copy(this.c); cam.lookAt(this.b);
    cam.fov = camera.fov; cam.aspect = camera.aspect; cam.near = camera.near; cam.far = camera.far;
    cam.updateProjectionMatrix(); cam.updateMatrixWorld();
    this.mat.copy(this.bias).multiply(cam.projectionMatrix).multiply(cam.matrixWorldInverse);

    const vis = hide.map((o) => o.visible);
    for (const o of hide) o.visible = false;
    const prev = renderer.getRenderTarget(), prevA = renderer.getClearAlpha(), sm = renderer.shadowMap.autoUpdate;
    renderer.getClearColor(this.keep);
    renderer.shadowMap.autoUpdate = false;
    const bg = scene.background;
    scene.background = null; // alpha 0 where there is no land: the water fills in its own clean sky there
    renderer.setClearColor(0x000000, 0);
    renderer.clippingPlanes = this.planes;
    renderer.setRenderTarget(this.rt);
    renderer.clear();
    renderer.render(scene, cam);
    scene.background = bg;
    renderer.clippingPlanes = [];
    renderer.shadowMap.autoUpdate = sm;
    renderer.setRenderTarget(prev);
    renderer.setClearColor(this.keep, prevA);
    hide.forEach((o, i) => { o.visible = vis[i]; });
  }
}

export function buildWater(L: Layout, T: Terrain, renderer: THREE.WebGLRenderer, low: boolean) {
  const group = new THREE.Group();

  // Pangong: a grid over the basin, triangles above dry ground dropped
  const waves = makeWaves(renderer, LIGHT_DIR, low);
  const mirror = new Mirror(L.lakeLevel, low ? 1 / 3 : 1 / 2);
  let lake: THREE.ShaderMaterial, river: THREE.ShaderMaterial;
  {
    let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
    for (let i = 0; i < L.lake.n; i++) {
      x0 = Math.min(x0, L.lake.x[i]); x1 = Math.max(x1, L.lake.x[i]);
      z0 = Math.min(z0, L.lake.z[i]); z1 = Math.max(z1, L.lake.z[i]);
    }
    const pad = L.lakeHalfWidth + 60;
    x0 -= pad; z0 -= pad; x1 += pad; z1 += pad;
    const cell = 6;
    const w = Math.ceil((x1 - x0) / cell) + 1, d = Math.ceil((z1 - z0) / cell) + 1;
    const pos: number[] = [], idx: number[] = [];
    const nl = makeNearest();
    const vid = new Int32Array(w * d).fill(-1);
    const depthAt = new Float32Array(w * d);
    for (let j = 0; j < d; j++) for (let i = 0; i < w; i++) {
      const x = x0 + i * cell, z = z0 + j * cell;
      const near = L.lake.nearest(x, z, pad + 20, nl) && nl.d < pad;
      depthAt[j * w + i] = near ? L.lakeLevel - T.heightAt(x, z) : -99;
    }
    // Only what the lake can reach is lake: the road comes in through a hollow behind the shore that lies a little
    // below the water's level but is dry. Fill outward from the middle of the lake and drop the rest.
    const wet = new Uint8Array(w * d), queue: number[] = [];
    for (let i = 0; i < L.lake.n; i++) queue.push(Math.round((L.lake.z[i] - z0) / cell) * w + Math.round((L.lake.x[i] - x0) / cell));
    while (queue.length) {
      const k = queue.pop()!;
      if (wet[k] || depthAt[k] <= 0) continue;
      wet[k] = 1;
      const i = k % w;
      if (i > 0) queue.push(k - 1);
      if (i < w - 1) queue.push(k + 1);
      if (k >= w) queue.push(k - w);
      if (k < w * (d - 1)) queue.push(k + w);
    }
    const shore = (i: number, j: number) => { // within a cell of the lake proper
      for (let b = Math.max(0, j - 1); b <= Math.min(d - 1, j + 1); b++) for (let a = Math.max(0, i - 1); a <= Math.min(w - 1, i + 1); a++) if (wet[b * w + a]) return true;
      return false;
    };
    const vert = (i: number, j: number) => {
      const k = j * w + i;
      if (vid[k] < 0) {
        vid[k] = pos.length / 3;
        pos.push(x0 + i * cell, L.lakeLevel, z0 + j * cell);
      }
      return vid[k];
    };
    // the bed's depth for the shader: the same basin, sampled finer
    const dc = Math.max(3, Math.max(x1 - x0, z1 - z0) / 2048);
    const dw = Math.ceil((x1 - x0) / dc) + 1, dd = Math.ceil((z1 - z0) / dc) + 1;
    const dData = new Uint16Array(dw * dd);
    for (let j = 0; j < dd; j++) for (let i = 0; i < dw; i++) {
      const x = x0 + i * dc, z = z0 + j * dc;
      dData[j * dw + i] = THREE.DataUtils.toHalfFloat(Math.max(-4, Math.min(60, L.lakeLevel - T.heightAt(x, z))));
    }
    const depthTex = new THREE.DataTexture(dData, dw, dd, THREE.RedFormat, THREE.HalfFloatType);
    depthTex.magFilter = depthTex.minFilter = THREE.LinearFilter;
    depthTex.needsUpdate = true;
    // (texel centres: uv = (p - origin) / extent, with half a texel either side)
    const box = new THREE.Vector4(x0 - dc / 2, z0 - dc / 2, 1 / (dw * dc), 1 / (dd * dc));
    const mat = (lake = waterMaterial(PANGONG, {}, { tWaves: waves.tex, tCaust: waves.caust, tDepth: depthTex, tRefl: mirror.rt.texture }, box));
    for (let j = 0; j < d - 1; j++) for (let i = 0; i < w - 1; i++) {
      const ks = [j * w + i, (j + 1) * w + i, (j + 1) * w + i + 1, j * w + i + 1];
      if (Math.max(...ks.map((k) => depthAt[k])) < -0.4 || !(shore(i, j) || shore(i + 1, j + 1))) continue;
      const [a, b, c, e] = [vert(i, j), vert(i, j + 1), vert(i + 1, j + 1), vert(i + 1, j)];
      idx.push(a, b, e, b, c, e);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setIndex(idx);
    geo.computeBoundingSphere();
    const m = new THREE.Mesh(geo, mat);
    m.renderOrder = 2;
    group.add(m);
  }

  // Indus: a ribbon along the river line; the shader finds the bed (and so the water's edge) from the terrain
  {
    const mat = (river = waterMaterial(INDUS, { RIVER: 1 }, {
      tWaves: waves.tex, tCaust: waves.caust, tHeight: T.heightTex, tPatch: T.patchTex, tPatchH: T.patchHTex,
    }, new THREE.Vector4(T.x0, T.z0, T.nx, T.nz)));
    const R = L.river;
    const across = [-15, -8, 0, 8, 15];
    const pos: number[] = [], fl: number[] = [], idx: number[] = [];
    const step = 4;
    let rows = 0;
    const pt = [0, 0, 0, 0, 0];
    for (let s = 0; s <= R.length; s += step) {
      R.at(s, pt);
      for (const a of across) {
        pos.push(pt[0] - pt[4] * a, pt[1] - 0.7, pt[2] + pt[3] * a);
        fl.push(s, a, pt[3], pt[4]);
      }
      rows++;
    }
    const W = across.length;
    for (let r = 0; r < rows - 1; r++) for (let c = 0; c < W - 1; c++) {
      const a = r * W + c, b = (r + 1) * W + c;
      idx.push(a, a + 1, b, b, a + 1, b + 1); // facing up
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('flow', new THREE.Float32BufferAttribute(fl, 4));
    geo.setIndex(idx);
    geo.computeBoundingSphere();
    const m = new THREE.Mesh(geo, mat);
    m.renderOrder = 2;
    group.add(m);
  }

  // On the low tier the mirror is redrawn every other frame, which halves what it costs (waves.ts does the same with
  // the net of sunlight). It is skipped while the lake is off screen.
  let frame = 0;
  const lakeMesh = group.children[0] as THREE.Mesh;
  const frustum = new THREE.Frustum(), pv = new THREE.Matrix4(), sphere = new THREE.Sphere();
  return {
    group,
    update(t: number) {
      frame++;
      clock = t;
      ringsOn.value = rings.some((r) => r.w > 0 && t - r.z < 6) ? 1 : 0;
      lake.uniforms.uTime.value = river.uniforms.uTime.value = t;
      waves.update(t);
    },
    /** draw what the lake mirrors (call before the frame is drawn); k: how much of the mirror to use (0 off) */
    mirror(scene: THREE.Scene, camera: THREE.PerspectiveCamera, hide: THREE.Object3D[], k: number, force = false) {
      lake.uniforms.uMirror.value = k;
      if (k <= 0) return;
      if (!force) {
        if (low && frame % 2 === 0) return;
        pv.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
        frustum.setFromProjectionMatrix(pv);
        if (!frustum.intersectsSphere(sphere.copy(lakeMesh.geometry.boundingSphere!))) return;
      }
      hide.push(group);
      mirror.render(renderer, scene, camera, hide);
      lake.uniforms.uReflMat.value.copy(mirror.mat);
    },
  };
}
