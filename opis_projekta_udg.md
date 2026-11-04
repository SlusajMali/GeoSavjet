# GeoSavjet: veb-aplikacija za odluke o prostoru u Crnoj Gori

**Predmet:** Zelena agenda (pametna poljoprivreda, monitoring kvaliteta vode, ekološka svijest, održiva energija)
**Tim:** Vasilije [prezime] i [ime drugog člana tima]
**Faza:** 1, konceptualizacija i specifikacija

---

## 1. Opis projekta

GeoSavjet je veb-aplikacija koja odgovara na pitanja koja počinju sa "gdje": gdje u mojoj opštini najbolje uspijeva vinova loza, gdje bi se isplatilo otvoriti apoteku, gdje solarna elektrana ima smisla, kakvo je stanje vode u jezeru pored kojeg živim. Aplikacija ne daje gotove presude. Svaki odgovor se zasniva na stvarnim geografskim podacima, na jednostavnom modelu čije težine korisnik može vidjeti, i na objašnjenju koje otvoreno kaže koliko je procjena pouzdana i šta satelit ili model ne može da vidi. Konačnu odluku uvijek donosi čovjek.

Projekat je podijeljen u pet cjelina koje dijele isti izgled i istu navigaciju:

1. **Pametna poljoprivreda** (glavna cjelina). Korisnik bira kulturu (vinova loza, maslina, jabuka, šljiva, kruška, dunja, breskva) i opštinu, a aplikacija na karti prikazuje područja koja su za tu kulturu najpogodnija. Klik na područje otvara raščlambu faktora: nadmorsku visinu, nagib, vrstu zemljišta, klimu i stanje vegetacije (NDVI).
2. **Poslovna lokacija**. Za kafić, restoran, apoteku, market, dostavnu bazu ili školu prikazuje se gdje je potražnja velika, a konkurencija mala, u mreži šestouglova (H3), sa tri najbolje lokacije i raščlambom.
3. **Solarni potencijal**. Procjena dnevne i godišnje proizvodnje po terenu i zračenju, kalibrisana prema evropskoj bazi PVGIS.
4. **Monitoring kvaliteta vode**. Praćenje jezera, rijeka i mora preko satelitskih indeksa (Sentinel-2) kroz više godina. Aplikacija nikada ne tvrdi da je voda "bezbjedna" ili "opasna", već prikazuje promjene i šta one mogu značiti.
5. **Ekološka svijest**. Edukativna priča od deset slajdova sa izvorima, o tome kako se oštećena priroda oporavlja.

Uz sve to postoji **GEO Savjetnik**, pomoćnik u obliku malog satelita. On odgovara na pitanja isključivo iz dokumenata sa navedenim izvorom (pristup poznat kao RAG), a na pitanja van teme ljubazno odbija da odgovori. Ne izmišlja proizvode ni doze, samo citira izvore.

## 2. Problem i ciljna grupa

**Problem.** Podaci o prostoru Crne Gore postoje (satelitski snimci, modeli terena, karte zemljišta, klimatske baze), ali su razbacani po stranim portalima, u formatima koje običan čovjek ne može da otvori. Poljoprivrednik koji razmišlja o novom zasadu, mali preduzetnik koji traži lokal ili student koji prati stanje jezera nemaju alat koji bi im te podatke pretvorio u razumljiv odgovor.

**Ciljna grupa.**
- poljoprivrednici i oni koji planiraju zasad (primarna grupa, zato je ova cjelina prva),
- menadžeri i mali preduzetnici,
- opštine, studenti i svi zainteresovani za stanje životne sredine.

Aplikacija je pisana za nestručne korisnike: bosanski jezik, latinica, ijekavica, bez žargona i bez toga da korisnik mora znati šta je raster.

## 3. Cilj projekta

**Glavni cilj:** napraviti funkcionalnu, javno dostupnu veb-aplikaciju koja stvarne otvorene podatke pretvara u razumljive preporuke za održivije korištenje prostora (poljoprivreda, energija, voda), uz potpunu transparentnost metode.

**Posebni ciljevi:**
- povezati više izvora podataka u jedan sistem koji radi u pregledaču, bez instalacije,
- da svaka procjena ima prikazanu pouzdanost i ograničenja,
- da je korištenje besplatno, a podaci otvoreni,
- da se aplikacija može proširivati (nove kulture, nove opštine, nove cjeline) bez prepravljanja jezgra.

## 4. Izvori i tip podataka

Podaci su pretežno **strukturirani** (rasteri, vektorski slojevi, tabele i vremenske serije), a manji dio je **nestruktuiran** (tekstualni dokumenti za GEO Savjetnika). Dio podataka je statičan i priprema se unaprijed, a dio se poziva uživo preko javnih API-ja.

