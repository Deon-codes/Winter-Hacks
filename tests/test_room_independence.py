"""End-to-end tests for bedroom and living room independence.

Member 3 (Deon) — Integration tests verifying that bedroom and living room
simulations remain completely independent, with no state leakage between rooms.
"""

from __future__ import annotations

from datetime import datetime, timezone

import pytest

from aeroguard.api.handler import lambda_handler
from aeroguard.config import Settings
from aeroguard.schemas.forecast import Forecast
from aeroguard.schemas.room import (
    EnvelopeSpec,
    HeaterSpec,
    LocationSpec,
    PurifierSpec,
    Room,
    WindowSpec,
)


@pytest.fixture
def bedroom_room() -> Room:
    """Standard bedroom configuration."""
    return Room(
        id="Bedroom",
        volume_m3=36.0,  # 4m x 3m x 3m
        occupants=2,
        window=WindowSpec(type="casement", area_m2=1.5),
        envelope=EnvelopeSpec(insulation="average"),
        heater=HeaterSpec(type="electric", power_w=1500, setpoint_c=21.0),
        purifier=PurifierSpec(cadr_m3h=240.0),
        location=LocationSpec(lat=28.61, lon=77.21),
        wake_time="07:00",
        comfort_floor_c=18.0,
        tariff_per_kwh=8.0,
    )


@pytest.fixture
def living_room() -> Room:
    """Standard living room configuration with DIFFERENT parameters."""
    return Room(
        id="Living Room",
        volume_m3=60.0,  # 5m x 4m x 3m — LARGER
        occupants=4,  # DIFFERENT — more people
        window=WindowSpec(type="sliding", area_m2=2.5),  # DIFFERENT — larger window
        envelope=EnvelopeSpec(insulation="good"),  # DIFFERENT — better insulation
        heater=HeaterSpec(type="electric", power_w=2000, setpoint_c=22.0),  # DIFFERENT — higher setpoint
        purifier=PurifierSpec(cadr_m3h=400.0),  # DIFFERENT — more powerful
        location=LocationSpec(lat=28.61, lon=77.21),
        wake_time="08:00",  # DIFFERENT — wake time
        comfort_floor_c=19.0,  # DIFFERENT — comfort floor
        tariff_per_kwh=8.0,
    )


@pytest.fixture
def test_forecast() -> Forecast:
    """Standard 24-hour forecast for testing."""
    start = datetime.now(timezone.utc).replace(minute=0, second=0, microsecond=0)
    return Forecast(
        start=start,
        interval_minutes=60,
        outdoor_temp_c=[10.0 + i * 0.5 for i in range(25)],  # 10-22°C ramp
        outdoor_pm25_ugm3=[50.0 - i for i in range(25)],  # 50-26 declining PM2.5
        outdoor_co2_ppm=[420.0] * 25,
        metadata={"source": "test_forecast"},
    )


class TestRoomIndependenceViaDirect:
    """Test room independence via direct handler invocation."""

    def test_simulate_bedroom_then_living_room(self, bedroom_room, living_room, test_forecast):
        """Simulate bedroom, then living room. Verify results differ and are independent."""
        settings = Settings(mc_samples=0)  # Deterministic for reproducibility

        # 1. Simulate bedroom
        bedroom_event = {
            "route": "/simulate",
            "body": {
                "room": bedroom_room.model_dump(),
                "forecast": test_forecast.model_dump(),
                "actions": [],
                "timestep_minutes": 15,
                "horizon_hours": 24,
            },
        }
        bedroom_response = lambda_handler(bedroom_event, None, settings=settings)
        assert "co2_ppm" in bedroom_response
        assert len(bedroom_response["co2_ppm"]) == 97
        bedroom_co2 = bedroom_response["co2_ppm"]
        bedroom_metrics = bedroom_response["metrics"]

        # 2. Simulate living room (different parameters)
        living_room_event = {
            "route": "/simulate",
            "body": {
                "room": living_room.model_dump(),
                "forecast": test_forecast.model_dump(),
                "actions": [],
                "timestep_minutes": 15,
                "horizon_hours": 24,
            },
        }
        living_room_response = lambda_handler(living_room_event, None, settings=settings)
        assert "co2_ppm" in living_room_response
        assert len(living_room_response["co2_ppm"]) == 97
        living_room_co2 = living_room_response["co2_ppm"]
        living_room_metrics = living_room_response["metrics"]

        # 3. Verify results are DIFFERENT (living room has 4 occupants vs 2, larger volume)
        # CO2 build-up should be different
        assert bedroom_co2 != living_room_co2, "Bedroom and living room CO2 should differ"
        assert bedroom_metrics != living_room_metrics, "Metrics should differ"

        # Living room has 4 occupants but larger volume, so CO2 behavior will differ
        # We just verify they're not identical (state independence)
        
        # 4. Simulate bedroom AGAIN and verify it's identical to first bedroom simulation
        bedroom_response_2 = lambda_handler(bedroom_event, None, settings=settings)
        assert bedroom_response_2["co2_ppm"] == bedroom_co2, \
            "Second bedroom simulation should match first (no state leakage from living room)"
        assert bedroom_response_2["metrics"] == bedroom_metrics

    def test_plan_bedroom_then_living_room(self, bedroom_room, living_room, test_forecast):
        """Generate plans for bedroom, then living room. Verify independence."""
        settings = Settings(mc_samples=0, max_full_candidates=16)

        # 1. Generate bedroom plan
        bedroom_event = {
            "route": "/plan",
            "body": {
                "room": bedroom_room.model_dump(),
                "forecast": test_forecast.model_dump(),
                "recommendation": "balanced",
            },
        }
        bedroom_plan = lambda_handler(bedroom_event, None, settings=settings)
        assert "actions" in bedroom_plan
        assert "metrics" in bedroom_plan
        bedroom_actions = bedroom_plan["actions"]
        bedroom_metrics = bedroom_plan["metrics"]

        # 2. Generate living room plan
        living_room_event = {
            "route": "/plan",
            "body": {
                "room": living_room.model_dump(),
                "forecast": test_forecast.model_dump(),
                "recommendation": "balanced",
            },
        }
        living_room_plan = lambda_handler(living_room_event, None, settings=settings)
        assert "actions" in living_room_plan
        assert "metrics" in living_room_plan
        living_room_actions = living_room_plan["actions"]
        living_room_metrics = living_room_plan["metrics"]

        # 3. Verify plans are DIFFERENT
        # Different room sizes, occupants, and equipment should produce different plans
        assert (
            bedroom_metrics != living_room_metrics
            or bedroom_actions != living_room_actions
        ), "Bedroom and living room plans should differ"

        # 4. Generate bedroom plan AGAIN and verify consistency
        bedroom_plan_2 = lambda_handler(bedroom_event, None, settings=settings)
        assert bedroom_plan_2["metrics"] == bedroom_metrics, \
            "Second bedroom plan should match first (no state from living room)"


