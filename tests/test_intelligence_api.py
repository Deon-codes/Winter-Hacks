"""API tests for additive intelligence routes and regression checks."""

from __future__ import annotations

import json

from aeroguard.api.handler import lambda_handler
from aeroguard.api.serialisation import normalise_path
from aeroguard.chat import ChatRequest


def _proxy(method: str, path: str, body=None, query=None):
    event = {
        "httpMethod": method,
        "path": path,
        "headers": {"content-type": "application/json"},
        "queryStringParameters": query,
        "body": json.dumps(body) if body is not None else None,
    }
    return lambda_handler(event, None)


def _body(response):
    return json.loads(response["body"])


def test_normalise_path_handles_stage_and_query():
    assert normalise_path("/prod/solutions/recommended?budget=10") == "solutions/recommended"
    assert normalise_path("/chat/context") == "chat/context"
    assert normalise_path("/v1/simulate/affordability") == "simulate/affordability"
    assert normalise_path("/plan") == "plan"


def test_solutions_list_and_detail_via_proxy():
    response = _proxy("GET", "/solutions")
    assert response["statusCode"] == 200
    data = _body(response)
    assert data["count"] >= 4
    assert all(s["review_status"] == "approved" for s in data["solutions"])
    assert all(s["source_url"].startswith("https://") for s in data["solutions"])

    detail = _proxy("GET", "/solutions/project-vayu-filter")
    assert detail["statusCode"] == 200
    vayu = _body(detail)
    assert vayu["evidence_level"] == "project_reported"
    assert vayu["cost_basis"] == "manufacturing_reported"
    assert vayu["cadr_m3h"] is None
    assert vayu["source_url"].startswith("https://")

    missing = _proxy("GET", "/solutions/not-a-real-solution")
    assert missing["statusCode"] == 404
    assert _body(missing)["error"]["code"] == "solution_not_found"


def test_solutions_recommended_respects_zero_spend_and_equipment():
    response = _proxy(
        "GET",
        "/solutions/recommended",
        query={"zero_spend": "true", "budget": "0", "equipment": "window"},
    )
    assert response["statusCode"] == 200
    data = _body(response)
    assert data["recommendations"]
    assert all(r["solution"]["requires_purchase"] is False for r in data["recommendations"])
    ids = [r["solution"]["id"] for r in data["recommendations"]]
    assert "corsi-rosenthal-box" not in ids
    assert "project-vayu-filter" not in ids  # requires a fan the user did not list


def test_solutions_post_is_405():
    response = _proxy("POST", "/solutions", body={})
    assert response["statusCode"] == 405
    assert _body(response)["error"]["code"] == "method_not_allowed"


def test_preferences_get_defaults_and_put_validates():
    get = _proxy("GET", "/preferences")
    assert get["statusCode"] == 200
    assert _body(get)["stored"] is False

    put = _proxy("PUT", "/preferences", body={"budget": 0, "planning_mode": "no_purchase", "has_table_fan": True})
    assert put["statusCode"] == 200
    data = _body(put)
    assert data["budget"] == 0
    assert data["has_table_fan"] is True
    assert data["has_exhaust_fan"] is None  # skipped stays unanswered

    bad = _proxy("PUT", "/preferences", body={"budget": -5})
    assert bad["statusCode"] == 422
    assert _body(bad)["error"]["code"] == "validation_error"


def test_chat_context_and_chat_routes(demo_room, demo_forecast, planned_outcome):
    room = demo_room.model_dump(mode="json")
    forecast = demo_forecast.model_dump(mode="json")
    plan = planned_outcome.plan.model_dump(mode="json")
    request = {
        "room": room,
        "forecast": forecast,
        "plan": plan,
        "reference_time": forecast["start"],
    }
    ctx = _proxy("POST", "/chat/context", body=request)
    assert ctx["statusCode"] == 200
    context_data = _body(ctx)
    assert context_data["room"]["id"] == demo_room.id
    assert context_data["plan"]["available"] is True
    assert context_data["plan"]["metrics"] == plan["metrics"]
    assert "missing" in context_data["provenance"]
    assert context_data["affordability"]["preferences_provided"] is False

    chat = _proxy(
        "POST",
        "/chat",
        body={
            **request,
            "message": "Why is this schedule recommended?",
        },
    )
    assert chat["statusCode"] == 200
    assert chat["headers"]["x-aeroguard-answer-source"] == "deterministic_contextual"
    data = _body(chat)
    assert data["topic"] == "plan"
    assert data["source"] == "deterministic_contextual"
    assert data["provider"] is None
    assert data["disclaimer"]
    assert f"{planned_outcome.plan.metrics.hours_co2_above_1000:.1f}" in data["answer"]


def test_chat_rejects_invalid_body():
    response = _proxy("POST", "/chat", body={"message": ""})
    assert response["statusCode"] == 422
    assert _body(response)["error"]["code"] == "validation_error"


def test_affordability_simulation_route(demo_room, demo_forecast):
    payload = {
        "room": demo_room.model_dump(mode="json"),
        "forecast": demo_forecast.model_dump(mode="json"),
        "preferences": {"budget": 0, "planning_mode": "no_purchase", "owns_purifier": True, "willing_to_purchase": False},
        "reference_time": demo_forecast.model_dump(mode="json")["start"],
        "mc_samples": 0,
        "timestep_minutes": 15,
    }
    response = _proxy("POST", "/simulate/affordability", body=payload)
    assert response["statusCode"] == 200
    data = _body(response)
    by_key = {s["key"]: s for s in data["scenarios"]}
    assert by_key["no_purchase"]["status"] == "evaluated"
    assert by_key["no_purchase"]["metrics"]["min_temp_c"] >= demo_room.comfort_floor_c - 1e-6
    assert data["purifier_never_affects_co2"] is True
    assert data["uncertainty"]["mc_samples"] == 0


def test_existing_routes_are_unchanged(fast_settings, demo_room, demo_forecast):
    health = lambda_handler({"route": "health"})
    assert health["status"] == "ok"

    route = lambda_handler({"route": "/not-a-route", "method": "GET"})
    assert route["error"]["code"] == "not_found"

    plan = lambda_handler(
        {
            "route": "/plan",
            "body": {
                "room": demo_room.model_dump(mode="json"),
                "forecast": demo_forecast.model_dump(mode="json"),
                "reference_time": demo_forecast.model_dump(mode="json")["start"],
            },
        },
        settings=fast_settings,
    )
    assert set(plan.keys()) == {
        "generated_at",
        "horizon_h",
        "actions",
        "predicted",
        "metrics",
        "alternatives",
        "do_nothing",
        "confidence",
    }

    parse = lambda_handler({"route": "/parse-validation", "body": {}})
    assert parse["error"]["code"] == "not_implemented"


def test_direct_chat_request_model_roundtrip(demo_room, demo_forecast):
    request = ChatRequest(
        message="Should I open my window right now?",
        room=demo_room,
        forecast=demo_forecast,
        reference_time=demo_forecast.start_time,
    )
    reply = lambda_handler({"route": "/chat", "body": request.model_dump(mode="json")})
    assert reply["topic"] == "window"
    assert reply["context_summary"]["has_forecast"] is True
