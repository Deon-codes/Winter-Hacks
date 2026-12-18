"""Member 3 (Deon) — shared fixtures for infrastructure tests.

Does NOT import from tests/ (Member 1's conftest).
"""

from __future__ import annotations

import json
from datetime import datetime, timedelta, timezone
from pathlib import Path

import pytest

_REPO_ROOT = Path(__file__).parent.parent.parent

START = datetime(2026, 1, 15, 0, 0, tzinfo=timezone.utc)
_HOURS = 25


@pytest.fixture
def minimal_room_dict() -> dict:
    """Valid Room contract dict matching Member 1's Room schema."""
    return {
        "id": "test-room-infra",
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


@pytest.fixture
def minimal_outdoor_dict() -> dict:
    """Valid Forecast-compatible dict (25 h, temp=-5 °C, PM2.5=15 µg/m³)."""
    timestamps = [
        (START + timedelta(hours=h)).isoformat()
        for h in range(_HOURS)
    ]
    return {
        "timestamps": timestamps,
        "outdoor_temp_c": [-5.0] * _HOURS,
        "outdoor_pm25_ugm3": [15.0] * _HOURS,
        "metadata": {
            "source": "test",
            "generated_at": START.isoformat(),
            "resolution_hours": 1.0,
            "has_local_observations": False,
        },
    }


@pytest.fixture
def minimal_plan_dict() -> dict:
    """Load the example plan response from reports/."""
    plan_path = _REPO_ROOT / "reports" / "example_plan_response.json"
    with open(plan_path) as fh:
        return json.load(fh)
