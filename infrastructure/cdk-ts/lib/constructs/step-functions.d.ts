/**
 * Member 3 (Deon) — Step Functions construct for AeroGuard v2.
 *
 * Full Workflow: Plan Generation → Notification → Wait → Reminder
 * ----------------------------------------------------------------
 * 1. RefreshOrRetrieveOutdoorData — Invoke refresh_outdoor Lambda
 * 2. InvokePlanner — Invoke Member 1's planner Lambda
 * 3. StorePlan — Already stored by planner in DynamoDB
 * 4. CompareAgainstPreviousPlan — Read previous plan, check for material changes
 * 5. CheckMaterialChanges — Branch: if no material changes, skip notification
 * 6. CheckQuietHours — Branch: if quiet hours (22:00–07:00), skip notification
 * 7. FormatExplanation — Generate notification text
 * 8. PublishNotification — Invoke notify Lambda (SNS/SES delivery)
 * 9. WaitUntilCloseWindow — Wait until the close-window reminder time
 * 10. RevalidatePlan — Check if plan is still valid (no new plan generated)
 * 11. SendReminder — Send close-window reminder if still relevant
 *
 * This uses STANDARD workflow (not Express) because the Wait state may exceed
 * 5 minutes (Express workflow limit).
 */
import * as dynamodb from 'aws-cdk-lib/aws-dynamodb';
import * as lambda from 'aws-cdk-lib/aws-lambda';
import * as sfn from 'aws-cdk-lib/aws-stepfunctions';
import { Construct } from 'constructs';
export interface StepFunctionsConstructProps {
    plannerFunction: lambda.IFunction;
    notifyFunction: lambda.IFunction;
    refreshOutdoorFunction: lambda.IFunction;
    plansTable: dynamodb.Table;
    roomsTable: dynamodb.Table;
}
export declare class StepFunctionsConstruct extends Construct {
    readonly stateMachine: sfn.StateMachine;
    constructor(scope: Construct, id: string, props: StepFunctionsConstructProps);
}
