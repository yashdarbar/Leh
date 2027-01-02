import * as THREE from 'three';
import { sunSees } from './parts';
import { inject } from '@vercel/analytics';
import { layOut, placeSpot, ROAD_HALF, toRealAlt, type Place } from './layout';
import { Terrain } from './terrain';
import landUrl from 'virtual:land';
import { fetchLand } from './landfile';
import { breath, gently, shown } from './breath';
import { Ahead, rehearse } from './rehearse';
import { mind, stuck } from './lost';
import { buildRoad, ROAD_LIFT, BENEATH } from './road';
import { Lighter } from './lighter';
import { buildWater, addRipple, leaveTo } from './water';
import { FordWater } from './fordwater';
import { sideways } from './sideways';
import { Splash } from './splash';
import { Clods } from './clods';
import { wetOf } from './trail';
import { buildSky } from './sky';
import { buildProps } from './props';
import { Colliders, meets } from './colliders';
import { Dust, LandDust } from './dust';
import type { Ground, World, Controls } from './vehicle';
import type { Ride } from './ride';
import { Garage } from './garage';
import { Gears } from './gears';
import { ChaseCam } from './camera';
import { Display } from './display';
import { Hud } from './hud';
import { KeyList } from './keylist';
import { makeNearest } from './polyline';
import { byTouch, detectTier, DynamicResolution, finerPictures, PHONE, settle, worded } from './quality';
import { SpeedNote } from './speednote';
import { Touch, outer } from './touch';
import { TouchMenu } from './touchmenu';
import { Post } from './post';
import { GroundCover } from './cover';
import { bakeAir, PangongAir, pangongZone } from './pangong';
import { bakeGalaxy, nightU } from './night';
import { LIGHT_DIR, eveningOf, numAtNight, numAtTimes, setTime, STAGES, SUN_POS } from './daytime';
import { Clock } from './clock';
import { findPeaks } from './peaks';
import { Trip } from './trip';
import { CUT, EARTH } from './fields';
import { Walker } from './walker';
import { Halls } from './halls';
import { TAP } from './jeepsound';
import { Camp, LOOSE } from './camp';
import { Midnight } from './midnight';
import { Flat } from './flat';
import { Tyred } from './wheelset';
import { Photo } from './photo';
import { BigMap } from './bigmap';
import { Goal, onPlayer, type Spot } from './goal';
import { Jump, landing } from './jump';
import { Logbook } from './logbook';
import { Viewpoints } from './viewpoints';
import { driftClouds, syncLight } from './light';
import { SunShade } from './sunshade';
import { bakeRelief, bakeRubble, fetchScree } from './relief';
import { fetchRocks, makeRocks } from './rocks';
import { DEEP, WAVE } from './carving';
import { FAR_CELL, ROAM } from './far';
import { buildNightLights } from './nightlights';
import { bakeEnvironment } from './envmap';
import { Skids } from './skids';
import { buildTracks } from './tracks';
import { Hidden } from './hidden';
import { passAt, passHigh, passSnow, uDryHalf, uDryMid, uJeep } from './passair';
import { Sound } from './sound';
import { Loading, Title, drawWay } from './title';
import { blow } from './wind';
import { Weather } from './weather';
import { Door, type Berth } from './together/door';
import { ROOM } from './together/address';

// (the count of visits. On a phone it goes in the page round the game: that one has the real address, and knows where you came from)
if (import.meta.env.PROD) {
  if (outer === globalThis) inject();
  else outer.document.head.append(Object.assign(outer.document.createElement('script'), { src: '/_vercel/insights/script.js', defer: true }));
}

/** the world isn't there yet: until it is, no key means anything. (Before all else that listens for them) */
let making = true;
for (const n of ['keydown', 'keyup']) addEventListener(n, (e) => { if (making) e.stopImmediatePropagation(); }, true);

const tier = detectTier();
const low = tier === 'low';
const canvas = document.getElementById('game') as HTMLCanvasElement;
// no canvas MSAA: the scene is drawn into the post chain's own (multisampled on the high tier) target
// (nor a depth buffer, and opaque, so that the browser needn't blend the whole picture with the page behind it)
const context = canvas.getContext('webgl2', { alpha: false, depth: false, stencil: false, antialias: false, powerPreference: 'high-performance' }) as WebGL2RenderingContext;
if (!context) stuck('card');
mind(canvas);
const renderer = new THREE.WebGLRenderer({ canvas, context });
renderer.debug.checkShaderErrors = !import.meta.env.PROD; // (asking for each one's faults makes the browser wait for it)
renderer.setSize(innerWidth, innerHeight);
renderer.toneMapping = THREE.NoToneMapping; // ACES and the grade happen in the finish pass (post.ts)
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
sunSees(renderer);
const dynres = new DynamicResolution(tier);
if (PHONE) { finerPictures(-0.8); document.body.classList.add('touch'); sideways(); }
renderer.setPixelRatio(dynres.ratio);
const post = new Post(renderer, tier);
post.exposure = 1.0;

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(60, innerWidth / innerHeight, 0.4, 13000);
addEventListener('resize', () => {
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  renderer.setPixelRatio(dynres.ratio);
  renderer.setSize(innerWidth, innerHeight);
});

const loading = new Loading();
/** the land, worked out when the site was built (landfile.ts): on its way while everything here is set up */
const ground = fetchLand(landUrl), scree = fetchScree(low), scans = fetchRocks(low);

