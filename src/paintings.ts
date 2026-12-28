// The paintings in the temples, all on one sheet that is painted once, when you come near: the walls (rows of Buddhas, the
// fierce protectors on black, the masters in their clouds), the cloth paintings that hang from the rafters (thangka), the
// ornament on beams and brackets, rugs, brocade, the drum. They are painted here in the way of the old ones, not copied
// from any: the same figures, the same colours (red, blue, green, white, gold), not a picture of a certain wall.
import * as THREE from 'three';
import { mulberry32 } from './noise';

/** where each lies on the sheet, in 2048ths: x, y, width, height */
const ON = {
  buddhas: [0, 0, 1024, 512], fierce: [1024, 0, 1024, 512], masters: [0, 512, 1024, 512], arhats: [1024, 512, 1024, 512],
  thousand: [0, 1024, 512, 512], great: [512, 1024, 512, 768], thangka0: [1024, 1024, 256, 384], thangka1: [1280, 1024, 256, 384], thangka2: [1536, 1024, 256, 384], thangka3: [1792, 1024, 256, 384],
  rug0: [0, 1536, 512, 256], rug1: [0, 1792, 512, 256], beam: [1024, 1408, 1024, 128], bracket: [1024, 1536, 512, 256], halo: [1536, 1536, 512, 512],
  drum: [1024, 1792, 256, 256], silk: [1280, 1792, 256, 256], patch: [512, 1792, 512, 256],
} as const;
export type Picture = keyof typeof ON;
/** its corners on the sheet: left, bottom, right, top (0..1) */
export const spot = (p: Picture): [number, number, number, number] => { const [x, y, w, h] = ON[p], e = 3; return [(x + e) / 2048, 1 - (y + h - e) / 2048, (x + w - e) / 2048, 1 - (y + e) / 2048]; };

const GOLD = '#d9a441', INK = '#23150f', RED = '#a32a1e', BLUE = '#27509a', DEEP = '#152a5c', GREEN = '#2f7a54', WHITE = '#efe5cf', ORANGE = '#d2702a', PINK = '#d99a8a', YELLOW = '#e0b84a';
type C = CanvasRenderingContext2D;
const TAU = Math.PI * 2;

const oval = (c: C, x: number, y: number, rx: number, ry: number, fill?: string, line?: string, w = 1) => { c.beginPath(); c.ellipse(x, y, rx, ry, 0, 0, TAU); if (fill) { c.fillStyle = fill; c.fill(); } if (line) { c.strokeStyle = line; c.lineWidth = w; c.stroke(); } };
const shape = (c: C, p: number[], fill: string, line?: string, w = 1) => { // (a round shape through its corners)
  const n = p.length / 2, X = (i: number) => p[((i + n) % n) * 2], Y = (i: number) => p[((i + n) % n) * 2 + 1];
  c.beginPath(); c.moveTo((X(0) + X(1)) / 2, (Y(0) + Y(1)) / 2);
  for (let i = 1; i <= n; i++) c.quadraticCurveTo(X(i), Y(i), (X(i) + X(i + 1)) / 2, (Y(i) + Y(i + 1)) / 2);
  c.closePath(); c.fillStyle = fill; c.fill();
  if (line) { c.strokeStyle = line; c.lineWidth = w; c.stroke(); }
};
/** a curled cloud */
const cloud = (c: C, x: number, y: number, s: number, col: string, flip = 1) => {
  for (const [dx, dy, r] of [[-1.1, 0.1, 0.5], [0.5, 0.15, 0.55], [-0.4, -0.3, 0.6], [1.2, 0.25, 0.36], [0.1, 0.3, 0.5]]) { oval(c, x + dx * s * flip, y + dy * s, r * s, r * s * 0.8, col, WHITE, s * 0.07); c.beginPath(); c.arc(x + dx * s * flip, y + dy * s, r * s * 0.45, 0.6, 4.6); c.strokeStyle = WHITE; c.lineWidth = s * 0.06; c.stroke(); }
};
const flower = (c: C, x: number, y: number, r: number, col: string) => { for (let k = 0; k < 6; k++) oval(c, x + Math.cos((k / 6) * TAU) * r * 0.6, y + Math.sin((k / 6) * TAU) * r * 0.6, r * 0.42, r * 0.42, col); oval(c, x, y, r * 0.32, r * 0.32, GOLD); };

