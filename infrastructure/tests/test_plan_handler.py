"""Tests for POST /plan handler integration with scientific engine."""

from __future__ import annotations

import json
from datetime import datetime, timezone

import pytest

from infrastructure.backend.handlers.plan import handler


@pytest.fixture
def valid_plan_request():
    """Valid plan request matching mobile app contract."""
    start = datetime.now(timezone.utc).replace(microsecond=0)
    return {
        "room": {
            "id": "test-room",
            "volume_m3": 32.4,
            "occupants": 2,
            "window": {"type": "Casement", "area_m2": 1.5},
            "envelope": {"insulation": "average"},
            "heater": {"type": "Electric", "power_w": 1500, "setpoint_c": 21},
            "purifier": {"cadr_m3h": 240},
            "location": {"lat": 28.61, "lon": 77.21},
            "wake_time": "07:00",
            "comfort_floor_c": 18,
            "tariff_per_kwh": 8.0,
        },
        "forecast": {
            "start": start.isoformat(),
            "interval_minutes": 60,
            "outdoor_temp_c": [15.0 + i * 0.5 for i in range(25)],
            "outdoor_pm25_ugm3": [50.0 - i * 0.8 for i in range(25)],
            "metadata": {"source": "test-fixture"},
        },
        "reference_time": start.isoformat(),
        "timestep_minutes": 15,
        "recommendation": "balanced",
    }


def test_plan_handler_success(valid_plan_request):
    """Test successful plan generation."""
    event = {
        "httpMethod": "POST",
        "body": json.dumps(valid_plan_request),
        "requestContext": {"http": {"method": "POST"}},
    }
    
    response = handler(event)
    
    assert response["statusCode"] == 200
    assert "Content-Type" in response["headers"]
    
    body = json.loads(response["body"])
    assert "generated_at" in body
    assert body["horizon_h"] == 24
    assert "actions" in body
    assert "metrics" in body
    assert "predicted" in body
    assert "alternatives" in body
    assert "do_nothing" in body
    assert "confidence" in body


def test_plan_handler_missing_body():
    """Test error handling for missing request body."""
    event = {
        "httpMethod": "POST",
        "requestContext": {"http": {"method": "POST"}},
    }
    
    response = handler(event)
    
    assert response["statusCode"] == 400
    body = json.loads(response["body"])
    assert "error" in body


def test_plan_handler_invalid_json():
    """Test error handling for invalid JSON."""
    event = {
        "httpMethod": "POST",
        "body": "not valid json{",
        "requestContext": {"http": {"method": "POST"}},
    }
    
    response = handler(event)
    
    assert response["statusCode"] == 400
    body = json.loads(response["body"])
    assert "error" in body
    assert "JSON" in body["error"]["message"]


def test_plan_handler_validation_error(valid_plan_request):
    """Test error handling for invalid request data."""
    # Remove required field
    del valid_plan_request["room"]
    
    event = {
        "httpMethod": "POST",
        "body": json.dumps(valid_plan_request),
        "requestContext": {"http": {"method": "POST"}},
    }
    
    response = handler(event)
    
    # Engine should return 422 for validation errors
    assert response["statusCode"] in (400, 422)
    body = json.loads(response["body"])
    assert "error" in body
