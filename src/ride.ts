// What every vehicle in the game has, whatever it looks like: its place on the ground, its lamps, the sky it reflects, the
// dust on it and the soft shade under it, all on top of the physics in vehicle.ts. The jeep (jeep.ts) is one; what makes
// it a jeep and nothing else is in its Kind and its model. Which one you drive is picked in garage.ts.
import * as THREE from 'three';
import type { Steps } from './breath';
import { Finish } from './finish';
import { fogLamp, lampSide } from './light';
import { clamp } from './noise';
import { noiseTexture } from './noisetex';
import { V } from './parts';
import { contactTexture } from './realparts';
import { StopLamps, type Tail } from './stoplamp';
import { wetOf } from './trail';
import { Vehicle, type Spec, type Ground, type World, type Controls, type WheelState } from './vehicle';

type XYZ = [number, number, number];
const _side = new THREE.Vector3();

/** what the rest of the game has to know about a vehicle. Places are in the body's own frame: x to its left, y up, z ahead */
export interface Kind {
  id: string;
  /** what the game calls it in a sentence: "Show the jeep" */
  word: string;
  spec: Spec;
  /** one of its two headlamps (the other is across from it); the light they throw: where from, and where to */
  lamp: XYZ;
  beam: {
    from: XYZ; to: XYZ;
    /** if not the jeep's: half its width (rad) and how soft its edge is, 0..1; how strong it is; and how it thins out with the
     *  distance: 2 as from a bare bulb, less from a mirror that throws more of it far ahead */
    cone?: [number, number]; power?: number; fade?: number;
    /** a car: one of its two fog lamps. Then each of its four lamps lights the ground from its own place (light.ts) */
    fog?: XYZ;
    /** as it shows in the air (post.ts): the cosines at its edge and where it is full, and how many lamps it comes from */
    air?: XYZ;
  };
  /** its tail lamps (stoplamp.ts) */
  tail: Tail;
  /** the soft shade under it: how wide and how long (m) */
  shade: [number, number];
  /** half the width of a tyre (m): then the shade is darkest where the wheels stand */
  tread?: number;
  /** the two cameras behind it: how far, how high, how high they look, and how far down the picture its wheels stand (camera.ts) */
  views: { dist: number; height: number; look: number; wheels: number }[];
  /** the driver's view: the eye, and a point far ahead that it looks at */
  eye: { at: XYZ; to: XYZ };
  /** a box round all of it with its load, down to just above the ground (upscale.ts), and one round where no snow falls: middle and half its size */
  whole: { mid: XYZ; half: XYZ };
  dry: { mid: XYZ; half: XYZ };
  /** the rev counter: rpm at its end, and where the red begins */
  dial: [number, number];
  /** nothing round the driver: the wind and the engine are as loud from the driver's seat as from outside */
  open?: boolean;
  /** where the camp's lantern stands (its middle), if there is no roof rack to hang it from (x: out to the camp's side) */
  lantern?: XYZ;
  /** you sleep in it: no tent, but an awning (`house` below). Its middle and the kitchen's place: out to the camp's side, and ahead */
  home?: { awning: [number, number]; kitchen: [number, number] };
  /** how wide a track its tyres leave (m), if not the jeep's; and the sound of its engine (jeepsound.ts): 1, one cylinder; 2, a big slow diesel; 3, the pickup's diesel */
  track?: number;
  motor?: number;
}

interface Dirt { uDirt: { value: number }; uDustCol: { value: THREE.Color } }

/** (GLSL wants a point in every number) */
const gl = (n: number) => (Number.isInteger(n) ? n.toFixed(1) : String(n));

