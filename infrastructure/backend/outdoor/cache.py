"""Member 3 (Deon) — in-memory LRU grid-cell cache for outdoor weather data.

Thread-safe cache keyed by grid-cell string (see open_meteo.grid_cell_key).
Entries expire after ``ttl_seconds``; LRU eviction applies when ``maxsize``
is reached.
"""

from __future__ import annotations

import threading
import time
from collections import OrderedDict
from typing import Any


class OutdoorCache:
    """LRU cache for outdoor fetch results keyed by grid-cell string.

    Parameters
    ----------
    maxsize:
        Maximum number of grid cells to hold in memory.
    ttl_seconds:
        Seconds before a cached entry is considered stale.
    """

    def __init__(self, maxsize: int = 50, ttl_seconds: int = 3600) -> None:
        self._maxsize = maxsize
        self._ttl = ttl_seconds
        # OrderedDict maintains insertion order for LRU tracking.
        self._store: OrderedDict[str, dict[str, Any]] = OrderedDict()
        self._lock = threading.Lock()
        self._hits = 0
        self._misses = 0
        self._evictions = 0

    # ------------------------------------------------------------------
    # Public API
    # ------------------------------------------------------------------

    def get(self, cell_key: str) -> dict | None:
        """Return the cached data for *cell_key*, or ``None`` if absent/expired."""
        with self._lock:
            entry = self._store.get(cell_key)
            if entry is None:
                self._misses += 1
                return None
            if time.monotonic() - entry["_cached_at"] > self._ttl:
                # Expired — remove and report miss.
                del self._store[cell_key]
                self._misses += 1
                return None
            # Move to end (most recently used).
            self._store.move_to_end(cell_key)
            self._hits += 1
            return entry["data"]

    def put(self, cell_key: str, data: dict) -> None:
        """Store *data* under *cell_key*.  Evicts the LRU entry if full."""
        with self._lock:
            if cell_key in self._store:
                self._store.move_to_end(cell_key)
            elif len(self._store) >= self._maxsize:
                # Evict least-recently-used entry (first item).
                self._store.popitem(last=False)
                self._evictions += 1
            self._store[cell_key] = {"data": data, "_cached_at": time.monotonic()}

    def invalidate(self, cell_key: str) -> None:
        """Remove *cell_key* from the cache (no-op if absent)."""
        with self._lock:
            self._store.pop(cell_key, None)

    def stats(self) -> dict:
        """Return cache statistics.

        Returns
        -------
        dict with keys: ``size``, ``hits``, ``misses``, ``evictions``.
        """
        with self._lock:
            return {
                "size": len(self._store),
                "hits": self._hits,
                "misses": self._misses,
                "evictions": self._evictions,
            }
