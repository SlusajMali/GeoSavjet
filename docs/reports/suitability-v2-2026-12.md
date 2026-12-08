# Suitability v2: before and after (December 2026)

Rebuild of the night of 2026-12-07 to 2026-12-08 (task E4), from commit a7ce554. It replaces the afternoon build of
2026-12-07 (task E2, commit fdd79db, called "e2" below). New grids are in `web/public/data/suitability-v2`. The e2
grids were moved, not deleted, to `C:\geosavjet-data\derived\suitability-v2-e2`. The c4, c3 and b7b grids are still in
`C:\geosavjet-data\derived\suitability-v2-c4`, `suitability-v2-c3` and `suitability-v2-b7b`. The site still serves the
old grids in `web/public/data/suitability` until you have looked at the preview and given your word.

What changed since e2:
- **Old terraces keep their grade (your call of 2026-12-07, evening).** The forest rule now also spares CORINE 2018
  class 242 (mixed small plots) and 243 (farmland with natural vegetation). Trees there are mostly old, overgrown
  olive terraces and orchards, not forest. Real forest (311 and the like) and woodland and shrub (324) keep the rule.
- Nothing else changed. The mask, the climate grid, the crop limits and the nearest-zone code are the e2 ones.

So the forest rule now spares:
- cells inside an OSM vineyard, orchard or olive grove (the same polygons the validation uses);
- CORINE 221 vineyards, 222 fruit orchards and 223 olive groves;
- **new:** CORINE 242 mixed small plots and 243 farmland with natural vegetation.

Bar olive shows the change. e2 found that Bar lost 1 716 ha on CORINE 243 and 516 ha on 242 to the forest rule. This
build gives exactly that land back: Bar olive S1 + S2 went from 3 249 to 5 481 ha (+2 232 ha).

Every number below comes from the built files, from `C:\geosavjet-data\derived\mask_v2\report.json`, or from
`web/public/data/validation/crops-v2.json`. The validation numbers are for information only. Read section 8 before you
trust them: the forest rule spares exactly the plantations the validation tests.

## 1. What ran

| Step | Result |
|---|---|
| Effect check: olive and vine in Bar, Ulcinj, Kotor and Podgorica | 8 test builds, all exit 0. Folder: `C:\geosavjet-data\derived\e4-check`. |
| Full build, 14 crops x 25 municipalities, plus the 100 m overview and the nearest zone pointers | Exit 0, no errors, 350 crop x municipality lines, 2 h 12 min at idle priority. Log: `C:\geosavjet-data\derived\build-v2-e4-2026-12-07.log`. |
| `best.json` (largest suitable area per crop) | Exit 0. Written from S1 + S2. Log: `C:\geosavjet-data\derived\best-areas-e4-2026-12-08.log`. |
| Validation against OSM orchards and vineyards | Exit 0. Log: `C:\geosavjet-data\derived\validate-v2-e4-2026-12-08.log`. |

The build ran from a commit that already holds the nearest-zone fix (0073fff), so no separate nearest rerun was
needed this time.

## 2. Hectares per crop, e2 and now

S1 means very suitable, S2 suitable with limits, S3 marginal and N not suitable. The worst single factor sets the class.

This build scores 1 219 628 ha, the same as e2. The change only moves land from S3 back to S1 and S2. The N column is
the same as in e2 for every crop.

| Crop | S1 ha | S2 ha | S3 ha | N ha | S1+S2 ha | e2 S1+S2 ha | change ha |
|---|---|---|---|---|---|---|---|
| Vinova loza | 48 539 | 7 289 | 126 194 | 1 037 606 | 55 828 | 39 660 | **+16 168** |
| Maslina | 13 986 | 10 157 | 63 767 | 1 131 718 | 24 143 | 15 931 | **+8 212** |
| Jabuka | 21 514 | 97 759 | 240 169 | 860 186 | 119 273 | 88 826 | **+30 447** |
| Šljiva | 74 872 | 167 393 | 511 683 | 465 680 | 242 265 | 202 257 | **+40 008** |
| Kruška | 20 785 | 97 628 | 240 919 | 860 296 | 118 413 | 88 253 | **+30 160** |
| Dunja | 62 334 | 53 896 | 156 866 | 946 532 | 116 230 | 85 379 | **+30 851** |
| Breskva | 36 067 | 23 484 | 90 469 | 1 069 608 | 59 551 | 44 697 | **+14 854** |
| Trešnja | 14 662 | 102 327 | 230 539 | 872 100 | 116 989 | 85 814 | **+31 175** |
| Kajsija | 31 363 | 63 350 | 203 485 | 921 430 | 94 713 | 70 281 | **+24 432** |
| Orah | 12 151 | 71 076 | 151 106 | 985 295 | 83 227 | 60 549 | **+22 678** |
| Lijeska | 80 218 | 137 850 | 329 014 | 672 546 | 218 068 | 170 098 | **+47 970** |
| Smokva | 31 160 | 10 319 | 80 800 | 1 097 348 | 41 479 | 30 779 | **+10 700** |
| Nar | 34 596 | 20 826 | 123 864 | 1 040 342 | 55 422 | 40 522 | **+14 900** |
| Mandarina | 32 505 | 10 206 | 98 908 | 1 078 009 | 42 711 | 31 817 | **+10 894** |

