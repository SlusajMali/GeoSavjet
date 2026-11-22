# Moja parcela, wave 1 (analysis and storage) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build the data and maths behind wave 1 of Moja parcela (several saved parcels, 16-day agro forecast with ensemble frost chance, radar frame data, disease rules, FAO-56 irrigation, one merged warning list) with no new UI.

**Architecture:** Pure functions in `web/src/analysis` (maths) and `web/src/explain` (Bosnian lines), fetchers in `web/src/map` that never throw and resolve to `null`, parcel storage in `web/src/data`. One agro forecast fetch (past 7 + 16 days) feeds frost, heat, disease and irrigation. Every rule parameter lives in `web/src/analysis/agro-params.ts` with its source; a rule whose source could not be read ships disabled ("uskoro").

**Tech Stack:** Vite + plain TypeScript, vitest (`environment: "node"`), Open-Meteo forecast / ensemble / archive / elevation APIs, RainViewer `weather-maps.json`. No new dependencies.

**Spec:** `docs/superpowers/specs/2026-11-20-moja-parcela-design.md` with module specs `2026-11-20-parcel-forecast-radar-design.md`, `2026-11-20-parcel-warnings-irrigation-design.md`, and the storage part (Module 1, "Parcels get an id", export) of `2026-11-20-parcel-diary-report-layout-design.md`. Executors read the spec and the module spec of their task.

## Global Constraints

- Every task starts with: invoke the `ponytail` skill (smallest change that fully solves the task).
- Code, comments and this plan in English; every user-facing string Bosnian, Latin script, ijekavica, no em dashes.
- Maths only in `web/src/analysis`, text only in `web/src/explain`, network only in `web/src/map` (and `web/src/data` for storage).
- Labels: forecast numbers are `procjena` ("model, ne mjerenje na parceli"); radar is `stvarni podaci` ("radarski snimak, kašnjenje do 10 min, regionalno").
- Disease and irrigation output is risk, never treatment: never product names, doses or spray timing. No string from `web/src/explain/warnings.ts` may contain "fungicid", "doza", "ml", "kg/ha" or "—".
- Thresholds are "privremeno, čeka potvrdu agronoma".
- No value from memory: Mills table, UC Davis index rules, FAO-56 Kc / p / stage lengths / soil values are copied from the fetched original with a page or table reference. A rule whose source cannot be read ships disabled.
- Newer 7 crops (`tresnja, kajsija, orah, lijeska, smokva, nar, mandarina`): warnings "Za ovu kulturu još nemamo pravilo.", irrigation "uskoro".
- Keyless browser calls only; no API keys anywhere in `web/`.
- Tests: vitest with recorded JSON fixtures in `web/src/analysis/__fixtures__/`, no live network in tests. Fetchers take an injectable `doFetch`.
- Do NOT touch `data-prep/**` or `web/public/data/**` (another agent is rebuilding). GDD bases therefore live in `agro-params.ts` for now, not in `crops.json`.
- No new visible UI. `web/src/ui/parcel.ts` may only be rewired to the new storage with the same visible behaviour.
- Radar: `maxzoom 7`, JSON refresh at most every 5 minutes, frames replaced only when `generated` changes, credit "Weather data by RainViewer".
- Git: commit on `feature/v2`, one commit per task, never push. Every commit message ends with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.
- Test command (from repo root): `cd web && npx vitest run <file>`; type check `cd web && npx tsc --noEmit`.

## Review Focus

1. Open-Meteo arrays with `null` holes and shorter series (soil only 350 of 384 hours, ensemble member gaps): skipped, never `NaN` in any output. Test in Task 3 and Task 4.
2. Blocked or corrupt `localStorage` (private window, hand-edited JSON, wrong types): list returns `[]`, save returns `null`, nothing throws; a malformed, wrong-schema or oversized import changes nothing. Test in Task 1.
3. Local hourly times without offset (`"2027-03-28T02:00"`) on the 23-hour DST day: grouped by string date, never through `new Date()` in the browser time zone. Test in Task 4 and Task 6.
4. Season edges: today 1 March, 1 April, 30 September, 31 October, 1 November; GDD out of season reports last season, irrigation outside April to September is off-season. Test in Task 4 and Task 7.
5. Ensemble with fewer than 51 members or none for a night: share uses the members present and the note names the count; zero members gives no line, never "0 %". Test in Task 4.

---

## File map

- Create `web/src/data/parcels.ts` (+ `.test.ts`): several parcels per browser, migration, export/import.
- Modify `web/src/ui/parcel.ts`: `loadSavedParcel` / `store` delegate to `parcels.ts` (no visible change).
- Create `web/src/analysis/agro-params.ts` (+ `.test.ts`): every rule constant with source.
- Modify `web/src/map/api.ts` (+ `api.test.ts`): `fetchElevation`, `fetchAgroForecast`, `fetchEnsembleTmin`, `fetchSeasonDaily`, parsers.
- Create `web/src/analysis/__fixtures__/`: recorded responses.
- Create `web/src/analysis/agroforecast.ts` (+ test), `web/src/explain/agroforecast.ts` (+ test).
- Create `web/src/map/radar.ts` (+ test): data only, no MapLibre layer.
- Create `web/src/analysis/disease.ts` (+ test).
- Create `web/src/analysis/waterbalance.ts` (+ test).
- Create `web/src/analysis/warnings.ts` (+ test), `web/src/explain/warnings.ts` (+ test).

---

### Task 1: Several saved parcels, migration, export/import

**Files:**
- Create: `web/src/data/parcels.ts`
- Modify: `web/src/ui/parcel.ts:11-31` (interface, `KEY`, `loadSavedParcel`, `store`), `web/src/ui/parcel.ts:128-142` (save button logic)
- Test: `web/src/data/parcels.test.ts`

