// "Drive together" (O, the button at the top, or the phone's menu): join the others or leave them, your name, the microphone,
// and who is there. The game waits while it is open, as it does for the map.
import { PHONE, byTouch } from '../quality';
import { make, outer } from '../touch';
import { HEALTH } from './address';
import type { Net } from './net';
import type { Person } from './person';
import type { Voice } from './voice';

const WORDS: Record<string, string> = { jeep: 'Jeep', motorcycle: 'Motorcycle', van: 'Camper van', pickup: 'Pickup' };
/** a name is no longer than this (the room cuts it too) */
const LONGEST = 16;

/** what the sheet needs of the game (together.ts) */
export interface Deal {
  net: Net; voice: Voice;
  /** the name you go by; a microphone is wanted; the sun is the same as the others' */
  name: string; wish: boolean; sunny: boolean;
  join: () => void; leave: () => void;
  mic: (on: boolean) => void; hear: (on: boolean) => void; sun: (on: boolean) => void;
  /** how far somebody is, in words; go to them (tells why not, or null) */
  way: (p: Person) => string; go: (p: Person) => string | null;
  onOpen: () => void; onClose: () => void;
}

interface Row { li: HTMLElement; name: HTMLElement; sub: HTMLElement; mute: HTMLButtonElement }
const put = (e: HTMLElement, t: string) => { if (e.textContent !== t) e.textContent = t; };
const button = (text: string, name: string, click: () => void) => { const b = make('button', name, text) as HTMLButtonElement; b.type = 'button'; b.addEventListener('click', click); return b; };

export class Panel {
  on = false;
  private sheet = make('div', 'sheet');
  private box = make('div');
  private shut = button('Close', 'shut', () => this.close());
  private says = make('p'); private bad = make('p', 'bad');
  private field = make('input') as HTMLInputElement;
  private asks = make('div', 'door'); private joinIt = button('Join', 'main', () => this.join());
  private told = make('p'); private inside = make('div', 'door');
  private mic = this.tick('Your microphone: those near you hear you', 'U', (on) => this.o.mic(on));
  private hear = this.tick('Hear the others', '', (on) => this.o.hear(on));
  private sun = this.tick('The same time of day as the others', '', (on) => this.o.sun(on));
  private list = make('ul', 'who');
  private copy = button('Copy a link for your friends', '', () => void this.link());
  private rows = new Map<number, Row>();
  private beat: ReturnType<typeof setInterval> | undefined;
  /** how many were in the room when it was last asked, or what is wrong */
  private many: { people: number; most: number } | 'no' | null = null;

  constructor(private o: Deal) {
    const { box, sheet, field } = this;
    box.id = 'together'; box.setAttribute('role', 'dialog'); box.setAttribute('aria-label', 'Drive together');
    field.type = 'text'; field.maxLength = LONGEST; field.autocomplete = 'off'; field.spellcheck = false; field.value = o.name; field.setAttribute('enterkeyhint', 'go');
    this.asks.append(make('label', '', 'Your name', field), this.joinIt);
    this.inside.append(this.told, button('Leave', '', () => o.leave()));
    this.copy.hidden = !navigator.clipboard;
    const note = make('p', 'note', 'Voices go straight from one player to the other, so the two devices can see each other’s internet address. ', this.copy);
    this.copy.style.cssText = 'min-height:36px;margin-top:8px;padding:0 12px;display:block';
    if (this.copy.hidden) this.copy.style.display = 'none';
    sheet.append(make('h2', '', 'Drive together'), this.shut, this.says, this.bad, this.asks, this.inside, make('div', 'ticks', this.mic.label, this.hear.label, this.sun.label), this.list, note);
    box.append(sheet);
    document.getElementById('keys')!.before(box);
    box.addEventListener('click', (e) => { if (e.target === box) this.close(); });
  }

  private tick(words: string, key: string, set: (on: boolean) => void) {
    const box = make('input') as HTMLInputElement, label = make('label', '', box, make('span', '', words), ...(key ? [make('kbd', '', key)] : []));
    box.type = 'checkbox';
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
    this.ask();
    let n = 0;
    this.beat = setInterval(() => { this.show(); if (++n % 8 === 0) this.ask(); }, 1000);
    // (a phone's keyboard would cover half of it)
    (this.o.net.mood === 'out' && !PHONE ? this.joinIt : this.shut).focus({ preventScroll: true });
    this.o.onOpen();
  }

  close() {
    if (!this.on) return;
    this.on = false;
    clearInterval(this.beat);
    (document.activeElement as HTMLElement | null)?.blur?.();
    this.keep();
    this.box.classList.remove('on');
    this.o.onClose();
  }

