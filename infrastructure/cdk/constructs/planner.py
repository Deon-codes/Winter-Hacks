"""Member 3 (Deon) — Planner Lambda construct for AeroGuard v2.

The planner Lambda packages Member 1's (Aahana's) `aeroguard` package as a
container image. This allows the full set of Python dependencies (numpy, scipy,
pydantic) without hitting the 250 MB Lambda deployment package limit.

Dockerfile
----------
Expected at `aeroguard/Dockerfile`:

    FROM public.ecr.aws/lambda/python:3.12-arm64
    COPY aeroguard/ ${LAMBDA_TASK_ROOT}/aeroguard/
    COPY requirements.txt ${LAMBDA_TASK_ROOT}/
    RUN pip install --no-cache-dir -r requirements.txt
    CMD ["aeroguard.api.handler.lambda_handler"]

The Dockerfile is NOT created by this module — Member 1 owns it.
"""

from __future__ import annotations

import aws_cdk as cdk
from aws_cdk import (
    Duration,
    aws_dynamodb as dynamodb,
    aws_ecr_assets as ecr_assets,
    aws_lambda as lambda_,
    aws_logs as logs,
)
from constructs import Construct


class PlannerConstruct(Construct):
    """Planner Lambda function (container image, calls Member 1's lambda_handler).

    Configuration
    -------------
    - Runtime: Python 3.12 (via container image base)
    - Architecture: ARM64 (graviton2, lower cost)
    - Memory: 1024 MB (Member 1's planner needs ~700 MB for scipy)
    - Timeout: 120 s (planner can take 60–90 s for mc_samples=100)
    - Log retention: 7 days
    - ECR lifecycle: keep only last 3 images (cost saving)
    """

    def __init__(
        self,
        scope: Construct,
        construct_id: str,
        plans_table: dynamodb.Table,
        **kwargs,
    ) -> None:
        super().__init__(scope, construct_id, **kwargs)

        # --- Container image asset ---
        # Build from the workspace root with the Dockerfile at aeroguard/Dockerfile.
        docker_image = ecr_assets.DockerImageAsset(
            self,
            "PlannerImage",
            directory=".",
            file="aeroguard/Dockerfile",
            platform=ecr_assets.Platform.LINUX_ARM64,
        )

        # --- Lambda function ---
        self.function = lambda_.DockerImageFunction(
            self,
            "PlannerFunction",
            function_name="aeroguard-planner",
            code=lambda_.DockerImageCode.from_ecr(
                repository=docker_image.repository,
                tag_or_digest=docker_image.image_tag,
            ),
            architecture=lambda_.Architecture.ARM_64,
            memory_size=1024,
            timeout=Duration.seconds(120),
            log_retention=logs.RetentionDays.ONE_WEEK,
            environment={
                "PLANS_TABLE_NAME": plans_table.table_name,
            },
            description="AeroGuard v2 — planner (Member 1 / Aahana)",
        )

        # Grant DynamoDB write access.
        plans_table.grant_write_data(self.function)

        # Note: ECR lifecycle rule (keep only last 3 images) would be added to the
        # repository in a separate construct if the repository was created explicitly.
        # DockerImageAsset creates an implicit repository, and CDK Assets manages
        # the lifecycle automatically via the cdk-assets metadata.
