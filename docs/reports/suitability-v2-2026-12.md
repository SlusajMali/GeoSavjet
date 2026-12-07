# Suitability v2: before and after (December 2026)

Rebuild of 2026-12-07 afternoon (task E2), from commit 0094fb3. It replaces the night build of 2026-12-07 (task C4,
commit 3c4a2a5, called "c4" below). New grids are in `web/public/data/suitability-v2`. The c4 grids were moved, not
deleted, to `C:\geosavjet-data\derived\suitability-v2-c4`. The c3 and b7b grids are still in
`C:\geosavjet-data\derived\suitability-v2-c3` and `suitability-v2-b7b`. The site still serves the old grids in
`web/public/data/suitability` until you have looked at the preview and given your word.

What changed since c4:
- **Forest rule for every crop (your call of 2026-12-07).** Forest is now "manje pogodno, potrebno krčenje" for all
  14 crops. Before, it held for the 7 newer crops only. A cell that ESA WorldCover calls tree cover scores at most 49,
  the top of S3. So forest is never S1 or S2, and it never forms a zone.
- **Real plantations keep their grade.** WorldCover sees olive groves, orchards and some vineyards as trees. So the
  rule skips two kinds of land:
  - cells inside an OSM vineyard, orchard or olive grove (the same polygons the validation uses);
  - CORINE 2018 permanent crops: 221 vineyards, 222 fruit orchards and 223 olive groves.
- **Plum tightened halfway (your call of 2026-12-07, commit dfa5029).** The plum frost S1 edge went from a share of
  0.62 to 0.5. The plum summer heat floor went from 60 to 40.
- **Nearest pointer fix (commit 0073fff).** "Nearest zone" now reads every zone from the grids and measures to the
  zone's edge. It was rerun on the new grids.

The forest rule is by far the bigger change. Nikšić plum shows it: c4 had 144 642 ha of S1 + S2, the plum
tightening alone gave 142 186 ha, and the forest rule took it to 49 956 ha.

Every number below comes from the built files, from `C:\geosavjet-data\derived\mask_v2\report.json`, or from
`web/public/data/validation/crops-v2.json`. The validation numbers are for information only. Read section 8 before you
trust them: the forest rule spares exactly the plantations the validation tests.

## 1. What ran

| Step | Result |
|---|---|
| Effect check: plum and olive in Nikšić, Podgorica, Bar and Bijelo Polje | 8 test builds, all exit 0. Folder: `C:\geosavjet-data\derived\e2-check`. |
| Full build, 14 crops x 25 municipalities, plus the 100 m overview | Exit 0, no errors, 350 crop x municipality lines, 1 h 12 min at idle priority. Log: `C:\geosavjet-data\derived\build-v2-e2-2026-12-07.log`. |
| Nearest zone pointers, rerun with the fix from commit 0073fff | Exit 0. Log: `C:\geosavjet-data\derived\nearest-v2-e2-2026-12-07.log`. |
| `best.json` (largest suitable area per crop) | Exit 0. Written from S1 + S2. |
| Validation against OSM orchards and vineyards | Exit 0. Log: `C:\geosavjet-data\derived\validate-v2-e2-2026-12-07.log`. |

The mask and the climate grid did not change since c4.

## 2. Hectares per crop, c4 and now

S1 means very suitable, S2 suitable with limits, S3 marginal and N not suitable. The worst single factor sets the class.

This build scores 1 219 628 ha, the same as c4. The forest rule moves land from S1 and S2 to S3. It never makes
land N, so the N column is the same as in c4 for every crop except plum.

