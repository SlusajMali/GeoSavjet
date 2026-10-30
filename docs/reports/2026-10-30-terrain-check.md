# Terrain check of the canyon mask

Date: 2026-10-30. Nothing was changed: no data, no code, no config. The numbers come from the real 20 m canyon
mask (the rule in `crops.json`, section "canyon", computed with `layers.load_canyon` for the whole country; 506 074
masked cells = 20 243 ha). The 20 m land cover, the 20 m slope and the elevation were read from the same rasters.
No design skill applies: this is data and research work.

## 1. Place by place

Method: "land cell" = a 20 m cell with elevation and with at most 50 % water. "% masked" = masked land cells divided
by land cells inside the area. Areas are circles around a point, or rings at a given distance from the connected
water cells of a lake or reservoir (the ring lists the distance band). "Slope" is the median slope of the land cells.

| Place (area) | Land | % masked | Slope | Verdict | Source |
|---|---|---|---|---|---|
| Plav, plain around Plavsko jezero (circle 3 km) | 2663 ha | 0.0 % | 17 deg | already open, keep | mask data |
| Plavsko jezero shore, bands 0-100, 100-300, 300-500, 500-1000, 1000-1500 m | 1550 ha | 0.0 % in every band | 2, 3, 5, 9, 14 deg | already open, keep | mask data |
| Bjelopavlicka plain at Danilovgrad (circle 4 km) | 5008 ha | 0.0 % | 3 deg | already open, keep | mask data |
| Zeta plain (circle 4 km) | 4507 ha | 0.0 % | 1 deg | already open, keep | mask data |
| Morača/Zeta plain north of Podgorica (circle 3 km) | 2801 ha | 0.0 % | 6 deg | already open, keep | mask data |
| Skadarsko jezero, Montenegrin shore, bands up to 1000 m | 57 700 ha | 0.0 % in every band, 0.1 % at 1-2 km | 2 deg | already open, keep | mask data |
| Slano / Krupac lakes near Niksic (487 ha of water), bands up to 1000 m | 1320 ha | 0.0 % | 8-9 deg | already open, keep | mask data |
| Niksic field (circle 4 km) | 4312 ha | 0.0 % | 4 deg | already open, keep | mask data |
| Biogradsko jezero (12 ha of water), bands 0-100, 100-300, 300-500, 500-1000 m | 510 ha | 0.0, 0.0, 1.0, 2.3 % | 17-26 deg | keep as is (steep forest) | mask data |
| Zabljak plateau (circle 2 km, and 4 km around the town) | 1257 / 4980 ha | 0.0 % | 7 deg | keep open | mask data |
| Tara canyon at the Djurdjevica Tara bridge (circle 1 km) | 313 ha | 5.9 % | 23 deg | keep masked | mask data |
| Moraca canyon at Kolasin (circle 1 km) | 311 ha | 22.8 % | 35 deg | keep masked | mask data |
| Cijevna canyon above Dinosa (circle 1 km) | 312 ha | 9.1 % | 20 deg | keep masked | mask data |
| Piva canyon below the Mratinje dam (circle 1 km) | 212 ha | 1.8 % | 40 deg | CLOSE more (see 2) | mask data |
| Piva reservoir banks, 0-50 m / 50-100 m / 100-200 m / 200-500 m from the water | 8070 ha | 35.8 / 18.1 / 4.7 / 2.2 % | 30 / 39 / 36 / 36 deg | CLOSE up to 100 m (see 2) | mask data |
| Žabljak, Šavnik, Plužine, Pljevlja masked patches | see 3 | 1.5 - 1.9 % of each municipality | 31-34 deg | keep masked | see 3 |

Findings in plain words:

- The mask does not close the Plav plain, the Plavsko jezero shore, Skadarsko jezero, the Bjelopavlicka and Zeta plains
  or the Slano/Krupac shores. The rivers there are already open. So the owner's first ruling (flat banks stay open)
  needs no change. The northern canyon rivers (Tara, Moraca, Cijevna) stay masked where the walls are steep.
