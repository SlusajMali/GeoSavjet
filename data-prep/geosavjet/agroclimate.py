"""Agroclimate indices 1991-2020 from ERA5-Land (about 11 km), made usable at 20 m and 100 m.

Downscaling (same idea as the old WorldClim layer, layers.load_climate): temperature falls by LAPSE (6.5 deg C
per 1000 m) above the mean elevation of the ERA5 cell. Indices that are not linear in temperature (frost days,
chill, growing degree days) cannot simply be shifted, so each one is computed on the ERA5 series shifted to
every elevation offset in LEVELS_M; a 20 m cell then takes the value at its own offset (blend, linear between
the two nearest levels, clamped at the ends). Normals and the absolute winter minimum are linear, so they
are stored once and shifted directly.

Bands (build): tmin_coldest, tmean_growing, tmean_annual, abs_min (deg C), precip_annual (mm), rh_growing (%),
and per level i: frost_days_l<i>, late_frost_0315_l<i>, late_frost_0401_l<i>, late_frost_0415_l<i> (share of years 0..1),
chill_portions_l<i>, chill_portions_p10_l<i>, chill_hours_l<i>, chill_hours_p10_l<i>, gdd10_l<i>,
heat_days_l<i>, and per crop in `frost_specs` frost_<crop_id>_l<i> (share of years 0..1 with daily Tmin at or
below the crop's own 10 % bloom-kill temperature inside its own bloom window; crops.json "frost" blocks, 2026-12-06).
The bloom window moves with the elevation of each level (elev_era5 + offset): elev_shift_days_per_100m days later
per 100 m (window_shift_days, rounded to whole days) above the elevation where the bloom dates were observed (ref_elev_m), earlier below it (Hopkins' bioclimatic
law, 2026-12-06).
"""
import numpy as np

WINTER_HOURS = (30 + 31 + 31 + 28) * 24  # 1 November to 28 February (29 February dropped)
LAPSE = -0.0065  # deg C per metre, as in layers.LAPSE
LEVELS_M = tuple(range(-1500, 1501, 250))  # elevation offsets from the ERA5 cell mean
LATE_FROST_C = -2.0  # spring frost that damages open blossoms (lead's spec; WSU critical temperatures)
LATE_FROST_END = (6, 30)  # the window ends on 30 June
LINEAR = ("tmin_coldest", "tmean_growing", "tmean_annual", "abs_min")  # shifted by LAPSE * offset
LEVELLED = ("frost_days", "late_frost_0315", "late_frost_0401", "late_frost_0415", "chill_portions", "chill_portions_p10",
            "chill_hours", "chill_hours_p10", "gdd10", "heat_days")
# (threshold deg C, start (month, day), end (month, day), ref_elev_m, window shift in days per 100 m above ref_elev_m)
FrostSpec = tuple[float, tuple[int, int], tuple[int, int], float, float]
_MONTH_START = np.cumsum([0, 31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30])  # day before each month, non-leap year


def frost_band(crop_id: str) -> str:
    """Band name of a crop's own late-frost share (without the _l<i> level suffix)."""
    return f"frost_{crop_id}"


def _day(month, day):
    """Day of a non-leap year (1 January = 1); 29 February counts as 1 March."""
    return _MONTH_START[np.asarray(month) - 1] + np.asarray(day)


def window_shift_days(level_elev: np.ndarray, ref_elev_m: float, days_per_100m: float) -> np.ndarray:
    """Whole days the bloom window moves at `level_elev` m: later above ref_elev_m, earlier below (half rounds up)."""
    return np.floor((level_elev - ref_elev_m) / 100.0 * days_per_100m + 0.5).astype(int)


def _frost_share(tmin: np.ndarray, years: np.ndarray, day: np.ndarray, spec: FrostSpec,
                 shift: np.ndarray | int = 0) -> np.ndarray:
    """Share of years with at least one day inside [start, end] (inclusive, both moved by `shift` days per place)
    where tmin <= threshold. day: day of the year of every date (_day)."""
    threshold, start, end = spec[:3]
    day = day.reshape((-1,) + (1,) * (tmin.ndim - 1))
    window = (day >= _day(*start) + shift) & (day <= _day(*end) + shift)
    frost = window & (tmin <= threshold)
    hit = [frost[years == y].any(axis=0) for y in np.unique(years)]
    return np.mean(hit, axis=0)


def dynamic_model(hourly: np.ndarray) -> np.ndarray:
    """Chill Portions accumulated over axis 0 (hours, deg C), Dynamic Model of Fishman et al. (1987) with the
    constants and steps of chillR::Dynamic_Model (Luedeling, CRAN). Other axes are independent places."""
    e0, e1, a0, a1, slp, tetmlt = 4153.5, 12888.8, 139500.0, 2.567e18, 1.6, 277.0
    tk = hourly.astype("float64") + 273.0
    sr = np.exp(slp * tetmlt * (tk - tetmlt) / tk)
    xi = sr / (1.0 + sr)
    xs = a0 / a1 * np.exp((e1 - e0) / tk)
    ak1 = a1 * np.exp(-e1 / tk)
    e_prev = np.zeros(hourly.shape[1:])
    total = np.zeros(hourly.shape[1:])
    for h in range(1, hourly.shape[0]):
        s = np.where(e_prev < 1.0, e_prev, e_prev - e_prev * xi[h - 1])
        e = xs[h] - (xs[h] - s) * np.exp(-ak1[h])
        total += np.where(e >= 1.0, e * xi[h], 0.0)
        e_prev = e
    return total


