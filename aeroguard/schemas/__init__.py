"""Pydantic schemas for the shared AeroGuard contract."""

from __future__ import annotations

from aeroguard.schemas.forecast import (
    Forecast,
    ForecastMetadata,
    StationCalibration,
)
from aeroguard.schemas.plan import (
    Action,
    Alternative,
    ConfidenceOutput,
    DoNothingComparison,
    InitialState,
    OccupancySegment,
    Plan,
    PlanMetrics,
    PlanRequest,
    Predicted,
    PredictedBand,
    SimulationRequest,
    SimulationResponse,
    ValidateRequest,
    ValidateResponse,
)
from aeroguard.schemas.room import (
    EnvelopeSpec,
    HeaterSpec,
    LocationSpec,
    PurifierSpec,
    Room,
    WindowSpec,
)

__all__ = [
    "Action",
    "Alternative",
    "ConfidenceOutput",
    "DoNothingComparison",
    "EnvelopeSpec",
    "Forecast",
    "ForecastMetadata",
    "HeaterSpec",
    "InitialState",
    "LocationSpec",
    "OccupancySegment",
    "Plan",
    "PlanMetrics",
    "PlanRequest",
    "Predicted",
    "PredictedBand",
    "PurifierSpec",
    "Room",
    "SimulationRequest",
    "SimulationResponse",
    "StationCalibration",
    "ValidateRequest",
    "ValidateResponse",
    "WindowSpec",
]
