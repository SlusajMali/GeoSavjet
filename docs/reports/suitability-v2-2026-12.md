# Suitability v2: before and after (December 2026)

Rebuild of 2026-12-07 night (task C4), from commit 262524e. It replaces the evening build of 2026-12-06 (task C3,
commit 4a9127f, called "c3" below). New grids are in `web/public/data/suitability-v2`. The c3 grids were moved, not
deleted, to `C:\geosavjet-data\derived\suitability-v2-c3`. The b7b grids are still in
`C:\geosavjet-data\derived\suitability-v2-b7b`. The site still serves the old grids in `web/public/data/suitability`
until you have looked at the preview and given your word.

What changed since c3:
- **Calibration on real plantations (task D1, your call of 2026-12-07).** Plum frost, plum summer heat and plum height
  were widened to fit the northern orchards. Olive slope was widened to fit the terraced groves. Frost, chill and heat
  never push apple, pear, quince, cherry, apricot, walnut, hazel and plum below S2 any more (floor 60). Vine aspect
  never pushes below S3 (floor 40).
- **Farmland on town land (task D2).** CORINE and OSM farmland on PPCG town building land is now graded: 10 057.8 ha
  more land, for example the north of Ćemovsko polje.
- Plantations on town land (C1) and the chill fix (C2) were already in c3. Section 10 covers the chill fix.

Every number below comes from the built files, from `C:\geosavjet-data\derived\mask_v2\report.json`, or from
`web/public/data/validation/crops-v2.json`. The validation numbers are for information only: nothing was tuned to the
AUC. D1 did tune the criteria on the observed plantation cells, so the validation is no longer an independent test.

## 1. What ran

| Step | Result |
|---|---|
| Mask rebuilt by task D2 (farmland on town land stays gradable) | Already done before this build. Town land masked: 25 646.1 ha, was 36 699.0 ha. |
| ERA5-Land climate grid | Unchanged since c3 (file of 2026-12-06 20:37). The plum frost shares in section 6 still hold. |
| Full build, 14 crops x 25 municipalities, plus the 100 m overview | Exit 0, no errors, 1 h 13 min at idle priority. Log: `C:\geosavjet-data\derived\build-v2-c4-2026-12-07.log`. |
| `best.json` (largest suitable area per crop) | Exit 0. Written from S1 + S2. |
| Validation against OSM orchards and vineyards | Exit 0. Log: `C:\geosavjet-data\derived\validate-v2-c4-2026-12-07.log`. |

## 2. Hectares per crop, c3 and now

S1 means very suitable, S2 suitable with limits, S3 marginal and N not suitable. The worst single factor sets the class.

This build scores 1 219 628 ha, against 1 210 865 ha in c3. The 8 763 ha gained are farmland on town land.

| Crop | S1 ha | S2 ha | S3 ha | N ha | S1+S2 ha | c3 S1+S2 ha | change ha |
|---|---|---|---|---|---|---|---|
| Vinova loza | 82 328 | 18 823 | 80 871 | 1 037 606 | 101 151 | 96 351 | +4 800 |
| Maslina | 24 280 | 26 219 | 37 411 | 1 131 718 | 50 499 | 43 636 | +6 863 |
| Jabuka | 51 024 | 213 902 | 94 516 | 860 186 | 264 926 | 254 378 | +10 548 |
| Šljiva | 234 429 | 363 601 | 161 405 | 460 194 | 598 030 | 108 781 | **+489 249** |
| Kruška | 49 192 | 213 839 | 96 301 | 860 296 | 263 031 | 254 100 | +8 931 |
| Dunja | 118 364 | 114 207 | 40 525 | 946 532 | 232 571 | 225 845 | +6 726 |
| Breskva | 70 600 | 56 800 | 22 620 | 1 069 608 | 127 400 | 122 994 | +4 406 |
| Trešnja | 10 985 | 74 213 | 262 331 | 872 100 | 85 198 | 80 786 | +4 412 |
| Kajsija | 22 371 | 47 164 | 228 663 | 921 430 | 69 535 | 30 174 | **+39 361** |
| Orah | 9 337 | 50 992 | 174 005 | 985 295 | 60 329 | 54 181 | +6 148 |
| Lijeska | 58 915 | 110 425 | 377 741 | 672 546 | 169 340 | 163 303 | +6 037 |
| Smokva | 22 149 | 7 904 | 92 227 | 1 097 348 | 30 053 | 27 197 | +2 856 |
| Nar | 25 617 | 14 178 | 139 490 | 1 040 342 | 39 795 | 36 407 | +3 388 |
| Mandarina | 23 666 | 7 424 | 110 529 | 1 078 009 | 31 090 | 27 998 | +3 092 |

