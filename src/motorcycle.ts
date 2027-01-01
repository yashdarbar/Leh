// The motorcycle: a light trail bike for the mountains, and the one who rides it. How it moves and keeps its balance is in
// balance.ts, what it looks like in bikemodel.ts, the rider in rider.ts; here they come together. The physics keeps the
// body upright, and the lean is put into the picture (the lamp, the shadow and the view over the handlebar lean with it; the
// lamp's beam does not: it stays level on the road, and looks a little into the bend).
//
// The rider sits, stands up on the pegs where it is rough, puts a foot down at a halt, walks it backwards; is thrown off in
// a hard crash; and gets off at the camp, walks over to the stool by the stove and sits there until morning.
import * as THREE from 'three';
import { BIKE, Balance } from './balance';
import { BikeModel, PAINTS, dialTexture, type Mats } from './bikemodel';
import { clothes } from './clothes';
import { clamp } from './noise';
import { V } from './parts';
import { finsTexture, sidewallTexture } from './realparts';
import { Ride, type Kind } from './ride';
import { atOnce, type Steps } from './breath';
import { Pose, Rider } from './rider';
import { plateTexture } from './shapes';
import { standingRoom } from './spot';
import type { Controls, Ground, WheelState, World } from './vehicle';

const { lerp } = THREE.MathUtils;
const smooth = (x: number, a = 0, b = 1) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

const KIND: Kind = {
  id: 'motorcycle', word: 'motorcycle', spec: BIKE,
  // (one lamp, down on the road: from the front wheel to some 50 m ahead, with its upper edge just over the horizon)
  lamp: [0.02, 0.93, 0.64],
  beam: { from: [0, 0.96, 0.7], to: [0, -7.25, 23.25], cone: [0.436, 0.35], power: 170, fade: 1, air: [0.906, 0.96, 1] },
  tail: { bulbs: [[0, 0.868, -1.055]], reach: 0.09 },
  shade: [1.15, 2.7],
  views: [{ dist: 5.7, height: 1.6, look: 1.05, wheels: 0.88 }, { dist: 11, height: 3.6, look: 0.95, wheels: 0.66 }],
  eye: { at: [0, 0, 0], to: [0, -1.6, 12] }, // (from the rider's own head, which moves: see `head`)
  whole: { mid: [0, 0.95, 0], half: [0.6, 0.92, 1.3] },
  dry: { mid: [0, 0.6, 0], half: [0.12, 0.3, 0.5] },
  dial: [9500, 8500],
  open: true, lantern: [0, 1.272, -0.75], track: 0.13, motor: 1,
};

/** where the rider's eyes are for the view over the handlebar (a little further back than a head would be, to see the
 *  dial), and the shoulders that belong to them */
const EYE = V(0, 1.53, -0.2), SHOULDERS = V(0.2, 1.3, -0.24);
/** the ankles on the pegs, and the sole under the ankle */
const PEG = V(0.225, 0.462, -0.145), SOLE = 0.085;
/** how far down the lamp points (rad), and how much of the rider's look into the bend it takes */
const DIP = Math.atan2(KIND.beam.from[1] - KIND.beam.to[1], KIND.beam.to[2] - KIND.beam.from[2]), INTO = 0.6;
/** how far in front of a stool one stands to sit down on it */
const FRONT = 0.27;

/** on the way to the stool and there: getting off, walking, sitting down, sitting; or not */
interface Away { from: THREE.Vector3; by: THREE.Vector3; to: THREE.Vector3; long: number; face: number }

export class Motorcycle extends Ride {
  readonly balance: Balance;
  readonly words = { down: 'You fell! Press R to pick the bike up', up: 'Back on the bike. R again: back to the road', first: 'Pick the bike up first: press R' };
  /** the rider's head, in the world: what the view over the handlebar goes by */
  readonly head = new THREE.Object3D();
  private model!: BikeModel;
  private rider!: Rider;
  private paintMat!: THREE.MeshPhysicalMaterial;
  private stripeMat!: THREE.MeshPhysicalMaterial;
  private faceMat!: THREE.MeshStandardMaterial;
  /** one tyre in front and one behind, each from a pair of the physics' wheels */
  private pair: WheelState[];

