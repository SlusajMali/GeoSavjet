# Ekološka svijest: scroll-story content (10 slides)

Status: DRAFT for Vasilije, written 2026-10-31. No code, no Figma. Builds on `docs/research/2026-10-30-ekoloska-svijest-draft.md`.
Page text is Bosnian, Latin script, ijekavica. Structure labels are English.

## How to read this file

- One slide = one full-screen block in a scroll story (no "Next" buttons, smooth scroll, one idea per screen).
- Limits applied: headline at most 8 words, body at most 40 words, one real fact per slide with its exact source.
- Fact labels: **stvarni podaci** (measured or officially reported), **procjena** (scenario or model), **naši podaci** (our own calculation from open data; the method is stated).
- Motion rule for every slide: transform and opacity only, calm, one motion per slide, no scroll-jacking beyond the existing Lenis scroll. Reduced motion: final state shown at once, no counting, no drawing.
- "NC4" = Fourth National Communication and First Biennial Transparency Report of Montenegro to the UNFCCC, Ministry of Ecology, Sustainable Development and Northern Region Development, Podgorica, 2024 (cover date). Page numbers below are PDF page numbers (the PDF has 386 pages). The full PDF was downloaded and its text searched on 2026-10-31.
- Our own numbers (marked "naši podaci") were computed on 2026-10-31 from `C:\geosavjet-data\raw\raster\landcover.tif` (ESA WorldCover 2021 v200, 10 m, aggregated to our 100 m grid) inside the 23 municipality borders of `web/public/data/boundaries.json` (about 13 882 km², 1 388 199 cells). Script was a scratch file, not kept in the repo.

---

## Slide 1: ekoloska-drzava

- **Headline:** Zemlja koja je u Ustavu ekološka
- **Body:** Skupština je 1991. u Žabljaku usvojila Deklaraciju o ekološkoj državi, a član 1 Ustava danas navodi da je Crna Gora ekološka država. Ovdje nema hvalospjeva: samo šta zemlja ima, šta joj prijeti i odakle je koja brojka. (35 riječi)
- **Real fact:** The Montenegrin Parliament adopted the Declaration on the Ecological State in Žabljak on 20 September 1991. Constitution, Article 1: "Montenegro is a civil, democratic, ecological and the state of social justice, based on the rule of law." (English translation as published by Constitute.) Label: stvarni podaci.
  - Source 1: Government of Montenegro, "20 years of Ecological State of Montenegro: main challenges and living up to set goals", https://www.gov.me/en/article/108441--20-years-of-ecological-state-of-montenegro-main-challenges-and-living-up-to-set-goals (read 2026-10-31; states the 20 September 1991 date and place).
  - Source 2: Constitute Project, "Montenegro 2007 (rev. 2013)", Article 1, https://www.constituteproject.org/constitution/Montenegro_2013?lang=en (read 2026-10-31).
- **Motion:** The outline of Montenegro draws itself as one thin line (stroke-dashoffset, 1.6 s), then the year "1991" fades in beside it; headline reveals by words.
- **Data visual:** Montenegro outline from Natural Earth (already in `textures/vectors.json`), the same shape as the hero Earth zoom, so the story starts where the landing page ended.

## Slide 2: zasto-geosavjet

- **Headline:** Pitanje „gdje" zaslužuje stvarne podatke
- **Body:** GeoSavjet odgovara na pitanje gdje: gdje vinova loza, maslina ili voćka imaju najbolje uslove. Koristimo satelitske snimke, visinski model i klimu. Rezultat je karta zona s objašnjenjem, a odluku donosite vi. (33 riječi)
- **Real fact:** Our map is built from about 1,39 miliona ćelija veličine 100 × 100 m (jedan hektar svaka) unutar granica 23 opštine. Label: naši podaci (grid size from our export script `data-prep/scripts/02_export_raster.py`; cell count counted on 2026-10-31; inputs: ESA WorldCover 2021, Copernicus DEM GLO-30, Sentinel-2, WorldClim, borders from geoBoundaries; licences in `design/ASSETS.md`).
- **Motion:** A grid of small squares fades in by opacity in a diagonal wave and settles into the Montenegro shape; the caption "1 ćelija = 1 hektar" rises in with a 12 px translate and opacity.
- **Data visual:** Our suitability grid for one crop (for example vinova loza around Podgorica and the Zeta plain) shown cell by cell, calm blue-to-green ramp, colour-blind safe.

