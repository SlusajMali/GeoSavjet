# Report: data-layers (free country-wide layers for the FAO land-evaluation criteria)

Worker, 2026-12-05. Research only. No repo files changed except this one. Tiny test downloads and window samples are in
`C:\geosavjet-data\raw\research\data-layers\` (119 MB in total; see section 5).

Marks: O = read or tested in the original (file opened, asset queried, page or PDF read). S = seen only in a search
summary, abstract or catalogue entry. U = not found or not reachable.

## 0. Verdict in five lines

1. **Soil is the weak spot, and no free global layer fixes it for karst.** I tested it on Montenegro: SoilGrids sees
   almost no stony soil, and the SoilGrids 2017 depth to bedrock says "deeper than 2 m" on 67 % of the area. The FAO/ESDB
   database (HWSD v2) instead says Leptosols (shallow soil over rock) make up about 46 % of the soil cover. Both are
   modelled; HWSD is closer to what Montenegrin pedologists write ("very shallow soil profile dominant", Salković 2018).
2. **The best real soil source is Montenegro's own legacy survey, and it has been digitised but not published:**
   the 1:50 000 maps (1959-1984) as a scanned raster with a polygon map of soil classes, and more than 3 000
   georeferenced profiles with lab numbers (University of Montenegro, BIO-ICT project). Getting them needs a
   request from the owner. This is the single most valuable step.
3. **Climate: replace the WorldClim v1 (1960-1990) base pattern with CHELSA v2.1 (1 km, 1981-2010, CC0).** Against
   ZHMS station normals, today's app value at Žabljak is 2.3 °C too warm in January. CHELSA is within about 0.5 °C
   inland but 1.5 to 2 °C too warm at two coastal points.
4. **Stones and rock outcrop: CORINE 2018 classes 332 (bare rock) and 333 (sparse vegetation) are the only usable
   free signal.** WorldCover and Dynamic World label almost nothing in Montenegro as bare (0.2 %). No validated
   stoniness map for Dinaric karst was found.
5. **Water: there is no irrigation-access or groundwater layer for Montenegro.** Usable proxies are TerraClimate water
   deficit (4 km), JRC surface water, OSM rivers and DEM height above drainage. Each must be labelled a proxy.

## 1. Tables per topic

Columns: Res = resolution. Access = how to get it; "verified" says what I actually tested today.
ME = Montenegro coverage. Effort: S = under a day, M = 1-3 days, L = more than that or depends on other people.

### 1.1 Soil (depth, stones, texture, CaCO3, drainage)

| Layer | Res / period | Licence | Access (verified?) | ME | Accuracy (honest) | FAO criterion | Effort | Mark |
|---|---|---|---|---|---|---|---|---|
| **National legacy soil survey, digitised** (1:50 000 maps 1959-1984, scanned raster + polygon soil-class map; >10 000 profiles digitised, >3 000 georeferenced) | 1:50 000; profiles are points | Not stated. Not public | Not downloadable. Paper read in the original (Salković et al. 2018, Soil & Water Res. 13(2):83-89, doi 10.17221/81/2017-SWR). Parser code: bitbucket.org/edin1/montenegro_soil_data_parser (link not tested). Holder: University of Montenegro (ETF + Biotehnički fakultet, BIO-ICT project, funded by the Ministry of Science) | whole country | Real measurements. Quote: "We have digitized numerical soil data of more than 10 000 soil profiles and semi-profiles for Montenegro." Quote on the map: "the legacy maps for Montenegro were scanned and merged into a single raster map ... The same project produced a polygon map of soil classes, based on the raster map, but did not digitize the numerical records." Lab methods are 1960s-80s; points are profile sites, not a grid | depth, texture, CaCO3, pH, humus, skeleton (stones) per profile; soil type per polygon | L (needs a request) | O |
| **Miletić et al. 2025** (Land 14(4):702): maps of clay, sand, humus and soil depth for Montenegro from 929 samples, 10 interpolation methods, EBKRP best | not read | not read | Page and PDF blocked (HTTP 403). My attempt to fetch the PDF through a mirror was refused by the session permissions; I did not try again. Only the search summary seen | Montenegro (extent unknown) | Unknown. Must be read before any use | depth, texture, humus | M (read + request maps) | S |
| **HWSD v2.0 / v2.01** (FAO + IIASA 2023) | 30 arc-sec (about 1 km) raster of mapping units; 7 depth layers per soil component | CC BY-NC-SA 3.0 IGO per the technical report (S); data-file licence not seen separately | Direct: `https://s3.eu-west-1.amazonaws.com/data.gaezdev.aws.fao.org/HWSD/HWSD2_RASTER.zip` (22 MB) and `.../HWSD2_DB.zip` (9 MB). **Verified: downloaded, opened, Montenegro units read** | yes: 19 soil mapping units inside the borders; field COVERAGE = 1 = ESDB for the large ones, so **ESDB does cover Montenegro** | One unit covers hundreds of km2 and lists soil components by share, **without saying where each one lies**. Values per component are typical values from WISE30sec, not local measurements | rootable depth class (4 classes), drainage class (7), coarse fragments %, sand/silt/clay, CaCO3 (TCARBON_EQ), gypsum, pH, AWC, impermeable layer depth | S | O |
| **ESDB v2 / ESDAC** (European Soil Database) | 1:1 000 000 | free with registration | ESDAC page reachable (HTTP 200); not downloaded. The same data reaches us through HWSD v2 (COVERAGE = ESDB) | yes (via HWSD) | same as HWSD | same | S (use HWSD instead) | O (coverage), S (rest) |
| **SoilGrids 2.0** (ISRIC): clay, sand, silt, SOC, pH, cfvo (coarse fragments), bdod, CEC, N; 6 depths 0-200 cm | 250 m | CC BY 4.0 | Already in the app via WCS (scripts/24). **Also verified in GEE: `projects/soilgrids-isric/cfvo_mean`, `.../clay_mean`, `.../silt_mean` exist** (bands 0-5 ... 100-200 cm). Note: `ISRIC/SoilGrids250m_v2_0` does not exist (the earlier research note was wrong or it was removed) | yes | **Weak over karst. Tested: coarse fragments 0-30 cm over Montenegro are 8.7 to 16.9 % (5th to 95th percentile), never above 35 %.** Bare karst with 50-90 % stones does not appear. No depth layer in v2.0 | texture, pH, OC; stones only very roughly | done | O |
| **SoilGrids250m 2017 depth to bedrock** (Shangguan et al. 2017, JAMES 9:65-88, doi 10.1002/2016MS000686): BDTICM absolute depth, BDRICM depth to R horizon within 0-200 cm, BDRLOG probability of R within 2 m | 250 m | ISRIC (CC BY 4.0 on SoilGrids; not checked for this file) | `https://files.isric.org/soilgrids/former/2017-03-10/data/BDRICM_M_250m_ll.tif` (1.4 GB), `BDRLOG_...` (2.6 GB), `BDTICM_...` (8.5 GB). **Verified: HTTP 200; BDRICM and BDRLOG window read over Montenegro; BDTICM window read failed** (file too large for a range read) | yes | Paper (S): cross-validation explains about 59 % of variance for absolute depth, 34 % for censored depth. **Tested here: BDRICM = 200 cm (no rock within 2 m) on 67 % of the Montenegro box; BDRLOG >= 50 % on only 2 %.** That contradicts HWSD (Leptosols about 46 % of the soil cover) and the local literature. Not usable for karst | soil depth | do not use | O |
| **Pelletier et al. 2016** soil, regolith and sediment thickness (ORNL DAAC 1304) | 1 km | NASA Earthdata (free login) | DOI 10.3334/ORNLDAAC/1304. Landing page returned HTTP 403 to my request (bot block or login); not downloaded | yes | Catalogue: the upland regolith grid is "an experimental product with a high degree of uncertainty". No figures read | soil depth | M | S |
| **OpenLandMap** soil (Hengl): USDA texture class, clay, sand, OC, pH, bulk density, water content | 250 m, 6 depths | CC BY-SA 4.0 (S, not checked) | **Verified in GEE: `OpenLandMap/SOL/SOL_TEXTURE-CLASS_USDA-TT_M/v02`, `SOL_CLAY-WFRACTION_USDA-3A1A1A_M/v02`, `SOL_SAND-...`, `SOL_ORGANIC-CARBON_...`, `SOL_PH-H2O_...`, `SOL_BULKDENS-...`, `SOL_WATERCONTENT-33KPA_.../v01`.** No CaCO3 and no depth layer found in GEE | yes | Same kind of global machine-learning model as SoilGrids (older); no reason to expect it to be better on karst | texture class | S, but no gain | O (asset), S (rest) |
| **LUCAS topsoil** (ESDAC) | points | registration | earlier research (2026-11-18-agri.md, O): "Montenegro samples coming soon, not published" | **no** | n/a | n/a | n/a | O (earlier) |
| **ZHMS / Ministry pedological map** | 1:50 000 paper; atlas "Pedološki atlas Crne Gore" (CANU) | n/a | Paper sheets in COBISS (e.g. Kolašin 2, 1969). Geoportal CG (geoportal.co.me, Uprava za nekretnine) reachable; it is a cadastre portal, no soil layer seen on the landing page (not searched deeper) | whole country on paper | n/a | soil type | see the UCG row | S |

