# Suitability v2: before and after (December 2026)

Build of 2026-12-06 (task B7, plan `docs/superpowers/plans/2026-12-06-mask-and-suitability-v2.md`).
New grids are in `web/public/data/suitability-v2`. The site still serves the old grids in
`web/public/data/suitability` until you have looked at the preview and given your word.

Every number below comes from the built files or from `C:\geosavjet-data\derived\mask_v2\report.json`.
The validation numbers are for information only: nothing was tuned to them.

## 1. What ran

| Step | Result |
|---|---|
| Mask sources (EPA protected areas, three WIS layers) fetched again after the WFS paging fix | Same feature counts as before (76, 32, 53, 146) and the same total area to 0.1 ha, so the mask raster was not rebuilt. The PPCG file was kept as it was. |
| ERA5-Land climate grid exported again | Bloom windows now move 2.2 days per 100 m of height (was 3.3). |
| Full build, 14 crops x 25 municipalities, plus the 100 m overview | Exit 0, no errors, 1 h 38 min at idle priority. |
| Žabljak, Šavnik, Plužine and Cetinje built again | Review fix 811cd41: an excluded crop (trešnja in the first three, mandarina in Cetinje) no longer names a limiting factor. Scores and classes are byte-identical to the first run. |
| Nearest-zone links rewritten | Review fix 811cd41 (S1 targets, S2 only when no municipality has S1). |
| `best.json` (largest suitable area per crop) | Written from S1 + S2. |
| Validation against OSM orchards and vineyards | Ran to the end. |

## 2. Hectares per crop, before and after

The two builds use different bands, so the columns do not match one to one.
- **Before** (shipped build): a weighted mean from 0 to 100. "Good" was 60 or more, "less suitable" was 40 to 60.
- **After** (v2): FAO classes, where the worst single factor also counts. S1 means very suitable, S2 suitable with limits, S3 marginal and N not suitable.

The v2 build also takes masked land out completely: town building land, national parks, roads, buildings and the rest of section 4. Because of that, v2 scores 1 209 580 ha against about 1 343 860 ha before.

| Crop | S1 ha | S2 ha | S3 ha | N ha | S1+S2 ha | before good (>=60) ha | before less (40-60) ha | before <40 ha |
|---|---|---|---|---|---|---|---|---|
| Vinova loza | 76 509 | 18 622 | 63 226 | 1 051 224 | 95 130 | 121 773 | 18 207 | 1 203 881 |
| Maslina | 21 176 | 22 106 | 31 801 | 1 134 496 | 43 282 | 71 918 | 28 638 | 1 243 306 |
| Jabuka | 53 545 | 245 369 | 52 804 | 857 862 | 298 914 | 282 241 | 67 666 | 993 954 |
| Šljiva | 24 697 | 187 509 | 61 329 | 936 045 | 212 206 | 248 482 | 79 479 | 1 015 901 |
| Kruška | 49 335 | 249 569 | 52 776 | 857 900 | 298 904 | 234 155 | 60 769 | 1 048 937 |
| Dunja | 111 887 | 112 728 | 40 374 | 944 590 | 224 615 | 165 214 | 46 492 | 1 132 156 |
| Breskva | 65 847 | 55 952 | 22 501 | 1 065 280 | 121 799 | 98 695 | 12 629 | 1 232 537 |
| Trešnja | 10 521 | 69 528 | 258 855 | 870 675 | 80 049 | 61 744 | 236 314 | 1 050 476 |
| Kajsija | 22 379 | 17 698 | 104 233 | 1 065 270 | 40 077 | not in the shipped build | | |
| Orah | 9 746 | 57 358 | 160 056 | 982 419 | 67 104 | 62 571 | 241 546 | 1 039 744 |
| Lijeska | 54 913 | 108 043 | 374 771 | 671 852 | 162 956 | not in the shipped build | | |
| Smokva | 19 795 | 6 493 | 90 014 | 1 093 278 | 26 288 | 31 584 | 64 120 | 1 248 156 |
| Nar | 21 978 | 13 520 | 137 626 | 1 036 455 | 35 498 | 32 321 | 57 482 | 1 254 058 |
| Mandarina | 20 247 | 6 841 | 108 416 | 1 074 075 | 27 089 | 6 290 | 19 899 | 1 317 746 |

