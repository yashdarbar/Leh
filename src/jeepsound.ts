// What the jeep sounds like, worked out sample by sample. Nothing is recorded: every sound is built from what makes it.
//
// The engine is a four-cylinder turbo diesel. Each cylinder fires in its turn (twice per turn of the crank for the
// four of them), and every firing does two things: the hot gas leaves as a puff down the exhaust, a pipe with its own
// echo and a silencer at the end, and the bang rings the iron of the block, which is the diesel's knock. No two
// cylinders are quite alike and no two bangs are the same, which is what keeps it from sounding like an organ.
// The turbo, the fan, the gears and the starter motor sit on top.
//
// The tyres hum on tar, crunch on gravel (hundreds of small stones a second, each a tick of its own), knock over
// rocks and squeal when they slide. Then the wind, the water, the springs, the body hitting things, and the horn.
//
// The motorcycle (SIG.motor 1) has an engine of its own, one cylinder (Single); the rest it shares with the jeep, lighter.
// The camper van (SIG.motor 2) has a bigger, slower one of the jeep's kind: the same four cylinders, by other numbers (FOUR).
// So has the pickup (SIG.motor 3): a little smoother and deeper than the jeep.
//
// This file knows nothing of the browser: sound.worklet.ts runs it on the browser's audio thread, so a slow frame
// never makes it stutter, and it can be run and measured on its own.

/** what the game tells it, every frame */
export const SIG = {
  rpm: 0, load: 1, speed: 2, wheel: 3, gear: 4,
  /** how much of the jeep stands on each kind of ground, 0..1 */
  tar: 5, gravel: 6, land: 7,
  /** tyres sliding, m/s: on tar, on loose ground */
  squeal: 8, slide: 9,
  depth: 10, afloat: 11,
  /** the hardest knock since the last frame: the springs (m/s), the body (m/s); and the body scraping (m/s) */
  bump: 12, crash: 13, scrape: 14,
  /** 0 in the valley .. 1 on the highest passes */
  height: 15,
  /** where you listen from: in the cab, behind it (1) or in front (0), to one side (-1..1), how loud from there */
  cab: 16, behind: 17, pan: 18, near: 19,
  horn: 20, handbrake: 21,
  /** 1 while the engine is switched on */
  engine: 22,
  /** a flat tyre rolling, 0..1; the air rushing out of it, 0..1; and the hands at work on it, or your feet: the number
   *  changes with every knock, and what is left of it after TAPS says which (TAP) */
  flat: 23, leak: 24, tool: 25,
  /** the gust going by, as in the grass and the flags (wind.ts): 0 in a lull, about 1 in a gust */
  gust: 26,
  /** whose engine it is: 0 the jeep's, 1 one big cylinder (the motorcycle), 2 a big slow diesel (the van), 3 the pickup's diesel */
  motor: 27,
  /** what lies on the trail above Spangmik (trail.ts), and how much of the vehicle stands on it, 0..1 */
  ice: 28, mud: 29, snow: 30, stones: 31,
  /** the fireworks at midnight: a number that changes with every noise of theirs (what is left of it after TAPS says which:
   *  BANG), how loud it still is where you are (1: a hundred metres off), and from which side it comes */
  bang: 32, bangLoud: 33, bangPan: 34,
} as const;
export const SIGNALS = 35;
/** the sounds of changing a wheel; and a step on foot, on gravel, on stone or in water */
export const TAP = { nut: 1, jack: 2, wheel: 3, iron: 4, down: 5, step: 6, stone: 7, wade: 8, soft: 9, snow: 10, mud: 11 } as const;
export const TAPS = 16;
/** a shell leaving its tube, one bursting, and the crackling sparks at the end of some */
export const BANG = { lift: 1, burst: 2, sparks: 3 } as const;

const LEVEL = 0.8; // the whole mix
/** a four-cylinder diesel, by its numbers */
interface Four {
  /** rpm: idling, and the most (the same as in jeep.ts, van.ts and pickup.ts; not imported: that would bring the whole of three.js onto the audio thread) */
  idle: number; top: number;
  /** no two cylinders are the same: how strong each is, and how much later (seconds) its puff arrives, as their pipes differ in length */
  strong: number[]; late: number[];
  /** how uneven the bangs are; the pipe, there and back: from the engine to its tail, and to the silencer (seconds) */
  rough: number; pipe: [number, number];
  /** how much of it is deep, and how much a small speaker can play, against the jeep's */
  deep: number; warm: number;
  /** what the silencer lets by (Hz, idling and pulling hard), and how loud the knock is */
  mute: [number, number]; knock: number;
  /** the notes of the block's iron and of the hollow body over the pipe, against the jeep's */
  iron: number; body: number;
  /** the turbo: from what rpm it blows, and its note when hardly turning; the fan's note against the jeep's, and how loud */
  blow: [number, number]; whistle: number; fan: [number, number];
  /** the starter: how fast it turns the engine, how long until that catches, its note, and the jump when it has caught */
  crank: number; catch: number; saw: number; flare: number;
  /** the two notes of the horn */
  horn: [number, number];
}
const FOUR: { [motor: number]: Four } = {
  0: { idle: 850, top: 4200, strong: [1.2, 0.85, 1.08, 0.87], late: [0, 0.0009, 0.0014, 0.0004], rough: 0.1, pipe: [0.0102, 0.0027], deep: 1, warm: 1, mute: [380, 900], knock: 1, iron: 1, body: 1,
    blow: [1150, 2500], whistle: 1500, fan: [1, 1], crank: 235, catch: 0.72, saw: 590, flare: 620, horn: [396, 498] },
  2: { idle: 750, top: 3600, strong: [1.12, 0.9, 1.16, 0.82], late: [0, 0.0014, 0.0006, 0.002], rough: 0.13, pipe: [0.0149, 0.0036], deep: 0.72, warm: 1.5, mute: [330, 720], knock: 1.3, iron: 0.8, body: 0.76,
    blow: [1050, 1900], whistle: 1250, fan: [0.8, 1.5], crank: 195, catch: 0.9, saw: 470, flare: 480, horn: [311, 392] },
  3: { idle: 800, top: 4100, strong: [1.08, 0.92, 1.05, 0.9], late: [0, 0.0006, 0.0003, 0.001], rough: 0.07, pipe: [0.0123, 0.003], deep: 0.9, warm: 1.12, mute: [350, 800], knock: 0.72, iron: 1.12, body: 0.9,
    blow: [1200, 2300], whistle: 1900, fan: [1.12, 0.8], crank: 250, catch: 0.6, saw: 640, flare: 560, horn: [349, 440] },
};
/** the iron of the block, the knock (broad bands, or it would ring like bells); the hollow of the body and floor over the exhaust */
const BLOCK = [[880, 1.5], [1480, 1.8], [1960, 5], [2700, 1.5], [4600, 1.2]], HOLLOW = [[140, 1.2], [290, 1.3], [520, 1.3]];
// the body's panels, tapped: note, how long it rings, how loud
const PLATE = [[205, 0.05, 0.8], [331, 0.042, 0.75], [517, 0.036, 0.7], [866, 0.028, 0.6], [1430, 0.02, 0.5], [2510, 0.012, 0.4]];
// and the notes of a whole car's worth of them, for a crash or a scrape: many, and in no order an ear could follow
const PANEL = [97, 131, 158, 203, 239, 287, 331, 402, 467, 559, 640, 777, 911, 1090, 1310];
/** how long such a panel rings, seconds: hardly at all, lined and full of doors as it is */
const dead = (f: number) => 0.003 + 4.4 / (f + 60);
const IRON = [0.95, 0.75, 0.4, 0.38, 0.2];
const N = 32; // worked out in blocks of this many samples
const TAU = Math.PI * 2;
const clamp = (x: number, a: number, b: number) => (x < a ? a : x > b ? b : x);
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const smooth = (x: number, a: number, b: number) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
/** soft limit: straight through when quiet, never past 1 */
const soft = (x: number) => { const c = x < -3 ? -3 : x > 3 ? 3 : x; return (c * (27 + c * c)) / (27 + 9 * c * c); };

/** something that rings when struck: a damped sine, `decay` seconds down to a third */
class Ring {
  private a1 = 0; private a2 = 0; private g = 0; private y1 = 0; private y2 = 0;
  constructor(private sr: number, f: number, decay: number, gain = 1) { this.tune(f, decay, gain); }
  tune(f: number, decay: number, gain = 1) {
    const r = Math.exp(-1 / (decay * this.sr)), w = (TAU * Math.min(f, this.sr * 0.45)) / this.sr;
    this.a1 = 2 * r * Math.cos(w); this.a2 = -r * r; this.g = gain * Math.sin(w);
  }
  tick(x: number) {
    const y = x + 1e-18 + this.a1 * this.y1 + this.a2 * this.y2; // (never quite silent: numbers too small to hold are slow)
    this.y2 = this.y1; this.y1 = y;
    return y * this.g;
  }
}

/** a band of sound round f, wide for a small q; `low` is everything under f */
class Band {
  private a1 = 0; private a2 = 0; private a3 = 0; private k = 1; private c1 = 0; private c2 = 0;
  low = 0;
  constructor(private sr: number, f = 1000, q = 0.7) { this.set(f, q); }
  set(f: number, q: number) {
    const g = Math.tan((Math.PI * clamp(f, 10, this.sr * 0.45)) / this.sr);
    this.k = 1 / q; this.a1 = 1 / (1 + g * (g + this.k)); this.a2 = g * this.a1; this.a3 = g * this.a2;
  }
  tick(x: number) {
    const v3 = x - this.c2, v1 = this.a1 * this.c1 + this.a2 * v3, v2 = this.c2 + this.a2 * this.c1 + this.a3 * v3;
    this.c1 = 2 * v1 - this.c1; this.c2 = 2 * v2 - this.c2;
    this.low = v2;
    return v1 * this.k;
  }
}

