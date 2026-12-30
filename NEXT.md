# Haven: what to do next

The things we can do next: 12 in the order suggested on 25 December 2026, and five more for exploring, planned on 26 December. We take one at a time, and you can change the order whenever you like.

`IMPROVEMENTS.md` keeps the full notes for each step: what was built, how it was tested, and which files changed. This file is the short list. "Step" below is the number of the same job in `IMPROVEMENTS.md`.

## The list

| # | What | Size | Status | Step |
|---|---|---|---|---|
| | **How it looks** | | | |
| 1 | Different mountains at each place | Large | Built, waiting for your look | 21 |
| 2 | Better fields and trees | Medium | Built, waiting for your look | 11 |
| 3 | A better road | Medium | Built, waiting for your look | 4 |
| 25 | Fewer stars | Small | Built, waiting for your look | 34 |
| 26 | A new start screen | Medium | Built, waiting for your look | 35 |
| | **A living world** | | | |
| 4 | Life on the road | Large | To do | 10 |
| 5 | Sounds of places | Medium | To do | 7 |
| 6 | Weather | Medium | Built, waiting for your look | 9 |
| | **Things to do** | | | |
| 7 | Save the trip | Small | To do | 14, 15 |
| 8 | A logbook | Medium | Built, waiting for your look | 13 |
| 9 | Hot engine and fuel | Medium | To do | 16 |
| | **Bigger** | | | |
| 10 | Faster start | Medium | To do | 17 |
| 11 | Gamepad and phone controls | Medium | To do | 18 |
| 12 | Khardung La and Nubra | Very large | To do | 19 |
| | **Exploring** | | | |
| 13 | Mouse look and fullscreen | Small | Built, waiting for your look | 22 |
| 14 | A big map | Medium | Built, waiting for your look | 23 |
| 15 | One new mountain to climb, at Chang La, as a trial | Medium | Taken out: it did not fit Ladakh | 24 |
| 16 | More mountains with a shape of their own | Large | To do | |
| 17 | Side roads: Khardung La | Large | Built, waiting for your look | 25 |
| 19 | Three roads from Karu: Pangong, Upshi and Hemis | Large | Doing: parts 1 to 3 of 4 are built | 27 |
| 20 | Summits with room to stand on | Small | Built, waiting for your look | 28 |
| 27 | New Year 2027 on a mountain above Pangong | Large | Doing: steps 1 to 4 of 6 are built | 36, 37, 38, 39 |
| | **Driving** | | | |
| 18 | A throttle that goes down bit by bit | Small | Built, waiting for your look | 26 |
| 21 | Vehicles to choose from | Large | Built, waiting for your look | 30 |
| 39 | No more sliding, and brakes that stop it straight | Medium | Built, waiting for your look | 56 |
| 40 | The lower gear on `E` | Small | Built, waiting for your look | 57 |
| 23 | A better motorcycle | Medium | Doing: all but step 2 (steering) is built | 32, 45 |
| 24 | The stream over the road before Pangong | Small | Built, waiting for your look | 33 |
| 28 | Choosing the highest gear | Medium | Built, waiting for your look | 40 |
| 29 | A calmer start | Small | Built, waiting for your look | 41 |
| 30 | A 4x4 and a jeep that look real | Large | Built, waiting for your look | 42, 43 |
| 31 | A van and a motorcycle that look real | Large | Built, waiting for your look | 44, 45 |
| 32 | Light from all four lamps of a car | Medium | Built, waiting for your look | 46 |
| 33 | Brake lights that glow | Small | Built, waiting for your look | 47 |
| 34 | A real flat tyre, changed with your own hands | Medium | Built, waiting for your look | 48 |
| 35 | Better hands for the wheel change | Medium | Built, waiting for your look | 49 |
| | **More road** | | | |
| 36 | A second road to Pangong, along the Indus | Large | Doing: step 1 of 4 is built | 50 |
| 37 | Real tents at the lake | Medium | Built, waiting for your look | 51 |
| | **The opening** | | | |
| 38 | A new opening: the car, then a morning in the tent (`OPENING.md`) | Medium | Doing: step 1 of 3 is built | 52 |
| | **On foot** | | | |
| 22 | Out of the vehicle, and into the temples | Large | Doing: all but step 5 (Thiksey) is built | 31 |

