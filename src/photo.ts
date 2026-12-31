import * as THREE from 'three';
import type { Clock } from './clock';
import type { Ride } from './ride';
import { fineness, PHONE, worded } from './quality';
import { DAY_LENGTH } from './daytime';

// The photo mode: the game stops, and the camera comes loose. It flies where you like, the sun goes where you put it,
// and the picture is saved on this computer far larger than the screen shows it. The moment you leave, everything is as
// it was: the jeep, the hour, the way you were looking.
//
// The world stands still here, so the picture has all the time it wants: upscale.ts puts it together out of many frames,
// and for the saved one it is given a sheet the size of a 4K screen and SHOTS frames to fill it.

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const { clamp, degToRad, radToDeg, smoothstep } = THREE.MathUtils;

/** the angle the zoom counts from: the chase camera's, standing still */
const PLAIN = Math.tan(degToRad(26));
const ZOOM: [number, number] = [0.6, 9];
/** how far from you (m), and how high over the ground, it may fly */
const FAR = 600, HIGH = 260;
/** the saved picture's longer side (pixels), how large it is drawn for that, and out of how many frames */
const LONG = 3840, DRAWN = { low: 2304, high: 3072 }, SHOTS = 72;

interface Host {
  camera: THREE.PerspectiveCamera;
  renderer: THREE.WebGLRenderer;
  jeep: Ride;
  /** where you are: in the jeep, or on foot */
  at: () => THREE.Vector3;
  day: Clock;
  low: boolean;
  /** the canvas's dots to one of the page's, when no picture is being saved */
  ratio: () => number;
  /** may it open now? */
  can: () => boolean;
  /** the height of the ground, or of the water on it */
  floor: (x: number, z: number) => number;
  /** what to write on the picture: the place, and a line under it */
  label: (at: THREE.Vector3) => [string, string];
  /** how far off what stands at this spot of the screen is (0..1 across and up) */
  far: (u: number, v: number) => number;
  /** the picture goes into the logbook too, without the frame (at once: the canvas is drawn on afterwards). Says how that went */
  keep: (picture: HTMLCanvasElement, at: THREE.Vector3, label: [string, string]) => Promise<string>;
  /** the game stops, or goes on */
  onOpen: () => void;
  onClose: () => void;
  /** a phone's: where the thumb pushes it, ahead and to the left (together no more than 1), and up (1) or down (-1) */
  thumb?: () => { ahead: number; left: number; rise: number };
}

const _f = new THREE.Vector3(), _r = new THREE.Vector3(), _w = new THREE.Vector3();

export class Photo {
  on = false;
  /** how bright, and how much out of focus what is near and far gets (0..1) */
  bright = 1;
  blur = 0;
  /** frames still to draw of the picture being saved (0: none) */
  private left = 0;
  private sized = false;
  private keys = new Set<string>();
  private go = new THREE.Vector3();
  private yaw = 0;
  private pitch = 0;
  private roll = 0;
  private zoom = 1;
  /** what the lens is on */
  private sharp = new THREE.Vector3();
  private was = { time: 0, fov: 60, near: 0.4 };
  private moved = false;
  private showJeep = true;
  private framed = false;
  private drawn = '';
  private noteTimer = 0;

  private box = $('photo');
  private sheet = $<HTMLCanvasElement>('photo-frame');
  private ring = $('photo-focus');
  private note = $('photo-note');
  private time = $<HTMLInputElement>('photo-time');
  private inZoom = $<HTMLInputElement>('photo-zoom');
  private inBlur = $<HTMLInputElement>('photo-blur');
  private inLight = $<HTMLInputElement>('photo-light');
  private inTilt = $<HTMLInputElement>('photo-tilt');
  private inFrame = $<HTMLInputElement>('photo-framed');
  private inJeep = $<HTMLInputElement>('photo-jeep');

  constructor(private h: Host) {
    // (first in line, and nobody else hears a key while the game stands still)
    addEventListener('keydown', (e) => this.key(e), true);
    addEventListener('keyup', (e) => this.keys.delete(e.code));
    addEventListener('blur', () => this.keys.clear());
    this.hands();
  }