/** Dust on the lower body, thickest behind the wheels (z: the axles, front and rear); it kills the clear-coat and the shine where it lies. */
function dirty<T extends THREE.MeshStandardMaterial>(m: T, how: 'body' | 'all', dirt: Dirt, [front, rear]: [number, number]): T {
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uDirt = dirt.uDirt;
    sh.uniforms.uDustCol = dirt.uDustCol;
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
  splash += exp(-pow((p.z - (${gl(front)} - 0.75)) * 1.6, 2.0) - pow((p.y - 0.75) * 2.2, 2.0));
  splash += exp(-pow((p.z - (${gl(rear)} - 0.75)) * 1.6, 2.0) - pow((p.y - 0.75) * 2.2, 2.0));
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
  m.customProgramCacheKey = () => (how === 'all' ? 'dirty-all' : `dirty-body ${front} ${rear}`);
  return m;
}

export abstract class Ride {
  /** makes the model. (A new one does it at once, unless told that it will be done later, bit by bit) */
  abstract build(): Steps;

  readonly group = new THREE.Group(); // the body's pose
  readonly phys: Vehicle;
  /** a soft dark patch on the ground under it, for the sky-lit shade the sun's shadow does not give */
  readonly shade: THREE.Mesh;

  pos = new THREE.Vector3(); // the model's origin: on the ground between the wheels
  vel: THREE.Vector3;
  yaw = 0;
  speed = 0;
  forwardSpeed = 0;
  onGround = true;
  surface: Ground = { h: 0, road: true, water: 0, dirt: 0 };
  upsideDownTime = 0;
  get steer() { return this.phys.steer; }
  get rpm() { return this.phys.rpm; }
  get gearLabel() { return this.phys.gear < 0 ? 'R' : this.speed < 0.3 && this.phys.throttle < 0.05 ? 'N' : this.phys.gear === 0 ? 'L' : String(this.phys.gear); }

  /** how dusty it is, 0..1 */
  private dirt: Dirt = { uDirt: { value: 0 }, uDustCol: { value: new THREE.Color(0xb59a76) } };

  /** the headlamps' light on the ground (one spot between the two lamps; light.ts takes it apart into the four of a car),
   *  and the lamps' and tail lights' own glow (the model makes these three) */
  readonly headlight = new THREE.SpotLight(0xfff0d8, 0, 200, 0.5, 0.55, 2);
  protected lampMat!: THREE.MeshBasicMaterial;
  protected tailMat!: THREE.MeshStandardMaterial;
  protected revMat!: THREE.MeshStandardMaterial;
  /** all that reflects the sky */
  protected envMats: THREE.MeshStandardMaterial[] = [];
  /** the look of its surfaces from outside (finish.ts) */
  protected readonly finish: Finish;
  /** what pressing the brake adds to the tail lamps (the model passes its red glass through `glass`) */
  protected readonly stop: StopLamps;
  private lampK = 0;
  /** how bright its lamps look while they are off: a real one is dark glass then */
  protected lampOff = 0.6;
  protected lent: { pos: THREE.Vector3; to: THREE.Vector3; color: THREE.Color; angle: number; penumbra: number; decay: number } | null = null;

  constructor(readonly kind: Kind) {
    this.phys = new Vehicle(kind.spec);
    this.finish = new Finish(this.dirt, kind.spec.wheels[0][1], kind.spec.wheels[2][1]);
    this.vel = this.phys.v;
    this.stop = new StopLamps(kind.tail);
    this.group.add(this.stop.glow);
    this.headlight.position.set(...kind.beam.from);
    this.headlight.target.position.set(...kind.beam.to);
    if (kind.beam.cone) [this.headlight.angle, this.headlight.penumbra] = kind.beam.cone;
    this.headlight.decay = kind.beam.fade ?? 2;
    this.group.add(this.headlight, this.headlight.target);
    const cv = document.createElement('canvas');
    cv.width = cv.height = 64;
    const c = cv.getContext('2d')!;
    const gr = c.createRadialGradient(32, 32, 4, 32, 32, 32);
    gr.addColorStop(0, 'rgba(0,0,0,1)');
    gr.addColorStop(0.55, 'rgba(0,0,0,0.75)');
    gr.addColorStop(1, 'rgba(0,0,0,0)');
    c.fillStyle = gr;
    c.fillRect(0, 0, 64, 64);
    this.shade = new THREE.Mesh(new THREE.PlaneGeometry(...kind.shade).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({
      color: 0x000000, alphaMap: kind.tread ? contactTexture(kind.spec.wheels.map(([x, z]) => [x, z]), kind.tread, kind.shade) : new THREE.CanvasTexture(cv), transparent: true, opacity: 0.5, depthWrite: false,
      polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
    }));
    this.shade.renderOrder = 1;
  }

