/**
 * Member 3 (Deon) — EventBridge Scheduler construct for AeroGuard v2.
 *
 * Static Schedule
 * ---------------
 * - Hourly outdoor weather refresh (top of every hour)
 * - Target: refresh_outdoor Lambda
 *
 * Dynamic Schedules (created by backend API, not CDK)
 * ---------------------------------------------------
 * - Per-room schedules for plan generation (tonight 21:00, morning from wake_time)
 * - Target: Step Functions state machine
 * - IAM role created here, used by backend API to invoke Step Functions
 */

import * as cdk from 'aws-cdk-lib';
import * as events from 'aws-cdk-lib/aws-events';
import * as targets from 'aws-cdk-lib/aws-events-targets';
import * as iam from 'aws-cdk-lib/aws-iam';
import * as lambda from 'aws-cdk-lib/aws-lambda';
import * as sfn from 'aws-cdk-lib/aws-stepfunctions';
import { Construct } from 'constructs';

export interface SchedulerConstructProps {
  refreshOutdoorFunction: lambda.IFunction;
  stepFunctionsStateMachine: sfn.StateMachine;
}

export class SchedulerConstruct extends Construct {
  public readonly schedulerExecutionRole: iam.Role;

  constructor(scope: Construct, id: string, props: SchedulerConstructProps) {
    super(scope, id);

    // --- Static Schedule: Hourly outdoor refresh ---
    const hourlyRule = new events.Rule(this, 'HourlyOutdoorRefresh', {
      ruleName: 'aeroguard-outdoor-refresh-hourly',
      description: 'AeroGuard v2 — hourly weather forecast refresh (top of every hour)',
      schedule: events.Schedule.cron({ minute: '0' }), // 0 * * * * (top of every hour)
    });

    hourlyRule.addTarget(new targets.LambdaFunction(props.refreshOutdoorFunction));

    // --- IAM role for dynamic per-room schedules ---
    // The backend API creates EventBridge Scheduler schedules dynamically.
    // Those schedules need permission to invoke Step Functions.
    this.schedulerExecutionRole = new iam.Role(this, 'SchedulerExecutionRole', {
      roleName: 'aeroguard-scheduler-execution',
      assumedBy: new iam.ServicePrincipal('scheduler.amazonaws.com'),
      description: 'AeroGuard v2 — EventBridge Scheduler execution role for per-room plan generation',
    });

    // Grant permission to invoke the state machine
    props.stepFunctionsStateMachine.grantStartExecution(this.schedulerExecutionRole);
  }
}
