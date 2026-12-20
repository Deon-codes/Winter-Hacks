"""Affordability-aware scenario comparison.

This module reuses the existing scientific planner. It never contains a second
physics model and never simulates equipment the user does not have. In
particular:

* the no-purchase scenario sets ``room.purifier = None``;
* a purifier is never added to a room that has none;
* all scenarios keep the comfort-floor constraint, the same forecast, the same
  seeds and the same initial conditions;
* a solution's filtration effect is used only when its CADR is verified.
"""

from __future__ import annotations

from datetime import datetime
from typing import Any, Literal

from pydantic import BaseModel, ConfigDict, Field

from aeroguard.affordability.preferences import AffordabilityPreferences
from aeroguard.config import Settings
from aeroguard.errors import InfeasiblePlanError
from aeroguard.optimisation.planner import plan_from_request
from aeroguard.schemas.forecast import Forecast
from aeroguard.schemas.plan import Action, Plan, PlanMetrics, PlanRequest
from aeroguard.schemas.room import PurifierSpec, Room
from aeroguard.solutions.ranking import SolutionQuery, rank_solutions

ScenarioStatus = Literal["evaluated", "not_available", "not_quantified", "infeasible"]


class ScenarioResult(BaseModel):
    """One affordability scenario and its comparison with the current setup."""

    model_config = ConfigDict(extra="forbid", allow_inf_nan=False)

    key: Literal["current", "no_purchase", "affordable_intervention", "conventional_purifier"]
    label: str
    status: ScenarioStatus
    equipment: list[str] = Field(default_factory=list)
    additional_equipment_cost: float | None = None
    currency: str = "INR"
    cost_basis: str | None = None
    evidence: str | None = None
    metrics: PlanMetrics | None = None
    actions: list[Action] = Field(default_factory=list)
    delta_vs_current: dict[str, float] = Field(default_factory=dict)
    notes: list[str] = Field(default_factory=list)
    solution_ids: list[str] = Field(default_factory=list)


class AffordabilityComparison(BaseModel):
    model_config = ConfigDict(extra="forbid", allow_inf_nan=False)

    generated_at: datetime
    horizon_h: int
    preferences: AffordabilityPreferences
    scenarios: list[ScenarioResult]
    recommendation: str
    uncertainty: dict[str, Any]
    assumptions: list[str]
    purifier_never_affects_co2: bool = True


def _request_with_room(base: PlanRequest, room: Room) -> PlanRequest:
    return base.model_copy(update={"room": room})


def _metrics(plan: Plan) -> PlanMetrics:
    return plan.metrics


def _delta(current: PlanMetrics | None, other: PlanMetrics | None) -> dict[str, float]:
    if current is None or other is None:
        return {}
    return {
        "hours_co2_above_1000": round(other.hours_co2_above_1000 - current.hours_co2_above_1000, 4),
        "mean_pm25_occupied": round(other.mean_pm25_occupied - current.mean_pm25_occupied, 4),
        "min_temp_c": round(other.min_temp_c - current.min_temp_c, 4),
        "energy_kwh": round(other.energy_kwh - current.energy_kwh, 4),
        "cost": round(other.cost - current.cost, 4),
    }


def _run(base: PlanRequest, room: Room, settings: Settings) -> tuple[Plan | None, str | None]:
    try:
        outcome = plan_from_request(_request_with_room(base, room), settings)
        return outcome.plan, None
    except InfeasiblePlanError as exc:
        return None, str(exc)


