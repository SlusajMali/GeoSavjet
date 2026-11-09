# Round 7: method proposal (Poslovna lokacija redesign + validation for every tool)

Status: proposal, waiting for Vasilije's approval. Nothing in the code has changed.
Written 2026-11-09 after the owner's and the professor's feedback.

How to read this: every tool has the same five parts (what it does now, what is wrong, what it
should do, which data, what the user reads). Formulas are there for the defence; the plain-words
line above each formula is what you say out loud. Section 6 is the validation plan with the real
numbers we already have and the ones we can produce. Section 7 is the short list of decisions.

---

## 0. The feedback in one paragraph, and the answer in one paragraph

Feedback. (a) "Demand = people nearby minus competitors" treats a pharmacy, a café and a
delivery base as the same thing, so it can put a truck depot in an old town and a shop on a
hexagon that is mostly sea; and "where do you know the population from?". (b) The professor:
a tool that only says "approximately" is weak decision support; give exact, convincing results
from calculation and only ask the user to double-check small details.

Answer. Every tool becomes a three-stage, published method: (1) hard rules that remove places
that physically or legally cannot work, (2) a measured, type-specific number that means
something on its own (residents who would choose you, kWh per year, hectares of land inside the
crop's climate range), (3) a validation figure that says how often the method agrees with
reality in Montenegro (existing vineyards, existing pharmacies, PVGIS, lab data). The UI then
states results firmly ("izračunato", with the check score next to it) and limits the caveats to
the few things a satellite or a map cannot see (ownership, soil, rent, who exactly is your
competitor).

The honesty labels from CLAUDE.md stay (stvarni podaci / procjena / demo). They describe the
INPUTS. The professor's point is about the OUTPUT: it is a calculation, so we say it like one.

---

## 1. Poslovna lokacija (business location)

### 1.1 What it does now (read from the code)

Files: `data-prep/config/business_types.json`, `data-prep/scripts/09_build_location_features.py`,
`web/src/analysis/location.ts`.

- Business types in the config: `kafic`, `restoran`, `apoteka`, `market`, `dostavna_baza`, `skola`
  (all six from CLAUDE.md exist).
- Grid: H3 resolution 8 (country) and 9 (per opština). Each cell holds: WorldPop 2020 constrained
  population, counts of 13 OSM place categories, km of main road (motorway to secondary).
- For each cell: demand = sum over a straight-line ring (radius 500 m to 4 km by type) of
  (residents x `pop` + mapped places x "people-equivalents"), with a linear distance fade.
  Competition = the same sum over same-type places. Delivery base gets up to +50 % demand from
  main-road length in the cell.
- Score = 100 x (demand / best demand in the opština - lambda x competition / worst competition in
  the opština), clipped to 0..100. Top 3 cells at least two rings apart.
- Confidence is "niska" or "srednja" from mapped places per 1000 residents.

### 1.2 What is wrong (the owner is right)

1. **No hard rules.** Any cell with a resident or a mapped place is a candidate. Nothing checks
   water, forest, slope, buildings, road class, pedestrian zones. That is why a delivery base can
   land in Budva's or Kotor's old town (lots of shops nearby, a main road within the ring) and why a
   coastal hexagon that is 80 % sea can score high (its neighbours are dense).
2. **One formula for six different businesses.** A pharmacy lives on residents and doctors, a café
   on footfall and visitors, a delivery base on truck access and the drive time to customers, a
   school on children and land. The current formula only changes weights.
3. **Competition is a subtraction.** Real customers split between shops by distance and
   attractiveness (Huff model). Subtracting a count does not tell you how many customers are left
   for you.
4. **Relative score.** Every opština always has a "100", even Šavnik. "Optimal" means only "best of
   this opština", which reads as a recommendation it is not.
5. **Schools treated as a market.** A school is a public service planned by coverage (children
   too far from an existing school), not by "competitors".
6. **Population source unexplained, and partly wrong in dense centres.** See 1.3.
7. **Weights are guesses** ("privremene tezine") with no method behind them.

### 1.3 Population: where it comes from, how good it is, how we fix it

**Source.** WorldPop 2020, 100 m, "constrained" version (file `mne_ppp_2020_constrained.tif`). It is
**a modelled estimate, not a count**: WorldPop takes the official census totals (for Montenegro the
2011 census, projected to 2020) and spreads them over 100 m pixels using satellite-detected building
footprints, roads, night lights and land cover. "Constrained" means people are placed only on pixels
where buildings were detected.

**Checked today against the 2023 census (MONSTAT, final results, release 133/2024, 15 Oct 2024,
623,633 residents).** Our 23-opština sum of WorldPop is 615,213, i.e. 98.6 % of the census total.
Per opština (WorldPop / census 2023):

| Opština | WorldPop 2020 | Census 2023 | Ratio |
|---|---|---|---|
| Podgorica (with Tuzi and Zeta, as in our boundary file) | 206,408 | 208,555 | 0.99 |
| Nikšić | 68,419 | 65,705 | 1.04 |
| Bar | 46,822 | 45,812 | 1.02 |
| Budva | 23,892 | 27,445 | 0.87 |
| Herceg Novi | 26,539 | 30,824 | 0.86 |
| Ulcinj | 16,851 | 20,507 | 0.82 |
| Berane | 30,032 | 24,645 | 1.22 |
| Danilovgrad | 22,760 | 18,617 | 1.22 |
| Petnjica | 924 | 4,957 | 0.19 |
| Gusinje | 6,422 | 3,933 | 1.63 |
| Plav | 6,025 | 9,050 | 0.67 |

Three findings to state openly:
- National total and the big opštine are within a few percent. The coast is 13 to 18 % low (fast
  growth since 2011, and seasonal/new apartment blocks).
- Petnjica (0.19), Gusinje (1.63) and Plav (0.67) are off because our geoBoundaries polygons do not
  match today's borders (Berane+Petnjica together: 1.05; Plav+Gusinje together: 0.96). Our boundary
  file has 23 units; MONSTAT reports 25 (Tuzi and Zeta are separate since 2018/2022).
- **Dense centres are underestimated.** WorldPop spreads people by number of buildings, not by
  floors. Within 500 m of central Podgorica it puts about 3,070 people; Nikšić centre about 2,450;
  Budva old town about 530. Ten-storey blocks hold far more. (The earlier "about 990" note was the
  unconstrained file, which spreads people even thinner.) This is a known WorldPop limitation.

**Fix (proposed, M effort):**
1. **Calibrate to the 2023 census per opština.** Multiply every cell by k = census_2023 / WorldPop_sum
   of that opština (merge Berane+Petnjica, Plav+Gusinje, and Podgorica+Tuzi+Zeta until we have
   current borders). After this the totals are exact census numbers; only the distribution inside
   the opština is modelled.
2. **Fix dense centres with building volume.** Re-spread each opština's census total in proportion
   to GHSL built-up VOLUME (GHS-BUILT-V, 100 m, free, EU JRC) instead of footprint count, or blend
   50/50 with WorldPop. Volume knows about tall buildings. Check: Podgorica centre should rise to a
   plausible several thousand per km2.
3. **Children for schools.** WorldPop also publishes 2020 age/sex rasters (5-year groups, 100 m,
   constrained). Use the 5-9 and 10-14 groups and calibrate them to census Table 4 (age by opština,
   same MONSTAT release; e.g. Bar 0-4: 2,457, 5-9: 2,942, 10-14: 2,967).
4. **Settlement (naselje) level:** MONSTAT announced settlement-level tables, but we did not find a
   published 2023 file by naselje (only opština level on monstat.org and data.gov.me). If it appears,
   calibrate per naselje instead; that is the strongest version.

**UI wording (Bosnian):**
- Label on the number: "Stanovnici u krugu: oko 2.400 (procjena: WorldPop 2020 raspoređen po zgradama,
  usklađen s popisom MONSTAT 2023 za opštinu)".
