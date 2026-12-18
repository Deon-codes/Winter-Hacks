"""30-day replay engine and dataset handling.

Data policy
-----------
- If ``--data`` is given, outdoor weather and PM2.5 are loaded from that
  dataset (CSV or JSON) and labelled with its path.
- Otherwise a synthetic generator creates hourly weather and PM2.5 clearly
  labelled as SYNTHETIC. Synthetic replay output is never presented as
  historical weather.

Replay uses the same room, occupancy, initial conditions and daily outdoor
forecast for all four strategies. Room state (CO2, PM2.5, air temperature,
mass temperature) is carried from one day to the next for each strategy.
"""

from __future__ import annotations

import csv
import json
import math
from dataclasses import dataclass
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Any

import numpy as np

from aeroguard import __version__
from aeroguard.baselines.strategies import (
    BASELINE_LABELS,
    build_baseline_schedules,
    plan_actions_to_schedules,
)
from aeroguard.config import Settings
from aeroguard.errors import InfeasiblePlanError
from aeroguard.optimisation.planner import generate_plan_detailed
from aeroguard.schemas.forecast import Forecast
from aeroguard.schemas.plan import InitialState
from aeroguard.schemas.room import Room
from aeroguard.simulation.engine import (
    InitialStateArrays as ISA,
    SimulateBatchInputs,
    build_batched_parameters,
    prepare_forecast,
    simulate_batch,
)
from aeroguard.simulation.schedules import (
    BatchSchedules,
    TimeGrid,
    build_occupancy,
    stack_schedules,
)
from aeroguard.validation.sensitivity import default_scenario

STRATEGY_ORDER: tuple[str, ...] = ("do_nothing", "fixed_airing", "triggered_airing", "aeroguard")


@dataclass
class ReplayDataset:
    timestamps: list[datetime]
    temp_c: list[float]
    pm25_ugm3: list[float]
    co2_ppm: list[float] | None
    source_label: str
    is_synthetic: bool
    note: str
    resolution_hours: float = 1.0


def _parse_timestamp(value: str) -> datetime:
    text = value.strip().replace("Z", "+00:00")
    try:
        dt = datetime.fromisoformat(text)
    except ValueError as exc:
        raise ValueError(f"invalid timestamp in dataset: {value!r}") from exc
    if dt.tzinfo is None:
        dt = dt.replace(tzinfo=timezone.utc)
    return dt.astimezone(timezone.utc)


def _validate_dataset(
    timestamps: list[datetime],
    temp_c: list[float],
    pm25: list[float],
    co2: list[float] | None,
) -> None:
    if len(timestamps) < 2:
        raise ValueError("dataset must contain at least two time points")
    if not (len(timestamps) == len(temp_c) == len(pm25)):
        raise ValueError("dataset series must have equal length")
    if co2 is not None and len(co2) != len(timestamps):
        raise ValueError("dataset co2 series must have equal length")
    for prev, cur in zip(timestamps, timestamps[1:]):
        if cur <= prev:
            raise ValueError("dataset timestamps must be strictly increasing")
    for i, value in enumerate(temp_c):
        if not math.isfinite(value) or value < -60 or value > 60:
            raise ValueError(f"dataset outdoor temperature invalid at row {i}: {value}")
    for i, value in enumerate(pm25):
        if not math.isfinite(value) or value < 0 or value > 2000:
            raise ValueError(f"dataset outdoor PM2.5 invalid at row {i}: {value}")


