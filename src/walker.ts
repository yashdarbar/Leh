// Out of what you drive and on foot (X), always seen through your own eyes, wherever you are. The mouse turns the head,
// W A S D walks, Shift runs. What you came in stands where you left it, and beside it X gets you back in. C sits you down:
// on what there is to sit on beside you (seats.ts), else on the ground. `pos` stays where you stood, only the eyes go.
//
// The walker is a post, ROUND thick and TALL high, that is pushed out of whatever it runs into: the land's circles
// (colliders.ts), the buildings as they really stand (walls.ts), and the vehicle. Its feet are on the ground, on a bridge's
// deck, or on the highest floor or step they can reach. What the steps do to the head is in gait.ts.
import * as THREE from 'three';
import { clamp } from './noise';
import { meets, type Colliders } from './colliders';
import { out, STEP } from './walls';
import { addRipple } from './water';
import { GAZE, Gait, RUN, WALK } from './gait';
import type { Scatter } from './scatter';
import type { Seat } from './seats';
import { TAP } from './jeepsound';
import type { Ground, World } from './vehicle';
import type { Ride } from './ride';

const EYE = 1.65, TALL = 1.75, ROUND = 0.28;
/** how much of that is left sideways and backwards, walking and running */
const SIDE = [0.8, 0.65], BACK = [0.7, 0.5];
/** m/s²: getting going takes a step or two, stopping less */
const START = 4.5, STOP = 8;
/** the deepest water you wade into (m) */
const DEEP = 0.9;
/** land that goes up more than this in the next REACH metres is too steep; anything lower is only a bank, and climbed */
const REACH = 1.8, WALL = 2;
/** how near the vehicle you have to be to get in (m) */
const DOOR = 1.2;
/** the head torch: how wide, how strong, how white. It thins out more slowly than a real one, or it would dazzle on a wall
 *  and show nothing ten steps away */
const TORCH = { half: 0.62, power: 14, color: 0xfff1d8, fade: 1 };

/** sitting: how high the eyes are over what you sit on (m), how long it takes to get down there and up again (s), and how far
 *  you bend forward on the way, as nobody goes down straight like a lift (m) */
const SAT = 0.76, DOWN = 1.55, UP = 1.2, BEND = 0.2;
/** the steepest ground to sit on (metres up for every metre), and how much water is already too much (m) */
const STEEP = 0.5, WET = 0.03;
/** standing still: from when until when the hint for it is there, and how long the one for getting up is (s) */
const HINT = [4, 12], BACK_UP = 5;

interface Host {
  colliders: Colliders;
  /** the rocks and the low walls, to sit on, and the bushes, not to */
  scatter: Pick<Scatter, 'over' | 'bush'>;
  /** does something grow there that is higher than you when you sit? */
  crop: (x: number, z: number) => boolean;
  /** the ground for feet this high up: on a bridge that is its deck */
  ground: (x: number, z: number, y: number, out: Ground) => Ground;
  clampToMap: World['clampToMap'];
  keys: Set<string>;
  say: (text: string) => void;
  /** a footstep (jeepsound.ts, TAP) */
  tap: (kind: number) => void;
  /** what stands in the way for a while only (the camp: camp.ts), for somebody r round. As `out` tells it */
  things?: (x: number, z: number, r: number, fn: (nx: number, nz: number, pen: number) => void) => void;
  /** a phone's: where the thumb pushes, ahead and to the left (together no more than 1: how fast), and whether you run */
  thumb?: () => { ahead: number; left: number; run: boolean };
}

const _p = new THREE.Vector3(), _t = new THREE.Vector3();
/** 0..1, slow at both ends */
const soft = (k: number) => k * k * (3 - 2 * k);

export class Walker {
  on = false;
  /** the feet */
  readonly pos = new THREE.Vector3();
  yaw = 0;
  /** m/s over the ground, as it really went */
  speed = 0;
  private pitch = 0;
  private vx = 0; private vz = 0;
  /** where you looked a frame ago */
  private faced = 0;
  /** falling (m/s) */
  private fall = 0;
  private water = 0;
  /** the steps, and what they do to the head */
  private gait = new Gait();
  private told = 0;
  private g: Ground = { h: 0, road: false, water: 0, dirt: 0 };
  private away = { nx: 0, nz: 0, pen: 0 };
  /** what you sit on, how far down you are (0 on your feet .. 1), how fast that changes, and whether you are getting up */
  private seat: Seat | null = null;
  private down = 0; private rate = 0; private rising = false;
  /** to sit down as soon as you have come to a stop */
  private wants = false;
  /** a key you were still walking with when you sat down doesn't get you up; pressed again it does */
  private held = false;
  /** where you bend to on the way (m), and how long you have been sitting, or standing still (s) */
  private bend = { x: 0, z: 0 };
  private rested = 0;
  /** what C would do now, while it is worth saying */
  hint: string | null = null;

