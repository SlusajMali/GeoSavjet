# Crop suitability ("Gdje i kako uzgajati?"): design

Status: DRAFT for the user's approval. Nothing here is built yet. Items marked **(my call)** are
decisions made by Claude, not by the user. Agronomic numbers are provisional estimates, not
expert-confirmed.

## Intent
A farmer, or anyone planning to plant, picks a crop and a municipality and gets an honest map of
where that crop is likely to do well, down to patches of a few hundred square metres. The answer
comes from real geographic data and a transparent weighted formula, and it says how sure it is and
what the data cannot see. A human decides.

Why now: the user is building GeoSavjet as a full project (not a demo). Agriculture is the
long-term goal. Montenegro is about two thirds mountains, so farmland is scarce and small patches
matter.

## Goals
- Suitability score (0 to 100) per 20 m cell (400 m2) inside the chosen municipality.
- Suitable zones: groups of neighbouring good cells, ranked, each with a plain-language
  breakdown (what helped, what hurt), a confidence level, and a "what we cannot see" note.
- A very short summary line for the result, so a farmer can read it in a second.
- Two directions, same data: crop first ("where can I grow X?") and ground first ("what suits
  this piece of land?"). The ground-first view, used on "Imam svoju parcelu" or a click on the
  map, lists the crops ranked by score for that spot, with the factor breakdown. (User, 2026-10-29.)
- Land cover multiplies the score instead of being a 20% weight (user approved 2026-10-29).
- Weights and ranges in one config file an agronomist can edit later.
- Everything the farmer reads is Bosnian, Latin script, ijekavica.

## Non-goals (this version)
- No owner or sale lookup (Montenegrin law protects personal data). At most a plain link to the
  cadastre (Uprava za nekretnine).
- No real AI. The explanation is a template filled with real numbers. It sits behind one function
  so a Claude API + RAG call can replace it later.
- No sliders for the farmer. Weights are fixed per crop in the config file. (my call: keeps the
  flow simple; an expert view can come later.)
- No plant-health screen (NDVI this summer vs 2025) in this version. User decision: leave a
  clearly empty slot in the result for it and fill it when the NDVI layers are verified. The 2025
  NDVI is exported so it can be added.
- Soil, frost and water factors are OPTIONAL (user decision: add them if good data can be found,
  otherwise keep the base model). A factor is only used if its data is verified (see "Optional
  factors"); an unverified factor stays out of the score and is listed under "cannot see".

## Anti-goals (would make it a failure even if it works)
- Showing a precise-looking answer the data cannot support (for example claiming 20 m slope detail
  from a 30 m elevation model).
- Calling a formula "AI".
- A map and a text that disagree.
- A farmer left with a blank screen: "nothing found" must always offer a next step.

## What the farmer sees (flow, from the agreed mockup)
One long, centred page; smooth animated scroll between full-screen sections; space animation at
the top with the interface in front. The result is only a short scroll below the top.
1. Welcome. 2. Crop grid (2 wide): vinova loza, maslina, jabuka, šljiva, kruška, dunja, breskva,
"uskoro" placeholder. 3. Municipality (map or list of 23). 4. "Imam svoju parcelu" or
"Pronađi mi najbolja područja". 5. Cloud-curtain search transition with a small progress planet.
6. Result: map zooms to the municipality, suitable zones highlighted, click a zone for a popup.

Result details:
- **Summary line** above the map, for example: "3 područja pogodna za vinovu lozu u opštini Bar.
  Najbolje: 12 ha, ocjena 84." Numbers come from the real result.
- **Link "Tražite nešto drugo?"** next to it. It scrolls back to the crop section. (Suggested
  wording, the user wrote "mislile ste na nešto drugo", which should be checked for Bosnian.)
- One zone found: no "next" control. None found: say so honestly and suggest the nearest
  municipality that has suitable zones for the same crop.
- Own-parcel path: the farmer draws a parcel; the app shows the score breakdown for that area
  with the same popup content.

## Data
Prepared offline in `data-prep/`, never downloaded by the browser from Earth Engine.
| Layer | Source | Overview grid | Detail grid |
|---|---|---|---|
| Elevation, slope, aspect | Copernicus DEM GLO-30 (2024 release) | 100 m | 20 m (DEM is 30 m, so smoother) |
| Land cover | ESA WorldCover 2021 | 100 m | 20 m (from 10 m) |
| Plant health | Sentinel-2 summer NDVI 2026 and 2025 | 100 m | 20 m (from 10 m) |
Grid: EPSG:32634, 1601 x 1911 cells at 100 m. Files: `C:\geosavjet-data\raw\raster\`.
Loading: the country overview (100 m) is loaded first; when a municipality is chosen, only that
municipality's 20 m file is loaded. (my call: 23 small files instead of a north/centre/south stage.)

## The model (provisional, "privremene težine, čeka potvrdu agronoma")
Each factor becomes a 0..1 score with a simple curve: 1 inside the ideal range, falling linearly
to 0 at the edge of the acceptable range. Final score = weighted sum x 100.

Factors and starting weights (my call, same for all crops unless the crop file changes them):
elevation 0.30, slope 0.25, aspect (sun) 0.15, land cover 0.20, current NDVI 0.10.

Starting ranges per crop (my call, general knowledge, NOT expert-checked):
| Crop | Elevation ideal / acceptable (m) | Slope ideal / acceptable (deg) | Sun |
|---|---|---|---|
| Vinova loza | 0-500 / up to 700 | 3-15 / up to 25 (machinery limit ~15 deg; steeper = terraces, manual) | south-facing preferred |
| Maslina | 0-400 / up to 600 | 0-20 / up to 25 | south-facing preferred |
| Jabuka | 400-1000 / 200-1200 | 0-12 / up to 20 | neutral |
| Šljiva | 200-900 / 100-1100 | 0-15 / up to 25 | neutral |
| Kruška | 200-900 / 100-1100 | 0-12 / up to 20 | neutral |
| Dunja | 200-800 / 100-1000 | 0-12 / up to 20 | neutral |
| Breskva | 0-400 / up to 600 | 0-12 / up to 20 | south-facing preferred |
Regions: jabuka, šljiva, kruška, dunja are presented as northern crops; breskva as a southern crop.
They are not blocked outside those regions; the elevation curve does the work.

Gates (score forced to 0, cell excluded): built-up or water share above 30% of the cell.
Land cover score otherwise from the cell's class shares: cropland 1.0, grassland 0.9, shrub 0.7,
bare 0.4, tree cover 0.3 (clearing needed). Flat cells (slope under 2 deg) get a neutral sun score.
Sun uses `northness` (downslope direction): south-facing = northness near -1.

Zones: connected cells with score at or above 60 (my call, configurable). Smallest zone shown:
one cell (400 m2). Zones under 5 cells are marked low confidence (a cell mixes field, road and
trees). Zones are ranked by score x area.

## Research notes behind the ranges (checked online 2026-10-29)
General agronomy sources, mostly NOT from Montenegro, so ranges stay provisional:
- Olive: FAO EcoCrop gives annual rain 400-700 mm optimal, soil pH 6-7, good drainage; olive is
  cold-sensitive, so low altitude and frost-free sites matter most.
- Vine: avoid cold-air pools (valley floors); gentle to moderate slope with good air drainage;
  south exposure for ripening; well-drained soil, pH about 6-6.5; machinery limit about 15% slope.
- Stone and pome fruit: sheltered, gently sloped site without frost pockets; warm south exposure
  suits peach and plum; cooler east/north slopes suit apple and pear. Typical chilling needs:
  apple 500-1000 h, pear 700-800 h, plum 250-700 h, peach 500-800 h (no quince figure found).
Sources: FAO EcoCrop (olive data sheet), university extension guides (NC State, Oregon State,
Texas A&M, UC), Perennia and UGA viticulture guides.

## Optional factors (added only if the data is verified)
- Cold: minimum temperature of the coldest month (WorldClim, about 1 km, via Earth Engine).
  Coarse, so it only separates warm coast from cold interior.
- Frost-pocket risk: low position in the terrain (valley floors collect cold air), computed
  from the 20 m elevation we already have. No new download.
- Soil: pH and texture from a global soil dataset (SoilGrids / OpenLandMap, about 250 m). Montenegro
  is mostly karst, where global soil maps are weak, so this would carry a low weight and a clear
  warning. Montenegro's own soil map (1:50 000, 1959-1984) exists but I found no open download.
- Water: distance to rivers and lakes from OpenStreetMap, as a proxy for irrigation access.
  Not a measure of water rights or supply.
Each optional factor must pass a check against known places before it enters the score.

## Agronomist contacts (in the result)
No personal names or phone numbers are stored. The result shows the nearest regional centre of the
Ministry's advisory service for plant production (centres reported in Berane, Bijelo Polje,
Pljevlja, Niksic, Cetinje, Podgorica, Bar, Herceg Novi; the list is not fully consistent across
sources) and a link to the official gov.me contact page, with the text "provjerite aktuelne
kontakte". Phone numbers found online were years old and conflicting, so they are not copied.

## Confidence
Per zone: high / medium / low, from (a) number of clear satellite images (`n_clear`, few = lower),
(b) zone size (small = lower), (c) whether land cover in the zone is mixed. The popup states the
date of the newest image used (`last_day`).

## What the data cannot see (always shown)
Soil type and depth, water and irrigation, frost pockets and local wind, ownership and legal use
(zoning, protected areas), existing buildings under 20 m, and anything that changed after the newest
satellite image. A field check is always recommended.

## Interfaces (so the later upgrade does not rewrite the app)
- `web/src/analysis/`: the one place for the scoring maths (pure functions: layers + crop config
  in, score grid + zones out). Can move to FastAPI later.
- `web/src/explain/`: one function `explain(result, context) -> text`. Today: Bosnian templates
  filled with real values. Later: Claude API + RAG.
- `data-prep/config/crops.json`: ranges and weights per crop, one place to edit.

## Left to the builder
Exact curve shapes, file formats served to the browser (compact binary per municipality), how
zones are traced, the search animation timing, and tests on known places (for example check that
Bar's coastal terraces score high for maslina and Durmitor's high plateau scores near zero).
Tests must compare results with real, checked locations before anything is called finished.

## Decisions by the user (2026-10-29)
- Scores and the "Tražite nešto drugo?" link: approved. Ranges: approved, researched further.
- No sliders; weights only in the config file. Plant-health slot left empty for later.
- Soil/frost/irrigation: add if good data is found. Agronomist: show contact route (above).
- Build autonomy granted for the data and model work. The farmer-facing screens still wait for
  Figma designs the user approves.

## Architecture change (my call)
Scores are computed offline in Python (one tested module, driven by the config file) and the
browser only displays the result files. This replaces the earlier idea of scoring in the browser,
because weights no longer change live, and the same Python module can later run inside FastAPI.