def load_replay_dataset(path: str | Path) -> ReplayDataset:
    """Load a replay dataset from CSV or JSON."""
    file_path = Path(path)
    if not file_path.exists():
        raise FileNotFoundError(f"replay dataset not found: {file_path}")
    suffix = file_path.suffix.lower()
    timestamps: list[datetime] = []
    temp_c: list[float] = []
    pm25: list[float] = []
    co2: list[float] | None = None

    if suffix == ".csv":
        with file_path.open("r", encoding="utf-8-sig", newline="") as handle:
            reader = csv.DictReader(handle)
            if reader.fieldnames is None:
                raise ValueError("CSV dataset has no header row")
            fields = {name.strip().lower(): name for name in reader.fieldnames}

            def pick(*names: str) -> str | None:
                for name in names:
                    if name in fields:
                        return fields[name]
                return None

            ts_col = pick("timestamp", "time", "datetime", "date")
            temp_col = pick("outdoor_temp_c", "temp_c", "temperature", "temp")
            pm_col = pick("outdoor_pm25_ugm3", "pm25_ugm3", "pm25", "pm2.5")
            co2_col = pick("outdoor_co2_ppm", "co2_ppm", "co2")
            if ts_col is None or temp_col is None or pm_col is None:
                raise ValueError(
                    "CSV dataset needs timestamp, outdoor temp and PM2.5 columns "
                    "(e.g. timestamp,temp_c,pm25_ugm3[,co2_ppm])"
                )
            for row in reader:
                if row.get(ts_col, "").strip() == "":
                    continue
                timestamps.append(_parse_timestamp(row[ts_col]))
                temp_c.append(float(row[temp_col]))
                pm25.append(float(row[pm_col]))
                if co2_col is not None:
                    if co2 is None:
                        co2 = []
                    co2.append(float(row[co2_col]) if row.get(co2_col, "").strip() else 420.0)
        source_label = f"dataset:{file_path.name}"
        note = f"Outdoor weather and PM2.5 loaded from supplied dataset {file_path.name}."
    elif suffix == ".json":
        raw = json.loads(file_path.read_text(encoding="utf-8"))
        if isinstance(raw, list):
            for row in raw:
                timestamps.append(_parse_timestamp(str(row["timestamp"])))
                temp_c.append(float(row.get("outdoor_temp_c", row.get("temp_c"))))
                pm25.append(float(row.get("outdoor_pm25_ugm3", row.get("pm25_ugm3"))))
                if "outdoor_co2_ppm" in row or "co2_ppm" in row:
                    if co2 is None:
                        co2 = []
                    co2.append(float(row.get("outdoor_co2_ppm", row.get("co2_ppm"))))
        elif isinstance(raw, dict):
            for key in ("timestamps", "time"):
                if key in raw:
                    timestamps = [_parse_timestamp(str(t)) for t in raw[key]]
                    break
            else:
                raise ValueError("JSON dataset needs a 'timestamps' array")
            temp_raw = raw.get("outdoor_temp_c", raw.get("temp_c"))
            pm_raw = raw.get("outdoor_pm25_ugm3", raw.get("pm25_ugm3"))
            if temp_raw is None or pm_raw is None:
                raise ValueError("JSON dataset needs outdoor_temp_c and outdoor_pm25_ugm3")
            temp_c = [float(v) for v in temp_raw]
            pm25 = [float(v) for v in pm_raw]
            co2_raw = raw.get("outdoor_co2_ppm", raw.get("co2_ppm"))
            if co2_raw is not None:
                co2 = [float(v) for v in co2_raw]
        else:
            raise ValueError("JSON dataset must be an object or a list of records")
        source_label = f"dataset:{file_path.name}"
        note = f"Outdoor weather and PM2.5 loaded from supplied dataset {file_path.name}."
    else:
        raise ValueError("replay dataset must be a .csv or .json file")

    _validate_dataset(timestamps, temp_c, pm25, co2)
    return ReplayDataset(
        timestamps=timestamps,
        temp_c=temp_c,
        pm25_ugm3=pm25,
        co2_ppm=co2,
        source_label=source_label,
        is_synthetic=False,
        note=note,
        resolution_hours=1.0,
    )


