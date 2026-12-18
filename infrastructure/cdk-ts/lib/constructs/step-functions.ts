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

import * as cdk from 'aws-cdk-lib';
import * as dynamodb from 'aws-cdk-lib/aws-dynamodb';
import * as lambda from 'aws-cdk-lib/aws-lambda';
import * as logs from 'aws-cdk-lib/aws-logs';
import * as sfn from 'aws-cdk-lib/aws-stepfunctions';
import * as tasks from 'aws-cdk-lib/aws-stepfunctions-tasks';
import { Construct } from 'constructs';

export interface StepFunctionsConstructProps {
  plannerFunction: lambda.IFunction;
  notifyFunction: lambda.IFunction;
  refreshOutdoorFunction: lambda.IFunction;
  plansTable: dynamodb.Table;
  roomsTable: dynamodb.Table;
}

export class StepFunctionsConstruct extends Construct {
  public readonly stateMachine: sfn.StateMachine;

  constructor(scope: Construct, id: string, props: StepFunctionsConstructProps) {
    super(scope, id);

    // --- Step 1: Refresh or retrieve outdoor data ---
    const refreshOutdoorTask = new tasks.LambdaInvoke(this, 'RefreshOrRetrieveOutdoorData', {
      lambdaFunction: props.refreshOutdoorFunction,
      payload: sfn.TaskInput.fromObject({
        'room_id.$': '$.room_id',
        'owner_id.$': '$.owner_id',
      }),
      resultPath: '$.outdoorResult',
      retryOnServiceExceptions: false,
    });

    // --- Step 2: Invoke planner ---
    const plannerTask = new tasks.LambdaInvoke(this, 'InvokePlanner', {
      lambdaFunction: props.plannerFunction,
      payload: sfn.TaskInput.fromObject({
        'room_id.$': '$.room_id',
        'owner_id.$': '$.owner_id',
        'reference_time.$': '$.reference_time',
      }),
      resultPath: '$.plannerResult',
      retryOnServiceExceptions: false,
    });

    // --- Step 3: Compare against previous plan ---
    // Read the previous plan from DynamoDB and check for material changes.
    // Material changes: different window opening/closing times by >30 minutes,
    // or significant metric differences (>10% energy, >15 min CO2 exposure).
    const comparePlanTask = new tasks.DynamoGetItem(this, 'CompareAgainstPreviousPlan', {
      table: props.plansTable,
      key: {
        PK: tasks.DynamoAttributeValue.fromString(sfn.JsonPath.format('ROOM#{}', sfn.JsonPath.stringAt('$.room_id'))),
        SK: tasks.DynamoAttributeValue.fromString('PLAN#LATEST'),
      },
      resultPath: '$.previousPlan',
    }).addCatch(new sfn.Pass(this, 'NoPreviousPlan', {
      resultPath: '$.previousPlan',
      result: sfn.Result.fromObject({ Item: null }),
    }), {
      errors: ['DynamoDB.ItemNotFoundException'],
    });

    // --- Step 4: Check material changes ---
    // If no material changes, skip notification and go directly to success.
    const materialChangePass = new sfn.Pass(this, 'MaterialChangeDetected');

    const checkMaterialChangesChoice = new sfn.Choice(this, 'CheckMaterialChanges')
      .when(
        sfn.Condition.or(
          sfn.Condition.isNotPresent('$.previousPlan.Item'),
          sfn.Condition.booleanEquals('$.plannerResult.Payload.material_change', true),
        ),
        materialChangePass,
      )
      .otherwise(new sfn.Succeed(this, 'SkipNotificationDueToNoChange'));

    // --- Step 5: Check quiet hours ---
    // If current time is in quiet hours (22:00–07:00 local time), skip notification.
    const quietHoursPass = new sfn.Pass(this, 'NotInQuietHours');

    const checkQuietHoursChoice = new sfn.Choice(this, 'CheckQuietHours')
      .when(
        sfn.Condition.booleanEquals('$.plannerResult.Payload.in_quiet_hours', true),
        new sfn.Succeed(this, 'SkipNotificationDueToQuietHours'),
      )
      .otherwise(quietHoursPass);

    // --- Step 6: Format explanation & Publish notification ---
    const notifyTask = new tasks.LambdaInvoke(this, 'PublishNotification', {
      lambdaFunction: props.notifyFunction,
      payload: sfn.TaskInput.fromObject({
        'room_id.$': '$.room_id',
        'owner_id.$': '$.owner_id',
        'plan.$': '$.plannerResult.Payload.plan',
        'generated_at.$': '$.plannerResult.Payload.generated_at',
      }),
      resultPath: '$.notifyResult',
    });

    // --- Step 7: Wait until close-window reminder ---
    // Extract the close_time from the plan and wait until that time.
    // For a typical plan, this might be 4–8 hours after the open_time.
    const waitTask = new sfn.Wait(this, 'WaitUntilCloseWindow', {
      time: sfn.WaitTime.timestampPath('$.plannerResult.Payload.plan.close_time_iso'),
    });

    // --- Step 8: Revalidate plan ---
    // Check if the current plan is still the latest plan. If a new plan was
    // generated while we were waiting, skip the reminder.
    const revalidatePlanTask = new tasks.DynamoGetItem(this, 'RevalidatePlan', {
      table: props.plansTable,
      key: {
        PK: tasks.DynamoAttributeValue.fromString(sfn.JsonPath.format('ROOM#{}', sfn.JsonPath.stringAt('$.room_id'))),
        SK: tasks.DynamoAttributeValue.fromString('PLAN#LATEST'),
      },
      resultPath: '$.currentPlan',
    });

    // --- Step 9: Check if plan is still current ---
    const planStillCurrentPass = new sfn.Pass(this, 'PlanStillCurrent');

    const checkPlanCurrentChoice = new sfn.Choice(this, 'CheckIfPlanIsCurrent')
      .when(
        sfn.Condition.stringEquals(
          '$.currentPlan.Item.plan_id.S',
          sfn.JsonPath.stringAt('$.plannerResult.Payload.plan.id'),
        ),
        planStillCurrentPass,
      )
      .otherwise(new sfn.Succeed(this, 'PlanSupersededSkipReminder'));

    // --- Step 10: Send reminder ---
    const reminderTask = new tasks.LambdaInvoke(this, 'SendReminder', {
      lambdaFunction: props.notifyFunction,
      payload: sfn.TaskInput.fromObject({
        'room_id.$': '$.room_id',
        'owner_id.$': '$.owner_id',
        'plan.$': '$.plannerResult.Payload.plan',
        'generated_at.$': '$.plannerResult.Payload.generated_at',
        reminder: true,
        message: 'Reminder: Close your windows now to maintain indoor air quality.',
      }),
      resultPath: '$.reminderResult',
    });

    // --- Success state ---
    const successState = new sfn.Succeed(this, 'WorkflowComplete');

    // --- Failure states ---
    const plannerFailState = new sfn.Fail(this, 'PlanGenerationFailed', {
      cause: 'Planner invocation failed',
      error: 'PlannerError',
    });

    const notifyFailState = new sfn.Fail(this, 'NotificationFailed', {
      cause: 'Notification delivery failed',
      error: 'NotifyError',
    });

    // --- Add error handling to tasks ---
    refreshOutdoorTask.addCatch(plannerFailState, {
      errors: ['States.ALL'],
      resultPath: '$.error'
    });

    plannerTask.addCatch(plannerFailState, {
      errors: ['States.ALL'],
      resultPath: '$.error'
    });

    notifyTask.addCatch(notifyFailState, {
      errors: ['States.ALL'],
      resultPath: '$.error'
    });

    // --- Chain the workflow ---
    const definition = refreshOutdoorTask
      .next(plannerTask)
      .next(comparePlanTask)
      .next(checkMaterialChangesChoice);

    // Connect material change detection to quiet hours check
    materialChangePass.next(checkQuietHoursChoice);

    // Connect quiet hours check to notification
    quietHoursPass.next(notifyTask);

    // Connect notification to wait
    notifyTask.next(waitTask);

    // Connect wait to revalidation
    waitTask.next(revalidatePlanTask);

    // Connect revalidation to plan current check
    revalidatePlanTask.next(checkPlanCurrentChoice);

    // Connect plan current check to reminder
    planStillCurrentPass.next(reminderTask);

    // Connect reminder to success
    reminderTask.next(successState);

    // --- CloudWatch log group ---
    const logGroup = new logs.LogGroup(this, 'StateMachineLogGroup', {
      logGroupName: '/aws/vendedlogs/states/aeroguard-planner-notify',
      retention: logs.RetentionDays.ONE_WEEK,
      removalPolicy: cdk.RemovalPolicy.DESTROY,
    });

    // --- State machine (STANDARD, not Express) ---
    this.stateMachine = new sfn.StateMachine(this, 'PlannerNotifyStateMachine', {
      stateMachineName: 'aeroguard-planner-notify',
      definitionBody: sfn.DefinitionBody.fromChainable(definition),
      stateMachineType: sfn.StateMachineType.STANDARD, // Changed from Express to Standard
      logs: {
        destination: logGroup,
        level: sfn.LogLevel.ALL,
      },
      tracingEnabled: false, // X-Ray tracing disabled for cost saving
    });

    // Grant DynamoDB read access to the state machine execution role
    props.plansTable.grantReadData(this.stateMachine);
    props.roomsTable.grantReadData(this.stateMachine);
  }
}
