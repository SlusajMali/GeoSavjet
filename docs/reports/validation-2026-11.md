# Accuracy check of the crop and solar models (validation, November 2026)

Date: 2026-11-10. Read-only check: no scoring code, config or published data was changed. Update the same day: after
this check the owner removed land cover from the crop cap; old vs new numbers are in 1.7, and the rows of 0 and 1.3
labelled "full" describe the old model.
Scripts: `data-prep/scripts/20_validate_crops.py` (crops), `data-prep/scripts/21_validate_solar.py` (solar).
Numbers for a later web page: `web/public/data/validation/crops.json`, `web/public/data/validation/solar.json`.
Plan this follows: `design/archive/round7-method-proposal.md`, section 6.

## 0. The short version (what to say at the defence)

| Tool | Test | Result | What it means |
|---|---|---|---|
| Vinova loza | 34 OSM vineyards (2 907 ha) vs other land in the same opštine | AUC 0.81 per vineyard (95 % CI 0.77-0.85), 0.89 per hectare; 66 % of vineyard area is "pogodno" vs 14 % of other land (4.6 times more) | strong |
| Vinova loza, climate + terrain only | same, without land cover and NDVI | AUC 0.77 (0.72-0.81); **98.5 %** of vineyard area is "pogodno" vs 37 % of other land | the crop ranges are right even when the model cannot see the vineyard |
| Northern fruit (jabuka, šljiva, kruška, dunja) | 308 orchards in the north | AUC 0.88 (0.86-0.90); climate + terrain only: AUC 0.87 (0.85-0.88) | strong, and not circular |
| Maslina, climate + terrain only | 51 olive groves (343 ha) | AUC 0.89 (0.86-0.91); 81 % of olive area "pogodno" | the olive ranges are right |
| Maslina, full model (old, until 2026-11-10) | same | AUC 0.80 (0.77-0.83), **but only 5 % of olive area reaches "pogodno"** | **a model error: see 1.5** |
| Maslina, new model (land cover out of the cap, 1.7) | same | AUC 0.89 (0.86-0.91), 81 % of olive area "pogodno" vs 57 % of other coastal land | fixed; the map is more generous, forest now shows as suitable with a "provjeri na terenu" label |
| Solar yield | 60 independent PVGIS points (46 new random points + 4 professional sites + the 10 earlier places) | mean absolute error **3.9 %** (95 % CI 3.2-4.7 %), 73 % of points within 5 %, 97 % within 10 %, worst 11.2 % | the yield is close to the EU reference; less exact in high mountains |
| Solar site score | 4 sites chosen by engineers and spatial plans | all 4 in the top 38 % of the country by their own hexagon, 3 of 4 in the top 18 %; in their opština 3 of 4 in the top 27 % (25 OSM opštine since 2026-11-10) | agreement with planners, not proof of production |

Sentence for the slide (Bosnian): "Na 34 postojeća vinograda iz OpenStreetMap-a model daje AUC 0,81: postojeći vinograd
ima višu ocjenu od slučajne parcele iste opštine u 81 % slučajeva (slučajno pogađanje bi dalo 50 %). Kad modelu
uzmemo satelitski pokrivač i NDVI, pa on ne može 'vidjeti' vinograd, 98 % površine vinograda je i dalje u pogodnoj
zoni."

## 1. Crops

### 1.1 Data: existing plantations from OpenStreetMap

Source: Geofabrik extract `montenegro-latest.osm.pbf` (state 2026-10-29), all closed ways and multipolygon relations
with `landuse=vineyard` or `landuse=orchard`, read with pyosmium (1 016 areas, none broken). Note: GDAL's OSM driver
only returned 117 of them (it skips most closed ways in this file), so pyosmium was used.

How each area was assigned to a crop:

| OSM tags | Assigned to | Areas | Area |
|---|---|---|---|
| `landuse=vineyard` | vinova loza | 34 | 2 949 ha (Plantaže on Ćemovsko polje is most of it) |
| `landuse=orchard` + `trees=olive_trees` or produce/crop = olive | maslina | 63 | 364 ha |
| orchard + apple | jabuka | 1 | 0.1 ha (too small to report) |
| orchard + citrus | skipped (no citrus profile) | 1 | 0.04 ha |
| orchard without species, in the north | "voće sjever" = best of jabuka, šljiva, kruška, dunja | 313 | 87 ha |
| orchard without species, coast and centre | "voće jug" = best of maslina, breskva | 586 | 704 ha |
| outside the 23 opština borders | skipped | 18 | 2 ha |

Regions: primorje = Bar, Budva, Herceg Novi, Kotor, Tivat, Ulcinj; centar = Podgorica, Danilovgrad, Nikšić, Cetinje;
sjever = all other opštine. "Best of" means the highest score of those crops in the cell: an orchard without a species
tag counts as a hit if it fits at least one of the fruit trees of its region.

### 1.2 Method in plain words

1. **Same model, recomputed.** Every opština with plantations was scored again at 20 m with the exact code of the
   published build (`geosavjet.scoring.score_cells`). Check: for all 102 595 plantation cells and all 7 crops (718 165
   values) the recomputed score is identical to the published grid (`all.bin.gz`, difference 0). So the test is on what the site shows.
2. **Two versions of the model.**
   - *Full model*: the published one.
   - *Climate + terrain only*: land cover is made neutral (no land-cover cap, no built-up removal) and NDVI weight is 0.
     What is left: elevation, slope, aspect, frost (coldest month), warmth (growing season), rain, humidity. This
     version cannot "see" that a plantation is already there, so it is the honest test of the crop ranges. The full
     model gets help from land cover and NDVI (a vineyard is cropland and green), so its numbers are partly circular.
3. **Where we compare.** Only land that the model is allowed to score: inside the opština, not canyon
   ("nepristupačno"), not built-up or water. The same land for both versions. Plantation cells lost to this mask:
   vineyards 1.4 %, olive groves 5.8 %, orchards 1-5 %.
4. **Background.** 40 000 random cells of that land per opština, never inside any plantation. Each plantation is
   compared only with the background **of its own opština**, so a good result cannot come from "the coast is warmer
   than Žabljak". This is a harder test than comparing with the whole country.
