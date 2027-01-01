// Choosing what to drive: the tiles on the start screen, and the same ones when you stop and press J. Only the vehicle
// you pick is made (and, but for the jeep, only then is its code fetched); the ones you have driven are kept, so going
// back to one takes no time. The game remembers the last one. A new vehicle is a Ride (ride.ts) and a line in RIDES.
import { Jeep } from './jeep';
import type { Ride } from './ride';
import { gently } from './breath';

const $ = (id: string) => document.getElementById(id)!;
const KEPT = 'jullay.vehicle';
const nextFrame = () => new Promise((r) => requestAnimationFrame(() => setTimeout(r, 0)));

const wheel = (x: number, y: number, r: number, rim: number) => {
  const ring = (q: number) => `M${x - q} ${y}a${q} ${q} 0 1 0 ${2 * q} 0a${q} ${q} 0 1 0 ${-2 * q} 0Z`;
  return ring(r) + ring(rim);
};

export interface Choice {
  id: string;
  name: string;
  note: string;
  /** seen from the side, its nose to the right: the picture's width and height, and what is drawn in it (each piece's holes by the even-odd rule) */
  shape: [number, number, string[]];
  /** (`get` has it built, a little at a time.) null: not built yet */
  make: (() => Promise<Ride>) | null;
}

export const RIDES: Choice[] = [
  {
    id: 'jeep', name: 'Jeep', note: 'Goes anywhere', make: async () => new Jeep(true),
    shape: [100, 52, [
      'M9 42V13Q9 10 12 10H54Q56 10 57 12L63 24L85 26Q89 27 89 31V37H93V42H84A11 11 0 0 0 62 42H36A11 11 0 0 0 14 42Z M14 14H31V23H14Z M35 14H53L57.500 23H35Z',
      'M12 6H52V8H12Z M17 2H33V6H17Z M36 3.500H46V6H36Z', 'M3 18Q3 16 5 16H7V34H5Q3 34 3 32Z', wheel(25, 42, 8.5, 3), wheel(73, 42, 8.5, 3)]],
  },
  {
    id: 'motorcycle', name: 'Motorcycle', note: 'Light and quick', make: async () => new (await import('./motorcycle')).Motorcycle(true),
    shape: [100, 58, [
      wheel(19, 43, 13, 9.5), wheel(81, 42, 14, 10.5), wheel(19, 43, 3, 1), wheel(81, 42, 3, 1),
      'M79.500 42L64 11L67 9.500L82.500 41Z', 'M42 25Q45 15 55 15L65 17L68 25L58 31L44 30Z', 'M43 29L38 24L13 21Q9 21 10 24L24 28L41 32Z',
      'M40 32H58L62 44Q62 47 59 47H43Q40 47 40 44Z', 'M19 41L41 40V44L19 45Z', 'M67 24L58 47L55 46L64 24Z', 'M66 16L73 16L74 23L68 24Z', 'M67 12L73 3L75.500 4L71 14Z', 'M56 8L68 9.500V12L56 10.500Z',
      'M71 24L92 27L90 29.500L72 27Z', 'M8 25H25V37H11Z', 'M42 42L24 37L25 34L43 38Z']],
  },
  {
    id: 'van', name: 'Camper van', note: 'Sleep inside', make: async () => new (await import('./van')).Van(true),
    shape: [120, 60, [
      'M5 50V16Q5 11 10 11H84Q89 11 91.500 15L101 31L112 34.500Q115 36 115 40V50H106A10 10 0 0 0 86 50H37A10 10 0 0 0 17 50Z M11 17H30V29H11Z M34 17H53V29H34Z M57 17H75V29H57Z M79 17H87L95 31H79Z',
      'M14 9L18 4H66L70 9Z', wheel(27, 50, 8, 3), wheel(96, 50, 8, 3)]],
  },
  {
    id: 'pickup', name: 'Pickup', note: 'Long and steady', make: async () => new (await import('./pickup')).Pickup(true),
    shape: [120, 48, [
      'M5 38V20H44L49 8Q50 6 53 6H72Q74 6 75 7L85 20L108 22Q113 23 113 28V33H115V38H104A11 11 0 0 0 82 38H38A11 11 0 0 0 16 38Z M51.500 10H62V19H48Z M66 10H72L79 19H66Z',
      'M10 18V12H26V18Z M28 18V14.500H38V18Z', wheel(27, 38, 8.5, 3), wheel(93, 38, 8.5, 3)]],
  },
];

interface Host {
  /** why it cannot be changed now: something to tell the driver, or '' to say nothing. null: it can */
  why: () => string | null;
  /** drive this one from now on */
  take: (ride: Ride) => void;
  /** it is made, but not in the world yet: its shaders */
  dress: (ride: Ride) => Promise<void>;
  say: (text: string) => void;
  onOpen: () => void;
  onClose: () => void;
}

export class Garage {
  /** the choice is open over the drive, and the game waits */
  on = false;
  /** the one being made ready (nothing else may happen till it is) */
  waiting = '';
  /** what you drive; '' until the first one is made */
  private now = '';
  private made = new Map<string, Ride>();
  private tiles: { c: Choice; b: HTMLButtonElement; note: HTMLElement; panel: boolean }[] = [];
  private box = $('garage');

