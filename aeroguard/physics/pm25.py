"""Indoor PM2.5 mass-balance model (single well-mixed zone).

Model::

    dC_in/dt = a(t) * P * C_out(t)
               - (a(t) + k + CADR_eff/V) * C_in
               + S/V

with C in ug/m3, a, k in 1/h, CADR_eff in m3/h, V in m3 and S in ug/h.

The purifier only enters through ``CADR_eff``. It has no effect on CO2.

For constant parameters and constant outdoor concentration the analytical
steady state is::

    C_ss = (a * P * C_out + S/V) / (a + k + CADR_eff/V)

Over a step, outdoor concentration is treated as linear between step endpoints
and the exact solution of the linear ODE is used. With
``lambda = a + k + CADR_eff/V`` and ``f(t) = a P C_out(t) + S/V``::

    x = lambda * dt
    phi1 = (1 - exp(-x)) / x
    phi2 = (1 - phi1) / x
    C_next = C_start * exp(-x) + dt * (f0 * phi1 + (f1 - f0) * phi2)

The series forms avoid cancellation when x is small. For lambda = 0 the step
reduces to the trapezoidal integral of the source term.
"""

from __future__ import annotations

from typing import Any

import numpy as np


def _arr(value: Any) -> np.ndarray:
    return np.asarray(value, dtype=float)


def _validate_rate_inputs(
    volume_m3: Any, ach: Any, deposition_k: Any, cadr_m3h: Any, source_ug_h: Any, penetration: Any
) -> None:
    if np.any(_arr(volume_m3) <= 0):
        raise ValueError("volume_m3 must be positive")
    if np.any(_arr(ach) < 0):
        raise ValueError("air exchange rate must be non-negative")
    if np.any(_arr(deposition_k) < 0):
        raise ValueError("deposition rate must be non-negative")
    if np.any(_arr(cadr_m3h) < 0):
        raise ValueError("CADR must be non-negative")
    if np.any(_arr(source_ug_h) < 0):
        raise ValueError("particle source must be non-negative")
    if np.any(_arr(penetration) < 0) or np.any(_arr(penetration) > 1):
        raise ValueError("penetration factor must lie in [0, 1]")


def pm25_equilibrium_ugm3(
    c_out_ugm3: Any,
    *,
    ach_per_h: Any,
    penetration: Any,
    deposition_k: Any,
    cadr_m3h: Any,
    volume_m3: Any,
    source_ug_h: Any = 0.0,
) -> np.ndarray | float:
    """Analytical steady-state indoor PM2.5 for constant conditions."""
    _validate_rate_inputs(volume_m3, ach_per_h, deposition_k, cadr_m3h, source_ug_h, penetration)
    if np.any(_arr(c_out_ugm3) < 0):
        raise ValueError("outdoor PM2.5 must be non-negative")
    a = _arr(ach_per_h)
    p = _arr(penetration)
    k = _arr(deposition_k)
    cadr = _arr(cadr_m3h)
    vol = _arr(volume_m3)
    src = _arr(source_ug_h)
    c_out = _arr(c_out_ugm3)
    lam = a + k + cadr / vol
    source_rate = a * p * c_out + src / vol
    with np.errstate(divide="ignore", invalid="ignore"):
        result = np.where(lam > 0, source_rate / lam, 0.0)
    if np.ndim(result) == 0:
        return float(result)
    return result


