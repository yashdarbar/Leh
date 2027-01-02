// Driving together: what goes over the line. The room server (server/room.mjs) has the same numbers.
//
// Notes are text (JSON). Where somebody is goes as bytes, about twelve times a second: what kind of message (1), then one record
//   0 u8   flags            1 u16  the sender's clock (ms, goes round)      3 f32×3 where the vehicle is
//  15 i16×4 how it stands   23 i16×3 how fast it goes, or who walks (cm/s)  29 i8 the front wheels' turn   30 i8×4 how high each wheel is
//  34 u8   what they do at a flat tyre, and which one (0: nothing); or a piece of their camp (camped.ts)
//  and on foot: 35 f32×3 the feet   47 u8 which way they face   48 u8 how high their eyes are (0: as usual), and if their hands are busy
// (a game from before the last two, or before the camp, sends 0 there, and does not look at them)
// From the room come many at once: what kind (2), how many, and before each record whose it is.
import * as THREE from 'three';
import { PIECES } from './camped';
import { JOBS } from './doing';

export const VERSION = 1;
const STATE = 1, STATES = 2, SHORT = 35, LONG = 49;
const ON_FOOT = 1, LAMPS = 2, BRAKE = 4, HORN = 8, REVERSE = 16, TALKING = 32, SITS = 64;
/** the steering and the wheels: one step of a byte (rad, m) */
const TURN = 0.006, LIFT = 0.004;
/** the eyes' height: one step of it (m); and the bit for the hands */
const HIGH = 0.0125, BUSY = 128;
/** the first number that is a piece of a camp: below it are the wheels */
const CAMP = 1 + JOBS * 4;

/** where somebody is, and what they are doing */
export interface State {
  foot: boolean; lamps: boolean; brake: boolean; horn: boolean; reverse: boolean; talking: boolean; sits: boolean;
  /** when, by the clock of the one who sent it (ms; as it comes over the line it goes round at 65536) */
  time: number;
  pos: THREE.Vector3; turn: THREE.Quaternion; vel: THREE.Vector3;
  steer: number;
  /** how far each wheel is above where it is in the model */
  lift: [number, number, number, number];
  /** on foot: where the feet are, and which way they face */
  feet: THREE.Vector3; face: number;
  /** at a flat tyre: which part of the work (doing.ts), or -1, and which wheel; how high their eyes are then (m; 0: they stand as usual), and if their hands are busy */
  job: number; which: number; high: number; busy: boolean;
  /** a piece of their camp, or -1. (There is no word of a flat tyre then) */
  part: number;
}
export const state = (): State => ({
  foot: false, lamps: false, brake: false, horn: false, reverse: false, talking: false, sits: false, time: 0,
  pos: new THREE.Vector3(), turn: new THREE.Quaternion(), vel: new THREE.Vector3(), steer: 0, lift: [0, 0, 0, 0], feet: new THREE.Vector3(), face: 0,
  job: -1, which: 0, high: 0, busy: false, part: -1,
});

const byte = (x: number) => Math.max(-127, Math.min(127, Math.round(x)));
const short = (x: number) => Math.max(-32767, Math.min(32767, Math.round(x)));