- Plav municipality as a whole has 0.77 % masked (250 ha). Its masked cells are 55 % on slopes of 25 deg or more and
  none lies within 300 m of water. Whether the Plav plain is "good cropland" is nije potvrđeno: the web search
  found no source on farming there (only the lake: https://en.wikipedia.org/wiki/Lake_Plav). The mask leaves it
  open, so the claim does not matter for the mask.
- Not checked on the ground and not on the web: Skadarsko, Slano/Krupac, Vrazje (no separate water body of its size was
  found in the 20 m land cover; the 487 ha body at 18.886, 42.801 is taken as Slano plus Krupac), Biogradsko.
  The numbers above are mask data only. There is no web source for them: nije potvrđeno.

## 2. Recommended change (not applied): close the Piva reservoir banks

Piva reservoir (45 km long, up to 0.7 km wide, surface 675 m; source https://en.wikipedia.org/wiki/Lake_Piva) is
1174 ha of water in the land cover. Its banks are steep at every distance: median slope 30 deg in the first 50 m,
then 35-39 deg out to 500 m (the lower quartile stays above 28 deg). Only 36 % of the first 50 m and 18 % of the
next 50 m is masked now, because the water widens the canyon and the sky-view and cold-air tests miss the bank
(the lowest-bank cell has sky view 0.72, cold-air 0.17). Farmland near the water is almost none: the share of cells with more
than 30 % cropland is 0.2 % at 0-50 m and 0.0-0.4 % beyond.

Simple rule: every land cell within N = 100 m of the Piva reservoir water is canyon.

- Water body = the connected cells with water share above 0.5 that contain the Mratinje dam point
  (lon 18.8335, lat 43.2556). It has 29 349 cells. Do not use a lon/lat box: a box around it also catches another small
  water body (761 cells).
- N = 100 m closes 621 ha that are open now (219 ha of the 841 ha in the buffer are masked already). Only 0.5 ha
  of those cells have more than 30 % cropland. 38 ha of them are flatter than 15 deg (shore flats).
- Plužine town lies on the shore (about 18.843, 43.160): about 3 ha of built-up cells are within 100 m of the water
  and would close. If that is unwanted, add "slope at least 15 deg" to the rule: it closes 584 ha instead
  and keeps the flats open (it does not remove the built cells by itself, so also skip cells with built share above 0.3).
- Other values for comparison: N = 150 m closes 985 ha, N = 200 m closes 1412 ha, N = 300 m closes 2217 ha. I
  recommend 100 m because the data back it (steep and unfarmed at every distance) and it is the smallest change.

Where to put it (short diff description):

- `crops.json`, section "canyon": add `"reservoirs": [{"name": "Piva", "seed_lon": 18.8335, "seed_lat": 43.2556, "buffer_m": 100}]`
  and a status line "privremeno, čeka potvrdu agronoma".
- `layers.load_canyon`: after `canyon_layer`, label the water cells of the padded window, find the component that
  contains the seed, take its distance to every land cell and set `layer = 1` where distance is at most `buffer_m`
  and the cell is land (water stays 0). The window needs `buffer_m` of margin; the existing 1000 m margin is enough.
- No change for the rivers, Plav, Skadar, Slano/Krupac: they are open already.
- The owner should decide on the 3 ha of built cells near Plužine.

## 3. The 11 "possible over-masking" pairs

One web search per municipality. All four searches returned nothing about the terrain at the masked patches, so
the result for every pair is the same: **keep masked** ("nepristupačno zbog terena"). Data on the masked cells of each
municipality (20 m mask, whole municipality):

| Municipality | Masked | Share of land | Median slope of masked cells | Masked cells on 25 deg or more | Masked cells with more than 30 % cropland | Within 300 m of water |
|---|---|---|---|---|---|---|
| Žabljak | 682 ha | 1.55 % | 31 deg | 67 % | 0.0 % | 11 % |
| Šavnik | 982 ha | 1.86 % | 31 deg | 65 % | 0.4 % | 14 % |
| Plužine | 1577 ha | 1.82 % | 32 deg | 67 % | 0.5 % | 55 % |
| Pljevlja | 2421 ha | 1.77 % | 34 deg | 72 % | 0.0 % | 45 % |

For comparison, the open land of the same municipalities has a median slope of 12-16 deg. So the masked patches are
the steep walls and floors of the canyons, and they are small and few: the median patch is 0.8-2.2 ha; the
largest are 368 ha (Žabljak), 464 ha (Šavnik), 251 ha (Plužine), 1081 ha (Pljevlja).

- **Žabljak (apple, plum, pear, quince):** the plateau around the town is 0.0 % masked in 2 km and 4 km circles.
  Farmland is mostly pasture and meadow, mountain farming
  (https://zabljak.me/wp-content/uploads/2025/06/Brosura-Investiciono-razvojni-potencijali-2024.doc). Nothing on orchards
  in the masked patches: nije potvrđeno. 15 % of the masked cells (104 ha) are flatter than 15 deg; they may be
  closed hollows, not checked. Keep masked.
- **Šavnik (plum, pear, quince):** nije potvrđeno. 16 % (158 ha) of the masked cells are flatter than 15 deg. Keep masked.
- **Plužine (vine, quince):** one household known for fruit orchards exists in the municipality
  (https://mnevillage.gov.me/?p=5200), but no place on the masked patches is given: nije potvrđeno. Keep masked.
- **Pljevlja (vine):** the search found no vineyards in Pljevlja at all: nije potvrđeno. Keep masked.
- A weakness of the check: the land cover "cropland" class barely exists in these mountains, so "0 % cropland" proves
  little here (meadows and orchards are tree or grass classes). The slope numbers are the real evidence.

## 4. The 100 m overview rule

Rule: a 100 m cell is masked when more than half of its 25 cells of 20 m (13 or more) are canyon. Counted from
the same mask, 5 x 5 blocks aligned to the 100 m grid (1601 x 1911 cells, same origin).

| Area | 100 m cells with land | Masked at 100 m | Share |
|---|---|---|---|
| Whole country | 2 033 267 | 19 117 | 0.94 % |
| Kolašin | 88 453 | 1976 | 2.23 % |

- Nationally the 20 m mask has 20 243 ha. The 100 m rule marks 19 117 cells = 19 117 ha, but only 401 492 of the 506 074
  masked 20 m cells (79 %) lie inside marked 100 m cells. The other 21 % (104 582 cells, 4183 ha) are in blocks with
  12 or fewer canyon cells, so the overview map would still show them with a score.
- Kolašin: 41 410 of its 52 505 masked 20 m cells (79 %) are inside marked 100 m cells. 2102 ha masked at 20 m, 1976 ha at 100 m.
- Other municipalities at 100 m: Žabljak 669 cells (1.52 %), Šavnik 960 (1.81 %), Plužine 1518 (1.74 %), Pljevlja 2333
  (1.70 %), Plav 225 (0.69 %), Podgorica 1352 (0.99 %). The numbers match the 20 m hectares closely, so the rule is fair
  in total, but it hides narrow canyons and leaves thin ones open.
- Plav: only 0.69 % at 100 m, all outside the plain.

## Concerns

- Web research is thin: the search tool returned almost nothing on local farming. Every "farmable?" answer is "nije
  potvrđeno", so everything stays masked.
- Only two of the sources cited (Lake Piva, Žabljak brochure) were read through the search summary; I did not open the
  Žabljak document.
- Slano, Krupac and Vrazje could not be told apart in the land cover; they are one 487 ha body in my numbers.
- The mask was computed in 800-row bands with the usual 1000 m margin; patches of 4000 m² that cross a band edge
  could differ by a few cells from a single-pass run. The effect is far below the figures above.
- Intermediate files are in the session scratchpad only, not in the repo.
