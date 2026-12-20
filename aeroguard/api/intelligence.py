"""API surface for the personalisation, affordability and solutions features.

Routes are additive. Existing /plan, /simulate, /validate, /health and
/parse-validation behaviour is unchanged; this dispatcher returns ``None`` for
any path it does not own.

Preferred routes
----------------
POST /chat
POST /chat/context
GET  /solutions
GET  /solutions/recommended
GET  /solutions/{id}
GET  /preferences
PUT  /preferences
POST /simulate/affordability

All routes are stateless. The caller supplies the authenticated user's room,
forecast and plan; the engine never reads another user's data. Preferences are
validated but stored by the client (the mobile app persists them locally), so a
new database table is not introduced.
"""

from __future__ import annotations

from datetime import datetime
from typing import Any, Literal
from urllib.parse import parse_qs

from pydantic import BaseModel, ConfigDict, Field, field_validator

from aeroguard.affordability.preferences import AffordabilityPreferences
from aeroguard.affordability.scenarios import compare_scenarios
from aeroguard.api.serialisation import error_body, jsonable
from aeroguard.chat.engine import (
    ChatRequest,
    ContextRequest,
    answer_chat,
    build_context_response,
)
from aeroguard.config import Settings
from aeroguard.schemas.forecast import Forecast, ensure_utc
from aeroguard.schemas.room import Room
from aeroguard.solutions.catalog import seed_solutions
from aeroguard.solutions.ingestion import safety_flags
from aeroguard.solutions.ranking import SolutionQuery, get_solution, rank_solutions

_ALLOWED_PREFIXES = ("prod", "dev", "v1", "api", "stage")


def _split(path: str) -> tuple[list[str], dict[str, list[str]]]:
    raw, _, query = path.partition("?")
    parts = [p for p in raw.strip("/").lower().split("/") if p]
    if parts and parts[0] in _ALLOWED_PREFIXES:
        parts = parts[1:]
    return parts, parse_qs(query)


def _float(value: str | None) -> float | None:
    if value is None or value == "":
        return None
    try:
        return float(value)
    except ValueError as exc:
        raise ValueError(f"expected a number, got {value!r}") from exc


def _bool(value: str | None) -> bool:
    return str(value).strip().lower() in ("1", "true", "yes", "on")


def _csv(value: str | None) -> list[str]:
    return [v.strip() for v in (value or "").split(",") if v.strip()]


class AffordabilitySimulationRequest(BaseModel):
    """Request for the affordability scenario comparison."""

    model_config = ConfigDict(extra="forbid", allow_inf_nan=False)

    room: Room
    forecast: Forecast
    preferences: AffordabilityPreferences | None = None
    reference_time: datetime | None = None
    recommendation: Literal["balanced", "cheapest", "cleanest"] | None = None
    mc_samples: int = Field(default=0, ge=0, le=200)
    seed: int | None = Field(default=None, ge=0, le=2**32 - 1)
    timestep_minutes: Literal[5, 15] = 15
    include_solutions: bool = True

    @field_validator("reference_time")
    @classmethod
    def _utc(cls, value: datetime | None) -> datetime | None:
        return ensure_utc(value) if value is not None else None


def _browse_solutions(params: dict[str, list[str]]) -> dict[str, Any]:
    search = (params.get("q") or params.get("search") or [None])[0]
    category = (params.get("category") or [None])[0]
    currency = (params.get("currency") or ["INR"])[0].upper()
    budget = _float((params.get("budget") or params.get("max_cost") or [None])[0])
    zero_spend = _bool((params.get("zero_spend") or ["false"])[0])
    equipment = _csv((params.get("equipment") or [None])[0])
    records = seed_solutions()
    results = []
    for record in records:
        if record.review_status != "approved" or safety_flags(record):
            continue
        if category and record.category != category.strip().lower():
            continue
        if search:
            haystack = " ".join(
                [record.name, record.description, record.category, record.mechanism, *record.required_equipment]
            ).lower()
            if search.strip().lower() not in haystack:
                continue
        if zero_spend and record.requires_purchase:
            continue
        if budget is not None and record.requires_purchase:
            if record.estimated_upfront_cost is None or record.currency != currency:
                continue
            if record.estimated_upfront_cost > budget:
                continue
        if equipment:
            needed = {t.lower() for t in record.required_equipment_tags}
            if not needed.issubset({e.lower() for e in equipment}):
                continue
        results.append(record.public_dict())
    return {
        "solutions": results,
        "count": len(results),
        "filters": {
            "q": search,
            "category": category,
            "budget": budget,
            "currency": currency,
            "zero_spend": zero_spend,
            "equipment": equipment,
        },
    }