5. **Numbers.**
   - *Share in "pogodno"* (score 60 or more) and *"manje pogodno"* (40-59), of plantation area and of background land.
   - *Lift* = share of plantation area in "pogodno" divided by the share of background land in "pogodno".
     Lift 1 = no better than chance.
   - *AUC* = the chance that a plantation cell scores higher than a random background cell of the same opština
     (ties count half). 0.5 = coin toss, 0.7 = useful, 0.8 or more = strong.
   - *Per polygon* (each plantation one vote, so Plantaže with 2 800 ha does not decide the result) and *per hectare*.
   - *95 % interval*: bootstrap, 2 000 redraws of the plantations (cells of one plantation are not independent, so we
     redraw whole plantations, not cells).
   - A second background, *farmland only* (WorldCover cropland or grassland), is in the JSON: it shows how well the
     model ranks plantations against other open farmland, which is the strictest test.

### 1.3 Results per crop

AUC per polygon (95 % CI), then per hectare. "Pogodno" shares are per hectare.

| Group | n | Model | AUC per polygon | AUC per ha | Plantation area pogodno / manje pogodno | Background pogodno | Lift |
|---|---|---|---|---|---|---|---|
| Vinova loza, all | 34 (2 907 ha) | full | **0.81** (0.77-0.85) | 0.89 (0.82-0.90) | 66 % / 30 % | 14 % | 4.6 (3.0-5.3) |
| | | climate + terrain | **0.77** (0.72-0.81) | 0.72 (0.68-0.73) | **98.5 %** / 0 % | 37 % | 2.7 (2.7-2.7) |
| Vinova loza, primorje | 8 (25 ha) | full | 0.82 (0.78-0.85) | 0.85 | 17 % / 9 % | 4 % | 4.2 |
| | | climate + terrain | 0.85 (0.81-0.90) | 0.84 | 97 % / 3 % | 30 % | 3.2 |
| Vinova loza, centar | 25 (2 879 ha) | full | 0.82 (0.76-0.86) | 0.89 | 67 % / 30 % | 15 % | 4.6 |
| | | climate + terrain | 0.74 (0.69-0.79) | 0.72 | 99 % / 0 % | 37 % | 2.7 |
| Maslina (primorje) | 51 (343 ha) | full | 0.80 (0.77-0.83) | 0.63 (0.57-0.75) | **5 %** / 2 % | 15 % | 0.33 |
| | | climate + terrain | **0.89** (0.86-0.91) | 0.76 (0.73-0.83) | 81 % / 3 % | 58 % | 1.4 (1.1-2.5) |
| Voće sjever | 308 (87 ha) | full | **0.88** (0.86-0.90) | 0.88 (0.86-0.90) | 54 % / 5 % | 9 % | 6.0 (5.4-6.7) |
| | | climate + terrain | **0.87** (0.85-0.88) | 0.88 (0.86-0.90) | 80 % / 8 % | 19 % | 4.2 (3.7-4.8) |
| Voće jug, primorje | 431 (640 ha) | full | 0.75 (0.73-0.76) | 0.72 | 38 % / 6 % | 17 % | 2.3 |
| | | climate + terrain | 0.77 (0.75-0.79) | 0.75 | 96 % / 1 % | 63 % | 1.5 |
| Voće jug, centar | 95 (32 ha) | full | 0.51 (0.49-0.53) | 0.54 | 11 % / 1 % | 3 % | 4.1 |
| | | climate + terrain | 0.51 (0.49-0.53) | 0.54 | 14 % / 0 % | 6 % | 2.2 |
| Vinova loza, sjever | 1 (3.5 ha) | both | 0.73 | | | | too few to report |

How to read it:
- **Vineyards and northern orchards are strong in both versions.** The climate + terrain AUC stays at 0.77 and 0.87,
  so the result does not come from the model "seeing" existing plantations.
- In the climate + terrain version almost all vineyard land is "pogodno" (98.5 %), but so is 37 % of the other land in
  those opštine, so it ranks well but is generous; land cover and NDVI then narrow the map to the realistic part.
- **Voće jug, centar (AUC 0.51, no better than chance):** these 95 orchards are mostly small ones around Podgorica,
  Danilovgrad and Nikšić; without a species tag we score them against olive and peach only. Many are probably apple,
  plum, fig or mixed home orchards, which are not in our southern profiles. This number tests our guess of the species
  more than the model. Do not use it as evidence either way.
- The farmland-only background (in the JSON, `vs_farmland`) is harder: vineyards 0.70 (full) and 0.77 (climate +
  terrain), northern fruit 0.79 / 0.82, olives 0.70 / 0.90. Climate + terrain is better than the full model against
  farmland for every group, which again points at the land-cover step (see 1.5).

### 1.4 Negative check

High land above 1 500 m (248 304 cells of 100 m in the published overview): share "pogodno" for maslina 0 %, breskva
0 %, vinova loza 0 %; "manje pogodno" also 0 %. The frost pockets in Kolašin and Durmitor are canyon cells
("nepristupačno"), so they get no score at all.

### 1.5 Model error found: olive groves are capped by the forest rule (resolved by the decision in 1.7)

**Status 2026-11-10: resolved.** The owner removed land cover from the cap for every crop; see 1.7 for the new
numbers. The text below describes the old model and is kept as the record of why.

92 % of the 20 m cells inside OSM olive groves are "tree cover" in ESA WorldCover and 0 % are "cropland" (vineyards:
2.6 % tree, 52 % cropland). The scoring gives tree cover a land-cover factor of 0.35 (`scoring.TREE_SCORE`) and the
land-cover factor **caps** the whole score. So an olive grove can almost never pass about 35-40 points, however good its
climate. Result: only 5 % of olive grove area is "pogodno" in the full model, less than the 15 % of other land (lift
0.33), while the climate + terrain version puts 81 % of it in "pogodno" with AUC 0.89. Same for the untyped coastal
orchards (their false negatives below are all limited by land cover).

