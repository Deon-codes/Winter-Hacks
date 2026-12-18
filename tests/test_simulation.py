"""Tests for the integrated 24-hour simulation engine and schedules."""

from __future__ import annotations

from datetime import datetime, timedelta, timezone

import numpy as np
import pytest

from aeroguard.config import Settings
from aeroguard.schemas.plan import Action, OccupancySegment
from aeroguard.simulation.engine import prepare_forecast, run_nominal_simulation
from aeroguard.simulation.schedules import (
    TimeGrid,
    WINDOW_CRACKED,
    WINDOW_WIDE,
    actions_to_schedules,
    build_occupancy,
    empty_schedules,
    schedules_to_actions,
    stack_schedules,
)

from tests.conftest import START, make_forecast, make_room


def _grid(minutes: int = 5) -> TimeGrid:
    return TimeGrid.build(START, 24, minutes)


def _sim(room, forecast, schedules, settings=None, *, occupancy=None, initial_state=None, include_comfort=False):
    settings = settings or Settings(timestep_minutes=5)
    grid = schedules_len_grid = TimeGrid.build(forecast.start_time, settings.horizon_hours, settings.timestep_minutes)
    occ = occupancy or build_occupancy(grid, room)
    return run_nominal_simulation(
        room=room,
        forecast=forecast,
        schedules=schedules,
        settings=settings,
        occupancy=occ,
        initial_state=initial_state,
        include_comfort=include_comfort,
        grid=grid,
    )


def test_grid_and_arrays_are_synchronised():
    grid = _grid(5)
    assert grid.n_steps == 288
    assert len(grid.timestamps) == 289
    assert grid.timestamps[0] == START
    assert grid.timestamps[-1] == START + timedelta(hours=24)
    room = make_room()
    forecast = make_forecast()
    sim = _sim(room, forecast, empty_schedules(grid, 20.0))
    assert len(sim.co2_ppm) == 289
    assert len(sim.pm25_ugm3) == 289
    assert len(sim.temp_air_c) == 289
    assert len(sim.temp_mass_c) == 289
    assert len(sim.temp_operative_c) == 289
    assert len(sim.window_state) == 288
    assert len(sim.heater_power_w) == 288
    assert len(sim.purifier_on) == 288


def test_simulation_is_deterministic():
    grid = _grid(15)
    room = make_room()
    forecast = make_forecast()
    schedules = empty_schedules(grid, 20.0)
    a = _sim(room, forecast, schedules, Settings(timestep_minutes=15))
    b = _sim(room, forecast, schedules, Settings(timestep_minutes=15))
    assert np.array_equal(a.co2_ppm, b.co2_ppm)
    assert np.array_equal(a.pm25_ugm3, b.pm25_ugm3)
    assert np.array_equal(a.temp_air_c, b.temp_air_c)
    assert np.array_equal(a.temp_mass_c, b.temp_mass_c)


def test_window_opening_reduces_co2_and_air_temperature():
    grid = _grid(15)
    room = make_room()
    forecast = make_forecast()
    closed = empty_schedules(grid, 20.0)
    opened = empty_schedules(grid, 20.0)
    opened.window_state[20:21] = WINDOW_WIDE  # 15 min at 05:00
    sim_closed = _sim(room, forecast, closed, Settings(timestep_minutes=15))
    sim_open = _sim(room, forecast, opened, Settings(timestep_minutes=15))
    assert sim_open.co2_ppm[22] < sim_closed.co2_ppm[22]
    assert sim_open.metrics.hours_co2_above_1000[0] < sim_closed.metrics.hours_co2_above_1000[0]
    assert np.min(sim_open.temp_air_c) <= np.min(sim_closed.temp_air_c) + 1e-9


def test_purifier_reduces_pm25_but_never_changes_co2():
    grid = _grid(15)
    room = make_room()
    forecast = make_forecast()
    off = empty_schedules(grid, 20.0, purifier_on=False)
    on = empty_schedules(grid, 20.0, purifier_on=True)
    settings = Settings(timestep_minutes=15)
    sim_off = _sim(room, forecast, off, settings)
    sim_on = _sim(room, forecast, on, settings)
    assert np.array_equal(sim_off.co2_ppm, sim_on.co2_ppm)
    assert sim_on.pm25_ugm3[-1] < sim_off.pm25_ugm3[-1]
    assert sim_on.metrics.mean_pm25_occupied[0] < sim_off.metrics.mean_pm25_occupied[0]
    assert sim_on.metrics.energy_kwh[0] > sim_off.metrics.energy_kwh[0]


def test_heater_setpoint_changes_temperature_and_energy():
    grid = _grid(15)
    room = make_room()
    forecast = make_forecast()
    low = empty_schedules(grid, 18.0)
    high = empty_schedules(grid, 21.0)
    settings = Settings(timestep_minutes=15)
    sim_low = _sim(room, forecast, low, settings)
    sim_high = _sim(room, forecast, high, settings)
    assert np.min(sim_high.temp_air_c) > np.min(sim_low.temp_air_c)
    assert sim_high.metrics.energy_kwh[0] > sim_low.metrics.energy_kwh[0]


