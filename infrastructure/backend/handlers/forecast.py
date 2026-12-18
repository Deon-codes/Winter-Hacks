"""Member 3 (Deon) — Lambda handler for GET /forecast endpoint.

Fetches hourly outdoor temperature and PM2.5 forecast from Open-Meteo API.
This endpoint is called by the mobile app to get weather forecast data.

Query parameters
----------------
- lat: Latitude (required)
- lon: Longitude (required)
- start: ISO 8601 timestamp (required)
- hours: Number of hours to fetch (default: 24, max: 48)

Returns
-------
JSON with keys:
- start: ISO 8601 timestamp
- interval_minutes: 60
- outdoor_temp_c: list[float]
- outdoor_pm25_ugm3: list[float]
- metadata: {source: str, generated_at: str}
"""

from __future__ import annotations

import json
import logging
from datetime import datetime, timezone
from typing import Any
from urllib.parse import parse_qs

from infrastructure.backend.outdoor.open_meteo import (
    OutdoorFetchError,
    fetch_outdoor,
)

logger = logging.getLogger(__name__)


def handler(event: dict, context: Any = None) -> dict:
    """API Gateway entry point for GET /forecast."""
    try:
        # Parse query parameters
        query_params = event.get("queryStringParameters") or {}
        
        lat_str = query_params.get("lat")
        lon_str = query_params.get("lon")
        start_str = query_params.get("start")
        hours_str = query_params.get("hours", "24")

        # Validate required parameters
        if not lat_str or not lon_str or not start_str:
            return {
                "statusCode": 400,
                "headers": {"Content-Type": "application/json"},
                "body": json.dumps({
                    "error": {
                        "message": "Missing required parameters: lat, lon, start"
                    }
                }),
            }

        # Parse and validate lat/lon
        try:
            lat = float(lat_str)
            lon = float(lon_str)
            if not (-90 <= lat <= 90 and -180 <= lon <= 180):
                raise ValueError("Coordinates out of range")
        except ValueError as exc:
            return {
                "statusCode": 400,
                "headers": {"Content-Type": "application/json"},
                "body": json.dumps({
                    "error": {
                        "message": f"Invalid coordinates: {exc}"
                    }
                }),
            }

        # Validate start timestamp
        try:
            start_dt = datetime.fromisoformat(start_str.replace("Z", "+00:00"))
            if start_dt.tzinfo is None:
                raise ValueError("Timestamp must include timezone")
        except (ValueError, AttributeError) as exc:
            return {
                "statusCode": 400,
                "headers": {"Content-Type": "application/json"},
                "body": json.dumps({
                    "error": {
                        "message": f"Invalid start timestamp: {exc}"
                    }
                }),
            }

        # Parse hours parameter
        try:
            hours = int(hours_str)
            if not (1 <= hours <= 48):
                raise ValueError("Hours must be between 1 and 48")
        except ValueError as exc:
            return {
                "statusCode": 400,
                "headers": {"Content-Type": "application/json"},
                "body": json.dumps({
                    "error": {
                        "message": f"Invalid hours parameter: {exc}"
                    }
                }),
            }

        # Fetch outdoor data from Open-Meteo
        try:
            outdoor = fetch_outdoor(lat, lon, hours=hours + 1)  # +1 for interpolation
        except OutdoorFetchError as exc:
            logger.error("forecast: Open-Meteo fetch failed: %s", exc)
            return {
                "statusCode": 502,
                "headers": {"Content-Type": "application/json"},
                "body": json.dumps({
                    "error": {
                        "message": "Open-Meteo forecast unavailable or incomplete. Retry later."
                    }
                }),
            }
        except Exception as exc:  # noqa: BLE001
            logger.error("forecast: unexpected error: %s", exc)
            return {
                "statusCode": 500,
                "headers": {"Content-Type": "application/json"},
                "body": json.dumps({
                    "error": {
                        "message": f"Internal error: {type(exc).__name__}"
                    }
                }),
            }

        # Align forecast to requested start time (interpolate if needed)
        # For simplicity, we'll return the data starting from the closest hour
        response_data = {
            "start": start_str,
            "interval_minutes": 60,
            "outdoor_temp_c": outdoor["outdoor_temp_c"][:hours],
            "outdoor_pm25_ugm3": outdoor["outdoor_pm25_ugm3"][:hours],
            "metadata": {
                "source": outdoor.get("source", "open-meteo"),
                "generated_at": outdoor.get("fetched_at"),
            },
        }

        return {
            "statusCode": 200,
            "headers": {"Content-Type": "application/json"},
            "body": json.dumps(response_data),
        }

    except Exception as exc:  # noqa: BLE001
        logger.error("forecast: unhandled exception: %s", exc)
        return {
            "statusCode": 500,
            "headers": {"Content-Type": "application/json"},
            "body": json.dumps({
                "error": {
                    "message": f"Internal error: {type(exc).__name__}"
                }
            }),
        }
