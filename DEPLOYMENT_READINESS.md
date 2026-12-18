# AeroGuard v2 — Deployment Readiness Report

**Date**: December 19, 2024  
**Stack**: aeroguard-v2-dev  
**Region**: ap-south-1 (Mumbai)  
**Account**: 709476087672

---

## ✅ Completed Tasks

### 1. Added SES Permissions to Notify Lambda
- **File**: `infrastructure/cdk-ts/lib/constructs/lambdas.ts`
- **Change**: Added IAM policy statement granting `ses:SendEmail` and `ses:SendRawEmail` permissions
- **Purpose**: Allows the notify Lambda to send email notifications via Amazon SES

### 2. Created `/forecast` Endpoint
- **Handler**: `infrastructure/backend/handlers/forecast.py`
- **Purpose**: Proxies weather forecast requests from the mobile app to Open-Meteo API
- **API Route**: `GET /forecast?lat={lat}&lon={lon}&start={iso_timestamp}&hours={hours}`
- **Lambda Configuration**:
  - Runtime: Python 3.12 ARM64
  - Memory: 256 MB
  - Timeout: 15 seconds
  - Log retention: 7 days
  
**Mobile App Integration**:
- Current local dev: `EXPO_PUBLIC_API_URL=http://192.168.11.7:8765`
- Current forecast: `EXPO_PUBLIC_FORECAST_URL=http://192.168.11.7:8765/forecast`
- **After deployment**: Both URLs will be replaced with the API Gateway URL
- Mobile app code (`mobile/model.ts`) already uses these variables correctly

### 3. Created GitHub Actions Deployment Workflow
- **File**: `.github/workflows/cdk-deploy.yml`
- **Trigger**: Manual only (`workflow_dispatch`)
- **Actions**:
  - `diff-only`: Shows CDK diff without deploying
  - `deploy`: Runs diff + deployment
- **Features**:
  - TypeScript compilation check
  - CDK synthesis validation
  - Bootstrap status verification (fails if not bootstrapped)
  - Uses AeroGuardDeployer OIDC role
  - Restricted to `main` branch only via IAM trust policy

### 4. CDK Code Compilation Status
- ✅ TypeScript compiles successfully (`npm run build`)
- ✅ CDK synthesis succeeds when run from workspace root
- ✅ CloudFormation template generated without errors

---

## ⚠️ BLOCKERS — Action Required Before Deployment

### 1. CDK Bootstrap Not Complete
**Status**: CDKToolkit stack does not exist in ap-south-1

**Required Action**:
```bash
# Run this command locally with AWS credentials:
cd /Users/deonraj/Desktop/VSCODE/W/Winter-Hacks
aws cloudformation deploy \
  --template-file infrastructure/cdk-ts/cdk.out/CDKToolkit.template.json \
  --stack-name CDKToolkit \
  --region ap-south-1 \
  --profile aeroguard-hack \
  --capabilities CAPABILITY_NAMED_IAM \
  --parameter-overrides FileAssetsBucketName=cdk-hnb659fds-assets-709476087672-ap-south-1 \
                        ImageAssets Repository=cdk-hnb659fds-container-assets-709476087672-ap-south-1
```

**OR** use CDK bootstrap (simpler):
```bash
cd /Users/deonraj/Desktop/VSCODE/W/Winter-Hacks/infrastructure/cdk-ts
npx cdk bootstrap aws://709476087672/ap-south-1 --profile aeroguard-hack
```

**What this creates**:
- S3 bucket for Lambda deployment packages
- ECR repository for Docker images (planner container)
- IAM roles for CloudFormation deployment
- SSM parameters for version tracking

**Cost**: Free Tier eligible, negligible cost (S3 storage for deployment artifacts only)

### 2. Planner Docker Image Build Path
**Issue**: The planner Lambda uses a Docker image, which requires:
- Dockerfile at `aeroguard/Dockerfile`
- Must exist in the workspace root
- Must have Lambda handler entrypoint

**Verification needed**:
```bash
ls -la /Users/deonraj/Desktop/VSCODE/W/Winter-Hacks/aeroguard/Dockerfile
```

### 3. SES Email Verification
**Issue**: Amazon SES requires email verification before sending

**Required Actions**:
1. Verify sender email address in SES console
2. For testing: SES sandbox mode (verify recipient emails too)
3. For production: Request SES production access

**Command to verify an email**:
```bash
aws ses verify-email-identity \
  --email-address your-sender@example.com \
  --region ap-south-1 \
  --profile aeroguard-hack
```

---

## 📋 Resources That Will Be Created

### DynamoDB Tables (4)
| Table | Partition Key | Sort Key | Billing | PITR | Purpose |
|-------|--------------|----------|---------|------|---------|
| aeroguard-rooms | owner_id | room_id | On-Demand | No | Room profiles |
| aeroguard-outdoor | grid_cell | timestamp | On-Demand | No | Weather cache |
| aeroguard-plans | plan_id | - | On-Demand | No | Generated plans |
| aeroguard-events | event_id | timestamp | On-Demand | No | Notifications & feedback |

