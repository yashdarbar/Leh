// Somebody's camp, as it goes over the line. It stands still, so it takes no room of its own in the word of where they are, which
// goes out twelve times a second: it is cut into small pieces, and one of them goes with each (wire.ts), over and over. So whoever
// comes later gets to know of it too, and a piece that was lost comes again. What is new goes first, and quickly.
//
// A piece is one digit, and which one it is. The digits make four numbers: where the tent is, where the fire is, how high it burns,
// and the lantern together with a flat tyre (of which the word has no room to tell while it brings a piece of a camp).

/** somebody's camp, as others need to know it */
export interface Camped {
  /** the tent stands by itself, or it is beside what they drive (the camper van has its own roof and an awning for it) */
  lone: boolean;
  /** which side of what they drive it is on, or the kitchen of the tent: 1 left, -1 right */
  side: number;
  /** where the tent is, and which way its door looks */
  x: number; z: number; yaw: number;
  /** the fire: how far from the middle between the two stools (so many times STRIDE), and which way from it the wood lies (twelfths of a turn); or none */
  fire: { a: number; b: number; pile: number } | null;
  /** how high it burns: 0 cold, 1 only its embers, and up to HIGHEST */
  flame: number;
  /** the lantern is lit */
  lamp: boolean;
}
export const HIGHEST = 10, STRIDE = 0.2;

/** the digits go from 0 to 10; how many of them each number has, and all together; how many different pieces there are */
const BASE = 11, GROUPS = [11, 4, 1, 1], PARTS = 17;
export const PIECES = PARTS * BASE;
/** where the tent is: one step of it (m), and after how many they begin again. So nobody is told of a tent that is further from its owner than FAR (m) */
const STEP = 1 / 16, ROUND = 8192;
export const FAR = 240;
/** the number for no fire */
const NONE = BASE ** 4 - 1;
const from = GROUPS.map((_, g) => GROUPS.slice(0, g).reduce((a, b) => a + b, 0)), groupOf = GROUPS.flatMap((n, g) => Array<number>(n).fill(g));
const mod = (a: number, b: number) => ((a % b) + b) % b;

/** all its digits. flat: which tyre has no air (-1: all have) */
function digits(c: Camped, flat: number) {
  const tent = (((c.lone ? 2 : 0) + (c.side > 0 ? 1 : 0)) * 360 + mod(Math.round((c.yaw * 180) / Math.PI), 360)) * ROUND * ROUND + mod(Math.round(c.x / STEP), ROUND) * ROUND + mod(Math.round(c.z / STEP), ROUND);
  const fire = c.fire ? ((c.fire.a + 16) * 33 + c.fire.b + 16) * 12 + mod(c.fire.pile, 12) : NONE;
  const out: number[] = [];
  [tent, fire, c.flame, (flat + 1) * 2 + (c.lamp ? 1 : 0)].forEach((n, g) => { for (let i = 0; i < GROUPS[g]; i++) { out.push(n % BASE); n = Math.floor(n / BASE); } });
  return out;
}

/** you tell them of your camp */
export class Telling {
  private now: number[] | null = null;
  /** what goes first, and the one that went last of those that go round and round */
  private soon: number[] = []; private last = 0;
  /** as it is now (null: none) */
  set(c: Camped | null, flat: number) {
    const was = this.now, now = (this.now = c && digits(c, flat));
    if (!now || !was) return this.again();
    GROUPS.forEach((n, g) => {
      const all = Array.from({ length: n }, (_, i) => from[g] + i);
      if (all.some((i) => now[i] !== was[i])) this.soon = [...this.soon.filter((i) => groupOf[i] !== g), ...all, ...all];
    });
  }
  /** somebody is there who knows nothing of it: all of it again, and twice, since a piece may get lost */
  again() { const all = this.now ? this.now.map((_, i) => i) : []; this.soon = [...all, ...all]; }
  get hurry() { return this.soon.length > 0; }
  /** the next piece of it, or -1: there is none */
  piece() {
    if (!this.now) return -1;
    const i = this.soon.shift() ?? (this.last = (this.last + 1) % PARTS);
    return i * BASE + this.now[i];
  }
}

/** and they tell you of theirs */
export class Told {
  /** as far as you know (null: none), and a number that changes when anything of it stands somewhere else */
  camp: Camped | null = null; no = 0;
  /** which of their tyres has no air, or -1 */
  flat = -1;
  private digits = new Array<number>(PARTS).fill(-1);

  /** one more piece. near: where they are themselves */
  take(piece: number, near: { x: number; z: number }) {
    const i = Math.floor(piece / BASE), v = piece % BASE, g = groupOf[i], { digits } = this, n = GROUPS[g], o = from[g];
    if (digits[i] === v) return;
    // (another one than before: then the rest of that number may be old as well, and only counts when it has come again)
    if (digits[i] >= 0) digits.fill(-1, o, o + n);
    digits[i] = v;
    let all = 0;
    for (let k = n - 1; k >= 0; k--) { if (digits[o + k] < 0) return; all = all * BASE + digits[o + k]; }
    if (g === 0) {
      const way = Math.floor(all / (ROUND * ROUND)), at = (n: number, by: number) => { const d = n * STEP - by, far = ROUND * STEP; return by + d - far * Math.round(d / far); };
      if (way >= 4 * 360) return;
      this.camp = { fire: null, flame: 0, lamp: false, ...this.camp, lone: way >= 720, side: Math.floor(way / 360) % 2 ? 1 : -1, x: at(Math.floor(all / ROUND) % ROUND, near.x), z: at(all % ROUND, near.z), yaw: ((way % 360) * Math.PI) / 180 };
      this.no++;
    }
    // (whatever else there was word of before it was known where the tent is)
    if (this.camp) for (let q = g || 1; q <= (g || 3); q++) this.rest(q);
  }
  private rest(g: number) {
    const c = this.camp!, { digits } = this, o = from[g];
    if (g === 1) {
      if (digits.slice(o, o + 4).some((d) => d < 0)) return;
      const n = digits[o] + BASE * (digits[o + 1] + BASE * (digits[o + 2] + BASE * digits[o + 3])), ab = Math.floor(n / 12);
      c.fire = ab < 33 * 33 ? { a: Math.floor(ab / 33) - 16, b: (ab % 33) - 16, pile: n % 12 } : null;
      this.no++;
    } else if (digits[o] >= 0) {
      if (g === 2) c.flame = digits[o]; else { c.lamp = digits[o] % 2 === 1; this.flat = Math.min(3, (digits[o] >> 1) - 1); }
    }
  }
  /** it is packed up */
  end() { if (!this.camp && this.digits[0] < 0) return; this.camp = null; this.flat = -1; this.digits.fill(-1); this.no++; }
}