The municipality with the most S1 + S2 land per crop (`best.json`):
- vine, olive, fig, pomegranate and mandarin: Ulcinj;
- apple, pear, quince, cherry, walnut and hazel: Nikšić;
- plum, peach and apricot: Cetinje.

## 3. Zones per municipality

A zone is a block of at least 1 ha of S1 or S2 land. The second table gives the zone count for each municipality, with the S1 zones in brackets.

| Crop | Municipalities with an S1 zone | Only S2 zones (the page lists S2) | No zone at all |
|---|---|---|---|
| Vinova loza | 12 | Kolašin | Andrijevica, Berane, Bijelo Polje, Gusinje, Mojkovac, Petnjica, Plav, Pljevlja, Plužine, Rožaje, Šavnik, Žabljak |
| Maslina | 6 | Cetinje, Podgorica, Tuzi, Zeta | Andrijevica, Berane, Bijelo Polje, Danilovgrad, Gusinje, Kolašin, Mojkovac, Nikšić, Petnjica, Plav, Pljevlja, Plužine, Rožaje, Šavnik, Žabljak |
| Jabuka | 17 | Andrijevica, Gusinje, Mojkovac, Plav, Rožaje, Šavnik, Žabljak, Zeta | - |
| Šljiva | 10 | Andrijevica, Berane, Bijelo Polje, Danilovgrad, Gusinje, Kolašin, Petnjica, Plav, Pljevlja, Plužine, Rožaje, Zeta | Mojkovac, Šavnik, Žabljak |
| Kruška | 17 | Andrijevica, Gusinje, Mojkovac, Plav, Rožaje, Šavnik, Žabljak, Zeta | - |
| Dunja | 18 | Andrijevica, Mojkovac, Plav, Rožaje, Šavnik | Gusinje, Žabljak |
| Breskva | 10 | Danilovgrad, Nikšić | Andrijevica, Berane, Bijelo Polje, Gusinje, Kolašin, Mojkovac, Petnjica, Plav, Pljevlja, Plužine, Rožaje, Šavnik, Žabljak |
| Trešnja | 16 | Andrijevica, Gusinje, Mojkovac, Plav, Rožaje, Zeta | Plužine, Šavnik, Žabljak (all three excluded by rule) |
| Kajsija | 10 | Danilovgrad, Nikšić | Andrijevica, Berane, Bijelo Polje, Gusinje, Kolašin, Mojkovac, Petnjica, Plav, Pljevlja, Plužine, Rožaje, Šavnik, Žabljak |
| Orah | 16 | Andrijevica, Mojkovac, Petnjica, Plav, Rožaje, Šavnik, Zeta | Gusinje, Žabljak |
| Lijeska | 23 | Gusinje, Žabljak | - |
| Smokva | 10 | Danilovgrad | Andrijevica, Berane, Bijelo Polje, Gusinje, Kolašin, Mojkovac, Nikšić, Petnjica, Plav, Pljevlja, Plužine, Rožaje, Šavnik, Žabljak |
| Nar | 11 | Nikšić | Andrijevica, Berane, Bijelo Polje, Gusinje, Kolašin, Mojkovac, Petnjica, Plav, Pljevlja, Plužine, Rožaje, Šavnik, Žabljak |
| Mandarina | 9 | Danilovgrad | Andrijevica, Berane, Bijelo Polje, Cetinje (excluded by rule), Gusinje, Kolašin, Mojkovac, Nikšić, Petnjica, Plav, Pljevlja, Plužine, Rožaje, Šavnik, Žabljak |

