// What the motorcycle looks like: a light trail bike made for the mountains. A round lamp in front with a small windscreen
// over it, a tank between steel rails that take the knock when it falls, one cylinder with its fins in the open, a tall
// thin front wheel and a wide back one, on spokes, and at the back two soft bags with the tent and the sleeping bag rolled
// up across them, tied down with straps and a string of prayer flags.
//
// Five things move on their own: the fork with the handlebar on it, the front wheel's leg in the fork, the arm the back
// wheel hangs on, and the two wheels. All sizes are metres, in the bike's frame: x to its left, y up, z ahead.
import * as THREE from 'three';
import { Parts, V, castAsOne, cyl, rb } from './parts';
import { loft, mirrored, rod, skin, tint, tube, type Slice } from './shapes';

type P3 = [number, number, number];

/** its colours, by the P key (the first is the one it comes in) */
export const PAINTS = [
  { name: 'Glacier white', color: 0xdedcd4, rough: 0.4, metal: 0, coat: 1 },
  { name: 'Night black', color: 0x0e0f11, rough: 0.32, metal: 0.35, coat: 1 },
  { name: 'Ladakh red', color: 0x8e1a16, rough: 0.38, metal: 0.15, coat: 1 },
  { name: 'Army olive', color: 0x4a5330, rough: 0.72, metal: 0, coat: 0.15 },
  { name: 'Pangong blue', color: 0x1b5486, rough: 0.33, metal: 0.4, coat: 1 },
  { name: 'Desert sand', color: 0xb99b72, rough: 0.55, metal: 0.1, coat: 0.6 },
  { name: 'Prayer-flag yellow', color: 0xd4920f, rough: 0.4, metal: 0.05, coat: 1 },
];

/** the axles as it stands, and the two wheels' real radii */
export const FRONT = { y: 0.347, z: 0.76, r: 0.347 }, REAR = { y: 0.328, z: -0.75, r: 0.328 };
/** the fork: a point on the line it turns about, and how far that leans back (rad) */
const HEAD: P3 = [0, 0.95, 0.4], RAKE = 0.462;
/** where the arm of the back wheel turns */
const PIVOT: P3 = [0, 0.42, -0.17];
/** the middle of the left hand's grip, and the outer end of the bar */
const GRIP: P3 = [0.345, 1.131, 0.274], BAR_END: P3 = [0.405, 1.127, 0.253];

export interface Mats {
  paint: THREE.MeshPhysicalMaterial;
  trim: THREE.Material; steel: THREE.Material; alloy: THREE.Material; chrome: THREE.Material; rim: THREE.Material; tyre: THREE.Material;
  cloth: THREE.Material; amber: THREE.Material; glass: THREE.Material; lens: THREE.Material;
  lamp: THREE.Material; tail: THREE.Material; face: THREE.Material; plate: THREE.Material; plate1: THREE.Material;
}

const CANVAS = 0x25272a, STRAP = 0xc8571a, ROLL = 0x6f6a3a, LEATHER = 0x141312;
const FLAGS = [0x1d4f9c, 0xe8e6de, 0xb3231d, 0x1e7a3e, 0xe0a91b];

/** a tyre with its knobs, its axle along x: r and w its radius and width, rim: where the wheel begins */
function tyre(r: number, w: number, rim: number, blocks: number, seg = 132) {
  const prof: [number, number][] = [], h = w / 2;
  prof.push([rim, -h * 0.72], [rim + (r - rim) * 0.35, -h * 0.98]);
  for (let i = 0; i <= 10; i++) { const a = -1.12 + (i / 10) * 2.24, k = h / Math.sin(1.12); prof.push([r - k * (1 - Math.cos(a)) * 0.62, k * Math.sin(a) * 1.0]); }
  prof.push([rim + (r - rim) * 0.35, h * 0.98], [rim, h * 0.72]);
  const g = new THREE.LatheGeometry(prof.map(([a, b]) => new THREE.Vector2(a, b)), seg), p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i), d = Math.hypot(x, z);
    if (d < r - (r - rim) * 0.4) continue;
    const zone = Math.abs(y) / h, ph = (((Math.atan2(z, x) / (Math.PI * 2)) * blocks + (zone > 0.38 ? 0.5 : 0)) % 1 + 1) % 1;
    if (ph > 0.6) { const k = zone > 0.38 ? 0.968 : 0.972; p.setXYZ(i, x * k, y, z * k); }
  }
  g.computeVertexNormals();
  return g.rotateZ(Math.PI / 2);
}