  // the rider: how far off the bike (thrown, 0..1), how far walked backwards, how the body swings with the bike's push
  private off = 0;
  private steps = 0;
  private back = 0;
  private surge = 0;
  private gaze = 0;
  /** which way the lamp points, in the world */
  private aim = V(0, 0, 1);
  private tumble = 0;
  private away: Away | null = null;
  /** seconds since getting off for the night, and how far back in the saddle since (1: sitting) */
  private since = 0;
  private home = 1;
  private hidden = false;
  private floor = 0;
  private g: Ground = { h: 0, road: false, water: 0, dirt: 0 };

  /** later: whoever asks for it has it built (`build`), a little at a time */
  constructor(later = false) {
    super(KIND);
    this.balance = new Balance(this.phys);
    this.pair = [0, 2].map((i) => ({ ...this.phys.wheels[i], lx: 0, hit: V(0, 0, 0) }));
    if (!later) atOnce(this.build());
  }

  get down() { return this.balance.fallen; }
  get tyres() { return this.pair; }
  rise(world: World) { return standingRoom(world, this.pos.x, this.pos.z, this.yaw); }

  setPaint(i: number) {
    this.paintIndex = ((i % PAINTS.length) + PAINTS.length) % PAINTS.length;
    const p = PAINTS[this.paintIndex];
    this.paintMat.color.set(p.color);
    this.paintMat.roughness = p.rough;
    this.paintMat.metalness = p.metal;
    this.paintMat.clearcoat = p.coat;
    this.stripeMat.color.set(p.stripe);
    this.stripeMat.roughness = Math.max(0.35, p.rough);
    this.stripeMat.clearcoat = p.coat;
    return p.name;
  }

  setLamps(k: number) {
    super.setLamps(k);
    this.faceMat.emissiveIntensity = 0.9 * k;
  }

  place(x: number, z: number, yaw: number, world: World) {
    super.place(x, z, yaw, world);
    this.balance.reset();
    this.tumble = this.off = this.steps = this.back = this.surge = this.gaze = 0;
    this.away = null;
    this.home = 1;
    this.balance.leave = this.hidden = false;
    this.balance.parked = 0;
    this.pairs();
    this.syncObject();
  }

  step(dt: number, ctl: Controls, world: World) {
    const b = this.balance, p = this.phys, lying = this.upsideDownTime;
    super.step(dt, b.ride(dt, ctl), world);
    b.settle(dt);
    if (b.fallen) this.upsideDownTime = this.speed < 2 ? lying + dt : 0;
    this.pairs();

    const vf = this.forwardSpeed, ease = (rate: number) => Math.min(1, dt * rate);
    this.tumble += ((p.up.dot(p.ground) < 0.6 && (this.speed > 1.5 || p.contacts === 0) ? 1 : 0) - this.tumble) * ease(10);
    this.off = clamp(this.off + (b.fallen ? dt / 0.7 : -dt / 0.5), 0, 1);
    this.steps += vf * dt;
    this.back += ((vf < -0.15 && b.halt > 0.3 ? 1 : 0) - this.back) * ease(6);
    this.surge += (clamp(p.throttle * (1 - this.speed / 32) - 1.3 * p.braking * Math.min(1, this.speed / 5), -1, 1) - this.surge) * ease(5);
    this.gaze += (clamp(p.steer * 1.1 + b.roll * 0.45, -0.65, 0.65) - this.gaze) * ease(5);
    if (this.away) {
      this.since += dt;
      const { x, z } = this.walk(_a);
      this.floor = world.ground(x, z, this.g).h;
    } else if (this.home < 1) this.home = Math.min(1, this.home + dt / 0.7);
    else if (b.fallen) { this.beside(_a); this.floor = world.ground(_a.x, _a.z, this.g).h; }
  }

  /** each two of the physics' wheels as the one tyre you see */
  private pairs() {
    const w = this.phys.wheels, b = this.balance;
    for (const [i, t] of this.pair.entries()) {
      const l = w[i * 2], r = w[i * 2 + 1], one = l.contact === r.contact ? null : l.contact ? l : r;
      t.contact = l.contact || r.contact;
      if (one) t.hit.copy(one.hit); else t.hit.addVectors(l.hit, r.hit).multiplyScalar(0.5);
      t.len = (l.len + r.len) / 2; t.prevLen = (l.prevLen + r.prevLen) / 2;
      t.load = l.load + r.load; t.steer = l.steer; t.spin = l.spin; t.rate = l.rate; t.locked = l.locked && r.locked;
      t.slip = b.fallen ? Math.min(this.speed, l.g.road && l.g.dirt < 0.45 ? 2.9 : 9) : Math.max(l.slip, r.slip);
      t.g = l.g;
    }
  }

