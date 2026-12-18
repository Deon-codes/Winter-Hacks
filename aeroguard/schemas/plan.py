"""Plan output contract and request/response schemas.

Plan output contract (top-level keys fixed by the shared contract)::

    {
      "generated_at": datetime,
      "horizon_h": 24,
      "actions": [{"type": "window|purifier|heater", "start": dt, "end": dt, "level": str|number}],
      "predicted": {"co2_ppm": {"p10": [], "p50": [], "p90": []},
                    "pm25_ugm3": {...}, "temp_c": {...}},
      "metrics": {"hours_co2_above_1000": float, "mean_pm25_occupied": float,
                  "min_temp_c": float, "energy_kwh": float, "cost": float},
      "alternatives": [],
      "do_nothing": {},
      "confidence": {"level": "high|medium|low", "reasons": []}
    }

``metrics`` are robust estimates of the selected plan: 80th percentiles for the
minimisation objectives (CO2 hours, PM2.5, cost) and the 10th percentile for
minimum temperature. In deterministic mode (``mc_samples=0``) they are the
nominal values.
"""

from __future__ import annotations

from datetime import datetime
from typing import Any, Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator

from aeroguard.schemas.forecast import Forecast, ensure_utc
from aeroguard.schemas.room import Room


class Action(BaseModel):
    """A single scheduled action interval."""

    model_config = ConfigDict(extra="forbid", allow_inf_nan=False)

    type: Literal["window", "purifier", "heater"]
    start: datetime
    end: datetime
    level: str | float

    @field_validator("start", "end")
    @classmethod
    def _utc(cls, value: datetime) -> datetime:
        return ensure_utc(value)

    @model_validator(mode="after")
    def _interval(self) -> "Action":
        if self.end <= self.start:
            raise ValueError("action end must be after start")
        if self.type == "window" and self.level not in ("cracked", "wide"):
            raise ValueError("window level must be 'cracked' or 'wide'")
        if self.type == "purifier" and self.level not in ("on", "off"):
            raise ValueError("purifier level must be 'on' or 'off'")
        if self.type == "heater":
            if isinstance(self.level, str):
                try:
                    float(self.level)
                except ValueError as exc:
                    raise ValueError("heater level must be a numeric setpoint in degrees C") from exc
        return self


class PlanMetrics(BaseModel):
    """Contract metrics object (exact keys, no extras)."""

    model_config = ConfigDict(extra="forbid", allow_inf_nan=False)

    hours_co2_above_1000: float = Field(ge=0)
    mean_pm25_occupied: float = Field(ge=0)
    min_temp_c: float
    energy_kwh: float = Field(ge=0)
    cost: float = Field(ge=0)


class PredictedBand(BaseModel):
    model_config = ConfigDict(extra="forbid", allow_inf_nan=False)

    p10: list[float]
    p50: list[float]
    p90: list[float]

    @model_validator(mode="after")
    def _consistent(self) -> "PredictedBand":
        n = len(self.p10)
        if n == 0:
            raise ValueError("prediction band must not be empty")
        if len(self.p50) != n or len(self.p90) != n:
            raise ValueError("prediction band arrays must have equal length")
        tol = 1e-6
        for lo, mid, hi in zip(self.p10, self.p50, self.p90):
            if lo > mid + tol or mid > hi + tol:
                raise ValueError("prediction band must satisfy p10 <= p50 <= p90")
        return self


class Predicted(BaseModel):
    model_config = ConfigDict(extra="forbid", allow_inf_nan=False)

    co2_ppm: PredictedBand
    pm25_ugm3: PredictedBand
    temp_c: PredictedBand

    @model_validator(mode="after")
    def _same_length(self) -> "Predicted":
        n = len(self.co2_ppm.p10)
        if len(self.pm25_ugm3.p10) != n or len(self.temp_c.p10) != n:
            raise ValueError("all predicted series must have the same number of points")
        return self


class ConfidenceOutput(BaseModel):
    model_config = ConfigDict(extra="forbid", allow_inf_nan=False)

    level: Literal["high", "medium", "low"]
    reasons: list[str]


class Alternative(BaseModel):
    """A named recommendation shown next to the selected plan."""

    model_config = ConfigDict(extra="forbid", allow_inf_nan=False)

    key: Literal["CHEAPEST", "CLEANEST", "BALANCED"]
    label: str
    description: str
    metrics: PlanMetrics
    summary: dict[str, Any] = Field(default_factory=dict)
    actions: list[Action]
    tradeoffs: list[str]
    on_pareto_front: bool = True


