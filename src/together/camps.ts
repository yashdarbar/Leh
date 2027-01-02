// Somebody else's camp. Word of it says only where the tent stands and which way its door looks, on which side the kitchen is, where the
// fire is and how high it burns, and if the lantern is lit (camped.ts). Everything else has its place from that, by the same rules as in
// their own game (camp.ts): so it stands here just as they see it. It is made of the same shapes too, a little simpler.
//
// Their lantern and their fire give no light as your own do, since the game has one real lamp and one fire that does. They glow, and so
// does the tent, and each lays its soft pool of light (lanterns.ts); and while no fire of your own burns, the nearest of theirs has
// that one light. The camper van has no tent: its roof goes up and its awning comes out, over what the van looks like to others.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { KIT, LEGS, LONE, STOOLS, TW, kitchenGeometry, lanternGeometry, poleGeometry, tentGeometry, type Camp } from '../camp';
import { CampFire, FIRE_ROUND, PILE } from '../campfire';
import { uBare, uHearth } from '../cover';
import { PHONE } from '../quality';
import { made, type Piece } from './bench';
import { HIGHEST, STRIDE } from './camped';
import type { Glows } from './crowd';
import type { Lanterns } from './lanterns';
import { Many } from './many';
import type { Person } from './person';

const { clamp, lerp, smoothstep } = THREE.MathUtils;
const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z), Y = V(0, 1, 0), ONE = V(1, 1, 1);
/** how many tents are drawn in full, and how many more with less; how far each goes, and what stands beside them (m) */
const NEAR = PHONE ? 2 : 5, NEAR_TO = PHONE ? 26 : 45, MOST = PHONE ? 14 : 30, TENT_TO = PHONE ? 700 : 1600, KIT_TO = PHONE ? 90 : 170, GLOW_TO = 9000;
/** how many fires burn with flames at once, and from how far; further off it is only their glow */
const FIRES = PHONE ? 1 : 3, FIRE_TO = PHONE ? 70 : 130;
/** where the lantern stands (pickup.ts, van.ts, motorcycle.ts: Kind.lantern), or hangs from the roof rack, on the left; and how bright that and a fire are to others */
const HOOK: Record<string, [number, number, number]> = { jeep: [1.08, 2.0, -0.35], pickup: [0.5, 1.855, -0.3], van: [1.95, 1.94, -0.75], motorcycle: [0, 1.272, -0.75] }, LANTERN = 1.5, FIRE = 1.3;
/** the van's kitchen (van.ts: Kind.home) */
const HOME_KIT = [2.35, -1.35];
/** how far in front of a stool they are who sit on it, and how far from it one can be to sit down on it (m) */
const FRONT = 0.27, REACH = 1.9;

/** a camp as it stands there. All of it from the middle of the map */
export interface Place {
  /** what it was made from: which word of it, and where the vehicle stood */
  no: number; at: THREE.Vector3; turn: THREE.Quaternion;
  /** its middle */
  x: number; y: number; z: number;
  tent: THREE.Matrix4 | null; kitchen: THREE.Matrix4; lantern: THREE.Matrix4; shape: number;
  /** the middle of the lantern's pool of light */
  pool: [number, number];
  fire: { x: number; y: number; z: number; normal: THREE.Vector3; pile: number } | null;
  /** where each stool is, and which way one looks who sits there; and the one that the rider of a motorcycle goes to */
  stools: { x: number; y: number; z: number; face: number }[]; rider: number;
  /** the awning's legs and cords, in the van's own frame, each 1 m long and as thin as it is; and how long they are */
  sticks: { m: THREE.Matrix4; long: number }[];
  /** what stands in your way: x, z, cos and sin of how it is turned, half as wide and half as deep, and how round it is (m) */
  solid: number[];
}

/** a shape with colours of its own (camp.ts), with the look that the shared material wants. kind: what its points do (many.ts) */
function dressed(g: THREE.BufferGeometry, kind = 0, rough = 0.9) {
  const a = g.index ? g.toNonIndexed() : g, n = a.attributes.position.count, col = a.attributes.color, look = new Uint8Array(n * 4), shine = new Uint8Array(n * 4), c = new THREE.Color();
  for (let i = 0; i < n; i++) { const hex = c.fromBufferAttribute(col, i).getHex(); look.set([(hex >> 16) & 255, (hex >> 8) & 255, hex & 255, kind], i * 4); shine.set([rough * 255, 0, 0, 0], i * 4); }
  a.deleteAttribute('uv'); a.deleteAttribute('color');
  a.setAttribute('aLook', new THREE.BufferAttribute(look, 4, true)); a.setAttribute('aShine', new THREE.BufferAttribute(shine, 4, true));
  return a;
}
const both = (...g: THREE.BufferGeometry[]) => mergeGeometries(g, false)!;

