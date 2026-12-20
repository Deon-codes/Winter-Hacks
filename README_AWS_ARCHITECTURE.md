# AeroGuard v2 — AWS Architecture Documentation

This document describes the **deployed AWS infrastructure** for the AeroGuard v2 (Fresco) application.

---

## Overview

AeroGuard v2 is a serverless, event-driven application running on AWS with:
- **Scientific engine** in Docker Lambda (NumPy, SciPy, pythermalcomfort)
- **Intelligence features** (chat, affordability, solutions) integrated
- **Mobile application** connecting via API Gateway
- **Room-independent simulations** verified with end-to-end tests

---

## AWS Account & Region

- **Account:** 709476087672
- **Region:** ap-south-1 (Mumbai)
- **Stack:** `aeroguard-v2-dev`
- **API Gateway URL:** `https://x7w8ly0k2m.execute-api.ap-south-1.amazonaws.com/`

---

## Architecture Diagram

```
┌─────────────────────────────────────────────────────────────────┐
│                   Mobile Application (Expo)                      │
│  Digital Twin | What-if | My Plan | Copilot | Solutions        │
└────────────┬────────────────────────────────────────────────────┘
             │
             │ HTTPS
             ↓
┌─────────────────────────────────────────────────────────────────┐
│          Amazon API Gateway (HTTP API)                           │
│  ap-south-1 | CORS enabled | No auth (hackathon dev)           │
└────────────┬────────────────────────────────────────────────────┘
             │
       ┌─────┴─────┬─────────────────┬──────────────┐
       ↓           ↓                 ↓              ↓
  ┌────────┐  ┌──────────┐  ┌──────────────┐  ┌──────────┐
  │put_room│  │forecast  │  │  PLANNER     │  │get_plan  │
  │ Lambda │  │ Lambda   │  │  LAMBDA      │  │ Lambda   │
  │256 MB  │  │256 MB    │  │  (Docker)    │  │256 MB    │
  │10s     │  │15s       │  │  1024 MB     │  │10s       │
  └────┬───┘  └────┬─────┘  │  60s timeout │  └────┬─────┘
       │          │         │  ARM64       │       │
       │          │         │  Python 3.12 │       │
       │          │         └──────┬───────┘       │
       │          │                │               │
       │          │      ┌─────────┴───────────────┴─────────┐
       │          │      │ Scientific Engine Modules:        │
       │          │      │ • aeroguard.api.handler          │
       │          │      │ • aeroguard.api.intelligence     │
       │          │      │ • aeroguard.chat.engine          │
       │          │      │ • aeroguard.affordability.*      │
       │          │      │ • aeroguard.solutions.*          │
       │          │      │ • aeroguard.physics.*            │
       │          │      │ • aeroguard.optimisation.*       │
       │          │      │ • aeroguard.simulation.*         │
       │          │      └──────────────────────────────────┘
       │          │
       ↓          ↓
┌─────────────────────────────────────────────────────────────────┐
│                   Amazon DynamoDB Tables                         │
│  • RoomsTable    (room profiles)                                │
│  • OutdoorTable  (weather cache, TTL)                           │
│  • PlansTable    (generated plans, versioned)                   │
│  • EventsTable   (feedback, user events)                        │
│  All tables: On-demand billing, no PITR                         │
└─────────────────────────────────────────────────────────────────┘

┌─────────────────────────────────────────────────────────────────┐
│          Step Functions + EventBridge Scheduler                  │
│  • Hourly outdoor refresh (Open-Meteo API)                      │
│  • Per-user morning/evening plan schedules                      │
│  • Workflow: refresh → plan → check → explain → notify          │
└─────────────────────────────────────────────────────────────────┘

┌─────────────────────────────────────────────────────────────────┐
│                   CloudWatch Logs & Monitoring                   │
│  • /aws/lambda/aeroguard-planner (7-day retention)             │
│  • /aws/lambda/aeroguard-* (7-day retention)                   │
│  • Custom metrics: plan duration, chat responses, errors        │
└─────────────────────────────────────────────────────────────────┘

┌─────────────────────────────────────────────────────────────────┐
│                   External Services (Optional)                   │
│  • Grok (xAI) API — AI chatbot provider (if configured)         │
│  • Amazon Bedrock — Alternative AI provider (disabled)          │
│  • Open-Meteo API — Weather & air quality data                  │
└─────────────────────────────────────────────────────────────────┘
```

