// The camper van: a tall van with a home in it. It is heavy and slow to pull away, leans in the bends, and is at its best
// on the road. Its shape is in vanmodel.ts, how it drives in the numbers below (vehicle.ts says what each one is).
//
// Its night is its own (camp.ts, `house` here): no tent, but the lid of the roof goes up on its cloth walls, the awning
// rolls out over the door and stands on two legs, the door slides back, and lamps are lit inside, under the lid and along
// the awning. Those lamps are worked out in the cloth and the wood themselves; the only light on the ground is the
// lantern's, as with the tent.
import * as THREE from 'three';
import { clamp } from './noise';
import { V } from './parts';
import { netTexture, sidewallTexture } from './realparts';
import { Ride, type Kind } from './ride';
import { atOnce, type Steps } from './breath';
import { dialsTexture, plateTexture, swing } from './shapes';
import type { Spec, World } from './vehicle';
export { AWNING, HINGE, OPEN, awningCloth, roofCloth } from './vanmodel';
import { AWNING, AXLES, LAMP, LOFT, OPEN, TYRE, buildAxle, buildVan, buildWheel, lamplit, solarTexture, type Lamp, type VanMats, type VanParts } from './vanmodel';

const { smoothstep } = THREE.MathUtils;

/** six gears (the first a low one, for the mountains) and a big slow diesel */
export const VAN: Spec = {
  mass: 3100, com: [0, 0.78, 0], inertia: [7800, 8200, 2300],
  wheels: [[0.8, AXLES[0]], [-0.8, AXLES[0]], [0.8, AXLES[1]], [-0.8, AXLES[1]]], wr: TYRE,
  mount: 0.49, rest: 0.26, maxLen: 0.37, bump: 0.03,
  spring: 54000, damp: [4000, 6000], stop: 420000, arb: [2500, 1500],
  lock: [0.64, 0.06], air: 1.9,
  floor: 0.55, draft: 0.4, dampFloat: 3800, paddle: 13000, wade: 2400, keel: 4600,
  gears: [5.2, 3.6, 2.1, 1.4, 1.0, 0.8], reverse: 3.8, final: 5.4, eta: 0.85,
  idle: 750, limit: 3600, curve: [[0, 220], [750, 270], [1200, 380], [1500, 415], [2300, 415], [2800, 365], [3200, 305], [3600, 170]], peak: 415,
  up: [2100, 3100], down: 1150, kick: [1700, 2900], low: [3000, 1300], judge: 2000, held: 2600, stall: [1000, 1800], drag: [22, 0.014],
  hull: [
    [0.88, 0.45, 2.45], [-0.88, 0.45, 2.45], [0.88, 0.45, -2.9], [-0.88, 0.45, -2.9],
    [0.85, 1.25, 2.4], [-0.85, 1.25, 2.4],
    [0.85, 2.4, 1.1], [-0.85, 2.4, 1.1], [0.85, 2.4, -2.8], [-0.85, 2.4, -2.8],
    [0.65, 2.66, 0.6], [-0.65, 2.66, 0.6], [0.65, 2.66, -2.2], [-0.65, 2.66, -2.2],
  ],
  circles: [1.7, 0.55, -0.75, -2.05], round: 0.95,
};

const KIND: Kind = {
  id: 'van', word: 'van', spec: VAN,
  lamp: [0.545, 0.9, 2.6], beam: { from: [0, 0.95, 2.7], to: [0, -0.6, 26], fog: [0.47, 0.53, 2.65] },
  tail: { bulbs: [[0.775, 1.077, -3.02]], reach: 0.16 },
  shade: [2.7, 6.2], tread: 0.115,
  views: [{ dist: 11.6, height: 2.9, look: 1.75, wheels: 0.88 }, { dist: 20, height: 6, look: 1.6, wheels: 0.66 }],
  eye: { at: [-0.45, 1.9, 0.95], to: [-0.45, 1.2, 12] }, // (right-hand drive)
  whole: { mid: [0, 1.42, -0.2], half: [1.3, 1.36, 2.95] },
  dry: { mid: [0, 1.45, -0.2], half: [0.86, 0.95, 2.6] },
  dial: [4000, 3300],
  motor: 2,
  // (hung under the awning)
  lantern: [1.95, 1.94, -0.75],
  home: { awning: [2.1, -0.74], kitchen: [2.35, -1.35] },
};