/** a fire that burns with flames, and whose it is now */
interface Hearth { fire: CampFire; who: Person | null; no: number }
/** what of the van goes up */
interface Roof { lid: Many; cloth: Many; awning: Many; stick: Many; hinge: THREE.Vector3; open: number; out: { x: number; y: number; z: [number, number] } }

export class Camps {
  /** moved along with the eye, as all of the others (crowd.ts) */
  readonly group = new THREE.Group();
  readonly parts: Many[];
  private tent: Many[]; private gear: Many; private kitchen: Many; private lantern: Many[];
  private roof: Roof | null = null; private coming = false;
  private hearths: Hearth[];
  private places = new WeakMap<Person, Place>();
  /** the fires and tents close to the eye in this picture */
  private near: { p: Person; q: Place; far: number; k: number }[] = [];
  private last = performance.now();
  /** whose fire has the one light of a fire now */
  private warmed: Person | null = null;

  /** mat, cloth: the material of all of them, and the same for what is seen from both sides; floor: how high the ground is; tidy: stones and bushes that are
   *  cleared away for a tent */
  constructor(private mat: THREE.Material, private cloth: THREE.Material, private floor: (x: number, z: number) => number, private tidy: (x: number, z: number, r: number) => void) {
    const full = tentGeometry(undefined, 0.75), less = tentGeometry(undefined, 0.3), k = kitchenGeometry(), lantern = (arm: boolean, pole = false) => { const l = lanternGeometry(arm); return both(dressed(l.solid, 0, 0.6), dressed(l.glass, 7), ...(pole ? [dressed(poleGeometry(), 0, 0.5)] : [])); };
    this.tent = [new Many(dressed(full.cloth, 6), cloth, NEAR, true, 'lit'), new Many(both(dressed(less.cloth, 6), dressed(less.gear, 0)), cloth, MOST, false, 'lit')];
    this.gear = new Many(dressed(full.gear), mat, NEAR, true);
    this.kitchen = new Many(both(dressed(k.solid, 0, 0.7), dressed(k.flame, 8)), mat, MOST, !PHONE, 'lit');
    this.lantern = [lantern(true), lantern(false), lantern(false, true)].map((g) => new Many(g, mat, MOST, false, 'lit'));
    this.parts = [...this.tent, this.gear, this.kitchen, ...this.lantern];
    this.group.add(...this.parts.map((m) => m.mesh));
    const plain = new THREE.MeshLambertMaterial({ vertexColors: true });
    this.hearths = Array.from({ length: FIRES }, () => ({ fire: new CampFire(plain, true), who: null, no: 0 }));
    for (const { fire } of this.hearths) { fire.group.visible = false; this.group.add(fire.group); }
  }

  /** a drawing of each, so that the card is ready for it (crowd.ts) */
  show(all: boolean) { for (const h of this.hearths) { h.fire.group.visible = all; if (all) h.fire.seen(0, 0, 1, true, true); } }

  // --- where everything stands

