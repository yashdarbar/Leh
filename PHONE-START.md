# Opening the game on a phone

What people see now: the page opens upright, stands still for a long time, is sometimes white, and freezes again when the game appears. Asked for on 1 January 2027.

## What is wrong (measured on the laptop, with a phone's settings)

| What people see | Why |
| --- | --- |
| It takes too long | Every phone works out the whole land by itself: the road 1.1 s, the mountains 4.7 s, villages and the vehicle 2.8 s on this laptop, about 10 s in all. A phone is several times slower. The download is not the problem (0.5 MB) |
| The screen is frozen | All of that runs on the same thread that draws the page and hears the fingers. Until a step is done, nothing moves and no tap counts |
| It freezes again when the game appears | 104 shader programs (5 million letters of code) are built one after the other, each one waited for: 45 for the lake's mirror, which is not needed in Leh, and 59 in the first picture |
| White screen | A page that stands still can't draw itself again when the phone is turned, so it stays empty. And when the phone takes the graphics card away from the page (too much work or memory), the game says nothing and stays empty |
| It opens upright | A browser doesn't let a page turn the phone without a tap, and an iPhone never does. But the page can draw itself sideways |

## Steps

1. [x] Sideways from the first moment, on every phone, without a tap
2. [x] No freezing: the work in small pieces, the shaders built side by side, the lake's mirror later
3. [x] Nothing white: a dark page from the first moment, and a way back when the graphics card is taken away
4. [x] Shorter loading: the land worked out once, when the game is built, and sent as a file

All four were finished on 1 January 2027. On one real phone (Android) the start screen was opened that day and lay sideways; its tilt words and the Full screen button ran over the name there, and were moved (the words to the middle, the button to the right upper corner). How long it loads on a phone, and how it drives there, is not known yet.

## What came of it (this laptop, a phone's settings; a phone is several times slower)

| | Before | Now |
| --- | --- | --- |
| The whole loading | 9.7 to 12.3 s | about 6 s |
| The longest time the page stands still | 3.95 s | 0.12 s, all others under 0.09 s |
| Shaders built in the first picture you see | 59 | 0 (68 behind the loading screen; about 100 more, one at a time, while you are on the start screen or drive) |
| To download | 0.5 MB | 3.5 MB (the land is 2.9 MB of it) |

The world is the same as before: every shape, placed thing, texture and collider was compared, with all four vehicles.

## A sharp picture (asked for on 1 January 2027)

On phones the vehicles, and much else, looked blurred.

- **Why:** when a phone was slow, the game drew a smaller and smaller picture to get quicker, down to 480 × 216 dots on a screen of 2400 × 1080. But many phones are held up by the work before the drawing, and that takes as long for a small picture as for a large one. So they ended with the blurriest picture there is, and were not one bit quicker.
- **Now:** how fast the phone is, is measured behind the loading screen, and it begins with what it can do: up to about 1.2 million dots at 60 pictures a second and 940 thousand at 30, where it never begins with less than 650 thousand (it was 233). Smaller pictures are only tried when it is the graphics chip that is late, and if they don't make it quicker, the large one comes back.
- **The least** is 415 thousand dots (about 960 × 432). Only a phone that can't do 22 pictures a second with that, and is quicker with less, gets less (300 thousand).
- In `src/quality.ts`: `DynamicResolution`, for phones and computers. (It was made out of two: `PhoneResolution`, with these limits, and the one of step 58 in `IMPROVEMENTS.md`, which measures before the start and holds an even 60 or 30.)
- `?speed=1` now also says how long the processor's part of a picture takes. If that is most of the time, the next thing to work on is the number of things drawn, not the size.

Checked on the laptop with made-up phones and real drawings (`light-tools/pictures/phone/12-sharp-vehicles.png`), **not yet on a real phone**.

## How it works

- `index.html`: on a phone the page is only a frame round the game (the same page with `?in=1`). While the phone is upright the frame lies on its side.
- `vite.config.ts`, `src/bake.ts`, `src/landfile.ts`: the build works out the land and writes `assets/land-….bin`. `npm run dev` has no such file and works it out as before, so **try the loading with the built game**.
- `src/breath.ts`: long work is a generator with `yield` in it, run by `gently(...)`, which stops every 20 ms. Calling such a function without `gently`, `atOnce` or `yield*` does nothing, and TypeScript does not say so.
- `src/rehearse.ts`: the first picture is made ready and drawn in parts behind the loading screen. `Ahead` then gets all the other shaders ready, still behind it (since step 58 in `IMPROVEMENTS.md`; before, that went on during the game and made it stumble).
- `src/lost.ts`: when the phone takes the graphics card away, the page says so and begins again. If that happens twice in two minutes it stops and shows a button.

## Notes

- Tests in `light-tools`: `blocks.ts` (how long the page stands still), `startcost.ts` (programs and memory), `ahead.ts`, `loadtime.ts`, `turned.mjs`, `lost.ts`, `sameworld.ts`.
