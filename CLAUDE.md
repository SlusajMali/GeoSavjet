# GeoSavjet

## 1. Project brief
- Goal: GIS decision-support web app for Montenegro. Answers "where" questions with real
  geographic data, a transparent weighted model, and an explanation that states confidence
  and what it cannot see. A human makes the final decision. Full project, built segment by
  segment (no longer a demo-only build).
- Context: For non-technical users. Long-term focus is Montenegrin agriculture, so the
  raster segment comes first. Two segments:
  1. Raster (first): crop suitability and plant health (NDVI). Crop profiles:
     vinova loza, maslina, and fruit trees split by region: north = jabuka, šljiva, kruška,
     dunja; south (coast) = breskva. Each profile has its own weights.
  2. Vector (second): business location for managers and businesspeople. Kept small, for a
     class project, can be extended later. Business types: kafić, restoran, apoteka, market,
     dostavna baza, škola. H3 hexagon grid, demand minus competitors, top 3 with breakdown.
  Data: OSM (Geofabrik), geoBoundaries, WorldPop/GHSL, MONSTAT, Copernicus DEM 30 m,
  ESA WorldCover 10 m, Sentinel-2 NDVI via Google Earth Engine (account and project created).
  Existing files: me.json (country outline, simplified), me_shp.zip (world borders,
  Montenegro = me.*). Both are mask/outline only, not analysis layers.
- Constraints:
  - This file and all code are in English. All user-facing app text is Bosnian, Latin
    script, ijekavica.
  - Every reply to the user starts with "Vasilije" (the user tracks this).
  - Be honest: label data as stvarni podaci / procjena / demo. Never call a fixed formula
    or template "AI".
  - Use free options only (free tiers): Supabase, FastAPI, Google Earth Engine (unpaid use).
  - External APIs are welcome wherever they improve a tool (user, 2026-11-02: "from now on APIs can be used"; he also wants to apply what he learns at school). Prefer free keyless APIs called from the browser (Overpass, Photon/Nominatim, Valhalla/OSRM, PVGIS, Open-Meteo, OpenFreeMap, EOX); APIs that need a key go through a server-side proxy, with a graceful empty state until the key exists.
  - No API keys in the frontend, ever. Keys live in .env, never committed.
  - Raw downloads stay out of Git and out of OneDrive (C:\geosavjet-data).
  - Design (must NOT look like a typical AI-generated site or dashboard):
    - Direction (updated by user): blue, green and black palette, no grey boxes. Space
      theme at the top: a satellite circling a planet, zooming onto Earth, drawn BEHIND the
      page; the interactive interface sits in FRONT of it. Map colour ramps calm, readable,
      colour-blind safe.
    - Colours, typography and layout are rough: Figma designs, the taste skill and
      frontend-design will fine-tune them. The user approves the look before code.
    - Avoid generic AI-dashboard habits: neon, glow, emoji icons, every section in a
      rounded card, rainbow charts with legends, template-looking layouts.
    - NEVER in the new section worlds (user, 2026-10-31): harsh gradients, lucide icons, pure
      white backgrounds, rainbow colouring, drop shadows on everything, three feature cards in a
      row, emojis, liquid glass / glass panels, em dashes, Inter / Geist / Space Grotesk fonts,
      colour stripes, fake testimonials, bento grids, terminal windows, "it's not X, it's Y" and
      other short negation sentences, checkmark bullets, pricing tiers, soft corner radius,
      purple and black, skeleton loaders, radial orbs, dot grids, sparkle icons, animated arrows,
      hover animations on everything, neon, basic pastel. Text must contrast strongly with its
      background. Copy: relaxed, medium-long sentences with commas, concise overall, Vasilije's voice.
    - Per-section worlds: take COLOURS from his palette images, take the hero LAYOUT from his layout
      images, then compare with the "_example" images and aim for their look. Previews live in
      design/previews (static HTML). GEO is the cute satellite from "GEO_rag.jpg"
      (design/geo-character/geo-sat.svg): section-coloured wings, eyes follow the pointer, wings
      open and it smiles on hover, signal arcs on click.
    - Animations are wanted and should feel polished: smooth scroll between full-screen
      sections, the cloud-curtain search transition (see user flow), map zoom. Keep each
      one purposeful; performance on a normal laptop matters.
    - Older note (superseded): printed-map / almanac / earth-palette direction. Kept only as
      inspiration for map styling.
  - User flow (raster segment): one long page, centred, full-width sections, no "Next"
    buttons, smooth animated scroll between sections, back arrow to change a choice.
    1. Welcome (space animation). 2. Crop grid, 2 boxes wide, photo + Bosnian name each
    (vinova loza, maslina, jabuka, šljiva, kruška, dunja, breskva, "uskoro" placeholder).
    3. Municipality (map or list of the 23). 4. Choice: "Imam svoju parcelu" or
    "Pronađi mi najbolja područja". 5. Search transition: clouds close from left and right
    like theatre curtains, small planet in the middle fills to show progress. 6. Result: map
    of Montenegro zooms to the municipality and highlights suitable areas; click an area for
    a popup (factor breakdown, confidence, what the satellite cannot see). One result = no
    "next". No result = say so honestly and suggest the nearest municipality that could work.
  - Land ownership: do NOT build owner lookup or buyer/seller matching. Montenegrin law
    protects personal data. At most a plain link to the cadastre (Uprava za nekretnine).
  - The "find best areas" step is the weighted map plus template explanations, NOT AI. The
    Claude API + RAG layer plugs into the same place later.

