# Nove kulture za Crnu Goru: provjera trešnje, kajsije, oraha, lijeske, smokve, nara i mandarine

Datum: 2026-11-25. Samo istraživanje i čitanje podataka, ništa u `data-prep/config`, `web/public/data` ni modelu nije mijenjano.
Oznake: **stvarni podatak** = objavljeno mjerenje ili zvanična statistika; **procjena** = naš zaključak iz izvora; **nema izvora** = ništa nije nađeno.

## Sažetak (bosanski, ijekavica)

Važna ispravka zadatka: sedam kultura više nije skriveno. Od 2026-11-19 (veče) vlasnik ih je vratio sa regionalnim granicama (visina, toplota, zimska otpornost, kasni mraz), pa je objavljena mreža u `web/public/data/suitability` nova. Mreža `suitability-uskoro-2026-11-19` je stara, sa globalnim ECOCROP rasponima. Izračunao sam obje: staru za poređenje, novu kao stvarni predmet provjere.

| Kultura | Presuda | Zašto, jednom rečenicom |
|---|---|---|
| Mandarina | **Može da se prikaže** (kao "procjena") | Zone su u Ulcinju (19 % površine na ocjeni 60 ili više) i Baru, što se slaže sa izvorima; slaba tačka je Boka (Tivat 0, Herceg Novi 0,3 %), gdje su mandarine zabilježene. |
| Smokva | **Može da se prikaže** | Najbolji su Zeta, Tuzi, Ulcinj, Podgorica, Bar, kao u izvorima; na sjeveru nula, što podržava zimska otpornost. |
| Nar | **Može da se prikaže** | Zeta, Tuzi, Ulcinj, Podgorica, Danilovgrad, kao poznati zasadi (Golubovci, Jelenak, Bar). |
| Orah | **Treba promjenu profila** | Na vrhu je Nikšić, a tamo kasni mraz poslije 15. aprila pogađa 30 % godina; granica za mraz se uključuje tek od 50 %. Predlog: `late_frost_cap.min_share` 0,5 na 0,3 (procjena, kao kod kajsije). |
| Trešnja | **Treba promjenu profila** | Isti razlog: mraz poslije 15. aprila u 19 do 30 % godina u Nikšiću, Beranama, Bijelom Polju, Pljevljima, Rožajama; isti prijedlog `min_share` 0,3. |
| Kajsija | **Nije pouzdano, ostaje skrivena** | Jedini poznati zasad (Podgorica) dobija 1 %; model je najbolji na primorju, za koje nema izvora o kajsiji. |
| Lijeska | **Nije pouzdano, ostaje skrivena dok se ne napravi sloj za mraz u cvjetanju** | Divlja lijeska raste skoro svuda, model ne vidi mraz januar do mart ni ljetnu vodu, jedini zasad (Cetinje) je mlad. |

Tri vlasnikove tvrdnje:

1. **"Trešnja raste na većini mjesta"**: djelimično tačno. Stabla trešnje postoje svuda (primorje u dvorištima, centar, sjever), ali kao rasuta stabla: 785 gazdinstava u cijeloj državi (MONSTAT 2024). Model daje ocjenu 60 ili više na samo 3 do 11 % površine bilo koje opštine, a 0 u Zeti, Rožajama, Plužinama, Šavniku i Žabljaku. "Većina mjesta" važi za prisustvo, ne za dobro zemljište.
2. **"Smokva samo u centralnom dijelu i na jugu"**: tačno, uz jedan dodatak: "centralni dio" znači samo nizije (Zeta, Podgorica, Danilovgrad, Tuzi), ne i Cetinje i Nikšić. Sjever je 0 %, a primorje je najbolje.
3. **"Orah raste svugdje, ali jedno mjesto ima najbolju klimu"**: prvi dio je tačan (ocjena 60 ili više u 20 od 25 opština, visine 100 do 1000 m), drugi dio nije potvrđen. Po udjelu na vrhu su Nikšić (12 %), Cetinje, Tuzi i Podgorica (po 11 %); po 90. percentilu ocjene Podgorica 95, Nikšić 94, Petnjica 94, Plav 94, Berane 93, Bijelo Polje 93, Cetinje 93. Nema jednog mjesta. Izvori ne imenuju najbolje mjesto; imenuju sjever (Berane, Bijelo Polje, Andrijevica) kao mjesto sa najviše populacija oraha.

Upozorenje o pouzdanosti: **ni za jednu od sedam kultura ne postoje podaci po opštinama**, pa je poređenje sa stvarnošću slabo (odjeljak 4). Sve ocjene ostaju "procjena", ne "stvarni podaci".

---

## 1. Ground truth per species

### 1.1 National numbers (stvarni podatak)

MONSTAT, *Final Results of the Agricultural Census 2024*, Table 17, p. 11,
https://monstat.org/uploads/files/popis%20poljoprivrede%202024/konacni/Saop%C5%A1tenje%20PP2024_eng_1.7.2025..pdf
(taken from `docs/research/2026-11-19-new-crops-thresholds.md` section 1, not re-opened in this pass):

| Species | Holdings | Trees | Area (ha) |
|---|---|---|---|
| Cherry | 785 | 48 951 | 90.5 |
| Walnut | 513 | 18 417 | 76.9 |
| Fig | 520 | 28 925 | 50.4 |
| Pomegranate | 631 | 96 141 | 120.1 |
| Citrus (all) | 491 | 197 809 | 251.4 |
| Apricot, hazelnut | inside "Other fruit" (1 003 holdings, 267.6 ha) | | |

Mandarin production 2 987.2 t (2023), 4 392.3 t (2024): MONSTAT, *Crop production 2024*, Table 4, https://monstat.org/uploads/files/Biljna/2024/Crop%20production_2024.pdf.

### 1.2 Per opština and per species: not found

