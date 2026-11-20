# Moja parcela: agro prognoza + radar (design, 2026-11-20)

Status: design only. No UI code before Gate 2.

## Goal
Extend the 7-day frost/heat block in "Moja parcela" (`web/src/ui/parcel.ts`, `web/src/analysis/frost.ts`, `fetchOutlook` in `web/src/map/api.ts`, Open-Meteo forecast) to a 16-day agro forecast, plus a rain radar layer on the result map. Keyless, from the browser.

## Endpoints (verified 2026-11-20, Podgorica 42.4411 N, 19.2636 E)
1. Forecast `https://api.open-meteo.com/v1/forecast`, `forecast_days=16`, `timezone=Europe/Podgorica`, `elevation=<parcel DEM height>`. 384 hours returned, cell elevation 49 m.
   - hourly, 16 days: `temperature_2m` (17.7 °C), `dew_point_2m`, `vapour_pressure_deficit` (0.41 kPa), `et0_fao_evapotranspiration`, `shortwave_radiation` (max 427 W/m²), `sunshine_duration`.
   - hourly, only 350 h (about 14.5 days): `soil_temperature_0cm/6cm/18cm/54cm` (15.1/15.9/15.3/15.3 °C), `soil_moisture_0_to_1cm ... 27_to_81cm` (0.333 to 0.41 m³/m³).
   - daily: `temperature_2m_min/max` (11.1/17.7), `et0_fao_evapotranspiration` (0.86 mm), `sunshine_duration`, `shortwave_radiation_sum` (5.79 MJ/m²), `precipitation_sum` (11.3 mm).
2. Ensemble `https://ensemble-api.open-meteo.com/v1/ensemble`, `models=ecmwf_ifs025`, `hourly=temperature_2m`, `elevation=` honoured (49 m gives member-0 min 1.4 °C, 900 m gives -4.2 °C). 51 members, 384 h, about 100 KB.
3. Archive `https://archive-api.open-meteo.com/v1/archive` (used by Voda): daily min/max since 1 April, for GDD.
4. RainViewer `https://api.rainviewer.com/public/weather-maps.json`: CORS `*`, `radar.past` = 13 frames, `nowcast` and `satellite.infrared` empty. Tiles `https://tilecache.rainviewer.com{path}/256/{z}/{x}/{y}/2/1_1.png`, cached 48 h. Coverage tile: Montenegro covered.

## RainViewer limits (its own pages, read 2026-11-20: api.html, api/transition-faq.html)
- Free tier: "personal, educational, and small community projects"; commercial use needs a contract.
- "Maximum zoom level set to 7": about 1.2 km pixels, so the radar is regional only, never parcel scale.
- "All color schemes except Universal Blue discontinued".
- "Nowcast (future) radar data discontinued" since 1 January 2026: past frames only, 10-min steps, about 2 h.
- "Rate limiting set to 100 requests/IP/minute": 13 frames x about 6 tiles per view is about 80 tiles, so preload once, no refetch on pan at zoom above 7.
- Attribution "Weather data by RainViewer" with a link to rainviewer.com is mandatory.

**Owner decision.** The owner now uses GeoSavjet for a company task, which is commercial use. RainViewer free tier is then not allowed, and Open-Meteo free tier (non-commercial, CC BY 4.0, under 10 000 calls a day) is not either; Open-Meteo sells a commercial API plan. Options:
- A. Stay educational/personal: build as specced.
- B. Commercial, no radar money: drop the radar, keep a plain link to the ZHMS radar page (meteo.co.me). Replace the live layer with Open-Meteo hourly `precipitation` on a 0.1° grid over Montenegro (about 270 points, one multi-coordinate request, cached 1 h), labelled "prognoza padavina, nije radar". Needs the paid Open-Meteo plan in commercial use, through a server proxy with the key.
- C. Commercial, no spend: no radar and no Open-Meteo blocks; the parcel card keeps NDVI only.

