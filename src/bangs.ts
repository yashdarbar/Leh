// What the fireworks at midnight sound like (fireworks.ts says which, and when; jeepsound.ts mixes them in). Worked out sample
// by sample like all the rest, and part of what runs on the audio thread: this file knows nothing of the browser or of three.js.
//
// A burst is no drum: it is a blast, a jump in the air's pressure that is there at once and gone in a thousandth of a second.
// What makes it a bang is what comes after: the ground throws it back, then the stones and the slopes, from all sides, ever
// duller, until it rolls away. No two have the same slopes to answer them. Measured against recordings of real ones: up
// within a millisecond, some 15 dB down after 50, and a rough tail for a second and more.

/** a shell leaving its tube, and one that whistles on its way up; one bursting, and one whose gold hisses as it sinks; and the crackling sparks at the end of some */
export const BANG = { lift: 1, burst: 2, sparks: 3, gold: 4, whistle: 5 } as const;

const TAU = Math.PI * 2;
/** how often the slow things are worked out anew (samples) */
const STEP = 32;
const { exp, min, max, sin } = Math;
const clamp = (x: number, a: number, b: number) => (x < a ? a : x > b ? b : x);
/** soft limit: straight through when quiet, never past 1 */
const soft = (x: number) => { const c = clamp(x, -3, 3); return (c * (27 + c * c)) / (27 + 9 * c * c); };

/** the front of a blast, or a slope that answers: when it is there (s), how strong, how long its push lasts or it takes to die away (s), and how much of it each ear gets */
interface Hit { at: number; a: number; long: number; l: number; r: number }

/** one noise, from its beginning until it has died away */
class Noise {
  on = false;
  private seed: number;
  private kind = 0; private t = 0; private end = 0; private loud = 0; private near = 0; private big = 0; private pl = 1; private pr = 1; private wait = 0;
  private fronts: Hit[]; private slopes: Hit[];
  // for each ear: the filters, and what is worked out anew only every STEP (its value, and its change a sample)
  private al = 0; private al2 = 0; private ar = 0; private ar2 = 0; private tl = 0; private tl2 = 0; private tr = 0; private tr2 = 0; private low = 0; private low2 = 0; private hl = 0; private hr = 0;
  private ml = 0; private ml2 = 0; private mh = 0; private mr = 0; private mr2 = 0; private mh2 = 0;
  private el = 0; private er = 0; private dl = 0; private dr = 0; private spit = 0; private dSpit = 0;
  private ph = 0; private ph2 = 0; private tube = 160; private pitch = 1;
  // the crackling: a sharp and a dull sort, each a push and the pull after it; and the grit round them
  private sl = 0; private sr1 = 0; private ql = 0; private qr = 0; private bl = 0; private br = 0; private gl = 0; private gr = 0; private ring = 0;

  constructor(private sr: number, n: number) {
    this.seed = 7001 + 1301 * n;
    const hits = (k: number) => Array.from({ length: k }, () => ({ at: 0, a: 0, long: 1, l: 1, r: 1 }));
    this.fronts = hits(5); this.slopes = hits(7);
  }
  /** -1..1, and 0..1 */
  private rnd() { return (this.seed = (Math.imul(this.seed, 1664525) + 1013904223) | 0) * 4.656612873077393e-10; }
  private r01() { return this.rnd() * 0.5 + 0.5; }

