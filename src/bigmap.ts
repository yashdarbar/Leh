import { fineness, PHONE, worded } from './quality';
import type { Layout } from './layout';
import { H_SCALE, placeSpot, toRealAlt, toRealKm } from './layout';
import type { Terrain } from './terrain';
import type { Peak } from './peaks';
import type { View } from './viewpoints';
import { makeNearest } from './polyline';
import { paintLand } from './mapland';
import { drawPin, OTHERS, isThere, kmText, onPlayer, wayText, wayTo, type Goal, type Here, type Other, type Spot } from './goal';

// The big map: the whole land from Leh to Pangong, with the roads, the places, the viewpoints and the summits. G or a
// click on the little map opens it, and the game waits. Pick something (or any spot at all) and a marker stands there;
// goal.ts then shows the way while you drive. Or "Go there" takes you to it at once (jump.ts). Those you drive together with are on
// it too, and can be picked like everything else: they come first in the list.

const $ = (id: string) => document.getElementById(id)!;
const INK = '#2a1d06', GOLD = '#ffd36b', PALE = '#fffaf0', HALO = 'rgba(255, 251, 240, 0.88)', WATER = '#3f86a6';
const FACE = 'system-ui, -apple-system, "Segoe UI", sans-serif';
const NEAR = PHONE ? 26 : 16; // px: how near the pointer (or a finger) has to be to something to mean it
const POINTS = ['north', 'north-east', 'east', 'south-east', 'south', 'south-west', 'west', 'north-west'];
const height = (y: number) => `${(Math.round(toRealAlt(y) / 10) * 10).toLocaleString('en-IN')} m`;

/** something on the map. x, y: where it is drawn (px); name, high: where its words begin */
interface Dot { spot: Spot; sub: string; done: () => boolean; x: number; y: number; words: { x: number; y: number; w: number; h: number; lines: [string, string][] } | null; row: HTMLButtonElement; name: HTMLElement; far: HTMLElement; tick: HTMLElement }

interface Host {
  L: Layout; T: Terrain; peaks: Peak[]; views: View[]; goal: Goal;
  /** has this place been reached, or this viewpoint stopped at? */
  been: (name: string) => boolean;
  /** how high you would stand there: the ground, the road or the water */
  floor: (x: number, z: number) => number;
  at: () => Here & { yaw: number };
  can: () => boolean;
  /** what has to be done before you can go anywhere at once, or null */
  why: () => string | null;
  go: (to: Spot) => void;
  /** those you drive together with (together/); and see to it that the marker goes along with the one it is on */
  others?: () => Other[]; follow: () => void;
  onMark: (spot: Spot | null) => void;
  onOpen: () => void;
  onClose: () => void;
}

export class BigMap {
  on = false;
  private box = $('map');
  private canvas = $('map-land') as HTMLCanvasElement;
  private name = $('map-name');
  private way = $('map-way');
  private away = $('map-away');
  private go = $('map-go') as HTMLButtonElement;
  private land: HTMLCanvasElement | null = null;
  private dots: Dot[];
  /** the others on the road, and all that can be picked */
  private folk: Dot[] = [];
  private get all() { return [...this.folk, ...this.dots]; }
  /** you picked something, but you are there already */
  private here: Spot | null = null;
  /** the one under the pointer, or the one the keys are on */
  private over: Dot | null = null;
  /** px to a metre, and how large it is drawn (px) */
  private k = 1;
  private w = 0;
  private h = 0;
  private near = makeNearest();

  constructor(private o: Host) {
    this.dots = this.gather();
    // (first in line, and nobody else hears a key while it is open)
    addEventListener('keydown', (e) => this.key(e), true);
    addEventListener('resize', () => { if (this.on) this.draw(); });
    if (o.others) setInterval(() => { if (this.on && (this.folks() || this.folk.length)) { this.say(); this.draw(); } }, 1000); // (they drive on)
    for (const n of ['pointerdown', 'pointermove', 'pointerup', 'click', 'wheel']) this.box.addEventListener(n, (e) => { e.stopPropagation(); if (n === 'click' && e.target === this.box) this.close(); });
    $('mapbox').addEventListener('click', () => { if (!this.on && o.can()) this.open(); });
    $('map-close').addEventListener('click', () => this.close());
    for (const b of document.querySelectorAll<HTMLButtonElement>('.do-map')) b.addEventListener('click', () => { b.blur(); if (!this.on && o.can()) this.open(); });
    this.away.addEventListener('click', () => this.mark(null));
    this.go.addEventListener('click', () => this.leave());
    this.canvas.addEventListener('pointermove', (e) => { if (e.pointerType === 'mouse') this.point(this.dotAt(e.offsetX, e.offsetY)); });
    this.canvas.addEventListener('pointerleave', () => this.point(null));
    this.canvas.addEventListener('click', (e) => this.pick(e.offsetX, e.offsetY));
  }

