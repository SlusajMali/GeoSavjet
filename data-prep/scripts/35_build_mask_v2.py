"""Mask v2 (spec 2026-12-06 section 5, plan Task A3): two country-wide 20 m rasters on the grid of terrain_20m.tif.

  reason_20m.tif  uint8, 0 = none, else one reason code per masked cell (mask_v2.REASONS, first of PRIORITY wins)
  label_20m.tif   uint8, 0 = none, else one label code (mask_v2.LABELS, first in key order wins); a label never masks
  report.json     hectares per reason and label inside the country, hectares per national park, np_cost: the
                  WorldCover cropland (class 40) and OSM vineyards/orchards removed by reason 6, and the hectares of
                  town land kept gradable as plantation or as farmland (CORINE 2xx, OSM landuse=farmland)

Inputs: the files of 34_fetch_mask_sources.py (EPA registry, WIS Emerald, potential and water protection, PPCG
ppcg_namjena), the OSM pbf (multipolygons and lines), Overture/Microsoft building footprints, CORINE 2018. A missing or empty
input stops the build with exit code 2 before anything is written: the mask is never made without town land.
The grid is burned in bands of rows, so a band holds a few million cells, never the whole country per layer.

  35_build_mask_v2.py [--sources DIR] [--out DIR] [--band-rows N]
"""
import argparse
import json
import sys
import time
from pathlib import Path

import geopandas as gpd
import numpy as np
import pandas as pd
import pyogrio
import rasterio
import shapely
from affine import Affine
from rasterio.features import rasterize
from rasterio.windows import Window

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "data-prep"))

from geosavjet import layers, mask_v2 as mv, public_green as pg  # noqa: E402

SOURCES = layers.DATA_DIR / "raw" / "mask"
OUT = layers.DATA_DIR / "derived" / "mask_v2"
OVERTURE = layers.DATA_DIR / "raw" / "overture-buildings" / "mne_buildings.parquet"
PBF = pg.PBF
GRID = layers.RASTER_DIR / "terrain_20m.tif"
LANDCOVER = layers.RASTER_DIR / "landcover_20m.tif"
CROPLAND = 40  # ESA WorldCover class
# geometries are picked per band with this margin, so yard and apartment-ring distances near a band edge are right
MARGIN_M = 200
POLY_KEYS = ["amenity", "aeroway", "military", "landuse", "man_made", "leisure", "building", "tourism", "shop",
             "office"]
LINE_KEYS = ["highway", "railway", "waterway"]


def stop(message: str) -> None:
    print(message, file=sys.stderr, flush=True)
    raise SystemExit(2)


def need(path: Path, how: str) -> Path:
    if not path.exists():
        stop(f"mask v2 stopped, nothing written: {path} is missing ({how})")
    return path


def read_ppcg(sources: Path) -> tuple[gpd.GeoSeries, gpd.GeoSeries]:
    path = need(sources / "ppcg_namjena.gpkg",
                "run 34_fetch_mask_sources.py --only ppcg; it needs the eMapa session file")
    town, village = mv.ppcg_split(gpd.read_file(path).to_crs(layers.CRS))
    if town.empty or town.is_empty.all():
        stop(f"mask v2 stopped, nothing written: {path} holds no '{mv.TOWN_LAND}' (town building land)")
    return town, village


def read_gpkg(path: Path) -> gpd.GeoDataFrame:
    df = gpd.read_file(need(path, "run 34_fetch_mask_sources.py"))
    if df.empty:
        stop(f"mask v2 stopped, nothing written: {path} is empty")
    return df.to_crs(layers.CRS)


def read_osm_polygons(pbf: Path) -> gpd.GeoDataFrame:
    """Every polygon with one of POLY_KEYS or a power=* tag (plain layer read, see public_green.read_osm)."""
    where = " or ".join(f"{k} is not null" for k in POLY_KEYS) + """ or other_tags like '%"power"=>%'"""
    df = pyogrio.read_dataframe(pbf, layer="multipolygons", columns=POLY_KEYS + ["other_tags"], where=where)
    return df.set_crs(4326, allow_override=True).to_crs(layers.CRS)


