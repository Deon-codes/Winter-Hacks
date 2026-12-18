# AeroGuard v2 — AWS Architecture Diagram

```
┌────────────────────────────────────────────────────────────────────────────────┐
│                           AEROGUARD v2 ARCHITECTURE                             │
│                        Stack: aeroguard-v2-dev (ap-south-1)                     │
└────────────────────────────────────────────────────────────────────────────────┘

┌─────────────────────────────────────────────────────────────────────────────────┐
│  MOBILE APP (Expo/React Native)                                                  │
│  ┌────────────────────────────────────────────────────────────────────────────┐ │
│  │  EXPO_PUBLIC_API_URL=https://{api-id}.execute-api.ap-south-1.amazonaws.com │ │
│  │  EXPO_PUBLIC_FORECAST_URL=.../forecast                                      │ │
│  └────────────────────────────────────────────────────────────────────────────┘ │
└──────────────────────────────────┬───────────────────────────────────────────────┘
                                   │ HTTPS
                                   ▼
┌─────────────────────────────────────────────────────────────────────────────────┐
│  API GATEWAY (HTTP API)                                                          │
│  ┌──────────────────────────────────────────────────────────────────────────┐  │
│  │  Routes:                                                                   │  │
│  │    GET  /forecast              → forecast Lambda                          │  │
│  │    POST /rooms                 → put_room Lambda                          │  │
│  │    PUT  /rooms/{id}            → put_room Lambda                          │  │
│  │    GET  /rooms/{id}/plan       → get_plan Lambda                          │  │
│  │    POST /rooms/{id}/feedback   → feedback Lambda                          │  │
│  │    POST /rooms/parse           → parse_room Lambda                        │  │
│  │                                                                             │  │
│  │  ⚠️  MISSING (mobile app needs these):                                    │  │
│  │    POST /plan                  → (not mapped yet)                          │  │
│  │    POST /simulate              → (not mapped yet)                          │  │
│  │    POST /validate              → (not mapped yet)                          │  │
│  └──────────────────────────────────────────────────────────────────────────┘  │
└──────┬───────┬───────┬───────┬───────┬───────────────────────────────────────────┘
       │       │       │       │       │
       ▼       ▼       ▼       ▼       ▼
┌──────────────────────────────────────────────────────────────────────────────────┐
│  LAMBDA FUNCTIONS (Python 3.12 ARM64, 7-day logs)                                │
│                                                                                   │
│  ┌────────────────────────┐  ┌────────────────────────┐  ┌────────────────────┐ │
│  │  forecast              │  │  put_room              │  │  get_plan          │ │
│  │  256 MB, 15s           │  │  256 MB, 10s           │  │  256 MB, 10s       │ │
│  │  ↓                     │  │  ↓                     │  │  ↓                 │ │
│  │  Open-Meteo API        │  │  DynamoDB Rooms        │  │  DynamoDB Rooms    │ │
│  │  (weather forecast)    │  │  (read/write)          │  │  DynamoDB Plans    │ │
│  └────────────────────────┘  └────────────────────────┘  │  (read)            │ │
│                                                           └────────────────────┘ │
│  ┌────────────────────────┐  ┌────────────────────────┐  ┌────────────────────┐ │
│  │  feedback              │  │  parse_room            │  │  refresh_outdoor   │ │
│  │  256 MB, 10s           │  │  256 MB, 10s           │  │  256 MB, 30s       │ │
│  │  ↓                     │  │  (pure function)       │  │  ↓                 │ │
│  │  DynamoDB Rooms (read) │  │  No DB access          │  │  DynamoDB Rooms    │ │
│  │  DynamoDB Events (write│  └────────────────────────┘  │  DynamoDB Outdoor  │ │
│  └────────────────────────┘                              │  Open-Meteo API    │ │
│                                                           └────────────────────┘ │
│  ┌────────────────────────┐                                                     │
│  │  notify                │  ← Triggered by Step Functions                      │
│  │  256 MB, 10s           │                                                     │
│  │  ↓                     │                                                     │
│  │  DynamoDB Rooms (read) │                                                     │
│  │  DynamoDB Events (write│                                                     │
│  │  SES SendEmail ✅ NEW  │                                                     │
│  └────────────────────────┘                                                     │
└──────────────────────────────────────────────────────────────────────────────────┘

┌──────────────────────────────────────────────────────────────────────────────────┐
│  PLANNER LAMBDA (Docker Container)                                                │
│  ┌────────────────────────────────────────────────────────────────────────────┐ │
│  │  aeroguard-planner (Member 1 / Aahana's code)                               │ │
│  │  1024 MB, 60s, Reserved Concurrency: 5 (cost guard)                         │ │
│  │  ↓                                                                           │ │
│  │  DynamoDB Plans (write)                                                      │ │
│  │  ← Invoked by Step Functions                                                │ │
│  └────────────────────────────────────────────────────────────────────────────┘ │
└──────────────────────────────────────────────────────────────────────────────────┘
                                   ▲
                                   │
┌──────────────────────────────────────────────────────────────────────────────────┐
│  STEP FUNCTIONS (STANDARD)                                                        │
│  ┌────────────────────────────────────────────────────────────────────────────┐ │
│  │  aeroguard-planner-notify-workflow                                          │ │
│  │  1. Invoke planner Lambda → generate plan                                   │ │
│  │  2. Wait until notification time                                            │ │
│  │  3. Invoke notify Lambda → send email                                       │ │
│  └────────────────────────────────────────────────────────────────────────────┘ │
└───────────────────────────────────────────▲───────────────────────────────────────┘
                                            │
                                            │ Triggered by
┌──────────────────────────────────────────────────────────────────────────────────┐
│  EVENTBRIDGE SCHEDULER                                                            │
│  ┌────────────────────────────────────────────────────────────────────────────┐ │
│  │  Hourly Rule: cron(0 * * * ? *)                                            │ │
│  │  → Triggers refresh_outdoor Lambda (weather cache refresh)                  │ │
│  │                                                                              │ │
│  │  Per-Room Schedules: (created dynamically)                                  │ │
│  │  → Triggers Step Functions for each room's plan generation time             │ │
│  └────────────────────────────────────────────────────────────────────────────┘ │
└──────────────────────────────────────────────────────────────────────────────────┘

┌──────────────────────────────────────────────────────────────────────────────────┐
│  DYNAMODB TABLES (On-Demand, No PITR)                                            │
│  ┌────────────────┐  ┌────────────────┐  ┌────────────────┐  ┌────────────────┐ │
│  │ aeroguard-rooms│  │ aeroguard-     │  │ aeroguard-plans│  │ aeroguard-     │ │
│  │                │  │ outdoor        │  │                │  │ events         │ │
│  │ PK: owner_id   │  │ PK: grid_cell  │  │ PK: plan_id    │  │ PK: event_id   │ │
│  │ SK: room_id    │  │ SK: timestamp  │  │                │  │ SK: timestamp  │ │
│  │                │  │ TTL: 25h       │  │                │  │                │ │
│  └────────────────┘  └────────────────┘  └────────────────┘  └────────────────┘ │
│  Room profiles       Weather cache        Generated plans     Notifications &    │
│  & configurations    (Open-Meteo)                             feedback           │
└──────────────────────────────────────────────────────────────────────────────────┘

┌──────────────────────────────────────────────────────────────────────────────────┐
│  EXTERNAL INTEGRATIONS                                                            │
│  ┌─────────────────────┐  ┌─────────────────────┐  ┌─────────────────────────┐  │
│  │ Open-Meteo API      │  │ Amazon SES          │  │ Amazon ECR              │  │
│  │ (weather data)      │  │ (email delivery)    │  │ (planner Docker image)  │  │
│  │ - Temperature       │  │ - Sandbox mode      │  │ - Lifecycle: keep 3     │  │
│  │ - PM2.5 (CAMS)      │  │ - Verify sender     │  │                         │  │
│  │ - No API key        │  │ - Verify recipients │  │                         │  │
│  └─────────────────────┘  └─────────────────────┘  └─────────────────────────┘  │
└──────────────────────────────────────────────────────────────────────────────────┘

┌──────────────────────────────────────────────────────────────────────────────────┐
│  IAM ROLES & PERMISSIONS                                                          │
│  ┌────────────────────────────────────────────────────────────────────────────┐ │
│  │ Lambda Execution Roles (8):                                                 │ │
│  │  - AWSLambdaBasicExecutionRole (CloudWatch Logs)                           │ │
│  │  - DynamoDB permissions (scoped to tables + actions)                        │ │
│  │  - notify Lambda: ses:SendEmail, ses:SendRawEmail (wildcard) ✅ NEW        │ │
│  │                                                                              │ │
│  │ Step Functions Execution Role:                                              │ │
│  │  - lambda:InvokeFunction (planner, notify)                                  │ │
│  │                                                                              │ │
│  │ EventBridge Scheduler Execution Role:                                       │ │
│  │  - states:StartExecution (Step Functions)                                   │ │
│  └────────────────────────────────────────────────────────────────────────────┘ │
└──────────────────────────────────────────────────────────────────────────────────┘

┌──────────────────────────────────────────────────────────────────────────────────┐
│  CLOUDWATCH LOGS (7-day retention)                                                │
│  ┌────────────────────────────────────────────────────────────────────────────┐ │
│  │ /aws/lambda/aeroguard-forecast                                              │ │
│  │ /aws/lambda/aeroguard-put-room                                              │ │
│  │ /aws/lambda/aeroguard-get-plan                                              │ │
│  │ /aws/lambda/aeroguard-feedback                                              │ │
│  │ /aws/lambda/aeroguard-parse-room                                            │ │
│  │ /aws/lambda/aeroguard-refresh-outdoor                                       │ │
│  │ /aws/lambda/aeroguard-notify                                                │ │
│  │ /aws/lambda/aeroguard-planner                                               │ │
│  └────────────────────────────────────────────────────────────────────────────┘ │
└──────────────────────────────────────────────────────────────────────────────────┘

┌──────────────────────────────────────────────────────────────────────────────────┐
│  GITHUB ACTIONS CI/CD                                                             │
│  ┌────────────────────────────────────────────────────────────────────────────┐ │
│  │ Workflow: .github/workflows/cdk-deploy.yml                                  │ │
│  │ Trigger: Manual (workflow_dispatch)                                         │ │
│  │ OIDC Role: AeroGuardDeployer (trust: main branch only)                      │ │
│  │                                                                              │ │
│  │ Steps:                                                                       │ │
│  │  1. Checkout code                                                           │ │
│  │  2. Setup Node.js                                                           │ │
│  │  3. Install dependencies                                                     │ │
│  │  4. Compile TypeScript                                                       │ │
│  │  5. Verify bootstrap status                                                  │ │
│  │  6. CDK synth                                                                │ │
│  │  7. CDK diff (always)                                                        │ │
│  │  8. CDK deploy (if action=deploy)                                           │ │
│  └────────────────────────────────────────────────────────────────────────────┘ │
└──────────────────────────────────────────────────────────────────────────────────┘

┌──────────────────────────────────────────────────────────────────────────────────┐
│  COST & SAFETY SUMMARY                                                            │
│  ┌────────────────────────────────────────────────────────────────────────────┐ │
│  │ ✅ All pay-per-use (no always-on resources)                                 │ │
│  │ ✅ Free Tier covers hackathon scale ($0 expected)                           │ │
│  │ ✅ Reserved concurrency: 5 on planner (cost guard)                          │ │
│  │ ✅ Short timeouts: All Lambdas ≤60s                                         │ │
│  │ ✅ 7-day log retention (not 30 days)                                        │ │
│  │ ✅ No PITR, no KMS, no cross-region                                         │ │
│  │ ✅ Credits: $174.03 available until Jan 2027                                │ │
│  └────────────────────────────────────────────────────────────────────────────┘ │
└──────────────────────────────────────────────────────────────────────────────────┘

LEGEND:
  ┌─────┐  AWS Service
  │     │  Configuration details
  └─────┘  
  
  →   Data flow / triggers
  ↓   Writes to / accesses
  ✅  New feature added
  ⚠️  Missing / needs attention
```