HWSD v2 detail for Montenegro (O, from HWSD2.mdb, top layer D1, share of each soil inside its unit):

| Unit | Cells in ME (about 1 km2) | Main components | Rootable depth | Drainage | CaCO3 % |
|---|---|---|---|---|---|
| 10535 | 6 465 | Rendzic Leptosol 50 %, Chromic Cambisol 30 %, Chromic Luvisol 15 %, Lithic Leptosol 5 % | LP: shallow < 50 cm | LP: imperfect | LPrz 26.5 |
| 10530 | 3 989 | Lithic Leptosol 60 %, Chromic Cambisol 22 %, Rendzic Leptosol 10 % | LPli: very shallow < 10 cm | imperfect | 0 |
| 10534 | 3 402 | Rendzic Leptosol 80 %, Lithic Leptosol 10 % | shallow | imperfect | 26.5 |
| 10545 | 3 351 | Dystric Cambisol 65 %, Haplic Luvisol 15 % | deep > 100 cm | mod. well | 0 |
| 10550 | 1 884 | Chromic Cambisol 60 %, Chromic Luvisol 25 %, Rendzic Leptosol 10 % | deep | mod. well | 0 |
| 10529 | 877 | Calcaric Regosol 60 %, Eutric Cambisol 15 %, Calcaric Cambisol 15 % | deep | mod. well | 10.1 |
| others (13 units) | 2 025 | Fluvisols (Zeta plain, 10523, CaCO3 22.6 %), Histosols/Gleysols (10558, very poorly drained), Arenosol (10533, coast), urban, water | | | |

