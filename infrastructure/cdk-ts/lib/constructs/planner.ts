/**
 * Member 3 (Deon) — Planner Lambda construct for AeroGuard v2.
 *
 * The planner Lambda packages Member 1's (Aahana's) `aeroguard` package as a
 * container image. This allows the full set of Python dependencies (numpy, scipy)
 * without hitting the 250 MB Lambda deployment package limit.
 *
 * Configuration
 * -------------
 * - Runtime: Python 3.12 (via container image base)
 * - Architecture: ARM64 (Graviton2 — lower cost)
 * - Memory: 1024 MB (Member 1's planner needs ~700 MB for scipy)
 * - Timeout: 60 seconds (planner typically takes 30-45s for mc_samples=100)
 * - Reserved Concurrency: 5 (cost guard against runaway invocations)
 * - Log retention: 7 days
 *
 * Dockerfile
 * ----------
 * Expected at `../../aeroguard/Dockerfile`:
 *
 *     FROM public.ecr.aws/lambda/python:3.12-arm64
 *     COPY aeroguard/ ${LAMBDA_TASK_ROOT}/aeroguard/
 *     COPY requirements.txt ${LAMBDA_TASK_ROOT}/
 *     RUN pip install --no-cache-dir -r requirements.txt
 *     CMD ["aeroguard.api.handler.lambda_handler"]
 */

import * as cdk from 'aws-cdk-lib';
import * as dynamodb from 'aws-cdk-lib/aws-dynamodb';
import * as lambda from 'aws-cdk-lib/aws-lambda';
import * as logs from 'aws-cdk-lib/aws-logs';
import * as ecr_assets from 'aws-cdk-lib/aws-ecr-assets';
import { Construct } from 'constructs';
declare const __dirname: string;

export interface PlannerConstructProps {
  plansTable: dynamodb.Table;
}

export class PlannerConstruct extends Construct {
  public readonly function: lambda.DockerImageFunction;

  constructor(scope: Construct, id: string, props: PlannerConstructProps) {
    super(scope, id);

    // --- Container image asset ---
    const workspaceRoot = `${__dirname}/../../../../`;
    const dockerImage = new ecr_assets.DockerImageAsset(this, 'PlannerImage', {
      directory: workspaceRoot,
      file: 'aeroguard/Dockerfile',
      platform: ecr_assets.Platform.LINUX_ARM64,
    });

    // --- Lambda function ---
    this.function = new lambda.DockerImageFunction(this, 'PlannerFunction', {
      functionName: 'aeroguard-planner',
      code: lambda.DockerImageCode.fromEcr(dockerImage.repository, {
        tagOrDigest: dockerImage.imageTag,
      }),
      architecture: lambda.Architecture.ARM_64,
      memorySize: 1024,
      timeout: cdk.Duration.seconds(60),
      reservedConcurrentExecutions: 0, // Cost guard
      logRetention: logs.RetentionDays.ONE_WEEK,
      environment: {
        PLANS_TABLE_NAME: props.plansTable.tableName,
      },
      description: 'AeroGuard v2 — planner (Member 1 / Aahana)',
    });

    // Grant DynamoDB write access
    props.plansTable.grantWriteData(this.function);
  }
}