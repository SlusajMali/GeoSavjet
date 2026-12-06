# Class limits c2: winter chill, summer heat, plum frost floor, apricot frost

Date: 2026-12-06. Task c2-criteria (orchestrator). Crops: jabuka, kruska, sljiva, dunja, breskva, tresnja, kajsija,
orah, lijeska. Status: privremene granice, čeka potvrdu agronoma.

Marks as in docs/research/2026-12-06-limits-fruit.md: **O** read in the original, **S** seen in a summary or
secondary citation, **procjena** our reading. The block mark is the weakest of its s1, s2 and s3 edges; a number moved
onto a different metric, or placed in a class by our reading, is procjena. Downloads and extracted text:
`C:\geosavjet-data\raw\research\c2-heat-chill\`.

## 0. A bug found first: the chill layer was wrong since 7e8b5d5

`agroclimate.build` reused the name `shift` inside the per-crop frost loop for the bloom-window shift in **days**. The
chill indices further down in the same level loop then used `winters + shift`, so each winter was moved by that many
**degrees** (the last crop in the loop, orah: ref 580 m, 2.2 days per 100 m). Low places got winters that were up to
about 13 C too cold, high places too warm.

Effect on `chill_portions_p10` (ERA5 cell, level nearest the town):

| Town | before b1 (correct) | file of 6 Dec 09:34 (bug) |
|---|---|---|
| Bar, level -250 m | 69.6 CP | 3.4 CP |
| Podgorica, level 0 m | 75.7 CP | 22.4 CP |

Fixed (the day count has its own name); regression test `test_chill_does_not_move_with_the_frost_window_shift`.
`gdd10` and `heat_days` were computed before the frost loop and were not affected. Every build since 7e8b5d5 (b1b,
b1c, b7b, the v2 build in web/public/data/suitability-v2) carries the wrong `chill_cp_p10` popup value; the shipped v1
grids were built before it. The ERA5 file was rebuilt in this task (backup
`C:\geosavjet-data\derived\era5-before-c2\era5_agroclimate.tif`).

With the correct layer the whole country, the coast included, gets about 55-80 CP in 9 winters of 10. So **winter
chill in Chill Portions does not remove coastal apple**; summer heat does (section 2).

## 1. Winter chill

### 1.1 Layers

- `chill` = `chill_portions_p10`: Dynamic model (Fishman et al. 1987, chillR constants), 1 November to 28 February,
  10th percentile of 1991-2020 winters. This is Luedeling's "safe winter chill" definition, so cultivar needs given
  in Chill Portions compare directly (the season end differs slightly: requirements are counted to endodormancy
  release, usually in January or February).
- `chill_hours` (new criterion id) = `chill_hours_p10`: hours between 0 and 7.2 C over the same season, 10th
  percentile. Already in the ERA5 file, now loaded (`layers.ERA5_LEVELLED`). Used only where the source counts
  hours.

### 1.2 Conventions (procjena, stated once)

**H1, a need range [lo, hi] of commercial cultivars** (the source gives no classes): ideal from `hi` (every listed
cultivar gets its chill in 9 winters of 10), s1 (85) at the middle of the range, s2 (60) at `lo` (only the
lowest-chill cultivar still does), s3 (40) at 0.75 x lo, n (0) at 0.5 x lo. Open on the high side (99999): more chill
does no harm. The s3 and n points are ours: below the lowest need bloom becomes poor and uneven, but how fast is not
sourced.

**A source class table** (S1 / S2 / S3 / N limits) is used as given; ideal = the S1 edge (the source has no inner
band); n = one S3 width below the S3/N edge (ours, as C3).

### 1.3 Limits

| Crop | Layer | Need or classes | Source | ideal / s1 / s2 / s3 / n | Mark |
|---|---|---|---|---|---|
| jabuka | CP | 50-55 | Golden Delicious 50, Gala 50-55 (Butcaru et al. 2023 review; UC list also 50), S | 55 / 52.5 / 50 / 37.5 / 25 | procjena (H1) |
| kruska | CP | 43.9-49.2 | Fadón et al. 2023, Agronomy 13(2):518, 16 traditional pears, Zaragoza (abstract), S | 49.2 / 46.6 / 43.9 / 32.9 / 22 | procjena (H1) |
| sljiva | CP | 55-60 | UC Davis list via The Almond Doctor 2015: prune 'Improved French' 55-60, an estimate in the source, S | 60 / 57.5 / 55 / 41.3 / 27.5 | procjena (H1) |
| breskva | CP | 8-75 | UC list: Peaches 8-75, S | 75 / 41.5 / 8 / 6 / 4 | procjena (H1) |
| tresnja | CP | 30-70 | UC list: Cherry 30-70, S | 70 / 50 / 30 / 22.5 / 15 | procjena (H1) |
| kajsija | CP | 52-72 | Hernández et al. 2023, Plants 12(17):3025: 13 cultivars, Caspe: "ranged between 52 CP and 72 CP", O | 72 / 62 / 52 / 39 / 26 | procjena (H1) |
| dunja | hours | 100-450 h | FAO ECOCROP 5117: "100 to 450 hours below 7°C in order to flower", O | 450 / 275 / 100 / 75 / 50 | procjena (H1, and hours below 7 C against our 0-7.2 C) |
| orah | hours | S1 >= 1100, S2 900-1100, S3 600-900, N < 600 | Vahdati et al. 2019, PLoS ONE 14(6):e0218725, Table 1, O | 1100 / 1100 / 900 / 600 / 300 | procjena (Iranian season unstated; our season and 10th percentile) |
| lijeska | hours | S1 >= 680, S2 600-680, S3 500-600, N < 500 | Di Lena, Curci, Vergni, Farinelli 2022, Horticulturae 8(7):580, Tonda di Giffoni (abstract and search summary; MDPI refused the full text), S | 680 / 680 / 600 / 500 / 400 | procjena (their hour definition not read) |

The same CP needs drive the per-variety popup check (web/src/explain/varieties.ts, varieties.json), so the map and the
popup agree. Walnut has a UC range too (38-72 CP); the Vahdati class table was preferred because it is a four-class
table read in the original.

## 2. Summer heat

### 2.1 Sources found

- **Apple: Krpina I. et al. 2004, *Voćarstvo* (Nakladni zavod Globus, Zagreb)**, quoted in Gluhić D., Dotlić D.
  2007, *Glasnik zaštite bilja* 5/2007: 43-56 (`hrcak_241828.txt` lines 66-86): "srednja godišnja temperatura zraka
  od 8-12°C, prosječna temperatura zraka u vegetaciji 14,5-19,5°C ... Podnosi apsolutne maksimalne temperature do
  35°C." S (the textbook itself not read).
- **Pear**, same page: "Kruška je kultura, koja je u odnosu na jabuku, zahtjevnija prema klimatskim uvjetima" (S). No
  number of its own.
- **Plum**, same page: Požegača reaches its quality "Ako su srednje temprerature zraka u lipnju, srpnju i kolovozu u
  rangu od 18-20°C" (S).
- Searched, nothing usable for a hot-side limit: FAO ECOCROP growing-period temperatures (O) never bind in Montenegro
  (apple optimal 14-27, cherry 18-28, apricot 14-35, hazel 10-24, quince 10-30; our April-October means are at most
  about 22 C); Vahdati et al. 2019 rate walnut best at a growing-season mean of 20-28 C, so heat is not a walnut limit
  here (their "max. temperature" row, < 30 C highly suitable, needs a Tmax layer we do not have); no Balkan heat value
  for quince, cherry, apricot or hazel was found (Croatian and Serbian theses and Hrčak, 2026-12-06).

### 2.2 Convention H2 (procjena)

The source range is the S1 band (as C1); ideal = the band shrunk by a quarter (C2). Only the hot side is rated: the
cold side is already carried by the R1 elevation bands and the frost share, and rating both would count cold twice.
Beyond the S1 edge: s2 (60) +1 C, s3 (40) +2 C, which is about 300 m at 6.5 C per 1000 m, the width of R1's
delimično band; n (0) = s3 + 3.25 C, the C3 rule "N border + 500 m" turned into degrees.

### 2.3 Limits

| Crop | Layer | ideal / s1 / s2 / s3 / n (upper edges, C) | Mark |
|---|---|---|---|
| jabuka | `warmth` = CHELSA April-October mean | 18.25 / 19.5 / 20.5 / 21.5 / 24.75 | procjena (the source does not name the months of "vegetacija"; class edges H2) |
| kruska | `warmth` | as jabuka | procjena (analogy: pear is the more demanding of the two) |
| sljiva | `summer` = CHELSA June-August mean (new layer `tmean_summer`, lapse-shifted like the other CHELSA temperatures) | 19.5 / 20 / 21 / 22 / 25.25 | procjena (a quality range of Požegača read as the S1 band; edges H2) |

Town values (CHELSA, lapse-shifted to the town's DEM height):

| Town | m | April-October | June-August |
|---|---|---|---|
| Ulcinj | 113 | 20.2 | 23.6 |
| Bar | 4 | 21.3 | 24.9 |
| Podgorica | 46 | 21.3 | 25.2 |
| Cetinje | 658 | 17.2 | 21.0 |
| Nikšić | 627 | 16.8 | 20.7 |
| Bijelo Polje | 577 | 16.4 | 20.1 |
| Berane | 676 | 16.0 | 19.7 |
| Pljevlja | 779 | 15.1 | 18.7 |

So apple and pear rate about 43 (S3) at Bar and Podgorica, 67 (S2) at Ulcinj and 100 at Cetinje and in the north.
Plum rates about 83 at Bijelo Polje, 67 at Nikšić, 60 at Cetinje and 0 in the coastal and Zeta lowlands. **The plum
lowland result rests on one quality statement for one cultivar; the owner should look at it** (section 5).

Not added: a hot-side limit for dunja, tresnja, kajsija, orah and lijeska (no source, 2.1). Their lowland land changes
only through chill and, for kajsija, the new frost window.

## 3. Plum frost floor (owner decision 2026-12-06)

"Frost alone can't make it N." `criteria.frost.floor = 40` for sljiva: the frost rating never falls below 40, the
S3/N edge, so a cell with a frost share far past the N edge rates 40, not 0, and frost alone gives S3 at worst. A
generic `floor` key (0 < floor < 85) in any criterion block, checked by the loader and applied in `scoring.rate`. The
land index can still fall below 25 (N) when frost meets other limits in the same cell (the square-root index
multiplies them); that is the owner's wording ("alone").

Other crops with the same frost rule, candidates for the same floor (no source found that the logic applies; owner
call): jabuka, kruska, dunja, tresnja, orah (Keserović classes, -2.0 to -2.2 C), breskva and kajsija (-2.8 C, a
coastal crop where frost is the main real risk), vinova_loza (Ferguson LT50).

## 4. Apricot frost block

Kill temperature: Penn State, Orchard frost (after WSU EB0419), **apricot** row, full bloom, 10 % kill 27 F =
**-2.8 C**, O (it equals the peach value, so the threshold does not change; the source now names the apricot row).

Window: **4 March** to 30 June at the Plantaže reference (42 m), moved 2.2 days per 100 m like every crop. 4 March =
Plantaže peach full bloom 11 March minus 7 days, the apricot-to-peach gap at one site, Radmilovac (Belgrade):
- apricot full bloom 25 March, mean of 50 cultivars 2009-2016 (Milatović et al. 2020, O);
- peach: "The average flowering time of these cultivars was the end of March and the first week of April" (40
  cultivars, 2003-2005, Milatović, Nikolić, Đurović 2010, Hort. Sci. 37(3): 79-87, O; `milatovic_peach_2010.txt`
  lines 270-284), read as about 1 April.
Different years and our midpoint: window mark procjena. The Belgrade apricot date moved by elevation and the Hopkins
latitude rule alone would bloom after Podgorica peach, which is wrong (bloom-dates note, section 7).

## 5. Fig, pomegranate, mandarin: elevation

No source gives an elevation limit for fig, pomegranate or Satsuma (limits-coast sections 3-5; searched again
2026-12-06 in Croatian and Herzegovinian sources: only olive limits near 400 m and the Dobra Voda bloom delay). So no
elevation criterion was added. Cetinje in the b7b build: fig S1 875 ha (median 333 m, 194 ha above 500 m, highest
766 m), pomegranate S1 1 317 ha (median 585 m, 735 ha above 500 m, highest 1 016 m). Pomegranate S1 at 1 000 m in Old
Montenegro means the winter-cold layer (`abs_min`, mean yearly minimum, ERA5 shifted by the CHELSA difference) is too
mild there for a karst polje with cold-air lakes; that is a data question for the owner, not a missing elevation
source.

## 6. Every procjena value (for the agronomist)

1. Chill H1 edges for every CP crop and quince (s1 middle, s3 0.75 lo, n 0.5 lo).
2. Chill hours: n 300 (orah) and 400 (lijeska); the hour definitions and seasons of Vahdati and Di Lena.
3. Heat H2 edges (+1, +2, +5.25 C) for jabuka, kruska, sljiva; the months of Krpina's "vegetacija"; pear by apple
   analogy; the Požegača quality range used as the plum S1 band.
4. Plum frost floor 40 (owner decision, not a source).
5. Apricot window 4 March (gap read from two Radmilovac papers of different years).
