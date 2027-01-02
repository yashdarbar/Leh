// One shape drawn many times at once, with the one material that all of the others share: each point knows its own look (models.ts).
import * as THREE from 'three';
import { Lanterns } from './lanterns';
import { POSES } from './models';

/** (only its weights are read) */
export const pose = { morphTargetInfluences: new Array<number>(POSES).fill(0) };

/** one shape, many times */
export class Many {
  readonly mesh: THREE.InstancedMesh;
  private n = 0;
  private paint?: THREE.InstancedBufferAttribute; private trim?: THREE.InstancedBufferAttribute; private lamp?: THREE.InstancedBufferAttribute; private flat?: THREE.InstancedBufferAttribute;
  /** kind: some have paint and lamps, some only lamps, and wheels can have a flat tyre */
  constructor(geo: THREE.BufferGeometry, mat: THREE.Material, readonly most: number, shadow: boolean, kind: 'painted' | 'lit' | 'wheel' | '' = '') {
    const m = (this.mesh = new THREE.InstancedMesh(geo, mat, most));
    m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    m.castShadow = shadow; m.receiveShadow = true;
    // (three makes the table of poses for as many as there are now)
    if (geo.morphAttributes.position) m.setMorphAt(0, pose as unknown as THREE.Mesh);
    m.frustumCulled = false; m.visible = false; m.count = 0;
    m.matrixAutoUpdate = false;
    m.renderOrder = 6.6; // (after the land and the light laid on it, which is not to lie on them: lanterns.ts)
    const a = (name: string, size: number) => { const q = new THREE.InstancedBufferAttribute(new Float32Array(most * size), size).setUsage(THREE.DynamicDrawUsage); geo.setAttribute(name, q); return q; };
    if (kind === 'painted') { this.paint = a('iPaint', 4); this.trim = a('iTrim', 4); }
    if (kind === 'painted' || kind === 'lit') this.lamp = a('iLamp', 3);
    if (kind === 'wheel') this.flat = a('iFlat', 2);
  }
  begin() { this.n = 0; }
  /** R, flat: how big a wheel it is, and how deep its tyre is pressed in (m) */
  add(m: THREE.Matrix4, look?: Coat | null, R = 0, flat = 0): number {
    if (this.n >= this.most) return -1;
    const i = this.n++;
    this.mesh.setMatrixAt(i, m);
    if (look && this.paint) {
      this.paint.setXYZW(i, look.paint.r, look.paint.g, look.paint.b, look.rough);
      this.trim!.setXYZW(i, look.trim.r, look.trim.g, look.trim.b, look.metal);
      this.lamp!.setXYZ(i, look.lamps, look.brake, look.reverse);
    }
    this.flat?.setXY(i, flat > 0 ? R - flat : 0, flat);
    return i;
  }
  /** one that has nothing but a lamp in it or behind it, so bright */
  lit(m: THREE.Matrix4, k: number) { const i = this.add(m); if (i >= 0) this.lamp!.setXYZ(i, k, 0, 0); return i; }
  end() {
    const m = this.mesh;
    m.count = this.n; m.visible = this.n > 0;
    if (!this.n) return;
    m.instanceMatrix.needsUpdate = true;
    for (const a of [this.paint, this.trim, this.lamp, this.flat]) if (a) a.needsUpdate = true;
  }
}
export interface Coat { paint: THREE.Color; trim: THREE.Color; rough: number; metal: number; lamps: number; brake: number; reverse: number }

/** the one material of all of them: each point knows its own look, each vehicle its paint and its lamps. lanterns: what they work by;
 *  side: cloth is seen from both */
export function skin(morph: boolean, lanterns: THREE.Vector4[], side: THREE.Side = THREE.FrontSide) {
  const m = new THREE.MeshStandardMaterial({ roughness: 1, metalness: 1, side });
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uLanterns = { value: lanterns };
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', `#include <common>
attribute vec4 aLook, aShine, iPaint, iTrim;
attribute vec3 iLamp;
attribute vec2 iFlat;
varying vec3 vTint, vGlow;
varying vec2 vShine;`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
{
  float kind = floor(aLook.w * 255.0 + 0.5);
  vTint = mix(aLook.rgb / 12.92, pow((aLook.rgb + 0.055) / 1.055, vec3(2.4)), step(0.04045, aLook.rgb));
  vShine = aShine.xy;
  vGlow = vec3(0.0);
  if (kind == 1.0) { vTint = iPaint.rgb; vShine = vec2(iPaint.w, iTrim.w); }
  else if (kind == 2.0) { vTint = iTrim.rgb; vShine.x = iPaint.w; }
  else if (kind == 3.0) vGlow = vec3(1.0, 0.96, 0.85) * 14.0 * iLamp.x;
  else if (kind == 4.0) vGlow = vec3(1.0, 0.012, 0.006) * (0.4 * iLamp.x + iLamp.y * (1.6 - 0.9 * iLamp.x));
  else if (kind == 5.0) vGlow = vec3(3.0 * iLamp.z);
  // (in a camp: cloth with a lamp behind it, the lantern's glass, the flame of the stove)
  else if (kind == 6.0) vGlow = vTint * vec3(1.0, 0.434, 0.162) * iLamp.x;
  else if (kind == 7.0) vGlow = vTint * (0.35 + 8.0 * iLamp.x);
  else if (kind == 8.0) vGlow = vTint * 2.6;
}
#ifdef USE_INSTANCING
if (iFlat.x > 0.0) {
  // (a tyre without air is flat where it stands, and bulges there)
  vec3 down = -vec3(instanceMatrix[0].y, instanceMatrix[1].y, instanceMatrix[2].y);
  float deep = dot(transformed, down);
  transformed.x += sign(transformed.x) * 0.45 * iFlat.y * smoothstep(iFlat.x - 0.11, iFlat.x, deep);
  transformed -= down * max(0.0, deep - iFlat.x);
}
#endif`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
varying vec3 vTint, vGlow;
varying vec2 vShine;
${Lanterns.USES}`)
      .replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb *= vTint;')
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor *= vShine.x;')
      .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\nmetalnessFactor *= vShine.y;')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += vGlow;')
      .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
${Lanterns.LIGHT}`);
  };
  m.customProgramCacheKey = () => `others ${morph}`;
  return m;
}
