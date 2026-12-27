import * as THREE from 'three';
import { atTimes, inGrey } from './daytime';
import { PASS_WIND, uDryHalf, uDryMid, uJeep, uPassTime } from './passair';
import type { Flags } from './kit';

// Light snow falling over Chang La. It comes in flurries: a thin one now and then on a fair day, a thick one when the
// day is grey. The flakes hang in the world, in two boxes that go along with the camera and wrap round (a small one
// for the near flakes, a wide one for the rest), so you drive through them. None falls inside the jeep.

/** how thick it falls over the pass, 0..1: at a time (s), on a day this grey (0..1) */
export function flurry(t: number, grey = 0) {
  const wave = 0.5 + 0.5 * Math.sin(t * 0.045 + 1.3 * Math.sin(t * 0.019) + 0.6);
  return Math.min(1, 0.25 + 0.4 * wave + 0.5 * grey);
}

export function buildSnowfall(low: boolean, lamp: Flags['uniforms']) {
  const n = low ? 1600 : 3400, seed = new Float32Array(n * 4), rank = new Float32Array(n);
  let s = 5; const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < n; i++) { for (let k = 0; k < 4; k++) seed[i * 4 + k] = rnd(); rank[i] = i / n; }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3));
  geo.setAttribute('aSeed', new THREE.BufferAttribute(seed, 4));
  geo.setAttribute('aRank', new THREE.BufferAttribute(rank, 1));
  const lit = new THREE.Color(1.0, 0.99, 0.97), shade = new THREE.Color(0xb4c4e8).multiplyScalar(0.72);
  atTimes(lit, [0xffdfba, 0.9], [0xffb890, 0.45], [0x8090c8, 0.15], [0xa8b4d8, 0.1]);
  atTimes(shade, [0xa8b4e0, 0.46], [0x9ca4d8, 0.22], [0x8090c8, 0.15], [0x8090c8, 0.07]);
  inGrey(shade, 0xd4d8e0, 0.86);
  const u = {
    ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog), uTime: uPassTime, uCam: { value: new THREE.Vector3() }, uMuch: { value: 0 }, uH: { value: 1 },
    uLit: { value: lit }, uShade: { value: shade }, uWind: { value: PASS_WIND }, uJeep, uDryMid, uDryHalf, uHead: lamp.uHead, uHeadTo: lamp.uHeadTo,
  };
  const points = new THREE.Points(geo, new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, fog: true, uniforms: u,
    vertexShader: /* glsl */ `
      attribute vec4 aSeed;
      attribute float aRank;
      uniform float uTime, uMuch, uH;
      uniform vec3 uCam;
      uniform vec2 uWind;
      uniform mat4 uJeep; // (from the world to the jeep)
      uniform vec3 uDryMid, uDryHalf;
      uniform vec4 uHead, uHeadTo;
      varying float vA, vLamp;
      #include <fog_pars_vertex>
      void main() {
        float small = step(aSeed.w, 0.4);
        vec3 box = mix(vec3(58.0, 24.0, 58.0), vec3(19.0, 11.0, 19.0), small);
        // each at its own pace, rocking as it comes down, on the wind
        float own = fract(aSeed.w * 17.0), k = uTime + aSeed.x * 60.0;
        vec3 p = aSeed.xyz * box + vec3(uWind.x * (0.3 + 0.22 * own), -(0.95 + 0.8 * own), uWind.y * (0.3 + 0.22 * own)) * uTime;
        p += vec3(sin(k * 1.4), 0.25 * sin(k * 2.3), cos(k * 1.1)) * (0.18 + 0.3 * aSeed.y);
        vec3 low = uCam - vec3(0.5, 0.32, 0.5) * box; // (more of the box above the eye than under it)
        vec3 q = mod(p - low, box);
        vec3 w = low + q;
        vec4 mvPosition = viewMatrix * vec4(w, 1.0);
        gl_Position = projectionMatrix * mvPosition;
        float far = -mvPosition.z, px = (0.028 + 0.034 * own) * uH / max(far, 0.4);
        vec3 e = min(q, box - q) / box; // (none comes or goes in sight at the box's sides)
        vA = clamp((uMuch - aRank) * 14.0, 0.0, 1.0) * smoothstep(0.0, 0.12, min(e.x, min(e.y, e.z))) * smoothstep(1.2, 3.2, far) * clamp(px / 1.7, 0.12, 1.0);
        vec3 j = abs((uJeep * vec4(w, 1.0)).xyz - uDryMid);
        if (vA < 0.02 || (j.x < uDryHalf.x && j.y < uDryHalf.y && j.z < uDryHalf.z)) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); }
        // the jeep's lamps light them up at night
        vec3 to = w - uHead.xyz;
        float d2 = dot(to, to);
        vLamp = uHead.w * 0.2 / max(d2, 6.0) * smoothstep(uHeadTo.w, min(uHeadTo.w + 0.07, 1.0), dot(to, uHeadTo.xyz) / sqrt(d2));
        gl_PointSize = clamp(px, 1.7, 11.0);
        #include <fog_vertex>
      }`,
    fragmentShader: /* glsl */ `
      uniform vec3 uLit, uShade;
      varying float vA, vLamp;
      #include <fog_pars_fragment>
      void main() {
        float a = vA * smoothstep(0.5, 0.12, length(gl_PointCoord - 0.5));
        if (a < 0.01) discard;
        gl_FragColor = vec4(mix(uShade, uLit, ridgeSun(fogWorld()) * cloudSun(fogWorld())) + min(vLamp, 1.6) * vec3(1.0, 0.9, 0.72), a * 0.9);
        #include <colorspace_fragment>
        #include <fog_fragment>
      }`,
  }));
  points.frustumCulled = false;
  points.visible = false;
  return {
    points,
    /** much: how thick it falls here, 0..1 */
    update(camera: THREE.PerspectiveCamera, much: number, viewH: number) {
      points.visible = much > 0.01;
      if (!points.visible) return;
      geo.setDrawRange(0, Math.ceil(Math.min(1, much) * n));
      u.uMuch.value = much;
      u.uCam.value.copy(camera.position);
      u.uH.value = viewH / (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2));
    },
  };
}
