# Haven: a Ladakh road-trip game

Until 29 December 2026 the working title was *Jullay Road*. *Jullay* is the Ladakhi hello, and it stays in the game as that: on the board in Leh, and where you arrive. The sign at the New Year party says Haven. What the browser keeps (your logbook, summits, colours) is still stored under `jullay`, so that nobody loses it.

A Three.js driving and road-trip game. You drive a 4x4 across a map shaped like Leh-Ladakh. You camp where night finds you, and you fix the jeep when the mountains break it. Along the way you see the scenes people ride to Ladakh to see.

## The idea in one paragraph

You start in Leh with a jeep, a full tank, a spare tyre and a roof rack. The map is Ladakh compressed into something you can drive: the Indus valley, the big passes, the monasteries on their ridges, the lakes. Nothing tells you where to go. You choose a road and drive it. The road is the game: hairpins under a 5,000 m sky, river crossings, gravel that wants to throw you off a corner. Things go wrong. A tyre goes flat on the scree, the engine gasps for air at the top of a pass, the light starts to go before you reach the next village. You make camp, light a stove, watch the stars come out, and carry on in the morning.

## Pillars

1. **The road is the hero.** Driving should feel physical: weight, grip, slope, the jeep labouring uphill and running away downhill. Every route should have a shape you remember.
2. **Scenes worth stopping for.** Each region gets at least one "pull over and stare" moment, built from the reference photos: Pangong turning from turquoise to ink, Thiksey stacked up its hill, prayer flags snapping at the top of Chang La.
3. **Small troubles, not punishment.** Breakdowns, weather and nightfall are there to make the trip a story. Fixing a tyre should be a short, satisfying hands-on task, not a game-over.
4. **Calm by default.** No timer, no enemies, no score chasing in the main mode. Challenges can be layered on later as optional modes.
5. **Inspired by, not copied from.** The map follows the real road network and the real look of Ladakh, compressed and simplified. Photos are used to study shapes and colours, never pasted in as textures (see Licensing).

## Setting and map

### Scale

Real Ladakh is far too big to drive at real scale, so the world is compressed:

| | Real | Game |
|---|---|---|
| Horizontal distance | 1 km | 40 m (1 : 25) |
| Height | 12 m | 1 m (1 : 12, so slopes read about 2x steeper than real) |
| Leh to Pangong Tso | 157 km, about 3 h | about 5.6 km, about 5 min (smoothing trims some corners) |

The HUD shows **real** altitude and real kilometres, so the altimeter climbs past 5,300 m at Chang La as it would on the real road. The extra vertical exaggeration keeps passes dramatic after the horizontal squeeze.

### Road geometry

The routes come from `docs/reference/routes/*.gpx`: OpenStreetMap road centrelines with SRTM elevation. They are projected to metres, scaled, smoothed, and used as the spine of the world. The terrain is generated around them, so every road always sits in a valley or on a cut ledge, the way real Ladakh roads do.

### Regions (full game)

From the reference set, region by region:

| Region | Roads (GPX) | Signature scenes |
|---|---|---|
| Leh and the Indus valley | kargil-leh-highway, start of most routes | Leh Palace over the old town, Shanti Stupa, Shey, Thiksey, poplar-lined fields |
| Chang La and Pangong | pangong-tso-road-leh-spangmik | the pass with flags and the BRO sign, the first sight of Pangong, camps at Spangmik |
| Khardung La and Nubra | khardung-la-road-leh-to-nubra, nubra-shyok-road-hunder-turtuk | the switchback stack, Diskit Maitreya, sand dunes at Hunder, Turtuk's apricot village |
| Changthang | tso-moriri-road-chumathang-korzok, mahe-hanle-road, hanle-umling-la-demchok | Tso Moriri, Hanle's open plain and dark sky, Umling La |
| Zanskar | kargil-zanskar-road, nimmu-wanla-photoksar-padum, padum-darcha-shinku-la, nimmu-chilling-gorge-road | the Zanskar gorge, Photoksar, Phuktal in its cliff, Padum |
| Manali highway | leh-manali-highway | Gata Loops, More Plains, Taglang La, Sarchu camps |
| Srinagar side | srinagar-sonamarg-zojila-dras | Zoji La, Dras, Kargil |

## Core loop

1. **Plan.** Look at the paper map, pick a road, check fuel and spares.
2. **Drive.** Climb, descend, cross water and scree, and watch the gauges.
3. **Deal with it.** A flat, an overheat, low fuel, a closed road, the light going.
4. **Stop.** Camp, refuel in a town, take a photo at a viewpoint.
5. **Arrive.** Each landmark you reach goes in your logbook with the photo you took there.

## Systems

### The jeep

- A rigid-body model on four sprung wheels: a weight shift you can feel, tyres that slide past their grip, grip that changes on tar, gravel, sand, snow and water. (Slice 1 has this; see below.)
- Low-range 4x4 for steep and loose ground; 2WD uses less fuel on tar.
- **Altitude power loss:** the engine makes less power the higher you are. Climbing Chang La in high range should feel heavy.
- Upgrades later: tyres, snorkel, roof tent, auxiliary tank, winch.

### Other vehicles

The jeep is the default. Others can be picked on the start screen, where you see the one you picked standing in Leh, or with `J` when you stand still. There are the motorcycle, the camper van and the pickup (`VEHICLES.md`).

