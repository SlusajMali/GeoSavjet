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
| Živo (s interneta, u pregledniku) | podloga karte (OpenFreeMap, EOX), vrijeme i more (Open-Meteo, Open-Meteo Marine), PVGIS za kliknutu tačku (preko `/pvgis` proxyja), objekti iz Overpass API-ja, pretraga mjesta (Photon), vrijeme putovanja (Valhalla) | pri svakom otvaranju stranice |
| Živo (na serveru) | odgovori GEO Savjetnika (Gemini API, preko `/geo`) | pri svakom pitanju |

## Skripte, redom

Brojevi u imenima daju redosljed. Komanda: `C:/geosavjet-venv/Scripts/python.exe data-prep/scripts/<ime>.py`.

### Zajedničko

| Skripta | Ulaz | Izlaz | Datum podataka |
|---|---|---|---|
| `01_download_vector.py` | Geofabrik OSM izvod za Crnu Goru, geoBoundaries ADM1, WorldPop 2020 (100 m, običan i "constrained") | `C:\geosavjet-data\raw\...` | preuzeto 2026-10-29 (OSM stanje tog dana; WorldPop je 2020) |
| `06_export_boundaries.py` | geoBoundaries ADM1 | `web/public/data/boundaries.json` (pojednostavljene granice 23 jedinice, za poljoprivredu i solarni potencijal; poslovna lokacija ima svojih 25 opština, vidi niže) | 2026-10-29 |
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

Metod iz runde 7 (vlasnik ga je odobrio 2026-11-10): prvo tvrda pravila isključe ćelije u kojima posao ne može da radi i kažu zašto, zatim se za svaku preostalu ćeliju izmjeri jedan broj za tu vrstu posla, pa se taj broj uporedi s medijanom postojećih mjesta iste vrste u Crnoj Gori (50 bodova = medijana). Mjereni broj zavisi od vrste:

- **kafić, restoran, apoteka, market**: Huffov model (Huff 1963), koliko kupaca bi izabralo novo mjesto umjesto postojećih; beta 2 (restoran 1,5), kupci do 1,6 km vazdušno; kafić i restoran sabiraju stanovnike, zaposlene, učenike i posjetioce po AHP težinama;
- **dostavna baza**: koliko kupaca (stanovnici, radnje, restorani, AHP) se stigne za 15 i 30 minuta vožnje po OSM mreži puteva, brzine iz OSRM profila za automobil;
- **škola**: djeca od 6 do 14 godina bez osnovne škole na 4 km, model maksimalnog pokrivanja (Church i ReVelle 1974, pohlepna verzija).

Sva pravila, parametri i izvori su u `data-prep/config/business_types.json` (polje `sources` ima pune citate), a računica je na sajtu, u `web/src/analysis/location.ts`. Opis za posjetioce i GEO: `backend/data/own_docs/metod_poslovna.md`. AHP poređenja je složio autor projekta iz literature (privremeno, čekaju procjenu ugostitelja), a vrijeme 15 i 30 minuta i granicu od 4 km je odredio vlasnik.

Granice: ovaj alat koristi **25 sadašnjih opština** iz OpenStreetMap-a (administrativna granica nivoa 6, oznake ME-01 do ME-25, znači i Tuzi, Zeta, Petnjica i Gusinje). Poljoprivreda i solarni potencijal i dalje koriste 23 jedinice iz geoBoundaries skupa, pa se granice među stranicama mogu razlikovati.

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
- Medijane (2026-11-10): kafić oko 338 kupaca (1.008 mjesta), restoran oko 211 (1.251), apoteka oko 1.915 (186), market oko 416 (1.067), dostavna baza oko 55 hiljada ekvivalenta stanovnika za 15 minuta (samo 20 mjesta prolazi pravila), škola oko 288 djece (145 škola).
- Provjera "izostavi jedno mjesto": postojeće mjesto se izbriše iz podataka i izračuna kao novo; pogodak je ako padne u najboljih 20 % ćelija svoje opštine (slučajno bi bilo 20 %). Apoteka 47 %, market 43 %, restoran 39 %, kafić 37 %. Za dostavnu bazu provjera malo znači (pošte i kuriri su u centrima gradova, đe pravila za kamione namjerno ne puštaju). Beta nije podešavana prema ovoj provjeri.
- Oko 94 % djece od 6 do 14 godina živi do 4 km od osnovne škole ucrtane u OSM-u (156 škola). U Plužinama, Šavniku i Žabljaku OSM skoro nema ucrtanih škola, pa tamo alat vidi previše nepokrivene djece.
- Brojevi skripti se ponavljaju (17, 18 i 20 postoje i za vodu ili validaciju); važi redosljed iz ove tabele.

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

### Provjera tačnosti (validacija)

Ove skripte samo čitaju: ne mijenjaju model, konfiguraciju ni objavljene podatke. Pisani izvještaj s rezultatima i ograničenjima je `docs/reports/validation-2026-11.md` (2026-11-10).

| Skripta | Šta provjerava | Izlaz |
|---|---|---|
| `20_validate_crops.py` | pogodnost za kulture prema postojećim vinogradima i voćnjacima iz OSM-a (`landuse=vineyard`, `landuse=orchard`), istim kodom kao objavljeni build, u dvije verzije: puni model i samo klima i teren (bez pokrivača i NDVI-ja, pa model ne "vidi" zasad) | `web/public/data/validation/crops.json`, keš poligona `C:\geosavjet-data\derived\validation\plantations.gpkg` |
| `21_validate_solar.py` | proizvodnja prema novim, nezavisnim PVGIS tačkama (2 slučajne tačke po opštini, bar 3 km od ranije korištenih) i ocjena mjesta za 4 lokacije koje su izabrali inženjeri i prostorni planovi | `web/public/data/validation/solar.json`, spisak tačaka u `derived/validation/solar_points_2026-11.json`, PVGIS keš (postojeći odgovori se ne pišu ponovo) |
| `20_validate_location.ts` | poslovna lokacija, vidi odjeljak iznad | `web/public/data/location/benchmarks.json`, `validation.json` |

Ukratko (detalji i intervali povjerenja u izvještaju): vinova loza AUC 0,81 na 34 vinograda, voće na sjeveru 0,88, maslina samo s klimom i terenom 0,89, a puni model za maslinu ima poznatu grešku (samo 5 % površine maslinjaka dostiže "pogodno", opisano u izvještaju, odjeljak 1.5); solarna proizvodnja u prosjeku 3,9 % od PVGIS-a na 60 tačaka. Python skripte se pokreću s `-X utf8`, na primjer `C:/geosavjet-venv/Scripts/python.exe -X utf8 data-prep/scripts/21_validate_solar.py`.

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

Svaki izvor ima svoju licencu; spisak i obavezna navođenja su u `README.md` (odjeljak "Izvori podataka i licence") i na stranici `/uslovi.html`.
