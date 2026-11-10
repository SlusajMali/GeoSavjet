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
| Statično (u Git-u) | granice, pogodnost za kulture, poslovna lokacija, solarni potencijal, slojevi i serije za vodu, indeks za GEO | samo kad se skripte ponovo pokrenu |
| Živo (preko našeg servera, keš) | ocjene kupališta (Morsko dobro, `/kupalista`), vodostaj i temperatura vode ZHMS stanica (`/hidro`); kad ne rade, stranica pokazuje snimak i njegov datum | keš 30 min do 7 dana |
| Živo (s interneta, u pregledniku) | podloga karte (OpenFreeMap, EOX), vrijeme i more (Open-Meteo, Open-Meteo Marine), PVGIS za kliknutu tačku (preko `/pvgis` proxyja), objekti iz Overpass API-ja, pretraga mjesta (Photon), vrijeme putovanja (Valhalla) | pri svakom otvaranju stranice |
| Živo (na serveru) | odgovori GEO Savjetnika (Gemini API, preko `/geo`) | pri svakom pitanju |

## Skripte, redom

Brojevi u imenima daju redosljed. Komanda: `C:/geosavjet-venv/Scripts/python.exe data-prep/scripts/<ime>.py`.

### Zajedničko

| Skripta | Ulaz | Izlaz | Datum podataka |
|---|---|---|---|
| `01_download_vector.py` | Geofabrik OSM izvod za Crnu Goru, geoBoundaries ADM1, WorldPop 2020 (100 m, običan i "constrained") | `C:\geosavjet-data\raw\...` | preuzeto 2026-10-29 (OSM stanje tog dana; WorldPop je 2020) |
| `06_export_boundaries.py` | geoBoundaries ADM1 | `web/public/data/boundaries.json` (pojednostavljene granice 23 opštine) | 2026-10-29 |
| `05_build_advisory.py` | spisak regionalnih centara savjetodavne službe (u `data-prep/geosavjet/advisory.py`) | `web/public/data/advisory.json` (najbliži centar po opštini, bez imena i telefona) | 2026-10-29 |

### Pametna poljoprivreda

| Skripta | Ulaz | Izlaz | Datum podataka |
|---|---|---|---|
| `02_export_raster.py terrain` | Copernicus DEM GLO-30 (Earth Engine) | `raw/raster/terrain.tif` (+ `_20m`): visina, nagib, orijentacija | DEM je snimljen 2011-2015 |
| `02_export_raster.py landcover` | ESA WorldCover 2021, 10 m | `raw/raster/landcover.tif` (+ `_20m`) | 2021 |
| `02_export_raster.py ndvi_2026` i `ndvi_2025` | Sentinel-2 ljetni kompozit, maska oblaka Cloud Score+ | `raw/raster/ndvi_2026.tif`, `ndvi_2025.tif` (+ `_20m`): NDVI, broj čistih snimaka, posljednji dan | ljeto 2026. i ljeto 2025. |
| `04_export_climate.py` | WorldClim (normale 1960-1990), ERA5-Land (vlažnost 2001-2020) | `raw/climate/climate_1km.tif` | klimatske normale, ne današnje vrijeme |
| `04_extract_urban_landuse.py` | OSM izvod (stambeno, industrijsko, zgrade...) | `C:\geosavjet-data\derived\urban_landuse.gpkg` (izgrađeno = ocjena 0) | OSM 2026-10-29 |
| `03_build_suitability.py` | svi rasteri iznad, klima, izgrađeno, `data-prep/config/crops.json` (težine, privremene, čekaju potvrdu agronoma) | `web/public/data/suitability/` (7 kultura x 23 opštine na 20 m, pregled države na 100 m, zone, `best.json`) | posljednji build 2026-11 |
| `08_report_canyons.py` | rasteri + postojeći build | izvještaj u `docs/reports/` (samo provjera, ne mijenja podatke) | |

