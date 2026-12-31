import * as THREE from 'three';
import type { Layout } from './layout';
import { H_SCALE, toRealAlt } from './layout';
import type { Ride } from './ride';
import type { ChaseCam } from './camera';
import type { Clock } from './clock';
import type { Hud } from './hud';
import { savePeaks, type Peak } from './peaks';
import { eveningOf } from './daytime';
import { makeNearest } from './polyline';
import type { TripNote } from './logbook';
import { PHONE } from './quality';
import { make, send } from './touch';

// The trip: what you have done on the way, the summits you have stood on, and the arrival. Where the road ends at
// Spangmik the jeep rolls to a stop, the camera swings out behind it over the lake, and a card says how it went. Any
// key, and you drive on: over the water, if you like.

const $ = (id: string) => document.getElementById(id)!;
const ARRIVE = 42; // m before Spangmik, where both roads to the lake end
/** keys that do something else than end the arrival */
const OTHER = new Set(['KeyK', 'KeyN', 'KeyT', 'KeyM', 'KeyV', 'KeyP', 'KeyB', 'KeyH', 'Minus', 'Equal', 'NumpadAdd', 'NumpadSubtract', 'ShiftLeft', 'ShiftRight', 'ControlLeft', 'ControlRight', 'AltLeft', 'AltRight', 'MetaLeft', 'MetaRight', 'PrintScreen']);

export class Trip {
  /** the arrival is on: the jeep stops by itself */
  arrived = false;
  private secs = 0;
  private metres = 0;
  private top = 0;
  private high = 0;
  /** the same since the last arrival that went into the logbook, and the furthest back along the road since then (m) */
  private leg = { secs: 0, metres: 0, top: 0, high: 0, back: 0 };
  /** far enough from there for the next arrival to count */
  private armed = true;
  private since = 0;
  private card = $('trip');
  private nl = makeNearest();
  private lake = new THREE.Vector3(1, 0, 0);
  private ways = { pos: new THREE.Vector3(), at: new THREE.Vector3() };

  constructor(private L: Layout, readonly peaks: Peak[], private hud: Hud, private chase: ChaseCam, private day: Clock, private note: (t: TripNote) => void) {
    addEventListener('keydown', (e) => { if (!e.repeat && !OTHER.has(e.code)) this.goOn(); });
    addEventListener('pointerdown', () => this.goOn());
    if (PHONE) {
      const book = make('button', '', 'Logbook');
      book.addEventListener('pointerdown', (e) => e.stopPropagation());
      book.addEventListener('click', () => send('KeyL'));
      this.card.querySelector('.more')!.replaceChildren('Tap anywhere to drive on', book);
    }
  }

  /** foot: where you are, if you got out */
  update(dt: number, jeep: Ride, s: number, off: number, foot: THREE.Vector3 | null = null) {
    const L = this.L;
    if (this.arrived) { this.since += dt; this.look(jeep); return; }
    const g = this.leg, at = foot ?? jeep.pos;
    if (jeep.speed > 0.5) { this.secs += dt; this.metres += jeep.speed * dt; g.secs += dt; g.metres += jeep.speed * dt; }
    g.top = Math.max(g.top, jeep.speed); g.high = Math.max(g.high, toRealAlt(at.y)); g.back = Math.min(g.back, L.roads.abreast(s));
    this.top = Math.max(this.top, jeep.speed);
    this.high = Math.max(this.high, toRealAlt(at.y));
    for (const p of this.peaks) {
      if (Math.abs(p.x - at.x) > 15 || Math.abs(p.z - at.z) > 15 || p.y - at.y > 8) continue;
      if (p.reached) continue;
      p.reached = true;
      savePeaks(this.peaks);
      const n = this.peaks.filter((q) => q.reached).length;
      this.hud.showPlace(p.name, `${p.alt.toLocaleString('en-IN')} m · ${n === this.peaks.length ? 'every summit on the road is yours' : `summit ${n} of ${this.peaks.length}`}`);
      this.hud.drawMap(this.peaks);
    }
    const left = L.roads.apart(s, L.road.length);
    if (left > 250) this.armed = true;
    else if (this.armed && !foot && off < 14 && left < ARRIVE) this.arrive(jeep);
  }

