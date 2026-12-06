# Class limits v2, coast group: maslina, mandarina, smokva, nar

Date: 2026-12-06. Task B5 (coast worker) of docs/superpowers/plans/2026-12-06-mask-and-suitability-v2.md, spec
section 6.3. Every limit below comes from a research report already in the repo (docs/research/2026-12-05-me-coast.md,
2026-12-05-fao-sys.md, 2026-11-19-new-crops-thresholds.md, data-prep/config/varieties.json) or from our own ERA5-Land
computation shown in section 1. Marks: **O** = read in the original, **S** = secondary source, abstract or extension
summary, **procjena** = our choice, with the reason given.

**Mark rule** (one rule for all three groups, written once in data-prep/geosavjet/config.py): a block's mark is the
weakest mark of its three class edges, s1 (85, S1/S2), s2 (60, S2/S3) and s3 (40, S3/N), ranked O > S > procjena; for
a one-sided block only the limiting side counts. The ideal edge (100) and the outer 0 point (n) do not set the mark;
when one of them is ours, the block's `source` or `note` says so. A number read in a source but placed in a class by
our own reading (beyond the class maps fixed in spec 6.3: Keserović povoljno / delimično / nepovoljno, Bienes VF to
VU), or moved onto a different metric (an event value on a mean layer, a station metric on the ERA5 layer), is
procjena. A rock class map is always procjena (the 0 / 40 ratings are the project's choice, spec 6.2).

Rating per criterion (scoring.rate, spec 6.1): 100 inside `ideal`, 85 at the `s1` edge (S1/S2), 60 at `s2` (S2/S3),
40 at `s3` (S3/N), 0 at `n` (outer N limit). A one-sided criterion gets the same wide bound on its open side in every
range (-100 m, 0 degrees, 99 C, 9999 mm), beyond any real value in Montenegro.

## 0. Stack definitions these limits are set against (orchestrator note from the B2 review, 2026-12-06)

| Criterion | Stack key | What the layer is |
|---|---|---|
| cold | tmin_coldest | CHELSA v2.1 bio6 1981-2010: mean daily minimum of the coldest month, lapse-adjusted to the 20 m DEM |
| abs_min | abs_min | ERA5-Land 1991-2020 mean of the yearly lowest daily Tmin, shifted per cell by (CHELSA bio6 minus ERA5 coldest-month minimum) (spec 10.4, procjena) |
| warmth | tmean_growing | CHELSA mean of April to **October** (v1 was April to September, about 1 C warmer for the same place) |
| gdd | gdd10 | CHELSA **whole-year** sum above 10 C (literature Winkler values are April-October; the layer reads about 50-150 degree-days higher on the coast) |
| humidity | rh_growing | ERA5-Land April to September mean relative humidity |
| precip | precip_annual | CHELSA annual precipitation |
| slope | slope | Copernicus DEM, degrees (sources use %, degrees = atan(%/100)) |

None of the four coast crops uses warmth, gdd or humidity (sections 2-5 say why), so the two changed definitions do
not touch their numbers. They are recorded here so nobody copies the v1 Apr-Sep warmth values into a v2 coast block.

## 1. One rule for single-event hardiness values (mandarina, smokva, nar)

Spec 6.3 and 10.4: mandarina, smokva and nar have only absolute hardiness values from single cold events ("-10 C
without damage"), while the `abs_min` layer is the **mean** of the yearly minima. A mean is milder than the cold
winter that does the damage, so an event value cannot go on the layer unchanged (me-coast summary: the v1 config
shifted mandarina but not smokva and nar). The shift has to be the same for all three.

**Margin, measured (procjena from data, not from memory).** From the cached ERA5-Land daily Tmin 1991-2020
(`C:\geosavjet-data\raw\climate\era5\daily_tmin_*.npy`, 0.1 degree grid), per cell: yearly minimum, its 30-year mean
and its percentiles. Over the 44 land cells where the mean yearly minimum is above -10 C (the frost-tender belt: coast,
Zeta, Podgorica, lower Bjelopavlići), the median of (mean minus percentile) is:

| Winter that reaches the value | Percentile of yearly minima | Mean minus percentile, median (p25-p75) |
|---|---|---|
| 1 winter in 10 | p10 | 3.46 C (2.59-4.74) |
| 1 winter in 5 | p20 | 1.94 C (1.54-2.74) |
| 2 winters in 5 | p40 | 0.54 C (0.33-0.73) |
| 1 winter in 2 | p50 | -0.13 C (-0.37 to -0.07) |

Example cells (mean / p10 of yearly minima, C): Bar -3.4 / -6.0, Herceg Novi -6.1 / -10.6, Podgorica -9.2 / -14.3,
Golubovci -6.3 / -10.4, Danilovgrad -12.0 / -16.7, Nikšić -17.1 / -20.4 (raw ERA5, before the CHELSA shift).

Rounded margins used: m10 = 3.5, m20 = 2.0, m40 = 0.5, m50 = 0.

**Class rule.** Td = temperature where damage starts, Tk = temperature that kills the tree (both from sources). The
frequencies follow the Serbian frost classes of Keserović et al. (spec 6.3: damage in < 20 % of years S1, 20-40 % S2,
> 40 % N), applied here to winter wood damage by analogy (procjena):

| Edge | Meaning | abs_min value |
|---|---|---|
| ideal | Td reached in fewer than 1 winter in 10 | Td + 3.5 |
| s1 (S1/S2) | Td reached in 1 winter in 5 (20 %) | Td + 2.0 |
| s2 (S2/S3) | Td reached in 2 winters in 5 (40 %) | Td + 0.5 |
| s3 (S3/N) | Tk reached in 1 winter in 5 | Tk + 2.0 |
| n (rating 0) | Tk reached in every second winter | Tk |

Keserović puts > 40 % straight into N; we keep a short S3 band down to the tree-kill point so the rating falls
gradually. Cross-check on olive: the same rule with the IOC values (damage from -7 C, -12 C a significant threat,
varieties.json ioc_frost) gives -3.5 / -5 / -6.5 / -10 / -12, close to the Turkish olive classes used in section 2
(-4 / -6 / -7.5 below 2). The rule needs Td - Tk > 1.5 C to stay nested; all three crops meet it.

## 2. maslina (olive): source family mixed (FAO-family Bienes table + Montenegrin and Balkan sources)

Main table: Bienes R. et al. (2018) "Methodology for edaphoclimatic assessment of olive cultivation", Spanish J. Soil
Sci. 8(1), doi 10.3232/SJSS.2018.V8.N1.06 (rainfed, Mediterranean). Levels map as spec 6.3: VF (very favourable) =
ideal, F = S1, SF = S2, U = S3, VU = N. Checked in the PDF (`C:\geosavjet-data\raw\research\fao-sys\sjss_2018_olive.pdf`).

| Criterion | ideal | s1 | s2 | s3 | n | Source | Mark |
|---|---|---|---|---|---|---|---|
| abs_min (C) | >= 2 | >= -4 | >= -6 | >= -7.5 | >= -10 | Tuğaç & Sefer 2021, Table 1 (O, January absolute minimum: S1 2 to -4, S2 -4 to -6, S3 -6 to -7.5, N < -7.5); n: olive "generally succumbs at -10 to -12 C" (Mancuso 2000 in Biško et al. 2018, O secondary), low end. Reading "S1 2 to -4" as "no limit above 2" and putting a Turkish station metric on our mean-of-minima layer are ours (me-coast R2) | procjena (edges O, metric fit procjena) |
| precip (mm/yr) | >= 650 | >= 500 | >= 400 | >= 300 | >= 150 | Bienes Table 4: VF > 650, F >= 500, SF 400-500, U < 400 (O); s3 300 and n 150 from CropSuite olives.inf (Zabel et al. 2025, 300 -> 0.33, 150 -> 0; S). No upper limit: the Montenegrin olive zone averages 1652 mm (IOC 2012, O) and summer drought, not the annual total, limits it (Markoč et al. 2024, O; spec 6.3). Never limits in Montenegro (all cells above about 800 mm) | S |
| elevation (m) | <= 400 | <= 500 | <= 650 | <= 800 | <= 1000 | ideal: Dalmatian coastal-mountain soils above 400 m are N2 (Bogunović et al. 2009, O); s1: Montenegrin groves "up to the 500 meters above sea level" (Markoč et al. 2024, O); s2, s3: Tuğaç & Sefer 2021 Table 1, S2 550-650, S3 650-800, N > 800 (O); n 1000: no source gives where N ends, ours | O (s1-s3; n ours) |
| slope (deg) | <= 1.1 | <= 5.7 | <= 8.5 | <= 16.7 | <= 24.2 | **Sources said** (replaced 2026-12-06 by the owner's rule (Vasilije: "full score up to 15 deg and zero at 30"): crops.json now has ideal 0-15, s1 0-17.25, s2 0-21, s3 0-24, n 0-30 for every crop, so the rating falls linearly from 100 at 15 deg to 0 at 30 deg (85 / 60 / 40 at the edges); block mark procjena): Bienes Table 5 (p. 87): VF < 2 %, F 2-10 %, SF 10-15 %, U 15-30 %, VU > 30 % (O). n: 45 % is the GAEZ v4 N class break for olive (Table 6-14, O); rating 0 there is ours. Cross-check Bogunović 2009 (Dalmatia): P1 <= 8 %, P2 8-16 %, P3 16-30 % | O (s1-s3; n ours) |
| rock (CORINE) | class map | | | | | CORINE 332 bare rock = 0 (N), 333 sparse vegetation = 40 (S3), spec 6.2. Supported by Bienes Table 5: rock outcrops > 15 % VU, 5-15 % U | procjena (the class map is ours) |
| ph (pH H2O) | 6.5-8.1 | 6.4-8.3 | 6.2-8.5 | 5.5-9.0 | 5.0-9.5 | Bienes Table 8: VU < 5.5, U 5.5-6.5 or > 8.5, no SF, F 6.5-8.5 and no VF, so F is the best level (O); ideal 6.5-8.1: Bienes F low end (orchestrator call, B5 review: the old ideal 7.5-8.1 from the best olive colluvium, Bogunović et al. 2009, lies above every Montenegrin SoilGrids cell, p99 7.15, so no cell was ever 100), high end 8.1 Bogunović (O); s2 high 8.5 = Bienes U start (O), "pH i do 8,5" (Bogunović, O); s3 low 5.5 = Bienes U/VU (O). Bienes goes from F straight to U at 6.5; the 100 -> 60 ramp from 6.5 down to 6.2 is ours, so 6.2-6.5 reads S1 or S2 where Bienes says U (0.3 pH more lenient, chosen so the rating does not drop 85 -> 60 inside 0.1 pH); s1 high 8.3, s3 high 9.0 and n are ours (SoilGrids never reaches them here) | procjena |

Not used, with reason:
- warmth: the olive sources give annual or monthly means (Turkey annual mean S1 15-20, January mean; CropSuite
  annual 13-26), not an April-October mean. Cold, abs_min and elevation already carry the thermal limit.
- humidity: two O sources contradict each other. Bienes (Madrid) rates spring and autumn RH > 60 % U, which would
  put the whole humid coast in S3; Tuğaç & Sefer rate 60-70 % S1 and < 55 % S3, which would penalise dry Podgorica.
  Neither transfers; left out.
- frost (bloom): olive flowers in May-June; Bienes rates the mean minimum during flowering (<= 1 C U), not a frost
  share, and B1 built no frost band for olive. Autumn frost before 15 November (Bienes) has no layer.
- leptosol (soil depth): Bienes and Bogunović give depth classes (< 30 cm N), but the HWSD unit share is not the depth
  of a field; coastal groves stand on colluvium and terraces inside Leptosol units. Left out; the confidence rule of
  spec 10.6 (HWSD unit >= 80 % Leptosol: at most srednja) still applies.
- summer drought: spec asks for it, but no source gives a summer-rain number for olive (me-coast gap); said in
  "Kako znamo" instead.

- cold (bio6): one winter-cold criterion per crop (config loader: cold and abs_min never both, B5 review). Both
  were used before, so a cold site was penalised twice. Real stack check (100 m, 2026-12-06, Nikšić municipality,
  5281 basin cells at 590-700 m with slope below 5 degrees): CHELSA bio6 median -2.7 C (p5 -3.0, p95 -2.5) rates 100
  on the Bienes cold edges, so cold alone leaves the basin S2 (4609 cells) or S3 (672), while abs_min median -14.9 C
  (p5 -15.5, p95 -14.3) rates 0 and puts every basin cell in N. abs_min is kept: it is the one that sees the cold
  winters that kill olive in Nikšić. Bienes' cold row is the mean minimum of the coldest month reached one year in
  four, not the 30-year mean bio6, so its -5 / -7 edges would have been lenient on our layer anyway.

Rated slots: CI (abs_min, precip) + elevation + slope + rock + ph = 5 (limit 8).

## 3. mandarina (Satsuma / unshiu on Poncirus): source family mixed (Neretva and Herzegovina + GAEZ + ECOCROP)

Not the CropSuite citrus file (tropical sweet orange, 26 C optimum, 2300 mm; fao-sys 2.3, spec 6.3).

| Criterion | ideal | s1 | s2 | s3 | n | Source | Mark |
|---|---|---|---|---|---|---|---|
| abs_min (C) | >= -6.5 | >= -8.0 | >= -9.5 | >= -12.5 | >= -14.5 | Td = -10: unshiu on Poncirus "mogu bez oštećenja izdržati mraz i do minus 10 C", below that skeletal branches and whole trees die (Rotim, Popović & Čuljak 2021, O); Tk = -14.5: Metković January 1985, most trees lost (Kaleb 2014, O). Translated with the section 1 rule | procjena (event values O, translation procjena) |
| slope (deg) | <= 1.1 | <= 4.6 | <= 9.1 | <= 16.7 | <= 24.2 | **Sources said** (replaced 2026-12-06 by the owner's rule (Vasilije: "full score up to 15 deg and zero at 30"): crops.json now has ideal 0-15, s1 0-17.25, s2 0-21, s3 0-24, n 0-30 for every crop, so the rating falls linearly from 100 at 15 deg to 0 at 30 deg (85 / 60 / 40 at the edges); block mark procjena): GAEZ v4 Table 6-14, Perennials 2 (olive and citrus), rain-fed: 0-8 % S1, 8-16 % S1/S2, 16-30 % S2/N, 30-45 % N, > 45 % N (O). Mixed classes read as the lower class (8-16 % = S2, 16-30 % = S3). ideal < 2 % borrowed from the olive VF level (procjena); n = 45 % class break, rating 0 there is ours | procjena (ideal, n), rest O |
| rock (CORINE) | class map | | | | | spec 6.2; Herzegovina: avoid shallow, very stony soils (Rotim & Čuljak 2014, O) | procjena (the class map is ours) |
| ph (pH H2O) | 6.5-7.5 | 6.0-8.2 | 5.8-8.25 | 5.5-8.3 | 5.2-8.5 | ideal: pH 6.5-7.5 (Intrigliolo et al. 1998 in Gluhić 2006, O); s1 low 6.0: ECOCROP 718 optimal minimum (varieties.json, O); s1 high 8.2: productive Neretva orchards on pH 8.10, 8.20, 8.18 (Gluhić 2006, O); s3: ECOCROP absolute 5.5-8.3 (O); s2 and n are ours. Above 8.3 the risk is active lime on the Poncirus rootstock (chlorosis; Kaleb 2014, Rotim & Čuljak 2014, O) | procjena |

Not used, with reason:
- cold (bio6): spec 10.4, the sources give only absolute event values, so abs_min carries the cold.
- warmth, precip: no subtropical Satsuma source with class limits (CropSuite rejected, ECOCROP global). The one
  grown-site number, Čapljina growing-season temperature sum 4150-4300 C over 230+ days (Rotim & Čuljak 2014, O), is a
  site description, not a limit. Winter cold is what the Neretva sources name as the limit.
- elevation: no source. The v1 range 0-150 / 300 m was procjena; abs_min is lapse-adjusted, so cold slopes fall
  out anyway. `exclude_municipalities: ["cetinje"]` stays as in v1.
- drainage, groundwater >= 1 m, clay > 35 %, salinity, wind shelter: sourced (Kaleb 2014, Gluhić 2006, Mrkić Rašić
  2026, Rotim 2021) but no layer; named in "Kako znamo".
- frost (bloom): ECOCROP says flowers do not tolerate frost, but no kill temperature or bloom window is sourced and B1
  built no band.

Rated slots: CI (abs_min) + slope + rock + ph = 4.

## 4. smokva (fig): source family mixed (US extension + ECOCROP + olive analogy)

No Montenegrin or Croatian numeric threshold exists for fig (me-coast 2.3, U). Fig in Croatia "prati maslinu i vinovu
lozu i konkurira na iste površine" (Čmelik et al. 2010, O), so slope and rock use the olive classes by analogy.

| Criterion | ideal | s1 | s2 | s3 | n | Source | Mark |
|---|---|---|---|---|---|---|---|
| abs_min (C) | >= -5.9 | >= -7.4 | >= -8.9 | >= -10.0 | >= -12.0 | Td = -9.4: "winter temperatures do not drop below 15 F" (Rutgers, varieties.json rutgers_fig); Tk = -12: "Dormant mature trees may tolerate -12 C" (ECOCROP 1071, varieties.json). Translated with the section 1 rule. Replaces the v1 values (-9.4 / -12 put straight on the mean layer) | procjena |
| slope (deg) | <= 1.1 | <= 5.7 | <= 8.5 | <= 16.7 | <= 24.2 | **Sources said** (replaced 2026-12-06 by the owner's rule (Vasilije: "full score up to 15 deg and zero at 30"): crops.json now has ideal 0-15, s1 0-17.25, s2 0-21, s3 0-24, n 0-30 for every crop, so the rating falls linearly from 100 at 15 deg to 0 at 30 deg (85 / 60 / 40 at the edges); block mark procjena): olive classes (Bienes Table 5), analogy from Čmelik et al. 2010 | procjena |
| rock (CORINE) | class map | | | | | spec 6.2, olive analogy | procjena |
| ph (pH H2O) | 6.0-7.0 | 5.4-7.5 | 4.9-8.1 | 4.3-8.6 | 3.7-9.1 | ECOCROP 1071 optimal 6-7 = ideal, absolute 4.3-8.6 = S3/N edge (O); s1 high 7.5: "pH of 6-7.5" (Rutgers, varieties.json); s1 low and s2 split the gap from optimal to absolute in thirds, n one third beyond (ours) | procjena |

ECOCROP convention used here and for nar: optimal range = ideal, absolute range = S3/N edge (outside it the species
is not grown), the gap between them split in thirds for s1 and s2, n one third further out (procjena); a regional or
extension value inside the gap replaces the nearest third point.

Not used: warmth (ECOCROP 16-26 / 4-38 C never limits in Montenegro, 2026-11-19 research section 0; the v1 20-26
range was procjena fitted to the distribution), precip (ECOCROP absolute maximum 2700 mm would penalise Boka, where
fig is common; same reasoning as olive), elevation (no source), frost (no source; B1 built no band).

Rated slots: CI (abs_min) + slope + rock + ph = 4.

## 5. nar (pomegranate): source family mixed (US extension + ECOCROP + olive analogy)

No regional numeric threshold (me-coast 2.4, U). Pomegranate is evaluated on the same land criteria as olive and fig
in the lower Krka model (Tomić et al. 2015, O, criteria named, no numbers), so slope and rock use the olive classes.

| Criterion | ideal | s1 | s2 | s3 | n | Source | Mark |
|---|---|---|---|---|---|---|---|
| abs_min (C) | >= -7.6 | >= -9.1 | >= -10.6 | >= -13.0 | >= -15.0 | Td = -11.1: "Most pomegranate cultivars are hardy down to 12 degrees F" (UGA, varieties.json uga_pom); Tk = -15: plants do not survive long below -15 C (PMC review PMC8397415, 2026-11-19 research, S). Translated with the section 1 rule. Replaces v1 -11.1 / -13.9 | procjena |
| slope (deg) | <= 1.1 | <= 5.7 | <= 8.5 | <= 16.7 | <= 24.2 | **Sources said** (replaced 2026-12-06 by the owner's rule (Vasilije: "full score up to 15 deg and zero at 30"): crops.json now has ideal 0-15, s1 0-17.25, s2 0-21, s3 0-24, n 0-30 for every crop, so the rating falls linearly from 100 at 15 deg to 0 at 30 deg (85 / 60 / 40 at the edges); block mark procjena): olive classes (Bienes Table 5), analogy from Tomić et al. 2015 | procjena |
| rock (CORINE) | class map | | | | | spec 6.2, olive analogy | procjena |
| ph (pH H2O) | 6.5-7.2 | 6.3-7.5 | 6.0-8.0 | 5.8-8.5 | 5.5-8.8 | ideal: where ECOCROP 1829 optimal 6.5-7.5 and UGA "grow best in a soil pH range of 5.5 to 7.2" agree (O); s1 high 7.5 ECOCROP optimal maximum; s3: ECOCROP absolute 5.8-8.5 (O); thirds and n ours. UGA's 5.5 lower bound conflicts with ECOCROP's absolute 5.8; n low is set at 5.5 so UGA's value is not rated 0 | procjena |

Not used: warmth (no source; v1 21-27 was procjena), precip (ECOCROP 400-4200 never limits), elevation (Dobra Voda
flowers 7-22 days later than Bar, Čizmović et al., S; a delay, not a limit, me-coast R12), frost (flowering lasts 2
to almost 3 months at Bar, so one late frost is not critical; no band built).

Rated slots: CI (abs_min) + slope + rock + ph = 4.

## 6. What changes against v1 (for the build report)

- maslina gains abs_min, rock and ph; loses warmth, humidity and the annual-rain upper limit; slope is much
  stricter (S1 to 5.7 degrees, N beyond 16.7) because both the Bienes and the Dalmatian classes say so. 85 % of
  Montenegrin groves are on hillsides and terraces (IOC 2012, Markoč 2024), which the DEM cannot tell from bare slopes:
  expect most coastal groves in S2/S3 with "nagib" as the limiting factor. Owner call (me-coast R5).
  Superseded 2026-12-06: the owner's slope rule (100 to 15 deg, 0 at 30 deg) replaced these classes for every crop.
- mandarina, smokva, nar: hardiness moved to one rule (section 1); mandarina is milder than v1 (-6.5 ideal against
  -2), smokva and nar stricter than v1 (they had the event values on the mean layer). Podgorica and Zeta are likely
  to show mandarina S1/S2 by winter cold alone; there is no warmth or water criterion left to stop it. Report the
  result to the owner rather than tighten without a source.
- warmth and precip are gone from mandarina, smokva and nar (no transferable source).
