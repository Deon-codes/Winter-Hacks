"""Candidate plan generation for the bounded search space.

Search space (per 24 h horizon, default 5-minute timestep):

- one window-opening event per day:
  - start every 15 minutes across the horizon;
  - durations 0, 5, 10, 15, 20 minutes (0 = no opening);
  - intensity cracked or wide.
  With dt = 5 min this gives 1 + 96 * 4 * 2 candidates minus openings that
  would run past the horizon (about 760).
- purifier schedule: off or on for the whole horizon (only if a purifier exists);
- heater setpoint: 18, 19, 20, 21 degC filtered to values >= comfort floor
  (if the floor exceeds 21 degC, only the floor is used).

Full Cartesian product at dt = 5 min, with purifier: about 760 * 2 * 4 ~ 6,100
candidates. The planner evaluates all of them with the nominal model and then
runs Monte Carlo on a bounded shortlist chosen by non-dominated sorting.
"""

from __future__ import annotations

from dataclasses import dataclass
from typing import Literal, Sequence

import numpy as np

from aeroguard.config import Settings
from aeroguard.simulation.schedules import (
    BatchSchedules,
    StepSchedules,
    TimeGrid,
    WINDOW_CRACKED,
    WINDOW_NAME_TO_STATE,
    WINDOW_WIDE,
)

Intensity = Literal["cracked", "wide"]


@dataclass(frozen=True)
class WindowEvent:
    start_step: int
    duration_steps: int
    intensity: Intensity

    @property
    def duration_minutes(self) -> int:
        return self.duration_steps

    def to_dict(self) -> dict[str, object]:
        return {
            "start_step": self.start_step,
            "duration_steps": self.duration_steps,
            "intensity": self.intensity,
        }


@dataclass(frozen=True)
class CandidatePlan:
    heater_setpoint_c: float
    purifier_mode: Literal["off", "on"]
    window: WindowEvent | None

    @property
    def key(self) -> str:
        if self.window is None:
            w = "w_none"
        else:
            w = f"w_s{self.window.start_step}_d{self.window.duration_steps}_{self.window.intensity}"
        return f"{w}_p{self.purifier_mode}_h{self.heater_setpoint_c:g}"

    def is_conservative(self, settings: Settings) -> bool:
        if self.window is None:
            return True
        duration_min = self.window.duration_steps * settings.timestep_minutes
        if not settings.low_confidence_allow_wide and self.window.intensity == "wide":
            return False
        return duration_min <= settings.low_confidence_max_window_minutes

    def to_dict(self) -> dict[str, object]:
        return {
            "key": self.key,
            "heater_setpoint_c": self.heater_setpoint_c,
            "purifier_mode": self.purifier_mode,
            "window": self.window.to_dict() if self.window else None,
        }


def heater_setpoint_candidates(settings: Settings, comfort_floor_c: float) -> list[float]:
    base = sorted({float(v) for v in settings.heater_setpoints_c})
    if not base:
        raise ValueError("heater_setpoints_c must not be empty")
    filtered = [v for v in base if v >= comfort_floor_c]
    if not filtered:
        # The comfort floor is above the nominal heater range; the floor itself
        # becomes the only sensible setpoint.
        filtered = [float(comfort_floor_c)]
    return sorted(set(filtered))


def _duration_steps(settings: Settings) -> list[int]:
    dt = settings.timestep_minutes
    steps = {0}
    for minutes in settings.window_durations_minutes:
        if minutes >= dt and minutes % dt == 0:
            steps.add(minutes // dt)
    return sorted(steps)


def window_patterns(grid: TimeGrid, settings: Settings) -> list[WindowEvent | None]:
    """Enumerate all single-opening window patterns aligned to the grid."""
    n = grid.n_steps
    dt = grid.dt_minutes
    interval = settings.window_start_interval_minutes
    if interval % dt != 0:
        raise ValueError("window_start_interval_minutes must be a multiple of timestep_minutes")
    stride = interval // dt
    durations = _duration_steps(settings)
    patterns: list[WindowEvent | None] = [None]
    for start in range(0, n, stride):
        for duration_steps in durations:
            if duration_steps == 0:
                continue
            if start + duration_steps > n:
                continue
            for intensity in settings.window_intensities:
                patterns.append(
                    WindowEvent(
                        start_step=start,
                        duration_steps=duration_steps,
                        intensity=intensity,
                    )
                )
    return patterns


def generate_candidates(
    grid: TimeGrid,
    settings: Settings,
    *,
    has_purifier: bool,
    comfort_floor_c: float,
) -> list[CandidatePlan]:
    """Enumerate the full bounded candidate space."""
    windows = window_patterns(grid, settings)
    purifier_modes = settings.purifier_modes if has_purifier else ("off",)
    setpoints = heater_setpoint_candidates(settings, comfort_floor_c)
    candidates: list[CandidatePlan] = []
    for window in windows:
        for purifier_mode in purifier_modes:
            for setpoint in setpoints:
                candidates.append(
                    CandidatePlan(
                        heater_setpoint_c=float(setpoint),
                        purifier_mode=purifier_mode,
                        window=window,
                    )
                )
    return candidates


def candidate_to_schedules(candidate: CandidatePlan, grid: TimeGrid) -> StepSchedules:
    """Convert a candidate to per-step schedules."""
    n = grid.n_steps
    window = np.zeros(n, dtype=np.int8)
    if candidate.window is not None:
        w = candidate.window
        state = WINDOW_CRACKED if w.intensity == "cracked" else WINDOW_WIDE
        i0 = max(0, min(n, w.start_step))
        i1 = max(i0, min(n, w.start_step + w.duration_steps))
        window[i0:i1] = state
    purifier = np.full(n, candidate.purifier_mode == "on", dtype=bool)
    setpoint = np.full(n, float(candidate.heater_setpoint_c), dtype=float)
    schedules = StepSchedules(window_state=window, purifier_on=purifier, heater_setpoint_c=setpoint)
    schedules.validate(n)
    return schedules


def candidate_to_schedules_batch(
    candidates: Sequence[CandidatePlan], grid: TimeGrid
) -> BatchSchedules:
    """Vectorised schedule construction for a list of candidates."""
    b = len(candidates)
    n = grid.n_steps
    window = np.zeros((b, n), dtype=np.int8)
    purifier = np.zeros((b, n), dtype=bool)
    setpoint = np.empty((b, n), dtype=float)
    for i, candidate in enumerate(candidates):
        setpoint[i, :] = candidate.heater_setpoint_c
        purifier[i, :] = candidate.purifier_mode == "on"
        if candidate.window is not None:
            w = candidate.window
            state = WINDOW_CRACKED if w.intensity == "cracked" else WINDOW_WIDE
            i0 = max(0, min(n, w.start_step))
            i1 = max(i0, min(n, w.start_step + w.duration_steps))
            window[i, i0:i1] = state
    return BatchSchedules(window_state=window, purifier_on=purifier, heater_setpoint_c=setpoint)


__all__ = [
    "CandidatePlan",
    "Intensity",
    "WINDOW_NAME_TO_STATE",
    "WindowEvent",
    "candidate_to_schedules",
    "candidate_to_schedules_batch",
    "generate_candidates",
    "heater_setpoint_candidates",
    "window_patterns",
]
