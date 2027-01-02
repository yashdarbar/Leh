// The small lights of the others: a lantern on the ground or in their camp, the torch on a head, their fire. The game has one real lamp, and that is yours;
// so these are made up. They light only the others themselves and their things (in the material of many.ts), and the ground under them
// by a soft pool of light laid on it, which makes what is there so many times brighter. The nearest few are enough.
import * as THREE from 'three';
import { PHONE } from '../quality';

const MOST = PHONE ? 2 : 3;
/** what colour it is; how wide the pool (m), and how many times brighter the ground is in the middle of it (it is blue at night) */
const WARM = [1, 0.74, 0.44], WIDE = 3.4, POOL = new THREE.Color(15, 9.5, 4.2);

export class Lanterns {
  /** where they are in the world, and how bright: for the material */
  readonly lit = Array.from({ length: MOST }, () => new THREE.Vector4());
  readonly pools: THREE.InstancedMesh;
  private n = 0;
  constructor(private floor: (x: number, z: number) => number) {
    const cv = document.createElement('canvas');
    cv.width = cv.height = 64;
    const c = cv.getContext('2d')!, g = c.createRadialGradient(32, 32, 0, 32, 32, 32);
    for (let i = 0; i <= 10; i++) { const r = i / 10, v = Math.round((255 * (1 - r * r) ** 2) / (1 + 14 * r * r)); g.addColorStop(r, `rgb(${v},${v},${v})`); }
    c.fillStyle = g; c.fillRect(0, 0, 64, 64);
    const m = (this.pools = new THREE.InstancedMesh(new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({
      color: POOL, map: new THREE.CanvasTexture(cv), fog: false, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -6, polygonOffsetUnits: -6,
      blending: THREE.CustomBlending, blendSrc: THREE.DstColorFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor,
    }), MOST));
    m.frustumCulled = false; m.renderOrder = 6.5; m.count = 0; m.matrixAutoUpdate = false; m.visible = false;
    for (let i = 0; i < MOST; i++) m.setColorAt(i, _c.setScalar(0));
  }
  begin() { this.n = 0; for (const l of this.lit) l.set(0, 0, 0, 0); }
  /** one more. at: where it is, from `from`; k: how bright; x, z: the middle of its pool, from there too; warm: a redder pool */
  add(at: THREE.Vector3, from: THREE.Vector3, k: number, x = at.x, z = at.z, warm = false) {
    if (this.n >= MOST || k <= 0) return;
    const i = this.n++, h = (dx: number, dz: number) => this.floor(x + dx + from.x, z + dz + from.z) - from.y, y = h(0, 0);
    this.lit[i].set(at.x + from.x, at.y + from.y, at.z + from.z, k);
    _x.set(1.6, h(0.8, 0) - h(-0.8, 0), 0).normalize(); _y.set(0, h(0, 0.8) - h(0, -0.8), 1.6).cross(_x).normalize(); _z.crossVectors(_x, _y);
    this.pools.setMatrixAt(i, _m.makeBasis(_x.multiplyScalar(WIDE), _y, _z.multiplyScalar(WIDE)).setPosition(x, y + 0.07, z));
    this.pools.setColorAt(i, warm ? _c.setRGB(k, 0.78 * k, 0.5 * k) : _c.setScalar(k));
  }
  end() {
    const m = this.pools;
    m.count = this.n; m.visible = this.n > 0;
    if (this.n) m.instanceMatrix.needsUpdate = m.instanceColor!.needsUpdate = true;
  }
  /** for the material: the light of these on a point of it */
  static readonly LIGHT = /* glsl */ `
for (int i = 0; i < ${MOST}; i++) if (uLanterns[i].w > 0.0) {
  vec3 to = (viewMatrix * vec4(uLanterns[i].xyz, 1.0)).xyz + vViewPosition;
  float d2 = dot(to, to), near = max(0.0, 1.0 - d2 / 30.0);
  reflectedLight.directDiffuse += diffuseColor.rgb * vec3(${WARM.join(', ')}) * uLanterns[i].w * near * near * (0.2 + 0.8 * max(0.0, dot(normal, to) / sqrt(d2 + 1e-4))) / (0.35 + d2);
}`;
  static readonly USES = `uniform vec4 uLanterns[${MOST}];`;
}
const _x = new THREE.Vector3(), _y = new THREE.Vector3(), _z = new THREE.Vector3(), _m = new THREE.Matrix4(), _c = new THREE.Color();
