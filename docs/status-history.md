# Status history (moved from CLAUDE.md section 4 on 2026-11-19)

Older STATUS entries and the original plan, kept for reference. The current status lives in CLAUDE.md section 4.

- STATUS 2026-11-11 (late): multi-agent site review + semgrep fixes committed (c521038, bca1437, 7edb958, a397081, ddae7d2): security hardening, 1 ha empty-state rule, Voda rebuilt on 25 OSM opštine, solar accuracy 10 + 60 points, OSM border credits, licences, his Ekološka edits, vinova loza "cijela Crna Gora", GEO on gemini-3.5-flash. Contact stays notsetyet@example.com (demo). 401 vitest + 229 pytest pass, build ok. Local `main` (112df34) is behind feature/v2. Next: he moves main, pushes to origin (SlusajMali/GeoSavjet), deploys per design/deploy-guide.md Part 2. Desktop vp*.log files still wait for his OK to delete.
- STATUS 2026-11-11: round 8 playtest fixes committed (2d1aa1f, 1c0b9ca, 546195c): Pošta replaces Dostavna baza, crop zones split into 400 m blocks (max 16 ha) and suitability rebuilt, no raw HTML before CSS (web/scripts/boot-html.ts) + GEO loader, all titles GeoSavjet, GEO answers in `npm run dev` (web/scripts/dev-functions.ts reads web/.dev.vars), GEO launcher top right on the landing / bottom left on segments, "Način računanja" per segment (racun.html?s=<segment>), eKatastar link, Voda strip spacing. Gemini 2.5 Flash is closed to this key (404), GEO stays on gemini-3.5-flash-lite until he picks. 400 vitest + 227 pytest pass, build ok. Open: his real-browser check, Desktop logs vp4175/4176/4191.log (old vite preview errors) waiting for his OK to delete, Ekološka slide 2 still says 23 opštine / 1,39 mil. ćelija od 1 ha.
- STATUS 2026-11-10: round 7 done and committed (feature/v2, last f1f5880): Poslovna rebuilt (Huff, truck rules, 4 km schools, census 2023 + GHSL, 25 opštine, leave-one-out validation), real water data (Morsko dobro, ZHMS lab 2025 + live, Open-Meteo Marine, uz saglasnost), validation report docs/reports/validation-2026-11.md (vineyards AUC 0.81, solar MAE 3.9 %), racun.html formula page, GEO method answers, 404 roaming GEO, new favicon, impeccable audit + polish on all pages. 377 tests pass, build ok. Open owner decisions listed in design/todo-round3.md "Round 7 audit open items". Then: real-browser check, deploy per design/deploy-guide.md.
- STATUS 2026-11-09: site feature-complete for launch: GEO chat with Gemini on Cloudflare (untested without key), GEO buddy, deploy prep (data in git, README, DATA.md, deploy guide). Next: key test locally, real-browser tuning, licence checks, deploy per design/deploy-guide.md. Details: "Round 5" in design/todo-round3.md.
- STATUS 2026-11-08: round 4 of Vasilije's playtest mostly done and committed (footer, Poslovna layered layout, satellite defaults, best places on the agri result, crop photos and hover, Unbounded wordmark, 404 source fix, suitability-v2 removed). GEO rebuild for Gemini on Cloudflare is in progress. Deploy decision (LLM council, design/council/): wrangler direct upload + data committed once. Resume from "Round 4" in design/todo-round3.md.
- STATUS 2026-11-05: launch hygiene done (404, favicon, robots, OG tags, privatnost/uslovi/faq pages, contact placeholder notsetyet@example.com, labelled "kontakt još nije postavljen"). Deploy pre-check ok: no dist file over 6.2 MB, so Cloudflare Pages 25 MiB limit is not an issue. opis_projekta_udg.md (phase 1 course description) is in the repo root. Deploy waits for his "site is done". Remaining list in `design/todo-round3.md`.
- STATUS 2026-11-04 (round 3, usage nearly out): all five pages are rebuilt and committed (Poslovna and Solarni in the Layout design 2 composition with real layers and free APIs, Voda with fluid background and 26 monitored bodies, poljoprivreda flow from Figma v3/v4, Ekološka without the planet and with full-width leaves, springy nav pill, satellite fade). Vasilije's playtest list and the launch checklist are in `design/todo-round3.md` (P0: Berane shows no zones, built-up cells score as suitable; then landing button animations, crop-click transition, GEO backend start, Voda palette and blur, Poslovna/Solarni panel sizes, launch hygiene, deploy). Resume from that file after the usage reset.
- STATUS 2026-11-01 (evening, round 8): the site is now ONE multi-page Vite app in web/ (pages: index = Pametna poljoprivreda landing,
  poslovna, solarni, voda, ekoloska, poljoprivreda = old v0 crop flow, still unstyled in the new look). Shared look in web/src/site
  (site.css, shell.ts, starfield.ts), brief for agents in design/site-brief.md. Poslovna, Solarni and Voda are real GIS tools (user picks,
  page computes, MapLibre with no external tiles); Ekološka has a full-window Earth backdrop. All committed on feature/v2, tsc clean,
  148 vitest pass, vite build ok (dist 136 MB, mostly public/data/suitability*). Figma: 8 editable skeleton screens drawn on
  figma.webdesigner2 (see design/figma.md Round 8), about 10 of 20 calls left there. Open: deploy host (Cloudflare Pages or Netlify, gzip
  big JSON, needs Vasilije's OK), restyle poljoprivreda.html, formal impeccable audit + break-ui pass, Voda rust-coloured ink, GEO panel on
  the new site, Solarni top 3 clusters at Ulcinj, real-browser check of scroll feel and fps (only headless verified).
- STATUS 2026-11-01 (day, Gate 2 round 7): Vasilije rejected the round 6 Početna: it had drifted from the approved Figma v3 (Hero A v3,
  Zoom v3, Kako radi v3, Opcije v3). `design/previews/pocetna.html` (source pocetna.tpl.html) is rebuilt to follow them: Nunito + JetBrains
  Mono, palette night #02070A / blue #0297DE / cantaloupe #FC734D, hero "A đe raste najbolje?" with one "Počni" button and NO eyebrow
  (he wants minimal text on showcase screens, no "how do we calculate it" button), no top band on the first screens (wordmark GeoSavjet left,
  "Kako radi" and "Funkcionalnosti" links right), scroll cue bottom right (fog text + bobbing arrow, visible only at the top), "Od orbite do
  opštine." with his text plus data chips, "Kako radi" with a tilted glass panel of crop tiles, his "Odluku donosiš ti" screen with
  "Izaberi kulturu", then the choice screen where the black option band slides down (two rows, as in the Figma top band) over glass crop
  tiles with blurred photos. Kept: WebGL planet, orbiting GEO, green Montenegro ping, Lenis. The satellite now disappears as soon as its
  nearer wing touches the planet edge (it appears as before). Ekološka v4 (`make_drvo.py`): panels are slanted shapes with less padding
  (no plain cards), body text fades in and out together with the heading, GEO moved below the band at the top left. Figma: no new frames;
  the three round 6 Početna frames (4051:2602 to 2604) are outdated. Open: he must view both previews in a real browser.
- STATUS 2026-11-01 (night, Gate 2 round 6): Vasilije added `website prompts/` (ascend.docx, marcus vane.docx): take MOTION and
  presentation language only, not their design. Built as static previews in design/previews (open in a browser, WebGL needs
  internet for three.js and lenis from CDN): `pocetna.html` (Pametna poljoprivreda welcome: scroll-driven WebGL planet from NASA
  Blue/Black Marble embedded as data URIs, GEO satellite orbiting the planet, Montenegro marker, planet zooms onto Europe at the
  end; source pocetna.tpl.html + make_pocetna.py), `ekoloska-drvo.html` (Ekološka v4: dead tree heals over 10 slides with his own
  texts, leaves blown across the screen between slides, plus Marcus Vane style preloader 0-100, letter-by-letter headings,
  marquee on slide 10, Lenis; source make_drvo.py + drvo.js). GEO RAG retrieval upgrade committed (backend, 98 tests,
  recall@5 0.758 to 0.954, false refusals 15% to 2%, threshold provisional). Figma: whoami checked (View seat), about 7 of 20
  calls left; frames for the new previews are drawn only if the budget log in design/figma.md says so. Open: he must open both
  previews in a real browser (headless screenshots cannot show animation), approve or change, then Figma handoff.
- STATUS 2026-10-31 (late, Gate 2 round 5): Vasilije found the Figma v2 screens "looked AI" (see the NEVER list in
  section 1). Redone as static HTML previews in design/previews (no Figma calls; Figma account has ~7 of 20 calls
  left, keep for final handoff): solarni (Sinjajevina photo toned plum/rose, thick heading, solar blocks on the
  real slopes), voda (marquee over dark teal Piva photo, no glass, real Skadar 36-month line), poslovna (Wacaco-like
  shaped panels: title top-left, dark-blue Podgorica map top-right, photo + A/B/C bottom, GEO product bottom-right),
  ekoloska (real scroll story, 10 slides, crossfade + push-in, irrigation cross-section animation). Text of all ten
  Ekološka slides is in design/ekoloska-svijest-tekst.md for his corrections. GEO is now the satellite from
  GEO_rag.jpg (geo-sat.svg). A subagent is upgrading the GEO RAG (hybrid FTS5+vectors, rerank, query rewrite, retrieval
  eval); its files are uncommitted until it reports. NOTE: "people in catchment" for Podgorica centre shows about 990,
  which looks too low for 500 m: check the WorldPop aggregation before showing that number. Waiting for his feedback;
  UI code still waits for Gate 2.
- STATUS 2026-10-31 (end of session, orchestrated by subagents): data/analysis layers for three new nav
  sections are built, tested and committed on `feature/v2`, with NO UI yet (UI waits for Gate 2 approval):
  Poslovna lokacija (web/src/analysis/location.ts, 6 business types, H3 r8/r9), Solarni potencijal
  (PVGIS-calibrated, mean error 3.7% at 10 places, top 3 sites per opština), Monitoring kvaliteta vode (10
  lakes, Sentinel-2 indices 2019-2026, never says safe/unsafe). GEO Savjetnik backend in backend/ (FastAPI +
  Ollama qwen2.5:7b + SQLite RAG, 24 documents, 70 pytest pass, 6-18 s per answer on CPU; Bosnian grammar of
  Qwen is shaky, a multilingual embedding model such as bge-m3 would probably help; run: cd backend, python
  -m uvicorn geo.app:create_app --factory --port 8000). Ekološka svijest: 10 sourced slides in
  design/ekoloska-svijest-content.md. Figma: 19 of 20 calls used on the current account (slides 1, 4, 6, 10 and
  the Poslovna screens drawn); a NEW Figma account is needed for Solarni, Voda, remaining Ekološka slides and
  phone versions (run `whoami` first). Tests: 117 vitest pass, tsc clean. Open: Vasilije must approve Figma v4,
  Poslovna and Ekološka screens; free public host for GEO (see backend/README.md, re-check terms); GEO eval
  failures on some on-topic questions; all weights/thresholds are provisional.
- STATUS 2026-10-31 (Gate 2 round 3): Figma now lives in a NEW account, file key
  `c7sXKuhDvDkeoen0rP1v7H` (14 of 20 monthly MCP calls used, 6 left; log in design/figma.md). Round 3
  screens (v4) are drawn: Opština in three region states with Vasilije's landscape photos, stronger blur
  behind Rezultat/Popup, bigger Popup (map 1376 px, card 560 px), GEO icon + "GEO Savjetnik" panel
  (spec: design/geo-savjetnik.md; the RAG assistant is called GEO, runs on our own host/key, answers only
  from sourced documents, refuses off-topic with "To nema veze s ovom pretragom..."). Motion answers in
  design/motion.md section 13 (satellite 24 px, none on phone, phone popup = full-screen "Zatvori",
  "Počni" = 1 s). Waiting for Vasilije's "approved" on the v4 screens (Gate 2), then the build plan.
  Open: free model provider for GEO's host; agronomy source documents still to find (each needs a
  licence and source); Tuzi/Zeta are not in our 23-opština boundary file.
