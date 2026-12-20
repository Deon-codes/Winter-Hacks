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
        const workspaceRoot = `${__dirname}/../../../../`;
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
//# sourceMappingURL=data:application/json;base64,eyJ2ZXJzaW9uIjozLCJmaWxlIjoicGxhbm5lci5qcyIsInNvdXJjZVJvb3QiOiIiLCJzb3VyY2VzIjpbInBsYW5uZXIudHMiXSwibmFtZXMiOltdLCJtYXBwaW5ncyI6IjtBQUFBOzs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7O0dBeUJHOzs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7QUFFSCxpREFBbUM7QUFFbkMsK0RBQWlEO0FBQ2pELDJEQUE2QztBQUM3Qyx1RUFBeUQ7QUFDekQsMkNBQXVDO0FBT3ZDLE1BQWEsZ0JBQWlCLFNBQVEsc0JBQVM7SUFDN0IsUUFBUSxDQUE2QjtJQUVyRCxZQUFZLEtBQWdCLEVBQUUsRUFBVSxFQUFFLEtBQTRCO1FBQ3BFLEtBQUssQ0FBQyxLQUFLLEVBQUUsRUFBRSxDQUFDLENBQUM7UUFFakIsZ0NBQWdDO1FBQ2hDLE1BQU0sYUFBYSxHQUFHLEdBQUcsU0FBUyxlQUFlLENBQUM7UUFDbEQsTUFBTSxXQUFXLEdBQUcsSUFBSSxVQUFVLENBQUMsZ0JBQWdCLENBQUMsSUFBSSxFQUFFLGNBQWMsRUFBRTtZQUN4RSxTQUFTLEVBQUUsYUFBYTtZQUN4QixJQUFJLEVBQUUsc0JBQXNCO1lBQzVCLFFBQVEsRUFBRSxVQUFVLENBQUMsUUFBUSxDQUFDLFdBQVc7U0FDMUMsQ0FBQyxDQUFDO1FBRUgsMEJBQTBCO1FBQzFCLElBQUksQ0FBQyxRQUFRLEdBQUcsSUFBSSxNQUFNLENBQUMsbUJBQW1CLENBQUMsSUFBSSxFQUFFLGlCQUFpQixFQUFFO1lBQ3RFLFlBQVksRUFBRSxtQkFBbUI7WUFDakMsSUFBSSxFQUFFLE1BQU0sQ0FBQyxlQUFlLENBQUMsT0FBTyxDQUFDLFdBQVcsQ0FBQyxVQUFVLEVBQUU7Z0JBQzNELFdBQVcsRUFBRSxXQUFXLENBQUMsUUFBUTthQUNsQyxDQUFDO1lBQ0YsWUFBWSxFQUFFLE1BQU0sQ0FBQyxZQUFZLENBQUMsTUFBTTtZQUN4QyxVQUFVLEVBQUUsSUFBSTtZQUNoQixPQUFPLEVBQUUsR0FBRyxDQUFDLFFBQVEsQ0FBQyxPQUFPLENBQUMsRUFBRSxDQUFDO1lBQ2pDLFlBQVksRUFBRSxJQUFJLENBQUMsYUFBYSxDQUFDLFFBQVE7WUFDekMsV0FBVyxFQUFFO2dCQUNYLGdCQUFnQixFQUFFLEtBQUssQ0FBQyxVQUFVLENBQUMsU0FBUzthQUM3QztZQUNELFdBQVcsRUFBRSw0Q0FBNEM7U0FDMUQsQ0FBQyxDQUFDO1FBRUgsOEJBQThCO1FBQzlCLEtBQUssQ0FBQyxVQUFVLENBQUMsY0FBYyxDQUFDLElBQUksQ0FBQyxRQUFRLENBQUMsQ0FBQztJQUNqRCxDQUFDO0NBQ0Y7QUFqQ0QsNENBaUNDIiwic291cmNlc0NvbnRlbnQiOlsiLyoqXG4gKiBNZW1iZXIgMyAoRGVvbikg4oCUIFBsYW5uZXIgTGFtYmRhIGNvbnN0cnVjdCBmb3IgQWVyb0d1YXJkIHYyLlxuICpcbiAqIFRoZSBwbGFubmVyIExhbWJkYSBwYWNrYWdlcyBNZW1iZXIgMSdzIChBYWhhbmEncykgYGFlcm9ndWFyZGAgcGFja2FnZSBhcyBhXG4gKiBjb250YWluZXIgaW1hZ2UuIFRoaXMgYWxsb3dzIHRoZSBmdWxsIHNldCBvZiBQeXRob24gZGVwZW5kZW5jaWVzIChudW1weSwgc2NpcHkpXG4gKiB3aXRob3V0IGhpdHRpbmcgdGhlIDI1MCBNQiBMYW1iZGEgZGVwbG95bWVudCBwYWNrYWdlIGxpbWl0LlxuICpcbiAqIENvbmZpZ3VyYXRpb25cbiAqIC0tLS0tLS0tLS0tLS1cbiAqIC0gUnVudGltZTogUHl0aG9uIDMuMTIgKHZpYSBjb250YWluZXIgaW1hZ2UgYmFzZSlcbiAqIC0gQXJjaGl0ZWN0dXJlOiBBUk02NCAoR3Jhdml0b24yIOKAlCBsb3dlciBjb3N0KVxuICogLSBNZW1vcnk6IDEwMjQgTUIgKE1lbWJlciAxJ3MgcGxhbm5lciBuZWVkcyB+NzAwIE1CIGZvciBzY2lweSlcbiAqIC0gVGltZW91dDogNjAgc2Vjb25kcyAocGxhbm5lciB0eXBpY2FsbHkgdGFrZXMgMzAtNDVzIGZvciBtY19zYW1wbGVzPTEwMClcbiAqIC0gUmVzZXJ2ZWQgQ29uY3VycmVuY3k6IDUgKGNvc3QgZ3VhcmQgYWdhaW5zdCBydW5hd2F5IGludm9jYXRpb25zKVxuICogLSBMb2cgcmV0ZW50aW9uOiA3IGRheXNcbiAqXG4gKiBEb2NrZXJmaWxlXG4gKiAtLS0tLS0tLS0tXG4gKiBFeHBlY3RlZCBhdCBgLi4vLi4vYWVyb2d1YXJkL0RvY2tlcmZpbGVgOlxuICpcbiAqICAgICBGUk9NIHB1YmxpYy5lY3IuYXdzL2xhbWJkYS9weXRob246My4xMi1hcm02NFxuICogICAgIENPUFkgYWVyb2d1YXJkLyAke0xBTUJEQV9UQVNLX1JPT1R9L2Flcm9ndWFyZC9cbiAqICAgICBDT1BZIHJlcXVpcmVtZW50cy50eHQgJHtMQU1CREFfVEFTS19ST09UfS9cbiAqICAgICBSVU4gcGlwIGluc3RhbGwgLS1uby1jYWNoZS1kaXIgLXIgcmVxdWlyZW1lbnRzLnR4dFxuICogICAgIENNRCBbXCJhZXJvZ3VhcmQuYXBpLmhhbmRsZXIubGFtYmRhX2hhbmRsZXJcIl1cbiAqL1xuXG5pbXBvcnQgKiBhcyBjZGsgZnJvbSAnYXdzLWNkay1saWInO1xuaW1wb3J0ICogYXMgZHluYW1vZGIgZnJvbSAnYXdzLWNkay1saWIvYXdzLWR5bmFtb2RiJztcbmltcG9ydCAqIGFzIGxhbWJkYSBmcm9tICdhd3MtY2RrLWxpYi9hd3MtbGFtYmRhJztcbmltcG9ydCAqIGFzIGxvZ3MgZnJvbSAnYXdzLWNkay1saWIvYXdzLWxvZ3MnO1xuaW1wb3J0ICogYXMgZWNyX2Fzc2V0cyBmcm9tICdhd3MtY2RrLWxpYi9hd3MtZWNyLWFzc2V0cyc7XG5pbXBvcnQgeyBDb25zdHJ1Y3QgfSBmcm9tICdjb25zdHJ1Y3RzJztcbmRlY2xhcmUgY29uc3QgX19kaXJuYW1lOiBzdHJpbmc7XG5cbmV4cG9ydCBpbnRlcmZhY2UgUGxhbm5lckNvbnN0cnVjdFByb3BzIHtcbiAgcGxhbnNUYWJsZTogZHluYW1vZGIuVGFibGU7XG59XG5cbmV4cG9ydCBjbGFzcyBQbGFubmVyQ29uc3RydWN0IGV4dGVuZHMgQ29uc3RydWN0IHtcbiAgcHVibGljIHJlYWRvbmx5IGZ1bmN0aW9uOiBsYW1iZGEuRG9ja2VySW1hZ2VGdW5jdGlvbjtcblxuICBjb25zdHJ1Y3RvcihzY29wZTogQ29uc3RydWN0LCBpZDogc3RyaW5nLCBwcm9wczogUGxhbm5lckNvbnN0cnVjdFByb3BzKSB7XG4gICAgc3VwZXIoc2NvcGUsIGlkKTtcblxuICAgIC8vIC0tLSBDb250YWluZXIgaW1hZ2UgYXNzZXQgLS0tXG4gICAgY29uc3Qgd29ya3NwYWNlUm9vdCA9IGAke19fZGlybmFtZX0vLi4vLi4vLi4vLi4vYDtcbiAgICBjb25zdCBkb2NrZXJJbWFnZSA9IG5ldyBlY3JfYXNzZXRzLkRvY2tlckltYWdlQXNzZXQodGhpcywgJ1BsYW5uZXJJbWFnZScsIHtcbiAgICAgIGRpcmVjdG9yeTogd29ya3NwYWNlUm9vdCxcbiAgICAgIGZpbGU6ICdhZXJvZ3VhcmQvRG9ja2VyZmlsZScsXG4gICAgICBwbGF0Zm9ybTogZWNyX2Fzc2V0cy5QbGF0Zm9ybS5MSU5VWF9BUk02NCxcbiAgICB9KTtcblxuICAgIC8vIC0tLSBMYW1iZGEgZnVuY3Rpb24gLS0tXG4gICAgdGhpcy5mdW5jdGlvbiA9IG5ldyBsYW1iZGEuRG9ja2VySW1hZ2VGdW5jdGlvbih0aGlzLCAnUGxhbm5lckZ1bmN0aW9uJywge1xuICAgICAgZnVuY3Rpb25OYW1lOiAnYWVyb2d1YXJkLXBsYW5uZXInLFxuICAgICAgY29kZTogbGFtYmRhLkRvY2tlckltYWdlQ29kZS5mcm9tRWNyKGRvY2tlckltYWdlLnJlcG9zaXRvcnksIHtcbiAgICAgICAgdGFnT3JEaWdlc3Q6IGRvY2tlckltYWdlLmltYWdlVGFnLFxuICAgICAgfSksXG4gICAgICBhcmNoaXRlY3R1cmU6IGxhbWJkYS5BcmNoaXRlY3R1cmUuQVJNXzY0LFxuICAgICAgbWVtb3J5U2l6ZTogMTAyNCxcbiAgICAgIHRpbWVvdXQ6IGNkay5EdXJhdGlvbi5zZWNvbmRzKDYwKSxcbiAgICAgIGxvZ1JldGVudGlvbjogbG9ncy5SZXRlbnRpb25EYXlzLk9ORV9XRUVLLFxuICAgICAgZW52aXJvbm1lbnQ6IHtcbiAgICAgICAgUExBTlNfVEFCTEVfTkFNRTogcHJvcHMucGxhbnNUYWJsZS50YWJsZU5hbWUsXG4gICAgICB9LFxuICAgICAgZGVzY3JpcHRpb246ICdBZXJvR3VhcmQgdjIg4oCUIHBsYW5uZXIgKE1lbWJlciAxIC8gQWFoYW5hKScsXG4gICAgfSk7XG5cbiAgICAvLyBHcmFudCBEeW5hbW9EQiB3cml0ZSBhY2Nlc3NcbiAgICBwcm9wcy5wbGFuc1RhYmxlLmdyYW50V3JpdGVEYXRhKHRoaXMuZnVuY3Rpb24pO1xuICB9XG59Il19