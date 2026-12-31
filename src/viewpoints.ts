import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { Layout } from './layout';
import { ROAD_HALF } from './layout';
import type { Terrain } from './terrain';
import type { Colliders } from './colliders';
import type { Scatter } from './scatter';
import { boardPicture } from './kit';
import { GRIT_M } from './tar';
import { ROAD_LIFT } from './road';
import { makeNearest } from './polyline';
import { noiseTexture } from './noisetex';
import { mulberry32 } from './noise';

// Where to pull over: a gravel lay-by at the best view near each place, with a row of whitewashed stones along its
// outer edge and a small sign. Stop there and the logbook has it.

/** each: its name, where it is (real km from Leh; below 0 on the road to Khardung La), and on which side of the road (-1: the
 *  left as you drive towards Pangong) */
const SPOTS: [string, number, number][] = [
  ['Indus Valley', 5.7, -1], ['Shey Palace', 11.5, -1], ['Thiksey Monastery', 23, -1], ['The Indus at Karu', 33.3, -1], ['Sakti Valley', 48.6, 1],
  ['The Climb to Chang La', 58.8, 1], ['Durbuk Valley', 85.3, 1], ['Tangtse Valley', 101.8, -1], ['First Sight of the Lake', 126.5, -1], ['The Lake Shore', 135.9, -1],
  ['Leh from Khardung La', -26.05, 1],
];
const LONG = 15, WIDE = 6.6; // m: half its length, and how far it reaches out beside the road
const INNER = ROAD_HALF + 0.05;
const FAR = 430; // m: how far off they are drawn (the gravel has faded out by then)

export interface View { name: string; s: number; side: number; /** the middle of it */ x: number; z: number }

/** how far out from the road's middle the gravel goes, `a` metres along from the middle of the lay-by */
const outer = (a: number) => INNER + WIDE * (1 - THREE.MathUtils.smoothstep(Math.abs(a), LONG * 0.42, LONG));

export class Viewpoints {
  readonly views: View[];
  readonly group = new THREE.Group();
  private near = makeNearest();
  private parts: { view: View; reach: number; mesh: THREE.Object3D }[] = [];
  /** the one you have stopped at */
  private here: View | null = null;

  constructor(private L: Layout) {
    const view = (name: string, s: number, side: number): View => {
      const [x, , z, tx, tz] = L.roads.at(s), off = INNER + WIDE / 2;
      return { name, s, side, x: x - tz * side * off, z: z + tx * side * off };
    };
    // (and those on the branches)
    this.views = [...SPOTS.map(([name, km, side]) => view(name, L.sKm(km), side)), view('The Indus Narrows', L.upshi.branch.road.start + L.upshi.view, 1), view('Above the Indus Bridge', L.hemis.branch.road.start + L.hemis.view, -1),
      view('High above Spangmik', L.trail.branch.road.start + L.trail.view, 1)];
  }

  /** the lay-by that something of this size (r) stands in, or its edge */
  at(x: number, z: number, r = 0): View | null {
    for (const v of this.views) {
      if (Math.abs(v.x - x) > LONG + 6 + r || Math.abs(v.z - z) > LONG + 6 + r) continue;
      const n = this.near;
      if (!this.L.roads.nearest(x, z, 24, n) || n.side !== v.side) continue;
      const a = n.s - v.s;
      if (Math.abs(a) < LONG + r && n.d < outer(Math.max(0, Math.abs(a) - r)) + r) return v;
    }
    return null;
  }

