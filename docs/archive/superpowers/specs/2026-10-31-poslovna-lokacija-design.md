# Poslovna lokacija (vector segment): design

Date: 2026-10-31. Status: written from Vasilije's go-ahead ("do the Poslovna lokacija section, you can do a lot on your
own, show me the end results"); the how-it-gets-made calls below are mine, marked as such. The UI is not coded before the
Figma screens are approved (CLAUDE.md gate); the data layer and the scoring maths are built now.

## Intent

A manager or businessperson picks a business type and a municipality and gets the three best places to open, each with a
plain breakdown: how many people live nearby, what draws customers, who the competitors are, and what the data cannot see.
Kept small (a class project) and honest: it is an estimate from open map data, not a market study. A human decides.

## Goals

- Six business types: kafić, restoran, apoteka, market, dostavna baza, škola.
- H3 hexagon grid, resolution 8 for the whole country, resolution 9 when zoomed to one municipality.
- Score = demand minus competitors, shown as a map of hexagons and a top 3 with a breakdown per place.
- Every number labelled stvarni podaci (counted from OSM / WorldPop), procjena (our score), or demo.
- Weights and catchment sizes in ONE editable config (`data-prep/config/business_types.json`), marked "privremene težine".

## Non-goals and anti-goals

- No owner lookup, no rent or price data (we have none), no foot-traffic counts, no routing: distances are straight-line and
  always labelled "vazdušna udaljenost, ne po putu".
- Not called AI. A fixed formula with template explanations; the GEO assistant can later explain it from the same text.
- Anti-goal: a confident "best place" where OSM is thin. Where a municipality has few mapped places the confidence says so.

## How it works (my calls)

1. **Features, built offline in Python** (`data-prep/scripts/09_build_location_features.py`): OSM points of interest
   (nodes and building-ways, way centre) grouped into categories, road length by class, and WorldPop 2020 population
   (100 m, summed into hexagons). Output: `web/public/data/location/features_r8.json` (whole country) and
   `features_r9/<opština>.json`. Each cell: population, counts per category, main-road length, municipality.
2. **Scoring in TypeScript** (`web/src/analysis/location.ts`, tested), so it can move to FastAPI later with the other maths.
   For a candidate cell: demand = sum over the catchment of (people + attractor equivalents) with a linear distance decay;
   competition = same-type places in the catchment with the same decay. Both are scaled 0 to 1 by the municipality's
   maximum, score = 100 x (demand - lambda x competition), clipped to 0..100. Lambda is per business type.
3. **Top 3** are the best cells that are not neighbours (at least two rings apart), so the answer is three different places.
4. **Breakdown per place**: people in the catchment, attractors found (names where OSM has them), competitors found with the
   nearest one's straight-line distance, scaled demand and competition, score, confidence, "what the map cannot see".
5. **Confidence** is low when the municipality has few mapped places of the relevant categories compared with its population
   (OSM is volunteer-made and uneven), otherwise medium; never "high" in v1, because we have no ground-truth check.

## Left to the builder

Colours and layout (Figma, approval first); the exact legend; whether res 9 files are lazy-loaded; extra business types.

## Open (needs Vasilije)

Whether a ready-made age split (schools) should be added from WorldPop age/sex grids; v1 uses total population as a proxy
and says so.
