"""Member 3 (Deon) — tests for infrastructure/backend/db/events.py."""

from __future__ import annotations

from unittest.mock import MagicMock, patch

import pytest

from infrastructure.backend.db.events import EventsTable


@pytest.fixture()
def mock_table():
    table = MagicMock()
    table.put_item.return_value = {}
    return table


@pytest.fixture()
def events_repo(mock_table):
    repo = EventsTable()
    with patch.object(repo, "_get_table", return_value=mock_table):
        yield repo, mock_table


def test_put_event_writes_item(events_repo):
    repo, mock_table = events_repo
    item = repo.put_event(
        room_id="room-01",
        event_type="notification_sent",
        payload={"channel": "email"},
        owner_id="device-abc",
    )
    mock_table.put_item.assert_called_once()
    assert item["room_id"] == "room-01"
    assert item["event_type"] == "notification_sent"
    assert item["owner_id"] == "device-abc"
    assert "event_id" in item
    assert "timestamp" in item
    assert item["project"] == "aeroguard-v2"


def test_put_event_pk_sk_format(events_repo):
    repo, mock_table = events_repo
    item = repo.put_event("room-99", "plan_generated", {}, "dev-001")
    assert item["PK"] == "ROOM#room-99"
    assert item["SK"].startswith("EVENT#")
    assert item["event_id"] in item["SK"]


def test_put_event_payload_stored(events_repo):
    repo, mock_table = events_repo
    payload = {"plan_id": "abc-123", "helpful": True, "comment": "great"}
    item = repo.put_event("room-01", "feedback_received", payload, "dev")
    assert item["payload"]["plan_id"] == "abc-123"
    assert item["payload"]["helpful"] is True


def test_list_events_queries_pk(events_repo):
    repo, mock_table = events_repo
    mock_table.query.return_value = {"Items": []}
    result = repo.list_events("room-01", "dev-001")
    mock_table.query.assert_called_once()
    call_kwargs = mock_table.query.call_args[1]
    assert call_kwargs["ScanIndexForward"] is False


def test_list_events_returns_items(events_repo):
    repo, mock_table = events_repo
    mock_items = [
        {"PK": "ROOM#room-01", "SK": "EVENT#ts#id1", "event_type": "notification_sent"},
        {"PK": "ROOM#room-01", "SK": "EVENT#ts#id2", "event_type": "feedback_received"},
    ]
    mock_table.query.return_value = {"Items": mock_items}
    result = repo.list_events("room-01", "dev-001")
    assert len(result) == 2


def test_get_feedback_summary_counts(events_repo):
    repo, mock_table = events_repo
    mock_items = [
        {"payload": {"helpful": True}},
        {"payload": {"helpful": True}},
        {"payload": {"helpful": False}},
        {"payload": {}},  # no helpful field
    ]
    mock_table.query.return_value = {"Items": mock_items}
    summary = repo.get_feedback_summary("room-01", "dev")
    assert summary["total"] == 4
    assert summary["helpful"] == 2
    assert summary["not_helpful"] == 1


def test_pk_format():
    repo = EventsTable()
    assert repo._pk("room-abc") == "ROOM#room-abc"


def test_sk_contains_event_id():
    repo = EventsTable()
    sk = repo._sk("2026-01-15T00:00:00+00:00", "uuid-1234")
    assert sk == "EVENT#2026-01-15T00:00:00+00:00#uuid-1234"
