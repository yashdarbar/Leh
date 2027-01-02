// What makes a vehicle look like a real one from outside: the look of its surfaces, not its shapes.
//
//   nooks: how much of the sky each place on it sees. Worked out once, when it is built, in a box of small cells round it:
//     under the rack, behind the bumper, in the wheel arches and in the cab it is dark, and nothing shines there that a real one
//     would not show. Without that every part looks as if it were lit on its own, like a toy's.
//   the road: what a door mirrors of the ground is the dark road close by, and the bright land only far off. That line between
//     dark and bright, running along the side, is what one knows a car's paint by.
//   dust: a thin film that is always there (this is Ladakh), more of it low down, behind the wheels and in the corners.
//   the sheet metal is a little uneven, canvas hangs in folds, and glass shows what it mirrors at full strength.
import * as THREE from 'three';
import { noiseTexture } from './noisetex';
import type { Steps } from './breath';

export interface Look {
  /** the film of dust that is on it even when it is clean, 0..1 */
  dust?: number;
  /** how uneven it is: long waves in a sheet, or folds in cloth */
  wave?: number; fold?: number;
  /** heavy canvas pulled tight: sharp creases, puckers over these points on its hem (along z, at one height) */
  pulled?: { y: number; z: number[] };
  /** how rough it gets in patches (0..1) */
  worn?: number;
  /** it turns with a wheel, whose middle is at 0 in its own frame */
  wheel?: boolean;
  /** clear: it mirrors at full strength over what is behind it. wiped: the windscreen, where the wipers keep two arcs clean
   *  (the jeep's, or: where they turn, how long they are, how much longer the glass is than it is high) */
  clear?: boolean; wiped?: boolean | { at: [number, number][]; r: number; up: number };
}

const CELL = 0.055, RAYS = 40;

