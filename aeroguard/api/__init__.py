"""API boundary for AWS integration (pure Python, no AWS calls)."""

from __future__ import annotations

from aeroguard.api.handler import (
    generate_plan,
    health_check,
    lambda_handler,
    simulate_room,
    validate_engine,
)
from aeroguard.api.serialisation import (
    api_gateway_response,
    error_body,
    jsonable,
    parse_event,
)

__all__ = [
    "api_gateway_response",
    "error_body",
    "generate_plan",
    "health_check",
    "jsonable",
    "lambda_handler",
    "parse_event",
    "simulate_room",
    "validate_engine",
]
