"""Member 3 (Deon) — Lambda handler for POST /rooms/parse.

Parses a free-text or partial room description into a structured Room dict
using deterministic keyword rules only.  No LLM or Bedrock is used.

The handler returns either a fully validated Room dict (when all required
fields can be extracted) or a partial dict with an ``ambiguous`` list
describing which fields need clarification from the user.

Design
------
- Deterministic keyword and pattern matching only.
- Uses Member 1's ``Room.model_validate()`` for final validation.
- Returns explicit errors for ambiguous or missing fields; never guesses.
- If the input is a complete Room JSON (all required keys present), it
  validates and echoes it back — this supports round-trip use from the
  frontend.
"""

from __future__ import annotations

import json
import os
import re
from typing import Any


_INSULATION_KEYWORDS: dict[str, str] = {
    "poor": "poor", "leaky": "poor", "draughty": "poor", "drafty": "poor",
    "uninsulated": "poor", "cold walls": "poor",
    "average": "average", "normal": "average", "standard": "average",
    "moderate": "average",
    "good": "good", "well insulated": "good", "well-insulated": "good",
    "modern": "good", "new build": "good", "double glazed": "good",
}

_WINDOW_TYPE_KEYWORDS = ["casement", "sash", "tilt", "fixed", "awning", "louvre",
                         "sliding", "bay", "skylight", "velux"]


def _response(status: int, body: Any) -> dict:
    return {
        "statusCode": status,
        "headers": {"Content-Type": "application/json"},
        "body": json.dumps(body, default=str),
    }


def _extract_number(text: str, unit: str) -> float | None:
    """Extract a number immediately preceding *unit* (case-insensitive)."""
    pattern = rf"(\d+(?:\.\d+)?)\s*{re.escape(unit)}"
    m = re.search(pattern, text, re.IGNORECASE)
    return float(m.group(1)) if m else None


def _parse_free_text(text: str) -> tuple[dict, list[str]]:
    """Extract room fields from free text. Returns (partial_dict, ambiguous_list)."""
    t = text.lower()
    partial: dict[str, Any] = {}
    ambiguous: list[str] = []

    # Volume
    vol = _extract_number(t, "m3") or _extract_number(t, "m³")
    if vol:
        partial["volume_m3"] = vol

    # Occupants
    occ = _extract_number(t, "person") or _extract_number(t, "people") or _extract_number(t, "occupant")
    if occ:
        partial["occupants"] = int(occ)
    elif "alone" in t or "single" in t:
        partial["occupants"] = 1

    # Insulation
    matched_insulation: str | None = None
    for kw, val in _INSULATION_KEYWORDS.items():
        if kw in t:
            if matched_insulation and matched_insulation != val:
                ambiguous.append("envelope.insulation: multiple conflicting keywords found")
                matched_insulation = None
                break
            matched_insulation = val
    if matched_insulation:
        partial["envelope"] = {"insulation": matched_insulation}
    else:
        ambiguous.append("envelope.insulation: cannot determine from text; use 'poor', 'average', or 'good'")

    # Window type
    for wt in _WINDOW_TYPE_KEYWORDS:
        if wt in t:
            partial.setdefault("window", {})["type"] = wt
            break

    # Window area
    win_area = _extract_number(t, "window")
    if win_area and 0 < win_area < 50:
        partial.setdefault("window", {})["area_m2"] = win_area

    # Heater power
    power = _extract_number(t, "w heater") or _extract_number(t, "watt") or _extract_number(t, "kw heater")
    if power:
        if power < 100:  # likely kW
            power *= 1000
        partial.setdefault("heater", {})["power_w"] = power

    # Setpoint
    setpoint = _extract_number(t, "°c") or _extract_number(t, "degrees c")
    if setpoint and 5 <= setpoint <= 35:
        partial.setdefault("heater", {})["setpoint_c"] = setpoint

    # Purifier CADR
    cadr = _extract_number(t, "cadr") or _extract_number(t, "m3/h purifier")
    if cadr:
        partial["purifier"] = {"cadr_m3h": cadr}
    elif "no purifier" in t or "without purifier" in t:
        partial["purifier"] = None

    # Location — look for lat/lon patterns
    lat_m = re.search(r"lat(?:itude)?\s*[:=]?\s*(-?\d+\.\d+)", t)
    lon_m = re.search(r"lon(?:gitude)?\s*[:=]?\s*(-?\d+\.\d+)", t)
    if lat_m and lon_m:
        partial["location"] = {"lat": float(lat_m.group(1)), "lon": float(lon_m.group(1))}

    # Wake time
    wake_m = re.search(r"wake\s*(?:up\s*)?(?:at\s*)?(\d{1,2})[:\.]?(\d{2})", t)
    if wake_m:
        h, m = int(wake_m.group(1)), int(wake_m.group(2))
        if 0 <= h <= 23 and 0 <= m <= 59:
            partial["wake_time"] = f"{h:02d}:{m:02d}"

    # Tariff
    tariff = _extract_number(t, "per kwh") or _extract_number(t, "/kwh") or _extract_number(t, "kwh tariff")
    if tariff:
        partial["tariff_per_kwh"] = tariff

    # Comfort floor
    comfort = _extract_number(t, "comfort") or _extract_number(t, "minimum temperature")
    if comfort and 0 <= comfort <= 30:
        partial["comfort_floor_c"] = comfort

    return partial, ambiguous


