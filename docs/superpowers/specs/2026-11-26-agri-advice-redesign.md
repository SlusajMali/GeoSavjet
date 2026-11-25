# Pametna poljoprivreda: advice instead of labels (design, 2026-11-26)

Status: written without questions at the team lead's request. The owner decisions below are final, everything marked "my call" is a proposal he can correct. Look changes need a screen approval before UI code (see the plan).

## Intent
The owner's complaint (condensed): the result shows a grade and a lot of "stvarni podaci / satelitski snimci / procjena" text, but no advice. A grower pressing a zone learns nothing he can act on, does not want to read provenance everywhere, and needs too many steps to reach the weather. The site must tell him how to reach his goal: what to watch for this crop here, and what the coming week means for work on the land. Bifora (public feature list only, see the Moja parcela spec) is the reference; we go further by tying the verdict, the crop risk and the week's weather into one popup. Data explanations stay, but behind one small link.

## Owner decisions (2026-11-26, final)
1. No chips or source sentences in body text. One small "Kako znamo" link per panel opens sources and confidence.
2. A zone or opština click shows: one verdict line; when to plant and what to watch for this crop here; this week's weather advice for that spot; then "Sačuvaj kao moju parcelu" (opens Moja parcela). Grade and factors fold under "Zašto ova ocjena".
3. Reuse `fetchAgroForecast` / `fetchEnsembleTmin` (`web/src/map/api.ts`), `web/src/analysis/{agroforecast,disease,waterbalance,warnings}.ts`, `web/src/explain/parcelday.ts`.
4. New crops are checked against Montenegrin evidence before anything else ships; no "nije provjereno u Crnoj Gori" text is left in the UI (memory `feedback-advice-not-labels`).

## Goals
- Popup answers "what do I do" in under 10 seconds of reading: at most 5 visible lines before the save button.
- Every number, month and date shown traces to a source already in the repo, or the item is left out.
- Honesty is kept, moved: every removed label has a home behind "Kako znamo" or "Zašto ova ocjena".

## Non-goals
- Doses, products, spray timing, fertiliser amounts, pruning dates: never (no source in the repo, see gaps).
- A new data pipeline. Advice is derived from what the zone record, the crop config and the live feed already hold.
- AI wording. Advice is template text; the Claude API + RAG swap stays behind `web/src/explain`.

## Anti-goals
- Advice that sounds certain when it is a model estimate: the week block says "očekuje se", "moguće", never "će".
- A wall of text moved to a bigger popup. If a line cannot fit the order below, it goes in a fold.
- Dropping the honesty the chips carried: demo and unvalidated results stay marked (see section on other sections).

## Audit: what the user sees today and what happens to it

Files read: `web/src/ui/popup.ts` (zoneCard, pointCard, weatherBlock, varietyBlock), `web/src/ui/result.ts` (summary, chips, note, legend, help), `web/src/explain/templates.ts`, `weather.ts`, `varieties.ts`, `parcel.ts`, `warnings.ts`, `parcelday.ts`, `web/src/ui/parcel.ts`, `mp-today.ts`, `mp-week.ts`, `web/poljoprivreda.html`.