def pm25_step(
    c_in_ugm3: Any,
    c_out_start_ugm3: Any,
    c_out_end_ugm3: Any,
    *,
    ach_per_h: Any,
    penetration: Any,
    deposition_k: Any,
    cadr_m3h: Any,
    volume_m3: Any,
    dt_h: Any,
    source_ug_h: Any = 0.0,
) -> np.ndarray | float:
    """One exact step of the PM2.5 model with linear outdoor forcing."""
    _validate_rate_inputs(volume_m3, ach_per_h, deposition_k, cadr_m3h, source_ug_h, penetration)
    if np.any(_arr(c_out_start_ugm3) < 0) or np.any(_arr(c_out_end_ugm3) < 0):
        raise ValueError("outdoor PM2.5 must be non-negative")
    if np.any(_arr(dt_h) < 0):
        raise ValueError("dt_h must be non-negative")
    if np.any(_arr(c_in_ugm3) < 0):
        raise ValueError("indoor PM2.5 must be non-negative")

    a = _arr(ach_per_h)
    p = _arr(penetration)
    k = _arr(deposition_k)
    cadr = _arr(cadr_m3h)
    vol = _arr(volume_m3)
    src = _arr(source_ug_h)
    dt = _arr(dt_h)
    c_in = _arr(c_in_ugm3)

    lam = a + k + cadr / vol
    f0 = a * p * _arr(c_out_start_ugm3) + src / vol
    f1 = a * p * _arr(c_out_end_ugm3) + src / vol

    x = lam * dt
    small = x < 1e-6
    safe_x = np.where(small, 1.0, x)
    exp_neg = np.exp(-safe_x)
    phi1 = np.where(small, 1.0 - 0.5 * safe_x, (1.0 - exp_neg) / safe_x)
    phi2 = np.where(small, 0.5 - safe_x / 6.0, (1.0 - phi1) / safe_x)
    saturated = c_in * exp_neg + dt * (f0 * phi1 + (f1 - f0) * phi2)
    unsaturated = c_in + 0.5 * (f0 + f1) * dt
    result = np.where(lam > 0, saturated, unsaturated)
    if np.ndim(result) == 0:
        return float(result)
    return result


def simulate_pm25(
    c0_ugm3: Any,
    *,
    c_out_ugm3: Any,
    ach_per_h: Any,
    penetration: Any,
    deposition_k: Any,
    cadr_m3h: Any,
    volume_m3: Any,
    dt_h: float,
    source_ug_h: Any = 0.0,
) -> np.ndarray:
    """Simulate multiple steps; returns N+1 concentrations.

    ``c_out_ugm3`` is an array of length N+1 (or a scalar). Per-step rates may
    be scalars or arrays of length N.
    """
    if dt_h <= 0:
        raise ValueError("dt_h must be positive")
    c_out = np.atleast_1d(_arr(c_out_ugm3))
    if c_out.size == 1:
        n = 1
        # Determine N from per-step inputs if any.
        for candidate in (ach_per_h, cadr_m3h, deposition_k):
            arr = np.atleast_1d(_arr(candidate))
            if arr.size > 1:
                n = int(arr.size)
    else:
        n = int(c_out.size - 1)
    if c_out.size == 1 and n > 1:
        c_out = np.full(n + 1, c_out.item())
    elif c_out.size == n + 1:
        pass
    elif c_out.size == n:
        # Allow one value per step by duplicating the final value.
        c_out = np.concatenate([c_out, c_out[-1:]])
    else:
        raise ValueError("c_out_ugm3 must have length N+1 or N")

    def _per_step(value: Any) -> np.ndarray:
        arr = np.atleast_1d(_arr(value))
        if arr.size == 1:
            return np.full(n, arr.item())
        if arr.size == n:
            return arr
        if arr.size == n + 1:
            # Treat values defined on time points as step-start values.
            return arr[:n]
        raise ValueError("per-step PM2.5 inputs must share one common length")

    ach_s = _per_step(ach_per_h)
    pen_s = _per_step(penetration)
    dep_s = _per_step(deposition_k)
    cadr_s = _per_step(cadr_m3h)
    src_s = _per_step(source_ug_h)

    out = np.empty(n + 1, dtype=float)
    c = float(c0_ugm3)
    out[0] = c
    for k in range(n):
        c = float(
            pm25_step(
                c,
                c_out[k],
                c_out[k + 1],
                ach_per_h=ach_s[k],
                penetration=pen_s[k],
                deposition_k=dep_s[k],
                cadr_m3h=cadr_s[k],
                volume_m3=volume_m3,
                dt_h=dt_h,
                source_ug_h=src_s[k],
            )
        )
        out[k + 1] = c
    return out
