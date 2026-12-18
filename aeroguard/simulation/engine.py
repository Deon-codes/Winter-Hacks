"""Integrated 24-hour simulation engine.

Runs the CO2, PM2.5 and two-node thermal models together on a synchronised
grid. The core is vectorised over a batch dimension S (candidates x parameter
samples), so thousands of candidate plans can be evaluated without Python
loops over individual simulations.

Model coupling:
- Air exchange rate a(t) is shared by CO2, PM2.5 and the thermal model.
- Total ACH = closed-window ACH + open-window incremental ACH when a window is
  open. This is an assumption (parallel leakage and opening paths) documented
  in the README.
- The purifier CADR affects PM2.5 only; it never appears in the CO2 equation.
- Heat gain from occupants depends on the sleeping/awake occupancy schedule.
"""

from __future__ import annotations

import math
from dataclasses import dataclass, replace
from datetime import datetime, timezone
from typing import Any, Mapping

import numpy as np

from aeroguard.config import Settings
from aeroguard.constants import CO2_THRESHOLD_PPM, SECONDS_PER_HOUR
from aeroguard.physics import co2 as co2_model
from aeroguard.physics import pm25 as pm25_model
from aeroguard.physics import parameters as param_registry
from aeroguard.physics import thermal as thermal_model
from aeroguard.schemas.forecast import Forecast
from aeroguard.schemas.plan import InitialState
from aeroguard.schemas.room import Room
from aeroguard.simulation.results import (
    BatchOutcome,
    ForecastArrays,
    IndoorState,
    InitialStateArrays,
    MetricSummary,
    OccupancyArrays,
    SingleSimulationResult,
)
from aeroguard.simulation.schedules import (
    BatchSchedules,
    StepSchedules,
    TimeGrid,
    WINDOW_CRACKED,
    WINDOW_WIDE,
    stack_schedules,
)


@dataclass
class BatchedParameters:
    """Per-simulation physical parameters. Every array has shape (S,)."""

    volume_m3: float
    c_a: float
    h_mo: np.ndarray
    h_am: np.ndarray
    c_m: np.ndarray
    heater_power_w: np.ndarray
    comfort_floor_c: np.ndarray
    tariff_per_kwh: np.ndarray
    a_closed: np.ndarray
    a_open_cracked: np.ndarray
    a_open_wide: np.ndarray
    penetration: np.ndarray
    deposition_k: np.ndarray
    purifier_cadr_eff: np.ndarray
    purifier_power_w: np.ndarray
    particle_source_ug_h: np.ndarray
    co2_gen_sleeping_lph: np.ndarray
    co2_gen_awake_lph: np.ndarray
    co2_out_ppm: np.ndarray
    people_heat_sleep_w: np.ndarray
    people_heat_awake_w: np.ndarray
    draws: dict[str, np.ndarray] | None = None

    @property
    def size(self) -> int:
        return int(self.a_closed.shape[0])

    def _map(self, fn) -> "BatchedParameters":
        fields = {
            "volume_m3": self.volume_m3,
            "c_a": self.c_a,
            "h_mo": fn(self.h_mo),
            "h_am": fn(self.h_am),
            "c_m": fn(self.c_m),
            "heater_power_w": fn(self.heater_power_w),
            "comfort_floor_c": fn(self.comfort_floor_c),
            "tariff_per_kwh": fn(self.tariff_per_kwh),
            "a_closed": fn(self.a_closed),
            "a_open_cracked": fn(self.a_open_cracked),
            "a_open_wide": fn(self.a_open_wide),
            "penetration": fn(self.penetration),
            "deposition_k": fn(self.deposition_k),
            "purifier_cadr_eff": fn(self.purifier_cadr_eff),
            "purifier_power_w": fn(self.purifier_power_w),
            "particle_source_ug_h": fn(self.particle_source_ug_h),
            "co2_gen_sleeping_lph": fn(self.co2_gen_sleeping_lph),
            "co2_gen_awake_lph": fn(self.co2_gen_awake_lph),
            "co2_out_ppm": fn(self.co2_out_ppm),
            "people_heat_sleep_w": fn(self.people_heat_sleep_w),
            "people_heat_awake_w": fn(self.people_heat_awake_w),
            "draws": self.draws,
        }
        return BatchedParameters(**fields)

    def tile(self, reps: int) -> "BatchedParameters":
        """Repeat each parameter set ``reps`` times consecutively: [p0..p0, p1..p1]."""
        return self._map(lambda x: np.repeat(x, reps, axis=0))

    def repeat_blocks(self, blocks: int) -> "BatchedParameters":
        """Repeat the whole parameter block ``blocks`` times: [P, P, ...]."""
        return self._map(lambda x: np.tile(x, blocks))


