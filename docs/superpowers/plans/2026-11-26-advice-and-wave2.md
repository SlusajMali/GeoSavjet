# Advice redesign and Moja parcela wave 2 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace grades and provenance chips in Pametna poljoprivreda with advice (verdict, crop risk here, this week's weather, save to Moja parcela), then add wave 2 of Moja parcela: parcel outline by tapping corners and satellite zones on the parcel.

**Architecture:** One pure advice module (`analysis` for the risk choice, `explain` for text) feeds a rewritten zone popup; the week block reuses `loadParcelFeed` and `parcelday`. One shared "Kako znamo" component replaces chips in agri, Poslovna, Solarni, Voda and Moja parcela, with all wording in `web/src/explain/sources.ts`. Wave 2 adds a polygon to `SavedParcel`, a corner-tap editor, and a Sentinel-2 zone layer read from Planetary Computer.

**Tech Stack:** Vite + plain TypeScript, MapLibre GL 6.16, vitest (node, no DOM), Open-Meteo, Microsoft Planetary Computer (keyless), headless Chrome for screenshots. No new dependencies.

**Spec:** `docs/superpowers/specs/2026-11-26-agri-advice-redesign.md` (advice), `docs/superpowers/specs/2026-11-20-moja-parcela-design.md` and `2026-11-20-parcel-satellite-design.md` (wave 2). Approved look: `design/pencil/exports/moja-parcela-v2-desktop.png`, `moja-parcela-v2-phone.png`.

## Global Constraints

- Every task starts with the `ponytail` skill; UI tasks also run the skills in their "Skills" line, and the task report names every skill used (reviewer sends it back without that line).
- Code and comments in English. User-facing text Bosnian, Latin, ijekavica, no em dashes anywhere (strings, CSS, docs). Advice copy never names products, doses or spray timing, never gives a date or month that is not in the repo or marked "treba izvor" (spec section "Treba izvor").
- Maths only in `web/src/analysis`, text only in `web/src/explain`, network only in `web/src/map`, storage only in `web/src/data`. UI files render and decide nothing a test should pin.
- No chips or source sentences in body text. One "Kako znamo" link per panel. Exceptions fixed by the spec: `ADVISOR_NOTE` beside disease lines, one "demo" marker in Poslovna where validation says demo, Voda's plain sentence on uncontrolled data.
- Look: approved v2 for Moja parcela (glass panels allowed there only). All other CLAUDE.md design bans stay (no lucide, emojis, skeleton loaders, drop shadows, em dashes, hover animations on everything).
- Frozen: `web/src/site/landing.css`, `landing.ts`, `shell.ts`, the `#opstina` blur styles.
- Keyless browser calls only; forecast cache 1 h, radar at most every 5 min; no keys in the frontend.
- Headless checks only, never the owner's browser. Own ports and Chrome profile per agent (recipe in `docs/superpowers/plans/2026-11-24-moja-parcela-wave1-ui.md`, "Headless screenshot recipe").
- Git: commit on `feature/v2`, one commit per task, `git add` only the task's files, never push or deploy. Every commit ends with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.
- Test: `cd web && npx vitest run <file>`; types `cd web && npx tsc --noEmit`; full `cd web && npm test`.
- Gates: Task 3 (screens) must be approved by the owner before the UI parts of Tasks 4, 5, 6, 7 and 9. Tasks 1, 2, 8 and the logic parts of 4 and 7 need no look and may run first.

## Review Focus

1. Slow forecast for spot A arrives after the owner clicked spot B: must not paint over B (reuse `latestOnly` from `web/src/ui/mojaparcela.ts`). Test in Task 4.
2. Forecast or ensemble down: popup still shows verdict, crop risk and save button, the week block says "Prognoza trenutno nije dostupna." Test in Task 4.
3. Crop with no rules or no Kc (7 newer): no disease line, no irrigation line, no empty heading, no "uskoro" clutter beyond one line. Test in Task 2.
4. Zone with every factor >= 0.8 or with `zone: null` (not among the 1500 listed): main risk `none` or the existing "premalo" text, never an empty line or `undefined %`. Test in Task 1.
5. Saved old point parcels (no polygon) and a polygon with a self-crossing or fewer than 3 valid corners: old records load unchanged, invalid polygons rejected, zones only at >= 12 interior 20 m pixels. Tests in Tasks 6 and 7.

