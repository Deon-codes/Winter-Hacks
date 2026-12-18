# AeroGuard v2 — AWS Setup and Readiness

**Owner:** Member 3 (Deon) — AWS infrastructure, backend APIs, databases, scheduling, notifications  
**Last verified:** 2025-06-18  
**Status:** Pre-deployment readiness check complete. Application infrastructure NOT yet created.

---

## 1. AWS Account

| Field | Value |
|-------|-------|
| Account ID | `709476087672` |
| Primary region | `ap-south-1` (Mumbai) |
| CLI profile | `aeroguard-hack` |

---

## 2. Authenticated Identity

**Exact ARN:** `arn:aws:iam::709476087672:root`

**Classification: AWS account root user.**

The `aws login` browser flow in the new AWS experience issues a short-lived OAuth/OIDC access token (`urn:aws:params:oauth:token-type:access_token_sigv4`) that maps to the root identity. There are no IAM users and no IAM Identity Center instance in this account (confirmed by `iam list-users` and `sso-admin list-instances`).

**Root MFA:** Enabled — 1 MFA device registered and in use (`AccountMFAEnabled: 1`).

**⛔ DEPLOYMENT BLOCKED — Root credentials active.**  
CDK bootstrap and `cdk deploy` must not be run as root. See Section 11 for the deployment identity plan.

---

## 3. Free Plan Status

| Field | Value |
|-------|-------|
| Plan type | FREE |
| Status | ACTIVE |
| Credits remaining | $174.03 USD |
| Credit expiration | 23 January 2027 |
| December estimated bill | $0.00 |

Credits are not unlimited free usage. All spending is debited from the credit balance. The $174.03 balance and 23 Jan 2027 expiry are the hard limits.

---

## 4. Existing Billing Controls

The following controls are already in place. **Do not recreate or modify them.**

| Control | Details |
|---------|---------|
| AeroGuard-Monthly-Budget | $5.00 cost budget, alerts at 80% and 100% actual spend |
| My Zero-Spend Budget | $1.00 cost budget (additional safety net) |
| Default-Services-Monitor | Pre-existing anomaly monitor |
| AeroGuard-Spend-Alerts | SNS subscription for budget alerts |
| Anomaly threshold | $1 above expected spend, daily summaries |

---

## 5. Lambda Concurrency Limits

| Metric | Value |
|--------|-------|
| Total concurrent executions | **10** |
| Unreserved concurrent executions | **10** |
| Functions deployed | 0 |

This is a new-account limit. It is below the standard 1,000. Quota increase requests are forbidden.

**Implications for AeroGuard v2:**
- Reserved concurrency per-function will not be configured (it would starve other functions from a pool of 10).
- Concurrency is controlled instead by: API Gateway throttling (burst 10, rate 5 rps), strict Lambda timeouts, Step Functions `MaxConcurrency: 1` on fan-out states, and a single hourly outdoor refresh schedule.
- A CloudWatch alarm on `ConcurrentExecutions > 8` will surface any ceiling approach.
- Risk: simultaneous scheduled + API + Step Functions invocations could throttle. Acceptable at dev scale (20 rooms, light testing).

---

## 6. Local Development Tools

| Tool | Version | Status |
|------|---------|--------|
| Node.js | v24.23.0 | ✅ Ready |
| npm | 12.2.3 | ✅ Ready |
| AWS CDK | 2.1151.0 | ✅ Ready |
| AWS CLI | 2.44.3 | ✅ Ready |
| Python | 3.9.6 (system) | ⚠️ See note |
| Git | 2.56.0 | ✅ Ready |
| Docker Desktop | Not installed | ⛔ Required — see Section 7 |
| Kiro IDE | Active (current session) | ✅ Ready |

**Python note:** System Python is 3.9.6. Member 1 (Aahana) owns the Python planner environment. The planned planner container base image is `public.ecr.aws/lambda/python:3.12-arm64`, subject to Member 1's confirmation. Do not modify Member 1's Python environment or dependencies independently.

---

## 7. Docker Installation Requirement