/** The jeep running into something, or coming down on its roof. Three things make it a car and not a dropped plate: the
 *  weight (a low blow whose note falls), steel that folds up in many small steps instead of ringing once, and panels with
 *  so many notes, so close together and so soon dead, that no single one can be picked out. Then the bits settle. */
class Crash {
  private seed = 90121;
  private hard = 0; private quiet = 1;
  private blow = 0; private blowT = 0; private blowPh = 0; private kBlow = 0;
  private go = 0; private kGo = 0; private fold = 0;
  private rest = 0; private drop = 0; private grit = 0;
  private panels: Ring[]; private c1: Band; private c2: Band; private c3: Band; private c4: Band; private d1: Band; private g1: Band;
  /** 1: a motorcycle, which has less weight to throw about */
  light = 0;
  private kFold: number; private kRest: number; private kDrop: number; private kGrit: number;
  constructor(private sr: number) {
    const band = (f: number, q: number) => new Band(sr, f, q), k = (t: number) => Math.exp(-1 / (t * sr));
    this.panels = PANEL.map((f) => new Ring(sr, f, 0.03));
    this.c1 = band(210, 0.6); this.c2 = band(560, 0.55); this.c3 = band(1500, 0.55); this.c4 = band(3600, 0.6); this.d1 = band(300, 0.6); this.g1 = band(1700, 0.5);
    this.kFold = k(0.012); this.kRest = k(0.24); this.kDrop = k(0.018); this.kGrit = k(0.003);
  }
  private r01() { return (this.seed = (Math.imul(this.seed, 1664525) + 1013904223) | 0) * 2.3283064365386963e-10 + 0.5; }
  get on() { return this.quiet < 0.25; }
  /** hit something: k from 0 (a touch) to 1 */
  hit(k: number) {
    const { sr } = this;
    this.quiet = 0;
    this.hard = Math.max(k, this.on ? this.hard * 0.6 : 0);
    if (k > this.blow) { this.blow = k; this.blowT = 0; this.blowPh = 0; this.kBlow = Math.exp(-1 / ((0.05 + 0.06 * k) * sr)); }
    // the harder the hit, the longer the steel goes on folding
    this.go = Math.max(this.go, k); this.kGo = Math.exp(-1 / ((0.02 + 0.1 * k) * sr));
    this.fold = Math.max(this.fold, 1.15 * k);
    this.rest = Math.max(this.rest, clamp((k - 0.22) / 0.78, 0, 1));
    // a different dent each time
    for (const [j, f] of PANEL.entries()) this.panels[j].tune(f * (0.9 + 0.2 * this.r01()), dead(f) * (0.8 + 0.4 * this.r01()), 0.75 + 0.5 * this.r01());
  }
  tick() {
    const { sr, hard } = this, w = this.r01() * 2 - 1, w2 = this.r01() * 2 - 1, u = this.r01();
    // each fold is a small crash of its own
    if (u < (85 * Math.min(1, this.go * 12)) / sr) this.fold += this.go * (0.25 + 0.75 * this.r01());
    this.go *= this.kGo; this.fold *= this.kFold;
    const e = this.fold + 0.3 * this.go, x = w * e;
    // what falls and settles afterwards: dull knocks, and dirt
    if (u > 1 - (11 * Math.min(1, this.rest * 8)) / sr) this.drop += this.rest * (0.15 + 0.4 * this.r01());
    if (u > 0.4 && u < 0.4 + (170 * Math.min(1, this.rest * 8)) / sr) this.grit += this.rest * this.r01() ** 2;
    this.rest *= this.kRest; this.drop *= this.kDrop; this.grit *= this.kGrit;
    let p = 0;
    // (only the big dull ones answer to what falls: the small ones would tinkle)
    const struck = x + w * this.drop * 0.5;
    for (let j = 0; j < this.panels.length; j++) p += this.panels[j].tick(j < 6 ? struck : x);
    const steel = 2.6 * this.c1.tick(x) + 2 * this.c2.tick(x) + (0.35 + 0.85 * hard) * this.c3.tick(w2 * e) + (0.02 + 0.16 * hard) * this.c4.tick(w2 * e);
    // the blow: from a slap down to the weight of the whole jeep, driven hard enough that a small speaker has something to play
    this.blowT += 1 / sr;
    this.blowPh += ((56 + 16 * (1 - hard) + 125 * Math.exp(-this.blowT / 0.035)) * (1 + 0.5 * this.light)) / sr;
    this.blow *= this.kBlow;
    const b = soft(2.6 * this.blow * Math.sin(TAU * this.blowPh));
    this.d1.tick(w * this.drop);
    const y = (0.3 + 0.95 * hard) * (0.45 * (1 - 0.45 * this.light) * b + 0.85 * soft(3.2 * steel + 0.045 * p) + 0.9 * this.d1.low + 0.12 * this.g1.tick(w2 * this.grit));
    this.quiet += 1 / sr;
    if (Math.abs(y) > 0.002) this.quiet = 0;
    return y;
  }
}

/** One noise of a firework, from its beginning until it has died away. A burst is a short, hard crack and a boom under it, with
 *  the air going on for a moment; the further off, the duller. */
class Bang {
  on = false;
  left = 0; right = 0;
  private seed = 7001;
  private kind = 0; private t = 0; private k = 0; private fc = 0; private lp = 0; private lp2 = 0; private ph = 0; private tick1 = 0; private spark: Band;
  constructor(private sr: number) { this.spark = new Band(sr, 2600, 0.8); }
  private rnd() { return (this.seed = (Math.imul(this.seed, 1664525) + 1013904223) | 0) * 4.656612873077393e-10; }
  go(kind: number, loud: number, pan: number) {
    this.on = true; this.kind = kind; this.t = this.ph = this.tick1 = 0; this.k = loud;
    this.fc = lerp(420, 3400, clamp(loud, 0, 1));
    this.left = 1 - 0.6 * Math.max(0, pan); this.right = 1 + 0.6 * Math.min(0, pan);
  }
  tick() {
    const { sr, k, kind } = this, t = (this.t += 1 / sr), w = this.rnd();
    if (kind === BANG.sparks) {
      if (t > 1.5) { this.on = false; return 0; }
      // (many small cracks, thick at first and then fewer)
      const many = Math.min(1, t / 0.15) * (1 - t / 1.5);
      if (this.rnd() * 0.5 + 0.5 < (75 * many) / sr) this.tick1 = 0.3 + 0.7 * Math.abs(this.rnd());
      this.tick1 *= Math.exp(-1 / (0.0035 * sr));
      return 0.34 * k * k * this.spark.tick(w * this.tick1);
    }
    const lift = kind === BANG.lift;
    if (t > (lift ? 0.5 : 2)) { this.on = false; return 0; }
    const rise = Math.min(1, t / 0.0015), f = lift ? 300 : this.fc * (0.22 + 0.78 * Math.exp(-t / 0.045)), a = 1 - Math.exp((-TAU * f) / sr);
    const x = w * (lift ? Math.exp(-t / 0.05) : 1.5 * Math.exp(-t / 0.028) + 0.6 * Math.exp(-t / 0.15) + 0.1 * Math.exp(-t / 0.5));
    this.lp += (x - this.lp) * a; this.lp2 += (this.lp - this.lp2) * a;
    this.ph += (lift ? 52 + 40 * Math.exp(-t / 0.04) : 58 + 95 * Math.exp(-t / 0.035)) / sr;
    const deep = Math.sin(TAU * this.ph) * Math.exp(-t / (lift ? 0.06 : 0.12));
    return rise * k * (lift ? 0.13 * deep + 0.3 * this.lp2 : 0.52 * soft(0.75 * deep + 3 * this.lp2));
  }
}

/** The motorcycle's engine: one cylinder of nearly half a litre, which fires once in every two turns. At idle you hear each
 *  bang by itself, with the pipe ringing after it; pulled hard up a pass they run together into a flat, hoarse bark. Round
 *  it the air it gulps, the valves ticking, the chain; and off the throttle a few bangs that come late, in the pipe. */
class Single {
  private seed = 5417;
  private ph = 0; private amp = 1; private late = 0; private open = false; private gulp = 0;
  private pipe: Float32Array; private at = 0; private lp = 0; private hp = 0; private hp2 = 0; private pop = 0; private ph1 = 0; private ph2 = 0;
  private muff: Band; private note: Band; private chest: Band; private bark: Band; private honk: Band; private whir: Band; private saw: Band;
  private tick1: Ring[];
  constructor(private sr: number) {
    const band = (f: number, q: number) => new Band(sr, f, q);
    this.pipe = new Float32Array(Math.ceil(sr * 0.012));
    this.muff = band(1200, 0.7); this.note = band(185, 1.3); this.chest = band(98, 0.9); this.bark = band(460, 0.8); this.honk = band(480, 1.4); this.whir = band(2300, 0.8); this.saw = band(1500, 0.7);
    this.tick1 = [new Ring(sr, 2350, 0.0035, 0.7), new Ring(sr, 3900, 0.0022, 0.5), new Ring(sr, 940, 0.006, 0.5)];
  }
  private rnd() { return (this.seed = (Math.imul(this.seed, 1664525) + 1013904223) | 0) * 4.656612873077393e-10; }
  private r01() { return this.rnd() * 0.5 + 0.5; }
  /** where it is in its two turns, 0..1 (the starter labours against the squeeze before the bang) */
  get phase() { return this.ph; }