Tried this pass, all negative:
- Census 2010 book 2 "Korišćeno zemljište": the URL in the older note (`.../popis%20poljoprivrede/knjiga%202/Korisceno%20zemljiste,%20ISPRAVKA.pdf`) is only a 3-page erratum for irrigation table 2.1 (pp. 427, 445). The full book is not at the URLs I guessed (404).
- Census 2010 book 1 (https://monstat.org/userfiles/file/popis%20poljoprivrede/knjiga_I_kon.pdf, 312 pages): the species names appear only on the questionnaire form (pp. 272 ff.), no result tables.
- Census 2010 book 5 (https://monstat.org/userfiles/file/popis%20poljoprivrede/knjiga%205/V%20knjiga%20ENG%20final(1).pdf): farm typology, no species.
- Census 2024 on data.gov.me (https://data.gov.me/dataset/popis-poljoprivrede-2024-godine-konacni-rezultati): five tables, none on fruit.
- MONSTAT *Crop production 2006-2024* (https://monstat.org/uploads/files/Biljna/2006-2024/Crop%20production_2006-2024.%20final%20data.pdf): national only; of our seven only mandarins are named.
- Ministry of Agriculture strategy 2023-2028 (FAOLEX, https://faolex.fao.org/docs/pdf/mne227950.pdf): only the cover came back, not opened. Biotehnički fakultet and FAO or EU reports with opština numbers: not found.

What exists per opština is **all fruit together**: Statistical Yearbook of Montenegro 2013, "Pregled po opštinama" (https://www.monstat.org/userfiles/file/publikacije/godisnjak%202013/II%20pregled%20po%20opstinama.pdf), table 27-14, p. 243, "Orchard area and number of trees", family holdings, census 2010. Orchard area in ha, all species: Ulcinj 357.9, Bijelo Polje 245.8, Bar 244.8, Podgorica (then including Tuzi and Zeta) 111.4, Berane 79.0, Pljevlja 74.4, Danilovgrad 57.9, Herceg Novi 46.3, Nikšić 45.2, Kotor 35.9, Plužine 30.5, Šavnik 9.7, Rožaje 8.6, Mojkovac 7.5, Cetinje 7.0, Tivat 6.7, Kolašin 4.6, Plav 4.0, Andrijevica 2.1, Žabljak 0. Total 1 393.6 ha, 1 212 484 trees. Olives and citrus are separate in the census, so this table is mostly plum, apple, pear and peach.

### 1.3 Presence by species (stvarni podatak, qualitative)

| Species | Where grown | Source |
|---|---|---|
| Mandarina | around Bar and Ulcinj (main, plantations of hundreds to thousands of trees); small mixed family orchards of tens to hundreds of trees along the coast, Boka included (Baošići, Kumbor, Đenovići, Lastva Grbaljska) | Radonjić 2012, Regional Symposium on Fruit Flies, Hammamet, slides 2-4 (`C:\geosavjet-data\raw\docs\medfly_montenegro_radonjic_2012.pdf`); FreshPlaza Ulcinj articles (older note) |
| Smokva | coast and Zeta-Bjelopavlići plain; commercial orchard in Podgorica; germplasm in Bar; "almost as a rule fig or persimmon trees near mandarins" | Popović 1999; Radonjić 2012; older note |
| Nar | Bar (Dobra Voda, Tomba), Golubovci (Zeta), Jelenak (Danilovgrad), 8 000 m2 | Čizmović, Popović et al.; gov.me (older note) |
| Trešnja | trial at Ljeskopolje (Podgorica); northern genotypes (Bijelo Polje centre); on the coast only "sporadically, in backyards, of less or no economic importance" | Prenkić & Odalović 2012; Božović & Jaćimović 2013; Radonjić 2012 slide 2 |
| Orah | many populations in Berane, Bijelo Polje, Andrijevica; small in Rožaje; 245 samples from five northern opštine | Jovančević & Balijagić 2009; Jaćimović et al. 2020 |
| Kajsija | one plantation near Podgorica (Rubista); on the coast stone fruit is sporadic in backyards | Popović et al. 2021 (FreshPlaza summary); Radonjić 2012 |
| Lijeska | one young orchard near Cetinje (Hall's Giant); production "rising" | AgroReS 2024; Obradović, Acta Hortic. 1449 |

Where each fails: no source lists failures per opština. From physiology (section 2): fig, pomegranate and mandarin fail by winter cold in the whole north and on the high plateaus; walnut, cherry and apricot by bloom frost in basins; hazel by bloom frost in January to March (one Iranian study).

## 2. Climate limits against the ERA5-Land layers

Thresholds are those collected on 2026-11-19 (sources in `docs/research/2026-11-19-new-crops-thresholds.md` section 2, not re-verified here). ERA5-Land values were read from `C:\geosavjet-data\raw\climate\era5_agroclimate.tif` at town points with the same elevation levelling as the build (`layers.load_era5`, lapse 6.5 C per 1000 m, no cold-air pooling), 1991-2020. Town elevations are my approximations, not read from the DEM, so differences of a few tenths mean nothing.

| Town (m) | abs_min (mean yearly lowest Tmin, C) | Tmean Apr-Sep (C) | share of years Tmin <= -2 C after 15 Mar | after 1 Apr | after 15 Apr | Chill Portions p10 |
|---|---|---|---|---|---|---|
| Ulcinj (10) | -2.5 | 20.3 | 0.00 | 0.00 | 0.00 | 74 |
| Bar (10) | -1.8 | 21.0 | 0.00 | 0.00 | 0.00 | 70 |
| Herceg Novi (30) | -2.1 | 22.3 | 0.00 | 0.00 | 0.00 | 56 |
| Kotor (10) | -1.9 | 23.5 | 0.00 | 0.00 | 0.00 | 49 |
| Podgorica (45) | -8.9 | 21.4 | 0.09 | 0.00 | 0.00 | 74 |
| Golubovci, Zeta (45) | -6.6 | 21.8 | 0.06 | 0.00 | 0.00 | 75 |
| Danilovgrad (50) | -10.4 | 19.9 | 0.28 | 0.04 | 0.00 | 79 |
| Nikšić (640) | -16.8 | 16.3 | 0.92 | 0.57 | 0.30 | 68 |
| Cetinje (670) | -8.7 | 18.2 | 0.26 | 0.07 | 0.00 | 81 |
| Bijelo Polje (560) | -17.3 | 15.8 | 0.88 | 0.51 | 0.24 | 67 |
| Berane (680) | -18.4 | 15.6 | 0.95 | 0.65 | 0.29 | 65 |
| Andrijevica (780) | -16.0 | 15.9 | 0.88 | 0.53 | 0.26 | 67 |
| Pljevlja (770) | -20.1 | 16.1 | 0.88 | 0.48 | 0.23 | 68 |
| Plav (920) | -16.2 | 14.7 | 0.89 | 0.55 | 0.30 | 61 |
| Rožaje (1010) | -17.1 | 15.5 | 0.90 | 0.45 | 0.19 | 68 |
| Kolašin (950) | -17.8 | 14.7 | 0.97 | 0.68 | 0.35 | 63 |
| Žabljak (1450) | -19.0 | 12.3 | 1.00 | 0.93 | 0.63 | 47 |

Per crop (thresholds from the older note):

- **Smokva**: shoot damage -9.4 C, tree death about -12 C (Rutgers; ECOCROP). Every northern town has a mean yearly minimum of -16 to -20 C, and Nikšić -16.8, so cold alone excludes fig from the north and the Nikšić basin. Weak point is the metric: a mean of yearly minima should be milder than a single damaging event, yet Podgorica reads -8.9 and Danilovgrad -10.4, with a documented fig orchard at Podgorica. ERA5-Land at 11 km reads the Zeta plain cold (the config note says the same). Station minima were not read, so this stays unchecked.
- **Nar**: hardiness -11 to -14 C (UGA). Podgorica -8.9, Zeta -6.6, Danilovgrad -10.4 pass; Nikšić and the north fail. Matches the documented plantings.
- **Mandarina**: Satsuma crop loss -8 C, tree survival about -10 C (Croatian sources); profile uses -2 ideal, -5 ok on the mean-of-minima metric. Ulcinj -2.5, Bar -1.8, Kotor -1.9, Herceg Novi -2.1 pass; Zeta -6.6 and Podgorica -8.9 fail. Tivat is not in my table; its model result is 0 zones.
- **Orah**: dormant hardiness -25 to -30 C. The coldest mean yearly minimum in the table is Pljevlja -20.1, so winter cold does not limit walnut below about 1000 m. The limiting factor is bloom and leaf-out frost: 19 to 35 % of years reach -2 C after 15 April in Nikšić, Bijelo Polje, Berane, Andrijevica, Pljevlja, Plav, Rožaje, Kolašin; 0 on the coast, Podgorica, Zeta, Danilovgrad, Cetinje. Local late-leafing genotypes (early May, Jaćimović et al. 2020) are a reason not to exclude the north, but the model cap (`late_frost_cap`, `min_share` 0.5) fires only at 50 % of years, so none of these towns is capped.
- **Trešnja**: 10 % bud kill at -2.2 C, 90 % at -3.9 C (WSU, US cultivars); same cap, same gap. Chill is met everywhere (lowest Kotor 49 and Žabljak 47 CP, against a cultivar range of 30 to 70).
- **Kajsija**: blossoms -1.5 to -2.8 C; Belgrade full bloom about 25 March. Frost after 15 March: coast 0, Podgorica 0.09, Zeta 0.06, Cetinje 0.26, Danilovgrad 0.28, inland 0.88 or more. The cap at `min_share` 0.3 removes the north and Nikšić, and leaves the coast and the Zeta-Podgorica plain.
- **Lijeska**: female flowers frost from -3 C, destroyed at -5 C, bloom January to March (one Iranian study). No ERA5 layer covers January to March (`late_frost_0315` starts on 15 March), so bloom frost is not modelled.

## 3. Results from the builds

Method: every `<crop>/<opština>.bin.gz` of `C:\geosavjet-data\derived\suitability-uskoro-2026-11-19` (old, global ECOCROP ranges) and `web/public/data/suitability` (current, 2026-11-22); 20 m cells, 255 = outside the opština; share of the opština's valid cells scoring 60 or more, 80 or more, and the median score. One cell = 0.04 ha. Nothing was written to repo data.

Cell format in the tables: `% at >= 60 / % at >= 80 / median`. Medians are 0 in most opštine because more than half of each opština is steep (slope ok limit 25 degrees), built-up or otherwise scored 0; a median of 55 (Ulcinj smokva, nar, mandarina) is the forest cap (WorldCover tree cover, max 55, new crops only), so the typical Ulcinj cell is tree-covered. Read the share columns, not the median.

**CURRENT published grid: share of opština area scoring >= 60 / >= 80 (%), and median score**

| Opština | tresnja | kajsija | orah | lijeska | smokva | nar | mandarina |
|---|---|---|---|---|---|---|---|
| Herceg Novi | 4.7 / 3.2 / 10 | 2.8 / 2.3 / 0 | 4.8 / 3.5 / 10 | 3.4 / 2.0 / 0 | 1.4 / 0.9 / 0 | 0.9 / 0.8 / 0 | 0.3 / 0.0 / 0 |
| Kotor | 7.8 / 5.1 / 11 | 3.8 / 3.4 / 0 | 7.9 / 6.8 / 9 | 6.4 / 3.7 / 2 | 3.7 / 2.8 / 0 | 2.3 / 1.1 / 0 | 0.3 / 0.2 / 0 |
| Tivat | 9.0 / 6.1 / 14 | 3.4 / 2.4 / 16 | 6.9 / 4.3 / 10 | 5.0 / 2.1 / 7 | 4.6 / 2.7 / 29 | 1.1 / 0.0 / 2 | 0.0 / 0.0 / 0 |
| Budva | 5.3 / 4.1 / 10 | 4.9 / 3.6 / 7 | 5.9 / 4.7 / 9 | 5.1 / 3.5 / 5 | 2.8 / 2.6 / 0 | 2.8 / 2.5 / 0 | 2.3 / 2.1 / 0 |
| Bar | 7.4 / 3.9 / 22 | 6.6 / 5.3 / 16 | 7.7 / 6.0 / 21 | 6.3 / 2.8 / 13 | 5.9 / 5.1 / 0 | 4.6 / 2.3 / 0 | 1.9 / 1.2 / 0 |
| Ulcinj | 7.0 / 3.1 / 12 | 7.2 / 5.2 / 12 | 4.7 / 3.1 / 8 | 3.4 / 1.0 / 6 | 25.7 / 24.7 / 55 | 24.0 / 16.5 / 55 | 19.3 / 5.7 / 55 |
| Podgorica | 11.1 / 5.3 / 0 | 1.5 / 0.4 / 0 | 10.8 / 8.7 / 0 | 8.3 / 3.0 / 0 | 6.5 / 5.2 / 0 | 7.2 / 4.5 / 0 | 0.0 / 0.0 / 0 |
| Zeta | 0.3 / 0.0 / 9 | 0.6 / 0.0 / 9 | 0.3 / 0.1 / 6 | 0.1 / 0.0 / 4 | 40.0 / 39.6 / 55 | 39.9 / 39.4 / 55 | 0.0 / 0.0 / 0 |
| Tuzi | 10.8 / 4.0 / 22 | 3.6 / 0.1 / 13 | 11.3 / 8.7 / 17 | 8.1 / 1.5 / 9 | 28.6 / 25.5 / 3 | 26.8 / 24.0 / 0 | 0.0 / 0.0 / 0 |
| Danilovgrad | 8.0 / 5.6 / 37 | 0.0 / 0.0 / 24 | 7.0 / 5.3 / 23 | 5.0 / 2.5 / 16 | 0.7 / 0.1 / 0 | 7.0 / 0.2 / 0 | 0.0 / 0.0 / 0 |
| Cetinje | 10.2 / 7.4 / 31 | 1.3 / 1.0 / 0 | 11.3 / 8.7 / 35 | 6.3 / 3.7 / 7 | 0.8 / 0.6 / 0 | 0.4 / 0.2 / 0 | 0.0 / 0.0 / 0 |
| Nikšić | 11.1 / 7.6 / 4 | 0.0 / 0.0 / 0 | 12.0 / 10.2 / 5 | 7.4 / 4.8 / 0 | 0.0 / 0.0 / 0 | 0.0 / 0.0 / 0 | 0.0 / 0.0 / 0 |
| Bijelo Polje | 7.0 / 5.1 / 0 | 0.0 / 0.0 / 0 | 7.5 / 5.7 / 0 | 5.7 / 4.3 / 0 | 0.0 / 0.0 / 0 | 0.0 / 0.0 / 0 | 0.0 / 0.0 / 0 |
| Berane | 7.9 / 6.5 / 0 | 0.0 / 0.0 / 0 | 8.1 / 7.1 / 0 | 6.3 / 5.0 / 0 | 0.0 / 0.0 / 0 | 0.0 / 0.0 / 0 | 0.0 / 0.0 / 0 |
| Pljevlja | 6.5 / 4.2 / 0 | 0.0 / 0.0 / 0 | 6.4 / 2.7 / 0 | 3.0 / 2.1 / 0 | 0.0 / 0.0 / 0 | 0.0 / 0.0 / 0 | 0.0 / 0.0 / 0 |
| Rožaje | 0.2 / 0.1 / 0 | 0.0 / 0.0 / 0 | 0.3 / 0.1 / 0 | 0.1 / 0.0 / 0 | 0.0 / 0.0 / 0 | 0.0 / 0.0 / 0 | 0.0 / 0.0 / 0 |
| Plav | 3.1 / 1.7 / 0 | 0.0 / 0.0 / 0 | 3.3 / 2.3 / 0 | 0.4 / 0.1 / 0 | 0.0 / 0.0 / 0 | 0.0 / 0.0 / 0 | 0.0 / 0.0 / 0 |
| Gusinje | 8.6 / 2.2 / 0 | 0.0 / 0.0 / 0 | 9.0 / 5.7 / 0 | 0.0 / 0.0 / 0 | 0.0 / 0.0 / 0 | 0.0 / 0.0 / 0 | 0.0 / 0.0 / 0 |
| Andrijevica | 2.5 / 1.9 / 0 | 0.0 / 0.0 / 0 | 2.7 / 2.2 / 0 | 1.7 / 1.2 / 0 | 0.0 / 0.0 / 0 | 0.0 / 0.0 / 0 | 0.0 / 0.0 / 0 |
| Petnjica | 5.7 / 4.1 / 0 | 0.0 / 0.0 / 0 | 6.1 / 4.6 / 0 | 3.8 / 2.4 / 0 | 0.0 / 0.0 / 0 | 0.0 / 0.0 / 0 | 0.0 / 0.0 / 0 |
| Mojkovac | 2.7 / 2.0 / 0 | 0.0 / 0.0 / 0 | 2.8 / 2.3 / 0 | 2.1 / 1.6 / 0 | 0.0 / 0.0 / 0 | 0.0 / 0.0 / 0 | 0.0 / 0.0 / 0 |
| Kolašin | 0.8 / 0.4 / 0 | 0.0 / 0.0 / 0 | 1.1 / 0.5 / 0 | 0.4 / 0.3 / 0 | 0.0 / 0.0 / 0 | 0.0 / 0.0 / 0 | 0.0 / 0.0 / 0 |
| Šavnik | 0.0 / 0.0 / 0 | 0.0 / 0.0 / 0 | 0.1 / 0.1 / 0 | 0.0 / 0.0 / 0 | 0.0 / 0.0 / 0 | 0.0 / 0.0 / 0 | 0.0 / 0.0 / 0 |
| Žabljak | 0.0 / 0.0 / 0 | 0.0 / 0.0 / 0 | 0.1 / 0.1 / 0 | 0.1 / 0.1 / 0 | 0.0 / 0.0 / 0 | 0.0 / 0.0 / 0 | 0.0 / 0.0 / 0 |
| Plužine | 0.0 / 0.0 / 0 | 0.0 / 0.0 / 0 | 0.3 / 0.2 / 0 | 0.1 / 0.1 / 0 | 0.0 / 0.0 / 0 | 0.0 / 0.0 / 0 | 0.0 / 0.0 / 0 |

**OLD uskoro grid: share of opština area scoring >= 60 / >= 80 (%), and median score**

| Opština | tresnja | kajsija | orah | lijeska | smokva | nar | mandarina |
|---|---|---|---|---|---|---|---|
| Herceg Novi | 43.0 / 13.7 / 45 | 48.8 / 42.9 / 55 | 49.1 / 43.1 / 57 | 44.8 / 23.8 / 44 | 43.6 / 36.6 / 43 | 27.8 / 5.5 / 43 | 15.4 / 2.5 / 15 |
| Kotor | 40.1 / 11.9 / 40 | 46.8 / 40.6 / 47 | 47.6 / 36.0 / 51 | 43.2 / 15.7 / 38 | 26.2 / 21.4 / 0 | 25.0 / 8.3 / 30 | 19.6 / 4.1 / 0 |
| Tivat | 50.6 / 20.0 / 61 | 53.2 / 47.5 / 74 | 53.9 / 49.6 / 78 | 46.8 / 0.0 / 55 | 53.4 / 48.7 / 76 | 47.4 / 2.0 / 57 | 22.7 / 0.0 / 39 |
| Budva | 37.6 / 21.7 / 25 | 40.4 / 33.8 / 29 | 41.6 / 36.3 / 32 | 35.6 / 8.6 / 21 | 41.0 / 35.3 / 30 | 35.5 / 12.6 / 29 | 23.9 / 11.6 / 22 |
| Bar | 41.5 / 15.4 / 32 | 43.4 / 27.4 / 36 | 45.5 / 40.7 / 42 | 38.9 / 4.6 / 27 | 45.1 / 40.3 / 40 | 38.4 / 11.7 / 38 | 31.8 / 7.8 / 34 |
| Ulcinj | 63.7 / 15.4 / 71 | 64.8 / 34.0 / 76 | 66.5 / 63.3 / 94 | 57.2 / 0.8 / 65 | 66.2 / 62.4 / 93 | 64.5 / 33.4 / 74 | 63.4 / 19.2 / 70 |
| Podgorica | 32.6 / 0.6 / 38 | 47.1 / 12.8 / 54 | 34.3 / 22.8 / 36 | 48.7 / 17.2 / 58 | 12.8 / 9.0 / 0 | 21.2 / 3.9 / 0 | 1.2 / 0.3 / 0 |
| Zeta | 59.7 / 0.0 / 64 | 62.7 / 0.0 / 66 | 63.3 / 62.9 / 89 | 46.2 / 0.0 / 57 | 63.3 / 61.1 / 86 | 63.2 / 44.5 / 76 | 58.2 / 39.2 / 72 |
| Tuzi | 46.8 / 0.3 / 58 | 59.3 / 10.3 / 63 | 52.5 / 43.4 / 63 | 44.6 / 9.7 / 56 | 36.3 / 27.8 / 8 | 44.3 / 11.3 / 27 | 13.5 / 3.5 / 0 |
| Danilovgrad | 48.2 / 2.3 / 57 | 65.4 / 18.7 / 73 | 49.0 / 34.3 / 58 | 66.4 / 18.4 / 72 | 1.9 / 0.1 / 0 | 28.9 / 0.9 / 0 | 0.0 / 0.0 / 0 |
| Cetinje | 48.3 / 5.6 / 59 | 59.1 / 48.4 / 78 | 47.6 / 27.8 / 58 | 56.7 / 31.4 / 71 | 17.9 / 14.3 / 0 | 15.2 / 1.3 / 13 | 5.3 / 0.7 / 0 |
| Nikšić | 22.9 / 0.3 / 47 | 65.7 / 45.7 / 77 | 11.9 / 0.9 / 37 | 72.6 / 58.1 / 82 | 0.1 / 0.1 / 0 | 0.4 / 0.0 / 0 | 0.0 / 0.0 / 0 |
| Bijelo Polje | 8.7 / 0.0 / 38 | 41.5 / 14.5 / 53 | 0.0 / 0.0 / 20 | 56.2 / 48.2 / 75 | 0.0 / 0.0 / 0 | 0.0 / 0.0 / 0 | 0.0 / 0.0 / 0 |
| Berane | 5.4 / 0.0 / 23 | 28.0 / 13.3 / 29 | 0.0 / 0.0 / 12 | 42.7 / 35.6 / 39 | 0.0 / 0.0 / 0 | 0.0 / 0.0 / 0 | 0.0 / 0.0 / 0 |
| Pljevlja | 4.2 / 0.0 / 41 | 52.0 / 17.5 / 61 | 0.0 / 0.0 / 11 | 65.7 / 59.2 / 91 | 0.0 / 0.0 / 0 | 0.0 / 0.0 / 0 | 0.0 / 0.0 / 0 |
| Rožaje | 0.5 / 0.0 / 31 | 29.8 / 4.5 / 40 | 0.0 / 0.0 / 16 | 50.5 / 42.8 / 61 | 0.0 / 0.0 / 0 | 0.0 / 0.0 / 0 | 0.0 / 0.0 / 0 |
| Plav | 3.5 / 0.0 / 8 | 9.5 / 5.9 / 9 | 0.1 / 0.0 / 9 | 27.1 / 18.2 / 12 | 0.0 / 0.0 / 0 | 0.0 / 0.0 / 0 | 0.0 / 0.0 / 0 |
| Gusinje | 15.5 / 0.0 / 0 | 19.8 / 15.8 / 0 | 13.7 / 0.0 / 0 | 26.9 / 22.6 / 0 | 0.0 / 0.0 / 0 | 0.0 / 0.0 / 0 | 0.0 / 0.0 / 0 |
| Andrijevica | 4.8 / 0.0 / 11 | 15.9 / 8.5 / 13 | 0.0 / 0.0 / 9 | 30.6 / 23.8 / 15 | 0.0 / 0.0 / 0 | 0.0 / 0.0 / 0 | 0.0 / 0.0 / 0 |
| Petnjica | 4.8 / 0.0 / 35 | 33.7 / 10.4 / 51 | 0.0 / 0.0 / 18 | 61.9 / 54.4 / 91 | 0.0 / 0.0 / 0 | 0.0 / 0.0 / 0 | 0.0 / 0.0 / 0 |
| Mojkovac | 0.7 / 0.0 / 21 | 13.4 / 5.6 / 28 | 0.0 / 0.0 / 8 | 44.9 / 36.0 / 45 | 0.0 / 0.0 / 0 | 0.0 / 0.0 / 0 | 0.0 / 0.0 / 0 |
| Kolašin | 1.8 / 0.0 / 7 | 14.5 / 5.9 / 8 | 0.8 / 0.0 / 6 | 30.5 / 22.9 / 9 | 0.0 / 0.0 / 0 | 0.0 / 0.0 / 0 | 0.0 / 0.0 / 0 |
| Šavnik | 0.1 / 0.0 / 26 | 17.2 / 5.2 / 38 | 0.0 / 0.0 / 19 | 59.0 / 50.6 / 80 | 0.0 / 0.0 / 0 | 0.0 / 0.0 / 0 | 0.0 / 0.0 / 0 |
| Žabljak | 0.4 / 0.0 / 28 | 8.5 / 0.7 / 42 | 0.0 / 0.0 / 18 | 63.2 / 57.2 / 86 | 0.0 / 0.0 / 0 | 0.0 / 0.0 / 0 | 0.0 / 0.0 / 0 |
| Plužine | 0.8 / 0.0 / 27 | 22.1 / 6.1 / 40 | 0.0 / 0.0 / 14 | 54.0 / 46.9 / 72 | 0.0 / 0.0 / 0 | 0.0 / 0.0 / 0 | 0.0 / 0.0 / 0 |


### 3.1 What changed from old to current (area at >= 60, national, ha)

| Crop | Old (global ECOCROP) | Current (regional limits) | National plantation area, MONSTAT 2024 |
|---|---|---|---|
| Trešnja | 257 882 | 85 103 | 90.5 ha |
| Kajsija | 563 544 | 11 472 | not listed |
| Orah | 222 769 | 88 148 | 76.9 ha |
| Lijeska | 727 384 | 56 407 | not listed |
| Smokva | 114 205 | 32 215 | 50.4 ha |
| Nar | 125 186 | 32 936 | 120.1 ha |
| Mandarina | 64 624 | 6 412 | 251.4 ha (all citrus) |

Suitable land is not planted land, but the gap is 25 to 1 100 times, so "good area" must never be quoted as a plantation potential. The old grid is clearly wrong in the north (lijeska 63 % at Žabljak, 1 450 m; orah 0 in the whole north although walnut populations are documented there); the current grid removed those.

### 3.2 Top 3 opštine (current grid)

| Crop | By area at >= 60 (ha) | By share of opština at >= 60 (%) |
|---|---|---|
| Trešnja | Nikšić 23 762, Podgorica 10 907, Cetinje 9 118 | Nikšić 11.1, Podgorica 11.1, Tuzi 10.8 |
| Kajsija | Bar 3 316, Ulcinj 1 856, Podgorica 1 464 | Ulcinj 7.2, Bar 6.6, Budva 4.9 |
| Orah | Nikšić 25 575, Podgorica 10 633, Cetinje 10 105 | Nikšić 12.0, Cetinje 11.3, Tuzi 11.3 |
| Lijeska | Nikšić 15 704, Podgorica 8 163, Cetinje 5 661 | Podgorica 8.3, Tuzi 8.1, Nikšić 7.4 |
| Smokva | Tuzi 6 922, Ulcinj 6 641, Podgorica 6 419 | Zeta 40.0, Tuzi 28.6, Ulcinj 25.7 |
| Nar | Podgorica 7 099, Tuzi 6 489, Ulcinj 6 204 | Zeta 39.9, Tuzi 26.8, Ulcinj 24.0 |
| Mandarina | Ulcinj 5 001, Bar 975, Budva 283 | Ulcinj 19.3, Budva 2.3, Bar 1.9 |

Region totals (area at >= 60 as share of region; coast = 6 primorskih opština, centre = Podgorica, Zeta, Tuzi, Danilovgrad, Cetinje, Nikšić, north = the other 13):

| Crop | Coast | Centre | North |
|---|---|---|---|
| Trešnja | 6.9 % | 10.3 % | 3.4 % |
| Kajsija | 5.2 % | 0.8 % | 0 |
| Orah | 6.6 % | 10.8 % | 3.6 % |
| Lijeska | 5.2 % | 7.0 % | 2.1 % |
| Smokva | 7.8 % | 4.2 % | 0 |
| Nar | 6.6 % | 4.8 % | 0 |
| Mandarina | 4.3 % | 0 | 0 |

### 3.3 Altitude gradient (current grid, share of cells at >= 60 per elevation band, Copernicus 20 m DEM)

Bands in m: 0-100, 100-200, 200-300, 300-400, 400-500, 500-600, 600-800, 800-1000, over 1000 (all above 1000 are 0 for every crop; bands under 2 500 cells omitted).

| Crop | 0-100 | 100-200 | 200-300 | 300-400 | 400-500 | 500-600 | 600-800 | 800-1000 |
|---|---|---|---|---|---|---|---|---|
| Trešnja | 1 | 18 | 19 | 15 | 13 | 15 | 21 | 16 |
| Kajsija | 1 | 11 | 12 | 4 | 3 | 2 | 1 | 0 |
| Orah | 0 | 12 | 20 | 16 | 14 | 16 | 22 | 18 |
| Lijeska | 0 | 6 | 19 | 15 | 13 | 15 | 22 | 6 |
| Smokva | 28 | 12 | 13 | 4 | 0 | 0 | 0 | 0 |
| Nar | 32 | 12 | 7 | 0 | 0 | 0 | 0 | 0 |
| Mandarina | 7 | 2 | 0 | 0 | 0 | 0 | 0 | 0 |

Reading: smokva, nar and mandarina fall with altitude as the sources say (fig 0 above 400 m, pomegranate 0 above 300 m, mandarin about 0 above 200 m). Trešnja, orah and lijeska are flat between 100 and 1000 m (about 13 to 22 %), which is the "grows nearly everywhere" the owner sees; the cut at 1000 m is the elevation ok limit written in the config (procjena, not a measurement). Kajsija is a coastal and lowland crop in the model with no support for that in the sources. Trešnja and orah score only 0 to 1 % below 100 m (warmth above the ideal and ok range, ERA5 Tmean Apr-Sep 20 to 23.5 C against ideal 14-20, ok 11-24), while Radonjić (2012) says the coast only has backyard trees: consistent.

## 4. Model against Montenegrin ground truth

Rank correlation, where numbers exist: Spearman between area at >= 60 (ha) and census-2010 orchard area (ha, all fruit species together), n = 21 units (Podgorica merged with Tuzi and Zeta, Berane with Petnjica, Plav with Gusinje, because the 2010 table has no later opštine): trešnja 0.56, kajsija 0.43, orah 0.58, lijeska 0.63, smokva 0.46, nar 0.48, mandarina 0.42. This is a weak test: the denominator is all fruit (mostly plum and apple in the north), no species-level count exists, and n = 21. Values of about 0.4 to 0.6 show a positive link, not validation. No p-values or intervals were computed (no statistics library, and the proxy is too crude to deserve one).

Plain agree or disagree with the presence sources of section 1.3:

| Crop | Source says | Model says | Agree? |
|---|---|---|---|
| Mandarina | main area Ulcinj and Bar; small orchards along whole coast incl. Boka | Ulcinj 19 %, Bar 1.9 %, Budva 2.3 %, Kotor 0.3 %, Herceg Novi 0.3 %, Tivat 0, Podgorica and Zeta 0 | Ulcinj and Bar: yes. Boka: **no**, the model gives almost nothing where mandarins are recorded (Tivat has 0 zones, Herceg Novi 64 ha good with a cold factor 0.67 in its zones). Bar is low (1.9 %) because of steep and tree-covered land; its 975 ha is still second. |
| Smokva | coast, Zeta-Bjelopavlići, Podgorica orchard, Bar | Zeta 40, Tuzi 29, Ulcinj 26, Podgorica 6.5, Bar 5.9, Kotor 3.7, Tivat 4.6; 0 in the north and Nikšić | Yes. Danilovgrad 1 % is a doubt (documented pomegranate there, fig not documented). |
| Nar | Bar, Golubovci, Danilovgrad (Jelenak), Podgorica region | Zeta 40, Tuzi 27, Ulcinj 24, Podgorica 7.2, Danilovgrad 6.9, Bar 4.6 | Yes, all three sites are in the list. |
| Orah | north (Berane, Bijelo Polje, Andrijevica) has the most populations; Rožaje small | Nikšić 12, Cetinje 11, Tuzi 11, Podgorica 11; Berane 8, Bijelo Polje 8, Andrijevica 3, Rožaje 0 | **Partly.** The model puts the centre first; the sources put the north first. The model's Rožaje 0 agrees with "small". |
| Trešnja | Podgorica (trial), northern genotypes; coast backyards only | Podgorica 11, Tuzi 11, Nikšić 11, Cetinje 10; Berane 8, Bijelo Polje 7; coast 5 to 9 | Mostly yes; the coast value (5 to 9 %) is higher than "sporadic backyards" suggests. |
| Kajsija | one plantation near Podgorica; coast sporadic | Ulcinj 7, Bar 7, Budva 5; Podgorica 1.5; Danilovgrad 0 | **No.** The only documented site scores 1.5 %. |
| Lijeska | one young orchard near Cetinje; wild everywhere | Podgorica 8, Tuzi 8, Nikšić 7, Cetinje 6; north 0 to 6 | Cannot be judged: one site, and the model's headline is dominated by whatever is not steep. |

## 5. The owner's three claims

**1. "Trešnja grows in most places": partly true.**
- For presence: true. Cherries are in family orchards and backyards on the coast (Radonjić 2012), in the Podgorica trial (Prenkić & Odalović 2012), in the north (Božović & Jaćimović 2013). 785 holdings and 48 951 trees nationally (MONSTAT 2024).
- For good land: false. The model's 60-or-more area is 3.4 % of the north, 10.3 % of the centre, 6.9 % of the coast, and it is 0 in Zeta (too warm), Rožaje, Plužine, Šavnik, Žabljak (the last three by an `exclude_municipalities` rule from the 2026-11-19 research).
- Climate: chill is met everywhere (Section 2). Spring frost after 15 April hits 19 to 30 % of years in the north valleys and Nikšić, 0 in the centre-south and coast.

**2. "Smokva only in the central region and the south": true.**
- Winter cold: mean yearly minimum -16 to -20 C in every northern town and -16.8 in Nikšić, against shoot damage at -9.4 and tree death at -12 C.
- Model: 0 % at >= 60 in all 13 northern opštine and Nikšić; Cetinje and Danilovgrad about 1 %.
- Sources: coast, Zeta-Bjelopavlići, Podgorica, Bar (Popović 1999, Radonjić 2012).
- Refinement: "central" must be read as the low plain (Zeta, Podgorica, Danilovgrad, Tuzi); the Nikšić and Cetinje plateaus fail by cold and altitude. Honest caveat: the minima are ERA5-Land, not station data.

**3. "Orah grows anywhere, but one place has the best climate": first half true, second half not supported.**
- Anywhere: score >= 60 in 20 of 25 opštine and across 100 to 1 000 m (12 to 22 % per band).
- Best place: no single answer. By share at >= 60: Nikšić 12.0, Cetinje 11.3, Tuzi 11.3, Podgorica 10.8 (within about 1 point of each other). By 90th percentile of non-zero scores: Podgorica 95, Nikšić 94, Petnjica 94, Plav 94, Berane 93, Bijelo Polje 93, Cetinje 93. These differences are within noise of the 20 m terrain and the soil layer.
- Climate alone (section 2): winter cold never limits (Pljevlja -20.1 vs -25 to -30 dormant hardiness). Frost at leaf-out separates the places: 0 % of years after 15 April in Podgorica, Zeta, Danilovgrad, Cetinje and the coast, but 19 to 35 % in Nikšić and the north. By this measure the coast-centre is safest, yet the sources place the walnut tradition in the north (Berane, Bijelo Polje, Andrijevica), where late-leafing genotypes exist.
- Nikšić leads the model although 30 % of its years have frost after 15 April: this is the cap gap (Section 6).
- If the owner has a particular place in mind, no data read here supports naming it.

## 6. Verdict and exact profile changes per crop

Every number below is a procjena unless a source is named; the profile as a whole waits for the agronomist ("privremene težine, čeka potvrdu agronoma").

**Mandarina: ready to show, label "procjena".**
- Ulcinj and Bar agree with Radonjić 2012 and the press. The 0-zone result in Tivat and the 0.3 % in Herceg Novi and Kotor disagree with Boka orchards. Likely cause: the ERA5 cell at the Boka reads colder than the shore (Herceg Novi zone cold factor 0.67). No parameter change is proposed because no station minimum was read; first compare ERA5 abs_min of the Boka cell with ZHMS data for Tivat or Herceg Novi. Until then say in the popup that Boka is probably under-rated.

**Smokva: ready to show.**
- No change. Watch item: Danilovgrad cold factor 0.66 and the metric problem in section 2 (mean yearly minimum against a single-event threshold).

**Nar: ready to show.**
- No change. All three documented sites are in the model's good list.

**Orah: needs this profile change.**
- `late_frost_cap.min_share` 0.5 -> 0.3 (procjena). Sources behind the direction (not the number): walnut open buds, flowers and leaves do not tolerate frost (ECOCROP via `varieties.json`, Hungarian review in the older note); late-leafing genotypes exist because late frost is the real risk (Jaćimović et al. 2020). The number 0.3 is copied from kajsija; **unsourced**. Effect, from the table above: Nikšić (0.30), Berane (0.29), Plav (0.30), Kolašin (0.35) sit on the edge, so expect the Nikšić lead to shrink; run the build and look before accepting. Do not touch `abs_min` (ideal -20, ok -26): the dormant hardiness -25 to -30 C is sourced and the coldest town is -20.1.
- Keep the 2026-11-19 elevation range (ideal 200-900, ok to 1100).

**Trešnja: needs this profile change.**
- Same: `late_frost_cap.min_share` 0.5 -> 0.3 (procjena, unsourced number). Source for the direction: 10 % bud kill at -2.2 C (WSU, `varieties.json`). Cherry in the Zeta plain probably blooms before 15 April (procjena), so the 15 April window flatters the lowlands (no source on Montenegrin bloom dates).

**Kajsija: not reliable, keep hidden.**
- The only documented plantation (Podgorica) gets 1.5 % and Danilovgrad 0; the best opštine are on the coast, where the sources say stone fruit is sporadic. No Montenegrin bloom date or frost record exists in the sources read. A fix would need a bloom date for the Zeta-Podgorica basin and station data; neither is available.

**Lijeska: not reliable, keep hidden until a bloom-frost layer exists.**
- Needed: a late-frost index for January to March (new ERA5 layer, window before 15 March), a summer-rain or irrigation flag (Belgrade study: precipitation drives nut size), and a Montenegrin presence point beyond one young orchard. None of these exists. Wild hazel makes any climate map look "good" almost everywhere (region shares 5.2 / 7.0 / 2.1 %).

## 7. Limitations

- No per-opština, per-species data was found in any source; every "agree" in section 4 rests on a few named sites and one qualitative review.
- Section 1 national figures and section 2 thresholds were taken from the 2026-11-19 research note and not re-opened; only the Radonjić 2012 slides and the 2010 yearbook table were read for this pass.
- ERA5-Land is 11 km; mean yearly minima read cold on the Zeta plain and the Boka. No station minima (ZHMS) were read. The town table uses my approximate elevations and no cold-air pooling, while the build adds up to 3 C pooling to late-frost indices (`layers.POOL_DROP_C`), so build frost shares differ from the table.
- Scores of 55 are the forest cap; "good" excludes tree-covered land by construction, so shares at >= 60 are lower than the climate alone would give, especially in the forested north.
- The elevation, warmth and frost-share limits in the profiles are procjena. The orchard-area correlation uses all fruit as the proxy and n = 21.
- Census 2010 orchard figures are estimates for family holdings (MONSTAT methodology) and Tuzi, Zeta, Petnjica and Gusinje did not exist as opštine then.