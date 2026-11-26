# GeoSavjet

GeoSavjet je web aplikacija za odlučivanje u prostoru za Crnu Goru. Odgovara na pitanja tipa "đe", na primjer đe neka kultura raste najbolje, đe otvoriti radnju ili đe se isplati solarna elektrana, i to iz stvarnih geografskih podataka, preko jednostavnog i otvorenog modela sa težinama. Uz svaki rezultat piše koliko je procjena sigurna i šta satelit ne vidi. Konačnu odluku uvijek donosi čovjek.

Uživo: https://geosavjet.pages.dev (adresa se potvrđuje nakon prvog postavljanja)

Dijelovi sajta:

- **Pametna poljoprivreda**: pogodnost terena za vinovu lozu, maslinu, jabuku, šljivu, krušku, dunju i breskvu, po opštinama, na mreži od 20 m.
- **Poslovna lokacija**: H3 heksagoni u 25 sadašnjih opština. Tvrda pravila isključe nemoguća mjesta, zatim se mjeri jedan broj po vrsti posla (Huffov model kupaca za kafić, restoran, apoteku, market i poštu, djeca bez škole na 4 km za školu) i poredi s medijanom postojećih mjesta u Crnoj Gori. Stanovništvo je usklađeno s popisom 2023. Tri najbolja mjesta sa obrazloženjem, ili iskreno "dobrog mjesta nema".
- **Solarni potencijal**: procijenjena proizvodnja po 100 m ćeliji, provjerena prema PVGIS-u.
- **Monitoring kvaliteta vode**: za svaku vodu tri odvojena bloka: laboratorija (ZHMS, godišnji izvještaj), uživo (ocjene kupališta Morskog dobra, ZHMS stanice) i satelit (Sentinel-2 indeksi, mjesečno od 2019). Ne tvrdi da je voda bezbjedna ili opasna.
- **Ekološka svijest**: priča u deset slajdova.
- **GEO Savjetnik**: asistent koji odgovara iz dokumenata i navodi izvor; kad izvora nema, odgovara iz opšteg znanja i to označi ("opšte znanje"), a za doze, cijene i propise šalje stručnjaku (Cloudflare Pages Function + Gemini API).

Oznake podataka na sajtu: *stvarni podaci*, *procjena* ili *demo*. Težine za kulture su privremene i čekaju potvrdu agronoma. Rezultat nije stručni savjet.

Provjera tačnosti modela (postojeći vinogradi i voćnjaci, nezavisne PVGIS tačke, postojeći lokali): `docs/reports/validation-2026-11.md`.

## Pokretanje na svom računaru

Potrebno: Node.js 24 (verzija je zapisana u `.nvmrc`) i Git.

```
git clone <adresa-repozitorijuma>
cd <folder-repozitorijuma>/web
npm ci
npm run dev
```

Sajt se otvara na http://127.0.0.1:5173. Svi podaci koje sajt koristi su već u repozitorijumu (`web/public/data`, `web/public/geo`), pa nije potrebno ništa preuzimati ni računati.

Napomene:

- Podloga karte (OpenFreeMap, EOX), vrijeme (Open-Meteo), PVGIS i pretraga mjesta učitavaju se s interneta. Bez interneta naši slojevi i dalje rade, samo bez podloge.
- GEO Savjetnik (`/geo/...`) radi samo kroz Cloudflare Pages Functions. Lokalno: napravite build, pa pokrenite `npx wrangler pages dev dist` u folderu `web/` (ključ se tada čita iz `web/.dev.vars`, vidi niže). Bez ključa GEO samo odgovara da još nije uključen, a ostatak sajta radi normalno.

## Build

```
cd web
npm run build
```

Ovo pokreće provjeru tipova (`tsc --noEmit`) i `vite build`. Rezultat je folder `web/dist` (oko 130 MB, najveći fajl ispod 25 MiB, što je granica Cloudflare Pages). Pregled builda: `npm run preview`.

## Postavljanje na internet (Cloudflare Pages)

Sajt se postavlja ručno, komandom iz foldera `web/`. Ništa se ne objavljuje samo od sebe kad se nešto pošalje na GitHub.

```
cd web
npx wrangler login
npm run build
npx wrangler pages deploy dist --project-name geosavjet
```

- `npx wrangler login` treba samo prvi put (otvara preglednik za prijavu na Cloudflare).
- Ne koristite "drag and drop" upload u Cloudflare dashboardu: on preskače folder `web/functions/`, pa PVGIS proxy i GEO Savjetnik ne bi radili. `wrangler pages deploy` iz foldera `web/` šalje i `dist` i `functions`.
- Vraćanje na stariju verziju: Cloudflare dashboard > Workers & Pages > geosavjet > Deployments > starija verzija > "Rollback".

