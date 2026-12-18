"""AeroGuard plan generator.

Pipeline
--------
1. Validate inputs (schemas) and build the simulation grid and occupancy.
2. Score forecast confidence and apply optional time-decaying station calibration.
3. Enumerate the bounded candidate space (see ``candidates.py``).
4. Evaluate every candidate with the nominal model (fast vectorised batch).
5. Keep feasible candidates and select a bounded shortlist via non-dominated
   sorting; evaluate the shortlist with Monte Carlo parameter samples.
6. Reject every plan whose conservative (p10) minimum air temperature is below
   the comfort floor. If forecast confidence is low, restrict the pool to
   conservative ventilation plans where possible.
7. Compute the three-objective Pareto front over robust estimates, select
   CHEAPEST / CLEANEST / BALANCED, and return the contract ``Plan`` for the
   configured recommendation (BALANCED by default).
"""

from __future__ import annotations

import time
from dataclasses import dataclass, field
from datetime import datetime, timezone
from typing import Any, Sequence

import numpy as np

from aeroguard.config import Settings, get_logger
from aeroguard.confidence.calibration import CalibrationInfo, apply_station_calibration
from aeroguard.confidence.scoring import ConfidenceAssessment, assess_confidence
from aeroguard.errors import InfeasiblePlanError
from aeroguard.optimisation import objectives as obj_mod
from aeroguard.optimisation.candidates import (
    CandidatePlan,
    candidate_to_schedules,
    generate_candidates,
)
from aeroguard.optimisation.pareto import nondominated_sort, pareto_front_indices
from aeroguard.optimisation.robustness import (
    CandidateSummary,
    ParameterDraws,
    sample_parameter_draws,
    simulate_candidates,
    simulate_plan_trajectories,
)
from aeroguard.schemas.forecast import Forecast
from aeroguard.schemas.plan import (
    Action,
    Alternative,
    ConfidenceOutput,
    DoNothingComparison,
    InitialState,
    OccupancySegment,
    Plan,
    PlanMetrics,
    Predicted,
    PredictedBand,
)
from aeroguard.schemas.room import Room
from aeroguard.simulation.engine import (
    InitialStateArrays,
    initial_state_from_schema,
    prepare_forecast,
)
from aeroguard.simulation.results import OccupancyArrays
from aeroguard.simulation.schedules import (
    StepSchedules,
    TimeGrid,
    actions_to_schedules,
    build_occupancy,
    empty_schedules,
    schedules_to_actions,
)

logger = get_logger("planner")


@dataclass
class PlanningStats:
    """Performance and search instrumentation for one planning call."""

    candidates_generated: int = 0
    candidates_nominal: int = 0
    nominal_simulations: int = 0
    candidates_full_mc: int = 0
    mc_simulations: int = 0
    mc_samples: int = 0
    feasible_candidates: int = 0
    final_pool_size: int = 0
    pareto_front_size: int = 0
    low_confidence_conservative_filter: bool = False
    calibration_applied: bool = False
    runtime_ms: float = 0.0
    timing_ms: dict[str, float] = field(default_factory=dict)

    def to_dict(self) -> dict[str, Any]:
        data = {
            "candidates_generated": self.candidates_generated,
            "candidates_nominal": self.candidates_nominal,
            "nominal_simulations": self.nominal_simulations,
            "candidates_full_mc": self.candidates_full_mc,
            "mc_simulations": self.mc_simulations,
            "total_simulations": self.nominal_simulations + self.mc_simulations,
            "mc_samples": self.mc_samples,
            "feasible_candidates": self.feasible_candidates,
            "final_pool_size": self.final_pool_size,
            "pareto_front_size": self.pareto_front_size,
            "low_confidence_conservative_filter": self.low_confidence_conservative_filter,
            "calibration_applied": self.calibration_applied,
            "runtime_ms": self.runtime_ms,
            "timing_ms": dict(self.timing_ms),
        }
        return data


@dataclass
class PlanningOutcome:
    """Detailed planning result including the contract plan and search metadata."""

    plan: Plan
    stats: PlanningStats
    selected_candidate: CandidatePlan
    recommendations: dict[str, CandidateSummary]
    pareto_front: list[dict[str, Any]]
    confidence_assessment: ConfidenceAssessment
    calibration: CalibrationInfo
    feasible_summaries: list[CandidateSummary] = field(default_factory=list)


