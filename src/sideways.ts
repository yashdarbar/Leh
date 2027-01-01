import { fill, icon, lie, make, outer, upright } from './touch';

// The start screen on a phone (PHONE in quality.ts). Haven is played sideways and on the whole screen, and whoever opens it
// can't know that. So it says so under the name, with a button for each. Where the browser lets a page do it, the button does
// it; where not, it says how to do it by hand. What is done gets a tick, and once both are, all of this goes away. It is there
// from the first moment, while the land is still being made. (As a rule the page lies sideways by itself on an upright phone,
// index.html; then there is only the whole screen left to ask for, and with that the phone's own picture turns as well. The words
// are then at the top in the middle, and the button is in the right upper corner: touch.css.)

const TURN = 'M4.5 12h15a1.5 1.5 0 0 1 1.5 1.5v6a1.5 1.5 0 0 1-1.5 1.5h-15A1.5 1.5 0 0 1 3 19.5v-6A1.5 1.5 0 0 1 4.5 12ZM6 8.5a7 7 0 0 1 11-3.2M17.5 2v3.8h-3.8';
const FULL = 'M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5', TICK = 'm5 12.5 4.5 4.5L19 7.5';
/** what to do by hand, where a page can't */
const HAND = 'Turn the phone on its side. If the picture stays upright, switch off the rotation lock';
const SHARE = 'Tap Share, then “Add to Home Screen”, and open Haven from there', BARS = 'This browser keeps its bars. Another one may let them go', AGAIN = 'That did not work. Tap it once more';

/** opened from the phone's own home screen: then there are no bars */
const alone = () => (outer.navigator as { standalone?: boolean }).standalone === true || outer.matchMedia('(display-mode: standalone), (display-mode: fullscreen)').matches;

export function sideways() {
  const button = (name: string, face: string, act: () => void) => {
    const b = make('button', '', icon(face), icon(TICK), make('span', '', name));
    b.addEventListener('click', act);
    return b;
  };
  const note = make('span'), under = make('div', 'note', note);
  under.setAttribute('role', 'status');
  let gone = 0;
  /** a few words under the buttons, for as long as it takes to read them */
  const tell = (words = '') => { note.textContent = words; clearTimeout(gone); if (words) gone = window.setTimeout(tell, 10000); };
  // (turning it by itself is allowed only on the whole screen: then one tap does both)
  const turn = button('Turn sideways', TURN, () => { fill().then(lie).catch(() => tell(HAND)); });
  const full = button('Full screen', FULL, () => { fill().then(() => { if (lying()) lie().catch(() => {}); }).catch(() => tell(outer.document.fullscreenEnabled ? AGAIN : 'standalone' in navigator ? SHARE : BARS)); });
  /** the page lies on its side, and the phone doesn't yet */
  const lying = () => outer !== globalThis && upright(outer);
  const says = make('div', 'says', outer === globalThis ? 'Best sideways, on the full screen' : 'Haven is played sideways');
  const box = make('div', '', says, make('div', 'two', turn, full), under);
  box.id = 'hold';
  document.querySelector('#start header')!.append(box);

  let was = '';
  const look = () => {
    const done = [!upright(), !!outer.document.fullscreenElement || alone()], flat = lying(), now = [...done, flat].join();
    if (now === was) return;
    was = now;
    tell();
    [turn, full].forEach((b, i) => { b.classList.toggle('done', done[i]); b.setAttribute('aria-pressed', String(done[i])); });
    box.classList.toggle('lying', flat);
    box.classList.toggle('on', !done[0] || !done[1] || flat);
  };
  addEventListener('resize', look);
  if (outer !== globalThis) outer.addEventListener('resize', look);
  outer.document.addEventListener('fullscreenchange', look);
  look();
}
