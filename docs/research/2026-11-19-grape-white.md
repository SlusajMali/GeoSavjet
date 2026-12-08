# White grape varieties (wine and table): sourced phenology, hardiness and presence in Montenegro

Date: 2026-11-19. Research only. No code, config or data changed.
Labels: **stvarni podatak** = published measurement, model parameter or official/company statistic; **procjena** = our
reading of a source (translation to another metric, comparison, judgement); **nema izvora** = nothing found in this pass.
Red varieties are out of scope.

How to read the numbers:
- "GDD" below is the GFV/GSR forcing sum F* of Parker et al.: daily mean temperature above 0 C, summed from 1 March
  (day 60), Northern Hemisphere. It is NOT a Winkler sum (base 10 C, 1 April to 31 October). Do not mix the two.
- "Min winter temp" is Hc,max of Ferguson et al. 2014: the modelled LT50 (temperature that kills 50 % of primary buds)
  at full midwinter hardiness, fitted on Washington State (Prosser) data. It is a single-event damage threshold, so it
  must be compared with an event metric (for example share of years with Tmin <= T), not with the mean of yearly minima
  (see section 0 of `2026-11-19-new-crops-thresholds.md`).
- "Late frost": Ferguson 2014 uses Hc,min = -1.2 C for every V. vinifera cultivar (hardiness of green tissue after
  budbreak), so sensitivity differs mainly by budbreak date. Budbreak days below are Prosser means, useful only as a
  ranking between cultivars, not as Montenegrin dates.

## Table

