"use strict";
/**
 * Member 3 (Deon) — API Gateway HTTP API construct for AeroGuard v2.
 *
 * Routes
 * ------
 * POST   /rooms          → put_room
 * PUT    /rooms/{id}     → put_room
 * GET    /rooms/{id}/plan → get_plan
 * POST   /rooms/{id}/feedback → feedback
 * POST   /rooms/parse    → parse_room
 *
 * Authorization (DEVELOPMENT)
 * ---------------------------
 * For the hackathon dev environment, no authorizer is configured.
 *
 * Production would use Amazon Cognito User Pool JWT authorizer:
 * - User signup/sign-in via Cognito hosted UI
 * - Mobile app obtains ID token and access token
 * - API Gateway validates JWT signature and claims
 * - X-Owner-Id header derived from token's `sub` claim
 * - No shared API secrets in mobile app
 *
 * See AUTHENTICATION_DESIGN.md for full production design.
 *
 * CORS
 * ----
 * Enabled for all origins (*) for hackathon frontend development.
 * Production would restrict to specific mobile app origins.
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
exports.ApiConstruct = void 0;
const cdk = __importStar(require("aws-cdk-lib"));
const apigwv2 = __importStar(require("aws-cdk-lib/aws-apigatewayv2"));
const apigwv2_integrations = __importStar(require("aws-cdk-lib/aws-apigatewayv2-integrations"));
const constructs_1 = require("constructs");
class ApiConstruct extends constructs_1.Construct {
    httpApi;
    constructor(scope, id, props) {
        super(scope, id);
        // --- HTTP API ---
        this.httpApi = new apigwv2.HttpApi(this, 'HttpApi', {
            apiName: 'aeroguard-v2-api',
            description: 'AeroGuard v2 — Member 3 (Deon) HTTP API (dev environment, no auth)',
            corsPreflight: {
                allowOrigins: ['*'],
                allowMethods: [
                    apigwv2.CorsHttpMethod.GET,
                    apigwv2.CorsHttpMethod.POST,
                    apigwv2.CorsHttpMethod.PUT,
                    apigwv2.CorsHttpMethod.OPTIONS,
                ],
                allowHeaders: ['Content-Type', 'Authorization', 'X-Owner-Id'],
                maxAge: cdk.Duration.days(1),
            },
        });
        // --- Integrations ---
        const putRoomIntegration = new apigwv2_integrations.HttpLambdaIntegration('PutRoomIntegration', props.putRoomFunction);
        const getPlanIntegration = new apigwv2_integrations.HttpLambdaIntegration('GetPlanIntegration', props.getPlanFunction);
        const feedbackIntegration = new apigwv2_integrations.HttpLambdaIntegration('FeedbackIntegration', props.feedbackFunction);
        const parseRoomIntegration = new apigwv2_integrations.HttpLambdaIntegration('ParseRoomIntegration', props.parseRoomFunction);
        const forecastIntegration = new apigwv2_integrations.HttpLambdaIntegration('ForecastIntegration', props.forecastFunction);
        // --- Routes ---
        // POST /rooms
        this.httpApi.addRoutes({
            path: '/rooms',
            methods: [apigwv2.HttpMethod.POST],
            integration: putRoomIntegration,
        });
        // PUT /rooms/{id}
        this.httpApi.addRoutes({
            path: '/rooms/{id}',
            methods: [apigwv2.HttpMethod.PUT],
            integration: putRoomIntegration,
        });
        // GET /rooms/{id}/plan
        this.httpApi.addRoutes({
            path: '/rooms/{id}/plan',
            methods: [apigwv2.HttpMethod.GET],
            integration: getPlanIntegration,
        });
        // POST /rooms/{id}/feedback
        this.httpApi.addRoutes({
            path: '/rooms/{id}/feedback',
            methods: [apigwv2.HttpMethod.POST],
            integration: feedbackIntegration,
        });
        // POST /rooms/parse
        this.httpApi.addRoutes({
            path: '/rooms/parse',
            methods: [apigwv2.HttpMethod.POST],
            integration: parseRoomIntegration,
        });
        // GET /forecast
        this.httpApi.addRoutes({
            path: '/forecast',
            methods: [apigwv2.HttpMethod.GET],
            integration: forecastIntegration,
        });
    }
}
exports.ApiConstruct = ApiConstruct;
//# sourceMappingURL=data:application/json;base64,eyJ2ZXJzaW9uIjozLCJmaWxlIjoiYXBpLmpzIiwic291cmNlUm9vdCI6IiIsInNvdXJjZXMiOlsiYXBpLnRzIl0sIm5hbWVzIjpbXSwibWFwcGluZ3MiOiI7QUFBQTs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7OztHQTRCRzs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7O0FBRUgsaURBQW1DO0FBQ25DLHNFQUF3RDtBQUN4RCxnR0FBa0Y7QUFFbEYsMkNBQXVDO0FBVXZDLE1BQWEsWUFBYSxTQUFRLHNCQUFTO0lBQ3pCLE9BQU8sQ0FBa0I7SUFFekMsWUFBWSxLQUFnQixFQUFFLEVBQVUsRUFBRSxLQUF3QjtRQUNoRSxLQUFLLENBQUMsS0FBSyxFQUFFLEVBQUUsQ0FBQyxDQUFDO1FBRWpCLG1CQUFtQjtRQUNuQixJQUFJLENBQUMsT0FBTyxHQUFHLElBQUksT0FBTyxDQUFDLE9BQU8sQ0FBQyxJQUFJLEVBQUUsU0FBUyxFQUFFO1lBQ2xELE9BQU8sRUFBRSxrQkFBa0I7WUFDM0IsV0FBVyxFQUFFLG9FQUFvRTtZQUNqRixhQUFhLEVBQUU7Z0JBQ2IsWUFBWSxFQUFFLENBQUMsR0FBRyxDQUFDO2dCQUNuQixZQUFZLEVBQUU7b0JBQ1osT0FBTyxDQUFDLGNBQWMsQ0FBQyxHQUFHO29CQUMxQixPQUFPLENBQUMsY0FBYyxDQUFDLElBQUk7b0JBQzNCLE9BQU8sQ0FBQyxjQUFjLENBQUMsR0FBRztvQkFDMUIsT0FBTyxDQUFDLGNBQWMsQ0FBQyxPQUFPO2lCQUMvQjtnQkFDRCxZQUFZLEVBQUUsQ0FBQyxjQUFjLEVBQUUsZUFBZSxFQUFFLFlBQVksQ0FBQztnQkFDN0QsTUFBTSxFQUFFLEdBQUcsQ0FBQyxRQUFRLENBQUMsSUFBSSxDQUFDLENBQUMsQ0FBQzthQUM3QjtTQUNGLENBQUMsQ0FBQztRQUVILHVCQUF1QjtRQUN2QixNQUFNLGtCQUFrQixHQUFHLElBQUksb0JBQW9CLENBQUMscUJBQXFCLENBQ3ZFLG9CQUFvQixFQUNwQixLQUFLLENBQUMsZUFBZSxDQUN0QixDQUFDO1FBQ0YsTUFBTSxrQkFBa0IsR0FBRyxJQUFJLG9CQUFvQixDQUFDLHFCQUFxQixDQUN2RSxvQkFBb0IsRUFDcEIsS0FBSyxDQUFDLGVBQWUsQ0FDdEIsQ0FBQztRQUNGLE1BQU0sbUJBQW1CLEdBQUcsSUFBSSxvQkFBb0IsQ0FBQyxxQkFBcUIsQ0FDeEUscUJBQXFCLEVBQ3JCLEtBQUssQ0FBQyxnQkFBZ0IsQ0FDdkIsQ0FBQztRQUNGLE1BQU0sb0JBQW9CLEdBQUcsSUFBSSxvQkFBb0IsQ0FBQyxxQkFBcUIsQ0FDekUsc0JBQXNCLEVBQ3RCLEtBQUssQ0FBQyxpQkFBaUIsQ0FDeEIsQ0FBQztRQUNGLE1BQU0sbUJBQW1CLEdBQUcsSUFBSSxvQkFBb0IsQ0FBQyxxQkFBcUIsQ0FDeEUscUJBQXFCLEVBQ3JCLEtBQUssQ0FBQyxnQkFBZ0IsQ0FDdkIsQ0FBQztRQUVGLGlCQUFpQjtRQUNqQixjQUFjO1FBQ2QsSUFBSSxDQUFDLE9BQU8sQ0FBQyxTQUFTLENBQUM7WUFDckIsSUFBSSxFQUFFLFFBQVE7WUFDZCxPQUFPLEVBQUUsQ0FBQyxPQUFPLENBQUMsVUFBVSxDQUFDLElBQUksQ0FBQztZQUNsQyxXQUFXLEVBQUUsa0JBQWtCO1NBQ2hDLENBQUMsQ0FBQztRQUVILGtCQUFrQjtRQUNsQixJQUFJLENBQUMsT0FBTyxDQUFDLFNBQVMsQ0FBQztZQUNyQixJQUFJLEVBQUUsYUFBYTtZQUNuQixPQUFPLEVBQUUsQ0FBQyxPQUFPLENBQUMsVUFBVSxDQUFDLEdBQUcsQ0FBQztZQUNqQyxXQUFXLEVBQUUsa0JBQWtCO1NBQ2hDLENBQUMsQ0FBQztRQUVILHVCQUF1QjtRQUN2QixJQUFJLENBQUMsT0FBTyxDQUFDLFNBQVMsQ0FBQztZQUNyQixJQUFJLEVBQUUsa0JBQWtCO1lBQ3hCLE9BQU8sRUFBRSxDQUFDLE9BQU8sQ0FBQyxVQUFVLENBQUMsR0FBRyxDQUFDO1lBQ2pDLFdBQVcsRUFBRSxrQkFBa0I7U0FDaEMsQ0FBQyxDQUFDO1FBRUgsNEJBQTRCO1FBQzVCLElBQUksQ0FBQyxPQUFPLENBQUMsU0FBUyxDQUFDO1lBQ3JCLElBQUksRUFBRSxzQkFBc0I7WUFDNUIsT0FBTyxFQUFFLENBQUMsT0FBTyxDQUFDLFVBQVUsQ0FBQyxJQUFJLENBQUM7WUFDbEMsV0FBVyxFQUFFLG1CQUFtQjtTQUNqQyxDQUFDLENBQUM7UUFFSCxvQkFBb0I7UUFDcEIsSUFBSSxDQUFDLE9BQU8sQ0FBQyxTQUFTLENBQUM7WUFDckIsSUFBSSxFQUFFLGNBQWM7WUFDcEIsT0FBTyxFQUFFLENBQUMsT0FBTyxDQUFDLFVBQVUsQ0FBQyxJQUFJLENBQUM7WUFDbEMsV0FBVyxFQUFFLG9CQUFvQjtTQUNsQyxDQUFDLENBQUM7UUFFSCxnQkFBZ0I7UUFDaEIsSUFBSSxDQUFDLE9BQU8sQ0FBQyxTQUFTLENBQUM7WUFDckIsSUFBSSxFQUFFLFdBQVc7WUFDakIsT0FBTyxFQUFFLENBQUMsT0FBTyxDQUFDLFVBQVUsQ0FBQyxHQUFHLENBQUM7WUFDakMsV0FBVyxFQUFFLG1CQUFtQjtTQUNqQyxDQUFDLENBQUM7SUFDTCxDQUFDO0NBQ0Y7QUF4RkQsb0NBd0ZDIiwic291cmNlc0NvbnRlbnQiOlsiLyoqXG4gKiBNZW1iZXIgMyAoRGVvbikg4oCUIEFQSSBHYXRld2F5IEhUVFAgQVBJIGNvbnN0cnVjdCBmb3IgQWVyb0d1YXJkIHYyLlxuICpcbiAqIFJvdXRlc1xuICogLS0tLS0tXG4gKiBQT1NUICAgL3Jvb21zICAgICAgICAgIOKGkiBwdXRfcm9vbVxuICogUFVUICAgIC9yb29tcy97aWR9ICAgICDihpIgcHV0X3Jvb21cbiAqIEdFVCAgICAvcm9vbXMve2lkfS9wbGFuIOKGkiBnZXRfcGxhblxuICogUE9TVCAgIC9yb29tcy97aWR9L2ZlZWRiYWNrIOKGkiBmZWVkYmFja1xuICogUE9TVCAgIC9yb29tcy9wYXJzZSAgICDihpIgcGFyc2Vfcm9vbVxuICpcbiAqIEF1dGhvcml6YXRpb24gKERFVkVMT1BNRU5UKVxuICogLS0tLS0tLS0tLS0tLS0tLS0tLS0tLS0tLS0tXG4gKiBGb3IgdGhlIGhhY2thdGhvbiBkZXYgZW52aXJvbm1lbnQsIG5vIGF1dGhvcml6ZXIgaXMgY29uZmlndXJlZC5cbiAqXG4gKiBQcm9kdWN0aW9uIHdvdWxkIHVzZSBBbWF6b24gQ29nbml0byBVc2VyIFBvb2wgSldUIGF1dGhvcml6ZXI6XG4gKiAtIFVzZXIgc2lnbnVwL3NpZ24taW4gdmlhIENvZ25pdG8gaG9zdGVkIFVJXG4gKiAtIE1vYmlsZSBhcHAgb2J0YWlucyBJRCB0b2tlbiBhbmQgYWNjZXNzIHRva2VuXG4gKiAtIEFQSSBHYXRld2F5IHZhbGlkYXRlcyBKV1Qgc2lnbmF0dXJlIGFuZCBjbGFpbXNcbiAqIC0gWC1Pd25lci1JZCBoZWFkZXIgZGVyaXZlZCBmcm9tIHRva2VuJ3MgYHN1YmAgY2xhaW1cbiAqIC0gTm8gc2hhcmVkIEFQSSBzZWNyZXRzIGluIG1vYmlsZSBhcHBcbiAqXG4gKiBTZWUgQVVUSEVOVElDQVRJT05fREVTSUdOLm1kIGZvciBmdWxsIHByb2R1Y3Rpb24gZGVzaWduLlxuICpcbiAqIENPUlNcbiAqIC0tLS1cbiAqIEVuYWJsZWQgZm9yIGFsbCBvcmlnaW5zICgqKSBmb3IgaGFja2F0aG9uIGZyb250ZW5kIGRldmVsb3BtZW50LlxuICogUHJvZHVjdGlvbiB3b3VsZCByZXN0cmljdCB0byBzcGVjaWZpYyBtb2JpbGUgYXBwIG9yaWdpbnMuXG4gKi9cblxuaW1wb3J0ICogYXMgY2RrIGZyb20gJ2F3cy1jZGstbGliJztcbmltcG9ydCAqIGFzIGFwaWd3djIgZnJvbSAnYXdzLWNkay1saWIvYXdzLWFwaWdhdGV3YXl2Mic7XG5pbXBvcnQgKiBhcyBhcGlnd3YyX2ludGVncmF0aW9ucyBmcm9tICdhd3MtY2RrLWxpYi9hd3MtYXBpZ2F0ZXdheXYyLWludGVncmF0aW9ucyc7XG5pbXBvcnQgKiBhcyBsYW1iZGEgZnJvbSAnYXdzLWNkay1saWIvYXdzLWxhbWJkYSc7XG5pbXBvcnQgeyBDb25zdHJ1Y3QgfSBmcm9tICdjb25zdHJ1Y3RzJztcblxuZXhwb3J0IGludGVyZmFjZSBBcGlDb25zdHJ1Y3RQcm9wcyB7XG4gIHB1dFJvb21GdW5jdGlvbjogbGFtYmRhLklGdW5jdGlvbjtcbiAgZ2V0UGxhbkZ1bmN0aW9uOiBsYW1iZGEuSUZ1bmN0aW9uO1xuICBmZWVkYmFja0Z1bmN0aW9uOiBsYW1iZGEuSUZ1bmN0aW9uO1xuICBwYXJzZVJvb21GdW5jdGlvbjogbGFtYmRhLklGdW5jdGlvbjtcbiAgZm9yZWNhc3RGdW5jdGlvbjogbGFtYmRhLklGdW5jdGlvbjtcbn1cblxuZXhwb3J0IGNsYXNzIEFwaUNvbnN0cnVjdCBleHRlbmRzIENvbnN0cnVjdCB7XG4gIHB1YmxpYyByZWFkb25seSBodHRwQXBpOiBhcGlnd3YyLkh0dHBBcGk7XG5cbiAgY29uc3RydWN0b3Ioc2NvcGU6IENvbnN0cnVjdCwgaWQ6IHN0cmluZywgcHJvcHM6IEFwaUNvbnN0cnVjdFByb3BzKSB7XG4gICAgc3VwZXIoc2NvcGUsIGlkKTtcblxuICAgIC8vIC0tLSBIVFRQIEFQSSAtLS1cbiAgICB0aGlzLmh0dHBBcGkgPSBuZXcgYXBpZ3d2Mi5IdHRwQXBpKHRoaXMsICdIdHRwQXBpJywge1xuICAgICAgYXBpTmFtZTogJ2Flcm9ndWFyZC12Mi1hcGknLFxuICAgICAgZGVzY3JpcHRpb246ICdBZXJvR3VhcmQgdjIg4oCUIE1lbWJlciAzIChEZW9uKSBIVFRQIEFQSSAoZGV2IGVudmlyb25tZW50LCBubyBhdXRoKScsXG4gICAgICBjb3JzUHJlZmxpZ2h0OiB7XG4gICAgICAgIGFsbG93T3JpZ2luczogWycqJ10sXG4gICAgICAgIGFsbG93TWV0aG9kczogW1xuICAgICAgICAgIGFwaWd3djIuQ29yc0h0dHBNZXRob2QuR0VULFxuICAgICAgICAgIGFwaWd3djIuQ29yc0h0dHBNZXRob2QuUE9TVCxcbiAgICAgICAgICBhcGlnd3YyLkNvcnNIdHRwTWV0aG9kLlBVVCxcbiAgICAgICAgICBhcGlnd3YyLkNvcnNIdHRwTWV0aG9kLk9QVElPTlMsXG4gICAgICAgIF0sXG4gICAgICAgIGFsbG93SGVhZGVyczogWydDb250ZW50LVR5cGUnLCAnQXV0aG9yaXphdGlvbicsICdYLU93bmVyLUlkJ10sXG4gICAgICAgIG1heEFnZTogY2RrLkR1cmF0aW9uLmRheXMoMSksXG4gICAgICB9LFxuICAgIH0pO1xuXG4gICAgLy8gLS0tIEludGVncmF0aW9ucyAtLS1cbiAgICBjb25zdCBwdXRSb29tSW50ZWdyYXRpb24gPSBuZXcgYXBpZ3d2Ml9pbnRlZ3JhdGlvbnMuSHR0cExhbWJkYUludGVncmF0aW9uKFxuICAgICAgJ1B1dFJvb21JbnRlZ3JhdGlvbicsXG4gICAgICBwcm9wcy5wdXRSb29tRnVuY3Rpb24sXG4gICAgKTtcbiAgICBjb25zdCBnZXRQbGFuSW50ZWdyYXRpb24gPSBuZXcgYXBpZ3d2Ml9pbnRlZ3JhdGlvbnMuSHR0cExhbWJkYUludGVncmF0aW9uKFxuICAgICAgJ0dldFBsYW5JbnRlZ3JhdGlvbicsXG4gICAgICBwcm9wcy5nZXRQbGFuRnVuY3Rpb24sXG4gICAgKTtcbiAgICBjb25zdCBmZWVkYmFja0ludGVncmF0aW9uID0gbmV3IGFwaWd3djJfaW50ZWdyYXRpb25zLkh0dHBMYW1iZGFJbnRlZ3JhdGlvbihcbiAgICAgICdGZWVkYmFja0ludGVncmF0aW9uJyxcbiAgICAgIHByb3BzLmZlZWRiYWNrRnVuY3Rpb24sXG4gICAgKTtcbiAgICBjb25zdCBwYXJzZVJvb21JbnRlZ3JhdGlvbiA9IG5ldyBhcGlnd3YyX2ludGVncmF0aW9ucy5IdHRwTGFtYmRhSW50ZWdyYXRpb24oXG4gICAgICAnUGFyc2VSb29tSW50ZWdyYXRpb24nLFxuICAgICAgcHJvcHMucGFyc2VSb29tRnVuY3Rpb24sXG4gICAgKTtcbiAgICBjb25zdCBmb3JlY2FzdEludGVncmF0aW9uID0gbmV3IGFwaWd3djJfaW50ZWdyYXRpb25zLkh0dHBMYW1iZGFJbnRlZ3JhdGlvbihcbiAgICAgICdGb3JlY2FzdEludGVncmF0aW9uJyxcbiAgICAgIHByb3BzLmZvcmVjYXN0RnVuY3Rpb24sXG4gICAgKTtcblxuICAgIC8vIC0tLSBSb3V0ZXMgLS0tXG4gICAgLy8gUE9TVCAvcm9vbXNcbiAgICB0aGlzLmh0dHBBcGkuYWRkUm91dGVzKHtcbiAgICAgIHBhdGg6ICcvcm9vbXMnLFxuICAgICAgbWV0aG9kczogW2FwaWd3djIuSHR0cE1ldGhvZC5QT1NUXSxcbiAgICAgIGludGVncmF0aW9uOiBwdXRSb29tSW50ZWdyYXRpb24sXG4gICAgfSk7XG5cbiAgICAvLyBQVVQgL3Jvb21zL3tpZH1cbiAgICB0aGlzLmh0dHBBcGkuYWRkUm91dGVzKHtcbiAgICAgIHBhdGg6ICcvcm9vbXMve2lkfScsXG4gICAgICBtZXRob2RzOiBbYXBpZ3d2Mi5IdHRwTWV0aG9kLlBVVF0sXG4gICAgICBpbnRlZ3JhdGlvbjogcHV0Um9vbUludGVncmF0aW9uLFxuICAgIH0pO1xuXG4gICAgLy8gR0VUIC9yb29tcy97aWR9L3BsYW5cbiAgICB0aGlzLmh0dHBBcGkuYWRkUm91dGVzKHtcbiAgICAgIHBhdGg6ICcvcm9vbXMve2lkfS9wbGFuJyxcbiAgICAgIG1ldGhvZHM6IFthcGlnd3YyLkh0dHBNZXRob2QuR0VUXSxcbiAgICAgIGludGVncmF0aW9uOiBnZXRQbGFuSW50ZWdyYXRpb24sXG4gICAgfSk7XG5cbiAgICAvLyBQT1NUIC9yb29tcy97aWR9L2ZlZWRiYWNrXG4gICAgdGhpcy5odHRwQXBpLmFkZFJvdXRlcyh7XG4gICAgICBwYXRoOiAnL3Jvb21zL3tpZH0vZmVlZGJhY2snLFxuICAgICAgbWV0aG9kczogW2FwaWd3djIuSHR0cE1ldGhvZC5QT1NUXSxcbiAgICAgIGludGVncmF0aW9uOiBmZWVkYmFja0ludGVncmF0aW9uLFxuICAgIH0pO1xuXG4gICAgLy8gUE9TVCAvcm9vbXMvcGFyc2VcbiAgICB0aGlzLmh0dHBBcGkuYWRkUm91dGVzKHtcbiAgICAgIHBhdGg6ICcvcm9vbXMvcGFyc2UnLFxuICAgICAgbWV0aG9kczogW2FwaWd3djIuSHR0cE1ldGhvZC5QT1NUXSxcbiAgICAgIGludGVncmF0aW9uOiBwYXJzZVJvb21JbnRlZ3JhdGlvbixcbiAgICB9KTtcblxuICAgIC8vIEdFVCAvZm9yZWNhc3RcbiAgICB0aGlzLmh0dHBBcGkuYWRkUm91dGVzKHtcbiAgICAgIHBhdGg6ICcvZm9yZWNhc3QnLFxuICAgICAgbWV0aG9kczogW2FwaWd3djIuSHR0cE1ldGhvZC5HRVRdLFxuICAgICAgaW50ZWdyYXRpb246IGZvcmVjYXN0SW50ZWdyYXRpb24sXG4gICAgfSk7XG4gIH1cbn1cbiJdfQ==