import * as THREE from 'three';
import './touch.css';

// Playing with your thumbs, on a phone or a tablet (PHONE in quality.ts; a computer never makes any of this). The left thumb
// steers: how far it slides is how far the wheel turns. The right one goes, and brakes or backs up. Above them are the few
// other keys a drive needs. On foot the left thumb walks and there are buttons to run and to sit down; in the photo mode it flies the camera.
// A finger anywhere else turns the view (camera.ts). Each finger is followed by itself, so that all of it works at the same
// time. What else a key would do just then is a button at the foot of the screen (Taps), and all the rest is in the menu
// (touchmenu.ts).

const { clamp } = THREE.MathUtils;

/** how far the thumb slides for all of the steering, as a part of the dial's width */
const REACH = 0.36;
/** the middle comes to where the thumb lands, but no further than this from the dial's own (part of its width) */
const SLACK = 0.14;
/** so near the middle it is straight (part of the reach) */
const DEAD = 0.07;
/** above 1: finer round the middle, for the small corrections on a straight road */
const CURVE = 1.45;
/** sliding from one pedal to the other: so far over the line between them (px) */
const OVER = 7;
/** walking: how far the thumb pushes for full speed, and so near the middle you stand (parts of the pad's width) */
const PUSH = 0.34, STAND = 0.05;
/** a screen narrower than this (px) is a phone's: too narrow to drive on when it is held upright */
const NARROW = 600;

