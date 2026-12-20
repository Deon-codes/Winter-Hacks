"""Chat request/response pipeline.

Flow: validated request -> context assembly -> optional provider -> numeric
claim validation -> grounded fallback -> response. Local operation needs no AWS
credentials.
"""

from __future__ import annotations

import time
from datetime import datetime, timezone
from typing import Any, Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator

from aeroguard.affordability.preferences import AffordabilityPreferences
from aeroguard.affordability.scenarios import compare_scenarios
from aeroguard.chat.context import ChatContext, build_chat_context
from aeroguard.chat.providers import (
    SYSTEM_PROMPT,
    LLMProvider,
    ProviderUnavailable,
    resolve_provider,
)
from aeroguard.chat.responder import (
    ChatAnswer,
    Reference,
    allowed_numbers,
    references_from_context,
    respond,
    validate_numeric_claims,
)
from aeroguard.config import Settings
from aeroguard.schemas.forecast import Forecast, ensure_utc
from aeroguard.schemas.plan import Plan
from aeroguard.schemas.room import Room
from aeroguard.solutions.ranking import SolutionQuery

Source = Literal["deterministic_contextual", "llm_provider"]


class ChatTurn(BaseModel):
    model_config = ConfigDict(extra="forbid", allow_inf_nan=False)

    role: Literal["user", "assistant"]
    content: str = Field(min_length=1, max_length=2000)


class ChatRequest(BaseModel):
    """Stateless chat request. The client supplies the authenticated user's data."""

    model_config = ConfigDict(extra="forbid", allow_inf_nan=False)

    message: str = Field(min_length=1, max_length=1000)
    room: Room | None = None
    forecast: Forecast | None = None
    plan: Plan | None = None
    preferences: AffordabilityPreferences | None = None
    history: list[ChatTurn] = Field(default_factory=list, max_length=12)
    previous_topic: str | None = Field(default=None, max_length=40)
    reference_time: datetime | None = None
    demo_weather: bool = False
    stale: bool = False
    include_solutions: bool = True
    mc_samples: int | None = Field(default=None, ge=0, le=200)

    @field_validator("reference_time")
    @classmethod
    def _utc(cls, value: datetime | None) -> datetime | None:
        return ensure_utc(value) if value is not None else None


class ContextRequest(BaseModel):
    model_config = ConfigDict(extra="forbid", allow_inf_nan=False)

    room: Room | None = None
    forecast: Forecast | None = None
    plan: Plan | None = None
    preferences: AffordabilityPreferences | None = None
    reference_time: datetime | None = None
    demo_weather: bool = False
    stale: bool = False
    include_solutions: bool = True

    @field_validator("reference_time")
    @classmethod
    def _utc(cls, value: datetime | None) -> datetime | None:
        return ensure_utc(value) if value is not None else None


class ChatResponse(BaseModel):
    model_config = ConfigDict(extra="forbid", allow_inf_nan=False)

    answer: str
    topic: str
    source: Source
    provider: str | None = None
    fallback_reason: str | None = None
    references: list[Reference] = Field(default_factory=list)
    disclaimer: str
    suggested_questions: list[str] = Field(default_factory=list)
    context_summary: dict[str, Any] = Field(default_factory=dict)
    context: ChatContext
    meta: dict[str, Any] = Field(default_factory=dict)


_AFFORDABILITY = (
    "afford",
    "without buying",
    "no purchase",
    "budget",
    "cheap",
    "free",
    "alternative",
    "low-cost",
    "low cost",
    "diy",
    "vayu",
    "corsi",
    "solution",
)


def _needs_comparison(message: str) -> bool:
    q = message.lower()
    return any(term in q for term in _AFFORDABILITY) and any(
        term in q for term in ("purif", "filter", "buy", "purchase", "spend", "budget", "free", "cheap", "alternative", "solution")
    )


def _build_context(
    *,
    room: Room | None,
    forecast: Forecast | None,
    plan: Plan | None,
    preferences: AffordabilityPreferences | None,
    now: datetime,
    stale: bool,
    demo_weather: bool,
    include_solutions: bool,
    mc_samples: int | None,
    comparison_needed: bool,
) -> ChatContext:
    comparison = None
    if comparison_needed and room is not None and forecast is not None and preferences is not None:
        settings = Settings(
            mc_samples=0 if mc_samples is None else mc_samples,
            window_start_interval_minutes=60,
            max_full_candidates=64,
        )
        comparison = compare_scenarios(
            room,
            forecast,
            preferences,
            settings=settings,
            reference_time=now,
        )
    return build_chat_context(
        room=room,
        forecast=forecast,
        plan=plan,
        preferences=preferences,
        comparison=comparison,
        now=now,
        stale=stale,
        demo_weather=demo_weather,
        include_solutions=include_solutions,
    )


