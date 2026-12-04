# Moja parcela, wave 1 UI Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build the "Moja parcela" section of Pametna poljoprivreda as the owner approved it on 2026-11-24 (v2 look): step 1 "Danas", step 2 "Narednih 7 dana" with radar, a "Sezona" placeholder line, the parcel switcher, the static star background, glass panels and scroll-reveal text.

**Architecture:** One new full-width section `#parcela` after `#rezultat` in `web/poljoprivreda.html`, built by `web/src/ui/mojaparcela.ts` (+ one file per step). Data comes from one feed loader (`web/src/map/parcel-feed.ts`), all derived numbers from one pure function (`web/src/analysis/parcelday.ts`), all Bosnian text from one pure module (`web/src/explain/parcelday.ts`). The DOM files only render view models, so everything that decides something is unit-tested in node; the look is checked with headless screenshots.

**Tech Stack:** Vite + plain TypeScript, MapLibre GL 6.16 (radar and parcel map), vitest (`environment: "node"`, no DOM), headless Chrome for screenshots. No new dependencies.

**Spec:** `docs/superpowers/specs/2026-11-20-moja-parcela-design.md` (read the end: owner decisions 2026-11-24 and the v2 approval). Look: `design/pencil/exports/moja-parcela-v2-desktop.png`, `design/pencil/exports/moja-parcela-v2-phone.png`; Pencil file `design/pencil/moja-parcela.pen`, frames "v2 Desktop 1440 · Moja parcela (3 koraka)" (`CSGA4`), "v2 Phone 390 · Moja parcela (3 koraka)" (`C6tf3`), motion notes at x=4700 (`oToSs`, `L5ciq`, `Pmmp0`, `YjmzO`, `BoZG7`, `c3Lqv1`, `oe7o4`). Read the .pen ONLY through the Pencil MCP (`mcp__pencil__execute` with `Get`), never Read/Grep. Copy: `docs/research/moja-parcela-copy.md` (v1 deck; where the v2 export differs, the v2 export wins). Module spec for radar: `docs/superpowers/specs/2026-11-20-parcel-forecast-radar-design.md`.

## Global Constraints

- Every task starts with the `ponytail` skill. UI tasks also run the skills named in their "Skills" line and the task report names every skill used (the reviewer sends the task back without that line). `frontend-design` is not installed in this session: say so in the report instead of skipping silently.
- Code and comments in English. Every user-facing string Bosnian, Latin script, ijekavica. No em dashes anywhere (code strings, CSS content, docs).
- Maths only in `web/src/analysis`, text only in `web/src/explain`, network only in `web/src/map`, storage only in `web/src/data`. UI files render; they decide nothing that a test should pin.
- Labels: forecast numbers `procjena` ("model, ne mjerenje na parceli"); radar `stvarni podaci` ("radarski snimak, kašnjenje do 10 minuta, regionalno"); the Danas text `šablonski tekst · procjena`. Never the word "AI" or "pametno" for template text.
- Risk, never treatment: no product names, doses or spray timing. Every view that shows disease risk also shows `ADVISOR_NOTE` from `web/src/explain/warnings.ts` (in the Danas "Više" block and in the section footer line).
- Look tokens (from the approved v2 frame): section background `#02070A` with soft mesh tints `#051726`, `#041A22`, `#06231C`; glass panel `background: rgba(12,30,43,.65)`, `border: 1px solid rgba(207,230,245,.2)`, `border-radius: 4px`, `backdrop-filter: blur(24px)` on panels only; panel padding 40px 44px desktop, 24px 20px phone; item rows `rgba(232,238,243,.05)`, padding 16px 18px, gap 2px; step heading Nunito 22/700 `#FC734D`; verdict Nunito 30/600 (26 in step 2, 22 on phone) `#E8EEF3`; chips JetBrains Mono 11/500 letter-spacing .6px; tags JetBrains Mono 11/700: melon fill `#FC734D` + night text, blue fill `#0297DE` + night text, plain = transparent with `rgba(232,238,243,.5)` border + ink text; links `#0297DE` 15px. Text must contrast strongly with the panel (WCAG AA at least).
- The owner's 2026-11-24 decision allows glass panels for Moja parcela only. All other CLAUDE.md design bans stay (no lucide icons, no emojis, no skeleton loaders, no drop shadows, no hover animations on everything, no Inter/Geist/Space Grotesk).
- Frozen: `web/src/site/landing.css`, `web/src/site/landing.ts` (header). Do not change the `#opstina` styles: the opština photo blur must stay. Do not change `web/src/site/shell.ts` or `web/src/site/starfield.ts`.
- Network: keyless browser calls only, existing fetchers in `web/src/map/api.ts` and `web/src/map/radar.ts`. Forecast cache 1 h (already in `api.ts`), radar JSON at most every 5 minutes (`radarPoller`), radar layer `maxzoom 7`, credit "Weather data by RainViewer" linked to `https://www.rainviewer.com/`.
- Headless checks only, never the owner's browser. Each agent uses its own ports and profile: preview `--port 5191 --strictPort`, Chrome `--user-data-dir=<scratchpad>/chrome-mp`. Stop both when done.
- Git: commit on `feature/v2`, one commit per task, `git add` only the task's own files (the tree has unrelated untracked files), never push, never deploy. Every commit message ends with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.
- Test command (from repo root): `cd web && npx vitest run <file>`; type check `cd web && npx tsc --noEmit`; full suite `cd web && npm test`.

### Headless screenshot recipe (used by Tasks 3, 4, 5, 6, 7)

```bash
cd web && npx vite build --outDir "$SCRATCH/mp-preview" --emptyOutDir
npx vite preview --outDir "$SCRATCH/mp-preview" --host 127.0.0.1 --port 5191 --strictPort   # run_in_background
CHROME="/c/Program Files/Google/Chrome/Application/chrome.exe"
URL="http://127.0.0.1:5191/poljoprivreda.html?korak=mojaparcela"
"$CHROME" --headless=new --hide-scrollbars --user-data-dir="$SCRATCH/chrome-mp" --window-size=1440,3000 --virtual-time-budget=20000 --screenshot="$SCRATCH/mp-1440.png" "$URL"
"$CHROME" --headless=new --hide-scrollbars --user-data-dir="$SCRATCH/chrome-mp" --window-size=390,2800 --virtual-time-budget=20000 --screenshot="$SCRATCH/mp-390.png" "$URL"
# error state: block Open-Meteo
"$CHROME" --headless=new --hide-scrollbars --user-data-dir="$SCRATCH/chrome-mp" --window-size=1440,1600 --virtual-time-budget=20000 --host-resolver-rules="MAP api.open-meteo.com 0.0.0.0, MAP ensemble-api.open-meteo.com 0.0.0.0, MAP archive-api.open-meteo.com 0.0.0.0" --screenshot="$SCRATCH/mp-error.png" "$URL"
```

`$SCRATCH` is the agent's scratchpad directory. The window is taller than the section so every panel intersects the viewport and the reveal shows all text. Open each PNG with the Read tool and compare it with the matching v2 export; list every visible difference in the report and either fix it or say why it stays (wave 1 differences listed in "Wave 1 departures" below are expected).

## Wave 1 departures from the v2 export (decided, not open)

