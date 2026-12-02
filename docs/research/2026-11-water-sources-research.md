# Izvori podataka za Monitoring kvaliteta vode

Internal research note, 2026-11-09. This is a read-only survey: no project file was changed. Every source below was opened on 2026-11-09 unless it is marked **NOT VERIFIED**.

## 0. Short answer

The professor is right that satellite indices on their own are weak evidence. Montenegro does publish **laboratory** data, but each source covers different places, parameters and time steps:

| Need | Best real source | How fresh | Where it applies |
|---|---|---|---|
| Bacteria (E. coli, intestinal enterococci) | **JP Morsko dobro** bathing monitoring, sampled by Institut za biologiju mora (IBM Kotor) | every ~15 days from late May to end of September. Last round seen: 28-30.09.2026 | **sea only**, 113-114 beaches |
| Bacteria in rivers and lakes | ZHMS microbiology, but only at the 5 coastal and 5 transitional sites, 4 times a year. Total coliforms appear only in groundwater | yearly report | Boka bays, Bojana mouth, 5 coastal sites |
| pH, turbidity, O2, BOD5, COD, nitrate, nitrite, ammonium, phosphates, TN, TOC, Fe, metals, pesticides | **ZHMS annual water-quality report** (Godišnji izvještaj VII-25) | 4 sampling series a year (June to December). Published about April of the next year. The 2025 report went online on 06.04.2026 | 49 surface sites: 23 rivers, Skadar (4 sites), Crno jezero, Piva, 5 transitional, 5 coastal |
| Live readings | **ZHMS automatic hydrological stations**: water level (cm) and water temperature | about every 15 min. Seen at 09.11.2026 14:00 | about 40 stations on rivers and Skadar |
| Live sea temperature | **Open-Meteo Marine API** (model) | hourly | sea only. It does NOT cover lakes |
| Calibrated satellite turbidity and chlorophyll | **Copernicus Marine** (coast, 100 m, daily), **CLMS Lake Water Quality v2** (lakes, 100 m, 10-daily) | daily or 10-daily | coast, larger lakes |
| Drinking water | Only national totals in the EPA "Informacija 2025" (for example, 3.17 % of chlorinated samples failed microbiology). No per-system open data was found | yearly | national |

**Main gap:** we found **no official public bacteriological or bathing monitoring for freshwater swimming spots** (Plavsko, Biogradsko, Crno jezero beaches, Morača, Tara, Zeta). Plavsko and Biogradsko jezero are also missing from the 2025 ZHMS lab network. For those two lakes, satellite estimates remain the only signal, and the UI must say so.

## 1. What the app has today (context)

- `web/src/analysis/water.ts` and `waterstatus.ts` compare each body's monthly Sentinel-2 indices (NDCI as a chlorophyll proxy, red reflectance as a turbidity proxy, water extent) with the body's own seasonal history. They report "usual / higher / lower" and never "safe / unsafe".
- Bodies: 10 lakes (`lakes.json`: skadarsko, pivsko, slano, krupac, vrtac, sasko, plavsko, crno, biogradsko, liverovici) plus 26 in `monitor.json` (13 small lakes or reservoirs, 7 river stretches r_moraca, r_zeta, r_lim, r_tara, r_cehotina, r_crnojevica, r_bojana, and 6 sea strips m_herceg_novi to m_ulcinj).
- `DATA.md` says: "Sve vrijednosti su satelitski indeksi ... ne laboratorijska mjerenja". Last build 2026-11-02.
- `web/functions/` already holds Cloudflare Pages Functions (`pvgis`, `geo`), so a proxy has an existing pattern to follow.

## 2. Sources in detail

### 2.1 ZHMS, annual surface water quality report (lab). VERIFIED

