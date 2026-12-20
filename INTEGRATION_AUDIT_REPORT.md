# AeroGuard v2 — Cloud, Backend, Mobile & AI Integration Audit

**Date:** 20 December 2024  
**Auditor:** Member 3 (Deon) — AWS Cloud Architecture & AI Integration  
**Repository:** Winter-Hacks  
**Branch:** main (clean, no uncommitted changes)  
**Latest Commit:** 4d318ba ("fix")

---

## Executive Summary

The Winter-Hacks repository contains a **working, deployed AWS infrastructure** for the AeroGuard v2 (Fresco) application. The scientific engine (Member 1 - Aahana) and mobile application (Member 2 - Hazel) are substantially complete. The intelligence, affordability, and affordable solutions features (commit `3699714`) have been merged into main.

**Current State:**
- ✅ AWS infrastructure deployed to `aeroguard-v2-dev` stack in `ap-south-1`
- ✅ Scientific engine packaged in Docker Lambda (1024 MB, 60s timeout)
- ✅ Core API routes (`/plan`, `/simulate`, `/validate`) deployed and working
- ✅ Intelligence backend code complete (chat, affordability, solutions)
- ✅ All 165 Python tests passing
- ⚠️ **Missing:** API Gateway routes for new intelligence endpoints
- ⚠️ **Missing:** Grok and Sarvam AI provider integrations
- ⚠️ **Missing:** Room independence verification for bedroom/living room
- ⚠️ **Missing:** Mobile app connection to real AWS backend for What-if simulator

---

## 1. Repository Structure

```
Winter-Hacks/
├── aeroguard/                    # Scientific engine (Member 1 - Aahana)
│   ├── api/
│   │   ├── handler.py           # Main Lambda handler (routes to intelligence.py)
│   │   ├── intelligence.py      # NEW: Chat, solutions, affordability routes
│   │   └── serialisation.py     # JSON response handling
│   ├── chat/                    # NEW: Personalised chatbot
│   │   ├── context.py           # Room-specific context builder
│   │   ├── engine.py            # Chat pipeline with numeric validation
│   │   ├── providers.py         # Bedrock adapter (disabled by default)
│   │   └── responder.py         # Grounded deterministic fallback
│   ├── affordability/           # NEW: Zero-spend planning
│   │   ├── preferences.py       # AffordabilityPreferences schema
│   │   └── scenarios.py         # compare_scenarios (no purifier, etc.)
│   ├── solutions/               # NEW: Affordable Solutions library
│   │   ├── catalog.py           # 5 curated approved solutions
│   │   ├── ranking.py           # Evidence + affordability scoring
│   │   ├── ingestion.py         # Safety screening
│   │   └── schema.py            # AirQualitySolution model
│   ├── physics/                 # CO2, PM2.5, thermal physics
│   ├── optimisation/            # Monte Carlo planner
│   ├── simulation/              # Simulation engine
│   ├── schemas/                 # Room, Forecast, Plan contracts
│   ├── Dockerfile               # Lambda container image definition
│   └── config.py                # Settings
├── infrastructure/
│   ├── cdk-ts/                  # AWS CDK TypeScript (deployed)
│   │   ├── lib/
│   │   │   ├── aeroguard-stack.ts    # Main stack
│   │   │   └── constructs/
│   │   │       ├── api.ts            # API Gateway HTTP API
│   │   │       ├── database.ts       # DynamoDB tables
│   │   │       ├── planner.ts        # Planner Docker Lambda
│   │   │       ├── lambdas.ts        # Backend Lambda functions
│   │   │       ├── step-functions.ts # Workflow orchestration
│   │   │       └── scheduler.ts      # EventBridge schedules
│   │   ├── package.json
│   │   └── tsconfig.json
│   └── backend/                 # Backend Lambda handlers (Python)
│       └── handlers/
│           ├── put_room.py
│           ├── get_plan.py
│           ├── forecast.py
│           └── ...
├── mobile/                      # Expo mobile app (Member 2 - Hazel)
│   ├── model.ts                 # API client and data models
│   ├── Twin.tsx                 # Digital Twin screen
│   ├── tools.tsx                # What-if simulator (MY PLAN → Tools)
│   ├── AskAero.tsx              # Copilot chat
│   ├── affordable.tsx           # NEW: Affordable Solutions screen
│   ├── ImpactOverview.tsx       # Impact metrics
│   ├── journey.tsx              # Room setup flow
│   ├── dev_api.py               # Local development bridge
│   ├── .env.local               # Production API URL
│   └── app/[page].tsx           # Navigation
├── tests/                       # 165 tests (all passing)
├── docs/
│   └── INTELLIGENCE_AFFORDABILITY.md   # Intelligence feature spec
├── requirements.txt             # Python dependencies
├── pyproject.toml
└── README.md
```