export const make = (tag: string, name = '', ...inside: (Node | string)[]) => { const e = document.createElement(tag); if (name) e.className = name; e.append(...inside); return e; };
export const icon = (d: string) => { const i = make('i'); i.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${d}" /></svg>`; return i; };
const VIEW = 'M2 12s3.6-6.5 10-6.5S22 12 22 12s-3.6 6.5-10 6.5S2 12 2 12ZM12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6Z';
const ROAD = 'M8 3 4 21M16 3l4 18M12 4v2.5M12 10.5V14M12 18v2.5';
const HORN = 'M4 9.5v5h3.5L14 19V5L7.5 9.5ZM17.5 9a4.2 4.2 0 0 1 0 6M20 6.5a8 8 0 0 1 0 11';
const SEAT = 'M7 3.5V14h10M7 14v6.5M17 14v6.5';
const WHEEL = 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18ZM12 9.5a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5ZM3.4 10.6l6.2.8M20.6 10.6l-6.2.8M12 14.5V21';

/** the same as that key on a keyboard, with all that goes with it (main.ts) */
export const send = (code: string, ...types: string[]) => { for (const type of types.length ? types : ['keydown', 'keyup']) dispatchEvent(new KeyboardEvent(type, { code })); };

/** the browser's own window: on a phone the game lies in a frame in it (index.html), and the whole screen is asked for out there */
export const outer = (() => { try { if (parent !== window && 'haven' in parent) return parent as unknown as typeof globalThis; } catch { /* in someone else's page */ } return globalThis; })();
/** held upright, and too narrow to drive on like that */
export const upright = (w = globalThis) => w.innerHeight > w.innerWidth && w.innerWidth < NARROW;
/** the whole screen, where a phone gives it to a page (an iPhone doesn't: there the game can go on the home screen) */
export const fill = async () => {
  const page = outer.document;
  if (page.fullscreenElement) return;
  if (!page.fullscreenEnabled) throw new Error('no whole screen here');
  await page.documentElement.requestFullscreen({ navigationUI: 'hide' });
};
/** and that is held sideways, whichever way the phone is, where it lets a page do that */
export const lie = async () => {
  const way = outer.screen.orientation as (ScreenOrientation & { lock?: (to: string) => Promise<void> }) | undefined;
  if (!way?.lock) throw new Error('no turning here');
  await way.lock('landscape');
};

/** which of its controls are there: at the wheel, on foot, the photo mode's, or none */
export type Mode = '' | 'drive' | 'foot' | 'fly';

export interface TouchHooks {
  /** held upright while you drive: the game waits until it is turned (true), and goes on (false) */
  wait: (on: boolean) => void;
}

/** the finger stays with what it went down on. (A browser may refuse that: then it works all the same, only not when it slides off) */
const hold = (e: HTMLElement, ev: PointerEvent) => { try { e.setPointerCapture(ev.pointerId); } catch { /* (as said) */ } };

export class Touch {
  /** the wheel: 1 all the way to the left, -1 to the right */
  steer = 0;
  /** 1 go, -1 brake (and back, once it stands), 0 neither */
  go = 0;
  horn = false;
  /** on foot, and for the camera of the photo mode: how far the thumb pushes, ahead and to the left (together no more than 1) */
  ahead = 0;
  left = 0;
  run = false;
  /** 1 up, -1 down (the photo mode) */
  rise = 0;
  private box = document.getElementById('thumbs')!;
  private turn = make('div', '', make('span', '', 'Turn your phone sideways to drive'));
  private dial = make('div', 'dial', icon('M14.5 6 8.5 12l6 6'), icon('m9.5 6 6 6-6 6'));
  private knob = make('b');
  private brake = make('div', 'pedal brake', 'Brake');
  private gas = make('div', 'pedal gas', 'Go');
  private back!: HTMLElement;
  private seat!: HTMLElement;
  private pad = make('div', 'pad');
  private ball = make('b');
  private runs!: HTMLElement;
  /** the finger on the pad, and where its middle is now (px) */
  private stick: number | null = null;
  private heart = { x: 0, y: 0 };
  /** the finger on the wheel, and where its middle is now (px) */
  private thumb: number | null = null;
  private middle = 0;
  /** the fingers on the pedals, and which one each of them is on */
  private feet = new Map<number, 1 | -1>();
  private mode: Mode = '';
  private upright = false;
  private lost = false;
  private want = false;
  private sat = false;

  constructor(private hooks: TouchHooks) {
    this.dial.append(this.knob);
    const wheel = make('div', 'wheel', this.dial), pedals = make('div', 'pedals', this.brake, this.gas);
    this.back = this.button('Back on the road', icon(ROAD), () => { this.lost = false; send('KeyR'); }, true);
    const horn = this.button('Horn', icon(HORN), () => { this.horn = true; }, false, () => { this.horn = false; });
    // (the row of gears moves from the gauges to between their two buttons)
    const gears = make('div', 'gears', this.button('Lower gear', icon('m6 9.5 6 6 6-6'), () => send('KeyE')), document.getElementById('gears-row')!, this.button('Higher gear', icon('m6 14.5 6-6 6 6'), () => send('KeyQ')));
    const view = this.button('Change the view', icon(VIEW), () => send('KeyC'));
    // on foot: the pad, the way back to what you drive, and a button that is pressed once to run (the right thumb has to look about)
    this.pad.append(this.ball);
    const walk = make('div', 'walk', this.pad), home = this.button('Back to it', icon(WHEEL), () => send('KeyR'), true);
    home.classList.add('home');
    this.seat = this.button('Sit down', icon(SEAT), () => send('KeyC'), true);
    this.runs = this.button('Run', make('span', '', 'Run'), () => { this.run = !this.run; this.runs.classList.toggle('want', this.run); });
    // the photo mode: up and down
    const up = this.button('Higher', icon('M12 19V5m-6 6 6-6 6 6'), () => { this.rise = 1; }, false, () => { this.rise = 0; }), down = this.button('Lower', icon('M12 5v14m-6-6 6 6 6-6'), () => { this.rise = -1; }, false, () => { this.rise = 0; });
    for (const [e, for_] of [[view, 'drive'], [this.back, 'drive'], [horn, 'drive'], [wheel, 'drive'], [gears, 'drive'], [pedals, 'drive'], [home, 'foot'], [this.seat, 'foot'], [this.runs, 'foot run'], [walk, 'pads'], [up, 'fly'], [down, 'fly']] as const) e.classList.add(...`for-${for_}`.split(' '));
    this.box.append(make('div', 'left', make('div', 'few', view, this.back, horn, home, this.seat, up, down), wheel, walk), make('div', 'right', gears, pedals, this.runs));
    this.turn.id = 'upright';
    document.body.append(this.turn);
    document.getElementById('first')!.replaceChildren(make('span', '', 'Slide your left thumb to steer. Drag anywhere else to look around'));

    this.follow(wheel, (e) => {
      if (this.thumb !== null && !e.isPrimary) return; // (a second finger on it does nothing)
      const r = this.dial.getBoundingClientRect(), mid = r.left + r.width / 2;
      this.thumb = e.pointerId;
      this.middle = clamp(e.clientX, mid - r.width * SLACK, mid + r.width * SLACK);
      this.slide(e);
    }, (e) => { if (e.pointerId === this.thumb) this.slide(e); }, (e) => { if (e.pointerId === this.thumb) this.straight(); });
    this.follow(walk, (e) => {
      if (this.stick !== null && !e.isPrimary) return;
      const r = this.pad.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2;
      this.stick = e.pointerId;
      this.heart = { x: clamp(e.clientX, x - r.width * SLACK, x + r.width * SLACK), y: clamp(e.clientY, y - r.width * SLACK, y + r.width * SLACK) };
      this.push(e);
    }, (e) => { if (e.pointerId === this.stick) this.push(e); }, (e) => { if (e.pointerId === this.stick) this.stand(); });
    const foot = (e: PointerEvent) => {
      const a = this.brake.getBoundingClientRect(), b = this.gas.getBoundingClientRect(), line = (a.right + b.left) / 2, was = this.feet.get(e.pointerId);
      this.feet.set(e.pointerId, e.clientX < line - (was === 1 ? OVER : was === -1 ? -OVER : 0) ? -1 : 1);
      this.press();
    };
    this.follow(pedals, (e) => { if (e.isPrimary) this.feet.clear(); foot(e); }, (e) => { if (this.feet.has(e.pointerId)) foot(e); }, (e) => { if (this.feet.delete(e.pointerId)) this.press(); });
    for (const n of ['blur', 'pagehide']) addEventListener(n, () => this.let());
    // the whole screen by the button on the way (display.ts) is held sideways too; on the start screen that has its own (sideways.ts)
    outer.document.addEventListener('fullscreenchange', () => { if (outer.document.fullscreenElement && !document.body.classList.contains('menu')) lie().catch(() => {}); });
  }

  /** a finger goes down on it, moves (also off it) and goes away, or the phone takes it away */
  private follow(e: HTMLElement, down: (e: PointerEvent) => void, move: (e: PointerEvent) => void, up: (e: PointerEvent) => void) {
    e.addEventListener('pointerdown', (ev) => { ev.preventDefault(); hold(e, ev); down(ev); });
    e.addEventListener('pointermove', move);
    for (const n of ['pointerup', 'pointercancel', 'lostpointercapture'] as const) e.addEventListener(n, up);
    e.addEventListener('contextmenu', (ev) => ev.preventDefault());
  }

  /** late: only when the finger goes up again, and still on it (so that brushing past it does nothing) */
  private button(name: string, face: Node, act: () => void, late = false, end = () => {}) {
    const b = make('button', '', face);
    let by: number | null = null;
    b.setAttribute('aria-label', name);
    const up = (e: PointerEvent) => {
      if (e.pointerId !== by) return;
      by = null;
      b.classList.remove('on');
      end();
      if (!late || e.type !== 'pointerup') return;
      const r = b.getBoundingClientRect();
      if (e.clientX > r.left - 8 && e.clientX < r.right + 8 && e.clientY > r.top - 8 && e.clientY < r.bottom + 8) act();
    };
    this.follow(b, (e) => { if (by !== null && !e.isPrimary) return; by = e.pointerId; b.classList.add('on'); if (!late) act(); }, () => {}, up);
    this.ends.push(() => { by = null; b.classList.remove('on'); end(); });
    return b;
  }
  private ends: (() => void)[] = [];

  private slide(e: PointerEvent) {
    const r = this.dial.getBoundingClientRect(), reach = r.width * REACH, x = e.clientX;
    // (past the end of the steering the middle comes along, so turning back starts at once)
    this.middle = clamp(this.middle, x - reach, x + reach);
    const k = (x - this.middle) / reach, by = Math.max(0, Math.abs(k) - DEAD) / (1 - DEAD);
    this.steer = by === 0 ? 0 : -Math.sign(k) * by ** CURVE;
    const room = r.width / 2 - r.height * 0.42;
    this.knob.style.transform = `translateX(${clamp(x - r.left - r.width / 2, -room, room).toFixed(1)}px)`;
    this.dial.classList.add('on');
  }
  private straight() {
    this.thumb = null;
    this.steer = 0;
    this.knob.style.transform = '';
    this.dial.classList.remove('on');
  }

  /** the thumb on the pad (as on the wheel, past the end the middle comes along) */
  private push(e: PointerEvent) {
    const r = this.pad.getBoundingClientRect(), reach = r.width * PUSH, h = this.heart;
    let x = e.clientX - h.x, y = e.clientY - h.y, d = Math.hypot(x, y);
    if (d > reach) { h.x += x * (1 - reach / d); h.y += y * (1 - reach / d); x *= reach / d; y *= reach / d; d = reach; }
    const still = r.width * STAND, k = d <= still ? 0 : (d - still) / (reach - still) / d;
    this.ahead = k ? -y * k : 0;
    this.left = k ? -x * k : 0;
    this.ball.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)`;
    this.pad.classList.add('on');
  }
  /** (and the next time you walk before you run) */
  private stand() {
    this.stick = null;
    this.ahead = this.left = 0;
    this.run = false;
    this.runs.classList.remove('want');
    this.ball.style.transform = '';
    this.pad.classList.remove('on');
  }

  /** (with a finger on each of them it is the brake, as in a car) */
  private press() {
    const all = [...this.feet.values()];
    this.go = all.includes(-1) ? -1 : all.length ? 1 : 0;
    this.brake.classList.toggle('on', this.go < 0);
    this.gas.classList.toggle('on', this.go > 0);
  }

  /** every finger off everything */
  let() {
    this.straight();
    this.stand();
    this.feet.clear();
    this.press();
    for (const e of this.ends) e();
  }

  /** it goes nowhere: the way back on the road stays lit until it rolls again */
  stuck() { this.lost = true; }

  /** once a frame: which controls. down: what you drive lies on its side or its roof; sits: you sit (its button is lit, and gets you up) */
  show(mode: Mode, down = false, speed = 0, sits = false) {
    if (mode !== this.mode) {
      this.mode = mode;
      this.box.className = mode && `on ${mode}`;
      this.let();
    }
    if (speed > 2) this.lost = false;
    const want = mode === 'drive' && (down || this.lost);
    if (want !== this.want) this.back.classList.toggle('want', (this.want = want));
    if (sits !== this.sat) { this.seat.classList.toggle('want', (this.sat = sits)); this.seat.setAttribute('aria-label', sits ? 'Get up' : 'Sit down'); }
  }

  /** is it held upright? Then it asks for the other way. going: you are on your way */
  wait(going: boolean) {
    const now = going && upright();
    if (now !== this.upright) {
      this.upright = now;
      this.turn.classList.toggle('on', now);
      if (now) this.let();
      this.hooks.wait(now);
    }
    return now;
  }

  /** you set off: the whole screen, sideways, if the phone does that */
  whole() { fill().then(lie).catch(() => {}); }
}

/**
 * The line at the foot of the screen (hud.ts): what goes on, and a button for each thing that a key would do now. The key is
 * down for as long as the finger is, so what has to be held is held. (Its few elements are always the same ones, only their
 * words change: the finger stays on its button from one step of the wheel change to the next.)
 */
export class Taps {
  private says = make('span');
  private all = Array.from({ length: 4 }, () => ({ face: make('button'), code: '' }));
  private by: number | null = null;
  private held: { face: HTMLElement; code: string } | null = null;

  constructor(box: HTMLElement) {
    box.replaceChildren(this.says, ...this.all.map((b) => b.face));
    box.addEventListener('pointerdown', (e) => {
      const b = this.all.find((q) => q.face === e.target);
      if (!b || this.by !== null || !box.classList.contains('on')) return;
      e.preventDefault();
      hold(box, e);
      this.by = e.pointerId;
      this.held = { ...b };
      b.face.classList.add('on');
      send(b.code, 'keydown');
    });
    for (const n of ['pointerup', 'pointercancel', 'lostpointercapture'] as const) box.addEventListener(n, (e) => { if (e.pointerId === this.by) this.let(); });
    box.addEventListener('contextmenu', (e) => e.preventDefault());
    addEventListener('blur', () => this.let());
  }

  /** the words, each with its key ('': only words) */
  show(parts: [text: string, key: string][]) {
    const plain = parts.filter((p) => !p[1]), keyed = parts.filter((p) => p[1]);
    this.says.textContent = plain.map((p) => p[0]).join(' ');
    this.says.hidden = !plain.length;
    this.all.forEach((b, i) => {
      const [text, key] = keyed[i] ?? ['', ''];
      b.face.hidden = !key;
      b.face.textContent = text;
      b.code = key && `Key${key}`;
    });
  }

  private let() {
    const { held } = this;
    this.by = this.held = null;
    if (!held) return;
    held.face.classList.remove('on');
    send(held.code, 'keyup');
  }
}
