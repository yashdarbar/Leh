import { noiseAt } from './noisetex';

// The patchwork of village fields, shared by the ground (its colour), the ground cover (the crop standing on it) and the
// planting (props.ts: trees along the banks between the fields, walls by the road, sheaves on the cut ones), so that all
// of them agree. The two halves below, for the GPU and for the CPU, are the same sum; the hash is made of whole numbers,
// so both get the same answer.
//
// A plot is farmed or it isn't, all of it: how much field there is round a village (terrain.ts, the cover texture) only
// says how likely that is. What grows in it: mostly barley, further on or less far on from one part of the country to
// the next; and peas, alfalfa, mustard in flower, ploughed earth, and fields already cut.

export const GRAIN = 0, CUT = 1, LEAFY = 2, MUSTARD = 3, EARTH = 4;
const DEEP = 14, WIDE = 23, WARP = 26; // m: a plot's depth, its middling width, and how far its edges wander

export const FIELD_GLSL = /* glsl */ `
uniform sampler2D tCover;   // r: how much of the ground is field (terrain.ts)
uniform vec4 uCovBox;       // x0, z0, 1/width, 1/depth of it
struct Field {
  float on;      // farmed (1) or not (0)
  vec3 col;      // the crop's colour (linear)
  float high;    // how tall it stands (1: ripe barley; 0: nothing on it)
  float kind;    // ${GRAIN} barley, ${CUT} cut, ${LEAFY} peas and alfalfa, ${MUSTARD} mustard, ${EARTH} bare earth
  float ripe;    // how far on it is, 0..1
  float edge;    // m to the plot's border, where the banks and channels run
  float rows;    // m across the rows
};
float fieldHash(ivec2 p, uint s) {
  uvec2 q = uvec2(p) * uvec2(1597334673u, 3812015801u);
  uint n = (q.x ^ q.y ^ (s * 2654435769u)) * 1597334673u;
  n ^= n >> 16u; n *= 2246822519u; n ^= n >> 13u;
  return float(n >> 8u) / 16777216.0;
}
vec2 fieldWarp(vec2 xz) { return (textureLod(tNoise, xz / 230.0, 0.0).ra - 0.5) * ${WARP.toFixed(1)}; }
Field fieldAt(vec2 xz) {
  Field F;
  vec2 p = mat2(0.88, -0.47, 0.47, 0.88) * xz + fieldWarp(xz);
  // rows of plots: each row's its own width, and shifted, so the banks don't line up in a grid
  int row = int(floor(p.y / ${DEEP.toFixed(1)}));
  float w = ${WIDE.toFixed(1)} * (0.62 + 0.8 * fieldHash(ivec2(row, 4), 1u)), x = p.x / w + 7.0 * fieldHash(ivec2(row, 9), 2u);
  ivec2 id = ivec2(int(floor(x)), row);
  vec2 f = vec2(fract(x), fract(p.y / ${DEEP.toFixed(1)}));
  F.edge = min(min(f.x, 1.0 - f.x) * w, min(f.y, 1.0 - f.y) * ${DEEP.toFixed(1)});
  F.rows = f.y * ${DEEP.toFixed(1)};
  // its middle, and how much field there is there
  vec2 c = vec2((float(id.x) + 0.5 - 7.0 * fieldHash(ivec2(row, 9), 2u)) * w, (float(row) + 0.5) * ${DEEP.toFixed(1)});
  mat2 back = mat2(0.884, 0.4722, -0.4722, 0.884);
  vec2 mid = back * (c - fieldWarp(back * (c - fieldWarp(xz))));
  float here = textureLod(tCover, (xz - uCovBox.xy) * uCovBox.zw, 0.0).r;
  F.on = step(0.3 + 0.45 * fieldHash(id, 3u), textureLod(tCover, (mid - uCovBox.xy) * uCovBox.zw, 0.0).r) * step(0.3, here);
  F.edge = min(F.edge, (here - 0.3) * 12.0); // (and a bank where it is cut short, by the road or a house)
  float r = fieldHash(id, 5u), v = fieldHash(id, 6u);
  F.ripe = clamp((textureLod(tNoise, mid / 1900.0 + 0.13, 0.0).a - 0.36) / 0.3 + (v - 0.5) * 0.5, 0.0, 1.0);
  F.kind = ${GRAIN.toFixed(1)};
  vec3 k;
  if (r < 0.64) {
    // barley: green, then pale in the ear, then turning, then straw
    k = mix(vec3(0.33, 0.41, 0.22), vec3(0.47, 0.50, 0.29), smoothstep(0.0, 0.4, F.ripe));
    k = mix(k, vec3(0.71, 0.60, 0.39), smoothstep(0.4, 0.95, F.ripe));
    F.high = 0.8 + 0.3 * F.ripe;
  } else if (r < 0.76 && F.ripe > 0.45) { k = vec3(0.67, 0.58, 0.42); F.high = 0.17; F.kind = ${CUT.toFixed(1)}; }
  else if (r < 0.8) { k = vec3(0.41, 0.47, 0.30); F.high = 0.5; F.kind = ${LEAFY.toFixed(1)}; }
  else if (r < 0.88) { k = vec3(0.33, 0.41, 0.24); F.high = 0.62; F.kind = ${LEAFY.toFixed(1)}; }
  else if (r < 0.92) { k = vec3(0.58, 0.55, 0.25); F.high = 0.95; F.kind = ${MUSTARD.toFixed(1)}; }
  else { k = vec3(0.54, 0.46, 0.36); F.high = 0.0; F.kind = ${EARTH.toFixed(1)}; }
  F.col = pow(k * (0.92 + 0.16 * fieldHash(id, 7u)), vec3(2.2));
  return F;
}
`;

