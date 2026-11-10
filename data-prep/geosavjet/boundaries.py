"""Simplified municipality borders (lon/lat) for the web map.

Source (since 2026-11-10): the 25 current opštine from OpenStreetMap (boundary=administrative, admin_level=6,
ISO3166-2 ME-01..ME-25, Geofabrik extract 2026-10-29, ODbL), as written by scripts/17_location_boundaries.py to
C:\\geosavjet-data\\derived\\location\\municipalities25.gpkg. This includes Tuzi and Zeta; Podgorica is without them.

Fallback (documented, not used by default): the older 23-unit geoBoundaries ADM1 file (layers.BORDERS), which predates
Tuzi (2018) and Zeta (2022). Call build_boundaries(source="geoboundaries") to use it.
"""
import json

import geopandas as gpd
import shapely

from geosavjet import layers

SIMPLIFY_DEG = 0.0004  # about 40 m, plenty for a map of a whole country
OSM_GPKG = layers.DATA_DIR / "derived" / "location" / "municipalities25.gpkg"
SOURCE_OSM = "OpenStreetMap contributors (ODbL), boundary=administrative admin_level=6 ISO3166-2 ME-*, Geofabrik extract 2026-10-29"
SOURCE_GEOB = "geoBoundaries MNE ADM1 (CC BY 4.0), 23 units, before Tuzi and Zeta"


def osm_municipalities(crs: str = layers.CRS) -> gpd.GeoDataFrame:
    """The 25 OSM opštine (columns slug, name, iso, geometry), sorted by slug, in the given CRS."""
    gdf = gpd.read_file(OSM_GPKG).to_crs(crs)
    if len(gdf) != 25:
        raise SystemExit(f"{OSM_GPKG} has {len(gdf)} units, expected 25 (run scripts/17_location_boundaries.py)")
    return gdf.sort_values("slug").reset_index(drop=True)


def osm_slugs() -> dict[str, str]:
    """slug -> display name with diacritics, for the 25 OSM opštine."""
    gdf = osm_municipalities()
    return dict(zip(gdf["slug"], gdf["name"]))


def osm_masks(shape: tuple[int, int], transform) -> dict[str, "np.ndarray"]:
    """Boolean mask per OSM opština on a whole grid in layers.CRS (cell centre inside the polygon)."""
    from rasterio.features import geometry_mask

    gdf = osm_municipalities()
    return {row.slug: geometry_mask([row.geometry], out_shape=shape, transform=transform, invert=True) for row in gdf.itertuples()}


def build_boundaries(source: str = "osm") -> dict:
    if source == "osm":
        gdf = osm_municipalities("EPSG:4326")
    else:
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
    return {"type": "FeatureCollection", "features": features, "source": SOURCE_OSM if source == "osm" else SOURCE_GEOB}
