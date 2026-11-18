# Crop varieties knowledge base (research, 2026-11-18)

Scope: research and data only. No app code changed, nothing committed. Output file: `data-prep/config/varieties.json` (version 1).

## 1. Method

- Pages were opened with curl (Europe PMC full text, IOC World Olive Catalogue, OleaDB, VIVC, Texas A&M, Virginia Tech, UC ANR blog, UF/IFAS, Plantaže, agroznanje). No fetch helper agents were used.
- Every value in the JSON is `{value, unit, source_id, quote, confidence}`. A build script checks that each `quote` really occurs in the saved text of its source; the build stops if one does not. So no value is filled from memory.
- `confidence`: `izvor` = the source states the number or class directly. `procjena` = derived or weaker (garden website, grower statement, generic fruit-crop statement, estimate marked by the source itself). A `note` explains each one.
- Fahrenheit values were converted to Celsius and the note says so.
- Blocked or unreadable: HAL (Parker 2013 grape phenology table), CITA repository and MDPI direct links (pear and Prunus chill papers; the pear abstract was read through Crossref), Rutgers, MSU and Utah State frost tables, UC ANR node 128184 (all redirects end in "page not found"), the `efncp.org` olive PDF. Montenegrin journal full texts (Agriculture and Forestry, Agroznanje) were reachable only as abstracts.

## 2. Coverage (round 2, same day)

Varieties in the file: 97 (was 40). Fields checked per variety: 16 (the 15 of round 1 plus site climate). Share filled: 224 of 1 552 = 14 % (was 9 %). Sources: 30 (was 18). Every quote is still machine-checked against the saved page text.

| Species | Varieties | Recorded in Montenegro (sourced) | Fields filled |
|---|---|---|---|
| Šljiva | 31 | 21 (20 autochthonous North Montenegro cultivars with altitude of the sampled tree and 4-year bloom and harvest dates, plus Požegača) | 91 of 496 (18 %) |
| Jabuka | 18 | 14 (14 autochthonous cultivars, Pljevlja, Žabljak, Mojkovac, Petnjica, Rožaje) | 45 of 288 (16 %) |
| Kruška | 12 | 12 (12 autochthonous cultivars, Upper Polimlje) | 35 of 192 (18 %) |
| Vinova loza | 18 | 11 | 21 of 288 (7 %) |
| Maslina | 11 | 5 | 25 of 176 (14 %) |
| Kajsija | 7 | 0 | 7 of 112 (6 %) |
| Dunja, breskva, trešnja, orah, agrumi, lijeska, smokva, nar, kivi, borovnica | 0 | 0 | species table only |

Species table: 16 entries. Still missing: višnja, malina, kupina, jagoda (no opened source with numbers; UMass small-fruit pages were blocked and the sour-cherry search gave only a vendor figure of -30 C, not opened).

### Which species matter (MONSTAT, 2024 crop production release)

MONSTAT publishes production in tonnes per species, not area per species. Total production 2023 and 2024 (t): plums 8 517 and 16 432, apples 6 164 and 8 717, mandarins 2 987 and 4 392, pears 1 719 and 2 646, olives 684 and 2 148, peaches 905 and 735. Area: plantation vineyards 2 617 ha (2023) and 2 673 ha (2024); orchards 2 613 ha (2023) and 6 762 ha (2024). The orchard jump looks like a survey-frame change (extensive orchards 1 168 to 3 703 ha), so do not read it as real growth. Trešnja, višnja, kajsija, orah, smokva, lijeska are not listed in the tables I read. Ranking by tonnes: šljiva, jabuka, mandarina, kruška, maslina, breskva; so plum and apple are the species where variety advice matters most, which is where the new data is. The same Šebek paper says Montenegrin plum is Požegača 35 %, introduced and newly bred 15 %, autochthonous 50 %.

Honest reading: the autochthonous plum, apple and pear cultivars now have sourced place (north Montenegro), plum altitude and bloom dates, and relative bloom and ripening class. They still have no sourced chill, bud-kill temperature or winter hardiness, because the studies measured phenology and fruit traits only. One apple paper says autochthonous cultivars are "otpornije na mraz" (more frost resistant) in its introduction; that is a general claim, so it is not stored as a value.

## 3. What is sourced (short)

