# GeoSavjet: video za prvi dio projekta (do 4 minuta)

Oko 700 riječi ukupno, oko 285 i 415 po govorniku. Pri tempu od 145 riječi u minuti (normalan govor, bez žurbe) to je oko 4 minuta i 50 sekundi. Ako imate samo 4 minuta, izbacite pasus o javnom zelenilu i krovovima u tački 3 i skratite listu izvora u tački 2.

- Govornik 1 : tačke 1 i 2, ideja projekta i izvori podataka, oko 2:00.
- Govornik 2: tačke 3, 4 i 5, način obrade, zahtjevi i nacrt, oko 2:50.

Dok govorite, na ekranu može ići snimak sajta: početna, karta pogodnosti s popupom savjeta, Moja parcela (Danas, 7 dana, radar), Poslovna lokacija, Solarni potencijal, Voda.

---

## Govornik 1: ideja i podaci

**1. Ideja projekta**

Zdravo, ja sam -----, a ovo je GeoSavjet. To je veb aplikacija koja na pitanja „gdje" i „šta sad da radim" odgovara pomoću stvarnih podataka o Crnoj Gori. Poljoprivredniku kaže gdje koja kultura najbolje uspijeva, kada da sadi i na šta da pazi ove sedmice na svojoj parceli. Preduzetniku pokazuje gdje da otvori kafić ili apoteku, a ostali dijelovi govore o suncu za solarne panele i o kvalitetu vode. Uz svaki savjet piše koliko smo sigurni, a konačnu odluku uvijek donosi čovjek.

**2. Izvori i tipovi podataka**

Podatke dijelimo na dvije grupe: one koje pripremimo unaprijed i one koje stižu uživo.

Prvu grupu jednom obradimo Python skriptama i sačuvamo kao gotove fajlove. Visinu i nagib terena uzimamo iz Copernicus modela terena, a vrstu zemljišta, šuma, njiva ili naselje, iz ESA karte od 10 metara. Zelenilo biljaka mjerimo sa satelita Sentinel-2, preko Google Earth Engine-a. Klimu, odnosno prosječne temperature i mrazeve za trideset godina, uzimamo iz evropske baze ERA5-Land, a kiselost zemljišta iz baze SoilGrids. Za poslovni dio koristimo OpenStreetMap, gdje su ucrtani putevi, radnje i zgrade, i popis stanovništva MONSTAT-a iz 2023. godine. Za sunce koristimo evropski servis PVGIS. Ove podatke osvježavamo kad ponovo pokrenemo skripte, a satelitske snimke i vodu može automatski osvježiti GitHub.

Druga grupa stiže svaki put kad korisnik otvori stranicu, preko besplatnih servisa. Open-Meteo nam daje vremensku prognozu za 16 dana i 51 verziju prognoze, pa možemo reći kolika je šansa za mraz. Tim podacima upravljaju naše funkcije, na primjer fetchAgroForecast, koja preuzme prognozu za tačku parcele. RainViewer daje kišni radar, s novom slikom svakih deset minuta. Vodostaj rijeka od ZHMS-a osvježavamo svaki dan, a ocjene kupališta od Morskog dobra idu preko našeg servera. Nijedna šifra za pristup servisima nije vidljiva u pregledaču.

---

## Govornik 2: način obrade, zahtjevi i nacrt

Ja ću objasniti kako obrađujemo podatke, šta korisnik dobija i kako izgleda konačna ideja.

**3. Način obrade podataka**

Za poljoprivredu podijelimo Crnu Goru na kvadrate od dvadeset metara. Svaki kvadrat dobije ocjenu od nula do sto za svaku od dvanaest kultura, na osnovu visine, nagiba, klime, rizika od kasnog mraza i zemljišta. Svaki faktor ima svoju težinu, a težine su privremene i čekaju potvrdu agronoma. Naselja, putevi i voda automatski dobijaju nulu, a gdje kasni mraz često pogađa cvjetanje, ocjena se ograničava. Šta onda radimo s tim ocjenama? Prvo, od njih pravimo kartu: što je kvadrat bolji, to je jače obojen, pa korisnik odmah vidi gdje u opštini ta kultura najbolje uspijeva. Drugo, susjedne dobre kvadrate spajamo u zone i izdvajamo najbolja područja u opštini, a ako dobrih nema, to kažemo i predložimo najbližu opštinu gdje bi kultura mogla uspjeti. Treće, kad korisnik klikne na zonu, ocjenu pretvaramo u savjet: kratku presudu, najveći rizik za tu kulturu na tom mjestu i šta da radi ove sedmice prema prognozi, a sama ocjena i faktori su ispod, za one koji žele da vide zašto. Ocjene smo provjerili na postojećim vinogradima i voćnjacima, i model ih dobro prepoznaje. Za nove kulture, kao što su smokva, nar i orah, provjerili smo crnogorske izvore, pa smo dvije kulture sakrili dok ne budemo sigurni. Za vlastitu parcelu računamo koliko vode biljka troši, kada treba zaliti i kada vlaga može izazvati bolest.

Iz rezultata izrezujemo i javne zelene površine iz OpenStreetMapa: parkove, igrališta, groblja i travu oko stambenih zgrada, a dvorišta kuća ostaju. Kad korisnik klikne takvo mjesto, piše da je to javna površina i da se tu ne sadi. Za solarne panele na krovu koristimo obrise zgrada iz OpenStreetMapa. Korisnik nađe svoju kuću, klikne na nju, a kalkulator procijeni koliko kilovata stane na krov i koliko struje to daje godišnje. Zakon o obnovljivim izvorima dozvoljava neto mjerenje do 16 kilovata, pa iznad te granice kalkulator to jasno kaže i ne računa uštedu u eurima.

**4. Korisnički zahtjevi**

Funkcionalni zahtjevi: korisnik bira kulturu i opštinu i vidi kartu najboljih područja. Klikom na područje dobija savjet i prognozu za tu tačku. Može sačuvati svoju parcelu, a Moja parcela u tri koraka pokazuje danas, narednih sedam dana s radarom i cijelu sezonu. Dugme „Zalio sam" upisuje zalivanje u račun vode. Za posao korisnik dobija tri najbolja mjesta s objašnjenjem. Za svoju parcelu može uključiti obavještenja mailom: izvještaj svakih nekoliko dana i upozorenje odmah kad prijeti mraz, jaka kiša, vrućina ili olujni vjetar. Sajt se može dodati na početni ekran telefona i otvara se kao aplikacija, a upozorenja za sačuvane parcele telefon računa sam kad je otvorite.

Nefunkcionalni zahtjevi: aplikacija je na našem jeziku i jednostavna za ljude koji nisu tehničari. Radi na telefonu i računaru i koristi samo besplatne servise. Upisi ostaju u pregledaču korisnika, a e-mail čuvamo samo kad ga korisnik sam ostavi za obavještenja i potvrdi, i brišemo ga kad se odjavi. Izvori su dostupni na klik, uz link „Kako znamo".

**5. Nacrt finalne ideje**

Aplikacija ima pet dijelova: Pametnu poljoprivredu, Poslovnu lokaciju, Solarni potencijal, Kvalitet vode i Ekološku svijest. Sljedeći korak je da korisnik ucrta granice parcele, a satelit pokaže koji dio parcele raste slabije od ostatka.
