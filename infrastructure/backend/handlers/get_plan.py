"""Member 3 (Deon) — Lambda handler for GET /rooms/{id}/plan.

Returns the most recent plan for the given room.  Returns 404 when no plan
exists yet.
"""

from __future__ import annotations

import json
import os
from typing import Any

from infrastructure.backend.db.plans import PlansTable
from infrastructure.backend.db.rooms import RoomNotFoundError, RoomOwnershipError, RoomsTable


def _response(status: int, body: Any) -> dict:
    return {
        "statusCode": status,
        "headers": {"Content-Type": "application/json"},
        "body": json.dumps(body, default=str),
    }


def _extract_path_id(event: dict) -> str | None:
    path_params = event.get("pathParameters") or {}
    return path_params.get("id") or path_params.get("roomId")


def handler(event: dict, context: Any = None) -> dict:
    """Lambda entry point for GET /rooms/{id}/plan."""
    headers: dict[str, str] = {
        k.lower(): v for k, v in (event.get("headers") or {}).items()
    }

    # --- Auth ---
    api_key_env = os.environ.get("AEROGUARD_API_KEY")
    if not api_key_env:
        return _response(503, {"error": "service_unavailable", "message": "API key not configured."})

    provided_key = headers.get("x-aeroguard-key", "")
    if provided_key != api_key_env:
        return _response(401, {"error": "unauthorized", "message": "Invalid or missing API key."})

    # --- Device identity ---
    owner_id = headers.get("x-device-id", "").strip()
    if not owner_id:
        return _response(
            400,
            {"error": "bad_request", "message": "Missing required header: x-device-id."},
        )

    # --- Path param ---
    room_id = _extract_path_id(event)
    if not room_id:
        return _response(400, {"error": "bad_request", "message": "Missing room id in path."})

    # --- Fetch room (ownership check) ---
    try:
        room_item = RoomsTable().get_room(room_id, owner_id)
    except RoomOwnershipError as exc:
        return _response(403, {"error": "forbidden", "message": str(exc)})
    except Exception as exc:  # noqa: BLE001
        return _response(500, {"error": "internal_error", "message": str(exc)})

    if room_item is None:
        return _response(404, {"error": "not_found", "message": f"Room {room_id!r} not found."})

    # --- Fetch latest plan ---
    try:
        plan_item = PlansTable().get_latest_plan(room_id, owner_id)
    except Exception as exc:  # noqa: BLE001
        return _response(500, {"error": "internal_error", "message": str(exc)})

    if plan_item is None:
        return _response(
            404,
            {
                "error": "no_plan",
                "message": "No plan available for this room. Submit a plan request first.",
            },
        )

    return _response(200, plan_item)