def tile_parameters(params: BatchedParameters, blocks: int) -> BatchedParameters:
    """Tile the whole parameter set ``blocks`` times (for candidate batches)."""
    return params.repeat_blocks(blocks)


def repeat_parameters(params: BatchedParameters, reps: int) -> BatchedParameters:
    """Repeat each parameter set ``reps`` times consecutively."""
    return params.tile(reps)


def _draw_or_nominal(
    draws: Mapping[str, np.ndarray] | None,
    name: str,
    overrides: Mapping[str, float],
    nominal_value: float | None = None,
) -> np.ndarray:
    if name in overrides:
        base = np.asarray([float(overrides[name])], dtype=float)
    elif draws is not None and name in draws:
        base = np.atleast_1d(np.asarray(draws[name], dtype=float))
    else:
        base = np.asarray([nominal_value if nominal_value is not None else param_registry.get_parameter(name).nominal], dtype=float)
    return base


def _broadcast_arrays(*arrays: np.ndarray) -> tuple[np.ndarray, ...]:
    size = max(a.shape[0] for a in arrays)
    out = []
    for a in arrays:
        if a.shape[0] == size:
            out.append(a)
        elif a.shape[0] == 1:
            out.append(np.full(size, float(a[0]), dtype=float))
        else:
            raise ValueError("parameter arrays must share one common length")
    return tuple(out)


