// The line to the room (server/room.mjs): says hello, keeps the list of who is there and passes on what is said. Nobody asked to
// be in the room, everybody just is: so it never complains. When the room can't be reached, or the line breaks (a phone that
// was put away, a tunnel, the server starting again), it keeps trying by itself, less and less often.
import { ROOM } from './address';
import { Person } from './person';
import { VERSION, unpack, type Note } from './wire';

/** how long to wait for an answer (ms), and before each new try (ms). When the line breaks it is never longer than the one before HURRY,
 *  for so long (ms): after that you are out of the room, as if you had never come in */
const ANSWER = 10e3, WAITS = [800, 2000, 4000, 8000, 15000, 30e3, 60e3, 120e3, 300e3], HURRY = 5, LET_GO = 10 * 60e3;
/** all places are taken: how long until it asks again (ms) */
const FULL = 30e3;
/** nothing gets out of here any more for so long (ms): the line is dead, whatever the browser says */
const STUCK = 12e3;

/** not in the room, and not trying; on the way in, however long it takes; in; the line broke, and it is trying again */
export type Mood = 'out' | 'coming' | 'in' | 'again';
/** how it ended: you gave up your place; the room let you go, since you stood still for so long; the line was gone for too long (it goes on
 *  trying); or it can't be (`why` says more) */
export type End = 'left' | 'idle' | 'gone' | 'never';
export interface Hello { name: string; ride: string; paint: number }

interface Hooks {
  hello: () => Hello;
  /** in the room, with these people there */
  onRoom: (note: Extract<Note, { t: 'room' }>) => void;
  onIn: (p: Person) => void;
  onOut: (p: Person) => void;
  /** somebody in it is no longer as they were (their name, what they drive, their microphone), or your own name is known now (null) */
  onChange: (p: Person | null) => void;
  onSay: (from: number, what: unknown) => void;
  /** out of it */
  onEnd: (how: End) => void;
  onMood: () => void;
}

export class Net {
  mood: Mood = 'out';
  /** your number in the room, your name as it is shown there, and how many it holds */
  you = 0; name = '';
  /** why you aren't in it although you want to be, in words, for the sheet ('': it is only a moment) */
  why = '';
  readonly people = new Map<number, Person>();
  private ws: WebSocket | null = null;
  private tries = 0; private broke = 0; private moved = 0;
  /** it can't be until the page is loaded again */
  private never = false;
  private timer: ReturnType<typeof setTimeout> | undefined;

  constructor(private h: Hooks) {
    // (the network is back: no need to wait for the next try)
    const now = () => { if (this.mood !== 'out' && !this.ws && !document.hidden) this.open(); };
    addEventListener('online', now);
    document.addEventListener('visibilitychange', now);
  }

  join() {
    if (this.mood !== 'out' || this.never) return;
    this.tries = 0; this.why = '';
    this.set('coming');
    this.open();
  }
  leave() { this.end('left'); }

  /** a note to the room */
  tell(note: object) { if (this.mood === 'in') this.ws!.send(JSON.stringify(note)); }
  /** where you are */
  state(record: ArrayBuffer) {
    const ws = this.ws;
    if (this.mood !== 'in' || !ws) return;
    const now = performance.now();
    if (ws.bufferedAmount === 0) this.moved = now;
    else if (now - this.moved > STUCK) return this.lost(ws);
    // (a slow line: the old ones first, or they would all be late)
    if (ws.bufferedAmount < 2000) ws.send(record);
  }

  private set(mood: Mood) { if (mood !== this.mood) { this.mood = mood; this.h.onMood(); } }

  private open() {
    clearTimeout(this.timer);
    let ws: WebSocket;
    try { ws = new WebSocket(ROOM); } catch { return this.cannot('The address of the room is wrong'); }
    this.ws = ws;
    ws.binaryType = 'arraybuffer';
    this.timer = setTimeout(() => this.lost(ws), ANSWER);
    ws.onopen = () => ws.send(JSON.stringify({ t: 'hi', v: VERSION, ...this.h.hello() }));
    ws.onmessage = ({ data }) => { if (ws === this.ws) typeof data === 'string' ? this.note(JSON.parse(data) as Note) : this.states(data as ArrayBuffer); };
    ws.onclose = () => this.lost(ws);
  }

  private states(b: ArrayBuffer) { const now = performance.now(); unpack(b, (id, s) => this.people.get(id)?.hear(s, now)); }

  private note(n: Note) {
    const { people, h } = this;
    if (n.t === 'room') {
      clearTimeout(this.timer);
      this.you = n.you; this.name = n.name;
      this.tries = 0; this.why = ''; this.moved = performance.now();
      this.empty();
      for (const c of n.people) people.set(c.id, new Person(c));
      this.set('in');
      h.onRoom(n);
    } else if (n.t === 'in') {
      const p = new Person(n.who);
      people.set(p.id, p);
      h.onIn(p);
    } else if (n.t === 'out') {
      const p = people.get(n.id);
      if (p) { people.delete(n.id); h.onOut(p); }
    } else if (n.t === 'dress') {
      const p = people.get(n.id);
      if (p) { p.name = n.name ?? p.name; p.ride = n.ride; p.paint = n.paint; h.onChange(p); } else if (n.id === this.you) { this.name = n.name ?? this.name; h.onChange(null); }
    } else if (n.t === 'voice') {
      const p = people.get(n.id);
      if (p) { p.voice = n.on; h.onChange(p); }
    } else if (n.t === 'say') h.onSay(n.from, n.what);
    else if (n.t === 'full') {
      this.drop();
      this.why = `All ${n.most} places are taken just now. You come in as soon as one is free`;
      this.gone();
      this.later(FULL);
    } else if (n.t === 'old') this.cannot('There is a newer version of the game. Load the page again to drive with the others');
    else if (n.t === 'idle') this.end('idle');
  }

  /** this line is no more */
  private lost(ws: WebSocket) {
    if (ws !== this.ws) return;
    this.drop();
    if (this.mood === 'in') { this.broke = performance.now(); this.tries = 0; this.set('again'); this.empty(); }
    else if (this.mood === 'again' && performance.now() - this.broke > LET_GO) this.gone();
    if (this.mood === 'coming') this.why = 'The others cannot be reached just now. It goes on trying by itself';
    const k = Math.min(this.tries++, (this.mood === 'again' ? HURRY : WAITS.length) - 1);
    this.later(WAITS[k]);
  }
  /** (not everybody at the same moment, when the server comes back) */
  private later(ms: number) { clearTimeout(this.timer); this.timer = setTimeout(() => this.open(), ms * (0.7 + 0.6 * Math.random())); }

  /** not in it any more, but it goes on trying */
  private gone() {
    if (this.mood !== 'again') return;
    this.set('coming');
    this.h.onEnd('gone');
  }
  private cannot(why: string) { this.never = true; this.why = why; this.end('never'); }

  private drop() {
    clearTimeout(this.timer);
    const ws = this.ws;
    this.ws = null;
    if (ws) { ws.onopen = ws.onmessage = ws.onclose = null; ws.close(); }
  }
  private empty() { for (const p of [...this.people.values()]) { this.people.delete(p.id); this.h.onOut(p); } }

  private end(how: End) {
    this.drop();
    const was = this.mood;
    this.set('out');
    this.empty();
    if (was !== 'out') this.h.onEnd(how);
  }
}
