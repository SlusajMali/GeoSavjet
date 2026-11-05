"""Extract built-up land use polygons (OSM landuse residential, commercial, industrial, retail, garages,
construction, plus building footprints) from the Geofabrik extract into C:/geosavjet-data/derived/urban_landuse.gpkg.

geosavjet.layers.load_urban rasterises this file at 20 m and the scoring treats those cells as built-up
(score 0 for every crop). Run once; takes a few minutes (GDAL reads the whole .pbf).
"""
import sys
from pathlib import Path

import pyogrio

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "data-prep"))
from geosavjet.layers import DATA_DIR  # noqa: E402

PBF = DATA_DIR / "raw" / "osm" / "montenegro-latest.osm.pbf"
OUT = DATA_DIR / "derived" / "urban_landuse.gpkg"
LANDUSE = "('residential','commercial','industrial','retail','garages','construction','military','railway','quarry')"


def main() -> None:
    if OUT.exists():
        sys.exit(f"{OUT} exists; remove it yourself to rebuild")
    OUT.parent.mkdir(parents=True, exist_ok=True)
    df = pyogrio.read_dataframe(
        PBF, sql_dialect="SQLITE",
        sql=f"select osm_id, landuse, building, geometry from multipolygons "
            f"where landuse in {LANDUSE} or building is not null")
    df = df.set_crs(4326).to_crs(32634)
    print(len(df), "polygons;", df["landuse"].value_counts().to_dict(), "buildings:", int(df["building"].notna().sum()))
    df[["landuse", "geometry"]].to_file(OUT, driver="GPKG")
    print("wrote", OUT)


if __name__ == "__main__":
    main()
