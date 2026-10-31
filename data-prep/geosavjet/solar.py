"""Transparent physical model of annual solar irradiation on a tilted plane (Solarni potencijal).

Chain, all plain textbook steps (no fitted black box):
  1. Sun position per month (one typical day, hourly), from latitude only.
  2. Clear-sky radiation: Ineichen-Perez (2002) model (the one pvlib uses by default) with a Linke turbidity, an
     elevation correction and the Kasten-Young air mass.
  3. Clouds: ONE number per cell and month, the clear-sky index c(month, cell) = a + b*season + d*precipitation
     + e*season*precipitation + f*elevation + g*latitude (parameters in config/solar.json, fitted against PVGIS at
     points that are NOT the validation places).
  4. Split into beam and diffuse with the Erbs (1982) correlation.
  5. Transposition to the tilted plane with the Hay-Davies model (beam, circumsolar, isotropic sky, ground albedo).
  6. Terrain shading: beam is zero while the sun is below the horizon line computed from the DEM
     (24 directions, up to 10 km); the isotropic sky part is reduced by the sky-view factor.
  7. PV energy: irradiance x (1 - system loss) x (1 - optical loss: reflection at low sun, low light, spectrum)
     x temperature factor of the cell temperature.

Not modelled: buildings, trees (the DEM is the ground surface), snow on panels, dust, soiling, inverter clipping,
terrain-reflected light, hourly cloud variability (a mean clearness is used for every hour of a month).
Azimuths are degrees clockwise from north (south = 180).
"""
from __future__ import annotations

import numpy as np

CELL_M = 100.0
N_AZ = 24
# distances (m) along each horizon ray: dense near the cell, sparse far away
HORIZON_DISTANCES = [100 * i for i in range(1, 11)] + [1000 + 200 * i for i in range(1, 11)] + [3000 + 500 * i for i in range(1, 15)]
EARTH_R = 6_371_000.0
REFRACTION = 0.13

MONTH_DAYS = np.array([31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31])
# Klein & Theilacker recommended average day of each month (day of year)
MONTH_DOY = np.array([17, 47, 75, 105, 135, 162, 198, 228, 258, 288, 318, 344])


def horizon_angles(dem: np.ndarray, cell_m: float = CELL_M, n_az: int = N_AZ) -> np.ndarray:
    """Horizon elevation angle in degrees for n_az directions (north, clockwise), shape (n_az, H, W), float16-safe.

    For each direction the highest 'tan(angle)' over the sampled distances is taken. NaN in the DEM counts as 0 m.
    """
    z = np.nan_to_num(dem.astype("float32"), nan=0.0)
    h, w = z.shape
    pad = int(max(HORIZON_DISTANCES) / cell_m) + 2
    zp = np.pad(z, pad, mode="edge")
    out = np.zeros((n_az, h, w), dtype="float32")
    for k in range(n_az):
        az = np.deg2rad(k * 360.0 / n_az)
        best = np.full((h, w), -1.0, dtype="float32")  # tan of angle; start below any real value
        for d in HORIZON_DISTANCES:
            dx = int(round(d * np.sin(az) / cell_m))
            dy = -int(round(d * np.cos(az) / cell_m))  # north is up = row index decreases
            dist = float(np.hypot(dx, dy) * cell_m)
            if dist <= 0:
                continue
            zs = zp[pad + dy: pad + dy + h, pad + dx: pad + dx + w]
            drop = dist * dist / (2 * EARTH_R) * (1 - REFRACTION)
            np.maximum(best, (zs - z - drop) / dist, out=best)
        out[k] = np.degrees(np.arctan(np.maximum(best, 0.0)))
    return out


def _erbs_diffuse_fraction(kt: np.ndarray) -> np.ndarray:
    kt = np.clip(kt, 0.0, 1.0)
    mid = 0.9511 - 0.1604 * kt + 4.388 * kt**2 - 16.638 * kt**3 + 12.336 * kt**4
    return np.where(kt <= 0.22, 1.0 - 0.09 * kt, np.where(kt <= 0.80, mid, 0.165))


def clear_sky_index(precip_mm: np.ndarray, elev_m: np.ndarray, lat_deg: np.ndarray, month: int, p: dict) -> np.ndarray:
    """Mean clear-sky index of a month (share of the clear-sky radiation that reaches the ground), clipped to 0.2..1."""
    season = np.cos(2 * np.pi * (month - 7.0) / 12.0)  # +1 in July, -1 in January
    pr = (precip_mm - 1500.0) / 1000.0
    c = (p["cloud_a"] + p["cloud_b"] * season + p["cloud_d"] * pr + p["cloud_e"] * season * pr
         + p["cloud_f"] * (elev_m / 1000.0) + p["cloud_g"] * (lat_deg - 42.5))
    return np.clip(c, 0.2, 1.0)


def clear_sky_ineichen(cz: np.ndarray, i0n: float, elev_m: np.ndarray, tl: float) -> tuple[np.ndarray, np.ndarray]:
    """Clear-sky global horizontal and direct normal irradiance (W/m2), Ineichen-Perez, Linke turbidity tl."""
    z = np.degrees(np.arccos(np.clip(cz, -1, 1)))
    am = 1.0 / (cz + 0.50572 * np.maximum(96.07995 - z, 0.5) ** -1.6364)
    am_abs = am * np.exp(-elev_m / 8434.5)
    fh1 = np.exp(-elev_m / 8000.0)
    fh2 = np.exp(-elev_m / 1250.0)
    cg1 = 5.09e-5 * elev_m + 0.868
    cg2 = 3.92e-5 * elev_m + 0.0387
    ghi = cg1 * i0n * cz * np.exp(-cg2 * am_abs * (fh1 + fh2 * (tl - 1.0))) * np.exp(0.01 * am_abs**1.8)
    b = 0.664 + 0.163 / fh1
    bnci = b * i0n * np.exp(-0.09 * am_abs * (tl - 1.0))
    bnci_2 = ((1.0 - (0.1 - 0.2 * np.exp(-tl)) / (0.1 + 0.882 / fh1)) / np.maximum(cz, 0.05)) * ghi
    dni = np.minimum(bnci, bnci_2)
    return ghi, dni


