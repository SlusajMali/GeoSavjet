# Review list for Vasilije (updated 2026-11-26 09:15)

Things to decide, check or answer. Updated by the heartbeat as agents finish.

## New on 2026-11-26: advice, glass look, wave 2 (preview https://127.0.0.1:8788, not pushed, not deployed)
Click through:
1. Pametna poljoprivreda, vinova loza, Podgorica: click a green zone. The popup gives the verdict, the main risk, "Ova sedmica ovdje", then "Sačuvaj kao moju parcelu". The grade sits under "Zašto ova ocjena", and sources sit behind "Kako znamo".
2. The same for a newer crop (smokva or nar) on the coast.
3. "Sačuvaj kao moju parcelu", then the green "Moja parcela" tab in the header. Click "Označi granice" and tap 4 corners, then save. Danas shows the zones inside the outline (amber weaker, sand average, teal stronger). Sezona shows the 12-month green line against last year.
4. Glass look on the header, crop tiles, Poslovna, Solarni and Voda. Colours, photos and Ekološka are unchanged, and the crop blur stays until hover.
5. Phone width (390): the popup is a bottom sheet, the outline editor has a one-row bar, and the nav shows the Moja parcela tab.

Decide:
1. Replace the CLAUDE.md honesty rule "label every value stvarni podaci / procjena / demo" with "one Kako znamo link per panel, demo marks stay". This is the wording you asked for on 2026-11-26, and the plan needs your yes before the rule file changes.
2. Zone thresholds (privremeno): a side of the parcel is named only when it covers at least 5 % of the squares and at least 6 squares. On small parcels the zones will often read "ujednačena".
3. Remove the orphan files `overview/kajsija.bin.gz` and `overview/lijeska.bin.gz` (hidden crops, about the data folder)? Say yes or no.

Known limits: the header blur does not render in Chrome because of the page slide, so it uses an almost solid fill. The phone "Meni" dropdown was not built. The parcel name field from the approved screen is still missing.

## Decide
1. GEO model order: keep `gemini-3.6-flash` first (better answers, often 503 "high demand", falls back after 10 s) or `gemini-3.5-flash-lite` first (about 1 s every time). Setting: `GEMINI_MODELS` in Cloudflare Pages.
2. Push to GitHub when ready. The daily water-level job (`.github/workflows/hydro-refresh.yml`, 04:23 UTC) only runs after a push.
3. Solar: the 2024 prosumer (net metering up to 16 kW) rule is left out because no official source was opened. If you have the law or REGAGEN link, send it.
4. Solar: euro savings stay demo until a checked EPCG household tariff exists. If you have the current tariff page, send it.
5. DONE: `benchmarks.json` deleted (e732fbb).
8. Delete `web/src/site/solarni/layout.ts`? Unused after the solar layout rework. Say yes or no.
7. Daily water-level job: with manual wrangler deploys its daily commit only reaches the live site at your next deploy, and a bot pushing to main makes your own pushes fail until you pull. Options: (a) connect Cloudflare Pages to GitHub so every commit deploys itself, (b) the job opens a pull request instead of pushing, (c) keep it as is. Recommended: (a) at deploy time.
6. Poslovna result (validation, top-20 % hit rate vs residents-only baseline): pošta 49.5 vs 47.4 and škola 26.1 vs 21.0 beat it (shown as procjena); apoteka 44.6 vs 69.5, market, restoran, kafić lose (shown as demo). Accept this, or do you want apoteka to show the plain resident count instead of the model?
9. README note "O izradi" (draft in `docs/readme-claude-note-draft.md`): confirm the sentence "autor ih je pregledao i provjerio" is true before it goes public.
10. Header accessibility: the hidden (slid-up) header is still read by screen readers, and the scroll threshold is 3 px. The header is frozen (you approved it), so say if you want either changed.