What moved and why:
- **Plum grew more than fivefold.** S1 went from 0 to 234 429 ha. S1 + S2 is now 49 % of all scored land in the
  country. The new frost edges, the 22 °C summer edge, the wider height band and the floor of 60 all add up.
  The biggest gains are Nikšić (28 380 to 144 642 ha), Pljevlja (1 135 to 87 453 ha), Bijelo Polje (2 582 to
  57 620 ha), Podgorica (5 472 to 38 715 ha) and Plužine (86 to 29 616 ha).
- **Apricot more than doubled** (30 174 to 69 535 ha). Its frost floor went from 40 to 60, so frost alone now gives S2.
  Almost all of the gain is S2 (9 946 to 47 164 ha). Nikšić went from 228 to 13 329 ha, Podgorica from 3 223 to
  10 788 ha and Danilovgrad from 0 to 6 591 ha.
- **Apple and pear** gained 10 548 and 8 931 ha. Quince, whose criteria did not change, gained 6 726 ha from farmland
  on town land alone. The rest is the floor of 60 on heat and chill, which turns some warm lowland from S3 into S2.
  Podgorica gained 2 164 ha of apple, Bar 1 598 ha.
- **Olive** gained 6 863 ha, mostly on the coast. The slope edges are wider now (S2 up to 26°). Bar went from
  10 300 to 12 615 ha, Ulcinj from 14 639 to 15 852 ha.
- **Vine** gained 4 800 ha of S1 + S2, all from farmland on town land (Podgorica +1 596, Danilovgrad +726, Bar +602,
  Tuzi +567, Zeta +543 ha). Vine S3 grew from 63 249 to 80 871 ha, mostly from the aspect floor of 40: land that
  aspect alone made N is now S3.
- **The other crops** gained 2 856 to 6 726 ha, all from farmland on town land. Their criteria did not change.

The municipality with the most S1 + S2 land per crop (`best.json`):
- olive, fig and mandarin: Ulcinj;
- vine and pomegranate: **Podgorica** (pomegranate: c3 said Ulcinj);
- apple, **plum**, pear, quince, cherry, **apricot**, walnut and hazel: Nikšić (c3 said Cetinje for plum and Ulcinj
  for apricot);
- peach: Cetinje.

## 3. Zones per municipality

A zone is a block of at least 1 ha of S1 or S2 land. The second table gives the zone count for each municipality, with
the S1 zones in brackets.

| Crop | Municipalities with an S1 zone | Only S2 zones (the page lists S2) | No zone at all |
|---|---|---|---|
| Vinova loza | 12 | Kolašin | Andrijevica, Berane, Bijelo Polje, Gusinje, Mojkovac, Petnjica, Plav, Pljevlja, Plužine, Rožaje, Šavnik, Žabljak |
| Maslina | 6 | Cetinje, Podgorica, Tuzi, Zeta | Andrijevica, Berane, Bijelo Polje, Danilovgrad, Gusinje, Kolašin, Mojkovac, Nikšić, Petnjica, Plav, Pljevlja, Plužine, Rožaje, Šavnik, Žabljak |
| Jabuka | 17 | Andrijevica, Gusinje, Mojkovac, Plav, Rožaje, Šavnik, Žabljak, Zeta | - |
| Šljiva | 24 | Zeta | - |
| Kruška | 17 | Andrijevica, Gusinje, Mojkovac, Plav, Rožaje, Šavnik, Žabljak, Zeta | - |
| Dunja | 18 | Andrijevica, Mojkovac, Plav, Rožaje, Šavnik | Gusinje, Žabljak |
| Breskva | 10 | Danilovgrad, Nikšić | Andrijevica, Berane, Bijelo Polje, Gusinje, Kolašin, Mojkovac, Petnjica, Plav, Pljevlja, Plužine, Rožaje, Šavnik, Žabljak |
| Trešnja | 16 | Andrijevica, Gusinje, Mojkovac, Plav, Rožaje, Zeta | Plužine, Šavnik, Žabljak (all three excluded by rule) |
| Kajsija | 10 | Andrijevica, Berane, Bijelo Polje, Danilovgrad, Kolašin, Mojkovac, Nikšić, Petnjica, Plav, Pljevlja, Plužine, Šavnik | Gusinje, Rožaje, Žabljak |
| Orah | 16 | Andrijevica, Mojkovac, Petnjica, Plav, Rožaje, Šavnik, Zeta | Gusinje, Žabljak |
| Lijeska | 23 | Gusinje, Žabljak | - |
| Smokva | 10 | Danilovgrad | Andrijevica, Berane, Bijelo Polje, Gusinje, Kolašin, Mojkovac, Nikšić, Petnjica, Plav, Pljevlja, Plužine, Rožaje, Šavnik, Žabljak |
| Nar | 11 | Nikšić | Andrijevica, Berane, Bijelo Polje, Gusinje, Kolašin, Mojkovac, Petnjica, Plav, Pljevlja, Plužine, Rožaje, Šavnik, Žabljak |
| Mandarina | 9 | Danilovgrad | Andrijevica, Berane, Bijelo Polje, Cetinje (excluded by rule), Gusinje, Kolašin, Mojkovac, Nikšić, Petnjica, Plav, Pljevlja, Plužine, Rožaje, Šavnik, Žabljak |