- Tooltip / "Odakle broj?": "Popis 2023. daje tačan broj stanovnika po opštini. Gdje unutar opštine
  ti ljudi žive, procjenjuje model WorldPop iz satelitskih snimaka zgrada. Zato je ukupan broj tačan,
  a broj u jednom krugu je procjena, najčešće unutar nekoliko desetina procenata."
- Never "stvarni podaci" on a cell population number.

### 1.4 New logic: one pipeline, six recipes

Same three stages for every type; what changes is the content of each stage.

**Stage A. Hard rules (masks).** A cell that fails any rule is removed and shown grey with the
reason in the popup ("Isključeno: više od pola šestougla je voda"). No score can bring it back.

**Stage B. Type-specific measured number.** Something with a unit: residents who would choose you,
children without a school within 2 km, customers reachable in 15 minutes of driving.

**Stage C. Benchmark, not opština maximum.** The number is compared with a Montenegrin benchmark
computed from real data (e.g. residents per existing pharmacy in Montenegro). The result says
"iznad / oko / ispod prosjeka postojećih apoteka u Crnoj Gori", and "nema dobrog mjesta u ovoj
opštini" becomes a possible, honest answer.

New per-cell features to precompute in Python (stage A and B inputs), all from data we already have
locally unless marked:
- land shares from ESA WorldCover (water, tree, built, grass/bare/crop) and mean slope from the
  Copernicus DEM (already in `terrain.tif`, `landcover.tif`);
