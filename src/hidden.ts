import * as THREE from 'three';
import type { Terrain } from './terrain';

// What stands behind a hill needn't be drawn. In these valleys that is a good part of everything: the next bend's
// slopes, the village round the corner. For each thing, rays go from the eye to nine points over its top; if the
// land cuts off every one of them, it is hidden. The land is taken a little lower than it is (the lowest point of each
// 16 m square), so a ridge never hides what can just be seen over it.
const STEP = 2; // grid cells to a square
const ROUND = 6; // each thing is looked at again every so many frames

interface Item { obj: { visible: boolean }; pts: Float32Array; box: THREE.Box3; reach: number; seen: number }

export class Hidden {
  private items: Item[] = [];
  private low: Float32Array;
  private nx: number;
  private nz: number;
  private turn = 0;
  private last = new THREE.Vector3(1e9, 0, 0);

  constructor(private T: Terrain) {
    this.nx = Math.floor((T.nx - 1) / STEP); this.nz = Math.floor((T.nz - 1) / STEP);
    this.low = new Float32Array(this.nx * this.nz);
    for (let j = 0; j < this.nz; j++) for (let i = 0; i < this.nx; i++) {
      let m = Infinity;
      for (let b = 0; b <= STEP; b++) for (let a = 0; a <= STEP; a++) m = Math.min(m, T.heights[(j * STEP + b) * T.nx + i * STEP + a]);
      this.low[j * this.nx + i] = m - 0.5;
    }
  }

  /** box: where the thing is, in the world; reach: from further off than this it isn't drawn anyway (m), so nobody need look */
  add(obj: { visible: boolean }, box: THREE.Box3, reach = Infinity) {
    const pts = new Float32Array(27), { min, max } = box;
    for (let k = 0; k < 9; k++) {
      pts[k * 3] = THREE.MathUtils.lerp(min.x, max.x, (k % 3) / 2);
      pts[k * 3 + 1] = max.y + 1.5;
      pts[k * 3 + 2] = THREE.MathUtils.lerp(min.z, max.z, ((k / 3) | 0) / 2);
    }
    this.items.push({ obj, pts, box: box.clone(), reach: reach + 40, seen: 0 });
  }

  /** everything drawn under `root`, piece by piece */
  addAll(root: THREE.Object3D) {
    root.updateMatrixWorld(true);
    const box = new THREE.Box3();
    root.traverse((o) => {
      const lod = o instanceof THREE.LOD;
      if (!lod && (!(o as THREE.Mesh).isMesh || o.parent instanceof THREE.LOD || !o.frustumCulled)) return;
      if (!lod && (o.parent as THREE.Mesh)?.isMesh) return; // (goes with its parent)
      box.setFromObject(lod ? (o as THREE.LOD).levels[0].object : o);
      if (!box.isEmpty()) this.add(o, box);
    });
  }

  private open(e: THREE.Vector3, x: number, y: number, z: number) {
    const { nx, nz, low } = this, c = this.T.width / (this.T.nx - 1) * STEP;
    const dx = x - e.x, dy = y - e.y, dz = z - e.z, d = Math.hypot(dx, dz);
    const ox = (e.x - this.T.x0) / c, oz = (e.z - this.T.z0) / c, ux = dx / c, uz = dz / c;
    for (let t = 14; t < d - 10; t += Math.max(10, t * 0.035)) {
      const f = t / d, i = Math.floor(ox + ux * f), j = Math.floor(oz + uz * f);
      if (i < 0 || j < 0 || i >= nx || j >= nz) continue; // (the eye is out past the map's edge)
      if (e.y + dy * f < low[j * nx + i]) return false;
    }
    return true;
  }

  update(eye: THREE.Vector3) {
    // a jump (R, a new start): look at everything at once
    const all = eye.distanceToSquared(this.last) > 400;
    this.last.copy(eye);
    this.turn = (this.turn + 1) % ROUND;
    for (let n = all ? 0 : this.turn; n < this.items.length; n += all ? 1 : ROUND) {
      const it = this.items[n], off = it.box.distanceToPoint(eye);
      if (off > it.reach) { it.seen = 0; it.obj.visible = false; continue; }
      let see = off < 130; // (near by: its shadow may fall into view)
      for (let k = 0; k < 9 && !see; k++) see = this.open(eye, it.pts[k * 3], it.pts[k * 3 + 1], it.pts[k * 3 + 2]);
      // back at once, gone only when it has been out of sight for a second or so
      if (see) it.seen = 8; else if (all) it.seen = 0; else if (it.seen > 0) it.seen--;
      it.obj.visible = it.seen > 0;
    }
  }
}