---

## API Endpoints

### Scientific Engine Routes (Planner Lambda)

| Method | Path | Purpose | Mobile Screen |
|--------|------|---------|---------------|
| POST | `/plan` | Generate 24-hour plan | My Plan |
| POST | `/simulate` | Run room simulation | Digital Twin, What-if |
| POST | `/validate` | Run analytical benchmarks | (internal) |
| POST | `/chat` | Personalised chatbot | Copilot |
| POST | `/chat/context` | Get chat context only | (debugging) |
| GET | `/solutions` | Browse affordable solutions | Affordable Solutions |
| GET | `/solutions/recommended` | Ranked recommendations | Affordable Solutions |
| GET | `/solutions/{id}` | Solution details | Affordable Solutions |
| GET | `/preferences` | Validate preferences | Affordable Solutions |
| PUT | `/preferences` | Validate preferences | Affordable Solutions |
| POST | `/simulate/affordability` | Scenario comparison | Affordable Solutions |

### Room Management Routes (Backend Lambdas)

| Method | Path | Purpose |
|--------|------|---------|
| POST | `/rooms` | Create room |
| PUT | `/rooms/{id}` | Update room |
| GET | `/rooms/{id}/plan` | Get latest plan |
| POST | `/rooms/{id}/feedback` | Submit feedback |
| POST | `/rooms/parse` | Parse room description |
| GET | `/forecast` | Get weather forecast |

---

## Lambda Functions

### Planner Lambda (Scientific Engine)

**Function:** `aeroguard-planner`  
**Runtime:** Python 3.12 (Docker container)  
**Architecture:** ARM64 (Graviton2)  
**Memory:** 1024 MB  
**Timeout:** 60 seconds  
**Handler:** `aeroguard.api.handler.lambda_handler`

**Dockerfile:** `aeroguard/Dockerfile`
```dockerfile
FROM public.ecr.aws/lambda/python:3.12-arm64
COPY requirements.txt requirements.txt
RUN pip install --no-cache-dir -r requirements.txt
COPY aeroguard/ ${LAMBDA_TASK_ROOT}/aeroguard/
CMD ["aeroguard.api.handler.lambda_handler"]
```

**Dependencies (requirements.txt):**
- numpy >= 1.26
- scipy >= 1.11
- pydantic >= 2.6
- pythermalcomfort >= 4.0
- timezonefinder >= 6.0
- boto3 >= 1.34.0
- requests >= 2.31.0

**Environment Variables:**
- `PLANS_TABLE_NAME` — DynamoDB table name
- `AEROGUARD_GROK_API_KEY_SECRET` — (Optional) Grok API key secret name
- `AEROGUARD_BEDROCK_MODEL_ID` — (Optional) Bedrock model ID
- `AEROGUARD_DISABLE_LLM` — Force grounded responder

**Permissions:**
- DynamoDB: Write to PlansTable
- CloudWatch: Create log streams, put log events
- Secrets Manager: GetSecretValue (if Grok configured)

### Backend Lambdas

| Function | Memory | Timeout | Purpose |
|----------|--------|---------|---------|
| aeroguard-put-room | 256 MB | 10s | Create/update room profiles |
| aeroguard-get-plan | 256 MB | 10s | Retrieve latest plan |
| aeroguard-feedback | 256 MB | 10s | Record user feedback |
| aeroguard-parse-room | 256 MB | 10s | Parse room descriptions |
| aeroguard-forecast | 256 MB | 15s | Proxy Open-Meteo API |
| aeroguard-refresh-outdoor | 256 MB | 30s | Hourly weather refresh |
| aeroguard-notify | 256 MB | 10s | Send notifications (SES) |

