# Solarni potencijal: design

Date: 2026-10-31. Status: data and analysis layer only, built on Vasilije's go-ahead for the nav section; the how-it-gets-made
calls below are mine, marked as such. No UI, no Figma, no design: the UI is not coded before the Figma screens are approved
(CLAUDE.md gate).

## Intent

A person (a household with a roof, a small investor, a municipality) asks: where in Montenegro does a solar installation
produce most, and which places are good for a small ground plant? The answer is a yield estimate in kWh per kWp per year for
any spot, and the three best candidate sites per municipality, each with a plain breakdown: yield, slope, aspect, land cover,
distance to road, power line and settlement, confidence, and what the model cannot see. It is an estimate from open data, not
an engineering study. A human decides.

## Goals

- A yield map of the whole country (100 m cells) usable for rooftops: "this spot gets about X kWh per installed kWp per year".
- Top 3 ground-plant sites per municipality (23), each a hexagon (H3 resolution 8, about 74 ha) with at least 3 ha of eligible land.
- Every number labelled stvarni podaci (counted or measured from a source), procjena (our model or score), or demo.
- A physical model anyone can follow, checked against PVGIS (EU JRC) at 10 known places, with the error published
  (`web/public/data/solar/validation.json`) and quoted in the explanation.
- Weights and thresholds in ONE editable config (`data-prep/config/solar.json`), marked "privremene težine".

## Non-goals and anti-goals

- No owner lookup, no land prices, no permits, no grid-capacity data, no feed-in tariff or payback calculation: we have none of it.
- No roof-by-roof analysis: buildings are not in the elevation data, so rooftop numbers are for the spot, not for one roof.
- No routing: distances are straight-line, always labelled "vazdušna udaljenost, ne po putu".
- Not called AI. A fixed physical formula plus a fixed scoring formula with template text.
- Anti-goal: a confident "best site" in steep, high or shaded terrain. Those sites get confidence "niska"; never "visoka" in v1.

## How it works (my calls)

1. **Irradiation model, offline in Python** (`data-prep/geosavjet/solar.py`, plain textbook steps): sun position for a typical day
   of each month; Ineichen-Perez clear-sky radiation with elevation correction; a clear-sky index per month and cell for clouds;
   Erbs beam/diffuse split; Hay-Davies transposition to the tilted plane; terrain shading from a horizon line computed from the
   100 m elevation model (24 directions, up to 10 km); PV energy with 14 % system loss, a 6 % optical loss and the cell temperature.
   The reference plant is fixed: 30 degrees tilt, facing south. Result: kWh per kWp per year.
2. **Slope and aspect** enter in two places: the terrain horizon (shading) and the site score (steep or north-facing ground is
   worse and gets a penalty). The panel is always modelled facing south, as a racking system would be built; the model does not
   lay panels flat on the slope.
3. **Clouds are the only fitted part.** Six numbers of the clear-sky index (season, precipitation, elevation, latitude) are fitted on
   46 random PVGIS points (2 per municipality). The 10 named places (Podgorica, Ulcinj, Bar, Kotor, Nikšić, Žabljak, Pljevlja, Plav,
   Berane, Bijelo Polje) are never used for fitting, so the check on them is a real hold-out. PVGIS is itself a satellite-based
   model, not a ground measurement; we say so in the explanation.
4. **Eligible ground** (100 m cell): ESA WorldCover class grass, cropland, shrub or bare (never forest, built-up, water, wetland,
   snow), slope up to 15 degrees, elevation up to 1800 m. Cropland and shrub score lower (farmland has another use, shrub must be cleared).
5. **Site = H3 res 8 hexagon** with at least 3 ha of eligible land. Per hexagon we store means over its eligible cells and the
   distance of its best cell to the nearest road, power line or substation, and settlement (OSM, straight line).
6. **Scoring in TypeScript** (`web/src/analysis/solar.ts`, tested): weighted sum of seven 0..1 factors (yield 0.35, terrain 0.15, land
   cover 0.10, road 0.15, power line 0.15, settlement 0.05, size 0.05), small penalty above 1200 m (snow). Top 3 per municipality at
   least two rings apart. Confidence is "niska" when terrain shading is over 8 %, elevation over 1300 m, mean slope over 10
   degrees or fewer than 5 ha of eligible land; otherwise "srednja".
7. **Text in Bosnian** behind one function (`web/src/explain/solar.ts`), so templates can be swapped for a Claude + RAG call later.

## What the model cannot see (stated in every result)

Shading by buildings and trees, grid connection and its capacity, land ownership, building permits and spatial plans, protected
areas, snow on panels, soil and flood risk, and the exact parcel: a hexagon is about 74 ha and its eligible land may be scattered.

## Left to the builder

Colours and layout (Figma, approval first); how the yield raster is coloured (colour-blind safe, calm ramp); whether the yield
raster is shown at all zoom levels.

## Open (needs Vasilije or an expert)

- Weights, slope limit (15 degrees) and minimum site size (3 ha) are guesses: a solar engineer should confirm them.
- Whether to add protected areas (Natura 2000, national parks) as a hard exclusion; needs a data source.
- Whether to add a simple payback estimate; needs electricity price and tariff rules, which we do not have.