  /** loud: 1 for a middling one a hundred metres off; pan: from -1, the left, to 1 */
  go(kind: number, loud: number, pan: number) {
    this.on = true; this.kind = kind; this.t = 0; this.loud = loud;
    this.al = this.al2 = this.ar = this.ar2 = this.tl = this.tl2 = this.tr = this.tr2 = this.low = this.low2 = this.hl = this.hr = this.el = this.er = this.dl = this.dr = this.spit = this.dSpit = this.ph = this.ph2 = 0;
    this.ml = this.ml2 = this.mh = this.mr = this.mr2 = this.mh2 = 0;
    this.sl = this.sr1 = this.ql = this.qr = this.bl = this.br = this.gl = this.gr = this.ring = 0;
    this.end = kind === BANG.gold ? 3.8 : kind === BANG.burst ? 2.8 : kind === BANG.sparks ? 2.4 : 2;
    // (air swallows the high notes: far off, only the thud is left, and the slopes answer as loud as it came)
    this.near = clamp(loud * 1.15, 0.03, 1.1); this.big = clamp((loud - 0.6) / 0.8, 0, 1);
    this.pl = 1 - 0.5 * max(0, pan); this.pr = 1 + 0.5 * min(0, pan);
    /** the ear on the far side hears it a little later (s) */
    this.wait = 0.0006 * pan;
    this.tube = 150 + 45 * this.r01(); this.pitch = 0.82 + 0.36 * this.r01();
    // the blast itself, the ground's answer right after it, and what else goes off in the shell
    const long = 0.00045 + 0.0011 * this.big;
    this.fronts.forEach((h, i) => {
      h.at = i === 0 ? 0 : i === 1 ? 0.0009 + 0.0009 * this.r01() : 0.0015 + 0.009 * this.r01();
      h.a = i === 0 ? 1 : i === 1 ? 0.55 : (0.2 + 0.4 * this.r01()) * (1 - 40 * h.at);
      h.long = long * (i === 0 ? 1 : 0.5 + 0.9 * this.r01());
      if (i === 4) { h.at = 0.0004; h.a = 0.14 + 0.16 * this.big; h.long = 0.0042; } // (and the slow push you feel more than hear)
    });
    for (const h of this.slopes) {
      const u = this.r01(), side = this.rnd();
      h.at = 0.045 + 1.5 * u * u; h.a = (0.35 + this.r01()) * exp(-h.at / 0.5); h.long = 0.035 + 0.13 * h.at + 0.05 * this.r01();
      h.l = 1 - 0.75 * max(0, side); h.r = 1 + 0.75 * min(0, side);
    }
  }

  /** the blast at one ear, so long after it began (s) */
  private blast(t: number) {
    let y = 0;
    for (const h of this.fronts) { const u = (t - h.at) / h.long; if (u >= 0 && u < 9) y += h.a * (1 - u) * exp(-u); }
    return y;
  }

  /** what answers from the slopes, all together, at one ear */
  private answer(t: number, left: boolean) {
    let y = 0.05 * min(1, t / 0.03) * exp(-t / 0.75);
    for (const h of this.slopes) { const u = t - h.at; if (u > 0) y += 0.13 * h.a * (left ? h.l : h.r) * min(1, u / (0.004 + 0.02 * h.at)) * exp(-u / h.long); }
    return y;
  }

  /** n samples, added to what each ear hears */
  run(n: number, L: Float64Array, R: Float64Array) {
    if (this.kind === BANG.sparks) this.sparks(n, L, R);
    else if (this.kind === BANG.lift || this.kind === BANG.whistle) this.lift(n, L, R);
    else this.burst(n, L, R);
    if (this.t > this.end) this.on = false;
  }

