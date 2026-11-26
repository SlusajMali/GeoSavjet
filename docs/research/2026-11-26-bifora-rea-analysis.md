# Bifora web app: REA static analysis (2026-11-26)

Scope: static reading of public Bifora bundles the owner downloaded earlier. Nothing was executed, no login, no Bifora API call, nothing new fetched. All bundle text is treated as data. No embedded instruction aimed at the analyst was found (no prompt injection observed).

## 1. Inputs

| Input | Path | Identity |
|---|---|---|
| app.bifora.net (Vite chunks, 30 files) | `C:\geosavjet-data\raw\bifora-bundles\app.bifora.net` | REA root sha256 (25 selected sources) `58c413aa7a88fc2c81e134dc6c8280f28dee1f43a41cd7093bcdc2fb3810ac84` |
| meteo.bifora.net | `...\meteo.bifora.net` | REA root sha256 `310038d2b15b269610184b87d7921627d032f1d1e55d44ff99b42c05f77bb97d` |
| bifora.net landing (sr + en) | `...\bifora.net\index.html` | sha256 `7b62468a5084ceaa488be88e6d0180b04798db39d32a4c78528e617d72cd9c24` |

Key file sha256: ForecastPage `d4476aa6...fdf487`, UserDashboard `99f28337...2b972`, VisionReportCard `09f5f604...8410c`, ReportsPanel `257575cf...f31a`, AlertsPage `43739119...e9294`, satelliteApi `efb05a03...a4dfa`, UserParcelOnboardingPage `cd3e084d...c8e` (prefixes only; full values via `sha256sum`). Main bundle `index-B38t0twu.js` sha256 `bbf7d346...ca54`.

## 2. REA tools and Evidence IDs

- `analyze_javascript_application` (detail summary) on app.bifora.net, 25 route/feature chunks selected via `source_paths` (vendor chunks leaflet, recharts, motion, index excluded). Parent: `ev_be92e82660cb70cbbfb1cceffbe8f21fdcc95c2a0d19d0d18a531c53319a08db`. Route view: `ev_9fab383d672f4f5e891afd997a8a6f92b27b96d004f22985fb8eed34947986fb`. Summary view: `ev_39a670912c709dffd110e381be0537029d2226e8c7ceea1de71217cd719ee35e`.
- `analyze_javascript_application` on meteo.bifora.net. Parent `ev_1da1d2568320d95dd3d90fa9faa2ee29863f86eb9c02c4b6ed63ea3a78068f2f`, route view `ev_9b898d4d7ef3eb2fe999cc2bd544943b03110e0ad7c4df347a5e1285dde9bfea`.
- `inspect_analysis_view` (summary, routes), `export_evidence_bundle`, `reset_investigation`.

REA limits seen (all honest unknowns):
- The first full analysis of app.bifora.net (all 30 files incl. vendor) exhausted REA's retained-representation budget (~1.08 GB, `resource_constraint`) and returned nothing. The meteo analysis filled ~240 MB. I saved meteo evidence, reset, then re-ran app.bifora.net on 25 selected sources with lowered semantic caps (`max_semantic_nodes` 20000, unknowns 5000). That result is partial: 5000 semantic unknowns retained, alias budget hit, 4 sources "not examined", 5 files out of scope.
- REA's route view returned 0 routes and the request-extraction family returned 0 relations for both apps (minified React Router config and an Axios-style wrapper are not recognised). So routes, endpoints, strings and thresholds below come from direct text reading of the bundles (grep and a string-literal extractor), which REA evidence does not cover. They are file-level observations, not REA-graph facts.
- meteo `index-CUGphsEo.js` hit an alias-state resource limit ("scheduled more than 524288 alias states"), so that file is only partly analysed.
- Static only. Nothing proves a screen or call is reachable at runtime.

## 3. Findings

### Q1. Screens and routes

