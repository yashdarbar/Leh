import { placeSpot, toRealAlt, toRealKm, type Layout, type Place } from './layout';
import type { Peak } from './peaks';
import type { View } from './viewpoints';
import { makeNearest } from './polyline';

// The logbook: a page for each place on the road, with the photos you took there, the day you first came by, and what
// there is to find near it; and at the front the trips that made it to the lake. L opens it, and the game waits.
//
// It is all kept in this browser, on this computer: what is written in localStorage, the photos in IndexedDB, smaller
// than those the photo mode puts in the Downloads folder.

const $ = (id: string) => document.getElementById(id)!;
const KEPT = 'jullay.book';
/** photos to a page, trips at the front, and a photo's longer side (pixels) */
const ROOM = 8, TRIPS = 30, LONG = 1600;

/** What an arrival at the lake is remembered by. Distances in real km, heights in m, speed in km/h. */
export interface TripNote { on: number; watch: string; light: string; km: number; secs: number; high: number; top: number }
interface Shot { id: number; page: string; name: string; sub: string; on: number; jpeg: Blob }
interface Written {
  /** the day each place was first reached, and the time it was on the road */
  reached: Record<string, { on: number; watch: string }>;
  trips: TripNote[];
  /** the photo that is stuck in large on each page (else the newest) */
  large: Record<string, number>;
  /** the day you first stopped at each viewpoint */
  views: Record<string, number>;
}

/** The photos' drawer. Where the browser won't keep any (a private window), they last until the game is closed. */
class Drawer {
  private db: Promise<IDBDatabase | null> | null = null;
  private open() {
    return (this.db ??= new Promise((done) => {
      try {
        const q = indexedDB.open('jullay', 1);
        q.onupgradeneeded = () => q.result.createObjectStore('photos', { keyPath: 'id' });
        q.onsuccess = () => done(q.result);
        q.onerror = q.onblocked = () => done(null);
      } catch { done(null); }
    }));
  }
  /** do something with the drawer; undefined if it didn't work */
  async use<T>(mode: IDBTransactionMode, what: (s: IDBObjectStore) => IDBRequest<T>): Promise<{ got: T } | undefined> {
    const db = await this.open();
    if (!db) return undefined;
    return new Promise((done) => {
      try {
        const t = db.transaction('photos', mode), q = what(t.objectStore('photos'));
        t.oncomplete = () => done({ got: q.result });
        t.onerror = t.onabort = () => done(undefined);
      } catch { done(undefined); }
    });
  }
}

interface Host {
  L: Layout;
  peaks: Peak[];
  views: View[];
  /** may it open now? */
  can: () => boolean;
  /** where you are, to open it at that page (null: at the front) */
  where: () => { x: number; z: number } | null;
  /** the game stops, or goes on */
  onOpen: () => void;
  onClose: () => void;
}

