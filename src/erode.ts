// Mountains cut by water. Noise alone gives lumps: real ranges have crests that join up, valleys that branch and
// all drain somewhere, and flat faces of loose rock lying at the steepest angle it can hold. All of that comes out
// of two rules, applied to a grid:
//   - rivers: a slope settles where uplift and erosion balance, S = uk / A^0.5 (the stream-power law), with A the
//     area draining through the point. Little water: steep. Much water: a gentle valley floor.
//   - rockfall: no slope is steeper than the rock can stand (`talus`), so the faces between the gullies are planes
//     of scree.
// The balance is solved for directly, from the valley floors up, instead of simulating millions of years: find where
// each cell drains to, add up the areas, rebuild the heights upstream, repeat until the drainage stops moving.

export interface Relief {
  nx: number;
  nz: number;
  cell: number;
  h: Float32Array;
  /** 1: the height is given (valley floors, the road's corridor, the lake); everything drains to these */
  fixed: Uint8Array;
  /** uplift over erodibility: how high and steep the country between the valleys stands */
  uk: Float32Array;
  /** steepest slope the rock holds (rise over run) */
  talus: Float32Array;
}

const DI = [1, -1, 0, 0, 1, 1, -1, -1];
const DJ = [0, 0, 1, -1, 1, -1, 1, -1];

/** Raise every pit to its outlet (priority flood), so all of the land drains to a fixed cell or the border. */
function fillPits(g: Relief) {
  const { nx, nz, h, fixed } = g, N = nx * nz;
  const heap = new Int32Array(N + 1), done = new Uint8Array(N);
  let n = 0;
  const push = (k: number) => {
    let i = ++n;
    const v = h[k];
    while (i > 1) { const p = i >> 1; if (h[heap[p]] <= v) break; heap[i] = heap[p]; i = p; }
    heap[i] = k;
  };
  const pop = () => {
    const top = heap[1], last = heap[n--], v = h[last];
    let i = 1;
    for (;;) {
      let c = i * 2;
      if (c > n) break;
      if (c < n && h[heap[c + 1]] < h[heap[c]]) c++;
      if (h[heap[c]] >= v) break;
      heap[i] = heap[c]; i = c;
    }
    heap[i] = last;
    return top;
  };
  for (let k = 0; k < N; k++) {
    const i = k % nx, j = (k / nx) | 0;
    if (fixed[k] || i === 0 || j === 0 || i === nx - 1 || j === nz - 1) { done[k] = 1; push(k); }
  }
  while (n > 0) {
    const k = pop(), i = k % nx, j = (k / nx) | 0;
    for (let q = 0; q < 8; q++) {
      const a = i + DI[q], b = j + DJ[q];
      if (a < 0 || b < 0 || a >= nx || b >= nz) continue;
      const m = b * nx + a;
      if (done[m]) continue;
      done[m] = 1;
      if (h[m] <= h[k]) h[m] = h[k] + 0.01;
      push(m);
    }
  }
}

/** Run the balance `iters` times; returns the area draining through each cell (m²). */
export function erode(g: Relief, iters: number, blend = 0.6): Float32Array {
  const { nx, nz, cell, h, fixed, uk, talus } = g, N = nx * nz;
  fillPits(g);
  const recv = new Int32Array(N), run = new Float32Array(N), order = new Int32Array(N);
  const first = new Int32Array(N), next = new Int32Array(N);
  const area = new Float32Array(N);
  const off = DI.map((d, q) => DJ[q] * nx + d), dist = DI.map((d, q) => Math.hypot(d, DJ[q]) * cell);
  // water doesn't know about the grid: a little chance in which way it turns keeps the valleys from lining up with it
  // (eight more at its end: those at its beginning again, so that a cell's own eight lie side by side)
  const luck = Float32Array.from({ length: 4107 }, (_, n) => n % 4099).map((i) => 0.68 + 0.64 * ((((Math.sin(i * 127.1 + 3.7) * 43758.5453) % 1) + 1) % 1));
  for (let it = 0; it < iters; it++) {
    // where each cell drains to: its steepest way down
    first.fill(-1);
    let tail = 0;
    for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
      const k = j * nx + i;
      let best = 0, r = k, d = cell;
      if (!fixed[k] && i > 0 && j > 0 && i < nx - 1 && j < nz - 1) {
        const top = h[k], turn = (k * 8) % 4099;
        for (let q = 0; q < 8; q++) {
          const fall = top - h[k + off[q]];
          if (fall <= 0) continue;
          const s = (fall / dist[q]) * luck[turn + q];
          if (s > best) { best = s; r = k + off[q]; d = dist[q]; }
        }
      }
      recv[k] = r; run[k] = d;
      if (r === k) order[tail++] = k; else { next[k] = first[r]; first[r] = k; }
    }
    // downstream before upstream
    for (let head = 0; head < tail; head++) for (let m = first[order[head]]; m >= 0; m = next[m]) order[tail++] = m;
    area.fill(cell * cell);
    for (let q = tail - 1; q >= 0; q--) { const k = order[q], r = recv[k]; if (r !== k) area[r] += area[k]; }
    // the balanced heights, from the valley floors up
    for (let q = 0; q < tail; q++) {
      const k = order[q], r = recv[k];
      if (r === k) continue;
      const s = Math.min(uk[k] / Math.sqrt(area[k]), talus[k]);
      const was = h[k];
      h[k] = was + (h[r] + s * run[k] - was) * blend;
      if (h[k] <= h[r]) h[k] = h[r] + 0.001;
    }
  }
  return area;
}

/** Valley bottoms and gully beds fill with what falls into them: hollows are smoothed, crests stay sharp. */
export function settle(g: Relief, passes: number, crest = 0.12) {
  const { nx, nz, h, fixed } = g;
  const t = new Float32Array(h.length);
  for (let p = 0; p < passes; p++) {
    t.set(h);
    for (let j = 1; j < nz - 1; j++) for (let i = 1; i < nx - 1; i++) {
      const k = j * nx + i;
      if (fixed[k]) continue;
      const m = (2 * (t[k - 1] + t[k + 1] + t[k - nx] + t[k + nx]) + t[k - nx - 1] + t[k - nx + 1] + t[k + nx - 1] + t[k + nx + 1]) / 12;
      h[k] = t[k] + (m - t[k]) * (m > t[k] ? 0.7 : crest);
    }
  }
}

/** Catmull-Rom sample of a grid at (fx, fz) in cells. */
export function cubicAt(a: Float32Array, nx: number, nz: number, fx: number, fz: number) {
  const i = Math.min(nx - 2, Math.max(0, Math.floor(fx))), j = Math.min(nz - 2, Math.max(0, Math.floor(fz)));
  const u = fx - i, v = fz - j;
  const w = (t: number) => [(-(t ** 3) + 2 * t * t - t) / 2, (3 * t ** 3 - 5 * t * t + 2) / 2, (-3 * t ** 3 + 4 * t * t + t) / 2, (t ** 3 - t * t) / 2];
  const wu = w(u), wv = w(v);
  let s = 0;
  for (let b = 0; b < 4; b++) {
    const jj = Math.min(nz - 1, Math.max(0, j + b - 1)) * nx;
    for (let c = 0; c < 4; c++) s += wu[c] * wv[b] * a[jj + Math.min(nx - 1, Math.max(0, i + c - 1))];
  }
  return s;
}
