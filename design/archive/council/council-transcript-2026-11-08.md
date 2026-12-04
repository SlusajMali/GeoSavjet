# LLM Council transcript, 2026-11-08: how to publish GeoSavjet

## Original question (Vasilije)
Which upload option is best (1 manual dist upload to Cloudflare Pages, 2 data in git + Cloudflare builds from GitHub, 3 data in R2, 4 data generated in CI), why, and the exact steps. He prefers option 1 and has never deployed a site.

## Framed question
Static Vite multi-page site; dist ~130 MB, ~800 files, largest 6.2 MB; 99 MB generated data under web/public/data is gitignored (built from several GB of raw data on the laptop); two Cloudflare Pages Functions (PVGIS proxy, Gemini chat with GEMINI_API_KEY secret); weather live from Open-Meteo; data changes rarely; never-run monthly refresh workflow. Source must go to the professor as a GitHub repo by 11.12.2026. Free tiers only. Stakes: empty map at the defence, leaked key, repo the professor cannot run.

## Advisor responses
**Contrarian:** Option 1 alone breaks the handoff: a clone renders empty maps. Drag-drop does not deploy Functions. Key may be committed; public chat endpoint has no rate limit, quota can be burned before the defence. Option 2 bloats history ~99 MB per refresh, 3 adds three things to break, 4 is a trap. Fix: option 1 for hosting plus data committed once or a Release zip, README, rehearsal deploy, check both Functions return 200, keep a local dist zip.

**First Principles:** Wrong question: two deliverables (public site, reproducible repo). Generated data is the product, treat it as source and commit it (option 2), connect Cloudflare Pages to the repo; key only as secret, leak check, README, clean-clone test, wrangler as fallback, disable the dead workflow until after the defence.

**Expansionist:** Option 1, plus publish the data as a versioned GitHub Release (open data), README with download-and-unzip, free Cloudflare Web Analytics for usage numbers at the defence, portfolio value; R2 and the refresh later.

**Outsider:** Option 1 + committed data + README. Option 2 sounds like magic and can fail on Node/env differences. Drag-drop skips functions/, use `wrangler pages deploy` and `wrangler pages secret put GEMINI_API_KEY`. Test the public URL from another device in a private window.

**Executor:** Option 1. Account, project `geosavjet`, `npm run build`, `npx wrangler pages deploy dist --project-name geosavjet`, secret in dashboard, test on phone and school Wi-Fi, rollback is one click. Commit small data, suitability as a separate commit or Release zip. Freeze the deploy on 4.12.

## Peer reviews (mapping: A Executor, B Outsider, C Contrarian, D Expansionist, E First Principles)
All five reviewers picked **E (First Principles)** as strongest (two deliverables framing), with **A (Executor)** as best execution detail. All five named **D (Expansionist)** as the biggest blind spot (scope creep, no secret/Functions/deadline handling, Release zip makes the repo harder to run).
Missed by all advisors: concrete abuse protection for the public Gemini endpoint (per-IP limit, daily cap, graceful "limit reached", kill switch) and key rotation; data licences and attribution (OSM ODbL, WorldPop, Copernicus, ESA) in README and on the site; pinning the Node version (.nvmrc / engines); a DATA.md documenting how data is generated; secrets need a redeploy to take effect; `wrangler login` hiccups; a screen recording as defence fallback; asking the professor what he actually needs; a concrete schedule to 11.12.

## Chairman verdict
**Agreement:** host on Cloudflare Pages; deploy with wrangler (drag-drop skips the Functions); key only as Cloudflare secret; reject R2 and CI generation; the repo must run for the professor, so the data must reach him; README, clean-device test, local fallback.
**Clash:** E wants Git-connected automatic builds; A-D want manual wrangler deploys. Automatic builds give one source of truth; manual deploys avoid a bad push going live and a second moving part on a first deploy.
**Recommendation:** Option 1 for hosting (his choice, one moving part, a deploy happens only when he runs it), plus commit the generated data to git once so the repo runs on a clean clone (99 MB in files of at most 6.2 MB is within GitHub limits; refreshes are rare). Before go-live: rate limit and daily cap on the GEO function, `.nvmrc`, README + DATA.md with licences and attribution, monthly workflow disabled until after the defence, freeze around 4.12, screen recording as fallback.
**First step:** when the site is declared done, the controller prepares the repo (data un-ignored, README, DATA.md, .nvmrc, GEO limits); Vasilije creates a free Cloudflare account and a GitHub account/repo.
