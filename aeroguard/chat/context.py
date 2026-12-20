"""Personalised context assembly for the AeroGuard assistant.

The builder only copies values that are actually available. Anything absent is
recorded in ``provenance.missing``. Model output is labelled as an estimate, and
stale forecasts are labelled as stale. Nothing is inferred to make an answer
look more personal than the data allows.
"""

from __future__ import annotations

from datetime import datetime, timezone
from typing import Any, Literal

from pydantic import BaseModel, ConfigDict, Field

from aeroguard.affordability.preferences import AffordabilityPreferences
from aeroguard.affordability.scenarios import AffordabilityComparison
from aeroguard.schemas.forecast import Forecast
from aeroguard.schemas.plan import Action, Plan, PlanMetrics
from aeroguard.schemas.room import Room
from aeroguard.solutions.ranking import SolutionQuery, rank_solutions

DISCLAIMER = (
    "AeroGuard gives model estimates based on the supplied room and forecast. "
    "It does not use indoor sensors, does not make medical diagnoses and does not guarantee health outcomes."
)


class Provenance(BaseModel):
    model_config = ConfigDict(extra="forbid", allow_inf_nan=False)

    user_provided: list[str] = Field(default_factory=list)
    model_estimates: list[str] = Field(default_factory=list)
    derived: list[str] = Field(default_factory=list)
    missing: list[str] = Field(default_factory=list)
    stale: list[str] = Field(default_factory=list)


class RoomChatContext(BaseModel):
    model_config = ConfigDict(extra="forbid", allow_inf_nan=False)

    id: str
    volume_m3: float
    occupants: int
    window_type: str
    window_area_m2: float
    insulation: str
    heater_type: str
    heater_power_w: float
    heater_setpoint_c: float
    purifier_cadr_m3h: float | None = None
    comfort_floor_c: float
    wake_time: str
    tariff_per_kwh: float
    location_lat: float
    location_lon: float


class EnvironmentChatContext(BaseModel):
    model_config = ConfigDict(extra="forbid", allow_inf_nan=False)

    start: datetime
    end: datetime
    generated_at: datetime | None = None
    age_minutes: float | None = None
    source: str
    resolution_hours: float | None = None
    station_distance_km: float | None = None
    stale: bool = False
    stale_reasons: list[str] = Field(default_factory=list)
    outdoor_temp_c: float | None = None
    outdoor_pm25_ugm3: float | None = None
    outdoor_co2_ppm: float | None = None
    missing_values: list[str] = Field(default_factory=list)


class ActionBrief(BaseModel):
    model_config = ConfigDict(extra="forbid", allow_inf_nan=False)

    type: Literal["window", "purifier", "heater"]
    start: datetime
    end: datetime
    level: str | float


class AlternativeBrief(BaseModel):
    model_config = ConfigDict(extra="forbid", allow_inf_nan=False)

    key: str
    metrics: PlanMetrics


class PlanChatContext(BaseModel):
    model_config = ConfigDict(extra="forbid", allow_inf_nan=False)

    available: bool = False
    generated_at: datetime | None = None
    horizon_h: int | None = None
    confidence_level: Literal["high", "medium", "low"] | None = None
    confidence_reasons: list[str] = Field(default_factory=list)
    metrics: PlanMetrics | None = None
    do_nothing_metrics: PlanMetrics | None = None
    actions: list[ActionBrief] = Field(default_factory=list)
    alternatives: list[AlternativeBrief] = Field(default_factory=list)
    has_purifier_action: bool = False


class ScenarioBrief(BaseModel):
    model_config = ConfigDict(extra="forbid", allow_inf_nan=False)

    key: str
    label: str
    status: str
    metrics: PlanMetrics | None = None
    delta_vs_current: dict[str, float] = Field(default_factory=dict)
    additional_equipment_cost: float | None = None
    currency: str = "INR"
    cost_basis: str | None = None
    notes: list[str] = Field(default_factory=list)


