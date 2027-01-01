// When the picture can't go on. A phone takes the graphics card away from a page when it runs short of memory, or while you are
// in another app; everything that was on it is gone then, and the canvas stays white. So the page says what is the matter, and
// begins again by itself.

const KEY = 'jullay.lost';

/** over everything else; button: what it says on it, if only you can go on from here */
function tell(text: string, button = '') {
  document.getElementById('lost')?.remove();
  const box = document.createElement('div'), line = document.createElement('p');
  box.id = 'lost';
  box.setAttribute('role', 'alert');
  box.style.cssText = 'position:fixed;inset:0;z-index:99;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:18px;padding:24px;text-align:center;background:#0b1220;color:#f4ecdc;font-size:17px;line-height:1.5';
  line.style.cssText = 'margin:0;max-width:30em';
  line.textContent = text;
  box.append(line);
  if (button) {
    const b = document.createElement('button');
    b.textContent = button;
    b.style.cssText = 'font:inherit;padding:12px 26px;border:0;border-radius:999px;background:#e9b65c;color:#1b1408;cursor:pointer';
    b.addEventListener('click', () => location.reload());
    box.append(b);
  }
  document.body.append(box);
}

/** there is no way on */
export const stuck = (why: 'card' | 'start') => tell(why === 'card' ? 'This browser can’t draw the game: it needs WebGL 2. Try a newer browser, or another one.'
  : 'The game could not be loaded.', why === 'card' ? '' : 'Try again');

/** begin again when the graphics card is lost */
export function mind(canvas: HTMLCanvasElement) {
  canvas.addEventListener('webglcontextlost', (e) => {
    e.preventDefault();
    let last = 0;
    try { last = Number(sessionStorage.getItem(KEY)) || 0; } catch { /* (no memory in a private window) */ }
    // (twice running: it won't go better by itself, and a page that starts over and over is worse than one that stands)
    if (Date.now() - last < 120000) return tell('The phone or browser has run short of graphics memory. Closing other tabs and apps helps.', 'Try again');
    tell('The picture was lost. Starting again…');
    const again = () => {
      if (document.hidden) return; // (in another app: once you are back)
      document.removeEventListener('visibilitychange', again);
      try { sessionStorage.setItem(KEY, String(Date.now())); } catch { /* */ }
      location.reload();
    };
    document.addEventListener('visibilitychange', again);
    again();
  });
}
