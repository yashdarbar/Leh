import * as THREE from 'three';
import { noiseTexture } from './noisetex';
import type { Layout } from './layout';
import { ROAD_HALF, toRealKm } from './layout';
import type { Terrain } from './terrain';
import type { Colliders } from './colliders';
import type { Viewpoints } from './viewpoints';
import { makeNearest, type Polyline } from './polyline';
import { tarPicture, gritPicture, TAR_M, GRIT_M } from './tar';
import { uPass, uPass2, uPassTime, PASS_GLSL, DRIFT_GLSL, uStall, STALL_GLSL } from './passair';
import { uGust } from './wind';
import { TRAIL_GLSL, TRAIL_LOOK, TRAIL_EDGE, type TrailGround } from './trail';
import type { Lighter } from './lighter';

export const ROAD_LIFT = 0.04;
/** a bridge: how far its deck reaches either side of the road's middle, and how far below it you have to be to be under it (m) */
export const DECK = ROAD_HALF + 1.4, BENEATH = 1.5;

export function* buildRoad(L: Layout, T: Terrain, colliders: Colliders, stops: Viewpoints, low: boolean, lighter: Lighter) {
  const group = new THREE.Group();
  const attrs = (g: THREE.BufferGeometry, list: [string, number[], number][]) => { for (const [k, v, size] of list) g.setAttribute(k, new THREE.Float32BufferAttribute(v, size)); return g; };
  /** where the metres painted along a road begin: on the main line at Leh, on a branch where it leaves (roads.ts) */
  const zeroOf = (R: Polyline) => (R === L.line ? 0 : R.start);
  // Two layers. The shoulders are ground, drawn by the ground's own shader, sloping down until they are under the
  // ground beside the road. The tar lies over them: solid down the middle, its last metre and a half each side eaten
  // away, more or less, so the shoulder shows through.
  const EDGE = ROAD_HALF - 1.35;
  const across = [-ROAD_HALF - 0.5, -EDGE, 0, EDGE, ROAD_HALF + 0.5];
  const beside = [-ROAD_HALF - 1.5, -ROAD_HALF - 0.45, -EDGE + 0.1, EDGE - 0.1, ROAD_HALF + 0.45, ROAD_HALF + 1.5];
  const W = across.length, V = beside.length, nb = makeNearest();
  // the tar has FINE rows to each of the road's own, on a curve through them, so that its lines bend without corners
  const FINE = 3;
  /** what one road is made of: its tar, then its shoulders */
  const shapes = function* (R: Polyline) {
    // of the tar, at each point: where it is (metres off the middle, metres along, and the way the road goes), how worn it
    // is (layout.ts: age, broken, mended, gone to gravel), and its paint (middle, edges, yellow, a line without gaps)
    const pos: number[] = [], nor: number[] = [], at: number[] = [], wear: number[] = [], paint: number[] = [];
    // and how far from the middle of the next road (Roads.other): where one leaves another the two are drawn as one tar, with
    // neither's edge or lines across it. The older one lies on top, a little.
    const meet: number[] = [], young = R !== L.line, AWAY = 40;
    const sPos: number[] = [], sNor: number[] = [], sCol: number[] = [], sCov: number[] = [];
    const rows = R.n, zero = zeroOf(R);
    const way = (i: number) => { const a = Math.max(0, i - 1), b = Math.min(R.n - 1, i + 1); return Math.atan2(R.x[b] - R.x[a], R.z[b] - R.z[a]); };
    const tRows = (rows - 1) * FINE + 1;
    const curve = (v: ArrayLike<number>, i: number, f: number) => {
      const p = v[Math.max(0, i - 1)], a = v[i], b = v[Math.min(rows - 1, i + 1)], q = v[Math.min(rows - 1, i + 2)];
      return a + 0.5 * f * (b - p + f * (2 * p - 5 * a + 4 * b - q + f * (3 * (a - b) + q - p)));
    };
    for (let j = 0; j < tRows; j++) {
      if (j % 32 === 0) yield;
      const i = Math.min(rows - 2, Math.floor(j / FINE)), f = j / FINE - i, d = 0.12;
      const x = curve(R.x, i, f), z = curve(R.z, i, f), y = R.y[i] + (R.y[i + 1] - R.y[i]) * f, s = R.s[i] + (R.s[i + 1] - R.s[i]) * f;
      // (the way it goes: from a little before to a little after, across the joint between two rows)
      const from = f < d && i > 0 ? [i - 1, 1 + f - d] : [i, Math.max(0, f - d)], to = f > 1 - d && i < rows - 2 ? [i + 1, f + d - 1] : [i, Math.min(1, f + d)];
      let tx = curve(R.x, to[0], to[1]) - curve(R.x, from[0], from[1]), tz = curve(R.z, to[0], to[1]) - curve(R.z, from[0], from[1]);
      const tl = Math.hypot(tx, tz) || 1;
      tx /= tl; tz /= tl;
      const i0 = Math.max(0, i - 1), i1 = Math.min(rows - 1, i + 2), grade = (R.y[i1] - R.y[i0]) / (R.s[i1] - R.s[i0] || 1), nl = Math.hypot(1, grade);
      const w = L.surface(s), gone = L.dirt(s);
      // (no overtaking in a bend: its line has no gaps)
      const turn = way(Math.min(rows - 1, i + 5)) - way(Math.max(0, i - 5)), solid = Math.abs(Math.atan2(Math.sin(turn), Math.cos(turn))) > 0.3 ? 1 : 0;
      const near = L.roads.other(R, x, z, AWAY) < 99;
      for (const a of across) {
        const px = x - tz * a, pz = z + tx * a, m = near ? L.roads.other(R, px, pz, AWAY) : 99, am = Math.abs(m);
        meet.push(m, am);
        pos.push(px, (am < 20 && L.roads.nearest(px, pz, 20, nb) ? nb.y - (young ? 0.03 * (1 - THREE.MathUtils.smoothstep(am, ROAD_HALF - 0.3, ROAD_HALF + 0.4)) : 0) : y) + ROAD_LIFT, pz);
        nor.push((-grade * tx) / nl, 1 / nl, (-grade * tz) / nl);
        at.push(a, s - zero, tx, tz);
        wear.push(w.age, w.broken, w.mended, gone);
        paint.push(young ? w.centre * THREE.MathUtils.smoothstep(am, ROAD_HALF - 0.3, ROAD_HALF + 0.9) : w.centre, w.edge, w.yellow, solid);
      }
    }
    for (let i = 0; i < rows; i++) {
      if (i % 32 === 0) yield;
      const i0 = Math.max(0, i - 1), i1 = Math.min(rows - 1, i + 1);
      let tx = R.x[i1] - R.x[i0], tz = R.z[i1] - R.z[i0];
      const tl = Math.hypot(tx, tz) || 1;
      tx /= tl; tz /= tl;
      const grade = (R.y[i1] - R.y[i0]) / tl, nl = Math.hypot(1, grade);
      for (let k = 0; k < V; k++) {
        const a = beside[k], x = R.x[i] - tz * a, z = R.z[i] + tx * a;
        // (no shoulder lies on the other's tar)
        const m = Math.abs(L.roads.other(R, x, z, AWAY)), y = m < 20 && L.roads.nearest(x, z, 20, nb) ? nb.y : R.y[i];
        sPos.push(x, y + ROAD_LIFT - (k === 0 || k === V - 1 ? 0.4 : m < ROAD_HALF + 0.2 ? 0.25 : 0.015), z);
        sNor.push((-grade * tx) / nl, 1 / nl, (-grade * tz) / nl);
        T.skin(x, z, sCol, sCov);
      }
    }
    yield;
    const geo = attrs(new THREE.BufferGeometry(), [['position', pos, 3], ['normal', nor, 3], ['aRoad', at, 4], ['aWear', wear, 4], ['aPaint', paint, 4], ['aMeet', meet, 2]]);
    const sGeo = attrs(new THREE.BufferGeometry(), [['position', sPos, 3], ['normal', sNor, 3], ['color', sCol, 3], ['cover', sCov, 4]]);
    return [geo, sGeo];
  };
  /** the ground beside the road, but for where a bridge carries it */
  const banks = (R: Polyline, r0: number, r1: number, ks: number[]) => {
    const idx: number[] = [];
    for (let r = r0; r < r1; r++) if (!L.roads.bridged(R.s[r]) && !L.roads.bridged(R.s[r + 1])) idx.push(...strip(r, r + 1, V, ks));
    return idx;
  };
  /** the triangles between row r0 and r1, for these strips across a row of w points (but none that lie well `under` another road);
   *  every: only each so many-th row, for a road far off */
  const strip = (r0: number, r1: number, w: number, ks: number[], under?: ArrayLike<number>, every = 1) => {
    const idx: number[] = [];
    for (let r = r0; r < r1; r += every) for (const k of ks) {
      const a = r * w + k, b = Math.min(r1, r + every) * w + k;
      if (!under || [a, a + 1, b, b + 1].some((q) => under[q * 2 + 1] > ROAD_HALF - 0.8)) idx.push(a, a + 1, b, b, a + 1, b + 1);
    }
    return idx;
  };
  yield;
  const tTar = { value: yield* tarPicture(low ? 512 : 1024, low ? 4 : 8) };
  yield;
  const tGrit = { value: gritPicture(low ? 512 : 1024, 4) };
  yield;
  /** the tar; or its edges, for the road that begins and ends here (m); and with what lies on it, if that is more than gravel */
  const surface = (edge: boolean, ends = new THREE.Vector3(), over = 0, lies?: TrailGround) => {
    const mat = new THREE.MeshLambertMaterial({ transparent: edge, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 });
    if (edge) mat.defines = { EDGE: 1 };
    if (lies) mat.defines = { ...mat.defines, TRAIL: 1 };
    mat.onBeforeCompile = (sh) => {
      Object.assign(sh.uniforms, {
        tTar, tGrit, uPass, uPass2, uPassTime, uGust, uStall, tGround: { value: T.groundTex }, tNoise: { value: noiseTexture() },
        uGrid: { value: new THREE.Vector4(T.x0, T.z0, T.nx, T.nz) },
        tRelief: { value: T.relief.value!.tex }, uRelBox: { value: T.relief.value!.box }, uEnds: { value: ends }, uOver: { value: over },
      });
      if (lies) Object.assign(sh.uniforms, { tLies: { value: lies.texture }, uLies: { value: lies.size } });
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', '#include <common>\nattribute vec4 aRoad, aWear, aPaint;\nattribute vec2 aMeet;\nvarying vec4 vRoad, vWear, vPaint;\nvarying vec3 vRoadW;\nvarying vec2 vMeet;')
        .replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\nvRoad = aRoad; vWear = aWear; vPaint = aPaint; vMeet = aMeet;\nvRoadW = (modelMatrix * vec4(transformed, 1.0)).xyz;');
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', '#include <common>\n' + PASS_GLSL + 'uniform sampler2D tNoise;' + DRIFT_GLSL + STALL_GLSL + ROAD_GLSL(L))
        .replace('#include <color_fragment>', `#include <color_fragment>\n${TAR_GLSL}`)
        // the stones, the chips in the tar and the sides of a pothole each take the light their own way
        .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\nnormal = normalize(normal - mat3(viewMatrix) * vec3(lean.x, 0.0, lean.y));')
        // the tar holds the sky, seen along it: a dull shine when dry, more when wet, clear in standing water; and the
        // sun's glare on it
        .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
totalEmissiveRadiance += diffuseColor.rgb * stallLight(vRoadW, vec3(0.0, 1.0, 0.0));
if (wetK + gloss > 0.01) {
  vec3 look = normalize(vRoadW - cameraPosition);
  float graze = pow(1.0 - clamp(-look.y, 0.0, 1.0), 5.0);
  vec3 back = vec3(look.x, abs(look.y), look.z);
  float toSun = max(dot(back, uSunSky.xyz), 0.0);
  vec3 sky = mix(fogColor, uAirBlue, 0.35 + 0.5 * back.y) + uAirSun * uSunSky.w * (0.5 * pow(toSun, 8.0) + 2.2 * wetK * pow(toSun, 90.0));
  sky *= 0.45 + 0.55 * ridgeSun(vRoadW);
  totalEmissiveRadiance += sky * max(mix(0.05 * wetK + 0.22 * wetK * graze, 0.1 + 0.62 * graze, poolK), gloss * graze);
}`);
    };
    mat.customProgramCacheKey = () => (edge ? 'road-edge' : 'road') + (lies ? '-trail' : '');
    return mat;
  };
  const mid = surface(false);
  // in pieces, so that road out of sight isn't drawn
  const PIECE = 300, TIP = 5;
  for (const [n, R] of L.roads.lines.entries()) {
    // (a branch begins on another road's tar: it isn't worn there; and it goes under that one's edge, so it is drawn first)
    const [geo, sGeo] = yield* shapes(R), rows = R.n, branch = L.roads.on(R.s[1]), rim = surface(true, new THREE.Vector3(n ? -1e6 : R.start - zeroOf(R), L.roads.goesOn(R.length) ? 1e6 : R.length - zeroOf(R), branch?.rough ? 0.25 : 1), n ? 0 : 1, branch?.lies);
    const middle = branch?.lies ? surface(false, undefined, 0, branch.lies) : mid;
    const under = n ? geo.attributes.aMeet.array : undefined;
    for (let r0 = 0; r0 < rows - 1; r0 += PIECE) {
      yield;
      const r1 = Math.min(rows - 1, r0 + PIECE);
      const box = new THREE.Box3();
      for (let r = r0; r <= r1; r++) box.expandByPoint(new THREE.Vector3(R.x[r], R.y[r], R.z[r]));
      box.expandByScalar(8);
      // (from some way off without the rows between the road's own, and from a long way with every third of those: how far that is off
      // the curve, lighter.ts)
      const piece = (from: THREE.BufferGeometry, rows: (every: number) => number[], mat: THREE.Material, order: number) => {
        const levels = [0, 0.04, 0.3].map((grain, k) => {
          const g = new THREE.BufferGeometry();
          for (const k in from.attributes) g.setAttribute(k, from.attributes[k]);
          g.setIndex(rows(k));
          g.boundingBox = box;
          g.boundingSphere = box.getBoundingSphere(new THREE.Sphere());
          return { grain, geo: g };
        });
        const m = new THREE.Mesh(levels[0].geo, mat);
        m.renderOrder = order;
        m.receiveShadow = true;
        m.matrixAutoUpdate = false;
        group.add(m);
        lighter.put(m, levels);
      };
      const TAR = [1, FINE, FINE * 3], LAND = [1, 1, 3];
      // (the first and last few metres are worn away all across, unless another road goes on from there)
      const a0 = n ? r0 : Math.max(r0, TIP), a1 = L.roads.goesOn(R.length) ? r1 : Math.min(r1, rows - 1 - TIP);
      piece(geo, (k) => strip(a0 * FINE, a1 * FINE, W, [1, 2], under, TAR[k]), middle, 0);
      piece(sGeo, (k) => (L.roads.on(R.s[r0])?.span ? banks(R, r0, r1, [0, 1, 3, 4]) : strip(r0, r1, V, [0, 1, 3, 4], undefined, LAND[k])).concat(strip(r0, a0, V, [2]), strip(a1, r1, V, [2])), T.material, 4); // (just before the ground around it)
      piece(geo, (k) => strip(r0 * FINE, r1 * FINE, W, [0, 3], under, TAR[k]).concat(strip(r0 * FINE, a0 * FINE, W, [1, 2]), strip(a1 * FINE, r1 * FINE, W, [1, 2])), rim, -1 - n * 0.01); // (after everything solid, before the skid marks)
    }
  }

  // --- BRO parapet blocks where the road edge drops away, snow poles near the pass
  const blockGeo = new THREE.BoxGeometry(1.4, 0.75, 0.5);
  const poleGeo = new THREE.CylinderGeometry(0.06, 0.06, 2.2, 6, 12);
  const blocks: THREE.Matrix4[] = [], blockCol: THREE.Color[] = [], poles: THREE.Matrix4[] = [];
  const walls: THREE.Matrix4[] = [], wallCol: THREE.Color[] = [];
  const stone = new THREE.Color(0x8c877f);
  // a wall section: 3.1 m long so neighbours overlap, 1 m tall before scaling, battered (wider at the foot)
  const wallGeo = new THREE.BoxGeometry(3.1, 1, 0.9, 1, 1, 1);
  {
    const wp = wallGeo.attributes.position;
    for (let i = 0; i < wp.count; i++) if (wp.getY(i) < 0) wp.setZ(i, wp.getZ(i) * 1.6);
    wallGeo.computeVertexNormals();
  }
  const yellow = new THREE.Color(0xe8b923), black = new THREE.Color(0x222222), white = new THREE.Color(0xeeeeee);
  const pt = [0, 0, 0, 0, 0];
  const q = new THREE.Quaternion(), e = new THREE.Euler(), one = new THREE.Vector3(1, 1, 1);
  let blockN = 0;
  // along the road to Pangong, then along the one to Khardung La, then along every branch (but not a rough one: props.ts)
  const ways = [{ R: L.line, from: 0, on: 1, long: L.line.length }, { R: L.line, from: 0, on: -1, long: -L.line.start }, ...L.roads.branches.filter((b) => !b.rough).map(({ road: R }) => ({ R, from: R.start, on: 1, long: R.length - R.start }))];
  for (const [w, { R, from, on, long }] of ways.entries()) for (let k = 0; 20 + k * 2.6 < long - 20; k++) {
    if (k % 64 === 0) yield;
    const s = from + on * (20 + k * 2.6);
    R.at(s, pt);
    for (const side of L.roads.bridged(s, 0.8) ? [] : [-1, 1]) { // (a bridge has its own)
      const ox = -pt[4] * side, oz = pt[3] * side;
      const bx = pt[0] + ox * (ROAD_HALF + 0.9), bz = pt[2] + oz * (ROAD_HALF + 0.9);
      const drop = pt[1] - T.heightAt(pt[0] + ox * 12, pt[2] + oz * 12);
      // on the inside of a tight bend the post would stand on the road itself, and where one leaves another on that
      const clear = !L.roads.nearest(bx, bz, ROAD_HALF + 0.6, nb) || nb.d > ROAD_HALF + 0.5;
      if (drop > 4.5 && clear) {
        e.set(0, Math.atan2(-pt[4], pt[3]), 0);
        q.setFromEuler(e);
        blocks.push(new THREE.Matrix4().compose(new THREE.Vector3(bx, pt[1] + 0.3, bz), q, one));
        blockCol.push((blockN++ & 1) ? yellow : black);
        // where the ground under the parapet has fallen away, a dry-stone retaining wall holds the road up
        const wx = pt[0] + ox * (ROAD_HALF + 0.75), wz = pt[2] + oz * (ROAD_HALF + 0.75);
        const top = pt[1] - 0.05, foot = Math.min(T.heightAt(wx, wz), T.heightAt(wx - pt[3] * 1.3, wz - pt[4] * 1.3), T.heightAt(wx + pt[3] * 1.3, wz + pt[4] * 1.3)) - 0.6;
        if (top - foot > 1.3) {
          const hgt = top - foot;
          walls.push(new THREE.Matrix4().compose(new THREE.Vector3(wx, foot + hgt / 2, wz), q, new THREE.Vector3(1, hgt, 1)));
          wallCol.push(stone);
        }
        if (w) colliders.later(bx, bz, 0.55); else colliders.add(bx, bz, 0.55);
        colliders.seats.add(bx, pt[1] + 0.68, bz, { along: e.y, long: 1 });
      }
    }
    if ((Math.abs(s - L.sChangLa) < L.sKm(22) || s < 430 - L.side.sTop) && Math.round(s / 2.6) % 10 === 0) {
      for (const side of [-1, 1]) {
        const ox = -pt[4] * side, oz = pt[3] * side;
        const px = pt[0] + ox * (ROAD_HALF + 1.6), pz = pt[2] + oz * (ROAD_HALF + 1.6);
        if (stops.at(px, pz, 0.5)) continue;
        poles.push(new THREE.Matrix4().makeTranslation(px, T.heightAt(px, pz) + 1.0, pz));
      }
    }
  }
  /** many of one thing along all the roads: a mesh for each stretch of them, so that those out of view aren't drawn */
  const strew = (geo: THREE.BufferGeometry, mat: THREE.Material, at: THREE.Matrix4[], cols: THREE.Color[] | null, casts: boolean, takes: boolean, far: { grain: number; geo: THREE.BufferGeometry }[] = []) => {
    const STRETCH = 260, by = new Map<string, number[]>();
    at.forEach((m, i) => { const key = `${Math.floor(m.elements[12] / STRETCH)}:${Math.floor(m.elements[14] / STRETCH)}`, l = by.get(key); if (l) l.push(i); else by.set(key, [i]); });
    for (const some of by.values()) {
      const im = new THREE.InstancedMesh(geo, mat, some.length);
      some.forEach((i, k) => { im.setMatrixAt(k, at[i]); if (cols) im.setColorAt(k, cols[i]); });
      im.castShadow = casts;
      im.receiveShadow = takes;
      im.computeBoundingSphere();
      im.computeBoundingBox();
      group.add(im);
      if (far.length) lighter.put(im, [{ grain: 0, geo }, ...far]);
    }
  };
  if (blocks.length) strew(blockGeo, new THREE.MeshLambertMaterial(), blocks, blockCol, !low, true);
  if (walls.length) strew(wallGeo, dryStone(), walls, wallCol, false, true);
  if (poles.length) {
    // black and yellow bands painted through vertex colours
    const paint = (g: THREE.BufferGeometry) => {
      const at = g.attributes.position, pc = new Float32Array(at.count * 3);
      for (let i = 0; i < at.count; i++) {
        const y = at.getY(i), band = Math.floor((y + 1.1) / 0.36) % 2 === 0 ? black : yellow, cc = y > 0.95 ? white : band;
        pc.set([cc.r, cc.g, cc.b], i * 3);
      }
      g.setAttribute('color', new THREE.BufferAttribute(pc, 3));
      return g;
    };
    paint(poleGeo);
    // (from afar three sides will do, and nobody can count the bands' steps)
    const far = [{ grain: 0.03, geo: paint(new THREE.CylinderGeometry(0.06, 0.06, 2.2, 3, 12, true)) }, { grain: 0.18, geo: paint(new THREE.CylinderGeometry(0.06, 0.06, 2.2, 3, 3, true)) }];
    strew(poleGeo, new THREE.MeshLambertMaterial({ vertexColors: true }), poles, null, false, false, far);
  }

  return { group, grit: tGrit.value, kmAt: (s: number) => toRealKm(s) };
}

/** Dry-stone rubble walling drawn in world space: irregular stones packed together, dark gaps
 *  between them, each stone its own shade. The face is battered (leans back), more for taller walls. */
function dryStone() {
  const m = new THREE.MeshLambertMaterial();
  m.onBeforeCompile = (sh) => {
    sh.uniforms.tNoise = { value: noiseTexture() };
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vStoneP;\nvarying float vStoneU;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
{
  mat4 im = mat4(1.0);
#ifdef USE_INSTANCING
  im = instanceMatrix;
  // batter: the foot spreads with the wall's height (y scale), so tall walls lean back like embankments
  float hgt = length(instanceMatrix[1].xyz);
  if (position.y < 0.0) transformed.z *= 1.0 + hgt * 0.2;
#endif
  vStoneP = (modelMatrix * im * vec4(transformed, 1.0)).xyz;
  // along the wall: the instance's own x axis (the face normal is skewed by the tall scaling, so not used)
  vec3 ax = normalize((modelMatrix * im * vec4(1.0, 0.0, 0.0, 0.0)).xyz);
  vStoneU = dot(vStoneP.xz, normalize(ax.xz));
}`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
uniform sampler2D tNoise;
varying vec3 vStoneP;
varying float vStoneU;
float sh1(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
{
  // stones: a stretched Voronoi pattern, cells about 0.6 m long and 0.35 m high
  vec2 S = vec2(0.46, 0.27);
  vec2 sp = vec2(vStoneU, vStoneP.y) / S;
  vec2 ip = floor(sp), fp = fract(sp);
  float d1 = 9.0, d2 = 9.0;
  vec2 id = vec2(0.0);
  for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {
    vec2 g = vec2(float(i), float(j));
    vec2 o = vec2(sh1(ip + g), sh1(ip + g + 19.1)) * 0.8 + 0.1;
    vec2 r = (g + o - fp) * S;
    float d = dot(r, r);
    if (d < d1) { d2 = d1; d1 = d; id = ip + g; }
    else if (d < d2) { d2 = d; }
  }
  d1 = sqrt(d1); d2 = sqrt(d2);
  float gap = smoothstep(0.006, 0.028, d2 - d1);
  float bulge = 1.0 - 0.22 * smoothstep(0.04, 0.22, d1);
  float k = sh1(id);
  vec3 tint = mix(vec3(0.72, 0.71, 0.7), vec3(1.1, 1.05, 0.98), k) * (0.88 + 0.24 * sh1(id + 3.3));
  tint *= mix(vec3(1.0), vec3(1.06, 0.95, 0.86), step(0.88, sh1(id + 8.8)));
  float grain = texture2D(tNoise, vec2(vStoneU, vStoneP.y) * 0.9).r;
  diffuseColor.rgb *= mix(vec3(0.33, 0.31, 0.29), tint * bulge * (0.85 + 0.3 * grain), gap);
}`);
  };
  return m;
}

const ROAD_GLSL = (L: Layout) => /* glsl */ `
uniform sampler2D tGround, tTar, tGrit, tRelief;
uniform vec4 uGrid, uRelBox;
varying vec3 vRoadW;
varying vec4 vRoad, vWear, vPaint;
varying vec2 vMeet; // how far from the middle of the next road: less than 0 to one side of it; and without that
uniform float uOver; // 1: this road lies on top where another leaves it
float wetK = 0.0; // how wet the road is, and how much of that lies as water
float poolK = 0.0;
float gloss = 0.0; // how the dry tar shines
vec2 lean = vec2(0.0); // the slope of what lies here (x, z)
uniform vec3 uEnds; // where this road begins and ends, and how suddenly it ends (1: within a stride)
const float HALF = ${ROAD_HALF.toFixed(1)};
// snow melted beside the road runs across it in these places (m along the road)
const float RUNS[8] = float[8](${[...[-118, -47, 36, 92, 171].map((d) => L.sChangLa + d), ...[31, 96, 158].map((d) => d - L.side.sTop)].map((s) => s.toFixed(1)).join(', ')});
vec4 dice(vec2 p) {
  vec4 q = fract(p.xyxy * vec4(0.1031, 0.1030, 0.0973, 0.1099));
  q += dot(q, q.wzxy + 33.33);
  return fract((q.xxyz + q.yzzw) * q.zywx);
}
/** how much of a pixel f wide a stripe covers that is h to each side of 0 */
float stripe(float x, float h, float f) { return clamp(min(x + 0.5 * f, h) - max(x - 0.5 * f, -h), 0.0, f) / f; }${TRAIL_GLSL}`;

const TAR_GLSL = /* glsl */ `
{
  vec2 P = vRoadW.xz;
  // the earth beside the road, with its beds of pale cobbles and pavements of dark stones (rock.ts, on the flat)
  vec3 gc = texture2D(tGround, ((P - uGrid.xy) / 8.0 + 0.5) / uGrid.zw).rgb;
  float lies = texture2D(tRelief, (P - uRelBox.xy) * uRelBox.zw).b;
  gc *= mix(0.9, 1.13, smoothstep(0.65, 0.3, lies));
  gc = mix(gc, vec3(dot(gc, vec3(0.3, 0.59, 0.11))) * vec3(1.1, 0.99, 0.84), smoothstep(0.38, 0.16, lies) * 0.55);
  gc *= mix(vec3(1.0), vec3(0.74, 0.69, 0.67), smoothstep(0.58, 0.9, lies));
  float off = vRoad.x, ao = abs(off), s = vRoad.y, far = distance(vRoadW, cameraPosition);
  float broken = vWear.y, mended = vWear.z, gone = vWear.w;
  float fo = max(fwidth(off), 0.002), fs = max(fwidth(s), 0.002); // a pixel, across the road and along it
  float am = vMeet.y > 8.0 ? vMeet.y : abs(vMeet.x), e = HALF - ao; // metres in from the road's edge (or its end)
  // (where another road joins it: from the edge of the two together, rounded where they part)
  float parted = step(off * vMeet.x, 0.0), both = max(1.6 - abs(ao - am), 0.0) * parted; // (parted: between the two)
  e = max(e, HALF - am) + both * both * 0.156;
#ifdef EDGE
  e = min(e, min(s - uEnds.x, (uEnds.y - s) * uEnds.z) - 1.0);
#endif
  vec4 tar = texture2D(tTar, P / ${TAR_M.toFixed(1)}), grit = texture2D(tGrit, P / ${GRIT_M.toFixed(1)});
  float n1 = texture2D(tNoise, P * 0.09).r, n2 = texture2D(tNoise, P * 0.37).r, nz = n1 * 0.65 + n2 * 0.35;
  vec4 wide = texture2D(tNoise, P * 0.013 + 0.5);

  // where the wheels go: two lanes where there are lines, else everybody down the middle
  float lanes = smoothstep(0.05, 0.3, vPaint.x), q1 = (ao - 0.84) / 0.36, q2 = (ao - 0.95) / 0.32, q3 = (ao - 2.2) / 0.32;
  float one = exp(-q1 * q1), track = mix(one, exp(-q2 * q2) + exp(-q3 * q3), lanes);

  // --- the tar: black when new, bleached with age, laid in lengths that are not all as old
  float lay = dice(vec2(floor(s / 29.0 + 0.22 * sin(s * 0.11)), 3.0)).x;
  float age = clamp(vWear.x + (lay - 0.5) * 0.55 * mended + (wide.r - 0.5) * 0.25 * vWear.x, 0.0, 1.0);
  vec3 c = mix(vec3(0.039, 0.0365, 0.0355), vec3(0.215, 0.2, 0.18), age);
  c *= mix(1.0 + 0.35 * track, 1.0 - 0.3 * track, smoothstep(0.1, 0.5, age)); // (the wheels wear new tar grey and old tar dark)
  c *= 0.84 + 0.32 * nz;
  c *= 1.0 + (tar.r - 0.5) * mix(0.8, 1.1, age);
  gloss = mix(0.17, 0.06, age) * (0.75 + 0.5 * track);

  // --- cracks, more of them the worse the road
  float open = min(broken * (0.34 + 0.8 * wide.a + 0.22 * track), 0.82);
  float crack = smoothstep(1.0 - open, 1.0 - open + 0.14, tar.g);

  // --- mended: squares cut out and filled with new tar, a seam round each
  float side = step(0.0, off);
  vec2 k = vec2(floor(s / 7.3), side);
  vec4 h = dice(k + 40.0);
  vec2 d2 = abs(vec2(s - (k.x + 0.3 + 0.4 * h.y) * 7.3, ao - (0.75 + 1.7 * h.w))) - vec2(0.4 + 1.5 * h.z, 0.3 + 0.65 * fract(h.z * 7.3));
  float d = max(d2.x, d2.y) + (n2 - 0.5) * 0.1 + step(mended * 0.55, h.x) * 9.0;
  float w = 0.012 + 0.6 * max(fo, fs), patchK = 1.0 - smoothstep(-w, w, d);
  c = mix(c, vec3(0.053, 0.05, 0.049) * (0.75 + 0.5 * tar.r) * (0.9 + 0.5 * h.y), patchK);
  c *= 1.0 - 0.55 * (1.0 - smoothstep(0.0, 0.035 + w, abs(d)));
  crack *= 1.0 - patchK;
  c *= 1.0 - 0.72 * crack;

  // --- the lines, worn off by the wheels, the snow ploughs and the sun
  float pick = 0.55 * n2 + 0.45 * tar.r;
  vec2 left = vPaint.xy, kept = smoothstep(0.0, 0.2, left * 1.2 - pick * 1.05) * smoothstep(0.0, 0.1, left);
  float gap = mix(stripe(mod(s, 7.5) - 3.75, 1.5, fs), 0.4, smoothstep(2.0, 6.0, fs));
  float mid = stripe(off, 0.06, fo) * max(gap, step(0.5, vPaint.w)) * kept.x, rim = stripe(ao - 3.0, 0.06, fo) * kept.y * smoothstep(mix(2.1, 2.7, parted), mix(2.6, 2.95, parted), am);
  vec3 white = vec3(0.6, 0.59, 0.56), hue = mix(white, vec3(0.58, 0.34, 0.045), vPaint.z);
  float whole = (1.0 - patchK) * (1.0 - 0.75 * crack);
  c = mix(c, white * (0.8 + 0.3 * tar.r), mid * whole);
  c = mix(c, hue * (0.8 + 0.3 * tar.r), rim * whole);
  gloss *= 1.0 - 0.5 * (mid + rim);

  // --- where the tar has gone: potholes, and whole stretches of gravel
  vec2 k2 = vec2(floor(s / 3.9), side);
  vec4 h2 = dice(k2 + 170.0);
  vec2 dv = vec2(s - (k2.x + 0.25 + 0.5 * h2.y) * 3.9, ao - mix(0.65, 2.3, h2.z));
  float dl = length(dv * vec2(0.8, 1.0)), hd = dl - (0.15 + 0.3 * h2.w * h2.w + 0.08) * (0.6 + 0.8 * n2) + step(broken * broken * 0.62, h2.x) * 9.0;
  float hole = 1.0 - smoothstep(-w, w, hd);
  float th = 0.5 + (n1 * 0.6 + n2 * 0.2 + wide.r * 0.2 - 0.5) * 1.9, g = step(0.02, gone) * (gone * 1.25 - 0.12) - th * step(0.02, gone) - 0.001;
  float bare = smoothstep(0.0, 0.035 + 0.3 * w, g);
  // (its broken edge stands dark over the gravel)
  float lip = max(smoothstep(-0.045, 0.0, g) * (1.0 - smoothstep(0.0, 0.07, g)) * step(0.02, gone), smoothstep(-0.08 - w, 0.0, hd) * (1.0 - smoothstep(0.0, 0.012 + w, hd)));
  float loose = max(bare, hole);
  vec3 dirtC = mix(gc, vec3(dot(gc, vec3(0.34))) * vec3(1.05, 1.0, 0.94), 0.4) * (0.5 + 0.36 * n2 + 0.44 * tar.r);
  // (a gravel road: packed brown where the wheels go, a hump of loose stones between, darker where it is damp)
  float rutK = one * bare * smoothstep(0.75, 0.3, n1 * 0.5 + wide.r * 0.5 - 0.12);
  dirtC = mix(dirtC, gc * (0.5 + 0.2 * tar.r + 0.16 * n2), rutK * 0.85);
  dirtC *= mix(1.0, mix(0.7, 1.08, smoothstep(0.36, 0.6, wide.a * 0.6 + n1 * 0.4)), bare);
  c = mix(c, dirtC * (1.0 - 0.35 * hole), loose);
  c *= 1.0 - 0.5 * lip * (1.0 - 0.7 * bare);
  gloss *= 1.0 - loose;

  // --- dust blown on from the shoulders, and the gravel the wheels throw out of their way
  // (it fills the low places between the chips first)
  float blown = max((1.0 - smoothstep(-0.1, 0.45 + 0.5 * broken + 1.1 * nz * nz, e)) * mix(0.85, 1.05, broken), broken * 0.62 * (1.0 - track) * smoothstep(0.35, 0.75, n1));
  float dust = smoothstep(0.0, 0.3, blown * 1.3 - 0.12 - tar.r * 0.75) * (1.0 - bare);
  c = mix(c, gc * (0.88 + 0.24 * n2), dust * 0.8);
  gloss *= 1.0 - dust;
  float spill = smoothstep(0.55 + 1.5 * broken, 0.1, e);
  float many = mix(spill * mix(0.2, 0.75, broken) + broken * 0.14 * (1.0 - min(track, 1.0)), mix(0.72, 0.25, one), loose);
  float stone = smoothstep(1.0 - many, 1.0 - many + 0.03, grit.b) * step(0.004, many);
  c = mix(c, mix(gc, vec3(0.33, 0.31, 0.285), 0.55) * (0.5 + 1.1 * grit.a), stone);
  gloss *= 1.0 - stone;
  lean = (tar.ba * 2.0 - 1.0) * (1.0 - stone) * mix(0.7, 1.1, max(age, loose)) + (grit.rg * 2.0 - 1.0) * stone * 0.8;
  vec2 down = dv / max(dl, 0.01) * hole * smoothstep(-0.16, 0.0, hd) * 0.9;
  down.y *= side * 2.0 - 1.0;
  // (and the ripples that wheels shake into gravel)
  lean += vRoad.zw * sin(s * 8.4 + n2 * 5.0) * 0.16 * bare * (0.35 + 0.65 * one) * (1.0 - smoothstep(0.1, 0.3, fs));
  lean += down.x * vRoad.zw + down.y * vec2(-vRoad.w, vRoad.z);
  diffuseColor.rgb = c;
${TRAIL_LOOK}
  float cold = atPass(P) * smoothstep(138.0, 162.0, vRoadW.y);
  if (cold > 0.0) {
    // over the passes: the road is wet with melting snow, water stands in the ruts, slush lies along its edges and
    // between the wheel tracks, and here and there a little stream runs across
    float b1 = texture2D(tNoise, P / 41.0 + 0.7).a, b2 = texture2D(tNoise, P / 6.3).r, b3 = texture2D(tNoise, P / 1.9).r;
    float rut = exp(-pow((ao - 1.35) / 0.55, 2.0));
    float run = 0.0;
    for (int i = 0; i < 8; i++) {
      float d = s - RUNS[i] - off * 0.45 - (b2 - 0.5) * 3.0;
      run = max(run, 1.0 - smoothstep(0.18, 0.62, abs(d) + (b3 - 0.5) * 0.7));
    }
    wetK = max(smoothstep(0.12, 0.5, cold * (0.55 + 0.9 * b1) - 0.12), run * cold);
    poolK = max(smoothstep(0.5, 0.62, b2 * 0.55 + b1 * 0.35 + 0.16 * rut) * smoothstep(0.35, 0.7, cold), run) * smoothstep(-0.3, 0.6, e);
    diffuseColor.rgb *= mix(vec3(1.0), vec3(0.42, 0.4, 0.4), wetK * 0.9);
    diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(0.5, 0.52, 0.56), poolK);
    float slush = max(smoothstep(1.35, 0.35, e + (b2 - 0.5) * 2.4), 0.8 * smoothstep(0.56, 0.7, b2 * 0.6 + b3 * 0.4 + 0.12 * exp(-off * off * 4.0)) * (1.0 - rut));
    slush *= smoothstep(0.35, 0.75, cold + (b1 - 0.5) * 0.7) * (1.0 - poolK) * (0.65 + 0.35 * smoothstep(0.3, 0.6, b3));
    diffuseColor.rgb = mix(diffuseColor.rgb, mix(vec3(0.3, 0.275, 0.25), vec3(0.7, 0.72, 0.75), smoothstep(0.32, 0.72, b3 * 0.6 + b2 * 0.4)), slush * 0.85);
    wetK *= 1.0 - 0.7 * slush;
    lean *= (1.0 - poolK) * (1.0 - slush);
    gloss *= 1.0 - cold;
    // and the wind drives dry snow over it
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.86, 0.89, 0.94), snowDrift(P) * 0.6 * smoothstep(0.3, 0.8, cold) * (1.0 - smoothstep(60.0, 160.0, far)));
  }
#ifdef EDGE
  // the edge itself: nearly straight where the road is good, else bites and tongues a hand to a stride long; crisp in
  // tar, soft in gravel
  float bite = (nz - 0.5) * 1.5 + (texture2D(tNoise, P * 1.3).r - 0.5) * 0.5;
  float in1 = e - mix(0.16, 0.42, broken) + bite * mix(0.22, 1.05, broken);
  float soft = mix(0.018, 0.16, bare) + 0.7 * fo;
${TRAIL_EDGE}  diffuseColor.rgb *= 1.0 - 0.45 * (1.0 - smoothstep(0.0, 0.05, in1)) * (1.0 - bare) * (1.0 - cold) * (1.0 - dust);
  diffuseColor.a = smoothstep(-soft, soft, in1) * (1.0 - uOver * smoothstep(3.0, 3.9, ao) * smoothstep(0.3, 0.8, HALF - am));
  if (diffuseColor.a < 0.01) discard;
#endif
}`;