- OSM building count and footprint area (239,278 buildings in the extract);
- OSM landuse shares: residential, commercial, retail, industrial (230 industrial areas);
- OSM road access: distance to nearest drivable road and to nearest trunk/primary/secondary;
- OSM "no-truck" signals: `highway=pedestrian` (395 ways, 89 areas), `living_street`, `steps`,
  old-town polygons (`historic=city_walls`/old town outlines, protected heritage zones), and the
  sparse `hgv`/`maxweight`/`maxheight` tags (only 112 ways, so they help but cannot be relied on);
- calibrated population and children (1.3);
- **road-network travel time** from each cell to its neighbours (Python, OSM drive network, see 1.6).

#### Recipe table

| Type | A. Hard rules (remove cell if...) | B. Measured number | Competition model | C. Benchmark |
|---|---|---|---|---|
| **Kafić** | land share < 50 %; no buildings; tree share > 60 % and no buildings; no drivable or pedestrian street within 50 m | Huff customers from residents + visitor flow (workplaces, students, lodging, attractions, transit, shops as footfall proxy) | Huff, beta about 2 (walk-in) | residents+visitors per existing café in the opština |
| **Restoran** | same as kafić | Huff customers, with lodging beds and attractions weighted higher (tourism) and a larger reach | Huff, beta about 1.5 | per existing restaurant, coast and inland separately |
| **Apoteka** | land < 50 %; no buildings; not inside residential/commercial/retail landuse or within 150 m of it; optional legal minimum distance (see below) | Huff customers from calibrated residents, plus a bonus for doctors/clinics/dom zdravlja within 300 m (prescriptions) | Huff, beta about 2 | residents per pharmacy in Montenegro (623,633 / number of pharmacies; OSM has at least 190 pharmacy points; ask the owner to confirm the official count from the Ministry or Farmaceutska komora) |
| **Market** | as apoteka; plus a drivable road (residential class or higher) within 50 m for deliveries | Huff customers from calibrated residents (daily shopping is very local) | Huff, beta about 2.5 | residents per supermarket/convenience store |
| **Dostavna baza** | land < 80 %; slope > 8 degrees; more than 300 m (by road) from trunk/primary/secondary; touches a pedestrian zone, living street, steps, old-town or heritage polygon; tree share > 50 %; preferred landuse industrial/commercial or open buildable land, residential-only cells removed | Customers (residents + shops + restaurants) reachable within 15 and 30 minutes of driving (network) | No Huff. Mild penalty for an existing courier depot within 2 km (shared market, not split customers) | reach of the existing courier/post depots in Montenegro |
| **Škola** | slope > 10 degrees; land < 80 %; less than about 1 ha of open, non-forest, buildable land in the cell and its ring (school plot + yard); no drivable road | Children 6-14 that would be within 2 km (walk) of this cell and are now further than 2 km from any existing primary school | No competition. Coverage model (maximal covering location problem) | share of children already covered; how many children the new school would add |

Notes:
- **Old towns and trucks:** Kotor, Budva, Bar (Stari Bar), Herceg Novi, Ulcinj old town polygons are
  removed for dostavna baza by the heritage/old-town rule and the pedestrian rule, not by a list of
  names, so the rule also works for places we did not think of. We list the removed cells in a
  check report.
- **Pharmacy distance rule.** We searched for a Montenegrin minimum distance between pharmacies and
  did not find one in the laws we could reach (Zakon o zdravstvenoj zaštiti, Službeni list CG 91/25).
  Neighbouring rules exist: Federation of BiH, at least 400 m by road and population quotas; Serbia,
  about 300 m in some drafts; Croatia, air distance plus insured-persons quotas. We do NOT invent a
  Montenegrin rule. Proposal: a config switch `min_distance_m` (default off), shown in the UI as
  "Crna Gora, koliko smo našli, nema propisanu minimalnu udaljenost između apoteka. Provjerite
  uslove kod Ministarstva zdravlja prije zakupa prostora." If the owner or the professor finds the
  rule, we turn it on as a hard rule.