  private hands() {
    const { box } = this;
    for (const n of ['pointerdown', 'pointermove', 'pointerup', 'click', 'wheel']) box.addEventListener(n, (e) => e.stopPropagation());
    // the picture itself: drag to look, click to focus, scroll to zoom
    const at = this.sheet;
    if (PHONE) this.fingers(at); else this.mouse(at);
    box.addEventListener('wheel', (e) => { if (!this.left) this.setZoom(this.zoom * Math.exp(-Math.sign(e.deltaY) * 0.09)); }, { passive: true });

    const slide = (i: HTMLInputElement, f: (v: number) => void) => {
      i.addEventListener('input', () => { f(+i.value); this.say(); });
      i.addEventListener('pointerup', () => i.blur()); // (so that the arrows fly again)
    };
    slide(this.time, (v) => { this.h.day.time = Math.min(v, DAY_LENGTH - 0.001); this.moved = true; });
    slide(this.inZoom, (v) => this.setZoom(Math.exp(v)));
    slide(this.inBlur, (v) => { this.blur = v; });
    slide(this.inLight, (v) => { this.bright = Math.pow(2, v); });
    slide(this.inTilt, (v) => { this.roll = degToRad(v); });
    this.inFrame.addEventListener('change', () => { this.framed = this.inFrame.checked; this.inFrame.blur(); });
    this.inJeep.addEventListener('change', () => { this.jeepSeen(this.inJeep.checked); this.inJeep.blur(); });
    $('photo-save').addEventListener('click', () => { $('photo-save').blur(); this.save(); });
    $('photo-close').addEventListener('click', () => { $('photo-close').blur(); this.close(); });
    if (!PHONE) return;
    const hide = document.createElement('button');
    hide.id = 'photo-hide';
    hide.textContent = 'Hide the panel';
    hide.addEventListener('click', () => { hide.blur(); this.strip(); });
    $('photo-close').after(hide);
  }

  private mouse(at: HTMLElement) {
    let held = false, way = 0;
    at.addEventListener('pointerdown', (e) => { held = true; way = 0; at.setPointerCapture(e.pointerId); });
    at.addEventListener('pointermove', (e) => {
      if (!held || this.left) return;
      way += Math.abs(e.movementX) + Math.abs(e.movementY);
      if (way < 5) return;
      const k = (2.2 * Math.tan(degToRad(this.h.camera.fov) / 2)) / innerHeight;
      this.yaw -= e.movementX * k;
      this.pitch = clamp(this.pitch - e.movementY * k, -1.5, 1.5);
    });
    at.addEventListener('pointerup', (e) => { if (held && way < 5 && !this.left) this.focusAt(e.clientX / innerWidth, 1 - e.clientY / innerHeight); held = false; });
    at.addEventListener('pointercancel', () => { held = false; });
  }

  /** one finger looks round, and a tap says what is sharp (or brings the panel back); two zoom */
  private fingers(at: HTMLElement) {
    const feet = new Map<number, { x: number; y: number }>(), TAP = 8;
    let way = 0, was = 0;
    const apart = () => { const [a, b] = [...feet.values()]; return b ? Math.hypot(a.x - b.x, a.y - b.y) : 0; };
    at.addEventListener('pointerdown', (e) => {
      if (feet.size > 1) return;
      way = feet.size ? TAP : 0;
      feet.set(e.pointerId, { x: e.clientX, y: e.clientY });
      was = apart();
      at.setPointerCapture(e.pointerId);
    });
    at.addEventListener('pointermove', (e) => {
      const f = feet.get(e.pointerId);
      if (!f) return;
      const x = e.clientX - f.x, y = e.clientY - f.y;
      f.x = e.clientX; f.y = e.clientY;
      way += Math.hypot(x, y);
      if (this.left || way < TAP) return;
      const now = apart(), k = (2.2 * Math.tan(degToRad(this.h.camera.fov) / 2)) / innerHeight;
      if (now) { if (was) this.setZoom((this.zoom * now) / was); was = now; return; }
      this.yaw -= x * k; // (as on the way: you look where the finger goes)
      this.pitch = clamp(this.pitch - y * k, -1.5, 1.5);
    });
    for (const n of ['pointerup', 'pointercancel', 'lostpointercapture'] as const) at.addEventListener(n, (e) => {
      if (!feet.delete(e.pointerId)) return;
      if (n !== 'pointerup' || feet.size || way >= TAP || this.left) return;
      if (this.bare) this.strip(); else this.focusAt(e.clientX / innerWidth, 1 - e.clientY / innerHeight);
    });
  }

  /** nothing over the picture: no panel (and a phone's buttons go with it) */
  get bare() { return this.box.classList.contains('bare'); }
  /** a picture is being put together */
  get busy() { return this.left > 0; }
  private strip() { this.tell(this.box.classList.toggle('bare') ? worded('Press H to get the panel back', 'Tap to get the panel back') : '', 2.5); }