Against c3:
- plum has S1 zones in 24 municipalities (c3: none). Only Zeta has S2 zones alone (9 small ones). Mojkovac, Šavnik
  and Žabljak now have plum zones;
- apricot now has S2 zones in 11 more municipalities, among them Danilovgrad (2 941 zones) and Bijelo Polje (1 968);
- Zeta has apple and pear zones again (9 and 7 small S2 zones; c3: none).

| Opština | Vinova loza | Maslina | Jabuka | Šljiva | Kruška | Dunja | Breskva | Trešnja | Kajsija | Orah | Lijeska | Smokva | Nar | Mandarina |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Andrijevica | 0 | 0 | 937 (0) | 3298 (875) | 937 (0) | 535 (0) | 0 | 810 (0) | 241 (0) | 308 (0) | 1339 (392) | 0 | 0 | 0 |
| Bar | 3046 (1908) | 2379 (659) | 4029 (1038) | 4290 (1393) | 3989 (999) | 3993 (2415) | 4074 (2636) | 3017 (713) | 3115 (2188) | 2520 (406) | 3324 (2184) | 3365 (2716) | 3403 (2274) | 3395 (2776) |
| Berane | 0 | 0 | 1595 (113) | 4463 (1317) | 1595 (113) | 1117 (113) | 0 | 1146 (72) | 592 (0) | 697 (32) | 2027 (635) | 0 | 0 | 0 |
| Bijelo Polje | 0 | 0 | 5989 (730) | 10841 (3971) | 5989 (731) | 4569 (730) | 0 | 4697 (700) | 1968 (0) | 2820 (247) | 6692 (2421) | 0 | 0 | 0 |
| Budva | 931 (469) | 804 (268) | 984 (262) | 1059 (427) | 974 (254) | 1123 (618) | 1143 (700) | 583 (145) | 669 (414) | 479 (16) | 740 (319) | 716 (537) | 753 (601) | 736 (582) |
| Cetinje | 2480 (1351) | 311 (0) | 6254 (1142) | 8069 (5190) | 6240 (1140) | 4683 (1600) | 4431 (1330) | 6331 (1194) | 5073 (873) | 4520 (1127) | 9931 (4132) | 1797 (838) | 2823 (1156) | 0 |
| Danilovgrad | 2093 (1329) | 0 | 1845 (511) | 2681 (705) | 1777 (476) | 2254 (1733) | 798 (0) | 3057 (418) | 2941 (0) | 2977 (384) | 3626 (2694) | 38 (0) | 1426 (56) | 463 (0) |
| Gusinje | 0 | 0 | 253 (0) | 719 (264) | 253 (0) | 0 | 0 | 339 (0) | 0 | 0 | 460 (0) | 0 | 0 | 0 |
| Herceg Novi | 1166 (734) | 863 (331) | 1411 (292) | 1909 (666) | 1403 (269) | 1425 (741) | 1462 (862) | 410 (29) | 888 (558) | 676 (44) | 1321 (262) | 885 (553) | 1154 (759) | 950 (626) |
| Kolašin | 185 (0) | 0 | 2699 (552) | 7871 (1541) | 2701 (556) | 2003 (697) | 0 | 721 (42) | 283 (0) | 331 (20) | 1715 (255) | 0 | 0 | 0 |
| Kotor | 1555 (885) | 934 (459) | 2104 (490) | 2772 (1271) | 2078 (452) | 2170 (1158) | 2048 (952) | 1075 (177) | 1452 (792) | 1002 (167) | 2009 (704) | 867 (789) | 1022 (809) | 922 (793) |
| Mojkovac | 0 | 0 | 1091 (0) | 2654 (660) | 1091 (0) | 589 (0) | 0 | 770 (0) | 107 (0) | 282 (0) | 1255 (274) | 0 | 0 | 0 |
| Nikšić | 590 (96) | 0 | 7701 (1138) | 15829 (7563) | 7699 (1143) | 5049 (1202) | 750 (0) | 5913 (820) | 4500 (0) | 4252 (768) | 15569 (3158) | 0 | 44 (0) | 0 |
| Petnjica | 0 | 0 | 549 (3) | 1822 (510) | 549 (3) | 358 (3) | 0 | 532 (1) | 171 (0) | 257 (0) | 857 (280) | 0 | 0 | 0 |
| Plav | 0 | 0 | 372 (0) | 2162 (480) | 372 (0) | 77 (0) | 0 | 416 (0) | 20 (0) | 20 (0) | 714 (92) | 0 | 0 | 0 |
| Pljevlja | 0 | 0 | 4330 (89) | 11418 (4518) | 4330 (89) | 2259 (89) | 0 | 3201 (39) | 456 (0) | 953 (18) | 6435 (1269) | 0 | 0 | 0 |
| Plužine | 0 | 0 | 688 (73) | 4439 (736) | 688 (73) | 410 (73) | 0 | 0 | 59 (0) | 92 (24) | 1299 (89) | 0 | 0 | 0 |
| Podgorica | 3658 (2559) | 7 (0) | 3443 (1108) | 6616 (1512) | 3369 (1056) | 3744 (2808) | 1944 (801) | 4831 (1289) | 4837 (611) | 4813 (1465) | 6431 (4233) | 1546 (436) | 3106 (1455) | 2247 (860) |
| Rožaje | 0 | 0 | 186 (0) | 4059 (520) | 186 (0) | 64 (0) | 0 | 116 (0) | 0 | 9 (0) | 1219 (29) | 0 | 0 | 0 |
| Šavnik | 0 | 0 | 152 (0) | 2502 (381) | 152 (0) | 25 (0) | 0 | 0 | 4 (0) | 3 (0) | 936 (9) | 0 | 0 | 0 |
| Tivat | 378 (273) | 304 (104) | 229 (44) | 184 (30) | 223 (41) | 401 (273) | 401 (241) | 90 (11) | 216 (132) | 170 (17) | 217 (71) | 215 (186) | 217 (193) | 217 (189) |
| Tuzi | 1324 (1096) | 85 (0) | 1082 (227) | 1380 (368) | 1027 (226) | 1461 (1103) | 1251 (808) | 1588 (306) | 1635 (466) | 1482 (337) | 2139 (1335) | 1006 (476) | 1424 (720) | 1139 (650) |
| Ulcinj | 2162 (1944) | 1929 (1342) | 1135 (151) | 1258 (140) | 1098 (130) | 2242 (1729) | 2245 (1983) | 1995 (88) | 2643 (2509) | 803 (73) | 2673 (1649) | 2697 (2534) | 2698 (2219) | 2698 (2547) |
| Žabljak | 0 | 0 | 1 (0) | 1333 (8) | 1 (0) | 0 | 0 | 0 | 0 | 0 | 17 (0) | 0 | 0 | 0 |
| Zeta | 578 (572) | 317 (0) | 9 (0) | 9 (0) | 7 (0) | 578 (523) | 578 (572) | 326 (0) | 679 (661) | 225 (0) | 679 (311) | 679 (667) | 679 (667) | 679 (667) |