| Opština | Vinova loza | Maslina | Jabuka | Šljiva | Kruška | Dunja | Breskva | Trešnja | Kajsija | Orah | Lijeska | Smokva | Nar | Mandarina |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Andrijevica | 0 | 0 | 929 (0) | 469 (0) | 929 (0) | 526 (0) | 0 | 791 (0) | 0 | 295 (0) | 1323 (377) | 0 | 0 | 0 |
| Bar | 2789 (1676) | 2184 (498) | 3943 (1244) | 4143 (1244) | 3943 (1102) | 3736 (2184) | 3817 (2402) | 2872 (713) | 2892 (1996) | 2633 (720) | 3105 (2256) | 3138 (2511) | 3176 (2069) | 3168 (2571) |
| Berane | 0 | 0 | 1563 (99) | 611 (0) | 1563 (99) | 1085 (99) | 0 | 1117 (67) | 0 | 705 (32) | 1986 (614) | 0 | 0 | 0 |
| Bijelo Polje | 0 | 0 | 5865 (610) | 952 (0) | 5866 (611) | 4446 (610) | 0 | 4576 (605) | 0 | 2831 (245) | 6571 (2302) | 0 | 0 | 0 |
| Budva | 882 (422) | 774 (243) | 1122 (298) | 1206 (298) | 1123 (262) | 1074 (572) | 1094 (653) | 548 (145) | 633 (432) | 580 (98) | 714 (432) | 680 (501) | 717 (565) | 700 (546) |
| Cetinje | 2471 (1351) | 325 (0) | 6238 (1253) | 8482 (1085) | 6238 (1171) | 4660 (1590) | 4412 (1309) | 6309 (1181) | 5194 (1555) | 4509 (1134) | 9909 (4112) | 1797 (838) | 2801 (1156) | 0 |
| Danilovgrad | 1998 (1234) | 0 | 2413 (524) | 1745 (0) | 2413 (480) | 2159 (1638) | 756 (0) | 2927 (418) | 1202 (0) | 2850 (386) | 3496 (2565) | 38 (0) | 1296 (56) | 404 (0) |
| Gusinje | 0 | 0 | 241 (0) | 610 (0) | 241 (0) | 0 | 0 | 320 (0) | 0 | 0 | 442 (0) | 0 | 0 | 0 |
| Herceg Novi | 1133 (700) | 851 (324) | 1551 (308) | 2175 (308) | 1550 (275) | 1393 (723) | 1428 (833) | 406 (29) | 849 (555) | 758 (175) | 1302 (302) | 847 (519) | 1115 (724) | 911 (590) |
| Kolašin | 185 (0) | 0 | 2656 (556) | 256 (0) | 2658 (556) | 2003 (697) | 0 | 675 (42) | 0 | 332 (20) | 1640 (255) | 0 | 0 | 0 |
| Kotor | 1551 (881) | 989 (484) | 2465 (504) | 3200 (342) | 2466 (456) | 2166 (1154) | 2046 (948) | 1075 (177) | 1389 (795) | 1403 (201) | 2019 (856) | 864 (787) | 1019 (807) | 919 (791) |
| Mojkovac | 0 | 0 | 1048 (0) | 0 | 1048 (0) | 542 (0) | 0 | 721 (0) | 0 | 242 (0) | 1198 (224) | 0 | 0 | 0 |
| Nikšić | 590 (96) | 0 | 7671 (1067) | 4946 (52) | 7671 (1072) | 4982 (1131) | 750 (0) | 5806 (728) | 736 (0) | 4139 (697) | 15457 (3049) | 0 | 44 (0) | 0 |
| Petnjica | 0 | 0 | 544 (3) | 322 (0) | 544 (3) | 353 (3) | 0 | 516 (1) | 0 | 249 (0) | 842 (266) | 0 | 0 | 0 |
| Plav | 0 | 0 | 268 (0) | 758 (0) | 268 (0) | 70 (0) | 0 | 276 (0) | 0 | 19 (0) | 572 (79) | 0 | 0 | 0 |
| Pljevlja | 0 | 0 | 4248 (88) | 496 (0) | 4248 (88) | 2184 (88) | 0 | 3070 (35) | 0 | 866 (18) | 6306 (1154) | 0 | 0 | 0 |
| Plužine | 0 | 0 | 685 (73) | 92 (0) | 685 (73) | 407 (73) | 0 | 0 | 0 | 89 (24) | 1296 (86) | 0 | 0 | 0 |
| Podgorica | 3274 (2178) | 7 (0) | 3832 (1178) | 3298 (192) | 3832 (1070) | 3360 (2427) | 1560 (511) | 4450 (1289) | 2445 (842) | 4460 (1469) | 5998 (3859) | 1124 (309) | 2673 (1049) | 1814 (562) |
| Rožaje | 0 | 0 | 186 (0) | 855 (0) | 186 (0) | 64 (0) | 0 | 116 (0) | 0 | 8 (0) | 1145 (29) | 0 | 0 | 0 |
| Šavnik | 0 | 0 | 143 (0) | 0 | 143 (0) | 19 (0) | 0 | 0 | 0 | 3 (0) | 928 (7) | 0 | 0 | 0 |
| Tivat | 359 (253) | 291 (101) | 384 (46) | 384 (44) | 383 (42) | 382 (256) | 382 (221) | 82 (11) | 193 (136) | 191 (17) | 193 (62) | 191 (162) | 193 (169) | 193 (165) |
| Tuzi | 1221 (992) | 85 (0) | 1517 (303) | 1713 (219) | 1517 (259) | 1358 (999) | 1149 (704) | 1475 (306) | 1432 (824) | 1532 (357) | 2027 (1222) | 894 (401) | 1312 (613) | 1027 (541) |
| Ulcinj | 2064 (1847) | 1962 (1283) | 2163 (168) | 2239 (168) | 2166 (136) | 2144 (1666) | 2147 (1886) | 1958 (88) | 2548 (2413) | 2536 (121) | 2575 (1699) | 2600 (2438) | 2601 (2123) | 2601 (2451) |
| Žabljak | 0 | 0 | 1 (0) | 0 | 1 (0) | 0 | 0 | 0 | 0 | 0 | 17 (0) | 0 | 0 | 0 |
| Zeta | 451 (445) | 278 (0) | 451 (0) | 451 (0) | 451 (0) | 451 (396) | 451 (445) | 224 (0) | 545 (533) | 542 (0) | 545 (209) | 545 (533) | 545 (533) | 545 (533) |