**Interfaces:**
- Consumes: `KeyValue` and `browserStorage()` from `web/src/agent/history.ts`.
- Produces:
  ```ts
  export interface SavedParcel { id: string; name?: string; cropId: string; slug: string; lon: number; lat: number; createdAt: string }
  export const PARCELS_KEY = "gs:parcele:v1";      // SavedParcel[]
  export const ACTIVE_KEY = "gs:parcele:aktivna";   // id
  export const LEGACY_KEY = "gs:parcela";           // old single record, read once, left in place
  export const MAX_PARCELS = 50; export const MAX_NAME = 60;
  export interface ParcelExport { schema: 1; exportedAt: string; parcels: SavedParcel[] }
  export function parcelStore(storage: KeyValue | null, now?: () => Date, uuid?: () => string): {
    list(): SavedParcel[];                 // oldest first
    get(id: string): SavedParcel | null;
    active(): SavedParcel | null;          // active id, else the newest
    setActive(id: string): boolean;
    save(p: Omit<SavedParcel, "id" | "createdAt"> & { id?: string }): SavedParcel | null;  // null when storage blocked or full
    remove(id: string): boolean;
    find(cropId: string, lon: number, lat: number): SavedParcel | null;
    exportJson(): string;
    importJson(text: string): { added: number; updated: number } | { error: "format" | "schema" | "size" | "storage" };
  };
  ```
  `ui/parcel.ts` keeps `export type { SavedParcel }` and `loadSavedParcel(): SavedParcel | null` (returns `active()`) so `web/src/main.ts` and `web/src/ui/result.ts` stay unchanged.

- [ ] **Step 1: Invoke `ponytail`.** Read Module 1 of the diary spec and `web/src/ui/parcel.ts`.

- [ ] **Step 2: Write the failing tests** in `web/src/data/parcels.test.ts` with an in-memory `KeyValue` (a `Map`), fixed `now` and a counter `uuid`:
  - `migrates the legacy record once`: storage holds `gs:parcela = {"cropId":"vinova_loza","slug":"podgorica","lon":19.26,"lat":42.44}`; `list()` returns one parcel with `id: "u1"`, same four fields, no `name`; `LEGACY_KEY` still present; a second `parcelStore` on the same storage still has exactly one parcel (no second migration).
  - `keeps several parcels and the active one`: save two, `setActive(first.id)`, `active().id === first.id`; after `remove(first.id)`, `active()` is the second.
  - `save with an existing id updates in place`, `name` trimmed and cut to 60 characters.
  - `refuses past MAX_PARCELS`: the 51st `save` returns `null`.
  - `survives corrupt storage`: `gs:parcele:v1 = "{oops"` gives `list() → []`; entries with non-finite `lon` or missing `cropId` are dropped; `parcelStore(null)` gives `list() → []`, `save(...) → null`, no throw.
  - `export then import round-trips`: `exportJson()` parses to `{ schema: 1, exportedAt, parcels }`; importing it into an empty store gives `{ added: 2, updated: 0 }`.
  - `import merges by id, never deletes`: a store with A and B imports a file with B (renamed) and C: result `{ added: 1, updated: 1 }`, A still there.
  - `import rejects bad files unchanged`: `"not json"` gives `{ error: "format" }`; `{ schema: 2, parcels: [] }` gives `{ error: "schema" }`; text over 1 000 000 characters gives `{ error: "size" }`; storage contents identical before and after each.

- [ ] **Step 3: Run** `cd web && npx vitest run src/data/parcels.test.ts`. Expected: FAIL, module not found.

- [ ] **Step 4: Implement `parcelStore` in `web/src/data/parcels.ts`.** Default `uuid` is `crypto.randomUUID()`. Migration runs inside `list()` only when `PARCELS_KEY` is absent and `LEGACY_KEY` validates. Every storage read and write in try/catch.

- [ ] **Step 5: Rewire `web/src/ui/parcel.ts`.** `loadSavedParcel()` returns `parcelStore(browserStorage()).active()`; `staleParcelBlock` "Zaboravi parcelu" removes the active parcel; the card's save button uses `find(cropId, lon, lat)` for "saved", `save` / `remove` for the toggle, then `setActive`. Same button texts and notes as today.

- [ ] **Step 6: Run** `cd web && npx vitest run src/data/parcels.test.ts && npx tsc --noEmit`. Expected: PASS, no type errors. Run `npx vitest run` for the whole suite: no new failures.

- [ ] **Step 7: Commit**
  ```bash
  git add web/src/data/parcels.ts web/src/data/parcels.test.ts web/src/ui/parcel.ts
  git commit -m "feat: several saved parcels per browser with id, name, migration and JSON export/import"
  ```

---

### Task 2: Source check and `agro-params.ts`

**Files:**
- Create: `web/src/analysis/agro-params.ts`
- Test: `web/src/analysis/agro-params.test.ts`