def build_batched_parameters(
    room: Room,
    settings: Settings,
    *,
    draws: Mapping[str, np.ndarray] | None = None,
) -> BatchedParameters:
    """Build per-simulation physical parameters from nominal priors or draws."""
    overrides = param_registry.validate_overrides(settings.parameter_overrides)
    volume = float(room.volume_m3)
    area = thermal_model.envelope_area_m2(volume)
    c_a = thermal_model.air_heat_capacity_j_per_k(volume)

    ach_min, ach_nom, ach_max = param_registry.closed_ach_prior(room.envelope.insulation)
    u_name = param_registry.u_value_parameter_name(room.envelope.insulation)
    u_nominal = param_registry.get_parameter(u_name).nominal
    area_factor = param_registry.window_area_ach_factor(room.window.area_m2)

    # Draws produced by robustness.py use the generic key "u_value"; overrides
    # name the room's insulation-class parameter directly.
    if u_name in overrides:
        u_arr = np.asarray([overrides[u_name]], dtype=float)
    elif draws is not None and "u_value" in draws:
        u_arr = np.atleast_1d(np.asarray(draws["u_value"], dtype=float))
    else:
        u_arr = _draw_or_nominal(draws, u_name, overrides, u_nominal)

    a_closed = _draw_or_nominal(draws, "air_exchange_closed_ach", overrides, ach_nom)
    a_cracked_base = _draw_or_nominal(draws, "air_exchange_open_cracked_ach", overrides)
    a_wide_base = _draw_or_nominal(draws, "air_exchange_open_wide_ach", overrides)
    p_arr = _draw_or_nominal(draws, "pm25_penetration_factor", overrides)
    k_arr = _draw_or_nominal(draws, "pm25_deposition_rate_per_h", overrides)
    eff_arr = _draw_or_nominal(draws, "purifier_effectiveness_factor", overrides)
    mark_power_arr = _draw_or_nominal(draws, "purifier_electric_power_w", overrides)
    h_am_coeff_arr = _draw_or_nominal(draws, "h_air_mass_w_m2k", overrides)
    thermal_mass_arr = _draw_or_nominal(draws, "thermal_mass_j_per_m3k", overrides)
    heat_sleep_arr = _draw_or_nominal(draws, "people_heat_sleeping_w", overrides)
    heat_awake_arr = _draw_or_nominal(draws, "people_heat_awake_w", overrides)
    gen_sleep_arr = _draw_or_nominal(draws, "co2_generation_sleeping_lph", overrides)
    gen_awake_arr = _draw_or_nominal(draws, "co2_generation_awake_lph", overrides)
    co2_out_arr = _draw_or_nominal(draws, "outdoor_co2_ppm", overrides)

    # The closed ACH sample is clipped to the class-specific prior range unless
    # the user supplied an explicit measurement override.
    if "air_exchange_closed_ach" not in overrides:
        a_closed = np.clip(a_closed, ach_min, ach_max)

    if room.purifier is not None:
        cadr_eff = room.purifier.cadr_m3h * eff_arr
        purifier_power = mark_power_arr
    else:
        cadr_eff = np.zeros_like(p_arr)
        purifier_power = np.zeros_like(p_arr)

    size = max(
        arr.shape[0]
        for arr in (
            u_arr,
            a_closed,
            a_cracked_base,
            a_wide_base,
            p_arr,
            k_arr,
            eff_arr,
            mark_power_arr,
            h_am_coeff_arr,
            thermal_mass_arr,
            heat_sleep_arr,
            heat_awake_arr,
            gen_sleep_arr,
            gen_awake_arr,
            co2_out_arr,
        )
    )
    arrays = _broadcast_arrays(
        u_arr,
        a_closed,
        a_cracked_base,
        a_wide_base,
        p_arr,
        k_arr,
        eff_arr,
        mark_power_arr,
        h_am_coeff_arr,
        thermal_mass_arr,
        heat_sleep_arr,
        heat_awake_arr,
        gen_sleep_arr,
        gen_awake_arr,
        co2_out_arr,
    )
    (
        u_arr,
        a_closed,
        a_cracked_base,
        a_wide_base,
        p_arr,
        k_arr,
        eff_arr,
        mark_power_arr,
        h_am_coeff_arr,
        thermal_mass_arr,
        heat_sleep_arr,
        heat_awake_arr,
        gen_sleep_arr,
        gen_awake_arr,
        co2_out_arr,
    ) = arrays

    source = np.full(
        size,
        float(
            overrides.get("particle_source_ug_h", settings.particle_source_ug_h)
        ),
        dtype=float,
    )

    params = BatchedParameters(
        volume_m3=volume,
        c_a=c_a,
        h_mo=u_arr * area,
        h_am=h_am_coeff_arr * area,
        c_m=thermal_mass_arr * volume,
        heater_power_w=np.full(size, float(room.heater.power_w), dtype=float),
        comfort_floor_c=np.full(size, float(room.comfort_floor_c), dtype=float),
        tariff_per_kwh=np.full(size, float(room.tariff_per_kwh), dtype=float),
        a_closed=a_closed.astype(float),
        a_open_cracked=(a_cracked_base * area_factor).astype(float),
        a_open_wide=(a_wide_base * area_factor).astype(float),
        penetration=p_arr.astype(float),
        deposition_k=k_arr.astype(float),
        purifier_cadr_eff=cadr_eff.astype(float),
        purifier_power_w=purifier_power.astype(float),
        particle_source_ug_h=source,
        co2_gen_sleeping_lph=gen_sleep_arr.astype(float),
        co2_gen_awake_lph=gen_awake_arr.astype(float),
        co2_out_ppm=co2_out_arr.astype(float),
        people_heat_sleep_w=heat_sleep_arr.astype(float),
        people_heat_awake_w=heat_awake_arr.astype(float),
        draws=dict(draws) if draws is not None else None,
    )
    return params