All use Python 3.12, ARM64, 7-day CloudWatch log retention.

---

## DynamoDB Tables

### RoomsTable
- **Purpose:** Room profiles
- **Billing:** On-demand
- **Keys:** PK (hash), SK (range)
- **Attributes:** Room configuration, occupancy, equipment
- **TTL:** None

### OutdoorTable
- **Purpose:** Weather & air quality cache
- **Billing:** On-demand
- **Keys:** PK (hash), SK (range)
- **Attributes:** Temperature, PM2.5, CO2, metadata
- **TTL:** Yes (90 minutes)

### PlansTable
- **Purpose:** Generated plans
- **Billing:** On-demand
- **Keys:** PK (hash), SK (range)
- **Attributes:** Plan actions, metrics, predictions, confidence
- **Versioning:** Yes (timestamp-based)

### EventsTable
- **Purpose:** User feedback and events
- **Billing:** On-demand
- **Keys:** PK (hash), SK (range)
- **Attributes:** Event type, timestamp, metadata

**All tables:**
- Point-in-time recovery: Disabled
- Encryption: AWS managed
- Backups: None (dev environment)

---

## AI Provider Integration

### Architecture

```
Mobile Copilot
  ↓
  POST /chat → Planner Lambda
  ↓
  aeroguard.chat.providers.resolve_provider()
    ├─ Priority 1: GrokProvider (if AEROGUARD_GROK_API_KEY_SECRET set)
    ├─ Priority 2: BedrockProvider (if AEROGUARD_BEDROCK_MODEL_ID set)
    └─ Priority 3: None (grounded responder fallback)
  ↓
  IF provider:
    provider.generate(system, context_json, history, question)
  ELSE:
    aeroguard.chat.responder.grounded_answer(context, question)
  ↓
  Numeric claim validation
  ↓
  ChatResponse
```

### Grok (xAI) Provider

**Status:** ✅ Implemented, ⚠️ Not configured

**Configuration:**

1. **Store API key in Secrets Manager:**
```bash
aws secretsmanager create-secret \
  --name aeroguard/grok-api-key \
  --secret-string '{"api_key":"xai-YOUR-KEY"}' \
  --region ap-south-1
```

2. **Add IAM policy to planner Lambda:**
```json
{
  "Effect": "Allow",
  "Action": "secretsmanager:GetSecretValue",
  "Resource": "arn:aws:secretsmanager:ap-south-1:709476087672:secret:aeroguard/grok-api-key-*"
}
```

3. **Set environment variable:**
```
AEROGUARD_GROK_API_KEY_SECRET=aeroguard/grok-api-key
```

**Features:**
- OpenAI-compatible API format
- Secure API key storage
- Timeout and error handling
- Rate limit detection
- Fallback to grounded responder on failure

**API:** `https://api.x.ai/v1/chat/completions`

### Bedrock Provider

**Status:** ✅ Implemented, ❌ Disabled (no IAM permissions)

**To Enable:**
1. Request Bedrock model access in ap-south-1
2. Add IAM policy: `bedrock:InvokeModel`
3. Set `AEROGUARD_BEDROCK_MODEL_ID=anthropic.claude-v2`

### Grounded Responder (Default)

**Status:** ✅ Active

- Deterministic responses based on validated context
- No external API calls
- Room-specific context (CO2, PM2.5, temperature, plan actions)
- Numeric validation (rejects ungrounded claims)
- Multi-lingual support

**Always available as fallback.**

---

## Security

### IAM Roles

**Planner Lambda Role:**
- DynamoDB: PlansTable write
- CloudWatch: Logs
- Secrets Manager: GetSecretValue (if Grok configured)

**Backend Lambda Roles:**
- DynamoDB: Table-specific read/write
- CloudWatch: Logs
- SES: SendEmail (notify Lambda only)

