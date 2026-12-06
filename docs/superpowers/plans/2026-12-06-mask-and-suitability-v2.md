# Mask v2 and Suitability v2 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Remove every unplantable cell from the crop results and replace the weighted-mean score with the FAO
limitation + square-root index, per-crop class limits with sources, new climate (CHELSA), rock (CORINE) and soil
(HWSD v2) layers, FAO classes on the map and the limiting factor in the popup.

**Architecture:** Part A builds two country-wide 20 m uint8 rasters (mask reason, label) from OSM, Overture, EPA,
WIS and eMapa PPCG, read by `layers.load_stack` so the masking happens inside the suitability build. Part B adds the
new layers, replaces `scoring.score_cells` with `score_cells_v2` (ratings per criterion from class limits, climate
index, land index), moves thresholds to 75/50/25, rebuilds all 14 crops, then changes the browser after Pencil
screens are approved.

**Tech Stack:** Python 3.13 (C:/geosavjet-venv/Scripts/python.exe), geopandas, pyogrio, rasterio, shapely, numpy,
pytest, Google Earth Engine (project geo-savjet); web: Vite + TypeScript, vitest, MapLibre.

**Spec:** docs/superpowers/specs/2026-12-06-mask-and-suitability-v2-design.md (read it with this plan; section 10
holds the builder-check answers, section 9 the owner calls).

## Global Constraints

- Real data only: every limit in crops.json carries `source` and `mark` ("O", "S" or "procjena"); no value from memory.
- All analysis maths in data-prep/geosavjet; the browser reads prepared files only.
- Raw downloads under C:\geosavjet-data (never in Git or OneDrive). Secrets: C:\geosavjet-data\secrets\emapa-session.txt, never printed or committed.
- User-facing text: Bosnian, Latin script, ijekavica, "vazduh" not "zrak", full day names, no em dashes, never "AI".
- Masked cells are 255 (no data) in every score file; the reason file explains them.
- Classes on the final index: S1 > 75, S2 50-75, S3 25-50, N < 25. Ratings per criterion: 100 ideal, 85 at S1/S2, 60 at S2/S3, 40 at S3/N, 0 at the outer N limit.
- Zones: find at index >= 50, class per zone, S1 zones rank before S2; a municipality with no S1 lists its S2 zones.
- 14 crops built and shown (kajsija and lijeska lose "status": "uskoro").
- Do not touch web/public/img/crop_*.jpg (forbidden).
- Commits on feature/v2, one per finished task, no Claude/Co-Authored-By trailers (owner rule 2026-11-27). Never push.
- CPU: one heavy job at a time, run long Python at idle priority (`start /low` or PowerShell `ProcessPriorityClass Idle`).
- UI code (Task B9) starts only after the owner approves the Pencil screens of Task B8.
- Python tests: `cd data-prep && C:/geosavjet-venv/Scripts/python.exe -m pytest -q`; web: `cd web && npm test && npm run build`.

## Review Focus

1. A municipality with no cell >= 50 for a crop: zone list empty, honest "nema zona", nearest municipality offered (test in Task B6).
2. A cell where one layer is NaN (sea edge of CHELSA, no HWSD unit): that criterion drops out, the index is computed from the rest, confidence drops one level; the cell is never 0 because of missing data (test in Task B4 and B6).
3. The PPCG building-land file missing or empty: the mask build stops with a clear message; it never writes a mask without town land silently (test in Task A3).
4. Overlapping reasons (a graveyard inside a national park, a road through a park): one deterministic reason code by priority (test in Task A2).
5. A click on a masked cell in the browser: popup shows the reason line, never a score or a zone (test in Task B9).

---

## Part A: mask v2

### Task A1: Fetch protected areas, WIS layers and PPCG building land

**Files:**
- Create: `data-prep/scripts/34_fetch_mask_sources.py`
- Create: `data-prep/tests/test_fetch_mask_sources.py`

**Interfaces:**
- Produces (files): `C:\geosavjet-data\raw\mask\epa_protected.gpkg` (EPA registry, layer `areas`, columns `nazivzpd, vrsta_zp, kat_zp, iucn_kat`, EPSG:32634);
  `wis_emerald.gpkg`, `wis_potential.gpkg`, `wis_water_protection.gpkg` (EPSG:32634);
  `ppcg_namjena.gpkg` (columns `klasa`, geometry, EPSG:32634) holding at least the classes
  "Građevinsko područje naselja - gradske površine" and "Građevinsko područje naselja - seoske površine".
