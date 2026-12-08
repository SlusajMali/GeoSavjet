# GeoSavjet

GeoSavjet je web aplikacija za odlučivanje u prostoru za Crnu Goru. Odgovara na pitanja tipa "đe", na primjer đe uzgajati kulturu, đe otvoriti radnju ili đe se isplati solarna elektrana. Rezultati se zasnivaju na stvarnim geografskim podacima i modelu s FAO klasama pogodnosti i granicama za svaku kulturu. Uz svaki rezultat piše koliko je procjena sigurna i šta satelit ne vidi. Konačnu odluku donosi čovjek.

Uživo: https://geosavjet.pages.dev

## Za koga je i šta nudi

GeoSavjet je za ljude koji nisu stručnjaci za karte. Besplatan je i radi na telefonu i na računaru.

- **Poljoprivrednici**: đe se koja kultura najbolje slaže s terenom i klimom, i koje parcele leže u preporučenoj zoni.
- **Ljudi koji planiraju krov sa solarnim panelima**: koliko struje krov može dati u godini.
- **Menadžeri koji biraju lokaciju**: koja su tri najbolja mjesta za kafić, restoran, apoteku, market, poštu ili školu.
- **Građani**: kakvo je stanje na kupalištima i vodama.

Rezultati su procjene, ne gotove istine. Uz svaki panel stoji link "Kako znamo" s izvorima, pouzdanošću i onim što ne vidimo. Čovjek donosi odluku.

## Dijelovi sajta

- **Pametna poljoprivreda**: pogodnost terena za 14 kultura (vinova loza, maslina, jabuka, šljiva, kruška, dunja, breskva, trešnja, kajsija, orah, lijeska, smokva, nar i mandarina), po opštinama, na mreži od 20 m. Svaki kvadrat dobija FAO klasu: S1 vrlo pogodno, S2 pogodno uz ograničenja, S3 slabo pogodno, N nepogodno. Klasu određuje najslabiji faktor (klima, kasni mraz, zimska hladnoća, teren, kamen, tlo), mjeren prema granicama te kulture. Šuma ostaje u ocjeni, ali najviše sa 49 od 100, jer bi zemlju trebalo krčiti. To pravilo ne važi za vinograde, voćnjake i maslinjake iz OpenStreetMap-a i CORINE-a (klase 221, 222, 223), ni za stare terase i sitne parcele (CORINE 242 i 243). Zgrade, putevi, groblja, javne zelene površine, gradsko građevinsko zemljište iz PPCG-a i nacionalni parkovi su izrezani iz rezultata.
  - **Parcele u ovoj zoni**: u prozoru zone prikazano je do 5 katastarskih parcela koje se preklapaju s preporučenom zonom. Za svaku piše preklapanje u hektarima i kao procenat zone (rupe u zoni su oduzete). Link "Pogledaj na eMapi" otvara tačno to mjesto na emapa.me, đe se vide vlasnici. GeoSavjet vlasnike nikad ne čuva i ne prikazuje.
  - Stanja su iskrena: ako je pokrivenost djelimična, to piše; ako nema parcela, piše to; ako dođe do greške, nudi se "Pokušaj ponovo".
  - Obrisi parcela pokrivaju sve zone u svih 25 opština (1.584.973 parcele).
- **Poslovna lokacija**: H3 heksagoni u 25 opština. Tvrda pravila isključe nemoguća mjesta, zatim se broj po vrsti posla (kafić, restoran, apoteka, market, pošta, škola) poredi s medijanom postojećih mjesta u Crnoj Gori. Prikazuje tri najbolja mjesta s obrazloženjem ili kaže da dobrog mjesta nema.
- **Solarni potencijal**: procjena proizvodnje po ćeliji od 100 m, provjerena prema PVGIS-u. Za kalkulator krova: obrisi zgrada po opštini iz OpenStreetMap-a i Overture Maps-a (uključuje Microsoftove obrise nacrtane sa satelitskih snimaka), maska naselja i spisak mjesta. Zgrada je sada 329.097, prije je bilo 223.066, pa se i seoska naselja poput Zatona (Bijelo Polje) vide sa kućama. Obrisi koje je nacrtala mašina mogu biti neprecizni za male zgrade.
- **Monitoring kvaliteta vode**: laboratorijski izvještaj (ZHMS), ocjene kupališta (Morsko dobro, ZHMS stanice) i satelitski indeksi (Sentinel-2, mjesečno od 2019). Ne tvrdi da je voda bezbjedna ili opasna.
- **Ekološka svijest**: priča u deset slajdova.
- **GEO Savjetnik**: odgovara iz dokumenata i navodi izvor. Bez izvora odgovara iz opšteg znanja i to označi. Za doze, cijene i propise upućuje na stručnjaka. Cloudflare Pages Function uz Gemini API.

Oznake podataka: *stvarni podaci*, *procjena* ili *demo*. Granice za kulture su privremene dok ih agronom ne potvrdi. Rezultat nije stručni savjet. Model i provjera tačnosti: `docs/reports/suitability-v2-2026-12.md`.

