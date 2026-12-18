"""Member 3 (Deon) — DynamoDB access layer for the AeroGuard v2 Plans table.

Table layout
------------
PK = ``ROOM#<room_id>``
SK = ``PLAN#<generated_at_iso>#<plan_id>``

Sort-key ordering lets us retrieve the latest plan with a Limit=1 descending
query at zero extra cost.

boto3 is imported lazily (inside methods) so the module can be imported
without AWS credentials.
"""

from __future__ import annotations

import uuid
from datetime import datetime, timezone
from typing import Any


class PlansTable:
    """DynamoDB access object for the Plans table.

    Parameters
    ----------
    table_name:
        DynamoDB table name (default ``"aeroguard-plans"``).
    region:
        AWS region (default ``"ap-south-1"``).
    profile:
        Optional AWS credential profile name.
    """

    def __init__(
        self,
        table_name: str = "aeroguard-plans",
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
        dynamodb = session.resource("dynamodb")
        return dynamodb.Table(self._table_name)

    @staticmethod
    def _pk(room_id: str) -> str:
        return f"ROOM#{room_id}"

    @staticmethod
    def _sk(generated_at_iso: str, plan_id: str) -> str:
        return f"PLAN#{generated_at_iso}#{plan_id}"

    @staticmethod
    def _now_iso() -> str:
        return datetime.now(timezone.utc).isoformat()

    # ------------------------------------------------------------------
    # Public methods
    # ------------------------------------------------------------------

    def put_plan(self, room_id: str, plan_dict: dict, owner_id: str) -> dict:
        """Store a plan and return the stored item (with ``plan_id`` added)."""
        plan_id = str(uuid.uuid4())
        generated_at = plan_dict.get("generated_at") or self._now_iso()
        # Normalise datetime objects to ISO strings.
        if isinstance(generated_at, datetime):
            generated_at = generated_at.isoformat()

        sk = self._sk(generated_at, plan_id)
        item: dict[str, Any] = {
            "PK": self._pk(room_id),
            "SK": sk,
            "plan_id": plan_id,
            "room_id": room_id,
            "owner_id": owner_id,
            "plan": plan_dict,
            "stored_at": self._now_iso(),
            "project": "aeroguard-v2",
            "env": "dev",
        }
        table = self._get_table()
        table.put_item(Item=item)
        return item

    def get_latest_plan(self, room_id: str, owner_id: str) -> dict | None:
        """Return the most recent plan for *room_id* owned by *owner_id*.

        Uses a descending key query limited to 1 item.  Returns ``None`` if no
        plans exist.
        """
        import boto3  # lazy import
        from boto3.dynamodb.conditions import Key

        table = self._get_table()
        response = table.query(
            KeyConditionExpression=Key("PK").eq(self._pk(room_id))
            & Key("SK").begins_with("PLAN#"),
            FilterExpression="owner_id = :oid",
            ExpressionAttributeValues={":oid": owner_id},
            ScanIndexForward=False,  # descending by SK
            Limit=1,
        )
        items = response.get("Items", [])
        return items[0] if items else None

    def list_plans(
        self, room_id: str, owner_id: str, limit: int = 10
    ) -> list[dict]:
        """Return up to *limit* plans for *room_id* in descending order."""
        from boto3.dynamodb.conditions import Key

        table = self._get_table()
        response = table.query(
            KeyConditionExpression=Key("PK").eq(self._pk(room_id))
            & Key("SK").begins_with("PLAN#"),
            FilterExpression="owner_id = :oid",
            ExpressionAttributeValues={":oid": owner_id},
            ScanIndexForward=False,
            Limit=limit,
        )
        return response.get("Items", [])