export function pack(s: State): ArrayBuffer {
  const b = new ArrayBuffer(1 + (s.foot ? LONG : SHORT)), d = new DataView(b, 1);
  new Uint8Array(b)[0] = STATE;
  d.setUint8(0, (s.foot ? ON_FOOT : 0) | (s.lamps ? LAMPS : 0) | (s.brake ? BRAKE : 0) | (s.horn ? HORN : 0) | (s.reverse ? REVERSE : 0) | (s.talking ? TALKING : 0) | (s.sits ? SITS : 0));
  d.setUint16(1, Math.floor(s.time) & 0xffff, true);
  d.setFloat32(3, s.pos.x, true); d.setFloat32(7, s.pos.y, true); d.setFloat32(11, s.pos.z, true);
  const { x, y, z, w } = s.turn;
  d.setInt16(15, short(x * 32767), true); d.setInt16(17, short(y * 32767), true); d.setInt16(19, short(z * 32767), true); d.setInt16(21, short(w * 32767), true);
  d.setInt16(23, short(s.vel.x * 100), true); d.setInt16(25, short(s.vel.y * 100), true); d.setInt16(27, short(s.vel.z * 100), true);
  d.setInt8(29, byte(s.steer / TURN));
  for (let i = 0; i < 4; i++) d.setInt8(30 + i, byte(s.lift[i] / LIFT));
  d.setUint8(34, s.part >= 0 ? CAMP + s.part : s.job < 0 ? 0 : 1 + s.job * 4 + s.which);
  if (s.foot) {
    d.setFloat32(35, s.feet.x, true); d.setFloat32(39, s.feet.y, true); d.setFloat32(43, s.feet.z, true);
    d.setUint8(47, Math.round((s.face / (2 * Math.PI)) * 256) & 255);
    d.setUint8(48, s.high ? Math.max(1, Math.min(BUSY - 1, Math.round(s.high / HIGH))) | (s.busy ? BUSY : 0) : 0);
  }
  return b;
}

/** one record, `o` bytes into d */
function read(d: DataView, o: number): State {
  const s = state(), f = d.getUint8(o), q = (i: number) => d.getInt16(o + i, true);
  s.foot = !!(f & ON_FOOT); s.lamps = !!(f & LAMPS); s.brake = !!(f & BRAKE); s.horn = !!(f & HORN); s.reverse = !!(f & REVERSE); s.talking = !!(f & TALKING); s.sits = !!(f & SITS);
  s.time = d.getUint16(o + 1, true);
  s.pos.set(d.getFloat32(o + 3, true), d.getFloat32(o + 7, true), d.getFloat32(o + 11, true));
  s.turn.set(q(15), q(17), q(19), q(21));
  if (s.turn.lengthSq() < 1) s.turn.identity(); else s.turn.normalize();
  s.vel.set(q(23) / 100, q(25) / 100, q(27) / 100);
  s.steer = d.getInt8(o + 29) * TURN;
  for (let i = 0; i < 4; i++) s.lift[i] = d.getInt8(o + 30 + i) * LIFT;
  const job = d.getUint8(o + 34) - 1;
  if (job >= 0 && job < JOBS * 4) { s.job = job >> 2; s.which = job & 3; } else if (job >= JOBS * 4 && job < JOBS * 4 + PIECES) s.part = job - JOBS * 4;
  if (s.foot) {
    s.feet.set(d.getFloat32(o + 35, true), d.getFloat32(o + 39, true), d.getFloat32(o + 43, true)); s.face = (d.getUint8(o + 47) / 256) * 2 * Math.PI;
    const high = d.getUint8(o + 48);
    s.high = (high & (BUSY - 1)) * HIGH; s.busy = high >= BUSY;
  }
  return s;
}

/** what the room says about the others */
export function unpack(b: ArrayBuffer, each: (id: number, s: State) => void) {
  const d = new DataView(b);
  if (d.byteLength < 2 || d.getUint8(0) !== STATES) return;
  for (let n = d.getUint8(1), o = 2; n > 0 && o + 1 + SHORT <= d.byteLength; n--) {
    const long = d.getUint8(o + 1) & ON_FOOT, size = long ? LONG : SHORT;
    if (o + 1 + size > d.byteLength) return;
    each(d.getUint8(o), read(d, o + 1));
    o += 1 + size;
  }
}

/** somebody in the room, as the room introduces them */
export interface Card { id: number; name: string; ride: string; paint: number; voice: boolean }
/** what the room says */
export type Note =
  | { t: 'room'; you: number; name: string; most: number; people: Card[]; ice?: RTCIceServer[]; relay?: boolean }
  | { t: 'in'; who: Card } | { t: 'out'; id: number }
  | { t: 'dress'; id: number; name?: string; ride: string; paint: number } | { t: 'voice'; id: number; on: boolean }
  | { t: 'say'; from: number; what: unknown }
  | { t: 'full'; most: number } | { t: 'old' } | { t: 'idle' };