def generate_synthetic_dataset(
    start: datetime, days: int, seed: int = 12345
) -> ReplayDataset:
    """Generate clearly labelled synthetic hourly outdoor weather and PM2.5."""
    if start.tzinfo is None:
        start = start.replace(tzinfo=timezone.utc)
    start = start.astimezone(timezone.utc)
    n_hours = days * 24
    rng = np.random.default_rng(seed)
    timestamps = [start + timedelta(hours=h) for h in range(n_hours + 1)]

    # AR(1) weather anomalies.
    temp_noise = np.zeros(n_hours + 1)
    for h in range(1, n_hours + 1):
        temp_noise[h] = 0.85 * temp_noise[h - 1] + rng.normal(0.0, 0.9)
    temp_c: list[float] = []
    for h in range(n_hours + 1):
        day = h // 24
        hour = h % 24
        seasonal = 2.5 * math.sin(2.0 * math.pi * day / max(days, 1))
        diurnal = 4.0 * math.sin(2.0 * math.pi * (hour - 9) / 24.0)
        value = -3.5 + seasonal + diurnal + temp_noise[h]
        temp_c.append(round(float(max(-35.0, min(10.0, value))), 2))

    # Log-AR(1) PM2.5 with morning/evening peaks and occasional spikes.
    log_pm = np.zeros(n_hours + 1)
    for h in range(1, n_hours + 1):
        log_pm[h] = 0.8 * log_pm[h - 1] + rng.normal(0.0, 0.25)
    pm25: list[float] = []
    for h in range(n_hours + 1):
        hour = h % 24
        daily = 1.0 + 0.45 * math.exp(-((hour - 8) ** 2) / 6.0) + 0.35 * math.exp(-((hour - 20) ** 2) / 8.0)
        base = 11.0 * daily * math.exp(log_pm[h])
        if rng.random() < 0.015:
            base *= rng.uniform(2.0, 3.5)
        pm25.append(round(float(max(0.5, min(300.0, base))), 2))

    return ReplayDataset(
        timestamps=timestamps,
        temp_c=temp_c,
        pm25_ugm3=pm25,
        co2_ppm=None,
        source_label="synthetic_replay",
        is_synthetic=True,
        note=(
            f"Synthetic weather and PM2.5 generated with seed {seed}. "
            "These are NOT historical observations and must not be presented as real weather."
        ),
        resolution_hours=1.0,
    )


def _slice_day_forecast(dataset: ReplayDataset, day_start: datetime) -> Forecast:
    day_end = day_start + timedelta(hours=24)
    ts = dataset.timestamps
    # Include one point before/after when available so interpolation is exact at edges.
    indices = [i for i, t in enumerate(ts) if day_start <= t <= day_end]
    before = [i for i, t in enumerate(ts) if t < day_start]
    after = [i for i, t in enumerate(ts) if t > day_end]
    if before:
        indices.insert(0, before[-1])
    if after:
        indices.append(after[0])
    if len(indices) < 2:
        raise ValueError(
            f"dataset does not cover day starting {day_start.isoformat()}; need hourly points"
        )
    meta = {
        "generated_at": day_start,
        "source": dataset.source_label,
        "resolution_hours": dataset.resolution_hours,
        "station_distance_km": None,
        "has_local_observations": False,
        "notes": dataset.note,
    }
    return Forecast(
        timestamps=[ts[i] for i in indices],
        outdoor_temp_c=[dataset.temp_c[i] for i in indices],
        outdoor_pm25_ugm3=[dataset.pm25_ugm3[i] for i in indices],
        outdoor_co2_ppm=([dataset.co2_ppm[i] for i in indices] if dataset.co2_ppm is not None else None),
        metadata=meta,
    )


def _state_to_initial(state: ISA | None, size: int) -> ISA:
    """Build initial-state arrays; NaN marks fields that should use defaults."""
    if state is None:
        return ISA(
            co2_ppm=np.full(size, np.nan),
            pm25_ugm3=np.full(size, np.nan),
            temp_air_c=np.full(size, np.nan),
            temp_mass_c=np.full(size, np.nan),
        )
    return ISA(
        co2_ppm=np.full(size, float(state.co2_ppm[0])),
        pm25_ugm3=np.full(size, float(state.pm25_ugm3[0])),
        temp_air_c=np.full(size, float(state.temp_air_c[0])),
        temp_mass_c=np.full(size, float(state.temp_mass_c[0])),
    )


def _state_to_schema(state: ISA | None) -> InitialState | None:
    if state is None:
        return None

    def clamp(value: float, low: float, high: float) -> float:
        return float(min(high, max(low, value)))

    return InitialState(
        co2_ppm=clamp(float(state.co2_ppm[0]), 250.0, 10_000.0),
        pm25_ugm3=clamp(float(state.pm25_ugm3[0]), 0.0, 5000.0),
        temp_air_c=clamp(float(state.temp_air_c[0]), -30.0, 50.0),
        temp_mass_c=clamp(float(state.temp_mass_c[0]), -30.0, 50.0),
    )


DAILY_COLUMNS = [
    "day",
    "date",
    "strategy",
    "label",
    "hours_co2_above_1000",
    "mean_pm25_occupied",
    "min_temp_c",
    "energy_kwh",
    "cost",
    "comfort_violation_hours",
    "comfort_floor_violation_day",
    "mean_co2_occupied_ppm",
    "peak_co2_ppm",
    "peak_pm25_ugm3",
    "window_open_minutes",
    "purifier_on_hours",
    "status",
]


