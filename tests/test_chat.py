"""Tests for personalised context assembly and grounded chat responses."""

from __future__ import annotations

from datetime import timedelta

from aeroguard.affordability import AffordabilityPreferences
from aeroguard.chat import (
    ChatRequest,
    ContextRequest,
    answer_chat,
    build_chat_context,
    build_context_response,
    validate_numeric_claims,
)
from aeroguard.chat.providers import ProviderUnavailable, resolve_provider
from tests.conftest import START, make_forecast, make_room


class FakeProvider:
    def __init__(self, text: str = "", error: Exception | None = None):
        self.name = "fake_provider"
        self.text = text
        self.error = error

    def generate(self, *, system, context_json, history, question):  # noqa: ANN001
        if self.error is not None:
            raise self.error
        return self.text


def _prefs(**overrides) -> AffordabilityPreferences:
    data = {
        "planning_mode": "no_purchase",
        "owns_purifier": True,
        "has_table_fan": True,
        "has_exhaust_fan": False,
        "willing_to_purchase": False,
        "budget": 0,
        "prefer_no_cost": True,
    }
    data.update(overrides)
    return AffordabilityPreferences.model_validate(data)


def test_context_contains_only_supplied_room_and_plan_data(demo_room, demo_forecast, planned_outcome):
    plan = planned_outcome.plan
    context = build_chat_context(
        room=demo_room,
        forecast=demo_forecast,
        plan=plan,
        preferences=_prefs(),
        now=START,
        include_solutions=True,
    )
    assert context.room is not None
    assert context.room.volume_m3 == demo_room.volume_m3
    assert context.room.occupants == demo_room.occupants
    assert context.room.purifier_cadr_m3h == demo_room.purifier.cadr_m3h
    assert context.plan.available is True
    assert context.plan.metrics == plan.metrics
    assert context.plan.do_nothing_metrics == plan.do_nothing.metrics
    assert context.plan.confidence_level == plan.confidence.level
    assert context.environment is not None
    assert context.environment.stale is False
    assert "room profile" in context.provenance.user_provided
    assert "latest 24-hour plan and prediction bands" in context.provenance.model_estimates
    assert "affordability preferences" in context.provenance.user_provided


def test_missing_information_is_recorded_not_invented(demo_forecast):
    context = build_chat_context(forecast=demo_forecast, now=START)
    assert context.room is None
    assert context.plan.available is False
    assert "room profile" in context.provenance.missing
    assert "latest plan" in context.provenance.missing
    assert "affordability preferences" in context.provenance.missing
    response = answer_chat(ChatRequest(message="Why is my room stuffy?", forecast=demo_forecast, reference_time=START))
    assert "need your room profile" in response.answer
    assert response.source == "deterministic_contextual"


def test_context_does_not_leak_another_users_room(demo_forecast):
    room_a = make_room(id="alice-room", volume_m3=32.0, occupants=2)
    room_b = make_room(id="bob-room", volume_m3=55.0, occupants=1)
    ctx_a = build_chat_context(room=room_a, forecast=demo_forecast, now=START)
    ctx_b = build_chat_context(room=room_b, forecast=demo_forecast, now=START)
    assert ctx_b.room is not None and ctx_b.room.id == "bob-room"
    dumped_b = ctx_b.model_dump_json()
    assert "alice-room" not in dumped_b
    assert ctx_a.room is not None and ctx_a.room.id == "alice-room"
    # Stateless request: only the supplied room appears in the response.
    response = answer_chat(
        ChatRequest(message="Tell me about my room", room=room_b, forecast=demo_forecast, reference_time=START)
    )
    assert "bob-room" in response.answer
    assert "alice-room" not in response.model_dump_json()


def test_stale_forecast_is_disclosed(demo_room, demo_forecast):
    now = START + timedelta(hours=6)
    response = answer_chat(
        ChatRequest(
            message="Should I open my window now?",
            room=demo_room,
            forecast=demo_forecast,
            reference_time=now,
        )
    )
    assert response.context.environment is not None
    assert response.context.environment.stale is True
    assert response.context.provenance.stale
    assert "provisional" in response.answer.lower()


def test_latest_plan_values_are_used_and_grounded(demo_room, demo_forecast, planned_outcome):
    plan = planned_outcome.plan
    response = answer_chat(
        ChatRequest(
            message="Why is this schedule recommended?",
            room=demo_room,
            forecast=demo_forecast,
            plan=plan,
            reference_time=START,
        )
    )
    assert response.topic == "plan"
    assert f"{plan.metrics.hours_co2_above_1000:.1f}" in response.answer
    assert validate_numeric_claims(response.answer, response.context) == []
    assert response.answer != ""


def test_window_and_follow_up_use_plan(demo_room, demo_forecast, planned_outcome):
    plan = planned_outcome.plan
    first = answer_chat(
        ChatRequest(message="Should I open my window right now?", room=demo_room, forecast=demo_forecast, plan=plan, reference_time=START)
    )
    assert first.topic == "window"
    follow = answer_chat(
        ChatRequest(
            message="Why?",
            room=demo_room,
            forecast=demo_forecast,
            plan=plan,
            reference_time=START,
            previous_topic="window",
        )
    )
    assert follow.topic == "window"
    assert "planned opening" in follow.answer.lower() or "window opening" in follow.answer.lower()