def _interp_series(
    timestamps_s: np.ndarray,
    values: list[float | None],
    grid_times_s: np.ndarray,
) -> tuple[np.ndarray, float]:
    valid = np.asarray([v is not None for v in values], dtype=bool)
    if not np.any(valid):
        raise ValueError("forecast series has no valid values")
    x = timestamps_s[valid]
    y = np.asarray([v for v in values if v is not None], dtype=float)
    if x.size == 1:
        interpolated = np.full(grid_times_s.shape, float(y[0]))
    else:
        interpolated = np.interp(grid_times_s, x, y)
    missing = float(np.mean(~valid))
    return interpolated, missing


def prepare_forecast(forecast: Forecast, grid: TimeGrid) -> ForecastArrays:
    """Interpolate a forecast onto the simulation grid.

    Missing values are linearly interpolated from valid points. Grid times
    beyond the forecast coverage use the nearest forecast value (constant
    extrapolation); ``coverage`` records whether that happened so confidence
    scoring can penalise it.
    """
    ts = forecast.resolved_timestamps
    t0 = ts[0]
    ts_s = np.asarray([(t - t0).total_seconds() for t in ts], dtype=float)
    grid_times = np.asarray(
        [(t - t0).total_seconds() for t in grid.timestamps], dtype=float
    )

    t_out, miss_t = _interp_series(ts_s, forecast.outdoor_temp_c, grid_times)
    pm_out, miss_pm = _interp_series(ts_s, forecast.outdoor_pm25_ugm3, grid_times)
    co2_out: np.ndarray | None = None
    miss_co2 = 0.0
    if forecast.outdoor_co2_ppm is not None:
        co2_out, miss_co2 = _interp_series(ts_s, forecast.outdoor_co2_ppm, grid_times)

    horizon_end_s = (grid.end - t0).total_seconds()
    start_offset_h = (grid.start - t0).total_seconds() / 3600.0
    forecast_span_h = (ts[-1] - ts[0]).total_seconds() / 3600.0
    covers_horizon = t0 <= grid.start and (grid.end <= ts[-1])
    coverage_gap_h = 0.0
    if grid.end > ts[-1]:
        coverage_gap_h = (grid.end - ts[-1]).total_seconds() / 3600.0
    if grid.start < t0:
        coverage_gap_h += (t0 - grid.start).total_seconds() / 3600.0
    coverage = {
        "forecast_points": len(ts),
        "forecast_start": ts[0].isoformat(),
        "forecast_end": ts[-1].isoformat(),
        "forecast_span_h": forecast_span_h,
        "grid_start": grid.start.isoformat(),
        "grid_end": grid.end.isoformat(),
        "covers_horizon": bool(covers_horizon),
        "coverage_gap_h": float(max(0.0, coverage_gap_h)),
        "start_offset_h": start_offset_h,
        "horizon_end_s": horizon_end_s,
    }
    return ForecastArrays(
        t_out_c=t_out,
        pm25_out_ugm3=pm_out,
        co2_out_ppm=co2_out,
        missing_fraction={"outdoor_temp_c": miss_t, "outdoor_pm25_ugm3": miss_pm, "outdoor_co2_ppm": miss_co2},
        coverage=coverage,
    )


@dataclass
class SimulateBatchInputs:
    grid: TimeGrid
    forecast: ForecastArrays
    occupancy: OccupancyArrays
    params: BatchedParameters
    schedules: BatchSchedules
    initial_state: InitialStateArrays | None = None
    store_trajectories: bool = False


