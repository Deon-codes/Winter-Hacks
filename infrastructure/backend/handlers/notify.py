"""Member 3 (Deon) — Lambda handler for plan notification delivery.

Receives a room_id and a Plan dict from Step Functions, formats a notification
message using the explanation templates, records a ``notification_sent`` event,
and logs the notification content.

Production deployment would integrate Amazon SES or SNS; for the hackathon
this handler logs the notification and records the event for audit purposes.

Error handling
--------------
- If the room or plan is missing, returns a structured error so Step Functions
  can retry or branch.
- If the notification cannot be formatted, logs the error and returns failure.
- DynamoDB write failures are logged but do not fail the handler — the plan
  has already been delivered to the user via GET /rooms/{id}/plan.
"""

from __future__ import annotations

import logging
import os
from datetime import datetime, timezone
from typing import Any

from infrastructure.backend.db.events import EventsTable
from infrastructure.backend.db.rooms import RoomsTable
from infrastructure.backend.explanation.templates import format_explanation

logger = logging.getLogger(__name__)

_REGION = os.environ.get("AWS_REGION", "ap-south-1")
_ROOMS_TABLE = os.environ.get("ROOMS_TABLE_NAME", "aeroguard-rooms")
_EVENTS_TABLE = os.environ.get("EVENTS_TABLE_NAME", "aeroguard-events")


def handler(event: dict, context: Any = None) -> dict:
    """Step Functions entry point for plan notification delivery.

    Expected input from Step Functions:
    -----------------------------------
    {
        "room_id": "...",
        "plan": {<Plan dict>},
        "owner_id": "...",
        "generated_at": "..."
    }

    Returns
    -------
    dict with keys:
    - ``status``: ``"sent"`` or ``"failed"``.
    - ``room_id``: echoed from input.
    - ``notification_id``: UUID for the sent event (if successful).
    - ``error``: error message (if failed).
    """
    room_id = event.get("room_id")
    plan_dict = event.get("plan")
    owner_id = event.get("owner_id")
    generated_at = event.get("generated_at")

    if not room_id or not plan_dict or not owner_id:
        err = "Missing required fields: room_id, plan, owner_id"
        logger.error("notify: %s", err)
        return {"status": "failed", "room_id": room_id, "error": err}

    # --- Connect to DynamoDB tables ---
    try:
        rooms_table = RoomsTable(table_name=_ROOMS_TABLE, region=_REGION)
        events_table = EventsTable(table_name=_EVENTS_TABLE, region=_REGION)
    except Exception as exc:  # noqa: BLE001
        err_msg = f"{type(exc).__name__}: {exc}"
        logger.error("notify: failed to connect to DynamoDB: %s", err_msg)
        return {
            "status": "failed",
            "room_id": room_id,
            "error": f"DynamoDB connection failed: {err_msg}",
        }

    # --- Fetch the room profile ---
    try:
        room_item = rooms_table.get_room(room_id, owner_id)
    except Exception as exc:  # noqa: BLE001
        err_msg = f"{type(exc).__name__}: {exc}"
        logger.error("notify: failed to fetch room %s: %s", room_id, err_msg)
        return {
            "status": "failed",
            "room_id": room_id,
            "error": f"Room fetch failed: {err_msg}",
        }

    room_dict = room_item.get("room", {})
    room_name = room_dict.get("id", room_id)

    # --- Format notification message ---
    try:
        explanation = format_explanation(plan_dict, room_dict)
        
        # Build a readable notification from the explanation components.
        notification_lines = [
            explanation["summary"],
            "",
            "Actions:",
        ]
        notification_lines.extend(f"  • {line}" for line in explanation["action_lines"])
        notification_lines.append("")
        notification_lines.append("Expected outcomes:")
        notification_lines.extend(f"  • {line}" for line in explanation["metric_lines"])
        notification_lines.append("")
        notification_lines.append(explanation["confidence_note"])
        
        notification_text = "\n".join(notification_lines)
        metrics = plan_dict.get("metrics", {})
    except Exception as exc:  # noqa: BLE001
        err_msg = f"{type(exc).__name__}: {exc}"
        logger.error("notify: failed to format notification for room %s: %s", room_id, err_msg)
        return {
            "status": "failed",
            "room_id": room_id,
            "error": f"Notification formatting failed: {err_msg}",
        }

    # --- Log the notification (production: send via SES) ---
    logger.info(
        "notify: room=%s owner=%s generated_at=%s\n%s",
        room_id,
        owner_id,
        generated_at,
        notification_text,
    )

    # --- Record notification_sent event ---
    try:
        event_item = events_table.put_event(
            room_id=room_id,
            event_type="notification_sent",
            payload={
                "plan_generated_at": generated_at,
                "notification_text": notification_text,
                "channel": "log",  # future: "email" or "sns"
                "metrics_summary": {
                    "energy_kwh": metrics.get("energy_kwh"),
                    "cost": metrics.get("cost"),
                    "co2_hours": metrics.get("hours_co2_above_1000"),
                },
            },
            owner_id=owner_id,
        )
        notification_id = event_item.get("event_id")
    except Exception as exc:  # noqa: BLE001
        # Event recording failure is not fatal — the plan is already accessible
        # via GET /rooms/{id}/plan.
        err_msg = f"{type(exc).__name__}: {exc}"
        logger.warning(
            "notify: event recording failed for room %s, notification still sent: %s",
            room_id,
            err_msg,
        )
        # Return success because the notification was logged.
        return {
            "status": "sent",
            "room_id": room_id,
            "notification_id": None,
            "event_recording_error": err_msg,
        }

    return {
        "status": "sent",
        "room_id": room_id,
        "notification_id": notification_id,
    }