def plane_irradiation(lat_deg: np.ndarray, elev_m: np.ndarray, precip_mm: np.ndarray, tair_annual: np.ndarray,
                      horizon_deg: np.ndarray, tilt_deg: float, panel_az_deg: float, p: dict,
                      n_az: int = N_AZ) -> dict[str, np.ndarray]:
    """Monthly irradiation on the plane and PV energy, for N cells.

    lat_deg, elev_m, precip_mm, tair_annual: shape (N,). horizon_deg: shape (n_az, N).
    Returns {'H_plane': (12,N) kWh/m2/month, 'GHI': (12,N), 'E': (12,N) kWh per kWp per month}.
    """
    n = lat_deg.shape[0]
    phi = np.deg2rad(lat_deg.astype("float64"))
    sphi, cphi = np.sin(phi), np.cos(phi)
    beta = np.deg2rad(tilt_deg)
    gp = panel_az_deg
    albedo = p["albedo"]
    elev = np.clip(elev_m.astype("float64"), 0.0, 3000.0)
    # sky-view factor weighted toward the direction the panel faces
    az_bins = np.arange(n_az) * 360.0 / n_az
    wts = 0.5 + 0.5 * np.cos(np.deg2rad(az_bins - gp))
    wts = wts / wts.sum()
    cos2 = np.cos(np.deg2rad(horizon_deg.astype("float32"))) ** 2
    svf = np.tensordot(wts, cos2, axes=(0, 0))  # (N,)
    svf_all = cos2.mean(axis=0)
    cb = np.cos(beta)
    sb = np.sin(beta)
    out_h = np.zeros((12, n), dtype="float32")
    out_g = np.zeros((12, n), dtype="float32")
    out_e = np.zeros((12, n), dtype="float32")
    hours = np.arange(0.5, 24.0, 1.0)
    for m in range(12):
        doy = MONTH_DOY[m]
        decl = np.deg2rad(23.45 * np.sin(2 * np.pi * (284 + doy) / 365.0))
        i0n = 1367.0 * (1 + 0.033 * np.cos(2 * np.pi * doy / 365.0))
        c = clear_sky_index(precip_mm, elev, lat_deg, m + 1, p)
        tair = tair_annual + p["t_amp"] * np.cos(2 * np.pi * (m + 1 - 7.3) / 12.0)
        sumH = np.zeros(n)
        sumG = np.zeros(n)
        sumE = np.zeros(n)
        for t in hours:
            w = np.deg2rad(15.0 * (t - 12.0))
            cz = sphi * np.sin(decl) + cphi * np.cos(decl) * np.cos(w)
            up = cz > 0.03
            if not up.any():
                continue
            czc = np.where(up, cz, 1.0)
            sz = np.sqrt(1 - czc**2)
            # solar azimuth from north, clockwise
            cos_az = np.clip((np.sin(decl) - czc * sphi) / np.maximum(sz * cphi, 1e-6), -1, 1)
            az = np.degrees(np.arccos(cos_az))  # angle from north, 0..180
            az = az if w < 0 else 360.0 - az  # morning: sun in the east; afternoon: mirror to the west
            elev_s = np.degrees(np.arcsin(czc))
            g_clear, _ = clear_sky_ineichen(czc, i0n, elev, p["linke"])
            g_h = c * np.maximum(g_clear, 0.0)
            kt = g_h / (i0n * czc)  # hourly clearness index
            df = _erbs_diffuse_fraction(kt)
            gd = df * g_h
            gbn = (g_h - gd) / np.maximum(czc, 0.05)
            ai = np.clip(gbn / i0n, 0.0, 1.0)
            # horizon height in the sun's direction (linear between bins)
            f = az / (360.0 / n_az)
            i_lo = np.floor(f).astype(int) % n_az
            i_hi = (i_lo + 1) % n_az
            fr = f - np.floor(f)
            idx = np.arange(n)
            hz = horizon_deg[i_lo, idx] * (1 - fr) + horizon_deg[i_hi, idx] * fr
            lit = (elev_s > hz).astype("float64")
            cti = czc * cb + sz * sb * np.cos(np.deg2rad(az - gp))
            cti = np.maximum(cti, 0.0)
            g_beam_t = gbn * cti * lit
            g_circ_t = gd * ai * cti / np.maximum(czc, 0.05) * lit
            g_iso_t = gd * (1 - ai) * (1 + cb) / 2 * svf
            g_gnd_t = g_h * albedo * (1 - cb) / 2 * svf_all
            gt = np.where(up, g_beam_t + g_circ_t + g_iso_t + g_gnd_t, 0.0)
            tcell = tair + p["t_day_offset"] + p["noct_k"] * gt
            eff = (1 - p["system_loss"]) * (1 - p["optical_loss"]) * (1 + p["gamma"] * (tcell - 25.0))
            sumH += gt / 1000.0
            sumG += np.where(up, g_h, 0.0) / 1000.0
            sumE += gt / 1000.0 * eff
        out_h[m] = sumH * MONTH_DAYS[m]
        out_g[m] = sumG * MONTH_DAYS[m]
        out_e[m] = sumE * MONTH_DAYS[m]
    return {"H_plane": out_h, "GHI": out_g, "E": out_e}