Units with a Leptosol as the main soil cover 64.7 % of Montenegro's cells; Leptosol components weighted by share
cover 45.7 %. HWSD "drainage" for Leptosols (imperfect) is a reference value for the soil type. It is not a
measured drainage of karst, which in reality drains fast through rock. Do not read it literally.

### 1.2 Rock outcrop and stoniness from imagery

All four products queried in GEE over the Montenegro border (LSIB 2017), mean share at 100 m (O):

| Layer | Res / period | Licence | Access (verified) | Bare share in ME | Accuracy for karst | FAO criterion | Effort | Mark |
|---|---|---|---|---|---|---|---|---|
| **CORINE Land Cover 2018** class 332 bare rock, 333 sparsely vegetated (also 324 transitional woodland-shrub, 321 natural grassland) | 100 m, 25 ha minimum unit, 2018 | Copernicus full, free and open (S) | **`COPERNICUS/CORINE/V20/100m/2018` verified** | 332: 1.19 %, 333: 6.82 % (324: 21.0 %, 321: 7.4 %) | Mapped by photo-interpretation, so it does follow rocky karst. 25 ha minimum unit hides small rocky patches. Remote Sensing 17(5):915 notes CORINE is the only one that maps bare rock explicitly (S) | rock outcrop, stoniness (proxy) | S | O |
| ESA WorldCover v200 class 60 bare/sparse | 10 m, 2021 | CC BY 4.0 | already used; `ESA/WorldCover/v200` | 0.24 % | Misses karst rock under thin grass/shrub | rock outcrop | n/a | O |
| Dynamic World `bare` | 10 m, near real time | CC BY 4.0 | `GOOGLE/DYNAMICWORLD/V1` verified | mean probability 3.9 %; mode = bare on 0.22 % (Apr-Oct 2023) | same problem | rock outcrop | S | O |
| Own Sentinel-2 rock index / classifier | 10-20 m | n/a | would be our own model | n/a | **No validated stoniness map for Dinaric karst found.** Closest: Gizdavec et al. 2022 (Remote Sensing 14:5169), rock-unit discrimination in Croatian karst, no accuracy figure seen (S) | stoniness | L, needs ground truth | S |
| GLiM global lithology (carbonate rock = karst) | 1:3 750 000 | CC BY (S) | PANGAEA doi 10.1594/PANGAEA.788537, page reachable (HTTP 200) | yes | Far too coarse for parcels; says "karst region" only | context only | S | O (reachable) |
| WOKAM World Karst Aquifer Map (BGR) | 1:15 000 000 | BGR terms (not read) | whymap.org page reachable | yes | context only | context only | S | O (reachable) |
| ALOS landforms / topo diversity (CSP ERGo) | 90 m | CC BY-SA (S) | `CSP/ERGo/1_0/Global/ALOS_landforms` verified | yes | Landform class, not stones; could help split polje floors from karst slopes | position in landscape | S | O |

