"""Time grid, occupancy and action schedules for the simulation engine.

Window state is encoded per step as 0 = closed, 1 = cracked, 2 = wide.
Actions use the shared contract shape ``{type, start, end, level}``.
"""

from __future__ import annotations

from dataclasses import dataclass
from datetime import datetime, time, timedelta, timezone
from typing import Iterable, Literal

import numpy as np

from aeroguard.constants import DEFAULT_BEDTIME
from aeroguard.schemas.plan import Action, OccupancySegment
from aeroguard.schemas.room import Room

WINDOW_CLOSED = 0
WINDOW_CRACKED = 1
WINDOW_WIDE = 2

WINDOW_STATE_NAMES: dict[int, str] = {
    WINDOW_CLOSED: "closed",
    WINDOW_CRACKED: "cracked",
    WINDOW_WIDE: "wide",
}
WINDOW_NAME_TO_STATE: dict[str, int] = {v: k for k, v in WINDOW_STATE_NAMES.items()}


@dataclass(frozen=True)
class TimeGrid:
    """Synchronised time grid for a simulation horizon."""

    start: datetime
    horizon_hours: int
    dt_minutes: int
    n_steps: int

    @classmethod
    def build(cls, start: datetime, horizon_hours: int, dt_minutes: int) -> "TimeGrid":
        if start.tzinfo is None:
            start = start.replace(tzinfo=timezone.utc)
        start = start.astimezone(timezone.utc)
        if horizon_hours <= 0:
            raise ValueError("horizon_hours must be positive")
        if dt_minutes <= 0 or 60 % dt_minutes != 0:
            raise ValueError("dt_minutes must divide 60 evenly")
        total_minutes = horizon_hours * 60
        if total_minutes % dt_minutes != 0:
            raise ValueError("horizon_hours must be a multiple of dt_minutes")
        n_steps = total_minutes // dt_minutes
        return cls(
            start=start,
            horizon_hours=horizon_hours,
            dt_minutes=dt_minutes,
            n_steps=n_steps,
        )

    @property
    def dt_h(self) -> float:
        return self.dt_minutes / 60.0

    @property
    def dt_s(self) -> float:
        return self.dt_minutes * 60.0

    @property
    def end(self) -> datetime:
        return self.start + timedelta(minutes=self.n_steps * self.dt_minutes)

    @property
    def timestamps(self) -> tuple[datetime, ...]:
        return tuple(
            self.start + timedelta(minutes=self.dt_minutes * k) for k in range(self.n_steps + 1)
        )

    def index_at(self, moment: datetime) -> int:
        """Nearest grid index (clipped to [0, n_steps]) for a timestamp."""
        if moment.tzinfo is None:
            moment = moment.replace(tzinfo=timezone.utc)
        delta_s = (moment.astimezone(timezone.utc) - self.start).total_seconds()
        return int(max(0, min(self.n_steps, round(delta_s / self.dt_s))))

    def mask_for_action(self, start: datetime, end: datetime) -> tuple[int, int]:
        """Step index range ``[i0, i1)`` covered by an action interval."""
        i0 = self.index_at(start)
        i1 = self.index_at(end)
        if i1 <= i0:
            # Any action that touches the horizon gets at least one step.
            if end <= self.start or start >= self.end:
                return 0, 0
            i1 = min(self.n_steps, max(i0 + 1, i1))
        return i0, i1

    def step_midpoint(self, k: int) -> datetime:
        return self.start + timedelta(minutes=self.dt_minutes * k + self.dt_minutes / 2)


@dataclass
class StepSchedules:
    """Per-step schedules for one plan."""

    window_state: np.ndarray  # int8 (N,)
    purifier_on: np.ndarray  # bool (N,)
    heater_setpoint_c: np.ndarray  # float64 (N,)

    def validate(self, n_steps: int) -> None:
        if self.window_state.shape != (n_steps,):
            raise ValueError(f"window_state must have shape ({n_steps},)")
        if self.purifier_on.shape != (n_steps,):
            raise ValueError(f"purifier_on must have shape ({n_steps},)")
        if self.heater_setpoint_c.shape != (n_steps,):
            raise ValueError(f"heater_setpoint_c must have shape ({n_steps},)")
        if not np.all(np.isin(self.window_state, [0, 1, 2])):
            raise ValueError("window_state values must be 0 (closed), 1 (cracked) or 2 (wide)")
        if not np.all(np.isfinite(self.heater_setpoint_c)):
            raise ValueError("heater_setpoint_c must be finite")


@dataclass
class BatchSchedules:
    window_state: np.ndarray  # int8 (B, N)
    purifier_on: np.ndarray  # bool (B, N)
    heater_setpoint_c: np.ndarray  # float (B, N)


def empty_schedules(grid: TimeGrid, heater_setpoint_c: float, *, purifier_on: bool = False) -> StepSchedules:
    n = grid.n_steps
    return StepSchedules(
        window_state=np.zeros(n, dtype=np.int8),
        purifier_on=np.full(n, purifier_on, dtype=bool),
        heater_setpoint_c=np.full(n, float(heater_setpoint_c), dtype=float),
    )


def stack_schedules(schedules: list[StepSchedules]) -> BatchSchedules:
    if not schedules:
        raise ValueError("at least one schedule is required")
    n = schedules[0].window_state.shape[0]
    for s in schedules:
        s.validate(n)
    return BatchSchedules(
        window_state=np.stack([s.window_state for s in schedules]).astype(np.int8),
        purifier_on=np.stack([s.purifier_on for s in schedules]).astype(bool),
        heater_setpoint_c=np.stack([s.heater_setpoint_c for s in schedules]).astype(float),
    )


