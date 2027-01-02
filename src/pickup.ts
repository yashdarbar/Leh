// The pickup: four doors and an open back full of camping things. Longer than the jeep and heavier, it sits steadier on
// bad ground and at speed, but it needs more room to turn. Its shape is in pickupmodel.ts, how it drives in the numbers
// below (vehicle.ts says what each one is).
//
// Its night is the jeep's: the tent, and the lantern on its roof. The rolled tent and the box with the kitchen are then
// gone from the back, and the tailgate is down.
import * as THREE from 'three';
import { clamp } from './noise';
import { ARM, AXLES, SHAPE, SPARE, TYRE, buildArm, buildAxle, buildPickup, buildWheel, type PickupMats, type PickupParts } from './pickupmodel';
import type { Kind } from './ride';
import { atOnce, type Steps } from './breath';
import { decalTexture, netTexture, sidewallTexture } from './realparts';
import { dialsTexture, plateTexture, swing } from './shapes';
import type { Controls, Spec, World } from './vehicle';
import { Tyred, type Change } from './wheelset';

/** six gears (the first a low one, for the mountains) and a diesel that pulls from low down */
export const PICKUP: Spec = {
  mass: 2190, com: [0, 0.62, 0.05], inertia: [4300, 4600, 1250],
  wheels: [[0.785, AXLES[0]], [-0.785, AXLES[0]], [0.785, AXLES[1]], [-0.785, AXLES[1]]], wr: TYRE,
  mount: 0.543, rest: 0.27, maxLen: 0.375, bump: 0.03,
  spring: 46000, damp: [3900, 5600], stop: 320000, arb: [15000, 11000],
  lock: [0.58, 0.05], air: 0.8,
  floor: 0.55, draft: 0.36, dampFloat: 2700, paddle: 10500, wade: 1800, keel: 3400,
  gears: [4.9, 3.2, 2.0, 1.38, 1.0, 0.74], reverse: 3.6, final: 6.1, eta: 0.85,
  idle: 800, limit: 4200, curve: [[0, 180], [1000, 255], [1500, 350], [1900, 392], [2600, 392], [3200, 368], [3600, 340], [4000, 265], [4200, 190]], peak: 392,
  up: [2300, 3600], down: 1200, kick: [1850, 3200], low: [3500, 1450], judge: 2300, held: 2900, stall: [1250, 2100], drag: [19, 0.013],
  hull: [
    [0.88, 0.5, 2.38], [-0.88, 0.5, 2.38], [0.86, 0.5, -2.8], [-0.86, 0.5, -2.8],
    [0.84, 1.1, 2.28], [-0.84, 1.1, 2.28], [0.88, 1.22, -2.7], [-0.88, 1.22, -2.7],
    [0.68, 1.72, 0.4], [-0.68, 1.72, 0.4], [0.7, 1.74, -1.17], [-0.7, 1.74, -1.17], [0, 1.8, -0.2],
  ],
  circles: [1.5, 0.37, -0.76, -1.89], round: 0.97,
};

const KIND: Kind = {
  id: 'pickup', word: 'pickup', spec: PICKUP,
  lamp: [0.62, 0.95, 2.42], beam: { from: [0, 0.98, 2.5], to: [0, -0.6, 26], fog: [0.66, 0.59, 2.46] },
  tail: { bulbs: [[0.84, 1.03, -2.72], [0.84, 0.885, -2.72]], reach: 0.2 },
  shade: [2.7, 6.1], tread: 0.125,
  views: [{ dist: 10.2, height: 2.5, look: 1.4, wheels: 0.88 }, { dist: 17.5, height: 5.3, look: 1.25, wheels: 0.66 }],
  eye: { at: [-0.4, 1.47, 0.17], to: [-0.4, 1.3, 12] }, // (right-hand drive)
  whole: { mid: [0, 0.98, -0.35], half: [1.15, 0.95, 2.87] }, // (with the tailgate down)
  dry: { mid: [0, 1.15, 0], half: [0.8, 0.6, 0.95] },
  dial: [5000, 4100],
  motor: 3,
  // (on the edge of the roof)
  lantern: [0.5, 1.855, -0.3],
};

