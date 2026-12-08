# High-resolution free imagery for parcel view (research, 2026-11-26)

Need: sub-metre imagery at z17-18 over Montenegro, MapLibre raster source, free, public, non-commercial student site, no key in the frontend. Current source EOX Sentinel-2 cloudless is 10 m, tiles to z13.

## Verdict

- Primary, technically best but legally grey: Esri World Imagery as anonymous XYZ. Sharp (0.3-0.5 m measured), no key, CORS open. But Esri terms say use without Esri software needs an ArcGIS subscription (quotes below). Not "legally safe" in the strict sense.
- Primary, legally clean but needs a key: MapTiler Satellite on the free plan with a public key locked to our domain. MapTiler forbids proxying without a paid agreement, so "key behind a server proxy" cannot be met. Needs an owner exception to "no keys in frontend" (domain-locked public key, not a secret).
- Fallback, always safe: keep EOX Sentinel-2 cloudless (no key), and say honestly the satellite layer is 10 m.
- Montenegro 2025 orthophoto (ortofoto2025.gov.me): publicly viewable, but no documented tile/WMS endpoint or licence found. Unverified. Ask Uprava za nekretnine / Ministry in writing; a granted WMTS plus permission would become the best primary (local, 2025).

Recommended: primary = Esri World Imagery if the owner accepts the terms risk (school, non-commercial, attribution shown, no caching or proxying), otherwise MapTiler with a domain-locked key. Fallback = EOX in both cases.

## Per source

### Esri World Imagery (services.arcgisonline.com)
- Resolution over Montenegro, measured with the service citation layer (layer 4): Podgorica/Zeta 0.5 m (2020-02), Boka/Tivat area 0.31 m (2020-02), north Montenegro 0.31-0.34 m (Vantor Vivid, 2025-08). Service text: "1m resolution imagery across the rest of the world", 0.3 m select metro areas. Vintage varies per area.
- Max zoom: LODs to level 23. Tested real imagery at z18 and z19 over Podgorica: HTTP 200, JPEG, Access-Control-Allow-Origin: *, Cache-Control max-age=86400. Use maxzoom 19 and let MapLibre overscale.
- Key: none for the raw tile URL. Keyed alternative: ArcGIS Location Platform, "2,000,000 Tiles free then $0.15 per 1,000" (https://developers.arcgis.com/pricing); keys can be referrer-restricted (https://developers.arcgis.com/documentation/security-and-authentication/api-key-authentication/). Compliant, but puts a key in the frontend.
- Terms, official summary (https://www.esri.com/content/dam/arcgisonline/docs/tou_summary.pdf, updated 2025-04-21): "Provide attribution to Esri and its data providers." and "Use with Esri software and comply with its terms of use. If you do not have Esri software, you must purchase an ArcGIS Online subscription." and "YOU MAY NOT ... Systematically harvest basemap tiles ... Redistribute basemap tiles ... Download, redistribute or self-host any content hosted by Esri." Item licence: "This work is licensed under the Esri Master License Agreement." (https://www.arcgis.com/home/item.html?id=10df2279f9684e4a9f6a7f08febac2a9). No non-commercial or educational exemption found.
- Attribution text: "Source: Esri, Vantor, Earthstar Geographics, and the GIS User Community" (service copyrightText). Esri: "You are required to include attribution in all applications that use Esri technology" (https://developers.arcgis.com/maplibre-gl-js/terms-of-use/).
- Rate limits: none published for the anonymous endpoint. Do not proxy or cache tiles ourselves (counts as redistribution).
- MapLibre: yes, XYZ, order z/y/x, tileSize 256.

### Esri Wayback
- Archive of past World Imagery versions (livingatlas.arcgis.com/wayback), same Esri terms; adds only older dates. Not separately licensed for free anonymous use. Skip. Not verified further.

### Google / Bing
- Not fetched; from general knowledge: Google Map Tiles API needs a key and billing and restricts display to Google-approved use; Bing Maps for Enterprise needs a key and free accounts are being retired. Excluded. Re-verify only if the owner insists.

### Mapbox Satellite
- Key: yes, public pk. token, URL-restrictable. Free: 50,000 free GL JS map loads per month (https://docs.mapbox.com/accounts/guides/pricing/).
- Attribution: Mapbox logo and text, plus "© Maxar" link for Satellite (https://docs.mapbox.com/help/dive-deeper/attribution/).
- Terms: https://www.mapbox.com/legal/tos. Proxy rule not found. Whether Mapbox raster tiles may be used in MapLibre (non-Mapbox SDK) not verified. Resolution over Montenegro not measured. Third choice.

### MapTiler Satellite (api.maptiler.com)
- Key: mandatory; anonymous request returned HTTP 403 (tested). Free plan, no card: "Suitable for testing, PoC, prototyping, personal, or non-commercial use" and "MapTiler logo on the map" (https://www.maptiler.com/cloud/pricing/).
- Terms (https://www.maptiler.com/terms/cloud/): "Usage of the Free Plan is limited to non-commercial use and research & development for commercial products applications." "MapTiler attribution is required to be shown on screen while the map is displayed". Proxy: "Unless otherwise agreed in writing with MapTiler, individual end-users must generate direct requests directly to MapTiler infrastructure ... via https://api.maptiler.com/". Caching: "Results of requests can be stored in a temporary personal cache (browser cache, mobile app cache, etc.) for use by a single end-user only."
- Resolution over Montenegro: not measured, test before committing. Free monthly request cap: not read from the page, check "Usage limits" there.
- Attribution: MapTiler logo plus "© MapTiler © OpenStreetMap contributors" (https://docs.maptiler.com/guides/map-design/attribution/add-attribution/).
- MapLibre: yes, raster XYZ or style JSON with ?key=.

### Stadia / Stamen
- Not fetched. Stadia has a satellite style under a keyed free tier for non-commercial use; redundant with MapTiler. Stamen styles are not satellite.

### Montenegro orthophoto
- geoportal.co.me (Uprava za nekretnine) loads, no WMS/WMTS endpoint found (/geoserver/ows returned 404). Old Eurogeographics text (2016): "Anyone can view data online using the free web application and viewer, a user account is required to access data, which cannot be used for official purposes, over web services." (https://eurogeographics.org/?p=2267). Outdated, suggests web services need an account.
- 2025 orthophoto: public viewer https://ortofoto2025.gov.me/ (news 2025-11-18: https://turizamnekretnine.me/nekretnine/en/ortophoto-imagery-montenegro). Resolution, tile endpoint and licence not found. My direct fetch of the site was blocked (TLS verification), so unverified.
- data.gov.me lists Uprava za nekretnine but I saw no orthophoto dataset with a licence.
- Action: ask Uprava za nekretnine / Ministarstvo prostornog planiranja, urbanizma i državne imovine for the WMTS URL and written permission for non-commercial use with attribution.

### Copernicus VHR / EOX
- EOX Sentinel-2 cloudless is 10 m; EOX offers nothing finer for free. Copernicus VHR mosaics (2-4 m) are for eligible users via Copernicus programmes, not an open public tile service. Not verified this session.

## Esri source snippet (if accepted)

    map.addSource('esri-imagery', {
      type: 'raster',
      tiles: ['https://services.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}'],
      tileSize: 256,
      maxzoom: 19,
      attribution: 'Source: Esri, Vantor, Earthstar Geographics, and the GIS User Community',
    });

## Next steps

1. Owner decides: accept the Esri terms risk (no key, sharpest), or MapTiler with a domain-locked key (compliant, key visible).
2. Email the Ministry/Uprava for the 2025 orthophoto WMTS and permission.
3. Keep EOX as fallback in all cases.