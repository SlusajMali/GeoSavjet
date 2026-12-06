# Class limits v2: continental fruit and nut crops

Date: 2026-12-06. Task B5 (fruit part) of docs/superpowers/plans/2026-12-06-mask-and-suitability-v2.md.
Crops: jabuka, sljiva, kruska, dunja, breskva, tresnja, kajsija, orah, lijeska.
Status: privremene granice, čeka potvrdu agronoma.

Marks: **O** = number read in the original source; **S** = seen only in a summary or secondary citation;
**procjena** = our reading or convention, reason given.

**Mark rule** (one rule for all three groups, written once in data-prep/geosavjet/config.py): a block's mark is the
weakest mark of its three class edges, s1 (85, S1/S2), s2 (60, S2/S3) and s3 (40, S3/N), ranked O > S > procjena; for
a one-sided block only the limiting side counts. The ideal edge (100) and the outer 0 point (n) do not set the mark;
when one of them is ours, the block's `source` or `note` says so. A number read in a source but placed in a class by
our own reading (beyond the class maps fixed in spec 6.3: Keserović povoljno / delimično / nepovoljno, Bienes VF to
VU), or moved onto a different metric (an event value on a mean layer, a station metric on the ERA5 layer), is
procjena. A rock class map is always procjena (the 0 / 40 ratings are the project's choice, spec 6.2).

Rating scale (scoring.rate, plan B4): 100 inside `ideal`, 85 at the `s1` edge, 60 at `s2`, 40 at `s3`, 0 at `n`,
linear in between. Units are those of the stack keys.

## 1. Sources used

| Id | Source | Read |
|---|---|---|
| R1 | Keserović Z. et al. *Rejonizacija voćarske proizvodnje u severnoj i delu zapadne i centralne Srbije*, Univ. Novi Sad / Ministarstvo poljoprivrede RS (project 2017-2019). Tables 1-12 (elevation classes per district), frost-criteria slide ("više od 4 puta u 10 godina (više od 40%) ... nije ekonomski opravdano") | O (page images of Tables 4, 8, 9 re-read for this task: `C:\geosavjet-data\raw\research\me-fruit\rej_p35.png`, `rej_p41.png`, `rej_p43.png`; others via docs/research/2026-12-05-me-fruit.md) |
| R2 | Šebek G. 2016, *Acta Sci. Pol. Hortorum Cultus* 15(4): 45-63, Table 1: autochthonous plums, north Montenegro 601-1180 m, full bloom 30 March to 18 April (2010-2013) | O (me-fruit) |
| R4 | Prenkić R., Odalović A., Radunović M. 2011, *Agroznanje* 12(4): Plantaže (Podgorica), 8 peach cultivars 2005-2008: first bloom 5-11 March, full bloom 11-19 March | O (me-fruit) |
| R6 | Ilić Z. et al. 2025, *Agriculture and Forestry* 71(4): 197-206 (hazel bloom frost, Balkan cultivars) | O (me-fruit) |
| R9 | Penn State Extension, Orchard frost: critical temperatures (after WSU EB0419): 10 % / 90 % kill per stage | O (me-fruit) |
| R10 | Milošević T. et al. 2025, SYMBIOTECH 2025: 145-152: quince bloom "typically in mid-May" (citing Milošević 1996) | O, the bloom date is a secondary citation inside it |
| R11 | Ministarstvo poljoprivrede RH 2023, *Tehnološke smjernice za voćnjake*: "idealni nagib je 4-8% (korištenje mehanizacije teško je na padinama s nagibom preko 10%)"; "Većina voćnih vrsta uspijeva u tlu čiji je pH 6.0 do 6.5"; footnote 4 "Optimalna reakcija (pH) tla je od 5,0 - 7,0, ovisno o vrsti i podlozi"; deep (about 1 m) well-drained soil; anti-erosion rules "s nagibom od 15% ili više" | O (text re-read: `hr_smjernice_vocnjaci_2023.txt` lines 37-41, 108, 124) |
| R12 | Miljković I. 2005, *Pomologia Croatica* 11(3-4): pear chlorosis at pH 8.0-8.5 (and 8.0-8.3), healthy trees at pH 7.5-7.9 | O (text re-read: `hrcak_2998.txt` lines 21-23, 149, 170-172) |
| R13 | FMPVŠ FBiH, *Uputstvo o bonitiranju zemljišta*: slope classes 0-3 / 4-8 / 9-16 / 17-30 / 31-45 / > 45 %; limitation code "n = nagib terena >15 ili/i 30%" | O (text re-read: `fbih_bonitet.txt` lines 330-336, 540) |
| R14 | Janković M. et al., Lašva valley FAO fruit evaluation (BiH): no S1 land; main limits nutrients, slope, depth, rockiness, pH | O (me-fruit) |
| VJ | data-prep/config/varieties.json: vt_frost (WSU via Virginia Tech), ECOCROP 8965 / 2398 / 2315 / 2246 soil pH optimal and absolute ranges, uf_ph (UF/IFAS peach pH 6.0-7.5) | O (earlier research, quotes stored there) |
| DL | docs/research/2026-12-05-data-layers.md: HWSD v2 Leptosol depth class "shallow < 50 cm"; CORINE 332 / 333 | O |

FAO-Sys: no Sys 1993 table exists in the project for any of these nine crops (docs/research/2026-12-05-fao-sys.md
2.5-2.6: apple "S (snippet)", peach likely but unread). So no crop here is "FAO-Sys"; all are **mixed**: Balkan
zoning and guidelines (R1, R11, R12, R13) plus US bloom-kill tables (R9) and global ECOCROP pH (VJ).

## 2. Stack definitions these limits are set against (orchestrator note from the B2 review)

- `tmean_growing` (warmth) is now the CHELSA April-**October** mean; v1 values were April-September and read about
  1 C too cool. `gdd10` (gdd) is the CHELSA **whole-year** sum above 10 C, while literature values are April-October.
  **No fruit crop here uses warmth or gdd**: no Balkan or Montenegrin source gives class limits for them, and the
  ECOCROP/CropSuite temperature ranges were already shown unusable (2026-11-19 note: smokva 4-38 C, lijeska 5-35 C;
  fao-sys 2.5: CropSuite apple and hazel curves fitted to occurrences). Warmth and season length are carried by the
  R1 elevation classes and by the frost share. `rh_growing` (April-September, ERA5) is not used either (no source).
- `frost_<crop>` = share of years 1991-2020 with at least one day of Tmin at or below the crop's `frost.threshold_c`
  between `frost.start` and `frost.end` (ERA5-Land, elevation-levelled, cold-air pooling in layers.load_era5).
- `slope` in degrees (sources give %: degrees = atan(% / 100); 8 % = 4.6, 15 % = 8.5, 30 % = 16.7, 45 % = 24.2).
- `elevation` in metres (Copernicus DEM). `ph_h2o` SoilGrids 0-30 cm: over Montenegro the 1st-99th percentile is
  5.46-7.15 (read from `soil_0-30cm_100m.tif` for this task), so the upper pH edges below rarely act.
- `hwsd_leptosol` 0..1, rated only where >= 0.8 (scoring.LEPTOSOL_MIN). `corine` class code, rock map in scoring.

## 3. Conventions (all procjena, stated once)

C1. **Three-class regional bands** (R1: povoljno / delimično povoljno / nepovoljno) map to povoljno = S1,
delimično = S2, nepovoljno = N. R1 has no S3 class, so `s3` equals `s2` there: the rating drops from 60 to 40 at the
R1 border to nepovoljno. This coincident edge is deliberate (the source's own border), not an oversight. Where R1
gives district values, the median of the three hilly districts closest to Montenegrin terrain (Mačvanski,
Kolubarski, Pomoravski) is used; for breskva and kajsija the warm districts (Južnobački, Južnobanatski), because no
hilly district has a povoljno band for them and the Montenegrin lowland is warmer than both.

C2. **Ideal inside an S1 band** with no ideal given by the source: the S1 band shrunk by a quarter of its width at
each bounded edge (a band open at the bottom is measured from 0 m). Example: jabuka S1 100-500 m gives ideal 200-400.

C3. **Outer 0 point (`n`)** where the source gives none: elevation = N border + 500 m; frost = 1.0 (frost in every
year); slope = 30 degrees (the zero point of the v1 plum profile, owner note 2026-11-05: hillside orchards on 15-25
degrees are normal in Berane and Bijelo Polje); pH see C4/C5.

C4. **Two-level pH sources** (ECOCROP optimal / absolute): ideal = optimal; `s3` (S3/N) = absolute; `s1` and `s2`
split the gap between optimal and absolute in thirds; `n` = absolute plus one more gap. Rounded to 0.1.

C5. **R11 generic pH** (jabuka, sljiva, dunja, breskva low side, kruska low side): ideal 6.0-6.5 ("većina voćnih
vrsta"), `s1` 5.0-7.0 ("optimalna reakcija ... ovisno o vrsti i podlozi"); beyond that each class 0.5 pH wider
(`s2` = s1 -/+ 0.5, `s3` = s1 -/+ 1.0, `n` = s1 -/+ 2.0).

C6. **Low elevations.** R1's low-elevation classes come from the Pannonian plains and valley bottoms, where the
cause is cold-air pooling and spring frost (me-fruit table 3 and rec. 5). Our frost criterion measures that directly,
with cold-air pooling. So: where R1 says delimično at the bottom (jabuka, kruska, sljiva, orah) the low side stays
S2 down to sea level (R1 has no land below 35 m; extending S2 to -10 m is procjena); where R1 says nepovoljno at the
bottom (tresnja) it is softened to S2 (procjena, same reason; Podgorica cherry trial at Ljeskopolje, R5); for
breskva and kajsija the low end is open (me-fruit rec. 5; Plantaže peach orchards at Ćemovsko polje, R24, R4).
dunja and lijeska have no low penalty in R1 at all.

## 4. Criteria shared by all nine crops

### 4.1 Frost (climate, CI slot): R1 frost classes

| Range | Value (share of years) | Source | Mark |
|---|---|---|---|
| ideal | 0-0.10 | C2 (inner half of S1, open at 0); the old v1 ideal "at most 1 year in 10" | procjena |
| s1 | 0-0.20 | R1: < 20 % of years with damage = povoljno | O |
| s2 | 0-0.40 | R1: 20-40 % = delimično povoljno | O |
| s3 | 0-0.40 | R1 has no S3 (C1) | O |
| n | 0-1.00 | C3 | procjena |

Not used for **lijeska**: R6 shows Balkan hazel cultivars had no significant yield loss at -5 to -19.5 C during
bloom, and me-fruit rec. 10 says not to add a strict bloom-frost limit; no `frost` block exists for it.

Caveat (me-fruit open point 3): R1 counts *damage* years from station minima in critical phases; our layer counts
years with ERA5-Land Tmin at or below the 10 % kill temperature inside a fixed calendar window. The class edges are
sourced, the event definition is not identical.

### 4.2 Slope (terrain), degrees

**Sources said** the table below; replaced 2026-12-06 by the owner's rule (Vasilije: "full score up to 15 deg and zero at 30"): crops.json now has ideal 0-15, s1 0-17.25, s2 0-21, s3 0-24, n 0-30 for all 14 crops, so the rating falls linearly from 100 at 15 deg to 0 at 30 deg (85 / 60 / 40 at the edges); block mark procjena. The table is kept for the agronomist.

| Range | Value | Source | Mark |
|---|---|---|---|
| ideal | 0-4.6 | R11 ideal 4-8 % (8 % = 4.6 deg); flat land 0-3 % carries no limitation code in R13 | O |
| s1 | 0-8.5 | R11 erosion rules from 15 %, R13 limitation "n = nagib terena >15" (15 % = 8.5 deg) | O |
| s2 | 0-16.7 | R13 second limitation step "ili/i 30%" (30 % = 16.7 deg) | O |
| s3 | 0-24.2 | R13 last bounded class 31-45 % "steep" (45 % = 24.2 deg); > 45 % very steep = N (our reading) | O (number), procjena (class reading) |
| n | 0-30 | C3 | procjena |

Block mark: **procjena** (mark rule: the S3/N edge 24.2 is a sourced number placed in a class by our reading); ideal,
s1 and s2 are O.

This is stricter than the v1 profiles (owner note 2026-11-05: ideal to 15 deg, zero at 25 deg, plum 18 / 30).
A 15 deg hillside would rate about 65 (S2, "uz ograničenja": machinery is hard there, R11) instead of 100. The
owner did not confirm it: his rule (above) rates 15 deg at 100.

### 4.3 Rock (soil): CORINE 2018

`classes`: 332 bare rock = 0 (N), 333 sparsely vegetated = 40 (S3/N edge), every other class 100. Source: spec 6.2
(project decision); support: R14 lists rockiness among the main limits of fruit land in BiH; Bienes et al. 2018 olive
table (fao-sys 2.2) gives rock outcrops > 15 % = very unfavourable. Mark procjena (the class-to-rating map is ours).
CORINE's 25 ha minimum unit hides small rocky patches (said in Kako znamo of the build, spec 6.4).

### 4.4 Leptosol (soil): HWSD v2 share, rated only where >= 0.8

A soft rating (spec 6.2), not a limit that kills the cell: Leptosol is the Rmin of the square-root index wherever it
is the lowest rating, and the same HWSD unit (>= 80 % Leptosol) already caps confidence at srednja (spec 10.6), so a
hard rating would count the shallow soil twice. B5 review and orchestrator call 2026-12-06.

| Range | Value (share) | Source | Mark |
|---|---|---|---|
| ideal | 0-0.5 | below half Leptosol the unit is mostly deeper soil; never rated (gate 0.8), keeps the ranges nested | procjena |
| s1 | 0-0.8 | a unit 80 % Leptosol still has a fifth of deeper soils: S1/S2 edge (85) | procjena |
| s2 | 0-1.0 | a unit that is all Leptosol (< 50 cm, DL) against fruit trees needing about 1 m (R11): S2/S3 edge (60) | procjena |
| s3 | 0-1.05 | outside the possible values | procjena |
| n | 0-1.1 | outside the possible values | procjena |

Rating: 85 at 0.8, about 72 at 0.9, 60 at 1.0. The numbers are procjena; the facts behind them (R11 depth about 1 m,
Leptosol < 50 cm) are O. A field inside such a unit can still be deep (colluvium, valley floors), which the 1 km unit
cannot show; Kako znamo names it ("stvarnu dubinu zemlje na vašoj njivi").

## 5. Per-crop tables

Ranges are [lo, hi]. "open" = the same bound on every range (one-sided criterion).

Block marks in crops.json follow the mark rule above (B5 review 2026-12-06): frost O; slope, rock, leptosol
procjena (4.2-4.4); ph procjena for every crop (the s2 / s3 edges are C5 steps, or s1 / s2 are C4 thirds; the
note names the O edges); elevation procjena for all nine since the latitude shift (5.10). Before the shift:
procjena for jabuka, sljiva, kruska, tresnja and orah (the low S2/S3 edge at -10 m is C6, only the upper edges are
O), and for breskva and kajsija (s2 625 is the larger of the two warm-district tops, 540 Južnobački and 625
Južnobanatski, the lenient pick, not the C1 median); O for dunja and lijeska (open low end, upper edges O).

The elevation rows below are R1 before the latitude shift (5.10 has the shifted values), and the slope rows point
to 4.2, which the owner's slope rule replaced.

### 5.1 jabuka

| Criterion | ideal | s1 | s2 | s3 | n | Source | Mark |
|---|---|---|---|---|---|---|---|
| frost | 0-0.10 | 0-0.20 | 0-0.40 | 0-0.40 | 0-1.0 | 4.1 | O |
| elevation | 200-400 | 100-500 | -10-800 | -10-800 | -10-1300 | R1 Table 1: delimično 35/63/88 to 80/100/120, povoljno 80/100/120-500, delimično 500-800, nepovoljno > 800 (median 100); C1, C2, C3, C6 | O (edges 100, 500, 800), procjena (ideal, low S2 to sea level, 1300) |
| slope | 4.2 | | | | | 4.2 | O |
| rock | 4.3 | | | | | 4.3 | procjena |
| leptosol | 4.4 | | | | | 4.4 | procjena |
| ph | 6.0-6.5 | 5.0-7.0 | 4.5-7.5 | 4.0-8.0 | 3.0-9.0 | R11 (C5); species-specific apple pH: only the generic UF/IFAS 5.5-7.0 (VJ, procjena) | O (ideal, s1), procjena (s2-n) |

Frost block: -2.2 C (R9 full bloom 10 % kill, 28 F), window 15 April-30 June. No Montenegrin apple bloom date
(me-fruit gap 8): the 15 April start is kept from v1, procjena.

### 5.2 sljiva

| Criterion | ideal | s1 | s2 | s3 | n | Source | Mark |
|---|---|---|---|---|---|---|---|
| frost | as 4.1 | | | | | 4.1 | O |
| elevation | 200-400 | 100-500 | -10-1292 | -10-1292 | -10-1792 | R1 Table 4 (page image): delimično 63/35/88-100/100/120, povoljno 100/100/120-500, delimično 500-1269/1336/1292, never nepovoljno (median 100 and 1292); C1-C3, C6 | O (100, 500, 1292), procjena (ideal, 1792, low side) |
| slope, rock, leptosol | 4.2-4.4 | | | | | | |
| ph | 6.0-6.5 | 5.0-7.0 | 4.5-7.5 | 4.0-8.0 | 3.0-9.0 | R11 (C5) | O (ideal, s1), procjena |

Montenegrin check: Kostenica (Bijelo Polje) 860 m, 10 commercial cultivars, productive (R3) = S2 here; autochthonous
plums to 1180 m (R2) = S2. Consistent with R1, nothing widened.

Frost block: -2.2 C (prune 10 % kill, Iowa/Purdue summary, S), window **30 March**-30 June (R2 earliest full bloom,
orchestrator call: kill temperatures are full-bloom values, so the window starts at full bloom, not first bloom).

**Plum in the north stays mostly N on frost.** Town check (ERA5-Land cache, cell value moved to the town elevation,
no cold-air pooling; script in the worker's scratchpad, not in the repo), share of years with Tmin <= -2.2 C:

| Town (m) | start 26 Mar (v1 B1) | **30 Mar (this config)** | 9 Apr | 18 Apr |
|---|---|---|---|---|
| Podgorica (45) | 0.00 | 0.00 | 0.00 | 0.00 |
| Danilovgrad (50) | 0.13 | 0.07 | 0.03 | 0.00 |
| Cetinje (670) | 0.13 | 0.10 | 0.00 | 0.00 |
| Nikšić (640) | 0.63 | 0.50 | 0.40 | 0.13 |
| Bijelo Polje (560) | 0.67 | 0.53 | 0.33 | 0.13 |
| Berane (680) | 0.77 | 0.67 | 0.43 | 0.17 |
| Pljevlja (770) | 0.63 | 0.43 | 0.37 | 0.13 |
| Andrijevica (780) | 0.70 | 0.57 | 0.37 | 0.13 |
| Plav (920) | 0.70 | 0.60 | 0.37 | 0.17 |
| Rožaje (1010) | 0.67 | 0.50 | 0.33 | 0.13 |
| Kolašin (950) | 0.80 | 0.70 | 0.43 | 0.17 |

With 30 March every northern town is above 0.40 (N on frost; rating 40 down to 20). Pooling in the build raises the
shares further. A window from the middle of the R2 full-bloom span (about 9 April) would put most of the north in S2,
from the last full bloom (18 April) in S1. The R2 trees are autochthonous cultivars at 601-1180 m; commercial
Čačanska and Stanley at Kostenica (R3) have no bloom date. Not changed here: owner / orchestrator decision.

### 5.3 kruska

| Criterion | ideal | s1 | s2 | s3 | n | Source | Mark |
|---|---|---|---|---|---|---|---|
| frost | as 4.1 | | | | | 4.1 | O |
| elevation | 230-410 | 140-500 | -10-800 | -10-800 | -10-1300 | R1 Table 2: delimično 63/35/88-140, povoljno 140-500, delimično 500-800, nepovoljno > 800; C1-C3, C6 | O (140, 500, 800), procjena |
| slope, rock, leptosol | 4.2-4.4 | | | | | | |
| ph | 6.0-6.5 | 5.0-7.0 | 4.5-7.9 | 4.0-8.0 | 3.0-8.5 | low side R11 (C5); high side R12: healthy trees at 7.5-7.9 (seedling rootstock) = S2, chlorosis from 8.0 = N (me-fruit rec. 12), chlorosis range ends 8.5 = 0 | O (6.0, 6.5, 5.0, 7.0, 7.9, 8.0, 8.5), procjena (4.5, 4.0, 3.0) |

Frost block: -2.2 C (R9 Bartlett full bloom 10 %), window 15 April-30 June kept from v1 (procjena; autochthonous
late pears flower from 26 April, varieties.json, a cultivar fact, not the crop).

### 5.4 dunja

| Criterion | ideal | s1 | s2 | s3 | n | Source | Mark |
|---|---|---|---|---|---|---|---|
| frost | as 4.1 | | | | | 4.1 | O |
| elevation | -10-375 | -10-500 | -10-700 | -10-700 | -10-1200 | R1 Table 3: povoljno from the lowest point to 500, delimično 500-700, nepovoljno > 700 | O (500, 700), procjena (ideal, 1200) |
| slope, rock, leptosol | 4.2-4.4 | | | | | | |
| ph | 6.0-6.5 | 5.0-7.0 | 4.5-7.5 | 4.0-8.0 | 3.0-9.0 | R11 (C5). R12 notes chlorosis of pears on quince rootstock already at 0.5-4 % active lime; no pH number for quince itself, so no stricter upper edge | O (ideal, s1), procjena |

Frost block: -2.2 C (no quince value; apple and pear R9 analogue, procjena), window **15 May**-30 June (R10: bloom
"typically in mid-May", secondary citation, S). Town shares are 0.00 everywhere checked (table 5.2 script), so frost
rarely limits quince.

### 5.5 breskva

| Criterion | ideal | s1 | s2 | s3 | n | Source | Mark |
|---|---|---|---|---|---|---|---|
| frost | as 4.1 | | | | | 4.1 | O |
| elevation | -10-337.5 | -10-450 | -10-625 | -10-625 | -10-1125 | R1 Table 8 (page image), warm districts: Južnobački povoljno 140-450, delimično 450-540; Južnobanatski povoljno 180-450, delimično 450-625 (both district maxima, no nepovoljno above); hilly districts nepovoljno > 450; C1-C3, C6 (low end open, me-fruit rec. 5) | O (450, 625), procjena (open low end, ideal, 1125) |
| slope, rock, leptosol | 4.2-4.4 | | | | | | |
| ph | 6.0-6.5 | 5.0-7.5 | 4.5-8.0 | 4.0-8.5 | 3.0-9.5 | ideal R11; s1 low R11 5.0, s1 high UF/IFAS "productive between pH levels of 6.0 to 7.5" (VJ uf_ph); further classes C5 steps | O (ideal, 5.0, 7.5), procjena |

Frost block: -2.8 C (R9 full bloom 10 %, 27 F), window **11 March**-30 June (R4: full bloom 11-19 March at
Plantaže). The brief also listed "peach window from 1 March" (first-bloom based, spec 6.3); the full-bloom rule wins
(orchestrator call). Town shares at -2.8 C: Podgorica 0.13 (11 Mar) vs 0.20 (1 Mar), Danilovgrad 0.33 vs 0.47,
Cetinje 0.20 vs 0.33, north 0.83-0.97.

### 5.6 tresnja

| Criterion | ideal | s1 | s2 | s3 | n | Source | Mark |
|---|---|---|---|---|---|---|---|
| frost | as 4.1 | | | | | 4.1 | O |
| elevation | 260-420 | 180-500 | -10-800 | -10-800 | -10-1300 | R1 Table 5: nepovoljno 63/35/88-130, delimično 130-180, povoljno 180-500, delimično 500-800, nepovoljno > 800; low nepovoljno softened to S2 (C6) | O (180, 500, 800), procjena (low side, ideal, 1300) |
| slope, rock, leptosol | 4.2-4.4 | | | | | | |
| ph | 5.5-6.5 | 5.2-6.7 | 4.8-6.8 | 4.5-7.0 | 3.5-7.5 | ECOCROP 8965 optimal 5.5-6.5, absolute 4.5-7 (VJ); C4 | O (ideal, s3), procjena (s1, s2, n) |

Frost block: -2.2 C (R9 first and full bloom 10 %), window 15 April-30 June kept from v1 (procjena, no Montenegrin
cherry bloom date). ECOCROP's absolute pH maximum 7.0 means SoilGrids cells above 7.0 (about the top 5 %) rate below
40 for cherry; no regional pH source for cherry was found.

### 5.7 kajsija

| Criterion | ideal | s1 | s2 | s3 | n | Source | Mark |
|---|---|---|---|---|---|---|---|
| frost | as 4.1 | | | | | 4.1 | O |
| elevation | -10-337.5 | -10-450 | -10-625 | -10-625 | -10-1125 | R1 Table 9 (page image), warm districts: Južnobački povoljno 170-450, delimično 450-540; Južnobanatski povoljno 200-450, delimično 450-625; hilly districts nepovoljno > 450; C1-C3, C6 | O (450, 625), procjena (open low end, ideal, 1125) |
| slope, rock, leptosol | 4.2-4.4 | | | | | | |
| ph | 6.5-7.0 | 6.0-7.3 | 5.5-7.7 | 5.0-8.0 | 3.5-9.0 | ECOCROP 2398 optimal 6.5-7, absolute 5-8 (VJ); C4 | O (ideal, s3), procjena |

Frost block: -2.8 C (R9 full bloom 10 %, 27 F; -5.6 C is the 90 % value and is not used), window **11 March**-30
June: no Montenegrin apricot bloom date; apricot taken to reach full bloom no later than peach at Plantaže (me-fruit
rec. 2; Belgrade full bloom about 25 March, S, is further north), procjena. Town shares equal breskva's.

### 5.8 orah

| Criterion | ideal | s1 | s2 | s3 | n | Source | Mark |
|---|---|---|---|---|---|---|---|
| frost | as 4.1 | | | | | 4.1 | O |
| elevation | 225-375 | 150-450 | -10-650 | -10-650 | -10-1150 | R1 Table 12: delimično 63/35/88-150, povoljno 150-450, delimično 450-650, nepovoljno > 650; C1-C3, C6 | O (150, 450, 650), procjena |
| slope, rock, leptosol | 4.2-4.4 | | | | | | |
| ph | 5.5-6.5 | 5.2-7.1 | 4.8-7.7 | 4.5-8.3 | 3.5-10.1 | ECOCROP 2315 optimal 5.5-6.5, absolute 4.5-8.3 (VJ); C4 | O (ideal, s3), procjena |

Frost block: **-2.0 C**, procjena (orchestrator call; me-fruit rec. 3: a -2 C threshold is a sensible 10 % damage
value for all nine crops; ECOCROP only says open buds, flowers and leaves will not tolerate frost; no walnut 10 %
value found). Window 15 April-30 June kept from v1 (Jaćimović 2020, S: April frosts hurt early genotypes; late
leafing BP42 / BP44 leaf 5-6 May). Town shares: north 0.20-0.33 (S2), Nikšić 0.30.

Known conflict: walnut populations in Berane (680 m), Andrijevica (780) and Pljevlja (770) sit in R1's nepovoljno
band (> 650 m) or near it. These are old seedling trees, not orchards (me-fruit table 3); not widened (spec 10.4).

### 5.9 lijeska

| Criterion | ideal | s1 | s2 | s3 | n | Source | Mark |
|---|---|---|---|---|---|---|---|
| elevation | -10-525 | -10-700 | -10-1000 | -10-1000 | -10-1500 | R1 Table 11: povoljno from the lowest point to 700, delimično 700-1000, nepovoljno > 1000 | O (700, 1000), procjena (ideal, 1500) |
| slope, rock, leptosol | 4.2-4.4 | | | | | | |
| ph | 6.0-6.5 | 5.8-6.8 | 5.7-7.2 | 5.5-7.5 | 5.0-8.5 | ECOCROP 2246 optimal 6-6.5, absolute 5.5-7.5 (VJ); C4 (the BC guide's 6-7, VJ, lies inside s2) | O (ideal, s3), procjena |

No climate criterion: no frost block (4.1), no sourced warmth or rain limit that acts in Montenegro (Croatian AHP rain
classes top out at > 950 mm, R8, and every Montenegrin cell is wetter; ECOCROP's 600-1400 mm absolute range would
wrongly exclude most of the country). Summer water, the real limit (Belgrade study, 2026-11-19 note), has no layer.
Elevation (R1) is the only climate proxy. SoilGrids cells under pH 5.8 (acid brown soils of the north) rate 40-85.

### 5.10 Latitude shift of the R1 elevation bands (owner decision 2026-12-06)

The per-crop elevation rows above are R1 as read, **before** this shift; crops.json carries the shifted values.
R1's bands come from Serbian districts about 1.5 to 2.4 degrees north of Montenegro's fruit land. Hopkins'
bioclimatic law equates 1 degree of latitude with about 400 ft, about 120 m, of elevation (Hopkins 1918/1920 as quoted
in Richardson et al. 2019, *Applications in Plant Sciences*, doi:10.1002/aps3.1228). The owner chose to move the R1
bands up by that amount.

Shift = (mean centroid latitude of the districts a crop's bands came from - 42.8 N, the middle of Montenegro's fruit
land) x 120 m, rounded to 10 m. District centroids: geoBoundaries gbOpen SRB ADM1 (25 districts, OpenStreetMap /
Wambacher, 2017), simplified polygons, centroid computed in EPSG:3035 and read back in degrees (file
`C:\geosavjet-data\raw\boundaries\srb-adm1\srb_adm1.geojson`).

| District group (C1) | Districts, centroid latitude | Mean | Shift |
|---|---|---|---|
| hilly (jabuka, sljiva, kruska, dunja, tresnja, orah, lijeska) | Mačvanski 44.559, Kolubarski 44.311, Pomoravski 43.988 N | 44.286 N | (44.286 - 42.8) x 120 = 178 -> **+180 m** |
| warm (breskva, kajsija) | Južnobački 45.399, Južnobanatski 45.006 N | 45.203 N | (45.203 - 42.8) x 120 = 288 -> **+290 m** |

dunja and lijeska have a single R1 band set with no district values; the C1 hilly districts are used for them.
Every edge moves except the open low edges (-10 m stay). Ideal and n edges move with the band (C2 and C3 are read off
the shifted band). Every elevation block is now procjena, with source "R1 bands shifted up <x> m for latitude (Hopkins
1 deg = ~120 m; owner decision 2026-12-06)" in front of the R1 citation; the unshifted edges are in each block's note.

| Crop | R1 districts | Shift (m) | ideal | s1 | s2 | s3 | n |
|---|---|---|---|---|---|---|---|
| jabuka | hilly | +180 | 200-400 -> 380-580 | 100-500 -> 280-680 | -10-800 -> -10-980 | -10-800 -> -10-980 | -10-1300 -> -10-1480 |
| sljiva | hilly | +180 | 200-400 -> 380-580 | 100-500 -> 280-680 | -10-1292 -> -10-1472 | -10-1292 -> -10-1472 | -10-1792 -> -10-1972 |
| kruska | hilly | +180 | 230-410 -> 410-590 | 140-500 -> 320-680 | -10-800 -> -10-980 | -10-800 -> -10-980 | -10-1300 -> -10-1480 |
| dunja | hilly | +180 | -10-375 -> -10-555 | -10-500 -> -10-680 | -10-700 -> -10-880 | -10-700 -> -10-880 | -10-1200 -> -10-1380 |
| tresnja | hilly | +180 | 260-420 -> 440-600 | 180-500 -> 360-680 | -10-800 -> -10-980 | -10-800 -> -10-980 | -10-1300 -> -10-1480 |
| orah | hilly | +180 | 225-375 -> 405-555 | 150-450 -> 330-630 | -10-650 -> -10-830 | -10-650 -> -10-830 | -10-1150 -> -10-1330 |
| lijeska | hilly | +180 | -10-525 -> -10-705 | -10-700 -> -10-880 | -10-1000 -> -10-1180 | -10-1000 -> -10-1180 | -10-1500 -> -10-1680 |
| breskva | warm | +290 | -10-337.5 -> -10-627.5 | -10-450 -> -10-740 | -10-625 -> -10-915 | -10-625 -> -10-915 | -10-1125 -> -10-1415 |
| kajsija | warm | +290 | -10-337.5 -> -10-627.5 | -10-450 -> -10-740 | -10-625 -> -10-915 | -10-625 -> -10-915 | -10-1125 -> -10-1415 |

Effects to expect: the low S1 edges of jabuka, sljiva, kruska, tresnja and orah move from 100-180 m to 280-360 m, so
valley floors between those heights drop from S1 to S2 on elevation (the C6 cold-air reason; frost already counts
it). Two edges are district tops, not climate borders: sljiva 1292 (Pomoravski maximum, R1 never says nepovoljno) and
breskva / kajsija 625 (Južnobanatski maximum); they were shifted too, as the brief asked.

## 6. Left out, and why

| Criterion | Why not used for these crops |
|---|---|
| warmth, gdd | no Balkan class limits; see section 2 |
| chill | sourced cultivar requirements (VJ: apple 50-55, pear 43.9-49.2, cherry 30-70, apricot 52-72, walnut 38-72, peach 8-75 CP) give only the S1 edge; every edge below would be invented, and chill p10 is 47-81 CP at all checked towns (2026-11-25 note), so it would barely act. High-chill apricot and cherry cultivars on the coast are a gap |
| cold, abs_min | no regional class limits; walnut dormant -25 to -28 C and apricot dormant buds -33 C do not bind in Montenegro (coldest town mean yearly minimum -20 C, Pljevlja); peach winter-bud LT50 -20 to -25 C is S only, and frost + elevation already exclude the north for peach |
| aspect | only the popular source R16 (weak); no class limits |
| precip, precip_season, humidity | no regional class limits for these crops |

## 7. Kako znamo (texts copied into crops.json)

- jabuka: "Visine i godine sa mrazom u cvjetanju uzeli smo iz zvanične rejonizacije voćarstva Srbije, jer za Crnu Goru takva studija ne postoji. Temperaturu na kojoj cvijet strada daju američke tablice za voćnjake, a nagib i kiselost zemlje hrvatske smjernice za voćnjake. Ne vidimo grad, stvarnu dubinu zemlje na vašoj njivi ni sortu i podlogu koju ćete saditi."
- sljiva: "Visine i godine sa mrazom u cvjetanju uzeli smo iz zvanične rejonizacije voćarstva Srbije, a početak cvjetanja iz mjerenja domaćih sorti šljive na sjeveru Crne Gore. Nagib i kiselost zemlje daju hrvatske smjernice za voćnjake. Kasnije sorte cvjetaju i do dvije sedmice poslije, pa mraz njih rjeđe pogađa nego što karta pokazuje."
- kruska: "Visine i godine sa mrazom u cvjetanju uzeli smo iz zvanične rejonizacije voćarstva Srbije, a granicu za krečnu zemlju iz hrvatskog istraživanja žutila kruške. Temperaturu na kojoj cvijet strada daju američke tablice za voćnjake. Ne vidimo koliko aktivnog kreča ima vaša zemlja ni na kojoj je podlozi sadnica."
- dunja: "Visine smo uzeli iz zvanične rejonizacije voćarstva Srbije, a dunja cvjeta tek sredinom maja, pa je kasni mraz rijetko pogađa. Za dunju nismo našli domaći izvor, pa temperaturu na kojoj cvijet strada uzimamo od jabuke i kruške. Ne vidimo koliko kreča ima vaša zemlja, a dunja ga slabo podnosi."
- breskva: "Breskva je u Podgorici u punom cvjetu od 11. do 19. marta, to je izmjereno u zasadima Plantaža, pa mraz brojimo od tada. Visine smo uzeli iz zvanične rejonizacije voćarstva Srbije, za njene toplije krajeve. Ne vidimo male mrazne uvale na vašem imanju ni vodu za navodnjavanje."
- tresnja: "Visine i godine sa mrazom u cvjetanju uzeli smo iz zvanične rejonizacije voćarstva Srbije, a kiselost zemlje iz FAO pregleda za trešnju. Datum cvjetanja trešnje u Crnoj Gori nije izmjeren, pa mraz brojimo od 15. aprila. Ne vidimo grad, sortu ni podlogu koju ćete saditi."
- kajsija: "Visine smo uzeli iz zvanične rejonizacije voćarstva Srbije, za njene toplije krajeve, a kiselost zemlje iz FAO pregleda za kajsiju. Kajsija cvjeta rano, otprilike kad i breskva, pa mraz brojimo od 11. marta, a datum za Crnu Goru nije izmjeren. Ne vidimo male mrazne uvale na vašem imanju."
- orah: "Visine i godine sa mrazom uzeli smo iz zvanične rejonizacije voćarstva Srbije, a kiselost zemlje iz FAO pregleda za orah. Mladi listovi i cvjetovi oraha stradaju na oko -2 °C; tu granicu još provjeravamo. Stari orasi rastu i više nego što karta pokazuje, ali karta govori o novom zasadu."
- lijeska: "Visine smo uzeli iz zvanične rejonizacije voćarstva Srbije, a kiselost zemlje iz FAO pregleda za lijesku. Lijeska cvjeta zimi, a domaće sorte podnose i jake mrazove u cvjetanju, pa mraz ovdje ne računamo. Ne vidimo koliko vode lijeska dobija ljeti, a to joj je najvažnije."

## 8. Every procjena value (for the agronomist)

1. Frost ideal 0-0.10 and outer 0 at 1.0 (all crops with frost).
2. Frost windows: jabuka, kruska, tresnja, orah start 15 April (no Montenegrin bloom date); kajsija 11 March (taken
   from peach); dunja 15 May is S; window end 30 June for all (no source).
3. Frost thresholds: dunja -2.2 C (apple/pear analogue), orah -2.0 C (generic); sljiva -2.2 C is S.
4. Elevation: every ideal range (C2), every outer 0 point (C3: N border + 500 m), the S2 low side extended to sea
   level (jabuka, kruska, sljiva, orah), cherry's low nepovoljno softened to S2, open low end for breskva and kajsija,
   use of the warm districts for breskva and kajsija, the median-district choice, and the latitude shift of every
   bounded edge (+180 m hilly, +290 m warm; owner decision 2026-12-06, 5.10).
5. Slope: the owner's rule (2026-12-06): 100 to 15 deg, 0 at 30 deg, linear in between (s1 17.25, s2 21, s3 24).
   Sources said 4.6 / 8.5 / 16.7 / 24.2 (4.2).
6. Rock: the CORINE class map (332 = 0, 333 = 40).
7. Leptosol: all five edges (soft rating: 85 at a share of 0.8, 60 at 1.0).
8. pH: s2, s3, n of jabuka, sljiva, dunja, breskva (C5 steps); low-side s2-n of kruska; s1, s2, n of tresnja,
   kajsija, orah, lijeska (C4 thirds).