Where a municipality has no zone, the page points to the nearest one. Some examples:
- olive in Nikšić: Herceg Novi, 11.6 km from the border;
- vine in Pljevlja: Podgorica, 49.2 km;
- apple, pear and quince in Žabljak: Plužine, 8.6 km;
- plum in Mojkovac: Tuzi, 55.2 km.

## 4. Land the mask takes out

These hectares count cells inside the 25 municipalities, and a cell has one reason only. Reason 8 is new in the build. It covers cells the satellite sees as water, built-up land, snow or wetland that none of reasons 1 to 7 already covers.

| Reason | ha |
|---|---|
| 1 public green space | 345.0 |
| 2 buildings | 3 150.9 |
| 3 graveyard, church | 195.6 |
| 4 institution, technical site | 470.5 |
| 5 road, railway | 10 847.4 |
| 6 national park, strict or special reserve | 80 619.1 |
| 7 PPCG town building land ("gradske površine") | 38 082.1 |
| 8 satellite: water, built-up, snow or wetland | 11 936.2 |
| total | 145 646.8 |

Labels only. They are shown in the popup and do not change the class:
- village building land: 50 516.0 ha;
- nature park or natural monument: 80 589.7 ha;
- Emerald site: 196 762.6 ha;
- area in the protection procedure: 103 312.1 ha;
- monastery: 5.3 ha;
- drinking-water protection zone: 112 415.4 ha.