| Crop | S1 ha | S2 ha | S3 ha | N ha | S1+S2 ha | c4 S1+S2 ha | change ha |
|---|---|---|---|---|---|---|---|
| Vinova loza | 34 695 | 4 965 | 142 362 | 1 037 606 | 39 660 | 101 151 | **-61 491** |
| Maslina | 9 429 | 6 502 | 71 980 | 1 131 718 | 15 931 | 50 499 | **-34 568** |
| Jabuka | 15 541 | 73 285 | 270 617 | 860 186 | 88 826 | 264 926 | **-176 100** |
| Šljiva | 62 303 | 139 954 | 551 691 | 465 680 | 202 257 | 598 030 | **-395 773** |
| Kruška | 15 106 | 73 147 | 271 080 | 860 296 | 88 253 | 263 031 | **-174 778** |
| Dunja | 44 781 | 40 598 | 187 718 | 946 532 | 85 379 | 232 571 | **-147 192** |
| Breskva | 26 623 | 18 074 | 105 323 | 1 069 608 | 44 697 | 127 400 | **-82 703** |
| Trešnja | 10 987 | 74 827 | 261 714 | 872 100 | 85 814 | 85 198 | +616 |
| Kajsija | 22 933 | 47 348 | 227 916 | 921 430 | 70 281 | 69 535 | +746 |
| Orah | 9 339 | 51 210 | 173 785 | 985 295 | 60 549 | 60 329 | +220 |
| Lijeska | 59 233 | 110 865 | 376 984 | 672 546 | 170 098 | 169 340 | +758 |
| Smokva | 22 702 | 8 077 | 91 501 | 1 097 348 | 30 779 | 30 053 | +726 |
| Nar | 26 198 | 14 324 | 138 763 | 1 040 342 | 40 522 | 39 795 | +727 |
| Mandarina | 24 247 | 7 570 | 109 802 | 1 078 009 | 31 817 | 31 090 | +727 |

What moved and why:
- **Plum fell to a third** (598 030 to 202 257 ha). It is now 17 % of all scored land, down from 49 %. Nikšić went from
  144 642 to 49 956 ha, Pljevlja from 87 453 to 36 600 ha, Cetinje from 51 747 to 13 830 ha, Bijelo Polje from
  57 620 to 23 956 ha and Podgorica from 38 715 to 9 166 ha. Plum N grew by 5 486 ha: that part is the plum
  tightening, not the forest rule.
- **Apple and pear lost two thirds** (264 926 to 88 826 ha and 263 031 to 88 253 ha). Nikšić apple went from 64 645
  to 24 430 ha, Cetinje from 36 385 to 10 291 ha, Bar from 18 412 to 3 800 ha.
- **Quince and peach lost close to two thirds.** Quince: 232 571 to 85 379 ha. Peach: 127 400 to 44 697 ha; Cetinje
  peach went from 25 039 to 6 694 ha.
- **Vine lost 61 %** (101 151 to 39 660 ha). Ulcinj 16 886 to 6 952 ha, Podgorica 18 656 to 8 768 ha, Bar 12 364 to
  2 912 ha, Danilovgrad 14 772 to 5 842 ha.
- **Olive lost 68 %** (50 499 to 15 931 ha). Bar 12 615 to 3 249 ha, Ulcinj 15 852 to 7 000 ha, Kotor 7 009 to
  1 110 ha, Herceg Novi 5 767 to 891 ha. The mapped olive groves did not lose a single hectare (section 6).
- **The 7 newer crops gained 220 to 758 ha each.** They already had the forest rule. Now their tree-covered cells on
  OSM plantations and CORINE 221 to 223 are spared too, mostly in Ulcinj and Bar.

The municipality with the most S1 + S2 land per crop (`best.json`):
- olive, fig and mandarin: Ulcinj;
- **peach: Ulcinj** (c4 said Cetinje);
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

Against c4:
- every municipality keeps the same kind of zones as before, with four exceptions:
  - plum in Mojkovac has only S2 zones now (c4: 660 S1 zones);
  - plum in Zeta has no zone now (c4: 9 small S2 zones). The page points to Tuzi, 5.6 km away;
  - apple and pear in Žabljak lost their single small S2 zone. The page points to Plužine, 10.7 km away.
- Some zone counts went up. Forest cuts large zones into several smaller ones: Nikšić plum went from 15 829 to 19 089
  zones. In all, there are 480 077 zones, down from 515 600.

