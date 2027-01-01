// The jeep's sound, from the game's side: it reads the physics, tells the audio thread (sound.worklet.ts) what the jeep
// is doing, and keeps the volume. What it all sounds like is in jeepsound.ts.
import * as THREE from 'three';
import url from './sound.worklet.ts?worker&url';
import { JeepSound, SIG, SIGNALS, TAPS } from './jeepsound';
import { PHONE } from './quality';
import { wetOf } from './trail';
import { gustAt } from './wind';
import type { Ride } from './ride';
import type { Controls } from './vehicle';

const { clamp, smoothstep } = THREE.MathUtils;
/** how much louder it all comes out of a phone, after loud and soft have come closer together */
const SMALL = 0.8;
const _d = new THREE.Vector3(), _r = new THREE.Vector3();

export class Sound {
  horn = false;
  /** switched on */
  engine = true;
  /** the air rushing out of a tyre, 0..1; and the last knock of the tools (jeepsound.ts, TAP) */
  leak = 0;
  private tool = 0;
  private ctx: AudioContext | null = null;
  /** hands it what the vehicle is doing; null while there is no sound yet */
  private tell: ((p: Float32Array) => void) | null = null;
  node: AudioNode | null = null; // (kept: some browsers drop one that nobody holds, and it falls silent)
  private way = 'not yet';
  private out: GainNode | null = null;
  private p = new Float32Array(SIGNALS);
  // the hardest knocks since the last frame (the physics runs several steps a frame)
  private bump = 0;
  private crash = 0;
  private scrape = 0;
  // the engine's pull, over the frame: at its rev limit it cuts in and out many times a second, and one reading a frame
  // of that comes out as a stutter
  private load = 0;
  private steps = 0;
  // kept between visits
  /** how loud all of it is, 0..1 */
  get loudness() { return this.muted ? 0 : this.volume ** 2; }
  private soft = 1;
  /** softer for now, while somebody talks to you (together/): so much of it */
  duck(k: number) {
    if (k === this.soft) return;
    this.soft = k;
    if (this.ctx && this.out) this.out.gain.setTargetAtTime(this.volume ** 2 * k, this.ctx.currentTime, 0.12);
  }
  private volume = clamp(Number(localStorage.getItem('jullay.volume') ?? (PHONE ? 1 : 0.8)) || 0, 0, 1);
  /** the game stands still (the photo mode) */
  private held = false;
  private muted = localStorage.getItem('jullay.muted') === '1';

  constructor() {
    document.addEventListener('visibilitychange', () => this.wake());
  }

  /** Made ready while the game loads, silent: to open it takes a phone a tenth of a second, and on the first tap the camera is
   *  already swinging round. */
  prepare() { if (!this.ctx && !this.muted && window.AudioContext) try { this.open(); } catch { /* (then on the first tap) */ } }

  /** browsers only allow sound after a key or a click: call this on each one */
  start() {
    // (an iPhone wants it woken during a tap, once, or not at all: so also when it has to wait after that)
    if (this.ctx) { if (!this.muted && this.ctx.state !== 'running') void this.ctx.resume(); return this.wake(); }
    if (this.muted || !window.AudioContext) return;
    this.open();
  }