  /** for the model: this material gets dusty with the vehicle */
  protected dirty<T extends THREE.MeshStandardMaterial>(m: T, how: 'body' | 'all' = 'body'): T {
    const w = this.kind.spec.wheels;
    return dirty(m, how, this.dirt, [w[0][1], w[2][1]]);
  }

  /** which of its colours it wears (P), and the next one on it: its name, or null if it has only the one */
  paintIndex = 0;
  setPaint(_i: number): string | null { return null; }

  /** the sky the paint, glass and chrome reflect; k scales it (the night) */
  setEnv(tex: THREE.Texture) { this.sky.tex = tex; for (const m of this.envMats) { m.envMap = tex; m.needsUpdate = true; } }
  setEnvIntensity(k: number) { this.sky.k = k; for (const m of this.envMats) m.envMapIntensity = (m.userData.env ?? 1) * k; }
  private sky: { tex: THREE.Texture | null; k: number } = { tex: null, k: 1 };
  /** a material of something else that is used beside it (tools, the hands that hold them) reflects the same sky from now on */
  adopt<T extends THREE.MeshStandardMaterial>(m: T, env = 1): T {
    m.userData.env = env; m.envMap = this.sky.tex; m.envMapIntensity = env * this.sky.k;
    this.envMats.push(m);
    return m;
  }

  /** k: 0 off, 1 on (night). Lit lamps run hot so they bloom; the tail lights a deep red. */
  setLamps(k: number) {
    this.lampK = k;
    this.headlight.intensity = (this.kind.beam.power ?? 1300) * k;
    this.lampMat.color.setRGB(1.0, 0.96, 0.85).multiplyScalar(this.lampOff + 24 * k);
    const { fog, from } = this.kind.beam;
    lampSide.w = 0;
    if (!fog || k <= 0) return;
    this.group.updateWorldMatrix(true, false);
    _side.set(1, 0, 0).transformDirection(this.group.matrixWorld);
    lampSide.set(_side.x, _side.y, _side.z, this.kind.lamp[0]);
    fogLamp.set(fog[0], from[1] - fog[1], fog[2] - from[2]);
  }

  /**
   * The headlamps' light, lent to a lantern or a head torch while they are out (from, to: in the vehicle's own frame). One more real light
   * would cost every surface in the game something, all day long. Call after setLamps, every frame, then giveBack once.
   */
  lend(from: number[], to: number[], angle: number, intensity: number, color = 0xffb066, fade = 2) {
    const h = this.headlight;
    this.lent ??= { pos: h.position.clone(), to: h.target.position.clone(), color: h.color.clone(), angle: h.angle, penumbra: h.penumbra, decay: h.decay };
    h.position.fromArray(from); h.target.position.fromArray(to);
    h.color.set(color);
    h.angle = angle; h.penumbra = 0.85; h.decay = fade; h.intensity = intensity;
    lampSide.w = 0;
  }
  giveBack() {
    const h = this.headlight, o = this.lent;
    if (!o) return;
    h.position.copy(o.pos); h.target.position.copy(o.to); h.color.copy(o.color);
    h.angle = o.angle; h.penumbra = o.penumbra; h.decay = o.decay;
    this.lent = null;
  }

