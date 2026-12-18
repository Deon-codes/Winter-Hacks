#!/usr/bin/env bash
#
# AeroGuard v2 Deployment Preflight Check
# Member 3 (Deon)
#
# Validates prerequisites before CDK deployment:
# - Docker daemon operational
# - AWS credentials configured
# - CDK dependencies installed
# - No forbidden resources in synthesized template

set -euo pipefail

WORKSPACE_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
cd "$WORKSPACE_ROOT"

# Color output
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
NC='\033[0m' # No Color

echo "=================================================="
echo "  AeroGuard v2 Deployment Preflight Check"
echo "=================================================="
echo ""

FAILURES=0

# Check 1: Docker daemon
echo -n "✓ Docker daemon... "
if command -v docker >/dev/null 2>&1; then
    if docker info >/dev/null 2>&1; then
        DOCKER_VERSION=$(docker version --format '{{.Server.Version}}' 2>/dev/null || echo "unknown")
        echo -e "${GREEN}OK${NC} (Server version: $DOCKER_VERSION)"
    else
        echo -e "${RED}FAIL${NC} - Docker daemon not running"
        echo "  Hint: Start Docker Desktop application"
        FAILURES=$((FAILURES + 1))
    fi
else
    echo -e "${RED}FAIL${NC} - Docker CLI not found"
    echo "  Hint: Install Docker Desktop from https://www.docker.com/products/docker-desktop"
    FAILURES=$((FAILURES + 1))
fi

# Check 2: AWS credentials
echo -n "✓ AWS credentials... "
if aws sts get-caller-identity --profile aeroguard-hack >/dev/null 2>&1; then
    AWS_ACCOUNT=$(aws sts get-caller-identity --profile aeroguard-hack --query Account --output text 2>/dev/null)
    echo -e "${GREEN}OK${NC} (Account: $AWS_ACCOUNT)"
else
    echo -e "${YELLOW}WARN${NC} - Profile 'aeroguard-hack' not configured or expired"
    echo "  Hint: Run 'aws login' or configure credentials"
    # Not a failure - user might be using default profile
fi

# Check 3: AWS region
echo -n "✓ AWS region... "
EXPECTED_REGION="ap-south-1"
CURRENT_REGION=$(aws configure get region --profile aeroguard-hack 2>/dev/null || echo "none")
if [ "$CURRENT_REGION" = "$EXPECTED_REGION" ]; then
    echo -e "${GREEN}OK${NC} ($CURRENT_REGION)"
elif [ "$CURRENT_REGION" = "none" ]; then
    echo -e "${YELLOW}WARN${NC} - No region configured, will use stack default ($EXPECTED_REGION)"
else
    echo -e "${YELLOW}WARN${NC} - Region is $CURRENT_REGION, stack expects $EXPECTED_REGION"
fi

# Check 4: Node.js and npm
echo -n "✓ Node.js... "
if command -v node >/dev/null 2>&1; then
    NODE_VERSION=$(node --version)
    echo -e "${GREEN}OK${NC} ($NODE_VERSION)"
else
    echo -e "${RED}FAIL${NC} - Node.js not found"
    echo "  Hint: Install Node.js 20+ from https://nodejs.org/"
    FAILURES=$((FAILURES + 1))
fi

echo -n "✓ npm... "
if command -v npm >/dev/null 2>&1; then
    NPM_VERSION=$(npm --version)
    echo -e "${GREEN}OK${NC} (v$NPM_VERSION)"
else
    echo -e "${RED}FAIL${NC} - npm not found"
    FAILURES=$((FAILURES + 1))
fi

# Check 5: TypeScript CDK dependencies
echo -n "✓ CDK dependencies... "
if [ -d "infrastructure/cdk-ts/node_modules" ]; then
    echo -e "${GREEN}OK${NC}"
else
    echo -e "${YELLOW}WARN${NC} - node_modules not found"
    echo "  Hint: Run 'cd infrastructure/cdk-ts && npm install'"
fi