  /** you went there without driving (jump.ts), to s on the roads: what is counted for the logbook begins again there, and
   *  the lake is only reached by driving to it */
  jumped(s: number) {
    this.leg = { secs: 0, metres: 0, top: 0, high: 0, back: this.L.roads.abreast(s) };
    this.armed = this.L.roads.apart(s, this.L.road.length) > 250;
  }

  private arrive(jeep: Ride) {
    this.arrived = true; this.armed = false; this.since = 0;
    if (this.L.lake.nearest(jeep.pos.x, jeep.pos.z, 900, this.nl)) { const p = this.L.lake.at(this.nl.s); this.lake.set(p[0] - jeep.pos.x, 0, p[2] - jeep.pos.z).normalize(); }
    const e = eveningOf(this.day.time), rising = this.day.time > 4.6;
    const light = e < 0.8 ? '' : e < 1.5 ? (rising ? ', in the first warm light' : ', in the golden hour') : e < 2.5 ? (rising ? ', as the sun comes up' : ', as the sun goes down') : e < 3.4 ? (rising ? ', just before dawn' : ', in the last of the light') : ', under the stars';
    const m = Math.floor(this.secs / 60), num = (v: number) => Math.round(v).toLocaleString('en-IN');
    const rows: [string, string][] = [
      ['Driven', `${num((this.metres * H_SCALE) / 1000)} km`],
      ['At the wheel', m ? `${m} min` : `${Math.round(this.secs)} s`],
      ['Highest point', `${num(this.high)} m`],
      ['Top speed', `${num(this.top * 3.6)} km/h`],
      ['Summits climbed', `${this.peaks.filter((p) => p.reached).length} of ${this.peaks.length}`],
    ];
    $('trip-sub').textContent = `You reached the lake at ${this.day.watch}${light}.`;
    const grid = $('trip-rows');
    grid.replaceChildren(...rows.flatMap(([k, v]) => [k, v].map((t, i) => { const d = document.createElement('div'); d.className = i ? 'val' : 'unit'; d.textContent = t; return d; })));
    // into the logbook, as a trip: not when you have only turned round at Spangmik
    const g = this.leg;
    if (g.back < this.L.sChangLa) {
      this.note({ on: Date.now(), watch: this.day.watch, light, km: (g.metres * H_SCALE) / 1000, secs: g.secs, high: g.high, top: g.top * 3.6 });
      this.leg = { secs: 0, metres: 0, top: 0, high: 0, back: this.L.road.length };
    }
    this.card.classList.add('on');
    document.body.classList.add('arrived');
  }

  /** the camera's place in the arrival: across the road from the lake, going slowly round */
  private look(jeep: Ride) {
    const { pos, at } = this.ways, a = Math.atan2(-this.lake.x, -this.lake.z) + 0.62 - this.since * 0.016, r = 19 + Math.min(14, this.since * 0.5);
    pos.set(jeep.pos.x + Math.sin(a) * r, jeep.pos.y + 6.5 + Math.min(4, this.since * 0.15), jeep.pos.z + Math.cos(a) * r);
    at.set(jeep.pos.x - Math.sin(a) * 60, jeep.pos.y + 3, jeep.pos.z - Math.cos(a) * 60);
    this.chase.stage(pos, at);
  }

  private goOn() {
    // (whoever is still holding the throttle has not asked to leave)
    if (!this.arrived || this.since < 2.5) return;
    this.arrived = false;
    this.chase.stage(null);
    this.card.classList.remove('on');
    document.body.classList.remove('arrived');
    this.hud.message('The road goes on along the lake. Or drive on over the water, or climb a summit', 6);
  }
}
