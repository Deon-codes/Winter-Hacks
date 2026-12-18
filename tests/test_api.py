"""Tests for the Lambda handler, API routes, serialisation and error handling."""

from __future__ import annotations

import json
from datetime import timedelta

import pytest

from aeroguard.api import lambda_handler
from aeroguard.api.serialisation import jsonable, parse_event
from aeroguard.config import Settings

from tests.conftest import START, make_forecast, make_room

CONTRACT_KEYS = {
    "generated_at",
    "horizon_h",
    "actions",
    "predicted",
    "metrics",
    "alternatives",
    "do_nothing",
    "confidence",
}


def _room_payload(**overrides):
    data = {
        "id": "api-room",
        "volume_m3": 32.0,
        "occupants": 1,
        "window": {"type": "casement", "area_m2": 1.5},
        "envelope": {"insulation": "average"},
        "heater": {"type": "radiator", "power_w": 2000.0, "setpoint_c": 20.0},
        "purifier": {"cadr_m3h": 150.0},
        "comfort_floor_c": 18.0,
        "location": {"lat": 59.33, "lon": 18.06},
        "wake_time": "07:00",
        "tariff_per_kwh": 0.2,
    }
    data.update(overrides)
    return data


def _forecast_payload():
    return make_forecast().model_dump(mode="json")


def _proxy_event(path: str, body, method: str = "POST"):
    return {
        "httpMethod": method,
        "path": path,
        "headers": {"content-type": "application/json"},
        "body": body if isinstance(body, str) else json.dumps(body),
        "isBase64Encoded": False,
    }


@pytest.fixture(scope="module")
def api_settings() -> Settings:
    return Settings(mc_samples=0, window_start_interval_minutes=60)


def test_health_endpoint_proxy_and_direct(api_settings):
    proxy = lambda_handler(_proxy_event("/health", None, method="GET"), settings=api_settings)
    assert proxy["statusCode"] == 200
    body = json.loads(proxy["body"])
    assert body["status"] == "ok"
    assert body["engine"] == "aeroguard"
    direct = lambda_handler({"route": "/health"}, settings=api_settings)
    assert direct["status"] == "ok"


def test_plan_endpoint_returns_shared_contract(api_settings):
    payload = {
        "room": _room_payload(),
        "forecast": _forecast_payload(),
        "reference_time": START.isoformat(),
    }
    response = lambda_handler(_proxy_event("/plan", payload), settings=api_settings)
    assert response["statusCode"] == 200
    body = json.loads(response["body"])
    assert set(body.keys()) == CONTRACT_KEYS
    assert body["horizon_h"] == 24
    assert set(body["metrics"].keys()) == {
        "hours_co2_above_1000",
        "mean_pm25_occupied",
        "min_temp_c",
        "energy_kwh",
        "cost",
    }
    assert body["confidence"]["level"] in {"high", "medium", "low"}
    assert response["headers"]["x-aeroguard-duration-ms"]
    # JSON must be serialisable again.
    json.loads(json.dumps(body))


def test_plan_endpoint_accepts_start_and_interval_forecast(api_settings):
    forecast = make_forecast()
    payload_fc = {
        "start": START.isoformat(),
        "interval_minutes": 60,
        "outdoor_temp_c": forecast.outdoor_temp_c,
        "outdoor_pm25_ugm3": forecast.outdoor_pm25_ugm3,
        "metadata": forecast.metadata.model_dump(mode="json"),
    }
    payload = {
        "room": _room_payload(),
        "forecast": payload_fc,
        "reference_time": START.isoformat(),
    }
    response = lambda_handler(_proxy_event("/plan", payload), settings=api_settings)
    assert response["statusCode"] == 200
    body = json.loads(response["body"])
    assert set(body.keys()) == CONTRACT_KEYS


def test_plan_direct_invocation_returns_contract(api_settings):
    payload = {
        "room": _room_payload(),
        "forecast": _forecast_payload(),
        "reference_time": START.isoformat(),
    }
    body = lambda_handler({"route": "plan", "body": payload}, settings=api_settings)
    assert isinstance(body, dict)
    assert set(body.keys()) == CONTRACT_KEYS


def test_plan_validation_error_is_structured(api_settings):
    bad_room = _room_payload(volume_m3=-5)
    response = lambda_handler(
        _proxy_event("/plan", {"room": bad_room, "forecast": _forecast_payload()}),
        settings=api_settings,
    )
    assert response["statusCode"] == 422
    body = json.loads(response["body"])
    assert body["error"]["code"] == "validation_error"
    assert any("volume_m3" in d["loc"] for d in body["error"]["details"])


def test_malformed_json_returns_400(api_settings):
    response = lambda_handler(_proxy_event("/plan", "{not valid json"), settings=api_settings)
    assert response["statusCode"] == 400
    body = json.loads(response["body"])
    assert body["error"]["code"] == "invalid_json"


def test_unknown_route_and_wrong_method(api_settings):
    not_found = lambda_handler(_proxy_event("/nope", {}), settings=api_settings)
    assert not_found["statusCode"] == 404
    assert json.loads(not_found["body"])["error"]["code"] == "not_found"
    wrong_method = lambda_handler(_proxy_event("/plan", {}, method="GET"), settings=api_settings)
    assert wrong_method["statusCode"] == 405
    assert json.loads(wrong_method["body"])["error"]["code"] == "method_not_allowed"


