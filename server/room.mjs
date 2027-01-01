// The one room everybody drives in. It knows who is there and where they are, and tells each of them about the others: about
// those nearby at every beat, about those far away once in a while. It also carries the few notes two people near each other
// need to start talking (voice.ts in the game); the voices themselves never come here.
// Nothing is kept: who leaves is forgotten.
//
// What is said (text, JSON):    the game: hi, dress, voice, say      the room: room, in, out, dress, voice, say, full, old, idle
// Where somebody is (binary):   the game: one record (STATE)         the room: many (STATES)          see src/together/wire.ts
// The room reads only what it needs of a record, and passes it on as it came.

/** goes up when the game and the room would no longer understand each other (wire.ts has the same number) */
export const VERSION = 1;
export const RIDES = ['jeep', 'motorcycle', 'van', 'pickup'];
const STATE = 1, STATES = 2, SHORT = 35, LONG = 49, ON_FOOT = 1, TALKING = 32;

/** the beat (ms); how many of the nearest are in every beat; how often the others are (ms); and how near two people must be for a note (m) */
export const BEAT = 80;
const NEAR = 24, FAR_EVERY = 1000, NOTE = 150;
/** the map: nobody is further out than this (m) */
const EDGE = 200000;
/** notes: so many a second, and so many at once (setting up a voice takes a burst of them) */
const NOTES = 12, BURST = 120, LONGEST_NOTE = 12000;
/** positions: no more than this many a second are taken */
const MOST_STATES = 30;
/** a slow line: no more is sent to it while this much is still waiting (bytes) */
const WAITING = 64 * 1024;

