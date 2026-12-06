"""Public green (owner decision 2026-12-02): parks, pitches, cemeteries, grass and the green around apartment
blocks, from OSM. The finished suitability results are cut with this mask; no score is computed again.

House yards stay. A cell of the apartment ring that lies nearer to a house than to the apartment building is a
yard, and so is a cell of OSM grass or garden within YARD_M of a house."""
from pathlib import Path

import geopandas as gpd
import numpy as np
import pandas as pd
import pyogrio
import shapely
from affine import Affine
from rasterio.features import rasterize

from geosavjet import layers
from geosavjet.outputs import MAX_ZONES_IN_JSON, NODATA
from geosavjet.zones import _TO_LONLAT, GOOD_THRESHOLD, TO_UTM, find_zones, label_blocks

PBF = layers.DATA_DIR / "raw" / "osm" / "montenegro-latest.osm.pbf"
LEISURE = ("park", "garden", "pitch", "playground", "sports_centre", "stadium", "track", "recreation_ground",
           "golf_course", "common", "schoolyard", "water_park")
LANDUSE = ("grass", "village_green", "cemetery", "religious", "education", "recreation_ground", "flowerbed", "landfill")
HOUSES = ("house", "detached", "semidetached_house", "bungalow", "terrace", "farm", "cabin", "hut")
APARTMENT_RING_M = 30
APARTMENT_LEVELS = 4  # a residential building with at least this many levels counts as an apartment block
SMALL_HOUSE_M2 = (50, 250)  # most houses are building=yes without levels; this footprint reads as a house
YARD_M = 15
# built-up land (owner decision 2026-12-02, task 11): every building footprint plus these land uses; residential
# land, yards and gardens are never cut
BUILT_LANDUSE = ("industrial", "commercial", "retail", "construction", "quarry", "military", "railway", "garages")


def _tag(other: pd.Series, key: str) -> pd.Series:
    return other.astype("object").fillna("").astype(str).str.extract(f'"{key}"=>"([^"]*)"')[0]


def read_osm(pbf: Path = PBF) -> gpd.GeoDataFrame:
    """Buildings, leisure and landuse polygons in EPSG:32634. A plain layer read, never sql_dialect="SQLITE": that
    reader drops every polygon drawn as a closed way (2700 polygons come back instead of about 290 thousand)."""
    df = pyogrio.read_dataframe(
        pbf, layer="multipolygons",
        columns=["leisure", "landuse", "building", "amenity", "tourism", "shop", "office", "other_tags"],
        where="leisure is not null or landuse is not null or building is not null")
    return df.set_crs(4326, allow_override=True).to_crs(layers.CRS)


def classify(df: gpd.GeoDataFrame) -> dict[str, gpd.GeoSeries]:
    """hard: always public; soft: grass and gardens (a yard inside them stays); apartments; houses."""
    other = df["other_tags"]
    levels = pd.to_numeric(_tag(other, "building:levels"), errors="coerce")
    private_garden = (df["leisure"] == "garden") & (
        _tag(other, "access").eq("private") | _tag(other, "garden:type").isin(["private", "residential"])
        | _tag(other, "garden:style").eq("kitchen"))
    wanted = (df["leisure"].isin(LEISURE) | df["landuse"].isin(LANDUSE)) & ~private_garden
    hard = (df["leisure"].isin([x for x in LEISURE if x != "garden"])
            | df["landuse"].isin([x for x in LANDUSE if x != "grass"]))
    b = df["building"]
    # building=yes of 4+ levels with no other use mapped is an apartment block in practice
    other_use = df[["amenity", "tourism", "shop", "office", "leisure"]].notna().any(axis=1)
    apartments = (b == "apartments") | ((levels >= APARTMENT_LEVELS) & ((b == "residential") | ((b == "yes") & ~other_use)))
    small = df.geometry.area.between(*SMALL_HOUSE_M2)
    low = levels < APARTMENT_LEVELS
    houses = b.isin(HOUSES) | ((b == "yes") & ~other_use & (low | (levels.isna() & small))) | ((b == "residential") & low)
    return {"hard": df.geometry[wanted & hard], "soft": df.geometry[wanted & ~hard],
            "apartments": df.geometry[apartments], "houses": df.geometry[houses & ~apartments]}