| Opština | Vinova loza | Maslina | Jabuka | Šljiva | Kruška | Dunja | Breskva | Trešnja | Kajsija | Orah | Lijeska | Smokva | Nar | Mandarina |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Andrijevica | 0 | 0 | 814 (0) | 1962 (704) | 814 (0) | 475 (0) | 0 | 810 (0) | 241 (0) | 308 (0) | 1339 (392) | 0 | 0 | 0 |
| Bar | 2133 (1652) | 2335 (972) | 3063 (916) | 2184 (1160) | 3041 (836) | 3159 (2162) | 3243 (2319) | 3128 (715) | 3239 (2299) | 2609 (405) | 3452 (2207) | 3489 (2832) | 3527 (2382) | 3519 (2892) |
| Berane | 0 | 0 | 1244 (123) | 2851 (160) | 1244 (123) | 945 (123) | 0 | 1146 (72) | 592 (0) | 697 (32) | 2027 (635) | 0 | 0 | 0 |
| Bijelo Polje | 0 | 0 | 4704 (826) | 8747 (2673) | 4705 (827) | 3619 (827) | 0 | 4697 (700) | 1968 (0) | 2820 (247) | 6692 (2421) | 0 | 0 | 0 |
| Budva | 378 (244) | 419 (188) | 581 (198) | 543 (406) | 574 (199) | 656 (373) | 674 (471) | 588 (145) | 674 (416) | 479 (16) | 745 (319) | 721 (541) | 758 (605) | 741 (586) |
| Cetinje | 1727 (1113) | 186 (0) | 7325 (1394) | 9397 (6802) | 7303 (1385) | 5433 (1850) | 5152 (1589) | 6331 (1194) | 5073 (873) | 4520 (1127) | 9931 (4132) | 1797 (838) | 2823 (1156) | 0 |
| Danilovgrad | 2529 (2054) | 0 | 2070 (629) | 1735 (771) | 1994 (594) | 3059 (2601) | 1262 (0) | 3057 (418) | 2941 (0) | 2977 (384) | 3626 (2694) | 38 (0) | 1426 (56) | 463 (0) |
| Gusinje | 0 | 0 | 348 (0) | 531 (348) | 348 (0) | 0 | 0 | 339 (0) | 0 | 0 | 460 (0) | 0 | 0 | 0 |
| Herceg Novi | 617 (480) | 575 (289) | 842 (221) | 1270 (578) | 840 (207) | 865 (482) | 892 (595) | 412 (29) | 893 (563) | 679 (44) | 1326 (263) | 890 (558) | 1159 (764) | 955 (631) |
| Kolašin | 30 (0) | 0 | 752 (187) | 2715 (343) | 752 (192) | 378 (234) | 0 | 721 (42) | 283 (0) | 331 (20) | 1716 (255) | 0 | 0 | 0 |
| Kotor | 1064 (780) | 872 (664) | 1388 (331) | 1561 (950) | 1374 (286) | 1549 (910) | 1379 (797) | 1075 (177) | 1452 (792) | 1002 (167) | 2009 (704) | 867 (789) | 1022 (809) | 922 (793) |
| Mojkovac | 0 | 0 | 780 (0) | 1597 (0) | 780 (0) | 467 (0) | 0 | 770 (0) | 107 (0) | 282 (0) | 1255 (274) | 0 | 0 | 0 |
| Nikšić | 334 (79) | 0 | 9121 (1346) | 19089 (8119) | 9121 (1344) | 5751 (1393) | 728 (0) | 5912 (820) | 4499 (0) | 4251 (768) | 15568 (3157) | 0 | 44 (0) | 0 |
| Petnjica | 0 | 0 | 543 (3) | 1482 (321) | 543 (3) | 373 (3) | 0 | 532 (1) | 171 (0) | 257 (0) | 857 (280) | 0 | 0 | 0 |
| Plav | 0 | 0 | 425 (0) | 1096 (513) | 425 (0) | 104 (0) | 0 | 418 (0) | 20 (0) | 20 (0) | 716 (93) | 0 | 0 | 0 |
| Pljevlja | 0 | 0 | 3197 (39) | 8908 (2128) | 3197 (39) | 1531 (39) | 0 | 3199 (39) | 454 (0) | 952 (18) | 6434 (1268) | 0 | 0 | 0 |
| Plužine | 0 | 0 | 367 (32) | 3259 (181) | 367 (32) | 158 (32) | 0 | 0 | 65 (0) | 101 (26) | 1310 (99) | 0 | 0 | 0 |
| Podgorica | 4081 (3219) | 9 (0) | 4410 (1798) | 4782 (1421) | 4295 (1725) | 5089 (4120) | 2879 (1160) | 4830 (1289) | 4836 (611) | 4812 (1465) | 6432 (4232) | 1545 (436) | 3105 (1454) | 2246 (859) |
| Rožaje | 0 | 0 | 112 (0) | 2248 (196) | 112 (0) | 46 (0) | 0 | 116 (0) | 0 | 9 (0) | 1219 (29) | 0 | 0 | 0 |
| Šavnik | 0 | 0 | 95 (0) | 2151 (211) | 95 (0) | 15 (0) | 0 | 0 | 4 (0) | 3 (0) | 936 (9) | 0 | 0 | 0 |
| Tivat | 203 (177) | 209 (83) | 71 (20) | 30 (13) | 68 (18) | 217 (164) | 217 (160) | 90 (11) | 216 (132) | 170 (17) | 217 (71) | 215 (186) | 217 (193) | 217 (189) |
| Tuzi | 1457 (1226) | 95 (0) | 1286 (358) | 1039 (410) | 1221 (356) | 1753 (1380) | 1540 (952) | 1582 (306) | 1629 (460) | 1476 (337) | 2133 (1329) | 1000 (476) | 1418 (715) | 1133 (644) |
| Ulcinj | 2641 (2514) | 2562 (1944) | 1015 (157) | 326 (77) | 969 (132) | 2679 (2203) | 2683 (2540) | 2044 (88) | 2681 (2536) | 844 (73) | 2711 (1676) | 2735 (2561) | 2736 (2244) | 2736 (2574) |
| Žabljak | 0 | 0 | 0 | 958 (8) | 0 | 0 | 0 | 0 | 0 | 0 | 17 (0) | 0 | 0 | 0 |
| Zeta | 680 (668) | 419 (0) | 9 (0) | 0 | 7 (0) | 680 (610) | 680 (668) | 327 (0) | 680 (662) | 227 (0) | 680 (312) | 680 (668) | 680 (668) | 680 (668) |

