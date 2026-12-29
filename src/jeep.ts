// The 4x4: a detailed procedural model on what every vehicle has (ride.ts) and the rigid-body physics in vehicle.ts.
//
// The body is one extruded side profile, so it has real wheel arches, a bonnet line and a tub. Around it are the
// flares, bumpers, a winch, a snorkel, lamps, mirrors, a soft top with vinyl windows, a roof rack with jerry cans,
// and a cabin you can see through the windscreen, with a steering wheel that turns. That body is the one you see from
// the driver's seat; from outside the jeep wears a rounder one with the same cabin in it (jeepbody.ts, seenFrom).
// The axles and shock absorbers under it move with the suspension, so you can watch the wheels articulate over rough
// ground. The paint is a clear-coat over the base colour and reflects a baked sky (envmap.ts). Dust builds up on the
// lower body when you drive off the tarmac, and a deep enough river crossing washes it off.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { clamp } from './noise';
import { Parts, V, box, castAsOne, cyl, rb } from './parts';
import { exterior, pulled } from './jeepbody';
import { finsTexture, sidewallTexture, steelWheel, tyre } from './realparts';
import { plateTexture as realPlate } from './shapes';
import { LIMP, Slack } from './slack';
import { Ride, type Kind } from './ride';
import { JEEP, WHEELS, TRACK, MOUNT_Y, STATIC_LEN, WR, SAG, LUMP, type Ground, type World, type Controls } from './vehicle';

export type { Ground, World, Controls };

const KIND: Kind = {
  id: 'jeep', word: 'jeep', spec: JEEP,
  // low beams: a little below level, so the road ahead is bright and the far ground falls off
  lamp: [0.6, 1.02, 2.1], beam: { from: [0, 1.05, 2.15], to: [0, -0.6, 26], fog: [0.76, 0.555, 2.2] },
  tail: { bulbs: [[0.76, 1.07, -2.09]], reach: 0.16 },
  shade: [2.7, 5.1], tread: 0.135,
  views: [{ dist: 9.1, height: 2.35, look: 1.4, wheels: 0.88 }, { dist: 16, height: 5, look: 1.2, wheels: 0.66 }],
  eye: { at: [-0.4, 1.78, -0.04], to: [-0.4, 1.62, 12] }, // (right-hand drive)
  whole: { mid: [0, 1.48, -0.12], half: [1.15, 1.43, 2.63] }, // (with the roof rack and the flags)
  dry: { mid: [0, 0.9, 0], half: [1.05, 1.25, 2.3] },
  dial: [4400, 3900],
};

/** body colours the P key steps through (the first is the default) */
export const PAINTS: { name: string; color: number; out?: number; rough: number; metal: number; coat: number }[] = [
  { name: 'Night black', color: 0x0e0f11, rough: 0.32, metal: 0.35, coat: 1 },
  { name: 'Ladakh red', color: 0x8e1a16, out: 0x6c140a, rough: 0.38, metal: 0.15, coat: 1 },
  { name: 'Army olive', color: 0x4a5330, out: 0x31381f, rough: 0.72, metal: 0.0, coat: 0.15 },
  { name: 'Glacier white', color: 0xe6e4de, rough: 0.4, metal: 0.0, coat: 1 },
  { name: 'Pangong blue', color: 0x1b5486, rough: 0.33, metal: 0.4, coat: 1 },
  { name: 'Desert sand', color: 0xb99b72, rough: 0.55, metal: 0.1, coat: 0.6 },
  { name: 'Prayer-flag yellow', color: 0xd4920f, rough: 0.4, metal: 0.05, coat: 1 },
];

/** a little woven texture for the canvas top (used as a bump map) */
function weaveTexture(repeat = 30) {
  const N = 32, data = new Uint8Array(N * N * 4);
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const over = ((i >> 2) + (j >> 2)) & 1;
    const a = over ? Math.sin(((i % 4) + 0.5) / 4 * Math.PI) : Math.sin(((j % 4) + 0.5) / 4 * Math.PI);
    const v = Math.round(255 * (0.25 + 0.6 * a + 0.15 * Math.random()));
    data.set([v, v, v, 255], (j * N + i) * 4);
  }
  const t = new THREE.DataTexture(data, N, N);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(repeat, repeat);
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.needsUpdate = true;
  return t;
}

