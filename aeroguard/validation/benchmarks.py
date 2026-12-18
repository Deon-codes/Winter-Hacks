"""Analytical benchmarks and model sanity checks.

These checks validate the numerical implementation against closed-form
solutions and physical monotonicity. They are model sanity checks, not
real-room measurements.
"""

from __future__ import annotations

import math
from dataclasses import dataclass, field
from typing import Any

import numpy as np

from aeroguard.config import Settings
from aeroguard.optimisation.candidates import CandidatePlan, WindowEvent
from aeroguard.optimisation.robustness import simulate_candidates
from aeroguard.physics import co2 as co2_model
from aeroguard.physics import pm25 as pm25_model
from aeroguard.physics import thermal as thermal_model
from aeroguard.schemas.forecast import Forecast
from aeroguard.schemas.room import Room
from aeroguard.simulation.engine import prepare_forecast
from aeroguard.simulation.schedules import TimeGrid, build_occupancy
from datetime import datetime, timedelta, timezone


@dataclass
class BenchmarkResult:
    name: str
    category: str
    passed: bool
    expected: Any
    actual: Any
    tolerance: Any
    description: str
    details: dict[str, Any] = field(default_factory=dict)

    def to_dict(self) -> dict[str, Any]:
        return {
            "name": self.name,
            "category": self.category,
            "passed": bool(self.passed),
            "expected": self.expected,
            "actual": self.actual,
            "tolerance": self.tolerance,
            "description": self.description,
            "details": self.details,
        }


