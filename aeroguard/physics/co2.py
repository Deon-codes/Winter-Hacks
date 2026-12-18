"""Indoor CO2 mass-balance model (single well-mixed zone).

Model::

    dC/dt = G/V - a(t) * (C - C_out)

where C is indoor CO2 (ppm), C_out outdoor CO2 (ppm), G the occupant CO2
generation (L/h), V the room volume (m3) and a(t) the air exchange rate (1/h).

Unit conversion: 1 L/m3 = 1000 ppm, so ``G * 1000 / V`` is ppm/h.

Over a step with constant parameters the exact analytical solution is used::

    C(t+dt) = C_eq + (C(t) - C_eq) * exp(-a*dt),   C_eq = C_out + G_ppm / a

and for a = 0::

    C(t+dt) = C(t) + G_ppm * dt

The purifier does not appear in this model: a purifier does not remove CO2.
"""

from __future__ import annotations

from typing import Any

import numpy as np

from aeroguard.constants import CO2_PPM_PER_L_M3


def _as_array(value: Any) -> np.ndarray:
    return np.asarray(value, dtype=float)


def _check_common(volume_m3: Any, generation_lph: Any, c_out_ppm: Any) -> None:
    if np.any(_as_array(volume_m3) <= 0):
        raise ValueError("volume_m3 must be positive")
    if np.any(_as_array(generation_lph) < 0):
        raise ValueError("CO2 generation must be non-negative")
    if np.any(_as_array(c_out_ppm) < 0):
        raise ValueError("outdoor CO2 concentration must be non-negative")


def co2_equilibrium_ppm(
    generation_lph: Any,
    volume_m3: Any,
    ach_per_h: Any,
    c_out_ppm: Any = 420.0,
) -> np.ndarray | float:
    """Analytical steady-state indoor CO2: ``C_out + G * 1000 / (V * a)``.

    For a = 0 and positive generation the equilibrium is infinite (the room has
    no removal path); ``np.inf`` is returned in that case.
    """
    _check_common(volume_m3, generation_lph, c_out_ppm)
    ach = _as_array(ach_per_h)
    if np.any(ach < 0):
        raise ValueError("air exchange rate must be non-negative")
    gen = _as_array(generation_lph)
    vol = _as_array(volume_m3)
    c_out = _as_array(c_out_ppm)
    gen_ppm_h = gen * CO2_PPM_PER_L_M3 / vol
    with np.errstate(divide="ignore", invalid="ignore"):
        excess = np.where(ach > 0, gen_ppm_h / ach, np.where(gen_ppm_h > 0, np.inf, 0.0))
    result = c_out + excess
    if result.ndim == 0:
        return float(result)
    return result


def co2_step(
    c_in_ppm: Any,
    c_out_ppm: Any,
    generation_lph: Any,
    volume_m3: Any,
    ach_per_h: Any,
    dt_h: Any,
) -> np.ndarray | float:
    """One exact analytical step of the CO2 model.

    All arguments broadcast against each other. ``c_out_ppm``, ``generation_lph``
    and ``ach_per_h`` are treated as constant over the step.
    """
    _check_common(volume_m3, generation_lph, c_out_ppm)
    if np.any(_as_array(dt_h) < 0):
        raise ValueError("dt_h must be non-negative")
    ach = _as_array(ach_per_h)
    if np.any(ach < 0):
        raise ValueError("air exchange rate must be non-negative")
    c_in = _as_array(c_in_ppm)
    c_out = _as_array(c_out_ppm)
    gen = _as_array(generation_lph)
    vol = _as_array(volume_m3)
    dt = _as_array(dt_h)

    gen_ppm_h = gen * CO2_PPM_PER_L_M3 / vol
    safe_ach = np.where(ach > 0, ach, 1.0)
    c_eq = c_out + gen_ppm_h / safe_ach
    decay = np.exp(-safe_ach * dt)
    ventilated = c_eq + (c_in - c_eq) * decay
    closed = c_in + gen_ppm_h * dt
    result = np.where(ach > 0, ventilated, closed)
    if np.ndim(result) == 0:
        return float(result)
    return result


def simulate_co2(
    c0_ppm: Any,
    *,
    c_out_ppm: Any,
    generation_lph: Any,
    volume_m3: Any,
    ach_per_h: Any,
    dt_h: float,
) -> np.ndarray:
    """Simulate multiple steps and return concentrations at N+1 time points.

    ``c_out_ppm``, ``generation_lph`` and ``ach_per_h`` may be scalars or arrays
    of length N (one value per step). Returns an array of length N+1.
    """
    if dt_h <= 0:
        raise ValueError("dt_h must be positive")
    c_out_arr = np.atleast_1d(_as_array(c_out_ppm))
    gen_arr = np.atleast_1d(_as_array(generation_lph))
    ach_arr = np.atleast_1d(_as_array(ach_per_h))
    n = int(max(c_out_arr.size, gen_arr.size, ach_arr.size))
    if c_out_arr.size == 1:
        c_out_arr = np.full(n, c_out_arr.item())
    if gen_arr.size == 1:
        gen_arr = np.full(n, gen_arr.item())
    if ach_arr.size == 1:
        ach_arr = np.full(n, ach_arr.item())
    if not (c_out_arr.size == gen_arr.size == ach_arr.size == n):
        raise ValueError("per-step CO2 inputs must share one common length")

    out = np.empty(n + 1, dtype=float)
    c = float(c0_ppm)
    out[0] = c
    for k in range(n):
        c = float(
            co2_step(
                c,
                c_out_arr[k],
                gen_arr[k],
                volume_m3,
                ach_arr[k],
                dt_h,
            )
        )
        out[k + 1] = c
    return out