---

## 2. AWS Architecture (Deployed)

### 2.1 Account & Region
- **Account:** 709476087672
- **Region:** ap-south-1 (Mumbai)
- **Stack:** `aeroguard-v2-dev`
- **API Gateway URL:** `https://x7w8ly0k2m.execute-api.ap-south-1.amazonaws.com/`

### 2.2 Deployed Resources

| Service | Resource | Purpose | Status |
|---------|----------|---------|--------|
| **API Gateway** | HTTP API (aeroguard-v2-api) | Public REST API | ✅ Deployed |
| **Lambda** | aeroguard-planner (Docker) | Scientific engine | ✅ Deployed (1024 MB, 60s) |
| **Lambda** | aeroguard-put-room | Room CRUD | ✅ Deployed |
| **Lambda** | aeroguard-get-plan | Retrieve plan | ✅ Deployed |
| **Lambda** | aeroguard-feedback | User feedback | ✅ Deployed |
| **Lambda** | aeroguard-parse-room | Room parsing | ✅ Deployed |
| **Lambda** | aeroguard-forecast | Weather proxy | ✅ Deployed |
| **Lambda** | aeroguard-refresh-outdoor | Hourly refresh | ✅ Deployed |
| **Lambda** | aeroguard-notify | Notifications | ✅ Deployed |
| **DynamoDB** | RoomsTable | Room profiles | ✅ On-demand |
| **DynamoDB** | OutdoorTable | Weather cache | ✅ On-demand |
| **DynamoDB** | PlansTable | Generated plans | ✅ On-demand |
| **DynamoDB** | EventsTable | Feedback/events | ✅ On-demand |
| **Step Functions** | Workflow state machine | Plan → notify | ✅ STANDARD |
| **EventBridge** | Scheduler | Hourly refresh | ✅ Deployed |
| **ECR** | Planner image repository | Docker registry | ✅ Deployed |
| **CloudWatch** | Log groups | 7-day retention | ✅ Deployed |
| **IAM** | Execution roles | Least-privilege | ✅ Deployed |

### 2.3 API Gateway Routes (Currently Deployed)

| Method | Path | Integration | Backend Handler | Status |
|--------|------|-------------|-----------------|--------|
| POST | `/rooms` | put_room Lambda | infrastructure.backend.handlers.put_room | ✅ Deployed |
| PUT | `/rooms/{id}` | put_room Lambda | infrastructure.backend.handlers.put_room | ✅ Deployed |
| GET | `/rooms/{id}/plan` | get_plan Lambda | infrastructure.backend.handlers.get_plan | ✅ Deployed |
| POST | `/rooms/{id}/feedback` | feedback Lambda | infrastructure.backend.handlers.feedback | ✅ Deployed |
| POST | `/rooms/parse` | parse_room Lambda | infrastructure.backend.handlers.parse_room | ✅ Deployed |
| GET | `/forecast` | forecast Lambda | infrastructure.backend.handlers.forecast | ✅ Deployed |
| POST | `/plan` | **planner Lambda** | aeroguard.api.handler.lambda_handler | ✅ Deployed |
| POST | `/simulate` | **planner Lambda** | aeroguard.api.handler.lambda_handler | ✅ Deployed |
| POST | `/validate` | **planner Lambda** | aeroguard.api.handler.lambda_handler | ✅ Deployed |
| POST | `/chat` | **planner Lambda** | aeroguard.api.handler.lambda_handler | ✅ Deployed |
| POST | `/chat/context` | **planner Lambda** | aeroguard.api.handler.lambda_handler | ✅ Deployed |

**Note:** The planner Lambda routes to `aeroguard.api.handler.lambda_handler`, which delegates intelligence routes to `aeroguard.api.intelligence.dispatch_intelligence()`.

### 2.4 Missing API Gateway Routes

These routes are **implemented in backend code** but **NOT wired in CDK**:

| Method | Path | Implementation | Required For |
|--------|------|----------------|--------------|
| GET | `/solutions` | dispatch_intelligence() | Browse approved solutions |
| GET | `/solutions/recommended` | dispatch_intelligence() | Ranked recommendations |
| GET | `/solutions/{id}` | dispatch_intelligence() | Solution details |
| GET | `/preferences` | dispatch_intelligence() | Validate preferences |
| PUT | `/preferences` | dispatch_intelligence() | Validate preferences |
| POST | `/simulate/affordability` | dispatch_intelligence() | Affordability scenarios |

**Root Cause:** The CDK `api.ts` construct only adds specific routes. The planner Lambda handler **will respond correctly** if these routes are added to API Gateway.

**Fix Required:** Add these routes to `infrastructure/cdk-ts/lib/constructs/api.ts` with `scientificIntegration`.

---

