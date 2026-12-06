# Suitability v2: before and after (December 2026)

Rebuild of 2026-12-06 evening (task C3), from commit 7f7c841. It replaces the morning build (task B7, called
"b7b" below). New grids are in `web/public/data/suitability-v2`. The b7b grids were moved, not deleted, to
`C:\geosavjet-data\derived\suitability-v2-b7b`. The site still serves the old grids in
`web/public/data/suitability` until you have looked at the preview and given your word.

What changed since b7b:
- **Plantations on town land.** OSM vineyards and orchards on PPCG town building land are now graded (1 336.2 ha).
- **Chill bug fixed.** Every chill value in earlier v2 builds was wrong. See section 10.
- **New criteria with sources:** winter chill for nine fruit crops, summer heat for apple, pear and plum, and an
  own frost block for apricot.
- **Your floors:** plum frost, plum summer heat and apricot frost never rate below 40.

Every number below comes from the built files, from `C:\geosavjet-data\derived\mask_v2\report.json`, or from
`web/public/data/validation/crops-v2.json`. The validation numbers are for information only: nothing was tuned to them.
The shipped-build comparison (weighted model against v2) is in the b7b version of this report (commit 9bc334f).

## 1. What ran

| Step | Result |
|---|---|
| Mask rebuilt by task C1 (plantations on town land stay gradable) | Already done before this build. Town land masked: 36 699.0 ha, was 38 082.1 ha. |
| ERA5-Land climate grid rebuilt by task C2 (chill bug, apricot frost) | Already done before this build. Plum frost layers are unchanged: I compared them band by band. |
| Full build, 14 crops x 25 municipalities, plus the 100 m overview | Exit 0, no errors, 1 h 09 min at idle priority. Log: `C:\geosavjet-data\derived\build-v2-c3-2026-12-06.log`. |
| `best.json` (largest suitable area per crop) | Written from S1 + S2. |
| Validation against OSM orchards and vineyards | Exit 0. Log: `C:\geosavjet-data\derived\validate-v2-c3-2026-12-06.log`. |

The review fixes from b7b are now in the code, so no municipality had to be built a second time.

## 2. Hectares per crop, b7b and now

S1 means very suitable, S2 suitable with limits, S3 marginal and N not suitable. The worst single factor sets the class.

This build scores 1 210 865 ha, against 1 209 581 ha in b7b. The 1 284 ha gained are mostly plantations on town land.

| Crop | S1 ha | S2 ha | S3 ha | N ha | S1+S2 ha | b7b S1+S2 ha | change ha |
|---|---|---|---|---|---|---|---|
| Vinova loza | 77 687 | 18 664 | 63 249 | 1 051 265 | 96 351 | 95 131 | +1 220 |
| Maslina | 21 470 | 22 166 | 32 219 | 1 135 009 | 43 636 | 43 282 | +354 |
| Jabuka | 50 107 | 204 271 | 88 368 | 868 119 | 254 378 | 298 914 | -44 536 |
| Šljiva | 0 | 108 781 | 573 644 | 528 439 | 108 781 | 212 206 | -103 425 |
| Kruška | 48 302 | 205 798 | 88 514 | 868 249 | 254 100 | 298 904 | -44 804 |
| Dunja | 113 050 | 112 795 | 40 395 | 944 624 | 225 845 | 224 615 | +1 230 |
| Breskva | 67 012 | 55 982 | 22 545 | 1 065 326 | 122 994 | 121 799 | +1 195 |
| Trešnja | 10 510 | 70 276 | 259 307 | 870 772 | 80 786 | 80 049 | +737 |
| Kajsija | 20 228 | 9 946 | 242 997 | 937 693 | 30 174 | 40 077 | -9 903 |
| Orah | 9 127 | 45 054 | 169 432 | 987 251 | 54 181 | 67 104 | -12 923 |
| Lijeska | 55 149 | 108 154 | 374 070 | 673 491 | 163 303 | 162 956 | +347 |
| Smokva | 20 167 | 7 030 | 90 346 | 1 093 321 | 27 197 | 26 288 | +909 |
| Nar | 22 839 | 13 568 | 137 958 | 1 036 498 | 36 407 | 35 498 | +909 |
| Mandarina | 21 096 | 6 902 | 108 748 | 1 074 118 | 27 998 | 27 088 | +910 |

