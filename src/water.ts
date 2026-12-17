import * as THREE from 'three';
import type { Layout } from './layout';
import type { Terrain } from './terrain';
import { SUN_DIR } from './terrain';
import { makeNearest } from './polyline';
import { noiseTexture } from './noisetex';
import { makeWaves, TILE } from './waves';
import { atNight, numAtNight } from './night';

const lin = (hex: number) => new THREE.Color(hex);

function waterMaterial(shallow: number, mid: number, deep: number, depthScale: number, flow: number) {
  return new THREE.ShaderMaterial({
    transparent: true,
    fog: true,
    depthWrite: false,
    uniforms: THREE.UniformsUtils.merge([
      THREE.UniformsLib.fog,
      {
        uTime: { value: 0 },
        uSun: { value: SUN_DIR.clone() },
        uShallow: { value: lin(shallow) },
        uMid: { value: lin(mid) },
        uDeep: { value: lin(deep) },
        uSky: { value: lin(0x2a6cc0) },
        // Ladakh's sky stays a strong blue right down to the ridges, so even the grazing reflection is blue
        uHorizon: { value: lin(0x82b0d8) },
        uShore: { value: lin(0x7d7064) },
        tNoise: { value: noiseTexture() },
        uDepthScale: { value: depthScale },
        uFlow: { value: flow },
        uGlint: { value: new THREE.Color(1.0, 0.93, 0.82) },
        uBodyK: { value: 1 },
      },
    ]),
    vertexShader: /* glsl */ `
      attribute float depth;
      attribute float flowS;
      varying vec3 vW;
      varying float vDepth;
      varying float vFlow;
      #include <fog_pars_vertex>
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vW = wp.xyz;
        vDepth = depth;
        vFlow = flowS;
        vec4 mvPosition = viewMatrix * wp;
        gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }`,
    fragmentShader: /* glsl */ `
      uniform float uTime, uDepthScale, uFlow, uBodyK;
      uniform vec3 uSun, uShallow, uMid, uDeep, uSky, uHorizon, uShore, uGlint;
      uniform sampler2D tNoise;
      varying vec3 vW;
      varying float vDepth;
      varying float vFlow;
      #include <fog_pars_fragment>
      // the slope of the baked noise, per world unit, for a pattern of the given size
      vec2 slope(vec2 p, float size, vec2 drift) {
        vec4 t = texture2D(tNoise, p / size + drift);
        return vec2(t.g * 2.0 - 1.0, t.b * 2.0 - 1.0) * 32.0 / size;
      }
      void main() {
        vec2 p = vW.xz;
        if (uFlow > 0.5) p = vec2(vFlow - uTime * 2.2, vW.x * 0.3 + vW.z * 0.3) * vec2(1.0, 2.5);
        vec3 v = normalize(cameraPosition - vW);
        float dist = length(cameraPosition - vW);
        float t = uTime;
        // three scales of ripple drifting different ways, the fine ones fading with distance
        vec2 g = slope(p, 47.0, vec2(t * 0.006, t * 0.0021)) * 0.45
               + slope(p, 13.0, vec2(-t * 0.011, t * 0.008)) * 0.11 * (1.0 - smoothstep(250.0, 900.0, dist))
               + slope(p.yx, 3.7, vec2(t * 0.03, -t * 0.021)) * 0.025 * (1.0 - smoothstep(40.0, 160.0, dist));
        vec3 n = normalize(vec3(-g.x, 1.0, -g.y));
        n = normalize(mix(n, vec3(0.0, 1.0, 0.0), smoothstep(300.0, 2500.0, dist) * 0.6));

        float dn = vDepth / uDepthScale;
        vec3 base = mix(uShallow, uMid, smoothstep(0.0, 0.2, dn));
        base = mix(base, uDeep, smoothstep(0.15, 0.75, dn));
        // the water's own colour is lit by the sun and sky like anything else
        base *= (1.0 + 0.15 * max(dot(n, uSun), 0.0)) * uBodyK;

        vec3 r = reflect(-v, n);
        r.y = abs(r.y);
        vec3 refl = mix(uHorizon, uSky, smoothstep(0.0, 0.45, r.y));
        // low down, the far shore's mountains are what's mirrored, not the sky
        refl = mix(refl, uShore, (1.0 - smoothstep(0.015, 0.11, r.y)) * 0.75);
        float fres = 0.02 + 0.98 * pow(1.0 - max(dot(n, v), 0.0), 5.0);
        vec3 col = mix(base, refl, clamp(fres, 0.0, 0.7));
        // sun glitter: a tight hot core that blooms, and a broad sheen
        float sd = max(dot(r, uSun), 0.0);
        col += uGlint * (pow(sd, 900.0) * 40.0 + pow(sd, 90.0) * 0.8 + pow(sd, 12.0) * 0.06);
        // a pale lip of froth and wet stones right at the shore
        col = mix(col, vec3(0.86, 0.9, 0.88) * uBodyK, (1.0 - smoothstep(0.0, 0.12, vDepth)) * 0.35);
        float alpha = smoothstep(-0.05, 0.6, vDepth) * mix(0.8, 0.98, smoothstep(0.0, 3.0, vDepth));
        gl_FragColor = vec4(col, alpha);
        #include <fog_fragment>
      }`,
  });
}