Where a municipality has no zone, the page points to the nearest S1 zone. Examples:
- olive in Nikšić: Herceg Novi, 11.6 km from the border (no change);
- vine in Pljevlja: Nikšić, 53.8 km (c3: Podgorica, 49.2 km);
- apricot in Gusinje: Tuzi, 37.9 km; in Rožaje: Tuzi, 72.9 km; in Žabljak: Podgorica, 65.6 km;
- cherry in Plužine (excluded by rule): Nikšić, 9.9 km.

## 4. Land the mask takes out

These hectares count cells inside the 25 municipalities, and a cell has one reason only. Reason 8 covers cells the
satellite sees as water, built-up land, snow or wetland that none of reasons 1 to 7 already covers.

| Reason | ha | c3 ha |
|---|---|---|
| 1 public green space | 436.4 | 345.8 |
| 2 buildings | 3 537.4 | 3 154.5 |
| 3 graveyard, church | 229.2 | 196.2 |
| 4 institution, technical site | 529.2 | 470.5 |
| 5 road, railway | 11 319.0 | 10 889.1 |
| 6 national park, strict or special reserve | 80 619.1 | 80 619.1 |
| 7 PPCG town building land ("gradske površine") | 25 646.1 | 36 699.0 |
| 8 satellite: water, built-up, snow or wetland | 13 277.0 | 11 987.9 |
| total | 135 593.4 | 144 362.1 |

Town land now keeps two kinds of land gradable:
- **1 336.2 ha** of OSM vineyards and orchards (since c3);
- **10 057.8 ha** of farmland: CORINE classes 211 to 244 and OSM `landuse=farmland` (new). CORINE maps nothing smaller
  than 25 ha, so this never frees a single garden between houses.

Reason 7 fell by 11 052.9 ha. Part of the freed land is still masked for another reason, so reasons 1 to 5 and 8 grew.
Reason 8 grew most (+1 289.1 ha): built-up farmland on town land is still taken out by the satellite check.

Labels only. They are shown in the popup and do not change the class:
- village building land: 50 516.0 ha;
- nature park or natural monument: 80 589.8 ha;
- Emerald site: 196 763.0 ha;
- area in the protection procedure: 103 312.1 ha;
- monastery: 5.3 ha;
- drinking-water protection zone: 112 415.9 ha.

National parks cost farmland. The national park rule (reason 6) removes **929.8 ha** of land that ESA WorldCover maps
as cropland, and 0.5 ha of OSM vineyards and orchards. This did not change.

## 5. What limits each crop most

The limiting factor is the factor with the lowest rating in a cell. The table counts every scored cell that has a limit.
"Heat" is the April to October mean for apple, pear and vine, and the June to August mean for plum.