What moved and why:
- **Plum** lost half its good land and all of its S1. Summer heat takes the lowlands and frost takes the uplands.
  The biggest losses are Podgorica (-18 343 ha), Ulcinj (-16 627 ha) and Bar (-15 130 ha).
  N fell by 407 606 ha, because the frost and heat floors make those cells S3.
- **Apple and pear** lost about 44 500 ha each to heat, in the warm south. Apple lost most in Ulcinj (-11 331 ha),
  Danilovgrad (-8 240 ha), Podgorica (-6 061 ha), Tuzi (-5 602 ha) and Zeta (-3 737 ha, all of it).
- **Walnut** lost 12 923 ha to winter chill hours, most of it in Ulcinj (6 421 to 732 ha) and Zeta (3 135 to 852 ha).
- **Apricot** lost 9 903 ha to its own frost block, which starts on 4 March: Danilovgrad 2 922 to 0 ha,
  Nikšić 1 958 to 228 ha, Cetinje 6 773 to 3 723 ha, Podgorica 4 880 to 3 223 ha.
- **The other crops** gained 350 to 1 230 ha from the plantations on town land. Their criteria did not change, or the
  new chill limit never binds.

The municipality with the most S1 + S2 land per crop (`best.json`):
- olive, apricot, fig, pomegranate and mandarin: Ulcinj;
- vine: **Podgorica** (17 060 ha; b7b said Ulcinj);
- apple, pear, quince, cherry, walnut and hazel: Nikšić;
- plum and peach: Cetinje.

## 3. Zones per municipality

A zone is a block of at least 1 ha of S1 or S2 land. The second table gives the zone count for each municipality, with the S1 zones in brackets.

| Crop | Municipalities with an S1 zone | Only S2 zones (the page lists S2) | No zone at all |
|---|---|---|---|
| Vinova loza | 12 | Kolašin | Andrijevica, Berane, Bijelo Polje, Gusinje, Mojkovac, Petnjica, Plav, Pljevlja, Plužine, Rožaje, Šavnik, Žabljak |
| Maslina | 6 | Cetinje, Podgorica, Tuzi, Zeta | Andrijevica, Berane, Bijelo Polje, Danilovgrad, Gusinje, Kolašin, Mojkovac, Nikšić, Petnjica, Plav, Pljevlja, Plužine, Rožaje, Šavnik, Žabljak |
| Jabuka | 17 | Andrijevica, Gusinje, Mojkovac, Plav, Rožaje, Šavnik, Žabljak | Zeta |
| Šljiva | 0 | Andrijevica, Bar, Berane, Bijelo Polje, Budva, Cetinje, Danilovgrad, Gusinje, Herceg Novi, Kolašin, Kotor, Nikšić, Petnjica, Plav, Pljevlja, Plužine, Podgorica, Rožaje, Tivat, Tuzi, Ulcinj | Mojkovac, Šavnik, Žabljak, Zeta |
| Kruška | 17 | Andrijevica, Gusinje, Mojkovac, Plav, Rožaje, Šavnik, Žabljak | Zeta |
| Dunja | 18 | Andrijevica, Mojkovac, Plav, Rožaje, Šavnik | Gusinje, Žabljak |
| Breskva | 10 | Danilovgrad, Nikšić | Andrijevica, Berane, Bijelo Polje, Gusinje, Kolašin, Mojkovac, Petnjica, Plav, Pljevlja, Plužine, Rožaje, Šavnik, Žabljak |
| Trešnja | 16 | Andrijevica, Gusinje, Mojkovac, Plav, Rožaje, Zeta | Plužine, Šavnik, Žabljak (all three excluded by rule) |
| Kajsija | 10 | Nikšić | Andrijevica, Berane, Bijelo Polje, Danilovgrad, Gusinje, Kolašin, Mojkovac, Petnjica, Plav, Pljevlja, Plužine, Rožaje, Šavnik, Žabljak |
| Orah | 16 | Andrijevica, Mojkovac, Petnjica, Plav, Rožaje, Šavnik, Zeta | Gusinje, Žabljak |
| Lijeska | 23 | Gusinje, Žabljak | - |
| Smokva | 10 | Danilovgrad | Andrijevica, Berane, Bijelo Polje, Gusinje, Kolašin, Mojkovac, Nikšić, Petnjica, Plav, Pljevlja, Plužine, Rožaje, Šavnik, Žabljak |
| Nar | 11 | Nikšić | Andrijevica, Berane, Bijelo Polje, Gusinje, Kolašin, Mojkovac, Petnjica, Plav, Pljevlja, Plužine, Rožaje, Šavnik, Žabljak |
| Mandarina | 9 | Danilovgrad | Andrijevica, Berane, Bijelo Polje, Cetinje (excluded by rule), Gusinje, Kolašin, Mojkovac, Nikšić, Petnjica, Plav, Pljevlja, Plužine, Rožaje, Šavnik, Žabljak |

