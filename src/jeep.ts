// The 4x4: a detailed procedural model on top of the rigid-body physics in vehicle.ts.
//
// The body is one extruded side profile, so it has real wheel arches, a bonnet line and a tub. Around it are the
// flares, bumpers, a winch, a snorkel, lamps, mirrors, a soft top with vinyl windows, a roof rack with jerry cans,
// and a cabin you can see through the windscreen, with a steering wheel that turns. The axles and shock absorbers
// under it move with the suspension, so you can watch the wheels articulate over rough ground. The paint is a
// clear-coat over the base colour and reflects a baked sky (envmap.ts). Dust builds up on the lower body when you
// drive off the tarmac, and a deep enough river crossing washes it off.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { clamp } from './noise';
import { noiseTexture } from './noisetex';
import { atTimes } from './daytime';
import { Vehicle, WHEELS, TRACK, MOUNT_Y, STATIC_LEN, WR, SAG, type Ground, type World, type Controls } from './vehicle';

export type { Ground, World, Controls };

/** body colours the P key steps through (the first is the default) */
export const PAINTS = [
  { name: 'Night black', color: 0x0e0f11, rough: 0.32, metal: 0.35, coat: 1 },
  { name: 'Ladakh red', color: 0x8e1a16, rough: 0.38, metal: 0.15, coat: 1 },
  { name: 'Army olive', color: 0x4a5330, rough: 0.72, metal: 0.0, coat: 0.15 },
  { name: 'Glacier white', color: 0xe6e4de, rough: 0.4, metal: 0.0, coat: 1 },
  { name: 'Pangong blue', color: 0x1b5486, rough: 0.33, metal: 0.4, coat: 1 },
  { name: 'Desert sand', color: 0xb99b72, rough: 0.55, metal: 0.1, coat: 0.6 },
  { name: 'Prayer-flag yellow', color: 0xd4920f, rough: 0.4, metal: 0.05, coat: 1 },
];

const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const rb = (w: number, h: number, d: number, r = 0.04, seg = 2) => new RoundedBoxGeometry(w, h, d, seg, Math.min(r, w / 2, h / 2, d / 2) * 0.999);
const box = (w: number, h: number, d: number) => new THREE.BoxGeometry(w, h, d);
const cyl = (r0: number, r1: number, h: number, seg = 16) => new THREE.CylinderGeometry(r0, r1, h, seg);

/** Collects parts per material, then merges each material's parts into one mesh. */
class Parts {
  private map = new Map<THREE.Material, THREE.BufferGeometry[]>();
  private m = new THREE.Matrix4();
  private q = new THREE.Quaternion();
  private e = new THREE.Euler();
  add(mat: THREE.Material, geo: THREE.BufferGeometry, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) {
    this.q.setFromEuler(this.e.set(rx, ry, rz, 'YXZ'));
    this.m.compose(V(x, y, z), this.q, V(1, 1, 1));
    return this.addM(mat, geo, this.m);
  }
  addM(mat: THREE.Material, geo: THREE.BufferGeometry, m: THREE.Matrix4) {
    let g = geo.clone().applyMatrix4(m);
    if (g.index) g = g.toNonIndexed();
    for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv', 'color'].includes(k)) g.deleteAttribute(k);
    if (!g.attributes.uv) g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
    let list = this.map.get(mat);
    if (!list) this.map.set(mat, (list = []));
    list.push(g);
    return g;
  }
  build(parent: THREE.Object3D, shadows = true) {
    for (const [mat, list] of this.map) {
      const mesh = new THREE.Mesh(mergeGeometries(list, false)!, mat);
      list.forEach((g) => g.dispose());
      mesh.castShadow = shadows && !(mat as THREE.MeshStandardMaterial).transparent;
      mesh.receiveShadow = shadows;
      parent.add(mesh);
    }
    this.map.clear();
  }
}

/**
 * One mesh that throws the shadow of everything solid under `o`, in its place: the shadow needs no materials, so what is
 * dozens of draws for the eye is one for the sun. (In the picture itself it draws nothing.)
 */
function castAsOne(o: THREE.Object3D) {
  const list: THREE.BufferGeometry[] = [], at = new THREE.Matrix4();
  o.updateMatrixWorld(true);
  const inv = o.matrixWorld.clone().invert();
  o.traverse((m) => {
    if (!(m instanceof THREE.Mesh) || !m.castShadow || m.userData.forSun) return;
    m.castShadow = false;
    const g = new THREE.BufferGeometry(), from = m.geometry as THREE.BufferGeometry;
    g.setAttribute('position', (from.index ? from.toNonIndexed() : from).attributes.position.clone());
    list.push(g.applyMatrix4(at.multiplyMatrices(inv, m.matrixWorld)));
  });
  const geo = mergeGeometries(list, false)!;
  geo.setDrawRange(0, 0);
  const mesh = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false }));
  mesh.castShadow = mesh.userData.forSun = true;
  mesh.onBeforeShadow = () => geo.setDrawRange(0, Infinity);
  mesh.onAfterShadow = () => geo.setDrawRange(0, 0);
  o.add(mesh);
}

/** a little woven texture for the canvas top (used as a bump map) */
function weaveTexture() {
  const N = 32, data = new Uint8Array(N * N * 4);
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const over = ((i >> 2) + (j >> 2)) & 1;
    const a = over ? Math.sin(((i % 4) + 0.5) / 4 * Math.PI) : Math.sin(((j % 4) + 0.5) / 4 * Math.PI);
    const v = Math.round(255 * (0.25 + 0.6 * a + 0.15 * Math.random()));
    data.set([v, v, v, 255], (j * N + i) * 4);
  }
  const t = new THREE.DataTexture(data, N, N);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(30, 30);
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.needsUpdate = true;
  return t;
}

