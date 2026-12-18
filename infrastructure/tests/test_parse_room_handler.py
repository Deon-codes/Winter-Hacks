"""Member 3 (Deon) — tests for infrastructure/backend/handlers/parse_room.py."""

from __future__ import annotations

import json
import os

import pytest

from infrastructure.backend.handlers.parse_room import handler


def _make_event(body: dict, api_key: str = "test-key") -> dict:
    return {
        "headers": {"x-aeroguard-key": api_key},
        "pathParameters": {},
        "body": json.dumps(body),
    }


@pytest.fixture(autouse=True)
def set_api_key(monkeypatch):
    monkeypatch.setenv("AEROGUARD_API_KEY", "test-key")


# ---------------------------------------------------------------------------
# Auth
# ---------------------------------------------------------------------------

def test_wrong_key_returns_401():
    resp = handler(_make_event({"text": "hello"}, api_key="bad"))
    assert resp["statusCode"] == 401


def test_no_api_key_configured_returns_503(monkeypatch):
    monkeypatch.delenv("AEROGUARD_API_KEY", raising=False)
    resp = handler(_make_event({"text": "32m3 room"}))
    assert resp["statusCode"] == 503


# ---------------------------------------------------------------------------
# Free-text parsing
# ---------------------------------------------------------------------------

def test_volume_extracted_from_text():
    resp = handler(_make_event({"text": "My room is 32 m3"}))
    body = json.loads(resp["body"])
    assert body["room"].get("volume_m3") == 32.0


def test_insulation_extracted_poor():
    resp = handler(_make_event({"text": "leaky walls, bad insulation"}))
    body = json.loads(resp["body"])
    assert body["room"].get("envelope", {}).get("insulation") == "poor"


def test_insulation_extracted_good():
    resp = handler(_make_event({"text": "well insulated modern new build"}))
    body = json.loads(resp["body"])
    assert body["room"].get("envelope", {}).get("insulation") == "good"


def test_occupants_extracted():
    resp = handler(_make_event({"text": "2 people sleep here"}))
    body = json.loads(resp["body"])
    assert body["room"].get("occupants") == 2


def test_wake_time_extracted():
    resp = handler(_make_event({"text": "wake up at 07:00"}))
    body = json.loads(resp["body"])
    assert body["room"].get("wake_time") == "07:00"


def test_ambiguous_returned_for_missing_fields():
    resp = handler(_make_event({"text": "32m3 room"}))
    body = json.loads(resp["body"])
    assert isinstance(body["ambiguous"], list)
    assert len(body["ambiguous"]) > 0


def test_complete_false_for_partial_text():
    resp = handler(_make_event({"text": "32m3 room, 2 people"}))
    body = json.loads(resp["body"])
    assert body["complete"] is False


def test_empty_text_returns_400():
    resp = handler(_make_event({"text": "   "}))
    assert resp["statusCode"] == 400


# ---------------------------------------------------------------------------
# Complete Room JSON round-trip
# ---------------------------------------------------------------------------

def test_complete_room_dict_validates_and_returns_complete():
    complete_room = {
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
    resp = handler(_make_event(complete_room))
    body = json.loads(resp["body"])
    assert body["complete"] is True
    assert body["ambiguous"] == []
    assert body["room"]["id"] == "room-01"


def test_invalid_complete_room_returns_ambiguous():
    bad_room = {
        "id": "room-01",
        "volume_m3": -1.0,          # invalid
        "occupants": 1,
        "window": {"type": "casement", "area_m2": 1.5},
        "envelope": {"insulation": "bad_value"},   # invalid
        "heater": {"type": "radiator", "power_w": 2000.0, "setpoint_c": 20.0},
        "comfort_floor_c": 18.0,
        "location": {"lat": 19.07, "lon": 72.87},
        "wake_time": "07:00",
        "tariff_per_kwh": 0.2,
    }
    resp = handler(_make_event(bad_room))
    body = json.loads(resp["body"])
    assert body["complete"] is False
    assert len(body["ambiguous"]) > 0
