import { fineness, PHONE } from './quality';
import type { Layout } from './layout';
import { placeSpot, toRealKm } from './layout';
import { drawPin, OTHERS } from './goal';
import { Taps } from './touch';

/** the little map, as wide as this (px): on a phone there is less room */
const MAP = PHONE ? 160 : 260;
const $ = (id: string) => document.getElementById(id)!;

export class Hud {
  private speed = $('speed');
  private alt = $('alt');
  private remain = $('remain');
  private banner = $('banner');
  private bannerName = $('banner-name');
  private bannerSub = $('banner-sub');
  private countBox = $('count');
  private countLines = ['count-over', 'count-main', 'count-sub'].map($);
  private countWas = '';
  private msg = $('msg');
  private gear = $('gear');
  private gearRow = $('gears-row');
  private rpmBar = $('rpmbar').firstElementChild as HTMLElement;
  private rpmText = $('rpm');
  private pedal = $('pedal').firstElementChild as HTMLElement;
  private firstBox = $('first');
  private promptBox = $('prompt');
  private promptWas: string | null = null;
  /** on a phone the prompt is made of buttons (touch.ts): what it says, and what is beside it */
  private taps = PHONE ? new Taps(this.promptBox) : null;
  private said: [string, string][] = [];
  private beside: [string, string][] = [];
  private clockText = $('clock');
  private clockWas = '';
  private thousands = new Intl.NumberFormat('en-IN');
  private map = $('minimap') as HTMLCanvasElement;
  private base = document.createElement('canvas');
  private bannerTimer = 0;
  private msgTimer = 0;
  private proj: (x: number, z: number) => [number, number];
  private land = document.createElement('canvas');