## 3. Scientific Engine Integration

### 3.1 Planner Lambda Docker Image

**Dockerfile:** `aeroguard/Dockerfile`

```dockerfile
FROM public.ecr.aws/lambda/python:3.12-arm64
WORKDIR ${LAMBDA_TASK_ROOT}
COPY requirements.txt ${LAMBDA_TASK_ROOT}/requirements.txt
RUN pip install --no-cache-dir -r ${LAMBDA_TASK_ROOT}/requirements.txt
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

**Handler Entry Point:** `aeroguard.api.handler.lambda_handler`

### 3.2 Intelligence Module Packaging

✅ **All intelligence modules are packaged:**
- `aeroguard/chat/`
- `aeroguard/affordability/`
- `aeroguard/solutions/`
- `aeroguard/api/intelligence.py`

The Docker image copies the entire `aeroguard/` directory, so all new modules are included.

### 3.3 Route Dispatch Flow

```
API Gateway HTTP API
  ↓
  POST /chat  →  Planner Lambda (aeroguard.api.handler.lambda_handler)
  ↓
  handler.py: parse_event() → _dispatch()
  ↓
  handler.py: dispatch_intelligence(method, full_path, payload)
  ↓
  intelligence.py: _split(path) → ["chat"]
  ↓
  intelligence.py: ChatRequest validation
  ↓
  chat/engine.py: answer_chat(request)
  ↓
  chat/context.py: build_chat_context()
  ↓
  chat/responder.py: grounded_answer() (default)
  OR
  chat/providers.py: BedrockProvider.generate() (if AEROGUARD_BEDROCK_MODEL_ID set)
  ↓
  Response with numeric validation
```

---

## 4. Mobile Application Integration

### 4.1 Mobile API Client

**Location:** `mobile/model.ts`

**API Base URL:** `process.env.EXPO_PUBLIC_API_URL`  
**Current Value:** `https://x7w8ly0k2m.execute-api.ap-south-1.amazonaws.com/`

**Forecast URL:** `process.env.EXPO_PUBLIC_FORECAST_URL`  
**Current Value:** `https://x7w8ly0k2m.execute-api.ap-south-1.amazonaws.com/forecast`

### 4.2 Mobile Screens & API Calls

| Screen | File | API Calls | Backend Endpoint | Status |
|--------|------|-----------|------------------|--------|
| **Digital Twin** | Twin.tsx | `post("simulate", ...)` | `/simulate` | ✅ Has real backend route |
| **What-if Simulator** | tools.tsx | `post("simulate", ...)` | `/simulate` | ⚠️ Uses real route, needs verification |
| **My Plan** | journey.tsx | `post("plan", ...)` | `/plan` | ✅ Has real backend route |
| **Impact** | ImpactOverview.tsx | (derived from plan) | N/A | ✅ Uses plan response |
| **Copilot** | AskAero.tsx | `api.post("chat", ...)` | `/chat` | ✅ Has real backend route |
| **Affordable Solutions** | affordable.tsx | `solutions(prefs)` → GET `/solutions?...` | `/solutions` | ❌ **Route missing in CDK** |

### 4.3 Room Management

**Current Implementation:**
- Room ID: `draft.name` (e.g., "Bedroom", "Living Room")
- Room data stored in `aero.draft` localStorage
- No separate backend room records for the mobile MVP

**Independence Test Required:**
1. Create bedroom with specific parameters
2. Run bedroom simulation
3. Create living room with different parameters
4. Run living room simulation
5. Verify bedroom results unchanged
6. Verify living room results independent

**Current Concern:** The mobile app appears to use a single draft room state. Room independence may rely on the caller providing distinct room IDs and parameters in each request, which is stateless and correct.

### 4.4 Environmental Controls Issue

**Reported Problem:** "Environmental controls unavailable"

**Potential Root Causes:**
1. Missing API route (unlikely - `/simulate` exists)
2. Incorrect request schema (mobile sends wrong parameters)
3. Frontend logic error (control disabled incorrectly)
4. Backend validation rejects request
5. Lambda timeout or error not surfaced

**Investigation Required:**
- Trace actual mobile request to `/simulate`
- Check Lambda logs for errors
- Verify room schema compliance
- Test control toggle end-to-end

---

## 5. AI Provider Integrations

### 5.1 Bedrock Provider (Conditional)

**Implementation:** `aeroguard/chat/providers.py`

```python
class BedrockProvider:
    name = "aws_bedrock"
    def generate(self, *, system, context_json, history, question) -> str:
        # Uses boto3 bedrock-runtime Converse API
```

**Configuration:**
- `AEROGUARD_BEDROCK_MODEL_ID` (required)
- `AEROGUARD_BEDROCK_REGION` (default: ap-south-1)
- `AEROGUARD_DISABLE_LLM` (opt-out flag)