  /** n samples: the pipe into ex, the engine itself into bay. fire: 0 (only turned over) .. 1; wheel: m/s */
  run(n: number, rpm: number, load: number, fire: number, wheel: number, ex: Float64Array, bay: Float64Array) {
    const { sr, pipe } = this, rn = clamp((rpm - 1500) / 7000, 0, 1), pull = clamp(load, 0, 1.15), over = clamp(-load * 9, 0, 1) * smooth(rpm, 2400, 3800);
    const inc = rpm / 120 / sr, cycle = 120 / Math.max(rpm, 60);
    // how long the gas takes to leave: a few thousandths of a second, shorter the faster it goes, never as long as a turn
    const a = Math.min(lerp(0.0024, 0.0012, rn) * (1 - 0.2 * pull), 0.16 * cycle);
    const puff = Math.max(fire * (0.6 + 0.5 * pull) * (1 - 0.55 * over), 0.1 * (1 - fire)), hiss = 0.14 + 0.3 * pull + 0.1 * rn, rough = 0.2 * (1 - rn) + 0.05;
    this.muff.set(lerp(650, 2100, 0.65 * pull + 0.35 * rn), 0.65);
    this.honk.set(330 + 430 * rn, 1.3);
    this.whir.set(1500 + 1900 * rn, 0.7);
    const P = pipe.length, D = Math.round(sr * 0.0066), kP = 1 - Math.exp((-TAU * 1300) / sr), kH = 1 - Math.exp((-TAU * 95) / sr), kH2 = 1 - Math.exp((-TAU * 45) / sr), kG = Math.exp(-1 / (0.004 * sr)), kPop = Math.exp(-1 / (0.005 * sr));
    const growl = 1.3 + 1.2 * pull, honkA = fire * (0.05 + 0.55 * pull * (0.35 + 0.65 * rn)), whirA = fire * (0.006 + 0.034 * rn * rn), tickA = fire * (0.075 - 0.03 * rn);
    // the chain and the gears
    const cf = (wheel / 0.33 / TAU) * 44, ca = 0.007 * smooth(wheel, 1, 14) * (0.35 + 0.65 * Math.min(1, Math.abs(load) * 1.2)), gf = (rpm / 60) * 23, ga = fire * 0.0035 * rn * (0.4 + 0.6 * pull);
    const pPop = (over * smooth(rpm, 3000, 5000) * 9) / sr;
    for (let i = 0; i < n; i++) {
      this.ph += inc;
      let tap = 0;
      if (this.ph >= 1) {
        this.ph -= 1; this.open = false;
        this.amp = 1 + rough * this.rnd() - (rn < 0.06 && this.r01() < 0.05 ? 0.3 : 0); // (idling, one in twenty is a weak one)
        this.late = 0.0009 * this.r01() * (1 - rn);
        tap = 1;
      } else if (!this.open && this.ph > 0.5) { this.open = true; this.gulp = 1; tap = 0.6; } // the other valves: it breathes in
      const w = this.rnd(), t = this.ph * cycle - this.late, x = Math.max(0, t) / a;
      let y = puff * this.amp * x * Math.exp(1 - x);
      if (pPop > 0 && this.r01() < pPop) this.pop = 0.35 + 0.65 * this.r01();
      this.pop *= kPop;
      y += w * (y * hiss + 0.5 * this.pop) + 0.5 * this.pop;
      // down the pipe and back, upside down
      this.lp += (pipe[(this.at - D + P) % P] - this.lp) * kP;
      y -= 0.52 * this.lp;
      pipe[this.at] = y; if (++this.at === P) this.at = 0;
      this.muff.tick(y); y = this.muff.low;
      this.hp += (y - this.hp) * kH; y -= 0.85 * this.hp;
      this.hp2 += (y - this.hp2) * kH2; y -= this.hp2;
      const e = soft(y * growl);
      // (as with the jeep, what a small speaker can play of it is what counts: the ring of the pipe, and the bark)
      ex[i] += 0.17 * e + 0.12 * this.chest.tick(e) + 0.48 * this.note.tick(e) + (0.56 + 0.2 * pull) * this.bark.tick(soft(y * 4));
      // the engine itself: the gulp of air, the valves, what whirs
      this.gulp *= kG;
      const breath = 0.12 + 0.88 * this.gulp, tk = tap * tickA * (0.7 + 0.6 * this.r01());
      let b = honkA * breath * this.honk.tick(w + 0.6 * this.gulp) + whirA * this.whir.tick(this.rnd());
      for (const r of this.tick1) b += r.tick(tk);
      this.ph1 += cf / sr; this.ph1 -= this.ph1 | 0; this.ph2 += gf / sr; this.ph2 -= this.ph2 | 0;
      b += ca * (Math.sin(TAU * this.ph1) + 0.4 * Math.sin(2 * TAU * this.ph1)) * (0.7 + 0.3 * w) + ga * Math.sin(TAU * this.ph2);
      bay[i] += b + 0.05 * e;
    }
  }

  /** the starter motor: a quick whirr that sags at each squeeze */
  start(n: number, t: number, rpm: number, bay: Float64Array) {
    const { sr } = this, up = Math.min(1, t / 0.025), out = clamp((0.6 - t) / 0.04, 0, 1), inc = rpm / 120 / sr;
    for (let i = 0; i < n; i++) {
      const c = 0.5 + 0.5 * Math.cos(TAU * (this.ph + i * inc)), f = 760 * (1 - 0.24 * c * c) * (0.5 + 0.5 * up);
      this.ph1 += f / sr; this.ph1 -= this.ph1 | 0; this.ph2 += (f * 3.1) / sr; this.ph2 -= this.ph2 | 0;
      bay[i] += up * out * (0.012 + 0.02 * c) * (soft(2 * (this.ph1 * 2 - 1)) + 0.5 * Math.sin(TAU * this.ph2) + 2.6 * this.saw.tick(this.rnd()));
    }
  }
}

export class JeepSound {
  private want = new Float32Array(SIGNALS);
  private s = new Float64Array(SIGNALS);
  private follow = new Float64Array(SIGNALS);
  private seed = 20261;
  // the engine
  private state: 'off' | 'cranking' | 'running' | 'stopped' = 'off';
  private crankT = 0; private rpm = 0; private rpm1 = 0; private flare = 0; private fire = 0;
  private ph = 0; private cyl = -1; private piloted = false;
  private amp = new Float64Array(4).fill(1); private luck = new Float64Array(4);
  private knock = 0;
  private spool = 0; private ph1 = 0; private ph2 = 0; private ph3 = 0; private ph4 = 0;
  private pipe: Float32Array; private pipeAt = 0; private pipeLp = 0; private hdrLp = 0;
  private exHp = 0; private exHp2 = 0;
  private sigh = 0;
  // the rest
  private stoneEnv = 0; private rockEnv = 0; private snowEnv = 0; private squeak = 0; private squeakPh = 0; private squeakF = 700; private mudEnv = 0; private mudGo = 0; private mudAt = 0; private popEnv = 0; private crackEnv = 0; private tl = 0; private tr = 0; private lowN = 0; private lowN2 = 0; private wob = 0; private wobTo = 0;
  private gust = 0; private gustTo = 0; private gustT = 0;
  private surge = 0; private splash = 0; private wasDepth = 0;
  private bub = Array.from({ length: 6 }, () => ({ f: 0, ph: 0, a: 0, d: 0, up: 0 })); private bubNext = 0;
  private stoneNext = 0; private stoneAt = new Int32Array(5); private stoneA = new Float64Array(5); private sq1 = 0; private sq2 = 0; private sqJ = 0;
  private thumpA = 0; private thumpPh = 0; private thumpF = 60; private bumpWait = 0; private crashEnv = 0; private crash: Crash; private crashLp = 0; private crashWait = 0; private busy = 0;
  private lastGear = 1; private lastHand = 0; private ratchet = 0; private ratchetT = 0; private clunkIn = 0;
  private hornA = 0; private h1 = 0; private h2 = 0;
  private lastBang = 0; private bangs: Bang[];
  private lastTool = 0; private flapPh = 0; private flapEnv = 0; private flapLp = 0; private airLp = 0; private airLp2 = 0; private airWob = 0; private creak = 0; private creakPh = 0;
  private quiet = 1; private since = 0;
  private footT = 9; private footA = 0; private stone = false; /** 1 in snow, 2 in mud */ private wetFoot = 0; private sole: Band;
  /** the motorcycle's engine, once there is one to be heard; whose is running (SIG.motor); and the numbers of a four */
  private single: Single | null = null; private motor = 0; private four = FOUR[0];
  // buses for one block
  private bay = new Float64Array(N); private ex = new Float64Array(N); private hit = new Float64Array(N); private far = new Float64Array(N);
  private rl = new Float64Array(N); private rr = new Float64Array(N); private wl = new Float64Array(N); private wr = new Float64Array(N);
  // the mix
  private bLp = 0; private bLp2 = 0; private eLp = 0; private eLp2 = 0; private rlLp = 0; private rrLp = 0; private wlLp = 0; private wrLp = 0;
  private yard: Float32Array; private yardAt = 0; private yLp = 0; private yLp2 = 0;
  private hills: Float32Array; private hillsAt = 0; private hLp = 0; private hLp2 = 0;