/** how much of all directions is open at each cell of a box, and which way it mostly is: r, and gba (a direction, 0.5 = none) */
export function* nooks(root: THREE.Object3D, lo: THREE.Vector3, hi: THREE.Vector3): Steps<{ tex: THREE.Data3DTexture; by: THREE.Vector3; at: THREE.Vector3 }> {
  root.updateMatrixWorld(true);
  const size = hi.clone().sub(lo), [nx, ny, nz] = size.toArray().map((s) => Math.ceil(s / CELL) + 1), n = nx * ny * nz, full = new Uint8Array(n);
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), at = (x: number, y: number, z: number) => (z * ny + y) * nx + x;
  const inv = root.matrixWorld.clone().invert(), M = new THREE.Matrix4();
  const all: THREE.Object3D[] = [];
  root.traverse((m) => { all.push(m); });
  each: for (const m of all) {
    if (!(m instanceof THREE.Mesh) || m.userData.forSun || (m.material as THREE.Material).transparent) continue;
    for (let o: THREE.Object3D | null = m; o && o !== root; o = o.parent) if (!o.visible) continue each;
    const g = m.geometry as THREE.BufferGeometry, p = g.attributes.position, ix = g.index, count = ix ? ix.count : p.count;
    M.multiplyMatrices(inv, m.matrixWorld);
    for (let i = 0; i < count; i += 3) {
      if (i % 768 === 0) yield;
      const [i0, i1, i2] = ix ? [ix.getX(i), ix.getX(i + 1), ix.getX(i + 2)] : [i, i + 1, i + 2];
      a.fromBufferAttribute(p, i0).applyMatrix4(M).sub(lo).divideScalar(CELL);
      b.fromBufferAttribute(p, i1).applyMatrix4(M).sub(lo).divideScalar(CELL);
      c.fromBufferAttribute(p, i2).applyMatrix4(M).sub(lo).divideScalar(CELL);
      const k = Math.ceil(Math.max(a.distanceTo(b), b.distanceTo(c), c.distanceTo(a)) * 1.6) || 1;
      for (let u = 0; u <= k; u++) for (let v = 0; v <= k - u; v++) {
        const s = u / k, t = v / k, w = 1 - s - t;
        const x = Math.round(a.x * w + b.x * s + c.x * t), y = Math.round(a.y * w + b.y * s + c.y * t), z = Math.round(a.z * w + b.z * s + c.z * t);
        if (x >= 0 && y >= 0 && z >= 0 && x < nx && y < ny && z < nz) full[at(x, y, z)] = 1;
      }
    }
  }
  // (only cells close to something are ever looked at)
  const near = new Uint8Array(n);
  for (let z = 1; z < nz - 1; z++, yield) for (let y = 1; y < ny - 1; y++) for (let x = 1; x < nx - 1; x++) if (full[at(x, y, z)])
    for (let dz = -2; dz <= 2; dz++) for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) {
      const X = x + dx, Y = y + dy, Z = z + dz;
      if (X >= 0 && Y >= 0 && Z >= 0 && X < nx && Y < ny && Z < nz) near[at(X, Y, Z)] = 1;
    }
  const dirs = Array.from({ length: RAYS }, (_, i) => { const y = 1 - (2 * (i + 0.5)) / RAYS, r = Math.sqrt(1 - y * y), f = i * 2.399963; return [Math.cos(f) * r, y, Math.sin(f) * r]; });
  const ways = new Float64Array(dirs.flat());
  const out = new Float32Array(n * 4), done = new Uint8Array(n), ground = -lo.y / CELL;
  for (let z = 0; z < nz; z++, yield) for (let y = 0; y < ny; y++) for (let x = 0; x < nx; x++) {
    const i = at(x, y, z);
    if (!near[i] || full[i]) continue;
    let open = 0, ox = 0, oy = 0, oz = 0;
    for (let d = 0; d < RAYS; d++) {
      const dx = ways[d * 3], dy = ways[d * 3 + 1], dz = ways[d * 3 + 2];
      let X = x + 0.5 + dx * 0.6, Y = y + 0.5 + dy * 0.6, Z = z + 0.5 + dz * 0.6, v = 1;
      for (let s = 0; s < 70; s++) {
        X += dx; Y += dy; Z += dz;
        const cx = X | 0, cy = Y | 0, cz = Z | 0;
        if (Y < ground) { // the ground: in the vehicle's own shade if it is under it
          const fx = Math.abs(X / nx - 0.5) * 2, fz = Math.abs(Z / nz - 0.5) * 2;
          v = 0.12 + 0.88 * THREE.MathUtils.smoothstep(Math.max(fx, fz), 0.7, 1.05); break;
        }
        if (X < 0 || Z < 0 || cx >= nx || cy >= ny || cz >= nz) break;
        if (full[(cz * ny + cy) * nx + cx]) { v = 0; break; }
      }
      open += v; ox += v * dx; oy += v * dy; oz += v * dz;
    }
    out[i * 4] = open / RAYS; out[i * 4 + 1] = ox / RAYS; out[i * 4 + 2] = oy / RAYS; out[i * 4 + 3] = oz / RAYS;
    done[i] = 1;
  }
  // a cell with something in it takes after the open ones round it, or the dark in it would show through on the open side
  const data = new Uint8Array(n * 4), put = (i: number, o: number, x: number, y: number, z: number) => { data[i * 4] = Math.round(255 * o); [x, y, z].forEach((q, k) => { data[i * 4 + 1 + k] = Math.round(255 * THREE.MathUtils.clamp(0.5 + q * 1.6, 0, 1)); }); };
  for (let z = 0; z < nz; z++, yield) for (let y = 0; y < ny; y++) for (let x = 0; x < nx; x++) {
    const i = at(x, y, z);
    if (done[i]) { put(i, out[i * 4], out[i * 4 + 1], out[i * 4 + 2], out[i * 4 + 3]); continue; }
    if (!near[i]) { put(i, 1, 0, 0, 0); continue; }
    let w = 0, s0 = 0, s1 = 0, s2 = 0, s3 = 0;
    for (let dz = -1; dz <= 1; dz++) for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      const X = x + dx, Y = y + dy, Z = z + dz;
      if (X < 0 || Y < 0 || Z < 0 || X >= nx || Y >= ny || Z >= nz) continue;
      const j = at(X, Y, Z);
      if (!done[j]) continue;
      // (the more open side counts for more: one looks at things from there)
      const k = 0.02 + out[j * 4] ** 2;
      w += k; s0 += k * out[j * 4]; s1 += k * out[j * 4 + 1]; s2 += k * out[j * 4 + 2]; s3 += k * out[j * 4 + 3];
    }
    if (w) put(i, s0 / w, s1 / w, s2 / w, s3 / w); else put(i, 0, 0, 0, 0);
  }
  const t = new THREE.Data3DTexture(data, nx, ny, nz);
  t.format = THREE.RGBAFormat; t.type = THREE.UnsignedByteType;
  t.minFilter = t.magFilter = THREE.LinearFilter;
  t.wrapS = t.wrapT = t.wrapR = THREE.ClampToEdgeWrapping;
  t.unpackAlignment = 1;
  t.needsUpdate = true;
  return { tex: t, by: new THREE.Vector3(1 / (nx * CELL), 1 / (ny * CELL), 1 / (nz * CELL)), at: lo.clone().subScalar(CELL / 2) };
}

