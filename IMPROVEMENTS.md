# Haven: what to improve

The working list. We take **one step at a time**, from the top. A step is finished only when its "Done when" is true and you have seen it.

The scenery is the point of this game, so the steps that make the views better come first. `GAME.md` stays the design of the whole game; this file is only the order of work.

**Where this comes from:** a full-HD drive from Leh to the lake on this laptop (Intel UHD graphics, daytime, December 2026), plus a look through the code.

## The list

| # | Step | Size | Status |
|---|---|---|---|
| | **Part 1: the picture** | | |
| 1 | Sharper picture, at a good speed | Large | Doing (steady 30, not 40; see below) |
| 2 | Small bugs | Small | Built, waiting for your look |
| 3 | Valley floors | Large | Built, waiting for your look |
| 4 | The road | Medium | Built, waiting for your look |
| 5 | Camera that shows the mountains | Small | Built, waiting for your look |
| 6 | Snow and flags at Chang La | Medium | Built, waiting for your look |
| 21 | Different mountains at each place | Large | Built, waiting for your look |
| | **Part 2: a living place** | | |
| 7 | Sound | Large | Doing (the jeep is done, the places are not) |
| 8 | A sun that moves by itself | Medium | Built, waiting for your look |
| 9 | Wind and weather | Medium | Built, waiting for your look |
| 10 | Life on the road | Large | To do |
| 11 | Better dust, fields and trees | Medium | Built, waiting for your look |
| | **Part 3: things to do** | | |
| 12 | Photo mode | Medium | Built, waiting for your look |
| 13 | Viewpoints, arriving at Pangong, and a logbook | Medium | Built, waiting for your look |
| 14 | Saving the trip | Small | To do |
| 20 | Summits to climb, and wheel tracks | Medium | Built, waiting for your look |
| 15 | Camping | Large | Doing (one night is built, waiting for your look; saving is not) |
| 16 | Flat tyres, overheating and fuel | Large | Doing (the flat tyre is built, waiting for your look; heat and fuel are not) |
| 22 | Mouse look and fullscreen | Small | Built, waiting for your look |
| 23 | A big map, and a marker to follow | Medium | Built, waiting for your look |
| 24 | A sharp peak to climb at Chang La | Medium | Taken out: it did not fit Ladakh |
| 25 | A side road, from Leh up to Khardung La | Large | Built, waiting for your look |
| 26 | A throttle that goes down bit by bit | Small | Built, waiting for your look |
| 27 | Three roads from Karu | Large | Doing (three of four parts are built; the second and third wait for your look) |
| 28 | Summits with room to stand on | Small | Built, waiting for your look |
| 29 | A logbook whose pages turn | Small | Built, waiting for your look |
| 30 | Vehicles to choose from | Large | Doing (parts 1, 2 and 3 of 4 are built, waiting for your look) |
| 33 | The stream over the road before Pangong | Small | Built, waiting for your look |
| 34 | Fewer stars | Small | Built, waiting for your look |
| 35 | A new start screen | Medium | Built, waiting for your look |
| 36 | New Year 2027 on a mountain above Pangong | Large | Doing (step 1 of 6 is built, waiting for your look) |
| 37 | Ice, mud, stones and snow on the trail | Large | Built (waiting for your look) |
| 38 | The New Year party at the top | Large | Built (waiting for your look) |
| 39 | Midnight at the party | Medium | Built (waiting for your look) |
| 40 | Choosing the highest gear | Medium | Built (waiting for your look) |
| 41 | A calmer start | Small | Built (waiting for your look) |
| 42 | A 4x4 pickup that looks real | Large | Built (waiting for your look) |
| 43 | A jeep that looks real | Large | Built (waiting for your look) |
| 44 | A camper van that looks real | Large | Built (waiting for your look) |
| 45 | A motorcycle and rider that look real | Large | Built (waiting for your look) |
| 46 | Four lamps that each light the road | Medium | Built (waiting for your look) |
| 47 | Brake lights that glow | Small | Built (waiting for your look) |
| 48 | A real flat tyre, changed with your own hands | Medium | Built (waiting for your look) |
| 49 | Better hands for the wheel change | Medium | Built (waiting for your look) |
| 50 | A second road to Pangong, along the Indus | Large | Built (waiting for your look) |
| 51 | Real tents at the lake | Medium | Built (waiting for your look) |
| 58 | No more stumbling, above all on a phone | Large | Built (waiting for your look, and for a real phone) |
| 59 | Mountains that are real close up, a better picture on phones, and less lag | Large | Built (waiting for your look, and for a real phone) |
| 60 | Real rock on the mountains, and real ground under your feet | Large | Built (waiting for your look, its speed measured again, and a real phone) |
| | **Part 4: bigger** | | |
| 17 | Faster loading | Medium | Started |
| 18 | Gamepad and phone controls | Medium | To do |
| 19 | Khardung La and Nubra | Very large | To do |

Status is one of: To do, Doing, Built (waiting for your look), Done.

---

## Part 1: the picture

### 1. Sharper picture, at a good speed

**Now:** to keep its speed, the game draws at half the width and half the height of the screen, a quarter of the pixels, and stretches the result. It stayed at that lowest setting for the whole drive, at 25–48 fps. Ridges, trees and the jeep show stair-stepped edges. On this laptop there is also no edge smoothing at all; only the high setting has it.

| Place | Half size (now) | Three-quarter size | Full size |
|---|---|---|---|
| Leh | 38 fps | 30 fps | 23 fps |
| Between Shey and Thiksey | 32 fps | 27 fps | 21 fps |
| Chang La | 44 fps | 34 fps | 25 fps |
| Lake road | 44 fps | 30 fps | 22 fps |

**Done so far:**
- [x] Edges are smoothed, and the picture is put together at the full size of the screen over several frames.
- [x] Every pass has been measured (December 2026, this laptop, three-quarter size): the scene 11–19 ms, putting the full-size picture together 7 ms, the finish 2–3 ms, the lake's air 2 ms.
- [x] Fewer, bigger draws: all trees, bushes and stones are a handful of draws now, and the jeep's shadow is one.
- [x] The lake's mirror and air cost nothing while the lake is out of sight.

**What stands in the way of 40:** the screen takes a new picture 60 times a second, so a frame that isn't ready waits for the next tick: the real choices are 60, 30, or an uneven mix. On this laptop the graphics chip needs about 20–26 ms a frame, and only 7 of those are left if the scene is drawn tiny. So the game now goes for a **steady 30** and spends what is left on detail: it drew at 60% to 85% of the screen's size in the last test, at 31 to 38 fps.