  /** somebody's camp, or null: they have none */
  place(p: Person): Place | null {
    const c = p.camp, s = p.now;
    if (!c) return null;
    const was = this.places.get(p);
    // (packed up, it stays where it was until it is down; and what is beside a vehicle goes by where that stands, of which word may come later)
    if (was && (!p.told.camp || (was.no === p.told.no && (c.lone || (was.at.distanceToSquared(s.pos) < 1e-3 && Math.abs(was.turn.dot(s.turn)) > 0.99999))))) return was;
    const { lone, side } = c, home = p.ride === 'van' && !lone, { floor } = this;
    /** the flat sheet that fits the ground R round best, and how far the ground leaves it */
    const sheet = (x: number, z: number, R: number) => {
      const h: number[] = [];
      let y = 0, gx = 0, gz = 0, off = 0;
      for (let k = 0; k < 8; k++) { const a = k * 0.7854; h.push(floor(x + Math.cos(a) * R, z + Math.sin(a) * R)); y += h[k] / 8; gx += (h[k] * Math.cos(a)) / (4 * R); gz += (h[k] * Math.sin(a)) / (4 * R); }
      for (let k = 0; k < 8; k++) off = Math.max(off, Math.abs(h[k] - y - R * (gx * Math.cos(k * 0.7854) + gz * Math.sin(k * 0.7854))));
      return { y, off: Math.max(off, Math.abs(floor(x, z) - y)), normal: V(-gx, 1, -gz).normalize() };
    };
    const ahead = V(0, 0, 1).applyQuaternion(s.turn), way = lone ? c.yaw : Math.atan2(ahead.x, ahead.z), base = lone ? c : s.pos, cs = Math.cos(way), sn = Math.sin(way), car = new THREE.Matrix4().compose(s.pos, s.turn, ONE);
    /** so far across, on the camp's side, and out in front: of the tent that stands by itself, or of the vehicle */
    const of = (across: number, out: number): [number, number] => [base.x + side * across * cs + out * sn, base.z - side * across * sn + out * cs];
    const turned = (x: number, y: number, z: number, yaw: number) => new THREE.Matrix4().compose(V(x, y, z), new THREE.Quaternion().setFromAxisAngle(Y, yaw), ONE);
    const solid: number[] = [], block = (x: number, z: number, yaw: number, w: number, d: number, round = 0) => { solid.push(x, z, Math.cos(yaw), Math.sin(yaw), w, d, round); };

    // --- the tent
    let tent: THREE.Matrix4 | null = null, y = s.pos.y;
    if (!home) {
      const u = sheet(c.x, c.z, 1.7), ts = Math.sin(c.yaw), tc = Math.cos(c.yaw);
      y = u.y;
      tent = new THREE.Matrix4().compose(V(c.x, u.y - 0.02 - (lone ? Math.max(0, u.off - 0.1) : 0), c.z), new THREE.Quaternion().setFromUnitVectors(Y, u.normal).multiply(new THREE.Quaternion().setFromAxisAngle(Y, c.yaw)), ONE);
      block(c.x - 0.17 * ts, c.z - 0.17 * tc, c.yaw, TW, 1.17);
      block(c.x + 1.2 * ts, c.z + 1.2 * tc, c.yaw, 0.45, 0.24);
      if (lone) this.tidy(c.x, c.z, 1.6);
    }
    // --- the kitchen, with its stools
    const [kx, kz] = lone ? of(LONE.kit[0], LONE.kit[1]) : home ? of(HOME_KIT[0], HOME_KIT[1]) : of(KIT[0], KIT[1]), kw = way + (lone ? 0.5 : 0.35) * side, ky = floor(kx, kz) + 0.01, kc = Math.cos(kw), ks = Math.sin(kw);
    const kitchen = turned(kx, ky, kz, kw), from = (x: number, z: number): [number, number] => [kx + x * kc + z * ks, kz - x * ks + z * kc], seats = STOOLS.map(([x, z]) => from(x, z));
    block(kx, kz, kw, 0.33, 0.21);
    seats.forEach(([x, z], i) => block(x, z, kw + STOOLS[i][2], 0.2, 0.17));
    if (lone) this.tidy(kx, kz, 0.8);
    // --- the lantern
    let lantern: THREE.Matrix4, shape = lone ? 2 : p.ride in HOOK && p.ride !== 'jeep' ? 1 : 0;
    const back = side > 0 ? 0 : Math.PI;
    if (lone) {
      const [x, z] = of(LONE.pole[0], LONE.pole[1]), yaw = way + back;
      lantern = turned(x, floor(x, z) + LONE.high, z, yaw);
      block(x - 0.24 * Math.cos(yaw), z + 0.24 * Math.sin(yaw), 0, 0.02, 0.02);
    } else { const [x, h, z] = HOOK[p.ride] ?? HOOK.jeep; lantern = turned(x * side, h, z, back).premultiply(car); }
    // --- the fire
    let fire: Place['fire'] = null;
    if (c.fire) {
      const x = (seats[0][0] + seats[1][0]) / 2 + c.fire.a * STRIDE, z = (seats[0][1] + seats[1][1]) / 2 + c.fire.b * STRIDE, u = sheet(x, z, 0.5), pile = (c.fire.pile / 6) * Math.PI, px = x + Math.cos(pile) * PILE, pz = z - Math.sin(pile) * PILE;
      fire = { x, y: u.y, z, normal: u.normal, pile };
      block(x, z, 0, 0, 0, FIRE_ROUND); block(px, pz, pile, 0.18, 0.22);
      this.tidy(x, z, 0.6); this.tidy(px, pz, 0.35);
    }
    // --- who sits there looks into the fire, or else at the stove. Who rides on the outside gets off on the camp's side, and goes to the stool whose way there
    // is not across the stove (motorcycle.ts)
    const stove = from(-0.12, 0), stools = seats.map(([x, z]) => ({ x, y: ky, z, face: fire ? Math.atan2(fire.x - x, fire.z - z) : Math.atan2(stove[0] - x, stove[1] - z) }));
    let rider = 0, room = -1;
    seats.forEach(([x, z], i) => {
      const along = (x - s.pos.x) * ahead.x + (z - s.pos.z) * ahead.z, c2 = Math.cos(way), s2 = Math.sin(way), out = (a: number, b: number) => [s.pos.x + side * a * c2 + b * s2, s.pos.z - side * a * s2 + b * c2], f = out(0.72, -0.25), by = out(0.75, along * 0.7);
      let least = 9;
      for (let k = 1; k < 15; k++) { const t = k / 16, a = (1 - t) ** 2, b = 2 * t * (1 - t), d = t * t; least = Math.min(least, Math.hypot(f[0] * a + by[0] * b + x * d - stove[0], f[1] * a + by[1] * b + z * d - stove[1])); }
      if (least > room) { room = least; rider = i; }
    });
    // --- the awning's legs, and a cord from each (van.ts)
    const sticks: Place['sticks'] = [];
    if (home) {
      const inv = car.clone().invert(), top = V(0, 0, 0), foot = V(0, 0, 0);
      for (const i of [0, 1]) {
        const [lx, lz] = of(LEGS[0], LEGS[i + 1]);
        block(lx, lz, way, 0.03, 0.03);
        for (const [out, r] of [[0, 0.016], [1.05, 0.004]]) {
          top.set(side * 3.2, 2.03, LEGS[i + 1]);
          foot.copy(top).add(V(side * out, -2, i ? 0.35 * out : -0.35 * out)).applyMatrix4(car);
          foot.setY(floor(foot.x, foot.z) - 0.03).applyMatrix4(inv).sub(top);
          const long = foot.length();
          sticks.push({ m: new THREE.Matrix4().compose(top, new THREE.Quaternion().setFromUnitVectors(V(0, -1, 0), foot.divideScalar(long)), V(r, 1, r)), long });
        }
      }
    }
    const pool: [number, number] = lone ? of(1.3, 1.6) : home ? of(2.7, -0.6) : of(3.3, 0.1);
    const q: Place = { no: p.told.no, at: s.pos.clone(), turn: s.turn.clone(), x: c.x, y, z: c.z, tent, kitchen, lantern, shape, pool, fire, stools, rider, sticks, solid };
    this.places.set(p, q);
    return q;
  }

