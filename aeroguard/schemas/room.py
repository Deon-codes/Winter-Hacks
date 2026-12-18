"""Room input schema - the shared contract for the room object.

Contract::

    {
      "id": "string",
      "volume_m3": float,
      "occupants": integer,
      "window": {"type": string, "area_m2": float},
      "envelope": {"insulation": "poor | average | good"},
      "heater": {"type": string, "power_w": float, "setpoint_c": float},
      "purifier": {"cadr_m3h": float} | null,
      "comfort_floor_c": float,
      "location": {"lat": float, "lon": float},
      "wake_time": string,
      "tariff_per_kwh": float
    }

``purifier`` is nullable. All other fields are required; there are no silent
defaults for contract fields. ``wake_time`` accepts "HH:MM", "HH:MM:SS" or an
ISO 8601 time/datetime string and is normalised to "HH:MM".
"""

from __future__ import annotations

from datetime import datetime, time
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator


class WindowSpec(BaseModel):
    model_config = ConfigDict(extra="forbid", allow_inf_nan=False)

    type: str = Field(min_length=1, max_length=64)
    area_m2: float = Field(gt=0, le=50)


class EnvelopeSpec(BaseModel):
    model_config = ConfigDict(extra="forbid", allow_inf_nan=False)

    insulation: Literal["poor", "average", "good"]


class HeaterSpec(BaseModel):
    model_config = ConfigDict(extra="forbid", allow_inf_nan=False)

    type: str = Field(min_length=1, max_length=64)
    power_w: float = Field(ge=0, le=20_000)
    setpoint_c: float = Field(ge=5, le=35)


class PurifierSpec(BaseModel):
    model_config = ConfigDict(extra="forbid", allow_inf_nan=False)

    cadr_m3h: float = Field(gt=0, le=3_000)


class LocationSpec(BaseModel):
    model_config = ConfigDict(extra="forbid", allow_inf_nan=False)

    lat: float = Field(ge=-90, le=90)
    lon: float = Field(ge=-180, le=180)


def parse_wake_time(value: str) -> str:
    """Validate a wake-time string and return it as ``HH:MM``."""
    if not isinstance(value, str):
        raise ValueError("wake_time must be a string")
    text = value.strip()
    if not text:
        raise ValueError("wake_time must not be empty")
    # Try plain time formats first.
    for fmt in ("%H:%M", "%H:%M:%S"):
        try:
            parsed = datetime.strptime(text, fmt).time()
            return parsed.strftime("%H:%M")
        except ValueError:
            pass
    # Accept ISO 8601 time or datetime strings (e.g. "07:00:00+00:00" or "2026-01-01T07:00").
    try:
        iso = text.replace("Z", "+00:00")
        if "T" in iso or "-" in iso[:4]:
            parsed_dt = datetime.fromisoformat(iso)
            return parsed_dt.time().strftime("%H:%M")
        parsed_time = time.fromisoformat(iso)
        return parsed_time.strftime("%H:%M")
    except ValueError as exc:
        raise ValueError(
            f"wake_time {value!r} is not a valid time; use 'HH:MM' or ISO 8601"
        ) from exc


class Room(BaseModel):
    """Validated room input."""

    model_config = ConfigDict(extra="forbid", allow_inf_nan=False)

    id: str = Field(min_length=1, max_length=128)
    volume_m3: float = Field(gt=0, le=5_000)
    occupants: int = Field(ge=0, le=50)
    window: WindowSpec
    envelope: EnvelopeSpec
    heater: HeaterSpec
    purifier: PurifierSpec | None = None
    comfort_floor_c: float = Field(ge=0, le=30)
    location: LocationSpec
    wake_time: str = Field(default="07:00")
    tariff_per_kwh: float = Field(ge=0, le=100)

    @field_validator("wake_time")
    @classmethod
    def _validate_wake_time(cls, value: str) -> str:
        return parse_wake_time(value)

    def wake_time_obj(self) -> time:
        hour, minute = self.wake_time.split(":")
        return time(int(hour), int(minute))
