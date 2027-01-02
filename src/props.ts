// Places the kit across the map: Leh, Shey, Thiksey, villages, Chemrey,
// Chang La, the Spangmik camps, plus trees and boulders.
import * as THREE from 'three';
import type { Layout, Hill } from './layout';
import { H_SCALE, ROAD_HALF, toRealAlt } from './layout';
import type { Terrain } from './terrain';
import { WHEELS, type Colliders } from './colliders';
import type { Viewpoints } from './viewpoints';
import { makeNearest, type Polyline } from './polyline';
import type { Branch } from './roads';
import { mulberry32, Simplex2 } from './noise';
import { Merge, Flags, house, chorten, maniWall, signboard, mat, COL, NIGHT_SPOTS, setKitQuality, ladakhWindow, onFace, leaningBlock, showSmallParts } from './kit';
import { buildingMaterial, K } from './buildmat';
import { treeGeos, stook, foliage, floraTime, type TreeKind } from './flora';
import { CUT } from './fields';
import { Scatter } from './scatter';
import { showing, strewRocks, type Rocks } from './rocks';
import type { Peak } from './peaks';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { noiseTexture, noiseAt } from './noisetex';
import { planLakeCamps, buildLakeCamps } from './lakecamp';
import { buildPass, passSpots } from './pass';
import { buildKhardungTop } from './khardungtop';
import { buildTrailMarks } from './trailmarks';
import { buildParty, type Party } from './party';
import { buildUpshi } from './upshi';
import { buildHemis } from './hemis';
import { passAt, passHigh, uPass, uPass2, PASS_GLSL } from './passair';

