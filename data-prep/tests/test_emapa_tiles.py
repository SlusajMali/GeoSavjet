import gzip
import importlib.util
import json
from pathlib import Path

import numpy as np
from pyproj import Transformer

SCRIPT = Path(__file__).resolve().parents[1] / "scripts" / "31_emapa_parcel_tiles.py"


def load():
    spec = importlib.util.spec_from_file_location("emapa31", SCRIPT)
    m = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(m)
    return m


def test_best_0_takes_every_s1_s2_cell_from_the_class_grid(tmp_path, monkeypatch):
    m = load()
    head = {"crs": "EPSG:32634", "x0": 340000.0, "y1": 4700000.0, "cell_m": 20, "width": 100, "height": 2}
    cls = np.full((2, 100), 4, dtype="uint8")
    cls[0, 0] = 1    # S1
    cls[1, 50] = 2   # S2, 1 km east
    cls[0, 99] = 3   # S3, 2 km east: never fetched
    d = tmp_path / "suit" / "sljiva"
    d.mkdir(parents=True)
    (d / "bar.json").write_text(json.dumps({**head, "zones": []}), encoding="utf-8")  # zone list empty, as if cut
    (d / "bar.class.bin.gz").write_bytes(gzip.compress(cls.tobytes()))
    monkeypatch.setattr(m, "DATA", tmp_path)

    to_ll = Transformer.from_crs("EPSG:32634", "EPSG:4326", always_xy=True)

    def corner_tiles(r, c):
        return {m.tile_of(*to_ll.transform(340000.0 + (c + dc) * 20, 4700000.0 - (r + dr) * 20))
                for dr in (0, 1) for dc in (0, 1)}

    got = m.tiles_for("bar", 0, ["suit"])
    assert got == corner_tiles(0, 0) | corner_tiles(1, 50)
    assert not corner_tiles(0, 99) & got