Against b7b:
- plum has no S1 zone anywhere (b7b: 10 municipalities), and Zeta lost its plum zones;
- Zeta lost every apple and pear zone (b7b: 451 S2 zones each);
- apricot lost every zone in Danilovgrad, and Nikšić fell from 736 to 124 zones.

| Opština | Vinova loza | Maslina | Jabuka | Šljiva | Kruška | Dunja | Breskva | Trešnja | Kajsija | Orah | Lijeska | Smokva | Nar | Mandarina |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Andrijevica | 0 | 0 | 929 (0) | 469 (0) | 929 (0) | 526 (0) | 0 | 792 (0) | 0 | 295 (0) | 1323 (377) | 0 | 0 | 0 |
| Bar | 2970 (1839) | 2365 (652) | 3702 (1039) | 1467 (0) | 3702 (1000) | 3917 (2347) | 3998 (2565) | 2919 (713) | 2948 (2036) | 1755 (406) | 3063 (2151) | 3198 (2564) | 3236 (2122) | 3228 (2624) |
| Berane | 0 | 0 | 1563 (99) | 611 (0) | 1563 (99) | 1085 (99) | 0 | 1118 (65) | 0 | 656 (32) | 1986 (614) | 0 | 0 | 0 |
| Bijelo Polje | 0 | 0 | 5866 (610) | 957 (0) | 5866 (611) | 4446 (610) | 0 | 4577 (593) | 0 | 2698 (245) | 6571 (2302) | 0 | 0 | 0 |
| Budva | 888 (427) | 780 (248) | 906 (262) | 472 (0) | 906 (254) | 1080 (577) | 1100 (658) | 549 (145) | 634 (407) | 377 (16) | 554 (319) | 681 (502) | 718 (566) | 701 (547) |
| Cetinje | 2471 (1351) | 325 (0) | 6058 (1132) | 6904 (0) | 6054 (1130) | 4660 (1590) | 4408 (1309) | 6309 (1181) | 3327 (850) | 4497 (1127) | 9909 (4110) | 1797 (838) | 2801 (1156) | 0 |
| Danilovgrad | 1998 (1234) | 0 | 1685 (511) | 651 (0) | 1688 (476) | 2159 (1638) | 754 (0) | 2927 (418) | 0 | 2847 (384) | 3496 (2565) | 38 (0) | 1296 (56) | 404 (0) |
| Gusinje | 0 | 0 | 241 (0) | 610 (0) | 241 (0) | 0 | 0 | 320 (0) | 0 | 0 | 442 (0) | 0 | 0 | 0 |
| Herceg Novi | 1133 (700) | 851 (324) | 1406 (292) | 1251 (0) | 1397 (269) | 1393 (723) | 1428 (833) | 404 (29) | 851 (529) | 628 (44) | 1253 (261) | 848 (520) | 1116 (725) | 912 (591) |
| Kolašin | 185 (0) | 0 | 2656 (552) | 256 (0) | 2658 (556) | 2003 (697) | 0 | 676 (42) | 0 | 331 (20) | 1640 (255) | 0 | 0 | 0 |
| Kotor | 1551 (881) | 989 (484) | 2043 (490) | 2051 (0) | 2042 (452) | 2166 (1154) | 2044 (948) | 1072 (177) | 1116 (790) | 770 (167) | 1904 (702) | 864 (787) | 1019 (807) | 919 (791) |
| Mojkovac | 0 | 0 | 1048 (0) | 0 | 1048 (0) | 542 (0) | 0 | 717 (0) | 0 | 235 (0) | 1198 (224) | 0 | 0 | 0 |
| Nikšić | 590 (96) | 0 | 7632 (1068) | 4689 (0) | 7632 (1073) | 4983 (1132) | 750 (0) | 5799 (725) | 124 (0) | 4141 (697) | 15457 (3049) | 0 | 44 (0) | 0 |
| Petnjica | 0 | 0 | 544 (3) | 322 (0) | 544 (3) | 353 (3) | 0 | 519 (1) | 0 | 245 (0) | 842 (266) | 0 | 0 | 0 |
| Plav | 0 | 0 | 268 (0) | 758 (0) | 268 (0) | 70 (0) | 0 | 276 (0) | 0 | 19 (0) | 572 (79) | 0 | 0 | 0 |
| Pljevlja | 0 | 0 | 4254 (88) | 492 (0) | 4254 (88) | 2190 (88) | 0 | 3077 (35) | 0 | 857 (18) | 6312 (1160) | 0 | 0 | 0 |
| Plužine | 0 | 0 | 688 (73) | 77 (0) | 688 (73) | 410 (73) | 0 | 0 | 0 | 91 (24) | 1298 (88) | 0 | 0 | 0 |
| Podgorica | 3352 (2256) | 7 (0) | 3084 (1108) | 1046 (0) | 3095 (1056) | 3438 (2505) | 1638 (585) | 4528 (1289) | 1500 (483) | 4460 (1465) | 6079 (3940) | 1205 (330) | 2754 (1127) | 1895 (630) |
| Rožaje | 0 | 0 | 186 (0) | 857 (0) | 186 (0) | 64 (0) | 0 | 116 (0) | 0 | 9 (0) | 1147 (29) | 0 | 0 | 0 |
| Šavnik | 0 | 0 | 143 (0) | 0 | 143 (0) | 19 (0) | 0 | 0 | 0 | 3 (0) | 928 (7) | 0 | 0 | 0 |
| Tivat | 359 (253) | 291 (101) | 226 (44) | 12 (0) | 223 (41) | 382 (256) | 382 (221) | 82 (11) | 192 (108) | 155 (17) | 193 (62) | 191 (162) | 193 (169) | 193 (165) |
| Tuzi | 1234 (1005) | 85 (0) | 874 (227) | 522 (0) | 874 (226) | 1371 (1012) | 1161 (717) | 1493 (306) | 1220 (372) | 1387 (337) | 2044 (1239) | 911 (402) | 1329 (630) | 1044 (556) |
| Ulcinj | 2112 (1895) | 2010 (1331) | 1000 (151) | 173 (0) | 998 (130) | 2192 (1706) | 2195 (1934) | 1973 (88) | 2582 (2448) | 437 (73) | 2610 (1639) | 2636 (2473) | 2637 (2158) | 2637 (2486) |
| Žabljak | 0 | 0 | 1 (0) | 0 | 1 (0) | 0 | 0 | 0 | 0 | 0 | 17 (0) | 0 | 0 | 0 |
| Zeta | 467 (461) | 278 (0) | 0 | 0 | 0 | 467 (412) | 467 (461) | 240 (0) | 561 (543) | 159 (0) | 561 (225) | 561 (549) | 561 (549) | 561 (549) |