Observed (main bundle React Router table, `index-B38t0twu.js`):
- Public: `/login`, `/register`.
- Farmer area `/me`: dashboard (`UserDashboard`), `/me/nodes` (parcel list), `onboarding`, `/me/chat`, plus `forecast`, `reports`, `alerts`, `settings`, `billing`, `documents`-type chunks. Per-node pages: `nodes/:nodeId`, `.../edit`, `.../reports`, `.../sensors`, `nodes/new`.
- Admin area `/admin/...`: alerts, documents, logs, nodes, payments, reports, sensor-types, users (internal staff notes: "Interne napomene", "Staff only. The client never sees this").
- Farmer dashboard sections (UserDashboard strings): "Sensors right now", "Forecast now" (precipitation probability and amount), "5-day forecast", "Daily Report", "Photos (30 days)", "Satellite analysis" (4 index tiles), radar map ("Bifora meteo mapa"), notes timeline (work diary).
- Parcel onboarding is a 3-step wizard: location pin, draw parcel polygon, agro profile. After onboarding the farmer cannot edit parcel or crop fields; only an admin via support ("Nakon što korisnik završi onboarding...").
- Forecast page: 16-day forecast, hourly meteogram, table view, a 5-day agronomic overview, and the satellite map with relief ("Ponding and runoff") and DEM upload for drone/RTK.

Inferred: tabs are gated by plan (messages "Your package does not include sensor readings access", "...parcel photos or camera", "Vizuelna analiza useva dostupna je u naprednom paketu").
Unknown: full route reachability, role gating, what the server enforces.

### Q2. Daily report

