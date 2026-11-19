# New crops: regional, sourced thresholds (trešnja, kajsija, orah, lijeska, smokva, nar, mandarina)

Date: 2026-11-19. Research only. No code, config or data changed.
Labels: **stvarni podatak** = published measurement or official statistic; **procjena** = our proposal derived from a source
(unit conversion, metric translation, or judgement); **nema izvora** = no source found in this pass.

## 0. Why the current profiles fail (read this first)

From `data-prep/geosavjet/scoring.py` and `data-prep/config/crops.json`:

1. **The 7 crops have no `elevation` range**, and their `tmean_growing` "ok" ranges are ECOCROP absolute ranges
   (smokva 4-38 C, lijeska 5-35 C, kajsija 7-40 C). Elevation and warmth are two of the four cap factors; with
   no range or a near-unlimited range they never limit. That is the main reason smokva gets 25 % of cells at 100
   and lijeska and kajsija get zones in every opština.
2. **`abs_min` is a cap factor, but it is compared with the mean of the yearly lowest daily Tmin (ERA5-Land
   1991-2020)**, while every hardiness value in the literature is a damage threshold for a single cold event.
   A mean of yearly minima is several degrees milder than the 1-in-10-year minimum, so the same number is too
   lenient for frost-tender crops (smokva, nar, mandarina pass in Cetinje and Nikšić), and the linear trapezoid is
   too harsh for hardy ones.
3. **Orah is inverted by its cold range**: `abs_min` ideal -10, ok -24 is a linear cap. A northern valley with a
   mean yearly minimum around -18 to -20 C gets a cold factor of about 0.3 to 0.4 that multiplies the whole score,
   so Bijelo Polje, Berane, Pljevlja and Rožaje get no zones. The -10 C "ideal" is ECOCROP's value for Persian
   cultivars; regional sources put dormant walnut hardiness at -25 to -30 C (section 2).
4. Apricot blooms around 25 March in Belgrade and earlier in the Podgorica basin (section 2), so the
   `late_frost_0401` window underestimates its risk.

