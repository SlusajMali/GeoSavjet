# GeoSavjet site build brief (2026-11-01)

One site, five pages, one look. Built in `web/` (Vite, plain TypeScript, MapLibre, no framework). Goal of the owner (Vasilije): finish fast, deploy soon, but with the quality of the approved Početna. Nothing may look like a generic AI site.

## Pages and owners
| Page | Files | Owner |
|---|---|---|
| `/` landing (Pametna poljoprivreda welcome) | `web/index.html`, `web/src/pages/landing.ts`, `web/src/site/planet.ts`, `web/src/site/landing.css` | agent D |
| `/ekoloska.html` | `web/ekoloska.html`, `web/src/pages/ekoloska.ts`, `web/src/site/ekoloska.css` (+ own helper files in `web/src/site/ekoloska/`) | agent D |
| `/poslovna.html` | `web/poslovna.html`, `web/src/pages/poslovna.ts`, `web/src/site/poslovna/` | agent A |
| `/solarni.html` | `web/solarni.html`, `web/src/pages/solarni.ts`, `web/src/site/solarni/` | agent B |
| `/voda.html` | `web/voda.html`, `web/src/pages/voda.ts`, `web/src/site/voda/` | agent C |
| `/poljoprivreda.html` | the old v0 agriculture flow (crop, municipality, result map). Not touched now; restyled later | nobody |

Shared and READ ONLY for agents: `web/src/site/shell.ts`, `site.css`, `starfield.ts`, `web/vite.config.ts`, `web/src/analysis/*`, `web/src/explain/*` (extend only by adding new files; if an existing module must change, say so in the report instead). Do not run `git add`, `git commit` or any git write; the controller commits. Stay inside your own files.

`initShell({ active, locked, starfield, cue })` gives: header with the black option band (wordmark left, "Kako radi" and "Funkcionalnosti" links right, five section links on a second row), Lenis smooth scroll, `[data-io]` reveal (adds class `in`, use with `.ln` line reveal and `.fade`), scroll cue, starfield backdrop. Shared classes in `site.css`: `.page`, `.s`, `.full`, `.btn`, `.btn.ghost`, `.glass`, `.solid`, `.tile`, `.chip` (+ `.real` `.est` `.demo`), `.lead`, `.bl`, `.mono`. Page-specific CSS goes in your own file.

## Look (fixed, already approved on the landing page)
- Midnight black `#02070A`, night2 `#0B1822`, electric blue `#0297DE`, cantaloupe `#FC734D` as the one accent for the key action and the selected state, ink `#E8EEF3`, muted `#B9C6CF`. Nunito (300 for big headings, 600 for sub headings), JetBrains Mono for small data labels. Square corners (radius 2 px). Same layout language on every page: huge light headings with the second line in blue, short lead text, black band on top, glass only where a choice is made (blurred photo or map behind).
- All user-facing text in Bosnian, Latin script, ijekavica. Code, comments, file names in English. Relaxed medium-long sentences with commas, as short as possible overall. Showcase screens carry little text; screens that explain a result may carry more.
- NEVER: harsh gradients, lucide or any icon set, pure white backgrounds, rainbow colouring, drop shadows on everything, three feature cards in a row, emojis, em dashes, Inter / Geist / Space Grotesk, colour stripes, fake testimonials, bento grids, terminal windows, "it's not X, it's Y" short negation lines, checkmark bullets, pricing tiers, rounded soft corners, purple, skeleton loaders, radial orbs, dot grids, sparkle icons, hover animations on everything, neon, pastel. Text must contrast strongly with its background. Hover styles only inside `@media (hover:hover) and (pointer:fine)`. Respect `prefers-reduced-motion`.
- Honesty (project rule): label every number and layer as `stvarni podaci`, `procjena` or `demo` (use the `.chip` variants). Never call a formula "AI". Straight-line distances must say "vazdušna udaljenost, ne po putu". Water page never says a lake is safe or unsafe. No owner lookup (law). All weights and thresholds are provisional: say "privremene težine, čeka potvrdu stručnjaka" where weights are shown.
- Motion: purposeful, polished, 150 to 300 ms for UI, one easing `cubic-bezier(.23,1,.32,1)`, transform and opacity only, stagger 30 to 80 ms. Performance on a normal laptop matters.

## Tools, not pictures
The three tool pages (Poslovna, Solarni, Voda) are small GIS programs. Nothing is pre-rendered: the page loads the data layers and the user picks the question (type, municipality, layers, weights, time range), the page computes and shows the result on a real, zoomable MapLibre map with NO external basemap tiles (draw our own layers on the dark background: municipality borders from `web/public/data/boundaries.json`, hex cells, lakes, rivers, rasters). Every page must have: a short hero in the shared look, then the tool, then a plain explanation block (what we used, how sure we are, what we cannot see). Free layers may be downloaded to `C:\geosavjet-data\raw\<topic>` (never into Git, never into OneDrive; keep a small derived file for the browser in `web/public/data/<topic>/`, under 5 MB per file when possible, with source and licence written in a `README` or `sources.json` next to it). No API keys in the frontend.

Existing data and modules (tested, 117 vitest tests): `web/public/data/location|solar|water|suitability*|boundaries.json`, `web/src/analysis/{location,solar,water,grid,bounds,zones}.ts`, Bosnian explanation templates in `web/src/explain/`. Raw data in `C:\geosavjet-data\raw` (osm, population, raster, solar, water, boundaries, climate).

## Working and checking
- `cd web; npx vite --port <your port>` (ports: D 5181, A 5182, B 5183, C 5184, host 127.0.0.1). `npx tsc --noEmit` and `npx vitest run` must stay green. `npx vite build` must succeed at the end (the controller runs it).
- Screenshots: headless Edge, in the background so it cannot hang your shell, with its own profile:
  `"/c/Program Files (x86)/Microsoft/Edge/Application/msedge.exe" --headless=new --user-data-dir="$(mktemp -d)" --disable-gpu --hide-scrollbars --window-size=1440,900 --virtual-time-budget=12000 --screenshot="<abs path>.png" "http://127.0.0.1:<port>/<page>" &` then wait for the file and view it with the Read tool. Check 1440x900 and 390x844. Kill leftovers with PowerShell: `Get-CimInstance Win32_Process -Filter "Name='msedge.exe'" | ? { $_.CommandLine -match '--headless' } | % { Stop-Process -Id $_.ProcessId -Force }` (never close the user's own Edge).
- Mandatory skills when the work matches, named in your final report: design-taste-frontend + impeccable (look), animate + animation-performance (motion), dataviz (map colours, legends, charts: colour-blind safe ramps), emil-design-eng (polish), break-ui (stress test with worst-case data). If the impeccable hook flags something, fix it or explain why it is a false positive.
- Report back (max 25 lines): files created, what the tool does, which layers are real, what is demo or missing, screenshots paths, skills used, open problems.
