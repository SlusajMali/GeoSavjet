# Satelitski prikaz stanja usjeva (design, 2026-11-20)

Status: design only, waits for owner approval. Extends "Moja parcela" (web/src/ui/parcel.ts).

## Goal
Beyond NDVI: chlorophyll (NDRE), leaf water (NDMI), a cautious drought sign, a zone map relative to the parcel's own
median, a series per index, last clear image date. Browser only, keyless, nothing on our server.

## Data source (verified 2026-11-20 with real requests)
- Microsoft Planetary Computer `sentinel-2-l2a` (already used by ndvi.ts): keyless, `access-control-allow-origin: *` on
  STAC search and Data API. Point read of B04, B05, B08, B8A, B11, SCL worked at 19.25, 42.40 (2026-11-06).
- `GET /api/data/v1/item/bbox/{minx},{miny},{maxx},{maxy}.npy?collection=sentinel-2-l2a&item=..&assets=B04&assets=B05&assets=B08&assets=B8A&assets=B11&assets=SCL&width=17&height=11&resampling=nearest`
  returned uint16 (7, 11, 17) (6 bands + mask), 2.7 KB, 0.7 to 1.1 s, CORS open. NPY needs a 20-line parser, no library.
- Earth Search (element84) has CORS too, but raw COG reads cost whole tiles; fallback only.
- Native grid: 10 m (B04, B08), 20 m (B05, B8A, B11, SCL). Montenegro is fully in UTM 34N.

## Formulas (L2A digital numbers; baseline 04.00+ subtracts 1000, as `ndviFromDn` does)
- NDVI = (B08 − B04) / (B08 + B04), 10 m. Rouse et al. 1974.
- NDRE = (B8A − B05) / (B8A + B05), 20 m. Barnes et al. 2000; Clevers and Gitelson 2013 (Sentinel-2 red edge).
  Chlorophyll proxy, only indirectly nitrogen.
- NDMI = (B8A − B11) / (B8A + B11), 20 m. Gao 1996 (NDWI), Wilson and Sader 2002 (NDMI name).
- Cloud mask: Sen2Cor SCL, keep 4 to 7 (`CLEAR_SCL`). A scene counts only when at least 80 % of parcel pixels are clear.
- Parcel value per scene = median of clear pixels. Zones use the latest clear scene in Apr to Oct:
  pixel − median < −0.05 "slabije", > +0.05 "jače", else "kao prosjek". All within ±0.05: "parcela je ujednačena", no
  forced classes. Thresholds privremeni, čekaju potvrdu agronoma.
- Drought sign (procjena): latest NDMI at least 0.10 below the parcel's own value in the same half-month a
  year earlier AND Open-Meteo 30-day precipitation minus ET0 below −40 mm. Both must hold; Apr to Oct only.

## Parcel shape and pixel size
Today a parcel is one point; zones need an area. v1: the farmer taps 3 to 12 corners (plain MapLibre clicks), polygon
saved in localStorage. No polygon: series at the point only.
- One 20 m pixel is 400 m². 1 ha = 25 pixels, 0.25 ha about 6, and edge pixels mix in road, hedge or neighbour.
- Zones only with at least 12 interior 20 m pixels (about 0.5 ha); smaller parcels get series plus a "premala" line.
- Vineyard and orchard rows are narrower than 20 m: every pixel mixes canopy and inter-row soil or grass.
- Bbox is read in lon/lat at about 20 m, so edges do not match native pixels exactly. Squares drawn, no smoothing.

## What the satellite cannot see (shown in the popup, Bosnian)
Disease or pest species, fruit load, soil nutrients, the cause of a weak zone, thin haze SCL misses, north slopes in
winter shadow, cloudy winter weeks. NDRE is not a fertiliser recommendation; no products or doses, ever.

## Labels
Indices, series, zones: `chip real` "Stvarni podaci (Sentinel-2), oblaci isključeni". Drought sign: "Procjena". Copernicus
line reused.

## UI sketch (inside Moja parcela, below the frost block)
```
h5  Stanje usjeva sa satelita
    chip: Stvarni podaci (Sentinel-2), oblaci isključeni
    Zadnji snimak bez oblaka: 6. 11. 2026. (14 dana)
    [Zelenilo] [Hlorofil] [Voda u listu]        three plain text tabs, one active
    zone map: parcel outline on the map, 20 m squares in a 3-step brown / pale / teal ramp (colour-blind safe),
              legend in words: slabije od prosjeka parcele / kao prosjek / jače
    line chart, same style as the NDVI chart: parcel median, last 12 months solid, year before dashed
    two short lines from explain/ (what the index means, how this year compares)
    [Znak sušnog stresa] only when both conditions hold, chip Procjena
    fine print: pixel size, the "cannot see" list, Copernicus line
    button: Označi granice parcele   (when no polygon yet)
```

## Requests
One bbox read per scene from `pickScenes` gives all indices: about 48 reads, 4 parallel, 10 to 20 s, under 150 KB, abort
on card close.

## Files
- add `web/src/analysis/npy.ts` + test: NPY header and uint16 body parser.
- add `web/src/analysis/cropstatus.ts` + test: indices from DN, clear-pixel mask, parcel median, zones, half-month series,
  drought rule, point-in-polygon. Reuses `PC_STAC_URL`, `parseScenes`, `pickScenes`, `CLEAR_SCL`.
- add `web/src/explain/cropstatus.ts` + test: Bosnian lines, index notes, limits list, too-small and uniform messages.
- add `web/src/ui/parcel-draw.ts`: corner tapping, polygon outline, zone image layer.
- change `web/src/ui/parcel.ts` (new block, polygon in SavedParcel, old saved points still load), `parcel.css`.

## Tests
Vitest, no network: baseline offset, nodata, cloud SCL, 80 % rule, median, zone thresholds and uniform case, too-small,
drought rule and season, NPY parse of the recorded 2.7 KB fixture, mocked fetch for abort and partial failure. Manual:
one real parcel near Podgorica, desktop and phone.

## Effort
About 3 days: analysis + tests 1, explain 0.5, polygon and zone layer 1, wiring and review 0.5. Look needs owner approval.

## Open questions for the owner
1. Should the existing NDVI also switch from the single point to the parcel median (fewer requests, visible change)?
2. Corner tapping in v1, or a fixed square around the point first?
