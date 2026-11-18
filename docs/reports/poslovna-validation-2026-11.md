# Poslovna lokacija: validation against the population baseline (2026-11-18)

Built by `data-prep/scripts/20_validate_location.ts` from the shipped files; numbers also in `web/public/data/location/validation.json`.

Method: leave-one-out on real places (OpenStreetMap plus Montefarm), res-9 cells of all 25 opštine; hit = cell in the top 20 % of the eligible cells of its opština (chance 20 %); baseline = the same cells ranked by residents within 1.6 km only; mean percentile = AUC against a random eligible cell; the completeness gate is off here.

| Type | Model | Real places | Hit rate, model | Hit rate, baseline | Beats baseline | Shown as |
|---|---|---|---|---|---|---|
| Kafić | gustina | 1142 | 4.6 % | 57.4 % | ne | demo |
| Restoran | gustina | 1437 | 4.0 % | 43.0 % | ne | demo |
| Apoteka | E2SFCA | 213 | 44.6 % | 69.5 % | ne | demo |
| Market | gustina | 1126 | 15.5 % | 47.8 % | ne | demo |
| Pošta | E2SFCA | 97 | 49.5 % | 47.4 % | da | procjena |
| Škola | E2SFCA | 157 | 26.1 % | 21.0 % | da | procjena |

By town type, model / baseline hit rate (places):

| Type | Podgorica | Primorje | Ostalo |
|---|---|---|---|
| Kafić | 1 / 95 % (206) | 4 / 47 % (583) | 8 / 53 % (353) |
| Restoran | 6 / 83 % (196) | 3 / 39 % (880) | 5 / 32 % (361) |
| Apoteka | 16 / 70 % (57) | 55 / 65 % (95) | 56 / 75 % (61) |
| Market | 18 / 57 % (224) | 15 / 45 % (507) | 15 / 47 % (395) |
| Pošta | 48 / 64 % (25) | 44 / 40 % (48) | 63 / 46 % (24) |
| Škola | 30 / 25 % (20) | 22 / 15 % (41) | 27 / 23 % (96) |

Reading: a hit rate above the baseline means the model points at the cells where real places stand more often than a plain
count of residents does. An under-served map (E2SFCA) is built to point at cells with FEW places per resident, so it is expected
to find fewer of the existing places than the baseline; when it does not beat the baseline the page shows the type as demo,
as agreed. Density types (kafić, restoran, market) are demo in any case: there is no free data on spending, footfall or rent.

Limits: OSM is incomplete (see supply.json completeness); population per cell is an estimate (census 2023 spread by GHSL);
distances are straight lines; leave-one-out keeps the neighbours of each place, so it is not a spatial hold-out.
