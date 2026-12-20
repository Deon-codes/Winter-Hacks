/**
 * Member 3 (Deon) — Lambda functions construct for AeroGuard v2 backend handlers.
 *
 * Functions
 * ---------
 * - put_room: POST /rooms, PUT /rooms/{id} (256 MB, 10s timeout)
 * - get_plan: GET /rooms/{id}/plan (256 MB, 10s timeout)
 * - feedback: POST /rooms/{id}/feedback (256 MB, 10s timeout)
 * - parse_room: POST /rooms/parse (256 MB, 10s timeout)
 * - refresh_outdoor: EventBridge hourly trigger (256 MB, 30s timeout)
 * - notify: Step Functions notification delivery (256 MB, 10s timeout)
 *
 * All functions use:
 * - Python 3.12 runtime
 * - ARM64 architecture (Graviton2 — lower cost)
 * - 7-day CloudWatch log retention
 */

import * as cdk from 'aws-cdk-lib';
import * as dynamodb from 'aws-cdk-lib/aws-dynamodb';
import * as iam from 'aws-cdk-lib/aws-iam';
import * as lambda from 'aws-cdk-lib/aws-lambda';
import * as logs from 'aws-cdk-lib/aws-logs';
import * as path from 'path';
import { Construct } from 'constructs';

export interface LambdasConstructProps {
  roomsTable: dynamodb.Table;
  outdoorTable: dynamodb.Table;
  plansTable: dynamodb.Table;
  eventsTable: dynamodb.Table;
  plannerFunction: lambda.IFunction;
}

export class LambdasConstruct extends Construct {
  public readonly putRoomFunction: lambda.Function;
  public readonly getPlanFunction: lambda.Function;
  public readonly feedbackFunction: lambda.Function;
  public readonly parseRoomFunction: lambda.Function;
  public readonly refreshOutdoorFunction: lambda.Function;
  public readonly notifyFunction: lambda.Function;
  public readonly forecastFunction: lambda.Function;

