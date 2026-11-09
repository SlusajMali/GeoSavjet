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
| Živo (s interneta, u pregledniku) | podloga karte (OpenFreeMap, EOX), vrijeme (Open-Meteo), PVGIS za kliknutu tačku (preko `/pvgis` proxyja), objekti iz Overpass API-ja, pretraga mjesta (Photon), vrijeme putovanja (Valhalla) | pri svakom otvaranju stranice |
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

Sve vrijednosti su satelitski indeksi (NDCI kao zamjena za hlorofil, crvena refleksija kao zamjena za mutnoću, površina vode), ne laboratorijska mjerenja. Serije idu od 2019; posljednji build 2026-11-02.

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