def _co2_benchmarks() -> list[BenchmarkResult]:
    results: list[BenchmarkResult] = []

    # Required benchmark: 32 m3 bedroom, one sleeping occupant, 11 L/h, 1.1 ACH, 420 ppm.
    eq = float(co2_model.co2_equilibrium_ppm(11.0, 32.0, 1.1, 420.0))
    expected_formula = 420.0 + 11.0 * 1000.0 / (32.0 * 1.1)  # 732.5
    results.append(
        BenchmarkResult(
            name="co2_benchmark_32m3_sleeper_1_1_ach",
            category="co2",
            passed=abs(eq - 730.0) <= 15.0 and abs(eq - expected_formula) <= 1e-9,
            expected={"approx_ppm": 730.0, "analytical_ppm": round(expected_formula, 3)},
            actual=round(eq, 3),
            tolerance="±15 ppm around the documented ~730 ppm sanity value",
            description=(
                "Documented sanity check: 32 m3 bedroom, one sleeping occupant (11 L/h), "
                "1.1 ACH, outdoor CO2 420 ppm. Model sanity check, not a field measurement."
            ),
        )
    )

    # Low ventilation comparison at 0.3 ACH.
    eq_low = float(co2_model.co2_equilibrium_ppm(11.0, 32.0, 0.3, 420.0))
    expected_low = 420.0 + 11.0 * 1000.0 / (32.0 * 0.3)  # 1565.833
    results.append(
        BenchmarkResult(
            name="co2_low_ventilation_0_3_ach",
            category="co2",
            passed=abs(eq_low - expected_low) <= 1e-6 and eq_low > eq,
            expected=round(expected_low, 3),
            actual=round(eq_low, 3),
            tolerance="1e-6 ppm against the analytical formula",
            description=(
                "Low-ventilation comparison at 0.3 ACH (same bedroom): analytical equilibrium "
                "is much higher than at 1.1 ACH."
            ),
        )
    )

    # Steady state from long simulation matches the analytical expression.
    c_out, gen, volume, ach = 430.0, 17.0, 50.0, 0.8
    eq2 = float(co2_model.co2_equilibrium_ppm(gen, volume, ach, c_out))
    sim = co2_model.simulate_co2(
        c_out,
        c_out_ppm=c_out,
        generation_lph=gen,
        volume_m3=volume,
        ach_per_h=ach,
        dt_h=1.0,
    )
    # simulate_co2 runs 1 step when given scalars; call with explicit arrays for 72 h.
    n_hours = 72
    sim = co2_model.simulate_co2(
        c_out,
        c_out_ppm=np.full(n_hours, c_out),
        generation_lph=np.full(n_hours, gen),
        volume_m3=volume,
        ach_per_h=np.full(n_hours, ach),
        dt_h=1.0,
    )
    results.append(
        BenchmarkResult(
            name="co2_simulation_reaches_analytical_steady_state",
            category="co2",
            passed=abs(float(sim[-1]) - eq2) <= 1.0,
            expected=round(eq2, 3),
            actual=round(float(sim[-1]), 3),
            tolerance="±1 ppm after 72 h",
            description="Numerical integration converges to C_out + G*1000/(V*a).",
        )
    )

    # Exponential decay after ventilation with zero generation.
    c0, ach_decay = 1500.0, 1.0
    decay = co2_model.simulate_co2(
        c0,
        c_out_ppm=np.zeros(2),
        generation_lph=np.zeros(2),
        volume_m3=32.0,
        ach_per_h=np.full(2, ach_decay),
        dt_h=1.0,
    )
    expected_decay = [1500.0 * math.exp(-1.0), 1500.0 * math.exp(-2.0)]
    ok = np.allclose(decay[1:], expected_decay, atol=1e-6)
    results.append(
        BenchmarkResult(
            name="co2_exponential_decay",
            category="co2",
            passed=bool(ok),
            expected=[round(v, 4) for v in expected_decay],
            actual=[round(float(v), 4) for v in decay[1:]],
            tolerance="1e-6 ppm",
            description="With no generation, CO2 decays as C(t) = C0 * exp(-a*t).",
        )
    )

    # Monotonicity checks.
    eq_gen_low = float(co2_model.co2_equilibrium_ppm(11.0, 32.0, 0.6, 420.0))
    eq_gen_high = float(co2_model.co2_equilibrium_ppm(17.0, 32.0, 0.6, 420.0))
    results.append(
        BenchmarkResult(
            name="co2_higher_generation_increases_concentration",
            category="co2",
            passed=eq_gen_high > eq_gen_low,
            expected=f"{eq_gen_high:.2f} > {eq_gen_low:.2f}",
            actual=round(eq_gen_high - eq_gen_low, 3),
            tolerance="strict increase",
            description="Higher CO2 generation gives higher equilibrium CO2.",
        )
    )
    excess_low_ach = float(co2_model.co2_equilibrium_ppm(11.0, 32.0, 0.3, 420.0)) - 420.0
    excess_high_ach = float(co2_model.co2_equilibrium_ppm(11.0, 32.0, 1.1, 420.0)) - 420.0
    results.append(
        BenchmarkResult(
            name="co2_higher_ventilation_reduces_excess",
            category="co2",
            passed=excess_high_ach < excess_low_ach,
            expected=f"{excess_high_ach:.1f} < {excess_low_ach:.1f}",
            actual=round(excess_low_ach - excess_high_ach, 3),
            tolerance="strict decrease",
            description="Higher air exchange reduces the indoor CO2 excess over outdoors.",
        )
    )
    return results


