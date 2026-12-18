"""Optimisation package: candidates, objectives, Pareto filtering, robustness, planner."""

from __future__ import annotations

from aeroguard.optimisation.candidates import (
    CandidatePlan,
    WindowEvent,
    candidate_to_schedules,
    generate_candidates,
    window_patterns,
)
from aeroguard.optimisation.pareto import (
    dominates,
    nondominated_sort,
    pareto_front_indices,
)
from aeroguard.optimisation.planner import (
    PlanningOutcome,
    PlanningStats,
    generate_plan,
    generate_plan_detailed,
)
from aeroguard.optimisation.robustness import (
    CandidateSummary,
    ParameterDraws,
    sample_parameter_draws,
    simulate_candidates,
    simulate_plan_trajectories,
)

__all__ = [
    "CandidatePlan",
    "CandidateSummary",
    "ParameterDraws",
    "PlanningOutcome",
    "PlanningStats",
    "WindowEvent",
    "candidate_to_schedules",
    "dominates",
    "generate_candidates",
    "generate_plan",
    "generate_plan_detailed",
    "nondominated_sort",
    "pareto_front_indices",
    "sample_parameter_draws",
    "simulate_candidates",
    "simulate_plan_trajectories",
    "window_patterns",
]