## Pokretanje na svom računaru

Potrebni su Node.js 24 (verzija je u `.nvmrc`) i Git.

```
git clone <adresa-repozitorijuma>
cd <folder-repozitorijuma>/web
npm ci
npm run dev
```

Sajt se otvara na http://127.0.0.1:5173. Svi podaci su u repozitorijumu (`web/public/data`, `web/public/geo`).

- Podloga karte (OpenFreeMap, EOX), vrijeme (Open-Meteo), PVGIS i pretraga mjesta traže internet. Bez njega slojevi rade, ali bez podloge.
- GEO Savjetnik radi samo kroz Cloudflare Pages Functions: `npm run build`, pa `npx wrangler pages dev dist` u `web/`. Ključ se čita iz `web/.dev.vars`. Bez ključa GEO kaže da nije uključen.

## Build

```
cd web
npm run build
```

Pokreće `tsc --noEmit` i `vite build`. Rezultat je `web/dist` (oko 130 MB). Najveći fajl je ispod 25 MiB, granice Cloudflare Pages. Pregled: `npm run preview`.

## Postavljanje na Cloudflare Pages

Sajt se postavlja ručno. Slanje na GitHub ne objavljuje ništa.

```
cd web
npx wrangler login
npm run build
npx wrangler pages deploy dist --project-name geosavjet
```

- `wrangler login` treba samo prvi put.
- Ne koristite "drag and drop" u dashboardu: preskače `web/functions/`, pa PVGIS proxy i GEO ne rade.
- Vraćanje: Cloudflare dashboard > Workers & Pages > geosavjet > Deployments > starija verzija > "Rollback".
- Vodič: `design/deploy-guide.md`.


## Struktura projekta

```
web/                 sajt (Vite, TypeScript, MapLibre GL JS)
  *.html             stranice (index, poljoprivreda, poslovna, solarni, voda, ekoloska, ...)
  src/analysis/      sva računica (pogodnost, lokacija, solar, voda)
  src/explain/       objašnjenja rezultata (šabloni)
  src/agent/         GEO Savjetnik
  public/data/       pripremljeni podaci za sajt (vidi DATA.md)
  public/geo/        indeks dokumenata za GEO Savjetnika
  functions/         Cloudflare Pages Functions: pvgis/, geo/, kupalista/, hidro/, mail/
  worker-mail/       zakazani Worker za izvještaje i upozorenja mailom
data-prep/           Python skripte i konfiguracija za pripremu podataka (vidi ispod)
backend/             GEO Savjetnik: FastAPI prototip i izvorni dokumenti
design/              dizajn, tekstovi, vodiči
docs/                izvještaji i istraživanja
.github/workflows/   mjesečno osvježavanje podataka (isključeno do odbrane)
```

## Priprema podataka

Skripte su u `data-prep/scripts/`. Sirovi podaci ostaju van Gita (`C:\geosavjet-data`). Dvije novije:

- `31_emapa_parcel_tiles.py`: preuzima pločice katastarskih parcela s emapa.me za najbolje zone i piše jedan GeoJSON po opštini. Treba vlasnikovu sopstvenu sesiju u pregledaču (Cookie i User-Agent, vidi zaglavlje skripte), šalje 1 zahtjev u sekundi i može se nastaviti nakon prekida. Pločice ne sadrže vlasnike, čuvaju se samo broj i površina parcele.
- `32_roofs_overture.py`: gradi fajlove krovova po opštini od OpenStreetMap zgrada i Overture Maps zgrada koje nisu iz OSM-a i ne dodiruju nijednu OSM zgradu.

## Testovi

```
cd web
npm test
npx tsc --noEmit
```

Python testovi: `python -m pytest` u `backend/` (vidi `backend/README.md`).

## Tim

- Vasilije, autor projekta (ideja, podaci, dizajn, razvoj)
- Hajdana Radanovic 24/158

## Licence

- **Kod:** zadržana sva prava, studentski projekat.
- **Podaci i podloge:** licence važe nezavisno od koda. Izvori ispod.

## Izvori podataka i licence

