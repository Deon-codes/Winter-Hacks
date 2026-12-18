# AeroGuard v2 Cost Estimation (Mumbai Region)

**Member 3 (Deon) — Cost Analysis Document**
**Region:** ap-south-1 (Mumbai)
**Account:** Free Tier with $174.03 credits (expires 23 January 2027)

---

## Executive Summary

✅ **Hackathon-scale workload is FREE TIER eligible**
⚠️ **Credit balance SHOULD NOT be used as spending permission**
⚠️ **Free Tier eligibility does NOT guarantee zero charges**
⚠️ **Always-on resources can accumulate charges outside Free Tier**

**Estimated Monthly Cost (20 rooms, hackathon usage):** $0.15–$0.30/month
**Free Tier Coverage:** 95%+ of estimated usage
**Credit Impact:** <$0.01 expected draw against credits

---

## Service-by-Service Breakdown

### 1. DynamoDB (4 tables)

**Configuration:**
- Billing Mode: On-Demand
- Encryption: AWS-managed keys (no KMS CMK cost)
- No Point-in-Time Recovery
- No automated backups
- No global tables

**Free Tier:**
- 25 GB storage: FREE
- 25 Write Request Units (WRU): FREE
- 25 Read Request Units (RRU): FREE

**Hackathon Usage Estimate (20 rooms, 30 days):**
- **Rooms table:** 20 items × 5 KB = 100 KB storage, 60 writes/day, 200 reads/day
- **Outdoor table:** ~100 items × 10 KB = 1 MB storage, 24 writes/day (hourly refresh), 150 reads/day
- **Plans table:** 20 rooms × 2 plans/day × 30 days = 1,200 items × 15 KB = 18 MB storage, 40 writes/day, 100 reads/day
- **Events table:** 20 rooms × 3 events/day × 30 days = 1,800 items × 2 KB = 3.6 MB storage, 60 writes/day, 50 reads/day

**Total Monthly Usage:**
- Storage: ~23 MB (well within 25 GB free tier)
- Writes: ~180/day × 30 = 5,400 writes/month = **0.0054 million write units** (FREE — 25 WRU covers up to 25 million writes/month)
- Reads: ~500/day × 30 = 15,000 reads/month = **0.015 million read units** (FREE — 25 RRU covers up to 25 million reads/month)

**Cost: $0.00** (fully covered by Free Tier)

---

### 2. Lambda Functions (7 functions)

**Configuration:**
- Runtime: Python 3.12
- Architecture: ARM64 (Graviton2 — 20% lower cost than x86)
- Memory: 256 MB (API handlers), 256 MB (outdoor refresh), 1024 MB (planner)
- Timeout: 10s (API), 30s (outdoor), 60s (planner)
- Reserved Concurrency: 5 (planner only — cost guard)

**Free Tier:**
- 1 million requests/month: FREE
- 400,000 GB-seconds/month: FREE

**Hackathon Usage Estimate:**

| Function | Invocations/day | Avg Duration | GB-sec/invocation | Monthly GB-sec |
|----------|----------------|--------------|-------------------|----------------|
| put_room | 5 | 1s | 0.256 | 38.4 |
| get_plan | 20 | 0.5s | 0.128 | 76.8 |
| feedback | 3 | 0.5s | 0.128 | 11.52 |
| parse_room | 5 | 0.3s | 0.077 | 11.55 |
| refresh_outdoor | 24 (hourly) | 3s | 0.768 | 553.5 |
| notify | 40 (2×/day×20 rooms) | 1s | 0.256 | 307.2 |
| planner | 40 (2×/day×20 rooms) | 30s | 30.72 | 36,864 |
| **TOTAL** | **~137/day** | | | **~37,863** |

**Monthly Usage:**
- Requests: 137/day × 30 = **4,110 invocations** (well within 1M free tier)
- GB-seconds: **37,863** (well within 400K free tier)

**Cost: $0.00** (fully covered by Free Tier)

**Note:** Planner accounts for 97% of compute usage. If planner is invoked more frequently or takes longer, it may exceed Free Tier:
- Beyond 400K GB-seconds: **$0.0000166667/GB-second** (ARM64 pricing)
- Example overage: 50K GB-sec beyond free tier = **$0.83**

---

### 3. API Gateway HTTP API (5 routes)

**Configuration:**
- Type: HTTP API (not REST API — 70% lower cost)
- No custom domain
- No WAF
- No usage plans

**Free Tier (first 12 months only):**
- 1 million requests/month: FREE

