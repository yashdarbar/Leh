import * as THREE from 'three';
import type { Layout } from './layout';
import type { Terrain } from './terrain';
import type { Flags } from './kit';
import { ROAD_HALF } from './layout';
import { ROAD_LIFT } from './road';
import { FROTH_GLSL, INDUS, SCREEN_GLSL, SKY_GLSL, waterMaterial } from './water';
import { UNFINISH_GLSL } from './post';
import { TILE } from './waves';
import { uDryHalf, uDryMid, uJeep } from './passair';
import { makeNearest } from './polyline';
import { mulberry32, clamp, lerp, smoothstep } from './noise';

// What you see of the stream that runs over the road before Pangong (ford.ts has its course and its depth).
//
// The lake and the Indus are drawn as one closed sheet that paints its own bed. A hand's depth of clear water isn't like
// that: you look at the road and the gravel through it. So here the real ground stays in the picture, and the water only
// does to it what water does: darkens it, breaks its stones up as the surface moves, throws the net of sunlight on it,
// and lays the sky, the hills and the dark of the vehicle over that, more of them the flatter you look.
//
// The surface moves in three ways:
//  - the ripples ride down with the current, drawn out where it runs quick;
//  - behind stones, and where it falls, stand waves and froth that stay in their places (a picture made at the start);
//  - round the crossing the water is a real surface (Wash, below): wheels and feet push it away, it closes behind them,
//    and the waves run out over it, are carried off and die at the edges.

/** The water round the crossing as heights on a grid (the wave equation), a froth over it, all drifting with the current. */
class Wash {
  readonly tex: THREE.DataTexture;
  readonly n: number;
  readonly cell: number;
  /** its corner; it slides on with the current until a whole cell is full, and then the numbers move over by one */
  readonly at = new THREE.Vector4();
  on = false;
  private h: Float32Array; private v: Float32Array; private f: Float32Array; private wet: Uint8Array; private out: Uint8Array;
  private quiet = 99; private acc = 0; private ox = 0; private oz = 0;

  constructor(private x0: number, private z0: number, wide: number, low: boolean, private flow: [number, number], wet: (x: number, z: number) => boolean) {
    const n = (this.n = low ? 96 : 144), c = (this.cell = wide / n);
    this.h = new Float32Array(n * n); this.v = new Float32Array(n * n); this.f = new Float32Array(n * n);
    this.wet = Uint8Array.from({ length: n * n }, (_, k) => { const i = k % n, j = (k / n) | 0; return i > 1 && j > 1 && i < n - 2 && j < n - 2 && wet(x0 + (i + 0.5) * c, z0 + (j + 0.5) * c) ? 1 : 0; });
    this.out = new Uint8Array(n * n * 4).fill(128);
    this.tex = new THREE.DataTexture(this.out, n, n, THREE.RGBAFormat, THREE.UnsignedByteType);
    this.tex.magFilter = this.tex.minFilter = THREE.LinearFilter;
    this.tex.needsUpdate = true;
    this.at.set(x0, z0, 1 / wide, 0);
  }

  covers(x: number, z: number) { const w = this.n * this.cell; return x > this.x0 && z > this.z0 && x < this.x0 + w && z < this.z0 + w; }

  /** Something as wide as r goes through at (vx, vz): it heaps the water up before it and leaves a hollow behind. k: how hard */
  push(x: number, z: number, vx: number, vz: number, r: number, k: number, froth: number) {
    const { n, cell: c, h, f, wet } = this, gx = (x - this.x0 - this.ox) / c - 0.5, gz = (z - this.z0 - this.oz) / c - 0.5, w = Math.ceil((r * 2.2) / c), v = Math.hypot(vx, vz) || 1;
    for (let j = Math.max(1, Math.floor(gz) - w); j <= Math.min(n - 2, gz + w + 1); j++) for (let i = Math.max(1, Math.floor(gx) - w); i <= Math.min(n - 2, gx + w + 1); i++) {
      const q = j * n + i;
      if (!wet[q]) continue;
      const dx = ((i - gx) * c) / r, dz = ((j - gz) * c) / r, g = Math.exp(-(dx * dx + dz * dz)), ahead = (dx * vx + dz * vz) / v;
      h[q] = clamp(h[q] + k * g * (ahead * 1.1 - 0.45), -0.13, 0.13);
      f[q] = Math.min(1, f[q] + froth * g);
    }
    this.quiet = 0;
    this.on = true;
  }

