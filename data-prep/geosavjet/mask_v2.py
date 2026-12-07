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

from geosavjet import public_green as pg

REASONS = {1: "javno_zelenilo", 2: "zgrade", 3: "groblje_crkva", 4: "ustanova_tehnicko", 5: "put_pruga",
           6: "nacionalni_park_rezervat", 7: "gradsko_gradjevinsko", 8: "satelit_voda_izgradjeno"}
PRIORITY = (6, 7, 3, 4, 1, 2, 5)
LABELS = {1: "seosko_gradjevinsko", 2: "park_prirode_spomenik", 3: "emerald", 4: "potencijalno_zasticeno",
          5: "manastir", 6: "zona_izvorista"}
LABEL_ORDER = tuple(LABELS)  # burn order of the label codes: the first one covering a cell wins

# carriageway width in metres per OSM highway class (mask-sources 1.4 class medians; motorway/trunk/primary = 2 lanes
# x 3.5 m, lane width procjena). The buffer is half the width plus 1 m (Zakon o putevima Član 2 tač. 31).
ROAD_WIDTH_M = {"motorway": 7.0, "trunk": 7.0, "primary": 7.0, "secondary": 4.5, "tertiary": 4.0,
                "residential": 3.0, "unclassified": 3.0, "service": 3.0, "track": 2.5}
RAIL_WIDTH_M = 3.0  # procjena
RAILWAYS = ("rail", "narrow_gauge", "light_rail")  # tracks in use; abandoned, disused and razed lines are not cut
ROAD_EDGE_M = 1.0
ROAD_MAX_WIDTH_M = 30.0  # a larger OSM width tag is taken as a mistake and clipped (procjena)
UNDERGROUND = ("yes", "building_passage", "culvert")  # tunnel=*: the land above stays

# spec 5.1 item 1. amenity=monastery is a label (many monasteries farm), never a reason. landuse=cemetery and
# landuse=religious are graveyards and church grounds too (orchestrator, 2026-12-06), not public green.
GRAVES_CHURCH = {"amenity": ("grave_yard", "place_of_worship"), "landuse": ("cemetery", "religious")}
INSTITUTION_TECHNICAL = {
    "amenity": ("school", "kindergarten", "university", "college", "hospital", "clinic", "prison", "police",
                "fire_station", "townhall", "marketplace", "bus_station", "parking", "fuel"),
    "aeroway": ("aerodrome", "apron", "runway", "helipad"),
    "landuse": ("brownfield",),
    "man_made": ("wastewater_plant", "works", "tailings_pond"),
    "power": ("substation", "plant", "switchgear", "generator"),
}
MONASTERY = {"amenity": ("monastery",)}
WATERWAYS = ("river", "canal")  # spec 5.1 item 4; streams, drains and ditches are not cut

# EPA registry (data.gov.me) categories, field vrsta_zp. Spec 5.1 item 5 and 5.2.
NP_RESERVE = ("Nacionalni park", "Strogi rezervat prirode", "Posebni rezervat prirode")
PARK_MONUMENT = ("Park prirode", "Spomenik prirode", "Predio izuzetnih odlika")
# PPCG 2040 ppcg_namjena classes (eMapa field Pravilnik, written as klasa by 34_fetch_mask_sources.py)
TOWN_LAND = "Građevinsko područje naselja - gradske površine"
VILLAGE_LAND = "Građevinsko područje naselja - seoske površine"
# Farmland that stays gradable on town land (owner, 2026-12-07: "the very obvious lands for planting that can be seen
# must be graded"): CORINE 2018 agricultural areas (classes 211-244; the CORINE minimum mapping unit is 25 ha, so these
# are whole fields, never a garden between houses) and OSM landuse=farmland. Built cells inside them are still removed
# by the build's satellite check (reason 8: built-up share or OSM urban area).
CORINE_FARMLAND = (200, 300)  # class codes from 200 up to, not including, 300
OSM_FARMLAND = {"landuse": ("farmland",)}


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
    military=* except no/none, brownfield, works, power plants and substations) from OSM polygons."""
    military = ~_tag(df_polys, "military").isin(("", "no", "none"))
    institution = _matches(df_polys, INSTITUTION_TECHNICAL) | military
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
    `width` tag (at most ROAD_MAX_WIDTH_M), else from ROAD_WIDTH_M (RAIL_WIDTH_M for railways); a *_link takes its
    parent class. Highway classes outside ROAD_WIDTH_M (paths, footways, ...), tunnels and covered ways are not
    buffered. The index of the result is the row position in `lines`."""
    lines = lines.reset_index(drop=True)  # OSM extracts concatenated by the caller can repeat index values
    # a *_link road (slip road, ramp) has the width of its parent class
    default = _tag(lines, "highway").str.replace(r"_link$", "", regex=True).map(ROAD_WIDTH_M)
    default = default.where(default.notna(), _tag(lines, "railway").isin(RAILWAYS).map({True: RAIL_WIDTH_M}))
    keep = default.notna() & ~_tag(lines, "tunnel").isin(UNDERGROUND) & (_tag(lines, "covered") != "yes")
    width = _width(lines).clip(upper=ROAD_MAX_WIDTH_M).fillna(default)[keep]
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