Where a municipality has no zone, the page points to the nearest S1 zone. When no municipality has S1, it points to the
nearest S2 zone. Examples:
- olive in Nikšić: Herceg Novi, 11.6 km from the border;
- vine in Pljevlja: Podgorica, 49.2 km;
- apple, pear and quince in Žabljak: Plužine, 8.6 km;
- plum in Mojkovac: Kolašin, 3.7 km (S2, because plum has no S1 anywhere). b7b pointed to Tuzi, 55.2 km;
- plum in Žabljak: Pljevlja, 0.5 km (S2).

## 4. Land the mask takes out

These hectares count cells inside the 25 municipalities, and a cell has one reason only. Reason 8 covers cells the
satellite sees as water, built-up land, snow or wetland that none of reasons 1 to 7 already covers.

| Reason | ha | b7b ha |
|---|---|---|
| 1 public green space | 345.8 | 345.0 |
| 2 buildings | 3 154.5 | 3 150.9 |
| 3 graveyard, church | 196.2 | 195.6 |
| 4 institution, technical site | 470.5 | 470.5 |
| 5 road, railway | 10 889.1 | 10 847.4 |
| 6 national park, strict or special reserve | 80 619.1 | 80 619.1 |
| 7 PPCG town building land ("gradske površine") | 36 699.0 | 38 082.1 |
| 8 satellite: water, built-up, snow or wetland | 11 987.9 | 11 936.2 |
| total | 144 362.1 | 145 646.8 |

