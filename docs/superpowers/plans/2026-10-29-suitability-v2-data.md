# Suitability v2 (data) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development to implement this plan task-by-task (fresh implementer + fresh reviewer per task). Steps use checkbox (`- [ ]`) syntax.

**Goal:** Make the crop-suitability data follow the user's logic: an official minimum zone size, hard exclusion of canyons, cold-air pockets, shade and unreachable terrain, and a one-fetch "all crops at this spot" file.

**Architecture:** Same offline Python scoring (`data-prep/geosavjet`). New terrain measures are computed from the 20 m DEM and OSM roads and join the existing "most limiting factor" rule. The build writes to a NEW folder; the old output stays until Vasilije approves removing it. Every result is reported to Vasilije to check first-hand before the new build replaces the old.

**Tech Stack:** Python 3.13 (`C:/geosavjet-venv`), numpy, scipy, rasterio, osmium, pytest.

**Spec:** `docs/superpowers/specs/2026-10-29-crop-suitability-design.md` plus the user's decisions of 2026-10-29: zone size becomes official; canyon cells "have no sun, trapped cold air and are not reachable, so they are not suitable for any crop".

## Global Constraints

- Never delete or overwrite anything without telling Vasilije first. Builds write to a new folder and refuse to write into a non-empty one.
- Test first: every behaviour has a test seen failing before the code.
- Weights and thresholds stay in `data-prep/config/crops.json`, labelled "privremene težine, čeka potvrdu agronoma".
- Never call a formula "AI". Data labels stay honest (stvarni podaci / procjena / demo).
- If a real place looks wrong, stop and report before changing numbers.
- Files outside the repo: raw data stays in `C:\geosavjet-data`. Nothing synced to OneDrive.

## Review Focus

- A municipality with zero zones of at least the minimum size (Andrijevica olive) must say so and must not point at a municipality that only has tiny zones.
- Broad valley floors and plains (Čemovsko polje, Zeta plain, Nikšić field) must NOT be treated as canyons.
- Cells with no data (sea, lake) stay "no data" in every new file.
- Municipality edge cells: terrain measures near the grid edge must not crash or wrap around.
- The new build never touches the old output folder.

---

### Task 1: Official minimum zone size

