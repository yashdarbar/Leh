// What lies on the trail up the mountain above Spangmik (layout.ts), from the bottom to the top: a frozen stream and mud in
// the gully, broken stones on the bends, snow pressed by tyres, and ice on the last stretch.
//
// It is worked out once, metre by metre and a hand's width at a time across, into one small picture. The wheels read it
// (main.ts: groundFrom) and so does the graphics card (road.ts), so what looks like ice is ice, to the hand's width. Then
// it is the tyres' (vehicle.ts: how each holds, and drags) and the ears' (jeepsound.ts).
import * as THREE from 'three';
import { Simplex2, clamp, lerp, smoothstep } from './noise';
import type { Nearest, Polyline } from './polyline';
import type { Yard } from './roads';
import { atOnce, type Steps } from './breath';

/** each 0..1; none of it: the bare gravel */
export interface Lying { ice: number; mud: number; stones: number; snow: number }
/** how much of it is snow, ice or mud, so that no dust comes off it */
export const wetOf = (l: Lying | null | undefined) => (l ? Math.min(1, l.ice + l.mud + l.snow) : 0);

/** the picture: a texel every so many metres along and across, and how far to each side of the middle it goes */
const ALONG = 1, ACROSS = 0.25, WIDE = 5, HIGH = (2 * WIDE) / ACROSS + 1;
/** where it says so much, half of the ground is covered; from the first to the second it goes over from none to all */
const FROM = 0.35, FULL = 0.65;
/** the ruts in the mud, and the tracks in the snow: how far from their middle, how wide (m), and how deep in mud */
const RUT = 0.78, RUT_W = 0.24, DEEP = 0.07;
/** and their middle wanders a little from the trail's own */
const rutsAt = (m: number) => 0.22 * Math.sin(m * 0.21) + 0.12 * Math.sin(m * 0.47 + 1.3);

/** The ice. From where to where along the trail (m); its middle, at the first and at the last; and how far it reaches from that. */
const ICE = [
  // the stream runs down one side, slips across, and goes on down the other: there is room to get by
  [118, 153, 2.6, 2.4, 0.95], [150, 168, 2.4, -2.3, 0.95], [165, 207, -2.3, -2.65, 0.95],
  // where the trail is level under a wet slope it has spread over all of it
  [327, 384, 0, 0, 4.7],
  // two frozen puddles
  [1176, 1189, 1.5, 1.2, 1.25], [1200, 1214, -1.5, -1.3, 1.3],
  // near the top, a piece on one side, then on the other, and one across the last few metres
  [1494, 1511, -1.7, -1.5, 1.45], [1561, 1579, 1.9, 1.7, 1.3], [1592, 1612, -1.9, -1.7, 1.35], [1671, 1687, 0, 0, 4.4],
];

const up = (a: number, b: number, m: number) => smoothstep(a, b, m);
const between = (a: number, a1: number, b: number, b1: number, m: number) => up(a, a1, m) * (1 - up(b, b1, m));

export class TrailGround {
  private data: Uint8Array;
  private long: number;
  private rough = new Simplex2(611);
  private tex: THREE.DataTexture | null = null;
  /** it is all worked out (fill) */
  private full = false;

  constructor(private road: Polyline, private yard: Yard) {
    this.long = Math.ceil((road.length - road.start) / ALONG) + 1;
    this.data = new Uint8Array(this.long * HIGH * 4);
  }