  /** the stool they sit on, or null */
  seat(p: Person) {
    const s = p.now;
    if (!p.camp || p.up < 0.6 || !(s.foot ? s.sits : p.ride === 'motorcycle')) return null;
    const q = this.place(p)!;
    if (!s.foot) return q.stools[q.rider];
    let best: Place['stools'][0] | null = null, least = REACH;
    for (const t of q.stools) { const d = Math.hypot(t.x - s.feet.x, t.z - s.feet.z); if (d < least && Math.abs(t.y - s.feet.y) < 1) { least = d; best = t; } }
    return best;
  }

  // --- every picture

  begin() { this.near.length = 0; }

  /** one camp. from: what all is drawn from; eye: where you look from; lens: how much nearer it looks than it is; night: 0..1 */
  draw(p: Person, from: THREE.Vector3, eye: THREE.Vector3, lens: number, night: number, glows: Glows, lanterns: Lanterns, seen: (x: number, y: number, z: number, r: number) => boolean) {
    const q = p.up > 0 ? this.place(p) : null;
    if (!q) return;
    const c = p.camp!, u = p.up, far = Math.hypot(q.x - eye.x, q.y - eye.y, q.z - eye.z), look = far * lens, t = this.last / 1000 + p.id * 1.7;
    if (far > GLOW_TO) return;
    // (the poles lift the cloth, a little too far, and it settles)
    const k = u * u * (3 - 2 * u) + 0.05 * Math.sin(Math.PI * u) * u, rest = Math.max(0.001, smoothstep(u, 0.35, 0.8)), lit = p.lamp * night * rest * (1 + 0.025 * Math.sin(t * 9.1) + 0.02 * Math.sin(t * 13.7 + 1));
    const here = (m: THREE.Matrix4) => { const o = _m.copy(m).elements; o[12] -= from.x; o[13] -= from.y; o[14] -= from.z; return _m; };
    // --- what shines
    if (lit > 0.01) {
      _p.setFromMatrixPosition(q.lantern).sub(from);
      glows.add(_p, _u.copy(eye).sub(from).sub(_p), 3 * lit, 2.2 * lit, 1.2 * lit, 0.34);
      if (far < 150) lanterns.add(_p, from, LANTERN * lit, q.pool[0] - from.x, q.pool[1] - from.z, true);
    }
    if (q.fire && c.flame > 0) {
      const high = Math.max(0, (c.flame - 1) / (HIGHEST - 1)), b = rest * (0.12 + 0.88 * night) * (0.12 + 1.5 * high * (0.85 + 0.1 * Math.sin(t * 8.3) + 0.08 * Math.sin(t * 13.1 + 2))) * lerp(0.15, 1, smoothstep(far, 25, 110));
      _p.set(q.fire.x, q.fire.y + 0.25 + 0.3 * high, q.fire.z).sub(from);
      glows.add(_p, _u.copy(eye).sub(from).sub(_p), 3 * b, 1.2 * b, 0.32 * b, 0.55 + 0.45 * high);
      if (far < 80 && this.warmed !== p) lanterns.add(_p, from, FIRE * rest * night * (0.15 + high * (0.88 + 0.07 * Math.sin(t * 8.3) + 0.05 * Math.sin(t * 13.1 + 2))), _p.x, _p.z, true);
    }
    if (far < FIRE_TO) this.near.push({ p, q, far, k: rest });
    if (look > TENT_TO || (far > 60 && !seen(q.x, q.y, q.z, 6))) return;
    // --- the tent, or what the van has for one
    if (q.tent) {
      const m = here(q.tent).scale(_s.set(lerp(1.12, 1, k), Math.max(0.03, k), lerp(0.94, 1, k)));
      if (look < NEAR_TO && this.tent[0].lit(m, 0.34 * lit) >= 0) this.gear.add(m); else this.tent[1].lit(m, 0.34 * lit);
    } else this.raise(p, q, from, lit);
    // --- and what stands beside it
    if (look > KIT_TO) return;
    _s.setScalar(rest);
    this.kitchen.lit(here(q.kitchen).scale(_s), 1);
    this.lantern[q.shape].lit(here(q.lantern).scale(_s), lit);
  }

