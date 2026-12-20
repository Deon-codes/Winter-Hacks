"""Affordability preferences and no-purchase planning on the existing engine."""

from aeroguard.affordability.preferences import DEFAULT_PREFERENCES, AffordabilityPreferences
from aeroguard.affordability.scenarios import AffordabilityComparison, ScenarioResult, compare_scenarios

__all__ = [
    "DEFAULT_PREFERENCES",
    "AffordabilityComparison",
    "AffordabilityPreferences",
    "ScenarioResult",
    "compare_scenarios",
]