  /** once everything else stands: the gravel, the stones and the signs */
  build(T: Terrain, colliders: Colliders, scatter: Scatter, grit: THREE.Texture, low: boolean) {
    // (all that is dealt out by chance has its place now)
    colliders.settle();
    T.dealt();
    // the stones and bushes that would lie here have been left out (scatter.ts); then they can't be bumped into either
    const left = new Set(scatter.left.map((p) => `${p.x}:${p.z}`));
    colliders.drop((c) => left.has(`${c.x}:${c.z}`));
    T.clearGrowth(this.views, LONG + 8, (x, z) => this.at(x, z, 5.5) !== null);
    const gravel = this.gravel(grit), white = new THREE.MeshLambertMaterial({ vertexColors: true });
    this.views.forEach((v, k) => {
      const stones = this.stones(v, T, colliders, white, mulberry32(4100 + k)), sign = this.sign(v, T, colliders);
      for (const m of [stones, sign]) { m.castShadow = !low; m.receiveShadow = true; }
      for (const [mesh, reach] of [[this.ground(v, T, gravel), FAR], [stones, FAR], [sign, 300]] as const) { this.group.add(mesh); this.parts.push({ view: v, reach, mesh }); }
    });
    for (const m of this.group.children) { m.updateMatrix(); m.matrixAutoUpdate = false; }
  }

  /** only what is near enough to be seen is drawn (`visible` belongs to hidden.ts) */
  update(eye: THREE.Vector3) {
    for (const { view, reach, mesh } of this.parts) mesh.layers.mask = Math.hypot(view.x - eye.x, view.z - eye.z) < reach ? 1 : 0;
  }

  /** the one this place is at or right beside */
  beside(x: number, z: number) { return this.views.find((v) => Math.hypot(v.x - x, v.z - z) < 30) ?? null; }

  /** The one the jeep has just come to a stop at (told once each time it stops there). */
  stopped(x: number, z: number, speed: number): View | null {
    if (this.here && Math.hypot(this.here.x - x, this.here.z - z) > 40) this.here = null;
    if (speed > 0.6 || this.here) return null;
    const v = this.at(x, z, 1);
    // (off the road, with the wheels of one side on the gravel at least)
    return v && this.near.d > ROAD_HALF - 0.9 ? (this.here = v) : null;
  }

  private point(v: View, a: number, off: number, out: number[]) {
    const p = this.L.roads.at(v.s + a, out), [x, y, z, tx, tz] = p;
    out[0] = x - tz * v.side * off; out[1] = y; out[2] = z + tx * v.side * off;
    return out;
  }

  /** gravel laid over the ground, from under the tar's worn edge outwards */
  private ground(v: View, T: Terrain, mat: THREE.Material) {
    const pos: number[] = [], nor: number[] = [], col: number[] = [], lay: number[] = [], idx: number[] = [], cov: number[] = [], p = [0, 0, 0, 0, 0];
    // (on a rough trail in smaller pieces, as it lies round a bend there, and from further in, as that one's edge is worn more: road.ts)
    const rough = this.L.roads.on(v.s)?.rough, across = rough ? Array.from({ length: 23 }, (_, k) => -0.95 + k * 0.39) : [0, 0.4, 0.85, 1.5, 2.4, 3.4, 4.4, 5.4, 6.4, 7.6];
    const W = across.length, STEP = rough ? 0.5 : 1.5, rows = Math.round((2 * LONG) / STEP) + 1;
    for (let i = 0; i < rows; i++) for (let k = 0; k < W; k++) {
      const a = -LONG + i * STEP, off = INNER + across[k];
      this.point(v, a, off, p);
      const [x, y, z] = p;
      // (over the shoulder, which slopes down from the road until it is under the ground: road.ts)
      const slope = off < ROAD_HALF + 1.7 ? y + ROAD_LIFT - 0.015 - Math.max(0, off - ROAD_HALF - 0.45) * 0.367 : -1e9;
      const gx = T.heightAt(x + 1, z) - T.heightAt(x - 1, z), gz = T.heightAt(x, z + 1) - T.heightAt(x, z - 1), l = Math.hypot(gx, 2, gz);
      const h = rough ? Math.max(...[[0, 0], [0.35, 0], [-0.35, 0], [0, 0.35], [0, -0.35]].map(([u, w]) => T.heightAt(x + u, z + w))) : T.heightAt(x, z);
      pos.push(x, Math.max(slope, h) + 0.02, z);
      nor.push(-gx / l, 2 / l, -gz / l);
      T.skin(x, z, col, cov);
      lay.push(a, off, outer(a));
      if (i < rows - 1 && k < W - 1) { const q = i * W + k, b = q + W; idx.push(...(v.side > 0 ? [q, q + 1, b, b, q + 1, b + 1] : [q, b, q + 1, b, b + 1, q + 1])); }
    }
    const g = new THREE.BufferGeometry();
    for (const [n, a] of [['position', pos], ['normal', nor], ['color', col], ['aLay', lay]] as const) g.setAttribute(n, new THREE.Float32BufferAttribute(a, 3));
    g.setIndex(idx);
    const m = new THREE.Mesh(g, mat);
    m.renderOrder = -2; // (before the tar's edge)
    m.receiveShadow = true;
    return m;
  }

