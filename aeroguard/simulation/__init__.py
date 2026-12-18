"""Simulation layer: schedules, results, and the integrated engine."""

from __future__ import annotations

from aeroguard.simulation.engine import (
    BatchedParameters,
    ForecastArrays,
    InitialStateArrays,
    SimulateBatchInputs,
    build_batched_parameters,
    prepare_forecast,
    repeat_parameters,
    run_nominal_simulation,
    simulate_batch,
    tile_parameters,
)
from aeroguard.simulation.results import (
    BatchOutcome,
    IndoorState,
    MetricSummary,
    OccupancyArrays,
    SingleSimulationResult,
)
from aeroguard.simulation.schedules import (
    WINDOW_CLOSED,
    WINDOW_CRACKED,
    WINDOW_STATE_NAMES,
    WINDOW_WIDE,
    BatchSchedules,
    StepSchedules,
    TimeGrid,
    actions_to_schedules,
    build_occupancy,
    empty_schedules,
    schedules_to_actions,
    stack_schedules,
)

__all__ = [
    "BatchOutcome",
    "BatchedParameters",
    "BatchSchedules",
    "ForecastArrays",
    "IndoorState",
    "InitialStateArrays",
    "MetricSummary",
    "OccupancyArrays",
    "SimulateBatchInputs",
    "SingleSimulationResult",
    "StepSchedules",
    "TimeGrid",
    "WINDOW_CLOSED",
    "WINDOW_CRACKED",
    "WINDOW_STATE_NAMES",
    "WINDOW_WIDE",
    "actions_to_schedules",
    "build_batched_parameters",
    "build_occupancy",
    "empty_schedules",
    "prepare_forecast",
    "repeat_parameters",
    "run_nominal_simulation",
    "schedules_to_actions",
    "simulate_batch",
    "stack_schedules",
    "tile_parameters",
]