def test_tariff_scales_cost_only():
    grid = _grid(15)
    room_cheap = make_room(tariff_per_kwh=0.1)
    room_expensive = make_room(tariff_per_kwh=0.4)
    forecast = make_forecast()
    schedules = empty_schedules(grid, 20.0)
    settings = Settings(timestep_minutes=15)
    a = _sim(room_cheap, forecast, schedules, settings)
    b = _sim(room_expensive, forecast, schedules, settings)
    assert abs(a.metrics.cost[0] - 0.1 * a.metrics.energy_kwh[0]) < 1e-9
    assert abs(b.metrics.cost[0] - 4 * a.metrics.cost[0]) < 1e-9
    assert abs(a.metrics.energy_kwh[0] - b.metrics.energy_kwh[0]) < 1e-9


def test_actions_round_trip_to_schedules_and_back():
    grid = _grid(15)
    t0 = grid.timestamps[10]
    t1 = grid.timestamps[12]
    actions = [
        Action(type="window", start=t0, end=t1, level="cracked"),
        Action(type="purifier", start=grid.start, end=grid.end, level="on"),
        Action(type="heater", start=grid.start, end=grid.end, level=19.5),
    ]
    schedules = actions_to_schedules(
        grid, actions, default_heater_setpoint_c=20.0, has_purifier=True
    )
    assert np.all(schedules.window_state[10:12] == WINDOW_CRACKED)
    assert np.all(schedules.window_state[:10] == 0)
    assert np.all(schedules.purifier_on)
    assert np.all(schedules.heater_setpoint_c == 19.5)
    rebuilt = schedules_to_actions(schedules, grid)
    window_actions = [a for a in rebuilt if a.type == "window"]
    assert len(window_actions) == 1
    assert window_actions[0].start == t0
    assert window_actions[0].end == t1
    assert window_actions[0].level == "cracked"
    purifier_actions = [a for a in rebuilt if a.type == "purifier"]
    assert len(purifier_actions) == 1 and purifier_actions[0].level == "on"
    heater_actions = [a for a in rebuilt if a.type == "heater"]
    assert len(heater_actions) == 1 and heater_actions[0].level == 19.5


def test_purifier_action_without_purifier_is_rejected():
    grid = _grid(15)
    action = Action(type="purifier", start=grid.start, end=grid.end, level="on")
    with pytest.raises(ValueError):
        actions_to_schedules(grid, [action], default_heater_setpoint_c=20.0, has_purifier=False)


def test_occupancy_segments_override_schedule():
    grid = _grid(60)
    room = make_room(occupants=2)
    default_occ = build_occupancy(grid, room)
    # At 12:00 the default schedule has 2 awake occupants.
    idx_noon = grid.index_at(START + timedelta(hours=12))
    assert default_occ.n_awake[idx_noon] == 2
    segments = [
        OccupancySegment(
            start=START + timedelta(hours=12),
            end=START + timedelta(hours=14),
            occupants=0,
        )
    ]
    occ = build_occupancy(grid, room, segments)
    assert occ.n_awake[idx_noon] == 0
    assert not bool(occ.occupied[idx_noon])


def test_sleeping_occupant_produces_less_co2_than_awake():
    grid = _grid(15)
    # Shift wake time so the whole day is sleeping vs awake.
    sleeping_room = make_room(wake_time="23:59")
    awake_room = make_room(wake_time="00:00")
    forecast = make_forecast()
    settings = Settings(timestep_minutes=15)
    sim_sleep = _sim(sleeping_room, forecast, empty_schedules(grid, 20.0), settings)
    sim_awake = _sim(awake_room, forecast, empty_schedules(grid, 20.0), settings)
    assert sim_sleep.co2_ppm.max() < sim_awake.co2_ppm.max()


def test_initial_state_is_respected():
    grid = _grid(15)
    room = make_room()
    forecast = make_forecast()
    from aeroguard.schemas.plan import InitialState

    initial = InitialState(co2_ppm=900.0, pm25_ugm3=12.0, temp_air_c=19.0, temp_mass_c=19.5)
    sim = _sim(room, forecast, empty_schedules(grid, 20.0), Settings(timestep_minutes=15), initial_state=initial)
    assert sim.co2_ppm[0] == 900.0
    assert sim.pm25_ugm3[0] == 12.0
    assert sim.temp_air_c[0] == 19.0
    assert sim.temp_mass_c[0] == 19.5


def test_missing_forecast_values_are_interpolated_and_recorded():
    from aeroguard.schemas.forecast import Forecast

    start = START
    ts = [start + timedelta(hours=h) for h in range(13)]
    temps: list[float | None] = [-5.0] * 13
    temps[2] = None
    temps[6] = None
    forecast_missing = Forecast.model_validate(
        {
            "timestamps": ts,
            "outdoor_temp_c": temps,
            "outdoor_pm25_ugm3": [10.0] * 13,
            "metadata": {},
        }
    )
    grid = TimeGrid.build(start, 12, 5)
    fa = prepare_forecast(forecast_missing, grid)
    assert np.all(np.isfinite(fa.t_out_c))
    assert fa.missing_fraction["outdoor_temp_c"] > 0.0
    assert fa.co2_out_ppm is None


def test_comfort_evaluation_returns_pmv_and_ppd():
    grid = _grid(15)
    room = make_room()
    forecast = make_forecast()
    sim = _sim(room, forecast, empty_schedules(grid, 20.0), Settings(timestep_minutes=15), include_comfort=True)
    assert sim.comfort is not None
    assert sim.comfort.available is True
    assert sim.comfort.pmv is not None and len(sim.comfort.pmv) == len(sim.temp_operative_c)
    assert all(v is not None and np.isfinite(v) for v in sim.comfort.pmv)
    assert sim.comfort.note and "Assumptions" in sim.comfort.note