  update(dt: number) {
    if (!this.on) return;
    this.quiet += dt;
    if (this.quiet > 9) { this.on = false; this.h.fill(0); this.v.fill(0); this.f.fill(0); return; }
    this.ox += this.flow[0] * dt; this.oz += this.flow[1] * dt;
    const { cell: c, n } = this;
    while (Math.abs(this.ox) >= c) { this.roll(Math.sign(this.ox)); this.ox -= Math.sign(this.ox) * c; }
    while (Math.abs(this.oz) >= c) { this.roll(Math.sign(this.oz) * n); this.oz -= Math.sign(this.oz) * c; }
    this.at.x = this.x0 + this.ox; this.at.y = this.z0 + this.oz;
    this.acc = Math.min(this.acc + dt, 0.05);
    while (this.acc >= STEP) { this.acc -= STEP; this.step(); }
    this.show();
  }

  /** every number moves by so many places in the grid */
  private roll(by: number) {
    for (const a of [this.h, this.v, this.f]) { if (by > 0) { a.copyWithin(by, 0, a.length - by); a.fill(0, 0, by); } else { a.copyWithin(0, -by); a.fill(0, a.length + by); } }
  }

  private step() {
    const { h, v, f, wet, n } = this, k = ((SPEED / this.cell) ** 2) * STEP, damp = Math.exp(-0.9 * STEP), sink = Math.exp(-0.3 * STEP), thin = Math.exp(-STEP / 1.9);
    for (let q = n + 1; q < n * n - n - 1; q++) if (wet[q]) v[q] = (v[q] + k * (h[q - 1] + h[q + 1] + h[q - n] + h[q + n] - 4 * h[q])) * damp;
    for (let q = n + 1; q < n * n - n - 1; q++) {
      if (!wet[q]) { h[q] *= 0.7; v[q] = 0; f[q] *= 0.8; continue; }
      h[q] = (h[q] + v[q] * STEP) * sink;
      f[q] *= thin;
    }
  }

  /** its slopes, heights and froth, for the shader */
  private show() {
    const { h, f, n, out } = this, k = 127 / (2 * this.cell * SLOPE);
    for (let q = n; q < n * n - n; q++) {
      out[q * 4] = clamp(128 + (h[q + 1] - h[q - 1]) * k, 1, 255);
      out[q * 4 + 1] = clamp(128 + (h[q + n] - h[q - n]) * k, 1, 255);
      out[q * 4 + 2] = clamp(128 + h[q] * (127 / HIGH), 1, 255);
      out[q * 4 + 3] = f[q] * 255;
    }
    this.tex.needsUpdate = true;
  }
}
/** its waves' speed (m/s), as over a hand's depth; its step (s); the steepest slope and the highest wave the picture can hold */
const SPEED = 1.35, STEP = 1 / 90, SLOPE = 0.9, HIGH = 0.14;

const VERT = /* glsl */ `
  attribute vec4 aFlow; // how far down the stream (as the current counts it), across it, and the unit tangent (x, z)
  attribute vec4 aWater; // its depth, how white it runs, how far along it is (m), and whether there is tar under it
  varying vec3 vW, vN;
  varying vec4 vFlow, vWater;
  #include <fog_pars_vertex>
  void main() {
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vW = wp.xyz; vN = normal; vFlow = aFlow; vWater = aWater;
    vec4 mvPosition = viewMatrix * wp;
    gl_Position = projectionMatrix * mvPosition;
    #include <fog_vertex>
  }`;

/** the picture of what stands still in the stream: how many metres of it, and how wide, it shows */
const WIDE = 9;