**Status** is one of:

- **To do**
- **Doing**
- **Built**: it works and is tested, and waits for your look.
- **Done**: you have seen it and said it is good.

**Suggested first three:** 1, then 7, then 4. The views are the main point of the game, saving is small and useful, and life on the road changes the feel of the game the most.

## How it looks

### 1. Different mountains at each place

**Before:** one rule with random numbers shaped and coloured every mountain, so they all looked alike.

- [x] Pangong: cream and ochre pyramids across the water, with red-brown hills among them. Dark brown slopes under snow on the Spangmik side.
- [x] Leh: low pale hills, half buried in sand, and the blue-grey Stok wall across the river.
- [x] Shey and Thiksey: browner crags over long ramps of sand.
- [x] Karu to Sakti, past Chemrey: pinkish-brown, broken rock.
- [x] The climb from Sakti to Chang La: big, smooth, round slopes of brown stone.
- [x] Chang La down to Durbuk: sharp grey granite. Tangtse: wine-red slopes with pale streaks.
- [x] Tangtse to Pangong: pale cream rock on the left, dark grey on the right.

**Would make it better:** photos of Karu, Sakti, Durbuk, Tangtse and the roads between them. We have almost none, so those parts come from only a few pictures. The names to search are in `docs/places-in-the-game.md`.

**Done when:** you can tell where you are from the mountains alone.

### 2. Better fields and trees

**Before:** the green was too bright, they looked like toys up close, and the dust looked like separate round balls.

- [x] Calmer greens.
- [x] More kinds of tree: poplars, cut-back willows, osier bushes, broad trees, apricots and groves of young poplars.
- [x] Fields that differ from each other: green and ripe barley, cut fields with sheaves, leafy crops, mustard, bare ploughed ground, with dry stone walls.
- [x] Fields along the Indus between Shey, Thiksey and Karu, and near Chemrey.
- [x] Softer dust behind the jeep, which hangs and drifts with the wind.

**The cost:** the picture takes longer to draw between Thiksey and Karu, where most of the new trees are. The numbers are in step 11.

**Done when:** a village looks right from the driver's seat, not only from far away.

### 3. A better road

**Before:** the edges were blurry, and away from Chang La the road was the same brown almost everywhere.

- [x] Sharper tar, with grain and cracks.
- [x] Broken edges with gravel spilling over.
- [x] Clear centre and edge lines, worn away in places.
- [x] Patches, potholes and dark tyre tracks.
- [x] A look for each part: good tar by the Indus, broken tar on the climb, fresh tar by the lake.
- [x] Wet tar, slush and meltwater at Chang La.

**What changed under the wheels:** loose gravel now lies only where you see it. The good stretches lost their hidden gravel patches, so they grip better and raise less dust. The numbers are in step 4.

**Done when:** you can tell which part of the trip you are on from the road alone.

## A living world

### 4. Life on the road

**Now:** no traffic, people or animals.

- [ ] Painted trucks and army convoys that keep to their side and slow down for you.
- [ ] Bikers who wave as they pass.
- [ ] Yaks, goats and wild asses, and a herd crossing the road.
- [ ] People in the villages and at the pass.
- [ ] Birds over the lake and the cliffs.

**Watch:** this adds more to draw, so the speed has to be checked at every step.

**Done when:** you meet something every minute or so, and nothing drives through you.

### 5. Sounds of places

**Now:** only the jeep has sound.

- [ ] Flags flapping at the pass.
- [ ] The Indus.
- [ ] Small waves at Pangong.
- [ ] Monastery bells and horns.
- [ ] Birds and dogs in the villages.