// --- Pangong ------------------------------------------------------------------------------------------------
// After water-world by Techartist (MIT, LICENSES/water-world.txt, src/sea.js there) and spacify's Isles water:
// the lake is one flat sheet and nothing under it is drawn for it. Each pixel of the surface
//  - takes its ripples from the wave field (waves.ts): two lookups of one tile at different sizes and angles, the
//    short waves only close by, the whole of it calmer or rougher in drifting patches where the wind touches;
//  - bends its line of sight down into the water there (Snell) and follows it to the bed, whose depth comes from a
//    texture baked from the terrain. The bed is lit by the sun through the water, red lost first with depth, the
//    net of focused sunlight on it in the shallows, and the water between it and the eye adds its own deep blue.
//    So Pangong's turquoise over the pale shallows and its cobalt further out are not painted: they come out of
//    how deep it is. And the far shallows wobble and magnify the way a real bed does;
//  - adds what the water mirrors, more of it at grazing angles: the real mountains and sky from a mirrored camera
//    (near the lake), or the sky's own colours (further off), and the sun's (or the moon's) glitter.
const LAKE_FRAG = /* glsl */ `
  uniform float uTime, uMirror;
  uniform vec3 uSun, uSunCol, uSkyFill, uAbsorb, uScatter, uBed, uSky, uHorizon, uShore, uGlint;
  uniform sampler2D tNoise, tWaves, tCaust, tDepth, tRefl;
  uniform vec4 uDepthBox;
  uniform mat4 uReflMat;
  varying vec3 vW;
  #include <fog_pars_fragment>
  vec4 waveAt(vec2 p) { return texture2D(tWaves, p / ${TILE.toFixed(1)}); }
  float depthAt(vec2 p) { return texture2D(tDepth, (p - uDepthBox.xy) * uDepthBox.zw).r; }
  void main() {
    vec3 P = vW;
    vec3 toCam = cameraPosition - P;
    float dist = length(toCam);
    vec3 V = toCam / dist;

    // ripples: the tile at two sizes and angles so it never shows its repeat; patches of calm and of breeze
    vec4 w1 = waveAt(P.xz);
    vec4 w2 = waveAt(mat2(0.83, -0.56, 0.56, 0.83) * P.xz * 0.29 + 3.7);
    float nearK = 1.0 - smoothstep(50.0, 220.0, dist);
    vec2 slope = w1.xy + w1.zw * nearK + w2.xy * 0.7;
    float gust = texture2D(tNoise, P.xz / 1400.0 + uTime * vec2(0.0016, 0.0007)).a * 0.7 + texture2D(tNoise, P.xz / 380.0 - uTime * vec2(0.0011, 0.0024)).r * 0.3;
    slope *= mix(0.45, 1.4, smoothstep(0.38, 0.68, gust));
    vec3 N = normalize(vec3(-slope.x, 1.0, -slope.y));

    // the bed, seen through the water: bend the line of sight, find where it lands (two fixed-point steps)
    vec3 Tw = refract(-V, N, 0.75);
    vec2 run = Tw.xz / -Tw.y;
    float dHere = depthAt(P.xz);
    float depth = max(depthAt(P.xz + run * max(dHere, 0.0)), 0.02);
    vec2 q = P.xz + run * depth;
    depth = max(depthAt(q), 0.02);
    float pathView = depth * length(Tw) / -Tw.y;
    vec3 Lw = normalize(-refract(-uSun, vec3(0.0, 1.0, 0.0), 0.75));
    float pathSun = depth / Lw.y;

    // pale silt and pebbles in the shallows, darker patches (weed, mud) further down
    float mott = texture2D(tNoise, q * 0.011).r * 0.6 + texture2D(tNoise, q * 0.045).r * 0.4;
    vec3 bed = uBed * (0.86 + 0.24 * mott);
    bed *= 1.0 - 0.4 * smoothstep(1.5, 6.0, depth) * smoothstep(0.45, 0.62, texture2D(tNoise, q * 0.0035 + 0.3).a);
    float caust = 1.0;
    if (dist < 180.0 && depth < 9.0) {
      vec2 cuv = (q + Lw.xz / Lw.y * depth) / ${TILE.toFixed(1)};
      float focus = abs(log2(max(depth, 0.05) / 2.5));
      float c1 = texture2D(tCaust, cuv, focus * 0.35).r;
      float c2 = texture2D(tCaust, mat2(0.8, -0.6, 0.6, 0.8) * cuv * 0.43 + 0.31, 1.8 + focus * 0.5).r;
      caust = mix(1.0, c1 * mix(1.0, c2, 0.4), smoothstep(0.05, 0.6, depth) * (1.0 - smoothstep(80.0, 180.0, dist)));
      float peb = texture2D(tNoise, q * 0.6).r;
      bed *= 1.0 - 0.18 * smoothstep(0.6, 0.75, peb) * (1.0 - smoothstep(10.0, 40.0, dist));
    }
    vec3 Tsun = exp(-uAbsorb * pathSun), Tview = exp(-uAbsorb * pathView);
    vec3 light = uSunCol * max(Lw.y, 0.0) * caust * Tsun + uSkyFill * exp(-uAbsorb * depth);
    vec3 body = bed * light * ${(1 / Math.PI).toFixed(5)} * Tview;
    // the water between the bed and the eye
    float column = pathView + pathSun * 0.5;
    body += uScatter * (1.0 - exp(-0.12 * column * vec3(0.7, 1.0, 1.25)));

    // the surface: ripples too small to see far off still roughen the mirror
    float lost = smoothstep(18.0, 400.0, dist);
    float cosV = max(dot(N, V), 0.0);
    cosV = sqrt(cosV * cosV + 0.012 * lost + 0.0009);
    float F = 0.02 + 0.98 * pow(1.0 - min(cosV, 1.0), 5.0);
    vec3 R = reflect(-V, N);
    R.y = abs(R.y) + 0.03 * lost;
    R = normalize(R);
    vec3 refl = mix(uHorizon, uSky, smoothstep(0.0, 0.45, R.y));
    refl = mix(refl, uShore, (1.0 - smoothstep(0.015, 0.11, R.y)) * 0.75);
    if (uMirror > 0.001) {
      vec4 rc = uReflMat * vec4(P, 1.0);
      vec2 ruv = rc.xy / rc.w + vec2(slope.x * 0.02, slope.y * 0.07) * (0.25 + 0.75 * nearK);
      vec3 m = texture2D(tRefl, clamp(ruv, 0.002, 0.998)).rgb;
      // far off, the wind's small facets tilt toward the eye and show the blue sky above more than the mirror image
      refl = mix(refl, m, uMirror * (1.0 - 0.45 * lost) * (1.0 - smoothstep(0.985, 0.998, max(abs(ruv.x - 0.5), abs(ruv.y - 0.5)) * 2.0)));
    }
    float sd = max(dot(reflect(-V, N), uSun), 0.0);
    // a tight hot core on each facet close by; far off the facets are too small to see and they blur into a sheen
    vec3 glint = uGlint * (pow(sd, 700.0) * 26.0 * (1.0 - 0.7 * lost) + pow(sd, 60.0) * 0.6 * lost + pow(sd, 10.0) * 0.04);
    vec3 col = body * (1.0 - F) + refl * F + glint;

    // the very edge: a pale lip of wet stones, then the shore itself shows through
    col = mix(col, uBed * (uSunCol * 0.6 + uSkyFill) * 0.3, (1.0 - smoothstep(0.0, 0.1, dHere)) * 0.3);
    float alpha = smoothstep(-0.03, 0.3, dHere);
    gl_FragColor = vec4(col, alpha);
    #include <fog_fragment>
  }`;