  private open() {
    // (a little delay is fine for an engine, and keeps it from crackling when the laptop is busy; a phone is busier still)
    const ctx = (this.ctx = new AudioContext({ latencyHint: PHONE ? 0.06 : 0.03 }));
    // (an iPhone with its silent switch on lets no page be heard, unless the page says that it is there to be listened to)
    const session = (navigator as { audioSession?: { type: string } }).audioSession;
    if (session) session.type = 'playback';
    const use = (node: AudioNode, way: string, tell: (p: Float32Array) => void) => {
      this.out = new GainNode(ctx, { gain: this.volume ** 2 * this.soft });
      (PHONE ? this.small(ctx, node) : node).connect(this.out).connect(ctx.destination);
      this.node = node; this.tell = tell; this.way = way;
      this.wake();
    };
    // browsers have the audio thread only on https and on this computer itself. Without it the same sound is made here,
    // between two pictures: more work for the game, and a little later
    const here = () => {
      const jeep = new JeepSound(ctx.sampleRate, PHONE), node = ctx.createScriptProcessor(4096, 1, 2);
      node.onaudioprocess = ({ outputBuffer: o }) => jeep.render(o.getChannelData(0), o.getChannelData(1));
      use(node, 'made between pictures', (p) => jeep.set(p));
    };
    if (!ctx.audioWorklet) return here();
    ctx.audioWorklet.addModule(url).then(() => {
      const node = new AudioWorkletNode(ctx, 'jeep', { numberOfInputs: 0, outputChannelCount: [2], processorOptions: { phone: PHONE } });
      use(node, 'audio thread', (p) => node.port.postMessage(p));
    }).catch((e) => { console.warn('no audio thread:', e); here(); });
  }

  /** A phone's speaker plays next to nothing below 500 Hz, where most of an engine is. What it can play has been brought up already,
   *  each sound in its own way (jeepsound.ts, lift); here loud and soft only come closer together, gently: pressed harder, the
   *  stones under the tyres come out as loud as the engine and hiss. */
  private small(ctx: AudioContext, node: AudioNode) {
    const even = new DynamicsCompressorNode(ctx, { threshold: -26, knee: 14, ratio: 3, attack: 0.012, release: 0.3 });
    // (a hard knock still comes out too loud for any speaker: rounded off, not cut off)
    const soft = new WaveShaperNode(ctx, { curve: Float32Array.from({ length: 513 }, (_, i) => Math.tanh(i / 128 - 2)) });
    return node.connect(even).connect(new GainNode(ctx, { gain: SMALL })).connect(soft);
  }

  /** what became of it, for the box of ?speed=1 (speednote.ts) */
  get says() { return `sound: ${this.muted ? 'off' : this.way}, ${this.ctx?.state ?? 'waiting for a tap'}, ${Math.round(this.volume * 100)}%`; }

  /** run or rest: no sound from a hidden tab, and no work for a muted one */
  private wake() {
    if (!this.ctx) return;
    if (this.muted || this.held || document.hidden) void this.ctx.suspend(); else void this.ctx.resume();
  }

  hold(on: boolean) { this.held = on; this.wake(); }

  toggleMute() {
    this.muted = !this.muted;
    localStorage.setItem('jullay.muted', this.muted ? '1' : '0');
    this.start();
    return this.muted ? 'Sound: off' : `Sound: ${Math.round(this.volume * 100)}%`;
  }

  louder(by: number) {
    if (this.muted) return by > 0 ? this.toggleMute() : 'Sound: off';
    this.volume = clamp(Math.round((this.volume + by) * 10) / 10, 0, 1);
    localStorage.setItem('jullay.volume', String(this.volume));
    if (this.ctx && this.out) this.out.gain.setTargetAtTime(this.volume ** 2 * this.soft, this.ctx.currentTime, 0.03); // (squared: even steps to the ear)
    return `Sound: ${Math.round(this.volume * 100)}%`;
  }

  /** a noise of the fireworks (bangs.ts, BANG): not more than one a frame */
  bang({ kind, loud, pan }: { kind: number; loud: number; pan: number }) {
    const { p } = this;
    p[SIG.bang] = ((Math.floor(p[SIG.bang] / TAPS) + 1) % 1000) * TAPS + kind; p[SIG.bangLoud] = loud; p[SIG.bangPan] = pan;
  }
  /** the camp fire (camp.ts): where it is, and how loud (0..1) */
  hearth = { at: new THREE.Vector3(), loud: 0 };
  /** a knock of the tools (TAP) */
  tap(kind: number) { this.tool = ((Math.floor(this.tool / TAPS) + 1) % 1000) * TAPS + kind; }