**Interfaces:**
- Produces (each constant has a `source` string: author, year, table or page, URL):
  ```ts
  export interface Sourced<T> { value: T; source: string; verified: boolean }
  export const GDD_BASE_C: Record<string, number>;          // vinova_loza 10, maslina 10, jabuka/kruska/sljiva/dunja/breskva 4.5
  export const GDD_VINE_TMAX_CAP_C = 30;
  export const PAR_SHARE = 0.48; export const PAR_MOL_PER_MJ = 4.57;
  export const ENSEMBLE_FROST_C = 2;                         // +2 °C at 2 m
  export const DRY_AIR_VPD_KPA = 3;
  export const WET_RH = 90;                                  // Sentelhas et al. 2008
  export const WET_BREAK_JOIN_H = 8;                         // a dry break of 8 h or less joins events
  export const DOWNY_310: { months: number[]; tMeanC: 10; rainMm: 10; windowDays: 2; source: string; enabled: boolean };
  export const POWDERY_UCD: { months: number[]; startDays: 3; minHours: 6; lowC: 21; highC: 30; add: 20; sub: 10; hotC: 35; hotSub: 10; startIndex: number; bands: { nisko: [0, 30]; umjereno: [40, 50]; visoko: [60, 100] }; source: string; enabled: boolean };
  export const SCAB_MILLS: { months: number[]; table: { tC: number; light: number; moderate?: number; severe?: number }[]; source: string; enabled: boolean };
  export interface CropWater { kcIni: number; kcMid: number; kcEnd: number; p: number; start: string /* "MM-DD" */; lengths: [number, number, number, number] /* ini, dev, mid, late days, FAO-56 Table 11 */; source: string }
  export const CROP_WATER: Record<string, CropWater>;       // the 7 older crops only
  export const SOIL_TAW_M3M3 = 0.14; export const ROOT_DEPTH_M = 1.0;
  export const EFFECTIVE_RAIN_ET0_SHARE = 0.2;
  export const IRRIGATION_MONTHS = [4, 5, 6, 7, 8, 9];
  export const BALANCE_START = "03-01";
  ```

- [ ] **Step 1: Invoke `ponytail`.** Read the warnings spec sections A, B and Sources.

- [ ] **Step 2: Fetch the originals and quote them** in a header comment of `agro-params.ts` (one quoted line per value, with URL and table/page):
  - FAO-56: Table 11 (stage lengths and start for apples/cherries/pears, stone fruit, grapes, olives; pick the Mediterranean or closest row and say which), Table 12 (Kc), Table 19 (loam θFC - θWP), Table 22 (Zr and p), chapter 8 text on effective rain. `https://www.fao.org/4/x0490e/x0490e00.htm` and its chapter pages.
  - UC Davis / UC IPM powdery mildew risk index: initiation rule, the index value right after initiation, daily +20 / -10, the 35 °C (95 °F) penalty, the bands. `https://ipm.ucanr.edu/` grape powdery mildew pages, Gubler et al. 1999 APSnet.
  - Revised Mills (MacHardy and Gadoury 1989, Phytopathology 79: 304-310): try the APS back-issue PDF (`https://www.apsnet.org/publications/phytopathology/backissues/`) and any other open copy of the table. Copy only the columns the paper gives.
  - Baldacci 1947 3-10 rule as stated by Rossi et al. 2008 (or an extension page that quotes it).
  Where a spec value differs from the source, the source wins; note it in the task report.

- [ ] **Step 3: Write the failing tests** in `agro-params.test.ts`:
  - `every rule has a non-empty source with a year`: `/\d{4}/` in each `source`.
  - `CROP_WATER covers exactly the 7 older crops` and no newer crop id.
  - `RAW is p × 140 mm`: `CROP_WATER.vinova_loza.p * 1000 * SOIL_TAW_M3M3 * ROOT_DEPTH_M` equals the quoted p × 140.
  - `Mills table is sorted by temperature and every hour value is positive`, or `SCAB_MILLS.enabled === false && SCAB_MILLS.table.length === 0`.
  - `powdery bands cover 0 to 100 in steps of 10`.

- [ ] **Step 4: Run** `cd web && npx vitest run src/analysis/agro-params.test.ts`. Expected: FAIL, module not found.

- [ ] **Step 5: Write `agro-params.ts`** with the quoted values. If the Mills table could not be read: `SCAB_MILLS = { ..., table: [], enabled: false, source: "MacHardy & Gadoury 1989, tablica nije dostupna, pravilo uskoro" }`. Same for any other rule whose source failed.

- [ ] **Step 6: Run** the test. Expected: PASS.

- [ ] **Step 7: Commit**
  ```bash
  git add web/src/analysis/agro-params.ts web/src/analysis/agro-params.test.ts
  git commit -m "feat: agro rule parameters with quoted sources (FAO-56, UC Davis, Mills, 3-10)"
  ```

---

### Task 3: Open-Meteo fetchers and recorded fixtures

**Files:**
- Modify: `web/src/map/api.ts` (add `ttl` argument to `cached`, new fetchers and parsers after `fetchOutlook`)
- Create: `web/src/analysis/__fixtures__/om-forecast.json`, `om-ensemble.json`, `om-archive.json`, `om-elevation.json`
- Test: `web/src/map/api.test.ts` (append)