  private gather() {
    const { L, peaks, views, been, floor } = this.o, dots: Dot[] = [];
    const add = (...of: Parameters<BigMap['list']>) => { dots.push(this.list(...of)); };
    for (const p of L.places) { const s = Math.min(placeSpot(p), L.roads.line(p.s).length - 30), q = L.roads.at(s); add('map-places', { kind: 'place', name: p.name, x: q[0], y: q[1], z: q[2], s }, p.sub, () => been(p.name)); }
    for (const v of views) add('map-views', { kind: 'view', name: v.name, x: v.x, y: floor(v.x, v.z), z: v.z, s: v.s }, `Viewpoint at km ${Math.round(toRealKm(L.roads.fromLeh(v.s)))}`, () => been(v.name));
    for (const p of peaks) add('map-peaks', { kind: 'summit', name: p.name, x: p.x, y: p.y, z: p.z, s: null }, `${p.alt.toLocaleString('en-IN')} m`, () => p.reached);
    return dots;
  }

  /** a line in one of the lists */
  private list(list: string, spot: Spot, sub: string, done: () => boolean) {
    const part = (tag: string, text = '') => { const e = document.createElement(tag); e.textContent = text; return e; };
    const row = document.createElement('button'), tick = part('i'), name = part('b', spot.name), far = part('span');
    row.append(tick, name, far);
    const dot: Dot = { spot, sub, done, x: -99, y: -99, words: null, row, name, far, tick };
    row.addEventListener('click', () => this.mark(spot));
    row.addEventListener('pointerenter', () => this.point(dot));
    row.addEventListener('pointerleave', () => this.point(null));
    row.addEventListener('focus', () => this.point(dot));
    $(list).append(row);
    return dot;
  }

  /** who is on the road now, and where. The nearest come first when the map is opened, and after that nobody jumps about under your
   *  finger. Tells whether somebody has come or gone */
  private folks() {
    const { L: { roads }, goal, others, follow } = this.o;
    if (!others) return false;
    follow();
    const now = new Map(others().map((o) => [o.id, o])), at = this.o.at(), had = this.folk.length, off = (o: Other) => Math.hypot(o.x - at.x, o.z - at.z);
    this.folk = this.folk.filter((d) => now.has(d.spot.id!) || (d.row.remove(), false));
    const left = this.folk.length, known = new Set(this.folk.map((d) => d.spot.id));
    // (the one the marker is on stays that one: the line may have broken, and they are back)
    for (const o of [...now.values()].filter((q) => !known.has(q.id)).sort((a, b) => off(a) - off(b))) this.folk.push(this.list('map-players', goal.spot?.kind === 'player' && goal.spot.id === o.id ? goal.spot : onPlayer(roads, o), o.what, () => false));
    for (const d of this.folk) {
      const o = now.get(d.spot.id!)!, far = isThere(roads, onPlayer(roads, o, d.spot), at) ? 'here' : kmText(wayTo(roads, d.spot, at));
      d.sub = o.what;
      if (d.name.textContent !== o.name) d.name.textContent = o.name;
      if (d.far.textContent !== far) d.far.textContent = far;
    }
    $('map-folk').hidden = !this.folk.length;
    if (this.over?.spot.kind === 'player' && !this.folk.includes(this.over)) this.over = null;
    // (you were beside them: they have driven on, or are gone)
    if (this.here?.kind === 'player') { if (!now.has(this.here.id!)) this.here = null; else if (!isThere(roads, this.here, at)) this.mark(this.here); }
    return left !== had || this.folk.length !== left;
  }

