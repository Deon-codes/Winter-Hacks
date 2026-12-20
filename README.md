# AeroGuard V2 — Physics & Planning Engine

AeroGuard is a cold-weather indoor-air planning engine. It answers:

> *When should I open my window, for how long, should I run my air purifier, and what should my heater setting be, considering indoor CO2, outdoor PM2.5, temperature, energy consumption, and uncertainty?*

This repository contains the complete computational core and its Python/Lambda API boundary. It does **not** contain the Next.js frontend or AWS CDK infrastructure. The engine never sends notifications, calls Bedrock/LLMs, manages DynamoDB, or needs AWS credentials.

> All predictions are **estimates**, not medical advice and not guarantees of safety.

---

## 1. What the engine does

1. **Simulates** a single well-mixed room with three coupled physics models (CO2 mass balance, PM2.5 mass balance, two-node thermal RC model) over a 24-hour horizon on a synchronised grid (5-minute default).
2. **Optimises** a bounded set of window / purifier / heater plans against three competing objectives — occupied CO2 exposure, occupied PM2.5 exposure, and energy cost — while **never allowing predicted minimum air temperature below the configured comfort floor**.
3. **Quantifies uncertainty** with Monte Carlo parameter sampling (200 samples by default), producing p10/p50/p90 prediction bands and conservative "p80" objective values.
4. **Scores forecast confidence** and makes planning more conservative when the forecast is weak (stale, coarse, distant, incomplete, synthetic, etc.). Optional time-decaying station calibration is applied only when a valid observation/model ratio is supplied.
5. **Produces a genuine Pareto front** and three transparent recommendations: **CHEAPEST**, **CLEANEST**, **BALANCED**.
6. **Compares baselines**: do-nothing, fixed airing, outdoor-quality-triggered airing, and AeroGuard.
7. **Validates itself** with analytical benchmarks, Hypothesis property-based tests, and a one-at-a-time sensitivity analysis.
8. **Replays 30 days** and exports CSV, JSON, and optional charts — with synthetic data clearly labelled.

---

## 2. Architecture

```
aeroguard/
    config.py              Settings (Pydantic), JSON structured logging
    constants.py           Units and physical constants
    errors.py              Structured engine exceptions
    schemas/
        room.py            Room contract (+ nested models, wake_time parsing)
        forecast.py        Forecast contract + metadata + station calibration
        plan.py            Plan contract, PlanRequest, SimulationRequest/Response, Validate
    physics/
        parameters.py      Parameter priors with units, bounds, distribution, source, evidence
        co2.py             Analytical CO2 mass balance
        pm25.py            Analytical PM2.5 mass balance (linear outdoor forcing)
        thermal.py         Two-node RC thermal model + thermostat control
        comfort.py         pythermalcomfort PMV/PPD wrapper (operational + graceful failure)
    simulation/
        schedules.py       TimeGrid, occupancy, actions <-> schedules
        results.py         Result and metric containers
        engine.py          Vectorised coupled simulator (batches of plans x samples)
    optimisation/
        candidates.py      Bounded candidate generation (window, purifier, heater)
        pareto.py          Dominance, Pareto front, non-dominated sorting
        objectives.py      Objective definitions, recommendation selection, trade-offs
        robustness.py      Monte Carlo draws, batched evaluation, bands
        planner.py         Planner pipeline + search statistics
    confidence/
        scoring.py         Deterministic confidence score and reasons
        calibration.py     Time-decaying optional station bias correction
    chat/
        context.py         Personalised context assembly with provenance
        responder.py       Grounded answers + numeric-claim validator
        engine.py          Chat pipeline and request/response models
        providers.py       Optional Bedrock adapter (disabled by default)
    affordability/
        preferences.py     Optional affordability answers and modes
        scenarios.py       Current / no-purchase / affordable comparison
    solutions/
        schema.py          Strict solution record with cost basis and evidence
        catalog.py         Curated approved low-cost records
        ranking.py         Explainable ranking and filters
        ingestion.py       Source allowlist, safety screen, review gate
    baselines/
        strategies.py      Do-nothing, fixed airing, triggered airing, AeroGuard comparison
    validation/
        benchmarks.py      Analytical benchmarks / sanity checks
        sensitivity.py     One-at-a-time sensitivity report
        report.py          Validation report + pytest runner
    api/
        serialisation.py   JSON helpers, event parsing, proxy responses
        handler.py         Lambda handler + pure functions (/plan, /simulate, /validate, /health)
    cli/
        main.py            argparse CLI (`plan`, `simulate`, `benchmark`, `validate`, `sensitivity`, `replay`)
        replay.py          30-day replay engine, dataset loader, synthetic generator, charts
tests/                     115 pytest tests incl. Hypothesis property tests
data/                      Sample requests + dataset format documentation
reports/                   Generated validation artefacts (see reports/README.md)
```

Design rules: no hidden global state; settings are passed explicitly; all random draws come from
`numpy.random.default_rng(seed)`; all schemas are strict Pydantic v2 models with finite-number checks.

---

## 3. Mathematical models

