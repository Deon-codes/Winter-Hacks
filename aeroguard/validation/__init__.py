"""Validation package: analytical benchmarks, sensitivity analysis and reports."""

from __future__ import annotations

from aeroguard.validation.benchmarks import (
    BenchmarkResult,
    run_analytical_benchmarks,
    summarise_benchmarks,
)
from aeroguard.validation.report import (
    KNOWN_LIMITATIONS,
    build_validation_report,
    run_pytest_suite,
)
from aeroguard.validation.sensitivity import run_sensitivity_analysis

__all__ = [
    "BenchmarkResult",
    "KNOWN_LIMITATIONS",
    "build_validation_report",
    "run_analytical_benchmarks",
    "run_pytest_suite",
    "run_sensitivity_analysis",
    "summarise_benchmarks",
]