  // --- opening, closing, keys -----------------------------------------------------
  private key(e: KeyboardEvent) {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (!this.on) {
      if (e.code !== 'KeyG' || e.repeat || !this.o.can()) return;
      e.stopImmediatePropagation();
      this.open();
      return;
    }
    e.stopImmediatePropagation();
    const step = e.code === 'ArrowDown' || e.code === 'KeyS' ? 1 : e.code === 'ArrowUp' || e.code === 'KeyW' ? -1 : 0;
    if (e.code === 'KeyG' || e.code === 'Escape') { if (!e.repeat) this.close(); }
    else if (step) { e.preventDefault(); this.step(step); }
    else if (e.code === 'Delete' || e.code === 'Backspace') this.mark(null);
    else if ((e.code === 'Enter' || e.code === 'NumpadEnter') && this.ready()) { e.preventDefault(); if (!e.repeat) this.leave(); }
  }

  /** Enter means "Go there": not on a name that has no marker yet, nor on another button */
  private ready() {
    const f = document.activeElement, row = this.all.find((d) => d.row === f);
    return !this.go.disabled && (row ? row.spot === this.o.goal.spot : !(f instanceof HTMLButtonElement));
  }

  private leave() { const to = this.o.goal.spot; if (to && !this.go.disabled) this.o.go(to); }

  /** up and down the list with the keys; Enter picks (the browser presses the button), and once more goes there */
  private step(by: number) {
    const { all } = this, n = all.length, i = all.findIndex((d) => d.row === document.activeElement);
    all[i < 0 ? (by > 0 ? 0 : n - 1) : (i + by + n) % n].row.focus();
  }

  open() {
    if (this.on) return;
    this.on = true;
    this.o.onOpen();
    this.box.classList.add('on');
    if (!this.land) {
      const p = paintLand(this.o.L, this.o.T), c = this.land = document.createElement('canvas');
      c.width = p.w; c.height = p.h;
      c.getContext('2d')!.putImageData(new ImageData(p.data, p.w, p.h), 0, 0);
    }
    const at = this.o.at(), { roads } = this.o.L;
    for (const d of this.dots) { d.far.textContent = isThere(roads, d.spot, at) ? 'here' : kmText(wayTo(roads, d.spot, at)); d.tick.textContent = d.done() ? '✓' : ''; }
    this.over = this.here = null;
    for (const d of this.folk.splice(0)) d.row.remove();
    this.folks();
    this.say();
    this.draw();
  }

  close() {
    if (!this.on) return;
    this.on = false;
    this.box.classList.remove('on');
    (document.activeElement as HTMLElement | null)?.blur(); // (or Space would press the button again while you drive)
    this.o.onClose();
  }

  // --- the marker ---------------------------------------------------------------------
  private mark(spot: Spot | null) {
    const here = !!spot && isThere(this.o.L.roads, spot, this.o.at());
    if (!here) { this.o.goal.set(spot); this.o.onMark(spot); }
    this.here = here ? spot : null;
    this.say();
    this.draw();
  }

  /** what the panel says: about the marker, or that you are already where you wanted one */
  private say() {
    const { here } = this, to = here ?? this.o.goal.spot, at = this.o.at();
    this.away.hidden = !this.o.goal.spot;
    const why = to && !here ? this.o.why() : null;
    this.go.disabled = !to || !!here || !!why;
    this.go.firstElementChild!.textContent = why ? `To go there, ${why}` : to?.kind === 'summit' ? 'Go to its foot' : to?.kind === 'player' ? `Go to ${to.name}` : to && to.s === null ? 'Go to the nearest road' : 'Go there';
    for (const d of this.all) d.row.classList.toggle('now', d.spot === this.o.goal.spot);
    if (!to) { this.name.textContent = 'Where to?'; this.way.textContent = worded('Click a name, or any spot on the map. A marker shows you the way, or you go there at once.', 'Tap a name, or any spot on the map. A marker shows you the way, or you go there at once.'); return; }
    this.name.textContent = to.name;
    const turn = Math.round((Math.atan2(to.x - at.x, at.z - to.z) / Math.PI) * 4);
    const what = this.all.find((d) => d.spot === to)?.sub ?? height(to.y);
    this.way.textContent = here ? (here.kind === 'player' ? 'Right beside you.' : 'You are here already.') : `${what}. ${wayText(this.o.L.roads, to, at)}, to the ${POINTS[(turn + 8) % 8]}.`;
  }