/** its colours below the waist, by the P key (the first is the one it comes in); above it, it is always cream */
const PAINTS = [
  { name: 'Pangong blue', color: 0x1b5486, rough: 0.33, metal: 0.25, coat: 1 },
  { name: 'Ladakh red', color: 0x8e1a16, rough: 0.38, metal: 0.15, coat: 1 },
  { name: 'Desert sand', color: 0xb99b72, rough: 0.55, metal: 0.1, coat: 0.6 },
  { name: 'Army olive', color: 0x31381f, rough: 0.72, metal: 0, coat: 0.15 },
  { name: 'Prayer-flag yellow', color: 0xd4920f, rough: 0.4, metal: 0.05, coat: 1 },
  { name: 'Glacier white', color: 0xe6e4de, rough: 0.4, metal: 0, coat: 1 },
  { name: 'Night black', color: 0x0e0f11, rough: 0.32, metal: 0.35, coat: 1 },
];

/** the speed at the end of its dial (km/h) */
const FULL = 140;
/** the colour of its lamps */
const WARM = new THREE.Color(0xffa860);

export class Van extends Ride {
  private paintMat!: THREE.MeshPhysicalMaterial;
  private faceMat!: THREE.MeshStandardMaterial;
  private bulb!: THREE.MeshBasicMaterial;
  private parts!: VanParts;
  private pivots: THREE.Group[] = [];
  private spins: THREE.Group[] = [];
  private axles: THREE.Group[] = [];
  /** its lamps: in the home (in the van's frame), under the lid (in the cloth's), and the lantern as it shines on the awning (in the awning's) */
  private lamps: Record<'home' | 'loft' | 'awning', Lamp> = {
    home: { glow: { value: new THREE.Color(0, 0, 0) }, at: { value: LAMP } },
    loft: { glow: { value: new THREE.Color(0, 0, 0) }, at: { value: LOFT } },
    awning: { glow: { value: new THREE.Color(0, 0, 0) }, at: { value: V(KIND.lantern![0] - AWNING.x, KIND.lantern![1] - AWNING.y, KIND.lantern![2]) } },
  };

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

  seenFrom(p: THREE.Vector3) {
    this.group.updateWorldMatrix(true, false);
    const { x, y, z } = this.group.worldToLocal(_a.copy(p));
    this.finish.outside = !(Math.abs(x) < 0.86 && y > 0.7 && y < 2.4 && z > -2.9 && z < 1.75);
  }

  setLamps(k: number) {
    super.setLamps(k);
    this.faceMat.emissiveIntensity = 0.8 * k;
  }

  place(x: number, z: number, yaw: number, world: World) {
    super.place(x, z, yaw, world);
    this.house(1, 0, 0, 0, () => 0);
  }

  // --- the night ------------------------------------------------------------------------------------------
  house(side: number, up: number, door: number, glow: number, ground: (x: number, z: number) => number) {
    const { lid, cloth, doors, awning, legs, cords } = this.parts, g = this.group;
    // the lid turns up about its back edge, and draws its cloth walls up under it
    const a = OPEN * smoothstep(up, 0, 0.7);
    lid.rotation.x = -a;
    cloth.visible = a > 0.004;
    cloth.scale.set(1, Math.max(0.01, Math.sin(a) / Math.sin(OPEN)), Math.cos(a) / Math.cos(OPEN));
    // the door on the camp's side comes a little out of the van's side and slides back along it
    doors.forEach((d, i) => { const k = (i === 0 ? side > 0 : side < 0) ? door : 0; d.position.set((i ? -1 : 1) * 0.075 * smoothstep(k, 0, 0.18), 0, -1.16 * smoothstep(k, 0.1, 1)); });
    // the awning rolls out, then its legs come down to the ground, wherever that is, and a cord from each holds it down
    const k = smoothstep(up, 0.25, 0.85), stand = smoothstep(up, 0.75, 1);
    awning.visible = k > 0.01;
    awning.position.set(side * AWNING.x, AWNING.y, 0);
    awning.scale.set(side * Math.max(k, 0.01), Math.max(k, 0.01), 1);
    legs.concat(cords).forEach((o) => { o.visible = stand > 0.01; });
    if (stand > 0.01) {
      g.updateWorldMatrix(true, false);
      legs.forEach((leg, i) => {
        const top = _a.set(side * (AWNING.x + AWNING.reach * k), AWNING.y - (AWNING.fall + 0.02) * k, AWNING.z[i] + (i ? -0.05 : 0.05));
        for (const [o, out] of [[leg, 0], [cords[i], 1.05]] as const) {
          _b.copy(top).add(_c.set(side * out, -2, i ? 0.35 * out : -0.35 * out));
          g.localToWorld(_b);
          _b.y = ground(_b.x, _b.z) - 0.03;
          g.worldToLocal(_b).sub(top);
          const long = _b.length();
          o.position.copy(top);
          o.quaternion.setFromUnitVectors(DOWN, _b.divideScalar(long));
          o.scale.set(1, long * stand, 1);
        }
      });
    }
    // and the light
    const { home, loft, awning: out } = this.lamps;
    home.glow.value.copy(WARM).multiplyScalar(1.5 * glow);
    loft.glow.value.copy(WARM).multiplyScalar(0.62 * glow);
    out.glow.value.copy(WARM).multiplyScalar(0.4 * glow);
    this.bulb.color.setRGB(1, 0.72, 0.4).multiplyScalar(0.5 + 6 * glow);
  }