def compare_scenarios(
    room: Room,
    forecast: Forecast,
    preferences: AffordabilityPreferences | None = None,
    *,
    settings: Settings | None = None,
    reference_time: datetime | None = None,
    recommendation: Literal["balanced", "cheapest", "cleanest"] | None = None,
    include_solutions: bool = True,
) -> AffordabilityComparison:
    """Compare current, no-purchase, affordable and conventional-purifier setups."""
    prefs = preferences or AffordabilityPreferences()
    # Scenario comparison defaults to a fast deterministic pass. The caller can
    # pass fuller Settings; the mode used is reported in ``uncertainty``.
    settings_used = settings or Settings(mc_samples=0, window_start_interval_minutes=60, max_full_candidates=64)
    if recommendation is not None:
        settings_used = settings_used.model_copy(update={"recommendation": recommendation})
    reference = reference_time or forecast.start_time

    base = PlanRequest(
        room=room,
        forecast=forecast,
        reference_time=reference,
        recommendation=settings_used.recommendation,
    )

    scenarios: list[ScenarioResult] = []
    current_plan, current_error = _run(base, room, settings_used)
    scenarios.append(
        ScenarioResult(
            key="current",
            label="Current setup",
            status="evaluated" if current_plan else "infeasible",
            equipment=["purifier"] if room.purifier is not None else [],
            metrics=_metrics(current_plan) if current_plan else None,
            actions=current_plan.actions if current_plan else [],
            notes=[
                "The room is evaluated exactly as configured.",
                *([current_error] if current_error else []),
            ],
        )
    )

    # MODE B — zero additional spending: remove the purifier without inventing one.
    room_without_purifier = room.model_copy(update={"purifier": None})
    no_purchase_plan, no_purchase_error = _run(base, room_without_purifier, settings_used)
    no_purchase_notes = [
        "No purifier is simulated. Only window, heater and other existing equipment are used.",
    ]
    if room.purifier is None:
        no_purchase_notes.append("Your room has no purifier, so this scenario matches the current physical setup.")
    if no_purchase_error:
        no_purchase_notes.append(no_purchase_error)
    scenarios.append(
        ScenarioResult(
            key="no_purchase",
            label="No additional spending",
            status="evaluated" if no_purchase_plan else "infeasible",
            equipment=[],
            additional_equipment_cost=0.0,
            currency=prefs.currency,
            cost_basis="free_to_user",
            evidence="model_estimate",
            metrics=_metrics(no_purchase_plan) if no_purchase_plan else None,
            actions=no_purchase_plan.actions if no_purchase_plan else [],
            delta_vs_current=_delta(
                _metrics(current_plan) if current_plan else None,
                _metrics(no_purchase_plan) if no_purchase_plan else None,
            ),
            notes=no_purchase_notes,
        )
    )

    # Affordable interventions: use the curated library; simulate only verified CADR.
    query = SolutionQuery(
        budget=prefs.budget,
        currency=prefs.currency,
        zero_spend=prefs.zero_spend,
        available_equipment=prefs.equipment_tags(room),
        room_type="bedroom",
    )
    library = rank_solutions(query) if include_solutions else None
    verified = (
        [r.solution for r in library.recommendations if r.solution.has_verified_cadr]
        if library is not None
        else []
    )
    affordable_notes: list[str] = []
    if library is None:
        affordable_notes.append("Solution library search was not requested.")
    elif not library.recommendations:
        affordable_notes.append(library.note)
    else:
        affordable_notes.append(
            "Approved low-cost options were found, but none publishes a verified CADR. "
            "AeroGuard therefore does not quantify a PM2.5 reduction for them."
        )
    if verified:
        # Only a verified CADR can be passed to the existing planner. This branch
        # is intentionally data-gated: no seed record currently qualifies.
        best = verified[0]
        room_with_alternative = room.model_copy(
            update={"purifier": PurifierSpec(cadr_m3h=best.cadr_m3h)}
        )
        alt_plan, alt_error = _run(base, room_with_alternative, settings_used)
        scenarios.append(
            ScenarioResult(
                key="affordable_intervention",
                label=f"Affordable intervention — {best.name}",
                status="evaluated" if alt_plan else "infeasible",
                equipment=list(best.required_equipment_tags),
                additional_equipment_cost=best.estimated_upfront_cost,
                currency=best.currency,
                cost_basis=best.cost_basis,
                evidence="verified_cadr",
                metrics=_metrics(alt_plan) if alt_plan else None,
                actions=alt_plan.actions if alt_plan else [],
                delta_vs_current=_delta(
                    _metrics(current_plan) if current_plan else None,
                    _metrics(alt_plan) if alt_plan else None,
                ),
                notes=[*affordable_notes, *([alt_error] if alt_error else [])],
                solution_ids=[best.id],
            )
        )
    else:
        scenarios.append(
            ScenarioResult(
                key="affordable_intervention",
                label="Affordable intervention",
                status="not_quantified",
                equipment=[],
                additional_equipment_cost=None,
                currency=prefs.currency,
                cost_basis=None,
                evidence="unverified_cadr",
                metrics=None,
                actions=[],
                notes=affordable_notes,
                solution_ids=[r.solution.id for r in (library.recommendations if library else [])],
            )
        )

    # Conventional purifier scenario: only when the room already provides a CADR.
    if room.purifier is not None:
        scenarios.append(
            ScenarioResult(
                key="conventional_purifier",
                label=f"Conventional purifier ({room.purifier.cadr_m3h:g} m3/h rated)",
                status="evaluated" if current_plan else "infeasible",
                equipment=["purifier"],
                additional_equipment_cost=None,
                currency=prefs.currency,
                cost_basis="existing_equipment",
                evidence="room_configuration",
                metrics=_metrics(current_plan) if current_plan else None,
                actions=current_plan.actions if current_plan else [],
                delta_vs_current={},
                notes=["This is the current setup; the plan may choose to run the purifier."],
            )
        )
    else:
        scenarios.append(
            ScenarioResult(
                key="conventional_purifier",
                label="Conventional purifier",
                status="not_available",
                equipment=[],
                additional_equipment_cost=None,
                currency=prefs.currency,
                cost_basis=None,
                evidence=None,
                notes=[
                    "No purifier CADR is configured for this room. AeroGuard will not invent one, so a conventional purifier is not simulated."
                ],
            )
        )

    evaluated = [s for s in scenarios if s.status == "evaluated"]
    zero = next((s for s in scenarios if s.key == "no_purchase"), None)
    if prefs.zero_spend:
        chosen = zero
        advice = "No-purchase plan selected because you chose not to spend on new equipment."
    else:
        chosen = evaluated[0] if evaluated else None
        advice = "Current setup is the reference. Compare the scenarios before choosing."
    if chosen is None or chosen.metrics is None:
        advice = "No feasible scenario could be produced with these inputs. Check the room and comfort-floor settings."

    assumptions = [
        "Operating cost is the planner's energy cost. Equipment cost is shown separately and is not added to the plan cost.",
        "No purchase is assumed unless you provide a budget and allow purchases.",
        "A purifier affects PM2.5 and energy, never CO2.",
        "Solutions without a verified CADR are not simulated; they are shown as options with disclosed uncertainty.",
    ]
    if prefs.budget is None and not prefs.zero_spend:
        assumptions.append("You did not state a budget, so budget fit was not evaluated.")

    return AffordabilityComparison(
        generated_at=reference,
        horizon_h=settings_used.horizon_hours,
        preferences=prefs,
        scenarios=scenarios,
        recommendation=advice,
        uncertainty={
            "mc_samples": settings_used.mc_samples,
            "seed": settings_used.seed,
            "mode": "deterministic" if settings_used.mc_samples == 0 else "monte_carlo",
            "window_start_interval_minutes": settings_used.window_start_interval_minutes,
            "note": (
                "Scenario comparison uses deterministic estimates by default for responsiveness. "
                "Pass mc_samples > 0 to propagate parameter uncertainty."
            ),
        },
        assumptions=assumptions,
    )


__all__ = ["AffordabilityComparison", "ScenarioResult", "compare_scenarios"]