  rearContacts(out: THREE.Vector3[]) {
    for (let i = 0; i < 2; i++) { out[i].copy(this.pair[1].hit); out[i].y += 0.08; }
    return out;
  }

  // --- off the bike ---------------------------------------------------------------------------------------
  /** the camp stands (camp.ts): over to a stool, and sit down by the fire */
  rest(seats: THREE.Vector3[], fire: THREE.Vector3) {
    const s = Math.sin(this.yaw), c = Math.cos(this.yaw), rel = (p: THREE.Vector3) => [(p.x - this.pos.x) * c - (p.z - this.pos.z) * s, (p.x - this.pos.x) * s + (p.z - this.pos.z) * c];
    const out = (x: number, z: number, v = V(0, 0, 0)) => v.set(this.pos.x + x * c + z * s, 0, this.pos.z - x * s + z * c);
    const side = Math.sign(rel(fire)[0]) || 1;
    // along the bike and then out to the stool; to the one whose way there is not across the fire
    let best: Away | null = null, room = -1;
    for (const seat of seats) {
      // (to a spot in front of it, with the back to it: to sit down)
      const to = seat.clone().addScaledVector(V(fire.x - seat.x, 0, fire.z - seat.z).normalize(), FRONT), [, z] = rel(to), way: Away = { from: out(0.72 * side, -0.25), by: out(0.75 * side, z * 0.7), to, long: 0, face: Math.atan2(fire.x - to.x, fire.z - to.z) };
      let least = 9;
      const at = V(0, 0, 0), was = way.from.clone();
      for (let k = 1; k <= 16; k++) { curve(way, k / 16, at); way.long += Math.hypot(at.x - was.x, at.z - was.z); was.copy(at); if (k < 15) least = Math.min(least, Math.hypot(at.x - fire.x, at.z - fire.z)); }
      if (least > room) { room = least; best = way; }
    }
    this.away = best;
    this.since = this.home = 0;
    this.balance.leave = true;
  }
  /** in the tent for the night, or out again */
  sleep(yes: boolean) { this.hidden = yes; }
  /** off it and walking about: it stands on its side stand, with nobody on it */
  leave(yes: boolean) { this.balance.leave = this.hidden = yes; }
  /** the camp is packed: into the saddle */
  ready() {
    if (!this.away) return;
    this.away = null;
    this.home = 0;
    this.balance.leave = this.hidden = false;
  }

  /** where the walk is now, on the ground (y is not set); returns how far along it, 0..1, in this.along */
  private along = 0;
  private walk(out: THREE.Vector3) {
    const a = this.away!;
    this.along = clamp(((this.since - 1.1) * 1.25) / a.long, 0, 1);
    return curve(a, this.along, out);
  }

  /** where one who fell sits: on the side it fell to, clear of the handlebar */
  private beside(out: THREE.Vector3) {
    const x = 1.75 * this.balance.side, z = -0.35, s = Math.sin(this.yaw), c = Math.cos(this.yaw);
    return out.set(this.pos.x + x * c + z * s, this.pos.y, this.pos.z - x * s + z * c);
  }

  seenFrom(p: THREE.Vector3) {
    const own = p.distanceToSquared(this.head.position) < 0.12 && this.off < 0.2 && !this.away && this.home === 1;
    this.rider.inside(own);
    this.finish.outside = !own;
    // (from the saddle the lit air lies on the lit road. But in a bend the beam turns away and leaves some of it beside the dial,
    // like a reflection in the windscreen: so there is none)
    KIND.beam.air![2] = own ? 0 : 1;
    if (own !== this.eyes) { this.eyes = own; this.syncObject(); }
  }