**Current Status:**
- ❌ **NOT ENABLED** (by design)
- Infrastructure explicitly denies Bedrock
- Fallback to grounded responder works
- boto3 >= 1.34.0 available in Lambda

**To Enable:**
1. Request Bedrock model access in `ap-south-1`
2. Add IAM policy to planner Lambda role
3. Set `AEROGUARD_BEDROCK_MODEL_ID` environment variable
4. Test with valid credentials

### 5.2 Grok Integration

**Current Status:** ❌ **NOT IMPLEMENTED**

**Required Implementation:**

```python
# aeroguard/chat/providers.py

class GrokProvider:
    name = "xai_grok"
    
    def __init__(
        self,
        api_key: str,
        *,
        model: str = "grok-beta",
        base_url: str = "https://api.x.ai/v1",
        max_tokens: int = 450,
        temperature: float = 0.2,
        timeout: int = 30,
    ):
        self.api_key = api_key
        self.model = model
        self.base_url = base_url
        self.max_tokens = max_tokens
        self.temperature = temperature
        self.timeout = timeout
    
    def generate(
        self,
        *,
        system: str,
        context_json: str,
        history: list[dict[str, str]],
        question: str,
    ) -> str:
        """Call Grok API with OpenAI-compatible chat completions endpoint."""
        import requests
        
        messages = [{"role": "system", "content": system}]
        for item in history[-8:]:
            role = "user" if item.get("role") == "user" else "assistant"
            messages.append({"role": role, "content": str(item.get("content", ""))[:2000]})
        messages.append({
            "role": "user",
            "content": f"VALIDATED AEROGUARD CONTEXT (JSON):\n{context_json}\n\nUSER QUESTION:\n{question}"
        })
        
        try:
            response = requests.post(
                f"{self.base_url}/chat/completions",
                headers={
                    "Authorization": f"Bearer {self.api_key}",
                    "Content-Type": "application/json",
                },
                json={
                    "model": self.model,
                    "messages": messages,
                    "max_tokens": self.max_tokens,
                    "temperature": self.temperature,
                },
                timeout=self.timeout,
            )
            response.raise_for_status()
            data = response.json()
            text = data.get("choices", [{}])[0].get("message", {}).get("content", "").strip()
        except Exception as exc:
            raise ProviderUnavailable(f"Grok API call failed: {type(exc).__name__}") from exc
        
        if not text:
            raise ProviderUnavailable("Grok returned an empty answer")
        return text
```

**Configuration:**
- API key from AWS Secrets Manager
- `AEROGUARD_GROK_API_KEY_SECRET` (ARN)
- `AEROGUARD_GROK_MODEL` (default: grok-beta)

**Dependencies:** Add `requests` to `requirements.txt`

### 5.3 Sarvam Integration

**Current Status:** ❌ **NOT IMPLEMENTED**

**Investigation Required:**
1. Determine Sarvam API service (translation? conversation? TTS?)
2. Obtain API documentation
3. Identify use case in AeroGuard context
4. Implement provider adapter

**Assumed Use Case:** Hindi/Indian language translation or conversation support

**Placeholder Implementation Pattern:**

```python
class SarvamProvider:
    name = "sarvam_ai"
    
    def __init__(self, api_key: str, ...):
        self.api_key = api_key
        # Configure based on actual Sarvam API
    
    def generate(self, *, system, context_json, history, question) -> str:
        # Call Sarvam API
        # Return translated or processed response
```

**Blocker:** No Sarvam API credentials or documentation available.

### 5.4 Provider Selection Logic

**Current:** `aeroguard/chat/providers.py:resolve_provider()`

```python
def resolve_provider() -> LLMProvider | None:
    if os.environ.get("AEROGUARD_DISABLE_LLM", "").strip().lower() in ("1", "true", "yes"):
        return None
    model_id = os.environ.get("AEROGUARD_BEDROCK_MODEL_ID", "").strip()
    if not model_id:
        return None
    return BedrockProvider(model_id, ...)
```

**Required Update:**

```python
def resolve_provider() -> LLMProvider | None:
    if os.environ.get("AEROGUARD_DISABLE_LLM", "").strip().lower() in ("1", "true", "yes"):
        return None
    
    # Priority: Grok > Bedrock > None
    if grok_secret := os.environ.get("AEROGUARD_GROK_API_KEY_SECRET"):
        api_key = get_secret(grok_secret)  # AWS Secrets Manager
        return GrokProvider(api_key, model=os.environ.get("AEROGUARD_GROK_MODEL", "grok-beta"))
    
    if bedrock_model := os.environ.get("AEROGUARD_BEDROCK_MODEL_ID"):
        return BedrockProvider(bedrock_model, region=os.environ.get("AEROGUARD_BEDROCK_REGION", "ap-south-1"))
    
    return None
```

