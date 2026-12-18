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
//# sourceMappingURL=data:application/json;base64,eyJ2ZXJzaW9uIjozLCJmaWxlIjoibGFtYmRhcy5qcyIsInNvdXJjZVJvb3QiOiIiLCJzb3VyY2VzIjpbImxhbWJkYXMudHMiXSwibmFtZXMiOltdLCJtYXBwaW5ncyI6IjtBQUFBOzs7Ozs7Ozs7Ozs7Ozs7O0dBZ0JHOzs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7QUFFSCxpREFBbUM7QUFFbkMsK0RBQWlEO0FBQ2pELDJEQUE2QztBQUM3QywyQ0FBdUM7QUFVdkMsTUFBYSxnQkFBaUIsU0FBUSxzQkFBUztJQUM3QixlQUFlLENBQWtCO0lBQ2pDLGVBQWUsQ0FBa0I7SUFDakMsZ0JBQWdCLENBQWtCO0lBQ2xDLGlCQUFpQixDQUFrQjtJQUNuQyxzQkFBc0IsQ0FBa0I7SUFDeEMsY0FBYyxDQUFrQjtJQUVoRCxZQUFZLEtBQWdCLEVBQUUsRUFBVSxFQUFFLEtBQTRCO1FBQ3BFLEtBQUssQ0FBQyxLQUFLLEVBQUUsRUFBRSxDQUFDLENBQUM7UUFFakIsTUFBTSxTQUFTLEdBQUc7WUFDaEIsZ0JBQWdCLEVBQUUsS0FBSyxDQUFDLFVBQVUsQ0FBQyxTQUFTO1lBQzVDLGtCQUFrQixFQUFFLEtBQUssQ0FBQyxZQUFZLENBQUMsU0FBUztZQUNoRCxnQkFBZ0IsRUFBRSxLQUFLLENBQUMsVUFBVSxDQUFDLFNBQVM7WUFDNUMsaUJBQWlCLEVBQUUsS0FBSyxDQUFDLFdBQVcsQ0FBQyxTQUFTO1lBQzlDLHFCQUFxQixFQUFFLEtBQUssQ0FBQyxlQUFlLENBQUMsWUFBWTtTQUMxRCxDQUFDO1FBRUYsa0ZBQWtGO1FBQ2xGLDBFQUEwRTtRQUMxRSxNQUFNLGFBQWEsR0FBRyw4Q0FBOEMsQ0FBQztRQUNyRSxNQUFNLFVBQVUsR0FBRyxNQUFNLENBQUMsSUFBSSxDQUFDLFNBQVMsQ0FBQyxhQUFhLEVBQUU7WUFDdEQsY0FBYyxFQUFFLEdBQUcsQ0FBQyxpQkFBaUIsQ0FBQyxLQUFLO1lBQzNDLE9BQU8sRUFBRTtnQkFDUCx1QkFBdUI7Z0JBQ3ZCLE1BQU07Z0JBQ04sT0FBTztnQkFDUCxPQUFPO2dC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RSxZQUFZLEVBQUUsa0JBQWtCO1lBQ2hDLE9BQU8sRUFBRSxNQUFNLENBQUMsT0FBTyxDQUFDLFdBQVc7WUFDbkMsWUFBWSxFQUFFLE1BQU0sQ0FBQyxZQUFZLENBQUMsTUFBTTtZQUN4QyxVQUFVLEVBQUUsR0FBRztZQUNmLE9BQU8sRUFBRSxHQUFHLENBQUMsUUFBUSxDQUFDLE9BQU8sQ0FBQyxFQUFFLENBQUM7WUFDakMsSUFBSSxFQUFFLFVBQVU7WUFDaEIsT0FBTyxFQUFFLGdEQUFnRDtZQUN6RCxXQUFXLEVBQUUscURBQXFEO1lBQ2xFLFdBQVcsRUFBRSxTQUFTO1lBQ3RCLFlBQVksRUFBRSxJQUFJLENBQUMsYUFBYSxDQUFDLFFBQVE7U0FDMUMsQ0FBQyxDQUFDO1FBQ0gsS0FBSyxDQUFDLFVBQVUsQ0FBQyxhQUFhLENBQUMsSUFBSSxDQUFDLGNBQWMsQ0FBQyxDQUFDO1FBQ3BELEtBQUssQ0FBQyxXQUFXLENBQUMsY0FBYyxDQUFDLElBQUksQ0FBQyxjQUFjLENBQUMsQ0FBQztJQUN4RCxDQUFDO0NBQ0Y7QUFySUQsNENBcUlDIiwic291cmNlc0NvbnRlbnQiOlsiLyoqXG4gKiBNZW1iZXIgMyAoRGVvbikg4oCUIExhbWJkYSBmdW5jdGlvbnMgY29uc3RydWN0IGZvciBBZXJvR3VhcmQgdjIgYmFja2VuZCBoYW5kbGVycy5cbiAqIFxuICogRnVuY3Rpb25zXG4gKiAtLS0tLS0tLS1cbiAqIC0gcHV0X3Jvb206IFBPU1QgL3Jvb21zLCBQVVQgL3Jvb21zL3tpZH0gKDI1NiBNQiwgMTBzIHRpbWVvdXQpXG4gKiAtIGdldF9wbGFuOiBHRVQgL3Jvb21zL3tpZH0vcGxhbiAoMjU2IE1CLCAxMHMgdGltZW91dClcbiAqIC0gZmVlZGJhY2s6IFBPU1QgL3Jvb21zL3tpZH0vZmVlZGJhY2sgKDI1NiBNQiwgMTBzIHRpbWVvdXQpXG4gKiAtIHBhcnNlX3Jvb206IFBPU1QgL3Jvb21zL3BhcnNlICgyNTYgTUIsIDEwcyB0aW1lb3V0KVxuICogLSByZWZyZXNoX291dGRvb3I6IEV2ZW50QnJpZGdlIGhvdXJseSB0cmlnZ2VyICgyNTYgTUIsIDMwcyB0aW1lb3V0KVxuICogLSBub3RpZnk6IFN0ZXAgRnVuY3Rpb25zIG5vdGlmaWNhdGlvbiBkZWxpdmVyeSAoMjU2IE1CLCAxMHMgdGltZW91dClcbiAqIFxuICogQWxsIGZ1bmN0aW9ucyB1c2U6XG4gKiAtIFB5dGhvbiAzLjEyIHJ1bnRpbWVcbiAqIC0gQVJNNjQgYXJjaGl0ZWN0dXJlIChHcmF2aXRvbjIg4oCUIGxvd2VyIGNvc3QpXG4gKiAtIDctZGF5IENsb3VkV2F0Y2ggbG9nIHJldGVudGlvblxuICovXG5cbmltcG9ydCAqIGFzIGNkayBmcm9tICdhd3MtY2RrLWxpYic7XG5pbXBvcnQgKiBhcyBkeW5hbW9kYiBmcm9tICdhd3MtY2RrLWxpYi9hd3MtZHluYW1vZGInO1xuaW1wb3J0ICogYXMgbGFtYmRhIGZyb20gJ2F3cy1jZGstbGliL2F3cy1sYW1iZGEnO1xuaW1wb3J0ICogYXMgbG9ncyBmcm9tICdhd3MtY2RrLWxpYi9hd3MtbG9ncyc7XG5pbXBvcnQgeyBDb25zdHJ1Y3QgfSBmcm9tICdjb25zdHJ1Y3RzJztcblxuZXhwb3J0IGludGVyZmFjZSBMYW1iZGFzQ29uc3RydWN0UHJvcHMge1xuICByb29tc1RhYmxlOiBkeW5hbW9kYi5UYWJsZTtcbiAgb3V0ZG9vclRhYmxlOiBkeW5hbW9kYi5UYWJsZTtcbiAgcGxhbnNUYWJsZTogZHluYW1vZGIuVGFibGU7XG4gIGV2ZW50c1RhYmxlOiBkeW5hbW9kYi5UYWJsZTtcbiAgcGxhbm5lckZ1bmN0aW9uOiBsYW1iZGEuSUZ1bmN0aW9uO1xufVxuXG5leHBvcnQgY2xhc3MgTGFtYmRhc0NvbnN0cnVjdCBleHRlbmRzIENvbnN0cnVjdCB7XG4gIHB1YmxpYyByZWFkb25seSBwdXRSb29tRnVuY3Rpb246IGxhbWJkYS5GdW5jdGlvbjtcbiAgcHVibGljIHJlYWRvbmx5IGdldFBsYW5GdW5jdGlvbjogbGFtYmRhLkZ1bmN0aW9uO1xuICBwdWJsaWMgcmVhZG9ubHkgZmVlZGJhY2tGdW5jdGlvbjogbGFtYmRhLkZ1bmN0aW9uO1xuICBwdWJsaWMgcmVhZG9ubHkgcGFyc2VSb29tRnVuY3Rpb246IGxhbWJkYS5GdW5jdGlvbjtcbiAgcHVibGljIHJlYWRvbmx5IHJlZnJlc2hPdXRkb29yRnVuY3Rpb246IGxhbWJkYS5GdW5jdGlvbjtcbiAgcHVibGljIHJlYWRvbmx5IG5vdGlmeUZ1bmN0aW9uOiBsYW1iZGEuRnVuY3Rpb247XG5cbiAgY29uc3RydWN0b3Ioc2NvcGU6IENvbnN0cnVjdCwgaWQ6IHN0cmluZywgcHJvcHM6IExhbWJkYXNDb25zdHJ1Y3RQcm9wcykge1xuICAgIHN1cGVyKHNjb3BlLCBpZCk7XG5cbiAgICBjb25zdCBjb21tb25FbnYgPSB7XG4gICAgICBST09NU19UQUJMRV9OQU1FOiBwcm9wcy5yb29tc1RhYmxlLnRhYmxlTmFtZSxcbiAgICAgIE9VVERPT1JfVEFCTEVfTkFNRTogcHJvcHMub3V0ZG9vclRhYmxlLnRhYmxlTmFtZSxcbiAgICAgIFBMQU5TX1RBQkxFX05BTUU6IHByb3BzLnBsYW5zVGFibGUudGFibGVOYW1lLFxuICAgICAgRVZFTlRTX1RBQkxFX05BTUU6IHByb3BzLmV2ZW50c1RhYmxlLnRhYmxlTmFtZSxcbiAgICAgIFBMQU5ORVJfRlVOQ1RJT05fTkFNRTogcHJvcHMucGxhbm5lckZ1bmN0aW9uLmZ1bmN0aW9uTmFtZSxcbiAgICB9O1xuXG4gICAgLy8gU2hhcmVkIExhbWJkYSBjb2RlIGFzc2V0IChmcm9tIHdvcmtzcGFjZSByb290LCBleGNsdWRpbmcgaW5mcmFzdHJ1Y3R1cmUvY2RrLXRzKVxuICAgIC8vIFVzZSBhYnNvbHV0ZSBwYXRoIGFuZCBmb2xsb3dTeW1saW5rczpmYWxzZSB0byBwcmV2ZW50IHJlY3Vyc2l2ZSBjb3B5aW5nXG4gICAgY29uc3Qgd29ya3NwYWNlUm9vdCA9ICcvVXNlcnMvZGVvbnJhai9EZXNrdG9wL1ZTQ09ERS9XL1dpbnRlci1IYWNrcyc7XG4gICAgY29uc3QgbGFtYmRhQ29kZSA9IGxhbWJkYS5Db2RlLmZyb21Bc3NldCh3b3Jrc3BhY2VSb290LCB7XG4gICAgICBmb2xsb3dTeW1saW5rczogY2RrLlN5bWxpbmtGb2xsb3dNb2RlLk5FVkVSLFxuICAgICAgZXhjbHVkZTogW1xuICAgICAgICAnaW5mcmFzdHJ1Y3R1cmUvY2RrLXRzJyxcbiAgICAgICAgJy5naXQnLFxuICAgICAgICAnLnZlbnYnLFxuICAgICAgICAndGVzdHMnLFxuICAgICAgICAnKiovX19weWNhY2hlX18nLFxuICAgICAgICAnKiovKi5weWMnLFxuICAgICAgICAnLnB5dGVzdF9jYWNoZScsXG4gICAgICAgICcuaHlwb3RoZXNpcycsXG4gICAgICAgICcqLmVnZy1pbmZvJyxcbiAgICAgICAgJ3JlcG9ydHMnLFxuICAgICAgICAnZGF0YScsXG4gICAgICBdLFxuICAgIH0pO1xuXG4gICAgLy8gLS0tIHB1dF9yb29tIChBUEkgaGFuZGxlcjogMjU2IE1CLCAxMHMpIC0tLVxuICAgIHRoaXMucHV0Um9vbUZ1bmN0aW9uID0gbmV3IGxhbWJkYS5GdW5jdGlvbih0aGlzLCAnUHV0Um9vbUZ1bmN0aW9uJywge1xuICAgICAgZnVuY3Rpb25OYW1lOiAnYWVyb2d1YXJkLXB1dC1yb29tJyxcbiAgICAgIHJ1bnRpbWU6IGxhbWJkYS5SdW50aW1lLlBZVEhPTl8zXzEyLFxuICAgICAgYXJjaGl0ZWN0dXJlOiBsYW1iZGEuQXJjaGl0ZWN0dXJlLkFSTV82NCxcbiAgICAgIG1lbW9yeVNpemU6IDI1NixcbiAgICAgIHRpbWVvdXQ6IGNkay5EdXJhdGlvbi5zZWNvbmRzKDEwKSxcbiAgICAgIGNvZGU6IGxhbWJkYUNvZGUsXG4gICAgICBoYW5kbGVyOiAnaW5mcmFzdHJ1Y3R1cmUuYmFja2VuZC5oYW5kbGVycy5wdXRfcm9vbS5oYW5kbGVyJyxcbiAgICAgIGRlc2NyaXB0aW9uOiAnQWVyb0d1YXJkIHYyIOKAlCBQVVQgL3Jvb21zIChjcmVhdGUvdXBkYXRlIHJvb20gcHJvZmlsZSknLFxuICAgICAgZW52aXJvbm1lbnQ6IGNvbW1vbkVudixcbiAgICAgIGxvZ1JldGVudGlvbjogbG9ncy5SZXRlbnRpb25EYXlzLk9ORV9XRUVLLFxuICAgIH0pO1xuICAgIHByb3BzLnJvb21zVGFibGUuZ3JhbnRSZWFkV3JpdGVEYXRhKHRoaXMucHV0Um9vbUZ1bmN0aW9uKTtcblxuICAgIC8vIC0tLSBnZXRfcGxhbiAoQVBJIGhhbmRsZXI6IDI1NiBNQiwgMTBzKSAtLS1cbiAgICB0aGlzLmdldFBsYW5GdW5jdGlvbiA9IG5ldyBsYW1iZGEuRnVuY3Rpb24odGhpcywgJ0dldFBsYW5GdW5jdGlvbicsIHtcbiAgICAgIGZ1bmN0aW9uTmFtZTogJ2Flcm9ndWFyZC1nZXQtcGxhbicsXG4gICAgICBydW50aW1lOiBsYW1iZGEuUnVudGltZS5QWVRIT05fM18xMixcbiAgICAgIGFyY2hpdGVjdHVyZTogbGFtYmRhLkFyY2hpdGVjdHVyZS5BUk1fNjQsXG4gICAgICBtZW1vcnlTaXplOiAyNTYsXG4gICAgICB0aW1lb3V0OiBjZGsuRHVyYXRpb24uc2Vjb25kcygxMCksXG4gICAgICBjb2RlOiBsYW1iZGFDb2RlLFxuICAgICAgaGFuZGxlcjogJ2luZnJhc3RydWN0dXJlLmJhY2tlbmQuaGFuZGxlcnMuZ2V0X3BsYW4uaGFuZGxlcicsXG4gICAgICBkZXNjcmlwdGlvbjogJ0Flcm9HdWFyZCB2MiDigJQgR0VUIC9yb29tcy97aWR9L3BsYW4nLFxuICAgICAgZW52aXJvbm1lbnQ6IGNvbW1vbkVudixcbiAgICAgIGxvZ1JldGVudGlvbjogbG9ncy5SZXRlbnRpb25EYXlzLk9ORV9XRUVLLFxuICAgIH0pO1xuICAgIHByb3BzLnJvb21zVGFibGUuZ3JhbnRSZWFkRGF0YSh0aGlzLmdldFBsYW5GdW5jdGlvbik7XG4gICAgcHJvcHMucGxhbnNUYWJsZS5ncmFudFJlYWREYXRhKHRoaXMuZ2V0UGxhbkZ1bmN0aW9uKTtcblxuICAgIC8vIC0tLSBmZWVkYmFjayAoQVBJIGhhbmRsZXI6IDI1NiBNQiwgMTBzKSAtLS1cbiAgICB0aGlzLmZlZWRiYWNrRnVuY3Rpb24gPSBuZXcgbGFtYmRhLkZ1bmN0aW9uKHRoaXMsICdGZWVkYmFja0Z1bmN0aW9uJywge1xuICAgICAgZnVuY3Rpb25OYW1lOiAnYWVyb2d1YXJkLWZlZWRiYWNrJyxcbiAgICAgIHJ1bnRpbWU6IGxhbWJkYS5SdW50aW1lLlBZVEhPTl8zXzEyLFxuICAgICAgYXJjaGl0ZWN0dXJlOiBsYW1iZGEuQXJjaGl0ZWN0dXJlLkFSTV82NCxcbiAgICAgIG1lbW9yeVNpemU6IDI1NixcbiAgICAgIHRpbWVvdXQ6IGNkay5EdXJhdGlvbi5zZWNvbmRzKDEwKSxcbiAgICAgIGNvZGU6IGxhbWJkYUNvZGUsXG4gICAgICBoYW5kbGVyOiAnaW5mcmFzdHJ1Y3R1cmUuYmFja2VuZC5oYW5kbGVycy5mZWVkYmFjay5oYW5kbGVyJyxcbiAgICAgIGRlc2NyaXB0aW9uOiAnQWVyb0d1YXJkIHYyIOKAlCBQT1NUIC9yb29tcy97aWR9L2ZlZWRiYWNrJyxcbiAgICAgIGVudmlyb25tZW50OiBjb21tb25FbnYsXG4gICAgICBsb2dSZXRlbnRpb246IGxvZ3MuUmV0ZW50aW9uRGF5cy5PTkVfV0VFSyxcbiAgICB9KTtcbiAgICBwcm9wcy5yb29tc1RhYmxlLmdyYW50UmVhZERhdGEodGhpcy5mZWVkYmFja0Z1bmN0aW9uKTtcbiAgICBwcm9wcy5ldmVudHNUYWJsZS5ncmFudFdyaXRlRGF0YSh0aGlzLmZlZWRiYWNrRnVuY3Rpb24pO1xuXG4gICAgLy8gLS0tIHBhcnNlX3Jvb20gKEFQSSBoYW5kbGVyOiAyNTYgTUIsIDEwcykgLS0tXG4gICAgdGhpcy5wYXJzZVJvb21GdW5jdGlvbiA9IG5ldyBsYW1iZGEuRnVuY3Rpb24odGhpcywgJ1BhcnNlUm9vbUZ1bmN0aW9uJywge1xuICAgICAgZnVuY3Rpb25OYW1lOiAnYWVyb2d1YXJkLXBhcnNlLXJvb20nLFxuICAgICAgcnVudGltZTogbGFtYmRhLlJ1bnRpbWUuUFlUSE9OXzNfMTIsXG4gICAgICBhcmNoaXRlY3R1cmU6IGxhbWJkYS5BcmNoaXRlY3R1cmUuQVJNXzY0LFxuICAgICAgbWVtb3J5U2l6ZTogMjU2LFxuICAgICAgdGltZW91dDogY2RrLkR1cmF0aW9uLnNlY29uZHMoMTApLFxuICAgICAgY29kZTogbGFtYmRhQ29kZSxcbiAgICAgIGhhbmRsZXI6ICdpbmZyYXN0cnVjdHVyZS5iYWNrZW5kLmhhbmRsZXJzLnBhcnNlX3Jvb20uaGFuZGxlcicsXG4gICAgICBkZXNjcmlwdGlvbjogJ0Flcm9HdWFyZCB2MiDigJQgUE9TVCAvcm9vbXMvcGFyc2UgKGRldGVybWluaXN0aWMga2V5d29yZCBleHRyYWN0aW9uKScsXG4gICAgICBlbnZpcm9ubWVudDogY29tbW9uRW52LFxuICAgICAgbG9nUmV0ZW50aW9uOiBsb2dzLlJldGVudGlvbkRheXMuT05FX1dFRUssXG4gICAgfSk7XG4gICAgLy8gcGFyc2Vfcm9vbSBkb2VzIG5vdCBhY2Nlc3MgRHluYW1vREIg4oCUIHB1cmUgZnVuY3Rpb25cblxuICAgIC8vIC0tLSByZWZyZXNoX291dGRvb3IgKEV2ZW50QnJpZGdlIGhhbmRsZXI6IDI1NiBNQiwgMzBzKSAtLS1cbiAgICB0aGlzLnJlZnJlc2hPdXRkb29yRnVuY3Rpb24gPSBuZXcgbGFtYmRhLkZ1bmN0aW9uKHRoaXMsICdSZWZyZXNoT3V0ZG9vckZ1bmN0aW9uJywge1xuICAgICAgZnVuY3Rpb25OYW1lOiAnYWVyb2d1YXJkLXJlZnJlc2gtb3V0ZG9vcicsXG4gICAgICBydW50aW1lOiBsYW1iZGEuUnVudGltZS5QWVRIT05fM18xMixcbiAgICAgIGFyY2hpdGVjdHVyZTogbGFtYmRhLkFyY2hpdGVjdHVyZS5BUk1fNjQsXG4gICAgICBtZW1vcnlTaXplOiAyNTYsXG4gICAgICB0aW1lb3V0OiBjZGsuRHVyYXRpb24uc2Vjb25kcygzMCksXG4gICAgICBjb2RlOiBsYW1iZGFDb2RlLFxuICAgICAgaGFuZGxlcjogJ2luZnJhc3RydWN0dXJlLmJhY2tlbmQuaGFuZGxlcnMucmVmcmVzaF9vdXRkb29yLmhhbmRsZXInLFxuICAgICAgZGVzY3JpcHRpb246ICdBZXJvR3VhcmQgdjIg4oCUIEV2ZW50QnJpZGdlIGhvdXJseSBvdXRkb29yIHJlZnJlc2gnLFxuICAgICAgZW52aXJvbm1lbnQ6IGNvbW1vbkVudixcbiAgICAgIGxvZ1JldGVudGlvbjogbG9ncy5SZXRlbnRpb25EYXlzLk9ORV9XRUVLLFxuICAgIH0pO1xuICAgIHByb3BzLnJvb21zVGFibGUuZ3JhbnRSZWFkRGF0YSh0aGlzLnJlZnJlc2hPdXRkb29yRnVuY3Rpb24pO1xuICAgIHByb3BzLm91dGRvb3JUYWJsZS5ncmFudFJlYWRXcml0ZURhdGEodGhpcy5yZWZyZXNoT3V0ZG9vckZ1bmN0aW9uKTtcblxuICAgIC8vIC0tLSBub3RpZnkgKFN0ZXAgRnVuY3Rpb25zIGhhbmRsZXI6IDI1NiBNQiwgMTBzKSAtLS1cbiAgICB0aGlzLm5vdGlmeUZ1bmN0aW9uID0gbmV3IGxhbWJkYS5GdW5jdGlvbih0aGlzLCAnTm90aWZ5RnVuY3Rpb24nLCB7XG4gICAgICBmdW5jdGlvbk5hbWU6ICdhZXJvZ3VhcmQtbm90aWZ5JyxcbiAgICAgIHJ1bnRpbWU6IGxhbWJkYS5SdW50aW1lLlBZVEhPTl8zXzEyLFxuICAgICAgYXJjaGl0ZWN0dXJlOiBsYW1iZGEuQXJjaGl0ZWN0dXJlLkFSTV82NCxcbiAgICAgIG1lbW9yeVNpemU6IDI1NixcbiAgICAgIHRpbWVvdXQ6IGNkay5EdXJhdGlvbi5zZWNvbmRzKDEwKSxcbiAgICAgIGNvZGU6IGxhbWJkYUNvZGUsXG4gICAgICBoYW5kbGVyOiAnaW5mcmFzdHJ1Y3R1cmUuYmFja2VuZC5oYW5kbGVycy5ub3RpZnkuaGFuZGxlcicsXG4gICAgICBkZXNjcmlwdGlvbjogJ0Flcm9HdWFyZCB2MiDigJQgU3RlcCBGdW5jdGlvbnMgbm90aWZpY2F0aW9uIGRlbGl2ZXJ5JyxcbiAgICAgIGVudmlyb25tZW50OiBjb21tb25FbnYsXG4gICAgICBsb2dSZXRlbnRpb246IGxvZ3MuUmV0ZW50aW9uRGF5cy5PTkVfV0VFSyxcbiAgICB9KTtcbiAgICBwcm9wcy5yb29tc1RhYmxlLmdyYW50UmVhZERhdGEodGhpcy5ub3RpZnlGdW5jdGlvbik7XG4gICAgcHJvcHMuZXZlbnRzVGFibGUuZ3JhbnRXcml0ZURhdGEodGhpcy5ub3RpZnlGdW5jdGlvbik7XG4gIH1cbn1cbiJdfQ==