  constructor(private h: Host, private calm = matchMedia('(prefers-reduced-motion: reduce)').matches) {}

  // --- out and in -------------------------------------------------------------------------------------------
  /** out of it, looking the way the camera does. False if there is no room beside it */
  leave(jeep: Ride, camera: THREE.Camera) {
    if (!this.beside(jeep)) return false;
    camera.getWorldDirection(_t);
    this.yaw = Math.atan2(_t.x, _t.z);
    this.pitch = 0;
    this.on = true;
    jeep.leave(true);
    return true;
  }

  /** in again */
  enter(jeep: Ride) {
    this.on = false;
    this.speed = 0;
    this.stand();
    jeep.leave(false);
    jeep.giveBack();
  }

  /** near enough to get in */
  reaches(jeep: Ride) {
    let near = false;
    this.vehicle(jeep, this.pos.x, this.pos.z, ROUND + DOOR, () => { near = true; });
    return near;
  }

  /** to a free spot beside it: at the driver's door, else on the other side, else behind it or in front */
  beside(jeep: Ride) {
    const { whole: { mid: [mx, , mz], half: [hx, , hz] }, eye } = jeep.kind, side = Math.sign(eye.at[0]) || 1, gap = ROUND + 0.2, p = this.pos;
    const s = Math.sin(jeep.yaw), c = Math.cos(jeep.yaw), was = _p.copy(p);
    for (const [lx, lz] of [[side, eye.at[2]], [-side, eye.at[2]], [side, mz - hz * 0.7], [-side, mz - hz * 0.7]].map(([k, z]) => [mx + k * (hx + gap), z]).concat([[mx, mz - hz - gap], [mx, mz + hz + gap]])) {
      if (this.to(jeep, jeep.pos.x + lx * c + lz * s, jeep.pos.z - lx * s + lz * c, jeep.pos.y)) return true;
    }
    p.copy(was);
    return false;
  }

  /** on your feet there, about as high up as y, if nothing is in the way. (Where you are is lost, if it is not free) */
  private to(jeep: Ride, x: number, z: number, y: number) {
    const g = this.h.ground(x, z, y + 0.5, this.g), p = this.pos;
    p.set(x, Math.max(g.h, this.h.colliders.walls.floor(x, z, y)), z);
    if (Math.abs(p.y - y) > 1.3 || g.water > DEEP * 0.8 || this.deepest(jeep, x, z) > 0.001) return false;
    this.vx = this.vz = this.fall = this.speed = 0;
    this.gait.rest();
    this.stand();
    this.water = g.water;
    return true;
  }

  /** out of it for the camp: to the first of these spots that is free, else beside what you drive, and you look at that point.
   *  False if there is no room at all */
  rise(jeep: Ride, spots: readonly THREE.Vector3[], at: THREE.Vector3) {
    if (!spots.some((q) => this.to(jeep, q.x, q.z, q.y)) && !this.beside(jeep)) return false;
    const dx = at.x - this.pos.x, dz = at.z - this.pos.z;
    this.yaw = Math.atan2(dx, dz);
    this.pitch = clamp(Math.atan2(at.y - this.pos.y - EYE, Math.hypot(dx, dz)), -0.6, 0.3);
    this.on = true;
    return true;
  }

  /** the mouse (rad: to the right, and down) */
  look(right: number, down: number) {
    this.yaw = Math.atan2(Math.sin(this.yaw - right), Math.cos(this.yaw - right));
    this.pitch = clamp(this.pitch - down, -1.45, 1.45);
  }

  // --- what is in the way -----------------------------------------------------------------------------------
  /** the vehicle, as the box round it, for somebody r round */
  private vehicle(jeep: Ride, x: number, z: number, r: number, fn: (nx: number, nz: number, pen: number) => void) {
    const { mid: [mx, , mz], half: [hx, hy, hz] } = jeep.kind.whole, s = Math.sin(jeep.yaw), c = Math.cos(jeep.yaw), up = this.pos.y - jeep.pos.y;
    if (up < hy * 2 && up > -TALL) out(jeep.pos.x + mx * c + mz * s, jeep.pos.z - mx * s + mz * c, c, s, hx, hz, x, z, r, fn);
  }

