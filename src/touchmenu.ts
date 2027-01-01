import { icon, make, send } from './touch';
import { ROOM } from './together/address';
import { PEOPLE } from './together/door';

// The menu of a phone or a tablet: all that a computer has a key for and a thumb needn't have at hand. A button beside the
// one for the whole screen opens it, and the game waits. Each of its tiles presses that key (main.ts knows what it does, and
// says so if it can't be done now). What takes you somewhere closes the menu first; what is only switched on or off doesn't.

/** how things stand, for the words on the tiles */
export interface MenuNow {
  /** what you drive, and whether you sit on it, not in it */
  word: string;
  open: boolean;
  /** you are in the one with a home in it: that is the tent */
  home: boolean;
  foot: boolean;
  /** the tent stands; and it is still the day there, so the time is yours to move */
  camp: boolean;
  day: boolean;
  /** a tyre is flat; you are at work on it */
  flat: boolean;
  wheel: boolean;
  watch: string;
  stopped: boolean;
  /** the sun is the same for all who drive together, so it isn't yours to move */
  shared: boolean;
  /** "Sound: 80%" */
  sound: string;
  /** flat tyres happen (null: not to this one) */
  flats: boolean | null;
  air: boolean;
}
export interface MenuHooks {
  /** may it open now? */
  can: () => boolean;
  now: () => MenuNow;
  /** the game waits, or goes on */
  onOpen: () => void;
  onClose: () => void;
}

interface Tile {
  face: string;
  code: string | ((n: MenuNow) => string);
  /** its name, and how it stands or what comes with it */
  words: (n: MenuNow) => [string, string?];
  /** it can't be done now */
  off?: (n: MenuNow) => boolean;
  /** the menu stays open */
  stays?: boolean;
}

