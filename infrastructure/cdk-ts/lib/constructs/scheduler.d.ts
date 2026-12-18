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
import * as iam from 'aws-cdk-lib/aws-iam';
import * as lambda from 'aws-cdk-lib/aws-lambda';
import * as sfn from 'aws-cdk-lib/aws-stepfunctions';
import { Construct } from 'constructs';
export interface SchedulerConstructProps {
    refreshOutdoorFunction: lambda.IFunction;
    stepFunctionsStateMachine: sfn.StateMachine;
}
export declare class SchedulerConstruct extends Construct {
    readonly schedulerExecutionRole: iam.Role;
    constructor(scope: Construct, id: string, props: SchedulerConstructProps);
}