## Slide 3: sta-karta-zna

- **Headline:** Šta karta zna, a šta ne zna
- **Body:** Svaka oznaka je ili stvarni podatak, ili procjena, ili demo. Zona je polazna tačka, ne garancija. Uz svaki rezultat piše koliko smo sigurni i šta satelit ne vidi: tlo, vlasništvo, lokalni mraz. Udaljenost je vazdušna, ne po putu. (37 riječi)
- **Real fact:** In our own check of the olive map for Kolašin (2026-10-29), the unmasked model found 2 zones with 0,80 ha of good cells in total; after we masked canyon floors (cold-air pockets) it found none. We changed the map because a satellite cannot see frost. Label: naši podaci (internal check, not an official statistic).
  - Source: GeoSavjet internal report `docs/reports/2026-10-29-canyons.md`, section 3 "Kolašin olive". Open point: the report is internal; Vasilije decides whether this example may be shown publicly (see question 3).
- **Motion:** Three small text tags (STVARNI PODACI, PROCJENA, DEMO) slide in one after another (translateY 8 px + opacity); the "šta satelit ne vidi" line appears word by word.
- **Data visual:** Two small map crops of the Kolašin canyon, side by side, "bez maske" and "sa maskom", with the masked cells in a hatched pattern; or the real popup with its confidence row.

## Slide 4: malo-njiva

- **Headline:** Malo njiva, mnogo livada
- **Body:** Od korišćene poljoprivredne površine 94,6 odsto su livade i pašnjaci, a oranice 2,7 odsto. Satelit u cijeloj državi nalazi oko 1,3 odsto njiva. Zato je svaka plodna ravnica dragocjena i vrijedi je birati pažljivo. (35 riječi)
- **Real fact:** In 2023 utilised agricultural land was 263 522,3 ha; perennial meadows and pastures made 94,6%, arable land 2,7%, permanent plantings 2%, gardens 0,7%. Label: stvarni podaci (MONSTAT figures as reported in NC4; we did not open the MONSTAT table itself).
  - Source: NC4 (Ministry of Ecology, Sustainable Development and Northern Region Development, 2024), PDF p. 70, https://cdn.climatepolicyradar.org/navigator/MNE/2024/montenegro-biennial-transparency-report-btr1-national-communications-nc4_9f6fc91e019a1fb40c5ef1ec9eafea69.pdf (accessed 2026-10-31).
  - Our satellite figure: cropland (WorldCover class 40) averages 1,29% of the land inside the 23 borders. Label: naši podaci. The two numbers measure different things (share of farmland vs share of all land), so the slide must say so in a small note.
- **Motion:** One horizontal bar splits into its parts (scaleX from the left, 700 ms, ease-out); the small 2,7% segment is drawn last and gets a thin leader line.
- **Data visual:** Stacked bar of the 2023 farmland split (MONSTAT via NC4) above a muted land-cover map with only cropland cells lit (ESA WorldCover class 40), so the visitor sees how few and where.

## Slide 5: klima

- **Headline:** Posljednja decenija bila je najtoplija
- **Body:** Od 1981. svaka decenija je bila toplija od prethodne. To znači drugačije uslove nego prije za vinovu lozu, maslinu i voćke. Zato naše karte uključuju i klimu, a ne samo nadmorsku visinu i nagib. (34 riječi)
- **Real fact:** Montenegro's mean annual air temperature in 2011 to 2020 was +1,7 °C above the 1961 to 1990 normal; since 1981 each decade has been warmer than the last. Label: stvarni podaci (Hydrometeorological and Seismological Service data as reported in NC4).
  - Source: NC4, PDF p. 251, same URL as slide 4 (accessed 2026-10-31).
