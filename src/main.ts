import * as THREE from 'three';
import { buildLayout, ROAD_HALF, toRealAlt } from './layout';
import { Terrain } from './terrain';
import { buildRoad, ROAD_LIFT } from './road';
import { buildWater, addRipple } from './water';
import { buildSky } from './sky';
import { buildProps } from './props';
import { Colliders } from './colliders';
import { Jeep, Dust, type Ground, type World, type Controls } from './jeep';
import { ChaseCam } from './camera';
import { Hud } from './hud';
import { makeNearest } from './polyline';
import { detectTier, DynamicResolution } from './quality';
import { Post } from './post';
import { GroundCover } from './cover';
import { PangongAir, pangongZone } from './pangong';
import { atNight, numAtNight, setNight, bakeGalaxy, nightU } from './night';
import { buildNightLights } from './nightlights';
import { bakeEnvironment } from './envmap';
import { Skids } from './skids';

const tier = detectTier();
const low = tier === 'low';
const canvas = document.getElementById('game') as HTMLCanvasElement;
// no canvas MSAA: the scene is drawn into the post chain's own (multisampled on the high tier) target
const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
renderer.setSize(innerWidth, innerHeight);
renderer.toneMapping = THREE.NoToneMapping; // ACES and the grade happen in the finish pass (post.ts)
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
const dynres = new DynamicResolution(renderer, low ? 1 : 1.75, tier);
const post = new Post(renderer, tier);
post.exposure = 1.0;

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(60, innerWidth / innerHeight, 0.4, 13000);
addEventListener('resize', () => {
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight);
});

const nextFrame = () => new Promise((r) => requestAnimationFrame(() => setTimeout(r, 0)));
const status = document.getElementById('go')!;
const say = async (t: string) => { status.textContent = t; await nextFrame(); };