def waterway_buffers(lines: gpd.GeoDataFrame) -> gpd.GeoSeries:
    """River and canal lines with a numeric OSM `width`, buffered by half of it. Untagged lines are left out: the
    wide rivers are mapped as water polygons, which WorldCover water already removes."""
    width = _width(lines)
    keep = _tag(lines, "waterway").isin(WATERWAYS) & width.notna()
    return gpd.GeoSeries(lines.geometry[keep].buffer(width[keep].to_numpy() / 2), crs=lines.crs)


def protected_split(epa: gpd.GeoDataFrame) -> tuple[gpd.GeoSeries, gpd.GeoSeries]:
    """(reason 6, label 2) from the EPA registry: national parks and strict or special reserves are masked; parks of
    nature, natural monuments and outstanding landscapes are only labelled."""
    kind = epa["vrsta_zp"].astype("object").fillna("")
    return epa.geometry[kind.isin(NP_RESERVE)], epa.geometry[kind.isin(PARK_MONUMENT)]


def _repair(geoms: gpd.GeoSeries) -> gpd.GeoSeries:
    """make_valid, keeping only the area parts (a self-crossing ring can come back with stray lines)."""
    valid = geoms.make_valid()
    return valid.where(valid.geom_type.isin(["Polygon", "MultiPolygon"]), valid.buffer(0))


def ppcg_split(ppcg: gpd.GeoDataFrame) -> tuple[gpd.GeoSeries, gpd.GeoSeries]:
    """(town building land, village building land) from PPCG ppcg_namjena, geometries repaired."""
    klasa = ppcg["klasa"].astype("object").fillna("")
    return _repair(ppcg.geometry[klasa == TOWN_LAND]), _repair(ppcg.geometry[klasa == VILLAGE_LAND])


def corine_farmland(corine: np.ndarray) -> np.ndarray:
    """True where the CORINE class is an agricultural area (CORINE_FARMLAND); NaN (no coverage) is False."""
    c = np.nan_to_num(np.asarray(corine, dtype="float64"), nan=0.0)
    return (c >= CORINE_FARMLAND[0]) & (c < CORINE_FARMLAND[1])


def osm_farmland_geoms(df_polys: gpd.GeoDataFrame) -> gpd.GeoSeries:
    """OSM landuse=farmland polygons (OSM_FARMLAND)."""
    return df_polys.geometry[_matches(df_polys, OSM_FARMLAND)]


def build_reason_raster(sources: dict[int, gpd.GeoSeries], town_land: gpd.GeoSeries, yards: np.ndarray,
                        shape: tuple[int, int], transform: Affine, green: np.ndarray | None = None,
                        plantations: gpd.GeoSeries | None = None, farmland: np.ndarray | None = None) -> np.ndarray:
    """uint8 reason codes (0 = none), first code of PRIORITY wins. `sources` holds polygons per code (2 buildings and
    built land use, 3, 4, 5 road/rail/river buffers, 6); `town_land` is code 7 except on `yards` (house yards stay,
    2026-12-02 rule), on `plantations` (OSM vineyards and orchards, owner 2026-12-06: they stay rated) and on the
    `farmland` cells (bool grid: CORINE agricultural areas and OSM farmland, owner 2026-12-07); `green` is
    public_green.build_mask on the same grid (code 1). Only code 7 gives way to a plantation or a field: any other
    reason on the cell stays."""
    by_code = {c: pg._burn(g, shape, transform) for c, g in sources.items() if c in PRIORITY and c != 7}
    by_code[7] = pg._burn(town_land, shape, transform) & ~yards
    if plantations is not None and len(plantations):
        by_code[7] &= ~pg._burn(plantations, shape, transform)
    if farmland is not None:
        by_code[7] &= ~farmland
    if green is not None:
        by_code[1] = by_code[1] | green if 1 in by_code else green
    out = np.zeros(shape, dtype="uint8")
    for code in reversed(PRIORITY):  # later writes win, so the first code of PRIORITY goes last
        if code in by_code:
            out[by_code[code]] = code
    return out


def plantation_kept_cells(town_land: gpd.GeoSeries, plantations: gpd.GeoSeries, yards: np.ndarray, reason: np.ndarray,
                          shape: tuple[int, int], transform: Affine) -> np.ndarray:
    """Cells that town land would have masked (code 7) and the plantation rule keeps: town land and plantation, not a
    yard, and no reason left on them in `reason`."""
    if not len(plantations):
        return np.zeros(shape, dtype=bool)
    return town_kept_cells(town_land, pg._burn(plantations, shape, transform), yards, reason, shape, transform)


def town_kept_cells(town_land: gpd.GeoSeries, keep: np.ndarray, yards: np.ndarray, reason: np.ndarray,
                    shape: tuple[int, int], transform: Affine) -> np.ndarray:
    """Cells that town land would have masked (code 7) and the bool grid `keep` lets stay: town land and `keep`, not a
    yard, and no reason left on them in `reason`."""
    return pg._burn(town_land, shape, transform) & keep & ~yards & (reason == 0)