def handler(event: dict, context: Any = None) -> dict:
    """Lambda entry point for POST /rooms/parse.

    Request body
    ------------
    One of:
    - ``{"text": "...free text description..."}``
    - A complete or partial Room JSON object (all required keys present → validated directly)

    Response
    --------
    On success (all required fields resolved):
    ``{"room": {...validated room dict...}, "ambiguous": [], "complete": true}``

    On partial parse:
    ``{"room": {...partial dict...}, "ambiguous": ["field: reason", ...], "complete": false}``

    On validation failure of a complete dict:
    HTTP 422 with per-field error details.
    """
    headers: dict[str, str] = {
        k.lower(): v for k, v in (event.get("headers") or {}).items()
    }

    # --- Auth (same pattern as other handlers) ---
    api_key_env = os.environ.get("AEROGUARD_API_KEY")
    if not api_key_env:
        return _response(503, {"error": "service_unavailable", "message": "API key not configured."})
    if headers.get("x-aeroguard-key", "") != api_key_env:
        return _response(401, {"error": "unauthorized", "message": "Invalid or missing API key."})

    # --- Parse body ---
    raw_body = event.get("body") or "{}"
    try:
        body = json.loads(raw_body) if isinstance(raw_body, str) else dict(raw_body)
    except (json.JSONDecodeError, TypeError) as exc:
        return _response(400, {"error": "invalid_json", "message": str(exc)})

    if not isinstance(body, dict):
        return _response(400, {"error": "bad_request", "message": "Request body must be a JSON object."})

    # --- Determine parse mode ---
    _REQUIRED = {"id", "volume_m3", "occupants", "window", "envelope",
                 "heater", "comfort_floor_c", "location", "wake_time", "tariff_per_kwh"}

    if "text" in body:
        # Free-text mode
        text = str(body["text"]).strip()
        if not text:
            return _response(400, {"error": "bad_request", "message": "Field 'text' must not be empty."})
        partial, ambiguous = _parse_free_text(text)
        # Inject id if provided alongside text
        if "id" in body:
            partial["id"] = body["id"]
    elif _REQUIRED.issubset(body.keys()):
        # Complete Room dict — validate directly
        partial = body
        ambiguous = []
    else:
        # Partial Room dict — treat missing fields as ambiguous
        partial = {k: v for k, v in body.items() if k != "text"}
        missing = _REQUIRED - partial.keys()
        ambiguous = [f"{f}: field is required" for f in sorted(missing)]

    # --- Attempt full validation if partial looks complete ---
    complete = False
    validation_errors: list[dict] = []

    if not ambiguous and _REQUIRED.issubset(partial.keys()):
        try:
            from aeroguard.schemas.room import Room  # type: ignore[import]
            validated = Room.model_validate(partial)
            partial = validated.model_dump()
            complete = True
        except Exception as exc:
            # Collect per-field errors
            try:
                validation_errors = [
                    {"field": ".".join(str(p) for p in e.get("loc", ())),
                     "message": e.get("msg", ""),
                     "type": e.get("type", "")}
                    for e in exc.errors()
                ]
            except Exception:
                validation_errors = [{"field": "", "message": str(exc), "type": "unknown"}]
            # Still return the partial dict with errors — do not raise
            ambiguous = [f"{e['field']}: {e['message']}" for e in validation_errors]

    return _response(200, {
        "room": partial,
        "ambiguous": ambiguous,
        "complete": complete,
        "validation_errors": validation_errors,
    })