---

## File structure

| File | Responsibility |
|---|---|
| `data-prep/config/advice.json` (new, Task 1) | Only sourced calendar items and the planting windows once sourced; each with `source_id` |
| `docs/research/2026-11-26-planting-sources.md` (new, Task 1) | Source hunt result per crop, read-not-read status |
| `web/src/analysis/advice.ts` (new, Task 2) | `pickMainRisk`, `workDays`, calendar filter; pure |
| `web/src/explain/advice.ts` (new, Task 2) | Copy deck builders: verdict, risk, watch, week lines |
| `web/src/explain/sources.ts` (new, Task 4) | "Kako znamo" content per panel id |
| `web/src/ui/kakoznamo.ts` (new, Task 4) | Link + inline sheet component |
| `web/src/ui/popup.ts`, `result.ts`, `web/poljoprivreda.html` (Task 5) | New popup order, chips removed |
| `web/src/ui/mp-today.ts`, `mp-week.ts`, `explain/parcelday.ts` (Task 5) | Chips/source lines removed from Moja parcela |
| `web/src/site/{solarni,voda,poslovna}/*`, `web/{solarni,voda}.html` (Task 6) | Chips replaced |
| `web/src/data/parcels.ts` (Task 7) | `polygon?: [number, number][]` on `SavedParcel`, validation |
| `web/src/ui/parcel-draw.ts` (new, Task 7) | Corner-tap editor |
| `web/src/analysis/{npy,cropstatus}.ts`, `explain/cropstatus.ts` (new, Task 8) | Satellite indices, zones |
| `web/src/ui/mp-zones.ts` (new, Task 9), `mp-today.ts`, `mp-sezona` step | Zone map and Sezona content |

---

### Task 1: Source hunt for planting window and care calendar

No product code. Output decides what the UI may say. Skills: `research`, `document-specialist` agent for web reading.

**Files:**
- Create: `docs/research/2026-11-26-planting-sources.md`
- Create: `data-prep/config/advice.json`
- Test: `web/src/analysis/advice-config.test.ts`

**Interfaces:**
- Produces: `advice.json` shape `{ version: 1, items: { cropId: string; kind: "planting" | "care"; monthFrom: number; monthTo: number; text: string; source_id: string; confidence: "izvor" | "procjena" }[], sources: Record<string, { title: string; url: string; read: "full" | "abstract" | "not read" }> }`. Items with `read: "not read"` are not allowed to ship.

- [ ] **Step 1: Write the failing test** `advice-config.test.ts`: loads `advice.json`, asserts every item has a `source_id` present in `sources`, `monthFrom/monthTo` in 1..12, no source has `read === "not read"`, `kind === "planting"` items exist only for crop ids in `crops.json`, and no string contains an em dash or a digit followed by "ml", "kg", "g/l" (no doses).
- [ ] **Step 2: Run** `cd web && npx vitest run src/analysis/advice-config.test.ts` and confirm FAIL (file missing).
- [ ] **Step 3: Research** for each of the 14 crops: planting season and main care items from Montenegrin or regional official sources first (Ministarstvo poljoprivrede, Biotehnički fakultet UCG, Uprava za bezbjednost hrane, Savjetodavna služba, FAO, university extension). Read the page itself; record `read` level. A claim whose source was not opened is recorded in the research note and left out of `advice.json`. The 7 newer crops go in only after `crops-check` marked them verified, else write nothing for them.
- [ ] **Step 4: Write `advice.json`** with only what passed. An empty `items` array is a valid result.
- [ ] **Step 5: Run the test**, expect PASS. Commit `docs/research/2026-11-26-planting-sources.md`, `data-prep/config/advice.json`, the test.

### Task 2: Advice logic and copy deck

Skills: `ponytail`, `tdd`.