  private dotAt(x: number, y: number) {
    let best: Dot | null = null, d = NEAR;
    for (const q of this.all) {
      const w = q.words, e = Math.min(Math.hypot(q.x - x, q.y - y), w && x > w.x && x < w.x + w.w && y > w.y && y < w.y + w.h ? 9 : 99);
      if (e < d) { d = e; best = q; }
    }
    return best;
  }

  private point(dot: Dot | null) {
    this.canvas.style.cursor = dot ? 'pointer' : 'crosshair';
    if (dot === this.over) return;
    this.over = dot;
    this.draw();
  }

  private pick(px: number, py: number) {
    const dot = this.dotAt(px, py), { L, T, floor } = this.o;
    if (dot) { this.mark(dot.spot); return; }
    let x = T.x0 + px / this.k, z = T.z0 + py / this.k, s: number | null = null;
    // (a click on the road means the road)
    if (L.roads.nearest(x, z, (PHONE ? 16 : 9) / this.k, this.near)) { s = this.near.s; const q = L.roads.at(s); x = q[0]; z = q[2]; }
    this.mark({ kind: 'mine', name: 'Your marker', x, y: floor(x, z), z, s });
  }

  // --- drawing it -----------------------------------------------------------------------
  private px(x: number, z: number): [number, number] { return [(x - this.o.T.x0) * this.k, (z - this.o.T.z0) * this.k]; }

  private draw() {
    const { L, T, goal } = this.o, c = this.canvas.getContext('2d')!, dpr = fineness(), w = this.canvas.clientWidth, h = (w * T.depth) / T.width;
    if (!w || !this.land) return;
    const cw = Math.round(w * dpr), ch = Math.round(h * dpr);
    if (this.canvas.width !== cw || this.canvas.height !== ch || w !== this.w) {
      this.canvas.width = cw; this.canvas.height = ch;
      this.w = w; this.h = h; this.k = w / T.width;
      this.arrange(c);
    }
    c.setTransform(dpr, 0, 0, dpr, 0, 0);
    c.imageSmoothingQuality = 'high';
    c.drawImage(this.land, 0, 0, w, h);
    c.lineCap = c.lineJoin = 'round';
    const at = this.o.at(), to = goal.spot;
    this.line(c, L.indus, 0, L.indus.length, WATER, 3.5);
    const less = [...L.roads.branches.map((b) => b.road), L.side.road];
    for (const [colour, wide, narrow] of [['#5b2a1c', 5.5, 4.5], ['#fff6e4', 3, 2.2]] as const) {
      for (const r of less) this.line(c, r, r.start, r.length, colour, narrow);
      this.line(c, L.road, 0, L.road.length, colour, wide);
    }
    // the way to the marker: by road, or straight there
    const [jx, jy] = this.px(at.x, at.z), ax = Math.min(w - 10, Math.max(10, jx)), ay = Math.min(h - 10, Math.max(10, jy));
    if (to && to.s !== null) L.roads.way(at.s, to.s, (r, from, till) => this.line(c, r, from, till, '#ff9d1f', 3));
    else if (to) {
      c.beginPath(); c.moveTo(ax, ay); c.lineTo(...this.px(to.x, to.z));
      c.setLineDash([2, 7]); c.lineWidth = 5; c.strokeStyle = INK; c.stroke();
      c.lineWidth = 3; c.strokeStyle = '#ffb545'; c.stroke(); c.setLineDash([]);
    }
    for (const d of this.dots) this.sign(c, d, d === this.over);
    for (const d of this.dots) if (d.words) this.write(c, d.words);
    this.ruler(c);
    this.people(c);
    // the jeep (off the map's edge, it waits at the rim)
    c.save();
    c.translate(ax, ay); c.rotate(-at.yaw + Math.PI);
    c.beginPath(); c.moveTo(0, -12); c.lineTo(8.5, 10); c.lineTo(0, 5); c.lineTo(-8.5, 10); c.closePath();
    c.fillStyle = '#ff5a3c'; c.fill(); c.lineWidth = 2; c.strokeStyle = '#fff'; c.stroke();
    c.restore();
    if (to) { const d = this.all.find((q) => q.spot === to); drawPin(c, ...(d ? ([d.x, d.y] as [number, number]) : this.px(to.x, to.z)), 1.25); }
    if (this.over) this.tip(c, this.over);
  }