| Crop | Most frequent limit (ha) | Next |
|---|---|---|
| Vinova loza | elevation 616 996 | lowest winter temperature 232 091, slope 190 957, aspect 49 408 |
| Maslina | lowest winter temperature 1 127 651 | slope 28 285, soil pH 17 587, elevation 16 771 |
| Jabuka | elevation 794 430 | slope 274 625, heat 72 065, rock 24 988 |
| Šljiva | slope 413 563 | elevation 381 794, summer heat 100 689, rock 43 336, late frost 14 899 |
| Kruška | elevation 799 514 | slope 274 508, heat 69 261, rock 24 988 |
| Dunja | elevation 820 733 | slope 254 126, rock 21 069 |
| Breskva | elevation 550 165 | late frost 360 198, slope 225 189 |
| Trešnja | elevation 568 223 | slope 229 813, forest 167 388, soil pH 63 662 |
| Kajsija | elevation 702 316 | slope 237 822, forest 124 417, late frost 109 888 |
| Orah | elevation 827 130 | slope 224 543, forest 114 188, winter chill hours 23 212 |
| Lijeska | elevation 499 476 | forest 307 268, slope 296 027, rock 33 203 |
| Smokva | lowest winter temperature 1 071 188 | forest 66 317, slope 51 448 |
| Nar | lowest winter temperature 1 009 326 | forest 86 455, slope 77 027 |
| Mandarina | lowest winter temperature 976 181 | forest 67 804, slope 60 109 |

"Forest" means WorldCover tree cover where the forest rule for the seven new crops binds: the land would need clearing first.

Against c3:
- **Plum frost almost stopped limiting:** 553 367 ha in c3, 14 899 ha now. Slope and height now limit plum.
- **Vine aspect** fell from 147 371 to 49 408 ha because of the floor of 40.
- **Apricot frost** fell from 190 768 to 109 888 ha because of the floor of 60.
- **Winter chill** still rarely limits. Chill portions limit 890 ha (plum 828, apricot 62). Chill hours limit walnut on
  23 212 ha (c3: 31 257) and hazel on 1 427 ha (c3: 3 546).

## 6. Checks you should hear about

**Fig and pomegranate at the documented sites.** Neither crop got a new criterion, so only the mask moved them.
- **Golubovci (Zeta).** Inside 3 km of the village, 1 210.9 of 1 321.2 scored ha are S1 for both fig and pomegranate
  (c3: 959.4 of 1 054.3). The gain is farmland on town land.
- **Podgorica municipality, fig.** S1 1 453.3 ha and S2 2 785.6 ha (c3: 879.6 and 2 065.5). The main limit is still
  the lowest winter temperature.
- **Podgorica city.** The 3 km ring is now graded on 171.0 ha (c3: 4.8 ha). Fig there is S2 141.6 ha and S3 29.4 ha.
  Pomegranate is S1 111.2 ha, S2 30.4 ha and S3 29.4 ha. That is still too little to say much.
- **Jelenak.** We cannot place it: OSM has no Jelenak in Danilovgrad, only five places of that name in the north.
  Pažići, the juice-factory village named in the same gov.me source, is the closest point we have:
  - pomegranate within 3 km of Pažići: S2 896.5 ha, S3 1 233.2 ha, N 176.0 ha (c3: S2 638, S3 1 058, N 174), limited
    by winter temperature and forest;
  - fig within 3 km of Pažići: S3 607.1 ha and N 1 698.6 ha (c3: S3 355, N 1 515), all from winter temperature.
- **Danilovgrad municipality as a whole.** Fig has no S1 (S2 113.6 ha). Pomegranate has 153.6 ha S1.

**Terraced coastal olive on town land.** The groves were already graded in c3. Now the slope edges are wider.
- **Bar.** 59 OSM olive groves cover 205.8 ha:
  - S1 115.0, S2 45.6, S3 10.9 and N 11.7 ha (c3: S1 101.0, S2 37.6, S3 14.7, N 29.9);
  - 22.5 ha stay masked for other reasons: 17.0 satellite (reason 8), 3.6 roads, 1.2 buildings, 0.6 graveyard,
    0.1 public green. No change;
  - slope is still the main limit (48.0 ha, c3 66.1), then soil pH (20.1 ha). 49 % of the scored cells are steeper than 15°.
- **Ulcinj.** The olive land in the OSM file covers 155.4 ha in two polygons. S1 109.9, S2 28.4, S3 5.6 and N 3.3 ha
  (c3: S1 87.8, S2 35.1, S3 10.5, N 13.8). Slope limits 29.7 ha. Half of the scored cells are steeper than 15°.
- **All OSM olive groves:** 90.5 % of their cells are now S2 or better (c3: 79.3 %).