/** its colours by the P key (the first is the one it comes in) */
const PAINTS = [
  { name: 'Ladakh red', color: 0x76100d, rough: 0.42, metal: 0.3, coat: 1 },
  { name: 'Glacier white', color: 0xe6e4de, rough: 0.4, metal: 0, coat: 1 },
  { name: 'Desert sand', color: 0xb99b72, rough: 0.55, metal: 0.1, coat: 0.6 },
  { name: 'Army olive', color: 0x31381f, rough: 0.72, metal: 0, coat: 0.15 },
  { name: 'Pangong blue', color: 0x1b5486, rough: 0.33, metal: 0.4, coat: 1 },
  { name: 'Night black', color: 0x0e0f11, rough: 0.32, metal: 0.35, coat: 1 },
  { name: 'Prayer-flag yellow', color: 0xd4920f, rough: 0.4, metal: 0.05, coat: 1 },
];

/** the speed at the end of its dial (km/h); how far the tailgate comes down (rad) */
const FULL = 160, DOWN = 1.52;

/** six nuts, the rails of its frame a little further in and lower than the jeep's, and the spare under the back. (The jack stands clear of the mud flaps) */
const CHANGE: Change = { R: TYRE, half: SHAPE.half, nuts: { n: 6, r: 0.055, x: 0.0619, order: [0, 3, 1, 4, 2, 5] }, rail: { x: 0.43, y: 0.385 }, jack: [0.7, 0.62], under: true };

export class Pickup extends Tyred {
  readonly change = CHANGE;
  private paintMat!: THREE.MeshPhysicalMaterial;
  private faceMat!: THREE.MeshStandardMaterial;
  private stripMat!: THREE.MeshBasicMaterial;
  private parts!: PickupParts;
  private pivots: THREE.Group[] = [];
  private axle!: THREE.Group;
  private arms: THREE.Group[] = [];
  /** the camp is up; how far the tailgate is down, 0..1 */
  private camped = false;
  private open = 0;

  /** later: whoever asks for it has it built (`build`), a little at a time */
  constructor(later = false) {
    super(KIND);
    if (!later) atOnce(this.build());
  }

  setPaint(i: number) {
    this.paintIndex = ((i % PAINTS.length) + PAINTS.length) % PAINTS.length;
    const p = PAINTS[this.paintIndex];
    this.paintMat.color.set(p.color);
    this.paintMat.roughness = p.rough;
    this.paintMat.metalness = p.metal;
    this.paintMat.clearcoat = p.coat;
    return p.name;
  }

  setLamps(k: number) {
    super.setLamps(k);
    this.faceMat.emissiveIntensity = 0.8 * k;
    this.stripMat.color.setRGB(1, 0.98, 0.94).multiplyScalar(0.75 + 9 * k);
  }

  // --- the night: the tailgate comes down, and the tent and the kitchen are taken out over it ------------------
  rest() { this.camped = true; }
  ready() { this.camped = false; }

  place(x: number, z: number, yaw: number, world: World) {
    this.camped = false;
    this.open = 0;
    super.place(x, z, yaw, world);
  }

  step(dt: number, ctl: Controls, world: World) {
    super.step(dt, ctl, world);
    this.open = clamp(this.open + dt * (this.camped ? 1.1 : -1.8), 0, 1);
  }

