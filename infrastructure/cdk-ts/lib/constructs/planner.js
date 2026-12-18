"use strict";
/**
 * Member 3 (Deon) — Planner Lambda construct for AeroGuard v2.
 *
 * The planner Lambda packages Member 1's (Aahana's) `aeroguard` package as a
 * container image. This allows the full set of Python dependencies (numpy, scipy)
 * without hitting the 250 MB Lambda deployment package limit.
 *
 * Configuration
 * -------------
 * - Runtime: Python 3.12 (via container image base)
 * - Architecture: ARM64 (Graviton2 — lower cost)
 * - Memory: 1024 MB (Member 1's planner needs ~700 MB for scipy)
 * - Timeout: 60 seconds (planner typically takes 30-45s for mc_samples=100)
 * - Reserved Concurrency: 5 (cost guard against runaway invocations)
 * - Log retention: 7 days
 *
 * Dockerfile
 * ----------
 * Expected at `../../aeroguard/Dockerfile`:
 *
 *     FROM public.ecr.aws/lambda/python:3.12-arm64
 *     COPY aeroguard/ ${LAMBDA_TASK_ROOT}/aeroguard/
 *     COPY requirements.txt ${LAMBDA_TASK_ROOT}/
 *     RUN pip install --no-cache-dir -r requirements.txt
 *     CMD ["aeroguard.api.handler.lambda_handler"]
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
exports.PlannerConstruct = void 0;
const cdk = __importStar(require("aws-cdk-lib"));
const lambda = __importStar(require("aws-cdk-lib/aws-lambda"));
const logs = __importStar(require("aws-cdk-lib/aws-logs"));
const ecr_assets = __importStar(require("aws-cdk-lib/aws-ecr-assets"));
const constructs_1 = require("constructs");
class PlannerConstruct extends constructs_1.Construct {
    function;
    constructor(scope, id, props) {
        super(scope, id);
        // --- Container image asset ---
        const workspaceRoot = '/Users/deonraj/Desktop/VSCODE/W/Winter-Hacks';
        const dockerImage = new ecr_assets.DockerImageAsset(this, 'PlannerImage', {
            directory: workspaceRoot,
            file: 'aeroguard/Dockerfile',
            platform: ecr_assets.Platform.LINUX_ARM64,
        });
        // --- Lambda function ---
        this.function = new lambda.DockerImageFunction(this, 'PlannerFunction', {
            functionName: 'aeroguard-planner',
            code: lambda.DockerImageCode.fromEcr(dockerImage.repository, {
                tagOrDigest: dockerImage.imageTag,
            }),
            architecture: lambda.Architecture.ARM_64,
            memorySize: 1024,
            timeout: cdk.Duration.seconds(60),
            reservedConcurrentExecutions: 5, // Cost guard
            logRetention: logs.RetentionDays.ONE_WEEK,
            environment: {
                PLANS_TABLE_NAME: props.plansTable.tableName,
            },
            description: 'AeroGuard v2 — planner (Member 1 / Aahana)',
        });
        // Grant DynamoDB write access
        props.plansTable.grantWriteData(this.function);
    }
}
exports.PlannerConstruct = PlannerConstruct;
//# sourceMappingURL=data:application/json;base64,eyJ2ZXJzaW9uIjozLCJmaWxlIjoicGxhbm5lci5qcyIsInNvdXJjZVJvb3QiOiIiLCJzb3VyY2VzIjpbInBsYW5uZXIudHMiXSwibmFtZXMiOltdLCJtYXBwaW5ncyI6IjtBQUFBOzs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7O0dBeUJHOzs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7QUFFSCxpREFBbUM7QUFFbkMsK0RBQWlEO0FBQ2pELDJEQUE2QztBQUM3Qyx1RUFBeUQ7QUFDekQsMkNBQXVDO0FBTXZDLE1BQWEsZ0JBQWlCLFNBQVEsc0JBQVM7SUFDN0IsUUFBUSxDQUE2QjtJQUVyRCxZQUFZLEtBQWdCLEVBQUUsRUFBVSxFQUFFLEtBQTRCO1FBQ3BFLEtBQUssQ0FBQyxLQUFLLEVBQUUsRUFBRSxDQUFDLENBQUM7UUFFakIsZ0NBQWdDO1FBQ2hDLE1BQU0sYUFBYSxHQUFHLDhDQUE4QyxDQUFDO1FBQ3JFLE1BQU0sV0FBVyxHQUFHLElBQUksVUFBVSxDQUFDLGdCQUFnQixDQUFDLElBQUksRUFBRSxjQUFjLEVBQUU7WUFDeEUsU0FBUyxFQUFFLGFBQWE7WUFDeEIsSUFBSSxFQUFFLHNCQUFzQjtZQUM1QixRQUFRLEVBQUUsVUFBVSxDQUFDLFFBQVEsQ0FBQyxXQUFXO1NBQzFDLENBQUMsQ0FBQztRQUVILDBCQUEwQjtRQUMxQixJQUFJLENBQUMsUUFBUSxHQUFHLElBQUksTUFBTSxDQUFDLG1CQUFtQixDQUFDLElBQUksRUFBRSxpQkFBaUIsRUFBRTtZQUN0RSxZQUFZLEVBQUUsbUJBQW1CO1lBQ2pDLElBQUksRUFBRSxNQUFNLENBQUMsZUFBZSxDQUFDLE9BQU8sQ0FBQyxXQUFXLENBQUMsVUFBVSxFQUFFO2dCQUMzRCxXQUFXLEVBQUUsV0FBVyxDQUFDLFFBQVE7YUFDbEMsQ0FBQztZQUNGLFlBQVksRUFBRSxNQUFNLENBQUMsWUFBWSxDQUFDLE1BQU07WUFDeEMsVUFBVSxFQUFFLElBQUk7WUFDaEIsT0FBTyxFQUFFLEdBQUcsQ0FBQyxRQUFRLENBQUMsT0FBTyxDQUFDLEVBQUUsQ0FBQztZQUNqQyw0QkFBNEIsRUFBRSxDQUFDLEVBQUUsYUFBYTtZQUM5QyxZQUFZLEVBQUUsSUFBSSxDQUFDLGFBQWEsQ0FBQyxRQUFRO1lBQ3pDLFdBQVcsRUFBRTtnQkFDWCxnQkFBZ0IsRUFBRSxLQUFLLENBQUMsVUFBVSxDQUFDLFNBQVM7YUFDN0M7WUFDRCxXQUFXLEVBQUUsNENBQTRDO1NBQzFELENBQUMsQ0FBQztRQUVILDhCQUE4QjtRQUM5QixLQUFLLENBQUMsVUFBVSxDQUFDLGNBQWMsQ0FBQyxJQUFJLENBQUMsUUFBUSxDQUFDLENBQUM7SUFDakQsQ0FBQztDQUNGO0FBbENELDRDQWtDQyIsInNvdXJjZXNDb250ZW50IjpbIi8qKlxuICogTWVtYmVyIDMgKERlb24pIOKAlCBQbGFubmVyIExhbWJkYSBjb25zdHJ1Y3QgZm9yIEFlcm9HdWFyZCB2Mi5cbiAqXG4gKiBUaGUgcGxhbm5lciBMYW1iZGEgcGFja2FnZXMgTWVtYmVyIDEncyAoQWFoYW5hJ3MpIGBhZXJvZ3VhcmRgIHBhY2thZ2UgYXMgYVxuICogY29udGFpbmVyIGltYWdlLiBUaGlzIGFsbG93cyB0aGUgZnVsbCBzZXQgb2YgUHl0aG9uIGRlcGVuZGVuY2llcyAobnVtcHksIHNjaXB5KVxuICogd2l0aG91dCBoaXR0aW5nIHRoZSAyNTAgTUIgTGFtYmRhIGRlcGxveW1lbnQgcGFja2FnZSBsaW1pdC5cbiAqXG4gKiBDb25maWd1cmF0aW9uXG4gKiAtLS0tLS0tLS0tLS0tXG4gKiAtIFJ1bnRpbWU6IFB5dGhvbiAzLjEyICh2aWEgY29udGFpbmVyIGltYWdlIGJhc2UpXG4gKiAtIEFyY2hpdGVjdHVyZTogQVJNNjQgKEdyYXZpdG9uMiDigJQgbG93ZXIgY29zdClcbiAqIC0gTWVtb3J5OiAxMDI0IE1CIChNZW1iZXIgMSdzIHBsYW5uZXIgbmVlZHMgfjcwMCBNQiBmb3Igc2NpcHkpXG4gKiAtIFRpbWVvdXQ6IDYwIHNlY29uZHMgKHBsYW5uZXIgdHlwaWNhbGx5IHRha2VzIDMwLTQ1cyBmb3IgbWNfc2FtcGxlcz0xMDApXG4gKiAtIFJlc2VydmVkIENvbmN1cnJlbmN5OiA1IChjb3N0IGd1YXJkIGFnYWluc3QgcnVuYXdheSBpbnZvY2F0aW9ucylcbiAqIC0gTG9nIHJldGVudGlvbjogNyBkYXlzXG4gKlxuICogRG9ja2VyZmlsZVxuICogLS0tLS0tLS0tLVxuICogRXhwZWN0ZWQgYXQgYC4uLy4uL2Flcm9ndWFyZC9Eb2NrZXJmaWxlYDpcbiAqXG4gKiAgICAgRlJPTSBwdWJsaWMuZWNyLmF3cy9sYW1iZGEvcHl0aG9uOjMuMTItYXJtNjRcbiAqICAgICBDT1BZIGFlcm9ndWFyZC8gJHtMQU1CREFfVEFTS19ST09UfS9hZXJvZ3VhcmQvXG4gKiAgICAgQ09QWSByZXF1aXJlbWVudHMudHh0ICR7TEFNQkRBX1RBU0tfUk9PVH0vXG4gKiAgICAgUlVOIHBpcCBpbnN0YWxsIC0tbm8tY2FjaGUtZGlyIC1yIHJlcXVpcmVtZW50cy50eHRcbiAqICAgICBDTUQgW1wiYWVyb2d1YXJkLmFwaS5oYW5kbGVyLmxhbWJkYV9oYW5kbGVyXCJdXG4gKi9cblxuaW1wb3J0ICogYXMgY2RrIGZyb20gJ2F3cy1jZGstbGliJztcbmltcG9ydCAqIGFzIGR5bmFtb2RiIGZyb20gJ2F3cy1jZGstbGliL2F3cy1keW5hbW9kYic7XG5pbXBvcnQgKiBhcyBsYW1iZGEgZnJvbSAnYXdzLWNkay1saWIvYXdzLWxhbWJkYSc7XG5pbXBvcnQgKiBhcyBsb2dzIGZyb20gJ2F3cy1jZGstbGliL2F3cy1sb2dzJztcbmltcG9ydCAqIGFzIGVjcl9hc3NldHMgZnJvbSAnYXdzLWNkay1saWIvYXdzLWVjci1hc3NldHMnO1xuaW1wb3J0IHsgQ29uc3RydWN0IH0gZnJvbSAnY29uc3RydWN0cyc7XG5cbmV4cG9ydCBpbnRlcmZhY2UgUGxhbm5lckNvbnN0cnVjdFByb3BzIHtcbiAgcGxhbnNUYWJsZTogZHluYW1vZGIuVGFibGU7XG59XG5cbmV4cG9ydCBjbGFzcyBQbGFubmVyQ29uc3RydWN0IGV4dGVuZHMgQ29uc3RydWN0IHtcbiAgcHVibGljIHJlYWRvbmx5IGZ1bmN0aW9uOiBsYW1iZGEuRG9ja2VySW1hZ2VGdW5jdGlvbjtcblxuICBjb25zdHJ1Y3RvcihzY29wZTogQ29uc3RydWN0LCBpZDogc3RyaW5nLCBwcm9wczogUGxhbm5lckNvbnN0cnVjdFByb3BzKSB7XG4gICAgc3VwZXIoc2NvcGUsIGlkKTtcblxuICAgIC8vIC0tLSBDb250YWluZXIgaW1hZ2UgYXNzZXQgLS0tXG4gICAgY29uc3Qgd29ya3NwYWNlUm9vdCA9ICcvVXNlcnMvZGVvbnJhai9EZXNrdG9wL1ZTQ09ERS9XL1dpbnRlci1IYWNrcyc7XG4gICAgY29uc3QgZG9ja2VySW1hZ2UgPSBuZXcgZWNyX2Fzc2V0cy5Eb2NrZXJJbWFnZUFzc2V0KHRoaXMsICdQbGFubmVySW1hZ2UnLCB7XG4gICAgICBkaXJlY3Rvcnk6IHdvcmtzcGFjZVJvb3QsXG4gICAgICBmaWxlOiAnYWVyb2d1YXJkL0RvY2tlcmZpbGUnLFxuICAgICAgcGxhdGZvcm06IGVjcl9hc3NldHMuUGxhdGZvcm0uTElOVVhfQVJNNjQsXG4gICAgfSk7XG5cbiAgICAvLyAtLS0gTGFtYmRhIGZ1bmN0aW9uIC0tLVxuICAgIHRoaXMuZnVuY3Rpb24gPSBuZXcgbGFtYmRhLkRvY2tlckltYWdlRnVuY3Rpb24odGhpcywgJ1BsYW5uZXJGdW5jdGlvbicsIHtcbiAgICAgIGZ1bmN0aW9uTmFtZTogJ2Flcm9ndWFyZC1wbGFubmVyJyxcbiAgICAgIGNvZGU6IGxhbWJkYS5Eb2NrZXJJbWFnZUNvZGUuZnJvbUVjcihkb2NrZXJJbWFnZS5yZXBvc2l0b3J5LCB7XG4gICAgICAgIHRhZ09yRGlnZXN0OiBkb2NrZXJJbWFnZS5pbWFnZVRhZyxcbiAgICAgIH0pLFxuICAgICAgYXJjaGl0ZWN0dXJlOiBsYW1iZGEuQXJjaGl0ZWN0dXJlLkFSTV82NCxcbiAgICAgIG1lbW9yeVNpemU6IDEwMjQsXG4gICAgICB0aW1lb3V0OiBjZGsuRHVyYXRpb24uc2Vjb25kcyg2MCksXG4gICAgICByZXNlcnZlZENvbmN1cnJlbnRFeGVjdXRpb25zOiA1LCAvLyBDb3N0IGd1YXJkXG4gICAgICBsb2dSZXRlbnRpb246IGxvZ3MuUmV0ZW50aW9uRGF5cy5PTkVfV0VFSyxcbiAgICAgIGVudmlyb25tZW50OiB7XG4gICAgICAgIFBMQU5TX1RBQkxFX05BTUU6IHByb3BzLnBsYW5zVGFibGUudGFibGVOYW1lLFxuICAgICAgfSxcbiAgICAgIGRlc2NyaXB0aW9uOiAnQWVyb0d1YXJkIHYyIOKAlCBwbGFubmVyIChNZW1iZXIgMSAvIEFhaGFuYSknLFxuICAgIH0pO1xuXG4gICAgLy8gR3JhbnQgRHluYW1vREIgd3JpdGUgYWNjZXNzXG4gICAgcHJvcHMucGxhbnNUYWJsZS5ncmFudFdyaXRlRGF0YSh0aGlzLmZ1bmN0aW9uKTtcbiAgfVxufVxuIl19