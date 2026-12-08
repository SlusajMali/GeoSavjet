# GeoSavjet

## 1. Project brief
- Goal: GIS decision-support web app for Montenegro. Answers "where" questions with real
  geographic data, a transparent FAO/Sys suitability model (limits per crop, worst factor sets the class), and an explanation that states confidence
  and what it cannot see. A human makes the final decision. Full project, built segment by
  segment (no longer a demo-only build).
- Context: For non-technical users. Long-term focus is Montenegrin agriculture, so the
  raster segment comes first. Two segments:
  1. Raster (first): crop suitability and plant health (NDVI). Crop profiles:
     vinova loza, maslina, and fruit trees split by region: north = jabuka, šljiva, kruška,
     dunja; south (coast) = breskva. Each crop has its own limits (14 crops since model v2, 2026-12).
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
  - REAL DATA ONLY (owner, 2026-12-02): every number shown comes from a live source or a cited dataset. Nothing invented, no silent substitute when a source fails (e.g. no nearest-place estimate when PVGIS does not answer): say plainly that the source did not answer and offer "Pokušaj ponovo".
  - Be honest: one "Kako znamo" link per panel holds sources, confidence and what we cannot
    see; no per-value chips or provenance sentences in the body (owner, 2026-11-26). "demo"
    marks stay. Never call a fixed formula or template "AI".
  - FORBIDDEN (owner, 2026-11-26): never change, swap, re-crop or "restore" crop/fruit photos
    (web/public/img/crop_*.jpg). The colourful 19 Nov open-fruit set (b2a72a4) is final.
  - Copy voice (owner, 2026-11-26): sure of our data; gaps said plainly ("ovo ne vidimo");
    history in one plain line without method talk; full day names ("srijeda"); Montenegrin
    words, never Croatian ("vazduh", not "zrak").
  - Use free options only (free tiers): Supabase, FastAPI, Google Earth Engine (unpaid use).
  - External APIs are welcome wherever they improve a tool (user, 2026-11-02: "from now on APIs can be used"; he also wants to apply what he learns at school). Prefer free keyless APIs called from the browser (Overpass, Photon/Nominatim, Valhalla/OSRM, PVGIS, Open-Meteo, OpenFreeMap, EOX); APIs that need a key go through a server-side proxy, with a graceful empty state until the key exists.
  - No API keys in the frontend, ever. Keys live in .env, never committed.
    One exception (owner, 2026-11-26): the MapTiler Satellite key (free non-commercial plan, proxying
    forbidden by MapTiler) sits in the page, restricted to our domains in the MapTiler dashboard;
    read from VITE_MAPTILER_KEY in web/.env (not committed); without it the map falls back to EOX.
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
  - Land ownership (changed by owner, 2026-12-04): the parcel sub-option in Pametna
    poljoprivreda may show cadastral parcels, their owners and shares (public by law in the
    cadastre), with a link to that parcel on emapa.me. Still no buyer/seller matching, no JMBG
    or addresses, no owner search across the country. emapa.me use rests on written permission
    from TELETEH DOO (e-mail 2026-12-03, A. Shekhovtsov): all publicly available information on
    the site may be used, by scraping or by analysing its HTTP requests and calling them from our
    app. They have no public API. They asked to see the project when it is finished.
    Owner (2026-12-04): this permission covers serving the downloaded parcel outlines from our
    own site (web/public/data/parcele); owner data is never stored or served.
  - The "find best areas" step is the class map plus template explanations, NOT AI. The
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
  Claude API + RAG call. Crop limits in one config file an agronomist can edit (data-prep/config/crops.json)
  ("granice su privremene i čekaju potvrdu agronoma").
- Commands: Python is C:/geosavjet-venv/Scripts/python.exe (use forward slashes in the Bash
  tool). Raster export: python data-prep/scripts/02_export_raster.py [terrain|landcover|
  ndvi_2026|ndvi_2025]. Vector download: data-prep/scripts/01_download_vector.py. Web: prototype v0
  in web/ (cd web; npm run dev / npm test / npm run build; dev server 127.0.0.1:5173).
- Gotchas: the project now lives at C:\Users\Korisnik\Desktop\gis-app (local, NOT synced; the
  user turned off OneDrive Desktop backup on 2026-10-29 after OneDrive deleted freshly written
  build files). Never put project files back inside OneDrive. Start Claude from this folder.
  Windows with PowerShell; distance is straight-line in v1. Label it once, briefly: "vazdušnom linijom"
  (owner 2026-12-07: no "ne po putu" double takes).

## 3. Current task
- Task: raster segment. Finish data prep (NDVI export), then crop-suitability processing
  (brainstorm and written design first, wait for approval).
- Done when: terrain, landcover and both NDVI layers verified; crop limits config agreed
  with the user; suitability grid and top zones per crop computed and checked on a plain map.

## 4. Status and next steps
- STATUS 2026-12-08 (noon): DEPLOYED on the owner's word (8aa760b, https://7bcb0e56.geosavjet.pages.dev; production
  geosavjet.pages.dev checked: v2 index, 14 crops, parcels, Moja parcela A, Ekološka credits). v1 backup deleted.
- STATUS 2026-12-08 (late morning): all work committed and PUSHED (feature/v2 and main on GitHub, fast-forward).
  Moja parcela redesign A built (03430dc + review fixes 47401bf; the NDVI map keeps its live look, owner rule). eMapa
  parcels now cover every S1/S2 zone block (1.726.668 parcels, be5aa7b). Checks green: tsc, 1080 vitest, build (dist 1855
  files, none over 25 MiB), 486 pytest. Cleanup: C:\geosavjet-data\derived 9.2 -> ~4.5 GB (list in
  C:\geosavjet-data\deleted-2026-12-08.txt); local git bundle in C:\geosavjet-data\archive. NOT deployed: the live site
  still runs the old model until the owner says "deploy" (cd web; npm run build; npx wrangler pages deploy dist
  --project-name geosavjet). After a verified deploy, suitability-v1-final in derived can go.
