// A tyre without air. Its tread lies flat on the ground as far as the weight on it presses it down, its sides fold and squeeze
// out at the foot, and higher up it is still round. That is not another shape: the graphics card bends the real tyre's
// rubber, its blocks and its letters with it, for whichever way the wheel has turned (`foot`) and however deep it stands in.
//
// It wears its cut too: a slit in the outer side with torn grey lips, and round it the ring that was rubbed on the ground while it was
// driven on flat; later, the plugs in it. All in the wheel's own frame: x along the axle, y and z round it.
//
// Only one tyre is ever flat, so there is one such material, worn by whichever wheel it is.
import * as THREE from 'three';
import type { TyreShape } from './realparts';

const f = (n: number) => (Number.isInteger(n) ? n.toFixed(1) : String(n));
/** how thick the tread is: it keeps its thickness, only the side behind it folds (m) */
const TREAD = 0.034;
/** how far a tyre without air sinks into itself with nothing on it (m) */
export const LIMP = 0.018;
/** where the cut is, from the axle (m) */
export const CUT = 0.338;

export class Slack {
  private u = {
    /** which way the ground is, in the wheel's frame (y, z), and how far it is pressed in there (m) */
    uFoot: { value: new THREE.Vector2(-1, 0) }, uSag: { value: 0 },
    /** the cut: its place (y, z), the side it is on (+1, -1), and how far it is there, 0..1 */
    uCut: { value: new THREE.Vector4(CUT, 0, 1, 0) },
    /** how much of its air is gone (the ring it was rubbed at stays), how many plugs are in it */
    uRub: { value: 0 }, uPlugs: { value: 0 },
  };
  /** m: a rubber of its own, with all its other looks on it already */
  constructor(readonly mat: THREE.MeshStandardMaterial, { R, half, rim }: TyreShape) {
    const before = mat.onBeforeCompile, key = mat.customProgramCacheKey();
    mat.onBeforeCompile = (sh, r) => {
      before.call(mat, sh, r);
      Object.assign(sh.uniforms, this.u);
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', `#include <common>
uniform vec2 uFoot;
uniform float uSag;
vec3 slack(vec3 p) {
  float r = length(p.yz);
  if (r < ${f(rim + 0.006)}) return p;
  vec2 d = p.yz / r;
  float c = max(dot(d, uFoot), 0.05), s = d.x * uFoot.y - d.y * uFoot.x;
  // how much of it the ground takes away here: all of it flat, and no edge where that begins
  float k = 0.004 + 0.3 * uSag, a = ${f(R)} - (${f(R)} - uSag) / c, h = max(k - abs(a), 0.0) / k, over = max(a, 0.0) + h * h * k * 0.25;
  float L = ${f(R - TREAD - rim)}, u = clamp((r - ${f(rim)}) / L, 0.0, 1.0);
  // the side is as long as it was: what it loses in height it stands out by. Lowest down it hangs over the most
  float out0 = 0.66 * (sqrt(over * L + 0.0009) - 0.03), f = sin(3.14159 * pow(u, 1.25)) + 0.22 * u * u;
  // and it does not fold evenly: creases run up from the foot, deepest at both ends of it
  float t = atan(s, dot(d, uFoot)), edge = smoothstep(0.0, 0.03, over);
  float fold = edge * (0.0045 * sin(t * 23.0 + 1.3 * p.x) + 0.003 * sin(t * 41.0 + 2.0)) * sin(3.14159 * u) * (0.35 + 0.65 * smoothstep(0.15, 0.6, abs(t)));
  float x = p.x + clamp(p.x * ${f(1.15 / half)}, -1.0, 1.0) * (out0 * f + fold);
  // (without air the tread's middle comes up off the ground a little)
  float up = over * u + 0.006 * edge * u * max(0.0, 1.0 - abs(p.x) * ${f(1.6 / half)});
  return vec3(x, d * (r - up));
}`)
        .replace('#include <beginnormal_vertex>', `#include <beginnormal_vertex>
vec3 bent = slack(position);
{
  vec3 a = normalize(cross(objectNormal, abs(objectNormal.x) < 0.8 ? vec3(1.0, 0.0, 0.0) : vec3(0.0, 1.0, 0.0))), b = cross(objectNormal, a);
  objectNormal = normalize(cross(slack(position + a * 0.003) - bent, slack(position + b * 0.003) - bent));
}`)
        .replace('#include <begin_vertex>', '#include <begin_vertex>\ntransformed = bent;')
        .replace('vB = (toBody * vec4(position, 1.0)).xyz; vBn = mat3(toBody) * normal;', 'vB = (toBody * vec4(bent, 1.0)).xyz; vBn = mat3(toBody) * objectNormal;');
      sh.fragmentShader = sh.fragmentShader
        .replace('void main() {', `uniform vec4 uCut;
uniform float uRub, uPlugs;
/** the torn rubber: how deep in the slit (0..1), how much of it is raw, how far it stands out (m) */
vec3 torn(vec3 p, out float cord, out float plug) {
  float r = length(p.yz), at = length(uCut.xy);
  // along the slit and across it: it runs slanting over the side
  vec2 e = uCut.xy / at, q = p.yz - uCut.xy, g = vec2(dot(q, vec2(-e.y, e.x)), dot(q, e));
  q = mat2(0.82, 0.57, -0.57, 0.82) * g;
  float n = texture2D(tNoise, g * 9.0 + 0.37).r - 0.5, m = texture2D(tNoise, g * 31.0).a - 0.5;
  float there = uCut.w * step(0.0, p.x * uCut.z), long2 = q.x / 0.024;
  float wide = 0.0042 * sqrt(max(0.0, 1.0 - long2 * long2)) * (1.0 - 0.45 * step(0.5, uPlugs)), d = abs(q.y + n * 0.006) - wide * (1.0 + 0.7 * m);
  float slit = there * smoothstep(0.0006, -0.0012, d) * step(abs(long2), 1.0);
  float lips = there * smoothstep(0.0075, 0.0005, d) * smoothstep(1.35, 0.85, abs(long2));
  // where the stone dragged over it before it went in
  float drag = there * smoothstep(0.03, 0.006, abs(q.y + 0.006 + n * 0.02)) * smoothstep(0.052, 0.0, abs(q.x + 0.012)) * smoothstep(-0.25, 0.2, texture2D(tNoise, vec2(q.x * 3.0, q.y * 34.0)).r - 0.5);
  // (a few torn threads of the cloth in the rubber, across it and each another length)
  float th = texture2D(tNoise, vec2(q.x * 21.0, 0.71)).a;
  cord = slit * smoothstep(0.56, 0.68, th) * smoothstep(0.75, 0.35, abs(q.y / 0.005 + (th - 0.62) * 9.0));
  // the plugs side by side in it, cut off short: each a sticky string bent double
  plug = 0.0;
  float knob = 0.0;
  for (int i = 0; i < 3; i++) {
    vec2 c = q - vec2((float(i) - 1.0) * 0.0135, float(i) * 0.0016 - 0.0016);
    float a = there * step(float(i) + 0.5, uPlugs), e = length(c * vec2(1.0, 0.82)) + m * 0.0022;
    plug = max(plug, a * smoothstep(0.0076, 0.0066, e));
    knob = max(knob, a * (1.0 - smoothstep(0.002, 0.0082, e)) - a * 0.6 * smoothstep(0.0011, 0.0003, abs(c.x + m * 0.003)) * smoothstep(0.0076, 0.0066, e));
  }
  slit *= 1.0 - plug; cord *= 1.0 - plug;
  return vec3(slit, max(lips * 0.75, drag * 0.7) * (1.0 - plug), 0.0022 * lips * (1.0 - slit) - 0.006 * slit + m * 0.0012 * drag + knob * 0.004);
}
void main() {`)
        .replace('#include <roughnessmap_fragment>', `float cord, plug, tr = length(vL.yz);
vec3 tear = torn(vL, cord, plug);
{
  // rubbed grey and dusty where it was driven on
  float n = texture2D(tNoise, vL.zy * 1.7 + 0.1).r, streak = texture2D(tNoise, vec2(tr * 22.0, atan(vL.z, vL.y) * 0.32)).a;
  float ring = uRub * smoothstep(${f(rim + 0.07)}, ${f(rim + 0.13)}, tr) * smoothstep(${f(R - 0.012)}, ${f(R - 0.04)}, tr) * (0.35 + 0.65 * smoothstep(0.35, 0.65, streak)) * (0.35 + 0.9 * n);
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.105, 0.098, 0.088), clamp(ring * 0.6, 0.0, 0.7));
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.082, 0.079, 0.075), tear.y);
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.002), tear.x);
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.3, 0.25, 0.18), cord * 0.6);
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.05, 0.026, 0.012), plug);
}
#include <roughnessmap_fragment>`)
        .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
{
  vec3 sx = dFdx(-vViewPosition), sy = dFdy(-vViewPosition), r1 = cross(sy, normal), r2 = cross(normal, sx);
  float det = dot(sx, r1) * faceDirection;
  normal = normalize(abs(det) * normal - sign(det) * (dFdx(tear.z) * r1 + dFdy(tear.z) * r2));
}`);
    };
    mat.customProgramCacheKey = () => `slack ${R} ${half} ${rim} ${key}`;
  }

  /** how it stands: the wheel turned by `spin` about its axle, pressed in by `sag` (m) from below */
  stand(spin: number, sag: number) { this.u.uFoot.value.set(-Math.cos(spin), Math.sin(spin)); this.u.uSag.value = Math.max(0, sag); }
  /** its cut at the angle a round the wheel (from y towards z), on that side; how torn and rubbed it is, 0..1 */
  cut(a: number, side: number, torn: number, rubbed: number) { this.u.uCut.value.set(Math.cos(a) * CUT, Math.sin(a) * CUT, side, torn); this.u.uRub.value = rubbed; }
  set plugs(n: number) { this.u.uPlugs.value = n; }
}