def read_osm_lines(pbf: Path) -> gpd.GeoDataFrame:
    where = " or ".join(f"{k} is not null" for k in LINE_KEYS)
    df = pyogrio.read_dataframe(pbf, layer="lines", columns=LINE_KEYS + ["other_tags"], where=where)
    return df.set_crs(4326, allow_override=True).to_crs(layers.CRS)


def read_overture(path: Path, bounds: tuple[float, float, float, float]) -> gpd.GeoDataFrame:
    g = gpd.read_parquet(need(path, "Overture building download"), columns=["geometry", "sources"]).to_crs(layers.CRS)
    return g.cx[bounds[0]:bounds[2], bounds[1]:bounds[3]].reset_index(drop=True)


def overture_houses(overture: gpd.GeoDataFrame) -> gpd.GeoSeries:
    """Footprints of house size from other datasets than OpenStreetMap. OSM buildings are in the file too, and for
    them pg.classify already decides from the tags what is a house."""
    osm = overture["sources"].map(lambda s: s is not None and any(x["dataset"] == "OpenStreetMap" for x in s))
    return overture.geometry[~osm.astype(bool) & overture.area.between(*pg.SMALL_HOUSE_M2)]


def cat(*parts: gpd.GeoSeries) -> gpd.GeoSeries:
    return gpd.GeoSeries(pd.concat([gpd.GeoSeries(p.values, crs=layers.CRS) for p in parts], ignore_index=True),
                         crs=layers.CRS)


def pick(geoms: gpd.GeoSeries, area) -> gpd.GeoSeries:
    """The geometries that touch `area` (whole, never clipped)."""
    if len(geoms) == 0:
        return geoms
    return geoms.iloc[np.sort(geoms.sindex.query(area, predicate="intersects"))]


def ha(cells: int) -> float:
    return round(int(cells) * 400 / 10000, 1)


def burn_band(r0: int, h: int, width: int, transform: Affine, classes: dict, sources: dict, town: gpd.GeoSeries,
              labels: dict, plantations: gpd.GeoSeries | None = None, farmland: gpd.GeoSeries | None = None
              ) -> tuple[np.ndarray, np.ndarray, Affine, shapely.Polygon, np.ndarray, np.ndarray]:
    """(reason, label, band transform, picking area, plantation cells kept on town land, farmland cells kept on town
    land) for rows r0..r0+h-1 of the grid `transform`, `width` wide. With `farmland` (OSM landuse=farmland) given,
    the farmland cells are those polygons plus the CORINE agricultural areas (mask_v2.corine_farmland); without it
    no farmland rule runs."""
    shape = (h, width)
    t = transform * Affine.translation(0, r0)
    area = shapely.box(t.c - MARGIN_M, t.f + t.e * h - MARGIN_M, t.c + t.a * width + MARGIN_M, t.f + MARGIN_M)
    hard, candidates, yards = pg._green_parts({k: pick(v, area) for k, v in classes.items()}, shape, t)
    green = hard | (candidates & ~yards)  # build_mask and yard_cells in one pass
    town_here = pick(town, area)
    plant_here = pick(plantations, area) if plantations is not None else None
    farm = None
    if farmland is not None:
        farm = mv.corine_farmland(layers.load_corine(t, shape)["corine"]) | pg._burn(pick(farmland, area), shape, t)
    reason = mv.build_reason_raster({c: pick(g, area) for c, g in sources.items()}, town_here, yards, shape, t,
                                    green=green, plantations=plant_here, farmland=farm)
    kept = (mv.plantation_kept_cells(town_here, plant_here, yards, reason, shape, t) if plant_here is not None
            else np.zeros(shape, dtype=bool))
    farm_kept = (mv.town_kept_cells(town_here, farm, yards, reason, shape, t) & ~kept if farm is not None
                 else np.zeros(shape, dtype=bool))
    label = mv.burn_codes({c: pick(g, area) for c, g in labels.items()}, mv.LABEL_ORDER, shape, t)
    return reason, label, t, area, kept, farm_kept


