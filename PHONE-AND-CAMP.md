# Haven: phones, jumping to places, sitting, camp life and flat tyres

The plan for your list of 31 December 2026. We build **one step at a time**, with one commit each, and stop after each one so you can look at it. Steps 1 to 7 are built and wait for your look.

## The steps

| Step | What | Size | Status |
|---|---|---|---|
| 1 | A sharp picture on phones | Small | Built (waiting for your look) |
| 2 | Phone controls: driving | Medium | Built (waiting for your look) |
| 3 | Phone controls: everything else | Medium | Built (waiting for your look) |
| 4 | "Go there": jump to any place | Medium | Built (waiting for your look) |
| 5 | Sit down when you are on foot | Small | Built (waiting for your look) |
| 6 | Camp: walk about, sit on the stool, light the fire | Large | Built (waiting for your look) |
| 7 | Flat tyres for the pickup | Medium | Built (waiting for your look) |
| 8 | Flat tyres for the van | Medium | To do |

**Status** is one of: To do, Doing, Built (waiting for your look), Done, Later.

**Why this order:** the phone comes first because a blurry game without controls can't be played there at all. Step 5 comes before step 6 because the camp uses the same sitting. The pickup comes before the van because it already carries a spare wheel. You can change the order, but 2 has to come before 3, 5 before 6, and 7 before 8.

## What stays as it is

- The driving, the land, the water, the light and the inside of the jeep.
- The picture and the keys on a computer. The phone parts show only on a phone or tablet.
- The start screen and the vehicle picking, as they are on `main`.

---

## Step 1: a sharp picture on phones

**Before:** the game treated every phone as a weak computer and drew a small picture, which was then stretched. A phone with a screen of 2400 × 1080 dots got a picture of about 640 × 288. That is one dot for every fourteen on the screen, so it looked blurry.

- [x] Build the final picture with up to twice as many dots each way on phones.
- [x] Still draw each single frame small, and let the game put the fine detail together over several frames. It does this on computers already.
- [x] Let it go down by itself when a phone is too slow, and up again when there is room.
- [x] Look at what else is cut on phones (shadows, rock detail, fewer plants) and give back what costs little. (Tried: finer stones and finer shadows cost time in every picture and made no difference I could see, so I left them as they were.)
- [x] Sharp letters and icons on the small screen.
- [x] A hidden speed display (`?speed=1`), so you can tell me the frames per second on your phone.

**Good to know:** I can't see your phone from here. I can work out the sizes and test that nothing breaks, but only you can say if it looks sharp and runs well. You can open the game from this computer on your phone over your own Wi-Fi, so nothing has to go online for that.

**What you get now:** the same phone gets a finished picture of 1830 × 824 dots, about eight times as many as before.

**A risk:** phones have less memory and load more slowly than a computer. If the game closes itself or loads too long, that becomes the next thing to fix.

**Done when:** you say it is clear on your phone, and it keeps a steady 30 pictures a second or more.

## Step 2: phone controls for driving

**Before:** you could turn the view with a finger, but you couldn't drive.

- [x] Left thumb: steering, softer or harder as you move the thumb.
- [x] Right thumb: go, and brake or reverse.
- [x] Small buttons: change the view, lower and higher gear, back on the road, horn.
- [x] Drag anywhere else to look around.
- [x] Two fingers at once must work, so you can steer and brake together.
- [x] Keep clear of the notch and the rounded corners. The speed and the little map move to make room.
- [x] Held upright, the game asks you to turn the phone sideways.
- [x] The start screen has two buttons on a phone, from the first moment on: **Turn sideways** and **Full screen** (`src/sideways.ts`). Where the phone lets a page do it, a tap does it. Where not, a few words say how to do it by hand. What is done gets a tick, and when both are done they go away. They are never on a computer.
- [x] Sound in every phone browser (`src/sound.ts`). Before, the game had one way to make its sound, and browsers allow that way only on `https`; without it the game was silent and said nothing. Now there is a second way that also works on `http`. On an iPhone the silent switch no longer silences the game (it stops your own music while you play).
- [x] Loud enough for a phone's small speaker. Such a speaker plays almost nothing below 500 Hz, and most of an engine is below that: an idling jeep came out at about -45 dB. On phones the higher part is now louder, which makes it about -25 dB. A computer sounds as before. (Changed on 2 January 2027: this made gravel a loud, sharp hiss. Now each sound is brought up in its own way: see "The jeep's sound" in `GAME.md`.)
- [x] Fullscreen where the phone allows it. Android phones get it when you tap Start, and the game asks to be held sideways. An iPhone's browser allows it only for videos. There you use Share → Add to Home Screen and open Haven from that icon.