  /** how far into something a spot is (m), and the way out of it (in `away`) */
  private deepest(jeep: Ride, x: number, z: number) {
    const a = this.away, { colliders } = this.h, y = this.pos.y;
    a.pen = 0;
    const hit = (nx: number, nz: number, pen: number) => { if (pen > a.pen) { a.pen = pen; a.nx = nx; a.nz = nz; } };
    colliders.query(x, z, ROUND, (c, nx, nz, pen) => { if (!c.wheels && meets(c, y)) hit(nx, nz, pen); });
    colliders.walls.push(x, z, ROUND, y, TALL, hit);
    this.vehicle(jeep, x, z, ROUND, hit);
    this.h.things?.(x, z, ROUND, hit);
    return a.pen;
  }

  // --- sitting ----------------------------------------------------------------------------------------------
  /** you sit, or are on your way down */
  get sits() { return this.wants || (!!this.seat && !this.rising); }

  /** C: down, or up again */
  sit() { if (this.seat) this.rising = !this.rising; else this.wants = !this.wants; }

  /** on your feet, at once */
  private stand() { this.seat = null; this.wants = this.rising = false; this.down = this.rate = this.rested = 0; this.hint = null; }

  /** what you would sit on here, or why you can't */
  private place(jeep: Ride): Seat | string {
    const { ground, colliders: { walls, seats }, scatter, crop, clampToMap } = this.h, p = this.pos, a = this.away;
    const free = (s: Seat) => {
      const d = Math.hypot(s.x - p.x, s.z - p.z), g = ground(s.x, s.z, p.y, this.g);
      if (s.y < g.h + g.water + 0.1 || clampToMap(s.x, s.z)) return false;
      // nothing over it, and no wall in between
      a.pen = 0;
      const hit = () => { a.pen = 1; };
      this.vehicle(jeep, s.x, s.z, 0.25, hit);
      walls.push(s.x, s.z, 0.15, s.y, 1, hit);
      for (let k = 0.1; k < d; k += 0.1) if (walls.tall(p.x + ((s.x - p.x) * k) / d, p.z + ((s.z - p.z) * k) / d, p.y + 1.4)) hit();
      return a.pen === 0;
    };
    const seat = seats.find(p.x, p.z, p.y, this.yaw, scatter, walls, free);
    if (seat) return seat;
    // on the ground then: here, or a step to the side where there is a bush
    const no = (x: number, z: number) => {
      const up = (dx: number, dz: number) => ground(x + dx, z + dz, p.y, this.g).h, slope = Math.hypot(up(0.4, 0) - up(-0.4, 0), up(0, 0.4) - up(0, -0.4)) / 0.8;
      const g = ground(x, z, p.y, this.g), y = Math.max(g.h, walls.floor(x, z, p.y));
      if (g.water - (y - g.h) > WET) return 'Not in the water';
      if (y < g.h + 0.02 && slope > STEEP) return 'Too steep to sit here';
      if (crop(x, z)) return 'Not in the field';
      return Math.abs(y - p.y) > 0.3 || scatter.bush(x, z) || clampToMap(x, z) || this.deepest(jeep, x, z) > 0.001 ? 'There is no room to sit here' : y;
    };
    const why = no(p.x, p.z);
    if (typeof why === 'number') return { x: p.x, y: why, z: p.z, face: null };
    for (const r of [0.4, 0.8]) for (let k = 0; k < 8; k++) {
      const t = this.yaw + [0, 1, -1, 2, -2, 3, -3, 4][k] * 0.785, x = p.x + Math.sin(t) * r, z = p.z + Math.cos(t) * r, y = no(x, z);
      if (typeof y === 'number') return { x, y, z, face: null };
    }
    return why;
  }