  private iron: Band[]; private body: Band[]; private plate: Ring[]; private skin: Ring[]; private stones: Ring[]; private rattle: Ring[]; private boxes: Ring[]; private tick2: Ring[];
  private muff: Band; private mech: Band; private intake: Band; private fan: Band; private hiss: Band; private boom: Band; private chest: Band; private warm: Band;
  private tarL: Band; private tarR: Band; private gr1: Band; private gr2: Band; private gr3: Band; private lnd1: Band; private lnd2: Band; private scr: Band;
  private snowA: Band; private snowB: Band; private mudA: Band; private mudB: Band; private iceA: Band; private iceB: Band; private cracks: Ring[];
  private sqA: Band; private sqB: Band; private wA: Band; private wB: Band; private wistle: Band; private wat1: Band; private wat2: Band; private slosh: Band; private crunch: Band; private hornB: Band;

  constructor(readonly sr: number) {
    const ring = (f: number, d: number, g: number) => new Ring(sr, f, d, g), band = (f: number, q: number) => new Band(sr, f, q);
    // how fast each reading is followed (seconds)
    const T: Partial<Record<keyof typeof SIG, number>> = { rpm: 0.03, load: 0.035, speed: 0.08, wheel: 0.06, near: 0.1, cab: 0.06, behind: 0.12, pan: 0.12, height: 1, horn: 0.012, squeal: 0.05, slide: 0.05, scrape: 0.03, depth: 0.08, afloat: 0.2 };
    for (const k of Object.keys(SIG) as (keyof typeof SIG)[]) this.follow[SIG[k]] = 1 - Math.exp(-N / sr / (T[k] ?? 0.06));
    this.bangs = Array.from({ length: 10 }, () => new Bang(sr));
    this.crash = new Crash(sr);
    this.sole = band(1900, 0.6);
    this.pipe = new Float32Array(Math.ceil(sr * 0.02)); this.yard = new Float32Array(Math.ceil(sr * 0.05)); this.hills = new Float32Array(Math.ceil(sr * 1.1));
    this.iron = BLOCK.map(([f, q]) => band(f, q));
    this.body = HOLLOW.map(([f, q]) => band(f, q));
    this.plate = PLATE.map(([f, d, g]) => ring(f, d, g));
    this.skin = PANEL.map((f) => ring(f, dead(f), 0.28));
    this.stones = Array.from({ length: 5 }, () => ring(1500, 0.006, 1));
    this.rattle = [ring(1180, 0.022, 0.5), ring(1830, 0.016, 0.45), ring(2740, 0.012, 0.35)];
    this.boxes = [ring(215, 0.028, 0.8), ring(365, 0.02, 0.5)];
    this.tick2 = [ring(2650, 0.004, 0.8), ring(3800, 0.003, 0.5), ring(120, 0.03, 0.9), ring(690, 0.009, 0.35)];
    this.muff = band(700, 0.6); this.mech = band(1800, 0.8); this.intake = band(520, 0.9); this.fan = band(430, 0.6); this.hiss = band(5200, 1.2); this.boom = band(92, 1.6); this.chest = band(105, 0.8); this.warm = band(270, 0.75);
    this.tarL = band(800, 0.55); this.tarR = band(830, 0.55); this.gr1 = band(1500, 0.9); this.gr2 = band(2900, 1.0); this.gr3 = band(4900, 1.0); this.lnd1 = band(420, 0.8); this.lnd2 = band(1100, 0.8); this.scr = band(1100, 0.6);
    this.snowA = band(430, 0.9); this.snowB = band(1300, 0.8); this.mudA = band(380, 1.6); this.mudB = band(1700, 0.8); this.iceA = band(3300, 0.7); this.iceB = band(1500, 1.1); this.cracks = [ring(1700, 0.012, 1), ring(640, 0.03, 0.8)];
    this.sqA = band(980, 3.5); this.sqB = band(2150, 4); this.wA = band(400, 0.6); this.wB = band(400, 0.6); this.wistle = band(1250, 9); this.wat1 = band(850, 0.5); this.wat2 = band(3000, 0.6); this.slosh = band(420, 0.9); this.crunch = band(1300, 0.6); this.hornB = band(1900, 0.8);
  }

  /** noise, -1..1 */
  private rnd() { return (this.seed = (Math.imul(this.seed, 1664525) + 1013904223) | 0) * 4.656612873077393e-10; }
  /** 0..1 */
  private r01() { return this.rnd() * 0.5 + 0.5; }

  /** this one's engine from now on */
  private fit(motor: number) {
    this.motor = motor;
    if (motor === 1) { this.single ??= new Single(this.sr); return; }
    const o = this.four = FOUR[motor] ?? FOUR[0];
    BLOCK.forEach(([f, q], j) => this.iron[j].set(f * o.iron, q));
    HOLLOW.forEach(([f, q], j) => this.body[j].set(f * o.body, q));
  }

  /** the newest readings; the first ones start the engine */
  set(p: ArrayLike<number>) {
    this.want.set(p);
    this.since = 0;
    const w = this.want;
    if (this.state === 'off') { this.state = 'cranking'; this.crankT = 0; for (let i = 0; i < SIGNALS; i++) this.s[i] = w[i]; this.fit(w[SIG.motor]); this.lastGear = w[SIG.gear]; this.lastHand = w[SIG.handbrake]; this.wasDepth = w[SIG.depth]; }
    // another vehicle: its engine is started
    if (w[SIG.motor] !== this.motor) { this.fit(w[SIG.motor]); this.state = 'cranking'; this.crankT = this.fire = this.rpm = this.flare = 0; for (let i = 0; i < SIGNALS; i++) this.s[i] = w[i]; this.lastGear = w[SIG.gear]; }
    this.crash.light = this.motor === 1 ? 1 : 0;
    // the springs: a thump, and what hangs on the jeep rattles
    if (w[SIG.bump] > 0.55 && this.bumpWait <= 0) {
      const k = Math.min(1, (w[SIG.bump] - 0.4) / 4.5);
      if (this.motor === 1) this.thump(0.27 * k ** 1.15, 112 - 24 * k); else if (this.motor === 2) this.thump(0.54 * k ** 1.15, 64 - 15 * k); else this.thump(0.5 * k ** 1.15, 74 - 18 * k);
      this.bumpWait = 0.1;
    }
    if (w[SIG.crash] > 0.6 && this.crashWait <= 0) {
      this.crash.hit(Math.min(1, w[SIG.crash] / 20) ** 0.65);
      this.crashWait = 0.12;
    }
    // a gear going in: a little clunk through the frame, more for low range
    if (w[SIG.gear] !== this.lastGear) { this.clunkIn = w[SIG.gear] === 0 || this.lastGear === 0 ? 0.9 : w[SIG.gear] < 0 || this.lastGear < 0 ? 0.8 : 0.42; this.lastGear = w[SIG.gear]; }
    // the handbrake's ratchet, and the lever dropping again
    if (w[SIG.handbrake] !== this.lastHand) { this.lastHand = w[SIG.handbrake]; if (this.lastHand) { this.ratchet = 5; this.ratchetT = 0; } else this.clunkIn = Math.max(this.clunkIn, 0.35); }
    // the fireworks: each noise on a voice of its own (all of them busy: the one that began first)
    if (w[SIG.bang] !== this.lastBang) {
      this.lastBang = w[SIG.bang];
      const v = this.bangs.find((b) => !b.on) ?? this.bangs[0];
      v.go(this.lastBang % TAPS, w[SIG.bangLoud], w[SIG.bangPan]);
      this.bangs.push(this.bangs.splice(this.bangs.indexOf(v), 1)[0]);
    }
    // the tools
    if (w[SIG.tool] !== this.lastTool) {
      this.lastTool = w[SIG.tool];
      const k = this.lastTool % TAPS;
      if (k === TAP.nut) { this.ratchet = 2; this.ratchetT = 0; }
      else if (k === TAP.jack) { this.clunkIn = Math.max(this.clunkIn, 0.3); this.creak = 1; }
      else if (k === TAP.wheel) { this.thump(0.17, 88); this.clunkIn = Math.max(this.clunkIn, 0.25); }
      else if (k === TAP.iron) { this.clunkIn = Math.max(this.clunkIn, 0.7); this.crashEnv = Math.max(this.crashEnv, 0.16); }
      else if (k === TAP.down) { this.thump(0.15, 62); this.creak = 0.7; }
      else if (k === TAP.wade) this.splash = Math.max(this.splash, 0.16);
      else if (k === TAP.step || k === TAP.stone || k === TAP.soft || k === TAP.snow || k === TAP.mud) { this.footT = 0; this.wetFoot = k === TAP.snow ? 1 : k === TAP.mud ? 2 : 0; this.footA = (0.8 + 0.4 * this.r01()) * (k === TAP.soft ? 0.32 : 1); // (soft: in socks, on boards)
        this.stone = k === TAP.stone; }
    }
    // into the water at speed
    if (w[SIG.depth] > 0.12 && this.wasDepth <= 0.12) this.splash = Math.max(this.splash, Math.min(1, w[SIG.speed] / 11));
    this.wasDepth = w[SIG.depth];
  }

  private thump(a: number, f: number) { if (a > this.thumpA) { this.thumpA = a; this.thumpPh = 0; this.thumpF = f; } }

  render(L: Float32Array, R: Float32Array) {
    if (this.state === 'off') { L.fill(0); R.fill(0); return; }
    for (let o = 0; o < L.length; o += N) this.block(L, R, o, Math.min(N, L.length - o));
  }

