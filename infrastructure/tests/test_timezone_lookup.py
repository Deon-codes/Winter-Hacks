"""Member 3 (Deon) — tests for infrastructure/backend/timezone_lookup.py."""

from __future__ import annotations

import pytest

from infrastructure.backend.timezone_lookup import (
    TimezoneResult,
    lookup_timezone,
    lookup_timezone_or_raise,
    lookup_timezone_with_fallback,
)


# ---------------------------------------------------------------------------
# Indian coordinates
# ---------------------------------------------------------------------------

def test_mumbai_returns_asia_kolkata():
    result = lookup_timezone(lat=19.07, lon=72.87)
    assert result.timezone == "Asia/Kolkata"
    assert result.fallback_used is False


def test_delhi_returns_asia_kolkata():
    result = lookup_timezone(lat=28.61, lon=77.20)
    assert result.timezone == "Asia/Kolkata"


def test_chennai_returns_asia_kolkata():
    result = lookup_timezone(lat=13.08, lon=80.27)
    assert result.timezone == "Asia/Kolkata"


# ---------------------------------------------------------------------------
# Non-Indian coordinates
# ---------------------------------------------------------------------------

def test_stockholm_returns_europe_stockholm():
    result = lookup_timezone(lat=59.33, lon=18.06)
    assert result.timezone == "Europe/Stockholm"
    assert result.fallback_used is False


def test_new_york_returns_america_new_york():
    result = lookup_timezone(lat=40.71, lon=-74.01)
    assert result.timezone == "America/New_York"


def test_sydney_returns_australia_sydney():
    result = lookup_timezone(lat=-33.87, lon=151.21)
    assert result.timezone == "Australia/Sydney"


def test_london_returns_europe_london():
    result = lookup_timezone(lat=51.51, lon=-0.13)
    assert result.timezone == "Europe/London"


# ---------------------------------------------------------------------------
# Return type
# ---------------------------------------------------------------------------

def test_returns_timezone_result_named_tuple():
    result = lookup_timezone(lat=19.07, lon=72.87)
    assert isinstance(result, TimezoneResult)
    assert hasattr(result, "timezone")
    assert hasattr(result, "fallback_used")
    assert hasattr(result, "source")


# ---------------------------------------------------------------------------
# or_raise variant
# ---------------------------------------------------------------------------

def test_or_raise_returns_string_for_valid_coords():
    tz = lookup_timezone_or_raise(lat=19.07, lon=72.87)
    assert isinstance(tz, str)
    assert tz == "Asia/Kolkata"


def test_or_raise_raises_for_unresolvable(monkeypatch):
    """Simulate an unresolvable location (deep open ocean)."""
    from infrastructure.backend import timezone_lookup

    def _mock_lookup(lat, lon):
        return TimezoneResult(timezone=None, fallback_used=False, source="timezonefinder:unresolved")

    monkeypatch.setattr(timezone_lookup, "lookup_timezone", _mock_lookup)
    with pytest.raises(ValueError, match="Cannot determine IANA timezone"):
        lookup_timezone_or_raise(lat=0.0, lon=0.0)


# ---------------------------------------------------------------------------
# with_fallback variant
# ---------------------------------------------------------------------------

def test_with_fallback_returns_timezone_for_valid():
    tz = lookup_timezone_with_fallback(lat=19.07, lon=72.87)
    assert tz == "Asia/Kolkata"


def test_with_fallback_returns_default_for_unresolvable(monkeypatch):
    from infrastructure.backend import timezone_lookup

    def _mock_lookup(lat, lon):
        return TimezoneResult(timezone=None, fallback_used=False, source="mock")

    monkeypatch.setattr(timezone_lookup, "lookup_timezone", _mock_lookup)
    tz = lookup_timezone_with_fallback(lat=0.0, lon=0.0, default="UTC")
    assert tz == "UTC"