**Done when:** with your eyes closed you can tell the valley from the pass.

### 6. Weather

- [x] Cloud shadows sliding over the land.
- [x] Gusts that move flags, trees, grass and dust together, and that you hear.
- [x] Light snow falling on Chang La.
- [x] Now and then a grey, windy day, with the far mountains fading out. It clears before sunset.
- [x] Fair days differ too: more or fewer clouds, clearer or hazier air, more or less wind.

**To see it at once:** `?weather=grey` for a grey day, and `?km=67&weather=grey` for snow on Chang La.

**Done when:** two drives on the same road don't look the same.

## Things to do

### 7. Save the trip

**Now:** the game remembers a few settings (paint, volume, flat tyres on or off) and the summits you have climbed, but not where you are.

- [ ] Remember the place and the time of day.
- [ ] "Carry on" or "Start from Leh" on the start page.
- [ ] Start from any place you have already reached.
- [ ] Waking up in camp saves the trip.

**Done when:** you can close the game and carry on later from the same place.

### 8. A logbook

`L` opens it anywhere on the road, and so does "Look in your logbook" on the start page, once there is something in it. The arrow keys turn the pages, and you see the leaf go over (step 29).

- [x] A page for each place, with the photos you took there.
- [x] Pull-over spots at ten of the best views, with a small sign.
- [x] At the front: the places, viewpoints and summits so far, and each trip that reached the lake.

It keeps itself in this browser, on this computer. It did not need number 7: that one is about where you are on the road, and is still to do.

**Done when:** after a trip you can open the book and look back at it.

### 9. Hot engine and fuel

- [ ] The engine gets hot on long climbs: stop, open the bonnet, add water.
- [ ] Fuel, with a can on the roof and pumps in a few towns.
- [ ] Both can be switched off with `Y`, like flat tyres.

**Done when:** a breakdown feels like part of the trip, not a punishment.

## Bigger

### 10. Faster start

**Now:** about 10 seconds before you can drive.

- [ ] Find what takes the longest.
- [ ] Keep the finished land on the device, so only the first visit is slow.
- [x] Show a view while waiting (step 35).

**Done when:** a second visit starts clearly faster than the first.

### 11. Gamepad and phone controls

**Now:** keyboard only.

- [ ] Gamepad, with smooth steering and pedals.
- [ ] On-screen controls for phones.
- [ ] A speed check on a real phone.

**Done when:** you can drive from Leh to Pangong without a keyboard.

### 12. Khardung La and Nubra

- [ ] The climb to Khardung La.
- [ ] The big Buddha at Diskit, the sand dunes at Hunder, and Turtuk.
- [ ] Load each region as you come near it.

The road data is already in `docs/reference/routes`.

**Done when:** you can drive from Leh over Khardung La to Turtuk.

## Exploring

### 13. Mouse look and fullscreen

- [x] The game takes the mouse when you set off: the cursor goes away and can't leave the window, and moving the mouse looks around. `Esc` lets the mouse go; a click in the game, or the "Mouse look" button at the top right, takes it back.
- [x] A "Fullscreen" button beside it, and on the start page.
- [x] The logbook and the photo mode get the cursor by themselves, and mouse look comes back when they close.
- [x] Dragging to look around still works while the mouse is free, and two old problems with it in the driver's seat are gone: right is right there too, and it no longer sticks looking to the side.

**Done when:** you find both buttons without being told, and looking around feels easy.

### 14. A big map

- [x] `G`, or a click on the little map, opens it, and the game waits.
- [x] The road, the places, the summits and the pull-over spots.
- [x] Pick one, or any spot on the land, and a marker shows how far it is and which way.

**Done when:** you open it to choose where to go, and find your way there by the marker.

### 15. One new mountain to climb, at Chang La