  private block(L: Float32Array, R: Float32Array, o: number, n: number) {
    const { s, want, follow, sr } = this, dt = n / sr;
    for (let i = 0; i < SIGNALS; i++) s[i] += (want[i] - s[i]) * follow[i];
    for (const b of [this.bay, this.ex, this.hit, this.far, this.rl, this.rr, this.wl, this.wr]) b.fill(0);
    // the game has gone quiet (a hidden tab, a long stop): so does this
    this.since += dt;
    this.quiet += ((this.since > 0.7 ? 0 : 1) - this.quiet) * Math.min(1, dt / 0.12);
    this.bumpWait -= dt; this.crashWait -= dt;
    if (Math.abs(this.wob - this.wobTo) < 0.05) this.wobTo = this.rnd();
    this.wob += (this.wobTo - this.wob) * Math.min(1, dt * 7);

    this.crankshaft(dt);
    if (this.motor === 1 && this.single) {
      if (this.state === 'cranking') this.single.start(n, this.crankT, this.rpm, this.bay);
      this.single.run(n, this.rpm, s[SIG.load], this.fire, s[SIG.wheel] * (1 - s[SIG.afloat]), this.ex, this.bay);
    } else {
      this.engine(n);
      this.extras(n);
    }
    this.tyres(n);
    if (s[SIG.ice] + s[SIG.mud] + s[SIG.snow] > 0.004) this.trail(n);
    this.air(n);
    this.wind(n, dt);
    this.water(n, dt);
    this.knocks(n, dt);
    this.feet(n);
    this.fireworks(n);
    this.smash(n);
    this.horn(n);
    this.mix(L, R, o, n);
  }

  /** the engine's speed: the starter, the catch, then the game's */
  private crankshaft(dt: number) {
    // switched off, it shakes to a stop; switched on again, the starter turns it
    if (this.want[SIG.engine] < 0.5) this.state = 'stopped';
    else if (this.state === 'stopped') { this.state = 'cranking'; this.crankT = 0; this.fire = 0; }
    if (this.state === 'stopped') {
      this.fire = Math.max(0, this.fire - dt / 0.3);
      this.rpm = Math.max(0, this.rpm - dt * (900 + this.rpm * 0.8));
      this.flare = 0;
      return;
    }
    if (this.state === 'cranking' && this.motor === 1) { // (a small engine: it catches sooner, and jumps up higher)
      this.crankT += dt;
      this.rpm = 330 * Math.min(1, this.crankT / 0.06);
      if (this.crankT > 0.56) { this.state = 'running'; this.flare = 1300; this.rpm1 = this.rpm; }
      return;
    }
    if (this.state === 'cranking') {
      this.crankT += dt;
      this.rpm = this.four.crank * Math.min(1, this.crankT / 0.08);
      if (this.crankT > this.four.catch) { this.state = 'running'; this.flare = this.four.flare; this.rpm1 = this.rpm; }
      return;
    }
    this.fire = Math.min(1, this.fire + dt / 0.09);
    this.flare *= Math.exp(-dt / 0.42);
    const want = this.s[SIG.rpm] + this.flare;
    this.rpm1 += (want - this.rpm1) * Math.min(1, dt / (this.flare > 60 ? 0.07 : 0.018));
    // idling, it hunts a little
    this.rpm += (this.rpm1 * (1 + 0.012 * this.wob * clamp(1.6 - this.rpm1 / 1000, 0.15, 1)) - this.rpm) * Math.min(1, dt / 0.018);
  }

  private engine(n: number) {
    const { s, sr, bay, ex, amp, luck, pipe, iron, body, four } = this, { strong, late: lag } = four;
    const rpm = this.rpm, rn = clamp((rpm - four.idle) / (four.top - four.idle), 0, 1);
    const load = s[SIG.load], pull = clamp(load, 0, 1.15), over = clamp(-load * 9, 0, 1) * smooth(rpm, 1100, 1900);
    const inc = rpm / 120 / sr;
    // the puff: sharper the harder it pulls
    const a = (0.15 + 0.07 * rn) * (1 - 0.22 * pull), puff = (this.state === 'cranking' ? 0.2 : this.fire * (0.64 + 0.36 * pull)) * (1 - 0.05 * over);
    const hiss = 0.12 + 0.3 * pull + 0.12 * rn;
    const bang = this.fire * (1 + 0.2 * pull) * (1 - 0.82 * over) * (1 - 0.34 * rn), bangK = Math.exp(-1 / ((0.0032 - 0.0014 * rn) * sr));
    const rough = four.rough + 0.05 * (1 - rn), hard = 0.36 * four.knock, harder = 0.3 * four.knock;
    const D1 = Math.round(sr * four.pipe[0]), D2 = Math.round(sr * four.pipe[1]), P = pipe.length;
    const wet = s[SIG.afloat];
    this.muff.set(lerp(four.mute[0], four.mute[1], pull * 0.7 + rn * 0.3) * (1 - 0.5 * wet), 0.62);
    const kP = 1 - Math.exp((-TAU * 950) / sr), kH = 1 - Math.exp((-TAU * 60) / sr), kH2 = 1 - Math.exp((-TAU * 30) / sr);
    const deep = 0.17 * four.deep, chest = 0.14 * four.deep, warm = (0.58 - 0.28 * pull) * four.warm, growl = 1.1 + 1.1 * pull, late = rpm / 30;
    let { ph, cyl, knock, pipeAt, pipeLp, hdrLp, exHp, exHp2 } = this;
    for (let i = 0; i < n; i++) {
      ph += inc;
      if (ph >= 1) ph -= 1;
      const turn = ph * 4, c = turn | 0, x = turn - c;
      if (c !== cyl) {
        // the next cylinder fires: each has its own strength, and each bang its own luck
        cyl = c;
        amp[c] = strong[c] * (1 + rough * this.rnd());
        this.luck[c] = Math.max(0, late * lag[c] + 0.035 * this.r01());
        knock += bang * strong[(c + 1) & 3] * (0.78 + 0.44 * this.r01());
        this.piloted = false;
      } else if (x > 0.93 && !this.piloted) { this.piloted = true; knock += bang * 0.3 * this.r01(); } // the first small squirt of fuel
      const nz = this.rnd();
      // the puff leaving the cylinder, the tail of the one before it, and the gas rushing with them
      const c0 = (c + 3) & 3, x1 = Math.max(0, x - luck[c]) / a, x2 = (x + 1 - luck[c0]) / a;
      const p = puff * (amp[c] * (x1 * Math.exp(1 - x1) + 0.2 * Math.sin(Math.PI * x)) + amp[c0] * x2 * Math.exp(1 - x2));
      let y = p + nz * p * hiss;
      // down the pipe and back: a short one at the engine, a long one to the tail
      const d1 = pipe[(pipeAt - D1 + P) % P], d2 = pipe[(pipeAt - D2 + P) % P];
      pipeLp += (d1 - pipeLp) * kP; hdrLp += (d2 - hdrLp) * kP;
      y -= 0.22 * pipeLp + 0.14 * hdrLp;
      pipe[pipeAt] = y;
      if (++pipeAt === P) pipeAt = 0;
      this.muff.tick(y);
      y = this.muff.low;
      exHp += (y - exHp) * kH; y -= 0.6 * exHp;
      exHp2 += (y - exHp2) * kH2; y -= exHp2;
      const e = soft(y * growl);
      // (the warm part is the bass a small speaker can still play: the puffs' overtones between 150 and 500 Hz)
      ex[i] += deep * e + chest * this.chest.tick(e) + warm * this.warm.tick(soft(y * 5));
      // the knock in the iron
      knock *= bangK;
      const k = knock * (0.06 + 0.94 * nz);
      let b = 0;
      for (let j = 0; j < 5; j++) b += iron[j].tick(k) * IRON[j];
      let h = 0;
      for (let j = 0; j < 3; j++) h += body[j].tick(e);
      bay[i] += (hard + harder * pull) * b + 0.16 * h;
    }
    this.ph = ph; this.cyl = cyl; this.knock = knock; this.pipeAt = pipeAt; this.pipeLp = pipeLp; this.hdrLp = hdrLp; this.exHp = exHp; this.exHp2 = exHp2;
  }

