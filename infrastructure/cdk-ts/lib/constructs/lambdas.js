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
const iam = __importStar(require("aws-cdk-lib/aws-iam"));
const lambda = __importStar(require("aws-cdk-lib/aws-lambda"));
const logs = __importStar(require("aws-cdk-lib/aws-logs"));
const path = __importStar(require("path"));
const constructs_1 = require("constructs");
class LambdasConstruct extends constructs_1.Construct {
    putRoomFunction;
    getPlanFunction;
    feedbackFunction;
    parseRoomFunction;
    refreshOutdoorFunction;
    notifyFunction;
    forecastFunction;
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
        // Use path.resolve to compute workspace root relative to this file
        // __dirname is infrastructure/cdk-ts/lib/constructs, so ../../../.. gets to workspace root
        const lambdaCode = lambda.Code.fromAsset(path.resolve(__dirname, '../../../..'), {
            followSymlinks: cdk.SymlinkFollowMode.NEVER,
            exclude: [
                'infrastructure/cdk-ts',
                'infrastructure/cdk-ts/**',
                'mobile',
                'mobile/**',
                '.git',
                '.git/**',
                '.venv',
                '.venv/**',
                'tests',
                'tests/**',
                '__pycache__',
                '**/__pycache__',
                '**/__pycache__/**',
                '**/*.pyc',
                '.pytest_cache',
                '.pytest_cache/**',
                '.hypothesis',
                '.hypothesis/**',
                '*.egg-info',
                '*.egg-info/**',
                'reports',
                'reports/**',
                'data',
                'data/**',
                '.github',
                '.github/**',
                'node_modules',
                'node_modules/**',
                'cdk.out',
                'cdk.out/**',
            ],
            ignoreMode: cdk.IgnoreMode.GIT,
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
        // Grant SES SendEmail permission to notify Lambda
        this.notifyFunction.addToRolePolicy(new iam.PolicyStatement({
            effect: iam.Effect.ALLOW,
            actions: ['ses:SendEmail', 'ses:SendRawEmail'],
            resources: ['*'],
        }));
        // --- forecast (API handler: 256 MB, 15s) ---
        this.forecastFunction = new lambda.Function(this, 'ForecastFunction', {
            functionName: 'aeroguard-forecast',
            runtime: lambda.Runtime.PYTHON_3_12,
            architecture: lambda.Architecture.ARM_64,
            memorySize: 256,
            timeout: cdk.Duration.seconds(15),
            code: lambdaCode,
            handler: 'infrastructure.backend.handlers.forecast.handler',
            description: 'AeroGuard v2 — GET /forecast (Open-Meteo weather proxy)',
            environment: commonEnv,
            logRetention: logs.RetentionDays.ONE_WEEK,
        });
        // forecast does not access DynamoDB — only calls Open-Meteo API
    }
}
exports.LambdasConstruct = LambdasConstruct;
//# sourceMappingURL=data:application/json;base64,eyJ2ZXJzaW9uIjozLCJmaWxlIjoibGFtYmRhcy5qcyIsInNvdXJjZVJvb3QiOiIiLCJzb3VyY2VzIjpbImxhbWJkYXMudHMiXSwibmFtZXMiOltdLCJtYXBwaW5ncyI6IjtBQUFBOzs7Ozs7Ozs7Ozs7Ozs7O0dBZ0JHOzs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7QUFFSCxpREFBbUM7QUFFbkMseURBQTJDO0FBQzNDLCtEQUFpRDtBQUNqRCwyREFBNkM7QUFDN0MsMkNBQTZCO0FBQzdCLDJDQUF1QztBQVV2QyxNQUFhLGdCQUFpQixTQUFRLHNCQUFTO0lBQzdCLGVBQWUsQ0FBa0I7SUFDakMsZUFBZSxDQUFrQjtJQUNqQyxnQkFBZ0IsQ0FBa0I7SUFDbEMsaUJBQWlCLENBQWtCO0lBQ25DLHNCQUFzQixDQUFrQjtJQUN4QyxjQUFjLENBQWtCO0lBQ2hDLGdCQUFnQixDQUFrQjtJQUVsRCxZQUFZLEtBQWdCLEVBQUUsRUFBVSxFQUFFLEtBQTRCO1FBQ3BFLEtBQUssQ0FBQyxLQUFLLEVBQUUsRUFBRSxDQUFDLENBQUM7UUFFakIsTUFBTSxTQUFTLEdBQUc7WUFDaEIsZ0JBQWdCLEVBQUUsS0FBSyxDQUFDLFVBQVUsQ0FBQyxTQUFTO1lBQzVDLGtCQUFrQixFQUFFLEtBQUssQ0FBQyxZQUFZLENBQUMsU0FBUztZQUNoRCxnQkFBZ0IsRUFBRSxLQUFLLENBQUMsVUFBVSxDQUFDLFNBQVM7WUFDNUMsaUJBQWlCLEVBQUUsS0FBSyxDQUFDLFdBQVcsQ0FBQyxTQUFTO1lBQzlDLHFCQUFxQixFQUFFLEtBQUssQ0FBQyxlQUFlLENBQUMsWUFBWTtTQUMxRCxDQUFDO1FBRUYsa0ZBQWtGO1FBQ2xGLG1FQUFtRTtRQUNuRSwyRkFBMkY7UUFDM0YsTUFBTSxVQUFVLEdBQUcsTUFBTSxDQUFDLElBQUksQ0FBQyxTQUFTLENBQUMsSUFBSSxDQUFDLE9BQU8sQ0FBQyxTQUFTLEVBQUUsYUFBYSxDQUFDLEVBQUU7WUFDL0UsY0FBYyxFQUFFLEdBQUcsQ0FBQyxpQkFBaUIsQ0FBQyxLQUFLO1lBQzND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Q0FBQyxlQUFlLEVBQUUsa0JBQWtCLENBQUM7WUFDOUMsU0FBUyxFQUFFLENBQUMsR0FBRyxDQUFDO1NBQ2pCLENBQUMsQ0FDSCxDQUFDO1FBRUYsOENBQThDO1FBQzlDLElBQUksQ0FBQyxnQkFBZ0IsR0FBRyxJQUFJLE1BQU0sQ0FBQyxRQUFRLENBQUMsSUFBSSxFQUFFLGtCQUFrQixFQUFFO1lBQ3BFLFlBQVksRUFBRSxvQkFBb0I7WUFDbEMsT0FBTyxFQUFFLE1BQU0sQ0FBQyxPQUFPLENBQUMsV0FBVztZQUNuQyxZQUFZLEVBQUUsTUFBTSxDQUFDLFlBQVksQ0FBQyxNQUFNO1lBQ3hDLFVBQVUsRUFBRSxHQUFHO1lBQ2YsT0FBTyxFQUFFLEdBQUcsQ0FBQyxRQUFRLENBQUMsT0FBTyxDQUFDLEVBQUUsQ0FBQztZQUNqQyxJQUFJLEVBQUUsVUFBVTtZQUNoQixPQUFPLEVBQUUsa0RBQWtEO1lBQzNELFdBQVcsRUFBRSx5REFBeUQ7WUFDdEUsV0FBVyxFQUFFLFNBQVM7WUFDdEIsWUFBWSxFQUFFLElBQUksQ0FBQyxhQUFhLENBQUMsUUFBUTtTQUMxQyxDQUFDLENBQUM7UUFDSCxnRUFBZ0U7SUFDbEUsQ0FBQztDQUNGO0FBbExELDRDQWtMQyIsInNvdXJjZXNDb250ZW50IjpbIi8qKlxuICogTWVtYmVyIDMgKERlb24pIOKAlCBMYW1iZGEgZnVuY3Rpb25zIGNvbnN0cnVjdCBmb3IgQWVyb0d1YXJkIHYyIGJhY2tlbmQgaGFuZGxlcnMuXG4gKlxuICogRnVuY3Rpb25zXG4gKiAtLS0tLS0tLS1cbiAqIC0gcHV0X3Jvb206IFBPU1QgL3Jvb21zLCBQVVQgL3Jvb21zL3tpZH0gKDI1NiBNQiwgMTBzIHRpbWVvdXQpXG4gKiAtIGdldF9wbGFuOiBHRVQgL3Jvb21zL3tpZH0vcGxhbiAoMjU2IE1CLCAxMHMgdGltZW91dClcbiAqIC0gZmVlZGJhY2s6IFBPU1QgL3Jvb21zL3tpZH0vZmVlZGJhY2sgKDI1NiBNQiwgMTBzIHRpbWVvdXQpXG4gKiAtIHBhcnNlX3Jvb206IFBPU1QgL3Jvb21zL3BhcnNlICgyNTYgTUIsIDEwcyB0aW1lb3V0KVxuICogLSByZWZyZXNoX291dGRvb3I6IEV2ZW50QnJpZGdlIGhvdXJseSB0cmlnZ2VyICgyNTYgTUIsIDMwcyB0aW1lb3V0KVxuICogLSBub3RpZnk6IFN0ZXAgRnVuY3Rpb25zIG5vdGlmaWNhdGlvbiBkZWxpdmVyeSAoMjU2IE1CLCAxMHMgdGltZW91dClcbiAqXG4gKiBBbGwgZnVuY3Rpb25zIHVzZTpcbiAqIC0gUHl0aG9uIDMuMTIgcnVudGltZVxuICogLSBBUk02NCBhcmNoaXRlY3R1cmUgKEdyYXZpdG9uMiDigJQgbG93ZXIgY29zdClcbiAqIC0gNy1kYXkgQ2xvdWRXYXRjaCBsb2cgcmV0ZW50aW9uXG4gKi9cblxuaW1wb3J0ICogYXMgY2RrIGZyb20gJ2F3cy1jZGstbGliJztcbmltcG9ydCAqIGFzIGR5bmFtb2RiIGZyb20gJ2F3cy1jZGstbGliL2F3cy1keW5hbW9kYic7XG5pbXBvcnQgKiBhcyBpYW0gZnJvbSAnYXdzLWNkay1saWIvYXdzLWlhbSc7XG5pbXBvcnQgKiBhcyBsYW1iZGEgZnJvbSAnYXdzLWNkay1saWIvYXdzLWxhbWJkYSc7XG5pbXBvcnQgKiBhcyBsb2dzIGZyb20gJ2F3cy1jZGstbGliL2F3cy1sb2dzJztcbmltcG9ydCAqIGFzIHBhdGggZnJvbSAncGF0aCc7XG5pbXBvcnQgeyBDb25zdHJ1Y3QgfSBmcm9tICdjb25zdHJ1Y3RzJztcblxuZXhwb3J0IGludGVyZmFjZSBMYW1iZGFzQ29uc3RydWN0UHJvcHMge1xuICByb29tc1RhYmxlOiBkeW5hbW9kYi5UYWJsZTtcbiAgb3V0ZG9vclRhYmxlOiBkeW5hbW9kYi5UYWJsZTtcbiAgcGxhbnNUYWJsZTogZHluYW1vZGIuVGFibGU7XG4gIGV2ZW50c1RhYmxlOiBkeW5hbW9kYi5UYWJsZTtcbiAgcGxhbm5lckZ1bmN0aW9uOiBsYW1iZGEuSUZ1bmN0aW9uO1xufVxuXG5leHBvcnQgY2xhc3MgTGFtYmRhc0NvbnN0cnVjdCBleHRlbmRzIENvbnN0cnVjdCB7XG4gIHB1YmxpYyByZWFkb25seSBwdXRSb29tRnVuY3Rpb246IGxhbWJkYS5GdW5jdGlvbjtcbiAgcHVibGljIHJlYWRvbmx5IGdldFBsYW5GdW5jdGlvbjogbGFtYmRhLkZ1bmN0aW9uO1xuICBwdWJsaWMgcmVhZG9ubHkgZmVlZGJhY2tGdW5jdGlvbjogbGFtYmRhLkZ1bmN0aW9uO1xuICBwdWJsaWMgcmVhZG9ubHkgcGFyc2VSb29tRnVuY3Rpb246IGxhbWJkYS5GdW5jdGlvbjtcbiAgcHVibGljIHJlYWRvbmx5IHJlZnJlc2hPdXRkb29yRnVuY3Rpb246IGxhbWJkYS5GdW5jdGlvbjtcbiAgcHVibGljIHJlYWRvbmx5IG5vdGlmeUZ1bmN0aW9uOiBsYW1iZGEuRnVuY3Rpb247XG4gIHB1YmxpYyByZWFkb25seSBmb3JlY2FzdEZ1bmN0aW9uOiBsYW1iZGEuRnVuY3Rpb247XG5cbiAgY29uc3RydWN0b3Ioc2NvcGU6IENvbnN0cnVjdCwgaWQ6IHN0cmluZywgcHJvcHM6IExhbWJkYXNDb25zdHJ1Y3RQcm9wcykge1xuICAgIHN1cGVyKHNjb3BlLCBpZCk7XG5cbiAgICBjb25zdCBjb21tb25FbnYgPSB7XG4gICAgICBST09NU19UQUJMRV9OQU1FOiBwcm9wcy5yb29tc1RhYmxlLnRhYmxlTmFtZSxcbiAgICAgIE9VVERPT1JfVEFCTEVfTkFNRTogcHJvcHMub3V0ZG9vclRhYmxlLnRhYmxlTmFtZSxcbiAgICAgIFBMQU5TX1RBQkxFX05BTUU6IHByb3BzLnBsYW5zVGFibGUudGFibGVOYW1lLFxuICAgICAgRVZFTlRTX1RBQkxFX05BTUU6IHByb3BzLmV2ZW50c1RhYmxlLnRhYmxlTmFtZSxcbiAgICAgIFBMQU5ORVJfRlVOQ1RJT05fTkFNRTogcHJvcHMucGxhbm5lckZ1bmN0aW9uLmZ1bmN0aW9uTmFtZSxcbiAgICB9O1xuXG4gICAgLy8gU2hhcmVkIExhbWJkYSBjb2RlIGFzc2V0IChmcm9tIHdvcmtzcGFjZSByb290LCBleGNsdWRpbmcgaW5mcmFzdHJ1Y3R1cmUvY2RrLXRzKVxuICAgIC8vIFVzZSBwYXRoLnJlc29sdmUgdG8gY29tcHV0ZSB3b3Jrc3BhY2Ugcm9vdCByZWxhdGl2ZSB0byB0aGlzIGZpbGVcbiAgICAvLyBfX2Rpcm5hbWUgaXMgaW5mcmFzdHJ1Y3R1cmUvY2RrLXRzL2xpYi9jb25zdHJ1Y3RzLCBzbyAuLi8uLi8uLi8uLiBnZXRzIHRvIHdvcmtzcGFjZSByb290XG4gICAgY29uc3QgbGFtYmRhQ29kZSA9IGxhbWJkYS5Db2RlLmZyb21Bc3NldChwYXRoLnJlc29sdmUoX19kaXJuYW1lLCAnLi4vLi4vLi4vLi4nKSwge1xuICAgICAgZm9sbG93U3ltbGlua3M6IGNkay5TeW1saW5rRm9sbG93TW9kZS5ORVZFUixcbiAgICAgIGV4Y2x1ZGU6IFtcbiAgICAgICAgJ2luZnJhc3RydWN0dXJlL2Nkay10cycsXG4gICAgICAgICdpbmZyYXN0cnVjdHVyZS9jZGstdHMvKionLFxuICAgICAgICAnbW9iaWxlJyxcbiAgICAgICAgJ21vYmlsZS8qKicsXG4gICAgICAgICcuZ2l0JyxcbiAgICAgICAgJy5naXQvKionLFxuICAgICAgICAnLnZlbnYnLFxuICAgICAgICAnLnZlbnYvKionLFxuICAgICAgICAndGVzdHMnLFxuICAgICAgICAndGVzdHMvKionLFxuICAgICAgICAnX19weWNhY2hlX18nLFxuICAgICAgICAnKiovX19weWNhY2hlX18nLFxuICAgICAgICAnKiovX19weWNhY2hlX18vKionLFxuICAgICAgICAnKiovKi5weWMnLFxuICAgICAgICAnLnB5dGVzdF9jYWNoZScsXG4gICAgICAgICcucHl0ZXN0X2NhY2hlLyoqJyxcbiAgICAgICAgJy5oeXBvdGhlc2lzJyxcbiAgICAgICAgJy5oeXBvdGhlc2lzLyoqJyxcbiAgICAgICAgJyouZWdnLWluZm8nLFxuICAgICAgICAnKi5lZ2ctaW5mby8qKicsXG4gICAgICAgICdyZXBvcnRzJyxcbiAgICAgICAgJ3JlcG9ydHMvKionLFxuICAgICAgICAnZGF0YScsXG4gICAgICAgICdkYXRhLyoqJyxcbiAgICAgICAgJy5naXRodWInLFxuICAgICAgICAnLmdpdGh1Yi8qKicsXG4gICAgICAgICdub2RlX21vZHVsZXMnLFxuICAgICAgICAnbm9kZV9tb2R1bGVzLyoqJyxcbiAgICAgICAgJ2Nkay5vdXQnLFxuICAgICAgICAnY2RrLm91dC8qKicsXG4gICAgICBdLFxuICAgICAgaWdub3JlTW9kZTogY2RrLklnbm9yZU1vZGUuR0lULFxuICAgIH0pO1xuXG4gICAgLy8gLS0tIHB1dF9yb29tIChBUEkgaGFuZGxlcjogMjU2IE1CLCAxMHMpIC0tLVxuICAgIHRoaXMucHV0Um9vbUZ1bmN0aW9uID0gbmV3IGxhbWJkYS5GdW5jdGlvbih0aGlzLCAnUHV0Um9vbUZ1bmN0aW9uJywge1xuICAgICAgZnVuY3Rpb25OYW1lOiAnYWVyb2d1YXJkLXB1dC1yb29tJyxcbiAgICAgIHJ1bnRpbWU6IGxhbWJkYS5SdW50aW1lLlBZVEhPTl8zXzEyLFxuICAgICAgYXJjaGl0ZWN0dXJlOiBsYW1iZGEuQXJjaGl0ZWN0dXJlLkFSTV82NCxcbiAgICAgIG1lbW9yeVNpemU6IDI1NixcbiAgICAgIHRpbWVvdXQ6IGNkay5EdXJhdGlvbi5zZWNvbmRzKDEwKSxcbiAgICAgIGNvZGU6IGxhbWJkYUNvZGUsXG4gICAgICBoYW5kbGVyOiAnaW5mcmFzdHJ1Y3R1cmUuYmFja2VuZC5oYW5kbGVycy5wdXRfcm9vbS5oYW5kbGVyJyxcbiAgICAgIGRlc2NyaXB0aW9uOiAnQWVyb0d1YXJkIHYyIOKAlCBQVVQgL3Jvb21zIChjcmVhdGUvdXBkYXRlIHJvb20gcHJvZmlsZSknLFxuICAgICAgZW52aXJvbm1lbnQ6IGNvbW1vbkVudixcbiAgICAgIGxvZ1JldGVudGlvbjogbG9ncy5SZXRlbnRpb25EYXlzLk9ORV9XRUVLLFxuICAgIH0pO1xuICAgIHByb3BzLnJvb21zVGFibGUuZ3JhbnRSZWFkV3JpdGVEYXRhKHRoaXMucHV0Um9vbUZ1bmN0aW9uKTtcblxuICAgIC8vIC0tLSBnZXRfcGxhbiAoQVBJIGhhbmRsZXI6IDI1NiBNQiwgMTBzKSAtLS1cbiAgICB0aGlzLmdldFBsYW5GdW5jdGlvbiA9IG5ldyBsYW1iZGEuRnVuY3Rpb24odGhpcywgJ0dldFBsYW5GdW5jdGlvbicsIHtcbiAgICAgIGZ1bmN0aW9uTmFtZTogJ2Flcm9ndWFyZC1nZXQtcGxhbicsXG4gICAgICBydW50aW1lOiBsYW1iZGEuUnVudGltZS5QWVRIT05fM18xMixcbiAgICAgIGFyY2hpdGVjdHVyZTogbGFtYmRhLkFyY2hpdGVjdHVyZS5BUk1fNjQsXG4gICAgICBtZW1vcnlTaXplOiAyNTYsXG4gICAgICB0aW1lb3V0OiBjZGsuRHVyYXRpb24uc2Vjb25kcygxMCksXG4gICAgICBjb2RlOiBsYW1iZGFDb2RlLFxuICAgICAgaGFuZGxlcjogJ2luZnJhc3RydWN0dXJlLmJhY2tlbmQuaGFuZGxlcnMuZ2V0X3BsYW4uaGFuZGxlcicsXG4gICAgICBkZXNjcmlwdGlvbjogJ0Flcm9HdWFyZCB2MiDigJQgR0VUIC9yb29tcy97aWR9L3BsYW4nLFxuICAgICAgZW52aXJvbm1lbnQ6IGNvbW1vbkVudixcbiAgICAgIGxvZ1JldGVudGlvbjogbG9ncy5SZXRlbnRpb25EYXlzLk9ORV9XRUVLLFxuICAgIH0pO1xuICAgIHByb3BzLnJvb21zVGFibGUuZ3JhbnRSZWFkRGF0YSh0aGlzLmdldFBsYW5GdW5jdGlvbik7XG4gICAgcHJvcHMucGxhbnNUYWJsZS5ncmFudFJlYWREYXRhKHRoaXMuZ2V0UGxhbkZ1bmN0aW9uKTtcblxuICAgIC8vIC0tLSBmZWVkYmFjayAoQVBJIGhhbmRsZXI6IDI1NiBNQiwgMTBzKSAtLS1cbiAgICB0aGlzLmZlZWRiYWNrRnVuY3Rpb24gPSBuZXcgbGFtYmRhLkZ1bmN0aW9uKHRoaXMsICdGZWVkYmFja0Z1bmN0aW9uJywge1xuICAgICAgZnVuY3Rpb25OYW1lOiAnYWVyb2d1YXJkLWZlZWRiYWNrJyxcbiAgICAgIHJ1bnRpbWU6IGxhbWJkYS5SdW50aW1lLlBZVEhPTl8zXzEyLFxuICAgICAgYXJjaGl0ZWN0dXJlOiBsYW1iZGEuQXJjaGl0ZWN0dXJlLkFSTV82NCxcbiAgICAgIG1lbW9yeVNpemU6IDI1NixcbiAgICAgIHRpbWVvdXQ6IGNkay5EdXJhdGlvbi5zZWNvbmRzKDEwKSxcbiAgICAgIGNvZGU6IGxhbWJkYUNvZGUsXG4gICAgICBoYW5kbGVyOiAnaW5mcmFzdHJ1Y3R1cmUuYmFja2VuZC5oYW5kbGVycy5mZWVkYmFjay5oYW5kbGVyJyxcbiAgICAgIGRlc2NyaXB0aW9uOiAnQWVyb0d1YXJkIHYyIOKAlCBQT1NUIC9yb29tcy97aWR9L2ZlZWRiYWNrJyxcbiAgICAgIGVudmlyb25tZW50OiBjb21tb25FbnYsXG4gICAgICBsb2dSZXRlbnRpb246IGxvZ3MuUmV0ZW50aW9uRGF5cy5PTkVfV0VFSyxcbiAgICB9KTtcbiAgICBwcm9wcy5yb29tc1RhYmxlLmdyYW50UmVhZERhdGEodGhpcy5mZWVkYmFja0Z1bmN0aW9uKTtcbiAgICBwcm9wcy5ldmVudHNUYWJsZS5ncmFudFdyaXRlRGF0YSh0aGlzLmZlZWRiYWNrRnVuY3Rpb24pO1xuXG4gICAgLy8gLS0tIHBhcnNlX3Jvb20gKEFQSSBoYW5kbGVyOiAyNTYgTUIsIDEwcykgLS0tXG4gICAgdGhpcy5wYXJzZVJvb21GdW5jdGlvbiA9IG5ldyBsYW1iZGEuRnVuY3Rpb24odGhpcywgJ1BhcnNlUm9vbUZ1bmN0aW9uJywge1xuICAgICAgZnVuY3Rpb25OYW1lOiAnYWVyb2d1YXJkLXBhcnNlLXJvb20nLFxuICAgICAgcnVudGltZTogbGFtYmRhLlJ1bnRpbWUuUFlUSE9OXzNfMTIsXG4gICAgICBhcmNoaXRlY3R1cmU6IGxhbWJkYS5BcmNoaXRlY3R1cmUuQVJNXzY0LFxuICAgICAgbWVtb3J5U2l6ZTogMjU2LFxuICAgICAgdGltZW91dDogY2RrLkR1cmF0aW9uLnNlY29uZHMoMTApLFxuICAgICAgY29kZTogbGFtYmRhQ29kZSxcbiAgICAgIGhhbmRsZXI6ICdpbmZyYXN0cnVjdHVyZS5iYWNrZW5kLmhhbmRsZXJzLnBhcnNlX3Jvb20uaGFuZGxlcicsXG4gICAgICBkZXNjcmlwdGlvbjogJ0Flcm9HdWFyZCB2MiDigJQgUE9TVCAvcm9vbXMvcGFyc2UgKGRldGVybWluaXN0aWMga2V5d29yZCBleHRyYWN0aW9uKScsXG4gICAgICBlbnZpcm9ubWVudDogY29tbW9uRW52LFxuICAgICAgbG9nUmV0ZW50aW9uOiBsb2dzLlJldGVudGlvbkRheXMuT05FX1dFRUssXG4gICAgfSk7XG4gICAgLy8gcGFyc2Vfcm9vbSBkb2VzIG5vdCBhY2Nlc3MgRHluYW1vREIg4oCUIHB1cmUgZnVuY3Rpb25cblxuICAgIC8vIC0tLSByZWZyZXNoX291dGRvb3IgKEV2ZW50QnJpZGdlIGhhbmRsZXI6IDI1NiBNQiwgMzBzKSAtLS1cbiAgICB0aGlzLnJlZnJlc2hPdXRkb29yRnVuY3Rpb24gPSBuZXcgbGFtYmRhLkZ1bmN0aW9uKHRoaXMsICdSZWZyZXNoT3V0ZG9vckZ1bmN0aW9uJywge1xuICAgICAgZnVuY3Rpb25OYW1lOiAnYWVyb2d1YXJkLXJlZnJlc2gtb3V0ZG9vcicsXG4gICAgICBydW50aW1lOiBsYW1iZGEuUnVudGltZS5QWVRIT05fM18xMixcbiAgICAgIGFyY2hpdGVjdHVyZTogbGFtYmRhLkFyY2hpdGVjdHVyZS5BUk1fNjQsXG4gICAgICBtZW1vcnlTaXplOiAyNTYsXG4gICAgICB0aW1lb3V0OiBjZGsuRHVyYXRpb24uc2Vjb25kcygzMCksXG4gICAgICBjb2RlOiBsYW1iZGFDb2RlLFxuICAgICAgaGFuZGxlcjogJ2luZnJhc3RydWN0dXJlLmJhY2tlbmQuaGFuZGxlcnMucmVmcmVzaF9vdXRkb29yLmhhbmRsZXInLFxuICAgICAgZGVzY3JpcHRpb246ICdBZXJvR3VhcmQgdjIg4oCUIEV2ZW50QnJpZGdlIGhvdXJseSBvdXRkb29yIHJlZnJlc2gnLFxuICAgICAgZW52aXJvbm1lbnQ6IGNvbW1vbkVudixcbiAgICAgIGxvZ1JldGVudGlvbjogbG9ncy5SZXRlbnRpb25EYXlzLk9ORV9XRUVLLFxuICAgIH0pO1xuICAgIHByb3BzLnJvb21zVGFibGUuZ3JhbnRSZWFkRGF0YSh0aGlzLnJlZnJlc2hPdXRkb29yRnVuY3Rpb24pO1xuICAgIHByb3BzLm91dGRvb3JUYWJsZS5ncmFudFJlYWRXcml0ZURhdGEodGhpcy5yZWZyZXNoT3V0ZG9vckZ1bmN0aW9uKTtcblxuICAgIC8vIC0tLSBub3RpZnkgKFN0ZXAgRnVuY3Rpb25zIGhhbmRsZXI6IDI1NiBNQiwgMTBzKSAtLS1cbiAgICB0aGlzLm5vdGlmeUZ1bmN0aW9uID0gbmV3IGxhbWJkYS5GdW5jdGlvbih0aGlzLCAnTm90aWZ5RnVuY3Rpb24nLCB7XG4gICAgICBmdW5jdGlvbk5hbWU6ICdhZXJvZ3VhcmQtbm90aWZ5JyxcbiAgICAgIHJ1bnRpbWU6IGxhbWJkYS5SdW50aW1lLlBZVEhPTl8zXzEyLFxuICAgICAgYXJjaGl0ZWN0dXJlOiBsYW1iZGEuQXJjaGl0ZWN0dXJlLkFSTV82NCxcbiAgICAgIG1lbW9yeVNpemU6IDI1NixcbiAgICAgIHRpbWVvdXQ6IGNkay5EdXJhdGlvbi5zZWNvbmRzKDEwKSxcbiAgICAgIGNvZGU6IGxhbWJkYUNvZGUsXG4gICAgICBoYW5kbGVyOiAnaW5mcmFzdHJ1Y3R1cmUuYmFja2VuZC5oYW5kbGVycy5ub3RpZnkuaGFuZGxlcicsXG4gICAgICBkZXNjcmlwdGlvbjogJ0Flcm9HdWFyZCB2MiDigJQgU3RlcCBGdW5jdGlvbnMgbm90aWZpY2F0aW9uIGRlbGl2ZXJ5JyxcbiAgICAgIGVudmlyb25tZW50OiBjb21tb25FbnYsXG4gICAgICBsb2dSZXRlbnRpb246IGxvZ3MuUmV0ZW50aW9uRGF5cy5PTkVfV0VFSyxcbiAgICB9KTtcbiAgICBwcm9wcy5yb29tc1RhYmxlLmdyYW50UmVhZERhdGEodGhpcy5ub3RpZnlGdW5jdGlvbik7XG4gICAgcHJvcHMuZXZlbnRzVGFibGUuZ3JhbnRXcml0ZURhdGEodGhpcy5ub3RpZnlGdW5jdGlvbik7XG5cbiAgICAvLyBHcmFudCBTRVMgU2VuZEVtYWlsIHBlcm1pc3Npb24gdG8gbm90aWZ5IExhbWJkYVxuICAgIHRoaXMubm90aWZ5RnVuY3Rpb24uYWRkVG9Sb2xlUG9saWN5KFxuICAgICAgbmV3IGlhbS5Qb2xpY3lTdGF0ZW1lbnQoe1xuICAgICAgICBlZmZlY3Q6IGlhbS5FZmZlY3QuQUxMT1csXG4gICAgICAgIGFjdGlvbnM6IFsnc2VzOlNlbmRFbWFpbCcsICdzZXM6U2VuZFJhd0VtYWlsJ10sXG4gICAgICAgIHJlc291cmNlczogWycqJ10sXG4gICAgICB9KSxcbiAgICApO1xuXG4gICAgLy8gLS0tIGZvcmVjYXN0IChBUEkgaGFuZGxlcjogMjU2IE1CLCAxNXMpIC0tLVxuICAgIHRoaXMuZm9yZWNhc3RGdW5jdGlvbiA9IG5ldyBsYW1iZGEuRnVuY3Rpb24odGhpcywgJ0ZvcmVjYXN0RnVuY3Rpb24nLCB7XG4gICAgICBmdW5jdGlvbk5hbWU6ICdhZXJvZ3VhcmQtZm9yZWNhc3QnLFxuICAgICAgcnVudGltZTogbGFtYmRhLlJ1bnRpbWUuUFlUSE9OXzNfMTIsXG4gICAgICBhcmNoaXRlY3R1cmU6IGxhbWJkYS5BcmNoaXRlY3R1cmUuQVJNXzY0LFxuICAgICAgbWVtb3J5U2l6ZTogMjU2LFxuICAgICAgdGltZW91dDogY2RrLkR1cmF0aW9uLnNlY29uZHMoMTUpLFxuICAgICAgY29kZTogbGFtYmRhQ29kZSxcbiAgICAgIGhhbmRsZXI6ICdpbmZyYXN0cnVjdHVyZS5iYWNrZW5kLmhhbmRsZXJzLmZvcmVjYXN0LmhhbmRsZXInLFxuICAgICAgZGVzY3JpcHRpb246ICdBZXJvR3VhcmQgdjIg4oCUIEdFVCAvZm9yZWNhc3QgKE9wZW4tTWV0ZW8gd2VhdGhlciBwcm94eSknLFxuICAgICAgZW52aXJvbm1lbnQ6IGNvbW1vbkVudixcbiAgICAgIGxvZ1JldGVudGlvbjogbG9ncy5SZXRlbnRpb25EYXlzLk9ORV9XRUVLLFxuICAgIH0pO1xuICAgIC8vIGZvcmVjYXN0IGRvZXMgbm90IGFjY2VzcyBEeW5hbW9EQiDigJQgb25seSBjYWxscyBPcGVuLU1ldGVvIEFQSVxuICB9XG59XG4iXX0=