def _resolve_initial_state(
    inputs: SimulateBatchInputs,
) -> InitialStateArrays:
    size = inputs.params.size
    params = inputs.params
    grid = inputs.grid
    forecast = inputs.forecast
    n = grid.n_steps

    if forecast.co2_out_ppm is not None:
        default_co2 = np.full(size, float(forecast.co2_out_ppm[0]), dtype=float)
    else:
        default_co2 = params.co2_out_ppm.astype(float)
    pm0_out = np.full(size, float(forecast.pm25_out_ugm3[0]), dtype=float)
    default_pm = pm25_model.pm25_equilibrium_ugm3(
        pm0_out,
        ach_per_h=params.a_closed,
        penetration=params.penetration,
        deposition_k=params.deposition_k,
        cadr_m3h=np.zeros(size),
        volume_m3=params.volume_m3,
        source_ug_h=params.particle_source_ug_h,
    )
    default_pm = np.broadcast_to(np.asarray(default_pm, dtype=float), (size,)).astype(float)
    setpoint0 = np.asarray(inputs.schedules.heater_setpoint_c[:, 0], dtype=float)
    default_ta = np.maximum(params.comfort_floor_c, np.minimum(setpoint0, 30.0))
    default_tm = default_ta.copy()

    if inputs.initial_state is None:
        return InitialStateArrays(
            co2_ppm=default_co2,
            pm25_ugm3=default_pm,
            temp_air_c=default_ta,
            temp_mass_c=default_tm,
        )
    given = inputs.initial_state
    co2 = np.where(np.isfinite(given.co2_ppm), given.co2_ppm, default_co2)
    pm = np.where(np.isfinite(given.pm25_ugm3), given.pm25_ugm3, default_pm)
    ta_given = np.isfinite(given.temp_air_c)
    tm_given = np.isfinite(given.temp_mass_c)
    ta = np.where(ta_given, given.temp_air_c, default_ta)
    tm = np.where(tm_given, given.temp_mass_c, np.where(ta_given, ta, default_tm))
    return InitialStateArrays(co2_ppm=co2, pm25_ugm3=pm, temp_air_c=ta, temp_mass_c=tm)


def initial_state_from_schema(
    state: InitialState | None,
    size: int,
) -> InitialStateArrays | None:
    """Convert an optional contract InitialState to arrays (NaN = not supplied)."""
    if state is None:
        return None
    def arr(value: float | None) -> np.ndarray:
        if value is None:
            return np.full(size, np.nan, dtype=float)
        return np.full(size, float(value), dtype=float)

    return InitialStateArrays(
        co2_ppm=arr(state.co2_ppm),
        pm25_ugm3=arr(state.pm25_ugm3),
        temp_air_c=arr(state.temp_air_c),
        temp_mass_c=arr(state.temp_mass_c),
    )


