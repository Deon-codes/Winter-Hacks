"""Tests for the candidate generator, planner, recommendations and report contract."""

from __future__ import annotations

import numpy as np
import pytest

from aeroguard.config import Settings
from aeroguard.optimisation.candidates import (
    CandidatePlan,
    WindowEvent,
    candidate_to_schedules,
    generate_candidates,
    heater_setpoint_candidates,
    window_patterns,
)
from aeroguard.optimisation.planner import generate_plan, generate_plan_detailed
from aeroguard.simulation.schedules import WINDOW_CRACKED, WINDOW_WIDE, TimeGrid

from tests.conftest import START, make_forecast, make_room

CONTRACT_KEYS = {
    "generated_at",
    "horizon_h",
    "actions",
    "predicted",
    "metrics",
    "alternatives",
    "do_nothing",
    "confidence",
}
METRIC_KEYS = {
    "hours_co2_above_1000",
    "mean_pm25_occupied",
    "min_temp_c",
    "energy_kwh",
    "cost",
}


def test_candidate_space_is_bounded_and_enumerated_every_15_minutes():
    settings = Settings()
    grid = TimeGrid.build(START, 24, 5)
    windows = window_patterns(grid, settings)
    expected = 1 + sum(
        1
        for start in range(0, grid.n_steps, 3)  # every 15 min
        for dur_steps in (1, 2, 3, 4)  # 5, 10, 15, 20 min
        for _ in (0, 1)  # cracked, wide
        if start + dur_steps <= grid.n_steps
    )
    assert len(windows) == expected
    assert windows[0] is None
    starts = sorted({w.start_step for w in windows if w is not None})
    assert starts[:5] == [0, 3, 6, 9, 12]
    durations = sorted({w.duration_steps for w in windows if w is not None})
    assert durations == [1, 2, 3, 4]

    candidates = generate_candidates(grid, settings, has_purifier=True, comfort_floor_c=18.0)
    assert len(candidates) == len(windows) * len(settings.purifier_modes) * len(heater_setpoint_candidates(settings, 18.0))
    assert len(candidates) > 5000  # thousands of candidates


def test_heater_setpoints_respect_comfort_floor():
    settings = Settings()
    assert heater_setpoint_candidates(settings, 18.0) == [18.0, 19.0, 20.0, 21.0]
    assert heater_setpoint_candidates(settings, 20.0) == [20.0, 21.0]
    assert heater_setpoint_candidates(settings, 22.0) == [22.0]


def test_purifier_null_removes_purifier_candidates():
    settings = Settings()
    grid = TimeGrid.build(START, 24, 5)
    cands = generate_candidates(grid, settings, has_purifier=False, comfort_floor_c=18.0)
    assert all(c.purifier_mode == "off" for c in cands)
    assert len(cands) == len(window_patterns(grid, settings)) * 4


def test_candidate_to_schedules_matches_window_event():
    grid = TimeGrid.build(START, 24, 5)
    c = CandidatePlan(
        heater_setpoint_c=19.0,
        purifier_mode="on",
        window=WindowEvent(start_step=12, duration_steps=2, intensity="wide"),
    )
    s = candidate_to_schedules(c, grid)
    assert np.all(s.window_state[12:14] == WINDOW_WIDE)
    assert np.sum(s.window_state == WINDOW_WIDE) == 2
    assert np.all(s.purifier_on)
    assert np.all(s.heater_setpoint_c == 19.0)
    cracked = CandidatePlan(20.0, "off", WindowEvent(start_step=0, duration_steps=1, intensity="cracked"))
    s2 = candidate_to_schedules(cracked, grid)
    assert s2.window_state[0] == WINDOW_CRACKED
    assert not np.any(s2.purifier_on)


def test_plan_matches_shared_contract(planned_outcome, demo_room):
    plan = planned_outcome.plan
    data = plan.model_dump(mode="json")
    assert set(data.keys()) == CONTRACT_KEYS
    assert set(data["metrics"].keys()) == METRIC_KEYS
    assert set(data["predicted"].keys()) == {"co2_ppm", "pm25_ugm3", "temp_c"}
    assert data["horizon_h"] == 24
    for series in ("co2_ppm", "pm25_ugm3", "temp_c"):
        band = data["predicted"][series]
        assert set(band.keys()) == {"p10", "p50", "p90"}
        n = len(band["p50"])
        assert n == 289  # 24 h at 5 min + initial point
        assert len(band["p10"]) == n and len(band["p90"]) == n
        assert all(lo <= mid <= hi for lo, mid, hi in zip(band["p10"], band["p50"], band["p90"]))
    assert data["confidence"]["level"] in {"high", "medium", "low"}
    assert len(data["confidence"]["reasons"]) >= 1
    assert isinstance(data["alternatives"], list)
    assert isinstance(data["do_nothing"], dict)


