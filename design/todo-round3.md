# Round 3 TODO (2026-11-04, from Vasilije's playtest). Resume here after the usage reset.

Rules unchanged: reply starts with "Vasilije", Bosnian UI text, commit on feature/v2, agents never run git writes, impeccable/break-ui/emil skills named in reports. APIs are allowed (keys server-side only). New skills `landing-page-design` and `figma-designer` are installed in `.claude/skills` (active in a new session): use `landing-page-design` for copy, SEO and conversion checks of Početna, `figma-designer` for any Figma work.

## P0 data correctness (do first, it contradicts the whole project)
1. **Berane (and other mountain opštine) show no suitable areas, while city centres (built-up) appear as suitable.** Investigate `data-prep` suitability build and `web/src/analysis/zones.ts` / `grid.ts`: land-cover class mapping (ESA WorldCover: 40 cropland, 30 grassland, 10 tree cover, 50 built-up must be excluded), minimum zone size, climate masks (frost, elevation caps that remove mountain fields), NDVI "stanje vegetacije" masks, and any shared "valid cell" mask. Check 5 known places per crop (Berane plains along Lim, Bijelo Polje, Nikšić polje, Cetinje polje, Zeta). Expected: green fields and meadows outside the city score; built-up never scores. Add a test per crop that built-up cells score 0 and that Berane has zones. Rebuild results (`public/data/suitability*`), re-run tests, tell Vasilije what changed.
2. **Data freshness answers** (tell him, and implement what is missing): (a) Open-Meteo weather in poljoprivreda/solarni/voda is fetched LIVE at page load, cached 15-30 min, so it is current whenever the site is opened (needs internet, falls back to files). (b) NDVI, water indices, suitability, population, OSM points are STATIC files built by Python/Earth Engine on one date, they do NOT update by themselves. Plan: a scheduled job (GitHub Actions cron, monthly) that re-runs the Earth Engine water/NDVI export and rebuilds `public/data/*`, then redeploys; show "Podaci od: <date>" in every page's explanation block from `sources.json`. (c) PVGIS climate normals are long-term averages, not live. Ask him whether he wants the cron job.

## Landing (index.html, landing.css, landing.ts)
3. Buttons "Počni" and "Izaberi kulturu": a real button look and a click animation (pressed state, a short ripple/fill sweep in cantaloupe, label slides, then navigate after about 300 ms). Not a plain rectangle: give it its own character (shaped edge, blue outline sweep), still square/cut corners, transform and opacity only.
4. Crop tile click: do not hard-navigate. Keep the old fluid feel: the choice slides, the black option band slides down at the top, the next section opens below (same page transition or a View Transition with the band dropping down). Same idea for any crop selection leading to /poljoprivreda.html.

## Poljoprivreda
5. Municipality list needs a double click to continue: make ONE click select and scroll/advance.
6. GEO Savjetnik shows "nije dostupan": check `VITE_GEO_URL` default (`http://127.0.0.1:8000`), start the backend (`cd backend; python -m uvicorn geo.app:create_app --factory --port 8000`, Ollama running with the model in backend/README), verify `/health`, and make the panel show clear states (starting, unavailable, answering). In production GEO needs a host, decide with Vasilije (free options in backend/README, re-check terms).

## Poslovna
7. Make the three left/bottom panels and the GEO block smaller so the map gets more space; keep every function but group the options (tabs or collapsible groups), more breathing room, fewer visible controls at once.
8. The explanation block below ("Kako smo došli do ocjene"): text reveals progressively as you scroll down and hides again as you scroll up (scroll-linked reveal, not one-shot).

## Solarni
9. The bottom-right parallelogram text is cramped and cut off at the bottom: make it taller/scrollable with enough padding.
10. GEO teaser bottom-left: bigger, more central and noticeable (all pages with a GEO block).

## Voda (palette change)
11. New palette for Voda content: sky blue `#0099FF`, cloudy white `#FDFDFE`, and the third colour "amber red E0F354" is written as hex `#E0F354` which is a yellow-lime, not amber red: ASK Vasilije which he means (amber/red like `#E0533F` or the lime `#E0F354`) before using it. Replace the earlier teal/cyan accent family in `voda.css`, fluid colours and charts; keep contrast.
12. Fluid background: preload it so it is already running when the page appears, nothing must be needed to start it, and blur it more (CSS blur or lower resolution plus blur) so it is less distracting. Keep it, he loves it.
13. Keep the scroll-reveal text. (Known: background fluid pauses when scrolled far, fine.)
14. Satellite series missing for Kotor, Tivat, Bar, Ulcinj and 7 river stretches: finish Earth Engine exports (`C:/geosavjet-data/run_extra.sh`, then `data-prep/scripts/16_build_water_extra.py`).

