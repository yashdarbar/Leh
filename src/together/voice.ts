// Talking to whoever is near. The voices do not go through the room: two players who are close are linked to each other (WebRTC),
// and the room only carries the few notes it takes to find one another. The louder the nearer, from the side they are on, and
// gone at sixty metres.
//
// Linked straight, each of the two devices would know the other's internet address, and with that roughly where somebody lives.
// So out on the internet (`hides`) they are linked by a relay on the room's server, and by nothing else: no other address is
// looked for, and none is ever told. Without the relay there are no voices. It can't listen: only the two have the key. On the
// home network they are linked straight.
//
// Of every two, the one with the lower number calls. The other can ask for it ("call"). Nobody is linked while neither of the
// two has a microphone on.
import { clamp } from '../noise';
import { PHONE } from '../quality';
import type { Person } from './person';

/** linked from here on, and let go beyond there (m) */
const NEAR = 75, GONE = 95;
/** as loud as it gets up to here, and not heard beyond there (m) */
const FULL = 8, HEARD = 60;
/** how many at once: that you ask for, and that you let in */
const MOST = PHONE ? 6 : 8, LET_IN = 12;
/** a link that is not needed stays so long; a new one has so long to come about; a broken one so long to mend itself (ms) */
const LINGER = 6000, COME = 15000, MEND = 6000;
/** how long until the next try: at first, and at most (ms) */
const AGAIN = 3000, LATER = 25000;
/** how much of the line a voice may take (bits/s): plenty for speech */
const RATE = 28000;

type Say = { k: 'offer' | 'answer'; n: number; sdp: string } | { k: 'ice'; n: number; c: RTCIceCandidateInit[] } | { k: 'call' } | { k: 'bye' };

interface Link {
  id: number; n: number; pc: RTCPeerConnection;
  born: number;
  /** when it was last wanted; since when the line has been broken (0: it isn't) */
  wanted: number; broken: number; up: boolean;
  sender: RTCRtpSender | null;
  /** the other one's addresses that came before their description, and ours that wait to be sent */
  early: RTCIceCandidateInit[] | null; out: RTCIceCandidateInit[]; told: boolean; timer: ReturnType<typeof setTimeout> | undefined;
  ear: { audio: HTMLAudioElement; from: MediaStreamAudioSourceNode; gain: GainNode; side: StereoPannerNode } | null;
}

interface Hooks {
  you: () => number;
  people: () => ReadonlyMap<number, Person>;
  say: (to: number, what: Say) => void;
  /** the microphone went on or off */
  onMic: () => void;
}

export class Voice {
  /** you hear the others */
  hear = true;
  /** whom you don't want to hear (nor do they hear you) */
  readonly muted = new Set<number>();
  /** you are speaking just now; somebody near is */
  talking = false; spoken = false;
  /** from the room: the relay. And whether everything has to go by it, so that nobody finds out an address */
  private ice: RTCIceServer[] = []; private hides = true;
  /** where sounds come out (made by a tap or a key: browsers want that) */
  ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private mine: MediaStream | null = null; private ear: { from: MediaStreamAudioSourceNode; look: AnalyserNode; wave: Float32Array<ArrayBuffer> } | null = null;
  private asking: Promise<string | null> | null = null;
  private links = new Map<number, Link>();
  /** whom to try again, when, and how long to wait after that */
  private tries = new Map<number, { at: number; wait: number }>();
  /** where you are, and which way is right */
  private x = 0; private y = 0; private z = 0; private rx = 1; private rz = 0;
  private floor = 0.004; private spoke = -9999;
  private beat: ReturnType<typeof setInterval> | undefined;

  constructor(private h: Hooks) { document.addEventListener('visibilitychange', () => this.shown()); }

  get mic() { return !!this.mine; }
  /** why nobody can talk in this browser, or from here ('': they can) */
  get why() { return !('RTCPeerConnection' in window) ? 'This browser cannot send a voice' : this.hides && !this.ice.length ? 'Voices do not work just now' : ''; }
  get can() { return !this.why; }
  linked(id: number) { return !!this.links.get(id)?.up; }

  /** during a tap or a key: from now on there can be sound */
  wake() {
    if (!window.AudioContext) return;
    if (!this.ctx) {
      this.ctx = new AudioContext({ latencyHint: 'interactive' });
      // (many at once, or one right beside you, come out as loud as one)
      this.master = new GainNode(this.ctx, { gain: PHONE ? 1.6 : 1.25 });
      this.master.connect(new DynamicsCompressorNode(this.ctx, { threshold: -14, knee: 10, ratio: 6, attack: 0.005, release: 0.15 })).connect(this.ctx.destination);
    }
    if (!document.hidden && this.ctx.state !== 'running') void this.ctx.resume();
  }

