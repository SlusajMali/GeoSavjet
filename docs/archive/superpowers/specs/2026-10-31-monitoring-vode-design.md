# Monitoring kvaliteta vode: design

Date: 2026-10-31. Status: data and analysis layer built; no UI, no Figma (CLAUDE.md gate: UI code starts only after the
approved Figma screens). Calls marked **(mine)** are the builder's choices and can be changed.

## Intent

Show, for Montenegro's main lakes and reservoirs, how the surface water looks from a satellite right now compared with the
same lake's own past: how much water there is, whether the colour signal that goes with algae (chlorophyll) is higher than
usual, and whether the water is more turbid than usual. A human decides what to do with it (take a sample, call the
authority, nothing).

## Goals

- Ten water bodies: Skadarsko jezero (Montenegrin part), Pivsko, Slano, Krupačko, Vrtac (retention basin), Šasko, Plavsko,
  Crno jezero (Žabljak), Biogradsko, Liverovići. List in `data-prep/config/water_lakes.json`.
- Monthly series from January 2019 to the last complete calendar month (the script computes it from today's date).
- Three satellite INDICES per lake and month, each with the number of clear observations behind it:
  water extent (MNDWI > 0), chlorophyll-a proxy (NDCI), turbidity proxy (red reflectance, band B4).
- A value is `null` with a reason (`nema_snimaka`, `oblaci`, `led`, `malo_piksela`) when too few clear pixels exist.
- Comparison of the latest state with the lake's own history, a trend flag, and a full breakdown, in one tested TypeScript
  module (`web/src/analysis/water.ts`) so it can move to FastAPI later.
- Bosnian explanation templates (`web/src/explain/water.ts`), every number labelled stvarni podaci (satellite value) or procjena.

## Non-goals and anti-goals

- No statement that water is safe, clean, drinkable, swimmable or polluted. The output only says "higher / lower / usual
  compared with this lake's own past" and how much data stands behind it. The disclaimer text is part of every explanation.
- Not laboratory data and not calibrated to mg/m3: NDCI is an uncalibrated ratio, red reflectance is not NTU.
- No national ranking of lakes against each other (different lakes have different normal values), no alerts, no map UI yet.
- Sea coast (Buljarica) is not covered: **(mine)** shallow sea water, sand and waves need a different method. Bilećko jezero
  is mostly in Bosnia and Herzegovina and only partly inside the Montenegrin extract.
- Not called AI: fixed thresholds and template sentences. The GEO Savjetnik can later explain from the same text.

## How it works

1. **Lake polygons** (`10_extract_lakes.py`): OSM `natural=water` areas matched by name inside a bounding box. The mapped
   shoreline is volunteer-drawn and is NOT the water level of a given day. Skadarsko jezero is clipped to the country
   outline (geoBoundaries ADM1 union; `me.json` is too coarse at the lake). Each lake gets a **core** (shoreline pulled in
   15 to 100 m, where the indices are read, to avoid mixed land/water pixels) and a **reference area** (shoreline plus
   100 m, where the water extent is read, so reservoirs can shrink or grow). Distances and pixel sizes in `water_lakes.json` **(mine)**.
2. **Earth Engine statistics** (`11_export_water_scenes.py`, free unpaid use, project geo-savjet): Sentinel-2 L2A
   `COPERNICUS/S2_SR_HARMONIZED` with the CloudScore+ mask (`cs_cdf >= 0.60`, same as the crop segment) plus the Scene
   Classification Layer: saturated, cloud shadow, cloud, cirrus and snow/ice pixels are removed. One row per image (granule).
   Statistics at 10 m (small lakes), 20 m, or 40 m (Skadarsko jezero, to keep requests small) **(mine)**.
3. **Monthly JSON** (`12_build_water_json.py`) with these rules **(mine)**:
   - a day counts as a scene when its footprint covers at least 50 % of the lake reference area; granules of one day are
     summed if they are disjoint pieces, otherwise the clearest is used;
   - a day is usable for extent when at least 50 % of the reference area is clear and not more than 20 % is snow or ice;
   - a day is usable for the indices when, in addition, at least max(30, 20 % of core pixels) are clear water pixels;
   - the month value is the median of the usable days; none usable gives `null` and a reason.
   Output: `web/public/data/water/lakes.json` (simplified shorelines, 25 m tolerance), `series/<lake>.json`, `summary.json`.
4. **Analysis** (`web/src/analysis/water.ts`): compares the latest usable month with the same season (month plus or
   minus one) of EARLIER years of the same lake **(mine)**, because lakes change with the season. Needs at least 6 baseline
   values, else "nema poređenja". Robust z-score (median and MAD): `|z| >= 1` is "viši/niži od uobičajenog", `|z| >= 2` is
   "znatno". Trend: median of each year's June to September values, Mann-Kendall at p < 0.1 and Theil-Sen slope, needs 4
   years with at least two usable summer months. A difference smaller than a noise floor (extent 5 % of the median, NDCI
   0.03, red reflectance 0.005) is always "uobičajeno", whatever the z-score says **(mine)**; the extent of lakes with a
   reference area under 1 km2 never raises the attention flag, because forest shade makes it jump. Attention flags only the direction that matters: more chlorophyll proxy,
   more turbidity, less water. Data quality (`dobra / ograničena / slaba / nema`) from clear days, staleness, ice, clouds,
   lake size and history length.
5. **Explanations** (`web/src/explain/water.ts`): fixed Bosnian sentences, Latin script, ijekavica, disclaimer always
   attached, lake-specific "what the satellite cannot see".

## What satellites cannot see

- Bacteria and microbiological quality, nutrients (nitrogen, phosphorus), heavy metals, oil and other pollutants.
- Depth and volume: extent is a surface area, not a water level; for reservoirs a lower extent can be dam management.
- Anything below the top layer of water (a satellite sees roughly the first decimetres, in clear water a few metres).
- Anything under cloud, shadow, ice or snow. Small and mountain lakes (Crno, Biogradsko, Plavsko) are often frozen in winter
  and shaded by forest.
- The difference between algae and floating plants (reeds, water lilies on Skadarsko jezero) or sediment from rivers and
  flooding: they can give a similar signal. Wind, sun glint and shallow bottoms also change the colour.
- Anything legal: this is not an official finding, a bathing-water classification or a permit. Authorised laboratories
  and the competent services decide that.

## Known limits of this build

- NDCI is noisy over very clear, dark water (reflectance near zero); pixels where B4 + B5 < 0.01 are dropped, and small
  lakes have few pixels. The quality note says so. NDCI is mostly negative in these lakes (clear water); only its change
  against the lake's own past carries meaning.
- Water extent of the small forest lakes (Crno, Biogradsko) swings from month to month (shade, snow, 10 m pixels): treat it
  as rough. Vrtac is a retention basin that is nearly dry most of the year (extent near zero), so it has indices in only
  a few months; that is what the satellite shows, not a gap to fill.
- Skadarsko jezero extent saturates inside its reference area (about 92 to 96 % of it is water all year), so it says little
  about the water level.
- OSM polygons may be old or approximate; the reference area is shoreline plus 100 m.
- Only the earlier years of the same lake are the yardstick, so "usual" means "usual for 2019 onward", not a long climate record.
- The thresholds (50 %, 20 %, 30 pixels, |z| 1 and 2, p 0.1) are the builder's, not validated against field data.
  Marked "privremeno, čeka potvrdu stručnjaka".