/** an Indian number plate: white, black letters, the blue IND strip */
function plateTexture(text: string) {
  const cv = document.createElement('canvas');
  cv.width = 512; cv.height = 112;
  const c = cv.getContext('2d')!;
  c.fillStyle = '#f4f3ee'; c.fillRect(0, 0, 512, 112);
  c.strokeStyle = '#111'; c.lineWidth = 6; c.strokeRect(5, 5, 502, 102);
  c.fillStyle = '#1d4fa0'; c.fillRect(10, 10, 46, 92);
  c.fillStyle = '#fff'; c.font = 'bold 22px Arial, sans-serif'; c.textAlign = 'center'; c.fillText('IND', 33, 92);
  c.fillStyle = '#111'; c.font = 'bold 74px "Arial Narrow", Arial, sans-serif'; c.textBaseline = 'middle';
  c.fillText(text, 284, 60, 430);
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

const dirtU = { uDirt: { value: 0 }, uDustCol: { value: new THREE.Color(0xb59a76) } };

/** Dust on the lower body, thickest behind the wheels; it kills the clear-coat and the shine where it lies. */
function dirty<T extends THREE.MeshStandardMaterial>(m: T, how: 'body' | 'all' = 'body'): T {
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uDirt = dirtU.uDirt;
    sh.uniforms.uDustCol = dirtU.uDustCol;
    sh.uniforms.tNoise = { value: noiseTexture() };
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vDirtP;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvDirtP = position;');
    const mask = how === 'all'
      ? 'float dirtK = uDirt * (0.45 + 0.35 * texture2D(tNoise, vDirtP.yz * 2.3 + vDirtP.x).r);'
      : `float dirtK;
{
  vec3 p = vDirtP;
  float low = smoothstep(1.25, 0.55, p.y);
  float splash = 0.0;
  // thrown up behind each wheel
  splash += exp(-pow((p.z - (1.25 - 0.75)) * 1.6, 2.0) - pow((p.y - 0.75) * 2.2, 2.0));
  splash += exp(-pow((p.z - (-1.2 - 0.75)) * 1.6, 2.0) - pow((p.y - 0.75) * 2.2, 2.0));
  float n = texture2D(tNoise, p.zy * vec2(0.9, 1.6) + p.x * 0.2).r * 0.6 + texture2D(tNoise, p.zy * 4.0 + 0.3).a * 0.4;
  // streaks running down the panels
  float streak = texture2D(tNoise, vec2(p.z * 3.0 + p.x, p.y * 0.25)).a;
  dirtK = uDirt * clamp((low * 0.9 + splash * 0.7) * (0.35 + 1.1 * n) + streak * low * 0.25 - 0.25, 0.0, 1.0);
  dirtK = max(dirtK, uDirt * uDirt * 0.12 * n);
}`;
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform float uDirt;\nuniform vec3 uDustCol;\nuniform sampler2D tNoise;\nvarying vec3 vDirtP;')
      .replace('#include <color_fragment>', `#include <color_fragment>\n${mask}\ndiffuseColor.rgb = mix(diffuseColor.rgb, uDustCol, dirtK);`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor, 1.0, dirtK);')
      .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\nmetalnessFactor *= 1.0 - dirtK;')
      .replace('#include <lights_physical_fragment>', '#include <lights_physical_fragment>\n#ifdef USE_CLEARCOAT\nmaterial.clearcoat *= 1.0 - dirtK;\n#endif');
  };
  m.customProgramCacheKey = () => `dirty-${how}`;
  return m;
}

/** A chunky all-terrain tyre: a lathe with its tread cut into two staggered rows of blocks and shoulder lugs. */
function tyreGeometry(seg = 120) {
  const prof: [number, number][] = [[0.255, -0.12], [0.33, -0.135], [0.375, -0.137], [0.402, -0.128], [0.415, -0.112], [0.42, -0.09], [0.42, -0.03], [0.42, 0.03], [0.42, 0.09], [0.415, 0.112], [0.402, 0.128], [0.375, 0.137], [0.33, 0.135], [0.255, 0.12]];
  const g = new THREE.LatheGeometry(prof.map(([r, y]) => new THREE.Vector2(r, y)), seg);
  const p = g.attributes.position;
  const blocks = 22;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const r = Math.hypot(x, z);
    if (r < 0.39) continue;
    const a = Math.atan2(z, x);
    const row = y > 0 ? 0.5 : 0;
    const ph = (((a / (Math.PI * 2)) * blocks + row) % 1 + 1) % 1;
    const shoulder = Math.abs(y) > 0.1;
    const groove = shoulder ? ph > 0.55 : ph > 0.66 || Math.abs(y) < 0.012;
    if (!groove) continue;
    const k = shoulder ? 0.985 : 0.955;
    p.setXYZ(i, x * k, y, z * k);
  }
  g.computeVertexNormals();
  g.rotateZ(Math.PI / 2);
  return g;
}

export class Jeep {
  readonly group = new THREE.Group(); // the body's pose
  private body = this.group;
  readonly phys = new Vehicle();
  private wheelPivots: THREE.Group[] = [];
  /** the four wheels as they turn, and the spare on the tailgate */
  readonly wheelSpins: THREE.Group[] = [];
  readonly spare = new THREE.Group();
  /** the sides of a flat tyre, squeezed out at its foot */
  private bulges: THREE.Mesh[] = [];
  /** a wheel up on the jack: which one, how far (m) it stands off the ground, and how far the body is raised there */
  readonly jack = { wheel: 0, lift: 0, body: 0 };
  private axles: THREE.Object3D[] = [];
  private shocks: THREE.Object3D[] = [];
  private steeringWheel = new THREE.Group();
  /** a soft dark patch on the ground under the jeep, for the sky-lit shade the sun's shadow does not give */
  readonly shade: THREE.Mesh;

  pos = new THREE.Vector3(); // the model's origin: on the ground between the wheels
  vel = this.phys.v;
  yaw = 0;
  speed = 0;
  forwardSpeed = 0;
  onGround = true;
  surface: Ground = { h: 0, road: true, water: 0, dirt: 0 };
  upsideDownTime = 0;
  get steer() { return this.phys.steer; }
  get rpm() { return this.phys.rpm; }
  get gearLabel() { return this.phys.gear < 0 ? 'R' : this.speed < 0.3 && this.phys.throttle < 0.05 ? 'N' : this.phys.gear === 0 ? 'L' : String(this.phys.gear); }
  get dirt() { return dirtU.uDirt.value; }

  /** the headlamps' light on the ground (one spot between the two lamps: at any distance they light the same
   *  ground), and the lamps' and tail lights' own glow */
  readonly headlight = new THREE.SpotLight(0xfff0d8, 0, 200, 0.5, 0.55, 2);
  private lampMat!: THREE.MeshBasicMaterial;
  private tailMat!: THREE.MeshStandardMaterial;
  private revMat!: THREE.MeshStandardMaterial;
  private paintMat!: THREE.MeshPhysicalMaterial;
  private envMats: THREE.MeshStandardMaterial[] = [];
  private lampK = 0;
  private lent: { pos: THREE.Vector3; to: THREE.Vector3; color: THREE.Color; angle: number; penumbra: number } | null = null;
  /** which of PAINTS the body wears */
  paintIndex = 0;

