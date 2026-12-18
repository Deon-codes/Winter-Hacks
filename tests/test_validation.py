"""Analytical benchmarks, Hypothesis property tests, sensitivity and reports."""

from __future__ import annotations

from datetime import datetime, timedelta, timezone

import numpy as np
import pytest
from hypothesis import HealthCheck, given, settings as hyp_settings, assume
from hypothesis import strategies as st

from aeroguard.config import Settings
from aeroguard.physics import co2, pm25, thermal
from aeroguard.schemas.forecast import Forecast
from aeroguard.baselines.strategies import (
    BASELINE_STRATEGIES,
    build_baseline_schedules,
    evaluate_baseline,
)
from aeroguard.simulation.engine import prepare_forecast
from aeroguard.simulation.schedules import TimeGrid, build_occupancy
from aeroguard.validation import sensitivity as sensitivity_mod
from aeroguard.validation.benchmarks import run_analytical_benchmarks, summarise_benchmarks
from aeroguard.validation.report import build_validation_report
from aeroguard.validation.sensitivity import SENSITIVITY_OUTPUTS, run_sensitivity_analysis

from tests.conftest import START, make_forecast, make_room


# ---------------------------------------------------------------------------
# Analytical benchmarks
# ---------------------------------------------------------------------------


def test_all_analytical_benchmarks_pass():
    results = run_analytical_benchmarks()
    summary = summarise_benchmarks(results)
    assert summary["failed"] == 0, [r.to_dict() for r in results if not r.passed]
    assert summary["all_passed"] is True
    assert summary["total"] >= 14
    by_name = {r.name: r for r in results}
    # Required documented benchmark.
    assert "co2_benchmark_32m3_sleeper_1_1_ach" in by_name
    assert abs(float(by_name["co2_benchmark_32m3_sleeper_1_1_ach"].actual) - 730.0) <= 15.0
    assert "co2_low_ventilation_0_3_ach" in by_name
    assert "pm25_steady_state_formula" in by_name
    assert "thermal_mass_slower_than_air" in by_name
    assert "comfort_floor_rejection" in by_name


def test_benchmark_results_are_machine_readable():
    summary = summarise_benchmarks(run_analytical_benchmarks())
    assert set(summary.keys()) == {"total", "passed", "failed", "all_passed", "benchmarks"}
    for entry in summary["benchmarks"]:
        assert set(entry.keys()) >= {"name", "category", "passed", "expected", "actual", "tolerance"}
        assert isinstance(entry["passed"], bool)
        assert entry["category"] in {"co2", "pm25", "thermal", "comfort"}


# ---------------------------------------------------------------------------
# Hypothesis property-based tests
# ---------------------------------------------------------------------------

phys_settings = hyp_settings(max_examples=40, deadline=None, suppress_health_check=[HealthCheck.too_slow])


@given(
    gen1=st.floats(min_value=5.0, max_value=20.0),
    gen2=st.floats(min_value=5.0, max_value=20.0),
    vol=st.floats(min_value=10.0, max_value=200.0),
    ach=st.floats(min_value=0.1, max_value=10.0),
    c_out=st.floats(min_value=380.0, max_value=500.0),
)
@phys_settings
def test_property_co2_equilibrium_monotone_in_generation(gen1, gen2, vol, ach, c_out):
    assume(abs(gen1 - gen2) > 1e-3)
    low_gen, high_gen = min(gen1, gen2), max(gen1, gen2)
    eq_low = co2.co2_equilibrium_ppm(low_gen, vol, ach, c_out)
    eq_high = co2.co2_equilibrium_ppm(high_gen, vol, ach, c_out)
    assert eq_high > eq_low


