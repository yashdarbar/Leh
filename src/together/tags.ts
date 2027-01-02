// The names over the others, and a little sign when they speak. Each is a piece of the page, put where the camera sees its
// owner after the picture has been drawn (like the marker's pin, goal.ts). Only the nearest, and none behind a ridge.
import * as THREE from 'three';
import { clamp } from '../noise';
import { PHONE } from '../quality';
import { icon, make } from '../touch';
import type { Crowd } from './crowd';
import type { Person } from './person';

const MOST = PHONE ? 6 : 12;
/** clear up to here, and gone beyond there (m, as the lens sees it) */
const CLEAR = 45, GONE = 150;
export const TALK = 'M5 9.5v5h3.2L13 19V5L8.2 9.5ZM16.5 9a4.2 4.2 0 0 1 0 6M19 6.5a8 8 0 0 1 0 11';

interface Tag { box: HTMLElement; name: HTMLElement; id: number; hidden: boolean; shown: string; seen: boolean }
const _p = new THREE.Vector3(), _u = new THREE.Vector3();

export class Tags {
  private box = make('div');
  private tags: Tag[] = [];
  private turn = 0;

  constructor(private crowd: Crowd, private landAt: (x: number, z: number) => number) {
    this.box.id = 'names';
    // (under all that is said and opened)
    document.getElementById('pin')!.before(this.box);
    for (let i = 0; i < MOST; i++) {
      const name = make('b'), box = make('div', '', icon(TALK), name);
      this.box.append(box);
      this.tags.push({ box, name, id: 0, hidden: false, shown: '', seen: false });
    }
  }

  /** who: nearest first (crowd.ts has set how far they are); show: may there be names at all now? */
  update(who: Person[], camera: THREE.PerspectiveCamera, show: boolean) {
    const lens = Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2) / 0.5, W = innerWidth, H = innerHeight;
    for (const t of this.tags) t.seen = false;
    let n = 0;
    if (show) for (const p of who) {
      const d = p.away * lens;
      if (d > GONE || n >= MOST) break;
      const s = p.now, seat = this.crowd.camps.seat(p);
      if (seat) _p.set(seat.x, seat.y + 1.55, seat.z);
      else if (s.foot) _p.copy(s.feet).y += s.sits ? 1.5 : s.high ? s.high + 0.58 : 2.08;
      else { const m = this.crowd.model(p.ride); _p.copy(s.pos).addScaledVector(_u.set(0, 1, 0).applyQuaternion(s.turn), m.mid[1] + m.half[1]).y += 0.5; }
      const x = _p.x, y = _p.y, z = _p.z;
      _p.project(camera);
      if (_p.z > 1 || Math.abs(_p.x) > 1.05 || Math.abs(_p.y) > 1.05) continue;
      n++;
      // (everybody keeps theirs from one picture to the next)
      const t = this.tags.find((q) => q.id === p.id) ?? this.tags.find((q) => !q.seen && !who.some((w) => w.id === q.id && w.away * lens <= GONE)) ?? this.tags.find((q) => !q.seen);
      if (!t) continue;
      t.seen = true;
      if (t.id !== p.id) { t.id = p.id; t.hidden = this.behind(camera.position, x, y, z); }
      // (a look along the land takes a while: one of them in each picture)
      else if (this.turn % MOST === this.tags.indexOf(t)) t.hidden = this.behind(camera.position, x, y, z);
      if (t.name.textContent !== p.name) t.name.textContent = p.name;
      const talks = s.talking && p.voice, see = t.hidden ? 0 : Math.round(clamp((GONE - d) / (GONE - CLEAR), 0, 1) * 20) / 20, shown = `${see}${talks}`;
      if (t.shown !== shown) { t.shown = shown; t.box.style.opacity = String(see); t.box.classList.toggle('talks', talks); }
      t.box.style.transform = `translate(${(((_p.x + 1) / 2) * W).toFixed(1)}px, ${(((1 - _p.y) / 2) * H).toFixed(1)}px) translate(-50%, -100%)`;
    }
    this.turn++;
    for (const t of this.tags) if (!t.seen && t.shown !== '') { t.shown = ''; t.id = 0; t.box.style.opacity = '0'; }
  }

  private behind(p: THREE.Vector3, x: number, y: number, z: number) {
    const d = Math.hypot(x - p.x, z - p.z);
    for (let q = 4; q < d - 4; q = Math.max(q + 3, q * 1.05)) { const k = q / d; if (this.landAt(p.x + (x - p.x) * k, p.z + (z - p.z) * k) > p.y + (y - p.y) * k) return true; }
    return false;
  }
}
