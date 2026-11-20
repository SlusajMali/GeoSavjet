# Moja parcela: agro prognoza + radar (design, 2026-11-20)

Status: design only. No UI code before Gate 2.

## Goal
Extend the 7-day frost/heat block in "Moja parcela" (`web/src/ui/parcel.ts`, `web/src/analysis/frost.ts`, `fetchOutlook` in `web/src/map/api.ts`, Open-Meteo forecast) to a 16-day agro forecast, plus a rain radar layer on the result map. Keyless, from the browser.

## Endpoints (verified 2026-11-20, Podgorica 42.4411 N, 19.2636 E)
1. Forecast `https://api.open-meteo.com/v1/forecast`, `forecast_days=16`, `timezone=Europe/Podgorica`, `elevation=<parcel DEM height>`. 384 hours returned, cell elevation 49 m.
   - hourly, all 16 days: `temperature_2m` (17.7 °C), `dew_point_2m` (14.2), `vapour_pressure_deficit` (0.41 kPa, max 0.99), `et0_fao_evapotranspiration` (mm/h), `shortwave_radiation` (max 427 W/m²), `sunshine_duration` (s), `cloud_cover`, `wind_speed_10m`.
   - hourly, only 350 h (about 14.5 days, rest null): `soil_temperature_0cm/6cm/18cm/54cm` (15.1/15.9/15.3/15.3 °C; 0 cm min -2.2), `soil_moisture_0_to_1cm ... 27_to_81cm` (0.333 to 0.41 m³/m³).
   - daily: `temperature_2m_min/max` (11.1/17.7), `et0_fao_evapotranspiration` (0.86 mm), `sunshine_duration` (28 642 s), `daylight_duration`, `shortwave_radiation_sum` (5.79 MJ/m²), `precipitation_sum` (11.3 mm), `precipitation_probability_max` (98 %).
2. Ensemble `https://ensemble-api.open-meteo.com/v1/ensemble`, `models=ecmwf_ifs025`, `hourly=temperature_2m`, `elevation=` honoured (49 m gives member-0 min 1.4 °C, 900 m gives -4.2 °C). 51 members, 384 h, about 100 KB.
3. Archive `https://archive-api.open-meteo.com/v1/archive` (already used by Voda), daily min/max from 1 April to 6 days ago, for season GDD.
4. RainViewer `https://api.rainviewer.com/public/weather-maps.json`: CORS `*`, host `https://tilecache.rainviewer.com`, `radar.past` = 13 frames 10 min apart, `nowcast` and `satellite.infrared` empty. Tiles `{host}{path}/256/{z}/{x}/{y}/2/1_1.png`, cached 48 h. Docs: "Maximum zoom level is 7", only colour scheme 2 (Universal Blue). Coverage tile: Montenegro covered.

Terms: Open-Meteo free non-commercial, CC BY 4.0, under 10 000 calls a day. RainViewer: "This API is available for personal and educational use only", attribution mandatory, no SLA, no published rate limit. A school project fits; going commercial means dropping or licensing the radar (owner question).

## Derived outputs (all `procjena`, module `web/src/analysis/agroforecast.ts`, pure functions)
- **Mraz pri tlu, vjerovatnoća**: per night, share of the 51 ensemble members whose hourly 2 m minimum is <= +2 °C (ground/grass minimum on clear calm nights runs about 2 to 4 °C below screen air; WMO-No. 8 grass minimum, FAO 2005 "Frost protection", Snyder and de Melo-Abreu). Second line from the deterministic run: `soil_temperature_0cm` <= 0 °C. Shown as "oko 50 %", rounded to 10. Sample: 2026-11-24 51 %, 2026-11-25 53 % (27 % for <= 0 °C air). Crop sensitivity months reuse `FROST_SENSITIVE_MONTHS`.
- **Toplotni dani (GDD)**: daily `max(0, (Tmax + Tmin)/2 - base)`, Tmax capped at 30 °C for vine (Winkler et al. 1974, base 10, 1 Apr to 31 Oct). Bases per crop in `data-prep/config/crops.json` as `gdd_base_c`: loza 10, maslina 10, jabuka/kruška/šljiva/dunja/breskva 4.5 (Fahrenheit 40, common in pome and stone fruit phenology). Privremene, čeka potvrdu agronoma. Crops without a base show no GDD. Output: season so far (archive), plus next 16 days. Out of season: "Sezona brojanja počinje 1. aprila", last season total.
- **Toplotni stres**: count of days with Tmax >= 35 °C (`HEAT_C`, same rule as today), with VPD max >= 3 kPa noted as "vrlo suh zrak".
- **Korisna svjetlost**: daily light integral `DLI = shortwave_radiation_sum x 0.48 x 4.57` mol/m²/d (PAR fraction about 0.48, McCree 1972; 4.57 µmol/J). Sample 5.79 MJ gives 12.7. Plus sunshine hours.
- **ET0**: raw mm per day and 16-day sum. Irrigation advice belongs to the irrigation spec.

