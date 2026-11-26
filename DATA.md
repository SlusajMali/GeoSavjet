# Podaci u GeoSavjetu: kako su napravljeni

Sajt ne računa ništa iz sirovih podataka dok radi. Sve teške obrade urađene su unaprijed na računaru autora, Python skriptama iz `data-prep/scripts/` i `backend/scripts/`, a rezultat su mali fajlovi u `web/public/data/` i `web/public/geo/`. Ti fajlovi su u Git-u, pa sajt radi odmah nakon `git clone`.

## Đe su sirovi podaci

- Sirovi ulazi (OSM izvod, rasteri iz Earth Engine-a, WorldPop, granice, keš PVGIS odgovora, scene za vodu, dokumenti za GEO) nalaze se u `C:\geosavjet-data` na računaru autora. **Nisu u Git-u** (nekoliko GB), a `.gitignore` sprječava da se slučajno dodaju (`*.tif`, `*.pbf`, `*.gpkg`, `*.zip`...).
- Folder se može promijeniti promjenljivom `DATA_DIR` u `.env`.
- Python: 3.13 (rezerva 3.12), paketi u `data-prep/requirements.txt`. Na autorovom računaru: `C:/geosavjet-venv/Scripts/python.exe`.
- Earth Engine: projekat `geo-savjet`, besplatna (unpaid) upotreba, prijava preko `earthengine authenticate`.

Skripte nikad ne pišu preko postojećeg izlaza: ako izlazni fajl ili folder već postoji, skripta staje i traži da ga sami uklonite.

## Statično i živo

| Vrsta | Šta | Kad se mijenja |
|---|---|---|
| Statično (u Git-u) | granice, pogodnost za kulture, poslovna lokacija, solarni potencijal, slojevi i serije za vodu, rezultati provjere tačnosti, indeks za GEO | samo kad se skripte ponovo pokrenu |
| Živo (preko našeg servera, keš) | ocjene kupališta (Morsko dobro, `/kupalista`), vodostaj i temperatura vode ZHMS stanica (`/hidro`); kad ne rade, stranica pokazuje snimak i njegov datum | keš 30 min do 7 dana |
| Živo (s interneta, u pregledniku) | podloga karte (OpenFreeMap, EOX), vrijeme i more (Open-Meteo, Open-Meteo Marine), za Moju parcelu još Open-Meteo ansambl, arhiva i nadmorska visina, kišni radar (RainViewer), PVGIS za kliknutu tačku (preko `/pvgis` proxyja), objekti iz Overpass API-ja, pretraga mjesta (Photon), vrijeme putovanja (Valhalla) | pri svakom otvaranju stranice |
| Živo (na serveru) | odgovori GEO Savjetnika (Gemini API, preko `/geo`) | pri svakom pitanju |

### Moja parcela