### 3.1 Units and conversions

| Quantity | Unit | Conversion |
|---|---|---|
| Time | hours for rates, seconds for thermal step | `dt_h = dt_minutes / 60` |
| CO2 concentration | ppm = mL/m3 | `1 L/m3 = 1000 ppm`; generation `G [L/h]` → `G*1000/V [ppm/h]` |
| PM2.5 | ug/m3 | source `S [ug/h]` → `S/V [ug/m3/h]` |
| Air exchange | ACH = 1/h | `H_vent = 0.34 * a * V` [W/K] |
| Energy | kWh | `Q [W] * dt_h / 1000`; `cost = kWh * tariff_per_kwh` |
| Temperature | degC | differences in K are identical |

### 3.2 CO2 mass balance (`physics/co2.py`)

```
dC/dt = G/V - a(t) * (C - C_out)
```

Analytical step for constant parameters over `dt`:

```
C_eq   = C_out + G*1000/(V*a)
C(t+dt) = C_eq + (C(t) - C_eq) * exp(-a*dt)        (a > 0)
C(t+dt) = C(t) + G*1000/V * dt                      (a = 0)
```

The **purifier never appears in this model**. A purifier does not remove CO2.

### 3.3 PM2.5 mass balance (`physics/pm25.py`)

```
dC_in/dt = a(t) * P * C_out(t) - (a(t) + k + CADR_eff/V) * C_in + S/V
```

Steady state (constant conditions, S = 0):

```
C_in = a * P * C_out / (a + k + CADR_eff/V)
```

Exact step with linear outdoor concentration between step endpoints (`f(t) = a*P*C_out(t) + S/V`,
`lambda = a + k + CADR_eff/V`, `x = lambda*dt`, `phi1 = (1 - e^-x)/x`, `phi2 = (1 - phi1)/x`):

```
C_next = C_start * e^-x + dt * (f0 * phi1 + (f1 - f0) * phi2)
```

Series limits are used for `x < 1e-6` to avoid cancellation. `CADR_eff = rated CADR * effectiveness`,
with effectiveness sampled in **0.6–1.0** (nominal 0.8). The purifier adds only the `CADR_eff/V`
removal term.

### 3.4 Two-node thermal model (`physics/thermal.py`)

```
Air node:  C_a * dTa/dt = H_vent*(T_out - Ta) + H_am*(Tm - Ta) + Q_heater + Q_people
Mass node: C_m * dTm/dt = H_am*(Ta - Tm) + H_mo*(T_out - Tm)
H_vent = 0.34 * a * V
```

- **Capacities:** `C_a = rho_air * c_p * V = 1.2 * 1005 * V` [J/K];
  `C_m = thermal_mass_per_m3 * V` (nominal 150 kJ/(m3 K), prior 80–250 kJ/(m3 K)).
- **Envelope area** (volume-only contract): square footprint, height 2.5 m →
  `A_floor = V/2.5`, `A_env = A_floor + 4*2.5*sqrt(A_floor)`.
- **Conductances:** `H_mo = U * A_env`, `H_am = h_am * A_env`.
  U-values: poor 1.0 (0.8–1.3), average 0.5 (0.35–0.7), good 0.25 (0.15–0.35) W/(m2 K).
- **Integration:** exact matrix-exponential step (`exp(A*dt) = alpha0*I + alpha1*A` from the two real
  eigenvalues) with outdoor temperature at the step midpoint. Stable for any timestep.
- **Thermostat assumption:** ideal modulating thermostat. The passive step is computed once; because
  the step is linear in heater power, the heat that makes the end-of-step air temperature equal the
  setpoint is solved exactly and clipped to `[0, heater.power_w]`. Heat is applied only when the air
  is at/below setpoint or the passive step would end below it.
- **Outputs:** air temperature, mass temperature, and operative temperature proxy
  `T_op = (Ta + Tm)/2`.

A short window opening cools the fast air node quickly (time constant of minutes) while the slow
mass node (hours) keeps most of its stored heat.

### 3.5 Thermal comfort (`physics/comfort.py`)

- `pythermalcomfort.models.pmv_ppd_iso` (ISO 7730) on `T_op`, with `limit_inputs=False` so values
  outside the standard applicability range are computed for information (flagged in the note) rather
  than returning NaN.
- Configurable, documented defaults: sleeping `met=0.7, clo=1.5`; awake sedentary `met=1.1, clo=0.8`;
  air speed `0.1 m/s`; relative humidity `50%`. Humidity and air speed were not measured.
- The **comfort floor** (`Room.comfort_floor_c`) is the hard optimisation constraint on minimum air
  temperature. PMV/PPD is diagnostic.
- If PMV/PPD cannot be computed, the result reports that limitation (`available=false`, `note`) and
  never fabricates values.

### 3.6 Coupling and time integration

- `a(t) = a_closed + a_open_intensity` when a window is open (parallel leakage + opening paths,
  an assumption). Closed ACH is class-mapped: poor 0.75 (0.5–0.9), average 0.55 (0.35–0.75),
  good 0.40 (0.3–0.5) ACH; the measured range 0.30–1.41 ACH is available as a parameter override.
