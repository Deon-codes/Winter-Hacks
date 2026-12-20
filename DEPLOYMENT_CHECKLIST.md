# AeroGuard v2 — Deployment Checklist

**Date:** 20 December 2024  
**Deployer:** Project Owner (Member 3 - Deon)  
**Stack:** aeroguard-v2-dev (ap-south-1)

---

## Pre-Deployment Verification ✅

- [x] All Python tests passing (170/170 executed)
- [x] TypeScript compilation successful
- [x] CDK synth successful
- [x] New API routes present in CDK template
- [x] No hardcoded credentials in code
- [x] Room independence verified (5 tests)
- [x] Grok provider implemented (21 tests ready for Lambda)
- [x] Requirements.txt updated with `requests`
- [x] Documentation complete

---

## Step 1: Review Integration Work

- [ ] Read `INTEGRATION_SUMMARY.md` (quick overview)
- [ ] Read `FINAL_INTEGRATION_REPORT.md` (detailed report)
- [ ] Review changes in `git diff` or GitHub

**Files Changed:**
1. `infrastructure/cdk-ts/lib/constructs/api.ts` — Added 6 routes
2. `aeroguard/chat/providers.py` — Added `GrokProvider`
3. `requirements.txt` — Added `requests>=2.31.0`

**Files Added:**
1. `tests/test_grok_provider.py` — 21 Grok tests
2. `tests/test_room_independence.py` — 5 independence tests
3. `INTEGRATION_AUDIT_REPORT.md` — Architecture audit
4. `FINAL_INTEGRATION_REPORT.md` — Integration report
5. `INTEGRATION_SUMMARY.md` — Quick reference
6. `README_AWS_ARCHITECTURE.md` — Architecture docs
7. `DEPLOYMENT_CHECKLIST.md` — This checklist

---

## Step 2: CDK Diff Review (REQUIRED)

```bash
cd infrastructure/cdk-ts
npx cdk diff aeroguard-v2-dev --region ap-south-1 --profile aeroguard-hack
```

### Expected Changes

**✅ Should See:**
- 6 new API Gateway routes:
  - GET /solutions
  - GET /solutions/recommended
  - GET /solutions/{id}
  - GET /preferences (GET/PUT)
  - POST /simulate/affordability
- Route integrations pointing to existing planner Lambda
- No other changes (unless Grok IAM added)

**❌ Should NOT See:**
- Resource replacement (Type: REPLACEMENT)
- DynamoDB table deletions
- Lambda function deletions
- IAM permission removal
- API Gateway deletion/replacement

### Review Checklist

- [ ] 6 new routes present
- [ ] All routes use existing planner Lambda integration
- [ ] No unexpected resource replacement
- [ ] No table deletions
- [ ] No IAM downgrades

---

## Step 3: GitHub Actions Deployment

### Part A: Diff-Only Run

1. [ ] Go to GitHub repository
2. [ ] Navigate to Actions tab
3. [ ] Select "CDK Deploy" workflow
4. [ ] Click "Run workflow"
5. [ ] Select branch: `main`
6. [ ] Select option: `diff-only`
7. [ ] Click "Run workflow"
8. [ ] Wait for completion (~2 minutes)
9. [ ] Review diff output in logs
10. [ ] Verify 6 new routes
11. [ ] Verify no unexpected changes

### Part B: Deploy Run

1. [ ] Return to Actions tab
2. [ ] Select "CDK Deploy" workflow
3. [ ] Click "Run workflow"
4. [ ] Select branch: `main`
5. [ ] Select option: `deploy`
6. [ ] Click "Run workflow"
7. [ ] Wait for deployment (~5-10 minutes)
8. [ ] Verify "Deployment successful" message
9. [ ] Note stack outputs (API URL should be unchanged)

---

## Step 4: Post-Deployment Smoke Tests

### Test 1: Health Check

```bash
curl https://x7w8ly0k2m.execute-api.ap-south-1.amazonaws.com/health
```

**Expected:**
```json
{
  "status": "ok",
  "engine": "aeroguard",
  "version": "...",
  "time": "...",
  "aws_required": false
}
```

- [ ] Health check returns 200 OK
- [ ] Response contains correct status

### Test 2: Solutions API (NEW ROUTE)

```bash
curl https://x7w8ly0k2m.execute-api.ap-south-1.amazonaws.com/solutions
```

**Expected:**
```json
{
  "solutions": [...5 solutions...],
  "count": 5,
  "filters": {...}
}
```

- [ ] Solutions API returns 200 OK
- [ ] Response contains 5 solutions
- [ ] Solutions have required fields (id, name, description)

### Test 3: Recommended Solutions (NEW ROUTE)

```bash
curl 'https://x7w8ly0k2m.execute-api.ap-south-1.amazonaws.com/solutions/recommended?equipment=window&limit=3'
```

**Expected:**
```json
{
  "solutions": [...],
  "count": ...,
  "query": {...},
  "ranked_by": [...]
}
```