What moved and why:
- **Every crop gained**, by 10 700 to 47 970 ha. CORINE 242 and 243 lie all over the country, in the north as much as
  on the coast, so the gain is not only olive and vine.
- **Olive gained 52 %** (15 931 to 24 143 ha). Ulcinj 7 000 to 9 396 ha, Bar 3 249 to 5 482 ha, Herceg Novi 891 to
  2 258 ha, Kotor 1 110 to 2 062 ha. Olive is still well below c4 (50 499 ha): the forest rule keeps most of what it
  took, on 311 and 324.
- **Vine gained 41 %** (39 660 to 55 828 ha). Danilovgrad 5 842 to 9 632 ha, Podgorica 8 768 to 11 475 ha, Ulcinj
  6 952 to 9 386 ha, Bar 2 912 to 5 084 ha.
- **Plum gained 20 %** (202 257 to 242 265 ha), now 20 % of all scored land (e2: 17 %, c4: 49 %). Pljevlja 36 600 to
  43 470 ha, Bijelo Polje 23 956 to 30 604 ha, Nikšić 49 956 to 55 305 ha.
- **Apple and pear gained about a third** (88 826 to 119 273 ha and 88 253 to 118 413 ha). Bijelo Polje apple went
  from 8 592 to 13 122 ha, Nikšić from 24 430 to 28 724 ha.
- **Hazel gained the most hectares** (+47 970). The biggest gains are in Bijelo Polje (+5 719), Pljevlja (+5 637),
  Nikšić (+5 345) and Danilovgrad (+4 252).

The municipality with the most S1 + S2 land per crop (`best.json`) is the same as in e2:
- olive, peach, fig and mandarin: Ulcinj;
- vine and pomegranate: Podgorica;
- apple, plum, pear, quince, cherry, apricot, walnut and hazel: Nikšić.

## 3. Zones per municipality

A zone is a block of at least 1 ha of S1 or S2 land. The second table gives the zone count for each municipality, with
the S1 zones in brackets.

| Crop | Municipalities with an S1 zone | Only S2 zones (the page lists S2) | No zone at all |
|---|---|---|---|
| Vinova loza | 12 | Kolašin | Andrijevica, Berane, Bijelo Polje, Gusinje, Mojkovac, Petnjica, Plav, Pljevlja, Plužine, Rožaje, Šavnik, Žabljak |
| Maslina | 6 | Cetinje, Podgorica, Tuzi, Zeta | Andrijevica, Berane, Bijelo Polje, Danilovgrad, Gusinje, Kolašin, Mojkovac, Nikšić, Petnjica, Plav, Pljevlja, Plužine, Rožaje, Šavnik, Žabljak |
| Jabuka | 17 | Andrijevica, Gusinje, Mojkovac, Plav, Rožaje, Šavnik, Zeta | Žabljak |
| Šljiva | 23 | Mojkovac | Zeta |
| Kruška | 17 | Andrijevica, Gusinje, Mojkovac, Plav, Rožaje, Šavnik, Zeta | Žabljak |
| Dunja | 18 | Andrijevica, Mojkovac, Plav, Rožaje, Šavnik | Gusinje, Žabljak |
| Breskva | 10 | Danilovgrad, Nikšić | Andrijevica, Berane, Bijelo Polje, Gusinje, Kolašin, Mojkovac, Petnjica, Plav, Pljevlja, Plužine, Rožaje, Šavnik, Žabljak |
| Trešnja | 16 | Andrijevica, Gusinje, Mojkovac, Plav, Rožaje, Zeta | Plužine, Šavnik, Žabljak (all three excluded by rule) |
| Kajsija | 10 | Andrijevica, Berane, Bijelo Polje, Danilovgrad, Kolašin, Mojkovac, Nikšić, Petnjica, Plav, Pljevlja, Plužine, Šavnik | Gusinje, Rožaje, Žabljak |
| Orah | 16 | Andrijevica, Mojkovac, Petnjica, Plav, Rožaje, Šavnik, Zeta | Gusinje, Žabljak |
| Lijeska | 23 | Gusinje, Žabljak | - |
| Smokva | 10 | Danilovgrad | Andrijevica, Berane, Bijelo Polje, Gusinje, Kolašin, Mojkovac, Nikšić, Petnjica, Plav, Pljevlja, Plužine, Rožaje, Šavnik, Žabljak |
| Nar | 11 | Nikšić | Andrijevica, Berane, Bijelo Polje, Gusinje, Kolašin, Mojkovac, Petnjica, Plav, Pljevlja, Plužine, Rožaje, Šavnik, Žabljak |
| Mandarina | 9 | Danilovgrad | Andrijevica, Berane, Bijelo Polje, Cetinje (excluded by rule), Gusinje, Kolašin, Mojkovac, Nikšić, Petnjica, Plav, Pljevlja, Plužine, Rožaje, Šavnik, Žabljak |

