# Mask v2 and suitability model v2: design

Date: 2026-12-06. Owner: Vasilije. Status: approved by the owner 2026-12-06.
Research behind it (all committed in 0b9235f): docs/research/2026-12-05-mask-sources.md, -fao-sys.md, -me-vine.md,
-me-coast.md, -me-fruit.md, -data-layers.md.

## 1. Intent

Farmers see "good zones" for 14 crops in every municipality. Two problems make that advice less trustworthy than it
should be:

1. Good zones still land on ground where nothing can ever be planted: graveyards, church, school and hospital grounds,
   national parks, roads, town building land, buildings OSM does not have.
2. The score is a weighted mean with guessed weights and partly guessed ranges ("privremene težine"). Local studies
   contradict several ranges (vine pH, rain, warmth; peach bloom frost; quince, hazel, apricot frost values).

Goal: remove everything unplantable, and grade each crop by the published FAO land-evaluation method with limits taken
from FAO-family tables and Montenegrin and Balkan studies, each limit carrying its source. The advice should hold up
when an agronomist reads the sources.

## 2. Goals, non-goals, anti-goals

Goals
- Hard mask of every land use where planting is impossible or forbidden, country-wide, built into the suitability build.
- FAO limitation + square-root scoring with per-crop class limits and a source per limit.
- New climate base (CHELSA 1 km), rock-outcrop (CORINE), regional soil (HWSD v2).
- FAO classes on the map: zones = S1 (index > 75); S2 (50-75) shown lighter as "pogodno uz ograničenja".
- The popup names the limiting factor ("najviše ograničava: ...").

Non-goals (owner, 2026-12-06)
- No new accuracy study, no hand-labelled check set, no official-vinogorje validation layer. The existing
  20_validate_crops.py runs once after the rebuild only as a smoke test (it costs no owner time).
- No request to the University of Montenegro for the national soil profiles (not public; owner: skip).
- No ownership data. Ownership stays on emapa.me via the existing link.

Anti-goals
- A limit with no source presented as sourced. Where we chose a value ourselves it says "procjena".
- Calling regional-study limits "FAO". Each crop says which source family its limits come from.
- Tuning limits to the OSM plantations.
- Silent substitutes: if a layer is missing for a cell, that criterion drops out and the popup says what we do not see.

## 3. Constraints

- Real data only, sources cited (CLAUDE.md). Copy in Bosnian ijekavica, voice rules as in CLAUDE.md.
- All analysis maths stays in data-prep/geosavjet (scoring.py, layers.py) and the browser reads prepared files.
- Raw downloads in C:\geosavjet-data, never in Git or OneDrive. Licences: CHELSA CC0, EPA protected areas CC0,
  CORINE free with attribution, HWSD v2 CC BY-NC-SA 3.0 IGO (owner accepts: derived soil layer shared under the same
  licence, attribution in "Kako znamo"), Overture/OSM ODbL, eMapa under TELETEH's permission (written 2026-12-03,
  confirmed in person and by phone by A. Shekhovtsov: we may use what we need).
- UI changes (legend classes, popup lines) wait for the owner's approval of Pencil screens (CLAUDE.md gate).
- CPU budget: one heavy job at a time, idle priority (memory: cpu-budget).

## 4. Approaches considered

Masking
- A1: extend the OSM mask, add Overture buildings, roads, protected areas. Fast, no town boundary.
- **A2 (chosen by owner): A1 plus official building land from the national spatial plan (PPCG 2040 on eMapa).**
- A3: GHSL 1 km urban cells as towns. Rejected: removes gardens and town-edge fields, 1 km too coarse.

Model
- **B1 (chosen by owner): FAO land evaluation (Sys et al. 1991/1993): limitation method + square-root parametric
  index, class limits per crop.**
- B2 (used only as a source of limits, per owner): Montenegrin and Balkan studies. None of them gives usable weights
  (me-vine, me-coast, me-fruit), so they change limits, not weights.
