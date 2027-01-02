// A hall worked out from nothing to numbers: its shape, its light, its figures, and how dark it is in its corners. It takes seconds,
// and the statues alone make hundreds of megabytes that are thrown away again. So it is done beside the game, by a worker
// (hallwork.ts), and only where there is none as a part of it, a little in every frame. Nothing in here may need the page.
import * as THREE from 'three';
import type { Steps } from './breath';
import { bake } from './hallbake';
import { figures, room } from './hall';

export interface Made {
  pos: Float32Array; nor: Float32Array; col: Float32Array; uv: Float32Array; kind: Float32Array; free: Float32Array; idx: Uint16Array | Uint32Array; flames: Float32Array;
  /** round all of it: the middle and how far (m) */
  round: [number, number, number, number];
  /** the boxes of light (hallbake.ts): how many spots each way, where they begin, how far they go */
  day: Uint16Array; lamp: Uint16Array; back: Uint16Array; spots: [number, number, number]; lo: [number, number, number]; size: [number, number, number];
  solid: [number, number, number, number][]; door: { x: number; w: number; h: number; z: number };
}

export function* making(which: number, low: boolean): Steps<Made> {
  const R = yield* room(which, low), light = yield* bake(R.lo, R.hi, R.boxes, R.openings, R.lamps);
  yield* figures(R, which);
  const n = R.pos.length / 3, { pos, nor, free } = R;
  for (let i = 0; i < n; i++) {
    if (free[i] < 0) free[i] = pos[i * 3 + 2] > R.hi.z + 0.02 ? 0.85 : light.near(pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2], nor[i * 3], nor[i * 3 + 1], nor[i * 3 + 2]);
    if (i % 60 === 0) yield;
  }
  const P = new Float32Array(pos), s = new THREE.Box3().setFromArray(P).getBoundingSphere(new THREE.Sphere());
  yield;
  return {
    pos: P, nor: new Float32Array(nor), col: new Float32Array(R.col), uv: new Float32Array(R.uv), kind: new Float32Array(R.kind), free: new Float32Array(free),
    idx: n < 65536 ? new Uint16Array(R.idx) : new Uint32Array(R.idx), flames: new Float32Array(R.flames), round: [s.center.x, s.center.y, s.center.z, s.radius],
    day: light.day, lamp: light.lamp, back: light.back, spots: light.spots, lo: R.lo.toArray(), size: light.size.toArray(), solid: R.solid, door: R.door,
  };
}
/** what of it can be handed over without a copy */
export const given = (m: Made) => [m.pos, m.nor, m.col, m.uv, m.kind, m.free, m.idx, m.flames, m.day, m.lamp, m.back].map((a) => a.buffer as ArrayBuffer);