## 2. Tech stack, commands, folders
- Preprocessing: Python 3.13 (fallback to 3.12 if GeoPandas/Rasterio fail), GeoPandas,
  Rasterio. Node 24, Git 2.56.
- Web: Vite + plain TypeScript, MapLibre GL JS. v1 runs the analysis in the browser on
  prepared files (static site).
- Backend (planned from the start, built later): FastAPI + Supabase/PostGIS (free tiers).
  Later: logins, saved parcels, Claude API + RAG over Montenegrin agricultural documents
  (AI must never invent products or doses, only quote sources).
- Grids: raster analysis ~100 m cells; H3 resolution 8 (res 9 when zoomed to a municipality).
- Folders: data-prep/ (Python: config/, scripts/), web/ (src/analysis, src/explain,
  src/agent, src/map, src/ui, public/data), design/. Raw data in C:\geosavjet-data.
- All analysis maths in ONE module (web/src/analysis) so it can move to FastAPI later.
  Explanations behind ONE interface (web/src/explain) so templates can be swapped for a
  Claude API + RAG call. Crop weights in one config file an agronomist can edit
  ("privremene težine, čeka potvrdu agronoma").
- Commands: Python is C:/geosavjet-venv/Scripts/python.exe (use forward slashes in the Bash
  tool). Raster export: python data-prep/scripts/02_export_raster.py [terrain|landcover|
  ndvi_2026|ndvi_2025]. Vector download: data-prep/scripts/01_download_vector.py. Web: prototype v0
  in web/ (cd web; npm run dev / npm test / npm run build; dev server 127.0.0.1:5173).
- Gotchas: the project now lives at C:\Users\Korisnik\Desktop\gis-app (local, NOT synced; the
  user turned off OneDrive Desktop backup on 2026-10-29 after OneDrive deleted freshly written
  build files). Never put project files back inside OneDrive. Start Claude from this folder.
  Windows with PowerShell; distance is straight-line in v1 and must be labelled
  "vazdušna udaljenost, ne po putu".

## 3. Current task
- Task: raster segment. Finish data prep (NDVI export), then crop-suitability processing
  (brainstorm and written design first, wait for approval).
- Done when: terrain, landcover and both NDVI layers verified; crop weights config agreed
  with the user; suitability grid and top zones per crop computed and checked on a plain map.

## 4. Status and next steps
- STATUS 2026-11-19 (morning): handoff tasks done and committed on feature/v2 (not pushed): agri rebuild on
  ERA5-Land 1991-2020 + frost/chill/soil (vine AUC 0.820, CIs overlap old), variety section "Sorte" in the popup,
  late-frost cap 50 for bloom-sensitive crops, 7 ECOCROP crops hidden as "uskoro" (too permissive; data in
  C:\geosavjet-data\derived\suitability-uskoro-2026-11-19), unpushed history rewritten (.git 338 MB); Poslovna
  presence model (kafić/restoran/market procjena by bootstrap gate, pošta/škola/apoteka demo); Moja parcela (NDVI +
  frost/heat alerts); Voda "Jezera i rijeke" (ZHMS 2025); nav slide 640 ms; contrast and privacy fixes; review
  2026-11-19 fixed. Open: his browser check and the decisions in docs/morning-review.md, push + deploy when he says.
