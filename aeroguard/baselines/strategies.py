"""Four comparable strategies on the same forecast, room and occupancy:

1. ``do_nothing``: windows stay closed, purifier off, heater at the configured setpoint.
2. ``fixed_airing``: wide window opening for 10 minutes at wake time every day,
   purifier off, heater at the configured setpoint.
3. ``triggered_airing``: cracked window opening for 10 minutes whenever the
   forecast outdoor PM2.5 is at or below the configured threshold, checked every
   two hours during waking hours, purifier off, heater at the configured setpoint.
4. ``aeroguard``: the optimised plan (window, purifier and heater actions).

All strategies are evaluated with the same nominal parameters, forecast, initial
conditions and occupancy so metrics are directly comparable.
"""

from __future__ import annotations

from dataclasses import dataclass
from datetime import datetime, timedelta, timezone
from typing import Any, Literal

import numpy as np

from aeroguard.config import Settings
from aeroguard.optimisation.planner import generate_plan
from aeroguard.schemas.forecast import Forecast
from aeroguard.schemas.plan import Action, PlanMetrics
from aeroguard.schemas.room import Room
from aeroguard.simulation.engine import (
    ForecastArrays,
    InitialStateArrays,
    prepare_forecast,
    run_nominal_simulation,
)
from aeroguard.simulation.results import IndoorState, OccupancyArrays, SingleSimulationResult
from aeroguard.simulation.schedules import (
    StepSchedules,
    TimeGrid,
    WINDOW_CRACKED,
    WINDOW_WIDE,
    actions_to_schedules,
    build_occupancy,
    empty_schedules,
    schedules_to_actions,
)

StrategyName = Literal["do_nothing", "fixed_airing", "triggered_airing", "aeroguard"]

BASELINE_STRATEGIES: tuple[str, ...] = ("do_nothing", "fixed_airing", "triggered_airing", "aeroguard")
BASELINE_LABELS: dict[str, str] = {
    "do_nothing": "Do nothing",
    "fixed_airing": "Fixed airing",
    "triggered_airing": "Outdoor-quality-triggered airing",
    "aeroguard": "AeroGuard optimised plan",
}
BASELINE_DESCRIPTIONS: dict[str, str] = {
    "do_nothing": "Windows closed, purifier off, heater at the configured setpoint.",
    "fixed_airing": "Wide window opening for 10 minutes at wake time; purifier off; heater at configured setpoint.",
    "triggered_airing": (
        "Cracked window opening for 10 minutes when forecast outdoor PM2.5 is at or below "
        "the threshold, checked every 2 hours during waking hours; purifier off."
    ),
    "aeroguard": "Optimised window, purifier and heater plan from the AeroGuard planner.",
}


@dataclass
class StrategyResult:
    strategy: str
    label: str
    description: str
    actions: list[Action]
    metrics: PlanMetrics
    diagnostics: dict[str, float]
    comfort_violation_hours: float
    initial_state: IndoorState
    final_state: IndoorState
    schedules: StepSchedules | None = None
    simulation: SingleSimulationResult | None = None


def _find_wake_step(grid: TimeGrid, wake_hour: int, wake_minute: int) -> int | None:
    """First step index at or after the wake clock time within the grid."""
    candidate = grid.start.replace(hour=wake_hour, minute=wake_minute, second=0, microsecond=0)
    if candidate < grid.start:
        candidate = candidate + timedelta(days=1)
    index = grid.index_at(candidate)
    if index >= grid.n_steps:
        return None
    return index


def _occupancy_from_schedules(room: Room, settings: Settings, grid: TimeGrid) -> OccupancyArrays:
    return build_occupancy(grid, room)