- **Motorcycle:** light and quick. It leans into bends and balances itself, and its rider puts a foot down when it stops. A hard crash throws it over. It slides to a stop on its side with the rider beside it, and `R` puts you back on it, facing a free way. You camp beside it with the same tent.
- **Camper van:** heavy and slow, best on the road, and it leans in bends. You sleep inside: the roof goes up, an awning comes out and the windows are lit, so it needs no tent.
- **Pickup:** a 4x4 with four doors, and the camping things in its open back. Longer and heavier than the jeep: steadier on bumps, but it turns wider. You camp beside it with the tent, and the tailgate comes down.

### Breakdowns and repairs

Short, hands-on tasks. The world pauses around you; it is not a menu.

| Problem | Trigger | Fix |
|---|---|---|
| Flat tyre (built) | fast over sharp stones off the road | stop, get out and change it with your own hands, seen through your own eyes: undo the nuts, jack up, swap the spare, let down, tighten. The old tyre is plugged and becomes the spare. |
| Overheating | long climbs in low gear | idle with the bonnet open, top up coolant from the jerry can |
| Fuel | distance and climbing | jerry can on the roof; real fuel stops only in a few towns |
| Stuck | sand, mud, a stream crossing | low range, reverse and rock it, recovery boards, winch later |
| Battery / starting cold | very cold nights at altitude | warm-up, a push start downhill |

### Camping

- Pitch anywhere flat enough. Better spots are near water and out of the wind.
- Set up: roof tent or ground tent, stove, light.
- A night passes as a short time-lapse: stars, the Milky Way, the cold. You can stop it to look around.
- Camps are save points.

### Time, weather, seasons

- Day/night cycle. Night driving is possible but dark and slow, with headlights only.
- Weather: clear, high wind, snow flurries on the passes, a closed pass that reopens later.
- Seasons later: summer by default, then autumn gold poplars, then winter with frozen lakes and closed passes.

### Body and altitude (optional, light touch)

Altitude sickness as a soft mechanic: sleeping high without having acclimatised in Leh blurs the edges of the screen and makes you slower the next morning. It can be switched off.

### Photography and the logbook

- A photo mode with free camera, depth of field and time-of-day scrubbing.
- A logbook page per landmark, filled in by visiting it and taking a photo.

### People and traffic (later)

Army convoys, painted trucks, other riders on bikes who wave or stop at the passes, a tea tent at the top of a pass, dhabas and homestays in villages.

## Art direction

From the reference photos (`docs/reference`, 310 reusable images) and `research-notes.md`:

- **Light:** hard, high-altitude sun and a deep blue sky that fades to pale haze at the horizon. Long shadows in the late afternoon.
- **Mountains:** big bare slopes of scree, banded rock in ochre, rust, purple-grey and khaki, ridged crests, snow only on the high tops.
- **Valleys:** pale gravel floors, a green ribbon of fields, poplars and willows where water reaches.
- **Buildings:** whitewashed flat-roofed blocks with dark window frames and a brown band of brushwood stacked along the roof edge. Monasteries stack up their ridges, with a dark red top storey and gold finials.
- **Roadside kit:** chortens, mani walls, prayer-flag lines and poles, BRO signboards, yellow-black crash barriers, snow poles, milestones.
- **Water:** Pangong goes from turquoise over the shallows to deep blue. The Indus runs clear blue-green, as it does outside the melt season.

Shapes are smooth and softly bevelled, not low-poly. Lighting comes from colour and shape rather than textures pasted from photos.

## Technical plan

- **Stack:** Three.js (r187), TypeScript, Vite. No physics engine: a custom vehicle model on the heightfield is lighter and easier to tune.
- **Terrain:** a heightfield built from the GPX road spine. The road corridor is flattened, valleys widen and narrow by region, the mountains are shaped by simulated erosion, rivers and lakes are carved in, and hills are raised under landmarks. The ridges' shadows are worked out on the GPU and follow the sun. Each region is one chunked mesh.
- **Props:** merged into one mesh per area (houses, monasteries), or instanced (trees, rocks, chortens, poles).
- **Performance:** 60 fps where the machine can, a steady 30 on integrated graphics (Intel UHD), with quality tiers, dynamic resolution, one shadow map that follows the car, and no per-prop lights.
- **Streaming (full map):** regions load as the car approaches. Each region is generated from its own GPX files and cached.

## Slice 1: Leh to Pangong (built)

The first playable map, in this repo:

- The real Leh → Karu → Chang La → Tangtse → Spangmik road, from `pangong-tso-road-leh-spangmik.gpx`, compressed to about 5.5 km.
- **The road** (`src/layout.ts`, `src/road.ts`, `src/terrain.ts`): smooth enough to drive at speed, all the way over the pass.
  - **Hairpins:** the squeezed-together switchbacks are opened out until the legs are about 27 m apart and no bend is tighter than about 10 m, on an even gradient.
  - **A different road on each stretch** (`src/layout.ts`, `src/tar.ts`): a small table says how old, how broken, how mended and how clearly painted the tar is. A good highway with yellow edge lines runs along the Indus, cracked tar with potholes and gravel climbs from Sakti, a gravel track crosses Chang La, and new black tar with white lines follows the lake. The wheels feel gravel just where it is drawn.
  - **Its surface:** the grain, cracks and loose stones are baked into two small pictures when the game starts. The shader adds the wheel tracks, mended squares, worn lines, potholes, sand blown over the edges and the ragged edge itself.
  - **Ground:** the terrain is an 8 m grid, cut into 2 m cells along the road so it lies flat under the tarmac and never pokes through. A shoulder ramps from the tarmac down to the ground. The lake shore and river banks are cut finer in the same way, so the waterline is a curve.
  - **The way in to Pangong:** the valley the road arrives by lies a little below the lake, so a low beach ridge of gravel holds the water back, and the lake is drawn only where it can really reach.
