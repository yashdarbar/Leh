// The light in a hall, worked out once: how much comes to every spot from the doorway and the openings under the roof, how
// much from the butter lamps, from which side, and what the walls throw back. A coarse box of spots (about 0.4 m apart) is
// enough, for light in a room changes slowly. The colours and strengths come later (hallmat.ts), so one box serves for the
// whole day. The game has one real lamp only (the headlight), and that one can't light a room.
//
// For each spot four numbers: the light from all sides together, and the way it comes from (its length: how much of it comes
// that way).
import * as THREE from 'three';

/** x0 y0 z0 x1 y1 z1 */
export type Box = [number, number, number, number, number, number];
/** a hole that daylight comes in by: a corner, its two sides, and how bright it is. sky: only sky is seen through it */
export interface Opening { at: THREE.Vector3; u: THREE.Vector3; v: THREE.Vector3; nu: number; nv: number; k: number; sky: boolean }
export interface Lamp { at: THREE.Vector3; k: number }
export interface Baked { day: THREE.Data3DTexture; lamp: THREE.Data3DTexture; back: THREE.Data3DTexture; lo: THREE.Vector3; size: THREE.Vector3; near: (x: number, y: number, z: number, nx: number, ny: number, nz: number) => number }

const CELL = 0.42;

export function* bake(lo: THREE.Vector3, hi: THREE.Vector3, boxes: Box[], openings: Opening[], lamps: Lamp[]): Generator<void, Baked> {
  const size = hi.clone().sub(lo), nx = Math.ceil(size.x / CELL), ny = Math.ceil(size.y / CELL), nz = Math.ceil(size.z / CELL), n = nx * ny * nz;
  const B = new Float32Array(boxes.length * 6), m = boxes.length;
  boxes.forEach((b, i) => B.set(b, i * 6));
  /** is anything between? d: the way, not of length 1; up to t = 1 of it */
  const hidden = (x: number, y: number, z: number, dx: number, dy: number, dz: number) => {
    const ix = 1 / (dx || 1e-9), iy = 1 / (dy || 1e-9), iz = 1 / (dz || 1e-9);
    for (let i = 0; i < m * 6; i += 6) {
      const ax = (B[i] - x) * ix, bx = (B[i + 3] - x) * ix, ay = (B[i + 1] - y) * iy, by = (B[i + 4] - y) * iy, az = (B[i + 2] - z) * iz, bz = (B[i + 5] - z) * iz;
      const t0 = Math.max(Math.min(ax, bx), Math.min(ay, by), Math.min(az, bz)), t1 = Math.min(Math.max(ax, bx), Math.max(ay, by), Math.max(az, bz));
      if (t1 > Math.max(t0, 0.001) && t0 < 0.999 && t1 > 0.001) return true;
    }
    return false;
  };
  /** how far to the first thing that way (d of length 1), or to the walls of the room */
  const reach = (x: number, y: number, z: number, dx: number, dy: number, dz: number) => {
    const ix = 1 / (dx || 1e-9), iy = 1 / (dy || 1e-9), iz = 1 / (dz || 1e-9);
    let far = Math.min(Math.max((lo.x - x) * ix, (hi.x - x) * ix), Math.max((lo.y - y) * iy, (hi.y - y) * iy), Math.max((lo.z - z) * iz, (hi.z - z) * iz));
    for (let i = 0; i < m * 6; i += 6) {
      const ax = (B[i] - x) * ix, bx = (B[i + 3] - x) * ix, ay = (B[i + 1] - y) * iy, by = (B[i + 4] - y) * iy, az = (B[i + 2] - z) * iz, bz = (B[i + 5] - z) * iz;
      const t0 = Math.max(Math.min(ax, bx), Math.min(ay, by), Math.min(az, bz)), t1 = Math.min(Math.max(ax, bx), Math.max(ay, by), Math.max(az, bz));
      if (t1 > t0 && t0 > 0 && t0 < far) far = t0;
    }
    return Math.max(0, far);
  };
  const at = (i: number) => [lo.x + (((i % nx) + 0.5) / nx) * size.x, lo.y + ((Math.floor(i / nx) % ny) + 0.5) / ny * size.y, lo.z + ((Math.floor(i / (nx * ny)) + 0.5) / nz) * size.z];
  const day = new Float32Array(n * 4), lamp = new Float32Array(n * 4), back = new Float32Array(n * 4), open = new Uint8Array(n);

  // the points of the openings that are looked at from every spot
  const holes: { x: number; y: number; z: number; nx: number; ny: number; nz: number; a: number; k: number; sky: boolean }[] = [];
  for (const o of openings) {
    const w = o.u.clone().cross(o.v), a = w.length() / (o.nu * o.nv);
    w.normalize();
    for (let i = 0; i < o.nu; i++) for (let j = 0; j < o.nv; j++) { const p = o.at.clone().addScaledVector(o.u, (i + 0.5) / o.nu).addScaledVector(o.v, (j + 0.5) / o.nv); holes.push({ x: p.x, y: p.y, z: p.z, nx: w.x, ny: w.y, nz: w.z, a, k: o.k, sky: o.sky }); }
  }
  const TAU4 = 1 / (4 * Math.PI);
  for (let i = 0; i < n; i++) {
    const [x, y, z] = at(i);
    let free = true;
    for (let b = 0; b < m * 6 && free; b += 6) if (x > B[b] && x < B[b + 3] && y > B[b + 1] && y < B[b + 4] && z > B[b + 2] && z < B[b + 5]) free = false;
    if (!free) continue;
    open[i] = 1;
    const j = i * 4;
    for (const o of holes) {
      const dx = o.x - x, dy = o.y - y, dz = o.z - z, r2 = dx * dx + dy * dy + dz * dz, r = Math.sqrt(r2), c = -(dx * o.nx + dy * o.ny + dz * o.nz) / r;
      if (c <= 0 || hidden(x, y, z, dx * 0.985, dy * 0.985, dz * 0.985)) continue;
      // through the doorway: the sky over the mountains, the mountains, the court in the light
      const up = dy / r, k = (o.sky ? 1 : up > 0.2 ? 1.15 : up > 0 ? 0.45 + up * 3.5 : 0.45 + Math.min(0.2, -up)) * o.k * ((c * o.a) / (r2 + o.a * 0.35)) * TAU4;
      day[j] += (k * dx) / r; day[j + 1] += (k * dy) / r; day[j + 2] += (k * dz) / r; day[j + 3] += k;
    }
    for (const l of lamps) {
      const dx = l.at.x - x, dy = l.at.y - y, dz = l.at.z - z, r2 = dx * dx + dy * dy + dz * dz + 0.06, r = Math.sqrt(r2);
      if (hidden(x, y, z, dx * 0.96, dy * 0.96, dz * 0.96)) continue;
      const k = (l.k / r2) * TAU4;
      lamp[j] += (k * dx) / r; lamp[j + 1] += (k * dy) / r; lamp[j + 2] += (k * dz) / r; lamp[j + 3] += k;
    }
    if (i % 16 === 0) yield;
  }
  // what is in the middle of a wall or a table: the light next to it, so that nothing dark bleeds out of it
  const spread = (V: Float32Array) => {
    let done = open.slice();
    for (let pass = 0; pass < 4; pass++) {
      const next = done.slice();
      for (let i = 0; i < n; i++) {
        if (done[i]) continue;
        const X = i % nx, Y = Math.floor(i / nx) % ny, Z = Math.floor(i / (nx * ny)), s = [0, 0, 0, 0];
        let c = 0;
        for (const [ax, ay, az, q] of [[-1, 0, 0, i - 1], [1, 0, 0, i + 1], [0, -1, 0, i - nx], [0, 1, 0, i + nx], [0, 0, -1, i - nx * ny], [0, 0, 1, i + nx * ny]]) {
          if (X + ax < 0 || X + ax >= nx || Y + ay < 0 || Y + ay >= ny || Z + az < 0 || Z + az >= nz || !done[q]) continue;
          for (let e = 0; e < 4; e++) s[e] += V[q * 4 + e];
          c++;
        }
        if (c) { for (let e = 0; e < 4; e++) V[i * 4 + e] = s[e] / c; next[i] = 1; }
      }
      done = next;
    }
  };
  spread(day); yield; spread(lamp); yield;

  // what the walls, the floor and the furniture throw back, once
  const RAYS = 40, ways: number[][] = [], GA = Math.PI * (3 - Math.sqrt(5));
  for (let k = 0; k < RAYS; k++) { const y = 1 - (2 * (k + 0.5)) / RAYS, r = Math.sqrt(1 - y * y); ways.push([Math.cos(k * GA) * r, y, Math.sin(k * GA) * r]); }
  const cellAt = (x: number, y: number, z: number) => {
    const X = Math.min(nx - 1, Math.max(0, Math.floor(((x - lo.x) / size.x) * nx))), Y = Math.min(ny - 1, Math.max(0, Math.floor(((y - lo.y) / size.y) * ny))), Z = Math.min(nz - 1, Math.max(0, Math.floor(((z - lo.z) / size.z) * nz)));
    return X + nx * (Y + ny * Z);
  };
  for (let i = 0; i < n; i++) {
    if (!open[i]) continue;
    const [x, y, z] = at(i);
    let a = 0, b = 0;
    for (const [dx, dy, dz] of ways) {
      const d = Math.max(0, reach(x, y, z, dx, dy, dz) - 0.24), q = cellAt(x + dx * d, y + dy * d, z + dz * d) * 4;
      // (the side that is turned to us gets the light that comes from our side)
      a += Math.max(0, day[q + 3] - 1.2 * (day[q] * dx + day[q + 1] * dy + day[q + 2] * dz));
      b += Math.max(0, lamp[q + 3] - 1.2 * (lamp[q] * dx + lamp[q + 1] * dy + lamp[q + 2] * dz));
    }
    back[i * 4] = a / RAYS; back[i * 4 + 1] = b / RAYS;
    if (i % 16 === 0) yield;
  }
  spread(back);
  yield;

  const tex = (V: Float32Array) => {
    const h = new Uint16Array(V.length);
    for (let i = 0; i < V.length; i++) h[i] = THREE.DataUtils.toHalfFloat(V[i]);
    const t = new THREE.Data3DTexture(h, nx, ny, nz);
    t.format = THREE.RGBAFormat; t.type = THREE.HalfFloatType; t.minFilter = t.magFilter = THREE.LinearFilter; t.unpackAlignment = 1; t.needsUpdate = true;
    return t;
  };
  /** how free the air is close before a spot on a surface, 0..1: the dark in the corners and under things */
  const near = (x: number, y: number, z: number, ax: number, ay: number, az: number) => {
    let s = 0, w = 0;
    for (const [dx, dy, dz] of ways) {
      const c = dx * ax + dy * ay + dz * az;
      if (c < 0.12) continue;
      s += c * Math.min(1, reach(x + ax * 0.02, y + ay * 0.02, z + az * 0.02, dx, dy, dz) / 0.75); w += c;
    }
    return s / w;
  };
  return { day: tex(day), lamp: tex(lamp), back: tex(back), lo: lo.clone(), size, near };
}