  /** something went wrong, in words ('': nothing) */
  say(text: string) { put(this.bad, text); }

  /** all keys come here while it is open */
  key(e: KeyboardEvent) {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    // (Tab, what is typed, and Enter and Space on what has the focus are the browser's)
    e.stopImmediatePropagation();
    const types = e.target === this.field;
    if (types && e.code === 'Enter') { this.join(); return; }
    if (!e.repeat && (e.code === 'Escape' || (!types && e.code === 'KeyO'))) { e.preventDefault(); this.close(); } else if (!e.repeat && !types && e.code === 'KeyU') { this.o.mic(!this.mic.box.checked); this.show(); }
  }

  private keep() { const n = this.field.value.replace(/\s+/g, ' ').trim(); if (n) this.o.name = n; else this.field.value = this.o.name; }
  private join() { if (this.o.net.mood !== 'out') return; this.keep(); this.say(''); this.o.join(); this.show(); }

  private ask() {
    if (this.o.net.mood !== 'out') return;
    fetch(HEALTH, { signal: AbortSignal.timeout(8000) }).then((r) => r.json()).then((h: { people: number; most: number }) => { this.many = h; }, () => { this.many = 'no'; }).finally(() => { if (this.on) this.show(); });
  }

  /** all of it as it is now */
  show() {
    if (!this.on) return;
    const { net, voice, wish, sunny } = this.o, out = net.mood === 'out', is = net.mood === 'in', n = net.people.size;
    const m = this.many;
    put(this.says, out
      ? `Everybody who joins is on this same map. Come close to somebody, and you can talk.${m === null ? '' : m === 'no' ? '' : m.people >= m.most ? ` All ${m.most} places are taken just now.` : m.people ? ` ${m.people} of ${m.most} places are taken.` : ' Nobody is on the road yet.'}`
      : is ? 'Come close to somebody, and you can talk.' : net.mood === 'coming' ? 'Joining…' : 'The line broke. Trying again…');
    if (out && m === 'no' && !this.bad.textContent) this.say('The others cannot be reached just now.'); else if (m !== 'no' && this.bad.textContent === 'The others cannot be reached just now.') this.say('');
    this.asks.style.display = out ? '' : 'none'; this.inside.style.display = out ? 'none' : '';
    this.sheet.classList.toggle('in', !out);
    put(this.told, is ? `You are ${net.name}. ${n === 0 ? 'Nobody else is here yet' : n === 1 ? 'One other is here' : `${n} others are here`}.` : `You are ${this.o.name}.`);
    this.mic.box.checked = out ? wish : voice.mic; this.hear.box.checked = voice.hear; this.sun.box.checked = sunny;
    this.list.style.display = is && n ? '' : 'none';
    // --- who is there: nearest first when it is opened, and after that nobody jumps about under your finger
    for (const [id, r] of this.rows) if (!net.people.has(id)) { r.li.remove(); this.rows.delete(id); }
    const fresh = [...net.people.values()].filter((p) => !this.rows.has(p.id)).sort((a, b) => voice.far(a) - voice.far(b));
    for (const p of fresh) this.row(p);
    for (const p of net.people.values()) {
      const r = this.rows.get(p.id)!, muted = voice.muted.has(p.id);
      put(r.name, p.name);
      put(r.sub, `${WORDS[p.ride] ?? 'Jeep'}${p.known ? ` · ${this.o.way(p)}` : ''}${muted ? ' · muted' : p.voice ? (p.now.talking ? ' · talking' : ' · microphone on') : ''}`);
      put(r.mute, muted ? 'Unmute' : 'Mute');
      r.mute.classList.toggle('muted', muted);
      r.mute.hidden = !muted && !p.voice;
      r.mute.style.display = r.mute.hidden ? 'none' : '';
    }
  }

  private row(p: Person) {
    const { voice } = this.o, name = make('b'), sub = make('small');
    const mute = button('Mute', '', () => { voice.mute(p.id, !voice.muted.has(p.id)); this.show(); });
    const go = button('Go there', '', () => { const no = this.o.go(p); this.say(no ?? ''); if (no) this.bad.scrollIntoView({ block: 'nearest' }); });
    const li = make('li', '', make('div', '', name, sub), mute, go);
    this.rows.set(p.id, { li, name, sub, mute });
    this.list.append(li);
  }

  private async link() {
    const { origin, pathname } = outer.location;
    try { await navigator.clipboard.writeText(`${origin}${pathname}?together=1`); put(this.copy, 'Copied'); } catch { put(this.copy, `${byTouch('Share the address of this page')}`); }
    setTimeout(() => put(this.copy, 'Copy a link for your friends'), 2500);
  }
}