/** an Indian number plate: white, black letters, the blue IND strip */
function plateTexture(text: string) {
  const cv = document.createElement('canvas');
  cv.width = 512; cv.height = 112;
  const c = cv.getContext('2d')!;
  c.fillStyle = '#f4f3ee'; c.fillRect(0, 0, 512, 112);
  c.strokeStyle = '#111'; c.lineWidth = 6; c.strokeRect(5, 5, 502, 102);
  c.fillStyle = '#1d4fa0'; c.fillRect(10, 10, 46, 92);
  c.fillStyle = '#fff'; c.font = 'bold 22px Arial, sans-serif'; c.textAlign = 'center'; c.fillText('IND', 33, 92);
  c.fillStyle = '#111'; c.font = 'bold 74px "Arial Narrow", Arial, sans-serif'; c.textBaseline = 'middle';
  c.fillText(text, 284, 60, 430);
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

export class Jeep extends Ride {
  private body = this.group;
  /** the body as the driver sees it, and as everybody else does: only one of them shows (seenFrom) */
  private fromSeat = new THREE.Group();
  private fromOutside = new THREE.Group();
  private wheelPivots: THREE.Group[] = [];
  /** the four wheels as they turn, and the spare on the tailgate */
  readonly wheelSpins: THREE.Group[] = [];
  readonly spare = new THREE.Group();
  /** the rubber of a flat tyre (slack.ts), its shape, and the rubber of all the others */
  slack!: Slack;
  private softTyre!: THREE.BufferGeometry;
  private rubber!: THREE.Material;
  private nutMat!: THREE.Material;
  /** a wheel up on the jack: which one, how far (m) it stands off the ground, and how far the body is raised there */
  readonly jack = { wheel: 0, lift: 0, body: 0 };
  private axles: THREE.Object3D[] = [];
  private shocks: THREE.Object3D[] = [];
  private steeringWheel = new THREE.Group();
  /** its paint: as the driver sees it, and from outside; the bowls of its lamps */
  private paintMat!: THREE.MeshPhysicalMaterial;
  private coatMat!: THREE.MeshPhysicalMaterial;
  private mirrorMat!: THREE.MeshStandardMaterial;

  constructor() {
    super(KIND);
    this.buildModel();
  }

  /** another wheel just like the spare, for the hands to carry (it shares its shapes and materials) */
  wheelCopy() {
    const g = new THREE.Group();
    for (const m of this.spare.children as THREE.Mesh[]) {
      const c = new THREE.Mesh(m.geometry, m.material);
      c.castShadow = m.castShadow; c.receiveShadow = m.receiveShadow;
      c.onBeforeShadow = m.onBeforeShadow; c.onAfterShadow = m.onAfterShadow;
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

  get paints() { return PAINTS; }
  /** repaint the body with PAINTS[i] (wraps around); returns the paint's name */
  setPaint(i: number) {
    this.paintIndex = ((i % PAINTS.length) + PAINTS.length) % PAINTS.length;
    const p = PAINTS[this.paintIndex];
    for (const m of [this.paintMat, this.coatMat]) { m.color.set(p.color); m.roughness = p.rough; m.metalness = p.metal; m.clearcoat = p.coat; }
    if (p.out !== undefined) this.coatMat.color.set(p.out);
    return p.name;
  }

  setLamps(k: number) {
    super.setLamps(k);
    this.mirrorMat.emissiveIntensity = 1.6 * k;
  }

  /** the eye is at p (world space): in the cabin the jeep shows the body made for the driver's view, else its real outside */
  seenFrom(p: THREE.Vector3) {
    this.group.updateWorldMatrix(true, false);
    const { x, y, z } = this.group.worldToLocal(_eye.copy(p));
    this.fromSeat.visible = Math.abs(x) < 0.8 && y > 1.33 && y < 2.05 && z > -1.9 && z < 0.55;
    this.finish.outside = this.fromOutside.visible = !this.fromSeat.visible;
  }

  private buildModel() {
    const dirty = this.dirty.bind(this) as typeof this.dirty;
    const std = (o: THREE.MeshStandardMaterialParameters, env = 1) => {
      const m = new THREE.MeshStandardMaterial(o);
      m.userData.env = env;
      this.envMats.push(m);
      return m;
    };
    const paint = (this.paintMat = dirty(new THREE.MeshPhysicalMaterial({ color: PAINTS[0].color, roughness: PAINTS[0].rough, metalness: PAINTS[0].metal, clearcoat: 1, clearcoatRoughness: 0.06 })));
    this.paintMat.userData.env = 1;
    this.envMats.push(this.paintMat);
    const trim = dirty(std({ color: 0x17181a, roughness: 0.78 }, 0.6));
    const steel = dirty(std({ color: 0x1c1d1f, roughness: 0.42, metalness: 0.65 }, 0.8));
    const chrome = std({ color: 0xdadada, roughness: 0.1, metalness: 1 }, 1.2);
    const glass = new THREE.MeshPhysicalMaterial({ color: 0x1c262c, roughness: 0.02, metalness: 0.0, transparent: true, opacity: 0.28, envMapIntensity: 2.2, depthWrite: false });
    glass.userData.env = 2.2; this.envMats.push(glass);
    const vinyl = std({ color: 0x0c0f12, roughness: 0.12, transparent: true, opacity: 0.8 }, 1.2);
    const lens = new THREE.MeshPhysicalMaterial({ color: 0xffffff, roughness: 0.02, transparent: true, opacity: 0.22 });
    lens.userData.env = 1.4; this.envMats.push(lens);
    const lamp = (this.lampMat = new THREE.MeshBasicMaterial({ color: 0xfff4d8 }));
    const tail = (this.tailMat = this.stop.glass(std({ color: 0x5c0b08, roughness: 0.18, emissive: 0xff0600, emissiveIntensity: 0 }, 1)));
    const rev = (this.revMat = std({ color: 0x9a9a9a, roughness: 0.15, emissive: 0xffffff, emissiveIntensity: 0 }, 1));
    const amber = std({ color: 0xc2700c, roughness: 0.2, emissive: 0x7a3a00, emissiveIntensity: 0.15 }, 1);
    const canvasM = std({ color: 0x222321, roughness: 0.96, bumpMap: weaveTexture(), bumpScale: 1.2, side: THREE.DoubleSide }, 0.35);
    const cabin = std({ color: 0x1f1e1c, roughness: 0.85 }, 0.3);
    const seat = std({ color: 0x3a2e25, roughness: 0.65 }, 0.4);
    const red = std({ color: 0xb01e16, roughness: 0.4, metalness: 0.2 });
    const olive = std({ color: 0x46502c, roughness: 0.8 }, 0.4);
    const orange = std({ color: 0xc8571d, roughness: 0.75 }, 0.4);
    const plate = std({ map: plateTexture('LA 02 J 4512'), roughness: 0.35, metalness: 0.2 }, 0.8);
    // --- the surfaces of the outside (finish.ts)
    const F = this.finish;
    const phy = (o: THREE.MeshPhysicalMaterialParameters, env = 1) => { const m = new THREE.MeshPhysicalMaterial(o); m.userData.env = env; this.envMats.push(m); return m; };
    this.lampOff = 0.05;
    const P0 = PAINTS[0], coat = (this.coatMat = F.on(phy({ color: P0.color, roughness: P0.rough, metalness: P0.metal, clearcoat: P0.coat, clearcoatRoughness: 0.035, specularIntensity: 0.4 }), { dust: 0.06, wave: 0.04, worn: 0.08 }));
    const mirror = (this.mirrorMat = std({ color: 0xa9acae, roughness: 0.1, metalness: 1, emissive: 0xfff2d6, emissiveIntensity: 0 }));
    const out = {
      paint: coat, mirror, lamp, tail, rev,
      trim: F.on(std({ color: 0x1a1b1c, roughness: 0.7 }), { dust: 0.055, wave: 0.03, worn: 0.35 }),
      steel: F.on(std({ color: 0x1c1e20, roughness: 0.5, metalness: 0.5 }), { dust: 0.06, wave: 0.02, worn: 0.35 }),
      chrome: F.on(std({ color: 0xc4c6c8, roughness: 0.14, metalness: 1 }), { dust: 0.04, worn: 0.08 }),
      gun: F.on(std({ color: 0x55585b, roughness: 0.42, metalness: 0.85 }), { dust: 0.12, worn: 0.3 }),
      gloss: F.on(std({ color: 0x0a0b0c, roughness: 0.26 }), { dust: 0.08, worn: 0.12 }),
      gap: new THREE.MeshBasicMaterial({ color: 0x030303 }),
      fins: F.on(std({ map: finsTexture(), roughness: 0.6, metalness: 0.3 }, 0.6), { dust: 0.2 }),
      glass: F.on(phy({ color: 0x05080a, roughness: 0.03, opacity: 0.4 }), { clear: true, wiped: true, dust: 0.1, wave: 0.01 }),
      vinyl: F.on(phy({ color: 0x0c0d0b, roughness: 0.13, opacity: 0.66 }), { clear: true, dust: 0.14, fold: 0.1, wave: 0.08 }),
      lens: F.on(phy({ color: 0x000000, roughness: 0.03, opacity: 0.08 }), { clear: true, dust: 0.03 }),
      amber: F.on(phy({ color: 0x8f3d04, roughness: 0.2, emissive: 0x7a3a00, emissiveIntensity: 0.05, clearcoat: 1, clearcoatRoughness: 0.05 }), { dust: 0.03 }),
      canvas: F.on(std({ color: 0x474743, roughness: 0.97, bumpMap: weaveTexture(110), bumpScale: 0.5, side: THREE.DoubleSide }, 0.8), { dust: 0.08, wave: 0.15, fold: 0.12, worn: 0.1, pulled: pulled() }),
      binding: F.on(std({ color: 0x1b1b19, roughness: 0.92 }, 0.8), { dust: 0.14, fold: 0.1 }),
      load: F.on(std({ vertexColors: true, roughness: 0.82, side: THREE.DoubleSide }), { dust: 0.16, fold: 0.16 }),
      red: F.on(std({ color: 0x6d1712, roughness: 0.55, metalness: 0.2 }), { dust: 0.15, worn: 0.4 }),
      plate: F.on(std({ map: realPlate(['LA 02 J 4512']), roughness: 0.42 }, 0.7), { dust: 0.08 }),
    };
    const inOut = { cabin: F.on(std({ color: 0x232221, roughness: 0.85 }, 0.8)), seat: F.on(std({ color: 0x3a2e25, roughness: 0.7 }, 0.8), { fold: 0.1 }), chrome: out.chrome };
    const wheelMats = {
      rim: F.on(std({ color: 0x6b6d6e, roughness: 0.5, metalness: 0.45 }), { dust: 0.12, worn: 0.35, wheel: true }),
      dark: F.on(std({ color: 0x141517, roughness: 0.65 }), { dust: 0.14, worn: 0.3, wheel: true }),
      steel: F.on(std({ color: 0x7d8084, roughness: 0.42, metalness: 0.85 }), { dust: 0.14, worn: 0.4, wheel: true }),
      nut: F.on(std({ color: 0x8b8e91, roughness: 0.4, metalness: 0.85 }), { dust: 0.12, worn: 0.3, wheel: true }),
    };
    this.nutMat = wheelMats.nut;
    const letters = sidewallTexture('MUD TERRAIN   235/75 R15'), RUBBER = () => F.on(std({ color: 0x262626, map: letters, roughness: 0.9 }, 0.8), { dust: 0.05, worn: 0.2, wheel: true });
    const rubber = (this.rubber = RUBBER()), TYRE = { R: WR, half: 0.135, rim: 0.222, blocks: 24, deep: 0.015 };
    this.slack = new Slack(RUBBER(), TYRE);
    const P = new Parts();
    // dashboard, gauges, seats, a gear lever (right-hand drive, as in India): the same in both bodies
    const cabinParts = (P: Parts, { cabin, seat, chrome }: Record<'cabin' | 'seat' | 'chrome', THREE.Material>) => {
      P.add(cabin, rb(1.6, 0.2, 0.34, 0.05), 0, 1.36, 0.46, -0.15);
      P.add(cabin, rb(0.46, 0.1, 0.16, 0.04), -0.4, 1.48, 0.42);
      for (const gx of [-0.48, -0.32]) P.add(chrome, new THREE.TorusGeometry(0.045, 0.008, 6, 16), gx, 1.46, 0.335, 0.4);
      for (const sx of [-0.4, 0.4]) {
        P.add(seat, rb(0.5, 0.13, 0.5, 0.05), sx, 1.4, -0.2);
        P.add(seat, rb(0.5, 0.62, 0.13, 0.05), sx, 1.72, -0.48, -0.15);
        P.add(seat, rb(0.28, 0.14, 0.1, 0.04), sx, 2.06, -0.53, -0.15);
      }
      P.add(seat, rb(1.3, 0.13, 0.45, 0.05), 0, 1.4, -1.3);
      P.add(seat, rb(1.3, 0.55, 0.12, 0.05), 0, 1.68, -1.58, -0.12);
      P.add(cabin, cyl(0.012, 0.012, 0.25, 6), 0, 1.45, 0.05, -0.3);
    };
    // a string of prayer flags from the antenna to the rack
    const flags = (P: Parts) => {
      const cols = [0x2f6fd0, 0xf1f0ea, 0xd2352c, 0x2f9a4a, 0xf0c02e];
      const a = V(SX - 0.05, 2.31, 0.64), b = V(0.8, 2.25, -1.85);
      const cloth = std({ vertexColors: true, roughness: 0.9, side: THREE.DoubleSide }, 0.2);
      for (let k = 0; k < 10; k++) {
        const t = (k + 0.5) / 10;
        const p = a.clone().lerp(b, t);
        p.y -= Math.sin(t * Math.PI) * 0.12;
        const flag = new THREE.PlaneGeometry(0.11, 0.15), c = new THREE.Color(cols[k % 5]);
        flag.setAttribute('color', new THREE.Float32BufferAttribute([0, 1, 2, 3].flatMap(() => [c.r, c.g, c.b]), 3));
        P.add(cloth, flag, p.x, p.y - 0.08, p.z, 0, Math.atan2(b.x - a.x, b.z - a.z) + Math.PI / 2);
      }
    };

    // --- the body: one side profile with the wheel arches cut in, extruded across the width, edges rounded ---
    const AR = 0.56, AY = 0.5, BOT = 0.58;
    const dz = Math.sqrt(AR * AR - (BOT - AY) ** 2), a0 = Math.atan2(BOT - AY, dz);
    const sh = new THREE.Shape();
    sh.moveTo(-1.98, BOT);
    sh.lineTo(-1.2 - dz, BOT);
    sh.absarc(-1.2, AY, AR, Math.PI - a0, a0, true);
    sh.lineTo(1.25 - dz, BOT);
    sh.absarc(1.25, AY, AR, Math.PI - a0, a0, true);
    sh.lineTo(2.0, BOT);
    sh.lineTo(2.03, 1.0);
    sh.lineTo(2.0, 1.2);
    sh.quadraticCurveTo(1.6, 1.27, 0.7, 1.3);
    sh.lineTo(0.6, 1.33);
    sh.lineTo(-1.95, 1.33);
    sh.lineTo(-1.98, BOT);
    const W = 1.66;
    const shell = new THREE.ExtrudeGeometry(sh, { depth: W, bevelEnabled: true, bevelThickness: 0.06, bevelSize: 0.055, bevelSegments: 4, curveSegments: 24 });
    shell.rotateY(-Math.PI / 2);
    shell.translate(W / 2, 0, 0);
    P.add(paint, shell);
    const SX = W / 2 + 0.06; // the body's side
    // bonnet bulge and its shut line
    P.add(paint, rb(0.92, 0.07, 1.05, 0.03), 0, 1.335, 1.3, 0.06);
    for (const sx of [-1, 1]) P.add(trim, box(0.012, 0.014, 1.34), sx * 0.72, 1.312, 1.35, 0.077);
    // doors: shut lines, hinges, handles
    for (const sx of [-1, 1]) {
      for (const z of [0.52, -0.5]) P.add(trim, box(0.012, 0.7, 0.012), sx * (SX + 0.002), 0.98, z);
      P.add(trim, box(0.012, 0.012, 1.02), sx * (SX + 0.002), 0.64, 0.01);
      for (const y of [0.82, 1.18]) P.add(steel, rb(0.03, 0.09, 0.1, 0.01), sx * (SX + 0.012), y, 0.56);
      P.add(chrome, rb(0.03, 0.035, 0.16, 0.012), sx * (SX + 0.015), 1.2, -0.32);
      // mirror on its arm
      P.add(trim, cyl(0.014, 0.014, 0.2, 6), sx * (SX + 0.08), 1.42, 0.5, 0, 0, sx * 1.1);
      P.add(trim, rb(0.07, 0.17, 0.24, 0.03), sx * (SX + 0.17), 1.5, 0.47);
      P.add(chrome, box(0.05, 0.13, 0.005), sx * (SX + 0.17), 1.5, 0.347);
      // fuel filler on the left, rear quarter
      if (sx > 0) P.add(steel, cyl(0.07, 0.07, 0.015, 18), SX + 0.006, 1.12, -1.45, 0, 0, Math.PI / 2);
    }
    // fender flares: arcs round each wheel, standing proud of the body
    for (const [, z] of WHEELS.slice(0, 1).concat(WHEELS.slice(2, 3))) {
      const fl = new THREE.Shape();
      const ro = AR + 0.11, ri = AR - 0.02, e = 0.05;
      fl.absarc(z, AY, ro, Math.PI + e, -e, true);
      fl.lineTo(z + ri * Math.cos(-e), AY + ri * Math.sin(-e));
      fl.absarc(z, AY, ri, -e, Math.PI + e, false);
      const fg = new THREE.ExtrudeGeometry(fl, { depth: 0.16, bevelEnabled: true, bevelThickness: 0.02, bevelSize: 0.02, bevelSegments: 2, curveSegments: 24 });
      fg.rotateY(-Math.PI / 2);
      for (const sx of [-1, 1]) {
        const g = fg.clone();
        g.translate(sx > 0 ? SX + 0.1 : -SX + 0.06, 0, 0);
        P.add(trim, g);
      }
    }
    // rock sliders under the doors, mud flaps behind the wheels
    for (const sx of [-1, 1]) {
      P.add(steel, cyl(0.045, 0.045, 1.22, 10), sx * (SX + 0.03), 0.5, 0.02, Math.PI / 2);
      for (const z of [-0.45, 0.45]) P.add(steel, box(0.14, 0.05, 0.06), sx * (SX - 0.04), 0.52, z);
      for (const [, wz] of [WHEELS[0], WHEELS[2]]) P.add(trim, box(0.26, 0.3, 0.012), sx * 0.8, 0.36, wz - 0.63);
    }

    // --- the front -------------------------------------------------------------------------------
    const FZ = 2.085; // the front face (the rounded edge brings it out past the profile)
    P.add(trim, rb(1.12, 0.4, 0.05, 0.02), 0, 0.97, FZ - 0.01);
    for (let k = 0; k < 4; k++) P.add(steel, rb(1.08, 0.035, 0.04, 0.012), 0, 0.84 + k * 0.088, FZ + 0.02);
    for (const sx of [-1, 1]) {
      // round headlamps: housing, chrome bezel, reflector bowl, bulb, domed clear lens
      const x = sx * 0.6;
      P.add(paint, cyl(0.165, 0.17, 0.08, 28), x, 1.02, FZ + 0.02, Math.PI / 2);
      P.add(chrome, new THREE.TorusGeometry(0.145, 0.018, 8, 28), x, 1.02, FZ + 0.062);
      P.add(chrome, new THREE.LatheGeometry([[0.02, 0], [0.06, 0.012], [0.1, 0.035], [0.13, 0.07]].map(([r, y]) => new THREE.Vector2(r, y)), 24), x, 1.02, FZ - 0.008, Math.PI / 2);
      P.add(lamp, new THREE.SphereGeometry(0.035, 12, 8), x, 1.02, FZ + 0.01);
      P.add(lamp, new THREE.CircleGeometry(0.045, 16), x, 1.02, FZ + 0.03);
      P.add(lens, new THREE.SphereGeometry(0.3, 24, 6, 0, Math.PI * 2, 0, 0.45), x, 1.02, FZ + 0.06 - 0.3 * Math.cos(0.45), Math.PI / 2);
      P.add(amber, rb(0.08, 0.13, 0.03, 0.012), sx * 0.86, 1.0, FZ - 0.005);
      // bonnet latches
      P.add(trim, rb(0.05, 0.12, 0.04, 0.015), sx * 0.84, 1.15, FZ - 0.01);
    }
    // bumper with a winch, tow hooks, fog lamps, skid plate, number plate
    P.add(steel, rb(1.96, 0.22, 0.24, 0.03), 0, 0.54, 2.1);
    for (const sx of [-1, 1]) {
      P.add(steel, rb(0.3, 0.18, 0.22, 0.03), sx * 0.92, 0.56, 1.98, 0, sx * 0.5);
      P.add(red, new THREE.TorusGeometry(0.05, 0.016, 6, 12, Math.PI), sx * 0.5, 0.5, 2.24, 0, Math.PI / 2, -Math.PI / 2);
      P.add(chrome, new THREE.TorusGeometry(0.055, 0.012, 6, 16), sx * 0.74, 0.55, 2.225);
      P.add(lamp, new THREE.CircleGeometry(0.048, 16), sx * 0.74, 0.55, 2.226);
    }
    P.add(trim, cyl(0.075, 0.075, 0.5, 16), 0, 0.62, 2.2, 0, 0, Math.PI / 2);
    P.add(steel, rb(0.2, 0.08, 0.06, 0.02), 0, 0.56, 2.25);
    P.add(steel, box(1.3, 0.03, 0.62), 0, 0.33, 1.86, 0.18);
    P.add(plate, new THREE.PlaneGeometry(0.5, 0.11), 0, 0.53, 2.224);
    // a snorkel up the right-hand A-pillar
    const sn = new THREE.CatmullRomCurve3([V(-SX - 0.02, 1.08, 1.0), V(-SX - 0.06, 1.3, 0.78), V(-SX - 0.05, 1.7, 0.6), V(-SX - 0.03, 2.02, 0.5)]);
    P.add(trim, new THREE.TubeGeometry(sn, 20, 0.05, 10));
    P.add(trim, rb(0.12, 0.13, 0.2, 0.04), -SX - 0.03, 2.08, 0.54);
    // antenna, on the left wing
    P.add(trim, cyl(0.006, 0.01, 1.0, 5), SX - 0.05, 1.82, 0.7, -0.12);

    // --- windscreen, soft top, cabin ---------------------------------------------------------------
    const ws = new THREE.Group();
    ws.position.set(0, 1.34, 0.6);
    ws.rotation.x = -0.24;
    ws.updateMatrix();
    const wsAdd = (mat: THREE.Material, geo: THREE.BufferGeometry, x: number, y: number, z: number, rz = 0) => {
      const m = new THREE.Matrix4().compose(V(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, 0, rz)), V(1, 1, 1));
      P.addM(mat, geo, ws.matrix.clone().multiply(m));
    };
    wsAdd(paint, rb(1.7, 0.07, 0.08, 0.03), 0, 0.03, 0);
    wsAdd(paint, rb(1.7, 0.08, 0.08, 0.03), 0, 0.72, 0);
    for (const sx of [-1, 1]) wsAdd(paint, rb(0.08, 0.76, 0.08, 0.03), sx * 0.81, 0.38, 0);
    wsAdd(glass, box(1.56, 0.64, 0.012), 0, 0.38, 0.005);
    for (const sx of [-0.35, 0.35]) wsAdd(trim, box(0.55, 0.012, 0.015), sx, 0.15, 0.03, sx > 0 ? 0.18 : 0.18);
    // the canvas top: a little crowned, with clear vinyl side and rear windows
    // (roof, sides and back only: it is open to the windscreen, so you can see out from the driver's seat)
    P.add(canvasM, rb(1.76, 0.06, 2.42, 0.03), 0, 2.05, -0.75);
    P.add(canvasM, rb(1.6, 0.05, 2.2, 0.025), 0, 2.085, -0.75);
    for (const sx of [-1, 1]) {
      P.add(canvasM, rb(0.05, 0.74, 2.42, 0.025), sx * 0.855, 1.7, -0.75);
      P.add(canvasM, rb(0.12, 0.1, 2.42, 0.05), sx * 0.83, 2.02, -0.75);
    }
    P.add(canvasM, rb(1.76, 0.74, 0.05, 0.025), 0, 1.7, -1.935);
    for (const sx of [-1, 1]) {
      P.add(vinyl, box(0.01, 0.38, 0.78), sx * 0.885, 1.8, -0.18);
      P.add(vinyl, box(0.01, 0.38, 0.68), sx * 0.885, 1.8, -1.2);
    }
    P.add(vinyl, box(1.3, 0.38, 0.01), 0, 1.8, -1.967);
    cabinParts(P, { cabin, seat, chrome });
    // steering wheel: its own object so it turns with the wheels
    this.steeringWheel.position.set(-0.4, 1.5, 0.22);
    this.steeringWheel.rotation.x = -0.45;
    const swm = new THREE.Mesh(mergeGeometries([
      new THREE.TorusGeometry(0.19, 0.022, 8, 28),
      ...[0, 2.09, 4.19].map((a) => new THREE.BoxGeometry(0.17, 0.035, 0.02).translate(0.085, 0, 0).rotateZ(a + Math.PI / 2)),
      new THREE.CylinderGeometry(0.055, 0.055, 0.05, 12).rotateX(Math.PI / 2),
    ].map((g) => (g.index ? g.toNonIndexed() : g)).map((g) => { for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(k)) g.deleteAttribute(k); return g; }))!, cabin);
    this.steeringWheel.add(swm);
    this.body.add(this.steeringWheel);

    // --- the back: tail lamps, bumper, plate, exhaust, spare wheel on its carrier ---------------------
    for (const sx of [-1, 1]) {
      P.add(trim, rb(0.17, 0.4, 0.04, 0.015), sx * 0.76, 1.0, -2.04);
      P.add(tail, rb(0.13, 0.24, 0.03, 0.012), sx * 0.76, 1.07, -2.058);
      P.add(rev, rb(0.13, 0.08, 0.03, 0.012), sx * 0.76, 0.88, -2.058);
    }
    P.add(steel, rb(1.92, 0.2, 0.22, 0.03), 0, 0.5, -2.08);
    P.add(steel, box(0.3, 0.06, 0.12), 0, 0.5, -2.22);
    P.add(plate, new THREE.PlaneGeometry(0.5, 0.11), 0.42, 0.74, -2.045, 0, Math.PI);
    P.add(steel, cyl(0.035, 0.035, 0.3, 10), -0.55, 0.36, -2.0, Math.PI / 2 + 0.1);
    P.add(trim, box(0.012, 0.7, 0.012), 0.6, 0.98, -2.045);
    P.add(trim, rb(0.04, 0.12, 0.04, 0.012), 0.52, 1.05, -2.055);
    P.add(steel, rb(0.5, 0.08, 0.12, 0.02), 0, 1.0, -2.08);

    // --- underneath: chassis rails, fuel tank -----------------------------------------------------------
    for (const sx of [-0.5, 0.5]) P.add(steel, box(0.1, 0.16, 3.7), sx, 0.5, 0.05);
    P.add(trim, rb(0.75, 0.22, 0.6, 0.04), 0.1, 0.45, -0.95);

    // --- roof rack and the load: jerry cans, a duffel, a rolled tent ------------------------------------
    for (const sx of [-1, 1]) {
      P.add(steel, box(0.04, 0.05, 2.3), sx * 0.8, 2.22, -0.75);
      for (const z of [0.35, -1.85]) P.add(steel, cyl(0.02, 0.02, 0.3, 6), sx * 0.9, 2.08, z);
    }
    for (let k = 0; k < 5; k++) P.add(steel, box(1.64, 0.035, 0.04), 0, 2.21, 0.3 - k * 0.53);
    for (const [x, z] of [[-0.48, -1.55], [-0.48, -1.27]]) {
      P.add(olive, rb(0.36, 0.46, 0.18, 0.04), x, 2.47, z);
      P.add(olive, rb(0.06, 0.06, 0.12, 0.02), x - 0.1, 2.73, z);
    }
    P.add(orange, new THREE.CapsuleGeometry(0.17, 0.5, 4, 12), 0.3, 2.42, -1.35, 0, 0, Math.PI / 2);
    P.add(olive, cyl(0.15, 0.15, 1.3, 14), 0.05, 2.39, -0.3, 0, 0, Math.PI / 2);
    for (const x of [-0.3, 0.4]) P.add(trim, new THREE.TorusGeometry(0.155, 0.012, 4, 16), x, 2.39, -0.3, 0, Math.PI / 2);

    flags(P);
    P.build(this.fromSeat);
    // --- and the outside, for every other view -----------------------------------------------------------
    const E = new Parts();
    exterior(E, out);
    cabinParts(E, inOut);
    E.build(this.fromOutside);
    this.fromSeat.visible = false; // (until seenFrom says so)
    this.body.add(this.fromSeat, this.fromOutside);

    // --- wheels -----------------------------------------------------------------------------------------
    const wheelParts = (side: number, Q: Parts) => {
      tyre(Q, rubber, TYRE);
      steelWheel(Q, wheelMats, 0.222, 0.135, side);
    };
    for (const [x, z] of WHEELS) {
      const side = Math.sign(x);
      const pivot = new THREE.Group();
      pivot.position.set(x, MOUNT_Y - STATIC_LEN, z);
      const sp = new THREE.Group();
      pivot.add(sp);
      const Q = new Parts();
      wheelParts(side, Q);
      Q.build(sp);
      // the brake caliper stays put while the wheel turns past it
      const cal = new THREE.Mesh(rb(0.05, 0.12, 0.1, 0.02), out.gun);
      cal.position.set(side * -0.02, 0.13, -0.08);
      cal.castShadow = true;
      pivot.add(cal);
      this.group.add(pivot);
      castAsOne(sp);
      this.wheelPivots.push(pivot);
      this.wheelSpins.push(sp);
    }
    {
      const Q = new Parts(), g = new THREE.Group();
      tyre(Q, this.slack.mat, { ...TYRE, soft: true });
      Q.build(g);
      this.softTyre = (g.children[0] as THREE.Mesh).geometry;
    }
    // the spare, on the tailgate
    {
      const spare = this.spare;
      spare.position.set(0, 1.12, -2.27);
      spare.rotation.y = Math.PI / 2;
      const Q = new Parts();
      wheelParts(1, Q);
      Q.build(spare);
      castAsOne(spare); // (a shadow of its own: it comes off)
      this.body.add(spare);
    }

    // axles and shock absorbers: placed each frame from where the wheels are
    const axleMat = out.steel;
    for (let a = 0; a < 2; a++) {
      const ax = new THREE.Group();
      const tube = new THREE.Mesh(cyl(0.05, 0.05, TRACK - 0.3, 10).rotateZ(Math.PI / 2), axleMat);
      const diff = new THREE.Mesh(new THREE.SphereGeometry(0.15, 14, 10).scale(1, 0.9, 1.1), axleMat);
      diff.position.x = -0.12;
      tube.castShadow = diff.castShadow = true;
      ax.add(tube, diff);
      this.body.add(ax);
      this.axles.push(ax);
    }
    for (let i = 0; i < 4; i++) {
      const s = new THREE.Group();
      const outer = new THREE.Mesh(cyl(0.035, 0.035, 0.5, 12).translate(0, -0.25, 0), out.trim);
      const rod = new THREE.Mesh(cyl(0.013, 0.013, 0.5, 8).translate(0, -0.25, 0), out.gun);
      outer.scale.y = 0.55;
      s.add(outer, rod);
      s.userData.rod = rod;
      this.body.add(s);
      this.shocks.push(s);
    }
    // the shadows: each body its own, then what moves (thin sheets of canvas and steel throw one from either side)
    castAsOne(this.fromSeat);
    castAsOne(this.fromOutside, THREE.DoubleSide);
    castAsOne(this.body);
    F.bake(this.group, [-1.3, -0.05, -2.65], [1.3, 2.85, 2.45]);
  }

  syncObject() {
    super.syncObject();
    const p = this.phys;
    // up on the jack: the body tilts away from that corner, most of it there and a little less than nothing at the far one
    const { wheel, lift: off, body } = this.jack;
    let a = 0, b = 0, c = 0;
    if (body > 0) {
      const [x, z] = WHEELS[wheel];
      b = (0.3 * body) / x; c = (0.6 * body) / (z - WHEELS[(wheel + 2) % 4][1]); a = body - b * x - c * z;
      this.group.quaternion.multiply(_tilt.setFromUnitVectors(V(0, 1, 0), V(-b, 1, -c).normalize()));
      this.group.position.addScaledVector(p.up, a);
      this.finish.follow(this.group);
    }
    const wy = [0, 0, 0, 0];
    for (let i = 0; i < 4; i++) {
      const w = p.wheels[i];
      const pv = this.wheelPivots[i];
      wy[i] = MOUNT_Y - clamp(w.len, 0, 0.36);
      // (the other wheels stay on the ground: their springs let them down)
      if (body > 0) wy[i] += (i === wheel ? off : 0) - (a + b * w.lx + c * w.lz);
      pv.position.y = wy[i];
      // (without air it is pressed as far into itself as the axle has come down)
      this.limp(this.wheelSpins[i], w.flat > 0);
      if (w.flat > 0) this.slack.stand(w.spin, Math.max(LIMP * w.flat, w.contact ? w.flat * (SAG + LUMP * Math.cos(w.spin)) - (body > 0 && i === wheel ? off : 0) : 0));
      pv.rotation.y = w.steer;
      this.wheelSpins[i].rotation.x = w.spin;
    }
    // the solid axles tilt as the wheels on each end ride up and down
    for (let a = 0; a < 2; a++) {
      const l = wy[a * 2], r = wy[a * 2 + 1];
      const ax = this.axles[a];
      ax.position.set(0, (l + r) / 2, WHEELS[a * 2][1]);
      ax.rotation.z = Math.atan2(l - r, TRACK);
    }
    for (let i = 0; i < 4; i++) {
      const [x, z] = WHEELS[i];
      const s = this.shocks[i];
      const top = 0.95, bottom = wy[i] + 0.02;
      s.position.set(x * 0.72, top, z + (i < 2 ? -0.12 : 0.12));
      (s.userData.rod as THREE.Mesh).scale.y = (top - bottom) / 0.5;
    }
    this.steeringWheel.rotation.z = -p.steer * 14;
  }
}

const _tilt = new THREE.Quaternion(), _eye = new THREE.Vector3();