interface Look { skin?: string; robe?: string; under?: string; halo?: string; ring?: string; hat?: string; crown?: boolean; fierce?: boolean; arms?: 0 | 1 | 2; seat?: string }
/** Somebody on a lotus, before a round light. x: the middle, y: the foot of the lotus, s: how high it all is */
function seated(c: C, x: number, y: number, s: number, q: Look) {
  const { skin = GOLD, robe = RED, under = ORANGE, halo = GREEN, ring = GOLD, seat = PINK } = q, w = Math.max(0.6, s * 0.007), line = INK, fine = s > 90, P = (...p: number[]) => p.map((v, i) => (i % 2 ? y - v * s : x + v * s));
  if (q.fierce) {
    // a mane of flames instead of a light
    for (let r = 0; r < 2; r++) { const p: number[] = []; for (let k = 0; k < 34; k++) { const a = (k / 34) * TAU, out = (k % 2 ? 0.55 : 0.4) - r * 0.09 + 0.05 * Math.sin(k * 2.3); p.push(Math.sin(a) * out * 0.95, 0.47 - Math.cos(a) * out * 1.05); } shape(c, P(...p), r ? ORANGE : RED, r ? YELLOW : undefined, w); }
  } else {
    oval(c, x, y - 0.42 * s, 0.4 * s, 0.42 * s, halo, ring, w * 2.4);
    if (fine) for (let k = 0; k < 40; k++) { const a = (k / 40) * TAU; c.beginPath(); c.moveTo(x + Math.sin(a) * 0.29 * s, y - 0.42 * s - Math.cos(a) * 0.31 * s); c.lineTo(x + Math.sin(a + 0.05) * 0.38 * s, y - 0.42 * s - Math.cos(a + 0.05) * 0.4 * s); c.strokeStyle = ring; c.lineWidth = w * 0.8; c.stroke(); }
    oval(c, x, y - 0.78 * s, 0.19 * s, 0.2 * s, q.ring === WHITE ? BLUE : DEEP, ring, w * 1.8);
  }
  // the lotus
  for (const row of [0, 1]) for (let k = -4; k <= 4; k++) { const u = k * 0.085, h = row ? 0.075 : 0.06; if (row && Math.abs(k) > 3) continue; shape(c, P(u - 0.05, 0.085 - row * 0.06, u, 0.085 - row * 0.06 + h * (row ? -0.6 : 1), u + 0.05, 0.085 - row * 0.06, u, 0.02 + row * 0.01), row ? seat : BLUE, WHITE, w * 0.7); }
  const dark = q.fierce ? '#1d2a58' : skin;
  // legs, robe, body
  shape(c, P(-0.34, 0.12, -0.36, 0.2, -0.16, 0.27, 0.16, 0.27, 0.36, 0.2, 0.34, 0.12, 0.1, 0.09, -0.1, 0.09), q.fierce ? YELLOW : robe, line, w);
  if (fine) for (let k = 0; k < 5; k++) { c.beginPath(); c.ellipse(x, y - 0.3 * s, (0.1 + k * 0.05) * s, (0.08 + k * 0.022) * s, 0, 0.5, TAU / 2 - 0.5); c.strokeStyle = GOLD; c.lineWidth = w * 0.7; c.stroke(); }
  shape(c, P(-0.15, 0.24, -0.19, 0.5, -0.17, 0.62, -0.06, 0.66, 0.06, 0.66, 0.17, 0.62, 0.19, 0.5, 0.15, 0.24), q.hat ? robe : dark, line, w);
  if (!q.fierce) shape(c, P(-0.13, 0.24, -0.1, 0.42, 0.06, 0.62, 0.17, 0.63, 0.2, 0.5, 0.16, 0.24), robe, line, w * 0.7);
  if (!q.fierce && fine) { c.beginPath(); c.moveTo(...(P(-0.12, 0.3) as [number, number])); c.quadraticCurveTo(...(P(-0.04, 0.5, 0.09, 0.64) as [number, number, number, number])); c.strokeStyle = under; c.lineWidth = w * 2.6; c.stroke(); }
  // arms: one down to the earth and one in the lap; or both in the lap; or lifted
  const arm = (e: number, mode: number, col: string) => {
    c.beginPath(); c.moveTo(...(P(e * 0.175, 0.58) as [number, number]));
    c.quadraticCurveTo(...(P(e * 0.27, 0.42, ...(mode === 0 ? [e * 0.27, 0.2] : mode === 1 ? [e * 0.05, 0.27] : [e * 0.2, 0.58])) as [number, number, number, number]));
    c.lineCap = 'round'; c.strokeStyle = line; c.lineWidth = s * 0.075 + w * 2; c.stroke(); c.strokeStyle = col; c.lineWidth = s * 0.075; c.stroke();
    const [hx, hy] = P(...(mode === 0 ? [e * 0.27, 0.17] : mode === 1 ? [e * 0.02, 0.27] : [e * 0.21, 0.63])); oval(c, hx, hy, s * 0.035, s * (mode === 1 ? 0.024 : 0.045), dark === GOLD && q.hat ? '#e2b27a' : dark, line, w * 0.7);
  };
  arm(-1, q.arms === 1 ? 1 : q.arms === 2 || q.fierce ? 2 : 0, q.hat ? robe : dark); arm(1, q.arms === 2 || q.fierce ? 2 : 1, q.fierce ? dark : robe);
  if (q.fierce) { arm(-1, 0, dark); arm(1, 1, dark); shape(c, P(-0.2, 0.31, 0, 0.2, 0.2, 0.31, 0.1, 0.36, -0.1, 0.36), ORANGE, line, w); for (let k = -3; k <= 3; k++) oval(c, x + k * 0.05 * s, y - (0.44 - Math.abs(k) * -0.02) * s, s * 0.018, s * 0.022, WHITE, line, w * 0.6); }
  // the head
  const flesh = q.hat ? '#e2b27a' : dark, hy = y - 0.76 * s;
  if (!q.fierce) for (const e of [-1, 1]) oval(c, x + e * 0.085 * s, hy + 0.012 * s, s * 0.016, s * 0.045, flesh, line, w * 0.6);
  oval(c, x, hy, s * 0.085, s * 0.1, flesh, line, w);
  if (q.hat) shape(c, P(-0.13, 0.79, -0.1, 0.87, -0.02, 1.0, 0.02, 1.0, 0.1, 0.87, 0.13, 0.79, 0, 0.83), q.hat, GOLD, w * 1.4);
  else if (q.fierce) { for (let k = -3; k <= 3; k++) shape(c, P(k * 0.03 - 0.025, 0.83, k * 0.045, 0.98 - Math.abs(k) * 0.02, k * 0.03 + 0.025, 0.83), ORANGE, line, w * 0.6); for (let k = -2; k <= 2; k++) oval(c, x + k * 0.034 * s, hy - 0.085 * s, s * 0.017, s * 0.02, WHITE, line, w * 0.6); }
  else { shape(c, P(-0.088, 0.78, -0.07, 0.86, 0, 0.885, 0.07, 0.86, 0.088, 0.78, 0.045, 0.825, -0.045, 0.825), DEEP); oval(c, x, y - 0.885 * s, s * 0.035, s * 0.033, DEEP); oval(c, x, y - 0.925 * s, s * 0.012, s * 0.015, RED); }
  if (q.crown) for (let k = -2; k <= 2; k++) shape(c, P(k * 0.036 - 0.018, 0.83, k * 0.044, 0.9 - Math.abs(k) * 0.012, k * 0.036 + 0.018, 0.83), GOLD, line, w * 0.6);
  // the face
  if (s > 50) {
    c.strokeStyle = line; c.lineWidth = w * 0.9;
    for (const e of [-1, 1]) {
      if (q.fierce) { oval(c, x + e * 0.036 * s, hy - 0.012 * s, s * 0.02, s * 0.02, WHITE, RED, w); oval(c, x + e * 0.036 * s, hy - 0.012 * s, s * 0.008, s * 0.008, INK); }
      else { c.beginPath(); c.moveTo(x + e * 0.014 * s, hy - 0.004 * s); c.quadraticCurveTo(x + e * 0.036 * s, hy - 0.02 * s, x + e * 0.062 * s, hy - 0.004 * s); c.stroke(); c.beginPath(); c.moveTo(x + e * 0.012 * s, hy - 0.026 * s); c.quadraticCurveTo(x + e * 0.036 * s, hy - 0.046 * s, x + e * 0.064 * s, hy - 0.026 * s); c.stroke(); }
    }
    if (q.fierce) { oval(c, x, hy - 0.045 * s, s * 0.014, s * 0.018, WHITE, RED, w); shape(c, P(-0.05, 0.73, 0, 0.75, 0.05, 0.73, 0.03, 0.69, -0.03, 0.69), RED, line, w); for (const e of [-1, 1]) shape(c, P(e * 0.034, 0.735, e * 0.022, 0.735, e * 0.028, 0.7), WHITE); }
    else { c.beginPath(); c.moveTo(x, hy - 0.004 * s); c.lineTo(x - 0.008 * s, hy + 0.024 * s); c.lineTo(x + 0.008 * s, hy + 0.026 * s); c.stroke(); c.beginPath(); c.moveTo(x - 0.022 * s, hy + 0.048 * s); c.quadraticCurveTo(x, hy + 0.058 * s, x + 0.022 * s, hy + 0.048 * s); c.strokeStyle = RED; c.lineWidth = w * 1.6; c.stroke(); oval(c, x, hy - 0.034 * s, w, w, RED); }
  }
}

