"""Tests for affordability preferences and no-purchase scenario comparison."""

from __future__ import annotations

import pytest
from pydantic import ValidationError

from aeroguard.affordability import AffordabilityPreferences, compare_scenarios
from aeroguard.api.intelligence import AffordabilitySimulationRequest
from tests.conftest import START, make_room


def _prefs(**overrides) -> AffordabilityPreferences:
    data = {
        "planning_mode": "no_purchase",
        "owns_purifier": False,
        "has_table_fan": True,
        "has_exhaust_fan": False,
        "willing_to_purchase": False,
        "budget": 0,
        "currency": "INR",
        "prefer_no_cost": True,
    }
    data.update(overrides)
    return AffordabilityPreferences.model_validate(data)


def test_skipped_answers_are_not_treated_as_answers():
    prefs = AffordabilityPreferences()
    assert prefs.owns_purifier is None
    assert prefs.budget is None
    assert prefs.zero_spend is False
    assert set(prefs.unknown_answers()) >= {"purifier ownership", "budget", "willingness to purchase"}


def test_zero_spend_modes():
    assert _prefs().zero_spend
    assert AffordabilityPreferences(budget=0, willing_to_purchase=True).zero_spend
    assert AffordabilityPreferences(willing_to_purchase=False).zero_spend
    assert AffordabilityPreferences(budget=500, willing_to_purchase=True).zero_spend is False
    assert AffordabilityPreferences(budget=500, planning_mode="affordable_alternatives").effective_mode == "affordable_alternatives"


def test_preferences_validation_rejects_bad_values():
    with pytest.raises(ValidationError):
        AffordabilityPreferences(budget=-1)
    with pytest.raises(ValidationError):
        AffordabilityPreferences(currency="rupees")
    with pytest.raises(ValidationError):
        AffordabilityPreferences(budget=0, planning_mode="affordable_alternatives")


def test_no_purchase_removes_purifier_and_keeps_co2_unchanged(demo_room, demo_forecast, fast_settings):
    assert demo_room.purifier is not None
    comparison = compare_scenarios(
        demo_room,
        demo_forecast,
        _prefs(),
        settings=fast_settings,
        reference_time=START,
    )
    by_key = {s.key: s for s in comparison.scenarios}
    current = by_key["current"]
    no_purchase = by_key["no_purchase"]
    assert current.status == "evaluated" and no_purchase.status == "evaluated"
    assert no_purchase.equipment == []
    assert no_purchase.additional_equipment_cost == 0.0
    # A purifier never affects CO2.
    assert no_purchase.metrics.hours_co2_above_1000 == pytest.approx(current.metrics.hours_co2_above_1000)
    # Filtration removal disappears, so occupied PM2.5 cannot improve.
    assert no_purchase.metrics.mean_pm25_occupied >= current.metrics.mean_pm25_occupied
    # No purifier energy.
    assert no_purchase.metrics.energy_kwh <= current.metrics.energy_kwh
    # Comfort floor still applies.
    assert no_purchase.metrics.min_temp_c >= demo_room.comfort_floor_c - 1e-6
    assert comparison.purifier_never_affects_co2 is True


def test_room_without_purifier_gets_a_valid_plan(demo_forecast, fast_settings):
    room = make_room(purifier=None)
    comparison = compare_scenarios(
        room,
        demo_forecast,
        _prefs(owns_purifier=False),
        settings=fast_settings,
        reference_time=START,
    )
    by_key = {s.key: s for s in comparison.scenarios}
    assert by_key["current"].status == "evaluated"
    assert by_key["no_purchase"].status == "evaluated"
    # No purifier is simulated anywhere.
    assert by_key["current"].metrics == by_key["no_purchase"].metrics
    assert by_key["conventional_purifier"].status == "not_available"
    assert any("will not invent" in note for note in by_key["conventional_purifier"].notes)


def test_unverified_solution_is_not_simulated(demo_room, demo_forecast, fast_settings):
    comparison = compare_scenarios(
        demo_room,
        demo_forecast,
        _prefs(),
        settings=fast_settings,
        reference_time=START,
    )
    affordable = next(s for s in comparison.scenarios if s.key == "affordable_intervention")
    assert affordable.status == "not_quantified"
    assert affordable.metrics is None
    assert affordable.solution_ids  # options are listed
    assert any("verified CADR" in note for note in affordable.notes)


def test_zero_spend_does_not_require_a_purchase(demo_room, demo_forecast, fast_settings):
    comparison = compare_scenarios(
        demo_room,
        demo_forecast,
        _prefs(budget=0),
        settings=fast_settings,
        reference_time=START,
    )
    no_purchase = next(s for s in comparison.scenarios if s.key == "no_purchase")
    assert no_purchase.additional_equipment_cost == 0.0
    assert no_purchase.cost_basis == "free_to_user"
    for scenario in comparison.scenarios:
        assert scenario.key in {"current", "no_purchase", "affordable_intervention", "conventional_purifier"}
    assert any("Equipment cost is shown separately" in a for a in comparison.assumptions)


def test_infeasible_comfort_floor_is_reported_not_hidden(demo_forecast, fast_settings):
    cold_room = make_room(comfort_floor_c=30.0, heater={"type": "none", "power_w": 0.0, "setpoint_c": 20.0})
    comparison = compare_scenarios(
        cold_room,
        demo_forecast,
        _prefs(),
        settings=fast_settings,
        reference_time=START,
    )
    assert all(s.status != "evaluated" or s.metrics is None for s in comparison.scenarios)
    assert comparison.recommendation.startswith("No feasible scenario")


def test_affordability_simulation_request_limits_samples(demo_room, demo_forecast):
    payload = {
        "room": demo_room.model_dump(mode="json"),
        "forecast": demo_forecast.model_dump(mode="json"),
        "mc_samples": 201,
    }
    with pytest.raises(ValidationError):
        AffordabilitySimulationRequest.model_validate(payload)
    ok = AffordabilitySimulationRequest.model_validate({**payload, "mc_samples": 0, "timestep_minutes": 15})
    assert ok.mc_samples == 0
