"""Member 3 (Deon) — DynamoDB access layer for the AeroGuard v2 Rooms table.

Table layout
------------
PK = ``ROOM#<id>``
SK = ``PROFILE``

All items carry ``project`` and ``env`` tags as item attributes.  Internal
fields ``owner_id``, ``updated_at``, and ``notification_state`` are stored
alongside the Room contract dict but are not part of Member 1's Room schema.

boto3 is imported lazily (inside methods) so this module can be imported
without AWS credentials present.

Scan limitation
---------------
``list_rooms`` and ``scan_all_rooms`` use a DynamoDB Scan with a
FilterExpression.  Scan reads the entire table before filtering, which means:

- Read cost scales with total table size, not result set size.
- At the development cap of 20 rooms across all owners this is negligible
  (< 1 RCU total).
- If the product grows beyond ~1,000 rooms, a GSI on ``owner_id`` with PK
  ``owner_id`` and SK ``ROOM#<id>`` would replace the scan with a cheap Query.
  That GSI does not exist yet; add it in the CDK stack when room counts grow.
"""

from __future__ import annotations

from datetime import datetime, timezone
from typing import Any


# ---------------------------------------------------------------------------
# Custom exceptions
# ---------------------------------------------------------------------------

class RoomNotFoundError(Exception):
    """Raised when a requested room does not exist in the table."""


class RoomOwnershipError(Exception):
    """Raised when the caller does not own the requested room."""


class RoomLimitError(Exception):
    """Raised when an owner already has the maximum number of rooms."""


_MAX_ROOMS_PER_OWNER = 20


class RoomsTable:
    """DynamoDB access object for the Rooms table.

    Parameters
    ----------
    table_name:
        DynamoDB table name (default ``"aeroguard-rooms"``).
    region:
        AWS region (default ``"ap-south-1"``).
    profile:
        Optional AWS credential profile name.
    """

    def __init__(
        self,
        table_name: str = "aeroguard-rooms",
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
        import boto3  # lazy import — no AWS calls during module import

        session_kwargs: dict[str, Any] = {"region_name": self._region}
        if self._profile:
            session_kwargs["profile_name"] = self._profile
        session = boto3.Session(**session_kwargs)
        dynamodb = session.resource("dynamodb")
        return dynamodb.Table(self._table_name)

    @staticmethod
    def _pk(room_id: str) -> str:
        return f"ROOM#{room_id}"

    @staticmethod
    def _now_iso() -> str:
        return datetime.now(timezone.utc).isoformat()

    def _build_item(self, room_dict: dict, owner_id: str) -> dict:
        room_id = room_dict["id"]
        item: dict[str, Any] = {
            "PK": self._pk(room_id),
            "SK": "PROFILE",
            "room": room_dict,
            "owner_id": owner_id,
            "updated_at": self._now_iso(),
            "notification_state": {},
            "project": "aeroguard-v2",
            "env": "dev",
        }
        return item

    # ------------------------------------------------------------------
    # Public methods
    # ------------------------------------------------------------------

    def put_room(self, room_dict: dict, owner_id: str) -> dict:
        """Write a room to DynamoDB.

        Validates that the owner has not exceeded the 20-room limit before
        writing.  Returns the stored item dict.

        Raises
        ------
        RoomLimitError
            If the owner already has ``_MAX_ROOMS_PER_OWNER`` rooms.
        """
        existing = self.list_rooms(owner_id)
        room_id = room_dict.get("id", "")
        already_owns = any(r.get("room", {}).get("id") == room_id for r in existing)
        if not already_owns and len(existing) >= _MAX_ROOMS_PER_OWNER:
            raise RoomLimitError(
                f"Owner {owner_id!r} already has {_MAX_ROOMS_PER_OWNER} rooms."
            )

        table = self._get_table()
        item = self._build_item(room_dict, owner_id)
        table.put_item(Item=item)
        return item

    def get_room(self, room_id: str, owner_id: str) -> dict | None:
        """Fetch a room by ID.

        Returns ``None`` if not found.  Raises ``RoomOwnershipError`` if the
        item exists but belongs to a different owner.
        """
        table = self._get_table()
        response = table.get_item(Key={"PK": self._pk(room_id), "SK": "PROFILE"})
        item = response.get("Item")
        if item is None:
            return None
        if item.get("owner_id") != owner_id:
            raise RoomOwnershipError(
                f"Room {room_id!r} is not owned by {owner_id!r}."
            )
        return item

    def list_rooms(self, owner_id: str) -> list[dict]:
        """Return all rooms belonging to *owner_id*."""
        table = self._get_table()
        # Query is not feasible without a GSI on owner_id; use scan with filter.
        response = table.scan(
            FilterExpression="owner_id = :oid",
            ExpressionAttributeValues={":oid": owner_id},
        )
        items: list[dict] = response.get("Items", [])
        # Handle pagination.
        while "LastEvaluatedKey" in response:
            response = table.scan(
                FilterExpression="owner_id = :oid",
                ExpressionAttributeValues={":oid": owner_id},
                ExclusiveStartKey=response["LastEvaluatedKey"],
            )
            items.extend(response.get("Items", []))
        return items

    def delete_room(self, room_id: str, owner_id: str) -> bool:
        """Delete a room.  Returns ``True`` if deleted, ``False`` if not found.

        Raises ``RoomOwnershipError`` if the room exists but is owned by
        someone else.
        """
        item = self.get_room(room_id, owner_id)
        if item is None:
            return False
        table = self._get_table()
        table.delete_item(Key={"PK": self._pk(room_id), "SK": "PROFILE"})
        return True

    def scan_all_rooms(self) -> list[dict]:
        """Return every room record regardless of owner.

        Used by the hourly outdoor refresh scheduler which needs to build a
        deduplicated list of grid cells from all rooms.  Application handlers
        must use ``list_rooms(owner_id)`` instead.

        See module docstring for the scan limitation note.
        """
        table = self._get_table()
        items: list[dict] = []
        response = table.scan()
        items.extend(response.get("Items", []))
        while "LastEvaluatedKey" in response:
            response = table.scan(ExclusiveStartKey=response["LastEvaluatedKey"])
            items.extend(response.get("Items", []))
        return items
