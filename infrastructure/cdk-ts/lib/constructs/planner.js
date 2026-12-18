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
//# sourceMappingURL=data:application/json;base64,eyJ2ZXJzaW9uIjozLCJmaWxlIjoicGxhbm5lci5qcyIsInNvdXJjZVJvb3QiOiIiLCJzb3VyY2VzIjpbInBsYW5uZXIudHMiXSwibmFtZXMiOltdLCJtYXBwaW5ncyI6IjtBQUFBOzs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7O0dBeUJHOzs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7QUFFSCxpREFBbUM7QUFFbkMsK0RBQWlEO0FBQ2pELDJEQUE2QztBQUM3Qyx1RUFBeUQ7QUFDekQsMkNBQXVDO0FBTXZDLE1BQWEsZ0JBQWlCLFNBQVEsc0JBQVM7SUFDN0IsUUFBUSxDQUE2QjtJQUVyRCxZQUFZLEtBQWdCLEVBQUUsRUFBVSxFQUFFLEtBQTRCO1FBQ3BFLEtBQUssQ0FBQyxLQUFLLEVBQUUsRUFBRSxDQUFDLENBQUM7UUFFakIsZ0NBQWdDO1FBQ2hDLE1BQU0sYUFBYSxHQUFHLDhDQUE4QyxDQUFDO1FBQ3JFLE1BQU0sV0FBVyxHQUFHLElBQUksVUFBVSxDQUFDLGdCQUFnQixDQUFDLElBQUksRUFBRSxjQUFjLEVBQUU7WUFDeEUsU0FBUyxFQUFFLGFBQWE7WUFDeEIsSUFBSSxFQUFFLHNCQUFzQjtZQUM1QixRQUFRLEVBQUUsVUFBVSxDQUFDLFFBQVEsQ0FBQyxXQUFXO1NBQzFDLENBQUMsQ0FBQztRQUVILDBCQUEwQjtRQUMxQixJQUFJLENBQUMsUUFBUSxHQUFHLElBQUksTUFBTSxDQUFDLG1CQUFtQixDQUFDLElBQUksRUFBRSxpQkFBaUIsRUFBRTtZQUN0RSxZQUFZLEVBQUUsbUJBQW1CO1lBQ2pDLElBQUksRUFBRSxNQUFNLENBQUMsZUFBZSxDQUFDLE9BQU8sQ0FBQyxXQUFXLENBQUMsVUFBVSxFQUFFO2dCQUMzRCxXQUFXLEVBQUUsV0FBVyxDQUFDLFFBQVE7YUFDbEMsQ0FBQztZQUNGLFlBQVksRUFBRSxNQUFNLENBQUMsWUFBWSxDQUFDLE1BQU07WUFDeEMsVUFBVSxFQUFFLElBQUk7WUFDaEIsT0FBTyxFQUFFLEdBQUcsQ0FBQyxRQUFRLENBQUMsT0FBTyxDQUFDLEVBQUUsQ0FBQztZQUNqQyw0QkFBNEIsRUFBRSxDQUFDLEVBQUUsYUFBYTtZQUM5QyxZQUFZLEVBQUUsSUFBSSxDQUFDLGFBQWEsQ0FBQyxRQUFRO1lBQ3pDLFdBQVcsRUFBRTtnQkFDWCxnQkFBZ0IsRUFBRSxLQUFLLENBQUMsVUFBVSxDQUFDLFNBQVM7YUFDN0M7WUFDRCxXQUFXLEVBQUUsNENBQTRDO1NBQzFELENBQUMsQ0FBQztRQUVILDhCQUE4QjtRQUM5QixLQUFLLENBQUMsVUFBVSxDQUFDLGNBQWMsQ0FBQyxJQUFJLENBQUMsUUFBUSxDQUFDLENBQUM7SUFDakQsQ0FBQztDQUNGO0FBbENELDRDQWtDQyIsInNvdXJjZXNDb250ZW50IjpbIi8qKlxuICogTWVtYmVyIDMgKERlb24pIOKAlCBQbGFubmVyIExhbWJkYSBjb25zdHJ1Y3QgZm9yIEFlcm9HdWFyZCB2Mi5cbiAqIFxuICogVGhlIHBsYW5uZXIgTGFtYmRhIHBhY2thZ2VzIE1lbWJlciAxJ3MgKEFhaGFuYSdzKSBgYWVyb2d1YXJkYCBwYWNrYWdlIGFzIGFcbiAqIGNvbnRhaW5lciBpbWFnZS4gVGhpcyBhbGxvd3MgdGhlIGZ1bGwgc2V0IG9mIFB5dGhvbiBkZXBlbmRlbmNpZXMgKG51bXB5LCBzY2lweSlcbiAqIHdpdGhvdXQgaGl0dGluZyB0aGUgMjUwIE1CIExhbWJkYSBkZXBsb3ltZW50IHBhY2thZ2UgbGltaXQuXG4gKiBcbiAqIENvbmZpZ3VyYXRpb25cbiAqIC0tLS0tLS0tLS0tLS1cbiAqIC0gUnVudGltZTogUHl0aG9uIDMuMTIgKHZpYSBjb250YWluZXIgaW1hZ2UgYmFzZSlcbiAqIC0gQXJjaGl0ZWN0dXJlOiBBUk02NCAoR3Jhdml0b24yIOKAlCBsb3dlciBjb3N0KVxuICogLSBNZW1vcnk6IDEwMjQgTUIgKE1lbWJlciAxJ3MgcGxhbm5lciBuZWVkcyB+NzAwIE1CIGZvciBzY2lweSlcbiAqIC0gVGltZW91dDogNjAgc2Vjb25kcyAocGxhbm5lciB0eXBpY2FsbHkgdGFrZXMgMzAtNDVzIGZvciBtY19zYW1wbGVzPTEwMClcbiAqIC0gUmVzZXJ2ZWQgQ29uY3VycmVuY3k6IDUgKGNvc3QgZ3VhcmQgYWdhaW5zdCBydW5hd2F5IGludm9jYXRpb25zKVxuICogLSBMb2cgcmV0ZW50aW9uOiA3IGRheXNcbiAqIFxuICogRG9ja2VyZmlsZVxuICogLS0tLS0tLS0tLVxuICogRXhwZWN0ZWQgYXQgYC4uLy4uL2Flcm9ndWFyZC9Eb2NrZXJmaWxlYDpcbiAqIFxuICogICAgIEZST00gcHVibGljLmVjci5hd3MvbGFtYmRhL3B5dGhvbjozLjEyLWFybTY0XG4gKiAgICAgQ09QWSBhZXJvZ3VhcmQvICR7TEFNQkRBX1RBU0tfUk9PVH0vYWVyb2d1YXJkL1xuICogICAgIENPUFkgcmVxdWlyZW1lbnRzLnR4dCAke0xBTUJEQV9UQVNLX1JPT1R9L1xuICogICAgIFJVTiBwaXAgaW5zdGFsbCAtLW5vLWNhY2hlLWRpciAtciByZXF1aXJlbWVudHMudHh0XG4gKiAgICAgQ01EIFtcImFlcm9ndWFyZC5hcGkuaGFuZGxlci5sYW1iZGFfaGFuZGxlclwiXVxuICovXG5cbmltcG9ydCAqIGFzIGNkayBmcm9tICdhd3MtY2RrLWxpYic7XG5pbXBvcnQgKiBhcyBkeW5hbW9kYiBmcm9tICdhd3MtY2RrLWxpYi9hd3MtZHluYW1vZGInO1xuaW1wb3J0ICogYXMgbGFtYmRhIGZyb20gJ2F3cy1jZGstbGliL2F3cy1sYW1iZGEnO1xuaW1wb3J0ICogYXMgbG9ncyBmcm9tICdhd3MtY2RrLWxpYi9hd3MtbG9ncyc7XG5pbXBvcnQgKiBhcyBlY3JfYXNzZXRzIGZyb20gJ2F3cy1jZGstbGliL2F3cy1lY3ItYXNzZXRzJztcbmltcG9ydCB7IENvbnN0cnVjdCB9IGZyb20gJ2NvbnN0cnVjdHMnO1xuXG5leHBvcnQgaW50ZXJmYWNlIFBsYW5uZXJDb25zdHJ1Y3RQcm9wcyB7XG4gIHBsYW5zVGFibGU6IGR5bmFtb2RiLlRhYmxlO1xufVxuXG5leHBvcnQgY2xhc3MgUGxhbm5lckNvbnN0cnVjdCBleHRlbmRzIENvbnN0cnVjdCB7XG4gIHB1YmxpYyByZWFkb25seSBmdW5jdGlvbjogbGFtYmRhLkRvY2tlckltYWdlRnVuY3Rpb247XG5cbiAgY29uc3RydWN0b3Ioc2NvcGU6IENvbnN0cnVjdCwgaWQ6IHN0cmluZywgcHJvcHM6IFBsYW5uZXJDb25zdHJ1Y3RQcm9wcykge1xuICAgIHN1cGVyKHNjb3BlLCBpZCk7XG5cbiAgICAvLyAtLS0gQ29udGFpbmVyIGltYWdlIGFzc2V0IC0tLVxuICAgIGNvbnN0IHdvcmtzcGFjZVJvb3QgPSAnL1VzZXJzL2Rlb25yYWovRGVza3RvcC9WU0NPREUvVy9XaW50ZXItSGFja3MnO1xuICAgIGNvbnN0IGRvY2tlckltYWdlID0gbmV3IGVjcl9hc3NldHMuRG9ja2VySW1hZ2VBc3NldCh0aGlzLCAnUGxhbm5lckltYWdlJywge1xuICAgICAgZGlyZWN0b3J5OiB3b3Jrc3BhY2VSb290LFxuICAgICAgZmlsZTogJ2Flcm9ndWFyZC9Eb2NrZXJmaWxlJyxcbiAgICAgIHBsYXRmb3JtOiBlY3JfYXNzZXRzLlBsYXRmb3JtLkxJTlVYX0FSTTY0LFxuICAgIH0pO1xuXG4gICAgLy8gLS0tIExhbWJkYSBmdW5jdGlvbiAtLS1cbiAgICB0aGlzLmZ1bmN0aW9uID0gbmV3IGxhbWJkYS5Eb2NrZXJJbWFnZUZ1bmN0aW9uKHRoaXMsICdQbGFubmVyRnVuY3Rpb24nLCB7XG4gICAgICBmdW5jdGlvbk5hbWU6ICdhZXJvZ3VhcmQtcGxhbm5lcicsXG4gICAgICBjb2RlOiBsYW1iZGEuRG9ja2VySW1hZ2VDb2RlLmZyb21FY3IoZG9ja2VySW1hZ2UucmVwb3NpdG9yeSwge1xuICAgICAgICB0YWdPckRpZ2VzdDogZG9ja2VySW1hZ2UuaW1hZ2VUYWcsXG4gICAgICB9KSxcbiAgICAgIGFyY2hpdGVjdHVyZTogbGFtYmRhLkFyY2hpdGVjdHVyZS5BUk1fNjQsXG4gICAgICBtZW1vcnlTaXplOiAxMDI0LFxuICAgICAgdGltZW91dDogY2RrLkR1cmF0aW9uLnNlY29uZHMoNjApLFxuICAgICAgcmVzZXJ2ZWRDb25jdXJyZW50RXhlY3V0aW9uczogNSwgLy8gQ29zdCBndWFyZFxuICAgICAgbG9nUmV0ZW50aW9uOiBsb2dzLlJldGVudGlvbkRheXMuT05FX1dFRUssXG4gICAgICBlbnZpcm9ubWVudDoge1xuICAgICAgICBQTEFOU19UQUJMRV9OQU1FOiBwcm9wcy5wbGFuc1RhYmxlLnRhYmxlTmFtZSxcbiAgICAgIH0sXG4gICAgICBkZXNjcmlwdGlvbjogJ0Flcm9HdWFyZCB2MiDigJQgcGxhbm5lciAoTWVtYmVyIDEgLyBBYWhhbmEpJyxcbiAgICB9KTtcblxuICAgIC8vIEdyYW50IER5bmFtb0RCIHdyaXRlIGFjY2Vzc1xuICAgIHByb3BzLnBsYW5zVGFibGUuZ3JhbnRXcml0ZURhdGEodGhpcy5mdW5jdGlvbik7XG4gIH1cbn1cbiJdfQ==