# Izvori za rok sadnje i kalendar njege (2026-11-26)

Pročitani su samo relevantni odjeljci (čitanje oznaka "chapters"), ne cijeli dokumenti. Citati su u `advice.json` doslovni, s brojem PDF stranice, i sada sa dijakriticima iz PDF-a.

## Pročitano i korišteno

1. HAPIH, Tehnološke smjernice za vinovu lozu 2023 (hrvatska agencija, isti tip klime kao primorje). URL: https://poljoprivreda.gov.hr/UserDocsImages//dokumenti/poljoprivredna_politika/Poljoprivredna_politika/Tehnološke smjernice za vinovu lozu 2023.pdf (razmaci i dijakritici kodirani u `advice.json`)
   - Sadnja i sklop: "Vinova loza se moze saditi tijekom citavog perioda mirovanja pa do pred kraj proljea." Spojno mjesto oko 5 cm iznad tla.
   - Zimska rezidba: "Na podrucju Zona B i C1 rezidba moze poceti ve u sijecnju"; za zone C2 i C3 "moze zapoceti pocetkom kalendarske godine". "Vrlo rana, kao i vrlo kasna rezidba, ima za posljedicu kasno pupanje".
   - Rezidba u zeleno: "obavlja u vrijeme vegetacije", zahvati: plijevljenje, pinciranje, zalamanje zaperaka, vrsikanje.
   - Napomena: zone B, C1, C2, C3 su hrvatske zone uzgoja, za Crnu Goru nije mapirano. Mjeseci u `advice.json` su zato procjena.
2. HAPIH, Tehnološke smjernice za masline 2023. URL: isti direktorij, "Tehnološke smjernice za masline 2023.pdf (razmaci i dijakritici kodirani u `advice.json`)". Zimska rezidba: "Zimsku rezidbu potrebno je obavljati redovito svake godine u optimalnom roku. Intenzitet, vrijeme i nacin rezidbe se prilagoava ovisno o sorti, uzgojnom obliku, plodnosti tla i gnojidbi." Mjesec nije naveden.
3. HAPIH, Tehnološke smjernice za voćnjake 2023. URL: isti direktorij, "Tehnološke smjernice za voćnjake 2023.pdf (razmaci i dijakritici kodirani u `advice.json`)". "Zimsku rezidbu treba obavljati redovito svake godine u optimalnom roku do kretanja vegetacije." Mjesec nije naveden.
4. Kantoci D., Voćarstvo, Glasnik zaštite bilja 5/2006, odjeljak "Vrijeme sadnje". URL: https://hrcak.srce.hr/file/242015
   - "Voke sadimo za vrijeme mirovanja vegetacije u jesen ili u proljee. Bolje je voke saditi rano u jesen nego u proljee."
   - Kontinentalne voćke (jabuka, kruška, breskva, šljiva, trešnja, višnja): jesenja sadnja ima prednost.
   - "U toplim juznim podrucjima moze se saditi cijele jeseni, pa cak i za vrijeme blage zime." Proljetna sadnja je tamo nepovoljna zbog suše.
   - Agrumi: "mogu se saditi cijele godine, ali samo ako su sadnice uzgojene u kontejnerima", bolji rok proljeće.

## Nije uspjelo

- seljak.me (savjetodavna služba Crne Gore): sajt je JavaScript aplikacija, preuzeti HTML nema teksta članaka, pa ništa odatle nije korišteno. Direktan poziv njihovog API-ja nije pokušan.
- gov.me dokumenti (brošure Ministarstva, "Obrazac za maslinarstvo"): nisu se mogli preuzeti, nepročitano.
- Biotehnički fakultet UCG: nađeni samo tekstovi o fejoi, gvajavi, pasiflori i avokadu, ne o našim kulturama.
- Rok sadnje i rezidbe masline iz crnogorskog izvora: nema. Sadnja masline nije u `advice.json`.
- Dunja: sadnja nije imenovana u izvoru 4 (rezidba je pokrivena opštim smjernicama za voćnjake).
- Sedam novijih kultura (trešnja, orah, smokva, nar, mandarina, plus kajsija i lijeska): ništa nije upisano jer nije potvrđeno da je `crops-check` označio kulture kao provjerene. Jedini nađeni izvor (agrumi, izvor 4) nije dovoljan za mandarinu.
- Njega (zaštita, đubrenje, navodnjavanje): izvori daju doze i rokove prskanja, ništa od toga nije prenijeto po pravilu o dozama.

## Šta `advice.json` sadrži

15 stavki za vinovu lozu, maslinu, jabuku, šljivu, krušku, dunju i breskvu. Sve su `procjena`: izvori daju fazu (mirovanje, do kretanja vegetacije), a mjeseci su naš zaključak. Tekstovi ne sadrže nazive mjeseci, doze ni proizvode. Ako UI ne smije pokazati mjesec bez izvora, koristiti samo tekst.
