"""Objective definitions and recommendation selection.

Objectives (all minimisation):
1. occupied-time CO2 exposure: hours with CO2 > 1000 ppm while occupied;
2. occupied-time PM2.5 exposure: mean PM2.5 while occupied (ug/m3);
3. energy cost (tariff x total electricity: heating + purifier).

Robust estimates used for optimisation:
- 80th percentile of the per-sample outcome for minimisation objectives
  (higher exposure/cost is worse; 80% of MC samples do better);
- 10th percentile of minimum air temperature for the hard comfort constraint
  (lower temperature is worse; the constraint is applied to the conservative
  lower bound so the p10 band never falls below the floor).

Recommendations are transparent selections over the same feasible pool:
CHEAPEST (min cost), CLEANEST (min PM2.5), BALANCED (weighted sum of
min-max normalised objectives). No single weighted score is treated as the
universal definition of best; the Pareto front is preserved separately.
"""

from __future__ import annotations

from typing import Mapping, Sequence

import numpy as np

from aeroguard.config import Settings
from aeroguard.optimisation.robustness import CandidateSummary
from aeroguard.schemas.plan import PlanMetrics


def robust_objectives(summaries: Sequence[CandidateSummary]) -> np.ndarray:
    """Return (n, 3) matrix of robust minimisation objectives."""
    return np.asarray(
        [
            [s.robust_co2_hours, s.robust_pm25_occupied, s.robust_cost]
            for s in summaries
        ],
        dtype=float,
    )


def summary_to_plan_metrics(summary: CandidateSummary) -> PlanMetrics:
    """Convert robust summary values to the contract metrics object."""
    return PlanMetrics(
        hours_co2_above_1000=float(max(0.0, summary.robust_co2_hours)),
        mean_pm25_occupied=float(max(0.0, summary.robust_pm25_occupied)),
        min_temp_c=float(summary.robust_min_temp_c),
        energy_kwh=float(max(0.0, summary.robust_energy_kwh)),
        cost=float(max(0.0, summary.robust_cost)),
    )


def summary_diagnostics(summary: CandidateSummary) -> dict[str, object]:
    """Machine-readable diagnostic metrics for an alternative summary."""
    return {
        "objective_percentile_for_minimisation": summary.robust_percentile,
        "comfort_percentile_for_constraint": summary.comfort_percentile,
        "n_mc_samples": summary.n_samples,
        "median_hours_co2_above_1000": summary.p50_co2_hours,
        "median_mean_pm25_occupied": summary.p50_pm25_occupied,
        "median_min_temp_c": summary.p50_min_temp_c,
        "p10_min_temp_c": summary.p10_min_temp_c,
        "p90_min_temp_c": summary.p90_min_temp_c,
        "median_energy_kwh": summary.p50_energy_kwh,
        "median_cost": summary.p50_cost,
        "median_mean_co2_occupied_ppm": summary.p50_mean_co2_occupied,
        "median_peak_co2_ppm": summary.p50_peak_co2_ppm,
        "median_peak_pm25_ugm3": summary.p50_peak_pm25_ugm3,
        "median_comfort_violation_hours": summary.p50_comfort_violation_hours,
        "median_heating_energy_kwh": summary.p50_heating_energy_kwh,
        "median_purifier_energy_kwh": summary.p50_purifier_energy_kwh,
        "window_open_minutes": summary.window_open_minutes,
        "purifier_on_hours": summary.purifier_on_hours,
        "candidate_key": summary.candidate.key,
        "window": summary.candidate.window.to_dict() if summary.candidate.window else None,
        "purifier_mode": summary.candidate.purifier_mode,
        "heater_setpoint_c": summary.candidate.heater_setpoint_c,
    }


def _tie_key(summary: CandidateSummary) -> tuple[float, float, float, str]:
    return (
        summary.robust_cost,
        summary.robust_pm25_occupied,
        summary.robust_co2_hours,
        summary.candidate.key,
    )


def pick_cheapest(summaries: Sequence[CandidateSummary]) -> CandidateSummary:
    """Lowest robust cost; tie-break by PM2.5, CO2, candidate key."""
    return min(summaries, key=_tie_key)


def pick_cleanest(summaries: Sequence[CandidateSummary]) -> CandidateSummary:
    """Lowest robust PM2.5 exposure; tie-break by cost, CO2, candidate key."""
    return min(
        summaries,
        key=lambda s: (
            s.robust_pm25_occupied,
            s.robust_cost,
            s.robust_co2_hours,
            s.candidate.key,
        ),
    )