  private line(c: CanvasRenderingContext2D, p: Layout['road'], from: number, till: number, colour: string, wide: number) {
    c.beginPath();
    for (let s = from; ; s += 14) { const q = p.at(Math.min(s, till)); c.lineTo(...this.px(q[0], q[2])); if (s >= till) break; }
    c.strokeStyle = colour; c.lineWidth = wide; c.stroke();
  }

  /** a ring for a place, a diamond for a viewpoint, a triangle for a summit; gold once you have been there */
  private sign(c: CanvasRenderingContext2D, d: Dot, over: boolean) {
    const { x, y } = d, k = over ? 1.35 : 1, kind = d.spot.kind;
    c.beginPath();
    if (kind === 'place') c.arc(x, y, 5.5 * k, 0, 7);
    else if (kind === 'view') { const r = 6 * k; c.moveTo(x, y - r); c.lineTo(x + r, y); c.lineTo(x, y + r); c.lineTo(x - r, y); c.closePath(); }
    else { const r = 7 * k; c.moveTo(x, y - r); c.lineTo(x + r, y + r * 0.75); c.lineTo(x - r, y + r * 0.75); c.closePath(); }
    c.fillStyle = d.done() ? GOLD : PALE; c.fill();
    c.lineWidth = 2; c.strokeStyle = kind === 'view' ? '#1d5f80' : INK; c.stroke();
  }

  /** the others on the road, and their names as far as there is room for them */
  private people(c: CanvasRenderingContext2D) {
    const had: [number, number, number][] = [], font = `600 12px ${FACE}`;
    for (const d of this.folk) {
      const { spot: o } = d, [x, y] = [d.x, d.y] = this.px(o.x, o.z);
      d.words = null;
      c.beginPath(); c.arc(x, y, d === this.over ? 7 : 5, 0, 7);
      c.fillStyle = OTHERS; c.fill(); c.lineWidth = 2; c.strokeStyle = '#fff'; c.stroke();
      c.font = font;
      const w = c.measureText(o.name).width;
      if (had.some(([a, b, v]) => Math.abs(a - x) < (v + w) / 2 + 4 && Math.abs(b - y) < 14)) continue;
      had.push([x, y, w]);
      d.words = { x: x - w / 2, y: y - 22, w, h: 14, lines: [[o.name, font]] };
      if (o !== this.o.goal.spot) this.write(c, d.words); // (the pin stands there)
    }
  }

  private write(c: CanvasRenderingContext2D, t: NonNullable<Dot['words']>) {
    c.textAlign = 'center'; c.textBaseline = 'middle';
    t.lines.forEach(([text, font], i) => {
      const x = t.x + t.w / 2, y = t.y + 8 + i * 13;
      c.font = font;
      c.lineWidth = 4; c.strokeStyle = HALO; c.strokeText(text, x, y);
      c.fillStyle = INK; c.fillText(text, x, y);
    });
  }

  /** the name and how far it is, by whatever the pointer is on */
  private tip(c: CanvasRenderingContext2D, d: Dot) {
    const at = this.o.at(), one = d.spot.name, two = isThere(this.o.L.roads, d.spot, at) ? 'You are here' : `${d.spot.kind === 'summit' || d.spot.kind === 'player' ? `${d.sub}  ·  ` : ''}${wayText(this.o.L.roads, d.spot, at)}`;
    c.font = `700 14px ${FACE}`; const a = c.measureText(one).width;
    c.font = `400 12px ${FACE}`; const w = Math.max(a, c.measureText(two).width) + 22, h = 44;
    const x = Math.min(this.w - w - 6, Math.max(6, d.x - w / 2)), y = d.y - h - 14 < 6 || d.spot === this.o.goal.spot ? d.y + 16 : d.y - h - 14; // (not over the pin)
    c.beginPath(); c.roundRect(x, y, w, h, 8); c.fillStyle = 'rgba(14, 22, 34, 0.9)'; c.fill();
    c.textAlign = 'left'; c.textBaseline = 'middle'; c.fillStyle = '#fff';
    c.fillText(two, x + 11, y + 31);
    c.font = `700 14px ${FACE}`; c.fillText(one, x + 11, y + 15);
  }

