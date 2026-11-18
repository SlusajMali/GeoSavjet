# Poslovna lokacija: validation against two baselines (2026-11-18)

Built by `data-prep/scripts/20_validate_location.ts` from the shipped files; numbers also in `web/public/data/location/validation.json`,
fitted presence coefficients in `presence.json`.

Method: res-9 cells of all 25 opštine; hit = the cell of a real place (OpenStreetMap plus Montefarm) is in the top 20 % of the eligible cells of its opština (chance 20 %); baselines = the same cells ranked by residents within 1.6 km (modelled) and by mapped OSM buildings (better of 800 m and 1.6 km), and for presence types also by E2SFCA with the same competitors (residents minus competitors, leave-one-out); škola on res 8; mean percentile = AUC against a random eligible cell; E2SFCA and density types by leave-one-out, presence types (kafić, restoran, market) by leave-one-opština-out; the completeness gate is off here.

| Type | Model | Real places | Hit rate, model | Residents 1.6 km | OSM buildings | E2SFCA | Mean percentile model / residents / buildings (/ E2SFCA) | Shown as |
|---|---|---|---|---|---|---|---|---|
| Kafić | sličnost (logistička) | 1142 | 66.9 % | 57.4 % | 43.6 % (800 m) | 9.9 % | 0.70 / 0.63 / 0.57 / 0.36 | procjena |
| Restoran | sličnost (logistička) | 1437 | 56.0 % | 43.0 % | 34.2 % (800 m) | 10.0 % | 0.62 / 0.53 / 0.51 / 0.34 | procjena |
| Apoteka | E2SFCA | 213 | 44.6 % | 69.5 % | 56.8 % (800 m) | - | 0.70 / 0.82 / 0.76 | demo |
| Market | sličnost (logistička) | 1126 | 65.0 % | 47.8 % | 47.7 % (800 m) | 27.8 % | 0.77 / 0.67 / 0.67 / 0.60 | procjena |
| Pošta | E2SFCA | 97 | 49.5 % | 47.4 % | 39.2 % (800 m) | - | 0.67 / 0.65 / 0.62 | procjena |
| Škola | E2SFCA | 157 | 36.3 % | 32.5 % | 28.7 % (1,6 km) | - | 0.39 / 0.37 / 0.36 | procjena |

By town type, model / residents / buildings (/ E2SFCA) hit rate (places):

| Type | Podgorica | Primorje | Ostalo |
|---|---|---|---|
| Kafić | 96 / 95 / 19 / 2 % (206) | 57 / 47 / 40 / 9 % (583) | 66 / 53 / 64 / 17 % (353) |
| Restoran | 87 / 83 / 22 / 13 % (196) | 55 / 39 / 36 / 8 % (880) | 43 / 32 / 37 / 14 % (361) |
| Apoteka | 16 / 70 / 28 % (57) | 55 / 65 / 57 % (95) | 56 / 75 / 84 % (61) |
| Market | 65 / 57 / 28 / 20 % (224) | 65 / 45 / 48 / 29 % (507) | 65 / 47 / 59 / 31 % (395) |
| Pošta | 48 / 64 / 32 % (25) | 44 / 40 / 33 % (48) | 63 / 46 / 58 % (24) |
| Škola | 75 / 70 / 55 % (20) | 24 / 20 / 20 % (41) | 33 / 30 / 27 % (96) |

Presence model per opština (opštine with at least 10 places), hits model / residents / buildings of n:

