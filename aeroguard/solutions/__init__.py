"""Affordable air-quality solutions library, ranking and controlled ingestion."""

from aeroguard.solutions.catalog import SEED_SOLUTIONS, seed_solutions
from aeroguard.solutions.ingestion import (
    APPROVED_SOURCE_DOMAINS,
    IngestResult,
    RejectedRecord,
    approve_solution,
    find_duplicate,
    ingest_solutions,
    reject_solution,
    safety_flags,
    screen_source,
)
from aeroguard.solutions.ranking import (
    RankedSolution,
    RecommendationResult,
    SolutionQuery,
    get_solution,
    list_solutions,
    rank_solutions,
    solutions_summary,
)
from aeroguard.solutions.schema import AirQualitySolution

__all__ = [
    "APPROVED_SOURCE_DOMAINS",
    "AirQualitySolution",
    "IngestResult",
    "RankedSolution",
    "RecommendationResult",
    "RejectedRecord",
    "SEED_SOLUTIONS",
    "SolutionQuery",
    "approve_solution",
    "find_duplicate",
    "get_solution",
    "ingest_solutions",
    "list_solutions",
    "rank_solutions",
    "reject_solution",
    "safety_flags",
    "screen_source",
    "seed_solutions",
    "solutions_summary",
]