const gl = (n: number) => (Number.isInteger(n) ? n.toFixed(1) : String(n));

/** The surfaces of one vehicle. dirt: how dusty the drive has made it (ride.ts); front, rear: where its axles are */
export class Finish {
  private u = {
    tNook: { value: null as THREE.Data3DTexture | null }, uNookAt: { value: new THREE.Vector3() }, uNookBy: { value: new THREE.Vector3(1, 1, 1) },
    /** from the world to the body's own frame */
    uInv: { value: new THREE.Matrix4() },
    /** 1 seen from outside, 0 from the driver's seat */
    uOut: { value: 1 },
  };
  constructor(private dirt: { uDirt: { value: number }; uDustCol: { value: THREE.Color } }, private front: number, private rear: number) {
    const t = new THREE.Data3DTexture(new Uint8Array([255, 128, 128, 128]), 1, 1, 1);
    t.needsUpdate = true;
    this.u.tNook.value = t;
  }
  *bake(root: THREE.Object3D, lo: [number, number, number], hi: [number, number, number]): Steps {
    const { tex, by, at } = yield* nooks(root, new THREE.Vector3(...lo), new THREE.Vector3(...hi));
    this.u.tNook.value = tex; this.u.uNookBy.value.copy(by); this.u.uNookAt.value.copy(at);
  }
  /** call when the model has moved */
  follow(group: THREE.Object3D) { this.u.uInv.value.compose(group.position, group.quaternion, ONE).invert(); }
  set outside(yes: boolean) { this.u.uOut.value = yes ? 1 : 0; }