def main(argv: list[str] | None = None) -> None:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--sources", type=Path, default=SOURCES)
    ap.add_argument("--out", type=Path, default=OUT)
    ap.add_argument("--band-rows", type=int, default=500)
    args = ap.parse_args(argv)
    t0 = time.time()

    # every input is checked before anything heavy runs or anything is written
    town, village = read_ppcg(args.sources)
    epa = read_gpkg(args.sources / "epa_protected.gpkg")
    emerald = read_gpkg(args.sources / "wis_emerald.gpkg")
    potential = read_gpkg(args.sources / "wis_potential.gpkg")
    water = read_gpkg(args.sources / "wis_water_protection.gpkg")
    for path, how in ((PBF, "OSM download"), (OVERTURE, "Overture building download"), (GRID, "raster export"),
                      (LANDCOVER, "raster export"), (layers.PLANTATIONS, "20_validate_crops.py"),
                      (layers.CORINE_TIF, "37_fetch_corine_hwsd.py")):
        need(path, how)

    with rasterio.open(GRID) as src:
        profile, height, width, transform = src.profile, src.height, src.width, src.transform
    bounds = (transform.c, transform.f + transform.e * height, transform.c + transform.a * width, transform.f)

    polys = read_osm_polygons(PBF)
    lines = read_osm_lines(PBF)
    overture = read_overture(OVERTURE, bounds)
    for what, n, path in (("OSM polygons", len(polys), PBF), ("OSM lines", len(lines), PBF),
                          ("Overture footprints", len(overture), OVERTURE)):
        if not n:
            stop(f"mask v2 stopped, nothing written: {what} are empty ({path})")
    plantations = gpd.read_file(layers.PLANTATIONS).to_crs(layers.CRS).geometry
    print(f"read: {len(polys)} OSM polygons, {len(lines)} OSM lines, {len(overture)} Overture footprints, "
          f"{len(town)} town and {len(village)} village PPCG polygons ({time.time() - t0:.0f} s)", flush=True)

    classes = pg.classify(polys)
    small = overture_houses(overture)
    classes["houses"] = cat(classes["houses"], small)  # spec 5.1 item 2: footprints of house size are houses
    reason6, label2 = mv.protected_split(epa)
    osm_reasons = mv.osm_reason_geoms(polys)
    farmland = mv.osm_farmland_geoms(polys)
    sources = {
        2: cat(polys.geometry[polys["building"].notna() | polys["landuse"].isin(pg.BUILT_LANDUSE)], overture.geometry),
        3: osm_reasons[3],
        4: osm_reasons[4],
        5: cat(mv.road_buffers(lines), mv.waterway_buffers(lines)),
        6: reason6,
    }
    labels = {1: village, 2: label2, 3: emerald.geometry, 4: potential.geometry,
              5: mv.osm_label_geoms(polys)[5], 6: water.geometry}
    parks = epa[epa["vrsta_zp"] == "Nacionalni park"]
    country = shapely.union_all(list(layers.municipality_geometries().values()))
    counts = {"OSM polygons": len(polys), "OSM lines": len(lines), "Overture footprints": len(overture),
              "Overture house-size footprints": len(small), **{f"classes {k}": len(v) for k, v in classes.items()},
              **{f"reason {c} geometries": len(g) for c, g in sources.items()},
              "town land polygons": len(town), "OSM farmland polygons": len(farmland),
              **{f"label {c} geometries": len(g) for c, g in labels.items()}}
    print(counts, flush=True)

    args.out.mkdir(parents=True, exist_ok=True)
    meta = {**profile, "count": 1, "dtype": "uint8", "nodata": None, "driver": "GTiff", "compress": "deflate",
            "tiled": True, "blockxsize": 512, "blockysize": 512}
    meta.pop("predictor", None)
    partial = {k: args.out / f"{k}_20m.partial.tif" for k in ("reason", "label")}
    reason_sum = np.zeros(256, dtype="int64")
    label_sum = np.zeros(256, dtype="int64")
    park_sum = np.zeros(len(parks) + 1, dtype="int64")
    crop_np = plant_np = kept_town = farm_town = 0
    with rasterio.open(partial["reason"], "w", **meta) as r_out, rasterio.open(partial["label"], "w", **meta) as l_out, \
            rasterio.open(LANDCOVER) as lc:
        for r0 in range(0, height, args.band_rows):
            h = min(args.band_rows, height - r0)
            shape = (h, width)
            reason, label, t, area, kept, farm_kept = burn_band(r0, h, width, transform, classes, sources, town,
                                                                labels, plantations, farmland)
            window = Window(0, r0, width, h)
            r_out.write(reason, 1, window=window)
            l_out.write(label, 1, window=window)

            inside = pg._burn([country], shape, t)
            reason_sum += np.bincount(reason[inside], minlength=256)
            label_sum += np.bincount(label[inside], minlength=256)
            kept_town += int(np.count_nonzero(kept & inside))
            farm_town += int(np.count_nonzero(farm_kept & inside))
            masked6 = (reason == 6) & inside
            if masked6.any():
                crop_np += int(np.count_nonzero(masked6 & (lc.read(1, window=window) == CROPLAND)))
                plant_np += int(np.count_nonzero(masked6 & pg._burn(pick(plantations, area), shape, t)))
                ids = [(g, i) for i, g in enumerate(parks.geometry, 1)]
                park_id = rasterize(ids, out_shape=shape, transform=t, fill=0, dtype="uint8")
                park_sum += np.bincount(park_id[inside], minlength=len(parks) + 1)
            print(f"rows {r0:5d}-{r0 + h:5d}: masked {np.count_nonzero(reason)}, labelled {np.count_nonzero(label)} "
                  f"({time.time() - t0:.0f} s)", flush=True)

    # label first: if either file is locked, the reason raster (the one that masks) stays the old one
    for k in ("label", "reason"):
        target = args.out / f"{k}_20m.tif"
        try:
            partial[k].replace(target)
        except OSError as e:
            done = "label_20m.tif is already new, " if k == "reason" else ""
            stop(f"mask v2 failed: cannot replace {target} ({e}). {done}reason_20m.tif and report.json are unchanged, "
                 f"the .partial.tif files are left in {args.out}. Close whatever holds the file and run again.")
    report = {
        "grid": str(GRID), "cell_m": 20, "area": "cells whose centre lies inside the 25 municipalities",
        "reason_ha": {f"{c} {n}": ha(reason_sum[c]) for c, n in mv.REASONS.items() if c in mv.PRIORITY},
        "reason_total_ha": ha(reason_sum[1:].sum()),
        "label_ha": {f"{c} {n}": ha(label_sum[c]) for c, n in mv.LABELS.items()},
        "national_park_ha": {name: ha(park_sum[i]) for i, name in enumerate(parks["nazivzpd"], 1)},
        "np_cost": {"worldcover_cropland_ha": ha(crop_np), "osm_vineyard_orchard_ha": ha(plant_np),
                    "note": "hectares removed by reason 6 (national parks and reserves)"},
        "plantations_kept_in_town_ha": ha(kept_town),
        "plantations_kept_note": "OSM vineyard/orchard cells on town building land that stay gradable (owner, 2026-12-06)",
        "farmland_kept_in_town_ha": ha(farm_town),
        "farmland_kept_note": "CORINE 2xx and OSM landuse=farmland cells on town building land that stay gradable, "
                              "plantation cells not counted again (owner, 2026-12-07)",
        "sources": counts,
        "seconds": round(time.time() - t0),
    }
    (args.out / "report.json").write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding="utf-8")
    print(json.dumps(report, ensure_ascii=False, indent=2), flush=True)


if __name__ == "__main__":
    main()