| Today | Where | Action |
|---|---|---|
| Chips `OCJENA · PROCJENA`, `NIJE PROVJERENO U CRNOJ GORI`, `SNIMCI I TEREN · STVARNI PODACI`, `ANALIZA · 20 m` | result.ts:514-516, `#res-chips` | CUT. Meaning moves to "Kako znamo" |
| Note "Procjena iz satelitskih snimaka i digitalnog modela terena. Privremene težine..." | result.ts:517, `#res-note` | MOVE to "Kako znamo" (one sentence kept: "Težine su privremene, čekaju agronoma.") |
| Chips on zone card: `OCJENA · PROCJENA`, `OSM · STVARNI PODACI`, `PROVJERI NA TERENU`, `SATELITSKI SNIMCI · STVARNI PODACI`, `KASNI MRAZ · OCJENA OGRANIČENA`, `PREPORUKA IZ IZVORA`, `ZABILJEŽENO U CRNOJ GORI`, `STVARNI PODATAK` | popup.ts | CUT all chips. Text kept only where it carries advice (frost cap line becomes the main risk line) |
| `ECOCROP_NOTE` on every card of 7 newer crops | popup.ts:31 | CUT. Gate: the crop is verified (`crops-check` work) or stays "uskoro" |
| "Ocjena same tačke ... područje nikad veće od 400 × 400 m" | popup.ts:111 | MOVE to "Zašto ova ocjena" |
| Factor bars with %, `confidenceText`, "Najnoviji satelitski snimak: datum" | popup.ts | MOVE to "Zašto ova ocjena" (confidence line one sentence, snapshot date goes to "Kako znamo") |
| `CANNOT_SEE` list of 6 lines on every card | popup.ts, templates.ts:213 | MOVE to "Kako znamo". Two items that are advice stay as advice: "Provjerite tlo i mrazne džepove na terenu" in the main-risk block |
| Generic weather block "Danas i narednih dana" (min, max, rain, frost days, altitude) + `WEATHER_CREDIT`, chip `VRIJEME · STVARNI PODACI` | popup.ts weatherBlock, weather.ts | REPLACE by the live week block (below). Credit goes to "Kako znamo" |
| "Sorte" block, up to 20 grape entries with chips and per-line sources | popup.ts varietyBlock | MOVE into its own fold "Sorte za ovo područje" under "Zašto ova ocjena". Sources into "Kako znamo". Chill verdict line also feeds the main-risk block |
| Legend paragraph about bands and vineyards | poljoprivreda.html `#res-legend-bands` | MERGE: keep the bins, move the paragraph to "Kako znamo" |
| Crop page lead "...uz procjenu koliko smo sigurni" | poljoprivreda.html | CUT the clause: "Izaberite kulturu, pa opštinu. Karta pokazuje gdje ta kultura najbolje uspijeva." |
| Moja parcela: `mp-src` source line on every day item, "Voda u zoni korijena, procjena", caption "procjena modela", chips `STVARNI PODACI · SATELITSKA PODLOGA`, `ŠABLONSKI TEKST · PROCJENA`, `STVARNI PODACI · RADAR` | mp-today.ts, mp-week.ts, parcelday.ts SOURCE table | CUT. One "Kako znamo" per step. `ALERT_NOTE`, `IRRIGATION_LIMITS`, `ADVISOR_NOTE` move behind it. `ADVISOR_NOTE` (no products, ask an advisor) STAYS visible next to any disease line, it is a safety line, not provenance |
| `res-sum` and `popup h3` both say the same band | result.ts, popup.ts | MERGE: the verdict line is the only grade sentence |

Five-line cut list (for the lead): chips everywhere in agri; the provenance note and credit lines; the 6-line "what the satellite cannot see" list; the ECOCROP warning on 7 crops; the generic weather block, replaced by advice.

## Zone / opština popup: new order
1. **Verdict line** (one sentence, grade word + the one thing that limits it). Close button only, no chip row.
2. **Za ovu kulturu ovdje** (2 lines max): the main risk and one thing to watch, from the factors that lowered the score. Plus the planting line only if sourced (today: never, see gaps).
3. **Ova sedmica ovdje** (3 lines max): live week advice for the clicked spot. Loads async; skeleton-free: the heading appears with the line "Učitavamo prognozu." and fills in. Failure: "Prognoza trenutno nije dostupna." and the rest of the popup is unaffected.
4. **Button "Sačuvaj kao moju parcelu"**: saves the point (existing `parcelStore`), then opens Moja parcela with the same spot.
5. Folds, closed by default: **Zašto ova ocjena** (grade number, factor bars, point-vs-area score, forest/OSM zone labels, confidence), **Sorte za ovo područje** (if any), and the small link **Kako znamo** (sources, confidence, what the satellite cannot see, forecast credit).
Phone: same order, folds are plain text buttons, popup is a bottom sheet (look to be approved, see plan gate).

For a point outside every zone (`pointCard`): verdict line says why ("Ovdje nije pogodno za {kulturu}: {main reason}"), then the week block is hidden (nothing to plant), save button hidden, folds as above.

## Advice content model (per crop)

```
interface ZoneAdvice {
  verdict: string                    // line 1
  mainRisk: { kind: RiskKind; text: string } | null   // line 2a
  watch: string | null               // line 2b, calendar-derived, sourced only
  planting: null                     // always null until a sourced window exists
  calendar: CalendarItem[]           // sourced rule windows only, shown in Moja parcela and "Kako znamo"
}
type RiskKind = "frost" | "chill" | "water" | "soil" | "slope" | "elevation" | "aspect" | "heat" | "none"
interface CalendarItem { month: [number, number]; text: string; source: string; provisional: boolean }
```

**Main risk selection (my call).** Take the zone's `factor_means`, ignore values >= 0.8 (`FactorLevel` "dobro"), pick the lowest value; ties by this order: frost, chill, water, soil, slope, elevation, aspect. If the crop has a late-frost cap and `${key}_pct` >= `min_share`, frost is always the main risk. If all factors >= 0.8, kind is `none` and line 2 says "Nema izraženog rizika za ovu kulturu ovdje." with no invented watch item.

