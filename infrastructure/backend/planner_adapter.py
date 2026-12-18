"""Member 3 (Deon) — Integration adapter between Member 3's Lambda context and
Member 1's planner engine.

# Calls aeroguard.api.handler.lambda_handler — owned by Member 1 (Aahana).
# Do not modify the engine.

Stub mode
---------
A stub plan is returned **only** when the environment variable
``AEROGUARD_STUB_PLANNER=1`` is set.  This mode exists for local development
and test runs where the full physics engine is too slow or unavailable.

In all other modes, planner failures raise ``PlannerError`` so the caller can
handle them explicitly (e.g. Step Functions retry, 500 response to the client).
Stub plans are never sent to real users or notification pipelines.
"""

from __future__ import annotations

import json
import os
from datetime import datetime, timezone


class PlannerError(Exception):
    """Raised when the planner engine fails and stub mode is not enabled."""

    def __init__(self, message: str, cause: Exception | None = None) -> None:
        super().__init__(message)
        self.cause = cause


def _stub_mode_enabled() -> bool:
    return os.environ.get("AEROGUARD_STUB_PLANNER", "").strip() == "1"


def run_plan(room_dict: dict, outdoor_dict: dict) -> dict:
    """Call Member 1's planner engine and return the plan as a dict.

    Constructs a direct-invocation event and calls ``lambda_handler``.

    Parameters
    ----------
    room_dict:
        Room contract dict (see aeroguard/schemas/room.py).
    outdoor_dict:
        Forecast-compatible dict (timestamps + arrays; see
        aeroguard/schemas/forecast.py).

    Returns
    -------
    dict
        Plan contract dict.  If ``AEROGUARD_STUB_PLANNER=1`` and the engine
        fails, returns a stub dict with ``"stub": True``.

    Raises
    ------
    PlannerError
        When the engine fails and stub mode is **not** enabled.  The caller
        (Lambda handler / Step Functions) must handle or propagate this.
    """
    # Calls aeroguard.api.handler.lambda_handler — owned by Member 1 (Aahana).
    # Do not modify the engine.
    from aeroguard.api.handler import lambda_handler  # type: ignore[import]

    event = {
        "route": "/plan",
        "body": {
            "room": room_dict,
            "forecast": outdoor_dict,
        },
    }

    try:
        result = lambda_handler(event)
    except Exception as exc:
        return _handle_engine_failure(str(exc), exc)

    if isinstance(result, dict) and result.get("error"):
        msg = result.get("message", "Engine returned an error response.")
        return _handle_engine_failure(msg, None)

    if not isinstance(result, dict):
        msg = f"Unexpected engine output type: {type(result).__name__}"
        return _handle_engine_failure(msg, None)

    return result


def _handle_engine_failure(reason: str, cause: Exception | None) -> dict:
    """Either raise PlannerError or return a stub depending on environment."""
    if _stub_mode_enabled():
        return _make_stub(reason)
    raise PlannerError(
        f"Planner engine failed: {reason}. "
        "Set AEROGUARD_STUB_PLANNER=1 for local development stub mode.",
        cause=cause,
    )


def _make_stub(reason: str) -> dict:
    """Return a minimal valid Plan dict with stub=True.

    All required Plan contract keys are present so consumers can always access
    ``plan["metrics"]``, ``plan["actions"]``, etc. without branching.

    Only called when ``AEROGUARD_STUB_PLANNER=1``.  Never sent to real users.
    """
    from aeroguard.schemas.plan import (  # type: ignore[import]
        ConfidenceOutput,
        DoNothingComparison,
        Plan,
        PlanMetrics,
        Predicted,
        PredictedBand,
    )

    now = datetime.now(timezone.utc)
    band = PredictedBand(p10=[0.0], p50=[0.0], p90=[0.0])
    predicted = Predicted(co2_ppm=band, pm25_ugm3=band, temp_c=band)
    zero_metrics = PlanMetrics(
        hours_co2_above_1000=0.0,
        mean_pm25_occupied=0.0,
        min_temp_c=0.0,
        energy_kwh=0.0,
        cost=0.0,
    )
    do_nothing = DoNothingComparison(
        description="Stub plan — engine unavailable.",
        metrics=zero_metrics,
    )
    plan = Plan(
        generated_at=now,
        horizon_h=24,
        actions=[],
        predicted=predicted,
        metrics=zero_metrics,
        alternatives=[],
        do_nothing=do_nothing,
        confidence=ConfidenceOutput(level="low", reasons=[f"Stub plan: {reason}"]),
    )
    plan_dict = json.loads(plan.model_dump_json())
    plan_dict["stub"] = True
    plan_dict["reason"] = reason
    return plan_dict
