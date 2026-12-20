"""Search, filtering and ranking for affordable air-quality solutions.

Only ``approved`` records are ever returned to users. Ranking explains every
recommendation and never ranks by cost alone.
"""

from __future__ import annotations

from typing import Any, Iterable

from pydantic import BaseModel, ConfigDict, Field

from aeroguard.solutions.catalog import seed_solutions
from aeroguard.solutions.schema import AirQualitySolution, EvidenceLevel

EVIDENCE_SCORE: dict[EvidenceLevel, float] = {
    "research_supported": 1.0,
    "independently_tested": 0.85,
    "project_reported": 0.6,
    "unverified": 0.3,
}
EVIDENCE_LABEL: dict[EvidenceLevel, str] = {
    "research_supported": "supported by published research or government guidance",
    "independently_tested": "tested independently of the creators",
    "project_reported": "project-reported results, not independently established",
    "unverified": "unverified concept with limited evidence",
}
_DIFFICULTY_SCORE = {"easy": 1.0, "moderate": 0.6, "advanced": 0.3}

DEFAULT_WEIGHTS = {
    "evidence": 0.30,
    "affordability": 0.30,
    "ease": 0.15,
    "pollutant_fit": 0.15,
    "room_fit": 0.10,
}


class SolutionQuery(BaseModel):
    """Filters and preferences used to rank approved solutions."""

    model_config = ConfigDict(extra="forbid", allow_inf_nan=False)

    budget: float | None = Field(default=None, ge=0, le=10_000_000)
    currency: str = "INR"
    zero_spend: bool = False
    available_equipment: list[str] = Field(default_factory=list)
    room_type: str | None = None
    pollutant: str | None = None
    category: str | None = None
    search: str | None = None
    limit: int = Field(default=10, ge=1, le=50)


class RankedSolution(BaseModel):
    model_config = ConfigDict(extra="forbid", allow_inf_nan=False)

    solution: AirQualitySolution
    score: float = Field(ge=0, le=1)
    reasons: list[str]
    warnings: list[str]


class RecommendationResult(BaseModel):
    model_config = ConfigDict(extra="forbid", allow_inf_nan=False)

    query: SolutionQuery
    recommendations: list[RankedSolution]
    excluded_summary: dict[str, int]
    note: str


def _normalise_equipment(values: Iterable[str]) -> set[str]:
    return {v.strip().lower().replace(" ", "_").replace("-", "_") for v in values if v.strip()}


def _approved_only(records: Iterable[AirQualitySolution] | None) -> list[AirQualitySolution]:
    source = seed_solutions() if records is None else records
    return [r for r in source if r.review_status == "approved"]


def _cost_fits(record: AirQualitySolution, query: SolutionQuery) -> tuple[bool, list[str], list[str]]:
    """Return (fits, reasons, warnings) for cost and purchase rules."""
    reasons: list[str] = []
    warnings: list[str] = []
    if query.zero_spend:
        if record.requires_purchase:
            return False, [], ["Needs a purchase, so it is excluded from a no-spending plan."]
        reasons.append("No purchase needed")
    if record.estimated_upfront_cost is None:
        warnings.append("Cost is unknown for this record; check local prices before deciding.")
        return True, reasons, warnings
    if record.currency != query.currency.upper():
        warnings.append(
            f"Cost is listed in {record.currency}, not {query.currency.upper()}; it cannot be compared with the budget without a conversion rate."
        )
        return (not record.requires_purchase), reasons, warnings
    if record.cost_basis == "manufacturing_reported":
        warnings.append(
            "The listed amount is a reported manufacturing cost, not a retail purchase price for an ordinary buyer."
        )
    if query.budget is not None and record.requires_purchase and record.estimated_upfront_cost > query.budget:
        return False, [], [f"Estimated upfront cost exceeds the budget of {query.budget} {query.currency}."]
    if record.estimated_upfront_cost == 0:
        reasons.append("No upfront cost")
    elif query.budget is not None and record.requires_purchase:
        reasons.append("Fits the stated budget")
    return True, reasons, warnings


def _safety_clear(record: AirQualitySolution) -> bool:
    from aeroguard.solutions.ingestion import safety_flags

    return not safety_flags(record.model_dump())