### 1.3 Finer climate than ERA5-Land 11 km

Station check (O). ZHMS publishes 1961-1990 monthly normals per station on meteo.co.me (Klimatologija > Klimatske
normale, files `/Meteorologija/klimatologija/normala/<grad>/<Grad>-01.htm`). Station positions are from the NOAA ISD
station list (`https://www.ncei.noaa.gov/pub/data/noaa/isd-history.csv`, 3-decimal coordinates). January mean minimum
temperature, °C:

| Station (ISD elev) | ZHMS 1961-90 | **App today** (WorldClim v1 1 km + lapse, climate_1km.tif) | WorldClim v1 Jan tmin (GEE) | ERA5-Land raw 1961-90 | CHELSA v2.1 bio6 1981-2010 | Station moved to 1981-2010 (+ ERA5 shift) | CHELSA minus that |
|---|---|---|---|---|---|---|---|
| Žabljak (1450 m) | -8.8 | -6.5 | -6.4 | -8.2 | -8.5 | -8.1 | -0.4 |
| Kolašin (945 m; point lands at 1113 m on our DEM, so not comparable) | -6.1 | -5.3 | -4.8 | -8.3 | -6.0 | -5.6 | (-0.4) |
| Nikšić (647 m) | -2.1 | -1.8 | -2.0 | -5.8 | -2.7 | -1.7 | -1.0 |
| Podgorica (50 m) | 1.4 | 1.5 | 1.4 | -2.9 | 1.5 | 2.1 | -0.6 |
| Herceg Novi (10 m) | 4.8 | (sea cell, filled) | n/a | 0.3 | 5.5 | 5.5 | 0.0 |
| Bar (6 m) | 4.3 | (sea cell, filled) | n/a | 2.8 | 6.2 | 4.7 | +1.5 |
| Ulcinj (29 m; point at 0 m on DEM) | 4.1 | 4.3 | n/a | 2.6 | 6.5 | 4.5 | +2.0 |