export function* buildProps(L: Layout, T: Terrain, colliders: Colliders, stops: Viewpoints, low: boolean, peaks: Peak[], scans: Rocks | null) {
  const group = new THREE.Group(), { walls: onFoot } = colliders;
  let rnd = mulberry32(2024);
  const g = (x: number, z: number) => T.heightAt(x, z);
  /** how steep it was before the mountains under Khardung La were raised (khardung.ts): what goes where is dealt out by that,
   *  so that it stays the same on all the rest of the map; what can't lie on them is then left out (`keepOff`, below) */
  let fresh = false; // (what is dealt out along the road up the Indus goes by the land as it is)
  const leant = (x: number, z: number) => T.slopeAt(x, z, fresh ? undefined : T.before);
  setKitQuality(low);
  const material = buildingMaterial(low);
  const flags = new Flags();
  const nr = makeNearest(), nv = makeNearest(), nl = makeNearest();
  const roadDist = (x: number, z: number) => (L.road.nearest(x, z, 60, nr) ? nr.d : 999);
  const riverDist = (x: number, z: number) => (L.river.nearest(x, z, 60, nv) ? nv.d : 999);
  const lakeDist = (x: number, z: number) => (L.lake.nearest(x, z, 400, nl) ? nl.d - L.lakeHalfWidth : 999);
  /** in the way of the road to Khardung La or of a branch, or on the steep sides the first has. (All that is dealt out by chance
   *  is dealt as if those roads weren't there, and what is in their way is then left out: so nothing else on the map shifts.) */
  const inWay = (x: number, z: number, r: number) => T.offCut(x, z) < r || T.riverland.gone(x, z) || (T.khardung.near(x, z) && T.raised(x, z) > 0.5 && T.slopeAt(x, z) > 0.42);
  const gone: { x: number; z: number }[] = [];
  const facingRoad = (x: number, z: number) => {
    L.road.nearest(x, z, 600, nr);
    const p = L.road.at(nr.s);
    return Math.atan2(p[0] - x, p[2] - z);
  };
  const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
  const finish = (M: Merge) => { const m = M.build(material); if (m) group.add(m); };

  yield;
  // --- villages ---------------------------------------------------------------
  const homes: { x: number; z: number; v: string }[] = [];
  for (const v of L.villages) {
    yield;
    const M = new Merge();
    const roofs: THREE.Vector3[] = [];
    let placed = 0;
    for (let tries = 0; tries < v.houses * 30 && placed < v.houses; tries++) {
      const a = rnd() * Math.PI * 2, r = Math.sqrt(rnd()) * v.r;
      const x = v.x + Math.cos(a) * r, z = v.z + Math.sin(a) * r;
      if (roadDist(x, z) < ROAD_HALF + 10) continue;
      if (riverDist(x, z) < 22 || lakeDist(x, z) < 8) continue;
      if (leant(x, z) > 0.32) continue;
      if (!colliders.free(x, z, 6)) continue;
      const yaw = facingRoad(x, z) + (rnd() - 0.5) * 0.5;
      const out = inWay(x, z, 8), lit = Object.values(NIGHT_SPOTS).map((a) => a.length);
      const hs = house(out ? new Merge() : M, g, x, z, yaw, rnd);
      colliders.add(x, z, hs.r, WHEELS);
      if (!out) onFoot.add(x, z, yaw, hs.w + 0.18, hs.d + 0.18, hs.roof);
      homes.push({ x, z, v: v.name });
      roofs.push(V(x, hs.roof, z));
      if (out) { gone.push({ x, z }); Object.values(NIGHT_SPOTS).forEach((a, i) => { a.length = lit[i]; }); }
      // flags from the roof's pole across the roof
      if (hs.pole && !out) {
        const dx = x - hs.pole.x, dz = z - hs.pole.z, l = Math.hypot(dx, dz) || 1;
        flags.string(hs.pole, V(hs.pole.x + (dx / l) * l * 1.6, hs.roof - 0.1, hs.pole.z + (dz / l) * l * 1.6), 0.06, 0.26);
      }
      placed++;
    }
    // a chorten or two and flags strung between roofs
    for (let k = 0; k < 2; k++) {
      const a = rnd() * 6.28, x = v.x + Math.cos(a) * v.r * 0.8, z = v.z + Math.sin(a) * v.r * 0.8;
      if (roadDist(x, z) <= ROAD_HALF + 6 || !colliders.free(x, z, 2)) continue;
      const size = 0.8 + rnd() * 0.4;
      if (lakeDist(x, z) > 4 && riverDist(x, z) > 14) { // (not out in the water)
        const out = inWay(x, z, 4);
        colliders.add(x, z, chorten(out ? new Merge() : M, g, x, z, size));
        if (out) gone.push({ x, z });
      }
    }
    for (let k = 0; k + 1 < roofs.length && k < 6; k += 2) {
      if (roofs[k].distanceTo(roofs[k + 1]) < 40 && !gone.some((q) => [roofs[k], roofs[k + 1]].some((f) => f.x === q.x && f.z === q.z))) flags.string(roofs[k].clone().setY(roofs[k].y + 1.2), roofs[k + 1].clone().setY(roofs[k + 1].y + 1.2), 0.08, 0.3);
    }
    finish(M);
  }

  yield;
  // --- monasteries on their hills -----------------------------------------------
  const monastery = (hill: Hill, blocks: number, mainScale: number) => {
    const M = new Merge();
    const face = facingRoad(hill.x, hill.z);
    const top = g(hill.x, hill.z);
    // main assembly hall: white walls leaning in, a dark red top storey under the brushwood frieze (penbey) set
    // with gold mirrors, a gilded pyramid roof, victory banners on the corners, the wheel and deer over the front
    const w = 16 * mainScale, d = 12 * mainScale;
    const hx = hill.x, hz = hill.z;
    M.base = top;
    const wallH = 9 * mainScale + 6, wallY = top + 4.5 * mainScale - 3, wallBot = wallY - wallH / 2;
    M.addGeometry(leaningBlock(w, wallH, d, 0.02).applyMatrix4(mat(hx, wallY, hz, face)), COL.white, 0.03);
    const halfAt = (f: number, y: number) => (f % 2 === 0 ? d : w) / 2 - 0.02 * (y - wallBot);
    const tw = w - 0.04 * wallH, td = d - 0.04 * wallH;
    const ry = top + 9 * mainScale, rh = 3.2 * mainScale;
    M.add('rbox', COL.maroon, mat(hx, ry + rh / 2 - 0.1, hz, face, tw + 0.1, rh, td + 0.1));
    M.add('box', COL.maroon, mat(hx, ry + rh - 0.55, hz, face, tw + 0.3, 0.9, td + 0.3), 0, K.brush);
    M.add('box', COL.brush, mat(hx, ry + rh + 0.05, hz, face, tw + 0.5, 0.5, td + 0.5));
    M.add('box', COL.white, mat(hx, ry + rh + 0.33, hz, face, tw + 0.5, 0.06, td + 0.5));
    for (let k = 0; k < 7; k++) {
      M.add('cyl', COL.gold, onFace(hx, hz, face, 0, td / 2 + 0.15, ((k + 0.5) / 7 - 0.5) * tw * 0.9, ry + rh - 0.55, 0.02, 0.22, 0.04, 0.22).multiply(new THREE.Matrix4().makeRotationX(Math.PI / 2)));
    }
    const pw = w * 0.4, pd = d * 0.45, py = ry + rh + 1.3 * mainScale;
    M.add('rbox', COL.maroon, mat(hx, py, hz, face, pw, 2.6 * mainScale, pd));
    M.add('box', COL.brush, mat(hx, py + 1.3 * mainScale + 0.1, hz, face, pw + 0.3, 0.35, pd + 0.3));
    M.add('pyr', COL.gold, mat(hx, py + 1.3 * mainScale + 1.1 * mainScale, hz, face, pw * 1.25, 1.9 * mainScale, pd * 1.25));
    M.add('spire', COL.gold, mat(hx, py + 1.3 * mainScale + 2.0 * mainScale, hz, face, 0.9, 1.8 * mainScale, 0.9));
    for (const [lx, lz] of [[-tw * 0.45, td * 0.45], [tw * 0.45, td * 0.45], [-tw * 0.45, -td * 0.45], [tw * 0.45, -td * 0.45]]) {
      M.local('cyl', COL.gold, hx, ry + rh + 1.1, hz, face, lx, 0, lz, 0.32, 1.5, 0.32);
      M.local('hemi', COL.gold, hx, ry + rh + 1.85, hz, face, lx, 0, lz, 0.34, 0.3, 0.34);
      M.local('cyl', COL.gold, hx, ry + rh + 2.3, hz, face, lx, 0, lz, 0.04, 0.6, 0.04);
    }
    // the dharma wheel between two deer, over the front
    const fy = ry + rh + 1.25;
    M.add('torus', COL.gold, onFace(hx, hz, face, 0, td / 2 - 0.4, 0, fy, 0, 0.75, 0.75, 0.75));
    M.add('cyl', COL.gold, onFace(hx, hz, face, 0, td / 2 - 0.4, 0, fy, 0, 0.12, 0.2, 0.12).multiply(new THREE.Matrix4().makeRotationX(Math.PI / 2)));
    for (const u of [-1.3, 1.3]) M.add('rbox', COL.gold, onFace(hx, hz, face, 0, td / 2 - 0.4, u, fy - 0.45, 0, 0.45, 0.65, 0.85));
    // windows: three rows on the white walls, one on the red storey with cloth valances over them
    for (let f = 0; f < 3; f++) for (let k = 0; k < 5; k++) {
      const y = top + 1.5 + f * 2.9 * mainScale;
      ladakhWindow(M, hx, hz, face, 0, halfAt(0, y), (k / 4 - 0.5) * w * 0.78, y, 1.15, 0x3e2a1d, 0x2f6b4f);
      if (k % 2 === 0) for (const side of [1, 3]) ladakhWindow(M, hx, hz, face, side, halfAt(side, y), (k / 4 - 0.5) * d * 0.7, y, 1.0, 0x3e2a1d, 0x2f6b4f);
    }
    for (let k = 0; k < 6; k++) {
      const u = ((k + 0.5) / 6 - 0.5) * tw * 0.85, y = ry + rh * 0.42;
      ladakhWindow(M, hx, hz, face, 0, td / 2 + 0.05, u, y, 0.95, 0x3e2a1d, 0xb8862c);
      M.add('box', 0xece6da, onFace(hx, hz, face, 0, td / 2 + 0.05, u, y + 0.75, 0.24, 1.7, 0.36, 0.05), 0, K.cloth);
      M.add('box', 0xb02a22, onFace(hx, hz, face, 0, td / 2 + 0.05, u, y + 0.96, 0.24, 1.75, 0.08, 0.06), 0, K.cloth);
    }
    // a broad flight of steps up to the door, and the door itself
    M.add('box', COL.white2, onFace(hx, hz, face, 0, d / 2, 0, top - 1.2, 2.0, 5, 3.4, 4));
    M.add('trap', COL.black, onFace(hx, hz, face, 0, halfAt(0, top + 2.4), 0, top + 2.5, 0.015, 3.0, 3.6, 0.03), 0, K.paint);
    M.add('box', 0x7a2a22, onFace(hx, hz, face, 0, halfAt(0, top + 2.4), 0, top + 2.3, 0.04, 1.9, 2.8, 0.08), 0, K.wood);
    colliders.add(hx, hz, Math.max(w, d) * 0.6, WHEELS);
    onFoot.add(hx, hz, face, w, d);
    { const out = d / 2 + 2; onFoot.add(hx + Math.sin(face) * out, hz + Math.cos(face) * out, face, 5, 4, top + 0.5); }
    const roof = V(hx, top + 14 * mainScale, hz);
    // white blocks stepping down the hill towards the road
    let n = 0;
    for (let tries = 0; tries < blocks * 20 && n < blocks; tries++) {
      const a = face + (rnd() - 0.5) * 3.2;
      const r = hill.r * (0.22 + rnd() * 0.62);
      const x = hill.x + Math.sin(a) * r, z = hill.z + Math.cos(a) * r;
      if (roadDist(x, z) < ROAD_HALF + 8 || !colliders.free(x, z, 3.5)) continue;
      const yaw = face + (rnd() - 0.5) * 0.3, hs = house(M, g, x, z, yaw, rnd, { w: 5 + rnd() * 5, d: 5 + rnd() * 3, floors: 1 + Math.floor(rnd() * 3), color: rnd() < 0.85 ? COL.white : COL.maroon });
      colliders.add(x, z, hs.r * 0.9, WHEELS);
      onFoot.add(x, z, yaw, hs.w + 0.18, hs.d + 0.18, hs.roof);
      n++;
    }
    // flags radiating from the roof down the slope
    for (let k = 0; k < 8; k++) {
      const a = face + (k / 8) * Math.PI * 2;
      const x = hill.x + Math.sin(a) * hill.r * 0.9, z = hill.z + Math.cos(a) * hill.r * 0.9;
      flags.string(roof, V(x, g(x, z) + 2, z), 0.04);
    }
    // a line of chortens at the foot of the hill
    for (let k = -2; k <= 2; k++) {
      const a = face + k * 0.16;
      const x = hill.x + Math.sin(a) * hill.r * 1.25, z = hill.z + Math.cos(a) * hill.r * 1.25;
      if (roadDist(x, z) > ROAD_HALF + 5 && colliders.free(x, z, 2)) colliders.add(x, z, chorten(M, g, x, z, 0.9));
    }
    finish(M);
  };
  monastery(L.hills.thiksey, low ? 18 : 26, 1.1);
  monastery(L.hills.chemrey, low ? 10 : 14, 0.8);

  // Shey: palace block over a field of chortens
  {
    const M = new Merge();
    const h = L.hills.shey;
    const face = facingRoad(h.x, h.z);
    const hs = house(M, g, h.x, h.z, face, rnd, { w: 22, d: 12, floors: 3, color: COL.white2 });
    colliders.add(h.x, h.z, hs.r, WHEELS);
    onFoot.add(h.x, h.z, face, hs.w + 0.18, hs.d + 0.18, hs.roof);
    M.add('rbox', COL.maroon, mat(h.x, hs.roof - 0.9, h.z, face, 8, 2.6, 6));
    M.add('cone', COL.gold, mat(h.x, hs.roof + 1.0, h.z, face + Math.PI / 4, 3, 1.3, 3));
    for (let k = 0; k < 9; k++) {
      const a = face + (k - 4) * 0.12;
      const x = h.x + Math.sin(a) * h.r * 1.35, z = h.z + Math.cos(a) * h.r * 1.35;
      if (roadDist(x, z) > ROAD_HALF + 5 && colliders.free(x, z, 1.6)) colliders.add(x, z, chorten(M, g, x, z, 0.7 + (k % 3) * 0.15));
    }
    flags.string(V(h.x, hs.roof + 1, h.z), V(h.x + 30, g(h.x + 30, h.z) + 2, h.z), 0.05);
    finish(M);
  }

  yield;
  // Leh Palace: a tall tapering mud-brick stack; Namgyal Tsemo above it
  {
    const M = new Merge();
    const h = L.hills.palace;
    const face = facingRoad(h.x, h.z);
    const px = h.x + Math.sin(face) * h.r * 0.42, pz = h.z + Math.cos(face) * h.r * 0.42;
    const base = g(px, pz);
    M.base = base - 8;
    const tiers: [number, number, number][] = [[34, 11, 20], [30, 9, 17], [25, 7, 14], [17, 5, 10]];
    let y = base - 8;
    tiers.forEach(([w, ht, d], t) => {
      const hh = t === 0 ? ht + 8 : ht;
      M.add('rbox', COL.ochre, mat(px, y + hh / 2, pz, face, w, hh, d), 0.04);
      onFoot.add(px, pz, face, w, d, y + hh + 0.42);
      const rows = Math.round(ht / 3);
      const cols = Math.floor(w / 3.4);
      for (let r = 0; r < rows; r++) for (let k = 0; k < cols; k++) {
        if (rnd() < 0.2) continue;
        const wy = y + (t === 0 ? 8 : 0) + 1.6 + r * 3, u = (k / (cols - 1) - 0.5) * w * 0.8;
        // the upper storeys carry wooden balconies (rabsal), the rest plain windows
        if (t >= 2 && r === rows - 1 && k % 3 === 1) {
          M.add('box', 0x4a3222, onFace(px, pz, face, 0, d / 2, u, wy, 0.55, 2.4, 1.7, 1.1), 0, K.wood);
          M.add('winFrame', 0x3e2a1d, onFace(px, pz, face, 0, d / 2, u, wy + 0.05, 1.12, 2.2, 1.4, 0.08), 0, K.wood);
          M.add('plane', 0x1b2127, onFace(px, pz, face, 0, d / 2, u, wy + 0.05, 1.105, 2.0, 1.25, 1), 0, K.glass);
          M.add('box', COL.brush, onFace(px, pz, face, 0, d / 2, u, wy + 1.0, 0.6, 2.7, 0.28, 1.3));
        } else ladakhWindow(M, px, pz, face, 0, d / 2, u, wy, 1.35, 0x3e2a1d, 0x8a3a26, false);
      }
      y += hh;
      M.add('box', COL.brush, mat(px, y + 0.2, pz, face, w + 0.3, 0.45, d + 0.3));
    });
    colliders.add(px, pz, 18, WHEELS);
    const tx = h.x - Math.sin(face) * h.r * 0.1, tz = h.z - Math.cos(face) * h.r * 0.1;
    const ty = g(tx, tz);
    M.add('rbox', COL.white, mat(tx, ty + 2, tz, face, 8, 8, 6));
    M.add('rbox', COL.maroon, mat(tx, ty + 6.8, tz, face, 8.2, 1.8, 6.2));
    onFoot.add(tx, tz, face, 8, 6);
    for (let k = 0; k < 10; k++) {
      const a = (k / 10) * Math.PI * 2;
      flags.string(V(tx, ty + 8.5, tz), V(tx + Math.sin(a) * 34, g(tx + Math.sin(a) * 34, tz + Math.cos(a) * 34) + 1.5, tz + Math.cos(a) * 34), 0.05);
    }
    finish(M);
  }

  yield;
  // Shanti Stupa: white dome on a two-tier platform
  {
    const M = new Merge();
    const h = L.hills.stupa;
    const y0 = g(h.x, h.z);
    M.add('rbox', COL.white, mat(h.x, y0 - 1, h.z, 0, 30, 6, 30));
    M.add('rbox', COL.white, mat(h.x, y0 + 3.2, h.z, 0, 22, 2.6, 22));
    M.add('hemi', COL.white, mat(h.x, y0 + 4.5, h.z, 0, 8, 8, 8));
    M.add('cyl', COL.gold, mat(h.x, y0 + 6.2, h.z, 0, 7.65, 0.6, 7.65));
    M.add('box', COL.white2, mat(h.x, y0 + 13, h.z, 0, 2.2, 1.6, 2.2));
    M.add('spire', COL.gold, mat(h.x, y0 + 13.8, h.z, 0, 4, 7, 4));
    colliders.add(h.x, h.z, 15, WHEELS);
    onFoot.add(h.x, h.z, 0, 30, 30, y0 + 2);
    onFoot.add(h.x, h.z, 0, 22, 22, y0 + 4.5);
    for (const turn of [0, Math.PI / 4]) onFoot.add(h.x, h.z, turn, 14.2, 14.2);
    finish(M);
  }

  const boards: number[][] = []; // where the road signs stand, and which way the road runs there: no tree may hide them
  yield;
  // --- Chang La: chortens, flags across the road, the BRO board (the rest of it: pass.ts) -----------------
  const pt = [0, 0, 0, 0, 0];
  {
    const M = new Merge();
    const s = L.sChangLa;
    L.road.at(s, pt);
    const [x, , z, tx, tz] = pt;
    const side = 1;
    const ox = -tz * side, oz = tx * side;
    const cx = x + ox * 17, cz = z + oz * 17;
    colliders.add(cx, cz, chorten(M, g, cx, cz, 1.3));
    maniWall(M, g, x + ox * 15 + tx * 12, z + oz * 15 + tz * 12, Math.atan2(-tz, tx), 12);
    colliders.add(x + ox * 15 + tx * 12, z + oz * 15 + tz * 12, 5, WHEELS);
    onFoot.add(x + ox * 15 + tx * 12, z + oz * 15 + tz * 12, Math.atan2(-tz, tx), 12, 1.5);
    // a house on the other side (the tea stall beside it is in pass.ts)
    const sx = x - ox * 16 - tx * 6, sz = z - oz * 16 - tz * 6;
    const hs = house(M, g, sx, sz, Math.atan2(tx, tz) - Math.PI / 2, rnd, { w: 7, d: 5, floors: 1, color: 0xb8c4c9 });
    colliders.add(sx, sz, hs.r, WHEELS);
    onFoot.add(sx, sz, Math.atan2(tx, tz) - Math.PI / 2, hs.w + 0.18, hs.d + 0.18, hs.roof);
    finish(M);
    // a web of flags from a mast by the chorten
    const mastTop = V(cx, g(cx, cz) + 9, cz);
    const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.14, 10, 8), new THREE.MeshLambertMaterial({ color: 0x5a4a3a }));
    mast.position.set(cx, g(cx, cz) + 4.5, cz);
    mast.castShadow = true;
    group.add(mast);
    for (let k = 0; k < 16; k++) {
      const a = (k / 16) * Math.PI * 2;
      const r = 14 + rnd() * 12;
      const ex = cx + Math.cos(a) * r, ez = cz + Math.sin(a) * r;
      if (roadDist(ex, ez) < ROAD_HALF + 2) continue;
      flags.string(mastTop, V(ex, g(ex, ez) + 0.8, ez), 0.04);
    }
    // three strings across the road between poles
    for (const ds of [-14, -4, 8]) {
      L.road.at(s + ds, pt);
      const [px, py, pz, ptx, ptz] = pt;
      const a = V(px - ptz * 7, py + 6.5, pz + ptx * 7), b = V(px + ptz * 7, py + 6.5, pz - ptx * 7);
      for (const p of [a, b]) {
        const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.1, 7, 6), mast.material);
        pole.position.set(p.x, g(p.x, p.z) + 3.2, p.z);
        pole.castShadow = true;
        group.add(pole);
        colliders.add(p.x, p.z, 0.3);
      }
      flags.string(a, b, 0.06);
    }
    // BRO board
    L.road.at(s - 30, pt);
    const sign = signboard([
      { text: 'CHANG LA', size: 92 },
      { text: 'ALTITUDE 5,360 M', size: 40 },
      { text: 'BORDER ROADS · PROJECT HIMANK', size: 24, color: '#3a3a3a' },
    ], '#f3c623', 5, 2.6);
    placeSign(sign, pt, -1, 7.6);
  }

  yield;
  // --- the summits: a cairn, a mast, and prayer flags down to the rocks round it -------------
  const wood = new THREE.MeshLambertMaterial({ color: 0x5a4a3a });
  /** where the summits' strings are tied down: a stone goes on each */
  const tied: { x: number; z: number }[] = [];
  const mastWithFlags = (x: number, z: number, high: number, n: number, near: number, far: number, sag: number, wide = 0.5, ends?: typeof tied) => {
    const y = g(x, z), m = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.11, high + 1, 7), wood);
    m.position.set(x, y + (high - 1) / 2, z);
    m.castShadow = true;
    group.add(m);
    for (let k = 0; k < n; k++) {
      const a = ((k + rnd() * 0.5) / n) * Math.PI * 2;
      let r = near + rnd() * (far - near);
      // (on a summit: no further than it hangs clear of the ground, which goes down over an edge)
      const at = (d: number) => g(x + Math.cos(a) * d, z + Math.sin(a) * d);
      const drags = () => {
        const top = y + high - 0.1, end = at(r) + 0.3, len = Math.hypot(r, top - end);
        for (let t = 0.3; t < 0.88; t += 0.08) if (top + (end - top) * t - Math.sin(t * Math.PI) * len * sag - at(r * t) < 0.5) return true;
        return false;
      };
      while (ends && r > 4.5 && drags()) r -= 0.4;
      const ex = x + Math.cos(a) * r, ez = z + Math.sin(a) * r;
      if (roadDist(ex, ez) < ROAD_HALF + 2 || lakeDist(ex, ez) < 2) continue;
      // (nor over the road that goes on along the lake)
      if (!ends && [0.25, 0.5, 0.75, 1].some((t) => T.offCut(x + Math.cos(a) * r * t, z + Math.sin(a) * r * t) < 1.5)) continue;
      flags.string(V(x, y + high - 0.1, z), V(ex, g(ex, ez) + 0.3, ez), sag);
      ends?.push({ x: ex, z: ez });
    }
    colliders.add(x, z, wide);
  };
  for (const p of peaks) { yield; mastWithFlags(p.x, p.z, 6.5, 9, 7, 13, 0.05, 1.25, tied); }
  // and in Spangmik, where the two roads meet by the lake
  {
    L.road.at(L.road.length, pt);
    const side = -L.riverSide, x = pt[0] + pt[3] * 7 - pt[4] * side * 9, z = pt[2] + pt[4] * 7 + pt[3] * side * 9;
    const away = lakeDist(x, z) > 6 ? 1 : -1, ex = pt[0] + pt[3] * 7 - pt[4] * side * 9 * away, ez = pt[2] + pt[4] * 7 + pt[3] * side * 9 * away;
    mastWithFlags(ex, ez, 8, 12, 9, 17, 0.05);
  }

  yield;
  // slogan boards up the climb, and the welcome board in Leh
  const slogans = [
    ['THIN AIR', 'GO EASY ON THE THROTTLE'],
    ['MOUNTAINS ARE PATIENT', 'BE PATIENT TOO'],
    ['HORN ON BENDS', 'SMILE ON STRAIGHTS'],
    ['SLOW DOWN', 'THE VIEW ISN\'T GOING ANYWHERE'],
  ];
  slogans.forEach(([a, b], k) => {
    L.road.at(L.sChangLa - L.sKm(30) + k * L.sKm(13), pt);
    placeSign(signboard([{ text: a, size: 54 }, { text: b, size: 34 }], '#f3c623', 4, 1.8), pt, k % 2 ? 1 : -1, 6.8);
  });
  L.road.at(40, pt);
  placeSign(signboard([{ text: 'JULLAY!', size: 90, color: '#7c2622' }, { text: 'WELCOME TO LEH · LADAKH', size: 38 }], '#f2ede1', 5, 2.4), pt, 1, 7.2);
  L.road.at(L.road.length - L.sKm(11), pt);
  placeSign(signboard([{ text: 'PANGONG TSO', size: 80 }, { text: '4,225 M · DRIVE SLOW, KEEP IT CLEAN', size: 30 }], '#e8f0f2', 5, 2.2), pt, 1, 7.2);

  function placeSign(sign: THREE.Group, p: number[], side: number, off: number, late = false) {
    const [x, , z, tx, tz] = p;
    const sx = x - tz * side * off, sz = z + tx * side * off;
    sign.position.set(sx, g(sx, sz) - 0.3, sz);
    // face whoever comes along the road, turned a little (the later ones towards the road's middle)
    sign.rotation.y = Math.atan2(-tx, -tz) + side * (late ? -0.3 : 0.5);
    group.add(sign);
    if (late) return colliders.later(sx, sz, 1.6);
    colliders.add(sx, sz, 1.6);
    boards.push([sx, sz, tx, tz]);
  }

  yield;
  // --- Spangmik camps on the lake shore ------------------------------------------
  const camps = planLakeCamps(L, T);
  /** Where tents once stood by chance. The camps are laid out in rows now (lakecamp.ts), but all that is dealt out after this
   *  is still dealt as if those stood there, so that nothing else on the map shifts; at the end they are taken away again. */
  const pitches: { x: number; z: number }[] = [];
  for (let tries = 0, n = 0; tries < 400 && n < 22; tries++) {
    const s = L.road.length - L.sKm(4) * rnd() - 10;
    L.road.at(s, pt);
    const side = rnd() < 0.7 ? -L.riverSide : L.riverSide;
    const off = 12 + rnd() * 26;
    const x = pt[0] - pt[4] * side * off, z = pt[2] + pt[3] * side * off;
    if (lakeDist(x, z) < 5 || roadDist(x, z) < ROAD_HALF + 7 || leant(x, z) > 0.25 || !colliders.free(x, z, 3)) continue;
    for (let k = 0; k < 3; k++) rnd();
    n++;
    if (lakeDist(x, z) < 14 && g(x, z) < L.lakeLevel + 0.6) continue;
    pitches.push({ x, z });
    colliders.add(x, z, 2);
  }

  yield;
  // --- the villages' trees, walls and fields ---------------------------------------
  const rockMat = rockMaterial(), wallMat = rockMaterial(true);
  // (on the low setting their leaves don't take shadows; small shrubs never do: they would mostly shadow themselves into black
  // blots)
  const scatter = new Scatter((geo) => (geo.attributes.leaf ? foliage(geo.userData.shape ?? 'round', low, geo.userData.off) : geo.userData.wall ? wallMat : geo.userData.scan ? scans!.material : rockMat), true,
    (geo) => !geo.userData.small && !(low && geo.attributes.leaf), low ? 0.75 : 1);
  scatter.keepOff = (x, z, r) => stops.at(x, z, r) !== null || camps.taken(x, z, r * 0.8)
    // (nor in the stream that runs over the road)
    || L.ford.offEdge(x, z) < r * 0.8 + 0.2
    // (nor on the road to Khardung La, nor on its steep sides, where nothing would stay; nor on a branch)
    || T.offCut(x, z) < r + 0.3 || (!fresh && T.riverland.gone(x, z)) || (T.khardung.near(x, z) && T.raised(x, z) > 0.5 && T.slopeAt(x, z) > Math.min(0.7, 0.75 / r));
  scatter.left.push(...gone);
  const pick = <T,>(a: T[]) => a[Math.floor(rnd() * a.length)];
  const C = (h: number) => new THREE.Color(h);
  const kinds = (kind: TreeKind, n: number, ...cols: number[]) => ({ geos: treeGeos(kind, n, low), cols: cols.map(C) });
  // (each with the greens it is seen in: poplars deep and a little blue, willows grey, apricots the darkest)
  const trees = {
    poplar: kinds('poplar', 3, 0x68793f, 0x5e7040, 0x728347, 0x647744, 0x6d7a45), broad: kinds('broad', 2, 0x5f7040, 0x697a48, 0x56683c),
    young: kinds('young', 2, 0x7a8a4e, 0x6f8149, 0x82914f), willow: kinds('willow', 3, 0x7f8d5c, 0x737f52, 0x8a9667),
    osier: kinds('osier', 2, 0x7b8a5d, 0x86946a, 0x707f55), apricot: kinds('apricot', 2, 0x4e6037, 0x586a3d, 0x47593a),
  };
  const bushes = treeGeos('bush', 2, low), shrubs = treeGeos('shrub', 2, low);
  const turning = [0xbfa850, 0xa99a48].map(C);
  const bushCols = [0x9aa683, 0x8b9876, 0xa3ab88].map(C);
  const shrubCols = [0xa7a079, 0x9a9470, 0xb2a580, 0x9d9270].map(C);
  const rockCols = [0x8b8076, 0x7a6d64, 0x9a8d7c, 0x6e6560].map(C);
  const treeScale = low ? 0.85 : 1;
  const plant = (x: number, z: number, kind: keyof typeof trees) => {
    if (roadDist(x, z) < ROAD_HALF + 4 || riverDist(x, z) < 11 || leant(x, z) > 0.3 || !colliders.free(x, z, kind === 'young' ? 0.4 : 1)) return false;
    // (on the banks between the fields, never in the crop)
    if (T.inField(x, z, 1.5)) return false;
    if (boards.some(([bx, bz, tx, tz]) => { const dx = x - bx, dz = z - bz, back = -(dx * tx + dz * tz); return back > -3 && back < 45 && Math.abs(dx * tz - dz * tx) < 5; })) return false;
    const s = kind === 'poplar' ? 0.72 + rnd() * 0.5 : 0.8 + rnd() * 0.4;
    scatter.add(pick(trees[kind].geos), mat(x, g(x, z) - 0.1, z, rnd() * 6.28, s, s * (0.9 + rnd() * 0.25), s), kind === 'poplar' && rnd() < 0.03 ? pick(turning) : pick(trees[kind].cols), kind === 'young' ? 900 : 1e9);
    colliders.add(x, z, kind === 'young' ? 0.2 : kind === 'osier' ? 0.8 : 0.45);
    return true;
  };
  // no crop grows against a house
  colliders.each((c) => { if (c.r > 1.2) T.noField(c.x, c.z, c.r); });
  const walls = makeWalls(low);
  for (const v of L.greens) {
    yield;
    const R = v.r * 1.9;
    // dry stone walls where the fields come down to the road, with a way in here and there
    for (const side of [-1, 1]) {
      const seg = 2.1, n = Math.floor((R * 2.2) / seg), offs: number[] = [];
      const spot = (k: number, off: number) => { L.road.at(v.s - R * 1.1 + k * seg, pt); return [pt[0] - pt[4] * side * off, pt[2] + pt[3] * side * off]; };
      for (let k = 0; k <= n; k++) {
        let off = 9.5;
        for (; off < 19; off += 0.5) { const [x, z] = spot(k, off); if (T.inField(x, z)) break; }
        offs.push(off < 19 ? off - 0.5 : 0);
      }
      const stop: number[][] = [];
      let gap = 0, next = 6 + Math.floor(rnd() * 8);
      for (let k = 1; k < n; k++) {
        if (--next < 0) { gap = 2; next = 7 + Math.floor(rnd() * 9); }
        if (gap-- > 0 || !offs[k - 1] || !offs[k] || !offs[k + 1] || (k + 2 <= n && !offs[k + 2])) continue;
        // (it runs smoothly, though the edge of the crop doesn't)
        const mean = (q: number) => { let a = 0, b = 0; for (let i = q - 3; i <= q + 3; i++) if (offs[i]) { a += offs[i]; b++; } return a / b; };
        const [x0, z0] = spot(k, mean(k)), [x1, z1] = spot(k + 1, mean(k + 1)), len = Math.hypot(x1 - x0, z1 - z0);
        const x = (x0 + x1) / 2, z = (z0 + z1) / 2;
        if (len > 3.4 || !colliders.free(x, z, 0.8) || roadDist(x, z) < ROAD_HALF + 4.5 || leant(x, z) > 0.25) continue;
        const y0 = g(x0, z0), y1 = g(x1, z1), turn = rnd() < 0.5 ? 1 : -1;
        const there = scatter.add(pick(walls), mat(x, (y0 + y1) / 2 - 0.08, z, Math.atan2(-(z1 - z0) * turn, (x1 - x0) * turn), (len / seg) * 1.02, 0.85 + rnd() * 0.25, 1, 0, Math.atan2(y1 - y0, len) * turn), C(0xa89c86).lerp(pick(rockCols), 0.4), 520);
        const ends = [[(x0 + x) / 2, (z0 + z) / 2], [(x1 + x) / 2, (z1 + z) / 2]];
        stop.push(...ends);
        if (!there) scatter.left.push(...ends.map(([x, z]) => ({ x, z }))); // (then nothing may stop you there either)
      }
      // (it stops a wheel; told only once it all stands, so that it isn't in its own way)
      for (const [x, z] of stop) colliders.add(x, z, 0.5);
    }
    yield;
    // poplars along the road, in runs, with the valley to be seen between them
    for (let s = v.s - v.r * 1.4; s < v.s + v.r * 1.4; s += 6) {
      L.road.at(s, pt);
      for (const side of [-1, 1]) {
        if (noiseAt(3, s / 70, side * 0.3 + 0.5) < 0.46 || rnd() < 0.12) continue;
        for (let k = 0, off = 9.6 + rnd(); k < 6; k++, off += 0.9) if (plant(pt[0] - pt[4] * side * off, pt[2] + pt[3] * side * off, rnd() < 0.86 ? 'poplar' : 'willow')) break;
      }
    }
    yield;
    // rows along the banks between the fields: poplars, or pollard willows (fewer away from the houses, so that the river
    // and the mountains across it are still in view)
    const home = 'green' in v;
    for (let row = 0, tries = 0; row < (low || !home ? 5 : 8) && tries < 200; tries++) {
      const a = rnd() * 6.28, r = Math.sqrt(rnd()) * v.r * 1.6;
      let x = v.x + Math.cos(a) * r, z = v.z + Math.sin(a) * r;
      const p = T.plotAt(x, z);
      if (!p.on || p.edge > 1.5) continue;
      row++;
      const kind = rnd() < 0.5 ? 'willow' : 'poplar', step = kind === 'willow' ? 4.2 : 3, dx = Math.cos(p.along), dz = Math.sin(p.along);
      for (let k = 0, n = 4 + Math.floor(rnd() * 8); k < n; k++) {
        plant(x + (rnd() - 0.5) * 0.5, z + (rnd() - 0.5) * 0.5, kind);
        x += dx * step; z += dz * step;
        // (keeping to the bank as it wanders)
        let best = 0, least = 99;
        for (let o = -1.6; o <= 1.6; o += 0.4) { const e = T.plotAt(x - dz * o, z + dx * o).edge + Math.abs(o) * 0.05; if (e < least) { least = e; best = o; } }
        x -= dz * best; z += dx * best;
      }
    }
    yield;
    // single ones about the village and out to the edge of the green
    for (let k = 0, left = v.r * 0.55 * treeScale; k < 600 && left > 0; k++) {
      const a = rnd() * 6.28, r = Math.sqrt(rnd()) * v.r * 1.8, q = rnd();
      if (plant(v.x + Math.cos(a) * r, v.z + Math.sin(a) * r, q < 0.34 ? 'poplar' : q < 0.54 ? 'broad' : q < 0.76 ? 'willow' : 'osier')) left--;
    }
    yield;
    // plots of young poplars, planted close in rows
    for (let grove = 0, tries = 0; grove < 2 && tries < 60; tries++) {
      const a = rnd() * 6.28, r = (0.5 + 0.9 * rnd()) * v.r, x = v.x + Math.cos(a) * r, z = v.z + Math.sin(a) * r, turn = rnd() * 3.14, c = Math.cos(turn), d = Math.sin(turn);
      if (T.inField(x, z) || leant(x, z) > 0.15 || roadDist(x, z) < 22 || !colliders.free(x, z, 7)) continue;
      grove++;
      for (let i = -5; i <= 5; i++) for (let j = -2; j <= 2; j++) {
        if (rnd() < 0.08) continue;
        const u = i * 1.5 + (rnd() - 0.5) * 0.4, w = j * 1.9 + (rnd() - 0.5) * 0.3;
        plant(x + u * c - w * d, z + u * d + w * c, 'young');
      }
    }
  }
  yield;
  // apricots by the houses, where it is low enough and warm enough for them
  for (const h of homes) {
    if (h.v !== 'Leh' && h.v !== 'Shey' && h.v !== 'Thiksey') continue;
    for (let k = 0, n = Math.floor(rnd() * 3); k < n; k++) { const a = rnd() * 6.28, r = 9 + rnd() * 6; plant(h.x + Math.cos(a) * r, h.z + Math.sin(a) * r, 'apricot'); }
  }
  // the sheaves of the fields already cut, set up to dry in rows
  const sheaf = [0, 1].map(stook);
  for (const v of L.greens) {
    yield;
    for (let x = v.x - v.r * 1.9; x < v.x + v.r * 1.9; x += 4.4) for (let z = v.z - v.r * 1.9; z < v.z + v.r * 1.9; z += 4.4) {
      const p = T.plotAt(x, z);
      if (!p.on || p.kind !== CUT || p.edge < 1.8 || rnd() < 0.25) continue;
      const a = x + (rnd() - 0.5) * 1.4, b = z + (rnd() - 0.5) * 1.4, s = 0.85 + rnd() * 0.3;
      scatter.add(pick(sheaf), mat(a, g(a, b) - 0.04, b, rnd() * 6.28, s, s, s), C(0xffffff), 420);
    }
  }
  const pr = [0, 0, 0, 0, 0];
  for (let s = 0; s < L.river.length; s += 9 / treeScale) {
    yield;
    L.river.at(s, pr);
    for (const side of [-1, 1]) {
      if (rnd() < 0.45) continue;
      const off = 13 + rnd() * 22, q = rnd();
      plant(pr[0] - pr[4] * side * off, pr[2] + pr[3] * side * off, q < 0.34 ? 'osier' : q < 0.62 ? 'willow' : q < 0.88 ? 'poplar' : 'broad');
    }
  }
  yield;
  // sea buckthorn thickets along the river banks
  const shrubAt = (x: number, z: number, set: THREE.BufferGeometry[], cols: THREE.Color[], sc: number) => {
    if (roadDist(x, z) < ROAD_HALF + 2.5 || riverDist(x, z) < 9 || lakeDist(x, z) < 3 || leant(x, z) > 0.42 || T.inField(x, z) || !colliders.free(x, z, 0.6)) return false;
    const s = sc * (0.7 + rnd() * 0.6);
    const shape = pick(set), place = mat(x, g(x, z) - 0.1, z, rnd() * 6.28, s, s * (0.8 + rnd() * 0.4), s), col = pick(cols);
    // (nothing grows on top of the passes)
    if (passAt(x, z) * passHigh(place.elements[13]) < 0.4 && (T.raised(x, z) < 1 || place.elements[13] < 110)) scatter.add(shape, place, col, set === shrubs ? 330 : 800);
    return true;
  };
  for (let s = 0; s < L.river.length; s += (low ? 15 : 12)) {
    yield;
    L.river.at(s, pr);
    const side = rnd() < 0.5 ? -1 : 1, off = 10 + rnd() * 16;
    const cx = pr[0] - pr[4] * side * off, cz = pr[2] + pr[3] * side * off;
    for (let k = 0, n = 2 + Math.floor(rnd() * 5); k < n; k++) shrubAt(cx + (rnd() - 0.5) * 7, cz + (rnd() - 0.5) * 7, bushes, bushCols, 1);
  }
  yield;
  // dry shrubs dotted over the desert either side of the road
  const shrubNoise = new Simplex2(77);
  for (let k = 0, placed = 0; k < 30000 && placed < (low ? 2600 : 3200); k++) {
    if (k % 128 === 0) yield;
    const s = rnd() * L.road.length;
    L.road.at(s, pt);
    const side = rnd() < 0.5 ? -1 : 1;
    const off = ROAD_HALF + 4 + Math.pow(rnd(), 1.5) * 110;
    const x = pt[0] - pt[4] * side * off, z = pt[2] + pt[3] * side * off;
    // (in clumps, and along the stream beds, where there is water underneath)
    if (shrubNoise.noise(x / 60, z / 60) * 0.5 + shrubNoise.noise(x / 13, z / 13) * 0.6 + T.bedAt(x + 5, z + 5) * 0.4 < 0.22) continue;
    if (T.heightAt(x, z, T.before) > 230) continue;
    if (shrubAt(x, z, shrubs, shrubCols, 1)) placed++;
  }

  yield;
  // --- boulders on the valley floors and scree ----------------------------------
  const spots = passSpots(L);
  const rockGeos = scans?.boulders ?? makeRocks(3, low ? 1 : 2);
  const stoneGeos = scans ? scans.boulders.slice(0, 2) : makeRocks(2, 0), PALE = new THREE.Color(0.4, 0.37, 0.34);
  const noise = new Simplex2(4);
  const tint = new THREE.Color();
  let solid = (x: number, z: number, r: number) => colliders.add(x, z, r);
  const boulder = (x: number, z: number, sc: number, clear: number) => {
    // the road doubles back on itself at hairpins: keep clear of every leg, not just this one
    if (roadDist(x, z) < ROAD_HALF + clear + sc || riverDist(x, z) < 12 || lakeDist(x, z) < 4 || !colliders.free(x, z, sc > 1.1 ? 1.5 : 0.3) || T.inField(x, z)) return false;
    // set deeper into a slope, so its lower side isn't left hanging in the air; on the steepest only small ones hold
    if (sc * leant(x, z) > 0.75) return false;
    const lean = T.slopeAt(x, z);
    // (a big one lies flat; a tilted one is sunk until its raised side is in the ground too) and it wears the dust of
    // the ground it lies on
    const tip = 0.5 * Math.min(1, 0.5 / sc), rx = (rnd() - 0.5) * tip * 2, rz = (rnd() - 0.5) * tip * 2;
    const dusty: number[] = [];
    T.skin(x, z, dusty, []);
    const c = tint.setRGB(dusty[0], dusty[1], dusty[2]).multiplyScalar(0.92).lerp(pick(rockCols), 0.45);
    // (a big one at the edge of a gully goes down as far as the ground does under it)
    let foot = g(x, z);
    if (sc > 1) { const flat = T.heightAt(x, z, T.lie); for (let a = 0; a < 8; a++) { const u = x + Math.cos(a * 0.785) * sc * 0.8, w = z + Math.sin(a * 0.785) * sc * 0.8; foot = Math.min(foot, g(x, z) + (g(u, w) - T.heightAt(u, w, T.lie)) - (g(x, z) - flat)); } }
    const shape = pick(sc < 0.6 ? stoneGeos : rockGeos), place = mat(x, foot - sc * (0.2 + 0.45 * lean + 0.75 * Math.max(Math.abs(rx), Math.abs(rz))), z, rnd() * 6.28, sc * (0.8 + rnd() * 0.5), sc * (0.7 + rnd() * 0.5), sc, rx, rz);
    if (spots.cleared(x, z, sc)) return true; // (where people stop at Chang La they have been moved aside)
    if (sc > 0.45) place.elements[13] -= Math.min(sc * 0.6, showing(T, shape, place)); // (a scanned one is open underneath)
    scatter.add(shape, place, c, sc * 480);
    if (sc > 1.1) solid(x, z, sc * 0.8);
    return true;
  };
  for (let k = 0, placed = 0; k < 9000 && placed < (low ? 1100 : 1300); k++) {
    if (k % 128 === 0) yield;
    L.road.at(rnd() * L.road.length, pt);
    const side = rnd() < 0.5 ? -1 : 1;
    const off = ROAD_HALF + 6 + Math.pow(rnd(), 1.6) * 140;
    const x = pt[0] - pt[4] * side * off, z = pt[2] + pt[3] * side * off;
    // thickest where they have rolled to: at the foot of the slopes, and in the stream beds
    const lean = leant(x, z);
    if (noise.noise(x / 80, z / 80) + 0.9 * T.bedAt(x, z) + (lean > 0.12 && lean < 0.5 ? 0.35 : 0) < 0.12) continue;
    if (boulder(x, z, 0.4 + Math.pow(rnd(), 3) * 2.6, 2)) placed++;
  }
  yield;
  // the cairns under the summits' masts: a ring on the ground, each stone on its own, and the rest leaning in on top of it
  for (const p of peaks) for (let k = 0; k < 26; k++) {
    const up = Math.floor(k / 9), a = k * 2.4, r = (1.15 - up * 0.42) * (0.75 + rnd() * 0.4), x = p.x + Math.cos(a) * r, z = p.z + Math.sin(a) * r, sc = 0.42 + rnd() * 0.2;
    scatter.add(pick(stoneGeos), mat(x, g(x, z) + up * 0.36, z, rnd() * 6.28, sc, sc * 0.9, sc, 0, 0), pick(rockCols), 500);
  }
  const own = mulberry32(5150);
  /** how high a stone lies that has no gap under it, also where the ground slopes */
  const bedded = (x: number, z: number, r: number) => { let y = g(x, z); for (let a = 0; a < 6; a++) y = Math.min(y, g(x + Math.cos(a * 1.047) * r, z + Math.sin(a * 1.047) * r)); return y; };
  for (const p of peaks) for (let k = 0; k < 5; k++) { // (what the ring is filled with)
    const a = k * 1.257, x = p.x + Math.cos(a) * 0.45, z = p.z + Math.sin(a) * 0.45, sc = 0.5 + own() * 0.12;
    scatter.add(stoneGeos[k % 2], mat(x, g(x, z) + 0.12, z, own() * 6.28, sc, sc, sc, 0, 0), rockCols[Math.floor(own() * rockCols.length)], 500);
  }
  // the rock that shows through round the edge of the level place, half in the ground
  for (const c of T.crowns) for (let k = 0; k < 11; k++) {
    const a = own() * 6.28, sc = 0.35 + own() ** 2 * 0.75, wide = 0.8 + own() * 0.7;
    let r = 3;
    while (r < 12 && c.off(c.x + Math.cos(a) * r, c.z + Math.sin(a) * r) < 0.3) r += 0.25;
    r += own() * 3.4;
    const x = c.x + Math.cos(a) * r, z = c.z + Math.sin(a) * r;
    scatter.add(rockGeos[k % 3], mat(x, bedded(x, z, sc * wide * 0.7) + sc * 0.06, z, own() * 6.28, sc * wide, sc * 0.8, sc, 0, 0), rockCols[Math.floor(own() * rockCols.length)], 500);
  }
  for (const e of tied) {
    const sc = 0.4 + own() * 0.16;
    scatter.add(stoneGeos[Math.floor(own() * 2)], mat(e.x, bedded(e.x, e.z, sc * 0.7) + sc * 0.28, e.z, own() * 6.28, sc * 1.15, sc, sc, 0, 0), rockCols[Math.floor(own() * rockCols.length)], 500);
  }
  yield;
  // stones, a fist to a football: strewn thickly in the stream beds and in patches, thinly everywhere else
  for (let k = 0, placed = 0; k < 90000 && placed < (low ? 21000 : 26000); k++) {
    if (k % 128 === 0) yield;
    L.road.at(rnd() * L.road.length, pt);
    const side = rnd() < 0.5 ? -1 : 1;
    const off = ROAD_HALF + 1.2 + Math.pow(rnd(), 1.4) * 95;
    const x = pt[0] - pt[4] * side * off, z = pt[2] + pt[3] * side * off;
    const much = T.bedAt(x, z) * 0.9 + THREE.MathUtils.smoothstep(noise.noise(x / 31 + 5, z / 31) * 0.6 + noise.noise(x / 9, z / 9) * 0.4, 0.05, 0.5) * 0.7 + 0.08;
    if (rnd() > much) continue;
    if (boulder(x, z, 0.12 + Math.pow(rnd(), 2.2) * 0.42, 0.7)) placed++;
  }
  yield;
  // and beside the road to Khardung La: boulders, stones, and shrubs on its lower half
  {
    const { road, sTop } = L.side;
    solid = (x, z, r) => colliders.later(x, z, r);
    const beside = (upTo: number, near: number, power: number, far: number) => {
      road.at(rnd() * upTo, pt);
      const side = rnd() < 0.5 ? -1 : 1, off = ROAD_HALF + near + Math.pow(rnd(), power) * far;
      return [pt[0] - pt[4] * side * off, pt[2] + pt[3] * side * off];
    };
    // (not on another leg of the road, nor where people stop on top)
    const free = (x: number, z: number, r: number) => T.inBounds(x, z, 6) && T.offCut(x, z) > r && !(road.nearest(x, z, 15 + r, nr) && nr.s > sTop - 62);
    for (let k = 0, placed = 0; k < 2600 && placed < (low ? 230 : 280); k++) {
      if (k % 128 === 0) yield;
      const [x, z] = beside(road.length, 5, 1.6, 120), sc = 0.4 + Math.pow(rnd(), 3) * 2.4, lean = T.slopeAt(x, z);
      if (noise.noise(x / 80, z / 80) + 0.9 * T.bedAt(x, z) + (lean > 0.12 && lean < 0.5 ? 0.35 : 0) < 0.12 || !free(x, z, 2 + sc)) continue;
      if (boulder(x, z, sc, 2)) placed++;
    }
    for (let k = 0, placed = 0; k < 18000 && placed < (low ? 4000 : 5000); k++) {
      if (k % 128 === 0) yield;
      const [x, z] = beside(road.length, 1.2, 1.4, 80), sc = 0.12 + Math.pow(rnd(), 2.2) * 0.42;
      const much = T.bedAt(x, z) * 0.9 + THREE.MathUtils.smoothstep(noise.noise(x / 31 + 5, z / 31) * 0.6 + noise.noise(x / 9, z / 9) * 0.4, 0.05, 0.5) * 0.7 + 0.08;
      if (rnd() > much || !free(x, z, 0.7 + sc)) continue;
      if (boulder(x, z, sc, 0.7)) placed++;
    }
    for (let k = 0, placed = 0; k < 6000 && placed < (low ? 380 : 480); k++) {
      if (k % 128 === 0) yield;
      const [x, z] = beside(640, 4, 1.5, 90);
      if (shrubNoise.noise(x / 60, z / 60) * 0.5 + shrubNoise.noise(x / 13, z / 13) * 0.6 < 0.16 || T.slopeAt(x, z) > 0.5 || !free(x, z, 2)) continue;
      if (shrubAt(x, z, shrubs, shrubCols, 1)) placed++;
    }
  }
  // the same beside the road up the Indus (not in Upshi, nor on its ledge), and beside the one to Hemis (not in the river, nor in the monastery's gorge)
  const along = function* (road: Polyline, share: number, kept: (x: number, z: number, r: number) => boolean) {
    const beside = (near: number, power: number, far: number) => {
      road.at(road.start + rnd() * (road.length - road.start), pt);
      const side = rnd() < 0.5 ? -1 : 1, off = ROAD_HALF + near + Math.pow(rnd(), power) * far;
      return [pt[0] - pt[4] * side * off, pt[2] + pt[3] * side * off];
    };
    const free = (x: number, z: number, r: number) => T.inBounds(x, z, 6) && T.offCut(x, z) > r && !kept(x, z, r);
    for (let k = 0, placed = 0; k < 1500 * share && placed < (low ? 90 : 110) * share; k++) {
      if (k % 128 === 0) yield;
      const [x, z] = beside(4, 1.5, 90), sc = 0.4 + Math.pow(rnd(), 3) * 2.2, lean = T.slopeAt(x, z);
      if (noise.noise(x / 80, z / 80) + 0.9 * T.bedAt(x, z) + (lean > 0.12 && lean < 0.5 ? 0.35 : 0) < 0.12 || !free(x, z, 1.5 + sc)) continue;
      if (boulder(x, z, sc, 2)) placed++;
    }
    for (let k = 0, placed = 0; k < 9000 * share && placed < (low ? 1600 : 2000) * share; k++) {
      if (k % 128 === 0) yield;
      const [x, z] = beside(1.2, 1.4, 60), sc = 0.12 + Math.pow(rnd(), 2.2) * 0.42;
      const much = T.bedAt(x, z) * 0.9 + THREE.MathUtils.smoothstep(noise.noise(x / 31 + 5, z / 31) * 0.6 + noise.noise(x / 9, z / 9) * 0.4, 0.05, 0.5) * 0.7 + 0.1;
      if (rnd() > much || !free(x, z, 0.5 + sc)) continue;
      if (boulder(x, z, sc, 0.7)) placed++;
    }
    for (let k = 0, placed = 0; k < 4000 * share && placed < (low ? 180 : 220) * share; k++) {
      if (k % 128 === 0) yield;
      const [x, z] = beside(3.5, 1.4, 60);
      if (shrubNoise.noise(x / 60, z / 60) * 0.5 + shrubNoise.noise(x / 13, z / 13) * 0.6 < 0.1 || T.slopeAt(x, z) > 0.6 || !free(x, z, 1.5)) continue;
      if (shrubAt(x, z, shrubs, shrubCols, 1)) placed++;
    }
  };
  yield* along(L.upshi.branch.road, 1, (x, z) => { const { branch: { road }, at } = L.upshi; return road.nearest(x, z, 30, nr) && nr.s > road.start + at - 50; });
  yield* along(L.hemis.branch.road, 0.55, (x, z, r) => L.river.nearest(x, z, 24 + r, nr) || (x < L.hemis.park.x + 40 && z > L.hemis.park.z - 58));
  // and beside the trail above Spangmik (not down among the tents)
  yield* along(L.trail.branch.road, 1.6, (x, z, r) => roadDist(x, z) < 34 + r || lakeDist(x, z) < 30);
  // and beside the road up the Indus and over the plains, from its own pack, so that nothing after it is dealt otherwise
  {
    const pack = rnd;
    rnd = mulberry32(1962); fresh = true;
    yield* along(L.plains.branch.road, 4.6, (x, z, r) => T.riverland.wet(x, z) < 11 + r || roadDist(x, z) < 34 + r || lakeDist(x, z) < 5 || L.upshi.branch.road.nearest(x, z, 40, nr));
    rnd = pack; fresh = false;
  }
  const lying = (m: THREE.Matrix4, shade: number, snow?: boolean) => {
    const geo = snow ? stoneGeos[0] : rockGeos[Math.floor(shade * 2.999)];
    if (snow) scatter.add(geo, m, tint.setRGB(0.8, 0.84, 0.9), 90);
    else scatter.add(geo, m, tint.copy(rockCols[Math.floor(shade * 97) % 4]).multiplyScalar(0.8 + 0.3 * ((shade * 31) % 1)), 700);
    return geo;
  };
  yield;
  const pass = buildPass(L, T, colliders, low, material, flags, lying);
  group.add(pass.group);
  let party!: Party;
  {
    const keepOff = scatter.keepOff;
    scatter.keepOff = null; // (what lies on top of Khardung La is meant to lie there)
    group.add(buildKhardungTop(L, T, colliders, low, material, flags, lying));
    const plant = (x: number, z: number, kind: 'poplar' | 'willow', chance: () => number) => {
      const { geos, cols } = trees[kind], s = 0.75 + chance() * 0.4;
      scatter.add(geos[Math.floor(chance() * geos.length)], mat(x, g(x, z) - 0.1, z, chance() * 6.28, s, s * (0.9 + chance() * 0.25), s), cols[Math.floor(chance() * cols.length)]);
      colliders.later(x, z, 0.45);
    };
    yield;
    group.add(buildUpshi(L, T, colliders, low, material, flags, plant));
    yield;
    group.add(buildHemis(L, T, colliders, low, material, flags, plant));
    yield;
    for (const b of L.roads.branches) if (b.rough) edgeStones(b);
    yield;
    group.add(buildTrailMarks(L, T, colliders, low, material, flags, lying, (m, shade) => scatter.add(stoneGeos[shade < 0.5 ? 0 : 1], m, tint.copy(rockCols[Math.floor(shade * 97) % 4]).lerp(PALE, 0.65).multiplyScalar(0.8 + 0.4 * ((shade * 31) % 1)), 60)));
    yield;
    party = yield* buildParty(L, T, colliders, low, material, flags, lying);
    group.add(party.group);
    scatter.keepOff = keepOff;
  }
  /** Rocks rolled to the edge of a rough trail, and of the yard at its end, wherever the ground falls away beside it. */
  function edgeStones({ road, yards = [] }: Branch) {
    const chance = mulberry32(2027), all = { d: 0, s: 0, y: 0, i: 0, side: 1, tx: 1, tz: 0 };
    /** a place on the edge, which way is out from it, and how high the ground is that it is the edge of */
    const rock = (x: number, z: number, ox: number, oz: number, y: number) => {
      const size = 0.2 + chance() ** 2.5 * 0.42, turn = chance() * 6.28, out = chance() * 0.7, wide = 1 + chance() * 0.45, shade = chance();
      if (y - g(x + ox * 7.5, z + oz * 7.5) < 3 || chance() < 0.1) return; // (one or two have gone over)
      x += ox * out; z += oz * out;
      if (L.roads.nearest(x, z, ROAD_HALF + 1, all) && all.d < ROAD_HALF + 0.5) return;
      lying(mat(x, g(x, z) + size * 0.25, z, turn, size * wide, size * (0.75 + shade * 0.4), size, shade - 0.5, 0.35 - out * 0.9), shade);
      colliders.later(x, z, size * wide * 0.85);
    };
    for (const side of [-1, 1]) for (let s = road.start + 20; s < road.length; s += 0.9 + chance() * 1.7) {
      const [x, y, z, tx, tz] = road.at(s, pt), ox = -tz * side, oz = tx * side;
      if (!stops.at(x + ox * (ROAD_HALF + 0.9), z + oz * (ROAD_HALF + 0.9), 0.5) && !yards.some((q) => Math.abs(x - q.x) < q.w / 2 && Math.abs(z - q.z) < q.d / 2)) rock(x + ox * (ROAD_HALF + 0.9), z + oz * (ROAD_HALF + 0.9), ox, oz, y);
    }
    for (const q of yards) {
      const c = Math.cos(q.ry), n = Math.sin(q.ry);
      for (const [ox, oz, half, long] of [[1, 0, q.w / 2, q.d / 2], [-1, 0, q.w / 2, q.d / 2], [0, 1, q.d / 2, q.w / 2], [0, -1, q.d / 2, q.w / 2]]) for (let a = -long + 1; a < long; a += 0.9 + chance() * 1.7) {
        const u = ox * (half - 0.7) + Math.abs(oz) * a, v = oz * (half - 0.7) + Math.abs(ox) * a;
        rock(q.x + u * c + v * n, q.z - u * n + v * c, ox * c + oz * n, -ox * n + oz * c, q.y);
      }
    }
  }
  yield;
  // which way to go, in Leh; then up the road to the pass. Each where no tree or house hides it
  {
    const board = (road: Polyline, from: number, to: number, sides: number[], sign: THREE.Group) => {
      for (let s = from; s < to; s += 1.5) for (const side of sides) {
        road.at(s, pt);
        const [x, , z, tx, tz] = pt, off = 7, sx = x - tz * side * off, sz = z + tx * side * off;
        let seen = colliders.free(sx, sz, 2.2) && (road !== L.road || T.offCut(sx, sz) > 1);
        for (let k = 1; k <= 7 && seen; k++) seen = colliders.free(sx - tx * k * 3 - tz * -side * k * 0.75, sz - tz * k * 3 + tx * -side * k * 0.75, 1.3);
        if (!seen) continue;
        placeSign(sign, pt, side, off, true);
        return;
      }
    };
    const km = (m: number) => Math.round((m * H_SCALE) / 1000);
    board(L.road, 27, 90, [-1, 1], signboard([{ text: `PANGONG TSO · ${km(L.road.length)} KM`, size: 44 }, { text: 'STRAIGHT ON', size: 28, color: '#3a3a3a' },
      { text: `KHARDUNG LA · ${km(L.side.sTop)} KM`, size: 44 }, { text: 'BEHIND YOU: TURN ROUND', size: 28, color: '#3a3a3a' }], '#f3c623', 4.4, 2.3));
    board(L.side.road, 26, 100, [-1, 1], signboard([{ text: `KHARDUNG LA · ${km(L.side.sTop)} KM`, size: 48 }, { text: 'THE HIGH PASS ABOVE LEH', size: 34 }], '#f3c623', 4, 1.6));
    [['THE HIGHER YOU GO', 'THE SLOWER YOU SHOULD'], ['ALMOST IN THE SKY', 'MIND THE EDGE']].forEach(([a, b], k) =>
      board(L.side.road, 300 + k * 430, 400 + k * 430, k ? [1, -1] : [-1, 1], signboard([{ text: a, size: 46 }, { text: b, size: 36 }], '#f3c623', 4, 1.8)));
    // and at Karu, where the road up the Indus goes straight on: a board between the two roads, and one on each way out of there
    const { branch: { road: up }, at: upshi } = L.upshi;
    for (let m = 20; m < 160; m += 2) {
      const [x, , z, tx, tz] = up.at(up.start + m, pt);
      if (roadDist(x, z) < 14) continue;
      const q = L.road.at(nr.s), sx = (x + q[0]) / 2, sz = (z + q[2]) / 2, sign = signboard([{ text: '\u2190 CHANG LA · PANGONG TSO', size: 33 }, { text: '\u2191 UPSHI · MANALI ROAD', size: 33 }], '#f3c623', 3.8, 1.4);
      sign.position.set(sx, g(sx, sz) - 0.3, sz);
      sign.rotation.y = Math.atan2(-(tx + q[3]), -(tz + q[4]));
      group.add(sign);
      colliders.later(sx, sz, 1.5);
      break;
    }
    board(up, up.start + 66, up.start + 150, [-1, 1], signboard([{ text: `UPSHI · ${km(upshi)} KM`, size: 54 }, { text: 'UP THE INDUS', size: 34, color: '#3a3a3a' }], '#f3c623', 3.2, 1.4));
    board(up, up.start + 210, up.start + 310, [-1], signboard([{ text: 'THE RIVER IS IN NO HURRY', size: 36 }, { text: 'WHY ARE YOU?', size: 40 }], '#f3c623', 3.8, 1.5));
    // a little before that, the turn to Hemis: a board on the right of the road you come by, with the way in open behind it, one on
    // the way there, and one at its end for those who come back
    {
      const way = L.hemis.branch.road, leaves = L.roads.trunk(way.start), [x, , z, tx, tz] = L.road.at(leaves - 17, pt);
      let sx = 0, sz = 0;
      for (let off = 6.5; off < 10; off += 0.5) { sx = x - tz * off; sz = z + tx * off; if (roadDist(sx, sz) > ROAD_HALF + 2.4) break; }
      const turn = signboard([{ text: 'HEMIS MONASTERY \u2192', size: 42 }, { text: `${km(L.hemis.at)} KM · OVER THE INDUS`, size: 34, color: '#3a3a3a' }], '#f3c623', 3.4, 1.4);
      turn.position.set(sx, g(sx, sz) - 0.3, sz);
      turn.rotation.y = Math.atan2(-tx, -tz) - 0.2;
      group.add(turn);
      colliders.later(sx, sz, 1.3);
      board(way, way.start + 132, way.start + 176, [1, -1], signboard([{ text: 'YOU CAN\'T SEE IT YET', size: 40 }, { text: 'THAT WAS THE IDEA', size: 40 }], '#f3c623', 3.6, 1.5));
      const b = way.at(way.start + 26, pt), bx = b[0] - b[4] * 7, bz = b[2] + b[3] * 7, back = signboard([{ text: '\u2190 LEH', size: 48 }, { text: 'PANGONG · UPSHI \u2192', size: 42 }], '#f3c623', 3.2, 1.4);
      back.position.set(bx, g(bx, bz) - 0.3, bz);
      back.rotation.y = Math.atan2(b[3], b[4]) - 0.3;
      group.add(back);
      colliders.later(bx, bz, 1.4);
    }
    // in Spangmik, where the trail turns off between the tents: a board before the turn, and one at its end for those who come down
    {
      const way = L.trail.branch.road, leaves = L.roads.trunk(way.start), side = Math.sign((way.at(way.start + 24, pt)[0] - L.road.at(leaves)[0]) * -L.road.at(leaves)[4] + (pt[2] - L.road.at(leaves)[2]) * L.road.at(leaves)[3]);
      const stand = (sign: THREE.Group, x: number, z: number, ry: number) => { sign.position.set(x, g(x, z) - 0.3, z); sign.rotation.y = ry; group.add(sign); colliders.later(x, z, 1.4); };
      const top = signboard([{ text: `SPANGMIK TOP ${side > 0 ? '\u2192' : '\u2190'}`, size: 46 }, { text: `${(Math.round(toRealAlt(L.trail.yard.y) / 10) * 10).toLocaleString('en-IN')} M · ROUGH TRAIL`, size: 34, color: '#3a3a3a' }], '#f3c623', 3.4, 1.4);
      spot: for (let back = 16; back < 34; back += 2) for (let off = 7; off < 10; off += 0.5) {
        const [x, , z, tx, tz] = L.road.at(leaves - back, pt), sx = x - tz * side * off, sz = z + tx * side * off;
        if (!colliders.free(sx, sz, 2) || T.offCut(sx, sz) < 1.5) continue;
        stand(top, sx, sz, Math.atan2(-tx, -tz) - 0.2 * side);
        break spot;
      }
      spot: for (let m = 30; m < 60; m += 2) for (const to of [1, -1]) {
        const [x, , z, tx, tz] = way.at(way.start + m, pt), sx = x - tz * to * 7, sz = z + tx * to * 7;
        if (!colliders.free(sx, sz, 2) || roadDist(sx, sz) < 8) continue;
        stand(signboard([{ text: '\u2190 LEH', size: 48 }, { text: 'THE LAKE \u2192', size: 42 }], '#f3c623', 3, 1.4), sx, sz, Math.atan2(tx, tz) + 0.25 * to);
        break spot;
      }
      board(way, way.start + 505, way.start + 545, [-1, 1], signboard([{ text: 'NO HURRY UP HERE', size: 42 }, { text: 'THE LAKE WILL WAIT', size: 42 }], '#f3c623', 3.6, 1.5));
    }
    // (for those who come back down)
    {
      const [x, , z, tx, tz] = up.at(up.start + 92, pt), sx = x - tz * 7, sz = z + tx * 7, sign = signboard([{ text: '\u2191 LEH', size: 52 }, { text: 'PANGONG TSO \u2192', size: 46 }], '#f3c623', 3.2, 1.4);
      sign.position.set(sx, g(sx, sz) - 0.3, sz);
      sign.rotation.y = Math.atan2(tx, tz) - 0.3;
      group.add(sign);
      colliders.later(sx, sz, 1.4);
    }
  }
  yield;
  // the rock of the mountains themselves (after all else has its place: it goes where nothing is)
  if (scans) {
    const tops = [...T.crowns], kept = (x: number, z: number, r: number) => roadDist(x, z) < ROAD_HALF + 7 + r || T.offCut(x, z) < 6 + r || riverDist(x, z) < 14 + r || lakeDist(x, z) < 6 + r || T.inField(x, z) || tops.some((c) => Math.hypot(c.x - x, c.z - z) < 14 + r)
      || !colliders.free(x, z, r + 1);
    yield* strewRocks({ T, scatter, kept, solid: (x, z, r) => colliders.later(x, z, r) }, scans, low);
  }
  yield;
  group.add(scatter.build());
  yield;
  colliders.drop((c) => c.r === 2 && pitches.some((p) => p.x === c.x && p.z === c.z));
  group.add(yield* buildLakeCamps(camps, T, colliders, low, material, flags));

  yield;
  const flagGroup = flags.build();
  group.add(flagGroup);

  return { group, scatter, pass, party, lamp: flags.uniforms, rocks: { geo: rockGeos, mat: scans?.material ?? (rockMat as THREE.Material) }, update: (t: number, camera: THREE.PerspectiveCamera, viewH: number, lamps: THREE.SpotLight, grey: number) => { flags.uniforms.uTime.value = t; flags.lamps(lamps); pass.update(t, camera, viewH, grey); floraTime.value = t; scatter.update(camera); showSmallParts(camera.position, low ? 280 : 500); } };
}

