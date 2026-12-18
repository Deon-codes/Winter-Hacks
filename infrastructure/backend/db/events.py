"""Member 3 (Deon) — DynamoDB access layer for the AeroGuard v2 Events table.

Table layout
------------
PK = ``ROOM#<room_id>``
SK = ``EVENT#<timestamp_iso>#<event_id>``

Events record notification delivery, user feedback, and system actions.
They are append-only: items are never updated after creation.

boto3 is imported lazily (inside methods) so this module can be imported
without AWS credentials present.
"""

from __future__ import annotations

import uuid
from datetime import datetime, timezone
from typing import Any, Literal


EventType = Literal[
    "notification_sent",
    "notification_failed",
    "plan_generated",
    "feedback_received",
    "room_created",
    "room_updated",
    "outdoor_refreshed",
]


class EventsTable:
    """DynamoDB access object for the Events table.

    Parameters
    ----------
    table_name:
        DynamoDB table name (default ``"aeroguard-events"``).
    region:
        AWS region (default ``"ap-south-1"``).
    profile:
        Optional AWS credential profile name.
    """

    def __init__(
        self,
        table_name: str = "aeroguard-events",
        region: str = "ap-south-1",
        profile: str | None = None,
    ) -> None:
        self._table_name = table_name
        self._region = region
        self._profile = profile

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
    def _pk(room_id: str) -> str:
        return f"ROOM#{room_id}"

    @staticmethod
    def _sk(timestamp_iso: str, event_id: str) -> str:
        return f"EVENT#{timestamp_iso}#{event_id}"

    @staticmethod
    def _now_iso() -> str:
        return datetime.now(timezone.utc).isoformat()

    # ------------------------------------------------------------------
    # Public methods
    # ------------------------------------------------------------------

    def put_event(
        self,
        room_id: str,
        event_type: str,
        payload: dict,
        owner_id: str,
    ) -> dict:
        """Append an event record for *room_id*.

        Parameters
        ----------
        room_id:
            Room the event belongs to.
        event_type:
            One of the ``EventType`` literals (or any string for extensibility).
        payload:
            Arbitrary event-specific data (notification details, feedback text,
            etc.).  Must be JSON-serialisable.
        owner_id:
            Device/user identifier for audit purposes.

        Returns
        -------
        dict
            The item written to DynamoDB, including ``event_id`` and
            ``timestamp``.
        """
        event_id = str(uuid.uuid4())
        timestamp = self._now_iso()
        item: dict[str, Any] = {
            "PK": self._pk(room_id),
            "SK": self._sk(timestamp, event_id),
            "event_id": event_id,
            "room_id": room_id,
            "owner_id": owner_id,
            "event_type": event_type,
            "timestamp": timestamp,
            "payload": payload,
            "project": "aeroguard-v2",
            "env": "dev",
        }
        table = self._get_table()
        table.put_item(Item=item)
        return item

    def list_events(
        self,
        room_id: str,
        owner_id: str,
        event_type: str | None = None,
        limit: int = 20,
    ) -> list[dict]:
        """Return recent events for *room_id* in descending order.

        Parameters
        ----------
        room_id:
            Filter to this room.
        owner_id:
            Only return events owned by this device.
        event_type:
            Optional filter by event type.
        limit:
            Maximum items to return.
        """
        from boto3.dynamodb.conditions import Attr, Key  # lazy import

        table = self._get_table()
        filter_expr = Attr("owner_id").eq(owner_id)
        if event_type is not None:
            filter_expr = filter_expr & Attr("event_type").eq(event_type)

        response = table.query(
            KeyConditionExpression=Key("PK").eq(self._pk(room_id))
            & Key("SK").begins_with("EVENT#"),
            FilterExpression=filter_expr,
            ScanIndexForward=False,
            Limit=limit,
        )
        return response.get("Items", [])

    def get_feedback_summary(self, room_id: str, owner_id: str) -> dict:
        """Return counts of feedback events for *room_id*.

        Returns
        -------
        dict with keys ``total``, ``helpful``, ``not_helpful``.
        """
        events = self.list_events(room_id, owner_id, event_type="feedback_received", limit=100)
        total = len(events)
        helpful = sum(1 for e in events if e.get("payload", {}).get("helpful") is True)
        not_helpful = sum(1 for e in events if e.get("payload", {}).get("helpful") is False)
        return {"total": total, "helpful": helpful, "not_helpful": not_helpful}