Where a municipality has no zone, the page points to the nearest S1 zone. The fix measures to the zone's edge now.
Examples:
- olive in Nikšić: Herceg Novi, 11.8 km from the border (c4: 11.6 km);
- vine in Pljevlja: **Podgorica, 54.0 km** (c4: Nikšić, 53.8 km). Before the fix, Podgorica's northern zones fell off
  the list;
- apricot in Gusinje: Tuzi, 37.7 km; in Rožaje: Tuzi, 72.7 km; in Žabljak: Podgorica, 65.5 km;
- cherry in Plužine (excluded by rule): Nikšić, 9.7 km.

## 4. Land the mask takes out

The mask did not change since c4, and every number in this table is the same.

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
| Vinova loza | elevation 612 664 | lowest winter temperature 229 995, slope 181 433, forest 66 617, aspect 46 394 |
| Maslina | lowest winter temperature 1 119 256 | forest 41 273, slope 24 395, elevation 15 455 |
| Jabuka | elevation 693 208 | slope 254 690, forest 181 708, heat 48 530, rock 24 988 |
| Šljiva | **forest 368 402** | slope 348 865, elevation 261 992, summer heat 83 881, rock 43 336, late frost 41 242 |
| Kruška | elevation 694 680 | slope 254 747, forest 180 340, heat 48 911, rock 24 988 |
| Dunja | elevation 766 358 | slope 231 923, forest 152 331, rock 21 069 |
| Breskva | elevation 542 263 | late frost 338 998, slope 212 256, forest 86 017 |
| Trešnja | elevation 568 766 | slope 229 855, forest 166 756, soil pH 63 706 |
| Kajsija | elevation 702 317 | slope 237 981, forest 123 636, late frost 109 943 |
| Orah | elevation 827 214 | slope 224 545, forest 113 913, winter chill hours 23 398 |
| Lijeska | elevation 499 491 | forest 306 485, slope 296 148, rock 33 203 |
| Smokva | lowest winter temperature 1 071 237 | forest 65 555, slope 51 609 |
| Nar | lowest winter temperature 1 009 327 | forest 85 695, slope 77 185 |
| Mandarina | lowest winter temperature 976 202 | forest 67 043, slope 60 269 |