**Files:**
- Create: `web/src/analysis/advice.ts`, `web/src/explain/advice.ts`
- Test: `web/src/analysis/advice.test.ts`, `web/src/explain/advice.test.ts`

**Interfaces:**
- Consumes: `Zone` (`web/src/data/suitability.ts`: `factor_means`, `values`), `factorRows`/`frostDate`/`scoreBand` (`explain/templates.ts`), `chillText` (`explain/varieties.ts`), `ParcelDay`, `weekVerdict`, `todayItems` (`explain/parcelday.ts`), `buildParcelDay` (`analysis/parcelday.ts`).
- Produces:
  - `export type RiskKind = "frost"|"chill"|"water"|"soil"|"slope"|"elevation"|"aspect"|"heat"|"none"`
  - `export function pickMainRisk(zone: Zone | null, crop: CropConfig): { kind: RiskKind; value: number | null }` (analysis)
  - `export function workDays(days: AgroDay[], frostNights: FrostNight[]): string[]` returns ISO dates, rule from spec (rain < 2 mm, no frost night, tmax < `HEAT_C`)
  - `export function zoneAdvice(i: { cropLabel: string; cropId: string; score: number; zone: Zone | null; crop: CropConfig }): { verdict: string; riskLine: string | null; watchLine: string | null }` (explain)
  - `export function weekAdvice(d: ParcelDay): string[]` (max 3 lines, order from spec)

- [ ] **Step 1: Write failing tests** with fixtures: (a) frost cap met -> `pickMainRisk` returns `frost` regardless of lower factors; (b) lowest factor wins, tie order frost, chill, water, soil, slope, elevation, aspect; (c) all >= 0.8 -> `none`; (d) `zone: null` -> `none`, `riskLine` null; (e) `zoneAdvice` for breskva with `late_frost_0401_pct` 62 returns a riskLine containing "1. aprila" and "62 %"; (f) `weekAdvice` for a newer-7 crop has no irrigation or disease line; (g) every string from both modules matches no em dash character, no `undefined`, no `NaN`, no "će " (forecast must not be certain).
- [ ] **Step 2: Run both files**, expect FAIL.
- [ ] **Step 3: Implement `pickMainRisk` and `workDays`** in `analysis/advice.ts` (pure, no imports from `explain`).
- [ ] **Step 4: Implement `zoneAdvice` and `weekAdvice`** in `explain/advice.ts` using the copy deck in the spec verbatim; `watchLine` only from `advice.json` or the late-frost date in `crops.json`, never anything else.
- [ ] **Step 5: Run tests and `npx tsc --noEmit`**, expect PASS. Commit.

### Task 3: Screen approval gate (Pencil)

Owner gate. No code. Skills: Pencil MCP (`mcp__pencil__*`), `design-taste-frontend`, `impeccable`, `frontend-design`. Figma is not used (budget).

**Files:**
- Create: `design/pencil/exports/agri-advice-popup-desktop.png`, `agri-advice-popup-phone.png`, `kako-znamo-sheet.png`, `moja-parcela-wave2-outline-v2.png`, `moja-parcela-wave2-zones-v2.png`
- Modify: `design/pencil/geosavjet.pen`

- [ ] **Step 1: Draw** the zone popup in the order of the spec (verdict, "Za ovu kulturu ovdje", "Ova sedmica ovdje", save button, closed folds, "Kako znamo" link) on desktop and phone bottom sheet, with real Bosnian copy from the deck, including loading and failure states. Use the v2 look.
- [ ] **Step 2: Draw** the "Kako znamo" sheet (sources list, confidence, what it cannot see, credits).
- [ ] **Step 3: Check the existing editor exports** (`moja-parcela-editor-*.png`, `moja-parcela-parcele-*.png`) against v2. If they use the pre-v2 look, redraw the corner-tap editor (tap, undo last corner, close shape, area in ha, "Sačuvaj granice") and the zone map step (20 m squares in the 3-step brown, pale, teal ramp, word legend, "ujednačena parcela" and "premala" states) in v2.
- [ ] **Step 4: Export PNGs, commit the files**, and send the lead the list for the owner. STOP. Tasks 4 to 6, 8, 9 start only after the lead relays his OK.

