# R&D: what Jullay Road takes from One Revolution

Source: `/home/yash/orca/one-revolution-3js`, from github.com/crossps/one-revolution-3js (commit 45529a2). MIT, © 2026 crossps.
Read on 17 Dec 2026. An earlier note for another project, with lab timings on this laptop, is at
`/home/yash/orca/rnd/one-revolution-3js.md`.

## What the repo is

A 60-second film in about 2,200 lines of plain JavaScript and GLSL on three.js r180. It's all procedural, and
it's rendered **offline**:
- Each frame is drawn 4–24 times with sub-pixel jitter and averaged.
- The fog march takes 60 steps.
- The shadow maps are 4096².

Nothing drops into a 60 fps game as it is. What's useful is the techniques, made smaller.

How it differs from us:
- **Materials:** it writes every surface by hand in one lighting function, `litMat` in `common.js`. We use
  three's materials with patched chunks.
- **Post:** both draw an HDR buffer and then run a finish pass. Our finish pass (`post.ts`) already does
  ACES, a grade, grain, vignette, fringing, sun shafts, SSAO and bloom.
- **Already ours:** the terrain's own sun shadows (`bakeSun`), cloud shadows and height fog. So those parts
  of the film add nothing for us.

## Built: Pangong Tso's air (`src/pangong.ts`)

The user asked for one place rather than the whole map. Pangong was chosen because it's where the drive
ends, and its lake, ridges and sun glints gain the most.

The look fades in over the last valley before the lake:
- `pangongZone`: distance from the camera to the lake's centre line, from 1000 down to 420 units.
- Below 0.003 the air pass doesn't run at all.
- `V` toggles it, or add `?pangong=0`.

| From the film | Where it is here | What changed to make it real-time |
|---|---|---|
| Volumetric air: ray march at half res, HG two-lobe phase, steps packed near the eye with `pow(u, p)`, IGN jitter (`air.js`) | `PangongAir`, `AIR` shader | 10 steps (low tier) / 18 (high) instead of 60, through a 64³ single-channel noise. The haze adds light and takes away only 30% as much, because the game's own height fog already dims the distance. |
| Shafts: one shadow-map tap per step (`sunTap`) | `bakeZone` → `tZone.r` | Our shadow map covers only 110 units round the jeep. The sun never moves, so each 8-unit cell instead stores the height below which the ridges hide the sun. One read a step, and shafts a whole range wide. Baked once, about 0.5 s at load. |
| Mist lying on the river (`air.js`) | mist slab march | Marched only inside the 7-unit slab above the water, in 7 / 12 steps. The water mask is baked in `tZone.g`. Shaded with ridge shadow too. Faded by 1100 units so far banks don't pile into a white wall. |
| Depth-aware bilateral upsample (`COMP`) | `post.ts` finish | Same 4 taps, weighted by linear depth. |
| (Their answer to grain is supersampling) | history in `PangongAir` | **New:** each frame blends with the last one, re-projected through the previous camera (82%). History is dropped where the depth disagrees (the jeep), after a jump, or on re-entering the zone. This took the mist from speckled to smooth. |
| Karis-weighted first downsample (`post.js`) | `BRIGHT` pass, `uKaris` | Weights 1/(1+luma), so sun glints on the lake can't flicker the bloom. |
| Anamorphic streak (`post.js`) | `STREAK` pass, ¼ × ⅛ size | Two 15-tap horizontal blurs of our bloom; tinted blue in the finish pass. |
| Grade per age, luma-weighted grain, 1/255 dither (`post.js`) | finish pass | Blended by zone: cooler shadows, a softer S, richer blues. The grain eases off in deep shade and bright sky, and the dither stops the sky and water from banding. |
| Self-shadowed clouds, two taps toward the sun, `exp(-o·1.25)` (`COMP`) | `sky.ts` | Blended by zone over the existing one-tap lighting. |