/** a spoked wheel, its axle along x through its middle */
function wheel(m: Mats, { r }: { r: number }, w: number, rim: number, blocks: number, hub: number) {
  const g = new THREE.Group(), P = new Parts();
  P.add(m.tyre, tyre(r, w, rim, blocks));
  const h = w * 0.36, ring: [number, number][] = [[rim + 0.004, -h], [rim - 0.012, -h], [rim - 0.016, -h * 0.55], [rim - 0.022, 0], [rim - 0.016, h * 0.55], [rim - 0.012, h], [rim + 0.004, h]];
  P.add(m.rim, new THREE.LatheGeometry(ring.map(([a, b]) => new THREE.Vector2(a, b)).reverse(), 60), 0, 0, 0, 0, 0, Math.PI / 2);
  P.add(m.alloy, cyl(0.026, 0.026, hub * 2.3, 14), 0, 0, 0, 0, 0, Math.PI / 2);
  for (const s of [-1, 1]) P.add(m.alloy, cyl(0.048, 0.048, 0.008, 20), s * hub, 0, 0, 0, 0, Math.PI / 2);
  // the spokes: from each flange of the hub, leaning forward and back by turns
  for (let i = 0; i < 36; i++) {
    const s = i % 2 ? 1 : -1, a = (i / 36) * Math.PI * 2, b = a + (i % 4 < 2 ? 1 : -1) * 0.42, R = rim - 0.018;
    P.addM(m.chrome, rod([s * hub, Math.cos(b) * 0.044, Math.sin(b) * 0.044], [s * h * 0.25, Math.cos(a) * R, Math.sin(a) * R], 0.0023, 0.0023, 4), new THREE.Matrix4());
  }
  return { g, P };
}

/** a soft bag: slices of a rounded box that sags a little, with two straps round it and a lid */
function bag(P: Parts, m: THREE.Material, x: number, y: number, z0: number, z1: number, w: number, h: number) {
  const I = new THREE.Matrix4(), l = z1 - z0;
  const at = (t: number, grow = 0): Slice => {
    const e = Math.min(1, Math.min(t, 1 - t) * 7), k = 0.8 + 0.2 * Math.sqrt(1 - (1 - e) ** 2), sag = 0.012 * Math.sin(t * 9);
    return [z0 + l * t, x + Math.sign(x) * 0.012 * Math.sin(t * Math.PI), y, (w / 2) * k + grow + sag * 0.4, (h / 2) * k + grow, (h / 2) * k + grow + sag, 4.2];
  };
  P.addM(m, tint(loft([0, 0.04, 0.12, 0.3, 0.5, 0.7, 0.88, 0.96, 1].map((t) => at(t)), 28, 3), CANVAS), I);
  // the lid: a flap over the top, a shade lighter
  P.addM(m, tint(loft([0.03, 0.1, 0.5, 0.9, 0.97].map((t): Slice => { const s = at(t, 0.007); return [s[0], s[1], y + h * 0.36, s[3], h * 0.14 + 0.007, 0.03, 3.4]; }), 24, 3), 0x33363a), I);
  for (const t of [0.24, 0.7]) {
    P.addM(m, tint(loft([at(t, 0.0105), at(t + 0.075, 0.0105)], 28, 1), STRAP), I);
    P.addM(m, tint(rb(0.012, 0.03, 0.042, 0.004), 0xb9b9b4), I.clone().makeTranslation(x + Math.sign(x) * (w / 2 + 0.018), y + h * 0.12, z0 + l * (t + 0.037)));
  }
}

export class BikeModel {
  /** the fork and the handlebar turn about y; the leg slides along y; the arm swings about x; the wheels spin about x */
  private fork = new THREE.Group();
  private leg = new THREE.Group();
  private arm = new THREE.Group();
  private front!: THREE.Group;
  private rear!: THREE.Group;
  private needle = new THREE.Group();
  private stand = new THREE.Group();
  /** the hands' places on the bar: left, right */
  private grips = [new THREE.Object3D(), new THREE.Object3D()];

  constructor(readonly group: THREE.Group, m: Mats) {
    this.body(m);
    this.steering(m);
    this.back(m);
  }

