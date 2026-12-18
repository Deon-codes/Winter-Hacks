"""Member 3 (Deon) — IANA timezone lookup by latitude and longitude.

Uses the ``timezonefinder`` library to derive the IANA timezone string from a
room's geographic coordinates.  This is needed for EventBridge Scheduler cron
expressions, which require an explicit timezone rather than a UTC offset.

The Room contract does not carry a timezone field; we derive it here from
``room.location.lat`` and ``room.location.lon`` so the contract stays
unchanged.
"""

from __future__ import annotations

from typing import NamedTuple


class TimezoneResult(NamedTuple):
    """Result of a timezone lookup."""

    timezone: str | None
    """IANA timezone string (e.g. ``"Asia/Kolkata"``), or ``None`` if
    the coordinates could not be resolved (e.g. open ocean)."""
    fallback_used: bool
    """``True`` if the nearest-timezone heuristic was applied."""
    source: str
    """Short description of how the result was obtained."""


_FALLBACK_UTC = "UTC"


def lookup_timezone(lat: float, lon: float) -> TimezoneResult:
    """Return the IANA timezone for the given coordinates.

    Uses ``TimezoneFinder.timezone_at`` for exact polygon lookup.  If that
    returns ``None`` (coordinates fall in open ocean or a data gap) it falls
    back to ``closest_timezone_at``, which finds the nearest land timezone by
    distance.  If both fail the result is ``None`` and the caller must decide
    how to proceed — do NOT silently default to UTC without informing the user.

    Parameters
    ----------
    lat:
        Latitude in decimal degrees (−90 to 90).
    lon:
        Longitude in decimal degrees (−180 to 180).

    Returns
    -------
    TimezoneResult
        Named tuple with ``timezone``, ``fallback_used``, and ``source``.

    Examples
    --------
    >>> r = lookup_timezone(19.07, 72.87)
    >>> r.timezone
    'Asia/Kolkata'
    >>> r.fallback_used
    False
    """
    from timezonefinder import TimezoneFinder  # lazy import — 50 ms first call

    tf = TimezoneFinder()

    tz = tf.timezone_at(lat=lat, lng=lon)
    if tz is not None:
        return TimezoneResult(timezone=tz, fallback_used=False, source="timezonefinder:exact")

    # Fallback: nearest timezone (handles open-ocean points, edge polygons).
    tz_nearest = tf.closest_timezone_at(lat=lat, lng=lon)
    if tz_nearest is not None:
        return TimezoneResult(timezone=tz_nearest, fallback_used=True, source="timezonefinder:nearest")

    # Both methods failed — unresolvable coordinates.
    return TimezoneResult(timezone=None, fallback_used=False, source="timezonefinder:unresolved")


def lookup_timezone_or_raise(lat: float, lon: float) -> str:
    """Return the IANA timezone string, raising ``ValueError`` if unresolvable.

    Use this in EventBridge Scheduler construction where a missing timezone
    would silently produce a broken schedule.
    """
    result = lookup_timezone(lat, lon)
    if result.timezone is None:
        raise ValueError(
            f"Cannot determine IANA timezone for coordinates lat={lat}, lon={lon}. "
            "The coordinates may fall outside any known timezone polygon. "
            "Set the room location to the nearest populated area or provide "
            "an explicit timezone."
        )
    return result.timezone


def lookup_timezone_with_fallback(lat: float, lon: float, default: str = _FALLBACK_UTC) -> str:
    """Return the IANA timezone string, falling back to *default* if unresolvable.

    Only use this where a UTC fallback is explicitly acceptable (e.g. logging,
    non-critical display).  For schedule creation use ``lookup_timezone_or_raise``.
    """
    result = lookup_timezone(lat, lon)
    return result.timezone if result.timezone is not None else default
