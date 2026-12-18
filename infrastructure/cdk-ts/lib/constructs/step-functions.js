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
//# sourceMappingURL=data:application/json;base64,eyJ2ZXJzaW9uIjozLCJmaWxlIjoic3RlcC1mdW5jdGlvbnMuanMiLCJzb3VyY2VSb290IjoiIiwic291cmNlcyI6WyJzdGVwLWZ1bmN0aW9ucy50cyJdLCJuYW1lcyI6W10sIm1hcHBpbmdzIjoiO0FBQUE7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7R0FtQkc7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7OztBQUVILGlEQUFtQztBQUduQywyREFBNkM7QUFDN0MsbUVBQXFEO0FBQ3JELDJFQUE2RDtBQUM3RCwyQ0FBdUM7QUFVdkMsTUFBYSxzQkFBdUIsU0FBUSxzQkFBUztJQUNuQyxZQUFZLENBQW1CO0lBRS9DLFlBQVksS0FBZ0IsRUFBRSxFQUFVLEVBQUUsS0FBa0M7UUFDMUUsS0FBSyxDQUFDLEtBQUssRUFBRSxFQUFFLENBQUMsQ0FBQztRQUVqQixtREFBbUQ7UUFDbkQsTUFBTSxrQkFBa0IsR0FBRyxJQUFJLEtBQUssQ0FBQyxZQUFZLENBQUMsSUFBSSxFQUFFLDhCQUE4QixFQUFFO1lBQ3RGLGNBQWMsRUFBRSxLQUFLLENBQUMsc0JBQXNCO1lBQzVDLE9BQU8sRUFBRSxHQUFHLENBQUMsU0FBUyxDQUFDLFVBQVUsQ0FBQztnQkFDaEMsV0FBVyxFQUFFLFdBQVc7Z0JBQ3hCLFlBQVksRUFBRSxZQUFZO2FBQzNCLENBQUM7WUFDRixVQUFVLEVBQUUsaUJBQWlCO1lBQzdCLHdCQUF3QixFQUFFLEtBQUs7U0FDaEMsQ0FBQyxDQUFDO1FBRUgsaUNBQWlDO1FBQ2pDLE1BQU0sV0FBVyxHQUFHLElBQUksS0FBSyxDQUFDLFlBQVksQ0FBQyxJQUFJLEVBQUUsZUFBZSxFQUFFO1lBQ2hFLGNBQWMsRUFBRSxLQUFLLENBQUMsZUFBZTtZQUNyQyxPQUFPLEVBQUUsR0FBRyxDQUFDLFNBQVMsQ0FBQyxVQUFVLENBQUM7Z0JBQ2hDLFdBQVcsRUFBRSxXQUFXO2dCQUN4QixZQUFZLEVBQUUsWUFBWTtnQkFDMUIsa0JBQWtCLEVBQUUsa0JBQWtCO2FBQ3ZDLENBQUM7WUFDRixVQUFVLEVBQUUsaUJBQWlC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RUFBRSxHQUFHLENBQUMsY0FBYyxDQUFDLGFBQWEsQ0FBQyxVQUFVLENBQUM7WUFDNUQsZ0JBQWdCLEVBQUUsR0FBRyxDQUFDLGdCQUFnQixDQUFDLFFBQVEsRUFBRSxtQ0FBbUM7WUFDcEYsSUFBSSxFQUFFO2dCQUNKLFdBQVcsRUFBRSxRQUFRO2dCQUNyQixLQUFLLEVBQUUsR0FBRyxDQUFDLFFBQVEsQ0FBQyxHQUFHO2FBQ3hCO1lBQ0QsY0FBYyxFQUFFLEtBQUssRUFBRSx5Q0FBeUM7U0FDakUsQ0FBQyxDQUFDO1FBRUgsaUVBQWlFO1FBQ2pFLEtBQUssQ0FBQyxVQUFVLENBQUMsYUFBYSxDQUFDLElBQUksQ0FBQyxZQUFZLENBQUMsQ0FBQztRQUNsRCxLQUFLLENBQUMsVUFBVSxDQUFDLGFBQWEsQ0FBQyxJQUFJLENBQUMsWUFBWSxDQUFDLENBQUM7SUFDcEQsQ0FBQztDQUNGO0FBbE5ELHdEQWtOQyIsInNvdXJjZXNDb250ZW50IjpbIi8qKlxuICogTWVtYmVyIDMgKERlb24pIOKAlCBTdGVwIEZ1bmN0aW9ucyBjb25zdHJ1Y3QgZm9yIEFlcm9HdWFyZCB2Mi5cbiAqIFxuICogRnVsbCBXb3JrZmxvdzogUGxhbiBHZW5lcmF0aW9uIOKGkiBOb3RpZmljYXRpb24g4oaSIFdhaXQg4oaSIFJlbWluZGVyXG4gKiAtLS0tLS0tLS0tLS0tLS0tLS0tLS0tLS0tLS0tLS0tLS0tLS0tLS0tLS0tLS0tLS0tLS0tLS0tLS0tLS0tLS0tXG4gKiAxLiBSZWZyZXNoT3JSZXRyaWV2ZU91dGRvb3JEYXRhIOKAlCBJbnZva2UgcmVmcmVzaF9vdXRkb29yIExhbWJkYVxuICogMi4gSW52b2tlUGxhbm5lciDigJQgSW52b2tlIE1lbWJlciAxJ3MgcGxhbm5lciBMYW1iZGFcbiAqIDMuIFN0b3JlUGxhbiDigJQgQWxyZWFkeSBzdG9yZWQgYnkgcGxhbm5lciBpbiBEeW5hbW9EQlxuICogNC4gQ29tcGFyZUFnYWluc3RQcmV2aW91c1BsYW4g4oCUIFJlYWQgcHJldmlvdXMgcGxhbiwgY2hlY2sgZm9yIG1hdGVyaWFsIGNoYW5nZXNcbiAqIDUuIENoZWNrTWF0ZXJpYWxDaGFuZ2VzIOKAlCBCcmFuY2g6IGlmIG5vIG1hdGVyaWFsIGNoYW5nZXMsIHNraXAgbm90aWZpY2F0aW9uXG4gKiA2LiBDaGVja1F1aWV0SG91cnMg4oCUIEJyYW5jaDogaWYgcXVpZXQgaG91cnMgKDIyOjAw4oCTMDc6MDApLCBza2lwIG5vdGlmaWNhdGlvblxuICogNy4gRm9ybWF0RXhwbGFuYXRpb24g4oCUIEdlbmVyYXRlIG5vdGlmaWNhdGlvbiB0ZXh0XG4gKiA4LiBQdWJsaXNoTm90aWZpY2F0aW9uIOKAlCBJbnZva2Ugbm90aWZ5IExhbWJkYSAoU05TL1NFUyBkZWxpdmVyeSlcbiAqIDkuIFdhaXRVbnRpbENsb3NlV2luZG93IOKAlCBXYWl0IHVudGlsIHRoZSBjbG9zZS13aW5kb3cgcmVtaW5kZXIgdGltZVxuICogMTAuIFJldmFsaWRhdGVQbGFuIOKAlCBDaGVjayBpZiBwbGFuIGlzIHN0aWxsIHZhbGlkIChubyBuZXcgcGxhbiBnZW5lcmF0ZWQpXG4gKiAxMS4gU2VuZFJlbWluZGVyIOKAlCBTZW5kIGNsb3NlLXdpbmRvdyByZW1pbmRlciBpZiBzdGlsbCByZWxldmFudFxuICogXG4gKiBUaGlzIHVzZXMgU1RBTkRBUkQgd29ya2Zsb3cgKG5vdCBFeHByZXNzKSBiZWNhdXNlIHRoZSBXYWl0IHN0YXRlIG1heSBleGNlZWRcbiAqIDUgbWludXRlcyAoRXhwcmVzcyB3b3JrZmxvdyBsaW1pdCkuXG4gKi9cblxuaW1wb3J0ICogYXMgY2RrIGZyb20gJ2F3cy1jZGstbGliJztcbmltcG9ydCAqIGFzIGR5bmFtb2RiIGZyb20gJ2F3cy1jZGstbGliL2F3cy1keW5hbW9kYic7XG5pbXBvcnQgKiBhcyBsYW1iZGEgZnJvbSAnYXdzLWNkay1saWIvYXdzLWxhbWJkYSc7XG5pbXBvcnQgKiBhcyBsb2dzIGZyb20gJ2F3cy1jZGstbGliL2F3cy1sb2dzJztcbmltcG9ydCAqIGFzIHNmbiBmcm9tICdhd3MtY2RrLWxpYi9hd3Mtc3RlcGZ1bmN0aW9ucyc7XG5pbXBvcnQgKiBhcyB0YXNrcyBmcm9tICdhd3MtY2RrLWxpYi9hd3Mtc3RlcGZ1bmN0aW9ucy10YXNrcyc7XG5pbXBvcnQgeyBDb25zdHJ1Y3QgfSBmcm9tICdjb25zdHJ1Y3RzJztcblxuZXhwb3J0IGludGVyZmFjZSBTdGVwRnVuY3Rpb25zQ29uc3RydWN0UHJvcHMge1xuICBwbGFubmVyRnVuY3Rpb246IGxhbWJkYS5JRnVuY3Rpb247XG4gIG5vdGlmeUZ1bmN0aW9uOiBsYW1iZGEuSUZ1bmN0aW9uO1xuICByZWZyZXNoT3V0ZG9vckZ1bmN0aW9uOiBsYW1iZGEuSUZ1bmN0aW9uO1xuICBwbGFuc1RhYmxlOiBkeW5hbW9kYi5UYWJsZTtcbiAgcm9vbXNUYWJsZTogZHluYW1vZGIuVGFibGU7XG59XG5cbmV4cG9ydCBjbGFzcyBTdGVwRnVuY3Rpb25zQ29uc3RydWN0IGV4dGVuZHMgQ29uc3RydWN0IHtcbiAgcHVibGljIHJlYWRvbmx5IHN0YXRlTWFjaGluZTogc2ZuLlN0YXRlTWFjaGluZTtcblxuICBjb25zdHJ1Y3RvcihzY29wZTogQ29uc3RydWN0LCBpZDogc3RyaW5nLCBwcm9wczogU3RlcEZ1bmN0aW9uc0NvbnN0cnVjdFByb3BzKSB7XG4gICAgc3VwZXIoc2NvcGUsIGlkKTtcblxuICAgIC8vIC0tLSBTdGVwIDE6IFJlZnJlc2ggb3IgcmV0cmlldmUgb3V0ZG9vciBkYXRhIC0tLVxuICAgIGNvbnN0IHJlZnJlc2hPdXRkb29yVGFzayA9IG5ldyB0YXNrcy5MYW1iZGFJbnZva2UodGhpcywgJ1JlZnJlc2hPclJldHJpZXZlT3V0ZG9vckRhdGEnLCB7XG4gICAgICBsYW1iZGFGdW5jdGlvbjogcHJvcHMucmVmcmVzaE91dGRvb3JGdW5jdGlvbixcbiAgICAgIHBheWxvYWQ6IHNmbi5UYXNrSW5wdXQuZnJvbU9iamVjdCh7XG4gICAgICAgICdyb29tX2lkLiQnOiAnJC5yb29tX2lkJyxcbiAgICAgICAgJ293bmVyX2lkLiQnOiAnJC5vd25lcl9pZCcsXG4gICAgICB9KSxcbiAgICAgIHJlc3VsdFBhdGg6ICckLm91dGRvb3JSZXN1bHQnLFxuICAgICAgcmV0cnlPblNlcnZpY2VFeGNlcHRpb25zOiBmYWxzZSxcbiAgICB9KTtcblxuICAgIC8vIC0tLSBTdGVwIDI6IEludm9rZSBwbGFubmVyIC0tLVxuICAgIGNvbnN0IHBsYW5uZXJUYXNrID0gbmV3IHRhc2tzLkxhbWJkYUludm9rZSh0aGlzLCAnSW52b2tlUGxhbm5lcicsIHtcbiAgICAgIGxhbWJkYUZ1bmN0aW9uOiBwcm9wcy5wbGFubmVyRnVuY3Rpb24sXG4gICAgICBwYXlsb2FkOiBzZm4uVGFza0lucHV0LmZyb21PYmplY3Qoe1xuICAgICAgICAncm9vbV9pZC4kJzogJyQucm9vbV9pZCcsXG4gICAgICAgICdvd25lcl9pZC4kJzogJyQub3duZXJfaWQnLFxuICAgICAgICAncmVmZXJlbmNlX3RpbWUuJCc6ICckLnJlZmVyZW5jZV90aW1lJyxcbiAgICAgIH0pLFxuICAgICAgcmVzdWx0UGF0aDogJyQucGxhbm5lclJlc3VsdCcsXG4gICAgICByZXRyeU9uU2VydmljZUV4Y2VwdGlvbnM6IGZhbHNlLFxuICAgIH0pO1xuXG4gICAgLy8gLS0tIFN0ZXAgMzogQ29tcGFyZSBhZ2FpbnN0IHByZXZpb3VzIHBsYW4gLS0tXG4gICAgLy8gUmVhZCB0aGUgcHJldmlvdXMgcGxhbiBmcm9tIER5bmFtb0RCIGFuZCBjaGVjayBmb3IgbWF0ZXJpYWwgY2hhbmdlcy5cbiAgICAvLyBNYXRlcmlhbCBjaGFuZ2VzOiBkaWZmZXJlbnQgd2luZG93IG9wZW5pbmcvY2xvc2luZyB0aW1lcyBieSA+MzAgbWludXRlcyxcbiAgICAvLyBvciBzaWduaWZpY2FudCBtZXRyaWMgZGlmZmVyZW5jZXMgKD4xMCUgZW5lcmd5LCA+MTUgbWluIENPMiBleHBvc3VyZSkuXG4gICAgY29uc3QgY29tcGFyZVBsYW5UYXNrID0gbmV3IHRhc2tzLkR5bmFtb0dldEl0ZW0odGhpcywgJ0NvbXBhcmVBZ2FpbnN0UHJldmlvdXNQbGFuJywge1xuICAgICAgdGFibGU6IHByb3BzLnBsYW5zVGFibGUsXG4gICAgICBrZXk6IHtcbiAgICAgICAgUEs6IHRhc2tzLkR5bmFtb0F0dHJpYnV0ZVZhbHVlLmZyb21TdHJpbmcoc2ZuLkpzb25QYXRoLmZvcm1hdCgnUk9PTSN7fScsIHNmbi5Kc29uUGF0aC5zdHJpbmdBdCgnJC5yb29tX2lkJykpKSxcbiAgICAgICAgU0s6IHRhc2tzLkR5bmFtb0F0dHJpYnV0ZVZhbHVlLmZyb21TdHJpbmcoJ1BMQU4jTEFURVNUJyksXG4gICAgICB9LFxuICAgICAgcmVzdWx0UGF0aDogJyQucHJldmlvdXNQbGFuJyxcbiAgICB9KS5hZGRDYXRjaChuZXcgc2ZuLlBhc3ModGhpcywgJ05vUHJldmlvdXNQbGFuJywge1xuICAgICAgcmVzdWx0UGF0aDogJyQucHJldmlvdXNQbGFuJyxcbiAgICAgIHJlc3VsdDogc2ZuLlJlc3VsdC5mcm9tT2JqZWN0KHsgSXRlbTogbnVsbCB9KSxcbiAgICB9KSwge1xuICAgICAgZXJyb3JzOiBbJ0R5bmFtb0RCLkl0ZW1Ob3RGb3VuZEV4Y2VwdGlvbiddLFxuICAgIH0pO1xuXG4gICAgLy8gLS0tIFN0ZXAgNDogQ2hlY2sgbWF0ZXJpYWwgY2hhbmdlcyAtLS1cbiAgICAvLyBJZiBubyBtYXRlcmlhbCBjaGFuZ2VzLCBza2lwIG5vdGlmaWNhdGlvbiBhbmQgZ28gZGlyZWN0bHkgdG8gc3VjY2Vzcy5cbiAgICBjb25zdCBtYXRlcmlhbENoYW5nZVBhc3MgPSBuZXcgc2ZuLlBhc3ModGhpcywgJ01hdGVyaWFsQ2hhbmdlRGV0ZWN0ZWQnKTtcbiAgICBcbiAgICBjb25zdCBjaGVja01hdGVyaWFsQ2hhbmdlc0Nob2ljZSA9IG5ldyBzZm4uQ2hvaWNlKHRoaXMsICdDaGVja01hdGVyaWFsQ2hhbmdlcycpXG4gICAgICAud2hlbihcbiAgICAgICAgc2ZuLkNvbmRpdGlvbi5vcihcbiAgICAgICAgICBzZm4uQ29uZGl0aW9uLmlzTm90UHJlc2VudCgnJC5wcmV2aW91c1BsYW4uSXRlbScpLFxuICAgICAgICAgIHNmbi5Db25kaXRpb24uYm9vbGVhbkVxdWFscygnJC5wbGFubmVyUmVzdWx0LlBheWxvYWQubWF0ZXJpYWxfY2hhbmdlJywgdHJ1ZSksXG4gICAgICAgICksXG4gICAgICAgIG1hdGVyaWFsQ2hhbmdlUGFzcyxcbiAgICAgIClcbiAgICAgIC5vdGhlcndpc2UobmV3IHNmbi5TdWNjZWVkKHRoaXMsICdTa2lwTm90aWZpY2F0aW9uRHVlVG9Ob0NoYW5nZScpKTtcblxuICAgIC8vIC0tLSBTdGVwIDU6IENoZWNrIHF1aWV0IGhvdXJzIC0tLVxuICAgIC8vIElmIGN1cnJlbnQgdGltZSBpcyBpbiBxdWlldCBob3VycyAoMjI6MDDigJMwNzowMCBsb2NhbCB0aW1lKSwgc2tpcCBub3RpZmljYXRpb24uXG4gICAgY29uc3QgcXVpZXRIb3Vyc1Bhc3MgPSBuZXcgc2ZuLlBhc3ModGhpcywgJ05vdEluUXVpZXRIb3VycycpO1xuICAgIFxuICAgIGNvbnN0IGNoZWNrUXVpZXRIb3Vyc0Nob2ljZSA9IG5ldyBzZm4uQ2hvaWNlKHRoaXMsICdDaGVja1F1aWV0SG91cnMnKVxuICAgICAgLndoZW4oXG4gICAgICAgIHNmbi5Db25kaXRpb24uYm9vbGVhbkVxdWFscygnJC5wbGFubmVyUmVzdWx0LlBheWxvYWQuaW5fcXVpZXRfaG91cnMnLCB0cnVlKSxcbiAgICAgICAgbmV3IHNmbi5TdWNjZWVkKHRoaXMsICdTa2lwTm90aWZpY2F0aW9uRHVlVG9RdWlldEhvdXJzJyksXG4gICAgICApXG4gICAgICAub3RoZXJ3aXNlKHF1aWV0SG91cnNQYXNzKTtcblxuICAgIC8vIC0tLSBTdGVwIDY6IEZvcm1hdCBleHBsYW5hdGlvbiAmIFB1Ymxpc2ggbm90aWZpY2F0aW9uIC0tLVxuICAgIGNvbnN0IG5vdGlmeVRhc2sgPSBuZXcgdGFza3MuTGFtYmRhSW52b2tlKHRoaXMsICdQdWJsaXNoTm90aWZpY2F0aW9uJywge1xuICAgICAgbGFtYmRhRnVuY3Rpb246IHByb3BzLm5vdGlmeUZ1bmN0aW9uLFxuICAgICAgcGF5bG9hZDogc2ZuLlRhc2tJbnB1dC5mcm9tT2JqZWN0KHtcbiAgICAgICAgJ3Jvb21faWQuJCc6ICckLnJvb21faWQnLFxuICAgICAgICAnb3duZXJfaWQuJCc6ICckLm93bmVyX2lkJyxcbiAgICAgICAgJ3BsYW4uJCc6ICckLnBsYW5uZXJSZXN1bHQuUGF5bG9hZC5wbGFuJyxcbiAgICAgICAgJ2dlbmVyYXRlZF9hdC4kJzogJyQucGxhbm5lclJlc3VsdC5QYXlsb2FkLmdlbmVyYXRlZF9hdCcsXG4gICAgICB9KSxcbiAgICAgIHJlc3VsdFBhdGg6ICckLm5vdGlmeVJlc3VsdCcsXG4gICAgfSk7XG5cbiAgICAvLyAtLS0gU3RlcCA3OiBXYWl0IHVudGlsIGNsb3NlLXdpbmRvdyByZW1pbmRlciAtLS1cbiAgICAvLyBFeHRyYWN0IHRoZSBjbG9zZV90aW1lIGZyb20gdGhlIHBsYW4gYW5kIHdhaXQgdW50aWwgdGhhdCB0aW1lLlxuICAgIC8vIEZvciBhIHR5cGljYWwgcGxhbiwgdGhpcyBtaWdodCBiZSA04oCTOCBob3VycyBhZnRlciB0aGUgb3Blbl90aW1lLlxuICAgIGNvbnN0IHdhaXRUYXNrID0gbmV3IHNmbi5XYWl0KHRoaXMsICdXYWl0VW50aWxDbG9zZVdpbmRvdycsIHtcbiAgICAgIHRpbWU6IHNmbi5XYWl0VGltZS50aW1lc3RhbXBQYXRoKCckLnBsYW5uZXJSZXN1bHQuUGF5bG9hZC5wbGFuLmNsb3NlX3RpbWVfaXNvJyksXG4gICAgfSk7XG5cbiAgICAvLyAtLS0gU3RlcCA4OiBSZXZhbGlkYXRlIHBsYW4gLS0tXG4gICAgLy8gQ2hlY2sgaWYgdGhlIGN1cnJlbnQgcGxhbiBpcyBzdGlsbCB0aGUgbGF0ZXN0IHBsYW4uIElmIGEgbmV3IHBsYW4gd2FzXG4gICAgLy8gZ2VuZXJhdGVkIHdoaWxlIHdlIHdlcmUgd2FpdGluZywgc2tpcCB0aGUgcmVtaW5kZXIuXG4gICAgY29uc3QgcmV2YWxpZGF0ZVBsYW5UYXNrID0gbmV3IHRhc2tzLkR5bmFtb0dldEl0ZW0odGhpcywgJ1JldmFsaWRhdGVQbGFuJywge1xuICAgICAgdGFibGU6IHByb3BzLnBsYW5zVGFibGUsXG4gICAgICBrZXk6IHtcbiAgICAgICAgUEs6IHRhc2tzLkR5bmFtb0F0dHJpYnV0ZVZhbHVlLmZyb21TdHJpbmcoc2ZuLkpzb25QYXRoLmZvcm1hdCgnUk9PTSN7fScsIHNmbi5Kc29uUGF0aC5zdHJpbmdBdCgnJC5yb29tX2lkJykpKSxcbiAgICAgICAgU0s6IHRhc2tzLkR5bmFtb0F0dHJpYnV0ZVZhbHVlLmZyb21TdHJpbmcoJ1BMQU4jTEFURVNUJyksXG4gICAgICB9LFxuICAgICAgcmVzdWx0UGF0aDogJyQuY3VycmVudFBsYW4nLFxuICAgIH0pO1xuXG4gICAgLy8gLS0tIFN0ZXAgOTogQ2hlY2sgaWYgcGxhbiBpcyBzdGlsbCBjdXJyZW50IC0tLVxuICAgIGNvbnN0IHBsYW5TdGlsbEN1cnJlbnRQYXNzID0gbmV3IHNmbi5QYXNzKHRoaXMsICdQbGFuU3RpbGxDdXJyZW50Jyk7XG4gICAgXG4gICAgY29uc3QgY2hlY2tQbGFuQ3VycmVudENob2ljZSA9IG5ldyBzZm4uQ2hvaWNlKHRoaXMsICdDaGVja0lmUGxhbklzQ3VycmVudCcpXG4gICAgICAud2hlbihcbiAgICAgICAgc2ZuLkNvbmRpdGlvbi5zdHJpbmdFcXVhbHMoXG4gICAgICAgICAgJyQuY3VycmVudFBsYW4uSXRlbS5wbGFuX2lkLlMnLFxuICAgICAgICAgIHNmbi5Kc29uUGF0aC5zdHJpbmdBdCgnJC5wbGFubmVyUmVzdWx0LlBheWxvYWQucGxhbi5pZCcpLFxuICAgICAgICApLFxuICAgICAgICBwbGFuU3RpbGxDdXJyZW50UGFzcyxcbiAgICAgIClcbiAgICAgIC5vdGhlcndpc2UobmV3IHNmbi5TdWNjZWVkKHRoaXMsICdQbGFuU3VwZXJzZWRlZFNraXBSZW1pbmRlcicpKTtcblxuICAgIC8vIC0tLSBTdGVwIDEwOiBTZW5kIHJlbWluZGVyIC0tLVxuICAgIGNvbnN0IHJlbWluZGVyVGFzayA9IG5ldyB0YXNrcy5MYW1iZGFJbnZva2UodGhpcywgJ1NlbmRSZW1pbmRlcicsIHtcbiAgICAgIGxhbWJkYUZ1bmN0aW9uOiBwcm9wcy5ub3RpZnlGdW5jdGlvbixcbiAgICAgIHBheWxvYWQ6IHNmbi5UYXNrSW5wdXQuZnJvbU9iamVjdCh7XG4gICAgICAgICdyb29tX2lkLiQnOiAnJC5yb29tX2lkJyxcbiAgICAgICAgJ293bmVyX2lkLiQnOiAnJC5vd25lcl9pZCcsXG4gICAgICAgICdwbGFuLiQnOiAnJC5wbGFubmVyUmVzdWx0LlBheWxvYWQucGxhbicsXG4gICAgICAgICdnZW5lcmF0ZWRfYXQuJCc6ICckLnBsYW5uZXJSZXN1bHQuUGF5bG9hZC5nZW5lcmF0ZWRfYXQnLFxuICAgICAgICByZW1pbmRlcjogdHJ1ZSxcbiAgICAgICAgbWVzc2FnZTogJ1JlbWluZGVyOiBDbG9zZSB5b3VyIHdpbmRvd3Mgbm93IHRvIG1haW50YWluIGluZG9vciBhaXIgcXVhbGl0eS4nLFxuICAgICAgfSksXG4gICAgICByZXN1bHRQYXRoOiAnJC5yZW1pbmRlclJlc3VsdCcsXG4gICAgfSk7XG5cbiAgICAvLyAtLS0gU3VjY2VzcyBzdGF0ZSAtLS1cbiAgICBjb25zdCBzdWNjZXNzU3RhdGUgPSBuZXcgc2ZuLlN1Y2NlZWQodGhpcywgJ1dvcmtmbG93Q29tcGxldGUnKTtcblxuICAgIC8vIC0tLSBGYWlsdXJlIHN0YXRlcyAtLS1cbiAgICBjb25zdCBwbGFubmVyRmFpbFN0YXRlID0gbmV3IHNmbi5GYWlsKHRoaXMsICdQbGFuR2VuZXJhdGlvbkZhaWxlZCcsIHtcbiAgICAgIGNhdXNlOiAnUGxhbm5lciBpbnZvY2F0aW9uIGZhaWxlZCcsXG4gICAgICBlcnJvcjogJ1BsYW5uZXJFcnJvcicsXG4gICAgfSk7XG5cbiAgICBjb25zdCBub3RpZnlGYWlsU3RhdGUgPSBuZXcgc2ZuLkZhaWwodGhpcywgJ05vdGlmaWNhdGlvbkZhaWxlZCcsIHtcbiAgICAgIGNhdXNlOiAnTm90aWZpY2F0aW9uIGRlbGl2ZXJ5IGZhaWxlZCcsXG4gICAgICBlcnJvcjogJ05vdGlmeUVycm9yJyxcbiAgICB9KTtcblxuICAgIC8vIC0tLSBBZGQgZXJyb3IgaGFuZGxpbmcgdG8gdGFza3MgLS0tXG4gICAgcmVmcmVzaE91dGRvb3JUYXNrLmFkZENhdGNoKHBsYW5uZXJGYWlsU3RhdGUsIHsgXG4gICAgICBlcnJvcnM6IFsnU3RhdGVzLkFMTCddLCBcbiAgICAgIHJlc3VsdFBhdGg6ICckLmVycm9yJyBcbiAgICB9KTtcblxuICAgIHBsYW5uZXJUYXNrLmFkZENhdGNoKHBsYW5uZXJGYWlsU3RhdGUsIHsgXG4gICAgICBlcnJvcnM6IFsnU3RhdGVzLkFMTCddLCBcbiAgICAgIHJlc3VsdFBhdGg6ICckLmVycm9yJyBcbiAgICB9KTtcblxuICAgIG5vdGlmeVRhc2suYWRkQ2F0Y2gobm90aWZ5RmFpbFN0YXRlLCB7IFxuICAgICAgZXJyb3JzOiBbJ1N0YXRlcy5BTEwnXSwgXG4gICAgICByZXN1bHRQYXRoOiAnJC5lcnJvcicgXG4gICAgfSk7XG5cbiAgICAvLyAtLS0gQ2hhaW4gdGhlIHdvcmtmbG93IC0tLVxuICAgIGNvbnN0IGRlZmluaXRpb24gPSByZWZyZXNoT3V0ZG9vclRhc2tcbiAgICAgIC5uZXh0KHBsYW5uZXJUYXNrKVxuICAgICAgLm5leHQoY29tcGFyZVBsYW5UYXNrKVxuICAgICAgLm5leHQoY2hlY2tNYXRlcmlhbENoYW5nZXNDaG9pY2UpO1xuXG4gICAgLy8gQ29ubmVjdCBtYXRlcmlhbCBjaGFuZ2UgZGV0ZWN0aW9uIHRvIHF1aWV0IGhvdXJzIGNoZWNrXG4gICAgbWF0ZXJpYWxDaGFuZ2VQYXNzLm5leHQoY2hlY2tRdWlldEhvdXJzQ2hvaWNlKTtcblxuICAgIC8vIENvbm5lY3QgcXVpZXQgaG91cnMgY2hlY2sgdG8gbm90aWZpY2F0aW9uXG4gICAgcXVpZXRIb3Vyc1Bhc3MubmV4dChub3RpZnlUYXNrKTtcbiAgICBcbiAgICAvLyBDb25uZWN0IG5vdGlmaWNhdGlvbiB0byB3YWl0XG4gICAgbm90aWZ5VGFzay5uZXh0KHdhaXRUYXNrKTtcbiAgICBcbiAgICAvLyBDb25uZWN0IHdhaXQgdG8gcmV2YWxpZGF0aW9uXG4gICAgd2FpdFRhc2submV4dChyZXZhbGlkYXRlUGxhblRhc2spO1xuICAgIFxuICAgIC8vIENvbm5lY3QgcmV2YWxpZGF0aW9uIHRvIHBsYW4gY3VycmVudCBjaGVja1xuICAgIHJldmFsaWRhdGVQbGFuVGFzay5uZXh0KGNoZWNrUGxhbkN1cnJlbnRDaG9pY2UpO1xuICAgIFxuICAgIC8vIENvbm5lY3QgcGxhbiBjdXJyZW50IGNoZWNrIHRvIHJlbWluZGVyXG4gICAgcGxhblN0aWxsQ3VycmVudFBhc3MubmV4dChyZW1pbmRlclRhc2spO1xuICAgIFxuICAgIC8vIENvbm5lY3QgcmVtaW5kZXIgdG8gc3VjY2Vzc1xuICAgIHJlbWluZGVyVGFzay5uZXh0KHN1Y2Nlc3NTdGF0ZSk7XG5cbiAgICAvLyAtLS0gQ2xvdWRXYXRjaCBsb2cgZ3JvdXAgLS0tXG4gICAgY29uc3QgbG9nR3JvdXAgPSBuZXcgbG9ncy5Mb2dHcm91cCh0aGlzLCAnU3RhdGVNYWNoaW5lTG9nR3JvdXAnLCB7XG4gICAgICBsb2dHcm91cE5hbWU6ICcvYXdzL3ZlbmRlZGxvZ3Mvc3RhdGVzL2Flcm9ndWFyZC1wbGFubmVyLW5vdGlmeScsXG4gICAgICByZXRlbnRpb246IGxvZ3MuUmV0ZW50aW9uRGF5cy5PTkVfV0VFSyxcbiAgICAgIHJlbW92YWxQb2xpY3k6IGNkay5SZW1vdmFsUG9saWN5LkRFU1RST1ksXG4gICAgfSk7XG5cbiAgICAvLyAtLS0gU3RhdGUgbWFjaGluZSAoU1RBTkRBUkQsIG5vdCBFeHByZXNzKSAtLS1cbiAgICB0aGlzLnN0YXRlTWFjaGluZSA9IG5ldyBzZm4uU3RhdGVNYWNoaW5lKHRoaXMsICdQbGFubmVyTm90aWZ5U3RhdGVNYWNoaW5lJywge1xuICAgICAgc3RhdGVNYWNoaW5lTmFtZTogJ2Flcm9ndWFyZC1wbGFubmVyLW5vdGlmeScsXG4gICAgICBkZWZpbml0aW9uQm9keTogc2ZuLkRlZmluaXRpb25Cb2R5LmZyb21DaGFpbmFibGUoZGVmaW5pdGlvbiksXG4gICAgICBzdGF0ZU1hY2hpbmVUeXBlOiBzZm4uU3RhdGVNYWNoaW5lVHlwZS5TVEFOREFSRCwgLy8gQ2hhbmdlZCBmcm9tIEV4cHJlc3MgdG8gU3RhbmRhcmRcbiAgICAgIGxvZ3M6IHtcbiAgICAgICAgZGVzdGluYXRpb246IGxvZ0dyb3VwLFxuICAgICAgICBsZXZlbDogc2ZuLkxvZ0xldmVsLkFMTCxcbiAgICAgIH0sXG4gICAgICB0cmFjaW5nRW5hYmxlZDogZmFsc2UsIC8vIFgtUmF5IHRyYWNpbmcgZGlzYWJsZWQgZm9yIGNvc3Qgc2F2aW5nXG4gICAgfSk7XG5cbiAgICAvLyBHcmFudCBEeW5hbW9EQiByZWFkIGFjY2VzcyB0byB0aGUgc3RhdGUgbWFjaGluZSBleGVjdXRpb24gcm9sZVxuICAgIHByb3BzLnBsYW5zVGFibGUuZ3JhbnRSZWFkRGF0YSh0aGlzLnN0YXRlTWFjaGluZSk7XG4gICAgcHJvcHMucm9vbXNUYWJsZS5ncmFudFJlYWREYXRhKHRoaXMuc3RhdGVNYWNoaW5lKTtcbiAgfVxufVxuIl19