  /** the eye is at p (world space): for a vehicle that looks different from the driver's seat */
  seenFrom(_p: THREE.Vector3) {}
  /** for each picture, last of all: what is alike on it is drawn in one go */
  gather() {}

  /** it cannot drive on: over on its side or its roof (R turns it back up); and what is said about it (first: when you
   *  want something else from it meanwhile) */
  get down() { return this.phys.up.dot(this.phys.ground) < 0.5; }
  readonly words: { down: string; up: string; first?: string } = { down: 'Rolled over! Press R to turn it back up', up: 'Back on its wheels' };
  /** down, and R is pressed: where it stands again (x, z, yaw); null if there is no room for it anywhere near */
  rise(_world: World): [number, number, number] | null { return [this.pos.x, this.pos.z, this.yaw]; }
  /** the tyres as they are seen, for the marks and the dust they leave */
  get tyres(): WheelState[] { return this.phys.wheels; }
  /** what the driver's view goes by, if the driver's head does not sit still in the body */
  readonly head: THREE.Object3D | null = null;
  /** for one who rides on the outside. The camp is up: over to one of these seats, by the fire; then asleep in the tent, or
   *  not; and the camp is packed again */
  rest(_seats: THREE.Vector3[], _fire: THREE.Vector3) {}
  sleep(_yes: boolean) {}
  ready() {}
  /** you got out and walk about (walker.ts), or are back */
  leave(_yes: boolean) {}
  /** for one with a home in it, every frame while the camp stands and until all is put away. side: 1 left, -1 right; how far the
   *  roof is up and the awning out, how far the door is open, how bright its lamps are, each 0..1; and how high the ground is */
  house(_side: number, _up: number, _door: number, _glow: number, _ground: (x: number, z: number) => number) {}

  /** where the two headlamps are and which way they point, in world space */
  lampPose(a: THREE.Vector3, b: THREE.Vector3, dir: THREE.Vector3) {
    const [x, y, z] = this.kind.lamp, m = this.group.matrixWorld;
    this.group.updateWorldMatrix(true, false);
    a.set(-x, y, z).applyMatrix4(m);
    b.set(x, y, z).applyMatrix4(m);
    dir.set(0, -0.023, 1).transformDirection(m);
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
    const p = this.phys, dust = this.dirt.uDirt;
    const loose = (!this.surface.road || this.surface.dirt > 0.45) && wetOf(this.surface.lies) < 0.5;
    if (this.surface.water > 0.35) dust.value = Math.max(0, dust.value - dt * 0.25 * Math.min(1, this.speed / 3 + 0.3));
    else if (loose && p.contacts > 0) dust.value = Math.min(1, dust.value + dt * Math.min(1, this.speed / 12) * 0.012);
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

  /** the model where the physics has it (each vehicle moves its own wheels after this) */
  syncObject() {
    const p = this.phys;
    this.group.position.copy(this.pos);
    this.group.quaternion.copy(p.q);
    this.finish.follow(this.group);
    // the tail lights at night, the brake lights by day too, the reversing lamps
    // (the red kept low: ACES, and the night exposure, turns a hot red orange, then white. Only the bulb itself is that hot)
    this.tailMat.emissiveIntensity = 0.4 * this.lampK;
    this.stop.update(this.group, p.braking, this.lampK);
    this.revMat.emissiveIntensity = p.gear < 0 && (p.throttle > 0.05 || this.speed > 0.3) ? 4 : 0;

    // the shade under it, flat on the ground, fading as the vehicle leaves it
    let gy = 0;
    for (const w of p.wheels) gy += w.hit.y / 4;
    const lift = this.pos.y - gy;
    const sm = this.shade.material as THREE.MeshBasicMaterial;
    sm.opacity = (this.kind.tread ? 0.92 : 0.55) * clamp(1 - lift / 1.6, 0, 1) * clamp((p.up.y - 0.3) / 0.4, 0, 1);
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
