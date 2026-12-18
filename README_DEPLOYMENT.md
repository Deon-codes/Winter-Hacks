# AeroGuard v2 — Deployment Quick Start

**Status**: ✅ Ready for deployment  
**Region**: ap-south-1 (Mumbai)  
**Account**: 709476087672  
**Stack**: aeroguard-v2-dev

---

## ⚡ Quick Start (3 Steps)

### 1. Bootstrap CDK (ONE-TIME)
```bash
cd /Users/deonraj/Desktop/VSCODE/W/Winter-Hacks/infrastructure/cdk-ts
npx cdk bootstrap aws://709476087672/ap-south-1 --profile aeroguard-hack
```

### 2. Review and Deploy
```bash
cd /Users/deonraj/Desktop/VSCODE/W/Winter-Hacks

# Review what will be created
npx --prefix infrastructure/cdk-ts cdk diff \
  --app "npx ts-node --prefer-ts-exts infrastructure/cdk-ts/bin/app.ts" \
  --region ap-south-1 \
  --profile aeroguard-hack

# Deploy (after reviewing diff)
npx --prefix infrastructure/cdk-ts cdk deploy \
  --app "npx ts-node --prefer-ts-exts infrastructure/cdk-ts/bin/app.ts" \
  --region ap-south-1 \
  --profile aeroguard-hack \
  --require-approval never
```

### 3. Configure Mobile App
```bash
# Get API URL
aws cloudformation describe-stacks \
  --stack-name aeroguard-v2-dev \
  --region ap-south-1 \
  --profile aeroguard-hack \
  --query 'Stacks[0].Outputs[?OutputKey==`ApiUrl`].OutputValue' \
  --output text

# Update mobile/.env
EXPO_PUBLIC_API_URL=https://{api-id}.execute-api.ap-south-1.amazonaws.com
EXPO_PUBLIC_FORECAST_URL=https://{api-id}.execute-api.ap-south-1.amazonaws.com/forecast

# Restart Expo
cd mobile && npm start
```

---

## 📚 Documentation

| File | Purpose |
|------|---------|
| **DEPLOYMENT_STATUS.md** | Current status, approval checklist |
| **DEPLOYMENT_READINESS.md** | Complete pre-flight checklist, troubleshooting |
| **CDK_DIFF_SUMMARY.md** | Detailed breakdown of 77 resources |
| **MOBILE_APP_INTEGRATION.md** | Frontend integration guide |
| **ARCHITECTURE_DIAGRAM.md** | Visual system architecture |
| **cdk-diff-output.txt** | Full CloudFormation diff (295 lines) |

---

## 🎯 What Gets Deployed

### 77 Resources (all new, 0 modifications)
- **8 Lambda functions** (API handlers + scheduled tasks + planner)
- **4 DynamoDB tables** (rooms, outdoor, plans, events)
- **1 API Gateway** (HTTP API with 6 routes)
- **1 Step Functions** (plan generation + notifications)
- **1 EventBridge** (hourly weather refresh)
- **10 IAM roles** + policies
- **1 ECR repository** (planner Docker image)

### Cost: $0.00 (Free Tier)
✅ No always-on resources  
✅ Pay-per-use only  
✅ Reserved concurrency (5) on planner

---

## 🔑 Key Changes Made

### 1. Added SES Permissions
- `notify` Lambda can now send emails via Amazon SES
- Requires email verification before use

### 2. Added /forecast Endpoint ✨ NEW
- Replaces local dev server's forecast endpoint
- Proxies Open-Meteo API (same as local dev)
- Mobile app works without code changes

### 3. GitHub Actions Workflow
- Manual deployment via GitHub Actions
- Automatic bootstrap verification
- Restricted to `main` branch only

---

## ⚠️ Before Deployment

### Required
- [ ] CDK bootstrap (command above)
- [ ] Review CDK diff (shows all 77 resources)
- [ ] Verify Dockerfile exists: `ls -la aeroguard/Dockerfile` ✅ EXISTS