- Produces (functions): `wfs_pages(base: str, type_name: str, page: int = 300) -> gpd.GeoDataFrame` (pages with `count`/`startIndex` until a short page).

Sources and endpoints: docs/research/2026-12-05-mask-sources.md sections 1.1, 1.2 (EPA zip URL on data.gov.me; WIS
`https://wis.gov.me/geoserver/wfs` typeNames `uzv:protected_area_a_v`, `uzv:potencijalna_zasticena_podrucja_v`, the
water-protection layer named there). PPCG: eMapa `ppcg_namjena` via the `/api/ppcg/...` endpoints in the cached JS
(`C:\geosavjet-data\raw\emapa-recon\js`), with the session handling of `scripts/31_emapa_parcel_tiles.py`
(Turnstile session file). Read the EPA shapefile without the broken `opisgranic` field.

- [ ] **Step 1: Write the failing test** `test_wfs_pages_stops_on_short_page` with a fake fetcher returning 300, 300, 12 features; assert 612 rows and 3 calls with `startIndex` 0, 300, 600.
- [ ] **Step 2: Run** `C:/geosavjet-venv/Scripts/python.exe -m pytest data-prep/tests/test_fetch_mask_sources.py -q`. Expected: FAIL (module missing).
- [ ] **Step 3: Implement** `wfs_pages` (fetcher injectable) and the script main: EPA zip, three WIS layers, PPCG. Each writes its gpkg; an existing file is skipped unless `--refresh`. PPCG failure (session expired, 403) exits code 2 with "eMapa sesija istekla: osvježi C:\geosavjet-data\secrets\emapa-session.txt" and writes nothing.
- [ ] **Step 4: Run tests.** Expected: PASS.
- [ ] **Step 5: Run the script** at idle priority. Expected: 5 gpkg files; print feature counts (EPA 76, Emerald 32, potential 53) and PPCG class counts. If PPCG exits 2, report BLOCKED to the orchestrator (owner refreshes the session).
- [ ] **Step 6: Commit** `feat(mask): fetch protected areas, WIS layers and PPCG building land`.

### Task A2: Mask classifier and reason priority

**Files:**
- Create: `data-prep/geosavjet/mask_v2.py`
- Modify: `data-prep/geosavjet/public_green.py` (extract `yard_cells`)
- Test: `data-prep/tests/test_mask_v2.py`

**Interfaces:**
- Consumes: `public_green.read_osm`, `public_green.classify`, `public_green._burn`, `public_green._distance`.
- Produces:
  - `REASONS = {1: "javno_zelenilo", 2: "zgrade", 3: "groblje_crkva", 4: "ustanova_tehnicko", 5: "put_pruga", 6: "nacionalni_park_rezervat", 7: "gradsko_gradjevinsko", 8: "satelit_voda_izgradjeno"}`
  - `PRIORITY = (6, 7, 3, 4, 1, 2, 5)` (first match wins; 8 is set in the build, Task B7)
  - `LABELS = {1: "seosko_gradjevinsko", 2: "park_prirode_spomenik", 3: "emerald", 4: "potencijalno_zasticeno", 5: "manastir", 6: "zona_izvorista"}`, same first-match rule in key order.
  - `ROAD_WIDTH_M = {"motorway": 7.0, "trunk": 7.0, "primary": 7.0, "secondary": 4.5, "tertiary": 4.0, "residential": 3.0, "unclassified": 3.0, "service": 3.0, "track": 2.5}` (motorway/trunk/primary = 2 lanes x 3.5 m, procjena) and `RAIL_WIDTH_M = 3.0` (procjena).
  - `road_buffers(lines: gpd.GeoDataFrame) -> gpd.GeoSeries`: buffer = width/2 + 1.0 m; width from a numeric OSM `width` tag when present, else `ROAD_WIDTH_M`; other highway classes are not buffered.
  - `osm_reason_geoms(df_polys: gpd.GeoDataFrame) -> dict[int, gpd.GeoSeries]` for codes 3 and 4 with the tag lists of spec 5.1 item 1 (amenity=monastery goes to label 5, not a reason).
  - `public_green.yard_cells(classes: dict, shape, transform) -> np.ndarray` (bool): soft cells within `YARD_M` of a house plus apartment-ring cells nearer a house than an apartment block; `build_mask` keeps its output unchanged by using it.
  - `burn_codes(geoms_by_code: dict[int, gpd.GeoSeries], order: tuple[int, ...], shape, transform) -> np.ndarray` (uint8, 0 = none).