const lc = (hex: number, k = 1) => new THREE.Color(hex).multiplyScalar(k);

function lakeMaterial(depthTex: THREE.Texture, box: THREE.Vector4, waves: { tex: THREE.Texture; caust: THREE.Texture }, refl: THREE.Texture) {
  const mat = new THREE.ShaderMaterial({
    transparent: true,
    fog: true,
    depthWrite: false,
    uniforms: THREE.UniformsUtils.merge([
      THREE.UniformsLib.fog,
      {
        uTime: { value: 0 },
        uMirror: { value: 0 },
        uSun: { value: SUN_DIR.clone() },
        uSunCol: { value: lc(0xfff0de, 3.4) },
        uSkyFill: { value: lc(0x9fc2ff, 1.25) },
        // Pangong is brackish and very clear: red gone within a few metres, blue carrying far
        uAbsorb: { value: new THREE.Vector3(0.42, 0.065, 0.028) },
        uScatter: { value: new THREE.Color(0.004, 0.085, 0.3) },
        uBed: { value: lc(0xbcb39c) },
        uSky: { value: lc(0x2a6cc0) },
        uHorizon: { value: lc(0x82b0d8) },
        uShore: { value: lc(0x7d7064) },
        uGlint: { value: new THREE.Color(1.0, 0.93, 0.82) },
        uDepthBox: { value: box },
        uReflMat: { value: new THREE.Matrix4() },
      },
    ]),
    vertexShader: /* glsl */ `
      varying vec3 vW;
      #include <fog_pars_vertex>
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vW = wp.xyz;
        vec4 mvPosition = viewMatrix * wp;
        gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }`,
    fragmentShader: LAKE_FRAG,
  });
  // (textures go in after the merge: UniformsUtils.merge clones textures)
  Object.assign(mat.uniforms, {
    tNoise: { value: noiseTexture() },
    tWaves: { value: waves.tex },
    tCaust: { value: waves.caust },
    tDepth: { value: depthTex },
    tRefl: { value: refl },
  });
  const u = mat.uniforms;
  // by moonlight: a cold dim light down through the water, the deep blue nearly black
  atNight(u.uSunCol.value, 0xaec2ff, 0.34);
  atNight(u.uSkyFill.value, 0x46598f, 0.16);
  atNight(u.uScatter.value, new THREE.Color(0.002, 0.012, 0.04));
  atNight(u.uSky.value, 0x0c1430, 0.5);
  atNight(u.uHorizon.value, 0x1b2645, 0.55);
  atNight(u.uShore.value, 0x10131c, 0.5);
  atNight(u.uGlint.value, 0xb4c6ff, 0.1);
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
    renderer.clippingPlanes = this.planes;
    renderer.setRenderTarget(this.rt);
    renderer.render(scene, cam);
    renderer.clippingPlanes = [];
    renderer.shadowMap.autoUpdate = sm;
    renderer.setRenderTarget(prev);
    renderer.setClearColor(this.keep, prevA);
    hide.forEach((o, i) => { o.visible = vis[i]; });
  }
}

