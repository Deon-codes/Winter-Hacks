"""Tests for confidence scoring, station calibration and conservative planning."""

from __future__ import annotations

from datetime import datetime, timedelta, timezone

import pytest
from pydantic import ValidationError

from aeroguard.config import Settings
from aeroguard.confidence.calibration import apply_station_calibration
from aeroguard.confidence.scoring import assess_confidence
from aeroguard.optimisation.planner import generate_plan_detailed
from aeroguard.schemas.forecast import Forecast, StationCalibration
from aeroguard.simulation.schedules import TimeGrid

from tests.conftest import START, make_forecast, make_room


def _grid(minutes: int = 5) -> TimeGrid:
    return TimeGrid.build(START, 24, minutes)


def _score(forecast, now=START, settings=None):
    return assess_confidence(forecast, _grid(), now, settings or Settings())


def test_fresh_complete_forecast_scores_high():
    forecast = make_forecast()
    result = _score(forecast)
    assert result.level == "high"
    assert result.score >= 75
    assert len(result.reasons) >= 1


def test_stale_coarse_distant_forecast_scores_low():
    forecast = make_forecast(
        metadata={
            "generated_at": START - timedelta(hours=30),
            "source": "unknown",
            "resolution_hours": 6.0,
            "station_distance_km": 80.0,
            "has_local_observations": False,
        }
    )
    result = _score(forecast)
    assert result.level == "low"
    joined = " ".join(result.reasons).lower()
    assert "old" in joined
    assert "coarse" in joined
    assert "km" in joined


def test_missing_metadata_is_penalised():
    forecast = make_forecast(metadata={})
    data = forecast.model_dump()
    data["metadata"] = {}
    stripped = Forecast.model_validate(data)
    result = _score(stripped)
    assert result.level in {"medium", "low"}
    assert result.score < 95
    joined = " ".join(result.reasons).lower()
    assert "age" in joined or "unknown" in joined


def test_missing_values_reduce_confidence_and_are_flagged():
    forecast = make_forecast()
    data = forecast.model_dump()
    temps = list(data["outdoor_temp_c"])
    for i in range(1, 8):
        temps[i] = None
    data["outdoor_temp_c"] = temps
    with_missing = Forecast.model_validate(data)
    base = _score(forecast)
    missing = _score(with_missing)
    assert missing.score < base.score
    assert any("missing" in r.lower() for r in missing.reasons)


def test_forecast_coverage_gap_reduces_confidence():
    short = make_forecast(hours=12)
    full = make_forecast(hours=24)
    short_score = _score(short)
    full_score = _score(full)
    assert short_score.score < full_score.score
    assert any("cover" in r.lower() or "gap" in r.lower() for r in short_score.reasons)


def test_synthetic_source_is_flagged_in_confidence():
    forecast = make_forecast(metadata={"source": "synthetic_replay"})
    result = _score(forecast)
    assert any("synthetic" in r.lower() for r in result.reasons)
    assert result.score < _score(make_forecast()).score


def test_station_distance_affects_confidence():
    near = make_forecast(metadata={"station_distance_km": 2.0})
    far = make_forecast(metadata={"station_distance_km": 60.0})
    assert _score(near).score > _score(far).score


def test_calibration_ratio_applied_and_decays():
    settings = Settings()
    forecast = make_forecast()
    data = forecast.model_dump()
    data["metadata"] = {
        "generated_at": START,
        "source": "forecast_api",
        "resolution_hours": 1.0,
        "station_distance_km": 2.0,
        "calibration": {
            "pm25_ratio": 1.5,
            "temp_offset_c": 2.0,
            "observed_at": START.isoformat(),
        },
    }
    forecast = Forecast.model_validate(data)
    corrected, info = apply_station_calibration(forecast, START, settings)
    assert info.applied is True
    assert info.weight == pytest.approx(1.0)
    assert corrected.outdoor_pm25_ugm3[0] == pytest.approx(forecast.outdoor_pm25_ugm3[0] * 1.5)
    assert corrected.outdoor_temp_c[0] == pytest.approx(forecast.outdoor_temp_c[0] + 2.0)
    assert info.status == "applied"

    # Half a decay time later the weight is exp(-0.5).
    later = START + timedelta(hours=settings.calibration_decay_hours * 0.5)
    corrected2, info2 = apply_station_calibration(forecast, later, settings)
    assert info2.applied is True
    expected_weight = pytest.approx(0.60653065, abs=1e-5)
    assert info2.weight == expected_weight
    expected_pm = forecast.outdoor_pm25_ugm3[0] * (1 + 0.60653065 * 0.5)
    assert corrected2.outdoor_pm25_ugm3[0] == pytest.approx(expected_pm, rel=1e-4)


def test_stale_calibration_is_ignored():
    settings = Settings()
    forecast = make_forecast()
    data = forecast.model_dump()
    data["metadata"] = {
        "generated_at": START,
        "station_distance_km": 2.0,
        "calibration": {
            "pm25_ratio": 1.5,
            "observed_at": (START - timedelta(hours=40)).isoformat(),
        },
    }
    forecast = Forecast.model_validate(data)
    corrected, info = apply_station_calibration(forecast, START, settings)
    assert info.applied is False
    assert info.status == "not_applied"
    assert "older than" in info.reason
    assert corrected.outdoor_pm25_ugm3 == forecast.outdoor_pm25_ugm3


def test_no_calibration_leaves_forecast_unchanged():
    forecast = make_forecast()
    corrected, info = apply_station_calibration(forecast, START, Settings())
    assert info.applied is False
    assert info.status == "none"
    assert corrected.outdoor_pm25_ugm3 == forecast.outdoor_pm25_ugm3


def test_invalid_calibration_values_are_rejected():
    with pytest.raises(ValidationError):
        StationCalibration(pm25_ratio=0.0, observed_at=START)
    with pytest.raises(ValidationError):
        StationCalibration(pm25_ratio=-1.0, observed_at=START)
    with pytest.raises(ValidationError):
        StationCalibration(observed_at=START)  # no ratio or offset


def test_low_confidence_changes_planning_to_conservative_options(demo_room, fast_settings):
    low_confidence_forecast = make_forecast(
        metadata={
            "generated_at": START - timedelta(hours=30),
            "source": "unknown",
            "resolution_hours": 6.0,
            "station_distance_km": 90.0,
            "has_local_observations": False,
        }
    )
    outcome = generate_plan_detailed(demo_room, low_confidence_forecast, fast_settings, now=START)
    plan = outcome.plan
    assert plan.confidence.level == "low"
    assert outcome.stats.low_confidence_conservative_filter is True
    assert any("conservative" in r.lower() for r in plan.confidence.reasons)
    window_actions = [a for a in plan.actions if a.type == "window"]
    for action in window_actions:
        assert action.level == "cracked"
        minutes = (action.end - action.start).total_seconds() / 60.0
        assert minutes <= 10.0
    # Every alternative in the low-confidence pool is also conservative.
    for alt in plan.alternatives:
        for action in alt.actions:
            if action.type == "window":
                assert action.level == "cracked"
                assert (action.end - action.start).total_seconds() / 60.0 <= 10.0
