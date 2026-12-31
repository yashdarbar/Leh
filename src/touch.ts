import * as THREE from 'three';
import './touch.css';

// Driving with your thumbs, on a phone or a tablet (PHONE in quality.ts; a computer never makes any of this). The left thumb
// steers: how far it slides is how far the wheel turns. The right one goes, and brakes or backs up. Above them are the few
// other keys a drive needs. A finger anywhere else turns the view (camera.ts). Each finger is followed by itself, so that
// all of it works at the same time.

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
/** a screen narrower than this (px) is a phone's: too narrow to drive on when it is held upright */
const NARROW = 600;

const make = (tag: string, name = '', ...inside: (Node | string)[]) => { const e = document.createElement(tag); if (name) e.className = name; e.append(...inside); return e; };
const icon = (d: string) => { const i = make('i'); i.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${d}" /></svg>`; return i; };
const VIEW = 'M2 12s3.6-6.5 10-6.5S22 12 22 12s-3.6 6.5-10 6.5S2 12 2 12ZM12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6Z';
const ROAD = 'M8 3 4 21M16 3l4 18M12 4v2.5M12 10.5V14M12 18v2.5';
const HORN = 'M4 9.5v5h3.5L14 19V5L7.5 9.5ZM17.5 9a4.2 4.2 0 0 1 0 6M20 6.5a8 8 0 0 1 0 11';

export interface TouchHooks {
  /** held upright while you drive: the game waits until it is turned (true), and goes on (false) */
  wait: (on: boolean) => void;
}

export class Touch {
  /** the wheel: 1 all the way to the left, -1 to the right */
  steer = 0;
  /** 1 go, -1 brake (and back, once it stands), 0 neither */
  go = 0;
  horn = false;
  private box = document.getElementById('thumbs')!;
  private turn = make('div', '', make('span', '', 'Turn your phone sideways to drive'));
  private dial = make('div', 'dial', icon('M14.5 6 8.5 12l6 6'), icon('m9.5 6 6 6-6 6'));
  private knob = make('b');
  private brake = make('div', 'pedal brake', 'Brake');
  private gas = make('div', 'pedal gas', 'Go');
  private back!: HTMLElement;
  /** the finger on the wheel, and where its middle is now (px) */
  private thumb: number | null = null;
  private middle = 0;
  /** the fingers on the pedals, and which one each of them is on */
  private feet = new Map<number, 1 | -1>();
  private on = false;
  private upright = false;
  private lost = false;
  private want = false;

  constructor(private hooks: TouchHooks) {
    this.dial.append(this.knob);
    const wheel = make('div', 'wheel', this.dial), pedals = make('div', 'pedals', this.brake, this.gas);
    this.back = this.button('Back on the road', icon(ROAD), () => { this.lost = false; this.key('KeyR'); }, true);
    const horn = this.button('Horn', icon(HORN), () => { this.horn = true; }, false, () => { this.horn = false; });
    // (the row of gears moves from the gauges to between their two buttons)
    const gears = make('div', 'gears', this.button('Lower gear', icon('m6 9.5 6 6 6-6'), () => this.key('KeyE')), document.getElementById('gears-row')!, this.button('Higher gear', icon('m6 14.5 6-6 6 6'), () => this.key('KeyQ')));
    this.box.append(make('div', 'left', make('div', 'few', this.button('Change the view', icon(VIEW), () => this.key('KeyC')), this.back, horn), wheel), make('div', 'right', gears, pedals));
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
    const foot = (e: PointerEvent) => {
      const a = this.brake.getBoundingClientRect(), b = this.gas.getBoundingClientRect(), line = (a.right + b.left) / 2, was = this.feet.get(e.pointerId);
      this.feet.set(e.pointerId, e.clientX < line - (was === 1 ? OVER : was === -1 ? -OVER : 0) ? -1 : 1);
      this.press();
    };
    this.follow(pedals, (e) => { if (e.isPrimary) this.feet.clear(); foot(e); }, (e) => { if (this.feet.has(e.pointerId)) foot(e); }, (e) => { if (this.feet.delete(e.pointerId)) this.press(); });
    for (const n of ['blur', 'pagehide']) addEventListener(n, () => this.let());
    // the whole screen (display.ts, or whole()) is held sideways, where the phone lets a page do that
    document.addEventListener('fullscreenchange', () => {
      const way = screen.orientation as ScreenOrientation & { lock?: (to: string) => Promise<void> };
      if (document.fullscreenElement && way?.lock) way.lock('landscape').catch(() => {});
    });
  }

  /** a finger goes down on it, moves (also off it) and goes away, or the phone takes it away */
  private follow(e: HTMLElement, down: (e: PointerEvent) => void, move: (e: PointerEvent) => void, up: (e: PointerEvent) => void) {
    e.addEventListener('pointerdown', (ev) => { ev.preventDefault(); e.setPointerCapture(ev.pointerId); down(ev); });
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

  /** the same as that key on a keyboard, with all that goes with it (main.ts) */
  private key(code: string) {
    for (const type of ['keydown', 'keyup']) dispatchEvent(new KeyboardEvent(type, { code }));
  }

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
    this.feet.clear();
    this.press();
    for (const e of this.ends) e();
  }

  /** it goes nowhere: the way back on the road stays lit until it rolls again */
  stuck() { this.lost = true; }

  /** once a frame. on: you are at the wheel; down: it lies on its side or its roof */
  show(on: boolean, down = false, speed = 0) {
    if (on !== this.on) {
      this.on = on;
      this.box.classList.toggle('on', on);
      if (!on) this.let();
    }
    if (speed > 2) this.lost = false;
    const want = on && (down || this.lost);
    if (want !== this.want) this.back.classList.toggle('want', (this.want = want));
  }

  /** is it held upright? Then it asks for the other way. going: you are on your way */
  wait(going: boolean) {
    const now = going && innerHeight > innerWidth && innerWidth < NARROW;
    if (now !== this.upright) {
      this.upright = now;
      this.turn.classList.toggle('on', now);
      if (now) this.let();
      this.hooks.wait(now);
    }
    return now;
  }

  /** the whole screen, where a phone gives it to a page (an iPhone doesn't: there the game can go on the home screen) */
  whole() {
    if (document.fullscreenEnabled && !document.fullscreenElement) document.documentElement.requestFullscreen({ navigationUI: 'hide' }).catch(() => {});
  }
}