@given(
    gen=st.floats(min_value=0.0, max_value=25.0),
    vol=st.floats(min_value=10.0, max_value=200.0),
    ach1=st.floats(min_value=0.1, max_value=10.0),
    ach2=st.floats(min_value=0.1, max_value=10.0),
    c_out=st.floats(min_value=380.0, max_value=500.0),
)
@phys_settings
def test_property_co2_excess_decreases_with_ventilation(gen, vol, ach1, ach2, c_out):
    assume(abs(ach1 - ach2) > 1e-3)
    low_ach, high_ach = min(ach1, ach2), max(ach1, ach2)
    excess_low = co2.co2_equilibrium_ppm(gen, vol, low_ach, c_out) - c_out
    excess_high = co2.co2_equilibrium_ppm(gen, vol, high_ach, c_out) - c_out
    assert excess_high <= excess_low + 1e-9


@given(
    c_in=st.floats(min_value=450.0, max_value=5000.0),
    c_out=st.floats(min_value=380.0, max_value=420.0),
    ach=st.floats(min_value=0.1, max_value=10.0),
    dt=st.floats(min_value=0.01, max_value=2.0),
)
@phys_settings
def test_property_co2_decays_towards_outdoor_without_generation(c_in, c_out, ach, dt):
    assume(c_in > c_out)
    c_next = co2.co2_step(c_in, c_out, 0.0, 50.0, ach, dt)
    assert c_out <= c_next < c_in


@given(
    c_out=st.floats(min_value=0.0, max_value=200.0),
    ach=st.floats(min_value=0.1, max_value=10.0),
    pen=st.floats(min_value=0.69, max_value=0.84),
    dep=st.floats(min_value=0.10, max_value=0.49),
    cadr=st.floats(min_value=0.0, max_value=500.0),
    vol=st.floats(min_value=10.0, max_value=200.0),
)
@phys_settings
def test_property_pm25_equilibrium_non_negative_and_responds_to_cadr(c_out, ach, pen, dep, cadr, vol):
    eq = pm25.pm25_equilibrium_ugm3(
        c_out, ach_per_h=ach, penetration=pen, deposition_k=dep, cadr_m3h=cadr, volume_m3=vol
    )
    eq_more = pm25.pm25_equilibrium_ugm3(
        c_out, ach_per_h=ach, penetration=pen, deposition_k=dep, cadr_m3h=cadr + 50.0, volume_m3=vol
    )
    assert eq >= 0.0
    assert eq_more <= eq + 1e-9


@given(
    c_out=st.floats(min_value=0.0, max_value=500.0),
    ach=st.floats(min_value=0.1, max_value=10.0),
    pen=st.floats(min_value=0.0, max_value=1.0),
    dep=st.floats(min_value=0.1, max_value=0.49),
    vol=st.floats(min_value=10.0, max_value=200.0),
)
@phys_settings
def test_property_pm25_penetration_and_outdoor_monotone(c_out, ach, pen, dep, vol):
    eq_low = pm25.pm25_equilibrium_ugm3(
        c_out, ach_per_h=ach, penetration=pen, deposition_k=dep, cadr_m3h=0.0, volume_m3=vol
    )
    eq_high_out = pm25.pm25_equilibrium_ugm3(
        c_out + 10.0, ach_per_h=ach, penetration=pen, deposition_k=dep, cadr_m3h=0.0, volume_m3=vol
    )
    eq_more_dep = pm25.pm25_equilibrium_ugm3(
        c_out, ach_per_h=ach, penetration=pen, deposition_k=dep + 0.05, cadr_m3h=0.0, volume_m3=vol
    )
    if pen > 0 and ach > 0:
        assert eq_high_out >= eq_low - 1e-9
    assert eq_more_dep <= eq_low + 1e-9


@given(
    c_out=st.floats(min_value=0.0, max_value=200.0),
    ach=st.floats(min_value=0.1, max_value=9.0),
    pen=st.floats(min_value=0.69, max_value=0.84),
    dep=st.floats(min_value=0.10, max_value=0.49),
    cadr=st.floats(min_value=0.0, max_value=400.0),
    vol=st.floats(min_value=10.0, max_value=200.0),
    dt=st.floats(min_value=0.01, max_value=1.0),
)
@phys_settings
def test_property_pm25_step_stays_non_negative(c_out, ach, pen, dep, cadr, vol, dt):
    c_next = pm25.pm25_step(
        1.0,
        c_out,
        c_out + 1.0,
        ach_per_h=ach,
        penetration=pen,
        deposition_k=dep,
        cadr_m3h=cadr,
        volume_m3=vol,
        dt_h=dt,
    )
    assert c_next >= -1e-9 and np.isfinite(c_next)


