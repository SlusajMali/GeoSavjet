# Moja parcela: copy deck for the Pencil screens (2026-11-20)

Sample parcel: "Vinograd kod Golubovaca", vinova loza, Podgorica, 1,6 ha, 7 corners. Sample day: utorak, 19. 5. 2026
(May, so every part has something to show; in November the disease lines would say "van sezone").
All numbers are SAMPLE values for the mockup. Labels follow the live site chips:
melon border = procjena, green border = stvarni podaci. App text is Bosnian ijekavica, no em dashes.

## Header
- h2: Moja parcela
- Line under it (blue, like the live lead): Vinograd kod Golubovaca · vinova loza, Podgorica · 1,6 ha
- Links (blue underline, like "Promijeni opštinu"): Promijeni parcelu · Uredi granice · Pitaj GEO
- Phone sub-nav (sticky, text, active item underlined melon): Izvještaj · Satelit · Prognoza · Upozorenja · Dnevnik

## Parcel switcher (opened from "Promijeni parcelu")
- Title: Vaše parcele
- Rows: Vinograd kod Golubovaca · vinova loza, Podgorica · 1,6 ha (otvorena)
  Maslinjak u Zeti · maslina, Zeta · tačka, bez granica
  Breskve kod Tuzi · breskva, Tuzi · 0,9 ha
- Actions: + Dodaj parcelu · Preuzmi sve (JSON) · Uvezi
- Note: Parcele i dnevnici čuvaju se samo u ovom pregledaču.

## 1. Dnevni izvještaj
- h3: Dnevni izvještaj · utorak, 19. 5. 2026.
- Chip (melon): ŠABLONSKI TEKST · PROCJENA
- Fine: Šablonski tekst iz prognoze, satelita i vašeg dnevnika.
- Vrijeme danas i sutra: Danas od 14 do 26 °C, bez kiše, vjetar do 12 km/h. Sutra od 15 do 22 °C, popodne kiša
  oko 14 mm i jači jugozapadni vjetar.  Source: Prognoza · Open-Meteo
- Upozorenja: Ako sutrašnja kiša padne kako je najavljeno, ispuniće se uslovi za prvu zarazu plamenjačom po pravilu
  3-10. Mraza i vrućine iznad 35 °C nema u narednih 7 dana.  Source: Procjena · pravilo 3-10
- Navodnjavanje: Zalijte u naredna 3 dana, oko 25 mm, to jest 25 litara po kvadratnom metru. Zadnji unos u dnevniku:
  6. 5., 30 mm.  Source: Procjena · FAO-56 vodni bilans
- Satelit: Zadnji snimak bez oblaka je od 14. 5. (prije 5 dana). Zelenilo 0,62, malo više nego lani u isto doba
  (0,58). Istočni dio parcele je slabiji od prosjeka.  Source: Stvarni podaci · Sentinel-2
- Dnevnik: 16. 5. obrada, 9. 5. prskanje, 6. 5. navodnjavanje.  Source: Vaš dnevnik
- Šta izvještaj ne vidi: bolesti i štetočine na licu mjesta, rod, hraniva i vlagu u tlu. O zaštiti odlučite sa
  savjetodavcem ili agronomom, mi ne preporučujemo sredstva ni doze.

## Parcel map (right of the report)
- Map tools (live style): SATELIT · ZONE · RADAR
- Outline: 7 corners, ink line; zones as 20 m squares in three steps (melon = slabije, pale = kao prosjek, blue = jače)
- Legend: Zelenilo u odnosu na prosjek parcele / slabije / kao prosjek / jače
- Chip (green): STVARNI PODACI · SENTINEL-2
- Caption: Kvadrati od 20 m, snimak 14. 5. 2026. Pragovi privremeni, čekaju potvrdu agronoma.

## 2. Satelit
- h3: Stanje usjeva sa satelita
- Chip (green): STVARNI PODACI · OBLACI ISKLJUČENI
- Line: Zadnji snimak bez oblaka: 14. 5. 2026. (5 dana)
- Tabs: Zelenilo (NDVI) · Hlorofil (NDRE) · Voda u listu (NDMI)
- Chart: parcel median, June 2025 to May 2026 solid blue, year before dashed ink. Y 0,2 to 0,8. Key: Zadnjih 12 mjeseci ·
  Godinu ranije