**Tested:** made-up fingers on the game's own code: 44 checks with each of the four vehicles, then the whole road from Leh to Pangong with the jeep, by touch only. It arrived, and was never more than 3.5 m from the middle of the road. The keys, the tent and the start screen on a computer passed their tests as before.

**Not in this step:** some hints still show a key ("Pitch the tent here F"). Getting out, walking, the tent, photos and the wheel change come with step 3.

**Done when:** you can drive from Leh to Pangong on a phone, with no keyboard.

### How to look at it (steps 1 and 2)

1. The phone and this computer must be on the same Wi-Fi.
2. On this computer, in the project folder: `npx vite --host`. It prints a few addresses. Take the one that begins with `http://192.168.`
   - `node ../light-tools/phone.mjs` gives an `https` address, as the real site has. The phone warns you once, because this computer made its own certificate.
3. Open that address on the phone, with `?speed=1` at its end. A small box under the map then shows the pictures a second, and what became of the sound.
4. Pick a vehicle, start, and hold the phone sideways.

**If you hear nothing:** turn up the phone's media volume while the game is open, then read the `sound:` line in that box. `running` means that the game plays and the phone keeps it quiet. Anything else is the game's fault: send me that line.

**Please tell me:** is the picture clear, what does the box say (a photo of it is enough), are the buttons where your thumbs are, and is the steering too soft or too sharp?

## Step 3: phone controls for everything else

**Before:** getting out, the tent, the photo, the map and the flat tyre were all on keys.

- [x] The hints on the screen become buttons. "Get out · X" is then something you tap. Hold your finger on it where you have to hold `F`.
- [x] On foot: left thumb walks, right thumb looks, and a button to run.
- [x] A menu button for the map, photo, logbook, vehicle, time of day, sound and settings.
- [x] The map, the logbook and the photo screen in a size for fingers.
- [x] The flat tyre from start to end by touch.
- [x] No text on a phone says "press K" when there is no K.

**How it works now:**

- **Hints:** a hint is a button with a gold edge at the foot of the screen. Tap it, or keep your finger on it when it says "Hold".
- **On foot:** the left pad walks, faster the further you push it. The right thumb looks round. Run stays on until you tap it again. The wheel button takes you back to what you drive.
- **Menu:** the button with three lines, beside the little map. It has the map, a photo, the logbook, get out, the tent, the vehicles, the time of day, stop the sun, the colour, flat tyres, clear air at Pangong, and the sound.
- **Photo:** the pad flies the camera and the two arrows take it up and down. One finger looks, two fingers zoom, and a tap picks what is sharp. "Hide the panel" clears the screen, and a tap brings it back.

**Tested:** made-up fingers on the game's own code: 80 checks with each of the four vehicles, and 4 more for the jeep's whole wheel change. The driving by touch, and the keys, the tent and the vehicle menu on a computer, passed their tests as before. I laid the screens out for four sizes of phone and a tablet and looked at each one. They are in `../light-tools/pictures/phone/`.

**Not tested:** a real phone, and turning a page of the logbook by touch.

**How to look at it:** the same way as steps 1 and 2, above. Get out and walk, pitch the tent and sleep, take a photo, set a marker on the map. A flat tyre comes by itself after some driving with the jeep.

**Done when:** everything in the game can be done by touch.

## Step 4: "Go there"

**Now:** the big map (`G`) lists the places, viewpoints and summits, and puts a marker on the one you pick. You still have to drive there.

- [x] A **Go there** button on the map, next to the name you picked.
- [x] A clear button on the screen that opens the map, so new players find it without knowing the key.
- [x] A short fade to dark, then you stand on the road at that place, facing the right way, with the same vehicle and time of day.
- [x] Your own marker works too: you come to the nearest point on the road.
- [x] A summit puts you on the road at its foot. The climb stays yours.
- [x] Not while the tent stands, the wheel is off, or you are on foot. The button then says why.