- **The mountains** (`src/erode.ts`, `src/far.ts`, `src/terrain.ts`, `src/carving.ts`, `src/closeup.ts`, `src/relief.ts`, `src/rock.ts`, `src/rocks.ts`): worn into shape by water, as the real ones are.
  - **Erosion:** rivers cut the land down from the valley floors upward, and slopes too steep to stand slide away. That gives sharp crests, spurs that branch and gullies that join. How high a range stands and how steep its rock holds change along the road, from rounded brown hills to bare crags.
  - **A different country at each place** (`src/country.ts`): fourteen kinds of mountains, read off the reference photos and pinned along the road, some on one side only. Each sets how high and steep the land stands, how craggy, how round, how deeply gullied, its stone, its sand and its snow. The evening sun's way into the valleys was measured and kept open.
  - **To the horizon:** the same erosion runs on a coarser grid for 7 km past the map on every side, so the far ranges are real land that hazes and catches the light like the near ones.
  - **Close up:** gullies, ribs and hollows finer than the grid are baked into a relief map at load, with photographs of real scree and rock laid over it: whole slopes from the air, and the small stones at your feet.
  - **Crags and blocks** (`src/rocks.ts`): scanned rock breaks out of the steep ribs, and what has come off it lies below. The same on a phone as on a laptop, and solid.
  - **Rock:** colours change range by range (ochre, rust, purple-grey, khaki, dark granite). Steep faces show their strata, the slopes below carry pale scree, and snow lies above a line that dips on the north faces and slides off the cliffs.
  - **The lower hills** (`src/knolls.ts`): their edges are worn round, and most of all their tops, so that you can drive over them and park there. Tops up to 110 m high are rounded in full and from 170 m on not at all; edges up to 90 m and from 150 m. The roads, the water, the hills with buildings, the nine summits and the big mountains stay as they were. The gullies that are cut into the land afterwards (`src/carving.ts`) keep away from these tops: none within 12 m, all of them from 40 m on.
- Leh with its palace on the ridge and Shanti Stupa; Shey and Thiksey on their hills above the Indus; the villages of Karu, Sakti and Tangtse with fields and poplars; Chemrey on its hill; Chang La with snow, prayer flags, a chorten, a tea stall and a BRO sign; Pangong Tso with camps at Spangmik.
- **The jeep's driving** (`src/vehicle.ts`): a rigid body of 1,750 kg on four raycast wheels, stepped 120 times a second.
  - **Suspension:** each wheel has a spring, a damper, a bump stop and anti-roll bars, so the body rolls in corners, dives under braking, squats as it pulls away and can land a jump.
  - **Tyres:** the grip rises to a peak and stays there, inside a friction circle where the bend comes first: the engine and the brakes get what it leaves. Grip and rolling drag change on tarmac, dirt on the tarmac, loose ground and water. Below walking pace the tyres hold, so the jeep parks on a slope without creeping.
  - **Engine and gearbox:** a diesel torque curve, an automatic 5-speed with reverse, a torque converter, engine braking and power loss with altitude. The HUD shows the gear and an rpm bar.
  - **Highest gear** (`src/gears.ts`): the gearbox goes no higher than the gear you choose, and in it the engine keeps its pace, downhill too. `Q` one up, `E` one down, `1` to `5` (`6` on the motorcycle) straight to it, `0` all of them. It starts in gear 3, about 50 km/h, and each vehicle keeps its own.
  - **Pedals:** a key is all or nothing, so the game has a foot. Hold `W` and the throttle goes down over 1.6 s; let go and it eases off, half up in 0.4 s; press again and it carries on from there, so tapping holds a speed. The brake takes half a second. The bar beside the speed shows the pedal: gold for the throttle, red for the brake. Pulling away up a slope, the jeep is held until the engine pulls harder than the slope, so it does not roll back.
  - **Steering:** made for keys, which are all or nothing. A tap turns the wheel a little; holding the key turns it as far as the ground holds at that speed and no further, so it does not slide. Hold it all the way over in a bend you are too fast for, and the vehicle takes the engine off and brakes a little by itself until the bend is made. The motorcycle does the same when it leans as far as it can.
  - **Brakes** (`S` or `Space`): held a little under the point where the tyres let go, more so at the back, so it stops in a straight line and keeps its line when it brakes in a bend. `S` goes on into reverse, `Space` only stops.
  - **Crashes:** the body itself hits the ground, so the jeep can roll over. Hitting walls, rocks and trees pushes it back. `R` turns a rolled jeep back up where it lies; on its wheels, `R` puts it back on the road.
  - **Anywhere:** you can leave the road and drive over the whole land.
    - **Climbing:** low range (`L` on the HUD) and locked axles pull it up. Past about 30° it is pressed onto the slope, more the steeper it gets, so it grips and does not tip over. It climbs slopes of 60°. Let go of the pedals on a mountainside and it brakes by itself.
    - **Water:** the jeep floats in the Indus and Pangong. `W` and `S` paddle, about 25 km/h.
    - **Past the map:** the far ranges can be driven too, up to 4 km out (`ROAM` in `src/far.ts`). They are coarser than the map, with stones and the jeep's shadow drawn on the piece you are on.
    - **Camera:** on a mountainside the chase camera leans with the slope.
    - Tested without a browser, steering straight for the highest point near by: 297 of 300 tops reached from the road, 196 of 200 in the far ranges, no roll-overs (before: 2 of 40, with 11 roll-overs).
  - Tested numbers, with all gears: 0–100 km/h in about 10 s, a 132 km/h limit (100 off-road), 13 m to stop from 50 and 39 m from 90, about 1 g in a corner with 4° of roll.
