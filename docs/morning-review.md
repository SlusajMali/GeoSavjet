# Review list for Vasilije (updated 2026-11-18 12:00)

Things to decide, check or answer. Updated by the heartbeat as agents finish.

## Decide
1. GEO model order: keep `gemini-3.6-flash` first (better answers, often 503 "high demand", falls back after 10 s) or `gemini-3.5-flash-lite` first (about 1 s every time). Setting: `GEMINI_MODELS` in Cloudflare Pages.
2. Push to GitHub when ready. The daily water-level job (`.github/workflows/hydro-refresh.yml`, 04:23 UTC) only runs after a push.
3. Solar: the 2024 prosumer (net metering up to 16 kW) rule is left out because no official source was opened. If you have the law or REGAGEN link, send it.
4. Solar: euro savings stay demo until a checked EPCG household tariff exists. If you have the current tariff page, send it.

## Check in a real browser (`cd web; npm run dev`, or HTTPS: `npm run build` then `npx wrangler pages dev dist --local-protocol=https`)
1. Landing: dark fade behind the header items. Hides scrolling text, should not look like a grey bar over the planet.
2. Nav: small orange "demo" tags on Poslovna and Voda, also at phone width.
3. Voda: the two questions (kupalište, vodostaj), satellite demo toggle, phone width, dots at country zoom. Water levels now from 2026-11-18.
4. Solar: "Moj krov" vs "Elektrana na zemlji" switch, tariff field, phone layout. Live PVGIS only works after deploy (locally you see the nearest stored place, labelled).
5. Data cache: second visit, DevTools Network, `/data/*` shows "(disk cache)".
6. GEO: ask the same question twice; the second answer says "odgovor iz arhive".

## Needs you later
1. Cloudflare login for `wrangler d1 create` at deploy. Steps in `web/functions/README.md`.
2. Pencil design pass (segment pages, parcel-choice page) in a fresh session. Pencil MCP is connected.

## Known problems
- Live ZHMS levels fail on Cloudflare (broken certificate chain at ZHMS); the daily GitHub job is the workaround.
- Build is red until the Poslovna agent finishes its `tool.ts` changes.
- Variety recommendations: research in progress; only sourced values will be shown.

## In progress
- Agriculture data (soil, frost, chill, 1991-2020 climate, rebuild, re-validation)
- Varieties knowledge base
- Poslovna E2SFCA rebuild
- Solar skills pass
- GEO semantic cache (log-only)