Against c4:
- **Forest is now the most frequent limit for plum** and a top-three limit for apple, pear and quince.
- **Plum frost limits more again:** 14 899 ha in c4, 41 242 ha now. That is the frost S1 edge of 0.5.
- Plum summer heat limits less (100 689 to 83 881 ha): forest now binds first on much of that land.

## 6. Checks you should hear about

**Plantations keep their grade.** The forest rule spares the mapped plantations, and the numbers prove it:
- **Bar, 59 OSM olive groves (205.8 ha):** S1 115.0, S2 45.6, S3 10.9 and N 11.7 ha. That is exactly c4. Slope is
  still the main limit (48.0 ha), then soil pH (20.1 ha);
- **Ulcinj, olive land in the OSM file (155.4 ha):** S1 109.9, S2 28.4, S3 5.6 and N 3.3 ha, exactly c4;
- **all OSM plantations:** the share of their cells at S2 or better did not move in any group (section 8);
- **Ćemovsko polje, north end (Podgorica, 1 941.2 ha):** vine S1 1 118.9 ha, S2 3.4, S3 55.1, N 0.2 ha (c4: S1
  1 169.7, S2 5.6, S3 2.1). About 50 ha of tree cover outside the Plantaže vineyards dropped to S3.

**Olive outside the mapped groves.** Bar olive fell from 12 615 to 3 249 ha. The land Bar lost, by CORINE class:
- 4 840 ha broad-leaved forest (311) and 2 031 ha woodland and shrub (324);
- **1 716 ha "farmland with natural vegetation" (243) and 516 ha mixed small plots (242).** These are mosaic farm
  classes. Old olive trees on terraces that OSM has not mapped are likely among them. We cannot tell them apart from
  forest with the satellite.

CORINE has only 232 ha of olive groves (223) in Bar, and OSM 205.8 ha. If you know more groves in Bar or Ulcinj, they
are now S3 unless someone maps them in OSM.

**Fig and pomegranate at the documented sites.** These crops had the forest rule already, so little moved.
- **Golubovci (Zeta), 3 km around the village:** 1 215.8 of 1 321.2 scored ha are S1 for both (c4: 1 210.9).
- **Podgorica municipality, fig:** S1 1 455.0 ha and S2 2 818.1 ha (c4: 1 453.3 and 2 785.6).
- **Podgorica city, 3 km ring:** no change. Fig S2 141.6, S3 29.4 ha. Pomegranate S1 111.2, S2 30.4, S3 29.4 ha.
- **Pažići (Danilovgrad), 3 km ring:** no change. Pomegranate S2 896.5, S3 1 233.2, N 176.0 ha. Fig S3 607.1,
  N 1 698.6 ha.
- **Danilovgrad municipality:** no change. Fig has no S1 (S2 113.6 ha). Pomegranate has 153.6 ha S1.

**Plantations under the mask.** No change from c4:
- vineyards: 1 131 of 52 055 cells (2 %), almost all roads;
- olive: 243 of 9 096 cells (3 %);
- southern fruit: 222 of 17 591 cells (1 %);
- northern fruit: 22 of 2 190 cells (1 %).

**Vine in the Ćemovsko municipalities.** Vine S1: Podgorica 15 166.5 to 7 371.8 ha, Tuzi 7 714.4 to 6 034.0 ha,
Zeta 4 353.5 to 3 734.4 ha. The flat field itself held (above). Podgorica lost its forested hills.