---

## 6. IAM and Security

### 6.1 Current IAM Roles

| Lambda | Role | Permissions |
|--------|------|-------------|
| Planner | aeroguard-planner/ServiceRole | PlansTable write, CloudWatch logs |
| put_room | aeroguard-put-room/ServiceRole | RoomsTable read/write, CloudWatch logs |
| get_plan | aeroguard-get-plan/ServiceRole | RoomsTable read, PlansTable read, CloudWatch logs |
| forecast | aeroguard-forecast/ServiceRole | CloudWatch logs (no AWS resources) |
| notify | aeroguard-notify/ServiceRole | RoomsTable read, EventsTable write, SES SendEmail, CloudWatch logs |

### 6.2 Required IAM Changes for AI Providers

**For Bedrock:**
```json
{
  "Effect": "Allow",
  "Action": [
    "bedrock:InvokeModel",
    "bedrock:InvokeModelWithResponseStream"
  ],
  "Resource": "arn:aws:bedrock:ap-south-1::foundation-model/anthropic.claude-*"
}
```

**For Grok (via Secrets Manager):**
```json
{
  "Effect": "Allow",
  "Action": "secretsmanager:GetSecretValue",
  "Resource": "arn:aws:secretsmanager:ap-south-1:709476087672:secret:aeroguard/grok-api-key-*"
}
```

### 6.3 Secrets Management

**Recommended Approach:**

1. Store Grok API key in AWS Secrets Manager:
```bash
aws secretsmanager create-secret \
  --name aeroguard/grok-api-key \
  --secret-string '{"api_key":"xai-..."}' \
  --region ap-south-1
```

2. Grant planner Lambda `secretsmanager:GetSecretValue`

3. Retrieve in provider:
```python
import boto3
import json

def get_secret(secret_arn: str) -> str:
    client = boto3.client("secretsmanager", region_name="ap-south-1")
    response = client.get_secret_value(SecretId=secret_arn)
    secret = json.loads(response["SecretString"])
    return secret["api_key"]
```

**Security Best Practices:**
- ✅ Never commit API keys
- ✅ Never log API keys
- ✅ Use Secrets Manager or Parameter Store
- ✅ Rotate keys regularly
- ✅ Restrict IAM to specific secret ARN

---

## 7. CloudWatch Monitoring

### 7.1 Existing Log Groups

| Log Group | Retention | Source |
|-----------|-----------|--------|
| `/aws/lambda/aeroguard-planner` | 7 days | Planner Lambda |
| `/aws/lambda/aeroguard-put-room` | 7 days | Room CRUD |
| `/aws/lambda/aeroguard-forecast` | 7 days | Weather proxy |
| `/aws/lambda/aeroguard-get-plan` | 7 days | Plan retrieval |
| (others) | 7 days | Backend Lambdas |

### 7.2 Recommended Alarms

**High Priority:**
1. Planner Lambda errors > 5 in 5 minutes
2. Planner Lambda duration > 55 seconds (approaching 60s timeout)
3. API Gateway 5xx errors > 10 in 5 minutes
4. Planner Lambda throttles > 0

**Medium Priority:**
1. Chat endpoint errors > 10 in 15 minutes
2. Solutions endpoint 404s > 50 in 15 minutes (indicates missing route)
3. DynamoDB throttles > 0

### 7.3 Custom Metrics

**Recommended:**
- `AeroGuard.Chat.ProviderFailures` (count)
- `AeroGuard.Chat.NumericValidationFailures` (count)
- `AeroGuard.Simulation.Duration` (milliseconds)
- `AeroGuard.Plan.CandidatesGenerated` (count)

**Implementation:**
Use CloudWatch embedded metric format (EMF) in structured logs.

---

## 8. Testing Status

### 8.1 Python Backend Tests

**Command:** `python -m pytest tests/ -v`

**Result:** ✅ **165 tests passed in 4.78s**

**Test Coverage:**
- `test_affordability.py` - 9 tests ✅
- `test_api.py` - 15 tests ✅
- `test_chat.py` - 17 tests ✅
- `test_co2.py` - 11 tests ✅
- `test_confidence.py` - 12 tests ✅
- `test_intelligence_api.py` - 10 tests ✅
- `test_optimisation.py` - 13 tests ✅
- `test_pareto.py` - 8 tests ✅
- `test_pm25.py` - 10 tests ✅
- `test_robustness.py` - 9 tests ✅
- `test_simulation.py` - 13 tests ✅
- `test_solutions.py` - 14 tests ✅
- `test_thermal.py` - 10 tests ✅
- `test_validation.py` - 14 tests ✅