Against e2:
- every municipality keeps exactly the same kind of zones (S1, only S2 or none) for every crop;
- the zone count fell: 464 344 zones, down from 480 077. The spared land joins zones that forest had split. Nikšić
  plum went from 19 089 to 18 348 zones, Zeta from 680 to 588 zones for most crops.

| Opština | Vinova loza | Maslina | Jabuka | Šljiva | Kruška | Dunja | Breskva | Trešnja | Kajsija | Orah | Lijeska | Smokva | Nar | Mandarina |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Andrijevica | 0 | 0 | 793 (0) | 1961 (580) | 793 (0) | 477 (0) | 0 | 810 (0) | 256 (0) | 313 (0) | 1328 (331) | 0 | 0 | 0 |
| Bar | 2105 (1577) | 2188 (805) | 2997 (881) | 2180 (1153) | 2971 (827) | 3072 (2052) | 3156 (2216) | 3113 (723) | 3152 (2198) | 2594 (402) | 3368 (2120) | 3399 (2733) | 3438 (2238) | 3429 (2795) |
| Berane | 0 | 0 | 1160 (105) | 2816 (161) | 1160 (105) | 861 (105) | 0 | 1094 (67) | 549 (0) | 628 (29) | 1968 (527) | 0 | 0 | 0 |
| Bijelo Polje | 0 | 0 | 4513 (742) | 8352 (2290) | 4513 (742) | 3497 (742) | 0 | 4577 (618) | 2100 (0) | 2892 (201) | 6350 (2167) | 0 | 0 | 0 |
| Budva | 452 (297) | 492 (221) | 623 (211) | 562 (398) | 614 (210) | 724 (427) | 741 (525) | 654 (153) | 741 (451) | 525 (17) | 814 (324) | 789 (592) | 826 (653) | 809 (638) |
| Cetinje | 1758 (1110) | 193 (0) | 7230 (1372) | 9331 (6721) | 7206 (1363) | 5324 (1795) | 5061 (1543) | 6247 (1183) | 5042 (857) | 4430 (1117) | 9801 (4034) | 1770 (814) | 2797 (1131) | 0 |
| Danilovgrad | 2131 (1612) | 0 | 2025 (633) | 1755 (760) | 1941 (591) | 2615 (2153) | 1040 (0) | 2612 (405) | 2515 (0) | 2545 (388) | 3180 (2235) | 35 (0) | 1092 (47) | 397 (0) |
| Gusinje | 0 | 0 | 258 (0) | 452 (261) | 258 (0) | 0 | 0 | 252 (0) | 0 | 0 | 376 (0) | 0 | 0 | 0 |
| Herceg Novi | 831 (615) | 705 (327) | 972 (251) | 1374 (584) | 970 (230) | 1039 (600) | 1068 (714) | 564 (35) | 1069 (679) | 834 (54) | 1522 (312) | 1076 (674) | 1338 (886) | 1134 (749) |
| Kolašin | 76 (0) | 0 | 1036 (207) | 3049 (311) | 1036 (212) | 645 (296) | 0 | 992 (65) | 451 (0) | 568 (28) | 2011 (341) | 0 | 0 | 0 |
| Kotor | 1116 (794) | 903 (609) | 1454 (347) | 1599 (956) | 1441 (296) | 1604 (945) | 1435 (812) | 1181 (181) | 1509 (807) | 1093 (161) | 2065 (758) | 925 (801) | 1079 (828) | 980 (810) |
| Mojkovac | 0 | 0 | 845 (0) | 1613 (0) | 845 (0) | 505 (0) | 0 | 847 (0) | 109 (0) | 282 (0) | 1258 (251) | 0 | 0 | 0 |
| Nikšić | 387 (95) | 0 | 8569 (1177) | 18348 (7685) | 8569 (1175) | 5319 (1234) | 694 (0) | 5644 (697) | 4165 (0) | 3896 (693) | 14866 (2858) | 0 | 41 (0) | 0 |
| Petnjica | 0 | 0 | 468 (2) | 1385 (245) | 468 (2) | 295 (2) | 0 | 460 (1) | 149 (0) | 212 (0) | 764 (195) | 0 | 0 | 0 |
| Plav | 0 | 0 | 366 (0) | 1195 (424) | 366 (0) | 84 (0) | 0 | 366 (0) | 14 (0) | 16 (0) | 735 (72) | 0 | 0 | 0 |
| Pljevlja | 0 | 0 | 3024 (45) | 8490 (1897) | 3024 (45) | 1423 (45) | 0 | 3031 (45) | 403 (0) | 880 (26) | 6049 (1085) | 0 | 0 | 0 |
| Plužine | 0 | 0 | 399 (42) | 3259 (178) | 399 (42) | 193 (42) | 0 | 0 | 103 (0) | 141 (35) | 1312 (109) | 0 | 0 | 0 |
| Podgorica | 3851 (2982) | 9 (0) | 4149 (1616) | 4627 (1371) | 4044 (1555) | 4681 (3747) | 2650 (1028) | 4476 (1136) | 4484 (538) | 4444 (1306) | 6046 (3879) | 1402 (395) | 2851 (1320) | 2040 (759) |
| Rožaje | 0 | 0 | 103 (0) | 2164 (185) | 103 (0) | 46 (0) | 0 | 105 (0) | 0 | 9 (0) | 1148 (27) | 0 | 0 | 0 |
| Šavnik | 0 | 0 | 101 (0) | 2007 (183) | 101 (0) | 17 (0) | 0 | 0 | 4 (0) | 4 (0) | 838 (9) | 0 | 0 | 0 |
| Tivat | 219 (190) | 213 (86) | 97 (25) | 37 (14) | 92 (22) | 234 (186) | 234 (176) | 141 (12) | 233 (144) | 188 (21) | 234 (104) | 232 (199) | 234 (208) | 234 (204) |
| Tuzi | 1387 (1154) | 86 (0) | 1184 (331) | 998 (384) | 1127 (329) | 1638 (1291) | 1439 (898) | 1488 (293) | 1531 (447) | 1386 (313) | 2003 (1237) | 959 (462) | 1321 (689) | 1079 (627) |
| Ulcinj | 2285 (2145) | 2186 (1612) | 1005 (151) | 348 (77) | 966 (128) | 2324 (1911) | 2328 (2172) | 1905 (85) | 2326 (2168) | 861 (76) | 2365 (1495) | 2380 (2193) | 2381 (1910) | 2381 (2206) |
| Žabljak | 0 | 0 | 0 | 961 (8) | 0 | 0 | 0 | 0 | 0 | 0 | 25 (0) | 0 | 0 | 0 |
| Zeta | 588 (578) | 331 (0) | 9 (0) | 0 | 7 (0) | 588 (532) | 588 (578) | 309 (0) | 588 (572) | 228 (0) | 588 (280) | 588 (578) | 588 (578) | 588 (578) |