def simulate_batch(inputs: SimulateBatchInputs) -> BatchOutcome:
    """Run all three coupled models for S simulations in one vectorised loop."""
    grid = inputs.grid
    n = grid.n_steps
    dt_h = grid.dt_h
    dt_s = grid.dt_s
    params = inputs.params
    size = params.size
    schedules = inputs.schedules
    occupancy = inputs.occupancy
    forecast = inputs.forecast

    for name, arr in (
        ("window_state", schedules.window_state),
        ("purifier_on", schedules.purifier_on),
        ("heater_setpoint_c", schedules.heater_setpoint_c),
    ):
        if arr.shape != (size, n):
            raise ValueError(f"schedule {name} has shape {arr.shape}, expected ({size}, {n})")
    if schedules.window_state.dtype.kind not in "iu":
        raise ValueError("window_state must be an integer array")

    init = _resolve_initial_state(inputs)
    co2 = init.co2_ppm.astype(float).copy()
    pm = init.pm25_ugm3.astype(float).copy()
    ta = init.temp_air_c.astype(float).copy()
    tm = init.temp_mass_c.astype(float).copy()

    volume = params.volume_m3
    c_a = params.c_a
    a_closed = params.a_closed
    a_cracked = params.a_open_cracked
    a_wide = params.a_open_wide
    penetration = params.penetration
    deposition = params.deposition_k
    cadr_eff = params.purifier_cadr_eff
    purifier_power = params.purifier_power_w
    particle_source = params.particle_source_ug_h
    gen_sleep_arr = params.co2_gen_sleeping_lph
    gen_awake_arr = params.co2_gen_awake_lph
    co2_out_param = params.co2_out_ppm
    heat_sleep_arr = params.people_heat_sleep_w
    heat_awake_arr = params.people_heat_awake_w
    h_am = params.h_am
    h_mo = params.h_mo
    c_m = params.c_m
    heater_power = params.heater_power_w
    comfort_floor = params.comfort_floor_c
    tariff = params.tariff_per_kwh

    zeros = np.zeros(size, dtype=float)
    hours_co2_above = zeros.copy()
    sum_pm_occ = zeros.copy()
    count_occ = zeros.copy()
    sum_co2_occ = zeros.copy()
    sum_pm_all = zeros.copy()
    sum_co2_all = zeros.copy()
    comfort_viol_hours = zeros.copy()
    heating_kwh = zeros.copy()
    purifier_kwh = zeros.copy()
    min_temp = ta.copy()
    peak_co2 = co2.copy()
    peak_pm = pm.copy()

    t_out = forecast.t_out_c
    pm_out = forecast.pm25_out_ugm3
    co2_out_series = forecast.co2_out_ppm
    n_sleeping = occupancy.n_sleeping
    n_awake = occupancy.n_awake
    occupied = occupancy.occupied

    store = inputs.store_trajectories
    if store:
        traj = {
            "co2_ppm": np.empty((size, n + 1), dtype=float),
            "pm25_ugm3": np.empty((size, n + 1), dtype=float),
            "temp_air_c": np.empty((size, n + 1), dtype=float),
            "temp_mass_c": np.empty((size, n + 1), dtype=float),
            "temp_operative_c": np.empty((size, n + 1), dtype=float),
            "heater_power_w": np.empty((size, n), dtype=float),
        }
        traj["co2_ppm"][:, 0] = co2
        traj["pm25_ugm3"][:, 0] = pm
        traj["temp_air_c"][:, 0] = ta
        traj["temp_mass_c"][:, 0] = tm
        traj["temp_operative_c"][:, 0] = thermal_model.operative_temperature_c(ta, tm)
    else:
        traj = None

    for k in range(n):
        win_state = schedules.window_state[:, k]
        ach = (
            a_closed
            + np.where(win_state == WINDOW_CRACKED, a_cracked, 0.0)
            + np.where(win_state == WINDOW_WIDE, a_wide, 0.0)
        )

        # --- CO2 (purifier never enters this model) ---
        if co2_out_series is not None:
            c_out_co2 = 0.5 * (co2_out_series[k] + co2_out_series[k + 1])
            c_out_co2 = np.full(size, float(c_out_co2), dtype=float)
        else:
            c_out_co2 = co2_out_param
        generation = n_sleeping[k] * gen_sleep_arr + n_awake[k] * gen_awake_arr
        co2 = co2_model.co2_step(co2, c_out_co2, generation, volume, ach, dt_h)

        # --- PM2.5 ---
        purifier_on_step = schedules.purifier_on[:, k]
        cadr = np.where(purifier_on_step, cadr_eff, 0.0)
        pm = pm25_model.pm25_step(
            pm,
            pm_out[k],
            pm_out[k + 1],
            ach_per_h=ach,
            penetration=penetration,
            deposition_k=deposition,
            cadr_m3h=cadr,
            volume_m3=volume,
            dt_h=dt_h,
            source_ug_h=particle_source,
        )

        # --- Thermal ---
        q_people = n_sleeping[k] * heat_sleep_arr + n_awake[k] * heat_awake_arr
        t_out_mid = 0.5 * (t_out[k] + t_out[k + 1])
        ta, tm, q_heater = thermal_model.controlled_thermal_step(
            ta,
            tm,
            t_out_c=t_out_mid,
            ach_per_h=ach,
            h_am=h_am,
            h_mo=h_mo,
            c_a=c_a,
            c_m=c_m,
            volume_m3=volume,
            heater_power_w=heater_power,
            heater_setpoint_c=schedules.heater_setpoint_c[:, k],
            q_people_w=q_people,
            dt_s=dt_s,
        )
        ta = np.asarray(ta, dtype=float)
        tm = np.asarray(tm, dtype=float)
        q_heater = np.asarray(q_heater, dtype=float)

        # --- Accumulators ---
        if occupied[k]:
            hours_co2_above += dt_h * (co2 > CO2_THRESHOLD_PPM)
            sum_co2_occ += co2
            sum_pm_occ += pm
            count_occ += 1.0
        sum_co2_all += co2
        sum_pm_all += pm
        min_temp = np.minimum(min_temp, ta)
        comfort_viol_hours += dt_h * (ta < comfort_floor)
        heating_kwh += q_heater * dt_h / 1000.0
        purifier_kwh += np.where(purifier_on_step, purifier_power, 0.0) * dt_h / 1000.0
        peak_co2 = np.maximum(peak_co2, co2)
        peak_pm = np.maximum(peak_pm, pm)

        if store and traj is not None:
            traj["co2_ppm"][:, k + 1] = co2
            traj["pm25_ugm3"][:, k + 1] = pm
            traj["temp_air_c"][:, k + 1] = ta
            traj["temp_mass_c"][:, k + 1] = tm
            traj["temp_operative_c"][:, k + 1] = thermal_model.operative_temperature_c(ta, tm)
            traj["heater_power_w"][:, k] = q_heater

    count_safe = np.where(count_occ > 0, count_occ, 1.0)
    mean_co2_occ = np.where(count_occ > 0, sum_co2_occ / count_safe, sum_co2_all / n)
    mean_pm_occ = np.where(count_occ > 0, sum_pm_occ / count_safe, sum_pm_all / n)
    total_energy = heating_kwh + purifier_kwh
    cost = total_energy * tariff
    window_minutes = (schedules.window_state > 0).sum(axis=1) * grid.dt_minutes
    purifier_hours = schedules.purifier_on.sum(axis=1) * dt_h

    metrics = MetricSummary(
        hours_co2_above_1000=np.asarray(hours_co2_above, dtype=float),
        mean_pm25_occupied=np.asarray(mean_pm_occ, dtype=float),
        min_temp_c=np.asarray(min_temp, dtype=float),
        energy_kwh=np.asarray(total_energy, dtype=float),
        cost=np.asarray(cost, dtype=float),
        comfort_violation_hours=np.asarray(comfort_viol_hours, dtype=float),
        mean_co2_occupied=np.asarray(mean_co2_occ, dtype=float),
        mean_pm25_all=np.asarray(sum_pm_all / n, dtype=float),
        peak_co2_ppm=np.asarray(peak_co2, dtype=float),
        peak_pm25_ugm3=np.asarray(peak_pm, dtype=float),
        window_open_minutes=np.asarray(window_minutes, dtype=float),
        purifier_on_hours=np.asarray(purifier_hours, dtype=float),
        heating_energy_kwh=np.asarray(heating_kwh, dtype=float),
        purifier_energy_kwh=np.asarray(purifier_kwh, dtype=float),
    )
    final_state = InitialStateArrays(
        co2_ppm=co2,
        pm25_ugm3=pm,
        temp_air_c=ta,
        temp_mass_c=tm,
    )
    return BatchOutcome(
        grid=grid,
        metrics=metrics,
        final_state=final_state,
        trajectories=traj,
        initial_state=init,
    )