  /** Work it all out. (Whoever asks for something of it before that has it done at once.) */
  *fill(): Steps {
    if (this.full) return;
    const { road, long: W, data: D } = this, H = HIGH, noise = new Simplex2(2712);
    const a = [0, 0, 0, 0, 0], b = [0, 0, 0, 0, 0], byte = (v: number) => Math.round(clamp(v, 0, 1) * 255);
    for (let i = 0; i < W; i++) {
      if (i % 32 === 0) yield;
      const m = i * ALONG, s = road.start + m;
      road.at(Math.max(road.start, s - 4), a); road.at(Math.min(road.length, s + 4), b);
      const turn = Math.atan2(b[4], b[3]) - Math.atan2(a[4], a[3]), bend = up(0.22, 0.6, Math.abs(Math.atan2(Math.sin(turn), Math.cos(turn))));
      const wet = 0.74 * between(198, 226, 318, 331, m) + 0.95 * between(381, 390, 402, 416, m);
      const rubble = between(410, 440, 1265, 1335, m) * (0.42 + 0.5 * bend), white = up(1215, 1338, m);
      for (let j = 0; j < H; j++) {
        const off = j * ACROSS - WIDE, ao = Math.abs(off), n = noise.noise(m / 11, off / 3.1), n2 = noise.noise(m / 3.7 + 40, off / 1.5 + 7), wheel = Math.exp(-(((ao - RUT) / 0.4) ** 2));
        // (the ice: how far in from its edge, in metres, and that is ragged)
        let inside = -9;
        for (const [m0, m1, c0, c1, wide] of ICE) {
          const t = clamp((m - m0) / (m1 - m0), 0, 1), c = lerp(c0, c1, t), all = wide > 3, slant = all ? 0.9 * off : 0, half = all ? wide : wide * (1 - 0.55 * (2 * t - 1) ** 6);
          inside = Math.max(inside, Math.min(half + 0.35 * n - Math.abs(off - c), (m - m0 + slant) * 0.45 + 0.7 * n2, (m1 - m + slant) * 0.45 + 0.7 * n2));
        }
        const ice = 0.5 + inside, bare = 1 - smoothstep(FROM, FULL, ice);
        const snow = white * 1.2 - 0.15 + 0.28 * n + 0.14 * n2 - (1 - white) * 0.18 * wheel, clear = bare * (1 - smoothstep(FROM, FULL, snow));
        const mud = 0.5 + (wet - 0.5) * 1.15 + 0.2 * n + 0.12 * n2, stones = rubble + (ao > 2.2 ? 0.12 * rubble : 0) + 0.25 * n2 + 0.15 * n;
        const o = (j * W + i) * 4;
        D[o] = byte(ice); D[o + 1] = byte(wet > 0.02 ? mud : 0); D[o + 2] = byte(rubble > 0.02 ? stones * clear : 0); D[o + 3] = byte(white > 0 ? snow : 0);
      }
    }
    this.full = true;
  }

  /** is this up on the flat top, where the trail ends? */
  top(x: number, z: number) { const q = this.yard; return Math.abs(x - q.x) < q.w / 2 + 2 && Math.abs(z - q.z) < q.d / 2 + 2; }

  /** What is under a wheel at x, z: written into `out`. near: the nearest place on the trail; none: up on the top of it.
   *  Returns how much higher the ground is for it, or lower (m). */
  under(x: number, z: number, near: Nearest | null, out: Lying) {
    if (!near) { out.snow = 1; return 0; }
    if (!this.full) atOnce(this.fill());
    const m = near.s - this.road.start, off = near.d * near.side, ao = near.d, W = this.long, D = this.data;
    const u = clamp(m / ALONG, 0, W - 1.001), v = clamp((off + WIDE) / ACROSS, 0, HIGH - 1.001), i = Math.floor(u), j = Math.floor(v), fu = u - i, fv = v - j, o = (j * W + i) * 4;
    const read = (c: number) => { const e = o + c, f = e + W * 4; return smoothstep(FROM, FULL, lerp(lerp(D[e], D[e + 4], fu), lerp(D[f], D[f + 4], fu), fv) / 255); };
    // (the snow goes on beside the trail; the rest ends with it)
    const on = 1 - smoothstep(3.7, 4.3, ao);
    out.snow = read(3);
    if (on <= 0) return 0;
    const bare = 1 - (out.ice = read(0) * on);
    out.snow *= bare; out.mud = read(1) * on * bare; out.stones = read(2) * on * bare;
    let h = 0;
    if (out.stones > 0) h += out.stones * (0.05 * smoothstep(0, 0.8, this.rough.noise(x / 0.62, z / 0.62)) + 0.014 * this.rough.noise(x / 0.31 + 9, z / 0.31));
    if (out.mud > 0) { const e = (Math.abs(off - rutsAt(m)) - RUT) / RUT_W; h += out.mud * (0.022 * this.rough.noise(x / 0.9 + 50, z / 0.9) - DEEP * Math.exp(-e * e)); }
    if (out.snow > 0) h += out.snow * 0.016 * this.rough.noise(x / 1.1 + 90, z / 1.1);
    return h * on;
  }