  // --- the picture ----------------------------------------------------------------------------------------
  syncObject() {
    super.syncObject();
    if (!this.parts) return; // (the first time, from the constructor)
    const p = this.phys, S = PICKUP, { jack } = this;
    this.onJack();
    const y = p.wheels.map((w, i) => S.mount - clamp(w.len, S.bump * 0.5, S.maxLen) + this.raised(i));
    this.pivots.forEach((pv, i) => {
      // (off the ground nothing presses it)
      const sag = i === jack.wheel ? Math.max(0, SAG - jack.lift) : SAG;
      pv.position.y = y[i] - sag;
      pv.rotation.y = p.wheels[i].steer;
      this.wheelSpins[i].rotation.x = p.wheels[i].spin;
      this.air(i, sag);
    });
    this.axle.position.y = (y[2] + y[3]) / 2;
    this.axle.rotation.z = Math.atan2(y[2] - y[3], 2 * S.wheels[0][0]);
    // (their far end is a little below the middle of the wheel)
    this.arms.forEach((a, i) => { a.rotation.z = Math.asin(clamp((y[i] - 0.09 - ARM.y) / ARM.long, -0.6, 0.6)); });
    const { gate, camp, wheel, needles } = this.parts, k = this.open;
    // (it drops, and the stays stop it)
    gate.rotation.x = -DOWN * (k * k * (3 - 2 * k) + 0.02 * Math.sin(k * Math.PI));
    camp.visible = k < 0.6;
    wheel.rotation.z = -p.steer * 14;
    needles[0].rotation.z = swing(p.rpm / KIND.dial[0]);
    needles[1].rotation.z = swing((this.speed * 3.6) / FULL);
  }

  seenFrom(p: THREE.Vector3) {
    this.group.updateWorldMatrix(true, false);
    const { x, y, z } = this.group.worldToLocal(_eye.copy(p));
    this.finish.outside = !(Math.abs(x) < 0.8 && y > 1 && y < 1.75 && z > -0.95 && z < 0.9);
  }

