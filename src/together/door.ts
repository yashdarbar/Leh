// The way from the game to everybody else on the road (together.ts). Only this little is there from the start: the keys O and U,
// the buttons at the top, and a hand for everything main.ts has to tell or ask. The rest is loaded while the start screen shows,
// and takes you to the others as soon as you set off. Where there is no room (address.ts) there is no door either.
import type * as THREE from 'three';
import type { Camp } from '../camp';
import type { Flat } from '../flat';
import type { Other } from '../goal';
import type { Layout } from '../layout';
import type { Peak } from '../peaks';
import { PHONE } from '../quality';
import type { Ride } from '../ride';
import type { Sound } from '../sound';
import { icon, make } from '../touch';
import type { World } from '../vehicle';
import type { Walker } from '../walker';
import type { Together } from './together';

/** a place to stand, and which way to face. s: where on the roads it is, or what of them is nearest to it */
export interface Berth { s: number; x: number; y: number; z: number; yaw: number }
/** the same, by somebody you went to: how far from them it is, and whether they are behind you there */
export interface Beside extends Berth { far: number; behind: boolean }

/** what it needs of the game (main.ts) */
export interface Host {
  L: Layout; world: World; peaks: Peak[]; scene: THREE.Scene; camera: THREE.PerspectiveCamera;
  readonly jeep: Ride; readonly walker: Walker; readonly sound: Sound; readonly flat: Flat; readonly camp: Camp;
  /** where you are, in it or on foot */
  me: () => THREE.Vector3;
  landAt: (x: number, z: number) => number;
  /** clear away what is small there: stones and bushes, for a tent (Camp does the same for its own) */
  tidy: (x: number, z: number, r: number) => void;
  /** how much lamps are needed, 0..1; what paint and glass reflect, and how much */
  night: () => number; sky: () => { tex: THREE.Texture | null; k: number };
  /** your lamps would be on if it were night; names may hang in the picture; nothing is being said */
  lamps: () => boolean; names: () => boolean; quiet: () => boolean;
  say: (text: string, secs?: number) => void;
  /** all of the game is made, and on the screen */
  ready: () => boolean;
  /** may the sheet open now? */
  can: () => boolean;
  /** you have just set off, and the camera still swings round: where you are (else null). And to stand somewhere else then,
   *  before you have begun to drive */
  starting: () => { s: number } | null; park: (at: Berth) => void;
  /** what has to be done before you can go anywhere at once, or null; and go to one of them (jump.ts) */
  why: () => string | null; go: (to: Other) => void;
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
  private all: Together | null = null; private coming: Promise<void> | null = null; private opening = false;
  /** you have set off; it has been loaded by itself, or that went wrong; how long the start screen has been there (s) */
  private driving = false; private tried = false; private shownFor = 0;
  private live = false;
  private many = make('b'); private road = make('span'); private open$: HTMLElement | null = null; private mic: HTMLElement;
  private shown = '';

  /** (made before all that listens for keys but the veil: while its sheet is open it gets them first) */
  constructor(private h: Host) {
    addEventListener('keydown', (e) => this.key(e), true);
    const screen = document.getElementById('screen')!, button = (name: string, words: string, ...inside: Node[]) => { const b = make('button', name, ...inside); b.title = words; return b; };
    // (each gives up the focus, or Space and Enter would press it again)
    this.mic = button('do-mic', 'Microphone on or off (U)', face(MIC));
    this.mic.querySelector('svg')!.insertAdjacentHTML('beforeend', '<path class="cross" d="M4 4 20 20"/>');
    this.mic.addEventListener('click', () => { this.mic.blur(); void this.all?.mic(!this.all.voice.mic); });
    this.mic.hidden = true;
    if (!PHONE) { // (a phone has it in its menu: touchmenu.ts)
      this.open$ = button('do-together', 'Players and voice (O)', face(PEOPLE), make('i'), this.many, this.road);
      this.open$.addEventListener('click', () => { this.open$!.blur(); this.open(); });
      screen.prepend(this.open$);
    }
    screen.prepend(this.mic);
    // --- and in the list of keys
    const lists = document.querySelectorAll('#keys dl'), line = (list: Element | undefined, key: string, words: string) => list?.append(make('dt', '', make('kbd', '', key)), make('dd', '', words));
    line(lists[1], 'O', 'Players and voice');
    line(lists[2], 'U', 'Microphone on or off');
    this.show();
  }

