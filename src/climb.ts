import * as THREE from 'three';
import type { Layout } from './layout';
import { ROAD_HALF, toRealAlt } from './layout';
import type { Terrain } from './terrain';
import type { Colliders } from './colliders';
import { TRACK_HALF } from './horn';
import { Flags, mat } from './kit';
import { makeNearest } from './polyline';
import { mulberry32 } from './noise';
import { noiseTexture } from './noisetex';
import { ROAD_LIFT } from './road';
import { brownBoard } from './viewpoints';

// The way up Ser Kangri (horn.ts): gravel along the track and over the flat place on top, whitewashed stones where it
// drops away, a board where it leaves the road, and at the top the summit's mast, its flags and its cairn. Everything
// here is dealt out by a chance of its own, so that nothing else on the map is dealt differently for it.

/** `stone`: puts one down (white: whitewashed) */
export function buildClimb(L: Layout, T: Terrain, colliders: Colliders, low: boolean, flags: Flags, wood: THREE.Material, stone: (m: THREE.Matrix4, white: boolean, shade: number) => void) {
  const { horn } = T, { track, flat, tip } = horn, group = new THREE.Group(), rnd = mulberry32(7117);
  const g = (x: number, z: number) => T.heightAt(x, z), p = [0, 0, 0, 0, 0], nr = makeNearest();
  const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

  // --- the gravel ----------------------------------------------------------------------------------
  {
    const material = gravel(T), step = low ? 3 : 2, pieces = 6;
    const across = low ? [-3.6, -2, -0.8, 0.8, 2, 3.6] : [-3.7, -2.7, -1.7, -0.8, 0, 0.8, 1.7, 2.7, 3.7], W = across.length;
    const strip = () => ({ pos: [] as number[], nor: [] as number[], col: [] as number[], lay: [] as number[], idx: [] as number[] });
    type Strip = ReturnType<typeof strip>;
    // (a point of it; `a`: across, for the ruts; `in_`: how far inside its edge)
    const point = (S: Strip, x: number, z: number, a: number, in_: number) => {
      const gx = g(x + 1, z) - g(x - 1, z), gz = g(x, z + 1) - g(x, z - 1), l = Math.hypot(gx, 2, gz);
      let y = g(x, z);
      if (L.road.nearest(x, z, 12, nr)) {
        // (over the road's shoulder where it leaves it, and never over the tar)
        in_ = Math.min(in_, nr.d - ROAD_HALF + 0.15);
        if (nr.d < ROAD_HALF + 1.7) y = Math.max(y, nr.y + ROAD_LIFT - 0.015 - Math.max(0, nr.d - ROAD_HALF - 0.45) * 0.367);
      }
      S.pos.push(x, y + 0.02, z);
      S.nor.push(-gx / l, 2 / l, -gz / l);
      T.skin(x, z, S.col, []);
      S.lay.push(a, in_);
    };
    const finish = (S: Strip) => {
      const geo = new THREE.BufferGeometry();
      for (const [n, a, size] of [['position', S.pos, 3], ['normal', S.nor, 3], ['color', S.col, 3], ['aLay', S.lay, 2]] as const) geo.setAttribute(n, new THREE.Float32BufferAttribute(a, size));
      geo.setIndex(S.idx);
      const m = new THREE.Mesh(geo, material);
      m.renderOrder = -2; // (before the tar's edge)
      m.receiveShadow = true;
      group.add(m);
    };
    const till = track.length - flat.r + 1.5, rows = Math.ceil(till / step), each = Math.ceil(rows / pieces);
    for (let from = 0; from < rows; from += each) {
      const S = strip(), n = Math.min(each, rows - from);
      for (let r = 0; r <= n; r++) {
        const s = Math.min(till, (from + r) * step);
        track.at(s, p);
        for (const a of across) point(S, p[0] - p[4] * a, p[2] + p[3] * a, a, Math.min(TRACK_HALF - Math.abs(a), (till - s) * 0.6));
        if (r < n) for (let k = 0; k < W - 1; k++) { const q = r * W + k, b = q + W; S.idx.push(q, q + 1, b, b, q + 1, b + 1); }
      }
      finish(S);
    }
    // the flat place: rings round its middle
    const S = strip(), rings = low ? 5 : 8, round = low ? 20 : 36, out = flat.r + 0.6;
    point(S, flat.x, flat.z, 9, out);
    for (let i = 1; i <= rings; i++) for (let k = 0; k < round; k++) {
      const r = (i / rings) * out, a = (k / round) * Math.PI * 2, q = 1 + (i - 1) * round, k1 = (k + 1) % round;
      point(S, flat.x + Math.cos(a) * r, flat.z + Math.sin(a) * r, 9, flat.r - r);
      if (i === 1) S.idx.push(0, q + k1, q + k);
      else S.idx.push(q - round + k, q - round + k1, q + k, q + k, q - round + k1, q + k1);
    }
    finish(S);
  }

  // --- whitewashed stones, on the side where it drops away, and round the flat place's rim ---------------
  const kerb = (x: number, z: number) => {
    const r = 0.27 + rnd() * 0.09, turn = rnd() * 6.28, tall = 0.75 + rnd() * 0.25;
    stone(mat(x, g(x, z) + r * 0.35, z, turn, r * (0.9 + rnd() * 0.35), r * tall, r), true, rnd());
    colliders.add(x, z, r * 0.9);
  };
  for (let s = 26; s < track.length - flat.r - 3; s += 2.9) {
    track.at(s, p);
    const [x, y, z, tx, tz] = p, down = [-1, 1].map((side) => y - g(x - tz * side * 8, z + tx * side * 8));
    const side = down[0] > down[1] ? -1 : 1, a = side * (TRACK_HALF + 0.62 + (rnd() - 0.5) * 0.25), gone = rnd() < 0.1;
    // (not on another leg of it, nor on the road)
    const kx = x - tz * a, kz = z + tx * a;
    if (!gone && Math.max(...down) > 1.6 && horn.off(kx, kz) > 0.4 && !L.road.nearest(kx, kz, ROAD_HALF + 1.5, nr)) kerb(kx, kz);
  }
  const up = Math.atan2(tip.z - flat.z, tip.x - flat.x); // which way the point lies from the flat place
  for (let k = 0, n = Math.round((flat.r * 2 * Math.PI) / 2.2); k < n; k++) {
    const a = (k / n) * Math.PI * 2, r = flat.r - 0.5 + (rnd() - 0.5) * 0.3, x = flat.x + Math.cos(a) * r, z = flat.z + Math.sin(a) * r;
    // (not where the track comes in, nor under the rock face)
    if (Math.cos(a - up) < 0.6 && !(track.nearest(x, z, TRACK_HALF + 1, nr) && nr.s < track.length - 4)) kerb(x, z);
  }

  // --- the board, between the road and the track --------------------------------------------------------
  {
    const s = 22, alt = `${(Math.round(toRealAlt(flat.y) / 10) * 10).toLocaleString('en-IN')} M`;
    track.at(s, p);
    L.road.nearest(p[0], p[2], 40, nr);
    const at = L.road.at(nr.s), x = (p[0] + at[0]) / 2, z = (p[2] + at[2]) / 2;
    const m = brownBoard([{ text: 'TRACK TO', size: 40, color: '#e9c46a' }, { text: 'SER KANGRI', size: 66, color: '#f4efe2' }, { text: `VIEWPOINT · ${alt}`, size: 38, color: '#e9c46a' }]);
    m.position.set(x, g(x, z), z);
    m.rotation.y = Math.atan2(-at[3], -at[4]) - 0.16;
    m.castShadow = !low; m.receiveShadow = true;
    group.add(m);
    colliders.add(x, z, 0.7);
  }

  // --- on top: a mast by the rock face, out of the way, flags up to the rocks, and the cairn under it ------
  {
    const r = flat.r - 2.4, x = flat.x + Math.cos(up) * r, z = flat.z + Math.sin(up) * r, y = g(x, z), high = 6;
    const m = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.11, high + 1, 7), wood);
    m.position.set(x, y + (high - 1) / 2, z);
    m.castShadow = !low;
    group.add(m);
    for (let k = 0; k < 8; k++) {
      const a = up + ((k + 0.5) / 8 - 0.5) * 3.7 + (rnd() - 0.5) * 0.2, far = 6 + rnd() * 5, ex = x + Math.cos(a) * far, ez = z + Math.sin(a) * far;
      flags.string(V(x, y + high - 0.1, z), V(ex, g(ex, ez) + 0.3, ez), 0.04);
    }
    for (let k = 0; k < 26; k++) {
      const tier = Math.floor(k / 9), a = k * 2.4, q = (1.15 - tier * 0.42) * (0.75 + rnd() * 0.4), sc = 0.42 + rnd() * 0.2;
      stone(mat(x + Math.cos(a) * q, y + tier * 0.42, z + Math.sin(a) * q, rnd() * 6.28, sc, sc * 0.9, sc), false, rnd());
    }
    colliders.add(x, z, 1.3);
  }
  for (const m of group.children) { m.updateMatrix(); m.matrixAutoUpdate = false; }
  return group;
}

