# Member 3 (Deon) — Dockerfile for AeroGuard v2 planner Lambda (Member 1 / Aahana's code)
#
# This packages the `aeroguard` package and its dependencies as a Lambda container image.
# Base image: AWS Lambda Python 3.12 ARM64 (graviton2).

FROM public.ecr.aws/lambda/python:3.12-arm64

# Set working directory
WORKDIR ${LAMBDA_TASK_ROOT}

# Copy requirements first (layer caching optimization)
COPY requirements.txt ${LAMBDA_TASK_ROOT}/requirements.txt

# Install dependencies
# --no-cache-dir reduces image size
RUN pip install --no-cache-dir -r ${LAMBDA_TASK_ROOT}/requirements.txt

# Copy the aeroguard package source
COPY aeroguard/ ${LAMBDA_TASK_ROOT}/aeroguard/

# Set the Lambda handler entry point
# Member 1's lambda_handler is at aeroguard.api.handler.lambda_handler
CMD ["aeroguard.api.handler.lambda_handler"]