const hash = (x: number, y: number, s: number) => {
  let n = Math.imul(Math.imul(x, 1597334673) ^ Math.imul(y, 3812015801 | 0) ^ Math.imul(s, 2654435769 | 0), 1597334673);
  n ^= n >>> 16; n = Math.imul(n, 2246822519 | 0); n ^= n >>> 13;
  return (n >>> 8) / 16777216;
};

export interface Plot { on: boolean; kind: number; ripe: number; edge: number; /** the way its rows run (radians) */ along: number; id: string }

/** The plot under a place; field(x, z) is how much of the ground is field there, 0..1. */
export function plotAt(x: number, z: number, field: (x: number, z: number) => number): Plot {
  const warp = (a: number, b: number) => [(noiseAt(0, a / 230, b / 230) - 0.5) * WARP, (noiseAt(3, a / 230, b / 230) - 0.5) * WARP];
  const back = (a: number, b: number) => [0.884 * a - 0.4722 * b, 0.4722 * a + 0.884 * b];
  const [wx, wz] = warp(x, z), px = 0.88 * x + 0.47 * z + wx, pz = -0.47 * x + 0.88 * z + wz;
  const row = Math.floor(pz / DEEP), w = WIDE * (0.62 + 0.8 * hash(row, 4, 1)), off = 7 * hash(row, 9, 2), q = px / w + off, col = Math.floor(q);
  const fx = q - col, fz = pz / DEEP - row;
  const cx = (col + 0.5 - off) * w, cz = (row + 0.5) * DEEP;
  const m0 = back(cx - wx, cz - wz), [w2, w3] = warp(m0[0], m0[1]), mid = back(cx - w2, cz - w3);
  const r = hash(col, row, 5), v = hash(col, row, 6);
  const ripe = Math.min(1, Math.max(0, (noiseAt(3, mid[0] / 1900 + 0.13, mid[1] / 1900 + 0.13) - 0.36) / 0.3 + (v - 0.5) * 0.5));
  const here = field(x, z);
  return {
    on: here >= 0.3 && field(mid[0], mid[1]) >= 0.3 + 0.45 * hash(col, row, 3),
    kind: r < 0.64 ? GRAIN : r < 0.76 && ripe > 0.45 ? CUT : r < 0.88 ? LEAFY : r < 0.92 ? MUSTARD : EARTH,
    ripe, edge: Math.min(Math.min(fx, 1 - fx) * w, Math.min(fz, 1 - fz) * DEEP, (here - 0.3) * 12), along: Math.atan2(0.47, 0.88), id: `${col}:${row}`,
  };
}
