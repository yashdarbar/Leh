import * as THREE from 'three';
import type { Layout } from './layout';
import type { Terrain } from './terrain';
import { SUN_DIR } from './terrain';
import { makeNearest } from './polyline';
import { noiseTexture } from './noisetex';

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
      uniform float uTime, uDepthScale, uFlow;
      uniform vec3 uSun, uShallow, uMid, uDeep, uSky, uHorizon, uShore;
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
        base *= 1.0 + 0.15 * max(dot(n, uSun), 0.0);

        vec3 r = reflect(-v, n);
        r.y = abs(r.y);
        vec3 refl = mix(uHorizon, uSky, smoothstep(0.0, 0.45, r.y));
        // low down, the far shore's mountains are what's mirrored, not the sky
        refl = mix(refl, uShore, (1.0 - smoothstep(0.015, 0.11, r.y)) * 0.75);
        float fres = 0.02 + 0.98 * pow(1.0 - max(dot(n, v), 0.0), 5.0);
        vec3 col = mix(base, refl, clamp(fres, 0.0, 0.7));
        // sun glitter: a tight hot core that blooms, and a broad sheen
        float sd = max(dot(r, uSun), 0.0);
        col += vec3(1.0, 0.93, 0.82) * (pow(sd, 900.0) * 40.0 + pow(sd, 90.0) * 0.8 + pow(sd, 12.0) * 0.06);
        // a pale lip of froth and wet stones right at the shore
        col = mix(col, vec3(0.86, 0.9, 0.88), (1.0 - smoothstep(0.0, 0.12, vDepth)) * 0.35);
        float alpha = smoothstep(-0.05, 0.6, vDepth) * mix(0.8, 0.98, smoothstep(0.0, 3.0, vDepth));
        gl_FragColor = vec4(col, alpha);
        #include <fog_fragment>
      }`,
  });
}

export function buildWater(L: Layout, T: Terrain) {
  const group = new THREE.Group();
  const mats: THREE.ShaderMaterial[] = [];

  // Pangong: a grid over the basin, triangles above dry ground dropped
  {
    // Pangong's colours from the photos: aqua over the pale shallows, a strong turquoise-blue, then deep cobalt
    const mat = waterMaterial(0x45d0c4, 0x1690c2, 0x0f4a9a, 12, 0);
    mats.push(mat);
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

  // Indus: a ribbon along the river line, silty grey-green
  {
    const mat = waterMaterial(0xa8bfae, 0x6f938a, 0x4f6f6c, 2.6, 1);
    mats.push(mat);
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

  return {
    group,
    update(t: number) { for (const m of mats) m.uniforms.uTime.value = t; },
  };
}