- **Motion:** Number counts up from 0,0 to +1,7 °C (tabular figures, 1.2 s, ease-out); a thin horizontal baseline "1961–1990" stays still while a second line rises above it (translateY).
- **Data visual:** Preferred: bars per decade drawn from the IHMS table that NC4 prints (needs Vasilije's OK to extract it, see question 4). Fallback from our own data: the WorldClim temperature surface we already use in `climate_1km.tif`, labelled honestly as the 1960 to 1990 baseline ("kako je bilo", not "kako je sad").

## Slide 6: navodnjavanje

- **Headline:** Svaka kap vode računa
- **Body:** Kiša često stigne kao pljusak i otekne prije nego dođe do korijena. Zato državni izvještaj preporučuje navodnjavanje kap po kap i skupljanje vode u kišnijim periodima. Toplije godine znače veću potrebu za vodom. (35 riječi)
- **Real fact:** NC4 warns of higher irrigation needs under warmer scenarios and lists efficient irrigation, drainage and water collection during wetter periods, and drip irrigation for vines, as farm measures; it also notes that water is often lost through surface runoff before it infiltrates to root depth. Label: stvarni podaci (recommendations and observations of the report authors, not our own advice).
  - Source: NC4, PDF pp. 281, 283 and 284, same URL as slide 4 (accessed 2026-10-31). Slide 9 reuses the measures list; keep slide 9 on soil sampling and fertiliser so the two do not repeat.
  - **Changed 2026-10-31 on Vasilije's decision:** the olive-moves-north slide (17% to 30,2%) was dropped because olives do not survive northern winters (frost below 0 °C). No olive-north claim is made anywhere on the page.
- **Motion:** A single drop line: a thin vertical line draws down (stroke-dashoffset) to a root-depth marker while the runoff curve peels away to the side; no counting.
- **Data visual:** None invented. Quiet diagram only (surface, root zone, runoff arrow), drawn from the NC4 sentence; optional small crop of our result map labelled "navodnjavanje nije uračunato u ocjenu".

## Slide 7: voda

- **Headline:** Skadarsko jezero mijenja veličinu s godišnjim dobom
- **Body:** Skadarsko jezero, najveće u Balkanu, mijenja površinu od 360 do 500 km², zavisno od godišnjeg doba i kiše. Tri petine pripada Crnoj Gori. Kiša često stiže kao pljusak i otekne prije nego dođe do korijena. (36 riječi)
- **Real fact:** Lake Skadar, the largest lake in the Balkans, has a surface area that fluctuates between 360 and 500 km² depending on the season and rainfall; three-fifths of its surface belongs to Montenegro. Label: stvarni podaci.
  - Source: NC4, PDF pp. 55 and 58 (also p. 98: "between 360 km² and 500 km² depending on the water level"), same URL as slide 4 (accessed 2026-10-31). The runoff sentence ("Water is often lost through surface runoff before it has time to infiltrate the soil to the depth of plant roots") is from NC4 p. 284.
  - Not verified: the Ramsar Information Sheet for site 784 and UNESCO pages returned errors (HTTP 502, 403) on 2026-10-31, so no Ramsar or UNESCO figures are used.
- **Motion:** Two stacked images of the lake (low and high water) cross-fade with opacity, driven slowly by scroll; the figures "360" and "500" fade in at the matching moments.
- **Data visual:** Skadar water extent from Sentinel-2 (a water index, one image from late winter or spring and one from late summer or early autumn). Not built yet; needs one Earth Engine export. Fallback with data we already have: ESA WorldCover permanent water (class 80), which covers 2,05% of Montenegrin land in our grid (naši podaci), shown as one still.

## Slide 8: suma-i-priroda

- **Headline:** Šuma je bogatstvo koje treba čuvati
- **Body:** Oko 59 odsto zemlje pokriva šuma, a 13,41 odsto je pod zaštitom, uključujući pet nacionalnih parkova. Požari su dio slike. Naša karta pokazuje gdje je šuma, ali ne predviđa gdje će gorjeti. (35 riječi)
- **Real fact:** In 2005 to 2015 Montenegro had around 800 large forest fires that damaged or destroyed more than 18 000 ha of forest. Label: stvarni podaci (as reported in NC4; the report attributes the fires to climate-induced conditions).
  - Source: NC4, PDF p. 41, same URL as slide 4 (accessed 2026-10-31).
  - Supporting numbers in the body: 13,41% of the territory protected, five national parks (Durmitor, Lake Skadar, Lovćen, Biogradska Gora, Prokletije): NC4 PDF p. 60. Forest share: our WorldCover tree-cover share averages 59,04% inside the 23 borders (naši podaci); NC4 PDF p. 101 gives 59,9% from the 2010 National Forest Inventory (stvarni podaci, older). The two agree within one percentage point.
  - Tone check: no scare numbers beyond this one, no worst-year figure, no projection.
- **Motion:** Tree-cover layer fades in over the outline (opacity only); the 59% figure counts up; the five park names appear as a quiet list.
- **Data visual:** ESA WorldCover tree cover (class 10) in one green on the dark base. Optional second layer: national park outlines from OSM, if they are in the Geofabrik extract we already hold (not checked).

## Slide 9: sta-mozete-vi

- **Headline:** Šta može zemljoradnik, a šta svako od nas
- **Body:** Zemljoradnik: sorte otpornije na vrućinu i đubrivo tek koliko treba. Svako: prije sadnje uzmite uzorak zemlje i pitajte savjetodavnu službu, a odluku o sadnji ne prepuštajte samo karti. (31 riječ)
- **Real fact:** The national climate report lists these farm measures: "improvement of irrigation systems in terms of efficient water use, drainage and water collection during wetter periods, as well as the introduction of varieties resistant to higher temperatures"; for vines it names drip irrigation. A separate EEA country profile notes extensive nitrate use in some parts of the country and a steadily increasing area under organic farming. Label: stvarni podaci (recommendations of the report authors, not our own advice).
  - Source 1: NC4, PDF pp. 281 and 283, same URL as slide 4 (accessed 2026-10-31).
  - Source 2: European Environment Agency, "Europe's environment 2025: Montenegro", published 2025-09-29, https://www.eea.europa.eu/en/europe-environment-2025/countries/montenegro/ (accessed 2026-10-31; page text is partly truncated, only complete sentences used).
  - "Uzorak zemlje i savjetodavna služba" is our own advice (common sense, no source) and is worded as advice, not as a fact.
- **Motion:** Three short lines reveal one by one (opacity + translateY 10 px, 120 ms stagger); no icons, no emoji.
- **Data visual:** The real "Šta satelit ne vidi" checklist from the result popup, shown as a plain list next to a small crop of a result map. It ties the story back to the app.

## Slide 10: izvori

- **Headline:** Izvori i zahvalnice
- **Body:** Svaka brojka na ovim stranama ima izvor. Naše izračune možete provjeriti, a odluku o sadnji uvijek donosi čovjek. (19 riječi)
- **Real fact:** Not applicable (this slide lists sources). Show the list below as a quiet two-column text block; each line is a link.
- **Motion:** Lines fade in as a block (single opacity transition); the Earth image fades up behind it. Nothing moves after that.
- **Data visual:** None. Optional: the small hero Earth, static, so the story ends where it began.

### Source list (to print on slide 10)

All accessed 2026-10-31 unless stated.

1. Ministry of Ecology, Sustainable Development and Northern Region Development of Montenegro (2024). *Fourth National Communication and First Biennial Transparency Report of Montenegro to the UNFCCC.* Podgorica. https://cdn.climatepolicyradar.org/navigator/MNE/2024/montenegro-biennial-transparency-report-btr1-national-communications-nc4_9f6fc91e019a1fb40c5ef1ec9eafea69.pdf (slides 4 to 9).
2. European Environment Agency (2025). *Europe's environment 2025: Montenegro.* https://www.eea.europa.eu/en/europe-environment-2025/countries/montenegro/ (slide 9).
3. Government of Montenegro. *20 years of Ecological State of Montenegro.* https://www.gov.me/en/article/108441--20-years-of-ecological-state-of-montenegro-main-challenges-and-living-up-to-set-goals (slide 1).
4. Constitute Project. *Montenegro's Constitution of 2007 with Amendments through 2013*, Article 1. https://www.constituteproject.org/constitution/Montenegro_2013?lang=en (slide 1).
5. Zanaga, D. et al. (2022). *ESA WorldCover 10 m 2021 v200.* doi:10.5281/zenodo.7254221 (CC BY 4.0), via https://developers.google.com/earth-engine/datasets/catalog/ESA_WorldCover_v200 (slides 2, 4, 7, 8; the class table was read on 2026-10-31).
6. geoBoundaries gbOpen MNE ADM1, ODbL, source OpenStreetMap contributors: https://www.geoboundaries.org/api/current/gbOpen/MNE/ADM1/ (borders used in our own calculations).
7. Copernicus DEM GLO-30, Copernicus Sentinel-2, WorldClim 1.4: as listed with licences in `design/ASSETS.md`.

### Credit line (from `design/ASSETS.md`, verbatim)

> Zemlja: NASA Earth Observatory (Blue Marble Next Generation, Black Marble 2016, Blue Marble oblaci). Crna Gora iz orbite: sadrži izmijenjene Copernicus Sentinel podatke 2025. Granice: Made with Natural Earth. Satelit: NASA 3D Resources (Landsat 8).

Gap to close before shipping (from the rows in `design/ASSETS.md`, not invented here): that credit line does not yet name geoBoundaries and OpenStreetMap contributors (ODbL, attribution required), ESA WorldCover (CC BY 4.0, citation required), Copernicus DEM (DLR / Airbus Defence and Space credit), and WorldClim (Hijmans et al. 2005, CC BY-SA 4.0). Suggested added line for slide 10:

> Granice opština: geoBoundaries (ODbL), © OpenStreetMap contributors. Pokrivenost zemljišta: ESA WorldCover 2021 (CC BY 4.0). Visinski model: Copernicus DEM, © DLR e.V. i © Airbus Defence and Space GmbH, uz podršku Evropske unije i ESA. Klima: WorldClim (Hijmans i dr., 2005).

---

## Left out on purpose

- Climate projections (warming by 2040, less rain by 2070): in NC4 but scenario-dependent and alarming; not needed for the story.
- Water losses in public supply, worst-year fire statistics, 2010 flood damage: real but tone-heavy.
- Tara canyon "deepest in Europe", Durmitor and Ramsar figures: the UNESCO and Ramsar pages could not be opened (HTTP 403 and 502) and secondary sources disagree on numbers, so none is used.
- Pesticide use per hectare (EEA): no comparison could be verified.
- Any political comment, any "we are saving the planet" claim, any promise that the app improves yields.

## Decisions by Vasilije (2026-10-31)

1. Olive-north slide: dropped (olives do not suit northern winters). Replaced by slide 6 "navodnjavanje".
2. Voice: "vi" for all ten slides, respectful and warm.
3. Slide 3: the internal Kolašin frost check may be shown publicly.
4. Slide 5: decade-by-decade temperature bars from NC4 Table 48 (PDF p. 252, printed p. 251). DONE: values in `design/archive/ekoloska-temperature-decades.json` (deviation from the 1961-1990 normal of 10,42 °C: 61-70 +0,14; 71-80 -0,23; 81-90 +0,09; 91-00 +0,56; 01-10 +1,10; 11-20 +1,70; 21-23 +2,02). Label stvarni podaci. Caveats to print: 21-23 is only three years; NC4 p. 249 says 1991-2000 averaged +1,1 °C (station table 47), which conflicts with Table 48, so we use Table 48 only and say so in a small note.
5. Slide 7: use the existing water layer (Skadarsko, `web/public/data/water/`) and ESA WorldCover permanent water as a still. No new Earth Engine export now.

## Story motion (brief from Vasilije, 2026-10-31)

The page is a story told in the front; the rest sits behind and follows the topic so the visitor learns from it. Transitions between slides must feel seamless, "grab and go": no hard cuts, scroll carries one slide into the next. One background object (Earth, then the Montenegro outline, then the data layer for the slide) travels and transforms with scroll progress, transform and opacity only. Detailed motion spec to be written (design/motion.md) after the three open questions are answered.
