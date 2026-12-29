// What the rider's clothes are made of: one picture with the jacket, a sleeve and a trouser leg laid out flat, and one with
// their folds. A touring jacket: charcoal, a faded red-brown yoke, black patches where one falls on it, a zip under a flap,
// pockets, thin strips that shine back; trousers with knee pads and pockets; boots with buckles.
import * as THREE from 'three';
import { noiseAt } from './noisetex';

const { smoothstep, clamp } = THREE.MathUtils;

/** a piece in the picture: its corner and its size (0..1), how far along the body it reaches (t, rider.ts), and its real size (m) */
interface Piece { x: number; y: number; w: number; h: number; from: number; to: number; round: number; long: number }
const S = 1024, piece = (x: number, y: number, w: number, h: number, from: number, to: number, round: number, long: number): Piece => ({ x: x / S, y: y / S, w: w / S, h: h / S, from, to, round, long });
export const TORSO = piece(4, 4, 1016, 412, -0.24, 1.16, 0.98, 0.7), ARM = piece(4, 448, 428, 572, -0.26, 2, 0.4, 0.63), LEG = piece(444, 448, 576, 572, -0.12, 2.04, 0.5, 0.94);
/** where the picture is plain white: for the boots and the gloves, which have their own colours */
export const PLAIN: [number, number] = [0.5, 432 / S];

/** where a point of a piece lies in the picture. a: round it (0 its left side, 0.25 behind, 0.5 its right side, 0.75 in front) */
export const laid = (p: Piece, a: number, t: number): [number, number] => [p.x + p.w * a, p.y + p.h * clamp((p.to - t) / (p.to - p.from), 0, 1)];

const CHARCOAL = '#2b2f32', YOKE = '#7c3b23', BLACK = '#191a1c', SEAM = 'rgba(8,8,9,.75)', STITCH = 'rgba(190,186,172,.13)', SHINE = '#a9aca8', KHAKI = '#4d4739', KNEE = '#24221e', BOOT = '#211c17', SCARF = '#5a5c50';

