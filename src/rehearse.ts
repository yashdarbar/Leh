import * as THREE from 'three';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import { breath, shown } from './breath';

// The graphics card has to be given every shader, every picture and every shape before it can draw with it, and a browser
// that has to do all of that for one picture stands still meanwhile: for seconds, on a phone. So it gets them a few at a
// time, and is left alone after each few:
//   rehearse   what is in the first picture
//   Ahead      the shaders of what comes later on the way
// Both while the loading screen is still up. Having a shader made isn't enough: the card's driver finishes it only when
// something is first drawn with it, and the picture waits for that (a fifth of a second, on a first visit). So each is drawn
// with once, into a single pixel.

type Thing = THREE.Object3D & { material: THREE.Material | THREE.Material[]; isInstancedMesh?: boolean; instanceColor?: unknown };
const isThing = (o: THREE.Object3D): o is Thing => { const q = o as THREE.Mesh & THREE.Points & THREE.Line & THREE.Sprite; return !!(q.isMesh || q.isPoints || q.isLine || q.isSprite); };

/** have the shaders of this one made, for a picture that is drawn into `target` */
function ask(r: THREE.WebGLRenderer, o: THREE.Object3D, scene: THREE.Scene, camera: THREE.Camera, target: THREE.WebGLRenderTarget | null) {
  const was = r.getRenderTarget();
  // (a stand-in with what it looks like and what it is made of, but without what hangs on it: that has its own turn)
  const kids = o.children;
  o.children = [];
  r.setRenderTarget(target);
  try { r.compile(o, camera, scene); } finally { o.children = kids; r.setRenderTarget(was); }
}
/** are all the shaders that were asked for there? */
const made = (r: THREE.WebGLRenderer) => (r.info.programs ?? []).every((p) => (p as unknown as { isReady(): boolean }).isReady());
/** wait for them, but not for ever. (Most browsers make them on the side, and can say how far they are. The others say that they
 *  are ready, and then stop at each one when it is first drawn with) */
async function until(r: THREE.WebGLRenderer) { for (const end = performance.now() + 8000; performance.now() < end && !made(r);) await shown(); }
/** two things with the same one of these need the same shaders */
const looks = (o: Thing) => `${[o.material].flat().map((m) => m.uuid).join()} ${o.isInstancedMesh ? 1 : 0}${o.instanceColor ? 1 : 0}${o.receiveShadow ? 1 : 0}`;

/** a shader that is drawn over a whole picture, and which (null: the screen) */
export type Pass = [THREE.ShaderMaterial, THREE.WebGLRenderTarget | null];
/** (such a one knows nothing of the scene, its lights and its haze) */
const nowhere = new THREE.Scene(), sheet = new THREE.PlaneGeometry(2, 2);
// (the one they are really drawn on has no normals, and with them each would be another shader)
sheet.deleteAttribute('normal');

/** how far round the camera things are got ready that it doesn't look at (m) */
const NEAR = 900;

