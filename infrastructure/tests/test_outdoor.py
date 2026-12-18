"""Member 3 (Deon) — tests for open_meteo.py and cache.py."""

from __future__ import annotations

import time
from unittest.mock import MagicMock, patch

import pytest

from infrastructure.backend.outdoor.cache import OutdoorCache
from infrastructure.backend.outdoor.open_meteo import (
    OutdoorFetchError,
    fetch_outdoor,
    forecast_from_outdoor,
    grid_cell_key,
)


# ---------------------------------------------------------------------------
# grid_cell_key tests
# ---------------------------------------------------------------------------

def test_grid_cell_key_quantises_correctly():
    """19.07, 72.87 → '19.1,72.9' at 0.1° resolution."""
    result = grid_cell_key(19.07, 72.87)
    assert result == "19.1,72.9"


def test_grid_cell_key_same_cell_for_nearby_points():
    """Two points within the same 0.1° cell produce the same key."""
    key1 = grid_cell_key(19.07, 72.87)
    key2 = grid_cell_key(19.09, 72.86)
    assert key1 == key2


def test_grid_cell_key_negative_coordinates():
    """Negative coordinates are quantised symmetrically."""
    result = grid_cell_key(-33.87, 151.21)
    # -33.87 / 0.1 = -338.7 → round → -339 → -33.9
    # 151.21 / 0.1 = 1512.1 → round → 1512 → 151.2
    assert result == "-33.9,151.2"


# ---------------------------------------------------------------------------
# OutdoorCache tests
# ---------------------------------------------------------------------------

def test_outdoor_cache_miss_then_hit():
    """put then get returns the same data."""
    cache = OutdoorCache(maxsize=10, ttl_seconds=3600)
    data = {"outdoor_temp_c": [-5.0], "outdoor_pm25_ugm3": [15.0]}
    cache.put("19.1,72.9", data)
    result = cache.get("19.1,72.9")
    assert result == data


def test_outdoor_cache_miss_returns_none():
    cache = OutdoorCache()
    assert cache.get("0.0,0.0") is None


def test_outdoor_cache_ttl_expired():
    """An entry expires after ttl_seconds and get returns None."""
    cache = OutdoorCache(maxsize=10, ttl_seconds=1)
    data = {"outdoor_temp_c": [-5.0]}
    cache.put("0.1,0.1", data)

    # Monkey-patch the stored timestamp to simulate expiry.
    with cache._lock:
        cache._store["0.1,0.1"]["_cached_at"] = time.monotonic() - 2  # 2 s ago

    result = cache.get("0.1,0.1")
    assert result is None


def test_outdoor_cache_stats():
    """Stats reflect hits, misses, and size accurately."""
    cache = OutdoorCache(maxsize=10, ttl_seconds=3600)
    cache.get("missing")  # miss
    cache.put("cell1", {"x": 1})
    cache.get("cell1")   # hit
    cache.get("cell1")   # hit

    stats = cache.stats()
    assert stats["size"] == 1
    assert stats["hits"] == 2
    assert stats["misses"] == 1
    assert stats["evictions"] == 0


def test_outdoor_cache_lru_eviction():
    """When maxsize is reached the LRU entry is evicted."""
    cache = OutdoorCache(maxsize=2, ttl_seconds=3600)
    cache.put("a", {"v": 1})
    cache.put("b", {"v": 2})
    cache.get("a")  # access 'a' so 'b' is LRU
    cache.put("c", {"v": 3})  # should evict 'b'

    assert cache.get("a") is not None
    assert cache.get("b") is None
    assert cache.get("c") is not None
    assert cache.stats()["evictions"] == 1


def test_outdoor_cache_invalidate():
    cache = OutdoorCache()
    cache.put("cell", {"v": 1})
    cache.invalidate("cell")
    assert cache.get("cell") is None


# ---------------------------------------------------------------------------
# forecast_from_outdoor tests
# ---------------------------------------------------------------------------

def test_forecast_from_outdoor_has_required_keys():
    """Output dict has timestamps, outdoor_temp_c, outdoor_pm25_ugm3, metadata."""
    outdoor = {
        "outdoor_temp_c": [-5.0, -4.0],
        "outdoor_pm25_ugm3": [15.0, 14.0],
        "timestamps": ["2026-01-15T00:00:00+00:00", "2026-01-15T01:00:00+00:00"],
        "fetched_at": "2026-01-15T00:00:00+00:00",
        "source": "open-meteo",
        "resolution_hours": 1.0,
        "valid_hours": 2,
    }
    result = forecast_from_outdoor(outdoor, "room-01")
    assert "timestamps" in result
    assert "outdoor_temp_c" in result
    assert "outdoor_pm25_ugm3" in result
    assert "metadata" in result
    metadata = result["metadata"]
    assert "source" in metadata
    assert "generated_at" in metadata
    assert "resolution_hours" in metadata


def test_forecast_from_outdoor_passes_data():
    """Data arrays are passed through unchanged."""
    outdoor = {
        "outdoor_temp_c": [1.0, 2.0],
        "outdoor_pm25_ugm3": [10.0, 11.0],
        "timestamps": ["2026-01-15T00:00+00:00", "2026-01-15T01:00+00:00"],
        "fetched_at": "2026-01-15T00:00+00:00",
        "source": "open-meteo",
        "resolution_hours": 1.0,
        "valid_hours": 2,
    }
    result = forecast_from_outdoor(outdoor, "room-99")
    assert result["outdoor_temp_c"] == [1.0, 2.0]
    assert result["outdoor_pm25_ugm3"] == [10.0, 11.0]


# ---------------------------------------------------------------------------
# Live network test (skipped by default)
# ---------------------------------------------------------------------------

@pytest.mark.network
def test_fetch_outdoor_live():
    """Calls real Open-Meteo for Mumbai (19.07, 72.87) — requires internet."""
    result = fetch_outdoor(lat=19.07, lon=72.87, hours=25)
    assert isinstance(result["outdoor_temp_c"], list)
    assert len(result["outdoor_temp_c"]) > 0
    assert isinstance(result["outdoor_pm25_ugm3"], list)
    assert len(result["outdoor_pm25_ugm3"]) > 0
    assert result["source"] == "open-meteo"
    assert result["valid_hours"] >= 0