- [ ] **Step 1: Write failing tests:**
  - `test_priority_park_wins_over_graveyard`: a graveyard square inside a national-park square -> 6; outside the park -> 3.
  - `test_road_buffer_widths`: a secondary road line -> buffer half-width 3.25 m; `width="10"` -> 6.0 m; `highway=path` -> no geometry.
  - `test_monastery_is_label_not_reason`: amenity=monastery polygon -> label 5, reason 0.
  - `test_yard_cells_unchanged_build_mask`: on the existing test fixture of test_public_green.py, `build_mask` returns the same array before and after the refactor.
- [ ] **Step 2: Run** `pytest data-prep/tests/test_mask_v2.py data-prep/tests/test_public_green.py -q`. Expected: FAIL in test_mask_v2 only.
- [ ] **Step 3: Implement** the functions above.
- [ ] **Step 4: Run the same tests.** Expected: PASS.
- [ ] **Step 5: Commit** `feat(mask): reason codes, labels, road buffers and yard cells for mask v2`.

### Task A3: Build the country mask rasters

**Files:**
- Create: `data-prep/scripts/35_build_mask_v2.py`
- Test: `data-prep/tests/test_mask_v2.py` (add)

**Interfaces:**
- Consumes: Task A1 files, Task A2 functions, `C:\geosavjet-data\raw\overture-buildings\mne_buildings.parquet`, OSM pbf (`multipolygons` and `lines` layers), `layers.RASTER_DIR / "terrain_20m.tif"` grid.
- Produces: `C:\geosavjet-data\derived\mask_v2\reason_20m.tif` and `label_20m.tif` (uint8, same grid as terrain_20m.tif, nodata none, 0 = none); `C:\geosavjet-data\derived\mask_v2\report.json` with hectares per reason and label, and `np_cost` = hectares of WorldCover cropland (class 40) and of OSM vineyards/orchards (`layers.PLANTATIONS`) inside reason 6.
- Produces (function): `build_reason_raster(sources: dict[int, gpd.GeoSeries], town_land: gpd.GeoSeries, yards: np.ndarray, shape, transform) -> np.ndarray`: town land (code 7) minus `yards`; existing public green (code 1) = `public_green.build_mask`; buildings (code 2) = OSM buildings + built land use + Overture footprints; roads and waterways (code 5) from `road_buffers` and waterway lines buffered by width/2 when tagged.

Rules: national parks (all 5) and kat strogi/posebni rezervat from `epa_protected.gpkg` -> 6. PPCG "gradske površine" -> 7, "seoske površine" -> label 1. Overture footprints of 50-250 m² join the "houses" of the yards rule.

- [ ] **Step 1: Write failing tests:**
  - `test_missing_ppcg_stops`: `main()` with the PPCG path absent raises `SystemExit` with code 2 and writes no tif.
  - `test_town_land_keeps_yards`: town square with a 10 x 10 m house and an OSM garden next to it -> garden cells within 15 m are 0, the rest of the town square 7.
- [ ] **Step 2: Run** the tests. Expected: FAIL.
- [ ] **Step 3: Implement** the script; country-wide burning in row bands (as `overview_canyon` does) to keep memory under ~4 GB.
- [ ] **Step 4: Run tests.** Expected: PASS.
- [ ] **Step 5: Run the script** at idle priority. Expected: both tifs; report.json printed; hectares for reason 6 near the five parks' official area (Durmitor 32,519 ha per the law) within 10 %.
- [ ] **Step 6: Commit** `feat(mask): country-wide 20 m mask reason and label rasters`.

---

## Part B: suitability v2

### Task B1: Per-crop late-frost bands (ERA5-Land re-export)

**Files:**
- Modify: `data-prep/geosavjet/agroclimate.py` (`build`), `data-prep/scripts/23_export_era5_land.py`
- Modify: `data-prep/config/crops.json` (new per-crop `frost` block)
- Test: `data-prep/tests/test_agroclimate.py` (add)