  // --- the picture ----------------------------------------------------------------------------------------
  syncObject() {
    super.syncObject();
    if (!this.model) return; // (the first time, from the constructor)
    const p = this.phys, b = this.balance, g = this.group, S = this.kind.spec;
    const lift = [0, 1].map((i) => S.mount - this.pair[i].len - S.wr);

    // --- the lean. The physics stands upright on its four wheels: the bike goes over from there, about the line between
    // its tyres' round treads
    const f = _f.copy(p.fwd);
    let r = b.lies;
    if (p.up.dot(p.ground) > 0.6) {
      _l.set(f.z, 0, -f.x).normalize();
      _u.crossVectors(f, _l);
    } else { // (it has gone over itself: lay it down on its side)
      _u.copy(p.ground);
      f.addScaledVector(_u, -f.dot(_u));
      if (f.lengthSq() < 0.01) f.copy(p.up).addScaledVector(_u, -p.up.dot(_u));
      f.normalize();
      _l.crossVectors(_u, f);
      r = (r - b.bank) * b.down;
    }
    // (the lamp: down the road and into the bend, from before the bike leans over)
    this.aim.copy(f).addScaledVector(_l, Math.tan(this.gaze * INTO)).normalize().multiplyScalar(Math.cos(DIP)).addScaledVector(_u, -Math.sin(DIP));
    _up.copy(_u).multiplyScalar(Math.cos(r)).addScaledVector(_l, Math.sin(r));
    _l.crossVectors(_up, f);
    g.quaternion.setFromRotationMatrix(_m.makeBasis(_l, _up, f));
    const yc = (lift[0] + lift[1]) / 2 + 0.06;
    if (p.up.dot(p.ground) > 0.6) p.toWorld(0, yc, 0, g.position); else g.position.set(p.x.x, Math.max(this.surface.h, p.x.y - 0.8) + yc, p.x.z);
    g.position.addScaledVector(_up, -yc);
    // (and while it goes over and over, as the physics has it)
    if (this.tumble > 0.01) { g.position.lerp(this.pos, this.tumble); g.quaternion.slerp(p.q, this.tumble); }

    // --- the lamp's beam; lying on its side, or going over, the bike takes it along
    this.aim.lerp(_a.set(0, -Math.sin(DIP), Math.cos(DIP)).applyQuaternion(g.quaternion), Math.max(smooth(b.down), this.tumble)).normalize();
    if (!this.lent) this.headlight.target.position.copy(this.aim).applyQuaternion(_q.copy(g.quaternion).invert()).multiplyScalar(24).add(this.headlight.position);

    // --- the bar, the wheels, the dial
    const bar = lerp(lerp(p.steer, 0.42 * b.side, smooth(b.down)), 0.5, b.parked * (1 - b.down));
    this.model.pose(bar, lift[0], lift[1], this.pair[0].spin, this.pair[1].spin, b.fallen || b.leave ? 0 : p.rpm, KIND.dial[0], b.parked);

    this.ride(bar, lift);
    g.updateMatrixWorld();
    this.finish.follow(g);
    // the eyes: the head leans less than the bike does and looks into the bend
    const h = this.head;
    h.position.copy(EYE).addScaledVector(_a.set(0, 0.1, 0.04), b.up);
    h.position.y -= 0.25 * b.down;
    g.localToWorld(h.position);
    h.quaternion.copy(g.quaternion).multiply(_q.setFromEuler(_e.set(0.02 * this.surge, this.gaze * 0.35, 0.55 * b.lies * (1 - b.down * 0.4), 'YXZ')));
    h.updateMatrixWorld();
  }

  /** the light in the air goes where the beam goes */
  lampPose(a: THREE.Vector3, b: THREE.Vector3, dir: THREE.Vector3) {
    super.lampPose(a, b, dir);
    dir.copy(this.aim);
  }