**Hazel, apricot, cherry and walnut in the lowlands.** These four had the forest rule already.

| Crop | S1 + S2 below 200 m | Share of its S1 + S2 | Below 100 m | c4 below 200 m |
|---|---|---|---|---|
| Lijeska | 28 019 ha | 16 % | 23 342 ha | 27 381 ha |
| Kajsija | 28 242 ha | 40 % | 23 598 ha | 27 594 ha |
| Trešnja | 20 079 ha | 23 % | 15 889 ha | 19 548 ha |
| Orah | 16 705 ha | 28 % | 12 763 ha | 16 556 ha |

The small gains are the spared plantations in Ulcinj and Bar.

**Mandarin in Podgorica, Zeta and Tuzi.**

| Municipality | S1 ha | S2 ha | c4 S1 ha | c4 S2 ha |
|---|---|---|---|---|
| Podgorica | 2 803 | 2 847 | 2 788 | 2 827 |
| Zeta | 3 734 | 23 | 3 724 | 23 |
| Tuzi | 4 506 | 1 433 | 4 491 | 1 431 |

Nationally mandarin has 31 817 ha of S1 + S2. Winter temperature limits it most, then forest.

**Plum in the north.** The frost share is how often a frost at or below -2.2 °C fell in the bloom window, 1991 to 2020.
The frost layer did not change, so the shares are the c4 ones. The S1 edge is now a share of 0.5 (c4: 0.62). Berane
(0.59) and Mojkovac (0.56) lie above it, so their rings lost all S1.

| Town | Frost share | 3 km around the town now | c4 |
|---|---|---|---|
| Pljevlja | 0.42 | S1 506, S2 428, S3 556, N 156 ha | S1 966, S2 393, S3 133, N 155 ha |
| Bijelo Polje | 0.49 | S1 152, S2 286, S3 1 106, N 706 ha | S1 821, S2 432, S3 292, N 706 ha |
| Berane | 0.59 | S2 955, S3 638, N 269 ha | S1 1 270, S2 221, S3 102, N 269 ha |
| Rožaje | 0.32 | S1 174, S2 634, S3 987, N 434 ha | S1 269, S2 1 352, S3 173, N 434 ha |
| Plav | 0.43 | S1 478, S2 134, S3 778, N 733 ha | S1 647, S2 439, S3 303, N 733 ha |
| Gusinje | 0.28 | S1 797, S2 109, S3 675, N 1 053 ha | S1 1 105, S2 328, S3 147, N 1 053 ha |
| Andrijevica | 0.47 | S1 367, S2 124, S3 1 185, N 946 ha | S1 848, S2 522, S3 306, N 946 ha |
| Mojkovac | 0.56 | S2 453, S3 1 443, N 452 ha | S1 1 094, S2 532, S3 270, N 452 ha |
| Kolašin | 0.51 | S1 38, S2 357, S3 1 392, N 408 ha | S1 815, S2 761, S3 210, N 408 ha |
| Žabljak | 0.47 | S2 745, S3 435, N 737 ha | S2 1 089, S3 92, N 737 ha |
| Šavnik | 0.51 | S1 168, S2 641, S3 1 067, N 735 ha | S1 627, S2 1 036, S3 213, N 735 ha |
| Plužine | 0.48 | S1 12, S2 249, S3 490, N 1 323 ha | S1 249, S2 382, S3 121, N 1 323 ha |
| Petnjica | 0.52 | S1 280, S2 554, S3 1 244, N 433 ha | S1 1 265, S2 551, S3 262, N 433 ha |

Plum per municipality in the north:

| Municipality | S1 ha | S2 ha | S3 ha | N ha | c4 S1 / S2 ha |
|---|---|---|---|---|---|
| Bijelo Polje | 5 600 | 18 356 | 42 733 | 22 534 | 18 158 / 39 462 |
| Berane | 234 | 6 735 | 15 108 | 23 229 | 7 574 / 10 975 |
| Pljevlja | 7 575 | 29 026 | 59 171 | 28 438 | 31 286 / 56 167 |
| Andrijevica | 911 | 1 642 | 8 355 | 21 110 | 3 016 / 5 214 |
| Rožaje | 434 | 7 137 | 15 321 | 18 799 | 2 686 / 16 173 |
| Mojkovac | 0 | 2 428 | 8 285 | 21 709 | 2 710 / 5 168 |