  /** this material is one of its surfaces */
  on<T extends THREE.Material>(m: T, look: Look = {}): T {
    const { dust = 0.25, wave = 0, fold = 0, worn = 0.2, wheel = false, clear = false, wiped = false, pulled } = look;
    const own = { uLook: { value: new THREE.Vector4(dust, wave, fold, worn) } }, { front, rear } = this;
    if (clear) { m.transparent = true; m.blending = THREE.CustomBlending; m.blendSrc = THREE.OneFactor; m.blendDst = THREE.OneMinusSrcAlphaFactor; m.depthWrite = false; }
    m.onBeforeCompile = (sh) => {
      Object.assign(sh.uniforms, this.u, own, { uDirt: this.dirt.uDirt, uDustCol: this.dirt.uDustCol, tNoise: { value: noiseTexture() } });
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vB, vBn, vL;\nuniform mat4 uInv;')
        .replace('#include <begin_vertex>', `#include <begin_vertex>
vL = position;
mat4 toBody = uInv * modelMatrix;
#ifdef USE_INSTANCING
toBody = toBody * instanceMatrix;
#endif
vB = (toBody * vec4(position, 1.0)).xyz; vBn = mat3(toBody) * normal;`);
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', `#include <common>
uniform highp sampler3D tNook;
uniform vec3 uNookAt, uNookBy, uDustCol;
uniform mat4 uInv;
uniform vec4 uLook;
uniform float uDirt, uOut;
uniform sampler2D tNoise;
varying vec3 vB, vBn, vL;
/** a direction in the picture's frame, in the body's */
vec3 inBody(vec3 v) { return mat3(uInv) * inverseTransformDirection(v, viewMatrix); }
vec3 fromBody(vec3 v) { return mat3(viewMatrix) * (v * mat3(uInv)); }${pulled ? `
/** how far canvas stands out, in m: long creases that cross each other, and folds that run up from where a strap pulls it */
float crease(float n) { n = 1.0 - abs(2.0 * n - 1.0); return n * n * n; }
float cloth(vec2 q) {
  vec2 a = mat2(0.97, 0.24, -0.24, 0.97) * q, b = mat2(0.9, -0.43, 0.43, 0.9) * q;
  float h = 0.0075 * crease(texture2D(tNoise, a * vec2(0.35, 1.05) + 0.21).r) + 0.0055 * crease(texture2D(tNoise, b * vec2(0.5, 1.5) + 0.63).a) + 0.0015 * texture2D(tNoise, q * vec2(3.1, 4.3)).r;
  ${pulled.z.map((z) => `{ vec2 d = q - vec2(${gl(z)}, ${gl(pulled.y)}); float r = length(d); h += 0.0035 * exp(-r * r * 55.0) * smoothstep(0.015, 0.07, r) * cos(atan(d.x, d.y) * 8.0); }`).join('\n  ')}
  return h;
}` : ''}`)
        .replace('#include <color_fragment>', `#include <color_fragment>
vec3 bN = normalize(vBn) * (gl_FrontFacing ? 1.0 : -1.0);
vec4 nk = texture(tNook, (vB + bN * ${gl(CELL)} - uNookAt) * uNookBy);
vec3 nkD = (nk.gba - 0.5) / 1.6;
float open = clamp(nk.r + 2.0 * dot(nkD, bN), 0.0, 1.0);
open = mix(1.0, open, uOut);
vec3 aN = abs(bN);
vec2 sUv = aN.x > max(aN.y, aN.z) ? vB.zy : aN.y > aN.z ? vB.xz : vB.xy;
float dustK;${pulled ? `
vec3 fold3 = vec3(cloth(sUv), cloth(sUv + vec2(0.008, 0.0)), cloth(sUv + vec2(0.0, 0.008)));
// (the sun has bleached it, more on the creases; between them it stays dark)
diffuseColor.rgb *= mix(1.0, (0.72 + 0.5 * texture2D(tNoise, sUv * vec2(0.6, 0.9) + 0.5).r) * (0.8 + 42.0 * fold3.x), uOut);` : ''}
{
  vec3 p = ${wheel ? 'vL' : 'vB'};
  // (each turned another way and none a multiple of the other, or the tiles show)
  vec2 w1 = mat2(0.8, 0.6, -0.6, 0.8) * sUv, w2 = mat2(0.45, -0.89, 0.89, 0.45) * sUv;
  float n = texture2D(tNoise, sUv * vec2(0.37, 0.61) + p.x * 0.2).r * 0.5 + texture2D(tNoise, w1 * 1.13 + 0.3).a * 0.3 + texture2D(tNoise, w2 * 2.71).r * 0.2;
  float fine = texture2D(tNoise, w1 * 5.3).a * 0.5 + texture2D(tNoise, w2 * 8.9).r * 0.5;
${wheel ? `  float r = length(p.yz);
  dustK = (uLook.x * uOut + uDirt * 0.55) * (0.45 + 0.9 * n) * (0.75 + 0.5 * fine);` : `  float low = smoothstep(1.2, 0.5, p.y), splash = 0.0;
  splash += exp(-pow((p.z - ${gl(front - 0.78)}) * 1.5, 2.0) - pow((p.y - 0.7) * 2.4, 2.0));
  splash += exp(-pow((p.z - ${gl(rear - 0.78)}) * 1.5, 2.0) - pow((p.y - 0.7) * 2.4, 2.0));
  float streak = texture2D(tNoise, vec2(sUv.x * 3.0, p.y * 0.25)).a;
  // what lies on it from above, what the wheels throw at it, and what stays in the corners
  float lies = max(bN.y, 0.0) * 0.5, nookK = smoothstep(0.75, 0.25, open);
  float body = low * 0.8 + splash * 0.75 + nookK * 0.45 + lies * 0.35 + 0.1;
  float film = uLook.x * uOut;
  dustK = (film + uDirt * 0.75) * clamp(body, 0.0, 1.3) * (0.3 + 1.0 * n) * (0.8 + 0.4 * fine) + (film + uDirt) * streak * low * 0.12;
`}
${wiped ? `  {
    vec2 q = vec2(vB.x, vB.y);
    float w = 0.0;
${wiped === true ? '    for (int i = 0; i < 2; i++) { vec2 o = q - vec2(i == 0 ? -0.42 : 0.24, 1.47); float d = length(o); w = max(w, smoothstep(0.47, 0.455, d) * smoothstep(0.1, 0.12, d) * smoothstep(-0.05, 0.02, o.y)); }'
    : wiped.at.map(([x, y]) => `    { vec2 o = (q - vec2(${gl(x)}, ${gl(y)})) * vec2(1.0, ${gl(wiped.up)}); float d = length(o); w = max(w, smoothstep(${gl(wiped.r)}, ${gl(wiped.r - 0.02)}, d) * smoothstep(0.1, 0.13, d) * smoothstep(-0.02, 0.05, o.y)); }`).join('\n')}
    dustK = mix(dustK * 1.5 + 0.03, dustK * 0.1, w);
  }` : ''}
  dustK = clamp(dustK, 0.0, 0.92);
}
${clear ? 'diffuseColor.rgb = mix(diffuseColor.rgb, uDustCol, dustK) * mix(1.0, dustK, step(diffuseColor.r + diffuseColor.g, 0.02)); diffuseColor.a = mix(diffuseColor.a, 1.0, dustK * 0.8);' : 'diffuseColor.rgb = mix(diffuseColor.rgb, uDustCol, dustK);'}`)
        .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
{ float w = texture2D(tNoise, sUv * 2.3 + 0.7).a; roughnessFactor = clamp(roughnessFactor + uLook.w * (w - 0.5), 0.03, 1.0); }
roughnessFactor = mix(roughnessFactor, 1.0, min(1.0, dustK * 1.4));`)
        .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\nmetalnessFactor *= 1.0 - dustK;')
        .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
{
  vec2 s = texture2D(tNoise, sUv * 0.45 + 0.13).gb - 0.5;
  vec2 h = texture2D(tNoise, sUv * vec2(1.1, 2.6) + 0.4).gb - 0.5, k = texture2D(tNoise, sUv.yx * vec2(1.7, 5.2) + 0.1).gb - 0.5;
  vec2 g = s * uLook.y + (h * vec2(0.7, 1.3) + k.yx * 0.6) * uLook.z;
  vec3 d = aN.x > max(aN.y, aN.z) ? vec3(0.0, g.y, g.x) : aN.y > aN.z ? vec3(g.x, 0.0, g.y) : vec3(g.x, g.y, 0.0);${pulled ? `
  vec2 c = clamp((fold3.yz - fold3.x) / 0.008, -0.6, 0.6) * uOut;
  d += aN.x > max(aN.y, aN.z) ? vec3(0.0, c.y, c.x) : aN.y > aN.z ? vec3(c.x, 0.0, c.y) : vec3(c.x, c.y, 0.0);` : ''}
  normal = normalize(normal - fromBody(d));
}`)
        .replace('#include <clearcoat_normal_fragment_maps>', `#include <clearcoat_normal_fragment_maps>
#ifdef USE_CLEARCOAT
clearcoatNormal = normalize(mix(clearcoatNormal, normal, 0.8));
#endif`)
        .replace('#include <lights_physical_fragment>', '#include <lights_physical_fragment>\n#ifdef USE_CLEARCOAT\nmaterial.clearcoat *= 1.0 - min(1.0, dustK * 1.5);\nmaterial.clearcoatRoughness = min(1.0, material.clearcoatRoughness + dustK * 0.5);\n#endif')
        .replace('#include <lights_fragment_maps>', `#include <lights_fragment_maps>
{
  #define MIRRORED(N) (reflect(-geometryViewDir, N))
  vec3 r = normalize(inBody(MIRRORED(geometryNormal)));
  float far = r.y < -0.01 ? vB.y / -r.y : 100.0;
  float road = mix(0.3, 1.0, smoothstep(1.0, 14.0, far)), seen = mix(1.0, clamp((nk.r + 3.0 * dot(nkD, r)) * 1.7 - 0.12, 0.0, 1.0), uOut);
  radiance *= seen * mix(1.0, road, uOut);
  #ifdef USE_CLEARCOAT
    r = normalize(inBody(MIRRORED(geometryClearcoatNormal)));
    far = r.y < -0.01 ? vB.y / -r.y : 100.0;
    road = mix(0.3, 1.0, smoothstep(1.0, 14.0, far)); seen = mix(1.0, clamp((nk.r + 3.0 * dot(nkD, r)) * 1.7 - 0.12, 0.0, 1.0), uOut);
    clearcoatRadiance *= seen * mix(1.0, road, uOut);
  #endif
  irradiance *= open;
  iblIrradiance *= open;
}`);
    };
    m.customProgramCacheKey = () => `finish ${wheel} ${clear} ${JSON.stringify(wiped)} ${JSON.stringify(pulled)} ${front} ${rear}`;
    return m;
  }
}
const ONE = new THREE.Vector3(1, 1, 1);