class AffordabilityChatContext(BaseModel):
    model_config = ConfigDict(extra="forbid", allow_inf_nan=False)

    preferences_provided: bool = False
    planning_mode: str | None = None
    zero_spend: bool | None = None
    budget: float | None = None
    currency: str = "INR"
    owns_purifier: bool | None = None
    equipment_tags: list[str] = Field(default_factory=list)
    unknown_answers: list[str] = Field(default_factory=list)
    scenarios: list[ScenarioBrief] = Field(default_factory=list)


class SolutionBrief(BaseModel):
    model_config = ConfigDict(extra="forbid", allow_inf_nan=False)

    id: str
    name: str
    category: str
    description: str
    estimated_upfront_cost: float | None = None
    currency: str
    cost_basis: str
    cost_note: str | None = None
    requires_purchase: bool
    difficulty: str
    evidence_level: str
    review_status: str
    pollutants_addressed: list[str]
    limitations: list[str]
    safety_considerations: list[str]
    source_name: str
    source_url: str
    score: float
    reasons: list[str]
    warnings: list[str]


class SolutionsChatContext(BaseModel):
    model_config = ConfigDict(extra="forbid", allow_inf_nan=False)

    available: bool = False
    note: str = ""
    recommendations: list[SolutionBrief] = Field(default_factory=list)


class ChatContext(BaseModel):
    """Validated context passed to the assistant."""

    model_config = ConfigDict(extra="forbid", allow_inf_nan=False)

    built_at: datetime
    room: RoomChatContext | None = None
    environment: EnvironmentChatContext | None = None
    plan: PlanChatContext = Field(default_factory=PlanChatContext)
    affordability: AffordabilityChatContext = Field(default_factory=AffordabilityChatContext)
    solutions: SolutionsChatContext = Field(default_factory=SolutionsChatContext)
    provenance: Provenance = Field(default_factory=Provenance)
    demo_weather: bool = False
    disclaimer: str = DISCLAIMER

    def context_summary(self) -> dict[str, Any]:
        """Small, non-sensitive summary for UI labels."""
        return {
            "has_room": self.room is not None,
            "has_forecast": self.environment is not None,
            "has_plan": self.plan.available,
            "confidence": self.plan.confidence_level,
            "stale": bool(self.environment.stale) if self.environment else False,
            "affordability_known": self.affordability.preferences_provided,
            "solutions_available": len(self.solutions.recommendations),
            "demo_weather": self.demo_weather,
        }


def _interp(
    values: list[float | None] | None,
    timestamps: list[datetime],
    now: datetime,
) -> tuple[float | None, bool]:
    """Linear interpolation at *now*; returns (value, outside_coverage)."""
    if not values or not timestamps:
        return None, False
    if now < timestamps[0] or now > timestamps[-1]:
        # Use the nearest endpoint but flag that now is outside coverage.
        candidates = [v for v in values if v is not None]
        return (float(candidates[0]) if now < timestamps[0] and candidates else (float(candidates[-1]) if candidates else None)), True
    for i in range(len(timestamps) - 1):
        a, b = timestamps[i], timestamps[i + 1]
        if a <= now <= b:
            va, vb = values[i], values[i + 1]
            if va is None and vb is None:
                return None, False
            if va is None:
                return float(vb), False  # type: ignore[arg-type]
            if vb is None:
                return float(va), False
            span = (b - a).total_seconds()
            if span <= 0:
                return float(va), False
            frac = (now - a).total_seconds() / span
            return float(va) + (float(vb) - float(va)) * frac, False
    return values[-1], False  # type: ignore[return-value]


def _room_context(room: Room) -> RoomChatContext:
    return RoomChatContext(
        id=room.id,
        volume_m3=room.volume_m3,
        occupants=room.occupants,
        window_type=room.window.type,
        window_area_m2=room.window.area_m2,
        insulation=room.envelope.insulation,
        heater_type=room.heater.type,
        heater_power_w=room.heater.power_w,
        heater_setpoint_c=room.heater.setpoint_c,
        purifier_cadr_m3h=room.purifier.cadr_m3h if room.purifier else None,
        comfort_floor_c=room.comfort_floor_c,
        wake_time=room.wake_time,
        tariff_per_kwh=room.tariff_per_kwh,
        location_lat=room.location.lat,
        location_lon=room.location.lon,
    )


