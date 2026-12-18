"""Two-node resistance-capacitance thermal model.

Air node::

    C_a * dTa/dt = H_vent * (T_out - Ta) + H_am * (Tm - Ta) + Q_heater + Q_people

Mass node (walls, floor, furniture)::

    C_m * dTm/dt = H_am * (Ta - Tm) + H_mo * (T_out - Tm)

with ``H_vent = 0.34 * a * V`` (W/K), ``a`` the total air exchange rate (1/h).
The model keeps the fast air node separate from the slow thermal mass, so a
short window opening cools the air quickly without removing all stored heat.

Integration is exact for piecewise-constant coefficients and forcing over a
timestep: ``exp(A*dt)`` is evaluated in closed form from the two real
eigenvalues of the 2x2 system matrix. Outdoor temperature is taken as the
midpoint of the step (second-order accurate for a linear ramp).

Operative temperature is reported as the mean of air and mass temperatures,
``T_op = (Ta + Tm) / 2``. This is a documented proxy: the mass node stands in
for mean radiant surface temperature.

Heater control assumption: an ideal modulating thermostat with maximum output
``power_w``. At each step it computes the heat needed to hold the setpoint at
the step's start state, clips it to ``[0, power_w]``, and applies it only when
the air is below setpoint or the passive step would end below setpoint.
"""

from __future__ import annotations

from dataclasses import dataclass
from typing import Any

import numpy as np

from aeroguard.constants import (
    AIR_DENSITY_KG_M3,
    AIR_HEAT_CAPACITY_WH_PER_M3_K,
    AIR_SPECIFIC_HEAT_J_PER_KG_K,
    DEFAULT_ROOM_HEIGHT_M,
)


def envelope_area_m2(volume_m3: float, height_m: float = DEFAULT_ROOM_HEIGHT_M) -> float:
    """Estimate exposed envelope area from room volume.

    Assumes a square footprint and a room height of 2.5 m::

        A_floor = V / h
        A_env = A_floor (ceiling) + 4 * h * sqrt(A_floor) (four walls)

    This is a geometric assumption because the room contract supplies volume
    only, not dimensions.
    """
    if volume_m3 <= 0:
        raise ValueError("volume_m3 must be positive")
    if height_m <= 0:
        raise ValueError("height_m must be positive")
    floor_area = volume_m3 / height_m
    return float(floor_area + 4.0 * height_m * np.sqrt(floor_area))


def air_heat_capacity_j_per_k(volume_m3: float) -> float:
    return float(AIR_DENSITY_KG_M3 * AIR_SPECIFIC_HEAT_J_PER_KG_K * volume_m3)


def thermal_mass_j_per_k(volume_m3: float, thermal_mass_j_per_m3k: float) -> float:
    return float(thermal_mass_j_per_m3k * volume_m3)


def ventilation_conductance_w_per_k(ach_per_h: Any, volume_m3: float) -> np.ndarray | float:
    """``H_vent = 0.34 * a * V`` in W/K."""
    return AIR_HEAT_CAPACITY_WH_PER_M3_K * np.asarray(ach_per_h, dtype=float) * volume_m3


def operative_temperature_c(temp_air_c: Any, temp_mass_c: Any) -> np.ndarray | float:
    """Operative-temperature proxy ``(Ta + Tm) / 2``."""
    result = 0.5 * (np.asarray(temp_air_c, dtype=float) + np.asarray(temp_mass_c, dtype=float))
    if np.ndim(result) == 0:
        return float(result)
    return result


def _expm_coefficients(a11: np.ndarray, a12: np.ndarray, a21: np.ndarray, a22: np.ndarray, dt: float):
    """Closed-form ``exp(A*dt) = alpha0 * I + alpha1 * A`` for a 2x2 real matrix."""
    trace = a11 + a22
    det = a11 * a22 - a12 * a21
    disc = np.maximum(trace * trace - 4.0 * det, 0.0)
    root = np.sqrt(disc)
    lam1 = 0.5 * (trace + root)
    lam2 = 0.5 * (trace - root)
    diff = lam1 - lam2
    e1 = np.exp(lam1 * dt)
    e2 = np.exp(lam2 * dt)
    close = np.abs(diff) < 1e-9
    safe_diff = np.where(close, 1.0, diff)
    alpha1 = np.where(close, dt * e1, (e1 - e2) / safe_diff)
    alpha0 = e1 - alpha1 * lam1
    return alpha0, alpha1, det


