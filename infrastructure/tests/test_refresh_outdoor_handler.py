"""Member 3 (Deon) — tests for infrastructure/backend/handlers/refresh_outdoor.py."""

from __future__ import annotations

from unittest.mock import MagicMock, patch

import pytest

from infrastructure.backend.handlers.refresh_outdoor import handler
from infrastructure.backend.outdoor.open_meteo import OutdoorFetchError


def _make_room(lat: float, lon: float, room_id: str = "room-01") -> dict:
    return {
        "room": {
            "id": room_id,
            "location": {"lat": lat, "lon": lon},
        },
        "owner_id": "dev-001",
    }


def _mock_outdoor_data(lat: float, lon: float, hours: int = 25) -> dict:
    return {
        "outdoor_temp_c": [-5.0] * hours,
        "outdoor_pm25_ugm3": [15.0] * hours,
        "timestamps": [f"2026-01-15T{h:02d}:00:00+00:00" for h in range(hours)],
        "fetched_at": "2026-01-15T00:00:00+00:00",
        "source": "open-meteo",
        "resolution_hours": 1.0,
        "valid_hours": hours,
    }


@pytest.fixture()
def mock_rooms_table():
    t = MagicMock()
    t.scan_all_rooms.return_value = [
        _make_room(19.07, 72.87, "room-01"),
        _make_room(28.61, 77.20, "room-02"),
    ]
    return t


@pytest.fixture()
def mock_outdoor_table():
    t = MagicMock()
    t.put_outdoor.return_value = {}
    return t


def test_successful_refresh_returns_ok_status(mock_rooms_table, mock_outdoor_table):
    with (
        patch("infrastructure.backend.handlers.refresh_outdoor.RoomsTable", return_value=mock_rooms_table),
        patch("infrastructure.backend.handlers.refresh_outdoor.OutdoorTable", return_value=mock_outdoor_table),
        patch("infrastructure.backend.handlers.refresh_outdoor.fetch_outdoor", side_effect=_mock_outdoor_data),
    ):
        result = handler({})
    assert result["status"] == "ok"
    assert result["refreshed_cells"] >= 1
    assert result["errors"] == []


def test_fetch_error_recorded_not_raised(mock_rooms_table, mock_outdoor_table):
    """A fetch failure for one cell should not stop other cells."""
    rooms = MagicMock()
    rooms.scan_all_rooms.return_value = [
        _make_room(19.07, 72.87, "room-01"),
        _make_room(28.61, 77.20, "room-02"),
    ]
    call_count = [0]

    def _side_effect(lat, lon, hours=25):
        call_count[0] += 1
        if lat == 19.07:
            raise OutdoorFetchError("timeout", lat, lon)
        return _mock_outdoor_data(lat, lon, hours)

    with (
        patch("infrastructure.backend.handlers.refresh_outdoor.RoomsTable", return_value=rooms),
        patch("infrastructure.backend.handlers.refresh_outdoor.OutdoorTable", return_value=mock_outdoor_table),
        patch("infrastructure.backend.handlers.refresh_outdoor.fetch_outdoor", side_effect=_side_effect),
    ):
        result = handler({})

    assert len(result["errors"]) == 1
    assert "OutdoorFetchError" in result["errors"][0]
    assert result["status"] == "partial"


def test_rooms_scan_failure_returns_failed_status():
    """A rooms table scan failure should return status=failed."""
    rooms = MagicMock()
    rooms.scan_all_rooms.side_effect = Exception("connection refused")

    with (
        patch("infrastructure.backend.handlers.refresh_outdoor.RoomsTable", return_value=rooms),
        patch("infrastructure.backend.handlers.refresh_outdoor.OutdoorTable", return_value=MagicMock()),
    ):
        result = handler({})

    assert result["status"] == "failed"
    assert result["refreshed_cells"] == 0
    assert len(result["errors"]) == 1


def test_all_cells_fail_returns_failed_status(mock_rooms_table, mock_outdoor_table):
    with (
        patch("infrastructure.backend.handlers.refresh_outdoor.RoomsTable", return_value=mock_rooms_table),
        patch("infrastructure.backend.handlers.refresh_outdoor.OutdoorTable", return_value=mock_outdoor_table),
        patch(
            "infrastructure.backend.handlers.refresh_outdoor.fetch_outdoor",
            side_effect=OutdoorFetchError("all fail", 0, 0),
        ),
    ):
        result = handler({})

    assert result["status"] == "failed"
    assert result["refreshed_cells"] == 0
    assert len(result["errors"]) >= 1


def test_duplicate_grid_cells_deduped(mock_outdoor_table):
    """Two rooms in the same grid cell should only trigger one fetch."""
    rooms = MagicMock()
    # Both rooms are within the same 0.1° cell.
    rooms.scan_all_rooms.return_value = [
        _make_room(19.07, 72.87, "room-01"),
        _make_room(19.08, 72.88, "room-02"),
    ]
    fetch_calls = []

    def _track_fetch(lat, lon, hours=25):
        fetch_calls.append((lat, lon))
        return _mock_outdoor_data(lat, lon, hours)

    with (
        patch("infrastructure.backend.handlers.refresh_outdoor.RoomsTable", return_value=rooms),
        patch("infrastructure.backend.handlers.refresh_outdoor.OutdoorTable", return_value=mock_outdoor_table),
        patch("infrastructure.backend.handlers.refresh_outdoor.fetch_outdoor", side_effect=_track_fetch),
    ):
        result = handler({})

    assert len(fetch_calls) == 1
    assert result["refreshed_cells"] == 1


def test_cap_at_20_cells(mock_outdoor_table):
    """More than 20 unique cells: only 20 are fetched, the rest are skipped."""
    rooms_data = [_make_room(float(i), float(i), f"room-{i}") for i in range(25)]
    rooms = MagicMock()
    rooms.scan_all_rooms.return_value = rooms_data

    with (
        patch("infrastructure.backend.handlers.refresh_outdoor.RoomsTable", return_value=rooms),
        patch("infrastructure.backend.handlers.refresh_outdoor.OutdoorTable", return_value=mock_outdoor_table),
        patch("infrastructure.backend.handlers.refresh_outdoor.fetch_outdoor", side_effect=_mock_outdoor_data),
    ):
        result = handler({})

    assert result["refreshed_cells"] <= 20
    assert result["skipped"] >= 5