  private body(m: Mats) {
    const P = new Parts(), I = new THREE.Matrix4(), both = (mat: THREE.Material, g: THREE.BufferGeometry) => { P.addM(mat, g, I); P.addM(mat, mirrored(g), I); };
    const B = new THREE.Group();
    this.group.add(B);

    // --- the frame: two rails under the engine, two up to the seat, the cross tubes
    both(m.steel, tube([[0.03, 0.93, 0.37], [0.055, 0.8, 0.335], [0.1, 0.52, 0.275], [0.115, 0.31, 0.19], [0.12, 0.27, 0.05], [0.12, 0.28, -0.1], [0.125, 0.4, -0.2], [0.12, 0.62, -0.23], [0.1, 0.79, -0.17]], 0.016, 8, 4));
    both(m.steel, tube([[0.1, 0.78, -0.16], [0.115, 0.79, -0.4], [0.11, 0.83, -0.62], [0.09, 0.85, -0.98]], 0.013, 8, 4));
    both(m.steel, tube([[0.12, 0.55, -0.22], [0.125, 0.68, -0.42], [0.11, 0.82, -0.62]], 0.012));
    P.addM(m.steel, rod([-0.115, 0.79, -0.4], [0.115, 0.79, -0.4], 0.012), I);
    // the rack over the tail
    both(m.steel, tube([[0.115, 0.86, -0.6], [0.135, 0.925, -0.66], [0.135, 0.925, -0.9], [0.09, 0.925, -1.0], [0, 0.925, -1.02]], 0.0095));
    // the rails round the tank and the crash bars round the engine
    both(m.steel, tube([[0.085, 1.0, 0.5], [0.17, 1.02, 0.42], [0.212, 0.98, 0.3], [0.218, 0.88, 0.17], [0.196, 0.76, 0.14], [0.165, 0.68, 0.26], [0.135, 0.74, 0.4], [0.095, 0.86, 0.5]], 0.0125, 8, 5, true));
    both(m.steel, tube([[0.075, 0.72, 0.33], [0.2, 0.69, 0.33], [0.275, 0.6, 0.3], [0.285, 0.47, 0.26], [0.23, 0.37, 0.22], [0.115, 0.32, 0.2]], 0.0125));

    // --- the tank with the side panels under it, the filler cap
    P.addM(m.paint, loft([[0.35, 0, 0.955, 0.055, 0.03, 0.05, 2.4], [0.325, 0, 0.955, 0.115, 0.062, 0.09, 2.7], [0.24, 0, 0.95, 0.165, 0.088, 0.13, 3], [0.12, 0, 0.94, 0.163, 0.09, 0.125, 3], [0.02, 0, 0.915, 0.132, 0.08, 0.1, 2.8], [-0.07, 0, 0.885, 0.105, 0.052, 0.07, 2.6], [-0.13, 0, 0.865, 0.085, 0.022, 0.03, 2.4]], 32, 5), I);
    both(m.trim, loft([[0.3, 0.115, 0.83, 0.03, 0.055, 0.05, 3], [0.16, 0.14, 0.82, 0.03, 0.06, 0.07, 3], [0, 0.118, 0.8, 0.022, 0.05, 0.06, 3], [-0.09, 0.105, 0.795, 0.014, 0.03, 0.04, 2.6]], 14, 4));
    both(m.paint, loft([[-0.1, 0.125, 0.72, 0.012, 0.07, 0.07, 3], [-0.2, 0.142, 0.715, 0.018, 0.085, 0.1, 3], [-0.32, 0.148, 0.73, 0.018, 0.075, 0.075, 3], [-0.43, 0.14, 0.765, 0.01, 0.04, 0.035, 2.6]], 14, 4));
    P.add(m.chrome, cyl(0.034, 0.036, 0.012, 20), 0, 1.036, 0.16, 0.05);
    P.add(m.steel, cyl(0.018, 0.018, 0.016, 12), 0, 1.04, 0.16, 0.05);

    // --- the engine: the case, the leaning cylinder with its fins, the head, the covers on both sides, the radiator
    P.add(m.alloy, rb(0.2, 0.2, 0.34, 0.05, 3), 0, 0.4, 0.03);
    P.add(m.alloy, rb(0.17, 0.13, 0.2, 0.04, 3), 0, 0.45, -0.12);
    const up = new THREE.Matrix4().makeRotationX(0.16).setPosition(0, 0.48, 0.1), on = (g: THREE.BufferGeometry, y: number, mat = m.alloy, x = 0, z = 0) => P.addM(mat, g.translate(x, y, z), up);
    on(rb(0.15, 0.2, 0.15, 0.03), 0.09, m.steel);
    for (let i = 0; i < 6; i++) on(rb(0.19, 0.009, 0.185, 0.004, 1), 0.035 + i * 0.024);
    on(rb(0.185, 0.085, 0.19, 0.03), 0.225);
    on(rb(0.15, 0.04, 0.15, 0.018), 0.285, m.trim);
    P.add(m.alloy, cyl(0.092, 0.098, 0.045, 28), -0.118, 0.4, 0.01, 0, 0, Math.PI / 2);
    P.add(m.steel, cyl(0.055, 0.06, 0.05, 24), -0.128, 0.4, 0.01, 0, 0, Math.PI / 2);
    P.add(m.alloy, cyl(0.08, 0.074, 0.045, 28), 0.118, 0.41, 0.07, 0, 0, Math.PI / 2);
    P.add(m.steel, cyl(0.046, 0.042, 0.05, 24), 0.127, 0.41, 0.07, 0, 0, Math.PI / 2);
    P.add(m.trim, rb(0.24, 0.17, 0.035, 0.008), 0, 0.69, 0.345, 0.2);
    for (let i = 0; i < 7; i++) P.add(m.steel, rb(0.215, 0.006, 0.012, 0.002, 1), 0, 0.625 + i * 0.021, 0.372 - i * 0.004, 0.2);
    // the plate that takes the stones, with its nose turned up
    P.addM(m.alloy, skin(10, 12, false, (u, v, o) => { const a = Math.max(0, v - 0.62) / 0.38; o.set((u - 0.5) * (0.27 - 0.06 * a), 0.225 + 0.02 * Math.abs(u - 0.5) ** 2 * 8 + 0.17 * a * a + 0.035 * a, -0.16 + v * 0.42 - 0.03 * a * a); }), I);
    P.addM(m.alloy, skin(10, 12, false, (u, v, o) => { const a = Math.max(0, v - 0.62) / 0.38; o.set((0.5 - u) * (0.27 - 0.06 * a), 0.222 + 0.02 * Math.abs(u - 0.5) ** 2 * 8 + 0.17 * a * a + 0.035 * a, -0.16 + v * 0.42 - 0.03 * a * a); }), I);

    // --- the exhaust: down in front of the engine and back along its right side
    P.addM(m.chrome, tube([[-0.03, 0.7, 0.215], [-0.045, 0.655, 0.31], [-0.075, 0.5, 0.335], [-0.12, 0.35, 0.26], [-0.155, 0.305, 0.08], [-0.165, 0.33, -0.12], [-0.175, 0.4, -0.31], [-0.185, 0.435, -0.4]], 0.021, 12, 6), I);
    P.addM(m.steel, rod([-0.183, 0.425, -0.37], [-0.187, 0.442, -0.42], 0.024, 0.05, 20), I);
    P.addM(m.steel, rod([-0.187, 0.442, -0.42], [-0.21, 0.535, -0.86], 0.05, 0.053, 22), I);
    P.addM(m.trim, rod([-0.21, 0.535, -0.86], [-0.212, 0.545, -0.905], 0.054, 0.04, 22), I);
    P.addM(m.chrome, rod([-0.212, 0.545, -0.904], [-0.213, 0.55, -0.925], 0.017, 0.017, 14), I);
    P.addM(m.chrome, rod([-0.1885, 0.45, -0.455], [-0.1895, 0.453, -0.47], 0.0525, 0.0525, 22), I);

    // --- the seat, two steps of it; the pegs, the levers for the feet
    P.addM(m.cloth, tint(loft([[-0.05, 0, 0.87, 0.06, 0.018, 0.04], [-0.13, 0, 0.84, 0.098, 0.022, 0.05, 3], [-0.27, 0, 0.815, 0.138, 0.026, 0.06, 3.2], [-0.4, 0, 0.818, 0.15, 0.03, 0.06, 3.2], [-0.47, 0, 0.845, 0.142, 0.036, 0.075, 3.2], [-0.53, 0, 0.87, 0.132, 0.034, 0.075, 3.2], [-0.7, 0, 0.88, 0.122, 0.03, 0.06, 3.2], [-0.86, 0, 0.885, 0.09, 0.018, 0.04, 2.8]], 24, 4), LEATHER), I);
    for (const s of [-1, 1]) {
      P.add(m.alloy, rb(0.03, 0.12, 0.09, 0.01), s * 0.135, 0.39, -0.12);
      P.addM(m.steel, rod([s * 0.14, 0.352, -0.09], [s * 0.285, 0.36, -0.09], 0.011), I);
      P.add(m.trim, rb(0.09, 0.016, 0.042, 0.006), s * 0.235, 0.366, -0.09);
      P.addM(m.steel, rod([s * 0.13, 0.5, -0.4], [s * 0.2, 0.51, -0.42], 0.009), I);
    }
    P.addM(m.steel, tube([[0.135, 0.34, -0.02], [0.16, 0.335, 0.05], [0.165, 0.36, 0.09], [0.21, 0.365, 0.092]], 0.006), I);
    P.addM(m.steel, tube([[-0.14, 0.34, -0.05], [-0.17, 0.33, 0.03], [-0.175, 0.35, 0.08], [-0.215, 0.352, 0.082]], 0.007), I);

    // --- the lamp, round, in its cup; the windscreen over it, the stay that holds both
    const dir = new THREE.Matrix4().makeRotationX(0.03).setPosition(0, 0.93, 0.565);
    P.addM(m.trim, loft([[-0.06, 0, 0, 0.045, 0.045, 0.045, 2], [-0.045, 0, 0, 0.074, 0.074, 0.074, 2], [0, 0, 0, 0.093, 0.093, 0.093, 2], [0.05, 0, 0, 0.098, 0.098, 0.098, 2]], 32, 4), dir);
    P.addM(m.chrome, new THREE.TorusGeometry(0.094, 0.0075, 10, 40).translate(0, 0, 0.053), dir);
    P.addM(m.chrome, new THREE.CircleGeometry(0.088, 32).translate(0, 0, 0.0535), dir);
    P.addM(m.lamp, new THREE.RingGeometry(0.066, 0.082, 40).translate(0, 0, 0.0565), dir);
    P.addM(m.lamp, new THREE.CircleGeometry(0.026, 20).translate(0, 0, 0.0565), dir);
    P.addM(m.trim, rb(0.128, 0.007, 0.004, 0.002, 1).translate(0, 0, 0.057), dir);
    P.addM(m.lens, new THREE.SphereGeometry(0.2, 28, 6, 0, Math.PI * 2, 0, 0.47).rotateX(Math.PI / 2).translate(0, 0, -0.1225), dir);
    both(m.steel, rod([0.075, 0.93, 0.55], [0.075, 0.9, 0.42], 0.01));
    both(m.steel, tube([[0.085, 0.99, 0.545], [0.095, 1.07, 0.53], [0.09, 1.17, 0.505]], 0.0065));
    const screen = (u: number, v: number, o: THREE.Vector3) => { const x = (u - 0.5) * 2, w = 0.135 + 0.035 * Math.sin(v * 2.2) - 0.045 * v * v; o.set(x * w, 0.995 + 0.3 * v - 0.025 * x * x * v, 0.605 - 0.125 * v - 0.075 * x * x); };
    P.addM(m.glass, skin(14, 8, false, screen), I);
    // indicators in front, the plate under the lamp
    for (const s of [-1, 1]) {
      P.addM(m.trim, rod([s * 0.09, 0.9, 0.53], [s * 0.2, 0.9, 0.53], 0.007), I);
      P.add(m.amber, new THREE.SphereGeometry(0.022, 14, 10).scale(1, 0.85, 1.15), s * 0.212, 0.9, 0.535);
    }
    P.add(m.trim, rb(0.215, 0.052, 0.006, 0.004), 0, 0.798, 0.6, -0.1);
    P.add(m.plate1, new THREE.PlaneGeometry(0.205, 0.045), 0, 0.798, 0.6042, -0.1);

    // --- the tail: the lamp, the indicators, the mudguard with the plate on it
    P.addM(m.trim, loft([[-0.82, 0, 0.855, 0.085, 0.022, 0.03, 3], [-0.95, 0, 0.862, 0.082, 0.024, 0.026, 3.2], [-1.03, 0, 0.866, 0.074, 0.022, 0.022, 3.2]], 18, 3), I);
    P.addM(m.tail, loft([[-1.052, 0, 0.866, 0.06, 0.015, 0.015, 3], [-1.03, 0, 0.866, 0.07, 0.019, 0.019, 3.2]], 18, 3), I);
    P.addM(m.trim, skin(10, 10, false, (u, v, o) => { const x = (u - 0.5) * 2, a = 0.35 + v * 0.98; o.set(x * (0.085 - 0.012 * v), 0.36 + 0.47 * Math.cos(a) - 0.03 * x * x, -0.75 - 0.42 * Math.sin(a) + 0.01 * x * x); }), I);
    P.addM(m.trim, rod([0, 0.85, -0.98], [0, 0.72, -1.105], 0.016, 0.012), I);
    P.add(m.trim, rb(0.208, 0.108, 0.008, 0.005), 0, 0.66, -1.128, -0.28);
    P.add(m.plate, new THREE.PlaneGeometry(0.198, 0.099).rotateY(Math.PI), 0, 0.6595, -1.1332, -0.28);
    P.add(m.tail, rb(0.05, 0.018, 0.012, 0.004), 0, 0.728, -1.12, -0.28);
    for (const s of [-1, 1]) {
      P.addM(m.trim, rod([s * 0.06, 0.82, -1.0], [s * 0.165, 0.82, -1.01], 0.0065), I);
      P.add(m.amber, new THREE.SphereGeometry(0.021, 14, 10).scale(1, 0.85, 1.15), s * 0.178, 0.82, -1.012);
    }

    // --- the luggage: a soft bag on each side, on its frame, the roll across them with the flags on its strap
    both(m.steel, tube([[0.12, 0.82, -0.52], [0.19, 0.8, -0.54], [0.195, 0.62, -0.56], [0.195, 0.6, -0.88], [0.19, 0.78, -0.93], [0.1, 0.84, -0.95]], 0.008));
    for (const s of [-1, 1]) bag(P, m.cloth, s * 0.31, 0.755, -0.93, -0.5, 0.19, 0.31);
    const across = new THREE.Matrix4().makeRotationY(Math.PI / 2).setPosition(0, 1.045, -0.75);
    const roll = (z: number, r: number): Slice => [z, 0, 0, r, r * 0.97, r * 0.94, 2.15];
    P.addM(m.cloth, tint(loft([roll(-0.335, 0.05), roll(-0.33, 0.1), roll(-0.3, 0.121), roll(-0.18, 0.125), roll(-0.1, 0.119), roll(0, 0.126), roll(0.1, 0.12), roll(0.18, 0.126), roll(0.3, 0.12), roll(0.33, 0.1), roll(0.335, 0.05)], 30, 3), ROLL), across);
    for (const z of [-0.335, 0.335]) P.addM(m.cloth, tint(new THREE.TorusGeometry(0.062, 0.009, 6, 26).translate(0, 0, z), 0x4b4727), across);
    for (const z of [-0.155, 0.13]) P.addM(m.cloth, tint(loft([roll(z, 0.1295), roll(z + 0.028, 0.1295)], 30, 1), STRAP), across);
    for (const z of [-0.141, 0.144]) P.addM(m.cloth, tint(rb(0.03, 0.022, 0.034, 0.004), 0xb9b9b4), new THREE.Matrix4().makeTranslation(z, 1.12, -0.655 - 0.21).multiply(new THREE.Matrix4().makeRotationX(0.9)));
    for (let i = 0; i < 9; i++) {
      const x = -0.29 + i * 0.0725, dip = 0.022 * (1 - (x / 0.29) ** 2), w = 0.062;
      P.addM(m.cloth, tint(skin(4, 4, false, (u, v, o) => { o.set(x + (u - 0.5) * w, 1.02 - dip - v * 0.072, -0.884 + 0.006 * Math.sin(u * 5 + i) * v - 0.012 * v); }), FLAGS[i % 5]), I);
      P.addM(m.cloth, tint(skin(4, 4, false, (u, v, o) => { o.set(x - (u - 0.5) * w, 1.02 - dip - v * 0.072, -0.8835 + 0.006 * Math.sin((1 - u) * 5 + i) * v - 0.012 * v); }), FLAGS[i % 5]), I);
    }
    P.addM(m.cloth, tint(tube([[-0.33, 1.035, -0.87], [-0.15, 1.012, -0.884], [0, 1.0, -0.885], [0.15, 1.012, -0.884], [0.33, 1.035, -0.87]], 0.0022, 5), 0xd8d4c8), I);

    P.build(B);
    castAsOne(B);

    // the side stand, folded back along the frame or down
    this.stand.position.set(0.125, 0.285, -0.03);
    const S = new Parts();
    S.addM(m.steel, rod([0, 0, 0], [0, -0.29, 0], 0.011, 0.009), I);
    S.add(m.steel, rb(0.045, 0.008, 0.055, 0.003, 1), 0, -0.29, 0);
    S.build(this.stand);
    B.add(this.stand);
  }

