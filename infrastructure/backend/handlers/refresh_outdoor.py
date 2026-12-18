"""Member 3 (Deon) — Lambda handler for the EventBridge Scheduler hourly outdoor refresh.

Reads all rooms from DynamoDB, deduplicates by grid cell, fetches fresh
outdoor data for up to 20 unique cells, and persists results via OutdoorTable.
Uses OutdoorCache to skip redundant fetches within the same invocation.

Error handling
--------------
- Per-cell fetch failures are caught, logged, and accumulated in ``errors``.
  The handler continues processing remaining cells.
- DynamoDB connectivity failures on startup are fatal: the handler returns
  a structured error response so Step Functions can retry.
- Credentials are never logged.  Errors report class + message only.
- The return value distinguishes success from partial/total failure so Step
  Functions catch states can branch on ``$.errors`` being non-empty.
"""

from __future__ import annotations

import logging
import os
from datetime import datetime, timezone
from typing import Any

from infrastructure.backend.db.outdoor import OutdoorTable
from infrastructure.backend.db.rooms import RoomsTable
from infrastructure.backend.outdoor.cache import OutdoorCache
from infrastructure.backend.outdoor.open_meteo import (
    OutdoorFetchError,
    fetch_outdoor,
    grid_cell_key,
)

logger = logging.getLogger(__name__)

_MAX_CELLS = 20
_REGION = os.environ.get("AWS_REGION", "ap-south-1")
_ROOMS_TABLE = os.environ.get("ROOMS_TABLE_NAME", "aeroguard-rooms")
_OUTDOOR_TABLE = os.environ.get("OUTDOOR_TABLE_NAME", "aeroguard-outdoor")


def handler(event: dict, context: Any = None) -> dict:
    """EventBridge Scheduler entry point for hourly outdoor data refresh.

    Returns
    -------
    dict with keys:
    - ``refreshed_cells``: number of cells successfully fetched and stored.
    - ``skipped``: cells beyond the cap or already cached.
    - ``errors``: list of error strings (class: message, no credentials).
    - ``status``: ``"ok"`` if no errors, ``"partial"`` if some cells failed,
      ``"failed"`` if no cells were processed at all.
    """
    cache = OutdoorCache(maxsize=_MAX_CELLS + 10, ttl_seconds=3600)
    refreshed_cells: list[str] = []
    skipped = 0
    errors: list[str] = []

    # --- Connect to DynamoDB tables ---
    try:
        rooms_table = RoomsTable(table_name=_ROOMS_TABLE, region=_REGION)
        outdoor_table = OutdoorTable(table_name=_OUTDOOR_TABLE, region=_REGION)
    except Exception as exc:  # noqa: BLE001
        # Fatal — cannot proceed without table connections.
        err_msg = f"{type(exc).__name__}: {exc}"
        logger.error("refresh_outdoor: failed to connect to DynamoDB: %s", err_msg)
        return {
            "refreshed_cells": 0,
            "skipped": 0,
            "errors": [f"DynamoDB connection failed: {err_msg}"],
            "status": "failed",
        }

    # --- Collect all rooms across all owners ---
    try:
        rooms = rooms_table.scan_all_rooms()
    except Exception as exc:  # noqa: BLE001
        err_msg = f"{type(exc).__name__}: {exc}"
        logger.error("refresh_outdoor: failed to scan rooms: %s", err_msg)
        return {
            "refreshed_cells": 0,
            "skipped": 0,
            "errors": [f"Rooms scan failed: {err_msg}"],
            "status": "failed",
        }

    # --- Deduplicate by grid cell ---
    seen_cells: dict[str, tuple[float, float]] = {}
    for room in rooms:
        room_dict = room.get("room", {})
        location = room_dict.get("location", {})
        lat = location.get("lat")
        lon = location.get("lon")
        if lat is None or lon is None:
            continue
        try:
            cell = grid_cell_key(float(lat), float(lon))
        except Exception:  # noqa: BLE001
            continue
        if cell not in seen_cells:
            seen_cells[cell] = (float(lat), float(lon))

    total_cells = len(seen_cells)
    capped_cells = dict(list(seen_cells.items())[:_MAX_CELLS])
    skipped += max(0, total_cells - _MAX_CELLS)

    # --- Fetch and persist per cell ---
    for cell_key, (lat, lon) in capped_cells.items():
        # In-invocation cache prevents double-fetching the same cell.
        if cache.get(cell_key) is not None:
            skipped += 1
            continue

        # Fetch from Open-Meteo.
        try:
            outdoor = fetch_outdoor(lat, lon)
        except OutdoorFetchError as exc:
            err_msg = f"OutdoorFetchError for cell {cell_key}: {exc}"
            logger.warning("refresh_outdoor: %s", err_msg)
            errors.append(err_msg)
            continue
        except Exception as exc:  # noqa: BLE001
            err_msg = f"{type(exc).__name__} for cell {cell_key}: {exc}"
            logger.warning("refresh_outdoor: unexpected fetch error: %s", err_msg)
            errors.append(err_msg)
            continue

        # Persist to DynamoDB.
        try:
            outdoor_table.put_outdoor(cell_key, outdoor)
        except Exception as exc:  # noqa: BLE001
            err_msg = f"{type(exc).__name__} writing cell {cell_key}: {exc}"
            logger.error("refresh_outdoor: DynamoDB write failed: %s", err_msg)
            errors.append(err_msg)
            # Do not add to refreshed_cells — write failed.
            continue

        cache.put(cell_key, outdoor)
        refreshed_cells.append(cell_key)
        logger.info("refresh_outdoor: refreshed cell %s", cell_key)

    # --- Determine overall status ---
    if not errors:
        status = "ok"
    elif refreshed_cells:
        status = "partial"
    else:
        status = "failed"

    return {
        "refreshed_cells": len(refreshed_cells),
        "skipped": skipped,
        "errors": errors,
        "status": status,
    }
