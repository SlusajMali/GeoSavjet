# Class limits v2: vinova loza

Date: 2026-12-06. Task B5 (vine part) of docs/superpowers/plans/2026-12-06-mask-and-suitability-v2.md, spec
docs/superpowers/specs/2026-12-06-mask-and-suitability-v2-design.md section 6.3.
Status: privremene granice, čeka potvrdu agronoma.

Marks: **O** = number read in the original source (by the research worker who wrote the cited report); **S** = seen
only in a summary or secondary citation; **procjena** = our reading or convention, reason given. The `note` of each
block in crops.json says which edges are sourced and which are ours.

**Mark rule** (one rule for all three groups, written once in data-prep/geosavjet/config.py): a block's mark is the
weakest mark of its three class edges, s1 (85, S1/S2), s2 (60, S2/S3) and s3 (40, S3/N), ranked O > S > procjena; for
a one-sided block only the limiting side counts. The ideal edge (100) and the outer 0 point (n) do not set the mark;
when one of them is ours, the block's `source` or `note` says so. A number read in a source but placed in a class by
our own reading (beyond the class maps fixed in spec 6.3: Keserović povoljno / delimično / nepovoljno, Bienes VF to
VU), or moved onto a different metric (an event value on a mean layer, a station metric on the ERA5 layer), is
procjena. A rock class map is always procjena (the 0 / 40 ratings are the project's choice, spec 6.2).

Rating scale (scoring.rate, plan B4): 100 inside `ideal`, 85 at the `s1` edge, 60 at `s2`, 40 at `s3`, 0 at `n`,
linear in between. Open sides carry the same wide bound in every range (elevation -100 m, slope 0, abs_min 99 C,
frost share 0, northness -1).

## 1. Sources used

| Id | Source | Read |
|---|---|---|
| M1 | Vlada Crne Gore 2017, *Odluka o određivanju regiona za proizvodnju vina*, Sl. list CG 65/2017 (four regions incl. Crnogorski sjever) | O (me-vine) |
| M6 | Business Start-up Centre Bar 2020, ECOVINEGOALS Deliverable T1.1.2 (Crmnica annual rain 2 162 mm) | O (me-vine) |
| M2 | MPŠV 2017, *Predlog rejonizacije vinogradarskih područja* (draft boundaries of 4 rejoni and 8 vinogorja, contour lines) | O (docs/research/2026-12-05-me-vine.md) |
| M4 | Savić S., Vukotić M. 2018, "Viticulture Zoning in Montenegro", *Bull. UASVM Horticulture* 75(1): 73-84 | O (me-vine) |
| M5 | Fernandes A. et al. 2024, "Challenges to Viticulture in Montenegro under Climate Change", *ISPRS IJGI* 13(8): 270 (CHELSA 1 km, 1981-2010) | O (me-vine) |
| M7 | Perović N., Radulović M., CANU, soil of the Ćemovsko polje vineyard (pH 8.10, CaCO3 89.9 %, 76.6 % skeleton) | O (me-vine) |
| B1 | Milišić K. 2024 dissertation (Serbian zoning rule, 800 m) | O dissertation / S rule (me-vine) |
| B2 | Omazić B. et al. 2024, ICERS 2024, Croatian wine zones vs growing-season mean T (1961-1990) | O (me-vine) |
| B4 | Jurišić M. et al. 2013, *Geodetski list* 2013(1): 1-12 (Osijek-Baranja vineyard rule: slope 2-12 %, pH > 5.6, < 5.0 unsuitable) | O (me-vine) |
| B5 | Rotim N. et al. 2017, *Glasnik zaštite bilja* 5/2017 (Herzegovina vineyards 8-650 m, mostly on 5-12 slopes) | O (me-vine) |
| B6 | Stefanova V. et al. 2020, *Sci. Papers Series E* IX: 207-212 (Bulgaria: vines on 1-20 deg, terraces beyond; pH 6.6-7.5 good) | O (me-vine; paper has errors elsewhere, these two values are plain text) |
| JAN22 | Vranac phenology Podgorica 2015-2016 (flowering 15-23 May), hardiness "-14 to -16 C" citing Mijatović & Jovanović-Cvetković 2014, Podgorica absolute minimum 1961-1990 -9.6 C | S (docs/research/2026-11-19-grape-dark.md) |
| TAMU | Texas A&M hardiness class "Tender" (Cabernet Sauvignon): dormant bud critical 0 to -8 F = -17.8 to -22.2 C | S (grape-dark) |
| FER14 | Ferguson J.C. et al. 2014, *Am. J. Enol. Vitic.* 65(1): 59-71: Hc,min -1.2 C, LT50 of green tissue after budbreak | S (docs/research/2026-11-19-grape-white.md) |
| R1 | Keserović Z. et al., *Rejonizacija voćarske proizvodnje ... Srbije*: frost damage in < 20 % of years povoljno, 20-40 % delimično, > 40 % nepovoljno | O (docs/research/2026-12-05-me-fruit.md) |
| R13 | FMPVŠ FBiH, *Uputstvo o bonitiranju zemljišta*: slope class 31-45 % (45 % = 24.2 deg) | O (docs/research/2026-12-06-limits-fruit.md) |

FAO-Sys: no Sys 1993 grapevine table was read (docs/research/2026-12-05-fao-sys.md 2.6, U). Vine is **mixed**:
Montenegrin and Balkan studies (M2, M4, M5, M7, B1-B6) plus US hardiness and frost values (TAMU, FER14) and the
Serbian fruit frost classes (R1).

## 2. Stack definitions these limits are set against (orchestrator note from the B2 review)

- `tmean_growing` (warmth) = CHELSA **April-October** mean, 1981-2010, lapse-adjusted. M4 (19.5-22.0 C), M5 (21.5 C)
  and B2 also give April-October means, and M5 uses the same CHELSA data, so the warmth limits below need no shift.
  v1 vine values (15-21 / 12-24) were set for April-September and are not reused.
- `gdd10` (gdd) = CHELSA **whole-year** sum above 10 C; Winkler values in the literature are April-October (M5:
  vineyards WI 2 457 vs whole-year GDD10 2 530). **gdd is left out for vine**: warmth (the April-October mean) carries
  the same heat signal from a source measured on the same data, and a second heat criterion would count heat twice in
  the climate index. The v1 Winkler range 1111-2222 / 850-2700 (Jones et al. 2010) is not carried over.
- `rh_growing` stays April-September (ERA5): not used for vine (see section 4).
- `abs_min` = ERA5-Land mean yearly minimum shifted per cell by (CHELSA bio6 minus ERA5 coldest-month minimum),
  procjena by spec 10.4. Hardiness values are compared with it.
- `frost_vinova_loza` = share of years 1991-2020 with Tmin at or below `frost.threshold_c` between `frost.start` and
  `frost.end` (ERA5-Land, cold-air pooling in layers.load_era5).
- `slope` in degrees (sources in %: degrees = atan(% / 100); 12 % = 6.8 deg, 45 % = 24.2 deg). `northness` = cos of
  the downslope direction, -1 = due south, +1 = due north; aspect is rated only where slope >= 2 deg.
- `ph_h2o` SoilGrids 0-30 cm (over Montenegro the 1st-99th percentile is 5.46-7.15, limits-fruit section 2): the
  upper pH edges rarely act.

## 3. Limits

### 3.1 warmth (climate, CI), April-October mean, C

| Range | Value | Source | Mark |
|---|---|---|---|
| ideal | 17-22 | hi: M4 Podgorica 21.1-22.0 C with the best Vranac wine, M5 21.5 C (CHELSA), spec 6.3 "ideal up to 22 C"; lo: border between the Croatian continental (15-17 C) and coastal (17-24 C) zones, B2 (our reading) | O (hi), procjena (lo) |
| s1 | 15-23 | lo: B2 lowest Croatian wine-zone mean 15 C; hi: half way between 22 and 24 | O (lo), procjena (hi) |
| s2 | 13.5-24 | hi: B2 coastal zones up to 24 C (also the v1 ok edge); lo: half way between 12 and 15 | O (hi), procjena (lo) |
| s3 | 12-25 | lo: M5 "suitable mean temperature during the growing season ranges from 12 to 22 C" (citing Schultz & Jones); hi: one degree past the hottest zone | O (lo), procjena (hi) |
| n | 10-27 | convention: two degrees past s3 | procjena |

Block mark: **procjena**. No CHELSA cell in Montenegro is above about 22.5 C, so the upper edges hardly act; the low
side does the work in the north and at height.

### 3.2 abs_min (climate, CI), mean yearly minimum, C (one-sided, hi 99)

| Range | Value | Source | Mark |
|---|---|---|---|
| ideal | >= -10.5 | Td + 3.5 (Td reached in fewer than 1 winter in 10) | procjena |
| s1 | >= -12 | Td + 2.0 (Td reached in 1 winter in 5) | procjena |
| s2 | >= -13.5 | Td + 0.5 (Td reached in 2 winters in 5) | procjena |
| s3 | >= -20.2 | Tk + 2.0 (Tk reached in 1 winter in 5) | procjena |
| n | >= -22.2 | Tk (Tk reached in every second winter) | procjena |

Td = -14 C: Vranac winter buds "can freeze at -14 to -16 C" (JAN22 citing Mijatović & Jovanović-Cvetković 2014, S):
damage starts at the upper end. Tk = -22.2 C: TAMU class "Tender", critical range 0 to -8 F (-17.8 to -22.2 C), lower
end (S). Both are single-event values; the `abs_min` layer is the mean of the yearly minima, so they go through the
coast group's event-to-mean rule (limits-coast section 1: Td + 3.5 / + 2.0 / + 0.5, Tk + 2.0, Tk, with the margins
measured on the ERA5-Land yearly minima), as spec 10.4 asks. The v1-style values (-14 / -16 / -17.8 / -22.2 straight
on the mean layer, ideal -10 from the 1961-1990 Podgorica record minimum, a third metric) were 2 to 2.5 C too lenient
against that rule (B5 review).

