# Crop Suitability Data and Model Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Turn the 20 m terrain, land cover and NDVI layers into per-crop, per-municipality suitability scores and ranked zones, saved as small files the web app can load.

**Architecture:** One tested Python package (`data-prep/geosavjet/`) driven by `data-prep/config/crops.json`. A build script runs it for 7 crops x 23 municipalities (20 m) plus a 100 m country overview per crop, and writes compact files into `web/public/data/suitability/`. The browser only displays them. Farmer-facing screens are a separate plan and wait for approved Figma designs.

**Tech Stack:** Python 3.13 in `C:/geosavjet-venv`, numpy, scipy, rasterio, geopandas, pytest.

**Spec:** `docs/superpowers/specs/2026-10-29-crop-suitability-design.md`

## Global Constraints

- Python is `C:/geosavjet-venv/Scripts/python.exe`; run tests from `data-prep/` with `-m pytest`.
- Grid: EPSG:32634, 100 m overview 1601 x 1911 cells, 20 m detail 8005 x 9555 cells, same origin `x0=288300.0, y1=4824700.0`.
- Input rasters live in `C:/geosavjet-data/raw/raster/` (never in the repo): `terrain_20m.tif` (bands elevation, slope, northness, eastness), `landcover_20m.tif` (class, share_tree, share_crop, share_built, share_water), `ndvi_2026_20m.tif` (ndvi, n_clear, last_day), and the 100 m versions without the suffix.
- Municipality borders: `C:/geosavjet-data/raw/boundaries/geoBoundaries-MNE-ADM1.geojson` (23 units, `shapeName` like "Bar Municipality").
- Weights and ranges only in `data-prep/config/crops.json`, labelled "privremene težine, čeka potvrdu agronoma". No sliders.
- Score 0 to 100, zone threshold 60, built-up or water share above 0.30 excludes a cell.
- Crops (ids): vinova_loza, maslina, jabuka, sljiva, kruska, dunja, breskva.
- No owner data, no phone numbers or personal names for agronomists. No real AI wording anywhere.
- Text a farmer reads is Bosnian, Latin script, ijekavica; code and files are English.
- Optional factors (cold, frost pocket, soil, water) enter the score only after Task 7's checks pass.
- Commit only when the user asks (project rule), so "Commit" steps below mean "stage a checkpoint note in CLAUDE.md section 4", not `git commit`.

## Review Focus

- A cell with NaN in one layer (cloud-free count 0, sea edge): expected to drop that factor and renormalise, never to become NaN or 0 silently.
- A municipality with no suitable cell (high mountains, for example Žabljak for olive): expected to return an empty zone list plus the nearest municipality that has zones.
- Zones touching a municipality border: expected to be clipped at the border and not counted twice.
- Lake and sea cells: expected to be excluded, not scored.
- Config typo (unknown crop, weights not summing to 1, ideal outside ok range): expected to fail loudly before any build starts.

---

### Task 1: Config file and loader

**Files:**
- Create: `data-prep/config/crops.json`, `data-prep/geosavjet/__init__.py`, `data-prep/geosavjet/config.py`
- Test: `data-prep/tests/test_config.py`

**Interfaces:**
- Produces: `load_config(path: Path | None = None) -> dict` returning `{"status": str, "weights": dict[str, float], "crops": dict[str, dict]}`. Each crop has `label`, `region` ("north" | "south" | "all"), `elevation`, `slope` as `{"ideal": [lo, hi], "ok": [lo, hi]}`, `sun` ("south" | "neutral"). Raises `ValueError` on invalid config.

- [ ] **Step 1: Write failing tests** in `test_config.py`: `test_loads_seven_crops` (ids exactly the seven above), `test_weights_sum_to_one` (sum within 1e-9 of 1.0), `test_rejects_ideal_outside_ok` (a copy with `ideal=[0,900]`, `ok=[0,700]` raises `ValueError`), `test_rejects_unknown_weight_key`.
- [ ] **Step 2: Run** `C:/geosavjet-venv/Scripts/python.exe -m pytest tests/test_config.py -v` from `data-prep/`. Expected: FAIL (module missing).
- [ ] **Step 3: Write `crops.json`** with weights elevation 0.30, slope 0.25, aspect 0.15, landcover 0.20, ndvi 0.10 and the spec's range table (slope ideal lower bound is 0 for every crop, since flat land is fine; vinova_loza slope ideal [0,15] ok [0,25]; this drops the spec's "3", my call). Implement `load_config` with the validations.
- [ ] **Step 4: Run tests.** Expected: 4 passed.
- [ ] **Step 5: Install** `scipy` and `pytest` into the venv and add them to `data-prep/requirements.txt`.

### Task 2: Scoring functions

**Files:**
- Create: `data-prep/geosavjet/scoring.py`
- Test: `data-prep/tests/test_scoring.py`