**My proposal for the counting:** the kilometres you skip are not counted. A place you jump to is not ticked as reached in the logbook, and the "Jullay, Pangong!" card comes only when you drive there. Otherwise one click would fill the logbook.

**How it works now**

- **Open the map:** `G`, the new **Map** button at the top right, or a click on the little map. On a phone, tap the little map (it says "Map" now) or use the menu.
- **Go:** pick a name and press **Go there**, or press `Enter`. It fades to dark, and one to two seconds later you stand on the road at that place, facing away from Leh. The vehicle, its colour, the time of day and your view stay the same.
- **A summit** says "Go to its foot": you come to the nearest road, and its marker stays on so you can find the way up.
- **Your own marker** beside the road says "Go to the nearest road". On the road you come right to it.
- **When it can't be done** the button turns pale and says why: "To go there, pack up the tent first", "get back in first" or "finish the wheel first".
- **A flat tyre comes along.** You still have to change it.
- **The counting is as I proposed:** the skipped kilometres don't count, and a place you jump to isn't ticked. It is ticked when you drive away from it (more than 250 m) and come back, or come to it by road. The arrival card comes only when you drive to the lake.

**Tested:** the game's own code with the real keys and buttons. From Leh to all 41 places, viewpoints and summits on the map, one after the other, and to markers of my own, driving on from each. Between 603 and 611 checks for each of the four vehicles, and once more with taps on the phone's settings; all passed. That includes the button's reasons, the logbook, the arrival card and a jump at full speed. A jump right after the start, when much of the land isn't made yet, showed no missing land. The older tests (keys, camp, vehicle menu, driving by touch) passed as before, and the game builds.

**Not tested:** how the fade looks, and all of it on a real phone.

**How to look at it:** `npm run dev`, press `G`, pick Pangong Tso and press `Enter`. Then try a summit, a click somewhere off the road, and the button while the tent stands.

**Done when:** you can go from Leh to every place on the map, one after the other, and drive on from each.

## Step 5: sit down on foot

**Now:** you can only walk, run and stand.

- [x] `C` sits you down where you are, and `C` or any walking key gets you up. On foot that key does nothing now.
- [x] Your eyes go down slowly to sitting height, with the small movements of a real person.
- [x] You can look around for as long as you like, and take a photo from there.
- [x] On a rock, a low wall or a log you sit on top of it, at its height.
- [x] Not in water, and not on a steep slope.
- [x] The hint "Sit · C" shows when you stand still for a while, not all the time.

**Good to know:** on foot you see through your own eyes and have no body. If you'd like to see your own legs when you sit and look down, I'll make pictures of that first and you decide.

**How it works now**

- **Sit:** `C` on foot. It takes about a second and a half: you bend forward a little, go down, and settle. If you are walking, you stop first.
- **What you sit on:** the best thing within about a metre, and what is in front of you comes first. That is a rock with a flat enough top, a dry-stone wall, a chair, a bench, a log at the party, a block at the edge of the road or a white stone at a viewpoint. If there is nothing, you sit on the ground.
- **A chair** turns you round, so that your back is to its back.
- **Look around** as long as you like, and `K` takes a photo from there. After a few seconds all lines go away, so nothing is over the view.
- **Get up:** `C`, or any key to walk with. From a wall or a rock you get up on the side you want to go to, if there is room.
- **Where you can't sit** it says why: in the water, on a steep slope, or in a field of tall barley.
- **The other keys work from there too:** `X` gets you into the vehicle beside you, `F` pitches the tent, `R` takes you back to the vehicle.
- **The hint** "Sit down · C" comes after four seconds of standing still, stays for eight, and comes again only after you have walked.
- **On a phone** there is a round button with a chair beside the wheel button. It is gold while you sit. The thumb pad gets you up too.
- `C` is also on the list of keys (`H`) and in the line you see when you get out.

