"""Tests for Monte Carlo parameter sampling, robust estimates and prediction bands."""

from __future__ import annotations

import numpy as np
import pytest

from aeroguard.config import Settings
from aeroguard.optimisation.candidates import CandidatePlan, WindowEvent
from aeroguard.optimisation.planner import generate_plan_detailed
from aeroguard.optimisation.robustness import (
    sample_parameter_draws,
    simulate_candidates,
    simulate_plan_trajectories,
)
from aeroguard.physics import parameters as param_registry
from aeroguard.simulation.engine import prepare_forecast
from aeroguard.simulation.schedules import TimeGrid, build_occupancy

from tests.conftest import START, make_forecast, make_room


def test_draws_are_reproducible_with_seed():
    room = make_room()
    s1 = Settings(mc_samples=50, seed=777)
    s2 = Settings(mc_samples=50, seed=777)
    s3 = Settings(mc_samples=50, seed=778)
    d1 = sample_parameter_draws(room, s1)
    d2 = sample_parameter_draws(room, s2)
    d3 = sample_parameter_draws(room, s3)
    assert d1.n_samples == 50
    for key in d1.arrays:
        assert np.array_equal(d1.arrays[key], d2.arrays[key])
    assert any(not np.array_equal(d1.arrays[k], d3.arrays[k]) for k in d1.arrays)


def test_draws_respect_documented_priors():
    room = make_room()
    settings = Settings(mc_samples=200, seed=5)
    draws = sample_parameter_draws(room, settings)
    assert "u_value" in draws.arrays
    u_prior = param_registry.get_parameter("u_value_average_w_m2k")
    assert np.all(draws.arrays["u_value"] >= u_prior.minimum - 1e-9)
    assert np.all(draws.arrays["u_value"] <= u_prior.maximum + 1e-9)
    ach_min, _, ach_max = param_registry.closed_ach_prior(room.envelope.insulation)
    assert np.all(draws.arrays["air_exchange_closed_ach"] >= ach_min - 1e-9)
    assert np.all(draws.arrays["air_exchange_closed_ach"] <= ach_max + 1e-9)
    for key, spec in (
        ("pm25_penetration_factor", "pm25_penetration_factor"),
        ("pm25_deposition_rate_per_h", "pm25_deposition_rate_per_h"),
        ("purifier_effectiveness_factor", "purifier_effectiveness_factor"),
    ):
        p = param_registry.get_parameter(spec)
        assert np.all(draws.arrays[key] >= p.minimum - 1e-9)
        assert np.all(draws.arrays[key] <= p.maximum + 1e-9)


def test_parameter_overrides_are_fixed():
    room = make_room()
    settings = Settings(mc_samples=20, seed=3, parameter_overrides={"pm25_penetration_factor": 0.8})
    draws = sample_parameter_draws(room, settings)
    assert "pm25_penetration_factor" not in draws.arrays
    params = __import__("aeroguard.simulation.engine", fromlist=["build_batched_parameters"]).build_batched_parameters(room, settings, draws=draws.arrays)
    assert np.allclose(params.penetration, 0.8)


def test_invalid_parameter_override_rejected():
    with pytest.raises(ValueError):
        param_registry.validate_overrides({"pm25_penetration_factor": 5.0})
    with pytest.raises(ValueError):
        param_registry.validate_overrides({"not_a_parameter": 1.0})


def _candidate_eval(room, forecast, settings, candidates):
    grid = TimeGrid.build(START, 24, settings.timestep_minutes)
    occ = build_occupancy(grid, room)
    fa = prepare_forecast(forecast, grid)
    draws = sample_parameter_draws(room, settings) if settings.mc_samples > 0 else None
    summaries, sims = simulate_candidates(
        candidates,
        grid=grid,
        forecast_arrays=fa,
        occupancy=occ,
        room=room,
        settings=settings,
        draws=draws,
    )
    return summaries, sims, draws, grid, fa, occ


