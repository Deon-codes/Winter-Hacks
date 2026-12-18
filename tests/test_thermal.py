"""Tests for the two-node thermal model and the comfort-floor constraint."""

from __future__ import annotations

from datetime import datetime, timedelta, timezone

import numpy as np
import pytest

from aeroguard.config import Settings
from aeroguard.errors import InfeasiblePlanError
from aeroguard.optimisation.candidates import CandidatePlan, WindowEvent
from aeroguard.optimisation.planner import generate_plan_detailed
from aeroguard.optimisation.robustness import simulate_candidates
from aeroguard.physics import thermal
from aeroguard.schemas.forecast import Forecast
from aeroguard.simulation.engine import prepare_forecast
from aeroguard.simulation.schedules import TimeGrid, build_occupancy

from tests.conftest import make_room

VOLUME = 32.0
C_A = thermal.air_heat_capacity_j_per_k(VOLUME)
C_M = thermal.thermal_mass_j_per_k(VOLUME, 150_000.0)
AREA = thermal.envelope_area_m2(VOLUME)
H_AM = 3.0 * AREA
H_MO = 0.5 * AREA


def _sim(t_out, ach, *, heater=2000.0, setpoint=20.0, q_people=80.0, ta0=20.0, tm0=20.0, dt_h=0.25):
    return thermal.simulate_thermal(
        t_out_c=t_out,
        ach_per_h=ach,
        h_am=H_AM,
        h_mo=H_MO,
        c_a=C_A,
        c_m=C_M,
        volume_m3=VOLUME,
        heater_power_w=heater,
        heater_setpoint_c=setpoint,
        q_people_w=q_people,
        ta0_c=ta0,
        tm0_c=tm0,
        dt_h=dt_h,
    )


def test_thermal_stability_under_reasonable_parameters():
    res = _sim(np.full(97, -5.0), 0.6)
    assert np.all(np.isfinite(res.temp_air_c))
    assert np.all(np.isfinite(res.temp_mass_c))
    assert np.max(np.abs(res.temp_air_c - 20.0)) < 1e-6  # thermostat holds setpoint exactly
    assert np.all(res.heater_power_w >= -1e-9)
    assert np.all(res.heater_power_w <= 2000.0 + 1e-6)


def test_open_window_increases_heat_loss():
    ach = np.full(48, 0.6)
    ach[8:10] = 9.0
    closed = _sim(np.full(49, -5.0), 0.6)
    opened = _sim(np.full(49, -5.0), ach)
    assert float(np.min(opened.temp_air_c)) < float(np.min(closed.temp_air_c)) - 0.05
    assert opened.energy_kwh > closed.energy_kwh


def test_higher_heater_output_increases_temperature():
    t_out = np.full(25, -15.0)
    low = _sim(t_out, 0.6, heater=400.0, setpoint=22.0, ta0=15.0, tm0=15.0)
    high = _sim(t_out, 0.6, heater=1200.0, setpoint=22.0, ta0=15.0, tm0=15.0)
    assert high.temp_air_c[-1] > low.temp_air_c[-1] + 0.5


def test_thermal_mass_produces_slower_recovery():
    n = 8
    ta = np.empty(n + 1)
    tm = np.empty(n + 1)
    ta[0] = tm[0] = 20.0
    for k in range(n):
        ta[k + 1], tm[k + 1] = thermal.thermal_step(
            ta[k],
            tm[k],
            t_out_c=-10.0,
            ach_per_h=9.0,
            h_am=H_AM,
            h_mo=H_MO,
            c_a=C_A,
            c_m=C_M,
            q_heater_w=0.0,
            q_people_w=0.0,
            volume_m3=VOLUME,
            dt_s=300.0,
        )
    air_drop = 20.0 - ta[-1]
    mass_drop = 20.0 - tm[-1]
    assert mass_drop > 0.0
    assert air_drop > 2.0 * mass_drop


