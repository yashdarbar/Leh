import * as THREE from 'three';
import { mulberry32 } from './noise';

// Pangong's ripples as one tileable field, after water-world by Techartist (MIT, LICENSES/water-world.txt,
// src/waves.js there): a sum of travelling sine waves with whole wave numbers on an 8-unit tile, each moving at the
// speed real water waves of that length move (omega² = g k tanh(k d)). Two bands are kept apart: long (1.2–6 units,
// which lens the sun onto the bed) and short (0.25–1.2, the glitter, only drawn close by).
//   tex    RGBA16F: rg = long slopes (dh/dx, dh/dz), ba = short slopes; mipmapped, repeating
//   caust  sunlight gathered on a bed 2.6 units down under the tile (mean 1): a fine grid of the surface is pushed
//          along its refracted sun rays and the squeezed cells add up (brightness = area before / area after)

export const TILE = 8;
const G = 9.81, NL = 10, NS = 14, NW = NL + NS;

export function makeWaves(renderer: THREE.WebGLRenderer, sunDir: THREE.Vector3, low: boolean) {
  const rnd = mulberry32(11), k0 = (2 * Math.PI) / TILE, used = new Set<string>();
  const list: { kx: number; kz: number; amp: number; omega: number; phase: number }[] = [];
  const WIND = 0.55, SPREAD = 1.15; // radians: the breeze blows toward +x and a little toward +z
  const add = (lo: number, hi: number, slope: number) => {
    for (let tries = 0; tries < 400; tries++) {
      const mag = lo + (hi - lo) * rnd();
      const th = WIND + (rnd() + rnd() + rnd() - 1.5) * SPREAD + (rnd() < 0.18 ? Math.PI : 0);
      const i = Math.round(mag * Math.cos(th)), j = Math.round(mag * Math.sin(th));
      const key = `${i},${j}`;
      if ((i === 0 && j === 0) || used.has(key) || used.has(`${-i},${-j}`)) continue;
      used.add(key);
      const kx = i * k0, kz = j * k0, k = Math.hypot(kx, kz);
      list.push({ kx, kz, amp: (slope * (0.65 + 0.7 * rnd())) / k, omega: Math.sqrt(G * k * Math.tanh(k * 2.2)), phase: rnd() * Math.PI * 2 });
      return;
    }
  };
  for (let n = 0; n < NL; n++) add(1.4, 6.6, 0.034);
  for (let n = 0; n < NS; n++) add(7, 30, 0.04);
  const uW = list.map((w) => new THREE.Vector4(w.kx, w.kz, w.amp, w.omega));
  const uP = list.map((w) => w.phase);

  // 3 cm texels are about 9 to the shortest ripple; the net of light has finer lines than that
  const S = low ? 256 : 512, CS = 512;
  const rt = (size: number) => new THREE.WebGLRenderTarget(size, size, {
    type: THREE.HalfFloatType, depthBuffer: false, wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping,
    minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: true,
  });

  const waveRT = rt(S);
  waveRT.texture.anisotropy = 4;
  const waveMat = new THREE.ShaderMaterial({
    depthTest: false, depthWrite: false,
    uniforms: { uW: { value: uW }, uP: { value: uP }, uTime: { value: 0 } },
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
    fragmentShader: /* glsl */ `
      precision highp float;
      #define NW ${NW}
      #define NL ${NL}
      uniform vec4 uW[NW]; uniform float uP[NW]; uniform float uTime; varying vec2 vUv;
      void main() {
        vec2 p = vUv * ${TILE.toFixed(1)};
        vec2 gl = vec2(0.0), gs = vec2(0.0);
        for (int i = 0; i < NW; i++) {
          vec4 w = uW[i];
          float c = w.z * cos(dot(w.xy, p) - w.w * uTime + uP[i]);
          if (i < NL) gl += w.xy * c; else gs += w.xy * c;
        }
        gl_FragColor = vec4(gl, gs);
      }`,
  });
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), waveMat);
  quad.frustumCulled = false;
  const quadScene = new THREE.Scene();
  quadScene.add(quad);
  const cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);

  const caustRT = rt(CS);
  const GRID = low ? 256 : 320;
  // The net is drawn as a sun at 50 degrees or more would throw it (the bridge game's noon): from a lower one it is
  // pulled out into long ragged streaks.
  const high = new THREE.Vector3(), aim = () => {
    const y = Math.max(sunDir.y, 0.77), k = Math.sqrt(1 - y * y) / Math.max(1e-4, Math.hypot(sunDir.x, sunDir.z));
    high.set(sunDir.x * k, y, sunDir.z * k);
  };
  const caustMat = new THREE.ShaderMaterial({
    depthTest: false, depthWrite: false, transparent: true, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
    uniforms: { uWaves: { value: waveRT.texture }, uSun: { value: high }, uDepth: { value: 2.6 }, uLod: { value: low ? 0 : 1 } },
    vertexShader: /* glsl */ `
      uniform sampler2D uWaves; uniform vec3 uSun; uniform float uDepth, uLod;
      varying vec2 vOld;
      void main() {
        vec2 uv = position.xy * 1.3 + 0.5;
        vec4 w = textureLod(uWaves, uv, uLod);
        vec2 slope = w.xy + w.zw * 0.35;
        vec3 n = normalize(vec3(-slope.x, 1.0, -slope.y));
        vec3 r = refract(-uSun, n, 0.75), r0 = refract(-uSun, vec3(0.0, 1.0, 0.0), 0.75);
        vec2 pOld = uv * ${TILE.toFixed(1)};
        vec2 pNew = pOld + (r.xz / -r.y - r0.xz / -r0.y) * uDepth;
        vOld = pOld;
        gl_Position = vec4(pNew / ${TILE.toFixed(1)} * 2.0 - 1.0, 0.0, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      precision highp float; varying vec2 vOld;
      void main() {
        vec2 dx = dFdx(vOld), dy = dFdy(vOld);
        float texel = ${(TILE / CS).toFixed(6)};
        float I = abs(dx.x * dy.y - dx.y * dy.x) / (texel * texel);
        gl_FragColor = vec4(vec3(min(I, 24.0)), 1.0);
      }`,
  });
  const grid = new THREE.Mesh(new THREE.PlaneGeometry(1, 1, GRID, GRID), caustMat);
  grid.frustumCulled = false;
  const caustScene = new THREE.Scene();
  caustScene.add(grid);

  let frame = 0;
  const black = new THREE.Color(0, 0, 0), keep = new THREE.Color();
  return {
    tex: waveRT.texture,
    caust: caustRT.texture,
    update(t: number) {
      waveMat.uniforms.uTime.value = t;
      const prev = renderer.getRenderTarget(), prevAlpha = renderer.getClearAlpha();
      renderer.getClearColor(keep);
      renderer.setRenderTarget(waveRT);
      renderer.render(quadScene, cam);
      // the net of light drifts slowly: every other frame is enough
      if (frame++ % 2 === 0) {
        aim();
        renderer.setClearColor(black, 1);
        renderer.setRenderTarget(caustRT);
        renderer.clear();
        renderer.render(caustScene, cam);
      }
      renderer.setRenderTarget(prev);
      renderer.setClearColor(keep, prevAlpha);
    },
  };
}