### Task 4: "Kako znamo" component and week-for-spot loader

Skills: `ponytail`, `tdd`, `animate` (fold open/close, reduced motion respected).

**Files:**
- Create: `web/src/explain/sources.ts`, `web/src/ui/kakoznamo.ts`, `web/src/map/spotweek.ts`
- Test: `web/src/explain/sources.test.ts`, `web/src/map/spotweek.test.ts`

**Interfaces:**
- Produces:
  - `export const SOURCES: Record<PanelId, { sources: { text: string; url?: string }[]; confidence: string; cannotSee: string[]; credits: string[] }>` with `PanelId = "agri-popup"|"mp-danas"|"mp-7dana"|"mp-sezona"|"solarni"|"voda"|"poslovna"`
  - `export function kakoZnamo(id: PanelId): HTMLElement` (link + inline sheet, `aria-expanded`, focus kept)
  - `export function loadSpotWeek(lon: number, lat: number, cropId: string, deps?: Partial<FeedDeps>): Promise<ParcelDay | null>` wraps `loadParcelFeed` and `buildParcelDay`, returns null when forecast is missing; a call for the same rounded spot within 1 h reuses the in-flight promise.

- [ ] **Step 1: Write failing tests**: `SOURCES` has every `PanelId`, no entry contains an em dash, `agri-popup.cannotSee` equals the six old `CANNOT_SEE` lines, credits include Open-Meteo and Copernicus; `loadSpotWeek` returns null when the forecast fetch rejects, returns a day with `irrigation` set for a sourced crop, and reuses one request for two calls on the same spot (counted by a fake `forecast` dep).
- [ ] **Step 2: Run**, expect FAIL.
- [ ] **Step 3: Implement** `sources.ts` (move text from `templates.ts` `CANNOT_SEE`, `ECOCROP_NOTE`, `weather.ts` credit, `ALERT_NOTE`, `IRRIGATION_LIMITS`, `VARIETY_NOTE`, legend band paragraph), `kakoznamo.ts` per the approved screen, and `spotweek.ts`.
- [ ] **Step 4: Run tests and `tsc`**, expect PASS. Commit.

### Task 5: Rewrite the zone popup and strip chips in agri and Moja parcela

Skills: `design-taste-frontend`, `impeccable`, `frontend-design`, `emil-design-eng`, `animate`, `break-ui`, `dataviz` (legend), then `impeccable` audit and polish.

**Files:**
- Modify: `web/src/ui/popup.ts`, `web/src/ui/result.ts:500-530`, `web/poljoprivreda.html`, `web/src/site/poljoprivreda.css`, `web/src/ui/parcel.ts`, `mp-today.ts`, `mp-week.ts`, `web/src/explain/parcelday.ts`, `mojaparcela.css`
- Test: `web/src/ui/popup.test.ts` (new, pure parts only), `web/src/explain/parcelday.test.ts` (update)

**Interfaces:**
- Consumes: `zoneAdvice`, `weekAdvice` (Task 2), `kakoZnamo`, `loadSpotWeek` (Task 4), `parcelStore`/`onOpen` hand-off already in `result.ts` (`Otvori Moju parcelu`).
- Produces: `zoneCard` and `pointCard` render in the spec order; `DayItem.source` removed from the type.

