// The way into the halls (hall.ts): their doors, and the rooms behind them. A hall is made only when you come near, by a
// worker beside the game (hallwork.ts), and is drawn only while its doors stand open or you are inside. The doors open for somebody on foot who comes
// up to them, the curtain is drawn to one side, and they shut behind you when you have gone away. From the road nothing of
// it is there, and nothing is different.
import * as THREE from 'three';
import { Merge, mat, COL } from './kit';
import { K } from './buildmat';
import { SUN_POS } from './daytime';
import type { Colliders } from './colliders';
import type { Walls } from './walls';
import { daylight, flameMaterial, hallMaterial } from './hallmat';
import { DOOR, HALL } from './hall';
import { making, type Made } from './hallmake';
import type { Steps } from './breath';
import { paint } from './paintings';

/** a doorway: which hall is behind it, the middle of its sill and the way it faces, how far out the leaves hang, and what the building is made of */
interface Way { which: number; x: number; y: number; z: number; ry: number; out: number; material: THREE.Material }
/** filled by hemis.ts as it builds */
export const WAYS: Way[] = [];

const NAMES: [string, string][] = [
  ['The middle temple', 'Dukhang Barpa  ·  Hemis'],
  ['The great assembly hall', 'Dukhang Chenmo  ·  Hemis'],
];
/** from how far off a hall is made; how near its door has to be to open; from how far off the doors are drawn at all (m) */
const MAKE = 700, OPENS = 6.5, SEEN = 2500;
/** the light of the lamps */
const FLAME = new THREE.Color(0.82, 0.55, 0.3);

/** A hole through the front of something (that looks to +z): x0 to x1 and y0 to y1. both: through its back as well */
export function cut(g: THREE.BufferGeometry, [x0, x1, y0, y1]: [number, number, number, number], both = false) {
  const s = g.index ? g.toNonIndexed() : g, P = s.attributes.position, N = s.attributes.normal, pos: number[] = [], nor: number[] = [];
  type C = number[];
  /** the part of a polygon on one side of a line (axis 0: x, 1: y) */
  const side = (poly: C[], axis: number, at: number, dir: 1 | -1) => {
    const out: C[] = [];
    poly.forEach((a, i) => {
      const b = poly[(i + 1) % poly.length], da = (a[axis] - at) * dir, db = (b[axis] - at) * dir;
      if (da >= 0) out.push(a);
      if (da >= 0 !== db >= 0) { const t = da / (da - db); out.push(a.map((v, k) => v + (b[k] - v) * t)); }
    });
    return out;
  };
  const put = (poly: C[]) => { for (let i = 1; i + 1 < poly.length; i++) for (const c of [poly[0], poly[i], poly[i + 1]]) { pos.push(c[0], c[1], c[2]); nor.push(c[3], c[4], c[5]); } };
  for (let i = 0; i < P.count; i += 3) {
    const t = [0, 1, 2].map((k) => [P.getX(i + k), P.getY(i + k), P.getZ(i + k), N.getX(i + k), N.getY(i + k), N.getZ(i + k)]), nz = (t[0][5] + t[1][5] + t[2][5]) / 3;
    if (both ? Math.abs(nz) < 0.5 : nz < 0.5) { put(t); continue; }
    put(side(t, 0, x0, -1)); put(side(t, 0, x1, 1));
    const mid = side(side(t, 0, x0, 1), 0, x1, -1);
    put(side(mid, 1, y0, -1)); put(side(mid, 1, y1, 1));
  }
  const o = new THREE.BufferGeometry();
  o.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  o.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  return o;
}

type Shut = ReturnType<Walls['add']>;

class Hall {
  readonly group = new THREE.Group();
  readonly into: THREE.Matrix4;
  /** how far its doors are open, 0..1 */
  open = 0;
  room: { mesh: THREE.Mesh; flames: THREE.Points; lit: THREE.ShaderMaterial } | null = null;
  /** it is being worked out: here, or by the worker; and what came of it */
  work: Steps<Made> | null = null;
  asked = false;
  made: Made | null = null;
  readonly feet = new THREE.Vector3();
  sun = 0;
  sent = false;
  private leaves: THREE.Mesh[] = [];
  private curtain: THREE.Mesh;
  private shut: Shut;

