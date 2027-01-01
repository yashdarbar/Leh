// What you hear of the others: their engines going by, and their horns. The engine is the game's own (jeepsound.ts), a second
// and a half of it for each kind of vehicle, made when the first of that kind comes near and played faster or slower. The
// nearest few only: behind them nobody would be made out anyway.
import { JeepSound, SIG, SIGNALS } from '../jeepsound';
import { clamp, smoothstep } from '../noise';
import { PHONE } from '../quality';
import type { Person } from './person';
import type { Voice } from './voice';

/** how many engines at once, and how far engines and horns can be heard (m) */
const ENGINES = PHONE ? 2 : 4, ENGINE_TO = 130, HORN_TO = 420;
/** how long the piece is (s; a whole number of turns at the speeds below), and how long it runs over into itself */
const LONG = 1.6, OVER = 0.12;
/** of each kind: the engine's number; how fast it turns idling, in the piece that is made, when it changes up and at most
 *  (rpm); what it turns for each metre of road in each gear (rpm per m/s); its horn */
const gears = (wr: number, final: number, ...g: number[]) => g.map((q) => (q * final * 30) / (Math.PI * wr));
const KINDS: Record<string, { motor: number; idle: number; at: number; lot: number; top: number; gears: number[]; horn: number[] }> = {
  jeep: { motor: 0, idle: 850, at: 1800, lot: 2650, top: 4300, gears: gears(0.42, 6.6, 3, 1.9, 1.35, 1, 0.78), horn: [396, 498] },
  motorcycle: { motor: 1, idle: 1500, at: 3000, lot: 4600, top: 8800, gears: gears(0.34, 7, 3.3, 2.25, 1.7, 1.36, 1.13, 0.96), horn: [442] },
  van: { motor: 2, idle: 750, at: 1500, lot: 2250, top: 3600, gears: gears(0.42, 5.4, 3.6, 2.1, 1.4, 1, 0.8), horn: [311, 392] },
  pickup: { motor: 3, idle: 800, at: 1800, lot: 2550, top: 4200, gears: gears(0.42, 6.1, 3.2, 2, 1.38, 1, 0.74), horn: [349, 440] },
};

interface Near { kind: string; from: AudioBufferSourceNode; gain: GainNode; side: StereoPannerNode; rpm: number; far: number; seen: boolean }
interface Horn { from: OscillatorNode[]; gain: GainNode; side: StereoPannerNode }

export class Noises {
  private near = new Map<number, Near>();
  private horns = new Map<number, Horn>();
  private loops: Record<string, AudioBuffer | 'coming'> = {};
  private out: GainNode | null = null;

  constructor(private voice: Voice) {}

  /** loud: how loud the game is (0..1) */
  update(people: Iterable<Person>, dt: number, loud: number) {
    const { voice } = this, ctx = voice.ctx;
    if (!ctx || ctx.state !== 'running') return;
    if (!this.out) {
      this.out = new GainNode(ctx, { gain: 0 });
      // (a small speaker plays nothing of an engine but its upper half: sound.ts)
      if (PHONE) this.out.connect(new BiquadFilterNode(ctx, { type: 'highshelf', frequency: 700, gain: 12 })).connect(new DynamicsCompressorNode(ctx, { threshold: -24, knee: 12, ratio: 6 })).connect(ctx.destination);
      else this.out.connect(ctx.destination);
    }
    const t = ctx.currentTime;
    this.out.gain.setTargetAtTime(loud, t, 0.05);
    const close: [number, Person][] = [];
    for (const n of this.near.values()) n.seen = false;
    for (const p of people) {
      const d = voice.far(p);
      // --- the horn
      const h = this.horns.get(p.id), on = p.now.horn && d < HORN_TO;
      if (on && !h) this.blow(ctx, p, d); else if (!on && h) this.hush(p.id, h, t);
      // --- the engine (on foot they have switched it off)
      if (d < ENGINE_TO && !p.now.foot) close.push([d, p]);
    }
    for (const id of this.horns.keys()) if (![...people].some((p) => p.id === id)) this.hush(id, this.horns.get(id)!, t);
    close.sort((a, b) => a[0] - b[0]);
    for (const [d, p] of close.slice(0, ENGINES)) this.run(ctx, p, d, dt, t);
    for (const [id, n] of this.near) if (!n.seen) { this.near.delete(id); n.gain.gain.setTargetAtTime(0, t, 0.1); n.from.stop(t + 0.6); }
  }

  end() {
    for (const n of this.near.values()) n.from.stop();
    for (const [id, h] of this.horns) this.hush(id, h, this.voice.ctx!.currentTime);
    this.near.clear();
  }

