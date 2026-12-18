"""Member 3 (Deon) — quiet-hours notification suppression logic for AeroGuard v2.

Determines whether a UTC datetime falls within locally-computed quiet hours
(e.g. 22:00–07:00) given a UTC offset.  Pure Python, no AWS.
"""

from __future__ import annotations

from datetime import datetime, timedelta, timezone


class QuietHours:
    """Quiet-hours window for notification suppression.

    Parameters
    ----------
    start_hour:
        Local hour (0–23) at which quiet time begins (default 22).
    end_hour:
        Local hour (0–23) at which quiet time ends, exclusive (default 7).
        If ``end_hour <= start_hour`` the window wraps through midnight.
    """

    def __init__(self, start_hour: int = 22, end_hour: int = 7) -> None:
        if not (0 <= start_hour <= 23):
            raise ValueError(f"start_hour must be 0–23, got {start_hour}")
        if not (0 <= end_hour <= 23):
            raise ValueError(f"end_hour must be 0–23, got {end_hour}")
        self.start_hour = start_hour
        self.end_hour = end_hour

    def _local_hour(self, dt_utc: datetime, timezone_offset_hours: float) -> int:
        """Return the local hour (0–23) for a UTC datetime + offset."""
        local_dt = dt_utc + timedelta(hours=timezone_offset_hours)
        return local_dt.hour

    def is_quiet(self, dt_utc: datetime, timezone_offset_hours: float = 0.0) -> bool:
        """Return ``True`` if the local time falls within quiet hours.

        Parameters
        ----------
        dt_utc:
            Datetime in UTC (naive datetimes are treated as UTC).
        timezone_offset_hours:
            Hours to add to UTC to get local time (e.g. 5.5 for IST).
        """
        hour = self._local_hour(dt_utc, timezone_offset_hours)
        if self.start_hour < self.end_hour:
            # Non-wrapping window (rare — e.g. 02:00–10:00).
            return self.start_hour <= hour < self.end_hour
        else:
            # Wrapping window (e.g. 22:00–07:00 through midnight).
            return hour >= self.start_hour or hour < self.end_hour

    def next_allowed(
        self, dt_utc: datetime, timezone_offset_hours: float = 0.0
    ) -> datetime:
        """Return the next UTC datetime when quiet hours end.

        If the current time is not quiet, returns *dt_utc* unchanged.

        Parameters
        ----------
        dt_utc:
            Datetime in UTC.
        timezone_offset_hours:
            UTC offset for the room's local time.
        """
        if not self.is_quiet(dt_utc, timezone_offset_hours):
            return dt_utc

        # Advance minute-by-minute until we exit the quiet window.
        # In practice the quiet window is at most 24 h so this is at most 1440
        # iterations.  For efficiency, compute directly.
        local_dt = dt_utc + timedelta(hours=timezone_offset_hours)
        # Snap to the next start of the end_hour in local time.
        candidate_local = local_dt.replace(
            hour=self.end_hour, minute=0, second=0, microsecond=0
        )
        if candidate_local <= local_dt:
            candidate_local += timedelta(days=1)

        # Convert back to UTC.
        candidate_utc = candidate_local - timedelta(hours=timezone_offset_hours)
        # Ensure it has UTC timezone if input was aware.
        if dt_utc.tzinfo is not None:
            candidate_utc = candidate_utc.replace(tzinfo=timezone.utc)
        return candidate_utc