- [ ] Recommended API returns 200 OK
- [ ] Response contains ranked solutions
- [ ] Filtering works (equipment=window)

### Test 4: Preferences API (NEW ROUTE)

```bash
curl https://x7w8ly0k2m.execute-api.ap-south-1.amazonaws.com/preferences
```

**Expected:**
```json
{
  "planning_mode": null,
  "budget": null,
  "currency": "INR",
  "owns_purifier": null,
  "has_table_fan": null,
  "has_exhaust_fan": null,
  "willing_to_purchase": null,
  "stored": false,
  "note": "..."
}
```

- [ ] Preferences API returns 200 OK
- [ ] Response shows validation structure
- [ ] Note explains stateless design

### Test 5: Chat API (EXISTING ROUTE)

```bash
curl -X POST https://x7w8ly0k2m.execute-api.ap-south-1.amazonaws.com/chat \
  -H "Content-Type: application/json" \
  -d '{"message":"Hello, what can you help with?"}'
```

**Expected:**
```json
{
  "answer": "...",
  "topic": "general",
  "source": "deterministic_contextual",
  "provider": null,
  "references": [...],
  "disclaimer": "...",
  "suggested_questions": [...],
  "context_summary": {...}
}
```

- [ ] Chat API returns 200 OK
- [ ] Answer is non-empty string
- [ ] Source is "deterministic_contextual" (grounded responder)
- [ ] Provider is null (Grok not configured yet)

### Test 6: Simulate API (EXISTING ROUTE)

```bash
curl -X POST https://x7w8ly0k2m.execute-api.ap-south-1.amazonaws.com/simulate \
  -H "Content-Type: application/json" \
  -d '{
    "room": {
      "id": "Test Room",
      "volume_m3": 36,
      "occupants": 2,
      "window": {"type": "casement", "area_m2": 1.5},
      "envelope": {"insulation": "average"},
      "heater": {"type": "electric", "power_w": 1500, "setpoint_c": 21},
      "purifier": {"cadr_m3h": 240},
      "location": {"lat": 28.61, "lon": 77.21},
      "wake_time": "07:00",
      "comfort_floor_c": 18,
      "tariff_per_kwh": 8
    },
    "forecast": {
      "start": "'$(date -u +"%Y-%m-%dT%H:00:00Z")'",
      "interval_minutes": 60,
      "outdoor_temp_c": [15,16,17,18,19,20,21,22,23,24,25,24,23,22,21,20,19,18,17,16,15,14,13,12,11],
      "outdoor_pm25_ugm3": [50,48,46,44,42,40,38,36,34,32,30,28,26,24,22,20,18,16,14,12,10,10,10,10,10],
      "metadata": {"source": "test_data"}
    },
    "actions": [],
    "timestep_minutes": 15
  }'
```

**Expected:**
```json
{
  "generated_at": "...",
  "horizon_h": 24,
  "timestep_minutes": 15,
  "co2_ppm": [...97 values...],
  "pm25_ugm3": [...97 values...],
  "temp_air_c": [...97 values...],
  "metrics": {
    "hours_co2_above_1000": ...,
    "mean_pm25_occupied": ...,
    "min_temp_c": ...,
    "energy_kwh": ...,
    "cost": ...
  }
}
```

- [ ] Simulate API returns 200 OK
- [ ] Response contains 97 timesteps
- [ ] CO2, PM2.5, temp arrays have correct length
- [ ] Metrics are present and finite

---

## Step 5: CloudWatch Logs Review

```bash
aws logs tail /aws/lambda/aeroguard-planner --follow --region ap-south-1 --profile aeroguard-hack
```

**While running smoke tests, check for:**

- [ ] No ERROR log entries
- [ ] Request IDs present
- [ ] Duration < 60 seconds
- [ ] No timeout warnings
- [ ] No "Module not found" errors (especially `requests`)

**If errors found:**
- Copy full error log
- Check Lambda environment variables
- Verify Docker image deployed correctly
- Check requirements.txt inclusion in image

---

## Step 6: Mobile App Testing

### Test 1: Affordable Solutions Screen

1. [ ] Open mobile app
2. [ ] Navigate to "Affordable Solutions"
3. [ ] Verify 5 solutions display
4. [ ] Test budget filter (enter 500 INR)
5. [ ] Verify results update
6. [ ] Test equipment filter (select "Window")
7. [ ] Verify results filter
8. [ ] Tap on a solution
9. [ ] Verify details display
10. [ ] Verify source URL is present

**If fails:**
- Check network tab in Expo dev tools
- Verify API request URL
- Check response status code
- Review mobile logs

### Test 2: Copilot Chat

1. [ ] Navigate to Copilot
2. [ ] Send message: "What is a good CO2 level for a bedroom?"
3. [ ] Verify response appears
4. [ ] Check response source (should be "Fresco grounded response")
5. [ ] Verify provider is NOT "Grok" (not configured yet)

### Test 3: What-if Simulator