const el = (tag: string, cls = '', ...kids: (Node | string)[]) => { const e = document.createElement(tag); e.className = cls; e.append(...kids); return e; };
const button = (cls: string, act: () => void, ...kids: (Node | string)[]) => { const b = el('button', cls, ...kids); b.addEventListener('click', act); return b; };
const day = new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'long', year: 'numeric' });
const shortDay = new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
const num = (v: number) => Math.round(v).toLocaleString('en-IN');
const many = (n: number, one: string) => `${n} ${one}${n === 1 ? '' : 's'}`;
const lasted = (secs: number) => { const m = Math.round(secs / 60); return m < 1 ? `${Math.round(secs)} s` : m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${m % 60} min`; };

/** the places that are written in it, before the book itself is there (for the picture while the game loads) */
export function placesBeen(): Set<string> {
  try {
    const b = JSON.parse(localStorage.getItem(KEPT) ?? '{}') as Partial<Written> | null;
    return new Set([...Object.keys(b?.reached ?? {}), ...Object.keys(b?.views ?? {})]);
  } catch { return new Set(); }
}

export class Logbook {
  on = false;
  /** 0: the front, then one for each place */
  private page = 0;
  private book: Written;
  private shots: Shot[] = [];
  private drawer = new Drawer();
  private loaded: Promise<void> | null = null;
  /** the pictures shown on the open page (their addresses have to be given back) */
  private urls: string[] = [];
  private box = $('book');
  private left = $('book-left');
  private right = $('book-right');
  private near = makeNearest();
  /** while a leaf is being turned: have it down at once */
  private settle: (() => void) | null = null;

  constructor(private h: Host) {
    this.book = this.read();
    // (first in line, and nobody else hears a key while it is open)
    addEventListener('keydown', (e) => this.key(e), true);
    for (const n of ['pointerdown', 'pointermove', 'pointerup', 'click', 'wheel']) this.box.addEventListener(n, (e) => { e.stopPropagation(); if (n === 'click' && e.target === this.box) this.close(); });
    $('book-prev').addEventListener('click', () => this.turn(-1));
    $('book-next').addEventListener('click', () => this.turn(1));
    $('book-close').addEventListener('click', () => this.close());
  }

  private read(): Written {
    const none: Written = { reached: {}, trips: [], large: {}, views: {} };
    try {
      const b = JSON.parse(localStorage.getItem(KEPT) ?? '{}') as Partial<Written> | null, known = (v: unknown) => !!v && typeof v === 'object';
      return { reached: known(b?.reached) ? b!.reached! : none.reached, trips: Array.isArray(b?.trips) ? b!.trips! : none.trips, large: known(b?.large) ? b!.large! : none.large, views: known(b?.views) ? b!.views! : none.views };
    } catch { return none; }
  }
  private write() { try { localStorage.setItem(KEPT, JSON.stringify(this.book)); } catch { /* (no room: it lasts until the game is closed) */ } }

  /** have you come by this place, or stopped at this viewpoint? (for the map) */
  been(name: string) { return !!this.book.reached[name] || !!this.book.views[name]; }

  // --- what goes into it ---------------------------------------------------------
  /** you have come by a place; watch: what time it is on the road */
  reach(name: string, watch: string) {
    if (this.book.reached[name]) return;
    this.book.reached[name] = { on: Date.now(), watch };
    this.write();
  }

  /** you have stopped at a viewpoint */
  see(name: string) {
    if (this.book.views[name]) return;
    this.book.views[name] = Date.now();
    this.write();
  }

  /** you have reached the lake */
  trip(note: TripNote) {
    this.book.trips.push(note);
    this.book.trips.splice(0, this.book.trips.length - TRIPS);
    this.write();
  }

  /** the place whose page a spot belongs to: the nearest along the road */
  private placeAt(x: number, z: number): Place {
    const { roads, places } = this.h.L, s = roads.nearest(x, z, 12000, this.near) ? this.near.s : 0;
    return places.reduce((a, b) => (roads.apart(placeSpot(b), s) < roads.apart(placeSpot(a), s) ? b : a));
  }

  /** Stick a photo in: what is on this canvas now, taken at x, z, with these words under it. Says what became of it. */
  async keep(from: HTMLCanvasElement, x: number, z: number, [name, sub]: [string, string]): Promise<string> {
    const k = Math.min(1, LONG / Math.max(from.width, from.height)), c = document.createElement('canvas');
    c.width = Math.round(from.width * k); c.height = Math.round(from.height * k);
    const g = c.getContext('2d', { alpha: false })!;
    g.imageSmoothingQuality = 'high';
    g.drawImage(from, 0, 0, c.width, c.height); // (at once: the canvas it comes from goes on being drawn on)
    const jpeg = await new Promise<Blob | null>((done) => c.toBlob(done, 'image/jpeg', 0.88));
    if (!jpeg) return 'It could not be put in the logbook';
    await this.load();
    const page = this.placeAt(x, z).name, on = Date.now(), shot: Shot = { id: Math.max(on, ...this.shots.map((s) => s.id + 1)), page, name, sub, on, jpeg };
    const liked = this.book.large[page];
    this.shots.push(shot);
    this.book.large[page] = shot.id;
    this.write();
    const safe = await this.drawer.use('readwrite', (s) => s.put(shot));
    // a full page: the oldest makes room (it is still in the Downloads folder), but not the one that was large until now
    const here = this.photosOf(page);
    if (here.length > ROOM) this.out(here.filter((s) => s.id !== liked).at(-1)!);
    if (!safe) return 'This browser won\'t keep photos: it is in the logbook (L) only until you close the game';
    void navigator.storage?.persist?.().catch(() => false);
    return `It is in your logbook too, on the page for ${page} (L)`;
  }

  /** the photos on a page, the newest first */
  private photosOf(page: string) { return this.shots.filter((s) => s.page === page).sort((a, b) => b.id - a.id); }

  private out(shot: Shot) {
    this.shots = this.shots.filter((s) => s !== shot);
    if (this.book.large[shot.page] === shot.id) { delete this.book.large[shot.page]; this.write(); }
    void this.drawer.use('readwrite', (s) => s.delete(shot.id));
  }

  private load() {
    return (this.loaded ??= this.drawer.use('readonly', (s) => s.getAll() as IDBRequest<Shot[]>).then((r) => { if (r) this.shots = r.got; }));
  }

  // --- leafing through it ----------------------------------------------------------
  private key(e: KeyboardEvent) {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (!this.on) {
      if (e.code !== 'KeyL' || e.repeat || !this.h.can()) return;
      e.stopImmediatePropagation();
      this.open();
      return;
    }
    e.stopImmediatePropagation();
    if (e.repeat && this.settle) return; // (a key held down: one leaf after the other)
    if (e.code === 'KeyL' || e.code === 'Escape') { if (!e.repeat) this.close(); }
    else if (e.code === 'ArrowLeft' || e.code === 'KeyA' || e.code === 'PageUp') this.turn(-1);
    else if (e.code === 'ArrowRight' || e.code === 'KeyD' || e.code === 'PageDown') this.turn(1);
    else if (e.code === 'Home') this.show(0, true);
  }

  /** it opens at the place where you are, or at the front */
  open() {
    if (this.on) return;
    this.on = true;
    this.box.classList.add('on');
    this.h.onOpen();
    const at = this.h.where(), place = at && this.placeAt(at.x, at.z);
    this.show(place && this.hasSome(place) ? this.h.L.places.indexOf(place) + 1 : 0);
    void this.load().then(() => { if (this.on) this.show(this.page); });
  }

  /** is anything of yours on this place's page? */
  private hasSome(p: Place) {
    const { reached, large, views } = this.book;
    return !!reached[p.name] || large[p.name] !== undefined || this.photosOf(p.name).length > 0 || this.viewsOf(p).some((v) => views[v.name]);
  }
  private viewsOf(p: Place) { return this.h.views.filter((v) => this.placeAt(v.x, v.z) === p); }

  close() {
    if (!this.on) return;
    this.on = false;
    this.box.classList.remove('on');
    this.settle?.();
    this.tidy();
    this.h.onClose();
  }

  private turn(by: number) { this.show(this.page + by, true); }

  private tidy(urls = this.urls.splice(0)) { for (const u of urls) URL.revokeObjectURL(u); }

  /** Open it at a page; leaf: by turning a leaf over, if it isn't open there already. */
  private show(page: number, leaf = false) {
    const { places } = this.h.L, { left, right } = this, from = this.page, to = Math.min(places.length, Math.max(0, page));
    if (leaf && to === from) return;
    this.settle?.();
    // (where there is only one column, or by someone's own settings nothing should move about, it is simply there)
    const turns = leaf && !matchMedia('(max-width: 860px), (prefers-reduced-motion: reduce)').matches;
    const was = [left, right].map((p) => ({ kids: [...p.childNodes], down: p.scrollTop })), urls = this.urls.splice(0);
    if (!turns) this.tidy(urls);
    this.page = to;
    if (this.page) this.placePage(places[this.page - 1]); else this.front();
    $('book-no').textContent = this.page ? `${this.page} of ${places.length}` : 'The front';
    $('book-prev').classList.toggle('off', this.page === 0);
    $('book-next').classList.toggle('off', this.page === places.length);
    if (to !== from) left.scrollTop = right.scrollTop = 0;
    if (turns) this.over(to > from, was, urls);
  }

  /** Turn a leaf over, on or back (index.html has how it moves). On its front is the right page of where the book was open or will
   *  be, whichever comes first in it, and on its back the left page of the other. */
  private over(on: boolean, was: { kids: Node[]; down: number }[], urls: string[]) {
    const page = [this.left, this.right], now = page.map((p) => [...p.childNodes]), face = [el('div', 'page'), el('div', 'page')];
    const leaf = el('div', 'leaf', el('div', 'face front', face[1]), el('div', 'face', face[0])), all = el('div', on ? 'turning' : 'turning back', el('i'), el('i'), leaf);
    all.inert = true;
    // the side it comes down on has its old page until then, and the new one is on the leaf; the other side's old page goes with it
    const to = on ? 0 : 1, off = 1 - to;
    face[to].append(...now[to]);
    page[to].append(...was[to].kids);
    face[off].append(...was[off].kids);
    page[0].parentElement!.after(all);
    page[to].scrollTop = was[to].down;
    face[off].scrollTop = was[off].down;
    const late = setTimeout(() => this.settle?.(), 1500);
    this.settle = () => {
      this.settle = null;
      clearTimeout(late);
      page[to].replaceChildren(...now[to]);
      page[to].scrollTop = 0;
      all.remove();
      this.tidy(urls);
    };
    leaf.addEventListener('animationend', (e) => { if (e.target === leaf && !e.pseudoElement) this.settle?.(); });
  }

  private picture(shot: Shot, cls: string) {
    const i = document.createElement('img'), url = URL.createObjectURL(shot.jpeg);
    this.urls.push(url);
    i.className = cls; i.src = url; i.alt = `${shot.name}, ${shot.sub}`;
    return i;
  }

  private front() {
    const { L, peaks, views } = this.h, { reached, trips } = this.book;
    this.left.replaceChildren(
      el('h2', '', 'Logbook'),
      el('p', 'under', 'Leh to Pangong Tso, over Chang La'),
      el('div', 'places', ...L.places.map((p, i) => {
        const n = this.photosOf(p.name).length, been = !!reached[p.name];
        return button(been ? 'been' : '', () => this.show(i + 1, true), el('i', '', been ? '✓' : ''), el('b', '', p.name), el('span', '', n ? many(n, 'photo') : been ? '' : `km ${num(toRealKm(L.roads.fromLeh(p.s)))}`));
      })),
    );
    const been = L.places.filter((p) => reached[p.name]).length, tops = peaks.filter((p) => p.reached).length, seen = views.filter((v) => this.book.views[v.name]).length;
    this.right.replaceChildren(
      el('h3', '', 'So far'),
      this.table([['Places', `${been} of ${L.places.length}`], ['Viewpoints', `${seen} of ${views.length}`], ['Summits', `${tops} of ${peaks.length}`], ['Photos', String(this.shots.length)]]),
      el('h3', '', 'Trips to the lake'),
      ...(trips.length ? [el('div', 'trips', ...[...trips].reverse().map((t) => el('div', '',
        el('b', '', shortDay.format(t.on)),
        el('span', '', `You reached the lake at ${t.watch}${t.light}. ${num(t.km)} km in ${lasted(t.secs)}, up to ${num(t.high)} m, and ${num(t.top)} km/h at the most.`))))]
        : [el('p', 'hint', 'None yet. The first is written down here when you reach Spangmik, by the lake.')]),
    );
  }

  private table(rows: [string, string][]) { return el('div', 'facts', ...rows.flatMap(([k, v]) => [el('span', '', k), el('b', '', v)])); }

  private placePage(p: Place) {
    const { L, peaks } = this.h, here = this.photosOf(p.name), been = this.book.reached[p.name];
    const large = here.find((s) => s.id === this.book.large[p.name]) ?? here[0];
    if (large) {
      let sure = false;
      const out = button('out', () => { if (!sure) { sure = true; out.textContent = 'Sure? Click again to take it out'; return; } this.out(large); this.show(this.page); }, 'Take this photo out');
      this.left.replaceChildren(
        el('figure', '', this.picture(large, ''), el('figcaption', '', el('b', '', large.name), ` ${large.sub}`, el('span', '', day.format(large.on)))),
        ...(here.length > 1 ? [el('div', 'strip', ...here.map((s) => button(s === large ? 'now' : '', () => { this.book.large[p.name] = s.id; this.write(); this.show(this.page); }, this.picture(s, ''))))] : []),
        out,
      );
    } else this.left.replaceChildren(el('div', 'empty', el('b', '', 'No photo yet'), el('span', '', been ? 'Drive here, press K, and take one' : 'There is room for one here')));

    // (a hill has its place's name: "Shey Ri", "Chang Kangri")
    const short = p.name.replace(/ (La|Tso)$/, ''), tops = peaks.filter((q) => q.name.replace(/ (Ri|Kangri)$/, '') === short);
    const line = (done: boolean, what: string, how: string) => el('div', done ? 'done' : '', el('i', '', done ? '✓' : ''), el('b', '', what), el('span', '', how));
    const alt = `${num(Math.round(toRealAlt(L.roads.at(p.s && placeSpot(p))[1]) / 10) * 10)} m`;
    this.right.replaceChildren(
      el('h2', '', p.name),
      el('p', 'under', p.sub),
      ...(been ? [el('div', 'stamp', el('b', '', p.name), el('span', '', alt), el('span', '', shortDay.format(been.on)))] : []),
      el('p', '', been ? `First reached on ${day.format(been.on)}, at ${been.watch} on the road.` : `Not reached yet. It lies ${num(toRealKm(L.roads.fromLeh(p.s)))} km from Leh.`),
      el('h3', '', 'Near here'),
      el('div', 'finds',
        ...this.viewsOf(p).map((v) => ((on) => line(!!on, v.name, `Viewpoint at km ${num(toRealKm(L.roads.fromLeh(v.s)))}, ${on ? `stopped there on ${shortDay.format(on)}` : 'not stopped at yet'}`))(this.book.views[v.name])),
        ...tops.map((t) => line(t.reached, t.name, `${num(t.alt)} m, ${t.reached ? 'climbed' : 'not climbed yet'}`))),
    );
  }
}