/** Lengths of dry stone wall, 2.1 m by about 0.75: five courses of flat stones. */
function makeWalls(low: boolean) {
  const build = (variant: number, plain: boolean) => {
    const rnd = mulberry32(900 + variant * 13), pos: number[] = [], nor: number[] = [], col: number[] = [];
    const a = new THREE.Vector3(), b = new THREE.Vector3();
    const block = (x0: number, x1: number, y0: number, y1: number, z0: number, z1: number, rough: number, shade: number) => {
      const warm = (rnd() - 0.35) * 0.08; // some stones are brown, some grey
      const p = [0, 1, 2, 3, 4, 5, 6, 7].map((k) => new THREE.Vector3(k & 1 ? x1 : x0, k & 2 ? y1 : y0, k & 4 ? z1 : z0).addScaledVector(new THREE.Vector3(rnd() - 0.5, rnd() - 0.5, rnd() - 0.5), rough));
      for (const [i, j, k, l] of [[4, 5, 7, 6], [1, 0, 2, 3], [5, 1, 3, 7], [0, 4, 6, 2], [6, 7, 3, 2]]) for (const t of [[i, j, k], [i, k, l]]) {
        const n = new THREE.Vector3().crossVectors(a.subVectors(p[t[1]], p[t[0]]), b.subVectors(p[t[2]], p[t[0]])).normalize();
        for (const q of t) { pos.push(p[q].x, p[q].y, p[q].z); nor.push(n.x, n.y + 0.35, n.z); // (the light the ground throws up on it)
          const c = shade * (0.6 + 0.4 * THREE.MathUtils.smoothstep(p[q].y, 0, 0.5)); col.push(c * (1 + warm), c, c * (1 - 1.6 * warm));
        }
      }
    };
    if (plain) {
      // (far off, or on a slow machine: a few big stones on a plain foot)
      block(-1.05, 1.05, -0.3, 0.36, -0.25, 0.25, 0.03, 0.85);
      for (let x = -1.05, k = 0; k < 4; k++) { const w = k === 3 ? 1.05 - x : 0.38 + rnd() * 0.24; block(x, x + w, 0.34, 0.68 + rnd() * 0.08, -0.22, 0.22, 0.05, 0.75 + rnd() * 0.3); x += w; }
    }
    else {
      block(-1.05, 1.05, -0.3, 0.6, -0.17, 0.17, 0, 0.3); // (the dark between the stones)
      for (let c = 0, y = -0.3; c < 5; c++) {
        const up = y + [0.4, 0.17, 0.15, 0.15, 0.13][c], d = 0.27 - c * 0.02;
        for (let x = -1.08 + rnd() * 0.1; x < 0.98;) {
          const w = Math.min(0.18 + rnd() * 0.3, 1.08 - x);
          block(x + 0.008, x + w - 0.008, y + 0.006, up + (c === 4 ? (rnd() - 0.4) * 0.08 : (rnd() - 0.5) * 0.03), -d - rnd() * 0.05, d + rnd() * 0.05, 0.055, 0.7 + rnd() * 0.45);
          x += w;
        }
        y = up;
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    geo.userData.wall = true;
    return geo;
  };
  return [0, 1, 2].map((k) => { const geo = build(k, low); geo.userData.small = true; geo.userData.far = build(k, true); return geo; });
}

/** Boulders: lumpy, with a few flat fracture faces, darker underneath. Several shapes. */
function makeRocks(n: number, detail: number) {
  return Array.from({ length: n }, (_, variant) => {
    const rnd = mulberry32(300 + variant * 17);
    const noise = new Simplex2(17 + variant);
    let geo: THREE.BufferGeometry = new THREE.IcosahedronGeometry(1, detail);
    geo.deleteAttribute('uv');
    geo.deleteAttribute('normal');
    geo = mergeVertices(geo);
    const p = geo.attributes.position;
    const cuts = Array.from({ length: 3 + Math.floor(rnd() * 3) }, () => ({
      n: new THREE.Vector3(rnd() * 2 - 1, rnd() * 1.4 - 0.4, rnd() * 2 - 1).normalize(),
      d: 0.62 + rnd() * 0.25,
    }));
    const v = new THREE.Vector3();
    const col = new Float32Array(p.count * 3);
    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i);
      const r = 1 + 0.2 * noise.noise(v.x * 1.4 + v.y * 0.7, v.z * 1.4 - v.y * 0.5) + 0.07 * noise.noise(v.x * 4.1 + 9, v.z * 4.1 + v.y * 3.3);
      v.multiplyScalar(r);
      // fracture faces: flatten everything beyond a few random planes
      for (const c of cuts) {
        const d = v.dot(c.n);
        if (d > c.d) v.addScaledVector(c.n, c.d - d);
      }
      v.y *= 0.72;
      if (v.y < -0.32) v.y = -0.32;
      p.setXYZ(i, v.x, v.y, v.z);
      const ao = 0.55 + 0.45 * THREE.MathUtils.smoothstep(v.y, -0.32, 0.45);
      col.set([ao, ao, ao], i * 3);
    }
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    geo.computeVertexNormals();
    geo.computeBoundingSphere();
    geo.userData.rock = true;
    return geo;
  });
}