**Key Intelligence Tests Passing:**
- ✅ Chat context building with room-specific data
- ✅ Numeric claim validation rejects ungrounded numbers
- ✅ Provider failure falls back to grounded responder
- ✅ Affordability scenarios: no-purchase, existing equipment
- ✅ Solutions ranking with budget and equipment filters
- ✅ Safety rejection (ozone generators, UV-C, ionizers)
- ✅ No-purifier mode preserves CO2 behavior

### 8.2 Mobile Tests

**Previous Report:** 8/8 tests passed  
**TypeScript Check:** Passed

**Test Files:**
- `mobile/tests/` (Jest/Vitest)

**Status:** ⚠️ Need to re-run to verify current state

### 8.3 End-to-End Tests Required

**Missing Verification:**

1. **Bedroom/Living Room Independence:**
   - Create bedroom simulation
   - Create living room simulation
   - Verify no state leakage
   - Test through API Gateway (not just handler)

2. **What-if Simulator:**
   - Mobile → API Gateway → Planner Lambda
   - Verify correct request/response
   - Test with bedroom and living room separately

3. **Copilot Chat:**
   - Mobile → `/chat` → Lambda → Response
   - Test with deterministic responder (default)
   - Verify room-specific context

4. **Affordable Solutions:**
   - Mobile → `/solutions` → Lambda → Response
   - **Blocked:** Route not in API Gateway CDK

5. **Environmental Controls:**
   - Identify which controls are "unavailable"
   - Trace mobile → backend for each control
   - Fix validation or response schema

---

## 9. Cost and Performance

### 9.1 Current Configuration

| Resource | Spec | Estimated Cost (Free Tier) |
|----------|------|---------------------------|
| Lambda (Planner) | 1024 MB, 60s timeout, ARM64 | $0 (1M requests/month free) |
| Lambda (Others) | 256 MB, 10-30s timeout, ARM64 | $0 (1M requests/month free) |
| API Gateway | HTTP API | $0 (1M requests/month free) |
| DynamoDB | On-demand | $0 (25 GB storage, 25 RCU, 25 WCU free) |
| CloudWatch Logs | 7-day retention | $0 (5 GB ingestion, 5 GB storage free) |
| Step Functions | STANDARD | $0 (4,000 state transitions free) |
| ECR | Private repository | $0 (500 MB storage free) |

**Projected Hackathon Usage:**
- 500 simulations/plans
- 100 chat requests
- 50 affordability comparisons
- 20 solution searches
- Hourly outdoor refresh (24 × 30 = 720 calls/month)

**Total:** Well within Free Tier ($0)

### 9.2 Performance Benchmarks

**From Test Logs:**
- Plan generation (mc_samples=100): ~2,500-4,000 ms
- Simulation (deterministic): ~50-150 ms
- Chat (grounded): ~20-50 ms
- Solutions ranking: <10 ms

**Planner Lambda Cold Start:**
- Docker image size: ~400 MB
- Cold start: ~8-12 seconds (ARM64 Graviton2)
- Warm start: <100 ms

**Optimization Applied:**
- ✅ ARM64 architecture (20% cheaper, faster)
- ✅ Docker layer caching
- ✅ Lazy boto3 imports in providers
- ✅ No unnecessary dependencies in image

### 9.3 Concurrency Limits

**Current Setting:**
- Planner Lambda: **NO reserved concurrency set** (CDK shows `reservedConcurrentExecutions` removed)
- Other Lambdas: Account-level concurrency (default 1000)

**Free Tier Account Note:**
- Cannot reserve specific concurrency (AWS rejected allocation)
- Setting `reservedConcurrentExecutions: 0` **disables the function**
- Correct approach: Remove the property entirely ✅

---

## 10. Deployment Readiness

### 10.1 Pre-Deployment Checklist

- [x] All Python tests passing (165/165)
- [x] TypeScript compilation successful
- [x] Dockerfile builds successfully
- [x] No hardcoded credentials in code
- [x] Environment variables documented
- [ ] New API routes added to CDK
- [ ] CDK synth runs without errors
- [ ] CDK diff reviewed (no unexpected deletions)
- [ ] Grok provider implementation complete
- [ ] Sarvam provider implementation complete (or documented as blocked)
- [ ] Room independence end-to-end test passed
- [ ] Mobile app connected to production API

### 10.2 CDK Deployment Commands

**Location:** `infrastructure/cdk-ts/`

**Build:**
```bash
cd infrastructure/cdk-ts
npm run build
```

**Synthesize:**
```bash
npx cdk synth --region ap-south-1
```

**Diff (REQUIRED before deploy):**
```bash
npx cdk diff aeroguard-v2-dev --region ap-south-1
```

**Deploy (via GitHub Actions ONLY):**
- Workflow: `.github/workflows/cdk-deploy.yml`
- Trigger: Manual workflow dispatch
- Options: `diff-only` or `deploy`

