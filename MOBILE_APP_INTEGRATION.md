# Mobile App Integration Guide — Local Dev → AWS Deployment

**Current Setup**: Local development server on `http://192.168.11.7:8765`  
**After Deployment**: AWS API Gateway in ap-south-1

---

## Current Mobile App Configuration

### Environment Variables (mobile/.env)
```bash
EXPO_PUBLIC_API_URL=http://192.168.11.7:8765
EXPO_PUBLIC_FORECAST_URL=http://192.168.11.7:8765/forecast
```

### Code Usage (mobile/model.ts)
```typescript
// Base API URL (removes trailing slash)
export const base = process.env.EXPO_PUBLIC_API_URL?.trim().replace(/\/+$/, "");

// Forecast provider URL
export const provider = process.env.EXPO_PUBLIC_FORECAST_URL?.trim();

// Weather forecast fetch
export async function weather(d: Draft, t: number, demo: boolean, signal?: AbortSignal): Promise<Weather> {
  if (demo) {
    return { /* synthetic demo data */ };
  }
  
  if (!provider) {
    throw Error("Set EXPO_PUBLIC_FORECAST_URL or select demo weather.");
  }
  
  const url = provider 
    + (provider.includes("?") ? "&" : "?") 
    + "lat=" + Number(d.lat) 
    + "&lon=" + Number(d.lon) 
    + "&start=" + encodeURIComponent(start) 
    + "&hours=24";
    
  const data = await json(url, undefined, signal);
  return checkWeather(data?.forecast ?? data, t, false);
}

// API calls (plan, simulate, validate)
export async function post<K extends keyof Routes>(
  path: K,
  body: Routes[K][0],
  signal?: AbortSignal,
): Promise<Routes[K][1]> {
  if (!base) throw Error("Set EXPO_PUBLIC_API_URL and restart Expo.");
  const data = await json(base + "/" + path, body, signal);
  // ... validation ...
  return data;
}
```

---

## Local Development Server (mobile/dev_api.py)

### Endpoints Served
1. **GET /forecast** → `forecast(query)` function → Open-Meteo API
2. **POST /plan** → `lambda_handler(event)` → aeroguard.api.handler
3. **POST /simulate** → `lambda_handler(event)` → aeroguard.api.handler
4. **POST /validate** → `lambda_handler(event)` → aeroguard.api.handler

### Implementation
```python
class Handler(BaseHTTPRequestHandler):
    def do_GET(self):
        # Only /forecast is GET
        if url.path != "/forecast":
            return self.send_error(404)
        body, status = forecast(url.query), 200
        # ... return JSON ...
    
    def do_POST(self):
        # /plan, /simulate, /validate
        if self.path not in ("/plan", "/simulate", "/validate"):
            return self.send_error(404)
        response = lambda_handler({
            "httpMethod": "POST",
            "path": self.path,
            "body": self.rfile.read(size).decode("utf-8"),
        })
        # ... return JSON ...
```

---

## AWS Deployment Mapping

### After Deployment
```bash
# API Gateway URL (from stack outputs)
EXPO_PUBLIC_API_URL=https://{api-id}.execute-api.ap-south-1.amazonaws.com
EXPO_PUBLIC_FORECAST_URL=https://{api-id}.execute-api.ap-south-1.amazonaws.com/forecast
```

### Endpoint Mapping

| Local Dev | AWS Deployment | Lambda | Purpose |
|-----------|---------------|--------|---------|
| `GET /forecast` | `GET /forecast` | aeroguard-forecast | Weather data from Open-Meteo |
| `POST /plan` | ⚠️ **NOT MAPPED YET** | (needs route) | Generate air quality plan |
| `POST /simulate` | ⚠️ **NOT MAPPED YET** | (needs route) | Simulate action impact |
| `POST /validate` | ⚠️ **NOT MAPPED YET** | (needs route) | Validate analytical benchmarks |
| `POST /rooms` | `POST /rooms` | aeroguard-put-room | Create room profile |
| `PUT /rooms/{id}` | `PUT /rooms/{id}` | aeroguard-put-room | Update room profile |
| `GET /rooms/{id}/plan` | `GET /rooms/{id}/plan` | aeroguard-get-plan | Fetch stored plan |
| `POST /rooms/{id}/feedback` | `POST /rooms/{id}/feedback` | aeroguard-feedback | Submit feedback |
| `POST /rooms/parse` | `POST /rooms/parse` | aeroguard-parse-room | Parse room description |

