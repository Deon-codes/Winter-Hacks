"""Monte Carlo uncertainty propagation and candidate evaluation.

Methodology
-----------
- Parameter samples are drawn once per planning call from documented priors
  (``physics.parameters``), with a reproducible NumPy generator seeded by
  ``Settings.seed``. The same sample set (common random numbers) is used for
  every candidate, so comparisons are paired and fair.
- Minimisation objectives (CO2 hours, PM2.5 exposure, cost) are summarised by
  the ``robust_percentile`` (default 80th percentile). A higher value is worse,
  so the p80 is a conservative estimate: 80% of sampled parameter sets give a
  better result.
- Minimum indoor temperature is summarised by the ``comfort_percentile``
  (default 10th percentile). A lower value is worse, so p10 is the
  conservative lower bound used for the hard comfort-floor constraint.
- Simulation is batched over (candidate x sample) with online accumulation of
  metrics, so large batches do not allocate full time-series arrays.
"""

from __future__ import annotations

from dataclasses import dataclass
from typing import Any, Mapping, Sequence

import numpy as np

from aeroguard.config import Settings
from aeroguard.optimisation.candidates import (
    CandidatePlan,
    candidate_to_schedules_batch,
)
from aeroguard.physics import parameters as param_registry
from aeroguard.schemas.room import Room
from aeroguard.simulation.engine import (
    ForecastArrays,
    InitialStateArrays,
    SimulateBatchInputs,
    build_batched_parameters,
    simulate_batch,
)
from aeroguard.simulation.results import BatchOutcome, OccupancyArrays
from aeroguard.simulation.schedules import TimeGrid


@dataclass
class ParameterDraws:
    """Monte Carlo parameter draws: keys -> arrays of length n_samples."""

    arrays: dict[str, np.ndarray]
    n_samples: int


@dataclass
class CandidateSummary:
    """Robust and median summary metrics for one candidate plan."""

    candidate: CandidatePlan
    feasible: bool
    robust_percentile: float
    comfort_percentile: float
    n_samples: int
    # Robust optimisation values
    robust_co2_hours: float
    robust_pm25_occupied: float
    robust_energy_kwh: float
    robust_cost: float
    robust_min_temp_c: float
    # Median values
    p50_co2_hours: float
    p50_pm25_occupied: float
    p50_min_temp_c: float
    p50_energy_kwh: float
    p50_cost: float
    p50_mean_co2_occupied: float
    p50_peak_co2_ppm: float
    p50_peak_pm25_ugm3: float
    p50_comfort_violation_hours: float
    p50_heating_energy_kwh: float
    p50_purifier_energy_kwh: float
    # Temperature bounds
    p10_min_temp_c: float
    p90_min_temp_c: float
    # Schedule facts
    window_open_minutes: float
    purifier_on_hours: float


def _sample_from_spec(spec: param_registry.ParameterSpec, rng: np.random.Generator, n: int) -> np.ndarray:
    if spec.distribution == "uniform":
        return rng.uniform(spec.minimum, spec.maximum, size=n)
    if spec.distribution == "triangular":
        return rng.triangular(spec.minimum, spec.nominal, spec.maximum, size=n)
    return np.full(n, spec.nominal, dtype=float)


def sample_parameter_draws(room: Room, settings: Settings) -> ParameterDraws:
    """Draw Monte Carlo parameter sets from the documented priors.

    The draw order is fixed by ``MC_PARAMETERS`` so the same seed always gives
    the same samples. Parameters with user overrides are not sampled.
    """
    n = settings.mc_samples
    if n <= 0:
        raise ValueError("mc_samples must be positive to draw parameter samples")
    overrides = param_registry.validate_overrides(settings.parameter_overrides)
    rng = np.random.default_rng(settings.seed)
    ach_min, _ach_nom, ach_max = param_registry.closed_ach_prior(room.envelope.insulation)
    u_name = param_registry.u_value_parameter_name(room.envelope.insulation)

    arrays: dict[str, np.ndarray] = {}
    for name in param_registry.MC_PARAMETERS:
        if name in overrides:
            continue
        if name.startswith("u_value_") and name != u_name:
            # Only the insulation class of this room is sampled.
            continue
        if name == "air_exchange_closed_ach":
            arrays[name] = rng.uniform(ach_min, ach_max, size=n)
            continue
        if name == u_name:
            spec = param_registry.get_parameter(u_name)
            arrays["u_value"] = _sample_from_spec(spec, rng, n)
            continue
        spec = param_registry.get_parameter(name)
        arrays[name] = _sample_from_spec(spec, rng, n)
    return ParameterDraws(arrays=arrays, n_samples=n)


