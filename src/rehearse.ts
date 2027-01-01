import * as THREE from 'three';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import { breath, shown } from './breath';

// The graphics card has to be given every shader, every picture and every shape before it can draw with it, and a browser
// that has to do all of that for one picture stands still meanwhile: for seconds, on a phone. So it gets them a few at a
// time, and is left alone after each few:
//   rehearse   what is in the first picture, while the loading screen is still up
//   Ahead      the shaders of what comes later on the way, and of what the lake mirrors: one now and then

type Thing = THREE.Object3D & { material: THREE.Material | THREE.Material[]; isInstancedMesh?: boolean; instanceColor?: unknown };
const isThing = (o: THREE.Object3D): o is Thing => { const q = o as THREE.Mesh & THREE.Points & THREE.Line & THREE.Sprite; return !!(q.isMesh || q.isPoints || q.isLine || q.isSprite); };

/** have the shaders of this one made, for a picture that is drawn into `target` and cut off at `planes` */
function ask(r: THREE.WebGLRenderer, o: THREE.Object3D, scene: THREE.Scene, camera: THREE.Camera, target: THREE.WebGLRenderTarget | null, planes: THREE.Plane[] = []) {
  const was = r.getRenderTarget(), cut = r.clippingPlanes;
  // (a stand-in with what it looks like and what it is made of, but without what hangs on it: that has its own turn)
  const kids = o.children;
  o.children = [];
  r.setRenderTarget(target);
  r.clippingPlanes = planes;
  try { r.compile(o, camera, scene); } finally { o.children = kids; r.clippingPlanes = cut; r.setRenderTarget(was); }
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

  // the same picture in parts: what isn't drawn this time has no layer. (Hiding it would hide what hangs on it, too)
  const layers = all.map((o) => o.layers.mask), was = r.getRenderTarget();
  try {
    for (const o of all) o.layers.mask = 0;
    for (let k = 0, n = 2; k < all.length;) {
      const from = performance.now(), end = Math.min(all.length, k + n);
      for (let i = k; i < end; i++) all[i].layers.mask = layers[i];
      r.setRenderTarget(target);
      r.render(scene, camera);
      r.setRenderTarget(was);
      for (let i = k; i < end; i++) all[i].layers.mask = 0;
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
  private list: { o: Thing; planes?: THREE.Plane[]; scene?: THREE.Scene }[] = [];
  private asked = new Set<string>();

  constructor(private r: THREE.WebGLRenderer, private scene: THREE.Scene, private camera: THREE.PerspectiveCamera, private target: THREE.WebGLRenderTarget) {}

  /** whatever there is in this, seen or not; planes: and the same again for a picture that is cut off there; first: before all others */
  add(root: THREE.Object3D, planes?: THREE.Plane[], first = false) {
    const more: typeof this.list = [];
    root.traverse((o) => {
      if (!isThing(o)) return;
      const key = looks(o) + (planes ? ' cut' : '');
      if (this.asked.has(key)) return;
      this.asked.add(key);
      more.push({ o, planes });
    });
    this.list = first ? [...more, ...this.list] : [...this.list, ...more];
  }

  /** one that is drawn over the whole picture */
  pass(m: THREE.ShaderMaterial) { this.list.push({ o: new THREE.Mesh(sheet, m), scene: nowhere }); }

  get left() { return this.list.length; }

  /** the next one that isn't there yet (or a few that are), if the one before it is done */
  step() {
    if (!made(this.r)) return;
    const had = this.r.info.programs?.length;
    for (let k = 0; k < 8 && this.r.info.programs?.length === had; k++) this.next();
  }
  private next() {
    const q = this.list.shift();
    if (q) ask(this.r, q.o, q.scene ?? this.scene, this.camera, this.target, q.planes);
  }
  /** what is left, now */
  rest() { while (this.list.length) this.next(); }
  /** what is left, and wait until it is there */
  async all() {
    while (this.list.length) { this.next(); await breath(); }
    await until(this.r);
  }
}