| Variety | Ripening window | GDD (F*, base 0 C from 1 March) | Min winter temp | Late frost | Where in Montenegro | Source | Label |
|---|---|---|---|---|---|---|---|
| **Krstač** (wine, autochthonous) | Ćemovsko polje 2017: veraison (šarak) 27 Jul, full ripeness 15 Aug, overripe 29 Aug. 4-year trial (1990s): ripe "by the beginning of September"; "srednje pozna sorta" | nema izvora | nema izvora | nema izvora (berries very sensitive to grey rot in wet years) | Ćemovsko polje (Podgorica): Plantaže sites Dinoš 66 m and Pista 54 m; Plantaže says "exclusively" Nikolj Crkva and Beri. Historically Doljani, Beri, less in Lješanska nahija. **85.34 ha**, 942 550 kg/yr (year not stated) | Madžgalj V. 2022, PhD thesis, Univ. Belgrade Faculty of Agriculture, pp. 2-3 and section 4.1, https://agrif.bg.ac.rs/uploads/files/strane/Fakultet/Uvid_javnosti/Doktorske_disertacije/Valerija_Madzgalj_disertacija_PF.pdf ; Savić S., Despotović A. 2002, "Perspektiva širenja loznog kultivara krstač u podgoričkom vinogorju", Agroznanje pp. 29-38, https://agroznanje.agro.unibl.org/dokumenti/2274/perspektiva-irenja-loznog-kultivara-krsta-u-podgorikom-vinogorju ; Maraš V. et al. 2015, Vitis 54 (Special Issue) 135-137, https://ojs.openagrar.de/index.php/VITIS/article/view/5012/4841 ; Plantaže (corporate page, undated), https://www.plantaze.com/?p=5971 | stvarni podatak (dates are one season, 2017; Plantaže claims are corporate) |
| **Žižak** (wine, autochthonous) | Ćemovsko polje 2017: veraison 28 Jul, full ripeness 15 Sep, overripe 29 Sep. "Pozna sorta, sazrijeva krajem septembra" (Savić 2003, 2016) | nema izvora | nema izvora | nema izvora (resistant to Botrytis, sensitive to medium sensitive to downy mildew) | Ćemovsko polje **10.98 ha** (site "Bunar 17", 33 m); Lješkopolje (Biotehnički fakultet trial estate) about 0.5 ha; small plots in Piperi, Gornji Brčeli (Crmnica), Zagarač (Katunski subregion). Historically Boka (Bijela), for Prošek | Madžgalj 2022 (as above), p. 4 and section 4.1; Pajović-Šćepanović R., interview, Vinogradari i Vinari, 2025-11-29, https://vinogradari-vinari.info/prof-dr-radmila-pajovic-scepanovic-o-potencijalu-donedavno-zapostavljene-autohtone-crnogorske-bijele-sorte-vinove-loze/ ; Maraš et al. 2015 (as above) | stvarni podatak; the "1.83 % of vineyard area" figure (rejonizacija 2017, quoted in the interview) does not match 11-12 ha out of about 2 700 ha (0.4 %), so the share is unverified |
| **Chardonnay** (wine, introduced) | Early-mid: GFV flowering rank 2 and veraison rank 8 of the 20 most observed cultivars. Podgorica: "most common fault seems to be late picking"; sugar 22.8 %, 12.1 t/ha (3-year mean) | Flowering 1217, veraison 2547 | -25.7 C (Hc,max) | Early budbreak: day 109 at Prosser vs 117 for Cabernet Sauvignon, so more exposed than late cultivars (procjena) | Plantaže, Ćemovsko polje: **120 ha of clone R8** (1998), "hardly found" in the private sector; still grown at Ćemovsko polje | Savić S. 1998, "Growing perspective of Chardonnay cultivar in Montenegro", Poljoprivreda 47(388-389):107-110, https://agris.fao.org/search/ru/records/647231f02c1d629bc978b4fe ; F*: Wang X., Li H., García de Cortázar-Atauri I. 2020, OENO One 54(3), Table 2 (citing Parker et al. 2011, 2013), https://oeno-one.eu/article/view/3195 ; ranks: Parker A. et al. 2020, OENO One, Table 3, https://oeno-one.eu/article/view/3861 ; hardiness and budbreak: Ferguson J.C. et al. 2014, Am. J. Enol. Vitic. 65(1):59-71, Tables 4 and 5, https://www.ajevonline.org/content/ajev/65/1/59.full.pdf | stvarni podatak (hectares are 1998; F* is a secondary citation of Parker 2013) |
| **Sauvignon blanc** (wine, introduced) | Early-mid | Flowering 1282, veraison 2528, 200 g/L sugar 2820 | -24.9 C | Budbreak day 110 at Prosser (close to Chardonnay) | Ćemovsko polje (Plantaže); "cultivated more extensively since 1998", with Chardonnay "one of the most represented introduced white wine varieties". Hectares: nema izvora | Parker et al. 2020, OENO One, section 2 (Marlborough dataset), https://oeno-one.eu/article/view/3861 ; Ferguson et al. 2014, Tables 4 and 5 ; Plantaže, https://www.plantaze.com/en/how-are-white-wines-produced/ | stvarni podatak |
| **Malvazija** (wine; Plantaže "Crnogorska Malvazija", which Malvasia is not stated) | Harvest second half of September (Ćemovsko polje) | nema izvora | nema izvora | nema izvora | Ćemovsko polje, microlocalities Tuzi, Dinoš, Nikolj crkva; yield 7-8 t/ha; vines 5-12 years old | Plantaže product sheet, https://stari.plantaze.com/en/product/crnogorska-malvazija/ | stvarni podatak (company sheet) |
| **Pinot blanc** (wine, introduced) | nema izvora | nema izvora | nema izvora | nema izvora | Ćemovsko polje (Plantaže) | Plantaže, https://www.plantaze.com/?p=5971 | stvarni podatak (presence only) |
| **Riesling** (wine, reference cultivar) | nema izvora for Montenegro | nema izvora in this pass | -26.1 C (hardiest of the 21 vinifera tested) | Budbreak day 112 at Prosser | nema izvora (not in the old-vineyard survey, not named by Plantaže) | Ferguson et al. 2014, Tables 4 and 5 | stvarni podatak (hardiness); presence nema izvora |
| **Žilavka** (wine, Herzegovina) | nema izvora | nema izvora | nema izvora | nema izvora | 1 sample found in old Montenegrin vineyards (Skadar basin or coast) | Maraš V. et al. 2020, Sci Rep 10:15000, Table 1, https://pmc.ncbi.nlm.nih.gov/articles/PMC7490262/ | stvarni podatak (presence only) |
| **Bratkovina bijela** (wine, Croatia) | nema izvora | nema izvora | nema izvora | nema izvora | 4 samples in old vineyards | Sci Rep 2020, Table 1 | stvarni podatak (presence only) |
| **Bioka** (wine; VIVC 4217 prime name Zlatarica vrgorska) | nema izvora | nema izvora | nema izvora | nema izvora | 8 samples in old vineyards | Sci Rep 2020, Table 1; colour: VIVC passport 4217, https://www.vivc.de/index.php?r=passport%2Fview&id=4217 | stvarni podatak (presence only) |
| **Vela Pergola** (wine, Croatia) | nema izvora | nema izvora | nema izvora | nema izvora | 4 samples in old vineyards | Sci Rep 2020, Table 1; VIVC 22299 | stvarni podatak (presence only) |
| **Lagorthi** (wine, Greece; survey spells "Lagorthia") | nema izvora | nema izvora | nema izvora | nema izvora | 1 sample | Sci Rep 2020, Table 1; VIVC 6665 | stvarni podatak (presence only) |
| **Perlona, Clairette Mazel** (table; table/wine) | nema izvora | nema izvora | nema izvora | nema izvora | 1 sample each | Sci Rep 2020, Table 1; VIVC 9171, 2698 | stvarni podatak (presence only) |
| **Afus Ali** (table) | Podgorica 10-year trial: recommended in the **early** group ("Super Rani Afus Ali") | nema izvora | nema izvora | nema izvora | Podgorica vine district (trial); 1 sample in old vineyards | Mijović S., Pejović Lj., Maraš V., Prenkić R. 1998, Poljoprivreda 47(388-389):138-145, https://agris.fao.org/search/ru/records/647231f22c1d629bc978b5b5 ; Sci Rep 2020, Table 1 | stvarni podatak (abstract only, full text not read) |
| **Muscat plevenski** (table) | Same trial: early group, recommended | nema izvora | nema izvora | nema izvora | Podgorica vine district (trial) | Mijović et al. 1998 (as above) | stvarni podatak (abstract only) |
| **Smederevski muskat** (table) | Same trial: middle-early / middle-late group, recommended | nema izvora | nema izvora | nema izvora | Podgorica vine district (trial) | Mijović et al. 1998 (as above) | stvarni podatak (abstract only) |
| **Chaouch blanc, Coarna alba, Koenigin der Weingärten** (table) | nema izvora | nema izvora | nema izvora | nema izvora | 4, 2 and 3 samples in old vineyards | Sci Rep 2020, Table 1 | stvarni podatak (presence only) |
| **Rkatsiteli, Župljanka** (wine/table) | nema izvora | nema izvora | nema izvora | nema izvora | 1 sample each in old vineyards | Sci Rep 2020, Table 1 | stvarni podatak (presence only) |