def dispatch_intelligence(
    method: str,
    path: str,
    payload: Any,
    *,
    settings: Settings | None = None,
) -> tuple[int, Any, dict[str, str]] | None:
    parts, params = _split(path)
    if not parts:
        return None
    head = parts[0]

    # ---------------- Chat ----------------
    if head == "chat":
        if method != "POST":
            return 405, error_body("method_not_allowed", f"Method {method} is not allowed for /chat."), {}
        if not isinstance(payload, dict):
            raise ValueError("request body must be a JSON object")
        if len(parts) == 2 and parts[1] == "context":
            request = ContextRequest.model_validate(payload)
            context, duration_ms = build_context_response(request)
            return 200, {**jsonable(context), "meta": {"duration_ms": duration_ms}}, {}
        if len(parts) != 1:
            return 404, error_body("not_found", f"Unknown chat route: {'/'.join(parts)}"), {}
        request = ChatRequest.model_validate(payload)
        response = answer_chat(request)
        body = jsonable(response)
        return 200, body, {
            "x-aeroguard-duration-ms": str(response.meta.get("duration_ms", "")),
            "x-aeroguard-answer-source": response.source,
        }

    # ---------------- Solutions ----------------
    if head == "solutions":
        if method != "GET":
            return 405, error_body("method_not_allowed", f"Method {method} is not allowed for /solutions."), {}
        if len(parts) == 1:
            return 200, _browse_solutions(params), {}
        if len(parts) == 2 and parts[1] == "recommended":
            query = {
                "budget": _float((params.get("budget") or [None])[0]),
                "currency": (params.get("currency") or ["INR"])[0].upper(),
                "zero_spend": _bool((params.get("zero_spend") or ["false"])[0]),
                "available_equipment": _csv((params.get("equipment") or [None])[0]),
                "room_type": (params.get("room_type") or [None])[0],
                "pollutant": (params.get("pollutant") or [None])[0],
                "category": (params.get("category") or [None])[0],
                "search": (params.get("q") or [None])[0],
                "limit": int(_float((params.get("limit") or ["10"])[0]) or 10),
            }
            result = rank_solutions(SolutionQuery(**query))
            return 200, jsonable(result), {}
        if len(parts) == 2:
            record = get_solution(parts[1])
            if record is None:
                return 404, error_body("solution_not_found", "No approved solution has that id."), {}
            return 200, record.public_dict(), {}
        return 404, error_body("not_found", "Unknown solutions route."), {}

    # ---------------- Preferences (validated, client-stored) ----------------
    if head == "preferences":
        if method in ("GET", "POST", "PUT"):
            if method == "GET" or not isinstance(payload, dict) or not payload:
                return (
                    200,
                    {
                        **jsonable(AffordabilityPreferences()),
                        "stored": False,
                        "note": "AeroGuard is stateless. The mobile app stores these preferences on the device.",
                    },
                    {},
                )
            prefs = AffordabilityPreferences.model_validate(payload)
            return (
                200,
                {
                    **jsonable(prefs),
                    "stored": False,
                    "note": "Preferences validated. The mobile app persists them on the device; the engine keeps no user record.",
                },
                {},
            )
        return 405, error_body("method_not_allowed", f"Method {method} is not allowed for /preferences."), {}

    # ---------------- Affordability simulation ----------------
    if head == "simulate" and len(parts) == 2 and parts[1] == "affordability":
        if method != "POST":
            return 405, error_body("method_not_allowed", "Use POST for /simulate/affordability."), {}
        if not isinstance(payload, dict):
            raise ValueError("request body must be a JSON object")
        request = AffordabilitySimulationRequest.model_validate(payload)
        base = settings or Settings()
        configured = base.model_copy(
            update={
                "mc_samples": request.mc_samples,
                "timestep_minutes": request.timestep_minutes,
                "window_start_interval_minutes": 60,
                "max_full_candidates": min(base.max_full_candidates, 64),
                **({"seed": request.seed} if request.seed is not None else {}),
            }
        )
        comparison = compare_scenarios(
            request.room,
            request.forecast,
            request.preferences,
            settings=configured,
            reference_time=request.reference_time,
            recommendation=request.recommendation,
            include_solutions=request.include_solutions,
        )
        return 200, jsonable(comparison), {}

    return None


__all__ = ["AffordabilitySimulationRequest", "dispatch_intelligence"]