- B3: statistical model trained on plantations. Rejected: black box, learns planting history, 34 vineyards.

## 5. Part A: mask v2

### 5.1 Hard mask (cell removed, never scored, never a zone)

Kept from today: OSM public green (public_green.py), OSM buildings and built land use, WorldCover water/built share,
snow, wetland, canyon, Piva reservoir rule.

Added:
1. OSM polygons: amenity=grave_yard, place_of_worship (church grounds), school, kindergarten, university, college,
   hospital, clinic, prison, police, fire_station, townhall, marketplace, bus_station, parking, fuel;
   aeroway=aerodrome, apron, runway, helipad; military=*; landuse=brownfield; man_made=wastewater_plant, works,
   tailings_pond; power=substation, plant, switchgear, generator (solar parks). Owner decision: church grounds and
   graveyards masked.
2. Overture/Microsoft building footprints (377,680, C:\geosavjet-data\raw\overture-buildings\mne_buildings.parquet).
   They also count as "houses" for the yards rule where they match its size test.
3. Roads and railways (OSM lines), buffered by half the carriageway + 1 m (Zakon o putevima Član 2 tač. 31).
   Width from the OSM `width` tag, else: motorway/trunk/primary lanes x 3.5 m (lane width procjena), secondary 4.5 m,
   tertiary 4 m, residential/unclassified/service 3 m, track 2.5 m (class medians, mask-sources 1.4). A cell goes when
   its centre lies in the buffer (same cell-centre rule as today). The road protection belt is not masked.
4. Rivers and canals (OSM waterway=river/canal lines, buffered by `width`/2 when tagged).
5. Protected areas from the EPA registry file (data.gov.me, CC0; do not mix with the WIS outlines):
   - All 5 national parks, whole area (owner decision 2026-12-06: "NP cannot be farmable"). Note for the owner: the
     law allows farming in the sustainable-use zone with the park's consent, and some existing farmland lies inside
     the borders (for example near Lake Skadar). The build report lists the hectares of WorldCover cropland and OSM
     vineyards/orchards removed by this rule so the cost is visible.
   - Strogi rezervat and posebni rezervat (Zakon o zaštiti prirode Član 21, 23).