  /** the fork, with all that turns with the handlebar */
  private steering(m: Mats) {
    const rest = new THREE.Matrix4().makeRotationX(-RAKE).setPosition(...HEAD), home = rest.clone().invert();
    this.fork.rotation.order = 'XYZ';
    this.fork.position.set(...HEAD);
    const holder = new THREE.Group(), legs = new THREE.Group();
    for (const g of [holder, legs]) { g.matrixAutoUpdate = false; g.matrix.copy(home); }
    this.fork.add(holder, this.leg);
    this.leg.add(legs);
    this.group.add(this.fork);
    const P = new Parts(), Q = new Parts(), I = new THREE.Matrix4(), both = (to: Parts, mat: THREE.Material, g: THREE.BufferGeometry) => { to.addM(mat, g, I); to.addM(mat, mirrored(g), I); };
    // (a leg runs from the clamps down to the axle, a little ahead of the line the fork turns about)
    const down = (t: number): P3 => [0.098, FRONT.y + 0.05 + t * Math.cos(RAKE), FRONT.z - 0.022 - t * Math.sin(RAKE)];
    both(P, m.trim, rod(down(0.27), down(0.665), 0.0275, 0.0275, 16));
    both(P, m.alloy, rod(down(0.262), down(0.29), 0.031, 0.031, 16));
    both(P, m.alloy, rod(down(0.655), down(0.67), 0.0285, 0.0285, 16));
    for (const t of [0.5, 0.635]) { const [, y, z] = down(t); P.add(m.alloy, rb(0.255, 0.028, 0.075, 0.012), 0, y, z - 0.012, -RAKE); }
    both(Q, m.chrome, rod(down(0.02), down(0.4), 0.0195, 0.0195, 14));
    both(Q, m.trim, rod(down(-0.06), down(0.06), 0.03, 0.027, 14));
    Q.addM(m.steel, rod([-0.115, FRONT.y, FRONT.z], [0.115, FRONT.y, FRONT.z], 0.012), I);
    // the brake's hand on its disc
    Q.add(m.steel, rb(0.045, 0.11, 0.055, 0.014), 0.083, FRONT.y + 0.095, FRONT.z - 0.105, 0.5);
    // the low mudguard close over the wheel, with its two stays
    const guard = (R: number, side: number) => skin(12, 22, false, (u, v, o) => { const x = (u - 0.5) * 2 * side, a = -0.62 + v * 1.95, r = R + 0.03 * (1 - x * x); o.set(x * (0.068 + 0.004 * Math.sin(v * 3)), FRONT.y + r * Math.cos(a), FRONT.z - r * Math.sin(a)); });
    Q.addM(m.paint, guard(0.352, -1), I);
    Q.addM(m.trim, guard(0.349, 1), I);
    both(Q, m.steel, rod([0.066, FRONT.y + 0.33, FRONT.z - 0.12], [0.1, FRONT.y + 0.05, FRONT.z - 0.02], 0.005));
    both(Q, m.steel, rod([0.066, FRONT.y + 0.35, FRONT.z + 0.08], [0.1, FRONT.y + 0.05, FRONT.z - 0.01], 0.005));

    // --- the handlebar, the grips, the levers, the guards before the hands, the mirrors, the cables
    P.addM(m.steel, tube([[-0.27, 1.134, 0.3], [-0.17, 1.12, 0.334], [-0.09, 1.072, 0.345], [0, 1.068, 0.345], [0.09, 1.072, 0.345], [0.17, 1.12, 0.334], [0.27, 1.134, 0.3]], 0.0125, 10, 6), I);
    P.add(m.alloy, rb(0.1, 0.05, 0.05, 0.012), 0, 1.05, 0.342);
    both(P, m.steel, rod([0.26, 1.1345, 0.3035], BAR_END, 0.0115));
    both(P, m.trim, rod([0.285, 1.134, 0.295], [0.4, 1.127, 0.2545], 0.0175, 0.0175, 14));
    both(P, m.alloy, rod([0.4, 1.127, 0.2545], [0.414, 1.126, 0.25], 0.0185, 0.0185, 14));
    both(P, m.trim, rb(0.05, 0.036, 0.045, 0.01).rotateY(0.34).translate(0.258, 1.136, 0.305));
    both(P, m.alloy, tube([[0.255, 1.128, 0.325], [0.29, 1.122, 0.345], [0.35, 1.119, 0.335], [0.405, 1.12, 0.315]], 0.0055, 7));
    both(P, m.trim, rb(0.05, 0.03, 0.04, 0.012).translate(0.235, 1.17, 0.335));
    const shield = (side: number, off: number) => skin(18, 8, false, (u, v, o) => {
      const t = side > 0 ? u : 1 - u, a = -0.35 + t * 2.0, h = (0.052 - 0.02 * Math.abs(t - 0.45)) * (v - 0.5) * 2;
      o.set(0.302 + 0.118 * Math.cos(a) - off, 1.145 + h, 0.262 + 0.122 * Math.sin(a) - 0.02 * (v - 0.5) ** 2 * 4 - off);
    });
    both(P, m.trim, shield(-1, 0)); both(P, m.trim, shield(1, 0.004));
    both(P, m.steel, tube([[0.235, 1.15, 0.318], [0.265, 1.24, 0.325], [0.315, 1.31, 0.32]], 0.0055, 7));
    const mirror = new THREE.Matrix4().makeRotationY(-0.16).setPosition(0.345, 1.335, 0.322);
    const cup = new THREE.SphereGeometry(1, 24, 14).scale(0.062, 0.05, 0.02).applyMatrix4(mirror), glass = new THREE.SphereGeometry(1, 22, 6, 0, Math.PI * 2, 0, 1.2).rotateX(-Math.PI / 2).scale(0.0595, 0.0475, 0.0225).applyMatrix4(mirror);
    both(P, m.trim, cup); both(P, m.chrome, glass);
    P.addM(m.trim, tube([[0.24, 1.128, 0.33], [0.16, 1.1, 0.44], [0.07, 0.98, 0.46], [0.06, 0.8, 0.4]], 0.004, 6, 8), I);
    P.addM(m.trim, tube([[-0.24, 1.128, 0.33], [-0.15, 1.12, 0.45], [-0.06, 0.95, 0.47], [-0.09, 0.7, 0.52], [-0.09, 0.5, 0.65]], 0.004, 6, 8), I);

    // --- the round dial, facing the rider
    const dial = new THREE.Group();
    dial.position.set(0, 1.135, 0.415);
    dial.rotation.x = -0.86;
    const D = new Parts();
    D.add(m.trim, cyl(0.064, 0.05, 0.036, 32), 0, -0.019, 0);
    D.add(m.chrome, new THREE.TorusGeometry(0.0615, 0.004, 8, 36), 0, 0, 0, Math.PI / 2);
    D.add(m.face, new THREE.CircleGeometry(0.059, 36), 0, 0.0005, 0, -Math.PI / 2, 0, Math.PI);
    D.build(dial);
    const n = new THREE.Mesh(rb(0.0035, 0.002, 0.05, 0.001, 1).translate(0, 0.004, 0.017), new THREE.MeshBasicMaterial({ color: 0xff4a1c }));
    this.needle.add(n);
    dial.add(this.needle);
    P.add(m.steel, rb(0.05, 0.02, 0.09, 0.006), 0, 1.09, 0.39, 0.5);
    P.build(holder);
    Q.build(legs);
    holder.add(dial);
    castAsOne(holder);
    castAsOne(legs);

    // where the hands hold it: x along the bar to its end, z ahead
    const way = V(...BAR_END).sub(V(...GRIP)).normalize();
    for (const [i, s] of [1, -1].entries()) {
      const g = this.grips[i], x = V(way.x, way.y * s, way.z * s), y = V(0, 1, 0).addScaledVector(x, -x.y).normalize(), z = V(0, 0, 0).crossVectors(x, y);
      g.position.set(s * GRIP[0], GRIP[1], GRIP[2]);
      g.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, y, z));
      holder.add(g);
    }

    const { g, P: W } = wheel(m, FRONT, 0.092, 0.262, 34, 0.05);
    this.front = g;
    W.add(m.steel, new THREE.RingGeometry(0.112, 0.15, 44, 1), 0.068, 0, 0, 0, Math.PI / 2);
    W.add(m.steel, new THREE.RingGeometry(0.112, 0.15, 44, 1), 0.067, 0, 0, 0, -Math.PI / 2);
    for (let i = 0; i < 5; i++) { const a = (i / 5) * Math.PI * 2; W.addM(m.alloy, rod([0.06, Math.cos(a) * 0.045, Math.sin(a) * 0.045], [0.0675, Math.cos(a + 0.3) * 0.115, Math.sin(a + 0.3) * 0.115], 0.006), I); }
    W.build(g);
    castAsOne(g);
    g.position.set(0, FRONT.y, FRONT.z).applyMatrix4(home);
    this.leg.add(g);
  }

  /** the arm, the back wheel, the chain */
  private back(m: Mats) {
    const P = new Parts(), I = new THREE.Matrix4(), z = REAR.z - PIVOT[2], y = REAR.y - PIVOT[1];
    this.arm.position.set(...PIVOT);
    for (const s of [-1, 1]) {
      P.addM(m.trim, loft([[z - 0.05, s * 0.118, y, 0.012, 0.02, 0.02, 3.4], [z + 0.06, s * 0.118, y, 0.013, 0.027, 0.024, 3.4], [-0.14, s * 0.105, -0.012, 0.015, 0.034, 0.03, 3.4], [0.02, s * 0.1, 0, 0.018, 0.03, 0.03, 3.2]], 14, 4), I);
      P.addM(m.steel, rod([s * 0.1, y, z], [s * 0.142, y, z], 0.016), I);
    }
    P.add(m.trim, rb(0.2, 0.055, 0.06, 0.02), 0, -0.01, -0.12);
    // the spring that holds it up, from the arm to the frame
    P.addM(m.steel, rod([0, -0.02, -0.12], [0, 0.29, -0.075], 0.014), I);
    for (let i = 0; i < 7; i++) P.addM(m.rim, new THREE.TorusGeometry(0.031, 0.0065, 7, 20).rotateX(Math.PI / 2 - 0.14).translate(0, 0.045 + i * 0.03, -0.11 + i * 0.0044), I);
    // the chain over both sprockets, its guard
    for (const [a, b] of [[0.048, 0.092], [-0.048, -0.092]]) P.addM(m.steel, rod([0.092, a, 0.0], [0.092, y + b, z], 0.0075, 0.0075, 6), I);
    P.addM(m.trim, rod([0.098, 0.075, -0.05], [0.098, y + 0.112, z + 0.03], 0.011, 0.011, 8), I);
    P.build(this.arm);
    castAsOne(this.arm);
    const { g, P: W } = wheel(m, REAR, 0.14, 0.222, 28, 0.06);
    this.rear = g;
    for (const [x, r0, r1] of [[0.092, 0.062, 0.095], [-0.086, 0.075, 0.115]]) for (const s of [-1, 1]) W.add(m.steel, new THREE.RingGeometry(r0, r1, 40, 1), x + s * 0.001, 0, 0, 0, (s * Math.PI) / 2);
    W.build(g);
    castAsOne(g);
    g.position.set(0, y, z);
    this.arm.add(g);
    this.group.add(this.arm);
  }

  /** steer: how far the bar is turned; how much higher than at rest each wheel is held (m), and how far it has rolled (rad);
   *  rpm, of a dial that ends at `full`; stand: the side stand, 0 folded .. 1 down */
  pose(steer: number, front: number, rear: number, spinF: number, spinR: number, rpm: number, full: number, stand: number) {
    this.fork.rotation.set(-RAKE, steer, 0);
    this.leg.position.y = front / Math.cos(RAKE);
    this.front.rotation.x = spinF;
    const long = PIVOT[2] - REAR.z;
    this.arm.rotation.x = Math.asin(Math.max(-0.6, Math.min(0.6, rear / long)));
    this.rear.rotation.x = spinR - this.arm.rotation.x;
    this.needle.rotation.y = 2.3 - 4.6 * Math.max(0, Math.min(1, rpm / full));
    this.stand.rotation.set(1.42 * (1 - stand), 0, 0.42 * stand);
  }

  /** where a hand holds the bar (0 left, 1 right), in the bike's frame */
  grip(i: number, at: THREE.Vector3, q: THREE.Quaternion) {
    const g = this.grips[i];
    _m.copy(g.matrix.compose(g.position, g.quaternion, g.scale));
    this.fork.updateMatrix();
    _m.premultiply(g.parent!.matrix).premultiply(this.fork.matrix).decompose(at, q, _s);
  }
}
const _m = new THREE.Matrix4(), _s = new THREE.Vector3();