  private key(e: KeyboardEvent) {
    if (!this.on) {
      if (e.code !== 'KeyK' || e.repeat || e.ctrlKey || e.metaKey || e.altKey || !this.h.can()) return;
      e.stopImmediatePropagation();
      this.open();
      return;
    }
    if (e.ctrlKey || e.metaKey || e.altKey) return; // (the browser's own)
    e.stopImmediatePropagation();
    const hand = document.activeElement?.tagName, slider = hand === 'INPUT', arrow = e.code.startsWith('Arrow');
    if (e.code === 'Tab' || (slider && (arrow || e.code === 'Space')) || (hand === 'BUTTON' && (e.code === 'Enter' || e.code === 'Space'))) return;
    if (arrow || e.code === 'Space') e.preventDefault();
    if (e.repeat || this.left) return;
    this.keys.add(e.code);
    if (e.code === 'KeyK' || e.code === 'Escape') this.close();
    if (e.code === 'Enter' || e.code === 'NumpadEnter') this.save();
    if (e.code === 'KeyH') this.strip();
  }

  private open() {
    const { camera, day, jeep, at } = this.h;
    this.on = true;
    this.was = { time: day.time, fov: camera.fov, near: camera.near };
    camera.getWorldDirection(_f);
    this.yaw = Math.atan2(_f.x, _f.z);
    this.pitch = Math.asin(clamp(_f.y, -1, 1));
    this.zoom = PLAIN / Math.tan(degToRad(camera.fov) / 2);
    this.roll = 0; this.blur = 0; this.bright = 1;
    this.go.set(0, 0, 0);
    this.keys.clear();
    this.sharp.copy(at()).y += 1;
    this.jeepSeen(true);
    $('photo-jeep-name').textContent = `Show the ${jeep.kind.word}`;
    this.box.classList.add('on');
    this.box.classList.remove('bare');
    document.body.classList.add('photo');
    this.say();
    this.h.onOpen();
  }

  private close() {
    if (this.left) return;
    const { camera, day } = this.h;
    this.on = false;
    this.keys.clear();
    this.jeepSeen(true);
    day.time = this.was.time;
    camera.near = this.was.near;
    camera.fov = this.was.fov;
    camera.updateProjectionMatrix();
    this.box.classList.remove('on');
    document.body.classList.remove('photo');
    this.h.onClose();
  }

  /** (by layers: a hidden lamp would change the number of lights, and every surface's shader with it) */
  private jeepSeen(on: boolean) {
    this.showJeep = on;
    this.inJeep.checked = on;
    const { group, shade } = this.h.jeep;
    for (const g of [group, shade]) g.traverse((o) => { if ((o as THREE.Mesh).isMesh) o.layers.set(on ? 0 : 7); });
  }
  /** the frame that is kept */
  get last() { return this.left === 1; }
  /** the blur for this frame (while a picture is being put together it is left for the last one) */
  get lens() { return this.left > 1 ? 0 : this.blur; }
  /** the jeep's lamps go with it */
  get lamps() { return this.showJeep ? 1 : 0; }

  private setZoom(z: number) { this.zoom = clamp(z, ZOOM[0], ZOOM[1]); this.say(); }

  private focusAt(u: number, v: number) {
    const { camera, far } = this.h, d = clamp(far(u, v), 0.3, 6000);
    const y = Math.tan(degToRad(camera.fov) / 2), x = y * camera.aspect;
    this.sharp.set((u * 2 - 1) * x * d, (v * 2 - 1) * y * d, -d).applyMatrix4(camera.matrixWorld);
    this.ring.style.left = `${u * 100}%`;
    this.ring.style.top = `${(1 - v) * 100}%`;
    this.ring.classList.remove('on');
    void this.ring.offsetWidth; // (so that it starts over)
    this.ring.classList.add('on');
    if (!this.blur) this.tell('Sharp here. Move the Blur slider to soften the rest', 3);
  }
  /** how far off the picture is sharp, along the view (m) */
  get focus() {
    const { camera } = this.h, d = _w.copy(this.sharp).sub(camera.position).dot(camera.getWorldDirection(_f));
    return d > 0.3 ? d : 2000;
  }

  private tell(text: string, secs = 3) {
    if (text) this.note.textContent = text;
    this.note.classList.toggle('on', !!text);
    this.noteTimer = secs;
  }