  constructor(readonly way: Way, readonly colliders: Colliders) {
    const { x, y, z, ry, out, material } = way, M = new THREE.Matrix4().makeRotationY(ry).setPosition(x, y, z);
    this.group.matrix.copy(M);
    this.group.matrixAutoUpdate = false;
    this.into = M.clone().invert();
    // two leaves of red wood on their hinges, a ring on each
    for (const e of [-1, 1]) {
      const m = new Merge();
      m.add('box', 0x7a2a22, mat((-e * DOOR.w) / 4, DOOR.h / 2 - 0.035, 0.04, 0, DOOR.w / 2, DOOR.h + 0.07, 0.08), 0, K.wood);
      for (const h of [0.35, 1.5, 2.6]) m.add('box', COL.gold, mat((-e * DOOR.w) / 4, h, 0.04, 0, DOOR.w / 2 - 0.02, 0.09, 0.09), 0, K.gold);
      for (const f of [-0.02, 0.1]) m.add('torus', COL.gold, mat(-e * (DOOR.w / 2 - 0.16), 1.15, f, 0, 0.075, 0.075, 0.12), 0, K.gold);
      const leaf = m.whole(material);
      leaf.matrixAutoUpdate = true;
      leaf.position.set((e * DOOR.w) / 2, 0, out + 0.04);
      this.leaves.push(leaf);
    }
    // the white cloth with the wheel on it, as it always hung there: from its right edge, so that it can be drawn to that side
    const c = new Merge(), wide = 2.3, high = 3.1, cy = high * 0.56 - 0.07, u = -wide * 0.47;
    c.add('box', 0xece6da, mat(u, cy, 0, 0, wide * 0.94, high * 0.86, 0.03), 0, K.cloth);
    c.add('torus', COL.black, mat(u, cy + 0.1, 0.03, 0, wide * 0.2, wide * 0.2, 0.12), 0, K.paint);
    for (let k = 0; k < 4; k++) c.add('box', COL.black, mat(u, cy + 0.1, 0.03, 0, 0.05, wide * 0.42, 0.03, 0, (k * Math.PI) / 4), 0, K.paint);
    for (const e of [-1, 1]) for (const f of [-1, 1]) c.add('box', COL.black, mat(u + e * wide * 0.37, cy + f * high * 0.34, 0.02, 0, wide * 0.13, wide * 0.13, 0.03, 0, Math.PI / 4), 0, K.paint);
    this.curtain = c.whole(material);
    this.curtain.matrixAutoUpdate = true;
    this.curtain.position.set(wide * 0.47, 0, out + 0.2);
    this.group.add(...this.leaves, this.curtain);
    this.group.updateMatrixWorld(true);
    this.shut = colliders.walls.add(x + 5.7 * Math.sin(ry), z + 5.7 * Math.cos(ry), ry, DOOR.w, 0.6);
  }

  /** the doors a bit further open or shut */
  swing(to: number, dt: number) {
    const d = to - this.open;
    if (!d) return;
    this.open += Math.sign(d) * Math.min(Math.abs(d), dt / 1.5);
    const q = this.open * this.open * (3 - 2 * this.open);
    this.leaves.forEach((l, i) => { l.rotation.y = (i ? -1 : 1) * q * 1.55; });
    // (first the curtain, then the doors)
    const c = Math.min(1, this.open * 1.8);
    this.curtain.scale.x = 1 - 0.86 * c * c * (3 - 2 * c);
    this.shut.top = this.open > 0.6 ? -1e9 : 1e9;
    this.group.updateMatrixWorld(true);
  }

