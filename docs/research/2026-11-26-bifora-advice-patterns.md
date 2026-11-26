# Bifora advice patterns (public material only), 2026-11-26

Scope: public pages only. Read directly: the Bifora landing page and FAQ, and one trade article about it. Not read: the app itself (login), `meteo.bifora.net` map, App Store / Google Play listings, YouTube. Everything below that is not on those two pages is "nije viđeno". Quotes are short and linked. Nothing was copied beyond that.

Sources
- S1: https://bifora.net/?lang=en (landing page, features, "Kako radi", FAQ, packages)
- S2: https://agrosmart.net/2026/04/14/bifora-digitalna-poljoprivreda-ai-platforma/ (trade article, 2026-04-14, vendor-friendly, no independent accuracy test found)

Public material is thin on how advice is worded inside the app. The landing page shows the promise and the structure, not real report text. No second reference was read; the team lead allowed that only if Bifora was thin, and it is: see the last section for suggested follow-up.

## What Bifora presents, one line per feature

| Feature | What it does | How it explains it to the grower | Source |
|---|---|---|---|
| Headline promise | Joins forecast, satellite, sensors, AI agronomist | "Znajte šta se dešava na vašoj parceli. I šta da uradite dalje." Two halves: state, then next action | S1 |
| Four-step flow | Collect, analyse, daily report, action | "Bifora ne ostavlja vas da tumačite grafikone." Sells a conclusion, not charts | S1, S2 |
| Agro forecast, 16 days | Own hybrid model, about 3 km, refreshed 3x daily (vendor claim) | Plain list of agro variables per parcel: min temp at 5 cm, soil temp and moisture at 25 cm, evaporation, vapour deficit, growing degree sum, heat stress, sunshine | S1, S2 |
| Ground frost | Min temperature at 5 cm height, "precizna verovatnoća pojave prizemnog mraza" | A probability, not a yes/no | S1 |
| Rain radar | Live radar over the parcel, separate map `meteo.bifora.net` | Map layer; cited as input to delay watering and treatments | S1 |
| Satellite view | Parcel map by zones, four layers | "četiri jasna sloja bez nejasnih skraćenica": vigour, chlorophyll/nitrogen, crop moisture, drought stress. Each layer has a one-line question it answers ("gde usev napreduje ujednačeno, a gde zaostaje") | S1 |
| Irrigation advice | "kada i koliko zalivati" or "kada odložiti" because of rain and wind | From soil moisture, daily evaporation, radar rain, forecast. Water saving "do 50%" is a vendor claim | S1, S2 |
| Early warnings | Frost, heat stress, drought, disease | "dok još imate vremena da reagujete". Lead time is the selling point. Disease rule details: nije viđeno | S1, S2 |
| Daily agronomic report | Every day: "opšte informacije, rizike i konkretne predloge" | Three-part structure: general info, risks, concrete suggestions. Actual report text: nije viđeno | S1 |
| Work diary | Records treatments, irrigation, feeding, sowing, tillage | Used to compare "preporuke sistema sa stvarno urađenim" and give history for the AI. Entry form fields: nije viđeno | S1 |
| AI chat | Knows parcel history, answers in natural language | Message quota by package (500 / 1000 / 5000 a month). Answer quality: nije viđeno | S1 |
| AgroVision camera | Daily photo analysis for disease and stress | Hardware, Pro package | S1 |
| SensorNod | Solar sensor station, can drive a pump | Hardware, Pro package | S1 |
| Crop selection / planting advice | Nije viđeno. Nothing on landing page or article about choosing a crop or planting date | , | S1, S2 |
| Per-crop profiles, variety advice | Nije viđeno | , | , |
| Confidence / limits wording | Nije viđeno. No stated confidence, no "what we cannot see" on the landing page | , | , |
| Pricing | Basic from 20 EUR a month (no hardware), Pro, Enterprise on request | Not relevant to us | S1 |

## Patterns worth taking (not content to copy)

1. State then action in one pair: what is happening, then what to do next.
2. Daily report fixed in three parts: info, risks, suggestions. Readers learn where to look.
3. Warnings sold on lead time ("while you still have time"), expressed as a probability.
4. Each satellite layer is named by the question it answers, not by an index name.
5. Weather advice is tied to work decisions (delay watering and treatments because of rain and wind), not only to numbers.
6. Diary compared against the system's recommendation.

## Gap list: what GeoSavjet lacks

Our baseline (from the two specs): suitability grid per crop with factor breakdown, popup being reworked to verdict + risk + week block + save button (2026-11-26 redesign), Moja parcela with NDVI, frost/heat alerts, disease rules (Mills, FAO, UC IPM), FAO-56 irrigation for 7 crops, "Zalio sam", diary and daily report planned for wave 3, GEO assistant planned.