- Open-window ACH: cracked 4.5 (3–6), wide 9 (6–12) ACH before window-area scaling
  `clip(sqrt(area/1.5), 0.5, 2.0)` (documented assumption).
- Occupancy default: all `occupants` are present for the 24 h; they sleep from 23:00 until
  `wake_time` and are awake sedentary otherwise. Optional `occupancy` segments override this.
  Sleeping: 11 L/h, 80 W per person; awake sedentary: 17 L/h, 120 W per person.
- Forecast values are linearly interpolated to the grid; `null` entries are interpolated from valid
  points and recorded for confidence scoring. Grid times beyond forecast coverage use the nearest
  value and are penalised in confidence.
- **Initial conditions (documented defaults when not supplied):** CO2 = outdoor CO2 at t0;
  PM2.5 = closed-window steady state for outdoor PM2.5 at t0; `Ta = Tm = max(comfort_floor, min(heater setpoint, 30))`.
  Explicit initial state can be supplied in `PlanRequest` / `SimulationRequest`.
- **Energy and cost:** total electricity = heating + purifier (`purifier_power_w` 40 W nominal,
  prior 20–60 W — an assumption because the room contract has no purifier power field).
  `cost = energy_kwh * tariff_per_kwh`.

---

## 4. Parameters: assumptions vs verified values

Every parameter is registered in `physics/parameters.py` with name, unit, nominal, min, max,
distribution, source and evidence status (`verified`, `assumption`, `to_verify`). List them with:

```python
from aeroguard.physics.parameters import list_parameters
for p in list_parameters():
    print(p.name, p.nominal, p.unit, p.evidence)
```

| Parameter | Value / range | Evidence |
|---|---|---|
| Sleeping CO2 generation | 11 L/h/person (prior 9–13) | assumption (design default supplied) |
| Awake sedentary CO2 generation | 17 L/h/person (prior 14–20) | assumption (design default supplied) |
| Outdoor CO2 | 420 ppm (prior 400–450) | assumption |
| Closed-window ACH | 0.3–0.9 ACH, class mapping 0.35–0.75 | assumption |
| Measured ACH upper range | 0.30–1.41 ACH | verified (supplied measured range; use as override) |
| Open-window ACH | 3–12 ACH (cracked 3–6, wide 6–12) | assumption |
| Penetration factor P | 0.69–0.84 (nominal 0.765) | verified (supplied range) |
| Deposition rate k | 0.10–0.49 /h (nominal 0.295) | verified (supplied range) |
| Purifier effectiveness | 0.6–1.0 (nominal 0.8) | assumption (agreed uncertain range) |
| Purifier electric power | 40 W (prior 20–60) | to_verify |
| Particle source S | 0 ug/h default | assumption |
| U-values (poor / average / good) | 1.0 / 0.5 / 0.25 W/(m2 K) | to_verify |
| Air–mass conductance | 3.0 W/(m2 K) (prior 2–5) | to_verify |
| Thermal mass | 150 kJ/(m3 K) (prior 80–250) | to_verify |
| People heat | sleeping 80 W, awake 120 W | to_verify |
| Default / vulnerable comfort floor | 18 / 20 degC | assumption (policy defaults) |

Overrides: `Settings(parameter_overrides={"name": value})` fixes a parameter at a validated value
(no longer sampled). Example: `{"air_exchange_closed_ach": 1.2}` uses a measured value.

---

## 5. Optimisation

### 5.1 Search space (`optimisation/candidates.py`)

- **Window:** one opening event per day; start every **15 minutes** across the horizon; duration
  **5, 10, 15, 20 minutes** (plus "no opening"); intensity **cracked** or **wide**.
  At the default 5-minute timestep: `1 + 96*4*2 ≈ 760` window patterns (minus openings that pass
  the horizon end).
- **Purifier:** off or on for the horizon (only if `room.purifier` is not null).
- **Heater setpoint:** 18, 19, 20, 21 degC filtered to values ≥ comfort floor (the floor itself is
  used if it is above 21).
- Full product: about **6,100 candidates** (≈3,000 without a purifier).

### 5.2 Bounded evaluation (documented approximation)

1. **Nominal pass:** every candidate is simulated with nominal parameters (vectorised; ~1.7 s for
   6,100 candidates at 5-minute steps in the measured environment).
2. **Shortlist:** feasible nominal candidates are ranked by non-dominated sorting; the shortlist
   keeps all no-window plans, the best plan per objective, the best plan per (purifier, setpoint)
   combination, and then fills to `max_full_candidates` (default 128) from the Pareto fronts.
3. **Monte Carlo pass:** the shortlist is simulated over `mc_samples` parameter sets (default 200)
   using common random numbers. The selected plan is re-simulated to produce p10/p50/p90 bands.

The shortlist is an approximation: a plan that is poor under nominal parameters can in principle
become good under uncertainty. The approximation is bounded and reported in `PlanningStats`.

### 5.3 Uncertainty and robust objectives (`optimisation/robustness.py`)