**Tested:** the game's own code with the real keys. 94 checks with the van, and nearly the same ones with the jeep and the motorcycle: going down and up without a jump, each key to walk with, changing your mind half-way, the photo, the map, the tent, `X` and `R` from where you sit. Of the things to sit on I tried all 61 chairs, all 114 white stones, 158 of the 316 benches, logs and road blocks, 96 of the 245 pieces of wall and 468 rocks. All worked but 9 rocks. On rocks and walls you sit at the height that is drawn (at most 6 cm off). `C` was also worked out at 3,314 places along all roads. By the lake at sunset you sit with your eyes 0.76 m over the shore and open water before you. On a phone's settings the new button passed too. The world and the driving are exactly the same as before, the older tests passed, and the game builds.

**Not tested:** how the movement feels, and all of it on a real phone.

**How to look at it:** `npm run dev`, stop, `X` to get out, `C` to sit. Then try a rock beside the road, the plastic chairs at the tea stall on Chang La, and the shore at Pangong in the evening (`G`, pick Pangong Tso, `Enter`; `N` moves the time on).

**Done when:** you can sit by the lake and watch the sun go down.

## Step 6: camp life

**Before:** you pitched the tent with `F` and then only watched. There was a kitchen with a stove, a pot, two mugs and two stools, but you couldn't walk to them.

- [x] Get out and walk about in the camp, through your own eyes.
- [x] What you can do depends on where you stand, so two keys are enough: sit at a stool, light the fire at the fireplace, sleep at the tent.
- [x] **The fire:** a small ring of stones with wood you brought. Hold `F` to light it. It catches slowly, crackles, glows on the tent and the ground, and burns down through the night. `F` puts on more wood.
- [x] **The stool:** walk to it and sit down, with the fire and the view in front of you.
- [ ] **Tea:** put the pot on the stove, wait till it steams, pour a mug. **Left out until you ask for it.** It was only my idea. You asked for walking, the chair and the fire.
- [x] Everything is packed away with the tent, and the fire is put out.
- [x] The same for all four vehicles, and for the tent you pitch on foot.

**How it works now**

- **Pitch the tent** with `F` as before, at any hour. You see the camp from outside, as before. New in it: a ring of stones with wood laid in it, and a small pile of wood beside it.
- **Walk about:** `W` or any other walking key. You stand by the fireplace and see through your own eyes. If you pitched the tent on foot, you start from where you stood.
- **Light the fire:** stand at the ring and hold `F`. First there is smoke and a small glow, then the flames come up. It lights the ground, the tent, the vehicle and the stools, and it crackles. By day it gives less light and you see more of the smoke.
- **More wood:** `F` at the fire again. If you leave it, it burns down to red embers.
- **Sit:** `C` beside a stool, or anywhere else (step 5). On a stool you look at the fire.
- **Sleep:** go to the door of the tent (or of the van) and press `F`. It says "Wait for the night" by day and "Sleep until sunrise" at night. In the morning the fire is out.
- **The evening goes slowly** while you are up, so you can sit and watch the stars come out.
- **See the camp from outside:** `R`. A walking key takes you back into it.
- **Pack up:** `X`. The fire is put out and all is packed. If you came by vehicle and look from outside, you sit at the wheel again. If you are walking about, you stay on foot.
- **The motorcycle's rider** is you: when you walk about, the rider on the stool goes away and you see through their eyes.
- **On a phone** the same things are buttons, one under the other at the right, so that the fire is free. "Hold to light the fire" is held with the thumb.
- **No fire** where the ground around the tent is too steep or too bumpy. Then it says "No good place for a fire here", and the rest of the camp is as always. That was so at 48 of 701 places I tried along the roads.
- **The light:** the game still has only one real lamp, and in camp that is the lantern. The fire's light is worked out by itself, so it throws no shadows.

**Tested:** the game's own code with the real keys. About 60 checks for each of the four vehicles and for the tent pitched on foot: walking about, lighting it, letting go too early, more wood, embers, both stools, sleeping, packing up from everywhere. On a phone's settings 102 checks with the jeep, 98 with the motorcycle and 98 with the van. I looked at pictures from the real graphics card, at dusk, at night and at noon, beside the jeep, the motorcycle, the van and a tent by itself. The driving is exactly the same as before, and in the world only the fireplace is new. The older tests passed and the game builds. On this laptop the burning fire costs about 1 ms a picture (of about 34). While you drive, the new light costs about 0.4 ms (of about 40), so 1%.

**Not tested:** how it feels and sounds to you, and all of it on a real phone.