async function init() {
  // (how much of it is done after each step, going by the time they take)
  await loading.say('Reading the road…', 0.08);
  const known = await ground;
  await breath();
  const L = await gently(layOut(known?.bends));
  await breath();
  await gently(L.trail.branch.lies!.fill());
  drawWay(L);
  await loading.say('Raising the mountains…', 0.3);
  const T = new Terrain(L, low);
  await T.build(known?.land);
  scene.add(T.group);
  await loading.say('Carving the gullies…', 0.33);
  const farTex = new THREE.DataTexture(T.far.h, T.far.nx, T.far.nz, THREE.RedFormat, THREE.FloatType);
  farTex.needsUpdate = true;
  // (the gullies are painted onto the land as it lay before they were cut, or they would be there twice)
  const broadTex = new THREE.DataTexture(T.broad, T.nx, T.nz, THREE.RedFormat, THREE.FloatType);
  broadTex.needsUpdate = true;
  T.relief.value = bakeRelief(renderer, broadTex, T.crag, { nx: T.nx, nz: T.nz, x0: T.x0, z0: T.z0, cell: 8, texel: low ? 2 : 1.7, wave: WAVE, deep: DEEP }, T.floors);
  broadTex.dispose();
  await shown(); // (the graphics card is busy with each of these for a while)
  T.farRelief.value = bakeRelief(renderer, farTex, T.farCrag(), { nx: T.far.nx, nz: T.far.nz, x0: T.far.x0, z0: T.far.z0, cell: FAR_CELL, texel: low ? 9.5 : 8, wave: 270, deep: 21 });
  await shown();
  const [stones, slope, crag] = await scree;
  T.rubble.value = bakeRubble(renderer, 1024, stones);
  T.slopes.value = bakeRubble(renderer, low ? 768 : 1024, slope);
  T.crags.value = bakeRubble(renderer, low ? 768 : 1024, crag);
  await shown();
  const shade = new SunShade(renderer, T, farTex);

  await loading.say('Laying the road and the water…', 0.43);
  const colliders = new Colliders();
  const stops = new Viewpoints(L); // (the lay-bys' places are kept free from the start)
  /** what stands far off, with fewer triangles (lighter.ts) */
  const lighter = new Lighter();
  const road = await gently(buildRoad(L, T, colliders, stops, low, lighter));
  scene.add(road.group);
  const water = await gently(buildWater(L, T, renderer, low));
  scene.add(water.group);

  await loading.say('Building villages and monasteries…', 0.85);
  const peaks = findPeaks(L, T);
  await breath();
  const props = await gently(buildProps(L, T, colliders, stops, low, peaks, makeRocks(renderer, await scans)));
  scene.add(props.group, props.party.live);
  await breath();
  // the halls at Hemis that you can go into on foot (a group of its own: they are shown and hidden by themselves)
  const halls = new Halls(colliders, renderer, low, (name, sub) => hud.showPlace(name, sub), (p) => sunFrom(p));
  scene.add(halls.group);
  await breath();
  const tracks = buildTracks(L, T, colliders);
  scene.add(tracks.group);
  await breath();
  stops.build(T, colliders, props.scatter, road.grit, low);
  scene.add(stops.group);
  await breath();
  const hidden = new Hidden(T);
  for (const c of T.chunks) hidden.add(c.mesh, c.box);
  hidden.addAll(props.group);
  hidden.addAll(tracks.group);
  hidden.addAll(stops.group);
  hidden.add(water.lakeSeen, water.lakeBox);
  for (const p of props.scatter.patches) hidden.add(p.seen, p.box, p.far);
  await breath();
  const cover = new GroundCover(T, low);
  // the stream over the road, and what the wheels throw up out of it (or out of any water that isn't deep)
  await breath();
  const ford = new FordWater(L, T, water.ripples, props.lamp, props.rocks, low);
  scene.add(ford.group);
  leaveTo((x, z, k) => ford.step(x, z, k));
  const splash = new Splash(low, props.lamp);
  scene.add(splash.mesh);
  scene.add(cover.group);
  await breath();
  const lights = buildNightLights();
  scene.add(lights.group);

  await breath();
  const sky = buildSky(scene, low);
  await breath();
  nightU.uGalaxy.value = bakeGalaxy(renderer, low ? 512 : 1024);
  // the evening and the night are drawn a little brighter than they are: the eye adapts, and a game has to be seen
  let exposure = 1, eyeGain = 0, eye = 1;
  numAtTimes([1.0, 1.05, 1.22, 1.8, 1.75], (v) => { exposure = v; });
  // and it opens up in the ridges' shade: by this much when the sun is hidden
  numAtTimes([0.12, 0.3, 0.4, 0, 0], (v) => { eyeGain = v; });
  numAtTimes([0, 0, 0, 0.35, 1], (v) => { nightU.uNight.value = v; });
  // Pangong Tso's own look (pangong.ts): fades in near the lake. ?pangong=0 or the V key turns it off to compare.
  await breath();
  post.air = new PangongAir(L, await gently(bakeAir(L, T)), tier);
  await breath();
  const zoneAt = pangongZone(L);
  let pangongOn = new URLSearchParams(location.search).get('pangong') !== '0';
  sky.sun.shadow.mapSize.set(low ? 1024 : 2048, low ? 1024 : 2048);

  // --- world interface for what you drive -------------------------------------------
  const nr = makeNearest(), nl = makeNearest(), nv = makeNearest();
  const world: World = {
    ground(x, z, out: Ground) { return groundFrom(x, z, jeep.pos.y, out); },
    altitude: toRealAlt,
    collide(x, z, r, fn) { colliders.query(x, z, r, (c, nx, nz, pen) => { if (meets(c, jeep.pos.y)) fn(nx, nz, pen); }); door?.push(x, z, r, jeep.pos.y, fn); },
    clampToMap(x, z) {
      const cx = THREE.MathUtils.clamp(x, T.x0 - ROAM, T.x0 + T.width + ROAM), cz = THREE.MathUtils.clamp(z, T.z0 - ROAM, T.z0 + T.depth + ROAM);
      if (cx === x && cz === z) return null;
      hud.message('As far as this land goes. Turn back!');
      return [cx, cz];
    },
  };
  /** the ground as it is for something this high up: on a bridge, or under it */
  const groundFrom = (x: number, z: number, y: number, out: Ground) => {
    const th = T.groundAt(x, z), near = L.roads.nearest(x, z, 12, nr), road = near && nr.d < ROAD_HALF + 1.4, bridge = road && L.roads.bridged(nr.s);
    out.lies = null;
    if (bridge && y > nr.y - BENEATH) {
      // on a bridge: its deck, whatever flows under it
      out.h = nr.y + ROAD_LIFT; out.road = nr.d < ROAD_HALF + 0.35; out.dirt = L.dirt(nr.s); out.water = 0;
      return out;
    }
    if (road && !bridge) {
      // the shoulder is a ramp from the tarmac down to the ground, not a step that would trip a wheel
      out.h = THREE.MathUtils.lerp(nr.y + ROAD_LIFT, th, THREE.MathUtils.smoothstep(nr.d, ROAD_HALF + 0.3, ROAD_HALF + 1.4));
      out.road = nr.d < ROAD_HALF + 0.35; out.dirt = out.road ? L.dirt(nr.s) : 1;
    } else {
      out.h = th; out.road = false; out.dirt = 1;
    }
    // ice, mud, stones and snow on the trail above Spangmik, and the snow around the top of it
    const trail = L.trail.branch.lies;
    if (trail && (near ? L.roads.on(nr.s) === L.trail.branch : trail.top(x, z))) {
      const l = (out.lies = { ice: 0, mud: 0, stones: 0, snow: 0 });
      out.h += trail.under(x, z, near ? nr : null, l);
    }
    let w = 0;
    if (!T.inBounds(x, z)) { out.water = 0; return out; }
    if (L.lake.nearest(x, z, L.lakeHalfWidth + 30, nl) && nl.d < L.lakeHalfWidth + 20 && water.lakeAt(x, z)) w = Math.max(w, L.lakeLevel - th);
    if (L.indus.nearest(x, z, 16, nv)) w = Math.max(w, nv.y - 0.7 - th);
    if (L.ford.near(x, z)) w = Math.max(w, (L.ford.face(x, z, ROAD_LIFT) ?? -99) - out.h);
    out.water = w;
    return out;
  };

  // "Go there" on the big map (jump.ts)
  const jump = new Jump((to) => goTo(to));

  // everybody else on the road (together/door.ts): O opens its sheet, and the game waits. (First of all that listens for keys)
  const door: Door | null = ROOM ? new Door({
    L, world, peaks, scene, camera, get jeep() { return jeep; }, get walker() { return walker; }, get sound() { return sound; }, get flat() { return flat; }, get camp() { return camp; },
    me: () => me(), landAt: (x, z) => T.groundAt(x, z), tidy: (x, z, r) => props.scatter.tidy(x, z, r, LOOSE),
    night: () => THREE.MathUtils.smoothstep(eve, 2.5, 2.9), sky: () => ({ tex: envs[env], k: shine01() }),
    lamps: () => !walker.on && !camp.on && flat.headlamps === 1, quiet: () => hud.quiet,
    // (no names in the driver's seat: they would hang over the dash)
    names: () => (chase.mode !== 2 || walker.on) && !photo.on && !jump.dark && !trip.arrived,
    say: (text, secs) => hud.message(text, secs),
    ready: () => !making,
    can: () => started && !trip.arrived && !photo.on && !book.on && !map.on && !garage.on && !keyList.on && !menu?.on && !jump.on,
    starting: () => (started && chase.swing > 0.25 && !trip.arrived && !walker.on && !camp.on && !flat.on && jeep.speed < 3 && offRoad < ROAD_HALF ? { s: lastS } : null),
    park: (at) => { const from = jeep.pos.clone(), was = jeep.yaw; stand(at); jeep.syncObject(); chase.carry(from, was, jeep.pos, jeep.yaw); },
    why: () => notNow(), go: (to) => jump.go(onPlayer(L.roads, to)),
    warm: async (o) => {
      const own = new Ahead(renderer, scene, camera, pictures);
      own.add(o);
      own.pass(post.upscale.company);
      await own.all();
    },
    onOpen: () => { keys.clear(); sound.horn = false; sound.hold(true); display.hold(); },
    onClose: () => { sound.hold(false); display.release(); },
  }) : null;

  // the list of keys (keylist.ts): H opens it on the way, and the game waits
  const keyList = new KeyList({
    onOpen: () => { if (started) { keys.clear(); sound.horn = false; sound.hold(true); display.hold(); } },
    onClose: () => { if (started) { sound.hold(false); display.release(); } },
  });
  // what you drive (garage.ts): the jeep, unless you picked another. J changes it on the way; the game waits meanwhile.
  // (Before the logbook, the map and the photo mode: while it is open it gets the keys first)
  const garage: Garage = new Garage({
    why: () => (!started || trip.arrived || photo.on || map.on || book.on ? '' : !camp.packed ? (jeep.kind.home ? 'Pack up first' : 'Pack up the tent first') : walker.on ? 'Get back in first' : jeep.words.first && jeep.down ? byTouch(jeep.words.first) : flat.on || flat.headlamps < 1 ? 'Finish the wheel first'
      : jeep.phys.afloat > 0.1 ? 'Get back on land first' : jeep.speed > 0.6 ? worded('Stop first, then press J', 'Stop first') : null),
    take: (ride) => take(ride),
    dress: (ride) => dress(ride),
    say: (text) => hud.message(text),
    onOpen: () => { keys.clear(); sound.horn = false; sound.hold(true); display.hold(); },
    onClose: () => { sound.hold(false); display.release(); },
  });
  let jeep: Ride = await garage.first();
  // the body colour you last picked with P (kept between visits); ?paint=2 picks one by number
  const paintParam = new URLSearchParams(location.search).get('paint'), painted = new Set<Ride>();
  const paintKey = () => (jeep.kind.id === 'jeep' ? 'jullay.paint' : `jullay.paint.${jeep.kind.id}`);
  /** into the world with it (one real light in all, so never two of them at once), and tell whoever has to know its size */
  const bringOut = () => {
    if (!painted.has(jeep)) { painted.add(jeep); jeep.setPaint(Number(paintParam ?? localStorage.getItem(paintKey()) ?? 0) || 0); }
    scene.add(jeep.group, jeep.shade);
    const { whole, dry } = jeep.kind;
    post.upscale.boxMid.set(...whole.mid); post.upscale.boxHalf.set(...whole.half);
    uDryMid.value.set(...dry.mid); uDryHalf.value.set(...dry.half);
  };
  bringOut();
  // the skies the paint and glass reflect: the afternoon's, the evening's, the sunrise's and the morning's, dimmed to
  // almost nothing at night. From one to the next they dim for a moment, so the change doesn't show.
  const envs: ReturnType<typeof bakeEnvironment>[] = [];
  for (const [sun, low] of [[SUN_POS, false], [new THREE.Vector3(-0.83, 0.1, -0.54), true], [new THREE.Vector3(0.86, 0.1, -0.5), true], [new THREE.Vector3(0.9, 0.4, -0.1), false]] as const) {
    await breath();
    envs.push(bakeEnvironment(renderer, sun, low));
  }
  await breath();
  let env = 0, envGain = 1, envDip = 1;
  jeep.setEnv(envs[env]);
  numAtNight(1, 0.05, (v) => { envGain = v; });
  const earth = (x: number, z: number, out: number[]) => { out.length = 0; T.skin(x, z, out, []); };
  const dust = new Dust({ count: low ? 90 : 150 }, earth);
  scene.add(dust.mesh);
  // and what the wind takes off the open ground: dry, flat, and neither green, wet, snowy nor tarred
  const wGround: Ground = { h: 0, road: false, water: 0, dirt: 0 }, wCol: number[] = [];
  const landDust = new LandDust(low, earth, (x, z) => {
    if (!T.inBounds(x, z) || T.greenAt(x, z) > 0.15 || T.slopeAt(x, z) > 0.22) return null;
    const g = world.ground(x, z, wGround);
    if (g.water > 0 || (g.road && g.dirt < 0.45) || wetOf(g.lies) > 0.2 || passAt(x, z) * passHigh(g.h) > 0.05) return null;
    earth(x, z, wCol);
    return wCol[2] < wCol[0] * 0.86 ? g.h : null;
  });
  scene.add(landDust.dust.mesh);
  // tyre smoke off the tarmac, and the marks the tyres leave
  const smoke = new Dust({ color: 0xdcdad6, opacity: 0.24, wide: 2.2, life: 2.2, count: low ? 50 : 80 });
  scene.add(smoke.mesh);
  // and on the trail above Spangmik fine snow, and lumps of what else lies there
  const powder = new Dust({ color: 0xf2f6fc, opacity: 0.3, wide: 1.5, life: 1.3, count: low ? 45 : 80, behind: 0.9 });
  const clods = new Clods(low, props.lamp);
  scene.add(powder.mesh, clods.mesh);
  const skids = new Skids();
  scene.add(skids.mesh);
  const params = new URLSearchParams(location.search);
  // (?km= below 0 starts on the road to Khardung La, looking up it; ?place=nyoma starts at the place of that name, on any road)
  const startAt = L.places.find((p) => p.name.toLowerCase() === params.get('place')?.trim().toLowerCase());
  const startS = startAt ? startAt.s : params.has('km') ? L.sKm(+params.get('km')!) : 14;
  const placeOnRoad = (s: number, dirHint?: number) => {
    const p = L.roads.at(s);
    let yaw = Math.atan2(p[3], p[4]);
    if (dirHint !== undefined && Math.cos(yaw - dirHint) < 0) yaw += Math.PI;
    jeep.pos.y = p[1]; // (on the bridge, not under it)
    jeep.place(p[0], p[2], yaw, world);
  };
  /** the same, looking away from Leh */
  const outward = (s: number) => { const p = L.roads.at(s); placeOnRoad(s, s < 0 ? Math.atan2(-p[3], -p[4]) : undefined); };
  outward(startS);
  /** there, as if you had just stopped */
  const stand = (at: Berth) => {
    jeep.pos.y = at.y;
    jeep.place(at.x, at.z, at.yaw, world);
    acc = stuckTime = rested = stood = offRoad = 0;
    settled = t + 0.6;
    lastS = at.s;
    skids.reset();
    post.upscale.cut();
  };

  await breath();
  const chase = new ChaseCam(camera, canvas);
  const hud = new Hud(L);
  /** how high the gearbox may go (Q, Z and the numbers) */
  const gears = new Gears(hud);
  gears.take(jeep);
  // the buttons for the mouse and the whole screen (the logbook and the photo mode need the cursor back while they are open)
  const display = new Display(canvas, chase, (text, secs) => hud.message(text, secs));
  const gTmp: Ground = { h: 0, road: false, water: 0, dirt: 0 };
  const groundAt = (x: number, z: number) => world.ground(x, z, gTmp).h;

  // --- input ------------------------------------------------------------------
  const keys = new Set<string>();
  /** what these keys do has to wait until the tent is packed, or the wheel is on */
  const STILL = new Set(['KeyR', 'KeyC', 'KeyN', 'KeyT']);
  const sound = new Sound();
  sound.prepare();
  /** what stands in a field higher than your eyes when you sit in it */
  const crop = (x: number, z: number) => T.inField(x, z) && ![CUT, EARTH].includes(T.plotAt(x, z).kind);
  /** on foot (walker.ts): X gets you out and back in, C sits you down */
  const walker = new Walker({ colliders, scatter: props.scatter, crop, ground: groundFrom, clampToMap: world.clampToMap, keys, say: (text) => hud.message(text), tap: (kind) => sound.tap(halls.inside ? TAP.soft : kind), things: (x, z, r, fn) => { camp.push(x, z, r, fn); door?.push(x, z, r, walker.pos.y, fn, true); }, thumb: PHONE ? () => touch! : undefined });
  /** where you are, in it or on foot */
  const me = () => (walker.on ? walker.pos : jeep.pos);
  /** in again, or on */
  const getIn = () => {
    walker.enter(jeep);
    chase.look = null;
    chase.cut();
    hud.prompt(null);
    hud.walking(false);
    post.upscale.cut();
  };
  /** the mouse, on foot, turns your head; but not while you look at the camp from outside */
  const turnHead = (right: number, down: number) => { if (!camp.on || camp.about) walker.look(right, down); };
  /** the keys to walk with: in camp they get you on your feet in it */
  const WALKS = new Set(['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight']);
  const getUp = () => {
    if (!camp.rise(walker)) return;
    chase.look = turnHead;
    hud.walking(true);
    post.upscale.cut();
  };
  const getOut = () => {
    if (camp.about && !camp.holds(walker.pos)) return hud.message(worded('Walk back to the camp to pack up. R shows it to you', 'Walk back to the camp to pack up'));
    if (camp.on) return camp.pack();
    if (walker.on) {
      if (!walker.reaches(jeep)) return hud.message(`Walk back to the ${jeep.kind.word}, or ${worded('press R', 'tap the wheel button')} to be ${jeep.kind.open ? 'back on it' : 'there'}`);
      getIn();
      if (jeep.down) recover(); // (the motorcycle was knocked over meanwhile)
      return;
    }
    const no = !camp.packed ? 'Pack up first' : flat.on || flat.headlamps < 1 ? 'Finish the wheel first' : jeep.phys.afloat > 0.1 ? 'Get back on land first'
      : jeep.down ? byTouch(jeep.words.first ?? 'Turn it back up first: press R') : jeep.speed > 0.6 ? worded('Stop first, then press X', 'Stop first') : null;
    if (no) return hud.message(no);
    if (!walker.leave(jeep, camera)) return hud.message('There is no room to get out here');
    chase.look = turnHead;
    walked = true;
    hud.message(worded(`W A S D to walk, Shift to run, C to sit, F for the tent. X beside it gets you back ${jeep.kind.open ? 'on, and so does R from anywhere' : 'in'}`, `Left thumb walks, right thumb looks. The wheel button takes you back`), 5);
    hud.walking(true);
    post.upscale.cut();
  };
  /** you have been told that you can get out, or found it out */
  let walked = false, rolled = false, stood = 0;
  addEventListener('pointerdown', () => sound.start());
  if (PHONE) for (const n of ['pointerup', 'touchend', 'click']) addEventListener(n, () => sound.start(), true); // (a finger only counts when it goes up)
  /** the next colour */
  const repaint = () => {
    const paint = jeep.setPaint(jeep.paintIndex + 1);
    if (paint) localStorage.setItem(paintKey(), String(jeep.paintIndex));
    if (started) hud.message(paint ? `Paint: ${paint}` : 'It comes in this colour only'); else title.paint(paint);
    door?.dressed();
  };
  /** the only keys here that do something on the start screen (title.ts has its own) */
  const BEFORE = new Set(['KeyM', 'Minus', 'NumpadSubtract', 'Equal', 'NumpadAdd', 'KeyP']);
  addEventListener('keydown', (e) => {
    sound.start();
    if (!started && !BEFORE.has(e.code)) return;
    keys.add(e.code);
    if (e.code === 'KeyX' && !e.repeat && !e.ctrlKey && !e.metaKey && started && !trip.arrived) getOut();
    if (e.code === 'KeyF' && !e.repeat && started && !trip.arrived) {
      const got = walker.on && (!camp.on || camp.about) ? props.party.open(walker.pos) : null;
      if (got) { hud.message(got, 6); sound.tap(TAP.soft); }
      else if (walker.on) camp.press(walker);
      else if (camp.on || !flat.press()) { const d = camera.getWorldDirection(new THREE.Vector3()); camp.press(null, Math.atan2(d.x, d.z)); }
    }
    if (camp.on && started && !trip.arrived) {
      if (WALKS.has(e.code) && !camp.about && !e.repeat && !e.ctrlKey && !e.metaKey && !e.altKey) getUp();
      else if (camp.about && (e.code === 'KeyR' || e.code === 'KeyC')) {
        if (!e.repeat && !e.ctrlKey && !e.metaKey) { if (e.code === 'KeyC') walker.sit(); else camp.outside(); }
        return;
      }
    }
    // (by day the time goes on in camp too, and so do its keys)
    if ((camp.on || flat.on) && STILL.has(e.code) && !(camp.state === 'day' && (e.code === 'KeyN' || e.code === 'KeyT'))) {
      if (e.code === 'KeyR' && !e.repeat) hud.message(flat.on ? 'Finish the wheel first' : jeep.kind.home ? 'Pack up first' : 'Pack up the tent first');
      return;
    }
    if (!e.repeat && !e.ctrlKey && !e.metaKey && !e.altKey && started && !trip.arrived && !walker.on && !camp.on && !flat.on && gears.key(e.code)) return;
    if (e.code === 'KeyM' && !e.repeat) hud.message(sound.toggleMute());
    if (!e.ctrlKey && !e.metaKey) { // (with Ctrl they zoom the page)
      if (e.code === 'Minus' || e.code === 'NumpadSubtract') hud.message(sound.louder(-0.1));
      if (e.code === 'Equal' || e.code === 'NumpadAdd') hud.message(sound.louder(0.1));
    }
    if (e.code === 'KeyR' && !e.repeat) { if (walker.on) backToIt(); else recover(); }
    if (e.code === 'KeyC') { if (!walker.on) chase.cycle(); else if (!e.repeat && !e.ctrlKey && !e.metaKey) walker.sit(); }
    if (e.code === 'KeyY' && !e.repeat) hud.message(flat.toggle());
    if (e.code === 'KeyH' && !e.repeat && started) keyList.open();
    if (e.code === 'KeyN') hud.message(midnight.soon() ?? day.next());
    if (e.code === 'KeyT') hud.message(day.toggle());
    if (e.code === 'KeyP') repaint();
    if (e.code === 'KeyV') { pangongOn = !pangongOn; hud.message(pangongOn ? 'Pangong air: on' : 'Pangong air: off'); }
    if (e.code.startsWith('Arrow') || e.code === 'Space') e.preventDefault();
  });
  addEventListener('keyup', (e) => keys.delete(e.code));
  addEventListener('blur', () => keys.clear());
  /** the thumbs on a phone (touch.ts), and its menu, for all that has a key and no button (touchmenu.ts) */
  const touch = PHONE ? new Touch({ wait: (on) => { keys.clear(); sound.horn = false; sound.hold(on); redraw = 12; } }) : null;
  const menu = PHONE ? new TouchMenu({
    can: () => started && !trip.arrived && !photo.on && !book.on && !map.on && !garage.on && !door?.on,
    now: () => ({
      word: jeep.kind.word, open: !!jeep.kind.open, home: !!jeep.kind.home && !walker.on, foot: walker.on, camp: camp.on, day: camp.state === 'day', flat: flat.busy, wheel: flat.on,
      watch: day.watch, stopped: day.stopped, road: door?.words.join(' ').trim() ?? '', sound: sound.louder(0), flats: jeep instanceof Tyred ? flat.enabled : null, air: pangongOn,
    }),
    onOpen: () => { keys.clear(); sound.horn = false; sound.hold(true); display.hold(); },
    onClose: () => { sound.hold(false); display.release(); },
  }) : null;
  const controls = (): Controls => ({
    throttle: touch?.go || (keys.has('KeyW') || keys.has('ArrowUp') ? 1 : 0) - (keys.has('KeyS') || keys.has('ArrowDown') ? 1 : 0),
    steer: touch?.steer || (keys.has('KeyA') || keys.has('ArrowLeft') ? 1 : 0) - (keys.has('KeyD') || keys.has('ArrowRight') ? 1 : 0),
    handbrake: keys.has('Space'),
  });

  // the time of day runs by itself (clock.ts); N moves on to the next stage, T stops the sun and lets it go again.
  // ?time=sunset starts there (day, golden, sunset, dusk, night, sunrise, morning); ?night=1 is the old way to say night
  const timeParam = params.get('time');
  const day = new Clock(params.get('night') === '1' ? 4 : timeParam ? Math.max(0, STAGES.findIndex((n) => n && n.toLowerCase().startsWith(timeParam.toLowerCase()))) : 0,
    !timeParam && !params.has('night') && !params.has('km') && !startAt);
  /** what kind of day it is (weather.ts); ?weather=grey, fair or clear picks one (clear: always the same plain day) */
  const weather = new Weather(params.get('weather'));
  let saidGrey = false;
  /** the light, in the evening's terms: 0 day .. 4 night */
  let eve = 0;
  const applyTime = () => {
    weather.at(day.time);
    setTime(day.time, weather.grey);
    syncLight();
    eve = eveningOf(day.time);
  };
  const reflect = (dt: number) => {
    const low = eve > 1.4 && eve < 3.6, want = day.time < 4 ? (low ? 1 : 0) : low ? 2 : day.time > 5 && day.time < 8.5 ? 3 : 0;
    envDip = want === env ? Math.min(1, envDip + dt * 0.7) : dt > 1 ? 0 : Math.max(0, envDip - dt * 0.9);
    if (envDip === 0) jeep.setEnv(envs[(env = want)]);
    jeep.setEnvIntensity(shine01());
  };
  /** how much of the sky they reflect */
  const shine01 = () => envGain * (0.45 + 0.55 * envDip) * (1 - 0.35 * weather.grey);
  applyTime();
  reflect(9); reflect(9);
  await breath();
  shade.update(true);
  await shown();

  // the logbook (logbook.ts): L opens it, and the game waits. (Before the photo mode: while it is open it gets the keys first)
  let started = params.has('auto'), redraw = 0;
  const book: Logbook = new Logbook({
    L, peaks, views: stops.views, can: () => !photo.on && !map.on, where: () => (started && !trip.arrived ? me() : null),
    onOpen: () => { keys.clear(); sound.horn = false; sound.hold(true); display.hold(); },
    onClose: () => { sound.hold(false); display.release(); },
  });
  addEventListener('resize', () => { redraw = 12; });
  const trip = new Trip(L, peaks, hud, chase, day, (note) => book.trip(note));
  hud.drawMap(peaks);
  await breath();
  const camp = new Camp(L, T, world, colliders, props.scatter, jeep, day, chase, hud, PHONE);
  scene.add(camp.group);
  await breath();
  // New Year at the party on top of the mountain above Spangmik
  const midnight = new Midnight(L, T, low, day, hud);
  scene.add(midnight.fireworks.group);
  camp.midnight = midnight;
  camp.drive = () => { if (walker.on) getIn(); };
  camp.thud = () => sound.tap(TAP.soft);
  sound.hearth.at = camp.fire.at;
  await breath();
  // flat tyres (flat.ts); ?flat=1..4 cuts that one as soon as you are on your way, to try it
  const flat = new Flat(world, colliders, props.scatter, jeep, day, hud, sound);
  scene.add(flat.work);
  // (its tools and hands are got ready while the air goes out, not when you bend down to it)
  flat.ready = () => { renderer.setRenderTarget(post.target); renderer.compile(flat.work, camera, scene); renderer.setRenderTarget(null); };
  let changing = false;
  let cutFirst = +(params.get('flat') ?? 0) - 1;
  const rn = makeNearest();
  const floor = (x: number, z: number) => { const g = world.ground(x, z, gTmp); return g.h + Math.max(0, g.water); };
  await breath();
  // the big map (bigmap.ts): G or a click on the little one opens it, and the game waits; the marker you put on it (goal.ts)
  const goal = new Goal(L.roads);
  /** why you can't be somewhere else at once just now: what has to be done first */
  const notNow = () => (!camp.packed ? (jeep.kind.home ? 'pack up first' : 'pack up the tent first') : walker.on ? `get back ${jeep.kind.open ? 'on' : 'in'} first` : flat.on || flat.headlamps < 1 ? 'finish the wheel first' : null);
  /** the marker is on another player: it goes where they go, and it goes away when they leave. (If only the line broke, it waits) */
  const follow = () => {
    const to = goal.spot;
    if (to?.kind !== 'player' || !door) return;
    const o = door.other(to.id!);
    if (o) onPlayer(L.roads, o, to);
    else if (door.gone(to.id!)) { goal.set(null); hud.mark(null); hud.message(`${to.name} has left`, 4); }
  };
  const map: BigMap = new BigMap({
    L, T, peaks, views: stops.views, goal, floor, been: (name) => book.been(name), can: () => started && !trip.arrived && !photo.on && !book.on, at: () => ({ ...here(), yaw: walker.on ? walker.yaw : jeep.yaw }),
    why: notNow,
    go: (to) => jump.go(to),
    others: door ? () => door.others() : undefined, follow,
    onMark: (spot) => hud.mark(spot),
    onOpen: () => { keys.clear(); sound.horn = false; sound.hold(true); display.hold(); },
    onClose: () => { sound.hold(false); display.release(); },
  });
  if (door) hud.others = () => door.others();
  // the photo mode (photo.ts): K stops the game and lets the camera go
  const photo = new Photo({
    camera, renderer, get jeep() { return jeep; }, at: me, day, low, ratio: () => dynres.ratio, can: () => { if (halls.inside) hud.message('No photos inside the halls, please', 4); return started && !halls.inside; }, far: (u, v) => post.distance(u, v),
    floor, thumb: PHONE ? () => touch! : undefined,
    keep: (picture, at, label) => book.keep(picture, at.x, at.z, label),
    label: (p) => {
      const alt = `${(Math.round(toRealAlt(floor(p.x, p.z)) / 10) * 10).toLocaleString('en-IN')} m  ·  ${day.watch}`;
      const top = peaks.find((q) => Math.hypot(q.x - p.x, q.z - p.z) < 60);
      if (top) return [top.name, alt];
      const view = stops.beside(p.x, p.z);
      if (view) return [view.name, alt];
      if (!L.roads.nearest(p.x, p.z, 12000, rn)) return ['Ladakh', alt];
      const s = rn.s, far = (q: Place) => L.roads.apart(placeSpot(q), s), near = L.places.reduce((a, b) => (far(b) < far(a) ? b : a)), lake = L.places.find((q) => q.name === 'Pangong Tso')!, branch = L.roads.on(s);
      if (!branch && s > lake.s) return [lake.name, alt];
      return [far(near) < 170 ? near.name : `The road to ${s < 0 ? L.side.name : L.places.find((q) => q.s > s && L.roads.on(q.s) === branch)?.name ?? (branch ?? lake).name}`, alt];
    },
    onOpen: () => { keys.clear(); sound.horn = false; sound.hold(true); display.hold(); },
    onClose: () => { applyTime(); reflect(9); reflect(9); shade.update(true); sound.hold(false); display.release(); },
  });
  /** what the lake doesn't mirror: the grass and the dust aren't worth drawing twice */
  const plain: THREE.Object3D[] = [sky.dome, cover.group, dust.mesh, smoke.mesh, landDust.dust.mesh, skids.mesh, splash.mesh, clods.mesh, powder.mesh, ford.group];
  /** the pictures that the scene is drawn into */
  const pictures = [{ to: post.target, not: [] }, { to: water.mirrored, not: [...plain, water.group] }];
  /** the shaders of another one, before it is shown */
  const dress = (ride: Ride) => {
    ride.setEnv(envs[env]);
    const own = new Ahead(renderer, scene, camera, pictures);
    own.add(ride.group); own.add(ride.shade);
    return own.all();
  };
  /** another vehicle, where this one stands (garage.ts) */
  const take = (ride: Ride) => {
    ride.place(jeep.pos.x, jeep.pos.z, jeep.yaw, world);
    scene.remove(jeep.group, jeep.shade);
    jeep = ride;
    bringOut();
    jeep.setEnv(envs[env]);
    reflect(0);
    lamps(post.lampOn);
    camp.jeep = jeep;
    flat.take(jeep);
    gears.take(jeep);
    skids.reset();
    chase.cut();
    post.upscale.cut();
    if (started) hud.message(`Now the ${jeep.kind.word}`); else title.paint(jeep.setPaint(jeep.paintIndex));
    redraw = 12;
    door?.dressed();
  };
  /** the places and viewpoints you came to without driving: they don't count for the logbook until you have been away from them */
  const skipped = new Map<string, number>();
  /** it is dark now (jump.ts): there, on the road, as if you had just stopped. Or by another player, wherever they are now */
  function goTo(to: Spot) {
    map.close();
    const who = to.kind === 'player' ? door?.beside(to.id!) ?? null : null;
    if (to.kind === 'player' && !who) return hud.message(door?.gone(to.id!) ? `${to.name} has just left` : `No word from ${to.name} just now. Try again in a moment`, 4);
    const s = who ? who.s : landing(L, to);
    outward(s);
    acc = stuckTime = rested = stood = offRoad = 0;
    righted = -9;
    settled = t + 0.6;
    lastS = s;
    skids.reset();
    if (who) stand(who);
    chase.ahead();
    post.upscale.cut();
    trip.jumped(s);
    day.loose();
    for (const p of [...L.places, ...stops.views]) if (L.roads.apart(s, p.s) < 60) skipped.set(p.name, p.s);
    if (who) {
      // (no room near them, or none that isn't taken: then the marker shows the rest of the way)
      if (who.far > 60) { goal.set(to); hud.mark(to); } else if (goal.spot?.id === to.id) { goal.set(null); hud.mark(null); }
      return hud.message(who.far > 60 ? `The nearest road to ${to.name}. The marker shows you the rest of the way` : who.behind ? `${to.name} is right behind you` : `You are with ${to.name}`, 5);
    }
    // (a summit is still to be climbed, and a marker off the road to be driven to)
    if (to.kind !== 'summit' && to.s !== null) { goal.set(null); hud.mark(null); }
    if (to.kind === 'place') hud.showPlace(to.name, L.places.find((p) => p.name === to.name)!.sub);
    else if (to.kind === 'view') hud.showPlace(to.name, 'Viewpoint');
    else hud.message(to.kind === 'summit' ? `The road at the foot of ${to.name}. The climb is yours` : to.s === null ? 'The nearest road to your marker' : 'You are at your marker', 5);
  }
  /** on foot, R: never lost, and never stuck. Beside it; and straight back onto the motorcycle, which it picks up if it is down */
  function backToIt() {
    if (!jeep.kind.open && walker.beside(jeep)) {
      post.upscale.cut();
      return hud.message(`Back at the ${jeep.kind.word}`);
    }
    getIn();
    if (jeep.down) return recover();
    settled = t + 0.6;
    hud.message(`Back ${jeep.kind.open ? 'on' : 'in'} the ${jeep.kind.word}`);
  }
  /** when R last turned it back up, when the motorcycle last went down, and until when another R is only the same one pressed twice (s) */
  let righted = -9, fellAt = -9, settled = -9;
  /** down again so soon after it was picked up (s): it is no place to ride, so R takes it to the road */
  const SOON = 5;
  function recover() {
    // rolled over: back on its wheels where it is, so a climb isn't lost. (The motorcycle: on the nearest spot it can ride off
    // from.) Otherwise back to the road.
    let why = 'Back on the road';
    if (jeep.down) {
      const again = jeep.kind.open && fellAt - righted < SOON, spot = again ? null : jeep.rise(world);
      if (spot) {
        jeep.place(...spot, world);
        skids.reset();
        hud.message(byTouch(jeep.words.up));
        righted = t;
        settled = t + (jeep.kind.open ? 0.6 : 1.5);
        return;
      }
      why = again ? 'Down again so soon: back on the road' : 'No room to stand it up here: back on the road';
    } else if (t < settled) return;
    L.roads.nearest(jeep.pos.x, jeep.pos.z, 12000, rn);
    placeOnRoad(rn.s, jeep.yaw);
    skids.reset();
    righted = -9;
    hud.message(why);
  }

  // what never moves needn't be asked where it is every frame
  for (const g of [T.group, road.group, props.group, cover.group, tracks.group, stops.group, halls.group]) { await breath(); g.updateMatrixWorld(true); g.updateMatrixWorld = () => {}; }

  for (const g of [props.group, stops.group, halls.group]) lighter.thin(g);

  /** the shaders nothing has needed yet (rehearse.ts) */
  const ahead = new Ahead(renderer, scene, camera, pictures);
  await gently(T.first(jeep.pos));

  // --- start screen --------------------------------------------------------------
  const begin = (e: Event) => {
    if (started || garage.waiting) return;
    started = true;
    display.enter(e);
    touch?.whole();
    title.leave(chase);
    door?.drive();
    hud.showPlace(L.places[0].name, L.places[0].sub);
    hud.first((learning = true));
  };
  const title: Title = new Title({ L, book, garage, keys: keyList, go: begin, repaint });
  title.paint(jeep.setPaint(jeep.paintIndex));
  if (started) { title.leave(chase, true); door?.drive(); }

  // --- loop -----------------------------------------------------------------------
  const STEP = 1 / 120;
  let acc = 0, t = 0;
  /** where on the roads (roads.ts); not known before the first frame */
  let lastS = NaN;
  const emit = [new THREE.Vector3(), new THREE.Vector3()];
  const smokeAt: THREE.Vector3[] = [];
  const dustAt: THREE.Vector3[] = [], snowAt: THREE.Vector3[] = [];
  const sNear = makeNearest(), wNear = makeNearest();
  const handles = { ahead, lighter, get jeep() { return jeep; }, garage, keys, controls, touch, L, T, world, colliders, renderer, dynres, placeOnRoad, scene, camera, post, chase, cover, props, water, hidden, dust, landDust, skids, ford, splash, tracks, stops, trip, camp, midnight, flat, walker, halls, photo, book, map, goal, jump, skipped, peaks, shade, sound, day, weather, door, time: (k: number) => { day.time = k; day.stopped = true; applyTime(); reflect(9); reflect(9); shade.update(true); } };

  // is the sun's disc in sight past the ridges? (for the glare on the lens)
  let frameNo = 0;
  const landAt = (x: number, z: number) => T.groundAt(x, z);
  const sunInSight = () => sunFrom(camera.position);
  function sunFrom(p: THREE.Vector3) {
    const d = SUN_POS;
    if (d.y > 0.95) return 1;
    let open = 1;
    for (let q = 12; q < 8000 && p.y + d.y * q < 520; q *= 1.07) open = Math.min(open, (p.y + d.y * q - landAt(p.x + d.x * q, p.z + d.z * q)) / (q * 0.012) + 0.5);
    return Math.max(0, open);
  }

  // for the camera: the way to the road ahead (to look into the bends), and how near one of the big views is
  let offRoad = 99;
  const roadAhead = () => {
    if (offRoad > 9 || jeep.forwardSpeed < 2) return null;
    const p = L.roads.at(lastS), on = Math.sin(jeep.yaw) * p[3] + Math.cos(jeep.yaw) * p[4] < 0 ? -1 : 1;
    const q = L.roads.at(L.roads.along(lastS, on * (18 + jeep.speed * 0.9)));
    const dx = q[0] - jeep.pos.x, dz = q[2] - jeep.pos.z;
    return dx * dx + dz * dz > 60 ? Math.atan2(dx, dz) : null;
  };
  const here = () => { const { x, y, z } = me(); return { x, y, z, s: lastS || 0, off: offRoad }; };
  /** the steering that keeps it straight along the road */
  const roadTurn = () => {
    const p = L.roads.at(lastS), d = Math.atan2(p[3], p[4]) - jeep.yaw;
    return jeep.speed > 1 ? THREE.MathUtils.clamp(Math.atan2(Math.sin(d), Math.cos(d)) * 2, -1, 1) : 0;
  };
  const BIG = ['Shey', 'Thiksey', 'Khardung La', 'Chang La', 'Pangong Tso'];
  const bigViews = L.places.filter((p) => BIG.includes(p.name)).map((p) => p.s);
  const viewHere = () => {
    if (offRoad > 40) return 0;
    let k = 0;
    for (const s of bigViews) k = Math.max(k, 1 - THREE.MathUtils.smoothstep(L.roads.apart(lastS, s), 25, 120));
    return k;
  };

  const TWO_LAMPS = [0.86, 0.97, 2]; // (how the beam shows in the air: post.ts)
  const lamps = (k: number) => { jeep.setLamps(k); post.lampOn = k; if (k > 0) { jeep.lampPose(post.lampA, post.lampB, post.lampDir); post.lampAir.fromArray(jeep.kind.beam.air ?? TWO_LAMPS); } };
  /** the same, unless you are on foot: then they are out, and it is your head torch that is lit */
  const shine = (k: number) => { lamps(walker.on ? 0 : k); if (walker.on) walker.torch(jeep, halls.inside ? 0 : k); }; // (in the halls there are lamps)

  /** the first few keys are on the screen, until you have driven for a moment (s) */
  let learning = false, driven = 0, rested = 0, pushed = false;
  let stuckTime = 0, splashT = 0, splashW = 0, afloat = false, lying = false;
  const mid = new THREE.Vector3();
  const frame = (dt: number, real: number) => {
    jump.update(real);
    // the logbook, the map, the choice of a vehicle or the list of keys is open, or a phone is held upright: nothing moves, so the picture behind it is drawn again only if
    // the window has changed its size or another vehicle stands there
    if (book.on || map.on || garage.on || menu?.on || (started && keyList.on) || door?.on || (!photo.on && touch?.wait(started))) { touch?.show(''); door?.wait(dt); if (redraw > 0) { redraw--; frameNo++; picture(0, real, me()); } return; }
    if (photo.on) {
      touch?.show(photo.bare || photo.busy ? '' : 'fly');
      // the game stands still; only the camera and, if you like, the sun move
      frameNo++;
      if (photo.update(dt)) { applyTime(); reflect(9); reflect(9); shade.update(); } else reflect(dt);
      if (!camp.on && !flat.on) shine(THREE.MathUtils.smoothstep(eve, 2.5, 2.9) * (walker.on ? 1 : photo.lamps)); // (else the lamp is the lantern)
      flat.shown = false;
      door?.wait(dt, true);
      picture(dt, real, photo.middle(mid));
      photo.after();
      return;
    }
    t += dt;
    acc += dt;
    // (at the end of the road it is brought to a stop for you)
    const ctl = trip.arrived ? { throttle: jeep.forwardSpeed > 0.6 ? -1 : 0, steer: roadTurn(), handbrake: jeep.speed < 0.7 } : started && !camp.on && !flat.on && !walker.on ? controls() : { throttle: 0, steer: 0, handbrake: false };
    let n = 0;
    while (acc >= STEP && n < 10) { jeep.step(STEP, ctl, world); sound.feel(jeep, STEP); if (!walker.on) chase.feel(jeep, STEP); acc -= STEP; n++; }
    if (n === 10) acc = 0;
    jeep.syncObject();
    door?.frame(dt, acc);
    // out of its depth: it floats
    if (jeep.phys.afloat > 0.9) { if (!afloat) hud.message(PHONE ? 'Afloat! You can paddle and steer as you drive' : 'Afloat! W and S paddle, A and D steer'); afloat = true; } else if (jeep.phys.afloat < 0.1) afloat = false;
    gears.update(dt, ctl.throttle > 0);
    // pressing on the throttle and going nowhere: say how to get out
    stuckTime = ctl.throttle !== 0 && jeep.speed < 0.6 ? stuckTime + dt : 0;
    if (stuckTime > 2.5 && jeep.upsideDownTime === 0) { hud.message(PHONE ? 'Stuck? Back up, or tap the gold button to get back on the road' : 'Stuck? Back up with S, or press R to get back on the road'); stuckTime = -6; touch?.stuck(); }
    if (!jeep.kind.open && jeep.upsideDownTime > 2) { hud.message(byTouch(jeep.words.down), 4); jeep.upsideDownTime = -30; }
    // off the motorcycle: said at once, and the key for it stays on the screen until it is pressed
    const fell = !!jeep.kind.open && jeep.down;
    if (fell && !lying) { fellAt = t; hud.message(walker.on ? worded('The bike fell over! Press R to pick it up', 'The bike fell over!') : byTouch(jeep.words.down), 4); }

    // dust off the tarmac, thrown harder by a spinning or sliding wheel; white smoke from tyres sliding on tarmac
    const loose = !jeep.surface.road || jeep.surface.dirt > 0.45;
    let rate = jeep.onGround && loose && jeep.surface.water < 0.02 ? Math.min(140, Math.max(0, jeep.speed - 3) * 6) : 0;
    let smokeRate = 0, snowRate = 0;
    rate *= 1 - wetOf(jeep.surface.lies);
    smokeAt.length = 0;
    dustAt.length = 0;
    snowAt.length = 0;
    for (const w of jeep.tyres) {
      const l = w.contact ? w.g.lies : null, wet = wetOf(l);
      if (l && l.snow > 0.3 && jeep.speed + w.slip > 2) { snowRate += l.snow * (Math.max(0, jeep.speed - 4) * 2.2 + w.slip * 9); snowAt.push(w.hit); }
      if (!w.contact || w.g.water > 0.02 || w.slip < 1.5) continue;
      const tarmac = w.g.road && w.g.dirt < 0.45;
      if (tarmac) { if (w.slip > 3) { smokeRate += (w.slip - 3) * 14; smokeAt.push(w.hit); } } else if (wet < 0.5) { rate += w.slip * 10 * (1 - wet); dustAt.push(w.hit); }
    }
    // wheels in the water throw up rings and froth
    if ((splashT -= dt) < 0 && jeep.speed > 0.8) {
      const w = jeep.phys.wheels[(splashW = (splashW + 1) % 4)];
      if ((w.contact || jeep.phys.afloat > 0.5) && w.g.water > 0.04 && !ford.wash.covers(w.hit.x, w.hit.z)) { addRipple(w.hit.x, w.hit.z, Math.min(0.8, 0.25 + jeep.speed * 0.06)); splashT = 0.22; }
    }
    // but the stream over the road is pushed aside by them, all the way through
    for (const w of jeep.tyres) if (w.contact && w.g.water > 0.01) ford.push(w.hit.x, w.hit.z, jeep.vel.x, jeep.vel.z, dt, jeep.kind.track ? 0.15 : 0.21);
    ford.update(t, dt);
    splash.update(t, dt, jeep.tyres, jeep.vel, jeep.kind.track ? 0.05 : 0.11);
    if (L.ford.near(jeep.pos.x, jeep.pos.z)) rate *= THREE.MathUtils.smoothstep(L.ford.offEdge(jeep.pos.x, jeep.pos.z), 0.5, 5); // (the ground beside it is wet)
    rate *= 1 - 0.9 * passAt(jeep.pos.x, jeep.pos.z) * passHigh(jeep.pos.y); // (the tops of the passes are wet)
    dust.update(dt, dustAt.length ? dustAt : jeep.rearContacts(emit), Math.min(220, rate), jeep.vel);
    smoke.update(dt, smokeAt.length ? smokeAt : emit, Math.min(160, smokeRate), jeep.vel);
    powder.update(dt, snowAt.length ? snowAt : emit, Math.min(170, snowRate), jeep.vel);
    clods.update(t, dt, jeep.tyres, jeep.vel, jeep.kind.track ? 0.05 : 0.11);
    landDust.update(dt, camera, jeep.pos);
    skids.update(dt, jeep.tyres, jeep.phys.ground, jeep.speed, jeep.kind.track);

    // the time of day: the sun and every registered colour slide along; the lamps come on in the dusk
    frameNo++;
    const quick = day.sliding;
    if (started && day.tick(dt, Math.max(0, L.roads.abreast(lastS || 0)) / L.road.length)) {
      applyTime();
      // (its shade: redrawn every other frame while N hurries the sun along, else bit by bit)
      if (!quick) shade.creep(); else if (frameNo % 2 === 0) shade.update();
    }
    weather.update(dt, day.time);
    if (weather.grey < 0.05) saidGrey = false;
    else if (weather.grey > 0.6 && started && !saidGrey && hud.quiet) { saidGrey = true; hud.message('A grey, windy day. There may be snow on the passes', 5); }
    reflect(dt);
    // (a thumb pushes the pad anew: as a walking key)
    const push = !!touch && !!(touch.ahead || touch.left);
    if (push && !pushed && camp.on && !camp.about && started && !trip.arrived) getUp();
    pushed = push;
    if (walker.on) walker.update(dt, jeep, camp.on && !camp.about);
    halls.update(dt, me(), walker.on);
    shine(THREE.MathUtils.smoothstep(eve, 2.5, 2.9) * camp.headlamps * flat.headlamps);
    const open = started && !trip.arrived && !walker.on;
    midnight.update(dt, t, me(), camp.on);
    camp.indoors = walker.on && !!halls.inside;
    const gift = walker.on && !fell && props.party.reach(walker.pos);
    camp.gift = gift;
    camp.update(dt, started && !trip.arrived && (walker.on || !flat.busy), t, walker.on ? walker : null, keys.has('KeyF'));
    sound.hearth.loud = camp.crackle;
    if (cutFirst >= 0 && cutFirst < 4 && jeep.speed > 5) { flat.cut(cutFirst); cutFirst = -1; }
    flat.update(dt, open && !camp.on, keys.has('KeyF'));
    if (flat.on !== changing) { // (from the wheel to your own eyes, and back)
      changing = flat.on;
      chase.look = changing ? (right, down) => flat.peer(right, down) : null;
      chase.cut();
      post.upscale.cut();
    }

    const at = me();
    if (fell && !camp.on) hud.prompt('Pick the bike up', 'R'); else if (lying && !camp.on) hud.prompt(null);
    lying = fell;
    if (walker.on) {
      walker.see(camera);
      if (camp.gliding) chase.fromEyes(dt, camp.centre, groundAt);
      const tent = camp.offer;
      if (!camp.on && !fell) { // (they have their own lines)
        const lines: [string, string][] = gift ? [['Open the gift', 'F']] : [];
        // (sitting down you came to look, not to read)
        if (!gift && !walker.sits) {
          if (walker.reaches(jeep)) lines.push([jeep.kind.open ? 'Get on' : 'Get in', 'X']);
          if (tent) lines.push([tent, 'F']);
        }
        if (walker.hint) lines.push([walker.hint, 'C']);
        const [first, ...then] = lines;
        if (first) hud.prompt(...first, ...then); else hud.prompt(null);
      }
    } else if (flat.on) flat.see(camera);
    else {
      title.look(chase, jeep, t, ready && !measuring);
      chase.update(dt, jeep, groundAt, landAt, roadAhead(), viewHere());
      // (the first time you have stood still for a moment on the way: that you can get out)
      if (jeep.speed > 5) rolled = true;
      stood = open && rolled && !walked && !camp.on && !flat.busy && !jeep.down && jeep.phys.afloat < 0.1 && jeep.speed < 0.3 ? stood + dt : 0;
      if (stood > 1.5 && hud.quiet && !PHONE) { walked = true; hud.message(`Press X to get ${jeep.kind.open ? 'off' : 'out'} and walk`, 4); }
    }
    if (learning && ((driven += jeep.speed > 3 ? dt : 0) > 3 || walker.on)) hud.first((learning = false));
    if (touch) {
      touch.show(open && !camp.on && !flat.on ? 'drive' : walker.on && !camp.on || camp.on && camp.state !== 'sleep' ? 'foot' : '', jeep.down, jeep.speed, walker.on && walker.sits);
      // (what a phone has a button for whenever it can be done: getting out once you stand still, and a photo at a viewpoint)
      const free = started && !trip.arrived && !learning && !camp.on && !flat.on && !fell, still = open && jeep.speed < (rested > 0.6 ? 0.6 : 0.3) && !jeep.down && jeep.phys.afloat < 0.1;
      rested = free && still ? rested + dt : 0;
      const more: [string, string][] = rested > 0.6 && flat.headlamps === 1 ? [[jeep.kind.open ? 'Get off' : 'Get out', 'X']] : [];
      if (free && (walker.on || more.length) && !halls.inside && stops.beside(at.x, at.z)) more.push(['Take a photo', 'K']);
      hud.also(more);
    }
    sound.horn = started && !walker.on && (keys.has('KeyB') || !!touch?.horn);
    sound.engine = !camp.quiet && !flat.on && !walker.on;
    const bang = midnight.fireworks.heard(t, camera);
    if (bang) sound.bang(bang);
    sound.update(jeep, ctl, toRealAlt(at.y), camera, walker.on ? !!halls.inside : chase.mode === 2 && !jeep.kind.open && !flat.on);

    // where are we on the road: place banners and the HUD
    if (L.roads.nearest(at.x, at.z, 400, sNear)) {
      const s = sNear.s;
      if (started && s !== lastS && L.roads.apart(s, lastS) < 40) for (const p of L.places) if ((p.s || lastS < 0) && L.roads.passes(lastS, s, p.s) && !skipped.has(p.name)) hud.showPlace(p.name, p.sub);
      lastS = s;
      offRoad = sNear.d;
      for (const [name, at] of skipped) if (L.roads.apart(s, at) > 250) skipped.delete(name);
      if (started && offRoad < 60) for (const p of L.places) if (L.roads.apart(s, p.s) < 30 && !skipped.has(p.name)) book.reach(p.name, day.watch);
    } else if (frameNo % 30 === 0 && L.roads.nearest(at.x, at.z, 12000, sNear)) { lastS = sNear.s; offRoad = sNear.d; } // (far off it: roughly, for the kilometres)
    const view = started && stops.stopped(at.x, at.z, walker.on ? 0 : jeep.speed);
    if (view) { if (!skipped.has(view.name)) book.see(view.name); hud.showPlace(view.name, PHONE ? 'Viewpoint' : walker.on ? 'Viewpoint  ·  press K for a photo' : 'Viewpoint  ·  press K for a photo, X to get out'); }
    if (started) trip.update(dt, jeep, lastS || 0, offRoad, walker.on ? at : null);
    hud.update(dt, jeep.speed * 3.6, toRealAlt(at.y), lastS || 0, at.x, at.z, walker.on ? walker.yaw : jeep.yaw);
    hud.drive(jeep.gearLabel, jeep.rpm, jeep.phys.throttle, jeep.phys.brake, jeep.kind.dial);
    hud.clock(day.watch, day.stopped);
    picture(dt, real, at);
    // (no pin in the driver's seat: it would hang over the dash)
    follow();
    const there = goal.spot && goal.update(dt, here(), camera, (chase.mode !== 2 || walker.on) && !camp.on && !flat.on && !trip.arrived, landAt);
    if (there) { hud.mark(null); hud.message(there.kind === 'mine' ? 'You are at your marker' : there.kind === 'player' ? `You are with ${there.name}` : `You have reached your marker: ${there.name}`, 4); }
  };

  /** the first picture can be drawn: until then it is only worked out, all but the drawing */
  let ready = false;
  /** how fast this machine is, is being found out */
  let measuring = false;
  /** the world as it is, from where the camera is. middle: what the shadow map goes round */
  const picture = (dt: number, real: number, middle: THREE.Vector3) => {
    jeep.seenFrom(camera.position);
    jeep.gather();
    door?.draw();
    lights.update(THREE.MathUtils.smoothstep(eve, 2.3, 3.2), post.height, camera.fov);
    const at = camera.position;
    sky.update(t, middle, weather, weather.grey * passSnow(at.x, at.y, at.z));
    water.update(t, frameNo < 4 || L.indus.nearest(camera.position.x, camera.position.z, 450, wNear) || ford.near(camera.position) || zoneAt(camera.position.x, camera.position.z) > 0);
    driftClouds(t, weather);
    blow(t, weather.wind);
    uJeep.value.compose(jeep.group.position, jeep.group.quaternion, jeep.group.scale).invert();
    const high = renderer.domElement.height;
    T.detail(camera.position, high);
    lighter.update(camera, high);
    hidden.update(camera.position);
    if (ready && !measuring && T.fill(camera, jump.dark ? 60 : started || PHONE ? 2 : 4)) lighter.make(jump.dark ? 30 : 1.5); // (on the start screen there is time for more, and while the screen is dark)
    props.update(t, camera, post.height, jeep.headlight, weather.grey);
    props.party.update(t, dt, camera, post.height, eve);
    camp.fire.sees(camera, post.height);
    midnight.fireworks.update(t, camera, post.height);
    cover.update(t, camera);
    stops.update(camera.position);

    // resize (which clears the canvas) before drawing, never after, or the change shows as a blank frame
    post.scale = photo.on ? photo.scale(PHONE ? dynres.scale : low ? 0.85 : 1) : jump.dark || measuring ? dynres.scale : dynres.sample(real);
    if (!photo.on && renderer.getPixelRatio() !== dynres.ratio) renderer.setPixelRatio(dynres.ratio);
    post.fit();
    const zone = pangongOn ? zoneAt(camera.position.x, camera.position.z) : 0;
    post.zone = zone;
    sky.zone.value = zone;
    // the lake's mirror, while it's near
    water.mirror(scene, camera, PHONE && door?.group ? [...plain, door.group] : [...plain], ready ? THREE.MathUtils.smoothstep(zone, 0.0, 0.2) : 0);
    halls.see(camera, t, post.height);
    post.indoors += ((halls.inside ? 1 : 0) - post.indoors) * Math.min(1, dt * 2);
    const sun = (eve < 2.9 ? sunInSight() * (1 - weather.grey) : 1) * halls.glare(camera);
    post.sunOpen += (sun - post.sunOpen) * Math.min(1, dt * 8);
    eye += (1 + eyeGain * (1 - sun) + 0.45 * flat.shade(LIGHT_DIR) - eye) * Math.min(1, dt * 1.5);
    post.exposure = exposure * eye * (photo.on ? photo.bright : 1) * (1 + 0.2 * post.indoors); // (and what is seen out of the door is bright)
    post.upscale.blur = photo.on ? photo.lens : 0;
    post.upscale.fine = photo.last;
    if (door) post.upscale.others = door.moving;
    if (photo.on) post.upscale.focus = photo.focus;
    if (ready) post.render(scene, camera, jeep.group.matrixWorld, t);
  };

  // The first picture, before anybody sees it: all is put where it will be, then the land in it is made, and then the graphics
  // card gets what it needs for it
  await loading.say('Letting in the light…', 1);
  frame(1 / 60, 1 / 60);
  await gently(T.seen(camera));
  T.hurry();
  T.detail(camera.position, renderer.domElement.height);
  await rehearse(renderer, scene, camera, post.target, post.passes);
  ahead.pass(post.air.mat);
  ahead.pass(shade.mBlend);
  for (const o of scene.children) ahead.add(o);
  await ahead.all();
  ready = true;
  // How large can the scene be here, and how many pictures a second? (One straight after the other, and the quickest counts: a card
  // that was idle takes a moment to get up to speed, and much is made for the first picture of a size)
  measuring = true;
  await dynres.measure(async (size) => {
    dynres.size = size;
    await shown();
    let best = Infinity;
    // (the third only if they don't take too long)
    for (let k = 0, since = performance.now(); k < 2 || (k < 12 && performance.now() - since < (k < 3 ? 260 : 130)); k++) { const from = performance.now(); frame(1 / 60, 1 / 60); settle(renderer); if (k) best = Math.min(best, performance.now() - from); }
    return best;
  });
  // (and once at the size it is going to be, for which the card needs new pictures to draw into)
  frame(1 / 60, 1 / 60);
  settle(renderer);
  measuring = false;
  loading.done();
  making = false;
  (window as unknown as { __game: unknown }).__game = handles;

  // the screen's ticks come 17 or 33 ms apart in turn; evened out, the drive runs smoothly over them
  let was = 0, pace = 1 / 60;
  const speed = SpeedNote.asked ? new SpeedNote(renderer, post, dynres, tier, sound) : null;
  renderer.setAnimationLoop((now: number) => {
    if (!dynres.due(now - was)) return;
    const dt = Math.min(0.1, Math.max(0.001, (now - was) / 1000));
    was = now;
    pace += (dt - pace) * (dt > 0.08 ? 1 : 0.2);
    frame(pace, dt);
    dynres.drawn(renderer);
    speed?.tick(now, dt, performance.now());
  });
}

init().catch((e) => { console.error(e); stuck('start'); });