**Interfaces:**
- Consumes: `cached`, `remember`, `getJson`, `OPEN_METEO_URL` (same file).
- Produces:
  ```ts
  export interface Hour { time: string /* local "YYYY-MM-DDTHH:00" */; tC: number | null; rh: number | null; rainMm: number | null; vpdKpa: number | null; soil0C: number | null; soil6C: number | null; soilM0_1: number | null; soilM1_3: number | null }
  export interface AgroDay { date: string; minC: number; maxC: number; rainMm: number; et0Mm: number | null; sunshineS: number | null; radiationMJ: number | null; past: boolean }
  export interface AgroForecast { source: "Open-Meteo"; elevationM: number | null; today: string; hours: Hour[]; days: AgroDay[] }
  export interface EnsembleTmin { model: "ecmwf_ifs025"; times: string[]; members: (number | null)[][] }   // members[m][hour]
  export interface SeasonDay { date: string; minC: number | null; maxC: number | null; rainMm: number | null; et0Mm: number | null }
  export function parseElevation(json: unknown): number | null;
  export function parseAgroForecast(json: unknown, today: string): AgroForecast | null;
  export function parseEnsemble(json: unknown): EnsembleTmin | null;
  export function parseSeasonDaily(json: unknown): SeasonDay[] | null;
  export function fetchElevation(lon: number, lat: number, doFetch?: Fetch): Promise<number | null>;           // /v1/elevation, ttl 30 days
  export function fetchAgroForecast(lon: number, lat: number, elevationM: number | null, doFetch?: Fetch): Promise<AgroForecast | null>;  // ttl 60 min, timeout 10 s
  export function fetchEnsembleTmin(lon: number, lat: number, elevationM: number | null, doFetch?: Fetch): Promise<EnsembleTmin | null>; // ttl 60 min, timeout 15 s
  export function fetchSeasonDaily(lon: number, lat: number, from: string, to: string, doFetch?: Fetch): Promise<SeasonDay[] | null>;     // archive, ttl 6 h
  ```
  Request parameters: forecast `forecast_days=16`, `past_days=7`, `timezone=Europe/Podgorica`, `elevation` when known, hourly `temperature_2m,relative_humidity_2m,precipitation,dew_point_2m,vapour_pressure_deficit,et0_fao_evapotranspiration,shortwave_radiation,sunshine_duration,soil_temperature_0cm,soil_temperature_6cm,soil_moisture_0_to_1cm,soil_moisture_1_to_3cm`, daily `temperature_2m_min,temperature_2m_max,precipitation_sum,et0_fao_evapotranspiration,sunshine_duration,shortwave_radiation_sum`. Ensemble `https://ensemble-api.open-meteo.com/v1/ensemble`, `models=ecmwf_ifs025`, `hourly=temperature_2m`, same timezone and elevation. Archive `https://archive-api.open-meteo.com/v1/archive`, daily `temperature_2m_min,temperature_2m_max,precipitation_sum,et0_fao_evapotranspiration`. Elevation `https://api.open-meteo.com/v1/elevation`. Cache keys include rounded lat/lon (2 decimals) and elevation.

- [ ] **Step 1: Invoke `ponytail`.** Read the forecast spec "Endpoints".

- [ ] **Step 2: Record fixtures** for Podgorica (42.4411, 19.2636) with `curl -s "<url>" -o web/src/analysis/__fixtures__/<name>.json` using the exact parameters above (archive: 2026-03-01 to 2026-11-15). Check each file is valid JSON and the ensemble file has `temperature_2m` plus `temperature_2m_member01` to `_member50`.

- [ ] **Step 3: Write the failing tests** (append to `api.test.ts`, fixtures via `import x from "../analysis/__fixtures__/om-forecast.json"`):
  - `parseElevation` of the fixture gives a finite number; of `{}` gives `null`.
  - `parseAgroForecast(fixture, <fixture's 8th date>)`: 23 days, the first 7 have `past: true`; `hours.length === days.length * 24`; soil values at the tail are `null`, not `NaN` (Review Focus 1).
  - `parseAgroForecast` drops days whose min or max is `null` and returns `null` on `{}`.
  - `parseEnsemble(fixture)`: 51 members, each as long as `times`; a fixture copy with `_member50` removed gives 50.
  - `parseSeasonDaily(fixture)`: first date `2026-03-01`.
  - `fetchAgroForecast` with a stub `doFetch` builds a URL containing `past_days=7`, `forecast_days=16`, `elevation=49`; a stub that throws gives `null`.

- [ ] **Step 4: Run** `cd web && npx vitest run src/map/api.test.ts`. Expected: new tests FAIL, existing pass.

- [ ] **Step 5: Implement** the parsers and fetchers in `web/src/map/api.ts`. `cached(key, ttl = TTL_MS)`; existing callers unchanged.

- [ ] **Step 6: Run** the test and `npx tsc --noEmit`. Expected: PASS.

- [ ] **Step 7: Commit**
  ```bash
  git add web/src/map/api.ts web/src/map/api.test.ts web/src/analysis/__fixtures__/om-*.json
  git commit -m "feat: Open-Meteo agro forecast, ensemble, archive and elevation fetchers with recorded fixtures"
  ```

---

### Task 4: Agro forecast maths and lines

**Files:**
- Create: `web/src/analysis/agroforecast.ts`, `web/src/explain/agroforecast.ts`
- Test: `web/src/analysis/agroforecast.test.ts`, `web/src/explain/agroforecast.test.ts`

**Interfaces:**
- Consumes: `Hour`, `AgroDay`, `EnsembleTmin`, `SeasonDay` (Task 3); `GDD_BASE_C`, `GDD_VINE_TMAX_CAP_C`, `PAR_SHARE`, `PAR_MOL_PER_MJ`, `ENSEMBLE_FROST_C`, `DRY_AIR_VPD_KPA` (Task 2); `HEAT_C`, `FROST_SENSITIVE_MONTHS` from `frost.ts`.
- Produces:
  ```ts
  export interface FrostNight { date: string; members: number; below: number; share: number; soilFrost: boolean; sensitive: boolean }
  export function frostProbability(e: EnsembleTmin, hours: Hour[], cropId: string): FrostNight[];
  export interface GddResult { base: number; season: number; next16: number; inSeason: boolean; seasonYear: number }
  export function gdd(season: SeasonDay[], forecast: AgroDay[], cropId: string, today: string): GddResult | null;  // null: no base for the crop
  export interface HeatDay { date: string; maxC: number; dryAir: boolean }
  export function heatDays(days: AgroDay[], hours: Hour[]): HeatDay[];
  export function dli(radiationMJ: number): number;
  export interface SoilDay { date: string; t0C: number | null; t6C: number | null; moisture: number | null }
  export function soilSummary(hours: Hour[]): SoilDay[];
  ```
  Explain: `frostNightLine(n: FrostNight): string | null`, `ensembleNote(members: number): string`, `gddLine(g: GddResult): string`, `heatLine(h: HeatDay[]): string | null`, `lightLine(d: AgroDay): string | null`, `et0Line(days: AgroDay[]): string | null`, `soilLine(s: SoilDay): string | null`, `FORECAST_LABEL = "model, ne mjerenje na parceli"`.

