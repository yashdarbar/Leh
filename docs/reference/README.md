# Leh Ladakh 3D reference set

Reference photography for building 3D sculptures and restorations of Ladakh places and bike trails. Blender work comes later; this folder is the picture and metadata layer that feeds it.

324 images in two collection classes, every one with a source link, a license read from its own source page, a date where the source records one, and a location.

## Structure

```
01-verified-reusable/          photos whose license is a standard free license, verified per file
  passes-high-points/          49
  lakes/                       42
  valleys-villages/            58
  monasteries/                 71
  highway-road/                42
  landmarks-town/              36
  satellite-aerial/            12
02-verify-before-use/          reference only, do not ship
  passes-high-points/           1
  monasteries/                  9
  satellite-aerial/             4
manifest.csv                   one row per image, all metadata
research-notes.md              what a Blender artist needs: what to model, what angles exist, what is missing
```

## The two classes

**01-verified-reusable (310 images).** The license was read from the file's own page: CC BY, CC BY-SA, CC0 or public domain. You can model from these and publish the result, provided the photographer is credited. Share-alike follows the photo and anything derived from the photo itself, such as a crop or a texture extracted from it. A model you built by studying the photo is a new work of the place, but if you lift pixels into a texture, treat that texture as carrying the photo's license. Keep the credit list with any copy of the folder.

**02-verify-before-use (14 images).** Two reasons a file lands here:
- the photo's license is free but the frame is an indoor artwork or interior (murals, statues, shrine rooms). Indian freedom of panorama covers works permanently in a public place; monastery interiors are not a public place, so a derived model or texture of that artwork needs a rights check first.
- the photo's license is not a standard free tag on its source page.

Treat this class as reference only: no automated ingest, no machine tagging, no training data, nothing shipped in a build until the rights are actually verified. Look at them, model from the ideas, do not lift the pixels.

## manifest.csv

One row per image. Columns:

| column | meaning |
|---|---|
| collection_class | A = verified reusable, B = verify before use |
| subject | the folder it sits in |
| location | the named place, from the source category |
| filename | file name in Drive |
| commons_title | original file title on Wikimedia Commons |
| date_estimate | date recorded on the source page, YYYY-MM-DD where known, `unknown` where not |
| author | photographer as credited on the source page |
| license | license short name read from that page |
| license_url | license deed |
| source_url | the file's own page, where license, author and date can be re-checked |
| width, height, aspect | pixel dimensions of the delivered copy |
| bytes | file size |
| rights_status | plain-language status |
| notes | rights caveat, GPS presence, panorama flag |
| file_in_drive | full path inside this folder |

## Attribution

Every reusable image needs the photographer credited. The fastest correct way is to build the credit list from the manifest rather than by hand:

```
awk -F, 'NR>1 && $1=="A" {print $4" - "$7" - "$8" - "$10}' manifest.csv
```

That prints filename, author, license and source link for all 310 reusable images. Paste it into the credits of whatever the model ships in, or into the Blender scene notes.

## Limits worth knowing before you model

- This is a photo set, not a survey. No image here carries measured dimensions, and nothing is photogrammetry-grade: the shots are tourists' and travellers' pictures, not a controlled capture.
- Coverage is uneven by design of what exists. Well photographed: Pangong Tso, Khardung La, Thiksey, Hemis, Lamayuru, Leh town, the Manali and Srinagar highway set pieces. Thin (2-3 photos): Umling La, Chang La, Lungalacha La, Stongdey, Phuktal, most Zanskar villages.
- Dates run 1929 to 2026, but the mass sits in the 2010s (196 images) and 2020s (65). Eight images are pre-2000 and are historical views, not current state: two 1929 Panamik, 1979 Rangdum, three 1981 Srinagar-Leh highway, 1995 Matho, 1997 Zanskar. Useful for how a place changed; do not mix them into a present-day model without checking.
- Satellite and aerial images here are for terrain shape and site layout only, at a scale far below what you would use to place a building.
- Subject labels come from the source category, not from looking at every image. Spot checks found misfiles: one file filed under Umling La shows a BRO sign plate reading 18,380 ft, which is Khardung La's figure, and one file named under Khardung La road shows yaks and no road. Filenames are a starting point, not a verified caption.
- Full gaps, misfiles and what to shoot are in research-notes.md.

## Access

Folder is owned by garvitj2003@gmail.com and shared with two writers (yashdarbar2114@gmail.com, divyendra2018@gmail.com). It is not link-shared and must not be: keep it to named accounts.

Compiled 12 December 2026. Sources: Wikimedia Commons categories, license read per file from each file's own page.