def run_nominal_simulation(
    *,
    room: Room,
    forecast: Forecast,
    schedules: StepSchedules,
    settings: Settings,
    occupancy: OccupancyArrays,
    initial_state: InitialState | None = None,
    initial_state_arrays: InitialStateArrays | None = None,
    generated_at: datetime | None = None,
    include_comfort: bool = True,
    parameter_draws: Mapping[str, np.ndarray] | None = None,
    grid: TimeGrid | None = None,
) -> SingleSimulationResult:
    """Run one deterministic simulation and return full trajectories."""
    if grid is None:
        grid = TimeGrid.build(forecast.start_time, settings.horizon_hours, settings.timestep_minutes)
    schedules.validate(grid.n_steps)
    forecast_arrays = prepare_forecast(forecast, grid)
    params = build_batched_parameters(room, settings, draws=parameter_draws)
    # One parameter set: take the first sample if draws were provided.
    if params.size > 1:
        single = {k: np.asarray([v[0]]) for k, v in (params.draws or {}).items()}
        params = build_batched_parameters(room, settings, draws=single)
    batched = stack_schedules([schedules])
    if initial_state_arrays is not None:
        init_arrays = InitialStateArrays(
            co2_ppm=np.atleast_1d(np.asarray(initial_state_arrays.co2_ppm, dtype=float))[:1],
            pm25_ugm3=np.atleast_1d(np.asarray(initial_state_arrays.pm25_ugm3, dtype=float))[:1],
            temp_air_c=np.atleast_1d(np.asarray(initial_state_arrays.temp_air_c, dtype=float))[:1],
            temp_mass_c=np.atleast_1d(np.asarray(initial_state_arrays.temp_mass_c, dtype=float))[:1],
        )
    else:
        init_arrays = initial_state_from_schema(initial_state, 1)
    outcome = simulate_batch(
        SimulateBatchInputs(
            grid=grid,
            forecast=forecast_arrays,
            occupancy=occupancy,
            params=params,
            schedules=batched,
            initial_state=init_arrays,
            store_trajectories=True,
        )
    )
    assert outcome.trajectories is not None
    traj = outcome.trajectories
    init = outcome.initial_state
    assert init is not None

    from aeroguard.physics.comfort import evaluate_comfort

    comfort_result = None
    if include_comfort:
        n = grid.n_steps
        # sleeping flag at each grid point: use step midpoints for interior and endpoints.
        sleep_flags = np.zeros(n + 1, dtype=bool)
        sleep_flags[:-1] = occupancy.n_sleeping > occupancy.n_awake
        sleep_flags[-1] = sleep_flags[-2] if n > 0 else False
        comfort_result = evaluate_comfort(
            traj["temp_operative_c"][0],
            sleeping=sleep_flags,
            assumptions=settings.comfort,
        )

    final_state = IndoorState(
        co2_ppm=float(outcome.final_state.co2_ppm[0]),
        pm25_ugm3=float(outcome.final_state.pm25_ugm3[0]),
        temp_air_c=float(outcome.final_state.temp_air_c[0]),
        temp_mass_c=float(outcome.final_state.temp_mass_c[0]),
    )
    initial = IndoorState(
        co2_ppm=float(init.co2_ppm[0]),
        pm25_ugm3=float(init.pm25_ugm3[0]),
        temp_air_c=float(init.temp_air_c[0]),
        temp_mass_c=float(init.temp_mass_c[0]),
    )
    return SingleSimulationResult(
        generated_at=generated_at or datetime.now(timezone.utc),
        grid=grid,
        schedules=schedules,
        occupancy=occupancy,
        forecast=forecast_arrays,
        co2_ppm=traj["co2_ppm"][0],
        pm25_ugm3=traj["pm25_ugm3"][0],
        temp_air_c=traj["temp_air_c"][0],
        temp_mass_c=traj["temp_mass_c"][0],
        temp_operative_c=traj["temp_operative_c"][0],
        heater_power_w=traj["heater_power_w"][0],
        heater_setpoint_c=schedules.heater_setpoint_c,
        window_state=schedules.window_state,
        purifier_on=schedules.purifier_on,
        metrics=outcome.metrics,
        comfort=comfort_result,
        final_state=final_state,
        initial_state=initial,
        meta={},
    )