/** Gravel packed by wheels into two ruts, the snow left lying down the middle and blown in over the edges. */
function gravel(T: Terrain) {
  const m = new THREE.MeshLambertMaterial({ transparent: true, depthWrite: false, vertexColors: true, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -6 });
  m.onBeforeCompile = (sh) => {
    sh.uniforms.tNoise = { value: noiseTexture() };
    sh.uniforms.tRubble = T.rubble;
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec2 aLay;\nvarying vec2 vLay;\nvarying vec3 vLayW;')
      // (further off the ground is drawn coarser, and may stand a little higher than it is)
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvLay = aLay;\nvLayW = position;\ntransformed.y += 0.3 * smoothstep(90.0, 300.0, distance(position, cameraPosition));');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform sampler2D tNoise, tRubble;\nvarying vec2 vLay;\nvarying vec3 vLayW;\nvec2 layLean = vec2(0.0);')
      // vLay: across the track (m; 9: on the flat place), and how far inside its edge (m)
      .replace('#include <color_fragment>', `#include <color_fragment>
{
  vec2 P = vLayW.xz;
  float n1 = texture2D(tNoise, P * 0.09).r, n2 = texture2D(tNoise, P * 0.37).r, n3 = texture2D(tNoise, P * 1.3).r;
  vec4 r = texture2D(tRubble, P / 4.7);
  float x = abs(vLay.x + (n1 - 0.5) * 0.4), q = (x - 0.79) / 0.34, rut = exp(-q * q);
  vec3 gc = diffuseColor.rgb;
  vec3 c = mix(gc, vec3(dot(gc, vec3(0.34))) * vec3(1.05, 1.0, 0.94), 0.5) * (0.72 + 0.3 * n2 + 0.3 * n3);
  c *= mix(0.72 + 0.56 * r.b, 0.8, rut * 0.8);
  diffuseColor.rgb = c;
  float near = distance(vLayW, cameraPosition);
  layLean = (r.rg - 0.5) * 0.9 * (1.0 - 0.7 * rut) * (1.0 - smoothstep(30.0, 90.0, near));
  float e = vLay.y + (n1 - 0.5) * 1.5 + (n2 - 0.5) * 0.9 + (n3 - 0.5) * 0.4;
  // what shows of the snow under it: a strip between the wheels, and drifts here and there
  float left = max((1.0 - smoothstep(0.16, 0.46, x)) * smoothstep(0.34, 0.56, n2 + (n3 - 0.5) * 0.3), 0.8 * smoothstep(0.6, 0.72, n1 + (n2 - 0.5) * 0.4) * (1.0 - rut));
  diffuseColor.a = smoothstep(-0.1, 0.7, e) * (1.0 - 0.85 * left) * (1.0 - smoothstep(500.0, 800.0, near));
  if (diffuseColor.a < 0.01) discard;
}`)
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\nnormal = normalize(normal - mat3(viewMatrix) * vec3(layLean.x, 0.0, layLean.y));');
  };
  m.customProgramCacheKey = () => 'climb';
  return m;
}
