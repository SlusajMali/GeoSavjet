# Crop varieties knowledge base (research, 2026-11-18)

Scope: research and data only. No app code changed, nothing committed. Output file: `data-prep/config/varieties.json` (version 1).

## 1. Method

- Pages were opened with curl (Europe PMC full text, IOC World Olive Catalogue, OleaDB, VIVC, Texas A&M, Virginia Tech, UC ANR blog, UF/IFAS, Plantaže, agroznanje). No fetch helper agents were used.
- Every value in the JSON is `{value, unit, source_id, quote, confidence}`. A build script checks that each `quote` really occurs in the saved text of its source; the build stops if one does not. So no value is filled from memory.
- `confidence`: `izvor` = the source states the number or class directly. `procjena` = derived or weaker (garden website, grower statement, generic fruit-crop statement, estimate marked by the source itself). A `note` explains each one.
- Fahrenheit values were converted to Celsius and the note says so.
- Blocked or unreadable: HAL (Parker 2013 grape phenology table), CITA repository and MDPI direct links (pear and Prunus chill papers; the pear abstract was read through Crossref), Rutgers, MSU and Utah State frost tables, UC ANR node 128184 (all redirects end in "page not found"), the `efncp.org` olive PDF. Montenegrin journal full texts (Agriculture and Forestry, Agroznanje) were reachable only as abstracts.

## 2. Coverage

Varieties in the file: 40. Fields checked per variety: 15 (recorded in Montenegro, chill, chill class, heat requirement, bloom class, bud kill 10 %, bud kill 90 %, winter minimum, heat tolerance, harvest class, pollination, elevation, soil pH, drought tolerance, frost class). Share filled: 56 of 600 = 9 %.

| Species | Varieties | Recorded in Montenegro (sourced) | Fields filled |
|---|---|---|---|
| Vinova loza | 18 | 11 (Vranac, Kratošija, Krstač, Lisica, Razaklija, Bioka, Čubrica, Kadarun, Bratkovina bijela, Prokupac, Cabernet franc) | 20 of 270 (7 %) |
| Maslina | 11 | 5 (Žutica, Crnica, Istarska bjelica, Leccino, Maurino) | 25 of 165 (15 %) |
| Jabuka | 4 | 0 | 4 of 60 (7 %) |
| Kajsija | 7 | 0 | 7 of 105 (7 %) |
| Kruška, šljiva, dunja, breskva, trešnja, orah | 0 | 0 | species table only |

Species table (10 entries): vinova loza, maslina, jabuka, kruška, šljiva, dunja, breskva, trešnja, kajsija, orah. Species not covered at all: višnja, lijeska, smokva, nar, agrumi, kivi, malina, kupina, borovnica, jagoda. I did not check MONSTAT or data.gov.me for area per species, so the list of "species with real area" is not confirmed.

Honest reading: this is a starting base, not "hundreds of varieties". Most commercial-cultivar numbers come from Spain, Australia and the USA. They show how big the spread between varieties is, but they are not Montenegrin trials. Only the "recorded in Montenegro" field says where a variety is actually grown.

## 3. What is sourced (short)

- Olive: chill class, frost class and heat class for Leccino, Frantoio, Picual, Koroneiki, Arbequina, Coratina, Cornicabra, Maurino, Crnica (IOC catalogue). Leccino 104 Chill Portions (preprint). Damage begins below -7 °C, significant threat at -12 °C or lower (IOC). Crnica flowers in the last decade of May and ripens from early October (IOC sheet). Plantaže planted Leccino, Maurino, Istarska bjelica and Žutica at Ćemovsko polje because they resist low temperatures (grower statement, `procjena`).
- Grape: winter-hardiness class per international variety (Texas A&M, from Dami 2007): Merlot, Syrah, Sauvignon blanc very tender; Chardonnay, Cabernet Sauvignon, Pinot noir tender; Riesling, Cabernet franc moderately tender. Montenegrin survey counts (Sci Rep 2020, CC BY): Kratošija 106 samples, Vranac 76, Lisica 35, Razaklija 27, Krstač 22. Krstač ripens at the beginning of September in the Ćemovsko valley and is sensitive to grey rot (agroznanje summary).
- Fruit trees: bud-kill temperatures at bloom for apple, pear, peach, cherry (WSU values via Virginia Tech); chill ranges for apple, pear, peach, apricot, cherry, walnut, prune; seven apricot cultivars with 52 to 72 Chill Portions.
- Soil pH: only peach (6.0 to 7.5, UF/IFAS) and a generic fruit-crop range 5.5 to 7.0 (`procjena`).