Where a municipality has no zone, the page points to the nearest S1 zone, measured to the zone's edge. Seven pointers
changed, because a closer zone now exists:
- vine in Plužine, Šavnik and Žabljak: Danilovgrad, 30.0, 24.0 and 44.0 km (e2: Nikšić, 30.1, 24.6 and 44.5 km);
- olive in Danilovgrad: Bar, 23.2 km (e2: Budva, 24.0 km); in Mojkovac: Bar, 78.8 km (e2: Kotor, 78.8 km);
- fig and mandarin in Plužine: Kotor, 49.9 km (e2: Herceg Novi, 56.7 and 55.8 km).

Other examples, unchanged or nearly so:
- olive in Nikšić: Herceg Novi, 11.4 km (e2: 11.8 km);
- vine in Pljevlja: Podgorica, 54.0 km;
- plum in Zeta: Tuzi, 5.6 km;
- apricot in Gusinje: Tuzi, 37.7 km; in Rožaje: Tuzi, 72.7 km; in Žabljak: Podgorica, 65.5 km;
- cherry in Plužine (excluded by rule): Nikšić, 9.7 km.

## 4. Land the mask takes out

The mask did not change since e2, and every number in this table is the same.

| Reason | ha |
|---|---|
| 1 public green space | 436.4 |
| 2 buildings | 3 537.4 |
| 3 graveyard, church | 229.2 |
| 4 institution, technical site | 529.2 |
| 5 road, railway | 11 319.0 |
| 6 national park, strict or special reserve | 80 619.1 |
| 7 PPCG town building land ("gradske površine") | 25 646.1 |
| 8 satellite: water, built-up, snow or wetland | 13 277.0 |
| total | 135 593.4 |

Town land keeps two kinds of land gradable: 1 336.2 ha of OSM vineyards and orchards, and 10 057.8 ha of farmland
(CORINE classes 211 to 244 and OSM `landuse=farmland`).

Labels only. They are shown in the popup and do not change the class:
- village building land: 50 516.0 ha;
- nature park or natural monument: 80 589.8 ha;
- Emerald site: 196 763.0 ha;
- area in the protection procedure: 103 312.1 ha;
- monastery: 5.3 ha;
- drinking-water protection zone: 112 415.9 ha.

The national park rule (reason 6) removes **929.8 ha** of land that ESA WorldCover maps as cropland, and 0.5 ha of
OSM vineyards and orchards.

Forest is not a mask. A forest cell keeps its score, up to 49, and the popup says the land would need clearing.

## 5. What limits each crop most

The limiting factor is the factor with the lowest rating in a cell. The table counts every scored cell that has a limit.
"Forest" means the forest rule binds: the land would need clearing first.