- Olive: chill class, frost class and heat class for Leccino, Frantoio, Picual, Koroneiki, Arbequina, Coratina, Cornicabra, Maurino, Crnica (IOC catalogue). Leccino 104 Chill Portions (preprint). Damage begins below -7 °C, significant threat at -12 °C or lower (IOC). Crnica flowers in the last decade of May and ripens from early October (IOC sheet). Plantaže planted Leccino, Maurino, Istarska bjelica and Žutica at Ćemovsko polje because they resist low temperatures (grower statement, `procjena`).
- Grape: winter-hardiness class per international variety (Texas A&M, from Dami 2007): Merlot, Syrah, Sauvignon blanc very tender; Chardonnay, Cabernet Sauvignon, Pinot noir tender; Riesling, Cabernet franc moderately tender. Montenegrin survey counts (Sci Rep 2020, CC BY): Kratošija 106 samples, Vranac 76, Lisica 35, Razaklija 27, Krstač 22. Krstač ripens at the beginning of September in the Ćemovsko valley and is sensitive to grey rot (agroznanje summary).
- Fruit trees: bud-kill temperatures at bloom for apple, pear, peach, cherry (WSU values via Virginia Tech); chill ranges for apple, pear, peach, apricot, cherry, walnut, prune; seven apricot cultivars with 52 to 72 Chill Portions.
- Soil pH: only peach (6.0 to 7.5, UF/IFAS) and a generic fruit-crop range 5.5 to 7.0 (`procjena`).

- Round 2, plum: 20 autochthonous cultivars (Petrovača, Mednica, Kapavac, Grkaja, Crvena ranka, Mudara, Belošljiva, Crnošljiva, Šara, Metlaš, Crvena durgulja, Plavski piskavac, Turgulja, Piskavac, Komperuša, Mudovalj, Dronga, Dupljanka, Jesenka, Trnovača) with the altitude of the sampled tree (601 to 1 180 m) and 2010-2013 mean first, full and end of flowering and harvest date (flowering starts 26 March to 12 April, harvest 13 July to 18 September). Frost: one natural frost of -5.0 C on 29 March 2019 at full flowering in Plovdiv damaged 12 % of Stanley buds, 56 % of Čačanska najbolja, 6 % of Tita and 100 % of several others (relative sensitivity, one event).
- Round 2, apple and pear: 14 apple cultivars with UPOV bloom and ripening scores (Petrovača earliest, early August; Zukvača and Ljutača ripen early November) and 12 pear cultivars with first-flowering date (26 April to 5 May) and ripening group (late July to October).
- Round 2, other species: fig minimum 15 F (-9.4 C), pH 6 to 7.5 (Rutgers); pomegranate hardy to 12 F (-11 C), 7 F for hardier types, pH 5.5 to 7.2 (UGA); mandarin (Satsuma) 20 F (-6.7 C) mature, 15 to 16 F on trifoliate rootstock (UC); hazelnut pH 6 to 7 (BC guide); kiwi pH 5.6 to 6.5 (OSU); northern highbush blueberry 800 to 1 000 chill hours (UC).
- The Vranac synonyms (Vranac krstač, crmnička loza, Vranac crmnički) and the Podgorica growing-season temperature of 23.0 C (2011-2013) come from the Biotechnical Faculty paper; Krstač is a separate cultivar in the survey, so the earlier search hint that Krstač is a synonym of Vranac is wrong.

## 4. Biggest gaps (after round 2)

1. No sourced winter hardiness, bud-kill temperature or chill requirement for any Montenegrin autochthonous cultivar (plum, apple, pear, vine, olive). The Šebek cold-resistance test on 4 apples (bark nitrogen, anthocyanins) was reachable only as an abstract without per-cultivar results; Senabija, Arapka, Pasinka, Šarenika are still not in the file (Bijelo Polje 1996-1998 study, abstracts only).
2. Grape: no sourced phenology or heat requirement per variety. Parker 2013 (HAL), the Podgorica Vranac phenology papers and the Plantaže variety pages did not give dates; Vranac harvest dates (5 to 20 September at 21 to 23 Brix) were seen only in search-result text, not in an opened page.
3. Chill and hardiness of commercial plum, pear, peach, quince and sweet-cherry cultivars grown in Montenegro (Stanley and Čačanska cultivars only have a Bulgarian frost-damage comparison). Čačak institute and Acta Horticulturae pages found no chill values for Požegača or the Čačanska cultivars. Quince has one garden website.
4. Kiwi chill, hazelnut chill and winter minimum, raspberry, blackberry, strawberry, sour cherry: nothing sourced; species with only soil pH have no climate values.
5. No official Montenegrin recommended-variety list, and no area per species from MONSTAT.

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

Listed with URL and licence in `sources` of the JSON (30 entries). Licence is stated only for the Sci Rep, Plants, Frontiers and Agronomy papers (CC BY 4.0). The IOC catalogue, OleaDB, VIVC, Texas A&M, UF/IFAS and Virginia Tech pages state no reuse licence on the pages read, so quotes are short and cited, not copied in bulk.
