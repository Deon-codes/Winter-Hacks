"""Tests for GET /forecast handler."""

from __future__ import annotations

import json
from datetime import datetime, timezone
from unittest.mock import patch

import pytest

from infrastructure.backend.handlers.forecast import handler


@pytest.fixture
def mock_outdoor_data():
    """Mock Open-Meteo response with 25 hourly values."""
    return {
        "outdoor_temp_c": [15.0 + i * 0.5 for i in range(25)],
        "outdoor_pm25_ugm3": [50.0 - i * 0.8 for i in range(25)],
        "timestamps": [f"2024-01-01T{i:02d}:00:00+00:00" for i in range(25)],
        "fetched_at": datetime.now(timezone.utc).isoformat(),
        "source": "open-meteo",
        "resolution_hours": 1.0,
        "valid_hours": 25,
    }


def test_forecast_handler_success(mock_outdoor_data):
    """Test successful forecast fetch."""
    start = datetime.now(timezone.utc).replace(microsecond=0)
    
    event = {
        "httpMethod": "GET",
        "queryStringParameters": {
            "lat": "28.61",
            "lon": "77.21",
            "start": start.isoformat(),
            "hours": "24",
        },
    }
    
    with patch("infrastructure.backend.handlers.forecast.fetch_outdoor", return_value=mock_outdoor_data):
        response = handler(event)
    
    assert response["statusCode"] == 200
    body = json.loads(response["body"])
    
    # Verify mobile app contract
    assert body["start"] == start.isoformat()
    assert body["interval_minutes"] == 60
    assert len(body["outdoor_temp_c"]) == 25
    assert len(body["outdoor_pm25_ugm3"]) == 25
    assert all(isinstance(v, (int, float)) for v in body["outdoor_temp_c"])
    assert all(isinstance(v, (int, float)) for v in body["outdoor_pm25_ugm3"])
    assert "metadata" in body
    assert body["metadata"]["source"] == "open-meteo"


def test_forecast_handler_missing_params():
    """Test error handling for missing query parameters."""
    event = {
        "httpMethod": "GET",
        "queryStringParameters": {
            "lat": "28.61",
            # Missing lon and start
        },
    }
    
    response = handler(event)
    
    assert response["statusCode"] == 400
    body = json.loads(response["body"])
    assert "error" in body


def test_forecast_handler_invalid_coordinates():
    """Test error handling for invalid coordinates."""
    start = datetime.now(timezone.utc).isoformat()
    
    event = {
        "httpMethod": "GET",
        "queryStringParameters": {
            "lat": "999",  # Invalid
            "lon": "77.21",
            "start": start,
        },
    }
    
    response = handler(event)
    
    assert response["statusCode"] == 400
    body = json.loads(response["body"])
    assert "error" in body
    assert "coordinates" in body["error"]["message"].lower()


def test_forecast_handler_invalid_timestamp():
    """Test error handling for invalid timestamp."""
    event = {
        "httpMethod": "GET",
        "queryStringParameters": {
            "lat": "28.61",
            "lon": "77.21",
            "start": "not-a-timestamp",
        },
    }
    
    response = handler(event)
    
    assert response["statusCode"] == 400
    body = json.loads(response["body"])
    assert "error" in body
    assert "timestamp" in body["error"]["message"].lower()


def test_forecast_handler_fills_missing_values():
    """Test that None values are properly filled."""
    start = datetime.now(timezone.utc).replace(microsecond=0)
    
    # Mock data with some None values
    mock_data_with_nones = {
        "outdoor_temp_c": [15.0, None, 16.0] + [15.0] * 22,
        "outdoor_pm25_ugm3": [50.0, 49.0, None] + [45.0] * 22,
        "timestamps": [f"2024-01-01T{i:02d}:00:00+00:00" for i in range(25)],
        "fetched_at": datetime.now(timezone.utc).isoformat(),
        "source": "open-meteo",
        "resolution_hours": 1.0,
        "valid_hours": 23,
    }
    
    event = {
        "httpMethod": "GET",
        "queryStringParameters": {
            "lat": "28.61",
            "lon": "77.21",
            "start": start.isoformat(),
        },
    }
    
    with patch("infrastructure.backend.handlers.forecast.fetch_outdoor", return_value=mock_data_with_nones):
        response = handler(event)
    
    assert response["statusCode"] == 200
    body = json.loads(response["body"])
    
    # All values should be numeric (no None)
    assert all(isinstance(v, (int, float)) for v in body["outdoor_temp_c"])
    assert all(isinstance(v, (int, float)) for v in body["outdoor_pm25_ugm3"])
    assert len(body["outdoor_temp_c"]) == 25
    assert len(body["outdoor_pm25_ugm3"]) == 25
