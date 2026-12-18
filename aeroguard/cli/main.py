"""Command line entry point for AeroGuard.

Commands::

    python -m aeroguard.cli plan --request request.json [--out plan.json]
    python -m aeroguard.cli simulate --request sim_request.json [--out out.json]
    python -m aeroguard.cli benchmark
    python -m aeroguard.cli validate [--with-tests] [--sensitivity] [--out report.json]
    python -m aeroguard.cli sensitivity [--out sensitivity.json]
    python -m aeroguard.cli replay --days 30 [--data dataset.csv] [--charts]
"""

from __future__ import annotations

import argparse
import json
import sys
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Sequence

from aeroguard.api.handler import simulate_room
from aeroguard.api.serialisation import dumps, jsonable
from aeroguard.config import Settings, configure_logging
from aeroguard.optimisation.planner import plan_from_request
from aeroguard.schemas.plan import PlanRequest, SimulationRequest
from aeroguard.schemas.room import Room
from aeroguard.validation.benchmarks import run_analytical_benchmarks, summarise_benchmarks
from aeroguard.validation.report import build_validation_report, report_to_json, run_pytest_suite
from aeroguard.validation.sensitivity import run_sensitivity_analysis


def _read_json(path: str) -> Any:
    return json.loads(Path(path).read_text(encoding="utf-8"))


def _write_text(path: str | None, text: str) -> None:
    if path:
        target = Path(path)
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_text(text, encoding="utf-8")
        print(f"Wrote {target}", file=sys.stderr)
    else:
        print(text)


def _apply_settings_args(settings: Settings, args: argparse.Namespace) -> Settings:
    updates: dict[str, Any] = {}
    if getattr(args, "mc_samples", None) is not None:
        updates["mc_samples"] = args.mc_samples
    if getattr(args, "seed", None) is not None:
        updates["seed"] = args.seed
    if getattr(args, "timestep", None) is not None:
        updates["timestep_minutes"] = args.timestep
    if getattr(args, "recommendation", None) is not None:
        updates["recommendation"] = args.recommendation
    if getattr(args, "max_full_candidates", None) is not None:
        updates["max_full_candidates"] = args.max_full_candidates
    return settings.model_copy(update=updates) if updates else settings


def _cmd_plan(args: argparse.Namespace) -> int:
    request_path = args.request
    if request_path:
        raw = _read_json(request_path)
        request = PlanRequest.model_validate(raw)
    else:
        if not args.room or not args.forecast:
            print("error: provide --request or both --room and --forecast", file=sys.stderr)
            return 2
        raw = {"room": _read_json(args.room), "forecast": _read_json(args.forecast)}
        if args.now:
            raw["reference_time"] = args.now
        request = PlanRequest.model_validate(raw)
    settings = _apply_settings_args(Settings(), args)
    outcome = plan_from_request(request, settings)
    _write_text(args.out, dumps(outcome.plan))
    print(
        f"runtime_ms={outcome.stats.runtime_ms:.1f} candidates={outcome.stats.candidates_generated} "
        f"mc_simulations={outcome.stats.mc_simulations} pareto_front={outcome.stats.pareto_front_size} "
        f"selected={outcome.selected_candidate.key} confidence={outcome.plan.confidence.level}",
        file=sys.stderr,
    )
    if args.stats_out:
        stats_payload = {
            "stats": outcome.stats.to_dict(),
            "selected_candidate": outcome.selected_candidate.to_dict(),
            "pareto_front": outcome.pareto_front,
            "confidence": {
                "level": outcome.confidence_assessment.level,
                "score": outcome.confidence_assessment.score,
                "components": outcome.confidence_assessment.components,
            },
            "calibration": outcome.calibration.__dict__,
        }
        _write_text(args.stats_out, json.dumps(jsonable(stats_payload), indent=2))
    return 0


def _cmd_simulate(args: argparse.Namespace) -> int:
    raw = _read_json(args.request)
    request = SimulationRequest.model_validate(raw)
    settings = _apply_settings_args(Settings(), args)
    response = simulate_room(request, settings)
    _write_text(args.out, dumps(response))
    return 0


def _cmd_benchmark(args: argparse.Namespace) -> int:
    summary = summarise_benchmarks(run_analytical_benchmarks())
    text = json.dumps(jsonable(summary), indent=2)
    _write_text(args.out, text)
    return 0 if summary["all_passed"] else 1


def _cmd_sensitivity(args: argparse.Namespace) -> int:
    settings = _apply_settings_args(Settings(), args)
    report = run_sensitivity_analysis(settings)
    _write_text(args.out, json.dumps(jsonable(report), indent=2))
    return 0


def _cmd_validate(args: argparse.Namespace) -> int:
    settings = _apply_settings_args(Settings(), args)
    test_counts = run_pytest_suite() if args.with_tests else None
    report = build_validation_report(
        include_sensitivity=args.sensitivity,
        test_counts=test_counts,
        settings=settings,
    )
    _write_text(args.out, report_to_json(jsonable(report)))
    analytical = report["analytical_validation"]["summary"]
    print(
        f"analytical_validation: {analytical['passed']}/{analytical['total']} benchmarks passed "
        f"({report['analytical_validation']['status']})",
        file=sys.stderr,
    )
    if test_counts is not None:
        print(
            f"pytest: {test_counts.get('summary_line', test_counts.get('status'))}",
            file=sys.stderr,
        )
    if report["sensitivity"].get("status") == "completed":
        print("sensitivity: completed", file=sys.stderr)
    return 0 if analytical["all_passed"] else 1