1. Danas right panel: the export shows the 20 m zone map (wave 2). Wave 1 shows the parcel point on the satellite basemap, chip `STVARNI PODACI · SATELITSKA PODLOGA`, caption "Zone zelenila na parceli dolaze kad ucrtate granice parcele (uskoro)."
2. Header actions: only "Promijeni parcelu". "Uredi granice" (wave 2) and "Pitaj GEO o parceli" (after wave 3) are not rendered.
3. Header line has no area for point parcels: "{name} · {crop lowercase}, {opština}" or, without a name, "{Crop}, {opština} · tačka na karti".
4. Step 2 "Više" table has no wind column (`AgroDay` carries no wind); link text "Više: tabela s isparavanjem, svjetlošću i 16 dana".
5. Step 3 "Sezona" is one plain line, no panel, no chart.
6. Radar starts paused on the newest frame; "Pusti" plays 500 ms per frame (the module spec's autoplay is dropped in favour of the approved Pusti button; also respects reduced motion).
7. The section opens only for a parcel saved in this browser (Zalio sam needs a stored id). The parcel result card keeps its current content and gains an "Otvori Moju parcelu" link once the parcel is saved.
8. Parcel names: no rename UI in wave 1; a parcel without a name is shown as "{Crop}, {opština}". Renaming comes with the wave 2 outline editor.

## Review Focus

1. Zalio sam near midnight: the date written is the parcel's local date (Europe/Podgorica, the forecast's `today`), never the UTC date, so a tap at 00:30 local is not rejected as "future" and not filed under yesterday. Test in Task 1 (`todayInPodgorica`) and Task 4 (button passes `day.today`).
2. Rapid taps and undo: one entry per tap, the button is disabled while it shows "Upisano: N mm" (5 s), "Poništi" removes exactly that tap's mm and leaves earlier taps of the same day. Test in Task 1 (`removeIrrigation`) and Task 4 (view-model state test).
3. Partial outages: forecast ok but ensemble and archive down must still render Danas with irrigation "nepoznato" and a frost source without the ensemble; forecast down shows the honest error with "Pokušaj ponovo", never an empty panel or a spinner forever. Test in Task 2 (`parcelDay` with nulls) and Task 3 (blocked-host screenshot).
4. Switching parcels fast: a slow response for parcel A must not paint over parcel B; the radar poller and the radar animation stop when the section closes or another parcel opens. Test in Task 3 (`latestOnly`).
5. Worst case content: 60-character name, 50 parcels in the switcher, 390 px width, a newer-7 crop (no rules, irrigation "uskoro"), November (off-season, no pepelnica): no horizontal scroll, no empty panel, no clipped tag. Test in Task 2 (November and `tresnja` cases) and Task 7 (break-ui).

---

## File map

- Modify `web/src/data/parcels.ts` (+ test): `removeIrrigation`.
- Modify `web/src/analysis/waterbalance.ts` (+ test): `soilWaterShare` on `now | soon | none`.
- Create `web/src/map/parcel-feed.ts` (+ test): `todayInPodgorica`, `loadParcelFeed`.
- Create `web/src/analysis/parcelday.ts` (+ test): `parcelDay`.
- Create `web/src/explain/parcelday.ts` (+ test): every Danas / week string and view model. Modify `web/src/explain/warnings.ts`: `IRRIGATION_LIMITS` wording.
- Create `web/src/ui/mojaparcela.ts` (section, header, step nav, switcher, states), `web/src/ui/mp-today.ts` (step 1), `web/src/ui/mp-week.ts` (step 2), `web/src/ui/mp-radar.ts` (radar map), `web/src/ui/mp-motion.ts` (+ `mp-motion.test.ts`, reveal and nav), `web/src/ui/mp-stars.ts` (static star canvas), `web/src/ui/mojaparcela.css`.
- Modify `web/poljoprivreda.html` (section mount), `web/src/main.ts` (entries, hook), `web/src/ui/parcel.ts` + `web/src/ui/result.ts` (card link), `web/privatnost.html`, `DATA.md`.

---

### Task 1: Undo for Zalio sam, soil water share, parcel feed

**Skills:** ponytail, test-driven-development.

**Files:**
- Modify: `web/src/data/parcels.ts`, `web/src/data/parcels.test.ts`
- Modify: `web/src/analysis/waterbalance.ts`, `web/src/analysis/waterbalance.test.ts`
- Create: `web/src/map/parcel-feed.ts`, `web/src/map/parcel-feed.test.ts`

**Interfaces:**
- Consumes: `parcelStore`, `addIrrigation` (`web/src/data/parcels.ts`); `irrigationAdvice`, `runBalance` (`web/src/analysis/waterbalance.ts`); `fetchElevation`, `fetchAgroForecast`, `fetchEnsembleTmin`, `fetchSeasonDaily` (`web/src/map/api.ts`).
- Produces:
  - `parcelStore(...).removeIrrigation(id: string, date: string, mm: number): boolean`
  - `IrrigationStatus` kinds `now | soon | none` gain `soilWaterShare: number` (0 to 1, two decimals) = `1 - Dr / TAW` on the last balance row dated today or earlier.
  - `todayInPodgorica(now?: Date): string` (YYYY-MM-DD)
  - `interface ParcelFeed { today: string; elevationM: number | null; forecast: AgroForecast | null; ensemble: EnsembleTmin | null; season: SeasonDay[] | null }`
  - `interface FeedDeps { elevation: typeof fetchElevation; forecast: typeof fetchAgroForecast; ensemble: typeof fetchEnsembleTmin; season: typeof fetchSeasonDaily; now: () => Date }`
  - `loadParcelFeed(p: { lon: number; lat: number }, deps?: Partial<FeedDeps>): Promise<ParcelFeed>` (never throws)

- [ ] **Step 1: Write the failing tests**

```ts
// parcels.test.ts
it("removeIrrigation subtracts one tap and keeps the rest of the day", () => {
  const st = parcelStore(mem(), () => new Date("2026-05-19T10:00:00Z"));
  const p = st.save({ cropId: "vinova_loza", slug: "podgorica", lon: 19.26, lat: 42.4 })!;
  st.addIrrigation(p.id, "2026-05-19", 20, "2026-05-19");
  st.addIrrigation(p.id, "2026-05-19", 25, "2026-05-19");
  expect(st.removeIrrigation(p.id, "2026-05-19", 25)).toBe(true);
  expect(st.get(p.id)!.irrigations).toEqual([{ date: "2026-05-19", mm: 20 }]);
  expect(st.removeIrrigation(p.id, "2026-05-19", 20)).toBe(true);
  expect(st.get(p.id)!.irrigations).toEqual([]);
});
it("removeIrrigation is false for an unknown day, a bad id or blocked storage", () => {
  // unknown date -> false; unknown id -> false; parcelStore(null) -> false
});

// waterbalance.test.ts
it("soilWaterShare is 1 - Dr/TAW today and rises after a logged irrigation", () => {
  const dry = irrigationAdvice("vinova_loza", today, season, forecast, CROP_WATER);
  const wet = irrigationAdvice("vinova_loza", today, season, forecast, CROP_WATER, [{ date: today, mm: 40 }]);
  expect(dry.kind === "now" || dry.kind === "soon" || dry.kind === "none").toBe(true);
  expect((wet as { soilWaterShare: number }).soilWaterShare).toBeGreaterThan((dry as { soilWaterShare: number }).soilWaterShare);
  expect((dry as { soilWaterShare: number }).soilWaterShare).toBeGreaterThanOrEqual(0);
  expect((wet as { soilWaterShare: number }).soilWaterShare).toBeLessThanOrEqual(1);
});

// parcel-feed.test.ts
it("todayInPodgorica uses the local date, not UTC", () => {
  expect(todayInPodgorica(new Date("2026-11-24T23:30:00Z"))).toBe("2026-11-25");
  expect(todayInPodgorica(new Date("2026-05-19T22:30:00Z"))).toBe("2026-05-20");
  expect(todayInPodgorica(new Date("2026-05-19T21:30:00Z"))).toBe("2026-05-19");
});
it("loadParcelFeed passes elevation on and asks the archive from 1 March to yesterday", async () => {
  // deps.elevation -> 41; expect deps.forecast and deps.ensemble called with 41,
  // deps.season called with ("2026-03-01", "2026-05-18") for now = 2026-05-19T10:00Z
});
it("loadParcelFeed resolves with nulls when every fetcher fails or throws", async () => {
  // all deps reject -> { forecast: null, ensemble: null, season: null, elevationM: null, today }
});
it("loadParcelFeed skips the archive on 1 March (no past day in the season yet)", async () => {
  // now = 2026-03-01T10:00Z -> season fetcher not called, season = []
});
```