@given(
    power1=st.floats(min_value=0.0, max_value=5000.0),
    power2=st.floats(min_value=0.0, max_value=5000.0),
    t_out=st.floats(min_value=-25.0, max_value=5.0),
)
@phys_settings
def test_property_thermal_higher_heater_power_warms_room(power1, power2, t_out):
    assume(abs(power1 - power2) > 1.0)
    low_power, high_power = min(power1, power2), max(power1, power2)
    volume = 32.0
    area = thermal.envelope_area_m2(volume)
    kwargs = dict(
        t_out_c=np.full(9, t_out),
        ach_per_h=0.6,
        h_am=3.0 * area,
        h_mo=0.5 * area,
        c_a=thermal.air_heat_capacity_j_per_k(volume),
        c_m=thermal.thermal_mass_j_per_k(volume, 150_000.0),
        volume_m3=volume,
        heater_setpoint_c=25.0,
        q_people_w=80.0,
        ta0_c=15.0,
        tm0_c=15.0,
        dt_h=0.25,
    )
    low = thermal.simulate_thermal(heater_power_w=low_power, **kwargs)
    high = thermal.simulate_thermal(heater_power_w=high_power, **kwargs)
    assert high.temp_air_c[-1] >= low.temp_air_c[-1] - 1e-9


@given(
    ach_closed=st.floats(min_value=0.3, max_value=0.9),
    ach_open=st.floats(min_value=3.0, max_value=12.0),
)
@phys_settings
def test_property_open_window_increases_conductance(ach_closed, ach_open):
    h_closed = thermal.ventilation_conductance_w_per_k(ach_closed, 32.0)
    h_open = thermal.ventilation_conductance_w_per_k(ach_closed + ach_open, 32.0)
    assert h_open > h_closed


# ---------------------------------------------------------------------------
# Sensitivity report and validation report
# ---------------------------------------------------------------------------


def test_sensitivity_report_structure_with_stubbed_planner(monkeypatch):
    """Validate the machine-readable sensitivity report without a long sweep."""
    calls = {"n": 0}

    def fake_run_once(room, forecast, overrides, base):
        calls["n"] += 1
        # Deterministic pseudo-response to overrides for structure testing.
        bump = 1.0 if overrides else 0.0
        key = next(iter(overrides), "")
        seed_val = float(sum(ord(c) for c in key) % 7) if key else 0.0
        return {
            "hours_co2_above_1000": 10.0 + bump * seed_val,
            "mean_pm25_occupied": 5.0 + bump * (seed_val + 1.0),
            "energy_kwh": 8.0 + bump * 0.1 * seed_val,
            "cost": 1.6 + bump * 0.02 * seed_val,
            "recommended_ventilation_minutes": 10.0 + bump * 5.0,
        }

    monkeypatch.setattr(sensitivity_mod, "_run_once", fake_run_once)
    report = run_sensitivity_analysis(Settings(mc_samples=0))
    assert report["status"] == "completed"
    assert report["outputs"] == list(SENSITIVITY_OUTPUTS)
    assert len(report["parameters"]) >= 10
    assert "reduced" in report["search_reduction_note"].lower()
    for entry in report["parameters"]:
        assert set(entry["outputs"].keys()) == set(SENSITIVITY_OUTPUTS)
        for output in SENSITIVITY_OUTPUTS:
            values = entry["outputs"][output]
            assert set(values.keys()) == {"at_min", "at_max", "delta", "abs_delta"}
            assert values["abs_delta"] == pytest.approx(abs(values["delta"]), abs=1e-9)
    for output in SENSITIVITY_OUTPUTS:
        ranking = report["ranking"][output]
        assert len(ranking) == len(report["parameters"])
        abs_deltas = [item["abs_delta"] for item in ranking]
        assert abs_deltas == sorted(abs_deltas, reverse=True)
    assert calls["n"] > 0