def test_plan_respects_comfort_floor_and_action_structure(planned_outcome, demo_room):
    plan = planned_outcome.plan
    assert plan.metrics.min_temp_c >= demo_room.comfort_floor_c - 1e-9
    assert min(plan.predicted.temp_c.p10) >= demo_room.comfort_floor_c - 1e-6
    for action in plan.actions:
        assert action.type in {"window", "purifier", "heater"}
        assert action.end > action.start
        if action.type == "window":
            assert action.level in {"cracked", "wide"}
        if action.type == "heater":
            assert 18.0 <= float(action.level) <= 21.0
    assert any(a.type == "heater" for a in plan.actions)


def test_three_recommendations_and_selected_plan(planned_outcome):
    plan = planned_outcome.plan
    alts = {a.key: a for a in plan.alternatives}
    assert set(alts.keys()) == {"CHEAPEST", "CLEANEST", "BALANCED"}
    assert alts["CHEAPEST"].metrics.cost <= alts["CLEANEST"].metrics.cost + 1e-9
    assert alts["CLEANEST"].metrics.mean_pm25_occupied <= alts["CHEAPEST"].metrics.mean_pm25_occupied + 1e-9
    for alt in plan.alternatives:
        assert alt.metrics.min_temp_c >= 18.0 - 1e-9
        assert len(alt.tradeoffs) >= 1
    # Default recommendation is BALANCED, so it equals the main plan.
    assert plan.metrics == alts["BALANCED"].metrics
    assert plan.actions == alts["BALANCED"].actions
    assert alts["CHEAPEST"].on_pareto_front is True
    assert alts["CLEANEST"].on_pareto_front is True
    assert len(planned_outcome.pareto_front) >= 1


def test_robust_metrics_are_conservative_for_each_direction(planned_outcome):
    for summary in planned_outcome.recommendations.values():
        assert summary.robust_cost >= summary.p50_cost - 1e-9
        assert summary.robust_pm25_occupied >= summary.p50_pm25_occupied - 1e-9
        assert summary.robust_co2_hours >= summary.p50_co2_hours - 1e-9
        assert summary.robust_min_temp_c <= summary.p50_min_temp_c + 1e-9
        assert summary.robust_min_temp_c >= 18.0 - 1e-9
        assert summary.p10_min_temp_c >= 18.0 - 1e-9


def test_do_nothing_comparison_is_present(planned_outcome):
    dn = planned_outcome.plan.do_nothing
    assert dn.metrics.min_temp_c == pytest.approx(dn.summary["median_min_temp_c"], abs=0.5)
    assert set(dn.comparison.keys()) >= {
        "delta_hours_co2_above_1000",
        "delta_mean_pm25_occupied",
        "delta_cost",
    }
    # Do-nothing action list contains only the configured heater action (no window/purifier).
    assert all(a.type == "heater" for a in dn.actions)


def test_planner_search_statistics_are_measured(planned_outcome, fast_settings):
    stats = planned_outcome.stats
    assert stats.candidates_generated == stats.candidates_nominal
    assert stats.nominal_simulations == stats.candidates_generated
    assert 0 < stats.candidates_full_mc < stats.candidates_generated
    assert stats.mc_samples == fast_settings.mc_samples
    assert stats.mc_simulations >= stats.candidates_full_mc * fast_settings.mc_samples
    assert stats.runtime_ms > 0
    assert stats.feasible_candidates >= 1
    assert stats.pareto_front_size >= 1
    assert "nominal_evaluation" in stats.timing_ms


def test_recommendation_setting_selects_matching_alternative(demo_room, demo_forecast, fast_settings):
    cheapest_settings = fast_settings.model_copy(update={"recommendation": "cheapest"})
    plan = generate_plan(demo_room, demo_forecast, cheapest_settings, now=START)
    cheapest = [a for a in plan.alternatives if a.key == "CHEAPEST"][0]
    assert plan.metrics == cheapest.metrics
    assert plan.actions == cheapest.actions


def test_plan_generation_is_reproducible(demo_room, demo_forecast, fast_settings, planned_outcome):
    plan_again = generate_plan(demo_room, demo_forecast, fast_settings, now=START)
    assert plan_again.metrics == planned_outcome.plan.metrics
    assert plan_again.actions == planned_outcome.plan.actions
    assert plan_again.predicted == planned_outcome.plan.predicted


def test_room_without_purifier_has_no_purifier_actions(demo_forecast, fast_settings):
    room = make_room(purifier=None)
    plan = generate_plan(room, demo_forecast, fast_settings, now=START)
    assert all(a.type != "purifier" for a in plan.actions)
    assert all(a.type != "purifier" for alt in plan.alternatives for a in alt.actions)