**Recommended structural fixes (procjena):**
- Build a new ERA5-Land layer `p_tmin_below_<T>`: share of years 1991-2020 with a daily Tmin <= T (elevation-levelled
  like the frost layers), for T in {-5, -8, -10, -12, -15, -25}. Use it as a hard cap in the style of
  `late_frost_cap` (for example "score at most 0, or at most 30, where the lethal temperature is reached in >= 10 % of
  years"). This matches how hardiness thresholds are defined and removes the metric mismatch in point 2.
- If that layer is not built, translate thresholds to the mean-of-yearly-minima metric with a margin (column
  "on current abs_min layer" below). Those values are procjena and must be checked against Bar, Podgorica, Nikšić,
  Cetinje and Pljevlja station data first.
- Give every crop an `elevation` range and a regional `tmean_growing` range (below), and add a `late_frost_0315`
  layer for kajsija.

## 1. Ground truth: what Montenegro actually grows

| Fact | Value | Label | Source |
|---|---|---|---|
| Cherry plantations | 785 family holdings, 48 951 trees, 90.5 ha (+5 business entities, 848 trees, 0.4 ha) | stvarni podatak | MONSTAT, *Final Results of the Agricultural Census 2024*, Table 17, p. 11, https://monstat.org/uploads/files/popis%20poljoprivrede%202024/konacni/Saop%C5%A1tenje%20PP2024_eng_1.7.2025..pdf |
| Walnut plantations | 513 holdings, 18 417 trees, 76.9 ha (+40 trees, 0.1 ha) | stvarni podatak | same, Table 17 |
| Fig plantations | 520 holdings, 28 925 trees, 50.4 ha (+713 trees, 1.1 ha) | stvarni podatak | same, Table 17 |
| Pomegranate plantations | 631 holdings, 96 141 trees, 120.1 ha (+5 365 trees, 5.5 ha) | stvarni podatak | same, Table 17 |
| Citrus plantations (all citrus) | 491 holdings, 197 809 trees, 251.4 ha (+6 369 trees, 10.1 ha) | stvarni podatak | same, Table 17 |
| Apricot, hazelnut | not listed separately (inside "Other fruit": 1 003 holdings, 267.6 ha) | stvarni podatak (absence) | same, Table 17 |
| Mandarin production | 2 987.2 t (2023), 4 392.3 t (2024) | stvarni podatak | MONSTAT, *Crop production 2024*, Table 4, https://monstat.org/uploads/files/Biljna/2024/Crop%20production_2024.pdf |
| Census 2024 per species and opština | not in the final release | nema izvora | Census 2010 book "Korišćeno zemljište" (https://monstat.org/userfiles/file/popis%20poljoprivrede/knjiga%202/Korisceno%20zemljiste,%20ISPRAVKA.pdf) may hold trees by species and opština; not opened in this pass |
| Ulcinj mandarins | about 300 000 mandarin plants, 60-100 kg per plant (association president); another report: about 350 000 mandarin, orange and lemon trees, 6 000-7 000 t | stvarni podatak (press, undated, figures disagree) | FreshPlaza, https://www.freshplaza.com/europe/article/9676926/ulcinj-mandarin-harvest-drops-60-due-to-weather-and-pests ; https://www.freshplaza.com/latin-america/article/9884905/drought-cuts-citrus-yields-in-montenegro-s-ulcinj-region/ |
| Citrus production based on Satsuma; collection at the Centre for Subtropical Cultures, Bar | qualitative | stvarni podatak | Erwerbs-Obstbau 2020, https://link.springer.com/article/10.1007/s10341-020-00508-8 |
| Satsuma variety trial in Ulcinj (14 cultivars) | qualitative | stvarni podatak | AGRIS record "Major pomological properties of tangerine unshiu", 2005, https://vufind-test.katalog.k.utb.cz/SummonRecord/FETCH-fao_agris_RS20070015922 |
| Figs: more than 200 000 trees registered, about 4 000 t/year; commercial orchard in Podgorica, germplasm in Bar; 58 cultivars on the coast (Redžić) | counts | stvarni podatak | fig virus survey (AGRIS); Genet. Resour. Crop Evol. 2025, https://link.springer.com/article/10.1007/s10722-025-02451-7 |
| Fig cultivar trial in Bar (Susilica, Zimnica, Rezavica, Crna Patlidžanka), 1999-2000 | qualitative | stvarni podatak | AGRIS, "Cropping parameters in some one-crop cultivars in the region of Bar", https://agris.fao.org/search/zh/records/6472471ae17b74d2224f5e88 |
| Pomegranate trees studied at Dobra Voda and Tomba (Bar) and Golubovci (Zeta); cultivars Slatki barski, Šerbetaš, Dividiš meke kore | qualitative | stvarni podatak | Čizmović, Popović et al., *Agriculture and Forestry*, pp. 83-90 (AGRIS) |
| Pomegranate plantation of about 8 000 m² at Jelenak, juice factory at Pažići (Danilovgrad) | qualitative | stvarni podatak | Government of Montenegro, https://www.gov.me/en/article/juice-factory-boja-nara-natural-juices-with-eu-support |
| Coast and the Zeta-Bjelopavlići plain suit fig, pomegranate and other subtropical fruit | qualitative | stvarni podatak (review) | Popović R.M., 1999, Biotehnički institut Podgorica, "Nutritive and medicinal properties of subtropical fruit crops", https://agris.fao.org/search/zh/records/6472353653aa8c89630235af |
| Main fruit 2002-2006: plum, apple, fig, citrus, peach; only peach and citrus grown intensively | qualitative | stvarni podatak | Čizmović 2009, "Revitalization of fruit growing in Montenegro", https://agris.fao.org/search/en/records/64724f1353aa8c896305cbb1 |
| Walnut populations: many in Berane, Bijelo Polje, Andrijevica; small in Rožaje; 245 samples from Andrijevica, Berane, Bijelo Polje, Pljevlja, Rožaje | qualitative | stvarni podatak | Jovančević & Balijagić 2009 (AGRIS, https://agris.fao.org/search/es/records/64724f0be17b74d2224fc5c8) |
| 20 walnut genotypes selected in continental Montenegro; late-leafing BP42 and BP44 leaf in early May | qualitative | stvarni podatak | Jaćimović et al. 2020, *Sustainability* 12(23):9963, https://doi.org/10.3390/su12239963 |
| Sweet cherry trial at Ljeskopolje (Podgorica) 2005-2007, 11 cultivars, ripening from about 9 May (Burlat) to 10 June (Stella) | qualitative | stvarni podatak | Prenkić & Odalović 2012, *Agroznanje* 13(3):389-395, doi:10.7251/AGRSR1203389P |
| Sweet cherry genotypes from northern Montenegro (pollen study) | qualitative | stvarni podatak | Božović & Jaćimović 2013, *Agroznanje*, https://doaj.org/article/f25241f3ca664f12bdff68d2d665314f |
| Apricot plantation near Podgorica (cv. Rubista) | qualitative | stvarni podatak | Popović et al. 2021, summary at https://www.freshplaza.com/north-america/article/9340952/after-peaches-xap-also-affects-apricot-production-in-montenegro |
| Young hazelnut orchard near Cetinje (cv. Hall's Giant); hazelnut production rising in Montenegro | qualitative | stvarni podatak | AgroReS 2024 proceedings, https://agro.blupress.unibl.org/agrores/index.php/agrores/article/download/36/35 ; Obradović et al., Acta Hortic. 1449 (https://ishs.org/ishs-article/1449_39/) |

**Conclusion for validation:** no source read gives area per species and opština for these 7 crops. Validation can
only use (a) presence points named in papers (Ulcinj, Bar, Golubovci, Danilovgrad/Jelenak, Ljeskopolje, the Cetinje
hazelnut orchard, walnut populations in Berane, Bijelo Polje and Andrijevica), and (b) national plantation hectares as
an order of magnitude. Plantations are 50 to 250 ha per species today; a "good" area of 500 000 ha is not credible as
a headline, even allowing for extensive orchards and unused land.

## 2. Per-crop tables

Column "on current abs_min layer" = translation to the mean-of-yearly-minima metric used today (procjena, margin of
about 4 to 5 C between a rare damaging event and the mean yearly minimum; check on station data before use).

### Trešnja (Prunus avium)

| Factor | Proposed value | Cap / weighted | Source | Confidence |
|---|---|---|---|---|
| Bud kill at full bloom | 10 % kill -2.2 C, 90 % kill -3.9 C | late-frost cap (existing, window 15 April) | WSU EB1128 via VT/MSU compilation, already in varieties.json (`vt_frost`); MSU table https://www.canr.msu.edu/resources/critical-spring-temperatures-for-tree-fruit-bud-development-stages | stvarni podatak (US cultivars) |
| Bloom date | Podgorica early (ripening from 9 May); north later | window choice | Prenkić & Odalović 2012 (ripening only, bloom not measured) | procjena |
| Chill | 30-70 CP | weighted (existing) | UC Davis list, `uc_chill` | stvarni podatak (California cultivars) |
| Winter hardiness of wood and buds | not found in this pass | none | nema izvora | - |
| Elevation | ideal 100-900 m, ok 0-1100 m | cap | procjena (apple and plum pattern, northern genotypes in Božović & Jaćimović 2013) | procjena |
| Warmth (Apr-Sep mean) | ideal 14-20 C, ok 11-24 C | cap | procjena; ECOCROP 6-40 C is not usable | procjena |
| Rain | 500-900 mm ideal, 300-1500 ok (ECOCROP) | weighted | ECOCROP 8965 | stvarni podatak (global) |
| pH | 5.5-6.5 ideal, 4.5-7 ok | weighted | ECOCROP 8965 | stvarni podatak (global) |

### Kajsija (Prunus armeniaca)

| Factor | Proposed value | Cap / weighted | Source | Confidence |
|---|---|---|---|---|
| Bud kill, full bloom | 10 % kill 27 F (-2.8 C), 90 % kill 24 F (-4.4 C) | late-frost cap | WSU EB1240 via MSU table (values from search excerpt of https://www.canr.msu.edu/uploads/396/36740/TreeFruitCriticalTemperatures.pdf; the PDF itself was blocked) | stvarni podatak (US), re-read before use |
| Blossoms | do not tolerate -1.5 C | late-frost cap | ECOCROP text, already in varieties.json | stvarni podatak (global) |
| Bloom date, region | Belgrade, 50 cultivars, 2009-2016: average full bloom about 25 March, three bloom groups | window 15 March (new layer `late_frost_0315`) for centre and coast, 1 April for the north | Milatović et al., "Flowering phenology of apricot cultivars in the Belgrade region", https://agris.fao.org/search/en/records/6759938fc7a957febdfce754 | stvarni podatak (Serbia) |
| Observed damage | -3.0 C on 1 March damaged early-flowering cultivars (Čačak) | supports the earlier window | https://scidar.kg.ac.rs/bitstream/123456789/13917/4/Early%20tree%20performances%20precocity%20and%20fruit%20quality%20attributes%20o.pdf | stvarni podatak (Serbia) |
| Late frost is the main cause of yield swings in Serbia | qualitative | cap with min_share 0.3 instead of 0.5 | Serbian sources above; FruitNet, https://www.fruitnet.com/eurofruit/spring-brings-challenges-for-stonefruit-in-south-east-europe/266023.article | stvarni podatak (qualitative); share procjena |
| Chill | 52-72 CP | weighted | existing varieties.json source | stvarni podatak |
| Winter hardiness | dormant buds may survive -33 C | no cold cap | ECOCROP text | stvarni podatak (global) |
| Elevation | ideal 100-700 m, ok 0-900 m | cap | procjena | procjena |
| Warmth | ideal 16-22 C, ok 13-25 C | cap | procjena; ECOCROP 7-40 not usable | procjena |
| Rain | ECOCROP 900-1300 mm ideal does not fit a dry-summer stone fruit; summer rain raises monilinia risk | weighted, low weight | nema izvora (regional) | procjena |

### Orah (Juglans regia)

| Factor | Proposed value | Cap / weighted | Source | Confidence |
|---|---|---|---|---|
| Dormant winter hardiness | -25 to -28 C with little damage | cold cap: lethal only below about -25 C | Hungarian review, *Acta Biologica Szegediensis* 2021, https://abs.bibl.u-szeged.hu/index.php/abs/article/download/3242/3018/4259 | stvarni podatak (Central Europe) |
| Same | down to -30 C during dormancy; cultivars differ | as above | "Frost resistance in seven commercial walnut cultivars", Acta Hortic. 1050, https://www.ishs.org/ishs-article/1050_54 | stvarni podatak |
| On current abs_min layer | ideal >= -20, ok >= -26 (replaces -10 / -24) | cap | procjena | procjena |
| Spring frost | open buds, flowers and leaves do not tolerate frost; early spring frost injures apical buds and young shoots | late-frost cap at 50, window 15 April | ECOCROP text (varieties.json); Hungarian review | stvarni podatak |
| Leafing | local late-leafing genotypes leaf in early May to escape late frost | keep 15 April window; cap, do not zero | Jaćimović et al. 2020 | stvarni podatak |
| Early autumn frost | frequent in Serbia; selection for short vegetation | weighted (GDD) | Novi Sad 2010, https://hortsci.agriculturejournals.cz/pdfs/hor/2010/01/02.pdf ; eastern Serbia 2023, https://scindeks-clanci.ceon.rs/data/pdf/1450-8109/2023/1450-81092301097P.pdf | stvarni podatak |
| Chill | 38-72 CP | weighted | existing `uc_chill` | stvarni podatak (California) |
| Elevation | ideal 200-900 m, ok 0-1100 m | cap | upper limit guided by "small population in Rožaje" (Jovančević & Balijagić 2009); values procjena | procjena |
| Warmth | ideal 14-20 C, ok 12-24 C | cap | procjena | procjena |
| Soil | pH 5.5-6.5 ideal, 4.5-8.3 ok | weighted | ECOCROP 2315 | stvarni podatak (global) |

### Lijeska (Corylus avellana)

| Factor | Proposed value | Cap / weighted | Source | Confidence |
|---|---|---|---|---|
| Female flowers (open, fertilized) | freezing starts -3 C, full destruction -5 C | frost cap at bloom (Jan-Mar), new window | Iranian cultivar study, https://jopp.gau.ac.ir/article_5608.html | stvarni podatak (Iran) |
| Male catkins (unopened) | damage -5 C, destruction -11 C | weighted | same | stvarni podatak (Iran) |
| Bloom | late winter (from late February in Ontario); frost in Feb/Mar damages catkins and pollination | window Feb-Mar | Ontario phenology, Can. J. Plant Sci. 101(6), https://complete.bioone.org/journals/canadian-journal-of-plant-science/volume-101/issue-6/cjps-2020-0333/ | stvarni podatak (Canada) |
| Chill | catkins 100-860 h, female flowers 290-1550 h (Mehlenbacher 1991) | weighted; met nearly everywhere in Montenegro (procjena) | cited in the Ontario paper | stvarni podatak (global) |
| Water | precipitation, not temperature, drives nut size and kernel share (Belgrade, 19 cultivars, 1997-2006) | weighted: summer rain Jun-Aug, or flag "navodnjavanje" | https://agris.fao.org/search/en/records/6472471ae17b74d2224f5ee7 | stvarni podatak (Serbia) |
| Elevation | ideal 200-800 m, ok 0-1000 m (reference plantation in Velika Kladuša at 380 m) | cap | https://scindeks-clanci.ceon.rs/data/pdf/2233-0070/2019/2233-00701904219S.pdf ; limits procjena | procjena |
| Winter hardiness of wood | not limiting (native shrub across the country) | none | ECOCROP -10 C is not a wood hardiness | procjena |
| pH | 6-7 | weighted | existing varieties.json (BC guide) | stvarni podatak |

Note: wild hazel grows almost everywhere below the tree line, so a climate model will always find a lot of land. What
limits an orchard is slope, summer water and frost at bloom. Expect lijeska to stay broad after the fixes; a stricter
headline (score >= 80, slope <= 10 degrees) is the honest way to show it.

### Smokva (Ficus carica)

| Factor | Proposed value | Cap / weighted | Source | Confidence |
|---|---|---|---|---|
| Shoot damage | -9.4 C (15 F) | cap begins | Rutgers, existing in varieties.json | stvarni podatak (US) |
| Mature dormant tree | may tolerate -12 C | hard cap 0 below | ECOCROP text, existing | stvarni podatak (global) |
| On current abs_min layer | ideal >= -4, ok >= -8 (replaces -9.4 / -12) | cap | procjena | procjena |
| Where grown | coast and Zeta-Bjelopavlići plain; commercial orchard in Podgorica; germplasm in Bar | ground truth | Popović 1999; fig virus survey; GRACE 2025 | stvarni podatak |
| Elevation | ideal 0-300 m, ok 0-500 m | cap | procjena from the distribution above | procjena |
| Warmth | ideal 20-26 C, ok 17-28 C (Apr-Sep mean) | cap | procjena; ECOCROP 4-38 C is why 25 % of cells score 100 | procjena |
| Rain, pH | 700-1500 mm, pH 6-7 | weighted | ECOCROP 1071 | stvarni podatak (global) |

### Nar (Punica granatum)

| Factor | Proposed value | Cap / weighted | Source | Confidence |
|---|---|---|---|---|
| Hardiness | most cultivars to 12 F (-11 C), hardier types 7 F (-14 C) | hard cap at about -14 C | UGA, existing in varieties.json | stvarni podatak (US) |
| Same | plants do not survive long below -15 C; Iranian cultivars -15.3 to -24.4 C (lab freezing tolerance) | end of cap | PMC review, https://pmc.ncbi.nlm.nih.gov/articles/PMC8397415 ; HortScience 47(12):1821 | stvarni podatak (Iran, lab) |
| On current abs_min layer | ideal >= -6, ok >= -10 | cap | procjena | procjena |
| Bloom | flowering lasts 2 to almost 3 months (Bar, 2003-2004) | late frost not critical | Čizmović, Popović et al. | stvarni podatak |
| Where grown | Bar (Dobra Voda, Tomba), Golubovci, Danilovgrad (Jelenak) | ground truth | section 1 | stvarni podatak |
| Elevation | ideal 0-250 m, ok 0-450 m | cap | procjena from the distribution | procjena |
| Warmth | ideal 21-27 C, ok 18-29 C | cap | procjena (needs a long hot summer to ripen) | procjena |
| pH | 5.5-7.2 | weighted | UGA, existing | stvarni podatak |

### Mandarina (Citrus unshiu, Satsuma)

| Factor | Proposed value | Cap / weighted | Source | Confidence |
|---|---|---|---|---|
| Crop loss | -8 C kills fruiting twigs with flower buds: no crop that year | cap at 30 | Novi list (Croatia), https://www.novilist.hr/?p=1133607 | stvarni podatak (popular source) |
| Tree survival | short spells down to about -10 C (Neretva) | hard cap 0 below | Croatian citrus papers, https://hrcak.srce.hr/file/396521 and https://hrcak.srce.hr/file/207384 | stvarni podatak (Croatia) |
| Mature tree, US | 20 F (-6.7 C); 15-16 F on trifoliate rootstock | cap begins | UC, existing | stvarni podatak (US) |
| Duration, wind and hardening matter as much as the minimum | qualitative | supports a share-of-years cap | Novi list | stvarni podatak |
| On current abs_min layer | ideal >= -2, ok >= -5 | cap | procjena | procjena |
| Where grown | Ulcinj (main), Bar | ground truth | FreshPlaza; Springer 2020 | stvarni podatak |
| Elevation | ideal 0-150 m, ok 0-300 m | cap | procjena | procjena |
| Warmth | ideal 20-26 C, ok 18-28 C | cap | procjena | procjena |
| Water | drought and heat cut Ulcinj yields | weighted; flag irrigation | FreshPlaza drought report | stvarni podatak |

## 3. Opštine: impossible / marginal / good

Coast: Herceg Novi, Kotor, Tivat, Budva, Bar, Ulcinj. Centre: Podgorica, Zeta, Tuzi, Danilovgrad, Cetinje, Nikšić.
North: Bijelo Polje, Berane, Pljevlja, Rožaje, Plav, Gusinje, Andrijevica, Petnjica, Mojkovac, Kolašin, Šavnik, Žabljak, Plužine.
"Good" entries backed by a named presence point are stvarni podatak; everything else is procjena.

| Crop | Good | Marginal | Impossible | Basis |
|---|---|---|---|---|
| Mandarina | Ulcinj, Bar | Herceg Novi, Tivat, Kotor, Budva (low sheltered belt only); Zeta lowest land (procjena) | Cetinje, Nikšić, Danilovgrad, Tuzi, Podgorica (procjena), all north | Ulcinj and Bar presence; -8 and -10 C limits |
| Smokva | all coast, Podgorica, Zeta, Danilovgrad | Tuzi, low valleys of Nikšić (procjena) | Cetinje plateau (procjena), all north (procjena) | Popović 1999; Podgorica orchard; Bar germplasm |
| Nar | Bar, Ulcinj, Zeta (Golubovci), Danilovgrad, Podgorica | rest of the coast | Cetinje, Nikšić, all north | Čizmović et al.; Jelenak; UGA -11/-14 C |
| Trešnja | Podgorica (early market), Danilovgrad; Bijelo Polje, Berane, Pljevlja (procjena) | coast (chill, procjena), Nikšić | Žabljak, Šavnik, Plužine high plateaus (procjena) | Ljeskopolje trial; northern genotypes; 785 holdings nationally |
| Kajsija | Podgorica basin slopes with air drainage (procjena; one plantation near Podgorica) | Danilovgrad, Nikšić, Bijelo Polje (frost risk) | Žabljak, Šavnik, Plužine, Rožaje, Plav, Gusinje (procjena) | Podgorica plantation; late frost dominant in Serbia |
| Orah | Bijelo Polje, Berane, Andrijevica, Pljevlja | Rožaje, Plav, Petnjica, Mojkovac, Nikšić, Danilovgrad, Podgorica | Žabljak, Šavnik high plateau (procjena) | Jovančević & Balijagić 2009; Jaćimović 2020 |
| Lijeska | Cetinje (orchard exists); Bijelo Polje, Berane, Pljevlja, Nikšić (procjena) | Podgorica and the coast (summer drought, irrigation needed, procjena) | none by climate below about 1000 m; high plateaus (procjena) | Cetinje orchard; Belgrade precipitation study |

The current outputs contradict the sources in four places: mandarina, smokva and nar zones in Cetinje and Nikšić; no
orah zones in Bijelo Polje, Berane, Pljevlja and Rožaje; kajsija and lijeska zones in every opština.

## 4. Open gaps

1. **No opština-level hectares** for any of the 7 crops. Next: open the 2010 census book "Korišćeno zemljište" and
   ask MONSTAT for Census 2024 Table 17 by opština.
2. **No Montenegrin station extremes** read in this pass (absolute minima for Cetinje, Nikšić, Podgorica, Bar,
   Pljevlja). Needed to calibrate the share-of-years cap or the abs_min translation (ZHMS normals; the coastal
   extreme-temperature study covering Ulcinj and Bar).
3. **No bloom dates measured in Montenegro** for kajsija, trešnja, lijeska or orah (only Belgrade apricot bloom,
   Podgorica cherry ripening, and "early May" leafing of selected walnut genotypes).
4. **No sweet cherry wood or bud winter hardiness** source; no regional apricot chill in Chill Portions (the Belgrade
   study uses Utah units).
5. The MSU critical-temperature PDF could not be downloaded (bot block); apricot values come from a search excerpt
   and must be re-read before they enter crops.json.
6. All elevation and warmth ranges in section 2 are **procjena**, set to match the observed distribution; they wait for
   the agronomist ("privremene težine, čeka potvrdu agronoma").
7. Hazel bloom-frost thresholds come from one Iranian study; no Balkan measurement found.