| Gap | Free data possible? | Without invented doses or products? |
|---|---|---|
| Frost probability for the week at the clicked spot, not only a yes/no | Yes. `fetchEnsembleTmin` (Open-Meteo ensemble) already gives member share | Yes. Pure probability text, no action beyond "pratite prognozu" |
| Zone question per satellite layer (a one-line "gdje zaostaje" read-out of NDVI zones) | Yes. Sentinel-2 NDVI; only vigour. Chlorophyll/N and leaf moisture layers need other bands/indices (NDRE-like, NDWI): possible from Sentinel-2 but not built | Vigour: yes. N layer: only as "zona zaostaje", never "prihranite" |
| Daily report fixed as info / risks / suggestions | Yes, template from `parcelday.ts` | Yes if suggestions are limited to work timing, watering amounts from FAO-56 for the 7 older crops, and "pitajte savjetodavca" |
| Soil temperature and moisture advice (depth 25 cm) | Open-Meteo has soil temperature and moisture series in the feed | Show values and trend; thresholds for planting/field work are unsourced, so no action line yet |
| Evaporation / vapour deficit as irrigation inputs | Yes (ET0 from Open-Meteo, already in the water balance) | Yes, amounts in mm from FAO-56 only |
| Growing degree sum per crop | Yes from Open-Meteo temps; `gdd_base_c` per crop needs a source | Show sum only; phase names need source |
| Delay-work advice (rain/wind window) | Yes, wind and rain in feed; our week block has dry-day rule (project choice) | Yes; label threshold "privremeno" |
| Diary compared with advice ("preporučeno vs urađeno") | Yes, local diary + `Zalio sam` vs computed water need | Yes; amounts are the farmer's own entry, app never suggests product or dose |
| Longer forecast than 7 days | Open-Meteo gives 16 days, quality drops after day 7 | Yes if shown as "manje pouzdano" |
| Planting window per crop and region | No free sourced dataset in repo; needs agronomist or Montenegrin extension sources | Not without a source. Keep omitted |
| Care calendar (pruning, feeding, harvest) | Same: unsourced | Not without a source |
| Frost protection actions | Unsourced (FAO 2005 original not read) | Not without a source |
| Camera / sensors / pump control | Hardware | Out of scope |
| Crop selection from the site's own grid | Already ours; Bifora shows nothing comparable | , |

Observation: Bifora's public material does not answer "where should I plant what". Our suitability map is a different product there. The part to learn from is how a verdict becomes a short action pair, and the daily report structure.

## Top 5 additions for the crop-selection result screen, right panel

Ranked by value, all doable with data already in the repo or Open-Meteo, no doses or products.

1. **State and action pair at the top.** One verdict line followed by one "Šta uraditi" line ("Provjerite pH uzorkom prije sadnje", "Pratite prognozu od 15. aprila"). Mirrors Bifora's "šta se dešava, šta da uradite dalje". Already in the 2026-11-26 design; keep the action line mandatory, never a bare grade.
2. **Frost as a probability, with a date.** "Kasni mraz poslije 15. aprila pogađa ovo mjesto u oko N % godina." Same idea as Bifora's frost probability, using our ERA5-Land 1991-2020 share and the ensemble for this week. Gate: crops with a late-frost key.
3. **"Ova sedmica ovdje" block in three lines in fixed order:** work days, frost/heat risk, water. Based on `loadParcelFeed` and `buildParcelDay`. Express as "očekuje se / moguće", lead time in days (Bifora sells exactly this lead time).
4. **Limiting factor named as a question answered.** Instead of factor bars first, one line: "Šta ograničava ovu kulturu ovdje: zima (hladne jedinice), voda, tlo, nagib". Selection rule from the redesign spec, text from `explain/advice.ts`. Bars and numbers stay folded under "Zašto ova ocjena".
5. **"Sačuvaj kao moju parcelu" leading into the daily report.** Close the loop: after save, Moja parcela shows info / risks / suggestions, plus the diary compared to the water need once wave 3 exists. This is Bifora's daily-report habit, built from our own pieces. Add a one-line preview of what the saved parcel will give ("svaki dan: vrijeme, mraz, voda, snimak").

Not in the top 5 on purpose: planting window and care calendar (valuable but unsourced; the honest route is a sourcing task with an agronomist), N and chlorophyll satellite layers (needs an indices decision and validation), AI chat (stays template until a sourced corpus exists).

## Limits of this research

- Bifora's app and `meteo.bifora.net` were not opened; report wording, warning thresholds, and disease rules are therefore "nije viđeno".
- Claims such as "3 km, 16 days", "up to 50% water saved", "AI agronomist" are vendor statements, no independent evaluation found.
- No second reference (xarvio, FieldView, Agrivi, AgroSens, eSavjetnik) was read in depth; web search showed they exist. Worth a short follow-up on AgroSens (free, Serbian, shows disease news only for the crops the farmer planted) and the Croatian eSavjetnik (official advice and pest alerts), both closer to a free student project than Bifora.