- [ ] **Step 1: Write failing tests**: `DayItem` has no `source` field and `todayItems` output has none; a pure `popupOrder(i)` helper returns the section ids `["verdict","risk","week","save","why","varieties","kako"]` for a zone and `["verdict","why","kako"]` for a point outside zones; stale-response guard test (second click wins).
- [ ] **Step 2: Run**, expect FAIL.
- [ ] **Step 3: Rewrite `zoneCard` and `pointCard`** to the approved screen: no `chip(...)` calls remain in `popup.ts`; factor bars, point-vs-area text, zone labels, confidence and variety block move into closed folds; weather block replaced by `weekAdvice` with `latestOnly`; "Sačuvaj kao moju parcelu" saves the clicked point and opens Moja parcela.
- [ ] **Step 4: Remove chips and the note** at `result.ts` lines 514-517, the crop-page lead clause, and the legend paragraph (now in `SOURCES`); add one `kakoZnamo("agri-popup")` under the result info panel.
- [ ] **Step 5: Strip Moja parcela** `mp-chip`, `mp-src`, the table caption suffix and `SOURCE` table; add `kakoZnamo` once per step; keep `ADVISOR_NOTE` beside disease lines.
- [ ] **Step 6: Verify**: `npx vitest run`, `tsc`, grep gate `grep -rn "STVARNI PODAC\|PROCJENA\|NIJE PROVJERENO" web/src/ui web/poljoprivreda.html` returns nothing; headless screenshots 1440 and 390 wide, a worst case run (60-character crop-risk numbers, forecast blocked with `--host-resolver-rules`), read the PNGs against the approved screens.
- [ ] **Step 7: Commit.**

### Task 6: Replace chips in Solarni, Voda, Poslovna

Skills: `impeccable`, `design-taste-frontend`, `break-ui`.

**Files:**
- Modify: `web/solarni.html:93-111`, `web/voda.html:106-114`, `web/src/site/voda/official.ts`, `web/src/site/voda/feedback.ts`, `web/src/site/poslovna/spotview.ts`, `tool.ts`, related CSS
- Test: `web/src/site/poslovna/spotview.test.ts` (or nearest existing), `web/src/explain/solar.test.ts` (update if text changes)

**Interfaces:**
- Consumes: `kakoZnamo("solarni"|"voda"|"poslovna")` (Task 4).
- Produces: `chip(label)` in `spotview.ts` renders only for `label === "demo"`; the other two labels return null.

- [ ] **Step 1: Write failing test**: `chip("stvarni podaci")` and `chip("procjena")` return null, `chip("demo")` returns the marker; `statusOf` behavior for demo vs procjena is unchanged (validation gate still decides).
- [ ] **Step 2: Run**, expect FAIL.
- [ ] **Step 3: Implement**: remove the HTML chips and the `chip()` helpers in `voda/official.ts`; keep the plain sentence "Operativni podaci ZHMS, nisu kontrolisani." beside the water level and the satellite-estimate sentence beside that value; add `kakoZnamo` once per panel; Poslovna row labels reduced to the demo marker.
- [ ] **Step 4: Verify**: `npm test`, `tsc`, grep gate `grep -rn "class=\"chip" web/*.html` shows only demo markers, screenshots of the three pages 1440 and 390.
- [ ] **Step 5: Commit.**

### Task 7: Parcel polygon storage and corner-tap editor (wave 2a)

Skills: `ponytail`, `tdd`, `design-taste-frontend`, `mobile-native` (touch targets, no page scroll while drawing), `animate`.

**Files:**
- Modify: `web/src/data/parcels.ts`, `web/src/ui/mojaparcela.ts` (header action "Uredi granice"), `mojaparcela.css`
- Create: `web/src/ui/parcel-draw.ts`
- Test: `web/src/data/parcels.test.ts` (extend), `web/src/ui/parcel-draw.test.ts` (pure geometry parts)

**Interfaces:**
- Produces:
  - `SavedParcel` gains `polygon?: [number, number][]` (lon, lat; 3 to 12 corners, inside the Montenegro bounds `LON`/`LAT` already in `parcels.ts`, not closed, not self-crossing)
  - `export function polygonAreaHa(p: [number, number][]): number` and `export function isSimplePolygon(p: [number, number][]): boolean` (in `parcel-draw.ts`, pure)
  - `export function mountParcelEditor(map: maplibregl.Map, opts: { initial?: [number, number][]; onSave(p: [number, number][]): void; onCancel(): void }): { destroy(): void }`
  - store method `setPolygon(id: string, p: [number, number][] | null): boolean`