## Derived outputs (all `procjena`, module `web/src/analysis/agroforecast.ts`, pure functions)
- **Mraz pri tlu, vjerovatnoća**: per night, share of the 51 ensemble members whose hourly 2 m minimum is <= +2 °C (grass minimum on clear calm nights runs about 2 to 4 °C below screen air; FAO 2005 "Frost protection", Snyder and de Melo-Abreu). Second line: deterministic `soil_temperature_0cm` <= 0 °C. Rounded to 10 %. Sample: 24.11. 51 %, 25.11. 53 %. Sensitive months reuse `FROST_SENSITIVE_MONTHS`.
- **Toplotni dani (GDD)**: daily `max(0, (Tmax + Tmin)/2 - base)`, Tmax capped at 30 °C for vine (Winkler et al. 1974, base 10, 1 Apr to 31 Oct). Bases per crop in `data-prep/config/crops.json` as `gdd_base_c`: loza 10, maslina 10, jabuka/kruška/šljiva/dunja/breskva 4.5 (40 °F, common in fruit phenology). Privremene, čeka potvrdu agronoma. No base, no GDD. Output: season so far plus next 16 days; out of season, last season total.
- **Toplotni stres**: days with Tmax >= 35 °C (`HEAT_C`); VPD >= 3 kPa adds "vrlo suh zrak".
- **Korisna svjetlost**: `DLI = shortwave_radiation_sum x 0.48 x 4.57` mol/m²/d (PAR share 0.48, McCree 1972). 5.79 MJ gives 12.7. Plus sunshine hours.
- **ET0**: mm per day and 16-day sum; irrigation advice is in the irrigation spec.

## Labels
Numbers `procjena` ("model, ne mjerenje na parceli"); radar `stvarni podaci` ("radarski snimak, kašnjenje do 10 min, regionalno"). Ensemble: "51 varijanta modela ECMWF, mreža oko 25 km, korigovano na visinu parcele".

## Attribution
Keep "Weather data by Open-Meteo.com (CC BY 4.0)", add "ECMWF IFS ensemble". "Weather data by RainViewer" linked, on the map while radar is on, and in the footer list.

## Privacy line (`web/privatnost.html`)
"<strong>RainViewer</strong>, radarski snimci kiše. Pregledač preuzima pločice za dio karte koji gledate; koordinate parcele se ne šalju."

## UI sketch (inside Moja parcela)
```
Mraz i vrućina, narednih 16 dana   [procjena]
  Uto 24.11. mraz pri tlu oko 50 %  (one bar per night)
Toplotni dani (GDD, baza 10 °C)    [procjena]
Svjetlost i isparavanje            [procjena]
Tlo (do 14 dana)                   [procjena]
[ Kiša na karti, radar ]  toggle on the result map
Zelenilo (NDVI)  unchanged
```
Radar: one MapLibre raster source per frame, `maxzoom 7` (overzoom), current frame opacity 0.7. Play/pause and slider ("14:00, prije 10 min"); autoplay 500 ms per frame unless `prefers-reduced-motion`. Refresh the JSON every 10 min only while on and the tab visible. Off by default.

## Files
- `web/src/analysis/agroforecast.ts` (+ test): `frostProbability`, `gdd`, `heatDays`, `dli`, `soilSummary`.
- `web/src/map/api.ts`: `fetchAgroForecast`, `fetchEnsembleTmin`, `fetchSeasonDaily`, cached.
- `web/src/map/radar.ts` (+ test): `fetchRadarFrames`, `addRadar`, `removeRadar`.
- `web/src/explain/parcel.ts`, `web/src/ui/parcel.ts`, `parcel.css`, `crops.json` (`gdd_base_c`), `privatnost.html`, `footer.ts`.

## Tests
Fixtures from the 2026-11-20 responses: 26/51 gives "oko 50 %"; GDD cap and floor; null soil hours skipped; DLI; empty `past` gives "radar trenutno nije dostupan"; refresh stops when hidden.

## Effort
About 1.5 days: analysis 0.5, API + radar 0.5, UI 0.5 (after approval).