def test_purifier_question_states_no_purifier_without_inventing(demo_forecast):
    room = make_room(purifier=None)
    response = answer_chat(
        ChatRequest(message="Should I run my purifier tonight?", room=room, forecast=demo_forecast, reference_time=START)
    )
    assert response.topic == "pm"
    assert "no purifier" in response.answer.lower()
    assert "does not simulate one" in response.answer.lower()


def test_affordability_answer_uses_no_purchase_scenario(demo_room, demo_forecast):
    response = answer_chat(
        ChatRequest(
            message="Can I improve my air quality without buying anything?",
            room=demo_room,
            forecast=demo_forecast,
            preferences=_prefs(),
            reference_time=START,
        )
    )
    assert response.topic == "affordable"
    scenarios = {s.key: s for s in response.context.affordability.scenarios}
    assert scenarios["no_purchase"].metrics is not None
    m = scenarios["no_purchase"].metrics
    assert f"{m.hours_co2_above_1000:.1f}" in response.answer
    assert "no purifier" in response.answer.lower()
    assert "not remove co2" in response.answer.lower() or "filter co2" in response.answer.lower()
    assert validate_numeric_claims(response.answer, response.context) == []
    assert response.references  # source attribution for low-cost options


def test_affordability_without_preferences_does_not_pretend(demo_room, demo_forecast):
    response = answer_chat(
        ChatRequest(
            message="Is there an affordable alternative to an air purifier?",
            room=demo_room,
            forecast=demo_forecast,
            reference_time=START,
        )
    )
    assert response.topic == "affordable"
    assert "do not have your affordability answers" in response.answer.lower()


def test_do_nothing_explanation(demo_room, demo_forecast, planned_outcome):
    response = answer_chat(
        ChatRequest(
            message="What happens if I don't ventilate?",
            room=demo_room,
            forecast=demo_forecast,
            plan=planned_outcome.plan,
            reference_time=START,
        )
    )
    assert response.topic == "do_nothing"
    assert "do-nothing" in response.answer.lower()
    assert validate_numeric_claims(response.answer, response.context) == []


def test_provider_failure_falls_back_to_grounded_answer(demo_room, demo_forecast, planned_outcome):
    request = ChatRequest(
        message="Why is this schedule recommended?",
        room=demo_room,
        forecast=demo_forecast,
        plan=planned_outcome.plan,
        reference_time=START,
    )
    response = answer_chat(request, provider=FakeProvider(error=ProviderUnavailable("no credentials")))
    assert response.source == "deterministic_contextual"
    assert response.provider is None
    assert "unavailable" in (response.fallback_reason or "")
    assert validate_numeric_claims(response.answer, response.context) == []


def test_provider_with_invented_number_is_rejected(demo_room, demo_forecast, planned_outcome):
    request = ChatRequest(
        message="How sure are you?",
        room=demo_room,
        forecast=demo_forecast,
        plan=planned_outcome.plan,
        reference_time=START,
    )
    response = answer_chat(request, provider=FakeProvider(text="Your CO2 will be 9876 ppm, guaranteed."))
    assert response.source == "deterministic_contextual"
    assert "not in the validated context" in (response.fallback_reason or "")
    assert "9876" not in response.answer


def test_provider_grounded_answer_is_used(demo_room, demo_forecast, planned_outcome):
    plan = planned_outcome.plan
    grounded = f"The plan estimates {plan.metrics.hours_co2_above_1000:.1f} hours above 1,000 ppm CO2."
    request = ChatRequest(
        message="Why is this schedule recommended?",
        room=demo_room,
        forecast=demo_forecast,
        plan=plan,
        reference_time=START,
    )
    response = answer_chat(request, provider=FakeProvider(text=grounded))
    assert response.source == "llm_provider"
    assert response.provider == "fake_provider"
    assert response.answer == grounded


def test_no_provider_by_default(monkeypatch):
    monkeypatch.delenv("AEROGUARD_BEDROCK_MODEL_ID", raising=False)
    assert resolve_provider() is None
    monkeypatch.setenv("AEROGUARD_BEDROCK_MODEL_ID", "test-model")
    monkeypatch.setenv("AEROGUARD_DISABLE_LLM", "1")
    assert resolve_provider() is None


def test_context_response_builder_does_not_invent_a_plan(demo_room, demo_forecast):
    context, duration = build_context_response(
        ContextRequest(room=demo_room, forecast=demo_forecast, reference_time=START)
    )
    assert context.plan.available is False
    assert duration >= 0
    assert context.environment is not None and context.environment.stale is False


def test_numeric_claim_validator_flags_only_unknown_numbers(demo_room, demo_forecast, planned_outcome):
    context = build_chat_context(room=demo_room, forecast=demo_forecast, plan=planned_outcome.plan, now=START, include_solutions=False)
    allowed = f"Hours: {planned_outcome.plan.metrics.hours_co2_above_1000:.1f} at 1,000 ppm (PM2.5, CO2, 04:30, 2026-01-15)."
    assert validate_numeric_claims(allowed, context) == []
    bad = validate_numeric_claims("It will save 42.7 kWh and 8888 ppm.", context)
    assert "42.7" in bad and "8888" in bad


def test_missing_forecast_value_is_marked_missing():
    forecast = make_forecast(temp_fn=lambda h: None if h == 0 else 0.0)
    context = build_chat_context(forecast=forecast, now=START, include_solutions=False)
    assert context.environment is not None
    # The first value is null; the next hour is valid, so it is interpolated and
    # outdoor CO2 is still reported as missing (optional series absent).
    assert "outdoor CO2" in context.environment.missing_values