def _thermal_core_step(
    ta: Any,
    tm: Any,
    *,
    t_out_c: Any,
    ach_per_h: Any,
    h_am: Any,
    h_mo: Any,
    c_a: Any,
    c_m: Any,
    q_heater_w: Any,
    q_people_w: Any,
    volume_m3: Any,
    dt_s: float,
) -> tuple[np.ndarray, np.ndarray, np.ndarray, np.ndarray]:
    """Exact linear step plus the linear sensitivity of the next state to heater power.

    Returns ``(ta_next, tm_next, gain_ta, gain_tm)`` where ``ta_next`` and
    ``tm_next`` already include ``q_heater_w``, and ``gain_*`` are the changes
    in the next temperatures per watt of heater power over the step.
    """
    if dt_s <= 0:
        raise ValueError("dt_s must be positive")
    ta_a = np.asarray(ta, dtype=float)
    tm_a = np.asarray(tm, dtype=float)
    t_out = np.asarray(t_out_c, dtype=float)
    hv = ventilation_conductance_w_per_k(ach_per_h, 1.0) * np.asarray(volume_m3, dtype=float)
    ham = np.asarray(h_am, dtype=float)
    hmo = np.asarray(h_mo, dtype=float)
    ca = np.asarray(c_a, dtype=float)
    cm = np.asarray(c_m, dtype=float)
    qh = np.asarray(q_heater_w, dtype=float)
    qp = np.asarray(q_people_w, dtype=float)
    if np.any(ca <= 0) or np.any(cm <= 0):
        raise ValueError("thermal capacities must be positive")
    if np.any(ham < 0) or np.any(hmo < 0) or np.any(hv < 0):
        raise ValueError("thermal conductances must be non-negative")

    a11 = -(hv + ham) / ca
    a12 = ham / ca
    a21 = ham / cm
    a22 = -(ham + hmo) / cm
    alpha0, alpha1, det = _expm_coefficients(a11, a12, a21, a22, dt_s)

    m11 = alpha0 + alpha1 * a11
    m12 = alpha1 * a12
    m21 = alpha1 * a21
    m22 = alpha0 + alpha1 * a22

    safe_det = np.where(det != 0, det, 1.0)
    det_zero = det == 0
    # Forcing without the heater, then with unit heater power.
    b1 = (hv * t_out + qp) / ca
    b2 = hmo * t_out / cm
    w1 = np.where(det_zero, 0.0, (a22 * b1 - a12 * b2) / safe_det)
    w2 = np.where(det_zero, 0.0, (-a21 * b1 + a11 * b2) / safe_det)
    x1 = ta_a + w1
    x2 = tm_a + w2
    ta_zero = m11 * x1 + m12 * x2 - w1
    tm_zero = m21 * x1 + m22 * x2 - w2

    wq1 = np.where(det_zero, 0.0, (a22 / ca) / safe_det)
    wq2 = np.where(det_zero, 0.0, (-a21 / ca) / safe_det)
    gain_ta = (m11 - 1.0) * wq1 + m12 * wq2
    gain_tm = m21 * wq1 + (m22 - 1.0) * wq2

    return ta_zero + gain_ta * qh, tm_zero + gain_tm * qh, gain_ta, gain_tm


def thermal_step(
    ta: Any,
    tm: Any,
    *,
    t_out_c: Any,
    ach_per_h: Any,
    h_am: Any,
    h_mo: Any,
    c_a: Any,
    c_m: Any,
    q_heater_w: Any,
    q_people_w: Any,
    volume_m3: Any,
    dt_s: float,
) -> tuple[np.ndarray, np.ndarray]:
    """Advance the two-node model by ``dt_s`` seconds (exact linear step)."""
    ta_next, tm_next, _, _ = _thermal_core_step(
        ta,
        tm,
        t_out_c=t_out_c,
        ach_per_h=ach_per_h,
        h_am=h_am,
        h_mo=h_mo,
        c_a=c_a,
        c_m=c_m,
        q_heater_w=q_heater_w,
        q_people_w=q_people_w,
        volume_m3=volume_m3,
        dt_s=dt_s,
    )
    return ta_next, tm_next