  /** the rider in the pose of the moment */
  private ride(bar: number, lift: number[]) {
    const b = this.balance, p = this.phys, now = _now, { rider, model } = this;
    rider.group.visible = !this.hidden;
    if (this.hidden) return;

    // --- in the saddle: with the bend, and upright on a slope
    const roll = b.roll - (b.halt > 0 ? b.bank * b.halt : 0), climb = Math.asin(clamp(p.fwd.y, -0.9, 0.9)), fast = clamp((this.speed - 8) / 22, 0, 1);
    now.hip.set(-0.03 * bar + 0.05 * roll, 0.93, -0.27 + 0.05 * climb - 0.02 * this.surge);
    now.back.setFromEuler(_e.set(0.2 + 0.14 * fast + 0.45 * climb + 0.07 * this.surge, 0.22 * bar, -0.1 * roll, 'YXZ'));
    now.bend = 0.3 + 0.06 * fast;
    now.head.setFromEuler(_e.set(0.06 + 0.35 * climb + 0.05 * fast, this.gaze, 0.42 * b.roll, 'YXZ'));
    now.feet(PEG.x, PEG.y, PEG.z, 0.05, 0.16).points([0.75, -0.55, -0.35], [0.24, 0.4, 1]);
    for (const i of [0, 1] as const) model.grip(i, now.hand[i], now.palm[i]);

    // --- up on the pegs
    if (b.up > 0.01) {
      const q = _other;
      q.copy(now);
      q.hip.set(0.12 * roll, 1.115, -0.24 + 0.1 * climb);
      q.back.setFromEuler(_e.set(0.5 + 0.5 * climb, 0.15 * bar, 0.35 * roll, 'YXZ'));
      q.bend = 0.42;
      q.points([0.95, 0.05, -0.35], [0.3, 0.1, 1]);
      now.mix(q, smooth(b.up));
    }

    // --- standing on a foot, or walking it back on both
    if (b.halt > 0.01) {
      const k = smooth(b.halt), lean = Math.tan(clamp(b.roll - b.bank, -0.5, 0.5)), ground = (x: number) => (lift[0] + lift[1]) / 2 + x * lean + SOLE;
      for (const i of [0, 1] as const) {
        const s = i ? -1 : 1, mine = s === b.foot ? 1 : 0, w = k * Math.max(mine, this.back), ph = this.steps * 5.2 + i * Math.PI;
        const x = s * 0.35, z = -0.1 + this.back * 0.2 * Math.sin(ph), y = ground(x) + this.back * 0.07 * Math.max(0, Math.cos(ph));
        // (out and round the peg on its way down)
        now.foot[i].lerp(_a.set(x, y, z), w);
        now.foot[i].x += s * 0.07 * Math.sin(Math.PI * w);
        now.sole[i].slerp(_q.setFromEuler(_e.set(0, 0.3 * s, 0)), w);
        now.knee[i].lerp(_a.set(0.55 * s, 0.05, 1), w);
        now.hip.x += s * 0.022 * w;
      }
      now.hip.z += 0.05 * k;
      now.back.slerp(_q.setFromEuler(_e.set(0.13 + 0.45 * climb, 0.1 * bar, 0.6 * roll, 'YXZ')), k * 0.7);
    }

    if (this.off > 0) this.thrown(now);
    if (this.away) this.camping(now, this.away);
    else if (this.home < 1) { const k = smooth(this.home); now.mix(_last, 1 - k); now.hip.y += 0.12 * Math.sin(Math.PI * k); }
    if (this.away) _last.copy(now);
    rider.draw(now, this.eyes ? SHOULDERS : null);
  }
  /** the view is from the rider's own eyes */
  private eyes = false;

  /** a pose worked out on the ground at p (world), facing yaw, in the bike's own frame */
  private toBike(pose: Pose, p: THREE.Vector3, yaw: number) {
    const g = this.group;
    _q.copy(g.quaternion).invert();
    _b.copy(p).sub(g.position).applyQuaternion(_q);
    return pose.move(_q.multiply(_q2.setFromAxisAngle(UP, yaw)), _b);
  }

  /** off it in a crash: on their back as long as it slides, then sitting up beside it */
  private thrown(now: Pose) {
    const b = this.balance, q = onBack(_other), k = smooth(this.off);
    q.mix(onGround(_sit), 1 - smooth(this.speed, 0.6, 2.4));
    this.beside(_a).y = this.floor || this.pos.y;
    this.toBike(q, _a, this.yaw - 0.55 * b.side * (1 - smooth(this.speed, 0.6, 2.4)));
    now.mix(q, k);
    now.hip.y += 0.25 * Math.sin(Math.PI * k);
  }