Built as a trial on 26 December, and taken out again on 27 December 2026. A sharp white peak like that does not belong around Leh, and the game should follow the real place. The natural hills are back.

### 16. More mountains with a shape of their own

One at a time, some with a track up.

**To think about first:** these are made-up shapes too, and the trial at Chang La (15) was taken out because the game should look like the real Ladakh.

- [ ] A striped pyramid at Pangong.
- [ ] Granite towers near Durbuk.
- [ ] A tilted red ridge at Tangtse.
- [ ] A flat-topped cliff above the Indus.

### 17. Side roads

- [x] From Leh up to Khardung La: 27 km on the game's counter, about two and a half minutes of driving, to a pass at 5,359 m. You come back the same way.
- [x] It is on the big map and the little map, as a road you may take or leave.

**To see it at once:** `?km=-26` starts you just under the pass. From a normal start in Leh, turn round: the road goes up behind you.

**Done when:** you see at the start that there are two ways to go, and the view from the top is worth the drive.

Nubra, beyond the pass, stays number 12.

### 19. Three roads from Karu

A real crossroads: left to Chang La and Pangong, straight on along the Indus to Upshi (about 13 km on the counter), right over a bridge to Hemis Monastery (about 7 km). At Hemis the road ends, and you come back the same way. (At Upshi it ended too, until no. 36.)

- [x] Part 1: the game can hold many roads. It went by one long line before. You see no change.
- [x] Part 2: the crossroads and the road to Upshi, with a village and a viewpoint. (The maps show the road already.)
- [x] Part 3: the bridge, the road to Hemis and the monastery, with a viewpoint.
- [ ] Part 4: a big direction board before Karu, and the last touches on the maps and in the logbook.

**Done when:** at Karu you stop and think about which way to go.

### 20. Summits with room to stand on

- [x] The nine tops are a little flatter, so the pole and the stones stand on the ground.
- [x] Room for the jeep beside the cairn.

**Done when:** a summit looks right from close by, and the mountain still looks sharp from the road.

### 27. New Year 2027 on a mountain above Pangong

The whole plan is in `NEWYEAR.md`. One step at a time, one commit for each.

- [x] Step 1: the trail from Spangmik to the top, a place to stop, and a level yard.
- [x] Step 2: ice, mud, stones and snow.
- [x] Step 3: the top: sign, lights and gifts.
- [x] Step 4: midnight: the countdown and the fireworks. (The fire balls on ropes wait: they need people.)
- [ ] Step 5: camp and the first sunrise.
- [ ] Step 6: a button on the start screen.

**Done when:** you can drive up from Spangmik, see the New Year come in over the lake, and wake up to the first sunrise.

## Driving

### 18. A throttle that goes down bit by bit

- [x] `W` presses the pedal slowly, letting go eases it off, and pressing again carries on from there.
- [x] The brake comes on bit by bit too, but quicker.
- [x] A bar beside the speed shows the pedal.
- [x] No rolling back when you pull away up a slope.

**Done when:** you can drive at the speed you want without the jeep jerking.

### 21. Vehicles to choose from

The jeep stays the default. The whole plan is in `VEHICLES.md`.

- [x] Part 1: choosing a vehicle, on the start screen or with `J`.
- [x] Part 2: a motorcycle.
- [x] Part 3: a camper van you can sleep in.
- [x] Part 4: a pickup.
- Later: a cycle.

**Done when:** each one feels different to drive, and the jeep is as it was.

### 23. A better motorcycle

The plan agreed on 28 December 2026. One step at a time, one commit for each.

- [x] Step 1: falling and getting back on. The bike always comes to rest, and `R` always gets you riding again.
- [ ] Step 2: steering that fits the lean. It leans a little less and turns more, and sooner. (Since step 56 it goes over and comes up sooner, and slows down for a tight bend. Whether it still needs more is yours to say.)
- [x] Step 3: the luggage at the back: canvas saddlebags on a steel frame, a rolled bag, a net, a small fuel can, and flags that hang like cloth.
- [x] Step 4: the rest of the bike: tank, seat, front mudguard, different blacks for rubber, metal and plastic, and some road dust.

