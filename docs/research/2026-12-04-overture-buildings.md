# Overture buildings vs OSM roofs (Montenegro)

Download: `overturemaps download --type=building --bbox=18.4,41.8,20.4,43.6`, GeoParquet, 111.8 MB, in `C:\geosavjet-data\raw\overture-buildings\mne_buildings.parquet`. The bbox also covers neighbours (806,506 rows); clipped to `me.json` by centroid: **377,680** buildings.
Licence: Overture buildings are ODbL (OSM share-alike; Microsoft ML Buildings are ODbL too). Attribution to Overture, OSM and Microsoft needed.

## By source dataset (Montenegro)
| dataset | buildings |
|---|---|
| OpenStreetMap | 230,137 |
| Microsoft ML Buildings | 147,543 |

Our roofs files (`web/public/data/solar/roofs/*.json.gz`, OSM, filtered by type) hold 223,066 rows. So Overture adds about 147k ML footprints, +65 % over what Solarni shows.

## ~1 km boxes (centroid counts)
| box | Overture | of which OSM | of which ML only | OSM roofs file |
|---|---|---|---|---|
| Zaton (Bijelo Polje, 19.7913 E 43.0003 N) | 138 | 4 | 134 | 3 |
| Bijelo Polje centre (19.7475, 43.0356) | 1175 | 977 | 198 | 976 |
| Podgorica centre (19.2636, 42.4410) | 720 | 664 | 56 | 650 |
| Budva centre (18.8400, 42.2864) | 708 | 676 | 32 | 743 |

## Notes
- Zaton resolved via Photon: it is a village in Bijelo Polje municipality, not on the coast.
- Towns: Overture OSM share matches our file (ML adds 5-17 %). Rural Zaton: OSM nearly empty, ML gives 134 buildings, the clear gain.
- Budva: our file has more rows (743) than Overture-OSM (676); Overture drops or merges some OSM buildings.
- Not measured: overlap of ML footprints with OSM ones (Overture already removes ML buildings that intersect OSM, so none in the counts above are duplicates by source), footprint accuracy, ML height data (absent).
- Script: `data-prep/scripts/30_overture_buildings_compare.py`.