def test_robust_percentiles_are_ordered_correctly():
    room = make_room()
    forecast = make_forecast()
    settings = Settings(mc_samples=40, seed=9)
    cands = [
        CandidatePlan(20.0, "on", None),
        CandidatePlan(20.0, "on", WindowEvent(start_step=57, duration_steps=4, intensity="cracked")),
    ]
    summaries, sims, *_ = _candidate_eval(room, forecast, settings, cands)
    assert sims == 2 * 40
    for s in summaries:
        # Minimisation objectives: p80 is worse (higher) than the median.
        assert s.robust_cost >= s.p50_cost - 1e-9
        assert s.robust_pm25_occupied >= s.p50_pm25_occupied - 1e-9
        assert s.robust_co2_hours >= s.p50_co2_hours - 1e-9
        # Minimum temperature: p10 is worse (lower) than the median.
        assert s.robust_min_temp_c <= s.p50_min_temp_c + 1e-9
        assert s.p10_min_temp_c <= s.p50_min_temp_c + 1e-9 <= s.p90_min_temp_c + 1e-9


def test_percentile_settings_control_robust_estimate():
    room = make_room()
    forecast = make_forecast()
    settings = Settings(mc_samples=40, seed=9, robust_percentile=50.0, comfort_percentile=50.0)
    cands = [CandidatePlan(20.0, "on", None)]
    summaries, _, *_ = _candidate_eval(room, forecast, settings, cands)
    s = summaries[0]
    assert s.robust_cost == pytest.approx(s.p50_cost, abs=1e-9)
    assert s.robust_pm25_occupied == pytest.approx(s.p50_pm25_occupied, abs=1e-9)
    assert s.robust_co2_hours == pytest.approx(s.p50_co2_hours, abs=1e-9)
    assert s.robust_min_temp_c == pytest.approx(s.p50_min_temp_c, abs=1e-9)


def test_trajectory_bands_satisfy_p10_le_p50_le_p90():
    room = make_room()
    forecast = make_forecast()
    settings = Settings(mc_samples=32, seed=21)
    grid = TimeGrid.build(START, 24, settings.timestep_minutes)
    occ = build_occupancy(grid, room)
    fa = prepare_forecast(forecast, grid)
    draws = sample_parameter_draws(room, settings)
    cand = CandidatePlan(20.0, "on", None)
    outcome = simulate_plan_trajectories(
        cand,
        grid=grid,
        forecast_arrays=fa,
        occupancy=occ,
        room=room,
        settings=settings,
        draws=draws,
    )
    assert outcome.trajectories is not None
    for key in ("co2_ppm", "pm25_ugm3", "temp_air_c"):
        arr = outcome.trajectories[key]
        assert arr.shape == (32, 289)
        p10, p50, p90 = np.percentile(arr, [10, 50, 90], axis=0)
        assert np.all(p10 <= p50 + 1e-9)
        assert np.all(p50 <= p90 + 1e-9)


def test_deterministic_mode_equals_single_nominal_run():
    room = make_room()
    forecast = make_forecast()
    settings = Settings(mc_samples=0, timestep_minutes=15)
    cand = CandidatePlan(20.0, "off", None)
    summaries, sims, *_ = _candidate_eval(room, forecast, settings, [cand])
    assert sims == 1
    s = summaries[0]
    assert s.n_samples == 1
    assert s.robust_cost == pytest.approx(s.p50_cost)
    assert s.p10_min_temp_c == pytest.approx(s.p50_min_temp_c)


def test_plan_reproducible_with_same_seed(demo_room, demo_forecast, fast_settings, planned_outcome):
    # Same settings, same seed -> identical plan metrics and actions.
    again = generate_plan_detailed(demo_room, demo_forecast, fast_settings, now=START)
    assert again.plan.metrics == planned_outcome.plan.metrics
    assert again.plan.actions == planned_outcome.plan.actions
