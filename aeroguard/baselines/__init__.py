"""Baseline ventilation strategies for comparison with AeroGuard."""

from __future__ import annotations

from aeroguard.baselines.strategies import (
    BASELINE_LABELS,
    BASELINE_STRATEGIES,
    StrategyResult,
    build_baseline_schedules,
    compare_strategies,
    evaluate_baseline,
)

__all__ = [
    "BASELINE_LABELS",
    "BASELINE_STRATEGIES",
    "StrategyResult",
    "build_baseline_schedules",
    "compare_strategies",
    "evaluate_baseline",
]
