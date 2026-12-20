"""Outdoor forecast schema used by the engine.

The shared contract does not fix a forecast shape, so this module defines a
strict one. A forecast is either:

- ``start`` + ``interval_minutes`` + arrays, or
- explicit ISO 8601 ``timestamps`` + arrays.

``outdoor_co2_ppm`` is optional: when absent the engine uses the documented
outdoor CO2 prior (420 ppm by default) and samples it in Monte Carlo mode.
``null`` entries in temperature or PM2.5 arrays are allowed and represent
missing forecast values; they are interpolated for simulation and penalised in
the confidence score. Arrays that are entirely missing are rejected.
"""

from __future__ import annotations

import math
from datetime import datetime, timedelta, timezone
from typing import Any

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator


def ensure_utc(value: datetime) -> datetime:
    """Attach UTC to naive datetimes and convert aware datetimes to UTC."""
    if value.tzinfo is None:
        return value.replace(tzinfo=timezone.utc)
    return value.astimezone(timezone.utc)


class StationCalibration(BaseModel):
    """Optional local-observation calibration for a forecast.

    ``pm25_ratio`` is observed / forecast (must be positive). Correction only
    applies when a valid ratio or temperature offset and an ``observed_at``
    timestamp are present, and the observation is within its maximum age.
    """

    model_config = ConfigDict(extra="forbid", allow_inf_nan=False)

    pm25_ratio: float | None = Field(default=None, gt=0, le=10)
    temp_offset_c: float | None = Field(default=None, ge=-20, le=20)
    observed_at: datetime
    max_age_hours: float | None = Field(default=None, gt=0, le=120)
    decay_hours: float | None = Field(default=None, gt=0, le=120)

    @field_validator("observed_at")
    @classmethod
    def _utc(cls, value: datetime) -> datetime:
        return ensure_utc(value)

    @model_validator(mode="after")
    def _has_some_correction(self) -> "StationCalibration":
        if self.pm25_ratio is None and self.temp_offset_c is None:
            raise ValueError("calibration needs pm25_ratio and/or temp_offset_c")
        return self


class ForecastMetadata(BaseModel):
    model_config = ConfigDict(extra="forbid", allow_inf_nan=False)

    generated_at: datetime | None = None
    source: str = "unknown"
    resolution_hours: float | None = Field(default=None, gt=0, le=24)
    station_distance_km: float | None = Field(default=None, ge=0, le=500)
    has_local_observations: bool = False
    calibration: StationCalibration | None = None
    station_id: str | None = None
    notes: str | None = None

    @field_validator("generated_at")
    @classmethod
    def _utc_generated(cls, value: datetime | None) -> datetime | None:
        return ensure_utc(value) if value is not None else None


def _validate_series(
    values: list[float | None] | None,
    *,
    name: str,
    low: float,
    high: float,
    required: bool,
) -> list[float | None] | None:
    if values is None:
        if required:
            raise ValueError(f"{name} is required")
        return None
    if len(values) == 0:
        raise ValueError(f"{name} must not be empty")
    out: list[float | None] = []
    for item in values:
        if item is None:
            out.append(None)
            continue
        if not isinstance(item, (int, float)) or isinstance(item, bool):
            raise ValueError(f"{name} contains a non-numeric value: {item!r}")
        value = float(item)
        if not math.isfinite(value):
            raise ValueError(f"{name} contains a non-finite value")
        if value < low or value > high:
            raise ValueError(f"{name} value {value} is outside the physical range [{low}, {high}]")
        out.append(value)
    if all(v is None for v in out):
        raise ValueError(f"{name} is entirely missing; cannot run a simulation without it")
    return out