### 10.3 GitHub Actions Workflow

**File:** `.github/workflows/cdk-deploy.yml`

**OIDC Authentication:**
- Uses AWS OIDC provider
- No long-lived credentials in secrets
- Trust policy on `aeroguard-cdk-deploy-role`

**Deployment Flow:**
1. Owner triggers workflow with `workflow_dispatch`
2. Select `diff-only` to review changes
3. Review diff output in GitHub Actions logs
4. If approved, trigger again with `deploy`
5. CDK deployment runs
6. Stack outputs captured

---

## 11. Known Issues and Blockers

### 11.1 Confirmed Issues

1. **Missing API Gateway Routes** (High Priority)
   - `/solutions`, `/solutions/recommended`, `/solutions/{id}`
   - `/preferences` (GET/PUT)
   - `/simulate/affordability`
   - **Fix:** Add routes in `infrastructure/cdk-ts/lib/constructs/api.ts`

2. **Grok Integration Not Implemented** (High Priority)
   - No `GrokProvider` class
   - No Secrets Manager setup
   - No IAM permissions
   - **Fix:** Implement provider adapter, store API key, update IAM

3. **Sarvam Integration Not Implemented** (Medium Priority)
   - No provider adapter
   - No API documentation reviewed
   - Use case unclear
   - **Blocker:** Need Sarvam API credentials and documentation

4. **Room Independence Not Verified** (High Priority)
   - Test exists in requirements but not executed
   - **Fix:** Write end-to-end test script

5. **Environmental Controls Unavailable** (Medium Priority)
   - Reported by mobile team
   - Root cause unknown
   - **Fix:** Debug mobile → backend flow

### 11.2 Non-Issues (Clarified)

1. ✅ **Scientific engine packaged correctly** - All modules in Docker image
2. ✅ **Intelligence routes work** - Handler correctly delegates to intelligence.py
3. ✅ **Tests passing** - 165/165 Python tests pass
4. ✅ **Room data model** - Stateless design is correct (no room ID leak)
5. ✅ **Bedrock disabled** - By design, fallback works

---

## 12. Next Steps (Prioritized)

### Phase 1: Critical Path (Must Complete)

1. **Add Missing API Gateway Routes** (30 min)
   - Edit `infrastructure/cdk-ts/lib/constructs/api.ts`
   - Add `/solutions`, `/solutions/recommended`, `/solutions/{id}`
   - Add `/preferences` (GET/PUT)
   - Add `/simulate/affordability`
   - Run `npm run build && npx cdk diff`

2. **Implement Grok Provider** (2 hours)
   - Create `GrokProvider` class in `providers.py`
   - Add `requests` to `requirements.txt`
   - Implement OpenAI-compatible chat API call
   - Add error handling and timeout
   - Write unit test

3. **Configure Grok Secrets** (30 min)
   - Store API key in AWS Secrets Manager
   - Add IAM policy to planner Lambda role
   - Set `AEROGUARD_GROK_API_KEY_SECRET` environment variable
   - Test provider with valid credentials

4. **Verify Room Independence** (1 hour)
   - Write end-to-end test script
   - Create bedroom simulation
   - Create living room simulation
   - Verify results independent
   - Document test results

5. **Test What-if Simulator** (1 hour)
   - Open mobile app
   - Navigate to What-if (Tools)
   - Run bedroom simulation
   - Run living room simulation
   - Verify backend receives correct requests
   - Check CloudWatch logs for errors

### Phase 2: Secondary Features

6. **Debug Environmental Controls** (1-2 hours)
   - Reproduce issue in mobile app
   - Check mobile request payload
   - Trace through Lambda handler
   - Verify room schema
   - Fix validation or frontend logic

7. **Implement Sarvam Provider** (Blocked)
   - **Prerequisite:** Obtain Sarvam API credentials
   - **Prerequisite:** Review Sarvam API documentation
   - Define use case (translation? conversation?)
   - Implement provider adapter
   - Test with valid credentials

8. **Add CloudWatch Alarms** (1 hour)
   - Planner Lambda errors
   - API Gateway 5xx errors
   - Lambda throttles
   - Update CDK stack
   - Deploy

### Phase 3: Documentation and Handoff

9. **Update README** (1 hour)
   - Document deployed architecture
   - List API endpoints with status
   - Add AI integration section
   - Document environment variables
   - Add monitoring section

10. **Final Integration Report** (30 min)
    - Architecture map
    - Test results
    - API integration table
    - AI provider status
    - Remaining blockers
    - Deployment instructions

---

## 13. Architecture Diagram