  constructor(scope: Construct, id: string, props: LambdasConstructProps) {
    super(scope, id);

    const commonEnv = {
      ROOMS_TABLE_NAME: props.roomsTable.tableName,
      OUTDOOR_TABLE_NAME: props.outdoorTable.tableName,
      PLANS_TABLE_NAME: props.plansTable.tableName,
      EVENTS_TABLE_NAME: props.eventsTable.tableName,
      PLANNER_FUNCTION_NAME: props.plannerFunction.functionName,
    };

    // Shared Lambda code asset (from workspace root, excluding infrastructure/cdk-ts)
    // Use path.resolve to compute workspace root relative to this file
    // __dirname is infrastructure/cdk-ts/lib/constructs, so ../../../.. gets to workspace root
    const lambdaCode = lambda.Code.fromAsset(path.resolve(__dirname, '../../../..'), {
      followSymlinks: cdk.SymlinkFollowMode.NEVER,
      exclude: [
        'infrastructure/cdk-ts',
        'infrastructure/cdk-ts/**',
        'mobile',
        'mobile/**',
        '.git',
        '.git/**',
        '.venv',
        '.venv/**',
        'tests',
        'tests/**',
        '__pycache__',
        '**/__pycache__',
        '**/__pycache__/**',
        '**/*.pyc',
        '.pytest_cache',
        '.pytest_cache/**',
        '.hypothesis',
        '.hypothesis/**',
        '*.egg-info',
        '*.egg-info/**',
        'reports',
        'reports/**',
        'data',
        'data/**',
        '.github',
        '.github/**',
        'node_modules',
        'node_modules/**',
        'cdk.out',
        'cdk.out/**',
      ],
      ignoreMode: cdk.IgnoreMode.GIT,
    });

    // --- put_room (API handler: 256 MB, 10s) ---
    this.putRoomFunction = new lambda.Function(this, 'PutRoomFunction', {
      functionName: 'aeroguard-put-room',
      runtime: lambda.Runtime.PYTHON_3_12,
      architecture: lambda.Architecture.ARM_64,
      memorySize: 256,
      timeout: cdk.Duration.seconds(10),
      code: lambdaCode,
      handler: 'infrastructure.backend.handlers.put_room.handler',
      description: 'AeroGuard v2 — PUT /rooms (create/update room profile)',
      environment: commonEnv,
      logRetention: logs.RetentionDays.ONE_WEEK,
    });
    props.roomsTable.grantReadWriteData(this.putRoomFunction);

    // --- get_plan (API handler: 256 MB, 10s) ---
    this.getPlanFunction = new lambda.Function(this, 'GetPlanFunction', {
      functionName: 'aeroguard-get-plan',
      runtime: lambda.Runtime.PYTHON_3_12,
      architecture: lambda.Architecture.ARM_64,
      memorySize: 256,
      timeout: cdk.Duration.seconds(10),
      code: lambdaCode,
      handler: 'infrastructure.backend.handlers.get_plan.handler',
      description: 'AeroGuard v2 — GET /rooms/{id}/plan',
      environment: commonEnv,
      logRetention: logs.RetentionDays.ONE_WEEK,
    });
    props.roomsTable.grantReadData(this.getPlanFunction);
    props.plansTable.grantReadData(this.getPlanFunction);

    // --- feedback (API handler: 256 MB, 10s) ---
    this.feedbackFunction = new lambda.Function(this, 'FeedbackFunction', {
      functionName: 'aeroguard-feedback',
      runtime: lambda.Runtime.PYTHON_3_12,
      architecture: lambda.Architecture.ARM_64,
      memorySize: 256,
      timeout: cdk.Duration.seconds(10),
      code: lambdaCode,
      handler: 'infrastructure.backend.handlers.feedback.handler',
      description: 'AeroGuard v2 — POST /rooms/{id}/feedback',
      environment: commonEnv,
      logRetention: logs.RetentionDays.ONE_WEEK,
    });
    props.roomsTable.grantReadData(this.feedbackFunction);
    props.eventsTable.grantWriteData(this.feedbackFunction);

    // --- parse_room (API handler: 256 MB, 10s) ---
    this.parseRoomFunction = new lambda.Function(this, 'ParseRoomFunction', {
      functionName: 'aeroguard-parse-room',
      runtime: lambda.Runtime.PYTHON_3_12,
      architecture: lambda.Architecture.ARM_64,
      memorySize: 256,
      timeout: cdk.Duration.seconds(10),
      code: lambdaCode,
      handler: 'infrastructure.backend.handlers.parse_room.handler',
      description: 'AeroGuard v2 — POST /rooms/parse (deterministic keyword extraction)',
      environment: commonEnv,
      logRetention: logs.RetentionDays.ONE_WEEK,
    });
    // parse_room does not access DynamoDB — pure function

    // --- refresh_outdoor (EventBridge handler: 256 MB, 30s) ---
    this.refreshOutdoorFunction = new lambda.Function(this, 'RefreshOutdoorFunction', {
      functionName: 'aeroguard-refresh-outdoor',
      runtime: lambda.Runtime.PYTHON_3_12,
      architecture: lambda.Architecture.ARM_64,
      memorySize: 256,
      timeout: cdk.Duration.seconds(30),
      code: lambdaCode,
      handler: 'infrastructure.backend.handlers.refresh_outdoor.handler',
      description: 'AeroGuard v2 — EventBridge hourly outdoor refresh',
      environment: commonEnv,
      logRetention: logs.RetentionDays.ONE_WEEK,
    });
    props.roomsTable.grantReadData(this.refreshOutdoorFunction);
    props.outdoorTable.grantReadWriteData(this.refreshOutdoorFunction);

    // --- notify (Step Functions handler: 256 MB, 10s) ---
    this.notifyFunction = new lambda.Function(this, 'NotifyFunction', {
      functionName: 'aeroguard-notify',
      runtime: lambda.Runtime.PYTHON_3_12,
      architecture: lambda.Architecture.ARM_64,
      memorySize: 256,
      timeout: cdk.Duration.seconds(10),
      code: lambdaCode,
      handler: 'infrastructure.backend.handlers.notify.handler',
      description: 'AeroGuard v2 — Step Functions notification delivery',
      environment: commonEnv,
      logRetention: logs.RetentionDays.ONE_WEEK,
    });
    props.roomsTable.grantReadData(this.notifyFunction);
    props.eventsTable.grantWriteData(this.notifyFunction);

    // Grant SES SendEmail permission to notify Lambda
    this.notifyFunction.addToRolePolicy(
      new iam.PolicyStatement({
        effect: iam.Effect.ALLOW,
        actions: ['ses:SendEmail', 'ses:SendRawEmail'],
        resources: ['*'],
      }),
    );

    // --- forecast (API handler: 256 MB, 15s) ---
    this.forecastFunction = new lambda.Function(this, 'ForecastFunction', {
      functionName: 'aeroguard-forecast',
      runtime: lambda.Runtime.PYTHON_3_12,
      architecture: lambda.Architecture.ARM_64,
      memorySize: 256,
      timeout: cdk.Duration.seconds(15),
      code: lambdaCode,
      handler: 'infrastructure.backend.handlers.forecast.handler',
      description: 'AeroGuard v2 — GET /forecast (Open-Meteo weather proxy)',
      environment: commonEnv,
      logRetention: logs.RetentionDays.ONE_WEEK,
    });
    // forecast does not access DynamoDB — only calls Open-Meteo API
  }
}
