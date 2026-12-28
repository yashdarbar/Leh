import type { ChaseCam } from './camera';

// The mouse and the screen. The game takes the mouse when you set off: the cursor goes away, so it can't leave the
// window, and moving the mouse turns the camera with no button held. Esc lets it go; a click in the game, or "Mouse
// look", takes it back. "Fullscreen" gives the game the whole screen. Browsers allow both only after a click or a key,
// and Esc always ends them; the game can't change either.

/** after Esc a browser won't give the mouse away again for a little more than a second (ms) */
const REST = 1400;

export class Display {
  /** something is open that needs the cursor (the logbook, the photo mode) */
  private held = false;
  /** the mouse is to be taken again when that closes */
  private back = false;
  /** when the mouse was last let go */
  private freed = -REST;
  /** the browser has been asked for the mouse and has not answered yet */
  private asked = false;
  private again = false;
  /** how it works has been said */
  private told = false;
  private fulls = [...document.querySelectorAll<HTMLButtonElement>('.do-full')];

  constructor(private canvas: HTMLCanvasElement, private chase: ChaseCam, private say: (text: string, secs?: number) => void) {
    // (each button gives up the focus, or Space and Enter would press it again while you drive)
    for (const b of document.querySelectorAll<HTMLButtonElement>('.do-look')) {
      b.hidden = !('requestPointerLock' in canvas); // (phones)
      b.addEventListener('click', () => { b.blur(); this.enter(); });
    }
    canvas.addEventListener('click', (e) => this.enter(e));
    for (const b of this.fulls) {
      b.hidden = !document.fullscreenEnabled;
      b.addEventListener('click', (e) => { e.stopPropagation(); b.blur(); this.fill(); }); // (on the start page it doesn't set off yet)
    }
    document.addEventListener('pointerlockchange', () => this.changed());
    document.addEventListener('pointerlockerror', () => this.refused());
    document.addEventListener('fullscreenchange', () => {
      for (const b of this.fulls) b.querySelector('span')!.textContent = document.fullscreenElement ? 'Leave fullscreen' : 'Fullscreen';
    });
  }

  /** the mouse is taken */
  get looking() { return document.pointerLockElement === this.canvas; }

  /** you set off, or click in the game: the mouse is the game's (a finger isn't: it goes on dragging) */
  enter(e?: Event) {
    if (this.looking || this.asked || !('requestPointerLock' in this.canvas) || (e as PointerEvent | undefined)?.pointerType === 'touch') return;
    this.take();
  }

  /** the cursor is needed for a while */
  hold() {
    this.held = true;
    this.back = this.looking;
    if (this.back) document.exitPointerLock();
  }
  /** and no longer */
  release() {
    this.held = false;
    if (!this.back) return;
    this.back = false;
    this.take();
  }

  private take(again = false) {
    if (this.held) { this.back = true; return; }
    this.asked = true;
    this.again = again;
    // (older browsers give back nothing here, and only send the event)
    Promise.resolve(this.canvas.requestPointerLock()).catch(() => this.refused());
  }

  private changed() {
    const on = this.looking;
    this.asked = false;
    this.chase.mouse(on);
    document.body.classList.toggle('looking', on);
    if (!on) this.freed = performance.now();
    else if (this.held) this.hold(); // (the logbook was quicker)
    else if (!this.told) { this.told = true; this.say('Move the mouse to look around. Esc lets it go, a click in the game takes it back', 6); }
  }

  /** too soon after Esc: once more when the browser is ready */
  private refused() {
    if (!this.asked) return;
    this.asked = false;
    const left = REST - (performance.now() - this.freed);
    if (left > 0 && !this.again) setTimeout(() => { if (!this.looking && !this.asked) this.take(true); }, left);
    else this.say('Click in the game, and the mouse looks around', 4);
  }

  private fill() {
    if (document.fullscreenElement) void document.exitFullscreen();
    // (the whole page, not only the picture: the gauges, the map and the logbook lie over it)
    else document.documentElement.requestFullscreen({ navigationUI: 'hide' }).catch(() => this.say('The browser would not go fullscreen. F11 may do it', 4));
  }
}