  /** the picture, for the graphics card */
  get texture() {
    if (this.tex) return this.tex;
    atOnce(this.fill());
    const t = (this.tex = new THREE.DataTexture(this.data, this.long, HIGH, THREE.RGBAFormat));
    t.magFilter = THREE.LinearFilter;
    t.minFilter = THREE.LinearMipmapLinearFilter;
    t.generateMipmaps = true;
    t.anisotropy = 4;
    t.colorSpace = THREE.NoColorSpace;
    t.needsUpdate = true;
    return t;
  }
  /** and how many texels it has */
  get size() { return new THREE.Vector2(this.long, HIGH); }
}

/** the same on the graphics card: before the road's own code */
export const TRAIL_GLSL = /* glsl */ `
#ifdef TRAIL
uniform sampler2D tLies;
uniform vec2 uLies;
#endif
`;

/** and in it, once the gravel is there (road.ts: its names are used here): lies = how much of each there is, thin its raw reading */
export const TRAIL_LOOK = /* glsl */ `
#ifdef TRAIL
  vec4 thin = texture2D(tLies, (vec2(s / ${ALONG.toFixed(2)}, (off + ${WIDE.toFixed(1)}) / ${ACROSS.toFixed(2)}) + 0.5) / uLies);
  vec4 nt = texture2D(tNoise, P * 1.35), rub = texture2D(tGrit, P / 6.7 + 0.31);
  vec4 lie = smoothstep(${FROM.toFixed(2)}, ${FULL.toFixed(2)}, thin + (vec4(n2, nt.r, nt.r, nt.r) - 0.5) * vec4(0.12, 0.3, 0.35, 0.35) * step(0.02, thin));
  { // (names of its own)
  float pathM = off - 0.22 * sin(s * 0.21) - 0.12 * sin(s * 0.47 + 1.3), rq = (abs(pathM) - ${RUT.toFixed(2)}) / ${RUT_W.toFixed(2)}, rut = exp(-rq * rq);
  float sq = rq * 0.72, press = exp(-sq * sq), close = 1.0 - smoothstep(0.012, 0.05, fs);
  vec2 over = vec2(-vRoad.w, vRoad.z) * sign(pathM), bump = nt.gb * 2.0 - 1.0;
  float bars = sin((s + 0.35 * abs(abs(pathM) - ${RUT.toFixed(2)})) * 58.0) * close; // the blocks of the tyres, pressed in

  // broken stones, a fist to a head in size, over the gravel
  float heap = lie.z, big = smoothstep(1.0 - 0.72 * heap, 1.03 - 0.72 * heap, rub.b) * step(0.02, heap), small = smoothstep(1.0 - 0.8 * heap, 1.03 - 0.8 * heap, grit.b) * step(0.02, heap);
  vec3 rock = mix(gc, vec3(0.31, 0.295, 0.28), 0.66);
  c *= 1.0 - 0.3 * heap;
  c = mix(c, rock * (0.5 + 0.95 * grit.a), small);
  c = mix(c, rock * (0.55 + 1.05 * rub.a), big);
  lean = mix(mix(lean, (grit.rg * 2.0 - 1.0) * 0.9, small), (rub.rg * 2.0 - 1.0) * 1.15, big);

  // mud: dark and wet, churned between the ruts, and water standing in them here and there
  vec4 clod = texture2D(tNoise, P * 0.62 + 0.4);
  float muddy = lie.y, stood = muddy * smoothstep(0.0, 0.1, rut - 1.12 + 0.75 * smoothstep(0.44, 0.66, n1 * 0.6 + wide.a * 0.4) + 0.22 * (nt.r - 0.5) + 0.2 * (clod.r - 0.5)); // (as deep as the rut is there)
  float lip = exp(-(abs(rq) - 1.75) * (abs(rq) - 1.75) * 5.0); // (what the wheels pressed out of it, along both sides)
  c = mix(c, gc * mix(vec3(0.36, 0.312, 0.28), vec3(0.56, 0.5, 0.455), smoothstep(0.3, 0.72, clod.r * 0.45 + nt.r * 0.55)) * (1.0 - 0.42 * rut + 0.3 * lip), muddy);
  lean = mix(lean, bump * mix(0.9, 0.2, rut) + (clod.gb * 2.0 - 1.0) * mix(1.1, 0.3, rut) + over * ${((2 * DEEP * 1.5) / RUT_W).toFixed(3)} * rq * rut + vRoad.zw * bars * 0.3 * smoothstep(0.55, 0.9, rut), muddy) * (1.0 - stood);
  gloss *= 1.0 - max(muddy, heap);
  wetK = muddy * mix(0.16, 0.5, rut);
  c *= 1.0 - 0.35 * stood;
  poolK = stood;

  // snow: pressed smooth and a little grey where the wheels go, loose crumbs beside
  float snowy = lie.w;
  c = mix(c, mix(vec3(0.83, 0.86, 0.91) * (0.88 + 0.2 * nt.r), mix(vec3(0.6, 0.645, 0.71), gc * 1.3, 0.16 + 0.2 * smoothstep(0.5, 0.7, n1)) * (0.9 + 0.14 * n2), press * 0.92), snowy);
  lean = mix(lean, bump * mix(0.42, 0.08, press) + over * 0.2 * sq * press + vRoad.zw * bars * 0.13 * press, snowy);
  wetK *= 1.0 - snowy; poolK *= 1.0 - snowy;
  gloss = mix(gloss, 0.16 * press, snowy);

  // ice: clear and dark where it is thick, milky in places, with white cracks right through it, bubbles, and frost along its edge
  float icy = lie.x, frost = icy * (1.0 - smoothstep(0.62, 0.95, thin.x + (nt.r - 0.5) * 0.3)), milk = smoothstep(0.42, 0.66, n1 * 0.5 + wide.r * 0.3 + nt.r * 0.2);
  float line = abs(texture2D(tNoise, P * 0.047 + 0.23).a - 0.5), net = texture2D(tTar, (P + (clod.gb - 0.5) * 0.5) / 13.0 + 0.17).g;
  float vein = max((1.0 - smoothstep(0.0, 0.003 + fo * 0.02, line)) * (1.0 - smoothstep(0.03, 0.15, fo)), smoothstep(0.62, 0.78, net) * (1.0 - smoothstep(0.05, 0.3, fo))) * (0.35 + 0.9 * nt.a), froth = smoothstep(0.62, 0.7, grit.b) * grit.a * (1.0 - smoothstep(0.004, 0.02, fs));
  vec3 clear = mix(gc * 0.2 + vec3(0.008, 0.024, 0.03), vec3(0.34, 0.43, 0.48), 0.06 + 0.6 * milk) + vec3(0.42, 0.47, 0.5) * vein + vec3(0.1, 0.12, 0.13) * froth;
  c = mix(c, mix(clear, vec3(0.72, 0.77, 0.82), frost * 0.85), icy);
  lean = mix(lean, bump * (0.045 + 0.3 * frost) + (clod.gb * 2.0 - 1.0) * 0.05, icy);
  wetK = mix(wetK, 1.0 - 0.8 * frost, icy);
  poolK = mix(poolK, (1.0 - 0.55 * milk) * (1.0 - 0.6 * min(vein, 1.0)) * (1.0 - frost), icy);
  gloss *= 1.0 - icy;
  }
  diffuseColor.rgb = c;
#endif
`;

/** and at the trail's edge: the ice reaches out to where it ends by itself, and the snow goes over into what lies beside it */
export const TRAIL_EDGE = /* glsl */ `
#ifdef TRAIL
  in1 = mix(in1, max(in1, min(4.0 - ao - 0.5 * smoothstep(0.42, 0.62, texture2D(tNoise, P * 0.21).r), (thin.x - 0.42) * 1.6)), smoothstep(0.0, 0.4, lie.x));
  soft = mix(soft, 0.32, lie.w);
#endif
`;
