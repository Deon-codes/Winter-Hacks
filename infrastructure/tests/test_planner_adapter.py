"""Member 3 (Deon) — tests for infrastructure/backend/planner_adapter.py."""

from __future__ import annotations

import os
from unittest.mock import patch

import pytest


# ---------------------------------------------------------------------------
# Shared fixtures
# ---------------------------------------------------------------------------

@pytest.fixture()
def room_dict():
    return {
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


@pytest.fixture()
def outdoor_dict():
    from datetime import datetime, timedelta, timezone
    start = datetime(2026, 1, 15, 0, 0, tzinfo=timezone.utc)
    ts = [(start + timedelta(hours=h)).isoformat() for h in range(25)]
    return {
        "timestamps": ts,
        "outdoor_temp_c": [-5.0] * 25,
        "outdoor_pm25_ugm3": [15.0] * 25,
        "metadata": {
            "source": "open-meteo",
            "generated_at": start.isoformat(),
            "resolution_hours": 1.0,
        },
    }


# ---------------------------------------------------------------------------
# Normal mode (no stub)
# ---------------------------------------------------------------------------

def test_run_plan_returns_dict(room_dict, outdoor_dict):
    """Real engine call returns a plan dict with required keys."""
    from infrastructure.backend.planner_adapter import run_plan
    result = run_plan(room_dict, outdoor_dict)
    assert isinstance(result, dict)
    for key in ("generated_at", "horizon_h", "actions", "predicted", "metrics",
                "alternatives", "do_nothing", "confidence"):
        assert key in result, f"Missing key: {key}"


def test_run_plan_raises_on_bad_input():
    """Without stub mode, engine failure raises PlannerError."""
    from infrastructure.backend.planner_adapter import PlannerError, run_plan
    with pytest.raises(PlannerError):
        run_plan({"id": "bad"}, {"not": "a forecast"})


# ---------------------------------------------------------------------------
# Stub mode (AEROGUARD_STUB_PLANNER=1)
# ---------------------------------------------------------------------------

def test_stub_returned_in_stub_mode_on_bad_input():
    """With stub mode enabled, bad input returns a stub dict instead of raising."""
    from infrastructure.backend.planner_adapter import run_plan
    with patch.dict(os.environ, {"AEROGUARD_STUB_PLANNER": "1"}):
        result = run_plan({"id": "bad"}, {"not": "a forecast"})
    assert result.get("stub") is True
    assert "reason" in result


def test_stub_has_all_contract_keys():
    """Stub contains all required Plan contract keys."""
    from infrastructure.backend.planner_adapter import run_plan
    with patch.dict(os.environ, {"AEROGUARD_STUB_PLANNER": "1"}):
        result = run_plan({"bad": "data"}, {})
    for key in ("generated_at", "horizon_h", "actions", "predicted", "metrics",
                "alternatives", "do_nothing", "confidence"):
        assert key in result, f"Stub missing key: {key}"


def test_stub_confidence_is_low():
    from infrastructure.backend.planner_adapter import run_plan
    with patch.dict(os.environ, {"AEROGUARD_STUB_PLANNER": "1"}):
        result = run_plan({}, {})
    assert result["confidence"]["level"] == "low"


def test_stub_not_returned_without_env_var(room_dict, outdoor_dict):
    """Stub mode off: a successful run does NOT set stub=True."""
    from infrastructure.backend.planner_adapter import run_plan
    # Ensure env var is absent
    env = {k: v for k, v in os.environ.items() if k != "AEROGUARD_STUB_PLANNER"}
    with patch.dict(os.environ, env, clear=True):
        result = run_plan(room_dict, outdoor_dict)
    assert result.get("stub") is not True
