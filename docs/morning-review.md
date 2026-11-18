# Review list for Vasilije (updated 2026-11-18 12:00)

Things to decide, check or answer. Updated by the heartbeat as agents finish.

## Decide
1. GEO model order: keep `gemini-3.6-flash` first (better answers, often 503 "high demand", falls back after 10 s) or `gemini-3.5-flash-lite` first (about 1 s every time). Setting: `GEMINI_MODELS` in Cloudflare Pages.
2. Push to GitHub when ready. The daily water-level job (`.github/workflows/hydro-refresh.yml`, 04:23 UTC) only runs after a push.
3. Solar: the 2024 prosumer (net metering up to 16 kW) rule is left out because no official source was opened. If you have the law or REGAGEN link, send it.
4. Solar: euro savings stay demo until a checked EPCG household tariff exists. If you have the current tariff page, send it.
5. DONE: `benchmarks.json` deleted (e732fbb).
8. Delete `web/src/site/solarni/layout.ts`? Unused after the solar layout rework. Say yes or no.
7. Daily water-level job: with manual wrangler deploys its daily commit only reaches the live site at your next deploy, and a bot pushing to main makes your own pushes fail until you pull. Options: (a) connect Cloudflare Pages to GitHub so every commit deploys itself, (b) the job opens a pull request instead of pushing, (c) keep it as is. Recommended: (a) at deploy time.
6. Poslovna result (validation, top-20 % hit rate vs residents-only baseline): pošta 49.5 vs 47.4 and škola 26.1 vs 21.0 beat it (shown as procjena); apoteka 44.6 vs 69.5, market, restoran, kafić lose (shown as demo). Accept this, or do you want apoteka to show the plain resident count instead of the model?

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

## Done 2026-11-18 (check in the browser)
- Header slides up on scroll, blur band under it, neon orange demo tag.
- Planet sharp over Europe and the Mediterranean.
- Solar: seamless layout, map dominant, no second GEO box.
- Voda: "Može li se na kupanje?" with nearest beach, sea temperature and waves, flood-zone toggle; river levels off the page.
- GEO: flash-lite first, Wikipedia lookup labelled "izvor s weba", confident tone for agri and solar.
- Choice screen "Imam svoju parcelu / Pronađi mi najbolja područja" restyled.

## In progress (paused at the usage limit, resume after reset)
- Agriculture data (soil, frost, chill, 1991-2020 climate, rebuild, re-validation)
- Retail model for kafić, restoran, market (footfall, streets, tourism)
- Poslovna review fixes
- "Moja parcela": NDVI history and frost/heat alerts