- `mc_samples` (default 200, configurable 0–1000; 0 = deterministic nominal mode).
- Reproducible draws from `Settings.seed`; overrides are not sampled.
- **Minimisation objectives** (CO2 hours, PM2.5 exposure, cost): use the **80th percentile**
  (`robust_percentile`). Higher is worse, so p80 is conservative: 80% of sampled parameter sets give
  a better result.
- **Minimum temperature**: use the **10th percentile** (`comfort_percentile`). Lower is worse, so p10
  is the conservative lower bound.
- **Hard comfort constraint:** a plan is feasible only if its p10 minimum air temperature is at or
  above `comfort_floor_c` across samples (nominal minimum in deterministic mode). Result: the
  displayed p10 temperature band never falls below the floor for feasible plans.
- If no plan is feasible, the planner raises `InfeasiblePlanError` (API code
  `infeasible_comfort_floor`, HTTP 422) — it does not return a comfort-violating plan.

### 5.4 Pareto and recommendations (`pareto.py`, `objectives.py`)

- A dominates B iff A is no worse in all three objectives and strictly better in at least one.
- The Pareto front over `(robust CO2 hours, robust PM2.5 exposure, robust cost)` is preserved and
  exposed in `PlanningOutcome.pareto_front` (detailed Python API) and in the CLI `--stats-out`.
- **CHEAPEST:** lowest robust cost (tie-break PM2.5, CO2, key).
- **CLEANEST:** lowest robust PM2.5 exposure (tie-break cost, CO2, key).
- **BALANCED:** weighted sum of min-max normalised robust objectives (default equal weights 1/3).
  This is a transparent compromise, not a claim about the universally best plan.
- The main Plan is the configured recommendation (`Settings.recommendation`, default `balanced`);
  `alternatives` contains all three with metrics, actions, diagnostics and trade-off text.

### 5.5 Confidence-aware planning (`confidence/`)

Score in [0, 100] from: forecast age (generated_at vs reference time), resolution, station distance,
missing-value fraction, horizon coverage, local observations, calibration status, source label
(synthetic/unknown penalised). Levels: ≥75 high, ≥50 medium, otherwise low (configurable).

When confidence is **low**, the plan pool is restricted to conservative ventilation options
(cracked openings ≤ 10 minutes) where any feasible candidate exists, and the reason is added to
`confidence.reasons`. The conservative rule is configurable.

Station calibration (`Forecast.metadata.calibration`) is applied only when a valid positive
`pm25_ratio` and/or `temp_offset_c` with `observed_at` is present and younger than `max_age_hours`:

```
weight = exp(-age_hours / decay_hours)              (default decay 6 h, max age 12 h)
corrected_pm25 = forecast_pm25 * (1 + weight * (ratio - 1))
corrected_temp = forecast_temp + weight * offset
```

No calibration observations are invented. Expired/invalid calibration is ignored and noted.

---

## 6. Shared contract

### 6.1 Room input

```json
{
  "id": "bedroom-01",
  "volume_m3": 32.0,
  "occupants": 1,
  "window": {"type": "casement", "area_m2": 1.5},
  "envelope": {"insulation": "average"},
  "heater": {"type": "radiator", "power_w": 2000.0, "setpoint_c": 20.0},
  "purifier": {"cadr_m3h": 150.0},
  "comfort_floor_c": 18.0,
  "location": {"lat": 59.33, "lon": 18.06},
  "wake_time": "07:00",
  "tariff_per_kwh": 0.2
}
```

- `purifier` may be `null`; all other fields are required.
- `wake_time` accepts `HH:MM`, `HH:MM:SS` or ISO 8601 and is normalised to `HH:MM`.
- Invalid values are rejected: non-finite numbers, `volume_m3 <= 0`, `occupants < 0` or `> 50`,
  window area `<= 0`, heater power `< 0` or `> 20000`, setpoint outside 5–35 degC, purifier CADR
  `<= 0`, comfort floor outside 0–30 degC, latitude/longitude out of range, negative tariff,
  unknown insulation class, extra unknown fields.

### 6.2 Forecast input

The shared contract does not fix a forecast shape; the engine defines a strict one:

```json
{
  "start": "2026-01-15T00:00:00Z",
  "interval_minutes": 60,
  "outdoor_temp_c": [-5.0, -5.5, "..."],
  "outdoor_pm25_ugm3": [18.0, 19.2, "..."],
  "outdoor_co2_ppm": null,
  "metadata": {
    "generated_at": "2026-01-15T00:00:00Z",
    "source": "example_forecast",
    "resolution_hours": 1.0,
    "station_distance_km": 3.0,
    "has_local_observations": false,
    "calibration": null
  }
}
```

- Either `start` + `interval_minutes` or explicit ISO `timestamps` (not both).
- `outdoor_co2_ppm` optional (default prior 420 ppm, sampled in Monte Carlo mode).
- `null` entries are allowed and interpolated; an entirely missing required series is rejected.
- Ranges: temperature −60..60 degC, PM2.5 0..2000 ug/m3, CO2 250..5000 ppm.