Build the water-balance fixtures with the helpers already in `waterbalance.test.ts`; `mem()` is the in-memory `KeyValue` already used in `parcels.test.ts`.

- [ ] **Step 2: Run tests to verify they fail**

Run: `cd web && npx vitest run src/data/parcels.test.ts src/analysis/waterbalance.test.ts src/map/parcel-feed.test.ts`
Expected: FAIL (`removeIrrigation is not a function`, `soilWaterShare` undefined, module `./parcel-feed` not found).

- [ ] **Step 3: Implement**

- `removeIrrigation` in `web/src/data/parcels.ts`: subtract `Math.round(mm)` from that day's total; a total at or below 0 deletes the day; false for unknown id, unknown day or failed write.
- `soilWaterShare` in `irrigationAdvice`: from the `runBalance` row map already built there; the existing tests must keep passing unchanged except for the added field (use `toMatchObject` where they compare whole objects).
- `parcel-feed.ts`: `todayInPodgorica` = `now.toLocaleDateString("sv-SE", { timeZone: "Europe/Podgorica" })`; `loadParcelFeed` fetches elevation first, then forecast, ensemble and season in `Promise.allSettled`; season range `${year}-03-01` to the day before today, skipped (empty array) when today is on or before 1 March.

- [ ] **Step 4: Run tests and type check**

Run: `cd web && npx vitest run src/data/parcels.test.ts src/analysis/waterbalance.test.ts src/map/parcel-feed.test.ts && npx tsc --noEmit`
Expected: PASS, no type errors.

- [ ] **Step 5: Commit**