### Recommended
- [ ] Verify SES sender email (for notifications)
- [ ] Read `DEPLOYMENT_READINESS.md`
- [ ] Understand rollback: `cdk destroy`

---

## 🧪 After Deployment

### Verify Stack
```bash
aws cloudformation describe-stacks \
  --stack-name aeroguard-v2-dev \
  --region ap-south-1 \
  --profile aeroguard-hack \
  --query 'Stacks[0].[StackName,StackStatus]'
```

### Test Endpoints
```bash
# Forecast
curl "https://{api-id}.execute-api.ap-south-1.amazonaws.com/forecast?lat=28.61&lon=77.21&start=2024-12-19T00:00:00Z&hours=24"

# Parse room
curl -X POST https://{api-id}.execute-api.ap-south-1.amazonaws.com/rooms/parse \
  -H "Content-Type: application/json" \
  -d '{"description":"Bedroom 4x3m"}'
```

---

## 🚨 Known Issues

### 1. Missing API Routes
Mobile app calls `/plan`, `/simulate`, `/validate`, but these are **not in CDK yet**.

**Options**:
- **A**: Mobile app uses async workflow (`POST /rooms` → poll `GET /rooms/{id}/plan`)
- **B**: Add direct API routes (requires CDK changes)

See `MOBILE_APP_INTEGRATION.md` for details.

### 2. SES Sandbox Mode
New accounts can only send to verified emails.

**Solution**: Verify sender + recipients, or request production access.

---

## 🔄 Rollback

```bash
cd /Users/deonraj/Desktop/VSCODE/W/Winter-Hacks/infrastructure/cdk-ts
npx cdk destroy \
  --app "npx ts-node --prefer-ts-exts infrastructure/cdk-ts/bin/app.ts" \
  --region ap-south-1 \
  --profile aeroguard-hack
```

Deletes all 77 resources. Cost: $0 (all pay-per-use).

---

## 📞 Troubleshooting

| Error | Solution |
|-------|----------|
| "CDKToolkit does not exist" | Run `npx cdk bootstrap` |
| "ENAMETOOLONG" | Run CDK from workspace root, not `infrastructure/cdk-ts` |
| "Email not verified" | Verify sender in SES console |
| "AccessDeniedException" | Check spend limit, verify AeroGuardDeployer role |

Full troubleshooting: `DEPLOYMENT_READINESS.md`

---

## 🎯 Success Criteria

Deployment succeeds when:
- ✅ Stack status is `CREATE_COMPLETE`
- ✅ All 8 Lambdas show `Active` state
- ✅ API Gateway URL is accessible
- ✅ `/forecast` returns weather data
- ✅ Mobile app connects (after .env update)
- ✅ No unexpected AWS charges

---

## 📊 Architecture Summary

```
Mobile App (Expo)
  ↓ HTTPS
API Gateway (6 routes)
  ↓
Lambda Functions (8)
  ↓
DynamoDB Tables (4)
  +
Step Functions → Planner (Docker) → SES (email)
  ↑
EventBridge (hourly + per-room schedules)
```

Full diagram: `ARCHITECTURE_DIAGRAM.md`

---

## 🚀 Next Steps

1. Run bootstrap: `npx cdk bootstrap aws://709476087672/ap-south-1 --profile aeroguard-hack`
2. Review diff: `cdk diff` (see command above)
3. Deploy: `cdk deploy` (see command above)
4. Update mobile app: `.env` file (see command above)
5. Test: `curl` commands (see above)

**Time estimate**: 30 minutes (bootstrap + deploy + verify)

---

## 📝 Notes

- **Region locked**: ap-south-1 only (new AWS experience constraint)
- **Free Tier**: $0 cost for hackathon scale
- **Credits**: $174.03 available until Jan 2027
- **Bootstrap**: ONE-TIME, creates S3/ECR for deployments
- **Rollback**: Easy, just run `cdk destroy`

---

**Questions?** See the documentation files listed above.

**Ready?** Run the 3-step Quick Start at the top of this file.