Decisions the spec leaves open, fixed here:
- Night of date D = local hours from `D-1T18:00` to `DT08:00` inclusive; a member counts as "below" when its minimum over those hours is `<= ENSEMBLE_FROST_C`; members with no value in the window are left out of `members`. `soilFrost` = min `soil0C` over the same hours `<= 0`. Nights with `members === 0` are omitted. Only future nights (D > today).
- GDD: daily `max(0, (min(Tmax, cap) + Tmin) / 2 - base)`, cap only for `vinova_loza`. Season 1 April to 31 October. `season` = archive days from 1 April to the last archive date, then forecast days with `past: true` not already covered, up to today; `next16` = forecast days after today. Outside the season (`inSeason: false`) `season` is the total of the previous 1 April to 31 October and `next16` is 0; the caller passes that year's archive.
- Grouping by date uses `time.slice(0, 10)`, never `new Date(time)`.

- [ ] **Step 1: Invoke `ponytail`.** Read the forecast spec "Derived outputs" and "Labels".

- [ ] **Step 2: Write the failing tests** (synthetic arrays, plus one fixture smoke test):
  - `frostProbability`: 51 members, 26 with a night minimum of 2.0 °C and 25 of 2.1 °C gives `below: 26, share: 26/51`; a member value of 2 at `DT08:00` counts, at `DT09:00` does not; 50 members gives `members: 50`; a night with all members `null` is omitted (Review Focus 5); `sensitive` true for `vinova_loza` on `2027-04-20`.
  - `frostProbability` on the 2027-03-28 DST day (23 hourly entries that date) still yields one night for 2027-03-28 (Review Focus 3).
  - `gdd` vine: day `Tmin 20, Tmax 34` gives 15 (cap 30); `Tmin 2, Tmax 6` gives 0 (floor); apple base 4.5 on `Tmin 10, Tmax 20` gives 10.5; `cropId "orah"` gives `null`.
  - `gdd` with today `2026-11-01`: `inSeason: false`, `seasonYear: 2026`; today `2026-04-01`: `inSeason: true` (Review Focus 4).
  - `heatDays`: Tmax 35.0 included, 34.9 not; an hour with `vpdKpa 3.0` that day sets `dryAir`.
  - `dli(5.79)` rounds to 12.7.
  - `soilSummary` skips `null` hours and gives no day when all are `null`; never `NaN` (Review Focus 1).
  - Explain: `frostNightLine` with share 26/51 on Tuesday `2026-11-24` returns `"Uto 24.11. mraz pri tlu oko 50 %"` (day names `Ned Pon Uto Sri Čet Pet Sub`, share rounded to the nearest 10 %); with `soilFrost` it appends `", površina tla ispod 0 °C"`; a share under 0.05 returns `null`, so "oko 0 %" never appears. `ensembleNote(51)` is `"51 varijanta modela ECMWF, mreža oko 25 km, korigovano na visinu parcele"`; `ensembleNote(50)` says `"50 varijanti"`. No line contains "—".

- [ ] **Step 3: Run** `cd web && npx vitest run src/analysis/agroforecast.test.ts src/explain/agroforecast.test.ts`. Expected: FAIL.

- [ ] **Step 4: Implement** the five analysis functions and the explain lines. Copy for the remaining lines (fill numbers with the `num` helper style of `explain/parcel.ts`, comma decimals):
  - `gddLine` in season: `"Toplotni dani (baza {base} °C): {season} od 1. aprila, još oko {next16} u narednih 16 dana."`; out of season: `"Prošla sezona ({seasonYear}., 1. april do 31. oktobar): {season} toplotnih dana (baza {base} °C)."`
  - `heatLine`: `"Toplotni stres, {HEAT_C} °C i više: {dates}, do {max} °C."` plus `" Vrlo suh zrak."` when any `dryAir`.
  - `lightLine`: `"Korisna svjetlost oko {dli} mol/m² dnevno, sunca {hours} h."`
  - `et0Line`: `"Isparavanje (ET0) danas {x} mm, u narednih 16 dana ukupno {sum} mm."`
  - `soilLine`: `"Tlo: površina {t0} °C, na 6 cm {t6} °C, vlaga {m} m³/m³."` (parts with `null` left out).

- [ ] **Step 5: Run** the tests and `npx tsc --noEmit`. Expected: PASS.

- [ ] **Step 6: Commit**
  ```bash
  git add web/src/analysis/agroforecast.ts web/src/analysis/agroforecast.test.ts web/src/explain/agroforecast.ts web/src/explain/agroforecast.test.ts
  git commit -m "feat: ensemble frost chance, GDD, heat stress, light, ET0 and soil summary for the parcel"
  ```

---

### Task 5: Radar frame data (RainViewer)

**Files:**
- Create: `web/src/map/radar.ts`, `web/src/analysis/__fixtures__/rainviewer-maps.json`
- Test: `web/src/map/radar.test.ts`

