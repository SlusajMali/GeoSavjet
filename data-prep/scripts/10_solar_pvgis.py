"""Fetch PVGIS (EU JRC, free public API, no key) reference values for the Solarni potencijal model.

Two point sets:
  validation  the 10 named places (Podgorica, Ulcinj, Bar, Kotor, Niksic, Zabljak, Pljevlja, Plav, Berane, Bijelo Polje)
  calibration 2 random land points per opstina (seeded), at least 6 km from every validation place
The model's cloud parameters are fitted on the calibration set ONLY, so the validation set is a real hold-out.
PVGIS call: fixed 30 deg tilt, facing south, 14 % system loss, DEM horizon on (its default), crystalline silicon.
Answers are cached as JSON in C:/geosavjet-data/raw/solar/pvgis (outside Git and OneDrive); nothing is overwritten.
"""
import json
import math
import sys
import time
from pathlib import Path

import numpy as np
import requests

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "data-prep"))
from geosavjet import layers  # noqa: E402

CACHE = layers.DATA_DIR / "raw" / "solar" / "pvgis"
POINTS = layers.DATA_DIR / "raw" / "solar" / "points.json"
URL = "https://re.jrc.ec.europa.eu/api/v5_2/PVcalc"

VALIDATION = {
    "Podgorica": (42.441, 19.263), "Ulcinj": (41.929, 19.212), "Bar": (42.094, 19.100), "Kotor": (42.425, 18.771),
    "Nikšić": (42.773, 18.944), "Žabljak": (43.154, 19.123), "Pljevlja": (43.357, 19.358), "Plav": (42.597, 19.945),
    "Berane": (42.842, 19.872), "Bijelo Polje": (43.037, 19.748),
}


def km(a, b):
    p = math.pi / 180
    h = math.sin((b[0] - a[0]) * p / 2) ** 2 + math.cos(a[0] * p) * math.cos(b[0] * p) * math.sin((b[1] - a[1]) * p / 2) ** 2
    return 12742 * math.asin(math.sqrt(h))


def calibration_points() -> list[tuple[str, float, float]]:
    import rasterio
    from pyproj import Transformer
    with rasterio.open(layers.RASTER_DIR / "terrain.tif") as t:
        dem, tr = t.read(1), t.transform
    masks = layers.municipality_masks(dem.shape, tr)
    inv = Transformer.from_crs(layers.CRS, "EPSG:4326", always_xy=True)
    rng = np.random.default_rng(20261031)
    out = []
    for slug, m in masks.items():
        rows, cols = np.where(m & ~np.isnan(dem))
        got = 0
        while got < 2:
            i = int(rng.integers(len(rows)))
            x, y = tr * (cols[i] + 0.5, rows[i] + 0.5)
            lon, lat = inv.transform(x, y)
            if all(km((lat, lon), v) >= 6 for v in VALIDATION.values()) and all(km((lat, lon), (c[1], c[2])) >= 3 for c in out):
                out.append((f"{slug}_{got + 1}", round(lat, 4), round(lon, 4)))
                got += 1
    return out


def fetch(lat: float, lon: float) -> dict:
    f = CACHE / f"{lat:.4f}_{lon:.4f}.json"
    if f.exists():
        return json.loads(f.read_text(encoding="utf-8"))
    r = requests.get(URL, params=dict(lat=lat, lon=lon, peakpower=1, loss=14, angle=30, aspect=0, outputformat="json"), timeout=60)
    r.raise_for_status()
    data = r.json()
    f.write_text(json.dumps(data), encoding="utf-8")
    time.sleep(0.3)
    return data


def main():
    CACHE.mkdir(parents=True, exist_ok=True)
    pts = {"validation": [(n, la, lo) for n, (la, lo) in VALIDATION.items()], "calibration": calibration_points()}
    if not POINTS.exists():
        POINTS.write_text(json.dumps(pts, ensure_ascii=False, indent=1), encoding="utf-8")
    pts = json.loads(POINTS.read_text(encoding="utf-8"))
    for kind, lst in pts.items():
        for name, lat, lon in lst:
            d = fetch(lat, lon)
            tot = d["outputs"]["totals"]["fixed"]
            print(f"{kind:11s} {name:18s} {lat:.3f} {lon:.3f} elev {d['inputs']['location']['elevation']:6.0f} m  E_y {tot['E_y']:7.1f}  H(i)_y {tot['H(i)_y']:7.1f}")


if __name__ == "__main__":
    main()