| Izvor | Šta daje | Tip | Kako se koristi |
|---|---|---|---|
| Copernicus DEM 30 m | nadmorska visina, nagib, ekspozicija | strukturirani, raster | unaprijed obrađen, statičan |
| ESA WorldCover 10 m | vrsta zemljišta (njiva, šuma, izgrađeno, voda) | strukturirani, raster | unaprijed obrađen, statičan |
| Sentinel-2 preko Google Earth Engine | NDVI (zdravlje vegetacije), indeksi kvaliteta vode 2019 do 2026 | strukturirani, raster i vremenske serije | izvoz skriptom, statični fajlovi |
| OpenStreetMap (Geofabrik) | putevi, objekti, konkurencija (kafići, apoteke...) | strukturirani, vektor | unaprijed preuzet, dodatno Overpass API uživo |
| geoBoundaries | granice 23 opštine | strukturirani, vektor | statičan |
| WorldPop / GHSL, MONSTAT | broj stanovnika po ćelijama | strukturirani, raster i tabele | statičan |
| Open-Meteo | vrijeme (trenutno i prognoza) | strukturirani, javni API | poziva se uživo, keš 15 do 30 minuta |
| PVGIS (EU JRC) | solarno zračenje i proizvodnja | strukturirani, javni API | poziva se uživo preko posrednika (proxy) |
| Photon, Valhalla | pretraga adresa, vrijeme vožnje | strukturirani, javni API | uživo |
| OpenFreeMap, EOX Sentinel-2 cloudless | podloge za kartu | slikovni, pločice | uživo |
| Agronomski i ekološki dokumenti sa izvorom | tekst za GEO Savjetnika | nestruktuirani, tekst | indeksirani u lokalnoj bazi (SQLite) |

**Korisnički unosi:** izbor kulture, opštine i vrste djelatnosti, unos adrese ili parcele, pitanja za GEO Savjetnika i opcija "Javi opažanje" (zasad se čuva samo u pregledaču korisnika).

**Poštenje prema podacima.** Svaki podatak u aplikaciji se označava kao *stvarni podaci*, *procjena* ili *demo*. Težine u modelu su zasad privremene i čekaju potvrdu agronoma. Aplikacija nikada ne naziva fiksnu formulu "vještačkom inteligencijom".

**Vlasništvo nad zemljištem.** Namjerno ne gradimo pretragu vlasnika parcela niti povezivanje kupaca i prodavaca, jer zakon u Crnoj Gori štiti lične podatke. Najviše što nudimo je link ka katastru (Uprava za nekretnine).

## 5. Kako sistem funkcioniše

1. **Priprema podataka (Python, GeoPandas, Rasterio, Earth Engine).** Rasteri se izvoze i svode na zajedničku mrežu ćelija od oko 100 m (koordinatni sistem EPSG:32634). Za svaku kombinaciju kulture i opštine (161 rezultat) izračuna se ocjena pogodnosti i spoje se susjedne dobre ćelije u zone.
2. **Model ocjene.** Svaki faktor (visina, nagib, zemljište, klima, NDVI) se pretvara u ocjenu od 0 do 1 pomoću praga koji je za kulturu zadat u jednom konfiguracionom fajlu, zatim se množi težinom. Ćelije u kojima je više od 30 posto izgrađeno ili pod vodom isključuju se. Težine može izmijeniti agronom bez diranja koda.
3. **Veb-aplikacija (Vite, TypeScript, MapLibre GL).** Računanje i prikaz rade u pregledaču nad pripremljenim fajlovima. Sva matematika je u jednom modulu (`web/src/analysis`), tako da se kasnije može prebaciti na server (FastAPI).
4. **Objašnjenje.** Objašnjenja su šabloni iza jednog sučelja (`web/src/explain`), pa se mogu zamijeniti pozivom jezičkog modela bez prepravljanja ostatka.
5. **GEO Savjetnik (FastAPI + Ollama + SQLite).** Pitanje se prepisuje, traži se u dokumentima kombinacijom pretrage po tekstu i po značenju (hibridno), odgovor se gradi samo iz pronađenih odlomaka sa izvorom. Ako nema dovoljno dobrog odlomka, sistem odbija odgovor. Na našem skupu provjere pogodak među prvih pet odlomaka je porastao sa 0,76 na 0,95.
6. **Korisnički tok u poljoprivredi.** Dobrodošlica, izbor kulture, izbor opštine, izbor "imam svoju parcelu" ili "pronađi mi najbolja područja", animirani prelaz, karta sa zonama. Ako nema rezultata, aplikacija to iskreno kaže i predlaže najbližu opštinu koja bi mogla da odgovara.

