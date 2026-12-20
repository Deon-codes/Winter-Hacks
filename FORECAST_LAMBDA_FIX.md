# Forecast Lambda Deployment Fix

## Issue
All Lambda functions (including forecast, get_plan, parse_room, etc.) were failing with:
```
Runtime.ImportModuleError: Unable to import module 'infrastructure.backend.handlers.forecast': 
No module named 'infrastructure'
```

## Root Cause
The CDK Lambda code asset path was incorrectly configured in `infrastructure/cdk-ts/lib/constructs/lambdas.ts`.

**Before (Incorrect):**
```typescript
const lambdaCode = lambda.Code.fromAsset(path.resolve(__dirname, '../../..'), {
```

From the file location `infrastructure/cdk-ts/lib/constructs/lambdas.ts`, this resolved to:
- `__dirname` = `/Winter-Hacks/infrastructure/cdk-ts/lib/constructs/`
- `../../..` = `/Winter-Hacks/infrastructure/`

This packaged only the `infrastructure/` directory, so the Lambda ZIP structure was:
```
backend/
  handlers/
    forecast.py
  outdoor/
    open_meteo.py
```

But the handler configuration expected:
```
infrastructure.backend.handlers.forecast.handler
```

This created a mismatch: Python tried to import `infrastructure.backend.handlers.forecast` but the ZIP root was already at the `infrastructure/` level.

## Solution
Changed the path resolution to point to the workspace root:

**After (Correct):**
```typescript
const lambdaCode = lambda.Code.fromAsset(path.resolve(__dirname, '../../../..'), {
```

Now resolves to:
- `__dirname` = `/Winter-Hacks/infrastructure/cdk-ts/lib/constructs/`
- `../../../..` = `/Winter-Hacks/` (workspace root)

This packages the correct structure:
```
infrastructure/
  backend/
    handlers/
      forecast.py
    outdoor/
      open_meteo.py
aeroguard/
  ...
```

The handler configuration `infrastructure.backend.handlers.forecast.handler` now correctly resolves.

## Verification

### 1. Lambda Direct Invocation Test
```bash
aws lambda invoke --function-name aeroguard-forecast \
  --cli-binary-format raw-in-base64-out \
  --payload '{"queryStringParameters":{"lat":"28.6","lon":"77.2","start":"2024-12-21T00:00:00Z","hours":"24"}}' \
  --profile aeroguard-hack --region ap-south-1 /tmp/forecast-test.json
```

**Result:** ✅ HTTP 200, returned 25 data points with real Open-Meteo data

### 2. Missing Parameters Test
```bash
aws lambda invoke --function-name aeroguard-forecast \
  --cli-binary-format raw-in-base64-out \
  --payload '{"queryStringParameters":{}}' \
  --profile aeroguard-hack --region ap-south-1 /tmp/forecast-test-400.json
```

**Result:** ✅ HTTP 400 with error message: "Missing required parameters: lat, lon, start"

### 3. API Gateway Integration Test
```bash
curl "https://x7w8ly0k2m.execute-api.ap-south-1.amazonaws.com/forecast?lat=28.6&lon=77.2&start=2024-12-21T00:00:00Z&hours=24"
```

**Result:** ✅ HTTP 200, real weather data for Delhi:
- Temperature: 9.7°C to 20.5°C (realistic winter range)
- PM2.5: 75.2 to 213.3 µg/m³ (realistic pollution levels)
- Source: open-meteo
- No synthetic fallback values

### 4. Different Location Test
```bash
curl "https://x7w8ly0k2m.execute-api.ap-south-1.amazonaws.com/forecast?lat=40.7&lon=-74.0&start=2024-12-21T00:00:00Z&hours=12"
```

**Result:** ✅ HTTP 200, different data for NYC:
- Temperature: around 0°C (much colder than Delhi)
- PM2.5: around 12-14 µg/m³ (much cleaner air than Delhi)
- Confirms real API calls, not synthetic data

### 5. Other Lambda Functions
Verified that the fix also resolved import errors for all other Lambda functions:
- ✅ aeroguard-get-plan: now executes (returns 503 due to missing API key config, not import error)
- ✅ aeroguard-parse-room: now executes (returns 503 due to missing API key config, not import error)
- ✅ All 7 Lambda functions updated successfully

## Deployment Summary
- **Date:** 2024-12-20 22:45 IST
- **Stack:** aeroguard-v2-dev
- **Region:** ap-south-1 (Mumbai)
- **Changes:** Updated all 7 Lambda functions + planner container image
- **Deployment Time:** 41.39s
- **Status:** ✅ Success

## Files Modified
1. `infrastructure/cdk-ts/lib/constructs/lambdas.ts`
   - Changed path resolution from `../../..` to `../../../..`
   - Added clarifying comment about path resolution

## Impact
- **Fixed:** All Lambda import errors resolved
- **No Breaking Changes:** Scientific calculations, mobile frontend, and existing working endpoints unchanged
- **Cost Impact:** None (Lambda code size approximately the same, CDK asset includes both `infrastructure/` and `aeroguard/` now)