  private burst(n: number, L: Float64Array, R: Float64Array) {
    const { sr, near, big, loud, pl, pr, wait } = this, dt = 1 / sr, k = (f: number) => 1 - exp((-TAU * min(f, 0.4 * sr)) / sr);
    const go = 0.92 * loud ** 0.9, gold = this.kind === BANG.gold, open = 0.35 + 0.65 * min(1, near);
    for (let o = 0; o < n; o += STEP) {
      const m = min(STEP, n - o), t = this.t, late = t + STEP * dt;
      // (the longer ago, the duller)
      const a = k(7600 * near * (0.3 + 0.7 * exp(-t / 0.05))), b = k((330 + 1500 * exp(-t / 0.22)) * open), c = k(120 + 70 * (1 - big)), d = k(900 * open), hush = min(1, max(0, this.end - t) / 0.4);
      const fade = gold ? clamp((t - 0.2) / 0.5, 0, 1) * clamp((3.6 - t) / 2.2, 0, 1) * 0.03 * near * near : 0;
      this.dl = (hush * this.answer(late, true) - this.el) / STEP; this.dr = (hush * this.answer(late, false) - this.er) / STEP;
      this.dSpit = (2.2 * this.r01() ** 2 - this.spit) / STEP;
      const d1 = exp(-dt / 0.008), d2 = exp(-dt / 0.032), body = (0.8 + 0.5 * big) * exp(-t / (0.07 + 0.06 * big)) * min(1, t / 0.003);
      let g = exp(-t / 0.008), h = exp(-t / 0.032);
      for (let i = 0; i < m; i++) {
        const s = this.t, w = this.rnd(), w2 = this.rnd();
        const front = s < 0.06, e = 0.3 * g + 0.12 * h, v = 3.4 * g + 2 * h;
        const xl = (front ? this.blast(s - max(0, wait)) : 0) + w * e, xr = (front ? this.blast(s + min(0, wait)) : 0) + (0.6 * w + 0.8 * w2) * e;
        g *= d1; h *= d2;
        this.al += (xl - this.al) * a; this.al2 += (this.al - this.al2) * a;
        this.ar += (xr - this.ar) * a; this.ar2 += (this.ar - this.ar2) * a;
        // (the grit of it, which a small loudspeaker plays too)
        this.ml += (w * v - this.ml) * d; this.ml2 += (this.ml - this.ml2) * d; this.mh += (this.ml2 - this.mh) * c;
        this.mr += (w2 * v - this.mr) * d; this.mr2 += (this.mr - this.mr2) * d; this.mh2 += (this.mr2 - this.mh2) * c;
        this.low += (w - this.low) * c; this.low2 += (this.low - this.low2) * c;
        // the slopes: each ear hears its own
        this.el += this.dl; this.er += this.dr; this.spit += this.dSpit;
        this.tl += (w2 * this.el - this.tl) * b; this.tl2 += (this.tl - this.tl2) * b;
        const w3 = this.rnd();
        this.tr += (w3 * this.er - this.tr) * b; this.tr2 += (this.tr - this.tr2) * b;
        const deep = 2.7 * body * this.low2;
        let l = soft(1.7 * (this.al2 + this.ml2 - this.mh + deep)) * pl + 4.6 * this.tl2, r = soft(1.7 * (this.ar2 + 0.5 * (this.ml2 - this.mh) + 0.85 * (this.mr2 - this.mh2) + deep)) * pr + 4.6 * this.tr2;
        if (fade > 0) { // (the gold: a dry hiss, that spits)
          this.hl += (w - this.hl) * 0.4; this.hr += (w3 - this.hr) * 0.4;
          l += fade * this.spit * (w - this.hl); r += fade * this.spit * (w3 - this.hr);
        }
        L[o + i] += go * l; R[o + i] += go * r;
        this.t += dt;
      }
    }
  }

  /** a dull knock out of a tube, then a tail of fire that goes away from you; and some whistle */
  private lift(n: number, L: Float64Array, R: Float64Array) {
    const { sr, near, loud, pl, pr, tube, pitch } = this, dt = 1 / sr, k = (f: number) => 1 - exp((-TAU * min(f, 0.4 * sr)) / sr), sings = this.kind === BANG.whistle;
    const a = k(3200 * near), b = k(520 + 500 * near), go = 0.3 * loud;
    for (let o = 0; o < n; o += STEP) {
      const m = min(STEP, n - o), t = this.t, left = clamp(1 - t / 1.85, 0, 1), hush = 0.5 * min(1, max(0, this.end - t) / 0.4), fizz = 0.055 * near * near * min(1, t / 0.12) * left ** 1.6;
      this.dSpit = (0.4 + 1.6 * this.r01() ** 2 - this.spit) / STEP;
      this.dl = (hush * this.answer(t + STEP * dt, true) - this.el) / STEP; this.dr = (hush * this.answer(t + STEP * dt, false) - this.er) / STEP;
      const knock = exp(-t / 0.042), puff = 1.5 * exp(-t / 0.03) * min(1, t / 0.0015);
      // it sings as long as it burns: up at once, then sinking as it gets slower, and never quite steady
      const f = pitch * (2050 + 950 * (1 - exp(-t / 0.13)) - 620 * (t / 1.7) ** 1.5) * (1 + 0.012 * (this.spit - 1)), song = sings ? 0.12 * near * min(1, t / 0.07) * clamp((1.62 - t) / 0.35, 0, 1) * (0.45 + 0.55 * left) : 0;
      for (let i = 0; i < m; i++) {
        const s = this.t, u = s / 0.0026, w = this.rnd(), w2 = this.rnd();
        this.ph += (tube * (1 + 0.5 * exp(-s / 0.012))) * dt; this.ph -= this.ph | 0;
        const x = (u < 9 ? (1 - u) * exp(-u) : 0) + 0.62 * knock * sin(TAU * this.ph);
        this.al += (x - this.al) * a; this.al2 += (this.al - this.al2) * a;
        this.low += (w * puff - this.low) * b; this.low2 += (this.low - this.low2) * b;
        this.el += this.dl; this.er += this.dr; this.spit += this.dSpit;
        this.tl += (w2 * this.el - this.tl) * b; this.tl2 += (this.tl - this.tl2) * b;
        this.tr += (w * this.er - this.tr) * b; this.tr2 += (this.tr - this.tr2) * b;
        this.hl += (w - this.hl) * 0.28; this.hr += (w2 - this.hr) * 0.28;
        let y = this.al2 + 1.2 * this.low2;
        if (song > 0) { this.ph2 += f * dt; this.ph2 -= this.ph2 | 0; const p = TAU * this.ph2; y += song * (sin(p) + 0.42 * sin(2 * p + 0.7) + 0.2 * sin(3 * p)) * (0.85 + 0.35 * w); }
        L[o + i] += go * (pl * (y + fizz * this.spit * (w - this.hl)) + 3 * this.tl2);
        R[o + i] += go * (pr * (y + fizz * this.spit * (w2 - this.hr)) + 3 * this.tr2);
        this.t += dt;
      }
    }
  }

