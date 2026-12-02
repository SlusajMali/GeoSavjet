# Podaci u GeoSavjetu

Sajt ne računa iz sirovih podataka. Python skripte (`data-prep/scripts/`, `backend/scripts/`) prave male fajlove u `web/public/data/` i `web/public/geo/`, koji su u Git-u. Zato sajt radi odmah nakon `git clone`.

## Sirovi podaci

- Sirovi ulazi su u `C:\geosavjet-data` (nekoliko GB), van Git-a. `.gitignore` blokira `*.tif`, `*.pbf`, `*.gpkg` i `*.zip`. Folder mijenja `DATA_DIR` u `.env`.
- Python 3.13 (rezerva 3.12), paketi iz `data-prep/requirements.txt`. Komanda: `C:/geosavjet-venv/Scripts/python.exe data-prep/scripts/<ime>.py`.
- Earth Engine: projekat `geo-savjet`, besplatna (unpaid) upotreba, prijava `earthengine authenticate`.
- Skripte staju ako izlaz već postoji. Izuzeci, koji namjerno pišu preko izlaza: `18_build_water_bathing.py`, `19_build_water_live.py`, `12_build_solar.py --overwrite`.

## Statično i živo

| Vrsta | Podaci | Osvježavanje |
|---|---|---|
| Statično (Git) | granice, kulture, poslovna lokacija, solar, voda, validacija, indeks za GEO | ponovo pokretanjem skripti |
| Naš server (keš) | kupališta (`/kupalista`), vodostaj i temperatura ZHMS (`/hidro`) | keš 30 min do 7 dana; ako ne radi, prikazuje se snimak s datumom |
| Preglednik | OpenFreeMap, EOX, Open-Meteo, Open-Meteo Marine, RainViewer, PVGIS (preko `/pvgis`), Overpass, Photon, Valhalla | pri svakom otvaranju |
| Server (GEO) | Gemini API (`/geo`) | pri svakom pitanju |
| Server (mail) | prijave za obavještenja u Cloudflare D1 (`geosavjet-mail`: `subs`, `danger_log`, `counters`; šema `web/functions/mail/schema.sql`), slanje preko Brevo | pri prijavi i svakih 6 sati (`web/worker-mail/README.md`) |

## Licence i navođenje

Tekst je naveden onako kako ga izvor traži.

