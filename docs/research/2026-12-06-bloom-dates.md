# Full-bloom dates and sites for the fruit frost windows (b1c)

Date: 2026-12-06. This note gives every fruit frost block in `data-prep/config/crops.json` a sourced bloom date with
the elevation of the site where it was observed. The elevation shift (Hopkins, 3.3 days per 100 m, commit 7e8b5d5)
moves the window from that site to each cell. Downloads and extracted text are in
`C:\geosavjet-data\raw\research\b1c-dates\`; Šebek 2016 and the Montenegrin plum/apple papers from the earlier
research are in `C:\geosavjet-data\raw\research\me-fruit\`.

Marks: **O** = read in the original (PDF text), **S** = read only in a search summary, abstract or secondary citation,
**procjena** = our estimate. Quotes are verbatim from the extracted PDF text; diacritics lost in extraction are
restored only where the name is certain (e.g. "Milošević").

## 1. Result per crop

| crop | window start before | window start now | ref site, elevation before | ref site, elevation now | marks (window / ref) |
|---|---|---|---|---|---|
| šljiva | 30 March (Trnovača, earliest landrace) | **7 April** (mean of 20 cultivars) | 979 m | **876 m** (mean of the 20 trees) | O / O |
| jabuka | 15 April (config v1) | 15 April (now sourced) | 300 m (procjena) | **396 m** (Gornja Gorevnica, Čačak) | S / procjena |
| kruška | 15 April (config v1) | 15 April, kept | 300 m (procjena) | 300 m, kept | procjena / procjena |
| trešnja | 15 April (config v1) | **17 April** (Burlat, Sarajevo) | 300 m (procjena) | **600 m** (Butmir) | S / S |
| orah | 15 April (config v1) | 15 April, kept (leafing) | 300 m (procjena) | **580 m** (Bijelo Polje) | procjena / procjena |
| kajsija | 11 March (Plantaže peach) | 11 March, kept | 42 m | 42 m, kept | procjena / procjena |

End stays 30 June for all (no source says otherwise). Threshold temperatures are unchanged.

## 2. Šljiva (plum)

| cultivar | site | elevation | years | full bloom | source | mark |
|---|---|---|---|---|---|---|
| 20 autochthonous cultivars, north Montenegro (mean of cultivar means) | 20 sampled trees, 601-1180 m | mean 875.7 m | 2010-2013 | **7 April** (day 97.2; median 6 April) | Šebek 2016, Table 1 | O (our mean) |
| Trnovača (P. insititia, earliest) | 19°20'E 42°38'N | 979 m | 2010-2013 | 30 March | Šebek 2016, Table 1 | O |
| Dupljanka (latest) | 19°59'E 43°02'N | 1180 m | 2010-2013 | 18 April | Šebek 2016, Table 1 | O |
| Stanley | Radmilovac, Belgrade, 44°45'N 20°35'E | 112 m | 2013-2017 | 6 April | Milatović et al. 2019, Table 2 | O |
| Čačanska lepotica, rodna | Troyan, Bulgaria | 420 m | 2019-2022 | (bloom onset 28 March to 7 April) | Stefanova et al. 2024 | O (onset only, not used) |

Sources:
- Šebek G. 2016. The phenological and pomological traits of autochthonous plum cultivars in the area of North
  Montenegro. *Acta Sci. Pol. Hortorum Cultus* 15(4): 45-63. https://czasopisma.up.lublin.pl/asphc/article/download/2460/1732/9024
  - Method: "full flowering was accepted when at least 80% of the flowers bloomed"
  - "The full flowering stage lasted from 30th March (Trnovaca) to 18th April (Dupljanka')"
  - Table 1 row: "Trnovaca 19°20'E 42°38'N 979 ... 26.03. d 30.03 d 07.04 d"
  - Assortment: "The cultivars include Pozegaca (35%), foreign standard and introduction newly bred cultivars (15%) and
    autochthonous (local, primitive) cultivars (50%), and their fruit is typically used for brandy production."
- Milatović D., Đurović D., Zec G., Radović A., Boškov Đ. 2019. Evaluation of late plum cultivars in the region of
  Belgrade (Serbia). *Acta Sci. Pol. Hortorum Cultus* 18(1): 67-74, doi:10.24326/asphc.2019.1.7
  - Site: "Experimental Station "Radmilovac" of the Faculty of Agriculture in Belgrade (44°45'N, 20°35'E, 112 m a.s.l.)
    during the period of five years (2013-2017)"
  - Table 2 row: "`Stanley' (control) 4th April 6th April 13th April"
