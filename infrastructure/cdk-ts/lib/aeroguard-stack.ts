/**
 * Member 3 (Deon) — Main CDK stack for AeroGuard v2.
 *
 * Single stack: aeroguard-v2-dev
 * Region: ap-south-1 (Mumbai)
 *
 * Constructs
 * ----------
 * - DynamoDB tables (Rooms, Outdoor, Plans, Events)
 * - API Gateway HTTP API (REST-style paths, Cognito JWT authorizer in production)
 * - Lambda handlers (put_room, get_plan, feedback, parse_room, refresh_outdoor, notify)
 * - Planner Lambda (container image, calls Member 1's lambda_handler)
 * - Step Functions state machine (STANDARD workflow with Wait state for reminders)
 * - EventBridge Scheduler (hourly outdoor refresh, per-room schedules)
 * - CloudWatch Logs (7-day retention)
 *
 * Cost Safety
 * -----------
 * - DynamoDB: on-demand, no PITR, no KMS, no backups
 * - Lambda: ARM64, reserved concurrency on planner, tight timeouts
 * - API Gateway HTTP (not REST): lower cost per request
 * - Step Functions: STANDARD (pay-per-state-transition, not Express)
 * - EventBridge Scheduler: pay-per-invoke only
 * - Logs: 7-day retention, no cross-account, no KMS
 *
 * All resources use pay-per-use pricing. Free Tier covers dev-scale workload.
 */

import * as cdk from 'aws-cdk-lib';
import { Construct } from 'constructs';
import { DatabaseConstruct } from './constructs/database';
import { PlannerConstruct } from './constructs/planner';
import { LambdasConstruct } from './constructs/lambdas';
import { StepFunctionsConstruct } from './constructs/step-functions';
import { ApiConstruct } from './constructs/api';
import { SchedulerConstruct } from './constructs/scheduler';

export class AeroGuardStack extends cdk.Stack {
  constructor(scope: Construct, id: string, props?: cdk.StackProps) {
    super(scope, id, props);

    // --- DynamoDB Tables ---
    const database = new DatabaseConstruct(this, 'Database');

    // --- Planner Lambda (container image, calls Member 1's code) ---
    const planner = new PlannerConstruct(this, 'Planner', {
      plansTable: database.plansTable,
    });

    // --- Backend Lambdas ---
    const lambdas = new LambdasConstruct(this, 'Lambdas', {
      roomsTable: database.roomsTable,
      outdoorTable: database.outdoorTable,
      plansTable: database.plansTable,
      eventsTable: database.eventsTable,
      plannerFunction: planner.function,
    });

    // --- Step Functions (full workflow with Wait state) ---
    const stepFunctions = new StepFunctionsConstruct(this, 'StepFunctions', {
      plannerFunction: planner.function,
      notifyFunction: lambdas.notifyFunction,
      refreshOutdoorFunction: lambdas.refreshOutdoorFunction,
      plansTable: database.plansTable,
      roomsTable: database.roomsTable,
    });

    // --- API Gateway HTTP API ---
    const api = new ApiConstruct(this, 'Api', {
      putRoomFunction: lambdas.putRoomFunction,
      getPlanFunction: lambdas.getPlanFunction,
      feedbackFunction: lambdas.feedbackFunction,
      parseRoomFunction: lambdas.parseRoomFunction,
      forecastFunction: lambdas.forecastFunction,
      plannerFunction: planner.function,
    });

    // --- EventBridge Scheduler ---
    const scheduler = new SchedulerConstruct(this, 'Scheduler', {
      refreshOutdoorFunction: lambdas.refreshOutdoorFunction,
      stepFunctionsStateMachine: stepFunctions.stateMachine,
    });

    // --- Outputs ---
    new cdk.CfnOutput(this, 'ApiUrl', {
      value: api.httpApi.url || '',
      description: 'AeroGuard v2 API base URL',
    });

    new cdk.CfnOutput(this, 'RoomsTableName', {
      value: database.roomsTable.tableName,
      description: 'DynamoDB Rooms table name',
    });

    new cdk.CfnOutput(this, 'OutdoorTableName', {
      value: database.outdoorTable.tableName,
      description: 'DynamoDB Outdoor table name',
    });

    new cdk.CfnOutput(this, 'PlansTableName', {
      value: database.plansTable.tableName,
      description: 'DynamoDB Plans table name',
    });

    new cdk.CfnOutput(this, 'EventsTableName', {
      value: database.eventsTable.tableName,
      description: 'DynamoDB Events table name',
    });

    new cdk.CfnOutput(this, 'PlannerFunctionName', {
      value: planner.function.functionName,
      description: 'Planner Lambda function name',
    });

    new cdk.CfnOutput(this, 'StateMachineArn', {
      value: stepFunctions.stateMachine.stateMachineArn,
      description: 'Step Functions state machine ARN',
    });

    new cdk.CfnOutput(this, 'SchedulerExecutionRoleArn', {
      value: scheduler.schedulerExecutionRole.roleArn,
      description: 'IAM role ARN for EventBridge Scheduler (per-room schedules)',
    });
  }
}