  /** how long 10 real km are, and where north is */
  private ruler(c: CanvasRenderingContext2D) {
    const x = 18, y = this.h - 18, w = (10000 / H_SCALE) * this.k;
    for (const [wide, colour] of [[6, HALO], [2, INK]] as const) {
      c.lineWidth = wide; c.strokeStyle = colour;
      c.beginPath(); c.moveTo(x, y - 6); c.lineTo(x, y); c.lineTo(x + w, y); c.lineTo(x + w, y - 6); c.stroke();
      c.beginPath(); c.moveTo(x + w + 30, y); c.lineTo(x + w + 30, y - 22); c.moveTo(x + w + 25, y - 16); c.lineTo(x + w + 30, y - 22); c.lineTo(x + w + 35, y - 16); c.stroke();
    }
    this.write(c, { x, y: y - 20, w, h: 16, lines: [['10 km', `600 12px ${FACE}`]] });
    this.write(c, { x: x + w + 20, y: y - 42, w: 20, h: 16, lines: [['N', `700 13px ${FACE}`]] });
  }

  /** where everything is drawn at this size: the viewpoints beside the road, and the names where they cover the least */
  private arrange(c: CanvasRenderingContext2D) {
    const { L } = this.o, road: [number, number][] = [];
    for (const r of L.roads.lines) for (let s = r.start; s < r.length; s += 5 / this.k) { const q = r.at(s); road.push(this.px(q[0], q[2])); }
    for (const d of this.dots) {
      [d.x, d.y] = this.px(d.spot.x, d.spot.z);
      if (d.spot.kind !== 'view') continue;
      const q = L.roads.at(d.spot.s!), ox = d.spot.x - q[0], oz = d.spot.z - q[2], l = Math.hypot(ox, oz) || 1, [x, y] = this.px(q[0], q[2]);
      d.x = x + (ox / l) * 13; d.y = y + (oz / l) * 13;
    }
    const named = this.dots.filter((d) => d.spot.kind !== 'view');
    for (const d of named) {
      const lines: [string, string][] = d.spot.kind === 'place' ? [[d.spot.name, `700 14px ${FACE}`]] : [[d.spot.name, `600 12px ${FACE}`], [d.sub, `400 11px ${FACE}`]];
      const w = Math.max(...lines.map(([t, f]) => { c.font = f; return c.measureText(t).width; })) + 4;
      d.words = { x: 0, y: -999, w, h: lines.length * 13 + 3, lines };
    }
    const shared = (ax: number, ay: number, aw: number, ah: number, bx: number, by: number, bw: number, bh: number) => Math.max(0, Math.min(ax + aw, bx + bw) - Math.max(ax, bx)) * Math.max(0, Math.min(ay + ah, by + bh) - Math.max(ay, by));
    // (twice: the first ones didn't know yet where the later ones would go)
    for (let pass = 0; pass < 2; pass++) for (const d of named) {
      const t = d.words!, { w, h } = t;
      let least = Infinity, bx = 0, by = 0;
      for (const [i, [u, v]] of [[1, 0], [-1, 0], [0, -1], [0, 1], [1, -1], [1, 1], [-1, -1], [-1, 1]].entries()) {
        const x = d.x + (u * (w + (v ? 12 : 20))) / 2 - w / 2, y = d.y + (v * (h + (u ? 10 : 18))) / 2 - h / 2;
        let cost = i * 3;
        if (x < 3 || y < 3 || x + w > this.w - 3 || y + h > this.h - 3) cost += 9000;
        for (const q of this.dots) {
          if (q === d) continue;
          cost += shared(x, y, w, h, q.x - 8, q.y - 8, 16, 16) * 3;
          if (q.words) cost += shared(x, y, w, h, q.words.x, q.words.y, q.words.w, q.words.h) * 2;
        }
        for (const [rx, ry] of road) if (rx > x && rx < x + w && ry > y && ry < y + h) cost += 14;
        if (cost < least) { least = cost; bx = x; by = y; }
      }
      t.x = bx; t.y = by;
    }
  }
}