**Cost**: Free Tier covers 25 GB storage + 25 RCU/WCU (more than enough for hackathon)

### Lambda Functions (8)
| Function | Memory | Timeout | Trigger | Purpose |
|----------|--------|---------|---------|---------|
| aeroguard-put-room | 256 MB | 10s | API Gateway | POST/PUT /rooms |
| aeroguard-get-plan | 256 MB | 10s | API Gateway | GET /rooms/{id}/plan |
| aeroguard-feedback | 256 MB | 10s | API Gateway | POST /rooms/{id}/feedback |
| aeroguard-parse-room | 256 MB | 10s | API Gateway | POST /rooms/parse |
| aeroguard-forecast | 256 MB | 15s | API Gateway | GET /forecast |
| aeroguard-refresh-outdoor | 256 MB | 30s | EventBridge (hourly) | Weather refresh |
| aeroguard-notify | 256 MB | 10s | Step Functions | Send notifications |
| aeroguard-planner | 1024 MB | 60s | Step Functions | Generate plans (container) |

**Reserved Concurrency**:
- planner: 5 (cost guard)

**Cost**: Free Tier includes 1M requests/month + 400,000 GB-seconds compute

### API Gateway HTTP API
- **Name**: aeroguard-v2-api
- **Type**: HTTP API (lower cost than REST API)
- **CORS**: Enabled for all origins (dev environment)
- **Auth**: None (dev environment)
- **Routes**:
  - `POST /rooms`
  - `PUT /rooms/{id}`
  - `GET /rooms/{id}/plan`
  - `POST /rooms/{id}/feedback`
  - `POST /rooms/parse`
  - `GET /forecast` ← **NEW**

**Cost**: Free Tier includes 1M API calls/month

### Step Functions State Machine
- **Name**: aeroguard-planner-notify-workflow
- **Type**: STANDARD (supports Wait states for scheduled notifications)
- **Purpose**: Orchestrates plan generation + notification delivery

**Cost**: Free Tier includes 4,000 state transitions/month

### EventBridge Scheduler
- **Hourly Rule**: Triggers refresh_outdoor Lambda at the top of every hour
- **Per-Room Schedules**: Created dynamically via SchedulerExecutionRole

**Cost**: Free Tier includes 14M rule invocations/month

### ECR Repository
- **Name**: (auto-generated by CDK)
- **Purpose**: Stores planner Docker image
- **Lifecycle Policy**: Keep last 3 images only (cost optimization)

**Cost**: Free Tier includes 500 MB storage/month

### IAM Roles
- Lambda execution roles (8) with least-privilege permissions
- Step Functions execution role
- EventBridge Scheduler execution role

**Cost**: Free

---

## 🚀 Deployment Steps (DO NOT RUN AUTOMATICALLY)

### Step 1: Bootstrap CDK (ONE-TIME)
```bash
cd /Users/deonraj/Desktop/VSCODE/W/Winter-Hacks/infrastructure/cdk-ts
npx cdk bootstrap aws://709476087672/ap-south-1 --profile aeroguard-hack
```

### Step 2: Verify Planner Dockerfile Exists
```bash
ls -la /Users/deonraj/Desktop/VSCODE/W/Winter-Hacks/aeroguard/Dockerfile
```

### Step 3: Run CDK Diff Locally
```bash
cd /Users/deonraj/Desktop/VSCODE/W/Winter-Hacks
npx --prefix infrastructure/cdk-ts cdk diff \
  --app "npx ts-node --prefer-ts-exts infrastructure/cdk-ts/bin/app.ts" \
  --region ap-south-1 \
  --profile aeroguard-hack
```

**Important**: Review the diff output carefully. Look for:
- ✅ All 4 DynamoDB tables
- ✅ All 8 Lambda functions
- ✅ API Gateway with 6 routes
- ✅ Step Functions state machine
- ✅ EventBridge rules
- ✅ IAM roles and policies
- ⚠️ No unexpected resource deletions
- ⚠️ No NAT gateways, load balancers, or always-on resources

### Step 4: Deploy via GitHub Actions (MANUAL TRIGGER)
1. Go to: https://github.com/Deon-codes@183292719/Winter-Hacks@1501884130/actions
2. Select "CDK Deploy" workflow
3. Click "Run workflow"
4. Select `main` branch
5. Choose action: `diff-only` first to review changes
6. Review the diff in the workflow logs
7. If diff looks good, run again with `deploy` action

### Step 5: Verify Deployment
```bash
# Check stack status
aws cloudformation describe-stacks \
  --stack-name aeroguard-v2-dev \
  --region ap-south-1 \
  --profile aeroguard-hack \
  --query 'Stacks[0].[StackName,StackStatus]'

# Get API Gateway URL
aws cloudformation describe-stacks \
  --stack-name aeroguard-v2-dev \
  --region ap-south-1 \
  --profile aeroguard-hack \
  --query 'Stacks[0].Outputs[?OutputKey==`ApiUrl`].OutputValue' \
  --output text
```

