"use strict";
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
exports.LambdasConstruct = void 0;
const cdk = __importStar(require("aws-cdk-lib"));
const lambda = __importStar(require("aws-cdk-lib/aws-lambda"));
const logs = __importStar(require("aws-cdk-lib/aws-logs"));
const constructs_1 = require("constructs");
class LambdasConstruct extends constructs_1.Construct {
    putRoomFunction;
    getPlanFunction;
    feedbackFunction;
    parseRoomFunction;
    refreshOutdoorFunction;
    notifyFunction;
    constructor(scope, id, props) {
        super(scope, id);
        const commonEnv = {
            ROOMS_TABLE_NAME: props.roomsTable.tableName,
            OUTDOOR_TABLE_NAME: props.outdoorTable.tableName,
            PLANS_TABLE_NAME: props.plansTable.tableName,
            EVENTS_TABLE_NAME: props.eventsTable.tableName,
            PLANNER_FUNCTION_NAME: props.plannerFunction.functionName,
        };
        // Shared Lambda code asset (from workspace root, excluding infrastructure/cdk-ts)
        // Use absolute path and followSymlinks:false to prevent recursive copying
        const workspaceRoot = '/Users/deonraj/Desktop/VSCODE/W/Winter-Hacks';
        const lambdaCode = lambda.Code.fromAsset(workspaceRoot, {
            followSymlinks: cdk.SymlinkFollowMode.NEVER,
            exclude: [
                'infrastructure/cdk-ts',
                '.git',
                '.venv',
                'tests',
                '**/__pycache__',
                '**/*.pyc',
                '.pytest_cache',
                '.hypothesis',
                '*.egg-info',
                'reports',
                'data',
            ],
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
    }
}
exports.LambdasConstruct = LambdasConstruct;
//# sourceMappingURL=data:application/json;base64,eyJ2ZXJzaW9uIjozLCJmaWxlIjoibGFtYmRhcy5qcyIsInNvdXJjZVJvb3QiOiIiLCJzb3VyY2VzIjpbImxhbWJkYXMudHMiXSwibmFtZXMiOltdLCJtYXBwaW5ncyI6IjtBQUFBOzs7Ozs7Ozs7Ozs7Ozs7O0dBZ0JHOzs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7QUFFSCxpREFBbUM7QUFFbkMsK0RBQWlEO0FBQ2pELDJEQUE2QztBQUM3QywyQ0FBdUM7QUFVdkMsTUFBYSxnQkFBaUIsU0FBUSxzQkFBUztJQUM3QixlQUFlLENBQWtCO0lBQ2pDLGVBQWUsQ0FBa0I7SUFDakMsZ0JBQWdCLENBQWtCO0lBQ2xDLGlCQUFpQixDQUFrQjtJQUNuQyxzQkFBc0IsQ0FBa0I7SUFDeEMsY0FBYyxDQUFrQjtJQUVoRCxZQUFZLEtBQWdCLEVBQUUsRUFBVSxFQUFFLEtBQTRCO1FBQ3BFLEtBQUssQ0FBQyxLQUFLLEVBQUUsRUFBRSxDQUFDLENBQUM7UUFFakIsTUFBTSxTQUFTLEdBQUc7WUFDaEIsZ0JBQWdCLEVBQUUsS0FBSyxDQUFDLFVBQVUsQ0FBQyxTQUFTO1lBQzVDLGtCQUFrQixFQUFFLEtBQUssQ0FBQyxZQUFZLENBQUMsU0FBUztZQUNoRCxnQkFBZ0IsRUFBRSxLQUFLLENBQUMsVUFBVSxDQUFDLFNBQVM7WUFDNUMsaUJBQWlCLEVBQUUsS0FBSyxDQUFDLFdBQVcsQ0FBQyxTQUFTO1lBQzlDLHFCQUFxQixFQUFFLEtBQUssQ0FBQyxlQUFlLENBQUMsWUFBWTtTQUMxRCxDQUFDO1FBRUYsa0ZBQWtGO1FBQ2xGLDBFQUEwRTtRQUMxRSxNQUFNLGFBQWEsR0FBRyw4Q0FBOEMsQ0FBQztRQUNyRSxNQUFNLFVBQVUsR0FBRyxNQUFNLENBQUMsSUFBSSxDQUFDLFNBQVMsQ0FBQyxhQUFhLEVBQUU7WUFDdEQsY0FBYyxFQUFFLEdBQUcsQ0FBQyxpQkFBaUIsQ0FBQyxLQUFLO1lBQzNDLE9BQU8sRUFBRTtnQkFDUCx1QkFBdUI7Z0JBQ3ZCLE1BQU07Z0JBQ04sT0FBTztnQkFDUCxPQUFPO2dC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RSxZQUFZLEVBQUUsa0JBQWtCO1lBQ2hDLE9BQU8sRUFBRSxNQUFNLENBQUMsT0FBTyxDQUFDLFdBQVc7WUFDbkMsWUFBWSxFQUFFLE1BQU0sQ0FBQyxZQUFZLENBQUMsTUFBTTtZQUN4QyxVQUFVLEVBQUUsR0FBRztZQUNmLE9BQU8sRUFBRSxHQUFHLENBQUMsUUFBUSxDQUFDLE9BQU8sQ0FBQyxFQUFFLENBQUM7WUFDakMsSUFBSSxFQUFFLFVBQVU7WUFDaEIsT0FBTyxFQUFFLGdEQUFnRDtZQUN6RCxXQUFXLEVBQUUscURBQXFEO1lBQ2xFLFdBQVcsRUFBRSxTQUFTO1lBQ3RCLFlBQVksRUFBRSxJQUFJLENBQUMsYUFBYSxDQUFDLFFBQVE7U0FDMUMsQ0FBQyxDQUFDO1FBQ0gsS0FBSyxDQUFDLFVBQVUsQ0FBQyxhQUFhLENBQUMsSUFBSSxDQUFDLGNBQWMsQ0FBQyxDQUFDO1FBQ3BELEtBQUssQ0FBQyxXQUFXLENBQUMsY0FBYyxDQUFDLElBQUksQ0FBQyxjQUFjLENBQUMsQ0FBQztJQUN4RCxDQUFDO0NBQ0Y7QUFySUQsNENBcUlDIiwic291cmNlc0NvbnRlbnQiOlsiLyoqXG4gKiBNZW1iZXIgMyAoRGVvbikg4oCUIExhbWJkYSBmdW5jdGlvbnMgY29uc3RydWN0IGZvciBBZXJvR3VhcmQgdjIgYmFja2VuZCBoYW5kbGVycy5cbiAqXG4gKiBGdW5jdGlvbnNcbiAqIC0tLS0tLS0tLVxuICogLSBwdXRfcm9vbTogUE9TVCAvcm9vbXMsIFBVVCAvcm9vbXMve2lkfSAoMjU2IE1CLCAxMHMgdGltZW91dClcbiAqIC0gZ2V0X3BsYW46IEdFVCAvcm9vbXMve2lkfS9wbGFuICgyNTYgTUIsIDEwcyB0aW1lb3V0KVxuICogLSBmZWVkYmFjazogUE9TVCAvcm9vbXMve2lkfS9mZWVkYmFjayAoMjU2IE1CLCAxMHMgdGltZW91dClcbiAqIC0gcGFyc2Vfcm9vbTogUE9TVCAvcm9vbXMvcGFyc2UgKDI1NiBNQiwgMTBzIHRpbWVvdXQpXG4gKiAtIHJlZnJlc2hfb3V0ZG9vcjogRXZlbnRCcmlkZ2UgaG91cmx5IHRyaWdnZXIgKDI1NiBNQiwgMzBzIHRpbWVvdXQpXG4gKiAtIG5vdGlmeTogU3RlcCBGdW5jdGlvbnMgbm90aWZpY2F0aW9uIGRlbGl2ZXJ5ICgyNTYgTUIsIDEwcyB0aW1lb3V0KVxuICpcbiAqIEFsbCBmdW5jdGlvbnMgdXNlOlxuICogLSBQeXRob24gMy4xMiBydW50aW1lXG4gKiAtIEFSTTY0IGFyY2hpdGVjdHVyZSAoR3Jhdml0b24yIOKAlCBsb3dlciBjb3N0KVxuICogLSA3LWRheSBDbG91ZFdhdGNoIGxvZyByZXRlbnRpb25cbiAqL1xuXG5pbXBvcnQgKiBhcyBjZGsgZnJvbSAnYXdzLWNkay1saWInO1xuaW1wb3J0ICogYXMgZHluYW1vZGIgZnJvbSAnYXdzLWNkay1saWIvYXdzLWR5bmFtb2RiJztcbmltcG9ydCAqIGFzIGxhbWJkYSBmcm9tICdhd3MtY2RrLWxpYi9hd3MtbGFtYmRhJztcbmltcG9ydCAqIGFzIGxvZ3MgZnJvbSAnYXdzLWNkay1saWIvYXdzLWxvZ3MnO1xuaW1wb3J0IHsgQ29uc3RydWN0IH0gZnJvbSAnY29uc3RydWN0cyc7XG5cbmV4cG9ydCBpbnRlcmZhY2UgTGFtYmRhc0NvbnN0cnVjdFByb3BzIHtcbiAgcm9vbXNUYWJsZTogZHluYW1vZGIuVGFibGU7XG4gIG91dGRvb3JUYWJsZTogZHluYW1vZGIuVGFibGU7XG4gIHBsYW5zVGFibGU6IGR5bmFtb2RiLlRhYmxlO1xuICBldmVudHNUYWJsZTogZHluYW1vZGIuVGFibGU7XG4gIHBsYW5uZXJGdW5jdGlvbjogbGFtYmRhLklGdW5jdGlvbjtcbn1cblxuZXhwb3J0IGNsYXNzIExhbWJkYXNDb25zdHJ1Y3QgZXh0ZW5kcyBDb25zdHJ1Y3Qge1xuICBwdWJsaWMgcmVhZG9ubHkgcHV0Um9vbUZ1bmN0aW9uOiBsYW1iZGEuRnVuY3Rpb247XG4gIHB1YmxpYyByZWFkb25seSBnZXRQbGFuRnVuY3Rpb246IGxhbWJkYS5GdW5jdGlvbjtcbiAgcHVibGljIHJlYWRvbmx5IGZlZWRiYWNrRnVuY3Rpb246IGxhbWJkYS5GdW5jdGlvbjtcbiAgcHVibGljIHJlYWRvbmx5IHBhcnNlUm9vbUZ1bmN0aW9uOiBsYW1iZGEuRnVuY3Rpb247XG4gIHB1YmxpYyByZWFkb25seSByZWZyZXNoT3V0ZG9vckZ1bmN0aW9uOiBsYW1iZGEuRnVuY3Rpb247XG4gIHB1YmxpYyByZWFkb25seSBub3RpZnlGdW5jdGlvbjogbGFtYmRhLkZ1bmN0aW9uO1xuXG4gIGNvbnN0cnVjdG9yKHNjb3BlOiBDb25zdHJ1Y3QsIGlkOiBzdHJpbmcsIHByb3BzOiBMYW1iZGFzQ29uc3RydWN0UHJvcHMpIHtcbiAgICBzdXBlcihzY29wZSwgaWQpO1xuXG4gICAgY29uc3QgY29tbW9uRW52ID0ge1xuICAgICAgUk9PTVNfVEFCTEVfTkFNRTogcHJvcHMucm9vbXNUYWJsZS50YWJsZU5hbWUsXG4gICAgICBPVVRET09SX1RBQkxFX05BTUU6IHByb3BzLm91dGRvb3JUYWJsZS50YWJsZU5hbWUsXG4gICAgICBQTEFOU19UQUJMRV9OQU1FOiBwcm9wcy5wbGFuc1RhYmxlLnRhYmxlTmFtZSxcbiAgICAgIEVWRU5UU19UQUJMRV9OQU1FOiBwcm9wcy5ldmVudHNUYWJsZS50YWJsZU5hbWUsXG4gICAgICBQTEFOTkVSX0ZVTkNUSU9OX05BTUU6IHByb3BzLnBsYW5uZXJGdW5jdGlvbi5mdW5jdGlvbk5hbWUsXG4gICAgfTtcblxuICAgIC8vIFNoYXJlZCBMYW1iZGEgY29kZSBhc3NldCAoZnJvbSB3b3Jrc3BhY2Ugcm9vdCwgZXhjbHVkaW5nIGluZnJhc3RydWN0dXJlL2Nkay10cylcbiAgICAvLyBVc2UgYWJzb2x1dGUgcGF0aCBhbmQgZm9sbG93U3ltbGlua3M6ZmFsc2UgdG8gcHJldmVudCByZWN1cnNpdmUgY29weWluZ1xuICAgIGNvbnN0IHdvcmtzcGFjZVJvb3QgPSAnL1VzZXJzL2Rlb25yYWovRGVza3RvcC9WU0NPREUvVy9XaW50ZXItSGFja3MnO1xuICAgIGNvbnN0IGxhbWJkYUNvZGUgPSBsYW1iZGEuQ29kZS5mcm9tQXNzZXQod29ya3NwYWNlUm9vdCwge1xuICAgICAgZm9sbG93U3ltbGlua3M6IGNkay5TeW1saW5rRm9sbG93TW9kZS5ORVZFUixcbiAgICAgIGV4Y2x1ZGU6IFtcbiAgICAgICAgJ2luZnJhc3RydWN0dXJlL2Nkay10cycsXG4gICAgICAgICcuZ2l0JyxcbiAgICAgICAgJy52ZW52JyxcbiAgICAgICAgJ3Rlc3RzJyxcbiAgICAgICAgJyoqL19fcHljYWNoZV9fJyxcbiAgICAgICAgJyoqLyoucHljJyxcbiAgICAgICAgJy5weXRlc3RfY2FjaGUnLFxuICAgICAgICAnLmh5cG90aGVzaXMnLFxuICAgICAgICAnKi5lZ2ctaW5mbycsXG4gICAgICAgICdyZXBvcnRzJyxcbiAgICAgICAgJ2RhdGEnLFxuICAgICAgXSxcbiAgICB9KTtcblxuICAgIC8vIC0tLSBwdXRfcm9vbSAoQVBJIGhhbmRsZXI6IDI1NiBNQiwgMTBzKSAtLS1cbiAgICB0aGlzLnB1dFJvb21GdW5jdGlvbiA9IG5ldyBsYW1iZGEuRnVuY3Rpb24odGhpcywgJ1B1dFJvb21GdW5jdGlvbicsIHtcbiAgICAgIGZ1bmN0aW9uTmFtZTogJ2Flcm9ndWFyZC1wdXQtcm9vbScsXG4gICAgICBydW50aW1lOiBsYW1iZGEuUnVudGltZS5QWVRIT05fM18xMixcbiAgICAgIGFyY2hpdGVjdHVyZTogbGFtYmRhLkFyY2hpdGVjdHVyZS5BUk1fNjQsXG4gICAgICBtZW1vcnlTaXplOiAyNTYsXG4gICAgICB0aW1lb3V0OiBjZGsuRHVyYXRpb24uc2Vjb25kcygxMCksXG4gICAgICBjb2RlOiBsYW1iZGFDb2RlLFxuICAgICAgaGFuZGxlcjogJ2luZnJhc3RydWN0dXJlLmJhY2tlbmQuaGFuZGxlcnMucHV0X3Jvb20uaGFuZGxlcicsXG4gICAgICBkZXNjcmlwdGlvbjogJ0Flcm9HdWFyZCB2MiDigJQgUFVUIC9yb29tcyAoY3JlYXRlL3VwZGF0ZSByb29tIHByb2ZpbGUpJyxcbiAgICAgIGVudmlyb25tZW50OiBjb21tb25FbnYsXG4gICAgICBsb2dSZXRlbnRpb246IGxvZ3MuUmV0ZW50aW9uRGF5cy5PTkVfV0VFSyxcbiAgICB9KTtcbiAgICBwcm9wcy5yb29tc1RhYmxlLmdyYW50UmVhZFdyaXRlRGF0YSh0aGlzLnB1dFJvb21GdW5jdGlvbik7XG5cbiAgICAvLyAtLS0gZ2V0X3BsYW4gKEFQSSBoYW5kbGVyOiAyNTYgTUIsIDEwcykgLS0tXG4gICAgdGhpcy5nZXRQbGFuRnVuY3Rpb24gPSBuZXcgbGFtYmRhLkZ1bmN0aW9uKHRoaXMsICdHZXRQbGFuRnVuY3Rpb24nLCB7XG4gICAgICBmdW5jdGlvbk5hbWU6ICdhZXJvZ3VhcmQtZ2V0LXBsYW4nLFxuICAgICAgcnVudGltZTogbGFtYmRhLlJ1bnRpbWUuUFlUSE9OXzNfMTIsXG4gICAgICBhcmNoaXRlY3R1cmU6IGxhbWJkYS5BcmNoaXRlY3R1cmUuQVJNXzY0LFxuICAgICAgbWVtb3J5U2l6ZTogMjU2LFxuICAgICAgdGltZW91dDogY2RrLkR1cmF0aW9uLnNlY29uZHMoMTApLFxuICAgICAgY29kZTogbGFtYmRhQ29kZSxcbiAgICAgIGhhbmRsZXI6ICdpbmZyYXN0cnVjdHVyZS5iYWNrZW5kLmhhbmRsZXJzLmdldF9wbGFuLmhhbmRsZXInLFxuICAgICAgZGVzY3JpcHRpb246ICdBZXJvR3VhcmQgdjIg4oCUIEdFVCAvcm9vbXMve2lkfS9wbGFuJyxcbiAgICAgIGVudmlyb25tZW50OiBjb21tb25FbnYsXG4gICAgICBsb2dSZXRlbnRpb246IGxvZ3MuUmV0ZW50aW9uRGF5cy5PTkVfV0VFSyxcbiAgICB9KTtcbiAgICBwcm9wcy5yb29tc1RhYmxlLmdyYW50UmVhZERhdGEodGhpcy5nZXRQbGFuRnVuY3Rpb24pO1xuICAgIHByb3BzLnBsYW5zVGFibGUuZ3JhbnRSZWFkRGF0YSh0aGlzLmdldFBsYW5GdW5jdGlvbik7XG5cbiAgICAvLyAtLS0gZmVlZGJhY2sgKEFQSSBoYW5kbGVyOiAyNTYgTUIsIDEwcykgLS0tXG4gICAgdGhpcy5mZWVkYmFja0Z1bmN0aW9uID0gbmV3IGxhbWJkYS5GdW5jdGlvbih0aGlzLCAnRmVlZGJhY2tGdW5jdGlvbicsIHtcbiAgICAgIGZ1bmN0aW9uTmFtZTogJ2Flcm9ndWFyZC1mZWVkYmFjaycsXG4gICAgICBydW50aW1lOiBsYW1iZGEuUnVudGltZS5QWVRIT05fM18xMixcbiAgICAgIGFyY2hpdGVjdHVyZTogbGFtYmRhLkFyY2hpdGVjdHVyZS5BUk1fNjQsXG4gICAgICBtZW1vcnlTaXplOiAyNTYsXG4gICAgICB0aW1lb3V0OiBjZGsuRHVyYXRpb24uc2Vjb25kcygxMCksXG4gICAgICBjb2RlOiBsYW1iZGFDb2RlLFxuICAgICAgaGFuZGxlcjogJ2luZnJhc3RydWN0dXJlLmJhY2tlbmQuaGFuZGxlcnMuZmVlZGJhY2suaGFuZGxlcicsXG4gICAgICBkZXNjcmlwdGlvbjogJ0Flcm9HdWFyZCB2MiDigJQgUE9TVCAvcm9vbXMve2lkfS9mZWVkYmFjaycsXG4gICAgICBlbnZpcm9ubWVudDogY29tbW9uRW52LFxuICAgICAgbG9nUmV0ZW50aW9uOiBsb2dzLlJldGVudGlvbkRheXMuT05FX1dFRUssXG4gICAgfSk7XG4gICAgcHJvcHMucm9vbXNUYWJsZS5ncmFudFJlYWREYXRhKHRoaXMuZmVlZGJhY2tGdW5jdGlvbik7XG4gICAgcHJvcHMuZXZlbnRzVGFibGUuZ3JhbnRXcml0ZURhdGEodGhpcy5mZWVkYmFja0Z1bmN0aW9uKTtcblxuICAgIC8vIC0tLSBwYXJzZV9yb29tIChBUEkgaGFuZGxlcjogMjU2IE1CLCAxMHMpIC0tLVxuICAgIHRoaXMucGFyc2VSb29tRnVuY3Rpb24gPSBuZXcgbGFtYmRhLkZ1bmN0aW9uKHRoaXMsICdQYXJzZVJvb21GdW5jdGlvbicsIHtcbiAgICAgIGZ1bmN0aW9uTmFtZTogJ2Flcm9ndWFyZC1wYXJzZS1yb29tJyxcbiAgICAgIHJ1bnRpbWU6IGxhbWJkYS5SdW50aW1lLlBZVEhPTl8zXzEyLFxuICAgICAgYXJjaGl0ZWN0dXJlOiBsYW1iZGEuQXJjaGl0ZWN0dXJlLkFSTV82NCxcbiAgICAgIG1lbW9yeVNpemU6IDI1NixcbiAgICAgIHRpbWVvdXQ6IGNkay5EdXJhdGlvbi5zZWNvbmRzKDEwKSxcbiAgICAgIGNvZGU6IGxhbWJkYUNvZGUsXG4gICAgICBoYW5kbGVyOiAnaW5mcmFzdHJ1Y3R1cmUuYmFja2VuZC5oYW5kbGVycy5wYXJzZV9yb29tLmhhbmRsZXInLFxuICAgICAgZGVzY3JpcHRpb246ICdBZXJvR3VhcmQgdjIg4oCUIFBPU1QgL3Jvb21zL3BhcnNlIChkZXRlcm1pbmlzdGljIGtleXdvcmQgZXh0cmFjdGlvbiknLFxuICAgICAgZW52aXJvbm1lbnQ6IGNvbW1vbkVudixcbiAgICAgIGxvZ1JldGVudGlvbjogbG9ncy5SZXRlbnRpb25EYXlzLk9ORV9XRUVLLFxuICAgIH0pO1xuICAgIC8vIHBhcnNlX3Jvb20gZG9lcyBub3QgYWNjZXNzIER5bmFtb0RCIOKAlCBwdXJlIGZ1bmN0aW9uXG5cbiAgICAvLyAtLS0gcmVmcmVzaF9vdXRkb29yIChFdmVudEJyaWRnZSBoYW5kbGVyOiAyNTYgTUIsIDMwcykgLS0tXG4gICAgdGhpcy5yZWZyZXNoT3V0ZG9vckZ1bmN0aW9uID0gbmV3IGxhbWJkYS5GdW5jdGlvbih0aGlzLCAnUmVmcmVzaE91dGRvb3JGdW5jdGlvbicsIHtcbiAgICAgIGZ1bmN0aW9uTmFtZTogJ2Flcm9ndWFyZC1yZWZyZXNoLW91dGRvb3InLFxuICAgICAgcnVudGltZTogbGFtYmRhLlJ1bnRpbWUuUFlUSE9OXzNfMTIsXG4gICAgICBhcmNoaXRlY3R1cmU6IGxhbWJkYS5BcmNoaXRlY3R1cmUuQVJNXzY0LFxuICAgICAgbWVtb3J5U2l6ZTogMjU2LFxuICAgICAgdGltZW91dDogY2RrLkR1cmF0aW9uLnNlY29uZHMoMzApLFxuICAgICAgY29kZTogbGFtYmRhQ29kZSxcbiAgICAgIGhhbmRsZXI6ICdpbmZyYXN0cnVjdHVyZS5iYWNrZW5kLmhhbmRsZXJzLnJlZnJlc2hfb3V0ZG9vci5oYW5kbGVyJyxcbiAgICAgIGRlc2NyaXB0aW9uOiAnQWVyb0d1YXJkIHYyIOKAlCBFdmVudEJyaWRnZSBob3VybHkgb3V0ZG9vciByZWZyZXNoJyxcbiAgICAgIGVudmlyb25tZW50OiBjb21tb25FbnYsXG4gICAgICBsb2dSZXRlbnRpb246IGxvZ3MuUmV0ZW50aW9uRGF5cy5PTkVfV0VFSyxcbiAgICB9KTtcbiAgICBwcm9wcy5yb29tc1RhYmxlLmdyYW50UmVhZERhdGEodGhpcy5yZWZyZXNoT3V0ZG9vckZ1bmN0aW9uKTtcbiAgICBwcm9wcy5vdXRkb29yVGFibGUuZ3JhbnRSZWFkV3JpdGVEYXRhKHRoaXMucmVmcmVzaE91dGRvb3JGdW5jdGlvbik7XG5cbiAgICAvLyAtLS0gbm90aWZ5IChTdGVwIEZ1bmN0aW9ucyBoYW5kbGVyOiAyNTYgTUIsIDEwcykgLS0tXG4gICAgdGhpcy5ub3RpZnlGdW5jdGlvbiA9IG5ldyBsYW1iZGEuRnVuY3Rpb24odGhpcywgJ05vdGlmeUZ1bmN0aW9uJywge1xuICAgICAgZnVuY3Rpb25OYW1lOiAnYWVyb2d1YXJkLW5vdGlmeScsXG4gICAgICBydW50aW1lOiBsYW1iZGEuUnVudGltZS5QWVRIT05fM18xMixcbiAgICAgIGFyY2hpdGVjdHVyZTogbGFtYmRhLkFyY2hpdGVjdHVyZS5BUk1fNjQsXG4gICAgICBtZW1vcnlTaXplOiAyNTYsXG4gICAgICB0aW1lb3V0OiBjZGsuRHVyYXRpb24uc2Vjb25kcygxMCksXG4gICAgICBjb2RlOiBsYW1iZGFDb2RlLFxuICAgICAgaGFuZGxlcjogJ2luZnJhc3RydWN0dXJlLmJhY2tlbmQuaGFuZGxlcnMubm90aWZ5LmhhbmRsZXInLFxuICAgICAgZGVzY3JpcHRpb246ICdBZXJvR3VhcmQgdjIg4oCUIFN0ZXAgRnVuY3Rpb25zIG5vdGlmaWNhdGlvbiBkZWxpdmVyeScsXG4gICAgICBlbnZpcm9ubWVudDogY29tbW9uRW52LFxuICAgICAgbG9nUmV0ZW50aW9uOiBsb2dzLlJldGVudGlvbkRheXMuT05FX1dFRUssXG4gICAgfSk7XG4gICAgcHJvcHMucm9vbXNUYWJsZS5ncmFudFJlYWREYXRhKHRoaXMubm90aWZ5RnVuY3Rpb24pO1xuICAgIHByb3BzLmV2ZW50c1RhYmxlLmdyYW50V3JpdGVEYXRhKHRoaXMubm90aWZ5RnVuY3Rpb24pO1xuICB9XG59XG4iXX0=