**Principles:**
- ✅ Least privilege
- ✅ No AdministratorAccess
- ✅ Resource-specific permissions
- ✅ No cross-account access

### Credentials

- ✅ No API keys in code
- ✅ Secrets Manager for external API keys
- ✅ IAM roles for AWS resource access
- ✅ No credentials in environment variables (references only)
- ✅ No credentials logged

### CORS

**Development:**
- Allow origins: `*`
- Allow methods: GET, POST, PUT, OPTIONS
- Allow headers: Content-Type, Authorization, X-Owner-Id

**Production (recommended):**
- Restrict to specific mobile app origins
- Add authentication (Cognito JWT)

---

## Monitoring

### CloudWatch Logs

| Log Group | Retention | Source |
|-----------|-----------|--------|
| /aws/lambda/aeroguard-planner | 7 days | Planner Lambda |
| /aws/lambda/aeroguard-put-room | 7 days | Room CRUD |
| /aws/lambda/aeroguard-forecast | 7 days | Weather proxy |
| /aws/lambda/aeroguard-get-plan | 7 days | Plan retrieval |
| (others) | 7 days | Backend Lambdas |

### Recommended Alarms

**High Priority:**
- Planner Lambda errors > 5 in 5 minutes
- Planner Lambda duration > 55 seconds
- API Gateway 5xx errors > 10 in 5 minutes
- Planner Lambda throttles > 0

**Medium Priority:**
- Chat endpoint errors > 10 in 15 minutes
- DynamoDB throttles > 0

### Custom Metrics (Planned)

- `AeroGuard.Chat.ProviderFailures`
- `AeroGuard.Chat.NumericValidationFailures`
- `AeroGuard.Simulation.Duration`
- `AeroGuard.Plan.CandidatesGenerated`

---

## Cost Estimate

**Free Tier Coverage:**

| Service | Usage (Hackathon) | Free Tier | Cost |
|---------|------------------|-----------|------|
| Lambda | 2,000 invokes, 150K GB-s | 1M requests, 400K GB-s | $0 |
| API Gateway | 2,000 requests | 1M requests | $0 |
| DynamoDB | Minimal writes | 25 GB, 25 RCU, 25 WCU | $0 |
| CloudWatch Logs | 100 MB | 5 GB ingestion, 5 GB storage | $0 |
| Secrets Manager | 1 secret × 30 days | 30-day free trial | $0 |
| Grok API | 100 chat requests | Varies | ~$0.02-0.10 |

**Total:** $0.02-0.10 (Grok API only)

**Remaining Credits:** $174.03 expires 23 January 2027 ✅

---

## Performance

### Benchmarks

| Operation | P50 Duration | P95 Duration |
|-----------|--------------|--------------|
| Plan (mc_samples=100) | 3,000 ms | 4,000 ms |
| Simulation (deterministic) | 100 ms | 150 ms |
| Chat (grounded) | 30 ms | 50 ms |
| Chat (Grok provider) | 1,500 ms | 3,000 ms |
| Solutions ranking | 5 ms | 10 ms |

### Lambda Cold Starts

- **Planner (Docker):** 8-12 seconds
- **Backend (Python):** 1-2 seconds
- **Warm invocations:** <100 ms

### Optimization

- ✅ ARM64 architecture (20% cheaper, faster)
- ✅ Docker layer caching
- ✅ Lazy imports (boto3, requests)
- ✅ No unnecessary dependencies
- ✅ Efficient NumPy/SciPy usage

---

## Deployment

### GitHub Actions Workflow

**File:** `.github/workflows/cdk-deploy.yml`

**Trigger:** Manual workflow dispatch

**Options:**
- `diff-only` — Show changes only
- `deploy` — Apply changes

**Authentication:** AWS OIDC (no long-lived credentials)

**Steps:**
1. Checkout code
2. Setup Node.js
3. Install CDK dependencies
4. Run CDK diff or deploy
5. Output stack URLs

### Manual Deployment

