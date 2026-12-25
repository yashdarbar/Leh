import * as THREE from 'three';
import { noiseTexture } from './noisetex';
import type { Layout } from './layout';
import { ROAD_HALF, toRealKm } from './layout';
import type { Terrain } from './terrain';
import type { Colliders } from './colliders';
import { Simplex2 } from './noise';
import { makeNearest } from './polyline';
import { uPass, uPassTime, PASS_GLSL, DRIFT_GLSL, uStall, STALL_GLSL } from './passair';

export const ROAD_LIFT = 0.04;

function asphaltTexture() {
  const cv = document.createElement('canvas');
  cv.width = 128;
  cv.height = 512;
  const ctx = cv.getContext('2d')!;
  ctx.fillStyle = '#cfcbc4';
  ctx.fillRect(0, 0, 128, 512);
  const img = ctx.getImageData(0, 0, 128, 512);
  for (let i = 0; i < img.data.length; i += 4) {
    const n = (Math.random() - 0.5) * 46;
    img.data[i] += n; img.data[i + 1] += n; img.data[i + 2] += n;
  }
  ctx.putImageData(img, 0, 0);
  // tyre-polished wheel tracks
  ctx.fillStyle = 'rgba(40,38,36,0.08)';
  for (const x of [26, 46, 82, 102]) ctx.fillRect(x - 6, 0, 12, 512);
  // faded centre dashes
  ctx.fillStyle = 'rgba(236,232,214,0.55)';
  ctx.fillRect(62, 40, 4, 180);
  ctx.fillRect(62, 296, 4, 180);
  // cracks
  ctx.strokeStyle = 'rgba(40,38,34,0.16)';
  ctx.lineWidth = 0.8;
  for (let k = 0; k < 7; k++) {
    ctx.beginPath();
    let x = Math.random() * 128, y = Math.random() * 512;
    ctx.moveTo(x, y);
    for (let s = 0; s < 6; s++) { x += (Math.random() - 0.5) * 18; y += Math.random() * 14; ctx.lineTo(x, y); }
    ctx.stroke();
  }
  const tex = new THREE.CanvasTexture(cv);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

export function buildRoad(L: Layout, T: Terrain, colliders: Colliders, low: boolean) {
  const group = new THREE.Group();
  const R = L.road;
  const n = new Simplex2(31);
  // Two layers. The shoulders are ground, drawn by the ground's own shader, sloping down until they are under the
  // ground beside the road. The tar lies over them: solid down the middle, its last metre each side worn away raggedly
  // so the shoulder shows through.
  const EDGE = ROAD_HALF - 0.8;
  const across = [-ROAD_HALF - 0.5, -EDGE, 0, EDGE, ROAD_HALF + 0.5];
  const beside = [-ROAD_HALF - 1.5, -ROAD_HALF - 0.45, -EDGE + 0.1, EDGE - 0.1, ROAD_HALF + 0.45, ROAD_HALF + 1.5];
  const tar = new THREE.Color(0x6f6a64), dirt = new THREE.Color(0xa08a70);
  const c = new THREE.Color();
  const pos: number[] = [], nor: number[] = [], uv: number[] = [], col: number[] = [], off: number[] = [];
  const sPos: number[] = [], sNor: number[] = [], sCol: number[] = [], sCov: number[] = [];
  const W = across.length, V = beside.length;
  const rows = R.n;
  for (let i = 0; i < R.n; i++) {
    const i0 = Math.max(0, i - 1), i1 = Math.min(R.n - 1, i + 1);
    let tx = R.x[i1] - R.x[i0], tz = R.z[i1] - R.z[i0];
    const tl = Math.hypot(tx, tz) || 1;
    tx /= tl; tz /= tl;
    const s = R.s[i];
    const dirtAmt = L.dirt(s);
    const grade = (R.y[i1] - R.y[i0]) / tl, nl = Math.hypot(1, grade);
    for (const a of across) {
      pos.push(R.x[i] - tz * a, R.y[i] + ROAD_LIFT, R.z[i] + tx * a);
      nor.push((-grade * tx) / nl, 1 / nl, (-grade * tz) / nl);
      uv.push(0.5 + a / (2 * ROAD_HALF), s / 7);
      off.push(a);
      c.copy(tar).lerp(dirt, dirtAmt * (0.75 + 0.25 * n.noise(s * 0.05, a * 0.4)));
      col.push(c.r, c.g, c.b);
    }
    for (let k = 0; k < V; k++) {
      const a = beside[k], x = R.x[i] - tz * a, z = R.z[i] + tx * a;
      sPos.push(x, R.y[i] + ROAD_LIFT - (k === 0 || k === V - 1 ? 0.4 : 0.015), z);
      sNor.push((-grade * tx) / nl, 1 / nl, (-grade * tz) / nl);
      T.skin(x, z, sCol, sCov);
    }
  }
  const attrs = (g: THREE.BufferGeometry, list: [string, number[], number][]) => { for (const [k, v, size] of list) g.setAttribute(k, new THREE.Float32BufferAttribute(v, size)); return g; };
  const geo = attrs(new THREE.BufferGeometry(), [['position', pos, 3], ['normal', nor, 3], ['uv', uv, 2], ['color', col, 3], ['aOff', off, 1]]);
  const sGeo = attrs(new THREE.BufferGeometry(), [['position', sPos, 3], ['normal', sNor, 3], ['color', sCol, 3], ['cover', sCov, 4]]);
  /** the triangles between row r0 and r1, for these strips across a row of w points */
  const strip = (r0: number, r1: number, w: number, ks: number[]) => {
    const idx: number[] = [];
    for (let r = r0; r < r1; r++) for (const k of ks) { const a = r * w + k, b = a + w; idx.push(a, a + 1, b, b, a + 1, b + 1); }
    return idx;
  };
  const surface = (edge: boolean) => {
    const mat = new THREE.MeshLambertMaterial({
      map, vertexColors: true, transparent: edge,
      polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4,
    });
    if (edge) mat.defines = { EDGE: 1 };
    mat.onBeforeCompile = (sh) => {
      sh.uniforms.tGround = { value: T.groundTex };
      sh.uniforms.tNoise = { value: noiseTexture() };
      sh.uniforms.uPass = uPass;
      sh.uniforms.uPassTime = uPassTime;
      sh.uniforms.uStall = uStall;
      sh.uniforms.uGrid = { value: new THREE.Vector4(T.x0, T.z0, T.nx, T.nz) };
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', '#include <common>\nattribute float aOff;\nvarying float vOff;\nvarying vec3 vRoadW;')
        .replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\nvOff = aOff;\nvRoadW = (modelMatrix * vec4(transformed, 1.0)).xyz;');
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', '#include <common>\nuniform sampler2D tGround;\nuniform sampler2D tNoise;\nuniform vec4 uGrid;\nvarying vec3 vRoadW;\nvarying float vOff;' + PASS_GLSL + DRIFT_GLSL + STALL_GLSL + `
float wetK = 0.0; // how wet the road is, and how much of that lies as water
float poolK = 0.0;
// snow melted beside the road runs across it in these places (m along the road)
const float RUNS[5] = float[5](${[-118, -47, 36, 92, 171].map((d) => (L.sChangLa + d).toFixed(1)).join(', ')});`)
        .replace('#include <color_fragment>', `#include <color_fragment>
{
  vec3 gc = texture2D(tGround, ((vRoadW.xz - uGrid.xy) / 8.0 + 0.5) / uGrid.zw).rgb;
  float e = ${ROAD_HALF.toFixed(1)} - abs(vOff); // metres in from the road's edge (or its end)
#ifdef EDGE
  float along = vMapUv.y * 7.0;
  e = min(e, min(along, ${R.length.toFixed(1)} - along) - 1.0);
#endif
  float nz = texture2D(tNoise, vRoadW.xz * 0.09).r * 0.65 + texture2D(tNoise, vRoadW.xz * 0.37).r * 0.35;
  // dust from the shoulders, blown a little way onto the road
  float dust = 1.0 - smoothstep(0.0, 0.5 + 1.3 * nz, e);
  diffuseColor.rgb = mix(diffuseColor.rgb, gc * (0.9 + 0.2 * nz), dust * 0.55);
  // repaired patches: darker, fresher tar
  float patchT = smoothstep(0.68, 0.71, texture2D(tNoise, vRoadW.xz * 0.013 + 0.5).a);
  diffuseColor.rgb *= 1.0 - 0.2 * patchT * (1.0 - dust);
  float cold = atPass(vRoadW.xz) * smoothstep(138.0, 162.0, vRoadW.y);
  if (cold > 0.0) {
    // over Chang La: the road is wet with melting snow, water stands in the ruts, slush lies along its edges and
    // between the wheel tracks, and here and there a little stream runs across
    float s = vMapUv.y * 7.0, far = distance(vRoadW, cameraPosition);
    float b1 = texture2D(tNoise, vRoadW.xz / 41.0 + 0.7).a, b2 = texture2D(tNoise, vRoadW.xz / 6.3).r, b3 = texture2D(tNoise, vRoadW.xz / 1.9).r;
    float rut = exp(-pow((abs(vOff) - 1.35) / 0.55, 2.0));
    float run = 0.0;
    for (int i = 0; i < 5; i++) {
      float d = s - RUNS[i] - vOff * 0.45 - (b2 - 0.5) * 3.0;
      run = max(run, 1.0 - smoothstep(0.18, 0.62, abs(d) + (b3 - 0.5) * 0.7));
    }
    wetK = max(smoothstep(0.12, 0.5, cold * (0.55 + 0.9 * b1) - 0.12), run * cold);
    poolK = max(smoothstep(0.5, 0.62, b2 * 0.55 + b1 * 0.35 + 0.16 * rut) * smoothstep(0.35, 0.7, cold), run) * smoothstep(-0.3, 0.6, e);
    diffuseColor.rgb *= mix(vec3(1.0), vec3(0.42, 0.4, 0.4), wetK * 0.9);
    diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(0.5, 0.52, 0.56), poolK);
    float slush = max(smoothstep(1.35, 0.35, e + (b2 - 0.5) * 2.4), 0.8 * smoothstep(0.56, 0.7, b2 * 0.6 + b3 * 0.4 + 0.12 * exp(-vOff * vOff * 4.0)) * (1.0 - rut));
    slush *= smoothstep(0.35, 0.75, cold + (b1 - 0.5) * 0.7) * (1.0 - poolK) * (0.65 + 0.35 * smoothstep(0.3, 0.6, b3));
    diffuseColor.rgb = mix(diffuseColor.rgb, mix(vec3(0.3, 0.275, 0.25), vec3(0.7, 0.72, 0.75), smoothstep(0.32, 0.72, b3 * 0.6 + b2 * 0.4)), slush * 0.85);
    wetK *= 1.0 - 0.7 * slush;
    // and the wind drives dry snow over it
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.86, 0.89, 0.94), snowDrift(vRoadW.xz) * 0.6 * smoothstep(0.3, 0.8, cold) * (1.0 - smoothstep(60.0, 160.0, far)));
  }
#ifdef EDGE
  // the edge itself: bites and tongues a hand to a stride long
  float bite = (nz - 0.5) * 1.5 + (texture2D(tNoise, vRoadW.xz * 1.3).r - 0.5) * 0.5;
  diffuseColor.a = smoothstep(-0.1, 0.14, e - 0.18 + bite * 0.8);
  if (diffuseColor.a < 0.01) discard;
#endif
}`)
        // the wet tar holds the sky: a dull sheen, clear in the standing water, and the sun's glare on it
        .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
totalEmissiveRadiance += diffuseColor.rgb * stallLight(vRoadW, vec3(0.0, 1.0, 0.0));
if (wetK > 0.01) {
  vec3 look = normalize(vRoadW - cameraPosition);
  float graze = pow(1.0 - clamp(-look.y, 0.0, 1.0), 5.0);
  vec3 back = vec3(look.x, abs(look.y), look.z);
  float toSun = max(dot(back, uSunSky.xyz), 0.0);
  vec3 sky = mix(fogColor, uAirBlue, 0.35 + 0.5 * back.y) + uAirSun * uSunSky.w * (0.5 * pow(toSun, 8.0) + 2.2 * pow(toSun, 90.0));
  sky *= 0.45 + 0.55 * ridgeSun(vRoadW);
  totalEmissiveRadiance += sky * mix(0.05 * wetK + 0.22 * wetK * graze, 0.1 + 0.62 * graze, poolK);
}`);
    };
    mat.customProgramCacheKey = () => (edge ? 'road-edge' : 'road');
    return mat;
  };
  const map = asphaltTexture(), mid = surface(false), rim = surface(true);
  // in pieces, so that road out of sight isn't drawn
  const PIECE = 300, TIP = 5;
  for (let r0 = 0; r0 < rows - 1; r0 += PIECE) {
    const r1 = Math.min(rows - 1, r0 + PIECE);
    const box = new THREE.Box3();
    for (let r = r0; r <= r1; r++) box.expandByPoint(new THREE.Vector3(pos[r * W * 3], pos[r * W * 3 + 1], pos[r * W * 3 + 2]));
    box.expandByScalar(8);
    const piece = (from: THREE.BufferGeometry, idx: number[], mat: THREE.Material, order: number) => {
      const g = new THREE.BufferGeometry();
      for (const k in from.attributes) g.setAttribute(k, from.attributes[k]);
      g.setIndex(idx);
      g.boundingBox = box;
      g.boundingSphere = box.getBoundingSphere(new THREE.Sphere());
      const m = new THREE.Mesh(g, mat);
      m.renderOrder = order;
      m.receiveShadow = true;
      m.matrixAutoUpdate = false;
      group.add(m);
    };
    // (the first and last few metres are worn away all across)
    const a0 = Math.max(r0, TIP), a1 = Math.min(r1, rows - 1 - TIP);
    piece(geo, strip(a0, a1, W, [1, 2]), mid, 0);
    piece(sGeo, strip(r0, r1, V, [0, 1, 3, 4]).concat(strip(r0, a0, V, [2]), strip(a1, r1, V, [2])), T.material, 4); // (just before the ground around it)
    piece(geo, [...strip(r0, r1, W, [0, 3]), ...strip(r0, a0, W, [1, 2]), ...strip(a1, r1, W, [1, 2])], rim, -1); // (after everything solid, before the skid marks)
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
  const nb = makeNearest();
  for (let s = 20; s < R.length - 20; s += 2.6) {
    R.at(s, pt);
    for (const side of [-1, 1]) {
      const ox = -pt[4] * side, oz = pt[3] * side;
      const bx = pt[0] + ox * (ROAD_HALF + 0.9), bz = pt[2] + oz * (ROAD_HALF + 0.9);
      const drop = pt[1] - T.heightAt(pt[0] + ox * 12, pt[2] + oz * 12);
      // on the inside of a tight bend the post would stand on the road itself
      const clear = !R.nearest(bx, bz, ROAD_HALF + 0.6, nb) || nb.d > ROAD_HALF + 0.5;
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
        colliders.add(bx, bz, 0.55);
      }
    }
    if (Math.abs(s - L.sChangLa) < L.sKm(22) && Math.round(s / 2.6) % 10 === 0) {
      for (const side of [-1, 1]) {
        const ox = -pt[4] * side, oz = pt[3] * side;
        const px = pt[0] + ox * (ROAD_HALF + 1.6), pz = pt[2] + oz * (ROAD_HALF + 1.6);
        poles.push(new THREE.Matrix4().makeTranslation(px, T.heightAt(px, pz) + 1.0, pz));
      }
    }
  }
  if (blocks.length) {
    const im = new THREE.InstancedMesh(blockGeo, new THREE.MeshLambertMaterial(), blocks.length);
    blocks.forEach((m, i) => { im.setMatrixAt(i, m); im.setColorAt(i, blockCol[i]); });
    im.castShadow = !low;
    im.receiveShadow = true;
    im.computeBoundingSphere();
    group.add(im);
  }
  if (walls.length) {
    const im = new THREE.InstancedMesh(wallGeo, dryStone(), walls.length);
    walls.forEach((m, i) => { im.setMatrixAt(i, m); im.setColorAt(i, wallCol[i]); });
    im.receiveShadow = true;
    im.computeBoundingSphere();
    group.add(im);
  }
  if (poles.length) {
    // black and yellow bands painted through vertex colours
    const pc = new Float32Array(poleGeo.attributes.position.count * 3);
    for (let i = 0; i < poleGeo.attributes.position.count; i++) {
      const y = poleGeo.attributes.position.getY(i);
      const band = Math.floor((y + 1.1) / 0.36) % 2 === 0 ? black : yellow;
      const cc = y > 0.95 ? white : band;
      pc.set([cc.r, cc.g, cc.b], i * 3);
    }
    poleGeo.setAttribute('color', new THREE.BufferAttribute(pc, 3));
    const im = new THREE.InstancedMesh(poleGeo, new THREE.MeshLambertMaterial({ vertexColors: true }), poles.length);
    poles.forEach((m, i) => im.setMatrixAt(i, m));
    im.computeBoundingSphere();
    group.add(im);
  }

  return { group, kmAt: (s: number) => toRealKm(s) };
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