Posebno važna ograničenja koja aplikacija prikazuje: udaljenosti su vazdušne linije, ne po putu (osim kada se koristi Valhalla); satelit ne vidi tlo ispod krošnji, mikroklimu ni stvarno stanje parcele; modeli su kalibrisani na uzorku, a ne na svakom mjestu (npr. solarni model ima prosječnu grešku 3,7 posto na 10 provjerenih lokacija).

## 6. Korisnički zahtjevi

### 6.1 Funkcionalni zahtjevi

- F1. Korisnik bira kulturu i opštinu, a aplikacija prikazuje pogodna područja na karti.
- F2. Klik na područje prikazuje raščlambu faktora, pouzdanost i ograničenja.
- F3. Ako nema rezultata, aplikacija to jasno kaže i predlaže najbližu opštinu.
- F4. Korisnik može provjeriti vlastitu parcelu.
- F5. Za poslovnu lokaciju, korisnik bira vrstu djelatnosti i dobija tri najbolje lokacije sa raščlambom potražnje i konkurencije.
- F6. Za solarni potencijal, korisnik bira lokaciju i dobija procjenu proizvodnje.
- F7. Za vodu, korisnik bira jezero, rijeku ili morski dio i vidi vremensku seriju indeksa i vremensku prognozu.
- F8. GEO Savjetnik odgovara na pitanja iz dokumenata sa navedenim izvorom, a van teme odbija.
- F9. Svaka stranica prikazuje izvore podataka i datum posljednjeg osvježavanja.
- F10. Korisnik se može vratiti na raniji korak i promijeniti izbor bez ponovnog učitavanja.

### 6.2 Nefunkcionalni zahtjevi

- **Upotrebljivost:** bosanski jezik, jednostavni nazivi, jedna dugačka stranica po cjelini, bez dugmeta "Dalje", jasno označen svaki korak.
- **Pristupačnost:** jak kontrast teksta, palete boja prilagođene daltonistima, upravljanje tastaturom, poštovanje podešavanja smanjenog kretanja.
- **Performanse:** radi na običnom laptopu, animacije koriste samo transform i opacity, veliki fajlovi se kompresuju.
- **Responzivnost:** radi na računaru i telefonu.
- **Transparentnost:** svaka ocjena ima vidljivu metodu, pouzdanost i ograničenja.
- **Privatnost i sigurnost:** nema prijave ni lične baze podataka, jedino localStorage u pregledaču korisnika; nijedan API ključ nije u kodu pregledača, ključevi su isključivo na serveru i u fajlu `.env` koji se ne objavljuje; stranica navodi sve treće strane čije API-je poziva.
- **Cijena:** isključivo besplatni servisi (besplatni nivoi, otvoreni podaci).
- **Proširivost:** nove kulture i opštine dodaju se u konfiguraciju, a objašnjenja i model mogu da se zamijene bez prepravke ostatka.
- **Održavanje podataka:** planirano mjesečno automatsko osvježavanje satelitskih podataka (zakazani zadatak).

## 7. Tehnologije i alati

Python 3.13 (GeoPandas, Rasterio, Earth Engine), TypeScript, Vite, MapLibre GL JS, h3-js, three.js, Lenis, vitest za testove (200 testova prolazi), FastAPI, SQLite, Ollama (lokalni jezički model), Git i GitHub. Planirano objavljivanje na besplatnoj platformi za hosting. Dizajn je prvo urađen u Figmi, a korisnik je odobrio izgled prije pisanja koda.

## 8. Očekivani rezultat i održivi doprinos

Na kraju druge faze predaje se funkcionalna aplikacija na javnom domenu i izvorni kod u GitHub repozitorijumu. Doprinos Zelenoj agendi je u tome da bolja odluka o tome gdje saditi, gdje graditi solarnu elektranu i koga zaštititi od zagađenja znači manje potrošenih resursa, manje pogrešnih ulaganja i bolji uvid u stanje vode, na osnovu podataka koji su svima otvoreni.

## 9. Faze i ograničenja

- Faza 1 (do 06.11.2026): ovaj dokument.
- Faza 2 (do 11.12.2026): objavljena aplikacija i izvorni kod, zatim prezentacija i odbrana.

Poznata ograničenja: težine modela su privremene do potvrde agronoma; satelitski podaci za neka mora i rijeke još nisu kompletni; GEO Savjetnik zahtijeva server na kojem radi jezički model, pa je njegov javni hosting još otvoreno pitanje.

---

*Potpisi članova tima:*

______________________ (Vasilije [prezime])          ______________________ ([ime drugog člana])
