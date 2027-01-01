// The world is made in one go of many seconds. A page that works that long without a stop can't draw, turn with the phone or
// hear a finger, and looks dead. So the long work stops for a moment every so often, and lets the browser do what is waiting.

/** how long it goes on without a stop (ms): at 60 pictures a second no more than one is missed */
const SPELL = 20;

const waiting: (() => void)[] = [];
/** (opened when it is first needed: an open one keeps the build of the site, which loads this file too, from ever ending) */
let door: MessagePort | null = null;
function open() {
  const { port1, port2 } = new MessageChannel();
  port1.onmessage = () => waiting.shift()?.();
  return port2;
}
/** (not the next picture, which never comes in a tab nobody looks at; and not a timer, which comes 4 ms late each time) */
const turn = () => new Promise<void>((go) => { waiting.push(go); (door ??= open()).postMessage(0); });

let since = 0;
/** a stop, if it has worked for long enough since the last one: `if (late()) await breath();` inside a loop, or just `await breath()` */
export const late = () => performance.now() - since > SPELL;
export async function breath() {
  if (!late()) return;
  await turn();
  since = performance.now();
}

/** a stop until the browser has shown a picture: it has caught up then, the graphics card too. (In a tab nobody looks at there are
 *  none, so a tenth of a second at the most) */
export async function shown() {
  await new Promise<void>((go) => { const late = setTimeout(go, 100); requestAnimationFrame(() => { clearTimeout(late); go(); }); });
  await turn();
  since = performance.now();
}

/** work that may stop at every `yield` */
export type Steps<T = void> = Generator<void, T>;
/** do it bit by bit, with a stop whenever it has gone on for long enough */
export async function gently<T>(work: Steps<T>): Promise<T> {
  for (;;) {
    const r = work.next();
    if (r.done) return r.value;
    if (late()) await breath();
  }
}
/** do it in one go */
export function atOnce<T>(work: Steps<T>): T {
  for (;;) { const r = work.next(); if (r.done) return r.value; }
}