**Cost**, measured on this laptop (Intel UHD CML GT2, low tier). Timings are noisy.

| Resolution | Frame without | Frame with | Added |
|---|---|---|---|
| 832×468 (the low tier's usual scale) | 11 ms | 12.3–14.6 ms | about 1.5–3 ms |
| 1280×720 | 14.4–16.9 ms | 20.3–20.7 ms | about 3.5–6 ms |

These were timed before the low tier's step counts were cut (14 → 10 haze, 9 → 7 mist), so the cost now
should be a little lower. Dynamic resolution absorbs the rest. Zero cost away from the lake.

Screenshots (scratchpad, may be cleared): `/tmp/claude-1000/s/715499590349/scratchpad/pg/`.
- `cmp2.png`: off on the left, on on the right.
- `cmp-high.png`: the same on the high tier.
- `zoom3.png`: mist and shafts close up.
- `drive.png`: driving, checking for ghosts.

## Not taken, and why

- **Multi-sample accumulation and Halton jitter.** Offline supersampling. The real-time version is TAA for the
  whole frame, which is a big job. The air-only history above covers what we needed.
- **Camera motion blur from depth** (`smear`). Cheap, but it's a global feel change for a jeep at 60 km/h.
  Worth trying later, perhaps for the descent off Chang La.
- **Rotated Poisson shadow taps and cascade blend.** It would mean replacing three's PCF in the shadow
  chunk for every material. Our single 110-unit map has no cascade seam to hide.
- **Closed-form lamp glow, volumetric flame, soft particles.** We have no lamps or fires yet. They go
  with the night/camping phase: the campfire at Spangmik, headlights in the haze.
- **Mip-aware alpha cut for leaves.** It's the right fix for the poplars' leaf cards shimmering at
  distance, but Pangong has no trees. Next candidate for Tangtse and Karu.
- **Planar mirror for water.** An extra scene render. Pangong's water reflects the sky analytically and
  holds up.
- **4096² shadows, 60-step fog, surface-net bodies, fur shells, nebula bake, the sundial world.** Offline
  only, or not our subject.

## Next, if this look is kept

1. Carry the air pass to Chang La: cloud at the pass, built from the same bake with a cloud layer instead of
   water mist.
2. Morning versus noon: the mist should burn off as the day goes on, once day/night exists.
3. The leaf mip cut for the village poplars.
4. TAA for the whole frame, which would let the shadow and AO taps be jittered too.

## Follow-up: matching the reference photos (whole route)

The game was put next to the photos in `docs/reference/01-verified-reusable` (Pangong, Chang La, Leh) and changed where it disagreed:

| What the photos show | What the game did | Change |
|---|---|---|
| Valleys in full sun, pale bright ground | sun 26° up, long ridge shadows over most valleys | sun raised to about 38° (`SUN_DIR`), sun a little dimmer (3.7 → 3.4) |
| Muted tan, khaki, grey-brown slopes; some ranges darker | orange, rust and purple bands, strong horizontal strata | new palette, a darker granite range tone, strata near-invisible, scree fans paler than the rock above, grey scree above about 4,800 m |
| Far ranges go blue-grey | far ranges kept their colour, then went pale | blue aerial perspective in the fog chunk before the pale haze |
| Summer snow in gullies, bare rock ribs | snow as solid white domes | terrain: snow cleared off the ribs (`tH`); far ranges: snow edge broken per pixel into gully streaks, finer geometry |
| Pangong cyan-azure, turquoise shallows, clear air | white mist sheet, pale cyan water | mist 0.03 → 0.008 and kept close, haze 0.0014 → 0.0005, water re-coloured, sky reflection kept blue |
| Crisp cumulus, grey bellies | soft smudges | crisper edges, One Revolution's self-shadow everywhere (full at Pangong) |
| Clean image | grain, fringe, heavy vignette and S-curve | all reduced; dither everywhere |
| Dark tarmac | dusty light grey | darker tar |

Cost: none measurable. The additions are a few texture reads in the sky and the far ranges; timing on this
GPU varies by ±3 ms run to run, and switching the far ranges or the sky off in the same page did not show
a difference.

## Follow-up 2: night, and water after water-world

Asked for: more realism, a night mode with headlights and stars, and water after water-world
(github.com/iamtechartist/water-world, MIT) or spacify's water.

### Pangong's water (`src/water.ts`, `src/waves.ts`)

| From | What it does here | Made cheaper by |
|---|---|---|
| water-world `waves.js` | 24 travelling sine waves on a 16-unit tile, each at its real speed (ω² = g k tanh k d), drawn as slopes into a repeating, mipmapped texture. Long and short bands kept apart. | 256² on the low tier, 512² on high |
| water-world `waves.js` (caustics) | A grid of the surface pushed along its refracted sun rays; the squeezed cells add up into the light on a bed 2.5 units down | 160² grid on low, 288² on high |
| water-world `sea.js` (floor) | Every surface pixel bends its view down (Snell, two fixed-point steps) to a lake-bed depth texture baked from the terrain. It lights the bed by the sun through the water (red absorbed first), adds caustics there, then adds the water's own blue along the path. The colour gradient comes from depth, not a painted ramp | one pass in the surface shader; nothing under the water is drawn for it |
| water-world `sea.js` (surface) | Schlick Fresnel with roughness that grows with distance, a mirrored camera for the real mountains and sky, and sun glitter that blurs into a sheen far off | mirror at ⅓ size (low) or ½ (high); only near Pangong, only with the lake on screen; on low it updates on alternate frames, taking turns with the waves |

Not taken:
- **The shadow sheet of floating things.** We have no boats.
- **Foam rings and the waterfall.** Nothing to splash.
- **The cloud panorama in ripples.** The mirror already holds the clouds.

### Night (`src/night.ts`, `src/nightlights.ts`)

- **Night values (from spacify's Isles):** every colour and strength that lights the world is registered with its night value, and `setNight(k)` blends them all. The blend is in log space, so halfway between 3.4 and 0.42 looks halfway.
- **Night sky (also from spacify):** the Milky Way is baked once into a 512²/1024² cube. Stars are hashed per cell, never drawn smaller than a pixel, and dimmed to keep their light when drawn bigger, so they don't crawl. Falling stars are included, plus a full moon with seas.
- **The moon stands where the sun stood.** All the bakes (terrain sun visibility, the Pangong shaft bake, the lit far ranges) then hold by moonlight. So the night has the day's shape, at no cost.
- **Headlamps:**
  - One `SpotLight` lights the ground. It is always in the scene, at zero by day, so no shader recompiles.
  - The terrain's and grass's baked sun mask now applies to the directional light only. It used to scale all direct light, which would have hidden the headlamps in ridge shade.
  - The beams are an 8-step (low) or 12-step (high) march in the finish pass.
  - The glow round the lamps is One Revolution's closed-form `lampFog`.
- **Villages:** lit window panes (HDR, so the bloom does the glow), bulbs over doors, and tents that glow in their fabric's colour.
- **Grade:** less colour at night (rods), with a cool lift in the darks.

### Cost (Intel UHD, low tier, 832×411, Spangmik shore looking over the lake)

| | Frame time |
|---|---|
| Before the new water (plain) | 16.0–17.2 ms |
| With waves and mirror (alternating frames) | 16.3–16.9 ms |
| Night with headlamp beams | 17.9–18.8 ms |
| Night, beams off | 16.9–17.6 ms |

- **Run-to-run spread:** about ±2 ms. The first measurement, before the cuts, showed the mirror at +5 ms and the beams at +5 ms every frame. That is why the beams now march once between the lamps, and why the waves and the mirror alternate frames on the low tier.
- **Away from Pangong, by day:** the change costs nothing.