Town land now keeps **1 336.2 ha** of OSM vineyards and orchards gradable. Reason 7 fell by 1 383.1 ha. Small parts
of that land are still masked for another reason, such as a road, a building or reason 8. That is why reasons 1, 2, 3,
5 and 8 grew a little.

Labels only. They are shown in the popup and do not change the class:
- village building land: 50 516.0 ha;
- nature park or natural monument: 80 589.7 ha;
- Emerald site: 196 762.6 ha;
- area in the protection procedure: 103 312.1 ha;
- monastery: 5.3 ha;
- drinking-water protection zone: 112 415.4 ha.

National parks cost farmland. The national park rule (reason 6) removes **929.8 ha** of land that ESA WorldCover maps
as cropland, and 0.5 ha of OSM vineyards and orchards. This did not change.

PPCG building land totals **892 km², 6.5 % of the country**. The town part (reason 7 before the plantation rule) is
380.8 km² and the village part (label only) is 505.2 km².

## 5. What limits each crop most

The limiting factor is the factor with the lowest rating in a cell. The table counts every scored cell that has a limit.
"Heat" is the April to October mean for apple and pear, and the June to August mean for plum.

| Crop | Most frequent limit (ha) | Next |
|---|---|---|
| Vinova loza | elevation 530 619 | lowest winter temperature 225 511, slope 181 834, aspect 147 371 |
| Maslina | lowest winter temperature 1 114 976 | slope 42 045, soil pH 15 084 |
| Jabuka | elevation 791 686 | slope 273 586, heat 68 249, rock 24 754 |
| Šljiva | late frost 553 367 | slope 293 513, elevation 212 305, summer heat 121 964 |
| Kruška | elevation 796 689 | slope 273 471, heat 65 485, rock 24 754 |
| Dunja | elevation 817 992 | slope 253 613, rock 21 063 |
| Breskva | elevation 549 413 | late frost 356 171, slope 224 804 |
| Trešnja | elevation 563 983 | slope 229 458, forest 165 511, soil pH 62 276 |
| Kajsija | elevation 700 842 | slope 222 240, late frost 190 768, forest 66 605 |
| Orah | elevation 821 543 | slope 222 868, forest 105 188, winter chill hours 31 257 |
| Lijeska | elevation 498 230 | forest 302 999, slope 295 174, rock 33 183 |
| Smokva | lowest winter temperature 1 065 865 | forest 65 023, slope 51 291 |
| Nar | lowest winter temperature 1 005 083 | forest 84 970, slope 76 862 |
| Mandarina | lowest winter temperature 971 668 | forest 66 336, slope 59 951 |

"Forest" means WorldCover tree cover where the forest rule for the seven new crops binds: the land would need clearing first.

Winter chill almost never limits. Chill portions limit 17 ha, all apricot. Chill hours limit walnut on 31 257 ha and
hazel on 3 546 ha.

## 6. Checks you should hear about

**Fig and pomegranate at the documented sites.** Neither crop got a new criterion, so only the mask can move them.
- **Golubovci (Zeta).** Inside 3 km of the village, 959.4 of 1 054.3 scored ha are S1 for both fig and pomegranate. No change.
- **Podgorica municipality, fig.** S1 879.6 ha and S2 2 065.5 ha (b7b: 689.1 and 1 630.1). The gain is plantation land
  on town land, now graded. The main limit is still the lowest winter temperature.
- **Podgorica city.** The 3 km ring is almost all town land: 4.8 of 2 827 ha are scored, so it says nothing.
- **Jelenak.** We cannot place it: OSM has no Jelenak in Danilovgrad, only five places of that name in the north.
  Pažići, the juice-factory village named in the same gov.me source, is the closest point we have. No change:
  - pomegranate within 3 km of Pažići: S2 638 ha, S3 1 058 ha, N 174 ha, limited by winter temperature and forest;
  - fig within 3 km of Pažići: S3 355 ha and N 1 515 ha, all from winter temperature.
- **Danilovgrad municipality as a whole.** Fig has no S1 and pomegranate has 152 ha S1. No change.

