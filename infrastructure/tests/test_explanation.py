"""Member 3 (Deon) — tests for infrastructure/backend/explanation/templates.py."""

from __future__ import annotations

import json
from pathlib import Path

import pytest

from infrastructure.backend.explanation.templates import (
    ExplanationValidationError,
    format_explanation,
)

_REPO_ROOT = Path(__file__).parent.parent.parent
_PLAN_PATH = _REPO_ROOT / "reports" / "example_plan_response.json"


@pytest.fixture(scope="module")
def example_plan() -> dict:
    with open(_PLAN_PATH) as fh:
        return json.load(fh)


@pytest.fixture
def minimal_room() -> dict:
    return {
        "id": "test-room",
        "volume_m3": 32.0,
        "comfort_floor_c": 18.0,
        "location": {"lat": 59.33, "lon": 18.06},
    }


# ---------------------------------------------------------------------------
# Action line tests
# ---------------------------------------------------------------------------

def test_action_lines_window(minimal_room):
    plan = {
        "actions": [
            {
                "type": "window",
                "start": "2026-01-15T04:30:00Z",
                "end": "2026-01-15T04:50:00Z",
                "level": "cracked",
            }
        ],
        "metrics": {
            "hours_co2_above_1000": 0.0,
            "mean_pm25_occupied": 0.0,
            "min_temp_c": 18.0,
            "energy_kwh": 0.0,
            "cost": 0.0,
        },
        "confidence": {"level": "high", "reasons": []},
        "horizon_h": 24,
        "do_nothing": {
            "metrics": {
                "hours_co2_above_1000": 0.0,
                "mean_pm25_occupied": 0.0,
                "min_temp_c": 18.0,
                "energy_kwh": 0.0,
                "cost": 0.0,
            }
        },
    }
    result = format_explanation(plan, minimal_room)
    lines = result["action_lines"]
    assert len(lines) == 1
    line = lines[0].lower()
    assert "window" in line
    assert "cracked" in line
    assert "04:30" in lines[0]
    assert "04:50" in lines[0]


def test_action_lines_purifier(minimal_room):
    plan = {
        "actions": [
            {
                "type": "purifier",
                "start": "2026-01-15T00:00:00Z",
                "end": "2026-01-16T00:00:00Z",
                "level": "on",
            }
        ],
        "metrics": {
            "hours_co2_above_1000": 0.0,
            "mean_pm25_occupied": 0.0,
            "min_temp_c": 18.0,
            "energy_kwh": 0.0,
            "cost": 0.0,
        },
        "confidence": {"level": "medium", "reasons": []},
        "horizon_h": 24,
        "do_nothing": {
            "metrics": {
                "hours_co2_above_1000": 0.0,
                "mean_pm25_occupied": 0.0,
                "min_temp_c": 18.0,
                "energy_kwh": 0.0,
                "cost": 0.0,
            }
        },
    }
    result = format_explanation(plan, minimal_room)
    lines = result["action_lines"]
    assert len(lines) == 1
    assert "purifier" in lines[0].lower()
    assert "on" in lines[0].lower()


def test_action_lines_heater(minimal_room):
    plan = {
        "actions": [
            {
                "type": "heater",
                "start": "2026-01-15T00:00:00Z",
                "end": "2026-01-16T00:00:00Z",
                "level": 18.0,
            }
        ],
        "metrics": {
            "hours_co2_above_1000": 0.0,
            "mean_pm25_occupied": 0.0,
            "min_temp_c": 18.0,
            "energy_kwh": 0.0,
            "cost": 0.0,
        },
        "confidence": {"level": "low", "reasons": []},
        "horizon_h": 24,
        "do_nothing": {
            "metrics": {
                "hours_co2_above_1000": 0.0,
                "mean_pm25_occupied": 0.0,
                "min_temp_c": 18.0,
                "energy_kwh": 0.0,
                "cost": 0.0,
            }
        },
    }
    result = format_explanation(plan, minimal_room)
    lines = result["action_lines"]
    assert len(lines) == 1
    assert "heater" in lines[0].lower()
    assert "18" in lines[0]


# ---------------------------------------------------------------------------
# Metric lines tests
# ---------------------------------------------------------------------------

def test_metric_lines_all_present(example_plan, minimal_room):
    result = format_explanation(example_plan, minimal_room)
    m_lines = result["metric_lines"]
    # Must have exactly 5 lines for the 5 metric fields.
    assert len(m_lines) == 5
    combined = " ".join(m_lines).lower()
    assert "co" in combined        # CO₂
    assert "pm" in combined        # PM2.5
    assert "temp" in combined      # temperature
    assert "energy" in combined    # energy
    assert "cost" in combined      # cost


# ---------------------------------------------------------------------------
# Confidence note tests
# ---------------------------------------------------------------------------

def test_confidence_note_levels(minimal_room):
    notes: set[str] = set()
    for level in ("high", "medium", "low"):
        plan = {
            "actions": [],
            "metrics": {
                "hours_co2_above_1000": 0.0,
                "mean_pm25_occupied": 0.0,
                "min_temp_c": 18.0,
                "energy_kwh": 0.0,
                "cost": 0.0,
            },
            "confidence": {"level": level, "reasons": []},
            "horizon_h": 24,
            "do_nothing": {
                "metrics": {
                    "hours_co2_above_1000": 0.0,
                    "mean_pm25_occupied": 0.0,
                    "min_temp_c": 18.0,
                    "energy_kwh": 0.0,
                    "cost": 0.0,
                }
            },
        }
        result = format_explanation(plan, minimal_room)
        note = result["confidence_note"]
        assert note, f"Empty confidence_note for level {level!r}"
        notes.add(note)
    # All three levels must produce distinct strings.
    assert len(notes) == 3


# ---------------------------------------------------------------------------
# Summary test
# ---------------------------------------------------------------------------

def test_summary_contains_confidence_level(example_plan, minimal_room):
    result = format_explanation(example_plan, minimal_room)
    level = example_plan["confidence"]["level"]
    assert level in result["summary"]


# ---------------------------------------------------------------------------
# Validator test
# ---------------------------------------------------------------------------

def test_validator_rejects_invented_number(minimal_room):
    """format_explanation raises ExplanationValidationError for invented numbers."""
    plan = {
        "actions": [],
        "metrics": {
            "hours_co2_above_1000": 1.0,
            "mean_pm25_occupied": 2.0,
            "min_temp_c": 18.0,
            "energy_kwh": 5.0,
            "cost": 1.0,
        },
        "confidence": {"level": "high", "reasons": []},
        "horizon_h": 24,
        "do_nothing": {
            "metrics": {
                "hours_co2_above_1000": 1.0,
                "mean_pm25_occupied": 2.0,
                "min_temp_c": 18.0,
                "energy_kwh": 5.0,
                "cost": 1.0,
            }
        },
    }

    # Monkey-patch _build_summary to inject a fake number.
    from infrastructure.backend.explanation import templates as tmpl

    original_build = tmpl._build_summary

    def _patched_summary(plan_dict, room_dict):
        return "This plan saves 99999.9 kWh which is not in the plan."

    tmpl._build_summary = _patched_summary
    try:
        with pytest.raises(ExplanationValidationError):
            format_explanation(plan, minimal_room)
    finally:
        tmpl._build_summary = original_build