  /** off it for the night */
  private camping(now: Pose, a: Away) {
    const t = this.since, at = this.walk(_a), d = this.along;
    curve(a, Math.min(1, d + 0.02), _c);
    let yaw = d < 0.98 ? Math.atan2(_c.x - at.x, _c.z - at.z) : a.face;
    if (d >= 0.98) curve(a, 0.97, _c), yaw = Math.atan2(at.x - _c.x, at.z - _c.z);
    // (turning round at the stool, to sit down on it)
    const there = smooth(t, 1.1 + a.long / 1.25 - 0.2, 1.1 + a.long / 1.25 + 0.8), sat = smooth(t, 1.1 + a.long / 1.25 + 0.5, 1.1 + a.long / 1.25 + 1.4);
    yaw += Math.atan2(Math.sin(a.face - yaw), Math.cos(a.face - yaw)) * there;
    const going = smooth(t, 0.9, 1.3) * (1 - smooth(t, 1.1 + a.long / 1.25 - 0.3, 1.1 + a.long / 1.25)), q = walking(_other, d * a.long, going);
    q.mix(onStool(_sit, t), sat);
    at.y = this.floor;
    this.toBike(q, at, yaw);
    const k = smooth(t, 0, 1);
    // (over the saddle first, then down)
    now.mix(q, k);
    now.hip.y += 0.16 * Math.sin(Math.PI * k);
    for (const i of [0, 1]) now.foot[i].y += 0.3 * Math.sin(Math.PI * k) * (i ? 1 : 0.35);
  }

