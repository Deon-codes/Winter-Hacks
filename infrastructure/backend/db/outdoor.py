"""Member 3 (Deon) — DynamoDB access layer for the AeroGuard v2 Outdoor table.

Table layout
------------
PK = ``CELL#<grid_cell_key>``
SK = ``VALID#<fetched_at_iso>``

A TTL attribute ``expires_at`` (Unix epoch int) allows DynamoDB to auto-expire
old records.  Default TTL is 25 hours — one full forecast horizon plus an hour
of overlap to handle the rare case where a plan request arrives just as fresh
data is being written.

boto3 is imported lazily (inside methods) so this module can be imported
without AWS credentials present.
"""

from __future__ import annotations

from datetime import datetime, timedelta, timezone
from typing import Any


_DEFAULT_TTL_HOURS = 25


class OutdoorTable:
    """DynamoDB access object for the Outdoor table.

    Parameters
    ----------
    table_name:
        DynamoDB table name (default ``"aeroguard-outdoor"``).
    region:
        AWS region (default ``"ap-south-1"``).
    profile:
        Optional AWS credential profile name.
    ttl_hours:
        How many hours before a record is eligible for DynamoDB TTL expiry.
    """

    def __init__(
        self,
        table_name: str = "aeroguard-outdoor",
        region: str = "ap-south-1",
        profile: str | None = None,
        ttl_hours: int = _DEFAULT_TTL_HOURS,
    ) -> None:
        self._table_name = table_name
        self._region = region
        self._profile = profile
        self._ttl_hours = ttl_hours

    # ------------------------------------------------------------------
    # Private helpers
    # ------------------------------------------------------------------

    def _get_table(self) -> Any:
        import boto3  # lazy import

        session_kwargs: dict[str, Any] = {"region_name": self._region}
        if self._profile:
            session_kwargs["profile_name"] = self._profile
        session = boto3.Session(**session_kwargs)
        return session.resource("dynamodb").Table(self._table_name)

    @staticmethod
    def _pk(cell_key: str) -> str:
        return f"CELL#{cell_key}"

    @staticmethod
    def _sk(fetched_at: str) -> str:
        return f"VALID#{fetched_at}"

    def _ttl_epoch(self, fetched_at: str) -> int:
        """Unix epoch for TTL = fetched_at + ttl_hours."""
        try:
            dt = datetime.fromisoformat(fetched_at.replace("Z", "+00:00"))
        except ValueError:
            dt = datetime.now(timezone.utc)
        expires = dt + timedelta(hours=self._ttl_hours)
        return int(expires.timestamp())

    # ------------------------------------------------------------------
    # Public methods
    # ------------------------------------------------------------------

    def put_outdoor(self, cell_key: str, outdoor: dict) -> dict:
        """Persist an outdoor fetch result for *cell_key*.

        Parameters
        ----------
        cell_key:
            Grid-cell key from ``open_meteo.grid_cell_key()``.
        outdoor:
            Dict returned by ``open_meteo.fetch_outdoor()``.  Must contain
            at least ``fetched_at``, ``outdoor_temp_c``, ``outdoor_pm25_ugm3``,
            ``timestamps``.

        Returns
        -------
        dict
            The item that was written to DynamoDB.
        """
        fetched_at = outdoor.get("fetched_at") or datetime.now(timezone.utc).isoformat()
        item: dict[str, Any] = {
            "PK": self._pk(cell_key),
            "SK": self._sk(fetched_at),
            "cell_key": cell_key,
            "fetched_at": fetched_at,
            "source": outdoor.get("source", "open-meteo"),
            "resolution_hours": str(outdoor.get("resolution_hours", 1.0)),
            "valid_hours": int(outdoor.get("valid_hours", 0)),
            "outdoor_temp_c": outdoor.get("outdoor_temp_c", []),
            "outdoor_pm25_ugm3": outdoor.get("outdoor_pm25_ugm3", []),
            "timestamps": outdoor.get("timestamps", []),
            "expires_at": self._ttl_epoch(fetched_at),
            "project": "aeroguard-v2",
            "env": "dev",
        }
        table = self._get_table()
        table.put_item(Item=item)
        return item

    def get_latest(self, cell_key: str) -> dict | None:
        """Return the most recent outdoor record for *cell_key*.

        Uses a descending sort-key query limited to 1 item.  Returns ``None``
        if no records exist or if the latest record is expired.
        """
        from boto3.dynamodb.conditions import Key  # lazy import

        table = self._get_table()
        response = table.query(
            KeyConditionExpression=Key("PK").eq(self._pk(cell_key))
            & Key("SK").begins_with("VALID#"),
            ScanIndexForward=False,
            Limit=1,
        )
        items = response.get("Items", [])
        if not items:
            return None
        item = items[0]
        # Respect TTL: treat record as absent if already expired.
        expires_at = item.get("expires_at")
        if expires_at is not None:
            now_epoch = int(datetime.now(timezone.utc).timestamp())
            if int(expires_at) < now_epoch:
                return None
        return item

    def list_recent(self, cell_key: str, limit: int = 5) -> list[dict]:
        """Return up to *limit* recent records for *cell_key* in descending order."""
        from boto3.dynamodb.conditions import Key  # lazy import

        table = self._get_table()
        response = table.query(
            KeyConditionExpression=Key("PK").eq(self._pk(cell_key))
            & Key("SK").begins_with("VALID#"),
            ScanIndexForward=False,
            Limit=limit,
        )
        return response.get("Items", [])