- Stefanova B., Minkov P., Popski G., Mihova T. 2024. Changes in phenology of Serbian plum varieties ... Bulgaria.
  *Sci. Papers Ser. B Horticulture* 68(1). https://horticulturejournal.usamv.ro/pdf/2024/issue_1/Art21.pdf
  (Troyan "altitude 420 m"; bloom onset only; not used.)

**Choice and why.** The window now starts at the **mean full bloom of all 20 cultivars in Šebek's Table 1 (7 April),
at the mean elevation of the same 20 trees (876 m)**. Half of Montenegrin plums are autochthonous cultivars (Šebek's own
assortment sentence), so the table mean describes what is planted. Trnovača is one P. insititia landrace and the
earliest of the 20, so it overstated frost for the typical tree. With a linear elevation shift, the mean date belongs at
the mean elevation, so the pair stays consistent. Požegača (35 %) and the Čačak cultivars have no Montenegrin date. The
Stanley date at Belgrade (6 April, 112 m) is shown as a cross-check only; see section 8 for what it says about the rate.

## 3. Jabuka (apple)

| cultivar | site | elevation | years | date | source | mark |
|---|---|---|---|---|---|---|
| apple in general, "usual" years | Čačak region (Milošević 1997, cited) | not stated (citing paper's orchard 396 m) | not stated | **bloom 15 April to 10 May** | Glišić et al. 2024, citing Milošević 1997 | S |
| Idared | Gornja Gorevnica near Čačak | 396 m | 2014 only (early year) | full bloom 4 April | Glišić et al. 2024, Table 1 | O |
| 14 autochthonous cultivars, north Montenegro | Pljevlja, Žabljak, Mojkovac, Petnjica, Rožaje | not stated | 2008-2009 | descriptor scores only, "most flower late" | Božović et al. 2015 | O (no date) |

Sources:
- Glišić I., Ilić R., Milošević T., Paunović G. 2024. Phenology and fruit characteristics of autochthonous apple
  cultivars. *2nd International Symposium on Biotechnology*, Proceedings: 147-154, doi:10.46793/SBT29.19IG.
  https://scidar.kg.ac.rs/bitstream/123456789/20660/1/19-Gli%c5%a1i%c4%87%20et%20al.%2c%202024.pdf
  - Site: "The experiment was conducted in 2014 in an apple orchard in the village of Gornja Gorevnica, 9 km northwest of
    Cacak (...; 396 m above sea level)."
  - Table 1 row: "`Idared' March 30 April 04 April 15 17"
  - "Under our conditions, when the years are with usual climatic factors, the apple blossoms from April 15 to May 10,
    according to Milošević (1997). However, it can be seen from Table 1 that the cultivars started flowering much
    earlier, which may be a consequence of the climatic conditions in the year of the study."
- Božović Đ., Jaćimović V., Lazović B., Adakalić M. 2015. Fenološke i pomološke osobine autohtonih sorti jabuke na
  području sjeverne Crne Gore. *Agroznanje* 16(2): 163-171.
  https://scindeks-clanci.ceon.rs/data/pdf/2233-0070/2015/2233-00701502163B.pdf
  - "Najveći broj ispitivanih sorti cvjeta kasno (Tab.1)."
  - "Ipak na većim nadmorskim visinama, što je karekteristika ovog područja, postoji mogućnost pojave mraza u toku
    cvjetanja pa je sigurnije gajiti sorte koje kasno cvjetaju (Šebek, 2011)."

**Choice.** 15 April stays, now with a source: it is the onset of apple bloom in usual years in the Čačak region. The
apple 10 % kill at first bloom equals the full-bloom value (-2.2 C, Penn State), so starting at onset is right. The
reference elevation is the only stated site of the citing paper (396 m, procjena: Milošević 1997 itself was not read).
The 2014 Idared value (4 April) is from one early year; Milatović 2019 shows 2014 as the earliest of five years in
Belgrade (plum bloom onset 24 March against 17 April in 2013), so it is not used as the mean. No Montenegrin commercial
apple date (Golden Delicious, Idared, Jonagold) with site was found. The Žiča paper (Đorđević et al. 2013, J. Agric.
Sci. Belgrade 58(2): 95-103, doi:10.2298/JAS1302095D) has Idared flowering only as a chart in day numbers and no site
elevation, so it was not used.

## 4. Kruška (pear)

| cultivar | site | elevation | years | full bloom | source | mark |
|---|---|---|---|---|---|---|
| 12 autochthonous pears, north Montenegro | not stated | not stated | not stated (cites Šebek 1995, Šebek and Jaćimović 1997) | 29 April to 11 May | Šebek 2020, Table 1 | O (no site) |
| Williams (Viljamovka), Abate Fetel | none found | | | | | U |

Source: Šebek G. 2020. The pomological traits of autochthonous pear varieties in the area of North Montenegro.
*Turk. J. Agric. Eng. Res.* 1(1): 141-151. https://dergipark.org.tr/en/download/article-file/1161769
- "The phenophase of flowering in the examined autochtonious pear cultivars begins at the earliest in the varieties:
  Buzdovanka, Kalicanka and Kacmorka (26.04). The variety medunak begins to bloom at the latest (05.05)."
- "The flowering phase begins when the danger of late spring frosts is over."
- Table 1 is jumbled in the text layer; full-bloom column values run from 29.04 to 11.05.

**Choice: kept as it was (15 April, 300 m, procjena).** Nothing better exists for commercial pears. The Montenegrin
dates are late-blooming landraces without site or years, so they would understate frost for Williams. Searched and
not found: Williams/Abate Fetel full bloom with site in Montenegro, Serbia (Čačak, Novi Sad, Belgrade), Bosnia
(Banja Luka, Srebrenik, Kozarska Dubica) and Croatia.

## 5. Trešnja (sweet cherry)

| cultivar | site | elevation | years | dates | source | mark |
|---|---|---|---|---|---|---|
| Burlat (earliest common cultivar) | Butmir-Ilidža, Sarajevo | about 600 m | 2010-2011 | first 13 April, **full 17 April**, end 25 April | Stojanović et al. 2012 | S |
| Van, Lapins | none found with date and site | | | | | U |

Source: Stojanović M., Milatović D., Kulina M., Alić-Džanović Z. 2012. Pomological properties of sweet cherry
cultivars on Gisela 5 rootstock in the region of Sarajevo. *Third International Scientific Symposium "Agrosym Jahorina
2012"*: 183-187. Repository record https://aspace.agrif.bg.ac.rs/handle/123456789/5801. The full text at
https://core.ac.uk/download/489562879.pdf refused download (HTTP 403); the values come from a search summary of it:
"The test plantation was built in spring 2007, at 600 meters above sea level" and, for Burlat, "flowering starting
13.04, full flowering on 17.04, and flowering ending 25.04, with a duration of 12 days". Young trees in their first
cropping years.

**Choice.** 17 April at 600 m (S). It is the only sweet cherry full bloom with a site found, and Burlat is the early
end of the common assortment, so the window starts with the first cherries in bloom. Prenkić and Odalović 2012
(Podgorica) give ripening only.

## 6. Orah (walnut)

The frost-sensitive stage of walnut is leafing (bud burst): female flowers sit at the tips of the new shoots, so a
frost at leafing takes the year's female flowers with it. ECOCROP: "Open buds, flowers and leaves will not tolerate
frost" (already in the frost block). So the window starts at leafing, not at a separate bloom date.

| genotypes | site | elevation | years | date | source | mark |
|---|---|---|---|---|---|---|
| 20 selected genotypes, continental Montenegro | Centre for Temperate Fruits, Bijelo Polje (BP, AN codes) | not read | 3 years | April frosts every year damaged early-leafing genotypes; late BP42, BP44 leaf 5-6 May | Jaćimović et al. 2020 | S |
| walnut, Serbia, general | | | | flowering mid-April to mid-May | Serbian review, core.ac.uk 162660144 (search summary) | S |

Source: Jaćimović V., Adakalić M., Ercisli S., Božović Đ., Bujdoso G. 2020. Fruit quality properties of walnut
(Juglans regia L.) genetic resources in Montenegro. *Sustainability* 12(23): 9963, doi:10.3390/su12239963. The MDPI
page refused download (HTTP 403); read in the abstract and review record (search summary): "the BP44 and BP42 genotypes
that the leafing on May 5 and 6 are especially interesting, due to avoidance of late frost"; review record: minus
temperatures occurred every year in April and damaged genotypes that started vegetation earlier.

**Choice.** 15 April kept as the leafing start of the early genotypes that the April frosts hit (procjena inside
"April"). The reference moves from 300 m (band midpoint, no observation) to **Bijelo Polje, 580 m** (Copernicus DEM at
the town point, b1b table), the seat of the only Montenegrin walnut phenology. No leafing date for Šampion, Franquette
or Elit with a site was found.

## 7. Kajsija (apricot)

| cultivars | site | elevation | years | full bloom | source | mark |
|---|---|---|---|---|---|---|
| 50 cultivars, mean | Radmilovac, Belgrade, 44°45'N | 112 m (Milatović 2019) | 2009-2016 | **25 March** (onset 22 March, end 1 April) | Milatović et al. 2020 | O |
| peach (current window) | Plantaže, Podgorica | 42 m | 2005-2008 | 11-19 March | Prenkić et al. 2011 | O |

Source: Milatović D., Zec G., Đurović D., Ruml M. 2020. Flowering phenology of apricot cultivars in the Belgrade
region. *J. Agric. Sci. (Belgrade)* 65(3): 239-249, doi:10.2298/JAS2003239M.
https://doiserbia.nb.rs/img/doi/1450-8109/2020/1450-81092003239M.pdf
- "The average date of the beginning of flowering for all cultivars was March 22, of full flowering - March 25, and of
  the end of flowering - April 1."
- Site: "kolekcionom zasadu kajsije na Oglednom dobru „Radmilovac" Poljoprivrednog fakulteta u Beogradu u periodu od
  osam godina (2009-2016)"; the estate's elevation (112 m) is from Milatović et al. 2019.

**Choice: kept (11 March, 42 m, procjena).** Belgrade is 2.3 degrees north of Podgorica. Moved with the same Hopkins
law (4 days per degree latitude, 3.3 days per 100 m), the Belgrade mean is about 14 March at Plantaže, 3 days after the
peach window. That supports the current window; using Belgrade unchanged would put apricot bloom after peach in
Podgorica, which is wrong. No Montenegrin apricot date was found.

## 8. What the dates say about the shift rate (for the orchestrator)

- Inside Šebek's Table 1, full bloom against tree elevation gives **1.7 days per 100 m (r = 0.41, 20 cultivars,
  cultivar confounded)**, half of Hopkins' 3.3.