def _round_list(values: np.ndarray, digits: int = 4) -> list[float]:
    return [float(round(float(v), digits)) for v in values]


def _bands_from_trajectory(
    traj: np.ndarray, *, digits: int = 4
) -> PredictedBand:
    """Build a p10/p50/p90 band from a (samples, points) array."""
    arr = np.asarray(traj, dtype=float)
    if arr.ndim == 1:
        arr = arr[None, :]
    if arr.shape[0] == 1:
        row = arr[0]
        values = _round_list(row, digits)
        return PredictedBand(p10=list(values), p50=list(values), p90=list(values))
    p10, p50, p90 = np.percentile(arr, [10, 50, 90], axis=0)
    # Enforce exact ordering after rounding.
    lo = np.minimum(np.minimum(p10, p50), p90)
    hi = np.maximum(np.maximum(p10, p50), p90)
    mid = p50
    return PredictedBand(
        p10=_round_list(lo, digits),
        p50=_round_list(mid, digits),
        p90=_round_list(hi, digits),
    )


def _shortlist_nominal_feasible(
    summaries: list[CandidateSummary], settings: Settings
) -> list[CandidateSummary]:
    """Select a bounded shortlist for Monte Carlo evaluation.

    Required entries: all no-window plans, the best plan for each objective,
    and the best plan per (purifier mode, heater setpoint) combination. The
    remaining slots are filled from Pareto fronts (non-dominated sorting) of the
    nominal objectives.
    """
    if not summaries:
        return []
    obj = obj_mod.robust_objectives(summaries)
    layers = nondominated_sort(obj)
    chosen: list[int] = []
    seen: set[int] = set()

    def add(index: int) -> None:
        if index not in seen:
            seen.add(index)
            chosen.append(index)

    for i, s in enumerate(summaries):
        if s.candidate.window is None:
            add(i)
    for j in range(obj.shape[1]):
        add(int(np.argmin(obj[:, j])))
    best_combo: dict[tuple[str, float], int] = {}
    for i, s in enumerate(summaries):
        combo = (s.candidate.purifier_mode, s.candidate.heater_setpoint_c)
        if combo not in best_combo or s.robust_cost < summaries[best_combo[combo]].robust_cost:
            best_combo[combo] = i
    for i in best_combo.values():
        add(i)

    limit = max(settings.max_full_candidates, len(chosen))
    for layer in layers:
        for index in layer:
            if len(chosen) >= limit:
                break
            add(index)
        if len(chosen) >= limit:
            break
    return [summaries[i] for i in chosen]