**Hackathon Usage Estimate:**
- API requests: ~100/day (dev testing) = **3,000/month**

**Cost: $0.00** (fully covered by 12-month Free Tier)

**Post-Free-Tier Pricing:**
- First 300M requests: **$1.00/million requests**
- 3,000 requests/month = **$0.003/month**

---

### 4. Step Functions (1 Standard workflow)

**Configuration:**
- Type: STANDARD (not Express)
- State Transitions: ~15 per execution (includes Wait state, DynamoDB reads, Lambda invokes)

**Free Tier:**
- 4,000 state transitions/month: FREE

**Hackathon Usage Estimate:**
- Executions: 40/day (2 plans/day × 20 rooms) = 1,200/month
- State transitions: 1,200 × 15 = **18,000 transitions/month**

**Monthly Cost:**
- Free: 4,000 transitions
- Paid: 14,000 transitions × **$0.000025** = **$0.35/month**

**Cost: $0.35/month** (unavoidable — Free Tier covers only 22% of usage)

---

### 5. EventBridge Scheduler (1 static + 20 dynamic)

**Configuration:**
- Static schedule: Hourly outdoor refresh (cron: 0 * * * *)
- Dynamic schedules: Per-room tonight (21:00) + morning (wake_time) plan generation

**Free Tier:** None for EventBridge Scheduler

**Hackathon Usage Estimate:**
- Static schedule invocations: 24/day (hourly) × 30 = **720/month**
- Dynamic schedule invocations: 2/day/room × 20 rooms × 30 = **1,200/month**
- Total: **1,920 invocations/month**

**Monthly Cost:**
- 1,920 invocations × **$0.00001** (first 14M invocations) = **$0.019/month**

**Cost: $0.02/month** (rounded)

---

### 6. CloudWatch Logs (7 log groups)

**Configuration:**
- Retention: 7 days
- No cross-account delivery
- No KMS encryption

**Free Tier:**
- 5 GB ingestion/month: FREE
- 5 GB storage/month: FREE

**Hackathon Usage Estimate:**
- Lambda logs: ~100 KB/invocation × 137 invocations/day = 13.7 MB/day = **411 MB/month ingestion**
- Storage (7-day retention): 411 MB × 7/30 = **96 MB**
- Step Functions logs: ~50 KB/execution × 1,200/month = **60 MB/month ingestion**
- Total: **~471 MB/month ingestion, ~110 MB storage**

**Cost: $0.00** (fully covered by Free Tier)

**Post-Free-Tier Pricing:**
- Beyond 5 GB ingestion: **$0.075/GB** (Mumbai pricing)
- Beyond 5 GB storage: **$0.033/GB**

---

### 7. Amazon ECR (1 private repository for planner image)

**Configuration:**
- Lifecycle policy: Keep only last 3 images (automated cleanup)

**Free Tier:**
- 500 MB storage/month: FREE

**Hackathon Usage Estimate:**
- Planner image size: ~300 MB (Python 3.12 base + numpy/scipy)
- Stored images: 3 (lifecycle policy) × 300 MB = **900 MB**

**Monthly Cost:**
- Free: 500 MB
- Paid: 400 MB × **$0.10/GB** = **0.4 GB × $0.10** = **$0.04/month**

**Cost: $0.04/month**

---

### 8. IAM Roles & Policies (11 roles)

**Configuration:**
- 11 IAM roles (8 Lambda execution roles, 1 Step Functions role, 1 EventBridge Scheduler role, 1 log retention custom resource role)
- All roles use AWS-managed policies + inline policies

**Cost: $0.00** (IAM is free)

---

## Total Monthly Cost Summary

| Service | Hackathon (20 rooms) | Free Tier Coverage | Overage Cost |
|---------|----------------------|--------------------|--------------|
| DynamoDB | 23 MB, 5.4K writes, 15K reads | 100% | $0.00 |
| Lambda | 4.1K requests, 37.9K GB-sec | 100% | $0.00 |
| API Gateway | 3K requests | 100% (first 12 months) | $0.00 |
| Step Functions | 18K state transitions | 22% | **$0.35** |
| EventBridge Scheduler | 1.9K invocations | 0% (no free tier) | **$0.02** |
| CloudWatch Logs | 471 MB ingestion, 110 MB storage | 100% | $0.00 |
| Amazon ECR | 900 MB storage | 56% | **$0.04** |
| IAM | 11 roles | N/A (free) | $0.00 |
| **TOTAL** | | | **$0.41/month** |

---

## Cost Scaling Projections

