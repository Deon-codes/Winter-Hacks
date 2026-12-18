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
import * as dynamodb from 'aws-cdk-lib/aws-dynamodb';
import * as lambda from 'aws-cdk-lib/aws-lambda';
import { Construct } from 'constructs';
export interface LambdasConstructProps {
    roomsTable: dynamodb.Table;
    outdoorTable: dynamodb.Table;
    plansTable: dynamodb.Table;
    eventsTable: dynamodb.Table;
    plannerFunction: lambda.IFunction;
}
export declare class LambdasConstruct extends Construct {
    readonly putRoomFunction: lambda.Function;
    readonly getPlanFunction: lambda.Function;
    readonly feedbackFunction: lambda.Function;
    readonly parseRoomFunction: lambda.Function;
    readonly refreshOutdoorFunction: lambda.Function;
    readonly notifyFunction: lambda.Function;
    readonly forecastFunction: lambda.Function;
    constructor(scope: Construct, id: string, props: LambdasConstructProps);
}