The TAMU "Tender" class is Cabernet Sauvignon. Merlot and Syrah, both grown here, are "Very tender" (5 to -5 F, -15 to
-20.6 C; varieties.json varieties[21-22]); s3 and n follow the Cabernet class, so they are lenient for those two
cultivars.

Block mark: **procjena** (event values S, the translation to the mean layer ours, spec 10.4). Chosen instead of `cold`
(tmin_coldest): the vine sources give absolute hardiness, not a coldest-month mean (spec 10.4). M4: winter cold is not
limiting in the zoned area (minima -0.3 to -8.0 C); this criterion acts only in the north and on high ground.

### 3.3 frost (climate, CI), share of years with a kill frost after full bloom, 0..1

| Range | Value | Source | Mark |
|---|---|---|---|
| ideal | 0-0.10 | inner half of S1; the old v1 ideal "at most 1 year in 10" (same as limits-fruit 4.1) | procjena |
| s1 | 0-0.20 | R1: < 20 % of years with damage = povoljno | O for fruit, procjena for vine |
| s2 | 0-0.40 | R1: 20-40 % = delimično povoljno | O for fruit, procjena for vine |
| s3 | 0-0.40 | R1 has no S3 class (limits-fruit convention C1: s3 = s2, rating drops from 60 to 40 at 0.40) | procjena |
| n | 0-1.00 | frost in every year | procjena |

