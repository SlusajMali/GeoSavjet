# eMapa (emapa.me) recon, 2026-12-04

Scope: Phase 0 recon for GeoSavjet. Site owner TELETEH DOO gave written permission (2026-12-03) to use public info via scraping or HTTP analysis.
Raw captures (outside repo): `C:\geosavjet-data\raw\emapa-recon` (llms.txt, index.html, JS chunks in `js/`, `cap2.json` = one browser load, geoportal pages).

## Method and limits (read first)

- Static analysis of the 57 Next.js/Turbopack chunks served by emapa.me, plus plain GETs of public pages (llms.txt, /cjenovnik, /uslovi, geoportal.co.me).
- Live `/api/*` calls were NOT possible headless. Every `/api/*` request from curl or headless Chrome (even with a normal user agent) gets Cloudflare `403` with `cf-mitigated: challenge`; the page then waits for an interactive Cloudflare Turnstile that headless cannot solve. One early headed load (before the owner's "headless only" instruction) got through and gave the session facts marked (observed) below. No further headed runs were made.
- Owner queries used: 0 of 3 allowed. Parcel-click, bbox and owner response bodies were therefore never seen; shapes below come from client code and are marked (code).
- Terms and llms.txt state that `/api/` data is not for bulk download and that bypassing limits or the security check is forbidden. The written permission from TELETEH covers our use; keep it on file. A scraper in our app would still have to pass the Turnstile gate, which is not possible server-side or headless.

## llms.txt (summary)

Pages are citable. `/api/` data (parcels, buildings, vector tiles, plans, UTU, addresses, statistics) is "not for bulk download, training, redistribution or re-hosting"; cadastre lookups and owner search "only for people in a browser"; derived datasets carry processing marks that identify copies; contact teleteh@outlook.com for licensing. Terms: https://emapa.me/uslovi.

## 1. Parcel and building layers

| Item | Value |
|---|---|
| Format | Mapbox Vector Tiles (protobuf), MapLibre source `type: vector` (code) |
| URL template | `https://emapa.me/api/tiles/{set}/{z}/{x}/{y}.pbf` |
| Set names | from `GET /api/tiles/manifest` (observed): `{"parcele":"parcele-20261120-205554","objekti":"objekti-20261120-205554"}`; names must match `^(parcele\|objekti)-\d{8}-\d{6}$` |
| Source layers | `parcele`, `objekti` |
| Zoom | minzoom 13, maxzoom 16 (overzoomed above); bounds `[18.3, 41.7, 20.5, 43.7]` (code) |
| CRS | standard web-mercator XYZ tiles (EPSG:3857 grid) |
| Data date | `GET /api/vector/updated` (observed): `{"parcele":"2026-11-20","objekti":"2026-11-20"}`; source label "UZN" |
| Attributes (code, label map) | `gml_id`, `Katastarski_srez`, `Katastarska_opština`, `Opština`, `Broj_parcele`, `Površina`, `Zgrada` (building number) |
| Not in tile | land use / culture, building type: none seen in labels. May come from the eKatastar lookup (see 3) |
| 403 handling | on a 403 for `/api/tiles/(parcele\|objekti)-` the client re-runs the Turnstile check and refreshes tile URLs |

Other layers seen: `/api/vector/{layer}?bbox=` (GeoJSON, layers incl. `streets`, `addresses`, beaches), orthophoto `/api/tiles/ortofoto2025/{z}/{x}/{y}.webp` (max z20) and `/api/tiles/ortofoto-uav/...webp` (z14-22), Copernicus forest tiles `/api/tiles/{id}-2024/{z}/{x}/{y}.png`, WMS proxy `/api/wms?...&BBOX={bbox-epsg-3857}`, PPCG `/api/ppcg/at-point?lng=&lat=`, PUP `/api/pup/*`, `/api/eco/parcel`, `/api/fires`.

## 2. Parcel by click and by bbox

- Click (code): `GET /api/parcele/at?layer={parcele|objekti}&lng={7 decimals}&lat={7 decimals}[&gid={digits}]`, same-origin, `credentials: same-origin`. Response read as GeoJSON `FeatureCollection`, first feature used; properties are the label set above. Coordinates are WGS84 lng/lat.
- Bbox (code): `GET /api/vector/{layer}?bbox=minx,miny,maxx,maxy`, **EPSG:3857 metres**, GeoJSON, features have `id` and `geometry`. The client splits large areas into tiles of about 4000 m; `413` means area too large, `401/403` means auth/challenge needed. Observed live URLs only for `streets` and `addresses` (e.g. 420 m x 366 m box); `parcele`/`objekti` bbox GeoJSON was not seen in client code (parcels use .pbf tiles).
- Alternative for bulk: .pbf tiles z13-16 around the target (needs the Turnstile cookies).

## 3. Owner (detailed cadastre) query

- Request (code): `GET /api/ekatastar?opstina={Opština}&ko={Katastarska_opština}&parcela={Broj_parcele}[&refresh=1]`, `cache: no-store`, retried on network failure. Inputs come from the tile properties.
- Response (code, field names only; not observed): `quotaExceeded`, `limit`, `used`, `resetAt` (ms epoch), `tier` (`anon` default), `unavailable`, `cachedAt`, `stale`; `parcel {ko, broj, opstina, brojLista, register ("KZ" shown as PL, else LN), area}`; `objekti[] {buildingid, nss, spratnost, datumpromeneS, regdateS, ...}`; `tereti[]` (encumbrances); owners with `imePrezime`, `adresa`, `adresaDrzava`, `udeo` (share), `vrstaPrava` (type of right). Owner type field (natural/legal person) was not identified. Sample (all personal data redacted, shape inferred): `{"parcel":{"ko":"REDACTED","broj":"REDACTED","brojLista":"REDACTED","register":"LN"},"owners":[{"imePrezime":"REDACTED","adresa":"REDACTED","udeo":"1/1","vrstaPrava":"REDACTED"}]}`. The array key holding owners is unconfirmed.
- Auth/gating (observed + code): Cloudflare challenge cookie `cf_clearance`; Turnstile solved via `POST /api/turnstile/verify` body `{"token":"<turnstile token>"}` -> `{"ok":true}`; then cookies `ek_human=<epoch>.<uuid>.<sig>` and `emapa_anon=<uuid>.<sig>` (signed anonymous id) plus tracking cookie `emapa_rep`. `GET /api/turnstile/verify` returns `{"needed":true}` when a check is due. HTTP `428` also triggers the check. Cookie lifetimes were not read (not seen in captured headers).
- Attribution: the parcel panel links to https://eparcela.me and the real eKatastar (UZN).

## 4. Daily limit

- Terms (observed, /uslovi): detailed cadastre queries (ownership, encumbrances) are limited to **25/day without an account, 50/day with a free account**; pricing page says paid packs are currently not offered. Note `GET /api/auth/me` (observed) returned `{"user":null,"limits":{"anon":20,"free":40}}`, which disagrees with the terms; the difference is unexplained (possibly a different counter).
- Error (code): JSON `{quotaExceeded:true, limit, used, resetAt, tier}` from `/api/ekatastar`; also response header `x-emapa-notice: blocked|budget`. Counter status: `GET /api/quota/status` (polled every 60 s, credentials included).
- Not determined: what exactly counts (a cache hit vs fresh, `refresh=1`), whether keyed per cookie, IP, or both, and the reset time (likely rolling `resetAt`, not confirmed). Terms forbid bypassing the limit.

## 5. "Podijeli link"

`https://emapa.me/?s=<base64url(no padding)("19269|<lat*1e6>|<lng*1e6>|<zoom>[|<id>]")>`. `19269` is a fixed magic number, zoom defaults 18, `<id>` = `Broj_parcele` for a parcel (`Zgrada` for a building). Decode: base64url, split on `|`. Example without id for ~43.06 N, 19.78 E: `https://emapa.me/?s=MTkyNjl8NDMwNjAwMDB8MTk3ODAwMDB8MTg` (loads, then rewrites URL to `/`). Whether the id alone selects the parcel was not tested (it needs KO/municipality, which the id lacks, so likely only the location selects it).

## 6. CORS and headers

Not testable live (no `/api/*` access outside a solved browser session). Evidence: all client calls are same-origin with `credentials: same-origin/include`, protected by Cloudflare managed challenge (`cf-mitigated: challenge`) and cookies bound to the emapa.me origin. No `access-control-allow-origin` header was present on any captured `/api/*` response (observed: auth/me, vector/updated, tiles/manifest, turnstile/verify, pup/status). A cross-origin browser call would therefore fail, and could not carry the cookies anyway. Verdict: not callable from our origin; a server-side proxy cannot pass the Turnstile gate either.

## 7. Buildings

Source label "UZN" (Uprava za nekretnine), layer `objekti` "Konture zgrada", data dated 2026-11-20. Building count around Zaton (about 43.06 N, 19.78 E, 1 km box) NOT measured (needs tile access). Cheaper independent count: OSM via Overpass.

## 8. geoportal.co.me

- `https://geoportal.co.me` (bare host) works: 200, IIS 8.5, static portal "Geoportal CG" (Uprava za nekretnine). `www.` does not connect.
- `/Geoportal01/` and `/Geoportal02` redirect (307) to `https://webmap.uzn.me/geoportal01/` and `/geoportal02/`: Intergraph GeoMedia SDI Portal (client classes WMSLayer, WFSLayer). Page links to an ERDAS APOLLO WMS catalog `http://10.10.206.210/erdas-apollo/content/catalog/services/wms` (private IP, unreachable) and a GeoNetwork metadata catalogue at `http://geoportal.co.me:8443/mne/srv/mne/catalog.search` (no connection).
- `GetCapabilities` guesses returned 404: `geoportal.co.me/geoserver/ows`, `webmap.uzn.me/erdas-apollo/content/catalog/services/wms`. No public cadastre WMS/WFS endpoint or terms found. Inspire portal link is on the page. Next step: ask UZN for the public WMS/WFS URL and terms.

## Not found / uncertain

- Parcel-at, owner, quota and bbox response bodies (never observed; shapes from code).
- Whether owner key is `owners` or other; owner type field; share semantics; `Površina` unit (probably m2).
- Land-use/culture attribute and building type (not in tile labels).
- Quota counting rules, scope (cookie/IP), reset time, cookie lifetimes; the 25 vs 20 mismatch.
- CORS preflight behaviour (no live access).
- Building count near Zaton.
- Steps that need a visible browser to solve Turnstile were skipped per the headless-only rule.
