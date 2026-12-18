"""Member 3 (Deon) — tests for infrastructure/backend/handlers/put_room.py."""

from __future__ import annotations

import json
import os
from unittest.mock import MagicMock, patch

import pytest

from infrastructure.backend.handlers.put_room import handler


def _make_event(body: dict, room_id: str = "room-01",
                api_key: str = "test-key", device_id: str = "dev-001") -> dict:
    return {
        "headers": {"x-aeroguard-key": api_key, "x-device-id": device_id},
        "pathParameters": {"id": room_id},
        "body": json.dumps(body),
    }


_VALID_ROOM = {
    "id": "room-01",
    "volume_m3": 32.0,
    "occupants": 1,
    "window": {"type": "casement", "area_m2": 1.5},
    "envelope": {"insulation": "average"},
    "heater": {"type": "radiator", "power_w": 2000.0, "setpoint_c": 20.0},
    "purifier": {"cadr_m3h": 150.0},
    "comfort_floor_c": 18.0,
    "location": {"lat": 19.07, "lon": 72.87},
    "wake_time": "07:00",
    "tariff_per_kwh": 0.2,
}


@pytest.fixture(autouse=True)
def set_api_key(monkeypatch):
    monkeypatch.setenv("AEROGUARD_API_KEY", "test-key")


def test_missing_api_key_returns_401():
    resp = handler(_make_event(_VALID_ROOM, api_key="wrong"))
    assert resp["statusCode"] == 401


def test_missing_device_id_returns_400():
    resp = handler(_make_event(_VALID_ROOM, device_id=""))
    assert resp["statusCode"] == 400


def test_valid_room_stores_and_returns_200():
    mock_rooms = MagicMock()
    mock_rooms.put_room.return_value = {"room": _VALID_ROOM, "owner_id": "dev-001"}
    with patch("infrastructure.backend.handlers.put_room.RoomsTable", return_value=mock_rooms):
        resp = handler(_make_event(_VALID_ROOM))
    assert resp["statusCode"] == 200
    mock_rooms.put_room.assert_called_once()


def test_id_mismatch_returns_400():
    resp = handler(_make_event({**_VALID_ROOM, "id": "other-room"}, room_id="room-01"))
    assert resp["statusCode"] == 400
    assert "does not match" in resp["body"]


def test_schema_validation_error_returns_422():
    """Invalid room (negative volume) should fail Pydantic validation → 422."""
    bad_room = {**_VALID_ROOM, "volume_m3": -10.0}
    resp = handler(_make_event(bad_room, room_id="room-01"))
    assert resp["statusCode"] == 422
    body = json.loads(resp["body"])
    assert body["error"] == "validation_error"
    assert len(body.get("details", [])) > 0


def test_schema_validation_bad_insulation_returns_422():
    bad_room = {**_VALID_ROOM, "envelope": {"insulation": "terrible"}}
    resp = handler(_make_event(bad_room, room_id="room-01"))
    assert resp["statusCode"] == 422


def test_no_api_key_configured_returns_503(monkeypatch):
    monkeypatch.delenv("AEROGUARD_API_KEY", raising=False)
    resp = handler(_make_event(_VALID_ROOM))
    assert resp["statusCode"] == 503