**How to look at it:** `npm run dev`, drive to a place you like (or `G`, pick Pangong Tso, `Enter`), stop at dusk (`N` moves the time on), `F` for the tent, `W` to get up, hold `F` at the ring of stones, `C` at a stool, and wait for the stars. Then `F` at the tent to sleep.

**Done when:** you can arrive at dusk, pitch the tent, light the fire, sit beside it until the stars are out, and go to sleep.

## Step 7: flat tyres for the pickup

**Before:** only the jeep got them. Its wheel change was made for its own size and for the spare on its back door.

- [x] The wheel change asks each vehicle for its own numbers: wheels, nuts, where the jack goes, where the spare is.
- [x] The jeep works exactly as before. I compared it number by number.
- [x] The pickup's spare hangs under its back, as on a real one. You kneel behind it, let it down and pull it out.
- [x] The pull to one side, the lean, the flat tyre's look and the sound.
- [x] Its tyres wear by the same rule as the jeep's. In my test over 1 km of stones they wore about a third less. `Y` turns flat tyres off for both.

**How it works now**

- **It goes flat** the way the jeep's does: fast over sharp stones off the road. The air hisses out, the tyre lies on the ground and folds at its foot, and the pickup leans and pulls to that side.
- **Change it:** stop on level ground and hold `F`. You see it through your own eyes, with your own hands, as with the jeep. The pickup has six nuts on each wheel (the jeep has five), and the jack stands a little further from the wheel.
- **The spare is a real wheel now**, lying flat under the back between the rails. Before, there was only a plain rubber ring. You go down on your knees behind the pickup, let the spare down, pull it out from under the bumper, stand it up and roll it forward.
- **The old tyre** is plugged and goes under the back in its place, so there is always a spare.
- **How long:** 49 seconds for a front wheel and 46 for a back wheel, against 44 and 41 with the jeep. A bit more than two seconds of that is the sixth nut, the rest is the spare under the back.
- **Each vehicle keeps its own tyres.** If you leave the jeep with a flat and take the pickup, the pickup is whole, and the jeep's flat is still there when you come back.
- **On a phone** it is the same button as with the jeep. In the menu, "Flat tyres" works in the pickup too.
- The van and the motorcycle still get none. The van is step 8.

**Tested:** the game's own code with the real key, held from start to end. All four wheels of the pickup, once at night with the lantern and the torch, and once started from the driver's seat. I looked at pictures of it from the real graphics card all the way through. A flat on the jeep and one on the pickup at the same time: 28 checks. On a phone's settings 102 checks with the pickup and 102 with the jeep. Tyres cut by real stones. The jeep's wheel change is the same as before on all four wheels, in every number my test prints, and so are its tyre wear and the driving of both vehicles. The older tests passed and the game builds. The pickup has about 6% more to draw, for the real spare. I did not measure what that costs in speed.

**Not tested:** how it feels and sounds to you, and all of it on a real phone.

**How to look at it:** `npm run dev`, then open the game with `?vehicle=pickup&flat=1` (to `4`, one for each wheel). Set off, let it go flat, drive on a little and feel the pull. Then stop on level ground and hold `F`. Look well at the part behind the pickup, where the spare comes out. Once at night too (`&time=night`).

**Done when:** all four wheels of the pickup can be changed with your own hands.

## Step 8: flat tyres for the van

**Now:** the van has no spare wheel at all.

- [ ] Give it one, under the floor at the back.
- [ ] The same wheel change, with the van's wheels and height.
- [ ] It works with the camper's things inside, and not while its awning is out.

**Done when:** all four wheels of the van can be changed with your own hands.

The motorcycle stays without flat tyres, as you asked only for the van and the pickup.

---

## Questions for you, when we get there

None of these stops step 1.

1. **Step 4:** places you jump to are not ticked in the logbook. I built it that way because I had suggested it. Is it right for you?
2. **Step 6:** in the camp you see through your own eyes. I built it that way because walking works that way already. Is it right for you? Seeing the person from outside needs a figure that can walk in every direction, sit down and get up. That is a large step of its own.
3. **Step 6:** do you want the tea too? I left it out, as you asked only for the fire and the chair.

## How each step is tested

- Without a browser, with the game's own code and the real keys, as before.
- The looks, and everything on a phone, are for you to check.
- Each step gets a "How to look at it" line here when it is built.