**Interfaces:**
- Consumes: `load_config` from Task 1.
- Produces:
  - `trapezoid(x: np.ndarray, ideal: tuple[float, float], ok: tuple[float, float]) -> np.ndarray` (1.0 inside ideal, linear to 0.0 at the ok edges, 0.0 outside, NaN stays NaN).
  - `landcover_score(shares: dict[str, np.ndarray], dominant: np.ndarray) -> np.ndarray` (cropland 1.0, grass 0.9, shrub 0.7, bare 0.4, tree 0.3; cell excluded -> 0.0 when `share_built + share_water > 0.30`).
  - `score_cells(layers: dict[str, np.ndarray], crop: dict, weights: dict) -> tuple[np.ndarray, dict[str, np.ndarray]]` returning the 0..100 score (float32, NaN where no factor is available) and each factor's 0..1 array. `layers` keys: `elevation, slope, northness, ndvi, class, share_tree, share_crop, share_built, share_water`.

- [ ] **Step 1: Write failing tests:** `test_trapezoid_inside_ramp_outside` (ideal [0,500], ok [0,700]: 300 -> 1.0, 600 -> 0.5, 800 -> 0.0), `test_nan_stays_nan`, `test_built_cell_excluded` (share_built 0.4 -> landcover 0.0 and final score 0), `test_missing_ndvi_renormalises` (ndvi NaN: score equals the weighted mean of the other four, not lower), `test_south_facing_scores_higher_for_vine` (northness -1 vs +1, vinova_loza), `test_neutral_crop_ignores_aspect` (jabuka: aspect weight 0), `test_flat_cell_neutral_sun` (slope under 2 deg -> sun 0.5 for south crops).
- [ ] **Step 2: Run.** Expected: FAIL.
- [ ] **Step 3: Implement** the three functions. Sun score for south crops is `(-northness + 1) / 2`. NDVI score is `clip((ndvi - 0.2) / 0.4, 0, 1)`. Weights are renormalised per cell over factors that are not NaN and not zero-weight for that crop.
- [ ] **Step 4: Run tests.** Expected: all pass.

### Task 3: Layer loading and municipality masks

**Files:**
- Create: `data-prep/geosavjet/layers.py`
- Test: `data-prep/tests/test_layers.py`

**Interfaces:**
- Produces:
  - `GRID = {"crs": "EPSG:32634", "x0": 288300.0, "y1": 4824700.0}`.
  - `load_stack(resolution: int, ndvi_year: int = 2026) -> tuple[dict[str, np.ndarray], Affine]` (resolution 20 or 100; returns the layer dict expected by `score_cells`, plus `n_clear` and `last_day`, and the transform).
  - `municipality_masks(shape: tuple[int, int], transform: Affine) -> dict[str, np.ndarray]` (bool mask per municipality slug such as `"bar"`, `"niksic"`, built from the geoBoundaries file; slug = lower-case name without "Municipality", diacritics removed).

- [ ] **Step 1: Write failing tests** (they read the real files): `test_stack_shapes_100m` (every array 1911 x 1601), `test_23_masks`, `test_masks_do_not_overlap_more_than_one_cell_wide` (sum of masks max <= 2), `test_masks_cover_country_area` (total masked cells x 0.01 km2 within 3% of 13,724 km2).
- [ ] **Step 2: Run.** Expected: FAIL.
- [ ] **Step 3: Implement.** Read bands by their description names. Slice 20 m data lazily by municipality bounding box when `load_stack` is asked for a window (add optional `window` argument) so memory stays under 2 GB.
- [ ] **Step 4: Run tests.** Expected: pass (needs the 20 m NDVI files for the 20 m test; skip that test with a clear message if `ndvi_2026_20m.tif` is missing).

### Task 4: Zones, ranking and confidence

**Files:**
- Create: `data-prep/geosavjet/zones.py`
- Test: `data-prep/tests/test_zones.py`

**Interfaces:**
- Consumes: score array and factor arrays from Task 2, `n_clear` and `last_day` from Task 3.
- Produces: `find_zones(score, factors, n_clear, last_day, mask, transform, threshold=60.0, cell_m=20) -> list[dict]`. Each zone dict: `id, cells, area_m2, mean_score, max_score, centroid_lonlat [lon, lat], bbox_lonlat, confidence ("visoka"|"srednja"|"niska"), newest_image_day, mean_n_clear, factor_means {name: 0..1}`. Sorted by `mean_score * area_m2`, descending. Also `nearest_municipality_with_zones(counts: dict[str, int], centroids: dict[str, tuple]) -> dict[str, str | None]`.

- [ ] **Step 1: Write failing tests** with synthetic arrays: `test_two_blobs_two_zones`, `test_zone_clipped_to_mask` (cells outside mask never counted), `test_small_zone_low_confidence` (under 5 cells -> "niska"), `test_low_n_clear_lowers_confidence` (mean n_clear under 5), `test_empty_when_nothing_above_threshold`, `test_nearest_municipality_skips_empty`.
- [ ] **Step 2: Run.** Expected: FAIL.
- [ ] **Step 3: Implement** with `scipy.ndimage.label` (4-connectivity) after applying the mask. Confidence: start "visoka"; one step down if cells < 25, one more if cells < 5; one step down if mean n_clear < 5. Convert centroids to lon/lat with `pyproj`.
- [ ] **Step 4: Run tests.** Expected: pass.

