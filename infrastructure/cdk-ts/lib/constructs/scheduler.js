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
//# sourceMappingURL=data:application/json;base64,eyJ2ZXJzaW9uIjozLCJmaWxlIjoic2NoZWR1bGVyLmpzIiwic291cmNlUm9vdCI6IiIsInNvdXJjZXMiOlsic2NoZWR1bGVyLnRzIl0sIm5hbWVzIjpbXSwibWFwcGluZ3MiOiI7QUFBQTs7Ozs7Ozs7Ozs7OztHQWFHOzs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7QUFHSCwrREFBaUQ7QUFDakQsd0VBQTBEO0FBQzFELHlEQUEyQztBQUczQywyQ0FBdUM7QUFPdkMsTUFBYSxrQkFBbUIsU0FBUSxzQkFBUztJQUMvQixzQkFBc0IsQ0FBVztJQUVqRCxZQUFZLEtBQWdCLEVBQUUsRUFBVSxFQUFFLEtBQThCO1FBQ3RFLEtBQUssQ0FBQyxLQUFLLEVBQUUsRUFBRSxDQUFDLENBQUM7UUFFakIsa0RBQWtEO1FBQ2xELE1BQU0sVUFBVSxHQUFHLElBQUksTUFBTSxDQUFDLElBQUksQ0FBQyxJQUFJLEVBQUUsc0JBQXNCLEVBQUU7WUFDL0QsUUFBUSxFQUFFLGtDQUFrQztZQUM1QyxXQUFXLEVBQUUsb0VBQW9FO1lBQ2pGLFFBQVEsRUFBRSxNQUFNLENBQUMsUUFBUSxDQUFDLElBQUksQ0FBQyxFQUFFLE1BQU0sRUFBRSxHQUFHLEVBQUUsQ0FBQyxFQUFFLGdDQUFnQztTQUNsRixDQUFDLENBQUM7UUFFSCxVQUFVLENBQUMsU0FBUyxDQUFDLElBQUksT0FBTyxDQUFDLGNBQWMsQ0FBQyxLQUFLLENBQUMsc0JBQXNCLENBQUMsQ0FBQyxDQUFDO1FBRS9FLGtEQUFrRDtRQUNsRCx1RUFBdUU7UUFDdkUsNERBQTREO1FBQzVELElBQUksQ0FBQyxzQkFBc0IsR0FBRyxJQUFJLEdBQUcsQ0FBQyxJQUFJLENBQUMsSUFBSSxFQUFFLHdCQUF3QixFQUFFO1lBQ3pFLFFBQVEsRUFBRSwrQkFBK0I7WUFDekMsU0FBUyxFQUFFLElBQUksR0FBRyxDQUFDLGdCQUFnQixDQUFDLHlCQUF5QixDQUFDO1lBQzlELFdBQVcsRUFBRSxrRkFBa0Y7U0FDaEcsQ0FBQyxDQUFDO1FBRUgsK0NBQStDO1FBQy9DLEtBQUssQ0FBQyx5QkFBeUIsQ0FBQyxtQkFBbUIsQ0FBQyxJQUFJLENBQUMsc0JBQXNCLENBQUMsQ0FBQztJQUNuRixDQUFDO0NBQ0Y7QUEzQkQsZ0RBMkJDIiwic291cmNlc0NvbnRlbnQiOlsiLyoqXG4gKiBNZW1iZXIgMyAoRGVvbikg4oCUIEV2ZW50QnJpZGdlIFNjaGVkdWxlciBjb25zdHJ1Y3QgZm9yIEFlcm9HdWFyZCB2Mi5cbiAqIFxuICogU3RhdGljIFNjaGVkdWxlXG4gKiAtLS0tLS0tLS0tLS0tLS1cbiAqIC0gSG91cmx5IG91dGRvb3Igd2VhdGhlciByZWZyZXNoICh0b3Agb2YgZXZlcnkgaG91cilcbiAqIC0gVGFyZ2V0OiByZWZyZXNoX291dGRvb3IgTGFtYmRhXG4gKiBcbiAqIER5bmFtaWMgU2NoZWR1bGVzIChjcmVhdGVkIGJ5IGJhY2tlbmQgQVBJLCBub3QgQ0RLKVxuICogLS0tLS0tLS0tLS0tLS0tLS0tLS0tLS0tLS0tLS0tLS0tLS0tLS0tLS0tLS0tLS0tLS0tXG4gKiAtIFBlci1yb29tIHNjaGVkdWxlcyBmb3IgcGxhbiBnZW5lcmF0aW9uICh0b25pZ2h0IDIxOjAwLCBtb3JuaW5nIGZyb20gd2FrZV90aW1lKVxuICogLSBUYXJnZXQ6IFN0ZXAgRnVuY3Rpb25zIHN0YXRlIG1hY2hpbmVcbiAqIC0gSUFNIHJvbGUgY3JlYXRlZCBoZXJlLCB1c2VkIGJ5IGJhY2tlbmQgQVBJIHRvIGludm9rZSBTdGVwIEZ1bmN0aW9uc1xuICovXG5cbmltcG9ydCAqIGFzIGNkayBmcm9tICdhd3MtY2RrLWxpYic7XG5pbXBvcnQgKiBhcyBldmVudHMgZnJvbSAnYXdzLWNkay1saWIvYXdzLWV2ZW50cyc7XG5pbXBvcnQgKiBhcyB0YXJnZXRzIGZyb20gJ2F3cy1jZGstbGliL2F3cy1ldmVudHMtdGFyZ2V0cyc7XG5pbXBvcnQgKiBhcyBpYW0gZnJvbSAnYXdzLWNkay1saWIvYXdzLWlhbSc7XG5pbXBvcnQgKiBhcyBsYW1iZGEgZnJvbSAnYXdzLWNkay1saWIvYXdzLWxhbWJkYSc7XG5pbXBvcnQgKiBhcyBzZm4gZnJvbSAnYXdzLWNkay1saWIvYXdzLXN0ZXBmdW5jdGlvbnMnO1xuaW1wb3J0IHsgQ29uc3RydWN0IH0gZnJvbSAnY29uc3RydWN0cyc7XG5cbmV4cG9ydCBpbnRlcmZhY2UgU2NoZWR1bGVyQ29uc3RydWN0UHJvcHMge1xuICByZWZyZXNoT3V0ZG9vckZ1bmN0aW9uOiBsYW1iZGEuSUZ1bmN0aW9uO1xuICBzdGVwRnVuY3Rpb25zU3RhdGVNYWNoaW5lOiBzZm4uU3RhdGVNYWNoaW5lO1xufVxuXG5leHBvcnQgY2xhc3MgU2NoZWR1bGVyQ29uc3RydWN0IGV4dGVuZHMgQ29uc3RydWN0IHtcbiAgcHVibGljIHJlYWRvbmx5IHNjaGVkdWxlckV4ZWN1dGlvblJvbGU6IGlhbS5Sb2xlO1xuXG4gIGNvbnN0cnVjdG9yKHNjb3BlOiBDb25zdHJ1Y3QsIGlkOiBzdHJpbmcsIHByb3BzOiBTY2hlZHVsZXJDb25zdHJ1Y3RQcm9wcykge1xuICAgIHN1cGVyKHNjb3BlLCBpZCk7XG5cbiAgICAvLyAtLS0gU3RhdGljIFNjaGVkdWxlOiBIb3VybHkgb3V0ZG9vciByZWZyZXNoIC0tLVxuICAgIGNvbnN0IGhvdXJseVJ1bGUgPSBuZXcgZXZlbnRzLlJ1bGUodGhpcywgJ0hvdXJseU91dGRvb3JSZWZyZXNoJywge1xuICAgICAgcnVsZU5hbWU6ICdhZXJvZ3VhcmQtb3V0ZG9vci1yZWZyZXNoLWhvdXJseScsXG4gICAgICBkZXNjcmlwdGlvbjogJ0Flcm9HdWFyZCB2MiDigJQgaG91cmx5IHdlYXRoZXIgZm9yZWNhc3QgcmVmcmVzaCAodG9wIG9mIGV2ZXJ5IGhvdXIpJyxcbiAgICAgIHNjaGVkdWxlOiBldmVudHMuU2NoZWR1bGUuY3Jvbih7IG1pbnV0ZTogJzAnIH0pLCAvLyAwICogKiAqICogKHRvcCBvZiBldmVyeSBob3VyKVxuICAgIH0pO1xuXG4gICAgaG91cmx5UnVsZS5hZGRUYXJnZXQobmV3IHRhcmdldHMuTGFtYmRhRnVuY3Rpb24ocHJvcHMucmVmcmVzaE91dGRvb3JGdW5jdGlvbikpO1xuXG4gICAgLy8gLS0tIElBTSByb2xlIGZvciBkeW5hbWljIHBlci1yb29tIHNjaGVkdWxlcyAtLS1cbiAgICAvLyBUaGUgYmFja2VuZCBBUEkgY3JlYXRlcyBFdmVudEJyaWRnZSBTY2hlZHVsZXIgc2NoZWR1bGVzIGR5bmFtaWNhbGx5LlxuICAgIC8vIFRob3NlIHNjaGVkdWxlcyBuZWVkIHBlcm1pc3Npb24gdG8gaW52b2tlIFN0ZXAgRnVuY3Rpb25zLlxuICAgIHRoaXMuc2NoZWR1bGVyRXhlY3V0aW9uUm9sZSA9IG5ldyBpYW0uUm9sZSh0aGlzLCAnU2NoZWR1bGVyRXhlY3V0aW9uUm9sZScsIHtcbiAgICAgIHJvbGVOYW1lOiAnYWVyb2d1YXJkLXNjaGVkdWxlci1leGVjdXRpb24nLFxuICAgICAgYXNzdW1lZEJ5OiBuZXcgaWFtLlNlcnZpY2VQcmluY2lwYWwoJ3NjaGVkdWxlci5hbWF6b25hd3MuY29tJyksXG4gICAgICBkZXNjcmlwdGlvbjogJ0Flcm9HdWFyZCB2MiDigJQgRXZlbnRCcmlkZ2UgU2NoZWR1bGVyIGV4ZWN1dGlvbiByb2xlIGZvciBwZXItcm9vbSBwbGFuIGdlbmVyYXRpb24nLFxuICAgIH0pO1xuXG4gICAgLy8gR3JhbnQgcGVybWlzc2lvbiB0byBpbnZva2UgdGhlIHN0YXRlIG1hY2hpbmVcbiAgICBwcm9wcy5zdGVwRnVuY3Rpb25zU3RhdGVNYWNoaW5lLmdyYW50U3RhcnRFeGVjdXRpb24odGhpcy5zY2hlZHVsZXJFeGVjdXRpb25Sb2xlKTtcbiAgfVxufVxuIl19