- **The jeep's look** (`src/jeep.ts`, `src/jeepbody.ts`, `src/envmap.ts`): a 4x4 in seven paints (black by default) with clear-coat that reflects a baked sky, mountains and sun.
  - **Two bodies:** `Jeep.seenFrom()` picks one for each picture. From the driver's seat it is the plain, straight-edged one (`src/jeep.ts`); from anywhere outside it is a rounder one with more on it (`src/jeepbody.ts`). The cabin and the wheels are the same in both. A change to what the driver sees goes in the first, a change to the look from outside in the second. The physics know nothing of either.
  - **Body from outside:** a domed bonnet, sides that bulge a little with a crease along them, rounded flares with their bolts, door lines, hinges and handles, a curved six-slot grille between round headlamps, shaped bumpers with a winch, hoop, shackles and fog lamps, mirrors on arms, a snorkel, rock sliders, mud flaps, a fuel filler and a Ladakh number plate.
  - **Roof and inside:** a worn canvas top stretched over its hoops, with clear windows, a dashboard, seats and a steering wheel that turns. The roof rack, a basket of tube, carries jerry cans, a bag, a bedroll, a shovel and a string of prayer flags.
  - **Wheels and axles:** treaded tyres on plain steel wheels with brake calipers. Axles and shocks move with the suspension.
  - **Dirt:** dust builds up on the lower body on loose ground, and a crossing deeper than about 35 cm washes it off.
  - **Lamps:** the brake lamps light when you brake, with a red glow round them and, at night, red light on the road behind (`src/stoplamp.ts`). The reversing lamps light in reverse.
- **What makes them look real** (`src/finish.ts`, `src/realparts.ts`): how the surfaces look from outside, for all four vehicles.
  - **Shade:** how much of the sky each place on it sees is worked out once, when it is made, in a box of small cells (`nooks()`). Wheel arches, gaps and the underside are dark, and nothing shines there.
  - **Paint and glass:** they mirror the dark road close by, not only the bright land. A thin film of dust is always there.
  - **Parts:** tyres with separate blocks, wheels with a depth, lamps with a mirror or a lens behind the glass.
  - From the driver's seat all this is off (`Finish.outside`), so the driver's view stays as it is.
  - **The rider's clothes** (`src/clothes.ts`): one picture, drawn when the bike is made, holds the cloth, seams and folds of the jacket, trousers, gloves and boots.
- **Marks and dust** (`src/skids.ts`, `src/dust.ts`): on loose ground the jeep leaves two tracks wherever it goes, deeper where a wheel slides; on tarmac a slide leaves rubber. They only darken what they lie on, so they are right on sand, on snow and at night, and they fade after a few minutes. Off the road the wheels raise a soft, ragged cloud of dust that hangs, drifts with the wind and takes the colour of the ground; on tarmac, wheelspin makes tyre smoke.
- **Cameras** (`C`, `src/camera.ts`): chase, far, and the driver's seat on the right-hand side, with the dashboard in view.
  - **Framing:** the jeep rides low in the picture and the horizon lies under the middle, so the mountains and the sky get the larger part. Where the skyline stands high it looks up further, and at the big views (Shey, Thiksey, Chang La, the lake) it stands back a little.
  - **Bends:** it looks part of the way to where the road goes next, so a hairpin opens up before the jeep turns into it.
  - **Mouse look** (`src/display.ts`): the game takes the mouse when you set off, so the cursor can't leave the window, and moving the mouse turns the camera. `Esc` lets it go; a click in the game, or the button at the top right, takes it back. The button beside it makes the game fullscreen. The logbook, the map, the choice of a vehicle and the photo mode have the cursor while they are open. On a touch screen you drag to look around.
  - **Shake:** every knock from the wheels, felt at each step of the physics, moves a spring; loose ground adds a fine tremble.
- **Buildings** (`src/kit.ts`, `src/buildmat.ts`): one shader draws plaster, wood, brushwood, gold, rubble stone, glass, paint, tin and cloth, with fine detail worked out per pixel. No photo textures are used.
  - **Houses:** walls lean in a little on a rubble-stone footing, with a brushwood band under the roof edge. Windows sit in the Ladakhi black trapezoid frame, with a lintel and dentils. The whitewash has old patches, streaks and grime at the foot, and the mud bricks show where it has chipped.
  - **Rooftops:** fodder stacks, water tanks, solar panels, dishes and a flag pole with a string of flags. Some houses have a glazed sunroom.
  - **Monasteries:** a dark red top storey with a brushwood frieze and gold discs, a gold-roofed pavilion with victory banners, and the dharma wheel between two deer.
  - **Leh Palace:** dark open windows and wooden balconies on the upper floors.
  - **Lighting:** gold and glass reflect the sky, and at night that reflection dims away.
- **The valley floors** (`src/terrain.ts`, `src/relief.ts`, `src/tracks.ts`, `src/scatter.ts`):
  - **Dry streams:** water is followed from every point of the land down to the river. Where enough of it comes together there is a bed of pale cobbles with gravel bars in it, cut a little into the ground.
  - **The ground:** sand, grey gravel and rust-coloured sand change over, with pavements of dark stones the wind has swept clean, and small rises.
  - **Strewn over it:** stones in the beds, boulders at the foot of the slopes, scrub in clumps, and the ruts of jeeps that left the road before you.
