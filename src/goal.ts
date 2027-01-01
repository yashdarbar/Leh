import * as THREE from 'three';
import { H_SCALE, toRealKm } from './layout';
import { makeNearest } from './polyline';
import type { Roads } from './roads';

// The marker you put on the map (bigmap.ts): at the top of the screen how far it is and which way, and in the world a
// small pin where it stands. It goes away when you get there. It can also be on somebody you drive together with: then it
// goes where they go.

const $ = (id: string) => document.getElementById(id)!;

/** somewhere to go. s: where on the roads it lies (roads.ts), or null if you have to leave the road for it. id: which player it is */
export interface Spot { kind: 'place' | 'view' | 'summit' | 'mine' | 'player'; name: string; x: number; y: number; z: number; s: number | null; id?: number }
/** somebody you drive together with (together/), and what: "Camper van", or "On foot" */
export interface Other { id: number; name: string; what: string; x: number; y: number; z: number }
/** where the jeep is: s on the roads, and off them (m) */
export interface Here { x: number; y: number; z: number; s: number; off: number }

/** real km to it: by road to what stands beside it, straight across to the rest */
export function wayTo(roads: Roads, to: Spot, at: Here) {
  return to.s !== null ? toRealKm(roads.apart(to.s, at.s) + (at.off > 12 ? at.off : 0)) : (Math.hypot(to.x - at.x, to.z - at.z) * H_SCALE) / 1000;
}
export const kmText = (km: number) => (km < 0.975 ? `${Math.max(50, Math.round(km * 20) * 50)} m` : km < 9.95 ? `${km.toFixed(1)} km` : `${Math.round(km).toLocaleString('en-IN')} km`);
export const wayText = (roads: Roads, to: Spot, at: Here) => `${kmText(wayTo(roads, to, at))} ${to.s !== null ? 'by road' : 'in a straight line'}`;

/** so near the road (m), somebody counts as being on it */
export const BY_ROAD = 14;
const near = makeNearest();
/** somebody you drive together with, as somewhere to go; was: the same from a moment ago, which is brought up to date */
export function onPlayer(roads: Roads, o: Other, was?: Spot): Spot {
  const { id, name, x, y, z } = o, s = roads.nearest(x, z, BY_ROAD, near) ? near.s : null;
  return Object.assign(was ?? ({} as Spot), { kind: 'player', id, name, x, y, z, s } as const);
}

/** the dots of those you drive together with, on both maps */
export const OTHERS = '#2f9e5b';
/** the pin on a map, with its point at x, y */
export function drawPin(c: CanvasRenderingContext2D, x: number, y: number, k: number) {
  const r = 8.5 * k, up = y - 20 * k;
  c.beginPath(); c.arc(x, up, r, Math.PI * 0.85, Math.PI * 0.15); c.lineTo(x, y); c.closePath();
  c.fillStyle = '#ffd36b'; c.fill();
  c.lineWidth = 2 * k; c.lineJoin = 'round'; c.strokeStyle = '#2a1d06'; c.stroke();
  c.beginPath(); c.arc(x, up, 3 * k, 0, 7); c.fillStyle = '#2a1d06'; c.fill();
}

export function isThere(roads: Roads, to: Spot, at: Here) {
  // (a place is as long as its houses; a summit counts when the trip counts it: trip.ts)
  if (to.kind === 'place') return roads.apart(to.s!, at.s) < 50 && at.off < 60;
  if (to.kind === 'summit') return Math.abs(to.x - at.x) <= 15 && Math.abs(to.z - at.z) <= 15 && to.y - at.y <= 8;
  return Math.hypot(to.x - at.x, to.z - at.z) < 24;
}

/** how high over the ground the pin's foot is (m) */
const OVER = { place: 6, view: 4, summit: 3, mine: 3, player: 4.5 };
const _p = new THREE.Vector3(), _d = new THREE.Vector3();

export class Goal {
  spot: Spot | null = null;
  private box = $('goal');
  private arrow = $('goal-way');
  private name = $('goal-name');
  private far = $('goal-far');
  private pin = $('pin');
  private wait = 0;
  private turned = 999;

  constructor(private roads: Roads) {}

  set(spot: Spot | null) {
    this.spot = spot;
    this.wait = 0;
    this.box.classList.toggle('on', !!spot);
    if (spot) this.name.textContent = spot.name; else this.pin.classList.remove('on');
  }

  /** after the picture has been drawn (the pin goes where the camera saw it). pin: may it be shown?
   *  Tells which one you have just got to, if any. */
  update(dt: number, at: Here, camera: THREE.PerspectiveCamera, pin: boolean, landAt: (x: number, z: number) => number): Spot | null {
    const to = this.spot;
    if (!to) return null;
    if (isThere(this.roads, to, at)) { this.set(null); return to; }
    // which way: as seen from the camera, up is straight ahead
    camera.getWorldDirection(_d);
    const a = Math.atan2(_d.x, _d.z) - Math.atan2(to.x - at.x, to.z - at.z), turn = Math.round(THREE.MathUtils.radToDeg(Math.atan2(Math.sin(a), Math.cos(a))));
    if (turn !== this.turned) this.arrow.style.transform = `rotate(${(this.turned = turn)}deg)`;
    const y = to.y + OVER[to.kind];
    _p.set(to.x, y, to.z).project(camera);
    const seen = pin && _p.z < 1 && Math.abs(_p.x) < 1 && Math.abs(_p.y) < 1;
    if (seen) this.pin.style.transform = `translate(${(((_p.x + 1) / 2) * innerWidth).toFixed(1)}px, ${(((1 - _p.y) / 2) * innerHeight).toFixed(1)}px)`;
    // the rest a few times a second: every change to the page costs the browser something
    if ((this.wait -= dt) > 0 && seen === this.pin.classList.contains('on')) return null;
    this.wait = 0.15;
    this.pin.classList.toggle('on', seen);
    if (seen) this.pin.classList.toggle('behind', !this.inSight(camera.position, to.x, y, to.z, landAt));
    const text = wayText(this.roads, to, at);
    if (this.far.textContent !== text) this.far.textContent = text;
    if (this.name.textContent !== to.name) this.name.textContent = to.name; // (they may write another)
    return null;
  }

  /** no ridge between here and there */
  private inSight(p: THREE.Vector3, x: number, y: number, z: number, landAt: (x: number, z: number) => number) {
    const d = Math.hypot(x - p.x, z - p.z);
    for (let q = 6; q < d - 6; q = Math.max(q + 4, q * 1.04)) { const k = q / d; if (landAt(p.x + (x - p.x) * k, p.z + (z - p.z) * k) > p.y + (y - p.y) * k) return false; }
    return true;
  }
}