def controlled_thermal_step(
    ta: Any,
    tm: Any,
    *,
    t_out_c: Any,
    ach_per_h: Any,
    h_am: Any,
    h_mo: Any,
    c_a: Any,
    c_m: Any,
    volume_m3: Any,
    heater_power_w: Any,
    heater_setpoint_c: Any,
    q_people_w: Any,
    dt_s: float,
) -> tuple[np.ndarray, np.ndarray, np.ndarray]:
    """Thermostat-controlled step. Returns ``(ta_next, tm_next, q_heater_w)``.

    The passive step is computed once. Because the step is linear in heater
    power, the heat that makes the end-of-step air temperature equal the
    setpoint is solved exactly and clipped to ``[0, heater_power_w]``. Heating
    is applied only when the air is at/below setpoint or the passive step would
    end below setpoint. ``t_out_c`` should be the step-midpoint outdoor
    temperature.
    """
    scalar_input = np.ndim(ta) == 0
    raw = (
        np.atleast_1d(np.asarray(ta, dtype=float)),
        np.atleast_1d(np.asarray(tm, dtype=float)),
        np.atleast_1d(np.asarray(t_out_c, dtype=float)),
        np.atleast_1d(np.asarray(heater_setpoint_c, dtype=float)),
        np.atleast_1d(np.asarray(heater_power_w, dtype=float)),
        np.atleast_1d(np.asarray(q_people_w, dtype=float)),
        np.atleast_1d(np.asarray(ach_per_h, dtype=float)),
        np.atleast_1d(np.asarray(h_am, dtype=float)),
        np.atleast_1d(np.asarray(h_mo, dtype=float)),
        np.atleast_1d(np.asarray(c_a, dtype=float)),
        np.atleast_1d(np.asarray(c_m, dtype=float)),
        np.atleast_1d(np.asarray(volume_m3, dtype=float)),
    )
    (
        ta_a,
        tm_a,
        t_out,
        setpoint,
        power,
        qp,
        ach_b,
        ham,
        hmo_b,
        ca_b,
        cm_b,
        vol_b,
    ) = np.broadcast_arrays(*raw)

    ta_p, tm_p, gain_ta, gain_tm = _thermal_core_step(
        ta_a,
        tm_a,
        t_out_c=t_out,
        ach_per_h=ach_b,
        h_am=ham,
        h_mo=hmo_b,
        c_a=ca_b,
        c_m=cm_b,
        q_heater_w=0.0,
        q_people_w=qp,
        volume_m3=vol_b,
        dt_s=dt_s,
    )
    heat_needed = (ta_a <= setpoint) | (ta_p < setpoint)
    safe_gain = np.where(gain_ta > 0, gain_ta, 1.0)
    q_star = np.where(gain_ta > 0, (setpoint - ta_p) / safe_gain, 0.0)
    q_try = np.clip(q_star, 0.0, power)
    q_heater = np.where(heat_needed, q_try, 0.0)
    ta_next = ta_p + gain_ta * q_heater
    tm_next = tm_p + gain_tm * q_heater
    if scalar_input:
        return ta_next.reshape(()), tm_next.reshape(()), q_heater.reshape(())
    return ta_next, tm_next, q_heater


@dataclass
class ThermalSimulationResult:
    temp_air_c: np.ndarray
    temp_mass_c: np.ndarray
    temp_operative_c: np.ndarray
    heater_power_w: np.ndarray
    energy_kwh: float


def simulate_thermal(
    *,
    t_out_c: Any,
    ach_per_h: Any,
    h_am: float,
    h_mo: float,
    c_a: float,
    c_m: float,
    volume_m3: float,
    heater_power_w: float,
    heater_setpoint_c: Any,
    q_people_w: Any,
    ta0_c: float,
    tm0_c: float,
    dt_h: float,
) -> ThermalSimulationResult:
    """Standalone scalar two-node simulation with thermostat control."""
    if dt_h <= 0:
        raise ValueError("dt_h must be positive")
    t_out = np.atleast_1d(np.asarray(t_out_c, dtype=float))
    if t_out.size == 1:
        raise ValueError("t_out_c must contain at least two time points")
    n = t_out.size - 1
    ach = np.broadcast_to(np.asarray(ach_per_h, dtype=float), (n,)).copy()
    setpoint = np.broadcast_to(np.asarray(heater_setpoint_c, dtype=float), (n,)).copy()
    q_people = np.broadcast_to(np.asarray(q_people_w, dtype=float), (n,)).copy()
    if ach.size != n or setpoint.size != n or q_people.size != n:
        raise ValueError("per-step thermal inputs must have length N = len(t_out_c) - 1")

    ta_arr = np.empty(n + 1, dtype=float)
    tm_arr = np.empty(n + 1, dtype=float)
    q_arr = np.empty(n, dtype=float)
    ta_arr[0] = ta0_c
    tm_arr[0] = tm0_c
    dt_s = dt_h * 3600.0
    for k in range(n):
        t_mid = 0.5 * (t_out[k] + t_out[k + 1])
        ta_next, tm_next, q = controlled_thermal_step(
            ta_arr[k],
            tm_arr[k],
            t_out_c=t_mid,
            ach_per_h=ach[k],
            h_am=h_am,
            h_mo=h_mo,
            c_a=c_a,
            c_m=c_m,
            volume_m3=volume_m3,
            heater_power_w=heater_power_w,
            heater_setpoint_c=setpoint[k],
            q_people_w=q_people[k],
            dt_s=dt_s,
        )
        ta_arr[k + 1] = float(ta_next)
        tm_arr[k + 1] = float(tm_next)
        q_arr[k] = float(q.squeeze() if np.ndim(q) else q)
    return ThermalSimulationResult(
        temp_air_c=ta_arr,
        temp_mass_c=tm_arr,
        temp_operative_c=np.asarray(operative_temperature_c(ta_arr, tm_arr), dtype=float),
        heater_power_w=q_arr,
        energy_kwh=float(np.sum(q_arr) * dt_h / 1000.0),
    )
