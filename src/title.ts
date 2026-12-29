import * as THREE from 'three';
import { placeSpot, toRealAlt, type Layout } from './layout';
import type { ChaseCam } from './camera';
import type { Garage } from './garage';
import type { KeyList } from './keylist';
import { placesBeen, type Logbook } from './logbook';
import type { Ride } from './ride';

// The start screen (index.html has how it looks). While the land is being made it shows the lake, and along its foot how the
// road climbs and falls from Leh to Spangmik, as it really does; that fills with gold as the loading goes on, and the places
// you have been to are gold on it. Then there is only what you are going to drive, standing in Leh: pick another, or its
// colour, and start.

const $ = (id: string) => document.getElementById(id)!;
const nextFrame = () => new Promise((r) => requestAnimationFrame(() => setTimeout(r, 0)));
const TOOK = 'jullay.loading';
/** the heights at the foot and the top of the drawing (m) */
const LOW = 3080, HIGH = 5480;
/** the names that stay in a narrow window; and the one so close to the next that only a wide one has room for it */
const MAIN = new Set(['Leh', 'Chang La', 'Pangong Tso']), CLOSE = 'Shey';

/** What is being done just now, and the gold that creeps along the road meanwhile. The page stands still while the land is
 *  made; only what the browser moves by itself goes on, so it is told where to go and how long it has. */
export class Loading {
  private at = 0;
  private from = 0;
  /** how long it took the last time (s) */
  private secs = Math.min(90, Number(localStorage.getItem(TOOK))) || 14;

  /** to: how much of it all is done after this (0..1) */
  async say(text: string, to = 0) {
    $('start-status').textContent = text;
    if (to > 0) {
      this.from ||= performance.now();
      for (const [id, x] of [['start-lit', to - 1], ['start-lit-in', 1 - to]] as const) {
        const e = $(id).style;
        e.transitionDuration = `${((to - this.at) * this.secs).toFixed(2)}s`;
        e.transform = `translateX(${(x * 100).toFixed(2)}%)`;
      }
      this.at = to;
    }
    await nextFrame();
  }

  done() {
    localStorage.setItem(TOOK, ((performance.now() - this.from) / 1000).toFixed(1));
    $('start-status').textContent = '';
  }
}

/** The road from the side: how far along it goes across, its height up. Drawn as soon as the road is known. */
export function drawWay(L: Layout) {
  const road = L.road, been = placesBeen(), N = 260, up = (y: number) => 1 - (toRealAlt(y) - LOW) / (HIGH - LOW), over = (s: number) => 5 + (90 * s) / road.length;
  let line = '';
  for (let i = 0; i <= N; i++) { const s = (road.length * i) / N; line += `${i ? 'L' : 'M0 ' + (up(road.at(0)[1]) * 100).toFixed(1) + 'L'}${(over(s) * 10).toFixed(1)} ${(up(road.at(s)[1]) * 100).toFixed(1)}`; }
  line += 'H1000';
  const svg = `<svg viewBox="0 0 1000 100" preserveAspectRatio="none" aria-hidden="true"><path class="land" d="${line}V100H0Z"/><path class="line" d="${line}"/></svg>`;
  $('start-land').innerHTML = svg;
  $('start-lit-in').innerHTML = svg;
  $('start-stops').replaceChildren(...L.places.filter((p) => p.s >= 0 && !L.roads.on(p.s)).map((p) => {
    const s = p.s && placeSpot(p), y = road.at(s)[1], e = document.createElement('div'), name = document.createElement('b'), alt = document.createElement('span');
    e.className = (MAIN.has(p.name) ? 'main' : p.name === CLOSE ? 'close' : '') + (been.has(p.name) ? ' been' : '');
    e.style.cssText = `left: ${over(s).toFixed(2)}%; --up: ${up(y).toFixed(3)}`;
    name.textContent = p.name;
    alt.textContent = `${(Math.round(toRealAlt(y) / 10) * 10).toLocaleString('en-IN')} m`;
    e.append(document.createElement('i'), name, alt);
    return e;
  }));
  $('start-way').classList.add('on');
}