Detaljan vodič korak po korak: `design/deploy-guide.md`.

## Tajni ključevi

Jedini ključ je `GEMINI_API_KEY` (za GEO Savjetnika). Ključ se nikad ne upisuje u kod niti u Git.

- Lokalno: fajl `web/.dev.vars` sa jednim redom `GEMINI_API_KEY=...`. Fajl je u `.gitignore`.
- Produkcija: `npx wrangler pages secret put GEMINI_API_KEY --project-name geosavjet` (komanda traži da se ključ zalijepi, ne piše se u komandnu liniju).
- Novi ili promijenjen ključ važi tek od sljedećeg postavljanja (`npx wrangler pages deploy ...`).
- MapTiler satelit za karte parcele (Moja parcela, uređivanje granica, "Imam svoju parcelu"): `VITE_MAPTILER_KEY=...` u `web/.env` (vidi `web/.env.example`). Ključ ide u stranicu pa ga u MapTiler nalogu ograničite na adresu sajta. Bez ključa te karte ostaju na EOX satelitu, a karta cijele države uvijek koristi EOX.
- Neobavezna podešavanja GEO funkcije (`GEMINI_MODEL`, `GEO_RATE_MIN`, `GEO_RATE_DAY`) opisana su na vrhu `web/functions/geo/[[path]].ts`.

## Struktura projekta

```
web/                 sajt (Vite + TypeScript + MapLibre GL JS), više stranica
  *.html             stranice: index, poljoprivreda, poslovna, solarni, voda, ekoloska, racun (način računanja), faq, privatnost, uslovi, 404
  src/analysis/      sva računica (pogodnost, lokacija, solar, voda), na jednom mjestu
  src/explain/       objašnjenja rezultata (šabloni, nije AI)
  src/agent/         GEO Savjetnik (klijent i serverski dio)
  src/map/, src/ui/, src/site/, src/pages/   karta, interfejs, zajednički izgled, kod po stranicama
  public/data/       pripremljeni podaci za sajt (generisani, vidi DATA.md)
  public/geo/        indeks dokumenata za GEO Savjetnika
  functions/         Cloudflare Pages Functions: pvgis/ (proxy za PVGIS), geo/ (GEO Savjetnik), kupalista/ (Morsko dobro) i hidro/ (ZHMS stanice)
data-prep/           Python skripte i konfiguracija za pripremu podataka (config/, scripts/)
backend/             GEO Savjetnik: FastAPI prototip, izvorni dokumenti i skripte za indeks
design/              dizajn, tekstovi, vodiči
docs/                izvještaji i istraživanja
.github/workflows/   mjesečno osvježavanje podataka (raspored isključen do odbrane)
```

Kako su podaci napravljeni: `DATA.md`.

## Testovi

```
cd web
npm test            (isto što i npx vitest run)
npx tsc --noEmit    (provjera tipova)
```

Python dio (`backend/`) ima svoje testove: `python -m pytest` u folderu `backend/` (potrebno Python okruženje, vidi `backend/README.md`).

## Tim

- Vasilije, autor projekta (ideja, podaci, dizajn, razvoj)
- Mentor / predmet: dopuniti

## Licenca koda

Licenca koda: zadržana sva prava, studentski projekat.

Podaci i podloge ispod imaju svoje licence, koje važe nezavisno od koda.

## Izvori podataka i licence