  constructor(private o: Host) {
    // (first in line, and nobody else hears a key while it is open)
    addEventListener('keydown', (e) => this.key(e), true);
    for (const n of ['pointerdown', 'pointermove', 'pointerup', 'click', 'wheel']) this.box.addEventListener(n, (e) => { e.stopPropagation(); if (n === 'click' && e.target === this.box) this.close(); });
    $('garage-close').addEventListener('click', () => this.close());
    this.lay($('start-rides'), false);
    this.lay($('garage-rides'), true);
  }

  /** what you drove last (or ?vehicle=motorcycle); the jeep, if that is not to be had */
  async first(): Promise<Ride> {
    const want = new URLSearchParams(location.search).get('vehicle') ?? localStorage.getItem(KEPT);
    const c = RIDES.find((r) => r.id === want && r.make) ?? RIDES[0];
    const ride = await this.get(c).catch(() => this.get(RIDES[0]));
    this.now = ride.kind.id;
    this.show();
    return ride;
  }

  private async get(c: Choice) {
    const kept = this.made.get(c.id);
    if (kept) return kept;
    const ride = await c.make!();
    await gently(ride.build());
    this.made.set(c.id, ride);
    return ride;
  }

  private lay(row: HTMLElement, panel: boolean) {
    for (const c of RIDES) {
      const b = document.createElement('button'), pic = document.createElement('i'), name = document.createElement('b'), note = document.createElement('span');
      const [w, h, d] = c.shape;
      pic.innerHTML = `<svg viewBox="0 0 ${w} ${h}" preserveAspectRatio="xMidYMax" aria-hidden="true">${d.map((p) => `<path d="${p}"/>`).join('')}</svg>`;
      name.textContent = c.name;
      b.append(pic, name, note);
      b.disabled = !c.make;
      b.addEventListener('click', () => this.pick(c));
      row.append(b);
      this.tiles.push({ c, b, note, panel });
    }
  }

  private show() {
    for (const { c, b, note } of this.tiles) {
      b.classList.toggle('now', c.id === this.now);
      b.setAttribute('aria-pressed', String(c.id === this.now));
      note.textContent = !c.make ? 'Not built yet' : c.id === this.waiting ? 'Getting it ready…' : c.note;
    }
  }

  /** the one beside it (the arrows on the start screen) */
  next(by: number) {
    const row = RIDES.filter((c) => c.make), i = row.findIndex((c) => c.id === this.now);
    return this.pick(row[(i + by + row.length) % row.length]);
  }

  private async pick(c: Choice) {
    if (!c.make || !this.now || this.waiting) return;
    if (c.id === this.now) { if (this.on) this.close(); else this.blur(); return; }
    this.waiting = c.id;
    this.show();
    await nextFrame();
    let ride: Ride | null = null;
    try {
      ride = await this.get(c);
      await this.o.dress(ride);
      this.o.take(ride);
      this.now = c.id;
      localStorage.setItem(KEPT, c.id);
    } catch (e) {
      console.error(e);
      this.o.say(`The ${c.name.toLowerCase()} could not be loaded. Try again`);
    }
    this.show();
    // (its first picture takes a moment: that passes behind the tiles, not on the road)
    await nextFrame();
    await nextFrame();
    this.waiting = '';
    this.show();
    if (this.on) this.close(); else this.blur();
  }

  // --- opening, closing, keys -----------------------------------------------------
  private key(e: KeyboardEvent) {
    if (!this.now || e.ctrlKey || e.metaKey || e.altKey) return;
    if (!this.on) {
      if (e.code !== 'KeyJ' || e.repeat) return;
      const why = this.o.why();
      if (why) this.o.say(why);
      if (why !== null) return;
      e.stopImmediatePropagation();
      this.open();
      return;
    }
    e.stopImmediatePropagation();
    const step = e.code === 'ArrowRight' || e.code === 'KeyD' ? 1 : e.code === 'ArrowLeft' || e.code === 'KeyA' ? -1 : 0;
    if (e.code === 'KeyJ' || e.code === 'Escape') { if (!e.repeat) this.close(); }
    else if (step) { e.preventDefault(); this.step(step); }
  }

  /** along the tiles with the keys; Enter picks (the browser presses the button) */
  private step(by: number) {
    const row = this.tiles.filter((t) => t.panel && t.c.make), i = row.findIndex((t) => t.b === document.activeElement);
    row[i < 0 ? 0 : (i + by + row.length) % row.length].b.focus();
  }

  private open() {
    this.on = true;
    this.o.onOpen();
    this.box.classList.add('on');
    this.tiles.find((t) => t.panel && t.c.id === this.now)?.b.focus();
  }

  private close() {
    if (!this.on || this.waiting) return;
    this.on = false;
    this.box.classList.remove('on');
    this.blur(); // (or Space would press the tile again while you drive)
    this.o.onClose();
  }

  private blur() { (document.activeElement as HTMLElement | null)?.blur(); }
}
