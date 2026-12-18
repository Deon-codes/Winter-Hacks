"""Member 3 (Deon) — Lambda handler for PUT /rooms/{id}.

Validates the request using Member 1's authoritative Room Pydantic model, then
stores the validated room in DynamoDB.

Member 1's Room schema is imported read-only via ``aeroguard.schemas.room``.
It is never modified here.
"""

from __future__ import annotations

import json
import os
from typing import Any

from infrastructure.backend.db.rooms import (
    RoomLimitError,
    RoomOwnershipError,
    RoomsTable,
)


def _response(status: int, body: Any) -> dict:
    return {
        "statusCode": status,
        "headers": {"Content-Type": "application/json"},
        "body": json.dumps(body, default=str),
    }


def _extract_path_id(event: dict) -> str | None:
    path_params = event.get("pathParameters") or {}
    return path_params.get("id") or path_params.get("roomId")


def _validation_error_details(exc: Any) -> list[dict]:
    """Convert a Pydantic ValidationError into a list of field error dicts."""
    details: list[dict] = []
    for err in exc.errors():
        loc = ".".join(str(p) for p in err.get("loc", ()))
        details.append({"field": loc, "message": err.get("msg", ""), "type": err.get("type", "")})
    return details


def handler(event: dict, context: Any = None) -> dict:
    """Lambda entry point for PUT /rooms/{id}.

    Auth
    ----
    ``x-aeroguard-key`` header checked against env var ``AEROGUARD_API_KEY``.
    Returns 401 on mismatch, 503 if the env var is not configured.

    Device identity
    ---------------
    ``x-device-id`` header is required; used as ``owner_id`` for DynamoDB
    ownership enforcement.

    Validation
    ----------
    Uses Member 1's ``aeroguard.schemas.room.Room.model_validate()`` for full
    contract validation.  Validation errors are returned as structured 422
    responses with per-field detail so the frontend can surface them.
    """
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
        return _response(400, {"error": "bad_request", "message": "Missing required header: x-device-id."})

    # --- Parse body ---
    raw_body = event.get("body") or "{}"
    try:
        room_dict = json.loads(raw_body) if isinstance(raw_body, str) else dict(raw_body)
    except (json.JSONDecodeError, TypeError) as exc:
        return _response(400, {"error": "invalid_json", "message": str(exc)})

    if not isinstance(room_dict, dict):
        return _response(400, {"error": "bad_request", "message": "Request body must be a JSON object."})

    # --- Path ID must match body ID ---
    path_id = _extract_path_id(event)
    if path_id and room_dict.get("id") != path_id:
        return _response(400, {
            "error": "bad_request",
            "message": f"Path id {path_id!r} does not match body id {room_dict.get('id')!r}.",
        })

    # --- Full schema validation via Member 1's Room model (read-only import) ---
    try:
        from aeroguard.schemas.room import Room  # type: ignore[import]
        from pydantic import ValidationError

        Room.model_validate(room_dict)
    except ImportError:
        # Engine not installed in this environment — fall back to presence check.
        required = {"id", "volume_m3", "occupants", "window", "envelope",
                    "heater", "comfort_floor_c", "location", "wake_time", "tariff_per_kwh"}
        missing = required - room_dict.keys()
        if missing:
            return _response(422, {
                "error": "validation_error",
                "message": f"Missing required fields: {sorted(missing)}",
                "details": [],
            })
    except Exception as exc:
        # Catch Pydantic ValidationError (can't name it without the import succeeding)
        try:
            details = _validation_error_details(exc)
        except Exception:
            details = []
        return _response(422, {
            "error": "validation_error",
            "message": "Room data failed schema validation.",
            "details": details,
        })

    # --- Persist ---
    try:
        stored = RoomsTable().put_room(room_dict, owner_id)
    except RoomLimitError as exc:
        return _response(409, {"error": "room_limit_exceeded", "message": str(exc)})
    except RoomOwnershipError as exc:
        return _response(403, {"error": "forbidden", "message": str(exc)})
    except Exception as exc:  # noqa: BLE001
        return _response(500, {"error": "internal_error", "message": str(exc)})

    return _response(200, stored)
