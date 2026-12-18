"""Member 3 (Deon) — tests for infrastructure/backend/db/outdoor.py."""

from __future__ import annotations

from datetime import datetime, timedelta, timezone
from unittest.mock import MagicMock, patch

import pytest

from infrastructure.backend.db.outdoor import OutdoorTable


def _make_outdoor(fetched_at: str | None = None) -> dict:
    return {
        "outdoor_temp_c": [-5.0, -4.5, -4.0],
        "outdoor_pm25_ugm3": [15.0, 14.5, 14.0],
        "timestamps": [
            "2026-01-15T00:00:00+00:00",
            "2026-01-15T01:00:00+00:00",
            "2026-01-15T02:00:00+00:00",
        ],
        "fetched_at": fetched_at or "2026-01-15T00:00:00+00:00",
        "source": "open-meteo",
        "resolution_hours": 1.0,
        "valid_hours": 3,
    }


@pytest.fixture()
def mock_table():
    """Return a mocked DynamoDB Table object."""
    table = MagicMock()
    table.put_item.return_value = {}
    return table


@pytest.fixture()
def outdoor_repo(mock_table):
    repo = OutdoorTable()
    with patch.object(repo, "_get_table", return_value=mock_table):
        yield repo, mock_table


def test_put_outdoor_calls_put_item(outdoor_repo):
    repo, mock_table = outdoor_repo
    outdoor = _make_outdoor()
    item = repo.put_outdoor("19.1,72.9", outdoor)

    mock_table.put_item.assert_called_once()
    call_kwargs = mock_table.put_item.call_args[1]
    written = call_kwargs["Item"]
    assert written["PK"] == "CELL#19.1,72.9"
    assert written["SK"].startswith("VALID#2026-01-15")
    assert written["source"] == "open-meteo"
    assert written["valid_hours"] == 3
    assert written["project"] == "aeroguard-v2"


def test_put_outdoor_sets_ttl(outdoor_repo):
    repo, _ = outdoor_repo
    outdoor = _make_outdoor("2026-01-15T00:00:00+00:00")
    item = repo.put_outdoor("0.0,0.0", outdoor)
    expected_dt = datetime(2026, 1, 15, tzinfo=timezone.utc) + timedelta(hours=25)
    assert item["expires_at"] == int(expected_dt.timestamp())


def test_put_outdoor_stores_arrays(outdoor_repo):
    repo, mock_table = outdoor_repo
    outdoor = _make_outdoor()
    repo.put_outdoor("19.1,72.9", outdoor)
    item = mock_table.put_item.call_args[1]["Item"]
    assert item["outdoor_temp_c"] == [-5.0, -4.5, -4.0]
    assert item["outdoor_pm25_ugm3"] == [15.0, 14.5, 14.0]


def test_get_latest_returns_item(outdoor_repo):
    repo, mock_table = outdoor_repo
    stored = {
        "PK": "CELL#19.1,72.9",
        "SK": "VALID#2026-01-15T00:00:00+00:00",
        "fetched_at": "2026-01-15T00:00:00+00:00",
        "expires_at": int((datetime.now(timezone.utc) + timedelta(hours=24)).timestamp()),
    }
    mock_table.query.return_value = {"Items": [stored]}
    result = repo.get_latest("19.1,72.9")
    assert result is not None
    assert result["PK"] == "CELL#19.1,72.9"


def test_get_latest_returns_none_when_empty(outdoor_repo):
    repo, mock_table = outdoor_repo
    mock_table.query.return_value = {"Items": []}
    assert repo.get_latest("0.0,0.0") is None


def test_get_latest_returns_none_when_expired(outdoor_repo):
    repo, mock_table = outdoor_repo
    expired_item = {
        "PK": "CELL#0.0,0.0",
        "SK": "VALID#old",
        "expires_at": int((datetime.now(timezone.utc) - timedelta(hours=1)).timestamp()),
    }
    mock_table.query.return_value = {"Items": [expired_item]}
    assert repo.get_latest("0.0,0.0") is None


def test_list_recent_returns_items(outdoor_repo):
    repo, mock_table = outdoor_repo
    items = [{"PK": f"CELL#x", "SK": f"VALID#{i}"} for i in range(3)]
    mock_table.query.return_value = {"Items": items}
    result = repo.list_recent("x", limit=3)
    assert len(result) == 3


def test_pk_format():
    repo = OutdoorTable()
    assert repo._pk("19.1,72.9") == "CELL#19.1,72.9"


def test_sk_format():
    repo = OutdoorTable()
    assert repo._sk("2026-01-15T00:00:00+00:00").startswith("VALID#2026")
