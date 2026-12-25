# Places in the game

All the places in the game today, Leh to Pangong Tso, in driving order. Taken from the game's own code, with no web research.

- **Km** is the distance from Leh on the game's counter, 138 km in all. To see a place, open the game with its number, for example `http://localhost:5173/?km=67`.
- **Height** is what the game shows.
- **Photos saved** is how many free-to-use photos of it are already in `docs/reference/01-verified-reusable`.

## 1. Places with a name on the screen

| # | Place | Km | Height | What the game has there now | Photos saved |
|---|---|---|---|---|---|
| 1 | **Leh** | 0 | 3,470 m | Town in two parts, fields, poplars, welcome board | 19 |
| 2 | **Shey** | 15 | 3,250 m | Village, old palace on a small hill, row of chortens | 5 |
| 3 | **Thiksey** | 19.5 | 3,280 m | Village, monastery stacked up a hill | 9 |
| 4 | **Karu** | 32 | 3,350 m | Village where the road leaves the Indus | **0** |
| 5 | **Sakti** | 44 | 3,850 m | Village, last green fields before the climb | **0** |
| 6 | **Chang La** | 67 | 5,360 m | The pass: snow, prayer flags, chorten, mani wall, tea shack, yellow board | 3 |
| 7 | **Durbuk** | 91 | 4,010 m | Small village and fields | **0** |
| 8 | **Tangtse** | 100 | 3,950 m | Village and fields | 1 |
| 9 | **Pangong Tso** | 125 | 4,270 m | First sight of the lake (the code calls this spot Lukung) | 23 |
| 10 | **Spangmik** | 138 | 4,290 m | End of the road: houses, tents on the shore, flags | 5 |

## 2. Landmarks and water (no name on the screen)

| # | Landmark | Near | Km | Photos saved |
|---|---|---|---|---|
| 11 | **Leh Palace** | Leh | 0.4 | 8 |
| 12 | **Namgyal Tsemo** (the small temple above the palace) | Leh | 0.4 | 0 of the temple, 8 taken from the palace and Tsemo hills (counted under Leh) |
| 13 | **Shanti Stupa** | Leh | 1.2 | 4 |
| 14 | **Shey Palace** | Shey | 15 | counted under Shey |
| 15 | **Thiksey Monastery** | Thiksey | 19.5 | counted under Thiksey |
| 16 | **Chemrey Monastery** | between Karu and Sakti | 40 | 3 |
| 17 | **Indus River** | beside the road, Leh to Karu | 5 to 31 | no set of its own, seen in a few others |

## 3. The land between the places

Most of the mountains you see are on these stretches, so they need photos as much as the villages do.

| Stretch | Km | What it is in the game |
|---|---|---|
| A. **Leh to Karu**, Indus valley | 0 to 32 | The widest valley: river, green banks, sandy plain |
| B. **Karu to Sakti**, past Chemrey | 32 to 44 | A narrower side valley with fields |
| C. **Sakti to Chang La**, the climb | 44 to 67 | Hairpins, a tight valley, broken road, then snow |
| D. **Chang La to Durbuk**, the way down | 67 to 91 | High grey stones, then a tight valley |
| E. **Durbuk to Tangtse** | 91 to 100 | Valley floor between the two villages |
| F. **Tangtse to Pangong Tso** | 100 to 125 | A dry valley up to the first sight of the lake |
| G. **Pangong Tso to Spangmik**, the shore | 125 to 138 | The lake on one side, bare mountains all round |

## 4. Mountains

**Summits you can climb in the game.** The game made up these names from the nearest place, so a photo search won't find them. Use the stretch instead.

| Summit | Km | Height | Stretch to search |
|---|---|---|---|
| Leh Ri | 0 | 5,580 m | A |
| Shey Ri | 9 | 4,510 m | A |
| Thiksey Ri | 18 | 5,220 m | A |
| Sakti Ri | 39 | 5,140 m | B |
| Chang Kangri | 78 | 6,150 m | D |
| Durbuk Ri | 87 | 5,240 m | D |
| Tangtse Ri | 100 | 5,000 m | E and F |
| Pangong Kangri | 114 | 5,960 m | F |
| Spangmik Kangri | 138 | 6,630 m | G |

**Real ranges.** The code's notes mention two, but neither is modelled after its real shape:

- **Stok range**: seen across the valley from Leh
- **Pangong range**: by the lake

**Why they all look alike:** one rule with random numbers shapes and colours every mountain in the game. Only the width of the valley and the height of the road change from place to place.

## 5. Names to search

Copy this list for the scraping. "Ladakh" is added so that short names like Leh and Karu don't bring up other things.

```
Leh town Ladakh
Leh Palace Ladakh
Namgyal Tsemo Leh Ladakh
Shanti Stupa Leh Ladakh
Stok range from Leh Ladakh
Indus valley Leh to Karu Ladakh
Shey village Ladakh
Shey Palace Ladakh
Thiksey village Ladakh
Thiksey Monastery Ladakh
Karu village Ladakh
Chemrey Monastery Ladakh
Chemrey valley Ladakh
Sakti village Ladakh
Sakti to Chang La road Ladakh
Chang La pass Ladakh
Chang La to Durbuk road Ladakh
Durbuk village Ladakh
Tangtse village Ladakh
Tangtse to Pangong road mountains Ladakh
Lukung Pangong Ladakh
Pangong Tso first view Ladakh
Pangong Tso mountains Ladakh
Pangong range Ladakh
Spangmik Pangong Ladakh
```

**Search these first**, because we have almost no photos of them: Karu, Sakti, Durbuk, Tangtse, and stretches B to F.

Khardung La, Nubra, Hanle, Tso Moriri, Zanskar and the Manali and Srinagar roads are only plans in `GAME.md`. They are not in the game yet, so they are not in this list.
