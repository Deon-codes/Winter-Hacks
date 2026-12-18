"""Member 3 (Deon) — Open-Meteo outdoor fetch and forecast adapter for AeroGuard v2.

Fetches hourly temperature (°C) from Open-Meteo forecast API and hourly PM2.5
(µg/m³) from Open-Meteo air quality API.  No API key is required.

# Data from Open-Meteo (https://open-meteo.com/) and CAMS via Open-Meteo
# (https://open-meteo.com/en/docs/air-quality-api). Licensed under CC BY 4.0.
"""

from __future__ import annotations

import json
import urllib.error
import urllib.request
from datetime import datetime, timezone
from typing import Any


_USER_AGENT = (
    "AeroGuard/2.0 (indoor-air-quality; contact: github.com/Deon-codes/Winter-Hacks)"
)

_FORECAST_URL = (
    "https://api.open-meteo.com/v1/forecast"
    "?latitude={lat}&longitude={lon}"
    "&hourly=temperature_2m&forecast_days=2&timezone=UTC"
)
_AQ_URL = (
    "https://air-quality-api.open-meteo.com/v1/air-quality"
    "?latitude={lat}&longitude={lon}"
    "&hourly=pm2_5&forecast_days=2&timezone=UTC"
)


class OutdoorFetchError(Exception):
    """Raised when Open-Meteo fetch or parse fails."""

    def __init__(self, message: str, lat: float, lon: float) -> None:
        super().__init__(message)
        self.lat = lat
        self.lon = lon


def _get_json(url: str, lat: float, lon: float) -> Any:
    req = urllib.request.Request(url, headers={"User-Agent": _USER_AGENT})
    try:
        with urllib.request.urlopen(req, timeout=15) as resp:
            raw = resp.read()
    except urllib.error.HTTPError as exc:
        raise OutdoorFetchError(
            f"HTTP {exc.code} fetching {url}", lat, lon
        ) from exc
    except urllib.error.URLError as exc:
        raise OutdoorFetchError(
            f"Network error fetching {url}: {exc.reason}", lat, lon
        ) from exc
    try:
        return json.loads(raw)
    except json.JSONDecodeError as exc:
        raise OutdoorFetchError(
            f"Invalid JSON from {url}: {exc}", lat, lon
        ) from exc


def grid_cell_key(lat: float, lon: float, resolution_deg: float = 0.1) -> str:
    """Quantise lat/lon to a grid-cell string.

    >>> grid_cell_key(19.07, 72.87)
    '19.1,72.9'
    """
    lat_q = round(lat / resolution_deg) * resolution_deg
    lon_q = round(lon / resolution_deg) * resolution_deg
    return f"{lat_q:.1f},{lon_q:.1f}"


def fetch_outdoor(lat: float, lon: float, hours: int = 25) -> dict:
    """Fetch outdoor temperature and PM2.5 from Open-Meteo.

    Returns a dict with keys:
    - ``outdoor_temp_c``: list[float | None]
    - ``outdoor_pm25_ugm3``: list[float | None]
    - ``timestamps``: list[str] ISO 8601
    - ``fetched_at``: str ISO 8601
    - ``source``: "open-meteo"
    - ``resolution_hours``: 1.0
    - ``valid_hours``: int (count of non-None in both series)
    """
    forecast_url = _FORECAST_URL.format(lat=lat, lon=lon)
    aq_url = _AQ_URL.format(lat=lat, lon=lon)

    forecast_data = _get_json(forecast_url, lat, lon)
    aq_data = _get_json(aq_url, lat, lon)

    try:
        raw_times_f: list[str] = forecast_data["hourly"]["time"]
        raw_temps: list[Any] = forecast_data["hourly"]["temperature_2m"]
    except (KeyError, TypeError) as exc:
        raise OutdoorFetchError(
            f"Unexpected forecast payload structure: {exc}", lat, lon
        ) from exc

    try:
        raw_times_a: list[str] = aq_data["hourly"]["time"]
        raw_pm: list[Any] = aq_data["hourly"]["pm2_5"]
    except (KeyError, TypeError) as exc:
        raise OutdoorFetchError(
            f"Unexpected air-quality payload structure: {exc}", lat, lon
        ) from exc

    # Align the two series on common timestamps, truncated to `hours` entries.
    # Build a lookup of pm2_5 by timestamp string.
    pm_by_ts: dict[str, float | None] = {}
    for ts_str, pm_val in zip(raw_times_a, raw_pm):
        pm_by_ts[ts_str] = None if pm_val is None else float(pm_val)

    timestamps: list[str] = []
    outdoor_temp_c: list[float | None] = []
    outdoor_pm25: list[float | None] = []

    for ts_str, temp_val in zip(raw_times_f, raw_temps):
        if len(timestamps) >= hours:
            break
        # Convert "2024-01-01T00:00" → ISO 8601 with UTC suffix
        iso_ts = ts_str if ts_str.endswith("Z") else ts_str + ":00+00:00"
        timestamps.append(iso_ts)
        outdoor_temp_c.append(None if temp_val is None else float(temp_val))
        outdoor_pm25.append(pm_by_ts.get(ts_str))

    if not timestamps:
        raise OutdoorFetchError("Open-Meteo returned no data points", lat, lon)

    # Count valid hours where BOTH values are present.
    valid_hours = sum(
        1 for t, p in zip(outdoor_temp_c, outdoor_pm25)
        if t is not None and p is not None
    )

    return {
        "outdoor_temp_c": outdoor_temp_c,
        "outdoor_pm25_ugm3": outdoor_pm25,
        "timestamps": timestamps,
        "fetched_at": datetime.now(timezone.utc).isoformat(),
        "source": "open-meteo",
        "resolution_hours": 1.0,
        "valid_hours": valid_hours,
    }


def forecast_from_outdoor(outdoor: dict, room_id: str) -> dict:
    """Convert an ``outdoor`` fetch result to a Forecast-compatible dict.

    Returns a plain dict — does NOT import from aeroguard/ — that matches the
    Forecast schema's ``timestamps`` + arrays form.
    """
    return {
        "timestamps": outdoor["timestamps"],
        "outdoor_temp_c": outdoor["outdoor_temp_c"],
        "outdoor_pm25_ugm3": outdoor["outdoor_pm25_ugm3"],
        "metadata": {
            "source": outdoor.get("source", "open-meteo"),
            "generated_at": outdoor.get("fetched_at"),
            "resolution_hours": outdoor.get("resolution_hours", 1.0),
            "has_local_observations": False,
            "notes": f"room_id={room_id}",
        },
    }