def test_validation_report_structure():
    report = build_validation_report(include_sensitivity=False)
    assert report["analytical_validation"]["status"] == "passed"
    assert report["analytical_validation"]["summary"]["all_passed"] is True
    assert "separation_statement" in report
    assert "real-room" in report["separation_statement"].lower()
    assert report["real_room_validation"]["status"] == "not_performed"
    assert report["sensitivity"]["status"] == "not_run"
    assert isinstance(report["known_limitations"], list) and len(report["known_limitations"]) >= 5
    assert report["property_based_tests"]["status"] == "not_run"

    report_with_counts = build_validation_report(
        include_sensitivity=False,
        test_counts={"status": "passed", "passed": 42, "failed": 0, "total": 42, "summary_line": "42 passed"},
    )
    assert report_with_counts["property_based_tests"]["passed"] == 42


# ---------------------------------------------------------------------------
# Baseline strategies
# ---------------------------------------------------------------------------


def test_baseline_strategies_share_conditions_and_produce_comparable_metrics():
    room = make_room()
    forecast = make_forecast()
    settings = Settings(timestep_minutes=5)
    results = {
        name: evaluate_baseline(name, room, forecast, settings)
        for name in ("do_nothing", "fixed_airing", "triggered_airing")
    }
    assert set(results.keys()) == {"do_nothing", "fixed_airing", "triggered_airing"}
    for name, res in results.items():
        assert res.metrics.energy_kwh >= 0
        assert res.metrics.cost == pytest.approx(res.metrics.energy_kwh * room.tariff_per_kwh, rel=1e-9)
        assert res.initial_state == results["do_nothing"].initial_state
    # Do nothing: no window and no purifier actions.
    assert not any(a.type in {"window", "purifier"} for a in results["do_nothing"].actions)
    # Fixed airing: exactly one window action starting at wake time (07:00).
    fixed_windows = [a for a in results["fixed_airing"].actions if a.type == "window"]
    assert len(fixed_windows) == 1
    assert fixed_windows[0].start.strftime("%H:%M") == "07:00"
    assert (fixed_windows[0].end - fixed_windows[0].start).total_seconds() == 10 * 60
    # Fixed airing should reduce CO2 exposure relative to do nothing.
    assert results["fixed_airing"].metrics.hours_co2_above_1000 < results["do_nothing"].metrics.hours_co2_above_1000
    # Triggered airing only opens when outdoor PM is below the threshold.
    assert results["triggered_airing"].metrics.hours_co2_above_1000 <= results["do_nothing"].metrics.hours_co2_above_1000 + 1e-9


def test_triggered_airing_opens_when_outdoor_pm_is_low():
    room = make_room()
    forecast = make_forecast(pm_fn=lambda h: 2.0)
    settings = Settings(timestep_minutes=15, triggered_airing_pm25_threshold_ugm3=12.0)
    grid = TimeGrid.build(START, 24, 15)
    occ = build_occupancy(grid, room)
    fa = prepare_forecast(forecast, grid)
    schedules = build_baseline_schedules(
        "triggered_airing",
        room=room,
        grid=grid,
        forecast_arrays=fa,
        occupancy=occ,
        settings=settings,
    )
    assert int(np.sum(schedules.window_state > 0)) >= 8  # >= 2 hours of openings across waking hours
    assert not np.any(schedules.purifier_on)

    high_pm = make_forecast(pm_fn=lambda h: 80.0)
    fa_high = prepare_forecast(high_pm, grid)
    schedules_high = build_baseline_schedules(
        "triggered_airing",
        room=room,
        grid=grid,
        forecast_arrays=fa_high,
        occupancy=occ,
        settings=settings,
    )
    assert not np.any(schedules_high.window_state > 0)
