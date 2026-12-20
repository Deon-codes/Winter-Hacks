"""JSON serialisation/deserialisation helpers for the API boundary."""

from __future__ import annotations

import base64
import json
from datetime import date, datetime
from typing import Any

import numpy as np
from pydantic import BaseModel


def jsonable(value: Any) -> Any:
    """Recursively convert engine values into JSON-compatible Python types."""
    if isinstance(value, BaseModel):
        return value.model_dump(mode="json")
    if isinstance(value, datetime):
        return value.isoformat()
    if isinstance(value, date):
        return value.isoformat()
    if isinstance(value, np.ndarray):
        return [jsonable(v) for v in value.tolist()]
    if isinstance(value, np.generic):
        return value.item()
    if isinstance(value, dict):
        return {str(k): jsonable(v) for k, v in value.items()}
    if isinstance(value, (list, tuple)):
        return [jsonable(v) for v in value]
    if isinstance(value, float):
        if value != value or value in (float("inf"), float("-inf")):
            return None
        return value
    return value


def dumps(payload: Any) -> str:
    return json.dumps(jsonable(payload), ensure_ascii=False, allow_nan=False)


def api_gateway_response(
    body: Any,
    *,
    status_code: int = 200,
    headers: dict[str, str] | None = None,
) -> dict[str, Any]:
    """Build an API Gateway (REST or HTTP API) proxy response."""
    merged = {"content-type": "application/json"}
    if headers:
        merged.update(headers)
    return {
        "statusCode": int(status_code),
        "headers": merged,
        "body": dumps(body),
        "isBase64Encoded": False,
    }


def error_body(
    code: str,
    message: str,
    *,
    details: Any = None,
    duration_ms: float | None = None,
) -> dict[str, Any]:
    error: dict[str, Any] = {"code": code, "message": message}
    if details is not None:
        error["details"] = details
    body: dict[str, Any] = {"error": error}
    if duration_ms is not None:
        body["meta"] = {"duration_ms": round(float(duration_ms), 2)}
    return body


def _decode_body(event: dict[str, Any]) -> Any:
    raw = event.get("body")
    if raw is None:
        return {}
    if isinstance(raw, (dict, list)):
        return raw
    if not isinstance(raw, str):
        raise ValueError("request body must be a JSON string or object")
    if event.get("isBase64Encoded"):
        try:
            raw = base64.b64decode(raw).decode("utf-8")
        except Exception as exc:  # noqa: BLE001
            raise ValueError(f"invalid base64 body: {exc}") from exc
    if raw.strip() == "":
        return {}
    return json.loads(raw)


def normalise_route(path: str) -> str:
    """Turn '/prod/plan', '/v1/plan', '/plan/' or 'plan' into 'plan'."""
    cleaned = path.split("?")[0].strip("/")
    if not cleaned:
        return "health"
    return cleaned.split("/")[-1].lower()


_STAGE_PREFIXES = {"prod", "dev", "v1", "api", "stage"}


def normalise_path(path: str) -> str:
    """Return the full route without a stage prefix or query string.

    '/prod/solutions/recommended' -> 'solutions/recommended'
    '/chat/context?x=1' -> 'chat/context'
    """
    cleaned = path.split("?")[0].strip("/")
    parts = [part for part in cleaned.split("/") if part]
    if parts and parts[0].lower() in _STAGE_PREFIXES:
        parts = parts[1:]
    return "/".join(parts).lower()


def parse_event(
    event: Any,
) -> tuple[str, str, Any, bool]:
    """Parse an API Gateway or direct-invocation event.

    Returns ``(method, route_name, payload, is_proxy_event)``.
    """
    if not isinstance(event, dict):
        raise ValueError("event must be a JSON object")
    context = event.get("requestContext")
    http = context.get("http") if isinstance(context, dict) else None
    method = event.get("httpMethod") or (http.get("method") if isinstance(http, dict) else None)
    path = event.get("path") or event.get("rawPath")
    if method and path:
        payload = _decode_body(event)
        return str(method).upper(), normalise_route(str(path)), payload, True

    # Direct invocation: {"route": "/plan", "body": {...}} or {"action": "plan", ...}
    route_raw = event.get("route") or event.get("action")
    if route_raw is not None:
        route_name = normalise_route(str(route_raw))
        if "body" in event:
            payload = event["body"]
            if isinstance(payload, str):
                payload = json.loads(payload) if payload.strip() else {}
        elif "payload" in event:
            payload = event["payload"]
        else:
            payload = {k: v for k, v in event.items() if k not in ("route", "action")}
        method_name = str(event.get("method", "GET" if route_name == "health" else "POST")).upper()
        return method_name, route_name, payload, False

    # Bare payload dict: treat as POST /plan.
    if "room" in event:
        return "POST", "plan", event, False
    raise ValueError("event has no route and is not a recognised request payload")
