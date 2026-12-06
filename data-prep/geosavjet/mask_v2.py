"""Mask v2 (spec 2026-12-06 section 5): one reason code per masked cell and one label code per labelled cell.

A cell is masked for one reason only. Where reasons overlap (a graveyard inside a national park, a road through a
park) the first code of PRIORITY that covers the cell centre wins, so the popup always names one reason. Code 8
(satellite water or built share) is set by the suitability build, not here. Labels follow the same first-match rule
in the key order of LABELS; a label never removes a cell."""
import re

import geopandas as gpd
import numpy as np
import pandas as pd
from affine import Affine
from rasterio.features import rasterize

REASONS = {1: "javno_zelenilo", 2: "zgrade", 3: "groblje_crkva", 4: "ustanova_tehnicko", 5: "put_pruga",
           6: "nacionalni_park_rezervat", 7: "gradsko_gradjevinsko", 8: "satelit_voda_izgradjeno"}
PRIORITY = (6, 7, 3, 4, 1, 2, 5)
LABELS = {1: "seosko_gradjevinsko", 2: "park_prirode_spomenik", 3: "emerald", 4: "potencijalno_zasticeno",
          5: "manastir", 6: "zona_izvorista"}

# carriageway width in metres per OSM highway class (mask-sources 1.4 class medians; motorway/trunk/primary = 2 lanes
# x 3.5 m, lane width procjena). The buffer is half the width plus 1 m (Zakon o putevima Član 2 tač. 31).
ROAD_WIDTH_M = {"motorway": 7.0, "trunk": 7.0, "primary": 7.0, "secondary": 4.5, "tertiary": 4.0,
                "residential": 3.0, "unclassified": 3.0, "service": 3.0, "track": 2.5}
RAIL_WIDTH_M = 3.0  # procjena
RAILWAYS = ("rail", "narrow_gauge", "light_rail")  # tracks in use; abandoned, disused and razed lines are not cut
ROAD_EDGE_M = 1.0

# spec 5.1 item 1. amenity=monastery is a label (many monasteries farm), never a reason.
GRAVES_CHURCH = {"amenity": ("grave_yard", "place_of_worship")}
INSTITUTION_TECHNICAL = {
    "amenity": ("school", "kindergarten", "university", "college", "hospital", "clinic", "prison", "police",
                "fire_station", "townhall", "marketplace", "bus_station", "parking", "fuel"),
    "aeroway": ("aerodrome", "apron", "runway", "helipad"),
    "landuse": ("brownfield",),
    "man_made": ("wastewater_plant", "works", "tailings_pond"),
    "power": ("substation", "plant", "switchgear", "generator"),
}
MONASTERY = {"amenity": ("monastery",)}


def _tag(df: pd.DataFrame, key: str) -> pd.Series:
    """The value of an OSM key: its own column when the reader made one, else parsed from other_tags ("" when
    absent). A non-empty column value wins over other_tags."""
    out = pd.Series("", index=df.index, dtype="object")
    if "other_tags" in df:
        parsed = df["other_tags"].astype("object").fillna("").astype(str).str.extract(
            f'"{re.escape(key)}"=>"([^"]*)"')[0]
        out = parsed.fillna("")
    if key in df:
        own = df[key].astype("object").fillna("").astype(str)
        out = own.where(own != "", out)
    return out


def _matches(df: pd.DataFrame, tags: dict[str, tuple[str, ...]]) -> pd.Series:
    hit = pd.Series(False, index=df.index)
    for key, values in tags.items():
        hit |= _tag(df, key).isin(values)
    return hit


def osm_reason_geoms(df_polys: gpd.GeoDataFrame) -> dict[int, gpd.GeoSeries]:
    """Codes 3 (graveyard, church grounds) and 4 (institution or technical land: schools, hospitals, airports, any
    military=*, brownfield, works, power plants and substations) from OSM polygons."""
    institution = _matches(df_polys, INSTITUTION_TECHNICAL) | (_tag(df_polys, "military") != "")
    return {3: df_polys.geometry[_matches(df_polys, GRAVES_CHURCH)], 4: df_polys.geometry[institution]}


def osm_label_geoms(df_polys: gpd.GeoDataFrame) -> dict[int, gpd.GeoSeries]:
    """Label 5 (monastery estate) from OSM polygons."""
    return {5: df_polys.geometry[_matches(df_polys, MONASTERY)]}


def _width(df: pd.DataFrame) -> pd.Series:
    """Numeric OSM width in metres ("10", "7.5", "6,5", "12 m"); NaN when absent or not a plain metre value."""
    raw = _tag(df, "width").str.strip().str.extract(r"^(\d+(?:[.,]\d+)?)\s*(?:m)?$")[0]
    w = pd.to_numeric(raw.str.replace(",", ".", regex=False), errors="coerce")
    return w.where(w > 0)


def road_buffers(lines: gpd.GeoDataFrame) -> gpd.GeoSeries:
    """Road and railway lines buffered by half their width plus ROAD_EDGE_M. The width comes from a numeric OSM
    `width` tag, else from ROAD_WIDTH_M (RAIL_WIDTH_M for railways). Highway classes outside ROAD_WIDTH_M (paths,
    footways, links, ...) are not buffered. Keeps the index of the buffered lines."""
    default = _tag(lines, "highway").map(ROAD_WIDTH_M)
    default = default.where(default.notna(), _tag(lines, "railway").isin(RAILWAYS).map({True: RAIL_WIDTH_M}))
    keep = default.notna()
    width = _width(lines).where(keep).fillna(default)[keep]
    return gpd.GeoSeries(lines.geometry[keep].buffer(width.to_numpy() / 2 + ROAD_EDGE_M), crs=lines.crs)


def burn_codes(geoms_by_code: dict[int, gpd.GeoSeries], order: tuple[int, ...], shape: tuple[int, int],
               transform: Affine) -> np.ndarray:
    """uint8 grid, 0 = none. A cell takes the first code of `order` whose geometry covers its centre; codes not in
    `order` are ignored."""
    shapes = []
    for code in reversed(order):  # later shapes overwrite earlier ones, so the first code goes last
        for g in geoms_by_code.get(code, []):
            if g is not None and not g.is_empty:
                shapes.append((g, code))
    if not shapes:
        return np.zeros(shape, dtype="uint8")
    return rasterize(shapes, out_shape=shape, transform=transform, fill=0, dtype="uint8")
