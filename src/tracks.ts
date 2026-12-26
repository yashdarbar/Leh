import * as THREE from 'three';
import type { Layout } from './layout';
import { ROAD_HALF } from './layout';
import type { Terrain } from './terrain';
import type { Colliders } from './colliders';
import { makeNearest } from './polyline';
import { noiseTexture } from './noisetex';
import { mulberry32 } from './noise';

// Jeep tracks: two ruts worn into the ground by everybody who left the road before you. Some cut out a stretch of the
// road and come back to it, some go off up a side valley or to a flat place by a stream bed and end there.

const HALF = 1.45; // half as wide as the strip they are painted on
const STEP = 2.5;

export function buildTracks(L: Layout, T: Terrain, colliders: Colliders) {
  const rnd = mulberry32(909), group = new THREE.Group();
  const nr = makeNearest(), nl = makeNearest(), pt = [0, 0, 0, 0, 0];
  /** may a track go here */
  const open = (x: number, z: number) => T.inBounds(x, z, 30) && T.slopeAt(x, z, T.before) < 0.3 && colliders.free(x, z, 1.6)
    && !L.river.nearest(x, z, 16, nl) && !(L.lake.nearest(x, z, L.lakeHalfWidth + 12, nl) && nl.d < L.lakeHalfWidth + 9)
    && !L.villages.some((v) => Math.hypot(v.x - x, v.z - z) < v.r * 1.5);
  const paths: [number, number][][] = [];
  const detour = (s: number) => {
    const len = 90 + rnd() * 170, side = rnd() < 0.5 ? -1 : 1, far = 11 + rnd() * 26, lean = 0.7 + rnd() * 0.7, w1 = rnd() * 6, path: [number, number][] = [];
    for (let d = 0; d <= len; d += STEP) {
      const t = d / len, off = far * Math.sin(Math.PI * t ** lean) ** 0.8 + 2.2 * Math.sin(d / 17 + w1) * Math.sin(Math.PI * t);
      L.road.at(s + d, pt);
      path.push([pt[0] - pt[4] * side * off, pt[2] + pt[3] * side * off]);
    }
    return path;
  };
  const spur = (s: number) => {
    const side = rnd() < 0.5 ? -1 : 1, len = 70 + rnd() * 190, path: [number, number][] = [];
    L.road.at(s, pt);
    // off at a slant, bending away, wandering
    const go = rnd() < 0.5 ? 1 : -1, base = Math.atan2(pt[3] * go, pt[4] * go), out = Math.atan2(-pt[4] * side, pt[3] * side);
    let a = base + Math.atan2(Math.sin(out - base), Math.cos(out - base)) * 0.2, x = pt[0], z = pt[2];
    const to = base + Math.atan2(Math.sin(out - base), Math.cos(out - base)) * (0.55 + rnd() * 0.5), w = rnd() * 9;
    for (let d = 0; d < len; d += STEP) {
      a += (to + 0.5 * Math.sin(d / 31 + w) - a) * 0.09;
      x += Math.sin(a) * STEP; z += Math.cos(a) * STEP;
      if (!open(x, z)) break;
      path.push([x, z]);
    }
    return path;
  };
  for (let k = 0; k < 150 && paths.length < 46; k++) {
    const s = 60 + rnd() * (L.road.length - 420), round = rnd() < 0.5, path = round ? detour(s) : spur(s);
    if (path.length < 18) continue;
    // (nowhere along it something in the way, nor another leg of the road, nor another track running beside it)
    if (round && !path.every(([x, z], i) => i < 6 || i > path.length - 7 || open(x, z))) continue;
    if (path.some(([x, z], i) => i > 8 && i < path.length - 9 && L.road.nearest(x, z, 20, nr) && nr.d < ROAD_HALF + 1.5)) continue;
    if (paths.some((p) => { const [x, z] = path[path.length >> 1]; return p.some(([a, b]) => Math.hypot(a - x, b - z) < 14); })) continue;
    paths.push(path);
  }

  // (the track up Ser Kangri has taken the place of one: climb.ts)
  for (let i = paths.length; i--;) if (paths[i].some(([x, z]) => T.horn.off(x, z) < 1)) paths.splice(i, 1);
  // (and none goes over the road to Khardung La, or up its steep new sides)
  for (let i = paths.length; i--;) if (paths[i].some(([x, z]) => T.khardung.off(x, z) < 2 || (T.khardung.near(x, z) && T.raised(x, z) > 0.5 && T.slopeAt(x, z) > 0.36))) paths.splice(i, 1);

  // where the road ends: round in a loop, and back
  {
    const end: [number, number][] = [], n = L.road.length;
    L.road.at(n, pt);
    const [ex, , ez, tx, tz] = pt, R = 11.5;
    const wet = (side: number) => { const x = ex + tx * 16 - tz * side * 16, z = ez + tz * 16 + tx * side * 16; return L.lake.nearest(x, z, L.lakeHalfWidth + 40, nl) ? nl.d : 999; };
    const side = wet(1) > wet(-1) ? 1 : -1;
    for (let d = -10; d < 9; d += STEP) end.push([ex + tx * d, ez + tz * d]);
    for (let a = 0; a < Math.PI * 1.55; a += STEP / R) { const f = 9 + Math.sin(a) * R, o = (1 - Math.cos(a)) * R; end.push([ex + tx * f - tz * side * o, ez + tz * f + tx * side * o]); }
    paths.push(end);
  }

  const mat = new THREE.MeshLambertMaterial({ transparent: true, depthWrite: false, vertexColors: true, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -6 });
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.tNoise = { value: noiseTexture() };
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec3 aRut;\nvarying vec3 vRut;\nvarying vec3 vRutW;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvRut = aRut;\nvRutW = position;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform sampler2D tNoise;\nvarying vec3 vRut;\nvarying vec3 vRutW;')
      // vRut: across (m), along (m), how plain it still is
      .replace('#include <color_fragment>', `#include <color_fragment>
{
  float n = texture2D(tNoise, vRutW.xz * 0.045).r, m = texture2D(tNoise, vRutW.xz * 0.31).r;
  float x = abs(vRut.x + (n - 0.5) * 0.3) - 0.79;           // from the middle of a rut
  float rut = 1.0 - smoothstep(0.14, 0.27 + 0.1 * m, abs(x));
  float berm = smoothstep(0.2, 0.3, abs(x)) * (1.0 - smoothstep(0.32, 0.5, abs(x)));
  // the wheels have swept the stones out of the ruts and packed the sand; one side of each lies in its own shade
  diffuseColor.rgb *= mix(mix(0.62, 1.1, smoothstep(-0.2, 0.05, x * sign(vRut.x))), 1.16, berm);
  float worn = smoothstep(0.1, 0.55, vRut.z * (0.5 + 0.9 * n) + (m - 0.5) * 0.35);
  diffuseColor.a = max(rut * 0.8, berm * 0.4) * worn * (1.0 - smoothstep(140.0, 330.0, distance(vRutW, cameraPosition)));
  if (diffuseColor.a < 0.01) discard;
}`);
  };
  mat.customProgramCacheKey = () => 'ruts';
  const across = [-HALF, -HALF / 2, 0, HALF / 2, HALF], W = across.length, cov: number[] = [];
  for (const path of paths) {
    const pos: number[] = [], nor: number[] = [], col: number[] = [], rut: number[] = [], idx: number[] = [], n = path.length;
    path.forEach(([x, z], i) => {
      const [ax, az] = path[Math.max(0, i - 1)], [bx, bz] = path[Math.min(n - 1, i + 1)], l = Math.hypot(bx - ax, bz - az) || 1;
      const tx = (bx - ax) / l, tz = (bz - az) / l;
      for (const a of across) {
        const px = x - tz * a, pz = z + tx * a, gx = T.heightAt(px + 1.5, pz) - T.heightAt(px - 1.5, pz), gz = T.heightAt(px, pz + 1.5) - T.heightAt(px, pz - 1.5), nl = Math.hypot(gx, 3, gz);
        pos.push(px, T.heightAt(px, pz) + 0.02, pz);
        nor.push(-gx / nl, 3 / nl, -gz / nl);
        T.skin(px, pz, col, cov);
        rut.push(a, i * STEP, Math.min(1, (n - 1 - i) / 14 + (L.road.nearest(px, pz, 12, nr) ? 0.9 : 0)));
      }
      if (i < n - 1) for (let k = 0; k < W - 1; k++) { const a = i * W + k, b = a + W; idx.push(a, a + 1, b, b, a + 1, b + 1); }
    });
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    geo.setAttribute('aRut', new THREE.Float32BufferAttribute(rut, 3));
    geo.setIndex(idx);
    const m = new THREE.Mesh(geo, mat);
    m.renderOrder = -2;
    m.receiveShadow = true;
    m.matrixAutoUpdate = false;
    group.add(m);
  }
  return { group, paths };
}
