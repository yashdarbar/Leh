# Routes layer

Road centrelines for the Ladakh rides, as GPX tracks with elevation. 13 routes, 2,091.6 km. This is the geometry to lay a road down in Blender, not a photo set and not a trail guide.

## What is in here

| file | what |
|---|---|
| `<route>.gpx` | one route per file: a track line, a point every ~750 m, elevation on every point, and a waypoint at each place named in the route |
| routes-manifest.csv | route name, distance, drive time, point count, elevation range, waypoints, source, license, notes |
| routes-map.png | all 13 lines plotted, for a quick shape check |

## License: ODbL, attribution required

The road geometry comes from OpenStreetMap, so it is ODbL 1.0. Any map, model or product built from these lines must credit "© OpenStreetMap contributors" and, if you redistribute the data itself or a derived database, share it under ODbL. Using a line to place a road mesh in a 3D scene is fine with attribution. Redistributing the GPX files as your own data is not.

Elevation values are SRTM 30 m, sampled through OpenTopoData, which is public domain data from NASA/USGS. Elevation is per point, so a pass summit can be a few metres off if the sample lands just off the high point.

## What these are, and what they are not

They are **road centrelines**: the line a vehicle takes along the road network, in order, with distance and elevation. That is what you need to sweep a road mesh along a path and to build the terrain profile under it.

They are **not** surface detail. No width, no camber, no lane markings, no gravel or tar information, no trail singletrack. A mountain-bike line that leaves the road is not in here.

They are **not field-verified**. They follow the OpenStreetMap routing graph, which is good in Ladakh but not perfect: see the gaps below.

## Known gaps, stated rather than papered over

1. **Srinagar-Leh is split in two.** OSM has no drivable link between Dras and Kargil in the routing graph, so a single Srinagar to Leh line cannot be built. The folder has the Kashmir half (`srinagar-sonamarg-zojila-dras`) and the Ladakh half (`kargil-leh-highway`). In reality the road runs through; the data does not. If someone can confirm the missing stretch is mapped as under construction, the two files can be joined by hand.
2. **Padum to Darcha over Shinku La** is in OSM as a drivable line. It is a rough, seasonal high pass. The line is right; the "drivable" tag is optimistic.
3. **Nimmu to Padum through Photoksar** crosses the Singge La, another rough section. Same caveat.
4. **Waypoints were trimmed where a place name geocoded off the road.** Sumur, Panamik, Parkachik and Lamayuru all forced 100 km-plus detours when used as intermediate points, so the routes skip them. The line still passes the places; it just is not pinned to them.
5. **No singletrack.** Nothing in this folder is a trail. Trail lines would have to come from rider recordings or be drawn by hand.

## Using these in Blender

- Import GPX with the built-in add-on (3D view, Import, GPS), or convert to a curve and sweep a road profile along it.
- The line is in lon/lat, so scale it: 1 degree of latitude is about 111 km. Set the scene to metres and scale the imported curve so the route length matches `distance_km` in the manifest, or the terrain will come out the wrong size.
- Elevation per point gives you the vertical profile directly. Displace a terrain plane with DEM data, then drape the road curve on it; the GPX gives you where the road goes, the DEM gives you the ground.
- 750 m spacing is fine for a route-scale curve and too coarse for a switchback. Where the road folds back on itself (Khardung La, Gata Loops, Chang La), add intermediate points or re-fetch that stretch at higher resolution.

Compiled 12 December 2026 from OpenStreetMap data.