- [ ] **Step 1: Write failing tests**: old point record without `polygon` loads unchanged; polygon with 2 corners, 13 corners, a corner outside bounds, or a bow-tie shape is rejected by `clean`; `polygonAreaHa` of a 100 m x 100 m square near 42.4, 19.2 is within 2 % of 1 ha; `isSimplePolygon` false for the bow-tie; export/import round trip keeps the polygon.
- [ ] **Step 2: Run**, expect FAIL.
- [ ] **Step 3: Extend `clean` and the store** (`setPolygon`, export/import schema stays 1, field optional).
- [ ] **Step 4: Implement the editor** per the approved screen: tap adds a corner (max 12), "Poništi zadnju", "Zatvori oblik" enabled from 3, live area in ha, "Sačuvaj granice", Escape/Odustani; map pan stays possible; keyboard-reachable buttons.
- [ ] **Step 5: Wire** the header action "Uredi granice" (point parcels say "Označi granice"), outline drawn on the Danas map when a polygon exists.
- [ ] **Step 6: Verify**: tests, `tsc`, headless screenshot of the editor with 5 corners at 390 and 1440 width. Commit.

### Task 8: Satellite indices and zones analysis (wave 2b, no UI)

Skills: `ponytail`, `tdd`; a fresh reviewer re-reads the formulas against the satellite spec.

**Files:**
- Create: `web/src/analysis/npy.ts`, `web/src/analysis/cropstatus.ts`, `web/src/explain/cropstatus.ts`, `web/src/map/cropstatus-feed.ts`
- Test: `web/src/analysis/npy.test.ts`, `cropstatus.test.ts`, `web/src/explain/cropstatus.test.ts`, `web/src/map/cropstatus-feed.test.ts`, fixture `web/src/analysis/__fixtures__/s2-bbox-7x11x17.npy` (recorded 2.7 KB read from the spec)

**Interfaces:**
- Consumes: `PC_STAC_URL`, `parseScenes`, `pickScenes`, `CLEAR_SCL` from `web/src/analysis/ndvi.ts`.
- Produces:
  - `export function parseNpy(buf: ArrayBuffer): { shape: number[]; data: Uint16Array }`
  - `export function indices(dn: Uint16Array, shape: number[]): { ndvi: Float32Array; ndre: Float32Array; ndmi: Float32Array; clear: Uint8Array }` (baseline offset 1000, SCL 4 to 7 clear)
  - `export function parcelMedian(values: Float32Array, clear: Uint8Array, inside: Uint8Array): number | null` (null when under 80 % of parcel pixels are clear)
  - `export function zoneClasses(values: Float32Array, inside: Uint8Array, median: number): { cls: Uint8Array; uniform: boolean; tooSmall: boolean }` (below -0.05 slabije, above +0.05 jače, `tooSmall` under 12 interior pixels, `uniform` when all within +-0.05)
  - `export function droughtSign(ndmiNow: number, ndmiYearAgo: number, rainMinusEt0_30d: number, month: number): boolean` (both: NDMI at least 0.10 lower and balance below -40 mm; April to October only)
  - `export function pointInPolygon(lon: number, lat: number, p: [number, number][]): boolean`
  - `export async function loadParcelStatus(p: SavedParcel, signal: AbortSignal, deps?): Promise<ParcelStatus>` (about 48 reads, 4 parallel, abortable)

- [ ] **Step 1: Write failing tests** with the spec's values: NPY fixture parses to shape `[7, 11, 17]`; DN with baseline offset gives the known NDVI of a hand-computed pixel; cloud SCL 8 is excluded; 79 % clear scene -> null median, 80 % -> value; zone thresholds at exactly +-0.05 are "kao prosjek"; 11 interior pixels -> `tooSmall`; drought false in November, false with only one condition, true with both; aborted feed rejects and leaves no pending request; one failed scene read does not fail the series.
- [ ] **Step 2: Run**, expect FAIL.
- [ ] **Step 3: Implement** the four modules per the signatures; thresholds in one `STATUS_PARAMS` object tagged "privremeno, čeka potvrdu agronoma" with source strings as in `PARAM_SOURCES` style.
- [ ] **Step 4: Explain text** in `explain/cropstatus.ts`: short lines for what each index means, the uniform ("Parcela je ujednačena."), too-small ("Parcela je premala za zone, prikazujemo samo prosjek.") and no-clear-scene states; no fertiliser, no product, no dose.
- [ ] **Step 5: Run tests and `tsc`**, expect PASS. Commit.

