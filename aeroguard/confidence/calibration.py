"""Optional station-bias correction for forecasts.

A correction is applied only when a valid observation/model ratio (or a
temperature offset) and an observation timestamp are supplied. The correction
decays with observation age::

    w = exp(-age_hours / decay_hours)
    corrected_pm25 = forecast_pm25 * (1 + w * (ratio - 1))
    corrected_temp = forecast_temp + w * temp_offset

Observations are never invented: if no calibration is supplied or the
observation is stale, the forecast is returned unchanged and the reason is
reported.
"""

from __future__ import annotations

import math
from dataclasses import dataclass
from datetime import datetime, timezone

from pydantic import ValidationError

from aeroguard.config import Settings
from aeroguard.schemas.forecast import Forecast


@dataclass
class CalibrationInfo:
    applied: bool
    reason: str
    age_hours: float | None = None
    weight: float | None = None
    pm25_ratio_effective: float | None = None
    temp_offset_effective_c: float | None = None

    @property
    def status(self) -> str:
        return "applied" if self.applied else ("not_applied" if self.reason and self.reason != "No station calibration provided." else "none")


def apply_station_calibration(
    forecast: Forecast,
    reference_time: datetime,
    settings: Settings,
) -> tuple[Forecast, CalibrationInfo]:
    """Apply optional time-decaying station correction to a forecast copy."""
    if reference_time.tzinfo is None:
        reference_time = reference_time.replace(tzinfo=timezone.utc)
    calibration = forecast.metadata.calibration
    if calibration is None:
        return forecast, CalibrationInfo(applied=False, reason="No station calibration provided.")

    age_hours = (reference_time - calibration.observed_at).total_seconds() / 3600.0
    max_age = calibration.max_age_hours or settings.calibration_max_age_hours
    decay = calibration.decay_hours or settings.calibration_decay_hours
    if age_hours < 0:
        return forecast, CalibrationInfo(
            applied=False,
            reason="Station calibration ignored: observation time is after the reference time.",
            age_hours=age_hours,
        )
    if age_hours > max_age:
        return forecast, CalibrationInfo(
            applied=False,
            reason=(
                f"Station calibration ignored: observation is {age_hours:.1f} h old, "
                f"older than the {max_age:.1f} h limit."
            ),
            age_hours=age_hours,
        )
    weight = float(max(0.0, min(1.0, math.exp(-age_hours / decay))))
    if weight <= 0.0:
        return forecast, CalibrationInfo(
            applied=False,
            reason="Station calibration ignored: decayed weight is zero.",
            age_hours=age_hours,
            weight=weight,
        )

    updated: dict[str, object] = {}
    pm_ratio_effective: float | None = None
    temp_offset_effective: float | None = None
    notes: list[str] = []

    if calibration.pm25_ratio is not None:
        ratio = calibration.pm25_ratio
        pm_ratio_effective = 1.0 + weight * (ratio - 1.0)
        updated["outdoor_pm25_ugm3"] = [
            None if v is None else v * pm_ratio_effective for v in forecast.outdoor_pm25_ugm3
        ]
        notes.append(
            f"PM2.5 bias ratio {ratio:.2f} (effective x{pm_ratio_effective:.2f}, weight {weight:.2f})"
        )
    if calibration.temp_offset_c is not None:
        temp_offset_effective = weight * calibration.temp_offset_c
        updated["outdoor_temp_c"] = [
            None if v is None else v + temp_offset_effective for v in forecast.outdoor_temp_c
        ]
        notes.append(f"temperature offset {temp_offset_effective:+.1f} degC (weight {weight:.2f})")

    if not updated:
        return forecast, CalibrationInfo(
            applied=False,
            reason="Station calibration ignored: no ratio or offset supplied.",
            age_hours=age_hours,
            weight=weight,
        )

    data = forecast.model_dump()
    data.update(updated)
    try:
        corrected = Forecast.model_validate(data)
    except ValidationError as exc:
        return forecast, CalibrationInfo(
            applied=False,
            reason=f"Station calibration ignored: corrected values failed validation ({exc.error_count()} error(s)).",
            age_hours=age_hours,
            weight=weight,
        )

    info = CalibrationInfo(
        applied=True,
        reason=f"Station calibration applied (age {age_hours:.1f} h, weight {weight:.2f}): " + "; ".join(notes) + ".",
        age_hours=age_hours,
        weight=weight,
        pm25_ratio_effective=pm_ratio_effective,
        temp_offset_effective_c=temp_offset_effective,
    )
    return corrected, info
