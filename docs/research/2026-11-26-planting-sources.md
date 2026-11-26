# Izvori za rok sadnje i kalendar njege (2026-11-26)

Pročitani su samo relevantni odjeljci, ne cijeli dokumenti. Citati su doslovni iz PDF-a (sa dijakriticima), sa brojem PDF stranice, isti kao u `advice.json`.

## Pročitano i korišteno

1. HAPIH, Tehnološke smjernice za vinovu lozu za 2023., poglavlja Sadnja i sklop, Zimska rezidba, Rezidba u zeleno. URL: https://poljoprivreda.gov.hr/UserDocsImages/dokumenti/poljoprivredna_politika/Poljoprivredna_politika/Tehnolo%C5%A1ke%20smjernice%20za%20vinovu%20lozu%202023.pdf (pročitano: chapters)
   - str. 5 (PDF): "Vinova loza se može saditi tijekom čitavog perioda mirovanja pa do pred kraj proljeća."
   - str. 9 (PDF): "Vrlo rana, kao i vrlo kasna rezidba, ima za posljedicu kasno pupanje, a samim tim i kasniju zriobu grožđa, što nije poželjno zbog premalog broja sunčanih dana."
   - str. 10 (PDF): "Rezidba u zeleno je dopunska rezidba koja se obavlja u vrijeme vegetacije, a svrha joj je reguliranje razvoja mladica i rodnosti."
   - Napomena: u izvoru su hrvatske zone uzgoja (B, C1, C2, C3), za Crnu Goru nisu mapirane; mjeseci su zato procjena.
2. HAPIH, Tehnološke smjernice za masline za 2023., poglavlje Zimska rezidba maslinika. URL: https://poljoprivreda.gov.hr/UserDocsImages/dokumenti/poljoprivredna_politika/Poljoprivredna_politika/Tehnolo%C5%A1ke%20smjernice%20za%20masline%202023.pdf (pročitano: chapters)
   - str. 4 (PDF): "Zimsku rezidbu potrebno je obavljati redovito svake godine u optimalnom roku. Intenzitet, vrijeme i način rezidbe se prilagođava ovisno o sorti, uzgojnom obliku, plodnosti tla i gnojidbi."
3. HAPIH, Tehnološke smjernice za voćnjake za 2023., poglavlje Zimska rezidba voćnjaka. URL: https://poljoprivreda.gov.hr/UserDocsImages/dokumenti/poljoprivredna_politika/Poljoprivredna_politika/Tehnolo%C5%A1ke%20smjernice%20za%20vo%C4%87njake%202023.pdf (pročitano: chapters)
   - str. 5 (PDF): "Zimsku rezidbu treba obavljati redovito svake godine u optimalnom roku do kretanja vegetacije."
4. Kantoci D., Voćarstvo (pregledni rad), Glasnik zaštite bilja 5/2006, odjeljak Vrijeme sadnje. URL: https://hrcak.srce.hr/file/242015 (pročitano: chapters)
   - str. 10 (PDF): "Za kontinentalne voćke (jabuka, kruška, breskva, šljiva, trešnja, višnja) sadnja u jesen ima prednost u odnosu na sadnju u rano proljeće"
   - str. 11 (PDF): "U toplim južnim područjima može se saditi cijele jeseni, pa čak i za vrijeme blage zime."
   - Napomena: "kontinentalne voćke" znači umjerene voćne vrste (jabuka, kruška, breskva, šljiva, trešnja, višnja), ne kontinentalnu regiju, zato jabuka, kruška i šljiva imaju region "all".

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