## Check in a real browser (`cd web; npm run dev`, or HTTPS: `npm run build` then `npx wrangler pages dev dist --local-protocol=https`)
1. Landing: dark fade behind the header items. Hides scrolling text, should not look like a grey bar over the planet.
2. Nav: small orange "demo" tags on Poslovna and Voda, also at phone width.
3. Voda: the two questions (kupalište, vodostaj), satellite demo toggle, phone width, dots at country zoom. Water levels now from 2026-11-18.
4. Solar: "Moj krov" vs "Elektrana na zemlji" switch, tariff field, phone layout. Live PVGIS only works after deploy (locally you see the nearest stored place, labelled).
5. Data cache: second visit, DevTools Network, `/data/*` shows "(disk cache)".
6. GEO: ask the same question twice; the second answer says "odgovor iz arhive".

## Needs you later
0. Before launch: set the Cloudflare Pages secret `GEO_IP_SALT` (a value is already in your local `web/.dev.vars`), and check the Wikimedia API terms linked in `web/functions/README.md`; add a real contact e-mail to GEO's User-Agent once the site has one.
1. Cloudflare login for `wrangler d1 create` at deploy. Steps in `web/functions/README.md`.
2. Pencil design pass (segment pages, parcel-choice page) in a fresh session. Pencil MCP is connected.

## Known problems
- Live ZHMS levels fail on Cloudflare (broken certificate chain at ZHMS); the daily GitHub job is the workaround.
- Build is red (tsc in location.ts, 2 agri data tests) until the four unfinished agents below commit.
- Other lakes and rivers: no water-quality data is published more often than yearly, so nothing to scrape; plan is to show the 2025 lab values labelled with the year.

## Done 2026-11-20 night
- Header slides from the first scroll pixel, 450 ms (aabf5a2). You approved it, it is frozen.
- Hover blur restored (29b0db4). Hover photo no longer fades out and in between neighbouring buttons, 180 ms leave delay (9db02a0). Please test on a real screen.
- 14 crops selectable, grid stays 4 columns on desktop (be4b42f, 4ee5678); data in 0b569c8, 07363ce.
- Trešnja gets no zones in Žabljak, Šavnik, Plužine (564e298). Mandarina gets none in Cetinje (5eb383e).
- Grape variety research: white (d0cd8a6), dark (18f4ef7). Varieties show in the "Sorte" popup (79e2a05) and replace the old vineyard-survey list for vinova loza.
- Copy fixes (ff48e77, 9692aad). Flaky test timeouts raised (e041584).

## Done 2026-11-18 (check in the browser)
- Header slides up on scroll, blur band under it, neon orange demo tag.
- Planet sharp over Europe and the Mediterranean.
- Solar: seamless layout, map dominant, no second GEO box.
- Voda: "Može li se na kupanje?" with nearest beach, sea temperature and waves, flood-zone toggle; river levels off the page.
- GEO: flash-lite first, Wikipedia lookup labelled "izvor s weba", confident tone for agri and solar.
- Choice screen "Imam svoju parcelu / Pronađi mi najbolja područja" restyled.

## Done 2026-11-18 evening
- Agri data rebuild (c0e25ac, e93fbdb, edc015d): 1991-2020 climate, frost, chill, soil. Validation AUC old to new: vine 0.784 to 0.820 (95 % CI 0.779-0.858), olive 0.885 to 0.871 (slightly worse), north fruit 0.868 to 0.869, south fruit 0.710 to 0.715 (weakest, treat as procjena). Most of the gain comes from the newer climate normals, not from soil/frost/chill.
- Moja parcela (3730557, f2d50e4): NDVI 12 months + 7-day frost/heat alert.
- Voda text no longer clipped (0a3b9ea); header slide-up 640 ms (774dd60). Check both in the browser.

