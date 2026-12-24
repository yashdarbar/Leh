# Jullay Road: what to improve

The working list. We take **one step at a time**, from the top. A step is finished only when its "Done when" is true and you have seen it.

The scenery is the point of this game, so the steps that make the views better come first. `GAME.md` stays the design of the whole game; this file is only the order of work.

**Where this comes from:** a full-HD drive from Leh to the lake on this laptop (Intel UHD graphics, daytime, December 2026), plus a look through the code.

## The list

| # | Step | Size | Status |
|---|---|---|---|
| | **Part 1: the picture** | | |
| 1 | Sharper picture, at a good speed | Large | Doing |
| 2 | Small bugs | Small | To do |
| 3 | Valley floors | Large | To do |
| 4 | The road | Medium | To do |
| 5 | Camera that shows the mountains | Small | To do |
| 6 | Snow and flags at Chang La | Medium | To do |
| | **Part 2: a living place** | | |
| 7 | Sound | Large | Doing (the jeep is done, the places are not) |
| 8 | A sun that moves by itself | Medium | To do |
| 9 | Wind and weather | Medium | To do |
| 10 | Life on the road | Large | To do |
| 11 | Better dust, fields and trees | Medium | To do |
| | **Part 3: things to do** | | |
| 12 | Photo mode | Medium | To do |
| 13 | Viewpoints, arriving at Pangong, and a logbook | Medium | To do |
| 14 | Saving the trip | Small | To do |
| 15 | Camping | Large | To do |
| 16 | Flat tyres, overheating and fuel | Large | To do |
| | **Part 4: bigger** | | |
| 17 | Faster loading | Medium | To do |
| 18 | Gamepad and phone controls | Medium | To do |
| 19 | Khardung La and Nubra | Very large | To do |

Status is one of: To do, Doing, Done.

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

**Do:**
- [ ] Add a cheap edge-smoothing pass for the low setting.
- [ ] Measure what each full-screen effect costs (haze, glow, finish). This has not been measured yet, and by the lake it is the likely main cost.
- [ ] Draw far houses, trees and ground with less detail. Near villages, props cost about 7 ms a frame and the terrain about 7 ms.
- [ ] Join more objects into single draws. There are about 200–500 separate draws now.
- [ ] Use the time saved to draw at three-quarter size or more, with a sharper stretch to full screen.

**Done when:** the game holds at least three-quarter size at 40 fps or more in all four places above, and no stair-steps show on the ridges at a normal look.

**Why first:** nearly every later step adds more to draw. The room has to be made before it is spent.

**Files:** `src/quality.ts`, `src/post.ts`, `src/props.ts`, `src/terrain.ts`, `src/flora.ts`

### 2. Small bugs