def _pm25_benchmarks() -> list[BenchmarkResult]:
    results: list[BenchmarkResult] = []
    c_out, ach, pen, dep, cadr, volume = 20.0, 0.6, 0.765, 0.295, 96.0, 32.0
    formula = ach * pen * c_out / (ach + dep + cadr / volume)
    sim = pm25_model.simulate_pm25(
        0.0,
        c_out_ugm3=np.full(241, c_out),
        ach_per_h=ach,
        penetration=pen,
        deposition_k=dep,
        cadr_m3h=cadr,
        volume_m3=volume,
        dt_h=1.0,
        source_ug_h=0.0,
    )
    results.append(
        BenchmarkResult(
            name="pm25_steady_state_formula",
            category="pm25",
            passed=abs(float(sim[-1]) - formula) <= 0.01,
            expected=round(float(formula), 5),
            actual=round(float(sim[-1]), 5),
            tolerance="±0.01 ug/m3 after 240 h",
            description=(
                "Constant-condition steady state C_in = a*P*C_out / (a + k + CADR_eff/V) "
                "with zero internal source."
            ),
        )
    )
    no_purifier = pm25_model.pm25_equilibrium_ugm3(
        c_out, ach_per_h=ach, penetration=pen, deposition_k=dep, cadr_m3h=0.0, volume_m3=volume
    )
    results.append(
        BenchmarkResult(
            name="pm25_higher_cadr_reduces_concentration",
            category="pm25",
            passed=float(formula) < float(no_purifier),
            expected=f"{float(formula):.4f} < {float(no_purifier):.4f}",
            actual=round(float(no_purifier) - float(formula), 4),
            tolerance="strict decrease",
            description="A larger effective CADR lowers indoor PM2.5.",
        )
    )
    more_outdoor = pm25_model.pm25_equilibrium_ugm3(
        c_out * 2, ach_per_h=ach, penetration=pen, deposition_k=dep, cadr_m3h=cadr, volume_m3=volume
    )
    results.append(
        BenchmarkResult(
            name="pm25_higher_outdoor_increases_indoor",
            category="pm25",
            passed=float(more_outdoor) > float(formula),
            expected=f"{float(more_outdoor):.4f} > {float(formula):.4f}",
            actual=round(float(more_outdoor) - float(formula), 4),
            tolerance="strict increase",
            description="Higher outdoor PM2.5 raises indoor PM2.5 under identical conditions.",
        )
    )
    no_dep = pm25_model.pm25_equilibrium_ugm3(
        c_out, ach_per_h=ach, penetration=pen, deposition_k=0.0, cadr_m3h=cadr, volume_m3=volume
    )
    results.append(
        BenchmarkResult(
            name="pm25_deposition_reduces_concentration",
            category="pm25",
            passed=float(formula) < float(no_dep),
            expected=f"{float(formula):.4f} < {float(no_dep):.4f}",
            actual=round(float(no_dep) - float(formula), 4),
            tolerance="strict decrease",
            description="Positive deposition removes particles and lowers indoor PM2.5.",
        )
    )
    return results


