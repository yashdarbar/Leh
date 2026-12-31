# Haven: phones, jumping to places, sitting, camp life and flat tyres

The plan for your list of 31 December 2026. We build **one step at a time**, with one commit each, and stop after each one so you can look at it. Steps 1 to 5 are built and wait for your look.

## The steps

| Step | What | Size | Status |
|---|---|---|---|
| 1 | A sharp picture on phones | Small | Built (waiting for your look) |
| 2 | Phone controls: driving | Medium | Built (waiting for your look) |
| 3 | Phone controls: everything else | Medium | Built (waiting for your look) |
| 4 | "Go there": jump to any place | Medium | Built (waiting for your look) |
| 5 | Sit down when you are on foot | Small | Built (waiting for your look) |
| 6 | Camp: walk about, sit on the stool, light the fire | Large | To do |
| 7 | Flat tyres for the pickup | Medium | To do |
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
- [x] Fullscreen where the phone allows it. Android phones get it when you tap Start, and the game asks to be held sideways. An iPhone's browser allows it only for videos. There you use Share → Add to Home Screen and open Haven from that icon.

**Tested:** made-up fingers on the game's own code: 44 checks with each of the four vehicles, then the whole road from Leh to Pangong with the jeep, by touch only. It arrived, and was never more than 3.5 m from the middle of the road. The keys, the tent and the start screen on a computer passed their tests as before.

**Not in this step:** some hints still show a key ("Pitch the tent here F"). Getting out, walking, the tent, photos and the wheel change come with step 3.

**Done when:** you can drive from Leh to Pangong on a phone, with no keyboard.

### How to look at it (steps 1 and 2)

1. The phone and this computer must be on the same Wi-Fi.
2. On this computer, in the project folder: `npx vite --host`. It prints a few addresses. Take the one that begins with `http://192.168.`
3. Open that address on the phone, with `?speed=1` at its end. A small box under the map then shows the pictures a second.
4. Pick a vehicle, start, and hold the phone sideways.

There is no sound this way: browsers allow the game's sound only on `https`. On the real site it should work, but I can't try that from here.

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

**Now:** you pitch the tent with `F` and then only watch. There is a kitchen with a stove, a pot, two mugs and two stools, but you can't walk to them. Only the motorcycle's rider walks over to a stool and sits down.

- [ ] Get out and walk about in the camp, through your own eyes.
- [ ] What you can do depends on where you stand, so two keys are enough: sit at a stool, light the fire at the fireplace, sleep at the tent.
- [ ] **The fire:** a small ring of stones with wood you brought. Hold `F` to light it. It catches slowly, crackles, glows on the tent and the ground, and burns down through the night. `F` puts on more wood.
- [ ] **The stool:** walk to it and sit down, with the fire and the view in front of you.
- [ ] **Tea:** put the pot on the stove, wait till it steams, pour a mug.
- [ ] Everything is packed away with the tent, and the fire is put out.
- [ ] The same for all four vehicles, and for the tent you pitch on foot.

**Limits:** the game has one real lamp, for speed, and in the camp that is the lantern. So the fire's light is laid over the ground and the tent, the way the big fire at the New Year party does it. The motorcycle's rider sits on one stool already, so you take the other one, or the rider's own eyes become yours. I'd show you both.

This is the largest step. If it gets too big I'll split it in two: first walking and sitting, then the fire and the tea.

**Done when:** you can arrive at dusk, pitch the tent, light the fire, sit beside it until the stars are out, and go to sleep.

## Step 7: flat tyres for the pickup

**Now:** only the jeep gets them. Its wheel change is made for its own size and for the spare on its back door.

- [ ] Make the wheel change ask each vehicle for its own numbers: wheels, nuts, where the jack goes, where the spare is.
- [ ] The jeep must work exactly as before. I'll compare it number by number.
- [ ] The pickup's spare hangs under its back, as on a real one. You kneel behind it, let it down and pull it out.
- [ ] The pull to one side, the lean, the flat tyre's look and the sound.
- [ ] As often as with the jeep. `Y` turns it off for all.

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
2. **Step 6:** in the camp, do you want to see through your own eyes, or see the person from outside? I'd take your own eyes: walking works that way already. Seeing the person from outside needs a figure that can walk in every direction, sit down and get up. That is a large step of its own.
3. **Step 6:** is tea wanted, or only the fire and the stool?

## How each step is tested

- Without a browser, with the game's own code and the real keys, as before.
- The looks, and everything on a phone, are for you to check.
- Each step gets a "How to look at it" line here when it is built.
