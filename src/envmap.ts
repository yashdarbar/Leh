// A small sky for the jeep's paint, glass and chrome to reflect: deep blue overhead, pale haze at the horizon,
// a band of brown ranges with snow on top, warm valley floor below, and the sun. Baked once into a PMREM.
import * as THREE from 'three';

export function bakeEnvironment(renderer: THREE.WebGLRenderer, sun: THREE.Vector3, evening = false) {
  const scene = new THREE.Scene();
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: { uSun: { value: sun.clone().normalize() }, uEve: { value: evening ? 1 : 0 } },
    vertexShader: /* glsl */ `
      varying vec3 vDir;
      void main() { vDir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: /* glsl */ `
      uniform vec3 uSun;
      uniform float uEve;
      varying vec3 vDir;
      float h1(float x) { return fract(sin(x * 127.1) * 43758.5453); }
      float n1(float x) { float i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f); return mix(h1(i), h1(i + 1.0), f); }
      void main() {
        vec3 d = normalize(vDir);
        float az = atan(d.z, d.x);
        vec3 zen = vec3(0.10, 0.24, 0.62), hor = vec3(0.70, 0.78, 0.86);
        float toSun = 0.5 + 0.5 * dot(normalize(d.xz + 1e-4), normalize(uSun.xz));
        hor = mix(hor, mix(vec3(0.42, 0.34, 0.46), vec3(1.7, 0.72, 0.28), toSun * toSun), uEve);
        zen = mix(zen, vec3(0.08, 0.13, 0.34), uEve);
        vec3 col = mix(hor, zen, pow(clamp(d.y, 0.0, 1.0), 0.55));
        // the ranges: a ridge line round the horizon, snow above a line, brown rock below
        float ridge = 0.05 + 0.09 * n1(az * 3.0) + 0.05 * n1(az * 9.0 + 3.0) + 0.015 * n1(az * 31.0);
        if (d.y < ridge) {
          float snow = smoothstep(ridge - 0.035, ridge - 0.01, d.y) * step(0.11, ridge);
          vec3 rock = mix(vec3(0.36, 0.29, 0.24), vec3(0.50, 0.42, 0.34), n1(az * 14.0));
          col = mix(rock, vec3(0.92, 0.93, 0.95), snow);
          // the side facing the sun is lit
          col *= 0.75 + 0.5 * max(0.0, dot(normalize(vec3(d.x, 0.0, d.z)), normalize(vec3(uSun.x, 0.0, uSun.z))));
        }
        col = mix(col, col * vec3(0.62, 0.45, 0.42), uEve * step(d.y, ridge));
        if (d.y < 0.0) col = mix(vec3(1.0), vec3(0.5, 0.4, 0.4), uEve) * mix(vec3(0.55, 0.45, 0.34), vec3(0.32, 0.27, 0.22), smoothstep(0.0, -0.5, d.y));
        float s = dot(d, uSun);
        col += mix(vec3(1.0, 0.95, 0.85), vec3(1.0, 0.55, 0.25), uEve) * (smoothstep(0.9993, 0.9997, s) * 60.0 + pow(max(s, 0.0), 64.0) * 1.5);
        gl_FragColor = vec4(col, 1.0);
      }`,
  });
  scene.add(new THREE.Mesh(new THREE.SphereGeometry(10, 48, 24), mat));
  const pm = new THREE.PMREMGenerator(renderer);
  const rt = pm.fromScene(scene, 0, 0.1, 50);
  pm.dispose();
  mat.dispose();
  return rt.texture;
}
