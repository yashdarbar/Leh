// The way from the game to driving together (together.ts). Only this little is there from the start: the keys O and U, the
// buttons at the top, and a hand for everything main.ts has to tell or ask. The rest is loaded when it is first wanted, and as
// long as nobody has joined, all of this does nothing. Where there is no room to join (address.ts) there is no door either.
import type * as THREE from 'three';
import type { Clock } from '../clock';
import type { Spot } from '../goal';
import type { Layout } from '../layout';
import { PHONE, worded } from '../quality';
import type { Ride } from '../ride';
import type { Sound } from '../sound';
import { icon, make } from '../touch';
import type { Walker } from '../walker';
import type { Together } from './together';

/** a place on the road to stand: s along it, and which way to face. far: whoever you came for isn't anywhere near the road */
export interface Berth { s: number; x: number; y: number; z: number; yaw: number; far?: boolean }

/** what it needs of the game (main.ts) */
export interface Host {
  L: Layout; scene: THREE.Scene; camera: THREE.PerspectiveCamera;
  readonly jeep: Ride; readonly walker: Walker; readonly day: Clock; readonly sound: Sound;
  /** where you are, in it or on foot */
  me: () => THREE.Vector3;
  landAt: (x: number, z: number) => number;
  /** how much lamps are needed, 0..1; what paint and glass reflect, and how much */
  night: () => number; sky: () => { tex: THREE.Texture | null; k: number };
  /** your lamps would be on if it were night; you are in camp; names may hang in the picture; nothing is being said */
  lamps: () => boolean; camping: () => boolean; names: () => boolean; quiet: () => boolean;
  say: (text: string, secs?: number) => void;
  /** may the sheet open now? */
  can: () => boolean;
  /** what has to be done before you can go anywhere at once, or null */
  why: () => string | null;
  go: (to: Spot) => void;
  /** you stand on the road and do nothing: where. And to stand somewhere else there */
  parked: () => { s: number } | null; park: (at: Berth) => void;
  /** have the shaders for this made */
  warm: (o: THREE.Object3D) => Promise<unknown>;
  /** the game waits, or goes on */
  onOpen: () => void; onClose: () => void;
}

export const PEOPLE = 'M9 11.500a3.500 3.500 0 1 0 0-7 3.500 3.500 0 0 0 0 7ZM2.500 20v-1.500c0-2.500 2.500-4 6.500-4s6.500 1.500 6.500 4V20M16 11.300a3.300 3.300 0 1 0-1-6.400M18 14.700c2.200.5 3.500 1.800 3.500 3.800V20';
const MIC = 'M12 3.500a2.700 2.700 0 0 0-2.700 2.700v5.300a2.700 2.700 0 0 0 5.400 0V6.200A2.700 2.700 0 0 0 12 3.500ZM6 11.500a6 6 0 0 0 12 0M12 17.500v3';

/** the drawing alone, as on the other buttons there */
const face = (d: string) => icon(d).firstElementChild!;

export class Door {
  private all: Together | null = null; private coming: Promise<void> | null = null;
  private live = false; private asked = new URLSearchParams(location.search).has('together') ? 1 : 0;
  private many = make('span', '', 'Together'); private open$: HTMLElement | null = null; private mic: HTMLElement;
  private shown = '';

  /** (made before all that listens for keys but the veil: while its sheet is open it gets them first) */
  constructor(private h: Host) {
    addEventListener('keydown', (e) => this.key(e), true);
    const screen = document.getElementById('screen')!, button = (name: string, words: string, ...inside: Node[]) => { const b = make('button', name, ...inside); b.title = words; b.setAttribute('aria-label', words); return b; };
    // (each gives up the focus, or Space and Enter would press it again)
    this.mic = button('do-mic', 'Microphone on or off (U)', face(MIC));
    this.mic.querySelector('svg')!.insertAdjacentHTML('beforeend', '<path class="cross" d="M4 4 20 20"/>');
    this.mic.addEventListener('click', () => { this.mic.blur(); void this.all?.mic(!this.all.voice.mic); });
    this.mic.hidden = true;
    if (!PHONE) { // (a phone has it in its menu: touchmenu.ts)
      this.open$ = button('do-together', 'Drive together (O)', face(PEOPLE), this.many);
      this.open$.addEventListener('click', () => { this.open$!.blur(); this.open(); });
      screen.prepend(this.open$);
    }
    screen.prepend(this.mic);
    // --- and in the list of keys
    const lists = document.querySelectorAll('#keys dl'), line = (list: Element | undefined, key: string, words: string) => list?.append(make('dt', '', make('kbd', '', key)), make('dd', '', words));
    line(lists[1], 'O', 'Drive together');
    line(lists[2], 'U', 'Microphone on or off');
  }