  /** the sliders and what they say */
  private say() {
    const { day } = this.h, put = (i: HTMLInputElement, v: number) => { if (document.activeElement !== i) i.value = String(v); };
    put(this.time, day.time); put(this.inZoom, Math.log(this.zoom)); put(this.inBlur, this.blur); put(this.inLight, Math.log2(this.bright)); put(this.inTilt, radToDeg(this.roll));
    $('photo-time-v').textContent = day.watch;
    $('photo-zoom-v').textContent = `${this.zoom.toFixed(1)}×`;
    $('photo-blur-v').textContent = this.blur ? `${Math.round(this.blur * 100)}%` : 'off';
    $('photo-light-v').textContent = `${this.bright >= 1 ? '+' : '−'}${Math.abs(Math.log2(this.bright)).toFixed(1)}`;
    $('photo-tilt-v').textContent = `${Math.round(radToDeg(this.roll))}°`;
  }

  private save() {
    if (this.left) return;
    this.left = SHOTS;
    this.box.classList.add('saving');
  }

  /**
   * Once a frame, before anything is drawn: the camera, and the sheet it is drawn on. Returns whether the sun has moved.
   */
  update(dt: number) {
    const { camera, renderer, floor } = this.h, me = this.h.at();
    if (this.noteTimer > 0 && (this.noteTimer -= dt) <= 0) this.note.classList.remove('on');
    // the sheet: large while a picture is being saved, and back again when it is done
    if (this.left) {
      const side = Math.max(innerWidth, innerHeight), k = Math.min(Math.max(LONG / side, devicePixelRatio), renderer.capabilities.maxTextureSize / side);
      const w = Math.round(innerWidth * k), h = Math.round(innerHeight * k), c = renderer.domElement;
      if (c.width !== w || c.height !== h || !this.sized) { // (or the window has changed its size meanwhile: from the start)
        renderer.setPixelRatio(1);
        renderer.setSize(w, h, false);
        this.sized = true;
        this.left = SHOTS;
      }
    } else if (this.sized) {
      renderer.setPixelRatio(this.h.ratio());
      renderer.setSize(innerWidth, innerHeight);
      this.sized = false;
    }

    const has = (...k: string[]) => (k.some((c) => this.keys.has(c)) ? 1 : 0), p = camera.position;
    if (!this.left) {
      // flying: slowly by the ground, quicker high up
      const over = p.y - floor(p.x, p.z), thumb = this.h.thumb?.();
      // (a phone has no Shift: there it is the last bit of the way to the edge that makes it quick)
      const pace = clamp(3 + over * 0.45, 4, 45) * (has('ShiftLeft', 'ShiftRight') ? 4 : 1 + (thumb ? 2 * Math.hypot(thumb.ahead, thumb.left) ** 4 : 0));
      const ahead = has('KeyW', 'ArrowUp') - has('KeyS', 'ArrowDown') + (thumb?.ahead ?? 0), side = has('KeyD', 'ArrowRight') - has('KeyA', 'ArrowLeft') - (thumb?.left ?? 0), up = has('KeyE', 'Space') - has('KeyQ') + (thumb?.rise ?? 0);
      _f.set(Math.sin(this.yaw) * Math.cos(this.pitch), Math.sin(this.pitch), Math.cos(this.yaw) * Math.cos(this.pitch));
      _r.set(-Math.cos(this.yaw), 0, Math.sin(this.yaw));
      _w.set(0, up, 0).addScaledVector(_f, ahead).addScaledVector(_r, side);
      if (_w.lengthSq() > 1) _w.normalize();
      this.go.lerp(_w.multiplyScalar(pace), Math.min(1, dt * 7));
      if (this.go.lengthSq() < 1e-4) this.go.set(0, 0, 0); // (quite still, for the picture to settle)
      p.addScaledVector(this.go, dt);
      const dx = p.x - me.x, dz = p.z - me.z, d = Math.hypot(dx, dz);
      if (d > FAR) { p.x = me.x + (dx / d) * FAR; p.z = me.z + (dz / d) * FAR; }
      const y = floor(p.x, p.z);
      p.y = clamp(p.y, y + 0.35, Math.max(y, me.y) + HIGH);
    }
    camera.fov = 2 * radToDeg(Math.atan(PLAIN / this.zoom));
    camera.near = 0.2;
    camera.updateProjectionMatrix();
    camera.up.set(0, 1, 0);
    camera.rotation.set(this.pitch, this.yaw + Math.PI, this.roll, 'YXZ');
    camera.updateMatrixWorld();
    this.drawSheet();
    const moved = this.moved;
    this.moved = false;
    return moved;
  }

  /** what the shadow map should be round: the jeep (or you, on foot), or whatever is looked at once that is left behind */
  middle(out: THREE.Vector3) {
    const { camera, floor } = this.h, me = this.h.at(), k = smoothstep(camera.position.distanceTo(me), 38, 75);
    if (k === 0) return out.copy(me);
    camera.getWorldDirection(_f).setY(0).normalize();
    _w.copy(camera.position).addScaledVector(_f, 24);
    _w.y = floor(_w.x, _w.z);
    return out.copy(me).lerp(_w, k);
  }

