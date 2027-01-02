// "Players and voice" (O, the button at the top, or the phone's menu): your name, your microphone on or off, the other players'
// voices on or off, and who is there, each with a button to go to them and one to mute them. That is all there is to it. The game
// waits while it is open, as it does for the map.
import { make } from '../touch';
import { HIDES } from './address';
import type { Net } from './net';
import type { Person } from './person';
import type { Voice } from './voice';

/** what somebody drives, in words */
export const RIDES: Record<string, string> = { jeep: 'Jeep', motorcycle: 'Motorcycle', van: 'Camper van', pickup: 'Pickup' };
/** a name is no longer than this (the room cuts it too) */
const LONGEST = 16;

/** what the sheet needs of the game (together.ts) */
export interface Deal {
  net: Net; voice: Voice;
  /** the name you wrote ('': none), what you are called without one, and what the others see now; and to write another */
  name: string; traveller: string; called: string;
  call: (name: string) => void;
  mic: (on: boolean) => void; hear: (on: boolean) => void;
  /** how far somebody is, in words; and go to them (tells why not, or null) */
  way: (p: Person) => string; go: (p: Person) => string | null;
  onOpen: () => void; onClose: () => void;
}

interface Row { li: HTMLElement; name: HTMLElement; sub: HTMLElement; mute: HTMLButtonElement }
const put = (e: HTMLElement, t: string) => { if (e.textContent !== t) e.textContent = t; };
const button = (text: string, name: string, click: () => void) => { const b = make('button', name, text) as HTMLButtonElement; b.type = 'button'; b.addEventListener('click', click); return b; };

export class Panel {
  on = false;
  private box = make('div');
  private shut = button('Close', 'shut', () => this.close());
  private says = make('p'); private bad = make('p', 'bad');
  private field = make('input') as HTMLInputElement;
  private mic = this.tick('Your microphone', 'U', (on) => this.o.mic(on));
  private hear = this.tick('Other players’ voices', '', (on) => this.o.hear(on));
  private list = make('ul', 'who');
  private note = make('p', 'note');
  private rows = new Map<number, Row>();
  private beat: ReturnType<typeof setInterval> | undefined;

  constructor(private o: Deal) {
    const { box, field } = this;
    field.type = 'text'; field.maxLength = LONGEST; field.autocomplete = 'off'; field.spellcheck = false; field.placeholder = o.traveller;
    field.setAttribute('enterkeyhint', 'done');
    field.addEventListener('change', () => this.named());
    box.id = 'together'; box.setAttribute('role', 'dialog'); box.setAttribute('aria-label', 'Players and voice');
    box.append(make('div', 'sheet', make('h2', '', 'Players and voice'), this.shut, this.says, this.bad, make('label', 'name', make('span', '', 'Your name'), field), make('div', 'ticks', this.mic.label, this.hear.label), this.list, this.note));
    document.getElementById('keys')!.before(box);
    box.addEventListener('click', (e) => { if (e.target === box) this.close(); });
  }

  private tick(words: string, key: string, set: (on: boolean) => void) {
    const box = make('input') as HTMLInputElement, label = make('label', '', make('span', '', words), ...(key ? [make('kbd', '', key)] : []), box);
    box.type = 'checkbox'; box.setAttribute('role', 'switch');
    box.addEventListener('change', () => { set(box.checked); this.show(); });
    return { box, label };
  }

  open() {
    if (this.on) return;
    this.on = true;
    this.say('');
    this.rows.clear(); this.list.replaceChildren();
    this.show();
    this.box.classList.add('on');
    this.beat = setInterval(() => this.show(), 1000);
    this.shut.focus({ preventScroll: true });
    this.o.onOpen();
  }

  close() {
    if (!this.on) return;
    this.on = false;
    clearInterval(this.beat);
    (document.activeElement as HTMLElement | null)?.blur?.();
    this.named();
    this.box.classList.remove('on');
    this.o.onClose();
  }

  /** something went wrong, in words ('': nothing) */
  say(text: string) { put(this.bad, text); }

  /** the name as it is written there now */
  private named() { const n = this.field.value.replace(/\s+/g, ' ').trim(); if (n !== this.o.name) this.o.call(n); }

  /** all keys come here while it is open */
  key(e: KeyboardEvent) {
    // (what is typed is a name, and nothing else)
    if (e.target === this.field && e.code !== 'Escape') { e.stopImmediatePropagation(); if (e.key === 'Enter' && !e.isComposing) { this.named(); this.field.blur(); } return; }
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    // (Tab, and Enter and Space on what has the focus, are the browser's)
    e.stopImmediatePropagation();
    if (e.repeat) return;
    if (e.code === 'Escape' || e.code === 'KeyO') { e.preventDefault(); this.close(); } else if (e.code === 'KeyU') { this.o.mic(!this.o.voice.mic); this.show(); }
  }

  /** all of it as it is now */
  show() {
    if (!this.on) return;
    const { net, voice } = this.o, is = net.mood === 'in', n = net.people.size;
    put(this.says, is
      ? `${n === 0 ? 'Nobody else is on the road just now.' : n === 1 ? 'One other player is on the road.' : `${n} other players are on the road.`} ${voice.why ? `${voice.why}.` : 'You can talk to whoever is near you.'}`
      : net.mood === 'again' ? 'The line broke. Trying again…' : net.why ? `${net.why}.` : 'Connecting…');
    if (document.activeElement !== this.field) this.field.value = this.o.name && this.o.called;
    this.mic.box.checked = voice.mic; this.hear.box.checked = voice.hear;
    this.mic.box.disabled = !is || !voice.can;
    put(this.note, `Your microphone is off until you switch it on. The game records nothing. Others see you as ${this.o.called}${HIDES ? ', and never your internet address' : ''}.`);
    this.list.style.display = is && n ? '' : 'none';
    // --- who is there: nearest first when it is opened, and after that nobody jumps about under your finger
    for (const [id, r] of this.rows) if (!net.people.has(id)) { r.li.remove(); this.rows.delete(id); }
    const fresh = [...net.people.values()].filter((p) => !this.rows.has(p.id)).sort((a, b) => voice.far(a) - voice.far(b));
    for (const p of fresh) this.row(p);
    for (const p of net.people.values()) {
      const r = this.rows.get(p.id)!, muted = voice.muted.has(p.id);
      put(r.name, p.name);
      put(r.sub, `${RIDES[p.ride] ?? RIDES.jeep}${p.known ? ` · ${this.o.way(p)}` : ''}${muted ? ' · muted' : p.voice ? (p.now.talking ? ' · talking' : ' · microphone on') : ''}`);
      put(r.mute, muted ? 'Unmute' : 'Mute');
      r.mute.classList.toggle('muted', muted);
    }
  }

  private row(p: Person) {
    const { voice } = this.o, name = make('b'), sub = make('small');
    const mute = button('Mute', '', () => { voice.mute(p.id, !voice.muted.has(p.id)); this.show(); });
    const go = button('Go there', '', () => { const no = this.o.go(p); this.say(no ?? ''); if (no) this.bad.scrollIntoView({ block: 'nearest' }); });
    const li = make('li', '', make('div', '', name, sub), go, mute);
    this.rows.set(p.id, { li, name, sub, mute });
    this.list.append(li);
  }
}