| Crop | Most frequent limit (ha) | Next |
|---|---|---|
| Vinova loza | elevation 613 004 | lowest winter temperature 230 647, slope 183 029, forest 49 743, aspect 46 833 |
| Maslina | lowest winter temperature 1 121 538 | forest 32 200, slope 24 886, elevation 15 538 |
| Jabuka | elevation 709 243 | slope 257 923, forest 150 161, heat 54 126, rock 24 988 |
| Šljiva | slope 357 169 | **forest 326 044**, elevation 268 280, summer heat 87 181, late frost 51 124, rock 43 336 |
| Kruška | elevation 711 626 | slope 257 947, forest 149 184, heat 53 602, rock 24 988 |
| Dunja | elevation 775 705 | slope 235 398, forest 120 765, rock 21 069 |
| Breskva | elevation 542 595 | late frost 342 992, slope 213 640, forest 70 862 |
| Trešnja | elevation 591 078 | slope 232 347, forest 134 474, soil pH 66 742 |
| Kajsija | elevation 702 583 | slope 239 200, late frost 125 106, forest 98 466 |
| Orah | elevation 841 567 | slope 226 000, forest 90 687, winter chill hours 26 685 |
| Lijeska | elevation 513 582 | slope 303 682, forest 256 946, rock 33 203 |
| Smokva | lowest winter temperature 1 073 767 | forest 53 344, slope 52 829 |
| Nar | lowest winter temperature 1 014 562 | slope 78 490, forest 68 823 |
| Mandarina | lowest winter temperature 981 169 | slope 61 398, forest 52 686 |

Against e2:
- **Forest binds less for every crop.** Plum 368 402 to 326 044 ha, hazel 306 485 to 256 946 ha, apple 181 708 to
  150 161 ha, vine 66 617 to 49 743 ha, olive 41 273 to 32 200 ha.
- Plum's most frequent limit is slope now, forest second. In e2 forest was first.
- Where forest no longer binds, the next factor shows: plum late frost 41 242 to 51 124 ha, apricot late frost
  109 943 to 125 106 ha.

## 6. Checks you should hear about

**Plantations keep their grade.** The new exemption only adds land, so the mapped plantations are exactly as in e2:
- **Bar, 59 OSM olive groves (205.8 ha):** S1 115.0, S2 45.6, S3 10.9 and N 11.7 ha, exactly e2 and c4. Slope is still
  the main limit (48.0 ha), then soil pH (20.1 ha);
- **Ulcinj, olive land in the OSM file (155.4 ha):** S1 109.9, S2 28.4, S3 5.6 and N 3.3 ha, exactly e2;
- **Ćemovsko polje, north end (Podgorica, 1 941.2 ha):** vine S1 1 162.0 ha, S2 5.1, S3 10.4, N 0.2 ha (e2: S1
  1 118.9, S2 3.4, S3 55.1; c4: S1 1 169.7). About 43 ha of the land e2 lost came back.

**Olive and vine on the coast.** S1 + S2 per coastal municipality:

| Municipality | Olive now (S1 / S2) | Olive e2 | Vine now (S1 / S2) | Vine e2 |
|---|---|---|---|---|
| Herceg Novi | 2 258 (1 147 / 1 111) | 891 | 2 165 (1 721 / 444) | 811 |
| Kotor | 2 062 (1 512 / 550) | 1 110 | 2 552 (1 804 / 749) | 1 580 |
| Tivat | 550 (180 / 370) | 287 | 518 (464 / 54) | 257 |
| Budva | 816 (425 / 391) | 492 | 697 (488 / 209) | 424 |
| Bar | 5 482 (2 835 / 2 646) | 3 249 | 5 084 (4 288 / 796) | 2 912 |
| Ulcinj | 9 396 (7 888 / 1 509) | 7 000 | 9 386 (8 926 / 459) | 6 952 |
| Coast total | 20 564 | 13 030 | 20 403 | 12 936 |

The coast holds most of the olive gain (+7 534 of +8 212 ha). Bar olive gained exactly the 2 232 ha that e2 counted on
CORINE 242 and 243. Coastal olive is still 55 % below c4 (45 936 ha).

**Fig and pomegranate at the documented sites.**
- **Golubovci (Zeta), 3 km around the village:** 1 268.8 of 1 321.2 scored ha are S1 for both (e2: 1 215.8).
- **Podgorica municipality, fig:** S1 1 667.0 ha and S2 3 561.3 ha (e2: 1 455.0 and 2 818.1).
- **Podgorica city, 3 km ring:** fig S2 166.0, S3 5.1 ha (e2: S2 141.6, S3 29.4). Pomegranate S1 135.2, S2 30.8,
  S3 5.0 ha (e2: S1 111.2, S2 30.4, S3 29.4).
- **Pažići (Danilovgrad), 3 km ring:** pomegranate S2 1 381.8, S3 747.9, N 176.0 ha (e2: S2 896.5, S3 1 233.2). Fig
  is unchanged: S3 607.1, N 1 698.6 ha.
- **Danilovgrad municipality:** fig still has no S1 (S2 145.0 ha, e2 113.6). Pomegranate has 214.9 ha S1 (e2 153.6).

**Plantations under the mask.** No change from e2:
- vineyards: 1 131 of 52 055 cells (2 %), almost all roads;
- olive: 243 of 9 096 cells (3 %);
- southern fruit: 222 of 17 591 cells (1 %);
- northern fruit: 22 of 2 190 cells (1 %).

**Vine in the Ćemovsko municipalities.** Vine S1: Podgorica 7 371.8 to 9 666.1 ha, Tuzi 6 034.0 to 6 398.3 ha, Zeta
3 734.4 to 4 228.2 ha. c4 had 15 166.5, 7 714.4 and 4 353.5 ha.

**Hazel, apricot, cherry and walnut in the lowlands.**

