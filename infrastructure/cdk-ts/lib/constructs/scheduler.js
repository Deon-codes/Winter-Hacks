"use strict";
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
exports.SchedulerConstruct = void 0;
const events = __importStar(require("aws-cdk-lib/aws-events"));
const targets = __importStar(require("aws-cdk-lib/aws-events-targets"));
const iam = __importStar(require("aws-cdk-lib/aws-iam"));
const constructs_1 = require("constructs");
class SchedulerConstruct extends constructs_1.Construct {
    schedulerExecutionRole;
    constructor(scope, id, props) {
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
exports.SchedulerConstruct = SchedulerConstruct;
//# sourceMappingURL=data:application/json;base64,eyJ2ZXJzaW9uIjozLCJmaWxlIjoic2NoZWR1bGVyLmpzIiwic291cmNlUm9vdCI6IiIsInNvdXJjZXMiOlsic2NoZWR1bGVyLnRzIl0sIm5hbWVzIjpbXSwibWFwcGluZ3MiOiI7QUFBQTs7Ozs7Ozs7Ozs7OztHQWFHOzs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7QUFHSCwrREFBaUQ7QUFDakQsd0VBQTBEO0FBQzFELHlEQUEyQztBQUczQywyQ0FBdUM7QUFPdkMsTUFBYSxrQkFBbUIsU0FBUSxzQkFBUztJQUMvQixzQkFBc0IsQ0FBVztJQUVqRCxZQUFZLEtBQWdCLEVBQUUsRUFBVSxFQUFFLEtBQThCO1FBQ3RFLEtBQUssQ0FBQyxLQUFLLEVBQUUsRUFBRSxDQUFDLENBQUM7UUFFakIsa0RBQWtEO1FBQ2xELE1BQU0sVUFBVSxHQUFHLElBQUksTUFBTSxDQUFDLElBQUksQ0FBQyxJQUFJLEVBQUUsc0JBQXNCLEVBQUU7WUFDL0QsUUFBUSxFQUFFLGtDQUFrQztZQUM1QyxXQUFXLEVBQUUsb0VBQW9FO1lBQ2pGLFFBQVEsRUFBRSxNQUFNLENBQUMsUUFBUSxDQUFDLElBQUksQ0FBQyxFQUFFLE1BQU0sRUFBRSxHQUFHLEVBQUUsQ0FBQyxFQUFFLGdDQUFnQztTQUNsRixDQUFDLENBQUM7UUFFSCxVQUFVLENBQUMsU0FBUyxDQUFDLElBQUksT0FBTyxDQUFDLGNBQWMsQ0FBQyxLQUFLLENBQUMsc0JBQXNCLENBQUMsQ0FBQyxDQUFDO1FBRS9FLGtEQUFrRDtRQUNsRCx1RUFBdUU7UUFDdkUsNERBQTREO1FBQzVELElBQUksQ0FBQyxzQkFBc0IsR0FBRyxJQUFJLEdBQUcsQ0FBQyxJQUFJLENBQUMsSUFBSSxFQUFFLHdCQUF3QixFQUFFO1lBQ3pFLFFBQVEsRUFBRSwrQkFBK0I7WUFDekMsU0FBUyxFQUFFLElBQUksR0FBRyxDQUFDLGdCQUFnQixDQUFDLHlCQUF5QixDQUFDO1lBQzlELFdBQVcsRUFBRSxrRkFBa0Y7U0FDaEcsQ0FBQyxDQUFDO1FBRUgsK0NBQStDO1FBQy9DLEtBQUssQ0FBQyx5QkFBeUIsQ0FBQyxtQkFBbUIsQ0FBQyxJQUFJLENBQUMsc0JBQXNCLENBQUMsQ0FBQztJQUNuRixDQUFDO0NBQ0Y7QUEzQkQsZ0RBMkJDIiwic291cmNlc0NvbnRlbnQiOlsiLyoqXG4gKiBNZW1iZXIgMyAoRGVvbikg4oCUIEV2ZW50QnJpZGdlIFNjaGVkdWxlciBjb25zdHJ1Y3QgZm9yIEFlcm9HdWFyZCB2Mi5cbiAqXG4gKiBTdGF0aWMgU2NoZWR1bGVcbiAqIC0tLS0tLS0tLS0tLS0tLVxuICogLSBIb3VybHkgb3V0ZG9vciB3ZWF0aGVyIHJlZnJlc2ggKHRvcCBvZiBldmVyeSBob3VyKVxuICogLSBUYXJnZXQ6IHJlZnJlc2hfb3V0ZG9vciBMYW1iZGFcbiAqXG4gKiBEeW5hbWljIFNjaGVkdWxlcyAoY3JlYXRlZCBieSBiYWNrZW5kIEFQSSwgbm90IENESylcbiAqIC0tLS0tLS0tLS0tLS0tLS0tLS0tLS0tLS0tLS0tLS0tLS0tLS0tLS0tLS0tLS0tLS0tLVxuICogLSBQZXItcm9vbSBzY2hlZHVsZXMgZm9yIHBsYW4gZ2VuZXJhdGlvbiAodG9uaWdodCAyMTowMCwgbW9ybmluZyBmcm9tIHdha2VfdGltZSlcbiAqIC0gVGFyZ2V0OiBTdGVwIEZ1bmN0aW9ucyBzdGF0ZSBtYWNoaW5lXG4gKiAtIElBTSByb2xlIGNyZWF0ZWQgaGVyZSwgdXNlZCBieSBiYWNrZW5kIEFQSSB0byBpbnZva2UgU3RlcCBGdW5jdGlvbnNcbiAqL1xuXG5pbXBvcnQgKiBhcyBjZGsgZnJvbSAnYXdzLWNkay1saWInO1xuaW1wb3J0ICogYXMgZXZlbnRzIGZyb20gJ2F3cy1jZGstbGliL2F3cy1ldmVudHMnO1xuaW1wb3J0ICogYXMgdGFyZ2V0cyBmcm9tICdhd3MtY2RrLWxpYi9hd3MtZXZlbnRzLXRhcmdldHMnO1xuaW1wb3J0ICogYXMgaWFtIGZyb20gJ2F3cy1jZGstbGliL2F3cy1pYW0nO1xuaW1wb3J0ICogYXMgbGFtYmRhIGZyb20gJ2F3cy1jZGstbGliL2F3cy1sYW1iZGEnO1xuaW1wb3J0ICogYXMgc2ZuIGZyb20gJ2F3cy1jZGstbGliL2F3cy1zdGVwZnVuY3Rpb25zJztcbmltcG9ydCB7IENvbnN0cnVjdCB9IGZyb20gJ2NvbnN0cnVjdHMnO1xuXG5leHBvcnQgaW50ZXJmYWNlIFNjaGVkdWxlckNvbnN0cnVjdFByb3BzIHtcbiAgcmVmcmVzaE91dGRvb3JGdW5jdGlvbjogbGFtYmRhLklGdW5jdGlvbjtcbiAgc3RlcEZ1bmN0aW9uc1N0YXRlTWFjaGluZTogc2ZuLlN0YXRlTWFjaGluZTtcbn1cblxuZXhwb3J0IGNsYXNzIFNjaGVkdWxlckNvbnN0cnVjdCBleHRlbmRzIENvbnN0cnVjdCB7XG4gIHB1YmxpYyByZWFkb25seSBzY2hlZHVsZXJFeGVjdXRpb25Sb2xlOiBpYW0uUm9sZTtcblxuICBjb25zdHJ1Y3RvcihzY29wZTogQ29uc3RydWN0LCBpZDogc3RyaW5nLCBwcm9wczogU2NoZWR1bGVyQ29uc3RydWN0UHJvcHMpIHtcbiAgICBzdXBlcihzY29wZSwgaWQpO1xuXG4gICAgLy8gLS0tIFN0YXRpYyBTY2hlZHVsZTogSG91cmx5IG91dGRvb3IgcmVmcmVzaCAtLS1cbiAgICBjb25zdCBob3VybHlSdWxlID0gbmV3IGV2ZW50cy5SdWxlKHRoaXMsICdIb3VybHlPdXRkb29yUmVmcmVzaCcsIHtcbiAgICAgIHJ1bGVOYW1lOiAnYWVyb2d1YXJkLW91dGRvb3ItcmVmcmVzaC1ob3VybHknLFxuICAgICAgZGVzY3JpcHRpb246ICdBZXJvR3VhcmQgdjIg4oCUIGhvdXJseSB3ZWF0aGVyIGZvcmVjYXN0IHJlZnJlc2ggKHRvcCBvZiBldmVyeSBob3VyKScsXG4gICAgICBzY2hlZHVsZTogZXZlbnRzLlNjaGVkdWxlLmNyb24oeyBtaW51dGU6ICcwJyB9KSwgLy8gMCAqICogKiAqICh0b3Agb2YgZXZlcnkgaG91cilcbiAgICB9KTtcblxuICAgIGhvdXJseVJ1bGUuYWRkVGFyZ2V0KG5ldyB0YXJnZXRzLkxhbWJkYUZ1bmN0aW9uKHByb3BzLnJlZnJlc2hPdXRkb29yRnVuY3Rpb24pKTtcblxuICAgIC8vIC0tLSBJQU0gcm9sZSBmb3IgZHluYW1pYyBwZXItcm9vbSBzY2hlZHVsZXMgLS0tXG4gICAgLy8gVGhlIGJhY2tlbmQgQVBJIGNyZWF0ZXMgRXZlbnRCcmlkZ2UgU2NoZWR1bGVyIHNjaGVkdWxlcyBkeW5hbWljYWxseS5cbiAgICAvLyBUaG9zZSBzY2hlZHVsZXMgbmVlZCBwZXJtaXNzaW9uIHRvIGludm9rZSBTdGVwIEZ1bmN0aW9ucy5cbiAgICB0aGlzLnNjaGVkdWxlckV4ZWN1dGlvblJvbGUgPSBuZXcgaWFtLlJvbGUodGhpcywgJ1NjaGVkdWxlckV4ZWN1dGlvblJvbGUnLCB7XG4gICAgICByb2xlTmFtZTogJ2Flcm9ndWFyZC1zY2hlZHVsZXItZXhlY3V0aW9uJyxcbiAgICAgIGFzc3VtZWRCeTogbmV3IGlhbS5TZXJ2aWNlUHJpbmNpcGFsKCdzY2hlZHVsZXIuYW1hem9uYXdzLmNvbScpLFxuICAgICAgZGVzY3JpcHRpb246ICdBZXJvR3VhcmQgdjIg4oCUIEV2ZW50QnJpZGdlIFNjaGVkdWxlciBleGVjdXRpb24gcm9sZSBmb3IgcGVyLXJvb20gcGxhbiBnZW5lcmF0aW9uJyxcbiAgICB9KTtcblxuICAgIC8vIEdyYW50IHBlcm1pc3Npb24gdG8gaW52b2tlIHRoZSBzdGF0ZSBtYWNoaW5lXG4gICAgcHJvcHMuc3RlcEZ1bmN0aW9uc1N0YXRlTWFjaGluZS5ncmFudFN0YXJ0RXhlY3V0aW9uKHRoaXMuc2NoZWR1bGVyRXhlY3V0aW9uUm9sZSk7XG4gIH1cbn1cbiJdfQ==