def _expand_initial_state(
    base: InitialStateArrays | None, total: int, m: int
) -> InitialStateArrays | None:
    if base is None:
        return None

    def expand(arr: np.ndarray) -> np.ndarray:
        a = np.asarray(arr, dtype=float)
        if a.size == 1:
            return np.full(total, float(a[0]), dtype=float)
        if a.size == m:
            blocks = total // m
            return np.tile(a, blocks)
        raise ValueError("initial state arrays must have length 1 or n_samples")

    return InitialStateArrays(
        co2_ppm=expand(base.co2_ppm),
        pm25_ugm3=expand(base.pm25_ugm3),
        temp_air_c=expand(base.temp_air_c),
        temp_mass_c=expand(base.temp_mass_c),
    )


def _pct_rows(rows: np.ndarray, q: float) -> np.ndarray:
    """Vectorised percentile across the sample axis of a (B, M) array."""
    arr = np.asarray(rows, dtype=float)
    if arr.shape[1] == 1:
        return arr[:, 0].astype(float, copy=True)
    return np.percentile(arr, q, axis=1)


def _summarise_candidates_chunk(
    chunk: Sequence[CandidatePlan],
    reshaped: Mapping[str, np.ndarray],
    *,
    robust_percentile: float,
    comfort_percentile: float,
    comfort_floor_c: float,
    n_samples: int,
    window_open_minutes: np.ndarray,
    purifier_on_hours: np.ndarray,
) -> list[CandidateSummary]:
    """Build summaries for a batch using vectorised percentiles."""
    rob_co2 = _pct_rows(reshaped["hours_co2_above_1000"], robust_percentile)
    rob_pm = _pct_rows(reshaped["mean_pm25_occupied"], robust_percentile)
    rob_energy = _pct_rows(reshaped["energy_kwh"], robust_percentile)
    rob_cost = _pct_rows(reshaped["cost"], robust_percentile)
    rob_min_temp = _pct_rows(reshaped["min_temp_c"], comfort_percentile)
    p50_co2 = _pct_rows(reshaped["hours_co2_above_1000"], 50.0)
    p50_pm = _pct_rows(reshaped["mean_pm25_occupied"], 50.0)
    p50_min_temp = _pct_rows(reshaped["min_temp_c"], 50.0)
    p50_energy = _pct_rows(reshaped["energy_kwh"], 50.0)
    p50_cost = _pct_rows(reshaped["cost"], 50.0)
    p50_mean_co2 = _pct_rows(reshaped["mean_co2_occupied"], 50.0)
    p50_peak_co2 = _pct_rows(reshaped["peak_co2_ppm"], 50.0)
    p50_peak_pm = _pct_rows(reshaped["peak_pm25_ugm3"], 50.0)
    p50_viol = _pct_rows(reshaped["comfort_violation_hours"], 50.0)
    p50_heat = _pct_rows(reshaped["heating_energy_kwh"], 50.0)
    p50_pur = _pct_rows(reshaped["purifier_energy_kwh"], 50.0)
    p10_temp = _pct_rows(reshaped["min_temp_c"], 10.0)
    p90_temp = _pct_rows(reshaped["min_temp_c"], 90.0)

    out: list[CandidateSummary] = []
    for i, candidate in enumerate(chunk):
        out.append(
            CandidateSummary(
                candidate=candidate,
                feasible=bool(rob_min_temp[i] >= comfort_floor_c),
                robust_percentile=robust_percentile,
                comfort_percentile=comfort_percentile,
                n_samples=n_samples,
                robust_co2_hours=float(rob_co2[i]),
                robust_pm25_occupied=float(rob_pm[i]),
                robust_energy_kwh=float(rob_energy[i]),
                robust_cost=float(rob_cost[i]),
                robust_min_temp_c=float(rob_min_temp[i]),
                p50_co2_hours=float(p50_co2[i]),
                p50_pm25_occupied=float(p50_pm[i]),
                p50_min_temp_c=float(p50_min_temp[i]),
                p50_energy_kwh=float(p50_energy[i]),
                p50_cost=float(p50_cost[i]),
                p50_mean_co2_occupied=float(p50_mean_co2[i]),
                p50_peak_co2_ppm=float(p50_peak_co2[i]),
                p50_peak_pm25_ugm3=float(p50_peak_pm[i]),
                p50_comfort_violation_hours=float(p50_viol[i]),
                p50_heating_energy_kwh=float(p50_heat[i]),
                p50_purifier_energy_kwh=float(p50_pur[i]),
                p10_min_temp_c=float(p10_temp[i]),
                p90_min_temp_c=float(p90_temp[i]),
                window_open_minutes=float(window_open_minutes[i]),
                purifier_on_hours=float(purifier_on_hours[i]),
            )
        )
    return out


