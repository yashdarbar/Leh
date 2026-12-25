// Places the kit across the map: Leh, Shey, Thiksey, villages, Chemrey,
// Chang La, the Spangmik camps, plus trees and boulders.
import * as THREE from 'three';
import type { Layout, Hill } from './layout';
import { ROAD_HALF } from './layout';
import type { Terrain } from './terrain';
import type { Colliders } from './colliders';
import { makeNearest } from './polyline';
import { mulberry32, Simplex2 } from './noise';
import { Merge, Flags, house, chorten, maniWall, signboard, mat, COL, setKitQuality, ladakhWindow, onFace, leaningBlock, showSmallParts } from './kit';
import { buildingMaterial, K } from './buildmat';
import { treeGeos, foliage, floraTime } from './flora';
import { Scatter } from './scatter';
import type { Peak } from './peaks';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { noiseTexture } from './noisetex';
import { atNight } from './daytime';
import { tentCloth } from './camp';
import { buildPass, passSpots } from './pass';
import { passAt, passHigh, uPass, PASS_GLSL } from './passair';

export function buildProps(L: Layout, T: Terrain, colliders: Colliders, low: boolean, peaks: Peak[]) {
  const group = new THREE.Group();
  const rnd = mulberry32(2024);
  const g = (x: number, z: number) => T.heightAt(x, z);
  setKitQuality(low);
  const material = buildingMaterial(low);
  const flags = new Flags();
  const nr = makeNearest(), nv = makeNearest(), nl = makeNearest();
  const roadDist = (x: number, z: number) => (L.road.nearest(x, z, 60, nr) ? nr.d : 999);
  const riverDist = (x: number, z: number) => (L.river.nearest(x, z, 60, nv) ? nv.d : 999);
  const lakeDist = (x: number, z: number) => (L.lake.nearest(x, z, 400, nl) ? nl.d - L.lakeHalfWidth : 999);
  const facingRoad = (x: number, z: number) => {
    L.road.nearest(x, z, 600, nr);
    const p = L.road.at(nr.s);
    return Math.atan2(p[0] - x, p[2] - z);
  };
  const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
  const finish = (M: Merge) => { const m = M.build(material); if (m) group.add(m); };

  // --- villages ---------------------------------------------------------------
  for (const v of L.villages) {
    const M = new Merge();
    const roofs: THREE.Vector3[] = [];
    let placed = 0;
    for (let tries = 0; tries < v.houses * 30 && placed < v.houses; tries++) {
      const a = rnd() * Math.PI * 2, r = Math.sqrt(rnd()) * v.r;
      const x = v.x + Math.cos(a) * r, z = v.z + Math.sin(a) * r;
      if (roadDist(x, z) < ROAD_HALF + 10) continue;
      if (riverDist(x, z) < 22 || lakeDist(x, z) < 8) continue;
      if (T.slopeAt(x, z) > 0.32) continue;
      if (!colliders.free(x, z, 6)) continue;
      const yaw = facingRoad(x, z) + (rnd() - 0.5) * 0.5;
      const hs = house(M, g, x, z, yaw, rnd);
      colliders.add(x, z, hs.r);
      roofs.push(V(x, hs.roof, z));
      // flags from the roof's pole across the roof
      if (hs.pole) {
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
      if (lakeDist(x, z) > 4 && riverDist(x, z) > 14) colliders.add(x, z, chorten(M, g, x, z, size)); // (not out in the water)
    }
    for (let k = 0; k + 1 < roofs.length && k < 6; k += 2) {
      if (roofs[k].distanceTo(roofs[k + 1]) < 40) flags.string(roofs[k].clone().setY(roofs[k].y + 1.2), roofs[k + 1].clone().setY(roofs[k + 1].y + 1.2), 0.08, 0.3);
    }
    finish(M);
  }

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
    colliders.add(hx, hz, Math.max(w, d) * 0.6);
    const roof = V(hx, top + 14 * mainScale, hz);
    // white blocks stepping down the hill towards the road
    let n = 0;
    for (let tries = 0; tries < blocks * 20 && n < blocks; tries++) {
      const a = face + (rnd() - 0.5) * 3.2;
      const r = hill.r * (0.22 + rnd() * 0.62);
      const x = hill.x + Math.sin(a) * r, z = hill.z + Math.cos(a) * r;
      if (roadDist(x, z) < ROAD_HALF + 8 || !colliders.free(x, z, 3.5)) continue;
      const hs = house(M, g, x, z, face + (rnd() - 0.5) * 0.3, rnd, { w: 5 + rnd() * 5, d: 5 + rnd() * 3, floors: 1 + Math.floor(rnd() * 3), color: rnd() < 0.85 ? COL.white : COL.maroon });
      colliders.add(x, z, hs.r * 0.9);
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
    colliders.add(h.x, h.z, hs.r);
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
    colliders.add(px, pz, 18);
    const tx = h.x - Math.sin(face) * h.r * 0.1, tz = h.z - Math.cos(face) * h.r * 0.1;
    const ty = g(tx, tz);
    M.add('rbox', COL.white, mat(tx, ty + 2, tz, face, 8, 8, 6));
    M.add('rbox', COL.maroon, mat(tx, ty + 6.8, tz, face, 8.2, 1.8, 6.2));
    for (let k = 0; k < 10; k++) {
      const a = (k / 10) * Math.PI * 2;
      flags.string(V(tx, ty + 8.5, tz), V(tx + Math.sin(a) * 34, g(tx + Math.sin(a) * 34, tz + Math.cos(a) * 34) + 1.5, tz + Math.cos(a) * 34), 0.05);
    }
    finish(M);
  }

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
    colliders.add(h.x, h.z, 15);
    finish(M);
  }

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
    colliders.add(x + ox * 15 + tx * 12, z + oz * 15 + tz * 12, 5);
    // a house on the other side (the tea stall beside it is in pass.ts)
    const sx = x - ox * 16 - tx * 6, sz = z - oz * 16 - tz * 6;
    const hs = house(M, g, sx, sz, Math.atan2(tx, tz) - Math.PI / 2, rnd, { w: 7, d: 5, floors: 1, color: 0xb8c4c9 });
    colliders.add(sx, sz, hs.r);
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

  // --- the summits: a cairn, a mast, and prayer flags down to the rocks round it -------------
  const wood = new THREE.MeshLambertMaterial({ color: 0x5a4a3a });
  const mastWithFlags = (x: number, z: number, high: number, n: number, near: number, far: number, sag: number) => {
    const y = g(x, z), m = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.11, high + 1, 7), wood);
    m.position.set(x, y + (high - 1) / 2, z);
    m.castShadow = true;
    group.add(m);
    for (let k = 0; k < n; k++) {
      const a = ((k + rnd() * 0.5) / n) * Math.PI * 2, r = near + rnd() * (far - near), ex = x + Math.cos(a) * r, ez = z + Math.sin(a) * r;
      if (roadDist(ex, ez) < ROAD_HALF + 2 || lakeDist(ex, ez) < 2) continue;
      flags.string(V(x, y + high - 0.1, z), V(ex, g(ex, ez) + 0.3, ez), sag);
    }
    colliders.add(x, z, 0.5);
  };
  for (const p of peaks) mastWithFlags(p.x, p.z, 6.5, 9, 7, 13, 0.05);
  // and where the road ends, by the lake
  {
    L.road.at(L.road.length, pt);
    const side = -L.riverSide, x = pt[0] + pt[3] * 7 - pt[4] * side * 9, z = pt[2] + pt[4] * 7 + pt[3] * side * 9;
    const away = lakeDist(x, z) > 6 ? 1 : -1, ex = pt[0] + pt[3] * 7 - pt[4] * side * 9 * away, ez = pt[2] + pt[4] * 7 + pt[3] * side * 9 * away;
    mastWithFlags(ex, ez, 8, 12, 9, 17, 0.05);
  }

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

  function placeSign(sign: THREE.Group, p: number[], side: number, off: number) {
    const [x, , z, tx, tz] = p;
    const sx = x - tz * side * off, sz = z + tx * side * off;
    sign.position.set(sx, g(sx, sz) - 0.3, sz);
    // face oncoming traffic, angled slightly towards the road
    sign.rotation.y = Math.atan2(-tx, -tz) + side * 0.5;
    group.add(sign);
    colliders.add(sx, sz, 1.6);
  }

  // --- Spangmik camps on the lake shore ------------------------------------------
  {
    const M = new Merge();
    const tentCols = [0xf0ebe0, 0xe6dccb, 0xd9633a, 0x3f78c4, 0xf2c14b, 0xeee6d6];
    let n = 0;
    for (let tries = 0; tries < 400 && n < 22; tries++) {
      const s = L.road.length - L.sKm(4) * rnd() - 10;
      L.road.at(s, pt);
      const side = rnd() < 0.7 ? -L.riverSide : L.riverSide;
      const off = 12 + rnd() * 26;
      const x = pt[0] - pt[4] * side * off, z = pt[2] + pt[3] * side * off;
      if (lakeDist(x, z) < 5 || roadDist(x, z) < ROAD_HALF + 7 || T.slopeAt(x, z) > 0.25 || !colliders.free(x, z, 3)) continue;
      const y = g(x, z);
      const yaw = Math.atan2(pt[3], pt[4]) + (rnd() - 0.5) * 0.4;
      const c = tentCols[Math.floor(rnd() * tentCols.length)];
      const ridge = rnd() < 0.6;
      n++;
      if (lakeDist(x, z) < 14 && y < L.lakeLevel + 0.6) continue; // (that one would stand in the water)
      if (ridge) {
        // ridge tent: a three-sided prism lying on its side
        M.add('cylLo', c, mat(x, y + 0.75, z, yaw, 1.6, 3.4, 1.6, 0, Math.PI / 2));
      } else {
        M.add('hemi', c, mat(x, y - 0.1, z, yaw, 1.6, 1.4, 1.6));
      }
      colliders.add(x, z, 2);
    }
    // at night the tents glow from the lamps inside, each in its own fabric's colour
    const glow = { value: new THREE.Color(0, 0, 0) };
    atNight(glow.value, 0xffb070, 0.22);
    const tm = M.build(tentCloth(glow));
    if (tm) group.add(tm);
  }

  // --- trees: poplar rows and willows where there is water ------------------------
  const rockMat = rockMaterial();
  // (on the low setting neither they throw shadows nor their leaves take them; small shrubs never do: they would mostly
  // shadow themselves into black blots)
  const scatter = new Scatter((geo) => (geo.attributes.leaf ? foliage(geo.userData.shape ?? 'round', low) : rockMat), !low,
    (geo) => !geo.userData.small && !(low && geo.attributes.leaf), low ? 0.65 : 1);
  const poplars = treeGeos('poplar', 2, low), willows = treeGeos('willow', 2, low);
  const bushes = treeGeos('bush', 2, low), shrubs = treeGeos('shrub', 2, low);
  const C = (h: number) => new THREE.Color(h);
  const poplarCols = [0x6f8d3b, 0x7d9944, 0x62803a, 0x89a24b, 0x748f3e].map(C);
  const autumn = [0xc9b24a, 0xb7a33f].map(C);
  const willowCols = [0x8aa05a, 0x7f9650, 0x95aa66].map(C);
  const bushCols = [0x9fae80, 0x8fa072, 0xa9b38a].map(C);
  const shrubCols = [0xa7a079, 0x9a9470, 0xb2a580, 0x9d9270].map(C);
  const pick = <T,>(a: T[]) => a[Math.floor(rnd() * a.length)];
  const plant = (x: number, z: number, kind: 'poplar' | 'willow') => {
    if (roadDist(x, z) < ROAD_HALF + 4 || riverDist(x, z) < 11 || T.slopeAt(x, z) > 0.3 || !colliders.free(x, z, 1)) return;
    const s = kind === 'poplar' ? 0.75 + rnd() * 0.5 : 0.8 + rnd() * 0.4;
    const col = kind === 'poplar' ? (rnd() < 0.08 ? pick(autumn) : pick(poplarCols)) : pick(willowCols);
    scatter.add(pick(kind === 'poplar' ? poplars : willows), mat(x, g(x, z) - 0.2, z, rnd() * 6.28, s, s * (0.9 + rnd() * 0.25), s), col);
    colliders.add(x, z, kind === 'poplar' ? 0.45 : 0.7);
  };
  const treeScale = low ? 0.6 : 1;
  for (const v of L.villages) {
    if (!v.green) continue;
    for (let k = 0; k < 70 * treeScale; k++) {
      const a = rnd() * 6.28, r = Math.sqrt(rnd()) * v.r * 1.7;
      plant(v.x + Math.cos(a) * r, v.z + Math.sin(a) * r, rnd() < 0.7 ? 'poplar' : 'willow');
    }
    // poplar avenue along the road through the village
    for (let s = v.s - v.r * 1.4; s < v.s + v.r * 1.4; s += 7) {
      L.road.at(s, pt);
      for (const side of [-1, 1]) if (rnd() < 0.8) plant(pt[0] - pt[4] * side * (10 + rnd() * 1.5), pt[2] + pt[3] * side * (10 + rnd() * 1.5), 'poplar');
    }
  }
  const pr = [0, 0, 0, 0, 0];
  for (let s = 0; s < L.river.length; s += 9 / treeScale) {
    L.river.at(s, pr);
    for (const side of [-1, 1]) {
      if (rnd() < 0.45) continue;
      const off = 13 + rnd() * 22;
      plant(pr[0] - pr[4] * side * off, pr[2] + pr[3] * side * off, rnd() < 0.55 ? 'willow' : 'poplar');
    }
  }
  // sea buckthorn thickets along the river banks
  const shrubAt = (x: number, z: number, set: THREE.BufferGeometry[], cols: THREE.Color[], sc: number) => {
    if (roadDist(x, z) < ROAD_HALF + 2.5 || riverDist(x, z) < 9 || lakeDist(x, z) < 3 || T.slopeAt(x, z) > 0.42 || !colliders.free(x, z, 0.6)) return false;
    const s = sc * (0.7 + rnd() * 0.6);
    const shape = pick(set), place = mat(x, g(x, z) - 0.1, z, rnd() * 6.28, s, s * (0.8 + rnd() * 0.4), s), col = pick(cols);
    // (nothing grows on top of Chang La)
    if (passAt(x, z) * passHigh(place.elements[13]) < 0.4) scatter.add(shape, place, col, set === shrubs ? 330 : 800);
    return true;
  };
  for (let s = 0; s < L.river.length; s += (low ? 22 : 12)) {
    L.river.at(s, pr);
    const side = rnd() < 0.5 ? -1 : 1, off = 10 + rnd() * 16;
    const cx = pr[0] - pr[4] * side * off, cz = pr[2] + pr[3] * side * off;
    for (let k = 0, n = 2 + Math.floor(rnd() * 5); k < n; k++) shrubAt(cx + (rnd() - 0.5) * 7, cz + (rnd() - 0.5) * 7, bushes, bushCols, 1);
  }
  // dry shrubs dotted over the desert either side of the road
  const shrubNoise = new Simplex2(77);
  for (let k = 0, placed = 0; k < 30000 && placed < (low ? 1700 : 3200); k++) {
    const s = rnd() * L.road.length;
    L.road.at(s, pt);
    const side = rnd() < 0.5 ? -1 : 1;
    const off = ROAD_HALF + 4 + Math.pow(rnd(), 1.5) * 110;
    const x = pt[0] - pt[4] * side * off, z = pt[2] + pt[3] * side * off;
    // (in clumps, and along the stream beds, where there is water underneath)
    if (shrubNoise.noise(x / 60, z / 60) * 0.5 + shrubNoise.noise(x / 13, z / 13) * 0.6 + T.bedAt(x + 5, z + 5) * 0.4 < 0.22) continue;
    if (T.heightAt(x, z) > 230) continue;
    if (shrubAt(x, z, shrubs, shrubCols, 1)) placed++;
  }

  // --- boulders on the valley floors and scree ----------------------------------
  const spots = passSpots(L);
  const rockGeos = makeRocks(3, low ? 1 : 2);
  const stoneGeos = makeRocks(2, 0);
  const rockCols = [0x8b8076, 0x7a6d64, 0x9a8d7c, 0x6e6560].map((h) => new THREE.Color(h));
  const noise = new Simplex2(4);
  const tint = new THREE.Color();
  const boulder = (x: number, z: number, sc: number, clear: number) => {
    // the road doubles back on itself at hairpins: keep clear of every leg, not just this one
    if (roadDist(x, z) < ROAD_HALF + clear + sc || riverDist(x, z) < 12 || lakeDist(x, z) < 4 || !colliders.free(x, z, sc > 1.1 ? 1.5 : 0.3)) return false;
    // set deeper into a slope, so its lower side isn't left hanging in the air; on the steepest only small ones hold
    const lean = T.slopeAt(x, z);
    if (sc * lean > 0.75) return false;
    // (a big one lies flat; a tilted one is sunk until its raised side is in the ground too) and it wears the dust of
    // the ground it lies on
    const tip = 0.5 * Math.min(1, 0.5 / sc), rx = (rnd() - 0.5) * tip * 2, rz = (rnd() - 0.5) * tip * 2;
    const dusty: number[] = [];
    T.skin(x, z, dusty, []);
    const c = tint.setRGB(dusty[0], dusty[1], dusty[2]).multiplyScalar(0.92).lerp(pick(rockCols), 0.45);
    const shape = pick(sc < 0.6 ? stoneGeos : rockGeos), place = mat(x, g(x, z) - sc * (0.2 + 0.45 * lean + 0.75 * Math.max(Math.abs(rx), Math.abs(rz))), z, rnd() * 6.28, sc * (0.8 + rnd() * 0.5), sc * (0.7 + rnd() * 0.5), sc, rx, rz);
    if (spots.cleared(x, z, sc)) return true; // (where people stop at Chang La they have been moved aside)
    scatter.add(shape, place, c, sc * 480);
    if (sc > 1.1) colliders.add(x, z, sc * 0.8);
    return true;
  };
  for (let k = 0, placed = 0; k < 9000 && placed < (low ? 700 : 1300); k++) {
    L.road.at(rnd() * L.road.length, pt);
    const side = rnd() < 0.5 ? -1 : 1;
    const off = ROAD_HALF + 6 + Math.pow(rnd(), 1.6) * 140;
    const x = pt[0] - pt[4] * side * off, z = pt[2] + pt[3] * side * off;
    // thickest where they have rolled to: at the foot of the slopes, and in the stream beds
    const lean = T.slopeAt(x, z);
    if (noise.noise(x / 80, z / 80) + 0.9 * T.bedAt(x, z) + (lean > 0.12 && lean < 0.5 ? 0.35 : 0) < 0.12) continue;
    if (boulder(x, z, 0.4 + Math.pow(rnd(), 3) * 2.6, 2)) placed++;
  }
  // the cairns under the summits' masts
  for (const p of peaks) for (let k = 0; k < 26; k++) {
    const up = Math.floor(k / 9), a = k * 2.4, r = (1.15 - up * 0.42) * (0.75 + rnd() * 0.4), x = p.x + Math.cos(a) * r, z = p.z + Math.sin(a) * r, sc = 0.42 + rnd() * 0.2;
    scatter.add(pick(stoneGeos), mat(x, g(p.x, p.z) + up * 0.42, z, rnd() * 6.28, sc, sc * 0.9, sc, 0, 0), pick(rockCols), 500);
  }
  // stones, a fist to a football: strewn thickly in the stream beds and in patches, thinly everywhere else
  for (let k = 0, placed = 0; k < 90000 && placed < (low ? 14000 : 26000); k++) {
    L.road.at(rnd() * L.road.length, pt);
    const side = rnd() < 0.5 ? -1 : 1;
    const off = ROAD_HALF + 1.2 + Math.pow(rnd(), 1.4) * 95;
    const x = pt[0] - pt[4] * side * off, z = pt[2] + pt[3] * side * off;
    const much = T.bedAt(x, z) * 0.9 + THREE.MathUtils.smoothstep(noise.noise(x / 31 + 5, z / 31) * 0.6 + noise.noise(x / 9, z / 9) * 0.4, 0.05, 0.5) * 0.7 + 0.08;
    if (rnd() > much) continue;
    if (boulder(x, z, 0.12 + Math.pow(rnd(), 2.2) * 0.42, 0.7)) placed++;
  }
  const pass = buildPass(L, T, colliders, low, material, flags, (m, shade, snow) => {
    if (snow) scatter.add(stoneGeos[0], m, tint.setRGB(0.8, 0.84, 0.9), 90);
    else scatter.add(rockGeos[Math.floor(shade * 2.999)], m, tint.copy(rockCols[Math.floor(shade * 97) % 4]).multiplyScalar(0.8 + 0.3 * ((shade * 31) % 1)), 700);
  });
  group.add(pass.group);
  group.add(scatter.build());

  const flagGroup = flags.build();
  group.add(flagGroup);

  return { group, scatter, update: (t: number, camera: THREE.PerspectiveCamera, viewH: number, lamps: THREE.SpotLight) => { flags.uniforms.uTime.value = t; flags.lamps(lamps); pass.update(t, camera, viewH); floraTime.value = t; scatter.update(camera); showSmallParts(camera.position, low ? 280 : 500); } };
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
function rockMaterial() {
  const m = new THREE.MeshLambertMaterial({ vertexColors: true });
  m.onBeforeCompile = (sh) => {
    sh.uniforms.tNoise = { value: noiseTexture() };
    sh.uniforms.uPass = uPass;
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
  diffuseColor.rgb *= 1.0 - 0.35 * (1.0 - smoothstep(0.0, 0.025, abs(ck - 0.5)));
  float lich = smoothstep(0.62, 0.7, texture2D(tNoise, q.xz * 0.9 + 0.11).a) * smoothstep(0.3, 0.7, normalize(vRockN).y);
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.55, 0.3, 0.09), lich * 0.45 * (1.0 - vCold));
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.82, 0.85, 0.9), smoothstep(0.42, 0.6, normalize(vRockN).y * 0.55 + (mott - 0.5) * 0.9 + vCold * 0.35 - 0.12) * smoothstep(0.35, 0.7, vCold));
}`);
  };
  return m;
}