National parks cost farmland. The national park rule (reason 6) removes **929.8 ha** of land that ESA WorldCover maps as cropland, and 0.5 ha of OSM vineyards and orchards. The mask sources did not change, so this number did not change either.

PPCG building land totals **892 km², 6.5 % of the country**. The draft spec said 3.14 %, which was wrong. The 892 km² is the sum of the town part (reason 7, 380.8 km², masked) and the village part (label only, 505.2 km²).

## 5. What limits each crop most

The limiting factor is the factor with the lowest rating in a cell. The table counts every scored cell that has a limit.

| Crop | Most frequent limit (ha) | Next |
|---|---|---|
| Vinova loza | elevation 530 617 | lowest winter temperature 225 506, slope 181 740, aspect 147 366 |
| Maslina | lowest winter temperature 1 114 097 | slope 41 953, soil pH 15 065 |
| Jabuka | elevation 852 772 | slope 275 858, rock 24 981 |
| Šljiva | late frost 660 137 | slope 291 855, elevation 202 882 |
| Kruška | elevation 857 758 | slope 275 393, rock 24 981 |
| Dunja | elevation 817 981 | slope 253 519, rock 21 062 |
| Breskva | elevation 549 411 | late frost 356 148, slope 224 710 |
| Trešnja | elevation 563 058 | slope 228 966, forest 165 954 |
| Kajsija | elevation 541 398 | late frost 335 055, slope 211 986 |
| Orah | elevation 827 935 | slope 223 218, forest 127 731 |
| Lijeska | elevation 498 229 | forest 305 063, slope 295 301 |
| Smokva | lowest winter temperature 1 065 321 | forest 64 701, slope 51 246 |
| Nar | lowest winter temperature 1 005 071 | forest 84 648, slope 76 816 |
| Mandarina | lowest winter temperature 971 601 | forest 66 014, slope 59 906 |

"Forest" means WorldCover tree cover where the forest rule for the seven new crops binds: the land would need clearing first.

## 6. Checks you should hear about

**Fig and pomegranate at the documented sites.**
- **Golubovci (Zeta).** Inside 3 km of the village, 959 of 1 054 scored ha are S1 for both fig and pomegranate. Nothing was lost there.
- **Podgorica municipality, fig.** S1 689 ha and S2 1 630 ha, against 6 282 ha "good" before. The limit is the lowest winter temperature.
- **Podgorica city.** The 3 km ring is almost all masked as town land, so it says nothing.
- **Jelenak.** We cannot place it: OSM has no Jelenak in Danilovgrad, only five places of that name in the north. Pažići, the juice-factory village named in the same gov.me source, is the closest point we have.
  - Pomegranate within 3 km of Pažići: S2 638 ha, S3 1 058 ha, N 174 ha. The limits are winter temperature and forest. There is no S1 there.
  - Fig within 3 km of Pažići: S3 355 ha and N 1 515 ha, all from winter temperature.
- **Danilovgrad municipality as a whole.** Fig has no S1 and pomegranate has 152 ha S1.

**Terraced coastal olive.**
- **Bar.** 59 OSM olive groves cover 205.8 ha, and **196.6 ha of them sit inside PPCG town building land**, so the map does not score them at all. The 9 ha that are scored come out S1 4.4, S2 3.8, S3 0.4 and N 0.4.
- **Ulcinj.** 31 groves, 182 ha: S1 84.9, S2 35.1, S3 10.5, N 13.8. Slope is the main limit, and half of their cells are steeper than 15°.
- **Validation.** Two Bar groves come out low: 52 ha at 26.6° (index 22.6) and 24 ha at 22.3° (index 48.5). In both, slope is the limit under your 15/30 rule.