**Files:**
- Modify: `data-prep/config/crops.json` (`"min_zone_m2": 2000`, provisional; Vasilije wants small plots kept, 1 ha would hide a quarter of Bar's good land), `data-prep/geosavjet/config.py`, `data-prep/geosavjet/zones.py`, `data-prep/scripts/03_build_suitability.py`
- Test: `data-prep/tests/test_config.py`, `test_zones.py`, `test_outputs.py`

**Interfaces:**
- Produces: `load_config()["min_zone_m2"]: int`; `find_zones(..., min_area_m2: int = 0) -> list[dict]` returns only zones with `area_m2 >= min_area_m2`; JSON `summary.zone_count` counts only those, and new `summary.good_area_ha` is the total area of ALL good cells (also those in tiny zones); build script gets `--out <dir>` (default `web/public/data/suitability-v2`) and exits with an error if that folder exists and is not empty.

- [ ] **Step 1: Write failing tests:** `test_min_zone_m2_is_in_config_and_at_least_one_cell` (value >= 400), `test_find_zones_drops_zones_below_min_area` (a 2-cell zone of 800 m² dropped, a 6-cell zone of 2400 m² kept at 2000), `test_summary_counts_only_listed_zones`, `test_summary_reports_total_good_area_ha_including_tiny_zones`, `test_build_refuses_a_non_empty_output_folder`.
- [ ] **Step 2: Run.** `cd data-prep; C:/geosavjet-venv/Scripts/python.exe -m pytest tests -q`. Expected: the four new tests FAIL.
- [ ] **Step 3: Implement** the config key (validated), the `min_area_m2` filter, the counts passed to `nearest_municipality_with_zones`, and the `--out` guard.
- [ ] **Step 4: Run tests.** Expected: all pass.

### Task 2: Canyon mask (revised 2026-10-29 by Vasilije)

> Vasilije dropped the multi-factor canyon logic: "just fully discard them, there is nothing to be grown inside them, it is government land anyway ... just have them on the map but as inaccessible so they cannot have any plants or data". So canyons are not scored with shade / cold-air / access factors. Canyon cells are only detected and marked **nepristupačno** (inaccessible): no score, no zones, no crop data, drawn on the map as inaccessible. No road raster, no `access_factor`, no new scoring factors.

**Files:**
- Create: `data-prep/geosavjet/terrain_traps.py` (canyon detection only), `data-prep/scripts/08_report_canyons.py`, `data-prep/tests/test_terrain_traps.py`
- Modify: `data-prep/geosavjet/scoring.py` (canyon cells get no score), `data-prep/geosavjet/outputs.py` and `data-prep/scripts/03_build_suitability.py` (write `<slug>/canyon.bin.gz`, uint8 0/1, and `summary.canyon_area_ha`), `data-prep/config/crops.json` (`"canyon"` thresholds, provisional, "privremene težine, čeka potvrdu agronoma")

**Interfaces:**
- Produces: `sky_view(elevation, cell_m, radius_cells=50) -> np.ndarray` (0..1, 1 = open sky); `cold_air_pool(elevation, cell_m, radius_cells=50) -> np.ndarray` (0..1, high only where the cell sits well below a close rim on several sides); `canyon_mask(elevation, cell_m, cfg) -> np.ndarray[bool]` (True = canyon: narrow, deep, enclosed; broad valley floors and plains are never True); `score_cells` returns NaN for canyon cells; per municipality `canyon.bin.gz` (0 = open, 1 = canyon, 255 = no data) and `summary.canyon_area_ha`.

- [ ] **Step 1: Write failing tests** on synthetic terrain: `test_sky_view_is_one_on_a_flat_plain`, `test_sky_view_is_low_at_the_bottom_of_a_narrow_canyon` (V canyon 200 m deep, 150 m wide), `test_cold_air_pool_is_high_in_a_canyon_and_near_zero_on_a_broad_valley_floor` (3 km wide, 100 m deep), `test_canyon_mask_flags_the_canyon_and_not_the_broad_valley`, `test_canyon_cells_have_no_score_for_every_crop`, `test_canyon_mask_handles_the_grid_edge_and_nodata` (sea/lake stay no data).
- [ ] **Step 2: Run.** Expected: FAIL (module missing).
- [ ] **Step 3: Implement** `terrain_traps.py`, the scoring NaN rule and the canyon output. Thresholds from config.
- [ ] **Step 4: Run tests.** Then slow real-place tests on small windows: Kolasin canyon point (19.37729, 42.65872) is masked; Cemovsko polje (19.28, 42.33), Plantaze (19.20, 42.35), Zeta plain, Niksic field and Bar olive hills have at most 2 percent of cells masked.
- [ ] **Step 5: Report, do not rebuild yet.** `08_report_canyons.py` writes `docs/reports/2026-10-29-canyons.md`: for 8 named places, the share of cells and hectares masked, plus the list of municipalities with the largest masked share, and a note on anything that looks over-masked. **Gate: Vasilije checks this first-hand. No full rebuild until they approve.**

### Task 3: All crops at one spot

**Files:**
- Create: `data-prep/geosavjet/allcrops.py`, `data-prep/tests/test_allcrops.py`
- Modify: `data-prep/geosavjet/outputs.py`, `data-prep/scripts/03_build_suitability.py`

**Interfaces:**
- Produces per municipality `<slug>/all.bin.gz`: uint8, shape (height, width, 7) in `index.json` crop order, 255 = no data, plus `<slug>/all.json` with `{crops, width, height}`. `rank_at(values: Sequence[int], crop_order: Sequence[str]) -> list[tuple[str, int]]` best first, skipping 255.

- [ ] **Step 1: Write failing tests:** `test_all_roundtrip`, `test_rank_at_orders_best_first_and_skips_nodata`, slow `test_cemovsko_polje_ranks_vine_above_apple`.
- [ ] **Step 2: Run.** Expected: FAIL.
- [ ] **Step 3: Implement** `allcrops.py` and call it from the build after the seven crops of a municipality are scored.
- [ ] **Step 4: Run tests.** Expected: pass.

### Task 4: Build into a new folder and report

- [ ] **Step 1:** Only after Vasilije approves the Task 2 report: tell Vasilije the exact command and the new folder, then run `03_build_suitability.py --out ../web/public/data/suitability-v2` in the background (about 25 minutes). The old `suitability` folder is not touched.
- [ ] **Step 2:** Run `pytest -m slow` against the new folder (point `SUIT` at it). Report results, the new folder size and any place that looks wrong.
- [ ] **Step 3:** Ask Vasilije whether to switch the web app to the new folder and whether the old folder may be removed. Do nothing until they answer.