| Crop | S1 + S2 below 200 m | Share of its S1 + S2 | Below 100 m | e2 below 200 m |
|---|---|---|---|---|
| Lijeska | 38 105 ha | 17 % | 30 312 ha | 28 019 ha |
| Kajsija | 38 401 ha | 41 % | 30 654 ha | 28 242 ha |
| Trešnja | 27 917 ha | 24 % | 21 091 ha | 20 079 ha |
| Orah | 22 795 ha | 27 % | 16 200 ha | 16 705 ha |

These four gained 6 090 to 10 159 ha each below 200 m.

**Mandarin in Podgorica, Zeta and Tuzi.**

| Municipality | S1 ha | S2 ha | e2 S1 ha | e2 S2 ha |
|---|---|---|---|---|
| Podgorica | 3 306 | 3 825 | 2 803 | 2 847 |
| Zeta | 4 228 | 26 | 3 734 | 23 |
| Tuzi | 4 588 | 1 619 | 4 506 | 1 433 |

Nationally mandarin has 42 711 ha of S1 + S2. Winter temperature limits it most, then slope, then forest.

**Plum in the north.** The frost share is how often a frost at or below -2.2 °C fell in the bloom window, 1991 to 2020.
The frost layer and the S1 edge of 0.5 did not change, so Berane (0.59) and Mojkovac (0.56) still have no S1 in their
rings.

| Town | Frost share | 3 km around the town now | e2 |
|---|---|---|---|
| Pljevlja | 0.42 | S1 574, S2 459, S3 457, N 156 ha | S1 506, S2 428, S3 556, N 156 ha |
| Bijelo Polje | 0.49 | S1 253, S2 454, S3 838, N 706 ha | S1 152, S2 286, S3 1 106, N 706 ha |
| Berane | 0.59 | S2 1 140, S3 453, N 269 ha | S2 955, S3 638, N 269 ha |
| Rožaje | 0.32 | S1 203, S2 712, S3 879, N 434 ha | S1 174, S2 634, S3 987, N 434 ha |
| Plav | 0.43 | S1 620, S2 227, S3 543, N 733 ha | S1 478, S2 134, S3 778, N 733 ha |
| Gusinje | 0.28 | S1 1 021, S2 142, S3 418, N 1 053 ha | S1 797, S2 109, S3 675, N 1 053 ha |
| Andrijevica | 0.47 | S1 688, S2 258, S3 730, N 946 ha | S1 367, S2 124, S3 1 185, N 946 ha |
| Mojkovac | 0.56 | S2 852, S3 1 044, N 452 ha | S2 453, S3 1 443, N 452 ha |
| Kolašin | 0.51 | S1 76, S2 664, S3 1 046, N 408 ha | S1 38, S2 357, S3 1 392, N 408 ha |
| Žabljak | 0.47 | S2 747, S3 433, N 737 ha | S2 745, S3 435, N 737 ha |
| Šavnik | 0.51 | S1 233, S2 810, S3 832, N 735 ha | S1 168, S2 641, S3 1 067, N 735 ha |
| Plužine | 0.48 | S1 33, S2 321, S3 397, N 1 323 ha | S1 12, S2 249, S3 490, N 1 323 ha |
| Petnjica | 0.52 | S1 423, S2 837, S3 817, N 433 ha | S1 280, S2 554, S3 1 244, N 433 ha |

Plum per municipality in the north:

| Municipality | S1 ha | S2 ha | S3 ha | N ha | e2 S1 / S2 ha |
|---|---|---|---|---|---|
| Bijelo Polje | 7 772 | 22 832 | 36 085 | 22 534 | 5 600 / 18 356 |
| Berane | 366 | 8 846 | 12 866 | 23 229 | 234 / 6 735 |
| Pljevlja | 9 570 | 33 900 | 52 301 | 28 438 | 7 575 / 29 026 |
| Andrijevica | 1 809 | 2 648 | 6 452 | 21 110 | 911 / 1 642 |
| Rožaje | 532 | 8 265 | 14 095 | 18 799 | 434 / 7 137 |
| Mojkovac | 0 | 3 942 | 6 771 | 21 709 | 0 / 2 428 |

Nikšić is still the top plum municipality: 55 305 ha of S1 + S2, of it 26 214 ha S1.

**Apple, pear and plum on the coast.** Their S1 + S2 in the six coastal municipalities:

| Crop | Now | e2 | c4 |
|---|---|---|---|
| Jabuka | 14 376 ha | 9 544 ha | 45 864 ha |
| Kruška | 14 137 ha | 9 396 ha | 45 044 ha |
| Šljiva | 9 686 ha | 7 675 ha | 49 285 ha |

- Bar apple: 5 937 ha (e2: 3 800). Its median height is 308 m, and 48 % of it is below 300 m (e2: 353 m and 44 %).
- Bar plum: 3 085 ha (e2: 2 345), median 602 m, 11 % below 300 m.
- Podgorica plum: 11 226 ha (e2: 9 166), median 895 m, none below 300 m.

**Olive in the Nikšić basin.** Excluded as intended. All 206 682 scored ha are N, limited by winter temperature.