```bash
git add web/src/data/parcels.ts web/src/data/parcels.test.ts web/src/analysis/waterbalance.ts web/src/analysis/waterbalance.test.ts web/src/map/parcel-feed.ts web/src/map/parcel-feed.test.ts
git commit -m "feat: parcel feed loader, irrigation undo and soil water share

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 2: Parcel day model and every Danas / week string

**Skills:** ponytail, test-driven-development. Copy is checked against `docs/research/moja-parcela-copy.md` and the v2 export.

**Files:**
- Create: `web/src/analysis/parcelday.ts`, `web/src/analysis/parcelday.test.ts`
- Create: `web/src/explain/parcelday.ts`, `web/src/explain/parcelday.test.ts`
- Modify: `web/src/explain/warnings.ts` (`IRRIGATION_LIMITS`), `web/src/explain/warnings.test.ts` if it pins that text

**Interfaces:**
- Consumes: `ParcelFeed` (Task 1); `buildWarnings`, `WarningSet`, `ParcelWarning` (`analysis/warnings.ts`); `irrigationAdvice`, `IrrigationStatus` (`analysis/waterbalance.ts`); `frostProbability`, `heatDays`, `gdd` (`analysis/agroforecast.ts`); `warningLine`, `irrigationLine`, `ADVISOR_NOTE`, `NO_RULES`, `DISABLED_LINE`, `IRRIGATION_LIMITS` (`explain/warnings.ts`); `frostNightLine`, `ensembleNote`, `gddLine`, `et0Line`, `lightLine`, `soilLine` (`explain/agroforecast.ts`); `Irrigation` (`data/parcels.ts`).
- Produces:
  - `interface ParcelDay { today: string; cropId: string; days7: AgroDay[]; warnings: WarningSet; irrigation: IrrigationStatus; frostNights: FrostNight[]; ensembleMembers: number; gdd: GddResult | null }`
  - `parcelDay(feed: ParcelFeed, cropId: string, irrigations: Irrigation[]): ParcelDay | null` (null only when `feed.forecast` is null; `days7` = first 7 non-past days; `frostNights` limited to dates inside `days7`; `ensembleMembers` = max `members` seen, 0 without ensemble)
  - `type Tone = "melon" | "blue" | "plain"`
  - `interface DayItem { tag: string; tone: Tone; title: string; body: string; source: string }`
  - `interface WeekLine { tag: string; tone: Tone; text: string }`
  - `interface WeekColumn { date: string; label: string; aria: string; maxC: number; minC: number; rainMm: number; rainShare: number; highlight: boolean }`
  - `todayItems(d: ParcelDay): DayItem[]` (at most 3)
  - `dayVerdict(d: ParcelDay): string` (at most 2 sentences)
  - `weekVerdict(d: ParcelDay): string`
  - `weekColumns(d: ParcelDay): WeekColumn[]` (exactly `days7.length`)
  - `weekLines(d: ParcelDay): WeekLine[]`
  - `dayMore(d: ParcelDay): string[]` (lines for Danas "Više": limits, advisor note, sources, disabled rules)
  - `weekMore(d: ParcelDay, all: AgroDay[]): { rows: { label: string; maxC: string; minC: string; rainMm: string; et0Mm: string; dli: string }[]; lines: string[] }` (16-day table without wind + `gddLine`, `et0Line`, `lightLine`, `soilLine`, `frostNightLine` lines)
  - `irrigationDefaultMm(s: IrrigationStatus): number` (advised amount rounded to 5, clamped 5..100; 20 when there is no amount)

**Rules the implementer cannot guess (pin each one in a test):**

| Piece | Rule |
|---|---|
| Day word | `inDays` 0 "danas", 1 "sutra", else weekday. Nominative: ponedjeljak, utorak, srijeda, četvrtak, petak, subota, nedjelja. Genitive after "do": ponedjeljka, utorka, srijede, četvrtka, petka, subote, nedjelje. Short column labels: Pon, Uto, Sri, Čet, Pet, Sub, Ned. |
| Today's weather sentence | `maxC >= HEAT_C`: "Vruć dan, do {max} °C." Else rain today `>= 2` mm: "Kišovit dan, oko {rain} mm kiše, do {max} °C." Else: "Suh dan, od {min} do {max} °C, dobar za radove na parceli." Numbers rounded, minus sign "−". |
| Second verdict sentence | Up to two clauses joined with ", a ": first melon warning in `days7` ("{Dan} kiša može otvoriti prvu zarazu plamenjačom", "{Dan} se očekuje mraz pri tlu", "{Dan} se očekuje vrućina do {x} °C", "{Dan} lišće jabuke može ostati vlažno dovoljno dugo za krastavost"), then irrigation now/soon ("zaliti treba danas" / "zaliti treba do {genitive}" / "zaliti treba sutra"). Neither: "Za narednih 7 dana nema upozorenja ni potrebe za zalivanjem." |
| Danas items, order | 1. most severe warning whose last date is today or later; 2. irrigation (now: blue "DANAS"; soon: blue "SUTRA" or "ZA {n} DANA"; none: plain "NIJE POTREBNO"; unknown: plain "NEPOZNATO"; uskoro: plain "USKORO"; offseason: no item); 3. frost and heat: when no frost/heat warning, plain "NEMA", title "Mraz i vrućina", body "Ni mraza pri tlu ni dana iznad 35 °C u narednih 7 dana."; when only the ensemble shows a night with share >= 0.05, plain "NISKO" with `frostNightLine`. Newer-7 crops (`warnings.noRules`): first item plain "NEMA PRAVILA", body `NO_RULES`. Warning tags: level word upper case (`VISOKO`, `UMJERENO` melon; `NISKO` plain). |
| Item sources | Plamenjača "Procjena · pravilo 3-10, Open-Meteo"; Pepelnica "Procjena · UC Davis indeks"; Krastavost "Procjena · Millsova tablica"; irrigation "Procjena · FAO-56 vodni bilans"; frost/heat "Procjena · ECMWF ansambl, {n} {varijanta/varijante/varijanti}" when `ensembleMembers > 0`, else "Procjena · prognoza Open-Meteo". |
| Item bodies | Plamenjača forecast: "Oko {rain} mm kiše pri više od 10 °C. To je rizik po pravilu 3-10, ne nalaz bolesti." (rain of the first warning date from `days7`). Irrigation: `irrigationLine` without the leading "Procjena: ", first letter upper case. Others: `warningLine` without "Procjena: " / "Procjena, prognoza: ". |
| Week verdict | Mean `maxC` of `days7` >= 22 "Topla", <= 10 "Hladna", else "Blaga". Rainy day = `rainMm >= 2`. 0 "bez kiše", 1 "sa jednim kišnim danom", 2 to 4 "sa {n} kišna dana", 5 to 7 "sa {n} kišnih dana". Second sentence only with a melon warning: "{Weekday nominative, capitalised} nosi glavni rizik." |
| Week lines | plamenjača "Plamenjača, {dan}: oko {rain} mm kiše, uslovi za prvu zarazu."; pepelnica "Pepelnica: indeks {i} od 100."; krastavost "Krastavost, {dan}: lišće vlažno oko {h} {sat/sata/sati}."; frost "Mraz pri tlu, {dan}: do {x} °C."; heat "Vrućina, {dan}: do {x} °C."; irrigation soon "Navodnjavanje do {genitive}: oko {mm} mm.", now "Navodnjavanje danas: oko {mm} mm.", none "Navodnjavanje nije potrebno u narednih 7 dana."; calm frost/heat plain "NEMA" "Mraz pri tlu i vrućina iznad 35 °C.". More than one date: append " i još {n} {dan/dana}" after the first day word. |
| Week columns | `label` "Danas" for `today`, else "{Short} {d}."; `rainShare = min(rain, 20) / 20`; `highlight` when the date is a forecast warning date or rain >= 10 mm; `aria` "{weekday nominative} {d}. {m}.: najviše {max} °C, najniže {min} °C, kiša {rain} mm". |
| Irrigation limits | `IRRIGATION_LIMITS` replaces "ni koliko ste već zalili" with "ni zalivanja koja niste upisali dugmetom Zalio sam". |

- [ ] **Step 1: Write the failing tests**

Use the `fc(today, overrides)` forecast builder pattern from `web/src/analysis/warnings.test.ts` (copy it into the new test files). Sample day: today `2026-05-19` (utorak); `days7` max `[26, 22, 19, 21, 24, 27, 28]`, min `[14, 15, 13, 11, 12, 14, 16]`, rain `[0, 14, 6, 0, 0, 0, 1]`; hourly rain and temperature set so the 3-10 rule fires on `2026-05-20` only (check with `downyPrimary310` in the test before asserting text); no frost or heat; irrigation status `{ kind: "soon", inDays: 3, amountMm: 25, soilWaterShare: 0.71, skippedDays: 0 }`.

```ts
it("dayVerdict on the sample day", () => {
  expect(dayVerdict(sample)).toBe("Suh dan, od 14 do 26 °C, dobar za radove na parceli. Sutra kiša može otvoriti prvu zarazu plamenjačom, a zaliti treba do petka.");
});
it("todayItems on the sample day", () => {
  expect(todayItems(sample).map((i) => [i.tag, i.tone, i.title])).toEqual([
    ["UMJERENO", "melon", "Plamenjača, sutra"],
    ["ZA 3 DANA", "blue", "Navodnjavanje"],
    ["NEMA", "plain", "Mraz i vrućina"],
  ]);
  expect(todayItems(sample)[0].body).toBe("Oko 14 mm kiše pri više od 10 °C. To je rizik po pravilu 3-10, ne nalaz bolesti.");
  expect(todayItems(sample)[1].body).toBe("Zalijte u naredna 3 dana, oko 25 mm, to jest 25 litara po kvadratnom metru.");
});
it("weekVerdict and weekLines on the sample day", () => {
  expect(weekVerdict(sample)).toBe("Topla sedmica sa 2 kišna dana. Srijeda nosi glavni rizik.");
  expect(weekLines(sample)[0]).toEqual({ tag: "UMJERENO", tone: "melon", text: "Plamenjača, srijeda: oko 14 mm kiše, uslovi za prvu zarazu." });
  expect(weekLines(sample)).toContainEqual({ tag: "ZA 3 DANA", tone: "blue", text: "Navodnjavanje do petka: oko 25 mm." });
});
it("weekColumns: labels, bar share and highlight", () => {
  const c = weekColumns(sample);
  expect(c.map((x) => x.label)).toEqual(["Danas", "Sri 20.", "Čet 21.", "Pet 22.", "Sub 23.", "Ned 24.", "Pon 25."]);
  expect(c[1]).toMatchObject({ rainShare: 0.7, highlight: true });
  expect(c[0]).toMatchObject({ rainShare: 0, highlight: false });
  expect(c[1].aria).toBe("srijeda 20. 5.: najviše 22 °C, najniže 15 °C, kiša 14 mm");
});
it("parcelDay with forecast only: irrigation unknown, frost source without ensemble", () => {
  const d = parcelDay({ ...feed, ensemble: null, season: null }, "vinova_loza", [])!;
  expect(d.irrigation.kind).toBe("unknown");
  expect(todayItems(d).find((i) => i.title === "Mraz i vrućina")!.source).toBe("Procjena · prognoza Open-Meteo");
});
it("parcelDay is null without a forecast", () => {
  expect(parcelDay({ ...feed, forecast: null }, "vinova_loza", [])).toBeNull();
});
it("newer crop in May: no-rules item first, irrigation uskoro", () => {
  expect(todayItems(parcelDay(feed, "tresnja", [])!).map((i) => i.tag)).toEqual(["NEMA PRAVILA", "USKORO", "NEMA"]);
});
it("vine in November: no irrigation item, calm verdict", () => {
  const d = parcelDay(novemberFeed, "vinova_loza", [])!;
  expect(todayItems(d).some((i) => i.title === "Navodnjavanje")).toBe(false);
  expect(dayVerdict(d)).toMatch(/Za narednih 7 dana nema upozorenja ni potrebe za zalivanjem\.$/);
});
it("no string carries an em dash or treatment words", () => {
  for (const s of [dayVerdict(sample), weekVerdict(sample), ...todayItems(sample).flatMap((i) => [i.title, i.body, i.source]), ...weekLines(sample).map((l) => l.text), ...dayMore(sample)])
    expect(s).not.toMatch(/—|fungicid|doza|ml\b|kg\/ha|\bAI\b/);
});
it("irrigationDefaultMm rounds to 5 and clamps", () => {
  expect(irrigationDefaultMm({ kind: "soon", inDays: 3, amountMm: 27, soilWaterShare: 0.7, skippedDays: 0 })).toBe(25);
  expect(irrigationDefaultMm({ kind: "now", amountMm: 140, soilWaterShare: 0.2, skippedDays: 0 })).toBe(100);
  expect(irrigationDefaultMm({ kind: "unknown", skippedDays: 9 })).toBe(20);
});
```

When the sample forecast makes the irrigation status come out differently from the stated one, build `sample` with `{ ...parcelDay(feed, ...)!, irrigation: <stated status> }` so the text tests stay independent of the balance maths.

- [ ] **Step 2: Run tests to verify they fail**

Run: `cd web && npx vitest run src/analysis/parcelday.test.ts src/explain/parcelday.test.ts`
Expected: FAIL, modules not found.

- [ ] **Step 3: Implement `parcelDay` in `web/src/analysis/parcelday.ts` and the functions in `web/src/explain/parcelday.ts`, update `IRRIGATION_LIMITS`**

Reuse the date helpers already in `explain/warnings.ts` and `explain/agroforecast.ts` (export them if they are private) instead of writing new ones.

- [ ] **Step 4: Run the full suite and type check**

Run: `cd web && npm test && npx tsc --noEmit`
Expected: all PASS.

- [ ] **Step 5: Commit**

```bash
git add web/src/analysis/parcelday.ts web/src/analysis/parcelday.test.ts web/src/explain/parcelday.ts web/src/explain/parcelday.test.ts web/src/explain/warnings.ts web/src/explain/warnings.test.ts web/src/explain/agroforecast.ts
git commit -m "feat: parcel day model and Danas / week template text

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 3: Section shell, background, header, switcher, entries, states