**Terraced coastal olive, now graded on town land.**
- **Bar.** 59 OSM olive groves cover 206 ha. In b7b, 196.6 ha of them were masked as town land. Now:
  - 183.2 ha are scored: S1 101.0, S2 37.6, S3 14.7 and N 29.9 ha;
  - 22.5 ha stay masked for other reasons: 17.0 satellite (reason 8), 3.6 roads, 1.2 buildings, 0.6 graveyard,
    0.1 public green;
  - slope is the main limit (66.1 ha), then soil pH (16.1 ha). 49 % of the scored cells are steeper than 15°.
- **Ulcinj.** The olive land in the OSM file covers 155 ha. Scored: S1 87.8, S2 35.1, S3 10.5 and N 13.8 ha
  (b7b: S1 84.9). Slope is the main limit, and half of the scored cells are steeper than 15°. The b7b report said
  "31 groves, 182 ha". I could not reproduce that count: the file holds two olive polygons inside Ulcinj.
  The class numbers are the same as in b7b.
- **Validation.** One Bar grove scores low: 0.7 ha at 23.6°, limited by slope under your 15/30 rule.

**Plantations under the mask.** The validation counts the OSM plantation cells that the mask still takes out:
- vineyards: 1 131 of 52 055 cells (2 %), almost all roads (b7b: 18 514, 36 %);
- olive: 243 of 9 096 cells (3 %) (b7b: 4 673, 51 %);
- southern fruit: 222 of 17 591 cells (1 %) (b7b: 5 952, 34 %).

Only one plantation cell is still masked as town land.

**Hazel, apricot, cherry and walnut in the lowlands.** These four have no heat criterion. Walnut and hazel got
winter chill hours, and cherry and apricot got chill portions. Their S1 + S2 land below 200 m:

| Crop | S1 + S2 below 200 m | Share of its S1 + S2 | Below 100 m | b7b below 200 m |
|---|---|---|---|---|
| Lijeska | 23 674 ha | 14 % | 19 378 ha | 23 310 ha |
| Kajsija | 17 979 ha | 60 % | 14 950 ha | 20 812 ha |
| Trešnja | 16 934 ha | 21 % | 13 024 ha | 16 071 ha |
| Orah | 13 148 ha | 24 % | 10 085 ha | 23 487 ha |

- Chill hours removed 44 % of the walnut lowland.
- Hazel and cherry did not move, because their chill limits never bind in the lowlands.
- Apricot is now more of a lowland crop (60 %): its new frost block removed more upland than lowland.

**Mandarin in Podgorica and Zeta.** Before v2, mandarin had no good or less-suitable land in Podgorica, Zeta or Tuzi.

| Municipality | S1 ha | S2 ha | b7b S1 ha | b7b S2 ha |
|---|---|---|---|---|
| Podgorica | 1 745 | 2 550 | 1 164 | 2 505 |
| Zeta | 3 215 | 23 | 3 116 | 23 |
| Tuzi | 3 943 | 1 425 | 3 844 | 1 414 |

Nationally mandarin has 27 998 ha of S1 + S2. Only winter temperature limits it. The gain comes from plantations on town land.

**Plum frost in the north.** The frost share is how often a frost at or below -2.2 °C fell in the bloom window,
1991 to 2020. The window moves with height, and cold-air pooling is included, as in the build. The plum frost layer
did not change, so the shares are the b7b ones. With your floor of 40, frost alone now makes plum S3, not N.

| Town | Frost share | 3 km around the town now | b7b |
|---|---|---|---|
| Pljevlja | 0.42 | S3 1 067 ha, N 216 ha | all N |
| Bijelo Polje | 0.49 | S3 1 283 ha, N 805 ha | all N |
| Berane | 0.59 | S3 1 385 ha, N 307 ha | all N |
| Rožaje | 0.32 | S2 978 ha, S3 468 ha, N 419 ha | S2 975 ha |
| Plav | 0.43 | S2 30 ha, S3 734 ha, N 903 ha | S2 30 ha |
| Gusinje | 0.28 | S2 1 302 ha, S3 238 ha, N 1 054 ha | S2 1 302 ha |
| Andrijevica | 0.47 | S3 1 452 ha, N 1 093 ha | all N |
| Mojkovac | 0.56 | S3 1 614 ha, N 573 ha | all N |
| Kolašin | 0.51 | S3 1 381 ha, N 518 ha | all N |
| Žabljak | 0.47 | S3 915 ha, N 619 ha | all N |
| Šavnik | 0.51 | S3 1 726 ha, N 853 ha | all N |
| Plužine | 0.48 | S3 670 ha, N 1 397 ha | all N |
| Petnjica | 0.52 | S3 1 934 ha, N 540 ha | all N |