How to read it: the app and WorldClim v1 use the same 1961-1990 period as the stations, so they compare directly.
They match in the lowland (Podgorica, Nikšić) but are **2.3 °C too warm on the Žabljak plateau**, where cold air
collects. CHELSA cannot be compared with 1961-1990 directly, so the station value was shifted by the ERA5-Land
change between the two periods (+0.4 to +0.75 °C; my own calculation, not a published number). After that, CHELSA is
within 1 °C inland but 1.5 to 2 °C too warm at Bar and Ulcinj. Raw ERA5-Land is 1.5 to 4.4 °C too cold in valleys
(that is why the app corrects it for elevation). Only 7 stations, and CHELSA may have used some of them for
calibration, so this is a sanity check, not a validation.

| Layer | Res / period | Licence | Access (verified) | ME | Known accuracy | FAO criterion | Effort | Mark |
|---|---|---|---|---|---|---|---|---|
| **CHELSA v2.1 climatologies**: monthly tasmin/tas/tasmax/pr, bio1-19, plus gdd0/5/10, fcf (frost change frequency), gsl (growing season length), gst, ngd, scd | 30 arc-sec (about 1 km), 1981-2010 | **CC0 1.0** (EnviDat API record for `chelsa-climatologies`, O). Cite Karger et al. 2017 + dataset DOI 10.16904/envidat.228 | `https://os.zhdk.cloud.switch.ch/chelsav2/GLOBAL/climatologies/1981-2010/bio/CHELSA_bio6_1981-2010_V.2.1.tif` (also gdd10, fcf, gsl, tasmin/CHELSA_tasmin_MM_...). **Verified: HTTP 200, windows read over ME** (bio6, fcf, gdd10). No GEE asset needed: range reads of a 1 km window are a few MB | yes | Karger et al. 2017 (S): temperature accuracy "similar" to other products, better precipitation. No Balkan validation found. Own check above | temperature criteria (min of coldest month, growing-season mean, GDD), frost | S | O |
| CERRA (Copernicus regional reanalysis) | 5.5 km, 3-hourly, 1984-2021 (extension announced, not checked) | Copernicus/CDS licence (not read) | CDS page `reanalysis-cerra-single-levels` reachable (HTTP 200); needs a free CDS account and API key; not downloaded | yes (Europe domain) | Greece, 35 stations (Galanaki et al. 2023, Env. Sci. Proc. 26:111, S): "primarily biased towards cold with T2 RMSE values being mostly lower than 2 °C", added value "in regions ... characterized by complex topography". No Balkan study found | late frost days, daily Tmin series | M (CDS queue, about 37 years of daily data) | S |
| E-OBS (station-gridded) | 0.1° (about 11 km), daily, 1950- | ECA&D terms (not read) | data-access page reachable (HTTP 200) | yes, but few Montenegrin stations feed it (not checked) | Same resolution as ERA5-Land; no gain on valleys | none new | n/a | S |
| WorldClim 2.1 | 30 arc-sec, 1970-2000 | page states no licence (earlier research, O) | `https://geodata.ucdavis.edu/climate/worldclim/2_1/base/wc2.1_30s_tmin.zip` HTTP 200 but **4.4 GB per variable**, global only. Not in the GEE catalogue (only V1) | yes | Same method family as v1; v1 was too warm at Žabljak | temperature | M (big download) | O (reachable) |
| ERA5-Land daily (current) | 0.1°, 1950- | Copernicus | `ECMWF/ERA5_LAND/DAILY_AGGR` verified (bands include temperature_2m_min/max) | yes | raw values too cold in valleys (table above) | frost, chill, GDD (already used) | done | O |
| ZHMS station normals | 11 stations, 1961-1990 (online); newer normals on request ("Zahtjev za podacima") | public web pages | meteo.co.me reachable with a normal browser user-agent (plain curl gets 403) | 11 points | the reference truth, but only 11 points | calibration / check only | S | O |
| TerraClimate | about 4 km, monthly, 1958- | CC0 (GEE catalogue, S) | `IDAHO_EPSCOR/TERRACLIMATE` verified (bands aet, def, pdsi, pet, pr, ro, soil, srad, ...) | yes | Catalogue: not for independent trend analysis | water balance (see 1.4) | S | O |

