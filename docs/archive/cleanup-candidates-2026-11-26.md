# Cleanup candidates, 2026-11-26 (list only, nothing deleted or moved)

Method: git grep -F of basename over tracked files (web/src, web/*.html, web/functions, data-prep, docs, CLAUDE.md, README, DATA.md). SAFE = no reference anywhere. CHECK = docs-only reference or unclear. KEEP = in use or named by rules. Sizes from du.

## Root
| Path | Size | Evidence | Git | Verdict |
|---|---|---|---|---|
| Original motivation letter_240115_041715 (1).pdf | 3.5 KB | only hit is design/todo-round3.md (word "motivation", unrelated) | untracked | CHECK (personal file, probably not project; owner decides) |
| skills-lock.json | 0.5 KB | grep "skills-lock": no hits | untracked | CHECK (written by skills tool) |
| .ua/ | 8.4 MB | only hit .impeccable/hook.cache.json | untracked | SAFE (tool cache, regenerable) |
| .taste-skill/ | 4.5 MB | hits only in skill docs and CSS comments (landing.css, poljoprivreda.css) | untracked | CHECK (skill vendor folder) |
| .pytest_cache/ | 11 KB | cache | untracked | SAFE |
| node_modules/ (root) | 3.5 MB | only .vite and .vitest-cache inside, no root package.json | untracked | SAFE |
| me.json | 36 KB | CLAUDE.md names it; data-prep/scripts/02_export_raster.py uses it | tracked | KEEP |
| me_shp.zip | 5.9 MB | CLAUDE.md and .gitignore name it | tracked | KEEP |
| PRODUCT.md | 7 KB | impeccable skill input; refs in design/motion.md | tracked | KEEP |
| .impeccable/, .env, .env.example, .nvmrc, .github, DATA.md, README.md, .superpowers/ | small | in use | mixed | KEEP |
| backend/ | 523 MB (521 MB in backend/data, 9 tracked) | planned FastAPI/RAG, tests and evals tracked | tracked | KEEP (backend/data not judged) |

## design/
| Path | Size | Evidence | Git | Verdict |
|---|---|---|---|---|
| design/spikes/ | 102.7 MB, 37 files | referenced only by design docs and the 2026-10-29 plan (earth-scroll spike) | tracked | CHECK |
| design/previews/ | 79.7 MB (shots 65, img 8.7, tex 2.8) | static HTML previews of old worlds; CLAUDE.md names the path | tracked | CHECK |
| design/figma-shots/ | 22.5 MB, 87 files | referenced only by design/figma.md, critique-screens.md | tracked | CHECK (Figma phase over, Pencil replaced it) |
| design/pencil/export/ | 7.3 MB, 8 png (*-v5) | old v5 screens; text refs in old plans/specs and a comment in web/src/site/poljoprivreda.css | untracked | CHECK (superseded by pencil/exports) |
| design/pencil/exports/ | 13.3 MB, 14 png | current glass and v2 shots | tracked | KEEP |
| design/pencil/geosavjet.pen | 496 KB | old pen file, moja-parcela.pen is the tracked one | untracked | CHECK |
| design/pencil/img/ | 7.5 MB, 26 files (24 untracked) | pen image inputs, web uses web/public/img instead | mostly untracked | CHECK |
| design/possible_layouts/ | 1 KB | README only, empty drop folder | tracked | CHECK |
| design/site-brief.md, design/todo-round3.md | 12 KB, 24 KB | zero references | tracked | CHECK (likely SAFE) |
| design/brief.md, brief-v5.md, round7-method-proposal.md, critique-screens.md, council/ | ~130 KB | only referenced by other old design docs | tracked | CHECK |
| design/figma.md | 40 KB | CLAUDE.md requires the Figma log | tracked | KEEP |
| design/ASSETS.md, motion.md, photo-credits-web.md, deploy-guide.md, geo-character/, refs/, ekoloska-* | small | in use | tracked | KEEP |

## docs/
| Path | Evidence | Verdict |
|---|---|---|
| docs/readme-claude-note-draft.md | untracked draft, no refs | SAFE (or fold into README) |
| docs/superpowers plans and specs from 2026-10-29 design phase | superseded, referenced by ledgers | CHECK |
| docs/status-history.md | named in CLAUDE.md | KEEP |
| docs/research, docs/reports, morning-review.md, prezentacija-prvi-dio.md | active | KEEP |

## web/
| Path | Size | Evidence | Verdict |
|---|---|---|---|
| web/src/site/solarni/layout.ts | 5.5 KB | git grep for an import of ./layout or solarni/layout in web: empty | SAFE |
| web/src/site/poslovna/geo-teaser.ts | 2.6 KB | no importer found (CSS class geo-teaser comes from site/geo.ts) | SAFE (run tsc after) |
| web/public/data/water/bathing_detail_2026.json | 260 KB | basename not found in src/html | CHECK (may be built dynamically) |
| web/public/data/water/series/*.json (14 lakes) | ~210 KB | no literal names in src, likely loaded by series/${id} | CHECK (probably in use) |
| web/public/data/location/population_check.json | 8 KB | no ref | CHECK (validation artefact) |
| web/public/data/solar/terrain_meta.json | 1 KB | no ref | CHECK |
| web/public non-data files (img, tex, geo, favicons, og, robots, sitemap) | ~45 files | each basename referenced | KEEP |
| web/public/data/suitability | 40 entries | no orphan crop dirs found | KEEP |

## data-prep/scripts
| Path | Evidence | Verdict |
|---|---|---|
| 09_refresh_nearest.py | no tracked reference | CHECK |
| 22_rejoin_water_municipalities.py | no tracked reference (one-off fix) | CHECK |
| 26_build_flood_zones.py | no tracked reference, but output feeds Voda flood zones | CHECK (keep for reproducibility) |
| __pycache__/ | cache | SAFE |
| other scripts | referenced | KEEP |

## Totals
- SAFE: about 7 items, about 13 MB (.ua 8.4, root node_modules 3.5, .pytest_cache, __pycache__, layout.ts, geo-teaser.ts, readme draft).
- CHECK: about 30 items, about 235 MB (spikes 102.7, previews 79.7, figma-shots 22.5, pencil/export 7.3, pencil/img 7.5, .taste-skill 4.5, rest small).
- KEEP: everything else.
- Not examined: backend/data (521 MB, mostly untracked model files).