def timerange_indices(grid: TimeGrid, start: datetime, end: datetime) -> tuple[int, int]:
    return grid.mask_for_action(start, end)


def actions_to_schedules(
    grid: TimeGrid,
    actions: Iterable[Action],
    *,
    default_heater_setpoint_c: float,
    has_purifier: bool,
) -> StepSchedules:
    """Convert contract actions into per-step schedules.

    - Window actions set the window state on their interval (wide wins on overlap).
    - Purifier actions set on/off; "on" requires a purifier in the room.
    - Heater actions set the numeric setpoint on their interval.
    Actions are clipped to the simulation horizon.
    """
    n = grid.n_steps
    window = np.zeros(n, dtype=np.int8)
    purifier = np.zeros(n, dtype=bool)
    setpoint = np.full(n, float(default_heater_setpoint_c), dtype=float)

    for action in actions:
        i0, i1 = grid.mask_for_action(action.start, action.end)
        if i1 <= i0:
            continue
        if action.type == "window":
            state = WINDOW_NAME_TO_STATE[str(action.level)]
            window[i0:i1] = np.maximum(window[i0:i1], state)
        elif action.type == "purifier":
            level = str(action.level)
            if level == "on":
                if not has_purifier:
                    raise ValueError("purifier action supplied but room.purifier is null")
                purifier[i0:i1] = True
            elif level == "off":
                purifier[i0:i1] = False
            else:
                raise ValueError(f"invalid purifier level: {action.level!r}")
        elif action.type == "heater":
            level = float(action.level)
            if level < 5.0 or level > 35.0:
                raise ValueError("heater setpoint must be between 5 and 35 degC")
            setpoint[i0:i1] = level
        else:
            raise ValueError(f"unknown action type: {action.type!r}")

    schedules = StepSchedules(window_state=window, purifier_on=purifier, heater_setpoint_c=setpoint)
    schedules.validate(n)
    return schedules


def _runs(mask: np.ndarray) -> list[tuple[int, int]]:
    """Return half-open index runs where a boolean mask is True."""
    runs: list[tuple[int, int]] = []
    n = mask.shape[0]
    k = 0
    while k < n:
        if mask[k]:
            start = k
            while k < n and mask[k]:
                k += 1
            runs.append((start, k))
        else:
            k += 1
    return runs


def schedules_to_actions(schedules: StepSchedules, grid: TimeGrid) -> list[Action]:
    """Convert per-step schedules to contract actions."""
    n = grid.n_steps
    schedules.validate(n)
    ts = grid.timestamps
    window_actions: list[Action] = []
    for state in (WINDOW_CRACKED, WINDOW_WIDE):
        for i0, i1 in _runs(schedules.window_state == state):
            window_actions.append(
                Action(
                    type="window",
                    start=ts[i0],
                    end=ts[i1],
                    level=WINDOW_STATE_NAMES[state],
                )
            )
    purifier_actions = [
        Action(type="purifier", start=ts[i0], end=ts[i1], level="on")
        for i0, i1 in _runs(schedules.purifier_on)
    ]
    heater_actions: list[Action] = []
    sp = schedules.heater_setpoint_c
    i0 = 0
    while i0 < n:
        i1 = i0 + 1
        while i1 < n and np.isclose(sp[i1], sp[i0]):
            i1 += 1
        heater_actions.append(
            Action(
                type="heater",
                start=ts[i0],
                end=ts[i1],
                level=float(round(float(sp[i0]), 3)),
            )
        )
        i0 = i1
    window_actions.sort(key=lambda a: (a.start, a.end, str(a.level)))
    purifier_actions.sort(key=lambda a: (a.start, a.end))
    return [*wave_sorted(window_actions), *purifier_actions, *heater_actions]


def wave_sorted(actions: list[Action]) -> list[Action]:
    return sorted(actions, key=lambda a: (a.start, a.end))


def build_occupancy(
    grid: TimeGrid,
    room: Room,
    segments: list[OccupancySegment] | None = None,
) -> "OccupancyArrays":
    """Build per-step occupant counts by activity.

    Default assumption: all ``room.occupants`` are present for the whole
    horizon. They sleep from 23:00 (``DEFAULT_BEDTIME``) until ``wake_time``
    and are awake sedentary otherwise. The clock time is taken from the
    timestamp's UTC clock value; the forecast timestamps therefore represent
    local clock time. Optional ``OccupancySegment`` entries override the default
    on their intervals.
    """
    from aeroguard.simulation.results import OccupancyArrays

    n = grid.n_steps
    wake_h, wake_m = (int(x) for x in room.wake_time.split(":"))
    wake = time(wake_h, wake_m)
    bed = time(*DEFAULT_BEDTIME)

    n_sleeping = np.zeros(n, dtype=float)
    n_awake = np.zeros(n, dtype=float)
    for k in range(n):
        clock = grid.step_midpoint(k).time()
        is_sleeping = clock < wake or clock >= bed
        if is_sleeping:
            n_sleeping[k] = room.occupants
        else:
            n_awake[k] = room.occupants

    if segments:
        for segment in segments:
            for k in range(n):
                mid = grid.step_midpoint(k)
                if segment.start <= mid < segment.end:
                    if segment.activity == "sleeping":
                        n_sleeping[k] = segment.occupants
                        n_awake[k] = 0.0
                    else:
                        n_sleeping[k] = 0.0
                        n_awake[k] = segment.occupants
    return OccupancyArrays(
        n_sleeping=n_sleeping,
        n_awake=n_awake,
        occupied=(n_sleeping + n_awake) > 0,
    )