  /** the room is worked out: all of it as one thing to draw */
  finish(m: Made, sheet: THREE.Texture) {
    const g = new THREE.BufferGeometry(), put = (name: string, a: Float32Array, size: number) => g.setAttribute(name, new THREE.BufferAttribute(a, size));
    put('position', m.pos, 3); put('normal', m.nor, 3); put('color', m.col, 3); put('uv', m.uv, 2); put('aKind', m.kind, 1); put('aFree', m.free, 1);
    g.setIndex(new THREE.BufferAttribute(m.idx, 1));
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(m.round[0], m.round[1], m.round[2]), m.round[3]);
    const box = (a: Uint16Array) => {
      const t = new THREE.Data3DTexture(a, ...m.spots);
      t.format = THREE.RGBAFormat; t.type = THREE.HalfFloatType; t.minFilter = t.magFilter = THREE.LinearFilter; t.unpackAlignment = 1; t.needsUpdate = true;
      return t;
    };
    const lit = hallMaterial({ day: box(m.day), lamp: box(m.lamp), back: box(m.back), lo: new THREE.Vector3(...m.lo), size: new THREE.Vector3(...m.size) }, sheet, m.door), mesh = new THREE.Mesh(g, lit);
    const f = new THREE.BufferGeometry();
    f.setAttribute('position', new THREE.BufferAttribute(m.flames, 3));
    f.setAttribute('aSize', new THREE.Float32BufferAttribute(Array.from({ length: m.flames.length / 3 }, (_, i) => (m.flames[i * 3 + 1] < 0.6 ? 0.55 : 0.3)), 1));
    const flames = new THREE.Points(f, flameMaterial());
    mesh.visible = flames.visible = false;
    this.group.add(mesh, flames);
    this.group.updateMatrixWorld(true);
    // what stands in there stops your feet
    const { x, z, y, ry } = this.way, c = Math.cos(ry), s = Math.sin(ry);
    for (const [a, b, w, d] of m.solid) this.colliders.walls.add(x + a * c + b * s, z - a * s + b * c, ry, w, d, y + 1.3);
    this.room = { mesh, flames, lit };
  }
}

export class Halls {
  readonly group = new THREE.Group();
  /** the hall you are in, or null */
  inside: Hall | null = null;
  private halls: Hall[];
  private sheet: THREE.Texture | null = null;
  private frame = 0;
  /** drawn once, at the start: the graphics card has to get to know the two materials, and that takes a moment */
  private first: THREE.Object3D[];

  /** say: which hall it is, as you step in. sunAt: how much of the sun is seen from a spot, past the ridges (0..1) */
  constructor(colliders: Colliders, private renderer: THREE.WebGLRenderer, private low: boolean, private say: (name: string, sub: string) => void, private sunAt: (p: THREE.Vector3) => number) {
    this.halls = WAYS.map((w) => new Hall(w, colliders));
    for (const h of this.halls) this.group.add(h.group);
    const none = new THREE.BufferGeometry(), dot = new THREE.Data3DTexture(new Uint8Array(4), 1, 1, 1);
    for (const [name, size] of [['position', 3], ['normal', 3], ['color', 3], ['uv', 2], ['aKind', 1], ['aFree', 1], ['aSize', 1]] as const) none.setAttribute(name, new THREE.Float32BufferAttribute(new Float32Array(3 * size), size));
    dot.needsUpdate = true;
    this.first = [new THREE.Mesh(none, hallMaterial({ day: dot, lamp: dot, back: dot, lo: new THREE.Vector3(), size: new THREE.Vector3(1, 1, 1) }, new THREE.Texture(), { x: 0, w: 1, h: 1, z: 0 })), new THREE.Points(none, flameMaterial())];
    for (const o of this.first) { o.frustumCulled = false; this.group.add(o); }
  }

  /** the pictures on their walls: one sheet for both (it needs the page, so it is painted here) */
  private *paintings(): Steps {
    const sheet = yield* paint(this.low ? 1024 : 2048);
    yield;
    this.renderer.initTexture(sheet);
    this.sheet = sheet;
  }
  private painting: Steps | null = null;
  /** works the halls out beside the game. null: there is none here, or there is nothing left for it to do */
  private worker: Worker | null | undefined;
  private ask(h: Hall) {
    if (this.worker === undefined) {
      this.worker = null;
      try {
        const w = (this.worker = new Worker(new URL('./hallwork.ts', import.meta.url), { type: 'module' }));
        // (it can't be had after all: then it is done here)
        w.onerror = () => { w.terminate(); this.worker = null; for (const q of this.halls) q.asked = false; };
      } catch { /* the same */ }
    }
    const w = this.worker;
    if (!w) return false;
    if (h.asked) return true;
    h.asked = true;
    w.onmessage = ({ data }: MessageEvent<Made>) => { h.made = data; if (this.halls.every((q) => q.made || q.room)) { w.terminate(); this.worker = null; } };
    w.postMessage({ which: h.way.which, low: this.low });
    return true;
  }