  constructor() {
    this.buildModel();
    // low beams: a little below level, so the road ahead is bright and the far ground falls off
    this.headlight.position.set(0, 1.05, 2.15);
    this.headlight.target.position.set(0, -0.6, 26);
    this.body.add(this.headlight, this.headlight.target);
    const cv = document.createElement('canvas');
    cv.width = cv.height = 64;
    const c = cv.getContext('2d')!;
    const gr = c.createRadialGradient(32, 32, 4, 32, 32, 32);
    gr.addColorStop(0, 'rgba(0,0,0,1)');
    gr.addColorStop(0.55, 'rgba(0,0,0,0.75)');
    gr.addColorStop(1, 'rgba(0,0,0,0)');
    c.fillStyle = gr;
    c.fillRect(0, 0, 64, 64);
    this.shade = new THREE.Mesh(new THREE.PlaneGeometry(2.7, 4.9).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({
      color: 0x000000, alphaMap: new THREE.CanvasTexture(cv), transparent: true, opacity: 0.5, depthWrite: false,
      polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
    }));
    this.shade.renderOrder = 1;
  }

  /** the sky the paint, glass and chrome reflect; k scales it (the night) */
  setEnv(tex: THREE.Texture) { for (const m of this.envMats) { m.envMap = tex; m.needsUpdate = true; } }
  setEnvIntensity(k: number) { for (const m of this.envMats) m.envMapIntensity = (m.userData.env ?? 1) * k; }

  /** k: 0 off, 1 on (night). Lit lamps run hot so they bloom; the tail lights a deep red. */
  setLamps(k: number) {
    this.lampK = k;
    this.headlight.intensity = 1300 * k;
    this.lampMat.color.setRGB(1.0, 0.96, 0.85).multiplyScalar(0.6 + 24 * k);
  }

  /**
   * The headlamps' light, lent to a lantern while they are out (from, to: in the jeep's own frame). One more real light
   * would cost every surface in the game something, all day long. Call after setLamps, every frame, then giveBack once.
   */
  lend(from: number[], to: number[], angle: number, intensity: number) {
    const h = this.headlight;
    this.lent ??= { pos: h.position.clone(), to: h.target.position.clone(), color: h.color.clone(), angle: h.angle, penumbra: h.penumbra };
    h.position.fromArray(from); h.target.position.fromArray(to);
    h.color.set(0xffb066);
    h.angle = angle; h.penumbra = 0.85; h.intensity = intensity;
  }
  giveBack() {
    const h = this.headlight, o = this.lent;
    if (!o) return;
    h.position.copy(o.pos); h.target.position.copy(o.to); h.color.copy(o.color);
    h.angle = o.angle; h.penumbra = o.penumbra;
    this.lent = null;
  }

  /** another wheel just like the spare, for the hands to carry (it shares its shapes and materials) */
  wheelCopy() {
    const g = new THREE.Group();
    for (const m of this.spare.children as THREE.Mesh[]) {
      const c = new THREE.Mesh(m.geometry, m.material);
      c.castShadow = m.castShadow; c.receiveShadow = m.receiveShadow;
      c.onBeforeShadow = m.onBeforeShadow; c.onAfterShadow = m.onAfterShadow;
      g.add(c);
    }
    return g;
  }

  /** repaint the body with PAINTS[i] (wraps around); returns the paint's name */
  setPaint(i: number) {
    this.paintIndex = ((i % PAINTS.length) + PAINTS.length) % PAINTS.length;
    const p = PAINTS[this.paintIndex];
    this.paintMat.color.set(p.color);
    this.paintMat.roughness = p.rough;
    this.paintMat.metalness = p.metal;
    this.paintMat.clearcoat = p.coat;
    return p.name;
  }

  /** where the two headlamps are and which way they point, in world space */
  lampPose(a: THREE.Vector3, b: THREE.Vector3, dir: THREE.Vector3) {
    this.body.updateWorldMatrix(true, false);
    a.set(-0.6, 1.02, 2.1).applyMatrix4(this.body.matrixWorld);
    b.set(0.6, 1.02, 2.1).applyMatrix4(this.body.matrixWorld);
    dir.set(0, -0.023, 1).transformDirection(this.body.matrixWorld);
  }