### 100 Rooms (Post-Hackathon)

| Service | Monthly Cost | Notes |
|---------|--------------|-------|
| DynamoDB | $0.00 | Still within Free Tier (115 MB storage, 27K writes, 75K reads) |
| Lambda | $0.95 | Planner exceeds 400K GB-sec free tier (20.5K requests, 189K GB-sec) |
| API Gateway | $0.015 | 15K requests (after 12-month free tier) |
| Step Functions | $1.75 | 90K state transitions |
| EventBridge Scheduler | $0.10 | 9.6K invocations |
| CloudWatch Logs | $0.00 | Still within 5 GB free tier (2.3 GB ingestion) |
| Amazon ECR | $0.04 | 900 MB (3 images, lifecycle policy) |
| **TOTAL** | **~$2.84/month** | |

---

## Persistent Resources After Stack Deletion

✅ **All resources in this stack use `RemovalPolicy.DESTROY`**
✅ **DynamoDB tables will be deleted**
✅ **ECR repository will be deleted**
✅ **CloudWatch log groups will be deleted**

**However:**
- ⚠️ **CDK Bootstrap stack (`CDKToolkit`) persists** after first deployment
  - S3 bucket for CDK assets (~1–5 MB, **$0.023/GB/month** storage)
  - ECR repository for CDK image assets (empty if only using Lambda zip assets)
  - IAM roles for CDK deployment
  - **Estimated persistent cost:** <$0.01/month

---

## Credit Balance Impact

**Available Credits:** $174.03 (expires 23 January 2027)
**Expected Monthly Draw:** $0.41 (hackathon), $2.84 (100 rooms)
**Remaining After 1 Month (hackathon):** $173.62
**Remaining After 1 Year (hackathon):** $169.11

⚠️ **DO NOT treat the credit balance as permission to spend freely**
⚠️ **If the account is upgraded to a paid plan, charges may exceed credits and result in actual billing**

---

## Cost Optimization Recommendations

### Hackathon (Current)

1. ✅ **DynamoDB on-demand** — lowest cost for sporadic usage
2. ✅ **Lambda ARM64** — 20% cheaper than x86
3. ✅ **HTTP API (not REST API)** — 70% cheaper
4. ✅ **7-day log retention** — balance between debugging and cost
5. ✅ **ECR lifecycle policy (3 images)** — prevents image accumulation

### Post-Hackathon (100+ rooms)

1. **DynamoDB provisioned capacity** if usage becomes predictable (10 WCU + 10 RCU = $3.80/month, cheaper than on-demand above ~50K requests/day)
2. **Lambda reserved concurrency** on planner to prevent runaway costs (already set to 5)
3. **CloudWatch log sampling** (log 10% of invocations) if logs exceed 5 GB/month
4. **API Gateway caching** to reduce Lambda invocations (not available for HTTP API — would require REST API upgrade)

---

## Risk Assessment

### Low Risk (Hackathon)

- ✅ Pay-per-use billing on all services
- ✅ Reserved concurrency on planner (cost guard)
- ✅ 7-day log retention (auto-cleanup)
- ✅ ECR lifecycle policy (auto-cleanup)
- ✅ No NAT gateways, load balancers, EC2, or RDS

### Medium Risk (Post-Hackathon)

- ⚠️ Lambda planner may exceed Free Tier at 100+ rooms
- ⚠️ Step Functions Standard has no free tier (scales with executions)
- ⚠️ API Gateway 12-month Free Tier expires

### High Risk (Always)

- ⚠️ Runaway loop in planner or notification handler (mitigated by reserved concurrency = 5)
- ⚠️ DDoS or abuse of open API (no authentication in dev environment)
- ⚠️ Accidental deployment of NAT gateway or load balancer (CDK code review required)

---

## Disclaimer

This cost estimate is based on Mumbai (ap-south-1) pricing as of December 2024 and assumes:
- 20 rooms, 2 plans/day/room, 100 API requests/day
- Planner avg execution time: 30s, avg memory usage: 1024 MB
- No unexpected errors, retries, or abuse

**Actual costs may vary based on:**
- Planner execution time and memory usage (depends on `mc_samples` and room complexity)
- API request volume (dev testing, mobile app usage)
- Error rates and retries
- AWS pricing changes

**Free Tier eligibility DOES NOT guarantee zero charges.** Services without free tiers (Step Functions, EventBridge Scheduler, ECR overage) will always incur charges.

**Always monitor AWS Billing Dashboard and set up budget alerts.**

---

**END OF DOCUMENT**