def test_air_recovers_faster_than_mass_after_airing():
    # 10-minute window opening starting at 2 h, then closed; heater restores air to setpoint.
    n = 24  # 6 hours at 15 min
    ach = np.full(n, 0.6)
    ach[8:9] = 9.0
    res = _sim(np.full(n + 1, -5.0), ach, heater=1500.0, setpoint=20.0, dt_h=0.25)
    min_air_idx = int(np.argmin(res.temp_air_c))
    assert res.temp_air_c[min_air_idx] < 20.0
    min_mass_idx = int(np.argmin(res.temp_mass_c))
    assert res.temp_mass_c[min_mass_idx] < 20.0
    # Air is back at setpoint one hour after the opening while the mass is still cooler.
    recovery_idx = min(n, min_air_idx + 4)
    assert abs(res.temp_air_c[recovery_idx] - 20.0) < 0.05
    assert res.temp_mass_c[recovery_idx] < 19.8


def test_operative_temperature_proxy_and_energy_balance():
    res = _sim(np.full(25, -5.0), 0.6, dt_h=0.25)
    expected_op = 0.5 * (res.temp_air_c + res.temp_mass_c)
    assert np.allclose(res.temp_operative_c, expected_op)
    expected_energy = float(np.sum(res.heater_power_w) * 0.25 / 1000.0)
    assert abs(res.energy_kwh - expected_energy) < 1e-12


def test_enthalpy_step_matches_steady_state_for_constant_conditions():
    # With the heater off and no people, the coupled system tends to T_out.
    res = _sim(np.full(2001, 5.0), 2.0, heater=0.0, setpoint=0.0, q_people=0.0, ta0=20.0, tm0=20.0, dt_h=0.25)
    assert abs(res.temp_air_c[-1] - 5.0) < 0.05
    assert abs(res.temp_mass_c[-1] - 5.0) < 0.05


def test_invalid_thermal_inputs_raise():
    with pytest.raises(ValueError):
        thermal.thermal_step(
            20.0,
            20.0,
            t_out_c=-5.0,
            ach_per_h=0.6,
            h_am=H_AM,
            h_mo=H_MO,
            c_a=0.0,
            c_m=C_M,
            q_heater_w=0.0,
            q_people_w=0.0,
            volume_m3=VOLUME,
            dt_s=300.0,
        )
    with pytest.raises(ValueError):
        thermal.envelope_area_m2(0.0)


def test_comfort_floor_rejection_marks_window_candidate_infeasible():
    start = datetime(2026, 1, 15, tzinfo=timezone.utc)
    room = make_room(
        heater={"type": "radiator", "power_w": 2000.0, "setpoint_c": 18.0},
        envelope={"insulation": "poor"},
        purifier=None,
    )
    ts = [start + timedelta(hours=h) for h in range(25)]
    forecast = Forecast(timestamps=ts, outdoor_temp_c=[-20.0] * 25, outdoor_pm25_ugm3=[5.0] * 25)
    settings = Settings(mc_samples=0, timestep_minutes=15)
    grid = TimeGrid.build(start, 24, 15)
    occupancy = build_occupancy(grid, room)
    fa = prepare_forecast(forecast, grid)
    wide = CandidatePlan(
        heater_setpoint_c=18.0,
        purifier_mode="off",
        window=WindowEvent(start_step=10, duration_steps=1, intensity="wide"),
    )
    closed = CandidatePlan(heater_setpoint_c=21.0, purifier_mode="off", window=None)
    summaries, _ = simulate_candidates(
        [wide, closed],
        grid=grid,
        forecast_arrays=fa,
        occupancy=occupancy,
        room=room,
        settings=settings,
        draws=None,
    )
    assert summaries[0].feasible is False
    assert summaries[0].robust_min_temp_c < 18.0
    assert summaries[1].feasible is True


def test_planner_raises_when_comfort_floor_cannot_be_met():
    start = datetime(2026, 1, 15, tzinfo=timezone.utc)
    room = make_room(heater={"type": "radiator", "power_w": 250.0, "setpoint_c": 20.0})
    ts = [start + timedelta(hours=h) for h in range(25)]
    forecast = Forecast(timestamps=ts, outdoor_temp_c=[-20.0] * 25, outdoor_pm25_ugm3=[5.0] * 25)
    settings = Settings(mc_samples=0, window_start_interval_minutes=60)
    with pytest.raises(InfeasiblePlanError):
        generate_plan_detailed(room, forecast, settings, now=start)
