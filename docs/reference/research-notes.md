# Research notes for the Blender artist

What is in the folder, what is worth modelling, what angles actually exist, and what is missing. Written after crawling the source categories and looking at the delivered images, not from memory of Ladakh.

## The short version

The set supports two kinds of work well and one kind badly.

Well: **hard-surface set dressing and landmark forms.** Signboards, chortens, prayer-flag lines, retaining walls, crash barriers, monastery blocks on ridgelines, the Leh palace massing, the Pangong shoreline. These have many angles and clear silhouettes.

Well: **terrain and route shape.** Passes and lakes read clearly in the photos and the aerial set, enough to lay out a route and block a valley.

Badly: **anything that needs measurement or exact replication.** No photo here has a scale reference, no pair is a controlled stereo pair, and nothing was shot for photogrammetry. A model built from this set will be a plausible reconstruction, not a survey.

## Subjects, one by one

### Passes and high points (50 reusable, 1 pending)

Khardung La (5,359 m, [Wikipedia](https://en.wikipedia.org/wiki/Khardung_La)) has the best coverage: 8 road shots plus 5 summit shots plus 4 at North Pullu, so you get the approach, the switchback stack, the summit plateau, the signboard cluster, the prayer flags and the souvenir shack. This is the one pass where a full sequence is possible.

Umling La (5,799 m, [Wikipedia](https://en.wikipedia.org/wiki/Umling_La)) has only 3 images, all summit sign shots, and one of the three is misfiled: it shows a BRO plate reading 18,380 ft, which is Khardung La's old figure, not Umling La's 19,024 ft. The other two carry the correct Umling La plate. The 2017 BRO road to it, the Koyul Lungpa valley approach and the Demchok side are not covered. Worth noting the same page says the highest-motorable-road title moved on in 2025, so do not caption Umling La as the world's highest without checking.

Chang La, Taglang La, Baralacha La, Lungalacha La, Namika La, Photu La, Zoji La: 2-7 images each, mostly a signboard, a prayer-flag line and one road view. Taglang La is the best of these at 7. Gata Loops (3) and More Plains (3) cover the switchback stack and the open plateau on the Manali highway, both useful as terrain beats.

Modelling notes: the reusable geometry at a pass is repetitive and that is the opportunity. One good chorten, one mani wall, one prayer-flag pole cluster, one BRO signboard, one crash barrier section and one retaining-wall module, reused with different paint and weathering, will build all thirteen passes. Get the road surface right instead: broken tar edge, gravel shoulder, snow poles, tyre tracks.

Missing: no ground-level shot of any pass from below the road looking up, so you cannot see how the road is cut into the slope. No winter shots. No night shots.

### Lakes (42 reusable)

Pangong Tso is the strongest single subject in the set: 8 general views, 8 of the meadow shoreline, 5 from Spangmik, 4 first-view-from-the-road shots, 3 of the road itself. You get water colour change across the day, the shoreline terraces, the far range. Tso Moriri (8) and Tso Kar (6) are thinner but enough for a shoreline and a basin.

Missing: no shore-level shot with a person or bike for scale, so the terrace heights are guesses. No underwater or shallow-water shots for the water material.

### Valleys and villages (58 reusable)

Nineteen places, 3 images each. Nubra district (4) plus Nubra river (3) plus Diskit (3), Panamik (3) and Turtuk (3) give a Nubra loop. Zanskar is covered by Padum (3), Zangla (3), Shila (3), Chah (3), Lingshed (3), Photoksar (3), Rangdum (3) and the Nimmu-Padum-Darcha road (3): thin but the whole corridor is represented. Hanle (3), Suru valley (3), Dras (3), Kargil (3), Lamayuru village (3).

Modelling notes: these are the settlement forms, not the buildings. Flat-roofed cubes with timber lintels, whitewash over stone, mud-brick outbuildings, poplar rows, irrigation channels, stone field walls. Three photos per village is enough to block a hamlet, not to model a specific house.

Missing: no interiors, no courtyard views, no construction detail (roof joists, window frames). Nobody photographed a village from a consistent distance, so settlement density is guesswork.

### Monasteries (71 reusable, 9 pending)

Twenty-six category sets covering roughly twenty sites, mostly 3 images each. Best covered: Thiksey (3 general, 3 remote views, 3 views from it, so the setting as well as the building), Hemis (3), Lamayuru (3), Likir (3), Alchi including the Sumtsek temple (6 across two categories), Diskit (3 plus 3 of the Maitreya statue), Phyang (3), Chemrey (3), Basgo (3 plus 3 of the fort village), Karsha (2 reusable plus 1 pending), Phuktal (3), Zangla Khar (3).

The pending nine are interior and artwork frames: murals, shrine rooms, the Matho and Sankar interiors, the Diskit Maitreya close-ups. They are the best pictures of painted surfaces in the set and they are the ones you cannot ship. Model from the geometry, do not project the paint.

Modelling notes: monastery architecture is a stack of whitewashed blocks with a dark red band at the top, flat roofs, a gompa hall with a pitched or flat roof, and a wall of prayer wheels. The ridge sites (Thiksey, Lamayuru, Basgo, Zangla, Karsha) are as much terrain as building.

Missing: no measured plans, no elevations straight-on, almost no roofs from above except in the aerial set.

### Highway and road (42 reusable)

Leh-Manali highway (8 plus 7 views from it), Srinagar-Leh highway (8 plus 8 views from it), Rothang Pass (8), Magnetic Hill (3). This is the set that best supports a bike route, because "views from the highway" are exactly the frames a rider sees.

Missing: no Gata Loops road-level sequence beyond 3, no Sarchu camp shots, no Rohtang tunnel interior, no road-surface closeups, no bridge shots on the Zanskar or Indus.

### Town and landmarks (36 reusable)

Leh (7), Leh Palace (8), views of Leh from the palace and Namgyal Tsemo hills (8), Shanti Stupa (4), Shey (3), Basgo (3), Hall of Fame (3). The palace-and-town pair is the best "whole settlement in one frame" material in the set.

Missing: no old-town lane-level shots, no bazaar, no Main Bazaar façade detail.

### Satellite and aerial (12 reusable, 4 pending)

Eight aerial photographs of Ladakh, four of Leh, four satellite pictures of Ladakh. Use these for site layout, ridge lines and settlement footprints. They are not orthophotos and the scales are not recorded, so do not trace them as if they were.

For actual terrain, go to elevation data instead of photos: SRTM at 30 m, Copernicus GLO-30, or ALOS AW3D30 for the wider Himalaya. Those give you a heightfield you can displace a plane with; these images only tell you where things are.

## Honest gaps

1. **No controlled capture.** Nothing here is a photogrammetry set: no overlapping sequences, no fixed baselines, no calibration targets. Do not promise a scan-quality result from this folder.
2. **No scale.** Not one image has a ruler, a person at a known height standing against the subject, or a measured span. Every dimension in the model will be an estimate.
3. **No ground-level views up at the passes.** All pass photography is from the road.
4. **Thin on the east.** Umling La, Hanle, Demchok, the Changthang corridor and Tso Moriri's far shore have 3-6 images total between them. The most interesting bike route in Ladakh is the least photographed.
5. **No season variety.** Almost everything is June to September. No snow, no closed-pass shots, no winter light.
6. **No night or dawn.** For a reel that wants mood, the set cannot supply it.
7. **No interiors that can ship.** The interiors that exist are in the pending class.
8. **Old material mixed in.** Eight images predate 2000, the oldest from 1929. They show a place that no longer exists in that form.

## Data quality: the labels are not captions

Subject and location in the manifest come from the Wikimedia Commons category a file sits in. That category is a human filing decision, and it is sometimes wrong. Two examples found by looking at images, not by trusting the list:

- `passes-high-points/umling-la_01.jpg` is filed under Umling La but shows a BRO sign reading 18,380 ft, the Khardung La plate.
- `passes-high-points/khardung-la-road_03.jpg` is filed under Khardung La road but shows yaks in a scree valley with no road in frame.

Both are still usable pictures of Ladakh; neither is what its filename says. Before a file becomes a modelling reference for a named place, open it. If a label matters to a caption or a build, verify the file against its source page first. A batch of 324 cannot be eyeballed in one pass, so treat names as a starting point and correct the manifest row when you find one.

## What to shoot next, if someone goes

Per subject, the useful capture is boring and repeatable: stand at eye level, walk a semicircle, take 8-12 frames with 50 percent overlap at a fixed focal length, then one wide from 20 m back, then one close-up of the surface. Add a 1 m stick with black and white bands in the first frame of every subject. That single habit turns a photo set into something a modeller can scale.

Priority list, highest value first: Umling La road and summit, Hanle to Demchok corridor, Chang La from below, the Nimmu-Padum-Darcha road's cut sections, Gata Loops from the bottom, Pangong shoreline at Spangmik with a bike for scale, one monastery compound walked end to end (Thiksey is the easiest), Leh old town lanes.

## Working method for the 3D pass

Build a kit of parts first, then place. Chorten (three sizes), mani wall, prayer-flag pole and line, BRO signboard, crash barrier, retaining wall, whitewash block with timber lintel, flat-roof parapet, prayer wheel row, poplar tree, willow, boulder field, gravel shoulder. That kit plus a displaced terrain mesh covers most of what these photos show.

Textures: the reusable set is enough for stone, whitewash, tar, gravel, water and sky. Photograph-based textures must carry the photo's credit, so keep the manifest row next to any texture you cut.

Terrain: one heightfield per route, from DEM, then drape the road as a spline and cut the switchbacks by hand where the DEM is too coarse. The photos tell you what the road looks like; the DEM tells you where it can go.

## Sources checked while writing this

- Khardung La elevation 5,359 m: https://en.wikipedia.org/wiki/Khardung_La
- Umling La elevation 5,799 m and the 2025 highest-road change: https://en.wikipedia.org/wiki/Umling_La
- Every image's license, author and date: the `source_url` column in manifest.csv, one row per image.