- The floor changes S3 and N only. No town ring gained S2.
- **Plum has no S1 anywhere in the country.** Summer heat (S1 needs a June to August mean of 20 °C or less) removes the
  lowlands, and frost removes the uplands. The b7b S1 plum (24 697 ha) was on the coast, in the plains and in Cetinje,
  except 165 ha in Nikšić.
- Cetinje is still the top plum municipality (36 392 ha S2). In the north, Bijelo Polje leads with 2 582 ha.
- Mojkovac, Šavnik, Žabljak and now Zeta have no plum zone at all.

**Apple, pear and plum on the coast.** Their S1 + S2 in the six coastal municipalities:

| Crop | Now | b7b |
|---|---|---|
| Jabuka | 43 023 ha | 62 421 ha |
| Kruška | 42 784 ha | 62 405 ha |
| Šljiva | 20 872 ha | 69 683 ha |

- Ulcinj apple fell from 16 868 to 5 537 ha. Bar apple only fell from 19 447 to 16 814 ha (S1 5 183, S2 11 630).
- The apple land that stays in Bar sits at a median of 450 m, but 31 % of it is below 300 m.
- Coastal plum fell much further than apple: plum is rated on the June to August mean, apple on the April to October mean.

**Olive in the Nikšić basin.** Excluded as intended. All 206 239 scored ha are N, limited by winter temperature.
The nearest olive zone is in Herceg Novi, 11.6 km away. No change.

**More points to look at:**
- **Fig and pomegranate have no elevation criterion.** Cetinje still gets S1 fig on 875 ha and S1 pomegranate on 1 317 ha.
- **Apricot has its own frost block now** (-2.8 °C from 4 March at 42 m, floor 40). It no longer shares the peach frost share.
- **Apple and pear are still almost identical** (254 378 ha against 254 100 ha of S1 + S2). The same heat band now
  applies to both.
- **Olive in Podgorica** stays at 23 ha S2, limited by winter temperature.

## 7. Flat ranking at the top (saturation)

Some cells reach the full index of 100, because every factor sits inside its ideal range. Inside S1, cells at 100 cannot be told apart.

| Crop | Scored cells at 100 | S1 cells at 100 | Municipality with the highest share at 100 | b7b S1 cells at 100 |
|---|---|---|---|---|
| Vinova loza | 2.1 % | 33 % | Zeta 84 % | 33 % |
| Maslina | 0 % | 0 % | - | 0 % |
| Jabuka | 0.3 % | 7 % | Podgorica 1 % | 23 % |
| Šljiva | 0 % | no S1 | - | 16 % |
| Kruška | 0.3 % | 8 % | Bar 1 % | 21 % |
| Dunja | 4.3 % | 46 % | Ulcinj 32 % | 46 % |
| Breskva | 1.3 % | 24 % | Ulcinj 17 % | 34 % |
| Trešnja | 0.1 % | 14 % | Podgorica 1 % | 14 % |
| Kajsija | 0.3 % | 19 % | Ulcinj 10 % | 55 % |
| Orah | 0.1 % | 18 % | Podgorica 1 % | 19 % |
| Lijeska | 1.4 % | 31 % | Tuzi 14 % | 31 % |
| Smokva | 0.9 % | 54 % | Zeta 34 % | 55 % |
| Nar | 1.3 % | 67 % | Zeta 76 % | 69 % |
| Mandarina | 1.1 % | 61 % | Zeta 61 % | 63 % |

The new chill and heat bands, and the apricot frost block, spread apple, pear, peach and apricot out at the top. Vine, fig, pomegranate and mandarin
did not change. In Zeta, the best zone of vine, fig, pomegranate and mandarin still averages 100.0. The zone ranking
there is then decided by size, not by quality.

## 8. Validation against OSM plantations (information only)

