import * as THREE from 'three';
import { NIGHT_SPOTS, NIGHT_LATE } from './kit';
import { mulberry32 } from './noise';

// The lights people put on at night: about half the windows lit (warm bulbs, a few cooler tubes, some dim) and a
// bulb over some doors. (The Spangmik tents glow from inside: lakecamp.ts.) All of it is unlit HDR colour, bright enough for the
// bloom to round it into a glow, and fogged like everything else, so far villages are a scatter of points in the
// dark valley. Drawn only at night; nothing here casts light on the ground (the headlamps are the one real light).

export function buildNightLights() {
  const group = new THREE.Group();
  const on = { value: 0 };
  const first = mulberry32(4242), later = mulberry32(4243);

  // --- window panes -----------------------------------------------------------------------------
  const P = NIGHT_SPOTS.panes;
  const pos: number[] = [], col: number[] = [], idx: number[] = [];
  const warm = [new THREE.Color(1.0, 0.6, 0.28), new THREE.Color(1.0, 0.7, 0.38), new THREE.Color(1.0, 0.52, 0.22)];
  const cool = new THREE.Color(0.85, 0.92, 1.0);
  const c = new THREE.Color();
  for (let i = 0; i < P.length; i += 5) {
    const rnd = i < NIGHT_LATE.panes ? first : later;
    if (rnd() > 0.55) continue;
    const [x, y, z, nx, nz] = P.slice(i, i + 5);
    const r = rnd();
    c.copy(r < 0.12 ? cool : warm[Math.floor(rnd() * warm.length)]).multiplyScalar(r < 0.25 ? 1.2 + rnd() * 1.5 : 4 + rnd() * 4);
    const tx = nz, tz = -nx, hw = 0.36, hh = 0.42;
    const b = pos.length / 3;
    for (const [u, v] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
      pos.push(x + tx * hw * u, y + hh * v, z + tz * hw * u);
      col.push(c.r, c.g, c.b);
    }
    idx.push(b, b + 1, b + 2, b, b + 2, b + 3);
  }
  // the glass of the lanterns beside the trail and on the tents' porches: a pane on each side
  const N = NIGHT_SPOTS.lanterns, wick = mulberry32(4244);
  for (let i = 0; i < N.length; i += 4) for (let k = 0; k < 4; k++) {
    const a = N[i + 3] + (k * Math.PI) / 2, nx = Math.sin(a) * 0.069, nz = Math.cos(a) * 0.069, b = pos.length / 3;
    for (const [u, v] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { pos.push(N[i] + nx + nz * u, N[i + 1] + 0.085 * v, N[i + 2] + nz - nx * u); const e = v < 0 ? 4.2 : 2.4; col.push(e, e * 0.6, e * 0.24); }
    idx.push(b, b + 1, b + 2, b, b + 2, b + 3);
  }
  if (pos.length) {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    geo.setIndex(idx);
    geo.computeBoundingSphere();
    const mat = new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide, fog: true });
    mat.onBeforeCompile = (sh) => {
      sh.uniforms.uOn = on;
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', '#include <common>\nuniform float uOn;')
        .replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb *= uOn;');
    };
    const mesh = new THREE.Mesh(geo, mat);
    mesh.matrixAutoUpdate = false;
    group.add(mesh);
  }

  // --- bulbs over doors ---------------------------------------------------
  const gp: number[] = [], gc: number[] = [], gs: number[] = [];
  const B = NIGHT_SPOTS.porch;
  for (let i = 0; i < B.length; i += 3) {
    const rnd = i < NIGHT_LATE.porch ? first : later;
    gp.push(B[i], B[i + 1], B[i + 2]);
    const k = 6 + rnd() * 5;
    if (rnd() < 0.3) gc.push(0.8 * k, 0.9 * k, 1.0 * k); else gc.push(1.0 * k, 0.66 * k, 0.34 * k);
    gs.push(0.9);
  }
  // the lanterns beside the trail and on the porches: all of them warm, and soft, round their glass (a size below 0 says so)
  for (let i = 0; i < N.length; i += 4) { const k = 1 + wick() * 0.35; gp.push(N[i], N[i + 1], N[i + 2]); gc.push(1.0 * k, 0.56 * k, 0.22 * k); gs.push(-1.15); }
  if (gp.length) {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(gp, 3));
    geo.setAttribute('aCol', new THREE.Float32BufferAttribute(gc, 3));
    geo.setAttribute('aSize', new THREE.Float32BufferAttribute(gs, 1));
    geo.computeBoundingSphere();
    const mat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      uniforms: { uScale: { value: 1 }, uOn: on },
      vertexShader: /* glsl */ `
        attribute vec3 aCol;
        attribute float aSize;
        uniform float uScale;
        varying vec3 vCol;
        varying float vSoft;
        void main() {
          vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
          vSoft = step(aSize, 0.0);
          mvPosition.xyz *= 1.0 - vSoft * 0.25 / max(length(mvPosition.xyz), 1.0); // (in front of its glass)
          gl_Position = projectionMatrix * mvPosition;
          // never under two pixels across, so a far village stays a field of points instead of flickering away
          float px = abs(aSize) * uScale / -mvPosition.z;
          // (added light: the air between dims it toward black, not toward the haze's colour)
          vCol = aCol * min(1.0, px / 2.0) * min(1.0, px / 2.0) * exp(-0.00035 * -mvPosition.z);
          gl_PointSize = max(px, 2.0);
        }`,
      fragmentShader: /* glsl */ `
        uniform float uOn;
        varying vec3 vCol;
        varying float vSoft;
        void main() {
          vec2 q = gl_PointCoord * 2.0 - 1.0;
          float r2 = dot(q, q);
          if (r2 > 1.0) discard;
          gl_FragColor = vec4(vCol * uOn * mix(exp(-r2 * 7.0) + 0.25 * exp(-r2 * 2.0), (exp(-r2 * 14.0) + 0.3 * exp(-r2 * 3.0)) * (1.0 - r2) * (1.0 - r2), vSoft), 1.0);
        }`,
    });
    const pts = new THREE.Points(geo, mat);
    pts.matrixAutoUpdate = false;
    pts.frustumCulled = false;
    group.add(pts);
    group.userData.points = mat;
  }

  // --- and the light of the lanterns on the ground ---------------------------------------------------
  const Q = NIGHT_SPOTS.pools;
  if (Q.length) {
    const geo = new THREE.BufferGeometry(), all = new THREE.InterleavedBuffer(new Float32Array(Q), 4);
    geo.setAttribute('position', new THREE.InterleavedBufferAttribute(all, 3, 0));
    geo.setAttribute('aLit', new THREE.InterleavedBufferAttribute(all, 1, 3));
    const pools = new THREE.Mesh(geo, new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4, uniforms: { uOn: on },
      vertexShader: 'attribute float aLit; varying float vLit; void main() { vec4 v = modelViewMatrix * vec4(position, 1.0); vLit = aLit * exp(-0.0012 * -v.z); gl_Position = projectionMatrix * v; }',
      fragmentShader: 'uniform float uOn; varying float vLit; void main() { gl_FragColor = vec4(vec3(1.0, 0.55, 0.22) * vLit * uOn * 0.55, 1.0); }',
    }));
    pools.matrixAutoUpdate = false;
    group.add(pools);
  }

  group.visible = false;
  return {
    group,
    /** k: how far into the night; viewH: the drawing height in pixels, and the camera's vertical fov */
    update(k: number, viewH: number, fovDeg: number) {
      // the lights come on as the dusk deepens
      on.value = THREE.MathUtils.smoothstep(k, 0.35, 0.8);
      group.visible = on.value > 0.002;
      const m = group.userData.points as THREE.ShaderMaterial | undefined;
      if (m) m.uniforms.uScale.value = viewH / (2 * Math.tan(THREE.MathUtils.degToRad(fovDeg) / 2));
    },
  };
}