**Where D1 may have made the model too lenient.** The e2 list, updated:
1. **Plum frost in the north.** Plum is S1 where frost hits the bloom in up to 50 % of years. The source calls more than
   40 % "nepovoljno". No OSM tag says the northern orchards are plum.
2. **Plum in the lowlands.** Still mostly gone. Podgorica plum has no land below 300 m.
3. **One southern orchard fails on rock.** The 90 ha orchard above Kotor sits on CORINE "sparsely vegetated" land,
   which rates 40. No change.
4. **Apple and pear on the coast.** Up again to about 14 000 ha each. 48 % of Bar apple lies below 300 m.
5. **Olive slope up to 26° for S2.** Right for terraces. Generous for steep slopes nobody tends.
6. **Apple, pear, quince, cherry and walnut keep their height bands.** 32 to 70 % of the northern orchard cells lie
   above them.
7. **The northern test set is small and untyped:** 306 orchards, 2 147 cells, most in Pljevlja and Plužine.
8. **The validation grades its own homework twice.** D1 set the edges on the validation's orchard cells, and the
   forest rule spares exactly those cells (section 8).
9. **New: CORINE 242 and 243 also hold real scrub.** These classes are drawn at 25 ha or more, so a "mosaic" polygon
   can hold overgrown slopes that nobody will clear cheaply. Tree cover there now scores like open farmland.

## 7. Flat ranking at the top (saturation)

Some cells reach the full index of 100, because every factor sits inside its ideal range. Inside S1, cells at 100
cannot be told apart.

| Crop | Scored cells at 100 | S1 cells at 100 | Municipality with the highest share at 100 | e2 S1 cells at 100 |
|---|---|---|---|---|
| Vinova loza | 1.7 % | 42 % | Zeta 80.0 % | 45 % |
| Maslina | 0 % | 0 % | - | 0 % |
| Jabuka | 0.1 % | 4 % | Budva 0.4 % | 5 % |
| Šljiva | 0 % | 0 % | Bar 0.2 % | 0 % |
| Kruška | 0.1 % | 5 % | Podgorica 0.5 % | 6 % |
| Dunja | 2.2 % | 42 % | Danilovgrad 18.9 % | 40 % |
| Breskva | 0.5 % | 17 % | Ulcinj 5.4 % | 16 % |
| Trešnja | 0.2 % | 14 % | Bar 1.0 % | 13 % |
| Kajsija | 0.5 % | 20 % | Ulcinj 13.7 % | 18 % |
| Orah | 0.2 % | 19 % | Podgorica 1.3 % | 18 % |
| Lijeska | 2.2 % | 34 % | Danilovgrad 19.0 % | 32 % |
| Smokva | 1.5 % | 58 % | Zeta 42.5 % | 52 % |
| Nar | 1.9 % | 65 % | Zeta 85.7 % | 66 % |
| Mandarina | 1.6 % | 58 % | Zeta 69.3 % | 57 % |

The share of scored land at 100 rose a little for most crops. In Zeta the best zone of vine, fig, pomegranate and mandarin still averages 100.0, so size, not quality, ranks the zones
there.

## 8. Validation against OSM plantations (information only)

| Group | Polygons in the test | AUC per polygon | Plantation cells S2 or better | Background S2 or better | Lift | e2 AUC | e2 background | e2 lift | c4 AUC |
|---|---|---|---|---|---|---|---|---|---|
| Vinova loza | 34 | 0.896 [0.842, 0.931] | 97.8 % | 22.3 % | 4.38 | 0.916 [0.868, 0.947] | 19.9 % | 4.93 | 0.864 |
| Maslina | 51 | 0.952 [0.935, 0.967] | 90.5 % | 26.0 % | 3.48 | 0.967 [0.954, 0.979] | 17.9 % | 5.05 | 0.920 |
| Northern fruit | 306 | 0.896 [0.883, 0.907] | 95.7 % | 26.5 % | 3.61 | 0.915 [0.903, 0.926] | 22.1 % | 4.33 | 0.834 |
| Southern fruit | 524 | 0.842 [0.834, 0.850] | 81.8 % | 30.2 % | 2.71 | 0.882 [0.874, 0.889] | 21.4 % | 3.83 | 0.675 |

- The share of plantation cells at S2 or better is the same as in e2 and c4 in every group, to the tenth of a point.
- The background rose: 22.3 to 30.2 % of the land is S2 or better now (e2: 17.9 to 22.1 %, c4: 30.6 to 65.5 %). So AUC
  and lift fell a little in every group. They are still well above c4.
- **This is the expected cost of the call.** The test only knows OSM plantations, and those were spared already. The
  land given back on CORINE 242 and 243 counts as background, so it can only lower the score. The test cannot tell
  whether that land holds real old terraces or scrub.
- Southern fruit fell most: AUC 0.882 to 0.842, background 21.4 to 30.2 %.

Plantations that score low (no change from e2):
- **Vine:** two Nikšić vineyards at about 800 m (22.4 and 18.4 ha), limited by elevation, and a 3.6 ha Kolašin plot at
  24.7° slope.