def _thermal_benchmarks() -> list[BenchmarkResult]:
    results: list[BenchmarkResult] = []
    volume = 32.0
    c_a = thermal_model.air_heat_capacity_j_per_k(volume)
    c_m = thermal_model.thermal_mass_j_per_k(volume, 150_000.0)
    area = thermal_model.envelope_area_m2(volume)
    h_am = 3.0 * area
    h_mo = 0.5 * area
    t_out = np.full(49, -5.0)

    # Stability and thermostat holding under reasonable parameters.
    res = thermal_model.simulate_thermal(
        t_out_c=t_out,
        ach_per_h=0.6,
        h_am=h_am,
        h_mo=h_mo,
        c_a=c_a,
        c_m=c_m,
        volume_m3=volume,
        heater_power_w=2000.0,
        heater_setpoint_c=20.0,
        q_people_w=80.0,
        ta0_c=20.0,
        tm0_c=20.0,
        dt_h=0.25,
    )
    finite = np.all(np.isfinite(res.temp_air_c)) and np.all(np.isfinite(res.temp_mass_c))
    stable = bool(finite and np.max(np.abs(res.temp_air_c - 20.0)) < 0.5)
    results.append(
        BenchmarkResult(
            name="thermal_stability_and_setpoint_holding",
            category="thermal",
            passed=stable,
            expected="air temperature stays within 0.5 K of the 20 degC setpoint",
            actual=round(float(np.max(np.abs(res.temp_air_c - 20.0))), 4),
            tolerance="0.5 K",
            description="The exact exponential step is stable and the thermostat holds the setpoint.",
        )
    )

    # Open window increases heat loss: compare air temperature after a 10-minute opening.
    ach_open = np.full(48, 0.6)
    ach_open[4:6] = 9.0  # 30-minute opening at 5-min... here dt=0.25 h, 2 steps = 30 min
    res_open = thermal_model.simulate_thermal(
        t_out_c=t_out,
        ach_per_h=ach_open,
        h_am=h_am,
        h_mo=h_mo,
        c_a=c_a,
        c_m=c_m,
        volume_m3=volume,
        heater_power_w=2000.0,
        heater_setpoint_c=20.0,
        q_people_w=80.0,
        ta0_c=20.0,
        tm0_c=20.0,
        dt_h=0.25,
    )
    closed_min = float(np.min(res.temp_air_c))
    open_min = float(np.min(res_open.temp_air_c))
    results.append(
        BenchmarkResult(
            name="thermal_open_window_increases_heat_loss",
            category="thermal",
            passed=(open_min < closed_min - 0.05) and (res_open.energy_kwh > res.energy_kwh),
            expected="open-window minimum air temperature lower than closed-window minimum",
            actual={"closed_min_c": round(closed_min, 3), "open_min_c": round(open_min, 3)},
            tolerance="at least 0.05 K lower",
            description="Opening the window increases heat loss and air cools quickly.",
        )
    )

    # Higher heater output increases temperature when the heater is undersized.
    res_low = thermal_model.simulate_thermal(
        t_out_c=np.full(25, -15.0),
        ach_per_h=0.6,
        h_am=h_am,
        h_mo=h_mo,
        c_a=c_a,
        c_m=c_m,
        volume_m3=volume,
        heater_power_w=400.0,
        heater_setpoint_c=22.0,
        q_people_w=80.0,
        ta0_c=15.0,
        tm0_c=15.0,
        dt_h=0.25,
    )
    res_high = thermal_model.simulate_thermal(
        t_out_c=np.full(25, -15.0),
        ach_per_h=0.6,
        h_am=h_am,
        h_mo=h_mo,
        c_a=c_a,
        c_m=c_m,
        volume_m3=volume,
        heater_power_w=1200.0,
        heater_setpoint_c=22.0,
        q_people_w=80.0,
        ta0_c=15.0,
        tm0_c=15.0,
        dt_h=0.25,
    )
    results.append(
        BenchmarkResult(
            name="thermal_higher_heater_output_increases_temperature",
            category="thermal",
            passed=float(res_high.temp_air_c[-1]) > float(res_low.temp_air_c[-1]) + 0.5,
            expected=f"{float(res_high.temp_air_c[-1]):.2f} > {float(res_low.temp_air_c[-1]):.2f}",
            actual={
                "400W_final_c": round(float(res_low.temp_air_c[-1]), 3),
                "1200W_final_c": round(float(res_high.temp_air_c[-1]), 3),
            },
            tolerance="at least 0.5 K higher",
            description="With identical conditions, more heater power gives a warmer room.",
        )
    )

    # Thermal mass separates fast air response from slow mass response.
    n_steps = 8
    t_open = np.full(n_steps + 1, -10.0)
    ach_window = np.full(n_steps, 9.0)
    ta_arr = np.empty(n_steps + 1)
    tm_arr = np.empty(n_steps + 1)
    ta_arr[0], tm_arr[0] = 20.0, 20.0
    for k in range(n_steps):
        ta_arr[k + 1], tm_arr[k + 1] = thermal_model.thermal_step(
            ta_arr[k],
            tm_arr[k],
            t_out_c=-10.0,
            ach_per_h=ach_window[k],
            h_am=h_am,
            h_mo=h_mo,
            c_a=c_a,
            c_m=c_m,
            q_heater_w=0.0,
            q_people_w=0.0,
            volume_m3=volume,
            dt_s=300.0,
        )
    air_drop = 20.0 - float(ta_arr[-1])
    mass_drop = 20.0 - float(tm_arr[-1])
    results.append(
        BenchmarkResult(
            name="thermal_mass_slower_than_air",
            category="thermal",
            passed=(air_drop > mass_drop * 2.0) and mass_drop > 0.0,
            expected="air temperature drop at least twice the mass temperature drop",
            actual={"air_drop_c": round(air_drop, 3), "mass_drop_c": round(mass_drop, 3)},
            tolerance="air drop > 2 x mass drop",
            description=(
                "During a 40-minute window opening with no heater, the air node cools much "
                "faster than the wall/furniture mass node."
            ),
        )
    )

    op = thermal_model.operative_temperature_c(19.0, 21.0)
    results.append(
        BenchmarkResult(
            name="thermal_operative_temperature_proxy",
            category="thermal",
            passed=abs(float(op) - 20.0) <= 1e-9,
            expected=20.0,
            actual=float(op),
            tolerance="1e-9",
            description="Operative temperature proxy equals (T_air + T_mass) / 2.",
        )
    )
    return results