/** green hills and a sky with clouds behind the figures */
const land = (c: C, w: number, h: number, sky: string, low: string, rnd: () => number) => {
  const g = c.createLinearGradient(0, 0, 0, h); g.addColorStop(0, sky); g.addColorStop(0.62, sky); g.addColorStop(1, low); c.fillStyle = g; c.fillRect(0, 0, w, h);
  for (let k = 0; k < 9; k++) { const x = rnd() * w, r = h * (0.16 + rnd() * 0.16); shape(c, [x - r * 1.6, h, x - r * 0.5, h - r * 1.1, x, h - r * 1.5, x + r * 0.6, h - r, x + r * 1.7, h], k % 2 ? GREEN : '#3f6f8f', '#1d4a38', 1.5); }
  for (let k = 0; k < 16; k++) cloud(c, rnd() * w, rnd() * h * 0.72, h * (0.028 + rnd() * 0.03), [PINK, '#7fa3c9', '#d8c49a', '#8fb58f'][k % 4], rnd() < 0.5 ? 1 : -1);
  for (let k = 0; k < 26; k++) flower(c, rnd() * w, h * (0.72 + rnd() * 0.27), h * 0.014, [PINK, WHITE, ORANGE][k % 3]);
};
const frame = (c: C, w: number, h: number, cols: string[], t: number) => cols.forEach((col, k) => { c.strokeStyle = col; c.lineWidth = t; c.strokeRect(t * (k + 0.5), t * (k + 0.5), w - t * (2 * k + 1), h - t * (2 * k + 1)); });
const FIVE: Look[] = [{ skin: WHITE, robe: RED, halo: '#5b86b8' }, { skin: '#3f66b0', robe: ORANGE, halo: '#b5583c' }, { skin: YELLOW, robe: RED, halo: GREEN }, { skin: '#c4503a', robe: '#8a3a68', halo: '#5b86b8' }, { skin: '#4f9468', robe: ORANGE, halo: '#8a3f36' }];