### 6.3 Plan output

Top-level keys are fixed: `generated_at`, `horizon_h`, `actions`, `predicted`, `metrics`,
`alternatives`, `do_nothing`, `confidence`.

```json
{
  "generated_at": "2026-01-15T00:00:00Z",
  "horizon_h": 24,
  "actions": [
    {"type": "window", "start": "2026-01-15T04:30:00Z", "end": "2026-01-15T04:50:00Z", "level": "cracked"},
    {"type": "purifier", "start": "2026-01-15T00:00:00Z", "end": "2026-01-16T00:00:00Z", "level": "on"},
    {"type": "heater", "start": "2026-01-15T00:00:00Z", "end": "2026-01-16T00:00:00Z", "level": 18.0}
  ],
  "predicted": {
    "co2_ppm": {"p10": ["...289 values..."], "p50": ["..."], "p90": ["..."]},
    "pm25_ugm3": {"p10": ["..."], "p50": ["..."], "p90": ["..."]},
    "temp_c": {"p10": ["..."], "p50": ["..."], "p90": ["..."]}
  },
  "metrics": {
    "hours_co2_above_1000": 18.68,
    "mean_pm25_occupied": 2.30,
    "min_temp_c": 18.0,
    "energy_kwh": 11.88,
    "cost": 2.38
  },
  "alternatives": [
    {
      "key": "CHEAPEST",
      "label": "Cheapest",
      "description": "Lowest robust energy cost among feasible plans.",
      "metrics": {"hours_co2_above_1000": 21.17, "mean_pm25_occupied": 10.87, "min_temp_c": 18.0, "energy_kwh": 10.47, "cost": 2.09},
      "summary": {"median_hours_co2_above_1000": 21.17, "median_min_temp_c": 18.0, "window_open_minutes": 0.0, "...": "..."},
      "actions": [{"type": "heater", "start": "...", "end": "...", "level": 18.0}],
      "tradeoffs": ["Compared with BALANCED: CO2 hours above 1000 ppm +2.48 h, mean occupied PM2.5 +8.57 ug/m3, robust cost -0.28.", "Compared with do-nothing: CO2 hours above 1000 ppm +0.00 h, mean occupied PM2.5 +0.00 ug/m3, robust cost -0.23."],
      "on_pareto_front": true
    },
    {
      "key": "CLEANEST",
      "label": "Cleanest",
      "metrics": {"hours_co2_above_1000": 21.17, "mean_pm25_occupied": 2.18, "min_temp_c": 18.0, "energy_kwh": 11.46, "cost": 2.29},
      "summary": {"median_hours_co2_above_1000": 21.17, "window_open_minutes": 0.0, "...": "..."},
      "tradeoffs": ["Compared with BALANCED: CO2 hours above 1000 ppm +2.48 h, mean occupied PM2.5 -0.12 ug/m3, robust cost -0.08."],
      "on_pareto_front": true
    },
    {
      "key": "BALANCED",
      "label": "Balanced",
      "metrics": {"hours_co2_above_1000": 18.68, "mean_pm25_occupied": 2.30, "min_temp_c": 18.0, "energy_kwh": 11.88, "cost": 2.38},
      "summary": {"median_hours_co2_above_1000": 16.67, "median_mean_pm25_occupied": 1.90, "window_open_minutes": 20.0, "purifier_on_hours": 24.0, "...": "..."},
      "tradeoffs": ["Configurable compromise over feasible plans: normalised CO2 exposure x 0.33 + PM2.5 exposure x 0.33 + cost x 0.33.", "Compared with do-nothing: CO2 hours above 1000 ppm -2.48 h, mean occupied PM2.5 -8.57 ug/m3, robust cost +0.05."],
      "on_pareto_front": true
    }
  ],
  "do_nothing": {
    "label": "Do nothing (windows closed, purifier off)",
    "description": "Windows stay closed, purifier stays off, and the heater is held at the configured setpoint. Evaluated on the same forecast, initial conditions and parameter samples as the plan.",
    "metrics": {"hours_co2_above_1000": 21.17, "mean_pm25_occupied": 10.87, "min_temp_c": 20.0, "energy_kwh": 11.62, "cost": 2.32},
    "summary": {"median_energy_kwh": 11.62, "...": "..."},
    "actions": [{"type": "heater", "start": "...", "end": "...", "level": 20.0}],
    "comparison": {"delta_hours_co2_above_1000": -2.48, "delta_mean_pm25_occupied": -8.57, "delta_min_temp_c": -2.0, "delta_energy_kwh": 0.26, "delta_cost": 0.05}
  },
  "confidence": {
    "level": "high",
    "reasons": ["No local observations are available for this location."]
  }
}
```

This example is the actual output of `python -m aeroguard.cli plan --request data/sample_plan_request.json`
(saved in `reports/example_plan_response.json`; search statistics in `reports/example_plan_stats.json`).

Notes on the contract objects:

- `metrics` are **robust estimates** of the selected plan: p80 for CO2 hours, PM2.5 and cost
  (`energy_kwh` is the p80 total electricity), and p10 for minimum temperature. In deterministic
  mode (`mc_samples=0`) they are the nominal values.
- `predicted.*` arrays are time series at the simulation grid points: **289 points** for 24 h at
  5 min (97 at 15 min). `predicted.temp_c` is indoor air temperature.
- Each `alternatives` entry has `key`, `label`, `description`, `metrics`, `summary` (diagnostics),
  `actions`, `tradeoffs`, `on_pareto_front`.
- `do_nothing` has `label`, `description`, `metrics`, `summary`, `actions`, `comparison`.
- Actions: window level `"cracked"`/`"wide"`; purifier level `"on"`/`"off"`; heater level is a
  numeric setpoint in degC. Only window openings that exist are emitted; there is no "window closed"
  action. The purifier action is present only when the purifier exists and is on.

### 6.4 Extra request fields (beyond the shared contract)

`PlanRequest` accepts optional `occupancy` segments (`{start, end, occupants, activity}`),
`initial_state` (`co2_ppm`, `pm25_ugm3`, `temp_air_c`, `temp_mass_c`), `reference_time`,
`timestep_minutes` (5 or 15), `mc_samples`, `seed`, `recommendation`
(`balanced`/`cheapest`/`cleanest`).

---

## 7. Installation

Requires Python 3.12.

```bash
python -m pip install -e .
# development tools (pytest, hypothesis, matplotlib)
python -m pip install -e ".[dev]"
```

Runtime dependencies: `numpy`, `scipy`, `pydantic>=2`, `pythermalcomfort`. Development: `pytest`,
`hypothesis`, `matplotlib`. Installing `pythermalcomfort` pulls in `numba`/`llvmlite`, which adds a
one-time PMV compilation cost of a few seconds on first use.

---

## 8. Running tests

```bash
python -m pytest -q
# focused modules
python -m pytest -q tests/test_co2.py tests/test_pm25.py tests/test_thermal.py
```

The suite contains 165 engine tests: analytical model checks, benchmark reproduction, property-based
tests (Hypothesis), simulation/engine tests, optimisation/Pareto/robustness tests, confidence and
calibration tests, API/Lambda tests, baseline and validation-report tests, plus the additive
chat/affordability/solutions and API tests in `tests/test_chat.py`, `tests/test_affordability.py`,
`tests/test_solutions.py` and `tests/test_intelligence_api.py`. The infrastructure tests are
documented separately (10 timezone tests currently fail because `timezonefinder` is not installed;
these failures existed before this work).

## 9. Running simulations

```bash
python -m aeroguard.cli simulate --request data/sample_simulate_request.json --out sim.json
```

Or in Python:

```python
from aeroguard.schemas.plan import SimulationRequest
from aeroguard.api.handler import simulate_room

request = SimulationRequest.model_validate_json(open("data/sample_simulate_request.json").read())
response = simulate_room(request)
print(response.metrics, response.comfort_note)
```

The response contains time series (`co2_ppm`, `pm25_ugm3`, `temp_air_c`, `temp_mass_c`,
`temp_operative_c`), `pmv`/`ppd`, `window_state`, `purifier_on`, `heater_power_w`,
`heater_setpoint_c`, `occupancy`, contract `metrics`, `diagnostics`, `comfort_violation_hours` and
`meta` (`duration_ms`, initial/final state, comfort availability).

## 10. Generating plans

```bash
python -m aeroguard.cli plan --request data/sample_plan_request.json --out plan.json --stats-out stats.json
```

Or in Python:

```python
from aeroguard.api.handler import generate_plan  # pure planner function
from aeroguard.schemas.plan import PlanRequest
from aeroguard.config import Settings

req = PlanRequest.model_validate_json(open("data/sample_plan_request.json").read())
plan = generate_plan(req.room, req.forecast, Settings(mc_samples=200), now=req.reference_time)
print(plan.confidence, plan.metrics)
```

For search statistics, Pareto front and calibration details use
`aeroguard.optimisation.planner.generate_plan_detailed(...)`; it returns `PlanningOutcome` with
`plan`, `stats`, `selected_candidate`, `recommendations`, `pareto_front`,
`confidence_assessment`, `calibration`.

Deterministic quick mode: `Settings(mc_samples=0)` (fast; bands equal the nominal estimate; noted in
`confidence.reasons`).

## 11. Replaying 30 days

```bash
# synthetic data (clearly labelled, NOT historical weather)
python -m aeroguard.cli replay --days 30 --charts --out reports/replay_30d

# supplied dataset (CSV or JSON; see data/README.md)
python -m aeroguard.cli replay --days 30 --data path/to/hourly.csv --charts --out reports/replay_mine

# reusable deterministic search grid / more samples
python -m aeroguard.cli replay --days 30 --start-interval 15 --mc-samples 50
```

The replay simulates each day for all four strategies with carried-over room state, compares them
on the same daily forecast, and exports `daily_metrics.csv`, `replay_summary.json`, and (with
`--charts`) PNG charts. The summary records `data_source.is_synthetic`, a warning string, the
planner search settings, aggregate metrics, comfort-floor violation days, and comparisons against
do-nothing. A synthetic banner is printed to stdout when synthetic data is used.

