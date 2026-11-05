# Odgovori za Google Forms (profesorica)

**Kratak opis ideje**
GeoSavjet je veb-aplikacija koja stvarne geografske podatke Crne Gore pretvara u odgovor na pitanje "gdje": gdje saditi određenu kulturu, gdje otvoriti lokal, gdje postaviti solarne panele i kakvo je stanje vode. Svaka procjena ima objašnjenje, pouzdanost i ograničenja, a odluku uvijek donosi korisnik.

**Izvori podataka koji se prikupljaju**
Satelitski snimci Sentinel-2 (vegetacija i voda, preko Google Earth Engine), model terena Copernicus DEM, vrste zemljišta ESA WorldCover i OpenStreetMap. Uz to stanovništvo (WorldPop, MONSTAT), te javni API-ji uživo: Open-Meteo (vrijeme), PVGIS (sunce), Photon, Overpass i Valhalla.

**Tip podataka**
Pretežno strukturirani (rasteri, vektorski slojevi, tabele, vremenske serije i JSON iz API-ja). Manji dio je nestruktuiran: tekstualni dokumenti iz kojih odgovara pomoćnik GEO Savjetnik.

**Na koji način ćete obraditi prikupljene podatke**
Python skripte (GeoPandas, Rasterio) svode slojeve na zajedničku mrežu ćelija od oko 100 m, a zatim se svaki faktor ocjenjuje po težinama za svaku kulturu i isključuju se izgrađene i vodene ćelije. Susjedne dobre ćelije spajaju se u zone, a dokumenti za GEO Savjetnika indeksiraju se u SQLite bazu za pretragu.

**Na koji način ćete prikazivati prikupljene podatke**
Na interaktivnoj karti (MapLibre) sa obojenim zonama, klikom na zonu dobija se raščlamba faktora, pouzdanost i ono što satelit ne vidi. Vremenske serije prikazuju se grafikonima, a pitanja se postavljaju pomoćniku GEO Savjetniku u panelu.

**Tehnologije**
Python, GeoPandas, Rasterio i Google Earth Engine za prikupljanje i obradu, te Vite, TypeScript i MapLibre GL JS za prikaz. Za pomoćnika FastAPI, SQLite i Ollama, a za razvoj Git/GitHub, vitest testovi i Figma za dizajn.

**Korisnički zahtjevi**
Funkcionalni: izbor kulture i opštine, prikaz pogodnih područja sa raščlambom, poslovna lokacija, solarni potencijal, monitoring vode i pitanja pomoćniku. Nefunkcionalni: razumljiv bosanski jezik, rad na računaru i telefonu, brzina na običnom laptopu, transparentnost metode, privatnost bez prijave i isključivo besplatni servisi.

**Kome je namijenjeno i koji problem rješava**
Poljoprivrednicima, malim preduzetnicima, opštinama i studentima koji nemaju alat za čitanje geografskih podataka. Rješava problem što su podaci o prostoru razbacani po stranim portalima u stručnim formatima, a ovdje se pretvaraju u razumljivu preporuku.