function picture() {
  const cv = document.createElement('canvas');
  cv.width = cv.height = S;
  const c = cv.getContext('2d')!;
  c.fillStyle = '#fff'; c.fillRect(0, 0, S, S);
  c.save();
  /** draw on a piece: a round it, t along it */
  const on = (p: Piece) => {
    // (nothing of it reaches into its neighbour, but its cloth goes on a little over the edge)
    c.restore(); c.save(); c.beginPath(); c.rect(p.x * S - 5, p.y * S, p.w * S + 10, p.h * S); c.clip();
    const X = (a: number) => (p.x + p.w * a) * S, Y = (t: number) => (p.y + p.h * ((p.to - t) / (p.to - p.from))) * S;
    const line = (q: [number, number][], color: string, wide: number, close = false) => { c.strokeStyle = color; c.lineWidth = wide; c.lineJoin = 'round'; c.beginPath(); q.forEach(([a, t], i) => (i ? c.lineTo(X(a), Y(t)) : c.moveTo(X(a), Y(t)))); if (close) c.closePath(); c.stroke(); };
    const area = (q: [number, number][], color: string) => { c.fillStyle = color; c.beginPath(); q.forEach(([a, t], i) => (i ? c.lineTo(X(a), Y(t)) : c.moveTo(X(a), Y(t)))); c.closePath(); c.fill(); };
    const band = (t0: number, t1: number, color: string, a0 = -0.02, a1 = 1.02) => area([[a0, t0], [a1, t0], [a1, t1], [a0, t1]], color);
    /** a seam: a dark line, and the thread beside it */
    const seam = (q: [number, number][], close = false) => { line(q, SEAM, 3, close); const k = 0.0045; c.setLineDash([4, 3]); line(q.map(([a, t]): [number, number] => [a + k, t - k * 1.6]), STITCH, 1.2, close); c.setLineDash([]); };
    /** a pocket with its flap */
    const pocket = (a: number, t: number, w: number, h: number) => {
      c.fillStyle = 'rgba(255,255,255,.05)'; area([[a - w, t], [a + w, t], [a + w, t - h], [a - w, t - h]], 'rgba(255,255,255,.045)');
      seam([[a - w, t], [a + w, t], [a + w, t - h], [a - w, t - h]], true);
      area([[a - w * 1.05, t + 0.012], [a + w * 1.05, t + 0.012], [a + w * 1.05, t - h * 0.3], [a, t - h * 0.38], [a - w * 1.05, t - h * 0.3]], 'rgba(0,0,0,.22)');
      line([[a - w * 1.05, t - h * 0.3], [a, t - h * 0.38], [a + w * 1.05, t - h * 0.3]], SEAM, 3.5);
      line([[a - w * 1.05, t + 0.012], [a + w * 1.05, t + 0.012]], 'rgba(255,255,255,.1)', 2);
    };
    const zip = (q: [number, number][]) => { line(q, '#0c0c0d', 7); c.setLineDash([2, 2]); line(q, '#6c6e6f', 2.4); c.setLineDash([]); };
    return { line, area, band, seam, pocket, zip };
  };

  // --- the jacket
  {
    const { line, area, band, seam, pocket, zip } = on(TORSO);
    band(-0.24, 0.02, KHAKI); band(0.02, 1.06, CHARCOAL); band(1.06, 1.16, SCARF);
    // the yoke comes down in a point before the arms, in front and behind
    const edge = (m: number): [number, number][] => [[m - 0.25, 0.7], [m - 0.13, 0.57], [m, 0.6], [m + 0.13, 0.57], [m + 0.25, 0.7]];
    for (const m of [0.25, 0.75]) {
      area([...edge(m), [m + 0.25, 1.01], [m - 0.25, 1.01]], YOKE);
      line(edge(m).map(([a, t]): [number, number] => [a, t - 0.012]), SHINE, 5); seam(edge(m));
    }
    // black over the shoulders, and the collar
    for (const s of [0, 0.5, 1]) { area([[s - 0.075, 1.02], [s - 0.095, 0.86], [s + 0.095, 0.86], [s + 0.075, 1.02]], BLACK); seam([[s - 0.075, 1.02], [s - 0.095, 0.86], [s + 0.095, 0.86], [s + 0.075, 1.02]]); }
    band(1.0, 1.065, BLACK); seam([[0, 1.0], [1, 1.0]]); line([[0, 1.062], [1, 1.062]], '#3c3f41', 4);
    // in front: the zip under its flap, pockets on the chest and at the hem
    area([[0.735, 0.04], [0.768, 0.04], [0.768, 1.05], [0.735, 1.05]], '#232629'); seam([[0.768, 0.04], [0.768, 1.05]]); zip([[0.741, 0.04], [0.741, 1.05]]);
    for (const s of [-1, 1]) { pocket(0.752 + s * 0.1, 0.8, 0.052, 0.17); pocket(0.752 + s * 0.12, 0.34, 0.075, 0.23); }
    // behind: a vent with two zips, a strip that shines, a seam down each side
    for (const s of [-1, 1]) zip([[0.25 + s * 0.05, 0.93], [0.25 + s * 0.085, 0.66]]);
    seam([[0.16, 0.6], [0.175, 0.3], [0.165, 0.03]]); seam([[0.34, 0.6], [0.325, 0.3], [0.335, 0.03]]);
    line([[0.19, 0.42], [0.31, 0.42]], SHINE, 7);
    seam([[0.003, 0.7], [0.003, 0.03]]); seam([[0.5, 0.7], [0.5, 0.03]]);
    // the straps that pull it tight at the waist, and the hem
    for (const s of [0.005, 0.5, 0.995]) { area([[s - 0.05, 0.25], [s + 0.05, 0.25], [s + 0.05, 0.205], [s - 0.05, 0.205]], BLACK); area([[s - 0.012, 0.262], [s + 0.012, 0.262], [s + 0.012, 0.193], [s - 0.012, 0.193]], '#55585a'); }
    seam([[0, 0.055], [1, 0.055]]);
    // the trousers' belt
    band(-0.03, 0.018, '#2a261f');
  }
  // --- a sleeve
  {
    const { line, area, band, seam, zip } = on(ARM);
    band(-0.26, 2, CHARCOAL); band(-0.26, 0.42, YOKE);
    band(-0.26, 0.06, BLACK); seam([[0, 0.06], [0.25, 0.1], [0.5, 0.06], [0.75, 0.02], [1, 0.06]]);
    line([[0, 0.405], [1, 0.405]], SHINE, 6); seam([[0, 0.425], [1, 0.425]]);
    for (const a of [0.002, 0.5, 0.998]) seam([[a, 0.42], [a, 1.8]]);
    // the pad on the elbow, sewn on in three fields
    area([[0.08, 0.8], [0.42, 0.8], [0.44, 1.0], [0.4, 1.24], [0.1, 1.24], [0.06, 1.0]], BLACK); seam([[0.08, 0.8], [0.42, 0.8], [0.44, 1.0], [0.4, 1.24], [0.1, 1.24], [0.06, 1.0]], true);
    line([[0.075, 0.94], [0.43, 0.94]], SEAM, 3); line([[0.07, 1.09], [0.425, 1.09]], SEAM, 3);
    zip([[0.75, 1.3], [0.72, 1.74]]);
    band(1.75, 2, BLACK); area([[0.3, 1.77], [0.62, 1.77], [0.62, 1.83], [0.3, 1.83]], '#323538'); seam([[0, 1.75], [1, 1.75]]);
  }
  // --- a trouser leg, and the shaft of the boot
  {
    const { line, area, band, seam, pocket } = on(LEG);
    band(-0.12, 1.43, KHAKI); band(1.43, 2.04, BOOT);
    for (const a of [0.002, 0.5, 0.998]) seam([[a, -0.1], [a, 1.43]]);
    for (const a of [0.02, 0.5, 0.98]) pocket(a, 0.42, 0.09, 0.27);
    const pad: [number, number][] = [[0.6, 0.76], [0.9, 0.76], [0.92, 1.0], [0.87, 1.24], [0.63, 1.24], [0.58, 1.0]];
    area(pad, KNEE); seam(pad, true); line([[0.59, 0.92], [0.91, 0.92]], SEAM, 3); line([[0.59, 1.08], [0.91, 1.08]], SEAM, 3);
    line([[0.08, 1.33], [0.42, 1.33]], SHINE, 6);
    line([[0, 1.425], [1, 1.425]], SEAM, 6);
    // three straps over the boot, each with its buckle
    for (const t of [1.54, 1.67, 1.8]) { band(t - 0.022, t + 0.022, '#15120f', 0.45, 1); line([[0.45, t + 0.024], [1, t + 0.024]], 'rgba(255,255,255,.09)', 1.6); for (const a of [0.53, 0.97]) { area([[a - 0.024, t - 0.026], [a + 0.024, t - 0.026], [a + 0.024, t + 0.026], [a - 0.024, t + 0.026]], '#4c4d4d'); area([[a - 0.014, t - 0.012], [a + 0.014, t - 0.012], [a + 0.014, t + 0.012], [a - 0.014, t + 0.012]], '#1b1917'); } }
    seam([[0.25, 1.44], [0.25, 2.02]]);
  }
  c.restore();
  return { cv, c };
}