Block mark: **procjena**: R1 is the Serbian *fruit* zoning; no vine frost-frequency class was found, and the same
classes are used so that one rule holds for every crop. Same coincident s2/s3 edge as the fruit crops (kept for
consistency; see report).

Frost block (the band B1 builds), changed in this task (orchestrator call):
- window starts at **full bloom, 15 May** (Vranac flowering 15-23 May in Podgorica 2015-2016, JAN22, S), not at bud
  activation (27 March); it still ends 30 June. Bloom at sites above 350 m is 7-10 days later (M4 budburst delay),
  which stays inside the window.
- threshold stays **-1.2 C** (FER14). This is an **LT50** (half of the green tissue killed) for green tissue after
  budbreak, the same for every V. vinifera cultivar; the other crops use a 10 % kill temperature at full bloom. No
  10 % value for vine was found, so the LT50 stands in: **procjena**, it under-counts light damage.
- The `frost_vinova_loza` band in the ERA5-Land export was built with the old window and must be re-exported
  (data-prep/scripts/23_export_era5_land.py) before the vine is rebuilt.

### 3.4 slope (terrain), degrees (one-sided, lo 0)

**Sources said** the table below; replaced 2026-12-06 by the owner's rule (Vasilije: "full score up to 15 deg and zero at 30"): crops.json now has ideal 0-15, s1 0-17.25, s2 0-21, s3 0-24, n 0-30 for all 14 crops, so the rating falls linearly from 100 at 15 deg to 0 at 30 deg (85 / 60 / 40 at the edges); block mark procjena. The table is kept for the agronomist.