/** Weathered stone: mottled, hairline cracks, orange lichen on the tops; round Chang La, snow on them instead. */
function rockMaterial(small = false) {
  const m = new THREE.MeshLambertMaterial({ vertexColors: true });
  m.onBeforeCompile = (sh) => {
    sh.uniforms.tNoise = { value: noiseTexture() };
    sh.uniforms.uPass = uPass;
    sh.uniforms.uPass2 = uPass2;
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vRockP;\nvarying vec3 vRockN;\nvarying float vCold;' + PASS_GLSL)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
vRockP = position;
vRockN = normal;
vCold = 0.0;
#ifdef USE_INSTANCING
vCold = atPass(instanceMatrix[3].xz) * smoothstep(120.0, 165.0, instanceMatrix[3].y);
#endif`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform sampler2D tNoise;\nvarying vec3 vRockP;\nvarying vec3 vRockN;\nvarying float vCold;')
      .replace('#include <color_fragment>', `#include <color_fragment>
{
  vec3 q = vRockP;
  float mott = texture2D(tNoise, q.xz * 0.45 + q.y * 0.2).r * 0.6 + texture2D(tNoise, q.xy * 1.3 + 0.3).r * 0.4;
  diffuseColor.rgb *= 0.78 + 0.4 * mott;
  float ck = texture2D(tNoise, q.zy * 0.6 + q.x * 0.25 + 0.7).a;
  diffuseColor.rgb *= 1.0 - ${small ? '0.0' : '0.35'} * (1.0 - smoothstep(0.0, 0.025, abs(ck - 0.5)));
  float lich = smoothstep(0.62, 0.7, texture2D(tNoise, q.xz * 0.9 + 0.11).a) * smoothstep(0.3, 0.7, normalize(vRockN).y);
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.55, 0.3, 0.09), lich * ${small ? '0.12' : '0.45'} * (1.0 - vCold));
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.82, 0.85, 0.9), smoothstep(0.42, 0.6, normalize(vRockN).y * 0.55 + (mott - 0.5) * 0.9 + vCold * 0.35 - 0.12) * smoothstep(0.35, 0.7, vCold));
}`);
    // (pale ground at its foot lights the shaded side of a wall)
    if (small) sh.fragmentShader = sh.fragmentShader.replace('#include <lights_fragment_end>', '#include <lights_fragment_end>\nreflectedLight.indirectDiffuse *= vec3(2.1, 1.85, 1.5);');
  };
  m.customProgramCacheKey = () => 'rock-' + small;
  return m;
}