/** how far the cloth stands out there (m): creases that run round a limb where it bends, and slack ones between */
function folds(p: Piece, a: number, t: number) {
  const crease = (n: number) => { const q = 1 - Math.abs(2 * n - 1); return q * q; };
  const v = ((t - p.from) / (p.to - p.from)) * p.long;
  let k: number;
  if (p === TORSO) k = 0.3 + 0.9 * smoothstep(t, 0.6, 0.4) * smoothstep(t, 0.0, 0.1);
  else {
    const joint = Math.exp(-(((t - 1) / 0.38) ** 2)), pad = p === LEG ? 0.75 : 0.25, over = smoothstep(Math.abs(((a - pad + 1.5) % 1) - 0.5), 0.2, 0.1) * smoothstep(Math.abs(t - 1), 0.27, 0.2);
    k = (0.45 + 0.8 * joint) * (1 - 0.85 * over) * (p === LEG ? smoothstep(t, 1.46, 1.42) + 0.12 : 1 - 0.7 * smoothstep(t, 1.7, 1.8));
  }
  const n = crease(noiseAt(0, a + 0.13, v * 2.6 + 0.12 * Math.sin(a * 2 * Math.PI))), m = crease(noiseAt(3, 2 * a + 0.4, v * 4.7 + 0.35 * Math.sin(a * 2 * Math.PI + 1))), s = noiseAt(0, a * 3 + 0.7, v * 6.1);
  return k * (0.011 * n + 0.0065 * m + 0.003 * s);
}

