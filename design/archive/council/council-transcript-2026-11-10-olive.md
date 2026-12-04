# LLM Council: olive groves capped by the forest rule (2026-11-10)

Source: docs/reports/validation-2026-11.md, section 1.5.

## Framed question
Crop score = climate/terrain factors, capped by an ESA WorldCover land-cover factor. 92 % of OSM olive-grove cells are "tree cover" (factor 0.35), so only 5 % of real grove area is "pogodno" (lift 0.33); the climate+terrain-only model puts 81 % in "pogodno" (AUC 0.89). Options: (a) accept tree cover below some elevation / on terraces for tree crops (0.8-1.0); (b) OSM orchard/olive polygons get factor 1.0; (c) leave it and explain on the page. Which should the owner pick?

## Advisor responses
Anonymization map for peer review: A = Expansionist, B = Contrarian, C = Executor, D = First Principles, E = Outsider.

**Contrarian (B):** (a) with a threshold fixed from olive frost/climate limits before looking at results, factor 0.7, label "procjena: drvenasti pokrivač može biti maslinjak ili šuma, provjeri na terenu", keep the cap on steep untouched forest; plus (c). Reject (b): circular, depends on OSM completeness (Bar/Ulcinj glow, Herceg Novi doesn't). (c) alone is negligence. Risk of (a): rescues macchia/oak/pine and reads as "clear forest, plant olives".

**First Principles (D):** The question is wrong. The land-cover factor fuses physical suitability and land availability; validating on existing groves punishes land that is in use. Score = climate + terrain only (AUC 0.89, not circular). Land cover becomes a separate layer: hard mask only for built-up and water; tree/shrub/grass as a label "teren pod drvećem: možda već zasad, možda šuma; provjeri na terenu"; OSM groves as a label, not a score bump; popup explains satellite limits. Skip (a).

**Expansionist (A):** (a)+(b) and more: "expand next to proven groves" framing, an "abandoned groves? (procjena)" layer, OSM "help map it" list, report the WorldCover error to ESA, NDVI seasonality (evergreen olive vs deciduous forest) to drop the cap later, open dataset to recruit an agronomist.

**Outsider (E):** (b)+(c), narrow (a) only after an agronomist (maslina only, below ~400 m, procjena label). A farmer shown "nepogodno, 35 bodova" on his own grove stops trusting the site. Popup sentence: "Sa satelita maslinjak izgleda kao šuma, pa ga model ne vidi uvijek kao obradivo zemljište." Keep "lift", "AUC", "land-cover factor" off the page; avoid the word "circular".

**Executor (C):** (b)+(c) now, (a) parked for the agronomist. Rasterize OSM orchard/olive polygons to the 100 m grid (~20 lines rasterio), factor 1.0 there, rerun build + 20_validate_crops.py, quote AUC 0.89, popup label "postojeći zasad (OSM, stvarni podaci)". Half a day. Spot-check Bar/Ulcinj for patchy OSM.

## Peer reviews (5)
- All five reviewers rated D (First Principles) strongest: it names the root cause and keeps the honest number without circularity.
- Biggest blind spot: A (4 reviewers: scope creep, ignores forest-clearing risk); C (1 reviewer: (b) only fixes mapped groves).
- Missed by all:
  - Other crops: does the 0.35 cap also hurt vinova loza, šljiva, jabuka? Check every crop before choosing a fix (4 of 5 reviewers).
  - Ground truth quality: OSM polygons may be coarse (forest edges inside), old, or abandoned; WorldCover accuracy on terraces unchecked; spot-check a sample against imagery.
  - Mixed 100 m cells: use the fraction of tree/crop pixels instead of the dominant class.
  - AUC 0.89 may be inflated: background cells are country-wide, so coast vs mountains separates easily; test inside coastal opštine and on held-out regions (e.g. tune on Bar/Ulcinj, test on Herceg Novi).
  - Legal mask: national parks, Natura 2000, forest law on clearing.
  - Frost pockets / canyons (known Kolašin issue) would show more if the cap is dropped.
  - The NDVI 2025/2026 layers already exist and could separate evergreen olive from forest now.

## Chairman synthesis
See the verdict in council-report-2026-11-10-olive.html (same text).

**Where the council agrees:** (c) alone is not enough; 5 % on the olive coast is a wrong map, not a caveat. Climate+terrain AUC 0.89 is the number to quote. (a) as an invented elevation rule is risky (forest false positives, "clear forest" message) and needs an agronomist. OSM groves deserve a visible "postojeći zasad (OSM, stvarni podaci)" label. Jargon stays off the page.

**Where the council clashes:** (b) as a score change vs as a label. Executor/Outsider: fastest trust fix for the farmer. Contrarian/First Principles: circular, rewards OSM-mapped places only. Also: patch the factor (a/b) vs change the model (D).

**Blind spots caught:** other crops under the same cap; OSM and WorldCover quality; mixed cells; possible AUC inflation from country-wide background; protected areas and forest law; Kolašin frost pockets; NDVI already in hand.

**Recommendation:** Take D's structure. Score = climate + terrain. Land cover is no longer a cap: built-up and water stay a hard mask, and (new) protected areas get a label. Tree cover becomes a "provjeri na terenu" label in the popup. OSM groves get the "postojeći zasad" label, not a score bump. Add the (c) sentence on the popup. Apply this to every crop, not only maslina. Park (a). Treat NDVI seasonality as the next real discriminator. Before shipping, run two checks: validation inside coastal opštine only, and a Kolašin canyon frost check.

**One thing first:** Rerun 20_validate_crops.py with the land-cover cap off for ALL crops, testing inside coastal opštine only, and compare with the current numbers. That shows whether D's model holds up before anything changes on the site.
