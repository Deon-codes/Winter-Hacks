"""Result containers for the simulation engine."""

from __future__ import annotations

from dataclasses import dataclass, field
from datetime import datetime
from typing import Any

import numpy as np

from aeroguard.physics.comfort import ComfortResult
from aeroguard.simulation.schedules import StepSchedules, TimeGrid


@dataclass
class OccupancyArrays:
    """Per-step occupant counts by activity."""

    n_sleeping: np.ndarray  # (N,)
    n_awake: np.ndarray  # (N,)
    occupied: np.ndarray  # bool (N,)


@dataclass
class IndoorState:
    """Indoor state at one instant (used for initial conditions and carry-over)."""

    co2_ppm: float
    pm25_ugm3: float
    temp_air_c: float
    temp_mass_c: float


@dataclass
class InitialStateArrays:
    co2_ppm: np.ndarray
    pm25_ugm3: np.ndarray
    temp_air_c: np.ndarray
    temp_mass_c: np.ndarray


@dataclass
class ForecastArrays:
    """Forecast values interpolated to the simulation grid."""

    t_out_c: np.ndarray  # (N+1,)
    pm25_out_ugm3: np.ndarray  # (N+1,)
    co2_out_ppm: np.ndarray | None  # (N+1,) or None -> use parameter
    missing_fraction: dict[str, float] = field(default_factory=dict)
    coverage: dict[str, Any] = field(default_factory=dict)
    produced_by: str | None = None


@dataclass
class MetricSummary:
    """Per-simulation scalar metrics. Every field is an array of length S."""

    hours_co2_above_1000: np.ndarray
    mean_pm25_occupied: np.ndarray
    min_temp_c: np.ndarray
    energy_kwh: np.ndarray
    cost: np.ndarray
    comfort_violation_hours: np.ndarray
    mean_co2_occupied: np.ndarray
    mean_pm25_all: np.ndarray
    peak_co2_ppm: np.ndarray
    peak_pm25_ugm3: np.ndarray
    window_open_minutes: np.ndarray
    purifier_on_hours: np.ndarray
    heating_energy_kwh: np.ndarray
    purifier_energy_kwh: np.ndarray

    def as_dict(self) -> dict[str, np.ndarray]:
        return {
            "hours_co2_above_1000": self.hours_co2_above_1000,
            "mean_pm25_occupied": self.mean_pm25_occupied,
            "min_temp_c": self.min_temp_c,
            "energy_kwh": self.energy_kwh,
            "cost": self.cost,
            "comfort_violation_hours": self.comfort_violation_hours,
            "mean_co2_occupied": self.mean_co2_occupied,
            "mean_pm25_all": self.mean_pm25_all,
            "peak_co2_ppm": self.peak_co2_ppm,
            "peak_pm25_ugm3": self.peak_pm25_ugm3,
            "window_open_minutes": self.window_open_minutes,
            "purifier_on_hours": self.purifier_on_hours,
            "heating_energy_kwh": self.heating_energy_kwh,
            "purifier_energy_kwh": self.purifier_energy_kwh,
        }


@dataclass
class BatchOutcome:
    grid: TimeGrid
    metrics: MetricSummary
    final_state: InitialStateArrays
    trajectories: dict[str, np.ndarray] | None = None
    initial_state: InitialStateArrays | None = None


@dataclass
class SingleSimulationResult:
    generated_at: datetime
    grid: TimeGrid
    schedules: StepSchedules
    occupancy: OccupancyArrays
    forecast: ForecastArrays
    co2_ppm: np.ndarray
    pm25_ugm3: np.ndarray
    temp_air_c: np.ndarray
    temp_mass_c: np.ndarray
    temp_operative_c: np.ndarray
    heater_power_w: np.ndarray
    heater_setpoint_c: np.ndarray
    window_state: np.ndarray
    purifier_on: np.ndarray
    metrics: MetricSummary
    comfort: ComfortResult | None
    final_state: IndoorState
    initial_state: IndoorState
    meta: dict[str, Any] = field(default_factory=dict)