def _comfort_floor_benchmark() -> list[BenchmarkResult]:
    """Check that a floor-violating window plan is rejected by the actual filter."""
    start = datetime(2026, 1, 15, tzinfo=timezone.utc)
    room = Room(
        id="benchmark-room",
        volume_m3=32,
        occupants=1,
        window={"type": "casement", "area_m2": 1.5},
        envelope={"insulation": "poor"},
        heater={"type": "radiator", "power_w": 700, "setpoint_c": 18},
        purifier=None,
        comfort_floor_c=18,
        location={"lat": 59.3, "lon": 18.0},
        wake_time="07:00",
        tariff_per_kwh=0.2,
    )
    ts = [start + timedelta(hours=h) for h in range(25)]
    forecast = Forecast(
        timestamps=ts,
        outdoor_temp_c=[-18.0] * 25,
        outdoor_pm25_ugm3=[5.0] * 25,
    )
    settings = Settings(mc_samples=0, timestep_minutes=15, horizon_hours=24)
    grid = TimeGrid.build(start, 24, 15)
    occupancy = build_occupancy(grid, room)
    fa = prepare_forecast(forecast, grid)
    violating = CandidatePlan(
        heater_setpoint_c=18.0,
        purifier_mode="off",
        window=WindowEvent(start_step=20, duration_steps=1, intensity="wide"),
    )
    safe = CandidatePlan(heater_setpoint_c=18.0, purifier_mode="off", window=None)
    summaries, _ = simulate_candidates(
        [violating, safe],
        grid=grid,
        forecast_arrays=fa,
        occupancy=occupancy,
        room=room,
        settings=settings,
        draws=None,
    )
    # In this scenario the room cannot be held at 18 degC even closed (700 W at -18 degC),
    # so both are rejected; add a warmer scenario where the closed plan passes and wide fails.
    room_ok = room.model_copy(update={"heater": room.heater.model_copy(update={"power_w": 3000})})
    summaries_ok, _ = simulate_candidates(
        [violating, safe],
        grid=grid,
        forecast_arrays=fa,
        occupancy=occupancy,
        room=room_ok,
        settings=settings,
        draws=None,
    )
    wide_rejected = not summaries_ok[0].feasible
    closed_accepted = summaries_ok[1].feasible
    both_rejected_cold = (not summaries[0].feasible) and (not summaries[1].feasible)
    return [
        BenchmarkResult(
            name="comfort_floor_rejection",
            category="comfort",
            passed=bool(wide_rejected and closed_accepted and both_rejected_cold),
            expected={
                "wide_opening_rejected_at_3000W": True,
                "closed_accepted_at_3000W": True,
                "both_rejected_when_heater_undersized": True,
            },
            actual={
                "wide_opening_rejected_at_3000W": wide_rejected,
                "closed_accepted_at_3000W": closed_accepted,
                "both_rejected_when_heater_undersized": both_rejected_cold,
                "wide_min_temp_c": round(summaries_ok[0].robust_min_temp_c, 3),
                "closed_min_temp_c": round(summaries_ok[1].robust_min_temp_c, 3),
            },
            tolerance="exact boolean checks",
            description=(
                "Plans whose minimum air temperature falls below the comfort floor are marked "
                "infeasible; plans that stay above the floor are accepted."
            ),
        )
    ]


def run_analytical_benchmarks() -> list[BenchmarkResult]:
    """Run all analytical benchmarks and return their results."""
    return [
        *_co2_benchmarks(),
        *_pm25_benchmarks(),
        *_thermal_benchmarks(),
        *_comfort_floor_benchmark(),
    ]


def summarise_benchmarks(results: list[BenchmarkResult]) -> dict[str, Any]:
    total = len(results)
    passed = sum(1 for r in results if r.passed)
    return {
        "total": total,
        "passed": passed,
        "failed": total - passed,
        "all_passed": passed == total,
        "benchmarks": [r.to_dict() for r in results],
    }