  /** how large the scene is drawn, as a part of the picture's size */
  scale(plain: number) {
    if (!this.left) return plain;
    const { renderer, low } = this.h, c = renderer.domElement;
    return Math.min(1, (low ? DRAWN.low : DRAWN.high) / Math.max(c.width, c.height));
  }

  /** straight after the frame has been drawn (a WebGL canvas keeps its picture no longer than that) */
  after() {
    if (!this.left) return;
    if (--this.left > 0) { if (this.left % 6 === 0) this.tell(`Taking the picture… ${Math.round((1 - this.left / SHOTS) * 100)}%`, 9); return; }
    this.box.classList.remove('saving');
    const src = this.h.renderer.domElement, c = document.createElement('canvas'), at = this.h.camera.position, label = this.h.label(at), [name] = label;
    c.width = src.width; c.height = src.height;
    const x = c.getContext('2d', { alpha: false })!;
    x.drawImage(src, 0, 0);
    const kept = this.h.keep(c, at, label);
    if (this.framed) this.frame(x, c.width, c.height);
    c.toBlob((b) => {
      if (!b) return this.tell('The picture could not be saved', 5);
      const a = document.createElement('a'), d = new Date(), two = (n: number) => String(n).padStart(2, '0');
      a.href = URL.createObjectURL(b);
      a.download = `Haven - ${name} - ${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())} ${two(d.getHours())}.${two(d.getMinutes())}.${two(d.getSeconds())}.jpg`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 60000);
      const saved = `Saved in your ${worded('Downloads folder', 'downloads')} (${c.width} × ${c.height})`;
      this.tell(saved, 5);
      kept.then((how) => { if (!this.left) this.tell(`${saved}. ${how}`, 6); }, (e) => console.warn('not in the logbook:', e));
    }, 'image/jpeg', 0.95);
  }

  /** the frame on the screen, just as it will be on the picture */
  private drawSheet() {
    const c = this.sheet, k = fineness(), w = Math.round(innerWidth * k), h = Math.round(innerHeight * k);
    const what = this.framed ? `${w} ${h} ${this.h.label(this.h.camera.position).join()}` : `${w} ${h}`;
    if (what === this.drawn) return;
    this.drawn = what;
    c.width = w; c.height = h; // (which wipes it)
    if (this.framed) this.frame(c.getContext('2d')!, w, h);
  }

  /** a thin white line round the picture, and the place and the height at its foot */
  private frame(x: CanvasRenderingContext2D, w: number, h: number) {
    const u = Math.min(w, h) / 100, m = 3.2 * u, [name, sub] = this.h.label(this.h.camera.position), mid = w / 2, low = h - m;
    const face = 'system-ui, -apple-system, "Segoe UI", sans-serif', set = (weight: number, size: number, gap: number) => { x.font = `${weight} ${size}px ${face}`; x.letterSpacing = `${gap}px`; };
    // (a little shade at the foot, so that the words can be read over snow)
    const g = x.createLinearGradient(0, h - 24 * u, 0, h);
    g.addColorStop(0, 'rgba(8, 14, 24, 0)'); g.addColorStop(1, 'rgba(8, 14, 24, 0.5)');
    x.fillStyle = g;
    x.fillRect(0, h - 24 * u, w, 24 * u);
    x.textAlign = 'center';
    x.textBaseline = 'alphabetic';
    x.fillStyle = '#fff';
    const title = name.toUpperCase();
    let size = 4.6 * u;
    set(700, size, size * 0.22);
    const room = w - 2 * m - 12 * u;
    if (x.measureText(title).width > room) { size *= room / x.measureText(title).width; set(700, size, size * 0.22); }
    x.fillText(title, mid + size * 0.11, low - 4.1 * u); // (the last letter's gap put it off the middle)
    set(500, 1.9 * u, 0.24 * u);
    const wide = x.measureText(sub).width / 2 + 2 * u;
    x.fillText(sub, mid + 0.12 * u, low + 0.65 * u);
    x.strokeStyle = 'rgba(255, 255, 255, 0.9)';
    x.lineWidth = Math.max(1, 0.22 * u);
    x.beginPath();
    x.moveTo(mid - wide, low); x.lineTo(m, low); x.lineTo(m, m); x.lineTo(w - m, m); x.lineTo(w - m, low); x.lineTo(mid + wide, low);
    x.stroke();
  }
}
