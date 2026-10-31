"""Fit the cloud parameters of the solar model on the PVGIS calibration points and test on the 10 named places.

Needs 10_solar_pvgis.py to have run (cached PVGIS answers). Reads data-prep/config/solar.json, writes the fitted
cloud parameters back into its "model" block and the honest comparison to web/public/data/solar/validation.json.

What is fitted: 6 cloud numbers (a, b, d, e, f, g of the clear-sky index) on the monthly irradiation on the 30 deg south plane
at ~46 random points, then one optical-loss constant so the mean energy matches PVGIS on the same points. What is NOT fitted: everything else (sun, atmosphere, shading, temperature, losses).
The 10 named places are never used for fitting. PVGIS is itself a model (satellite based), not a ground measurement.
"""
import json
import sys
from pathlib import Path

import numpy as np
from pyproj import Transformer
from scipy.optimize import least_squares

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "data-prep"))
from geosavjet import layers, solar, solar_grid  # noqa: E402

CONFIG = ROOT / "data-prep" / "config" / "solar.json"
OUT = ROOT / "web" / "public" / "data" / "solar"
CACHE = layers.DATA_DIR / "raw" / "solar" / "pvgis"
POINTS = layers.DATA_DIR / "raw" / "solar" / "points.json"
TILT, AZ = 30.0, 180.0


def load_points(stack, transform, horizon):
    pts = json.loads(POINTS.read_text(encoding="utf-8"))
    to_utm = Transformer.from_crs("EPSG:4326", layers.CRS, always_xy=True)
    out = {}
    for kind, lst in pts.items():
        rows = []
        for name, lat, lon in lst:
            d = json.loads((CACHE / f"{lat:.4f}_{lon:.4f}.json").read_text(encoding="utf-8"))
            x, y = to_utm.transform(lon, lat)
            col, row = ~transform * (x, y)
            row, col = int(row), int(col)
            mo = d["outputs"]["monthly"]["fixed"]
            tot = d["outputs"]["totals"]["fixed"]
            rows.append(dict(
                name=name, lat=lat, lon=lon, row=row, col=col,
                elev_dem=float(stack["elevation"][row, col]), elev_pvgis=d["inputs"]["location"]["elevation"],
                precip=float(stack["precip_annual"][row, col]), tair=float(stack["tmean_annual"][row, col]),
                hor=horizon[:, row, col],
                H_m=np.array([m["H(i)_m"] for m in mo]), E_m=np.array([m["E_m"] for m in mo]),
                H_y=tot["H(i)_y"], E_y=tot["E_y"]))
        out[kind] = rows
    return out


def run(rows, p):
    res = solar.plane_irradiation(
        np.array([r["lat"] for r in rows]), np.array([r["elev_dem"] for r in rows]),
        np.array([r["precip"] for r in rows]), np.array([r["tair"] for r in rows]),
        np.stack([r["hor"] for r in rows], axis=1), TILT, AZ, p)
    return res["H_plane"].astype("float64"), res["E"].astype("float64")


def main():
    cfg = json.loads(CONFIG.read_text(encoding="utf-8"))
    p = dict(cfg["model"])
    stack, transform = solar_grid.load_grid()
    horizon = solar_grid.horizon(stack["elevation"])
    pts = load_points(stack, transform, horizon)
    cal, val = pts["calibration"], pts["validation"]
    Hc = np.stack([r["H_m"] for r in cal], axis=1)

    keys = ["cloud_a", "cloud_b", "cloud_d", "cloud_e", "cloud_f", "cloud_g"]

    def resid(x):
        q = dict(p, **dict(zip(keys, x)))
        H, _ = run(cal, q)
        rel_m = (H - Hc) / Hc
        rel_y = (H.sum(0) - Hc.sum(0)) / Hc.sum(0)
        return np.concatenate([rel_m.ravel() / np.sqrt(12), rel_y * 2])

    fit = least_squares(resid, [p[k] for k in keys])
    p.update(dict(zip(keys, [round(float(v), 4) for v in fit.x])))
    # second step: one constant for the optical/low-light/spectrum loss so the mean energy matches PVGIS on the calibration set
    _, Ec = run(cal, p)
    ratio = float(np.sum([r["E_y"] for r in cal]) / Ec.sum())
    p["optical_loss"] = round(1 - (1 - p["optical_loss"]) * ratio, 4)
    print("fitted", {k: p[k] for k in keys + ["optical_loss"]})

    def report(rows):
        H, E = run(rows, p)
        res = []
        for i, r in enumerate(rows):
            res.append(dict(name=r["name"], lat=r["lat"], lon=r["lon"], elev_dem_m=round(r["elev_dem"]), elev_pvgis_m=round(r["elev_pvgis"]),
                            pvgis_irradiation=round(r["H_y"], 1), model_irradiation=round(float(H[:, i].sum()), 1),
                            pvgis_kwh_kwp=round(r["E_y"], 1), model_kwh_kwp=round(float(E[:, i].sum()), 1),
                            err_irr_pct=round(100 * (H[:, i].sum() / r["H_y"] - 1), 1), err_kwh_pct=round(100 * (E[:, i].sum() / r["E_y"] - 1), 1),
                            horizon_max_deg=round(float(r["hor"].max()), 1)))
        e = np.array([x["err_kwh_pct"] for x in res])
        ei = np.array([x["err_irr_pct"] for x in res])
        return res, dict(n=len(res), mean_err_kwh_pct=round(float(e.mean()), 2), mae_kwh_pct=round(float(np.abs(e).mean()), 2),
                         max_abs_err_kwh_pct=round(float(np.abs(e).max()), 2), rmse_kwh_pct=round(float(np.sqrt((e**2).mean())), 2),
                         mean_err_irr_pct=round(float(ei.mean()), 2), mae_irr_pct=round(float(np.abs(ei).mean()), 2))

    cal_res, cal_sum = report(cal)
    val_res, val_sum = report(val)
    print("CALIBRATION", cal_sum)
    print("VALIDATION (held out)", val_sum)
    for r in val_res:
        print(f"  {r['name']:13s} PVGIS {r['pvgis_kwh_kwp']:7.1f}  model {r['model_kwh_kwp']:7.1f}  err {r['err_kwh_pct']:+5.1f} %  (irr {r['err_irr_pct']:+5.1f} %, horizon max {r['horizon_max_deg']} deg)")
    worst = sorted(cal_res, key=lambda r: -abs(r["err_kwh_pct"]))[:5]
    print("worst calibration points:", [(r["name"], r["err_kwh_pct"]) for r in worst])

    if "--write" in sys.argv:
        cfg["model"] = p
        CONFIG.write_text(json.dumps(cfg, ensure_ascii=False, indent=2), encoding="utf-8")
        OUT.mkdir(parents=True, exist_ok=True)
        (OUT / "validation.json").write_text(json.dumps({
            "reference": "PVGIS v5.2 (EU JRC, PVGIS-SARAH2 / ERA5, 2005-2020), PVcalc, 1 kWp, 30 deg tilt, south, 14 % loss, DEM horizon on. PVGIS is a satellite-based model, not a ground measurement.",
            "fitted_on": f"{len(cal)} random land points (2 per opstina), never the named places",
            "model_params": p, "validation_summary": val_sum, "calibration_summary": cal_sum,
            "validation": val_res, "calibration": cal_res}, ensure_ascii=False, indent=1), encoding="utf-8")
        print("written")


if __name__ == "__main__":
    main()