  /** every star ends in small cracks: a few, then all of them at once, then the last; and they are all over that part of the sky */
  private sparks(n: number, L: Float64Array, R: Float64Array) {
    const { sr, near, loud, pl, pr } = this, dt = 1 / sr, k = (f: number) => 1 - exp((-TAU * min(f, 0.4 * sr)) / sr), go = 0.52 * loud ** 1.5;
    const a = k(10500 * near), b = k(900), sharp = exp(-dt / 0.00011), dull = exp(-dt / 0.0003), after = exp(-dt / 0.0011), grit = exp(-dt / 0.0045), rings = exp(-dt / 0.13);
    for (let o = 0; o < n; o += STEP) {
      const m = min(STEP, n - o), t = this.t, many = t < 1.65 ? min(1, (t / 0.35) ** 2) * min(1, (1.65 - t) / 0.75) : 0, p = (150 * many) / sr;
      for (let i = 0; i < m; i++) {
        const w = this.rnd(), w2 = this.rnd();
        if (p > 0 && this.r01() < p) {
          // (most are small, a few are loud)
          const v = 0.16 + 0.84 * this.r01() ** 3, side = this.rnd(), l = v * (1 - 0.7 * max(0, side)), r = v * (1 + 0.7 * min(0, side));
          if (this.r01() < 0.6) { this.sl += l; this.sr1 += r; this.bl += 0.1 * l; this.br += 0.1 * r; } else { this.ql += l; this.qr += r; this.bl += 0.27 * l; this.br += 0.27 * r; }
          this.gl += 0.3 * l; this.gr += 0.3 * r; this.ring += 0.05 * v;
        }
        const xl = this.sl + this.ql - this.bl + w * this.gl, xr = this.sr1 + this.qr - this.br + w2 * this.gr;
        this.sl *= sharp; this.sr1 *= sharp; this.ql *= dull; this.qr *= dull; this.bl *= after; this.br *= after; this.gl *= grit; this.gr *= grit; this.ring *= rings;
        this.al += (xl - this.al) * a; this.ar += (xr - this.ar) * a;
        this.tl += (w * this.ring - this.tl) * b; this.tr += (w2 * this.ring - this.tr) * b;
        L[o + i] += go * (pl * this.al + this.tl); R[o + i] += go * (pr * this.ar + this.tr);
        this.t += dt;
      }
    }
  }
}

/** all of them that are to be heard now */
export class Bangs {
  private noises: Noise[];
  private l = new Float64Array(STEP); private r = new Float64Array(STEP);
  constructor(sr: number) { this.noises = Array.from({ length: 16 }, (_, i) => new Noise(sr, i)); }
  /** another one, on a voice of its own (all of them busy: the one that began first) */
  go(kind: number, loud: number, pan: number) {
    if (loud < 0.012) return; // (nobody hears that)
    const { noises } = this, v = noises.find((b) => !b.on) ?? noises[0];
    v.go(kind, loud, pan);
    noises.push(noises.splice(noises.indexOf(v), 1)[0]);
  }
  /** n samples (not more than STEP): to each ear, and `far` of it to where the mountains answer */
  run(n: number, wl: Float64Array, wr: Float64Array, far: Float64Array) {
    const { l, r } = this;
    let any = false;
    for (const v of this.noises) if (v.on) { if (!any) { l.fill(0); r.fill(0); any = true; } v.run(n, l, r); }
    if (any) for (let i = 0; i < n; i++) { wl[i] += l[i]; wr[i] += r[i]; far[i] += 0.1 * (l[i] + r[i]); }
  }
}