**Interfaces:**
- Produces: per crop in crops.json `"frost": {"threshold_c": <10 % kill at full bloom>, "start": [month, day], "end": [month, day], "source": "...", "mark": "O|S|procjena"}`; `agroclimate.build(..., frost_specs: dict[str, tuple[float, tuple[int, int], tuple[int, int]]])` adds levelled bands `frost_<crop_id>` = share of years 1991-2020 with daily Tmin <= threshold inside the window; `layers.load_era5` returns them under the same names.

Windows and thresholds come from varieties.json and the research: breskva from 11 March (full bloom, Prenkić et al. 2011), dunja from 15 May (full bloom), kajsija -5.6 C is the 90 % value and is NOT the threshold (use the 10 % value). The late_frost_cap entries are removed from crops.json and `scoring.py`.

- [ ] **Step 1: Write failing test** `test_frost_share_per_crop`: synthetic 3 years of daily Tmin, one year with -3 C on 10 March, one with -3 C on 20 April; spec A (-2 C, 1 Mar-30 Jun) -> 2/3; spec B (-2 C, 15 Apr-30 Jun) -> 1/3; spec C (-4 C, 1 Mar-30 Jun) -> 0.
- [ ] **Step 2: Run** `pytest data-prep/tests/test_agroclimate.py -q`. Expected: FAIL.
- [ ] **Step 3: Implement** in `build`, then wire the export script to read `frost` blocks from crops.json.
- [ ] **Step 4: Run tests.** Expected: PASS.
- [ ] **Step 5: Run** `23_export_era5_land.py` (reuse the .npy cache if present, else Earth Engine). Expected: new bands in the ERA5 output; print the national mean share per crop.
- [ ] **Step 6: Commit** `feat(climate): late-frost share per crop with its own bloom window and kill temperature`.

### Task B2: CHELSA climate layer

**Files:**
- Create: `data-prep/scripts/36_fetch_chelsa.py`
- Modify: `data-prep/geosavjet/layers.py` (add `load_chelsa`, use it in `load_stack(era5=True)`)
- Test: `data-prep/tests/test_layers.py` (add)

