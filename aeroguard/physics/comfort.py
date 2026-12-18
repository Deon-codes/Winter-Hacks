"""Thermal comfort evaluation using pythermalcomfort (PMV/PPD).

The comfort floor (``Room.comfort_floor_c``) is the hard optimisation
constraint. PMV/PPD is reported as a diagnostic on the operative-temperature
proxy, with documented, configurable assumptions for clothing, metabolic rate,
air speed and humidity. If pythermalcomfort cannot compute a value, the result
reports the limitation instead of inventing a number.
"""

from __future__ import annotations

from dataclasses import dataclass
from typing import Any, Literal

import numpy as np

from aeroguard.config import ComfortAssumptions
from aeroguard.physics.parameters import get_parameter


@dataclass
class ComfortResult:
    pmv: list[float | None]
    ppd: list[float | None]
    note: str | None
    available: bool


def _compute_pmv_ppd(
    tdb: list[float],
    tr: list[float],
    vr: list[float],
    rh: list[float],
    met: list[float],
    clo: list[float],
    model: str,
) -> tuple[list[float], list[float]]:
    from pythermalcomfort.models import pmv_ppd_iso

    # limit_inputs=False keeps values defined outside the ISO 7730 applicability
    # envelope (e.g. sleeping met=0.7, very cold conditions) instead of turning
    # them into NaN; the applicability caveat is reported in the comfort note.
    result = pmv_ppd_iso(
        tdb=tdb,
        tr=tr,
        vr=vr,
        rh=rh,
        met=met,
        clo=clo,
        model=model,
        limit_inputs=False,
    )
    pmv = result.pmv
    ppd = result.ppd
    if np.ndim(pmv) == 0:
        return [float(pmv)], [float(ppd)]
    return [float(v) for v in pmv], [float(v) for v in ppd]


def evaluate_comfort(
    temp_operative_c: Any,
    *,
    sleeping: Any,
    assumptions: ComfortAssumptions | None = None,
) -> ComfortResult:
    """Evaluate PMV/PPD along a temperature series.

    ``sleeping`` is a boolean array aligned with ``temp_operative_c`` selecting
    sleeping (met=0.7, clo=1.5) versus awake sedentary (met=1.1, clo=0.8)
    assumptions. Any calculation failure returns ``available=False`` with a
    note, and ``pmv``/``ppd`` filled with ``None``.
    """
    assumptions = assumptions or ComfortAssumptions()
    temps = np.atleast_1d(np.asarray(temp_operative_c, dtype=float))
    if np.any(~np.isfinite(temps)):
        return ComfortResult(
            pmv=[None] * temps.size,
            ppd=[None] * temps.size,
            note="PMV/PPD not computed: non-finite temperature values were supplied.",
            available=False,
        )
    if temps.size and (np.min(temps) < -50 or np.max(temps) > 60):
        return ComfortResult(
            pmv=[None] * temps.size,
            ppd=[None] * temps.size,
            note="PMV/PPD not computed: temperature outside the standard model range.",
            available=False,
        )
    sleep_arr = np.broadcast_to(np.asarray(sleeping, dtype=bool), temps.shape)
    n = temps.size
    tdb = temps.tolist()
    tr = temps.tolist()
    vr = [assumptions.air_speed_m_s] * n
    rh = [assumptions.relative_humidity_pct] * n
    met = [
        assumptions.sleeping_met if bool(s) else assumptions.awake_met for s in sleep_arr.tolist()
    ]
    clo = [
        assumptions.sleeping_clo if bool(s) else assumptions.awake_clo for s in sleep_arr.tolist()
    ]
    try:
        import warnings

        with warnings.catch_warnings():
            warnings.simplefilter("ignore", UserWarning)
            pmv, ppd = _compute_pmv_ppd(tdb, tr, vr, rh, met, clo, assumptions.pmv_model)
        finite_pmv = [v if (v is not None and np.isfinite(v)) else None for v in pmv]
        finite_ppd = [v if (v is not None and np.isfinite(v)) else None for v in ppd]
        available = any(v is not None for v in finite_pmv)
        note = (
            "PMV/PPD from pythermalcomfort (ISO 7730) on operative temperature "
            "(Ta+Tm)/2. Assumptions: sleeping met=%.1f/clo=%.1f, awake met=%.1f/clo=%.1f, "
            "air speed %.2f m/s, RH %.0f%%. Humidity and air speed were not measured. "
            "Values outside the ISO 7730 applicability limits (e.g. sleeping met < 0.8 or "
            "PMV outside [-2, 2]) are computed for information and are not standard-rated."
            % (
                assumptions.sleeping_met,
                assumptions.sleeping_clo,
                assumptions.awake_met,
                assumptions.awake_clo,
                assumptions.air_speed_m_s,
                assumptions.relative_humidity_pct,
            )
        )
        if not available:
            note = "PMV/PPD could not be computed reliably: all outputs were non-finite. " + note
        return ComfortResult(pmv=finite_pmv, ppd=finite_ppd, note=note, available=available)
    except Exception as exc:  # noqa: BLE001 - report the limitation, never fabricate
        return ComfortResult(
            pmv=[None] * n,
            ppd=[None] * n,
            note=f"PMV/PPD could not be computed by pythermalcomfort: {exc}",
            available=False,
        )


def comfort_floor_reference(mode: Literal["default", "vulnerable"] = "default") -> float:
    """Return the documented reference comfort floor for a use case."""
    if mode == "vulnerable":
        return float(get_parameter("comfort_floor_vulnerable_c").nominal)
    return float(get_parameter("comfort_floor_default_c").nominal)