## Ekološka
15. Remove the revolving planet backdrop completely (also `planet.ts` backdrop mode for this page, canvas `#planet`); keep the dim photo + background colours exactly.
16. GEO satellite: bigger, more to the left (even partly outside the text column), above the number 1991, no movement needed.
17. Leaves canvas only covers about 6/8 of the width (the left 1/8 and right 1/8 stay empty): spread leaves across the full viewport width (check `leaves.ts` coordinate space vs the scaled 1440x900 stage, probably the stage is scaled by height and leaves use stage width).

## Whole-site checklist (from his "before launch" notes; apply what fits)
18. Security: no API key in the frontend (done: keyed APIs only through adapters/proxy), no `.env` in `dist` (check `web/dist` and `.gitignore`), no login/DB exists so row-level security and admin items do not apply yet; HTTPS comes with Cloudflare Pages/Netlify. When Supabase arrives: RLS on every table, login checked server-side.
19. Launch hygiene to add: custom 404 page (`web/404.html`, shared look), meta title and description per page, Open Graph image + tags, favicon set, `robots.txt`, `sitemap.xml`, alt text on all images, mobile breakpoints check, loading and error states (partly done), privacy policy and terms pages (Bosnian, honest: the site collects nothing except localStorage and calls third-party APIs: Photon, Overpass, Valhalla, Open-Meteo, OpenFreeMap, EOX; list them), cookie banner only if analytics is added, analytics (privacy-friendly, e.g. Plausible/Cloudflare Web Analytics, ask first), real contact address (ask Vasilije), FAQ section (Početna or its own page, can reuse "Kako radi" content), CTA above the fold already exists (Počni), sticky mobile CTA not needed except Početna, thank-you page not needed (no forms; "Javi opažanje" is browser-only), GitHub repo connected to the host (ask before pushing anything).
20. Deploy: Cloudflare Pages (free), gzip big JSON, PVGIS proxy as a Cloudflare Worker, decide GEO host. Needs Vasilije's OK before any publish.
21. Final passes: formal `impeccable` audit + polish, `break-ui` on Solarni and Voda, `animation-performance` check in a real browser, mobile real-device check (headless could not confirm horizontal overflow), update CLAUDE.md section 4.

## P0 findings so far (2026-11-04, controller)
- Data for Berane exists: `web/public/data/suitability-v2/jabuka/berane.json` has 781 zones, 4176 ha good area. But the TOP zone (id 1, 1102 ha, score 88.7, centroid 19.886 E 42.835 N, bbox 19.846-19.924 E, 42.796-42.871 N) sits exactly on the town of Berane in the Lim valley, with landcover factor mean 0.90: built-up cells are NOT excluded. Cause (to confirm in `data-prep/geosavjet/scoring.py:34 landcover_score` and `layers.py`): land cover comes from 100 m WorldCover shares, only a cell whose DOMINANT class is built gets 0, mixed urban cells keep partial scores and merge into one huge zone. Fix: set landcover to 0 when built share above about 0.25 (and when water share above 0.5), rasterise OSM landuse=residential/commercial/industrial and building footprints as a hard mask at 20 m, re-zone, add the built-up test, rebuild all 161 results with `03_build_suitability.py` (heavy CPU, run in background, back up `suitability-v2` first and tell Vasilije before overwriting).
- Zones lists keep only the top 100 per file while `zone_count` is 781: the UI draws only those 100, which can all be in the town. Draw all zones from the .bin.gz grid, or rank zones with a built-up penalty and a spread requirement.
- Which path does the new /poljoprivreda UI read: `suitability/` (v1, 2312 zones for Berane) or `suitability-v2/`? `browserSource` default in `web/src/data/suitability.ts:47` points to `data/suitability/`. Confirm which one is meant and why Berane showed no grid at all (check the browser console and `src/ui/result.ts` overlay for an empty-zones path).