- **Northern fruit:** one 0.5 ha Pljevlja orchard at 24.3° slope.
- **Southern fruit:** a 90 ha orchard above Kotor is limited by rock (CORINE "sparsely vegetated"). Peach plots in
  Nikšić are limited by frost.
- One OSM orchard is tagged as apple (0.1 ha). It is N.

Above 1 500 m, no olive, peach or vine cell reaches S3 or better.

## 9. Your calls in this build, and what is still an estimate

Applied:
- **New: old terraces spared (2026-12-07, evening).** Tree cover on CORINE 242 (mixed small plots) and 243 (farmland
  with natural vegetation) keeps its grade, because the trees there are mostly old, overgrown olive terraces and
  orchards. Real forest (311 and the like) and woodland and shrub (324) still score at most 49. This answers the open
  question of the e2 report.
- **Forest for every crop (2026-12-07).** Tree cover scores at most 49 (top of S3) for all 14 crops. Cells in OSM
  vineyards, orchards and olive groves, on CORINE 221, 222 and 223, and now on CORINE 242 and 243, keep their grade.
  This replaces the call of 2026-11-20 (7 newer crops only).
- **Plum tightened halfway (2026-12-07).** Frost S1 edge 0.5 (was 0.62). Summer heat floor 40 (was 60): summer
  heat alone can make plum S3.
- **Slope (2026-12-06):** full score up to 15°, zero at 30°, for 13 crops. Olive is the exception (below).
- **Northern fruit elevation bands moved up for latitude:**
  - +180 m for apple, plum, pear, quince, cherry, walnut and hazel (hilly Serbian districts);
  - +290 m for peach and apricot (warm districts).
- **Plantations on town land (2026-12-06):** OSM vineyards and orchards on PPCG town building land stay gradable
  (1 336.2 ha).
- **Farmland on town land (2026-12-07):** CORINE farmland and OSM farmland on town land stay gradable (10 057.8 ha).
  The rest of the town land stays masked.
- **Frost floor for plum and apricot:** 60 (2026-12-07). Frost alone gives S2 at worst.
- **Floor 60 for the other fruit (2026-12-07):** frost, chill and heat alone never push apple, pear, quince, cherry,
  walnut or hazel below S2.
- **Calibrated on the plantations (2026-12-07), marked procjena:**
  - plum summer: S1 up to 22 °C (was 20 °C);
  - plum height: S1 from 280 to 1 100 m (was 280 to 680 m);
  - olive slope: S1 up to 20°, S2 up to 26°, N from 35° (was 17.25°, 21° and 30°).
- **Vine aspect floor 40 (2026-12-07):** aspect alone never makes vine land N.
- **Chill and heat limits from sources (2026-12-06):**
  - winter chill portions for apple, pear, plum, peach, cherry and apricot;
  - winter chill hours for quince, walnut and hazel;
  - April to October heat for apple and pear, and June to August heat for plum;
  - apricot frost: -2.8 °C from 4 March.

  Each limit names its source in `crops.json`. Winter chill is rated only below 900 m, because the November to February
  window undercounts chill where winters freeze.

Still procjena (estimate), waiting for an agronomist:
- the forest cap of 49 and which land is spared (OSM plantations and CORINE 221, 222, 223, 242 and 243);
- slope and elevation edges for every crop;
- every edge D1 calibrated on the plantations (plum frost, summer and height, olive slope);
- soil pH, rock and shallow-soil limits;
- winter-temperature edges of vine, olive, fig, pomegranate and mandarin;
- frost windows of vine, quince and walnut (walnut threshold -2.0 °C), and the apricot window start of 4 March;
- the edges of every chill and heat band. The sources give a range or a single value, and we set S1, S2, S3 and N
  from it by a fixed rule;
- pear uses the apple heat band, because the source only says pear "needs more";
- bloom shift of 2.2 days per 100 m;
- road and rail widths in the mask.

Settled since e2:
- **The page text** now describes the forest rule and the spared land, CORINE 242 and 243 included
  (`LAND_COVER_NOTE` in `web/src/explain/templates.ts`, `web/racun.html` and the GEO method documents, commit 9f9090b).

## 10. Chill values were wrong in every earlier v2 build

A coding mistake in the climate export moved the temperature limits of the chill count. Every chill value in the v2
builds before c3 was wrong, including b7b. Task C2 fixed it and rebuilt the climate grid. c3, c4, e2 and this build use
the fixed values. In b7b chill was not scored, so no class changed. Only the numbers in the popup were wrong.

The same zones, b7b and c3 (chill portions, the value reached in 9 winters out of 10). This build did not touch the
climate grid, so the values still hold:

| Zone | b7b (wrong) | fixed |
|---|---|---|
| Apple, Bar | 61.9 | 82.0 |
| Apple, Nikšić | 61.0 | 72.7 |
| Apple, Bijelo Polje | 54.5 | 68.6 |
| Cherry, Pljevlja | 61.5 | 68.2 |
| Walnut, Nikšić | 61.2 | 77.8 |

With the correct values, every town gets about 59 to 80 chill portions. That is enough for every fruit crop we rate.
Chill portions limit plum on 215 ha and apricot on 146 ha. On the coast, summer heat limits apple, not chill.