def build_baseline_schedules(
    strategy: str,
    *,
    room: Room,
    grid: TimeGrid,
    forecast_arrays: ForecastArrays | None,
    occupancy: OccupancyArrays,
    settings: Settings,
) -> StepSchedules:
    """Build per-step schedules for a non-AeroGuard strategy."""
    if strategy not in ("do_nothing", "fixed_airing", "triggered_airing"):
        raise ValueError(f"not a baseline strategy: {strategy!r}")
    base_setpoint = float(room.heater.setpoint_c)
    schedules = empty_schedules(grid, base_setpoint, purifier_on=False)
    n = grid.n_steps
    dt = grid.dt_minutes

    if strategy == "fixed_airing":
        wake_h, wake_m = (int(x) for x in room.wake_time.split(":"))
        start_idx = _find_wake_step(grid, wake_h, wake_m)
        if start_idx is not None:
            duration_steps = max(1, round(settings.fixed_airing_duration_minutes / dt))
            state = WINDOW_WIDE if settings.fixed_airing_intensity == "wide" else WINDOW_CRACKED
            schedules.window_state[start_idx : min(n, start_idx + duration_steps)] = state
        return schedules

    if strategy == "triggered_airing":
        if forecast_arrays is None:
            raise ValueError("triggered_airing requires forecast arrays")
        interval_min = int(round(settings.triggered_airing_interval_hours * 60))
        if interval_min <= 0:
            raise ValueError("triggered_airing_interval_hours must be positive")
        start_min = settings.triggered_airing_start_hour * 60
        end_min = settings.triggered_airing_end_hour * 60
        duration_steps = max(1, round(settings.triggered_airing_duration_minutes / dt))
        state = WINDOW_WIDE if settings.triggered_airing_intensity == "wide" else WINDOW_CRACKED
        for k in range(n):
            clock = grid.timestamps[k].time()
            minute_of_day = clock.hour * 60 + clock.minute
            if minute_of_day < start_min or minute_of_day >= end_min:
                continue
            if (minute_of_day - start_min) % interval_min != 0:
                continue
            if not occupancy.occupied[k]:
                continue
            outdoor_pm = float(forecast_arrays.pm25_out_ugm3[k])
            if outdoor_pm <= settings.triggered_airing_pm25_threshold_ugm3:
                schedules.window_state[k : min(n, k + duration_steps)] = np.maximum(
                    schedules.window_state[k : min(n, k + duration_steps)], state
                )
        return schedules

    # do_nothing
    return schedules


def _metrics_from_outcome(sim: SingleSimulationResult) -> tuple[PlanMetrics, dict[str, float]]:
    m = sim.metrics
    metrics = PlanMetrics(
        hours_co2_above_1000=float(m.hours_co2_above_1000[0]),
        mean_pm25_occupied=float(m.mean_pm25_occupied[0]),
        min_temp_c=float(m.min_temp_c[0]),
        energy_kwh=float(m.energy_kwh[0]),
        cost=float(m.cost[0]),
    )
    diagnostics = {
        "mean_co2_occupied_ppm": float(m.mean_co2_occupied[0]),
        "peak_co2_ppm": float(m.peak_co2_ppm[0]),
        "peak_pm25_ugm3": float(m.peak_pm25_ugm3[0]),
        "mean_pm25_all_ugm3": float(m.mean_pm25_all[0]),
        "comfort_violation_hours": float(m.comfort_violation_hours[0]),
        "heating_energy_kwh": float(m.heating_energy_kwh[0]),
        "purifier_energy_kwh": float(m.purifier_energy_kwh[0]),
        "window_open_minutes": float(m.window_open_minutes[0]),
        "purifier_on_hours": float(m.purifier_on_hours[0]),
    }
    return metrics, diagnostics


def _simulate_schedules(
    *,
    room: Room,
    forecast: Forecast,
    settings: Settings,
    schedules: StepSchedules,
    occupancy: OccupancyArrays,
    initial_state: InitialStateArrays | None,
    grid: TimeGrid,
) -> SingleSimulationResult:
    return run_nominal_simulation(
        room=room,
        forecast=forecast,
        schedules=schedules,
        settings=settings,
        occupancy=occupancy,
        initial_state_arrays=initial_state,
        include_comfort=False,
        grid=grid,
    )