**Interfaces:**
- Produces:
  ```ts
  export const RAINVIEWER_URL = "https://api.rainviewer.com/public/weather-maps.json";
  export const RADAR_MAX_ZOOM = 7;
  export const RADAR_MIN_REFRESH_MS = 5 * 60_000;
  export const RADAR_CREDIT = { text: "Weather data by RainViewer", href: "https://www.rainviewer.com/" };
  export interface RadarFrame { time: number /* unix s */; path: string }
  export interface RadarFrames { generated: number; host: string; frames: RadarFrame[] }
  export function parseRadar(json: unknown): RadarFrames | null;          // past frames only, sorted by time
  export function radarTileUrl(host: string, frame: RadarFrame): string;  // `${host}${path}/256/{z}/{x}/{y}/2/1_1.png`
  export function fetchRadarFrames(doFetch?: Fetch): Promise<RadarFrames | null>;
  export function radarPoller(opts: { fetch: () => Promise<RadarFrames | null>; onFrames: (f: RadarFrames) => void; now?: () => number; isVisible?: () => boolean; setTimer?: (fn: () => void, ms: number) => unknown; clearTimer?: (h: unknown) => void }): { start(): void; stop(): void };
  ```
  `radarPoller` fetches on `start`, then every `RADAR_MIN_REFRESH_MS`; it calls `onFrames` only when `generated` differs from the last one, skips the fetch while `isVisible()` is false, and keeps the last frames when a fetch returns `null`. Empty `past` gives `frames: []` (the UI later shows "Radar trenutno nije dostupan.").

- [ ] **Step 1: Invoke `ponytail`.** Read the forecast spec "RainViewer limits".

- [ ] **Step 2: Record** `curl -s https://api.rainviewer.com/public/weather-maps.json -o web/src/analysis/__fixtures__/rainviewer-maps.json`.