  private buildModel() {
    const std = (o: THREE.MeshStandardMaterialParameters, env = 1) => {
      const m = new THREE.MeshStandardMaterial(o);
      m.userData.env = env;
      this.envMats.push(m);
      return m;
    };
    const paint = (this.paintMat = dirty(new THREE.MeshPhysicalMaterial({ color: PAINTS[0].color, roughness: PAINTS[0].rough, metalness: PAINTS[0].metal, clearcoat: 1, clearcoatRoughness: 0.06 })));
    this.paintMat.userData.env = 1;
    this.envMats.push(this.paintMat);
    const trim = dirty(std({ color: 0x17181a, roughness: 0.78 }, 0.6));
    const steel = dirty(std({ color: 0x1c1d1f, roughness: 0.42, metalness: 0.65 }, 0.8));
    const chrome = std({ color: 0xdadada, roughness: 0.1, metalness: 1 }, 1.2);
    const rim = dirty(std({ color: 0x2d2f33, roughness: 0.35, metalness: 0.8 }), 'all');
    const tyreM = dirty(std({ color: 0x1b1a19, roughness: 0.93 }, 0.4), 'all');
    const glass = new THREE.MeshPhysicalMaterial({ color: 0x1c262c, roughness: 0.02, metalness: 0.0, transparent: true, opacity: 0.28, envMapIntensity: 2.2, depthWrite: false });
    glass.userData.env = 2.2; this.envMats.push(glass);
    const vinyl = std({ color: 0x0c0f12, roughness: 0.12, transparent: true, opacity: 0.8 }, 1.2);
    const lens = new THREE.MeshPhysicalMaterial({ color: 0xffffff, roughness: 0.02, transparent: true, opacity: 0.22 });
    lens.userData.env = 1.4; this.envMats.push(lens);
    const lamp = (this.lampMat = new THREE.MeshBasicMaterial({ color: 0xfff4d8 }));
    const tail = (this.tailMat = std({ color: 0x5c0b08, roughness: 0.18, emissive: 0xff0600, emissiveIntensity: 0 }, 1));
    const rev = (this.revMat = std({ color: 0x9a9a9a, roughness: 0.15, emissive: 0xffffff, emissiveIntensity: 0 }, 1));
    const amber = std({ color: 0xc2700c, roughness: 0.2, emissive: 0x7a3a00, emissiveIntensity: 0.15 }, 1);
    const canvasM = std({ color: 0x222321, roughness: 0.96, bumpMap: weaveTexture(), bumpScale: 1.2, side: THREE.DoubleSide }, 0.35);
    const cabin = std({ color: 0x1f1e1c, roughness: 0.85 }, 0.3);
    const seat = std({ color: 0x3a2e25, roughness: 0.65 }, 0.4);
    const red = std({ color: 0xb01e16, roughness: 0.4, metalness: 0.2 });
    const dark = std({ color: 0x3a3c40, roughness: 0.45, metalness: 0.6 });
    const olive = std({ color: 0x46502c, roughness: 0.8 }, 0.4);
    const orange = std({ color: 0xc8571d, roughness: 0.75 }, 0.4);
    const plate = std({ map: plateTexture('LA 02 J 4512'), roughness: 0.35, metalness: 0.2 }, 0.8);
    const P = new Parts();

    // --- the body: one side profile with the wheel arches cut in, extruded across the width, edges rounded ---
    const AR = 0.56, AY = 0.5, BOT = 0.58;
    const dz = Math.sqrt(AR * AR - (BOT - AY) ** 2), a0 = Math.atan2(BOT - AY, dz);
    const sh = new THREE.Shape();
    sh.moveTo(-1.98, BOT);
    sh.lineTo(-1.2 - dz, BOT);
    sh.absarc(-1.2, AY, AR, Math.PI - a0, a0, true);
    sh.lineTo(1.25 - dz, BOT);
    sh.absarc(1.25, AY, AR, Math.PI - a0, a0, true);
    sh.lineTo(2.0, BOT);
    sh.lineTo(2.03, 1.0);
    sh.lineTo(2.0, 1.2);
    sh.quadraticCurveTo(1.6, 1.27, 0.7, 1.3);
    sh.lineTo(0.6, 1.33);
    sh.lineTo(-1.95, 1.33);
    sh.lineTo(-1.98, BOT);
    const W = 1.66;
    const shell = new THREE.ExtrudeGeometry(sh, { depth: W, bevelEnabled: true, bevelThickness: 0.06, bevelSize: 0.055, bevelSegments: 4, curveSegments: 24 });
    shell.rotateY(-Math.PI / 2);
    shell.translate(W / 2, 0, 0);
    P.add(paint, shell);
    const SX = W / 2 + 0.06; // the body's side
    // bonnet bulge and its shut line
    P.add(paint, rb(0.92, 0.07, 1.05, 0.03), 0, 1.335, 1.3, 0.06);
    for (const sx of [-1, 1]) P.add(trim, box(0.012, 0.014, 1.34), sx * 0.72, 1.312, 1.35, 0.077);
    // doors: shut lines, hinges, handles
    for (const sx of [-1, 1]) {
      for (const z of [0.52, -0.5]) P.add(trim, box(0.012, 0.7, 0.012), sx * (SX + 0.002), 0.98, z);
      P.add(trim, box(0.012, 0.012, 1.02), sx * (SX + 0.002), 0.64, 0.01);
      for (const y of [0.82, 1.18]) P.add(steel, rb(0.03, 0.09, 0.1, 0.01), sx * (SX + 0.012), y, 0.56);
      P.add(chrome, rb(0.03, 0.035, 0.16, 0.012), sx * (SX + 0.015), 1.2, -0.32);
      // mirror on its arm
      P.add(trim, cyl(0.014, 0.014, 0.2, 6), sx * (SX + 0.08), 1.42, 0.5, 0, 0, sx * 1.1);
      P.add(trim, rb(0.07, 0.17, 0.24, 0.03), sx * (SX + 0.17), 1.5, 0.47);
      P.add(chrome, box(0.05, 0.13, 0.005), sx * (SX + 0.17), 1.5, 0.347);
      // fuel filler on the left, rear quarter
      if (sx > 0) P.add(steel, cyl(0.07, 0.07, 0.015, 18), SX + 0.006, 1.12, -1.45, 0, 0, Math.PI / 2);
    }
    // fender flares: arcs round each wheel, standing proud of the body
    for (const [, z] of WHEELS.slice(0, 1).concat(WHEELS.slice(2, 3))) {
      const fl = new THREE.Shape();
      const ro = AR + 0.11, ri = AR - 0.02, e = 0.05;
      fl.absarc(z, AY, ro, Math.PI + e, -e, true);
      fl.lineTo(z + ri * Math.cos(-e), AY + ri * Math.sin(-e));
      fl.absarc(z, AY, ri, -e, Math.PI + e, false);
      const fg = new THREE.ExtrudeGeometry(fl, { depth: 0.16, bevelEnabled: true, bevelThickness: 0.02, bevelSize: 0.02, bevelSegments: 2, curveSegments: 24 });
      fg.rotateY(-Math.PI / 2);
      for (const sx of [-1, 1]) {
        const g = fg.clone();
        g.translate(sx > 0 ? SX + 0.1 : -SX + 0.06, 0, 0);
        P.add(trim, g);
      }
    }
    // rock sliders under the doors, mud flaps behind the wheels
    for (const sx of [-1, 1]) {
      P.add(steel, cyl(0.045, 0.045, 1.22, 10), sx * (SX + 0.03), 0.5, 0.02, Math.PI / 2);
      for (const z of [-0.45, 0.45]) P.add(steel, box(0.14, 0.05, 0.06), sx * (SX - 0.04), 0.52, z);
      for (const [, wz] of [WHEELS[0], WHEELS[2]]) P.add(trim, box(0.26, 0.3, 0.012), sx * 0.8, 0.36, wz - 0.63);
    }

    // --- the front -------------------------------------------------------------------------------
    const FZ = 2.085; // the front face (the rounded edge brings it out past the profile)
    P.add(trim, rb(1.12, 0.4, 0.05, 0.02), 0, 0.97, FZ - 0.01);
    for (let k = 0; k < 4; k++) P.add(steel, rb(1.08, 0.035, 0.04, 0.012), 0, 0.84 + k * 0.088, FZ + 0.02);
    for (const sx of [-1, 1]) {
      // round headlamps: housing, chrome bezel, reflector bowl, bulb, domed clear lens
      const x = sx * 0.6;
      P.add(paint, cyl(0.165, 0.17, 0.08, 28), x, 1.02, FZ + 0.02, Math.PI / 2);
      P.add(chrome, new THREE.TorusGeometry(0.145, 0.018, 8, 28), x, 1.02, FZ + 0.062);
      P.add(chrome, new THREE.LatheGeometry([[0.02, 0], [0.06, 0.012], [0.1, 0.035], [0.13, 0.07]].map(([r, y]) => new THREE.Vector2(r, y)), 24), x, 1.02, FZ - 0.008, Math.PI / 2);
      P.add(lamp, new THREE.SphereGeometry(0.035, 12, 8), x, 1.02, FZ + 0.01);
      P.add(lamp, new THREE.CircleGeometry(0.045, 16), x, 1.02, FZ + 0.03);
      P.add(lens, new THREE.SphereGeometry(0.3, 24, 6, 0, Math.PI * 2, 0, 0.45), x, 1.02, FZ + 0.06 - 0.3 * Math.cos(0.45), Math.PI / 2);
      P.add(amber, rb(0.08, 0.13, 0.03, 0.012), sx * 0.86, 1.0, FZ - 0.005);
      // bonnet latches
      P.add(trim, rb(0.05, 0.12, 0.04, 0.015), sx * 0.84, 1.15, FZ - 0.01);
    }
    // bumper with a winch, tow hooks, fog lamps, skid plate, number plate
    P.add(steel, rb(1.96, 0.22, 0.24, 0.03), 0, 0.54, 2.1);
    for (const sx of [-1, 1]) {
      P.add(steel, rb(0.3, 0.18, 0.22, 0.03), sx * 0.92, 0.56, 1.98, 0, sx * 0.5);
      P.add(red, new THREE.TorusGeometry(0.05, 0.016, 6, 12, Math.PI), sx * 0.5, 0.5, 2.24, 0, Math.PI / 2, -Math.PI / 2);
      P.add(chrome, new THREE.TorusGeometry(0.055, 0.012, 6, 16), sx * 0.74, 0.55, 2.225);
      P.add(lamp, new THREE.CircleGeometry(0.048, 16), sx * 0.74, 0.55, 2.226);
    }
    P.add(trim, cyl(0.075, 0.075, 0.5, 16), 0, 0.62, 2.2, 0, 0, Math.PI / 2);
    P.add(steel, rb(0.2, 0.08, 0.06, 0.02), 0, 0.56, 2.25);
    P.add(steel, box(1.3, 0.03, 0.62), 0, 0.33, 1.86, 0.18);
    P.add(plate, new THREE.PlaneGeometry(0.5, 0.11), 0, 0.53, 2.224);
    // a snorkel up the right-hand A-pillar
    const sn = new THREE.CatmullRomCurve3([V(-SX - 0.02, 1.08, 1.0), V(-SX - 0.06, 1.3, 0.78), V(-SX - 0.05, 1.7, 0.6), V(-SX - 0.03, 2.02, 0.5)]);
    P.add(trim, new THREE.TubeGeometry(sn, 20, 0.05, 10));
    P.add(trim, rb(0.12, 0.13, 0.2, 0.04), -SX - 0.03, 2.08, 0.54);
    // antenna, on the left wing
    P.add(trim, cyl(0.006, 0.01, 1.0, 5), SX - 0.05, 1.82, 0.7, -0.12);

    // --- windscreen, soft top, cabin ---------------------------------------------------------------
    const ws = new THREE.Group();
    ws.position.set(0, 1.34, 0.6);
    ws.rotation.x = -0.24;
    ws.updateMatrix();
    const wsAdd = (mat: THREE.Material, geo: THREE.BufferGeometry, x: number, y: number, z: number, rz = 0) => {
      const m = new THREE.Matrix4().compose(V(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, 0, rz)), V(1, 1, 1));
      P.addM(mat, geo, ws.matrix.clone().multiply(m));
    };
    wsAdd(paint, rb(1.7, 0.07, 0.08, 0.03), 0, 0.03, 0);
    wsAdd(paint, rb(1.7, 0.08, 0.08, 0.03), 0, 0.72, 0);
    for (const sx of [-1, 1]) wsAdd(paint, rb(0.08, 0.76, 0.08, 0.03), sx * 0.81, 0.38, 0);
    wsAdd(glass, box(1.56, 0.64, 0.012), 0, 0.38, 0.005);
    for (const sx of [-0.35, 0.35]) wsAdd(trim, box(0.55, 0.012, 0.015), sx, 0.15, 0.03, sx > 0 ? 0.18 : 0.18);
    // the canvas top: a little crowned, with clear vinyl side and rear windows
    // (roof, sides and back only: it is open to the windscreen, so you can see out from the driver's seat)
    P.add(canvasM, rb(1.76, 0.06, 2.42, 0.03), 0, 2.05, -0.75);
    P.add(canvasM, rb(1.6, 0.05, 2.2, 0.025), 0, 2.085, -0.75);
    for (const sx of [-1, 1]) {
      P.add(canvasM, rb(0.05, 0.74, 2.42, 0.025), sx * 0.855, 1.7, -0.75);
      P.add(canvasM, rb(0.12, 0.1, 2.42, 0.05), sx * 0.83, 2.02, -0.75);
    }
    P.add(canvasM, rb(1.76, 0.74, 0.05, 0.025), 0, 1.7, -1.935);
    for (const sx of [-1, 1]) {
      P.add(vinyl, box(0.01, 0.38, 0.78), sx * 0.885, 1.8, -0.18);
      P.add(vinyl, box(0.01, 0.38, 0.68), sx * 0.885, 1.8, -1.2);
    }
    P.add(vinyl, box(1.3, 0.38, 0.01), 0, 1.8, -1.967);
    // dashboard, gauges, seats, a gear lever (right-hand drive, as in India)
    P.add(cabin, rb(1.6, 0.2, 0.34, 0.05), 0, 1.36, 0.46, -0.15);
    P.add(cabin, rb(0.46, 0.1, 0.16, 0.04), -0.4, 1.48, 0.42);
    for (const gx of [-0.48, -0.32]) P.add(chrome, new THREE.TorusGeometry(0.045, 0.008, 6, 16), gx, 1.46, 0.335, 0.4);
    for (const sx of [-0.4, 0.4]) {
      P.add(seat, rb(0.5, 0.13, 0.5, 0.05), sx, 1.4, -0.2);
      P.add(seat, rb(0.5, 0.62, 0.13, 0.05), sx, 1.72, -0.48, -0.15);
      P.add(seat, rb(0.28, 0.14, 0.1, 0.04), sx, 2.06, -0.53, -0.15);
    }
    P.add(seat, rb(1.3, 0.13, 0.45, 0.05), 0, 1.4, -1.3);
    P.add(seat, rb(1.3, 0.55, 0.12, 0.05), 0, 1.68, -1.58, -0.12);
    P.add(cabin, cyl(0.012, 0.012, 0.25, 6), 0, 1.45, 0.05, -0.3);
    // steering wheel: its own object so it turns with the wheels
    this.steeringWheel.position.set(-0.4, 1.5, 0.22);
    this.steeringWheel.rotation.x = -0.45;
    const swm = new THREE.Mesh(mergeGeometries([
      new THREE.TorusGeometry(0.19, 0.022, 8, 28),
      ...[0, 2.09, 4.19].map((a) => new THREE.BoxGeometry(0.17, 0.035, 0.02).translate(0.085, 0, 0).rotateZ(a + Math.PI / 2)),
      new THREE.CylinderGeometry(0.055, 0.055, 0.05, 12).rotateX(Math.PI / 2),
    ].map((g) => (g.index ? g.toNonIndexed() : g)).map((g) => { for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(k)) g.deleteAttribute(k); return g; }))!, cabin);
    this.steeringWheel.add(swm);
    this.body.add(this.steeringWheel);

    // --- the back: tail lamps, bumper, plate, exhaust, spare wheel on its carrier ---------------------
    for (const sx of [-1, 1]) {
      P.add(trim, rb(0.17, 0.4, 0.04, 0.015), sx * 0.76, 1.0, -2.04);
      P.add(tail, rb(0.13, 0.24, 0.03, 0.012), sx * 0.76, 1.07, -2.058);
      P.add(rev, rb(0.13, 0.08, 0.03, 0.012), sx * 0.76, 0.88, -2.058);
    }
    P.add(steel, rb(1.92, 0.2, 0.22, 0.03), 0, 0.5, -2.08);
    P.add(steel, box(0.3, 0.06, 0.12), 0, 0.5, -2.22);
    P.add(plate, new THREE.PlaneGeometry(0.5, 0.11), 0.42, 0.74, -2.045, 0, Math.PI);
    P.add(steel, cyl(0.035, 0.035, 0.3, 10), -0.55, 0.36, -2.0, Math.PI / 2 + 0.1);
    P.add(trim, box(0.012, 0.7, 0.012), 0.6, 0.98, -2.045);
    P.add(trim, rb(0.04, 0.12, 0.04, 0.012), 0.52, 1.05, -2.055);
    P.add(steel, rb(0.5, 0.08, 0.12, 0.02), 0, 1.0, -2.08);

    // --- underneath: chassis rails, fuel tank -----------------------------------------------------------
    for (const sx of [-0.5, 0.5]) P.add(steel, box(0.1, 0.16, 3.7), sx, 0.5, 0.05);
    P.add(trim, rb(0.75, 0.22, 0.6, 0.04), 0.1, 0.45, -0.95);

    // --- roof rack and the load: jerry cans, a duffel, a rolled tent ------------------------------------
    for (const sx of [-1, 1]) {
      P.add(steel, box(0.04, 0.05, 2.3), sx * 0.8, 2.22, -0.75);
      for (const z of [0.35, -1.85]) P.add(steel, cyl(0.02, 0.02, 0.3, 6), sx * 0.9, 2.08, z);
    }
    for (let k = 0; k < 5; k++) P.add(steel, box(1.64, 0.035, 0.04), 0, 2.21, 0.3 - k * 0.53);
    for (const [x, z] of [[-0.48, -1.55], [-0.48, -1.27]]) {
      P.add(olive, rb(0.36, 0.46, 0.18, 0.04), x, 2.47, z);
      P.add(olive, rb(0.06, 0.06, 0.12, 0.02), x - 0.1, 2.73, z);
    }
    P.add(orange, new THREE.CapsuleGeometry(0.17, 0.5, 4, 12), 0.3, 2.42, -1.35, 0, 0, Math.PI / 2);
    P.add(olive, cyl(0.15, 0.15, 1.3, 14), 0.05, 2.39, -0.3, 0, 0, Math.PI / 2);
    for (const x of [-0.3, 0.4]) P.add(trim, new THREE.TorusGeometry(0.155, 0.012, 4, 16), x, 2.39, -0.3, 0, Math.PI / 2);

    // a string of prayer flags from the antenna to the rack
    {
      const cols = [0x2f6fd0, 0xf1f0ea, 0xd2352c, 0x2f9a4a, 0xf0c02e];
      const a = V(SX - 0.05, 2.31, 0.64), b = V(0.8, 2.25, -1.85);
      const cloth = std({ vertexColors: true, roughness: 0.9, side: THREE.DoubleSide }, 0.2);
      for (let k = 0; k < 10; k++) {
        const t = (k + 0.5) / 10;
        const p = a.clone().lerp(b, t);
        p.y -= Math.sin(t * Math.PI) * 0.12;
        const flag = new THREE.PlaneGeometry(0.11, 0.15), c = new THREE.Color(cols[k % 5]);
        flag.setAttribute('color', new THREE.Float32BufferAttribute([0, 1, 2, 3].flatMap(() => [c.r, c.g, c.b]), 3));
        P.add(cloth, flag, p.x, p.y - 0.08, p.z, 0, Math.atan2(b.x - a.x, b.z - a.z) + Math.PI / 2);
      }
    }
    P.build(this.body);

    // --- wheels -----------------------------------------------------------------------------------------
    const tyre = tyreGeometry();
    const wheelParts = (side: number, Q: Parts) => {
      Q.add(tyreM, tyre);
      // the rim's barrel, a dark recess between the spokes, spokes, hub, nuts, centre cap, brake disc
      Q.add(rim, new THREE.LatheGeometry([[0.255, -0.115], [0.24, -0.1], [0.235, 0.1], [0.255, 0.115]].map(([r, y]) => new THREE.Vector2(r, y)), 32), 0, 0, 0, 0, 0, Math.PI / 2);
      Q.add(tyreM, cyl(0.236, 0.236, 0.01, 32), side * 0.02, 0, 0, 0, 0, Math.PI / 2);
      for (let k = 0; k < 6; k++) {
        const a = (k / 6) * Math.PI * 2;
        Q.add(rim, rb(0.035, 0.17, 0.065, 0.014), side * 0.075, Math.cos(a) * 0.15, Math.sin(a) * 0.15, a);
      }
      Q.add(rim, new THREE.TorusGeometry(0.236, 0.014, 6, 32), side * 0.1, 0, 0, 0, Math.PI / 2);
      Q.add(rim, cyl(0.09, 0.1, 0.06, 18), side * 0.09, 0, 0, 0, 0, Math.PI / 2);
      for (let k = 0; k < 6; k++) {
        const a = (k / 6) * Math.PI * 2 + 0.5;
        Q.add(chrome, cyl(0.013, 0.013, 0.03, 6), side * 0.12, Math.cos(a) * 0.065, Math.sin(a) * 0.065, 0, 0, Math.PI / 2);
      }
      Q.add(chrome, new THREE.SphereGeometry(0.04, 12, 6, 0, Math.PI * 2, 0, Math.PI / 2), side * 0.12, 0, 0, 0, 0, -side * Math.PI / 2);
    };
    for (const [x, z] of WHEELS) {
      const side = Math.sign(x);
      const pivot = new THREE.Group();
      pivot.position.set(x, MOUNT_Y - STATIC_LEN, z);
      const sp = new THREE.Group();
      pivot.add(sp);
      const Q = new Parts();
      wheelParts(side, Q);
      Q.build(sp);
      // the brake caliper stays put while the wheel turns past it
      const cal = new THREE.Mesh(rb(0.05, 0.12, 0.1, 0.02), dark);
      cal.position.set(side * 0.02, 0.13, -0.08);
      cal.castShadow = true;
      pivot.add(cal);
      this.group.add(pivot);
      castAsOne(sp);
      const B = new Parts();
      for (const s of [-1, 1]) B.add(tyreM, new THREE.SphereGeometry(1, 14, 8).scale(0.055, 0.075, 0.24), s * 0.122, -WR + SAG + 0.05, 0);
      const bulge = new THREE.Group();
      B.build(bulge, false);
      this.bulges.push(bulge.children[0] as THREE.Mesh);
      this.bulges[this.bulges.length - 1].visible = false;
      pivot.add(bulge);
      this.wheelPivots.push(pivot);
      this.wheelSpins.push(sp);
    }
    // the spare, on the tailgate
    {
      const spare = this.spare;
      spare.position.set(0, 1.12, -2.27);
      spare.rotation.y = Math.PI / 2;
      const Q = new Parts();
      wheelParts(1, Q);
      Q.build(spare);
      castAsOne(spare); // (a shadow of its own: it comes off)
      this.body.add(spare);
    }

    // axles and shock absorbers: placed each frame from where the wheels are
    const axleMat = steel;
    for (let a = 0; a < 2; a++) {
      const ax = new THREE.Group();
      const tube = new THREE.Mesh(cyl(0.05, 0.05, TRACK - 0.3, 10).rotateZ(Math.PI / 2), axleMat);
      const diff = new THREE.Mesh(new THREE.SphereGeometry(0.15, 14, 10).scale(1, 0.9, 1.1), axleMat);
      diff.position.x = -0.12;
      tube.castShadow = diff.castShadow = true;
      ax.add(tube, diff);
      this.body.add(ax);
      this.axles.push(ax);
    }
    for (let i = 0; i < 4; i++) {
      const s = new THREE.Group();
      const outer = new THREE.Mesh(cyl(0.035, 0.035, 0.5, 8).translate(0, -0.25, 0), dark);
      const rod = new THREE.Mesh(cyl(0.016, 0.016, 0.5, 6).translate(0, -0.25, 0), chrome);
      outer.scale.y = 0.55;
      s.add(outer, rod);
      s.userData.rod = rod;
      this.body.add(s);
      this.shocks.push(s);
    }
    castAsOne(this.body);
  }

  place(x: number, z: number, yaw: number, world: World) {
    this.phys.place(x, z, yaw, world);
    this.upsideDownTime = 0;
    this.sync(world);
    this.syncObject();
  }

  step(dt: number, ctl: Controls, world: World) {
    this.phys.step(dt, ctl, world);
    this.sync(world);
    // dust settles on the body off the tarmac; a river crossing washes it off
    const p = this.phys;
    const loose = !this.surface.road || this.surface.dirt > 0.45;
    if (this.surface.water > 0.35) dirtU.uDirt.value = Math.max(0, dirtU.uDirt.value - dt * 0.25 * Math.min(1, this.speed / 3 + 0.3));
    else if (loose && p.contacts > 0) dirtU.uDirt.value = Math.min(1, dirtU.uDirt.value + dt * Math.min(1, this.speed / 12) * 0.012);
    this.upsideDownTime = p.up.y < 0.35 && this.speed < 2 ? this.upsideDownTime + dt : 0;
  }

  private sync(world: World) {
    const p = this.phys;
    p.origin(this.pos);
    this.yaw = Math.atan2(p.fwd.x, p.fwd.z);
    this.speed = Math.hypot(p.v.x, p.v.z);
    this.forwardSpeed = (p.v.x * Math.sin(this.yaw) + p.v.z * Math.cos(this.yaw));
    this.onGround = p.contacts > 0;
    world.ground(this.pos.x, this.pos.z, this.surface);
  }

  syncObject() {
    const p = this.phys;
    this.group.position.copy(this.pos);
    this.group.quaternion.copy(p.q);
    // up on the jack: the body tilts away from that corner, most of it there and a little less than nothing at the far one
    const { wheel, lift: off, body } = this.jack;
    let a = 0, b = 0, c = 0;
    if (body > 0) {
      const [x, z] = WHEELS[wheel];
      b = (0.3 * body) / x; c = (0.6 * body) / (z - WHEELS[(wheel + 2) % 4][1]); a = body - b * x - c * z;
      this.group.quaternion.multiply(_tilt.setFromUnitVectors(V(0, 1, 0), V(-b, 1, -c).normalize()));
      this.group.position.addScaledVector(p.up, a);
    }
    const wy = [0, 0, 0, 0];
    for (let i = 0; i < 4; i++) {
      const w = p.wheels[i];
      const pv = this.wheelPivots[i];
      wy[i] = MOUNT_Y - clamp(w.len, 0, 0.36);
      // (the other wheels stay on the ground: their springs let them down)
      if (body > 0) wy[i] += (i === wheel ? off : 0) - (a + b * w.lx + c * w.lz);
      pv.position.y = wy[i];
      const bulge = this.bulges[i], sat = w.flat * (body > 0 && i === wheel ? clamp(1 - off / 0.05, 0, 1) : 1);
      bulge.visible = sat > 0.05 && w.contact;
      if (bulge.visible) bulge.scale.set(0.8 + 0.2 * sat, 1, 0.5 + 0.5 * sat);
      pv.rotation.y = w.steer;
      this.wheelSpins[i].rotation.x = w.spin;
    }
    // the solid axles tilt as the wheels on each end ride up and down
    for (let a = 0; a < 2; a++) {
      const l = wy[a * 2], r = wy[a * 2 + 1];
      const ax = this.axles[a];
      ax.position.set(0, (l + r) / 2, WHEELS[a * 2][1]);
      ax.rotation.z = Math.atan2(l - r, TRACK);
    }
    for (let i = 0; i < 4; i++) {
      const [x, z] = WHEELS[i];
      const s = this.shocks[i];
      const top = 0.95, bottom = wy[i] + 0.02;
      s.position.set(x * 0.72, top, z + (i < 2 ? -0.12 : 0.12));
      (s.userData.rod as THREE.Mesh).scale.y = (top - bottom) / 0.5;
    }
    this.steeringWheel.rotation.z = -p.steer * 14;
    // brake lights in the day too, the tail lights at night, the reversing lamps
    // kept low: ACES (and the night exposure) turns a hot red orange, then white
    const k = this.lampK, brake = 1.3 - 0.5 * k;
    this.tailMat.emissiveIntensity = 0.4 * k + (brake - 0.4 * k) * p.braking;
    this.revMat.emissiveIntensity = p.gear < 0 && (p.throttle > 0.05 || this.speed > 0.3) ? 4 : 0;

    // the shade under it, flat on the ground, fading as the jeep leaves it
    let gy = 0;
    for (const w of p.wheels) gy += w.hit.y / 4;
    const lift = this.pos.y - gy;
    const sm = this.shade.material as THREE.MeshBasicMaterial;
    sm.opacity = 0.55 * clamp(1 - lift / 1.6, 0, 1) * clamp((p.up.y - 0.3) / 0.4, 0, 1);
    this.shade.visible = sm.opacity > 0.01;
    this.shade.position.set(this.pos.x, gy + 0.03, this.pos.z);
    this.shade.quaternion.setFromUnitVectors(V(0, 1, 0), p.ground);
    this.shade.rotateY(this.yaw);
  }

  /** World positions of the rear tyre contact points (for dust). */
  rearContacts(out: THREE.Vector3[]) {
    for (let i = 0; i < 2; i++) out[i].copy(this.phys.wheels[i + 2].hit).setY(this.phys.wheels[i + 2].hit.y + 0.1);
    return out;
  }
}