  *build(): Steps {
    const std = (o: THREE.MeshStandardMaterialParameters, env = 1) => { const m = new THREE.MeshStandardMaterial(o); m.userData.env = env; this.envMats.push(m); return m; };
    const phy = (o: THREE.MeshPhysicalMaterialParameters, env = 1) => { const m = new THREE.MeshPhysicalMaterial(o); m.userData.env = env; this.envMats.push(m); return m; };
    const P0 = PAINTS[0];
    const F = this.finish;
    this.paintMat = F.on(phy({ color: P0.color, roughness: P0.rough, metalness: P0.metal, clearcoat: 1, clearcoatRoughness: 0.04, specularIntensity: 0.35 }), { dust: 0.1, wave: 0.02, worn: 0.08 });
    this.stripeMat = F.on(phy({ color: P0.stripe, roughness: P0.rough, clearcoat: 1, clearcoatRoughness: 0.04, specularIntensity: 0.35 }), { dust: 0.1, wave: 0.02, worn: 0.08 });
    this.lampMat = new THREE.MeshBasicMaterial({ color: 0xfff4d8 });
    this.lampOff = 0.05;
    this.tailMat = this.stop.glass(std({ color: 0x5c0b08, roughness: 0.18, emissive: 0xff0600, emissiveIntensity: 0 }));
    this.revMat = new THREE.MeshStandardMaterial(); // (it has no reversing lamp)
    const face = dialTexture(...KIND.dial);
    this.faceMat = calm(std({ map: face, roughness: 0.35, emissive: 0xffffff, emissiveMap: face, emissiveIntensity: 0 }, 0.5));
    const mats: Mats = {
      paint: this.paintMat, stripe: this.stripeMat,
      trim: F.on(std({ color: 0x1b1c1e, roughness: 0.68 }), { dust: 0.05, wave: 0.02, worn: 0.35 }),
      rubber: F.on(std({ color: 0x121212, roughness: 0.84 }), { dust: 0.05, worn: 0.25 }),
      vinyl: F.on(std({ color: 0x191817, roughness: 0.62 }), { dust: 0.08, wave: 0.06, worn: 0.3 }),
      steel: F.on(std({ color: 0x18191b, roughness: 0.46, metalness: 0.45 }), { dust: 0.065, worn: 0.35 }),
      cast: F.on(std({ color: 0x2c2e30, roughness: 0.6, metalness: 0.35 }), { dust: 0.07, worn: 0.35 }),
      alloy: F.on(std({ color: 0x8d9094, roughness: 0.42, metalness: 0.8 }), { dust: 0.12, worn: 0.3 }),
      chrome: F.on(std({ color: 0xc4c6c8, roughness: 0.14, metalness: 1 }), { dust: 0.05, worn: 0.1 }),
      can: F.on(std({ color: 0x77716a, roughness: 0.4, metalness: 0.85 }), { dust: 0.14, worn: 0.35 }),
      gap: new THREE.MeshBasicMaterial({ color: 0x030303 }),
      fins: F.on(std({ map: finsTexture(), roughness: 0.6, metalness: 0.4 }), { dust: 0.12 }),
      mirror: std({ color: 0xa9acae, roughness: 0.1, metalness: 1 }),
      rear: calm(std({ color: 0xa9acae, roughness: 0.1, metalness: 1 })),
      canvas: F.on(std({ vertexColors: true, roughness: 0.93 }), { dust: 0.12, fold: 0.5, worn: 0.15, pulled: { y: 0.79, z: [-0.82, -0.61] } }),
      cloth: F.on(std({ vertexColors: true, roughness: 0.9 }), { dust: 0.08, fold: 0.15, worn: 0.15 }),
      sheeting: F.on(std({ vertexColors: true, roughness: 0.5 }), { dust: 0.14, fold: 0.3, worn: 0.25 }),
      amber: std({ color: 0x9a4a08, roughness: 0.2, emissive: 0x7a3a00, emissiveIntensity: 0.05 }),
      glass: phy({ color: 0x20262a, roughness: 0.05, transparent: true, opacity: 0.3, depthWrite: false, side: THREE.DoubleSide }, 1.6),
      lens: F.on(phy({ color: 0x000000, roughness: 0.03, opacity: 0.08 }), { clear: true, dust: 0.03 }),
      lamp: this.lampMat, tail: this.tailMat, face: this.faceMat,
      plate: F.on(std({ map: plateTexture(['LA 02', 'B 2712']), roughness: 0.42 }, 0.6), { dust: 0.08 }), plate1: F.on(std({ map: plateTexture(['LA 02 B 2712']), roughness: 0.42 }, 0.6), { dust: 0.08 }),
      tyre: F.on(std({ color: 0x232322, map: sidewallTexture('TRAIL   4.10-18'), roughness: 0.92 }, 0.8), { dust: 0.055, worn: 0.2, wheel: true }),
      rim: F.on(std({ color: 0x1a1b1d, roughness: 0.4, metalness: 0.5 }), { dust: 0.08, worn: 0.3, wheel: true }),
      hub: F.on(std({ color: 0x232527, roughness: 0.5, metalness: 0.5 }), { dust: 0.09, worn: 0.3, wheel: true }),
      spoke: F.on(std({ color: 0x8b8e91, roughness: 0.38, metalness: 0.85 }), { dust: 0.12, worn: 0.3, wheel: true }),
      disc: F.on(std({ color: 0x9a9c9e, roughness: 0.32, metalness: 0.9 }), { dust: 0.1, worn: 0.3, wheel: true }),
    };
    this.model = new BikeModel(this.group, mats);
    this.rider = new Rider(F.on(std({ vertexColors: true, ...clothes(), roughness: 0.92 }), { dust: 0.08, worn: 0.15 }), F.on(phy({ vertexColors: true, roughness: 0.4, clearcoat: 1, clearcoatRoughness: 0.06, specularIntensity: 0.4 }), { dust: 0.08, worn: 0.1 }), phy({ color: 0x0c0e11, roughness: 0.08, metalness: 0.3, clearcoat: 1 }, 1.4));
    // (without the rider, who sits now here, now there)
    yield* this.finish.bake(this.group, [-0.6, -0.05, -1.35], [0.6, 1.5, 1.25]);
    this.group.add(this.rider.group);
  }
}

/** The mirrors and the dial are right before the rider's eyes, and turn with every bend. At night the moon must not flash in them,
 *  nor the sun that is in the sky they mirror (envmap.ts: a day's). By day they are as they were. */
function calm(m: THREE.MeshStandardMaterial) {
  m.onBeforeCompile = (sh) => {
    sh.fragmentShader = sh.fragmentShader.replace('#include <lights_fragment_end>', `
#if NUM_DIR_LIGHTS > 0
  // (the sun is ten times as strong as the moon, and fades out before it rises)
  float sunK = smoothstep(0.25, 1.2, directionalLights[0].color.r);
  #ifdef USE_ENVMAP
    // (nothing in it brighter than the blue sky round its sun)
    radiance *= mix(min(1.0, 0.45 * envMapIntensity / max(luminance(radiance), 1e-5)), 1.0, sunK);
  #endif
#else
  float sunK = 1.0;
#endif
#include <lights_fragment_end>
reflectedLight.directSpecular *= sunK;`);
  };
  return m;
}