def _rh(t: np.ndarray, td: np.ndarray) -> np.ndarray:
    """Relative humidity (%) from temperature and dewpoint (Magnus, as in 04_export_climate.py)."""
    f = lambda x: np.exp(17.625 * x / (x + 243.04))
    return f(td) / f(t) * 100.0


def build(daily: dict[str, np.ndarray], dates: np.ndarray, winters: np.ndarray,
          frost_specs: dict[str, FrostSpec] | None = None, elev: np.ndarray | None = None) -> dict[str, np.ndarray]:
    """daily {tmean, tmin, tmax, tdew, precip}: (days, H, W) deg C / mm on `dates` (datetime64[D], whole
    calendar years); winters: (years, WINTER_HOURS, H, W) hourly deg C; frost_specs {crop_id: (threshold,
    start, end, ref_elev_m, days_per_100m)} adds the levelled bands frost_<crop_id>_l<i>, whose window moves with
    the level elevation elev + LEVELS_M[i] (elev: (H, W) mean elevation of the ERA5 cell, needed when a spec moves;
    a cell without elevation keeps the window as configured). Returns {band: (H, W)}."""
    frost_specs = frost_specs or {}
    if elev is None and any(spec[4] for spec in frost_specs.values()):
        raise ValueError("frost windows that move with elevation need elev (mean elevation of each ERA5 cell)")
    years = dates.astype("datetime64[Y]").astype(int) + 1970
    months = dates.astype("datetime64[M]").astype(int) % 12 + 1
    doy_md = months * 100 + (dates - dates.astype("datetime64[M]")).astype(int) + 1  # MMDD
    day = _day(months, doy_md % 100)
    n_years = len(np.unique(years))
    out = {}
    monthly_tmin = np.stack([daily["tmin"][months == m].mean(axis=0) for m in range(1, 13)])
    out["tmin_coldest"] = monthly_tmin.min(axis=0)
    grow = (months >= 4) & (months <= 9)
    out["tmean_growing"] = daily["tmean"][grow].mean(axis=0)
    out["tmean_annual"] = daily["tmean"].mean(axis=0)
    out["abs_min"] = np.stack([daily["tmin"][years == y].min(axis=0) for y in np.unique(years)]).mean(axis=0)
    out["precip_annual"] = daily["precip"].sum(axis=0) / n_years
    rh = [_rh(daily["tmean"][months == m].mean(axis=0), daily["tdew"][months == m].mean(axis=0)) for m in range(4, 10)]
    out["rh_growing"] = np.mean(rh, axis=0)

    end = LATE_FROST_END[0] * 100 + LATE_FROST_END[1]
    for i, offset in enumerate(LEVELS_M):
        shift = LAPSE * offset
        tmin, tmax, tmean = daily["tmin"] + shift, daily["tmax"] + shift, daily["tmean"] + shift
        out[f"frost_days_l{i}"] = (tmin < 0.0).sum(axis=0) / n_years
        for name, start in (("late_frost_0315", 315), ("late_frost_0401", 401), ("late_frost_0415", 415)):
            window = (doy_md >= start) & (doy_md <= end)
            hit = [((tmin[window & (years == y)]) <= LATE_FROST_C).any(axis=0) for y in np.unique(years)]
            out[f"{name}_l{i}"] = np.mean(hit, axis=0)
        for crop_id, spec in frost_specs.items():
            # days, not degrees: a separate name, so the chill below keeps the temperature shift (bug fixed in c2)
            days = 0 if not spec[4] else window_shift_days(np.nan_to_num(elev + offset, nan=spec[3]), spec[3], spec[4])
            out[f"{frost_band(crop_id)}_l{i}"] = _frost_share(tmin, years, day, spec, days)
        season = (months >= 4) & (months <= 10)
        out[f"gdd10_l{i}"] = np.clip(tmean[season] - 10.0, 0.0, None).sum(axis=0) / n_years
        out[f"heat_days_l{i}"] = (tmax >= 35.0).sum(axis=0) / n_years
        w = winters + shift
        cp = dynamic_model(np.moveaxis(w, 1, 0))  # (years, H, W)
        ch = ((w >= 0.0) & (w <= 7.2)).sum(axis=1)
        out[f"chill_portions_l{i}"] = cp.mean(axis=0)
        out[f"chill_portions_p10_l{i}"] = np.percentile(cp, 10, axis=0)
        out[f"chill_hours_l{i}"] = ch.mean(axis=0)
        out[f"chill_hours_p10_l{i}"] = np.percentile(ch, 10, axis=0)
        print(f"  level {offset:+5d} m done")
    sea = np.isnan(daily["tmean"][0])
    for a in out.values():
        a[sea] = np.nan
    return {k: v.astype("float32") for k, v in out.items()}


def blend(levels: list[np.ndarray], offset: np.ndarray) -> np.ndarray:
    """Value at `offset` metres from the ERA5 cell mean, linear between the two nearest LEVELS_M (each
    `levels[i]` is the index at LEVELS_M[i] on the target grid); offsets beyond the ends take the end level."""
    step = LEVELS_M[1] - LEVELS_M[0]
    pos = np.clip((offset - LEVELS_M[0]) / step, 0, len(LEVELS_M) - 1)
    out = np.zeros(np.shape(offset), dtype="float32")
    for i, band in enumerate(levels):
        weight = np.clip(1.0 - np.abs(pos - i), 0.0, None)
        if weight.any():
            out += np.where(weight > 0, weight * band, 0.0)  # a NaN level with weight 0 must not spread
    return out
