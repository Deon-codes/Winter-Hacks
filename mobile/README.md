# AeroGuard mobile

Run from mobile/ using Node 24, Expo Go SDK 58 and the repository's Python 3.12+ dependencies. Use npm ci for a fresh checkout. No credentials belong in EXPO_PUBLIC_ variables.

## Local development

On a trusted private network, run these commands in PowerShell with the phone and laptop on the same Wi-Fi. The local bridge has no authentication or TLS. It forwards three POST routes to the existing Lambda handler and serves GET /forecast. Forecast service mode sends coordinates to [Open-Meteo Weather](https://open-meteo.com/en/docs) and [Open-Meteo Air Quality / CAMS](https://open-meteo.com/en/docs/air-quality-api). Hourly forecasts are linearly interpolated to the plan start. The free service is for non-commercial use. Stop it with Ctrl+C.

```powershell
$ip = (Get-NetIPConfiguration | Where-Object { $_.IPv4DefaultGateway -and $_.NetAdapter.Status -eq 'Up' } | Select-Object -First 1).IPv4Address.IPAddress
python -B dev_api.py --host $ip
```

In another PowerShell window in mobile/, use the URL printed by the bridge.

```powershell
$env:EXPO_PUBLIC_API_URL = Read-Host 'Paste bridge URL'
$env:EXPO_PUBLIC_FORECAST_URL = "$env:EXPO_PUBLIC_API_URL/forecast"
npx expo start --clear
```

Scan the new QR code and use Forecast service. Optionally select **Demo · synthetic weather** on the unavailable screen or **My Space → Demo weather** to supply sample outdoor inputs. Even demo weather requires the scientific API. All plans, bands, simulations and validation results come from that API. Indoor conditions are predictions. There is no sensor feed.

## Configured services

Alternatively copy .env.example to .env.local, fill both URLs and restart Expo. The API base may include a stage prefix. The client posts JSON to /plan, /simulate and /validate.

EXPO_PUBLIC_FORECAST_URL is the complete GET endpoint for a compatible service, including one hosted by your backend. The repository handler has no forecast route. The app appends lat, lon, start (UTC ISO) and hours=24. Return the backend Forecast object directly or under forecast. Supply the requested start, interval_minutes of 60, and 25 numeric outdoor_temp_c and outdoor_pm25_ugm3 samples including both endpoints. Optional outdoor_co2_ppm must have the same length. Include metadata.source identifying the provider. The provider is responsible for provenance and time alignment. Missing or synthetic-tagged forecasts are rejected in service mode.

The client refreshes on room or mode changes, foregrounding, manual retry and every 15 minutes. A failed request can display the matching last successful plan until its 24-hour horizon ends. Simulations require a fresh plan. Room data, profiles and cached forecasts are local and unencrypted. Demo login does not verify identity.

## Verification

Run npm test for HTTP and contract tests, npm run typecheck for TypeScript, and npx expo export --platform all for both native bundles. Tests start a temporary loopback bridge with synthetic outdoor inputs and use a separate fixture server for transport failures.