  /** up from a rock or a wall to walk on that way: over it, if there is a place to stand on that side. (Else it is back to where you stood) */
  private over(jeep: Ride, dx: number, dz: number) {
    const { ground, colliders: { walls }, clampToMap } = this.h, seat = this.seat!, p = this.pos, was = _t.copy(p);
    if (Math.hypot(seat.x - p.x, seat.z - p.z) < 0.3) return;
    for (let d = 0.1; d < 1.3; d += 0.1) {
      const x = seat.x + dx * d, z = seat.z + dz * d;
      if (walls.tall(x, z, was.y + 1.4) || clampToMap(x, z)) return;
      const g = ground(x, z, was.y, this.g), y = Math.max(g.h, walls.floor(x, z, was.y)), water = g.water - (y - g.h);
      if (d < 0.7 || Math.abs(y - was.y) > 0.5 || water > Math.max(0.3, this.water)) continue;
      p.set(x, y, z);
      if (this.deepest(jeep, x, z) <= 0.001) { this.water = Math.max(0, water); return; }
      p.copy(was);
    }
  }

  /** the next moment of it. moves: a key to walk with is down, and which way that is */
  private sitting(dt: number, jeep: Ride, moves: boolean, dx = 0, dz = 0) {
    if (!moves) this.held = false; else if (!this.held && !this.rising) { this.rising = true; if (this.down === 1) this.over(jeep, dx, dz); }
    const seat = this.seat!, was = this.down, s = Math.sin(this.yaw), c = Math.cos(this.yaw);
    if (was === 0 || was === 1) {
      // forward, the way you look, if there is nothing there
      const k = this.calm || this.deepest(jeep, this.pos.x + s * BEND * 1.5, this.pos.z + c * BEND * 1.5) > 0.001 ? 0 : BEND;
      this.bend.x = s * k; this.bend.z = c * k;
    }
    this.rate += ((this.rising ? -1 / UP : 1 / DOWN) - this.rate) * (1 - Math.exp(-dt * 9));
    this.down = clamp(was + this.rate * dt, 0, 1);
    if (this.down === 1) {
      if (was < 1) { this.rested = 0; this.h.tap(TAP.soft); if (!this.calm) this.gait.land(0.55); }
      this.rate = 0;
    }
    // a chair has a back: you turn round as you sit down
    if (seat.face !== null && !this.rising && was < 1) this.look(-Math.atan2(Math.sin(seat.face - this.yaw), Math.cos(seat.face - this.yaw)) * ((soft(this.down) - soft(was)) / (1 - soft(was))), 0);
    this.vx = this.vz = this.speed = this.fall = 0;
    this.faced = this.yaw;
    this.gait.update(dt, 0);
    this.rested += dt;
    this.hint = !this.rising && this.down === 1 && this.rested < BACK_UP ? 'Get up' : null;
    if (this.down === 0 && this.rising) { this.stand(); this.h.tap(TAP.soft); }
  }