- STATUS 2026-10-29: raster layers (terrain, landcover, NDVI 2025 + 2026, climate) built and
  verified; climate-aware suitability build done (161 results, 43 MB, 9 known-place checks
  pass). A web prototype v0 exists in web/ (Vite + TS + MapLibre, 35 tests pass). It was built
  BEFORE the Figma step and its look is a placeholder: keep it only as a working reference.
  Next: Figma design phase, user approval, rebuild the UI layer from the designs (the tested
  analysis/data layers stay). Open data decisions: minimum zone size for headline counts and
  the "nearest municipality" fallback; canyon cells in Kolašin scoring as olive (frost pockets).
- Done so far: tools verified; Earth Engine project geo-savjet works (authenticated);
  data plan approved; folders, git init, .gitignore, .env, venv at C:\geosavjet-venv created;
  vector raw data downloaded (OSM, 23 municipality borders, WorldPop) to C:\geosavjet-data\raw;
  raster terrain.tif and landcover.tif exported and verified (100 m grid, EPSG:32634,
  1601x1911 cells); plugins installed (Superpowers, Caveman, Skill Creator, frontend-design);
  user flow and design direction for the raster segment agreed (see section 1).
- In progress: NDVI export (ndvi_2026, ndvi_2025) via data-prep/scripts/02_export_raster.py,
  resumes from tile cache in C:\geosavjet-data\raw\raster\_tiles. Brainstorming crop
  suitability (what the farmer sees in the result is the open question).
- Next steps:
  1. Verify NDVI files (values, gaps, n_clear, last_day).
  2. Finish brainstorming crop suitability, written design, user approval, then plan.
  3. Crop weights config (privremene težine, čeka potvrdu agronoma), suitability grid.
  4. Check layers on a plain map.
  5. Figma designs of key screens, wait for approval.
  6. Build raster web app, then vector segment, then agent panel.
  7. Impeccable audit, fixes.
  8. Backend (FastAPI + Supabase), logins, then RAG.
- Open questions / blockers: Playwright MCP not installed (user said to skip). Crop weights
  need user/agronomist input. Visual companion mockups live in .superpowers/ (gitignored).