**Done when:** it turns as much as it leans, looks good from behind, and a fall never ends the ride.

### 24. The stream over the road before Pangong

- [x] The flat sheet of lake over the road becomes a real, shallow stream in a dip, and the wheels move its water.

**Done when:** driving through it looks and feels like driving through water.

### 28. Choosing the highest gear

- [x] `Q` and `E`, or a number, set how high the gearbox may go, and so how fast you drive. You start in gear 3, at about 50 km/h.

**Done when:** you can hold `W` and look at the mountains.

### 30. A 4x4 and a jeep that look real

The same size, shape and stance, but no longer like toys.

- [x] The 4x4 pickup.
- [x] The jeep.

**Done when:** a picture of either could almost be a photo.

### 31. A van and a motorcycle that look real

The same work for the other two.

- [x] The camper van.
- [x] The motorcycle, with its luggage and its rider's clothes (steps 3 and 4 of no. 23).

**Done when:** all four look as if they belong together.

### 32. Light from all four lamps of a car

Asked for on 29 December 2026: the light should fall from the corners, as from a real car's lamps, not from one point in the middle.

- [x] Two headlamps and two fog lamps for the jeep, the van and the 4x4.
- [x] Two beams in the air.

**Done when:** at night you can see that the light comes from both sides of the bumper.

### 33. Brake lights that glow

Asked for on 29 December 2026: the brake light should glow more when you press the brake.

- [x] A hot bulb behind the red glass, and a red glow round it, on all four vehicles.
- [x] Red light on the road behind, at night.

**Done when:** you can see at once, by day and at night, that the vehicle is braking.

### 34. A real flat tyre, changed with your own hands

Asked for on 29 December 2026: change the wheel in first person, and make the punctured tyre look real.

- [x] A tyre without air: flat at the foot, its sides folded and squeezed out, with the cut in it.
- [x] The whole wheel change through your own eyes, with your own hands and real tools.
- [x] A lantern and a head torch at night.

**Done when:** the tyre looks flat, not sunk into the road, and you feel that you change the wheel yourself.

### 35. Better hands for the wheel change

Asked for on 29 December 2026: improve the hands you see while you change the tyre.

- [x] Leather gloves with real fingers, seams and creases.
- [x] A grip of its own for each tool, and the nuts held in the palm.
- [x] Arms and elbows that follow the hands.

**Done when:** the hands look like hands close up, and hold what they work with.

## More road

### 36. A second road to Pangong, along the Indus

Asked for on 29 December 2026: the side roads are short, and they lead nowhere. The whole plan is in `RIVERROAD.md`. One step at a time, one commit for each.

- [x] Step 1: the whole road and its land, from Upshi to Spangmik.
- [ ] Step 2: the gorge and the hot springs.
- [ ] Step 3: Nyoma and the pass.
- [ ] Step 4: the lake shore, signs, maps and logbook.

**Done when:** at Karu you have two good ways to the lake, and each is worth the drive.

## On foot

### 22. Out of the vehicle, and into the temples

The plan agreed on 28 December 2026. One step at a time, one commit for each.

- [x] Step 1: the motorcycle's headlight shines on the road, not straight ahead.
- [x] Step 2: a better helmet for the rider: chin bar, visor, peak and vents.
- [x] Step 3: get out and walk, always seen through your own eyes. `X` to get out and back in.
- [x] Step 4: Hemis: go inside its two halls.
- [ ] Step 5: Thiksey: walk up, and go inside.
- [x] Step 6: a 4x4, the double-cab pickup (part 4 of `VEHICLES.md`). Built before step 5.
- Later, one at a time: Shey and Chemrey.

**Done when:** you can stop at Hemis, walk into the great hall, and look back out of the door at the mountains.

