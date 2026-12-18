"""Confidence-aware planning score.

Confidence is a deterministic heuristic score in [0, 100] built from forecast
metadata: generation age, resolution, station distance, missing values,
horizon coverage, local observations, calibration and source label. It is not
a statistical error bar; it is a transparent input-quality indicator used to
make planning more conservative when forecast inputs are weak.
"""

from __future__ import annotations

from dataclasses import dataclass, field
from datetime import datetime
from typing import Any, Literal

from aeroguard.config import Settings
from aeroguard.schemas.forecast import Forecast
from aeroguard.simulation.schedules import TimeGrid


@dataclass
class ForecastQuality:
    """Intermediate quality measurements extracted from a forecast."""

    age_hours: float | None
    resolution_hours: float | None
    station_distance_km: float | None
    missing_before_plan_start: float
    missing_temperature: float
    missing_pm25: float
    missing_co2: float
    coverage_gap_h: float
    covers_horizon: bool
    has_local_observations: bool
    source: str
    calibration_status: str | None = None
    calibration_reason: str | None = None


@dataclass
class ConfidenceAssessment:
    level: Literal["high", "medium", "low"]
    score: float
    reasons: list[str]
    components: dict[str, Any] = field(default_factory=dict)


def _missing_fraction(values: list[float | None] | None) -> float:
    if values is None or len(values) == 0:
        return 0.0
    return float(sum(1 for v in values if v is None) / len(values))


def compute_forecast_quality(
    forecast: Forecast,
    grid: TimeGrid,
    reference_time: datetime,
    calibration_status: str | None = None,
    calibration_reason: str | None = None,
) -> ForecastQuality:
    """Measure input quality indicators used by the confidence score."""
    meta = forecast.metadata
    age: float | None = None
    if meta.generated_at is not None:
        age = max(0.0, (reference_time - meta.generated_at).total_seconds() / 3600.0)

    ts = forecast.resolved_timestamps
    coverage_gap = 0.0
    if ts[0] > grid.start:
        coverage_gap += (ts[0] - grid.start).total_seconds() / 3600.0
    if ts[-1] < grid.end:
        coverage_gap += (grid.end - ts[-1]).total_seconds() / 3600.0
    covers = ts[0] <= grid.start and ts[-1] >= grid.end

    # Missing fraction counts only forecast points inside the simulation horizon
    # when possible, otherwise the whole series.
    idx = [i for i, t in enumerate(ts) if grid.start <= t <= grid.end]
    if not idx:
        idx = list(range(len(ts)))

    def _horizon_missing(values: list[float | None] | None) -> float:
        if values is None:
            return 0.0
        sub = [values[i] for i in idx]
        return _missing_fraction(sub)

    return ForecastQuality(
        age_hours=age,
        resolution_hours=meta.resolution_hours,
        station_distance_km=meta.station_distance_km,
        missing_before_plan_start=_horizon_missing(forecast.outdoor_temp_c),
        missing_temperature=_horizon_missing(forecast.outdoor_temp_c),
        missing_pm25=_horizon_missing(forecast.outdoor_pm25_ugm3),
        missing_co2=_horizon_missing(forecast.outdoor_co2_ppm),
        coverage_gap_h=float(max(0.0, coverage_gap)),
        covers_horizon=bool(covers),
        has_local_observations=bool(meta.has_local_observations),
        source=str(meta.source),
        calibration_status=calibration_status,
        calibration_reason=calibration_reason,
    )