  private gravel(grit: THREE.Texture) {
    const mat = new THREE.MeshLambertMaterial({ transparent: true, depthWrite: false, vertexColors: true, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -6 });
    mat.onBeforeCompile = (sh) => {
      sh.uniforms.tNoise = { value: noiseTexture() };
      sh.uniforms.tGrit = { value: grit };
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', '#include <common>\nattribute vec3 aLay;\nvarying vec3 vLay;\nvarying vec3 vLayW;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvLay = aLay;\nvLayW = position;');
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', '#include <common>\nuniform sampler2D tNoise, tGrit;\nvarying vec3 vLay;\nvarying vec3 vLayW;\nvec2 layLean = vec2(0.0);')
        // vLay: along (m), out from the road's middle (m), and how far out the gravel goes there
        .replace('#include <color_fragment>', `#include <color_fragment>
{
  vec2 P = vLayW.xz;
  float n1 = texture2D(tNoise, P * 0.09).r, n2 = texture2D(tNoise, P * 0.37).r, n3 = texture2D(tNoise, P * 1.3).r;
  vec4 grit = texture2D(tGrit, P / ${GRIT_M.toFixed(1)});
  float e = vLay.z - vLay.y + (n1 - 0.5) * 1.7 + (n2 - 0.5) * 0.9 + (n3 - 0.5) * 0.4;
  // the way in, along past the stones, and out again, packed by the wheels
  float t = smoothstep(0.92, 0.2, abs(vLay.x) / ${LONG.toFixed(1)}), x = vLay.y - mix(${(ROAD_HALF - 1).toFixed(1)}, ${(INNER + 3.1).toFixed(1)}, t) + (n1 - 0.5) * 0.8;
  float q = (abs(x) - 0.79) / 0.3, track = exp(-q * q) * smoothstep(0.75, 0.35, n2);
  vec3 gc = diffuseColor.rgb;
  vec3 c = mix(gc, vec3(dot(gc, vec3(0.34))) * vec3(1.05, 1.0, 0.94), 0.55) * (0.78 + 0.36 * n2 + 0.36 * n3);
  c = mix(c, gc * (0.72 + 0.3 * n3), track * 0.75);
  float many = mix(0.62, 0.2, track), stone = smoothstep(1.0 - many, 1.0 - many + 0.03, grit.b);
  c = mix(c, mix(gc, vec3(0.36, 0.34, 0.315), 0.6) * (0.62 + 1.1 * grit.a), stone);
  diffuseColor.rgb = c;
  float near = distance(vLayW, cameraPosition);
  layLean = (grit.rg * 2.0 - 1.0) * stone * 0.8 * (1.0 - smoothstep(25.0, 70.0, near));
  diffuseColor.a = smoothstep(-0.12, 0.45, e) * (0.86 + 0.14 * stone) * (1.0 - smoothstep(220.0, 420.0, near));
  if (diffuseColor.a < 0.01) discard;
}`)
        .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\nnormal = normalize(normal - mat3(viewMatrix) * vec3(layLean.x, 0.0, layLean.y));');
    };
    mat.customProgramCacheKey = () => 'layby';
    return mat;
  }