**Plantations under the mask.** The validation counts the OSM plantation cells that the mask still takes out. No change from c3:
- vineyards: 1 131 of 52 055 cells (2 %), almost all roads;
- olive: 243 of 9 096 cells (3 %);
- southern fruit: 222 of 17 591 cells (1 %), one of them still town land;
- northern fruit: 22 of 2 190 cells (1 %).

**Ćemovsko polje, north end (Podgorica).** This is the strip south of the city, up to the Tuzi and Zeta border
(1 941.2 ha inside Podgorica). It was blank on your Podgorica vine screen.

| | c3 | now |
|---|---|---|
| graded | 612.4 ha (only the Plantaže vineyards) | 1 177.6 ha |
| vine S1 / S2 / S3 / N | 612.4 / 0 / 0 / 0 ha | 1 169.7 / 5.6 / 2.1 / 0.2 ha |
| still town land (reason 7) | 1 293.3 ha | 591.5 ha, none of it farmland in CORINE |
| satellite built-up or water (reason 8) | 7.1 ha | 76.1 ha |
| roads (reason 5) | 28.1 ha | 61.3 ha |

Vine S1 in the three Ćemovsko municipalities: Podgorica 13 585.7 to 15 166.5 ha, Tuzi 7 148.9 to 7 714.4 ha,
Zeta 3 811.6 to 4 353.5 ha. Most of the field lies in Tuzi and Zeta. The Podgorica screen now draws neighbouring
municipalities faintly, so that land is visible there.

**Hazel, apricot, cherry and walnut in the lowlands.** These four have no heat criterion. Their S1 + S2 land below 200 m:

| Crop | S1 + S2 below 200 m | Share of its S1 + S2 | Below 100 m | c3 below 200 m |
|---|---|---|---|---|
| Lijeska | 27 381 ha | 16 % | 22 970 ha | 23 674 ha |
| Kajsija | 27 594 ha | 40 % | 23 220 ha | 17 979 ha |
| Trešnja | 19 548 ha | 23 % | 15 599 ha | 16 934 ha |
| Orah | 16 556 ha | 27 % | 12 699 ha | 13 148 ha |

- Lowland land grew for all four, from farmland on town land and the floor of 60 on frost and chill.
- Apricot grew most in the lowlands (+9 615 ha), but even more in the hills, so its lowland share fell from 60 % to 40 %.

**Mandarin in Podgorica, Zeta and Tuzi.** Before v2, mandarin had no good or less-suitable land in these three.

| Municipality | S1 ha | S2 ha | c3 S1 ha | c3 S2 ha |
|---|---|---|---|---|
| Podgorica | 2 788 | 2 827 | 1 745 | 2 550 |
| Zeta | 3 724 | 23 | 3 215 | 23 |
| Tuzi | 4 491 | 1 431 | 3 943 | 1 425 |

Nationally mandarin has 31 090 ha of S1 + S2. Only winter temperature limits it. The gain is farmland on town land.

**Plum in the north.** The frost share is how often a frost at or below -2.2 °C fell in the bloom window, 1991 to 2020.
The window moves with height, and cold-air pooling is included, as in the build. The frost layer did not change, so
the shares are the c3 ones. The new S1 edge is a share of 0.62. Every northern town lies below it, so frost no longer
holds plum back near any of them.

| Town | Frost share | 3 km around the town now | c3 |
|---|---|---|---|
| Pljevlja | 0.42 | S1 966, S2 393, S3 133, N 155 ha | S3 1 067, N 216 ha |
| Bijelo Polje | 0.49 | S1 821, S2 432, S3 292, N 706 ha | S3 1 283, N 805 ha |
| Berane | 0.59 | S1 1 270, S2 221, S3 102, N 269 ha | S3 1 385, N 307 ha |
| Rožaje | 0.32 | S1 269, S2 1 352, S3 173, N 434 ha | S2 978, S3 468, N 419 ha |
| Plav | 0.43 | S1 647, S2 439, S3 303, N 733 ha | S2 30, S3 734, N 903 ha |
| Gusinje | 0.28 | S1 1 105, S2 328, S3 147, N 1 053 ha | S2 1 302, S3 238, N 1 054 ha |
| Andrijevica | 0.47 | S1 848, S2 522, S3 306, N 946 ha | S3 1 452, N 1 093 ha |
| Mojkovac | 0.56 | S1 1 094, S2 532, S3 270, N 452 ha | S3 1 614, N 573 ha |
| Kolašin | 0.51 | S1 815, S2 761, S3 210, N 408 ha | S3 1 381, N 518 ha |
| Žabljak | 0.47 | S2 1 089, S3 92, N 737 ha | S3 915, N 619 ha |
| Šavnik | 0.51 | S1 627, S2 1 036, S3 213, N 735 ha | S3 1 726, N 853 ha |
| Plužine | 0.48 | S1 249, S2 382, S3 121, N 1 323 ha | S3 670, N 1 397 ha |
| Petnjica | 0.52 | S1 1 265, S2 551, S3 262, N 433 ha | S3 1 934, N 540 ha |

Plum per municipality in the north:

| Municipality | S1 ha | S2 ha | S3 ha | N ha | c3 S1 / S2 ha |
|---|---|---|---|---|---|
| Bijelo Polje | 18 158 | 39 462 | 9 072 | 22 531 | 0 / 2 582 |
| Berane | 7 574 | 10 975 | 3 529 | 23 228 | 0 / 779 |
| Pljevlja | 31 286 | 56 167 | 8 334 | 28 422 | 0 / 1 135 |
| Andrijevica | 3 016 | 5 214 | 2 678 | 21 109 | 0 / 640 |
| Rožaje | 2 686 | 16 173 | 4 034 | 18 797 | 0 / 2 531 |
| Mojkovac | 2 710 | 5 168 | 2 839 | 21 705 | 0 / 0 |

- These match the D1 test builds of the same six municipalities to the hectare.
- Nationally, slope and height now limit plum most, not frost (section 5).
- Nikšić is now the top plum municipality (144 642 ha S1 + S2, of it 77 879 ha S1). Cetinje led in c3.

**Apple, pear and plum on the coast.** Their S1 + S2 in the six coastal municipalities:

| Crop | Now | c3 |
|---|---|---|
| Jabuka | 45 864 ha | 43 023 ha |
| Kruška | 45 044 ha | 42 784 ha |
| Šljiva | 49 285 ha | 20 872 ha |

- Bar apple: 18 412 ha (S1 5 243, S2 13 170). Its median height is 402 m, and 37 % of it is below 300 m.
- Coastal plum more than doubled: the summer S1 edge moved from 20 to 22 °C and the floor makes hot land S2 at worst.
  Bar plum: 18 215 ha, median 440 m, 34 % below 300 m. Kotor 11 959 ha, Herceg Novi 8 930 ha.

**Olive in the Nikšić basin.** Excluded as intended. All 206 682 scored ha are N, limited by winter temperature.
The nearest olive zone is in Herceg Novi, 11.6 km away. No change.

**Where D1 may have made the model too lenient.** D1 listed these risks. In plain words:
1. **Plum frost is close to switched off in the north.** Plum is now S1 where frost hits the bloom in up to 62 % of
   years. The source calls more than 40 % "nepovoljno". We followed your word and 2 147 orchard cells in the north.
   No OSM tag says those orchards are plum.
2. **Plum in the lowlands.** Podgorica plum grew from 5 472 to 38 715 ha, Bar from 4 839 to 18 215 ha. The floor of
   60 makes plum S2 even where June to August averages 25 °C. No observed plum orchard backs that.
3. **One southern orchard fails on rock.** The 90 ha orchard above Kotor sits on CORINE "sparsely vegetated" land,
   which rates 40. Lifting that class to 60 would pass it, but would also open all such karst. We left it.
4. **Apple and pear partly return to the coast.** The floor of 60 on heat lifts warm lowland from S3 to S2.
5. **Olive slope up to 26° for S2.** Right for terraces. Generous for steep slopes nobody tends.
6. **Apple, pear, quince, cherry and walnut keep their height bands.** 32 to 70 % of the northern orchard cells lie
   above them. If you meant apples at 900 to 1 100 m too, those bands need your call.
7. **The northern test set is small and untyped:** 306 orchards, 2 147 cells, most in Pljevlja and Plužine.
8. **The validation now grades its own homework.** D1 set the edges on the same orchard cells the validation uses.

## 7. Flat ranking at the top (saturation)

Some cells reach the full index of 100, because every factor sits inside its ideal range. Inside S1, cells at 100 cannot be told apart.

| Crop | Scored cells at 100 | S1 cells at 100 | Municipality with the highest share at 100 | c3 S1 cells at 100 |
|---|---|---|---|---|
| Vinova loza | 2.3 % | 34 % | Zeta 82.5 % | 33 % |
| Maslina | 0 % | 0 % | - | 0 % |
| Jabuka | 0.3 % | 6 % | Podgorica 1.3 % | 7 % |
| Šljiva | 0.2 % | 1 % | Bar 1.1 % | no S1 |
| Kruška | 0.3 % | 8 % | Budva 1.4 % | 8 % |
| Dunja | 4.4 % | 45 % | Ulcinj 31.8 % | 46 % |
| Breskva | 1.3 % | 23 % | Ulcinj 16.3 % | 24 % |
| Trešnja | 0.1 % | 13 % | Podgorica 0.7 % | 14 % |
| Kajsija | 0.3 % | 18 % | Ulcinj 10.7 % | 19 % |
| Orah | 0.1 % | 18 % | Podgorica 0.9 % | 18 % |
| Lijeska | 1.5 % | 32 % | Tuzi 15.1 % | 31 % |
| Smokva | 0.9 % | 51 % | Zeta 33.4 % | 54 % |
| Nar | 1.4 % | 66 % | Zeta 76.2 % | 67 % |
| Mandarina | 1.1 % | 57 % | Zeta 60.1 % | 61 % |