  /** what turns with the engine: valve gear, fan, turbo, gears; and the starter motor */
  private extras(n: number) {
    const { s, sr, bay, four } = this;
    const rpm = this.rpm, rn = clamp((rpm - four.idle) / (four.top - four.idle), 0, 1), pull = clamp(s[SIG.load], 0, 1.15);
    if (this.state === 'cranking') {
      // it labours against each compression
      const up = Math.min(1, this.crankT / 0.03), out = clamp((four.catch + 0.04 - this.crankT) / 0.05, 0, 1), inc = rpm / 120 / sr;
      for (let i = 0; i < n; i++) {
        const c = 0.5 + 0.5 * Math.cos(TAU * 4 * (this.ph + i * inc));
        const f = four.saw * (1 - 0.17 * c) * (0.55 + 0.45 * up);
        this.ph1 += f / sr; this.ph1 -= this.ph1 | 0;
        this.ph2 += (f * 2.94) / sr; this.ph2 -= this.ph2 | 0;
        const saw = this.ph1 * 2 - 1;
        bay[i] += up * out * (0.014 + 0.03 * c) * (soft(2 * saw) + 0.45 * Math.sin(TAU * this.ph2) + 3.4 * this.mech.tick(this.rnd()) + 1.6 * this.fan.tick(this.rnd()));
      }
      return;
    }
    // the turbo takes a moment to spin up, and sighs when you lift off
    const boost = clamp(pull * 1.05, 0, 1) * smooth(rpm, four.blow[0], four.blow[1]), dt = n / sr;
    if (boost < this.spool - 0.25 && this.spool > 0.45) this.sigh = Math.max(this.sigh, this.spool * 0.8);
    this.spool += (boost - this.spool) * Math.min(1, dt / (boost > this.spool ? 0.55 : 0.32));
    this.sigh *= Math.exp(-dt / 0.11);
    const sp = this.spool, tf = four.whistle + 2100 * sp + 500 * rn, ta = this.fire * (0.0004 + 0.0022 * sp * sp); // (barely a whistle: a loud one sounds like a mosquito)
    this.hiss.set(tf * 0.82, 1.1);
    this.intake.set(330 + 520 * rn, 0.9);
    this.fan.set((260 + 420 * rn) * four.fan[0], 0.55);
    // the gears: loud in low range and reverse, where they are cut straight; the final drive hums at speed
    const shaft = (s[SIG.wheel] / 0.42 / TAU) * 6.6, straight = this.want[SIG.gear] <= 0 ? 1 : 0;
    const gf = shaft * (straight ? 31 : 12), ga = (straight ? 0.016 : 0.004) * smooth(s[SIG.wheel], 0.6, straight ? 3.5 : 16) * (0.45 + 0.55 * Math.min(1, Math.abs(s[SIG.load]) * 1.3)) * (1 - 0.6 * s[SIG.afloat]);
    const mechA = this.fire * (0.022 + 0.045 * rn * rn), fanA = this.fire * (0.012 + 0.11 * rn * rn) * four.fan[1], inA = this.fire * (0.012 + 0.2 * pull * (0.25 + 0.75 * rn));
    const hs = 0.012 * sp * sp + 0.035 * this.sigh;
    for (let i = 0; i < n; i++) {
      const suck = 0.5 + 0.5 * Math.cos(TAU * (this.ph * 4 + 0.35));
      let y = this.mech.tick(this.rnd()) * mechA * (0.7 + 0.6 * suck) + this.fan.tick(this.rnd()) * fanA + this.intake.tick(this.rnd()) * inA * suck + this.hiss.tick(this.rnd()) * hs;
      this.ph1 += tf / sr; this.ph1 -= this.ph1 | 0; this.ph2 += (tf * 1.503) / sr; this.ph2 -= this.ph2 | 0;
      y += ta * (Math.sin(TAU * this.ph1) + 0.35 * Math.sin(TAU * this.ph2));
      if (ga > 1e-5) {
        this.ph3 += gf / sr; this.ph3 -= this.ph3 | 0;
        const w = TAU * this.ph3;
        y += ga * (Math.sin(w) + 0.45 * Math.sin(2 * w + 0.6) + 0.2 * Math.sin(3 * w));
      }
      bay[i] += y;
    }
  }

  private tyres(n: number) {
    const { s, sr, rl, rr } = this, v = s[SIG.speed], tar = s[SIG.tar], gravel = s[SIG.gravel], land = s[SIG.land], dry = 1 - 0.7 * clamp(s[SIG.depth] * 3, 0, 1);
    // tar: a broad roar that rises with speed, and the hum of the tread blocks
    const roar = tar * dry * (this.motor === 1 ? 0.36 : 0.62) * Math.pow(clamp(v / 28, 0, 1.3), 1.45);
    if (roar > 1e-5) {
      this.tarL.set(560 + 17 * v, 0.55); this.tarR.set(585 + 17 * v, 0.55);
      const hf = (s[SIG.wheel] / 0.42 / TAU) * 27, ha = tar * dry * 0.034 * smooth(v, 4, 24), dark = 1 - Math.exp((-TAU * 900) / sr);
      for (let i = 0; i < n; i++) {
        this.lowN += (this.rnd() - this.lowN) * 0.004;
        this.ph4 += (hf * (1 + 0.5 * this.lowN)) / sr; this.ph4 -= this.ph4 | 0;
        const w = TAU * this.ph4, hum = ha * (1 + 5 * this.lowN) * (Math.sin(w) + 0.5 * Math.sin(2 * w + 1));
        this.tl += (this.tarL.tick(this.rnd()) - this.tl) * dark; this.tr += (this.tarR.tick(this.rnd()) - this.tr) * dark;
        rl[i] += roar * this.tl + hum; rr[i] += roar * this.tr + hum;
      }
    }
    // gravel and open ground: every stone is a tick, and there are more of them the faster you go
    const loose = gravel + land, sl = s[SIG.slide];
    if (loose > 0.004 && (v > 0.15 || sl > 0.3)) {
      const go = v + sl * 1.2, rate = clamp(go * 34, 0, 620) * loose * dry, each = 0.62 * (0.45 + 0.55 * smooth(go, 0, 12)) / Math.sqrt(1 + rate / 90);
      const kS = Math.exp(-1 / (0.0026 * sr)), kR = Math.exp(-1 / (0.011 * sr)), rocks = clamp(go * 5, 0, 55) * (land + 0.25 * gravel + 0.8 * s[SIG.stones]) * dry;
      const pS = rate / sr, pR = rocks / sr, pT = (clamp(v - 2.5, 0, 14) * 0.42 * loose * dry * (1 + 1.6 * s[SIG.stones])) / sr;
      const bed = loose * dry * 0.13 * smooth(go, 0.5, 20), rum = loose * 5 * smooth(v, 0.5, 15), crunch = 0.5 * gravel;
      const shh = 0.32 * loose * smooth(sl, 0.8, 9), stones = this.stones;
      this.scr.set(900 + 60 * Math.min(sl, 12), 0.6);
      for (let i = 0; i < n; i++) {
        const u = this.r01();
        if (u < pS) this.stoneEnv += each * (0.25 + this.r01() ** 2 * 1.5);
        if (u > 1 - pR) this.rockEnv += 0.55 * this.r01() ** 2 + 0.08;
        if (u > 0.5 && u < 0.5 + pT) {
          // one thrown up against the wheel arch or the floor
          const r = stones[(this.stoneNext = (this.stoneNext + 1) % stones.length)];
          r.tune(620 + 1900 * this.r01() ** 1.5, 0.004 + 0.009 * this.r01(), 1);
          this.stoneAt[this.stoneNext] = i; this.stoneA[this.stoneNext] = (0.05 + 0.16 * this.r01() ** 2) * smooth(v, 2, 14);
        }
        this.stoneEnv *= kS; this.rockEnv *= kR;
        const w1 = this.rnd(), w2 = this.rnd(), e = this.stoneEnv;
        const g1 = this.gr1.tick(w1 * e + w2 * bed), g2 = this.gr2.tick(w1 * e), g3 = this.gr3.tick(w2 * e);
        const r1 = this.lnd1.tick(w2 * (this.rockEnv + crunch * e) + w1 * bed), r2 = this.lnd2.tick(w1 * (this.rockEnv + crunch * e));
        this.lowN2 += (w2 - this.lowN2) * 0.012;
        const m = 1.1 * r1 + 0.5 * r2 + rum * this.lowN2 * 0.16 + shh * this.scr.tick(w1);
        rl[i] += 0.55 * g1 + 0.26 * g2 + 0.09 * g3 + m; rr[i] += 0.5 * g1 + 0.16 * g2 + 0.2 * g3 + m;
      }
    }
    for (const [j, r] of this.stones.entries()) {
      const at = this.stoneAt[j], a = this.stoneA[j];
      for (let i = 0; i < n; i++) this.hit[i] += r.tick(i === at ? a : 0);
      this.stoneA[j] = 0;
    }
    // sliding on tar: the rubber sticks and lets go hundreds of times a second
    const q = s[SIG.squeal], qa = 0.46 * smooth(q, 2.2, 7.5) * dry;
    if (qa > 1e-4) {
      const f = 560 + 30 * Math.min(q, 13);
      this.sqA.set(f * 1.6, 3); this.sqB.set(f * 3.4, 3.5);
      for (let i = 0; i < n; i++) {
        const w = this.rnd();
        this.sqJ += (w - this.sqJ) * 0.003;
        const j = 1 + 2.2 * this.sqJ;
        this.sq1 += (f * j) / sr; this.sq1 -= this.sq1 | 0; this.sq2 += (f * 1.135 * (2 - j)) / sr; this.sq2 -= this.sq2 | 0;
        const x = this.sq1 + this.sq2 - 1 + 0.5 * w, y = qa * (0.75 * this.sqA.tick(x) + 0.45 * this.sqB.tick(x) + 0.12 * x);
        rl[i] += y; rr[i] += y * 0.9;
      }
    }
  }