- Moja parcela finished with stress test (58c4776, 9892fb1). Voda: "Jezera i rijeke" with ZHMS 2025 yearly lab values (b4903b3, 6eb460e), phone overflow fixed (2c46958). Privacy page lists every outside service (1f7e9fa). Nav fits at 320 px (11f4acc). Contrast: landing "Kako radi" on phone and Ekološka slide 2 note (0596a30).
- Poslovna: pharmacy completeness now per opština (6b623bd); ranking off in Berane, Tuzi, Zeta. New kafić/restoran/market model (b37225e) beats residents, buildings and E2SFCA baselines (kafić 66.9 % vs 57.4 %), pending a leakage check before it is shown as procjena.
- Decide: new crops (trešnja, kajsija, orah, lijeska, smokva, nar, mandarina) only have global FAO ECOCROP ranges, labelled "nije validirano u CG". OK to show them?
- Poslovna final (4adab13): procjena only when the 95 % bootstrap interval of the gain over the residents baseline is above 0. kafić 67.2 vs 58.1 %, restoran 56.5 vs 43.4 %, market 65.1 vs 48.2 % are procjena; pošta, škola and apoteka are demo (gain within noise). Whole-country view (no opština chosen) is demo for all types. The score means "slično mjestima gdje ovakvi lokali već rade", not profit.
- DONE 2026-11-19 10:30: D1 `geosavjet-geo` created + schema (5edb5a0); you still add the GEO_DB binding and the GEO_IP_SALT secret in the Pages dashboard. Način računanja rewritten in plain words (310c68b). GEO launcher no longer covers map credits (3eedcd0). Voda overlap not reproduced at 9 sizes: send a screenshot.
- DONE 2026-11-19 14:00: Voda seam solid night (591a1e2) + palette v5b teal (53ea182, 7cd7a92); Solarni + Poslovna v5 layout (72d2516) and range media queries for browser zoom (1d5005b); colourful photos for nar, smokva, lijeska, orah with all 17 Commons credits on uslovi.html#fotografije (232b3cf, 4d309cd); D1 binding + GEO_IP_SALT set by you in the dashboard (live after the next deploy). Pencil pass finished: Izbor, Kultura, Opština stay as they were. Check in the preview, then say "deploy".
- Data issue (solar): the top Podgorica site is near Grbavci, which belongs to Zeta since 2022, but the solar data puts it in Podgorica. Check which opština borders the solar build uses.
- DONE 2026-11-19 09:00: final review fixes (a0a5589 parcel reads stop on back arrow, a0dbf52 agri texts, e271fb1 Poslovna 22/24 opštine + per-type seeds). All agents idle. Check in the preview: Poslovna in Podgorica says "22 opštine".
- DONE 2026-11-19 08:40 (95148c9, 7d17415, 3107013): new crops shown as "uskoro" (data moved to C:\geosavjet-data\derived\suitability-uskoro-2026-11-19, not deleted); frost cap cut 407 ha of breskva to 50 (Kolašin 346, Danilovgrad 61), AUC unchanged (voće jug 0.715); .git 594 to 338 MB, crop data 357 to 149 MB. Check in the browser: a breskva zone in Kolašin shows the cap line in its popup.
- DECIDED 2026-11-19 03:58: 7 ECOCROP crops hidden ("uskoro") because they rate half the country as good; late-frost cap 50 for bloom-sensitive crops (not šljiva); the 211 MB of new-crop data removed from unpushed git history.
- (superseded) Decide (crop weights): breskva scores 73-84 in 86 Morača-valley zones in Kolašin although late frost after 1 April hits there in 57 % of years (late frost weight 0.07, no cap). Recommended: a hard cap (e.g. max 50) when late frost hits a bloom-sensitive crop in at least half the years. Evidence per crop will be in docs/reports/validation-2026-11.md "otvoreno pitanje". Yes / no / other threshold?
- FAO ECOCROP licence: free for non-commercial use with acknowledgement; commercial use needs FAO permission. Fine for the class project; matters only if GeoSavjet ever earns money.
- Variety section "Sorte" in the zone popup (14c55a9): only Gala and Golden Delicious have a sourced chill value, so other varieties show "zabilježeno u CG" only.
- Note: the optional Claude provider for GEO (GEO_PROVIDER=anthropic) is not in the privacy page; add a line if you ever switch it on.

## In progress (paused at the usage limit, resume after reset)
- Agriculture data (soil, frost, chill, 1991-2020 climate, rebuild, re-validation)
- Retail model for kafić, restoran, market (footfall, streets, tourism)
- Poslovna review fixes
- "Moja parcela": NDVI history and frost/heat alerts