def generate_plan_detailed(
    room: Room,
    forecast: Forecast,
    settings: Settings | None = None,
    *,
    now: datetime | None = None,
    occupancy: list[OccupancySegment] | None = None,
    initial_state: InitialState | None = None,
) -> PlanningOutcome:
    """Generate a plan and return the contract Plan plus search metadata."""
    started = time.perf_counter()
    settings = settings or Settings()
    now = now or datetime.now(timezone.utc)
    if now.tzinfo is None:
        now = now.replace(tzinfo=timezone.utc)
    now = now.astimezone(timezone.utc)

    stats = PlanningStats(mc_samples=settings.mc_samples)

    # --- Grid, occupancy, confidence, calibration ---
    t_phase = time.perf_counter()
    try:
        grid = TimeGrid.build(forecast.start_time, settings.horizon_hours, settings.timestep_minutes)
    except ValueError as exc:
        raise ValueError(f"invalid simulation grid: {exc}") from exc
    occupancy_arrays: OccupancyArrays = build_occupancy(grid, room, occupancy)

    corrected_forecast, calibration = apply_station_calibration(forecast, now, settings)
    stats.calibration_applied = calibration.applied
    confidence = assess_confidence(
        forecast,
        grid,
        now,
        settings,
        calibration_status=calibration.status,
        calibration_reason=calibration.reason,
    )
    forecast_arrays = prepare_forecast(corrected_forecast, grid)
    init_arrays = initial_state_from_schema(initial_state, 1)
    # Preserve missing (NaN) markers so defaults are used for unspecified fields.
    stats.timing_ms["preparation"] = (time.perf_counter() - t_phase) * 1000.0

    # --- Candidate space and nominal evaluation ---
    has_purifier = room.purifier is not None
    t_phase = time.perf_counter()
    candidates = generate_candidates(
        grid,
        settings,
        has_purifier=has_purifier,
        comfort_floor_c=room.comfort_floor_c,
    )
    stats.candidates_generated = len(candidates)
    nominal_summaries, nominal_sims = simulate_candidates(
        candidates,
        grid=grid,
        forecast_arrays=forecast_arrays,
        occupancy=occupancy_arrays,
        room=room,
        settings=settings,
        draws=None,
        initial_state_arrays=init_arrays,
    )
    stats.candidates_nominal = len(nominal_summaries)
    stats.nominal_simulations = nominal_sims
    stats.timing_ms["nominal_evaluation"] = (time.perf_counter() - t_phase) * 1000.0

    nominal_feasible = [s for s in nominal_summaries if s.feasible]
    if not nominal_feasible:
        best = min(nominal_summaries, key=lambda s: s.robust_min_temp_c)
        raise InfeasiblePlanError(
            "No candidate plan satisfies the comfort floor "
            f"{room.comfort_floor_c:.1f} degC even with the nominal model. "
            f"Best minimum air temperature was {best.robust_min_temp_c:.2f} degC "
            f"(candidate {best.candidate.key}). Check heater power or comfort floor."
        )

    # --- Monte Carlo or deterministic evaluation ---
    t_phase = time.perf_counter()
    if settings.mc_samples > 0:
        draws: ParameterDraws | None = sample_parameter_draws(room, settings)
        shortlist = _shortlist_nominal_feasible(nominal_feasible, settings)
        stats.candidates_full_mc = len(shortlist)
        full_summaries, mc_sims = simulate_candidates(
            [s.candidate for s in shortlist],
            grid=grid,
            forecast_arrays=forecast_arrays,
            occupancy=occupancy_arrays,
            room=room,
            settings=settings,
            draws=draws,
            initial_state_arrays=init_arrays,
        )
        stats.mc_simulations = mc_sims
        stats.mc_samples = draws.n_samples
    else:
        draws = None
        full_summaries = nominal_feasible
        stats.candidates_full_mc = len(full_summaries)
    stats.timing_ms["robust_evaluation"] = (time.perf_counter() - t_phase) * 1000.0

    # --- Hard comfort-floor constraint ---
    feasible = [s for s in full_summaries if s.feasible]
    stats.feasible_candidates = len(feasible)
    if not feasible:
        best_full = min(full_summaries, key=lambda s: s.robust_min_temp_c)
        raise InfeasiblePlanError(
            "No candidate plan keeps the conservative minimum air temperature at or above "
            f"the comfort floor {room.comfort_floor_c:.1f} degC across parameter samples "
            f"(best {best_full.robust_min_temp_c:.2f} degC for {best_full.candidate.key})."
        )

    # --- Confidence-aware conservatism ---
    planning_pool = list(feasible)
    conservative_reason: str | None = None
    if confidence.level == "low":
        conservative = [s for s in feasible if s.candidate.is_conservative(settings)]
        if conservative:
            planning_pool = conservative
            stats.low_confidence_conservative_filter = True
            conservative_reason = (
                "Low forecast confidence: the plan pool was restricted to conservative "
                "ventilation options (short cracked openings) to reduce exposure to forecast error."
            )
        else:
            conservative_reason = (
                "Low forecast confidence: no conservative ventilation candidate met the comfort "
                "floor; the pool was not restricted, but the comfort constraint uses the p10 band."
            )
    stats.final_pool_size = len(planning_pool)

    # --- Pareto front and recommendations ---
    t_phase = time.perf_counter()
    objective_matrix = obj_mod.robust_objectives(planning_pool)
    front_indices = pareto_front_indices(objective_matrix)
    front_set = set(front_indices)
    pareto_front = [
        {
            **objectives_summary(planning_pool[i]),
        }
        for i in sorted(front_indices)
    ]
    recommendations = obj_mod.select_recommendations(planning_pool, settings)
    # Map recommendation objects back to indices for Pareto membership.
    index_by_key = {s.candidate.key: i for i, s in enumerate(planning_pool)}
    selected_key = settings.recommendation.upper()
    selected_summary = recommendations[selected_key]
    stats.pareto_front_size = len(pareto_front)
    stats.timing_ms["pareto_selection"] = (time.perf_counter() - t_phase) * 1000.0

    # --- Do-nothing comparison (same parameter samples) ---
    t_phase = time.perf_counter()
    do_nothing_candidate = CandidatePlan(
        heater_setpoint_c=float(room.heater.setpoint_c),
        purifier_mode="off",
        window=None,
    )
    do_nothing_summaries, dn_sims = simulate_candidates(
        [do_nothing_candidate],
        grid=grid,
        forecast_arrays=forecast_arrays,
        occupancy=occupancy_arrays,
        room=room,
        settings=settings,
        draws=draws,
        initial_state_arrays=init_arrays,
    )
    stats.mc_simulations += dn_sims
    do_nothing_summary = do_nothing_summaries[0]
    do_nothing_metrics = obj_mod.summary_to_plan_metrics(do_nothing_summary)
    do_nothing_schedules = empty_schedules(
        grid, float(room.heater.setpoint_c), purifier_on=False
    )
    do_nothing_actions = schedules_to_actions(do_nothing_schedules, grid)
    stats.timing_ms["do_nothing"] = (time.perf_counter() - t_phase) * 1000.0

    # --- Selected plan predictions ---
    t_phase = time.perf_counter()
    selected_schedules = candidate_to_schedules(selected_summary.candidate, grid)
    trajectories = simulate_plan_trajectories(
        selected_summary.candidate,
        grid=grid,
        forecast_arrays=forecast_arrays,
        occupancy=occupancy_arrays,
        room=room,
        settings=settings,
        draws=draws,
        initial_state_arrays=init_arrays,
    )
    stats.mc_simulations += trajectories.metrics.hours_co2_above_1000.shape[0]
    assert trajectories.trajectories is not None
    traj = trajectories.trajectories
    predicted = Predicted(
        co2_ppm=_bands_from_trajectory(traj["co2_ppm"]),
        pm25_ugm3=_bands_from_trajectory(traj["pm25_ugm3"]),
        temp_c=_bands_from_trajectory(traj["temp_air_c"]),
    )
    stats.timing_ms["selected_prediction"] = (time.perf_counter() - t_phase) * 1000.0

    selected_metrics = obj_mod.summary_to_plan_metrics(selected_summary)
    selected_actions = schedules_to_actions(selected_schedules, grid)

    # --- Alternatives ---
    alternatives: list[Alternative] = []
    labels = {
        "CHEAPEST": "Cheapest",
        "CLEANEST": "Cleanest",
        "BALANCED": "Balanced",
    }
    descriptions = {
        "CHEAPEST": "Lowest robust energy cost among feasible plans.",
        "CLEANEST": "Lowest robust occupied-time PM2.5 exposure among feasible plans.",
        "BALANCED": "Configurable weighted compromise over normalised robust objectives.",
    }
    for key in ("CHEAPEST", "CLEANEST", "BALANCED"):
        rec = recommendations[key]
        rec_index = index_by_key.get(rec.candidate.key)
        on_front = bool(rec_index is not None and rec_index in front_set)
        rec_actions = schedules_to_actions(candidate_to_schedules(rec.candidate, grid), grid)
        summary_dict = obj_mod.summary_diagnostics(rec)
        if key == "BALANCED":
            _, balance_meta = obj_mod.pick_balanced(planning_pool, settings.balanced_weights)
            summary_dict.update(balance_meta)
        alternatives.append(
            Alternative(
                key=key,
                label=labels[key],
                description=descriptions[key],
                metrics=obj_mod.summary_to_plan_metrics(rec),
                summary=summary_dict,
                actions=rec_actions,
                tradeoffs=obj_mod.build_tradeoffs(
                    key=key,
                    summary=rec,
                    balanced=recommendations["BALANCED"],
                    do_nothing_metrics=do_nothing_metrics,
                    settings=settings,
                    on_front=on_front,
                ),
                on_pareto_front=on_front,
            )
        )

    comparison = {
        "delta_hours_co2_above_1000": float(
            selected_metrics.hours_co2_above_1000 - do_nothing_metrics.hours_co2_above_1000
        ),
        "delta_mean_pm25_occupied": float(
            selected_metrics.mean_pm25_occupied - do_nothing_metrics.mean_pm25_occupied
        ),
        "delta_min_temp_c": float(selected_metrics.min_temp_c - do_nothing_metrics.min_temp_c),
        "delta_energy_kwh": float(selected_metrics.energy_kwh - do_nothing_metrics.energy_kwh),
        "delta_cost": float(selected_metrics.cost - do_nothing_metrics.cost),
    }
    do_nothing = DoNothingComparison(
        description=(
            "Windows stay closed, purifier stays off, and the heater is held at the "
            "configured setpoint. Evaluated on the same forecast, initial conditions "
            "and parameter samples as the plan."
        ),
        metrics=do_nothing_metrics,
        summary=obj_mod.summary_diagnostics(do_nothing_summary),
        actions=do_nothing_actions,
        comparison=comparison,
    )

    # --- Confidence output ---
    reasons = list(confidence.reasons)
    if conservative_reason:
        reasons.append(conservative_reason)
    if settings.mc_samples == 0:
        reasons.append(
            "Deterministic mode (mc_samples=0): prediction bands equal the nominal estimate."
        )
    stats.timing_ms["assembly"] = (time.perf_counter() - t_phase) * 1000.0

    plan = Plan(
        generated_at=now,
        horizon_h=int(grid.horizon_hours),
        actions=selected_actions,
        predicted=predicted,
        metrics=selected_metrics,
        alternatives=alternatives,
        do_nothing=do_nothing,
        confidence=ConfidenceOutput(level=confidence.level, reasons=reasons),
    )

    stats.runtime_ms = (time.perf_counter() - started) * 1000.0
    logger.info(
        "plan_generated",
        extra={
            "event": "plan_generated",
            "duration_ms": round(stats.runtime_ms, 1),
            "candidates": stats.candidates_generated,
            "mc_simulations": stats.mc_simulations,
        },
    )
    return PlanningOutcome(
        plan=plan,
        stats=stats,
        selected_candidate=selected_summary.candidate,
        recommendations=recommendations,
        pareto_front=pareto_front,
        confidence_assessment=confidence,
        calibration=calibration,
        feasible_summaries=planning_pool,
    )