- STATUS 2026-11-18 (session reset): resume from `.omc/handoffs/2026-11-18-resume.md` (four unfinished agents with
  uncommitted files: agri data, retail model, Poslovna fixes, parcel monitor; next-task list; heartbeat and HTTPS
  preview restart commands). Done today: nav slide-up + blur band + neon demo badge, sharper planet over Europe,
  Solar seamless layout + /pvgis guard, Voda v2 "Može li se na kupanje?" (nearest beach, sea temp/waves, flood zones),
  GEO flash-lite first + Wikipedia lookup + 8 review fixes + confident agri/solar tone, data hash only on build,
  prettier choice screen. Review list for Vasilije: docs/morning-review.md. Pencil design pass runs in a second session.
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

## 5. Working rules
- Before writing any code, suggest the best approach first and wait for approval.
- Autonomy: inside an approved task, work on your own and do not ask permission for basic,
  routine steps. ALWAYS get approval before: changing the database, heavy modifications of
  code or functionality, or deleting anything significant. Check before overwriting.
- Explain simply, in plain words, no jargon. One sentence on what each new tool is and why
  we need it.
- Auto-update: at the end of every session, and when the user says "wrap up", update
  section 4 with what was done, what is in progress, and what is next. Update "Done when"
  if the task changes. Show the changes made to this file.
- Never delete, overwrite or `rm -rf` anything without telling the user first, including
  regenerable build outputs and cleanup before a rebuild. List what will go and wait for an
  OK. (2026-10-29: an unannounced `rm -rf` of old outputs made OneDrive prompt the user, who
  moved the project.)
- Fixed order: UI code starts only after the user has approved the Figma screens. A general
  "continue" does not waive this. Stop at every gate and ask once.
- Use the full toolset on UI work: Figma MCP, design-taste-frontend, frontend-design,
  impeccable (run the skill, not only the hook), emil-design-eng and animate for motion.
- Execution is Subagent-driven from 2026-10-29: a fresh implementer and a fresh reviewer per
  task, then one whole-branch review.
- Skills are mandatory when the work matches, and the task report names which were used (the
  reviewer sends the task back without that line): UI look = design-taste-frontend + impeccable +
  frontend-design; type/spacing polish = emil-design-eng, apple-design; motion = animate +
  animation-performance (+ animation-vocabulary, find-animation-opportunities, improve-animations
  for audits); Figma = figma-use, figma-generate-library, figma-generate-design, figma-use-motion,
  figma-design-to-code, figma-implement-motion; stress test = break-ui; map colours/legends =
  dataviz; finish = impeccable audit + polish. User, 2026-10-29: "have you use them all when its
  needed because thats why i imported them initialy."
- Git (2026-10-29, the user allowed it): commit on `feature/v2`, one commit per finished
  task, so there is always a backup. Never work on `master`, never push. Committing is
  free; deleting files and changing data or the database still need the user's OK first.
- Autonomy (2026-10-30, the user): technical work (data, code, build, tests) runs without
  check-ins; ONLY the design look needs his approval (Figma screens, Gate 2). Come back to him
  for design and for technical decisions that change what he sees. Every tool and skill above
  stays mandatory. Batch open questions into one list instead of asking one by one.
- Limited free tools (Figma MCP: 20 calls per month on a View seat): the controller owns the
  budget. No agent calls Figma unless the controller says so; calls are few, large and batched;
  read-only calls (screenshots, variable reads) count too; every call is logged in
  `design/figma.md`. When the budget is gone, stop and wait for the user to connect another
  account (2026-10-30: the user will do that; nothing Figma-related runs until he says so).
  Check a new account's seat with `whoami` (free) before spending anything.

## Skills
- Superpowers: use by default for every real task. Brainstorm and plan with me before
  writing any code, and wait for my approval of the plan.
- Skill Creator: only when I ask to create, edit, or test a skill.
- Caveman: short, token-saving replies for routine work. When I ask a question, want an
  explanation, or say "explain", switch to normal full sentences. Code, commands, and
  file paths are always written normally and in full.
- LLM Council: only when I say "council this" or when we face a major decision with real
  trade-offs (architecture, tech choices). Never for small or routine questions.
- Impeccable: catches typical AI design habits. Run it as a checker on every page.
- Taste skill: sets the overall visual direction before building.
- frontend-design plugin: use with the taste skill when building UI so it does not look
  like a default template.
- Emil Kowalski's skills: keep animations few and calm.
- Figma MCP: design the key screens before any code, so the user approves the look first.
- Playwright MCP: screenshots of the real site on phone and desktop, compared against the
  Figma designs.

