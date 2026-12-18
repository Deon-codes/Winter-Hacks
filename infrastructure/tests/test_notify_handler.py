"""Member 3 (Deon) — Tests for the notification handler."""

from __future__ import annotations

import json
from datetime import datetime, timezone
from unittest.mock import MagicMock, patch

import pytest

from infrastructure.backend.handlers.notify import handler


@pytest.fixture
def sample_plan():
    """Minimal Plan dict for testing."""
    return {
        "generated_at": "2026-01-15T06:00:00Z",
        "horizon_h": 24,
        "actions": [
            {"type": "window", "start": "2026-01-15T07:00:00Z", "end": "2026-01-15T08:00:00Z", "level": "cracked"},
            {"type": "purifier", "start": "2026-01-15T18:00:00Z", "end": "2026-01-15T22:00:00Z", "level": "on"},
        ],
        "metrics": {
            "hours_co2_above_1000": 2.5,
            "mean_pm25_occupied": 18.0,
            "min_temp_c": 19.0,
            "energy_kwh": 1.2,
            "cost": 1.44,
        },
        "confidence": {"level": "high", "reasons": ["Forecast confidence: high"]},
        "predicted": {},
        "alternatives": [],
        "do_nothing": {},
    }


@pytest.fixture
def sample_room_item():
    """Mock RoomsTable.get_room return value."""
    return {
        "room": {
            "id": "living-room",
            "volume_m3": 50,
            "location": {"lat": 19.0, "lon": 73.0},
        },
        "owner_id": "user123",
        "updated_at": "2026-01-15T05:00:00Z",
    }


def test_handler_success(sample_plan, sample_room_item):
    """Notification handler logs the message and records an event."""
    mock_rooms_table = MagicMock()
    mock_rooms_table.get_room.return_value = sample_room_item

    mock_events_table = MagicMock()
    mock_events_table.put_event.return_value = {
        "event_id": "evt-123",
        "timestamp": "2026-01-15T06:05:00Z",
    }

    with (
        patch("infrastructure.backend.handlers.notify.RoomsTable", return_value=mock_rooms_table),
        patch("infrastructure.backend.handlers.notify.EventsTable", return_value=mock_events_table),
    ):
        event = {
            "room_id": "rm-001",
            "plan": sample_plan,
            "owner_id": "user123",
            "generated_at": "2026-01-15T06:00:00Z",
        }
        result = handler(event)

    assert result["status"] == "sent"
    assert result["room_id"] == "rm-001"
    assert result["notification_id"] == "evt-123"
    mock_rooms_table.get_room.assert_called_once_with("rm-001", "user123")
    mock_events_table.put_event.assert_called_once()
    call_kwargs = mock_events_table.put_event.call_args[1]
    assert call_kwargs["room_id"] == "rm-001"
    assert call_kwargs["event_type"] == "notification_sent"
    assert "notification_text" in call_kwargs["payload"]


def test_handler_missing_room_id(sample_plan):
    """Handler returns failure if room_id is missing."""
    event = {
        "plan": sample_plan,
        "owner_id": "user123",
        "generated_at": "2026-01-15T06:00:00Z",
    }
    result = handler(event)
    assert result["status"] == "failed"
    assert "Missing required fields" in result["error"]


def test_handler_missing_plan():
    """Handler returns failure if plan is missing."""
    event = {
        "room_id": "rm-001",
        "owner_id": "user123",
        "generated_at": "2026-01-15T06:00:00Z",
    }
    result = handler(event)
    assert result["status"] == "failed"
    assert "Missing required fields" in result["error"]


def test_handler_dynamodb_connection_error(sample_plan):
    """Handler returns failure if DynamoDB connection fails."""
    with patch("infrastructure.backend.handlers.notify.RoomsTable", side_effect=RuntimeError("No credentials")):
        event = {
            "room_id": "rm-001",
            "plan": sample_plan,
            "owner_id": "user123",
            "generated_at": "2026-01-15T06:00:00Z",
        }
        result = handler(event)

    assert result["status"] == "failed"
    assert "DynamoDB connection failed" in result["error"]


def test_handler_room_fetch_error(sample_plan):
    """Handler returns failure if room cannot be fetched."""
    mock_rooms_table = MagicMock()
    mock_rooms_table.get_room.side_effect = RuntimeError("Table not found")

    with (
        patch("infrastructure.backend.handlers.notify.RoomsTable", return_value=mock_rooms_table),
        patch("infrastructure.backend.handlers.notify.EventsTable"),
    ):
        event = {
            "room_id": "rm-001",
            "plan": sample_plan,
            "owner_id": "user123",
            "generated_at": "2026-01-15T06:00:00Z",
        }
        result = handler(event)

    assert result["status"] == "failed"
    assert "Room fetch failed" in result["error"]


def test_handler_event_recording_failure(sample_plan, sample_room_item):
    """Handler returns success even if event recording fails (notification was logged)."""
    mock_rooms_table = MagicMock()
    mock_rooms_table.get_room.return_value = sample_room_item

    mock_events_table = MagicMock()
    mock_events_table.put_event.side_effect = RuntimeError("Write quota exceeded")

    with (
        patch("infrastructure.backend.handlers.notify.RoomsTable", return_value=mock_rooms_table),
        patch("infrastructure.backend.handlers.notify.EventsTable", return_value=mock_events_table),
    ):
        event = {
            "room_id": "rm-001",
            "plan": sample_plan,
            "owner_id": "user123",
            "generated_at": "2026-01-15T06:00:00Z",
        }
        result = handler(event)

    # Notification was logged, so status is "sent" even though event recording failed.
    assert result["status"] == "sent"
    assert result["notification_id"] is None
    assert "event_recording_error" in result