| Group | Polygons in the test | AUC per polygon | Plantation cells S1 / S2 / S3 / N | b7b polygons | b7b AUC |
|---|---|---|---|---|---|
| Vinova loza | 34 | 0.871 [0.816, 0.911] | 97.7 % / 0.1 % / 1.3 % / 0.9 % | 29 | 0.884 [0.861, 0.909] |
| Maslina | 51 | 0.909 [0.879, 0.938] | 57.3 % / 22.0 % / 7.6 % / 13.1 % | 18 | 0.814 [0.739, 0.877] |
| Northern fruit | 306 | 0.863 [0.844, 0.880] | 2.7 % / 68.2 % / 27.1 % / 2.0 % | 275 | 0.855 [0.836, 0.873] |
| Southern fruit | 524 | 0.676 [0.664, 0.688] | 68.6 % / 9.7 % / 16.5 % / 5.2 % | 309 | 0.663 [0.643, 0.682] |

- The test sets grew because plantations on town land are now graded. So the AUCs are not a like-for-like comparison with b7b.
- The background land is 25.7 % S1 for vine and 0.6 % S1 for northern fruit, against the plantation shares above.
- Northern fruit moved from N to S3 (N 30.2 % to 2.0 %). The group takes the best of apple, plum, pear and quince,
  and the plum frost floor lifts plum from N to S3.

Plantations that score low:
- **Vine:** two Nikšić vineyards at about 800 m (22 and 18 ha), limited by elevation, and a 3.6 ha Kolašin plot at 24.7° slope.
- **Northern fruit:** apple orchards near Pljevlja and Plužine at 980 to 1 100 m, limited by elevation.
- **Southern fruit:** a 90 ha orchard above Kotor is limited by rock (CORINE "sparsely vegetated"). Peach plots in
  Nikšić are limited by frost.
- One OSM orchard is tagged as apple (0.1 ha). It is N.

Above 1 500 m, no olive, peach or vine cell reaches S3 or better.

## 9. Your calls in this build, and what is still an estimate

Applied:
- **Slope (2026-12-06):** full score up to 15°, zero at 30°, the same for all 14 crops.
- **Northern fruit elevation bands moved up for latitude:**
  - +180 m for apple, plum, pear, quince, cherry, walnut and hazel (hilly Serbian districts);
  - +290 m for peach and apricot (warm districts).
- **Plantations on town land (2026-12-06):** OSM vineyards and orchards on PPCG town building land stay gradable
  (1 336.2 ha). The rest of the town land stays masked.
- **Frost floor 40 for plum and apricot (2026-12-06):** the frost rating never drops below 40, so frost alone gives S3, not N.
- **Plum summer heat floor 40 (2026-12-06):** summer heat alone also gives S3 at worst.
- **Chill and heat limits from sources (2026-12-06):**
  - winter chill portions for apple, pear, plum, peach, cherry and apricot;
  - winter chill hours for quince, walnut and hazel;
  - April to October heat for apple and pear, and June to August heat for plum;
  - apricot frost: -2.8 °C from 4 March.

  Each limit names its source in `crops.json`. Winter chill is rated only below 900 m, because the November to February
  window undercounts chill where winters freeze.

Still procjena (estimate), waiting for an agronomist:
- slope and elevation edges for every crop;
- soil pH, rock and shallow-soil limits;
- winter-temperature edges of vine, olive, fig, pomegranate and mandarin (the olive edge is not yet shifted by the coast rule);
- frost windows of vine, quince and walnut (walnut threshold -2.0 °C), and the apricot window start of 4 March;
- the edges of every chill and heat band. The sources give a range or a single value, and we set S1, S2, S3 and N
  from it by a fixed rule;
- pear uses the apple heat band, because the source only says pear "needs more";
- bloom shift of 2.2 days per 100 m;
- road and rail widths in the mask.

## 10. Chill values were wrong in every earlier v2 build

A coding mistake in the climate export moved the temperature limits of the chill count. Every chill value in the
earlier v2 builds was wrong, including b7b. Task C2 fixed it and rebuilt the climate grid. In b7b chill was not
scored, so no class changed. Only the numbers in the popup were wrong.

The same zones, b7b and now (chill portions, the value reached in 9 winters out of 10):

| Zone | b7b | Now |
|---|---|---|
| Apple, Bar | 61.9 | 82.0 |
| Apple, Nikšić | 61.0 | 72.7 |
| Apple, Bijelo Polje | 54.5 | 68.6 |
| Cherry, Pljevlja | 61.5 | 68.2 |
| Walnut, Nikšić | 61.2 | 77.8 |

With the correct values, every town gets about 59 to 80 chill portions. That is enough for every fruit crop we rate,
so chill portions limit only 17 ha (apricot). On the coast, summer heat limits apple, not chill.
