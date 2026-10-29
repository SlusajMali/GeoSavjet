"""Simplified municipality borders (lon/lat) for the web map."""
import json

import geopandas as gpd
import shapely

from geosavjet import layers

SIMPLIFY_DEG = 0.0004  # about 40 m, plenty for a map of a whole country


def build_boundaries() -> dict:
    gdf = gpd.read_file(layers.BORDERS).to_crs("EPSG:4326")
    gdf["slug"] = gdf["shapeName"].map(layers.slugify)
    gdf["name"] = gdf["shapeName"].str.replace(" Municipality", "", regex=False).str.strip()
    gdf["geometry"] = [
        shapely.set_precision(g.simplify(SIMPLIFY_DEG, preserve_topology=True), 1e-5) for g in gdf.geometry
    ]
    features = [
        {"type": "Feature", "properties": {"slug": row.slug, "name": row.name}, "geometry": json.loads(shapely.to_geojson(row.geometry))}
        for row in gdf.itertuples()
    ]
    return {"type": "FeatureCollection", "features": features}