**Interfaces:**
- Produces (files): `C:\geosavjet-data\raw\climate\chelsa\` windows over Montenegro (bbox 18.4,41.8,20.4,43.6) of CHELSA v2.1 1981-2010: bio6, gdd10, tas_04..tas_10, pr_01..pr_12 (URLs: docs/research/2026-12-05-data-layers.md 1.3), plus `chelsa_elev_mean.tif` = mean Copernicus DEM elevation per CHELSA cell.
- Produces (function): `load_chelsa(transform: Affine, elevation: np.ndarray) -> dict[str, np.ndarray]` with keys `tmin_coldest` (bio6), `tmean_growing` (mean of tas_04..10), `gdd10`, `precip_annual`, `precip_apr_oct`, `precip_sep`; temperatures lapse-shifted with `LAPSE` from the CHELSA cell mean elevation to the 20 m elevation (pattern of `load_climate`). In `load_stack(era5=True)` these keys override the ERA5/WorldClim ones; ERA5 keeps the frost and chill bands; `abs_min` becomes ERA5 `abs_min + (chelsa tmin_coldest - era5 tmin_coldest)` (spec 10.4, procjena).

- [ ] **Step 1: Write failing test** `test_load_chelsa_lapse`: synthetic 2 x 2 CHELSA grid at 10 C with mean elevation 500 m, a 20 m cell at 1500 m -> 3.5 C (10 - 6.5).
- [ ] **Step 2: Run.** Expected: FAIL.
- [ ] **Step 3: Implement** the fetch script (HTTP range reads via rasterio `/vsicurl/`, small windows) and `load_chelsa`.
- [ ] **Step 4: Run tests.** Expected: PASS.
- [ ] **Step 5: Run the fetch script.** Expected: files present; print Žabljak January tmin from the stack vs ZHMS normal (data-layers report table), difference under 1 C.
- [ ] **Step 6: Commit** `feat(climate): CHELSA v2.1 1981-2010 as the base climate at 1 km, lapse-adjusted`.

### Task B3: CORINE rock and HWSD v2 soil layers

**Files:**
- Create: `data-prep/scripts/37_fetch_corine_hwsd.py`
- Modify: `data-prep/geosavjet/layers.py` (`load_corine`, `load_hwsd`, wired in `load_stack(era5=True)`)
- Test: `data-prep/tests/test_layers.py` (add)

**Interfaces:**
- Produces (files): `C:\geosavjet-data\raw\landcover\corine_2018_100m.tif` (Earth Engine `COPERNICUS/CORINE/V20/100m/2018`, band `landcover`, clipped to Montenegro); `C:\geosavjet-data\raw\soil\hwsd2\hwsd_units_me.tif` + `hwsd_units_me.csv` (unit id, `leptosol_share` 0..1, `rootable_depth_class`, `caco3_pct`, `drainage_class`, from HWSD2_RASTER.zip and HWSD2_DB.zip, layer D1, share-weighted).
- Produces (functions): `load_corine(transform, shape) -> dict` key `corine` (class code, nearest resampling); `load_hwsd(transform, shape) -> dict` keys `hwsd_leptosol`, `hwsd_caco3`, `hwsd_depth_class` (nearest).

- [ ] **Step 1: Write failing test** `test_hwsd_leptosol_share`: unit rows (Rendzic Leptosol 50 %, Chromic Cambisol 30 %, Chromic Luvisol 15 %, Lithic Leptosol 5 %) -> `leptosol_share` 0.55.
- [ ] **Step 2: Run.** Expected: FAIL.
- [ ] **Step 3: Implement** the script and loaders (HWSD .mdb read with `pyodbc` or `mdbtools`; if neither works on Windows, convert once with `access-parser`; say which in the report).
- [ ] **Step 4: Run tests.** Expected: PASS.
- [ ] **Step 5: Run the script.** Expected: print CORINE hectares of classes 332 and 333 in Montenegro and the 19 HWSD units with leptosol shares matching docs/research/2026-12-05-data-layers.md table (unit 10535 = 0.55).
- [ ] **Step 6: Commit** `feat(soil): CORINE 2018 rock classes and HWSD v2 regional soil per 20 m cell`.

### Task B4: Rating and square-root index (scoring v2)

**Files:**
- Modify: `data-prep/geosavjet/scoring.py`
- Test: `data-prep/tests/test_scoring.py` (rewrite for v2; keep `hard_mask` tests)

**Interfaces:**
- Produces:
  - `CRITERIA: dict[str, tuple[str, str]]`: criterion id -> (stack key, group in {"climate", "terrain", "soil"}), at least: `cold` (tmin_coldest), `abs_min` (abs_min), `warmth` (tmean_growing), `gdd` (gdd10), `frost` (frost_<crop>, resolved per crop), `chill` (chill_portions_p10), `precip` (precip_annual), `precip_season` (precip_apr_oct), `precip_sep` (precip_sep), `humidity` (rh_growing), `slope`, `elevation`, `aspect` (northness, slope-gated as today), `rock` (corine), `leptosol` (hwsd_leptosol), `ph` (ph_h2o).
  - `CRITERION_CODES: dict[str, int]` 1-based in CRITERIA order (0 = none), used by the limiting files.
  - `rate(x: np.ndarray, lim: dict) -> np.ndarray`: `lim` has nested ranges `ideal`, `s1`, `s2`, `s3`, `n` (each `[lo, hi]`, `ideal` inside `s1` inside `s2` inside `s3` inside `n`); 100 inside ideal, linear 100->85 to the s1 edge, 85->60 to s2, 60->40 to s3, 40->0 to n, 0 outside n, NaN stays NaN. `rock` uses a class map instead: `{"332": 0, "333": 40}` other classes 100. A criterion may carry `"above_m": <m>`: it applies only where elevation is above that (vine whites: aspect above 350 m, Savić & Vukotić 2018); elsewhere it is left out, not rated 100.
  - `sqrt_index(ratings: list[np.ndarray]) -> np.ndarray`: per cell, NaN ratings dropped; Rmin x sqrt(prod(others/100)); one rating -> itself; none -> NaN.
  - `score_cells_v2(stack: dict, crop: dict) -> tuple[np.ndarray, dict[str, np.ndarray], np.ndarray]`: (index float32 0..100 with NaN where `hard_mask` or `mask_reason > 0` or canyon, ratings per criterion, limiting uint8 code of the min rating over all criteria used). Climate criteria go into CI = `sqrt_index(climate)`, then index = `sqrt_index([CI] + terrain + soil)`. Forest cap (crops with `forest_cap`) applied after, as today. `hard_mask` cells become NaN (not 0).
  - Removed: weighted mean, `weights`, the min-cap of elevation/slope/cold/warmth, `late_frost_cap`, NDVI factor, `landcover_score` and the `landcover_cap` path (20_validate_crops.py loses its "old" model comparison; it keeps "full" = v2).

- [ ] **Step 1: Write failing tests:**
  - `test_rate_class_edges`: lim ideal [10,20], s1 [8,22], s2 [6,24], s3 [4,26], n [2,28]; x = 15, 8, 6, 4, 2, 1, 7 -> 100, 85, 60, 40, 0, 0, 72.5.
  - `test_sqrt_index_khiddir`: ratings 60, 90, 80 -> 60 x sqrt(0.9 x 0.8) = 50.91 (abs 0.01).
  - `test_sqrt_index_drops_nan`: ratings 70, NaN -> 70.
  - `test_missing_layer_is_not_zero`: a crop with `ph` limits and `ph_h2o` NaN -> index equals the index without the ph criterion.
  - `test_limiting_code_is_min_rating`: slope rating lowest -> limiting == CRITERION_CODES["slope"].
  - `test_above_m_criterion_skipped_low`: aspect with above_m 350 at 200 m -> index equals the index without aspect.
  - `test_masked_cell_is_nan`: `mask_reason` 3 -> NaN; WorldCover built share 0.5 -> NaN.
- [ ] **Step 2: Run** `pytest data-prep/tests/test_scoring.py -q`. Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run tests.** Expected: PASS.
- [ ] **Step 5: Commit** `feat(scoring): FAO rating per criterion and square-root climate and land index`.

### Task B5: Config v2 with sourced class limits (3 parallel workers, one per crop group)

**Files:**
- Modify: `data-prep/config/crops.json`, `data-prep/geosavjet/config.py`
- Test: `data-prep/tests/test_config.py` (rewrite schema checks)

**Interfaces:**
- Consumes: `CRITERIA` ids from Task B4; `frost` blocks from Task B1.
- Produces: per crop `"criteria": {<criterion id>: {"ideal": [...], "s1": [...], "s2": [...], "s3": [...], "n": [...], "source": "<author year, table/page>", "mark": "O"|"S"|"procjena"}}` plus `"source_family": "FAO-Sys" | "regional" | "mixed"` and `"kako_znamo": "<Bosnian text>"`; top-level `"weights"` removed; `status` `"uskoro"` removed from kajsija and lijeska. `load_config` rejects: unknown criterion ids, non-nested ranges, missing `source` or `mark`, more than 8 criteria in terrain + soil + the CI slot.

Worker split (run in parallel after B4 is merged; config.py + test_config.py are done by the vine worker first, the other two only edit their crops' entries):
- vine worker: vinova_loza (me-vine corrections, spec 6.3) + config.py + test_config.py.
- coast worker: maslina (Bienes et al. 2018 table), mandarina, smokva, nar (me-coast).
- fruit worker: jabuka, sljiva, kruska, dunja, breskva, tresnja, kajsija, orah, lijeska (me-fruit, Keserović elevation bands and frost classes).
Each worker writes a table per crop into `docs/research/2026-12-06-limits-<group>.md` (criterion, ranges, source, mark) and copies it into crops.json.

- [ ] **Step 1 (vine worker): Write failing tests** `test_rejects_missing_source`, `test_rejects_non_nested`, `test_rejects_unknown_criterion`, `test_all_14_crops_visible` (visible_crops returns 14 ids).
- [ ] **Step 2: Run** `pytest data-prep/tests/test_config.py -q`. Expected: FAIL.
- [ ] **Step 3: Implement** the loader checks and the crop entries of the group.
- [ ] **Step 4: Run** `pytest data-prep/tests -q`. Expected: PASS.
- [ ] **Step 5: Commit** per group, e.g. `feat(config): sourced FAO class limits for vinova loza`.

### Task B6: Zones, classes, confidence and nearest for v2

**Files:**
- Modify: `data-prep/geosavjet/zones.py`, `data-prep/geosavjet/outputs.py`
- Test: `data-prep/tests/test_zones.py`, `data-prep/tests/test_outputs.py`

**Interfaces:**
- Produces:
  - `S1_THRESHOLD = 75.0`, `S2_THRESHOLD = 50.0`, `S3_THRESHOLD = 25.0` (replace GOOD/WEAK everywhere in data-prep, including public_green.py imports).
  - `find_zones(score, ratings, limiting, mask, transform, *, min_area_m2, block_cells, flags=None, values=None, missing=None) -> list[dict]`: cells >= 50 form zones (blocks as today); each zone has `class` ("S1" if mean index > 75 else "S2"), `limiting` (most frequent limiting code in the zone), `confidence`; S1 zones sort before S2, then by mean x area as today. `missing` = per-cell count of criteria dropped for NaN.
  - `_confidence(cells: int, missing_mean: float, leptosol_share: float) -> str`: lowest of size rule (as today), missing (0 visoka, >= 1 srednja, >= 2 niska, by the zone mean rounded), leptosol >= 0.8 -> at most srednja.
  - `outputs.write_municipality` summary: `s1_area_ha`, `s2_area_ha`, `s3_area_ha`, `zone_count_s1`, `zone_count_s2`; writes `<crop>/<slug>.limiting.bin.gz` (uint8 codes); stops writing `frost.bin.gz`.
  - `outputs.write_reasons(slug, reason: np.ndarray, label: np.ndarray, out_dir)` -> `<slug>/mask_reason.bin.gz`, `<slug>/mask_label.bin.gz`; `public.bin.gz` and `built.bin.gz` are no longer written.
  - Nearest: `nearest_zone_from_border` gets S1 zones of >= headline_min_zone_m2 first; only if no municipality has one, S2.

- [ ] **Step 1: Write failing tests:**
  - `test_s2_zone_listed_when_no_s1`: grid of 60s only -> one zone, class "S2".
  - `test_s1_ranks_first`: one small S1 zone and one large S2 zone -> S1 id 1.
  - `test_no_zone_below_50`: grid of 49 -> [].
  - `test_confidence_missing_layers`: zone with missing mean 1.2 -> "srednja"; leptosol 0.9 and missing 0 -> "srednja".
  - `test_limiting_file_written`: write_municipality writes `.limiting.bin.gz` of the grid size.
- [ ] **Step 2: Run** `pytest data-prep/tests/test_zones.py data-prep/tests/test_outputs.py -q`. Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** `pytest data-prep/tests -q`. Expected: PASS.
- [ ] **Step 5: Commit** `feat(zones): FAO classes, S2 fallback zones, limiting factor and v2 confidence`.

### Task B7: Build wiring, rebuild and before/after report

**Files:**
- Modify: `data-prep/scripts/03_build_suitability.py` (call `score_cells_v2(stack, crop, crop_id=crop_id)`), `data-prep/geosavjet/layers.py` (`load_mask_v2`, 100 m overview rule), `data-prep/scripts/20_validate_crops.py` (v2 only), `data-prep/scripts/08_report_canyons.py` and `data-prep/tests/test_terrain_traps.py` (port to score_cells_v2; found by B4), `web/scripts/best-areas.ts` (thresholds)
- Create: `docs/reports/suitability-v2-2026-12.md`
- Test: `data-prep/tests/test_overview_canyon.py` (add mask case)

**Interfaces:**
- Consumes: everything above.
- Produces: `layers.load_mask_v2(transform, window) -> dict` keys `mask_reason`, `mask_label` (uint8) added by `load_stack` at 20 m; at 100 m `overview_mask(window=None) -> np.ndarray` (bool, 13-of-25 rule of `pg.block_majority`). In the build, cells hit by `hard_mask` but with reason 0 get reason 8. The build writes final grids into a NEW folder `web/public/data/suitability-v2` (never over the shipped one); the orchestrator swaps folders after the owner's preview.

- [ ] **Step 1: Write failing test** `test_overview_mask_majority`: 5 x 5 block with 13 masked cells -> masked; 12 -> not.
- [ ] **Step 2: Run.** Expected: FAIL. **Step 3: Implement.** **Step 4: Run** `pytest data-prep/tests -q`. Expected: PASS.
- [ ] **Step 5: Rebuild** at idle priority: `C:/geosavjet-venv/Scripts/python.exe -X utf8 data-prep/scripts/03_build_suitability.py --out web/public/data/suitability-v2`, then `node web/scripts/best-areas.ts` pointed at the new folder. Expected: 14 crops x 25 municipalities written, no errors.
- [ ] **Step 6: Smoke test:** `python -X utf8 data-prep/scripts/20_validate_crops.py` with `GEOSAVJET_CHECK_PUBLISHED=0`. Expected: runs to the end; numbers go into the report as information only (no tuning).
- [ ] **Step 7: Write the report:** per crop hectares S1/S2/S3/N before (shipped folder, old 60/40 bands mapped as "good" and "less") and after; zones per municipality; municipalities with no S1; hectares removed per mask reason; NP cost from mask report.json; documented groves that come out N (me-coast check: Podgorica fig and pomegranate) said plainly.
- [ ] **Step 8: Commit** `feat(build): suitability v2 build with mask inside, report before and after`.

### Task B8: Pencil screens (owner gate)

**Files:**
- Modify: `design/pencil/geosavjet.pen` (via Pencil MCP only); export PNGs to `design/pencil/img/v2-*.png`

Skills: design-taste-frontend, impeccable, frontend-design, dataviz (legend), emil-design-eng. Start from the live page and design/refs (memory: design-from-refs); change only: legend with S1 "vrlo pogodno", S2 "pogodno uz ograničenja", S3 "manje pogodno"; zone popup line "Najviše ograničava: <faktor>"; S2 zone marking; masked-cell popup with the reason line per code (8 codes) and label lines (6 codes); "Kako znamo" additions (source family per crop, CHELSA, CORINE, HWSD attribution, what we do not see). Desktop and phone.

- [ ] **Step 1:** Draft screens, export PNGs.
- [ ] **Step 2:** Orchestrator shows them to the owner. STOP until approved.
- [ ] **Step 3: Commit** `design: suitability v2 legend, limiting factor and mask reason screens`.

### Task B9: Browser changes

**Files:**
- Modify: `web/src/data/suitability.ts` (read `mask_reason`, `mask_label`, `limiting` files; drop `public`, `built`, `frost`), `web/src/ui/popup.ts`, `web/src/explain/templates.ts` (`scoreBand`), `web/src/explain/topzones.ts`, `web/src/explain/advice.ts`, `web/src/map/overlay.ts` (color ramp for 3 classes, dataviz skill, colour-blind safe), `web/src/ui/result.ts` (MIN_HEADLINE stays 10000), the "Kako znamo" texts, the "Kako se računa" page `web/src/site/racun-examples.ts` and `web/src/site/racun.css` (still show the old weighted-mean formula; found by B4).
- Test: matching `*.test.ts` files.

**Interfaces:**
- Consumes: files of Task B6/B7; screens of Task B8; `CRITERION_CODES` order (export it to `web/public/data/suitability-v2/index.json` in Task B7 as `criteria: [{code, id, label_bs}]`).

- [ ] **Step 1: Write failing tests:**
  - `scoreBand(80) === "vrlo pogodno"`, `scoreBand(60) === "pogodno uz ograničenja"`, `scoreBand(30) === "manje pogodno"`, `scoreBand(10) === "nepogodno"`.
  - popup for a cell with mask_reason 6 shows the national-park line and no score text.
  - zone popup shows "Najviše ograničava: <label_bs>" from index.json.
- [ ] **Step 2: Run** `cd web && npm test`. Expected: FAIL.
- [ ] **Step 3: Implement** as the approved screens show.
- [ ] **Step 4: Run** `npm test && npm run build`. Expected: PASS, build green.
- [ ] **Step 5:** Headless screenshots phone + desktop (one Chrome, idle priority) vs the Pencil PNGs; impeccable audit.
- [ ] **Step 6: Commit** `feat(web): suitability v2 classes, limiting factor and mask reasons`.

### Task B10: Swap and clean up (owner's word)

- [ ] **Step 1:** Owner previews https://127.0.0.1:8788 with the v2 folder.
- [ ] **Step 2:** On his OK, list what goes (old suitability folder contents, 31_mask_public_green.py, public/built/frost files) and wait for his OK to delete (CLAUDE.md rule), then rename `suitability-v2` to `suitability`.
- [ ] **Step 3:** Update README sources, CLAUDE.md status. Commit `chore: switch to suitability v2`. Deploy only on his word.