| Range | Value | Source | Mark |
|---|---|---|---|
| ideal | 0-6.8 | B4: "> 12 % is not suitable for mechanization" (12 % = 6.8 deg). B4's lower bound of 2 % is not used: flat Ćemovsko polje is the core vineyard (M4, M7) | O |
| s1 | 0-12 | B5: "Najveći broj vinograda nalazi se na blagim nagibima od 5-12" (degree reading by me-vine) | O (number), procjena (unit reading) |
| s2 | 0-20 | B6: "cultivated from 1 up to 20 deg", terracing beyond | O |
| s3 | 0-24.2 | R13 FBiH bonitet: last bounded class 31-45 % (fruit table, used for vine) | procjena |
| n | 0-30 | limits-fruit convention C3 | procjena |

Block mark: **procjena** (the S3/N edge is a fruit source). Terraced vineyards (Crmnica) exist on steeper ground;
terraces are not visible in our layers.

### 3.5 elevation (terrain), m (one-sided, lo -100)

| Range | Value | Source | Mark |
|---|---|---|---|
| ideal | <= 400 | M4: "Intensive cultivation ... up to an altitude of 400 m"; M4 sites above 350 m bud and ripen later | O |
| s1 | <= 550 | M2: zone boundaries mostly follow the 450-550 m contours; Rijeka excludes summits above 550 m | O |
| s2 | <= 650 | M2: Jadransko zaleđe 400-650 m, Podgorica oases at 650 m; B5 Herzegovina up to 650 m | O |
| s3 | <= 800 | M2: Podgorica oases up to the 700-800 m contours; B1 Serbian limit 800 m | O (M2), S (B1 rule) |
| n | <= 1300 | limits-fruit convention C3 (N border + 500 m) | procjena |

Block mark: **procjena** (the numbers are O, but placing the zoning contours into S1 / S2 / S3 is our reading; mark
rule above). The legal northern region (Nikšić, Bijelo
Polje; M1) has no zoning boundaries; this profile treats it on elevation, warmth and cold like any other place.

### 3.6 aspect (terrain), northness, only above 350 m (`above_m` 350) (one-sided, lo -1)

| Range | Value | Source | Mark |
|---|---|---|---|
| ideal | -1 to -0.71 | M4: early varieties at higher sites "only if ... facing south or south-west"; S +/- 45 deg = northness <= cos 135 deg = -0.71 | O |
| s1 | -1 to -0.38 | S +/- 67.5 deg | procjena |
| s2 | -1 to 0 | east or west | procjena |
| s3 | -1 to 0.5 | NE / NW | procjena |
| n | -1 to 1 | due north | procjena |

Block mark: **procjena**. `above_m` 350 from M4 (sites above 350 m), spec 6.2. Limits of the layer: northness cannot
tell SW from SE (both -0.71); M4 names SW, not SE. The rule is for white/early varieties, while this profile covers
all vine; reds at height also "respond well to ... sunny slopes" (M4), so the soft classes are used for all.

### 3.7 ph (soil), pH(H2O)

