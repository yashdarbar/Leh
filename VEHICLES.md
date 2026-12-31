# Haven: vehicles

The plan for driving something other than the jeep, agreed on 27 December 2026. We build **one part at a time**, and stop after each one so you can look at it.

`NEXT.md` has this as number 21, and `IMPROVEMENTS.md` as step 30.

## The parts

| Part | What | Size | Status |
|---|---|---|---|
| 1 | Choosing a vehicle | Medium | Built (waiting for your look) |
| 2 | Motorcycle | Large | Built (waiting for your look) |
| 3 | Camper van | Large | Built (waiting for your look) |
| 4 | Pickup | Medium | Built (waiting for your look) |
| 5 | Cycle | Large | Later |

**Status** is one of: To do, Doing, Built (waiting for your look), Done, Later.

**The jeep stays the default.** Its inside, the driver's view and the way it drives stay exactly as they are.

## The vehicles

| Vehicle | Like the real | How it should feel | At night |
|---|---|---|---|
| **Jeep** | (the one we have) | As now | Tent, as now |
| **Motorcycle** | Royal Enfield Himalayan 450, an off-road touring bike | Light and quick. Leans into bends and climbs almost anywhere | Tent |
| **Camper van** | Force Tempo Traveller | Heavy and slow. Best on the road | You sleep inside, with lit windows and an awning |
| **Pickup** | Isuzu V-Cross, a double-cab 4x4 | Close to the jeep, but longer and steadier | Tent, with the camping gear in the back |
| **Cycle** | A mountain bike | Slow uphill, fun downhill | To be decided |

We copy the shapes only. No brand names and no logos.

**Why a camper van and not a trailer behind the jeep:** a trailer swings about on tight mountain bends and is hard to reverse.

**Not to drive, but good as traffic later:** shared taxis and painted trucks. That belongs to "Life on the road" (number 7 in `NEXT.md`).

## Part 1. Choosing a vehicle

- [x] The driving code can take any vehicle's numbers. The jeep's numbers do not change.
- [x] Pick a vehicle on the start screen.
- [x] Change it on the way: stop, then press `J`.
- [x] The game remembers your choice.
- [x] Vehicles that are not built yet are shown grey.
- [x] Only the vehicle you picked is loaded.
- [x] Test: the jeep drives exactly as before.
- [x] Measure: how long the jeep takes to load, before and after. No slower: about 10.7 s both times in the test. The game's file is 1% bigger.

**You cannot change it** while you are moving, camping, changing a wheel or in the water. The game says why.

**To look at:** the four pictures on the start screen, with the vehicle itself beside them (step 35), and the same four with `J`.

**Done when:** the jeep looks and drives as it did, and a second vehicle can be added without touching the jeep.

## Part 2. Motorcycle

- [x] The bike: a tall front wheel, a round lamp, a crash frame round the tank, bags at the back.
- [x] A rider who leans with the bike and puts a foot down when it stops.
- [x] It leans into bends and balances itself. It falls only in a hard crash, and `R` picks it up.
- [x] A fall always ends with the bike lying still and the rider beside it. `R` puts you back on, at the nearest spot you can ride off from (28 December 2026).
- [x] A view over the handlebar for `C`.
- [x] Its own engine sound: one cylinder.
- [x] One track in the dust, not two.
- [x] Its headlight shines on the road and turns a little into the bends (added on 28 December 2026).
- [x] The rider has a real touring helmet: chin bar, visor, peak and air vents (28 December 2026).
- [x] Camping beside it, with the same tent. The rider gets off, sits on a stool by the stove, and sleeps in the tent.
- [x] Test: the jeep is exactly as before.
- [x] Measure: loading takes as long as with the jeep. The bike is a file of its own (18 kB), fetched only when you pick it.
- [x] A look that is closer to a real one, for the bike, its luggage and its rider (29 December 2026): step 45 of `IMPROVEMENTS.md`. The file is 82 kB now.

**How it drives, next to the jeep** (from the tests):

| | Motorcycle | Jeep |
|---|---|---|
| 0 to 60 km/h on tar | 3.7 s | 4.6 s |
| 0 to 60 km/h off the road | 4.6 s | 6.3 s |
| Top speed on tar | 135 km/h | 132 km/h |
| Stopping from 90 km/h | 38 m | 39 m |
| Climbs slopes of | 55° | 60° |

