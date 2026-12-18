"""Validation report generation.

The report keeps analytical validation separate from real-room validation.
No real-room measurements were supplied to this engine, so real-room validation
is explicitly reported as not performed.
"""

from __future__ import annotations

import json
import re
import subprocess
import sys
from datetime import datetime, timezone
from typing import Any

from aeroguard import __version__
from aeroguard.config import Settings
from aeroguard.validation.benchmarks import run_analytical_benchmarks, summarise_benchmarks
from aeroguard.validation.sensitivity import run_sensitivity_analysis

KNOWN_LIMITATIONS: list[str] = [
    "Single well-mixed zone: spatial gradients inside the room are not modelled.",
    "CO2 and PM2.5 models use constant-parameter analytical steps; outdoor CO2 uses the step midpoint and outdoor PM2.5 uses linear interpolation between forecast points.",
    "Total air exchange is modelled as closed-window ACH plus open-window ACH when a window is open (parallel paths assumption).",
    "Open-window ACH is scaled by window area with a square-root rule clipped to [0.5, 2.0]; the supplied 3-12 ACH range does not define a reference area.",
    "The planner enumerates one window-opening event per day (start every 15 min, duration up to 20 min, cracked or wide); multiple openings per day are not searched.",
    "Heater control assumes an ideal modulating thermostat capped at heater.power_w; real thermostats have deadbands and minimum run times.",
    "Thermal envelope area is estimated from room volume assuming a square footprint and 2.5 m height.",
    "Thermal mass, U-values, surface conductance, occupant heat gains and purifier electric power are engineering estimates marked to_verify, not measured values for the user's room.",
    "Operative temperature is proxied as (T_air + T_mass)/2; humidity and air speed are assumed constant for PMV/PPD.",
    "PMV/PPD is diagnostic; the comfort floor is a policy constraint on minimum air temperature.",
    "Outdoor forecast uncertainty is not explicitly sampled: Monte Carlo samples physical room parameters while the forecast is treated as given. Confidence scoring flags weak forecasts and makes planning more conservative.",
    "Station calibration only applies when a valid observation/model ratio or temperature offset is supplied with an observation timestamp; no observations are invented.",
    "Occupancy defaults to all occupants present for 24 h, sleeping from 23:00 until wake_time; optional occupancy segments can override this.",
    "The 30-day replay uses a supplied dataset or clearly labelled synthetic data; synthetic replay results are not claims about real historical weather.",
    "Metrics reported in the Plan are robust estimates (80th percentile for minimisation objectives, 10th percentile for minimum temperature) unless deterministic mode (mc_samples=0) is used.",
    "Forecast timestamps are interpreted as local clock time for the wake_time and occupancy schedule because the room contract has no timezone field.",
]

SEPARATION_STATEMENT = (
    "Analytical validation checks the numerical implementation against closed-form "
    "solutions and physical invariants. It is not validation against real-room "
    "measurements. No real-room measurements were supplied or fabricated; real-room "
    "validation is reported as not performed."
)


def run_pytest_suite(timeout_seconds: int = 600) -> dict[str, Any]:
    """Run the pytest suite and parse pass/fail counts from the output."""
    try:
        # Override any configured addopts so the summary line ("N passed in ...s")
        # is always printed; combining two "-q" flags would suppress it.
        proc = subprocess.run(
            [sys.executable, "-m", "pytest", "-o", "addopts=", "-q", "--color=no"],
            capture_output=True,
            text=True,
            timeout=timeout_seconds,
            check=False,
        )
    except subprocess.TimeoutExpired:
        return {
            "status": "timeout",
            "returncode": None,
            "passed": None,
            "failed": None,
            "errors": None,
            "summary_line": f"pytest timed out after {timeout_seconds} s",
        }
    output = (proc.stdout or "") + "\n" + (proc.stderr or "")
    summary_line = ""
    for line in reversed(output.strip().splitlines()):
        if re.search(r"\b(passed|failed|error|errors|no tests ran)\b", line):
            summary_line = line.strip()
            break

    def _count(word: str) -> int:
        match = re.search(rf"(\d+)\s+{word}\b", output)
        return int(match.group(1)) if match else 0

    passed = _count("passed")
    failed = _count("failed")
    errors = _count("errors")
    skipped = _count("skipped")
    return {
        "status": "passed" if proc.returncode == 0 else "failed",
        "returncode": proc.returncode,
        "passed": passed,
        "failed": failed,
        "errors": errors,
        "skipped": skipped,
        "total": passed + failed + errors + skipped,
        "summary_line": summary_line,
    }


def build_validation_report(
    *,
    include_sensitivity: bool = False,
    test_counts: dict[str, Any] | None = None,
    settings: Settings | None = None,
) -> dict[str, Any]:
    """Build the machine-readable validation report."""
    settings = settings or Settings()
    benchmark_results = run_analytical_benchmarks()
    summary = summarise_benchmarks(benchmark_results)

    report: dict[str, Any] = {
        "generated_at": datetime.now(timezone.utc).isoformat(),
        "engine": "aeroguard",
        "engine_version": __version__,
        "separation_statement": SEPARATION_STATEMENT,
        "analytical_validation": {
            "description": (
                "Closed-form steady-state, decay and monotonicity checks plus comfort-floor "
                "rejection checks. Model sanity checks, not field measurements."
            ),
            "status": "passed" if summary["all_passed"] else "failed",
            "summary": summary,
        },
        "property_based_tests": (
            test_counts
            if test_counts is not None
            else {
                "status": "not_run",
                "note": "Run `python -m aeroguard.cli validate --with-tests` to execute pytest and include counts.",
            }
        ),
        "sensitivity": (
            run_sensitivity_analysis(settings)
            if include_sensitivity
            else {
                "status": "not_run",
                "note": "Run with include_sensitivity=true or `--sensitivity` to generate the sweep report.",
            }
        ),
        "real_room_validation": {
            "status": "not_performed",
            "description": (
                "No real-room measurements were supplied to the engine. No real-room "
                "measurements were fabricated."
            ),
            "note": (
                "The 30-day replay uses a supplied dataset or synthetic data; see its "
                "metadata for the data source label."
            ),
        },
        "known_limitations": KNOWN_LIMITATIONS,
    }
    return report


def report_to_json(report: dict[str, Any]) -> str:
    return json.dumps(report, indent=2, sort_keys=False, default=str)
