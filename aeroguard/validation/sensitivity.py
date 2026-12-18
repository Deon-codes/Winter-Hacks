"""One-at-a-time sensitivity analysis.

For each uncertain parameter, the value is fixed at its prior minimum and prior
maximum (through ``Settings.parameter_overrides``) and the deterministic planner
is re-run on a fixed reference scenario. Outputs compared:

- occupied CO2 hours above 1000 ppm;
- mean occupied PM2.5;
- energy consumption;
- cost;
- recommended ventilation duration (total window-open minutes in the plan).

The search grid is reduced (60-minute start interval, deterministic nominal
model) so the sweep stays practical. The reduction is reported in the output.
"""

from __future__ import annotations

from datetime import datetime, timedelta, timezone
from typing import Any

import numpy as np

from aeroguard.config import Settings
from aeroguard.optimisation.planner import generate_plan_detailed
from aeroguard.physics import parameters as param_registry
from aeroguard.schemas.forecast import Forecast
from aeroguard.schemas.room import Room

SENSITIVITY_OUTPUTS = (
    "hours_co2_above_1000",
    "mean_pm25_occupied",
    "energy_kwh",
    "cost",
    "recommended_ventilation_minutes",
)


def default_scenario() -> tuple[Room, Forecast]:
    """Reference scenario used for sensitivity and replay (documented demo room)."""
    room = Room(
        id="reference-bedroom",
        volume_m3=32,
        occupants=1,
        window={"type": "casement", "area_m2": 1.5},
        envelope={"insulation": "average"},
        heater={"type": "radiator", "power_w": 2000, "setpoint_c": 20},
        purifier={"cadr_m3h": 150},
        comfort_floor_c=18,
        location={"lat": 59.33, "lon": 18.06},
        wake_time="07:00",
        tariff_per_kwh=0.2,
    )
    start = datetime(2026, 1, 15, 0, 0, tzinfo=timezone.utc)
    ts = [start + timedelta(hours=h) for h in range(25)]
    forecast = Forecast(
        timestamps=ts,
        outdoor_temp_c=[round(-4.0 + 3.0 * float(np.sin(h / 24.0 * 2.0 * np.pi)), 3) for h in range(25)],
        outdoor_pm25_ugm3=[round(18.0 + 8.0 * float(np.cos(h / 24.0 * 2.0 * np.pi)), 3) for h in range(25)],
        metadata={
            "generated_at": start,
            "source": "scenario_assumption",
            "resolution_hours": 1.0,
            "station_distance_km": 5.0,
            "has_local_observations": False,
        },
    )
    return room, forecast


def _sensitivity_parameters(room: Room) -> list[str]:
    u_name = param_registry.u_value_parameter_name(room.envelope.insulation)
    names = [
        "co2_generation_sleeping_lph",
        "co2_generation_awake_lph",
        "outdoor_co2_ppm",
        "air_exchange_closed_ach",
        "air_exchange_open_cracked_ach",
        "air_exchange_open_wide_ach",
        "pm25_penetration_factor",
        "pm25_deposition_rate_per_h",
        "purifier_effectiveness_factor",
        "purifier_electric_power_w",
        u_name,
        "h_air_mass_w_m2k",
        "thermal_mass_j_per_m3k",
        "people_heat_sleeping_w",
        "people_heat_awake_w",
    ]
    if room.purifier is None:
        names = [n for n in names if not n.startswith("purifier_")]
    return names


def _run_once(room: Room, forecast: Forecast, overrides: dict[str, float], base: Settings) -> dict[str, float]:
    settings = base.model_copy(update={"parameter_overrides": overrides})
    outcome = generate_plan_detailed(room, forecast, settings, now=forecast.start_time)
    plan = outcome.plan
    window_minutes = sum(
        (a.end - a.start).total_seconds() / 60.0 for a in plan.actions if a.type == "window"
    )
    return {
        "hours_co2_above_1000": float(plan.metrics.hours_co2_above_1000),
        "mean_pm25_occupied": float(plan.metrics.mean_pm25_occupied),
        "energy_kwh": float(plan.metrics.energy_kwh),
        "cost": float(plan.metrics.cost),
        "recommended_ventilation_minutes": float(window_minutes),
    }


def run_sensitivity_analysis(
    settings: Settings | None = None,
    *,
    room: Room | None = None,
    forecast: Forecast | None = None,
) -> dict[str, Any]:
    """Run the one-at-a-time sensitivity sweep and return a machine-readable report."""
    base = (settings or Settings()).model_copy(
        update={
            "mc_samples": 0,
            "window_start_interval_minutes": 60,
        }
    )
    if room is None or forecast is None:
        default_room, default_forecast = default_scenario()
        room = room or default_room
        forecast = forecast or default_forecast

    baseline = _run_once(room, forecast, {}, base)
    parameters_report: list[dict[str, Any]] = []
    for name in _sensitivity_parameters(room):
        spec = param_registry.get_parameter(name)
        low_override = {name: spec.minimum}
        high_override = {name: spec.maximum}
        if name == "air_exchange_closed_ach":
            # Allow the measured range upper end for this sensitivity probe.
            high_override = {name: spec.maximum}
        at_min = _run_once(room, forecast, low_override, base)
        at_max = _run_once(room, forecast, high_override, base)
        outputs: dict[str, Any] = {}
        for output in SENSITIVITY_OUTPUTS:
            delta = float(at_max[output] - at_min[output])
            outputs[output] = {
                "at_min": round(float(at_min[output]), 4),
                "at_max": round(float(at_max[output]), 4),
                "delta": round(delta, 4),
                "abs_delta": round(abs(delta), 4),
            }
        parameters_report.append(
            {
                "name": name,
                "description": spec.description,
                "unit": spec.unit,
                "minimum": spec.minimum,
                "maximum": spec.maximum,
                "evidence": spec.evidence,
                "outputs": outputs,
            }
        )

    ranking: dict[str, list[dict[str, Any]]] = {}
    for output in SENSITIVITY_OUTPUTS:
        ordered = sorted(
            parameters_report,
            key=lambda p: (-p["outputs"][output]["abs_delta"], p["name"]),
        )
        ranking[output] = [
            {
                "parameter": p["name"],
                "abs_delta": p["outputs"][output]["abs_delta"],
                "delta": p["outputs"][output]["delta"],
            }
            for p in ordered
        ]

    return {
        "status": "completed",
        "method": (
            "One-at-a-time sweep from prior minimum to prior maximum using fixed parameter "
            "overrides. Deterministic planner (mc_samples=0) on a reduced search grid "
            "(window start every 60 minutes)."
        ),
        "search_reduction_note": (
            "Sensitivity runs use a 60-minute window-start interval instead of 15 minutes to "
            "keep the sweep practical; recommended ventilation duration is therefore quantised "
            "to the reduced grid."
        ),
        "scenario": {
            "room_id": room.id,
            "volume_m3": room.volume_m3,
            "occupants": room.occupants,
            "insulation": room.envelope.insulation,
            "comfort_floor_c": room.comfort_floor_c,
            "has_purifier": room.purifier is not None,
            "forecast_start": forecast.start_time.isoformat(),
        },
        "baseline_outputs": {k: round(v, 4) for k, v in baseline.items()},
        "outputs": list(SENSITIVITY_OUTPUTS),
        "parameters": parameters_report,
        "ranking": ranking,
    }