def objectives_summary(summary: CandidateSummary) -> dict[str, Any]:
    """Summary dict for a Pareto-front entry."""
    return {
        "candidate_key": summary.candidate.key,
        "robust_co2_hours": summary.robust_co2_hours,
        "robust_pm25_occupied": summary.robust_pm25_occupied,
        "robust_cost": summary.robust_cost,
        "robust_energy_kwh": summary.robust_energy_kwh,
        "robust_min_temp_c": summary.robust_min_temp_c,
        "window": summary.candidate.window.to_dict() if summary.candidate.window else None,
        "purifier_mode": summary.candidate.purifier_mode,
        "heater_setpoint_c": summary.candidate.heater_setpoint_c,
    }


def generate_plan(
    room: Room,
    forecast: Forecast,
    settings: Settings | None = None,
    *,
    now: datetime | None = None,
    occupancy: list[OccupancySegment] | None = None,
    initial_state: InitialState | None = None,
) -> Plan:
    """Pure planner function returning the shared-contract ``Plan``."""
    return generate_plan_detailed(
        room,
        forecast,
        settings,
        now=now,
        occupancy=occupancy,
        initial_state=initial_state,
    ).plan


def plan_from_request(request: Any, settings: Settings | None = None) -> PlanningOutcome:
    """Generate a plan from a validated ``PlanRequest``."""
    base = settings or Settings()
    updates: dict[str, Any] = {}
    if getattr(request, "timestep_minutes", None) is not None:
        updates["timestep_minutes"] = request.timestep_minutes
    if getattr(request, "mc_samples", None) is not None:
        updates["mc_samples"] = request.mc_samples
    if getattr(request, "seed", None) is not None:
        updates["seed"] = request.seed
    if getattr(request, "recommendation", None) is not None:
        updates["recommendation"] = request.recommendation
    if updates:
        base = base.model_copy(update=updates)
    return generate_plan_detailed(
        request.room,
        request.forecast,
        base,
        now=request.reference_time,
        occupancy=request.occupancy,
        initial_state=request.initial_state,
    )


def build_plan_request_actions(
    room: Room, grid: TimeGrid, actions: Sequence[Action]
) -> StepSchedules:
    """Convenience wrapper used by callers that hold actions and a room."""
    return actions_to_schedules(
        grid,
        actions,
        default_heater_setpoint_c=float(room.heater.setpoint_c),
        has_purifier=room.purifier is not None,
    )