  /** What the tyres do on the trail above Spangmik. Snow is pressed together: a dull, thick crunch, creaking when slow.
   *  Mud sucks and lets go. Ice is nearly quiet: a thin hiss, and now and then it cracks under the weight. */
  private trail(n: number) {
    const { s, sr, rl, rr, hit } = this, v = s[SIG.speed], sl = s[SIG.slide], ice = s[SIG.ice], mud = s[SIG.mud], snow = s[SIG.snow], go = v + 0.8 * sl;
    if (go < 0.12) return;
    const slow = 1 - smooth(v, 2, 9), up = smooth(go, 0, 9);
    if (snow > 0.004) {
      const pG = clamp(go * 55, 0, 520) / sr, kG = Math.exp(-1 / (0.0045 * sr)), each = (0.42 + 0.4 * up) / Math.sqrt(1 + (pG * sr) / 90), pQ = (clamp(go, 0, 3) * 2.2 * slow) / sr, kQ = Math.exp(-1 / (0.035 * sr)), bed = 0.05 * up + 0.1 * smooth(sl, 1, 8);
      for (let i = 0; i < n; i++) {
        const u = this.r01(), w = this.rnd();
        if (u < pG) this.snowEnv += each * (0.3 + this.r01());
        if (u > 1 - pQ) { this.squeak = 0.35 + 0.65 * this.r01(); this.squeakF = 480 + 520 * this.r01(); }
        this.snowEnv *= kG; this.squeak *= kQ;
        this.squeakPh += (this.squeakF * (1 + 0.25 * this.squeak + 0.3 * w)) / sr; this.squeakPh -= this.squeakPh | 0;
        const x = w * (this.snowEnv + bed), y = snow * (0.85 * this.snowA.tick(x) + 0.35 * this.snowA.low + 0.11 * this.snowB.tick(x) + 0.03 * this.squeak * (2 * this.squeakPh - 1));
        rl[i] += y; rr[i] += y * 0.94;
      }
    }
    if (mud > 0.004) {
      // each time a block of the tread lets go of it: a wet gulp whose note rises, and small drops
      const pM = clamp(1.5 + go * 3.2, 0, 26) / sr, pP = clamp(go * 16, 0, 160) / sr, kM = Math.exp(-1 / (0.03 * sr)), kUp = 1 - Math.exp(-1 / (0.008 * sr)), kP = Math.exp(-1 / (0.002 * sr)), bed = 0.05 + 0.13 * up;
      this.mudAt += (this.mudGo - this.mudAt) * 0.5;
      this.mudA.set(260 + 620 * clamp(1 - this.mudEnv * 1.4, 0, 1) * (0.6 + 0.4 * up), 2.2);
      for (let i = 0; i < n; i++) {
        const u = this.r01(), w = this.rnd();
        if (u < pM) this.mudGo = Math.max(this.mudGo, 0.35 + 0.6 * this.r01() ** 1.5);
        if (u > 1 - pP) this.popEnv += 0.3 * this.r01() ** 2;
        this.mudEnv += (this.mudGo - this.mudEnv) * kUp; this.mudGo *= kM; this.popEnv *= kP;
        const y = mud * (2 * this.mudA.tick(w * (this.mudEnv + bed)) + 0.45 * this.mudB.tick(w * (this.popEnv + 0.1 * this.mudEnv)));
        rl[i] += y * 0.95; rr[i] += y;
      }
    }
    if (ice > 0.004) {
      const hiss = ice * (0.03 * up + 0.2 * smooth(sl, 0.4, 7)), pC = (ice * clamp(go, 0, 6) * 0.35) / sr, kC = Math.exp(-1 / (0.0012 * sr)), low = ice * 0.12 * smooth(sl, 0.8, 7);
      for (let i = 0; i < n; i++) {
        const w = this.rnd();
        if (this.r01() < pC) { this.crackEnv = 0.25 + 0.75 * this.r01() ** 2; this.cracks[0].tune(1200 + 1600 * this.r01(), 0.01, 1); this.cracks[1].tune(420 + 420 * this.r01(), 0.028, 0.8); }
        this.crackEnv *= kC;
        const x = w * this.crackEnv, y = hiss * this.iceA.tick(w) + low * this.iceB.tick(w);
        rl[i] += y; rr[i] += y * 0.92;
        hit[i] += 0.045 * (this.cracks[0].tick(x) + this.cracks[1].tick(x));
      }
    }
  }

  /** a flat tyre: the air whistling out, and the rubber slapping the ground once a turn; and the jack's creak */
  private air(n: number) {
    const { s, sr, rl, rr, hit } = this, leak = s[SIG.leak], v = s[SIG.speed], fl = s[SIG.flat] * smooth(v, 0.3, 3);
    if (leak > 0.003) {
      const a = 0.17 * Math.sqrt(leak), k = 1 - Math.exp((-TAU * (2600 + 1500 * leak)) / sr);
      for (let i = 0; i < n; i++) {
        const w = this.rnd();
        this.airWob += (Math.abs(w) - this.airWob) * 0.002;
        this.airLp += (w - this.airLp) * k; this.airLp2 += (this.airLp - this.airLp2) * k;
        const y = a * (0.45 + 1.1 * this.airWob) * (w - this.airLp2);
        rl[i] += y; rr[i] += y;
      }
    }
    if (fl > 0.01) {
      const inc = s[SIG.wheel] / 0.42 / TAU / sr, kE = Math.exp(-1 / ((0.02 + 0.03 / (1 + v * 0.2)) * sr)), kL = 1 - Math.exp((-TAU * (300 + 18 * v)) / sr), a = fl * (5.4 + 1.6 * smooth(v, 2, 16));
      for (let i = 0; i < n; i++) {
        this.flapPh += inc;
        if (this.flapPh >= 1) { this.flapPh -= 1; this.flapEnv = 0.75 + 0.5 * this.r01(); }
        this.flapEnv *= kE;
        this.flapLp += (this.rnd() * (0.06 + this.flapEnv) - this.flapLp) * kL;
        const y = a * this.flapLp;
        rl[i] += y; rr[i] += y;
      }
    }
    if (this.creak > 0.004) {
      const kC = Math.exp(-1 / (0.09 * sr));
      for (let i = 0; i < n; i++) {
        this.creak *= kC;
        this.creakPh += (46 + 60 * this.creak) / sr; if (this.creakPh >= 1) { this.creakPh -= 1; hit[i] += 0.035 * this.creak * (0.6 + 0.8 * this.r01()); }
      }
    }
  }

  private wind(n: number, dt: number) {
    const { s, wl, wr } = this, v = s[SIG.speed], h = s[SIG.height];
    // it blows in the gusts you see (with a little of its own in them), harder on the passes
    if ((this.gustT -= dt) < 0) { this.gustT = 0.7 + 2.4 * this.r01(); this.gustTo = this.r01() ** 1.6; }
    this.gust += (0.3 * this.gustTo + 0.75 * s[SIG.gust] - this.gust) * Math.min(1, dt * 1.8);
    const blow = (0.03 + 0.12 * h * h) * (0.4 + 1.1 * this.gust), own = 0.3 * Math.pow(clamp(v / 32, 0, 1.4), 2);
    const f = 260 + 260 * this.gust * (0.4 + h) + 9 * v, w = blow * 0.05 * h + own * 0.05;
    this.wA.set(f, 0.62); this.wB.set(f * 1.13, 0.62); this.wistle.set(f * 2.2 + 300, 11);
    for (let i = 0; i < n; i++) {
      const a = this.rnd(), b = this.rnd(), k = blow + own * (1 + 0.35 * this.wob), t = w * 9 * this.wistle.tick(a);
      const x = this.wA.tick(a), y = this.wB.tick(0.35 * a + 0.8 * b);
      wl[i] += k * (0.6 * x + this.wA.low) + t; wr[i] += k * (0.6 * y + this.wB.low) + t;
    }
  }

  private water(n: number, dt: number) {
    const { s, sr, rl, rr } = this, depth = s[SIG.depth], fl = s[SIG.afloat], v = s[SIG.speed];
    this.splash *= Math.exp(-dt / 0.34);
    const run = clamp(depth / 0.35, 0, 1) * (1 - 0.55 * fl) * Math.pow(clamp(v / 9, 0, 1), 1.2);
    const pad = fl * (0.25 + 0.75 * smooth(v, 0.3, 5)) * 0.12, all = 0.5 * run + 0.95 * this.splash;
    if (all + pad < 1e-4) return;
    // drops and froth come in bursts; bubbles go up and get shorter, so their note rises
    const pB = (fl * (14 + 5 * v) + 60 * run + 90 * this.splash) / sr;
    this.slosh.set(330 + 130 * this.wob, 0.9);
    this.wat1.set(700 + 420 * this.splash + 25 * v, 0.5);
    for (let i = 0; i < n; i++) {
      const a = this.rnd(), b = this.rnd();
      this.surge += (Math.abs(a) - this.surge) * 0.0011;
      const g = all * clamp(0.4 + (this.surge - 0.5) * 9, 0.08, 2.2), x = this.wat1.tick(a) * g, y = this.wat2.tick(b) * g;
      let z = pad * (1 + 0.8 * this.wob) * this.slosh.tick(b);
      if (this.r01() < pB) {
        const u = this.bub[(this.bubNext = (this.bubNext + 1) % this.bub.length)], q = this.r01();
        u.f = 260 + 1250 * q * q; u.a = (0.035 + 0.05 * this.r01()) * (0.5 + 0.5 * Math.max(fl, run)); u.ph = 0; u.d = Math.exp(-1 / ((0.012 + 0.03 * (1 - q)) * sr)); u.up = 1 + (0.35 + 0.8 * this.r01()) / (0.05 * sr);
      }
      for (const u of this.bub) if (u.a > 1e-5) { u.ph += u.f / sr; u.ph -= u.ph | 0; u.f *= u.up; u.a *= u.d; z += u.a * Math.sin(TAU * u.ph); }
      rl[i] += 0.8 * x + 0.42 * y + z; rr[i] += 0.7 * x + 0.5 * y + z;
    }
  }