---

## ⚠️ MISSING ROUTES — Action Required

The mobile app calls `/plan`, `/simulate`, and `/validate` endpoints, but these are **not yet mapped** in the AWS API Gateway configuration.

### Option 1: Direct Planner Invocation (Current Design)
The current CDK design assumes the planner is invoked via Step Functions, not directly from API Gateway. 

**Implication**: The mobile app cannot directly call `/plan`. Instead, it should:
1. Call `POST /rooms` to create/update a room
2. The backend triggers Step Functions asynchronously
3. Poll `GET /rooms/{id}/plan` to fetch the generated plan

### Option 2: Add Direct API Routes (Recommended for Mobile App)
Add three new routes to API Gateway:

#### ✅ POST /plan
- **Handler**: Create new Lambda `aeroguard-plan-api` 
- **Flow**: API Gateway → plan-api Lambda → invoke planner Lambda synchronously → return plan
- **Timeout**: 90 seconds (planner takes 30-45s)

#### ✅ POST /simulate
- **Handler**: Create new Lambda `aeroguard-simulate-api`
- **Flow**: API Gateway → simulate-api Lambda → invoke planner Lambda with custom actions → return metrics

#### ✅ POST /validate
- **Handler**: Create new Lambda `aeroguard-validate-api`
- **Flow**: API Gateway → validate-api Lambda → run analytical benchmarks → return results

---

## Recommended Changes to CDK

### Add Missing API Handlers

#### 1. Create `infrastructure/backend/handlers/plan_api.py`
```python
"""
Direct API endpoint for plan generation.
Synchronously invokes the planner Lambda and returns the result.
"""
import json
import boto3
import os

lambda_client = boto3.client('lambda')
PLANNER_FUNCTION_NAME = os.environ['PLANNER_FUNCTION_NAME']

def handler(event, context):
    body = json.loads(event['body'])
    
    # Invoke planner Lambda synchronously
    response = lambda_client.invoke(
        FunctionName=PLANNER_FUNCTION_NAME,
        InvocationType='RequestResponse',
        Payload=json.dumps({
            'httpMethod': 'POST',
            'path': '/plan',
            'body': json.dumps(body)
        })
    )
    
    result = json.loads(response['Payload'].read())
    
    return {
        'statusCode': result.get('statusCode', 200),
        'headers': {'Content-Type': 'application/json'},
        'body': result['body']
    }
```

#### 2. Add Lambda Functions to `lambdas.ts`
```typescript
// --- plan_api (API handler: 256 MB, 90s) ---
this.planApiFunction = new lambda.Function(this, 'PlanApiFunction', {
  functionName: 'aeroguard-plan-api',
  runtime: lambda.Runtime.PYTHON_3_12,
  architecture: lambda.Architecture.ARM_64,
  memorySize: 256,
  timeout: cdk.Duration.seconds(90), // Planner takes 30-45s
  code: lambdaCode,
  handler: 'infrastructure.backend.handlers.plan_api.handler',
  description: 'AeroGuard v2 — POST /plan (synchronous planner invocation)',
  environment: commonEnv,
  logRetention: logs.RetentionDays.ONE_WEEK,
});

// Grant permission to invoke planner
props.plannerFunction.grantInvoke(this.planApiFunction);
```

#### 3. Add Routes to `api.ts`
```typescript
// POST /plan
this.httpApi.addRoutes({
  path: '/plan',
  methods: [apigwv2.HttpMethod.POST],
  integration: new apigwv2_integrations.HttpLambdaIntegration(
    'PlanApiIntegration',
    props.planApiFunction,
  ),
});
```

---

## Migration Steps

### Step 1: Update Environment Variables
After deployment, copy the API Gateway URL from stack outputs:

```bash
# Get API URL
aws cloudformation describe-stacks \
  --stack-name aeroguard-v2-dev \
  --region ap-south-1 \
  --profile aeroguard-hack \
  --query 'Stacks[0].Outputs[?OutputKey==`ApiUrl`].OutputValue' \
  --output text
```

Update `mobile/.env`:
```bash
# Replace with actual API Gateway URL
EXPO_PUBLIC_API_URL=https://abc123xyz.execute-api.ap-south-1.amazonaws.com
EXPO_PUBLIC_FORECAST_URL=https://abc123xyz.execute-api.ap-south-1.amazonaws.com/forecast
```