/** a figure in the middle, others round it: what a thangka is */
function thangka(c: C, w: number, h: number, n: number, rnd: () => number) {
  // (its border of silk, then the painting)
  c.fillStyle = [DEEP, '#6d1f1a', '#1f4f3a', '#7a3a14'][n % 4]; c.fillRect(0, 0, w, h);
  for (let y = 0; y < h; y += w * 0.09) for (let x = (Math.round(y / (w * 0.09)) % 2) * w * 0.055; x < w; x += w * 0.11) flower(c, x, y + w * 0.04, w * 0.02, ['#4a6bb0', '#a8463a', '#4d8a68', '#b87a34'][n % 4]);
  const bx = w * 0.13, by = h * 0.12, bw = w * 0.74, bh = h * 0.7;
  c.fillStyle = RED; c.fillRect(bx - w * 0.035, by - w * 0.035, bw + w * 0.07, bh + w * 0.07); c.fillStyle = YELLOW; c.fillRect(bx - w * 0.018, by - w * 0.018, bw + w * 0.036, bh + w * 0.036);
  c.save(); c.translate(bx, by); c.beginPath(); c.rect(0, 0, bw, bh); c.clip();
  land(c, bw, bh, ['#2f5f9f', '#27508c', '#18233f', '#35689a'][n % 4], '#3f7a56', rnd);
  const fierce = n % 4 === 2;
  for (let k = 0; k < 4; k++) seated(c, bw * (0.17 + (k % 2) * 0.66), bh * (k < 2 ? 0.25 : 0.95), bh * 0.21, fierce && k > 1 ? { fierce: true } : { ...FIVE[(k + n) % 5], hat: k < 2 && n % 2 ? RED : undefined, arms: 1 });
  seated(c, bw / 2, bh * 0.84, bh * 0.64, fierce ? { fierce: true } : n % 4 === 1 ? { robe: '#8a2420', under: YELLOW, hat: RED, halo: '#3f7a86', arms: 1 } : n % 4 === 3 ? { skin: '#4f9468', robe: RED, crown: true, halo: '#b5583c', arms: 2 } : { skin: GOLD, robe: RED, halo: '#356a9a' });
  c.restore();
}