def rank_solutions(
    query: SolutionQuery,
    records: Iterable[AirQualitySolution] | None = None,
    *,
    weights: dict[str, float] | None = None,
) -> RecommendationResult:
    """Rank approved, safe, compatible solutions and explain each result."""
    w = {**DEFAULT_WEIGHTS, **(weights or {})}
    total_w = sum(w.values()) or 1.0
    equipment = _normalise_equipment(query.available_equipment)
    excluded = {"not_approved": 0, "unsafe": 0, "cost_or_purchase": 0, "equipment": 0, "filter": 0}
    ranked: list[RankedSolution] = []

    for record in _approved_only(records):
        if not _safety_clear(record):
            excluded["unsafe"] += 1
            continue
        if query.category and record.category != query.category.strip().lower():
            excluded["filter"] += 1
            continue
        if query.pollutant and query.pollutant.strip().lower() not in record.pollutants_addressed:
            excluded["filter"] += 1
            continue
        if query.search:
            needle = query.search.strip().lower()
            haystack = " ".join(
                [record.name, record.description, record.category, record.mechanism, *record.required_equipment]
            ).lower()
            if needle not in haystack:
                excluded["filter"] += 1
                continue

        fits, reasons, warnings = _cost_fits(record, query)
        if not fits:
            # Distinguish a budget/purchase exclusion from the generic filter bucket.
            if query.zero_spend and record.requires_purchase:
                excluded["cost_or_purchase"] += 1
            elif query.budget is not None:
                excluded["cost_or_purchase"] += 1
            else:
                excluded["filter"] += 1
            continue

        missing = [tag for tag in record.required_equipment_tags if tag.strip().lower() not in equipment]
        if missing:
            excluded["equipment"] += 1
            continue
        if record.required_equipment_tags:
            reasons.append("Uses equipment you already have")

        # --- Component scores -------------------------------------------------
        evidence = EVIDENCE_SCORE[record.evidence_level]
        if record.estimated_upfront_cost == 0 or record.cost_basis == "free_to_user":
            affordability = 1.0
        elif record.estimated_upfront_cost is None or record.currency != query.currency.upper():
            affordability = 0.45
        elif query.budget and query.budget > 0 and record.requires_purchase:
            affordability = max(0.1, 1.0 - record.estimated_upfront_cost / query.budget)
        elif not record.requires_purchase:
            affordability = 0.9
        else:
            affordability = 0.6
        ease = _DIFFICULTY_SCORE[record.difficulty]
        if query.pollutant and query.pollutant.strip().lower() in record.pollutants_addressed:
            pollutant_fit = 1.0
            reasons.append(f"Addresses {query.pollutant.strip().lower()}")
        else:
            pollutant_fit = 0.5
        room_fit = 1.0
        if query.room_type:
            rtype = query.room_type.strip().lower()
            rooms = {r.lower() for r in record.applicable_room_types}
            if rtype in rooms:
                reasons.append(f"Suits a {rtype}")
            else:
                room_fit = 0.5
                warnings.append(f"Room type '{rtype}' is not listed for this solution.")

        score = (
            w["evidence"] * evidence
            + w["affordability"] * affordability
            + w["ease"] * ease
            + w["pollutant_fit"] * pollutant_fit
            + w["room_fit"] * room_fit
        ) / total_w
        reasons.append(f"Evidence: {EVIDENCE_LABEL[record.evidence_level]}")
        if record.estimated_upfront_cost is not None and record.currency == query.currency.upper():
            if record.cost_basis == "free_to_user" or record.estimated_upfront_cost == 0:
                reasons.append("Upfront cost: zero")
            else:
                reasons.append(
                    f"Reported upfront amount: {record.estimated_upfront_cost:g} {record.currency} ({record.cost_basis.replace('_', ' ')})"
                )
        if record.limitations:
            warnings.append(record.limitations[0])
        ranked.append(RankedSolution(solution=record, score=round(score, 4), reasons=reasons, warnings=warnings))

    ranked.sort(key=lambda r: (-r.score, r.solution.estimated_upfront_cost is None, r.solution.id))
    if not ranked:
        note = "No approved solution matches these constraints. AeroGuard does not invent an alternative."
    else:
        note = (
            "Only approved records from the curated library are shown. "
            "Scores combine evidence quality, affordability, ease, pollutant fit and room fit; cost alone is not used."
        )
    return RecommendationResult(
        query=query,
        recommendations=ranked[: query.limit],
        excluded_summary=excluded,
        note=note,
    )


def list_solutions(
    records: Iterable[AirQualitySolution] | None = None,
    *,
    search: str | None = None,
    category: str | None = None,
    max_cost: float | None = None,
    currency: str = "INR",
    zero_spend: bool = False,
    equipment: Iterable[str] | None = None,
) -> list[AirQualitySolution]:
    """List approved solutions for browsing, with simple optional filters."""
    result = rank_solutions(
        SolutionQuery(
            budget=max_cost,
            currency=currency,
            zero_spend=zero_spend,
            available_equipment=list(equipment or []),
            category=category,
            search=search,
            limit=50,
        ),
        records,
    )
    return [item.solution for item in result.recommendations]


def get_solution(solution_id: str, records: Iterable[AirQualitySolution] | None = None) -> AirQualitySolution | None:
    """Return an approved solution by id, or ``None``."""
    for record in _approved_only(records):
        if record.id == solution_id:
            return record
    return None


def solutions_summary(records: Iterable[AirQualitySolution] | None = None) -> dict[str, Any]:
    approved = _approved_only(records)
    return {
        "approved_count": len(approved),
        "categories": sorted({r.category for r in approved}),
        "evidence_levels": sorted({r.evidence_level for r in approved}),
    }