  /** whitewashed stones in a row along the outer edge, dusty at the foot */
  private stones(v: View, T: Terrain, colliders: Colliders, mat: THREE.Material, rnd: () => number) {
    const all: THREE.BufferGeometry[] = [], p = [0, 0, 0, 0, 0], q = new THREE.Vector3(), chalk = new THREE.Color(0xd9d5ca), dust = new THREE.Color(), c = new THREE.Color();
    for (let a = -LONG * 0.62; a <= LONG * 0.62; a += 2.1) {
      if (rnd() < 0.08) continue; // (one or two have rolled away)
      this.point(v, a + (rnd() - 0.5) * 0.5, outer(a) + 0.15 + (rnd() - 0.5) * 0.35, p);
      const [x, , z] = p, r = 0.25 + rnd() * 0.1, y = T.heightAt(x, z), geo = new THREE.IcosahedronGeometry(1, 1), at = geo.attributes.position, col: number[] = [];
      const wide = 0.85 + rnd() * 0.4, tall = 0.7 + rnd() * 0.25, turn = rnd() * 6.28, cs = Math.cos(turn), sn = Math.sin(turn), w = [0, 0, 0, 0].map(() => rnd() * 6.28), earth: number[] = [];
      T.skin(x, z, earth, []);
      dust.setRGB(earth[0], earth[1], earth[2]);
      for (let i = 0; i < at.count; i++) {
        q.fromBufferAttribute(at, i);
        // (lumpy: the same for every corner at the same place, so that it stays closed)
        const f = 1 + 0.13 * Math.sin(q.x * 2.9 + w[0]) * Math.cos(q.z * 2.3 + w[1]) + 0.1 * Math.sin(q.y * 3.7 + q.x * 2.1 + w[2]), up = q.y;
        q.multiplyScalar(f * r); q.x *= wide; q.y *= tall;
        at.setXYZ(i, x + q.x * cs - q.z * sn, y + r * tall * 0.55 + q.y, z + q.x * sn + q.z * cs);
        c.copy(chalk).lerp(dust, 0.75 * (1 - THREE.MathUtils.smoothstep(up, -0.55, 0.15)) + 0.1 * rnd()).multiplyScalar(0.62 + 0.38 * THREE.MathUtils.smoothstep(up, -0.5, 0.4));
        col.push(c.r, c.g, c.b);
      }
      geo.deleteAttribute('uv');
      geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
      geo.computeVertexNormals();
      all.push(geo);
      colliders.add(x, z, r * 0.9);
      colliders.seats.add(x, y + r * tall * 1.5, z);
    }
    return new THREE.Mesh(mergeGeometries(all), mat);
  }

  /** a small brown board on two posts at the near end, to be read from both sides */
  private sign(v: View, T: Terrain, colliders: Colliders) {
    const p = [0, 0, 0, 0, 0], words = v.name.toUpperCase(), from = v.s < 0 ? 1 : -1; // (the end nearest Leh)
    this.point(v, from * LONG * 0.86, INNER + 3, p);
    const m = brownBoard([{ text: 'VIEWPOINT', size: 40, color: '#e9c46a' }, { text: words, size: Math.min(72, Math.round(700 / words.length)), color: '#f4efe2' }]);
    m.position.set(p[0], T.heightAt(p[0], p[2]), p[2]);
    m.rotation.y = Math.atan2(from * p[3], from * p[4]) + from * v.side * 0.16; // (it leans a little towards the road)
    colliders.add(p[0], p[2], 0.7);
    return m;
  }
}

/** the board itself: brown, on two posts, the same on both sides */
function brownBoard(lines: Parameters<typeof boardPicture>[0]) {
  const w = 1.7, h = 0.74, up = 1.05, map = boardPicture(lines, '#54351f', w, h);
  const board = new THREE.BoxGeometry(w, h, 0.05).translate(0, up + h / 2, 0), uv = board.attributes.uv, dark = [8 / 512, 0.5];
  for (let i = 0; i < 16; i++) uv.setXY(i, dark[0], dark[1]); // (its rims, and the posts, are of the frame's colour)
  const posts = [-1, 1].map((e) => {
    const g = new THREE.CylinderGeometry(0.035, 0.035, up + h + 0.35, 6).translate(e * (w / 2 + 0.03), (up + h - 0.35) / 2 + 0.03, 0);
    for (let i = 0; i < g.attributes.uv.count; i++) g.attributes.uv.setXY(i, dark[0], dark[1]);
    return g;
  });
  return new THREE.Mesh(mergeGeometries([board, ...posts]), new THREE.MeshLambertMaterial({ map }));
}