Nikšić is still the top plum municipality: 49 956 ha of S1 + S2, of it 23 495 ha S1.

**Apple, pear and plum on the coast.** Their S1 + S2 in the six coastal municipalities:

| Crop | Now | c4 |
|---|---|---|
| Jabuka | 9 544 ha | 45 864 ha |
| Kruška | 9 396 ha | 45 044 ha |
| Šljiva | 7 675 ha | 49 285 ha |

- Bar apple: 3 800 ha (c4: 18 412). Its median height is 353 m, and 44 % of it is below 300 m.
- Bar plum: 2 345 ha (c4: 18 215), median 667 m, 10 % below 300 m.
- Podgorica plum: 9 166 ha (c4: 38 715), median 906 m, none below 300 m. The hot lowland plum of c4 is gone.

**Olive in the Nikšić basin.** Excluded as intended. All 206 682 scored ha are N, limited by winter temperature.

**Where D1 may have made the model too lenient.** The c4 list, updated:
1. **Plum frost in the north.** Plum is S1 where frost hits the bloom in up to 50 % of years (c4: 62 %). The source
   calls more than 40 % "nepovoljno". No OSM tag says the northern orchards are plum.
2. **Plum in the lowlands.** Mostly gone: the forest rule and the heat floor of 40 took it out (see above).
3. **One southern orchard fails on rock.** The 90 ha orchard above Kotor sits on CORINE "sparsely vegetated" land,
   which rates 40. No change.
4. **Apple and pear on the coast.** Down to about 9 500 ha each. 44 % of Bar apple still lies below 300 m.
5. **Olive slope up to 26° for S2.** Right for terraces. Generous for steep slopes nobody tends.
6. **Apple, pear, quince, cherry and walnut keep their height bands.** 32 to 70 % of the northern orchard cells lie
   above them.
7. **The northern test set is small and untyped:** 306 orchards, 2 147 cells, most in Pljevlja and Plužine.
8. **The validation now grades its own homework twice.** D1 set the edges on the validation's orchard cells, and the
   forest rule spares exactly those cells (section 8).

## 7. Flat ranking at the top (saturation)

Some cells reach the full index of 100, because every factor sits inside its ideal range. Inside S1, cells at 100
cannot be told apart.

| Crop | Scored cells at 100 | S1 cells at 100 | Municipality with the highest share at 100 | c4 S1 cells at 100 |
|---|---|---|---|---|
| Vinova loza | 1.3 % | 45 % | Zeta 71.2 % | 34 % |
| Maslina | 0 % | 0 % | - | 0 % |
| Jabuka | 0.1 % | 5 % | Podgorica 0.3 % | 6 % |
| Šljiva | 0 % | 0 % | Bar 0.2 % | 1 % |
| Kruška | 0.1 % | 6 % | Podgorica 0.4 % | 8 % |
| Dunja | 1.5 % | 40 % | Tuzi 15.3 % | 45 % |
| Breskva | 0.3 % | 16 % | Ulcinj 4.1 % | 23 % |
| Trešnja | 0.1 % | 13 % | Podgorica 0.7 % | 13 % |
| Kajsija | 0.3 % | 18 % | Ulcinj 11.4 % | 18 % |
| Orah | 0.1 % | 18 % | Podgorica 0.9 % | 18 % |
| Lijeska | 1.5 % | 32 % | Tuzi 15.2 % | 32 % |
| Smokva | 1.0 % | 52 % | Zeta 33.4 % | 51 % |
| Nar | 1.4 % | 66 % | Zeta 76.4 % | 66 % |
| Mandarina | 1.1 % | 57 % | Zeta 60.3 % | 57 % |