### Poslovna lokacija

| Skripta | Ulaz | Izlaz |
|---|---|---|
| `09_build_location_features.py` | OSM (objekti, glavni putevi), WorldPop 2020, granice, `config/business_types.json` | `web/public/data/location/config.json`, `features_r8.json` (cijela država, H3 rezolucija 8), `features_r9/<opština>.json` (H3 rezolucija 9) |
| `13_build_location_points.py` | OSM izvod | `web/public/data/location/points.json`, `roads.json`, `sources.json` |

Brojevi su prebrojani ili sabrani iz izvora (stvarni podaci); rangiranje radi sajt (`web/src/analysis/location.ts`).

### Solarni potencijal

| Skripta | Ulaz | Izlaz |
|---|---|---|
| `10_solar_pvgis.py` | PVGIS API (EU JRC, bez ključa), 10 imenovanih mjesta + 2 slučajne tačke po opštini | keš u `C:\geosavjet-data\raw\solar\pvgis` |
| `11_solar_calibrate.py` | keš PVGIS-a, `config/solar.json` | parametri oblaka upisani u `config/solar.json`, `web/public/data/solar/validation.json` (provjera na 10 mjesta koja nisu korištena za podešavanje) |
| `12_build_solar.py` | terrain, landcover, klima, OSM (putevi, dalekovodi, naselja), granice | `web/public/data/solar/config.json`, `yield_100m.bin.gz`, `yield_meta.json`, `features_r8.json` |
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

