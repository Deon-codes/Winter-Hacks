"""Runtime settings and structured logging for AeroGuard.

Settings are explicit data (no hidden mutable globals). Use ``Settings()`` for
defaults, or ``Settings.from_env()`` to override selected fields from
``AEROGUARD_*`` environment variables. Callers pass a Settings instance into the
planner and simulation functions.
"""

from __future__ import annotations

import json
import logging
import os
import sys
from typing import Any, Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator


class ComfortAssumptions(BaseModel):
    """Documented comfort-evaluation assumptions.

    These are configurable defaults, not claims about a specific occupant.
    ``sleeping_*`` applies during sleep hours, ``awake_*`` during the rest of the
    day. Air speed and relative humidity are held constant because the room input
    does not include humidity or air-speed measurements.
    """

    model_config = ConfigDict(extra="forbid", allow_inf_nan=False)

    sleeping_met: float = Field(default=0.7, gt=0, le=4.0)
    sleeping_clo: float = Field(default=1.5, ge=0, le=4.0)
    awake_met: float = Field(default=1.1, gt=0, le=4.0)
    awake_clo: float = Field(default=0.8, ge=0, le=4.0)
    air_speed_m_s: float = Field(default=0.1, ge=0, le=1.0)
    relative_humidity_pct: float = Field(default=50.0, ge=0, le=100)
    pmv_model: str = Field(default="7730-2005", min_length=1)