## 4. Biggest gaps

1. No sourced per-variety winter hardiness, bud-kill temperatures, bloom class, heat requirement or elevation for any Montenegrin autochthonous variety (Vranac, Kratošija, Krstač, Žutica, local apples, pears and plums). The studies exist (Šebek on 12 Upper Polimlje apples with cold-resistance tests on 4; pear phenology in North Montenegro; plum flowering 26 March to 12 April) but only abstracts were reachable. Names seen only in search-result text and NOT in the JSON: apples Senabija, Arapka, Pasinka, Šarenika (Bijelo Polje, Šebek 2003). Next step: get the full texts from agricultforest.ac.me or the Biotechnical Faculty.
2. Grape heat requirement for flowering and veraison per variety: Parker 2013 (Agric. Forest Meteorol. 180:249) has about 100 varieties but HAL was blocked. Try the Lincoln University repository or ask for the PDF.
3. Plum (šljiva), quince (dunja), pear and peach commercial varieties: no cultivar-level chill or hardiness found; plum has one prune estimate, quince one garden website.
4. Cultivar chill tables of the UC Davis Fruit and Nut Center (the full per-cultivar list) could not be opened; only the short 2015 summary.
5. Elevation range per variety and drought tolerance: nothing sourced. Also no official Montenegrin recommended-variety list (sortna lista) was found, same as in the earlier agriculture report.

## 5. Variety suitability formula (transparent, to be built after the agronomist signs)

Label every output "procjena na osnovu literature" and show the source and quote on click. Use only values with `source_id`; a missing factor is skipped and the answer says "nema podataka", it is never guessed.

For one variety `v` at one place `p`:

1. Crop-level suitability `S_crop(p)` (0 to 1) from the existing model. It stays the base and a variety can only lower it or keep it.
2. Chill factor `C`: site chill in the same unit as the variety value (Chill Portions per winter from daily or hourly temperature, 30-year median and the 20th percentile winter). `C = 1` if the 20th percentile chill is at least the requirement, else `C = chill_p20 / requirement`, clipped at 0. If only a class exists (low, medium, high), map to the class limits from the same source and mark `procjena`.
3. Late-frost factor `F`: count years out of 30 in which the minimum temperature during the bloom window falls below the 10 % bud-kill temperature. `bloom window` = the species bloom time from the site's warm-up (variety bloom class shifts it earlier or later). `F = 1 - share_of_years_below_10pct`. With only the species-level value (the numbers in the species table), all varieties of the species get the same `F` and this factor does not separate varieties.
4. Winter-minimum factor `W`: `W = 1` if the 30-year absolute minimum is above the hardiness limit by at least 2 °C, `0` if below the limit, linear between. Use `hardiness_min_c` or the class limit (olive -7 °C damage, -12 °C significant threat; grape classes from Texas A&M).
5. Heat factor `H`: share of summers with the mean maximum above the variety heat tolerance (olive flower damage above 35 °C). Skip if no value.
6. Elevation factor `E`: 1 inside the recorded elevation range, falling to 0 within 200 m outside it. Skip if no range.
7. Soil pH factor `P`: 1 inside the sourced pH range, 0.5 within 0.5 pH units outside, 0 beyond. The soil layer is itself a global-model estimate (`procjena`).

Combination (the most limiting factor caps, like the existing crop rules):

`S_var = S_crop * min(C, F, W, H, E, P)` over the factors that have data, plus a column "factors used (n of 6)".

Rank only the varieties that are `recorded_in_montenegro` or whose origin is Montenegro; show other varieties under "nije zabilježena u Crnoj Gori, samo literatura". Never show a ranking when fewer than 3 factors are available; show the factor table instead.

All thresholds and the class limits are provisional until an agronomist confirms them ("privremene težine, čeka potvrdu agronoma").

## 6. Sources

Listed with URL and licence in `sources` of the JSON (18 entries). Licence is stated only for the Sci Rep, Plants, Frontiers and Agronomy papers (CC BY 4.0). The IOC catalogue, OleaDB, VIVC, Texas A&M, UF/IFAS and Virginia Tech pages state no reuse licence on the pages read, so quotes are short and cited, not copied in bulk.