def normalised_objectives(summaries: Sequence[CandidateSummary]) -> np.ndarray:
    """Min-max normalise each objective across the supplied feasible pool."""
    obj = robust_objectives(summaries)
    lo = np.min(obj, axis=0)
    hi = np.max(obj, axis=0)
    span = hi - lo
    safe = np.where(span > 1e-12, span, 1.0)
    norm = (obj - lo) / safe
    norm[:, span <= 1e-12] = 0.0
    return norm


def pick_balanced(
    summaries: Sequence[CandidateSummary], weights: Sequence[float]
) -> tuple[CandidateSummary, dict[str, float]]:
    """Weighted sum of min-max normalised robust objectives."""
    w = np.asarray(weights, dtype=float)
    if w.shape != (3,) or np.any(w < 0) or np.sum(w) <= 0:
        raise ValueError("weights must be three non-negative numbers with a positive sum")
    w = w / np.sum(w)
    norm = normalised_objectives(summaries)
    scores = norm @ w
    best_idx = min(
        range(len(summaries)),
        key=lambda i: (
            float(scores[i]),
            summaries[i].robust_cost,
            summaries[i].robust_pm25_occupied,
            summaries[i].robust_co2_hours,
            summaries[i].candidate.key,
        ),
    )
    best = summaries[best_idx]
    return best, {
        "balanced_weight_co2": float(w[0]),
        "balanced_weight_pm25": float(w[1]),
        "balanced_weight_cost": float(w[2]),
        "balanced_normalised_score": float(scores[best_idx]),
    }


def select_recommendations(
    summaries: Sequence[CandidateSummary],
    settings: Settings,
) -> dict[str, CandidateSummary]:
    """Return the three named recommendations from a feasible candidate pool."""
    if not summaries:
        raise ValueError("cannot select recommendations from an empty pool")
    cheapest = pick_cheapest(summaries)
    cleanest = pick_cleanest(summaries)
    balanced, _ = pick_balanced(summaries, settings.balanced_weights)
    return {"CHEAPEST": cheapest, "CLEANEST": cleanest, "BALANCED": balanced}


def _fmt_delta(value: float, unit: str, digits: int = 2) -> str:
    sign = "+" if value >= 0 else "-"
    return f"{sign}{abs(value):.{digits}f}{(' ' + unit) if unit else ''}"


def build_tradeoffs(
    *,
    key: str,
    summary: CandidateSummary,
    balanced: CandidateSummary,
    do_nothing_metrics: PlanMetrics,
    settings: Settings,
    on_front: bool,
) -> list[str]:
    """Human-readable trade-off statements for an alternative."""
    lines: list[str] = []
    w = settings.balanced_weights
    total_w = sum(w) if sum(w) > 0 else 1.0
    if key == "BALANCED":
        lines.append(
            "Configurable compromise over feasible plans: normalised CO2 exposure x "
            f"{w[0] / total_w:.2f} + PM2.5 exposure x {w[1] / total_w:.2f} + cost x {w[2] / total_w:.2f}."
        )
    else:
        d_co2 = summary.robust_co2_hours - balanced.robust_co2_hours
        d_pm = summary.robust_pm25_occupied - balanced.robust_pm25_occupied
        d_cost = summary.robust_cost - balanced.robust_cost
        lines.append(
            "Compared with BALANCED: CO2 hours above 1000 ppm "
            f"{_fmt_delta(d_co2, 'h')}, mean occupied PM2.5 {_fmt_delta(d_pm, 'ug/m3')}, "
            f"robust cost {_fmt_delta(d_cost, '')}."
        )
        if key == "CHEAPEST" and d_cost < 0 and (d_pm > 0 or d_co2 > 0):
            lines.append("Lower energy cost comes with higher CO2 and/or PM2.5 exposure.")
        if key == "CLEANEST" and d_pm < 0 and d_cost > 0:
            lines.append("Lower PM2.5 exposure comes at a higher energy cost.")
    d_co2_dn = summary.robust_co2_hours - do_nothing_metrics.hours_co2_above_1000
    d_pm_dn = summary.robust_pm25_occupied - do_nothing_metrics.mean_pm25_occupied
    d_cost_dn = summary.robust_cost - do_nothing_metrics.cost
    lines.append(
        "Compared with do-nothing: CO2 hours above 1000 ppm "
        f"{_fmt_delta(d_co2_dn, 'h')}, mean occupied PM2.5 {_fmt_delta(d_pm_dn, 'ug/m3')}, "
        f"robust cost {_fmt_delta(d_cost_dn, '')}."
    )
    if not on_front:
        lines.append(
            "This plan is feasible but dominated on the three-objective Pareto front; "
            "another feasible plan is at least as good in every objective."
        )
    return lines
