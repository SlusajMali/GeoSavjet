r"""Export GHSL built-up volume (GHS-BUILT-V, release P2023A, epoch 2020) on our 100 m master grid.

Source: European Commission, Joint Research Centre, GHS-BUILT-V R2023A (Pesaresi M., Politis P., 2023,
GHS-BUILT-V R2023A - GHS built-up volume grids derived from joint assessment of Sentinel-2, Landsat, and global
DEM data, multitemporal (1975-2030); Earth Engine asset JRC/GHSL/P2023A/GHS_BUILT_V/2020). Free, CC BY 4.0.
Why: WorldPop spreads people by building footprints, so ten-storey blocks hold as many people as houses. Volume
knows about height, so the census total of each opština is spread by RESIDENTIAL volume (total minus non-residential).

Writes: C:\geosavjet-data\raw\population\ghsl_built_v_2020.tif, bands built_volume_total, built_volume_nres (m3 per
100 m cell, EPSG:32634, same grid as terrain.tif). Earth Engine resamples the 100 m Mollweide grid to ours (nearest).
"""
import importlib.util
import os
import sys
from pathlib import Path

import ee
import numpy as np
from dotenv import load_dotenv
from shapely.geometry import box

ROOT = Path(__file__).resolve().parents[2]
load_dotenv(ROOT / ".env")
DATA = Path(os.environ.get("DATA_DIR", r"C:\geosavjet-data"))
DEST = DATA / "raw" / "population" / "ghsl_built_v_2020.tif"

spec = importlib.util.spec_from_file_location("exp", ROOT / "data-prep" / "scripts" / "02_export_raster.py")
exp = importlib.util.module_from_spec(spec)
spec.loader.exec_module(exp)


def main():
    if DEST.exists():
        sys.exit(f"{DEST} already exists, remove it first")
    ee.Initialize(project=os.environ["EE_PROJECT"])
    country, x0, y1, width, height = exp.master_grid()
    image = ee.Image("JRC/GHSL/P2023A/GHS_BUILT_V/2020").select(["built_volume_total", "built_volume_nres"]).toFloat()
    T, C = exp.TILE, exp.CELL
    grid = np.full((2, height, width), np.nan, dtype="float32")
    cache_dir = DATA / "raw" / "population" / "_ghsl_tiles"
    cache_dir.mkdir(parents=True, exist_ok=True)
    todo = []
    for row in range(int(np.ceil(height / T))):
        for col in range(int(np.ceil(width / T))):
            tx, ty = x0 + col * T * C, y1 - row * T * C
            if box(tx, ty - T * C, tx + T * C, ty).intersects(country):
                todo.append((row, col))
    for i, (row, col) in enumerate(todo, 1):
        w, h = min(T, width - col * T), min(T, height - row * T)
        cache = cache_dir / f"{row}_{col}.npy"
        if cache.exists():
            arr = np.load(cache)
        else:
            arr = exp.fetch_tile(image, x0, y1, col, row, w, h, 1, 0)
            np.save(cache, arr)
        grid[:, row * T: row * T + h, col * T: col * T + w] = arr
        print(f"   tile {i}/{len(todo)}", end="\r", flush=True)
    print()
    exp.write_tif(DEST, grid, ["built_volume_total", "built_volume_nres"], x0, y1, C)
    print(f"total volume {np.nansum(grid[0]) / 1e6:,.0f} million m3, non-residential {np.nansum(grid[1]) / 1e6:,.0f}")


if __name__ == "__main__":
    main()