- [ ] **Grass grows through the road** (seen near Shey and on the dirt at Chang La). Likely cause: the map that says where grass grows is made of 8 m squares, so it spills over the road's edge, and the grass itself never checks for the road. `src/cover.ts`, `src/terrain.ts`
- [ ] **Pale strip with a saw-toothed edge beside the road**, where the ground is grey (near Shey, and by the lake). Likely cause: the road's shoulder uses the plain ground colour, while the ground itself gets rock and scree colours on top. `src/road.ts`, `src/rock.ts`
- [ ] **Chang La has two heights:** 5,300 m on the banner, 5,360 m on the signboard and start page. The banner comes from the map data; the other two are typed in. Use 5,360 m everywhere. `src/layout.ts`
- [ ] **"Spangmik" is cut off** on the small map. The label is always drawn to the right of its dot, even at the edge. `src/hud.ts`
- [ ] **Dust glows orange in the shade at sunset** (seen near Shey). The puffs take the sunset colour even where the sun doesn't reach. `src/jeep.ts`
- [ ] **Look at the parts not checked yet:** the last stretch to Spangmik (about 15 km on the game's counter), the whole road at sunset and at night, and the high setting. Add anything found to this list.

**Done when:** all of these are gone in a drive from Leh to Spangmik.

### 3. Valley floors

**Now:** the mountains are detailed, but the ground in front of them is wide, flat, empty beige. It fills about half the screen for most of the road. This is the weakest part of the picture.

**Do:**
- [ ] Gravel fans spreading out from the side valleys.
- [ ] Dry stream beds winding across the floor, with paler stones in them.
- [ ] Boulders and loose stones, thicker near the slopes.
- [ ] Low scrub in clumps.
- [ ] Jeep tracks and footpaths leading off the road.
- [ ] Colour that changes over the ground: sand, grey gravel, rust, damp dark patches near water.
- [ ] Small rises and dips, so the floor isn't a flat sheet.

**Done when:** a picture taken anywhere on the road has something to look at in its lower half, and the speed from step 1 still holds.

**Files:** `src/terrain.ts`, `src/rock.ts`, `src/cover.ts`, `src/relief.ts`

### 4. The road

**Now:** blurry, soft edges; the same dark brown all the way; faint centre dashes.

**Do:**
- [ ] A sharper tar surface with visible grain and cracks.
- [ ] Broken, crumbling edges with gravel spilling over.
- [ ] Clear centre dashes and edge lines, worn away in places.
- [ ] Repair patches, potholes and tyre-darkened tracks.
- [ ] A look for each stretch: good tar by the Indus, broken tar on the climb, dirt and meltwater at the pass, fresh tar by the lake.

**Done when:** the road looks sharp from the chase camera and the driver's seat, and you can tell which part of the trip you are on from the road alone.

**Files:** `src/road.ts`, `src/layout.ts`

### 5. Camera that shows the mountains

**Now:** the chase camera looks down at the jeep, so the ground gets more of the screen than the mountains.

**Do:**
- [ ] Lower the camera a little and aim it toward the horizon, with the jeep in the lower third.
- [ ] Tilt up gently when a big view opens (the pass, first sight of the lake, the monasteries).
- [ ] Widen the view a little with speed.
- [ ] Keep the road ahead easy to see on hairpins and crests.

**Done when:** mountains and sky fill more than half the screen on the open road, and the hairpins are still easy to drive.

**Files:** `src/camera.ts`

### 6. Snow and flags at Chang La

**Now:** bare sand at 5,360 m. The snow line in the game sits at about 5,700 m, well above the pass.

**Do:**
- [ ] Bring snow down around the pass: drifts on shady slopes, banks along the road, dirty slush at the edges.
- [ ] Wet tar and small meltwater streams across the road.
- [ ] Many more prayer flags, strung over the road and heaped round the shrine.
- [ ] Snow blowing across the road.
- [ ] A tea stall and parked bikes at the top.

**Done when:** you know you are on a high pass without reading the sign.

**Files:** `src/rock.ts`, `src/terrain.ts`, `src/props.ts`, `src/road.ts`

---

## Part 2: a living place

### 7. Sound

**Now:** the jeep has all its sounds (`src/jeepsound.ts`). The places are still silent.

**Do:**
- [x] Engine that follows the revs and the load, with gear changes.
- [x] Tyres: a hum on tar, a crunch on gravel, a splash in water, a squeal in a slide.
- [x] Wind that grows with height and speed.
- [ ] Places: flags flapping at the pass, the Indus, small waves at Pangong, monastery bells and horns, birds and dogs in villages.
- [x] Bumps and crashes.
- [x] A mute key (`M`) and a volume setting (`-` and `+`).
- [ ] Maybe later: quiet music when a big view opens.

**Done when:** with your eyes closed you can tell tar from gravel, and the valley from the pass.

**The jeep's sounds are made in code:** nothing to download and no licences. The places can go the same way, or use free recordings (more real, but each needs its licence checked and credited).

### 8. A sun that moves by itself

**Now:** the time of day changes only when you press `N`.

**Do:**
- [ ] A slow clock. Leaving Leh in the afternoon should bring you to the lake around sunset.
- [ ] Keep `N` for jumping ahead, and add a way to stop the clock.
- [ ] Add sunrise and morning; the day now runs only from afternoon to night.

**Done when:** you can drive the whole road without touching a key and reach Pangong at sunset, with no jumps in the light and no drop in speed.

**Files:** `src/daytime.ts`, `src/light.ts`, `src/sunshade.ts`

### 9. Wind and weather

- [ ] Cloud shadows sliding over the slopes.
- [ ] Gusts that move flags, trees, grass and dust together.
- [ ] Light snow on the passes.
- [ ] Now and then a grey, windy day, with the far ranges fading out.

**Done when:** two drives on the same road don't look the same.

### 10. Life on the road

**Now:** no traffic, people or animals. Only the jeep, the water, the clouds, the flags and the trees move.

- [ ] Painted trucks and army convoys, which keep to their side and slow down for you.
- [ ] Bikers who wave as they pass.
- [ ] Yaks, goats and wild asses (kiang) on the valley floors; a herd crossing the road.
- [ ] People in the villages and at the pass.
- [ ] Birds over the lake and the cliffs.
- [ ] A horn key.

**Done when:** you meet something every minute or so, and nothing drives through you.

### 11. Better dust, fields and trees

- [ ] **Dust:** it looks like separate round balls now. Make it a soft, ragged cloud that hangs behind the jeep and drifts with the wind. `src/jeep.ts`
- [ ] **Fields and trees:** too bright a green, and toy-like up close. Calmer colours, more kinds of tree and more variation between fields. `src/flora.ts`, `src/fields.ts`

---

## Part 3: things to do

### 12. Photo mode

- [ ] Stop the game and fly the camera freely.
- [ ] A slider for the time of day.
- [ ] Zoom, blurred background, and a frame with the place and height.
- [ ] Save the picture at full sharpness, on this device.

**Done when:** you can take a picture you would want to use as wallpaper.

### 13. Viewpoints, arriving at Pangong, and a logbook

**Now:** nothing happens when you reach the lake. The road just ends.

- [ ] Pull-over spots at the best views, with a small sign.
- [ ] An arrival moment at Spangmik: the camera opens out over the lake, with a short summary of the trip.
- [ ] A logbook page for each landmark, filled with the photo you took there. (Needs step 12.)

### 14. Saving the trip

**Now:** only the jeep's paint is remembered.

- [ ] Remember where you are, the time of day, the logbook and the settings.
- [ ] "Carry on" or "start from Leh" on the start page, and a way to start from any place already reached.

### 15. Camping

- [ ] Stop anywhere flat, pitch the tent, light the stove.
- [ ] The night goes by as a short time-lapse under the Milky Way.
- [ ] Waking up saves the trip. (Needs steps 8 and 14.)

### 16. Flat tyres, overheating and fuel

- [ ] A flat tyre on sharp stones: stop, jack up, change the wheel by hand.
- [ ] Overheating on long climbs: stop, open the bonnet, top up the water.
- [ ] Fuel, with a can on the roof and pumps in a few towns.
- [ ] A switch to turn all of it off, for people who only want the views.

**Needs a choice:** does a breakdown cost only time, or parts and money too?

---

## Part 4: bigger

### 17. Faster loading

**Now:** about 10 seconds before you can drive. The land is built fresh on every visit, which is likely most of it, but this has not been timed.

- [ ] Find what takes the longest.
- [ ] Keep the finished land on the device, so only the first visit is slow.
- [ ] Show a view while waiting. (There is only a line of text now.)

### 18. Gamepad and phone controls

**Now:** keyboard only.

- [ ] Gamepad, with smooth steering and throttle.
- [ ] On-screen controls for phones, and a check of the speed on a real phone.

### 19. Khardung La and Nubra

- [ ] The switchback climb to Khardung La.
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