const UP = V(0, 1, 0), ACROSS = V(1, 0, 0), _now = new Pose(), _other = new Pose(), _sit = new Pose(), _last = new Pose();
const _a = V(0, 0, 0), _b = V(0, 0, 0), _c = V(0, 0, 0), _f = V(0, 0, 0), _l = V(0, 0, 0), _u = V(0, 0, 0), _up = V(0, 0, 0);
const _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _e = new THREE.Euler(), _m = new THREE.Matrix4();

/** the way to the stool: a bow from one place to the other */
function curve({ from, by, to }: Away, k: number, out: THREE.Vector3) {
  const a = (1 - k) * (1 - k), b = 2 * k * (1 - k), c = k * k;
  return out.set(from.x * a + by.x * b + to.x * c, 0, from.z * a + by.z * b + to.z * c);
}

// --- poses on the ground: y = 0 is the ground, z where the body faces -------------------------------------
const tilt = (q: THREE.Quaternion, x: number, y = 0, z = 0) => q.setFromEuler(_e.set(x, y, z, 'YXZ'));

/** sliding along on their back, feet first */
function onBack(p: Pose) {
  p.hip.set(0, 0.15, 0); tilt(p.back, -1.28); p.bend = 0.5; tilt(p.head, -0.55);
  p.hands(0.52, 0.2, -0.3, [0.2, 0.6, 0]).feet(0.2, 0.3, 0.68, -0.7, 0.3).points([0.6, 0.6, -0.3], [0.25, 1, 0.2]);
  p.foot[0].y = 0.16; p.foot[0].z = 0.74;
  return p;
}
/** sitting on the ground, the arms on the knees */
function onGround(p: Pose) {
  p.hip.set(0, 0.13, 0); tilt(p.back, -0.12); p.bend = 0.55; tilt(p.head, 0.12, 0.25);
  p.hands(0.2, 0.47, 0.4, [0.5, -0.2, 0]).feet(0.17, SOLE, 0.56, 0, 0.2).points([0.8, -0.5, -0.2], [0.2, 1, 0.2]);
  return p;
}
/** on a stool, bent towards the fire; every now and then a look up at the sky */
function onStool(p: Pose, t: number) {
  const up = smooth(Math.sin(t * 0.21), 0.55, 0.95);
  p.hip.set(0, 0.52, -FRONT); tilt(p.back, 0.24 - 0.2 * up); p.bend = 0.4 - 0.2 * up; tilt(p.head, 0.18 - 0.62 * up, 0.12 * Math.sin(t * 0.37));
  p.hands(0.075, 0.6, 0.36 - FRONT, [0.25, -1.0, 0]).feet(0.15, SOLE, 0.4 - FRONT, 0, 0.2).points([0.9, -0.4, -0.1], [0.25, 0.6, 1]);
  return p;
}
/** walking: d (m) on the way; k: 0 standing still .. 1 in full stride */
function walking(p: Pose, d: number, k: number) {
  const ph = d * 4.6, s = Math.sin(ph);
  p.hip.set(0.012 * k * Math.sin(ph), 0.945 - 0.018 * k * (1 - Math.cos(2 * ph)), 0); tilt(p.back, 0.05 + 0.03 * k, 0.07 * k * s); p.bend = 0.1; tilt(p.head, 0.12);
  p.hands(0.27, 0.86, 0.06, [1.25, -1.45, 0]).feet(0.1, SOLE, 0, 0, 0.12).points([0.4, 0, -1], [0.1, 0, 1]);
  for (const [i, m] of [[0, 1], [1, -1]] as const) {
    const a = m * s, up = Math.max(0, m * Math.cos(ph));
    p.foot[i].z = 0.29 * k * a; p.foot[i].y += 0.09 * k * up;
    p.sole[i].multiply(_q.setFromAxisAngle(ACROSS, k * (0.45 * up * (a < 0 ? 1 : 0.2) - 0.25 * Math.max(0, a - 0.6))));
    p.hand[i].z -= 0.2 * k * a; p.hand[i].y += 0.05 * k * Math.abs(a);
  }
  return p;
}