const FRAG = /* glsl */ `
  uniform float uTime, uLong, uWash;
  uniform vec3 uSun, uSunCol, uSkyFill, uScatter, uSky, uHorizon, uGlint, uDryMid, uDryHalf;
  uniform float uEve;
  uniform sampler2D tNoise, tWaves, tCaust, tStill, tWash, tHills;
  uniform vec4 uWashAt, uHead, uHeadTo;
  uniform mat4 uJeep;
  varying vec3 vW, vN;
  varying vec4 vFlow, vWater;
  #include <common>
  #include <fog_pars_fragment>
  #include <shadowmap_pars_fragment>
  #if defined(USE_SHADOWMAP) && NUM_DIR_LIGHT_SHADOWS > 0
  uniform mat4 directionalShadowMatrix[NUM_DIR_LIGHT_SHADOWS];
  #endif
  ${UNFINISH_GLSL}
  ${SCREEN_GLSL}
  ${FROTH_GLSL}
  ${SKY_GLSL}
  vec4 waveAt(vec2 p) { return texture2D(tWaves, p / ${TILE.toFixed(1)}); }

  // stones on the bed, each its own shade, with dark gaps between: x: how light, 0.5 to 1.25
  float pebbles(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    float a = 9.0, b = 9.0, own = 0.0;
    for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
      vec2 g = vec2(float(x), float(y)), o = vec2(fHash(i + g), fHash(i + g + 41.7)) * 0.8 + 0.1 + g - f;
      float d = dot(o, o);
      if (d < a) { b = a; a = d; own = fHash(i + g + 17.3); } else if (d < b) b = d;
    }
    return mix(0.8, 0.82 + 0.4 * own, smoothstep(0.0, 0.3, sqrt(b) - sqrt(a)));
  }

  float sunAt(vec3 p) {
    float k = ridgeSun(p + vec3(0.0, 0.5, 0.0)) * cloudSun(p);
  #if defined(USE_SHADOWMAP) && NUM_DIR_LIGHT_SHADOWS > 0
    vec4 sc = directionalShadowMatrix[0] * vec4(p.x, p.y + 0.05, p.z, 1.0);
    if (all(greaterThan(sc.xyz, vec3(0.0))) && all(lessThan(sc.xyz, vec3(1.0)))) {
      vec2 st = 0.9 / directionalLightShadows[0].shadowMapSize;
      float sh = 0.0;
      for (int j = 0; j <= 1; j++) for (int i = 0; i <= 1; i++) sh += texture(directionalShadowMap[0], vec3(sc.xy + (vec2(i, j) - 0.5) * 2.0 * st, sc.z + directionalLightShadows[0].shadowBias));
      k *= sh * 0.25;
    }
  #endif
    return k;
  }

  void main() {
    vec3 P = vW, toCam = cameraPosition - P;
    float dist = length(toCam);
    vec3 V = toCam / dist;
    vec2 T = normalize(vFlow.zw), B = vec2(-T.y, T.x);
    float near = 1.0 - smoothstep(25.0, 70.0, dist);

    // --- what the wheels and the feet have done to it
    vec2 push = vec2(0.0);
    float heap = 0.0, froth = 0.0;
    vec2 wa = (P.xz - uWashAt.xy) * uWashAt.z;
    if (uWash > 0.5 && all(greaterThan(wa, vec2(0.01))) && all(lessThan(wa, vec2(0.99)))) {
      vec4 w = texture2D(tWash, wa);
      push = (w.rg * 255.0 - 128.0) / 127.0 * ${SLOPE.toFixed(2)};
      heap = (w.b * 255.0 - 128.0) / 127.0 * ${HIGH.toFixed(2)};
      froth = w.a;
    }

    // --- how deep it is here (its edge licks to and fro over the gravel, and no edge is a clean line)
    float rag = (texture2D(tNoise, P.xz * 0.31).r - 0.5) * 0.05 + (texture2D(tNoise, P.xz * 1.1 + 0.3).r - 0.5) * 0.025;
    float lap = 0.006 * sin(uTime * 2.1 + vWater.z * 1.7) + 0.004 * sin(uTime * 3.4 - vWater.z * 2.9 + P.x);
    float depth = vWater.x + rag * smoothstep(0.16, 0.02, vWater.x) + lap + heap * 0.8;
    float in01 = smoothstep(0.0, 0.03, depth);

    // --- the surface. fp: a place that goes down with the current
    vec2 fp = vec2(vFlow.x - uTime, vFlow.y), still = vec2(vWater.z / uLong, vFlow.y / ${WIDE.toFixed(1)} + 0.5);
    still += 0.0011 * vec2(sin(uTime * 2.7 + vWater.z * 2.0) * 0.2, sin(uTime * 3.3 + vWater.z * 3.0)); // (what stands still trembles)
    vec4 st = texture2D(tStill, still);
    vec4 w1 = waveAt(fp * vec2(1.3, 1.9)), w2 = waveAt(mat2(0.83, -0.56, 0.56, 0.83) * (fp * vec2(0.7, 1.0) + vec2(uTime * 0.22, 0.0)) + 3.7);
    vec4 boil = texture2D(tNoise, vec2(fp.x * 0.09, fp.y * 0.24));
    float thick = smoothstep(0.0, 0.07, depth), rough = (0.55 + 1.1 * vWater.y) * thick;
    vec2 run = (w1.xy * 0.8 + w2.xy * 0.9 + (boil.gb - 0.5) * 0.5) * rough + (st.rg - 0.502) * 1.5 * thick;
    vec2 w3 = waveAt(mat2(0.94, 0.34, -0.34, 0.94) * fp * vec2(5.3, 6.7) + 1.3).xy;
    vec2 fine = (w1.zw + w2.zw * 0.7 + w3 * 0.9 * near) * rough * near;
    vec2 slope = T * (run.x + fine.x) + B * (run.y + fine.y) + push;
    slope += -vN.xz / max(vN.y, 0.3);
    vec3 N = normalize(vec3(-slope.x, 1.0, -slope.y));
    float sun = sunAt(P);

    // --- the ground seen through it: its stones where the bent line of sight meets them, and the net of light on them
    vec2 bend = T * run.x + B * run.y + push;
    vec3 Tw = refract(-V, normalize(vec3(-bend.x * 1.6, 1.0, -bend.y * 1.6)), 0.75);
    vec2 q = P.xz + Tw.xz / max(-Tw.y, 0.35) * max(depth, 0.0);
    float through = 0.7;
    if (near > 0.0) {
      float gravel = mix(1.0, 0.55, vWater.w), stones = pebbles(q * 7.0) * 0.6 + pebbles(q * 15.0 + 5.0) * 0.4;
      through *= mix(1.0, stones, near * gravel * thick);
      vec3 Lw = normalize(-refract(-uSun, vec3(0.0, 1.0, 0.0), 0.75));
      float net = texture2D(tCaust, (fp * vec2(1.3, 1.9) + (q - P.xz)) / ${TILE.toFixed(1)}, 0.4).r;
      through *= 1.0 + clamp(heap * 11.0, -0.4, 0.6) * (0.4 + 0.6 * sun); // (a wave gathers the light on the bed under it, a hollow spreads it)
      through *= mix(1.0, clamp(net, 0.55, 2.2), 0.5 * sun * near * thick * smoothstep(0.1, 0.5, Lw.y));
    }
    // (past its edge the ground is dark and wet as far as it splashes, and dries from there)
    float damp = smoothstep(-0.085, -0.01, vWater.x + rag * 0.8);
    float clear = mix(1.0, min(through, 1.0), max(in01, 0.75 * damp));
    vec3 own = uScatter * 0.55 + vec3(0.02, 0.022, 0.018);
    vec3 body = own * (uSunCol * 0.6 * sun + uSkyFill) * (1.0 - exp(-4.0 * max(depth, 0.0)));

    // --- what it mirrors: the sky, the hills round it, and what stands in it
    float cosV = max(dot(N, V), 0.0);
    float F = (0.02 + 0.98 * pow(1.0 - min(sqrt(cosV * cosV + 0.002), 1.0), 5.0)) * mix(0.35 * damp, 1.0, in01);
    vec3 R = reflect(-V, N);
    R.y = abs(R.y) + 0.02;
    R = normalize(R);
    vec3 refl = skyIn(R);
    float ridge = texture2D(tHills, vec2(atan(R.x, R.z) / 6.2831853, 0.5)).r;
    vec3 hill = mix(vec3(0.36, 0.29, 0.22) * (uSunCol * 0.75 * mix(0.5, 1.0, smoothstep(-0.3, 0.7, -dot(R.xz, uSun.xz))) + uSkyFill * 0.8), uHorizon, 0.16);
    refl = mix(hill, refl, smoothstep(ridge - 0.012, ridge + 0.02, R.y));
    {
      vec3 o = (uJeep * vec4(P, 1.0)).xyz - uDryMid, d = mat3(uJeep) * R, h = uDryHalf * vec3(0.96, 0.9, 0.96);
      vec3 inv = 1.0 / (abs(d) + 1e-4) * sign(d + 1e-6), a = (-h - o) * inv, b = (h - o) * inv, lo = min(a, b), hi = max(a, b);
      float t0 = max(max(lo.x, lo.y), lo.z), t1 = min(min(hi.x, hi.y), hi.z);
      refl *= 1.0 - 0.8 * smoothstep(-0.05, 0.25, t1 - max(t0, 0.0)) * step(0.0, t1);
    }
    // (the sun flashes off wrinkles too small to be seen as anything else)
    vec2 wrinkle = waveAt(fp * vec2(15.0, 18.0) + 7.9).xy * 1.3 * rough * near;
    float sd = max(dot(reflect(-V, normalize(N - vec3(T * wrinkle.x + B * wrinkle.y, 0.0).xzy)), uSun), 0.0);
    vec3 glint = uGlint * sun * (pow(sd, 700.0) * 6.0 + pow(sd, 90.0) * 0.1) * in01;

    // --- white water: where it falls, behind stones, along its edges, and where something has just gone through it
    float white = clamp(vWater.y * 0.62 + st.b * 0.95 + 0.16 * smoothstep(0.05, 0.012, depth) * (0.4 + vWater.y), 0.0, 1.0);
    float foam = 0.0;
    vec2 fr = fp * vec2(1.0, 1.25) + slope * 0.12;
    if (white > 0.03) {
      float n = 0.34 * fNoise(fr * vec2(3.4, 5.0)) + 0.36 * fNoise(fr * vec2(11.0, 13.0) + 3.7) + 0.3 * fNoise(fr * vec2(30.0, 34.0) + 9.1);
      float th = 1.0 - 0.6 * white;
      foam = mix(smoothstep(th - 0.08, th + 0.22, n), white * 0.3, 1.0 - near) * 0.85;
    }
    if (froth > 0.02) {
      vec2 fq = P.xz - uWashAt.xy; // (the froth goes where the water goes)
      float n = 0.36 * fNoise(fq * 6.0) + 0.34 * fNoise(fq * 17.0 + 3.7) + 0.3 * fNoise(fq * 43.0 + 9.1);
      float th = 1.0 - 0.68 * froth;
      foam = max(foam, smoothstep(th - 0.06, th + 0.24, n) * min(1.0, froth * 3.0) * 0.85);
    }
    foam *= smoothstep(-0.005, 0.02, depth);
    vec3 to = P - uHead.xyz;
    float d2 = dot(to, to), lamp = uHead.w * 0.2 / max(d2, 6.0) * smoothstep(uHeadTo.w, min(uHeadTo.w + 0.07, 1.0), dot(to, uHeadTo.xyz) / sqrt(d2));
    vec3 light = uSunCol * 0.9 * sun + uSkyFill * 1.6;
    vec3 shown = unfinish(toScreen(light)) + min(lamp, 1.4) * vec3(1.0, 0.9, 0.72) * 0.7;

    // all of it as one colour over the ground
    float a = 1.0 - clear * (1.0 - F) * (1.0 - foam);
    vec3 col = (unfinish(toScreen(body)) * in01 * (1.0 - F) + unfinish(toScreen(refl)) * F) * (1.0 - foam) + shown * foam + glint * (1.0 - foam);
    if (a < 0.004) discard;
    gl_FragColor = vec4(col / a, a);
    #include <fog_fragment>
  }`;