- STATUS 2026-12-08 (morning): suitability model v2 is DONE on feature/v2 (not pushed, not deployed). Final build e4
  (FAO classes, 14 crops, forest rule on all crops with OSM plantations and CORINE 221-223/242/243 spared, PPCG town land
  regraded, plum calibrated to northern orchards). B10 swap done (74e3ff8): v2 is now web/public/data/suitability, v1 backup in
  C:\geosavjet-data\derived\suitability-v1-final. eMapa parcels cover every S1/S2 zone. Checks: 700-run headless smoke test
  (696 pass, 2 layout fixes in f3), data consistency over 350 files, licence lines verified. Orchestrator notes: .orch/notes.md;
  report docs/reports/suitability-v2-2026-12.md. Next: owner preview, then push feature/v2 to GitHub main and deploy ONLY on his
  word; owner picks Moja parcela redesign A or B (design/pencil/img/mp-redesign-*.png, Pencil page "Moja parcela redesign
  2026-12-08").
- STATUS 2026-12-05 (night): emapa + Overture work on feature/v2 (not pushed), plan `.omc/plans/2026-12-04-emapa-parcels-buildings.md`,
  recon `docs/research/2026-12-emapa-recon.md`. DONE + verified (opus): "Parcele u ovoj zoni" fold in the agri zone popup (top 5
  parcels, real zone outline, holes, coverage states, eMapa link; Pencil screens approved), parcel files for best-5 zones in
  web/public/data/parcele (0c204c7), Solarni Overture/Microsoft buildings in calc + drawn on map (Zaton 3 -> ~510 in view).
  tsc, 1033 tests, build green. emapa sits behind Cloudflare Turnstile: downloads need the owner's browser session in
  C:\geosavjet-data\secrets\emapa-session.txt; owners only on emapa.me. DONE 2026-12-04 (noon): full parcel download for all 25 municipalities
  (1.4 M parcels, data-prep/scripts/31 with --workers 4 --delay 0.25, owner allowed 4 req/s), packed by
  data-prep/scripts/33_pack_parcels.py to web/public/data/parcele/*.geojson.gz (124 MB, 5-decimal coords), deployed
  (https://740ca730.geosavjet.pages.dev, owner's word) and on GitHub main (13d918a). Old best-5 files:
  C:\geosavjet-data\derived\parcele-best5-backup. Next: e-mail TELETEH with screenshots; deploy only on his word.
- STATUS 2026-11-26 (noon, restart for REA): resume from `.omc/handoffs/2026-11-26-resume.md`. Owner fixes committed up to
  6d80b57 (crop screens plain and matching, 5 photos restored, panel scroll, frost wording). REA MCP registered; Bifora
  bundles saved in C:\geosavjet-data\raw\bifora-bundles, analysis to redo with REA tools. Then advice-panel proposal.
- STATUS 2026-11-26 (morning): advice + wave 2 plan DONE on feature/v2 (not pushed), 3661980..HEAD, ledger
  `.superpowers/sdd/2026-11-26-advice-and-wave2/progress.md`. Advice popup (verdict, risk, this week, "Sačuvaj kao moju
  parcelu", grade folded), "Kako znamo" replaces chips site-wide (demo marks stay), glass restyle of header and sections
  (8/6 px, no pills; colours, photos, Ekološka untouched) with a green "Moja parcela" nav tab, parcel outline editor,
  satellite zones inside the outline and Sezona NDVI chart (live Planetary Computer checked). Whole-branch review fixed,
  tsc/vitest/build green. Video script expanded and simplified (docs/prezentacija-prvi-dio.md). Next: owner preview
  (https://127.0.0.1:8788), decisions in docs/morning-review.md (honesty-rule wording, zone thresholds, orphan files),
  deploy only on his word.
- STATUS 2026-11-25 (night): Moja parcela wave 1 DONE and reviewed on feature/v2 (not pushed): analysis 4b28fce..cd61e29,
  Zalio sam 2b9293f, forest cap on the 7 new crops only, v2 Pencil screens approved (c01cdc0), UI 403ca18..33b9940
  (Danas + Zalio sam, 7 dana + RainViewer radar, glass over stars, scroll reveal, break-ui pass). Ledger:
  `.superpowers/sdd/2026-11-24-moja-parcela-wave1-ui/progress.md`. Video script for the school defence:
  docs/prezentacija-prvi-dio.md. Next: owner's preview check (https://127.0.0.1:8788/poljoprivreda?korak=mojaparcela),
  then wave 2 (parcel outline + satellite zones), wave 3 (diary, daily report, GEO). Owner asked: agents at medium/low.
- STATUS 2026-11-20 (night, stopped): resume from `.omc/handoffs/2026-11-20-resume.md`. Committed up to 1172ef5 (not
  pushed): header slide 450 ms (approved, frozen), blur restored + hover leave delay, 14 crops in a 4-column grid,
  trešnja/mandarina exclusions, grape research and Bijele/Crne sorte popup, legend and zone-tint fixes. UNCOMMITTED: forest
  cap applied to all crops; owner decided it must apply to the 7 new crops only (backup in C:\geosavjet-data\derived\
  suitability-before-forest-cap-2026-11-20). Then preview, owner check, "deploy" only on his word.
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
- Older STATUS entries (2026-11-11 and earlier) and the original plan/next-steps list: docs/status-history.md.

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