def run_replay(
    *,
    days: int = 30,
    data_path: str | Path | None = None,
    out_dir: str | Path = "reports/replay_30d",
    seed: int = 12345,
    charts: bool = False,
    room: Room | None = None,
    settings: Settings | None = None,
    start_interval_minutes: int = 60,
    mc_samples: int = 0,
    synthetic_start: datetime | None = None,
) -> dict[str, Any]:
    """Run the multi-day replay and export CSV/JSON (and optional charts)."""
    if days < 1:
        raise ValueError("days must be at least 1")
    if room is None:
        room, _ = default_scenario()
    base_settings = settings or Settings()
    # Replay uses a documented 24 h horizon; planning search can be coarsened.
    plan_settings = base_settings.model_copy(
        update={
            "mc_samples": mc_samples,
            "window_start_interval_minutes": start_interval_minutes,
            "horizon_hours": 24,
        }
    )
    sim_settings = base_settings.model_copy(update={"horizon_hours": 24})

    if data_path is not None:
        dataset = load_replay_dataset(data_path)
        start = dataset.timestamps[0]
        available_days = int((dataset.timestamps[-1] - start).total_seconds() // 86400)
        if days > available_days + 1:
            raise ValueError(
                f"dataset covers about {available_days} full days, fewer than requested {days}"
            )
    else:
        start = synthetic_start or datetime(2026, 1, 1, tzinfo=timezone.utc)
        dataset = generate_synthetic_dataset(start, days, seed=seed)

    out_path = Path(out_dir)
    out_path.mkdir(parents=True, exist_ok=True)

    strategy_state: dict[str, ISA | None] = {name: None for name in STRATEGY_ORDER}
    rows: list[dict[str, Any]] = []
    day_errors: list[dict[str, Any]] = []
    plan_search_used: dict[str, Any] = {
        "window_start_interval_minutes": start_interval_minutes,
        "mc_samples": mc_samples,
        "heater_setpoints_c": list(plan_settings.heater_setpoints_c),
        "window_durations_minutes": list(plan_settings.window_durations_minutes),
    }

    for day_index in range(days):
        day_start = start + timedelta(days=day_index)
        day_forecast = _slice_day_forecast(dataset, day_start)
        grid = TimeGrid.build(day_start, 24, sim_settings.timestep_minutes)
        occupancy = build_occupancy(grid, room)
        forecast_arrays = prepare_forecast(day_forecast, grid)

        schedules_by_strategy = {}
        for name in ("do_nothing", "fixed_airing", "triggered_airing"):
            schedules_by_strategy[name] = build_baseline_schedules(
                name,
                room=room,
                grid=grid,
                forecast_arrays=forecast_arrays,
                occupancy=occupancy,
                settings=sim_settings,
            )

        aeroguard_error: str | None = None
        try:
            outcome = generate_plan_detailed(
                room,
                day_forecast,
                plan_settings,
                now=day_start,
                initial_state=_state_to_schema(strategy_state["aeroguard"]),
            )
            schedules_by_strategy["aeroguard"] = plan_actions_to_schedules(
                room, grid, outcome.plan.actions
            )
        except InfeasiblePlanError as exc:
            aeroguard_error = str(exc)
            day_errors.append({"day": day_index, "date": day_start.date().isoformat(), "strategy": "aeroguard", "error": aeroguard_error})
            # Keep aeroguard state unchanged and record an error row for transparency.
            rows.append(
                {
                    "day": day_index,
                    "date": day_start.date().isoformat(),
                    "strategy": "aeroguard",
                    "label": BASELINE_LABELS["aeroguard"],
                    "status": "infeasible_comfort_floor",
                }
            )

        names = [n for n in STRATEGY_ORDER if n in schedules_by_strategy]
        if not names:
            continue
        batched = stack_schedules([schedules_by_strategy[n] for n in names])
        params = build_batched_parameters(room, sim_settings).repeat_blocks(len(names))
        init_arrays = ISA(
            co2_ppm=np.full(len(names), np.nan),
            pm25_ugm3=np.full(len(names), np.nan),
            temp_air_c=np.full(len(names), np.nan),
            temp_mass_c=np.full(len(names), np.nan),
        )
        for i, name in enumerate(names):
            state = strategy_state[name]
            if state is not None:
                init_arrays.co2_ppm[i] = float(state.co2_ppm[0])
                init_arrays.pm25_ugm3[i] = float(state.pm25_ugm3[0])
                init_arrays.temp_air_c[i] = float(state.temp_air_c[0])
                init_arrays.temp_mass_c[i] = float(state.temp_mass_c[0])
        outcome_batch = simulate_batch(
            SimulateBatchInputs(
                grid=grid,
                forecast=forecast_arrays,
                occupancy=occupancy,
                params=params,
                schedules=BatchSchedules(
                    window_state=batched.window_state,
                    purifier_on=batched.purifier_on,
                    heater_setpoint_c=batched.heater_setpoint_c,
                ),
                initial_state=init_arrays,
                store_trajectories=False,
            )
        )
        m = outcome_batch.metrics
        for i, name in enumerate(names):
            status = "ok"
            if name == "aeroguard":
                pass
            row = {
                "day": day_index,
                "date": day_start.date().isoformat(),
                "strategy": name,
                "label": BASELINE_LABELS.get(name, name),
                "hours_co2_above_1000": round(float(m.hours_co2_above_1000[i]), 4),
                "mean_pm25_occupied": round(float(m.mean_pm25_occupied[i]), 4),
                "min_temp_c": round(float(m.min_temp_c[i]), 4),
                "energy_kwh": round(float(m.energy_kwh[i]), 4),
                "cost": round(float(m.cost[i]), 4),
                "comfort_violation_hours": round(float(m.comfort_violation_hours[i]), 4),
                "comfort_floor_violation_day": bool(float(m.comfort_violation_hours[i]) > 0.0),
                "mean_co2_occupied_ppm": round(float(m.mean_co2_occupied[i]), 3),
                "peak_co2_ppm": round(float(m.peak_co2_ppm[i]), 3),
                "peak_pm25_ugm3": round(float(m.peak_pm25_ugm3[i]), 4),
                "window_open_minutes": round(float(m.window_open_minutes[i]), 2),
                "purifier_on_hours": round(float(m.purifier_on_hours[i]), 3),
                "status": status,
            }
            rows.append(row)
            strategy_state[name] = ISA(
                co2_ppm=np.asarray([outcome_batch.final_state.co2_ppm[i]], dtype=float),
                pm25_ugm3=np.asarray([outcome_batch.final_state.pm25_ugm3[i]], dtype=float),
                temp_air_c=np.asarray([outcome_batch.final_state.temp_air_c[i]], dtype=float),
                temp_mass_c=np.asarray([outcome_batch.final_state.temp_mass_c[i]], dtype=float),
            )

    # Aggregate per strategy.
    aggregate: dict[str, Any] = {}
    for name in STRATEGY_ORDER:
        s_rows = [r for r in rows if r["strategy"] == name and r.get("status") == "ok"]
        n = len(s_rows)
        if n == 0:
            aggregate[name] = {
                "label": BASELINE_LABELS[name],
                "days_evaluated": 0,
                "infeasible_days": sum(1 for e in day_errors if e["strategy"] == name),
            }
            continue

        def arr(key: str) -> np.ndarray:
            return np.asarray([float(r[key]) for r in s_rows], dtype=float)

        aggregate[name] = {
            "label": BASELINE_LABELS[name],
            "days_evaluated": n,
            "mean_hours_co2_above_1000_per_day": float(np.mean(arr("hours_co2_above_1000"))),
            "total_hours_co2_above_1000": float(np.sum(arr("hours_co2_above_1000"))),
            "mean_pm25_occupied_ugm3": float(np.mean(arr("mean_pm25_occupied"))),
            "min_temp_c": float(np.min(arr("min_temp_c"))),
            "mean_min_temp_c": float(np.mean(arr("min_temp_c"))),
            "mean_energy_kwh_per_day": float(np.mean(arr("energy_kwh"))),
            "total_energy_kwh": float(np.sum(arr("energy_kwh"))),
            "mean_cost_per_day": float(np.mean(arr("cost"))),
            "total_cost": float(np.sum(arr("cost"))),
            "comfort_floor_violation_days": int(sum(1 for r in s_rows if r["comfort_floor_violation_day"])),
            "comfort_floor_violation_hours_total": float(np.sum(arr("comfort_violation_hours"))),
            "mean_window_open_minutes_per_day": float(np.mean(arr("window_open_minutes"))),
            "mean_purifier_on_hours_per_day": float(np.mean(arr("purifier_on_hours"))),
        }

    comparisons: dict[str, Any] = {}
    dn = aggregate.get("do_nothing", {})
    for name in STRATEGY_ORDER:
        agg = aggregate.get(name, {})
        if not agg.get("days_evaluated") or not dn.get("days_evaluated"):
            continue
        comparisons[name] = {
            "delta_mean_hours_co2_above_1000_per_day": float(
                agg["mean_hours_co2_above_1000_per_day"] - dn["mean_hours_co2_above_1000_per_day"]
            ),
            "delta_mean_pm25_occupied_ugm3": float(
                agg["mean_pm25_occupied_ugm3"] - dn["mean_pm25_occupied_ugm3"]
            ),
            "delta_min_temp_c": float(agg["min_temp_c"] - dn["min_temp_c"]),
            "delta_total_energy_kwh": float(agg["total_energy_kwh"] - dn["total_energy_kwh"]),
            "delta_total_cost": float(agg["total_cost"] - dn["total_cost"]),
            "delta_comfort_floor_violation_days": int(
                agg["comfort_floor_violation_days"] - dn["comfort_floor_violation_days"]
            ),
        }

    # CSV export.
    csv_path = out_path / "daily_metrics.csv"
    with csv_path.open("w", encoding="utf-8", newline="") as handle:
        writer = csv.DictWriter(handle, fieldnames=DAILY_COLUMNS, extrasaction="ignore")
        writer.writeheader()
        for row in rows:
            writer.writerow({k: row.get(k, "") for k in DAILY_COLUMNS})

    chart_files: list[str] = []
    if charts:
        chart_files = _write_charts(rows, out_path)

    summary: dict[str, Any] = {
        "generated_at": datetime.now(timezone.utc).isoformat(),
        "engine": "aeroguard",
        "engine_version": __version__,
        "days": days,
        "window": {
            "start": start.isoformat(),
            "end": (start + timedelta(days=days)).isoformat(),
        },
        "data_source": {
            "label": dataset.source_label,
            "is_synthetic": dataset.is_synthetic,
            "note": dataset.note,
            "resolution_hours": dataset.resolution_hours,
            "synthetic_seed": seed if dataset.is_synthetic else None,
        },
        "data_source_warning": (
            "RESULTS BELOW USE SYNTHETIC OUTDOOR DATA AND ARE NOT HISTORICAL WEATHER RESULTS."
            if dataset.is_synthetic
            else "Outdoor data was loaded from the supplied dataset."
        ),
        "room": room.model_dump(mode="json"),
        "planner_search": plan_search_used,
        "planner_search_note": (
            "Replay uses the documented planner with a reduced candidate grid for practical "
            "runtime: window start interval and mc_samples are reported in planner_search."
        ),
        "aggregate": aggregate,
        "comparisons_vs_do_nothing": comparisons,
        "day_errors": day_errors,
        "exports": {
            "daily_csv": str(csv_path),
            "summary_json": str(out_path / "replay_summary.json"),
            "charts": chart_files,
        },
        "known_limitations": [
            "Replay uses perfect foresight of each day's outdoor series as the day's forecast.",
            "AeroGuard planning in replay uses the planner search settings in planner_search.",
            "Synthetic data is not real weather." if dataset.is_synthetic else "Dataset values are used as supplied; no quality audit of the dataset was performed.",
        ],
    }
    summary_path = out_path / "replay_summary.json"
    summary_path.write_text(json.dumps(summary, indent=2, default=str), encoding="utf-8")
    return summary


def _write_charts(rows: list[dict[str, Any]], out_path: Path) -> list[str]:
    try:
        import matplotlib

        matplotlib.use("Agg")
        import matplotlib.pyplot as plt
    except Exception:  # noqa: BLE001 - optional dependency
        return []
    files: list[str] = []
    ok_rows = [r for r in rows if r.get("status") == "ok"]
    if not ok_rows:
        return files
    days = sorted({int(r["day"]) for r in ok_rows})
    colors = {
        "do_nothing": "#d62728",
        "fixed_airing": "#ff7f0e",
        "triggered_airing": "#2ca02c",
        "aeroguard": "#1f77b4",
    }
    metrics = [
        ("hours_co2_above_1000", "Occupied hours with CO2 > 1000 ppm", "co2_hours_daily.png"),
        ("mean_pm25_occupied", "Mean occupied PM2.5 (ug/m3)", "pm25_daily.png"),
        ("energy_kwh", "Energy (kWh/day)", "energy_daily.png"),
    ]
    for key, ylabel, filename in metrics:
        fig, ax = plt.subplots(figsize=(9, 4))
        for strategy in STRATEGY_ORDER:
            series = []
            for day in days:
                match = [r for r in ok_rows if r["strategy"] == strategy and int(r["day"]) == day]
                series.append(float(match[0][key]) if match else np.nan)
            ax.plot(days, series, label=BASELINE_LABELS[strategy], color=colors[strategy])
        ax.set_xlabel("Day")
        ax.set_ylabel(ylabel)
        ax.set_title(f"Replay: {ylabel}")
        ax.legend(fontsize=8)
        ax.grid(alpha=0.3)
        fig.tight_layout()
        target = out_path / filename
        fig.savefig(target, dpi=120)
        plt.close(fig)
        files.append(str(target))

    # Aggregate bar chart.
    totals = {}
    for strategy in STRATEGY_ORDER:
        s_rows = [r for r in ok_rows if r["strategy"] == strategy]
        totals[strategy] = {
            "hours_co2_above_1000": sum(float(r["hours_co2_above_1000"]) for r in s_rows),
            "mean_pm25_occupied": (
                sum(float(r["mean_pm25_occupied"]) for r in s_rows) / len(s_rows) if s_rows else 0.0
            ),
            "cost": sum(float(r["cost"]) for r in s_rows),
        }
    fig, axes = plt.subplots(1, 3, figsize=(12, 4))
    for ax, key, title in (
        (axes[0], "hours_co2_above_1000", "Total CO2 hours > 1000 ppm"),
        (axes[1], "mean_pm25_occupied", "Mean occupied PM2.5"),
        (axes[2], "cost", "Total cost"),
    ):
        values = [totals[s][key] for s in STRATEGY_ORDER]
        ax.bar([BASELINE_LABELS[s] for s in STRATEGY_ORDER], values, color=[colors[s] for s in STRATEGY_ORDER])
        ax.set_title(title)
        ax.tick_params(axis="x", rotation=25, labelsize=8)
        ax.grid(axis="y", alpha=0.3)
    fig.tight_layout()
    target = out_path / "strategy_comparison.png"
    fig.savefig(target, dpi=120)
    plt.close(fig)
    files.append(str(target))
    return files


def format_summary_table(summary: dict[str, Any]) -> str:
    """Human-readable replay table for stdout."""
    lines: list[str] = []
    src = summary["data_source"]
    lines.append("=" * 78)
    if src["is_synthetic"]:
        lines.append("AEROGUARD REPLAY - DATA SOURCE: SYNTHETIC (NOT HISTORICAL WEATHER)")
        lines.append(f"  {src['note']}")
    else:
        lines.append(f"AEROGUARD REPLAY - DATA SOURCE: {src['label']}")
        lines.append(f"  {src['note']}")
    lines.append("=" * 78)
    header = f"{'Strategy':<34}{'CO2h/day':>9}{'PM2.5':>8}{'MinT':>7}{'kWh/day':>9}{'Cost':>8}{'ViolD':>7}"
    lines.append(header)
    lines.append("-" * len(header))
    for name in STRATEGY_ORDER:
        agg = summary["aggregate"].get(name, {})
        if not agg.get("days_evaluated"):
            lines.append(f"{BASELINE_LABELS[name]:<34}{'n/a':>9}")
            continue
        lines.append(
            f"{BASELINE_LABELS[name]:<34}"
            f"{agg['mean_hours_co2_above_1000_per_day']:>9.2f}"
            f"{agg['mean_pm25_occupied_ugm3']:>8.2f}"
            f"{agg['min_temp_c']:>7.2f}"
            f"{agg['mean_energy_kwh_per_day']:>9.2f}"
            f"{agg['total_cost']:>8.2f}"
            f"{agg['comfort_floor_violation_days']:>7d}"
        )
    lines.append("-" * len(header))
    lines.append("CO2h/day = mean occupied hours with CO2 > 1000 ppm; PM2.5 = mean occupied PM2.5 (ug/m3);")
    lines.append("MinT = minimum indoor air temperature (degC); ViolD = days with comfort-floor violation.")
    lines.append(f"Exports: {summary['exports']['daily_csv']}")
    lines.append(f"         {summary['exports']['summary_json']}")
    return "\n".join(lines)