- **Fields and trees** (`src/fields.ts`, `src/cover.ts`, `src/flora.ts`, `src/props.ts`): around the villages, along the Indus between Shey, Thiksey and Karu, and near Chemrey.
  - **Fields:** each plot has its own crop (green or ripe barley, cut barley with sheaves, leafy crops, mustard, bare ploughed ground), with low banks between the plots and dry stone walls that stop the jeep.
  - **Trees:** poplars, cut-back willows, osiers, broad trees, apricots and groves of young poplars. They stand on the banks, never in the crop and never in front of a road sign. Far off, simpler versions take their place.
- **Trees, bushes and stones** (`src/scatter.ts`): each shape is one draw for the whole map. Every few metres the game picks which copies are in view, near enough and not behind a hill.
- **The trip** (`src/trip.ts`, `src/peaks.ts`): where the two roads to the lake meet at Spangmik the jeep rolls to a stop, the camera swings out over the lake, and a card says how the trip went. Nine summits along the road have a name, a cairn and prayer flags; the little map shows them, and which you have stood on is kept between visits. The jeep gets up every one of them, some only slowly and in low gear. Each top is worn down to a small, nearly level place (`src/crown.ts`), so the cairn stands on the ground and the jeep can stop beside it.
- **The net of roads** (`src/roads.ts`, `src/cutting.ts`): the game can hold any number of roads. The main line runs from Khardung La through Leh to Pangong, and every other road is a branch that leaves an older one.
  - **One number for every place:** on the main line it is the distance along the road, as before. Every branch has numbers to itself: from 10,000, from 20,000 and so on. Only `L.roads` may say how far it is from one road to another, or which way.
  - **The land:** a branch is cut into the finished land, and leaves level with the older road. What stands in its way is left out, and nothing else on the map moves.
  - **Where two roads meet** they are one tar: no painted line or edge runs across the mouth, and the height goes over from one road's to the other's, so a wheel feels no step.
- **The road to Upshi** (`src/layout.ts`, `src/upshi.ts`): at Karu the road to Chang La bends left, and this one goes straight on up the Indus, 16 km on the counter. Upshi has a yard to turn round in, shops, a tea stall, houses and chortens. Behind it the road goes on along the river.
- **The river road, Upshi to Pangong** (`upTheIndus` in `src/layout.ts`, `src/riverland.ts`): the second way to the lake, 109 km on the counter. Up the gorge of the Indus past Chumathang, over the high plain at Nyoma and the low Tsaga La (4,630 m), past Chushul and along the shore to Spangmik. The plan is in `RIVERROAD.md`; so far the road and its land are built.
  - **A road that joins at both ends** (`Branch.to`): it leaves one road and runs into another. `L.roads` finds the shortest way through the whole net.
  - **Its valley** is opened through the finished land before the road is cut into it: the floor, the river's new bed and the slopes. Nothing outside it moves.
- **The road to Hemis** (`src/layout.ts`, `src/hemis.ts`): just before the road to Upshi, this one turns right, crosses the Indus and climbs into a gorge, 7.7 km on the counter. The monastery comes in sight at the last bend. There is a yard to park in, and you come back the same way. On foot (`X`) you can go up to the court and into its two halls (`src/halls.ts`)
  - **The bridge:** a branch can have a span (`Branch.span`), where the land is not raised to meet it. The deck counts as ground only for a jeep that is no more than 1.5 m below it, so the river stays open underneath. A collider can have a height too: the railings stop what is on the deck, and the stone ends what is under it.
  - **Yards** (`Branch.yards`): level places cut into the land with the road, here the car park and the monastery's court.
- **The trail above Spangmik** (`aboveSpangmik` in `src/layout.ts`): a rough trail from the last tents up to 6,210 m, 42 km on the counter, to the New Year party (`NEWYEAR.md`). This one is made up: the mountain is the map's own, but no real track goes up it. Rocks lie along its edge instead of painted blocks (`edgeStones` in `src/props.ts`). On it lie ice, mud, broken stones and snow (`src/trail.ts`), each with its own grip, sound and tyre marks; flags, lanterns and piles of stones show the way (`src/trailmarks.ts`). In the yard at the top stands the party (`src/party.ts`): a "2027" sign and strings of bulbs, a fire, a tea tent, butter lamps with dough ibex and white scarves, a pile of stones with prayer flags on the highest spot, and gifts, five of which open with `E` on foot. Its lights burn from sunset till morning and can be seen from Spangmik; none of them is a real lamp. At midnight, for whoever is up there, there are a countdown (`src/midnight.ts`) and small fireworks over the lake (`src/fireworks.ts`)
- **The road to Khardung La** (`src/layout.ts`, `src/khardung.ts`, `src/khardungtop.ts`): a side road from Leh, 27 km on the counter, up to 5,359 m and back the same way.
  - **One line, two ways:** the distance along the road is 0 at the start in Leh, grows towards Pangong and is below 0 on the way to Khardung La (`L.line`). `L.road` is the road to Pangong alone.
  - **The land:** the hills north of Leh are lifted to meet the road, worn by the same erosion, and set down on the finished land. The land as it was before is kept (`T.before`), and what is dealt out by chance goes by it, so the road moves nothing elsewhere on the map.
- A HUD with speed, the time, real altitude, km to Pangong, place names as you arrive and a minimap.

- **Pangong's air** (`src/pangong.ts`): near the lake only, the air is drawn as a volume. By day the lake lies in clear air, as in the photos, and a faint breath of mist comes with the evening. The ridges throw shafts of shade through the haze, and the sun's glints draw a blue anamorphic streak. The grade shifts to the lake's own, and the clouds are self-shadowed. It fades in about 25 real km before the shore and costs nothing elsewhere. Press `V` to compare with it off, or add `?pangong=0`. The techniques come from One Revolution (see `docs/rnd-one-revolution.md`).

