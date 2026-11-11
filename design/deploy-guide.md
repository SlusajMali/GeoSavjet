# Vodič za objavljivanje GeoSavjeta (GitHub + Cloudflare Pages)

Za Vasilija, korak po korak, za prvi put. Sve komande se kucaju u PowerShell-u. Gdje piše "u folderu projekta", to je `C:\Users\Korisnik\Desktop\gis-app`.

Dva odvojena posla:

1. **GitHub**: kod i podaci idu u repozitorijum, da ga profesor može preuzeti i pokrenuti.
2. **Cloudflare Pages**: sajt ide na internet, na adresu https://geosavjet.pages.dev. Objavljuješ ga ti, ručno, komandom. Slanje na GitHub NE objavljuje sajt.

Ključ za Gemini (`GEMINI_API_KEY`) nikad ne ide ni u kod, ni na GitHub, ni u poruke. Samo u `web/.dev.vars` (lokalno) i u Cloudflare kao tajna.

---

## Dio 1: GitHub

### 1.1 Napravi repozitorijum

1. Prijavi se na https://github.com (ili napravi besplatan nalog).
2. Gore desno "+" > "New repository".
3. Ime: `geosavjet`. Vidljivost:
   - **Private**: vidi ga samo ko je dodat. Preporuka dok traje predmet.
   - **Public**: vidi ga svako. Može i kasnije, kad prođe odbrana.
4. NE štikliraj "Add a README", ".gitignore" ni "license" (sve to već imamo). Klikni "Create repository".
5. Ako je privatan: Settings > Collaborators > "Add people" > upiši profesorov GitHub nalog ili e-mail. On mora prihvatiti pozivnicu iz e-maila.

### 1.2 Napravi granu `main` od `feature/v2`

Sav rad je na grani `feature/v2`. Profesor će prvo vidjeti glavnu granu, pa neka ona bude `main` sa istim sadržajem. U folderu projekta:

```
git status
git branch main feature/v2
```

Prva komanda mora pokazati da nema neprijavljenih izmjena (sve je commitovano). Druga pravi `main` kao kopiju `feature/v2` (ako `main` već postoji, javi se prije nego išta mijenjaš).

### 1.3 Prvo slanje (push)

Adresu repozitorijuma kopiraj sa GitHub stranice novog repozitorijuma (zeleno dugme "Code" > HTTPS), npr. `https://github.com/TVOJ-NALOG/geosavjet.git`.

```
git remote add origin https://github.com/TVOJ-NALOG/geosavjet.git
git push -u origin main
git push -u origin feature/v2
```

- Prvi put iskoči prozor **Git Credential Manager**: izaberi "Sign in with your browser", prijavi se na GitHub i odobri. Poslije toga više ne pita.
- Prvo slanje traje nekoliko minuta (oko 100 MB podataka).
- Ako piše `remote origin already exists`, provjeri sa `git remote -v` i javi se.

### 1.4 Provjera da repozitorijum radi

Na drugom folderu (ili drugom računaru) uradi isto što i profesor:

```
git clone https://github.com/TVOJ-NALOG/geosavjet.git geosavjet-test
cd geosavjet-test/web
npm ci
npm run dev
```

Otvori http://127.0.0.1:5173 i provjeri da se karte pune (poljoprivreda, poslovna, solarni, voda). Folder `geosavjet-test` poslije možeš obrisati.

---

## Dio 2: Cloudflare Pages

### 2.1 Nalog

Napravi besplatan nalog na https://dash.cloudflare.com/sign-up i potvrdi e-mail. Kartica nije potrebna.

### 2.2 Prijava iz komandne linije

```
cd C:\Users\Korisnik\Desktop\gis-app\web
npx wrangler login
```

- `npx` prvi put pita da li da instalira `wrangler`: odgovori `y`.
- Otvara se preglednik, klikni "Allow". U terminalu treba da piše da si prijavljen.
- Ako se preglednik ne otvori ili se prijava zaglavi: zatvori terminal, otvori novi i probaj ponovo. Provjera: `npx wrangler whoami`.

### 2.3 Prvo objavljivanje

Uvijek iz foldera `web/`:

```
npm run build
npx wrangler pages deploy dist --project-name geosavjet
```

