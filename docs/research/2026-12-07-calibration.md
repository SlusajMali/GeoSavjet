# Calibration of the v2 crop criteria on observed plantations (2026-12-07)

Owner decision 2026-12-07 (Vasilije): "Make the floors and all criteria slightly more suitable for these plants. Most
Montenegrins, and I know this from my own experience, grow lots of plants up north without any issues. ... My
grandparents up north have plums in 3 different municipalities and they're great."

Every changed edge is marked `procjena` and its `note` in data-prep/config/crops.json says
"kalibrisano na zasadima (vlasnik 2026-12-07)" with the edges before and after. Commits 34f6d24 (calibration and floors) and 24d6be0 (vine aspect floor).

## 1. Observed plantations

The OSM polygons of data-prep/scripts/20_validate_crops.py (cache C:\geosavjet-data\derived\validation\plantations.gpkg),
rated cell by cell (20 m) inside the build's domain: not canyon, not hard-masked, no mask v2 reason (mask of
2026-12-06, before d2-fields). There is no per-species set for plum, pear, quince or peach; only:

| Group | OSM tag | Cells |
|---|---|---|
| vinova_loza | landuse=vineyard | 50 208 |
| maslina | trees=olive_trees | 8 324 |
| voce_sjever | untyped orchards, northern municipalities (best of jabuka, sljiva, kruska, dunja) | 2 147 |
| voce_jug | untyped orchards, coast and centre (best of maslina, breskva) | 16 566 |

Values on the observed cells (percentiles 5 / 10 / 25 / 50 / 75 / 90 / 95):

- voce_sjever elevation 696 / 707 / 786 / 920 / 1011 / 1100 / 1151 m; plum frost share 0.33 / 0.40 / 0.46 / 0.50 /
  0.57 / 0.62 / 0.64; June-August mean 16.4 / 16.7 / 17.5 / 18.1 / 18.8 / 19.8 / 19.9 C.
- maslina slope 5.7 / 7.6 / 10.8 / 14.9 / 19.8 / 25.6 / 28.6 deg.

## 2. What held the observed cells below S2

- Plum, north: the bloom-frost share (0.89 of the cells below 60). The frost share counts years with ERA5-Land Tmin at
  or below the 10 % flower-kill temperature (-2.2 C, R9); the orchards sit at a median share of 0.50 and still bear.
- Apple, pear, quince, north: elevation (0.32 to 0.59 of the cells), the orchards lie above their bands.
- Olive groves: slope (0.21). The groves are terraced; the 20 m DEM sees the hillside.
- Southern orchards: CORINE 333 (0.14), all of it one 90 ha polygon in Kotor (OSM w1228861485).

## 3. Changes

| Crop, criterion | Before | After | Why |
|---|---|---|---|
| sljiva frost | ideal 0.1, s1 0.2, s2 0.4, s3 0.4, n 1.0, floor 40 | ideal 0.4, s1 0.62, s2 0.8, s3 0.8, n 1.0, floor 60 | s1 = 90th percentile of the northern orchards |
| sljiva summer | ideal 19.5, s1 20, s2 21, s3 22, n 25.25, floor 40 | ideal 20, s1 22, s2 23, s3 24, n 27.25, floor 60 | owner: S1 edge at least 22 C; ideal = top of the Krpina band |
| sljiva elevation | ideal 380-580, s1 280-680 | ideal 380-920, s1 280-1100 | median and 90th percentile of the northern orchards; s2, s3, n unchanged |
| kajsija frost | floor 40 | floor 60 | owner |
| jabuka, kruska frost, chill, warmth; dunja frost, chill_hours; tresnja frost, chill; orah frost, chill_hours; lijeska chill_hours | no floor | floor 60 | owner; none of these factors kills the tree (the kill temperatures are flower kill) |
| vinova_loza aspect | no floor | floor 40 | orchestrator call 2026-12-07 (d2-fields: 22 407 ha of vine land N on aspect alone, 723 ha in Podgorica): a north-facing slope lowers vine land at most to S3 |
| maslina slope | s1 17.25, s2 21, s3 24, n 30 | s1 20, s2 26, s3 29, n 35 | 75th and 90th percentile of the olive groves; ideal 15 unchanged |

Not changed:

- Winter-cold limits (olive, fig, pomegranate, mandarin `abs_min`), so the kill limits stay.
- The upper elevation bands of apple, pear and quince: land above a crop's band stays as it was.
- The rock class map: CORINE 332 bare rock stays N. CORINE 333 stays 40, because only one polygon asks for more.

## 4. Effect on the observed cells (share S2 or better, before / after)

| Group | Before | After | S1 after |
|---|---|---|---|
| vinova_loza | 0.978 | 0.978 | 0.977 |
| maslina | 0.793 | 0.905 | 0.682 |
| voce_sjever | 0.709 | 0.957 | 0.632 (plum) |
| voce_jug | 0.783 | 0.818 | 0.739 |
| voce_jug without the Kotor polygon | 0.905 | 0.946 | 0.854 |

## 5. Mountains

Over 1500 m (100 m overview cells, masked as in the build, scored with the calibrated crops.json): maslina, breskva and
vinova_loza share S2 or better 0.0000, S3 0.0000; sljiva S2 or better 0.0000, S3 0.2078 (its s2 edge stays 1472 m).

## 6. Hectares

Before and after per crop for podgorica, bijelo_polje, berane, pljevlja, bar and cetinje, and plum in the north:
.orch/reports/d1-calib.md section 3 (cache rescored on one mask; scratch builds in C:\geosavjet-data\derived\d1-check\build).