### Task 9: Zone map and Sezona step (wave 2c, UI)

Skills: `design-taste-frontend`, `impeccable`, `frontend-design`, `dataviz` (zone ramp and series chart, colour-blind safe), `animate`, `animation-performance`, `break-ui`, `emil-design-eng`, then `impeccable` audit and polish.

**Files:**
- Create: `web/src/ui/mp-zones.ts`
- Modify: `web/src/ui/mp-today.ts` (right panel shows zones instead of the point), `web/poljoprivreda.html` (`#mp-sezona`), `mojaparcela.css`, `web/src/ui/mojaparcela.ts`
- Test: `web/src/ui/mp-zones.test.ts` (pure parts: ramp, legend text, state selection)

**Interfaces:**
- Consumes: `loadParcelStatus`, `zoneClasses` (Task 8), `SavedParcel.polygon` (Task 7), `kakoZnamo("mp-sezona")`.
- Produces: `export function zoneState(s: ParcelStatus): "zones"|"uniform"|"tooSmall"|"noScene"|"point"`; the Sezona step shows the 12-month median series (this year solid, year before dashed) and the last clear-scene date.

- [ ] **Step 1: Write failing tests**: `zoneState` returns `point` for a parcel without polygon and `tooSmall` under 12 pixels; ramp has 3 steps and legend words "slabije od prosjeka parcele / kao prosjek / jače"; no state text contains an em dash.
- [ ] **Step 2: Run**, expect FAIL.
- [ ] **Step 3: Implement** the zone image layer (20 m squares, no smoothing), states, series chart and Sezona copy from the approved screens; NDVI of a polygon parcel switches to the parcel median (spec builder's call); abort on parcel switch or close.
- [ ] **Step 4: Verify**: tests, `tsc`, headless screenshots for zones, uniform, too small, no clear scene, satellite service down (`--host-resolver-rules` blocking planetarycomputer), 1440 and 390; one manual real parcel near Podgorica noted in the task report.
- [ ] **Step 5: Commit.**

### Task 10: Whole-branch review, docs and owner handoff

Skills: `code-review`, `verify`, `impeccable` audit.

**Files:**
- Modify: `CLAUDE.md` section 1 (labelling rule superseded by "Kako znamo", only after the owner confirms), `docs/morning-review.md`, privacy page and `DATA.md` entries if a new outside call was added (Planetary Computer is already listed; check)
- No new product code beyond review fixes.

- [ ] **Step 1: Fresh reviewer** over the whole diff `git diff <base>..HEAD` with the Review Focus list; fix every material finding in separate small commits.
- [ ] **Step 2: Gates**: `npm test` and `npx tsc --noEmit` clean, `npm run build` clean, grep gates from Tasks 5 and 6, a repo-wide `grep -rnP "x{2014}" web/src docs/superpowers/specs/2026-11-26* docs/superpowers/plans/2026-11-26*` returns nothing.
- [ ] **Step 3: Update** `docs/morning-review.md` with what the owner should click (popup on a vineyard zone, a newer crop, a saved parcel with an outline) and the open "treba izvor" list; the lead relays it. Do not push or deploy.
- [ ] **Step 4: Commit.**

---

## Self-review notes

- Spec coverage: audit and cut list (Task 5, 6), popup order (5), advice model (1, 2), live week (2, 4, 5), "Kako znamo" (4), other sections (6), gaps (1, Task 10 list), wave 2 outline (7) and zones (8, 9), screen gates (3).
- Types checked across tasks: `ParcelDay`/`FeedDeps` from existing wave 1 code, `RiskKind` defined in Task 2 only, `SavedParcel.polygon` defined in Task 7 and consumed in 8 and 9, `PanelId` defined in Task 4 and consumed in 5, 6, 9.

- 10 tasks. Execution method: subagent-driven, a fresh implementer and reviewer per task, then one whole-branch review (Task 10).