Every one of the large olive false negatives has elevation, cold, warmth, rain and humidity factors near 1.0 and a
land-cover factor of 0.35-0.42.

This is a model decision for the owner and an agronomist, not a change made here. Options: (a) for maslina (and maybe
all tree crops) treat WorldCover tree cover below some elevation or on terraces as acceptable (factor 0.8-1.0);
(b) use the OSM orchard/olive polygons as "already a plantation" (land-cover factor 1.0 there); (c) leave it and say
on the page that olive groves look like forest from the satellite. After any change, re-run
`20_validate_crops.py`; part of the improvement would then be circular, so the climate + terrain number stays the
honest one to quote.

### 1.6 Known false negatives (plantation with mean full score under 40, at least 0.5 ha)

Counts: vineyards 8, olive groves 28, voće jug 97, voće sjever 4. The largest ones:

| Where | lat, lon | Area | Full / climate+terrain score | Why |
|---|---|---|---|---|
| Vineyard, Nikšić opština (OSM w1446322067) | 42.7290, 19.1148 | 22.4 ha | 0 / 0 | at 800 m; vinova loza "ok" range ends at 700 m. Either the range is too strict for this site or the OSM area should be checked on a photo |
| Vineyard, Nikšić opština (w1446321949) | 42.7257, 19.1057 | 18.4 ha | 0 / 0 | same, 782 m |
| Vineyard, Kolašin opština (w233445540) | 42.7243, 19.3505 | 3.6 ha | 11 / 16 | slope 25 deg (vinova loza ok to 25) |
| Vineyard, Podgorica (w210212099) | 42.4703, 19.2666 | 1.3 ha | 34 / 74 | WorldCover land cover 0.38 (trees/mixed); climate fits |
| Vineyard, Herceg Novi (w720336659) | 42.4528, 18.5557 | 1.2 ha | 34 / 90 | land cover 0.40, low NDVI |
| Olive grove, Ulcinj (r14976952, Valdanos area) | 41.9415, 19.1848 | 88 ha | 34 / 85 | tree cover (1.5) |
| Olive grove, Ulcinj (r15062085) | 41.9503, 19.1741 | 67 ha | 29 / 80 | tree cover |
| Olive grove, Bar (r16657635) | 42.0867, 19.1416 | 52 ha | 25 / 62 | tree cover, slope 19 deg |
| Olive grove, Bar (w1051379899) | 42.0984, 19.1192 | 45 ha | 22 / 56 | tree cover, slope 20 deg |
| Orchard, Pljevlja (w1208512455) | 43.5013, 18.9156 | 2.1 ha | 35 / 66 | tree cover, slope 18 deg |
| Orchard, Berane (w400048046) | 42.9216, 19.8201 | 0.5 ha | 21 / 21 | 1 146 m, near the top of the jabuka range |

The full list (8 per group, with all factor values) is in `crops.json`, `false_negatives_top`.

### 1.7 Decision 2026-11-10: land cover removed from the cap

