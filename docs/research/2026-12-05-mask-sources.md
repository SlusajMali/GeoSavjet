# Report mask-sources (2026-12-05)

All endpoints were tried on 2026-12-05 from this machine. Downloads (70 MB total) are in
`C:\geosavjet-data\raw\research\mask-sources\` (law PDFs + .txt, `zpp/` EPA shapefile, `wis/` WFS GeoJSON,
`putevi_2025.geojson`, park management plans `pu_*.pdf`). No repo file was changed except this report.
Marks: O = read in the original, S = seen only in a summary or secondary source, U = not found / not verified.

**Headline.** No open, nationwide vector of "građevinsko područje" (building land) exists that we could reach.
The best candidates are (a) eMapa's digitised PUP/GUR/DUP and PPCG 2040 layers (login + Turnstile; needs
TELETEH's OK) and (b) the Ministry's own register, which is unreachable. Two big finds: the Water
Administration's open GeoServer **wis.gov.me** (WFS, no fees, no access constraints) with protected areas,
Emerald sites, potential protected areas, settlement polygons, a coarse land-use designation layer, roads,
railway, landfills; and the EPA protected-areas shapefile on data.gov.me (CC0). National-park protection
ZONES (I/II/III) exist only as maps inside PDFs; no vector found.

---

## 1. Source tables

### 1.1 Official spatial plans / building land

| Source | URL | Reachable 2026-12-05 | Format | Coverage | Licence | Mark |
|---|---|---|---|---|---|---|
| Zakon o uređenju prostora, Sl. list CG 019/25 (amended 028/25, 049/25 per zeta.me) | https://cedis.me/wp-content/uploads/2025/05/Zakon-o-uredjenju-prostora.pdf | yes | PDF | national | law text | O |
| Registar planskih dokumenata (Član 20: "Uvid u Registar je slobodan i bez naknade") | planovi.gov.me / www.planovi.gov.me | **no** (no DNS) | unknown | all plans by law | free access by law | U (URL not found) |
| Ministry "GIS planovi" geoportal (vector plans, launched 20 May, year not stated, under old ministry mrt.gov.me) | http://www.gisplanovi.mrt.gov.me/mapserver2014/gis/gis2014/ (per primorskenovine.me) | **no** (no DNS) | web GIS | unknown | unknown | S |
| Prostorni plan Crne Gore do 2040, adopted by Parliament 26.06.2025 | decision: https://zakoni.skupstina.me/zakoni/web/dokumenta/zakoni-i-drugi-akti/572/3735-21569-00-72-25-67-5.pdf | not fetched (skupstina PDFs return HTML to curl) | text + graphic part | national | public document | S |
| Draft PPCG maps (2024): "10 - Plan namjene površina kopna", "SK2 - Planirana namjena površina i zaštita prostora", "14 - Ograničenja i potencijalni konflikti", 40 more | listed on gov.me article (wapi.gov.me/v1/articles/prostorni-plan-crne-gore), files on mjucloud.gov.me Nextcloud, e.g. https://mjucloud.gov.me/index.php/s/pM9FazzQo8agNAA | **no** (DNS resolves, TCP connect fails) | probably PDF maps (not verified) | national, draft | unknown | O (link list) / U (files) |
| PPCG draft text: building zones ("građevinsko područje") = 3.14 % of territory; unbuilt planned building land 19,042 ha | 2024 draft text on mingo.gov.hr (search summary only) | not fetched | PDF | national | - | S |
| eMapa planning layers: `pup_pup`, `pup_zone`, `pup_granice` ("Obuhvat usvojenih PUP, GUR i DUP planova"), `pup_postojece`, `pup_detalj`, `pup_vazeci` ("Na svakom mjestu namjena plana koji tu važi"), PUP layer note "Nijesu sve opštine u sloju"; PPCG 2040 layers `ppcg_namjena`, `ppcg_ogranicenja`, `ppcg_zastita`, `ppcg_planske_zone`, `ppcg_infrastruktura`, `ppcg_energetika` with classes "Građevinsko područje naselja - gradske površine" / "- seoske površine"; source label "Prostorni plan Crne Gore do 2040 (usvojen 26.06.2025) — sintezne karte MDUP-a" | `/api/pup/vector/{t}?bbox=`, `/api/ppcg/at-point` on emapa.me | behind Cloudflare Turnstile; PUP layers `needsAuth:!0` (login) | vector (WFS-like GeoJSON) | PPCG: national; PUP: not all municipalities | eMapa terms forbid bulk download; TELETEH written permission (2026-12-03) covers public info; PUP layers need login, so "public" is doubtful | O (from cached JS in `C:\geosavjet-data\raw\emapa-recon\js`) |
| WIS `uzv:namjena_povrsine_v` (Uprava za vode) | https://wis.gov.me/geoserver/wfs (typeNames=uzv:namjena_povrsine_v) | **yes** | WFS → GeoJSON, 718 polygons | whole country; classes: Gradovi i urbanizovana područja 247 polys / 230 km², Oranice 518 km², Vinogradi i voćnjaci 172 km², Šume ekonomske 4,316 km², Šume zaštitne 422 km², Jezero 282 km² | GetCapabilities: Fees NONE, AccessConstraints NONE | O (origin/date of the layer U: looks like an old national plan map, coarse) |
| Opština Bar geoportal (ArcGIS Hub by GDi) with "obuhvat planskih dokumenata ... namjenu zemljišta" | https://geoportal-opstine-bar-gdisr.hub.arcgis.com/ | site yes; no public plan Feature Service found in GDi org Gxmz7xRbJGw9GPUs | ArcGIS | Bar only | unknown | S |
| UZN geoportal (cadastre) | https://geoportal.co.me → webmap.uzn.me | yes (portal only; no WMS/WFS, see emapa recon) | - | - | - | O (earlier recon) |

Law facts (O, Zakon o uređenju prostora 2025):
- Član 21-22, 26: plan types are Prostorni plan CG, PPPN (obligatory for coastal area and national parks),
  državni PDR; local: **prostorno-urbanistički plan lokalne samouprave** (obligatory), lokalni PDR, urbanistički
  projekat. There is no "Plan generalne regulacije" in this law.
- Član 65: "Građevinsko zemljište je zemljište na kome su izgrađeni objekti i zemljište koje je namijenjeno za
  redovnu upotrebu objekata, kao i zemljište koje je u skladu sa planskim dokumentom namijenjeno za građenje".
- Član 16: plans are public documents, made in electronic form. Član 12: Ministry runs the "državni
  informacioni sistem o prostoru". Član 63: UTU published on the Ministry's Geoportal (fee, Član 64).
- Član 141: new local plans due within 22 months of entry into force (law in force 5 March 2025, so about
  January 2027); "Do donošenja planskih dokumenata ... primjenjivaće se planski dokumenti, objavljeni i
  evidentirani u Registru." So every building-land boundary we could get now will be replaced within ~13 months.

### 1.2 Protected areas

| Source | URL | Reachable | Format | Coverage | Licence | Mark |
|---|---|---|---|---|---|---|
| EPA CG "Zaštićena područja prirode Crne Gore" (registry, 76 polygons, fields nazivzpd, vrsta_zp, kat_zp, iucn_kat, pov_zp_ha), updated 2024-12-12 | https://data.gov.me/dataset/189a0ae7-5d0b-419a-a2a0-a1a1ccbda8b8/resource/68c4e562-f182-4886-a4cd-78c04da9bbca/download/zatienapodrujaprirode.zip | yes | SHP, EPSG:4326 (field `opisgranic` has a broken UTF-8 cut; read without it) | national: 5 NP, 9 park prirode, 3 strogi rezervat (Pančeva oka, Manastirska tapija, Mrijestilište ukljeve), 3 posebni rezervat, spomenici prirode, 2 predio izuzetnih odlika | **CC0** (CKAN license_id cc-zero) | O |
| WIS `uzv:zasticena_podrucja_prirode_v` (same 76 registry entries) | https://wis.gov.me/geoserver/wfs | yes | WFS | national | no fees/constraints | O |
| WIS `uzv:national_park_v` (5) | same | yes | WFS | 5 NP | same | O |
| WIS `uzv:protected_area_a_v` = **32 Emerald sites** (emerald_id, name_of_em) | same | yes | WFS | national | same | O |
| WIS `uzv:potencijalna_zasticena_podrucja_v` = 53 areas "u postupku zaštite" (e.g. Rumija 149 km², Kanjon Male rijeke 148 km², Luštica 35 km²) | same | yes | WFS | national | same | O |
| GDi SmartPortal zppCG (EPA viewer) | https://cloud.gdi.net/smartPortal/zppCG | page yes; service URL not found without a browser | ArcGIS JS | - | - | U |
| WDPA / Protected Planet | https://www.protectedplanet.net/country/MNE | page yes; API needs token (401); guessed download URLs 404 | - | - | terms not read | U |
| OSM boundary=protected_area 23, national_park 6 (extract includes Albanian sites across the border) | Geofabrik pbf | local | - | partial | ODbL | O |
| EEA Emerald WMS (used by eMapa) | https://bio.discomap.eea.europa.eu/arcgis/services/ProtectedSites/EmeraldSites/MapServer/WMSServer | not tried | WMS | Europe | - | S |
| Natura 2000 | none designated yet; EU support project ongoing (eeas.europa.eu headline) | - | - | - | - | S |
| **Protection zones I/II/III inside NPs** | PPPN Durmitor (Sl. list CG 47/16), PPPN Prokletije (56/18), PPPN Skadarsko jezero (2001, no zones per current law), management plans 2021-2025 on data.gov.me (CC-BY): e.g. https://data.gov.me/dataset/94f8b75b-70e7-4dbc-8f48-7e588455ddb5/resource/030bd748-069d-4e5c-805c-b7636f38291e/download/plan-upravljanja-np-durmitor-2021-2025..pdf | plans yes (PDF); **no vector zones found** | map images in PDF ("Mapa 3: Grafički prikaz nacionalnog parka sa režimima zaštite") | Durmitor, Lovćen, Prokletije have zones; Skadar does not; Biogradska gora plan downloaded, not read | CC-BY (plans) | O (plans) / U (vectors) |

Data quality notes (O, measured): Durmitor polygon 325 km² in the EPA file vs 433 km² in WIS `national_park_v`
(law: 32,519 ha); Prokletije 159 vs 142 km²; Pančeva oka polygon 19.8 km² vs registered 300 ha. Use the EPA
registry file for outlines and do not mix the two.

### 1.3 Coastal public domain (morsko dobro)

| Source | URL | Reachable | Format | Coverage | Licence | Mark |
|---|---|---|---|---|---|---|
| Zakon o morskom dobru, Sl. list RCG 14/92 (amended 27/94, 51/08, 21/09, 40/11 per gov.me listing, S) | https://wapi.gov.me/download/9b106c00-55f4-4842-8f6f-4ab640341dae?version=1.0 | yes | PDF | coast + Bojana | law | O |
| Boundary line of morsko dobro (by law in every plan covering it: ZUP 2025 Član 17 "linija granice morskog dobra") | JP Morsko dobro https://www.morskodobro.me (site up); PPPN obalno područje | site yes; **no dataset found** | - | 6 coastal municipalities | - | U |
| WIS `uzv:boundary_of_water_land_v` (374 lines, 824 km) | wis.gov.me | yes | WFS | it is river flood/"GVZ"/"KVZ" lines (Tara, Piva, Komarnica, lakes), **not** the sea boundary | - | O |

Law (O): Član 3 "Morskom obalom ... smatra se pojas kopna ograničen linijom do koje dopiru najveći talasi za
vrijeme najjačeg nevremena, kao i dio kopna ... koji je širok najmanje šest metara". Bojana bank: "najmanje šest
metara računajući od ... linije srednjeg dvadesetogodišnjeg vodostaja". Član 4: "Morsko dobro je u državnoj
svojini ... u javnoj upotrebi". Član 7: parts may be given for use for "privredne ili druge dozvoljene
djelatnosti". I found no article that allows or forbids farming (articles 1-8 read; rest skimmed by keyword,
no "poljopriv" hit).

### 1.4 Other never-plantable land

OSM counts, Montenegro pbf (2026 extract on disk), multipolygons layer, attribute-only read (O). "In mask" =
already caught by `public_green.py` (LEISURE / LANDUSE / BUILT_LANDUSE lists).

| Feature | OSM tag | Polygons | In mask now? |
|---|---|---|---|
| Airports | aeroway=aerodrome / apron / helipad / terminal | 5 / 9 / 14 / 5 | no |
| Military | military=* (base 10, bunker 2, office 2); landuse=military 26 | 14; 26 | landuse yes, military=* no |
| Landfills | landuse=landfill | 19 | yes |
| Quarries | landuse=quarry | 92 | yes |
| Industrial / construction / brownfield | landuse= | 230 / 212 / 11 | industrial, construction yes; brownfield no |
| Power | power=substation 39, plant 7, switchgear 7, generator 3 | 56 | no (unless building) |
| Wastewater / works / tailings | man_made=wastewater_plant 5, works 4, tailings_pond 1 | 10 | no |
| Sports | leisure=pitch 637, park 121, sports_centre 28, stadium 19, track 11, golf 2, marina 17 | | yes (marina no) |
| Graves | amenity=grave_yard 241 (landuse=cemetery 722 is in) | 241 | **no** |
| Worship / monastery | amenity=place_of_worship 577, monastery 36; landuse=religious 43 | | religious yes, amenity no |
| Schools etc. | amenity=school 117, kindergarten 40, university 7, college 2; landuse=education 29 | | landuse yes, amenity no |
| Health | amenity=hospital 26, clinic 15 | | no |
| Other public | parking 1659, fuel 50, police 27, marketplace 20, townhall 19, bus_station 15, fire_station 13, prison 1 | | no |
| Natural non-soil | natural=bare_rock 1864, scree 732, beach 274, sand 47, wetland 180, water 1113 | | partly via WorldCover |
| Lines | highway: motorway 250 ways, trunk 50, primary 6,211, secondary 2,126, tertiary 1,383, unclassified 4,658, residential 20,699, service 21,886, track 12,081; railway=rail 942; waterway=river 318, stream 5,287, canal 60, drain 89, ditch 62 | | no |

Official layers (O, WIS WFS unless stated): `aerodromi_v` 2 points (Podgorica, Tivat); `landfill_v` 8 points
(Komini, Kumanica, Bakovići, Brezojevice, Sućeska, Kruče, Sutorinsko polje, Mostina); `vojni_objekti_v` 18
records **without geometry**; `postrojenja_za_preciscavanje_v` 19 points; `pruga_v` 9 lines;
`magistralne_saobracajnice_v` 82, `regionalne_saobracajnice_v` 66, `lokalne_saobracajnice_v` 10,775 lines;
`zone_sanitarne_zastite_v` 146 polygons (drinking-water source protection zones, field `zone`);
`kulturna_dobra_v` 1,657 points. data.gov.me "geojson-cesta" (Uprava za saobraćaj, CC-BY, 2025-11-03): 47
state roads, auto-put 91 km, magistralni 973 km, regionalni 1,074 km, EPSG:8678 — no width field. Points are
useless for a mask; use OSM polygons for airports, landfills, military, plants.

Road widths. Montenegrin law (O, Zakon o putevima, Sl. list CG 082/20, eko-fond.co.me copy):
- Član 2 tač. 31: "putni pojas je zemljište sa obje strane puta širine određene projektom puta a najmanje jedan
  metar" outside the road's cross-section (outside settlements).
- Član 92: protective belt widths (from the outer edge of putni pojas): no mines/industry 60 m (motorway,
  magistralni), 40 m (regionalni), 20 m (opštinski); no houses/buildings 40 / 25 / 15 / 10 m. These ban
  **buildings, not crops**. Član 94: "Zabranjeno je podizanje ograda, drveća i zasada, pored javnog puta, na
  način kojim se ometa preglednost" (only where visibility suffers).
- Član 93: expropriation line at least 4 m (motorway), 2 m (magistralni, regionalni), 1 m (opštinski).
- Carriageway lane width standard for Montenegro: **U** (no Montenegrin design rule found; the 3.5 m lane is
  not verified).
- OSM `width` tag in Montenegro (O, my count): secondary n=86 median 4.5 m (p25 4, p75 4.5), tertiary n=57
  median 4, residential n=98 median 3, unclassified n=24 median 3, service n=14 median 3, track n=57 median 2.5,
  primary n=1 (unusable). `lanes` median 2 for motorway (n=250), trunk, primary (n=6,207), secondary (n=1,809),
  tertiary (n=996), residential (n=1,173); 1 for unclassified (n=189) and track.

### 1.5 Town definition fallback

| Source | URL | Reachable | Format | Coverage | Licence | Mark |
|---|---|---|---|---|---|---|
| WIS `uzv:settlements_v`: 1,257 settlement polygons with MONSTAT codes (`sifraopsti`, `sifranasel`), households, population ("z" = protected) | wis.gov.me (large responses get cut: page with `count=300&startIndex=`) | yes | WFS | whole country, 13,881 km², 21 municipality names (pre-2013/2018 splits: no Gusinje, Petnjica, Tuzi, Zeta) | no fees/constraints | O |
| WIS `uzv:namjena_povrsine_v` "Gradovi i urbanizovana područja" | wis.gov.me | yes | 247 polygons, 230 km² | whole country, coarse | same | O |
| WIS `uzv:city_p_v` 24 / `urban_area_p_v` 34 | wis.gov.me | yes | points | - | - | O |
| GHSL GHS-SMOD R2023A (Degree of Urbanisation), 1 km grid | https://human-settlement.emergency.copernicus.eu/ghs_smod2023.php | yes (page) | raster 1 km | global | not read (U) | S |
| OSM place / boundary=town | pbf | local | boundary=town 2 polygons; place polygons not counted | - | ODbL | O |

Pros and cons for the yards rule (house yards stay, public and building land go):
- Settlement polygons: official and complete, but a "naselje" is a whole village or town territory including
  its fields; using the polygon of each municipal centre as "town" would remove real farmland around Podgorica,
  Nikšić, Bar. Only good as a label or to pick which settlements are towns (ZUP Član 2 tač. 3: "centar jedinice
  lokalne samouprave je naselje gradskog karaktera").
- SMOD 1 km: classes are about density, not law; 1 km cells cut fields on the edge of Zeta/Ćemovsko polje and
  miss small towns. Not usable as a hard mask at 20 m.
- WIS "Gradovi i urbanizovana područja": closest to building land, but coarse and of unknown date/origin.
- None of the three separates yards from public land; buildings + OSM public uses still do that job.

---

## 2. Protection-zone rules on agriculture (law quotes, O)

Zakon o zaštiti prirode (Sl. list CG 54/16, 18/19; copy https://nparkovi.me/uploads/2023/04/Zakon-o-zastiti-prirode.pdf):
- Član 31: "U zoni zaštite I sa strogim režimom zaštite: - zabranjeno je korišćenje prirodnih resursa i izgradnja
  objekata". Zone II: "vršiti kontrolisano korišćenje prirodnih resursa, bez posljedica po primarne vrijednosti".
  Zone III: "razvijati naselja i prateća infrastruktura ... sprovoditi očuvanja tradicionalnih djelatnosti
  lokalnog stanovništva; - selektivno i ograničeno koristiti prirodni resursi."
- Član 21 (strogi rezervat): "zabranjeno je vršiti radnje i aktivnosti i obavljati djelatnosti, osim posjećivanja
  u cilju obrazovanja, obavljanja istraživanja i praćenja stanja prirode."
- Član 22 (nacionalni park): "zabranjeno je vršiti radnje i aktivnosti ... kojima se ugrožava izvornost prirode."
- Član 23 (posebni rezervat): forbidden "melioraciju; - isušivanje zemljišta ...; - građenje objekata ...;
  - namjerno unošenje i širenje neautohtonih biljnih ... vrsta"; other acts "na osnovu dozvole u skladu sa planom
  upravljanja".
- Član 24 (park prirode), 25 (spomenik prirode), 26 (predio izuzetnih odlika): only acts that endanger the
  values are forbidden; no farming ban.

Zakon o nacionalnim parkovima (Sl. list CG 28/14, 39/16; https://www.cms.int/sites/default/files/document/cms_nlp_mne_law_28_2014.pdf; newer amendments not checked):
- Član 14: "Prostornim planom posebne namjene utvrđuju se zone zaštite sa granicama, uslovi i mjere zaštite."
- Član 16: forbidden in all NPs: "1) krčenje i čista sječa šuma; 2) unošenje alohtonih biljnih vrsta ...;
  18) razoravanje i melioracija planinskih pašnjaka, močvarnih i drugih livada sa autohtonom vegetacijom, na
  većem nagibu terena i podizanje vještačkih travnjaka i mijenjanje sastava vegetacije".
- Član 18: land "može se koristiti u skladu sa zakonom, prostornim planom posebne namjene i planom upravljanja".

Park plans (O):
- Durmitor (PU 2021-2025, p. 38-40): zone I ~3,400 ha (11 %), bans "ispaša stoke ... upotreba bilo kakvih
  hemijskih otrova i đubriva"; zone II 25,400 ha (75 %): in reserves "nije dozvoljena ... korišćenje prirodnih
  dobara u privredne svrhe, rudarstvu i poljoprivredi"; zone III 5,200 ha (14 %): "Ovaj vid zaštite se
  primjenjuje u atarima naselja, poljoprivrednim površinama, turističkim punktovima".
- Lovćen (PU p. 35-36): zone I 1,711 ha, II 1,973.3 ha, III 2,321.4 ha (settlements Ivanova korita, Majstori,
  Kuk, Dolovi; cable car; 400 kV line).
- Prokletije (PU p. 30, PPPN 56/18): reserves Valušnica, Hridsko jezero; zone I, II, III listed by locality
  (zone III = katuni, Škala, Jasenica valley, Babino polje ...).
- Skadarsko jezero (PU p. 40): PPPN 2001 "nema definisane zone zaštite u skladu sa članom 31"; new PPPN needed.
  Note: this NP contains Crmnica and lakeside villages with vineyards.

Reading for the app: new orchards are plausible only in zone III of NPs (and in parks of nature, spomenici
and Emerald sites, which carry no farming ban). Zone boundaries are not available as data.

## 3. Recommended mask recipe

Hard mask (cell removed, never scored):
1. Keep today's mask (OSM public green, buildings, built land use, WorldCover water/built/snow/wetland).
2. Add OSM polygons now missing: amenity=grave_yard, place_of_worship, school, kindergarten, university,
   college, hospital, clinic, prison, police, fire_station, townhall, marketplace, bus_station, parking, fuel;
   aeroway=aerodrome/apron/runway/helipad; military=*; landuse=brownfield; man_made=wastewater_plant, works,
   tailings_pond; power=substation, plant, switchgear, generator (solar parks). Reason: public or technical land,
   never a farm. Monasteries: label, not mask (monastery estates often farm; owner call, see 5).
3. Overture/Microsoft building footprints (377,680; ODbL, attribution Overture/OSM/Microsoft) to fill OSM gaps.
4. Roads and railways as lines: buffer = half the carriageway + 1 m putni pojas (Zakon o putevima Član 2
   tač. 31). Carriageway from the OSM `width` tag when present, else class median above (secondary 4.5 m,
   tertiary 4 m, residential/unclassified/service 3 m, track 2.5 m); motorway/trunk/primary: lanes × lane width
   (lane width unverified, U). At 20 m cells only motorway/primary/secondary will remove whole cells; do not
   mask the protective belt (it bans buildings, not crops).
5. Rivers/canals: OSM waterway=river/canal lines with `width` if tagged; water polygons already masked.
6. Protected areas, from the EPA CC0 registry file: strogi rezervat (kat Ia) and posebni rezervat = hard mask
   (Član 21, 23). Durmitor zone I + II reserves and other NP zone I would be hard mask too, but we have no
   vector for them (see 4).

Popup label only (cell stays, text says what applies):
- Nacionalni park (5): "U nacionalnom parku sadnja je moguća samo u zoni održivog korišćenja i uz saglasnost
  JP Nacionalni parkovi; zone ne vidimo." Plus, by Član 16, forest and natural meadows inside NPs could be
  masked (owner decision).
- Park prirode, spomenik prirode, predio izuzetnih odlika (registry), 32 Emerald sites, 53 potential protected
  areas (WIS): label only; no farming ban in law.
- Zaštitni pojas puta, morsko dobro (6 m strip is below our 20 m cell; beaches already masked), flood zones
  (already used), drinking-water protection zones (WIS 146 polygons; rules not researched).
- Building land / town: no hard mask until a real "građevinsko područje" layer is obtained; at most a label
  from WIS "Gradovi i urbanizovana područja".

Ranking of sources for building land, best first: (1) eMapa PPCG 2040 `ppcg_namjena` "Građevinsko područje
naselja" (national, official origin, needs TELETEH's OK and a session); (2) eMapa PUP layers (partial
coverage, login); (3) official Registar / Ministry geoportal (law says free, but unreachable today); (4) WIS
`namjena_povrsine_v` (coarse); (5) WIS settlements / GHSL SMOD (not building land; labels only).

## 4. Open problems, risks, not found

- No vector of NP protection zones; digitising them from PDF maps would be our own drawing (accuracy risk).
- Registar planskih dokumenata URL not found; planovi.gov.me and the old gisplanovi host do not resolve;
  mjucloud.gov.me does not accept connections from here (may be a network/geo block, not tested from another
  network).
- skupstina.me and mans.co.me PDFs return HTML to curl; the PPCG 2040 decision and the 2025 maritime bill
  (zakoni.skupstina.me .../757/3923-...) were not read. A new Zakon o morskom dobru may be in procedure (U).
- Zakon o nacionalnim parkovima: only the 2014 text with 39/16 was read; later amendments not checked.
- Biogradska gora management plan downloaded (`pu_biograd.pdf`, 4.4 MB) but not read; Skadar PPPN 2001 not read.
- WIS: large GetFeature responses are cut mid-file (settlements, land_use); page with `count`/`startIndex`.
  Layer origin and dates are not documented in GetCapabilities. Licence beyond "Fees NONE / AccessConstraints
  NONE" not read (data.gov.me record "https-wis-gov-me" said CC0 in a search summary, S).
- Conflicting NP outlines between EPA and WIS (Durmitor 325 vs 433 km²).
- WDPA terms and a direct download not verified (API token needed).
- GHSL SMOD licence not read.
- Building-land plans will change: new PUPs are due about January 2027 (ZUP Član 141).
- Drinking-water protection zone rules for farming not researched (likely relevant: fertiliser/pesticide limits).

## 5. Questions only the owner can answer

1. May we ask TELETEH (eMapa) for an export, or use the session downloader, for `ppcg_namjena` (PPCG 2040
   "Građevinsko područje naselja") and the PUP namjena layers? Their PUP layers need a login, so the
   2026-12-03 permission ("all publicly available information") may not cover them.
2. National parks: (a) label only, (b) hard-mask forest and natural meadow cells inside NPs (Zakon o NP Član 16
   items 1 and 18), or (c) hard-mask whole NPs except existing farmland? Recommendation: (b).
3. Should we digitise NP zone maps from the PDFs (Durmitor, Lovćen, Prokletije) as our own approximate layer,
   clearly marked, or wait for official data (write to JP Nacionalni parkovi / Ministry)?
4. Monastery and church grounds: mask (public/religious land) or keep (many monastery estates farm)?
5. Write to the Ministry (MPUDI) for the Registar / Geoportal URL and the PPCG 2040 GIS, and to JP Morsko dobro
   for the boundary line? These are the only official routes left.