  // --- the picture ----------------------------------------------------------------------------------------
  syncObject() {
    super.syncObject();
    if (!this.parts) return; // (the first time, from the constructor)
    const p = this.phys, S = VAN, y = p.wheels.map((w) => S.mount - clamp(w.len, S.bump * 0.5, S.maxLen));
    this.pivots.forEach((pv, i) => {
      pv.position.y = y[i] - SAG;
      pv.rotation.y = p.wheels[i].steer;
      this.spins[i].rotation.x = p.wheels[i].spin;
    });
    this.axles.forEach((ax, i) => {
      const l = y[i * 2], r = y[i * 2 + 1];
      ax.position.set(0, (l + r) / 2, AXLES[i]);
      ax.rotation.z = Math.atan2(l - r, 2 * S.wheels[0][0]);
    });
    const { wheel, needles, prayer } = this.parts;
    wheel.rotation.z = -p.steer * 14;
    needles[0].rotation.z = swing(p.rpm / KIND.dial[0]);
    needles[1].rotation.z = swing((this.speed * 3.6) / FULL);
    // (the road turns it)
    prayer.rotation.y = -0.35 * p.wheels[2].spin;
  }

  *build(): Steps {
    const std = (o: THREE.MeshStandardMaterialParameters, env = 1) => { const m = new THREE.MeshStandardMaterial(o); m.userData.env = env; this.envMats.push(m); return m; };
    const phy = (o: THREE.MeshPhysicalMaterialParameters, env = 1) => { const m = new THREE.MeshPhysicalMaterial(o); m.userData.env = env; this.envMats.push(m); return m; };
    const P0 = PAINTS[0], face = dialsTexture(...KIND.dial, FULL);
    const F = this.finish;
    this.paintMat = F.on(phy({ color: P0.color, roughness: P0.rough, metalness: P0.metal, clearcoat: 1, clearcoatRoughness: 0.04, specularIntensity: 0.35 }), { dust: 0.14, wave: 0.045, worn: 0.08 });
    this.lampMat = new THREE.MeshBasicMaterial({ color: 0xfff4d8 });
    this.lampOff = 0.05;
    this.tailMat = this.stop.glass(std({ color: 0x5c0b08, roughness: 0.18, emissive: 0xff0600, emissiveIntensity: 0 }));
    this.revMat = std({ color: 0x9a9a9a, roughness: 0.15, emissive: 0xffffff, emissiveIntensity: 0 });
    this.faceMat = std({ map: face, roughness: 0.35, emissive: 0xffffff, emissiveMap: face, emissiveIntensity: 0 }, 0.4);
    this.bulb = new THREE.MeshBasicMaterial({ color: 0xffb866 });
    const mats: VanMats = {
      paint: this.paintMat,
      top: F.on(phy({ color: 0xcfc8b6, roughness: 0.4, clearcoat: 0.9, clearcoatRoughness: 0.06, specularIntensity: 0.4 }), { dust: 0.12, wave: 0.04, worn: 0.1 }),
      trim: F.on(std({ color: 0x1b1c1e, roughness: 0.68 }), { dust: 0.06, wave: 0.02, worn: 0.35 }),
      rubber: F.on(std({ color: 0x121212, roughness: 0.82 }), { dust: 0.07, worn: 0.25 }),
      steel: F.on(std({ color: 0x26282b, roughness: 0.5, metalness: 0.65 }), { dust: 0.13, worn: 0.4 }),
      alloy: F.on(std({ color: 0x8d9094, roughness: 0.42, metalness: 0.8 }), { dust: 0.1, worn: 0.3 }),
      gun: F.on(std({ color: 0x55585b, roughness: 0.38, metalness: 0.85 }), { dust: 0.08, worn: 0.25 }),
      gloss: F.on(std({ color: 0x08090a, roughness: 0.22 }), { dust: 0.06, worn: 0.1 }),
      gap: new THREE.MeshBasicMaterial({ color: 0x030303 }),
      net: F.on(std({ map: netTexture(), roughness: 0.6 }, 0.6), { dust: 0.08 }),
      mirror: std({ color: 0xa9acae, roughness: 0.1, metalness: 1 }),
      chrome: F.on(std({ color: 0xc4c6c8, roughness: 0.12, metalness: 1 }), { dust: 0.04, worn: 0.08 }),
      glass: F.on(phy({ color: 0x05080a, roughness: 0.03, opacity: 0.68 }), { clear: true, dust: 0.05, wave: 0.012 }),
      screen: F.on(phy({ color: 0x05080a, roughness: 0.03, opacity: 0.42 }), { clear: true, dust: 0.1, wave: 0.01, wiped: { at: [[-0.5, 1.37], [0.0, 1.37]], r: 0.52, up: 1.24 } }),
      lens: F.on(phy({ color: 0x000000, roughness: 0.03, opacity: 0.08 }), { clear: true, dust: 0.03 }),
      lamp: this.lampMat, tail: this.tailMat, rev: this.revMat, face: this.faceMat, bulb: this.bulb,
      amber: std({ color: 0x9a4a08, roughness: 0.2, emissive: 0x7a3a00, emissiveIntensity: 0.05 }),
      plate: F.on(std({ map: plateTexture(['LA 02 C 1934']), roughness: 0.42 }, 0.6), { dust: 0.08 }),
      tyre: F.on(std({ color: 0x262626, map: sidewallTexture('ALL SEASON   215/75 R16'), roughness: 0.9 }, 0.8), { dust: 0.055, worn: 0.2, wheel: true }),
      rim: F.on(std({ color: 0x7c7e80, roughness: 0.5, metalness: 0.45 }), { dust: 0.13, worn: 0.35, wheel: true }),
      hub: F.on(std({ color: 0x141517, roughness: 0.65 }), { dust: 0.14, worn: 0.3, wheel: true }),
      disc: F.on(std({ color: 0x7d8084, roughness: 0.42, metalness: 0.85 }), { dust: 0.14, worn: 0.4, wheel: true }),
      dash: std({ color: 0x24211e, roughness: 0.78 }, 0.35),
      solar: F.on(phy({ map: solarTexture(), roughness: 0.35, metalness: 0.2, clearcoat: 1, clearcoatRoughness: 0.04 }), { dust: 0.12 }),
      home: lamplit(this.lamps.home), cloth: lamplit(this.lamps.loft), awning: lamplit(this.lamps.awning),
    };
    this.parts = yield* buildVan(this.group, mats);
    VAN.wheels.forEach(([x, z]) => {
      const pivot = new THREE.Group(), spin = new THREE.Group();
      pivot.position.set(x, TYRE, z);
      buildWheel(spin, Math.sign(x), mats);
      pivot.add(spin);
      this.group.add(pivot);
      this.pivots.push(pivot);
      this.spins.push(spin);
    });
    for (const z of AXLES) { const ax = buildAxle(VAN.wheels[0][0] - 0.1, mats); ax.position.z = z; this.group.add(ax); this.axles.push(ax); }
    // (as it stands on the road: lid down, doors shut)
    yield* this.finish.bake(this.group, [-1.35, -0.05, -3.2], [1.35, 2.85, 2.85]);
  }
}

/** how far the weight on it presses a tyre flat (m) */
const SAG = 0.012;
const DOWN = V(0, -1, 0), _a = V(0, 0, 0), _b = V(0, 0, 0), _c = V(0, 0, 0);
