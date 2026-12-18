"""Member 3 (Deon) — tests for infrastructure/backend/quiet_hours.py."""

from __future__ import annotations

from datetime import datetime, timezone

import pytest

from infrastructure.backend.quiet_hours import QuietHours


# ---------------------------------------------------------------------------
# is_quiet tests
# ---------------------------------------------------------------------------

def test_is_quiet_at_midnight_utc():
    """Midnight UTC is within the default 22:00–07:00 quiet window."""
    qh = QuietHours(start_hour=22, end_hour=7)
    midnight = datetime(2026, 1, 15, 0, 0, tzinfo=timezone.utc)
    assert qh.is_quiet(midnight, timezone_offset_hours=0.0) is True


def test_is_not_quiet_at_noon():
    """Noon UTC is outside the default quiet window."""
    qh = QuietHours(start_hour=22, end_hour=7)
    noon = datetime(2026, 1, 15, 12, 0, tzinfo=timezone.utc)
    assert qh.is_quiet(noon, timezone_offset_hours=0.0) is False


def test_is_quiet_at_start_hour():
    """The start hour itself is quiet."""
    qh = QuietHours(start_hour=22, end_hour=7)
    dt = datetime(2026, 1, 15, 22, 30, tzinfo=timezone.utc)
    assert qh.is_quiet(dt, timezone_offset_hours=0.0) is True


def test_is_not_quiet_at_end_hour():
    """The end hour itself is NOT quiet (exclusive upper bound)."""
    qh = QuietHours(start_hour=22, end_hour=7)
    dt = datetime(2026, 1, 15, 7, 0, tzinfo=timezone.utc)
    assert qh.is_quiet(dt, timezone_offset_hours=0.0) is False


# ---------------------------------------------------------------------------
# timezone_offset tests
# ---------------------------------------------------------------------------

def test_timezone_offset_shifts_quiet_window():
    """UTC+5.5 (IST) shifts the quiet window so 02:00 UTC = 07:30 IST (not quiet)."""
    qh = QuietHours(start_hour=22, end_hour=7)
    # 02:00 UTC → 07:30 IST — just past the end of quiet time.
    dt = datetime(2026, 1, 15, 2, 0, tzinfo=timezone.utc)
    # With UTC+5.5, local time is 07:30 → not quiet.
    assert qh.is_quiet(dt, timezone_offset_hours=5.5) is False


def test_timezone_offset_negative():
    """UTC-5 (EST): 03:00 UTC = 22:00 EST — beginning of quiet window."""
    qh = QuietHours(start_hour=22, end_hour=7)
    dt = datetime(2026, 1, 15, 3, 0, tzinfo=timezone.utc)
    # 03:00 UTC − 5 h = 22:00 EST → quiet.
    assert qh.is_quiet(dt, timezone_offset_hours=-5.0) is True


# ---------------------------------------------------------------------------
# next_allowed tests
# ---------------------------------------------------------------------------

def test_next_allowed_during_quiet():
    """During quiet hours, next_allowed returns the next 07:00 local time as UTC."""
    qh = QuietHours(start_hour=22, end_hour=7)
    # 03:00 UTC (quiet for UTC+0) — next allowed = 07:00 UTC same day.
    dt = datetime(2026, 1, 15, 3, 0, tzinfo=timezone.utc)
    result = qh.next_allowed(dt, timezone_offset_hours=0.0)
    assert result.hour == 7
    assert result.minute == 0
    assert result > dt


def test_next_allowed_not_quiet_returns_same():
    """When not quiet, next_allowed returns the input datetime unchanged."""
    qh = QuietHours(start_hour=22, end_hour=7)
    dt = datetime(2026, 1, 15, 12, 0, tzinfo=timezone.utc)
    result = qh.next_allowed(dt, timezone_offset_hours=0.0)
    assert result == dt


def test_next_allowed_just_before_midnight():
    """23:00 UTC is quiet; next allowed should be 07:00 the next day."""
    qh = QuietHours(start_hour=22, end_hour=7)
    dt = datetime(2026, 1, 15, 23, 0, tzinfo=timezone.utc)
    result = qh.next_allowed(dt, timezone_offset_hours=0.0)
    assert result.day == 16
    assert result.hour == 7


def test_next_allowed_with_offset():
    """With UTC+5.5 offset, 02:00 UTC (08:30 IST) is not quiet."""
    qh = QuietHours(start_hour=22, end_hour=7)
    dt = datetime(2026, 1, 15, 2, 0, tzinfo=timezone.utc)
    result = qh.next_allowed(dt, timezone_offset_hours=5.5)
    # Not quiet → returns same.
    assert result == dt