  /** after each step of the physics */
  feel(jeep: Ride, dt: number) {
    const p = jeep.phys;
    for (const w of p.wheels) if (w.contact) this.bump = Math.max(this.bump, Math.min(6, (w.prevLen - w.len) / dt));
    this.crash = Math.max(this.crash, p.crash);
    this.scrape = Math.max(this.scrape, p.scrape);
    this.load += p.load; this.steps++;
  }

  /** once a frame */
  update(jeep: Ride, ctl: Controls, altitude: number, camera: THREE.Camera, cab: boolean) {
    if (this.tell && this.ctx?.state === 'running') {
      const p = this.p, V = jeep.phys;
      let tar = 0, gravel = 0, land = 0, ice = 0, mud = 0, snow = 0, stones = 0, squeal = 0, slide = 0, depth = 0, wheel = 0, flat = 0;
      for (const w of V.wheels) {
        depth = Math.max(depth, w.g.water);
        wheel += (Math.abs(w.rate) * V.spec.wr) / 4;
        if (!w.contact) continue;
        flat = Math.max(flat, w.flat);
        const loose = smoothstep(w.g.dirt, 0.2, 0.7), l = w.g.lies;
        if (l) { ice += 0.25 * l.ice; mud += 0.25 * l.mud; snow += 0.25 * l.snow; stones += 0.25 * l.stones; gravel += 0.25 * loose * (1 - wetOf(l)); }
        else if (!w.g.road) land += 0.25; else { tar += 0.25 * (1 - loose); gravel += 0.25 * loose; }
        if (w.g.road && w.g.dirt < 0.45) squeal = Math.max(squeal, w.slip); else slide = Math.max(slide, w.slip);
      }
      const d = _d.subVectors(camera.position, jeep.pos), far = Math.max(d.length(), 1);
      const side = -d.dot(_r.setFromMatrixColumn(camera.matrixWorld, 0)) / far;
      p[SIG.rpm] = V.rpm; if (this.steps) p[SIG.load] = this.load / this.steps; p[SIG.speed] = V.v.length(); p[SIG.wheel] = wheel; p[SIG.gear] = V.gear;
      p[SIG.tar] = tar; p[SIG.gravel] = gravel; p[SIG.land] = land; p[SIG.squeal] = squeal; p[SIG.slide] = slide;
      p[SIG.ice] = ice; p[SIG.mud] = mud; p[SIG.snow] = snow; p[SIG.stones] = stones;
      p[SIG.depth] = Math.max(0, depth); p[SIG.afloat] = V.afloat;
      p[SIG.bump] = this.bump; p[SIG.crash] = this.crash; p[SIG.scrape] = this.scrape;
      p[SIG.height] = smoothstep(altitude, 3300, 5400);
      p[SIG.cab] = cab ? 1 : 0; p[SIG.behind] = 0.5 - (0.5 * d.dot(V.fwd)) / far; p[SIG.pan] = clamp(side, -1, 1); p[SIG.near] = clamp((8 / far) ** 0.7, 0.3, 1.25);
      p[SIG.horn] = this.horn ? 1 : 0; p[SIG.handbrake] = ctl.handbrake && V.v.length() < 0.5 ? 1 : 0; p[SIG.engine] = this.engine ? 1 : 0;
      const h = this.hearth;
      p[SIG.hearth] = 0;
      if (h.loud > 0) {
        const f = _d.subVectors(camera.position, h.at), away = Math.max(f.length(), 1);
        p[SIG.hearth] = h.loud * Math.min(1, (2 / away) ** 1.3); p[SIG.hearthPan] = clamp(-f.dot(_r.setFromMatrixColumn(camera.matrixWorld, 0)) / away, -1, 1);
      }
      p[SIG.flat] = flat; p[SIG.leak] = this.leak; p[SIG.tool] = this.tool; p[SIG.gust] = gustAt(camera.position.x, camera.position.z); p[SIG.motor] = jeep.kind.motor ?? 0;
      this.tell(p);
    }
    this.bump = this.crash = this.scrape = this.load = this.steps = 0;
  }
}