const _tilt = new THREE.Quaternion();

/** Dust kicked up behind the wheels on gravel and dirt (and, in white, tyre smoke on tarmac). */
export class Dust {
  readonly points: THREE.Points;
  private n = 220;
  private pos: Float32Array;
  private vel: Float32Array;
  private age: Float32Array;
  private life: Float32Array;
  private next = 0;
  private acc = 0;

  constructor(color = 0xc8b493, opacity = 0.32, grow = 1) {
    // lit by the sun where it reaches, by the sky alone in the ridges' shade
    const c = new THREE.Color(color), shade = c.clone().multiply(new THREE.Color(0xc0d0f0)).multiplyScalar(0.55);
    const by = (hex: number, k: number) => new THREE.Color(hex).multiply(c).multiplyScalar(k);
    atTimes(c, by(0xffe8cc, 0.8), by(0xffdcc4, 0.36), by(0x8090c8, 0.12), by(0xa8b4d8, 0.08));
    atTimes(shade, by(0xa8b4e8, 0.34), by(0x98a0d8, 0.16), by(0x8090c8, 0.12), by(0x8090c8, 0.05));
    this.pos = new Float32Array(this.n * 3);
    this.vel = new Float32Array(this.n * 3);
    this.age = new Float32Array(this.n).fill(99);
    this.life = new Float32Array(this.n).fill(1);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3));
    geo.setAttribute('aAge', new THREE.BufferAttribute(new Float32Array(this.n).fill(1), 1));
    this.points = new THREE.Points(geo, new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      fog: true,
      uniforms: { ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog), uColor: { value: c }, uShade: { value: shade }, uOpacity: { value: opacity }, uGrow: { value: grow }, uH: { value: 1 } },
      vertexShader: /* glsl */ `
        attribute float aAge;
        uniform float uGrow, uH;
        varying float vA;
        #include <fog_pars_vertex>
        void main() {
          vA = aAge;
          vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
          gl_Position = projectionMatrix * mvPosition;
          gl_PointSize = (90.0 + aAge * 380.0 * uGrow) * uH / -mvPosition.z;
          #include <fog_vertex>
        }`,
      fragmentShader: /* glsl */ `
        uniform vec3 uColor;
        uniform vec3 uShade;
        uniform float uOpacity;
        varying float vA;
        #include <fog_pars_fragment>
        void main() {
          float d = length(gl_PointCoord - 0.5);
          float a = smoothstep(0.5, 0.1, d) * (1.0 - vA) * uOpacity;
          if (a < 0.01) discard;
          gl_FragColor = vec4(mix(uShade, uColor, ridgeSun(fogWorld()) * cloudSun(fogWorld())), a);
          #include <colorspace_fragment>
          #include <fog_fragment>
        }`,
    }));
    this.points.frustumCulled = false;
  }

  /** the height the scene is drawn at, in pixels, so the puffs keep their size in the world */
  setHeight(h: number) { (this.points.material as THREE.ShaderMaterial).uniforms.uH.value = h / 540; }

  update(dt: number, emitters: THREE.Vector3[], rate: number, carVel: THREE.Vector3) {
    this.acc += rate * dt;
    while (this.acc > 1) {
      this.acc -= 1;
      const e = emitters[this.next % emitters.length];
      const i = this.next++ % this.n;
      this.pos.set([e.x + (Math.random() - 0.5) * 0.4, e.y, e.z + (Math.random() - 0.5) * 0.4], i * 3);
      this.vel.set([carVel.x * 0.25 + (Math.random() - 0.5) * 1.6, 0.6 + Math.random() * 1.2, carVel.z * 0.25 + (Math.random() - 0.5) * 1.6], i * 3);
      this.age[i] = 0;
      this.life[i] = 1.2 + Math.random() * 1.4;
    }
    const ages = this.points.geometry.attributes.aAge as THREE.BufferAttribute;
    for (let i = 0; i < this.n; i++) {
      if (this.age[i] > this.life[i]) { ages.setX(i, 1); continue; }
      this.age[i] += dt;
      const d = 1 - dt * 1.4;
      this.vel[i * 3] *= d; this.vel[i * 3 + 1] *= d; this.vel[i * 3 + 2] *= d;
      this.pos[i * 3] += this.vel[i * 3] * dt;
      this.pos[i * 3 + 1] += this.vel[i * 3 + 1] * dt;
      this.pos[i * 3 + 2] += this.vel[i * 3 + 2] * dt;
      ages.setX(i, Math.min(1, this.age[i] / this.life[i]));
    }
    ages.needsUpdate = true;
    (this.points.geometry.attributes.position as THREE.BufferAttribute).needsUpdate = true;
  }
}