Context for the Podgorica subregion (Ćemovsko polje): mean air temperature 15.3 C, January 5.0 C, July 26.0 C; July
rainfall 39.6 mm (Hajduković et al. 2001, quoted in Madžgalj 2022, p. 3). Plantaže harvest runs "from August until the
end of September" (https://www.plantaze.com/?p=5971). Total vineyard area 2 702 ha in 2014 (Ministry document seen only
as a search snippet, not opened: https://wapi.gov.me/download/9f94c2de-38be-463c-a9c1-64953845e31a?version=1.0); label:
stvarni podatak, not verified in this pass.

## What this means for GeoSavjet (procjena)

- Every white variety with a Montenegrin location is at Ćemovsko polje (33-66 m). The only places outside it are small
  Žižak plots in Piperi, Crmnica and Zagarač, plus Boka historically. No white variety has a sourced northern site.
- Krstač ripens in mid-August to early September at Ćemovsko polje, Žižak about one month later (mid to end of
  September), Malvazija in the second half of September. In one season (2017) the gap between the two autochthonous
  whites at full ripeness was 31 days.
- Cold hardiness for the introduced whites (-24.9 to -26.1 C) is not a limit where vines are grown in Montenegro.
  For Krstač and Žižak there is no published hardiness value, so no variety-specific cap can be set for them.

## Gaps

1. **No phenology dates (budbreak, flowering) for Krstač or Žižak**, and no heat sum or hardiness for any
   autochthonous white. Leads: MONTEVITIS project phenology app (Podgorica, https://cordis.europa.eu/project/id/101059461/reporting),
   Savić 2003 and 2016 (cited in Madžgalj 2022, not found online).
2. **No official hectares by variety.** The 2017 rejonizacija study and the national vineyard register were not found
   online. Krstač 85.34 ha has no year, Chardonnay 120 ha is from 1998, Žižak "1.83 %" contradicts its own 10.9 ha.
   MONSTAT census 2024 does not split grapes by variety.
3. **Late-frost sensitivity for any white variety in Montenegro: nema izvora.** Only the generic -1.2 C for green
   tissue and the Prosser budbreak ranking exist.
4. Hardiness and budbreak values come from Washington State; F* values from French and global datasets. No regional
   (Balkan) validation was found.
5. Berry colour: the Sci Rep 2020 Table 1 has no colour column. Colour was taken per row from the VIVC passport of
   the listed VIVC number (https://www.vivc.de/index.php?r=passport%2Fview&id=<number>, "Color of berry skin",
   checked 2026-11-19). BLANC: Krstač 24930, Bioka 4217, Vela Pergola 22299, Chaouch blanc 10196, Koenigin der
   Weingaerten 6350, Rkatsiteli 10116, Žilavka 13446, Župljanka 13480, Coarna alba 2724, Bratkovina bijela 1660,
   Perlona 9171, Afus Ali 122, Clairette Mazel 2698, Lagorthi 6665. Excluded as dark: Muscat Hamburg 8226 NOIR,
   Isabella 5560 NOIR, Lisica 6856 ROUGE, **Razaklija 8945 ROUGE** (the survey maps Razaklija to VIVC 8945, prime
   name Parmak cerven; local "Razaklija" may be a different, white-berried type, so this needs an ampelographic check).
   Rows without a VIVC number ("Belka", "Nepoznata Bijela Brijestovo", "Razaklija Brijege") stay unchecked. Plantaže
   lists "Bioka" as a Krstač synonym, while the survey gives Bioka VIVC 4217 (Zlatarica vrgorska): unresolved.
6. Table grapes: only presence and the 1998 ripening groups (abstract). No dates, heat sums or hardiness. Full text of
   Mijović et al. 1998 not read. Žilavka, Smederevka and Pošip phenology studies from the region were not found.