**Still simple:** in deep water it floats and paddles like the jeep, which no real bike does. It gets no flat tyres.

**To look at:**

1. Press `J` when you stand still and pick the motorcycle, or open the game with `?vehicle=motorcycle`.
2. The rider from behind, riding and leaning.
3. The bends up to Khardung La: start in Leh and turn round, or `?km=-26` for the top. Coming down very fast, it runs off the road, and so does the jeep.
4. Stop, and look at the foot. Then `S` to walk it back.
5. `C` twice, for the view over the handlebar. The dial and the number plates have not been seen by anyone yet.
6. Hit a wall fast, then press `R`. You should face a free way, not the wall. Press `R` again and you are on the road.
7. A night in camp (`F` in the evening).
8. The sound. It has only been measured, not listened to.

**Done when:** it is fun on the bends up to Khardung La, and the rider looks right from behind.

## Part 3. Camper van

- [x] The van: tall, with a roof that lifts, and curtains in the windows.
- [x] Its own driver's view.
- [x] Heavy: slow to pull away, slow uphill, and it leans in bends.
- [x] It fits under every string of flags and every gate on the road. The lowest thing over the road is 3.92 m up, on the bridge to Hemis. The van is about 2.75 m high.
- [x] At night: the roof goes up, the windows are lit and an awning comes out. No tent. The stove and the stools stand under the awning.
- [x] Its own engine sound: a slow, deep diesel.
- [x] Test: the jeep is exactly as before, and so is its sound.
- [x] Measure: loading takes as long as with the jeep. The van is a file of its own (13 kB), fetched only when you pick it.
- [x] A look that is closer to a real one (29 December 2026): step 44 of `IMPROVEMENTS.md`. The file is 38 kB now.

**How it drives, next to the jeep** (from the tests):

| | Camper van | Jeep |
|---|---|---|
| 0 to 60 km/h on tar | 7.9 s | 4.6 s |
| Top speed on tar | 110 km/h | 132 km/h |
| Top speed off the road | 57 km/h | 103 km/h |
| Fastest on the way up to Khardung La | 45 km/h | 65 km/h |
| Stopping from 90 km/h | 39 m | 39 m |
| Leans in a tight bend | 7° | 4° |

**Good to know:** it finds room to camp as often as the jeep does with its tent, about every second place we tried. You can't change the vehicle until the roof is down again. It gets no flat tyres.

**To look at:**

1. Press `J` when you stand still and pick the camper van, or open the game with `?vehicle=van`.
2. The van from all sides. `P` changes its colour (seven of them).
3. **The night in camp, most of all:** `?vehicle=van&time=sunset`, drive off the road to level ground, stop, and press `F`. Look at the roof, the awning, the lit curtains and the open door.
4. In the morning: press `F` and watch it pack up.
5. `C` twice, for the driver's view. The dials and the number plates have not been seen by anyone yet.
6. A few bends, for the lean, and the way up to Khardung La, for the weight.
7. The sound. It has only been measured, not listened to.

**Done when:** a night in it looks as good as a night in the tent.

## Part 4. Pickup

- [x] The pickup: four doors and an open back. No brand names on it.
- [x] Camping gear in the back: boxes, a rolled tent, water cans, a gas bottle, folded chairs, and a string of prayer flags over it.
- [x] Longer and steadier than the jeep, and it turns wider.
- [x] Its own driver's view, on the right-hand side.
- [x] At night: the tailgate comes down, and the rolled tent and the kitchen box are gone from the back, because they stand beside it. The lantern stands on the roof, on the side of the tent.
- [x] Its own engine sound: a diesel like the jeep's, a little smoother and deeper.
- [x] Test: the jeep, the motorcycle and the van drive as before, and their shapes are the same.
- [x] It is a file of its own, fetched only when you pick it.
- [x] A look that is closer to a real one (29 December 2026): step 42 of `IMPROVEMENTS.md`.

**How it drives, next to the jeep** (from the tests):

