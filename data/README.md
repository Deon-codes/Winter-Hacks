# Sample data

All files in this folder are **synthetic examples** made to illustrate the input formats. They are
not real weather observations and not measurements of any real room.

| File | Purpose |
|---|---|
| `sample_room.json` | Example room object matching the shared contract. |
| `sample_forecast.json` | Example outdoor forecast using `start` + `interval_minutes` + arrays. |
| `sample_plan_request.json` | Full `POST /plan` (or `PlanRequest`) payload with 200 Monte Carlo samples. |
| `sample_simulate_request.json` | Full `POST /simulate` payload with actions and comfort evaluation. |
| `sample_affordability_request.json` | Full `POST /simulate/affordability` payload: current vs no-purchase comparison with a zero budget. |

## Replay dataset format

`python -m aeroguard.cli replay --days 30 --data path/to/dataset.csv` accepts either:

### CSV

Required columns (header row, case-insensitive):

- `timestamp` (ISO 8601, e.g. `2026-01-15T00:00:00Z`)
- `temp_c` or `outdoor_temp_c` (degC, range -60..60)
- `pm25_ugm3` or `outdoor_pm25_ugm3` (ug/m3, range 0..2000)

Optional column:

- `co2_ppm` or `outdoor_co2_ppm` (ppm, range 250..5000)

Timestamps must be strictly increasing. Hourly resolution is expected.

### JSON

Either an object:

```json
{
  "timestamps": ["2026-01-15T00:00:00Z", "..."],
  "outdoor_temp_c": [-5.0, "..."],
  "outdoor_pm25_ugm3": [18.0, "..."],
  "outdoor_co2_ppm": [420.0, "..."]
}
```

or a list of records with `timestamp`, `outdoor_temp_c`/`temp_c`, `outdoor_pm25_ugm3`/`pm25_ugm3`
and optional `outdoor_co2_ppm`/`co2_ppm`.

If no dataset is supplied, the replay CLI generates synthetic hourly weather and PM2.5 and labels
the output as `synthetic_replay`. Synthetic results must not be presented as historical weather.