- **Morsko dobro** objavljuje samo klasu (Odlična, Dobra, Zadovoljavajuća, Loša) po Pravilniku o kvalitetu vode za kupanje (Sl. list CG 28/19, usklađen s Direktivom 2006/7/EZ), ne i brojeve bakterija. Zato ih ni sajt ne prikazuje.
- **ZHMS izvještaj** daje najmanju, srednju i najveću vrijednost godine, ne svaki uzorak. Za 10 prelaznih i priobalnih mjesta izvještaj ima i brojeve bakterija (E. coli, crijevne enterokoke, koliformne); skripta ih čuva u `lab_2025.json`, ali ih sajt po odluci vlasnika ne prikazuje (prikazuju se samo klase). Metali i pesticidi (Tabele 5.3.1.1b i 5.3.2.1.1c, oko 10 mjesta, jedno uzorkovanje) još nisu izvučeni. Izvještaj za 2024. ima iste tabele na drugim stranama (klase str. 108-112, vrijednosti 115-124); dodaje se novim blokom u `config/water_lab.json`.
- Provjera izvlačenja: Ispod Vukovaca (Zeta) svih 25 vrijednosti i sve klase ručno upoređene sa str. 99, 106-108; Moračnik (Skadarsko jezero) vrijednosti i klase sa str. 103 i 115; ukupne ocjene Bojana, Ćehotina (ispod PPOV), Pivsko jezero i Tara (Mojkovac) sa str. 93. Skripta sama provjerava da svako mjesto ima vrijednosti i klase i staje ako nešto fali.
- **ZHMS stanice** šalju nepotpun TLS lanac (nedostaje Let's Encrypt međusertifikat "YE2"). Skripta 19 NE isključuje provjeru sertifikata: dodaje zvanični međusertifikat i unakrsno potpisani korijen sa letsencrypt.org u certifi paket (`raw/water/certs`). Podaci su nekontrolisani; ZHMS: "Podaci koji se prikazuju na sajtu, u realnom vremenu, nijesu prošli kontrolu i mogu sadržati pogrešne vrijednosti." Vremena na ZHMS stranici su lokalno vrijeme Crne Gore.
- **Uživo** rade dva proxyja (Cloudflare Pages Functions): `/kupalista/{calendar,round,beach}` (keš 6 h u sezoni od 15.05. do 20.10., inače 7 dana, prošle godine 30 dana) i `/hidro/series?s=<šifra>` (keš 30 min). Kad proxy ne radi (u `npm run dev` ih nema, a Cloudflare možda odbije ZHMS-ov nepotpuni lanac), stranica koristi snimke iz skripti 18 i 19 i to piše uz podatak ("nije dostupno uživo, prikazan naš snimak od ..."). Snimci se osvježavaju samo ručnim pokretanjem skripti (nema rasporeda).
- **Open-Meteo Marine** (temperatura površine mora, talasi) poziva se iz preglednika, bez ključa, CC BY 4.0, i označen je kao "procjena (model)".
- Skripte 18 i 19 su osvježivači snimaka: za razliku od ostalih, namjerno pišu preko svojih izlaza.

#### Copernicus: provjereno, još nije uključeno

- **CLMS Lake Water Quality 100 m v2** (Sentinel-2, 10-dnevno, od 2024: mutnoća, hlorofil-a, suspendovane materije, rizik od cijanobakterija). Svako desetodnevlje je jedan globalni fajl (NetCDF oko 1,4 GB, COG oko 8,4 GB, `/eodata/CLMS/bio-geophysical/lake_water_quality/lwq-nrt_global_100m_10daily_v2/`). Pretraga kataloga je javna, ali je za preuzimanje potreban besplatan nalog na Copernicus Data Space Ecosystem (dataspace.copernicus.eu). Lista jezera se ne vidi bez preuzimanja; proizvod pokriva srednja i velika jezera iz GLWD-a, pa je vjerovatno samo Skadarsko (možda Pivsko) unutra. Ako vlasnik želi: napraviti CDSE nalog, u `.env` upisati `CDSE_S3_ACCESS_KEY` i `CDSE_S3_SECRET_KEY` (S3 ključevi se prave na eodata-s3keysmanager.dataspace.copernicus.eu), pa skripta može čitati samo isječak oko naših jezera. Ključevi samo na serveru ili na računaru autora, nikad u pregledniku. Dok toga nema, stranica ne prikazuje ništa iz ovog izvora.
- **Copernicus Marine, ocean colour visoke rezolucije za Sredozemlje** (oko 100 m, hlorofil i mutnoća uz obalu): treba besplatan nalog na marine.copernicus.eu i alat `copernicusmarine` (`COPERNICUSMARINE_SERVICE_USERNAME`, `COPERNICUSMARINE_SERVICE_PASSWORD` u `.env`). Tačan proizvod i pokrivenost Jadrana još treba potvrditi prije ugradnje.

### GEO Savjetnik

| Skripta | Ulaz | Izlaz |
|---|---|---|
| `backend/scripts/ingest.py` | izvorni dokumenti u `C:\geosavjet-data\raw\docs` (PDF, HTML) i `backend/data/own_docs/*.md`; Ollama za vektore | `backend/data/index_v2.sqlite` (nije u Git-u) |
| `backend/scripts/reindex.py` | postojeći indeks | novi indeks bez ponovnog čitanja PDF-ova |
| `backend/scripts/export_web_index.py` | `index_v2.sqlite` + `own_docs` | `web/public/geo/index.bin` (tekstovi i BM25), `web/public/geo/vectors.bin` (bge-m3 vektori) |

Izvezeno 2026-11-09 (s metod dokumentima `own_docs/metod_*.md`). Detalji: `backend/README.md`.

## Osvježavanje

`.github/workflows/refresh-data.yml` može ponovo izvesti NDVI i vodu iz Earth Engine-a i otvoriti pull request sa novim fajlovima. Mjesečni raspored je isključen do odbrane (11.12.2026); ručno pokretanje (`workflow_dispatch`) i dalje postoji, ali workflow još nikad nije pokrenut i traži tajne opisane na vrhu fajla.

## Licence

Svaki izvor ima svoju licencu; spisak i obavezna navođenja su u `README.md` (odjeljak "Izvori podataka i licence") i na stranici `/uslovi.html`.