**Where each risk text gets its facts (all in repo):**
- frost: date from `frostDate(key)` (`crops.json` key `late_frost_0315/0401/0415`, ERA5-Land 1991-2020), share from zone `values[key + "_pct"]`; sensitivity of bloom from `varieties.json` bud_kill values (WSU, "izvor"). Cap text: `late_frost_cap` in `crops.json`.
- chill: zone `chill_cp_p10` vs `chill_portions_p10.ideal[0]` in `crops.json`; wording reuses `chillText` in `web/src/explain/varieties.ts`.
- water: `precip`/`humidity` factor only, no new threshold. Text states the factor level and points to the irrigation advice in Moja parcela (FAO-56 Kc, 7 older crops only).
- soil: SoilGrids pH factor (modelled, niska pouzdanost); the action is "izmjerite pH uzorkom prije sadnje", no amendment, no dose.
- slope / elevation / aspect: factor level and the crop's ideal range from `crops.json`; no action beyond "provjerite teren".

**Calendar items allowed (all sourced in repo):**
| Item | Source in repo | Flag |
|---|---|---|
| "Od {15. marta / 1. aprila / 15. aprila} cvijet je osjetljiv na mraz" for crops with a late-frost key | `crops.json` late_frost keys + `late_frost_cap_note` (Milatovic for kajsija, WSU for others) | procjena |
| Plamenjača (vinova loza) rule runs April to June | `DOWNY_310.months`, FAO 2020 rule, `PARAM_SOURCES.DISEASE_MONTHS` | privremeno |
| Pepelnica (vinova loza) April to September | `POWDERY_UCD.months`, UC IPM | privremeno |
| Krastavost (jabuka) March to June | `SCAB_MILLS.months`, MacHardy and Gadoury 1989 | privremeno |
| Navodnjavanje April to September (7 older crops) | `IRRIGATION_MONTHS`, FAO-56 Table 11/12 season lengths | privremeno |
| Variety bloom/harvest class (crnica: "last decade of May") | `varieties.json` `bloom_class`, per variety only | izvor, shown in "Sorte" only |

