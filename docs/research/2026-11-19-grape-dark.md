# Dark (red) grape varieties: phenology, heat, cold and where they grow in Montenegro

Date: 2026-11-19. Research only. No code, config or data changed. Scope: red/black wine and table grapes only.
Labels after every value: **[SP]** = stvarni podatak (published measurement, official statistic or extension class),
**[PR]** = procjena (our reading, conversion or inference from a source), **[NI]** = nema izvora (nothing found in this pass).
Temperatures converted from F are exact arithmetic and keep the source label.

## Sources (short keys used in the table)

| Key | Citation | Where in source |
|---|---|---|
| JAN22 | Jančić R. S., 2022, *Morfološke i molekularne karakteristike potencijalnih klonova sorte vinove loze Vranac* (doctoral dissertation, Poljoprivredni fakultet, Univerzitet u Beogradu), https://phaidrabg.bg.ac.rs/open/o:29585 | Rezime (PDF p. 4); Vranac hardiness PDF p. 19 (printed p. 10); site and area PDF p. 30 (printed p. 21); climate tables 2, 5, 12 (PDF pp. 49-53) |
| PEJ96 | Pejović Lj., Maraš V., Mijović S., 1996, "Comparative studies on varieties of Vranac, Cabernet Sauvignon and Cabernet Franc in the area of Podgorica", 11. savetovanje vinogradara i vinara Srbije, Priština, pp. 63-67. AGRIS: https://agris.fao.org/search/en/records/647228ad77fd37171a730ebe | abstract |
| RUML16 | Ruml M., Korać N., Vujadinović M., Vuković A., Ivanišević D., 2016, "Response of grapevine phenology to recent temperature change and variability in the wine-producing area of Sremski Karlovci, Serbia", *J. Agric. Sci.* 154: 186-206, doi:10.1017/S0021859615000453 | Table 3 (budburst, flowering), Table 4 (veraison, harvest); means 1986-2011 |
| DIM10 | Dimovska V., Beleski K., Boskov K., "The influence of climate on the grapevine phenology and content of sugar and total acids in the must", VIII International Terroir Congress (2010), https://ives-openscience.eu/wp-content/uploads/2023/03/Influence_Climate_Grapevine_Dimovska.pdf | Table 1 and Conclusions (Skopje, 1984-2006) |
| JON10 | Jones G. V., "Climate, grapes, and wine: structure and suitability in a variable and changing climate", VIII International Terroir Congress (2010), https://ives-openscience.eu/wp-content/uploads/2023/03/Climate_Grape_Wine_Jones.pdf | text around Fig. 2 (p. 3-5); growing season = April-October mean temperature, NH |
| TAMU | Texas A&M AgriLife, *Grapevine Cold Hardiness*, Table 1 adapted from Dami 2007, https://aggie-horticulture.tamu.edu/wp-content/uploads/sites/13/2018/06/Grapevine-Cold-Hardiness.pdf | Table 1 (already source `tamu_grape` in varieties.json); dormant-bud critical temperature classes |
| SR20 | Population genetic analysis in old Montenegrin vineyards, *Sci. Rep.* 2020, https://pmc.ncbi.nlm.nih.gov/articles/PMC7490262/ | Table 1 (samples per variety; source `pmc_mne_grape`) |
| PLT-V | Plantaže 13. jul, vineyard page, https://www.plantaze.com/en/?p=5971 | "Chardonnay, Sauvignon Blanc, Pinot Blanc, Cabernet Sauvignon, Merlot, Marselan, Petit Verdot"; "Around 70% of the vineyard is planted with the main variety, Vranac" |
| PLT-G | Plantaže 13. jul, vine grafts page, https://stari.plantaze.com/en/other_products/lozni-kalemovi/ | "table grapes, grafts are produced for: Kardinal, Ribier, Muscat, Pleven, Victoria" |
| PLT-K | Plantaže 13. jul, Kratošija page, https://www.plantaze.com/?p=6416 | same genetic identity as Zinfandel and Primitivo (DNA proof 2008) |
| ISHS | "Variability in the autochthonous vine variety Kratosija", *Acta Horticulturae* 640, art. 26, https://ishs.org/ishs-article/640_26/ | abstract only (authors not checked) |
| REG24 | Ministarstvo poljoprivrede, *Vinogradarski registar - vinogradarska datoteka* (XLSX, updated 2024-11-27), https://data.gov.me/en/dataset/vinogradarski-registar-vinogradarska-datoteka | 279 registered producers with opština; no variety, no area. Only aggregate counts used here (the file holds personal names). |

## Main table