### Task 5: Build outputs for the web app

**Files:**
- Create: `data-prep/scripts/03_build_suitability.py`, `data-prep/geosavjet/outputs.py`
- Test: `data-prep/tests/test_outputs.py`

**Interfaces:**
- Consumes: Tasks 1 to 4.
- Produces files under `web/public/data/suitability/`:
  - `overview/<crop>.bin` (uint8, 100 m, 1911 x 1601, 255 = no data) and `overview/meta.json` (`crs, x0, y1, cell_m, width, height`).
  - `<crop>/<municipality>.bin` (uint8, 20 m, cropped to the municipality bounding box, 255 = no data) and `<crop>/<municipality>.json` (`bbox grid info, zones, summary: {zone_count, best_area_ha, best_score}, nearest_with_zones`).
  - `index.json` listing crops (label, region) and municipalities (slug, display name).
- Function: `write_municipality(crop_id, slug, score, zones, window, transform, out_dir) -> None`.

- [ ] **Step 1: Write failing tests:** `test_bin_roundtrip` (write a 4 x 4 score array, read it back, values equal, NaN stored as 255), `test_json_has_summary_fields`, `test_index_lists_seven_crops_23_municipalities`.
- [ ] **Step 2: Run.** Expected: FAIL.
- [ ] **Step 3: Implement** `outputs.py` and the script (loops crop x municipality, prints a one-line result per pair, skips pairs already written unless `--force`). Scores are rounded to integers 0..100.
- [ ] **Step 4: Run tests, then the script** for one crop and one municipality (`--crop maslina --municipality bar`). Expected: a `.bin` and `.json` exist; JSON `zone_count` is greater than 0.

### Task 6: Checks against known places

**Files:**
- Create: `data-prep/tests/test_known_places.py`

**Interfaces:**
- Consumes: output files from Task 5. Reads a score at a lon/lat with a small helper `score_at(crop_id, lon, lat) -> int | None` defined in the test file.

- [ ] **Step 1: Write the tests** (they need real outputs; mark `@pytest.mark.slow`): `test_coastal_bar_olive_is_high` (42.093, 19.100, maslina >= 60), `test_durmitor_plateau_olive_is_zero` (43.13, 19.03, maslina <= 5), `test_skadar_lake_is_excluded` (42.20, 19.30 -> None), `test_adriatic_sea_is_excluded` (42.00, 19.00 -> None), `test_apple_prefers_hills_over_coast` (jabuka at 43.00, 19.50 greater than jabuka at 42.09, 19.10). If any real result looks wrong, stop and report to the user before changing numbers.
- [ ] **Step 2: Run the full build** (all crops, all municipalities) and then `-m pytest -m slow -v`. Expected: pass, or a written list of failures for the user.

### Task 7: Optional factors (only if verified)

**Files:**
- Create: `data-prep/scripts/04_export_extra_layers.py`
- Modify: `data-prep/geosavjet/scoring.py`, `data-prep/config/crops.json`

- [ ] **Step 1:** Compute `frost_pocket` (0..1, valley floors high) from `terrain_20m.tif` elevation: elevation minus its mean in a 1 km window, then scaled. No download.
- [ ] **Step 2:** Export WorldClim minimum temperature of the coldest month and soil pH (OpenLandMap or SoilGrids) from Earth Engine at 100 m; extract river and lake distance from the OSM file with `osmium`. Verify each against 3 known places and report ranges to the user.
- [ ] **Step 3:** Add a factor to the config and to `score_cells` only if it passes Step 2; otherwise list it as "cannot see". Re-run Task 6 tests. Expected: still pass.

### Task 8: Advisory contacts file

**Files:**
- Create: `data-prep/scripts/05_build_advisory.py`, output `web/public/data/advisory.json`
- Test: `data-prep/tests/test_advisory.py`

- [ ] **Step 1: Write failing test:** `test_every_municipality_has_centre_and_no_phone_numbers` (23 entries; each has `centre` among Berane, Bijelo Polje, Pljevlja, Nikšić, Cetinje, Podgorica, Bar, Herceg Novi; the file text contains no digit sequence of 6 or more digits).
- [ ] **Step 2: Implement** by assigning each municipality to the nearest centre by straight-line distance between centroids (note in the file: "najbliži regionalni centar po vazdušnoj udaljenosti, provjerite aktuelne kontakte") and a `contact_url` pointing to the gov.me contact page for agricultural producers.
- [ ] **Step 3: Run test.** Expected: pass.

### Task 9: Documentation checkpoint

- [ ] Update `CLAUDE.md` section 4 (done / in progress / next), section 2 commands (build and test commands), and the note that scoring is offline Python. Show the user the changed lines.

## Self-review notes

- Spec coverage: score and zones (Tasks 2, 4), municipality files and loading (Tasks 3, 5), honest limits (confidence in Task 4, cannot-see list in Task 7), optional factors (Task 7), contacts (Task 8), config-only weights (Task 1). The summary line, popup text and search animation belong to the web plan.
- Open for the web plan: the Bosnian text templates in `web/src/explain/`, the empty plant-health slot, Figma screens.
