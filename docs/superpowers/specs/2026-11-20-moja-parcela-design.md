# Moja parcela: parcel monitoring segment (combined design)

Date: 2026-11-20. Status: waiting for owner approval. Module detail lives in four specs, this file decides scope, order and the owner's choices:
- `2026-11-20-parcel-forecast-radar-design.md`
- `2026-11-20-parcel-warnings-irrigation-design.md`
- `2026-11-20-parcel-satellite-design.md`
- `2026-11-20-parcel-diary-report-layout-design.md`

## Intent
The owner's boss asked the team to enrich the product with functions similar to Bifora (bifora.net, a paid Serbian farm platform), using our own tools and free data. The owner sees this as a big step in precision and usefulness. Goal: a farmer picks or draws a parcel inside Pametna poljoprivreda and gets, every day, what is happening on it and what is coming: crop condition from satellite, a farm forecast with rain radar, disease, frost, heat and irrigation warnings, and his own work diary, tied together in a daily report.

## Goals
- Same everyday value as Bifora's software side (no hardware): satellite crop status, agro forecast + radar, early warnings, irrigation advice, work diary, daily report.
- Free sources only, called from the browser, no keys in the frontend.
- Every value labelled stvarni podatak / procjena; limits stated (what the satellite and the model cannot see).

## Non-goals
- Sensors, cameras, pump control, pricing tiers (Bifora's hardware and paid parts).
- Treatment advice: never product names, doses or spray timing instructions. Disease output is "rizik", not "prskajte".
- Logins and server storage (Supabase later).
- Copying Bifora's code, text or design. Only its public feature list was read; its app was not inspected.

## Anti-goals
- A "smart AI" claim for template text.
- Warnings that look certain when they are estimates.
- A dashboard look (cards, bento, glass, skeletons): see CLAUDE.md design rules.

## Approaches considered
1. **3 waves inside Pametna poljoprivreda (CHOSEN by owner).** Wave 1 forecast + warnings + irrigation (works on today's single-point parcel), wave 2 parcel outline + satellite zones, wave 3 diary + daily report. Owner checks each wave in the preview.
2. All four at once: faster on paper, but four agents touching Moja parcela and its layout together, more conflicts, one large review.
3. Separate page parcela.html: cleaner split, but leaves the Pametna poljoprivreda flow.

## Owner decisions (2026-11-20)
- Build order: 3 waves, as above.
- Rain radar: RainViewer, with the mandatory credit "Weather data by RainViewer" and link. Owner accepts its personal/educational-only terms for now; must be dropped or licensed if GeoSavjet becomes commercial. Recorded in DATA.md and the privacy page.
- Parcel outline: the farmer taps 3 to 12 corners on the map (phone-friendly editor). Parcels saved before this stay as points; outline can be added later.
- Open-Meteo (the whole forecast block, and already used by Voda and the parcel frost alert) has the same non-commercial free tier. Same rule as RainViewer: fine for the school/portfolio project, needs the paid plan via a server proxy if GeoSavjet becomes commercial (forecast spec option B).
- Several parcels per browser, each with its own diary; export/import as one JSON file.

## Builder's calls (owner may correct)
- NDVI moves from the single point to the parcel median once an outline exists (fewer requests, steadier numbers). Point parcels keep the point.
- Diary keeps `product` and `amount` as the farmer's own record; the app never suggests either.
- "GEO reads my parcel" (opt-in per question) comes after wave 3, once the template report has been checked.
- Zone maps only for outlined parcels of 0.5 ha or more (20 m bands).
- Wave 1 includes the SavedParcel migration (add `id`, `name`; old point records kept) and the multi-parcel switcher, because diaries and outlines hang on the id.
- Mills table and FAO-56 Kc: the wave 1 agent fetches the original sources first. A rule whose source cannot be read is shipped disabled ("uskoro"), never filled from memory.
- Parcel elevation: Open-Meteo elevation API (Copernicus DEM 90 m) at the parcel point, passed to the forecast and ensemble calls.
- `gdd_base_c` in data-prep/config/crops.json is added only after the forest-cap work on that file is committed.
- 7 newer crops: warnings say "nema pravila za ovu kulturu još", irrigation "uskoro" until Kc values exist.

## Layout (needs owner OK on the look before wave 1 UI code)
Owner decision 2026-11-20: the look is approved on Pencil screens first (Figma only if the owner asks; Figma calls are budgeted and logged in design/figma.md). Analysis code without a look (forecast, warnings, irrigation maths, parcel storage) may start once this design is approved; UI code waits for the screens.
One full-width world below the result map, night background, no cards, thin blue rules, cantaloupe small-caps headings, square corners.
```
Moja parcela · Vinova loza, Podgorica            [Promijeni] [GEO]
DNEVNI IZVJEŠTAJ (text column)              | map of parcel
SATELIT (charts, zones)  | PROGNOZA I RADAR (7-day row, radar)
UPOZORENJA I NAVODNJAVANJE (one line per alert)
DNEVNIK RADOVA  [+ Novi unos]   table: datum | vrsta | šta | količina
```
Phone: one column, sticky text sub-nav "Izvještaj · Satelit · Prognoza · Upozorenja · Dnevnik". In wave 1 only the Prognoza and Upozorenja parts appear; the others arrive with their waves.

## Constraints
- Maths in `web/src/analysis`, text in `web/src/explain` (report behind one interface for a later Claude API + RAG swap).
- Bosnian ijekavica, no em dashes. Ponytail for all code, impeccable + design-taste-frontend + frontend-design for the look, dataviz for charts and legends, animate/emil for any motion.
- Before wave 1 code: check the revised Mills table and FAO-56 Kc values against the original sources (warnings spec caveat).
- Attribution lines for Open-Meteo, RainViewer, Copernicus Sentinel-2 / Planetary Computer; privacy page lists each outside service.

## Effort
Wave 1 about 3 to 4 days of agent work, wave 2 about 3, wave 3 about 2.

## Left to the builder
Exact component split, chart details within the dataviz rules, caching and refresh timing (radar at most every 5 minutes, forecast hourly), test fixtures.

## Owner decisions (2026-11-24)
- Look, round 2 (after the first Pencil screens): background less one-toned, glassy, with a faint star field behind; text sits in panels over it; text animates in as the reader reaches it and out as it leaves. This replaces the "no glass panels" rule for Moja parcela only, at the owner's request.
- Brevity: the whole segment must be usable in the fewest steps, presenting data and findings in about 3 steps.
- Irrigation: add a "Zalio sam" button. One tap records the amount (mm) for that day and the water balance counts it; the wave 3 diary does the same later.
- Look v2 APPROVED by owner 2026-11-24: design/pencil/exports/moja-parcela-v2-desktop.png and -v2-phone.png (commit c01cdc0). Wave-1 UI code may start (steps Danas + Narednih 7 dana).
