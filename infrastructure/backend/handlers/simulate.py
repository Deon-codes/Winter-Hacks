"""Member 3 (Deon) — Lambda handler for POST /simulate endpoint.

Calls the scientific engine's lambda_handler with a simulation request.

Expected request body
--------------------
{
    "room": {...},
    "forecast": {...},
    "reference_time": "ISO 8601",
    "timestep_minutes": 15,
    "horizon_hours": 24,
    "actions": [{"type": "window", "level": "wide", "start": "...", "end": "..."}]
}

Returns
-------
Simulation JSON matching the mobile app simulate response:
- horizon_h: 24
- metrics: PlanMetrics
- comfort_violation_hours: float
- timestamps: list[str]
- co2_ppm, pm25_ugm3, temp_air_c, etc.: time series arrays
"""

from __future__ import annotations

import json
import logging
from typing import Any

from aeroguard.api.handler import lambda_handler as engine_handler

logger = logging.getLogger(__name__)


def handler(event: dict, context: Any = None) -> dict:
    """API Gateway entry point for POST /simulate.
    
    Forwards the request to the scientific engine and returns its response.
    """
    try:
        # Extract the request body
        body = event.get("body")
        if body is None:
            return {
                "statusCode": 400,
                "headers": {"Content-Type": "application/json"},
                "body": json.dumps({
                    "error": {
                        "message": "Missing request body"
                    }
                }),
            }
        
        # Parse JSON body if it's a string
        if isinstance(body, str):
            try:
                body = json.loads(body)
            except json.JSONDecodeError as exc:
                return {
                    "statusCode": 400,
                    "headers": {"Content-Type": "application/json"},
                    "body": json.dumps({
                        "error": {
                            "message": f"Invalid JSON: {exc}"
                        }
                    }),
                }
        
        # Create a direct invocation event for the engine
        # The engine will detect is_proxy=False and return unwrapped body
        engine_event = {
            "route": "/simulate",
            "method": "POST",
            "body": body,
        }
        
        # Call the scientific engine
        result = engine_handler(engine_event, context)
        
        # Engine returns unwrapped body for direct invocation
        if isinstance(result, dict):
            # Check for error in the result
            if "error" in result:
                # Extract status from meta or use 422 for validation
                status = 422 if result["error"].get("code") == "validation_error" else 400
                return {
                    "statusCode": status,
                    "headers": {"Content-Type": "application/json"},
                    "body": json.dumps(result),
                }
            
            # Success response
            return {
                "statusCode": 200,
                "headers": {
                    "Content-Type": "application/json",
                    "x-aeroguard-duration-ms": str(result.get("meta", {}).get("duration_ms", "")),
                },
                "body": json.dumps(result),
            }
        
        # Unexpected response format
        return {
            "statusCode": 500,
            "headers": {"Content-Type": "application/json"},
            "body": json.dumps({
                "error": {
                    "message": "Unexpected engine response format"
                }
            }),
        }
        
    except Exception as exc:  # noqa: BLE001
        logger.exception("simulate: unhandled exception")
        return {
            "statusCode": 500,
            "headers": {"Content-Type": "application/json"},
            "body": json.dumps({
                "error": {
                    "message": f"Internal error: {type(exc).__name__}",
                    "detail": str(exc),
                }
            }),
        }