- **OpenStreetMap:** © OpenStreetMap contributors, ODbL 1.0.
- **geoBoundaries ADM1** (rezerva): CC BY 4.0.
- **MONSTAT Popis 2023** (Tabele 1 i 4, saopštenje 133/2024, data.gov.me): CC BY.
- **WorldPop 2020 constrained age structures:** CC BY 4.0.
- **GHSL GHS-BUILT-V R2023A** (EU JRC, preko Earth Engine-a): CC BY 4.0.
- **ERA5-Land:** "Contains modified Copernicus Climate Change Service information 1991-2020".
- **SoilGrids 2.0** (ISRIC): CC BY 4.0, navesti Poggio i saradnici 2021, SOIL 7: 217-240.
- **FAO ECOCROP:** uslovi FAO (https://www.fao.org/contact-us/terms/en/, pročitano 2026-11-19) dozvoljavaju učenje, istraživanje i nekomercijalne proizvode i usluge, uz navođenje FAO kao izvora i nosioca autorskih prava. Komercijalna upotreba traži dozvolu FAO-a. Navesti "FAO, ECOCROP".
- **Open-Meteo** (prognoza, ECMWF ansambl, arhiva, nadmorska visina): CC BY 4.0, natpis "Weather data by Open-Meteo.com". Besplatni nivo je samo nekomercijalan. Komercijalna upotreba traži plaćeni plan i poziv preko našeg servera (proxy).
- **Open-Meteo Marine:** CC BY 4.0, pozivi iz preglednika bez ključa, označeno "procjena (model)".
- **RainViewer:** lična i obrazovna upotreba, natpis "Weather data by RainViewer", link https://www.rainviewer.com/. Za komercijalnu upotrebu radar se mora izbaciti ili licencirati.
- **ZHMS i Morsko dobro:** prikaz preko našeg servera uz saglasnost obje institucije (vlasnik, 2026-11-10). Pri izvoru piše "uz saglasnost".
- **NASA** (teksture planete): navesti "NASA Earth Observatory".

### Fotografije kultura

Fotografije novih kultura su s Wikimedia Commons (CC0, javno vlasništvo ili CC BY-SA). Autor i licenca su vidljivi na `web/uslovi.html#fotografije`.

- `crop_tresnja_plod.jpg`: "Ehrenbach, ripe cherries on tree", Gerda Arendt, CC0, https://commons.wikimedia.org/wiki/File:Ehrenbach,_ripe_cherries_on_tree.jpg
- `crop_kajsija_plod.jpg`: "Apricots-824626", 夏沐沐, CC0, https://commons.wikimedia.org/wiki/File:Apricots-824626.jpg
- `crop_orah_plod.jpg`: "Juglans regia Echte Walnussfrucht 3", Friedrich Böhringer, CC BY-SA 2.5 (navođenje obavezno), https://commons.wikimedia.org/wiki/File:Juglans_regia_Echte_Walnussfrucht_3.jpg
- `crop_lijeska_plod.jpg`: "Corylus avellana 0005", H. Zell, CC BY-SA 3.0 (navođenje obavezno), https://commons.wikimedia.org/wiki/File:Corylus_avellana_0005.JPG
- `crop_smokva_plod.jpg`: "Ficus carica whole fruits and fruit cut open", Garitzko, javno vlasništvo, https://commons.wikimedia.org/wiki/File:Ficus_carica_whole_fruits_and_fruit_cut_open.jpg
- `crop_nar_plod.jpg`: "Pomegranate cut in half", Susan Slater, CC BY-SA 4.0 (navođenje obavezno), https://commons.wikimedia.org/wiki/File:Pomegranate_cut_in_half.jpg
- `crop_mandarina_plod.jpg`: "Mandarinier Gortyne", Jebulon, CC0, https://commons.wikimedia.org/wiki/File:Mandarinier_Gortyne.jpg

Web kopije: najduža strana 720 px, JPEG q80. Originali: `crop_*_new_src.jpg` (smokva, orah, lijeska, nar) i `crop_*_new2_src.jpg` (orah, lijeska, mandarina; 960 px, 4:3), te `C:\geosavjet-data\raw\photos-crops`. Stare originale ne brisati.

### Tekstura planete

`web/public/tex/earth_day_s.jpg` i `earth_night_s.jpg` (3072 x 1536) su globalne teksture. Regionalni detalj (lon -12 do 42, lat 28 do 58) pravi `data-prep/scripts/30_planet_patch.py`: `earth_day_eu.webp` iz Blue Marble Next Generation (jul 2004, `world.topo.bathy.200407.3x21600x10800.jpg`) i `earth_night_eu.webp` iz Black Marble 2016 (`BlackMarble_2016_3km.jpg`). Izvorni fajlovi: `C:\geosavjet-data\design-assets\nasa`, URL-ovi u `design/ASSETS.md`.

## Skripte

Brojevi u imenima daju redosljed, ali 17, 18 i 20 postoje i za vodu ili validaciju. Važi redosljed iz tabela.

### Zajedničko

| Skripta | Ulaz | Izlaz |
|---|---|---|
| `01_download_vector.py` | OSM izvod Crne Gore (Geofabrik, stanje 2026-10-29), geoBoundaries ADM1, WorldPop 2020 (100 m, običan i constrained) | `C:\geosavjet-data\raw\...` |
| `06_export_boundaries.py` | 25 opština iz OSM-a (`derived/location/municipalities25.gpkg`, admin_level=6, ME-01 do ME-25, uključujući Tuzi, Zetu, Petnjicu i Gusinje) | `web/public/data/boundaries.json` (oko 40 m; `slug`, `name`, `source`). Rezerva `geoboundaries` daje staru listu od 23 jedinice bez Tuzi i Zete |
| `05_build_advisory.py` | regionalni centri savjetodavne službe (`data-prep/geosavjet/advisory.py`) | `web/public/data/advisory.json` (bez imena i telefona) |

Ove granice koriste i karte ostalih stranica i solarni potencijal.

### Pametna poljoprivreda

| Skripta | Ulaz | Izlaz |
|---|---|---|
| `02_export_raster.py terrain` | Copernicus DEM GLO-30 (snimljen 2011-2015) | `raw/raster/terrain.tif` (+ `_20m`): visina, nagib, orijentacija |
| `02_export_raster.py landcover` | ESA WorldCover 2021, 10 m | `raw/raster/landcover.tif` (+ `_20m`) |
| `02_export_raster.py ndvi_2026`, `ndvi_2025` | Sentinel-2 ljetni kompozit, maska oblaka Cloud Score+ | `raw/raster/ndvi_2026.tif`, `ndvi_2025.tif` (+ `_20m`): NDVI, broj čistih snimaka, posljednji dan |
| `04_export_climate.py` | WorldClim (normale 1960-1990), ERA5-Land (vlažnost 2001-2020) | `raw/climate/climate_1km.tif` (klimatske normale, ne današnje vrijeme) |
| `23_export_era5_land.py` | ERA5-Land dnevno i po satu, 1991-2020 (`ECMWF/ERA5_LAND/DAILY_AGGR`, `HOURLY`) | keš `raw/climate/era5/*.npy`; `raw/climate/era5_agroclimate.tif` (oko 11 km): normale, dani s mrazom, kasni mraz (Tmin ≤ -2 °C poslije 1. i 15. aprila), Chill Portions (Dynamic i sati 0-7,2 °C, 1. novembar do 28. februar), toplotna suma (baza 10 °C), dani ≥ 35 °C, na 13 visinskih nivoa od -1500 do +1500 m, i `precip_ratio` |
| `24_export_soilgrids.py` | SoilGrids 2.0, 250 m, WCS | `raw/soil/soil_0-30cm_100m.tif`: pH, glina %, pijesak %, organski ugljenik g/kg, skelet % (0-30 cm) |
| `04_extract_urban_landuse.py` | OSM izvod | `C:\geosavjet-data\derived\urban_landuse.gpkg` (izgrađeno = ocjena 0) |
| `03_build_suitability.py` | rasteri, klima, izgrađeno, `data-prep/config/crops.json` | `web/public/data/suitability/` (12 kultura × 25 opština, 20 m; zone, `best.json`, pregled države na 100 m) |
| `31_mask_public_green.py` | gotovi rezultati pogodnosti (kopija prije reza: `derived/suitability-before-public-green-2026-12-02`), OSM: parkovi, igrališta, školska dvorišta, groblja, trava i zelenilo 30 m oko stambenih zgrada (`building=apartments` ili 4 i više spratova); dvorišta kuća ostaju | isti fajlovi u `suitability/`, bez novog računanja ocjena, plus `<opština>/public.bin.gz` (1 = javno zelenilo, ista mreža od 20 m); poslije toga `node web/scripts/best-areas.ts` piše `best.json` |
| `27_export_varieties.py` | `data-prep/config/varieties.json`, `crops.json` | `web/public/data/varieties.json` (samo sorte s izvorom) |
| `08_report_canyons.py` | rasteri, build | `docs/reports/` (samo provjera) |

Napomene:

- Težine u `crops.json` su privremene i čekaju potvrdu agronoma.
- Ocjena 0: izgrađeno, voda, OSM naselja, snijeg i led, močvarna trava, mangrove (`scoring.hard_mask`). Pokrivač ne ograničava ocjenu.
- Kasni mraz: trešnja i orah pogađa granicu od 30 % godina (privremeno; 0,3 preuzeto od kajsije, `docs/research/2026-11-25-new-crops-montenegro.md`). Breskva: granica 50 gdje mraz poslije 1. aprila pogađa u bar 50 % godina, fajl `breskva/<opština>.frost.bin.gz`.
- Trešnja, orah, smokva, nar i mandarina imaju profil po FAO ECOCROP rasponima. Kajsija i lijeska su `"status": "uskoro"` i ne grade se.
- `tree_share` (WorldCover) i `osm_plantation_share` (OSM voćnjaci i vinogradi) su samo oznake u zonama.
- FAO ECOCROP se unosi ručno, s data sheeta `https://ecocrop.apps.fao.org/ecocrop/srv/en/dataSheet?id=<kod>` (trešnja 8965, kajsija 2398, orah 2315, lijeska 2246, smokva 1071, nar 1829, mandarina 718). Kopije su u `C:\geosavjet-data\raw\ecocrop`. Rasponi su globalni, nisu za Crnu Goru i nisu validirani. Vrijednosti su u `varieties.json` (ključ `ecocrop`), rasponi u `crops.json` (`ecocrop_note`).

### Poslovna lokacija

Tvrda pravila isključe ćelije u kojima posao ne može da radi, uz razlog. Svaka preostala ćelija dobija broj za tu vrstu posla. Taj broj se poredi s medijanom postojećih mjesta u Crnoj Gori (50 bodova = medijana). Metod je odobrio vlasnik 2026-11-10. AHP težine nisu korištene, jer objavljene težine za Crnu Goru ne postoje.

- **kafić, restoran, apoteka, market, pošta:** Huffov model (Huff 1963), kupci koji bi izabrali novo mjesto. Beta 2 (restoran 1,5), do 1,6 km vazdušno. U ocjeni su samo stanovnici. Zaposleni, učenici i posjetioci se kod kafića i restorana prikazuju kao informacija.
- **pošta** (od 11. 11. 2026. zamjenjuje dostavnu bazu, odluka vlasnika): isti model kao apoteka. Konkurenti su pošte iz OSM-a (`amenity=post_office`). Model vožnje do adresa ostaje u kodu, ali ga nijedna vrsta ne koristi.
- **škola:** djeca 6-14 godina bez osnovne škole na 4 km (granicu odredio vlasnik), model maksimalnog pokrivanja (Church i ReVelle 1974, pohlepna verzija).

Pravila i izvori su u `data-prep/config/business_types.json` (polje `sources`). Računica je u `web/src/analysis/location.ts`, opis za posjetioce u `backend/data/own_docs/metod_poslovna.md`.

Stanovništvo je iz **popisa 2023** (zbir 623.633). Unutar opštine raspoređuje se po zapremini zgrada iz GHSL-a. Djeca 6-14 se raspoređuju po udjelu djece iz WorldPop-a (zbir oko 69 hiljada). Sajt to piše kao "procjena, usklađena s popisom 2023".

| Skripta | Ulaz | Izlaz |
|---|---|---|
| ručno | MONSTAT Popis 2023, Tabele 1 i 4 (xlsx, data.gov.me, 2026-11-10); WorldPop 2020 constrained (grupe 5-9, 10-14) | `raw/census2023/tabela1.xlsx`, `tabela4.xlsx`; `raw/population/age/mne_{f,m}_{5,10}_2020_constrained.tif` |
| `17_location_boundaries.py` | OSM `admin_level=6`, ISO3166-2 ME-*, popis | `derived/location/municipalities25.gpkg`; `web/public/data/location/municipalities.json` (oko 30 m). Staje ako nije 25 opština ili se ime ne slaže s popisom |
| `18_export_ghsl_volume.py` | GHSL 2020 (`JRC/GHSL/P2023A/GHS_BUILT_V/2020`) | `raw/population/ghsl_built_v_2020.tif` (zapremina, m3 po ćeliji od 100 m) |
| `09_build_location_features.py` | OSM, popis, GHSL, WorldPop, `terrain.tif`, `landcover.tif`, `business_types.json` | `web/public/data/location/config.json`, `features_r8.json` (H3 r8, cijela država), `features_r9/<opština>.json` (25 fajlova, r9), `population_check.json` |
| `location_network.py` | pomoćni modul, ne pokreće se sam: OSM mreža za automobile, OSRM brzine | po ćeliji: udaljenost do magistrale, do škole, stanovnici, radnje i restorani za 15 i 30 min |
| `13_build_location_points.py` | OSM, `business_types.json` | `web/public/data/location/points.json`, `roads.json`, `sources.json` |
| `20_validate_location.ts` | fajlovi iznad | `web/public/data/location/benchmarks.json`, `validation.json`. Pokreće se iz korijena: `node data-prep/scripts/20_validate_location.ts` |

Rezultati (2026-11-10). Medijane: kafić 338 kupaca, restoran 211, apoteka 1.915, market 416, pošta 3.453 stanovnika, škola 288 djece. Provjera "izostavi jedno mjesto" (pogodak u najboljih 20 % ćelija opštine; slučajno 20 %): apoteka 47 %, market 43 %, restoran 39 %, kafić 37 %, pošta 58 %. Beta nije podešavana prema ovoj provjeri.

Oko 94 % djece od 6 do 14 živi do 4 km od škole ucrtane u OSM-u. U Plužinama, Šavniku i Žabljaku OSM ima skoro nijednu školu, pa alat tamo vidi previše nepokrivene djece.

### Solarni potencijal

| Skripta | Ulaz | Izlaz |
|---|---|---|
| `10_solar_pvgis.py` | PVGIS API (EU JRC, bez ključa): 10 mjesta i 2 slučajne tačke po opštini | keš `C:\geosavjet-data\raw\solar\pvgis` |
| `11_solar_calibrate.py` | keš PVGIS, `config/solar.json` | parametri oblaka u `config/solar.json`; `web/public/data/solar/validation.json` |
| `12_build_solar.py` | terrain, landcover, klima, OSM, `municipalities25.gpkg` | `web/public/data/solar/config.json`, `yield_100m.bin.gz`, `yield_meta.json`, `features_r8.json` |
| `13_build_solar_layers.py` | OSM, keš PVGIS | `protected.json`, `grid_lines.json`, `pvgis_monthly.json`, `layers_sources.json`, `terrain_100m.bin.gz`, `terrain_meta.json` |
| `32_build_roofs.py` | OSM zgrade i mjesta, `municipalities25.gpkg`, `yield_100m.bin.gz`, `terrain_100m.bin.gz`, `config/solar.json` (blok `roofs`) | `solar/roofs/`: `<opština>.json.gz` (223.066 zgrada, 2026-12-02), `settlement_mask.json.gz` (naselja: 40 m oko zgrada, bar 8 zgrada, bez vode i šume), `settlements.json` (pretraga bez mreže), `sources.json` |

Proizvodnja je procjena modela (fiksni panel 30°, jug, 14 % gubitaka), provjerena prema PVGIS-u, koji je i sam model, a ne mjerenje. Zadnji build: 2026-11-02.

Krovovi su OSM obrisi zgrada, ne stvarni krovovi: nagib, sjenka i prepreke se ne vide, a visinu ima samo mali dio zgrada. Korisnih 40 % krova i 0,2 kWp po m² su privremene pretpostavke dok ih stručnjak ne potvrdi. Adrese, kućni brojevi i vlasnici se ne čuvaju.

### Voda

| Skripta | Ulaz | Izlaz |
|---|---|---|
| `10_extract_lakes.py` | OSM vode, granice, `config/water_lakes.json` | `raw/water/lakes.geojson`, `web/public/data/water/lakes.json` |
| `11_export_water_scenes.py` | Sentinel-2 (Earth Engine), `lakes.geojson` | `raw/water/scenes/<jezero>_<godina>.json` |
| `12_build_water_json.py` | scene | `web/public/data/water/series/<jezero>.json`, `summary.json` |
| `13_build_water_layers.py` | OSM, HydroRIVERS, JRC Global Surface Water (Earth Engine), granice | `bodies.json`, `wetlands.json`, `rivers.json`, `streams.json`, `hydro.json`, `occurrence.png`, `occurrence.json`, `index.json`, `sources.json` |
| `14_extract_water_extra.py` | OSM (vode, obala), `config/water_extra.json` | `raw/water/extra.geojson`, `web/public/data/water/monitor.json` |
| `15_export_water_extra.py` | Sentinel-2, `extra.geojson` | `raw/water/scenes_extra/<tijelo>_<godina>.json` |
| `16_build_water_extra.py` | scene | `series/<tijelo>.json`, dopuna `monitor.json` |

Vrijednosti skripti 10 do 16 su satelitski indeksi (NDCI kao zamjena za hlorofil, crvena refleksija kao zamjena za mutnoću, površina vode), ne laboratorijska mjerenja. Serije idu od 2019.

Stranica Voda prikazuje tri bloka, koji se ne spajaju: **Laboratorija** (stvarni podaci), **Uživo** (stvarni podaci, nekontrolisani; Open-Meteo je model) i **Satelit** (procjena). Službene ocjene se prepisuju doslovno. Riječi "bezbjedno" i "opasno" se ne koriste.

| Skripta | Ulaz | Izlaz |
|---|---|---|
| `17_build_water_lab.py` | ZHMS, Godišnji izvještaj o stanju kvaliteta voda za 2025. (PDF, 160 strana, 2026-04-06) u `raw/water/zhms/vode_2025.pdf`; `config/water_lab.json` | `web/public/data/water/lab_2025.json`: 49 mjernih mjesta, min, srednja i max po parametru, ocjena ZHMS (Pravilnik, Sl. list CG 25/2019), ukupna ocjena (Tabela 5.3.1.1) |
| `18_build_water_bathing.py [--refresh]` | monitoring.morskodobro.me (javni JSON servisi, pauza 0,6 s, keš `raw/water/morskodobro`) | `bathing.json` (116 kupališta, sezone 2020-2026), `bathing_detail_<godina>.json` |
| `19_build_water_live.py [--links-only]` | `config/water_stations.json`; ZHMS stranice stanica (`aws-graph-h.php`) | `links.json`, `sources_official.json`, `hydro_live.json` (7 dana, snimak 2026-11-10) |

Napomene:

- **Morsko dobro** objavljuje samo klasu (Odlična, Dobra, Zadovoljavajuća, Loša) po Pravilniku o kvalitetu vode za kupanje (Sl. list CG 28/19, usklađen s Direktivom 2006/7/EZ), bez brojeva bakterija. Sajt te brojeve za kupališta ne prikazuje.
- **ZHMS izvještaj** daje min, srednju i max godine. Bakterije ima 10 mjesta: prelazne (Ušće Sutorine, Ušće Risanske rijeke, Ušće Škurde, Rijeka kod Opatova, Bojana desni rukavac; Tabela 5.3.2.1.3.1b, str. 117) i priobalne (Mirišta, Oblatno, Ispod hotela Park, Perazića do, Dobre vode; Tabela 5.3.2.1.4.1b, str. 119). Parametri: E. coli, crijevne enterokoke, koliformne klice (u 100 ml) i ukupan broj živih klica (u 1 ml). Rijeke i jezera nemaju bakterija.
- Uz bakterije izvještaj nema ocjenu ni graničnu vrijednost (`bacteria.limit: null`). Direktiva 2006/7/EZ važi za kupališta, ne za ova četiri uzorka. Za ostale vode sajt piše "Nemamo informacija za sada."
- Ručna provjera izvučenih vrijednosti: str. 93, 99, 103, 106-108, 115, 117, 119. Skripta staje ako mjesto nema vrijednosti ili klase.
- Metali i pesticidi (Tabele 5.3.1.1b i 5.3.2.1.1c) još nisu izvučeni. Izvještaj za 2024. ima iste tabele (str. 108-112, 115-124); dodaje se u `config/water_lab.json`.
- **ZHMS stanice** šalju nepotpun TLS lanac (nedostaje Let's Encrypt međusertifikat "YE2"). Skripta 19 ne isključuje provjeru sertifikata. Dodaje međusertifikat i unakrsno potpisani korijen s letsencrypt.org u certifi paket (`raw/water/certs`). ZHMS upozorava da podaci u realnom vremenu nijesu kontrolisani i mogu biti pogrešni. Vremena su lokalna.
- **Uživo proxyji** (Cloudflare Pages Functions): `/kupalista/{calendar,round,beach}` (keš 6 h u sezoni 15.05.-20.10., inače 7 dana) i `/hidro/series?s=<šifra>` (keš 30 min). Kad ne rade (nema ih u `npm run dev`), stranica prikazuje snimke iz skripti 18 i 19 uz napomenu "nije dostupno uživo, prikazan naš snimak od ...".
- **Dnevno osvježavanje:** `.github/workflows/hydro-refresh.yml` (04:23 UTC, ili ručno, `workflow_dispatch`) pokreće skriptu 19 (Python 3.13, samo `certifi`, bez tajni) i commituje `hydro_live.json` ako se promijenio. Radi tek nakon `push`-a repozitorijuma.

#### Copernicus, još nije uključeno

- **CLMS Lake Water Quality 100 m v2** (Sentinel-2, 10-dnevno: mutnoća, hlorofil-a, suspendovane materije, cijanobakterije; `/eodata/CLMS/bio-geophysical/lake_water_quality/lwq-nrt_global_100m_10daily_v2/`). Preuzimanje traži besplatan nalog na dataspace.copernicus.eu. Za isječak oko naših jezera treba `CDSE_S3_ACCESS_KEY` i `CDSE_S3_SECRET_KEY` u `.env`, samo na serveru ili računaru autora.
- **Copernicus Marine, ocean colour za Sredozemlje** (oko 100 m): nalog na marine.copernicus.eu, `COPERNICUSMARINE_SERVICE_USERNAME` i `COPERNICUSMARINE_SERVICE_PASSWORD` u `.env`. Proizvod i pokrivenost Jadrana treba potvrditi.

### Validacija

Skripte samo čitaju i ne mijenjaju model, konfiguraciju ni objavljene podatke. Pokreću se s `-X utf8`, na primjer `C:/geosavjet-venv/Scripts/python.exe -X utf8 data-prep/scripts/21_validate_solar.py`.

| Skripta | Šta provjerava | Izlaz |
|---|---|---|
| `20_validate_crops.py` | pogodnost kultura prema vinogradima i voćnjacima iz OSM-a (`landuse=vineyard`, `orchard`), u tri verzije; `GEOSAVJET_CHECK_PUBLISHED=0` isključuje poređenje s objavljenim fajlovima | `web/public/data/validation/crops.json`, keš `derived/validation/plantations.gpkg` |
| `21_validate_solar.py` | proizvodnja prema nezavisnim PVGIS tačkama (bar 3 km od korištenih) i 4 lokacije iz planova | `web/public/data/validation/solar.json`, `derived/validation/solar_points_2026-11.json` |
| `20_validate_location.ts` | poslovna lokacija | `benchmarks.json`, `validation.json` |

Rezultati (2026-11-18, AUC): vinova loza 0,82 (34 vinograda), maslina 0,87, voće na sjeveru 0,87, voće na jugu 0,72. Solarna proizvodnja je u prosjeku 3,9 % od PVGIS-a na 60 tačaka. Ograničenje: puni model za maslinu dostiže "pogodno" na 5 % površine maslinjaka. Izvještaj: `docs/reports/validation-2026-11.md`.

### GEO Savjetnik

| Skripta | Ulaz | Izlaz |
|---|---|---|
| `backend/scripts/ingest.py` | `C:\geosavjet-data\raw\docs` (PDF, HTML), `backend/data/own_docs/*.md`; Ollama za vektore | `backend/data/index_v2.sqlite` (nije u Git-u) |
| `backend/scripts/reindex.py` | postojeći indeks | novi indeks bez ponovnog čitanja PDF-ova |
| `backend/scripts/export_web_index.py` | `index_v2.sqlite`, `own_docs`; Ollama `bge-m3` na 127.0.0.1:11434 | `web/public/geo/index.bin` (tekst, BM25), `web/public/geo/vectors.bin` (bge-m3) |

Bez Ollame novi dijelovi dobijaju nulti vektor i nalaze se samo preko BM25. Zadnji izvoz: 2026-11-10, 60 dijelova iz šest `own_docs` dokumenata, svi s bge-m3 vektorima. Detalji: `backend/README.md`.

## Osvježavanje

- **Ručno:** skripte redom, kako su u tabelama. Skripte 18 i 19 pišu preko svojih izlaza.
- **Dnevno:** `hydro_live.json` (`hydro-refresh.yml`).
- **Earth Engine:** `.github/workflows/refresh-data.yml` može ponovo izvesti NDVI i vodu i otvoriti pull request. Mjesečni raspored je isključen do odbrane (11.12.2026). Ručno (`workflow_dispatch`) traži tajne opisane na vrhu fajla i još nikad nije pokrenut.