  /** the springs, the body, the gear lever */
  private knocks(n: number, dt: number) {
    const { s, sr, hit, plate, skin, rattle, boxes, tick2 } = this;
    let tk = 0, cl = 0;
    if (this.ratchet > 0 && (this.ratchetT -= dt) <= 0) { this.ratchet--; this.ratchetT = 0.032; tk = 0.05 + 0.02 * this.r01(); }
    if (this.clunkIn > 0) { cl = this.clunkIn * 0.16; tk = Math.max(tk, this.clunkIn * 0.035); this.clunkIn = 0; }
    const drag = clamp(s[SIG.scrape] / 9, 0, 1), dragA = drag > 0.01 ? 0.028 * Math.sqrt(drag) : 0;
    if (tk + cl + dragA + this.thumpA + this.crashEnv > 0.002) this.busy = 0.8;
    if ((this.busy -= dt) < 0) return;
    const thK = Math.exp(-1 / (0.075 * sr)), crK = Math.exp(-1 / (0.05 * sr)), start = this.thumpA;
    for (let i = 0; i < n; i++) {
      const w = this.rnd(), fresh = this.thumpPh === 0 && start > 0.001;
      this.thumpPh += this.thumpF / sr;
      this.thumpA *= thK;
      let y = this.thumpA * Math.sin(TAU * Math.min(this.thumpPh, 40)) * 0.8;
      const kick = fresh ? this.thumpA : 0;
      for (const r of boxes) y += r.tick(kick * 1.0);
      for (const r of rattle) y += r.tick(kick * 0.34 + (this.r01() < (14 * this.thumpA) / sr ? 0.2 * this.r01() * Math.min(1, this.thumpA * 3) : 0));
      // the panels: tapped with the iron, or dragged along the ground
      this.crashEnv *= crK;
      const grit = dragA > 0 && this.r01() < 0.02 + 0.05 * drag ? dragA * w * 2.2 : 0, tap = this.crashEnv * this.crashEnv * w * 0.12;
      for (const r of plate) y += r.tick(tap);
      for (const r of skin) y += r.tick(grit);
      this.crunch.tick(w * (this.crashEnv * 0.75 + dragA * 1.6));
      y += this.crunch.low + 0.1 * this.crashEnv * w;
      y += tick2[0].tick(i === 0 ? tk : 0) + tick2[1].tick(i === 0 ? tk : 0) + tick2[2].tick(i === 0 ? cl : 0) + tick2[3].tick(i === 0 ? cl : 0);
      hit[i] += y;
      this.far[i] += y * 0.25;
    }
  }

  /** A step: the heel, then the sole rolling off. On gravel it crunches, on stone it is short and dull. It goes where the
   *  wind goes, as it is with you and not over where the jeep stands. */
  private feet(n: number) {
    if (this.footT > 0.4) return;
    const { sr, wl, wr, stone, sole } = this, wet = stone ? 0 : this.wetFoot, a = this.footA * (stone ? 0.11 : wet === 1 ? 0.12 : 0.085), d = stone ? 0.014 : wet === 1 ? 0.075 : wet ? 0.055 : 0.042;
    // (snow: lower, thicker and longer, it gives under you; mud: a low gulp when the foot comes out again)
    sole.set(stone ? 620 : wet === 1 ? 900 : wet ? 420 + 500 * clamp((this.footT - 0.1) / 0.16, 0, 1) : 1900, stone ? 0.9 : wet === 2 ? 1.8 : 0.6);
    for (let i = 0; i < n; i++) {
      const t = (this.footT += 1 / sr), u = t - 0.12, grain = stone || wet === 2 ? 1 : this.r01() < 0.3 ? 1.6 : 0.35;
      const e = Math.min(1, t / 0.004) * Math.exp(-t / d) + (u > 0 ? 0.55 * Math.min(1, u / 0.012) * Math.exp(-u / (d * 1.5)) : 0);
      const y = sole.tick(this.rnd() * grain * e * a);
      const x = y + 0.6 * sole.low;
      wl[i] += x; wr[i] += x;
    }
  }

  /** they are out there and not where the jeep stands: they come the way the wind does, and the mountains answer */
  private fireworks(n: number) {
    const { wl, wr, far } = this;
    for (const b of this.bangs) if (b.on) for (let i = 0; i < n && b.on; i++) {
      const y = b.tick();
      wl[i] += y * b.left; wr[i] += y * b.right; far[i] += y * 0.6;
    }
  }

  /** a crash; in the cab the steel round you takes the edge off it and adds to the boom */
  private smash(n: number) {
    if (!this.crash.on) return;
    const { sr, hit, far } = this, cab = this.s[SIG.cab], k = 1 - Math.exp((-TAU * lerp(11000, 1700, cab)) / sr);
    for (let i = 0; i < n; i++) {
      const y = this.crash.tick();
      this.crashLp += (y - this.crashLp) * k;
      hit[i] += this.crashLp;
      far[i] += y * 0.25;
    }
  }

  /** two trumpets, a third apart */
  private horn(n: number) {
    const { s, sr, bay, far } = this;
    if (s[SIG.horn] < 0.002 && this.hornA < 0.002) return;
    this.hornA = s[SIG.horn];
    if (this.motor === 1) { // (the motorcycle has one, and a small one)
      for (let i = 0; i < n; i++) {
        this.h1 += 442 / sr; this.h1 -= this.h1 | 0;
        const x = soft(3.4 * Math.sin(TAU * this.h1) + 1.4 * Math.sin(2 * TAU * this.h1) + 0.9 * Math.sin(3 * TAU * this.h1)), y = this.hornA * (0.07 * x + 0.42 * this.hornB.tick(x));
        bay[i] += y; far[i] += y * 0.4;
      }
      return;
    }
    const [low, high] = this.four.horn;
    for (let i = 0; i < n; i++) {
      this.h1 += low / sr; this.h1 -= this.h1 | 0; this.h2 += high / sr; this.h2 -= this.h2 | 0;
      const x = soft(2.6 * Math.sin(TAU * this.h1) + 0.9 * Math.sin(2 * TAU * this.h1)) + soft(2.6 * Math.sin(TAU * this.h2) + 0.9 * Math.sin(2 * TAU * this.h2));
      const y = this.hornA * (0.1 * x + 0.34 * this.hornB.tick(x));
      bay[i] += y; far[i] += y * 0.45;
    }
  }

  /** from the jeep to your ears: through the cab's walls or round the body, off the ground, and back off the mountains */
  private mix(L: Float32Array, R: Float32Array, o: number, n: number) {
    const { s, sr, bay, ex, hit, far, rl, rr, wl, wr, yard, hills } = this;
    const cab = s[SIG.cab], rear = s[SIG.behind], near = lerp(s[SIG.near], 1, cab), pan = s[SIG.pan] * (1 - cab);
    const k = (f: number) => 1 - Math.exp((-TAU * f) / sr);
    const kB = k(lerp(lerp(6500, 3000, rear), 1100, cab)), kE = k(lerp(lerp(1500, 2600, rear), 520, cab)), kR = k(lerp(12000, 1150, cab)), kW = k(lerp(9000, 900, cab));
    const gB = lerp(lerp(1, 0.66, rear), 0.95, cab) * near, gE = lerp(lerp(0.62, 1, rear), 0.62, cab) * near, gR = lerp(1, 1.1, cab) * near, gW = lerp(1, 0.75, cab), gH = lerp(1, 1.15, cab) * near;
    const pl = Math.min(1, 1 - pan * 0.7), pr = Math.min(1, 1 + pan * 0.7), Y = yard.length, H = hills.length;
    const t1 = Math.round(sr * 0.0043), t2 = Math.round(sr * 0.0061), t3 = Math.round(sr * 0.0173), t4 = Math.round(sr * 0.0229), e1 = Math.round(sr * 0.41), e2 = Math.round(sr * 0.67), e3 = Math.round(sr * 1.03);
    const kY = k(2600), kH = k(1100), bounce = (1 - 0.6 * cab) * 0.24, boomG = cab * 0.9, open = 0.5 * (1 - 0.7 * cab), q = this.quiet, V = LEVEL;
    for (let i = 0; i < n; i++) {
      this.bLp += (bay[i] - this.bLp) * kB; this.bLp2 += (this.bLp - this.bLp2) * kB;
      this.eLp += (ex[i] - this.eLp) * kE; this.eLp2 += (this.eLp - this.eLp2) * kE;
      let m = gB * this.bLp2 + gE * this.eLp2 + gH * hit[i];
      if (boomG > 0.001) m += boomG * this.boom.tick(ex[i]);
      yard[this.yardAt] = m;
      const y = (t: number) => yard[(this.yardAt - t + Y) % Y];
      this.yLp += (y(t1) - 0.55 * y(t3) - this.yLp) * kY; this.yLp2 += (y(t2) - 0.55 * y(t4) - this.yLp2) * kY;
      if (++this.yardAt === Y) this.yardAt = 0;
      // the mountains answer the horn and a crash, and the engine very faintly
      const hh = (t: number) => hills[(this.hillsAt - t + H) % H];
      const b1 = hh(e1), b2 = hh(e2), b3 = hh(e3);
      this.hLp += (b1 + 0.35 * b3 - this.hLp) * kH; this.hLp2 += (0.75 * b2 + 0.35 * b3 - this.hLp2) * kH;
      hills[this.hillsAt] = far[i] + 0.05 * ex[i] + 0.28 * b2;
      if (++this.hillsAt === H) this.hillsAt = 0;
      this.rlLp += (rl[i] - this.rlLp) * kR; this.rrLp += (rr[i] - this.rrLp) * kR; this.wlLp += (wl[i] - this.wlLp) * kW; this.wrLp += (wr[i] - this.wrLp) * kW;
      L[o + i] = q * soft(V * (pl * (m + bounce * this.yLp + gR * this.rlLp) + gW * this.wlLp + open * this.hLp));
      R[o + i] = q * soft(V * (pr * (m + bounce * this.yLp2 + gR * this.rrLp) + gW * this.wrLp + open * this.hLp2));
    }
  }
}