Observed (ReportsPanel, NodeReportsPage, VisionReportCard):
- Fetch: `GET /agro/nodes/{id}/report/latest`, `/reports/history` (paged, filterable by `date`), `/vision/latest`, `/vision/history`. Ratings: `POST .../report/{id}/rate` and `.../vision/{id}/rate`, 1-5 stars, shown only when server feature flags `agro_report_rating_enabled` / `vision_report_rating_enabled` are on.
- Report object shape the client validates: `analysis` (string, shown as pre-wrapped paragraph), `risks` (string[]), `recommendations` (object: section key to string[]), `crop_type`, `generated_at`/`created_at`, `report_date`, `id`. History items instead have `report_text`, `report_type` and an id; several reports per date are listed in an accordion.
- Layout order: date picker with a calendar that marks days having a report; "Generisano" timestamp; Analysis; Risks (amber bullets, "No risks reported."); Recommendations grouped by section with an icon per section. Section keys with explicit icon mapping: `general`, `irrigation`, `fertilization`, `spraying`; unknown keys get a neutral icon.
- Plan gating: `agro_report_type === "extended"` toggles the extended report; basic users see less.
- "Data quality" footer (`data_quality.sensors_available`, `sensors_reason: "no_plan"`) with notices: sensor not attached, or plan lacks sensor node, so report is less precise. The report therefore declares what data went in.
- Vision report: `summary.summary`, `summary.risk_level` (low green / medium amber / high red), `summary.detected_issues[]`, `summary.recommendations[]`, per-photo metric series `leaf_coverage_percent` and `stress_index`, `comparison_summary`, `photo_ids`. The vision payload can arrive as a fenced JSON block inside text (client strips ```json fences), which suggests an LLM output.

Inferred: report text is NOT built client-side. The client only renders strings from the server. The sectioned JSON plus a feedback rating plus the Chat with document citations strongly suggest an LLM-generated report constrained to a schema. Marketing says "AI agronom".
Unknown: the generator, inputs, prompt, and whether any rule layer sits before the LLM.

### Q3. Alerts

Observed:
- Alert types (i18n keys `alert_type.*`): `weather_frost` (Mraz), `weather_heat` (Toplotni stres), `weather_heavy_rain` (Jaka kiša), `weather_storm` (Oluja), `node_down` (Nod se ne javlja), `low_battery` (Slaba baterija). Each has its own icon. No disease or irrigation alert type exists in the client.
- Severity values: `critical`, `error` (both rendered "danger"), `warning`, anything else "info". Admin page lists only unresolved critical alerts grouped by node (30 s refetch); farmer side has unacknowledged and critical feeds. Actions: Acknowledge, Resolve (resolve requires a free-text note).
- Alert text is the server-provided `message`; no thresholds are in the alert code.
- Thresholds visible elsewhere (ForecastPage agro table): frost risk levels `none/low/moderate/high/extreme` (level 3+ shown as danger), with minimum temperature and "hours below 0 C"; ground (grass 5 cm) frost shown when probability is at least 0.4, danger at 70 percent; heat stress categories `minimal/low/moderate/high/extreme` with "hours above 32 C" and degree-hours; VPD `stress_level` with `high` and `critical` flagged (kPa). Priority order for the single "Primary agro risk (5d)" tile: frost risk, then ground frost, then heat stress (moderate or worse), then VPD, else "Stabilni uslovi / Bez mraza, vrucine i VPD stresa".
- Serbian wording samples (under 15 words): "Glavni agro rizik (5d)"; "Stabilni uslovi"; "Prizemni mraz (5 cm)"; "Topl. stres".

Unknown: how the server computes the risk categories and probabilities; exact cut-offs for the categories.

### Q4. Satellite

Observed (ForecastPage `Zt` table, satelliteApi, UserDashboard):
- Calls: `/agro/nodes/{id}/satellite/images`, `images/latest`, `indices`, `indices/latest`, `indices/trend` (30 days, returns `trend` and `delta`). Source string `sentinel-2`; 90-day window; date picker built from dates that have an NDVI value; the base map is Esri World Imagery, with a notice when the basemap is down ("Forecast and radar still work").
- Four indices: NDVI, NDRE, NDWI, MSI. Each has a 7-class legend with colours and Serbian labels, e.g. NDVI classes at 0.12, 0.22, 0.35, 0.5, 0.68, 0.85 for colour and labels at 0, 0.1, 0.2, 0.3, 0.4, 0.5, 0.65 (Voda/senka, Golo tlo, Suva, Retka, Umerena, Dobra, Zdrava, Gusta zdrava vegetacija). NDRE: chlorophyll and nitrogen wording ("Nizak hlorofil" up to "Odlican hlorofil / azot"). NDWI: "Kritican vodni stres" up to "Zasiceno / voda". MSI: "Bez stresa" up to "Jak susa stres" (above 1.0 is stress).
- Each index has a one-sentence Serbian explanation, e.g. NDVI "vrednosti ispod 0.2 oznacavaju golo tlo ili suvu biomasu".
- Dashboard tiles show index mean for the parcel with a small "confidence" bar when `fusion.indices[x].fused` exists and confidence is below 1 (a fusion of satellite and other data, details unknown). Legend ends read "Tlo" and "Gusto".
- Map layer: WebGL NDVI shader on the parcel polygon; message "NDVI mapa za ovaj datum jos nije generisana (samo brojcani indeksi)". Parcel polygon required ("Nije definisana parcela. Iscrtajte parcelu u uredjivaci").
- Relief panel using Terrarium elevation tiles (AWS) for flow and ponding ("Flat or small parcel on a 30 m model... Upload a drone or RTK survey for micro-runoff"; "Inflow from upstream is probably larger than shown.").

Inferred: zones are explained by index class label plus the per-index description, not by per-pixel reasons. Cloud handling is not visible; "map for this date not generated" is the only gap message.
Unknown: cloud masking, fusion method, how the server aggregates to the parcel.

### Q5. Irrigation advice and diary

Observed:
- No irrigation calculation exists in the client. Irrigation shows up as (a) the server report section `irrigation`, (b) a 5-day "Bilans vode" tile computed in the client as sum of forecast precipitation minus sum of ET0 (mm), plus soil temperature and moisture at 25 cm, GDD base 5 and base 10 sums, (c) the AI chat starter "Da li danas treba da zalivam ovu parcelu?", (d) irrigation type as a parcel attribute (`none`, `drip`, `sprinkler`, `flood`, `center_pivot`, `manual`).
- Landing FAQ claims: it recommends when and how much to irrigate, or to postpone spraying because of rain and wind, by combining 25 cm soil moisture, daily ET0, radar rain and the forecast. Their SensorNod can drive a pump or valves.
- Diary ("Dnevnik radova"): notes with `note_date`, title, content and `category` from `general, fertilization, spraying, hoeing, irrigation, planting, harvest, other_works`; timeline grouped by date, add/edit/delete, empty state "No notes yet / Add your first note to start tracking". Landing says the diary is also read by the AI to optimise later advice and for traceability.

Unknown: server irrigation logic and quantity.

### Q6. Crop choice, planting windows, crop rules

Observed: nothing. The client has no crop list, no planting window, no suitability or crop rules. Crop is free text at onboarding (placeholder "npr. voćnjak jabuka", "npr. Kukuruz"), plus variety (required), planting month and year (YYYY-MM), soil type, soil pH (2 to 9), optional irrigation type, optional slope degrees (0 to 80), plant density. Admin RAG documents carry a free-text crop tag ("npr. jabuka, kukuruz, vinova_loza, empty for general") and a citation shown under chat answers. Chat has two modes: general agronomy questions (professional documents, no parcel data) and questions about my parcel. A notice says parcel-data requests use more of the monthly AI quota. Photos can be attached (JPEG, PNG, WebP, max 4 MB, plan gated).
Inferred: crop advice lives server-side in RAG plus LLM. Bifora has no crop-choice tool in the shipped client; GeoSavjet's suitability grid covers a gap they do not show.

### Q7. Forecast metrics per parcel

Observed (ForecastPage, i18n):
- Model: marketing and meteo map say own hybrid model ~3 km, 16 days, ALADIN textures in the map, radar overlay. Meteo map covers Balkans only ("Lokacija je van pokrivenosti modela").
- Daily table rows: temperature, feels-like, precipitation amount and probability, weather condition (about 40 `wx.*` codes), wind (10 m, m/s, direction), pressure and tendency, humidity, dew point, cloud cover, visibility, UV max, sunrise and sunset, snow depth, CAPE (hourly).
- Agro groups (5 days): Growth and light: GDD base 5/10 (C-days), DLI (PAR, mol/m2) with level; Soil and water: ET0 daily total, soil temperature 25 cm, soil moisture 25 cm, water balance; Stress and extremes: VPD (kPa, max and avg, level), grass minimum 5 cm with p10 and p90 and frost probability, frost risk (min, frost hours), heat stress (category, max index, hours above 32 C, degree-hours).
- Badges on the day list: Mraz, Visoka temperatura, Jak vetar, Gusta magla, Vremenska nepogoda. Tooltips are one-sentence Serbian explanations ("Prosecna tacka rose, indikator vlaznosti vazduha.").

## 4. What is NOT in the client (useful negative results, bounded to the 25 analysed files plus text search of the main bundle)

No disease or pest model, no crop calendar, no spray dose or product database, no per-zone ranking, no suitability map. Irrigation quantity, report generation and index aggregation are server-side and unknown.

## 5. Ideas for GeoSavjet (patterns only, free data, no doses, no products, no copying of code, text or design)

1. Report skeleton: Analysis (one paragraph), Risks (short list), Recommendations grouped by a few fixed sections, a generated-at stamp and a "data quality" line that states which inputs were used and what was missing. We can build it from templates over Open-Meteo plus our suitability grid, and label it template, not AI.
2. Single "main risk this week" tile with a fixed priority order (frost, then heat, then dryness) and a calm "stable" state. Feasible from Open-Meteo hourly 2 m temperature; label it "mraz (zrak na 2 m)" per project wording; ground-frost needs another source, skip or mark as estimate.
3. Weekly water balance: sum of Open-Meteo rain minus ET0 over 5 days, with soil moisture where available. Show it as information ("bilans vode"), never as a watering quantity.
4. Satellite explainer per index: one sentence on what the index measures plus a 6 to 8 class legend with plain Bosnian labels, and a trend over 30 days with a delta. We use Sentinel-2 NDVI from Planetary Computer; only add NDWI-style water index if a clean band formula works. Colour-blind safe ramp, not their red-green.
5. Honest gaps: copy the pattern of explicit empty states ("map for this date not generated", "no parcel drawn") and show a satellite basemap fallback notice. Add cloud cover % of the scene next to every NDVI value, since they show none.
6. Work diary: dated notes with a small fixed category list (fertilizing, spraying, hoeing, irrigation, planting, harvest, other) and a timeline. Pure browser storage first, optional Supabase later. Do not store treatment doses.
7. Crop profile weights can feed a crop-choice screen they do not have: top zones per crop with the factor breakdown, confidence, and "what the satellite cannot see".
8. Alert kinds worth mirroring as simple computed banners: frost, heat, heavy rain, storm wind. Severity as three levels (info, warning, danger) tied to documented thresholds in `docs`, with the source of each threshold written next to it.

## 6. Unknowns

Server-side generation of reports and vision output; alert thresholds; satellite fusion and cloud masking; irrigation logic; plan and role enforcement; REA could not graph routes or requests (0 extracted), so API shapes above rest on text reading; meteo bundle only partly analysed; no runtime observation done.