**Owner decision (final), for every crop.** Land cover no longer caps the score: `M = min(elevation, slope, cold,
warmth)`, so `O = 100 · P · M` with the same weights. Land cover only works as a **hard mask** (score 0, never a zone)
where no crop can grow: built-up + water share above 15 %, inside an OSM built-up area, or a dominant WorldCover class
70 snow and ice, 90 herbaceous wetland or 95 mangroves (`scoring.HARD_MASK_CLASSES`). Before, only built-up, water and
OSM urban were masked; tree cover (0.35), bare land (0.4), shrubs (0.7), grass (0.9) and "other" (0.2) were penalties
in the cap. Classes 70 and 95 do not occur in Montenegro; class 90 is about 119 km2 of the 100 m grid (Skadar marshes).
Tree cover, shrubland, grassland, cropland, bare / sparse vegetation and moss stay open: climate and terrain decide.
Tree cover is now a label on the zone ("Provjeri na terenu: satelit ovdje vidi drveće (šumu ili postojeći zasad)", when
at least 30 % of the zone's cells are WorldCover tree cover) and OSM orchards / vineyards are a label ("Postojeći zasad
(OSM, stvarni podaci)"); neither changes a score.

**Parked for the agronomist (not implemented):** option (a) of 1.5, treating low-elevation tree cover as acceptable
with a factor 0.8-1.0 instead of removing land cover from the cap.

How this was tested: `20_validate_crops.py` was re-run on the published 23-opština grids (`GEOSAVJET_BORDERS=
geoboundaries`) with three models side by side, same domain, same background cells, same seed: *old* (the published
model; it reproduces the published grids exactly, difference 0 on all 102 595 plantation cells x 7 crops), *new* (the
decision above) and *climate + terrain* (as in 1.3). The evaluation domain now also leaves out the wetland cells, so the
*old* numbers differ from 1.3 in the third digit (vineyard lift 4.4 instead of 4.6). "Coastal" = only plantations and
background in Herceg Novi, Kotor, Tivat, Budva, Bar and Ulcinj. All olive groves are on the coast, so for maslina the
coastal and full numbers are the same.

| Group, scope | n | Model | AUC per polygon (95 % CI) | AUC per ha | Plantation area pogodno | Other land pogodno | Lift | AUC vs farmland only |
|---|---|---|---|---|---|---|---|---|
| Vinova loza, all | 34 | old | 0.81 (0.77-0.85) | 0.89 | 66 % | 15 % | 4.4 | 0.71 |
| | | **new** | **0.78** (0.75-0.82) | 0.75 | **98.5 %** | 34 % | 2.9 | 0.82 |
| | | climate + terrain | 0.77 (0.73-0.81) | 0.73 | 98.5 % | 34 % | 2.9 | 0.77 |
| Vinova loza, coastal | 8 | old | 0.82 (0.78-0.86) | 0.85 | 17 % | 4 % | 4.3 | 0.83 |
| | | **new** | **0.84** (0.81-0.89) | 0.85 | **96 %** | 30 % | 3.2 | 0.91 |
| | | climate + terrain | 0.86 (0.81-0.90) | 0.85 | 97 % | 30 % | 3.2 | 0.90 |
| Maslina (all = coastal) | 51 | old | 0.80 (0.77-0.83) | 0.61 | 5 % | 16 % | 0.31 | 0.71 |
| | | **new** | **0.89** (0.86-0.91) | 0.76 | **81 %** | 57 % | 1.4 (1.2-2.5) | 0.92 |
| | | climate + terrain | 0.89 (0.86-0.91) | 0.76 | 81 % | 57 % | 1.4 | 0.91 |
| Voće jug, coastal | 431 | old | 0.73 (0.72-0.75) | 0.70 | 38 % | 18 % | 2.1 | 0.49 |
| | | **new** | **0.76** (0.74-0.77) | 0.73 | **96 %** | 62 % | 1.5 | 0.82 |
| | | climate + terrain | 0.77 (0.75-0.79) | 0.75 | 96 % | 62 % | 1.5 | 0.79 |
| Voće sjever | 308 | old | 0.88 (0.86-0.89) | 0.88 | 54 % | 9 % | 6.0 | 0.79 |
| | | **new** | **0.87** (0.85-0.89) | 0.88 | **80 %** | 19 % | 4.1 | 0.83 |
| | | climate + terrain | 0.87 (0.85-0.88) | 0.88 | 80 % | 19 % | 4.2 | 0.82 |
| Voće jug, centar | 95 | old / new | 0.51 / 0.51 | 0.54 | 11 % / 14 % | 3 % / 6 % | 4.0 / 2.4 | 0.50 / 0.51 |

False negatives (plantation of at least 0.5 ha with mean score under 40): vineyards 8 → 3, olive groves 28 → 1,
voće jug 97 → 15, voće sjever 4 → 1 (list in `crops.json`, `false_negatives_top`; the remaining ones are out of the
elevation or slope range, e.g. the Nikšić vineyards at 800 m).

What it means, plainly:
- **The olive error of 1.5 is gone.** 81 % of olive-grove area is now "pogodno" (was 5 %), AUC 0.89 (was 0.80), and the
  olive groves are ranked far better against other farmland (0.92 instead of 0.71).
- **The price is a more generous map.** Land the satellite sees as forest now scores on climate and terrain alone, so
  the share of other land that is "pogodno" rises (vineyard opštine 15 % → 34 %, coast 16-18 % → 57-62 %). That is why
  the lift drops (vineyards 4.4 → 2.9) and why the vineyard AUC per hectare falls (0.89 → 0.75): Plantaže no longer
  stands out against the forested hills around it. In the per-polygon AUC vineyards lose a little in the centre
  (0.81 → 0.77) and gain on the coast (0.82 → 0.84).
- **New ≈ climate + terrain.** With land cover out, NDVI (weight 0.10) is the only thing that still "sees" the land,
  and it moves the numbers by at most 0.02. So the result above is mostly not circular, but the honest number to quote
  stays the climate + terrain one (1.3), as before.
- **What the page must say:** a large part of the suitable land is forest. In the rebuilt grids (25 opština), 79-89 % of the listed
  zones per crop carry the "Provjeri na terenu: satelit ovdje vidi drveće" label (see the build note in DATA.md); the
  label and the sentence "Sa satelita se zasad drveća ne razlikuje od šume, pa pokrivač zemljišta više ne obara
  ocjenu, nego ga samo označimo na području." are shown on every crop result.

### 1.8 Limits of the crop test (say these out loud)

- **OSM is not a census.** It shows plantations someone mapped. The north has many small orchards; the coast has big
  mapped olive groves; many real plantations are missing. A missing plantation lands in the background and makes
  our numbers slightly worse, not better.
- **Plantaže dominates the area.** 2 879 of the 2 907 ha of vineyards are in the centre, mostly one estate. That is why
  we also give per-polygon numbers (each vineyard one vote).
- **Untyped orchards** (899 of 982 orchards) were assigned by region; the "voće jug, centar" result shows this guess
  can be wrong.
- **Presence, not quality.** A plantation that exists is not proof that the place is the best place; it is proof that
  farmers judged it workable. Yield data per parcel is not public.
- **Background is not "unsuitable land".** Some background cells are good land that is simply not planted. So AUC
  cannot reach 1.0 even for a perfect model; 0.8-0.9 is a very good value for this kind of test.
- Weights and ranges are still "privremene težine, čeka potvrdu agronoma".

## 2. Solar

### 2.1 Yield vs PVGIS on new independent points

Reference: PVGIS v5.2 PVcalc (EU Joint Research Centre), 1 kWp, 30 deg tilt facing south, 14 % loss, terrain horizon
on. **PVGIS is itself a satellite-based model, not a meter**, but it is the standard EU reference used by banks and
installers.

The model's 6 cloud numbers were fitted on 46 random points (`10_solar_pvgis.py`). None of those are used as test
points here. New points: 2 random land cells per opština with a new seed (20261110), each at least 3 km from all 56
earlier points and from each other (list: `C:\geosavjet-data\derived\validation\solar_points_2026-11.json`), plus the
4 professional sites (2.2). 50 new PVGIS answers, 52 API calls including 2 retries after a dropped connection,
1 s pause between calls, all cached in `C:\geosavjet-data\raw\solar\pvgis`.

Error = model / PVGIS - 1, annual energy (kWh per kWp).

| Point set | n | Mean error | Mean absolute error (95 % CI) | RMSE | Median abs. | 90th pct abs. | Max abs. | Within 5 % | Within 10 % |
|---|---|---|---|---|---|---|---|---|---|
| New random points | 46 | +1.8 % | 4.1 % (3.2-4.9) | 5.1 % | 3.6 % | 9.4 % | 11.2 % | 72 % | 96 % |
| Professional sites | 4 | -2.1 % | 2.6 % | 3.0 % | 2.4 % | | 4.6 % | 100 % | 100 % |
| Earlier 10 named places (recomputed, matches `solar/validation.json`) | 10 | +1.8 % | 3.7 % (2.6-5.0) | 4.2 % | 3.2 % | 5.9 % | 7.6 % | 70 % | 100 % |
| **All independent** | **60** | **+1.5 %** | **3.9 % (3.2-4.7)** | **4.8 %** | 3.4 % | 8.3 % | 11.2 % | 73 % | 97 % |
| (Fitting points, not independent) | 46 | +0.2 % | 4.3 % | 5.0 % | 3.9 % | 7.6 % | 10.5 % | 70 % | 96 % |

By elevation (all 60 independent points):

| Elevation | n | Mean error | Mean absolute error | Max abs. |
|---|---|---|---|---|
| 0-300 m | 16 | -0.8 % | 1.6 % | 3.3 % |
| 300-800 m | 9 | +0.9 % | 3.8 % | 5.8 % |
| 800-1300 m | 16 | +2.6 % | 4.6 % | 11.2 % |
| 1300 m and more | 19 | +2.9 % | 5.3 % | 10.7 % |

Error distribution (60 points, bins of 2 %): -8..-6: 2, -6..-4: 4, -4..-2: 9, -2..0: 8, 0..2: 11, 2..4: 8, 4..6: 8,
6..8: 3, 8..10: 5, 10..12: 2. None outside -12..+12 %.

What it means:
- The new test (4.1 %) is close to the earlier one (3.7 %) and to the fitting set (4.3 %), so the earlier number was
  not luck and the model is not over-fitted.
- In the lowlands, where solar plants are realistic, the model is within 1.6 % on average and never over 3.3 %.
- In the mountains the model is **too optimistic** by about 3 % on average, up to 11 % (worst: Rožaje 974 m +11.2 %,
  Mojkovac 1 711 m +10.7 %, Kolašin 1 947 m +9.8 % with a 36 deg horizon). Likely causes: our clouds use one monthly
  value per cell, while mountain clouds build up in the afternoon; snow is not modelled. The page already says
  "niska pouzdanost" above 1 300 m, and the ±10 % margin in the config covers 58 of 60 points (97 %). An honest
  sentence: "u nizijama ± 2 %, na planinama do + 11 %".

### 2.2 Ranking of four sites chosen by professionals

Montenegro has no large ground plant running yet; these are planned or tendered sites, chosen by engineers and
spatial plans. The site score of the page (`web/src/analysis/solar.ts`, ported line by line to Python, same
`solar/config.json` and `features_r8.json`) was computed for every candidate H3 hexagon (about 73 ha each). Percentile
= share of candidate hexagons with a lower score (ties half); 100 = best.

| Site | Coordinates (source) | Score | Percentile in opština (rank / candidates) | Percentile in Montenegro (n = all candidates) | Best of the 7 hexagons around it: percentile in opština / country |
|---|---|---|---|---|---|
| Briska Gora, Ulcinj (planned up to 262 MW) | 41.9703, 19.3033 (GeoNames 3342539, locality Briska Gora) | 86 | 38 (166 / 272) | **94** | 60 / **99** |
| Velje Brdo, Podgorica (tender 50-100 MW, then 250 MW) | 42.4872, 19.2185 (OSM relation 18280401, centroid) | 81 | 75 (205 / 848) | **89** | 97 / **97** |
| Željezara Nikšić, EPCG 47 MW | 42.7802, 18.9809 (OSM area 211260832, Željezara Toscelik, centroid) | 77 | **89** (220 / 2 075) | 82 | 92 / 86 |
| Rudnik uglja Pljevlja, kop Potrlica / KO Ilino Brdo I (62.5-81 MW) | 43.3246, 19.3556 (OSM node Ilino Brdo) | 69 | 73 (294 / 1 240) | 62 | 95 / 73 |

Coordinate sensitivity (the exact plant outline is not public):
- Hexagons within about 2.5 km (2 rings) of each point, percentile in the country, min / median / max: Briska Gora
  94 / 96 / 100, Velje Brdo 82 / 90 / 98, Nikšić 43 / 84 / 90, Pljevlja 57 / 68 / 80.
- Pljevlja, point on the centroid of the Potrlica pit itself (43.3400, 19.3664, OSM 234457422): score 72,
  89th percentile in Pljevlja, 71st in the country.
- Briska Gora by Global Energy Monitor's "approximate" point (41.9291, 19.2135, which is almost Ulcinj town): score 96,
  74th in Ulcinj, 99th in the country. We use the GeoNames locality instead because the GEM point lies in the town.

What it means:
- Countrywide, the two big southern sites are in the top 6 % (Briska Gora) and top 12 % (Velje Brdo) of all candidate
  land; with their nearest hexagons they are in the top 1-3 %.
- Inside Ulcinj, Briska Gora ranks only in the middle (38th percentile). Ulcinj is the sunniest opština and has many
  hexagons with the same yield; our score then prefers flatter land closer to a road and a settlement
  (terrain 0.72, road 0.69, settlement 0.68 at Briska Gora). Planners chose Briska Gora for reasons we do not model:
  one large state-owned block of land, few owners, distance from tourism. That is an honest difference, not an error.
- Nikšić and Pljevlja are reused industrial land (steelworks, coal pit). Our score does not know about brownfield
  reuse, yet it puts both in the top 11-27 % of their opština.
- Slide sentence: "Sve 4 lokacije koje su izabrali stručnjaci su u gornjih 38 % zemlje po našoj ocjeni, a 3 od 4 u
  gornjih 18 %." Present it as agreement with planners, not as proof of production.

Sources for the sites:
- Briska Gora: Balkan Green Energy News, "Prostor za solarnu elektranu Briska gora proširen do 262 megavata" and
  "Konačno poništen tender za solarnu elektranu Briska Gora" (balkangreenenergynews.com/rs/...); Global Energy
  Monitor wiki "Briska Gora solar farm" (gem.wiki/Briska_Gora_solar_farm); Green Home (greenhome.co.me), location next
  to Šasko jezero; GeoNames 3342539.
- Velje Brdo: Balkan Green Energy News, "Velje brdo PV plant tender to start by year end, could expand to 300 MW";
  Karanović & Partners news item on the Velje Brdo tender; GEM wiki "Velje solar farm"; OSM relation 18280401.
- Nikšić 47 MW: Balkan Green Energy News, "EPCG to install 47 MW solar power plant at Nikšić steelworks" and
  "Montenegro's EPCG launches 47 MW solar power project in Nikšić"; OSM area 211260832.
- Pljevlja: Balkan Green Energy News, "Project underway for 81 MW solar park on coal mine in Montenegro" (Potrlica
  open-pit mine, cadastral unit Ilino Brdo I, 62.5 MW connection / 81.1 MWp); OSM node Ilino Brdo and area 234457422.

### 2.3 Limits of the solar test

- PVGIS is a model too. Agreement with it means "close to the EU reference", not "measured on a roof". A year of
  real meter data from 2-3 systems would be the strongest addition (proposal 6.2 point 4).
- The four sites are planned, not built; nobody knows yet how much they will produce.
- The site score has provisional weights ("privremene težine"); the ranking is only as good as those weights.

## 3. Business location (Poslovna lokacija)

Note, 2026-11-10 (owner decision: "no estimated weights, no invented numbers; better a few answers than many
inaccurate ones"): the AHP mixes were removed. Kafić and restoran now score residents only (Huff, census 2023 spread by
GHSL, as apoteka and market already did); workers, students and visitors in the 1.6 km catchment are shown as plain
OSM counts outside the score. Dostavna baza now scores the count of delivery addresses (OSM shops plus restaurants,
each counted once) reachable within 15 minutes of driving; reachable residents and the 30-minute count are shown as
information.

Note, 2026-11-11 (owner decision): dostavna baza is replaced by pošta. A delivery base is a large logistics
centre that does not belong in a town centre, so the test above could not work for it. Pošta uses the apoteka
pattern: Huff residents (beta 2.0, 1.6 km straight line), rules land_half, has_building, settled, and only existing
post offices (OSM amenity=post_office, 97 in Montenegro) as competitors. The drive-time reach model stays in the code
but no type uses it now. Script: `node data-prep/scripts/20_validate_location.ts`, output `web/public/data/location/validation.json`
and `benchmarks.json`.

Test: every existing OSM place of the type is removed from the competitors, its res-9 hexagon is measured as if the
place were new, and we check whether it lands in the top 20 % of the eligible hexagons of its opština (chance 20 %).
Places in a hexagon the hard rules exclude count as misses. Mean percentile = AUC against a random eligible hexagon.

| Type | Places | Old score (AHP mix) | Hit rate old | New score (measured only) | Hit rate new | AUC old -> new |
|---|---|---|---|---|---|---|
| Apoteka | 191 | residents (unchanged) | 47.1 % | residents | 47.1 % | 0.736 -> 0.736 |
| Market | 1 126 | residents (unchanged) | 42.9 % | residents | 42.9 % | 0.691 -> 0.691 |
| Restoran | 1 437 | residents, workers, students, visitors | 38.8 % | residents | 29.1 % | 0.639 -> 0.589 |
| Kafić | 1 142 | residents, workers, students, visitors | 37.4 % | residents | 27.8 % | 0.649 -> 0.607 |
| Dostavna baza (until 2026-11-10) | 97 | residents, shops, restaurants in 15 min | 10.3 % | shops + restaurants in 15 min | 8.2 % | 0.133 -> 0.124 |
| Pošta (from 2026-11-11) | 97 | | | residents (Huff) | 57.7 % | 0.753 |
| Chance | | | 20 % | | 20 % | 0.5 |

What this means, said plainly: the residents-only score is still above chance for every Huff type, but kafić and
restoran lose about 10 points of hit rate. Cafés and restaurants clearly also live from offices, students and tourists;
we now show those counts instead of mixing them with weights we cannot source. Dostavna baza stayed below chance
because 77 of the 97 existing courier and post places sit in town centres that the truck rules exclude on purpose.
Pošta, the same 97 places scored as a neighbourhood service, is the best-separated type: 57.7 % in the top 20 %
(8 places in excluded hexagons count as misses), AUC 0.753; beta 1 to 3 gives 55.7 to 57.7 %.

Why 15 and not 30 minutes for dostavna baza (measured, both computed): hit rate 8.2 % vs 4.1 %, mean percentile
0.124 vs 0.115 over all 97 places, and 0.601 vs 0.556 over the 20 places that pass the rules.

New medians (50 points): kafić 305 residents (old 338), restoran 204 (old 211), apoteka 1 915 and market 416
(unchanged), dostavna baza 610 delivery addresses within 15 minutes (old unit was 55 141 resident-equivalents),
replaced on 2026-11-11 by pošta 3 453 residents (Huff, 89 places that pass the rules).

## 4. Reproduce

```
C:/geosavjet-venv/Scripts/python.exe -X utf8 data-prep/scripts/20_validate_crops.py   (about 8 minutes)
C:/geosavjet-venv/Scripts/python.exe -X utf8 data-prep/scripts/21_validate_solar.py   (about 1 minute with the PVGIS cache)
node data-prep/scripts/20_validate_location.ts                                         (about 3 minutes, Poslovna)
```

Section 1.7 was run with `GEOSAVJET_BORDERS=geoboundaries` against the 23-opština grids published before the
rebuild. After the rebuild (25 OSM opštine, new model) run it with `GEOSAVJET_CHECK_PUBLISHED=0`, because the published
grids no longer match the old model.

Random seeds are fixed (20261110), so a re-run gives the same numbers. The crop script caches the OSM polygons in
`C:\geosavjet-data\derived\validation\plantations.gpkg`; delete it only if the OSM extract changes.

## Addendum 2026-11-18: grid distance counts only higher-voltage lines

`12_build_solar.py` no longer counts `power=minor_line` (distribution lines) in the distance to the grid. It keeps `power=line` with voltage 35 kV or more where the voltage is tagged (untagged `line` is kept, a tag of "110" is read as kV) and substations that are not `minor_distribution` and not below 35 kV. Power samples fell to 58 315 and `features_r8.json` was rebuilt. The yield model is untouched, so the 60-point result is identical (mean absolute error 3.91 %, max 11.18 %). The site ranking moved a little (percentile in the country, before to after): Briska Gora 93.6 to 93.0, Velje Brdo 88.5 to 89.6, Niksic steelworks 82.3 to 83.3, Pljevlja Potrlica 62.1 to 64.1, Pljevlja mine 70.8 to 72.4, Briska Gora (GEM coordinates) 99.3 to 99.5. The ranking stays labelled "preliminarno": the weights are not confirmed by experts.

## Addendum 2026-11-18: crops on ERA5-Land 1991-2020 with frost, chill, warmth sum and soil

The crop model now reads ERA5-Land 1991-2020 (about 11 km, downscaled with 6.5 C per 1000 m, late frost read up to 3 C colder in cold-air hollows) instead of WorldClim 1960-1990, and has four new weighted factors (late frost 0.07, chill 0.03, soil 0.03, warmth sum 0.02; the old six scaled by 0.85). Precipitation is the 1 km WorldClim pattern times the ERA5-Land change 1961-1990 to 1991-2020, because ERA5-Land rain itself is smoothed over 11 km. The new ranges come from `data-prep/config/varieties.json` v2 (sourced values only, see `agroclimate_note` in `crops.json`); weights stay provisional and were NOT tuned to the OSM plantations. Same script, same polygons, same seed; the published grids were rebuilt with this model and match it cell for cell (re-run 2026-11-19 after the 14-crop rebuild: 0 difference on every plantation cell in all 22 opštine with plantations; until then the script compared the published grids with the pre-2026-11-10 model, which is why the earlier JSON showed no usable check). Polygon AUC with 95 % interval, before (2026-11-10 run) to after:

| Group (OSM polygons) | Climate + terrain | Full model | Climate + terrain without the 4 new factors |
|---|---|---|---|
| Vinova loza (34) | 0.774 [0.733, 0.814] to 0.818 [0.775, 0.855] | 0.784 [0.746, 0.819] to **0.820** [0.779, 0.858] | 0.817 |
| Maslina (63) | 0.889 [0.864, 0.913] to 0.878 [0.850, 0.903] | 0.885 [0.858, 0.910] to 0.871 [0.844, 0.897] | 0.878 |
| Voće sjever (313) | 0.866 to 0.866 | 0.868 to 0.869 | 0.865 |
| Voće jug (587) | 0.722 to 0.728 | 0.710 to 0.715 | 0.726 |

Reading: almost all of the change comes from the 1991-2020 normals, not from the new factors (third column is within 0.003 of the first). Vineyards improve (full model 0.82; the headline 0.81 above was an earlier run), olive groves get a little worse (area-weighted AUC 0.755 to 0.733), both orchard groups stay about the same; all intervals overlap the old ones, so no change is significant. The negative check holds: no cell above 1500 m is "pogodno" or "manje pogodno" for olive, peach or vine. Soil pH ranges (UF/IFAS) now apply to vine, apple, pear, plum and peach, but SoilGrids pH is a coarse global model, so its weight is small (0.03).

Area-weighted AUC tells a different story for vineyards, and it is reported here so the choice of metric is visible: the model used before 2026-11-10 (land cover inside the cap, trees 0.35) reaches an area-weighted AUC of **0.861** [0.773, 0.908], the current full model only **0.752** [0.715, 0.784] (climate + terrain 0.740). By polygon the two are equal (0.823 vs 0.820). We headline the polygon AUC (each plantation counts once) and keep it as the main metric, because it was the metric of every earlier run, not chosen after seeing these numbers: in the area-weighted version two OSM polygons on Ćemovsko polje south of Podgorica (relations 15953218, 1 687 ha, and 15953237, 633 ha) hold 79 % of the 2 949 ha of mapped vineyards, so it mostly measures how the model scores two large estates. The old model scored them higher because they are open cropland, which its land-cover cap rewarded; the owner removed land cover from the cap on 2026-11-10 (it penalised fields that could be planted). So the new model is worse at ranking those two estates and equal on the typical vineyard; for olive the area-weighted AUC moves the other way (0.616 old to 0.733 now).

Jabuka (apple) has a single tagged OSM polygon (0.1 ha, 3 cells). A bootstrap over one polygon resamples the same value 2 000 times, which is why the run of 2026-11-18 printed the degenerate interval [0.898, 0.898]. `20_validate_crops.py` now gives no interval (`ci95` null, `ci_note`) for groups with fewer than 5 polygons; jabuka is not reported as a result anywhere (it is part of "voće sjever").

## Otvoreno pitanje 2026-11-19: hard cap for late frost (owner decision, nothing changed yet)

Late frost (Tmin at or below -2 C after 1 April or 15 April, share of the years 1991-2020) is today one weighted factor (0.07) with no cap, so a warm valley with frequent late frost can still score high: in Kolašin, breskva zones in the Morača valley score 73-84 although late frost after 1 April hits there in at least 30 % of years in every zone (all of them would go with a 30 % cap). The table shows what a cap "score at most 50 when late frost hits in at least X % of years" would remove from the shipped result (50 is below the zone threshold of 60, so the zone disappears). Each crop uses its own date (`late_frost_0401` or `late_frost_0415` in `crops.json`); maslina, lijeska, smokva, nar and mandarina have no late-frost range and are not affected. Zones are the shipped zones of at least 1 ha; a zone's late frost is the mean of the 20 m layer over its good cells (score 60 or more) in its 400 m block. Script: `data-prep/scripts/28_late_frost_evidence.py` (reads the published files, changes nothing).

| Kultura | Datum | Zone >= 1 ha (ha) | Uklonio bi cap >= 30 %: zone / ha | Cap >= 50 %: zone / ha | Opštine koje ostaju bez zona: cap 30 % / cap 50 % |
|---|---|---|---|---|---|
| Vinova loza | 15. 4. | 12 258 (113 128) | 12 / 31 | 0 / 0 | nijedna / nijedna |
| Jabuka | 15. 4. | 19 446 (169 451) | 8 757 / 69 604 | 716 / 4 417 | Mojkovac, Šavnik / nijedna |
| Šljiva | 1. 4. | 17 628 (175 320) | 11 556 / 113 129 | 8 232 / 73 654 | 13 northern opštine / Andrijevica, Berane, Mojkovac, Petnjica, Plav, Rožaje, Šavnik |
| Kruška | 15. 4. | 17 951 (163 006) | 5 564 / 42 276 | 33 / 115 | Mojkovac, Šavnik / nijedna |
| Dunja | 15. 4. | 15 273 (133 082) | 3 321 / 21 821 | 0 / 0 | Mojkovac, Šavnik / nijedna |
| Breskva | 1. 4. | 11 028 (93 096) | 506 / 3 804 | 67 / 266 | Kolašin / nijedna |
| Trešnja (ECOCROP) | 15. 4. | 20 159 (183 187) | 2 421 / 12 645 | 0 / 0 | Mojkovac, Šavnik / nijedna |
| Kajsija (ECOCROP) | 1. 4. | 30 705 (292 876) | 20 444 / 187 275 | 17 997 / 157 721 | 13 northern opštine / Andrijevica, Berane, Mojkovac, Petnjica, Plav, Pljevlja, Rožaje, Šavnik |
| Orah (ECOCROP) | 15. 4. | 15 902 (170 194) | 131 / 1 203 | 0 / 0 | nijedna / nijedna |

The 13 northern opštine for cap 30 % are Andrijevica, Berane, Bijelo Polje, Gusinje, Kolašin, Mojkovac, Petnjica, Plav, Pljevlja, Plužine, Rožaje, Šavnik and Žabljak.

Reading:
- The proposed cap (50 % for breskva, kajsija and trešnja) removes 266 ha of breskva (the Kolašin case, Kolašin keeps some zones), 0 ha of trešnja and 157 721 ha of kajsija (54 % of its zones; 8 northern opštine lose all kajsija zones).
- A 30 % cap for every crop with a late-frost range would empty šljiva in 13 northern opštine, although plums are grown across the north. That points at the 1 April date or the late-frost layer (ERA5-Land at 11 km, read up to 3 C colder in cold-air hollows) being too strict for plum, not at the plum orchards being wrong. A cap for šljiva is not recommended on this evidence.
- Vinova loza and orah are almost untouched at both thresholds.
- Recommendation for the owner: if a cap is wanted, apply it only to breskva and kajsija (the two crops whose sourced late-frost range already uses the 1 April date, apart from šljiva), at 50 %. A cap is a weights decision, so it waits for the owner (and later an agronomist); no file was changed.

### Decision 2026-11-19 (owner): cap applied, new crops hidden

- Applied: breskva scores at most 50 where late frost after 1 April hits in at least 50 % of the years (`late_frost_cap` in `crops.json`; kajsija and trešnja carry the same cap for when they return). Not šljiva. In the rebuilt grids the cap lowered 407 ha of breskva cells (Kolašin 346 ha, Danilovgrad 61 ha, Podgorica 0.1 ha); Kolašin keeps 159 breskva zones, whose late frost is below 50 % (best zone 44.5 %). The browser shows the reason on a capped point ("KASNI MRAZ · OCJENA OGRANIČENA", from `breskva/<opština>.frost.bin.gz`) and the zone's late-frost share in the zone card.
- AUC change from the cap: none at three decimals. Voće jug (526 polygons, full model) stays 0.715 [0.697, 0.731], area-weighted 0.725; vineyards, olive groves and northern orchards are untouched (no cap). The AUC did not move, so the capped cells hold no or almost no OSM orchard cells; this validation therefore cannot tell whether the cap is right, it only shows the cap does not cost accuracy. Published-grid check after the rebuild: 0 difference in all 22 opštine with plantations.
- Hidden: trešnja, kajsija, orah, lijeska, smokva, nar and mandarina have `"status": "uskoro"`. Their profiles, sources and photos stay, but no data is built and the crop grid shows them as "uskoro". Reason: on global ECOCROP ranges alone lijeska came out good on 727 384 ha and kajsija on 563 544 ha (about half of the country), which is not credible. The late-frost table above was made while they were built and is kept as evidence.

## Da li bendovi razdvajaju

The app shows score bands, not exact scores. For each active crop group: share of OSM plantation cells (cells inside mapped plantation polygons) vs share of all candidate cells (background) per band, published model (`bands` in `crops.json`, from `20_validate_crops.py`). A band separates when plantation share is clearly above background share.

| Group | Plantation polygons / cells | vrlo dobro (85+) plant / bg | dobro (70-85) | srednje (55-70) | slabo (<55) |
|---|---|---|---|---|---|
| Vinova loza | 34 / 51 339 | 1.7 % / 11.3 % | 47.4 % / 9.9 % | 48.8 % / 12.2 % | 2.2 % / 66.6 % |
| Maslina | 63 / 8 567 | 73.9 % / 32.2 % | 6.0 % / 7.6 % | 1.8 % / 1.9 % | 18.3 % / 58.3 % |
| Voće sjever | 313 / 2 169 | 67.5 % / 9.7 % | 8.3 % / 2.5 % | 6.0 % / 2.9 % | 18.3 % / 84.9 % |
| Voće jug | 587 / 16 788 | 77.3 % / 30.2 % | 13.9 % / 8.1 % | 1.1 % / 2.5 % | 7.7 % / 59.2 % |
| Jabuka | 1 / 3 | no evidence | | | |

- Vinova loza: "slabo" separates well (2 % of vineyards vs 67 % of background), but "vrlo dobro" does not: real vineyards sit in "dobro" and "srednje", and the top band holds fewer vineyards than background. The app legend says so. Reason is probably that existing vineyards are on terrain the model scores lower, or that the model rewards sites where nobody has planted; not resolved.
- Maslina, voće sjever, voće jug: "vrlo dobro" separates clearly (2.3x, 7x, 2.6x background); "slabo" holds few plantations. "dobro" and "srednje" are thin and do not separate much, so read them as "not the best, not bad".
- Jabuka: one OSM polygon (3 cells), no validation possible.
- Limits: OSM plantations are incomplete and exist where people already planted, so this is a plausibility check, not proof of yield.