## Done 2026-11-04 (late)
- Landing: button press + sweep (`.btn.go`), crop-tile click lifts the grid away (`body.leaving`), /poljoprivreda starts with the band sliding down and the section rising (`.agri.opening`), municipality first click fixed (Lenis re-measure in `go()`), Ekološka (planet gone, full-width leaves, bigger GEO), Voda palette (#0099FF sky, #FDFDFE white, #FF2A1D red touch confirmed as true hex, fluid blurred 16px), Poslovna map region enlarged (`shapes.ts` joints: Solarni mirrors it).
- Security check: no `.env` or key patterns in `web/dist` or `web/src`, `.env` never in git history, `.gitignore` covers it.
- CHECK in a real browser: on Poslovna the hex heat layer looked like triangles in headless Edge at the new map size (honeycomb in the agent's earlier shot). Also results panel text is clipped at the bottom at 1440x900 (scroll inside panel or shorten the "Kako smo došli" paragraph).
- Still open from the list: 6 GEO backend, 8 scroll-linked reveal of explanation block, 9-10 Solarni parallelogram text and GEO teaser size, 14 Earth Engine series for Kotor/Tivat/Bar/Ulcinj/rivers, P0 Berane, freshness cron, launch hygiene (404, meta, favicon, robots, sitemap, alt, privacy/terms/FAQ), deploy.

## P0 CORRECTION (2026-11-04, after a real check)
- Berane DOES render zones in the new UI (screenshot of `?kultura=jabuka&opstina=berane&korak=rezultat`: 257 zones, peach areas along the Lim valley floor). So "no grids at all" was not reproduced; ask Vasilije what he did (maybe the first click did not load, or he looked at another crop/step). Built-up cells are already excluded in `scoring.py` (`EXCLUDE_SHARE = 0.30`), so my earlier "built-up is not excluded" claim was too strong: the top zone is a valley-floor zone that wraps the town edge (gardens, fields, mixed cells under 30 percent built).
- What remains true: the valley floor wins and mountain pastures/orchards never show. Reasons to check in `config/crops.json` and `scoring.py`: elevation and slope trapezoids for jabuka/šljiva/kruška/dunja, tree-cover weight 0.3, grassland 0.9, NDVI ramp (0.2-0.6) penalising pasture, frost `tmin_coldest` caps at altitude. Ask Vasilije/agronomist what real orchards in Berane look like, then retune per crop and show a second tier ("manje pogodno") so hillside land appears. Also tighten `EXCLUDE_SHARE` to about 0.15 near towns and add an OSM landuse residential mask to cut town edges.

## Done 2026-11-04 (launch hygiene batch 1)
- Added `web/404.html` (shared palette, in vite inputs), `public/favicon.svg`, `public/robots.txt`, favicon + theme-color + Open Graph title/description/type on all six pages. Build ok.
- Still open: `sitemap.xml` (needs domain), og:image, alt text audit, privacy + terms pages (list Photon, Overpass, Valhalla, Open-Meteo, OpenFreeMap, EOX, PVGIS), FAQ, analytics choice, contact e-mail, title separator unify (currently ", " mostly).

## Done 2026-11-05 (night, while Vasilije slept)
- Favicon (GEO-style), animated 404, privatnost/uslovi/faq pages (contact now the placeholder notsetyet@example.com, "kontakt još nije postavljen", until a real address exists), opis_projekta_udg.md for the course. Commit 209767a.
- Deploy pre-check: dist is 141 MB, 869 files, largest file 6.2 MB (suitability-v2/niksic/all.bin.gz), so NO file hits the Cloudflare Pages 25 MiB limit and the file count is far under 20000. No splitting needed. 200 vitest pass, tsc clean, build ok.
- Open: footer links to legal pages from the other pages, sitemap (needs domain), og:image, alt audit, GEO hosting, cron, P0 Berane tuning (needs his OK to rebuild), Voda series, Poslovna/Solarni panel fixes, real-browser checks.

## Round 4 (2026-11-08), resume at 10:30 after the usage reset
Done and committed on feature/v2:
- cd11296 404: Vasilije's big orange -=404=- in SOURCE (he had edited dist; dist is regenerated on every build and file:// breaks absolute /assets paths, view builds with `npx vite preview`). suitability-v2 deleted (backup C:/geosavjet-data/backup_2026-11-05), build script + refresh workflow now write web/public/data/suitability. Design refs copied to design/refs.
- 2059fe9 LLM council on deploy: design/council/. Verdict: option 1 (`npx wrangler pages deploy dist --project-name geosavjet` from web/, NOT drag-and-drop, it skips functions/), plus commit the generated data once so the repo runs for the professor; before go-live add GEO rate limit + daily cap, README + DATA.md (licences OSM ODbL, WorldPop, Copernicus, ESA), .nvmrc, disable the monthly workflow until after the defence, freeze ~4.12, screen recording as fallback.
- 39824c1 shared sectioned footer (web/src/site/footer.ts/.css), on all pages except ekoloska and 404; contact notsetyet@example.com.
- dc8c530 Poslovna layered composition (map + results merged, intro + GEO behind), Solarni satellite default, Voda satellite default + preload, Voda mouse sparkles (unseen, check in browser).
- 9fd078a poljoprivreda: numbered best places 1-5 with template reasons, parcel mode pin; curtain clouds meet softly; Unbounded wordmark everywhere; sharper crop tiles, hover lift, selection sparkle burst; new public-domain/CC0 photos for maslina, dunja, kruška, vinova loza (design/ASSETS.md).
In progress / open:
- Agri agent fixing identical texts of best places (places 1-4 showed the same sentence). Check its report, commit.
- GEO agent (montenegrohub-style opaque side panel, 33 chats in localStorage, timestamps, starter questions, typed reveal, fixed off-topic line, Cloudflare Function web/functions/geo with Gemini + static index web/public/geo, backend/scripts/export_web_index.py). Uncommitted untracked files: web/src/agent/guard.ts, web/src/agent/server/, web/public/geo/, backend scripts. tsc error in web/src/agent/server/lexical.ts(52,20) until it finishes. Needs GEMINI_API_KEY (Vasilije, free from Google AI Studio) as Cloudflare secret; privacy page sentence about Gemini free tier still to add.
- Voda Earth Engine extra series still stalled ("Too many concurrent aggregations"); 11 bodies show "još nema satelitske serije".
- Decisions for Vasilije: keep sparkle burst? (NEVER list bans sparkle icons); delete his old unused crop photos web/public/img/crop_{vinova,maslina,kruska,dunja}.jpg?; replace low-res crop_breskva.jpg (250x170); old .sitefoot rules in site.css unused (delete); web/public/legal.css unused (delete).
- He deleted opis_projekta_udg.md and teacher_forms_answers.md himself (sent to professors), and renamed the three source folders; his CV and motivation letter sit in Layouts_pallets_designs (must not reach GitHub).
- Deploy prep when he says the site is done: un-ignore web/public/data/suitability, README, DATA.md, .nvmrc, GEO limits, then guide him step by step (Cloudflare + GitHub accounts).

## Round 5 (2026-11-09) done and committed
- c87e557 removed used-up design source folders (refs kept in design/refs), unused crop photos and public/legal.css; .dev.vars ignored.
- 20b8224 distinct texts for best places.
- eaf6361 deploy prep: suitability data committed (87 MB, largest file 6.1 MB), README.md, DATA.md, .nvmrc (Node 24), licences list on uslovi.html, monthly refresh paused, design/deploy-guide.md, host geosavjet.pages.dev everywhere.
- 312b15a GEO chat (web/src/site/geo-chat.ts, geo-hook.ts) + Cloudflare Function web/functions/geo with Gemini, static index web/public/geo, limits GEO_PER_IP_PER_MIN 6 / GEO_PER_IP_PER_HOUR 20 / GEO_DAILY_CAP 300, EEA guard (Gemini free tier not allowed for EU/EEA/UK/CH users), privacy text; Poslovna/Solarni teasers open the panel.
- ac73fe2 GEO buddy (404 follow + dizzy spirals, landing park + best-municipality tip from web/public/data/suitability/best.json, rebuild with `node web/scripts/best-areas.ts` after any suitability rebuild), 404 heading fits, smaller sparkles.
State: tsc clean, vitest 299 passed 1 skipped, build ok, backend pytest 98.
Next: Vasilije puts GEMINI_API_KEY in web/.dev.vars, test `npx wrangler pages dev dist` (real Gemini never tested), tune buddy spring/hit radius and spiral line weight in a real browser, check "provjeriti" licences in README/uslovi, fill team names in README, then deploy per design/deploy-guide.md. Voda extra series still stalled.

## Round 7 (2026-11-09, owner + professor feedback)

In progress (agents):
- Landing: "Počni" / "Izaberi kulturu" press animation not visible in a real browser, find the root cause and fix it. GEO on the crop screen switches side with the pointer (pointer right = GEO left and about 80% size; pointer left = GEO right). 404 satellite drifts slowly all the time.
- Landing bottom: section "Kako računamo ocjenu pogodnosti" with sources, the exact formula, one worked example with real numbers, and limits.
- GEO: concrete answers to "how precise / how does the tool work" from our own method docs; answers may be a bit more approximate ("okvirno"); Claude default later = Haiku 5.5 at medium effort.
- Research: real water quality sources (pH, turbidity, bacteria, chemistry) beyond satellite, in design/water-sources-research.md.
- Proposal: new Poslovna decision method per business type, plus a validation plan for all tools, in design/round7-method-proposal.md. Needs owner approval before code.

Finish later (after the professor check, likely after publishing): switch GEO to Claude Haiku 5.5 at medium effort with the owner's API key (console dashboard).

Before upload, in this order: (1) formal impeccable audit, then polish, on all pages; (2) break-ui on Solarni and Voda with bad data; (3) landing-page-design for Početna and its copy; (4) animation-performance fps check in a real browser; (5) figma-implement-motion, only if Figma gets animations. Then repeat the upload steps for the owner (design/deploy-guide.md).

### Round 7 decisions (owner, 2026-11-10)
- Formula section moves off the landing body to its own page (racun.html), linked from the footer. The landing returns to how it was before.
- GEO buddy never goes into the footer. On the crop screen: slower glide, a clearly visible and funny bump, and it leaves when the crop section is left (it comes back when the user scrolls back up). 404: GEO roams around the screen. A new, better favicon.
- Poslovna: new method approved. Population is scaled to the MONSTAT 2023 census using GHSL building volume, with no merging of municipalities (all individual, current borders). School distance is 4 km. Weights come from the literature as a long-term setup, with sources cited. The pharmacy distance rule is a switch, off by default.
- Validation of crops and solar: approved, run first.
- Water: the owner's partner got permission from Morsko dobro and ZHMS to use their data through our server; we do not contact them. Bacteria are shown as official classes only (no invented counts). Use every relevant real source; the satellite is not the only one. Copernicus accounts are allowed if they help.
- After these: a formal impeccable audit, then polish, on all pages.

### Validation results (2026-11-10, commit after 129fcb2), see docs/reports/validation-2026-11.md
- Vineyards AUC 0.81 full model / 0.77 climate+terrain; northern orchards 0.88 / 0.87; solar vs PVGIS MAE 3.9 % at 60 independent points; the 4 professional solar sites are in the top 38 % of the country (3 of 4 in the top 18 %).
- OWNER DECISION NEEDED: olive groves are capped by the tree-cover rule (TREE_SCORE 0.35, 92 % of olive cells are "tree" in WorldCover); only 5 % of olive-grove area reaches "pogodno" (81 % without land cover). Options are in report section 1.5. Also: the Nikšić vineyards at ~800 m are above the 700 m vine limit; solar overestimates above 1300 m (+11 % Rožaje).

### Round 7 progress (night 2026-11-10)
- Committed: validation (9acd04e), 404 roaming + favicon (c7045f8), racun page + GEO crop fixes (79c520d), real water data (this commit series).
- Water open points: ZHMS bacteria counts for 10 coastal sites are stored but hidden ("classes only"), owner to confirm; proxies untested on Cloudflare (ZHMS TLS chain), snapshot fallback is manual (scripts 18/19); metals/pesticides and the 2024 report not extracted yet; Copernicus needs a CDSE account (S3 keys) and a Copernicus Marine account; re-export the GEO index for the new metod_voda.md text.
- Poslovna rebuild still running (resumed after the limit).

### Round 7 audit open items (2026-11-10, all audits committed: 05a4761, ddc3a89, f1f5880, 4a8bfe3)
Owner decisions:
1. Olive groves capped by the tree-cover rule (validation report 1.5).
2. ZHMS bacteria counts for 10 coastal sites: show them or keep classes only.
3. Café/restaurant AHP weights are the builder's judgments informed by literature (no published numbers found).
4. Poljoprivreda and Solarni still use 23 municipalities; Poslovna uses 25.
5. 404 "Nazad na početnu" button back?
6. The floating "Pitaj GEO" launcher covers content bottom-left on several pages (move or shrink).
7. The result map legend on phones covers markers 3-4 (collapsible?).
8. Landing header links overlap text on phones on the first screens.
9. Contact e-mail is still notsetyet@example.com.
10. "augusta" vs "avgusta"; "2.002 % medijane" wording for very high values; Solarni top-3 names cut at 1280.
Technical leftovers: Ekološka off-screen slides hidden from screen readers; Cloudflare proxies for water untested live (ZHMS TLS); snapshot refresh is manual; metals/pesticides and the 2024 ZHMS report are not extracted; Copernicus accounts.