def score_quality(quality: ForecastQuality, settings: Settings) -> ConfidenceAssessment:
    """Turn quality measurements into a level, score and reasons list."""
    score = 100.0
    reasons: list[str] = []
    components: dict[str, Any] = {}

    def penalise(points: float, reason: str) -> None:
        nonlocal score
        score -= points
        if reason:
            reasons.append(reason)

    # Forecast age relative to the planning reference time.
    if quality.age_hours is None:
        penalise(20.0, "Outdoor forecast age is unknown (generated_at not provided).")
        components["age_penalty"] = 20.0
    else:
        age = quality.age_hours
        if age > 12.0:
            penalise(40.0, f"Outdoor forecast is {age:.1f} hours old.")
        elif age > 6.0:
            penalise(25.0, f"Outdoor forecast is {age:.1f} hours old; it may be several hours stale.")
        elif age > 2.0:
            penalise(10.0, f"Outdoor forecast is {age:.1f} hours old.")
        components["age_penalty"] = (40.0 if age > 12 else 25.0 if age > 6 else 10.0 if age > 2 else 0.0)

    # Forecast resolution.
    res = quality.resolution_hours
    if res is None:
        penalise(15.0, "Forecast resolution is not provided; the data may be coarse.")
        components["resolution_penalty"] = 15.0
    elif res > 6.0:
        penalise(30.0, f"Forecast resolution is very coarse ({res:.1f} h per value).")
        components["resolution_penalty"] = 30.0
    elif res > 3.0:
        penalise(20.0, f"Forecast resolution is coarse ({res:.1f} h per value).")
        components["resolution_penalty"] = 20.0
    elif res > 1.0:
        penalise(10.0, f"Forecast resolution is {res:.1f} h per value.")
        components["resolution_penalty"] = 10.0
    else:
        components["resolution_penalty"] = 0.0

    # Distance to the nearest station.
    dist = quality.station_distance_km
    if dist is None:
        penalise(
            10.0,
            "Distance to the nearest station is not provided; a regional forecast is not a measurement outside the window.",
        )
        components["station_penalty"] = 10.0
    elif dist > 25.0:
        penalise(25.0, f"Nearest forecast station is {dist:.1f} km away; local conditions may differ.")
        components["station_penalty"] = 25.0
    elif dist > 5.0:
        penalise(10.0, f"Nearest forecast station is {dist:.1f} km away.")
        components["station_penalty"] = 10.0
    else:
        components["station_penalty"] = 0.0

    # Missing values.
    missing = max(quality.missing_temperature, quality.missing_pm25, quality.missing_co2)
    if missing > 0.20:
        penalise(35.0, f"{missing * 100:.0f}% of forecast values are missing; gaps were interpolated.")
    elif missing > 0.05:
        penalise(15.0, f"{missing * 100:.0f}% of forecast values are missing; gaps were interpolated.")
    elif missing > 0.0:
        penalise(5.0, "Some forecast values are missing; gaps were interpolated.")
    components["missing_fraction"] = missing

    # Horizon coverage.
    if not quality.covers_horizon:
        penalise(
            20.0,
            f"Forecast does not cover the full horizon (gap {quality.coverage_gap_h:.1f} h); values were held constant.",
        )
    components["coverage_gap_h"] = quality.coverage_gap_h

    # Local observations.
    if quality.has_local_observations:
        score += 5.0
    else:
        penalise(5.0, "No local observations are available for this location.")
    components["has_local_observations"] = quality.has_local_observations

    # Station calibration.
    if quality.calibration_status == "applied":
        score += 10.0
        reasons.append(quality.calibration_reason or "Station calibration applied.")
        components["calibration"] = "applied"
    elif quality.calibration_status == "not_applied":
        penalise(10.0, quality.calibration_reason or "Station calibration was not applied.")
        components["calibration"] = "not_applied"
    else:
        components["calibration"] = "none"

    # Source label.
    source = quality.source.strip().lower()
    if source in {"synthetic", "demo", "test", "synthetic_replay"}:
        penalise(30.0, "Forecast source is labelled synthetic; it is not observed weather data.")
        components["source"] = "synthetic"
    elif source in {"unknown", ""}:
        penalise(10.0, "Forecast source is not identified.")
        components["source"] = "unknown"
    else:
        components["source"] = source

    score = float(max(0.0, min(100.0, score)))
    if score >= settings.confidence_high_min:
        level: Literal["high", "medium", "low"] = "high"
    elif score >= settings.confidence_medium_min:
        level = "medium"
    else:
        level = "low"

    if not reasons:
        reasons.append("Forecast is recent, complete, and has adequate resolution for confidence scoring.")
    components["score"] = score
    return ConfidenceAssessment(level=level, score=score, reasons=reasons, components=components)


def assess_confidence(
    forecast: Forecast,
    grid: TimeGrid,
    reference_time: datetime,
    settings: Settings,
    *,
    calibration_status: str | None = None,
    calibration_reason: str | None = None,
) -> ConfidenceAssessment:
    """Compute forecast confidence for planning."""
    quality = compute_forecast_quality(
        forecast,
        grid,
        reference_time,
        calibration_status=calibration_status,
        calibration_reason=calibration_reason,
    )
    return score_quality(quality, settings)