| Izvor | Šta koristimo | Licenca / uslovi |
|---|---|---|
| OpenStreetMap (preko Geofabrik izvoda i Overpass API-ja) | objekti, putevi, vode, izgrađeno zemljište, zaštićena područja, granice 25 opština za poslovnu lokaciju (`admin_level=6`) | ODbL 1.0, "© OpenStreetMap contributors" |
| geoBoundaries | granice 23 jedinice (ADM1) za poljoprivredu i solarni potencijal | CC BY 4.0 (provjeriti za Crnu Goru, licenca je po državi) |
| WorldPop | broj stanovnika na mreži od 100 m (2020); starosne grupe 5-9 i 10-14 (constrained age structures 2020) za raspored djece | CC BY 4.0 |
| GHSL GHS-BUILT-V R2023A (EU JRC, preko Google Earth Engine) | zapremina stambenih zgrada 2020, za raspored stanovnika unutar opštine | CC BY 4.0 |
| Copernicus DEM GLO-30 | nadmorska visina, nagib, ekspozicija | besplatna licenca Copernicus DEM, uz navođenje "produced using Copernicus WorldDEM-30 © DLR e.V. 2010-2014 and © Airbus Defence and Space GmbH 2014-2018, provided under COPERNICUS by the European Union and ESA" (provjeriti tačan tekst) |
| ESA WorldCover 2021 | pokrivenost zemljišta 10 m | CC BY 4.0, "© ESA WorldCover project 2021 / Contains modified Copernicus Sentinel data (2021) processed by ESA WorldCover consortium" |
| Sentinel-2 (Copernicus, preko Google Earth Engine) | NDVI, indeksi vode | Copernicus podaci, besplatni i otvoreni, "Contains modified Copernicus Sentinel data [godina]" |
| Cloud Score+ (Google, Earth Engine) | maska oblaka za Sentinel-2 | CC BY 4.0 (provjeriti) |
| EOX Sentinel-2 cloudless | satelitska podloga karte | CC BY-NC-SA 4.0, "Sentinel-2 cloudless by EOX IT Services GmbH (Contains modified Copernicus Sentinel data)"; samo nekomercijalno |
| JRC Global Surface Water | istorija pojave vode | Copernicus / JRC, besplatno uz navođenje (Pekel et al. 2016) (provjeriti tačnu licencu) |
| HydroRIVERS (HydroSHEDS) | rijeke i protok (model) | besplatna HydroSHEDS licenca uz navođenje (provjeriti) |
| WorldClim | klimatske normale (temperatura, padavine) | besplatno za nekomercijalnu i akademsku upotrebu (provjeriti verziju i licencu) |
| ERA5-Land (Copernicus Climate Change Service) | relativna vlažnost; od 2026-11-18 i klimatske normale 1991-2020, kasni mraz, zimsko hlađenje i toplotna suma za poljoprivredu | Copernicus licenca, uz navođenje "Contains modified Copernicus Climate Change Service information" |
| SoilGrids 2.0 (ISRIC) | pH, glina, pijesak, organski ugljenik i skelet zemljišta 0-30 cm (procjena globalnog modela) | CC BY 4.0, navesti Poggio i saradnici 2021, SOIL 7: 217-240 |
| FAO ECOCROP | opšti rasponi temperature, padavina i pH za trešnju, kajsiju, orah, lijesku, smokvu, nar i mandarinu (globalni, nije validirano u CG) | FAO uslovi: nekomercijalna upotreba uz navođenje "FAO, ECOCROP"; komercijalna traži dozvolu |
| MONSTAT, Popis stanovništva 2023 (konačni rezultati, saopštenje 133/2024, Tabela 1 i 4, preko data.gov.me) | broj stanovnika i djece od 6 do 14 godina po opštini (poslovna lokacija) | CC BY (portal otvorenih podataka data.gov.me), uz navođenje izvora |
| ZHMS (Zavod za hidrometeorologiju i seizmologiju) | godišnji izvještaj o kvalitetu voda 2025, automatske hidrološke stanice | prikaz uz saglasnost (vlasnik projekta, 2026-11-10), uz navođenje izvora |
| JP Morsko dobro | ocjene kvaliteta vode za kupanje | prikaz uz saglasnost (vlasnik projekta, 2026-11-10), uz navođenje izvora |
| Open-Meteo | vremenska prognoza i istorija | API besplatan za nekomercijalnu upotrebu, podaci CC BY 4.0 |
| PVGIS (EU JRC) | provjera i mjesečne vrijednosti solarne proizvodnje | besplatno uz navođenje "PVGIS © European Union, 2001-2026" (provjeriti) |
| OpenFreeMap | vektorska podloga karte | besplatan servis; podaci OpenStreetMap (ODbL) i OpenMapTiles (navođenje "OpenMapTiles") |
| Photon (Komoot) | pretraga mjesta | podaci OpenStreetMap (ODbL), fer upotreba javnog servera |
| Valhalla (javni FOSSGIS server valhalla1.openstreetmap.de) | vrijeme putovanja | podaci OpenStreetMap (ODbL), fer upotreba (provjeriti) |
| NASA Blue Marble / Black Marble | tekstura planete na početnoj | NASA, javno dostupno uz navođenje (provjeriti) |
| Fotografije | slike na stranicama | Wikimedia Commons, CC BY / CC BY-SA, autori i licence u `design/photo-credits-web.md` |

"Provjeriti" znači da licenca nije potvrđena iz izvora, nego je zapisana po sjećanju i treba je provjeriti na stranici izvora prije predaje.