let made: { map: THREE.Texture; normalMap: THREE.Texture } | null = null;
export function clothes() {
  if (made) return made;
  const { cv, c } = picture(), N = 512, H = new Float32Array(N * N), nor = new Uint8Array(N * N * 4), dark = new Uint8ClampedArray(N * N * 4);
  const pieces = [TORSO, ARM, LEG];
  nor.fill(255); dark.fill(255);
  for (let i = 0; i < N * N; i++) nor[i * 4] = nor[i * 4 + 1] = 128;
  let seed = 7;
  for (const p of pieces) {
    const x0 = Math.floor(p.x * N) - 3, x1 = Math.ceil((p.x + p.w) * N) + 3, y0 = Math.floor(p.y * N) - 1, y1 = Math.ceil((p.y + p.h) * N) + 1, inside = (x: number, y: number) => x >= 0 && y >= 0 && x < N && y < N;
    for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) if (inside(x, y)) H[y * N + x] = folds(p, ((x + 0.5) / N - p.x) / p.w, p.to - (((y + 0.5) / N - p.y) / p.h) * (p.to - p.from));
    // (how big one point of the picture is on the body)
    const du = p.round / (p.w * N), dv = p.long / (p.h * N);
    for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) if (inside(x, y)) {
      const at = (X: number, Y: number) => H[clamp(Y, Math.max(0, y0), Math.min(N, y1) - 1) * N + clamp(X, Math.max(0, x0), Math.min(N, x1) - 1)];
      const sx = -(at(x + 1, y) - at(x - 1, y)) / (2 * du), sy = -(at(x, y + 1) - at(x, y - 1)) / (2 * dv), l = 1 / Math.sqrt(sx * sx + sy * sy + 1), i = (y * N + x) * 4;
      nor[i] = Math.round((sx * l * 0.5 + 0.5) * 255); nor[i + 1] = Math.round((sy * l * 0.5 + 0.5) * 255); nor[i + 2] = Math.round((l * 0.5 + 0.5) * 255);
      // (it is darker down between the folds, worn pale on their backs, and woven)
      seed = (Math.imul(seed, 1664525) + 1013904223) | 0;
      const k = 255 * clamp(0.78 + 14 * at(x, y) + (((seed >>> 16) & 255) / 255 - 0.5) * 0.1, 0, 1);
      dark[i] = dark[i + 1] = dark[i + 2] = k;
    }
  }
  const shade = document.createElement('canvas');
  shade.width = shade.height = N;
  const s = shade.getContext('2d')!, im = s.createImageData(N, N);
  im.data.set(dark);
  s.putImageData(im, 0, 0);
  c.globalCompositeOperation = 'multiply';
  c.drawImage(shade, 0, 0, S, S);
  c.globalCompositeOperation = 'source-over';
  const map = new THREE.CanvasTexture(cv);
  map.colorSpace = THREE.SRGBColorSpace; map.flipY = false; map.anisotropy = 8;
  const normalMap = new THREE.DataTexture(nor, N, N, THREE.RGBAFormat);
  normalMap.magFilter = THREE.LinearFilter; normalMap.minFilter = THREE.LinearMipmapLinearFilter; normalMap.generateMipmaps = true; normalMap.anisotropy = 4; normalMap.needsUpdate = true;
  return (made = { map, normalMap });
}