  /** a bit more of the work on a hall, about this long (ms) */
  private build(h: Hall, ms: number) {
    const until = performance.now() + ms, away = h.made !== null || this.ask(h);
    if (!this.sheet) {
      this.painting ??= this.paintings();
      while (!this.painting.next().done) if (performance.now() >= until) return;
      return;
    }
    if (h.made) { h.finish(h.made, this.sheet); h.made = null; return; }
    if (away) return;
    h.work ??= making(h.way.which, this.low);
    do { const r = h.work.next(); if (r.done) { h.made = r.value; h.work = null; return; } } while (performance.now() < until);
  }

  /** Every frame. me: where you are; walking: on foot. */
  update(dt: number, me: THREE.Vector3, walking: boolean) {
    this.frame++;
    const was = this.inside;
    this.inside = null;
    let busy = false;
    for (const h of this.halls) {
      const { lo, hi } = HALL[h.way.which], p = h.feet.copy(me).applyMatrix4(h.into), far = Math.hypot(p.x, p.z - 6.2);
      const inside = walking && p.x > lo.x && p.x < hi.x && p.z > lo.z && p.z < hi.z + 0.1 && p.y > -0.6 && p.y < 3;
      if (inside) this.inside = h;
      h.group.visible = far < SEEN;
      // (one after the other; a little at a time from the road, faster once you walk up to it)
      if (!h.room && !busy && far < MAKE) { busy = true; this.build(h, walking ? (far < 14 ? 14 : 7) : 3); }
      h.swing(h.room && (inside || (walking && far < OPENS)) ? 1 : 0, dt);
    }
    if (this.inside && this.inside !== was) this.say(...NAMES[this.inside.way.which]);
  }

  /** Before the picture is drawn. t: the clock; high: the picture's height (pixels) */
  see(camera: THREE.PerspectiveCamera, t: number, high: number) {
    if (this.frame === 4) for (const o of this.first) o.visible = false;
    for (const h of this.halls) {
      if (!h.room) continue;
      const { mesh, flames, lit } = h.room, on = h.open > 0.001 || this.inside === h;
      // (new: sent to the graphics card now, with nothing of it drawn, and not when the door opens)
      const sent = h.sent;
      h.sent = true;
      mesh.visible = flames.visible = on || !sent;
      mesh.frustumCulled = sent;
      mesh.geometry.setDrawRange(0, on ? Infinity : 0);
      if (!on) continue;
      mesh.renderOrder = this.inside === h ? -1 : 0; // (from in there it hides nearly all that is outside: first, then)
      const u = lit.uniforms, f = flames.material as THREE.ShaderMaterial, d = u.uSunDir.value as THREE.Vector3;
      (u.uEye.value as THREE.Vector3).copy(camera.position).applyMatrix4(h.into);
      d.copy(SUN_POS).transformDirection(h.into);
      if (this.frame % 20 === 0 || h.open < 1) h.sun = d.z > 0.05 && d.y > 0.02 ? this.sunAt(new THREE.Vector3(0, 1.5, 6.5).applyMatrix4(h.group.matrix)) : 0;
      (u.uSun.value as THREE.Color).copy(daylight.sun).multiplyScalar(h.sun);
      (u.uLamp.value as THREE.Color).copy(FLAME).multiplyScalar(1 + 0.03 * Math.sin(t * 7.3) + 0.02 * Math.sin(t * 17.1 + 1));
      f.uniforms.uScale.value = high / (2 * Math.tan((camera.fov * Math.PI) / 360));
      f.uniforms.uTime.value = t;
    }
  }

  /** inside: is the sun itself seen through the doorway from here? (for the glare) */
  glare(camera: THREE.Camera) {
    const h = this.inside;
    if (!h) return 1;
    const p = camera.position.clone().applyMatrix4(h.into), d = SUN_POS.clone().transformDirection(h.into);
    if (d.z < 0.05) return 0;
    const k = (5.9 - p.z) / d.z, x = p.x + d.x * k, y = p.y + d.y * k;
    return Math.abs(x) < DOOR.w / 2 && y > 0 && y < DOOR.h ? 1 : 0;
  }
}