- **The water** (`src/water.ts`, `src/waves.ts`): the bridge game's water, with the same formulas and numbers. One shader draws Pangong and the Indus and works out what you'd see through real water.
  - **Ripples:** they come from physically timed waves. Far out on the lake broader waves take over, with patches of calm and breeze. On the Indus the current carries them along.
  - **The bed:** you see it through the water, bent by the ripples: pale rippled sand, with dark meadows of weed further out (pebbles in the Indus). Red is absorbed first with depth, so the turquoise shallows and the deep blue further out come from the depth itself. A moving net of sunlight (caustics) plays over the sand, and the jeep's shadow falls on it.
  - **Reflection:** a clean sky, and near the lake the real mountains.
  - **Foam:** wavelets break along the beach, white water streams down the river, and the jeep's wheels throw up rings and froth.
  - **The stream over the road** (`src/ford.ts`, `src/fordwater.ts`, `src/splash.ts`): shortly before Pangong a shallow stream crosses the road in a dip where the tar is washed out. It is a thin, clear film over the real ground, so gravel, stones and broken tar show through it. The wheels move it: a 20 m grid of waves lies round them and is worked out as you drive, with froth that drifts off with the current and drops that fly up. So do your feet.
  - **The same colours on screen:** the bridge game shows its water through a softer curve than our finish pass, so the shader works out the colour as it looks there and undoes our curve (`UNFINISH_GLSL` in `src/post.ts`). If the grade in the finish pass changes, change that with it.
  - **Left out:** the bridge game's coral, which has no place in a Himalayan lake, and its view from under the water.
  - **Source:** the bridge game's water is a port of water-world (see Licensing).
- **The time of day** (`src/daytime.ts`, `src/light.ts`, `src/sunshade.ts`, `src/sky.ts`): it passes by itself (`src/clock.ts`), about 25 minutes from one afternoon to the next. On the way out from Leh the sun keeps step with the road, slower for someone who stops to look and quicker for someone in a hurry, so that the lake comes into sight near sunset. `N` moves on to the next stage (golden hour, sunset, dusk, night, sunrise, morning, day) and `T` stops the sun and starts it again.
  - **The sun moves:** it sinks into the north-west, up the length of Pangong and down the Indus valley, and rises in the north-east behind the lake's ranges. The ridges' shadows follow it, so you can watch the shade climb until only the summits are lit. While the sun creeps, its shade is worked out a strip at a time in the background and blended in.
  - **Clouds:** their shadows slide over the land, the road, the houses and the jeep alike.
  - **The weather** (`src/weather.ts`, `src/wind.ts`): each drive draws its own day, and so does each new dawn. Fair days have more or fewer clouds, clearer or hazier air, more or less wind. About one drive in four is grey: a lid of cloud with holes that let patches of sun wander over the slopes, far ranges that fade out, and a hard wind. There are never two running, and it clears from the golden hour on, so the sunset is never lost. One wind moves everything: its gusts cross the land as long fronts that bend the grass and the trees, lift the prayer flags and raise dust off dry ground, and you hear them pass.
  - **The air:** haze lies thick in the valleys and thin over the passes, turns the ranges blue with distance and glows toward the sun.
  - **The sky:** at sunset the west goes gold and the clouds catch it. In the east the pink band and the earth's blue shadow rise.
  - **In a ridge's shade:** the picture opens up a little, as your eyes would, so you can still see the road.
- **Night** (`src/night.ts`, `src/nightlights.ts`): the last stage, a clear full-moon night.
  - **Sky:** the Milky Way, about as many stars as you would see from a really dark place, twinkling more near the horizon, now and then a falling star, and the moon where the afternoon's sun stood. The ridges throw shadows by its light too.
  - **Jeep, van and 4x4:** two headlamps and two fog lamps, each lighting the road from its own corner (`getLampsInfo` in `src/light.ts` works all four out from the one real light). The headlamps show as two beams in the air. The tail lights glow red and brighten when you brake. The paint's reflection of the sky fades with the light.
  - **Motorcycle:** its one lamp points down at the road, with almost no light above the horizon. The beam stays level when the bike leans, and turns a little into the bend. Nothing flashes before the rider's eyes in a bend: at night the mirrors and the dial do not catch the moon, and from the saddle no lit air is drawn. By day the mirrors flash in the sun as before.
  - **Villages and camps:** about half the windows are lit, with a bulb over some doors. The tents of the camp at Spangmik (`src/lakecamp.ts`) glow warm from inside, with a lantern over the porch, and Pangong mirrors the moonlit ranges.

- **Chang La** (`src/pass.ts`, `src/passair.ts`): the top of the pass has its own cold, which fades out some way down on both sides.
  - Snow lies lower here than anywhere else on the road, and the plough has left dirty, melting banks along it. The tar is wet, with slush, standing water and small streams across it. Dry snow blows over it all. Light snow falls in flurries, thicker on a grey day, and the headlamps light it up at night. None falls inside the jeep.
  - Prayer flags hang over the road and lie heaped round the chorten. There is a tin tea stall, parked motorbikes and an army hut. The stall's bulb burns at night; it is only a glow worked out for what stands near it, so it adds no light to the scene.