class TestRoomIndependenceStateless:
    """Verify that the handler is stateless (no global room state)."""

    def test_interleaved_simulations(self, bedroom_room, living_room, test_forecast):
        """Interleave bedroom and living room simulations to verify no crosstalk."""
        settings = Settings(mc_samples=0)

        bedroom_event = {
            "route": "/simulate",
            "body": {
                "room": bedroom_room.model_dump(),
                "forecast": test_forecast.model_dump(),
                "actions": [],
                "timestep_minutes": 15,
            },
        }
        living_room_event = {
            "route": "/simulate",
            "body": {
                "room": living_room.model_dump(),
                "forecast": test_forecast.model_dump(),
                "actions": [],
                "timestep_minutes": 15,
            },
        }

        # Interleaved calls
        b1 = lambda_handler(bedroom_event, None, settings=settings)
        l1 = lambda_handler(living_room_event, None, settings=settings)
        b2 = lambda_handler(bedroom_event, None, settings=settings)
        l2 = lambda_handler(living_room_event, None, settings=settings)
        b3 = lambda_handler(bedroom_event, None, settings=settings)

        # All bedroom calls should be identical
        assert b1["co2_ppm"] == b2["co2_ppm"] == b3["co2_ppm"]
        assert b1["metrics"] == b2["metrics"] == b3["metrics"]

        # All living room calls should be identical
        assert l1["co2_ppm"] == l2["co2_ppm"]
        assert l1["metrics"] == l2["metrics"]

        # Bedroom and living room should differ
        assert b1["co2_ppm"] != l1["co2_ppm"]

    def test_room_id_isolation(self, bedroom_room, living_room, test_forecast):
        """Verify that room ID alone does not leak state; full room parameters matter."""
        settings = Settings(mc_samples=0)

        # Same room ID but DIFFERENT parameters
        fake_bedroom = living_room.model_copy(update={"id": "Bedroom"})

        bedroom_event = {
            "route": "/simulate",
            "body": {
                "room": bedroom_room.model_dump(),
                "forecast": test_forecast.model_dump(),
                "actions": [],
            },
        }
        fake_bedroom_event = {
            "route": "/simulate",
            "body": {
                "room": fake_bedroom.model_dump(),
                "forecast": test_forecast.model_dump(),
                "actions": [],
            },
        }

        real_bedroom_response = lambda_handler(bedroom_event, None, settings=settings)
        fake_bedroom_response = lambda_handler(fake_bedroom_event, None, settings=settings)

        # Even with the same ID, results should differ because parameters differ
        assert real_bedroom_response["co2_ppm"] != fake_bedroom_response["co2_ppm"], \
            "Room results should depend on parameters, not just ID"
        assert real_bedroom_response["metrics"] != fake_bedroom_response["metrics"]


class TestChatContextIndependence:
    """Verify that chat context is built from the provided room, not global state."""

    def test_chat_context_per_room(self, bedroom_room, living_room, test_forecast):
        """Chat context should reflect the room provided in the request."""
        # This requires the intelligence routes to be integrated
        # We'll test context building, which is stateless

        from aeroguard.chat.context import build_chat_context

        bedroom_context = build_chat_context(
            room=bedroom_room,
            forecast=test_forecast,
            plan=None,
            preferences=None,
            now=datetime.now(timezone.utc),
        )
        living_room_context = build_chat_context(
            room=living_room,
            forecast=test_forecast,
            plan=None,
            preferences=None,
            now=datetime.now(timezone.utc),
        )

        # Contexts should differ
        assert bedroom_context.room.volume_m3 == 36.0
        assert living_room_context.room.volume_m3 == 60.0
        assert bedroom_context.room.occupants == 2
        assert living_room_context.room.occupants == 4

        # Verify no cross-contamination
        assert bedroom_context.room != living_room_context.room


if __name__ == "__main__":
    pytest.main([__file__, "-v"])
