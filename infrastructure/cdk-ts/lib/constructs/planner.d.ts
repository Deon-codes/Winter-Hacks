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
import * as dynamodb from 'aws-cdk-lib/aws-dynamodb';
import * as lambda from 'aws-cdk-lib/aws-lambda';
import { Construct } from 'constructs';
export interface PlannerConstructProps {
    plansTable: dynamodb.Table;
}
export declare class PlannerConstruct extends Construct {
    readonly function: lambda.DockerImageFunction;
    constructor(scope: Construct, id: string, props: PlannerConstructProps);
}