## 12. Validation and reports

```bash
python -m aeroguard.cli benchmark --out reports/benchmarks.json
python -m aeroguard.cli sensitivity --out reports/sensitivity.json
python -m aeroguard.cli validate --with-tests --sensitivity --out reports/validation_report.json
```

- `benchmark` runs the analytical benchmarks (CO2 benchmark ≈730 ppm at 1.1 ACH and 1566 ppm at
  0.3 ACH, exponential decay, PM2.5 steady state, thermal stability/mass separation, comfort-floor
  rejection).
- `sensitivity` runs a one-at-a-time sweep over prior min/max for the key uncertain parameters and
  ranks their effect on CO2 exposure, PM2.5 exposure, energy, cost and recommended ventilation
  duration. It uses a reduced search grid (60-minute window starts) and deterministic mode; this is
  stated in the report.
- `validate --with-tests --sensitivity` runs pytest, the benchmarks, and the sensitivity sweep, then
  writes a report with test counts, pass/fail status, benchmark comparisons, sensitivity results,
  known limitations, and an explicit separation between **analytical validation** and
  **real-room validation** (the latter is reported as `not_performed`; no real-room measurements
  were supplied or fabricated).

### Latest measured results in `reports/`

- `validation_report.json`: **115 passed, 0 failed** (pytest); **16/16 analytical benchmarks passed**;
  sensitivity completed; `real_room_validation.status = "not_performed"`.
- `benchmarks.json`: CO2 benchmark 732.5 ppm at 1.1 ACH (≈730 expected) and 1565.83 ppm at 0.3 ACH;
  PM2.5 steady state 2.3569 ug/m3 vs closed form 2.3569; thermal open-window min 18.08 degC vs closed
  20.0 degC; mass drop 1.16 degC vs air drop 12.70 degC after a 15-minute opening.
- `sensitivity.json` (reduced 60-minute search grid, deterministic): top drivers —
  CO2 hours: closed ACH (|Δ| 11.42 h), sleeping CO2 generation (3.92 h), outdoor CO2 (1.08 h);
  occupied PM2.5: closed ACH (1.46 ug/m3), purifier effectiveness (0.77), penetration factor (0.36);
  energy: U-value average (4.69 kWh), closed ACH (3.47 kWh), air–mass conductance (3.18 kWh);
  recommended ventilation duration: purifier electric power, cracked ACH and wide ACH (15, 10, 10 min).
- `replay_30d/` (**SYNTHETIC data, seed 12345, 2026-01-01..30, `mc_samples=0`, 60-min window starts,
  `is_synthetic=true`**): mean per day — do nothing 23.84 CO2 h, 7.75 ug/m3, 0 violation days;
  fixed airing 22.42 h, 8.07 ug/m3, 28 violation days (min 13.03 degC); triggered airing 21.62 h,
  7.89 ug/m3, 0 violation days; AeroGuard 19.67 h, 1.60 ug/m3, min 18.00 degC, 0 violation days
  (+0.56 currency units total cost over 30 days vs do-nothing).

## 13. API and Lambda integration

The handler supports API Gateway REST events, HTTP API v2 events, and direct invocation.
It is pure Python and works locally without AWS credentials.

| Route | Method | Body | Response |
|---|---|---|---|
| `/plan` | POST | `PlanRequest` = `{"room": Room, "forecast": Forecast, ...}` | Shared-contract `Plan` |
| `/simulate` | POST | `SimulationRequest` | `SimulationResponse` |
| `/validate` | POST | `ValidateRequest` (`suite`, `include_sensitivity`) | `ValidateResponse` |
| `/parse-validation` | POST | any | `501` structured error — not implemented; the engine never calls an LLM |
| `/health` | GET/POST | — | `{"status":"ok", ...}` |

API Gateway events return `{"statusCode", "headers", "body", "isBase64Encoded"}` with bodies as JSON
strings. Direct invocation returns the body object directly. Timing is reported in the
`x-aeroguard-duration-ms` header (plus `meta.duration_ms` for `/simulate`, `/validate`, errors;
`/plan` keeps the exact contract with no extra key). Search stats are logged as structured JSON and
returned in optional headers (`x-aeroguard-candidates`, `x-aeroguard-mc-simulations`).

Structured error body:

```json
{"error": {"code": "validation_error", "message": "Request validation failed.", "details": [{"loc": "room.volume_m3", "msg": "...", "type": "greater_than"}]}, "meta": {"duration_ms": 1.2}}
```

Error codes: `invalid_json` (400), `validation_error` (422), `bad_request` (400),
`infeasible_comfort_floor` (422), `not_found` (404), `method_not_allowed` (405),
`not_implemented` (501), `internal_error` (500).

Example direct invocation:

```python
from aeroguard.api.handler import lambda_handler
resp = lambda_handler({"route": "plan", "body": {"room": room_dict, "forecast": forecast_dict}})
```