  /** its sheet is open: the game waits */
  get on() { return !!this.all?.panel.on; }
  /** what to say when somebody wants to move the sun, but shares it with the others (null: it is theirs) */
  get sun() { return this.h.day.shared ? worded('You share the sun with the others. Press O to have your own', 'You share the sun with the others. You can have your own: Menu, Drive together') : null; }
  /** the nearest vehicles of the others, and how they moved (upscale.ts) */
  get moving() { return this.all?.moving ?? []; }
  /** where the others are, for the maps */
  others() { return this.all?.here ? [...this.all.net.people.values()].filter((p) => p.known).map((p) => ({ x: p.where.x, z: p.where.z, name: p.name })) : []; }
  /** they themselves, in the scene */
  get group() { return this.all?.group ?? null; }

  open() {
    if (!this.live || !this.h.can()) return;
    if (this.all) return this.all.panel.open();
    if (this.coming) return;
    const slow = setTimeout(() => this.h.say('One moment…', 8), 400);
    this.coming = import('./together').then(({ Together }) => {
      this.all = new Together(this.h, () => this.show());
      if (this.h.can()) this.all.panel.open();
    }, (e) => { console.error(e); this.h.say('That could not be loaded. Are you online?', 4); }).finally(() => { clearTimeout(slow); this.coming = null; });
  }

  private key(e: KeyboardEvent) {
    if (this.on) return this.all!.panel.key(e);
    if (!this.live || e.repeat || e.ctrlKey || e.metaKey || e.altKey || !this.h.can()) return;
    if (e.code === 'KeyO') this.open(); else if (e.code === 'KeyU' && this.all?.here) void this.all.mic(!this.all.voice.mic);
  }

  /** the buttons as things are */
  private show() {
    const a = this.all!, now = `${a.here} ${a.net.people.size} ${a.voice.mic} ${a.voice.talking} ${a.net.mood}`;
    if (now === this.shown) return;
    this.shown = now;
    this.many.textContent = a.net.mood === 'in' ? `Together: ${a.net.people.size + 1}` : a.net.mood === 'again' ? 'Together: …' : 'Together';
    this.mic.hidden = !a.here;
    this.mic.classList.toggle('live', a.voice.mic);
    this.mic.classList.toggle('talks', a.voice.talking);
  }

  // --- what main.ts tells and asks

  /** the game goes on. acc: how much later it is now than where everything stands (s) */
  frame(dt: number, acc: number) {
    this.live = true;
    // (a friend's link, ?together=1: the sheet opens by itself a moment after the start)
    if (this.asked && this.h.can() && (this.asked += dt) > 2.5) { this.asked = 0; this.open(); }
    if (!this.all) return;
    this.all.frame(dt, acc);
    this.show();
  }
  /** the game waits. still: and so does what is in the picture */
  wait(dt: number, still = false) { this.all?.wait(dt, still); }
  /** the picture is about to be drawn */
  draw() { this.all?.draw(); }
  /** you drive something else, or in another colour */
  dressed() { this.all?.dressed(); }
  /** a circle on the ground: what of the others it runs into (foot: you, walking) */
  push(x: number, z: number, r: number, y: number, fn: (nx: number, nz: number, pen: number) => void, foot = false) { this.all?.push(x, z, r, y, fn, foot); }
  /** it is dark, and you come to this spot: where you stand, if it is one of the others you wanted to go to */
  beside(to: Spot) { return this.all?.beside(to) ?? null; }
}