def simulate_candidates(
    candidates: Sequence[CandidatePlan],
    *,
    grid: TimeGrid,
    forecast_arrays: ForecastArrays,
    occupancy: OccupancyArrays,
    room: Room,
    settings: Settings,
    draws: ParameterDraws | None,
    initial_state_arrays: InitialStateArrays | None = None,
    batch_sim_limit: int = 24_576,
) -> tuple[list[CandidateSummary], int]:
    """Evaluate candidate plans over the parameter samples.

    ``draws=None`` runs deterministic nominal evaluation (one simulation per
    candidate). Returns ``(summaries, simulation_count)``.
    """
    if not candidates:
        return [], 0
    m = draws.n_samples if draws is not None else 1
    params = build_batched_parameters(
        room,
        settings,
        draws=(draws.arrays if draws is not None else None),
    )
    if params.size != m:
        # Should not happen; rebuild explicitly with matching-length draws.
        raise ValueError("parameter draw count does not match sample count")
    floor = float(room.comfort_floor_c)
    summaries: list[CandidateSummary] = []
    simulations = 0
    batch_candidates = max(1, batch_sim_limit // m)
    for start in range(0, len(candidates), batch_candidates):
        chunk = list(candidates[start : start + batch_candidates])
        b = len(chunk)
        total = b * m
        sched = candidate_to_schedules_batch(chunk, grid)
        win = np.repeat(sched.window_state, m, axis=0)
        pur = np.repeat(sched.purifier_on, m, axis=0)
        sp = np.repeat(sched.heater_setpoint_c, m, axis=0)
        from aeroguard.simulation.schedules import BatchSchedules

        batch_schedules = BatchSchedules(window_state=win, purifier_on=pur, heater_setpoint_c=sp)
        p = params if b == 1 else params.repeat_blocks(b)
        init = _expand_initial_state(initial_state_arrays, total, m)
        outcome = simulate_batch(
            SimulateBatchInputs(
                grid=grid,
                forecast=forecast_arrays,
                occupancy=occupancy,
                params=p,
                schedules=batch_schedules,
                initial_state=init,
                store_trajectories=False,
            )
        )
        simulations += total
        reshaped = {name: arr.reshape(b, m) for name, arr in outcome.metrics.as_dict().items()}
        window_minutes = np.sum(sched.window_state > 0, axis=1) * grid.dt_minutes
        purifier_hours = np.sum(sched.purifier_on, axis=1) * grid.dt_h
        summaries.extend(
            _summarise_candidates_chunk(
                chunk,
                reshaped,
                robust_percentile=settings.robust_percentile,
                comfort_percentile=settings.comfort_percentile,
                comfort_floor_c=floor,
                n_samples=m,
                window_open_minutes=window_minutes.astype(float),
                purifier_on_hours=purifier_hours.astype(float),
            )
        )
    return summaries, simulations


def simulate_plan_trajectories(
    candidate: CandidatePlan,
    *,
    grid: TimeGrid,
    forecast_arrays: ForecastArrays,
    occupancy: OccupancyArrays,
    room: Room,
    settings: Settings,
    draws: ParameterDraws | None,
    initial_state_arrays: InitialStateArrays | None = None,
) -> BatchOutcome:
    """Simulate one plan across all parameter samples, storing trajectories."""
    m = draws.n_samples if draws is not None else 1
    params = build_batched_parameters(
        room,
        settings,
        draws=(draws.arrays if draws is not None else None),
    )
    sched = candidate_to_schedules_batch([candidate], grid)
    from aeroguard.simulation.schedules import BatchSchedules

    batch_schedules = BatchSchedules(
        window_state=np.repeat(sched.window_state, m, axis=0),
        purifier_on=np.repeat(sched.purifier_on, m, axis=0),
        heater_setpoint_c=np.repeat(sched.heater_setpoint_c, m, axis=0),
    )
    init = _expand_initial_state(initial_state_arrays, m, m)
    return simulate_batch(
        SimulateBatchInputs(
            grid=grid,
            forecast=forecast_arrays,
            occupancy=occupancy,
            params=params,
            schedules=batch_schedules,
            initial_state=init,
            store_trajectories=True,
        )
    )