- **OpenStreetMap** (Geofabrik, Overpass): objekti, zgrade, putevi, vode, zemljište, zaštićena područja, granice 25 opština. ODbL 1.0, "© OpenStreetMap contributors".
- **Uprava za nekretnine (katastar) preko eMapa.me (TELETEH DOO)**: obrisi katastarskih parcela, podaci od 20.11.2026, uz pismenu dozvolu TELETEH DOO (3.12.2026). Vlasnici se prikazuju samo na eMapa.me.
- **Overture Maps Foundation**, tema buildings (uključuje OpenStreetMap i Microsoft Global ML Building Footprints): ODbL.
- **geoBoundaries**: granica Crne Gore (izvor podataka OpenStreetMap). ODbL 1.0, uz navođenje geoBoundaries.
- **WorldPop**: stanovništvo na mreži od 100 m (2020), starosne grupe za djecu. CC BY 4.0.
- **GHSL GHS-BUILT-V R2023A** (EU JRC): zgrade 2020. CC BY 4.0.
- **Copernicus DEM GLO-30**: visina, nagib, ekspozicija. "produced using Copernicus WorldDEM-30 © DLR e.V. 2010-2014 and © Airbus Defence and Space GmbH 2014-2018, provided under COPERNICUS by the European Union and ESA; all rights reserved". Za obrađene podatke: "produced using Copernicus WorldDEM-30 © DLR e.V. 2010-2014 and © Airbus Defence and Space GmbH 2014-2018 provided under COPERNICUS by the European Union and ESA; all rights reserved".
- **ESA WorldCover 2021**: pokrivenost zemljišta 10 m. CC BY 4.0, "© ESA WorldCover project 2021 / Contains modified Copernicus Sentinel data (2021) processed by ESA WorldCover consortium".
- **Sentinel-2** (Copernicus, Google Earth Engine): NDVI za Moju parcelu, indeksi vode. "Contains modified Copernicus Sentinel data [godina]".
- **Cloud Score+** (Google): maska oblaka. CC BY 4.0 (provjeriti).
- **EOX Sentinel-2 cloudless**: satelitska podloga. CC BY-NC-SA 4.0, "Sentinel-2 cloudless by EOX IT Services GmbH (Contains modified Copernicus Sentinel data)". Samo nekomercijalno.
- **JRC Global Surface Water**: istorija vode. Besplatno uz navođenje (Pekel et al. 2016) (provjeriti).
- **HydroRIVERS** (HydroSHEDS): rijeke i protok. Besplatno uz navođenje (provjeriti).
- **WorldClim v1**: padavine i temperatura vazduha 1960-1990, samo za solarni potencijal. Nekomercijalna i akademska upotreba (provjeriti).
- **CHELSA v2.1**: klima 1981-2010, 1 km, za pogodnost kultura. CC0.
- **ERA5-Land** (Copernicus): kasni mraz i zimska hladnoća za kulture, 1991-2020. CC BY 4.0, "Contains modified Copernicus Climate Change Service information".
- **SoilGrids 2.0** (ISRIC): pH, glina, pijesak, ugljenik, skelet 0-30 cm. CC BY 4.0, navesti Poggio i saradnici 2021, SOIL 7: 217-240.
- **CORINE Land Cover 2018**: goli kamen, kamenjar, vinogradi, voćnjaci, maslinjaci i stare terase. "© European Union, Copernicus Land Monitoring Service 2018, European Environment Agency (EEA)".
- **HWSD v2** (FAO i IIASA): tipična tla kraja. CC BY-NC-SA 3.0 IGO.
- **Prostorni plan Crne Gore (PPCG)** preko eMapa.me: gradsko i seosko građevinsko zemljište, uz pismenu dozvolu TELETEH DOO (3.12.2026).
- **Registar zaštićenih područja** (Agencija za zaštitu životne sredine, EPA): nacionalni parkovi, rezervati i parkovi prirode.
- **FAO ECOCROP**: rasponi kiselosti tla (pH) za trešnju, kajsiju, orah, lijesku, smokvu, nar i mandarinu, i potreba dunje za hladnoćom. Nekomercijalno uz "FAO, ECOCROP"; komercijalna upotreba traži dozvolu.
- **MONSTAT, Popis 2023** (saopštenje 133/2024, preko data.gov.me): stanovnici i djeca po opštini. CC BY, uz navođenje izvora.
- **ZHMS**: izvještaj o kvalitetu voda 2025, hidrološke stanice. Prikaz uz saglasnost vlasnika projekta (2026-11-10), uz navođenje izvora.
- **JP Morsko dobro**: ocjene kupališta. Prikaz uz saglasnost vlasnika projekta (2026-11-10), uz navođenje izvora.
- **Open-Meteo**: prognoza i istorija. API besplatan za nekomercijalnu upotrebu; podaci CC BY 4.0.
- **PVGIS** (EU JRC): solarna provjera i mjesečne vrijednosti. "PVGIS © European Union, 2001-2026" (provjeriti).
- **OpenFreeMap**: vektorska podloga. OpenStreetMap (ODbL) i OpenMapTiles (navesti "OpenMapTiles").
- **Photon** (Komoot): pretraga mjesta. OpenStreetMap (ODbL), fer upotreba javnog servera.
- **Valhalla** (valhalla1.openstreetmap.de): vrijeme putovanja. OpenStreetMap (ODbL), fer upotreba (provjeriti).
- **NASA Blue Marble / Black Marble**: tekstura planete. Javno uz navođenje (provjeriti).
- **Fotografije**: Wikimedia Commons, CC BY / CC BY-SA. Autori i licence u `design/photo-credits-web.md`.

Stavke označene "(provjeriti)" nisu potvrđene na stranici izvora.
