// What a wheel is changed with, made to be looked at from arm's length: a bottle jack on its plank, the lever that works
// it, a four-way brace, the loose nuts, the hub a wheel leaves bare, and the tool that pushes a plug into a cut.
//
// Everything that turns about an axle, or goes on to one, lies along x: x = 0 on the wheel's side, + towards you.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { rb } from './parts';
import { rod, tint } from './shapes';

type P2 = [r: number, along: number];
/** turned on a lathe, standing up along y, or lying along x. (Two points in one place: a sharp edge) */
const up = (p: P2[], n = 28) => new THREE.LatheGeometry(p.map(([r, y]) => new THREE.Vector2(Math.max(r, 1e-4), y)), n);
const out = (p: P2[], n = 28) => up(p, n).rotateZ(-Math.PI / 2);
const one = (list: THREE.BufferGeometry[]) => mergeGeometries(list.map((g) => { const c = g.index ? g.toNonIndexed() : g; c.deleteAttribute('uv'); return c; }), false)!;
/** a piece of a round wall, towards +x */
const patch = (r: number, y0: number, y1: number, wide: number) => new THREE.LatheGeometry([new THREE.Vector2(r, y0), new THREE.Vector2(r, y1)], 10, Math.PI / 2 - wide / 2, wide);
/** six flat sides */
const hex = (g: THREE.BufferGeometry) => { const c = g.toNonIndexed(); c.computeVertexNormals(); return c; };

const RED = 0x7a1610, STEEL = 0x8d9195, WORN = 0x6b6d6f, DARK = 0x1a1b1c, HOLE = 0x050505;

/** how many nuts hold a wheel, how far from its middle, and how far out from it they sit (realparts.ts, `hub`) */
export const NUTS = 5, NUT_R = 0.052, NUT_X = 0.0486;
/** where nut k sits round the wheel, from y towards z */
export const nutAngle = (k: number) => ((k + 0.5) / NUTS) * 2 * Math.PI;
/** the brace: how far out from the nut its cross bar is, and how far out it reaches; and where a hand holds each */
export const BRACE = { bar: 0.17, end: 0.34, grip: 0.135 };
/** the lever: how long it is; the jack: how high its lever's socket is, and the top of its body */
export const LEVER = 0.92, SOCKET = { x: 0.078, y: 0.088 }, BODY = 0.207;

/** painted: what is not bare metal. The ram is 1 m, to be scaled; the head sits on top of it. y = 0 on the ground */
export function jack() {
  const body = one([
    tint(rb(0.3, 0.032, 0.2, 0.004).translate(0, 0.016, 0), 0x6f5334),
    ...[-0.11, 0.115].map((x) => tint(rb(0.018, 0.036, 0.202, 0.002).translate(x, 0.017, 0), 0x574026)),
    tint(rb(0.128, 0.018, 0.108, 0.006).translate(0.008, 0.041, 0), RED),
    tint(up([[0.052, 0.049], [0.052, 0.055], [0.0485, 0.06], [0.0485, 0.18], [0.0485, 0.18], [0.044, 0.189], [0.032, 0.193], [0.032, 0.193]]), RED),
    // (its plate, half worn off)
    tint(patch(0.0488, 0.105, 0.15, 1.1), 0x5d5a50), tint(patch(0.049, 0.118, 0.124, 0.8), DARK), tint(patch(0.049, 0.131, 0.134, 0.8), DARK),
    tint(rb(0.05, 0.034, 0.036, 0.008).translate(0.056, 0.064, 0), RED),
  ]);
  const metal = one([
    tint(up([[0.032, 0.19], [0.032, 0.203], [0.029, BODY], [0.018, BODY]]), WORN),
    tint(up([[0.0125, 0.06], [0.0125, 0.082], [0.0125, 0.082], [0.008, 0.082], [0.008, 0.11]], 16).translate(0.066, 0, 0), STEEL),
    // the screw that lets it down again
    tint(up([[0.009, 0], [0.009, 0.012], [0.009, 0.012], [0, 0.012]], 14).rotateX(Math.PI / 2).translate(-0.02, 0.066, 0.045), WORN),
    tint(rb(0.016, 0.003, 0.003, 0.001).translate(-0.02, 0.066, 0.0575), HOLE),
  ]);
  // (a coarse thread, and the ribbed saddle that bites into the frame)
  const thread: P2[] = [];
  for (let k = 0; k <= 5; k++) thread.push([0.0155, k * 0.005], [0.0135, k * 0.005 + 0.0025]);
  return {
    body, metal,
    ram: one([tint(up([[0.0205, 0], [0.0205, 1], [0.0205, 1], [0, 1]]), STEEL)]),
    head: one([tint(up(thread), WORN), tint(up([[0.0155, 0.028], [0.0215, 0.03], [0.0215, 0.03], [0.0215, 0.039], [0.0215, 0.039], [0.017, 0.037], [0, 0.037]]), WORN)]),
  };
}