### Step 6: Update Mobile App Environment
1. Copy the API Gateway URL from stack outputs
2. Update mobile app `.env`:
```bash
EXPO_PUBLIC_API_URL=https://{api-id}.execute-api.ap-south-1.amazonaws.com
EXPO_PUBLIC_FORECAST_URL=https://{api-id}.execute-api.ap-south-1.amazonaws.com/forecast
```
3. Restart Expo dev server

### Step 7: Test Endpoints
```bash
# Test forecast endpoint
curl "https://{api-id}.execute-api.ap-south-1.amazonaws.com/forecast?lat=28.61&lon=77.21&start=2024-12-19T00:00:00Z&hours=24"

# Test parse endpoint
curl -X POST https://{api-id}.execute-api.ap-south-1.amazonaws.com/rooms/parse \
  -H "Content-Type: application/json" \
  -d '{"description":"My bedroom is 4x3 meters"}'
```

---

## 📊 Cost Estimate (Hackathon Scale)

**Assumptions**:
- 100 rooms registered
- 500 plan requests/day
- 100 notifications/day
- 24 hourly weather refreshes/day

| Service | Usage | Free Tier | Estimated Cost |
|---------|-------|-----------|----------------|
| DynamoDB | 500 reads/day, 100 writes/day | 25 RCU/WCU | $0.00 |
| Lambda | 500 API + 24 scheduled + 100 notify = 624 invocations/day | 1M requests/month | $0.00 |
| API Gateway | 500 requests/day = 15,000/month | 1M requests/month | $0.00 |
| Step Functions | 100 executions/day = 3,000/month | 4,000 transitions/month | $0.00 |
| S3 (CDK assets) | <100 MB | 5 GB | $0.00 |
| ECR (planner image) | <500 MB | 500 MB | $0.00 |
| Bedrock (if used) | Depends on planner usage | None | Monitor carefully |
| **TOTAL** | | | **$0.00** (within Free Tier) |

**Credits Available**: $174.03 (expires Jan 23, 2027)

---

## 🛡️ Safety Checks

✅ **No always-on resources**: All services are pay-per-use  
✅ **Reserved concurrency**: Planner limited to 5 concurrent executions  
✅ **Short timeouts**: All Lambdas timeout in ≤60 seconds  
✅ **Free Tier eligible**: All services covered by Free Tier for hackathon scale  
✅ **Single stack**: Only `aeroguard-v2-dev` will be deployed  
✅ **Region locked**: All resources in ap-south-1 only  
✅ **OIDC restricted**: GitHub Actions can only deploy from `main` branch  

⚠️ **Monitor**:
- Bedrock API calls (if planner uses it)
- Lambda invocation count (check for runaway loops)
- DynamoDB item count (should stay <1000 for hackathon)

---

## 🎯 Final Checklist Before Deployment

- [ ] CDK bootstrapped in ap-south-1
- [ ] Planner Dockerfile exists and is valid
- [ ] SES sender email verified
- [ ] CDK diff reviewed and approved
- [ ] No unexpected resources in diff
- [ ] Mobile app ready to receive new API URL
- [ ] Monitoring dashboard configured (optional)

---

## 🐛 Troubleshooting

### "Stack with id CDKToolkit does not exist"
**Solution**: Run `npx cdk bootstrap` (see Step 1 above)

### "Asset bundling failed: ENAMETOOLONG"
**Solution**: Run CDK commands from workspace root, not from `infrastructure/cdk-ts`

### "MessageRejected: Email address is not verified"
**Solution**: Verify sender email in SES console

### "AccessDeniedException" on deployment
**Possible causes**:
1. Spend limit reached (check AWS Billing console)
2. Service not available in Free Tier (check plan status: `aws freetier get-account-plan-state`)
3. IAM permissions insufficient (verify AeroGuardDeployer role)

### Docker build fails for planner
**Solution**: Verify Dockerfile exists and Lambda handler is correct:
```python
# In aeroguard/api/handler.py
def lambda_handler(event, context):
    ...
```

---

## 📝 Notes

- This deployment uses the **new AWS experience** (projects, not standard accounts)
- Region is locked to **ap-south-1** (cannot create resources in other regions)
- IAM is managed by AWS (no manual user creation)
- **Bootstrap is REQUIRED** before first deployment
- GitHub Actions workflow will FAIL if bootstrap is missing

---

## 🔗 Mobile App Architecture Mapping

| Local Dev Server (port 8765) | AWS After Deployment |
|------------------------------|---------------------|
| `GET /forecast?lat=...&lon=...` | API Gateway → `aeroguard-forecast` Lambda → Open-Meteo |
| `POST /plan` | API Gateway → `aeroguard-get-plan` Lambda → Step Functions → `aeroguard-planner` |
| `POST /simulate` | (Not yet implemented) |
| `POST /validate` | (Not yet implemented) |
| `POST /rooms` | API Gateway → `aeroguard-put-room` Lambda → DynamoDB |
| `POST /rooms/parse` | API Gateway → `aeroguard-parse-room` Lambda |

**After deployment**, the mobile app will use the same API contract, just pointing to API Gateway instead of `localhost:8765`.

---

**Status**: ✅ Ready for review and bootstrap  
**Next Action**: Run CDK bootstrap, then review diff before deployment