**Skills:** ponytail, design-taste-frontend, impeccable (run the skill, not only the hook), frontend-design (not installed: note it), mobile-native for the sticky step nav on the phone.

**Files:**
- Create: `web/src/ui/mojaparcela.ts`, `web/src/ui/mp-stars.ts`, `web/src/ui/mojaparcela.css`, `web/src/ui/mojaparcela.test.ts`
- Modify: `web/poljoprivreda.html` (section after `#rezultat`, before the footer), `web/src/main.ts`, `web/src/ui/parcel.ts`, `web/src/ui/result.ts`

**Interfaces:**
- Consumes: `parcelStore`, `SavedParcel`, `ParcelExport` (`data/parcels.ts`); `browserStorage`, `KeyValue` (`agent/history.ts`); `loadParcelFeed`, `ParcelFeed` (Task 1); `parcelDay` (Task 2); `Shell` (`site/shell.ts`, for `scrollTo`, `lenis`, `watch`).
- Produces:
  - `latestOnly<T>(): (p: Promise<T>) => Promise<T | typeof STALE>` and `export const STALE: unique symbol` in `web/src/ui/mojaparcela.ts` (only the newest call resolves to its value)
  - `interface MojaParcelaDeps { store: ReturnType<typeof parcelStore>; cropLabel(id: string): string; muniName(slug: string): string; known(p: SavedParcel): boolean; shell: Shell; go(id: "parcela" | "kultura"): void; feed?: typeof loadParcelFeed }`
  - `mountMojaParcela(root: HTMLElement, deps: MojaParcelaDeps): { open(id: string): void; close(): void }`
  - `interface StepContext { parcel: SavedParcel; day: ParcelDay; feed: ParcelFeed; store: MojaParcelaDeps["store"]; rerender(): void }`; steps are rendered by `renderToday(host: HTMLElement, ctx: StepContext): void` (Task 4) and `renderWeek(host: HTMLElement, ctx: StepContext): () => void` (Task 5, returns its cleanup). Until those tasks land, the hosts hold their step heading only.
  - `drawStars(canvas: HTMLCanvasElement, seed?: number): void` in `mp-stars.ts` (draws once, no animation loop)
  - `ParcelInput` in `ui/parcel.ts` gains `onOpen?: (id: string) => void`; `createResultView` options gain `onOpenParcel?: (id: string) => void`.

**Layout (desktop 1440, from frame `CSGA4`):** content width 1296 (72 px gutters, `clamp(20px,5vw,72px)`); header: h2 "Moja parcela" Nunito 52/600, blue line 20 px, actions right, date line right ("{weekday}, {d}. {m}. {yyyy}." from `feed.today`); step nav: "Danas · Narednih 7 dana · Sezona", 18 px, active 700 ink with 2 px melon underline, others 500 muted, sticky under the band (`top: var(--band-h)`), thin rule `rgba(207,230,245,.15)` below. Steps: two columns 700 + 564, gap 32, step 1 panels 768 high, step 2 panels 688 high (min-heights, content may grow). Phone 390 (frame `C6tf3`): one column, 16 px gutters, nav "Danas · 7 dana · Sezona", radar panel follows the week panel. Background: opaque section, `#02070A` plus two or three very soft linear tints from the mesh colours (no radial orbs, no hard edges), static star canvas under the panels.

**Stars (`mp-stars.ts`):** canvas absolutely positioned over the whole section, drawn once on mount and again on resize (debounced 200 ms, width change only), DPR capped at 2, count = section area / 16600 px² (about 260 at 1440 x 4300), radius 0.5 to 1.5 px, alpha 0.12 to 0.42, colours `#E8EEF3` (70 %), `#9FD9F5` (18 %), `#BFEBD2` (12 %), fixed seed so every visit draws the same sky. No `requestAnimationFrame` loop, no twinkle, no parallax (motion note 5).

**States (honest, no skeleton loaders):** while loading, each step host shows its heading and one fine line "Učitavamo prognozu za vašu parcelu..." with `aria-busy="true"`; forecast null: "Prognoza trenutno nije dostupna. Pokušajte ponovo za nekoliko minuta." and a ghost button "Pokušaj ponovo" that reloads the feed; storage blocked on open: "Ovaj pregledač ne dozvoljava pamćenje (privatni prozor ili blokirani podaci), pa Moja parcela ne može raditi ovdje."

**Switcher ("Promijeni parcelu", `aria-expanded`, inline glass panel under the header, not a modal):** title "Vaše parcele"; one row per parcel: "{name or Crop, opština} · {crop lowercase}, {opština} · tačka na karti", the open one ends with " (otvorena)", a parcel whose crop or opština is no longer in the index is shown disabled with "kultura ili opština više ne postoji"; per row "Zaboravi" (second click within 4 s confirms: "Sigurno? Zaboravi"); actions "+ Dodaj parcelu" (closes the switcher, `go("kultura")`), "Preuzmi sve (JSON)" (Blob download `geosavjet-parcele-{today}.json` from `exportJson()`), "Uvezi" (hidden `<input type=file accept=".json,application/json">`, `importJson`). Import messages: ok "Uvezeno: {added} novih, {updated} ažuriranih."; `format` "Datoteka nije ispravan JSON."; `schema` "Datoteka nije izvoz GeoSavjet parcela."; `size` "Datoteka je prevelika ili bi bilo više od 50 parcela."; `storage` the blocked-storage line. Note under the list: "Parcele i zalivanja čuvaju se samo u ovom pregledaču." Forgetting the open parcel opens the next one; forgetting the last closes the section and goes to `#kultura`.