**PPCG town land covers existing plantations.** The validation counts the OSM plantation cells that the mask takes out, nearly all of them as reason 7:
- vineyards: 18 514 of 52 055 cells (36 %);
- olive: 4 673 of 9 096 cells (51 %);
- southern fruit: 5 952 of 17 591 cells (34 %).

These plantations get no class on the map. This follows from the rule that town building land is masked, but it hides real vineyards and olive groves. It needs your call.

**Hazel, apricot, cherry and walnut in the lowlands.** These four have no heat or drought criterion. Their S1 + S2 land below 200 m:

| Crop | S1 + S2 below 200 m | Share of its S1 + S2 | Below 100 m |
|---|---|---|---|
| Lijeska | 23 310 ha | 14 % | 18 970 ha |
| Kajsija | 20 812 ha | 52 % | 17 187 ha |
| Trešnja | 16 071 ha | 20 % | 12 172 ha |
| Orah | 23 487 ha | 35 % | 19 149 ha |

**Mandarin in Podgorica and Zeta.** Before, mandarin had no good or less-suitable land in Podgorica, Zeta or Tuzi.

| Municipality | S1 ha | S2 ha |
|---|---|---|
| Podgorica | 1 164 | 2 505 |
| Zeta | 3 116 | 22 |
| Tuzi | 3 844 | 1 414 |

Nationally mandarin now has 27 089 ha of S1 + S2, against 6 290 ha "good" before. Only winter temperature limits it.

**Plum frost in the north.** The table gives the late-frost share at each town: how often a frost at or below -2.2 °C fell in the bloom window, 1991 to 2020. The window moves with height, and cold-air pooling is included, as in the build.

| Town | Frost share | 3 km around the town |
|---|---|---|
| Pljevlja | 0.42 | all N |
| Bijelo Polje | 0.49 | all N |
| Berane | 0.59 | all N |
| Rožaje | 0.32 | 975 ha S2, the rest S3 or N |
| Plav | 0.43 | 30 ha S2 |
| Gusinje | 0.28 | 1 302 ha S2 |
| Andrijevica | 0.47 | all N |
| Mojkovac | 0.56 | all N |
| Kolašin | 0.51 | all N |
| Žabljak | 0.47 | all N |
| Šavnik | 0.51 | all N |
| Plužine | 0.48 | all N |
| Petnjica | 0.52 | all N |

- No northern municipality has S1 plum land, and Mojkovac, Šavnik and Žabljak have no plum zone at all.
- Plum is the traditional crop of the north, so this is the strongest disagreement with practice in the build.
- The bloom date comes from the sourced table mean of 7 April at 876 m. If northern growers' landrace plums bloom later, this is too strict.

**Apple on the coast.** Apple is rated only on frost, slope, elevation, rock, shallow soil and pH. It has no summer-heat or winter-chill criterion. So the six coastal municipalities hold **62 421 ha of S1 + S2 apple**, for example:
- Bar: S1 6 149 ha, S2 13 298 ha;
- Ulcinj: S1 1 010 ha, S2 15 858 ha.

Pear and plum behave the same way.

**Olive in the Nikšić basin.** Excluded as intended. All 206 239 scored ha are N, limited by winter temperature. Before, it had 120 ha "good" and 310 ha "less". The nearest olive zone is in Herceg Novi, 11.6 km away.

**More points to look at:**
- **Fig and pomegranate have no elevation criterion,** only winter temperature, slope, rock and pH. Cetinje gets S1 fig on 875 ha and S1 pomegranate on 1 317 ha. Cetinje municipality reaches down to Skadar Lake, so part of this can be real, but nothing in the model stops it on higher ground.
- **Apricot uses the peach frost block** (-2.8 °C from 11 March at 42 m), so the two crops get the same frost share everywhere.
- **Apple and pear are almost identical** (298 914 ha against 298 904 ha of S1 + S2), because their criteria differ only in the lower elevation edges.
- **Olive in Podgorica** fell from 2 511 ha "good" to 23 ha S2, limited by winter temperature.

