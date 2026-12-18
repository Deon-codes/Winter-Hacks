"""Member 3 (Deon) — Lambda handler for POST /rooms/{id}/feedback.

Records user feedback on a plan (helpful / not helpful, optional comment).
Writes to the Events table as an event of type ``feedback_received``.
"""

from __future__ import annotations

import json
import os
from typing import Any

from infrastructure.backend.db.events import EventsTable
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
    """Lambda entry point for POST /rooms/{id}/feedback.

    Request body
    ------------
    ::

        {
          "plan_id": "uuid",          // required: which plan this feedback is for
          "helpful": true | false,    // required
          "comment": "optional text"  // optional, max 500 chars
        }

    Auth
    ----
    Same as other handlers: ``x-aeroguard-key`` + ``x-device-id``.
    """
    headers: dict[str, str] = {
        k.lower(): v for k, v in (event.get("headers") or {}).items()
    }

    # --- Auth ---
    api_key_env = os.environ.get("AEROGUARD_API_KEY")
    if not api_key_env:
        return _response(503, {"error": "service_unavailable", "message": "API key not configured."})
    if headers.get("x-aeroguard-key", "") != api_key_env:
        return _response(401, {"error": "unauthorized", "message": "Invalid or missing API key."})

    owner_id = headers.get("x-device-id", "").strip()
    if not owner_id:
        return _response(400, {"error": "bad_request", "message": "Missing required header: x-device-id."})

    # --- Path param ---
    room_id = _extract_path_id(event)
    if not room_id:
        return _response(400, {"error": "bad_request", "message": "Room ID missing from path."})

    # --- Parse body ---
    raw_body = event.get("body") or "{}"
    try:
        body = json.loads(raw_body) if isinstance(raw_body, str) else dict(raw_body)
    except (json.JSONDecodeError, TypeError) as exc:
        return _response(400, {"error": "invalid_json", "message": str(exc)})

    plan_id = body.get("plan_id")
    helpful = body.get("helpful")
    comment = body.get("comment", "")

    if plan_id is None:
        return _response(400, {"error": "bad_request", "message": "Field 'plan_id' is required."})
    if helpful is None or not isinstance(helpful, bool):
        return _response(400, {"error": "bad_request", "message": "Field 'helpful' must be true or false."})
    if comment and len(str(comment)) > 500:
        return _response(400, {"error": "bad_request", "message": "Comment must be 500 characters or fewer."})

    # --- Verify room ownership ---
    try:
        room = RoomsTable().get_room(room_id, owner_id)
        if room is None:
            return _response(404, {"error": "not_found", "message": f"Room {room_id!r} not found."})
    except RoomOwnershipError as exc:
        return _response(403, {"error": "forbidden", "message": str(exc)})
    except Exception as exc:  # noqa: BLE001
        return _response(500, {"error": "internal_error", "message": str(exc)})

    # --- Record event ---
    try:
        event_item = EventsTable().put_event(
            room_id=room_id,
            event_type="feedback_received",
            payload={"plan_id": plan_id, "helpful": helpful, "comment": comment},
            owner_id=owner_id,
        )
    except Exception as exc:  # noqa: BLE001
        return _response(500, {"error": "internal_error", "message": str(exc)})

    return _response(201, {
        "event_id": event_item["event_id"],
        "room_id": room_id,
        "plan_id": plan_id,
        "helpful": helpful,
        "recorded_at": event_item["timestamp"],
    })