| | Pickup | Jeep |
|---|---|---|
| 0 to 60 km/h on tar | 5.2 s | 4.6 s |
| 0 to 60 km/h off the road | 8.1 s | 6.3 s |
| Top speed on tar | 137 km/h | 132 km/h |
| Top speed off the road | 91 km/h | 103 km/h |
| Stopping from 90 km/h | 39 m | 39 m |
| Smallest circle, from the middle | 5.6 m | 4.3 m |
| Shaken up and down on bumps | 5.4 m/s² | 7.1 m/s² |
| Climbs slopes of, on tar | 46° | 52° |

**Good to know:** it gets flat tyres like the jeep (step 7 of `PHONE-AND-CAMP.md`). Its spare lies flat under the back.

**To look at:**

1. Press `J` when you stand still and pick the pickup, or open the game with `?vehicle=pickup`.
2. The pickup from all sides, and the things in its back. `P` changes its colour (seven of them).
3. `C` twice, for the driver's view, by day and at night.
4. A drive off the road, first with the jeep and then with the pickup: it should sit steadier. Then a hairpin: it needs more room.
5. The night in camp: `?vehicle=pickup&time=sunset`, drive off the road to level ground, stop, and press `F`.
6. The sound. It has only been measured, not listened to.

**Done when:** you can feel the difference from the jeep.

## Part 5. Cycle (later)

- [ ] A mountain bike and its rider, built on the motorcycle's balancing.
- [ ] Legs that pedal. No engine sound, only wind, chain and tyres.
- [ ] Rolling down from Khardung La to Leh, as people do there.

## What to know before we start

- **The driving code is made for four wheels.** So the motorcycle is the part most likely to need a second try.
- **A rider is hard to make look right.** Please look closely at that one.
- **Flat tyres were made for the jeep only.** Now the pickup gets them too. The van and the motorcycle get none.
- **Loading:** only the picked vehicle is built, so the start should not get much slower. It is measured in each part.
- **How it looks** is checked by you. The tests run the game's own code without a browser.

## Real sizes

What the shapes and the driving are based on.

| | Motorcycle | Camper van | Pickup | Our jeep |
|---|---|---|---|---|
| Length | about 2.25 m | 5.62 m | 5.33 m | about 4.4 m |
| Width | 0.85 m | 1.90 m | 1.88 m | about 1.9 m |
| Height | 1.32 m | 2.55 m, more with a raised roof | 1.86 m | about 1.9 m |
| Between the axles | 1.51 m | 3.35 m | 3.10 m | 2.45 m |
| Weight | 196 kg, and the rider | up to 3,965 kg loaded | 1,990 kg | 1,750 kg |
| Under the belly | 230 mm | 200 mm | 225 mm | |
| Power | 40 hp, 40 Nm | 115 hp | 163 hp, 360 Nm | 380 Nm |
| Wheels | 21 inch front, 17 inch back | 15 inch | 18 inch | |

## Where the facts come from

- Motorcycle: [Royal Enfield's data sheet](https://www.royalenfield.com/content/dam/open-pdf/royal-enfield-himalayan-450-updated-technical-specifications-india.pdf). Bikes to hire in Leh: [Rent n Hop](https://www.rentnhop.com/blogs/?p=4105), [Discover with Dheeraj](https://discoverwithdheeraj.com/leh-ladakh-bike-rental-rates/).
- Camper van: [Force Traveller 3350](https://www.trucksbuses.com/scv/vans-and-maxi-cab/force-tempo-traveller-3350-9-12-13-14-seater/specifications). Tempo Travellers are common taxis there: [taxi rates](https://discoverwithdheeraj.com/leh-ladakh-taxi-rates/). A camper truck that people have slept in around Leh: [Green Dot Expeditions](https://www.greendotexpeditions.com/caravan-campervan-motorhome-leh-ladakh-corona-safe-family-holidays-riverside-camping-exotic-luxury-camp-glamping/). They leave it behind on the Khardung La day and take a smaller car.
- Pickup: [Isuzu V-Cross](https://www.autocarindia.com/cars/isuzu/d-max-v-cross/specifications). Small pickups carry supplies in Ladakh in winter: [Trucks Buses](https://www.trucksbuses.com/news/small-trucks-big-mountains-winter-logistics-in-ladakh).
- Cycle: about 40 km downhill from Khardung La to Leh: [Rough Guides](https://www.roughguides.com/articles/mountain-biking-in-ladakh/).
