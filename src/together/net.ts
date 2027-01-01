// The line to the room (server/room.mjs): says hello, keeps the list of who is there, passes on what is said, and comes back by
// itself when the line breaks: a phone that was put away, a tunnel, the server starting again.
import { ROOM } from './address';
import { Person } from './person';
import { VERSION, unpack, type Note } from './wire';

/** how long to wait for an answer (ms), and before each new try (ms); how often the first time, and how long in all after that (ms) */
const ANSWER = 10e3, WAITS = [800, 2000, 4000, 8000, 15000], FIRST = 2, GIVE_UP = 10 * 60e3;
/** nothing gets out of here any more for so long (ms): the line is dead, whatever the browser says */
const STUCK = 12e3;

/** not in the room; on the way in; in; the line broke, and it is trying again */
export type Mood = 'out' | 'coming' | 'in' | 'again';
export interface Hello { name: string; ride: string; paint: number }

interface Hooks {
  hello: () => Hello;
  /** in the room, with these people there */
  onRoom: (note: Extract<Note, { t: 'room' }>) => void;
  onIn: (p: Person) => void;
  onOut: (p: Person) => void;
  /** somebody in it is no longer as they were (what they drive, their microphone) */
  onChange: (p: Person) => void;
  onSay: (from: number, what: unknown) => void;
  /** out of it. why: something to tell the player, or null (they left themselves, or it is trying again) */
  onEnd: (why: string | null) => void;
  onMood: () => void;
}

export class Net {
  mood: Mood = 'out';
  /** your number in the room, your name as it is shown there, and how many it holds */
  you = 0; name = ''; most = 100;
  readonly people = new Map<number, Person>();
  /** the room's clock against ours (performance.now(), ms) */
  private ahead = 0;
  private ws: WebSocket | null = null;
  private tries = 0; private been = false; private broke = 0; private moved = 0;
  private timer: ReturnType<typeof setTimeout> | undefined;

  constructor(private h: Hooks) {
    // (the network is back: no need to wait for the next try)
    const now = () => { if (this.mood === 'again' && !this.ws && !document.hidden) this.open(); };
    addEventListener('online', now);
    document.addEventListener('visibilitychange', now);
  }

  /** what the room's clock says (ms) */
  get clock() { return performance.now() + this.ahead; }

  join() {
    if (this.mood !== 'out') return;
    this.tries = 0; this.been = false;
    this.set('coming');
    this.open();
  }
  leave() { this.end(null); }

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
    try { ws = new WebSocket(ROOM); } catch { return this.end('The address of the room is wrong'); }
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
      this.you = n.you; this.name = n.name; this.most = n.most; this.ahead = n.now - performance.now();
      this.tries = 0; this.been = true; this.moved = performance.now();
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
      if (p) { p.ride = n.ride; p.paint = n.paint; h.onChange(p); }
    } else if (n.t === 'voice') {
      const p = people.get(n.id);
      if (p) { p.voice = n.on; h.onChange(p); }
    } else if (n.t === 'say') h.onSay(n.from, n.what);
    else if (n.t === 'full') this.end(`The road is full: ${n.most} people. Try again a little later`);
    else if (n.t === 'old') this.end('There is a newer version of the game. Load the page again to drive together');
    else if (n.t === 'idle') this.end('You stood still for long, so you left the others. Join again whenever you like');
  }

  /** this line is no more */
  private lost(ws: WebSocket) {
    if (ws !== this.ws) return;
    this.drop();
    const now = performance.now();
    if (!this.been && ++this.tries >= FIRST) return this.end('The others cannot be reached just now. Try again in a while');
    if (this.mood === 'in') { this.broke = now; this.tries = 0; this.set('again'); this.empty(); }
    else if (this.been && now - this.broke > GIVE_UP) return this.end('The line to the others is gone. Join again when you are back online');
    // (not everybody at the same moment, when the server comes back)
    const wait = WAITS[Math.min(WAITS.length - 1, this.been ? this.tries++ : 0)];
    this.timer = setTimeout(() => this.open(), wait * (0.7 + 0.6 * Math.random()));
  }

  private drop() {
    clearTimeout(this.timer);
    const ws = this.ws;
    this.ws = null;
    if (ws) { ws.onopen = ws.onmessage = ws.onclose = null; ws.close(); }
  }
  private empty() { for (const p of [...this.people.values()]) { this.people.delete(p.id); this.h.onOut(p); } }

  private end(why: string | null) {
    this.drop();
    const was = this.mood;
    this.set('out');
    this.empty();
    if (was !== 'out') this.h.onEnd(why);
  }
}