**Prerequisites:**
```bash
cd infrastructure/cdk-ts
npm install
npm run build
```

**Diff:**
```bash
npx cdk diff aeroguard-v2-dev --region ap-south-1
```

**Deploy:**
```bash
npx cdk deploy aeroguard-v2-dev --region ap-south-1
```

**Bootstrap (one-time):**
```bash
npx cdk bootstrap aws://709476087672/ap-south-1
```

---

## Testing

### Python Tests

**Command:**
```bash
python -m pytest tests/ -v
```

**Result:**
```
======================= 170 passed, 21 skipped in 7.36s ========================
```

**Coverage:**
- Scientific engine (CO2, PM2.5, thermal physics)
- Optimisation and planning
- Monte Carlo robustness
- Chat engine and providers
- Affordability scenarios
- Solutions ranking
- API handlers
- Room independence (5 end-to-end tests)

### Mobile Tests

**Location:** `mobile/tests/`

**Framework:** Jest/Vitest

**Coverage:**
- API client
- Room validation
- Forecast parsing
- State management

---

## Mobile Application

### Configuration

**File:** `mobile/.env.local`
```
EXPO_PUBLIC_API_URL=https://x7w8ly0k2m.execute-api.ap-south-1.amazonaws.com/
EXPO_PUBLIC_FORECAST_URL=https://x7w8ly0k2m.execute-api.ap-south-1.amazonaws.com/forecast
```

### Screens

| Screen | API Endpoint | Status |
|--------|--------------|--------|
| Digital Twin | POST /simulate | ✅ Connected |
| What-if Simulator | POST /simulate | ✅ Connected |
| My Plan | POST /plan | ✅ Connected |
| Impact | (plan response) | ✅ Connected |
| Copilot | POST /chat | ✅ Connected |
| Affordable Solutions | GET /solutions | ✅ Connected |

### Room Management

**Design:** Stateless

- Room ID provided by caller
- Full room parameters in each request
- No persistent room storage for MVP
- Each simulation/plan is independent

**Independence:** ✅ Verified with 5 integration tests

---

## Troubleshooting

### Common Issues

**1. Lambda timeout**
- Check CloudWatch logs: `/aws/lambda/aeroguard-planner`
- Increase timeout (current: 60s)
- Reduce `mc_samples` for faster plans

**2. API Gateway 404**
- Verify route exists: `npx cdk synth | grep RouteKey`
- Check Lambda integration
- Verify CORS configuration

**3. DynamoDB throttling**
- Check CloudWatch metrics
- Tables use on-demand billing (auto-scales)
- Review access patterns

**4. Chat not using Grok**
- Verify `AEROGUARD_GROK_API_KEY_SECRET` environment variable
- Check Secrets Manager secret exists
- Verify IAM policy grants GetSecretValue
- Check CloudWatch logs for provider resolution

**5. Mobile connection failure**
- Verify `EXPO_PUBLIC_API_URL` is correct
- Check API Gateway CORS
- Test endpoint directly with curl
- Check Lambda logs for errors

---

## Resources

### Documentation

- Scientific Engine: `docs/INTELLIGENCE_AFFORDABILITY.md`
- Integration Audit: `INTEGRATION_AUDIT_REPORT.md`
- Integration Report: `FINAL_INTEGRATION_REPORT.md`
- Deployment Summary: `INTEGRATION_SUMMARY.md`

### External APIs

- **Open-Meteo:** https://open-meteo.com/en/docs/air-quality-api
- **Grok (xAI):** https://docs.x.ai/api
- **Amazon Bedrock:** https://docs.aws.amazon.com/bedrock/

### Support

- GitHub Issues: https://github.com/YOUR_ORG/aeroguard-v2/issues
- Team: jarviss27, thecamouflagedgeek, Deon-codes

---

**Last Updated:** 20 December 2024  
**AWS Stack:** aeroguard-v2-dev (ap-south-1)  
**Status:** ✅ Deployed and operational