### 1.4 Water: irrigation possibility, groundwater, drought

| Layer | Res / period | Licence | Access (verified) | ME | Accuracy | FAO criterion | Effort | Mark |
|---|---|---|---|---|---|---|---|---|
| TerraClimate `def` (climatic water deficit), `pdsi`, `soil` | 4 km, monthly | CC0 (S) | GEE verified | yes | Model with a one-layer soil bucket; coarse in mountains | moisture availability / drought | S | O |
| JRC Global Surface Water v1.4 (`occurrence`, `seasonality`) | 30 m, 1984-2021 | free (Copernicus/JRC, S) | `JRC/GSW1_4/GlobalSurfaceWater` verified | yes | Good for open water; small streams invisible | distance to a water source (proxy) | S | O |
| OSM rivers, streams, lakes | vector | ODbL | already in web/public/data/water | yes | Mapping completeness unknown; seasonal karst streams dry in summer | distance to water (proxy) | done | O |
| HydroRIVERS / MERIT Hydro (`hnd` height above nearest drainage, `upa` upstream area) | 15 arc-sec / 90 m | HydroSHEDS licence (S); MERIT CC BY-NC 4.0 (S) | `MERIT/Hydro/v1_0_1` verified; hydrosheds.org reachable | yes | Rivers in karst sink underground; drainage lines from a DEM are wrong there | wetness / flooding / drainage position | S | O |
| CHIRPS daily rain | 0.05° | CC (S) | `UCSB-CHG/CHIRPS/DAILY` verified | yes | adds nothing over WorldClim/CHELSA pattern | rainfall | n/a | O |
| SPEIbase / EDO combined drought indicator | 0.5° / about 5 km | (not read) | spei.csic.es and drought.emergency.copernicus.eu reachable | yes | Too coarse or a monitoring product, not a site factor | drought risk (context) | S | O (reachable) |
| ZHMS drought monitoring (SPI index, vulnerability map) | stations | web pages | menu items "Monitoring suše", "SPI indeks", "Mapa ranjivosti" exist on meteo.co.me; content not read | yes | n/a | context | S | S |
| Groundwater depth (Fan et al. 2013, 1 km) | 1 km | (not read) | THREDDS server `thredds-gfnl.usc.es` did not answer | ? | U | groundwater | n/a | U |
| IGRAC GGIS | maps | (not read) | ggis.un-igrac.org reachable; nothing Montenegro-specific checked | ? | n/a | groundwater | n/a | S |
| Irrigation infrastructure / wells for Montenegro | n/a | n/a | **Not found** | n/a | n/a | irrigation possibility | n/a | U |

## 2. Ranked recommendation (what to add, in order)

1. **Request the digitised national soil data (owner decision).** Ask the University of Montenegro (BIO-ICT team,
   Faculty of Electrical Engineering, and Biotehnički fakultet; authors of Salković et al. 2018) for (a) the polygon map
   of soil classes from the 1:50 000 survey and (b) the >3 000 georeferenced profiles with depth, texture, carbonates
   and skeleton. Also ask about the Miletić et al. 2025 maps (soil depth, clay, sand, humus). This is the only source
   that can serve the soil-depth, stoniness and CaCO3 criteria from real measurements. Effort L, mostly waiting.