  /** its sheet is open: the game waits */
  get on() { return !!this.all?.panel.on; }
  /** how many are on the road, you too, and what belongs to it: the number may have to do without the words */
  get words(): [string, string] {
    const a = this.all, n = a?.net.people.size ?? 0;
    if (a?.net.mood === 'in') return n ? [`${n + 1}`, 'on the road'] : ['', 'Only you on the road'];
    // (the first moment, or the line broke)
    const soon = a ? a.net.mood === 'again' || (a.net.mood === 'coming' && !a.net.why) : !this.tried || !!this.coming;
    return ['', soon ? 'Connecting…' : 'Driving alone'];
  }
  /** the nearest vehicles of the others, and how they moved (upscale.ts) */
  get moving() { return this.all?.moving ?? []; }
  /** who and where the others are, for the maps; one of them (null: no word of them); and are they gone for good, or has only the line broken? */
  others(): Other[] { return this.all?.others() ?? []; }
  other(id: number): Other | null { return this.all?.other(id) ?? null; }
  gone(id: number) { return this.all?.net.mood === 'in' && !this.all.net.people.has(id); }
  /** where to stand if you go to this one now, or null: there is no word of them */
  beside(id: number): Beside | null { return this.all?.beside(id) ?? null; }
  /** they themselves, in the scene */
  get group() { return this.all?.group ?? null; }

  open() {
    if (!this.live || !this.h.can()) return;
    if (this.all) return this.all.panel.open();
    if (this.opening) return;
    this.opening = true;
    const slow = setTimeout(() => this.h.say('One moment…', 8), 400);
    void this.load().then(() => { if (this.h.can()) this.all!.panel.open(); }, () => this.h.say('That could not be loaded. Are you online?', 4)).finally(() => { clearTimeout(slow); this.opening = false; });
  }

  private load() {
    return (this.coming ??= import('./together').then(({ Together }) => {
      this.all = new Together(this.h, () => this.show());
      if (this.driving) this.all.drive(); else this.all.look();
    }).catch((e) => { console.error(e); throw e; }).finally(() => { this.coming = null; this.show(); }));
  }

  /** you set off */
  drive() { this.driving = true; this.all?.drive(); }

  private key(e: KeyboardEvent) {
    if (this.on) return this.all!.panel.key(e);
    if (!this.live || e.repeat || e.ctrlKey || e.metaKey || e.altKey || !this.h.can()) return;
    if (e.code === 'KeyO') this.open(); else if (e.code === 'KeyU' && this.all?.here) void this.all.mic(!this.all.voice.mic);
  }

  /** the buttons as things are */
  private show() {
    const a = this.all, [many, road] = this.words, on = a?.net.mood === 'in', mic = !!a?.here && a.voice.can, now = `${many} ${road} ${on} ${mic} ${a?.voice.mic} ${a?.voice.talking}`;
    if (now === this.shown) return;
    this.shown = now;
    this.many.textContent = many; this.road.textContent = road;
    this.open$?.classList.toggle('on', on);
    this.mic.hidden = !mic;
    this.mic.classList.toggle('live', !!a?.voice.mic);
    this.mic.classList.toggle('talks', !!a?.voice.talking);
  }

  // --- what main.ts tells and asks

  /** the game goes on. acc: how much later it is now than where everything stands (s) */
  frame(dt: number, acc: number) {
    if (!this.live && !this.h.ready()) return;
    this.live = true;
    if (!this.all && !this.tried && ((this.shownFor += dt) > 0.5 || this.driving)) { this.tried = true; this.load().catch(() => {}); }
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
}