1. [ ] Navigate to What-if (Tools)
2. [ ] Select "Bedroom"
3. [ ] Adjust occupants to 4
4. [ ] Run simulation
5. [ ] Verify results display
6. [ ] Switch to "Living Room"
7. [ ] Run simulation
8. [ ] Verify results differ from bedroom
9. [ ] Switch back to "Bedroom"
10. [ ] Verify bedroom results unchanged

**Independence Check:**
- [ ] Bedroom and living room produce different results
- [ ] Bedroom results consistent across repeated runs
- [ ] Living room doesn't affect bedroom

---

## Step 7: (Optional) Enable Grok Provider

### Part A: Store API Key

```bash
aws secretsmanager create-secret \
  --name aeroguard/grok-api-key \
  --secret-string '{"api_key":"xai-YOUR-ACTUAL-KEY-HERE"}' \
  --region ap-south-1 \
  --description "Grok (xAI) API key for AeroGuard v2 chatbot" \
  --profile aeroguard-hack
```

- [ ] Secret created successfully
- [ ] Note secret ARN

### Part B: Update CDK (IAM + Environment)

**File:** `infrastructure/cdk-ts/lib/constructs/planner.ts`

**Add IAM policy after Lambda function creation:**
```typescript
// Grant Secrets Manager access for Grok API key
this.function.addToRolePolicy(
  new iam.PolicyStatement({
    effect: iam.Effect.ALLOW,
    actions: ['secretsmanager:GetSecretValue'],
    resources: [
      'arn:aws:secretsmanager:ap-south-1:709476087672:secret:aeroguard/grok-api-key-*'
    ],
  })
);
```

**Update environment:**
```typescript
environment: {
  PLANS_TABLE_NAME: props.plansTable.tableName,
  AEROGUARD_GROK_API_KEY_SECRET: 'aeroguard/grok-api-key',
},
```

- [ ] Code changes saved
- [ ] `npm run build` successful
- [ ] `npx cdk diff` shows IAM + env changes
- [ ] Re-deploy via GitHub Actions

### Part C: Test Grok Integration

```bash
curl -X POST https://x7w8ly0k2m.execute-api.ap-south-1.amazonaws.com/chat \
  -H "Content-Type: application/json" \
  -d '{
    "message": "What is a good CO2 level for a bedroom?",
    "room": {
      "id": "Bedroom",
      "volume_m3": 36,
      "occupants": 2,
      "window": {"type": "casement", "area_m2": 1.5},
      "envelope": {"insulation": "average"},
      "heater": {"type": "electric", "power_w": 1500, "setpoint_c": 21},
      "purifier": {"cadr_m3h": 240},
      "location": {"lat": 28.61, "lon": 77.21},
      "wake_time": "07:00",
      "comfort_floor_c": 18,
      "tariff_per_kwh": 8
    }
  }'
```

**Expected:**
```json
{
  "answer": "...",
  "source": "llm_provider",
  "provider": "xai_grok",
  ...
}
```

- [ ] Response contains answer
- [ ] Source is "llm_provider"
- [ ] Provider is "xai_grok"
- [ ] No fallback_reason present (indicates Grok worked)

**If fails:**
- Check Lambda logs for "Grok API call failed"
- Verify API key is valid
- Check Secrets Manager permissions
- Test secret retrieval manually

---

## Step 8: Documentation Update

- [ ] Update main README.md with deployment status
- [ ] Add link to `README_AWS_ARCHITECTURE.md`
- [ ] Update API endpoints table
- [ ] Document Grok configuration (if enabled)
- [ ] Commit and push documentation changes

---

## Step 9: Final Verification

### Checklist

- [ ] All 6 new API routes working
- [ ] Mobile app connects to production API
- [ ] Affordable Solutions screen works
- [ ] Room independence maintained
- [ ] Chat works with grounded responder
- [ ] (Optional) Grok provider working
- [ ] No errors in CloudWatch logs
- [ ] No cost overruns (check AWS billing)
- [ ] Documentation updated

### Sign-Off

- [ ] Integration work complete
- [ ] Deployment successful
- [ ] Mobile app verified
- [ ] Ready for hackathon demo

**Deployed By:** ____________________  
**Date:** ____________________  
**Time:** ____________________  
**Stack Outputs Verified:** ☐ Yes ☐ No

---

## Rollback Procedure (If Needed)

**If deployment fails or causes issues:**

```bash
cd infrastructure/cdk-ts
npx cdk deploy aeroguard-v2-dev --region ap-south-1 --profile aeroguard-hack --rollback
```

**Or revert to previous Git commit:**

```bash
git revert HEAD
git push origin main
```

Then re-trigger GitHub Actions deploy.

---

## Support

**Issues?**
- Check `FINAL_INTEGRATION_REPORT.md` Section 11 (Known Issues)
- Check `README_AWS_ARCHITECTURE.md` Troubleshooting section
- Review CloudWatch logs: `/aws/lambda/aeroguard-planner`
- Contact: Deon-codes on GitHub

---

**Deployment Status:** ☐ Not Started | ☐ In Progress | ☐ Complete | ☐ Failed  
**Last Updated:** 20 December 2024