const fixed = (n: MenuNow) => n.wheel || (n.camp && !n.day) || n.shared;
const TILES: Tile[] = [
  ...(ROOM ? [{ face: PEOPLE, code: 'KeyO', words: () => ['Drive together', 'With others, and talk'] } satisfies Tile] : []),
  { face: 'M9 4 3 6.5V20l6-2.500 6 2.500 6-2.500V4l-6 2.500ZM9 4v13.500M15 6.500V20', code: 'KeyG', words: () => ['Map', 'Go to any place'] },
  { face: 'M4 7.500h3.500L9 5h6l1.500 2.500H20A1.500 1.500 0 0 1 21.500 9v9A1.500 1.500 0 0 1 20 19.500H4A1.500 1.500 0 0 1 2.500 18V9A1.500 1.500 0 0 1 4 7.500ZM12 9.500a3.700 3.700 0 1 0 0 7.400 3.700 3.700 0 0 0 0-7.400Z', code: 'KeyK', words: () => ['Take a photo', 'The camera flies'] },
  { face: 'M12 6.500C10 5 7 4.500 3 4.500V18c4 0 7 .5 9 2 2-1.500 5-2 9-2V4.500c-4 0-7 .5-9 2ZM12 6.500V20', code: 'KeyL', words: () => ['Logbook', 'Places and photos'] },
  { face: 'M13 3.500a1.700 1.700 0 1 0 0 3.400 1.700 1.700 0 0 0 0-3.400ZM8 12l1.500-3 3-1 2 3.500 3 1M12 8.500 11 14l3 3 .5 4M11 14l-1.500 3.500L7 21', code: 'KeyX', off: (n) => n.camp, words: (n) => (n.foot ? [`Get back ${n.open ? 'on' : 'in'}`, `Stand beside the ${n.word}`] : [`Get ${n.open ? 'off' : 'out'}`, 'And walk']) },
  { face: 'M12 5 2.500 20h19ZM12 5l-1.500-2.300M12 5l1.500-2.300M12 11l-4.500 9h9Z', code: (n) => (n.camp ? 'KeyX' : 'KeyF'), off: (n) => n.wheel, words: (n) => (n.camp ? ['Pack up', 'The camp stands'] : n.flat && !n.foot ? ['Change the wheel', 'A tyre is flat'] : n.home ? ['Camp here', 'At any hour'] : ['Pitch the tent', 'At any hour']) },
  { face: 'M3 16.500v-4l2.500-1L8 7h7l3.500 4.500 2.500 1v4h-2M3 16.500h2M9 16.500h6M7 14.500a2 2 0 1 0 0 4 2 2 0 0 0 0-4ZM17 14.500a2 2 0 1 0 0 4 2 2 0 0 0 0-4Z', code: 'KeyJ', words: () => ['Change vehicle', 'Jeep, van, pickup, bike'] },
  { face: 'M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8ZM12 2.500V5M12 19v2.500M2.500 12H5M19 12h2.500M5.300 5.300 7 7M17 17l1.700 1.700M18.700 5.300 17 7M7 17l-1.700 1.700', code: 'KeyN', off: fixed, words: (n) => ['Next time of day', n.shared ? `${n.watch}, for all of you` : `Now ${n.watch}`] },
  { face: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18ZM12 7v5l3.500 2', code: 'KeyT', off: fixed, stays: true, words: (n) => (n.shared ? ['Stop the sun', 'Shared with the others'] : n.stopped ? ['Let the sun move', 'It stands still'] : ['Stop the sun', 'It moves by itself']) },
  { face: 'M12 3s6 6.500 6 11a6 6 0 0 1-12 0c0-4.500 6-11 6-11Z', code: 'KeyP', words: (n) => ['Next colour', `For the ${n.word}`] },
  { face: 'M12 3.500a8.500 8.500 0 1 0 0 17 8.500 8.500 0 0 0 0-17ZM12 8.500a3.500 3.500 0 1 0 0 7 3.500 3.500 0 0 0 0-7Z', code: 'KeyY', off: (n) => n.flats === null || n.wheel, stays: true, words: (n) => ['Flat tyres', n.flats === null ? 'Jeep and pickup only' : n.flats ? 'On' : 'Off'] },
  { face: 'M3 18h18M5.500 14.500 10 8l3 4 2-2.500 3.500 5M17 4.500a1.800 1.800 0 1 0 0 3.600 1.800 1.800 0 0 0 0-3.600Z', code: 'KeyV', stays: true, words: (n) => ['Clear air at Pangong', n.air ? 'On' : 'Off'] },
];

export class TouchMenu {
  on = false;
  private box = make('div');
  private sheet: HTMLElement;
  private tiles = TILES.map((t) => ({ ...t, name: make('b'), sub: make('small'), el: make('button') as HTMLButtonElement }));
  private loud = make('b');

  constructor(private h: MenuHooks) {
    const { box } = this;
    box.id = 'phone-menu'; // ("menu" on the page itself means the start screen)
    box.setAttribute('role', 'dialog');
    box.setAttribute('aria-label', 'Menu');
    for (const t of this.tiles) {
      t.el.append(icon(t.face), make('span', '', t.name, t.sub));
      t.el.addEventListener('click', () => this.press(t));
    }
    // (quieter, on or off, louder: three in the place of one)
    const part = (name: string, face: Node, code: string) => { const b = make('button', '', face); b.setAttribute('aria-label', name); b.addEventListener('click', () => { send(code); this.say(); }); return b; };
    const sound = make('div', 'sound', part('Quieter', icon('M6 12h12'), 'Minus'), part('Sound on or off', this.loud, 'KeyM'), part('Louder', icon('M6 12h12M12 6v12'), 'Equal'));
    const shut = make('button', 'shut', 'Close');
    shut.addEventListener('click', () => this.close());
    this.sheet = make('div', 'sheet', shut, make('h2', '', 'Menu'), make('div', 'tiles', ...this.tiles.map((t) => t.el), sound));
    box.append(this.sheet);
    // (a finger beside it shuts it, and none of them reaches the game)
    for (const n of ['pointerdown', 'pointermove', 'pointerup', 'click']) box.addEventListener(n, (e) => { e.stopPropagation(); if (n === 'click' && e.target === box) this.close(); });
    addEventListener('keydown', (e) => { if (this.on && e.code === 'Escape') this.close(); });
    document.body.append(box);
    const open = make('button', 'do-menu', icon('M4 7h16M4 12h16M4 17h16'));
    open.setAttribute('aria-label', 'Menu');
    open.addEventListener('click', () => this.open());
    document.getElementById('screen')!.append(open);
  }

  private say() {
    const n = this.h.now();
    for (const t of this.tiles) {
      const [name, sub = ''] = t.words(n);
      t.name.textContent = name;
      t.sub.textContent = sub;
      t.el.disabled = !!t.off?.(n);
    }
    this.loud.textContent = n.sound;
  }

  private press(t: Tile) {
    const code = typeof t.code === 'string' ? t.code : t.code(this.h.now());
    if (!t.stays) this.close();
    send(code);
    if (t.stays) this.say();
  }

  open() {
    if (this.on || !this.h.can()) return;
    this.on = true;
    this.say();
    this.box.classList.add('on');
    this.sheet.scrollTop = 0;
    this.h.onOpen();
  }

  close() {
    if (!this.on) return;
    this.on = false;
    this.box.classList.remove('on');
    this.h.onClose();
  }
}