- **Camp** (`src/camp.ts`): `F` pitches the tent at any hour, from the driver's seat or on foot. It stands beside the jeep if there is dry, level ground, else by itself a few steps ahead of you, with its own kitchen and a lantern on a pole.
  - Small stones and shrubs are cleared away for it, and a crop is laid flat. It does not go on the road, in water, on steep or rough ground, or where a tree or a wall is in the way, and the game says which.
  - By day the clock goes on and `F` waits for the night. `X` packs up at any time.
  - The tent is a mountain dome: two crossed poles in sleeves with the fly drawn tight between them, hooded vents, cords and pegs, and a porch with one side rolled up on the pale inner tent and its door.
  - The engine and the headlamps go off, the stove is lit, and a lantern hangs on the roof rack. That lantern is the jeep's own headlight, borrowed, so camping adds no light to the scene.
  - In the evening the camera looks to the sunset as the time runs on, then turns to the Milky Way. The clock waits there until `F` lets the night go by to sunrise. Another `F` packs up and starts the engine.
  - Others on the road see your camp (`src/together/camps.ts`): where the tent, the fire and the lantern are goes over the line in small pieces, one with each word of where you are, and the rest is drawn from that. Their lantern and fire light the ground by a soft pool laid on it, so they add no light to the scene.

- **Flat tyres** (`src/flat.ts`): the stones off the road that you see are the ones that count. Each one taken fast wears at the tyres, the bigger the more, until one is cut. On the road, or slowly over the stones, nothing happens.
  - The air hisses out, and the tyre goes flat as a real one does (`src/slack.ts`): its tread lies on the ground, its sides fold and squeeze out at the foot. It shows the cut, and the grey ring rubbed on it if you drive on. The wheel drags to its side and slaps the ground. It limps on for as long as you like. The jeep and the pickup get them (`src/wheelset.ts` has what the wheel change needs to know of each: the size, the nuts, where the jack goes and where the spare is).
  - Stopped on level ground, `F` changes the wheel. You see it through your own eyes, down beside the wheel, with your own hands at work in leather gloves (`src/mechanic.ts`; the gloves and their grips are in `src/hands.ts`, the tools in `src/wheeltools.ts`). Hold `F` to undo the nuts, work the jack, let it down and tighten the nuts. The rest goes on by itself: the nuts come off by hand, the wheel too, you walk round for the spare, roll it back and put it on, plug the old tyre and hang it on the tailgate. The pickup's spare lies flat under its back: you kneel behind it, let it down and pull it out, and the old one goes back there. The mouse looks about a little.
  - At night a lantern stands beside the wheel, and away from it you have a torch on your head. Both are again the vehicle's own headlight.
  - Others on the road see you at it (`src/together/bench.ts`): what part of the work it is, where you are and how low you crouch goes over the line, and the rest is drawn from that.
  - It costs time and nothing else, and there is always a spare. `Y` turns flat tyres off and on.

- **On foot** (`src/walker.ts`): `X` gets you out and back in, always seen through your own eyes. Your head moves as a person's does (`src/gait.ts`): up over the leg that carries you and down onto the next, a little to each side, no two steps the same. You take a step to get going and to stop, slow down going sideways or backwards, and the knees take the stairs. Standing still, you breathe. If your computer is set to less movement, the head stays calm.

- **Photo mode** (`src/photo.ts`): `K` stops the game and lets the camera fly, with sliders for the time of day, zoom, blur, brightness and tilt, and a frame with the place and its height. `Enter` saves the picture in the Downloads folder, 3840 dots on its long side: it is drawn anew at that size from many frames. Closing it puts everything back as it was.

- **Pull-over spots** (`src/viewpoints.ts`): ten lay-bys at the best views, one for each page of the logbook, in a small table (name, km, side of the road). Each is a strip of gravel that follows the ground the wheels feel, a row of whitewashed stones, and a brown sign to be read from both ways. What would have grown or lain on the gravel is left out after everything else has been placed, so nothing else in the world moves.

- **The big map** (`src/bigmap.ts`, `src/mapland.ts`, `src/goal.ts`): `G` or a click on the little map opens it, and the game waits. It is painted once from the land's own heights and colours, with the road, places, viewpoints and summits on top. Pick any of them, or any spot, and a marker shows the way: an arrow and the distance at the top of the screen, and a pin in the world. The other players are on it too, first in the list: pick one, and the marker goes along with them, or **Go to …** takes you to them at once.
- **The logbook** (`src/logbook.ts`): `L` opens it, and the game waits. A page for each of the ten places holds the photos taken near it, the day you first came by, and the viewpoints and summits near it. The front has the tally and the trips that reached the lake. Going to another page turns a leaf over (styles only, 0.6 s); on a narrow window, or where the computer is set to show less movement, the page is simply there.
  - What is written is kept in `localStorage` (`jullay.book`), the photos in IndexedDB (`jullay`), at most eight to a page and 1600 dots on the long side. Nothing leaves the computer. Where the browser won't keep them, they last until the game is closed.

Not in slice 1: overheating, saving at a camp, fuel, the sounds of places (only the jeep has sound so far), other routes. Those are the next phases.

### The jeep's sound

Every sound is worked out in code as you drive (`src/jeepsound.ts`), so there are no recordings to download or credit. It starts with your first key or click, because browsers don't allow it before that.