def evaluate_schedules(
    *,
    strategy: str,
    room: Room,
    forecast: Forecast,
    settings: Settings,
    schedules: StepSchedules,
    grid: TimeGrid | None = None,
    forecast_arrays: ForecastArrays | None = None,
    occupancy: OccupancyArrays | None = None,
    initial_state: InitialStateArrays | None = None,
) -> StrategyResult:
    """Simulate one schedules object and package the result as a StrategyResult."""
    if grid is None:
        grid = TimeGrid.build(forecast.start_time, settings.horizon_hours, settings.timestep_minutes)
    if occupancy is None:
        occupancy = build_occupancy(grid, room)
    sim = _simulate_schedules(
        room=room,
        forecast=forecast,
        settings=settings,
        schedules=schedules,
        occupancy=occupancy,
        initial_state=initial_state,
        grid=grid,
    )
    metrics, diagnostics = _metrics_from_outcome(sim)
    return StrategyResult(
        strategy=strategy,
        label=BASELINE_LABELS.get(strategy, strategy),
        description=BASELINE_DESCRIPTIONS.get(strategy, ""),
        actions=schedules_to_actions(schedules, grid),
        metrics=metrics,
        diagnostics=diagnostics,
        comfort_violation_hours=float(sim.metrics.comfort_violation_hours[0]),
        initial_state=sim.initial_state,
        final_state=sim.final_state,
        schedules=schedules,
        simulation=sim,
    )


def evaluate_baseline(
    strategy: str,
    room: Room,
    forecast: Forecast,
    settings: Settings | None = None,
    *,
    initial_state: InitialStateArrays | None = None,
    grid: TimeGrid | None = None,
    forecast_arrays: ForecastArrays | None = None,
    occupancy: OccupancyArrays | None = None,
) -> StrategyResult:
    """Evaluate one baseline strategy on a single day."""
    settings = settings or Settings()
    if grid is None:
        grid = TimeGrid.build(forecast.start_time, settings.horizon_hours, settings.timestep_minutes)
    if occupancy is None:
        occupancy = build_occupancy(grid, room)
    if forecast_arrays is None:
        forecast_arrays = prepare_forecast(forecast, grid)
    schedules = build_baseline_schedules(
        strategy,
        room=room,
        grid=grid,
        forecast_arrays=forecast_arrays,
        occupancy=occupancy,
        settings=settings,
    )
    return evaluate_schedules(
        strategy=strategy,
        room=room,
        forecast=forecast,
        settings=settings,
        schedules=schedules,
        grid=grid,
        forecast_arrays=forecast_arrays,
        occupancy=occupancy,
        initial_state=initial_state,
    )


def plan_actions_to_schedules(
    room: Room, grid: TimeGrid, plan_actions: list[Action]
) -> StepSchedules:
    return actions_to_schedules(
        grid,
        plan_actions,
        default_heater_setpoint_c=float(room.heater.setpoint_c),
        has_purifier=room.purifier is not None,
    )


def compare_strategies(
    room: Room,
    forecast: Forecast,
    settings: Settings | None = None,
    *,
    reference_time: datetime | None = None,
    initial_state: InitialStateArrays | None = None,
    plan_actions: list[Action] | None = None,
    occupancy: OccupancyArrays | None = None,
) -> dict[str, StrategyResult]:
    """Evaluate all four strategies on the same forecast and conditions.

    If ``plan_actions`` is not supplied, the planner is called with the supplied
    settings (use ``mc_samples=0`` for a fast deterministic comparison).
    """
    settings = settings or Settings(mc_samples=0)
    grid = TimeGrid.build(forecast.start_time, settings.horizon_hours, settings.timestep_minutes)
    if occupancy is None:
        occupancy = build_occupancy(grid, room)
    forecast_arrays = prepare_forecast(forecast, grid)
    ref = reference_time or datetime.now(timezone.utc)
    results: dict[str, StrategyResult] = {}

    for strategy in ("do_nothing", "fixed_airing", "triggered_airing"):
        schedules = build_baseline_schedules(
            strategy,
            room=room,
            grid=grid,
            forecast_arrays=forecast_arrays,
            occupancy=occupancy,
            settings=settings,
        )
        results[strategy] = evaluate_schedules(
            strategy=strategy,
            room=room,
            forecast=forecast,
            settings=settings,
            schedules=schedules,
            grid=grid,
            forecast_arrays=forecast_arrays,
            occupancy=occupancy,
            initial_state=initial_state,
        )

    actions = plan_actions
    if actions is None:
        plan = generate_plan(
            room,
            forecast,
            settings,
            now=ref,
            initial_state=None,
        )
        actions = plan.actions
    schedules = plan_actions_to_schedules(room, grid, actions)
    results["aeroguard"] = evaluate_schedules(
        strategy="aeroguard",
        room=room,
        forecast=forecast,
        settings=settings,
        schedules=schedules,
        grid=grid,
        forecast_arrays=forecast_arrays,
        occupancy=occupancy,
        initial_state=initial_state,
    )
    return results