- **Kindergartens** are split from schools (today the OSM category `school` mixes them).

### 1.5 The formulas (for the defence)

**Huff model (retail: kafić, restoran, apoteka, market).**
In words: every block of residents splits its visits between all shops of that type; nearer and
bigger shops get a bigger share. Your expected customers are the sum of the shares you win.

```
P(i -> j) = A_j * f(d_ij) / ( A_j * f(d_ij) + sum over existing k of A_k * f(d_ik) )
f(d)      = (max(d, d0))^(-beta)          d0 = 100 m floor, so a cell is never "distance zero"
E_j       = sum over origin cells i within R of  demand_i * P(i -> j)
```
- `demand_i` = calibrated residents of cell i (pharmacy, market), or residents + weighted visitors
  (café, restaurant).
- `A_j` = attractiveness of the new place = 1 (an average competitor); `A_k` = 1 for every existing
  one (OSM has no size; later: floor area or a user input "veći / manji od prosjeka").
- `beta` from the location-analysis literature for convenience goods (about 1.5 to 2.5), set per
  type in the config and labelled provisional until the validation in 6.3 picks the best value.
- Speed in the browser: the denominator sum_k for each origin is computed once per opština, so
  E_j costs one pass over the ring: about 10,000 candidate cells x 700 ring cells = 7 million
  multiplications, well under a second.
- Output: "Oko 2.100 stanovnika bi ovu apoteku izabralo kao najbližu/najjaču u krugu od 900 m."

**Accessibility (dostavna baza).**
In words: how many customers you reach within 15 minutes of driving, counting nearer ones more.
```
Acc_j = sum over cells i with t_ij <= 30 min of  demand_i * exp(-t_ij / tau)     tau = 10 min
Reach15_j = sum over cells i with t_ij <= 15 min of demand_i                      (plain number for the UI)
```
t_ij = drive time on the OSM road network (not straight line).

**Coverage (škola).**
In words: count children who today have no primary school within 2 km and would have one if the
school were here; pick the best place, then the next best for the children still left.
```
Gap_j = sum over cells i with d_ij <= 2 km and nearest_school(i) > 2 km of children_6_14(i)
Top 3 = greedy maximal covering: pick max Gap, mark its children covered, recompute, repeat.
```
The 2 km walking distance is a planning value we propose, configurable; Montenegrin rules on free
school transport may use another distance (to check, see decisions).

**Final score shown to the user (all types).**
```
Score_j = 0 if any hard rule fails, else  100 * min(1, E_j / Benchmark_type)  (capped)
```
and next to it a breakdown with absolute numbers (customers, competitors and their distance,
residents, road access class, land share). The ranking inside the opština uses E_j, so a cell is
never "optimal" only because its opština is empty.