def built_mask(df: gpd.GeoDataFrame, shape: tuple[int, int], transform: Affine) -> np.ndarray:
    """True where the centre of the cell lies on a building footprint or on built-up land use (BUILT_LANDUSE)."""
    return _burn(df.geometry[df["building"].notna() | df["landuse"].isin(BUILT_LANDUSE)], shape, transform)


def _burn(geoms, shape: tuple[int, int], transform: Affine) -> np.ndarray:
    """True where the centre of the cell lies inside a polygon."""
    geoms = [g for g in geoms if g is not None and not g.is_empty]
    if not geoms:
        return np.zeros(shape, dtype=bool)
    return rasterize(((g, 1) for g in geoms), out_shape=shape, transform=transform, fill=0, dtype="uint8").astype(bool)


def _distance(cells: np.ndarray, transform: Affine, geoms: gpd.GeoSeries) -> np.ndarray:
    """Metres from each True cell centre (np.nonzero order) to the nearest of `geoms`; inf when there are none."""
    r, c = np.nonzero(cells)
    out = np.full(len(r), np.inf)
    if len(geoms) == 0 or len(r) == 0:
        return out
    pts = shapely.points(transform.c + (c + 0.5) * transform.a, transform.f + (r + 0.5) * transform.e)
    (i, _), d = gpd.GeoSeries(geoms.values).sindex.nearest(pts, return_all=False, return_distance=True)
    out[i] = d
    return out


def _green_parts(classes: dict[str, gpd.GeoSeries], shape: tuple[int, int],
                 transform: Affine) -> tuple[np.ndarray, np.ndarray, np.ndarray]:
    """(hard, candidates, yards): always-public cells, the grass/garden and apartment-ring cells that may be public,
    and the candidate cells kept as house yards."""
    hard = _burn(classes["hard"], shape, transform)
    soft = _burn(classes["soft"], shape, transform) & ~hard
    soft_yard = soft.copy()
    soft_yard[soft] = _distance(soft, transform, classes["houses"]) < YARD_M
    ring = _burn(classes["apartments"].buffer(APARTMENT_RING_M), shape, transform) & ~hard & ~(soft & ~soft_yard)
    ring_yard = ring.copy()
    ring_yard[ring] = _distance(ring, transform, classes["apartments"]) > _distance(ring, transform, classes["houses"])
    # a grass yard inside an apartment ring is cut when the apartment block is nearer than the house
    yards = (soft_yard & ~(ring & ~ring_yard)) | ring_yard
    return hard, soft | ring, yards


def yard_cells(classes: dict[str, gpd.GeoSeries], shape: tuple[int, int], transform: Affine) -> np.ndarray:
    """True on house yards: grass or garden cells within YARD_M of a house, and apartment-ring cells nearer a house
    than an apartment block. Town building land (mask v2) keeps these cells too."""
    return _green_parts(classes, shape, transform)[2]


def build_mask(classes: dict[str, gpd.GeoSeries], shape: tuple[int, int], transform: Affine) -> np.ndarray:
    """True on public green, one value per cell (cell centre rule)."""
    hard, candidates, yards = _green_parts(classes, shape, transform)
    return hard | (candidates & ~yards)


def block_majority(mask: np.ndarray, k: int = 5) -> np.ndarray:
    """Coarse cells with more than half of their k x k fine cells in the mask (13 of 25, the rule of the canyon)."""
    h, w = mask.shape[0] // k, mask.shape[1] // k
    return mask[:h * k, :w * k].reshape(h, k, w, k).sum(axis=(1, 3)) >= k * k // 2 + 1


def cut(q: np.ndarray, mask: np.ndarray) -> np.ndarray:
    """uint8 scores with "no data" on every masked cell; every other cell is untouched."""
    return np.where(mask, np.uint8(NODATA), q)


def as_scores(q: np.ndarray) -> np.ndarray:
    return np.where(q == NODATA, np.nan, q.astype("float64"))


def _key(z: dict) -> tuple:
    return z["cells"], tuple(z["centroid_lonlat"]), tuple(z["bbox_lonlat"])


