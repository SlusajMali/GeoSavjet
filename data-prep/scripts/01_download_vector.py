"""Download the vector-segment source data into DATA_DIR/raw.

OSM extract (Geofabrik), municipality borders (geoBoundaries ADM1),
population grids (WorldPop 2020, 100 m). Files already downloaded are skipped.
"""
import os
from pathlib import Path

import requests
from dotenv import load_dotenv

ROOT = Path(__file__).resolve().parents[2]
load_dotenv(ROOT / ".env")
RAW = Path(os.environ.get("DATA_DIR", r"C:\geosavjet-data")) / "raw"

OSM_URL = "https://download.geofabrik.de/europe/montenegro-latest.osm.pbf"
GEOBOUNDARIES_API = "https://www.geoboundaries.org/api/current/gbOpen/MNE/ADM1/"
WORLDPOP = {
    "mne_ppp_2020.tif": "https://data.worldpop.org/GIS/Population/Global_2000_2020/2020/MNE/mne_ppp_2020.tif",
    "mne_ppp_2020_constrained.tif": "https://data.worldpop.org/GIS/Population/Global_2000_2020_Constrained/2020/BSGM/MNE/mne_ppp_2020_constrained.tif",
}


def download(url: str, dest: Path) -> None:
    if dest.exists() and dest.stat().st_size > 0:
        print(f"skip   {dest.name} (already there, {dest.stat().st_size / 1e6:.1f} MB)")
        return
    dest.parent.mkdir(parents=True, exist_ok=True)
    tmp = dest.with_suffix(dest.suffix + ".part")
    with requests.get(url, stream=True, timeout=60) as r:
        r.raise_for_status()
        with open(tmp, "wb") as f:
            for chunk in r.iter_content(chunk_size=1 << 20):
                f.write(chunk)
    tmp.replace(dest)
    print(f"done   {dest.name} ({dest.stat().st_size / 1e6:.1f} MB)")


def main() -> None:
    download(OSM_URL, RAW / "osm" / "montenegro-latest.osm.pbf")

    meta = requests.get(GEOBOUNDARIES_API, timeout=60).json()
    print(f"borders: {meta['boundaryName']} ADM1, {meta['admUnitCount']} units, licence {meta['boundaryLicense']}")
    download(meta["gjDownloadURL"], RAW / "boundaries" / "geoBoundaries-MNE-ADM1.geojson")

    for name, url in WORLDPOP.items():
        download(url, RAW / "population" / name)


if __name__ == "__main__":
    main()