**Weights where several factors still mix (café and restaurant visitor weights, the school land
size, the delivery penalties): AHP.** The owner plus one or two practitioners (a café owner, a
pharmacist, a logistics person) fill a small pairwise table ("is footfall more important than
residents for a café, and how much, 1-9"). AHP turns it into weights and a consistency ratio; we
accept the table only if CR < 0.10 and print the CR in the method page. This replaces "builder's
guess" with a named, standard method. Effort S per type once the people are found.

### 1.6 What is feasible in a static site

| Part | Where it runs | Feasible? |
|---|---|---|
| Masks (land, slope, buildings, landuse, pedestrian/old town, road class) | Python, once, stored per cell | Yes, simple |
| Census calibration, GHSL volume, children | Python, once | Yes |
| Drive-time between cells (delivery, school) | Python, once: OSM drive graph of Montenegro (about 60,000 road ways) with networkx or pandana; store for each res-8 cell the list of cells within 30 min and their minutes | Yes; files grow by a few MB, gzip |
| Huff model | Browser, live, on prepared cells | Yes, under a second per opština |
| Coverage greedy for schools | Browser or Python | Yes (small opštine), Python for Podgorica |
| Valhalla isochrones | Browser, live, ONLY to draw and confirm the final top 3 (already wired in `web/src/site/poslovna/api.ts`) | Yes, but not for scoring thousands of cells (FOSSGIS fair use) |
| AHP | Offline spreadsheet or a tiny script, weights saved to config | Yes |

So the distance label changes: delivery and school say "vrijeme vožnje po putu (OpenStreetMap)";
retail Huff stays straight-line and keeps "vazdušna udaljenost, ne po putu" (walk-in shopping
over a few hundred metres; the straight line is acceptable and is what Huff studies commonly use).

### 1.7 UI wording (examples, Bosnian)

- Result headline (apoteka): "Najbolje mjesto u Nikšiću: blok kod Doma zdravlja. Oko 2.300
  stanovnika u krugu od 900 m bi ovu apoteku izabralo kao najbližu, što je iznad prosjeka
  crnogorskih apoteka (oko 2.500 stanovnika po apoteci)."
- Breakdown rows: "Stanovnici u krugu: 6.900 (procjena, usklađena s popisom 2023)",
  "Postojeće apoteke u krugu: 3, najbliža 420 m (stvarni podaci, OpenStreetMap)",
  "Doktori i ambulante u 300 m: 2 (stvarni podaci)".
- Excluded cell: "Ovdje ne preporučujemo dostavnu bazu: šestougao je u pješačkoj zoni starog
  grada, kamion ne može da priđe."
- No result: "U ovoj opštini nijedno mjesto ne prelazi prosjek postojećih apoteka u Crnoj Gori.
  Najbliže mjesto koje prelazi je u Danilovgradu."
- One honest footer instead of many caveats: "Provjerite sami: zakup i cijenu prostora, dozvole i
  da li je konkurent upisan na kartu. Ostalo je izračunato iz podataka iznad."

### 1.8 Effort

| Work | Size |
|---|---|
| New features in Python (land shares, slope, buildings, landuse, road class, pedestrian/old town) | M |
| Census calibration + GHSL volume + children | M |
| Drive-time table (OSM graph, 30 min per res-8 cell) | M |
| `location.ts` rewrite: masks, Huff, accessibility, coverage, benchmark; tests | L |
| Explain texts and UI breakdown rows | M |
| AHP sessions (needs people) | S per type |
| Total Poslovna | **L** (about 6 to 9 working days) |

---

## 2. Pametna poljoprivreda (crop suitability)

### 2.1 Now
`data-prep/geosavjet/scoring.py`, `data-prep/config/crops.json`. 20 m cells. Factors elevation,
slope, aspect (south-facing crops), NDVI, frost (coldest month minimum), warmth (growing season
mean), rainfall, humidity, each a 0..1 trapezoid from the crop's ideal/ok ranges. Score = weighted
mean x the most limiting of elevation, slope, land cover, cold, warmth. Built-up/water cells = 0,
canyon cells = no score. Weights provisional.

### 2.2 Problems
- Method is sound (it is the FAO land-suitability approach: limiting factors cap the score), but
  nothing proves it, and the ranges come from general literature, not Montenegrin data.
- The UI says "procjena" everywhere, which the professor reads as "not sure".

### 2.3 New logic
Keep the model. Add proof and use it to state results firmly:
1. Run the validation in 6.1 (existing OSM vineyards, olive groves and orchards).
2. Use the result to set ONE threshold per crop: the score above which, in Montenegro, most existing
   plantations lie ("dobra zona" = score >= T, where T keeps for example 80 % of existing plantation
   area). This makes "dobra zona" a data-backed class, not a round number we picked.
3. If the validation shows a factor hurts (AUC goes up when it is removed), we change its range or
   weight on a training half and report the result on the other half (split by opština, so no
   cheating). Any change goes through the agronomist note.

### 2.4 UI wording
"Ova zona je izračunata iz visine, nagiba, klime i satelitskog snimka. Metod smo provjerili na
postojećim vinogradima u Crnoj Gori: 9 od 10 hektara vinograda leži u zonama koje alat označava kao
dobre (primjer; prava brojka iz provjere). Na terenu provjerite tlo, vodu za navodnjavanje i
vlasništvo." (The number is filled in from the validation; we do not publish a guess.)

### 2.5 Effort
Validation script and thresholds **M** (2 days). UI text **S**.

---

## 3. Solarni potencijal

### 3.1 Now
`data-prep/config/solar.json`, `12_build_solar.py`, `web/src/analysis/solar.ts`. Yield model (fixed
30 degree south panel, 14 % losses, terrain shading) calibrated to PVGIS on 46 random points;
checked on 10 named places never used for fitting: mean absolute error 3.74 %, largest 7.6 %
(Žabljak), RMSE 4.18 %. Site score = weighted mix of yield, terrain, land cover, road, grid, settlement
distance, size. Confidence never "visoka".

### 3.2 Problems
- The yield part is already well proven but the UI does not say so with numbers.
- The site score weights are guesses, and the "best site" was never compared with sites chosen by
  professionals.
- PVGIS is itself a model (satellite based), not a meter on a plant.

### 3.3 New logic
- Yield: unchanged. Widen the check to 50 or more independent points (2 per opština) so the error
  figure rests on more than 10 places.
- Site score: keep the hard rules (land classes, slope <= 15 degrees, elevation <= 1,800 m, protected
  areas) and compare the ranking with the professionally selected sites (6.2). Weights via AHP with
  one energy person if available.
- Present yield as a number with a band: "1.380 kWh po kWp godišnje (± 4 %, provjereno prema PVGIS-u
  na 10 nezavisnih mjesta)".