Docker Desktop is required for:
- Building the planner container image (Member 1's Python Lambda).
- `cdk deploy` with container asset Lambdas.
- Local integration testing of the planner Lambda.

**Docker is not installed.** Install Docker Desktop before Phase 4 (CDK stack definition) of AeroGuard v2 deployment.

**Official installation:** https://www.docker.com/products/docker-desktop  
Choose the **Apple Silicon (arm64)** build for this machine (confirmed arm64 architecture).

After installation, verify with:
```bash
docker info
docker run --rm --platform linux/arm64 public.ecr.aws/lambda/python:3.12-arm64 python3 --version
```

Do not install Docker automatically. Confirm Docker is running before proceeding to Phase 4.

---

## 8. AWS MCP Connection Status

**Configuration file:** `~/.kiro/settings/mcp.json`

**Status:** Configured. The `aws-mcp` server entry is present with `AWS_MCP_PROXY_PROFILES=aeroguard-hack`.

```json
{
  "mcpServers": {
    "aws-mcp": {
      "command": "uvx",
      "args": ["mcp-proxy-for-aws-cli@latest", "https://aws-mcp.us-east-1.api.aws/mcp", "--metadata", "INSTALL_SOURCE=aws-cli"],
      "timeout": 100000,
      "transport": "stdio",
      "env": { "AWS_MCP_PROXY_PROFILES": "aeroguard-hack" }
    }
  }
}
```

The MCP server proxies to `us-east-1` (the Agent Toolkit service endpoint). It authenticates using the `aeroguard-hack` profile credentials. A new Kiro session is required for the MCP connection to become active after any config change.

**Available AWS MCP tools (read vs. mutating):**

| Tool | Type |
|------|------|
| `aws___get_presigned_url` | Read |
| `aws___get_regional_availability` | Read |
| `aws___get_tasks` | Read |
| `aws___list_regions` | Read |
| `aws___read_documentation` | Read |
| `aws___retrieve_skill` | Read |
| `aws___search_documentation` | Read |
| `aws___run_script` | **Mutating — executes AWS CLI commands** |

`aws___run_script` can create, modify, and delete AWS resources. It must only be used with the same safeguards as direct AWS CLI calls: profile `aeroguard-hack`, region `ap-south-1`, no deployment commands without explicit approval.

---

## 9. SES Status

| Field | Value |
|-------|-------|
| Region | ap-south-1 |
| Sandbox mode | **Yes** (`ProductionAccessEnabled: false`) |
| Sending enabled | Yes |
| Enforcement status | HEALTHY |
| Daily sending quota | 200 messages |
| Max send rate | 1 message/second |
| Sent last 24 h | 0 |
| Verified identities | **None** |
| Current plan | ESSENTIALS |

**Sandbox mode means SES can only send to and from verified email addresses.**  
No emails will be deliverable until at least one sender and one recipient address are verified.

**How to verify an email address (when ready — do not do this now):**

1. Go to [AWS Console → SES → Verified identities → ap-south-1](https://ap-south-1.console.aws.amazon.com/ses/home?region=ap-south-1#/identities).
2. Choose **Create identity** → **Email address**.
3. Enter the sender address (e.g. `noreply@yourdomain.com` or a Gmail address for testing).
4. AWS sends a verification email. Click the link in that email.
5. Repeat for each recipient address you want to test with.

For the hackathon, verify at minimum: one sender address (the `FROM` address AeroGuard will use) and your own recipient address. Do not request SES production access — sandbox is sufficient for dev and demo.

Do not enable SMS. SMS remains disabled.

---

## 10. Deployment Identity Requirements

### Why root cannot be used for deployment

AWS root credentials have unrestricted account access with no IAM policy boundaries. CDK bootstrap and deploy create and modify IAM roles, S3 buckets, ECR repositories, and CloudFormation stacks. Running this as root violates AWS security best practice and the project's own steering rules.

### Proposed approach: IAM Assume-Role with temporary credentials

Since this account has no IAM Identity Center and no IAM users (managed IAM experience), the safest available mechanism is:

1. Create an IAM role `AeroGuardDeployer` trusted by the root identity.
2. Obtain short-lived temporary credentials via `aws sts assume-role`.
3. All CDK and deployment commands use those temporary credentials (1-hour expiry, max 12 hours).

**This role has not been created yet. Explicit approval is required.**

---

### Proposed trust policy for `AeroGuardDeployer`

```json
{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Sid": "AllowRootToAssume",
      "Effect": "Allow",
      "Principal": {
        "AWS": "arn:aws:iam::709476087672:root"
      },
      "Action": "sts:AssumeRole",
      "Condition": {
        "Bool": {
          "aws:MultiFactorAuthPresent": "true"
        }
      }
    }
  ]
}
```

The `aws:MultiFactorAuthPresent` condition ensures the role can only be assumed from an MFA-authenticated root session.

---

### Proposed least-privilege permissions policy for `AeroGuardDeployer`

The permissions below cover exactly what CDK bootstrap and AeroGuard v2 stack deployment require. Nothing more.

```json
{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Sid": "CDKBootstrap",
      "Effect": "Allow",
      "Action": [
        "cloudformation:CreateStack",
        "cloudformation:DescribeStacks",
        "cloudformation:DescribeStackEvents",
        "cloudformation:GetTemplate",
        "cloudformation:UpdateStack",
        "cloudformation:DeleteStack",
        "cloudformation:ListStacks",
        "s3:CreateBucket",
        "s3:PutBucketVersioning",
        "s3:PutBucketPolicy",
        "s3:PutLifecycleConfiguration",
        "s3:PutEncryptionConfiguration",
        "s3:PutBucketPublicAccessBlock",
        "s3:GetBucketLocation",
        "s3:GetBucketPolicy",
        "s3:GetEncryptionConfiguration",
        "s3:ListBucket",
        "s3:GetObject",
        "s3:PutObject",
        "s3:DeleteObject",
        "ecr:CreateRepository",
        "ecr:DescribeRepositories",
        "ecr:PutLifecyclePolicy",
        "ecr:GetAuthorizationToken",
        "ecr:InitiateLayerUpload",
        "ecr:UploadLayerPart",
        "ecr:CompleteLayerUpload",
        "ecr:PutImage",
        "ecr:BatchCheckLayerAvailability",
        "ecr:BatchGetImage",
        "ecr:GetDownloadUrlForLayer",
        "ecr:DeleteRepository",
        "ssm:GetParameter",
        "ssm:PutParameter"
      ],
      "Resource": "*"
    },
    {
      "Sid": "IAMForCDKRoles",
      "Effect": "Allow",
      "Action": [
        "iam:CreateRole",
        "iam:DeleteRole",
        "iam:AttachRolePolicy",
        "iam:DetachRolePolicy",
        "iam:PutRolePolicy",
        "iam:DeleteRolePolicy",
        "iam:GetRole",
        "iam:GetRolePolicy",
        "iam:ListRolePolicies",
        "iam:ListAttachedRolePolicies",
        "iam:PassRole",
        "iam:TagRole",
        "iam:CreatePolicy",
        "iam:DeletePolicy",
        "iam:GetPolicy",
        "iam:GetPolicyVersion",
        "iam:CreatePolicyVersion",
        "iam:DeletePolicyVersion",
        "iam:ListPolicies"
      ],
      "Resource": "*"
    },
    {
      "Sid": "AeroGuardServices",
      "Effect": "Allow",
      "Action": [
        "lambda:*",
        "dynamodb:CreateTable",
        "dynamodb:DeleteTable",
        "dynamodb:DescribeTable",
        "dynamodb:UpdateTable",
        "dynamodb:ListTables",
        "dynamodb:TagResource",
        "dynamodb:PutTimeToLive",
        "dynamodb:DescribeTimeToLive",
        "apigateway:*",
        "states:CreateStateMachine",
        "states:DeleteStateMachine",
        "states:DescribeStateMachine",
        "states:UpdateStateMachine",
        "states:TagResource",
        "states:ListStateMachines",
        "scheduler:CreateSchedule",
        "scheduler:DeleteSchedule",
        "scheduler:UpdateSchedule",
        "scheduler:GetSchedule",
        "scheduler:ListSchedules",
        "scheduler:CreateScheduleGroup",
        "scheduler:DeleteScheduleGroup",
        "sns:CreateTopic",
        "sns:DeleteTopic",
        "sns:GetTopicAttributes",
        "sns:SetTopicAttributes",
        "sns:Subscribe",
        "sns:Unsubscribe",
        "sns:ListTopics",
        "sns:TagResource",
        "ses:*",
        "ssm:GetParameter",
        "ssm:PutParameter",
        "ssm:DeleteParameter",
        "ssm:DescribeParameters",
        "ssm:AddTagsToResource",
        "logs:CreateLogGroup",
        "logs:DeleteLogGroup",
        "logs:DescribeLogGroups",
        "logs:PutRetentionPolicy",
        "logs:DeleteRetentionPolicy",
        "logs:TagLogGroup",
        "logs:CreateLogDelivery",
        "logs:PutResourcePolicy",
        "cloudwatch:PutMetricAlarm",
        "cloudwatch:DeleteAlarms",
        "cloudwatch:DescribeAlarms",
        "cloudwatch:PutDashboard",
        "cloudwatch:DeleteDashboards",
        "cloudwatch:GetDashboard",
        "cloudwatch:ListDashboards"
      ],
      "Resource": "*"
    },
    {
      "Sid": "DenyForbiddenServices",
      "Effect": "Deny",
      "Action": [
        "bedrock:*",
        "ec2:*",
        "rds:*",
        "secretsmanager:*",
        "kms:CreateKey",
        "kms:ScheduleKeyDeletion",
        "wafv2:*",
        "ce:*"
      ],
      "Resource": "*"
    }
  ]
}
```

**Permissions that can create or delete AWS resources (flagged for awareness):**

- `lambda:*` — create/delete Lambda functions
- `dynamodb:CreateTable` / `DeleteTable` — create/delete DynamoDB tables
- `apigateway:*` — create/delete API Gateway APIs and routes
- `states:CreateStateMachine` / `DeleteStateMachine` — create/delete Step Functions state machines
- `scheduler:CreateSchedule` / `DeleteSchedule` — create/delete EventBridge Scheduler schedules
- `sns:CreateTopic` / `DeleteTopic` — create/delete SNS topics
- `iam:CreateRole` / `DeleteRole` — CDK needs this to create execution roles for Lambda, Step Functions, etc.
- `s3:CreateBucket` — CDK bootstrap creates the asset bucket
- `ecr:CreateRepository` / `DeleteRepository` — CDK bootstrap creates the asset ECR repo
- `cloudformation:CreateStack` / `DeleteStack` / `UpdateStack` — CDK itself

The `DenyForbiddenServices` explicit Deny overrides any Allow for Bedrock, EC2, RDS, Secrets Manager, customer KMS keys, WAF, and Cost Explorer — these cannot be created even if other policies allow them.

---

## 11. Outstanding Blockers

| # | Blocker | Required action | Who |
|---|---------|----------------|-----|
| 1 | Root credentials active | Create `AeroGuardDeployer` IAM role (policy above) | Deon — requires explicit approval |
| 2 | Docker Desktop not installed | Install Docker Desktop (Apple Silicon build) | Deon |
| 3 | No SES verified identities | Verify sender + recipient email in SES console | Deon (before Phase 6 smoke test) |
| 4 | Member 1 Python version confirmation | Confirm `python:3.12-arm64` as planner container base | Aahana (Member 1) |
| 5 | Member 2 frontend repo location | Confirm Amplify/Next.js repo path so infrastructure doesn't overlap | Hazel (Member 2) |

---

## 12. Safe Future Deployment Prerequisites

Before running `cdk bootstrap` or `cdk deploy`:

- [ ] Docker Desktop installed and daemon running
- [ ] `AeroGuardDeployer` IAM role created (approved and created with the policies in Section 10)
- [ ] New AWS CLI profile configured to assume `AeroGuardDeployer` via `sts assume-role`
- [ ] All CDK and AWS CLI deployment commands use the deployer profile, not `aeroguard-hack` (root)
- [ ] `cdk diff` output reviewed and explicitly approved before every deploy
- [ ] At least one SES identity verified (sender address) before Phase 6 smoke test
- [ ] Member 1 confirms Python 3.12 as planner container runtime

---

## Appendix — Repository Structure (as of 2025-06-18)

```
Winter-Hacks/
├── aeroguard/            ← Member 1 (Aahana) — physics engine, Python planner
│   ├── api/              ← Lambda handler boundary (Member 1)
│   ├── schemas/          ← Room, Plan, Forecast contracts (Member 1)
│   ├── physics/
│   ├── simulation/
│   ├── optimisation/
│   ├── confidence/
│   ├── baselines/
│   ├── cli/
│   └── validation/
├── infrastructure/       ← Member 3 (Deon) — CDK stack, scripts, AWS docs
│   └── docs/
│       └── AWS-SETUP-AND-READINESS.md   ← this file
├── reports/              ← validation reports, benchmarks
├── tests/                ← shared test suite
├── data/
├── pyproject.toml
└── README.md
```

The Next.js frontend (Member 2 / Hazel) repo location is not yet confirmed in this repository. To be clarified before Phase 4.