class Forecast(BaseModel):
    """Outdoor environmental forecast for the simulation horizon."""

    model_config = ConfigDict(extra="forbid", allow_inf_nan=False)

    start: datetime | None = None
    interval_minutes: int | None = Field(default=None, ge=1, le=1440)
    timestamps: list[datetime] | None = None
    outdoor_temp_c: list[float | None]
    outdoor_pm25_ugm3: list[float | None]
    outdoor_co2_ppm: list[float | None] | None = None
    metadata: ForecastMetadata = Field(default_factory=ForecastMetadata)

    @field_validator("start")
    @classmethod
    def _utc_start(cls, value: datetime | None) -> datetime | None:
        return ensure_utc(value) if value is not None else None

    @field_validator("timestamps")
    @classmethod
    def _utc_timestamps(cls, value: list[datetime] | None) -> list[datetime] | None:
        if value is None:
            return None
        return [ensure_utc(ts) for ts in value]

    @field_validator("outdoor_temp_c")
    @classmethod
    def _temp_range(cls, value: list[float | None]) -> list[float | None]:
        return _validate_series(value, name="outdoor_temp_c", low=-60, high=60, required=True)

    @field_validator("outdoor_pm25_ugm3")
    @classmethod
    def _pm_range(cls, value: list[float | None]) -> list[float | None]:
        return _validate_series(value, name="outdoor_pm25_ugm3", low=0, high=2000, required=True)

    @field_validator("outdoor_co2_ppm")
    @classmethod
    def _co2_range(cls, value: list[float | None] | None) -> list[float | None] | None:
        return _validate_series(value, name="outdoor_co2_ppm", low=250, high=5000, required=False)

    @model_validator(mode="after")
    def _resolve_timestamps(self) -> "Forecast":
        has_explicit = self.timestamps is not None
        has_interval = self.start is not None or self.interval_minutes is not None
        if has_explicit and has_interval:
            # A validated model has its timestamps resolved from start+interval.
            # Accept that consistent round-trip; reject genuinely conflicting input.
            consistent = (
                self.start is not None
                and self.interval_minutes is not None
                and self.timestamps
                == [
                    self.start + timedelta(minutes=self.interval_minutes * i)
                    for i in range(len(self.timestamps))
                ]
            )
            if consistent:
                has_interval = False
            else:
                raise ValueError("provide either timestamps or start+interval_minutes, not both")
        if has_explicit:
            assert self.timestamps is not None
            if len(self.timestamps) < 1:
                raise ValueError("timestamps must not be empty")
            for prev, cur in zip(self.timestamps, self.timestamps[1:]):
                if cur <= prev:
                    raise ValueError("timestamps must be strictly increasing")
        else:
            if self.start is None or self.interval_minutes is None:
                raise ValueError("forecast needs timestamps or both start and interval_minutes")
            self.timestamps = [
                self.start + timedelta(minutes=self.interval_minutes * i)
                for i in range(len(self.outdoor_temp_c))
            ]
        assert self.timestamps is not None
        expected = len(self.outdoor_temp_c)
        if len(self.outdoor_pm25_ugm3) != expected:
            raise ValueError(
                "outdoor_temp_c and outdoor_pm25_ugm3 must have the same length "
                f"({expected} != {len(self.outdoor_pm25_ugm3)})"
            )
        if self.outdoor_co2_ppm is not None and len(self.outdoor_co2_ppm) != expected:
            raise ValueError(
                "outdoor_co2_ppm must have the same length as outdoor_temp_c "
                f"({len(self.outdoor_co2_ppm)} != {expected})"
            )
        return self

    @property
    def resolved_timestamps(self) -> list[datetime]:
        assert self.timestamps is not None
        return self.timestamps

    @property
    def start_time(self) -> datetime:
        return self.resolved_timestamps[0]

    @property
    def end_time(self) -> datetime:
        return self.resolved_timestamps[-1]

    def summary(self) -> dict[str, Any]:
        return {
            "start": self.start_time.isoformat(),
            "end": self.end_time.isoformat(),
            "points": len(self.resolved_timestamps),
            "source": self.metadata.source,
            "generated_at": (
                self.metadata.generated_at.isoformat()
                if self.metadata.generated_at is not None
                else None
            ),
        }