  /** the van's roof and its awning, as in van.ts */
  private raise(p: Person, q: Place, from: THREE.Vector3, lit: number) {
    const { roof } = this, { side } = p.camp!, u = p.up;
    if (!roof) { if (!this.coming) { this.coming = true; void this.make(); } return; }
    const car = _c.compose(_p.copy(p.now.pos).sub(from), p.now.turn, ONE), a = roof.open * smoothstep(u, 0, 0.7), k = smoothstep(u, 0.25, 0.85), stand = smoothstep(u, 0.75, 1), { out } = roof;
    roof.lid.add(_m.compose(roof.hinge, _q.setFromAxisAngle(_u.set(1, 0, 0), -a), ONE).premultiply(car));
    if (a > 0.004) roof.cloth.lit(_m.compose(roof.hinge, _q.identity(), _s.set(1, Math.max(0.01, Math.sin(a) / Math.sin(roof.open)), Math.cos(a) / Math.cos(roof.open))).premultiply(car), 0.5 * lit);
    // (turned round for the other side, not mirrored: its stripes are the same from either end)
    if (k > 0.01) roof.awning.lit(_m.compose(_p.set(side * out.x, out.y, side > 0 ? 0 : out.z[0] + out.z[1]), _q.setFromAxisAngle(Y, side > 0 ? 0 : Math.PI), _s.set(k, k, 1)).premultiply(car), 0.4 * lit);
    if (stand > 0.01) for (const { m, long } of q.sticks) roof.stick.add(_m.copy(m).scale(_s.set(1, long * stand, 1)).premultiply(car));
  }
  /** they are in the van's own file, which most players never need */
  private async make() {
    const { AWNING, HINGE, OPEN, awningCloth, roofCloth } = await import('../van'), { mat, cloth } = this, box = (w: number, h: number, d: number, y: number, z: number) => new THREE.BoxGeometry(w, h, d).translate(0, y, z), TOP = 0xcfc8b6;
    const lid: Piece[] = [[box(1.48, 0.085, 2.86, 0.07, 1.44), TOP, 0.35, 0], [box(1.3, 0.07, 0.16, 0.063, 2.93), TOP, 0.35, 0], [box(1.34, 0.05, 2.7, 0.135, 1.42), TOP, 0.35, 0], [box(1.06, 0.02, 1.3, 0.172, 0.98), 0x0c1424, 0.25, 0.3]];
    const roof: Roof = {
      lid: new Many(made(lid), mat, 8, true), cloth: new Many(dressed(roofCloth(), 6), cloth, 8, true, 'lit'), awning: new Many(dressed(awningCloth(), 6), cloth, 8, true, 'lit'),
      stick: new Many(made([[new THREE.CylinderGeometry(1, 1, 1, 6).translate(0, -0.5, 0), 0xb4b5b4, 0.45, 0.4]]), mat, 32, false), hinge: HINGE, open: OPEN, out: AWNING,
    };
    const more = [roof.lid, roof.cloth, roof.awning, roof.stick];
    this.parts.push(...more);
    this.group.add(...more.map((m) => m.mesh));
    this.roof = roof;
  }

