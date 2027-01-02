// The wheels of a vehicle that can have a flat tyre, and what is needed to change one by hand (flat.ts): its four wheels as they
// turn, the spare, the rubber of a tyre without air, and how the body leans while one corner of it is up on the jack. The jeep
// and the pickup are built on it; each says in `change` how its own wheels are held on, and where its spare rides.
import * as THREE from 'three';
import { Alike, Parts } from './parts';
import { tyre, type TyreShape } from './realparts';
import { Ride } from './ride';
import { LIMP, Slack } from './slack';
import { LUMP, SAG } from './vehicle';

/** the measures the hands need */
export interface Change {
  /** its tyre: how high the axle is over the ground with nothing on it, and half its width (m) */
  R: number; half: number;
  /** the nuts: how many, how far from the middle of the wheel, how far out from it they sit, and the order they are done in (always the one across) */
  nuts: { n: number; r: number; x: number; order: readonly number[] };
  /** where the frame's rail runs, over the jack; and how far the jack stands behind a front axle, and ahead of a rear one */
  rail: { x: number; y: number }; jack: readonly [number, number];
  /** the spare hangs flat under the back, its outer side down (or else on the tailgate, its outer side to the back) */
  under: boolean;
}

export abstract class Tyred extends Ride {
  abstract readonly change: Change;
  /** the four wheels as they turn, and the spare */
  readonly wheelSpins: THREE.Group[] = [];
  readonly spare = new THREE.Group();
  /** the rubber of a flat tyre (slack.ts), its shape, and the rubber of all the others */
  slack!: Slack;
  private softTyre!: THREE.BufferGeometry;
  private rubber!: THREE.Material;
  private nutMat!: THREE.Material;
  /** a wheel up on the jack: which one, how far (m) it stands off the ground, and how far the body is raised there */
  readonly jack = { wheel: 0, lift: 0, body: 0 };
  /** how the body leans for it: raised by a + b x + c z */
  private lean = { a: 0, b: 0, c: 0 };

  /** for the model: the rubber of its tyres, another one like it for the one without air, their shape, where a cut is in it, and the metal of the nuts */
  protected shod(rubber: THREE.Material, slack: THREE.MeshStandardMaterial, shape: TyreShape, cut: number, nut: THREE.Material) {
    this.rubber = rubber; this.nutMat = nut;
    this.slack = new Slack(slack, shape, cut);
    const Q = new Parts(), g = new THREE.Group();
    tyre(Q, slack, { ...shape, soft: true });
    Q.build(g);
    this.softTyre = (g.children[0] as THREE.Mesh).geometry;
  }

  private alike: Alike | null = null;
  /** for the model, once its wheels are on: all of them are drawn in one go */
  protected match() { this.alike = new Alike(this.group, [...this.wheelSpins, this.spare], 3.6); }
  gather() { this.alike?.update(); }

  /** how the spare sits in its place, turned by `roll` about its own axle */
  stowed(roll: number, to: THREE.Quaternion) {
    to.setFromAxisAngle(_y, Math.PI / 2);
    if (this.change.under) to.multiply(_q.setFromAxisAngle(_z, -Math.PI / 2));
    return to.multiply(_q.setFromAxisAngle(_x, roll));
  }

  /** another wheel just like the spare, for the hands to carry (it shares its shapes and materials) */
  wheelCopy() {
    const g = new THREE.Group();
    for (const m of this.spare.children as THREE.Mesh[]) {
      const c = new THREE.Mesh(m.geometry, m.material);
      c.castShadow = m.castShadow; c.receiveShadow = m.receiveShadow;
      g.add(c);
    }
    return g;
  }

  /** this wheel (one of the four, the spare or a copy) has no air in its tyre, or has it again */
  limp(wheel: THREE.Object3D, yes: boolean) {
    const m = wheel.children.find((c) => (c as THREE.Mesh).material === (yes ? this.rubber : this.slack.mat)) as THREE.Mesh | undefined;
    if (!m) return;
    if (yes) { m.userData.firm = m.geometry; m.geometry = this.softTyre; m.material = this.slack.mat; } else { m.geometry = m.userData.firm; m.material = this.rubber; }
  }

  /** the nuts on this wheel (one of the four, the spare or a copy) are there, or not: somebody has them in hand */
  nuts(wheel: THREE.Object3D, yes: boolean) { for (const m of wheel.children as THREE.Mesh[]) if (m.material === this.nutMat) m.visible = yes; }

  // --- for the picture, once a frame, when the body is where its physics has it ----------------------------------
  /** up on the jack: the body tilts away from that corner, most of it there and a little less than nothing at the far one */
  protected onJack() {
    const { wheel, body } = this.jack, { lean } = this;
    lean.a = lean.b = lean.c = 0;
    if (!(body > 0)) return;
    const { wheels } = this.kind.spec, [x, z] = wheels[wheel];
    lean.b = (0.3 * body) / x; lean.c = (0.6 * body) / (z - wheels[(wheel + 2) % 4][1]); lean.a = body - lean.b * x - lean.c * z;
    this.group.quaternion.multiply(_q.setFromUnitVectors(_y, _v.set(-lean.b, 1, -lean.c).normalize()));
    this.group.position.addScaledVector(this.phys.up, lean.a);
    this.finish.follow(this.group);
  }
  /** how much higher wheel i is in the body for that (the other wheels stay on the ground: their springs let them down) */
  protected raised(i: number) {
    const { wheel, lift, body } = this.jack, { a, b, c } = this.lean, w = this.phys.wheels[i];
    return body > 0 ? (i === wheel ? lift : 0) - (a + b * w.lx + c * w.lz) : 0;
  }
  /** its tyre, without air or with it. (Without, it is pressed as far into itself as the axle has come down; `more`: than its physics has it) */
  protected air(i: number, more = 0) {
    const { wheel, lift, body } = this.jack, w = this.phys.wheels[i];
    this.limp(this.wheelSpins[i], w.flat > 0);
    if (w.flat > 0) this.slack.stand(w.spin, Math.max(LIMP * w.flat, w.contact ? w.flat * (SAG + LUMP * Math.cos(w.spin)) + more - (body > 0 && i === wheel ? lift : 0) : 0));
  }
}

const _x = new THREE.Vector3(1, 0, 0), _y = new THREE.Vector3(0, 1, 0), _z = new THREE.Vector3(0, 0, 1), _v = new THREE.Vector3(), _q = new THREE.Quaternion();