  private run(ctx: AudioContext, p: Person, d: number, dt: number, t: number) {
    const kind = KINDS[p.ride] ? p.ride : 'jeep', K = KINDS[kind], loop = this.loops[kind];
    if (!loop) { void this.make(ctx, kind); return; }
    if (loop === 'coming') return;
    let n = this.near.get(p.id);
    if (n && n.kind !== kind) { n.from.stop(); this.near.delete(p.id); n = undefined; }
    if (!n) {
      const from = new AudioBufferSourceNode(ctx, { buffer: loop, loop: true }), gain = new GainNode(ctx, { gain: 0 }), side = new StereoPannerNode(ctx);
      from.connect(gain).connect(side).connect(this.out!);
      from.start(0, Math.random() * LONG);
      this.near.set(p.id, (n = { kind, from, gain, side, rpm: K.idle, far: d, seen: true }));
    }
    n.seen = true;
    const v = p.now.vel.length(), g = K.gears.find((q) => q * v < K.lot) ?? K.gears[K.gears.length - 1], rpm = clamp(g * v, K.idle, K.top);
    n.rpm += (rpm - n.rpm) * Math.min(1, dt * 6);
    // (coming towards you it sounds higher, and lower when it has gone by)
    const away = clamp((d - n.far) / Math.max(dt, 0.004), -45, 45);
    n.far = d;
    const pull = clamp((n.rpm - K.idle) / (K.lot - K.idle), 0, 1);
    n.from.playbackRate.setTargetAtTime((n.rpm / K.at) * (340 / (340 + away)), t, 0.05);
    n.gain.gain.setTargetAtTime((0.5 + 0.6 * pull) * Math.min(1.1, (8 / Math.max(d, 1)) ** 0.95) * (1 - smoothstep(ENGINE_TO * 0.55, ENGINE_TO, d)), t, 0.07);
    n.side.pan.setTargetAtTime(this.voice.side(p) * 0.8, t, 0.07);
  }

  private blow(ctx: AudioContext, p: Person, d: number) {
    const gain = new GainNode(ctx, { gain: 0 }), side = new StereoPannerNode(ctx, { pan: this.voice.side(p) * 0.8 }), low = new BiquadFilterNode(ctx, { type: 'lowpass', frequency: 2600 - 1700 * (d / HORN_TO) });
    const from = (KINDS[p.ride] ?? KINDS.jeep).horn.map((frequency) => new OscillatorNode(ctx, { type: 'sawtooth', frequency }));
    for (const o of from) { o.connect(low); o.start(); }
    low.connect(gain).connect(side).connect(this.out!);
    gain.gain.setTargetAtTime(0.16 * Math.min(1, (12 / Math.max(d, 1)) ** 0.8) * (1 - smoothstep(HORN_TO * 0.6, HORN_TO, d)), ctx.currentTime, 0.012);
    this.horns.set(p.id, { from, gain, side });
  }
  private hush(id: number, h: Horn, t: number) {
    this.horns.delete(id);
    h.gain.gain.cancelScheduledValues(t); h.gain.gain.setTargetAtTime(0, t, 0.03);
    for (const o of h.from) o.stop(t + 0.3);
  }

  /** a piece of that engine, a little at a time between the pictures */
  private async make(ctx: AudioContext, kind: string) {
    this.loops[kind] = 'coming';
    const sr = ctx.sampleRate, s = new JeepSound(sr), p = new Float32Array(SIGNALS), B = 128;
    p[SIG.motor] = KINDS[kind].motor; p[SIG.engine] = 1; p[SIG.rpm] = KINDS[kind].at; p[SIG.load] = 0.45; p[SIG.gear] = 1; p[SIG.behind] = 0.7; p[SIG.near] = 1;
    // (started, and settled)
    const skip = Math.round(3.2 * sr / B) * B, want = Math.round((LONG + OVER) * sr), L = new Float32Array(Math.ceil((skip + want) / B) * B), R = new Float32Array(B);
    for (let o = 0; o < L.length; ) {
      const until = performance.now() + 2;
      while (o < L.length && performance.now() < until) { s.set(p); s.render(L.subarray(o, o + B), R); o += B; }
      await new Promise((r) => setTimeout(r, 12));
    }
    const n = Math.round(LONG * sr), over = Math.round(OVER * sr), b = new AudioBuffer({ length: n, sampleRate: sr }), out = b.getChannelData(0);
    for (let i = 0; i < n; i++) out[i] = L[skip + i];
    // (its end runs over into its beginning)
    for (let i = 0; i < over; i++) { const k = i / over; out[i] = L[skip + i] * Math.sqrt(k) + L[skip + n + i] * Math.sqrt(1 - k); }
    this.loops[kind] = b;
  }
}