**Planting window (the owner's "when is it best to plant").** No sourced planting window exists in the repo. FAO-56 Table 11 "planting month" is the start of the crop-water season (green-up of a perennial), not a rule for putting a new tree in the ground; `docs/research/2026-11-18-agri.md` section 5 says explicitly "If no source, no checklist item. Never invent". So the UI line is omitted and the plan opens a sourcing task (Task 1). Until then the "kada" part of line 2 is answered by what we can source: the date from which late frost matters, and the live week block ("ova sedmica je dobra / loša za rad"). This is the honest minimum, and the plan makes the full answer a data task, not a code task.

**Live week block (3 lines, in this priority; my call).**
1. Work verdict for the week, reusing `weekVerdict` (`web/src/explain/parcelday.ts`): e.g. which days are dry enough for work.
2. The first warning that matters (frost night with ensemble share, heat, or a disease rule for the crop when enabled), reusing `todayItems`/`warningLine`; none -> "Bez mraza i vrućine u narednih 7 dana."
3. Water: `irrigationLine` for the 7 older crops in season, "uskoro" crops omit it.
Work-day rule (project choice, privremeno, from `RAIN_DAY_MM` and `HEAT_C`): a day is good for work when rain is below 2 mm, no frost night and tmax below `HEAT_C`. Data: `loadParcelFeed` (`web/src/map/parcel-feed.ts`) then `buildParcelDay`, one feed per click, cached 1 h by `api.ts`. Disease lines always carry `ADVISOR_NOTE`.

## "Kako znamo" panel (one per panel)
A small text link at the foot of the popup, of each Moja parcela step, and of the Poslovna, Solarni and Voda result panels. Opens an inline sheet (no new page) with, in order: where the data comes from (one line per source with link), how sure we are (confidence sentence, "Težine su privremene, čeka potvrdu agronoma."), what it cannot see (the old `CANNOT_SEE` list, adapted per section), credits (Open-Meteo, RainViewer, Copernicus, OSM). Content lives in one module, `web/src/explain/sources.ts`, keyed by panel id, so wording is edited in one place. Existing `/racun.html` is linked from it as "Cijeli način računanja".

## Other sections: chips to replace
| Section | Chips today | Plan |
|---|---|---|
| Solarni (`solarni.html`) | 3 x `procjena` / `procjena, PVGIS` | replace with "Kako znamo" |
| Voda (`voda.html`, `site/voda/official.ts`) | 9 x `stvarni podaci` / `procjena` / `uživo` | replace with "Kako znamo". Exception, my call: "nekontrolisani podaci" and "procjena sa satelita, bez mjerenja na terenu" are safety-relevant for swimming, they stay as one plain sentence next to the number they qualify, not a chip |
| Poslovna (`site/poslovna/spotview.ts`, `tool.ts`) | `stvarni podaci` / `procjena` / `demo` per row | drop `stvarni podaci` and `procjena` chips; KEEP one visible "demo" marker where the validation gate says demo (the nav already carries a demo tag), because a demo result must not read like a finding |
| Moja parcela | `mp-chip`, `mp-src`, captions | one link per step (see audit table) |
Note: this supersedes the CLAUDE.md habit "label every value as stvarni podaci / procjena / demo". The lead should update CLAUDE.md section 1 after the owner confirms; honesty is kept in the link and in the demo marker.

## Copy deck (Bosnian, ijekavica, no em dashes)

Verdict (band word from `scoreBand`; `{k}` = kultura, `{limit}` = main-risk noun):
- `{K} ovdje: {band}. Najveće ograničenje je {limit}.`
- No limit: `{K} ovdje: {band}. Nema izraženog ograničenja.`
- Outside zones: `Ovdje nije pogodno za {k}: {razlog}.`
Main-risk lines:
- frost: `Kasni mraz poslije {15. aprila} pogađa ovo mjesto u oko {N} % godina, a tada je cvijet osjetljiv. U proljeće pratite prognozu.`
- chill: `Zime ovdje daju oko {N} hladnih jedinica, a {k} traži bar {M}.`
- water: `Voda je ograničenje ovdje. Pratite savjet za zalijevanje u Mojoj parceli.`
- soil: `Kiselost tla je izvan idealnog raspona za {k}. Prije sadnje je izmjerite uzorkom.`
- slope: `Teren je strmiji nego što je idealno za {k}. Provjerite pristup i nagib na licu mjesta.`
- elevation: `Nadmorska visina je izvan idealne za {k}. Provjerite lokalne uslove prije sadnje.`
- aspect: `Eksponicija nije idealna za {k}. Provjerite sunce i vjetar na terenu.`
- none: `Nema izraženog rizika za ovu kulturu ovdje.`
Watch line (only if sourced): `Od {15. aprila} pazite na mraz.` / `Od {marta} pazite na krastavost lista.` (use `Plamenjača`, `Pepelnica` per crop)
Week block heading `Ova sedmica ovdje`; lines:
- `Suhi dani za rad: {Pon, Uto, Čet}.` / `Nema suhih dana za rad u narednih 7 dana.`
- `Mraz moguć u noći sa {srijede na četvrtak}.` / `Bez mraza i vrućine u narednih 7 dana.`
- `Zalijte {sutra}, oko {N} mm.` / `Zalijevanje nije potrebno ove sedmice.`
- loading `Učitavamo prognozu.` failure `Prognoza trenutno nije dostupna.`
Buttons and links: `Sačuvaj kao moju parcelu`, `Zašto ova ocjena`, `Sorte za ovo područje`, `Kako znamo`, `Cijeli način računanja`.
Rules for all copy: sentences under 20 words, no negation tricks ("nije X, nego Y"), no em dashes, no "AI", never "će" for a forecast.

## "Treba izvor" gaps (left out of the UI until sourced)
1. Planting window per crop (month range for putting trees or vines in the ground) for the 7 older crops and the 7 newer.
2. Care calendar: pruning, fertilising, harvest windows, bud-break dates (only variety-level bloom classes exist).
3. What to do on a frost night (protection actions): `ENSEMBLE_FROST_C` source is FAO 2005, original not read.
4. Soil temperature or moisture limits for field work or planting (soil series exist in the feed, thresholds do not).
5. Irrigation for the 7 newer crops (no Kc values), "uskoro" stays.
6. Montenegrin verification of the 7 newer crops, owner rule, work of `crops-check`.
7. Work-day thresholds (rain 2 mm, tmax `HEAT_C`) are project choices, shown as privremeno behind "Kako znamo".

## Constraints
- Maths in `web/src/analysis`, text in `web/src/explain`, UI renders only. Bosnian ijekavica, Latin, no em dashes.
- Look follows the approved v2 Moja parcela look for any new panel; the popup look itself needs a screen approval (plan gate).
- Free keyless APIs only, browser calls, no keys. Forecast cached 1 h, no extra request when the same spot is clicked again.

## Approaches
1. **Advice composed in `explain/advice.ts` from existing records (CHOSEN, my call).** New pure module, tested, reuses feed and parcelday. Smallest change; planting stays honest-empty.
2. Move advice to a Claude API + RAG call now: no sourced corpus yet, high risk of invented dates. Later, behind the same interface.
3. Hand-write a crop-by-region advice table in config: fast, but it is exactly the unsourced content the owner's rules forbid.

## Left to the builder
Exact popup spacing and fold animation (within the approved screens), the `FACTORS` key to `RiskKind` map (read `web/src/explain/templates.ts`), fixtures, and the cache key for the per-spot feed.