- **Publisher:** Zavod za hidrometeorologiju i seizmologiju (ZHMS), Odsjek za kvalitet voda. The lab is accredited.
- **Page:** https://www.meteo.co.me/page.php?id=57 (Ekologija > Voda > Izvještaji)
- **Latest file:** `https://www.meteo.co.me/Ekologija/vode/Godisnji izvjestaj o stanju kvaliteta voda u Crnoj Gori u  2025.g.pdf` (note the double space before 2025). It is 17.6 MB, Last-Modified 06.04.2026, and has a text layer, so `pdftotext -layout` works. Reports for every year back to 2006 sit in the same folder (`VODE 2006.pdf` ... `GODISNJAK VODE 2024.pdf`). The same folder also holds sediment and biota reports (heavy metals in fish and sediment, 2022-2025) and fish fauna reports.
- **Mirror:** data.gov.me holds the 2023 report as a dataset under **CC BY** (https://data.gov.me/dataset/e3e19d7b-3199-450d-852a-ba0cbb2cc390, created 13.12.2024). The meteo.co.me site states no licence of its own (NOT VERIFIED). Assume attribution-only, as on data.gov.me.
- **Network in 2025:** 49 surface sites. Section 3.1 has a table with coordinates (DMS):
  - Rivers (33 sites, 23 rivers): Bojana (Fraskanjel), Crmnica, Rijeka Crnojevića (Brodska njiva), Morača (Ispod manastira, Ispod Sportskog centra, Ispod Vukovaca), Cijevna (Dinoša), Mrtvica, Zeta (Danilovgrad, Vranjske njive), Gračanica, Lim (Marsenića rijeka, Dobrakovo), Bistrica B.P., Ljuboviđa, Popča, Bistrica Berane, Perućica, Kutska r., Grlja, Ibar (2), Vrbnica, Bijela, Bukovica, **Tara** (Ispod Mojkovca, Šćepan Polje), Veruša, **Ćehotina** (Glava Ćehotine, Rabitlja, Ispod PPOV Pljevlja).
  - Natural lakes (5 sites): **Skadarsko** (Kamenik, Moračnik, Centar, Podhumski kanal) and **Crno jezero** (kod splava).
  - Reservoir (1 site): **Pivsko jezero** (Plužine).
  - Transitional (5 sites): Herceg-Novi bay (Sutorina mouth), Risan bay, Kotor bay (Škurda mouth), Tivat bay (Opatovo), Bojana right arm.
  - Coastal (5 sites): Luštica (Mirišta), Trašte (Oblatno), Budva (Hotel Park), Petrovac (Perazića do), Bar (Dobre vode).
  - Not in the network: **Plavsko, Biogradsko, Šasko**, and the other small lakes.
- **Parameters** (4 series: 10.06-09.07, 15.08-09.09, 23.09-29.10, 04.11-16.12.2025): pH, temperature, **turbidity (mutnoća)**, conductivity, dry residue, suspended solids, **dissolved O2, %O2, BOD5, COD (KMnO4)**, alkalinity, TOC, hardness, HCO3, Cl, SO4, **NO3, NO2, NH4, TN, ortho-PO4, total PO4**, Ca, Mg, **Fe**, Na, K, salinity, and transparency. Priority and specific pollutants were sampled once (23.09-29.10, 10 samples): 9 metals (ICP-MS/OES), 14 synthetic substances (pesticides, PAH, PCB and others) and mineral oils. **Microbiology** (total coliforms, faecal coliforms, total count) ran 4 times, but only at the transitional and coastal sites and in groundwater (38 sites, 2 series). Biology covers phytoplankton or chlorophyll-a, phytobenthos, macrophytes and macrozoobenthos.
- **Assessment:** classes per parameter and per site (`vd` vrlo dobar, `d` dobar, `u` umjeren, plus loš and vrlo loš), set by the Pravilnik o načinu i rokovima utvrđivanja statusa površinskih voda (Sl. list CG 25/2019, Prilozi 6-9). Chemical status is "dobar / nije postignut dobar". Annex 2 (from p. 95) holds min, mean and max values and class tables. The tables can be parsed but are messy, so a hand-checked yearly extract is realistic.
- **Reliability:** high. It is the official national WFD-style monitoring from an accredited lab. **Limits:** only 4 samples a year, at fixed points. The report says outright that biological reference values are borrowed from neighbouring countries ("privremeno se koriste referentne vrijednosti zemalja iz okruženja").
- **Access:** static PDF. The server sends **an incomplete TLS chain**: the Let's Encrypt intermediate YE2 is missing (`openssl: unable to verify the first certificate`). Browsers usually cope. Python, curl and possibly Cloudflare Workers fail unless the intermediate is supplied. There are no CORS headers, but a once-a-year download needs none.

### 2.2 ZHMS, live hydrological stations (water level and water temperature). VERIFIED

- **Page:** https://www.meteo.co.me/page.php?id=79 (Hidrologija > Sliv i mreža). The data sits in the iframe `https://www.meteo.co.me/Hidrologija/aws_h.php` (about 1.7 MB of HTML).
- **Format:** the HTML embeds two JS objects. `staniceH` lists the stations: code, lat, lon, elevation, name, basin, river or lake, active flag. `posljednje` holds the last value per station as `[type, name, "dd.mm.yyyy HH:MM", level_cm, water_temp_C]`. A per-station series comes from `https://www.meteo.co.me/Hidrologija/aws-graph-h.php?s=<CODE>`, which embeds `[epoch_ms, value]` pairs at 15-minute steps (852 points seen for Dobrakovo).
- **Stations relevant to us:** Skadar (Plavnica 10PLVN10, Ckla 10CKLA10, Vranjina 10VRNJ10), Morača (Zlatica, Podgorica, Pernica, Međuriječje), Zeta (Rošca, Danilovgrad, Vranićke njive), Bojana (Fraskanjel, right arm), Rijeka Crnojevića (Brodska njiva), Lim (Plav, Andrijevica, Berane, Bijelo Polje, Dobrakovo), Tara (Mojkovac, Trebaljevo, Đurđevića Tara, Brštanovica), Ćehotina (Pljevlja, Gradac), Ibar, Ljuboviđa and others. 21 Adriatic and 21 Black Sea stations are listed.
- **Freshness on 09.11.2026:** 19 Black Sea basin stations reported at 14:00 today, most with water temperature (Plav and Mojkovac had level only). **The Adriatic list had no current values**: the page's `posljednje` object repeats the "crnomorski" key twice, so Skadar, Morača, Zeta and Bojana showed nothing today. This may be a page bug or an outage. Recheck before relying on it.
- **Disclaimer on the page:** "Podaci koji se prikazuju na sajtu, u realnom vremenu, nijesu prošli kontrolu i mogu sadržati pogrešne vrijednosti". We must show this as well: label it "stvarni podaci, nekontrolisani, uživo".
- **Access:** no CORS header, and the same broken TLS chain. A browser cannot fetch it directly, so it needs a proxy (Pages Function) or a scheduled scrape. Scraping means parsing JS literals out of HTML, which is fragile and needs a schema check.
- **What it does NOT give:** any quality parameter. It gives level and temperature only. It still answers the "is something happening now" question (floods, low water, warm water).

### 2.3 JP Morsko dobro and IBM Kotor, bathing water at sea beaches. VERIFIED, best live lab source

- **Publisher:** Javno preduzeće za upravljanje morskim dobrom Crne Gore. Samples are analysed by the accredited lab of Institut za biologiju mora Kotor (EPA Informacija 2025, p. 83).
- **App:** https://monitoring.morskodobro.me/ (Google Maps front end). Methodology: https://www.morskodobro.me/me/odrzivi-razvoj-morskog-dobra/pracenje-kvaliteta-morske-vode
- **JSON endpoints** (no key, no cookie; checked with curl):
  - `POST /javna/getCalendarData` with form `godina=2026` returns the sampling rounds with dates. 2026 had 10 rounds: round 1 on 25-27.05.2026, round 10 on 28-30.09.2026, plus a `-2026` "for season" summary.
  - `POST /javna/crtajMapu` with form `godina=2026&rb=10&opstina=0&q=` returns `mjerenja[]` for 113 beaches: id, name, beach, municipality, **WKT polygon of the beach**, sampling date and time, `ocjena` (Excellent, Good, Satisfactory, Poor, in the session language), `tezina` 1-4. It also returns `sumarno`. Round 10 of 2026 gave 106 excellent, 4 good, 3 satisfactory, 0 poor. The 2026 season summary (`rb=-2026`) gave 100 excellent and 14 good.
  - `GET /javna/dajRezultateUzorkovanja?id=<beach>&godina=2026` returns every round for one beach: class, **sea temperature, air temperature, salinity, weather, wind, waves, rain the day before and on the day**, suspended matter, comment, and re-sampling results (`ponovna`). Example: Rose (Herceg Novi), 29.09.2026 10:56, Excellent, sea 21.9 °C, salinity 38.
- **Parameters behind the class:** E. coli and intestinal enterococci per 100 ml (ISO 9308-1, 7899-2), plus pH, %O2, ammonia, colour and transparency, per the methodology page. **The JSON returns only the class, not the bacterial counts.** If we want the numbers, that is a request to Morsko dobro or IBM (NOT VERIFIED that they publish them anywhere).
- **History:** the app covers 2015 to 2026 (2015 has only a season summary). Seasons 2005-2014 are PDFs linked from the methodology page.
- **Season:** sampling runs about every 15 days from late May to end of September or early October. Extra samples are taken where results fail. **Off-season there is nothing new.**
- **Licence or terms:** none stated (NOT VERIFIED). It is public-sector information published for the public. Attribute it, link back, and do not re-host polygons as our own. Asking Morsko dobro for an OK would be polite and cheap.
- **Access:** no CORS headers, so it needs a proxy or scrape. Responses are small (about 150 KB for all beaches, with polygons).
- **Reliability:** high. It is official, accredited and repeated through the season. The EEA bathing water report does **not** include Montenegro (the 2025 edition, published 16.06.2026, covers EU-27, Albania and Switzerland only), so this is the only source.

### 2.4 EPA Crne Gore, "Informacija o stanju životne sredine". VERIFIED

- **Page:** https://epa.org.me/informacije-o-stanju-zivotne-sredine/ (2009-2025 editions).
- **Latest:** https://epa.org.me/wp-content/uploads/2026/10/informacija-o-stanju-zivotne-sredine-u-crnoj-gori-za-2025-godinu-za-sajt.pdf (18 MB, uploaded October 2026). A summary is at `.../2026/10/Rezime_2025_-za-sajt.pdf`.
- **Water content:** it reuses the ZHMS lab results, with charts for Skadar (BOD5, ortho-phosphate, nitrate), status per site and chemical status (good chemical status at Skadar-Moračnik and Piva-Plužine, for example). It adds two chapters ZHMS lacks:
  - **Drinking water (p. 79-82):** 28,453 samples in 2025 (14,204 microbiological, 14,249 physico-chemical) from IJZCG, the DZ Bar lab and ViK Podgorica. 3.17 % of chlorinated samples failed microbiology (mostly aerobic mesophilic and coliform bacteria). 8.28 % failed physico-chemistry (low residual chlorine, turbidity after heavy rain). Nitrite, nitrate and ammonia were raised in the **Ulcinj** network. These are national or municipal aggregates in charts, not per-sample data.
  - **Bathing (p. 83-84):** the legal basis (Zakon o vodama čl. 74d, Pravilnik Sl. list CG 28/19, Program Sl. list CG 21/24 with **33 official bathing sites** plus Morsko dobro's own, 114 in total) and end-of-season classes per municipality.
- **Format:** PDF only, published once a year about 10 months after the year ends. It suits quotes and context ("what the state says"), not data feeds. No licence is stated (NOT VERIFIED).

### 2.5 Institut za javno zdravlje (IJZCG). PARTLY VERIFIED, not usable in v1

- https://www.ijzcg.me is an AngularJS SPA backed by `https://api.ijzcg.me/v1/...` (endpoints `/reports`, `/publications`, `/posts`; `Access-Control-Allow-Origin: null`). Report items come back with metadata only. Titles need a translation call that we could not make work quickly. **We found no machine-readable drinking-water or freshwater-bathing results.** IJZCG's drinking-water figures reach the public through the EPA Informacija (2.4).
- NOT VERIFIED: whether IJZCG posts per-municipality drinking-water reports somewhere. A short e-mail asking would be the fastest way to find out.

### 2.6 Water utilities (ViK Podgorica, Vodovod Nikšić). CHECKED, nothing found

- https://vikpg.me shows outage notices daily ("Informacija o kvaru, 09-11-2026"), a price list and ISO pages. We saw **no published lab analyses** in its navigation. vodovodnk.me showed no quality page either. Drinking water is out of scope for v1 beyond the EPA national summary. The app is about natural water bodies anyway.

### 2.7 EEA WISE-SoE / Waterbase. VERIFIED (partly)

- The Discodata SQL API (`https://discodata.eea.europa.eu/sql?query=...`) returns JSON with CORS headers, but sits behind an Azure WAF that answers **403** to queries containing `AND`, `>`, `GROUP BY` and `ORDER BY`. Simple `SELECT TOP n ... WHERE countryCode = 'ME'` works.
- Montenegrin rows exist in `[WISE_SOE].[latest].[Waterbase_T_WISE6_AggregatedData]`: years 2010-2012 were seen, with 47 sites, LW and RW, 13 determinands (pH, BOD5, DO, nitrate, nitrite, ammonium, total P, Secchi and others). Disaggregated samples from 2009-2011 were seen.
- Via GEMStat (2.8) we know Montenegro also reported **2020-07 to 2022-12** per-sample data for 21 stations. We could not query those years in Discodata because of the WAF. Nothing newer than 2022 was found.
- **Licence:** EEA data is generally CC BY 4.0 (NOT VERIFIED for this table). It works as a **history baseline** for a few sites (Skadar 4, Crno jezero, Tara Mojkovac, Lim Dobrakovo, Ćehotina Gradac, Zeta Vranjske njive, Bojana, Ibar, 5 coastal and 4 transitional sites). It is not current data.

### 2.8 GEMStat (UNEP GEMS/Water). VERIFIED (catalogue)

- The station catalogue at https://gemstat.org/wp-content/uploads/catalogues/GEMStat_Catalogue.xlsx lists **21 Montenegrin stations** (MNE00001-MNE00021, sourced from EEA). Sampling runs from 2020-07 to 2022-12, about 10-12 samples each. Parameters: pH, turbidity, O2, oxygen demand, nitrate and nitrite, ammonia, phosphate, total P and N, TSS. For river stations they add metals (Pb, Hg, Ni) and pesticides or PAH. Stations include Crno jezero, Kamenik, Podhum, the middle of Skadar, Moračnik, Ćehotina Gradac, Lim Dobrakovo, Tara Mojkovac, Ibar Bać, Bojana, Zeta Vranjske njive and the coastal and transitional sites.
- Download goes through the data portal (https://gemstat.org/data-gemstat/data-portal/) and needs a request or registration. Licence terms vary per provider (NOT VERIFIED). It holds the same data as 2.7, so use whichever is easier. The 2.8 data is good for showing a numeric pH or nitrate series for 2020-2022 next to the ZHMS 2025 values.

### 2.9 Copernicus Land, Lake Water Quality and Lake Surface Water Temperature. VERIFIED (catalogue), coverage NOT verified

- STAC collections on Copernicus Data Space (`https://stac.dataspace.copernicus.eu/v1`; the search works without login):
  - `clms_lwq-nrt_global_100m_10daily_v2_cog` (Sentinel-2, 100 m, 10-daily, from 2024-09-01): `tmean` (**turbidity, FNU**), `tsmmean`, `chlamean` (**chl-a**), `tsi` (**trophic state index**), `fcbprob` (**floating cyanobacteria probability**), plus `qflag` and observation counts. v1 runs 2018-12 to 2024-11. DOI 10.2909/deae3db1-a214-4375-8d1a-63c42498050e.
  - `clms_lwq-nrt_global_300m_10daily_v2_cog` (Sentinel-3 OLCI, 300 m), with v1 going back to 2016.
  - `clms_lswt-nrt_global_1km_10daily_v1_cog` (**lake surface water temperature**, 1 km, from 2016).
- **Latest item seen: 2026-09-01** in all three collections (searched on 09.11.2026), so the catalogue lags or production paused. Recheck.
- Files are **global COGs**. Download needs a free CDSE account (OIDC) through S3 `eodata.dataspace.copernicus.eu` or HTTPS. **We did not read pixels**, so whether Skadar, Plavsko, Crno, Biogradsko, Piva and Šasko are inside the product's lake mask is **NOT VERIFIED**. Skadar (about 370 km²) is almost certainly covered. The keywords say "lakes larger than about 50 ha". Biogradsko (about 0.2 km²) and Crno (about 0.5 km²) are probably too small.
- **Licence:** the Copernicus data policy (free, full and open, attribution required).
- **Value:** these are calibrated physical units with documented algorithms, a real step up from our NDCI proxy. They are still **procjena**, not lab data.

### 2.10 Copernicus Marine, Mediterranean high-resolution ocean colour. VERIFIED (product page)

- `OCEANCOLOUR_MED_BGC_HR_L3_NRT_009_205`: Sentinel-2 MSI, **100 m, 20 km coastal strip, daily**, 2020-01-01 to the present (the page showed data to 07.11.2026). Variables: CHL, **SPM, turbidity (TUR)**, reflectance, backscatter. NetCDF format.
- Access needs a free Copernicus Marine account and the `copernicusmarine` Python toolbox (server-side, so it belongs in a data-prep script). WMTS previews also exist. Licence: the Copernicus Marine service licence (free, attribution; we did not read the full text). It replaces our sea-strip red-reflectance proxy with a calibrated turbidity product.

### 2.11 Open-Meteo Marine API (sea temperature, waves). VERIFIED

- `https://marine-api.open-meteo.com/v1/marine?latitude=42.28&longitude=18.84&current=sea_surface_temperature,wave_height` returned `access-control-allow-origin: *`, SST **19.4 °C** at 09.11.2026 17:15 (Budva) and wave height 0.6 m.
- **Trap:** a point inside Skadar snapped to a sea cell near Bar (42.125, 19.125). The API has **no lake data**. Use it only for the 6 sea strips.
- This is model output, so label it procjena. Licence: CC BY 4.0, free for non-commercial use without a key (within the daily call limit). It can be called directly from the browser, which matches the CLAUDE.md rule on keyless APIs.

### 2.12 data.gov.me. VERIFIED

- CKAN API: `https://data.gov.me/api/3/action/package_search?q=voda`. Water results include only **PDFs**: ZHMS 2023 quality report and the 2023 hydrological yearbook (CC BY), plus Uprava za vode plans, the water-body registry and groundwater bodies. The flood-hazard zones are GeoJSON and CSV. No tabular water-quality data was found.

### 2.13 Uprava za vode, Geoportal (VIS). Seen, NOT VERIFIED

- https://wis.gov.me/geoportal is the water information system (water bodies, water objects, water estate). It has endpoints such as `/statistics/lakeReport`, which returned HTTP 500 without parameters. We do not know whether it holds quality data. It might be a source of official water-body polygons and IDs that match the ZHMS "VT" codes. Worth a manual look later.

### 2.14 Skadar research (UCG, Prirodnjački muzej, transboundary projects). NOT VERIFIED as open data

- We found papers only, such as the 2007-2009 transboundary nutrient study (mesotrophic, chl-a about 5.9 µg/l) and a 1990-2014 nutrient series in a 2020 Springer chapter. **No open dataset** turned up on Zenodo or PANGAEA. These can be quoted in the text with a citation. They do not work as a data feed.

## 3. Official limit values to cite

Use only what an official text defines, and quote the class the publisher gave. Never compute our own "safe".

- **Sea bathing, current national rule:** Pravilnik o načinu i rokovima za sprovođenje mjera obezbjeđivanja očuvanja, zaštite i poboljšanja kvaliteta vode za kupanje (Sl. list CG 28/19). Per EPA 2025, it classifies each sample after every round by E. coli and intestinal enterococci into odlična, dobra, zadovoljavajuća and loša. It sets the end-of-season class on the 95th or 90th percentile. It transposes **Directive 2006/7/EC**, whose Annex I thresholds (CFU or MPN per 100 ml) are:
  - Coastal or transitional water: E. coli 250 (excellent, 95p), 500 (good, 95p), 500 (sufficient, 90p). Intestinal enterococci 100 / 200 / 185.
  - Inland water: E. coli 500 / 1000 / 900. Intestinal enterococci 200 / 400 / 330.
  - The Montenegrin numbers are assumed to equal the EU ones (NOT VERIFIED). Check Annex 1 of Sl. list CG 28/19 before showing numbers.
- **Older national rule** (still quoted on morskodobro.me): Uredba o klasifikaciji i kategorizaciji voda (Sl. list RCG 02/07), čl. 13. K1 (odlične) has enterococci 100 and E. coli 250 per 100 ml (95p). K2 (zadovoljavajuće) has enterococci 200 and E. coli 500 (90p). Verified on the Morsko dobro page.
- **Rivers and lakes (ecological status):** Pravilnik o načinu i rokovima utvrđivanja statusa površinskih voda (Sl. list CG 25/2019), Prilozi 6-9. Thresholds are type-specific (R1-R9, L1-L5 and so on), so we relay ZHMS's class per parameter and do not re-derive it. Chemical status follows the priority substance EQS.
- **Drinking water:** Zakon o obezbjeđivanju zdravstveno ispravne vode za ljudsku upotrebu (Sl. list CG 80/17) and Pravilnik o parametrima ... (Sl. list CG 101/21). These are not used per body.
- **Important wording rule:** the bathing classes apply **only to the sampled beach polygon and that sampling date**. For rivers and lakes no official bathing classification exists in our data. So the app may say "Morsko dobro / IBM: odlična (29.09.2026)", but it may never say "voda u Plavskom jezeru je bezbjedna za kupanje".

## 4. Ranking by value and effort

| # | Source | Value for users | Effort | v1? |
|---|---|---|---|---|
| 1 | Morsko dobro bathing JSON | Very high: real bacteria classes, 113 beaches with polygons, sea temperature per sample, every 15 days in season | Low: 3 small JSON endpoints, proxy or scrape | **Yes** |
| 2 | ZHMS annual lab report (2025) | Very high: pH, turbidity, O2, BOD, COD, N, P, metals, status classes for Skadar, Crno, Piva, Morača, Zeta, Lim, Tara, Ćehotina, Bojana and the coast | Medium: one-off manual or semi-automatic extraction per year to JSON | **Yes** |
| 3 | ZHMS live hydro stations | High "come back" value: level and temperature now, plus a 7-day curve | Medium: HTML or JS scraping, TLS chain issue, Adriatic list empty today | **Yes**, with graceful empty state |
| 4 | Open-Meteo Marine SST | Medium: "more danas" temperature, a live hook | Very low: browser fetch, CORS ok | **Yes** |
| 5 | EPA Informacija 2025 | Medium: context quotes (drinking water national, Ulcinj nitrates, bathing legal basis) | Low: hand-written facts in config | **Yes**, as text |
| 6 | Copernicus Marine Med HR (turbidity, chl) | Medium-high: calibrated coastal turbidity, daily | Medium: account, toolbox, monthly data-prep | v1.5 |
| 7 | CLMS LWQ v2 100 m (turbidity, chl, TSI, cyanobacteria) | Medium-high for Skadar, Piva, Plav (if covered) | Medium-high: account, global COG windowed reads, coverage check | v1.5 |
| 8 | WISE-SoE / GEMStat 2020-2022 | Medium: numeric history for about 20 sites | Medium: WAF quirks or a portal request | v2 |
| 9 | CLMS LSWT 1 km | Low-medium: lake temperature, Skadar only realistically | Medium | v2 |
| 10 | IJZCG, utilities, data.gov.me, VIS, research papers | Low as data feeds today | Unknown or high | No (maybe e-mail requests) |

## 5. Proposed design (no code yet, needs Vasilije's OK)

### 5.1 Three evidence layers per body, always labelled

Each water body card shows up to three blocks, in this order:

1. **Laboratorija** (`stvarni podaci`): the source, the site name and distance to the body, the sampling dates, the official class per parameter and the measured value where we have it. Examples: "ZHMS, Skadarsko jezero - Moračnik, 4 uzorka jun-dec 2025: pH dobar, rastvoreni kiseonik umjeren, nitrati vrlo dobar ...". For sea strips: "Morsko dobro / IBM, 18 kupališta u Ulcinju, 10. ispitivanje 28-30.09.2026: 17 odlična, 1 dobra".
2. **Uživo** (`stvarni podaci, nekontrolisani` for ZHMS sensors; `procjena (model)` for Open-Meteo): level and water temperature now, with the time of reading and the source's disclaimer.
3. **Satelit** (`procjena`): our existing index story ("više nego obično za ovo doba godine"). Later, CLMS or CMEMS calibrated turbidity and chl-a replace or join it.

Rules:
- Each block shows **date, source name and link, and label**. Data older than its normal cycle gets a visible age note, for example "posljednji laboratorijski uzorak: 16.12.2025, ZHMS objavljuje jednom godišnje".
- Blocks never merge into one score. When lab and satellite disagree, show both and say which is measured.
- A body with no lab source (Plavsko, Biogradsko, Šasko, small lakes) gets one plain sentence: "Za ovo jezero nismo našli javna laboratorijska mjerenja; prikazujemo samo satelitsku procjenu." This honest gap is itself an argument for the professor.
- Words: we relay official classes ("odlična", "vrlo dobar status") verbatim with the source. We never write "bezbjedno", "opasno" or "pitka". For bathing, add one fixed line: "Ocjena važi za to kupalište i taj dan uzorkovanja."

### 5.2 Body-to-station mapping (one config file)

A hand-checked `data-prep/config/water_stations.json` would map each body id to its lab sites and hydro stations, with distance and a note:

| Body | Lab (ZHMS 2025) | Live hydro (ZHMS) | Other |
|---|---|---|---|
| skadarsko | Kamenik, Moračnik, Centar, Podhumski kanal | Plavnica, Ckla, Vranjina | GEMStat 2020-22 (4 sites), CLMS LWQ/LSWT |
| crno | kod splava | none | GEMStat 2020-22 |
| pivsko | Plužine | none | CLMS LWQ (check) |
| plavsko | **none** | "Plav" (on the Lim, not in the lake, NOT VERIFIED) | CLMS LWQ (check) |
| biogradsko, sasko, small lakes | **none** | none | satellite only |
| r_moraca | Ispod manastira, Ispod Sp. centra, Ispod Vukovaca | Zlatica, Podgorica, Pernica, Međuriječje | |
| r_zeta | Danilovgrad, Vranjske njive | Rošca, Danilovgrad, Vranićke njive | |
| r_lim | Marsenića r., Dobrakovo | Plav, Andrijevica, Berane, Bijelo Polje, Dobrakovo | |
| r_tara | Ispod Mojkovca, Šćepan Polje | Mojkovac, Trebaljevo, Đurđevića Tara, Brštanovica | |
| r_cehotina | Glava Ćehotine, Rabitlja, Ispod PPOV | Pljevlja, Gradac | heavy metals (sediment and biota report) |
| r_crnojevica | Brodska njiva | Brodska Njiva | |
| r_bojana | Fraskanjel, desni rukavac (with microbiology) | Fraskanjel, desni rukavac | |
| m_* (6 strips) | coastal and transitional sites (with microbiology) | none | Morsko dobro beaches, Open-Meteo SST, CMEMS |

### 5.3 Fetch and update cadence (free, static site plus Cloudflare)

| Data | How | Cadence | Fallback |
|---|---|---|---|
| Morsko dobro | Pages Function `/api/kupalista` proxies the 3 endpoints. It whitelists params, edge-caches 6 h in season and 7 days off-season, and maps classes to our labels | live, cached | static snapshot `web/public/data/water/bathing_<year>.json` written by a data-prep script (weekly in season, by hand off-season) |
| ZHMS hydro | Pages Function `/api/hidro` fetches `aws_h.php`, extracts `staniceH` and `posljednje`, returns clean JSON, 30 min edge cache. On a parse error it returns `{ok:false}`, and the UI shows "trenutno nedostupno" | live, cached | none needed. Show the empty state |
| ZHMS lab | data-prep script plus manual check, `data-prep/scripts/17_build_water_lab.py`, to `web/public/data/water/lab_2025.json` (values, classes, dates, page refs) | yearly (April) | n/a |
| EPA facts | hand-written JSON with page numbers | yearly (October) | n/a |
| Open-Meteo SST | browser fetch, direct | on view | hide the block |
| CMEMS, CLMS | data-prep script, monthly, through the existing `refresh-data.yml` workflow (now disabled until 11.12.2026) | monthly | the existing Sentinel-2 indices |

**Risk to test first:** Cloudflare Workers may refuse `www.meteo.co.me` because of the missing intermediate certificate. If they do, run the hydro scrape in a scheduled job that supplies the chain (GitHub Actions, or a free Cloudflare Worker with a Cron Trigger) and write a small JSON to a static path. Pages Functions alone have no cron. A daily commit of a JSON file would clutter git, so prefer the proxy if TLS works.

### 5.4 What makes it feel current and brings users back

- **In season (late May to September):** a coastal map with the latest round, coloured by the official class. The banner reads "Posljednje ispitivanje: 28-30.09.2026, sljedeće očekivano oko ..." (from the 15-day rhythm in `getCalendarData`, labelled as an estimate). A per-beach history strip shows all rounds of the season. Sea temperature comes from each sample plus Open-Meteo today.
- **All year:** a live river and Skadar panel with "vodostaj sada" against the last 7 days, and water temperature where the sensor has it. This answers "je li Morača danas nabujala" and gives a reason to open the page after rain.
- **Monthly:** "satelitska slika za oktobar je stigla" (existing indices, later CLMS or CMEMS).
- **Yearly:** "novi ZHMS izvještaj za 2025" with what changed against 2024 (status per site up or down).
- **Per visitor:** remember the last viewed round or body in localStorage and show "novo od tvoje posljednje posjete" (convenience only, so localStorage is fine).
- **Off-season honesty:** "Sezona uzorkovanja mora je završena 30.09.2026; sljedeća počinje krajem maja."

### 5.5 Open questions for Vasilije (batched)

1. May we show Morsko dobro and ZHMS data live through our proxy? It is public-sector information with no licence stated. Should we send them a short courtesy e-mail?
2. Should we ask Morsko dobro or IBM for the numeric E. coli and enterococci counts (the app only gives classes)?
3. Is a yearly hand extraction of the ZHMS report acceptable, given about one day of work for 49 sites?
4. Should we open a free Copernicus Data Space account and a free Copernicus Marine account (keys in `.env` only, used in data-prep) for the calibrated turbidity and chl-a layers?

## 6. Things we could not verify

- The Montenegrin numeric bathing thresholds in Sl. list CG 28/19 (we assume they equal 2006/7/EC).
- Whether CLMS LWQ covers Plavsko, Crno, Biogradsko, Piva and Šasko. Pixels were not read. The CDSE catalogue's newest item was 2026-09-01.
- Whether the empty Adriatic list on the ZHMS live page is a bug or an outage. Whether Cloudflare Workers can fetch meteo.co.me with its broken TLS chain.
- Whether station "Plav" (on the Lim) measures the lake or the river.
- Waterbase rows for Montenegro after 2012 (the WAF blocked filtered queries; GEMStat shows 2020-2022).
- Licence terms of meteo.co.me, morskodobro.me, epa.org.me and GEMStat.
- Any IJZCG or utility per-sample drinking-water publication, and any freshwater bathing monitoring in Montenegro.
- The Uprava za vode geoportal content.