- **Engine:** a four-cylinder turbo diesel. Each cylinder's puff goes down an exhaust pipe and its bang rings the block, so it knocks at idle, growls when it pulls and goes hollow when you lift off. Gear changes, the turbo's breath and the whine of low range and reverse are there too. Its tone started from measured recordings of a real four-cylinder diesel truck, then was made deeper and softer. Much of its bass sits at 150-500 Hz, because laptop speakers play almost nothing lower.
- **Starting it:** each vehicle starts as its kind does (`START` and `Starter` in `src/jeepsound.ts`): the clack of the starter going in, the engine turned over against one squeeze after another, the first uneven bangs, the jump, and then it settles. The jeep labours and coughs, the van is slow and deep and takes its time, the pickup whirrs for half a second and runs, the motorcycle's small starter pushes one big cylinder round and it barks. Warm, they start sooner. Set by measuring recordings of a diesel 4x4, a diesel van, a diesel car and a motorcycle; nothing of them is in the game.
- **Tyres:** a roar on tar, stones ticking and pinging on gravel, a rougher crunch on open ground, a squeal when they slide.
- **The rest:** wind that blows in the gusts you see and grows with speed and height, splashes and bubbles, springs, scraping, the ratchet of the handbrake when you hold `Space` standing still, and a horn that comes back off the mountains.
- **Crashes:** a heavy low blow, then steel folding up in many small crunches, then a few bits settling. It grows with how hard you hit, from a dull knock at walking pace to a long crunch at 80 km/h, and no two are the same. No clean notes anywhere: the first version had them, and it sounded like dropped crockery.
- **Fireworks** (`src/bangs.ts`): a thud and a hiss as a shell goes up, and some whistle. A burst is a sharp crack that is there at once, then the ground and the slopes throwing it back from all sides, duller and duller; no two are the same. Gold hisses as it sinks, and the last sparks crackle all over that part of the sky. Checked against recordings of real ones.
- **Where you listen from:** muffled and boomy in the driver's seat, more exhaust from behind, more engine from in front.
- **How it runs:** `src/sound.ts` reads the physics once a frame and `src/sound.worklet.ts` makes the sound on the browser's audio thread, so a slow frame can't make it stutter. It takes about 3-4% of one processor core.
- **On a phone:** its small speaker plays almost nothing of an engine and far too much of gravel. So each sound is brought up in its own way before they are mixed (`Lift`), and loose ground is made of duller stones, in waves. A computer's sound has none of this.
- **Keys:** `B` horn, `M` sound on or off, `-` and `+` volume. The setting is remembered.

Run it with `npm run dev` and open http://localhost:5173. Drive with `W` `A` `S` `D` or the arrows (`S` brakes, then reverses), `Space` for the brake, `R` to get back on the road, `C` for the camera and `Q` and `E` for a higher and a lower gear, and `F` to pitch the tent or change a flat tyre (`Y` turns flat tyres off). `K` opens the photo mode, `J` changes the vehicle when you stand still, and `X` gets you out to walk (`W` `A` `S` `D`, `Shift` to run) and back in when you stand beside it (`R` brings you back from anywhere: to the vehicle, or straight onto the motorcycle). Add `?q=low` or `?q=high` to force a quality tier, `?km=60` to start 60 real km down the road, `?time=sunset` to start at a time of day (`day`, `golden`, `sunset`, `dusk`, `night`, `sunrise`, `morning`), `?weather=grey` for a grey day (`fair`, or `clear` for always the same plain day), `?flat=1` to have a tyre cut as you set off (1 to 4: front left, front right, rear left, rear right), or `?vehicle=motorcycle` (or `van`, or `jeep`) to pick a vehicle by name. Press `P` to repaint the jeep (seven colours, remembered between visits), or add `?paint=0`…`?paint=6`.

## Roadmap

1. **Slice 1:** the Leh-Pangong road, driving, scenery. *(done)*
2. **Trouble:** flat tyres and the jack-and-spare repair *(built)*, overheating, fuel and jerry can.
3. **Camping and night:** day/night cycle, headlights, pitching camp, the night sky, saving.
4. **Second region:** Khardung La and Nubra, using the same terrain-from-GPX pipeline. Add region streaming.
5. **Feel pass:** sound, camera, surfaces, water crossings, weather.
6. **The rest of Ladakh:** Changthang, Zanskar, the Manali highway.
7. **Photo mode and logbook.** *(built)*

## Licensing and credits

- **Road lines** are © OpenStreetMap contributors, ODbL 1.0. The game must show that credit; it does so in the corner of the HUD. Do not redistribute the GPX files as our own data.
- **Elevation** is SRTM via OpenTopoData (public domain).
- **Photos** in `docs/reference/01-verified-reusable` are reference only, used to study shapes and colours. If a pixel from a photo ever becomes a texture, that texture carries the photo's licence and credit (see `docs/reference/README.md`).
- **One Revolution** (github.com/crossps/one-revolution-3js, MIT, © 2026 crossps): the volumetric air, Karis bloom, anamorphic streak and cloud self-shadowing round Pangong are ported from it. Licence in `LICENSES/one-revolution.txt`.
- **water-world** (github.com/iamtechartist/water-world, MIT, © 2026 Techartist): Pangong's waves, caustics, seeing the bed through the surface and the mirrored camera are ported from it. Licence in `LICENSES/water-world.txt`.
- **Rocks Ground 01** (polyhaven.com/a/rocks_ground_01, CC0): the small stones on the ground. See `LICENSES/poly-haven.txt`.
- **Aerial Rocks 01 and 04, and six scanned rocks** (Poly Haven, CC0): the slopes from the air, the crags and the boulders. See `LICENSES/poly-haven.txt`.
- **Night:** the night sky (Milky Way bake, stars, falling stars) and the way colours are given night values follow spacify's Isles (`src/isles/night.ts` there, our own project). The lamp glow in the air is One Revolution's closed-form `lampFog`.
- The `02-verify-before-use` class is not in this repo copy. If it is added back, it is look-only.

## Open questions

- How much does a breakdown cost: time only, or money and parts too?
- Is the full map one connected world, or regions linked by a map screen?
- Should passes close by time or by weather, or never?
- Is there a light story, for example delivering something to a monastery, or meeting the same riders again along the road?