### 3.4 Effort
More PVGIS points **S**; expert-site comparison **S**; UI text **S**.

---

## 4. Monitoring kvaliteta vode

### 4.1 Now
Sentinel-2 indices per water body since 2019 (NDCI as a chlorophyll proxy, red reflectance as a
turbidity proxy, water area). Status is only "uobičajeno / više / niže nego inače za ovo doba
godine" against the body's own history. Never safe/unsafe.

### 4.2 Problems
The indices were never compared with laboratory values, so we cannot say how well NDCI follows real
chlorophyll in our lakes.

### 4.3 New logic
Unchanged method; add an independent check (6.4). If the correlation is good, the UI can say
"NDCI prati laboratorijski hlorofil (r = 0,7 na 24 mjerenja ZHMS-a)"; if it is weak we say so and
keep the "više/niže nego inače" wording only. The "never safe/unsafe" rule stays: that is a health
verdict only a lab and the Institut za javno zdravlje can give.

### 4.4 Effort
Depends on getting the lab data: **M** if the data comes, **S** for the satellite-to-satellite check.

---

## 5. One rule for the wording on all pages (answer to the professor)

1. Results are written as results: "Izračunato: ...", with the unit and the check figure.
2. Each page has one short "Kako smo provjerili" line with the real validation number (section 6).
3. Caveats are limited to what the data cannot see, in one sentence: ownership, soil, rent,
   permits, unmapped competitors, today's water at the lab.
4. Input labels stay (stvarni podaci / procjena / demo), because that is what makes the numbers
   defensible, not weaker: "procjena" now always comes with "usklađena s popisom 2023" or "± 4 %".
5. No "AI" anywhere for the scoring; it is a fixed, published method.

---

## 6. Validation plan (numbers to show at the defence)

Common rules for every test:
- **Independent data only.** We never test on the data the model was tuned on. When we tune, we split
  by opština (tune on half, report on the other half).
- **Compare with chance.** Every hit rate is shown next to what a random choice would get.
- **AUC** (area under the ROC curve): the probability that a random real site scores higher than a
  random other place. 0.5 = coin toss, 0.7 = useful, 0.8+ = strong. Easy to say in one sentence.

### 6.1 Agriculture: existing plantations

Data (counted today in our OSM extract of 2026-10-29):
- `landuse=vineyard`: 34 polygons, about 2,900 ha (dominated by Plantaže on Ćemovsko polje);
- `landuse=orchard`: 980 polygons, about 1,150 ha, of which 62 tagged `trees=olive_trees`.

Tests:
1. **Hit rate.** Share of plantation area in "dobra zona" cells vs share of all eligible farmland
   (not built, not water, not canyon) in those cells. Example of the sentence: "82 % površine
   vinograda je u dobrim zonama, a samo 25 % ostalog poljoprivrednog zemljišta".
2. **AUC** per crop: vineyards vs vinova loza score; olive orchards vs maslina; northern orchards
   (Berane, Bijelo Polje, Pljevlja, Rožaje...) vs the best of jabuka/šljiva/kruška/dunja; background
   = random eligible cells in the same opštine.
3. **Circularity guard (important for honesty).** Our land-cover factor rewards cropland and NDVI
   rewards green cells, and existing plantations are, by definition, cropland and green. So we run
   the test twice: full model, and the **climate-and-terrain-only** model (elevation, slope, aspect,
   frost, warmth, rain, humidity). The second one cannot "see" that a vineyard is already there, so
   its AUC is the honest proof that the crop ranges are right.
4. **Per-polygon, not only per hectare**, so Plantaže (one huge estate) does not decide the result.
5. **Negative check:** high pastures above 1,500 m and the Kolašin/Durmitor frost pockets must score
   low for maslina and breskva (share of those cells in "dobra zona" should be near 0).