/** ornament */
const petals = (c: C, w: number, y: number, h: number, n: number, cols: string[]) => { for (let k = 0; k < n; k++) { const x = ((k + 0.5) / n) * w, r = w / n / 2; shape(c, [x - r, y + h, x - r, y + h * 0.3, x, y - h * 0.05, x + r, y + h * 0.3, x + r, y + h], cols[k % cols.length], WHITE, Math.max(1, r * 0.09)); shape(c, [x - r * 0.45, y + h, x - r * 0.45, y + h * 0.5, x, y + h * 0.3, x + r * 0.45, y + h * 0.5, x + r * 0.45, y + h], GOLD); } };

/** the painter: every picture on the sheet in turn, giving way between them */
export function* paint(size: number): Generator<void, THREE.CanvasTexture> {
  const cv = document.createElement('canvas');
  cv.width = cv.height = size;
  const c = cv.getContext('2d')!, k = size / 2048, rnd = mulberry32(5108);
  const on = (p: Picture, fn: (w: number, h: number) => void) => { const [x, y, w, h] = ON[p]; c.save(); c.scale(k, k); c.translate(x, y); c.beginPath(); c.rect(0, 0, w, h); c.clip(); fn(w, h); c.restore(); };
  c.fillStyle = '#5a1f18'; c.fillRect(0, 0, size, size);

  on('buddhas', (w, h) => {
    land(c, w, h, '#2c5a98', '#3c7650', rnd);
    for (let i = 0; i < 12; i++) seated(c, (w * (i + 0.5)) / 12, h * 0.17, h * 0.145, { ...FIVE[(i * 3) % 5], arms: 1 });
    for (let i = 0; i < 11; i++) seated(c, (w * (i + 1)) / 12, h * 0.33, h * 0.145, { ...FIVE[(i * 2 + 1) % 5], arms: 0 });
    FIVE.forEach((q, i) => seated(c, w * (0.5 + (i - 2) * 0.192), h * 0.955, h * 0.6, { ...q, arms: (i % 3) as 0 | 1 | 2 }));
    frame(c, w, h, [RED, YELLOW, DEEP], 5);
  });
  yield;
  on('fierce', (w, h) => {
    c.fillStyle = '#120f16'; c.fillRect(0, 0, w, h);
    for (let i = 0; i < 40; i++) { const x = rnd() * w, y = rnd() * h, s = 6 + rnd() * 12; c.beginPath(); c.moveTo(x, y); c.quadraticCurveTo(x + s, y - s * 2, x + s * 0.4, y - s * 3); c.strokeStyle = rnd() < 0.5 ? '#7a2a1a' : '#8a6a2a'; c.lineWidth = 2; c.stroke(); }
    for (let i = 0; i < 9; i++) seated(c, (w * (i + 0.5)) / 9, h * 0.2, h * 0.17, i % 2 ? { fierce: true } : { robe: RED, hat: YELLOW, arms: 1, halo: '#5a3a2a' });
    for (let i = 0; i < 4; i++) seated(c, w * (0.5 + (i - 1.5) * 0.24), h * 0.95, h * 0.62, { fierce: true });
    frame(c, w, h, [RED, YELLOW, DEEP], 5);
  });
  yield;
  on('masters', (w, h) => {
    land(c, w, h, '#33619c', '#467a4c', rnd);
    seated(c, w / 2, h * 0.94, h * 0.86, { robe: '#9a2a22', under: BLUE, hat: '#b0302a', halo: '#3f7a86', arms: 2 });
    for (let i = 0; i < 8; i++) { const e = i < 4 ? -1 : 1, q = i % 4; seated(c, w / 2 + e * w * (0.19 + 0.2 * (q % 2)), h * (q < 2 ? 0.48 : 0.95), h * 0.42, q === 3 ? { fierce: true } : { ...FIVE[(i * 2) % 5], hat: q % 2 ? '#b0302a' : undefined, arms: (i % 3) as 0 | 1 | 2 }); }
    frame(c, w, h, [RED, YELLOW, DEEP], 5);
  });
  yield;
  on('arhats', (w, h) => {
    land(c, w, h, '#3a6a9a', '#4a7f50', rnd);
    seated(c, w / 2, h * 0.94, h * 0.84, { robe: RED, halo: GREEN });
    for (let i = 0; i < 16; i++) { const e = i < 8 ? -1 : 1, q = i % 8; seated(c, w / 2 + e * w * (0.165 + 0.085 * (q % 4)), h * (q < 4 ? 0.46 : 0.93), h * 0.34, { skin: ['#e2b27a', '#c98f5c'][i % 2], robe: [RED, ORANGE, '#8a3a68', '#7a5a2a'][i % 4], halo: [GREEN, '#5b86b8'][i % 2], arms: (i % 3) as 0 | 1 | 2 }); }
    frame(c, w, h, [RED, YELLOW, DEEP], 5);
  });
  yield;
  on('thousand', (w, h) => { c.fillStyle = '#6e1f18'; c.fillRect(0, 0, w, h); for (let j = 0; j < 6; j++) for (let i = 0; i < 6; i++) seated(c, (w * (i + 0.5)) / 6, (h * (j + 0.97)) / 6, h / 6.3, { skin: GOLD, robe: (i + j) % 2 ? RED : ORANGE, halo: [DEEP, GREEN, '#8a3f36'][(i + j * 2) % 3] }); });
  yield;
  on('great', (w, h) => thangka(c, w, h, 0, rnd));
  yield;
  for (let i = 0; i < 4; i++) { on(`thangka${i}` as Picture, (w, h) => thangka(c, w, h, i + 1, rnd)); yield; }

  // rugs: a border, and three round medallions, or a pair of dragons' coils
  for (const n of [0, 1]) on(`rug${n}` as Picture, (w, h) => {
    c.fillStyle = [DEEP, '#7a231c'][n]; c.fillRect(0, 0, w, h);
    c.fillStyle = [ORANGE, '#d8b064'][n]; c.fillRect(14, 14, w - 28, h - 28); c.fillStyle = ['#8a2a1e', '#23406e'][n]; c.fillRect(34, 34, w - 68, h - 68);
    for (let i = 0; i < 40; i++) { const t = i / 40, x = t < 0.5 ? (t * 2) * (w - 28) + 14 : (t - 0.5) * 2 * (w - 28) + 14, y = t < 0.5 ? 24 : h - 24; c.fillStyle = [DEEP, '#7a231c'][n]; c.fillRect(x, y - 5, 12, 10); }
    for (let i = 0; i < 3; i++) { const x = (w * (i + 0.5)) / 3, y = h / 2, r = h * 0.24; oval(c, x, y, r, r, ['#d8b064', '#b0402c'][n], WHITE, 3); oval(c, x, y, r * 0.72, r * 0.72, [BLUE, DEEP][n]); for (let q = 0; q < 4; q++) { const a = (q / 4) * TAU + 0.4; flower(c, x + Math.cos(a) * r * 0.42, y + Math.sin(a) * r * 0.42, r * 0.22, [PINK, WHITE][q % 2]); } flower(c, x, y, r * 0.3, ORANGE); }
    for (let i = 0; i < 2600; i++) { c.fillStyle = rnd() < 0.5 ? 'rgba(0,0,0,0.12)' : 'rgba(255,240,210,0.08)'; c.fillRect(rnd() * w, rnd() * h, 3, 1.5); }
  });
  yield;
  on('beam', (w, h) => {
    c.fillStyle = BLUE; c.fillRect(0, 0, w, h); c.fillStyle = RED; c.fillRect(0, h * 0.28, w, h * 0.44); c.fillStyle = YELLOW; c.fillRect(0, h * 0.24, w, h * 0.04); c.fillRect(0, h * 0.72, w, h * 0.04);
    petals(c, w, 2, h * 0.22, 32, [GREEN, RED, BLUE, ORANGE]);
    for (let i = 0; i < 8; i++) { const x = ((i + 0.5) / 8) * w; if (i % 2) { shape(c, [x - 46, h / 2, x, h * 0.31, x + 46, h / 2, x, h * 0.69], DEEP, YELLOW, 3); flower(c, x, h / 2, 15, PINK); } else { cloud(c, x, h / 2, 17, GREEN); } }
    for (let i = 0; i < 40; i++) oval(c, ((i + 0.5) / 40) * w, h * 0.88, 8, 8, i % 2 ? WHITE : YELLOW, INK, 1.5);
  });
  on('bracket', (w, h) => {
    c.fillStyle = GREEN; c.fillRect(0, 0, w, h); c.fillStyle = YELLOW; c.fillRect(0, 0, w, 14); c.fillRect(0, h - 14, w, 14); c.fillStyle = '#7a1d18'; c.fillRect(0, 26, w, h - 52);
    for (const e of [-1, 1]) for (const [d, r] of [[60, 44], [138, 38], [204, 30]]) { c.beginPath(); for (let a = 0; a < 11; a += 0.3) { const q = (r * a) / 11; c.lineTo(w / 2 + e * (d + Math.cos(a) * q), h / 2 + Math.sin(a) * q); } c.strokeStyle = YELLOW; c.lineWidth = 9; c.stroke(); c.strokeStyle = GREEN; c.lineWidth = 4; c.stroke(); }
    oval(c, w / 2, h / 2, 46, 46, BLUE, YELLOW, 7); flower(c, w / 2, h / 2, 30, WHITE);
  });
  on('halo', (w, h) => {
    const x = w / 2, y = h / 2;
    c.fillStyle = '#b8862c'; c.fillRect(0, 0, w, h);
    [[250, '#8a5a1c'], [240, GOLD], [226, DEEP], [214, GOLD], [204, GREEN], [150, '#e0b050'], [142, '#a8341f'], [92, GOLD], [84, '#1f3f7a']].forEach(([r, col]) => oval(c, x, y, r as number, r as number, col as string));
    for (let q = 0; q < 72; q++) { const a = (q / 72) * TAU; c.beginPath(); c.moveTo(x + Math.cos(a) * 154, y + Math.sin(a) * 154); c.quadraticCurveTo(x + Math.cos(a + 0.05) * 178, y + Math.sin(a + 0.05) * 178, x + Math.cos(a) * 201, y + Math.sin(a) * 201); c.strokeStyle = q % 2 ? YELLOW : '#7fb59a'; c.lineWidth = 3; c.stroke(); }
    for (let q = 0; q < 16; q++) { const a = (q / 16) * TAU; flower(c, x + Math.cos(a) * 117, y + Math.sin(a) * 117, 19, q % 2 ? '#5b86b8' : PINK); }
  });
  yield;
  on('drum', (w, h) => {
    const x = w / 2, y = h / 2; c.fillStyle = '#7a1d18'; c.fillRect(0, 0, w, h); oval(c, x, y, 124, 124, '#d8c39a'); oval(c, x, y, 108, 108, undefined, '#a8341f', 7); oval(c, x, y, 96, 96, undefined, GREEN, 4);
    for (let q = 0; q < 3; q++) { const a = (q / 3) * TAU - 1.57; shape(c, [0, 0.55, 1.15, 1.75].flatMap((t) => [x + Math.cos(a + t) * (t ? 74 : 12), y + Math.sin(a + t) * (t ? 74 : 12)]).concat([x + Math.cos(a + 0.9) * 26, y + Math.sin(a + 0.9) * 26]), [RED, BLUE, YELLOW][q], INK, 2); }
  });
  on('silk', (w, h) => { c.fillStyle = '#c4791c'; c.fillRect(0, 0, w, h); for (let j = 0; j < 4; j++) for (let i = 0; i < 4; i++) { const x = (i + (j % 2) * 0.5 + 0.25) * 64, y = (j + 0.5) * 64; oval(c, x, y, 25, 25, '#9a2f1c', YELLOW, 3); flower(c, x, y, 14, YELLOW); } });
  on('patch', (_w, h) => { // (strips of cloth, three-cornered and square pieces sewn together)
    const cols = [RED, BLUE, YELLOW, GREEN, WHITE, ORANGE];
    for (let j = 0; j < 8; j++) for (let i = 0; i < 4; i++) { const s = h / 4, x = j * s, y = i * s; c.fillStyle = cols[(i + j * 2) % 6]; c.fillRect(x, y, s, s); c.beginPath(); c.moveTo(x, y); c.lineTo(x + s, y); c.lineTo(x, y + s); c.closePath(); c.fillStyle = cols[(i * 2 + j + 3) % 6]; c.fill(); }
  });
  yield;

  // age: soot from the lamps, and here and there the paint worn off
  c.save(); c.scale(k, k);
  for (let i = 0; i < 700; i++) { const r = 4 + rnd() * 26; c.fillStyle = rnd() < 0.7 ? 'rgba(30,18,8,0.05)' : 'rgba(214,190,150,0.05)'; c.beginPath(); c.ellipse(rnd() * 2048, rnd() * 1024, r, r * (0.4 + rnd()), rnd() * 3, 0, TAU); c.fill(); }
  c.restore();
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}