### Step 2: Restart Expo Dev Server
```bash
cd mobile
npm start
# or
npx expo start
```

### Step 3: Test Endpoints

#### Test /forecast
```bash
curl "https://abc123xyz.execute-api.ap-south-1.amazonaws.com/forecast?lat=28.61&lon=77.21&start=2024-12-19T00:00:00Z&hours=24"
```

Expected response:
```json
{
  "start": "2024-12-19T00:00:00Z",
  "interval_minutes": 60,
  "outdoor_temp_c": [15.2, 15.8, 16.4, ...],
  "outdoor_pm25_ugm3": [24.5, 25.1, 23.8, ...],
  "metadata": {
    "source": "open-meteo",
    "generated_at": "2024-12-19T12:34:56.789Z"
  }
}
```

#### Test /rooms/parse
```bash
curl -X POST https://abc123xyz.execute-api.ap-south-1.amazonaws.com/rooms/parse \
  -H "Content-Type: application/json" \
  -d '{"description":"My bedroom is 4 meters by 3 meters with a window"}'
```

Expected response:
```json
{
  "room_name": "bedroom",
  "dimensions": {"length": 4, "width": 3},
  "has_window": true
}
```

#### Test /plan (if added)
```bash
curl -X POST https://abc123xyz.execute-api.ap-south-1.amazonaws.com/plan \
  -H "Content-Type": application/json" \
  -d @- <<EOF
{
  "room": {
    "id": "test-room",
    "volume_m3": 32.4,
    "occupants": 2,
    "location": {"lat": 28.61, "lon": 77.21},
    "heater": {"type": "Electric", "power_w": 1500, "setpoint_c": 21},
    "window": {"type": "Casement", "area_m2": 1.5},
    "purifier": {"cadr_m3h": 240},
    "wake_time": "07:00",
    "comfort_floor_c": 18,
    "tariff_per_kwh": 8
  },
  "reference_time": "2024-12-19T00:00:00Z",
  "timestep_minutes": 15,
  "recommendation": "balanced",
  "forecast": {
    "timestamps": ["2024-12-19T00:00:00Z", ...],
    "outdoor_temp_c": [15.2, 15.8, ...],
    "outdoor_pm25_ugm3": [24.5, 25.1, ...],
    "metadata": {"source": "open-meteo"}
  }
}
EOF
```

---

## Code Changes Required

### Mobile App: None ✅
The mobile app code (`mobile/model.ts`) already correctly uses `EXPO_PUBLIC_API_URL` and `EXPO_PUBLIC_FORECAST_URL`. No code changes are needed — only update the `.env` file.

### Backend: Add Missing Routes
If the mobile app needs `/plan`, `/simulate`, `/validate` endpoints:
1. Create handler Lambdas (plan_api.py, simulate_api.py, validate_api.py)
2. Add functions to `lambdas.ts`
3. Add routes to `api.ts`
4. Re-deploy with `cdk deploy`

---

## Testing Checklist

After deployment, verify:

- [ ] API Gateway URL is accessible
- [ ] `/forecast` returns valid weather data
- [ ] `/rooms/parse` extracts room parameters
- [ ] `/rooms` POST creates a new room
- [ ] `/rooms/{id}/plan` returns a stored plan (after planner runs)
- [ ] Mobile app can fetch forecasts in non-demo mode
- [ ] Mobile app can submit room profiles
- [ ] ⚠️ Mobile app `/plan` calls fail (route not mapped yet)

---

## Summary

### ✅ Working Now
- `/forecast` — Weather data from Open-Meteo
- `/rooms` CRUD operations
- `/rooms/parse` — Room parameter extraction

### ⚠️ Needs Additional Routes
- `/plan` — Direct plan generation
- `/simulate` — Action simulation
- `/validate` — Analytical benchmarks

### 📝 Mobile App Changes
**None required** — just update `.env` file after deployment

---

## Next Steps

1. **Decision**: Does the mobile app need direct `/plan` access, or can it use the async workflow (`POST /rooms` → poll `GET /rooms/{id}/plan`)?
2. **If direct access needed**: Add plan_api, simulate_api, validate_api handlers to CDK
3. **Deploy**: Run `cdk deploy` after bootstrap
4. **Update mobile/.env**: Replace URLs with API Gateway URL
5. **Test**: Verify all endpoints work as expected