**Entries and hook (`web/src/main.ts`):**
- The existing saved-parcel button on step 1 calls `mp.open(saved.id)` instead of running the search and the card.
- `pickCrop` and `pickMunicipality` also hide `#parcela` and call `mp.close()` (stops radar work).
- `go()`'s hook list becomes `["kultura", "opstina", "izbor", "rezultat", "parcela"]`.
- Screenshot hook `?korak=mojaparcela`: mounts with an in-memory `KeyValue` (nothing written to the visitor's storage) holding one parcel `{ name: "Vinograd kod Golubovaca", cropId: "vinova_loza", slug: "podgorica", lon: 19.26, lat: 42.40 }`, then `open` with `go` in immediate mode.
- `ui/parcel.ts`: when the parcel is saved (on load or after "Zapamti parcelu"), show a link button "Otvori Moju parcelu" under the save note that calls `onOpen(id)`; `result.ts` passes `onOpenParcel` through; `main.ts` wires it to `mp.open`.

- [ ] **Step 1: Write the failing test** (`web/src/ui/mojaparcela.test.ts`)

```ts
it("latestOnly drops an older response that resolves last", async () => {
  const only = latestOnly<string>();
  let a!: (v: string) => void;
  const first = only(new Promise<string>((r) => { a = r; }));
  const second = only(Promise.resolve("B"));
  a("A");
  expect(await second).toBe("B");
  expect(await first).toBe(STALE);
});
```

(`mojaparcela.ts` must import nothing that touches `document` at module load, so the node test can import it.)

- [ ] **Step 2: Run it to verify it fails**

Run: `cd web && npx vitest run src/ui/mojaparcela.test.ts`
Expected: FAIL, module not found.

- [ ] **Step 3: Implement the files above.** Every feed load goes through one `latestOnly` guard; `open(id)` sets the store's active parcel, renders the header and states, loads the feed, builds `parcelDay(feed, cropId, parcel.irrigations ?? [])`, calls the step renderers; `rerender()` rebuilds `parcelDay` from the cached feed and the store's current irrigations without a new fetch. Map boxes get `data-lenis-prevent`. Section markup: `<section class="st mp" id="parcela" aria-labelledby="h-parcela" hidden>` with step hosts `#mp-danas`, `#mp-7dana`, `#mp-sezona`. `#mp-sezona` holds h3 "Sezona" and the line "Uskoro: zelenilo parcele sa satelita, toplotni dani i dnevnik radova." Footer line at the end of the section: `ADVISOR_NOTE` + " Weather data by Open-Meteo.com (CC BY 4.0), ECMWF IFS ensemble." with the two links.

- [ ] **Step 4: Verify**

Run: `cd web && npm test && npx tsc --noEmit`, then the headless recipe (normal and error state).
Expected: tests PASS; `mp-1440.png` and `mp-390.png` show the header, the step nav, three step hosts on the star background and no horizontal scroll at 390; `mp-error.png` shows the error line and "Pokušaj ponovo"; the parcel result card keeps its content and shows "Otvori Moju parcelu" only for a saved parcel (checked in the reviewer's read of `ui/parcel.ts`; headless cannot click the map reliably). The opština step (`?kultura=vinova_loza&korak=opstina`) still shows its blurred photo.

- [ ] **Step 5: Commit**

```bash
git add web/poljoprivreda.html web/src/main.ts web/src/ui/mojaparcela.ts web/src/ui/mojaparcela.test.ts web/src/ui/mp-stars.ts web/src/ui/mojaparcela.css web/src/ui/parcel.ts web/src/ui/result.ts
git commit -m "feat: Moja parcela section shell, star background, parcel switcher

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 4: Step 1 "Danas" with Zalio sam and the parcel map

**Skills:** ponytail, design-taste-frontend, impeccable, frontend-design (not installed: note it), dataviz (the water bar).

**Files:**
- Create: `web/src/ui/mp-today.ts`, `web/src/ui/mp-today.test.ts`
- Modify: `web/src/ui/mojaparcela.ts` (call `renderToday`), `web/src/ui/mojaparcela.css`

**Interfaces:**
- Consumes: `StepContext` (Task 3); `todayItems`, `dayVerdict`, `dayMore`, `irrigationDefaultMm` (Task 2); `store.addIrrigation`, `store.removeIrrigation` (Task 1); `basemapStyle` (`map/basemap.ts`).
- Produces: `renderToday(host: HTMLElement, ctx: StepContext): void`; pure `zalioState` reducer in `mp-today.ts`:
  - `type ZalioState = { mm: number; phase: "idle" | "done"; lastMm: number | null }`
  - `zalioReduce(s: ZalioState, a: { type: "inc" | "dec" } | { type: "tapped"; ok: boolean } | { type: "undo" } | { type: "expire" }): ZalioState` (step 5, min 5, max 100; `tapped ok` sets `phase "done"` and `lastMm = mm`; `undo` and `expire` return to `idle`, `lastMm null`)

**Panel (left, 700 wide):** head row: "Danas" + chip `ŠABLONSKI TEKST · PROCJENA` (phone: `PROCJENA`); verdict (`dayVerdict`); items (`todayItems`): tag box, title 17/700, body 16, source mono 11 muted; the irrigation item carries the water bar when `soilWaterShare` exists: 6 px track `rgba(232,238,243,.15)`, blue fill scaled with `transform: scaleX(share)`, `role="img"`, `aria-label="Voda u zoni korijena, procjena: oko {pct} % od pune zemlje"`, caption line mono 11 "Voda u zoni korijena, procjena". Zalio sam row (only for irrigation kinds `now`, `soon`, `none`, `unknown`): melon button "Zalio sam danas", stepper "−  {mm} mm  +" (buttons with `aria-label` "Manje" / "Više", value in `aria-live="polite"`), fine text "Jedan dodir upisuje količinu, a vodni bilans je odmah uračunat." After a tap: `store.addIrrigation(parcel.id, day.today, mm, day.today)`; success: button label crossfades to "Upisano: {mm} mm" and is disabled, a "Poništi" link appears in the row for 5 s, then `ctx.rerender()` (items and bar update); failure because the day already holds 200 mm: "Za danas je već upisano 200 mm."; other failure: the blocked-storage line. "Poništi" calls `removeIrrigation(id, day.today, lastMm)` and rerenders. Link "Više: šta izvještaj ne vidi i odakle su podaci" toggles a disclosure (`<details>`) with `dayMore` lines.

**Panel (right, 564 wide):** MapLibre map created lazily when the panel is within 200 px of the viewport, `basemapStyle({ satellite: true })`, centre the parcel, zoom 15, `interactive: false`, one melon point marker labelled "Vaša parcela", chip `STVARNI PODACI · SATELITSKA PODLOGA`, caption "Zone zelenila na parceli dolaze kad ucrtate granice parcele (uskoro)." plus the basemap attribution. The map is removed in `close()`.

- [ ] **Step 1: Write the failing test**

```ts
it("zalioReduce: steps, bounds, one done state per tap, undo", () => {
  let s: ZalioState = { mm: 25, phase: "idle", lastMm: null };
  s = zalioReduce(s, { type: "inc" });
  expect(s.mm).toBe(30);
  s = zalioReduce({ ...s, mm: 100 }, { type: "inc" });
  expect(s.mm).toBe(100);
  s = zalioReduce({ ...s, mm: 5 }, { type: "dec" });
  expect(s.mm).toBe(5);
  s = zalioReduce({ ...s, mm: 25 }, { type: "tapped", ok: true });
  expect(s).toEqual({ mm: 25, phase: "done", lastMm: 25 });
  expect(zalioReduce(s, { type: "undo" })).toEqual({ mm: 25, phase: "idle", lastMm: null });
  expect(zalioReduce({ mm: 25, phase: "idle", lastMm: null }, { type: "tapped", ok: false }).phase).toBe("idle");
});
```

- [ ] **Step 2: Run it to verify it fails**

Run: `cd web && npx vitest run src/ui/mp-today.test.ts`
Expected: FAIL, module not found.

- [ ] **Step 3: Implement `renderToday` and `zalioReduce`.** While `phase` is `done`, a second tap is impossible (button disabled) until undo or the 5 s expiry.

- [ ] **Step 4: Verify**

Run: `cd web && npm test && npx tsc --noEmit`, then the headless recipe.
Expected: tests PASS; the Danas panel in `mp-1440.png` matches the export's left panel in order, type sizes and tag colours; the right panel shows the satellite base with the point; `mp-390.png` shows one column, button and stepper on one row or wrapped cleanly, no horizontal scroll.

- [ ] **Step 5: Commit**

```bash
git add web/src/ui/mp-today.ts web/src/ui/mp-today.test.ts web/src/ui/mojaparcela.ts web/src/ui/mojaparcela.css
git commit -m "feat: Moja parcela step Danas with Zalio sam and parcel map

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 5: Step 2 "Narednih 7 dana", radar, privacy and data lines

**Skills:** ponytail, dataviz (7-day row: read it before the first line of chart code), design-taste-frontend, impeccable, frontend-design (not installed: note it).

**Files:**
- Create: `web/src/ui/mp-week.ts`, `web/src/ui/mp-radar.ts`, `web/src/ui/mp-radar.test.ts`
- Modify: `web/src/ui/mojaparcela.ts` (call `renderWeek`, keep its cleanup for `close()` and parcel switches), `web/src/ui/mojaparcela.css`, `web/privatnost.html`, `DATA.md`

**Interfaces:**
- Consumes: `StepContext` (Task 3); `weekVerdict`, `weekColumns`, `weekLines`, `weekMore` (Task 2); `fetchRadarFrames`, `radarPoller`, `radarTileUrl`, `RADAR_MAX_ZOOM`, `RADAR_CREDIT`, `RadarFrames` (`map/radar.ts`); `basemapStyle` (`map/basemap.ts`).
- Produces: `renderWeek(host: HTMLElement, ctx: StepContext): () => void`; in `mp-radar.ts`: `frameClock(f: RadarFrames): { from: string; to: string; label: string }` (local Europe/Podgorica `HH:MM`, label "{from} do {to} · sada {to}"), `mountRadar(box: HTMLElement, at: { lon: number; lat: number }): { destroy(): void }`.

**Week panel (left):** head "Narednih 7 dana" + chip `PROCJENA · MODEL, NE MJERENJE NA PARCELI` (phone `PROCJENA · MODEL`); `weekVerdict`; 7-day row as an `<ol aria-label="Prognoza za 7 dana">` of columns (each `aria-label` = `column.aria`, inner text `aria-hidden`): day label 14/700, max 24/700 ink, min 16 muted, rain bar in a 56 px box (bar height = `rainShare * 56`, min 2 px when rain > 0, a 2 px dash at 0, blue `#0297DE`), "{rain} mm" 13 (700 ink when > 0, 500 muted at 0); highlighted columns tinted `rgba(2,151,222,.14)`, others `rgba(232,238,243,.05)`; phone adds the caption "Kiša u mm po danu". No legend, direct labels only. Warning lines (`weekLines`): tag + text rows with 1 px rules. Link "Više: tabela s isparavanjem, svjetlošću i 16 dana" toggles a `<details>` with the `weekMore` table (`<table>` with `<caption>`, header row "Dan | Najviša °C | Najniža °C | Kiša mm | ET0 mm | Svjetlost mol/m²") and lines.

**Radar panel (right):** head "Kiša na radaru" + chip `STVARNI PODACI · RADAR`; map box 491 high (phone 260): MapLibre `basemapStyle({ satellite: true })`, centre parcel, zoom 7, `minZoom 5`, `maxZoom 9`, one raster source per frame (`tiles: [radarTileUrl(host, frame)]`, `tileSize 256`, `maxzoom: RADAR_MAX_ZOOM`, `attribution` = linked RainViewer credit), one raster layer per frame with `raster-opacity` 0 except the current at 0.7 and `raster-fade-duration` 0; marker "Vaša parcela"; control bar over the map: "Pusti" / "Zaustavi" (`aria-pressed`), one segment per frame with the current one melon, time label from `frameClock`. Starts paused on the newest frame; playing advances every 500 ms and loops. Created lazily when the panel nears the viewport; `radarPoller` starts then and stops in `destroy()`; playback also pauses while the panel is off screen. New frames replace all sources and layers. No frames or fetch failure: the map box is replaced by "Radar trenutno nije dostupan." Caption under the map: "Zadnja dva sata, kašnjenje do 10 minuta. Piksel je oko 1 km, pa radar ne vidi vašu parcelu posebno." Credit link under it: "Weather data by RainViewer".

**Privacy and data:**
- `web/privatnost.html`, list of outside services: add "<strong>RainViewer</strong>, radarski snimci kiše. Pregledač preuzima pločice za dio karte koji gledate; koordinate parcele se ne šalju." and extend the Open-Meteo item: "...za koordinate mjesta koje gledate i za vašu sačuvanu parcelu (prognoza, ansambl ECMWF, arhiva od 1. marta i nadmorska visina)." Extend the localStorage paragraph: "...parcele koju sačuvate u "Moja parcela" i količine koje upišete dugmetom "Zalio sam"."
- `DATA.md`: in the "Živo" row add RainViewer and the Open-Meteo ensemble/archive/elevation calls; add a short "Moja parcela" paragraph: Open-Meteo forecast, ensemble, archive and elevation (CC BY 4.0, free tier is non-commercial, needs the paid plan through a server proxy if GeoSavjet becomes commercial); RainViewer radar (personal and educational terms, credit "Weather data by RainViewer" with link, must be dropped or licensed if commercial); irrigation taps stay in the browser.

- [ ] **Step 1: Write the failing test**

```ts
it("frameClock gives the local window of the frames", () => {
  const f = { generated: 0, host: "https://tilecache.rainviewer.com", frames: [
    { time: Date.parse("2026-05-19T10:20:00Z") / 1000, path: "/a" },
    { time: Date.parse("2026-05-19T12:10:00Z") / 1000, path: "/b" },
  ] };
  expect(frameClock(f)).toEqual({ from: "12:20", to: "14:10", label: "12:20 do 14:10 · sada 14:10" });
});
```

- [ ] **Step 2: Run it to verify it fails**

Run: `cd web && npx vitest run src/ui/mp-radar.test.ts`
Expected: FAIL, module not found.

- [ ] **Step 3: Implement `renderWeek`, `mountRadar`, `frameClock`, the privacy and DATA.md lines.**

- [ ] **Step 4: Verify**

Run: `cd web && npm test && npx tsc --noEmit`, then the headless recipe.
Expected: tests PASS; step 2 in `mp-1440.png` matches the export's step 2 (7 columns, bars, highlighted risk day, tag rows, radar map with frames and credit); `mp-390.png` keeps 7 columns readable at 390 (labels "Uto", "Sri" short form allowed on phone) with no horizontal scroll; with RainViewer blocked (`--host-resolver-rules="MAP api.rainviewer.com 0.0.0.0"`) the radar panel shows "Radar trenutno nije dostupan." Count network requests in a 60 s idle headless run with `--enable-logging=stderr --v=0` or the preview log: at most one `weather-maps.json` request.

- [ ] **Step 5: Commit**

```bash
git add web/src/ui/mp-week.ts web/src/ui/mp-radar.ts web/src/ui/mp-radar.test.ts web/src/ui/mojaparcela.ts web/src/ui/mojaparcela.css web/privatnost.html DATA.md
git commit -m "feat: Moja parcela step Narednih 7 dana with radar, privacy and data lines

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 6: Motion: scroll-reveal text, step nav, Zalio sam, reduced motion, performance budget

**Skills:** ponytail, animate, animation-performance, emil-design-eng (keep motion few and calm); animation-vocabulary if a term is unclear.

**Files:**
- Create: `web/src/ui/mp-motion.ts`, `web/src/ui/mp-motion.test.ts`
- Modify: `web/src/ui/mojaparcela.ts`, `web/src/ui/mp-today.ts`, `web/src/ui/mojaparcela.css`

**Interfaces:**
- Consumes: the rendered panels (`.mp-panel`) and the step nav from Tasks 3 to 5; `Shell.scrollTo`, `Shell.lenis`.
- Produces: `revealNext(prev: "in" | "out", ratio: number, reduced: boolean): "in" | "out"` (in at `ratio >= 0.15`, out below `0.10`, reduced motion never goes back to out once in); `watchReveal(root: HTMLElement): () => void`; `bindStepNav(nav: HTMLElement, steps: HTMLElement[], shell: Shell): () => void`.

**Motion values (Pencil notes, exact):**
- Enter: every text child of a glass panel (heading, verdict, items, button row, in this order) `opacity 0 to 1`, `translateY(24px) to 0`, 480 ms `cubic-bezier(0.23, 1, 0.32, 1)`, stagger 70 ms (`--d`), when the panel is at least 15 % in view. One `IntersectionObserver` with thresholds `[0, 0.1, 0.15]`, no scroll listener.
- Exit: below 10 % visible, `opacity 1 to 0`, `translateY(0 to -12px)`, 240 ms same curve, no stagger; it enters again on return. The panel itself (glass, border) never moves.
- Step nav: click scrolls with `shell.scrollTo` (640 ms `cubic-bezier(0.77, 0, 0.175, 1)`, the site nav value); the melon underline is one element moved with `transform: translateX() scaleX()`, 240 ms ease-out; the active step follows scrolling through an `IntersectionObserver` on the steps.
- Zalio sam: `scale(0.97)` while pressed, 120 ms ease-out; label crossfade 180 ms; water bar `transform: scaleX()` 320 ms ease-out.
- Reduced motion (`prefers-reduced-motion: reduce`): no movement; text opacity only, 200 ms, no exit; step scroll immediate; water bar without transition.
- Without JS or before `watchReveal` runs, all text is visible: the hidden start state applies only under `.mp.js-reveal`, a class `watchReveal` adds.

**Performance budget (normal laptop):**
- Blur only on the panels (4 glass panels in wave 1), never on the section background; panels get no `will-change` at rest.
- Zero `requestAnimationFrame` callbacks from Moja parcela while idle and the radar is paused (stars are drawn once).
- Only `opacity` and `transform` animate.
- Added production JS for Moja parcela at most 20 kB gzip, CSS at most 6 kB gzip (compare `vite build` output before and after the feature; report the numbers).
- Measured in headless Chrome with a throwaway CDP script in the scratchpad (Node 24 has `WebSocket`; not committed): Chrome with `--remote-debugging-port=9333`, page at 1440 x 900, inject a rAF frame-delta recorder and a `PerformanceObserver` for `longtask`, scroll through `#parcela` by 8 px per frame for 4 s. Budget: p95 frame at most 25 ms (headless uses software GL, so this is indicative only) and no long task over 50 ms during the scroll. If the budget fails: first drop panel blur to 16 px, then switch phones (`max-width: 900px`) to a solid panel `rgba(12,30,43,.94)`; report which step was needed. Always ship the fallback `@supports not (backdrop-filter: blur(1px))` and `@media (prefers-reduced-transparency: reduce)` to the solid panel.
- The owner's real-browser scroll check stays on the owner's list; headless numbers are reported as indicative.

- [ ] **Step 1: Write the failing test**

```ts
it("revealNext: hysteresis between 10 and 15 percent", () => {
  expect(revealNext("out", 0.12, false)).toBe("out");
  expect(revealNext("out", 0.15, false)).toBe("in");
  expect(revealNext("in", 0.12, false)).toBe("in");
  expect(revealNext("in", 0.09, false)).toBe("out");
});
it("revealNext: reduced motion never hides text again", () => {
  expect(revealNext("in", 0, true)).toBe("in");
  expect(revealNext("out", 0.2, true)).toBe("in");
});
```

- [ ] **Step 2: Run it to verify it fails**

Run: `cd web && npx vitest run src/ui/mp-motion.test.ts`
Expected: FAIL, module not found.

- [ ] **Step 3: Implement `revealNext`, `watchReveal`, `bindStepNav` and the CSS transitions; wire them in `mojaparcela.ts` and the Zalio sam motion in `mp-today.ts`.**

- [ ] **Step 4: Verify**

Run: `cd web && npm test && npx tsc --noEmit`, the headless recipe (all text visible in both screenshots), one screenshot at 1440 x 900 scrolled to the middle of the page with `--force-prefers-reduced-motion` (text visible, no offset), then the CDP budget script.
Expected: tests PASS; screenshots show all text; budget numbers reported (p95, long tasks, gzip sizes, idle rAF count 0).

- [ ] **Step 5: Commit**

```bash
git add web/src/ui/mp-motion.ts web/src/ui/mp-motion.test.ts web/src/ui/mojaparcela.ts web/src/ui/mp-today.ts web/src/ui/mojaparcela.css
git commit -m "feat: Moja parcela scroll-reveal, step nav motion, reduced motion

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 7: Stress test, audit and polish

**Skills:** ponytail, break-ui, impeccable (audit, then polish), emil-design-eng, design-taste-frontend (look-and-fix loop on the screenshots).

**Files:**
- Modify only: `web/src/ui/mojaparcela.ts`, `web/src/ui/mp-today.ts`, `web/src/ui/mp-week.ts`, `web/src/ui/mp-radar.ts`, `web/src/ui/mojaparcela.css`, `web/src/main.ts` (worst-case hook only)

**Interfaces:**
- Consumes: everything above.
- Produces: a dev-only worst-case variant of the hook, `?korak=mojaparcela&najgore=1` (in-memory store with 50 parcels, the open one named with 60 characters, crop `tresnja`), as break-ui asks for a demo / worst-case toggle; no new exports.

- [ ] **Step 1: Run break-ui on the section** with the worst-case hook and these cases: 60-character name; 50 parcels in the switcher; `tresnja` (no rules, irrigation "uskoro"); a November day (use the live date if it is November, otherwise check `todayItems`/`dayVerdict` output for the November fixture from Task 2 rendered through the hook); forecast blocked; RainViewer blocked; storage blocked (`--user-data-dir` with site data blocked is hard headless: instead pass a `KeyValue` whose `setItem` throws through the worst-case hook and tap Zalio sam with a CDP `Runtime.evaluate` click).
Expected: a list of what broke, each with its fix.

- [ ] **Step 2: Fix every break** inside the files listed above.

- [ ] **Step 3: Run the impeccable audit and polish** on `mp-1440.png` and `mp-390.png`; check text contrast on the glass over the brightest star area, tag legibility, focus rings on every control (Tab through header link, step nav, items "Više", stepper, Zalio sam, Poništi, switcher rows, Pusti), touch targets at least 44 px on the phone.

- [ ] **Step 4: Verify**

Run: `cd web && npm test && npx tsc --noEmit && npm run build`, then the headless recipe for normal, error, worst case at 1440 and 390, and the opština step (blur still there).
Expected: all PASS, no horizontal scroll at 390, no console errors (`--enable-logging=stderr --v=0` shows no uncaught errors from the page). Report the before/after list and the screenshot paths.

- [ ] **Step 5: Commit**

```bash
git add web/src/ui/mojaparcela.ts web/src/ui/mp-today.ts web/src/ui/mp-week.ts web/src/ui/mp-radar.ts web/src/ui/mojaparcela.css web/src/main.ts
git commit -m "fix: Moja parcela worst-case and audit fixes

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

After Task 7: one whole-branch review (subagent-driven-development), then the owner's preview check. No push, no deploy without his word.