Effort **M** (Python: rasterize polygons to the 20 m grid, sample scores, compute hit rate and AUC;
about 2 days). Data: all local. Risk: OSM orchards are incomplete in the north; we report n per region.

### 6.2 Solar

1. **Already have:** PVGIS on 10 independent places: mean absolute error 3.74 %, max 7.6 % (Žabljak),
   RMSE 4.18 %; on 46 fitting points 4.33 %. Show this as a small table on the page.
2. **More points (S):** 2 new random points per opština (46 more), never used for fitting, through the
   PVGIS API we already call. Report the same three numbers.
3. **Professionally chosen sites (S):** Montenegro has no large solar plant running yet (a 2023
   industry report says so; Briska Gora and Velje brdo are still in tender/permit stage). Those
   sites were chosen by engineers and spatial plans, so we check where our site score ranks them in
   their opština: Briska Gora (Ulcinj, planned up to 262 MW), Velje brdo (Podgorica, 50 MW tender),
   EPCG's 47 MW project in Nikšić, the solar park planned on the Pljevlja coal mine. Result sentence:
   "3 od 4 lokacije koje su izabrali stručnjaci su u gornjih 10 % našeg rangiranja". We present it as
   agreement with planners, not as proof of production.
4. **Real meter data (optional):** OSM has only 4 solar plant areas and about 20 solar generators. If
   the owner can get one year of production from any rooftop system (e.g. a participant in EPCG's
   rooftop programme, or a school/municipality installation), compare kWh/kWp with our number for
   that roof's tilt. Even 2-3 systems would be strong at the defence.

### 6.3 Poslovna lokacija

1. **Leave-one-out (main test).** For each existing pharmacy (then market, café, restaurant):
   remove it from the competitor list, recompute the Huff score for its cell, and record its
   percentile among all eligible cells of its opština. Hit rate = share of existing places in the
   top 20 % of cells (chance = 20 %). Also AUC vs random eligible cells. This is the standard way to
   test a location model when sales data is not available.
2. **Pick beta and benchmark from the data.** Run test 1 for beta = 1, 1.5, 2, 2.5, 3 on half the
   opštine; keep the best, report on the other half.
3. **Mask sanity checks (count, should be 0):** proposed cells that are mostly water; delivery bases
   inside old towns or pedestrian zones; schools on slopes over 10 degrees.
4. **Schools:** share of children 6-14 that already live within 2 km of a primary school per opština
   (a useful fact by itself), and whether existing schools sit in the cells of highest child density
   (AUC).
5. **Honest limit to say out loud:** OSM shows places that EXIST, not places that make money. Survival
   is the proxy: a place that exists has at least survived. Turnover data (Poreska uprava, CRPS) is
   not public per location.

Effort **M** after the redesign (1.5 to 2 days). Data: OSM (190+ pharmacy points, cafés,
restaurants, shops already in `points.json`).

### 6.4 Water

1. **Lab data (preferred):** ZHMS (Zavod za hidrometeorologiju i seizmologiju) runs the state
   surface-water monitoring, and the Agencija za zaštitu životne sredine publishes the yearly
   "Informacija o stanju životne sredine". We did not find a downloadable table of chlorophyll-a or
   Secchi transparency for Skadar, Plav or Crno jezero; the owner can request it by e-mail
   (Zakon o slobodnom pristupu informacijama, free). With 15 or more same-month pairs we report a
   Spearman correlation between NDCI and chlorophyll-a, and between red reflectance and turbidity.
2. **Satellite-to-satellite (S, no request needed):** Copernicus Land Monitoring Service "Lake Water
   Quality" (trophic state and turbidity, 100/300 m, free) for Skadar and Pivsko: correlation of the
   monthly series with ours. Weaker than lab data, but independent processing.
3. **Season check (S):** Skadar's chlorophyll is known from literature to peak in summer; our NDCI
   series must show the same seasonal shape (share of years where the max falls in June to September).

### 6.5 Summary table for the defence slide

| Tool | Test | Data | Status | Effort |
|---|---|---|---|---|
| Solar yield | Error vs PVGIS, 10 independent places | PVGIS | **done: MAE 3.74 %, max 7.6 %** | done |
| Solar yield | Same on 46 more places | PVGIS | to do | S |
| Solar sites | Rank of 4 professionally chosen sites | news/spatial plan coordinates | to do | S |
| Population | WorldPop vs census 2023 per opština | MONSTAT 133/2024 | **done: total 98.6 %, big opštine within 4 %** | done |
| Agriculture | Hit rate + AUC on vineyards, olives, orchards (full and climate-only) | OSM (local) | to do | M |
| Poslovna | Leave-one-out percentile of existing places | OSM (local) | after redesign | M |
| Water | NDCI vs lab chlorophyll | ZHMS/EPA request | data needed | M |
| Water | vs Copernicus Lake Water Quality | CLMS (free) | to do | S |