def test_parse_validation_endpoint_is_explicitly_not_implemented(api_settings):
    response = lambda_handler(_proxy_event("/parse-validation", {}), settings=api_settings)
    assert response["statusCode"] == 501
    body = json.loads(response["body"])
    assert body["error"]["code"] == "not_implemented"
    assert "llm" in body["error"]["message"].lower()


def test_simulate_endpoint_returns_trajectories_and_comfort(api_settings):
    payload = {
        "room": _room_payload(),
        "forecast": _forecast_payload(),
        "timestep_minutes": 15,
        "actions": [],
        "reference_time": START.isoformat(),
    }
    response = lambda_handler(_proxy_event("/simulate", payload), settings=api_settings)
    assert response["statusCode"] == 200
    body = json.loads(response["body"])
    assert set(body.keys()) >= {
        "timestamps",
        "co2_ppm",
        "pm25_ugm3",
        "temp_air_c",
        "temp_mass_c",
        "temp_operative_c",
        "window_state",
        "purifier_on",
        "heater_power_w",
        "heater_setpoint_c",
        "occupancy",
        "metrics",
        "diagnostics",
        "comfort_violation_hours",
        "meta",
    }
    n = len(body["timestamps"])
    assert n == 97  # 24 h at 15 min
    for key in ("co2_ppm", "pm25_ugm3", "temp_air_c", "temp_mass_c", "temp_operative_c"):
        assert len(body[key]) == n
    assert len(body["window_state"]) == 96
    assert body["pmv"] is not None and len(body["pmv"]) == n
    assert body["ppd"] is not None and len(body["ppd"]) == n
    assert body["comfort_note"] and "Assumptions" in body["comfort_note"]
    assert body["meta"]["duration_ms"] >= 0
    assert np_all_close(body["temp_operative_c"], [0.5 * (a + b) for a, b in zip(body["temp_air_c"], body["temp_mass_c"])])


def test_simulate_with_window_action_reduces_co2(api_settings):
    fc = _forecast_payload()
    empty = {"room": _room_payload(), "forecast": fc, "timestep_minutes": 15, "include_comfort": False}
    r_empty = json.loads(
        lambda_handler(_proxy_event("/simulate", empty), settings=api_settings)["body"]
    )
    action = {
        "type": "window",
        "start": (START + timedelta(hours=5)).isoformat(),
        "end": (START + timedelta(hours=5, minutes=15)).isoformat(),
        "level": "wide",
    }
    opened = {**empty, "actions": [action]}
    r_open = json.loads(
        lambda_handler(_proxy_event("/simulate", opened), settings=api_settings)["body"]
    )
    idx = 22  # 05:30
    assert r_open["co2_ppm"][idx] < r_empty["co2_ppm"][idx]
    assert r_open["window_state"][20] == "wide"
    assert r_open["meta"]["comfort_available"] is None


def test_simulate_rejects_purifier_action_without_purifier(api_settings):
    payload = {
        "room": _room_payload(purifier=None),
        "forecast": _forecast_payload(),
        "timestep_minutes": 15,
        "actions": [
            {
                "type": "purifier",
                "start": START.isoformat(),
                "end": (START + timedelta(hours=24)).isoformat(),
                "level": "on",
            }
        ],
    }
    response = lambda_handler(_proxy_event("/simulate", payload), settings=api_settings)
    assert response["statusCode"] == 400
    assert json.loads(response["body"])["error"]["code"] == "bad_request"


def test_validate_endpoint_runs_analytical_benchmarks(api_settings):
    response = lambda_handler(_proxy_event("/validate", {}), settings=api_settings)
    assert response["statusCode"] == 200
    body = json.loads(response["body"])
    assert body["status"] == "passed"
    assert body["summary"]["all_passed"] is True
    assert body["summary"]["failed"] == 0
    assert body["meta"]["duration_ms"] >= 0
    assert all(isinstance(b["passed"], bool) for b in body["benchmarks"])


def test_http_api_v2_event_is_supported(api_settings):
    event = {
        "version": "2.0",
        "rawPath": "/health",
        "requestContext": {"http": {"method": "GET", "path": "/health"}},
        "body": None,
    }
    response = lambda_handler(event, settings=api_settings)
    assert response["statusCode"] == 200
    assert json.loads(response["body"])["status"] == "ok"


def test_parse_event_route_normalisation():
    method, route, payload, is_proxy = parse_event(
        {"httpMethod": "POST", "path": "/prod/plan/", "body": "{}"}
    )
    assert (method, route, payload, is_proxy) == ("POST", "plan", {}, True)
    method, route, payload, is_proxy = parse_event({"room": {}, "forecast": {}})
    assert (method, route, is_proxy) == ("POST", "plan", False)


def test_jsonable_handles_numpy_and_models():
    import numpy as np

    payload = {
        "np_float": np.float64(1.5),
        "array": np.array([1, 2, 3]),
        "nan": float("nan"),
    }
    out = jsonable(payload)
    assert out["np_float"] == 1.5
    assert out["array"] == [1, 2, 3]
    assert out["nan"] is None


def np_all_close(a, b, tol=1e-3):
    return all(abs(float(x) - float(y)) <= tol for x, y in zip(a, b))