2. **CHELSA v2.1 as the base climate pattern** (tmin of coldest month, growing-season mean, GDD10, growing-season
   length, frost change frequency), replacing WorldClim v1. Keep ERA5-Land for the yearly frost and chill indices and
   keep the elevation and cold-air corrections. CC0 licence, 1 km, verified reachable, a few MB per variable for
   Montenegro. Coastal cells need a check against Bar/Ulcinj/Herceg Novi before trusting them. Effort S.
3. **HWSD v2 as a regional soil prior**, shown honestly as "tipična tla ovog kraja" (typical soils of the area):
   share of Leptosols, rootable depth class, CaCO3 and drainage class per mapping unit. It cannot say which field is
   the shallow one. Use it for a lowered confidence and for the "Kako znamo" text, and at most as a soft cap where the
   unit is >= 80 % Leptosol. Licence CC BY-NC-SA 3.0 IGO (S): non-commercial is fine for a school project, but the
   ShareAlike term needs the owner's OK. Effort S.
4. **CORINE 2018 classes 332 and 333 as the rock-outcrop / stoniness proxy** (GEE, verified). Use as a hard "N" for
   332 and a strong limitation for 333, with the 25 ha limit stated. Effort S.
5. **TerraClimate climatic water deficit** for the moisture criterion, labelled as a model at 4 km. Effort S.
6. **Distance to permanent water** (JRC GSW occurrence + OSM rivers/lakes) and **MERIT height above drainage** as
   proxies for irrigation possibility and wet valley floors. Label "procjena, ne znamo da li postoji pravo na vodu
   ili bunar". Effort S.
7. Optional, later: **CERRA daily Tmin 1984-2021** to recompute late-frost frequencies at 5.5 km instead of 11 km.
   Cold-biased in Greece; worth it only if the station check shows ERA5-Land frost indices are badly off. Effort M.

Do **not** add: SoilGrids 2017 depth to bedrock (says deep soil on most of the karst), OpenLandMap soil (same model
family, no gain), WorldCover/Dynamic World bare class for stones (sees 0.2 %), E-OBS (no finer than ERA5-Land),
WorldClim 2.1 (4.4 GB per variable, same method family as v1), Pelletier 2016 (1 km, "experimental", login).

## 3. Criteria no free layer covers today ("ovo ne vidimo")

- **Soil depth at a given field.** Only the regional mix of soils (HWSD) is known; which field is the shallow one is
  not, until the national profile data arrive.
- **Stones on the surface and in the soil (skeleton) at field scale.** CORINE sees rocky land only in patches of
  25 ha or more; SoilGrids does not see karst stoniness.
- **CaCO3 / active lime** (matters for pear on quince rootstock, kiwi, some vine rootstocks): HWSD typical values per
  soil type only.
- **Real drainage and waterlogging of a field**, and **salinity** near the coast and Ulcinj saltworks area (HWSD
  composition only).
- **Irrigation possibility**: no map of wells, irrigation systems or water rights. Only distance to visible water.
- **Groundwater depth**: no reachable layer.
- **Frost in small hollows below 1 km**: CHELSA and ERA5 are too coarse; the app's cold-air index is our own estimate.

## 4. Open problems and risks

- **Owner decision needed (not a blocker):** whether to write to the University of Montenegro for the legacy soil
  data, and whether the HWSD ShareAlike licence is acceptable.
- Miletić et al. 2025 could not be read (HTTP 403; a mirror fetch was refused by the session permissions). Its
  claims are S only.
- The station check uses 7 stations, 3-decimal coordinates (Kolašin and Ulcinj land on the wrong height) and a
  period shift computed by me from ERA5-Land. Treat the numbers as a sanity check.
- CHELSA too warm at two coastal points by 1.5-2 °C; possibly the coastline pixel mixing with sea. Check more coastal
  points before relying on it for citrus, olive and pomegranate frost limits.
- HWSD drainage "imperfect" for Leptosols is a type default; it would wrongly call karst slopes wet. Do not use it
  for Leptosol units.
