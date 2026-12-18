"""Shared fixtures for the AeroGuard test suite."""

from __future__ import annotations

from datetime import datetime, timedelta, timezone

import numpy as np
import pytest

from aeroguard.config import Settings
from aeroguard.optimisation.planner import generate_plan_detailed
from aeroguard.schemas.forecast import Forecast
from aeroguard.schemas.room import Room

START = datetime(2026, 1, 15, 0, 0, tzinfo=timezone.utc)


def make_room(**overrides) -> Room:
    data = {
        "id": "test-room",
        "volume_m3": 32.0,
        "occupants": 1,
        "window": {"type": "casement", "area_m2": 1.5},
        "envelope": {"insulation": "average"},
        "heater": {"type": "radiator", "power_w": 2000.0, "setpoint_c": 20.0},
        "purifier": {"cadr_m3h": 150.0},
        "comfort_floor_c": 18.0,
        "location": {"lat": 59.33, "lon": 18.06},
        "wake_time": "07:00",
        "tariff_per_kwh": 0.2,
    }
    data.update(overrides)
    return Room.model_validate(data)


def make_forecast(
    *,
    start: datetime = START,
    hours: int = 24,
    temp_fn=None,
    pm_fn=None,
    metadata: dict | None = None,
) -> Forecast:
    ts = [start + timedelta(hours=h) for h in range(hours + 1)]
    if temp_fn is None:
        temps = [round(-5.0 + 3.0 * float(np.sin(h / 24.0 * 2.0 * np.pi)), 3) for h in range(hours + 1)]
    else:
        temps = [temp_fn(h) for h in range(hours + 1)]
    if pm_fn is None:
        pms = [round(15.0 + 5.0 * float(np.cos(h / 24.0 * 2.0 * np.pi)), 3) for h in range(hours + 1)]
    else:
        pms = [pm_fn(h) for h in range(hours + 1)]
    meta = {
        "generated_at": start,
        "source": "forecast_api",
        "resolution_hours": 1.0,
        "station_distance_km": 3.0,
        "has_local_observations": False,
    }
    if metadata:
        meta.update(metadata)
    return Forecast(timestamps=ts, outdoor_temp_c=temps, outdoor_pm25_ugm3=pms, metadata=meta)


@pytest.fixture(scope="session")
def demo_room() -> Room:
    return make_room()


@pytest.fixture(scope="session")
def demo_forecast() -> Forecast:
    return make_forecast()


@pytest.fixture(scope="session")
def fast_settings() -> Settings:
    return Settings(mc_samples=16, max_full_candidates=16, window_start_interval_minutes=60, seed=123)


@pytest.fixture(scope="session")
def planned_outcome(demo_room, demo_forecast, fast_settings):
    return generate_plan_detailed(demo_room, demo_forecast, fast_settings, now=START)