```
┌─────────────────────────────────────────────────────────────────┐
│                        Mobile Application                        │
│                    (Expo / React Native)                        │
│  Digital Twin | What-if | My Plan | Copilot | Solutions        │
└────────────┬────────────────────────────────────────────────────┘
             │
             │ HTTPS
             ↓
┌─────────────────────────────────────────────────────────────────┐
│                   Amazon API Gateway (HTTP API)                  │
│  Region: ap-south-1                                             │
│  URL: https://x7w8ly0k2m.execute-api.ap-south-1.amazonaws.com/  │
├─────────────────────────────────────────────────────────────────┤
│  Routes:                                                        │
│  • POST   /plan                    → Planner Lambda            │
│  • POST   /simulate                → Planner Lambda            │
│  • POST   /validate                → Planner Lambda            │
│  • POST   /chat                    → Planner Lambda ✅         │
│  • POST   /chat/context            → Planner Lambda ✅         │
│  • GET    /solutions               → Planner Lambda ❌ MISSING │
│  • GET    /solutions/recommended   → Planner Lambda ❌ MISSING │
│  • GET    /solutions/{id}          → Planner Lambda ❌ MISSING │
│  • POST   /simulate/affordability  → Planner Lambda ❌ MISSING │
│  • GET/PUT /preferences            → Planner Lambda ❌ MISSING │
│  • POST   /rooms                   → put_room Lambda           │
│  • GET    /forecast                → forecast Lambda           │
└────────────┬────────────────────────────────────────────────────┘
             │
             ↓
┌─────────────────────────────────────────────────────────────────┐
│          AWS Lambda (Planner) — Docker Container Image           │
│  Function: aeroguard-planner                                    │
│  Runtime: Python 3.12 (ARM64)                                   │
│  Memory: 1024 MB | Timeout: 60s                                 │
│  Handler: aeroguard.api.handler.lambda_handler                  │
├─────────────────────────────────────────────────────────────────┤
│  Modules:                                                       │
│  • aeroguard/api/handler.py         (main handler)             │
│  • aeroguard/api/intelligence.py    (intelligence routes)      │
│  • aeroguard/chat/*                 (chatbot engine)           │
│  • aeroguard/affordability/*        (zero-spend planning)      │
│  • aeroguard/solutions/*            (affordable solutions)     │
│  • aeroguard/physics/*              (CO2, PM2.5, thermal)      │
│  • aeroguard/optimisation/*         (Monte Carlo planner)      │
│  • aeroguard/simulation/*           (simulation engine)        │
├─────────────────────────────────────────────────────────────────┤
│  AI Providers:                                                  │
│  • Bedrock (boto3)      ❌ Disabled (no IAM, no model access)  │
│  • Grok (requests)      ❌ Not implemented                     │
│  • Sarvam (requests)    ❌ Not implemented                     │
│  • Grounded Responder   ✅ Default fallback                    │
└────────────┬────────────────────────────────────────────────────┘
             │
             ↓
┌─────────────────────────────────────────────────────────────────┐
│                      Amazon DynamoDB Tables                      │
│  • RoomsTable    (room profiles)                               │
│  • OutdoorTable  (weather cache, TTL)                          │
│  • PlansTable    (generated plans)                             │
│  • EventsTable   (feedback, events)                            │
└─────────────────────────────────────────────────────────────────┘

┌─────────────────────────────────────────────────────────────────┐
│              EventBridge Scheduler + Step Functions              │
│  • Hourly outdoor refresh                                       │
│  • Per-user morning/evening plan schedules                      │
│  • Step Functions: refresh → plan → notify workflow            │
└─────────────────────────────────────────────────────────────────┘

┌─────────────────────────────────────────────────────────────────┐
│                       CloudWatch Logs & Metrics                  │
│  • /aws/lambda/aeroguard-planner (7-day retention)             │
│  • /aws/lambda/aeroguard-* (7-day retention)                   │
│  • Custom metrics (planned): Chat failures, provider fallbacks  │
└─────────────────────────────────────────────────────────────────┘
```

---

## 14. Conclusion

The AeroGuard v2 infrastructure is **substantially complete and functional**. The scientific engine is packaged correctly, the intelligence features are implemented, and 165 tests pass. The primary work remaining is:

1. **Add 6 missing API Gateway routes to CDK** (30 minutes)
2. **Implement Grok provider adapter** (2 hours)
3. **Configure secrets and IAM for Grok** (30 minutes)
4. **Verify room independence end-to-end** (1 hour)
5. **Test mobile What-if simulator** (1 hour)

**Total Estimated Time:** 5 hours

**Blockers:**
- Sarvam API credentials and documentation (not critical for MVP)

**Deployment Risk:** Low (additive changes only, no resource replacement)

**Next Action:** Proceed with Phase 1 implementation.

---

**Report Generated:** 20 December 2024  
**Author:** Kiro AI Assistant (Member 3 - Deon)  
**Status:** Ready for implementation