  /** in the room */
  begin(ice: RTCIceServer[] | undefined, hides: boolean) {
    this.hides = hides;
    // (anybody else who is asked for the way would know your address too)
    this.ice = (ice ?? []).map((s) => ({ ...s, urls: [s.urls].flat().filter((u) => !hides || /^turns?:/.test(u)) })).filter((s) => s.urls.length);
    this.beat ??= setInterval(() => this.look(performance.now()), 100);
  }
  /** and out of it */
  end() {
    clearInterval(this.beat); this.beat = undefined;
    for (const l of [...this.links.values()]) this.drop(l);
    this.tries.clear(); this.talking = this.spoken = false;
  }

  /** the microphone. Tells what went wrong, or null */
  async turn(on: boolean): Promise<string | null> {
    if (!on) { await this.asking; this.deaf(); return null; }
    if (this.mine) return null;
    return (this.asking ??= this.open().finally(() => { this.asking = null; }));
  }

  private async open(): Promise<string | null> {
    if (!navigator.mediaDevices?.getUserMedia) return window.isSecureContext ? 'This browser gives no page a microphone' : 'The microphone only works on an address that begins with https';
    if (this.why) return this.why;
    session('play-and-record');
    let got: MediaStream;
    try {
      got = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1 } });
    } catch (e) {
      session('playback');
      const name = (e as Error).name;
      return name === 'NotAllowedError' || name === 'SecurityError' ? 'The browser keeps the microphone from the game. You can allow it in the settings of this page'
        : name === 'NotFoundError' || name === 'OverconstrainedError' ? 'No microphone was found' : 'The microphone did not start. Is another program using it?';
    }
    this.mine = got;
    const track = got.getAudioTracks()[0];
    track.enabled = !document.hidden;
    // (pulled out, or taken away in the browser's settings)
    track.onended = () => { if (this.mine === got) this.deaf(); };
    for (const l of this.links.values()) void l.sender?.replaceTrack(track).catch(() => {});
    if (this.ctx) {
      const from = this.ctx.createMediaStreamSource(got), look = new AnalyserNode(this.ctx, { fftSize: 1024 });
      from.connect(look);
      this.ear = { from, look, wave: new Float32Array(look.fftSize) };
    }
    this.h.onMic();
    return null;
  }

  private deaf() {
    const got = this.mine;
    if (!got) return;
    this.mine = null; this.talking = false;
    this.ear?.from.disconnect(); this.ear = null;
    for (const l of this.links.values()) void l.sender?.replaceTrack(null).catch(() => {});
    for (const t of got.getTracks()) { t.onended = null; t.stop(); }
    session('playback');
    this.h.onMic();
  }

  /** nobody hears you, and you hear nobody, while the game is not on the screen */
  private shown() {
    const track = this.mine?.getAudioTracks()[0];
    if (track) track.enabled = !document.hidden;
    if (!this.ctx) return;
    if (document.hidden) void this.ctx.suspend(); else void this.ctx.resume();
  }

  /** where you are, and which way is right for your ears (each picture) */
  stand(x: number, y: number, z: number, rx: number, rz: number) { this.x = x; this.y = y; this.z = z; this.rx = rx; this.rz = rz; }

  mute(id: number, on: boolean) {
    if (on) { this.muted.add(id); const l = this.links.get(id); if (l) this.drop(l, true); } else { this.muted.delete(id); this.tries.delete(id); }
  }

  /** they left */
  gone(id: number) { const l = this.links.get(id); if (l) this.drop(l); this.tries.delete(id); this.muted.delete(id); }

  /** how loud somebody that far off is, 0..1; and from which side */
  loud(d: number) { return d <= FULL ? 1 : d >= HEARD ? 0 : (FULL / d) ** 0.8 * (1 - (d - FULL) / (HEARD - FULL)); }
  side(p: Person) { const dx = p.where.x - this.x, dz = p.where.z - this.z; return clamp((dx * this.rx + dz * this.rz) / Math.max(4, Math.hypot(dx, dz)), -1, 1); }
  far(p: Person) { const w = p.where; return p.known ? Math.hypot(w.x - this.x, w.y - this.y, w.z - this.z) : Infinity; }

  // --- ten times a second

  private look(now: number) {
    this.listen(now);
    const people = this.h.people(), you = this.h.you(), near: [number, Person][] = [];
    this.spoken = false;
    for (const p of people.values()) {
      const d = this.far(p), l = this.links.get(p.id);
      if (l?.ear) {
        const g = this.hear ? this.loud(d) : 0, t = this.ctx!.currentTime;
        l.ear.gain.gain.setTargetAtTime(g, t, 0.06); l.ear.side.pan.setTargetAtTime(this.side(p) * 0.75, t, 0.06);
        if (g > 0.06 && p.voice && p.now.talking) this.spoken = true;
      }
      if (this.muted.has(p.id) || !(this.mic || (this.hear && p.voice)) || d > (l ? GONE : NEAR)) continue;
      near.push([d, p]);
    }
    near.sort((a, b) => a[0] - b[0]);
    for (const [, p] of near.slice(0, MOST)) {
      const l = this.links.get(p.id);
      if (l) { l.wanted = now; continue; }
      const t = this.tries.get(p.id);
      if ((t && now < t.at) || !this.ctx || !this.can || document.hidden) continue;
      // (whoever has to be asked gets a moment first: they may be calling already)
      if (you < p.id) this.call(p.id);
      else if (t) { this.h.say(p.id, { k: 'call' }); this.wait(p.id, 5000); } else this.tries.set(p.id, { at: now + 1000, wait: AGAIN });
    }
    for (const l of [...this.links.values()]) {
      const p = people.get(l.id);
      if (!p || this.far(p) > GONE || now - l.wanted > LINGER) this.drop(l, true);
      else if ((!l.up && now - l.born > COME) || (l.broken && now - l.broken > MEND)) { this.drop(l, true); this.wait(l.id); }
    }
  }

  /** are you speaking? Louder than the room you sit in, and for a moment after */
  private listen(now: number) {
    const e = this.ear;
    if (!e || document.hidden) { this.talking = false; return; }
    e.look.getFloatTimeDomainData(e.wave);
    let q = 0;
    for (const v of e.wave) q += v * v;
    const loud = Math.sqrt(q / e.wave.length);
    this.floor += (loud - this.floor) * (loud < this.floor ? 0.3 : 0.008);
    if (loud > 0.01 && loud > this.floor * 2.6) this.spoke = now;
    this.talking = now - this.spoke < 350;
  }

  /** not before so long (ms; else longer each time) */
  private wait(id: number, ms?: number) {
    const was = this.tries.get(id)?.wait ?? AGAIN;
    this.tries.set(id, { at: performance.now() + (ms ?? was), wait: ms ? was : Math.min(LATER, was * 2) });
  }

  // --- links

  private make(id: number, n: number): Link {
    const now = performance.now();
    const pc = new RTCPeerConnection({ iceServers: this.ice, iceTransportPolicy: this.hides ? 'relay' : 'all', bundlePolicy: 'max-bundle' });
    const l: Link = { id, n, pc, born: now, wanted: now, broken: 0, up: false, sender: null, early: [], out: [], told: false, timer: undefined, ear: null };
    this.links.set(id, l);
    pc.onicecandidate = ({ candidate: c }) => { if (c?.candidate && this.fit(c.candidate)) { l.out.push({ ...c.toJSON(), candidate: this.bare(c.candidate) }); this.post(l); } };
    pc.ontrack = (e) => this.attach(l, e.streams[0] ?? new MediaStream([e.track]));
    pc.onconnectionstatechange = () => {
      if (this.links.get(id) !== l) return;
      const s = pc.connectionState;
      if (s === 'connected') { l.up = true; l.broken = 0; this.tries.delete(id); }
      else if (s === 'disconnected') l.broken ||= performance.now();
      else if (s === 'failed') { this.drop(l, true); this.wait(id); }
    };
    return l;
  }

  /** may they know of this address? The relay's own; at home any */
  private fit(line: string) { return !this.hides || / typ relay( |$)/.test(line); }
  /** and without what some browsers write behind it: where the relay sees us */
  private bare(text: string) { return this.hides ? text.replace(/ raddr \S+ rport \d+/g, ' raddr 0.0.0.0 rport 0') : text; }
  /** what we say of ourselves, for them */
  private self(l: Link) { return this.bare(l.pc.localDescription!.sdp.split('\r\n').filter((s) => !s.startsWith('a=candidate:') || this.fit(s)).join('\r\n')); }

  /** our addresses, a few in one note */
  private post(l: Link) {
    if (!l.told || l.timer) return;
    l.timer = setTimeout(() => { l.timer = undefined; if (this.links.get(l.id) === l && l.out.length) this.h.say(l.id, { k: 'ice', n: l.n, c: l.out.splice(0) }); }, 60);
  }

  private call(id: number) {
    const l = this.make(id, 1 + Math.floor(Math.random() * 1e9));
    void this.step(l, async () => {
      l.sender = l.pc.addTransceiver('audio', { direction: 'sendrecv' }).sender;
      await this.mouth(l);
      await l.pc.setLocalDescription(await l.pc.createOffer());
      this.h.say(id, { k: 'offer', n: l.n, sdp: this.self(l) });
      l.told = true; this.post(l);
    });
  }

  /** what you say goes this way */
  private async mouth(l: Link) {
    await l.sender!.replaceTrack(this.mine?.getAudioTracks()[0] ?? null);
  }
  private async thin(l: Link) {
    const p = l.sender!.getParameters();
    if (p.encodings?.length) { p.encodings[0].maxBitrate = RATE; await l.sender!.setParameters(p).catch(() => {}); }
  }

  /** something of it can always go wrong: then it is tried again later */
  private async step(l: Link, what: () => Promise<void>) {
    try { await what(); } catch (e) {
      if (this.links.get(l.id) !== l) return; // (it was let go meanwhile)
      console.warn('voice:', e);
      this.drop(l, true); this.wait(l.id);
    }
  }

  /** somebody says something about a link */
  heard(from: number, what: unknown) {
    const m = what as Say, p = this.h.people().get(from), l = this.links.get(from);
    if (!m || typeof m !== 'object' || !p) return;
    if (m.k === 'bye') { if (l) { this.drop(l); this.wait(from); } return; }
    if (m.k === 'call' || m.k === 'offer') {
      const welcome = !this.muted.has(from) && !!this.ctx && this.can && !document.hidden && (l || this.links.size < LET_IN);
      if (!welcome) return this.h.say(from, { k: 'bye' });
      // (they ask again although there is a link: they have lost theirs)
      if (m.k === 'call') { if (this.h.you() < from && (!l || performance.now() - l.born > 4000)) { if (l) this.drop(l); this.call(from); } return; }
      if (this.h.you() < from || typeof m.sdp !== 'string') return;
      if (l) this.drop(l);
      const a = this.make(from, m.n);
      return void this.step(a, async () => {
        await a.pc.setRemoteDescription({ type: 'offer', sdp: m.sdp });
        const t = a.pc.getTransceivers()[0];
        t.direction = 'sendrecv'; a.sender = t.sender;
        await this.mouth(a);
        await this.met(a);
        await a.pc.setLocalDescription(await a.pc.createAnswer());
        this.h.say(from, { k: 'answer', n: a.n, sdp: this.self(a) });
        a.told = true; this.post(a);
        await this.thin(a);
      });
    }
    if (!l || m.n !== l.n) return;
    if (m.k === 'answer' && typeof m.sdp === 'string') void this.step(l, async () => { await l.pc.setRemoteDescription({ type: 'answer', sdp: m.sdp }); await this.met(l); await this.thin(l); });
    else if (m.k === 'ice' && Array.isArray(m.c)) for (const c of m.c.slice(0, 40)) if (l.early) l.early.push(c); else void l.pc.addIceCandidate(c).catch(() => {});
  }

  /** now that they have described themselves, the addresses that came early count */
  private async met(l: Link) {
    const early = l.early ?? [];
    l.early = null;
    for (const c of early) await l.pc.addIceCandidate(c).catch(() => {});
  }

  /** their voice, on its way to your ears */
  private attach(l: Link, stream: MediaStream) {
    if (!this.ctx || l.ear) return;
    // (one browser only brings a voice in if something plays it, silent though it is)
    const audio = new Audio();
    audio.muted = true; audio.srcObject = stream; audio.setAttribute('playsinline', '');
    void audio.play().catch(() => {});
    const from = this.ctx.createMediaStreamSource(stream), gain = new GainNode(this.ctx, { gain: 0 }), side = new StereoPannerNode(this.ctx);
    from.connect(gain).connect(side).connect(this.master!);
    l.ear = { audio, from, gain, side };
  }

  private drop(l: Link, tell = false) {
    if (this.links.get(l.id) === l) this.links.delete(l.id);
    clearTimeout(l.timer);
    const { pc, ear } = l;
    pc.onicecandidate = pc.ontrack = pc.onconnectionstatechange = null;
    pc.close();
    if (ear) { ear.from.disconnect(); ear.gain.disconnect(); ear.side.disconnect(); ear.audio.pause(); ear.audio.srcObject = null; l.ear = null; }
    if (tell) this.h.say(l.id, { k: 'bye' });
  }
}

/** an iPhone has to know that the page listens as well, or the microphone stays shut; and after that that it only plays */
function session(type: string) { const s = (navigator as { audioSession?: { type: string } }).audioSession; if (s) s.type = type; }