  // --- walking ----------------------------------------------------------------------------------------------
  /** once a frame while you are out. camp: you look at the camp from outside, and stand still */
  update(dt: number, jeep: Ride, camp = false) {
    if (dt <= 0) return;
    if (camp) {
      this.wants = false;
      this.hint = null;
      this.rested = 0;
      if (this.seat) { this.rising = true; this.sitting(dt, jeep, false); }
      return;
    }
    const { keys } = this.h, has = (...k: string[]) => (k.some((c) => keys.has(c)) ? 1 : 0), p = this.pos, thumb = this.h.thumb?.(), pushed = !!thumb && (thumb.ahead !== 0 || thumb.left !== 0);
    const ahead = pushed ? thumb.ahead : has('KeyW', 'ArrowUp') - has('KeyS', 'ArrowDown'), left = pushed ? thumb.left : has('KeyA', 'ArrowLeft') - has('KeyD', 'ArrowRight');
    const s = Math.sin(this.yaw), c = Math.cos(this.yaw), len = Math.hypot(ahead, left) || 1, wx = (s * ahead + c * left) / len, wz = (c * ahead - s * left) / len;
    const moves = !!(ahead || left);
    if (this.wants && this.speed < 0.3 && this.fall === 0) {
      const seat = this.place(jeep);
      this.wants = false;
      if (typeof seat === 'string') this.h.say(seat); else { this.seat = seat; this.held = moves; this.rising = false; }
    }
    if (this.seat) return this.sitting(dt, jeep, moves, wx, wz);
    let pace = 0;
    if (moves && !this.wants) {
      // slower sideways and backwards, in water, uphill, and down a slope you would slide on
      const run = pushed ? +thumb.run : has('ShiftLeft', 'ShiftRight'), along = ahead / len, up = this.climb(wx, wz, 0.9) / 0.9;
      pace = (run ? RUN : WALK) * (pushed ? Math.min(1, len) : 1) * (SIDE[run] + ((along > 0 ? 1 : BACK[run]) - SIDE[run]) * Math.abs(along)) * (1 - 0.55 * clamp(this.water / DEEP, 0, 1)) / (1 + 1.3 * Math.max(0, up, -up - 0.5));
    }
    // turn, and the way you go turns with you; running, you swing a little wide
    const v = Math.hypot(this.vx, this.vz), turn = this.fall > 0 ? 0 : Math.atan2(Math.sin(this.yaw - this.faced), Math.cos(this.yaw - this.faced)) * (1 - 0.4 * clamp((v - WALK) / (RUN - WALK), 0, 1));
    const st = Math.sin(turn), ct = Math.cos(turn), vx = this.vx * ct + this.vz * st, vz = this.vz * ct - this.vx * st;
    this.faced = this.yaw;
    const dx = wx * pace - vx, dz = wz * pace - vz, k = Math.min(1 - Math.exp(-dt * (this.fall > 0 ? 1 : 9)), ((pace > v ? START : STOP) * dt) / (Math.hypot(dx, dz) || 1)), x0 = p.x, z0 = p.z;
    this.vx = vx + dx * k;
    this.vz = vz + dz * k;
    const n = Math.ceil(clamp((Math.hypot(this.vx, this.vz) * dt) / 0.12, 1, 8));
    for (let i = 0; i < n; i++) this.step(dt / n, jeep);
    this.speed = Math.hypot(p.x - x0, p.z - z0) / dt;
    this.told -= dt;
    // (stood still for a moment: that you can sit down, but not for good)
    const long = this.rested;
    this.rested = this.speed < 0.1 && !moves ? long + dt : 0;
    if (long < HINT[0] && this.rested >= HINT[0]) this.hint = typeof this.place(jeep) === 'string' ? null : 'Sit down';
    if (this.rested < HINT[0] || this.rested > HINT[1]) this.hint = null;

    // the steps
    const l = this.g.lies, over = p.y > this.g.h + 0.02, hard = over || (this.g.road && this.g.dirt < 0.45) || (l && l.ice > 0.5);
    const far = this.pitch < 0 ? clamp(EYE / Math.sin(-this.pitch), 2, GAZE) : GAZE; // (what you look at: the ground, if you look down)
    if (this.gait.update(dt, this.speed, hard ? 0.2 : 1, far, this.fall > 0)) {
      if (this.water > 0.04) addRipple(p.x, p.z, 0.3);
      this.h.tap(this.water > 0.04 ? TAP.wade : this.speed < 0.12 ? TAP.soft : hard ? TAP.stone : l && l.snow > 0.5 ? TAP.snow : l && l.mud > 0.5 ? TAP.mud : TAP.step);
    }
  }

  /** how much higher the ground is d metres that way */
  private climb(dx: number, dz: number, d: number) {
    const p = this.pos;
    return Math.max(this.h.ground(p.x + dx * d, p.z + dz * d, p.y, this.g).h, this.h.colliders.walls.floor(p.x + dx * d, p.z + dz * d, p.y)) - p.y;
  }

