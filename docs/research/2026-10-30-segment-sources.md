# Next segments: free data and methods (research notes)

Date: 2026-10-30. For brainstorming with Vasilije. Read-only research: nothing downloaded, nothing installed. Only pages I opened are cited; "snippet" means I only saw a search-result summary and did not open the paper.

**How I checked.** Earth Engine (GEE) catalog pages were opened one by one at developers.google.com/earth-engine/datasets/catalog/. Licence texts are quoted from those pages or from the data owner's page. PDFs (Monstat, Geofabrik spec) I converted to text locally and read. Where two sources disagree I say so.

**Standing assumptions about what we already have:** 20 m grid (EPSG:32634), Copernicus DEM, ESA WorldCover (`ESA/WorldCover/v200`, 10 m, 2021, CC-BY-4.0, https://developers.google.com/earth-engine/datasets/catalog/ESA_WorldCover_v200), Sentinel-2, ERA5-Land, OSM extract, a GEE project.

---

## 1. Solar potential (country map, not roof-level)

**(a) Question answered.** "Is this area of Montenegro good, medium or poor for solar, and why?" Click on the map gives a number (kWh per kWp per year, or irradiation) plus a one-line reason. An area finder lists the best places inside a municipality.

**(b) Candidate sources**

| Source | Exact name / ID | Licence | Resolution | Access | Known limitation |
|---|---|---|---|---|---|
| Global Solar Atlas v2.6 (Solargis for World Bank/ESMAP) | GEE community assets, prefix `projects/earthengine-legacy/assets/projects/sat-io/open-datasets/global_solar_atlas/` + `pvout_LTAy_AvgDailyTotals`, `ghi_LTAy_AvgDailyTotals`, `gti_...`, `opta_...` (optimum tilt) | CC BY 4.0 per World Bank catalog and GEE community page. **But** Solargis's own "free maps and GIS data" page says CC BY-SA 4.0 (ShareAlike). Must be settled before we ship. | 30 arc-sec (about 1 km) in GEE; GHI/DIF/GTI/DNI also 9 arc-sec (about 250 m) as GeoTIFF; PVOUT 30 arc-sec | Free. GEE ids above (https://gee-community-catalog.org/projects/gsa/). 250 m GeoTIFF by region from World Bank catalog dataset 0038640 (https://datacatalog.worldbank.org/search/dataset/0038640). Global coverage, so Montenegro is inside. | Long-term averages only. Version v2.6 dated July 2021. I could not verify how well it handles shading in deep valleys. |
| PVGIS 5.3 (EC JRC) | API `https://re.jrc.ec.europa.eu/api/v5_3/<tool>` (PVcalc, MRcalc, seriescalc, printhorizon) | "free for public use if the source is acknowledged", credit "PVGIS © European Communities, 2001-2026". Commercial use not stated explicitly; JRC says nothing either way on the pages I opened. Ask JRC if we ever charge. (https://joint-research-centre.ec.europa.eu/photovoltaic-geographical-information-system-pvgis/pvgis-data-download_en) | SARAH3 satellite database 0.05 deg (about 5 km), 2005-2023, covers Europe. ERA5 option 0.25 deg. (user manual: https://joint-research-centre.ec.europa.eu/photovoltaic-geographical-information-system-pvgis/getting-started-pvgis/pvgis-user-manual_en) | Free API, GET only, 30 calls/second per IP, no browser (AJAX/CORS) calls allowed, so call from our server or precompute (https://joint-research-centre.ec.europa.eu/photovoltaic-geographical-information-system-pvgis/getting-started-pvgis/api-non-interactive-service_en) | Coarse grid. Good as a cross-check or for a per-point yield, weaker as a country raster. |
| ERA5-Land monthly | GEE `ECMWF/ERA5_LAND/MONTHLY_AGGR`, band `surface_solar_radiation_downwards_sum` (J/m2, divide by seconds) | Copernicus C3S licence, acknowledgement text required | 11,132 m | Free in GEE, 1950 to about 3 months ago. We already use ERA5-Land. | Very coarse. A reanalysis, not satellite-derived irradiance, so it smooths mountains. |
| CAMS Radiation Service | Atmosphere Data Store dataset `cams-solar-radiation-timeseries` (GHI, BHI, DHI, BNI) | CC-BY | Point time series, not a raster | Free via https://ads.atmosphere.copernicus.eu/datasets/cams-solar-radiation-timeseries (the page shows login/register links; I did not confirm registration is required) | Per-point only, so useful to validate a few places, not to map the country. |

Supporting layers: Copernicus DEM, `COPERNICUS/DEM/GLO30`, 30 m, a surface model (includes trees and buildings); the catalog marks this id deprecated and superseded by `COPERNICUS/DEM/GLO30_2024_1` (https://developers.google.com/earth-engine/datasets/catalog/COPERNICUS_DEM_GLO30). Albedo: `MODIS/061/MCD43A3`, 500 m, daily, "no restrictions on subsequent use, sale, or redistribution" (https://developers.google.com/earth-engine/datasets/catalog/MODIS_061_MCD43A3). My judgement: albedo matters little for fixed panels and is optional.

**(c) Simplest honest method.** Take long-term PVOUT (Global Solar Atlas, optionally cross-checked with PVGIS at a few points). Resample onto the 20 m grid. Class it into dobra / srednja / slaba. Then penalise or exclude cells by slope and aspect from the DEM (steep, north-facing) and exclude water, forest, built-up and cropland from WorldCover. The reason text is built from those same parts ("visoko zračenje, blag južni nagib"). The thresholds are a choice, not a fact, so decide them with Vasilije.
**What it cannot see:** roofs, shading from neighbouring buildings and trees, snow and soiling, grid connection, land ownership, protected areas, local mountain horizon finer than the data, and real yield (it is a long-term average).

**(d) Effort: medium.** Class map plus click value from a ready raster is small. Slope/aspect filter and reason text is small to medium. Area finder (ranking and listing zones) is medium. The licence decision is the unknown.

**(e) Questions for Vasilije**
1. Who is the user: a household, an investor, a municipality? That decides whether we show kWh numbers or only the three classes.
2. Should the classes be relative to Montenegro (best third = dobra) or absolute against a yield threshold?
3. Should solar areas that overlap good farmland (our crop-suitability map) be flagged as a conflict, or kept separate?

---

## 2. Water-quality monitoring from satellites (indicators inside the farmer part)

**(a) Question answered.** "Is this lake or reservoir greener or more turbid than its own usual state, and is it shrinking?" Indicators only, not a drinking-water or safety statement.

**(b) Candidate sources**

| Source | Exact name / ID | Licence | Resolution | Access | Known limitation |
|---|---|---|---|---|---|
| Sentinel-2 L2A | GEE `COPERNICUS/S2_SR_HARMONIZED`; cloud probability `COPERNICUS/S2_CLOUD_PROBABILITY`; scene class band SCL (water = 6, clouds 8/9, cirrus 10, shadow 3) | Copernicus Sentinel Data Terms and Conditions (I did not read the terms themselves) | 10 m (B2-B4, B8), 20 m (B5-B7, B8A, B11-B12); revisit 5 days; from 2017-03-28 (2017-2018 L2 not yet global) | Free in GEE (https://developers.google.com/earth-engine/datasets/catalog/COPERNICUS_S2_SR_HARMONIZED) | Land-tuned atmospheric correction; clouds; mixed land/water pixels. |
| JRC Global Surface Water v1.4 | GEE `JRC/GSW1_4/GlobalSurfaceWater` (bands occurrence, seasonality, recurrence, transition, max_extent) | Copernicus programme: "free of charge without restriction of use", acknowledge ("Source: EC JRC/Google"); cite Pekel et al. 2016, Nature 540 | 30 m, Landsat, 1984-2021 | Free in GEE (https://developers.google.com/earth-engine/datasets/catalog/JRC_GSW1_4_GlobalSurfaceWater) | History ends 2021, so use it as the baseline of where water normally is, not for current state. |
| Copernicus Land: Lake Water Quality v2 | CLMS `lwq-nrt_global_100m_10daily_v2` (also a 300 m OLCI version) | CC BY 4.0 per Digital Earth Africa's spec page; the CLMS page itself only points to the CLMS data policy. Check before use. | 100 m, 10-daily, from 2024-09; chlorophyll-a, turbidity, total suspended matter, trophic state index, cyanobacteria probability, quality flag | Free via Copernicus Data Space (CDSE OData/S3, account needed) and the CLMS viewer (https://land.copernicus.eu/en/products/water-bodies/lake-water-quality-v2-0-100m; spec: https://docs.digitalearthafrica.org/en/latest/data_specs/CGLM_Lake_Water_Quality_specs.html). I did not find it in GEE. | Targets large lakes (typically over 50 ha). **I could not confirm that Skadar, Plav, Slano or the reservoirs are included**; the page lists no lakes and gives coverage as "Europe and Africa". Test with one download. |
| Sentinel-3 OLCI | GEE `COPERNICUS/S3/OLCI` | Copernicus terms | 300 m, about 2-day revisit, from 2016-10 | Free in GEE (https://developers.google.com/earth-engine/datasets/catalog/COPERNICUS_S3_OLCI) | The GEE asset is top-of-atmosphere radiance (level 1), not a water product, so we would have to do atmospheric correction ourselves. Not recommended when the CLMS product exists. |
| Sentinel-1 radar (for water extent through cloud) | GEE `COPERNICUS/S1_GRD` | Copernicus terms | 10 m, 6-day revisit | Free in GEE | Extent only, no colour or chlorophyll. Wind roughening water can confuse it (general knowledge, not checked against a source). |
| Montenegrin in-situ data | IHMS "Godisnji izvjestaj o kvalitetu voda u Crnoj Gori u 2023. godini" (PDF) | CC BY (data.gov.me) | 9 Skadar stations used in a paper (WQI 2011-2018) | https://data.gov.me/en/dataset/godisnji-izvjestaj-o-kvalitetu-voda-u-crnoj-gori-u-2023-godini ; paper https://www.eurogeojournal.eu/index.php/egj/article/download/376/320/1074 (Eur. J. Geography 14(2), 2023) | PDF reports, not a machine API, and few stations. I found no EPA/IHMS live feed. Enough to sanity-check, not to calibrate. |

**(c) Simplest honest method.** Water mask: SCL = 6 plus JRC occurrence as the "normal water" outline. For each lake or reservoir over about 50 ha, compute NDCI = (B5 - B4)/(B5 + B4) (Sentinel Hub page: meant for "turbid productive waters", https://custom-scripts.sentinel-hub.com/sentinel-2/ndci/) and a red-band turbidity proxy (I did not find a single vetted formula, so decide with a specialist), then show it **against that lake's own history** (greener than usual / normal / clearer), with the number of clear observations behind it. Water extent change from JRC baseline versus recent S2. NDWI = (B3 - B8)/(B3 + B8) is only a helper; it "can overestimate water bodies" near built-up land (https://custom-scripts.sentinel-hub.com/sentinel-2/ndwi/).
**What it cannot see:** nitrates, pesticides, bacteria, metals, oxygen, anything below the surface. Small and narrow water: Ansper and Alikas (Remote Sensing 2019, 11(1), 64) report that atmospheric correction "is sensitive to surrounding land and often fails" on narrow or small lakes (https://api.crossref.org/works/10.3390%2FRS11010064, abstract read there). Search snippets (not opened) say the same for small water bodies under 0.1 km2 and for rivers. Clouds: S2 is every 5 days at best, fewer in winter and in mountains, so some weeks have no reading and the app must say so.

**(d) Effort: medium** if we use the CLMS lake product and only add water extent; **large** if we process chlorophyll and turbidity ourselves. Small rivers: not recommended, show extent only.

**(e) Questions for Vasilije**
1. Which water matters to farmers: irrigation reservoirs, Skadar, rivers? That decides whether the CLMS 50-ha limit is acceptable.
2. Is "compared to this lake's own normal" a good enough message, since we cannot give laboratory numbers?
3. Do you know anyone at IHMS or EPA we can ask for station data, and how cautiously should the warning text be worded?

---

## 3. Business location (vector part)

**(a) Question answered.** "Where in this town is there demand for a cafe, restaurant, pharmacy, market, delivery base or school, and how crowded is it already?" Score = demand minus competition, for entrepreneurs and managers.

**(b) Candidate sources**

| Source | Exact name / ID | Licence | Resolution | Access | Known limitation |
|---|---|---|---|---|---|
| OSM extract, Geofabrik | `montenegro-latest-free.shp.zip` (67 MB), `.gpkg.zip` (69 MB), `.osm.pbf` (33.1 MB); data up to 2026-10-28 when I looked. Layers include pois, roads, places, landuse, buildings (layer list: pydriosm docs, snippet). POI classes in the layered spec (v0.7): restaurant, fast_food, cafe, pharmacy, supermarket, bakery, convenience, market_place, school | ODbL 1.0 (https://download.geofabrik.de/europe/montenegro.html). A third-party page says attribution plus share-alike for derived databases. **Have a legal read before we publish a derived POI layer.** | Vector points/polygons | Free download (we already have it). Class names read from https://www.geofabrik.de/data/geofabrik-osm-gis-standard-0.7.pdf | Completeness unknown. See below. |
| WorldPop | GEE `WorldPop/GP/100m/pop` (92.77 m, 2000-2021, CC BY 4.0); the catalog marks it deprecated and superseded by `WorldPop/GP/100m/R2025A/v1/pop` | CC BY 4.0, attribution required | about 100 m | Free in GEE (https://developers.google.com/earth-engine/datasets/catalog/WorldPop_GP_100m_pop). Methods: https://www.worldpop.org/methods/populations/ | Modelled by spreading census totals. WorldPop says it "doesn't replace a full census". |
| GHSL population | GEE `JRC/GHSL/P2023A/GHS_POP`, band `population_count` | "Reuse is authorised, provided the source is acknowledged" | 100 m, 1975-2020 every 5 years, plus 2025 and 2030 projections | Free in GEE (https://developers.google.com/earth-engine/datasets/catalog/JRC_GHSL_P2023A_GHS_POP) | Also modelled (census spread by built-up area). |
| Monstat Census 2023 | Release 134/2024, 15 Oct 2024: 623,633 residents on 31 Oct 2023, by municipality (checked in the PDF) | Not verified | Municipality level in the release I read | https://monstat.org/uploads/files/popis%202021/saopstenja/SAOPSTENJE_Popis%20stanovnistva%202023%20III_cg.pdf ; municipal tables also on data.gov.me (search result, not opened) | Media reported a preliminary 633,158; use the official final 623,633. I did not confirm settlement-level tables or their licence. |
| Road network | Geofabrik `roads` layer (fclass primary, residential, ...) | ODbL | Vector | Same download | The free shapefile is not a routable network (Geofabrik sells a "routable" variant, snippet). For drive time we would build a router from the `.pbf`. |

**OSM completeness in Montenegro (honest status).** I found **no study** measuring POI completeness for Montenegro. Closest: a 2024 EuroCarto abstract on Slovenia and Bosnia-Herzegovina (buildings and roads, not POIs): urban about 92.6 %, rural about 76.2 % (snippet; https://ica-abs.copernicus.org/articles/7/182/2024/ica-abs-7-182-2024.pdf). Informal OSM notes mention outdated imports from 2016-2017 (snippet). A live Overpass query on 2026-10-30 returned these OSM counts for all of Montenegro: amenity=pharmacy 191, cafe 797, restaurant 1,205, school 181. That shows the data exists; it does **not** show these lists are complete or current, because I had no reference list to compare against.

**(c) Simplest honest method.** Per cell (100 m is enough for towns), demand = population within a service radius (for example walking distance for a cafe, a longer one for a pharmacy); competition = number of same-type POIs within the same radius; score = demand divided by (1 + competitors), shown as a map and ranked list. Radii are assumptions, not data, so make them visible and adjustable. For delivery base use straight-line or road-network distance to many homes.
**What it cannot see:** foot traffic, passing tourists and summer seasonality (the census counts residents; the coast fills in summer and we have no free visitor data), rents, purchasing power, permits and zoning, who owns the premises, businesses that closed or are not mapped, price or quality of competitors.

**(d) Effort: medium.** Data are already local. Scoring and the type/radius controls are medium. Real drive-time routing is the one **large** item; skip it in the first version.

**(e) Questions for Vasilije**
1. Who exactly is the user, a small entrepreneur choosing a street or a manager choosing among towns? That sets the map scale.
2. Should the user be able to change radius and weights, or do we fix honest defaults and explain them?
3. How much do we trust tourism-driven places (Budva, Kotor, Herceg Novi)? Warn only, or leave them out in the first version?
4. Is ODbL share-alike acceptable for any POI layer we derive, or should we only show results and not publish the data?

---

## Unverified items (left open on purpose)

- Whether CLMS Lake Water Quality includes Montenegrin lakes (test one download).
- Whether Global Solar Atlas data is CC BY or CC BY-SA in practice, and whether PVGIS allows commercial use (ask JRC).
- Terrain-shading quality of Global Solar Atlas in narrow valleys.
- Monstat data licence and the existence of settlement-level census tables.
- OSM POI completeness in Montenegro.
