# Haven: phones, jumping to places, sitting, camp life and flat tyres

The plan for your list of 31 December 2026. We build **one step at a time**, with one commit each, and stop after each one so you can look at it. Nothing here is built yet.

## The steps

| Step | What | Size | Status |
|---|---|---|---|
| 1 | A sharp picture on phones | Small | To do |
| 2 | Phone controls: driving | Medium | To do |
| 3 | Phone controls: everything else | Medium | To do |
| 4 | "Go there": jump to any place | Medium | To do |
| 5 | Sit down when you are on foot | Small | To do |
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

**Now:** the game treats every phone as a weak computer and draws a small picture, which is then stretched. A phone with a screen of 2400 × 1080 dots gets a picture of about 640 × 288. That is one dot for every fourteen on the screen, so it looks blurry.

- [ ] Build the final picture with up to twice as many dots each way on phones.
- [ ] Still draw each single frame small, and let the game put the fine detail together over several frames. It does this on computers already.
- [ ] Let it go down by itself when a phone is too slow, and up again when there is room.
- [ ] Look at what else is cut on phones (shadows, rock detail, fewer plants) and give back what costs little.
- [ ] Sharp letters and icons on the small screen.
- [ ] A hidden speed display (`?speed=1`), so you can tell me the frames per second on your phone.

**Good to know:** I can't see your phone from here. I can work out the sizes and test that nothing breaks, but only you can say if it looks sharp and runs well. You can open the game from this computer on your phone over your own Wi-Fi, so nothing has to go online for that.

**A risk:** phones have less memory and load more slowly than a computer. If the game closes itself or loads too long, that becomes the next thing to fix.

**Done when:** you say it is clear on your phone, and it keeps a steady 30 pictures a second or more.

## Step 2: phone controls for driving

**Now:** you can turn the view with a finger, but you can't drive.

- [ ] Left thumb: steering, softer or harder as you move the thumb.
- [ ] Right thumb: go, and brake or reverse.
- [ ] Small buttons: change the view, lower and higher gear, back on the road, horn.
- [ ] Drag anywhere else to look around.
- [ ] Two fingers at once must work, so you can steer and brake together.
- [ ] Keep clear of the notch and the rounded corners. The speed and the little map move to make room.
- [ ] Held upright, the game asks you to turn the phone sideways.
- [ ] Fullscreen where the phone allows it. As far as I know, an iPhone's browser doesn't, but adding the game to the home screen does the same. I'll check this when we get there.

**Done when:** you can drive from Leh to Pangong on a phone, with no keyboard.

## Step 3: phone controls for everything else

**Now:** getting out, the tent, the photo, the map and the flat tyre are all on keys.

- [ ] The hints on the screen become buttons. "Get out · X" is then something you tap. Hold your finger on it where you have to hold `F`.
- [ ] On foot: left thumb walks, right thumb looks, and a button to run.
- [ ] A menu button for the map, photo, logbook, vehicle, time of day, sound and settings.
- [ ] The map, the logbook and the photo screen in a size for fingers.
- [ ] The flat tyre from start to end by touch.
- [ ] No text on a phone says "press K" when there is no K.

**Done when:** everything in the game can be done by touch.

## Step 4: "Go there"

**Now:** the big map (`G`) lists the places, viewpoints and summits, and puts a marker on the one you pick. You still have to drive there.

- [ ] A **Go there** button on the map, next to the name you picked.
- [ ] A clear button on the screen that opens the map, so new players find it without knowing the key.
- [ ] A short fade to dark, then you stand on the road at that place, facing the right way, with the same vehicle and time of day.
- [ ] Your own marker works too: you come to the nearest point on the road.
- [ ] A summit puts you on the road at its foot. The climb stays yours.
- [ ] Not while the tent stands, the wheel is off, or you are on foot. The button then says why.

**My proposal for the counting:** the kilometres you skip are not counted. A place you jump to is not ticked as reached in the logbook, and the "Jullay, Pangong!" card comes only when you drive there. Otherwise one click would fill the logbook.

**Done when:** you can go from Leh to every place on the map, one after the other, and drive on from each.

## Step 5: sit down on foot

**Now:** you can only walk, run and stand.

- [ ] `C` sits you down where you are, and `C` or any walking key gets you up. On foot that key does nothing now.
- [ ] Your eyes go down slowly to sitting height, with the small movements of a real person.
- [ ] You can look around for as long as you like, and take a photo from there.
- [ ] On a rock, a low wall or a log you sit on top of it, at its height.
- [ ] Not in water, and not on a steep slope.
- [ ] The hint "Sit · C" shows when you stand still for a while, not all the time.

**Good to know:** on foot you see through your own eyes and have no body. If you'd like to see your own legs when you sit and look down, I'll make pictures of that first and you decide.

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

1. **Step 4:** is it right that places you jump to are not ticked in the logbook?
2. **Step 6:** in the camp, do you want to see through your own eyes, or see the person from outside? I'd take your own eyes: walking works that way already. Seeing the person from outside needs a figure that can walk in every direction, sit down and get up. That is a large step of its own.
3. **Step 6:** is tea wanted, or only the fire and the stool?

## How each step is tested

- Without a browser, with the game's own code and the real keys, as before.
- The looks, and everything on a phone, are for you to check.
- Each step gets a "How to look at it" line here when it is built.