  private step(dt: number, jeep: Ride) {
    const { ground, colliders: { walls }, clampToMap } = this.h, p = this.pos, x0 = p.x, z0 = p.z, v = Math.hypot(this.vx, this.vz);
    let dx = this.vx * dt, dz = this.vz * dt;
    // a mountainside too steep to climb: along it, not up
    if (v > 0.05 && this.climb(this.vx / v, this.vz / v, REACH) > WALL) {
      const e = 0.9, gx = this.climb(1, 0, e) - this.climb(-1, 0, e), gz = this.climb(0, 1, e) - this.climb(0, -1, e), l = Math.hypot(gx, gz);
      const into = l > 1e-4 ? (dx * gx + dz * gz) / l : 0;
      if (l <= 1e-4) dx = dz = 0; else if (into > 0) { dx -= (gx / l) * into; dz -= (gz / l) * into; }
      if (this.climb(dx * 20, dz * 20, 1) > WALL) dx = dz = 0; // (and there it is as steep: a gully)
      this.tell('Too steep to climb here');
    }
    // water: no deeper than this, but along the bank
    const deep = (x: number, z: number) => { const g = ground(x, z, p.y, this.g), w = g.water - Math.max(0, walls.floor(x, z, p.y) - g.h); return w > DEEP && w > this.water; };
    if (deep(x0 + dx, z0 + dz)) {
      if (!deep(x0 + dx, z0)) dz = 0; else if (!deep(x0, z0 + dz)) dx = 0; else dx = dz = 0;
      this.tell('Too deep to walk any further');
    }
    let x = x0 + dx, z = z0 + dz;
    // out of whatever is in the way, the deepest first; if that only leads into the next thing, not a step further
    for (let i = 0; i < 6 && this.deepest(jeep, x, z) > 0.001; i++) { x += this.away.nx * this.away.pen; z += this.away.nz * this.away.pen; }
    if (this.deepest(jeep, x, z) > 0.02) { x = x0; z = z0; }
    const edge = clampToMap(x, z);
    if (edge) [x, z] = edge;

    // up a step or down one, or a fall
    const g = ground(x, z, p.y, this.g), floor = Math.max(g.h, walls.floor(x, z, p.y));
    if (floor >= p.y || (this.fall === 0 && p.y - floor < STEP)) {
      if (this.fall > 0) this.gait.land(this.fall);
      this.gait.rise(floor - p.y);
      p.y = floor; this.fall = 0;
    } else {
      this.fall += 9.8 * dt;
      p.y = Math.max(floor, p.y - this.fall * dt);
    }
    p.x = x; p.z = z;
    this.water = Math.max(0, g.water - (p.y - g.h));
  }

  private tell(text: string) { if (this.told <= 0) { this.told = 6; this.h.say(text); } }

  // --- the view ---------------------------------------------------------------------------------------------
  /** where the eyes are, and h (m) over them */
  private eyes(out: THREE.Vector3, h = 0) {
    const p = this.pos, { right, up, ahead } = this.gait, s = Math.sin(this.yaw), c = Math.cos(this.yaw), on = ahead / Math.max(1, Math.hypot(this.vx, this.vz));
    out.set(p.x - c * right + this.vx * on, p.y + EYE + up + h, p.z + s * right + this.vz * on);
    const { seat, down } = this;
    if (seat && down > 0) {
      // over to it first, and then down; and the head is a little before what you sit on, wherever it turns
      const over = soft(Math.min(1, down * 1.35)), low = soft(down), k = Math.sin(Math.PI * down);
      out.x += (seat.x + s * 0.07 - p.x) * over + this.bend.x * k;
      out.z += (seat.z + c * 0.07 - p.z) * over + this.bend.z * k;
      out.y += (seat.y + SAT - p.y - EYE) * low;
    }
    return out;
  }
  /** how the head tips and leans while you sit down or get up (rad) */
  private get nod() { return this.calm || !this.seat ? 0 : -0.13 * Math.sin(Math.PI * this.down) ** 2; }
  private get tilt() { return this.calm || !this.seat ? 0 : 0.022 * Math.sin(2 * Math.PI * this.down) * (1 - 0.5 * this.down); }

  /** the camera behind the eyes */
  see(camera: THREE.PerspectiveCamera) {
    this.eyes(camera.position);
    camera.up.set(0, 1, 0);
    camera.rotation.set(clamp(this.pitch + this.gait.pitch + this.nod, -1.5, 1.5), this.yaw + this.gait.yaw + Math.PI, this.gait.roll + this.tilt, 'YXZ');
    if (camera.near !== 0.12 || camera.fov !== 70) { camera.near = 0.12; camera.fov = 70; camera.updateProjectionMatrix(); }
    camera.updateMatrixWorld();
  }

  /** The vehicle's lamps are out, and their light is on your forehead: the game has only the one. Every frame, after setLamps. k: 0 by day, 1 at night */
  torch(jeep: Ride, k: number) {
    const g = jeep.group, up = this.pitch + this.gait.pitch + this.nod - 0.1, yaw = this.yaw + this.gait.yaw, flat = Math.cos(up) * 12, at = this.eyes(_p, 0.1);
    g.updateWorldMatrix(true, false);
    const to = g.worldToLocal(_t.set(at.x + Math.sin(yaw) * flat, at.y + Math.sin(up) * 12, at.z + Math.cos(yaw) * flat)).toArray(), from = g.worldToLocal(at).toArray();
    jeep.lend(from, to, TORCH.half, TORCH.power * k, TORCH.color, TORCH.fade);
  }
}