# Check 6: TypeScript compilation
echo -n "✓ TypeScript compilation... "
if [ -f "infrastructure/cdk-ts/lib/aeroguard-stack.js" ]; then
    echo -e "${GREEN}OK${NC}"
else
    echo -e "${YELLOW}WARN${NC} - Compiled JS files not found"
    echo "  Hint: Run 'cd infrastructure/cdk-ts && npm run build'"
fi

# Check 7: Python virtual environment
echo -n "✓ Python venv... "
if [ -d ".venv" ]; then
    if [ -f ".venv/bin/python" ]; then
        PYTHON_VERSION=$(.venv/bin/python --version 2>&1)
        echo -e "${GREEN}OK${NC} ($PYTHON_VERSION)"
    else
        echo -e "${RED}FAIL${NC} - venv exists but Python not found"
        FAILURES=$((FAILURES + 1))
    fi
else
    echo -e "${YELLOW}WARN${NC} - No .venv directory (required for planner Lambda)"
    echo "  Hint: Run 'python3 -m venv .venv && source .venv/bin/activate && pip install -r requirements.txt'"
fi

# Check 8: CDK bootstrap (optional check - doesn't block deployment)
echo -n "✓ CDK bootstrap... "
if aws cloudformation describe-stacks --stack-name CDKToolkit --profile aeroguard-hack >/dev/null 2>&1; then
    echo -e "${GREEN}OK${NC} (CDKToolkit stack exists)"
else
    echo -e "${YELLOW}WARN${NC} - CDKToolkit stack not found"
    echo "  Hint: Run 'npx cdk bootstrap --profile aeroguard-hack' (one-time setup)"
fi

# Check 9: Synthesized template
echo -n "✓ CDK synthesis... "
if [ -f "/tmp/aeroguard-cdk.out/aeroguard-v2-dev.template.json" ]; then
    RESOURCE_COUNT=$(python3 -c "import json; d=json.load(open('/tmp/aeroguard-cdk.out/aeroguard-v2-dev.template.json')); print(len(d.get('Resources', {})))" 2>/dev/null || echo "0")
    echo -e "${GREEN}OK${NC} ($RESOURCE_COUNT resources)"
else
    echo -e "${YELLOW}WARN${NC} - Template not found"
    echo "  Hint: Run 'npx cdk synth' to generate CloudFormation template"
fi

# Check 10: Forbidden resources in template
echo -n "✓ Forbidden resources... "
if [ -f "/tmp/aeroguard-cdk.out/aeroguard-v2-dev.template.json" ]; then
    # Use grep -c which returns 0 if no matches, >0 if matches found
    # Suppress grep error with || true to avoid set -e exit
    FORBIDDEN=$(grep -c "AWS::EC2::NatGateway\|AWS::ElasticLoadBalancingV2::LoadBalancer\|AWS::EC2::Instance\|AWS::RDS::DBInstance\|AWS::RDS::DBCluster" /tmp/aeroguard-cdk.out/aeroguard-v2-dev.template.json || true)
    if [ "$FORBIDDEN" = "0" ] || [ -z "$FORBIDDEN" ]; then
        echo -e "${GREEN}OK${NC} (none found)"
    else
        echo -e "${RED}FAIL${NC} - Found $FORBIDDEN forbidden resource(s)"
        echo "  Forbidden: NAT Gateway, Load Balancer, EC2 Instance, RDS"
        FAILURES=$((FAILURES + 1))
    fi
else
    echo -e "${YELLOW}SKIP${NC} (template not synthesized)"
fi

echo ""
echo "=================================================="
if [ $FAILURES -eq 0 ]; then
    echo -e "${GREEN}✓ All critical checks passed${NC}"
    echo ""
    echo "Ready to deploy:"
    echo "  npx cdk deploy --profile aeroguard-hack"
    echo ""
    exit 0
else
    echo -e "${RED}✗ $FAILURES critical check(s) failed${NC}"
    echo ""
    echo "Fix the issues above before deploying."
    echo ""
    exit 1
fi
