import type { Layout } from './layout';
import { E0, V_SCALE } from './layout';
import type { Terrain } from './terrain';
import { makeNearest } from './polyline';
import { atHorn, HORN_ICE, passAt, uPass } from './passair';
import { clamp, lerp, smoothstep } from './noise';

// The land as a printed map shows it, for bigmap.ts: the ground's own colours made paler, lit from the north-west so
// that the ranges stand out, with height lines, the snow, the fields and the lake. The road and the names go on top.

const FINE = 3; // points to a cell of the land's grid (8 m)
const LINES = 250; // real m from one height line to the next; every fourth is darker
const PAPER = [240, 229, 205], FIELD = [138, 160, 88], MEADOW = [170, 176, 112], SNOW = [247, 248, 249], SHADE = [70, 74, 104], INK = [96, 62, 38];
const SHALLOW = [150, 205, 208], DEEP = [58, 128, 168], SHORE = [44, 92, 120];

export function paintLand(L: Layout, T: Terrain) {
  const { nx, nz, heights: H } = T, CELL = T.width / (nx - 1), ground = T.groundTex.image.data as Uint8Array, near = makeNearest();
  // (the ground's colours are kept as amounts of light: here as the screen wants them)
  const toScreen = Float32Array.from({ length: 256 }, (_, v) => 255 * Math.pow(v / 255, 1 / 2.2));
  let lx0 = Infinity, lx1 = -Infinity, lz0 = Infinity, lz1 = -Infinity;
  const reach = L.lakeHalfWidth + 20;
  for (let i = 0; i < L.lake.n; i += 4) { lx0 = Math.min(lx0, L.lake.x[i]); lx1 = Math.max(lx1, L.lake.x[i]); lz0 = Math.min(lz0, L.lake.z[i]); lz1 = Math.max(lz1, L.lake.z[i]); }

  // at each point of the grid: red, green, blue, the height, and how deep under the lake (less than 0: dry)
  const g = new Float32Array(nx * nz * 5);
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
    const k = j * nx + i, o = k * 5, h = H[k], x = T.x0 + i * CELL, z = T.z0 + j * CELL;
    const gx = (H[k + (i < nx - 1 ? 1 : 0)] - H[k - (i > 0 ? 1 : 0)]) / (2 * CELL), gz = (H[k + (j < nz - 1 ? nx : 0)] - H[k - (j > 0 ? nx : 0)]) / (2 * CELL), up = 1 / Math.hypot(gx, 1, gz);
    const lit = (0.53 * gx + 0.66 + 0.53 * gz) * up / 0.66; // 1: as bright as flat ground
    const field = T.cover[k * 4] / 255, meadow = T.cover[k * 4 + 1] / 255;
    const line = 205 - 22 * gz * up - uPass.value.w * passAt(x, z) - T.kind.get('snow', x, z), snow = smoothstep(line - 4, line + 20, h) * (1 - smoothstep(0.32, 0.5, 1 - up - HORN_ICE * atHorn(x, z)));
    const dark = clamp((1 - lit) * 0.7, 0, 0.6), light = clamp((lit - 1) * 0.8, 0, 0.42);
    for (let c = 0; c < 3; c++) {
      let v = lerp(toScreen[ground[k * 4 + c]], PAPER[c], 0.42);
      v = lerp(lerp(v, MEADOW[c], meadow * 0.7), FIELD[c], field * 0.8);
      v = lerp(v, SNOW[c], snow);
      g[o + c] = lerp(lerp(v, SHADE[c], dark * (1 - 0.35 * snow)), 255, light);
    }
    g[o + 3] = h;
    g[o + 4] = h < L.lakeLevel + 3 && x > lx0 - reach && x < lx1 + reach && z > lz0 - reach && z < lz1 + reach && L.lake.nearest(x, z, reach + 12, near) ? Math.max(-3, Math.min(L.lakeLevel - h, (reach - near.d) * 0.4)) : -3;
  }

  const w = (nx - 1) * FINE, h = (nz - 1) * FINE, data = new Uint8ClampedArray(w * h * 4), S = nx * 5, up = V_SCALE / LINES, base = E0 / LINES;
  for (let py = 0, o = 0; py < h; py++) {
    const fz = (py + 0.5) / FINE, j = Math.floor(fz), v = fz - j;
    for (let px = 0; px < w; px++, o += 4) {
      const fx = (px + 0.5) / FINE, i = Math.floor(fx), u = fx - i, a = (j * nx + i) * 5, b = a + 5, c = a + S, d = c + 5;
      const ka = (1 - u) * (1 - v), kb = u * (1 - v), kc = (1 - u) * v, kd = u * v;
      const deep = g[a + 4] * ka + g[b + 4] * kb + g[c + 4] * kc + g[d + 4] * kd;
      data[o + 3] = 255;
      if (deep > 0) {
        const k = smoothstep(0, 26, deep), rim = 0.7 * (1 - smoothstep(0.1, 0.9, deep));
        for (let q = 0; q < 3; q++) data[o + q] = lerp(lerp(SHALLOW[q], DEEP[q], k), SHORE[q], rim);
        continue;
      }
      // a height line: how many points of the picture it is away, going by how steep it is here
      const ha = g[a + 3], hb = g[b + 3], hc = g[c + 3], hd = g[d + 3], f = (ha * ka + hb * kb + hc * kc + hd * kd) * up + base, n = Math.round(f), thick = n % 4 === 0;
      const sx = (hb - ha) * (1 - v) + (hd - hc) * v, sz = (hc - ha) * (1 - u) + (hd - hb) * u, steep = Math.max((Math.sqrt(sx * sx + sz * sz) * up) / FINE, 0.004);
      const ink = Math.min(1, Math.max(0, (thick ? 1.05 : 0.8) - Math.abs(f - n) / steep)) * (thick ? 0.45 : 0.22), land = 1 - ink;
      data[o] = (g[a] * ka + g[b] * kb + g[c] * kc + g[d] * kd) * land + INK[0] * ink;
      data[o + 1] = (g[a + 1] * ka + g[b + 1] * kb + g[c + 1] * kc + g[d + 1] * kd) * land + INK[1] * ink;
      data[o + 2] = (g[a + 2] * ka + g[b + 2] * kb + g[c + 2] * kc + g[d + 2] * kd) * land + INK[2] * ink;
    }
  }
  return { w, h, data };
}