Example API Gateway invocation:

```python
event = {"httpMethod": "POST", "path": "/plan", "body": json.dumps({"room": room_dict, "forecast": forecast_dict})}
resp = lambda_handler(event, None)
plan = json.loads(resp["body"])
```

The planner does not send notifications, call Bedrock, or manage DynamoDB. Member C can wrap
`lambda_handler` in the AWS workflow.

## 14. Performance notes (measured)

Measured on the development machine (Windows, Python 3.12.8, NumPy 2.2.1, single process). Numbers
are reported from an actual run of the planner with the default search and 200 Monte Carlo samples:
see `reports/performance_benchmark.json`.

| Mode | Candidates generated | Nominal simulations | Monte Carlo simulations | Measured runtime |
|---|---|---|---|---|
| Deterministic (`mc_samples=0`, 15-min starts) | ~6,100 | ~6,100 | 2 | ~2–4 s (measured 2.8 s in smoke run) |
| Default (`mc_samples=200`, shortlist 128, sample request) | 6,136 | 6,136 | 26,000 | **8.57 s** (measured, including assembly) |
| 30-day replay (`--start-interval 60`, deterministic) | 1,544/day | 1,544/day | 2/day | 30 planning calls over 44 s (first to last planner log) |
| Per-unit measurements | — | — | — | nominal ≈ 0.24 ms/simulation; MC ≈ 0.26 ms/simulation |

The full timing breakdown of the default plan run (ms): preparation 2.6, nominal evaluation 1,493.1,
robust evaluation 6,651.8, Pareto selection 3.2, do-nothing 199.9, selected prediction 202.8,
assembly 222.7; total 32,136 simulations. Peak memory was not measured; the simulator accumulates
metrics online and caps each simulation batch at 24,576 (candidates x samples).

The simulation core is vectorised over a batch dimension of (candidates × samples) and accumulates
metrics online, so it does not store full time-series arrays for every candidate. One-time
`pythermalcomfort` compilation adds a few seconds to the first comfort evaluation in a process.
The bounded shortlist is the main approximation; it is documented in §5.2 and reported in
`PlanningStats`.

## 15. Known limitations

- Single well-mixed zone; no spatial gradients.
- One window-opening event per day in the planner search (up to 20 minutes); multiple openings are
  not searched.
- Ideal modulating thermostat (no deadband, minimum run time, or boiler dynamics).
- Envelope area estimated from volume; thermal parameters, U-values, purifier power and occupant
  heat are engineering estimates marked `to_verify`.
- Operative temperature is `(Ta + Tm)/2`; humidity and air speed are assumed constant.
- Forecast uncertainty is not sampled directly: Monte Carlo samples room parameters, while forecast
  quality is handled by confidence scoring and conservatism.
- Occupancy defaults to all occupants present 24 h with sleep from 23:00 to `wake_time`.
- Forecast timestamps are treated as local clock time for `wake_time`/occupancy (no timezone field).
- Replay planning uses a coarser window-start grid by default and perfect daily foresight.
- Synthetic replay data is not historical weather.

## 16. Personalisation, affordability and solutions (additive)

New modules add a grounded assistant context layer, affordability scenarios that reuse this planner
(including a no-purchase mode with `purifier = null`), and a curated low-cost solutions library with
ranking, safety screening and controlled ingestion. They do not change the Room/Plan contracts or
the existing routes.

```bash
# list approved low-cost records
curl "http://127.0.0.1:8765/solutions?zero_spend=true"

# compare current vs no-purchase (deterministic fast mode)
curl -X POST http://127.0.0.1:8765/simulate/affordability \
  -H "Content-Type: application/json" \
  -d @data/sample_affordability_request.json
```

New routes: `POST /chat`, `POST /chat/context`, `GET /solutions`, `GET /solutions/recommended`,
`GET /solutions/{id}`, `GET|PUT /preferences`, `POST /simulate/affordability`. See
[`docs/INTELLIGENCE_AFFORDABILITY.md`](docs/INTELLIGENCE_AFFORDABILITY.md) for interfaces,
evidence rules, provider status and limitations. The Expo app exposes these through the local
bridge and the existing design system.

## 17. Reproducibility

- Deterministic seeds: `Settings.seed` (default `20260101`) controls Monte Carlo sampling; the
  replay synthetic generator uses `--seed` (default `12345`).
- Fixed draw order (`physics.parameters.MC_PARAMETERS`).
- Common random numbers across candidates within one planning call.
- Fixed timestamps in sample data and tests (2026-01-15) and deterministic grid construction.
- No hidden global state: all configuration is passed through `Settings` and request fields.
- Re-running the same request with the same settings, seed and reference time reproduces the same
  metrics, actions and prediction bands.

```python
from aeroguard.config import Settings
from aeroguard.api.handler import generate_plan
plan1 = generate_plan(room, forecast, Settings(), now=reference_time)
plan2 = generate_plan(room, forecast, Settings(), now=reference_time)
assert plan1.metrics == plan2.metrics and plan1.actions == plan2.actions
```
