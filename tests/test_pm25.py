"""Analytical tests for the PM2.5 mass-balance model."""

from __future__ import annotations

import numpy as np
import pytest

from aeroguard.physics import pm25


def _eq(c_out=20.0, ach=0.6, pen=0.765, dep=0.295, cadr=96.0, vol=32.0, source=0.0):
    return pm25.pm25_equilibrium_ugm3(
        c_out,
        ach_per_h=ach,
        penetration=pen,
        deposition_k=dep,
        cadr_m3h=cadr,
        volume_m3=vol,
        source_ug_h=source,
    )


def test_steady_state_formula_constant_conditions():
    c_out, ach, pen, dep, cadr, vol = 20.0, 0.6, 0.765, 0.295, 96.0, 32.0
    expected = ach * pen * c_out / (ach + dep + cadr / vol)
    assert abs(_eq() - expected) < 1e-12
    result = pm25.simulate_pm25(
        0.0,
        c_out_ugm3=np.full(481, c_out),
        ach_per_h=ach,
        penetration=pen,
        deposition_k=dep,
        cadr_m3h=cadr,
        volume_m3=vol,
        dt_h=1.0,
        source_ug_h=0.0,
    )
    assert abs(float(result[-1]) - expected) <= 0.005


def test_steady_state_formula_matches_long_small_step_simulation():
    expected = _eq(c_out=12.0, ach=0.8, pen=0.75, dep=0.2, cadr=50.0, vol=40.0)
    result = pm25.simulate_pm25(
        0.0,
        c_out_ugm3=np.full(24 * 60 * 7, 12.0),
        ach_per_h=0.8,
        penetration=0.75,
        deposition_k=0.2,
        cadr_m3h=50.0,
        volume_m3=40.0,
        dt_h=1.0 / 60.0,
        source_ug_h=0.0,
    )
    assert abs(float(result[-1]) - expected) < 0.01


def test_greater_cadr_reduces_pm25():
    assert _eq(cadr=200.0) < _eq(cadr=50.0) < _eq(cadr=0.0)


def test_greater_outdoor_pm25_increases_indoor():
    assert _eq(c_out=40.0) > _eq(c_out=20.0)


def test_deposition_reduces_pm25():
    assert _eq(dep=0.49) < _eq(dep=0.10) < _eq(dep=0.0)


def test_internal_source_increases_pm25():
    assert _eq(source=500.0) > _eq(source=0.0)
    assert abs(_eq(source=0.0, ach=0.0, cadr=0.0, dep=0.5) - 0.0) < 1e-12


def test_purifier_does_not_affect_other_terms():
    # With zero CADR the formula is the no-purifier balance.
    expected = 0.6 * 0.765 * 20.0 / (0.6 + 0.295 + 0.0 / 32.0)
    assert abs(_eq(cadr=0.0) - expected) < 1e-12


def test_linear_forcing_step_is_accurate():
    # One 1-hour step with linearly changing outdoor PM vs 60 one-minute steps.
    c_out_start, c_out_end = 10.0, 30.0
    params = dict(ach_per_h=0.8, penetration=0.765, deposition_k=0.2, cadr_m3h=60.0, volume_m3=32.0)
    one_step = pm25.pm25_step(5.0, c_out_start, c_out_end, dt_h=1.0, source_ug_h=0.0, **params)
    c = 5.0
    dt = 1.0 / 60.0
    for i in range(60):
        a = c_out_start + (c_out_end - c_out_start) * (i / 60.0)
        b = c_out_start + (c_out_end - c_out_start) * ((i + 1) / 60.0)
        c = pm25.pm25_step(c, a, b, dt_h=dt, source_ug_h=0.0, **params)
    assert abs(one_step - c) < 1e-4


def test_open_window_raises_infiltration_steady_state():
    low = _eq(ach=0.6, cadr=0.0)
    high = _eq(ach=9.0, cadr=0.0)
    assert high > low


def test_invalid_inputs_raise():
    with pytest.raises(ValueError):
        pm25.pm25_equilibrium_ugm3(
            -1.0, ach_per_h=0.6, penetration=0.765, deposition_k=0.2, cadr_m3h=0.0, volume_m3=32.0
        )
    with pytest.raises(ValueError):
        pm25.pm25_equilibrium_ugm3(
            10.0, ach_per_h=-0.6, penetration=0.765, deposition_k=0.2, cadr_m3h=0.0, volume_m3=32.0
        )
    with pytest.raises(ValueError):
        pm25.pm25_step(
            5.0,
            10.0,
            10.0,
            ach_per_h=0.6,
            penetration=1.2,
            deposition_k=0.2,
            cadr_m3h=0.0,
            volume_m3=32.0,
            dt_h=1.0,
        )