Vine S1 is flatter now: 45 % of its S1 cells sit at 100 (c4: 34 %). The forest rule took the hilly S1 land, which
scored below 100, and left the flat valley floors, which score 100. In Zeta, the best zone of vine, fig, pomegranate
and mandarin still averages 100.0, so size, not quality, ranks the zones there.

## 8. Validation against OSM plantations (information only)

| Group | Polygons in the test | AUC per polygon | Plantation cells S2 or better | Background S2 or better | Lift | c4 AUC | c4 background | c4 lift |
|---|---|---|---|---|---|---|---|---|
| Vinova loza | 34 | 0.916 [0.868, 0.947] | 97.8 % | 19.9 % | 4.93 | 0.864 [0.810, 0.903] | 30.6 % | 3.19 |
| Maslina | 51 | 0.967 [0.954, 0.979] | 90.5 % | 17.9 % | 5.05 | 0.920 [0.894, 0.944] | 50.2 % | 1.81 |
| Northern fruit | 306 | 0.915 [0.903, 0.926] | 95.7 % | 22.1 % | 4.33 | 0.834 [0.816, 0.851] | 53.1 % | 1.80 |
| Southern fruit | 524 | 0.882 [0.874, 0.889] | 81.8 % | 21.4 % | 3.83 | 0.675 [0.663, 0.688] | 65.5 % | 1.25 |

- The share of plantation cells at S2 or better is the same as in c4 in every group, to the tenth of a point.
- The background fell hard: about a fifth of the land is S2 or better now (17.9 to 22.1 %), against 30.6 to 65.5 %
  in c4.
  So AUC and lift rose in every group.
- **Do not read the gain as proof.** The forest rule spares the cells inside OSM plantations, and these are the same
  polygons the test uses. The plantation side of the test could not get worse by design. The test cannot tell us
  whether the rule hurts real plantations that OSM has not mapped (see the Bar olive check in section 6).

Plantations that score low (no change from c4):
- **Vine:** two Nikšić vineyards at about 800 m (22.4 and 18.4 ha), limited by elevation, and a 3.6 ha Kolašin plot at
  24.7° slope.
- **Northern fruit:** one 0.5 ha Pljevlja orchard at 24.3° slope.
- **Southern fruit:** a 90 ha orchard above Kotor is limited by rock (CORINE "sparsely vegetated"). Peach plots in
  Nikšić are limited by frost.
- One OSM orchard is tagged as apple (0.1 ha). It is N.

Above 1 500 m, no olive, peach or vine cell reaches S3 or better.

## 9. Your calls in this build, and what is still an estimate

Applied:
- **New: forest for every crop (2026-12-07).** Tree cover scores at most 49 (top of S3) for all 14 crops. Cells in OSM
  vineyards, orchards and olive groves, and on CORINE 221, 222 and 223, keep their grade. This replaces the call of
  2026-11-20 (7 newer crops only).
- **New: plum tightened halfway (2026-12-07).** Frost S1 edge 0.5 (was 0.62). Summer heat floor 40 (was 60): summer
  heat alone can now make plum S3.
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
- the forest cap of 49 and which land counts as a real plantation (OSM and CORINE 221 to 223 only);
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

Open for you:
- **Mosaic farmland under trees.** Should CORINE 242 and 243 (mixed small plots, farmland with natural vegetation) be
  spared from the forest rule too? In Bar alone that is 2 232 ha of olive land. It would also spare some real scrub.
- **The page text.** The crop result still says tree cover "više ne obara ocjenu" (`LAND_COVER_NOTE` in
  `web/src/explain/templates.ts`). That is no longer true for any crop.

## 10. Chill values were wrong in every earlier v2 build

A coding mistake in the climate export moved the temperature limits of the chill count. Every chill value in the v2
builds before c3 was wrong, including b7b. Task C2 fixed it and rebuilt the climate grid. c3, c4 and this build use the
fixed values. In b7b chill was not scored, so no class changed. Only the numbers in the popup were wrong.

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
Chill portions limit plum on 163 ha and apricot on 65 ha. On the coast, summer heat limits apple, not chill.