6. Building land: PPCG 2040 layer `ppcg_namjena`, class "Građevinsko područje naselja - gradske površine", from eMapa
   (downloaded with the owner's session in C:\geosavjet-data\secrets\emapa-session.txt, which may need a refresh).
   Masked, except house-yard cells under the existing yards rule (2026-12-02: a yard next to a house stays).
   "- seoske površine" (village building land) is NOT masked: it holds most village gardens and orchards; the popup
   shows a label instead. If the layer cannot be downloaded, the build stops this step and reports it; nothing
   replaces it silently.

### 5.2 Labels only (cell stays, popup says what applies)

- "Građevinsko područje sela: provjeri namjenu u planu" (PPCG seoske površine).
- Park prirode, spomenik prirode, predio izuzetnih odlika, Emerald sites (WIS), potential protected areas (WIS).
- Monastery estates (OSM amenity=monastery): "manastirsko imanje" (many farm).
- Drinking-water protection zones (WIS): "zona zaštite izvorišta, provjeri pravila za đubrenje".

### 5.3 Where the mask lives

The mask moves from the post-cut script (31_mask_public_green.py, which cuts a backup of finished results) into the
build: one 20 m mask raster per category, read by layers.py and applied in scoring.hard_mask. The suitability build
then writes final grids directly. Per-municipality flag files tell the popup why a cell is masked (today public.bin.gz
and built.bin.gz; v2: one uint8 reason code per cell: 0 none, 1 public green, 2 building or built land, 3 church or
graveyard, 4 institution or technical land, 5 road or railway, 6 national park or reserve, 7 town building land).
Labels (5.2) are a second uint8 code file. 31_mask_public_green.py is kept only for its --verify comparison, then
retired once v2 ships.

## 6. Part B: suitability model v2

### 6.1 Method

For each crop and each criterion, the config holds class limits S1 / S2 / S3 / N with a source and a mark (O, S,
procjena) per limit, in the shape of the Sys tables.

1. Rating per criterion (0-100): linear interpolation through the class limits: 100 at the ideal, 85 at the S1/S2
   limit, 60 at S2/S3, 40 at S3/N, 0 at the outer N limit (scale of Yossif et al. 2021 Table 1, which reads the Sys
   header; fao-sys 1.5). The alternative scale 80/60/40/20 (Zabel et al. 2025) is noted, not used.
2. Climate index: square-root method over the climate criteria of that crop:
   CI = Rmin x sqrt(product of the other climate ratings / 100 each).
3. Land index: square-root method over [CI, terrain criteria, soil criteria]:
   I = Rmin x sqrt(product of the other ratings / 100 each).
   The two levels follow M1/M2 practice (climate as one rating inside the land index, fao-sys 1.4). The 16.67 + 0.9 CI
   conversion is NOT used: its ends are unverified and the literature applies it inconsistently. Using CI directly is
   our choice (procjena) and is written so in "Kako znamo".
4. Final class: S1 > 75, S2 50-75, S3 25-50, N < 25 (Azadi & Baghernejad 2018, citing Sys 1991). Zones = S1.
5. Explanation: the criterion with Rmin is the zone's limiting factor; the popup shows it in one plain line.
6. Kept outside the index: hard masks (part A), canyon (no score), forest cap for the 7 crops that carry it.
   The old weighted mean, the global weights and the separate elevation/slope/cold/warmth cap go. NDVI leaves the
   score (it describes today's vegetation, not land suitability; it stays in Moja parcela).
7. Too many criteria push the index down (every rating under 100 multiplies in). Rule: a crop uses only criteria
   that a source gives limits for, and at most about 8 in the land index; climate criteria sit inside CI.

### 6.2 Criteria and layers

| Group | Criterion | Layer (new in bold) |
|---|---|---|
| Climate | min temperature of coldest month or mean yearly minimum | **CHELSA v2.1 bio6 / tasmin 1981-2010, 1 km**, lapse-adjusted to the 20 m DEM as today |
| Climate | growing-season mean temperature | **CHELSA tas Apr-Oct** |
| Climate | heat sum (GDD10 Apr-Oct, vine; other crops where sourced) | **CHELSA gdd10** or computed from CHELSA monthly tas |
| Climate | late frost share in bloom window | ERA5-Land 1991-2020 (kept, as today) with cold-air hollow correction; windows fixed per crop (6.3) |
| Climate | chill portions | ERA5-Land (kept) |
| Climate | annual or seasonal rain | **CHELSA pr** monthly (replaces the WorldClim v1 pattern); vine uses Apr-Oct and September rain |
| Climate | relative humidity | kept |
| Terrain | slope | Copernicus DEM (kept) |
| Terrain | elevation (only where a local source gives a limit, e.g. vine 450-550 m) | DEM (kept) |
| Terrain | aspect (vine whites above ~350 m: S/SW required, Savić & Vukotić 2018) | DEM (kept) |
| Soil | rock outcrop and stony land | **CORINE 2018 class 332 = N, 333 = S3**, 25 ha minimum mapping unit stated |
| Soil | rootable depth class, CaCO3, drainage (regional) | **HWSD v2**: used as a soft rating only where a unit is at least 80 % Leptosol, and as lowered confidence elsewhere; label "tipična tla ovog kraja" |
| Soil | pH | SoilGrids (kept, low confidence) |

Not used (data-layers report): SoilGrids depth to bedrock (says deep soil on karst), WorldCover bare class for stones,
E-OBS, WorldClim 2.1, Pelletier 2016. National soil profiles: not public, skipped (owner).

### 6.3 Per-crop limits (sources)

The builder fills the per-crop tables from the research files; every row cites them. Corrections already found:

- vinova_loza: pH ok upper edge 8.0 -> at least 8.5, ideal up to 7.5 (Ćemovsko polje pH 8.1, CaCO3 89.9 %, M7);
  no CaCO3 or stone penalty for vine; annual rain ok edge 2000 -> about 2300 mm or switch to Apr-Oct rain (zoned
  vinogorja 2150-2210 mm); growing-season mean ideal up to 22 C for the dark/late group; elevation ideal to
  ~450-500 m, ok to 700 m (2017 zoning draft); S/SW aspect above ~350 m for whites.
- maslina: Bienes et al. 2018 olive table (Mediterranean, rainfed; VF/F = S1, SF = S2, U = S3, VU = N); add a winter
  minimum and a pH range from it; no annual-rain upper penalty (Montenegrin olive zone 1652 mm, IOC 2012); summer
  drought instead.
- mandarina: Neretva values: -10 C no damage on Poncirus, below -10 C branch death, -14.5 C tree kill; pH 8.1-8.2
  fine; groundwater at least 1 m down. Not the CropSuite citrus file (tropical orange).
- smokva, nar: hardiness values moved to the same "mean yearly minimum" metric as mandarina (me-coast).
- breskva: late-frost window starts 11 March, the earliest full bloom (full bloom 11-19 March at Plantaže, Prenkić et
  al. 2011).
- dunja: late-frost window starts 15 May (full bloom mid-May).
- kajsija: full-bloom 90 % kill -5.6 C (Penn State/WSU table), not -4.4 C.
- lijeska: no strict Jan-Mar female-flower cap at -3/-5 C (Ilić et al. 2025).
- All fruit: late-frost classes from the Serbian zoning (Keserović et al.): damage in < 20 % of years = S1, 20-40 % =
  S2, > 40 % = N.
- Other limits: Sys-family tables where the fao-sys report found them (olive, citrus, peach, apple: S only), else the
  regional studies, else the existing sourced values in varieties.json. A crop's "Kako znamo" names its source family.

If the owner later obtains Sys 1993 (ResearchGate in his browser), a follow-up task replaces S-marked values with O.

### 6.4 Outputs and the browser

- Same files as today (per crop and municipality .bin.gz scores, zones JSON, overview, all.bin.gz), so the browser
  code changes are small: thresholds and labels.
- New thresholds everywhere the code says 60/40 (zones.GOOD_THRESHOLD, WEAK_THRESHOLD, outputs.py, web
  templates.ts scoreBand, popup.ts, topzones.ts, advice.ts, overlay.ts, best-areas.ts): zones at > 75; bands
  S1 "vrlo pogodno" > 75, S2 "pogodno uz ograničenja" 50-75, S3 "manje pogodno" 25-50, N below.
- Zone JSON gains `limiting` (criterion id) and `class` per zone; cell-level limiting factor in a small uint8 file per
  crop and municipality, so a click anywhere can name it.
- "Kako znamo" text per crop: source family, CHELSA/CORINE/HWSD attribution, what we do not see (field soil depth,
  stones under 25 ha, wells, groundwater, small frost hollows).
- UI: legend with the new classes, popup line "najviše ograničava: ...", mask reason lines. Pencil screens first.

## 7. Order of work

1. Mask v2 data (5.1, 5.2): downloads, mask rasters, reason codes. Owner action: refresh the eMapa session if the
   PPCG download fails.
2. New layers: CHELSA, CORINE, HWSD into layers.py.
3. Config v2: per-crop class limits with sources (the biggest task; one worker per crop group).
4. Scoring v2 in scoring.py + build changes (mask inside, limiting factor out). Tests.
5. Rebuild all 14 crops, smoke test with 20_validate_crops.py, report hectares per class before/after per crop.
6. Pencil screens for legend and popup lines; owner approval.
7. Browser changes, tests, build.
8. Owner preview; deploy only on his word.

## 8. Left to the builder

- Exact OSM width medians by highway class, code layout of the new layer loaders, tests.
- Paging of WIS WFS requests, reprojection details, CHELSA lapse-rate handling (reuse agroclimate.py).
- Per-crop choice of the 6-8 criteria inside the index, within 6.1 rule 7, documented per crop.

## 9. Owner calls recorded

- Masking: A2. Church grounds and graveyards masked, monasteries labelled. Whole national parks masked.
  TELETEH permission covers the PPCG/PUP layers. CHELSA, CORINE, HWSD (share-alike accepted) added. No soil request.
- Model: B1 with local limits from B2 sources. Zones = FAO S1 (> 75), S2 shown lighter. No accuracy study.
- Confirmed by the owner 2026-12-06: village building land labelled, not masked; yards inside town
  building land stay (2026-12-02 rule); NDVI leaves the score; CI used directly (no 16.67 + 0.9 CI conversion).
- 2026-12-06: slope for all 14 crops is "full score up to 15 deg and zero at 30", linear in between (s1 17.25, s2 21,
  s3 24), procjena; the sourced slope classes stay in the limits docs.
- 2026-12-06: R1 (Keserović) fruit elevation bands shifted up for latitude, Hopkins 1 deg = ~120 m: +180 m for the
  hilly-district crops, +290 m for breskva and kajsija (docs/research/2026-12-06-limits-fruit.md 5.10), procjena.

## 10. Builder-check answers (2026-12-06, orchestrator's calls unless marked owner)

1. Late frost: per crop, the layer counts the years with Tmin at or below that crop's sourced 10 % kill temperature at
   full bloom (varieties.json, corrected kajsija -5.6 C at 90 % is a different stage and is not the threshold), inside
   that crop's bloom window (breskva from 11 March, dunja from 15 May, both at full bloom, others as sourced). Classes from Keserović: < 20 % of
   years S1, 20-40 % S2, > 40 % N. This needs a new ERA5-Land export (23_export_era5_land.py + agroclimate.build), a
   separate task before config v2. late_frost_cap is dropped: the frost criterion inside the index replaces it.
2. Crops (owner): kajsija and lijeska get v2 limits and are built and shown again; all 14 crops are built.
3. Zones (owner, option b): S1 (> 75) areas are listed first. A municipality with no S1 zone lists its S2 (50-75)
   areas as zones, marked "pogodno uz ograničenja" with the limiting factor. find_zones runs at 50 with a class per
   zone; S1 ranks before S2; the 1 ha headline and nearest-municipality rules count S1 first, then S2.
4. Cold: the v2 cold criterion uses the Sys metric, mean minimum of the coldest month, from CHELSA bio6 (1 km,
   lapse-adjusted). Crops whose sources give only absolute hardiness use the ERA5-Land mean yearly minimum shifted per
   cell by (CHELSA bio6 minus ERA5 coldest-month minimum), marked procjena. Limits are never widened to fit known
   groves; if documented groves come out N, the build report says so and the owner sees it.
5. Yards inside town building land: a cell stays only under the existing yards rule (OSM garden/grass within 15 m of a
   house, or the apartment-ring rule). Everything else in "gradske površine" is masked, as the owner said towns are
   not plantable.
6. Confidence v2: the lowest of three: zone size (as today), number of criteria dropped for missing data (0 visoka,
   1 srednja, 2+ niska), HWSD unit at least 80 % Leptosol (at most srednja). n_clear leaves confidence with NDVI.
7. Masked cells write 255 (no data) in every score file; the reason-code file explains a click. The 100 m overview
   masks a cell by the 13-of-25 rule, as for canyon and public green.

## 11. Follow-up project (owner, 2026-12-06, separate brainstorm)

Moja parcela redesign with Pencil (pen.dev) and the design skills: the owner likes the look but finds it overwhelming
(too many cards and too much information), and the "draw the parcel border" option appears in several cards.
NDVI lives there. Not part of this design.