## Data Flow Examples

### 1. Mobile App Fetches Weather Forecast
```
Mobile App 
  → GET /forecast?lat=28.61&lon=77.21&start=2024-12-19T00:00:00Z 
  → API Gateway 
  → forecast Lambda 
  → Open-Meteo API 
  → Response: {temperature, PM2.5, timestamps}
```

### 2. User Creates Room Profile
```
Mobile App 
  → POST /rooms {room_data} 
  → API Gateway 
  → put_room Lambda 
  → DynamoDB Rooms table 
  → Response: {room_id, status}
```

### 3. Backend Generates Plan (Async)
```
EventBridge Scheduler (per-room) 
  → Step Functions state machine 
  → planner Lambda (Docker container) 
  → DynamoDB Plans table 
  → (Wait until notification time) 
  → notify Lambda 
  → Amazon SES 
  → Email sent to user
```

### 4. Hourly Weather Cache Refresh
```
EventBridge Schedule (cron: 0 * * * ? *) 
  → refresh_outdoor Lambda 
  → Scan DynamoDB Rooms (get all locations) 
  → Deduplicate by grid cell 
  → Fetch from Open-Meteo API 
  → Write to DynamoDB Outdoor table (TTL: 25h)
```

### 5. Mobile App Fetches Generated Plan
```
Mobile App 
  → GET /rooms/{id}/plan 
  → API Gateway 
  → get_plan Lambda 
  → DynamoDB Rooms + Plans 
  → Response: {plan, actions, metrics, confidence}
```

## Resource Count Summary
- **DynamoDB Tables**: 4
- **Lambda Functions**: 8 (7 Python + 1 Docker)
- **API Gateway Routes**: 6 (1 new: /forecast)
- **IAM Roles**: 10
- **IAM Policies**: 7
- **Step Functions**: 1
- **EventBridge Rules**: 1 (hourly) + N (per-room, dynamic)
- **CloudWatch Log Groups**: 8
- **ECR Repositories**: 1
- **Stack Outputs**: 8

**Total CloudFormation Resources**: 77

## Deployment Status
✅ Code ready  
✅ CDK compiled  
✅ Diff generated  
⏸️ Awaiting bootstrap + approval

See `DEPLOYMENT_STATUS.md` for next steps.