- Belgrade Stanley (6 April at 112 m, 44.75 N) against north Montenegrin plums (7 April at 876 m, about 42.9 N):
  Hopkins predicts about 6 April + 25 days (elevation) - 7 days (latitude) = about 24 April for the Montenegrin trees;
  observed 7 April. Different cultivars and years, but the gap (about 17 days) points the same way: the elevation rate
  is probably too strong for these valleys.
- The model shifts by elevation only. Sites north of Montenegro (Čačak 43.9 N, Sarajevo 43.8 N) bloom about 4 days
  later than the same elevation in central Montenegro would; this is not corrected (noted in each ref_elev_source).

## 9. Searched, not found (U)
- Montenegrin (ZHMS) phenology yearbooks or station means for fruit bloom.
- Commercial apple, pear, cherry, apricot or plum bloom dates with site from Biotehnički fakultet Podgorica / Bijelo
  Polje.
- Williams, Abate Fetel, Van, Lapins, Golden Delicious, Jonagold full bloom with a site in Serbia, BiH or Croatia.
- FHMZ BiH phenology yearbook 2024 (`fhmz_F-2024.pdf`) has apple, pear, plum, cherry, apricot and walnut dates per
  station with elevation, but one year, unmanaged trees and a jumbled text layer; not used.

## 10. Effect on the ERA5 frost bands (script 23 rerun, 2026-12-06)