/** Everything the next picture of the scene needs, and what is done to it afterwards, made ready bit by bit. */
export async function rehearse(r: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.PerspectiveCamera, target: THREE.WebGLRenderTarget, passes: Pass[]) {
  // (these first: they are the longest, and the rest is asked for meanwhile)
  for (const [m, to] of passes) { ask(r, new THREE.Mesh(sheet, m), nowhere, camera, to); await breath(); }
  camera.updateMatrixWorld();
  scene.updateMatrixWorld();
  const view = new THREE.Frustum().setFromProjectionMatrix(new THREE.Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
  const all: Thing[] = [], asked = new Set<string>();
  scene.traverseVisible((o) => { if (isThing(o) && o.layers.test(camera.layers)) all.push(o); });
  for (const o of all) {
    if (o.frustumCulled && !view.intersectsObject(o)) continue;
    const key = looks(o);
    if (asked.has(key)) continue;
    asked.add(key);
    ask(r, o, scene, camera, target);
    await breath();
  }
  await until(r);

  // the same picture in parts: what isn't drawn this time has no layer. (Hiding it would hide what hangs on it, too.) And what stands
  // near by is given to the card whichever way it lies: the camera swings right round when you set off, and a village that is sent
  // over only as it comes into view makes it stumble
  const layers = all.map((o) => o.layers.mask), was = r.getRenderTarget(), ball = new THREE.Sphere();
  const near = all.map((o) => {
    const b = o.isInstancedMesh ? (o as unknown as THREE.InstancedMesh).boundingSphere : (o as unknown as THREE.Mesh).geometry?.boundingSphere;
    return o.frustumCulled && !!b && ball.copy(b).applyMatrix4(o.matrixWorld).distanceToPoint(camera.position) < NEAR;
  });
  try {
    for (const o of all) o.layers.mask = 0;
    for (let k = 0, n = 2; k < all.length;) {
      const from = performance.now(), end = Math.min(all.length, k + n);
      for (let i = k; i < end; i++) { all[i].layers.mask = layers[i]; if (near[i]) all[i].frustumCulled = false; }
      r.setRenderTarget(target);
      r.render(scene, camera);
      r.setRenderTarget(was);
      for (let i = k; i < end; i++) { all[i].layers.mask = 0; if (near[i]) all[i].frustumCulled = true; }
      k = end;
      const took = performance.now() - from;
      n = Math.max(1, took > 24 ? n >> 1 : took < 12 ? n * 2 : n);
      await shown();
    }
  } finally { all.forEach((o, i) => { o.layers.mask = layers[i]; }); }
  const quad = new FullScreenQuad();
  for (const [m, to] of passes) {
    quad.material = m;
    r.setRenderTarget(to);
    quad.render(r);
    r.setRenderTarget(was);
    await breath();
  }
}

/** The shaders that nothing has needed yet. */
export class Ahead {
  private list: { o: Thing; scene?: THREE.Scene }[] = [];
  private asked = new Set<string>();

  /** targets: what the scene is drawn into, in the game, and what is never in it. (The same shader has to be finished once more for
   *  another kind of picture. The water reads the lake's mirror, so it must not be drawn into that) */
  constructor(private r: THREE.WebGLRenderer, private scene: THREE.Scene, private camera: THREE.PerspectiveCamera, private targets: { to: THREE.WebGLRenderTarget; not: THREE.Object3D[] }[]) {}

  /** whatever there is in this, seen or not */
  add(root: THREE.Object3D) {
    root.traverse((o) => {
      if (!isThing(o)) return;
      const key = looks(o);
      if (this.asked.has(key)) return;
      this.asked.add(key);
      this.list.push({ o });
    });
  }

  /** one that is drawn over the whole picture */
  pass(m: THREE.ShaderMaterial) { this.list.push({ o: new THREE.Mesh(sheet, m), scene: nowhere }); }

  /** all of them, and wait until they are there */
  async all() {
    const list = this.list.splice(0);
    for (const q of list) { ask(this.r, q.o, q.scene ?? this.scene, this.camera, this.targets[0].to); await breath(); }
    await until(this.r);
    await this.draw(list.filter((q) => !q.scene).map((q) => q.o));
  }

  /** Each of these once, wherever it is and whether it is shown or not, into a corner of one pixel. (A picture of the game may come
   *  between two lots: so each lot leaves the world as it was) */
  private async draw(list: Thing[]) {
    for (let k = 0, n = 2; k < list.length;) {
      const from = performance.now();
      this.lot(list.slice(k, k + n));
      k += n;
      const took = performance.now() - from;
      n = Math.max(1, took > 24 ? n >> 1 : took < 12 ? n * 2 : n);
      await shown();
    }
  }
  private lot(some: Thing[]) {
    const { r, scene, camera } = this, back: (() => void)[] = [], was = r.getRenderTarget();
    const put = <T, K extends keyof T>(o: T, k: K, v: T[K]) => { const had = o[k]; if (had !== v) { o[k] = v; back.push(() => { o[k] = had; }); } };
    try {
      // (what isn't in the world yet, like another vehicle, comes into it for this. But not its lamp: with one light more in the
      // world, every material would need another shader)
      for (const o of some) {
        let top: THREE.Object3D = o;
        while (top.parent) top = top.parent;
        if (top === scene) continue;
        top.traverse((l) => { if ((l as THREE.Light).isLight) put(l.layers, 'mask', 0); });
        scene.add(top);
        back.push(() => { scene.remove(top); });
      }
      scene.traverse((o) => { if (isThing(o)) put(o.layers, 'mask', 0); });
      for (const o of some) {
        put(o.layers, 'mask', camera.layers.mask);
        put(o, 'frustumCulled', false);
        const im = o as unknown as THREE.InstancedMesh;
        if (im.isInstancedMesh && im.count === 0) put(im, 'count', 1);
        for (let p: THREE.Object3D | null = o; p; p = p.parent) { put(p, 'visible', true); if ((p as THREE.LOD).isLOD) put(p as THREE.LOD, 'autoUpdate', false); }
      }
      this.targets.forEach(({ to, not }, i) => {
        for (const o of not) put(o, 'visible', false); // (the last target's: all of it is put back below)
        put(to, 'scissorTest', true);
        to.scissor.set(0, 0, 1, 1);
        back.push(() => { to.scissor.set(0, 0, to.width, to.height); });
        // (its shadow, too, but once is enough)
        put(r.shadowMap, 'autoUpdate', i === 0 && some.some((o) => o.castShadow));
        r.setRenderTarget(to);
        r.render(scene, camera);
      });
    } finally {
      while (back.length) back.pop()!();
      r.setRenderTarget(was);
    }
  }
}