## Labels
Every number chip `procjena` ("model, ne mjerenje na parceli"); radar chip `stvarni podaci` ("radarski snimak, kašnjenje do 10 min"). Ensemble line: "51 varijanta modela ECMWF, mreža oko 25 km, korigovano na visinu parcele".

## Attribution lines
- "Weather data by Open-Meteo.com (CC BY 4.0)", already in the card, keep; add "ECMWF IFS ensemble".
- "Weather data by RainViewer" with link to rainviewer.com, visible on the map while radar is on, and in the footer source list.

## Privacy page line (`web/privatnost.html`, third parties list)
"<strong>RainViewer</strong>, radarski snimci kiše. Pregledač preuzima slike pločica za dio karte koji gledate; koordinate vaše parcele se ne šalju." Open-Meteo line gets "i prognoza za 16 dana za tačku parcele".

## UI sketch (inside Moja parcela)
```
Moja parcela
  Mraz i vrućina, narednih 16 dana        [procjena]
    Uto 24.11.  mraz pri tlu  oko 50 %   (bar, one per night, blue ramp)
    Sri 25.11.  mraz pri tlu  oko 50 %
    ostalo: ispod 10 %
  Toplotni dani (GDD, baza 10 °C)          [procjena]
    Sezona 2026: 2 140 · narednih 16 dana: +0 (van sezone)
  Svjetlost i isparavanje                  [procjena]
    Prosjek 16 dana: 2,6 h sunca, 9 mol/m² dnevno, ET0 0,6 mm dnevno
  Tlo (do 14 dana)                         [procjena]
    6 cm: 16 °C pada na 3 °C · vlaga 0,33 m³/m³
  [ Kiša uživo na karti ]  toggle, radar layer on the result map
  Zelenilo (NDVI) ... (unchanged)
```
Radar: one MapLibre raster source per frame (13), `tileSize 256`, `maxzoom 7` (overzoom), current frame opacity 0.7, others 0. Play/pause and time slider ("14:00, prije 10 min"); autoplay 500 ms per frame unless `prefers-reduced-motion`. Refresh `weather-maps.json` every 10 min only while radar is on and the tab visible. Off by default.

## Files
- `web/src/analysis/agroforecast.ts` (+ test): `frostProbability`, `gdd`, `heatDays`, `dli`, `soilSummary`.
- `web/src/map/api.ts`: `fetchAgroForecast`, `fetchEnsembleTmin`, `fetchSeasonDaily`, cached.
- `web/src/map/radar.ts` (+ test): `fetchRadarFrames`, `addRadar`, `removeRadar`.
- `web/src/explain/parcel.ts`, `web/src/ui/parcel.ts`, `parcel.css`, `crops.json` (`gdd_base_c`), `privatnost.html`, `footer.ts`.

## Tests
Fixtures cut from the 2026-11-20 responses: 26/51 members gives "oko 50 %"; GDD cap and floor; null soil hours skipped; DLI 5.79 gives 12.7; empty radar `past` gives "radar trenutno nije dostupan"; refresh stops when hidden. `frost.test.ts` stays green.

## Effort
About 1.5 days: analysis + tests 0.5, API + radar 0.5, UI after design approval 0.5.