Little changed. Plum S1 is well spread: only 1 % of its S1 cells sit at 100. In Zeta, the best zone of vine, fig,
pomegranate and mandarin still averages 100.0. The zone ranking there is then decided by size, not by quality.

## 8. Validation against OSM plantations (information only)

| Group | Polygons in the test | AUC per polygon | Plantation cells S1 / S2 / S3 / N | Background S2 or better | c3 AUC |
|---|---|---|---|---|---|
| Vinova loza | 34 | 0.864 [0.810, 0.903] | 97.7 % / 0.1 % / 1.3 % / 0.9 % | 30.6 % | 0.871 [0.816, 0.911] |
| Maslina | 51 | 0.920 [0.894, 0.944] | 68.2 % / 22.3 % / 5.0 % / 4.5 % | 50.2 % | 0.909 [0.879, 0.938] |
| Northern fruit | 306 | 0.834 [0.816, 0.851] | 63.2 % / 32.5 % / 2.5 % / 1.9 % | 53.1 % | 0.863 [0.844, 0.880] |
| Southern fruit | 524 | 0.675 [0.663, 0.688] | 73.9 % / 7.9 % / 13.9 % / 4.3 % | 65.5 % | 0.676 [0.664, 0.688] |

- The test sets are the same as in c3, so the AUCs compare like for like.
- **Northern fruit hit its target, but the map got less sharp.** 95.7 % of the orchard cells are S2 or better (c3:
  70.9 %). But 53.1 % of all northern background land is S2 or better too (c3: 14.7 %). The orchards are 1.8 times
  as likely as the background to be good land; in c3 they were 4.8 times. The group takes the best of apple, plum,
  pear and quince, and plum now rates half the north as good.
- Olive gained: 90.5 % of grove cells are S2 or better (c3: 79.3 %), from the wider slope edges.

Plantations that score low:
- **Vine:** two Nikšić vineyards at about 800 m (22 and 18 ha), limited by elevation, and a 3.6 ha Kolašin plot at 24.7° slope.
- **Northern fruit:** one 0.5 ha Pljevlja orchard at 24.3° slope. The apple orchards at 980 to 1 100 m are now good
  through plum.
- **Southern fruit:** a 90 ha orchard above Kotor is limited by rock (CORINE "sparsely vegetated"). Peach plots in
  Nikšić are limited by frost.
- One OSM orchard is tagged as apple (0.1 ha). It is N.

Above 1 500 m, no olive, peach or vine cell reaches S3 or better.

## 9. Your calls in this build, and what is still an estimate

Applied:
- **Slope (2026-12-06):** full score up to 15°, zero at 30°, for 13 crops. Olive is the exception (below).
- **Northern fruit elevation bands moved up for latitude:**
  - +180 m for apple, plum, pear, quince, cherry, walnut and hazel (hilly Serbian districts);
  - +290 m for peach and apricot (warm districts).
- **Plantations on town land (2026-12-06):** OSM vineyards and orchards on PPCG town building land stay gradable
  (1 336.2 ha).
- **Farmland on town land (2026-12-07):** CORINE farmland and OSM farmland on town land stay gradable (10 057.8 ha).
  The rest of the town land stays masked.
- **Frost floor for plum and apricot:** 40 on 2026-12-06, now **60** (2026-12-07). Frost alone gives S2 at worst.
- **Plum summer heat floor:** 40 on 2026-12-06, now **60** (2026-12-07). Summer heat alone gives S2 at worst.
- **Floor 60 for the other fruit (2026-12-07):** frost, chill and heat alone never push apple, pear, quince, cherry,
  walnut or hazel below S2. No source says these factors kill the tree.
- **Calibrated on the plantations (2026-12-07), marked procjena:**
  - plum frost: S1 up to a share of 0.62 (was 0.2);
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
- slope and elevation edges for every crop;
- every edge D1 calibrated on the plantations (plum frost, summer and height, olive slope);
- soil pH, rock and shallow-soil limits;
- winter-temperature edges of vine, olive, fig, pomegranate and mandarin (the olive edge is not yet shifted by the coast rule);
- frost windows of vine, quince and walnut (walnut threshold -2.0 °C), and the apricot window start of 4 March;
- the edges of every chill and heat band. The sources give a range or a single value, and we set S1, S2, S3 and N
  from it by a fixed rule;
- pear uses the apple heat band, because the source only says pear "needs more";
- bloom shift of 2.2 days per 100 m;
- road and rail widths in the mask.

## 10. Chill values were wrong in every earlier v2 build

A coding mistake in the climate export moved the temperature limits of the chill count. Every chill value in the v2
builds before c3 was wrong, including b7b. Task C2 fixed it and rebuilt the climate grid. c3 and this build use the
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

With the correct values, every town gets about 59 to 80 chill portions. That is enough for every fruit crop we rate,
so chill portions limit only 890 ha (plum and apricot). On the coast, summer heat limits apple, not chill.