Prognoza, ansambl ECMWF (51 varijanta, za mraz), arhiva od 1. marta i nadmorska visina dolaze od Open-Meteo (CC BY 4.0, uz natpis "Weather data by Open-Meteo.com"). Besplatni nivo je samo za nekomercijalnu upotrebu: ako GeoSavjet postane komercijalan, treba plaćeni plan i poziv preko našeg servera (proxy), da ključ ne bude u pregledaču. Kišni radar je RainViewer (uslovi za ličnu i obrazovnu upotrebu, natpis "Weather data by RainViewer" s linkom na https://www.rainviewer.com/); za komercijalnu upotrebu radar se mora izbaciti ili licencirati. Upisi dugmeta "Zalio sam" ostaju u pregledaču (localStorage) i ne šalju se nikome.

## Skripte, redom

Brojevi u imenima daju redosljed. Komanda: `C:/geosavjet-venv/Scripts/python.exe data-prep/scripts/<ime>.py`.

### Zajedničko

| Skripta | Ulaz | Izlaz | Datum podataka |
|---|---|---|---|
| `01_download_vector.py` | Geofabrik OSM izvod za Crnu Goru, geoBoundaries ADM1, WorldPop 2020 (100 m, običan i "constrained") | `C:\geosavjet-data\raw\...` | preuzeto 2026-10-29 (OSM stanje tog dana; WorldPop je 2020) |
| `06_export_boundaries.py` | 25 sadašnjih opština iz OpenStreetMap-a (`derived/location/municipalities25.gpkg` iz `17_location_boundaries.py`, relacije `admin_level=6`, ME-01 do ME-25, s Tuzima i Zetom), © OpenStreetMap contributors, ODbL 1.0. Rezerva: `06_export_boundaries.py geoboundaries` daje staru datoteku od 23 jedinice (geoBoundaries ADM1, CC BY 4.0, bez Tuzi i Zete) | `web/public/data/boundaries.json` (pojednostavljeno oko 40 m, `slug` i `name` sa dijakritikom, polje `source`; karte poljoprivrede, solarnog potencijala i vode) | OSM izvod 2026-10-29, prebačeno 2026-11-10 |
| `05_build_advisory.py` | spisak regionalnih centara savjetodavne službe (u `data-prep/geosavjet/advisory.py`) | `web/public/data/advisory.json` (najbliži centar po opštini, bez imena i telefona) | 2026-10-29 |

### Pametna poljoprivreda

| Skripta | Ulaz | Izlaz | Datum podataka |
|---|---|---|---|
| `02_export_raster.py terrain` | Copernicus DEM GLO-30 (Earth Engine) | `raw/raster/terrain.tif` (+ `_20m`): visina, nagib, orijentacija | DEM je snimljen 2011-2015 |
| `02_export_raster.py landcover` | ESA WorldCover 2021, 10 m | `raw/raster/landcover.tif` (+ `_20m`) | 2021 |
| `02_export_raster.py ndvi_2026` i `ndvi_2025` | Sentinel-2 ljetni kompozit, maska oblaka Cloud Score+ | `raw/raster/ndvi_2026.tif`, `ndvi_2025.tif` (+ `_20m`): NDVI, broj čistih snimaka, posljednji dan | ljeto 2026. i ljeto 2025. |
| `04_export_climate.py` | WorldClim (normale 1960-1990), ERA5-Land (vlažnost 2001-2020) | `raw/climate/climate_1km.tif` | klimatske normale, ne današnje vrijeme; od 2026-11-18 ih koristi solarni model, a poljoprivreda samo raspored padavina |
| `23_export_era5_land.py` | ERA5-Land dnevno i po satu, 1991-2020 (Earth Engine `ECMWF/ERA5_LAND/DAILY_AGGR` i `HOURLY`), Copernicus licenca | keš `raw/climate/era5/*.npy`, izlaz `raw/climate/era5_agroclimate.tif` (mreža ERA5-Land 0,1°): normale, dani s mrazom, vjerovatnoća kasnog mraza (Tmin ≤ -2 °C poslije 1. i 15. aprila), zimsko hlađenje (Chill Portions po Dynamic modelu i sati 0-7,2 °C, prosjek i 10. percentil, zima 1. novembar do 28. februar), toplotna suma (baza 10 °C, april do oktobar), dani ≥ 35 °C, svaki indeks na 13 visinskih nivoa od -1500 do +1500 m, i odnos padavina 1991-2020 prema 1961-1990 (`precip_ratio`) | normale 1991-2020, oko 11 km; na 20 m se spušta temperaturnim gradijentom 6,5 °C na 1000 m (`geosavjet/agroclimate.py`), a kasni mraz se u udolinama sa hladnim vazduhom čita do 3 °C hladnije (`layers.POOL_DROP_C`, privremeno); padavine su WorldClim raspored od 1 km puta `precip_ratio`, jer je kiša iz ERA5-Land previše razmazana |
| `24_export_soilgrids.py` | SoilGrids 2.0 (ISRIC), 250 m, WCS servis (REST je pauziran), CC BY 4.0 | sirovo `raw/soil/<var>_<dubina>_mean.tif`, izlaz `raw/soil/soil_0-30cm_100m.tif` na mreži `terrain.tif`: pH u vodi, glina %, pijesak %, organski ugljenik g/kg, skelet % (prosjek 0-30 cm po debljini slojeva) | globalni model, na kršu i strminama slab, zato "procjena, niska pouzdanost" |
| `04_extract_urban_landuse.py` | OSM izvod (stambeno, industrijsko, zgrade...) | `C:\geosavjet-data\derived\urban_landuse.gpkg` (izgrađeno = ocjena 0) | OSM 2026-10-29 |
| `03_build_suitability.py` | svi rasteri iznad, klima, izgrađeno, `data-prep/config/crops.json` (težine, privremene, čekaju potvrdu agronoma) | `web/public/data/suitability/` (12 kultura x 25 opština iz OSM-a na 20 m, sa Tuzima i Zetom; trešnja, orah, smokva, nar i mandarina imaju profil po FAO ECOCROP rasponima, a kajsija i lijeska imaju od 2026-11-26 `"status": "uskoro"` i ne grade se (odluka vlasnika); od 2026-11-26 kasni mraz za trešnju i orah pogađa granicu od 30 % godina, ne 50 % (privremeno, čeka potvrdu agronoma; 0,3 preuzeto od kajsije, `docs/research/2026-11-25-new-crops-montenegro.md`); od 2026-11-19 breskva ima granicu za kasni mraz (najviše 50 gdje mraz poslije 1. aprila pogađa u bar 50 % godina) i fajl `breskva/<opština>.frost.bin.gz` (udio godina u % gdje je granica spustila ocjenu, inače 0), pregled države na 100 m, zone, `best.json`). Od 2026-11-10 pokrivač zemljišta ne ograničava ocjenu: ocjenu 0 dobijaju samo izgrađeno, voda, OSM naselja, snijeg i led, močvarna trava i mangrove (`scoring.hard_mask`); svaka zona nosi `tree_share` (udio WorldCover drveća) i `osm_plantation_share` (udio OSM voćnjaka i vinograda iz `derived/validation/plantations.gpkg`), samo kao oznaku | build 2026-11-10 |
| `27_export_varieties.py` | `data-prep/config/varieties.json` (baza sorti s izvorima i citatima), `crops.json` | `web/public/data/varieties.json` (sorte za "Sorte" u popupu zone: gdje su zabilježene u CG i potreba za hlađenjem u Chill Portions, Dynamic model, samo s izvorom) | izvori u fajlu, pregled 2026-11-18 |
| FAO ECOCROP (ručno, 2026-11-19) | data sheet po vrsti, `https://ecocrop.apps.fao.org/ecocrop/srv/en/dataSheet?id=<kod>`: trešnja 8965, kajsija 2398, orah 2315, lijeska 2246, smokva 1071, nar 1829, mandarina 718; kopije stranica u `C:\geosavjet-data\raw\ecocrop` | vrijednosti sa citatom u `varieties.json` (ključ `ecocrop`), rasponi u `crops.json` (`ecocrop_note` objašnjava svaki broj) | globalni rasponi za vrstu, nisu za Crnu Goru; nije validirano (u OSM-u nema zasada tih vrsta) |
| `08_report_canyons.py` | rasteri + postojeći build | izvještaj u `docs/reports/` (samo provjera, ne mijenja podatke) | |

### Poslovna lokacija

Metod iz runde 7 (vlasnik ga je odobrio 2026-11-10): prvo tvrda pravila isključe ćelije u kojima posao ne može da radi i kažu zašto, zatim se za svaku preostalu ćeliju izmjeri jedan broj za tu vrstu posla, pa se taj broj uporedi s medijanom postojećih mjesta iste vrste u Crnoj Gori (50 bodova = medijana). Mjereni broj zavisi od vrste:

- **kafić, restoran, apoteka, market, pošta**: Huffov model (Huff 1963), koliko stanovnika bi izabralo novo mjesto umjesto postojećih; beta 2 (restoran 1,5), kupci do 1,6 km vazdušno; u ocjenu ulaze samo stanovnici, a kod kafića i restorana zaposleni, učenici i posjetioci u krugu se samo prebroje i pokažu (nije u ocjeni, samo informacija);
- **pošta** (od 11. 11. 2026, zamijenila dostavnu bazu odlukom vlasnika, jer je dostavna baza veliki logistički centar koji ne ide u centar grada): isti model kao apoteka, a konkurenti su samo postojeće pošte iz OSM-a (amenity=post_office), kurirske službe nisu; model vožnje do adresa za dostavu ostaje u kodu i podacima, ali ga nijedna vrsta posla sad ne koristi;
- **škola**: djeca od 6 do 14 godina bez osnovne škole na 4 km, model maksimalnog pokrivanja (Church i ReVelle 1974, pohlepna verzija).

Sva pravila, parametri i izvori su u `data-prep/config/business_types.json` (polje `sources` ima pune citate), a računica je na sajtu, u `web/src/analysis/location.ts`. Opis za posjetioce i GEO: `backend/data/own_docs/metod_poslovna.md`. Nijedna ocjena ne koristi težine po procjeni: AHP težine su izbačene 10. 11. 2026. odlukom vlasnika, jer objavljene težine za Crnu Goru ne postoje. Provjera na postojećim mjestima (pogodak u najboljih 20 %, slučajno 20 %), staro s AHP prema novo: apoteka 47,1 % prema 47,1 %, market 42,9 % prema 42,9 %, restoran 38,8 % prema 29,1 %, kafić 37,4 % prema 27,8 %, dostavna baza 10,3 % prema 8,2 % (zamijenjena poštom 11. 11. 2026: pošta 57,7 %, AUC 0,753). Granicu od 4 km je odredio vlasnik.

Granice: ovaj alat koristi **25 sadašnjih opština** iz OpenStreetMap-a (administrativna granica nivoa 6, oznake ME-01 do ME-25, znači i Tuzi, Zeta, Petnjica i Gusinje). Od 2026-11-10 iste granice koriste i `boundaries.json` (karte ostalih stranica) i solarni potencijal.

Stanovništvo: broj stanovnika svake opštine je tačno iz **popisa 2023** (MONSTAT, konačni rezultati, saopštenje 133/2024, Tabela 1 i Tabela 4, preuzeto s data.gov.me, CC BY). Unutar opštine ljudi se raspoređuju po zapremini stambenih zgrada iz **GHSL GHS-BUILT-V R2023A, epoha 2020** (EU JRC, CC BY 4.0, preko Earth Engine-a), jer zapremina zna za spratnost, a WorldPop ne. Djeca od 6 do 14 godina su iz popisa (četiri petine grupe 5 do 9 i cijela grupa 10 do 14), raspoređena po udjelu djece iz **WorldPop 2020 constrained age structures** (CC BY 4.0). Na sajtu to piše kao "procjena, usklađena s popisom 2023". Zbir je 623.633 stanovnika (kao popis) i oko 69 hiljada djece od 6 do 14 godina.

Redosljed pokretanja:

| Skripta | Ulaz | Izlaz | Datum podataka |
|---|---|---|---|
| ručno preuzimanje | MONSTAT Popis 2023, Tabela 1 (stanovnici po opštini) i Tabela 4 (petogodišnje starosne grupe), xlsx s data.gov.me; WorldPop 2020 constrained age structures za Crnu Goru (grupe 5-9 i 10-14, muški i ženski) | `raw/census2023/tabela1.xlsx`, `tabela4.xlsx`; `raw/population/age/mne_{f,m}_{5,10}_2020_constrained.tif` | preuzeto 2026-11-10; popis 2023, WorldPop 2020 |
| `17_location_boundaries.py` | OSM izvod (relacije `boundary=administrative`, `admin_level=6`, `ISO3166-2` = ME-*), `tabela1.xlsx` (provjera imena i broja) | `derived/location/municipalities25.gpkg` (puna granica), `web/public/data/location/municipalities.json` (pojednostavljeno oko 30 m, slug, ime, ISO oznaka, broj stanovnika po popisu) | OSM 2026-10-29; staje ako opština nije tačno 25 ili se ime ne slaže s popisom |
| `18_export_ghsl_volume.py` | GHSL GHS-BUILT-V R2023A 2020 (Earth Engine `JRC/GHSL/P2023A/GHS_BUILT_V/2020`) | `raw/population/ghsl_built_v_2020.tif` (ukupna i nestambena zapremina, m3 po 100 m ćeliji, ista mreža kao `terrain.tif`) | epoha 2020 |
| `09_build_location_features.py` (uvozi `location_network.py`) | OSM izvod (mjesta, zgrade, namjena zemljišta, putevi, pješačke zone, stari grad), 25 opština, popis, GHSL, WorldPop 2020 (ukupno i djeca), `terrain.tif`, `landcover.tif`, `config/business_types.json` | `web/public/data/location/config.json`, `features_r8.json` (cijela država, H3 rezolucija 8), `features_r9/<opština>.json` (25 fajlova, opština i 12 prstenova susjeda, rezolucija 9), `population_check.json` (popis prema našem zbiru i prema WorldPop-u, po opštini) | OSM 2026-10-29, popis 2023, GHSL i WorldPop 2020, WorldCover 2021 |
| `location_network.py` | (pomoćni modul, ne pokreće se sam) OSM mreža puteva za automobile, brzine OSRM profila, bez saobraćaja i bez jednosmjernih ulica | po ćeliji: udaljenost po putu do magistralnog ili regionalnog puta, vazdušna udaljenost do osnovne škole, stanovnici, radnje i restorani dostupni za 15 i 30 minuta vožnje | |
| `13_build_location_points.py` | OSM izvod, kategorije iz `config/business_types.json` | `web/public/data/location/points.json`, `roads.json`, `sources.json` | OSM 2026-10-29 |
| `20_validate_location.ts` (Node, iz korijena repozitorijuma: `node data-prep/scripts/20_validate_location.ts`) | fajlovi iznad; isti model kao sajt (`web/src/analysis/location.ts`) | `web/public/data/location/benchmarks.json` (medijane postojećih mjesta po vrsti posla, 50 bodova = medijana), `validation.json` (provjera "izostavi jedno mjesto", osjetljivost na betu, pokrivenost škola) | build 2026-11-10 |

Napomene:

- Brojevi objekata, zgrada i puteva su prebrojani iz OSM-a (stvarni podaci); stanovništvo po ćeliji je procjena, usklađena s popisom; ocjenu i rangiranje računa sajt.
- Medijane (2026-11-10): kafić oko 338 kupaca (1.008 mjesta), restoran oko 211 (1.251), apoteka oko 1.915 (186), market oko 416 (1.067), pošta oko 3.453 stanovnika (89 pošta prolazi pravila, od 11. 11. 2026; ranije dostavna baza), škola oko 288 djece (145 škola).
- Provjera "izostavi jedno mjesto": postojeće mjesto se izbriše iz podataka i izračuna kao novo; pogodak je ako padne u najboljih 20 % ćelija svoje opštine (slučajno bi bilo 20 %). Apoteka 47 %, market 43 %, restoran 39 %, kafić 37 %, pošta 58 % (od 11. 11. 2026). Beta nije podešavana prema ovoj provjeri.
- Oko 94 % djece od 6 do 14 godina živi do 4 km od osnovne škole ucrtane u OSM-u (156 škola). U Plužinama, Šavniku i Žabljaku OSM skoro nema ucrtanih škola, pa tamo alat vidi previše nepokrivene djece.
- Brojevi skripti se ponavljaju (17, 18 i 20 postoje i za vodu ili validaciju); važi redosljed iz ove tabele.

### Solarni potencijal

| Skripta | Ulaz | Izlaz |
|---|---|---|
| `10_solar_pvgis.py` | PVGIS API (EU JRC, bez ključa), 10 imenovanih mjesta + 2 slučajne tačke po opštini | keš u `C:\geosavjet-data\raw\solar\pvgis` |
| `11_solar_calibrate.py` | keš PVGIS-a, `config/solar.json` | parametri oblaka upisani u `config/solar.json`, `web/public/data/solar/validation.json` (provjera na 10 mjesta koja nisu korištena za podešavanje) |
| `12_build_solar.py` (`--overwrite` zamjenjuje postojeće izlaze) | terrain, landcover, klima, OSM (putevi, dalekovodi, naselja), 25 OSM opština (`municipalities25.gpkg`) | `web/public/data/solar/config.json`, `yield_100m.bin.gz`, `yield_meta.json`, `features_r8.json` (25 opština, i Tuzi i Zeta imaju svoja tri mjesta) |
| `13_build_solar_layers.py` | OSM, keš PVGIS-a | `protected.json`, `grid_lines.json`, `pvgis_monthly.json`, `layers_sources.json`, `terrain_100m.bin.gz`, `terrain_meta.json` |

Proizvodnja je procjena modela (fiksni panel 30°, jug, 14 % gubitaka), provjerena prema PVGIS-u, koji je i sam model, a ne mjerenje. Izgrađeno 2026-11-02.

### Monitoring kvaliteta vode

| Skripta | Ulaz | Izlaz |
|---|---|---|
| `10_extract_lakes.py` | OSM vode, granice, `config/water_lakes.json` | `raw/water/lakes.geojson`, `web/public/data/water/lakes.json` |
| `11_export_water_scenes.py` | Sentinel-2 (Earth Engine), `lakes.geojson` | `raw/water/scenes/<jezero>_<godina>.json` |
| `12_build_water_json.py` | scene iznad | `web/public/data/water/series/<jezero>.json`, `summary.json` |
| `13_build_water_layers.py` | OSM, HydroRIVERS, JRC Global Surface Water (Earth Engine), granice | `bodies.json`, `wetlands.json`, `rivers.json`, `streams.json`, `hydro.json`, `occurrence.png`, `occurrence.json`, `index.json`, `sources.json` |
| `14_extract_water_extra.py` | OSM (vode, obala), `config/water_extra.json` | `raw/water/extra.geojson`, `web/public/data/water/monitor.json` |
| `15_export_water_extra.py` | Sentinel-2, `extra.geojson` | `raw/water/scenes_extra/<tijelo>_<godina>.json` |
| `16_build_water_extra.py` | scene iznad | `series/<tijelo>.json`, dopuna `monitor.json` |

Vrijednosti iz skripti 10 do 16 su satelitski indeksi (NDCI kao zamjena za hlorofil, crvena refleksija kao zamjena za mutnoću, površina vode), ne laboratorijska mjerenja. Serije idu od 2019; posljednji build 2026-11-02.

#### Službeni podaci o vodi (laboratorija i stanice)

Od 2026-11-10 stranica Voda za svaku vodu prikazuje tri odvojena bloka: **Laboratorija** (stvarni podaci), **Uživo** (stvarni podaci, nekontrolisani; Open-Meteo je procjena modela) i **Satelit** (procjena). Blokovi se nikad ne spajaju u jednu ocjenu, službene ocjene se prepisuju doslovno, a riječi "bezbjedno" i "opasno" se ne koriste. Projektni partner je pitao JP Morsko dobro i ZHMS i oba su se saglasila da se njihovi podaci prikazuju preko našeg servera (vlasnik, 2026-11-10); zato pri izvoru piše "uz saglasnost".

| Skripta | Ulaz | Izlaz | Datum podataka |
|---|---|---|---|
| `17_build_water_lab.py` | ZHMS, Godišnji izvještaj o stanju kvaliteta voda u Crnoj Gori u 2025. (PDF, 160 strana, objavljen 2026-04-06), u `raw/water/zhms/vode_2025.pdf`; `config/water_lab.json` (strane tabela, mjerna mjesta, koordinate iz Tabele 3.1.1a) | `web/public/data/water/lab_2025.json`: 49 mjernih mjesta, po parametru najmanja, srednja i najveća vrijednost 2025. i ocjena ZHMS (Pravilnik, Sl. list CG 25/2019), ukupna ocjena statusa (Tabela 5.3.1.1) | 4 serije uzorkovanja 2025, posljednja 04.11. do 16.12.2025 |
| `18_build_water_bathing.py [--refresh]` | monitoring.morskodobro.me (javni JSON servisi stranice, sesija na crnogorskom, pauza 0,6 s između zahtjeva, keš u `raw/water/morskodobro`) | `bathing.json` (116 kupališta, ocjena po ispitivanju i za sezonu 2020-2026), `bathing_detail_<godina>.json` (uzorci tekuće godine: temperatura i salinitet mora, bilješke s terena) | 2026: 10 ispitivanja, posljednje 28. do 30.09.2026; 2015-2019 Morsko dobro na ovom servisu nema rezultata |
| `19_build_water_live.py [--links-only]` | `config/water_stations.json`; ZHMS stranice automatskih hidroloških stanica (`aws-graph-h.php`) | `links.json` (koja mjerna mjesta, stanice i kupališta pripadaju kojoj vodi), `sources_official.json`, `hydro_live.json` (vodostaj i temperatura vode zadnjih 7 dana, snimak) | snimak 2026-11-10, većina stanica do 09.11.2026 23:00 |

Napomene:

- **Morsko dobro** objavljuje samo klasu (Odlična, Dobra, Zadovoljavajuća, Loša) po Pravilniku o kvalitetu vode za kupanje (Sl. list CG 28/19, usklađen s Direktivom 2006/7/EZ), ne i brojeve bakterija. Zato ih sajt za kupališta ne prikazuje.
- **ZHMS izvještaj** daje najmanju, srednju i najveću vrijednost godine, ne svaki uzorak. Brojeve bakterija izvještaj ima samo za 10 mjesta, 5 prelaznih (Ušće Sutorine, Ušće Risanske rijeke, Ušće Škurde, Rijeka kod Opatova, Bojana desni rukavac; Tabela 5.3.2.1.3.1b, str. 117) i 5 priobalnih (Mirišta, Oblatno, Ispod hotela Park, Perazića do, Dobre vode; Tabela 5.3.2.1.4.1b, str. 119): E. coli u 100 ml, crijevne enterokoke u 100 ml, ukupne i fekalne koliformne klice u 100 ml i ukupan broj živih klica u 1 ml, kao najmanja, srednja i najveća vrijednost godine. Rijeke i jezera u izvještaju nemaju bakterija. Uz ove brojeve izvještaj ne daje ni ocjenu ni graničnu vrijednost, pa `lab_2025.json` u `bacteria.limit` ima `null` i sajt granicu ne prikazuje (Direktiva 2006/7/EZ važi za kupališta i percentile sezone, ne za ova 4 uzorka). Od 2026-11-10 sajt prikazuje te brojeve u bloku Laboratorija ("stvarni podaci, ZHMS 2025, uz saglasnost"); za svaku drugu vodu piše "Nemamo informacija za sada." i ništa ne popunjava ni ne procjenjuje. Spisak mjesta s brojevima je u `bacteria.sites`. Provjera: Ušće Sutorine i Mirišta, Oblatno, Park ručno upoređeni sa str. 117 i 119. Metali i pesticidi (Tabele 5.3.1.1b i 5.3.2.1.1c, oko 10 mjesta, jedno uzorkovanje) još nisu izvučeni. Izvještaj za 2024. ima iste tabele na drugim stranama (klase str. 108-112, vrijednosti 115-124); dodaje se novim blokom u `config/water_lab.json`.
- Provjera izvlačenja: Ispod Vukovaca (Zeta) svih 25 vrijednosti i sve klase ručno upoređene sa str. 99, 106-108; Moračnik (Skadarsko jezero) vrijednosti i klase sa str. 103 i 115; ukupne ocjene Bojana, Ćehotina (ispod PPOV), Pivsko jezero i Tara (Mojkovac) sa str. 93. Skripta sama provjerava da svako mjesto ima vrijednosti i klase i staje ako nešto fali.
- **ZHMS stanice** šalju nepotpun TLS lanac (nedostaje Let's Encrypt međusertifikat "YE2"). Skripta 19 NE isključuje provjeru sertifikata: dodaje zvanični međusertifikat i unakrsno potpisani korijen sa letsencrypt.org u certifi paket (`raw/water/certs`). Podaci su nekontrolisani; ZHMS: "Podaci koji se prikazuju na sajtu, u realnom vremenu, nijesu prošli kontrolu i mogu sadržati pogrešne vrijednosti." Vremena na ZHMS stranici su lokalno vrijeme Crne Gore.
- **Uživo** rade dva proxyja (Cloudflare Pages Functions): `/kupalista/{calendar,round,beach}` (keš 6 h u sezoni od 15.05. do 20.10., inače 7 dana, prošle godine 30 dana) i `/hidro/series?s=<šifra>` (keš 30 min). Kad proxy ne radi (u `npm run dev` ih nema, a Cloudflare možda odbije ZHMS-ov nepotpuni lanac), stranica koristi snimke iz skripti 18 i 19 i to piše uz podatak ("nije dostupno uživo, prikazan naš snimak od ..."). Snimci se osvježavaju samo ručnim pokretanjem skripti (nema rasporeda).
- **Open-Meteo Marine** (temperatura površine mora, talasi) poziva se iz preglednika, bez ključa, CC BY 4.0, i označen je kao "procjena (model)".
- Skripte 18 i 19 su osvježivači snimaka: za razliku od ostalih, namjerno pišu preko svojih izlaza.
- **Dnevno osvježavanje `hydro_live.json`:** `.github/workflows/hydro-refresh.yml` (svaki dan u 04:23 UTC, ručno preko workflow_dispatch) pokreće skriptu 19 (Python 3.13, samo `certifi`, bez tajni i bez fajlova s vlasnikovog računara; `DATA_DIR` upućuje na privremeni folder za dva sertifikata) i commituje samo `hydro_live.json`, ako se promijenio. Radi tek kad vlasnik pusha repozitorijum.

#### Copernicus: provjereno, još nije uključeno

- **CLMS Lake Water Quality 100 m v2** (Sentinel-2, 10-dnevno, od 2024: mutnoća, hlorofil-a, suspendovane materije, rizik od cijanobakterija). Svako desetodnevlje je jedan globalni fajl (NetCDF oko 1,4 GB, COG oko 8,4 GB, `/eodata/CLMS/bio-geophysical/lake_water_quality/lwq-nrt_global_100m_10daily_v2/`). Pretraga kataloga je javna, ali je za preuzimanje potreban besplatan nalog na Copernicus Data Space Ecosystem (dataspace.copernicus.eu). Lista jezera se ne vidi bez preuzimanja; proizvod pokriva srednja i velika jezera iz GLWD-a, pa je vjerovatno samo Skadarsko (možda Pivsko) unutra. Ako vlasnik želi: napraviti CDSE nalog, u `.env` upisati `CDSE_S3_ACCESS_KEY` i `CDSE_S3_SECRET_KEY` (S3 ključevi se prave na eodata-s3keysmanager.dataspace.copernicus.eu), pa skripta može čitati samo isječak oko naših jezera. Ključevi samo na serveru ili na računaru autora, nikad u pregledniku. Dok toga nema, stranica ne prikazuje ništa iz ovog izvora.
- **Copernicus Marine, ocean colour visoke rezolucije za Sredozemlje** (oko 100 m, hlorofil i mutnoća uz obalu): treba besplatan nalog na marine.copernicus.eu i alat `copernicusmarine` (`COPERNICUSMARINE_SERVICE_USERNAME`, `COPERNICUSMARINE_SERVICE_PASSWORD` u `.env`). Tačan proizvod i pokrivenost Jadrana još treba potvrditi prije ugradnje.

### Provjera tačnosti (validacija)

Ove skripte samo čitaju: ne mijenjaju model, konfiguraciju ni objavljene podatke. Pisani izvještaj s rezultatima i ograničenjima je `docs/reports/validation-2026-11.md` (2026-11-10).

| Skripta | Šta provjerava | Izlaz |
|---|---|---|
| `20_validate_crops.py` | pogodnost za kulture prema postojećim vinogradima i voćnjacima iz OSM-a (`landuse=vineyard`, `landuse=orchard`), istim kodom kao objavljeni build, u tri verzije: stari model (pokrivač u ograničenju, do 2026-11-10), novi model i samo klima i teren (bez pokrivača i NDVI-ja, pa model ne "vidi" zasad); `GEOSAVJET_CHECK_PUBLISHED=0` isključuje poređenje sa objavljenim fajlovima, koji su od 2026-11-10 po novom modelu | `web/public/data/validation/crops.json`, keš poligona `C:\geosavjet-data\derived\validation\plantations.gpkg` |
| `21_validate_solar.py` | proizvodnja prema novim, nezavisnim PVGIS tačkama (2 slučajne tačke po opštini, bar 3 km od ranije korištenih) i ocjena mjesta za 4 lokacije koje su izabrali inženjeri i prostorni planovi | `web/public/data/validation/solar.json`, spisak tačaka u `derived/validation/solar_points_2026-11.json`, PVGIS keš (postojeći odgovori se ne pišu ponovo) |
| `20_validate_location.ts` | poslovna lokacija, vidi odjeljak iznad | `web/public/data/location/benchmarks.json`, `validation.json` |

Od 2026-11-18 (ERA5-Land 1991-2020, kasni mraz, hlađenje, toplotna suma, zemljište; dodatak na kraju izvještaja), puni model: vinova loza 0,78 na 0,82 (34 vinograda), maslina 0,89 na 0,87, voće na sjeveru 0,87 bez promjene, voće na jugu 0,71 na 0,72; skoro sva promjena dolazi od novih normala, ne od novih činilaca, i svi intervali povjerenja se preklapaju sa starim. Ranije, ukratko (detalji i intervali povjerenja u izvještaju): vinova loza AUC 0,81 na 34 vinograda, voće na sjeveru 0,88, maslina samo s klimom i terenom 0,89, a puni model za maslinu ima poznatu grešku (samo 5 % površine maslinjaka dostiže "pogodno", opisano u izvještaju, odjeljak 1.5); solarna proizvodnja u prosjeku 3,9 % od PVGIS-a na 60 tačaka. Python skripte se pokreću s `-X utf8`, na primjer `C:/geosavjet-venv/Scripts/python.exe -X utf8 data-prep/scripts/21_validate_solar.py`.

### GEO Savjetnik

| Skripta | Ulaz | Izlaz |
|---|---|---|
| `backend/scripts/ingest.py` | izvorni dokumenti u `C:\geosavjet-data\raw\docs` (PDF, HTML) i `backend/data/own_docs/*.md`; Ollama za vektore | `backend/data/index_v2.sqlite` (nije u Git-u) |
| `backend/scripts/reindex.py` | postojeći indeks | novi indeks bez ponovnog čitanja PDF-ova |
| `backend/scripts/export_web_index.py` | `index_v2.sqlite` + `own_docs` (svaki put čita svježe s diska); Ollama s modelom `bge-m3` na 127.0.0.1:11434 za vektore novih dijelova (bez Ollame dobijaju nulti vektor i nalaze se samo preko BM25) | `web/public/geo/index.bin` (tekstovi i BM25), `web/public/geo/vectors.bin` (bge-m3 vektori) |

Izvezeno 2026-11-10 (60 dijelova iz šest `own_docs` dokumenata, među njima novi `metod_voda.md` i `metod_poslovna.md`, svi s bge-m3 vektorima). Detalji: `backend/README.md`.

## Osvježavanje

`.github/workflows/refresh-data.yml` može ponovo izvesti NDVI i vodu iz Earth Engine-a i otvoriti pull request sa novim fajlovima. Mjesečni raspored je isključen do odbrane (11.12.2026); ručno pokretanje (`workflow_dispatch`) i dalje postoji, ali workflow još nikad nije pokrenut i traži tajne opisane na vrhu fajla.

## Licence

Od 2026-11-19 i FAO ECOCROP: prema uslovima FAO (https://www.fao.org/contact-us/terms/en/, pročitano 2026-11-19) sadržaj se smije koristiti za učenje, istraživanje i nekomercijalne proizvode i usluge, uz navođenje FAO kao izvora i nosioca autorskih prava; komercijalna upotreba traži dozvolu FAO-a. GeoSavjet je nekomercijalan, pa je upotreba u redu; navesti "FAO, ECOCROP".

Fotografije novih kultura (Wikimedia Commons, CC0, javno vlasništvo ili CC BY-SA (orah, lijeska, nar: autor i licenca se navode, vidljivo na web/uslovi.html#fotografije); originali smokve, oraha, lijeske i nara u `crop_*_new_src.jpg`, a od 2026-11-19 orah, lijeska i mandarina u `crop_*_new2_src.jpg` (960 px, izrezano na 4:3), stare originale ne brisati; web kopije najduža strana 720 px, JPEG q80, original u `C:\geosavjet-data\raw\photos-crops`): `crop_tresnja_plod.jpg` "Ehrenbach, ripe cherries on tree", Gerda Arendt, CC0, https://commons.wikimedia.org/wiki/File:Ehrenbach,_ripe_cherries_on_tree.jpg; `crop_kajsija_plod.jpg` "Apricots-824626", 夏沐沐, CC0, https://commons.wikimedia.org/wiki/File:Apricots-824626.jpg; `crop_orah_plod.jpg` "Juglans regia 2009 G2", George Chernilevsky, javno vlasništvo, https://commons.wikimedia.org/wiki/File:Juglans_regia_2009_G2.jpg; `crop_lijeska_plod.jpg` "Noisettes sur l'arbre", Dinkum, CC0, https://commons.wikimedia.org/wiki/File:Noisettes_sur_l%27arbre.jpg; `crop_smokva_plod.jpg` "Ficus carica 'Flanders'", Tortie tude, CC0, https://commons.wikimedia.org/wiki/File:Ficus_carica_%27Flanders%27.jpg; `crop_nar_plod.jpg` "Punica granatum (Pomegranate), Skala Kalloni, Lesbos, Greece", Bj.schoenmakers, CC0, https://commons.wikimedia.org/wiki/File:Punica_granatum_(Pomegranate),_Skala_Kalloni,_Lesbos,_Greece.jpg; `crop_mandarina_plod.jpg` "Mandarynka.na.krzewie", Julo, javno vlasništvo, https://commons.wikimedia.org/wiki/File:Mandarynka.na.krzewie.JPG. Od 2026-11-26 ovih pet fotografija (orah, lijeska, smokva, nar, mandarina) je vraćeno na verzije od prije 2026-11-19, odluka vlasnika.

Od 2026-11-18 i: ERA5-Land (Copernicus licenca: "Contains modified Copernicus Climate Change Service information 1991-2020") i SoilGrids 2.0 (ISRIC, CC BY 4.0, navesti Poggio i saradnici 2021, SOIL 7: 217-240). Svaki izvor ima svoju licencu; spisak i obavezna navođenja su u `README.md` (odjeljak "Izvori podataka i licence") i na stranici `/uslovi.html`.

NASA, tekstura planete na početnoj (javno dostupno, navesti "NASA Earth Observatory"): globalne teksture `web/public/tex/earth_day_s.jpg` i `earth_night_s.jpg` (3072 x 1536), plus regionalni detalj Evrope, Mediterana i sjeverne Afrike (lon -12 do 42, lat 28 do 58) izrezan iz originala u punoj rezoluciji skriptom `data-prep/scripts/30_planet_patch.py`: `earth_day_eu.webp` (3240 x 1800, 0,50 MB) iz Blue Marble Next Generation, topografija i batimetrija, jul 2004, `world.topo.bathy.200407.3x21600x10800.jpg`, i `earth_night_eu.webp` (2025 x 1125, 0,27 MB) iz Black Marble 2016, `BlackMarble_2016_3km.jpg`. Izvorni fajlovi su u `C:\geosavjet-data\design-assets\nasa`, URL-ovi u `design/ASSETS.md`.