  *build(): Steps {
    const std = (o: THREE.MeshStandardMaterialParameters, env = 1) => { const m = new THREE.MeshStandardMaterial(o); m.userData.env = env; this.envMats.push(m); return m; };
    const phy = (o: THREE.MeshPhysicalMaterialParameters, env = 1) => { const m = new THREE.MeshPhysicalMaterial(o); m.userData.env = env; this.envMats.push(m); return m; };
    const P0 = PAINTS[0], face = dialsTexture(...KIND.dial, FULL);
    const F = this.finish;
    this.paintMat = F.on(phy({ color: P0.color, roughness: P0.rough, metalness: P0.metal, clearcoat: 1, clearcoatRoughness: 0.03, specularIntensity: 0.35 }), { dust: 0.07, wave: 0.03, worn: 0.08 });
    this.lampMat = new THREE.MeshBasicMaterial({ color: 0xfff4d8 });
    this.lampOff = 0.05;
    this.stripMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
    this.tailMat = this.stop.glass(std({ color: 0x5c0b08, roughness: 0.18, emissive: 0xff0600, emissiveIntensity: 0 }));
    this.revMat = std({ color: 0x9a9a9a, roughness: 0.15, emissive: 0xffffff, emissiveIntensity: 0 });
    this.faceMat = std({ map: face, roughness: 0.35, emissive: 0xffffff, emissiveMap: face, emissiveIntensity: 0 }, 0.4);
    // (the nuts are apart from the disc, though they look the same: they come off)
    const DISC = () => F.on(std({ color: 0x84878b, roughness: 0.38, metalness: 0.9 }, 1), { dust: 0.12, worn: 0.4, wheel: true });
    const letters = sidewallTexture('ALL TERRAIN   245/70 R16'), RUBBER = () => F.on(std({ color: 0x262626, map: letters, roughness: 0.9 }, 0.8), { dust: 0.055, worn: 0.2, wheel: true });
    const mats: PickupMats = {
      paint: this.paintMat,
      trim: F.on(std({ color: 0x1b1c1e, roughness: 0.68 }, 1), { dust: 0.055, wave: 0.02, worn: 0.35 }),
      steel: F.on(std({ color: 0x26282b, roughness: 0.5, metalness: 0.65 }, 1), { dust: 0.13, worn: 0.4 }),
      chrome: F.on(std({ color: 0xc4c6c8, roughness: 0.12, metalness: 1 }, 1), { dust: 0.04, worn: 0.08 }),
      gun: F.on(std({ color: 0x4a4d50, roughness: 0.3, metalness: 0.9 }, 1), { dust: 0.06, worn: 0.15 }),
      gloss: F.on(std({ color: 0x08090a, roughness: 0.2 }, 1), { dust: 0.06, worn: 0.1 }),
      net: F.on(std({ map: netTexture(), roughness: 0.6 }, 0.6), { dust: 0.08 }),
      strip: this.stripMat,
      gap: new THREE.MeshBasicMaterial({ color: 0x030303 }),
      decal: F.on(std({ map: decalTexture('4x4', '#b9bcbf', '#17181a'), roughness: 0.45, transparent: true }, 0.8), { dust: 0.06 }),
      rim: F.on(std({ color: 0x33363a, roughness: 0.42, metalness: 0.7 }, 1), { dust: 0.08, worn: 0.3, wheel: true }),
      hub: F.on(std({ color: 0x141517, roughness: 0.6 }, 1), { dust: 0.12, worn: 0.3, wheel: true }),
      disc: DISC(), nut: DISC(),
      bright: F.on(std({ color: 0x8b8f93, roughness: 0.3, metalness: 0.9 }, 1), { dust: 0.06, worn: 0.25, wheel: true }),
      alloy: F.on(std({ color: 0x8d9094, roughness: 0.4, metalness: 0.75 }, 1), { dust: 0.1, worn: 0.3 }),
      glass: F.on(phy({ color: 0x05080a, roughness: 0.03, opacity: 0.55 }, 1), { clear: true, dust: 0.05 }),
      lens: F.on(phy({ color: 0x000000, roughness: 0.03, opacity: 0.08 }, 1), { clear: true, dust: 0.03 }),
      lamp: this.lampMat, tail: this.tailMat, rev: this.revMat, face: this.faceMat,
      amber: std({ color: 0x9a4a08, roughness: 0.2, emissive: 0x7a3a00, emissiveIntensity: 0.05 }),
      plate: std({ map: plateTexture(['LA 02 B 2758']), roughness: 0.4 }, 0.6),
      tyre: RUBBER(),
      dash: std({ color: 0x232222, roughness: 0.78 }, 0.35),
      cab: new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }),
      load: F.on(std({ vertexColors: true, side: THREE.DoubleSide, roughness: 0.8 }, 1), { dust: 0.14, fold: 0.12 }),
    };
    this.parts = yield* buildPickup(this.group, mats);
    this.shod(mats.tyre, RUBBER(), SHAPE, 0.322, mats.nut);
    PICKUP.wheels.forEach(([x, z], i) => {
      const pivot = new THREE.Group(), spin = new THREE.Group(), side = Math.sign(x);
      pivot.position.set(x, TYRE, z);
      buildWheel(spin, side, mats);
      pivot.add(spin);
      this.group.add(pivot);
      this.pivots.push(pivot);
      this.wheelSpins.push(spin);
      if (i > 1) return;
      // (the right one is the left one turned round; the frame it turns in keeps "up" the same for both)
      const frame = new THREE.Group(), arm = buildArm(mats);
      frame.position.set(side * ARM.x, ARM.y, z);
      if (side < 0) frame.rotation.y = Math.PI;
      frame.add(arm);
      this.group.add(frame);
      this.arms.push(arm);
    });
    // the spare, a real one: it comes off
    this.spare.position.set(...SPARE);
    this.stowed(0, this.spare.quaternion);
    buildWheel(this.spare, 1, mats);
    this.group.add(this.spare);
    this.axle = buildAxle(PICKUP.wheels[0][0] - 0.1, mats);
    this.axle.position.z = AXLES[1];
    this.group.add(this.axle);
    this.match();
    yield* this.finish.bake(this.group, [-1.3, -0.05, -3.1], [1.3, 1.95, 2.75]);
  }
}

const _eye = new THREE.Vector3();
/** how far the weight on it presses a tyre flat (m) */
const SAG = 0.012;