def _cmd_replay(args: argparse.Namespace) -> int:
    from aeroguard.cli.replay import format_summary_table, run_replay

    room = None
    if args.room:
        room = Room.model_validate(_read_json(args.room))
    settings = _apply_settings_args(Settings(), args)
    summary = run_replay(
        days=args.days,
        data_path=args.data,
        out_dir=args.out,
        seed=args.seed if args.seed is not None else 12345,
        charts=args.charts,
        room=room,
        settings=settings,
        start_interval_minutes=args.start_interval,
        mc_samples=args.mc_samples if args.mc_samples is not None else 0,
    )
    print(format_summary_table(summary))
    return 0


def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(prog="aeroguard", description="AeroGuard V2 physics and planning engine")
    parser.add_argument("--log-level", default=None, help="DEBUG|INFO|WARNING|ERROR")
    sub = parser.add_subparsers(dest="command", required=True)

    p_plan = sub.add_parser("plan", help="Generate a 24-hour plan")
    p_plan.add_argument("--request", help="PlanRequest JSON file (room + forecast)")
    p_plan.add_argument("--room", help="Room JSON file")
    p_plan.add_argument("--forecast", help="Forecast JSON file")
    p_plan.add_argument("--out", help="Output Plan JSON path (default stdout)")
    p_plan.add_argument("--stats-out", help="Optional JSON path for search/Pareto stats")
    p_plan.add_argument("--now", help="Reference time (ISO 8601) for forecast age and generated_at")
    p_plan.add_argument("--mc-samples", type=int, default=None)
    p_plan.add_argument("--seed", type=int, default=None)
    p_plan.add_argument("--timestep", type=int, choices=[5, 15], default=None)
    p_plan.add_argument("--recommendation", choices=["balanced", "cheapest", "cleanest"], default=None)
    p_plan.add_argument("--max-full-candidates", type=int, default=None)
    p_plan.set_defaults(func=_cmd_plan)

    p_sim = sub.add_parser("simulate", help="Simulate a room with an action schedule")
    p_sim.add_argument("--request", required=True, help="SimulationRequest JSON file")
    p_sim.add_argument("--out", help="Output JSON path (default stdout)")
    p_sim.add_argument("--timestep", type=int, choices=[5, 15], default=None)
    p_sim.set_defaults(func=_cmd_simulate)

    p_bench = sub.add_parser("benchmark", help="Run analytical benchmarks")
    p_bench.add_argument("--out", help="Output JSON path (default stdout)")
    p_bench.set_defaults(func=_cmd_benchmark)

    p_val = sub.add_parser("validate", help="Generate a validation report")
    p_val.add_argument("--with-tests", action="store_true", help="Run pytest and include counts")
    p_val.add_argument("--sensitivity", action="store_true", help="Include sensitivity analysis")
    p_val.add_argument("--out", default="reports/validation_report.json", help="Output JSON path")
    p_val.add_argument("--mc-samples", type=int, default=None)
    p_val.add_argument("--seed", type=int, default=None)
    p_val.set_defaults(func=_cmd_validate)

    p_sens = sub.add_parser("sensitivity", help="Run one-at-a-time sensitivity analysis")
    p_sens.add_argument("--out", default="reports/sensitivity.json", help="Output JSON path")
    p_sens.add_argument("--mc-samples", type=int, default=None)
    p_sens.add_argument("--seed", type=int, default=None)
    p_sens.set_defaults(func=_cmd_sensitivity)

    p_rep = sub.add_parser("replay", help="Run multi-day replay of all four strategies")
    p_rep.add_argument("--days", type=int, default=30)
    p_rep.add_argument("--data", default=None, help="CSV or JSON replay dataset (default: synthetic)")
    p_rep.add_argument("--out", default="reports/replay_30d")
    p_rep.add_argument("--seed", type=int, default=12345)
    p_rep.add_argument("--charts", action="store_true")
    p_rep.add_argument("--room", default=None)
    p_rep.add_argument("--timestep", type=int, choices=[5, 15], default=None)
    p_rep.add_argument(
        "--start-interval",
        type=int,
        default=60,
        choices=[15, 30, 60],
        help="Window-start interval for replay planning (default 60 min for speed)",
    )
    p_rep.add_argument("--mc-samples", type=int, default=None)
    p_rep.set_defaults(func=_cmd_replay)
    return parser


def main(argv: Sequence[str] | None = None) -> int:
    parser = build_parser()
    args = parser.parse_args(argv)
    level = args.log_level or Settings().log_level
    configure_logging(level)
    try:
        return int(args.func(args))
    except Exception as exc:  # noqa: BLE001 - CLI error boundary
        print(f"error: {exc}", file=sys.stderr)
        return 1


if __name__ == "__main__":
    sys.exit(main())