def answer_chat(request: ChatRequest, *, provider: LLMProvider | None = None) -> ChatResponse:
    """Answer a chat request. Never returns an unvalidated live-model answer."""
    started = time.perf_counter()
    now = request.reference_time or datetime.now(timezone.utc)
    context = _build_context(
        room=request.room,
        forecast=request.forecast,
        plan=request.plan,
        preferences=request.preferences,
        now=now,
        stale=request.stale,
        demo_weather=request.demo_weather,
        include_solutions=request.include_solutions,
        mc_samples=request.mc_samples,
        comparison_needed=_needs_comparison(request.message),
    )
    fallback: ChatAnswer = respond(
        request.message,
        context,
        previous=request.previous_topic,  # type: ignore[arg-type]
        now=now,
    )
    references = references_from_context(context)
    chosen = fallback
    source: Source = "deterministic_contextual"
    provider_name: str | None = None
    fallback_reason: str | None = None

    active = provider if provider is not None else resolve_provider()
    if active is not None:
        history = [turn.model_dump() for turn in request.history]
        try:
            context_json = context.model_dump_json()
            text = active.generate(
                system=SYSTEM_PROMPT,
                context_json=context_json,
                history=history,
                question=request.message,
            )
            invalid = validate_numeric_claims(text, context)
            if invalid:
                fallback_reason = (
                    "The language model returned numbers that are not in the validated context; "
                    "the grounded answer is shown instead."
                )
            else:
                chosen = ChatAnswer(
                    text=text,
                    topic=fallback.topic,
                    suggested_questions=fallback.suggested_questions,
                )
                source = "llm_provider"
                provider_name = active.name
        except ProviderUnavailable as exc:
            fallback_reason = f"The language-model provider is unavailable ({exc}); the grounded answer is shown instead."
        except Exception as exc:  # noqa: BLE001 - provider isolation
            fallback_reason = (
                f"The language-model provider failed ({type(exc).__name__}); the grounded answer is shown instead."
            )

    duration_ms = (time.perf_counter() - started) * 1000.0
    return ChatResponse(
        answer=chosen.text,
        topic=chosen.topic,
        source=source,
        provider=provider_name,
        fallback_reason=fallback_reason,
        references=references,
        disclaimer=context.disclaimer,
        suggested_questions=chosen.suggested_questions,
        context_summary=context.context_summary(),
        context=context,
        meta={
            "duration_ms": round(duration_ms, 2),
            "llm_configured": active is not None,
            "allowed_number_tokens": len(allowed_numbers(context)),
        },
    )


def build_context_response(request: ContextRequest) -> tuple[ChatContext, float]:
    """Return the assembled context and build time (for the /chat/context route)."""
    started = time.perf_counter()
    now = request.reference_time or datetime.now(timezone.utc)
    context = _build_context(
        room=request.room,
        forecast=request.forecast,
        plan=request.plan,
        preferences=request.preferences,
        now=now,
        stale=request.stale,
        demo_weather=request.demo_weather,
        include_solutions=request.include_solutions,
        mc_samples=None,
        comparison_needed=False,
    )
    return context, round((time.perf_counter() - started) * 1000.0, 2)


def solutions_query_from_preferences(
    preferences: AffordabilityPreferences | None,
    room: Room | None,
    *,
    category: str | None = None,
    search: str | None = None,
    limit: int = 10,
) -> SolutionQuery:
    return SolutionQuery(
        budget=preferences.budget if preferences else None,
        currency=preferences.currency if preferences else "INR",
        zero_spend=preferences.zero_spend if preferences else False,
        available_equipment=preferences.equipment_tags(room) if preferences else (["window"] if room else []),
        room_type="bedroom",
        category=category,
        search=search,
        limit=limit,
    )


__all__ = [
    "ChatRequest",
    "ChatResponse",
    "ChatTurn",
    "ContextRequest",
    "answer_chat",
    "build_context_response",
    "solutions_query_from_preferences",
]