def _environment_context(
    forecast: Forecast,
    now: datetime,
    *,
    stale_flag: bool,
    stale_after_minutes: float,
) -> EnvironmentChatContext:
    timestamps = forecast.resolved_timestamps
    stale_reasons: list[str] = []
    age_minutes: float | None = None
    generated_at = forecast.metadata.generated_at
    if generated_at is not None:
        age_minutes = max(0.0, (now - generated_at).total_seconds() / 60.0)
        if age_minutes > stale_after_minutes:
            stale_reasons.append(
                f"Forecast was generated {age_minutes:.0f} minutes ago (threshold {stale_after_minutes:.0f} minutes)."
            )
    outside = False
    temp, outside_temp = _interp(forecast.outdoor_temp_c, timestamps, now)
    pm, outside_pm = _interp(forecast.outdoor_pm25_ugm3, timestamps, now)
    co2, outside_co2 = _interp(forecast.outdoor_co2_ppm, timestamps, now)
    outside = outside_temp or outside_pm or outside_co2
    if outside:
        stale_reasons.append("Current time is outside the forecast coverage window; nearest values are shown.")
    if stale_flag:
        stale_reasons.append("The client marked this forecast as stale.")
    missing_values: list[str] = []
    if temp is None:
        missing_values.append("outdoor temperature")
    if pm is None:
        missing_values.append("outdoor PM2.5")
    if co2 is None:
        missing_values.append("outdoor CO2")
    return EnvironmentChatContext(
        start=forecast.start_time,
        end=forecast.end_time,
        generated_at=generated_at,
        age_minutes=round(age_minutes, 1) if age_minutes is not None else None,
        source=forecast.metadata.source,
        resolution_hours=forecast.metadata.resolution_hours,
        station_distance_km=forecast.metadata.station_distance_km,
        stale=bool(stale_reasons),
        stale_reasons=stale_reasons,
        outdoor_temp_c=round(temp, 3) if temp is not None else None,
        outdoor_pm25_ugm3=round(pm, 3) if pm is not None else None,
        outdoor_co2_ppm=round(co2, 3) if co2 is not None else None,
        missing_values=missing_values,
    )


def _plan_context(plan: Plan | None) -> PlanChatContext:
    if plan is None:
        return PlanChatContext(available=False)
    return PlanChatContext(
        available=True,
        generated_at=plan.generated_at,
        horizon_h=plan.horizon_h,
        confidence_level=plan.confidence.level,
        confidence_reasons=list(plan.confidence.reasons),
        metrics=plan.metrics,
        do_nothing_metrics=plan.do_nothing.metrics,
        actions=[
            ActionBrief(type=a.type, start=a.start, end=a.end, level=a.level) for a in plan.actions[:12]
        ],
        alternatives=[AlternativeBrief(key=a.key, metrics=a.metrics) for a in plan.alternatives],
        has_purifier_action=any(a.type == "purifier" for a in plan.actions),
    )


def _solution_context(
    room: Room | None,
    preferences: AffordabilityPreferences | None,
    *,
    query: SolutionQuery | None = None,
) -> SolutionsChatContext:
    prefs = preferences
    q = query or SolutionQuery(
        budget=prefs.budget if prefs else None,
        currency=prefs.currency if prefs else "INR",
        zero_spend=prefs.zero_spend if prefs else False,
        available_equipment=prefs.equipment_tags(room) if prefs else (["window"] if room else []),
        room_type="bedroom",
        limit=4,
    )
    result = rank_solutions(q)
    briefs = [
        SolutionBrief(
            id=item.solution.id,
            name=item.solution.name,
            category=item.solution.category,
            description=item.solution.description,
            estimated_upfront_cost=item.solution.estimated_upfront_cost,
            currency=item.solution.currency,
            cost_basis=item.solution.cost_basis,
            cost_note=item.solution.cost_note,
            requires_purchase=item.solution.requires_purchase,
            difficulty=item.solution.difficulty,
            evidence_level=item.solution.evidence_level,
            review_status=item.solution.review_status,
            pollutants_addressed=list(item.solution.pollutants_addressed),
            limitations=list(item.solution.limitations),
            safety_considerations=list(item.solution.safety_considerations),
            source_name=item.solution.source_name,
            source_url=item.solution.source_url,
            score=item.score,
            reasons=list(item.reasons),
            warnings=list(item.warnings),
        )
        for item in result.recommendations
    ]
    return SolutionsChatContext(available=True, note=result.note, recommendations=briefs)