## 7. Flat ranking at the top (saturation)

Some cells reach the full index of 100, because every factor sits inside its ideal range. Inside S1, cells at 100 cannot be told apart.

| Crop | Scored cells at 100 | S1 cells at 100 | Municipality with the highest share at 100 |
|---|---|---|---|
| Vinova loza | 2.1 % | 33 % | Zeta 86 % (Tivat: b7a saw 17.9 %) |
| Maslina | 0 % | 0 % | - |
| Jabuka | 1.0 % | 23 % | Bar 5 % |
| Šljiva | 0.3 % | 16 % | Bar 5 % |
| Kruška | 0.9 % | 21 % | Bar 4 % |
| Dunja | 4.2 % | 46 % | Ulcinj 32 % |
| Breskva | 1.8 % | 34 % | Ulcinj 33 % |
| Trešnja | 0.1 % | 14 % | Podgorica 1 % |
| Kajsija | 1.0 % | 55 % | Zeta 70 % |
| Orah | 0.1 % | 19 % | Podgorica 1 % |
| Lijeska | 1.4 % | 31 % | Tuzi 13 % |
| Smokva | 0.9 % | 55 % | Zeta 35 % |
| Nar | 1.2 % | 69 % | Zeta 76 % |
| Mandarina | 1.1 % | 63 % | Zeta 62 % |

In Zeta, the best zone of most crops averages 100.0. The zone ranking there is then decided by size, not by quality.

## 8. Validation against OSM plantations (information only)

| Group | Polygons in the test | AUC per polygon | Plantation cells S1 / S2 / S3 / N |
|---|---|---|---|
| Vinova loza | 29 | 0.884 [0.861, 0.909] | 96.5 % / 0.2 % / 1.9 % / 1.4 % |
| Maslina | 18 | 0.814 [0.739, 0.877] | 58.7 % / 25.2 % / 7.1 % / 9.1 % |
| Northern fruit | 275 | 0.855 [0.836, 0.873] | 3.1 % / 63.5 % / 3.2 % / 30.2 % |
| Southern fruit | 309 | 0.663 [0.643, 0.682] | 58.6 % / 10.2 % / 23.8 % / 7.4 % |

The background land is 25.7 % S1 for vine and 0.6 % S1 for northern fruit, against the plantation shares above.

Plantations that score low:
- **Vine:** two Nikšić vineyards at about 800 m are limited by elevation.
- **Northern fruit:** most low orchards are apple orchards near Pljevlja and Plužine at 980 to 1 100 m, limited by elevation. The band moved up 180 m and still leaves them S3.
- **Southern fruit:** a 90 ha orchard above Kotor is limited by rock (CORINE "sparsely vegetated"). Peach plots in Nikšić are limited by frost.

Above 1 500 m, no olive, peach or vine cell reaches S3 or better.

## 9. Your calls in this build, and what is still an estimate

Applied:
- **Slope (2026-12-06):** full score up to 15°, zero at 30°, the same for all 14 crops.
- **Northern fruit elevation bands moved up for latitude:**
  - +180 m for apple, plum, pear, quince, cherry, walnut and hazel (hilly Serbian districts);
  - +290 m for peach and apricot (warm districts).

Still procjena (estimate), waiting for an agronomist:
- slope and elevation edges for every crop;
- soil pH, rock and shallow-soil limits;
- winter-temperature edges of vine, olive, fig, pomegranate and mandarin (the olive edge is not yet shifted by the coast rule);
- frost windows of vine, quince and walnut (walnut threshold -2.0 °C);
- bloom shift of 2.2 days per 100 m;
- road and rail widths in the mask;
- the "ecocrop" basis tag on cherry, apricot, walnut, hazel, fig, pomegranate and mandarin. The tag now misleads, because their limits are regional. Decide in B9.