- [ ] **Step 3: Write the failing tests:**
  - `parseRadar(fixture)`: `frames.length === 13` (or the fixture's `radar.past` length), times ascending; nowcast ignored.
  - `parseRadar({ radar: { past: [] }, host: "h", generated: 1 })` gives `frames: []`; `parseRadar({})` gives `null`.
  - `radarTileUrl("https://tilecache.rainviewer.com", { time: 1, path: "/v2/radar/abc" })` equals `"https://tilecache.rainviewer.com/v2/radar/abc/256/{z}/{x}/{y}/2/1_1.png"`.
  - `radarPoller` with fake timers: same `generated` twice gives one `onFrames` call; a new `generated` gives a second; no fetch while hidden; `stop()` cancels the timer; the timer interval is never below 300 000 ms.

- [ ] **Step 4: Run** `cd web && npx vitest run src/map/radar.test.ts`. Expected: FAIL.

- [ ] **Step 5: Implement `web/src/map/radar.ts`.** Own small fetch with 6 s timeout (do not export helpers from `api.ts`). No MapLibre import.

- [ ] **Step 6: Run** the test and `npx tsc --noEmit`. Expected: PASS.

- [ ] **Step 7: Commit**
  ```bash
  git add web/src/map/radar.ts web/src/map/radar.test.ts web/src/analysis/__fixtures__/rainviewer-maps.json
  git commit -m "feat: RainViewer radar frames, tile URL and 5-minute poller (data only)"
  ```

---

### Task 6: Disease rules

**Files:**
- Create: `web/src/analysis/disease.ts`
- Test: `web/src/analysis/disease.test.ts`

**Interfaces:**
- Consumes: `Hour` (Task 3); `DOWNY_310`, `POWDERY_UCD`, `SCAB_MILLS`, `WET_RH`, `WET_BREAK_JOIN_H` (Task 2).
- Produces:
  ```ts
  export function isWet(h: Hour): boolean;                                    // rain > 0 or rh >= WET_RH
  export interface WetEvent { start: string; end: string; wetHours: number; meanC: number }
  export function wetEvents(hours: Hour[]): WetEvent[];                       // dry break <= WET_BREAK_JOIN_H joins
  export function downyPrimary310(hours: Hour[]): string[];                   // dates D (Apr-Jun) where rain(D-1)+rain(D) >= 10 mm and mean T of those 48 h >= 10 °C
  export interface PowderyDay { date: string; index: number }
  export function powderyIndex(hours: Hour[]): PowderyDay[];                  // empty until initiated
  export interface ScabInfection { event: WetEvent; severity: "slaba" | "umjerena" | "jaka" }
  export function appleScab(hours: Hour[]): ScabInfection[];                  // [] when SCAB_MILLS.enabled is false
  ```
  Month gating by the date's month (`date.slice(5, 7)`). The index for a day uses hours whose `time.slice(0, 10)` is that date. Mills: required hours at `meanC` by linear interpolation between table rows; outside the table range no infection; severity only for columns the quoted table has (if only `light` exists, every infection is `"slaba"`).

- [ ] **Step 1: Invoke `ponytail`.** Read warnings spec section A.

- [ ] **Step 2: Write the failing tests** (hand-built hourly arrays, helper `hrs(date, values)`):
  - 3-10: 9.9 mm vs 10 mm; mean 9.9 °C vs 10 °C; 6 mm on D-1 plus 4 mm on D meets on D; same weather on `2027-07-10` gives `[]` (off-season).
  - UC Davis: two qualifying days give `[]`; three give the source's start index (`POWDERY_UCD.startIndex`); then one more qualifying day adds 20, one non-qualifying day subtracts 10; a qualifying day with an hour at 35 °C nets +10; clamp at 0 and 100; a run of 5 hours at 21-30 °C does not qualify, 6 does; 30.0 °C counts, 30.1 does not; a DST day with 23 hours still counts once (Review Focus 3).
  - Wet events: an 8 h dry break joins, a 9 h break splits; `rh 90` wet, `rh 89` dry with no rain.
  - Mills, one test with no skip: when `SCAB_MILLS.enabled`, exactly the table hours at a table temperature is an infection, one hour less is not, and an interpolated midpoint between two rows; when disabled, `appleScab` returns `[]` for a long wet event.

- [ ] **Step 3: Run** `cd web && npx vitest run src/analysis/disease.test.ts`. Expected: FAIL.

- [ ] **Step 4: Implement `disease.ts`.**

- [ ] **Step 5: Run** the test. Expected: PASS.

- [ ] **Step 6: Commit**
  ```bash
  git add web/src/analysis/disease.ts web/src/analysis/disease.test.ts
  git commit -m "feat: disease risk rules 3-10, UC Davis powdery mildew index, revised Mills (when sourced)"
  ```

---

### Task 7: FAO-56 water balance and irrigation advice

**Files:**
- Create: `web/src/analysis/waterbalance.ts`
- Test: `web/src/analysis/waterbalance.test.ts`

**Interfaces:**
- Consumes: `SeasonDay`, `AgroDay` (Task 3); `CROP_WATER`, `SOIL_TAW_M3M3`, `ROOT_DEPTH_M`, `EFFECTIVE_RAIN_ET0_SHARE`, `IRRIGATION_MONTHS`, `BALANCE_START` (Task 2).
- Produces:
  ```ts
  export interface BalanceDay { date: string; kc: number; etcMm: number; peMm: number; drMm: number }
  export function kcOn(date: string, w: CropWater): number;   // FAO-56: ini, linear dev (eq. 66), mid, linear late; before start kcIni, after end kcEnd
  export function runBalance(days: { date: string; rainMm: number; et0Mm: number }[], w: CropWater): BalanceDay[];  // Dr starts 0 on the first day
  export type IrrigationStatus =
    | { kind: "now"; amountMm: number }
    | { kind: "soon"; inDays: number; amountMm: number }
    | { kind: "none" }
    | { kind: "offseason" }
    | { kind: "uskoro" };
  export function irrigationAdvice(cropId: string, today: string, season: SeasonDay[], forecast: AgroDay[]): IrrigationStatus;
  ```
  `irrigationAdvice`: no `CROP_WATER[cropId]` gives `uskoro`; month of `today` not in `IRRIGATION_MONTHS` gives `offseason`; otherwise join archive days from 1 March, then forecast days by date (forecast wins on overlap), drop days with `null` ET0, run the balance, look at d = 0 (today) to 7; first d with `drMm > RAW` gives `now` (d = 0) or `soon` (`inDays: d`), `amountMm` = that day's `drMm` rounded to whole mm; no crossing gives `none`.

- [ ] **Step 1: Invoke `ponytail`.** Read warnings spec section B.

- [ ] **Step 2: Write the failing tests** (hand-computed, ET0 constant 5 mm, Kc fixed through a test `CropWater` with `kcIni = kcMid = kcEnd = 1`):
  - `rain under 0.2 × ET0 is ignored`: 0.9 mm rain with ET0 5 gives `peMm 0`; 1.0 mm gives `peMm 1`.
  - `Dr never below 0`: 50 mm rain on a dry profile gives `drMm 0`.
  - `crossing on day 3`: start Dr just under RAW so day 3 crosses; `irrigationAdvice` returns `{ kind: "soon", inDays: 3, amountMm: <hand value> }`.
  - `no crossing`: wet week gives `{ kind: "none" }`.
  - `today already past RAW` gives `kind: "now"`.
  - `off-season`: today `2026-03-15` and `2026-10-01` give `offseason`; `2026-04-01` and `2026-09-30` do not (Review Focus 4).
  - `uskoro` for `"orah"`.
  - `kcOn` with the real `CROP_WATER.vinova_loza`: equals `kcIni` on the start date, `kcMid` mid-season, halfway value in the middle of the development stage.

- [ ] **Step 3: Run** `cd web && npx vitest run src/analysis/waterbalance.test.ts`. Expected: FAIL.

- [ ] **Step 4: Implement `waterbalance.ts`.** RAW = `w.p * 1000 * SOIL_TAW_M3M3 * ROOT_DEPTH_M`.

- [ ] **Step 5: Run** the test. Expected: PASS.

- [ ] **Step 6: Commit**
  ```bash
  git add web/src/analysis/waterbalance.ts web/src/analysis/waterbalance.test.ts
  git commit -m "feat: FAO-56 soil water balance and irrigation advice per crop"
  ```

---

### Task 8: One `ParcelWarning` list and the Bosnian lines

**Files:**
- Create: `web/src/analysis/warnings.ts`, `web/src/explain/warnings.ts`
- Test: `web/src/analysis/warnings.test.ts`, `web/src/explain/warnings.test.ts`

**Interfaces:**
- Consumes: `parcelAlerts`, `WeatherAlert`, `FROST_SENSITIVE_MONTHS` (`frost.ts`, unchanged); Task 6 functions; `IrrigationStatus` (Task 7); `AgroForecast` (Task 3); `POWDERY_UCD.bands`, rule `enabled` flags (Task 2).
- Produces:
  ```ts
  export type WarningKind = "frost" | "heat" | "plamenjaca" | "pepelnica" | "krastavost";
  export type WarningLevel = "nisko" | "umjereno" | "visoko";
  export interface ParcelWarning { kind: WarningKind; level: WarningLevel; dates: string[]; source: string; extremeC?: number; index?: number; wetHours?: number; meanC?: number }
  export interface WarningSet { warnings: ParcelWarning[]; noRules: boolean; disabled: WarningKind[] }
  export function buildWarnings(cropId: string, f: AgroForecast): WarningSet;
  ```
  Explain: `warningLine(w: ParcelWarning, cropId: string): string`, `irrigationLine(s: IrrigationStatus): string`, `NO_RULES = "Za ovu kulturu još nemamo pravilo."`, `DISABLED_LINE = "Krastavost jabuke: pravilo uskoro, čekamo izvornu tablicu."`, `ADVISOR_NOTE`, `IRRIGATION_LIMITS`.

Rules fixed here:
- Frost and heat: `parcelAlerts` on forecast days with `past: false`, first 7 only (keeps `calmLine` "narednih 7 dana" true). Frost in a sensitive month and heat give `visoko`, other frost `umjereno`. `extremeC` copied.
- Plamenjača (vine): dates from `downyPrimary310`, past 7 days and forecast, level `umjereno` (rule known to over-warn, Rossi et al. 2008).
- Pepelnica (vine): last day's index once initiated; level from `POWDERY_UCD.bands`; included at every level.
- Krastavost (jabuka): one warning per infection, `slaba` / `umjerena` / `jaka` to `nisko` / `umjereno` / `visoko`; listed in `disabled` when `SCAB_MILLS.enabled` is false.
- Crops with no disease rule and none of frost/heat in the list: `noRules: true` (frost and heat still apply to every crop).
- Sort: `visoko`, `umjereno`, `nisko`, then first date ascending, then kind order as in `WarningKind`.

- [ ] **Step 1: Invoke `ponytail`.** Read warnings spec "Merge with frost and heat" and "Sample text".

- [ ] **Step 2: Write the failing tests:**
  - Merge: `vinova_loza`, sensitive frost on day 2, heat on day 4, a 3-10 hit on day 1 gives kinds in order `frost, heat, plamenjaca` with levels `visoko, visoko, umjereno`; the same frost outside the sensitive months is `umjereno` and sorts by date against the 3-10 hit.
  - A frost day at forecast day 9 is not in the list (7-day window); a past day is not either.
  - `"orah"`: `noRules: true`, no disease kinds; `"jabuka"` with Mills disabled: `disabled` contains `"krastavost"`.
  - `frost.test.ts` passes unchanged.
  - Explain, exact copy from the spec:
    - plamenjača on `2027-05-14` and `2027-05-15`: `"Procjena: uslovi za prvu zarazu plamenjačom bili su ispunjeni 14. i 15. maja, palo je više od 10 mm kiše pri temperaturi iznad 10 °C. To je rizik po pravilu 3-10, ne nalaz bolesti."`
    - pepelnica index 60: `"Procjena: indeks rizika od pepelnice je 60 od 100, visok. Pri ovakvom vremenu gljiva se može razmnožiti otprilike svakih pet dana."` (the second sentence only at `visoko`).
    - krastavost 14 h at 12 °C, slaba: `"Procjena: lišće je bilo vlažno oko 14 sati pri prosječnih 12 °C, što po Millsovoj tablici odgovara slaboj zarazi krastavosti."`
    - `ADVISOR_NOTE = "O zaštiti odlučite sa savjetodavcem ili agronomom, mi ne preporučujemo sredstva ni doze."`
    - `irrigationLine({ kind: "soon", inDays: 3, amountMm: 25 })`: `"Procjena: zalijte u naredna 3 dana, oko 25 mm, to jest 25 litara po kvadratnom metru."`; `inDays: 1` gives `"Procjena: zalijte sutra, oko {n} mm, to jest {n} litara po kvadratnom metru."`; `inDays` 2 to 4 uses `"naredna"`, 5 to 7 uses `"narednih"`.
    - `{ kind: "now", amountMm: 30 }`: `"Procjena: zalijte sada, oko 30 mm, to jest 30 litara po kvadratnom metru."`
    - `{ kind: "none" }`: `"Procjena: navodnjavanje nije potrebno u narednih 7 dana."`
    - `{ kind: "offseason" }`: `"Van sezone navodnjavanja (april do septembar)."`; `{ kind: "uskoro" }`: `"Savjet za navodnjavanje ove kulture: uskoro."`
    - `IRRIGATION_LIMITS` = the spec's "Limits" paragraph verbatim.
    - Frost and heat `warningLine` reuse `alertLine` from `explain/parcel.ts`.
  - `no line contains a forbidden word`: every exported string and every `warningLine` / `irrigationLine` output over all kinds and levels, lowercased, contains none of `"fungicid"`, `"doza"`, `" ml"`, `"kg/ha"`, `"—"`.

- [ ] **Step 3: Run** `cd web && npx vitest run src/analysis/warnings.test.ts src/explain/warnings.test.ts`. Expected: FAIL.

- [ ] **Step 4: Implement** `buildWarnings` and the explain module. Date lists in Bosnian: `"14. i 15. maja"` (genitive month names: januara, februara, marta, aprila, maja, juna, jula, avgusta, septembra, oktobra, novembra, decembra).

- [ ] **Step 5: Run** the two tests, then the whole suite `cd web && npx vitest run` and `npx tsc --noEmit`. Expected: all PASS.

- [ ] **Step 6: Commit**
  ```bash
  git add web/src/analysis/warnings.ts web/src/analysis/warnings.test.ts web/src/explain/warnings.ts web/src/explain/warnings.test.ts
  git commit -m "feat: one parcel warning list (frost, heat, disease) and Bosnian warning and irrigation lines"
  ```

---

## UI tasks after screens are approved (placeholders, no steps)

Start only after the owner approves the Pencil screens for Prognoza and Upozorenja.

- `web/src/ui/parcel.ts` + `parcel.css`: Prognoza part (16-day frost-chance bars, GDD, light and ET0, soil), Upozorenja part (merged list, irrigation line, `ADVISOR_NOTE`, limits), loading line "Učitavam prognozu".
- Parcel switcher (several parcels, rename, remove) and "Preuzmi / Uvezi parcele" buttons on top of `parcelStore`.
- `web/src/map/radar-layer.ts` (or inside `web/src/ui/result.ts`): `addRadar` / `removeRadar`, one raster source per frame, `maxzoom 7`, opacity 0.7, play/pause and slider, autoplay 500 ms unless `prefers-reduced-motion`, credit on the map while on, off by default.
- `web/privatnost.html`: RainViewer line from the forecast spec; `web/src/site/footer.ts`: add RainViewer and "ECMWF IFS ensemble"; `DATA.md`: RainViewer and Open-Meteo non-commercial terms.
- Move `GDD_BASE_C` into `data-prep/config/crops.json` as `gdd_base_c` once the data-prep rebuild is committed.
