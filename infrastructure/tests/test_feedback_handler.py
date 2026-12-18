"""Member 3 (Deon) — tests for infrastructure/backend/handlers/feedback.py."""

from __future__ import annotations

import json
import os
from unittest.mock import MagicMock, patch

import pytest

from infrastructure.backend.handlers.feedback import handler


def _make_event(body: dict, room_id: str = "room-01",
                api_key: str = "test-key", device_id: str = "dev-001") -> dict:
    return {
        "headers": {"x-aeroguard-key": api_key, "x-device-id": device_id},
        "pathParameters": {"id": room_id},
        "body": json.dumps(body),
    }


@pytest.fixture(autouse=True)
def set_api_key(monkeypatch):
    monkeypatch.setenv("AEROGUARD_API_KEY", "test-key")


def _mock_rooms_table(found: bool = True):
    rooms = MagicMock()
    rooms.get_room.return_value = {"room": {"id": "room-01"}} if found else None
    return rooms


def _mock_events_table():
    events = MagicMock()
    events.put_event.return_value = {
        "event_id": "evt-123",
        "room_id": "room-01",
        "timestamp": "2026-01-15T00:00:00+00:00",
        "payload": {},
    }
    return events


def test_missing_api_key_returns_401():
    resp = handler(_make_event({"plan_id": "p1", "helpful": True}, api_key="wrong"))
    assert resp["statusCode"] == 401


def test_missing_device_id_returns_400():
    event = _make_event({"plan_id": "p1", "helpful": True}, device_id="")
    resp = handler(event)
    assert resp["statusCode"] == 400


def test_missing_plan_id_returns_400():
    with patch("infrastructure.backend.handlers.feedback.RoomsTable", return_value=_mock_rooms_table()):
        resp = handler(_make_event({"helpful": True}))
    assert resp["statusCode"] == 400
    assert "plan_id" in resp["body"]


def test_helpful_not_bool_returns_400():
    with patch("infrastructure.backend.handlers.feedback.RoomsTable", return_value=_mock_rooms_table()):
        resp = handler(_make_event({"plan_id": "p1", "helpful": "yes"}))
    assert resp["statusCode"] == 400


def test_comment_too_long_returns_400():
    with patch("infrastructure.backend.handlers.feedback.RoomsTable", return_value=_mock_rooms_table()):
        resp = handler(_make_event({"plan_id": "p1", "helpful": True, "comment": "x" * 501}))
    assert resp["statusCode"] == 400


def test_room_not_found_returns_404():
    with patch("infrastructure.backend.handlers.feedback.RoomsTable", return_value=_mock_rooms_table(found=False)):
        resp = handler(_make_event({"plan_id": "p1", "helpful": True}))
    assert resp["statusCode"] == 404


def test_valid_feedback_returns_201():
    with (
        patch("infrastructure.backend.handlers.feedback.RoomsTable", return_value=_mock_rooms_table()),
        patch("infrastructure.backend.handlers.feedback.EventsTable", return_value=_mock_events_table()),
    ):
        resp = handler(_make_event({"plan_id": "p1", "helpful": True, "comment": "great"}))
    assert resp["statusCode"] == 201
    body = json.loads(resp["body"])
    assert body["event_id"] == "evt-123"
    assert body["helpful"] is True