| Range | Value | Source | Mark |
|---|---|---|---|
| ideal | 6.6-8.1 | lo: B6 "pH 6.6-7.5 good"; hi: M7 producing Plantaže vineyard at pH(H2O) 8.10 (spec 6.3: ideal at least to 7.5) | O |
| s1 | 5.6-8.5 | lo: B4 "pH > 5.6 required"; hi: spec 6.3 / me-vine rec. 1 "ok upper edge at least 8.5" | O (lo), procjena (hi) |
| s2 | 5.3-8.8 | half way to the s3 edges | procjena |
| s3 | 5.0-9.0 | lo: B4 "pH < 5.0 unsuitable"; hi: convention | O (lo), procjena (hi) |
| n | 4.0-10.0 | convention: one pH unit past s3 | procjena |

Block mark: **procjena**. No CaCO3 or coarse-fragment penalty (M7: 89.9 % CaCO3 and 76.6 % skeleton under the best
vineyard; spec 6.3).

### 3.8 rock (soil), CORINE 2018 class

| Class | Rating | Source | Mark |
|---|---|---|---|
| 332 bare rocks | 0 (N) | spec 6.2; M2 excludes bare karst ("krševiti i neplodni predjeli") | procjena (class mapping) |
| 333 sparsely vegetated | 40 (S3) | spec 6.2 | procjena |
| other | 100 | scoring.rate | - |

CORINE's 25 ha minimum unit means small stony patches are not seen.

## 4. Left out, with reasons

- **gdd**: see section 2 (warmth covers heat; whole-year layer vs April-October literature).
- **cold** (tmin_coldest): abs_min used instead (3.2); never both.
- **precip / precip_season / precip_sep**: me-vine section 3.3 finds rain not limiting in Montenegro (zoned
  vinogorja get 2 156-2 210 mm a year, M4/M6) and the real risk is summer and September rain, for which no source
  gives class limits. CHELSA also reads about 25 % above the stations (M5: Podgorica 2 047 vs 1 637 mm), so the
  station-based "about 2 300 mm" of spec 6.3 would misplace the edge on our layer. Spec 6.3 offered both options
  (2 300 mm or season rain); neither can be sourced on the CHELSA scale, so rain is left out (procjena, report).
- **humidity** (rh_growing): M4 gives only the zoned range (64-74 %), no class limits.
- **chill**: no chill-portion value for vine (v1 agroclimate note).
- **leptosol**: the best Montenegrin vineyard is on "vrlo plitko skeletno zemljište" (M7); a shallow-soil penalty
  would downgrade the core of the vine land (me-vine 3.1).

Rated slots: CI (warmth, abs_min, frost) + slope + elevation + aspect + ph + rock = **6** of at most 8.

## 5. Kako znamo (crops.json `kako_znamo`)

"Granice za lozu uzeli smo iz domaćih izvora: nacrta rejonizacije vinogorja iz 2017. godine, ogleda sa Vrancem na
devet lokacija i analize zemljišta na Ćemovskom polju, a gdje oni ćute, iz susjednih zemalja. Krečnjačka i kamenita
zemlja ovdje je dobra za lozu, pa je ne kažnjavamo, a vinogradi se uglavnom penju do 500 ili 550 metara. Iznad oko
350 metara gledamo da li je padina okrenuta jugu, jer tamo loza kasnije kreće i teže sazrijeva. Ne vidimo dubinu
zemlje na samoj parceli, podzemnu vodu ni male hladne udoline."

## 6. Values marked procjena (for the agronomist)

1. warmth: ideal low edge 17, s1 high 23, s2 low 13.5, s3 high 25, n 10-27.
2. abs_min: the whole block (event values put on the mean layer with the coast rule).
3. frost: whole block (fruit classes applied to vine), LT50 -1.2 C as kill threshold, coincident s2/s3 edge.
4. slope: the owner's rule (2026-12-06): 100 to 15 deg, 0 at 30 deg (s1 17.25, s2 21, s3 24). Sources said
   6.8 / 12 / 20 / 24.2 / 30 (3.4).
5. elevation: n 1300, and the class reading of the M2 contours (s1 550, s2 650, s3 800).
6. aspect: all edges past the ideal; SW and SE not told apart.
7. ph: s1 high 8.5, s2 both edges, s3 high 9.0, n 4.0-10.0.
8. rock: class ratings 0 / 40.
9. Rain left out (section 4).