class Settings(BaseModel):
    """All tunable planner and simulation settings."""

    model_config = ConfigDict(extra="forbid", allow_inf_nan=False)

    # Time grid / horizon
    horizon_hours: int = Field(default=24, ge=1, le=72)
    timestep_minutes: Literal[5, 15] = 5

    # Uncertainty propagation
    mc_samples: int = Field(
        default=200,
        ge=0,
        le=1000,
        description="Monte Carlo parameter samples per candidate. 0 = deterministic nominal mode.",
    )
    seed: int = Field(default=20260101, ge=0, le=2**32 - 1)
    #: Conservative percentile for minimisation objectives (higher = worse).
    robust_percentile: float = Field(default=80.0, ge=50.0, le=95.0)
    #: Conservative percentile for the comfort-floor constraint (lower = colder).
    comfort_percentile: float = Field(default=10.0, ge=1.0, le=50.0)

    # Bounded search
    max_full_candidates: int = Field(default=128, ge=4, le=2000)
    heater_setpoints_c: tuple[float, ...] = (18.0, 19.0, 20.0, 21.0)
    window_durations_minutes: tuple[int, ...] = (5, 10, 15, 20)
    window_intensities: tuple[Literal["cracked", "wide"], ...] = ("cracked", "wide")
    purifier_modes: tuple[Literal["off", "on"], ...] = ("off", "on")
    window_start_interval_minutes: int = Field(default=15, ge=5, le=60)

    # Recommendation selection
    recommendation: Literal["balanced", "cheapest", "cleanest"] = "balanced"
    balanced_weights: tuple[float, float, float] = (1.0 / 3.0, 1.0 / 3.0, 1.0 / 3.0)

    # Confidence-aware planning
    confidence_high_min: float = Field(default=75.0, ge=0, le=100)
    confidence_medium_min: float = Field(default=50.0, ge=0, le=100)
    low_confidence_max_window_minutes: int = Field(default=10, ge=0, le=60)
    low_confidence_allow_wide: bool = False
    low_confidence_require_robust_comfort: bool = True

    # Station calibration (optional)
    calibration_decay_hours: float = Field(default=6.0, gt=0, le=168)
    calibration_max_age_hours: float = Field(default=12.0, gt=0, le=168)

    # Baseline strategies
    fixed_airing_duration_minutes: int = Field(default=10, ge=5, le=30)
    fixed_airing_intensity: Literal["cracked", "wide"] = "wide"
    triggered_airing_pm25_threshold_ugm3: float = Field(default=12.0, ge=0, le=200)
    triggered_airing_interval_hours: float = Field(default=2.0, gt=0, le=12)
    triggered_airing_duration_minutes: int = Field(default=10, ge=5, le=30)
    triggered_airing_intensity: Literal["cracked", "wide"] = "cracked"
    triggered_airing_start_hour: int = Field(default=6, ge=0, le=23)
    triggered_airing_end_hour: int = Field(default=23, ge=1, le=24)

    # Physical assumptions not supplied by the room contract
    particle_source_ug_h: float = Field(default=0.0, ge=0, le=1000)
    #: Parameters fixed by user override (name -> value). Validated against bounds.
    parameter_overrides: dict[str, float] = Field(default_factory=dict)

    comfort: ComfortAssumptions = Field(default_factory=ComfortAssumptions)

    # Service settings
    log_level: Literal["DEBUG", "INFO", "WARNING", "ERROR"] = "INFO"

    @field_validator("balanced_weights")
    @classmethod
    def _weights_valid(cls, value: tuple[float, float, float]) -> tuple[float, float, float]:
        if len(value) != 3:
            raise ValueError("balanced_weights must have exactly 3 entries")
        if any(w < 0 for w in value):
            raise ValueError("balanced_weights must be non-negative")
        if sum(value) <= 0:
            raise ValueError("balanced_weights must have a positive sum")
        return value

    @model_validator(mode="after")
    def _confidence_thresholds(self) -> "Settings":
        if self.confidence_medium_min > self.confidence_high_min:
            raise ValueError("confidence_medium_min must be <= confidence_high_min")
        return self

    @classmethod
    def from_env(cls, overrides: dict[str, Any] | None = None) -> "Settings":
        """Build settings from environment variables ``AEROGUARD_*``.

        Supported variables: AEROGUARD_TIMESTEP_MINUTES, AEROGUARD_MC_SAMPLES,
        AEROGUARD_SEED, AEROGUARD_LOG_LEVEL, AEROGUARD_RECOMMENDATION.
        """
        data: dict[str, Any] = {}
        mapping = {
            "AEROGUARD_TIMESTEP_MINUTES": ("timestep_minutes", int),
            "AEROGUARD_MC_SAMPLES": ("mc_samples", int),
            "AEROGUARD_SEED": ("seed", int),
            "AEROGUARD_LOG_LEVEL": ("log_level", str),
            "AEROGUARD_RECOMMENDATION": ("recommendation", str),
            "AEROGUARD_HORIZON_HOURS": ("horizon_hours", int),
            "AEROGUARD_MAX_FULL_CANDIDATES": ("max_full_candidates", int),
        }
        for env_name, (field, caster) in mapping.items():
            raw = os.environ.get(env_name)
            if raw is not None and raw != "":
                try:
                    data[field] = caster(raw)
                except ValueError as exc:
                    raise ValueError(f"Invalid value for {env_name}: {raw!r}") from exc
        if overrides:
            data.update(overrides)
        return cls(**data)


class _JsonFormatter(logging.Formatter):
    def format(self, record: logging.LogRecord) -> str:
        payload: dict[str, Any] = {
            "ts": self.formatTime(record, "%Y-%m-%dT%H:%M:%S%z"),
            "level": record.levelname,
            "logger": record.name,
            "message": record.getMessage(),
        }
        for key in ("event", "duration_ms", "candidates", "mc_simulations", "request_id"):
            value = getattr(record, key, None)
            if value is not None:
                payload[key] = value
        if record.exc_info:
            payload["exception"] = self.formatException(record.exc_info)
        return json.dumps(payload, default=str)


def configure_logging(level: str = "INFO") -> None:
    """Configure the ``aeroguard`` logger to emit one JSON object per line."""
    logger = logging.getLogger("aeroguard")
    logger.setLevel(level.upper())
    if not logger.handlers:
        handler = logging.StreamHandler(stream=sys.stderr)
        handler.setFormatter(_JsonFormatter())
        logger.addHandler(handler)
    logger.propagate = False


def get_logger(name: str) -> logging.Logger:
    """Return a child logger of ``aeroguard``."""
    return logging.getLogger(f"aeroguard.{name}")
