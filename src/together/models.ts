import * as THREE from 'three';
import url from './others.dat?url';

// The small models that stand for the others when you drive together: each vehicle in three degrees of detail, and somebody on
// foot. They are made from the real ones by a tool (bakeothers.ts, beside the game), and fetched only once you join.
//
// The file (gzip): how long its table is, the table (JSON), then the points (12 bytes each: where, in mm; which look; which way
// it faces) and the triangles.

/** how a surface looks: what it does (see LOOK), its colour, and how rough and how metallic it is (hundredths) */
type Look = [kind: number, rgb: number, rough: number, metal: number];
/** where in the file a piece lies */
interface Piece { at: number; n: number; idx: number; tris: number; poses: number }
interface Head {
  looks: Look[];
  kinds: Record<string, {
    body: Piece[]; wheels: Piece[][]; far: Piece; rider?: Piece[]; riderFar?: Piece;
    at: XYZ[]; wr: number; paints: [rgb: number, rough: number, metal: number, stripe: number][]; lamp: XYZ; tail: XYZ; shade: [number, number]; half: XYZ; mid: XYZ;
    change?: { R: number; rail: [number, number]; jack: [number, number]; under: boolean; spare: { p: XYZ; q: [number, number, number, number] } };
  }>;
  walker: Piece[];
}
type XYZ = [number, number, number];

export interface Model {
  /** near, and a little further off: the body, its wheels (one for all, or front and rear), who rides on it */
  body: THREE.BufferGeometry[]; wheels: THREE.BufferGeometry[][]; rider: THREE.BufferGeometry[] | null;
  /** far off: all in one, and who rides on it */
  far: THREE.BufferGeometry; riderFar: THREE.BufferGeometry | null;
  /** where the wheels are, and how big */
  at: XYZ[]; wr: number;
  paints: { rgb: THREE.Color; rough: number; metal: number; stripe: THREE.Color }[];
  /** the headlamp and the tail lamp on the left, the patch of shade under it (w, l), and the box it fits in */
  lamp: XYZ; tail: XYZ; shade: [number, number]; half: XYZ; mid: XYZ;
  /** one that can have a flat tyre: how big a wheel is, the rail the jack lifts (x, y), how far along from the hub it stands (front, rear); where the spare
   *  is, one more wheel, and if that is under the back */
  change: { R: number; rail: [number, number]; jack: [number, number]; under: boolean; spare: THREE.Matrix4; rack: XYZ } | null;
}
/** how somebody on foot can stand: still, so many moments of a walk; then sitting, and at a wheel: crouched with the left hand up, with the right one, with both down; bent over; then on a stool */
export const STEPS = 8, SITS = STEPS, LEFT = STEPS + 1, RIGHT = STEPS + 2, LOW = STEPS + 3, BENT = STEPS + 4, STOOL = STEPS + 5, POSES = STEPS + 6;
export interface Models { kinds: Record<string, Model>; walker: THREE.BufferGeometry[] }

export async function fetchModels(): Promise<Models> {
  const r = await fetch(url);
  if (!r.ok || !r.body) throw new Error('the models did not arrive');
  const file = await new Response(r.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
  const from = 4 + new DataView(file).getUint32(0, true), head = JSON.parse(new TextDecoder().decode(new Uint8Array(file, 4, from - 4))) as Head;
  const looks = head.looks.map(([kind, rgb, rough, metal]) => [(rgb >> 16) & 255, (rgb >> 8) & 255, rgb & 255, kind, Math.round(rough * 2.55), Math.round(metal * 2.55)]);

  const points = ({ at, n }: Piece, pose = 0) => {
    const mm = new Int16Array(file, from + at + pose * n * 12, n * 6), b = new Int8Array(mm.buffer, mm.byteOffset, n * 12), p = new Float32Array(n * 3), q = new Int8Array(n * 4), look = new Uint8Array(n * 4), shine = new Uint8Array(n * 4);
    for (let i = 0; i < n; i++) {
      for (let k = 0; k < 3; k++) { p[i * 3 + k] = mm[i * 6 + k] / 1000; q[i * 4 + k] = b[i * 12 + 8 + k]; }
      const l = looks[b[i * 12 + 6] & 255];
      look.set(l.slice(0, 4), i * 4); shine.set(l.slice(4), i * 4);
    }
    return { p, q, look, shine };
  };
  const piece = (k: Piece) => {
    const g = new THREE.BufferGeometry(), { p, q, look, shine } = points(k);
    g.setAttribute('position', new THREE.BufferAttribute(p, 3));
    g.setAttribute('normal', new THREE.BufferAttribute(q, 4, true));
    g.setAttribute('aLook', new THREE.BufferAttribute(look, 4, true));
    g.setAttribute('aShine', new THREE.BufferAttribute(shine, 4, true));
    g.setIndex(new THREE.BufferAttribute(new Uint16Array(file, from + k.idx, k.tris * 3), 1));
    if (k.poses > 1) {
      // (the other poses, as how far each point is from where it is when standing)
      const was = { p, q }, moved: THREE.BufferAttribute[] = [], turned: THREE.BufferAttribute[] = [];
      for (let i = 1; i < k.poses; i++) {
        const a = points(k, i), n = new Float32Array(k.n * 3);
        for (let j = 0; j < a.p.length; j++) { a.p[j] -= was.p[j]; n[j] = (a.q[Math.floor(j / 3) * 4 + (j % 3)] - was.q[Math.floor(j / 3) * 4 + (j % 3)]) / 127; }
        moved.push(new THREE.BufferAttribute(a.p, 3)); turned.push(new THREE.BufferAttribute(n, 3));
      }
      g.morphAttributes.position = moved; g.morphAttributes.normal = turned;
      g.morphTargetsRelative = true;
    }
    return g;
  };
  const kinds: Record<string, Model> = {};
  for (const [id, k] of Object.entries(head.kinds)) kinds[id] = {
    body: k.body.map(piece), wheels: k.wheels.map((w) => w.map(piece)), rider: k.rider?.map(piece) ?? null, far: piece(k.far), riderFar: k.riderFar ? piece(k.riderFar) : null,
    at: k.at, wr: k.wr, lamp: k.lamp, tail: k.tail, shade: k.shade, half: k.half, mid: k.mid,
    paints: k.paints.map(([rgb, rough, metal, stripe]) => ({ rgb: new THREE.Color(rgb), rough, metal, stripe: new THREE.Color(stripe) })),
    change: k.change ? { ...k.change, spare: new THREE.Matrix4().compose(new THREE.Vector3(...k.change.spare.p), new THREE.Quaternion(...k.change.spare.q), new THREE.Vector3(1, 1, 1)), rack: k.change.spare.p } : null,
  };
  return { kinds, walker: head.walker.map(piece) };
}