/** the dial's face: thousands of turns a minute, 0 to `full`, red from `red` */
export function dialTexture(full: number, red: number) {
  const cv = document.createElement('canvas');
  cv.width = cv.height = 256;
  const c = cv.getContext('2d')!, at = (v: number) => -Math.PI / 2 - 2.3 + 4.6 * (v / full);
  c.fillStyle = '#0b0c0e'; c.fillRect(0, 0, 256, 256);
  c.strokeStyle = '#c23a1e'; c.lineWidth = 9; c.beginPath(); c.arc(128, 128, 108, at(red), at(full)); c.stroke();
  c.strokeStyle = c.fillStyle = '#efece2';
  c.font = 'bold 27px Arial, sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle';
  for (let v = 0; v <= full; v += 500) {
    const a = at(v), big = v % 1000 === 0, x = Math.cos(a), y = Math.sin(a), r = big ? 94 : 102;
    c.lineWidth = big ? 4 : 2; c.beginPath(); c.moveTo(128 + x * r, 128 + y * r); c.lineTo(128 + x * 112, 128 + y * 112); c.stroke();
    if (big) c.fillText(String(v / 1000), 128 + x * 74, 128 + y * 74);
  }
  c.font = '15px Arial, sans-serif'; c.fillText('x1000', 128, 176);
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

/** an Indian number plate, in one line or two */
export function plateTexture(lines: string[]) {
  const cv = document.createElement('canvas'), h = lines.length > 1 ? 256 : 112;
  cv.width = 512; cv.height = h;
  const c = cv.getContext('2d')!;
  c.fillStyle = '#f4f3ee'; c.fillRect(0, 0, 512, h);
  c.strokeStyle = '#111'; c.lineWidth = 7; c.strokeRect(6, 6, 500, h - 12);
  c.fillStyle = '#1d4fa0'; c.fillRect(12, 12, 44, h - 24);
  c.fillStyle = '#fff'; c.font = 'bold 21px Arial, sans-serif'; c.textAlign = 'center'; c.fillText('IND', 34, h - 24);
  c.fillStyle = '#111'; c.textBaseline = 'middle';
  c.font = `bold ${lines.length > 1 ? 104 : 74}px "Arial Narrow", Arial, sans-serif`;
  lines.forEach((l, i) => c.fillText(l, 284, lines.length > 1 ? 72 + i * 114 : 60, 430));
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}
