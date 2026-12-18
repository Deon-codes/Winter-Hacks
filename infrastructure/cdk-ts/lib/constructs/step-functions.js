"use strict";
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
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __importStar = (this && this.__importStar) || (function () {
    var ownKeys = function(o) {
        ownKeys = Object.getOwnPropertyNames || function (o) {
            var ar = [];
            for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) ar[ar.length] = k;
            return ar;
        };
        return ownKeys(o);
    };
    return function (mod) {
        if (mod && mod.__esModule) return mod;
        var result = {};
        if (mod != null) for (var k = ownKeys(mod), i = 0; i < k.length; i++) if (k[i] !== "default") __createBinding(result, mod, k[i]);
        __setModuleDefault(result, mod);
        return result;
    };
})();
Object.defineProperty(exports, "__esModule", { value: true });
exports.StepFunctionsConstruct = void 0;
const cdk = __importStar(require("aws-cdk-lib"));
const logs = __importStar(require("aws-cdk-lib/aws-logs"));
const sfn = __importStar(require("aws-cdk-lib/aws-stepfunctions"));
const tasks = __importStar(require("aws-cdk-lib/aws-stepfunctions-tasks"));
const constructs_1 = require("constructs");
class StepFunctionsConstruct extends constructs_1.Construct {
    stateMachine;
    constructor(scope, id, props) {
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
            .when(sfn.Condition.or(sfn.Condition.isNotPresent('$.previousPlan.Item'), sfn.Condition.booleanEquals('$.plannerResult.Payload.material_change', true)), materialChangePass)
            .otherwise(new sfn.Succeed(this, 'SkipNotificationDueToNoChange'));
        // --- Step 5: Check quiet hours ---
        // If current time is in quiet hours (22:00–07:00 local time), skip notification.
        const quietHoursPass = new sfn.Pass(this, 'NotInQuietHours');
        const checkQuietHoursChoice = new sfn.Choice(this, 'CheckQuietHours')
            .when(sfn.Condition.booleanEquals('$.plannerResult.Payload.in_quiet_hours', true), new sfn.Succeed(this, 'SkipNotificationDueToQuietHours'))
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
            .when(sfn.Condition.stringEquals('$.currentPlan.Item.plan_id.S', sfn.JsonPath.stringAt('$.plannerResult.Payload.plan.id')), planStillCurrentPass)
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
exports.StepFunctionsConstruct = StepFunctionsConstruct;
//# sourceMappingURL=data:application/json;base64,eyJ2ZXJzaW9uIjozLCJmaWxlIjoic3RlcC1mdW5jdGlvbnMuanMiLCJzb3VyY2VSb290IjoiIiwic291cmNlcyI6WyJzdGVwLWZ1bmN0aW9ucy50cyJdLCJuYW1lcyI6W10sIm1hcHBpbmdzIjoiO0FBQUE7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7R0FtQkc7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7OztBQUVILGlEQUFtQztBQUduQywyREFBNkM7QUFDN0MsbUVBQXFEO0FBQ3JELDJFQUE2RDtBQUM3RCwyQ0FBdUM7QUFVdkMsTUFBYSxzQkFBdUIsU0FBUSxzQkFBUztJQUNuQyxZQUFZLENBQW1CO0lBRS9DLFlBQVksS0FBZ0IsRUFBRSxFQUFVLEVBQUUsS0FBa0M7UUFDMUUsS0FBSyxDQUFDLEtBQUssRUFBRSxFQUFFLENBQUMsQ0FBQztRQUVqQixtREFBbUQ7UUFDbkQsTUFBTSxrQkFBa0IsR0FBRyxJQUFJLEtBQUssQ0FBQyxZQUFZLENBQUMsSUFBSSxFQUFFLDhCQUE4QixFQUFFO1lBQ3RGLGNBQWMsRUFBRSxLQUFLLENBQUMsc0JBQXNCO1lBQzVDLE9BQU8sRUFBRSxHQUFHLENBQUMsU0FBUyxDQUFDLFVBQVUsQ0FBQztnQkFDaEMsV0FBVyxFQUFFLFdBQVc7Z0JBQ3hCLFlBQVksRUFBRSxZQUFZO2FBQzNCLENBQUM7WUFDRixVQUFVLEVBQUUsaUJBQWlCO1lBQzdCLHdCQUF3QixFQUFFLEtBQUs7U0FDaEMsQ0FBQyxDQUFDO1FBRUgsaUNBQWlDO1FBQ2pDLE1BQU0sV0FBVyxHQUFHLElBQUksS0FBSyxDQUFDLFlBQVksQ0FBQyxJQUFJLEVBQUUsZUFBZSxFQUFFO1lBQ2hFLGNBQWMsRUFBRSxLQUFLLENBQUMsZUFBZTtZQUNyQyxPQUFPLEVBQUUsR0FBRyxDQUFDLFNBQVMsQ0FBQyxVQUFVLENBQUM7Z0JBQ2hDLFdBQVcsRUFBRSxXQUFXO2dCQUN4QixZQUFZLEVBQUUsWUFBWTtnQkFDMUIsa0JBQWtCLEVBQUUsa0JBQWtCO2FBQ3ZDLENBQUM7WUFDRixVQUFVLEVBQUUsaUJBQWlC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RUFBRSxHQUFHLENBQUMsY0FBYyxDQUFDLGFBQWEsQ0FBQyxVQUFVLENBQUM7WUFDNUQsZ0JBQWdCLEVBQUUsR0FBRyxDQUFDLGdCQUFnQixDQUFDLFFBQVEsRUFBRSxtQ0FBbUM7WUFDcEYsSUFBSSxFQUFFO2dCQUNKLFdBQVcsRUFBRSxRQUFRO2dCQUNyQixLQUFLLEVBQUUsR0FBRyxDQUFDLFFBQVEsQ0FBQyxHQUFHO2FBQ3hCO1lBQ0QsY0FBYyxFQUFFLEtBQUssRUFBRSx5Q0FBeUM7U0FDakUsQ0FBQyxDQUFDO1FBRUgsaUVBQWlFO1FBQ2pFLEtBQUssQ0FBQyxVQUFVLENBQUMsYUFBYSxDQUFDLElBQUksQ0FBQyxZQUFZLENBQUMsQ0FBQztRQUNsRCxLQUFLLENBQUMsVUFBVSxDQUFDLGFBQWEsQ0FBQyxJQUFJLENBQUMsWUFBWSxDQUFDLENBQUM7SUFDcEQsQ0FBQztDQUNGO0FBbE5ELHdEQWtOQyIsInNvdXJjZXNDb250ZW50IjpbIi8qKlxuICogTWVtYmVyIDMgKERlb24pIOKAlCBTdGVwIEZ1bmN0aW9ucyBjb25zdHJ1Y3QgZm9yIEFlcm9HdWFyZCB2Mi5cbiAqXG4gKiBGdWxsIFdvcmtmbG93OiBQbGFuIEdlbmVyYXRpb24g4oaSIE5vdGlmaWNhdGlvbiDihpIgV2FpdCDihpIgUmVtaW5kZXJcbiAqIC0tLS0tLS0tLS0tLS0tLS0tLS0tLS0tLS0tLS0tLS0tLS0tLS0tLS0tLS0tLS0tLS0tLS0tLS0tLS0tLS0tLS1cbiAqIDEuIFJlZnJlc2hPclJldHJpZXZlT3V0ZG9vckRhdGEg4oCUIEludm9rZSByZWZyZXNoX291dGRvb3IgTGFtYmRhXG4gKiAyLiBJbnZva2VQbGFubmVyIOKAlCBJbnZva2UgTWVtYmVyIDEncyBwbGFubmVyIExhbWJkYVxuICogMy4gU3RvcmVQbGFuIOKAlCBBbHJlYWR5IHN0b3JlZCBieSBwbGFubmVyIGluIER5bmFtb0RCXG4gKiA0LiBDb21wYXJlQWdhaW5zdFByZXZpb3VzUGxhbiDigJQgUmVhZCBwcmV2aW91cyBwbGFuLCBjaGVjayBmb3IgbWF0ZXJpYWwgY2hhbmdlc1xuICogNS4gQ2hlY2tNYXRlcmlhbENoYW5nZXMg4oCUIEJyYW5jaDogaWYgbm8gbWF0ZXJpYWwgY2hhbmdlcywgc2tpcCBub3RpZmljYXRpb25cbiAqIDYuIENoZWNrUXVpZXRIb3VycyDigJQgQnJhbmNoOiBpZiBxdWlldCBob3VycyAoMjI6MDDigJMwNzowMCksIHNraXAgbm90aWZpY2F0aW9uXG4gKiA3LiBGb3JtYXRFeHBsYW5hdGlvbiDigJQgR2VuZXJhdGUgbm90aWZpY2F0aW9uIHRleHRcbiAqIDguIFB1Ymxpc2hOb3RpZmljYXRpb24g4oCUIEludm9rZSBub3RpZnkgTGFtYmRhIChTTlMvU0VTIGRlbGl2ZXJ5KVxuICogOS4gV2FpdFVudGlsQ2xvc2VXaW5kb3cg4oCUIFdhaXQgdW50aWwgdGhlIGNsb3NlLXdpbmRvdyByZW1pbmRlciB0aW1lXG4gKiAxMC4gUmV2YWxpZGF0ZVBsYW4g4oCUIENoZWNrIGlmIHBsYW4gaXMgc3RpbGwgdmFsaWQgKG5vIG5ldyBwbGFuIGdlbmVyYXRlZClcbiAqIDExLiBTZW5kUmVtaW5kZXIg4oCUIFNlbmQgY2xvc2Utd2luZG93IHJlbWluZGVyIGlmIHN0aWxsIHJlbGV2YW50XG4gKlxuICogVGhpcyB1c2VzIFNUQU5EQVJEIHdvcmtmbG93IChub3QgRXhwcmVzcykgYmVjYXVzZSB0aGUgV2FpdCBzdGF0ZSBtYXkgZXhjZWVkXG4gKiA1IG1pbnV0ZXMgKEV4cHJlc3Mgd29ya2Zsb3cgbGltaXQpLlxuICovXG5cbmltcG9ydCAqIGFzIGNkayBmcm9tICdhd3MtY2RrLWxpYic7XG5pbXBvcnQgKiBhcyBkeW5hbW9kYiBmcm9tICdhd3MtY2RrLWxpYi9hd3MtZHluYW1vZGInO1xuaW1wb3J0ICogYXMgbGFtYmRhIGZyb20gJ2F3cy1jZGstbGliL2F3cy1sYW1iZGEnO1xuaW1wb3J0ICogYXMgbG9ncyBmcm9tICdhd3MtY2RrLWxpYi9hd3MtbG9ncyc7XG5pbXBvcnQgKiBhcyBzZm4gZnJvbSAnYXdzLWNkay1saWIvYXdzLXN0ZXBmdW5jdGlvbnMnO1xuaW1wb3J0ICogYXMgdGFza3MgZnJvbSAnYXdzLWNkay1saWIvYXdzLXN0ZXBmdW5jdGlvbnMtdGFza3MnO1xuaW1wb3J0IHsgQ29uc3RydWN0IH0gZnJvbSAnY29uc3RydWN0cyc7XG5cbmV4cG9ydCBpbnRlcmZhY2UgU3RlcEZ1bmN0aW9uc0NvbnN0cnVjdFByb3BzIHtcbiAgcGxhbm5lckZ1bmN0aW9uOiBsYW1iZGEuSUZ1bmN0aW9uO1xuICBub3RpZnlGdW5jdGlvbjogbGFtYmRhLklGdW5jdGlvbjtcbiAgcmVmcmVzaE91dGRvb3JGdW5jdGlvbjogbGFtYmRhLklGdW5jdGlvbjtcbiAgcGxhbnNUYWJsZTogZHluYW1vZGIuVGFibGU7XG4gIHJvb21zVGFibGU6IGR5bmFtb2RiLlRhYmxlO1xufVxuXG5leHBvcnQgY2xhc3MgU3RlcEZ1bmN0aW9uc0NvbnN0cnVjdCBleHRlbmRzIENvbnN0cnVjdCB7XG4gIHB1YmxpYyByZWFkb25seSBzdGF0ZU1hY2hpbmU6IHNmbi5TdGF0ZU1hY2hpbmU7XG5cbiAgY29uc3RydWN0b3Ioc2NvcGU6IENvbnN0cnVjdCwgaWQ6IHN0cmluZywgcHJvcHM6IFN0ZXBGdW5jdGlvbnNDb25zdHJ1Y3RQcm9wcykge1xuICAgIHN1cGVyKHNjb3BlLCBpZCk7XG5cbiAgICAvLyAtLS0gU3RlcCAxOiBSZWZyZXNoIG9yIHJldHJpZXZlIG91dGRvb3IgZGF0YSAtLS1cbiAgICBjb25zdCByZWZyZXNoT3V0ZG9vclRhc2sgPSBuZXcgdGFza3MuTGFtYmRhSW52b2tlKHRoaXMsICdSZWZyZXNoT3JSZXRyaWV2ZU91dGRvb3JEYXRhJywge1xuICAgICAgbGFtYmRhRnVuY3Rpb246IHByb3BzLnJlZnJlc2hPdXRkb29yRnVuY3Rpb24sXG4gICAgICBwYXlsb2FkOiBzZm4uVGFza0lucHV0LmZyb21PYmplY3Qoe1xuICAgICAgICAncm9vbV9pZC4kJzogJyQucm9vbV9pZCcsXG4gICAgICAgICdvd25lcl9pZC4kJzogJyQub3duZXJfaWQnLFxuICAgICAgfSksXG4gICAgICByZXN1bHRQYXRoOiAnJC5vdXRkb29yUmVzdWx0JyxcbiAgICAgIHJldHJ5T25TZXJ2aWNlRXhjZXB0aW9uczogZmFsc2UsXG4gICAgfSk7XG5cbiAgICAvLyAtLS0gU3RlcCAyOiBJbnZva2UgcGxhbm5lciAtLS1cbiAgICBjb25zdCBwbGFubmVyVGFzayA9IG5ldyB0YXNrcy5MYW1iZGFJbnZva2UodGhpcywgJ0ludm9rZVBsYW5uZXInLCB7XG4gICAgICBsYW1iZGFGdW5jdGlvbjogcHJvcHMucGxhbm5lckZ1bmN0aW9uLFxuICAgICAgcGF5bG9hZDogc2ZuLlRhc2tJbnB1dC5mcm9tT2JqZWN0KHtcbiAgICAgICAgJ3Jvb21faWQuJCc6ICckLnJvb21faWQnLFxuICAgICAgICAnb3duZXJfaWQuJCc6ICckLm93bmVyX2lkJyxcbiAgICAgICAgJ3JlZmVyZW5jZV90aW1lLiQnOiAnJC5yZWZlcmVuY2VfdGltZScsXG4gICAgICB9KSxcbiAgICAgIHJlc3VsdFBhdGg6ICckLnBsYW5uZXJSZXN1bHQnLFxuICAgICAgcmV0cnlPblNlcnZpY2VFeGNlcHRpb25zOiBmYWxzZSxcbiAgICB9KTtcblxuICAgIC8vIC0tLSBTdGVwIDM6IENvbXBhcmUgYWdhaW5zdCBwcmV2aW91cyBwbGFuIC0tLVxuICAgIC8vIFJlYWQgdGhlIHByZXZpb3VzIHBsYW4gZnJvbSBEeW5hbW9EQiBhbmQgY2hlY2sgZm9yIG1hdGVyaWFsIGNoYW5nZXMuXG4gICAgLy8gTWF0ZXJpYWwgY2hhbmdlczogZGlmZmVyZW50IHdpbmRvdyBvcGVuaW5nL2Nsb3NpbmcgdGltZXMgYnkgPjMwIG1pbnV0ZXMsXG4gICAgLy8gb3Igc2lnbmlmaWNhbnQgbWV0cmljIGRpZmZlcmVuY2VzICg+MTAlIGVuZXJneSwgPjE1IG1pbiBDTzIgZXhwb3N1cmUpLlxuICAgIGNvbnN0IGNvbXBhcmVQbGFuVGFzayA9IG5ldyB0YXNrcy5EeW5hbW9HZXRJdGVtKHRoaXMsICdDb21wYXJlQWdhaW5zdFByZXZpb3VzUGxhbicsIHtcbiAgICAgIHRhYmxlOiBwcm9wcy5wbGFuc1RhYmxlLFxuICAgICAga2V5OiB7XG4gICAgICAgIFBLOiB0YXNrcy5EeW5hbW9BdHRyaWJ1dGVWYWx1ZS5mcm9tU3RyaW5nKHNmbi5Kc29uUGF0aC5mb3JtYXQoJ1JPT00je30nLCBzZm4uSnNvblBhdGguc3RyaW5nQXQoJyQucm9vbV9pZCcpKSksXG4gICAgICAgIFNLOiB0YXNrcy5EeW5hbW9BdHRyaWJ1dGVWYWx1ZS5mcm9tU3RyaW5nKCdQTEFOI0xBVEVTVCcpLFxuICAgICAgfSxcbiAgICAgIHJlc3VsdFBhdGg6ICckLnByZXZpb3VzUGxhbicsXG4gICAgfSkuYWRkQ2F0Y2gobmV3IHNmbi5QYXNzKHRoaXMsICdOb1ByZXZpb3VzUGxhbicsIHtcbiAgICAgIHJlc3VsdFBhdGg6ICckLnByZXZpb3VzUGxhbicsXG4gICAgICByZXN1bHQ6IHNmbi5SZXN1bHQuZnJvbU9iamVjdCh7IEl0ZW06IG51bGwgfSksXG4gICAgfSksIHtcbiAgICAgIGVycm9yczogWydEeW5hbW9EQi5JdGVtTm90Rm91bmRFeGNlcHRpb24nXSxcbiAgICB9KTtcblxuICAgIC8vIC0tLSBTdGVwIDQ6IENoZWNrIG1hdGVyaWFsIGNoYW5nZXMgLS0tXG4gICAgLy8gSWYgbm8gbWF0ZXJpYWwgY2hhbmdlcywgc2tpcCBub3RpZmljYXRpb24gYW5kIGdvIGRpcmVjdGx5IHRvIHN1Y2Nlc3MuXG4gICAgY29uc3QgbWF0ZXJpYWxDaGFuZ2VQYXNzID0gbmV3IHNmbi5QYXNzKHRoaXMsICdNYXRlcmlhbENoYW5nZURldGVjdGVkJyk7XG5cbiAgICBjb25zdCBjaGVja01hdGVyaWFsQ2hhbmdlc0Nob2ljZSA9IG5ldyBzZm4uQ2hvaWNlKHRoaXMsICdDaGVja01hdGVyaWFsQ2hhbmdlcycpXG4gICAgICAud2hlbihcbiAgICAgICAgc2ZuLkNvbmRpdGlvbi5vcihcbiAgICAgICAgICBzZm4uQ29uZGl0aW9uLmlzTm90UHJlc2VudCgnJC5wcmV2aW91c1BsYW4uSXRlbScpLFxuICAgICAgICAgIHNmbi5Db25kaXRpb24uYm9vbGVhbkVxdWFscygnJC5wbGFubmVyUmVzdWx0LlBheWxvYWQubWF0ZXJpYWxfY2hhbmdlJywgdHJ1ZSksXG4gICAgICAgICksXG4gICAgICAgIG1hdGVyaWFsQ2hhbmdlUGFzcyxcbiAgICAgIClcbiAgICAgIC5vdGhlcndpc2UobmV3IHNmbi5TdWNjZWVkKHRoaXMsICdTa2lwTm90aWZpY2F0aW9uRHVlVG9Ob0NoYW5nZScpKTtcblxuICAgIC8vIC0tLSBTdGVwIDU6IENoZWNrIHF1aWV0IGhvdXJzIC0tLVxuICAgIC8vIElmIGN1cnJlbnQgdGltZSBpcyBpbiBxdWlldCBob3VycyAoMjI6MDDigJMwNzowMCBsb2NhbCB0aW1lKSwgc2tpcCBub3RpZmljYXRpb24uXG4gICAgY29uc3QgcXVpZXRIb3Vyc1Bhc3MgPSBuZXcgc2ZuLlBhc3ModGhpcywgJ05vdEluUXVpZXRIb3VycycpO1xuXG4gICAgY29uc3QgY2hlY2tRdWlldEhvdXJzQ2hvaWNlID0gbmV3IHNmbi5DaG9pY2UodGhpcywgJ0NoZWNrUXVpZXRIb3VycycpXG4gICAgICAud2hlbihcbiAgICAgICAgc2ZuLkNvbmRpdGlvbi5ib29sZWFuRXF1YWxzKCckLnBsYW5uZXJSZXN1bHQuUGF5bG9hZC5pbl9xdWlldF9ob3VycycsIHRydWUpLFxuICAgICAgICBuZXcgc2ZuLlN1Y2NlZWQodGhpcywgJ1NraXBOb3RpZmljYXRpb25EdWVUb1F1aWV0SG91cnMnKSxcbiAgICAgIClcbiAgICAgIC5vdGhlcndpc2UocXVpZXRIb3Vyc1Bhc3MpO1xuXG4gICAgLy8gLS0tIFN0ZXAgNjogRm9ybWF0IGV4cGxhbmF0aW9uICYgUHVibGlzaCBub3RpZmljYXRpb24gLS0tXG4gICAgY29uc3Qgbm90aWZ5VGFzayA9IG5ldyB0YXNrcy5MYW1iZGFJbnZva2UodGhpcywgJ1B1Ymxpc2hOb3RpZmljYXRpb24nLCB7XG4gICAgICBsYW1iZGFGdW5jdGlvbjogcHJvcHMubm90aWZ5RnVuY3Rpb24sXG4gICAgICBwYXlsb2FkOiBzZm4uVGFza0lucHV0LmZyb21PYmplY3Qoe1xuICAgICAgICAncm9vbV9pZC4kJzogJyQucm9vbV9pZCcsXG4gICAgICAgICdvd25lcl9pZC4kJzogJyQub3duZXJfaWQnLFxuICAgICAgICAncGxhbi4kJzogJyQucGxhbm5lclJlc3VsdC5QYXlsb2FkLnBsYW4nLFxuICAgICAgICAnZ2VuZXJhdGVkX2F0LiQnOiAnJC5wbGFubmVyUmVzdWx0LlBheWxvYWQuZ2VuZXJhdGVkX2F0JyxcbiAgICAgIH0pLFxuICAgICAgcmVzdWx0UGF0aDogJyQubm90aWZ5UmVzdWx0JyxcbiAgICB9KTtcblxuICAgIC8vIC0tLSBTdGVwIDc6IFdhaXQgdW50aWwgY2xvc2Utd2luZG93IHJlbWluZGVyIC0tLVxuICAgIC8vIEV4dHJhY3QgdGhlIGNsb3NlX3RpbWUgZnJvbSB0aGUgcGxhbiBhbmQgd2FpdCB1bnRpbCB0aGF0IHRpbWUuXG4gICAgLy8gRm9yIGEgdHlwaWNhbCBwbGFuLCB0aGlzIG1pZ2h0IGJlIDTigJM4IGhvdXJzIGFmdGVyIHRoZSBvcGVuX3RpbWUuXG4gICAgY29uc3Qgd2FpdFRhc2sgPSBuZXcgc2ZuLldhaXQodGhpcywgJ1dhaXRVbnRpbENsb3NlV2luZG93Jywge1xuICAgICAgdGltZTogc2ZuLldhaXRUaW1lLnRpbWVzdGFtcFBhdGgoJyQucGxhbm5lclJlc3VsdC5QYXlsb2FkLnBsYW4uY2xvc2VfdGltZV9pc28nKSxcbiAgICB9KTtcblxuICAgIC8vIC0tLSBTdGVwIDg6IFJldmFsaWRhdGUgcGxhbiAtLS1cbiAgICAvLyBDaGVjayBpZiB0aGUgY3VycmVudCBwbGFuIGlzIHN0aWxsIHRoZSBsYXRlc3QgcGxhbi4gSWYgYSBuZXcgcGxhbiB3YXNcbiAgICAvLyBnZW5lcmF0ZWQgd2hpbGUgd2Ugd2VyZSB3YWl0aW5nLCBza2lwIHRoZSByZW1pbmRlci5cbiAgICBjb25zdCByZXZhbGlkYXRlUGxhblRhc2sgPSBuZXcgdGFza3MuRHluYW1vR2V0SXRlbSh0aGlzLCAnUmV2YWxpZGF0ZVBsYW4nLCB7XG4gICAgICB0YWJsZTogcHJvcHMucGxhbnNUYWJsZSxcbiAgICAgIGtleToge1xuICAgICAgICBQSzogdGFza3MuRHluYW1vQXR0cmlidXRlVmFsdWUuZnJvbVN0cmluZyhzZm4uSnNvblBhdGguZm9ybWF0KCdST09NI3t9Jywgc2ZuLkpzb25QYXRoLnN0cmluZ0F0KCckLnJvb21faWQnKSkpLFxuICAgICAgICBTSzogdGFza3MuRHluYW1vQXR0cmlidXRlVmFsdWUuZnJvbVN0cmluZygnUExBTiNMQVRFU1QnKSxcbiAgICAgIH0sXG4gICAgICByZXN1bHRQYXRoOiAnJC5jdXJyZW50UGxhbicsXG4gICAgfSk7XG5cbiAgICAvLyAtLS0gU3RlcCA5OiBDaGVjayBpZiBwbGFuIGlzIHN0aWxsIGN1cnJlbnQgLS0tXG4gICAgY29uc3QgcGxhblN0aWxsQ3VycmVudFBhc3MgPSBuZXcgc2ZuLlBhc3ModGhpcywgJ1BsYW5TdGlsbEN1cnJlbnQnKTtcblxuICAgIGNvbnN0IGNoZWNrUGxhbkN1cnJlbnRDaG9pY2UgPSBuZXcgc2ZuLkNob2ljZSh0aGlzLCAnQ2hlY2tJZlBsYW5Jc0N1cnJlbnQnKVxuICAgICAgLndoZW4oXG4gICAgICAgIHNmbi5Db25kaXRpb24uc3RyaW5nRXF1YWxzKFxuICAgICAgICAgICckLmN1cnJlbnRQbGFuLkl0ZW0ucGxhbl9pZC5TJyxcbiAgICAgICAgICBzZm4uSnNvblBhdGguc3RyaW5nQXQoJyQucGxhbm5lclJlc3VsdC5QYXlsb2FkLnBsYW4uaWQnKSxcbiAgICAgICAgKSxcbiAgICAgICAgcGxhblN0aWxsQ3VycmVudFBhc3MsXG4gICAgICApXG4gICAgICAub3RoZXJ3aXNlKG5ldyBzZm4uU3VjY2VlZCh0aGlzLCAnUGxhblN1cGVyc2VkZWRTa2lwUmVtaW5kZXInKSk7XG5cbiAgICAvLyAtLS0gU3RlcCAxMDogU2VuZCByZW1pbmRlciAtLS1cbiAgICBjb25zdCByZW1pbmRlclRhc2sgPSBuZXcgdGFza3MuTGFtYmRhSW52b2tlKHRoaXMsICdTZW5kUmVtaW5kZXInLCB7XG4gICAgICBsYW1iZGFGdW5jdGlvbjogcHJvcHMubm90aWZ5RnVuY3Rpb24sXG4gICAgICBwYXlsb2FkOiBzZm4uVGFza0lucHV0LmZyb21PYmplY3Qoe1xuICAgICAgICAncm9vbV9pZC4kJzogJyQucm9vbV9pZCcsXG4gICAgICAgICdvd25lcl9pZC4kJzogJyQub3duZXJfaWQnLFxuICAgICAgICAncGxhbi4kJzogJyQucGxhbm5lclJlc3VsdC5QYXlsb2FkLnBsYW4nLFxuICAgICAgICAnZ2VuZXJhdGVkX2F0LiQnOiAnJC5wbGFubmVyUmVzdWx0LlBheWxvYWQuZ2VuZXJhdGVkX2F0JyxcbiAgICAgICAgcmVtaW5kZXI6IHRydWUsXG4gICAgICAgIG1lc3NhZ2U6ICdSZW1pbmRlcjogQ2xvc2UgeW91ciB3aW5kb3dzIG5vdyB0byBtYWludGFpbiBpbmRvb3IgYWlyIHF1YWxpdHkuJyxcbiAgICAgIH0pLFxuICAgICAgcmVzdWx0UGF0aDogJyQucmVtaW5kZXJSZXN1bHQnLFxuICAgIH0pO1xuXG4gICAgLy8gLS0tIFN1Y2Nlc3Mgc3RhdGUgLS0tXG4gICAgY29uc3Qgc3VjY2Vzc1N0YXRlID0gbmV3IHNmbi5TdWNjZWVkKHRoaXMsICdXb3JrZmxvd0NvbXBsZXRlJyk7XG5cbiAgICAvLyAtLS0gRmFpbHVyZSBzdGF0ZXMgLS0tXG4gICAgY29uc3QgcGxhbm5lckZhaWxTdGF0ZSA9IG5ldyBzZm4uRmFpbCh0aGlzLCAnUGxhbkdlbmVyYXRpb25GYWlsZWQnLCB7XG4gICAgICBjYXVzZTogJ1BsYW5uZXIgaW52b2NhdGlvbiBmYWlsZWQnLFxuICAgICAgZXJyb3I6ICdQbGFubmVyRXJyb3InLFxuICAgIH0pO1xuXG4gICAgY29uc3Qgbm90aWZ5RmFpbFN0YXRlID0gbmV3IHNmbi5GYWlsKHRoaXMsICdOb3RpZmljYXRpb25GYWlsZWQnLCB7XG4gICAgICBjYXVzZTogJ05vdGlmaWNhdGlvbiBkZWxpdmVyeSBmYWlsZWQnLFxuICAgICAgZXJyb3I6ICdOb3RpZnlFcnJvcicsXG4gICAgfSk7XG5cbiAgICAvLyAtLS0gQWRkIGVycm9yIGhhbmRsaW5nIHRvIHRhc2tzIC0tLVxuICAgIHJlZnJlc2hPdXRkb29yVGFzay5hZGRDYXRjaChwbGFubmVyRmFpbFN0YXRlLCB7XG4gICAgICBlcnJvcnM6IFsnU3RhdGVzLkFMTCddLFxuICAgICAgcmVzdWx0UGF0aDogJyQuZXJyb3InXG4gICAgfSk7XG5cbiAgICBwbGFubmVyVGFzay5hZGRDYXRjaChwbGFubmVyRmFpbFN0YXRlLCB7XG4gICAgICBlcnJvcnM6IFsnU3RhdGVzLkFMTCddLFxuICAgICAgcmVzdWx0UGF0aDogJyQuZXJyb3InXG4gICAgfSk7XG5cbiAgICBub3RpZnlUYXNrLmFkZENhdGNoKG5vdGlmeUZhaWxTdGF0ZSwge1xuICAgICAgZXJyb3JzOiBbJ1N0YXRlcy5BTEwnXSxcbiAgICAgIHJlc3VsdFBhdGg6ICckLmVycm9yJ1xuICAgIH0pO1xuXG4gICAgLy8gLS0tIENoYWluIHRoZSB3b3JrZmxvdyAtLS1cbiAgICBjb25zdCBkZWZpbml0aW9uID0gcmVmcmVzaE91dGRvb3JUYXNrXG4gICAgICAubmV4dChwbGFubmVyVGFzaylcbiAgICAgIC5uZXh0KGNvbXBhcmVQbGFuVGFzaylcbiAgICAgIC5uZXh0KGNoZWNrTWF0ZXJpYWxDaGFuZ2VzQ2hvaWNlKTtcblxuICAgIC8vIENvbm5lY3QgbWF0ZXJpYWwgY2hhbmdlIGRldGVjdGlvbiB0byBxdWlldCBob3VycyBjaGVja1xuICAgIG1hdGVyaWFsQ2hhbmdlUGFzcy5uZXh0KGNoZWNrUXVpZXRIb3Vyc0Nob2ljZSk7XG5cbiAgICAvLyBDb25uZWN0IHF1aWV0IGhvdXJzIGNoZWNrIHRvIG5vdGlmaWNhdGlvblxuICAgIHF1aWV0SG91cnNQYXNzLm5leHQobm90aWZ5VGFzayk7XG5cbiAgICAvLyBDb25uZWN0IG5vdGlmaWNhdGlvbiB0byB3YWl0XG4gICAgbm90aWZ5VGFzay5uZXh0KHdhaXRUYXNrKTtcblxuICAgIC8vIENvbm5lY3Qgd2FpdCB0byByZXZhbGlkYXRpb25cbiAgICB3YWl0VGFzay5uZXh0KHJldmFsaWRhdGVQbGFuVGFzayk7XG5cbiAgICAvLyBDb25uZWN0IHJldmFsaWRhdGlvbiB0byBwbGFuIGN1cnJlbnQgY2hlY2tcbiAgICByZXZhbGlkYXRlUGxhblRhc2submV4dChjaGVja1BsYW5DdXJyZW50Q2hvaWNlKTtcblxuICAgIC8vIENvbm5lY3QgcGxhbiBjdXJyZW50IGNoZWNrIHRvIHJlbWluZGVyXG4gICAgcGxhblN0aWxsQ3VycmVudFBhc3MubmV4dChyZW1pbmRlclRhc2spO1xuXG4gICAgLy8gQ29ubmVjdCByZW1pbmRlciB0byBzdWNjZXNzXG4gICAgcmVtaW5kZXJUYXNrLm5leHQoc3VjY2Vzc1N0YXRlKTtcblxuICAgIC8vIC0tLSBDbG91ZFdhdGNoIGxvZyBncm91cCAtLS1cbiAgICBjb25zdCBsb2dHcm91cCA9IG5ldyBsb2dzLkxvZ0dyb3VwKHRoaXMsICdTdGF0ZU1hY2hpbmVMb2dHcm91cCcsIHtcbiAgICAgIGxvZ0dyb3VwTmFtZTogJy9hd3MvdmVuZGVkbG9ncy9zdGF0ZXMvYWVyb2d1YXJkLXBsYW5uZXItbm90aWZ5JyxcbiAgICAgIHJldGVudGlvbjogbG9ncy5SZXRlbnRpb25EYXlzLk9ORV9XRUVLLFxuICAgICAgcmVtb3ZhbFBvbGljeTogY2RrLlJlbW92YWxQb2xpY3kuREVTVFJPWSxcbiAgICB9KTtcblxuICAgIC8vIC0tLSBTdGF0ZSBtYWNoaW5lIChTVEFOREFSRCwgbm90IEV4cHJlc3MpIC0tLVxuICAgIHRoaXMuc3RhdGVNYWNoaW5lID0gbmV3IHNmbi5TdGF0ZU1hY2hpbmUodGhpcywgJ1BsYW5uZXJOb3RpZnlTdGF0ZU1hY2hpbmUnLCB7XG4gICAgICBzdGF0ZU1hY2hpbmVOYW1lOiAnYWVyb2d1YXJkLXBsYW5uZXItbm90aWZ5JyxcbiAgICAgIGRlZmluaXRpb25Cb2R5OiBzZm4uRGVmaW5pdGlvbkJvZHkuZnJvbUNoYWluYWJsZShkZWZpbml0aW9uKSxcbiAgICAgIHN0YXRlTWFjaGluZVR5cGU6IHNmbi5TdGF0ZU1hY2hpbmVUeXBlLlNUQU5EQVJELCAvLyBDaGFuZ2VkIGZyb20gRXhwcmVzcyB0byBTdGFuZGFyZFxuICAgICAgbG9nczoge1xuICAgICAgICBkZXN0aW5hdGlvbjogbG9nR3JvdXAsXG4gICAgICAgIGxldmVsOiBzZm4uTG9nTGV2ZWwuQUxMLFxuICAgICAgfSxcbiAgICAgIHRyYWNpbmdFbmFibGVkOiBmYWxzZSwgLy8gWC1SYXkgdHJhY2luZyBkaXNhYmxlZCBmb3IgY29zdCBzYXZpbmdcbiAgICB9KTtcblxuICAgIC8vIEdyYW50IER5bmFtb0RCIHJlYWQgYWNjZXNzIHRvIHRoZSBzdGF0ZSBtYWNoaW5lIGV4ZWN1dGlvbiByb2xlXG4gICAgcHJvcHMucGxhbnNUYWJsZS5ncmFudFJlYWREYXRhKHRoaXMuc3RhdGVNYWNoaW5lKTtcbiAgICBwcm9wcy5yb29tc1RhYmxlLmdyYW50UmVhZERhdGEodGhpcy5zdGF0ZU1hY2hpbmUpO1xuICB9XG59XG4iXX0=