## Built, waiting for your look

These are not new work. Please drive once and tick what is good.

- [ ] Small bugs (step 2)
- [ ] Valley floors (step 3)
- [ ] The camera that shows the mountains (step 5)
- [ ] Chang La (step 6): `?km=67`, and `?km=67&time=night`
- [ ] The sun that moves by itself (step 8)
- [ ] Photo mode (step 12): press `K`, then `Enter` to save a picture
- [ ] Summits to climb, and wheel tracks (step 20)
- [ ] One night in camp (part of step 15): `F` in the evening
- [ ] Changing a flat tyre (steps 16, 48 and 49): `?vehicle=jeep&flat=1` (to `4`, one for each wheel). Set off, let it go flat, drive on a little and look at the tyre. Then stop on level ground and hold `F`. Move the mouse while you are at it, and look at your hands. Once at night too (`&time=night`)
- [ ] The new crash sound: drive into a wall or a rock, slowly and then fast
- [ ] Weather (step 9): `?weather=grey`, and `?km=67&weather=grey` for the snow
- [ ] The mouse and fullscreen (step 22): click to drive, and the cursor should be gone. Then `Esc`, and a click in the game. The two buttons at the top right show while the mouse is free
- [ ] The big map (step 23): press `G`, click a summit, and follow the arrow at the top of the screen
- [ ] The road to Khardung La (step 25): start in Leh and turn round, or `?km=-26` for the top
- [ ] The crossroads and Upshi (step 27): `?km=29`, then straight on where the road to Chang La bends left. Upshi is a little over a minute further
- [ ] Falling off the motorcycle (step 32): `?vehicle=motorcycle`, ride into a wall or a rock, then `R`. And `X` to get off, walk away, then `R`
- [ ] The bridge and Hemis (step 27): `?km=29`, then right at the yellow board
- [ ] The gradual throttle (step 26): hold `W`, tap `W`, brake with `S`, and pull away on a slope (`?km=60`). Watch the bar beside the speed
- [ ] The flatter summits (step 28): drive up one, look at the stones and stop beside the cairn. Then look at the same mountain from the road
- [ ] The pages that turn (step 29): press `L`, then the arrow keys or Next and Back
- [ ] Choosing a vehicle (step 30): the four names on the start screen, then stop on the way and press `J`
- [ ] The motorcycle (step 30): `?vehicle=motorcycle`. What to look at is listed in `VEHICLES.md`
- [ ] The motorcycle's headlight (step 31): `?vehicle=motorcycle&time=night`. Ride straight, then through some bends, and look with `C` over the handlebar too
- [ ] The four lamps (step 46): `?vehicle=jeep&time=night`, then `van` and `pickup`. Drive straight, through some bends and up to a house, and look with `C` from the seat too
- [ ] The brake lights (step 47): any vehicle, by day and with `&time=night`. Drive, then press `S`, and `Space`
- [ ] The rider's helmet (step 31): `?vehicle=motorcycle`. Stop, press `K` for photo mode, and look at it from close by, from all sides. The holes in the jacket, at the shoulders and round the gloves, must be gone too, also with `C` over the handlebar when you look to the side
- [ ] Getting out and walking (step 31): stop anywhere and press `X`. Best at Hemis (`?km=29`, then right at the yellow board): walk up through the gate into the court. Then once at night, for the head torch, and once with the motorcycle
- [ ] Inside Hemis (step 31): walk up to either of the two doors on the court and in. Look at the Buddha's face, the paintings and the gold, turn round and look out at the mountains, and see whether the game stutters when you come near. Then once in the evening
- [ ] The camper van (step 30): `?vehicle=van`, and a night in it: `?vehicle=van&time=sunset`, then `F`. What to look at is listed in `VEHICLES.md`
- [ ] The stream over the road (step 33): `?km=121`, and drive on for about 90 m. Go through it slowly and fast, look back at it, and once at sunset (`&time=sunset`) and with the motorcycle
- [ ] Fewer stars (step 34): `?time=night`, and once from the camp
- [ ] The start screen (steps 35 and 52): open the game and watch it load. Then try the four names, the colours and the arrow keys, and press Start. Once at night too (`?time=night`), and once in a small window
- [ ] The trail above Spangmik (step 36): `?km=134`, and drive on to the yellow board on the right. Up to the top, back down, and once at sunset (`&time=sunset`). Stop at the brown sign near the top
- [ ] Its ice, mud, stones and snow (step 37): the same drive, and listen as well. Brake once on the ice at the first level stretch, and once in the snow. Then at night (`&time=night`) for the lanterns, and once with the motorcycle (`&vehicle=motorcycle`)
- [ ] The New Year party at the top (step 38): `?km=134&time=sunset`, up the trail to the yard. Get out with `X`, open the five gifts with `F`, look into the tea tent, and go up to the pile of stones. Then at night (`&time=night`), and look up at the lights from the road in Spangmik
- [ ] Midnight at the party (step 39): `?km=134&time=sunset`, up to the yard, press `N` and look out over the lake. Then the same once in a camp up there (`F`), and listen as well
- [ ] Choosing the highest gear (step 40): hold `W` and look around, then press `Q`, `E`, `1` to `5` and `0`. Once down a long slope (`?km=67`, on from Chang La), and once with the motorcycle
- [ ] The calmer start (step 41): press Start and look at the foot of the screen. Then `H`, and More keys. Then `Esc`, and look at the top right
- [ ] The new look of the 4x4 (step 42): `?vehicle=pickup`. Stop, press `K` for photo mode, and look at it from close by, from all sides. Then `P` for its colours, and once at night
- [ ] The new look of the jeep (step 43): the same with `?vehicle=jeep`. Then change a tyre (`?flat=1`), and press `C` twice: the driver's view must be as it was
- [ ] The new look of the van (step 44): the same with `?vehicle=van`, and once in camp (`&time=sunset`, then `F`)
- [ ] The new look of the motorcycle and its rider (step 45): the same with `?vehicle=motorcycle`. Look at the luggage from behind, and press `C` twice for the view over the handlebar
- [ ] The river road (step 50): `?place=upshi`, and drive straight on to the lake, with the river on your right. To jump ahead: `?place=chumathang`, `?place=nyoma`, `?place=tsaga la`, `?place=chushul`. Once at sunset as well (`&time=sunset`)
- [ ] The tents at the lake (step 51): `?place=spangmik`, and once with `&time=night`. Get out with `X`, walk up the steps and into an open tent
- [ ] The more natural walk (step 53): get out with `X` anywhere. Walk, stop, run with `Shift`, and go up some steps (Hemis, or the tents at the lake)
- [ ] The sound of the fireworks (step 54): `?km=134&time=sunset`, up the trail into the yard, then `N`. Best with headphones
- [ ] No more reflections in the bends on the motorcycle (step 55): `?vehicle=motorcycle&time=night`, press `C` twice for the view over the handlebar, and turn left and right, on the way out and on the way back
- [ ] The new handling (step 56): the motorcycle first (`?vehicle=motorcycle`), then the others. Hold `W` through some bends, and brake hard in one, once with `S` and once with `Space`. Then once with all gears (`0`)
- [ ] The new keys (step 57): `Q` and `E` for the gears while you drive. `F` for the camp in the evening (`&time=sunset`)
- [ ] The logbook (step 13): press `L`. For a pull-over spot, `?km=10` and stop at the brown sign on the left, a little way ahead

## How we keep this up to date

1. When a job starts, its status here becomes **Doing**.
2. Each small part gets a tick when it is built and tested.
3. When all parts are ticked, the status becomes **Built**, and the full notes go into `IMPROVEMENTS.md`.
4. When you say it is good, the status becomes **Done**.