  constructor(private L: Layout) {
    const W = MAP, H = Math.round(MAP * 0.6), dpr = fineness();
    for (const c of [this.map, this.base]) { c.width = W * dpr; c.height = H * dpr; }
    this.map.style.width = `${W}px`;
    this.map.style.height = `${H}px`;
    let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
    for (const r of L.roads.lines) for (let i = 0; i < r.n; i += 8) {
      x0 = Math.min(x0, r.x[i]); x1 = Math.max(x1, r.x[i]);
      z0 = Math.min(z0, r.z[i]); z1 = Math.max(z1, r.z[i]);
    }
    const pad = 14 * dpr;
    const sc = Math.min((W * dpr - 2 * pad) / (x1 - x0), (H * dpr - 2 * pad) / (z1 - z0 + 80));
    const ox = (W * dpr - (x1 - x0) * sc) / 2, oz = (H * dpr - (z1 - z0) * sc) / 2;
    this.proj = (x, z) => [ox + (x - x0) * sc, oz + (z - z0) * sc];

    const ctx = this.base.getContext('2d')!;
    ctx.lineCap = ctx.lineJoin = 'round';
    const line = (xs: Float32Array, zs: Float32Array, n: number, step: number) => {
      ctx.beginPath();
      for (let i = 0; i < n; i += step) {
        const [px, pz] = this.proj(xs[i], zs[i]);
        if (i === 0) ctx.moveTo(px, pz); else ctx.lineTo(px, pz);
      }
      ctx.stroke();
    };
    ctx.strokeStyle = 'rgba(70,170,200,0.85)';
    ctx.lineWidth = L.lakeHalfWidth * 2 * sc;
    line(L.lake.x, L.lake.z, L.lake.n, 4);
    ctx.strokeStyle = 'rgba(120,160,170,0.8)';
    ctx.lineWidth = 2 * dpr;
    line(L.indus.x, L.indus.z, L.indus.n, 4);
    ctx.strokeStyle = 'rgba(255,248,235,0.95)';
    ctx.lineWidth = 2.6 * dpr;
    line(L.road.x, L.road.z, L.road.n, 6);
    ctx.lineWidth = 1.8 * dpr;
    for (const r of [L.side.road, ...L.roads.branches.map((b) => b.road)]) line(r.x, r.z, r.n, 6);
    ctx.font = `${10 * dpr}px system-ui, sans-serif`;
    for (const p of L.places) {
      if (!(PHONE ? ['Leh', 'Chang La', 'Spangmik'] : ['Leh', 'Khardung La', 'Karu', 'Hemis', 'Upshi', 'Chang La', 'Tangtse', 'Spangmik', 'Spangmik Top']).includes(p.name)) continue;
      const q = L.roads.at(placeSpot(p));
      const [px, pz] = this.proj(q[0], q[2]);
      ctx.fillStyle = '#ffd36b';
      ctx.beginPath(); ctx.arc(px, pz, 2.6 * dpr, 0, 7); ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.9)';
      const w = ctx.measureText(p.name).width, room = p.name !== 'Hemis' && px + 5 * dpr + w < (W - 4) * dpr; // (Karu's name is on the right of Hemis)
      ctx.fillText(p.name, room ? px + 5 * dpr : Math.min(px - 5 * dpr, (W - 4) * dpr) - w, pz - 4 * dpr);
    }
  }

  /** the summits on the little map: outlined, and filled in once you have been there */
  drawMap(peaks: { x: number; z: number; reached: boolean }[]) {
    const dpr = this.base.width / MAP, c = this.base.getContext('2d')!;
    if (!this.land.width || this.land.width !== this.base.width) { this.land.width = this.base.width; this.land.height = this.base.height; this.land.getContext('2d')!.drawImage(this.base, 0, 0); }
    c.clearRect(0, 0, this.base.width, this.base.height);
    c.drawImage(this.land, 0, 0);
    for (const p of peaks) {
      const [x, y] = this.proj(p.x, p.z), r = 3.6 * dpr;
      c.beginPath(); c.moveTo(x, y - r); c.lineTo(x + r, y + r * 0.8); c.lineTo(x - r, y + r * 0.8); c.closePath();
      c.lineWidth = 1.1 * dpr; c.strokeStyle = p.reached ? '#ffd36b' : 'rgba(255,255,255,0.65)'; c.stroke();
      if (p.reached) { c.fillStyle = '#ffd36b'; c.fill(); }
    }
  }

  /** the marker from the big map, on the little one too */
  mark(at: { x: number; z: number } | null) { this.marked = at; this.wait = 0; }
  private marked: { x: number; z: number } | null = null;
  /** where the others are, if you drive together with some (together/) */
  others: (() => { x: number; z: number }[]) | null = null;

  showPlace(name: string, sub: string) {
    this.bannerName.textContent = name;
    this.bannerSub.textContent = sub;
    this.banner.classList.add('on');
    this.bannerTimer = 4.5;
  }

  /** midnight at the top (midnight.ts): a small line, a big one and another small one, until it is told otherwise (null: nothing) */
  count(lines: [string, string, string] | null) {
    const now = lines ? lines.join('\n') : '';
    if (now === this.countWas) return;
    this.countWas = now;
    this.countBox.classList.toggle('on', !!lines);
    if (!lines) return; // (it fades out with its words still on it)
    lines.forEach((l, i) => { this.countLines[i].textContent = l; });
    this.countBox.classList.toggle('number', lines[1].length < 3);
  }

  /** nothing is being said just now */
  get quiet() { return this.msgTimer <= 0 && this.bannerTimer <= 0; }

  message(text: string, secs = 3) {
    this.msg.textContent = text;
    this.msg.classList.add('on');
    this.msgTimer = secs;
  }

  /** a line at the foot of the screen that stays: what a key would do now, and maybe others, or what is going on (null: nothing) */
  prompt(text: string | null, key = '', ...then: [text: string, key: string][]) {
    const now = text === null ? null : text + key + then.join();
    if (now === this.promptWas) return;
    this.promptWas = now;
    if (this.taps) { this.said = text === null ? [] : [[text, key], ...then]; return this.tapped(); }
    this.promptBox.classList.toggle('on', text !== null);
    if (text === null) return; // (it fades out with its words still on it)
    const line = (t: string, key: string) => { const k = document.createElement('kbd'); k.textContent = key; return key ? [k, ` ${t}`] : [t]; };
    this.promptBox.replaceChildren(...line(text, key), ...then.flatMap((t) => ['\u2003\u2002', ...line(...t)]));
  }

  /** a phone's own buttons beside it: for keys that a computer has no need to show all the time */
  also(parts: [text: string, key: string][]) {
    if (!this.taps || parts.join() === this.beside.join()) return;
    this.beside = parts;
    this.tapped();
  }
  private tapped() {
    const all = [...this.said, ...this.beside];
    this.promptBox.classList.toggle('on', all.length > 0);
    if (all.length) this.taps!.show(all); // (else it fades out with its words still on it)
  }

  /** in camp: the gauges and the little map go away. about: you walk about in it */
  camped(on: boolean, about = false) { document.body.classList.toggle('camped', on); document.body.classList.toggle('about', on && about); }
  /** on foot: of the gauges only the height and the way still to go */
  walking(on: boolean) { document.body.classList.toggle('walking', on); }

  /** the few keys to begin with */
  first(on: boolean) { this.firstBox.classList.toggle('on', on); }

  /** the time of day, as on a watch */
  clock(watch: string, stopped: boolean) {
    const t = stopped ? `${watch} (stopped)` : watch;
    if (t !== this.clockWas) this.clockText.textContent = this.clockWas = t;
  }

  /** the gear, the engine speed (a bar that turns red near the limiter), and how far down the pedal is: gold the throttle, red the brake */
  drive(gear: string, rpm: number, gas: number, brake: number, [full, red]: [number, number]) {
    if (!this.fresh) return;
    this.gear.textContent = gear;
    this.rpmText.textContent = String(Math.round(rpm / 50) * 50);
    const k = Math.min(1, rpm / full);
    this.rpmBar.style.width = `${(k * 100).toFixed(1)}%`;
    this.rpmBar.style.background = rpm > red ? '#ff5a3c' : 'var(--gold)';
    this.pedal.style.transform = `scaleY(${(brake > 0.02 ? brake : gas).toFixed(2)})`;
    this.pedal.style.background = brake > 0.02 ? '#ff5a3c' : 'var(--gold)';
  }

  /** all the gears it has, and how high it may go (gears.ts) */
  gears(all: number, most: number) {
    this.gearRow.replaceChildren(...Array.from({ length: all }, (_, i) => {
      const g = document.createElement('i');
      g.textContent = String(i + 1);
      g.className = i + 1 === most ? 'most' : i + 1 > most ? 'over' : '';
      return g;
    }));
  }

  /** the page is only touched some ten times a second: every change to it costs the browser a layout and a repaint */
  private fresh = true;
  private wait = 0;

  update(dt: number, kmh: number, altM: number, s: number, x: number, z: number, yaw: number) {
    if (this.bannerTimer > 0 && (this.bannerTimer -= dt) <= 0) this.banner.classList.remove('on');
    if (this.msgTimer > 0 && (this.msgTimer -= dt) <= 0) this.msg.classList.remove('on');
    this.fresh = (this.wait -= dt) <= 0;
    if (!this.fresh) return;
    this.wait = 0.09;
    const put = (e: HTMLElement, t: string) => { if (e.textContent !== t) e.textContent = t; };
    put(this.speed, String(Math.round(kmh)));
    put(this.alt, this.thousands.format(Math.round(altM)));
    put(this.remain, toRealKm(this.L.roads.apart(s, this.L.road.length)).toFixed(0));

    const ctx = this.map.getContext('2d')!;
    ctx.clearRect(0, 0, this.map.width, this.map.height);
    ctx.drawImage(this.base, 0, 0);
    const dpr = this.map.width / MAP, rim = 9 * dpr;
    // (off the little map's edge, the arrow waits at its rim)
    const inside = (q: [number, number]) => [Math.min(this.map.width - rim, Math.max(rim, q[0])), Math.min(this.map.height - rim, Math.max(rim, q[1]))];
    if (this.marked) { const [mx, my] = inside(this.proj(this.marked.x, this.marked.z)); drawPin(ctx, mx, my, 0.62 * dpr); }
    for (const o of this.others?.() ?? []) {
      const [ox, oz] = this.proj(o.x, o.z);
      ctx.beginPath(); ctx.arc(ox, oz, 3.4 * dpr, 0, 7);
      ctx.fillStyle = OTHERS; ctx.fill();
      ctx.lineWidth = 1.2 * dpr; ctx.strokeStyle = '#fff'; ctx.stroke();
    }
    const [px, pz] = inside(this.proj(x, z));
    ctx.save();
    ctx.translate(px, pz);
    ctx.rotate(-yaw + Math.PI);
    ctx.fillStyle = '#ff5a3c';
    ctx.strokeStyle = '#fff';
    ctx.lineWidth = 1.2 * dpr;
    ctx.beginPath();
    ctx.moveTo(0, -7 * dpr); ctx.lineTo(5 * dpr, 6 * dpr); ctx.lineTo(0, 3 * dpr); ctx.lineTo(-5 * dpr, 6 * dpr); ctx.closePath();
    ctx.fill(); ctx.stroke();
    ctx.restore();
  }
}