interface Host {
  L: Layout;
  book: Logbook;
  garage: Garage;
  keys: KeyList;
  /** set off */
  go: (e: Event) => void;
  /** another colour: which one of them, or the next */
  repaint: (to?: number) => void;
}

export class Title {
  private on = true;
  private frames = 0;
  private box = $('start');
  private pos = new THREE.Vector3();
  private at = new THREE.Vector3();
  /** whose colours are on show */
  private ride: Ride | null = null;
  private still = matchMedia('(prefers-reduced-motion: reduce)').matches;

  constructor(private o: Host) {
    addEventListener('keydown', (e) => this.key(e), true);
    $('go').addEventListener('click', (e) => o.go(e));
  }

  /** what it can be painted, and what it is now */
  paint(ride: Ride) {
    const row = $('start-paints'), { paints, paintIndex: now } = ride;
    if (this.ride !== ride) {
      this.ride = ride;
      row.replaceChildren(...paints.map((p, i) => {
        const b = document.createElement('button');
        b.title = b.ariaLabel = p.name;
        b.style.background = `#${p.color.toString(16).padStart(6, '0')}`;
        // (it gives up the focus, so that Enter starts the game again)
        b.addEventListener('click', () => { b.blur(); this.o.repaint(i); });
        return b;
      }));
    }
    for (let i = 0; i < paints.length; i++) { row.children[i].classList.toggle('now', i === now); row.children[i].setAttribute('aria-pressed', String(i === now)); }
    $('start-colour').textContent = paints[now]?.name ?? '';
  }

  /** The camera meanwhile: low, before it and to its right, where the road to Khardung La climbs away behind it. It sways a
   *  little. In a wide window what you drive stands right of the middle, since the menu is on the left. */
  look(chase: ChaseCam, jeep: Ride, t: number) {
    if (!this.on) return;
    // (the picture of the lake goes once the first ones of the land are drawn)
    if (++this.frames === 4) this.box.classList.remove('loading');
    const { mid, half } = jeep.kind.whole, { aspect } = chase.camera, wide = THREE.MathUtils.smoothstep(aspect, 0.9, 1.5), tall = Math.tan(THREE.MathUtils.degToRad(23));
    const from = jeep.yaw - 0.68 + (this.still ? 0 : 0.06 * Math.sin(t * 0.16)), far = (3.4 + half[2] * 2.3) * THREE.MathUtils.lerp(1.4, 1, wide), eye = 1.2;
    this.pos.set(Math.sin(from) * far, eye, Math.cos(from) * far).add(jeep.pos);
    const way = from + Math.PI + Math.atan(0.38 * wide * tall * aspect), up = Math.atan((mid[1] - eye) / far) - Math.atan(THREE.MathUtils.lerp(0.2, -0.14, wide) * tall);
    this.at.set(Math.sin(way), Math.tan(up), Math.cos(way)).multiplyScalar(50).add(this.pos);
    chase.stage(this.pos, this.at, 0.01, 0.8);
  }

  /** you set off: the camera swings round behind it */
  leave(chase: ChaseCam, atOnce = false) {
    this.on = false;
    this.box.classList.add('gone');
    if (atOnce) this.box.style.display = 'none';
    document.body.classList.remove('menu');
    ($('go') as HTMLElement).blur();
    chase.stage(null);
  }

  private key(e: KeyboardEvent) {
    if (!this.on || this.o.book.on || this.o.keys.on || e.ctrlKey || e.metaKey || e.altKey) return;
    const button = (e.target as HTMLElement | null)?.tagName === 'BUTTON', press = e.code === 'Enter' || e.code === 'NumpadEnter' || e.code === 'Space';
    const down = e.code === 'ArrowDown' ? 1 : e.code === 'ArrowUp' ? -1 : 0, along = e.code === 'ArrowRight' ? 1 : e.code === 'ArrowLeft' ? -1 : 0;
    if (down || along) {
      e.preventDefault();
      if (e.repeat || this.o.garage.waiting) return;
      if (down) this.o.garage.next(down); else this.o.repaint(this.ride!.paintIndex + along);
    }
    else if (e.code === 'KeyW' || (press && !button && !e.repeat)) this.o.go(e); // (on a button they press that)
  }
}