- Lines: Zelenilo pokazuje koliko lišća ima i koliko je bujno. Sada 0,62, lani u isto doba 0,58.
- Fine: Piksel 10 m za zelenilo, 20 m za hlorofil i vodu u listu. Redovi loze uži su od piksela, pa svaki kvadrat
  miješa lišće i travu među redovima. Satelit ne vidi bolesti, štetočine, rod ni razlog slabije zone.
  Sadrži modifikovane Copernicus Sentinel-2 podatke 2026.

## 3. Prognoza i radar
- h3: Prognoza za 7 dana
- Chip (melon): PROCJENA · MODEL, NE MJERENJE NA PARCELI
- Table columns: Uto 19. | Sri 20. | Čet 21. | Pet 22. | Sub 23. | Ned 24. | Pon 25.
  Najviša °C   26 22 19 21 24 27 28
  Najniža °C   14 15 13 11 12 14 16
  Kiša mm       0 14  6  0  0  0  1   (thin blue bars)
  Vjetar km/h  12 24 18  9  8 10 11
  Mraz pri tlu  0  0  0  0  0  0  0 %
  Isparavanje mm (ET0) 4,8 2,1 2,6 4,2 5,0 5,4 5,6
- Under: Toplotni dani od 1. 4.: 312 (baza 10 °C). Korisna svjetlost danas: 48 mol/m².
- Link: Prikaži 16 dana
- Radar h3: Kiša na radaru
- Chip (green): STVARNI PODACI · RADAR
- Controls: Pusti · 12:20 to 14:10 · sada 14:10
- Caption: Radarski snimak, kašnjenje do 10 minuta, regionalno (piksel oko 1 km), ne vidi vašu parcelu posebno.
- Credit (mandatory, linked): Weather data by RainViewer
- Source line: Weather data by Open-Meteo.com (CC BY 4.0), ECMWF IFS ensemble

## 4. Upozorenja i navodnjavanje
- h3: Upozorenja i navodnjavanje
- Chip (melon): PROCJENA · PRIVREMENO, ČEKA POTVRDU AGRONOMA
- Plamenjača (umjereno): Sutra se mogu ispuniti uslovi za prvu zarazu plamenjačom: kiša oko 14 mm pri temperaturi iznad
  10 °C, mladari duži od 10 cm. To je rizik po pravilu 3-10, ne nalaz bolesti.
- Pepelnica (nisko): Indeks rizika od pepelnice je 20 od 100, nizak.
- Mraz (nema): Mraz pri tlu se ne očekuje u narednih 7 dana.
- Vrućina (nema): Dana iznad 35 °C nema u narednih 7 dana.
- Navodnjavanje: Zalijte u naredna 3 dana, oko 25 mm, to jest 25 litara po kvadratnom metru.
- After risk: O zaštiti odlučite sa savjetodavcem ili agronomom, mi ne preporučujemo sredstva ni doze.
- Fine: Račun pretpostavlja ilovasto tlo, korijen do jednog metra i punu zemlju početkom marta. Ne zna vaše tlo, nagib,
  travu među redovima ni koliko ste već zalili.

## 5. Dnevnik radova
- h3: Dnevnik radova
- Actions: + Novi unos (melon button) · Vrsta: sve · Preuzmi dnevnik · Uvezi
- Table: Datum | Vrsta | Šta | Količina
  16. 5. 2026. | obrada | Frezanje međurednog prostora | 6 h
  9. 5. 2026. | prskanje | Prvo prskanje poslije kiše, cijela parcela | 400 l
  6. 5. 2026. | navodnjavanje | Kap po kap, istočni dio | 30 mm
  28. 4. 2026. | đubrenje | Stajnjak u redove | 1200 kg
  12. 4. 2026. | obrada | Rezidba zelenih izdanaka | 14 h
- Form note: Upisujete ono što ste uradili. GeoSavjet ne preporučuje preparate ni doze.
- Privacy: Dnevnik se čuva samo u ovom pregledaču. Ne šaljemo ga nama ni nikome drugom. Ako obrišete podatke
  pregledača, dnevnik nestaje, zato ga povremeno preuzmite.

## Outline editor (Uredi granice)
- Map hint chip: DODIRNITE UGLOVE PARCELE
- Status: 5 od najviše 12 uglova · oko 1,4 ha
- Buttons: Gotovo (melon, from 3 corners) · Poništi zadnji ugao · Odustani
- Fine: Najmanje 3, najviše 12 uglova. Zone se računaju od 0,5 ha.

## Wave 1 state
- Header, Prognoza i radar, Upozorenja i navodnjavanje only. Report, satellite charts, zone map and diary not shown.
