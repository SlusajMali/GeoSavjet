# Satelitski prikaz stanja usjeva (design, 2026-11-20)

Status: design only, waits for owner approval. Extends "Moja parcela" (web/src/ui/parcel.ts).

## Goal
A farmer who marked a parcel sees, beyond NDVI: chlorophyll (NDRE), leaf water (NDMI), a cautious drought-stress sign, a
zone map of weaker and stronger parts of the parcel relative to its own median, a time series per index, and the date of
the last clear image. Everything runs in the browser, keyless, nothing stored on our server.

## Data source (verified 2026-11-20 with real requests)
- Microsoft Planetary Computer, collection `sentinel-2-l2a`, the same service ndvi.ts already uses. Keyless,
  `access-control-allow-origin: *` on both STAC search and Data API.
- Point read with B04, B05, B08, B8A, B11, SCL answered at 19.25, 42.40 (scene 2026-11-06, SCL 5).
- `GET /api/data/v1/item/bbox/{minx},{miny},{maxx},{maxy}.npy?collection=sentinel-2-l2a&item=..&assets=B04&assets=B05&assets=B08&assets=B8A&assets=B11&assets=SCL&width=17&height=11&resampling=nearest`
  returned a uint16 array (7, 11, 17) (6 bands + mask), 2.7 KB, 0.7 to 1.1 s, CORS open. NPY has a plain text header, so a
  20-line parser is enough (no library).
- Earth Search (element84) also has CORS on search, but reading pixels from raw COGs costs whole tiles (see ndvi.ts
  header), so it stays the fallback only.
- Montenegro lies fully in UTM zone 34N; native grid is 10 m (B04, B08) and 20 m (B05, B8A, B11, SCL).

## Formulas (from L2A digital numbers; baseline 04.00+ subtracts 1000, as `ndviFromDn` does)
- NDVI = (B08 − B04) / (B08 + B04), 10 m. Rouse et al. 1974.
- NDRE = (B8A − B05) / (B8A + B05), 20 m, both bands at the same resolution. Barnes et al. 2000; red-edge chlorophyll
  sensitivity for Sentinel-2: Clevers and Gitelson 2013. A chlorophyll proxy, only indirectly nitrogen.
- NDMI = (B8A − B11) / (B8A + B11), 20 m. Gao 1996 (NDWI), Wilson and Sader 2002 (NDMI name).
- Cloud mask: Sen2Cor SCL, keep 4, 5, 6, 7 (same set as `CLEAR_SCL`). A scene counts for the parcel only when at least
  80 % of its pixels are clear.
- Parcel value per scene = median of clear pixels. Zones use the latest clear scene in the growing season (Apr to Oct):
  pixel − parcel median < −0.05 "slabije", > +0.05 "jače", else "kao prosjek parcele". If every pixel is within ±0.05 the
  map says "parcela je ujednačena" instead of forcing classes. Thresholds privremeni, čekaju potvrdu agronoma.
- Drought sign (procjena): NDMI in the latest scene at least 0.10 below the parcel's own value in the same half-month a
  year earlier, AND Open-Meteo past-30-day precipitation minus ET0 below −40 mm (weather already fetched for alerts).
  Both must hold, otherwise no sign. Never shown outside Apr to Oct.

## Parcel shape and pixel size
Today a parcel is one point. Zones need an area. v1: the farmer taps 3 to 12 corners on the map (plain MapLibre clicks,
no draw library); the polygon is saved with the parcel in localStorage. No polygon means no zone map, only point series.
- One 20 m pixel is 400 m². 1 ha = 25 pixels, 0.25 ha about 6, and edge pixels mix in road, hedge or neighbour.
- Rule: zones only with at least 12 interior 20 m pixels (about 0.5 ha). Smaller parcels get the time series and a line
  saying the parcel is too small for a zone map at 20 m.
- Vineyards and orchards: rows narrower than 20 m mean every pixel mixes canopy and inter-row soil or grass.
- The bbox is requested in lon/lat at about 20 m per pixel, so pixel edges do not match native pixels exactly. Pixels
  are drawn as squares; no smoothing that would suggest detail the satellite does not have.

## What the satellite cannot see (shown in the popup, Bosnian)
Disease or pest species, fruit load and quality, soil nutrients, the cause of a weak zone (water, soil, shade, frost,
older trees), anything under thin haze the SCL mask misses, steep north slopes in winter shadow, weeks of cloud in
winter. NDRE is not a fertiliser recommendation; the app never gives products or doses.

## Labels
- Index values, series, zones: chip "Stvarni podaci (Sentinel-2), oblaci isključeni", existing class `chip real`.
- Drought sign: chip "Procjena", thresholds privremeni.
- Copernicus attribution line reused from the NDVI block.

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
One bbox read per picked scene replaces the point read: 6 bands give all three indices. Same `pickScenes` (one per half
month), about 48 reads, 4 parallel, 10 to 20 s, under 150 KB total. Abort on card close as today.

## Files
- add `web/src/analysis/npy.ts` + test: NPY header and uint16 body parser.
- add `web/src/analysis/cropstatus.ts` + test: indices from DN, clear-pixel mask, parcel median, zones, half-month series,
  drought rule, polygon-to-bbox and point-in-polygon. Reuses `PC_STAC_URL`, `parseScenes`, `pickScenes`, `CLEAR_SCL` from
  ndvi.ts.
- add `web/src/explain/cropstatus.ts` + test: Bosnian lines, index notes, limits list, too-small and uniform messages.
- add `web/src/ui/parcel-draw.ts`: corner tapping, polygon outline, zone image layer.
- change `web/src/ui/parcel.ts` (new block, polygon in SavedParcel, old saved points still load), `parcel.css`.

## Tests
Vitest, no network: DN offset by baseline, nodata 0, cloud SCL rejected, 80 % rule, median with odd/even counts, zone
thresholds and uniform case, too-small rule, drought both-conditions and season gate, NPY parse of a recorded 2.7 KB
fixture (from the request above), fetch mocked for abort and partial failure. Bosnian copy checked for ijekavica.
Manual: one real parcel near Podgorica on desktop and phone width.

## Effort
About 3 working days: analysis + NPY + tests 1 day, explain 0.5, polygon drawing and zone layer 1, parcel.ts wiring,
review fixes 0.5. UI look needs owner approval before code.

## Open questions for the owner
1. Should the existing NDVI also switch from the single point to the parcel median (fewer requests, visible change)?
2. Corner tapping in v1, or a fixed square around the point first?