---

## 7. Decisions for the owner (in this order)

1. **Approve the Poslovna redesign direction** (masks, Huff for retail, drive-time accessibility for
   delivery, coverage for schools, benchmark instead of opština maximum). It changes what the user
   sees, so it needs your OK. Size L.
2. **Population fix:** calibrate to census 2023 per opština (yes/no), and add GHSL building volume
   for dense centres (yes/no). Recommended: both.
3. **Boundaries:** keep 23 geoBoundaries units with merged calibration groups, or find the official
   25-opština borders (Tuzi and Zeta separate) from the state geoportal. Recommended: try official
   borders; fall back to merging.
4. **Pharmacy distance rule:** can you or the professor confirm with the Ministry of Health or
   Farmaceutska komora whether Montenegro has a minimum distance or population quota? Until then
   the rule stays off and the UI says so.
5. **School distance:** accept 2 km walking as the coverage distance, or give the official Montenegrin
   value if your school or the Ministry of Education has one.
6. **AHP sessions:** can you find one café or restaurant owner, one pharmacist and one logistics person
   for a 15-minute pairwise table each? Without them the weights stay "provisional", with them they
   become "AHP, CR < 0,10".
7. **Run the validation first or the redesign first?** Recommended order: agriculture and solar
   validation now (S/M, data local, gives defence numbers quickly), then the Poslovna redesign, then
   its leave-one-out test.
8. **Water lab data:** send the request to ZHMS/EPA (we can draft the e-mail in Bosnian).
9. **Solar meter data:** do you know anyone with a rooftop system who would share one year of output?
10. **Wording rule in section 5** for all pages: approve, then we rewrite the explain texts.

---

## Sources

- MONSTAT, Popis 2023, final results by sex and age, release 133/2024 (15 Oct 2024), 623,633 residents,
  tables by opština and age:
  https://monstat.org/uploads/files/popis%202021/saopstenja/SAOPSTENJE_Popis%20stanovnistva%202023%20I_ENG.pdf
  (Montenegrin: same path, `_cg.pdf`); open data copy:
  https://data.gov.me/en/dataset/stanovnistvo-crne-gore-prema-polu-i-starosti-popis-2023-godine
- WorldPop 2020 constrained 100 m, and age/sex structures: https://www.worldpop.org (CC BY 4.0)
- GHSL built-up volume (GHS-BUILT-V), EU JRC: https://human-settlement.emergency.copernicus.eu
- Federation of BiH pharmacy rules (400 m, population quotas), for comparison only:
  https://fmoh.gov.ba/uploads/files/Pravilnik_o_uvjetima_za_apotekarsku_djelatnost_44_12.pdf
- Montenegro Zakon o zdravstvenoj zaštiti (Sl. list CG 91/25), no pharmacy distance found:
  https://www.sluzbenilist.me
- Briska Gora status: https://gem.wiki/Briska_Gora_solar_farm ,
  https://balkangreenenergynews.com/montenegro-expands-pv-plant-briska-gora-to-262-mw-in-spatial-plan/
- Velje brdo: https://www.gem.wiki/Velje_solar_farm
- EPCG 47 MW Nikšić: https://balkangreenenergynews.com/montenegros-epcg-launches-47-mw-solar-power-project-in-niksic
- Pljevlja coal mine solar: https://balkangreenenergynews.com/project-underway-for-81-mw-solar-park-on-coal-mine-in-montenegro/
- "No utility-scale plants yet": https://balkangreenenergynews.com/montenegro-is-counting-gigawatts-in-photovoltaic-projects-but-has-little-to-show-for/
- Copernicus Land Monitoring Service, Lake Water Quality: https://land.copernicus.eu
- Methods: Huff (1963) probabilistic retail gravity model; Church and ReVelle (1974) maximal covering
  location problem; Saaty AHP (consistency ratio < 0.10); FAO (1976) land evaluation framework.

Numbers computed for this proposal on 2026-11-09 from local files (read-only scripts in the session
scratchpad, nothing written to the repo): WorldPop vs census per opština, 500 m centre sums, OSM counts
of vineyards, orchards, pharmacies, solar, pedestrian ways, buildings.