Mean late-frost share of 274 ERA5 cells at their own elevation (Hopkins 3.3 d/100 m, no cold-air pooling):

| crop | before (b1b) | after (b1c) |
|---|---|---|
| šljiva | 0.592 (max 0.93) | 0.309 (max 0.83) |
| jabuka | 0.009 (max 0.13) | 0.014 (max 0.23) |
| trešnja | 0.009 (max 0.13) | 0.031 (max 0.30) |
| orah | 0.011 (max 0.17) | 0.044 (max 0.37) |
| kruška, kajsija, breskva, dunja, vinova loza | unchanged | unchanged |

Towns (ERA5-Land daily Tmin 1991-2020 of the cell holding the town, lapse-shifted to the town's Copernicus DEM
elevation; both columns with the elevation shift; shift in days in brackets; script
`C:\geosavjet-data\derived\era5-before-b1c\towns3.py`):

| town | DEM m | šljiva before / after | jabuka before / after | trešnja before / after | orah before / after |
|---|---|---|---|---|---|
| Podgorica | 48 | 0.40 (-31) / 0.20 (-27) | 0.00 (-8) / 0.00 (-11) | 0.00 (-8) / 0.00 (-18) | 0.00 (-8) / 0.03 (-18) |
| Nikšić | 634 | 0.80 (-11) / 0.50 (-8) | 0.00 (+11) / 0.03 (+8) | 0.00 (+11) / 0.13 (+1) | 0.00 (+11) / 0.13 (+2) |
| Bijelo Polje | 580 | 0.87 (-13) / 0.70 (-10) | 0.00 (+9) / 0.10 (+6) | 0.00 (+9) / 0.23 (-1) | 0.00 (+9) / 0.33 (+0) |
| Berane | 676 | 0.87 (-10) / 0.67 (-7) | 0.00 (+12) / 0.00 (+9) | 0.00 (+12) / 0.13 (+3) | 0.00 (+12) / 0.17 (+3) |
| Pljevlja | 776 | 0.70 (-7) / 0.37 (-3) | 0.00 (+16) / 0.00 (+13) | 0.00 (+16) / 0.03 (+6) | 0.00 (+16) / 0.07 (+6) |
| Kolašin | 953 | 0.77 (-1) / 0.40 (+3) | 0.00 (+22) / 0.00 (+18) | 0.00 (+22) / 0.00 (+12) | 0.00 (+22) / 0.00 (+12) |
| Žabljak | 1443 | 0.73 (+15) / 0.23 (+19) | 0.07 (+38) / 0.07 (+35) | 0.07 (+38) / 0.10 (+28) | 0.07 (+38) / 0.10 (+28) |