async function init() {
  await say('Reading the road…');
  const L = buildLayout();
  await say('Raising the mountains…');
  const T = new Terrain(L, low);
  T.build();
  scene.add(T.group);

  await say('Laying the road and the water…');
  const colliders = new Colliders();
  const road = buildRoad(L, T, colliders, low);
  scene.add(road.group);
  const water = buildWater(L, T, renderer, low);
  scene.add(water.group);

  await say('Building villages and monasteries…');
  const props = buildProps(L, T, colliders, low);
  scene.add(props.group);
  const cover = new GroundCover(T, low);
  scene.add(cover.group);
  const lights = buildNightLights();
  scene.add(lights.group);

  const center = new THREE.Vector3((L.bounds.x0 + L.bounds.x1) / 2, 0, (L.bounds.z0 + L.bounds.z1) / 2);
  const sky = buildSky(scene, center, low);
  nightU.uGalaxy.value = bakeGalaxy(renderer, low ? 512 : 1024);
  // the night is drawn a little brighter than it is: the eye adapts, and a game has to be seen
  numAtNight(1.0, 1.75, (v) => { post.exposure = v; });
  // Pangong Tso's own look (pangong.ts): fades in near the lake. ?pangong=0 or the V key turns it off to compare.
  post.air = new PangongAir(L, T, tier);
  const zoneAt = pangongZone(L);
  let pangongOn = new URLSearchParams(location.search).get('pangong') !== '0';
  sky.sun.shadow.mapSize.set(low ? 1024 : 2048, low ? 1024 : 2048);

  // --- world interface for the jeep -------------------------------------------
  const nr = makeNearest(), nl = makeNearest(), nv = makeNearest();
  const world: World = {
    ground(x, z, out: Ground) {
      const th = T.heightAt(x, z);
      if (L.road.nearest(x, z, 12, nr) && nr.d < ROAD_HALF + 1.4) {
        // the shoulder is a ramp from the tarmac down to the ground, not a step that would trip a wheel
        out.h = THREE.MathUtils.lerp(nr.y + ROAD_LIFT, th, THREE.MathUtils.smoothstep(nr.d, ROAD_HALF + 0.3, ROAD_HALF + 1.4));
        out.road = nr.d < ROAD_HALF + 0.35; out.dirt = out.road ? L.dirt(nr.s) : 1;
      } else {
        out.h = th; out.road = false; out.dirt = 1;
      }
      let w = 0;
      if (L.lake.nearest(x, z, L.lakeHalfWidth + 30, nl) && nl.d < L.lakeHalfWidth + 20) w = Math.max(w, L.lakeLevel - th);
      if (L.river.nearest(x, z, 16, nv)) w = Math.max(w, nv.y - 0.7 - th);
      out.water = w;
      return out;
    },
    altitude: toRealAlt,
    collide(x, z, r, fn) { colliders.query(x, z, r, (_c, nx, nz, pen) => fn(nx, nz, pen)); },
    clampToMap(x, z) {
      const m = 380, b = L.bounds;
      const cx = THREE.MathUtils.clamp(x, b.x0 + m, b.x1 - m), cz = THREE.MathUtils.clamp(z, b.z0 + m, b.z1 - m);
      return cx !== x || cz !== z ? [cx, cz] : null;
    },
  };

  const jeep = new Jeep();
  // the body colour you last picked with P (kept between visits); ?paint=2 picks one by number
  const paintParam = new URLSearchParams(location.search).get('paint');
  jeep.setPaint(Number(paintParam ?? localStorage.getItem('jullay.paint') ?? 0) || 0);
  scene.add(jeep.group, jeep.shade);
  // the sky the paint and glass reflect, dimmed to almost nothing at night
  jeep.setEnv(bakeEnvironment(renderer));
  numAtNight(1, 0.05, (v) => jeep.setEnvIntensity(v));
  const dust = new Dust();
  scene.add(dust.points);
  // tyre smoke off the tarmac, and the marks the tyres leave
  const smoke = new Dust(0xdcdad6, 0.2, 1.5);
  scene.add(smoke.points);
  const skids = new Skids();
  scene.add(skids.mesh);
  atNight((dust.points.material as THREE.ShaderMaterial).uniforms.uColor.value, 0x8a92a8, 0.1);
  const params = new URLSearchParams(location.search);
  const startS = params.has('km') ? L.sKm(+params.get('km')!) : 14;
  const placeOnRoad = (s: number, dirHint?: number) => {
    const p = L.road.at(s);
    let yaw = Math.atan2(p[3], p[4]);
    if (dirHint !== undefined && Math.cos(yaw - dirHint) < 0) yaw += Math.PI;
    jeep.place(p[0], p[2], yaw, world);
  };
  placeOnRoad(startS);

  const chase = new ChaseCam(camera, canvas);
  const hud = new Hud(L);
  const gTmp: Ground = { h: 0, road: false, water: 0, dirt: 0 };
  const groundAt = (x: number, z: number) => world.ground(x, z, gTmp).h;

  // --- input ------------------------------------------------------------------
  const keys = new Set<string>();
  addEventListener('keydown', (e) => {
    keys.add(e.code);
    if (e.code === 'KeyR') recover();
    if (e.code === 'KeyC') chase.cycle();
    if (e.code === 'KeyH') hud.toggleHelp();
    if (e.code === 'KeyN') { nightTo = nightTo > 0.5 ? 0 : 1; hud.message(nightTo ? 'Night falls' : 'Day'); }
    if (e.code === 'KeyP') {
      hud.message(`Paint: ${jeep.setPaint(jeep.paintIndex + 1)}`);
      localStorage.setItem('jullay.paint', String(jeep.paintIndex));
    }
    if (e.code === 'KeyV') { pangongOn = !pangongOn; hud.message(pangongOn ? 'Pangong air: on' : 'Pangong air: off'); }
    if (e.code.startsWith('Arrow') || e.code === 'Space') e.preventDefault();
  });
  addEventListener('keyup', (e) => keys.delete(e.code));
  addEventListener('blur', () => keys.clear());
  const controls = (): Controls => ({
    throttle: (keys.has('KeyW') || keys.has('ArrowUp') ? 1 : 0) - (keys.has('KeyS') || keys.has('ArrowDown') ? 1 : 0),
    steer: (keys.has('KeyA') || keys.has('ArrowLeft') ? 1 : 0) - (keys.has('KeyD') || keys.has('ArrowRight') ? 1 : 0),
    handbrake: keys.has('Space'),
  });

  // day and night: N turns one into the other over three seconds; ?night=1 starts at night
  let nightTo = params.get('night') === '1' ? 1 : 0, nightK = -1;
  const viewSize = new THREE.Vector2();

  const rn = makeNearest();
  function recover() {
    L.road.nearest(jeep.pos.x, jeep.pos.z, 5000, rn);
    placeOnRoad(rn.s, jeep.yaw);
    skids.reset();
    hud.message('Back on the road');
  }

  // compile the mirror's (clip-planed) shaders now rather than at the first sight of the lake
  water.mirror(scene, camera, [sky.dome, cover.group, dust.points, smoke.points, skids.mesh], 1, true);
  water.mirror(scene, camera, [], 0);

  // --- start screen --------------------------------------------------------------
  const start = document.getElementById('start')!;
  start.classList.remove('loading');
  status.textContent = 'Press any key or click to drive';
  let started = params.has('auto');
  const begin = () => {
    if (started) return;
    started = true;
    start.style.display = 'none';
    hud.showPlace(L.places[0].name, L.places[0].sub);
    hud.toggleHelp();
    setTimeout(() => hud.toggleHelp(), 9000);
  };
  if (started) start.style.display = 'none';
  start.addEventListener('click', begin);
  addEventListener('keydown', begin);

  // --- loop -----------------------------------------------------------------------
  const clock = new THREE.Clock();
  const STEP = 1 / 120;
  let acc = 0, t = 0;
  let lastS = -1;
  const emit = [new THREE.Vector3(), new THREE.Vector3()];
  const smokeAt: THREE.Vector3[] = [];
  const dustAt: THREE.Vector3[] = [];
  const sNear = makeNearest();
  (window as unknown as { __game: unknown }).__game = { jeep, keys, L, T, world, colliders, renderer, dynres, placeOnRoad, scene, camera, post, chase, cover, props, water, dust, skids, night: (k: number) => { nightTo = k; nightK = k; setNight(k); } };

  let stuckTime = 0, splashT = 0, splashW = 0;
  renderer.setAnimationLoop(() => {
    const dt = Math.min(0.1, clock.getDelta());
    t += dt;
    acc += dt;
    const ctl = started ? controls() : { throttle: 0, steer: 0, handbrake: false };
    let n = 0;
    while (acc >= STEP && n < 10) { jeep.step(STEP, ctl, world); acc -= STEP; n++; }
    if (n === 10) acc = 0;
    jeep.syncObject();
    if (jeep.impact > 2) chase.bump(Math.min(1, jeep.impact / 10));
    if (jeep.inWaterTime > 2.5) { hud.message('Too deep! Towed back to the road.'); recover(); }
    // pressing on the throttle and going nowhere: say how to get out
    stuckTime = ctl.throttle !== 0 && jeep.speed < 0.6 ? stuckTime + dt : 0;
    if (stuckTime > 2.5 && jeep.upsideDownTime === 0) { hud.message('Stuck? Back up with S, or press R to get back on the road'); stuckTime = -6; }
    if (jeep.upsideDownTime > 2) { hud.message('Rolled over! Press R to get back on the road', 4); jeep.upsideDownTime = -30; }

    // dust off the tarmac, thrown harder by a spinning or sliding wheel; white smoke from tyres sliding on tarmac
    const loose = !jeep.surface.road || jeep.surface.dirt > 0.45;
    let rate = jeep.onGround && loose && jeep.surface.water < 0.2 ? Math.min(140, Math.max(0, jeep.speed - 3) * 6) : 0;
    let smokeRate = 0;
    smokeAt.length = 0;
    dustAt.length = 0;
    for (const w of jeep.phys.wheels) {
      if (!w.contact || w.g.water > 0.2 || w.slip < 1.5) continue;
      const tarmac = w.g.road && w.g.dirt < 0.45;
      if (tarmac) { if (w.slip > 3) { smokeRate += (w.slip - 3) * 14; smokeAt.push(w.hit); } } else { rate += w.slip * 10; dustAt.push(w.hit); }
    }
    // wheels in the water throw up rings and froth
    if ((splashT -= dt) < 0 && jeep.speed > 0.8) {
      const w = jeep.phys.wheels[(splashW = (splashW + 1) % 4)];
      if (w.contact && w.g.water > 0.04) { addRipple(w.hit.x, w.hit.z, Math.min(0.8, 0.25 + jeep.speed * 0.06)); splashT = 0.22; }
    }
    dust.update(dt, dustAt.length ? dustAt : jeep.rearContacts(emit), Math.min(220, rate), jeep.vel);
    smoke.update(dt, smokeAt.length ? smokeAt : emit, Math.min(160, smokeRate), jeep.vel);
    skids.update(dt, jeep.phys.wheels, jeep.phys.ground);

    // the night: slide every registered colour, switch the lamps on as the dusk deepens
    const nk = nightK < 0 ? nightTo : THREE.MathUtils.clamp(nightK + Math.sign(nightTo - nightK) * dt / 3, Math.min(nightK, nightTo), Math.max(nightK, nightTo));
    if (nk !== nightK) {
      nightK = nk;
      setNight(nightK * nightK * (3 - 2 * nightK));
    }
    const lampK = THREE.MathUtils.smoothstep(nightK, 0.3, 0.6);
    jeep.setLamps(lampK);
    post.lampOn = lampK;
    if (lampK > 0) jeep.lampPose(post.lampA, post.lampB, post.lampDir);
    lights.update(nightK, renderer.getDrawingBufferSize(viewSize).y, camera.fov);

    chase.update(dt, jeep, groundAt);
    sky.update(t, jeep.pos);
    water.update(t);
    T.uniforms.uTime.value = t;
    props.update(t);
    cover.update(t, camera);

    // where are we on the road: place banners and the HUD
    if (L.road.nearest(jeep.pos.x, jeep.pos.z, 400, sNear)) {
      const s = sNear.s;
      if (lastS >= 0 && started && Math.abs(s - lastS) < 40) {
        for (const p of L.places) {
          if ((lastS < p.s && s >= p.s) || (lastS > p.s && s <= p.s)) if (p.s > 1) hud.showPlace(p.name, p.sub);
        }
      }
      lastS = s;
    }
    hud.update(dt, jeep.speed * 3.6, toRealAlt(jeep.pos.y), Math.max(0, lastS), jeep.pos.x, jeep.pos.z, jeep.yaw);
    hud.drive(jeep.gearLabel, jeep.rpm);

    // resize (which clears the canvas) before drawing, never after, or the change shows as a blank frame
    const zone = pangongOn ? zoneAt(camera.position.x, camera.position.z) : 0;
    post.zone = zone;
    sky.zone.value = zone;
    // the lake's mirror, while it's near (the grass and the dust aren't worth drawing twice)
    water.mirror(scene, camera, [sky.dome, cover.group, dust.points, smoke.points, skids.mesh], THREE.MathUtils.smoothstep(zone, 0.0, 0.2));
    dynres.sample(dt);
    post.render(scene, camera, t);
  });
}

init();
