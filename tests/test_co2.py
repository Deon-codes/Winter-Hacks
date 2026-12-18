"""Analytical tests for the CO2 mass-balance model."""

from __future__ import annotations

import math

import numpy as np
import pytest

from aeroguard.physics import co2


def test_documented_benchmark_735_ppm_approx():
    # 32 m3 bedroom, one sleeping occupant (11 L/h), 1.1 ACH, 420 ppm outdoor.
    value = co2.co2_equilibrium_ppm(11.0, 32.0, 1.1, 420.0)
    assert isinstance(value, float)
    assert abs(value - 732.5) < 1e-9
    assert abs(value - 730.0) <= 15.0


def test_low_ventilation_comparison_0_3_ach():
    value = co2.co2_equilibrium_ppm(11.0, 32.0, 0.3, 420.0)
    assert abs(value - (420.0 + 11.0 * 1000.0 / (32.0 * 0.3))) < 1e-9
    assert value > co2.co2_equilibrium_ppm(11.0, 32.0, 1.1, 420.0)


def test_unit_conversion_generation_ppm_per_hour():
    # 17 L/h in 32 m3 = 531.25 ppm/h -> with 0 ACH, 1 h adds 531.25 ppm.
    after = co2.co2_step(420.0, 420.0, 17.0, 32.0, 0.0, 1.0)
    assert abs(after - (420.0 + 17.0 * 1000.0 / 32.0)) < 1e-9


def test_closed_room_accumulation_linear():
    result = co2.simulate_co2(
        420.0,
        c_out_ppm=420.0,
        generation_lph=11.0,
        volume_m3=32.0,
        ach_per_h=0.0,
        dt_h=0.5,
    )
    # simulate_co2 with scalars runs one step; use explicit arrays for 4 h.
    result = co2.simulate_co2(
        420.0,
        c_out_ppm=np.full(4, 420.0),
        generation_lph=np.full(4, 11.0),
        volume_m3=32.0,
        ach_per_h=np.zeros(4),
        dt_h=1.0,
    )
    expected = 420.0 + 4 * 11.0 * 1000.0 / 32.0
    assert abs(result[-1] - expected) < 1e-9


def test_exponential_decay_under_ventilation():
    c0 = 1500.0
    ach = 1.0
    result = co2.simulate_co2(
        c0,
        c_out_ppm=np.zeros(3),
        generation_lph=np.zeros(3),
        volume_m3=32.0,
        ach_per_h=np.full(3, ach),
        dt_h=1.0,
    )
    for k in range(1, 4):
        assert abs(result[k] - c0 * math.exp(-k)) < 1e-9


def test_simulation_reaches_steady_state():
    c_out, gen, vol, ach = 430.0, 17.0, 50.0, 0.8
    eq = co2.co2_equilibrium_ppm(gen, vol, ach, c_out)
    result = co2.simulate_co2(
        c_out,
        c_out_ppm=np.full(72, c_out),
        generation_lph=np.full(72, gen),
        volume_m3=vol,
        ach_per_h=np.full(72, ach),
        dt_h=1.0,
    )
    assert abs(result[-1] - eq) < 1.0


def test_higher_generation_increases_concentration():
    low = co2.co2_equilibrium_ppm(11.0, 32.0, 0.6, 420.0)
    high = co2.co2_equilibrium_ppm(17.0, 32.0, 0.6, 420.0)
    assert high > low


def test_higher_ventilation_reduces_excess():
    low_ach = co2.co2_equilibrium_ppm(11.0, 32.0, 0.3, 420.0) - 420.0
    high_ach = co2.co2_equilibrium_ppm(11.0, 32.0, 1.1, 420.0) - 420.0
    assert high_ach < low_ach


def test_zero_ach_zero_generation_is_flat():
    result = co2.simulate_co2(
        500.0,
        c_out_ppm=420.0,
        generation_lph=0.0,
        volume_m3=32.0,
        ach_per_h=0.0,
        dt_h=1.0,
    )
    assert abs(result[-1] - 500.0) < 1e-12


def test_array_inputs_vectorised():
    eq = co2.co2_equilibrium_ppm(11.0, 32.0, np.array([0.3, 1.1]), 420.0)
    assert isinstance(eq, np.ndarray)
    assert eq.shape == (2,)
    assert np.allclose(eq, [1565.83333333, 732.5])


def test_invalid_inputs_raise():
    with pytest.raises(ValueError):
        co2.co2_equilibrium_ppm(11.0, 0.0, 1.0, 420.0)
    with pytest.raises(ValueError):
        co2.co2_equilibrium_ppm(-1.0, 32.0, 1.0, 420.0)
    with pytest.raises(ValueError):
        co2.co2_step(500.0, 420.0, 11.0, 32.0, -0.5, 1.0)
    with pytest.raises(ValueError):
        co2.co2_step(500.0, 420.0, 11.0, 32.0, 1.0, -1.0)