  /** all of them are told: now the fires near you, and the grass that is not to grow through the nearest tent. own: your camp */
  end(from: THREE.Vector3, own: Pick<Camp, 'stands' | 'warms'>) {
    const now = performance.now(), dt = clamp((now - this.last) / 1000, 0, 0.1), { near, hearths } = this;
    this.last = now;
    near.sort((a, b) => a.far - b.far);
    const burn = near.filter((n) => n.q.fire).slice(0, FIRES);
    for (const h of hearths) if (!burn.some((n) => n.p === h.who)) { h.who = null; h.fire.group.visible = false; }
    let warm: Hearth | null = null, k = 0;
    for (const n of burn) {
      const h = hearths.find((o) => o.who === n.p) ?? hearths.find((o) => !o.who), f = n.q.fire!, { flame } = n.p.camp!;
      if (!h) continue;
      const fresh = h.who !== n.p || h.no !== n.q.no;
      if (fresh) { h.who = n.p; h.no = n.q.no; h.fire.build(f.x, f.y, f.z, f.normal, f.pile); }
      const { group } = h.fire;
      group.visible = true;
      group.position.set(f.x, f.y, f.z).sub(from);
      group.scale.setScalar(n.k);
      h.fire.seen(dt, now / 1000, flame > 1 ? Math.max(0.08, (flame - 2) / (HIGHEST - 2)) : 0, flame > 0, fresh);
      if (!warm && (h.fire.flame > 0.01 || h.fire.ember > 0.01)) { warm = h; k = n.k; }
    }
    // (there is one light of a fire: yours, if you have one that burns)
    if (!own.warms) { if (warm) warm.fire.shine(k); else if (this.warmed) hearths[0].fire.dark(); }
    this.warmed = own.warms ? null : warm?.who ?? null;
    if (own.stands) return;
    const tent = near.find((n) => n.q.tent)?.q, f = burn[0]?.q.fire;
    if (tent) uBare.value.set(tent.x, tent.z, 1.75);
    if (f) uHearth.value.set(f.x + 0.4 * PILE * Math.cos(f.pile), f.z - 0.4 * PILE * Math.sin(f.pile), 0.95);
  }
}

const _m = new THREE.Matrix4(), _c = new THREE.Matrix4(), _q = new THREE.Quaternion(), _p = V(0, 0, 0), _s = V(0, 0, 0), _u = V(0, 0, 0);
/** how far in front of the stool's middle the baked figure has its own (models.ts) */
export { FRONT };