- Prvi put pita da napravi projekat `geosavjet`: potvrdi. Za "production branch" upiši `main`.
- Na kraju ispiše adresu, npr. `https://abc123.geosavjet.pages.dev` (ta verzija) i glavnu adresu https://geosavjet.pages.dev.
- Ako je ime `geosavjet` zauzeto, Cloudflare da drugo ime; tada svuda u ovom vodiču i u README-u zamijeni adresu.
- NE koristi "Upload assets" (drag and drop) u dashboardu: tako se preskače folder `functions/`, pa PVGIS i GEO ne rade.

### 2.4 Tajni ključ za GEO

```
npx wrangler pages secret put GEMINI_API_KEY --project-name geosavjet
```

Komanda traži da zalijepiš ključ (ne vidi se dok kucaš) i pritisneš Enter. Ključ ne piši u samu komandu, jer ostaje u istoriji terminala.

Ključ počinje da važi **tek od sljedećeg objavljivanja**, zato odmah ponovi:

```
npm run build
npx wrangler pages deploy dist --project-name geosavjet
```

### 2.5 Provjera obje funkcije

U pregledniku otvori:

1. PVGIS proxy:
   `https://geosavjet.pages.dev/pvgis/PVcalc?lat=42.44&lon=19.26&peakpower=1&loss=14&angle=35&aspect=0&outputformat=json`
   Treba da vidiš JSON sa brojevima (proizvodnja za Podgoricu). Greška 403 ili 404 znači da funkcija nije objavljena.
2. GEO:
   `https://geosavjet.pages.dev/geo/health`
   Treba da piše `"ok":true` i `"key":true`. Ako je `"key":false`, ključ nije postavljen ili nije bilo novog objavljivanja poslije njega.
3. Na sajtu otvori GEO panel i postavi jedno pitanje o poljoprivredi.

### 2.6 Test na telefonu

- Otvori https://geosavjet.pages.dev na telefonu, **preko mobilnih podataka** (ne kućni Wi-Fi), u privatnom/incognito prozoru.
- Prođi sve stranice: početna, poljoprivreda (izaberi kulturu i opštinu), poslovna, solarni, voda, ekološka.
- Ako možeš, probaj i na školskom Wi-Fi-ju, jer neke mreže blokiraju pojedine servise.

### 2.7 Vraćanje na prethodnu verziju (rollback)

Ako nova verzija nešto pokvari: Cloudflare dashboard > Workers & Pages > `geosavjet` > Deployments > kod prethodne dobre verzije "..." > "Rollback to this deployment". Traje nekoliko sekundi. Kod na računaru ostaje kakav jeste.

### 2.8 Kasnije izmjene

Svaki put kad nešto promijeniš:

```
cd C:\Users\Korisnik\Desktop\gis-app\web
npm test
npm run build
npx wrangler pages deploy dist --project-name geosavjet
```

A za GitHub: commit, pa `git push`.

---

## Dio 3: Pred odbranu

- **Zamrzavanje oko 4.12.2026.**: posljednje objavljivanje najkasnije tada. Poslije toga samo popravke grešaka, svaka uz provjeru iz 2.5 i 2.6.
- **Snimak ekrana kao rezerva**: snimi prolaz kroz cijeli sajt (Windows: `Win + Alt + R` u Xbox Game Bar-u, ili OBS Studio). Ako na odbrani nema interneta ili Cloudflare zakaže, pustiš snimak.
- **Lokalna rezerva**: zipuj folder `web/dist` poslije posljednjeg builda. `npm run preview` u `web/` pokreće sajt sa računara (bez GEO-a).
- **Limit za GEO**: funkcija ima ograničenje broja pitanja po minuti i dnevno (`GEO_PER_IP_PER_MIN`, `GEO_PER_IP_PER_HOUR`, `GEO_DAILY_CAP`; zadato 6 u minuti, 20 na sat po posjetiocu, 300 dnevno). Ako se kvota Gemini-ja potroši, GEO to mirno kaže, ostatak sajta radi.
- **Ako ključ procuri** (npr. greškom u commitu): odmah ga obriši u Google AI Studio, napravi novi, ponovi 2.4. Brisanje iz Git istorije nije dovoljno.
- Mjesečno osvježavanje podataka na GitHub-u je isključeno do odbrane, pa se podaci neće sami promijeniti.