export class FordWater {
  readonly group = new THREE.Group();
  readonly wash: Wash;
  private mat: THREE.ShaderMaterial;
  private mid: THREE.Vector3;
  private far: number;
  /** how fast it runs over the road, and which way (m/s) */
  readonly flow: [number, number];

  constructor(L: Layout, T: Terrain, ripples: { tWaves: THREE.Texture; tCaust: THREE.Texture }, lamp: Flags['uniforms'], rocks: { geo: THREE.BufferGeometry[]; mat: THREE.Material }, low: boolean) {
    const F = L.ford, S = F.line, STEPS = 0.45, rows = Math.floor(S.length / STEPS) + 1, A = 19, nr = makeNearest(), pt = [0, 0, 0, 0, 0];
    /** the ground you see at a place: the land, or the road and its shoulders */
    const seen = (x: number, z: number) => {
      const h = T.heightAt(x, z);
      if (!L.road.nearest(x, z, 8, nr)) return h;
      const d = nr.d, y = nr.y + ROAD_LIFT;
      return Math.max(h, d < ROAD_HALF ? y : d < ROAD_HALF + 0.45 ? y - 0.015 : d < ROAD_HALF + 1.5 ? lerp(y - 0.015, y - 0.4, (d - ROAD_HALF - 0.45) / 1.05) : -99);
    };
    // how steeply it falls, and so how fast and how white it runs
    const fall = (s: number) => { S.at(Math.max(0, s - 1.6), pt); const a = pt[1]; S.at(Math.min(S.length, s + 1.6), pt); return (a - pt[1]) / 3.2; };
    const pos: number[] = [], flow: number[] = [], look: number[] = [], idx: number[] = [], quick: number[] = [];
    let u = 0;
    for (let r = 0; r < rows; r++) {
      const s = r * STEPS, f = fall(s), v = clamp(7 * Math.sqrt(Math.max(f, 0.002)), 0.4, 2.1), white = smoothstep(0.045, 0.11, f), half = F.halfAt(s);
      u += STEPS / v;
      quick.push(white);
      S.at(s, pt);
      for (let k = 0; k < A; k++) {
        const a = ((k / (A - 1)) * 2 - 1) * (half + 1.9), x = pt[0] - pt[4] * a, z = pt[2] + pt[3] * a, g = seen(x, z), w = F.face(x, z, ROAD_LIFT), deep = w === null ? -0.3 : w - g;
        pos.push(x, Math.max(w ?? g, g + 0.012), z);
        flow.push(u, a, pt[3], pt[4]);
        look.push(deep, white, s, L.road.nearest(x, z, 8, nr) ? 1 - smoothstep(ROAD_HALF - 0.2, ROAD_HALF + 0.5, nr.d) : 0);
        if (r && k) { const q = r * A + k; idx.push(q - A - 1, q - A, q - 1, q - 1, q - A, q); }
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('aFlow', new THREE.Float32BufferAttribute(flow, 4));
    geo.setAttribute('aWater', new THREE.Float32BufferAttribute(look, 4));
    geo.setIndex(idx);
    geo.computeVertexNormals();
    if (geo.attributes.normal.getY(Math.floor(rows / 2) * A + 9) < 0) { idx.reverse(); geo.setIndex(idx); geo.computeVertexNormals(); } // (it faces up)
    geo.computeBoundingSphere();
    this.mid = geo.boundingSphere!.center;
    this.far = geo.boundingSphere!.radius;

    // the stones in it and along it
    const rnd = mulberry32(4930), stones: { s: number; a: number; r: number }[] = [], places: THREE.Matrix4[][] = rocks.geo.map(() => []), up = new THREE.Vector3(0, 1, 0);
    for (let k = 0; k < 400 && stones.length < 74; k++) {
      const s = 4 + rnd() * (S.length - 8), half = F.halfAt(s), a = (rnd() * 2 - 1) * (half + 0.7), r = 0.1 + rnd() ** 2.4 * 0.34;
      S.at(s, pt);
      const x = pt[0] - pt[4] * a, z = pt[2] + pt[3] * a;
      if ((L.road.nearest(x, z, 9, nr) && nr.d < ROAD_HALF + 1.7 + r) || stones.some((q) => Math.hypot(q.s - s, q.a - a) < (q.r + r) * 1.3)) continue;
      stones.push({ s, a, r });
      places[k % places.length].push(new THREE.Matrix4().compose(new THREE.Vector3(x, T.heightAt(x, z) + r * 0.1, z), new THREE.Quaternion().setFromAxisAngle(up, rnd() * 6.28), new THREE.Vector3(r * (1 + 0.4 * rnd()), r * (0.85 + 0.4 * rnd()), r)));
    }
    const shades = [0x9a8d7c, 0x857a6c, 0xa69a8a, 0x766e64].map((h) => new THREE.Color(h));
    places.forEach((list, g) => {
      const m = new THREE.InstancedMesh(rocks.geo[g], rocks.mat, list.length);
      list.forEach((p, i) => { m.setMatrixAt(i, p); m.setColorAt(i, shades[(i * 7 + g) % 4]); });
      m.castShadow = m.receiveShadow = true;
      m.computeBoundingSphere();
      this.group.add(m);
    });

    S.at(F.over, pt);
    this.flow = [pt[3] * 0.75, pt[4] * 0.75];
    const wide = 20;
    this.wash = new Wash(pt[0] - wide / 2, pt[2] - wide / 2, wide, low, this.flow, (x, z) => { const w = F.face(x, z, ROAD_LIFT); return w !== null && w - seen(x, z) > 0.004; });

    this.mat = waterMaterial({ ...INDUS, scatter: [0.03, 0.12, 0.13] }, {}, { ...ripples, tStill: standing(S.length, stones, (s) => quick[Math.min(rows - 1, Math.round(s / STEPS))], (s) => F.halfAt(s), low), tWash: this.wash.tex, tHills: skyline(T, this.mid) }, new THREE.Vector4(), VERT, FRAG);
    Object.assign(this.mat.uniforms, { uLong: { value: S.length }, uWash: { value: 0 }, uWashAt: { value: this.wash.at }, uJeep, uDryMid, uDryHalf, uHead: lamp.uHead, uHeadTo: lamp.uHeadTo });
    this.mat.polygonOffset = true; this.mat.polygonOffsetFactor = -4; this.mat.polygonOffsetUnits = -8; // (over the tar, which is drawn over the ground the same way)
    const m = new THREE.Mesh(geo, this.mat);
    m.renderOrder = 2;
    m.receiveShadow = true;
    m.matrixAutoUpdate = false;
    this.group.add(m);
  }

  /** is it close enough to see it move? */
  near(p: THREE.Vector3) { return p.distanceTo(this.mid) < this.far + 160; }

  /** Something goes through the water here. False: it isn't this water, or not where it can be pushed about. */
  push(x: number, z: number, vx: number, vz: number, dt: number, r = 0.2) {
    if (!this.wash.covers(x, z)) return false;
    const v = Math.hypot(vx, vz), go = Math.min(1, v / 1.2), n = Math.max(1, Math.ceil((v * dt) / 0.12));
    // (every bit of the way since the last frame)
    for (let k = 0; k < n; k++) { const b = (k / n) * dt; this.wash.push(x - vx * b, z - vz * b, vx, vz, r, (go * (3.4 + 0.3 * v) * dt) / n, (Math.min(9, 0.5 + v * 1.1) * go * dt * 2.2) / n); }
    return true;
  }

  /** A foot comes down in it, or something falls into it. False: it isn't this water */
  step(x: number, z: number, k: number) {
    if (!this.wash.covers(x, z)) return false;
    this.wash.push(x, z, 0, 0, 0.17, 0.4 * k, 1.3 * k);
    return true;
  }

  update(t: number, dt: number) {
    this.wash.update(dt);
    this.mat.uniforms.uTime.value = t;
    this.mat.uniforms.uWash.value = this.wash.on ? 1 : 0;
  }
}

/** What stays in its place in the stream while the water runs through it, looked at from above: rg the slopes of the standing
 *  waves (down the stream, across it), b how white it is. */
function standing(long: number, stones: { s: number; a: number; r: number }[], white: (s: number) => number, half: (s: number) => number, low: boolean) {
  const w = low ? 1024 : 2048, h = low ? 64 : 128, H = new Float32Array(w * h), W = new Float32Array(w * h), ds = long / w, da = WIDE / h, rnd = mulberry32(77);
  const each = (s0: number, s1: number, a0: number, a1: number, fn: (s: number, a: number, k: number) => void) => {
    for (let j = Math.max(0, Math.floor((a0 / WIDE + 0.5) * h)); j < Math.min(h, (a1 / WIDE + 0.5) * h); j++) for (let i = Math.max(0, Math.floor(s0 / ds)); i < Math.min(w, s1 / ds); i++) fn((i + 0.5) * ds, ((j + 0.5) / h - 0.5) * WIDE, j * w + i);
  };
  // behind every stone a wedge of broken water, a wave at each side of it, and a cushion before it
  for (const { s: s0, a: a0, r } of stones) {
    if (Math.abs(a0) > half(s0)) continue;
    const tail = r * 7, hi = 0.05 * Math.min(1, r / 0.2);
    each(s0 - r * 3, s0 + tail * 1.6, a0 - r - tail * 0.7, a0 + r + tail * 0.7, (s, a, k) => {
      const d = s - s0, e = Math.abs(a - a0), arm = (e - r * 0.9 - Math.max(0, d) * 0.36) / (0.06 + 0.05 * Math.max(0, d)), out = Math.exp(-Math.max(0, d) / tail);
      if (d > -r) { H[k] += hi * Math.exp(-arm * arm) * out; W[k] = Math.max(W[k], 0.75 * out ** 1.6 * Math.exp(-((e / (r * 0.95)) ** 2)) * smoothstep(-r, r * 0.6, d) + 0.35 * out * Math.exp(-arm * arm)); }
      H[k] += hi * 0.8 * Math.exp(-(((d + r * 1.25) / (r * 0.5)) ** 2) - (e / r) ** 2);
    });
  }
  // and small waves that stand over the stones of the bed, in patches, crosswise
  for (let k = 0; k < long * 3.2; k++) {
    const s0 = rnd() * long, a0 = (rnd() * 2 - 1) * half(s0) * 0.85, len = 0.22 + 0.3 * rnd() + 0.3 * white(s0), r = 0.35 + rnd() * 0.7, skew = (rnd() - 0.5) * 1.1, hi = len * (0.012 + 0.03 * white(s0)), ph = rnd() * 6.28;
    each(s0 - r * 2, s0 + r * 2, a0 - r * 1.4, a0 + r * 1.4, (s, a, q) => { const x = (s - s0) / r, y = (a - a0) / (r * 0.7), g = Math.exp(-x * x - y * y); H[q] += hi * g * Math.cos(((s - s0 + (a - a0) * skew) / len) * 6.283 + ph); W[q] += 0.22 * g * white(s0); });
  }
  const px = new Uint8Array(w * h * 4);
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
    const k = j * w + i, hs = (H[j * w + Math.min(w - 1, i + 1)] - H[j * w + Math.max(0, i - 1)]) / (2 * ds), ha = (H[Math.min(h - 1, j + 1) * w + i] - H[Math.max(0, j - 1) * w + i]) / (2 * da);
    px.set([clamp(128 + hs * 85, 0, 255), clamp(128 + ha * 85, 0, 255), clamp(W[k], 0, 1) * 255, 255], k * 4);
  }
  const tex = new THREE.DataTexture(px, w, h, THREE.RGBAFormat, THREE.UnsignedByteType);
  tex.magFilter = THREE.LinearFilter; tex.minFilter = THREE.LinearMipmapLinearFilter; tex.generateMipmaps = true; tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

/** how high the land stands all round, seen from the water: the sine of its height, for every way you can look (atan(x, z)) */
function skyline(T: Terrain, at: THREE.Vector3) {
  const n = 256, up = new Float32Array(n);
  for (let k = 0; k < n; k++) {
    const a = ((k + 0.5) / n) * Math.PI * 2, x = Math.sin(a), z = Math.cos(a);
    for (let r = 14; r < 7000; r *= 1.045) { const dy = T.groundAt(at.x + x * r, at.z + z * r) - at.y; up[k] = Math.max(up[k], dy / Math.hypot(dy, r)); }
  }
  const tex = new THREE.DataTexture(Uint16Array.from(up, (v) => THREE.DataUtils.toHalfFloat(v)), n, 1, THREE.RedFormat, THREE.HalfFloatType);
  tex.wrapS = THREE.RepeatWrapping;
  tex.magFilter = tex.minFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  return tex;
}