def build_chat_context(
    *,
    room: Room | None = None,
    forecast: Forecast | None = None,
    plan: Plan | None = None,
    preferences: AffordabilityPreferences | None = None,
    comparison: AffordabilityComparison | None = None,
    now: datetime | None = None,
    stale: bool = False,
    demo_weather: bool = False,
    include_solutions: bool = True,
    stale_after_minutes: float = 90.0,
    solutions_query: SolutionQuery | None = None,
) -> ChatContext:
    """Assemble context from available data, tracking what is missing."""
    built_at = now or datetime.now(timezone.utc)
    provenance = Provenance()
    room_ctx: RoomChatContext | None = None
    env_ctx: EnvironmentChatContext | None = None
    affordability_ctx = AffordabilityChatContext()
    solutions_ctx = SolutionsChatContext()

    if room is not None:
        room_ctx = _room_context(room)
        provenance.user_provided.append("room profile")
    else:
        provenance.missing.append("room profile")

    if forecast is not None:
        env_ctx = _environment_context(
            forecast,
            built_at,
            stale_flag=stale,
            stale_after_minutes=stale_after_minutes,
        )
        provenance.user_provided.append("outdoor forecast")
        if env_ctx.stale:
            provenance.stale.extend(env_ctx.stale_reasons)
        if env_ctx.missing_values:
            provenance.missing.extend(env_ctx.missing_values)
    else:
        provenance.missing.append("outdoor forecast")

    plan_ctx = _plan_context(plan)
    if plan is not None:
        provenance.model_estimates.append("latest 24-hour plan and prediction bands")
    else:
        provenance.missing.append("latest plan")

    if preferences is not None:
        affordability_ctx = AffordabilityChatContext(
            preferences_provided=True,
            planning_mode=preferences.effective_mode,
            zero_spend=preferences.zero_spend,
            budget=preferences.budget,
            currency=preferences.currency,
            owns_purifier=preferences.owns_purifier,
            equipment_tags=preferences.equipment_tags(room),
            unknown_answers=preferences.unknown_answers(),
        )
        provenance.user_provided.append("affordability preferences")
    else:
        provenance.missing.append("affordability preferences")

    if comparison is not None:
        affordability_ctx = affordability_ctx.model_copy(
            update={
                "scenarios": [
                    ScenarioBrief(
                        key=s.key,
                        label=s.label,
                        status=s.status,
                        metrics=s.metrics,
                        delta_vs_current=s.delta_vs_current,
                        additional_equipment_cost=s.additional_equipment_cost,
                        currency=s.currency,
                        cost_basis=s.cost_basis,
                        notes=list(s.notes),
                    )
                    for s in comparison.scenarios
                ]
            }
        )

    if include_solutions:
        solutions_ctx = _solution_context(room, preferences, query=solutions_query)
        if solutions_ctx.recommendations:
            provenance.derived.append("ranked approved solutions from the curated library")
        else:
            provenance.missing.append("no approved solution matches the current filters")

    return ChatContext(
        built_at=built_at,
        room=room_ctx,
        environment=env_ctx,
        plan=plan_ctx,
        affordability=affordability_ctx,
        solutions=solutions_ctx,
        provenance=provenance,
        demo_weather=demo_weather,
    )