class DoNothingComparison(BaseModel):
    """Metrics of the do-nothing strategy evaluated on the same inputs."""

    model_config = ConfigDict(extra="forbid", allow_inf_nan=False)

    label: str = "Do nothing (windows closed, purifier off)"
    description: str
    metrics: PlanMetrics
    summary: dict[str, Any] = Field(default_factory=dict)
    actions: list[Action] = Field(default_factory=list)
    comparison: dict[str, float] = Field(default_factory=dict)


class Plan(BaseModel):
    """Shared Plan output contract."""

    model_config = ConfigDict(extra="forbid", allow_inf_nan=False)

    generated_at: datetime
    horizon_h: int
    actions: list[Action]
    predicted: Predicted
    metrics: PlanMetrics
    alternatives: list[Alternative]
    do_nothing: DoNothingComparison
    confidence: ConfidenceOutput

    @field_validator("generated_at")
    @classmethod
    def _utc_generated(cls, value: datetime) -> datetime:
        return ensure_utc(value)


class OccupancySegment(BaseModel):
    """Optional override of the default occupancy schedule on [start, end)."""

    model_config = ConfigDict(extra="forbid", allow_inf_nan=False)

    start: datetime
    end: datetime
    occupants: int = Field(ge=0, le=50)
    activity: Literal["sleeping", "awake_sedentary"] = "awake_sedentary"

    @field_validator("start", "end")
    @classmethod
    def _utc(cls, value: datetime) -> datetime:
        return ensure_utc(value)

    @model_validator(mode="after")
    def _ordering(self) -> "OccupancySegment":
        if self.end <= self.start:
            raise ValueError("occupancy segment end must be after start")
        return self


class InitialState(BaseModel):
    """Optional explicit indoor initial state. Missing fields use documented defaults."""

    model_config = ConfigDict(extra="forbid", allow_inf_nan=False)

    co2_ppm: float | None = Field(default=None, ge=250, le=10_000)
    pm25_ugm3: float | None = Field(default=None, ge=0, le=5000)
    temp_air_c: float | None = Field(default=None, ge=-30, le=50)
    temp_mass_c: float | None = Field(default=None, ge=-30, le=50)


class PlanRequest(BaseModel):
    model_config = ConfigDict(extra="forbid", allow_inf_nan=False)

    room: Room
    forecast: Forecast
    occupancy: list[OccupancySegment] | None = None
    initial_state: InitialState | None = None
    reference_time: datetime | None = None
    timestep_minutes: Literal[5, 15] | None = None
    mc_samples: int | None = Field(default=None, ge=0, le=1000)
    seed: int | None = Field(default=None, ge=0, le=2**32 - 1)
    recommendation: Literal["balanced", "cheapest", "cleanest"] | None = None

    @field_validator("reference_time")
    @classmethod
    def _utc_ref(cls, value: datetime | None) -> datetime | None:
        return ensure_utc(value) if value is not None else None


class SimulationRequest(BaseModel):
    model_config = ConfigDict(extra="forbid", allow_inf_nan=False)

    room: Room
    forecast: Forecast
    actions: list[Action] = Field(default_factory=list)
    horizon_hours: int | None = Field(default=None, ge=1, le=72)
    timestep_minutes: Literal[5, 15] | None = None
    occupancy: list[OccupancySegment] | None = None
    initial_state: InitialState | None = None
    include_comfort: bool = True
    parameter_overrides: dict[str, float] | None = None
    reference_time: datetime | None = None

    @field_validator("reference_time")
    @classmethod
    def _utc_ref(cls, value: datetime | None) -> datetime | None:
        return ensure_utc(value) if value is not None else None


class SimulationResponse(BaseModel):
    model_config = ConfigDict(extra="forbid", allow_inf_nan=False)

    generated_at: datetime
    horizon_h: float
    timestep_minutes: int
    timestamps: list[datetime]
    co2_ppm: list[float]
    pm25_ugm3: list[float]
    temp_air_c: list[float]
    temp_mass_c: list[float]
    temp_operative_c: list[float]
    pmv: list[float | None] | None = None
    ppd: list[float | None] | None = None
    comfort_note: str | None = None
    window_state: list[str]
    purifier_on: list[bool]
    heater_power_w: list[float]
    heater_setpoint_c: list[float]
    occupancy: list[int]
    metrics: PlanMetrics
    diagnostics: dict[str, Any]
    comfort_violation_hours: float = Field(ge=0)
    meta: dict[str, Any] = Field(default_factory=dict)


class ValidateRequest(BaseModel):
    model_config = ConfigDict(extra="forbid", allow_inf_nan=False)

    suite: Literal["analytical"] = "analytical"
    include_sensitivity: bool = False


class ValidateResponse(BaseModel):
    model_config = ConfigDict(extra="forbid", allow_inf_nan=False)

    status: Literal["passed", "failed"]
    benchmarks: list[dict[str, Any]]
    summary: dict[str, Any]
    meta: dict[str, Any] = Field(default_factory=dict)