/** its lever, out along x from the socket */
export function lever() {
  return {
    metal: one([tint(rod([0.02, 0, 0], [LEVER - 0.12, 0, 0], 0.0105, 0.0105, 14), 0x5c5f62), tint(out([[0.0125, -0.012], [0.0155, -0.012], [0.0155, -0.012], [0.0155, 0.062], [0.0155, 0.062], [0.0105, 0.064]], 16), WORN)]),
    grip: one([tint(out([[0.0105, LEVER - 0.2], [0.0145, LEVER - 0.196], [0.0145, LEVER - 0.012], [0.012, LEVER - 0.003], [0, LEVER]], 16), 0x201f1e), ...[0, 1, 2, 3, 4, 5].map((k) => tint(out([[0.0145, LEVER - 0.18 + k * 0.028], [0.0155, LEVER - 0.176 + k * 0.028], [0.0155, LEVER - 0.166 + k * 0.028], [0.0145, LEVER - 0.162 + k * 0.028]], 16), 0x191817))]),
  };
}

/** the brace, its socket over the nut at 0, its cross bar along y */
export function brace() {
  const socket: P2[] = [[0.0118, 0.016], [0.0118, 0], [0.0118, 0], [0.0158, 0.0005], [0.0158, 0.0005], [0.0158, 0.036], [0.0125, 0.045], [0.0088, 0.048]];
  const end = () => [tint(out(socket, 18), WORN), tint(out([[0.0125, 0.012], [0, 0.012]], 12), HOLE)];
  const { bar, end: far } = BRACE, half = 0.2, list = [...end(), ...end().map((g) => g.rotateY(Math.PI).translate(far, 0, 0))];
  for (const s of [1, -1]) list.push(...end().map((g) => g.rotateZ(s * -Math.PI / 2).translate(bar, s * half, 0)));
  list.push(tint(rod([0.04, 0, 0], [far - 0.04, 0, 0], 0.0088, 0.0088, 14), STEEL), tint(rod([bar, -half + 0.04, 0], [bar, half - 0.04, 0], 0.0088, 0.0088, 14), STEEL), tint(new THREE.SphereGeometry(0.0145, 14, 10).scale(1.1, 1.1, 0.85).translate(bar, 0, 0), WORN));
  return one(list);
}

/** one loose nut, its cone to the wheel */
export function nut() {
  return one([
    tint(hex(out([[0.0085, 0.001], [0.0107, 0.005], [0.0107, 0.016], [0.0086, 0.0195], [0.0055, 0.0195]], 6)), STEEL),
    tint(out([[0.0055, 0.0195], [0.0055, 0.008], [0, 0.008]], 12), HOLE), tint(out([[0, 0.001], [0.0085, 0.001]], 6), DARK),
  ]);
}

/** what a wheel leaves bare: the brake disc, the hub over it with its bolts, and the cap on the bearing */
export function hub() {
  const list = [
    tint(out([[0.07, -0.034], [0.149, -0.034], [0.1515, -0.032], [0.1515, -0.032], [0.1515, -0.018], [0.149, -0.016], [0.149, -0.016], [0.1, -0.016]], 48), 0xa3a5a6),
    tint(out([[0.1, -0.0155], [0.09, -0.0165], [0.08, -0.015], [0.077, 0.022], [0.072, 0.03], [0.072, 0.03], [0.036, 0.03]], 40), 0x4b3a2e),
    tint(out([[0.036, 0.03], [0.034, 0.046], [0.028, 0.054], [0.012, 0.057], [0, 0.057]], 28), 0x2b2c2d),
  ];
  for (let k = 0; k < NUTS; k++) {
    const a = nutAngle(k), bolt: P2[] = [[0.0062, 0.03]];
    for (let i = 0; i < 9; i++) bolt.push([0.0062, 0.037 + i * 0.003], [0.0054, 0.0385 + i * 0.003]);
    bolt.push([0.0045, 0.0645], [0, 0.0645]);
    list.push(tint(out(bolt, 12).translate(0, Math.cos(a) * NUT_R, Math.sin(a) * NUT_R), WORN));
  }
  return one(list);
}

/** the plug tool: its tip at 0, the bar for the fist across it along y; and the sticky brown plug threaded through its eye */
export const PLUGGER = 0.1;
export function plugger() {
  return {
    metal: one([tint(rod([0.002, 0, 0], [PLUGGER, 0, 0], 0.0022, 0.0032, 10), STEEL)]),
    grip: one([tint(rod([PLUGGER, -0.052, 0], [PLUGGER, 0.052, 0], 0.0115, 0.0115, 14), 0x7c1712), ...[-1, 1].map((s) => tint(new THREE.SphereGeometry(0.0115, 12, 8).translate(PLUGGER, s * 0.052, 0), 0x7c1712)), tint(out([[0.006, PLUGGER - 0.02], [0.009, PLUGGER - 0.008]], 12), DARK)]),
    plug: one([tint(rod([0.012, -0.026, 0.002], [0.012, 0.026, -0.002], 0.0036, 0.0036, 8), 0x3a2414)]),
  };
}