export function buildWater(L: Layout, T: Terrain, renderer: THREE.WebGLRenderer, low: boolean) {
  const group = new THREE.Group();
  const mats: THREE.ShaderMaterial[] = [];

  // Pangong: a grid over the basin, triangles above dry ground dropped
  const waves = makeWaves(renderer, SUN_DIR, low);
  const mirror = new Mirror(L.lakeLevel, low ? 1 / 3 : 1 / 2);
  let lake: THREE.ShaderMaterial;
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
    const pos: number[] = [], dep: number[] = [], idx: number[] = [];
    const nl = makeNearest();
    const vid = new Int32Array(w * d).fill(-1);
    const depthAt = new Float32Array(w * d);
    for (let j = 0; j < d; j++) for (let i = 0; i < w; i++) {
      const x = x0 + i * cell, z = z0 + j * cell;
      const near = L.lake.nearest(x, z, pad + 20, nl) && nl.d < pad;
      depthAt[j * w + i] = near ? L.lakeLevel - T.heightAt(x, z) : -99;
    }
    const vert = (i: number, j: number) => {
      const k = j * w + i;
      if (vid[k] < 0) {
        vid[k] = pos.length / 3;
        pos.push(x0 + i * cell, L.lakeLevel, z0 + j * cell);
        dep.push(depthAt[k]);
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
    const mat = (lake = lakeMaterial(depthTex, box, waves, mirror.rt.texture));
    for (let j = 0; j < d - 1; j++) for (let i = 0; i < w - 1; i++) {
      const ks = [j * w + i, (j + 1) * w + i, (j + 1) * w + i + 1, j * w + i + 1];
      if (Math.max(...ks.map((k) => depthAt[k])) < -0.3) continue;
      const [a, b, c, e] = [vert(i, j), vert(i, j + 1), vert(i + 1, j + 1), vert(i + 1, j)];
      idx.push(a, b, e, b, c, e);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('depth', new THREE.Float32BufferAttribute(dep, 1));
    geo.setAttribute('flowS', new THREE.Float32BufferAttribute(new Float32Array(dep.length), 1));
    geo.setIndex(idx);
    geo.computeBoundingSphere();
    const m = new THREE.Mesh(geo, mat);
    m.renderOrder = 2;
    group.add(m);
  }
  const wakeAt = new THREE.Vector3((L.lake.x[0] + L.lake.x[L.lake.n - 1]) / 2, L.lakeLevel, (L.lake.z[0] + L.lake.z[L.lake.n - 1]) / 2);

  // Indus: a ribbon along the river line, silty grey-green
  {
    const mat = waterMaterial(0xa8bfae, 0x6f938a, 0x4f6f6c, 2.6, 1);
    mats.push(mat);
    const u = mat.uniforms;
    atNight(u.uSky.value, 0x0c1430, 0.5);
    atNight(u.uHorizon.value, 0x1b2645, 0.55);
    atNight(u.uShore.value, 0x10131c, 0.5);
    atNight(u.uGlint.value, 0xb4c6ff, 0.1);
    numAtNight(1, 0.08, (v) => { u.uBodyK.value = v; });
    const R = L.river;
    const across = [-11, -6, -2.5, 0, 2.5, 6, 11];
    const pos: number[] = [], dep: number[] = [], fl: number[] = [], idx: number[] = [];
    const step = 4;
    let rows = 0;
    const pt = [0, 0, 0, 0, 0];
    for (let s = 0; s <= R.length; s += step) {
      R.at(s, pt);
      const y = pt[1] - 0.7;
      for (const a of across) {
        const x = pt[0] - pt[4] * a, z = pt[2] + pt[3] * a;
        pos.push(x, y, z);
        dep.push(y - T.heightAt(x, z));
        fl.push(s);
      }
      rows++;
    }
    const W = across.length;
    for (let r = 0; r < rows - 1; r++) for (let c = 0; c < W - 1; c++) {
      const a = r * W + c, b = (r + 1) * W + c;
      idx.push(a, b, a + 1, b, b + 1, a + 1);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('depth', new THREE.Float32BufferAttribute(dep, 1));
    geo.setAttribute('flowS', new THREE.Float32BufferAttribute(fl, 1));
    geo.setIndex(idx);
    geo.computeBoundingSphere();
    const m = new THREE.Mesh(geo, mat);
    m.renderOrder = 2;
    group.add(m);
  }

  // On the low tier the waves and the mirror take turns, each redrawn every other frame (30 times a second is
  // plenty for both, and it halves what they cost). The mirror is skipped while the lake is off screen.
  let frame = 0;
  const lakeMesh = group.children[0] as THREE.Mesh;
  const frustum = new THREE.Frustum(), pv = new THREE.Matrix4(), sphere = new THREE.Sphere();
  return {
    group,
    update(t: number, camPos: THREE.Vector3) {
      frame++;
      for (const m of mats) m.uniforms.uTime.value = t;
      lake.uniforms.uTime.value = t;
      if (camPos.distanceTo(wakeAt) < 9000 && (!low || frame % 2 === 0)) waves.update(t);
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