| Variety | Ripening window | GDD / heat | Min winter temp | Late-frost | Where in Montenegro | Source | Label (summary) |
|---|---|---|---|---|---|---|---|
| **Vranac** (wine, autochthonous) | Podgorica (Aerodrom, 18 m), 2015-2016: start of vegetation 16-20 Mar, bud activation 2-9 Apr (2015) and 27 Mar-2 Apr (2016), flowering 15-23 May, veraison 13-24 Jul, harvest 5 Sep both years [SP, JAN22]. "Pozna sorta koja sazreva na kraju treće epohe" [SP, JAN22 citing Žunić 2003]. Ripening starts earlier than Cabernet Sauvignon and Cabernet franc in Podgorica [SP, PEJ96]. Skopje: budburst to full maturity 140 days vs 155 for Cabernet Sauvignon [SP, DIM10] | No variety GDD found [NI]. Site climate where it is grown: Podgorica WI 2571, HI 2954, VEGT 22.0 C; Golubovci WI 2430, HI 2837, VEGT 21.3 C (Winkler Region V) [SP, JAN22 Table 12]. Skopje "vegetation temperature sum" 3838-4261 C per year (base not stated; the table's average row 3673.9 does not match the yearly values) [SP, DIM10, flagged] | Winter buds can freeze at -14 to -16 C; growing in continental areas not recommended [SP, JAN22 citing Mijatović & Jovanović-Cvetković 2014, *Ampelografija*, secondary]. Podgorica absolute minimum 1961-1990: -9.6 C [SP, JAN22 Table 5] | Budburst about 2 days later than Cabernet Sauvignon and Cabernet franc in Podgorica [SP, PEJ96]; Cabernet Sauvignon is the latest-budding red in Sremski Karlovci [SP, RUML16], so Vranac is a late-budding variety with lower late-frost exposure [PR]. No green-tissue frost threshold per variety [NI] | Dominant in central and southern Montenegro, mainly Crnogorski basen Skadarskog jezera [SP, JAN22 citing Savić 2006]. About 70 % of planted area = 1 792.93 ha of 2 561.33 ha total (Maraš et al. 2021) [SP, JAN22]; Plantaže, Ćemovsko polje, "around 70%" of >2 000 ha [SP, PLT-V]. 76 samples in old vineyards [SP, SR20] | JAN22, PEJ96, DIM10, SR20, PLT-V | phenology, hardiness, area: SP; GDD: NI; frost class: PR |
| **Kratošija** (wine, = Zinfandel / Primitivo) | Phenology of 17 biotypes was studied, but no dates in the abstract [NI, ISHS] | [NI] | [NI] | [NI] | Biotypes sampled "from all vine-growing districts of Montenegro"; "little presence" today, mostly blended with Vranac [SP, ISHS]. 106 samples in old vineyards, most of any variety [SP, SR20]. No hectares [NI] | ISHS, SR20, PLT-K | presence SP; everything else NI |
| **Cabernet Sauvignon** (wine) | Sremski Karlovci 1986-2011 means: budburst 18 Apr, flowering 31 May, veraison 31 Jul, harvest 28 Sep [SP, RUML16]. Podgorica: budburst about 2 days before Vranac, ripens after Vranac [SP, PEJ96] | Growing season mean (Apr-Oct) 16.8-20.2 C [SP, JON10]. No GDD [NI] | Class "Tender": dormant bud critical 0 to -8 F = -17.8 to -22.2 C [SP, TAMU] | Latest budburst of 20 cultivars in Sremski Karlovci, lowest year-to-year variability [SP, RUML16]: low late-frost exposure [PR] | Plantaže, Ćemovsko polje (Podgorica) [SP, PLT-V]; trial in Podgorica area 1996 [SP, PEJ96]. No hectares [NI] | RUML16, PEJ96, JON10, TAMU, PLT-V | SP except frost class PR, ha NI |
| **Merlot** (wine) | Sremski Karlovci: budburst 14 Apr, flowering 29 May, veraison 31 Jul, harvest 27 Sep [SP, RUML16] | Growing season range only in a figure, not in text [NI, JON10] | Class "Very tender": 5 to -5 F = -15.0 to -20.6 C [SP, TAMU] | Budburst 4 days before Cabernet Sauvignon, 4 days after the 20-cultivar mean of 10 Apr [SP, RUML16]: medium exposure [PR] | Plantaže, Ćemovsko polje [SP, PLT-V]; grafts produced [SP, PLT-G]. No hectares [NI] | RUML16, TAMU, PLT-V | SP except GST NI, frost class PR |
| **Pinot noir** (wine) | Sremski Karlovci: budburst 9 Apr, flowering 28 May, veraison 22 Jul, harvest 18 Sep [SP, RUML16] | Growing season mean 14.0-16.0 C [SP, JON10]. Podgorica VEGT 22.0 C is far above this [SP, JAN22], so lowland Montenegro is too hot for quality Pinot noir [PR] | Class "Tender": -17.8 to -22.2 C [SP, TAMU] | Budburst 9 Apr, one of the earlier reds; greatest phenology advance of the 20 cultivars [SP, RUML16]: higher late-frost exposure than Vranac or Cabernet Sauvignon [PR] | Not in the Plantaže variety list and not among old-vineyard samples [NI]. No evidence it is grown commercially [NI] | RUML16, JON10, TAMU | SP for traits; presence NI |
| **Cabernet franc** (wine) | Podgorica: budburst about 2 days before Vranac, ripens after Vranac [SP, PEJ96] | Growing season mean 15.4-19.8 C [SP, JON10] | Class "Moderately tender": -5 to -15 F = -20.6 to -26.1 C [SP, TAMU] | Budburst close to Cabernet Sauvignon in Podgorica [SP, PEJ96]: low-medium exposure [PR] | Trial in Podgorica area 1996 [SP, PEJ96]; 1 sample in old vineyards [SP, SR20]. No hectares [NI] | PEJ96, JON10, TAMU, SR20 | SP; frost class PR |
| **Prokupac** (wine) | Sremski Karlovci: budburst 10 Apr, flowering 31 May, veraison 30 Jul, harvest 28 Sep [SP, RUML16] | [NI] | [NI] | Budburst at the 20-cultivar mean (10 Apr), range 42 days, the widest [SP, RUML16]: medium, variable exposure [PR] | 3 samples in old vineyards [SP, SR20]. No hectares [NI] | RUML16, SR20 | SP; hardiness NI |
| **Syrah** (wine) | [NI] | [NI] | Class "Very tender": -15.0 to -20.6 C [SP, TAMU] | [NI] | No evidence in Montenegro [NI] | TAMU | mostly NI |
| **Marselan** (wine) | [NI] | [NI] | [NI] | [NI] | Plantaže, Ćemovsko polje [SP, PLT-V] | PLT-V | presence SP only |
| **Petit Verdot** (wine) | [NI] | [NI] | [NI] | [NI] | Plantaže, Ćemovsko polje [SP, PLT-V] | PLT-V | presence SP only |
| **Kardinal** (table) | Early-ripening table grape; one study sampled berries 16 Jul to 13 Aug (location not checked) [PR, search snippet of https://www.bio-conferences.org/articles/bioconf/pdf/2019/04/bioconf-oiv2019_01023.pdf; the PDF could not be opened] | [NI] | [NI] | [NI] | Plantaže produces Kardinal grafts [SP, PLT-G]. All table grapes = 7.89 % of vineyard area (Maraš et al. 2021) [SP, JAN22]. No hectares per variety [NI] | PLT-G, JAN22 | presence SP; phenology PR; rest NI |
| **Ribier** (= Alphonse Lavallée, table) | Medium to late ripening [PR, same unopened bioconf snippet] | [NI] | [NI] | [NI] | Plantaže produces Ribier grafts [SP, PLT-G] | PLT-G | presence SP; rest NI or PR |

## Context numbers (all varieties together)

- Total vineyard area 2 561.33 ha, of which 2 310 ha (90 %) Plantaže; black wine varieties 69.01 %, white 23.11 %, table 7.89 %
  (Maraš et al. 2021, cited in JAN22, PDF p. 30) [SP, secondary]. MONSTAT 2024: plantation vineyards 2 672.7 ha
  (already in varieties.json as `monstat24`) [SP]. The two totals differ by year and definition.
- Registered wine producers per opština (REG24, 279 rows): Podgorica 164, Danilovgrad 27, Tuzi 27, Bar 24, Ulcinj 10, Budva 8,
  Cetinje 7, Nikšić 4, Herceg Novi 3, Kotor 3, Tivat 2 [SP]. Counts producers, not area or variety. Useful only as a
  presence check: no registered producer north of Nikšić.
- Podgorica 1961-1990: VEGT 20.7 C, absolute minimum -9.6 C; no frost days 1 Apr-31 Oct and 29 days >= 35 C per season
  (Podgorica), 22 (Golubovci) [SP, JAN22 Tables 2, 5, 12].

## Gaps

1. **No variety GDD or Huglin requirement** for any red variety in an opened source. Parker et al. 2013 (*Agric. For. Meteorol.*
   180: 249-264, GFV model F* per variety) is the right source but was blocked (Cloudflare on core.ac.uk); HAL record
   hal-00846880 not tried. Jones (2006) Fig. 2 has Merlot and Syrah ranges only in the image.
2. **Kratošija has no phenology or hardiness number.** Since it is genetically Zinfandel/Primitivo, Zinfandel values from
   Parker 2013 or TAMU could stand in, labelled procjena.
3. **No hectares per red variety** except Vranac (secondary, Maraš et al. 2021). The registry XLSX on data.gov.me has
   no variety field. Maraš et al. 2021 (CANU, "Značaj autohtonih i odomaćenih sorti...", vol. 22: 7-32) holds the
   breakdown; the CANU PDF found (canupub.me/6pry) is a different Maraš paper without areas.
4. **No green-tissue late-frost thresholds per variety.** Extension tables (MSU, WSU, OMAFRA) could not be opened.
   Late-frost sensitivity above is only a ranking by budburst date (procjena).
5. **Vranac hardiness (-14 to -16 C)** is a secondary citation from a textbook (Mijatović & Jovanović-Cvetković 2014,
   Banja Luka); the textbook itself was not opened.
6. **Phenology outside Podgorica is missing** (Crmnica, coast, Nikšić). The Serbian dates (RUML16) are 2-3 weeks later
   than Podgorica for budburst and must not be used as Montenegrin calendar dates.
7. **Berry colour not verified** for Lisica, Bioka, Čubrica and Kadarun (in varieties.json), so they are left out.