/** a name as it may be shown: no marks that do something, no more than 16 letters */
export function cleanName(s) {
  const t = String(s ?? '').normalize('NFC').replace(/[\p{C}\p{Zl}\p{Zp}<>&"'`\\]/gu, '').replace(/\p{M}{3,}/gu, '').replace(/\s+/gu, ' ').trim();
  return [...t].slice(0, 16).join('').trim() || 'Traveller';
}
const paintOf = (n) => (Number.isInteger(n) && n >= 0 && n < 16 ? n : 0);

export class Room {
  /** id (1 to 255) -> the person */
  people = new Map();
  /** most: how many may be in it; idle: put out after standing still and silent so long (ms, 0: never); now: the clock (ms) */
  constructor({ most = 100, idle = 20 * 60e3, now = () => Date.now(), extras = () => ({}) } = {}) {
    Object.assign(this, { most: Math.min(most, 250), idle, now, extras });
  }

  /** somebody at the door. line: { send(textOrBytes), waiting() -> bytes, close(code, why) }. Returns the person, or null if they cannot come in */
  enter(line, hi) {
    if (hi?.v !== VERSION) { line.send(JSON.stringify({ t: 'old' })); line.close(4001, 'another version'); return null; }
    if (this.people.size >= this.most) { line.send(JSON.stringify({ t: 'full', most: this.most })); line.close(4003, 'full'); return null; }
    let id = 1;
    while (this.people.has(id)) id++;
    const now = this.now();
    const me = {
      id, line, name: cleanName(hi.name), ride: RIDES.includes(hi.ride) ? hi.ride : RIDES[0], paint: paintOf(hi.paint), voice: false,
      // the newest record, its number, and where they are
      state: null, seq: 0, x: 0, y: 0, z: 0, moved: now, room: MOST_STATES, notes: BURST, at: now,
      // what has been sent of each other person: the number of the record, and when
      had: new Uint32Array(256), when: new Float64Array(256),
    };
    for (const o of this.people.values()) { o.had[id] = 0; o.when[id] = 0; }
    // (now: a page from before the voices had their switches takes the sun's time from it)
    line.send(JSON.stringify({ t: 'room', you: id, name: me.name, most: this.most, now, people: [...this.people.values()].map(card), ...this.extras() }));
    this.tell({ t: 'in', who: card(me) });
    this.people.set(id, me);
    return me;
  }

  leave(me) {
    if (this.people.get(me.id) !== me) return;
    this.people.delete(me.id);
    this.tell({ t: 'out', id: me.id });
  }

  tell(note, but = null) {
    const s = JSON.stringify(note);
    for (const o of this.people.values()) if (o !== but) o.line.send(s);
  }

  /** each may send so much a second */
  refill(me) {
    const now = this.now(), dt = Math.max(0, now - me.at) / 1000;
    me.at = now;
    me.notes = Math.min(BURST, me.notes + dt * NOTES);
    me.room = Math.min(MOST_STATES, me.room + dt * MOST_STATES);
  }

  /** something said. Returns false if this line should be cut */
  note(me, text) {
    this.refill(me);
    if (me.notes < 1) return (me.notes -= 0.5) > -BURST;
    me.notes--;
    let n;
    try { n = JSON.parse(text); } catch { return false; }
    if (!n || typeof n !== 'object') return false;
    if (n.t === 'dress') {
      if (RIDES.includes(n.ride)) me.ride = n.ride;
      me.paint = paintOf(n.paint);
      if (n.name !== undefined) me.name = cleanName(n.name);
      // (to them as well: that is how their name is shown)
      this.tell({ t: 'dress', id: me.id, name: me.name, ride: me.ride, paint: me.paint });
    } else if (n.t === 'voice') {
      me.voice = n.on === true;
      this.tell({ t: 'voice', id: me.id, on: me.voice }, me);
    } else if (n.t === 'say') {
      const to = this.people.get(n.to);
      if (!to || to === me || !to.state || !me.state || text.length > LONGEST_NOTE || away(me, to) > NOTE * NOTE) return true;
      to.line.send(JSON.stringify({ t: 'say', from: me.id, what: n.what }));
    } else return false;
    return true;
  }

  /** where somebody is now. Returns false if this line should be cut */
  state(me, b) {
    this.refill(me);
    if (b.length < SHORT + 1 || b[0] !== STATE) return false;
    const foot = (b[1] & ON_FOOT) !== 0;
    if (b.length !== (foot ? LONG : SHORT) + 1) return false;
    if (me.room < 1) return true;
    me.room--;
    for (let o = 4; o < 16; o += 4) if (!(Math.abs(b.readFloatLE(o)) < EDGE)) return false;
    if (foot) for (let o = 36; o < 48; o += 4) if (!(Math.abs(b.readFloatLE(o)) < EDGE)) return false;
    // (somebody out of the car is where they walk)
    const at = foot ? 36 : 4, x = b.readFloatLE(at), y = b.readFloatLE(at + 4), z = b.readFloatLE(at + 8);
    const now = this.now();
    if (!me.state || (x - me.x) ** 2 + (z - me.z) ** 2 > 0.01 || b[1] & TALKING) me.moved = now;
    Object.assign(me, { x, y, z, state: Buffer.from(b.subarray(1)), seq: me.seq + 1 });
    return true;
  }

  /** one beat: to each, where the others are */
  beat() {
    const now = this.now(), all = [...this.people.values()];
    for (const me of all) {
      if (this.idle && now - me.moved > this.idle) { me.line.send(JSON.stringify({ t: 'idle' })); me.line.close(4002, 'idle'); this.leave(me); continue; }
      if (me.line.waiting() > WAITING) continue;
      const news = [];
      for (const o of all) if (o !== me && o.state && me.had[o.id] !== o.seq) news.push(o);
      if (!news.length) continue;
      if (me.state && news.length > NEAR) { for (const o of news) o.d = away(me, o); news.sort((a, b) => a.d - b.d); }
      const go = news.filter((o, i) => (me.state && i < NEAR) || now - me.when[o.id] >= FAR_EVERY);
      if (!go.length) continue;
      let n = 2;
      for (const o of go) n += 1 + o.state.length;
      const out = Buffer.allocUnsafe(n);
      out[0] = STATES; out[1] = go.length;
      n = 2;
      for (const o of go) { out[n] = o.id; o.state.copy(out, n + 1); n += 1 + o.state.length; me.had[o.id] = o.seq; me.when[o.id] = now; }
      me.line.send(out);
    }
  }
}

const card = ({ id, name, ride, paint, voice }) => ({ id, name, ride, paint, voice });
const away = (a, b) => (a.x - b.x) ** 2 + (a.y - b.y) ** 2 + (a.z - b.z) ** 2;