def zones_of(q: np.ndarray, transform: Affine, min_area_m2: int, block_cells: int,
             factors: dict | None = None, n_clear=None, last_day=None) -> list[dict]:
    """find_zones on a shipped grid (rounded scores, the ones the browser labels)."""
    none = np.zeros(q.shape)
    return find_zones(as_scores(q), factors or {}, none if n_clear is None else n_clear,
                      none if last_day is None else last_day, q != NODATA, transform,
                      min_area_m2=min_area_m2, block_cells=block_cells)


def recut_zones(old_q: np.ndarray, new_q: np.ndarray, listed: list[dict], transform: Affine,
                min_area_m2: int, block_cells: int) -> tuple[list[dict], int]:
    """(zones for the JSON, true number of zones) after the cut. An uncut zone keeps every value. A piece of a cut
    zone gets its own size, scores, centre, box and confidence, and keeps the factor means, shares and values of the
    zone it came from. A zone the build did not list (over MAX_ZONES_IN_JSON) has no factor means, so its pieces
    stay unlisted."""
    labels, n = label_blocks((old_q != NODATA) & (old_q >= GOOD_THRESHOLD), block_cells)
    number = {"zone": labels.astype("float64")}
    parents: dict[int, dict] = {}
    by_key = {_key(z): z for z in listed}
    for z in zones_of(old_q, transform, min_area_m2, block_cells, number):
        if _key(z) in by_key:
            parents[int(z["factor_means"]["zone"])] = by_key[_key(z)]
    if len(parents) != len(listed):
        raise ValueError(f"{len(listed)} zones in the JSON, {len(parents)} of them found in the grid")
    clear, day = np.zeros(n + 1), np.zeros(n + 1)
    for label, z in parents.items():
        clear[label], day[label] = z["mean_n_clear"], z["newest_image_day"] or 0
    pieces = zones_of(new_q, transform, min_area_m2, block_cells, number, clear[labels], day[labels])
    out = []
    for p in pieces:
        parent = parents.get(int(p["factor_means"]["zone"]))
        if parent is None:
            continue
        if p["cells"] == parent["cells"]:
            out.append(dict(parent))
            continue
        z = {**parent, **{k: p[k] for k in ("cells", "area_m2", "mean_score", "centroid_lonlat", "bbox_lonlat", "confidence")}}
        z["max_score"] = min(p["max_score"], parent["max_score"])
        out.append(z)
    out.sort(key=lambda z: z["id"])  # equal products keep the order of the build
    out.sort(key=lambda z: z["mean_score"] * z["area_m2"], reverse=True)
    out = out[:MAX_ZONES_IN_JSON]
    for rank, z in enumerate(out, 1):
        z["id"] = rank
    return out, len(pieces)


def cell_of(lonlat, transform: Affine) -> tuple[int, int]:
    x, y = TO_UTM.transform(*lonlat)
    return int((transform.f - y) // -transform.e), int((x - transform.c) // transform.a)


def move_centres(zones: list[dict], mask: np.ndarray, new_q: np.ndarray, transform: Affine, block_cells: int) -> int:
    """A zone that curves around a park can have its centre of mass on the park: the centre moves to the nearest cell
    of the zone. The browser links zones within about 250 m, far more than this shift. Returns how many moved."""
    stuck = [z for z in zones if mask[cell_of(z["centroid_lonlat"], transform)]]
    if not stuck:
        return 0
    labels, _ = label_blocks((new_q != NODATA) & (new_q >= GOOD_THRESHOLD), block_cells)
    number = {"zone": labels.astype("float64")}
    found = {_key(z): int(z["factor_means"]["zone"]) for z in zones_of(new_q, transform, 0, block_cells, number)}
    for z in stuck:
        row, col = cell_of(z["centroid_lonlat"], transform)
        r, c = np.nonzero(labels == found[_key(z)])
        k = int(np.argmin((r - row) ** 2 + (c - col) ** 2))
        lon, lat = _TO_LONLAT.transform(transform.c + (c[k] + 0.5) * transform.a, transform.f + (r[k] + 0.5) * transform.e)
        z["centroid_lonlat"] = [round(lon, 5), round(lat, 5)]
    return len(stuck)