| Type | Opštine |
|---|---|
| Kafić | Andrijevica 10/6/7 of 19; Bar 86/66/27 of 117; Berane 33/33/33 of 40; Bijelo Polje 22/20/20 of 33; Budva 72/66/68 of 138; Cetinje 28/26/27 of 45; Gusinje 14/7/14 of 15; Herceg Novi 90/69/72 of 151; Kolašin 8/8/8 of 21; Kotor 42/36/39 of 78; Mojkovac 11/6/11 of 14; Nikšić 45/43/43 of 67; Plav 19/9/19 of 24; Pljevlja 19/14/23 of 30; Podgorica 197/196/40 of 206; Rožaje 9/9/9 of 10; Tivat 29/25/15 of 43; Ulcinj 14/11/11 of 56; Žabljak 7/1/6 of 13 |
| Restoran | Bar 108/59/28 of 166; Berane 14/12/12 of 23; Bijelo Polje 10/8/8 of 19; Budva 127/99/101 of 250; Cetinje 22/20/20 of 51; Gusinje 5/3/5 of 14; Herceg Novi 60/39/41 of 121; Kolašin 10/8/10 of 27; Kotor 73/68/66 of 140; Mojkovac 2/2/2 of 14; Nikšić 27/26/26 of 49; Plav 15/10/15 of 24; Pljevlja 11/8/12 of 27; Plužine 1/0/2 of 20; Podgorica 170/162/44 of 196; Rožaje 11/11/11 of 15; Tivat 38/29/25 of 76; Ulcinj 75/47/52 of 127; Šavnik 1/0/1 of 10; Žabljak 16/1/8 of 36 |
| Market | Bar 72/47/46 of 113; Berane 29/24/24 of 32; Bijelo Polje 51/49/52 of 84; Budva 82/64/67 of 108; Cetinje 22/20/20 of 31; Danilovgrad 5/5/6 of 11; Herceg Novi 57/36/41 of 96; Kolašin 8/8/8 of 14; Kotor 47/36/38 of 77; Mojkovac 14/5/13 of 17; Nikšić 42/35/36 of 67; Plav 15/6/12 of 23; Pljevlja 24/10/21 of 42; Podgorica 146/127/62 of 224; Rožaje 10/6/10 of 16; Tivat 30/19/23 of 46; Ulcinj 41/25/28 of 67; Zeta 11/6/7 of 15; Žabljak 7/4/8 of 12 |

Fitted coefficients (standardised features, all 25 opštine):

| Type | Coefficients |
|---|---|
| Kafić | bld400 -0.06, bld1600 -0.41, reach800 0.18, btw1200 0.50, centre_m 0.05, main_street 0.30, lodging800 0.10, transit400 -0.06, work400 0.25, edu800 0.08, attraction800 0.01, other400 1.06, parking 0.27, marketplace 0.08, slope -0.09 |
| Restoran | bld400 0.08, bld1600 -0.60, reach800 0.00, btw1200 0.39, centre_m 0.07, main_street 0.39, lodging800 0.44, transit400 0.14, work400 0.20, edu800 -0.09, attraction800 0.08, other400 0.58, parking 0.32, marketplace 0.10, slope -0.07 |
| Market | bld400 0.79, bld1600 -0.69, reach800 0.74, btw1200 0.57, centre_m -0.21, main_street 0.34, lodging800 -0.02, transit400 0.13, work400 -0.11, edu800 0.09, attraction800 -0.16, other400 0.57, parking 0.23, marketplace 0.00, slope -0.16 |

Reading: the presence model (kafić, restoran, market) says how much a cell looks like the cells where such places already
stand, from mapped buildings, street centrality (reach within 800 m and local betweenness within 1.2 km, Porta et al. 2009 and
2012), distance to the town centre, a main street in front, tourist beds, bus stops, offices, schools, sights, other food places
and shops, parking, marketplaces and slope. Same-type places are not a feature, so an empty cell next to a road is not rewarded and
a cluster of cafés is not punished. It is shown as procjena only when it beats all three baselines clearly (rule in the script header).
E2SFCA (apoteka, pošta, škola) is built to point at cells with few places per resident, so it is expected to find fewer existing
places than the baselines; its rule is unchanged (procjena when it beats the residents baseline).

Limits: OSM is incomplete (places and buildings: only part of Montenegro has mapped buildings); population per cell is an
estimate; distances are straight lines except the street measures; existing places are survivors, so "similar to where places
stand" is not profit; seasonality on the coast is an opština-level effect and cannot change the order inside one opština.