**Done when:** you are happy with a steady 30. (40 fps at three-quarter size, the first goal, is out of this laptop's reach without giving up some of the scenery.)

**Why first:** nearly every later step adds more to draw. The room has to be made before it is spent.

**Files:** `src/quality.ts`, `src/post.ts`, `src/props.ts`, `src/terrain.ts`, `src/flora.ts`

### 2. Small bugs

- [x] **Grass grows through the road** (seen near Shey and on the dirt at Chang La). Likely cause: the map that says where grass grows is made of 8 m squares, so it spills over the road's edge, and the grass itself never checks for the road. `src/cover.ts`, `src/terrain.ts`
- [x] **Pale strip with a saw-toothed edge beside the road**, where the ground is grey (near Shey, and by the lake). Likely cause: the road's shoulder uses the plain ground colour, while the ground itself gets rock and scree colours on top. `src/road.ts`, `src/rock.ts`
- [x] **Chang La has two heights:** 5,300 m on the banner, 5,360 m on the signboard and start page. The banner comes from the map data; the other two are typed in. Use 5,360 m everywhere. `src/layout.ts`
- [x] **"Spangmik" is cut off** on the small map. The label is always drawn to the right of its dot, even at the edge. `src/hud.ts`
- [x] **Dust glows orange in the shade at sunset** (seen near Shey). The puffs take the sunset colour even where the sun doesn't reach. `src/jeep.ts`
- [x] **Look at the parts not checked yet:** the last stretch to Spangmik (about 15 km on the game's counter), the whole road at sunset and at night, and the high setting. Add anything found to this list.

Found and fixed on the way:
- [x] Skid marks were drawn facing into the ground, so nobody ever saw one.
- [x] Braking in a bend at 70 km/h spun the jeep right round.
- [x] A boulder hung in the air over the road below Chang La.
- [x] The clouds' shadows fell on the ground only, not on the road, the houses, the trees or the jeep.

**Done when:** all of these are gone in a drive from Leh to Spangmik.

### 3. Valley floors

**Now:** the mountains are detailed, but the ground in front of them is wide, flat, empty beige. It fills about half the screen for most of the road. This is the weakest part of the picture.

**Do:**
- [x] Gravel fans spreading out from the side valleys.
- [x] Dry stream beds winding across the floor, with paler stones in them.
- [x] Boulders and loose stones, thicker near the slopes.
- [x] Low scrub in clumps.
- [x] Jeep tracks and footpaths leading off the road.
- [x] Colour that changes over the ground: sand, grey gravel, rust, damp dark patches near water.
- [x] Small rises and dips, so the floor isn't a flat sheet.

**Done when:** a picture taken anywhere on the road has something to look at in its lower half, and the speed from step 1 still holds.

**Files:** `src/terrain.ts`, `src/rock.ts`, `src/cover.ts`, `src/relief.ts`

### 4. The road

**Before:** blurry, soft edges; the same dark brown all the way; faint centre dashes.

**Do:**
- [x] A sharper tar surface with visible grain and cracks.
- [x] Broken, crumbling edges with gravel spilling over.
- [x] Clear centre dashes and edge lines, worn away in places.
- [x] Repair patches, potholes and tyre-darkened tracks.
- [x] A look for each stretch: good tar by the Indus, broken tar on the climb, dirt and meltwater at the pass, fresh tar by the lake.

**The stretches:**

| From | The road |
|---|---|
| Leh | old town tar, much mended, worn yellow edge lines |
| km 4, along the Indus | good dark highway, white dashes, yellow edge lines |
| Karu | older grey tar, cracked, only a worn line down the middle |
| Above Sakti | broken tar: cracks, potholes, patches of gravel, no lines |
| Over Chang La | gravel with two wheel tracks, then wet road, slush and meltwater at the top, as before |
| Down to Durbuk | broken and mended tar |
| Durbuk and Tangtse | grey tar with worn white lines |
| After Tangtse | rough, patched tar |
| 3 km before Lukung, to Spangmik | new black tar with clean white lines |

**Gravel under the wheels:** gravel gives less grip and more dust. It used to lie in patches nobody could see, all along the road. Now it lies only where you see it.

| Part of the road that is gravel | Before | After |
|---|---|---|
| Leh to Sakti | 12% | 0% |
| The climb, km 45 to 57 | 21% | 20% |
| Over Chang La, km 57 to 77 | 100% | 100% |
| Km 77 to 90 | 28% | 27% |
| Durbuk and Tangtse | 16% | 0% |
| Km 104 to 122 | 21% | 14% |
| By the lake | 17% | 0% |

With the old gravel put back as a test, the jeep drove exactly as it did before, so nothing else about the driving changed.

**The cost:** drawing takes about 1 ms longer per picture on high (km 4: 24.4 to 25.3 ms; km 128: 21.4 to 22.6 ms) and about 0.4 ms longer on low (km 4: 9.3 to 9.7 ms). Starting takes about half a second longer.

**Tested without a browser:** pictures from the chase camera and the driver's seat by day, golden hour, sunset, dusk and night, on high and low; driving into walls and along the road; the build. **Not tested:** a full drive on a real screen, where thin lines could shimmer.

**Done when:** the road looks sharp from the chase camera and the driver's seat, and you can tell which part of the trip you are on from the road alone.

**Files:** `src/road.ts`, `src/tar.ts`, `src/layout.ts`

### 5. Camera that shows the mountains

**Now:** the chase camera looks down at the jeep, so the ground gets more of the screen than the mountains.

**Do:**
- [x] Lower the camera a little and aim it toward the horizon, with the jeep in the lower third.
- [x] Tilt up gently when a big view opens (the pass, first sight of the lake, the monasteries).
- [x] Widen the view a little with speed.
- [x] Keep the road ahead easy to see on hairpins and crests.

**Done when:** mountains and sky fill more than half the screen on the open road, and the hairpins are still easy to drive.

**Files:** `src/camera.ts`

### 6. Snow and flags at Chang La

**Before:** bare sand at 5,360 m. The snow line in the game sat at about 5,700 m, well above the pass.

**Built:**
- [x] Snow comes down round the pass only: patches on the ground and the stones, more on the shady slopes, and ploughed banks along both sides of the road, dirty at the foot and melting at the edge.
- [x] Wet tar that holds the sky, water standing in the ruts, slush at the edges, and five small streams of meltwater across the road. The wheels raise no dust here.
- [x] Prayer flags strung over the road and heaped on the stones round the chorten, with tall banners.
- [x] Dry snow blowing low over the road.
- [x] A tin tea stall with benches and a bulb that burns at night, parked motorbikes, and an army hut.

**Tested without a browser** (pictures drawn by the game's own code on this laptop's graphics chip): looked at by day, at sunset and at night. The rest of the road looks as before. Nothing new stands in the road. At the pass it costs about 1 ms a frame on the low setting, and up to a few ms on the high one.

**Still to look at in the game:** the snow blowing and the flags moving, and how the climb feels as the snow begins. `?km=67` starts there; add `&time=sunset` or `&time=night`.

**Done when:** you know you are on a high pass without reading the sign.

**Files:** `src/pass.ts` (banks, flags, stall, bikes, hut, blowing snow), `src/passair.ts` (where the cold reaches), with parts in `src/rock.ts`, `src/terrain.ts`, `src/road.ts`, `src/kit.ts`, `src/buildmat.ts`, `src/props.ts`, `src/main.ts`

### 21. Different mountains at each place

**Before:** one rule with random numbers shaped and coloured every mountain, so Leh, Tangtse and the lake had the same ones.

**Built:** fourteen kinds of mountain country, read off the saved photos and pinned along the road. Each has its own height, steepness, crags, gullies, stone, sand and snow. They run on to the horizon, and one changes slowly into the next.
- [x] **Leh:** low, pale, broken hills half buried in sand. Across the Indus, the high blue-grey Stok wall.
- [x] **Shey to Karu:** browner crags over long ramps of sand, with the higher Ladakh range behind.
- [x] **Chemrey and Sakti:** pinkish-brown broken rock.
- [x] **Chang La:** huge round slopes of brown stone with hardly a gully.
- [x] **Down to Durbuk:** sharp grey granite.
- [x] **Tangtse:** wine-red and purple-brown, with pale streaks down the slopes.
- [x] **The last gorge:** cream rock on the left, dark grey on the right.
- [x] **Pangong:** cream and ochre pyramids with bands and red-brown hills. Dark slopes under snow behind Spangmik.

**Tested without a browser:**
- Looked at from 14 places on both sides of the road, by day, at the golden hour, at sunset, at night, and on the low setting.
- The evening light is kept. The sun reaches as much of the ground by the road as before at the golden hour (83%, was 80%) and at sunset (25%, was 23%). It is not the same everywhere: the last stretch before the lake loses its sun a little earlier, and the Indus valley keeps it a little longer.
- The speed is the same. Starting takes about 1 second longer.
- The road still sits on the ground everywhere.
- There are still nine summits, and the jeep gets up each of them. (This said "no steeper than 21%" before; measured again for step 24, the steepest bits are more than that.) Their names, places and heights have changed, so summits you had already reached may not show as reached.

**Still to look at in the game:** drive the whole road and see if you can tell where you are.

**Done when:** you can tell where you are from the mountains alone.

**Files:** `src/country.ts` (the kinds, and where they stand), with parts in `src/terrain.ts`, `src/relief.ts`, `src/rock.ts`, `src/peaks.ts`

---

## Part 2: a living place

### 7. Sound

**Now:** the jeep has all its sounds (`src/jeepsound.ts`). The places are still silent.

**Do:**
- [x] Engine that follows the revs and the load, with gear changes.
- [x] Tyres: a hum on tar, a crunch on gravel, a splash in water, a squeal in a slide.
- [x] Wind that grows with height and speed.
- [ ] Places: flags flapping at the pass, the Indus, small waves at Pangong, monastery bells and horns, birds and dogs in villages.
- [x] Bumps and crashes. (The crash was made again: it sounded like crockery. Now it is a heavy blow and folding steel.)
- [x] A mute key (`M`) and a volume setting (`-` and `+`).
- [ ] Maybe later: quiet music when a big view opens.

**Done when:** with your eyes closed you can tell tar from gravel, and the valley from the pass.

**The jeep's sounds are made in code:** nothing to download and no licences. The places can go the same way, or use free recordings (more real, but each needs its licence checked and credited).

### 8. A sun that moves by itself

**Now:** the time of day changes only when you press `N`.

**Do:**
- [x] A slow clock. Leaving Leh in the afternoon should bring you to the lake around sunset.
- [x] Keep `N` for jumping ahead, and add a way to stop the clock (`T`).
- [x] Add sunrise and morning; the day now runs only from afternoon to night.

**Done when:** you can drive the whole road without touching a key and reach Pangong at sunset, with no jumps in the light and no drop in speed.

**Files:** `src/daytime.ts`, `src/light.ts`, `src/sunshade.ts`

### 9. Wind and weather

**Built:**
- [x] Cloud shadows sliding over the slopes.
- [x] **Gusts:** one wind moves everything. Its gusts cross the land as long uneven fronts, about 60 to 140 m apart, so you can watch one cross a field, bend the poplars and reach the flags. Thin dust lifts off dry, open ground when one passes: never off fields, water, tar or snow. You hear the same gusts.
- [x] **Snow on Chang La:** light snow falls near the top, in flurries, and thins out some way down on both sides. It is thicker on a grey day. The headlamps light it up at night. None falls inside the jeep.
- [x] **Grey days:** about one drive in four. A lid of dark cloud with a hole here and there, so patches of sun wander over the slopes. The far ranges fade out, and the wind is about half as strong again. Never two in a row, and never the first drive.
- [x] **The view is safe:** a grey day clears from the golden hour on, so sunset, dusk, night and the first sight of the lake look as before.
- [x] **Fair days differ too:** more or fewer clouds (never fewer at sunset), in other places, clearer or hazier air, more or less wind. Each new morning also draws a new day.

**To try it:** `?weather=grey`, `?weather=fair`, or `?weather=clear` (always the same plain day, as the game looked before). `?km=67&weather=grey` starts at the snow.

**Tested without a browser:**
- On `?weather=clear` the picture is the same as before, at 9 places and hours. Driving, tyres, camp, photo mode and the arrival work the same on clear and grey days.
- The view from the driver's seat inside the jeep is unchanged. No snowflake is drawn inside it.
- 20,000 drives drawn: 28% were grey, never two running, and the first was always fair.
- The same spot on nine fair days: cloud covered from 1% to 34% of the sky.
- On a grey day the far ranges stand out about a third to a half less. By sunset nothing of the grey is left.
- A fair day with few clouds lost the red of its sunset at first. That is mended.

**Speed:** no difference that can be measured, on the high or the low setting, on a clear or a grey day.

**Still to look at in the game:** how dark the grey sky is, how thick the snow falls on Chang La, how easily the gusts can be seen crossing the fields, and how much dust they lift.

**Done when:** two drives on the same road don't look the same.

**Files:** `src/wind.ts` (the gusts), `src/weather.ts` (what kind of day), `src/snowfall.ts` (the snow), with parts in `src/daytime.ts`, `src/light.ts`, `src/sky.ts`, `src/water.ts`, `src/pangong.ts`, `src/cover.ts`, `src/flora.ts`, `src/kit.ts`, `src/dust.ts`, `src/pass.ts`, `src/passair.ts`, `src/road.ts`, `src/terrain.ts`, `src/hud.ts`, `src/sound.ts`, `src/jeepsound.ts`, `src/props.ts`, `src/main.ts`

### 10. Life on the road

**Now:** no traffic, people or animals. Only the jeep, the water, the clouds, the flags and the trees move.

- [ ] Painted trucks and army convoys, which keep to their side and slow down for you.
- [ ] Bikers who wave as they pass.
- [ ] Yaks, goats and wild asses (kiang) on the valley floors; a herd crossing the road.
- [ ] People in the villages and at the pass.
- [ ] Birds over the lake and the cliffs.
- [x] A horn key (`B`).

**Done when:** you meet something every minute or so, and nothing drives through you.

### 11. Better dust, fields and trees

**Before:** the dust looked like separate round balls. The fields and trees were too bright a green, and toy-like up close.

**Built:**
- [x] **Dust:** a soft, ragged cloud that hangs behind the jeep for about 4 seconds and drifts with the wind. It takes the colour of the ground, and glows when the sun is low behind it.
- [x] **Fields:** each plot has its own crop: green or ripe barley, cut barley with sheaves, leafy crops, mustard, bare ploughed ground. Low banks lie between the plots.
- [x] **More of them:** fields also run along the Indus between Shey, Thiksey and Karu, and near Chemrey.
- [x] **Trees:** poplars, cut-back willows, osier bushes, broad trees, apricots and groves of young poplars, in calmer greens. They stand on the banks and never in the crop.
- [x] **Walls:** dry stone walls beside the fields. They stop the jeep.
- [x] The tent can't be put up in a field, and no tree hides a road sign.

**Tested without a browser:**
- Looked at by day, at the golden hour, at sunset and at night, on the high and low settings. No errors.
- Driving into five walls stopped the jeep upright, and it could back away. It also drove from km 11.5 to km 27 without getting stuck.
- Camping is refused in the fields and works beside the road at km 12 and km 110.

**Speed:** time to draw one picture on this laptop, high setting, by day:

| Place | Before | Now |
|---|---|---|
| Leh (km 2) | 31 ms | 30 ms |
| Before Thiksey (km 14) | 32 ms | 35 ms |
| Thiksey (km 17) | 25 ms | 31 ms |
| Before Karu (km 25) | 20 ms | 25 ms |
| Just after Sakti (km 46) | 20 ms | 19 ms |
| Tangtse (km 100) | 25 ms | 24 ms |

The game lowers its drawing size by itself to keep its speed, so between Thiksey and Karu the picture may be a little less sharp. On the low setting the difference was about 1 ms.

**Still to look at in the game:** the drive from Shey to Karu, for the look and for the speed on the real screen. In a very fast handbrake spin, leaves close to the camera smear a little.

**Done when:** a village looks right from the driver's seat, not only from far away.

**Files:** `src/dust.ts` (the dust), `src/fields.ts` (plots and crops), `src/cover.ts` (the crop up close), `src/flora.ts` (the trees), `src/props.ts` (planting and walls), with parts in `src/scatter.ts`, `src/terrain.ts`, `src/rock.ts`, `src/layout.ts`, `src/camp.ts`

---

## Part 3: things to do

### 12. Photo mode

`K` opens it anywhere: on the road, in camp, while changing a wheel, or at the arrival. `K` or `Esc` closes it, and the drive goes on just as it was.

- [x] Stop the game and fly the camera freely: `W` `A` `S` `D` or the arrows, `E` and `Q` for up and down, `Shift` for faster, drag to look round. It stays above the ground and within 600 m of the jeep.
- [x] A slider for the time of day. The real time comes back when you close.
- [x] Zoom (slider or scroll), blurred background (click on what should be sharp), brightness, tilt, a frame with the place and height, and a tick box to hide the jeep. `H` hides the panel.
- [x] Save the picture at full sharpness, on this device: `Enter` puts a JPEG in the Downloads folder, 3840 dots on its long side. Nothing is sent anywhere.

**Tested without a browser** (the game's own code, with pictures drawn on this laptop's graphics chip): place, time, speed and view are the same after closing as before; it also works in camp, with a wheel half changed, and at the arrival; saved pictures looked at from Chang La, Pangong and a camp at night. Without blur it runs about as fast as the game; with blur it is slower (about 12 to 25 ms more a frame, measured while the laptop was busy). Saving took about 4 to 11 seconds.

**Still to look at in the game:** the panel itself, which has not been seen on a screen yet; how flying the camera feels; and one saved picture in your Downloads folder.

**Done when:** you can take a picture you would want to use as wallpaper.

**Files:** `src/photo.ts`, `index.html` (the panel), with parts in `src/main.ts`, `src/upscale.ts` (the blur), `src/post.ts`, `src/sound.ts`, `src/trip.ts`

### 13. Viewpoints, arriving at Pangong, and a logbook

**Built:**
- [x] **Arriving at Spangmik:** the camera opens out over the lake, with a short summary of the trip.
- [x] **Ten pull-over spots,** one for each page of the logbook: a strip of gravel beside the road, a row of whitewashed stones on the far side, and a brown sign with the name of the view, to be read from both ways. Stop there and the name comes up, and the logbook writes it down. They are at km 6 (Indus Valley), 12 (Shey Palace), 23 (Thiksey), 33 (the Indus at Karu), 49 (Sakti Valley), 59 (the climb to Chang La), 85 (Durbuk Valley), 102 (Tangtse Valley), 127 (first sight of the lake) and 136 (the lake shore).
- [x] **The logbook:** `L` opens it anywhere on the road, or "Look in your logbook" on the start page, once there is something in it. The game waits while it is open. The arrow keys turn the pages; `L` or `Esc` closes it. It opens at the place where you are.
  - **A page for each of the ten places:** the photos you took there, the day you first came by, and which viewpoints and summits are near. Each photo saved in the photo mode (`K`, then `Enter`) goes on the page of the nearest place, as well as into the Downloads folder.
  - **Up to eight photos a page.** Click a small one to make it the large one. When a page is full, the oldest makes room, but never the one you had made large. "Take this photo out" asks once more before it does.
  - **The front:** how many places, viewpoints, summits and photos so far, and the last 30 trips that reached the lake.

**Where it is kept:** in this browser, on this computer. Nothing is sent anywhere. Clearing the browser's data for the game clears the book too; the full-size photos in the Downloads folder stay. If the browser won't keep photos (a private window), the game says so, and they last until you close it.

**Tested without a browser** (the game's own code, with a small stand-in for the browser's storage):
- Photos, pages, trips and viewpoints are there again after a restart. Where the browser refuses to keep photos, or has no room, nothing breaks.
- While the book is open nothing moves and nothing is drawn. Closed, the drive goes on from the same spot.
- The jeep drove into all ten spots, stopped, and drove out again in both directions. The gravel lies within 8 cm of the ground the wheels feel.
- Everything else in the world stands where it stood. Only what was on the gravel is gone: 47 plants and stones of 18,684 on the low setting, 89 of 31,717 on the high one, and 4 snow poles.
- Driving, tyres, camp, photo mode and the arrival work as before.

**Speed:** a short check beside four of the spots and on Chang La, on the low and the high setting, shows no difference beyond its own noise (about 10%).

**Still to look at in the game:** the book itself, which has not been seen on a screen yet; whether the signs are easy to see in time; and how the gravel looks. On most stretches it is close to the colour of the ground, so it is the white stones and the sign that show the spot.

**Done when:** after a trip you can open the book and look back at it.

**Files:** `src/logbook.ts` (the book), `src/viewpoints.ts` (the pull-over spots; the table at the top says where they are), `index.html` (the page), with parts in `src/photo.ts`, `src/trip.ts`, `src/road.ts`, `src/terrain.ts`, `src/scatter.ts`, `src/colliders.ts`, `src/props.ts`, `src/kit.ts`, `src/main.ts`

### 14. Saving the trip

**Now:** the settings (paint, volume, flat tyres on or off), the summits you have climbed and the logbook are remembered, but not where you are.

- [x] Remember the settings, the summits and the logbook.
- [ ] Remember where you are and the time of day.
- [ ] "Carry on" or "start from Leh" on the start page, and a way to start from any place already reached.

### 15. Camping

- [x] Stop anywhere flat, pitch the tent, light the stove. (`E`, from the golden hour until dawn. The tent looks for its own place beside the jeep: dry, level, off the road, clear of stones and out of the fields.)
- [x] Pitch it at any hour, in the vehicle or on foot, nearly anywhere. (`F`. By day the clock goes on; `X` packs up. Small stones are cleared away for it.)
- [x] The night goes by as a short time-lapse under the Milky Way. (First the clock waits under the stars for as long as you like.)
- [ ] Waking up saves the trip. (Needs step 14.)

**Tested without a browser** (the game's own code on its own map): 88% of the road has a place to camp within 36 m, at most 150 m apart; the camera keeps the tent in the picture through the night; the engine stops and starts again; driving sounds as before.

**Still to look at in the game:** how bright the lantern and the glowing tent are at dusk and at night, the camera's swing from the sunset to the stars to the sunrise, and the speed in camp.

**Files:** `src/camp.ts`, with small parts in `src/clock.ts`, `src/hud.ts`, `src/main.ts`, `src/jeepsound.ts`, `src/scatter.ts`

### 16. Flat tyres, overheating and fuel

**Suggested order:** the hot engine next (its bonnet has to be made to open first).

- [x] A flat tyre on sharp stones: stop, jack up, change the wheel by hand. (Driving fast over the stones you see off the road wears at the tyres until one is cut. Slowly over them, or on the road, never. Stopped on level ground, `E` starts the job; hold it for the nuts and the jack.)
- [ ] Overheating on long climbs: stop, open the bonnet, top up the water.
- [ ] Fuel, with a can on the roof and pumps in a few towns.
- [x] A switch to turn all of it off, for people who only want the views. (`F`, remembered between visits. With a tyre flat it also mends it.)

**Chosen for now:** a breakdown costs only time: about 45 seconds since step 48, before that 24. The old tyre is plugged and becomes the spare.

**Tested without a browser** (the game's own code on its own map): with whole tyres the jeep drives and sounds exactly as before, to the last digit; a tyre going flat at up to 80 km/h never throws it off the road; it still gets over Chang La on a flat; the wheel changed at 79 of 89 places, all four corners, by day and by night (the others were too steep, wet or tight, and say so); about one flat in 7 minutes of fast driving over stones, none on the road.

**Still to look at in the game:** how the jeep feels with a flat, the hiss, the slap and the tools to the ear, the lantern at night, and the speed. How the job looks has changed since: see step 48. `?flat=1` (to `4`) cuts a tyre as soon as you set off.

**Files:** `src/flat.ts`, with small parts in `src/vehicle.ts` (what a flat does to the wheel), `src/jeep.ts` (the jack, the spare), `src/scatter.ts` (which stone is under a wheel), `src/jeepsound.ts`, `src/sound.ts`, `src/camera.ts`, `src/main.ts`

### 20. Summits to climb, and wheel tracks

- [x] Nine summits along the road, each named after the place below it, with a cairn and prayer flags on top. They are on the little map, and stay filled in once you have been there.
- [x] Wheel tracks behind the jeep on sand, gravel and snow, which fade after a few minutes.
- [x] The camera shakes with every bump, not only with a few.

### 22. Mouse look and fullscreen

**Before:** you could look around only while holding a mouse button, and there was no way to fullscreen in the game.

- [x] **Mouse look:** a button at the top right, and "Drive with mouse look" on the start page. The cursor goes away and moving the mouse turns the camera. On the move the view drifts back behind the jeep as before; standing still, or with a mouse button held, it stays where you look. `Esc` gives the mouse back.
- [x] **Fullscreen:** a button beside it, and on the start page. The gauges, the map and the logbook come along.
- [x] The two buttons go away while the mouse is taken, in the photo mode and at the arrival.
- [x] The logbook and the photo mode give the cursor back while they are open. Mouse look goes on when they close.
- [x] **Dragging in the driver's seat goes the right way.** Dragging right used to turn the view left there, and right everywhere else.
- [x] **The driver's seat no longer sticks looking to the side.** That happened after dragging a full circle outside, or a long way round in the seat itself.

**Changed on 27 December 2026, the mouse belongs to the game from the start:** you had to press a button for it, and until then the cursor could wander out of the window.

- [x] The click or the key that starts the drive also takes the mouse. "Drive with mouse look" is gone from the start page: every drive is that now.
- [x] After `Esc`, or after another window, a click anywhere in the game takes the mouse back.
- [x] On a touch screen nothing changes: you drag to look around.

**What the browser decides:** both need a click or a key. `Esc` always ends mouse look, and fullscreen with it. For about a second after `Esc` the browser won't take the mouse again; the game then waits and asks once more by itself. Where a browser can't do one of them, as on most phones, its button is not shown.

**Tested without a browser** (the game's own code, with a small stand-in that keeps the browser's rules): without mouse look, each of the three cameras stood and looked as before in 14,400 frames of driving, dragging and zooming; in the driver's seat that is with the drag the other way round. Up to five full circles of dragging outside, and long drags in the seat, all come back to looking ahead. Mouse look turns the right way in all three, keeps its side when `C` changes the camera, and comes back to the middle after many turns.

**Still to look at in the game:** the buttons, which have not been seen on a screen yet; how fast the mouse turns the view; both in a real browser; and dragging in the driver's seat.

**Files:** `src/display.ts`, `src/camera.ts`, `index.html`, with a few lines in `src/main.ts`

### 23. A big map, and a marker to follow

**Before:** only the little map in the corner, with five names. Nothing told you where the summits were or how to get to one.

- [x] **The map:** `G`, or a click on the little map, opens it, and the game waits. It is painted from the game's own land: its colours, its shadows, height lines, the snow, the fields, the Indus and the lake.
- [x] **On it:** the road, the ten places, the ten viewpoints and the nine summits with their heights. Each turns gold once you have been there.
- [x] **A list beside it** with how far each one is, for the mouse or the arrow keys and `Enter`.
- [x] **The marker:** click a name, a sign or any spot on the land. At the top of the screen an arrow shows which way and how far. A small gold pin stands in the world, paler when a ridge is in the way, and on the little map too.
- [x] It goes away when you get there, or with "Take the marker away".
- [x] In the driver's seat there is only the arrow at the top, no pin, so the view from the seat stays as it was.

**How far:** by road to what stands beside the road, and in a straight line to a summit or a spot on the land. The marker doesn't look for a way up a mountain; it only says where it is.

**Speed:** nothing at all without a marker, and far less than a hundredth of a frame with one. The land is painted once, the first time you open the map, in a fraction of a second.

**Tested without a browser** (the game's own code, with a small stand-in for the page): everything on the map can be clicked at five sizes; from about 1,050 pixels wide no name lies over another; the arrow points right for 24 headings with 18 directions each, and the pin is on the same side; driving the whole road both ways reaches every place and viewpoint; every summit counts when you stand on it; and no key gets through to the game while the map is open.

**Still to look at in the game:** the map's window and its list, which have not been seen on a screen yet; the arrow and the pin while driving; and all of it with mouse look on.

**Files:** `src/bigmap.ts`, `src/mapland.ts`, `src/goal.ts`, `index.html`, with a few lines in `src/main.ts`, `src/hud.ts` and `src/logbook.ts`

### 24. A sharp peak to climb at Chang La (taken out)

**What it was:** Ser Kangri, a sharp snow pyramid of 7,290 m just past the pass, with a gravel track up to a flat place at 6,640 m.

**Why it is gone:** peaks like that are not what you see around Leh. The game should follow the real land, so the natural hills came back on 27 December 2026.

- [x] The peak, its track, the brown board, the cairn and flags, and its marks on both maps and in the logbook are gone.
- [x] A climb of it saved earlier is left out quietly. The other nine summits, and climbs of them, are the same.

**What changed around it:** nothing beyond 290 m from where it stood. The land, stones and wheel tracks there are the same as before the peak was built.

**The light:** in the morning the road gets back the sun the peak took, from 915 to 1,015 of 1,102 points along it, and so does the viewpoint "The Climb to Chang La". No point on the road lost any sun, at any time of day.

**Speed:** 2% fewer triangles in the land. How fast it draws has not been measured.

**Tested without a browser** (the game's own code): the whole world was compared with the one from before the peak, at both graphics settings; the jeep's own physics drove over Chang La both ways without a bump; every shader was compiled by this laptop's graphics driver; and the maps and the logbook passed their checks.

**Files:** `src/horn.ts` and `src/climb.ts` are deleted, and the lines for the peak are out of 13 other files.

### 25. A side road, from Leh up to Khardung La

**Before:** there was one road. You could leave it anywhere, but no other road went anywhere.

- [x] **The road:** from the start in Leh the other way, 27 km on the game's counter (1.1 km of game road), up to a pass at 5,359 m. It climbs in bends with low walls on the open side, and it ends at a closed barrier: Nubra is not in the game.
- [x] **The land:** the hills north of Leh were far too low for a high pass. They are lifted into an arm of the mountains that rises from the town, with valleys worn into its sides by the same erosion as everywhere else. The old hills still show in it.
- [x] **The top:** snow banks cut by the plough on the last bends, the yellow board, a chorten under prayer flags, tall banners, a café, two motorbikes, and a place to pull over with the view down to Leh. It counts as a viewpoint in the logbook.
- [x] **Finding it:** a board by the road in Leh names both ways, a line on the screen says so at the start of a drive, and both maps show it. You can put a marker on it, and the distance is by road.
- [x] The logbook has a page for Khardung La.

**Not as in reality:** the river leaves the map close to where the pass should be, so the road is swung about 20° to the east. The real road is longer than 27 km too, because bends get lost when the land is squeezed.

**What changed around it:** beyond the new land, the ground and everything on it stand where they stood. By the start of the new road, 27 things (trees, stones and the like) were set up or down with the ground, 5 m at most. The few houses in Leh that stood in the way of it are gone. The Leh Palace hill and the summits are the same.

**The light:** the road to Pangong near Leh gets as much sun as before at every time of day. The village of Leh gets less in the morning, because there is a mountain behind it now: 74 of 172 points in the sun, where it was 95.

**Speed:** 3% more triangles in the land and 4,100 more stones and shrubs (2,200 at the low setting). Loading takes about 1.7 seconds longer (1.2 at the low setting). How fast it draws has not been measured.

**Tested without a browser** (the game's own code): the ground never comes through the tar; nothing solid stands on the road; the jeep's own physics drove up in 158 seconds and down in 161, without a bump; every new board faces the driver; 1,546 checks of the big map and the marker passed; and the shaders were compiled by this laptop's graphics driver.

**Mended later:** the café at the top stood with its back to the road. It faces the road now.

**Still to look at in the game:** the shape of the new mountain from Leh, the snow near the top, the view from the pull-over, and the speed.

**To try it:** a normal start, then turn round. `?km=-26` starts just under the pass, and `?km=-14` half way up.

**Files:** `src/khardung.ts` (the land) and `src/khardungtop.ts` (what stands on the pass) are new. The road itself is laid out in `src/layout.ts`. `src/terrain.ts`, `src/road.ts`, `src/props.ts`, `src/pass.ts`, `src/passair.ts`, `src/colliders.ts`, `src/viewpoints.ts`, `src/main.ts`, `src/hud.ts`, `src/bigmap.ts`, `src/logbook.ts` and a few more have small changes.

### 26. A throttle that goes down bit by bit

**Before:** the throttle was nothing or everything. `W` had it almost all the way down in half a second, and letting go cut it at once. The brakes were on or off.

- [x] **The throttle:** hold `W` and it goes all the way down in 1.6 s. Let go and it eases off, half up in 0.4 s. Press again and it carries on from there, so tapping the key keeps it part-way down.
- [x] **The brake:** all the way down in half a second, so a short press is a soft brake.
- [x] **Backwards:** hold `S` to a standstill, and the throttle starts from nothing again for the way back.
- [x] **Slopes:** when you pull away uphill, the jeep is held on its brakes until the engine pulls harder than the slope does. Otherwise it would roll back while the pedal goes down.
- [x] **On the screen:** a thin bar beside the speed, gold for the throttle and red for the brake.

The engine is as strong as it was, and so are the brakes.

| | Before | Now |
|---|---|---|
| From standing to 40 km/h | 2.1 s | 2.8 s |
| From standing to 100 km/h | 9.6 s | 10.4 s |
| Top speed on the flat | 132 km/h | 132 km/h |
| Presses and releases to hold 40 km/h for 30 s | 34 | 15 |
| Braking from 60 km/h | 16 m | 19 m |
| Rolling back when you pull away on a slope | up to 3 cm | none |

**Tested without a browser** (the game's own physics, with a driver who has only keys): Leh to Pangong and back and Khardung La up and down, at two speeds each. It never bumped into anything or got stuck, and it kept to the same line as before. The changes of push are about a third softer, and the drives take up to 4% longer. All nine summits can be climbed. The stop at the lake, driving afloat and coming out of the water work as before. 1,533 checks of the page passed.

**Speed:** nothing to draw but the bar.

**Still to look at in the game:** how it feels under your fingers, and the bar.

**To try it:** hold `W`, tap `W`, brake with `S`. `?km=60` is on the climb to Chang La.

**Files:** `src/vehicle.ts` (the foot and the pedals), `src/hud.ts` and `index.html` (the bar, and the line in the help), `src/main.ts`.

### 27. Three roads from Karu

**Before:** the whole game went by one long line. It could not hold a road that leaves another one in the middle.

At Karu you will choose: left to Chang La and Pangong, straight on along the Indus to Upshi, or right over a bridge to Hemis Monastery.

- [x] **Part 1: the game can hold many roads.** You see no change.
- [x] **Part 2: the crossroads and the road to Upshi**, with a village and a viewpoint.
- [x] **Part 3: the bridge over the Indus, the road to Hemis and the monastery.**
- [ ] **Part 4:** a big direction board before Karu, and the new roads on both maps and in the logbook.

**What part 1 did:** the ground, the tar, the walls beside the road, both maps, the arrow to your marker, the banners, the logbook, the trip and `R` all ask the net of roads now, not the one line.

**Tested without a browser:**

- Today's game is the same: the land and everything drawn on it to the last bit, and the 3,143 things you can bump into to a millionth of a metre. The big map draws the same picture. 1,533 checks of the page passed, and the drives on every road went without a bump.
- With two made-up roads, one from Karu along the Indus and one off that: 4,046 checks passed on both picture settings. They cover the land, the tar, what stands beside the road, distances, the map, the marker, the banners, the logbook and the end of the trip. These roads are only in the test, not in the game.
- The test found three faults that would have shown at the new crossroads, and they are mended: walls you could not see but could hit, a step between two roads where they meet, and a hole beside the older road.

**Speed:** the game loads as fast as before. How fast it draws was not measured; there is nothing new to draw.

**For part 2:** the made-up crossroads was a sharp corner, and the test driver cut it by up to 7 m. The real one needs a curve.

**Files:** `src/roads.ts` (the net) and `src/cutting.ts` (cutting a road into the land, taken out of `src/khardung.ts`) are new. `src/layout.ts`, `src/terrain.ts`, `src/road.ts`, `src/goal.ts`, `src/bigmap.ts`, `src/hud.ts`, `src/main.ts` and nine more have small changes.

**What part 2 added:**

- **The crossroads,** just after Karu (km 31.3). The road to Chang La bends left, the new one goes straight on. A yellow board between them shows both ways.
- **The road up the Indus:** 16 km on the counter, about a minute to drive. It lies on the side of the valley, with the river below on the right.
- **A viewpoint,** The Indus Narrows (km 40.4), on the river side.
- **Upshi** (km 45.7): six small shops in two rows, a tea and fruit stall, tables and chairs, four houses, one big chorten and three small ones, a mani wall, prayer flags over the road, poplars and willows, three motorbikes and a police check post. At night the lamps and some windows are lit.
- **The end of the road:** a barrier and a rock slide. "MANALI · TSO MORIRI / ROAD CLOSED". There is a clear yard in the village to turn round in.
- **The little map** is 26 pixels taller, so the old roads stay as big on it as they were.

**Tested without a browser:**

- The game's own car drove from Leh to Upshi and to Chang La, and back, at 40 and at 72 km/h: never off the tar, and no bump. It also pulled in at the viewpoint.
- The sharp turn from the Chang La side to Upshi works when taken wide. Cut very tightly, the car slid off the tar against the crash barrier, and the test driver, who never reverses, stayed there.
- It turned round at Upshi in five spots in the yard without a bump. Turning wide before the yard, it touched a poplar.
- With full gas it can't get through the barrier at the end.
- At the crossroads the biggest step a wheel meets is under 1 cm.
- Compared with the version before, piece by piece: outside a strip of about 50 m beside the new road, the land, the houses, the trees, the stones, the summits, the wheel tracks and the lit windows are the same.
- 1,614 checks of the maps, the marker and the logbook passed, and all 44 road and village shaders compile on this laptop's graphics chip.

**Speed:** loading takes about 0.3 seconds longer (the world is built in 9.1 seconds, before 8.8). The roads, houses and signs have 8% more triangles together, nearly all at Upshi, plus 2,300 more stones, bushes and trees (6%). How fast it draws was not measured.

**Not like the real place:** Upshi shows 3,730 m on the altimeter. The real one is about 300 m lower. The valley of the game climbs faster here than the real one.

**Files:** `src/upshi.ts` is new. `src/layout.ts` (the line), `src/road.ts` (the tar where two roads meet), `src/roads.ts`, `src/cutting.ts`, `src/terrain.ts`, `src/viewpoints.ts`, `src/props.ts`, `src/hud.ts`, `src/kit.ts` and `src/nightlights.ts` have changes.

**What part 3 added:**

- **The turn,** at km 30.7, just before the road to Upshi. A yellow board on the right says "HEMIS MONASTERY → 7 KM".
- **The bridge:** a steel lattice bridge, about 43 m long, 5 m above the water, with railings, stone ends and strings of prayer flags. You can float under it, and `R` puts you back on top.
- **The road up the gorge:** 7.7 km on the counter, about 40 seconds to drive. You don't see the monastery until the last bend, as in the real place.
- **A viewpoint,** Above the Indus Bridge (km 35.7), on the river side.
- **Hemis Monastery** (km 37.7): the great hall with a gold wheel on its roof, a paved court with three tall flag poles, two galleries with prayer wheels, a gate with a gold roof, and a white wing with the museum. Round it are three chortens, a mani wall, twelve monks' houses on the slopes, and a small shrine high above with flags down over the gorge. At night the lamps and some windows are lit.
- **A yard to park and turn round in.** You can't drive into the court.
- Hemis has its own page in the logbook, a banner, and its name on both maps.

**Tested without a browser** (the game's own code):

- The game's own car drove from before Karu to Hemis and back at three speeds, on both picture settings: never more than 0.9 m from the middle of the road, and no bump.
- It was driven at the bridge's railings 112 times, at up to 72 km/h. It never got through.
- It floated under the bridge both ways without touching anything. Put back on the road there, it stands on the deck.
- It turned round in the yard without a bump from five of six spots when it turned left, and from the sixth when it turned right. A tight right turn meets the chortens from most spots, so turn left. Close to the entrance a tight left turn climbs the bank and the jeep leans a lot.
- There is no gap in the new ground, and nothing stands on the road.
- Compared with the version before, piece by piece: the land differs only within 40 m of the new road, and the trees, stones and houses only within 95 m. The summits and wheel tracks are the same.
- 1,651 checks of the maps, the marker and the logbook passed.

**Speed:** loading takes about half a second longer (the world is built in 9.2 seconds, before 8.9; when the laptop was busy 14.2, before 13.4). The roads, houses and signs have 13% more triangles together, nearly all at Hemis, plus 780 more stones and bushes (2%). How fast it draws was not measured.

**Not like the real place:** what kind of bridge stands there was not confirmed, so this one is the steel kind often seen in Ladakh. The gorge is shorter and wider than the real one, and the monastery has fewer buildings.

**Still to look at in the game:** the bridge at dusk, the moment the monastery comes in sight, and the speed there.

**To try it:** `?km=29`, then turn right at the yellow board.

**Files:** `src/hemis.ts` is new. `src/layout.ts` (the line), `src/roads.ts` and `src/cutting.ts` (a bridge, and yards at the end of a road), `src/road.ts`, `src/colliders.ts` (things that only stop you above or below a height), `src/main.ts`, `src/terrain.ts`, `src/props.ts`, `src/viewpoints.ts` and `src/hud.ts` have changes.

### 28. Summits with room to stand on

**Before:** a summit was one sharp point. The pole stood on it, and the stones of the cairn hung in the air around it, because the ground fell away under them.

- [x] Each of the nine tops is worn down to a small, nearly level place, about 8 to 13 m across, with a rounded edge. From the road the mountains keep their shape.
- [x] Every stone lies on the ground under it. There are a few more in the cairn, and some half-buried rocks along the edge.
- [x] The strings of flags end above the ground, each tied to a stone.
- [x] The cairn is solid now: the jeep stops at it. Before, only the pole was.

**What changed besides:** the summits are 10 to 40 m lower on the altimeter. Karu Kangri was the sharpest and lost the most (5,910 to 5,870 m); Sakti Ri still shows the same. Nothing moved further than 26 m from a summit.

**Tested without a browser** (the game's own code): no stone hangs on any summit (before, 1 to 7 of 26 did). The jeep drives up to the cairn from 24 sides on each and never turns over, and it stands still in all 12 spots tried beside it (before, in 0 to 2 of 12 on eight of the nine). There is no gap where the new ground meets the old, at both picture settings.

**Speed:** the world is built as fast as before. How fast it draws was not measured.

**Files:** `src/crown.ts` (the shape of a top) is new; `src/terrain.ts`, `src/peaks.ts` and `src/props.ts` have changes.

### 29. A logbook whose pages turn

**Before:** Next and Back swapped the pages in one blink.

- [x] A leaf swings over the fold, on or back, in 0.6 seconds, with a soft shadow. The new page is on its back and under it.
- [x] The same with the arrow keys, `Home`, and a click on a place at the front.
- [x] A fast click finishes the turn that is running and starts the next, so you never wait. With a key held down, one leaf follows the other.
- [x] No turn when the book opens or a photo is picked, on a narrow window (one column), or where the computer is set to show less movement.

**Tested without a browser** (the game's own code, with a small stand-in for the page): 434 checks passed. They cover the right page on every side of the leaf, on and back through the whole book, fast clicks, a held key, and closing the book in the middle of a turn. How it looks on a screen has not been seen yet.

**Files:** `src/logbook.ts`, `index.html` (how the leaf moves)

### 30. Vehicles to choose from

**Before:** the jeep was the only thing to drive, and many parts of the game had its size and weight written into them. The plan for the others is in `VEHICLES.md`.

**Part 1, choosing a vehicle:**

- [x] The start screen shows four pictures: jeep, motorcycle, camper van and pickup. Those that are not built yet are grey.
- [x] On the way: stop and press `J`. The game waits while you choose. The new vehicle stands where the old one stood.
- [x] It can't be changed while you are moving, camping, changing a wheel or in the water, and the game says why.
- [x] The choice is remembered. `?vehicle=jeep` picks one by name.
- [x] Each vehicle brings its own weight, wheels, engine, lamps, cameras and colour. The jeep's are what they were.
- [x] Flat tyres are for the jeep only. If you leave it with a flat, the flat is still there when you come back to it.

**Changed besides:** `Tab` on the start screen now goes to the buttons instead of starting the drive. In a very low window the start screen scrolls.

**Tested without a browser** (the game's own code, old against new): the jeep is the same to the last digit, in 160 drives, in every part of its model, and in 36,000 pictures' worth of driving with all three cameras, its lamps on and off. Changing a wheel gives the same result too. The choosing was tested in the whole game with a made-up second vehicle: 63 checks passed. How it looks on a screen has not been seen yet.

**Speed:** loading takes as long as before (about 10.7 s in the test). The game's file is 3 kB bigger to download, 1%. The jeep gives the graphics card the same work. How fast it draws was not measured.

**Files:** `src/ride.ts` (what every vehicle has) and `src/garage.ts` (the choosing) are new. `src/vehicle.ts` (the driving, for any numbers), `src/jeep.ts`, `src/main.ts`, `index.html`, and small changes in `src/camera.ts`, `src/camp.ts`, `src/flat.ts`, `src/hud.ts`, `src/passair.ts`, `src/photo.ts`, `src/snowfall.ts`, `src/sound.ts`, `src/trip.ts` and `src/upscale.ts`.

**Part 2, the motorcycle:**

- [x] A light touring bike for rough roads, with bags, a rolled mat and prayer flags at the back. `P` changes its colour.
- [x] A rider who leans into bends, stands on the pegs over rough ground, puts a foot down at a stop and walks the bike back.
- [x] It balances by itself. A hard crash throws it over; then `R` picks it up where it lies. Until then you can't camp or change the vehicle.
- [x] `C` has a view over the handlebar, from the rider's eyes.
- [x] An engine with one cylinder, its own starter and a smaller horn.
- [x] One narrow track in the dust.
- [x] In camp the rider gets off, walks to a stool and sits by the stove. The lantern stands on the bags. At night the rider is in the tent.

**Tested without a browser:** the whole game with the bike in it, 120 checks passed (riding, falling, camping, water, changing to the jeep and back). The jeep was played through the same drive with the code from before and after: driving, rolling over, a wheel change and a night in camp, 6,070 pictures, and all of it is the same to the last digit. Its sound is the same too, in every one of 11.5 million samples. On all the roads at a normal pace the bike never fell. Its shape was looked at in pictures drawn by a small test program, which can't show the dial, the number plates or the real light.

**Speed:** loading takes as long as with the jeep (about 17 s for both on a busy machine; it varies by 3 s). The bike's file is 18 kB to download, and only if you pick it; the game's own file is 4 kB bigger, 1%. The bike has a third fewer triangles to draw than the jeep. Moving it and its rider takes about 0.3 ms per picture, against 0.1 ms for the jeep. How fast it draws was not measured.

**Files:** `src/motorcycle.ts` (the bike in the game), `src/balance.ts` (how it stays up), `src/bikemodel.ts` and `src/rider.ts` (what you see) and `src/shapes.ts` are new. `src/jeepsound.ts` has the engine. Small changes in `src/ride.ts`, `src/garage.ts`, `src/main.ts`, `src/camp.ts`, `src/camera.ts`, `src/skids.ts` and `src/sound.ts`.

**Part 3, the camper van:**

- [x] A tall van in two colours, with curtains in the windows, a ladder, a solar panel and a small kitchen inside. `P` changes its colour.
- [x] Its own driver's view, with a big flat steering wheel, two dials, a prayer wheel that the road turns, and flags over the windscreen.
- [x] Heavy: 7.9 s to 60 km/h, 110 km/h at most, slow uphill, and it leans twice as far as the jeep in bends.
- [x] A diesel engine with a slow, deep beat, its own starter and horn.
- [x] In camp the roof lifts at the front, an awning rolls out on the side the camera sees best, and the door slides open. The windows, the roof's cloth and the awning are lit from inside. When you sleep, the door shuts and the lamps go out. In the morning it all folds away.
- [x] The awning's legs reach the ground on a slope.

**Changed besides:** with every vehicle, `J` now waits until the camp is fully packed.

**Tested without a browser:** the whole game with the van in it, 62 checks passed (driving, three nights in camp at different places, water, rolling over, changing to the jeep and back), and 104 checks of the choosing. At a normal pace the van drove every road without trouble. Coming down from Khardung La in a hurry it had to be put back on the road once; the jeep, twice. It stays up in every swerve we tried. The jeep was played through the same drive with the code from before and after, 6,070 pictures, and all of it is the same to the last digit. The sounds of the jeep and the motorcycle are the same in every one of 11.5 million samples each. The van and its camp were looked at in pictures drawn by a small test program, which can't show the dials, the number plates or the game's real light.

**Speed:** loading takes as long as with the jeep (about 20 s for both on a busy machine). The van's file is 13 kB to download, and only if you pick it; the game's own file is less than 1 kB bigger. The van has 13% fewer triangles to draw than the jeep, in 64 draws against 58. How fast it draws was not measured.

**Files:** `src/van.ts` (the van in the game) and `src/vanmodel.ts` (what you see) are new. `src/camp.ts` has its night and `src/jeepsound.ts` its engine. Small changes in `src/ride.ts`, `src/garage.ts`, `src/main.ts`, `src/shapes.ts` and `src/jeepbody.ts`.

### 31. Out of the vehicle, and into the temples

The plan, step by step, is number 22 in `NEXT.md`.

**Step 1, the motorcycle's headlight** (28 December 2026). The lamp pointed only 4° down with a very wide beam. About 40% of its light went above the horizon, so rock faces ahead were bright and the road was dark.

- [x] It points 20° down with a beam a little narrower, and its upper edge lies 5° over the horizon. Less than 2% of its light goes above the horizon now.
- [x] It thins out more slowly with the distance, as from a real lamp with a mirror. The road 25 m ahead is three times as bright as before, 45 m ahead five times, and the ground right in front of the wheel less than half as bright.
- [x] It stays level when the bike leans, and turns into the bend, up to 22°. In a bend at 47 km/h your way is lit for about 20 m.
- [x] The beam you see in the air goes the same way, and its glow comes from one lamp, not two.
- [x] When the bike lies on its side, the lamp goes with it.

**The same as before:** the jeep's and the camper van's lamps, and the lantern in camp, which borrows this lamp.

**Good to know:** in a very tight hairpin the way further on is still dark, as on a real motorcycle.

**Tested without a browser:** the jeep and the van, driven for 14 seconds with the old code and the new, had the same lamps and the same pose to the last digit, and so had the motorcycle's own pose. A night in camp ran through, with the lantern as it was. All 92 programs for the graphics card were accepted by this laptop's own. How it looks has not been seen by anyone yet. The speed was not measured; there is no new light and nothing more to draw.

**Files:** `src/motorcycle.ts` (where the beam goes) and `src/ride.ts` (each vehicle can have a beam of its own). Small changes in `src/post.ts`, `src/main.ts`, `src/kit.ts` and `src/snowfall.ts`.

**Step 2, the rider's helmet** (28 December 2026). The old one was built inside out: you looked through its near side at the inside of its far side. The visor was a strip laid over it, and the chin piece hung in the air.

- [x] A closed shell, the same size as before, so it fits every pose of the rider.
- [x] A chin bar that stands out in front, with an air vent.
- [x] A real opening for the eyes, with a rubber edge, and the visor set back into it.
- [x] A curved peak, screwed on at both sides, dark underneath.
- [x] Air scoops on the brow and an outlet at the back.
- [x] A lining that closes round the neck.
- [x] White, with a dark band and stripes in the colour of the jacket. No brand names.

**The same as before:** the view over the handlebar (`C`), and how the rider moves.

**Tested without a browser:** 7,000 looks at the helmet from all round. 5 of them met an inner side, all at thin edges; with the old one it was 4,400 of 6,300. In 12 poses (riding, bends, on the pegs, thrown, walking, on the stool) and 40 seconds in camp it never runs into the body or the bike. The whole game ran on the motorcycle at sunset and at night without an error. The shape was checked in simple drawings made on this laptop, not in the game's own picture.

**Speed:** not measured. The bike and its rider have 4% more triangles, and nothing new for the graphics card to learn.

**Files:** `src/helmet.ts` is new. `src/rider.ts` uses it.

**After step 2, holes in the rider's jacket** (28 December 2026). A sleeve is a tube, and its ends were never closed: you could see through it at the shoulder, and in a thin ring round the glove.

- [x] Both sleeves are closed at the shoulder and at the glove. Nothing else of the rider moved, and the folds of the cloth are the same.
- [x] The view over the handlebar is the same when you look ahead. When you look to the side or down, the holes in the shoulders are gone there too.

**File:** `src/rider.ts`.

**Step 3, get out and walk** (28 December 2026). Stop, press `X`, and you stand beside the vehicle and see through your own eyes, everywhere in the game.

- [x] `W` `A` `S` `D` or the arrows walk, the mouse turns your head, `Shift` runs. You are slower uphill, backwards and in water.
- [x] The vehicle stays where you left it, its engine and lamps off. On the motorcycle nobody sits on it, and it leans on its side stand.
- [x] `X` beside it gets you in again, with the camera you had before. `R` brings you back beside it from anywhere, so you can't get lost or stuck.
- [x] Buildings are solid as they really stand, not as circles: you walk along a wall, up the steps, and between pillars. At Hemis: up through the gate, round the court, into the galleries and up to the doors of the hall. (The doors open in step 4.)
- [x] Mountainsides steeper than about 48° can't be climbed. All nine summits can be reached on foot, and count.
- [x] Water: you wade in up to the waist and no further.
- [x] At night the vehicle's lamps go out and you wear a head torch. The game still has only one real lamp.
- [x] Footsteps: gravel, stone and water.
- [x] The height, the little map, the big map, the logbook and photo mode go by where you stand. The speed, gear and rpm are put away.
- [x] Camping, a flat tyre and another vehicle (`J`) wait until you are back in. `X` does nothing while you move, float, lie on your side, camp or change a wheel, and the game says why.

**The same as before:** driving. The circles that stop a vehicle are the same, and all three vehicles drive the same test to the same millionth of a metre.

**Not there:** you have no body and no shadow when you look down. The platform of the Shanti Stupa is too high to step up on.

**Tested without a browser:** with all three vehicles: out and in at 84 places along all the roads, 220 runs into the walls and pillars of Hemis, runs round about 60 other buildings, and walks up all nine summits from six sides. Never inside a wall, under the ground or stuck. How it looks and feels is for you to judge.

**Speed:** the walking takes about 0.03 ms a frame. The picture itself was not measured.

**Files:** `src/walker.ts` (the walking) and `src/walls.ts` (walls, floors and steps) are new. The buildings' files say where their walls are.

**Step 4, go inside at Hemis** (28 December 2026). Walk up to either of the two doors on the court. They open, a curtain is drawn aside, and you walk in.

- [x] Real doorways, cut through the front. From inside you look back out at the court and the mountains, and in the morning the sun falls in through the door.
- [x] The left door, the middle temple (Dukhang Barpa): the golden Buddha with blue hair, a throne before him, two stupas, two masters, books along the right wall, and a middle that rises to a gallery with windows.
- [x] The right door, the great assembly hall (Dukhang Chenmo): the thrones, a glazed cupboard with fifteen small figures, a big drum, and a great cloth painting hanging from the rafters.
- [x] In both: painted wooden pillars, rows of low seats with tables, cups, bells and books, hanging cloths, painted walls, and butter lamps with small flames.
- [x] By each door a sign, "Please take off your shoes, no photos inside", and pairs of shoes. In there your steps are soft, the wind is far away, and `K` is refused.
- [x] The light is worked out for each hall once: daylight from the door and the windows, lamplight, and what the walls throw back. It follows the time of day. No new real lamp.
- [x] The head torch goes off inside. `R` still brings you back to your vehicle from in there.

**After the real halls:** which hall is where, what stands in it, and the rule about shoes and photos come from descriptions and old travellers' pictures. **Not as there:** both are smaller, as the building is only 12 m deep, with fewer pillars and seats, and the great hall is laid out to fit. The paintings are simple ones of our own, not copies.

**The same as before:** the front with its doors shut, except for the signs and the shoes. Driving: the jeep and the motorcycle drive the same test as with the old code.

**Tested without a browser:** in through both doors, round both halls and out again, and 260 runs into the walls, pillars and seats of each: never in a wall, never through one. The walking test of step 3 again on all three vehicles (along the roads only with the jeep). All programs were accepted by this laptop's graphics card, on low and high. The halls were looked at in the game's own picture, drawn on this laptop by day, in the morning, at dusk and at night. Nobody has walked through them on screen yet.

**Speed:** a hall is made in small bits while you come near, from 700 m: about 3.5 seconds of work for the left one and 1.2 for the right, on this laptop. Most bits take under 6 ms, the longest about 20 ms (34 ms on low), so a small stutter is possible on the last stretch of the road. After that they cost next to nothing outside. The picture inside was not measured. Starting the game takes as long as before.

**Files:** new are `src/halls.ts` (doors, when they are made), `src/hall.ts` (what stands in them), `src/hallbake.ts` (the light), `src/hallmat.ts` (how it looks), `src/sculpt.ts` (the figures) and `src/paintings.ts`. The front is in `src/hemis.ts`.

**Step 6, the 4x4 pickup** (28 December 2026, built before step 5). What it is, how it drives and what to look at: part 4 of `VEHICLES.md`.

- [x] A pickup with four doors and an open back full of camping things, in seven colours, with its own driver's view and engine sound.
- [x] It drives differently from the jeep: steadier on bumps, slower to pull away, and wider in turns.
- [x] In camp the tailgate is down, and the lantern stands on its roof.
- [x] Fix: light came into the cab at night, as a thin bright line over the dashboard. The windscreen reaches a little lower than the back edge of the bonnet, so one looked in under the bonnet and out to the lit road. A black wall closes it. Smaller gaps are closed too: the two rear corners, the seam between the doors, and the edges of the floor. Checked all round from the driver's eye.

**The same as before:** the other three vehicles. They drive the same test as with the old code, and every shape of theirs is the same.

**Tested without a browser:** driven by itself up to 2.5 km along the main road, the Upshi road and the Hemis road, both ways, without falling over or getting stuck. A whole night in camp, and driving on in the morning. The walking test of step 3 at Hemis and round the buildings (not along the roads). All programs were accepted by this laptop's graphics card, on low and high. It was looked at in the game's own picture, drawn on this laptop by day, at night and in camp. Nobody has driven it on screen yet.

**Speed:** the picture was not measured. The pickup has fewer triangles than the jeep (206,000 against 256,000).

**Files:** new are `src/pickup.ts` (how it drives) and `src/pickupmodel.ts` (its shape). Small changes in `src/garage.ts`, `src/camp.ts` and `src/jeepsound.ts`. A few helpers moved from the van's files to `src/shapes.ts`.

### 32. A better motorcycle

Four steps, agreed on 28 December 2026: the fall, the steering, the luggage, the rest of the bike.

**Step 1, falling and getting back on** (28 December 2026).

**Before:** after some falls the bike went over and over and never stopped. `R` stood it up where it lay, mostly facing the rock it had run into, so in about half of the falls off the road you were stuck at once. "Press R" was shown once and then replaced by other messages. On foot, `R` put you beside the bike and left it lying.

- [x] The bike always slides to a stop on its side, and the rider sits beside it. The reason for the endless tumble: the game's body for the bike has four wheels on springs, and those came round under it and threw it up again. Now that body is brought level under the bike you see lying.
- [x] `R Pick the bike up` is at the foot of the screen at once, and stays until you press it.
- [x] `R` puts you in the saddle at the nearest spot with room, facing the free way that is nearest to where you were heading. Mostly that is right where the bike lies. On a mountainside it stays up there, so a climb is not lost.
- [x] `R` again takes you to the road. So does `R` after a second fall within 5 seconds, or where there is no room, as in the lake.
- [x] On foot, `R` puts you straight back on the motorcycle from anywhere, and picks it up if it was knocked over. `X` beside it does the same.
- [x] `R` always answers: in camp and while changing a wheel it now says what to finish first.

**The same as before:** the jeep, the van and the pickup drive the same, to the last digit, in 40 minutes of hard driving each with the old and the new code. So does the motorcycle, until it falls. For these three, `R` works as it did. The one difference: if there is no room beside the vehicle, `R` on foot now puts you in it. Before, nothing happened.

**Tested without a browser:** the same 234 falls with the old and the new code, 34 of them real crashes off the road and 200 on slopes up to 52°. Old: 23 were still moving after 12 seconds. New: all came to rest, the last one after 6 seconds. After `R`, with full gas straight ahead for 4 seconds: old, 20 were stuck and 1 fell again; new, none were stuck and 11 fell again. (Nobody was steering, and now it gets away and can hit the next rock.) Also 21 falls on the bridge and 100 in or beside water. Every way of pressing `R` was tried with the real keys. Pictures were drawn of a fall on the road and on a snow slope. Nobody has played it on screen yet.

**Speed:** not measured. Nothing new is drawn, and the free spot is only looked for when you press `R` (less than a thousandth of a second).

**Files:** new is `src/spot.ts` (the free spot). Changes in `src/vehicle.ts`, `src/balance.ts`, `src/motorcycle.ts`, `src/ride.ts`, `src/main.ts` and `index.html`.

### 33. The stream over the road before Pangong

**Before** (28 December 2026)**:** shortly before the lake a flat turquoise sheet lay over the road. It was not meant to be there: the lake leaked over a low place in the land. Driving through it changed nothing but a few rings.

- [x] The lake no longer leaks over the road.
- [x] In its place a shallow stream crosses the road, about 10 m wide and 15 cm deep at most. Ladakh has many places like this, with no bridge but a dip in the road. It comes out of the gravel of a dry stream bed that was already there, runs beside the road, crosses it, and sinks into the hollow below.
- [x] The road dips there. The water has washed out most of the tar and the painted lines, and left gravel.
- [x] You see the real ground through the water: gravel, stones and broken tar. The water flows, wrinkles, mirrors the sky and glitters in the sun. Its edges are thin and the ground beside it is wet. Round stones stand in it, with white water behind them.
- [x] The wheels push it aside. Waves run out from them, a trail of froth stays behind and drifts away with the current, and drops fly up. Faster means more, and the motorcycle throws up less than the others.
- [x] On foot, your steps make waves too.

**The same as before:** the lake, the Indus and all other land. Of the 1.6 million places compared, the ground differs only around the stream. Three boulders are gone, because they would have stood in it. In 40 minutes of hard driving with each vehicle only the one start in the stream itself went differently.

**Tested without a browser:** each of the four vehicles 126 times through it, both ways, straight and turning, at 11 to 90 km/h: no falls, and none tipped over. Walking through it. Pictures from the game's own drawing code by day, at sunset, at dusk and at night, on high and low, from outside and from the driver's seat.

**Speed:** frames per second not measured. The waves take about half a thousandth of a second per frame on the processor, and only while something moves in the water and for 9 seconds after that.

**Files:** new are `src/ford.ts` (where it runs, and the dip), `src/fordwater.ts` (the water you see) and `src/splash.ts` (the drops). Changes in `src/terrain.ts`, `src/layout.ts`, `src/water.ts`, `src/props.ts` and `src/main.ts`.

### 34. Fewer stars

**Before** (28 December 2026)**:** about 25,000 stars stood above the horizon, nearly half of them along the Milky Way. That is five times as many as an eye can find from a really dark place (about 4,500), and it looked unreal.

- [x] About 4,600 stars above the horizon now, 1,800 of them along the Milky Way.
- [x] The fine dots painted into the Milky Way are down to a quarter as well.

**The same as before:** how bright the stars are, their colours, how they twinkle, the glow of the Milky Way, the moon and the falling stars. The stars that are left are the old ones, in their old places.

**Tested without a browser:** pictures from the game's own drawing code, old and new under the same clouds: at dusk and at night, on high, and at night on low. One of the new sky over the camp.

**Speed:** not measured.

**Files:** changes in `src/night.ts`.

### 35. A new start screen

**Before** (28 December 2026)**:** a dark card in the middle of the screen, with a long text, all the keys, the vehicles and the buttons in one heap. It hid the view, and any key or click set off, also by mistake.

- [x] While the game loads you see Pangong in the evening. A gold line creeps along the foot of the screen as the loading goes on.
- [x] That line is the real road from the side: how it climbs from Leh to Chang La and goes down to Spangmik, with the names and heights of the places. The places in your logbook are gold.
- [x] Then you see what you are going to drive, standing in Leh with the mountains behind it. Pick another with the pictures or `←` `→`, and it stands there instead.
- [x] The colour is a button, with its name. `P` does the same.
- [x] One large button: Drive. `Enter`, `Space` and `W` do the same. Nothing else sets off any more.
- [x] The camera swings round behind the vehicle as you set off, without a cut.
- [x] The keys are on a page of their own, in four groups: Controls. The logbook and fullscreen are beside it.
- [x] It fits wide, small and low windows, and a phone held upright.

**The same as before:** how all four vehicles drive, the driver's seat, the help with `H` while you drive, and the choice with `J`.

**Tested without a browser:** every key and button on it, with four ways to set off. The picture behind it for each vehicle, by day and at night, from the game's own drawing code. The arrangement at eight window sizes, with a tool that lays out pages but is not a browser: so the fine details of the buttons, the moving gold line and the swing of the camera still need a look on the screen. All four vehicles driven hard from 60 places, old code against new: exactly the same.

**Speed:** not measured. The picture of the lake is 129 KB more to load.

**The lettering of the title** is Fira Sans Compressed Heavy (SIL Open Font License), kept as a drawing in the page, so no font is loaded.

**Files:** new `src/title.ts` and `src/assets/pangong.webp`; changes in `index.html`, `src/main.ts`, `src/garage.ts` and `src/display.ts`.

### 36. New Year 2027 on a mountain above Pangong

The plan is in `NEWYEAR.md`. This is its step 1: the trail and the land. The party comes later.

**Before** (28 December 2026)**:** the road ended in Spangmik, and there was no way up the mountain behind it.

- [x] A rough trail turns off to the right just before the end of the road, between the tents. It goes up a dry stream bed, in long legs across the mountain, and along the ridge to the top: 1.7 km, or 42 km on the counter. It climbs 9% on average and 16% at most, and its bends are at least 11 m wide in radius (the first one 9 m).
- [x] There are no painted blocks and no walls. Rocks lie along the edge where the ground falls away, all of different sizes, with gaps.
- [x] A pull-over spot, "High above Spangmik", at about 5,980 m. It is on the outside of a bend, from where you see the whole lake and all of the village.
- [x] A level yard at the top, 40 by 26 m, at 6,210 m, under snow. All four vehicles can camp there.
- [x] A yellow board before the turn, one on the way up, and one at the bottom for those coming down. The top is on both maps and in the logbook.

**What is not real:** the trail. No track up this mountain was found. The mountain was already in the game and keeps its shape: at the trail's middle the ground was cut 9 m deep at most, and filled 7 m high.

**Tested without a browser** (the game's own code, old against new)**:**
- All four vehicles drove up, and back down at up to 50 km/h, and never left the trail. Going down at nearly 100 km/h they slid off, as they should.
- They can stop and set off again uphill in five places, the steepest among them.
- The land is the same everywhere more than 33 m from the trail. The streams and the summits are the same too. 143 stones and plants close to the trail had to make room, and new stones lie up to 90 m from it. The main road moved by 5 cm at most, only at the turn.
- Stopping at the brown sign and arriving at the top both work, and the top goes into the logbook.
- The jeep and the motorcycle, driven hard from 60 places: exactly the same as before.
- The view was checked in pictures from the game's own drawing code, by day and at night.

**Speed:** not measured. There are about 4,400 more stones and plants on the map.

**Files:** `src/layout.ts` (the trail), `src/props.ts` (rocks and boards), `src/road.ts`, `src/roads.ts`, `src/viewpoints.ts` and `src/hud.ts`.

### 37. Ice, mud, stones and snow on the trail

Step 2 of `NEWYEAR.md`.

**Before** (28 December 2026)**:** the trail above Spangmik was the same gravel from the bottom to the top. It looked, sounded and drove the same everywhere, also up in the snow.

- [x] **From the bottom to the top:** gravel, a frozen stream, mud with ruts and a sheet of ice in the middle of it, broken stones, two frozen puddles, snow pressed by tyres, and ice patches before the top. The places are in `NEWYEAR.md`.
- [x] **Grip:** each one holds the tyres differently. Braking from 40 km/h takes the jeep 8.5 m on gravel, 10.5 m on stones, 11 m in mud, 13 m on snow (all of these uphill) and 35.5 m on level ice. Mud, stones and snow also slow you down by themselves.
- [x] **Sound:** snow crunches, mud gulps, ice is almost silent and cracks now and then, and stones knock under the floor. Footsteps change as well.
- [x] **From the tyres:** lumps of mud, snow, chips of ice and small stones, and a thin puff of snow. No dust where it is wet or white. Tyre marks are deeper in mud and snow, and there are none on ice.
- [x] **The way up:** prayer flags across the trail in six places and along its edge in four, piles of stones, and 58 lanterns on wooden posts. They glow at night, with a pool of light on the ground under each.

**What is not real:** the ice and the snow hold about twice as well as real ones. On real ice no vehicle would get up. The mud's grip is set by feel, as no good number was found.

**Tested without a browser** (the game's own code, old against new)**:**
- All four vehicles drove up and back down with a careful driver, who goes at up to 50 km/h and slows down for ice and snow. They were never more than 3.2 m from the middle. The van slid wide once, in a snowy bend on the way down, and stopped for a moment against a rock at the edge.
- A driver who does not slow down also gets up, but slides off in the bends on the way down.
- They can stop and set off again on each of the surfaces, uphill too, and camp in the yard at the top.
- The land has the same heights everywhere, and nothing was taken away. The new stones, posts and flags are all within 6.3 m of the trail's middle, and nothing you can bump into is closer to it than 3.75 m.
- All four, driven hard from 60 places: exactly the same as before. The falls of the motorcycle, getting back on, and the sounds of the engines are the same too.
- All the drawing code compiles on this laptop, on high and low, by day and at night. The view was checked in pictures from it.

**Speed:** not measured. There are about 1,800 more stones on the map, and up to 260 small lumps from the tyres (110 on low).

**Files:** new `src/trail.ts` (what lies where, and its look), `src/clods.ts` (what the tyres throw up) and `src/trailmarks.ts` (flags, lanterns, stones). Changes in `src/vehicle.ts`, `src/balance.ts`, `src/road.ts`, `src/roads.ts`, `src/layout.ts`, `src/main.ts`, `src/dust.ts`, `src/skids.ts`, `src/ride.ts`, `src/camera.ts`, `src/walker.ts`, `src/sound.ts`, `src/jeepsound.ts`, `src/kit.ts`, `src/nightlights.ts` and `src/props.ts`.

### 38. The New Year party at the top

Step 3 of `NEWYEAR.md`.

**Before** (28 December 2026)**:** the trail above Spangmik ended in an empty yard.

- [x] **The sign:** "HAVEN" (until step 41 "JULLAY"), "2027" and "HAPPY NEW YEAR" in light bulbs on a wooden frame, 8 m high.
- [x] **Strings of lights:** white ones from a mast in the middle, coloured ones from pole to pole round the yard. About 700 bulbs with those of the sign.
- [x] **Gifts:** heaps of wrapped ones, and five that open with `E` when you stand beside them. In them are a khatak, dried apricots, woollen socks, a butter lamp and prayer flags.
- [x] **The highest spot:** a pile of flat stones with twigs, horns and a banner on it, prayer flags out to all sides, and a way up between butter lamps.
- [x] **Butter lamps** in rows on stone steps, with dough ibex, a sun and moon, and white scarves.
- [x] **The tea tent:** rugs, low tables with cups and bread, a stove with thukpa and a kettle, and a churn for butter tea. You can walk in.
- [x] **The fire,** with logs to sit on, blankets over them, and sparks.
- [x] **The light:** it comes on at sunset and goes out in the morning. It lies on the snow, the stones, the tent and the gifts. From the road in Spangmik it is a small row of lights on the ridge.

**What is not real:** the party itself is our own idea, and no source describes such a tea tent. The parked vehicle stays dark among the lights.

**Tested without a browser** (the game's own code, old against new)**:**
- All four vehicles drive in, go round the yard and out again without getting stuck, and can still camp there. There is less room for a tent than before: 50 to 60% of the places tried, before it was 76%.
- On foot: into the tent, to the fire and up to the pile of stones. All five gifts can be reached from every side, open once, and are counted.
- The land has the same heights everywhere, and nothing was taken away. The new things all stand within 42 m of the middle of the yard.
- All four, driven hard from 60 places: exactly the same as before.
- The tea stall at Chang La glows as before. It shares its glow with the fire, so this was looked at in pictures of both.
- All the drawing code compiles on this laptop, on high and low, by day and at night. The view was checked in pictures from it: by day, at sunset, at dusk, at night, at dawn, at sunrise and in the morning.

**Speed:** not measured. The party is about 115,000 triangles with its stones, and they are only drawn while it is in view. No real lamp was added.

**Files:** new `src/party.ts`. Small changes in `src/props.ts`, `src/main.ts`, `src/pass.ts` and `src/trailmarks.ts`.

### 39. Midnight at the party

Step 4 of `NEWYEAR.md`.

**Before** (29 December 2026)**:** the party stood at the top, and the night went by as on every other night.

- [x] **The countdown:** the last ten seconds, big on the screen, while you are in the yard: in what you drive, on foot or in camp.
- [x] **The greeting:** "Happy New Year 2027", for nine seconds.
- [x] **The fireworks:** 38 small ones in 36 seconds, in five colours and gold. Most go up from the slope below the yard and burst out over the lake, 16 to 36 m across. A few come from the shore at Spangmik, far below.
- [x] **Their light:** each one lights up the snow, the stones and the tents for a moment, from where it is.
- [x] **Their sound:** a hiss on the way up, the bang, and the crackle of the gold ones. It comes later the further off they are, and from the side they are on.
- [x] **Getting there in time:** `N` at the top goes to the last ten seconds. If you are on the trail late in the night, the clock goes slower until you are up.
- [x] **Camping:** at the top, `E` stays up until midnight, and later sleeps until sunrise. The camera turns to the lake for the fireworks and keeps out of the party's tents. Camps elsewhere are as before.

**What is not built:** the fire balls on ropes (Metho). They need people to swing them.

**Tested without a browser** (the game's own code)**:**
- One show each night at the top: by waiting, with `N`, with the sun stopped, on foot, in camp and with all four vehicles. The next night there is one again.
- None in Spangmik or in a camp elsewhere, and none if you drive away before midnight.
- Up the trail at a slow 18 km/h, starting at 9 pm from 400 m along it: at the top in time for the whole countdown.
- `N` during the show goes on to the sunrise and stops the fireworks. `E` says that you can camp when they are over. Photo mode holds them still, with no noise, and then they go on.
- The jeep and the motorcycle, driven hard from 60 places: exactly the same as before. With no fireworks in the air, the picture is the same as before.
- All the drawing code compiles on this laptop, on high and low. The show was checked in pictures from the yard, from behind the motorcycle and from a camp with each vehicle.

**Speed:** not measured. The fireworks are only drawn while they burn. No real lamp was added.

**Files:** new `src/midnight.ts` and `src/fireworks.ts`. Changes in `src/camp.ts`, `src/clock.ts`, `src/hud.ts`, `src/light.ts`, `src/sound.ts`, `src/jeepsound.ts`, `src/main.ts` and `index.html`.

### 40. Choosing the highest gear

**Before** (29 December 2026)**:** holding `W` always ended at full speed, 108 to 137 km/h, which is too fast to look around.

- [x] **You choose the highest gear.** The gearbox still changes by itself, but no higher than that, and in that gear it keeps its speed.
- [x] **The keys:** `Q` is one gear up and `Z` one down. `1` to `5` go straight to a gear (`6` too on the motorcycle). `0` is all gears, as before.
- [x] **On the screen:** a row of numbers under the gear, with the chosen one in gold. A short message says how fast it goes.
- [x] **You start in gear 3.** Each vehicle remembers its own gear, also for the next time you play.
- [x] **Downhill** the engine holds the speed too. On a steep slope or on ice, after a fast run, that takes a while: use the brake.
- [x] **Climbing** is as before: it still goes down to the low range by itself.

Speed on the flat with `W` held, in km/h:

| Highest gear | 1 | 2 | 3 | 4 | 5 | 6 |
|---|---|---|---|---|---|---|
| Jeep | 24 | 38 | 53 | 71 | 132 | |
| Pickup | 22 | 35 | 50 | 69 | 137 | |
| Camper van | 19 | 32 | 47 | 65 | 108 | |
| Motorcycle | 33 | 48 | 64 | 79 | 93 | 129 |

**Tested without a browser** (the game's own code)**:**
- The keys with all four vehicles. They do nothing on foot, in camp, in the map, the logbook and photo mode, or with Ctrl.
- With all gears, all four vehicles driven hard from 60 places: exactly the same as before.
- In gear 3 down a 9% slope the speed stays within 3 km/h of the flat, and down 16% within 4.
- A much lower gear at full speed, straight on and in a bend, on tarmac, gravel, snow and ice: nothing falls over, and the tail swings out no more than it did before when you let go of the pedal.
- In gear 3 along the first 1.5 km of the main road, and on the roads to Upshi and Hemis, both ways: always on the road.
- The trail above Spangmik: in gear 1 or 2 the test driver stays on it, but for the motorcycle, which leaves it at two bends in gear 2. In gear 3 it goes off on the way down, as it did before.

**Speed of the picture:** not measured. Nothing new is drawn but the row of numbers.

**Files:** new `src/gears.ts`. Changes in `src/vehicle.ts`, `src/balance.ts`, `src/pickup.ts`, `src/van.ts`, `src/hud.ts`, `src/main.ts` and `index.html`.

---

### 41. A calmer start

**Before** (29 December 2026)**:** as soon as you pressed Drive, all the keys of the game stood over the view for 9 seconds: 14 lines, in front of the mountains and the name of the place. Two more messages came with it.

- [x] **Three things only:** `W` `A` `S` `D` to drive, the mouse to look around, `H` for the controls. Small, at the foot of the screen, and gone once you have driven for a moment. If you just stand and look, they stay.
- [x] **One list of keys.** `H` opens the same one as on the start screen, and the game waits. `H`, `Esc`, Close or a click beside it closes it. When the mouse is free, there is a Controls button at the top right as well.
- [x] **The list is shorter:** the 12 keys that you need, each in a few words. The others are under "More keys".
- [x] **Fewer messages:** the one about the mouse is gone (the browser itself says that `Esc` lets it go), and the one about the way, which the yellow board in front of you says. The one about the gears is shorter.
- [x] **The start screen:** one short line under the title. Along the road only Leh, Chang La and Pangong Tso have their height.

**The same as before:** what every key does. The game still tells you about a key when you can use it: `X` when you stop, `E` where you can camp, `K` at a viewpoint, `R` when you are stuck.

**Tested without a browser** (the game's own code)**:**
- Every key and button of the start screen. Then on the way: the first three things come and go, also after standing still for 25 seconds.
- The list: every way to open and close it, that the game stands still meanwhile, and that no other key does anything. Also on foot, and with the logbook, the map and photo mode open.
- How it looks at 1366, 880 and 420 wide, laid over a picture from the game.

**Speed of the picture:** not measured. Nothing new is drawn.

**Files:** new `src/keylist.ts`. Changes in `index.html`, `src/main.ts`, `src/title.ts`, `src/hud.ts`, `src/display.ts` and `src/gears.ts`.

### 42. A 4x4 pickup that looks real

**Before** (29 December 2026)**:** its size and stance were good, but it looked like a toy. The paint was even and pink where it shone, every part was lit as if it stood alone, the tyres were smooth, the lamps were white discs, and there was bright chrome everywhere.

Made after photos of real double-cab trucks. No brand names or logos.

- [x] **Light and shade:** how much of the sky each place on the body sees is worked out once, when the pickup is made. It is dark in the wheel arches, under the body, in the gaps and in the cab, and nothing shines there.
- [x] **Paint:** it mirrors the dark road close by, as real paint does, and has a thin film of dust, more of it low down. The red and the olive are deeper.
- [x] **Wheels:** tyres with separate blocks of rubber and raised letters on the side (their size, no make), dark wheels with a depth, nuts, and brakes behind them. They stand a little flat on the road.
- [x] **Front:** dark lamps with lenses and a strip of light, a mesh grille, a bumper with a metal plate under it, small fog lamps and a tow hook.
- [x] **The rest:** black mirrors, handles and rear bumper instead of chrome and red, an aerial, a crease along the side, better tail lamps, and glass that shows what it mirrors.

**The same as before:** size, shape and stance, how it drives, the other vehicles, the camp. In the driver's view one thing is different: the door mirror is black, not red.

**Tested without a browser:**
- Driven hard from 60 places: all four vehicles do exactly the same as with the old code.
- Looked at in the game's own picture, next to the old one: from all sides, by day, in the evening and at night, in all seven colours, from the driver's seat and in camp. The tyres touch the road to within 2 mm.

**Speed:** the picture was not measured. The pickup has 250,000 triangles (208,000 before), and takes about half a second longer to make when you pick it.

**Files:** new are `src/finish.ts` (how surfaces look) and `src/realparts.ts` (tyres, wheels, lamps). Changes in `src/pickup.ts`, `src/pickupmodel.ts` and `src/ride.ts`.

### 43. A jeep that looks real

The same work as step 42, for the jeep, after photos of the old and new jeeps one meets in Ladakh. No brand names or logos.

- [x] **Light, shade, paint, tyres:** as on the pickup.
- [x] **Front:** round headlamps with a mirror bowl, a bulb and a glass, open grille slots with the radiator behind them, smaller turn lamps, and fog lamps with a depth.
- [x] **Wheels:** plain steel ones with holes, a hub and nuts. The spare is the same, and so are the wheels when you change a tyre.
- [x] **Canvas top:** worn cloth with creases, faded patches, sewn window edges, and straps with buckles.
- [x] **On the roof:** a soft bag, cans with a pressed cross, a tied cloth roll and a shovel with a wooden handle, in calmer colours. The prayer flags blow a little.
- [x] **Small things:** door seams, black handles, a lock, shackles instead of red rings, and a permit sticker on the windscreen.

**The same as before:** size, shape and stance, how it drives, and everything you see from the driver's seat.

**Tested without a browser:**
- Driven hard from 60 places: exactly the same as with the old code.
- Looked at in the game's own picture, next to the old one: from all sides, by day, in the evening and at night, in all seven colours and in camp. The driver's view, by day and at night, is the same.
- Two wheels changed with the real key, front left and rear right: every step works, and the new wheels fit the jack, the hub and the tailgate.

**Speed:** the picture was not measured. The jeep has 332,000 triangles (256,000 before), and takes about half a second longer to make while the game loads.

**Files:** changes in `src/jeep.ts` and `src/jeepbody.ts`.

### 44. A camper van that looks real

The same work as steps 42 and 43, for the van, after photos of the vans on the road to Leh. No brand names or logos.

- [x] **Light, shade, paint, tyres:** as on the pickup and the jeep, with road dust low down and in the corners.
- [x] **Front:** one dark panel with a wire grille, round headlamps with a mirror bowl and a glass, turn lamps at the corners, and a ribbed bumper with fog lamps in it.
- [x] **Wheels:** worn steel ones with a depth, in place of the shiny white ones, and tyres with blocks.
- [x] **Sides and back:** sliding windows in rubber frames, tinted glass, rub strips, an air vent, better handles and a ladder with feet.
- [x] **Windscreen:** the wipers keep two arcs clean in the dust.

**The same as before:** size, shape and stance, how it drives, its night in camp, and the view from the driver's seat (nearly: two small things at the edge of the windscreen look different).

**Tested without a browser:**
- Driven hard from 60 places: exactly the same as with the old code.
- Looked at in the game's own picture, next to the old one: from all sides, by day, at night, in camp, in two of its colours, and from the driver's seat.
- A whole night in camp beside the road, and driving on in the morning.

**Speed:** the picture was not measured. The van has 293,000 triangles (177,000 before), and takes about half a second longer to make while the game loads. Working out the shade is now nearly twice as fast, with the same result to the last digit, so the jeep and the pickup are made a little faster than before.

**Files:** changes in `src/van.ts`, `src/vanmodel.ts` and `src/finish.ts`.

### 45. A motorcycle and rider that look real

The same work for the motorcycle, after photos of the touring bikes one meets in Ladakh. No brand names or logos. These are also steps 3 and 4 of the plan for a better motorcycle (`NEXT.md`, no. 23).

- [x] **The bike:** a new tank, seat and front mudguard, an engine with fins, a chain with links, spoked wheels with block tyres, and a round lamp with a mirror bowl and a glass.
- [x] **Its surfaces:** rubber, metal and plastic are different blacks now, and there is road dust low down.
- [x] **The luggage:** canvas saddlebags on a steel frame, a rolled bag under a net, a small fuel can, and flags that hang like cloth.
- [x] **The rider:** a jacket, trousers, gloves and boots with seams, folds and patches, in place of plain colours.

**The same as before:** size and stance, how it drives and leans, falling and getting back on, and the night in camp.

**Tested without a browser:**
- Driven hard from 60 places: exactly the same as with the old code.
- Looked at in the game's own picture, next to the old one: from all sides, by day, at night, in camp, in two of its colours, over the handlebar, in a bend, thrown off, and lying down with the rider beside it.
- Thrown down on slopes of every steepness: it always comes to rest, and `R` always finds a spot to get back on.
- Fewer gaps in the rider than before (292 of 157,000 looks, 375 before).

**Speed:** the picture was not measured. The motorcycle has 344,000 triangles (134,000 before), and takes about a third of a second longer to make while the game loads. Its smallest parts throw no shadow of their own.

**Files:** new is `src/clothes.ts` (what the rider wears). Changes in `src/bikemodel.ts`, `src/motorcycle.ts`, `src/rider.ts` and `src/parts.ts`.

### 46. Four lamps that each light the road

At night the light of the jeep, the van and the 4x4 seemed to come from one lamp in the middle of the bumper. A real car lights the road from its corners.

- [x] **Two headlamps:** each has its own long pool of light, starting at its own corner. The two run side by side and join further ahead.
- [x] **Two fog lamps:** a wide, low light on the ground close by, out to both sides of the road.
- [x] **In the air:** two beams, one from each headlamp, in place of one.

It is still one real light, because each real light costs speed. The game works out from it what each of the four lamps would bring to every point.

**The same as before:** the motorcycle's single lamp, the lantern in camp and at a wheel change, the head torch, and everything by day. The driver sees the new light on the road, but nothing inside the vehicles has changed.

**Left as it was:** flags, spray and falling snow are still lit by one wide beam from the middle.

**Tested without a browser:**
- Looked at in the game's own picture, next to the old one: all three from above, behind and in front at night. The jeep also at dusk, by day, from the driver's seat, in low quality, in front of a house, and in two mountain bends.
- The four lamps go off when the light is lent to the head torch or the camp lantern, and come back when you get in again.
- The motorcycle's light is the same as before.

**Speed:** not measured.

**Files:** `src/light.ts` (the lamps), `src/ride.ts`, `src/post.ts` (the beams in the air), and the fog lamps' places in `src/jeep.ts`, `src/van.ts` and `src/pickup.ts`.

### 47. Brake lights that glow

**Before:** when you braked, the red glass at the back got a little lighter. At night you could hardly tell it from the tail light.

**Now, on all four vehicles:**
- [x] **The lamp:** a second, strong bulb comes on behind the red glass, as in a real one. Its middle is hot and bright.
- [x] **The glow:** a soft red shine in the air round each lamp, bigger at night than by day.
- [x] **The road:** at night red light falls on the road and on anything else close behind.
- [x] **At once:** it is fully on after a tenth of a second, however softly you brake, and goes out when you let go.

The tail lights at night look as they did, but now they too throw a very faint red light on the road.

**Tested without a browser:**
- The game's own picture next to the old one, for all four vehicles, by day and at night. At sunset and dusk too.
- With the real keys, on the jeep and the motorcycle: on with `S` and with `Space`, off when you let go, off in reverse and off when you get out.
- Those two drive exactly as before (40 minutes of hard driving, the same to the last digit).

**Speed:** not measured.

**Files:** `src/stoplamp.ts` (new), `src/light.ts` (the red light), `src/ride.ts`, and the lamps' places in the four vehicles.

### 48. A real flat tyre, changed with your own hands

**Before:** a flat tyre was a round one sunk into the road, with an egg-shaped bump at its foot. You watched the wheel change from outside, while the tools worked by themselves.

**Now, on the jeep:**
- [x] **The tyre:** its tread lies flat on the ground, and its sides fold and squeeze out at the foot. The cut is there to see. If you drive on, a grey ring is rubbed into its side.
- [x] **Through your own eyes:** hold `E` and you are down beside the wheel, with your own gloved hands at work. The mouse looks about a little.
- [x] **The whole job:** you loosen the nuts with the cross brace, pump the jack, turn the nuts off by hand and keep them in your palm, lift the wheel off, walk round for the spare, roll it back, put it on, let the jeep down and tighten the nuts.
- [x] **The old tyre:** you push plugs into the cut and hang the wheel on the tailgate as the new spare.
- [x] **At night:** a lantern stands beside the wheel. Away from it, or with the wheel in your hands, you have a torch on your head. It is still the one real light of the game.

The job takes about 45 seconds, before it was 24. You hold `E` where strength is needed, and let go to rest. The rest goes on by itself.

**The same as before:** the driver's seat and the inside of the jeep, how it drives with whole tyres and with a flat one, and when a tyre is cut. The van, the 4x4 and the motorcycle have no flat tyres, as before.

**Tested without a browser:**
- The whole job with the real key on all four wheels, looked at in the game's own picture: two by day and two at night.
- Started from the driver's seat: afterwards that view is back as it was, and the jeep drives on.
- Looking about with the mouse, letting go of `E` half way, and the photo mode in the middle of the job. The photo shows the jeep on its jack, without you.
- The flat tyre next to the old one, by day and at golden hour.
- The jeep and the motorcycle drive exactly as before (over an hour of hard driving, the same to the last digit).

**Speed:** not measured.

**Files:** new are `src/slack.ts` (the tyre without air), `src/mechanic.ts` (your eyes, arms and hands) and `src/wheeltools.ts` (the tools). Changes in `src/flat.ts` (the job), `src/jeep.ts`, `src/realparts.ts`, `src/rider.ts`, `src/ride.ts` and `src/main.ts`.

### 49. Better hands for the wheel change

**Before:** the hands that change the wheel were the motorcycle rider's gloves in brown, made to be seen from outside. Close up they were smooth like clay, with a bar across the back. They had only two shapes, a fist and a flat hand, for every tool.

**Now:**
- [x] **Leather work gloves:** light tan, with real fingers and a thumb, seams, creases at the joints and worn places.
- [x] **Every tool has its own grip:** the fingers close round the brace, the jack's lever, the plug tool and each nut. The nuts you took off lie in the hollow of your palm.
- [x] **Flat hands where they are needed:** on the tyre when you roll it, and to hold it still while you plug it.
- [x] **Arms that follow:** the elbow goes with the hand, so that the wrist need not bend so far.

**The same as before:** what you do and how long it takes, the driver's view with the inside of the jeep, and the motorcycle rider with the gloves.

**Tested without a browser:**
- The whole job with the real key on all four wheels, without an error. Looked at in the game's own picture by day and at night.
- How far the wrists bend, all the way through and on every wheel: 76° at most, on the jack's lever at the rear left wheel.
- Started from the driver's seat, with the mouse, letting go of `E` half way, and the photo mode in the middle of the job. Afterwards the jeep drives on.
- The motorcycle's rider next to the old one: every point is in the same place.
- The jeep and the motorcycle drive exactly as before, the same to the last digit.

**Speed:** not measured in the game. The gloves are made in small slices of at most 6.5 ms.

**Files:** new is `src/hands.ts` (the gloves and how they grip). Changes in `src/mechanic.ts` (arms and elbows), `src/flat.ts` (which grip when) and `src/rider.ts`.

### 50. A second road to Pangong, along the Indus

This is step 1 of the plan in `RIVERROAD.md`.

**Before:** the road to Upshi ended at a barrier and a rock slide after 16 km, and you had to come back the same way.

**Now:**
- [x] **The road goes on:** 109 km more on the counter, up the Indus and round to Spangmik. By the river it is 156 km from Leh to the lake, over Chang La it is 138.
- [x] **Its own land:** the river on the right and the mountain on the left. First a narrow gorge, past Chumathang, then the wide high plain at Nyoma, a low pass (Tsaga La, 4,630 m), the plain of Chushul and the lake shore.
- [x] **The two roads meet at Spangmik.** You can arrive at the lake from either side, and drive on along the shore.
- [x] **The way is known everywhere:** the maps, the marker and the distances use the shorter of the two ways.
- [x] **Four new places** with a name on the screen, on the map and in the logbook: Chumathang, Nyoma, Tsaga La and Chushul. The rows of the logbook's list are a little closer together, so that all 18 fit.
- [x] **To look at a place quickly:** `?place=nyoma` in the game's address starts there. It works for every place in the logbook.

**Not there yet:** the hot springs, the villages, the monastery at Nyoma, signs and places to pull over. For now the road has only stones and shrubs beside it. The shape of the road is drawn to fit the game's map, not taken from a GPS track.

**Gone for the new road:** the barrier, the "ROAD CLOSED" board and the fallen rocks behind Upshi, and 52 of the map's 2,086 trees, by the river south of Upshi, where the new valley begins.

**The same as before:** all other land on the map, checked at 322,028 points. It changed only where the new valley lies. Away from it, stones and shrubs stand where they stood, but for a few single ones.

**Tested without a browser:**
- The jeep, the motorcycle and the van drove the new road by themselves, both ways. They never left it and were never put back. The jeep did it at 45 and at 70 km/h.
- The main road and the roads to Upshi and Hemis as well, both ways, without leaving them.
- Over both joints with the real keys, both ways: the hardest jolt is 0.02 m/s. You arrive at the lake from both sides.
- Nothing solid stands on the road, and nothing stands in the river.
- Looked at in the game's own picture by day, at dusk and at night: the gorge, the plain, the pass, the shore and both joints.

**Seen on the way, not new:** on the way down from the New Year party, the test's own driver leaves the trail once or twice. It does the same in the old code, at the same places.

**Speed:** loading takes about 2 s longer in the test tool (19.7 s instead of 17.5, average of four runs each). Pictures per second in the game were not measured.

**Files:** new is `src/riverland.ts` (the valley). The road is in `src/layout.ts` (`upTheIndus`), and how roads meet at both ends in `src/roads.ts` and `src/cutting.ts`. Changes in `src/terrain.ts`, `src/props.ts`, `src/upshi.ts`, `src/road.ts`, `src/tracks.ts`, `src/trip.ts`, `src/main.ts`, `src/logbook.ts`, `src/hud.ts`, `src/bigmap.ts`, `src/water.ts` and `index.html`.

### 51. Real tents at the lake

**Before:** the 21 tents at Spangmik were plain coloured boxes with a pointed top, and half balls.

**Now:** a camp like the real ones on the shore of Pangong, 25 tents in all:
- [x] **17 cottage tents in rows, facing the lake:** a canvas room under a white outer roof on steel bows, with a porch in front. The cloth has folds, seams and a little dust, and the sun shines through it.
- [x] **Each on a stone terrace with steps,** as the ground slopes there. Ropes and pegs hold the roof.
- [x] **You can go in:** about half of them are open, with a bed, a rug and a trunk inside. Two chairs and a small table with a jug and cups stand on the porches. The other tents are zipped shut.
- [x] **A dining tent** with three long tables, and the cook's white round tent.
- [x] **6 small coloured dome tents** beside them, with the same shape as your own tent.
- [x] **Coloured flags** on bamboo poles along the road.
- [x] **At night** most tents glow warm from inside, and a lantern hangs over the porch.

**The same as before:** your own tent, the road, the lake, the mountains, the trail to the New Year party and all other lights at night.

**What is not real:** no one camp was copied. The tents follow photos and descriptions of the camps there, and their number and places are ours.

**Tested without a browser:**
- On foot up to every cottage tent and the dining tent, in and out of the open ones: never inside a wall, never under the ground, and every step can be climbed.
- The jeep and the motorcycle can't drive onto a terrace.
- The jeep drove the last part of the road by itself from both sides, and spent a night in camp by the lake, without an error.
- The rest of the map next to the old one: windows, lamps and your own tent are the same.
- Looked at in the game's own picture by day, at sunset and at night, and on Low graphics by day and at night.

**Speed:** not measured. There are 3% more triangles on High graphics and 2% more on Low, and 6 more things to draw.

**Files:** new is `src/lakecamp.ts` (the whole camp). Changes in `src/props.ts` (the old tents are gone) and `src/camp.ts` (your tent's shape can be made in other colours).

---

### 56. No more sliding, and brakes that stop it straight

**Before:** a key turns the wheel all the way, and at speed that was more than the tyres could hold: they let go, the tail came round, and the vehicle slid on into a wall or off the road. `Space` locked the rear wheels, so braking with it threw the vehicle round as well.

**Now, for all four vehicles:**
- [x] **Steering:** a key never asks for more than the ground holds at that speed. A tap turns the wheel a little, holding it turns it all the way, and it comes back quickly when you let go.
- [x] **In a bend you are too fast for:** keep the key held, and the vehicle takes the engine off and brakes a little by itself until the bend is made. Let go of the key, and the engine pulls again.
- [x] **Tyres:** they no longer let go past their best point. In a bend, holding the line comes first, and the brakes and the engine get the rest.
- [x] **`Space`** is now a full brake on all four wheels. It stops in a straight line, and does not go on into reverse as `S` does.
- [x] **No tipping over** from a bend alone.
- [x] **The motorcycle** goes over into a bend and comes up again sooner.
- [x] The ratchet of the handbrake is heard only when you hold `Space` standing still.

**The same as before:** how fast they pull away, their top speed and their gears. Gravel, snow and water still make the bends wider and the way to a stop longer. A flat tyre still pulls to its side.

**Tested without a browser:** a driver with keys only, 18.5 km of the game's own roads, before and after.

| Crashes in 18.5 km | Jeep | Pickup | Van | Motorcycle (and falls) |
|---|---|---|---|---|
| Careful, brakes with `S` | 19 → 1 | 10 → 5 | 9 → 4 | 4 → 3 (1 → 0) |
| Careful, brakes with `Space` | 49 → 1 | 33 → 5 | 22 → 4 | 18 → 3 (9 → 0) |
| Never lets go of `W`, gear 3 | 56 → 6 | 32 → 8 | 23 → 6 | 30 → 4 (29 → 1) |
| Never lets go of `W`, all gears | 74 → 11 | 68 → 11 | 46 → 5 | 31 → 6 (24 → 2) |

- **Sliding:** 2 to 32% of the time before, never more than 1.4% now.
- **Average speed:** cars as before, 35 to 41 km/h (at most 4 km/h less, with all gears). The motorcycle averages 2 to 4 km/h less, because it now slows down for the bends it used to fall in.
- **Braking with `Space` from 50 km/h:** 13 m and straight. Before, 28 to 31 m and sideways.
- Also run again: climbing and parking on slopes, the stream, floating, falls, flat tyres, and coming to a stop at the lake.

**Speed:** not measured. It is a few sums more for each step of the physics.

**Files:** `src/vehicle.ts`, `src/balance.ts`, `src/sound.ts` and `index.html`.

---

### 57. The lower gear on `E`

`Z` was hard to reach while driving, so the lower gear is now right beside the higher one. What was on `E` moved to `F`.

| Key | Before | Now |
|---|---|---|
| `Q` | One gear up | The same |
| `E` | Camp, change the wheel, open a gift | One gear down |
| `F` | Flat tyres off and on | Camp, change the wheel, open a gift |
| `Y` | – | Flat tyres off and on |
| `Z` | One gear down | – |

- [x] The words on the screen, the list of keys (`H`) and the notes say the new keys. (Older steps in this file keep the keys they had then.)
- [x] In photo mode, `E` and `Q` still fly up and down.

**Tested without a browser:** with the real keys: the gears, a night in camp and a gift in all four vehicles, and in the jeep the wheel change and the switch for flat tyres.

**Speed:** not measured. Nothing more is drawn or worked out.

**Files:** `src/gears.ts`, `src/main.ts`, `src/camp.ts`, `src/flat.ts`, `src/midnight.ts` and `index.html`.

### 58. No more stumbling, above all on a phone

The game lagged, already while the camera swings from the start screen to the vehicle, and on a phone it could hardly be played.

| What was wrong | What is done now |
|---|---|
| The card's driver finishes a shader only when something is first drawn with it, and the picture waited for that | Everything is drawn once into a single pixel behind the loading screen (`Ahead`), and all that stands within 900 m is sent to the card there too |
| The lake's mirror needed a shader of its own for about every material | The mirror cuts off what is under water with its lens, so it uses the same ones: about 105 programs, not 200 |
| A phone drew villages, road and flags with all their triangles, however far off | Lighter versions from where the difference is under half a pixel (`src/lighter.ts`), and long things cut into stretches, so what is out of view isn't drawn |
| The size of the picture was found out while you played, and pictures came unevenly | It is measured behind the loading screen. Then it is a steady 60 a second or, where that is too much, a steady 30. The picture only gets smaller when it is the graphics card that is late |
| The sound was set up at the first tap | It is set up while loading |

**Measured** (the built game in Chrome on a busy M5 laptop, the old and the new one in turn; "phone" is a phone's settings with the processor slowed down four times):

| | Before | Now |
|---|---|---|
| Phone: longest wait for a picture in the camera's swing | 720 ms | 41 ms |
| Phone: pictures later than 25 ms in the swing | 20 of 33 | 1 of 148 |
| Desktop: longest wait in the swing | 390 ms | 19 ms |
| Phone at km 14: triangles | 1,174,000 | 815,000 |
| Phone at km 14: time for a picture | 12.1 ms | 9.8 ms |
| Desktop at km 14: time for a picture | 32.1 ms | 30.3 ms |
| iPhone 17 simulator, start screen | 36 a second, size 0.9 | 59 a second, size 1.8 |

- [x] The pictures are the same as before, by day, at night and at the lake, but for single dots at the edges of leaves.
- [ ] A drive on a real phone. None was tried.

**What it costs:** on that busy laptop loading took 24.3 s and not 20.6 (phone), and 8.3 s and not 5.4 (desktop): more is made ready before the start. On a calm one, before the last changes, it was about the same as the old one.

**See it yourself:** `?speed=1` shows the pictures a second, the size, and what was measured.

**Files:** `src/lighter.ts`, `src/rehearse.ts`, `src/quality.ts`, `src/water.ts`, `src/road.ts`, `src/kit.ts`, `src/terrain.ts`, `src/parts.ts`, `src/sound.ts`, `src/title.ts` and `src/main.ts`.

---

### 59. Mountains that are real close up, a better picture on phones, and less lag

The mountains looked edgy, most of all when you drove or walked on them; a phone's picture was much poorer than a laptop's; and the game still lagged now and then.

| What was wrong | What is done now |
|---|---|
| The ground was flat triangles of 8 m; the gullies were only painted on | The same gullies are cut into the land itself, every 4 m, when the site is built (`src/carving.ts`). Near the camera it is drawn with a point every 2 m and 4 m, and melts into the coarse land further off, so nothing pops (`src/closeup.ts`). Wheels and feet go over the same ground |
| The crests were zigzags | They are softened before the gullies are cut |
| The stones on the slopes were drawn by chance, and looked like a cartoon | Real scree, scanned (Poly Haven, CC0) |
| The halls at Hemis were worked out while you drove past, from 700 m off: 3.9 MB thrown away for every picture | A worker does it beside the game (`src/hallwork.ts`). The halls are the same, number for number |
| Every signboard was eight draws, every wheel six, and what only throws a shadow was sent to the picture too | One draw for a signboard, one for all the wheels' tyres, and so on: about 100 draws fewer |
| A phone had half the leaves, stones and bushes, and no shadows of trees | Nearly as many as a laptop, and the trees' shadows |

**Measured** (the built game in Chrome on an M5 laptop; "phone" is a phone's settings with the processor slowed down four times; 14 s along the road at 90 km/h):

| | Before | Now |
|---|---|---|
| Phone: the processor's time for a picture, half of them / the slowest 1% / the worst | 8.2 / 15.8 / 29.2 ms | 5.3 / 8.4 / 9.6 ms |
| Phone: pictures later than 25 ms | 2 | 0 |
| Desktop: the slowest 1% / the worst | 14.1 / 255.8 ms | 3.7 / 5.9 ms |
| Desktop: the graphics card's time, same size of picture | 14.8 ms | 14.8 ms |
| Loading, phone | 3.0 to 3.4 s | 3.0 to 3.3 s |

- [x] The ground that is drawn is the one that is driven on (0.0 cm apart at 2,525 places), and nothing pops on a straight way over a mountainside.
- [x] All nine summits can still be climbed: the steepest bit of the gentlest way up is at most 2 points steeper.
- [ ] A drive on a real phone. None was tried.

**What it costs:** a phone loads 0.9 MB more the first time, a laptop 1.4 MB.

**After:** Filip Strugar's CDLOD (github.com/fstrugar/CDLOD) for the ground that melts into the coarser one, and Rune Skovbo Johansen's erosion filter (blog.runevision.com) for the gullies. The ideas, not their code.

**Files:** `src/carving.ts`, `src/closeup.ts`, `src/hallmake.ts` and `src/hallwork.ts` are new; `src/terrain.ts`, `src/relief.ts`, `src/landfile.ts`, `src/cover.ts`, `src/halls.ts`, `src/hallbake.ts`, `src/parts.ts`, `src/wheelset.ts`, `src/kit.ts`, `src/props.ts`, `src/flora.ts` and `src/main.ts`.

---

### 60. Real rock on the mountains, and real ground under your feet

From afar the slopes still looked like smooth dunes, and standing on them the stones were too big and too soft.

| What was wrong | What is done now |
|---|---|
| A photograph of 2 m of scree was stretched over 23 m | Photographs of whole slopes from the air, at about their true size, with the small stones at 3.3 m close by (`src/relief.ts`, `src/rock.ts`) |
| It was laid from above, and smeared on steep faces | On steep faces it is laid from the side. Where both meet, the higher stone shows, not half of each |
| No rock stuck out of the slopes | About 14,000 scanned crags on the steep ribs, and blocks below them, each in three steps of detail (`src/rocks.ts`). They stop wheels and feet |
| Boulders and cairns were smooth lumps, pebbles flat grey chips | The boulders and cairns are scans too; the pebbles have the ground's own colour and a grain |

- [x] Phone and laptop have the same crags: people who drive together meet the same ones.
- [x] All nine summits can still be reached with the rocks in the way. For seven the way is as steep as before, for two it is 2 and 3 points steeper.
- [x] The ground that is drawn is the one that is driven on (0.0 cm apart), nothing pops, and the jeep stops at a rock.
- [x] No crag or block stands on the rounded tops of the lower hills (`src/knolls.ts`): there is room to drive over and park.
- [x] Of about 21,600 crags and blocks (counted before the lower tops were cleared), 16 showed a bit of their open edge, 1 m at the most.
- [ ] As fast as step 59. It is not: on an M5 laptop a picture took 1 to 5% longer on a phone's settings and about 4% on the laptop's. Drawn without a graphics card, with a phone's settings, it was 7% by the road and 13% on the slopes; reading the photographs less far off changed that by no more than 2%. To be measured again on the laptop and a phone.
- [ ] A drive on a real phone. None was tried.

**What it costs:** a phone loads about 1.1 MB more the first time, a laptop 2.1 MB, and the laptop starts about 0.7 s later.

**After:** Inigo Quilez's biplanar mapping (iquilezles.org/articles/biplanar) for the steep faces; the scans were made light with meshoptimizer. Scans and photographs: Poly Haven, CC0 (`LICENSES/poly-haven.txt`).

**Files:** `src/rocks.ts` is new; `src/rock.ts`, `src/relief.ts`, `src/terrain.ts`, `src/scatter.ts`, `src/hidden.ts`, `src/props.ts`, `src/cover.ts` and `src/main.ts`.

---

## Part 4: bigger

### 17. Faster loading

**Now:** the game's files are small (about 0.7 MB to download). The wait is the computer making the land on every visit.

**Where the time goes** (jeep, low setting, in the test tool on a busy laptop, 18.1 s in all; a real browser adds the graphics card's part): the mountains 10.3 s, villages, stones and the vehicle 4.7 s, the road's line 2.0 s, the road and the water 0.7 s, the rest 0.4 s.

- [x] Find what takes the longest.
- [x] The same land with less work: 26.6 s before, 18.1 s now (high setting 29.1 and 21.4). Every hill, stone, house and wall is exactly where it was.
- [x] Show a view while waiting (step 35).
- [ ] Make the finished land once, when the game is built, and send it as a file (heights about 0.9 MB).
- [ ] Keep the finished land on the device, so the second visit is quicker still.
- [x] Build the land far from Leh after the first picture, a little at a time: about 2 s less (low setting 14.7 s before and 12.7 now, high 16.0 and 13.4, on the same laptop when it was less busy). At the start only the pieces in view are made (17 of 170 on the start screen); the rest follow in the next few seconds, 8 ms a picture on the start screen and 2 ms on the road. A piece that comes into view sooner is made at once.

**Not worth it alone:** making the party, the tents at the lake and Hemis later. Together they take about 1 s, and each would cost a jerk on the way.

**Tested without a browser:** `sameworld.ts` compares a sum of every shape, place and wall of the old code and the new; `loadtime.ts` times the steps, three runs each in turn, the quickest counts; `lazyland.ts` jumps all over the map right after the start and looks for a missing piece of land in every picture and in the lake's mirror.

**Files:** `src/polyline.ts`, `src/layout.ts`, `src/country.ts`, `src/terrain.ts`, `src/erode.ts`, `src/riverland.ts`, `src/pangong.ts`, `src/party.ts`, `src/kit.ts`

### 18. Gamepad and phone controls

**Now:** keyboard only.

- [ ] Gamepad, with smooth steering and throttle.
- [ ] On-screen controls for phones, and a check of the speed on a real phone.

### 19. Khardung La and Nubra

- [x] The climb to Khardung La (step 25).
- [ ] The Diskit Buddha, the sand dunes at Hunder, and Turtuk.
- [ ] Load each region as you come near it.

The road data is already in `docs/reference/routes`.

---

## How we do each step

1. I set the step to "Doing" and take pictures of how it looks now.
2. I make the change, then check it in this laptop's Chrome from the driving camera, by day, at sunset and at night.
3. I measure the speed in the four places from step 1. It must not get slower than it was before the step.
4. I show you before and after pictures.
5. You say if it's good. Then I set it to "Done", update `GAME.md`, and commit and push only if you ask.