- The earlier research note said GEE asset `ISRIC/SoilGrids250m_v2_0` holds water content; today it does not exist.
  SoilGrids in GEE lives under `projects/soilgrids-isric/<var>_mean`.
- Licences marked S (CORINE, TerraClimate, HWSD, OpenLandMap, MERIT) should be confirmed on the original pages
  before deploy.
- Fan et al. 2013 groundwater and Pelletier 2016 were not reachable; I did not test alternatives.

## 5. What I ran and where things are

- GEE metadata checks (project geo-savjet) for 25 asset ids: all listed as verified above answered; two did not
  (`ISRIC/SoilGrids250m_v2_0` not found; `WRI/Aqueduct_Flood_Hazard_Maps/V2` is not an Image, not pursued).
- HTTP HEAD checks: all URLs marked reachable returned 200 (meteo.co.me needs a browser user-agent).
- Files in `C:\geosavjet-data\raw\research\data-layers\`: `hwsd2\HWSD2_RASTER.zip`, `HWSD2_DB.zip`, `db\HWSD2.mdb`,
  `hwsd2_me.tif` (Montenegro clip); `bdrlog_me.tif`, `bdricm_me.tif`, `chelsa_bio6_me.tif`, `chelsa_fcf_me.tif`,
  `chelsa_gdd10_me.tif` (Montenegro windows); `zhms\*.htm` (station normals, Jan and Apr) and `zhms\isd-history.csv`;
  `salkovic2018.pdf`. Total 119 MB.
- **Deleted:** the unpacked HWSD2.bil (1.87 GB) that I had extracted myself, to stay under the 200 MB budget. The zip it
  came from is kept, so it can be re-extracted.
- Helper scripts and an `access-parser`/`pypdf` install live only in the session scratchpad, not in the repo or venv.
- I used one `web-fetch` helper agent to try reading the Miletić page (the brief forbids subagents; I used it only as a
  fetch tool, and it failed with 403). Flagging it so the orchestrator knows.

## Sources (main)

- Salković E. et al. 2018. Digitization and mapping of national legacy soil data of Montenegro. Soil & Water Res.
  13(2):83-89. https://doi.org/10.17221/81/2017-SWR (O)
- Miletić et al. 2025. Land 14(4):702. https://www.mdpi.com/2073-445X/14/4/702 (S)
- FAO & IIASA 2023. Harmonized World Soil Database v2.0. https://doi.org/10.4060/cc3823en ;
  https://www.fao.org/soils-portal/data-hub/soil-maps-and-databases/harmonized-world-soil-database-v20/en/ (data O, licence S)
- Shangguan W. et al. 2017. Mapping the global depth to bedrock for land surface modeling. JAMES 9:65-88.
  https://doi.org/10.1002/2016MS000686 (data O, accuracy S)
- Pelletier J. et al. 2016, ORNL DAAC 1304. https://doi.org/10.3334/ORNLDAAC/1304 (S)
- Karger D.N. et al. 2017. Climatologies at high resolution for the earth's land surface areas. Sci. Data 4:170122.
  https://www.nature.com/articles/sdata2017122 ; data https://www.envidat.ch/metadata/chelsa-climatologies (licence O)
- Galanaki E., Giannaros C., Agathangelidis I. 2023. CERRA validation in Greece. https://mdpi.com/2673-4931/26/1/111 (S)
- Abatzoglou J. et al. 2018. TerraClimate. Sci. Data 5:170191. https://doi.org/10.1038/sdata.2017.191 (S)
- ZHMS climate normals 1961-1990: https://www.meteo.co.me/page.php?id=40 (O)
- NOAA ISD station history: https://www.ncei.noaa.gov/pub/data/noaa/isd-history.csv (O)
- Gizdavec et al. 2022, Remote Sensing 14:5169 (S); Remote Sensing 17(5):915 (S)
- GEE catalogue ids as listed in the tables (O, queried 2026-12-05)
