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
        const scientificIntegration = new apigwv2_integrations.HttpLambdaIntegration('ScientificEngineIntegration', props.plannerFunction);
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
        // Mobile app contract: these invoke the packaged scientific engine directly.
        this.httpApi.addRoutes({
            path: '/plan',
            methods: [apigwv2.HttpMethod.POST],
            integration: scientificIntegration,
        });
        this.httpApi.addRoutes({
            path: '/simulate',
            methods: [apigwv2.HttpMethod.POST],
            integration: scientificIntegration,
        });
        this.httpApi.addRoutes({
            path: '/validate',
            methods: [apigwv2.HttpMethod.POST],
            integration: scientificIntegration,
        });
        this.httpApi.addRoutes({
            path: '/chat',
            methods: [apigwv2.HttpMethod.POST],
            integration: scientificIntegration,
        });
        this.httpApi.addRoutes({
            path: '/chat/context',
            methods: [apigwv2.HttpMethod.POST],
            integration: scientificIntegration,
        });
        // Intelligence routes (affordability, solutions, preferences)
        // Added by Member 3 (Deon) for personalization and affordable solutions features
        this.httpApi.addRoutes({
            path: '/solutions',
            methods: [apigwv2.HttpMethod.GET],
            integration: scientificIntegration,
        });
        this.httpApi.addRoutes({
            path: '/solutions/recommended',
            methods: [apigwv2.HttpMethod.GET],
            integration: scientificIntegration,
        });
        this.httpApi.addRoutes({
            path: '/solutions/{id}',
            methods: [apigwv2.HttpMethod.GET],
            integration: scientificIntegration,
        });
        this.httpApi.addRoutes({
            path: '/preferences',
            methods: [apigwv2.HttpMethod.GET, apigwv2.HttpMethod.PUT],
            integration: scientificIntegration,
        });
        this.httpApi.addRoutes({
            path: '/simulate/affordability',
            methods: [apigwv2.HttpMethod.POST],
            integration: scientificIntegration,
        });
    }
}
exports.ApiConstruct = ApiConstruct;
//# sourceMappingURL=data:application/json;base64,eyJ2ZXJzaW9uIjozLCJmaWxlIjoiYXBpLmpzIiwic291cmNlUm9vdCI6IiIsInNvdXJjZXMiOlsiYXBpLnRzIl0sIm5hbWVzIjpbXSwibWFwcGluZ3MiOiI7QUFBQTs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7OztHQTRCRzs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7O0FBRUgsaURBQW1DO0FBQ25DLHNFQUF3RDtBQUN4RCxnR0FBa0Y7QUFFbEYsMkNBQXVDO0FBV3ZDLE1BQWEsWUFBYSxTQUFRLHNCQUFTO0lBQ3pCLE9BQU8sQ0FBa0I7SUFFekMsWUFBWSxLQUFnQixFQUFFLEVBQVUsRUFBRSxLQUF3QjtRQUNoRSxLQUFLLENBQUMsS0FBSyxFQUFFLEVBQUUsQ0FBQyxDQUFDO1FBRWpCLG1CQUFtQjtRQUNuQixJQUFJLENBQUMsT0FBTyxHQUFHLElBQUksT0FBTyxDQUFDLE9BQU8sQ0FBQyxJQUFJLEVBQUUsU0FBUyxFQUFFO1lBQ2xELE9BQU8sRUFBRSxrQkFBa0I7WUFDM0IsV0FBVyxFQUFFLG9FQUFvRTtZQUNqRixhQUFhLEVBQUU7Z0JBQ2IsWUFBWSxFQUFFLENBQUMsR0FBRyxDQUFDO2dCQUNuQixZQUFZLEVBQUU7b0JBQ1osT0FBTyxDQUFDLGNBQWMsQ0FBQyxHQUFHO29CQUMxQixPQUFPLENBQUMsY0FBYyxDQUFDLElBQUk7b0JBQzNCLE9BQU8sQ0FBQyxjQUFjLENBQUMsR0FBRztvQkFDMUIsT0FBTyxDQUFDLGNBQWMsQ0FBQyxPQUFPO2lCQUMvQjtnQkFDRCxZQUFZLEVBQUUsQ0FBQyxjQUFjLEVBQUUsZUFBZSxFQUFFLFlBQVksQ0FBQztnQkFDN0QsTUFBTSxFQUFFLEdBQUcsQ0FBQyxRQUFRLENBQUMsSUFBSSxDQUFDLENBQUMsQ0FBQzthQUM3QjtTQUNGLENBQUMsQ0FBQztRQUVILHVCQUF1QjtRQUN2QixNQUFNLGtCQUFrQixHQUFHLElBQUksb0JBQW9CLENBQUMscUJBQXFCLENBQ3ZFLG9CQUFvQixFQUNwQixLQUFLLENBQUMsZUFBZSxDQUN0QixDQUFDO1FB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TyxFQUFFLENBQUMsT0FBTyxDQUFDLFVBQVUsQ0FBQyxHQUFHLEVBQUUsT0FBTyxDQUFDLFVBQVUsQ0FBQyxHQUFHLENBQUM7WUFDekQsV0FBVyxFQUFFLHFCQUFxQjtTQUNuQyxDQUFDLENBQUM7UUFDSCxJQUFJLENBQUMsT0FBTyxDQUFDLFNBQVMsQ0FBQztZQUNyQixJQUFJLEVBQUUseUJBQXlCO1lBQy9CLE9BQU8sRUFBRSxDQUFDLE9BQU8sQ0FBQyxVQUFVLENBQUMsSUFBSSxDQUFDO1lBQ2xDLFdBQVcsRUFBRSxxQkFBcUI7U0FDbkMsQ0FBQyxDQUFDO0lBQ0wsQ0FBQztDQUNGO0FBbkpELG9DQW1KQyIsInNvdXJjZXNDb250ZW50IjpbIi8qKlxuICogTWVtYmVyIDMgKERlb24pIOKAlCBBUEkgR2F0ZXdheSBIVFRQIEFQSSBjb25zdHJ1Y3QgZm9yIEFlcm9HdWFyZCB2Mi5cbiAqXG4gKiBSb3V0ZXNcbiAqIC0tLS0tLVxuICogUE9TVCAgIC9yb29tcyAgICAgICAgICDihpIgcHV0X3Jvb21cbiAqIFBVVCAgICAvcm9vbXMve2lkfSAgICAg4oaSIHB1dF9yb29tXG4gKiBHRVQgICAgL3Jvb21zL3tpZH0vcGxhbiDihpIgZ2V0X3BsYW5cbiAqIFBPU1QgICAvcm9vbXMve2lkfS9mZWVkYmFjayDihpIgZmVlZGJhY2tcbiAqIFBPU1QgICAvcm9vbXMvcGFyc2UgICAg4oaSIHBhcnNlX3Jvb21cbiAqXG4gKiBBdXRob3JpemF0aW9uIChERVZFTE9QTUVOVClcbiAqIC0tLS0tLS0tLS0tLS0tLS0tLS0tLS0tLS0tLVxuICogRm9yIHRoZSBoYWNrYXRob24gZGV2IGVudmlyb25tZW50LCBubyBhdXRob3JpemVyIGlzIGNvbmZpZ3VyZWQuXG4gKlxuICogUHJvZHVjdGlvbiB3b3VsZCB1c2UgQW1hem9uIENvZ25pdG8gVXNlciBQb29sIEpXVCBhdXRob3JpemVyOlxuICogLSBVc2VyIHNpZ251cC9zaWduLWluIHZpYSBDb2duaXRvIGhvc3RlZCBVSVxuICogLSBNb2JpbGUgYXBwIG9idGFpbnMgSUQgdG9rZW4gYW5kIGFjY2VzcyB0b2tlblxuICogLSBBUEkgR2F0ZXdheSB2YWxpZGF0ZXMgSldUIHNpZ25hdHVyZSBhbmQgY2xhaW1zXG4gKiAtIFgtT3duZXItSWQgaGVhZGVyIGRlcml2ZWQgZnJvbSB0b2tlbidzIGBzdWJgIGNsYWltXG4gKiAtIE5vIHNoYXJlZCBBUEkgc2VjcmV0cyBpbiBtb2JpbGUgYXBwXG4gKlxuICogU2VlIEFVVEhFTlRJQ0FUSU9OX0RFU0lHTi5tZCBmb3IgZnVsbCBwcm9kdWN0aW9uIGRlc2lnbi5cbiAqXG4gKiBDT1JTXG4gKiAtLS0tXG4gKiBFbmFibGVkIGZvciBhbGwgb3JpZ2lucyAoKikgZm9yIGhhY2thdGhvbiBmcm9udGVuZCBkZXZlbG9wbWVudC5cbiAqIFByb2R1Y3Rpb24gd291bGQgcmVzdHJpY3QgdG8gc3BlY2lmaWMgbW9iaWxlIGFwcCBvcmlnaW5zLlxuICovXG5cbmltcG9ydCAqIGFzIGNkayBmcm9tICdhd3MtY2RrLWxpYic7XG5pbXBvcnQgKiBhcyBhcGlnd3YyIGZyb20gJ2F3cy1jZGstbGliL2F3cy1hcGlnYXRld2F5djInO1xuaW1wb3J0ICogYXMgYXBpZ3d2Ml9pbnRlZ3JhdGlvbnMgZnJvbSAnYXdzLWNkay1saWIvYXdzLWFwaWdhdGV3YXl2Mi1pbnRlZ3JhdGlvbnMnO1xuaW1wb3J0ICogYXMgbGFtYmRhIGZyb20gJ2F3cy1jZGstbGliL2F3cy1sYW1iZGEnO1xuaW1wb3J0IHsgQ29uc3RydWN0IH0gZnJvbSAnY29uc3RydWN0cyc7XG5cbmV4cG9ydCBpbnRlcmZhY2UgQXBpQ29uc3RydWN0UHJvcHMge1xuICBwdXRSb29tRnVuY3Rpb246IGxhbWJkYS5JRnVuY3Rpb247XG4gIGdldFBsYW5GdW5jdGlvbjogbGFtYmRhLklGdW5jdGlvbjtcbiAgZmVlZGJhY2tGdW5jdGlvbjogbGFtYmRhLklGdW5jdGlvbjtcbiAgcGFyc2VSb29tRnVuY3Rpb246IGxhbWJkYS5JRnVuY3Rpb247XG4gIGZvcmVjYXN0RnVuY3Rpb246IGxhbWJkYS5JRnVuY3Rpb247XG4gIHBsYW5uZXJGdW5jdGlvbjogbGFtYmRhLklGdW5jdGlvbjtcbn1cblxuZXhwb3J0IGNsYXNzIEFwaUNvbnN0cnVjdCBleHRlbmRzIENvbnN0cnVjdCB7XG4gIHB1YmxpYyByZWFkb25seSBodHRwQXBpOiBhcGlnd3YyLkh0dHBBcGk7XG5cbiAgY29uc3RydWN0b3Ioc2NvcGU6IENvbnN0cnVjdCwgaWQ6IHN0cmluZywgcHJvcHM6IEFwaUNvbnN0cnVjdFByb3BzKSB7XG4gICAgc3VwZXIoc2NvcGUsIGlkKTtcblxuICAgIC8vIC0tLSBIVFRQIEFQSSAtLS1cbiAgICB0aGlzLmh0dHBBcGkgPSBuZXcgYXBpZ3d2Mi5IdHRwQXBpKHRoaXMsICdIdHRwQXBpJywge1xuICAgICAgYXBpTmFtZTogJ2Flcm9ndWFyZC12Mi1hcGknLFxuICAgICAgZGVzY3JpcHRpb246ICdBZXJvR3VhcmQgdjIg4oCUIE1lbWJlciAzIChEZW9uKSBIVFRQIEFQSSAoZGV2IGVudmlyb25tZW50LCBubyBhdXRoKScsXG4gICAgICBjb3JzUHJlZmxpZ2h0OiB7XG4gICAgICAgIGFsbG93T3JpZ2luczogWycqJ10sXG4gICAgICAgIGFsbG93TWV0aG9kczogW1xuICAgICAgICAgIGFwaWd3djIuQ29yc0h0dHBNZXRob2QuR0VULFxuICAgICAgICAgIGFwaWd3djIuQ29yc0h0dHBNZXRob2QuUE9TVCxcbiAgICAgICAgICBhcGlnd3YyLkNvcnNIdHRwTWV0aG9kLlBVVCxcbiAgICAgICAgICBhcGlnd3YyLkNvcnNIdHRwTWV0aG9kLk9QVElPTlMsXG4gICAgICAgIF0sXG4gICAgICAgIGFsbG93SGVhZGVyczogWydDb250ZW50LVR5cGUnLCAnQXV0aG9yaXphdGlvbicsICdYLU93bmVyLUlkJ10sXG4gICAgICAgIG1heEFnZTogY2RrLkR1cmF0aW9uLmRheXMoMSksXG4gICAgICB9LFxuICAgIH0pO1xuXG4gICAgLy8gLS0tIEludGVncmF0aW9ucyAtLS1cbiAgICBjb25zdCBwdXRSb29tSW50ZWdyYXRpb24gPSBuZXcgYXBpZ3d2Ml9pbnRlZ3JhdGlvbnMuSHR0cExhbWJkYUludGVncmF0aW9uKFxuICAgICAgJ1B1dFJvb21JbnRlZ3JhdGlvbicsXG4gICAgICBwcm9wcy5wdXRSb29tRnVuY3Rpb24sXG4gICAgKTtcbiAgICBjb25zdCBnZXRQbGFuSW50ZWdyYXRpb24gPSBuZXcgYXBpZ3d2Ml9pbnRlZ3JhdGlvbnMuSHR0cExhbWJkYUludGVncmF0aW9uKFxuICAgICAgJ0dldFBsYW5JbnRlZ3JhdGlvbicsXG4gICAgICBwcm9wcy5nZXRQbGFuRnVuY3Rpb24sXG4gICAgKTtcbiAgICBjb25zdCBmZWVkYmFja0ludGVncmF0aW9uID0gbmV3IGFwaWd3djJfaW50ZWdyYXRpb25zLkh0dHBMYW1iZGFJbnRlZ3JhdGlvbihcbiAgICAgICdGZWVkYmFja0ludGVncmF0aW9uJyxcbiAgICAgIHByb3BzLmZlZWRiYWNrRnVuY3Rpb24sXG4gICAgKTtcbiAgICBjb25zdCBwYXJzZVJvb21JbnRlZ3JhdGlvbiA9IG5ldyBhcGlnd3YyX2ludGVncmF0aW9ucy5IdHRwTGFtYmRhSW50ZWdyYXRpb24oXG4gICAgICAnUGFyc2VSb29tSW50ZWdyYXRpb24nLFxuICAgICAgcHJvcHMucGFyc2VSb29tRnVuY3Rpb24sXG4gICAgKTtcbiAgICBjb25zdCBmb3JlY2FzdEludGVncmF0aW9uID0gbmV3IGFwaWd3djJfaW50ZWdyYXRpb25zLkh0dHBMYW1iZGFJbnRlZ3JhdGlvbihcbiAgICAgICdGb3JlY2FzdEludGVncmF0aW9uJyxcbiAgICAgIHByb3BzLmZvcmVjYXN0RnVuY3Rpb24sXG4gICAgKTtcbiAgICBjb25zdCBzY2llbnRpZmljSW50ZWdyYXRpb24gPSBuZXcgYXBpZ3d2Ml9pbnRlZ3JhdGlvbnMuSHR0cExhbWJkYUludGVncmF0aW9uKFxuICAgICAgJ1NjaWVudGlmaWNFbmdpbmVJbnRlZ3JhdGlvbicsXG4gICAgICBwcm9wcy5wbGFubmVyRnVuY3Rpb24sXG4gICAgKTtcblxuICAgIC8vIC0tLSBSb3V0ZXMgLS0tXG4gICAgLy8gUE9TVCAvcm9vbXNcbiAgICB0aGlzLmh0dHBBcGkuYWRkUm91dGVzKHtcbiAgICAgIHBhdGg6ICcvcm9vbXMnLFxuICAgICAgbWV0aG9kczogW2FwaWd3djIuSHR0cE1ldGhvZC5QT1NUXSxcbiAgICAgIGludGVncmF0aW9uOiBwdXRSb29tSW50ZWdyYXRpb24sXG4gICAgfSk7XG5cbiAgICAvLyBQVVQgL3Jvb21zL3tpZH1cbiAgICB0aGlzLmh0dHBBcGkuYWRkUm91dGVzKHtcbiAgICAgIHBhdGg6ICcvcm9vbXMve2lkfScsXG4gICAgICBtZXRob2RzOiBbYXBpZ3d2Mi5IdHRwTWV0aG9kLlBVVF0sXG4gICAgICBpbnRlZ3JhdGlvbjogcHV0Um9vbUludGVncmF0aW9uLFxuICAgIH0pO1xuXG4gICAgLy8gR0VUIC9yb29tcy97aWR9L3BsYW5cbiAgICB0aGlzLmh0dHBBcGkuYWRkUm91dGVzKHtcbiAgICAgIHBhdGg6ICcvcm9vbXMve2lkfS9wbGFuJyxcbiAgICAgIG1ldGhvZHM6IFthcGlnd3YyLkh0dHBNZXRob2QuR0VUXSxcbiAgICAgIGludGVncmF0aW9uOiBnZXRQbGFuSW50ZWdyYXRpb24sXG4gICAgfSk7XG5cbiAgICAvLyBQT1NUIC9yb29tcy97aWR9L2ZlZWRiYWNrXG4gICAgdGhpcy5odHRwQXBpLmFkZFJvdXRlcyh7XG4gICAgICBwYXRoOiAnL3Jvb21zL3tpZH0vZmVlZGJhY2snLFxuICAgICAgbWV0aG9kczogW2FwaWd3djIuSHR0cE1ldGhvZC5QT1NUXSxcbiAgICAgIGludGVncmF0aW9uOiBmZWVkYmFja0ludGVncmF0aW9uLFxuICAgIH0pO1xuXG4gICAgLy8gUE9TVCAvcm9vbXMvcGFyc2VcbiAgICB0aGlzLmh0dHBBcGkuYWRkUm91dGVzKHtcbiAgICAgIHBhdGg6ICcvcm9vbXMvcGFyc2UnLFxuICAgICAgbWV0aG9kczogW2FwaWd3djIuSHR0cE1ldGhvZC5QT1NUXSxcbiAgICAgIGludGVncmF0aW9uOiBwYXJzZVJvb21JbnRlZ3JhdGlvbixcbiAgICB9KTtcblxuICAgIC8vIEdFVCAvZm9yZWNhc3RcbiAgICB0aGlzLmh0dHBBcGkuYWRkUm91dGVzKHtcbiAgICAgIHBhdGg6ICcvZm9yZWNhc3QnLFxuICAgICAgbWV0aG9kczogW2FwaWd3djIuSHR0cE1ldGhvZC5HRVRdLFxuICAgICAgaW50ZWdyYXRpb246IGZvcmVjYXN0SW50ZWdyYXRpb24sXG4gICAgfSk7XG5cbiAgICAvLyBNb2JpbGUgYXBwIGNvbnRyYWN0OiB0aGVzZSBpbnZva2UgdGhlIHBhY2thZ2VkIHNjaWVudGlmaWMgZW5naW5lIGRpcmVjdGx5LlxuICAgIHRoaXMuaHR0cEFwaS5hZGRSb3V0ZXMoe1xuICAgICAgcGF0aDogJy9wbGFuJyxcbiAgICAgIG1ldGhvZHM6IFthcGlnd3YyLkh0dHBNZXRob2QuUE9TVF0sXG4gICAgICBpbnRlZ3JhdGlvbjogc2NpZW50aWZpY0ludGVncmF0aW9uLFxuICAgIH0pO1xuICAgIHRoaXMuaHR0cEFwaS5hZGRSb3V0ZXMoe1xuICAgICAgcGF0aDogJy9zaW11bGF0ZScsXG4gICAgICBtZXRob2RzOiBbYXBpZ3d2Mi5IdHRwTWV0aG9kLlBPU1RdLFxuICAgICAgaW50ZWdyYXRpb246IHNjaWVudGlmaWNJbnRlZ3JhdGlvbixcbiAgICB9KTtcbiAgICB0aGlzLmh0dHBBcGkuYWRkUm91dGVzKHtcbiAgICAgIHBhdGg6ICcvdmFsaWRhdGUnLFxuICAgICAgbWV0aG9kczogW2FwaWd3djIuSHR0cE1ldGhvZC5QT1NUXSxcbiAgICAgIGludGVncmF0aW9uOiBzY2llbnRpZmljSW50ZWdyYXRpb24sXG4gICAgfSk7XG4gICAgdGhpcy5odHRwQXBpLmFkZFJvdXRlcyh7XG4gICAgICBwYXRoOiAnL2NoYXQnLFxuICAgICAgbWV0aG9kczogW2FwaWd3djIuSHR0cE1ldGhvZC5QT1NUXSxcbiAgICAgIGludGVncmF0aW9uOiBzY2llbnRpZmljSW50ZWdyYXRpb24sXG4gICAgfSk7XG4gICAgdGhpcy5odHRwQXBpLmFkZFJvdXRlcyh7XG4gICAgICBwYXRoOiAnL2NoYXQvY29udGV4dCcsXG4gICAgICBtZXRob2RzOiBbYXBpZ3d2Mi5IdHRwTWV0aG9kLlBPU1RdLFxuICAgICAgaW50ZWdyYXRpb246IHNjaWVudGlmaWNJbnRlZ3JhdGlvbixcbiAgICB9KTtcblxuICAgIC8vIEludGVsbGlnZW5jZSByb3V0ZXMgKGFmZm9yZGFiaWxpdHksIHNvbHV0aW9ucywgcHJlZmVyZW5jZXMpXG4gICAgLy8gQWRkZWQgYnkgTWVtYmVyIDMgKERlb24pIGZvciBwZXJzb25hbGl6YXRpb24gYW5kIGFmZm9yZGFibGUgc29sdXRpb25zIGZlYXR1cmVzXG4gICAgdGhpcy5odHRwQXBpLmFkZFJvdXRlcyh7XG4gICAgICBwYXRoOiAnL3NvbHV0aW9ucycsXG4gICAgICBtZXRob2RzOiBbYXBpZ3d2Mi5IdHRwTWV0aG9kLkdFVF0sXG4gICAgICBpbnRlZ3JhdGlvbjogc2NpZW50aWZpY0ludGVncmF0aW9uLFxuICAgIH0pO1xuICAgIHRoaXMuaHR0cEFwaS5hZGRSb3V0ZXMoe1xuICAgICAgcGF0aDogJy9zb2x1dGlvbnMvcmVjb21tZW5kZWQnLFxuICAgICAgbWV0aG9kczogW2FwaWd3djIuSHR0cE1ldGhvZC5HRVRdLFxuICAgICAgaW50ZWdyYXRpb246IHNjaWVudGlmaWNJbnRlZ3JhdGlvbixcbiAgICB9KTtcbiAgICB0aGlzLmh0dHBBcGkuYWRkUm91dGVzKHtcbiAgICAgIHBhdGg6ICcvc29sdXRpb25zL3tpZH0nLFxuICAgICAgbWV0aG9kczogW2FwaWd3djIuSHR0cE1ldGhvZC5HRVRdLFxuICAgICAgaW50ZWdyYXRpb246IHNjaWVudGlmaWNJbnRlZ3JhdGlvbixcbiAgICB9KTtcbiAgICB0aGlzLmh0dHBBcGkuYWRkUm91dGVzKHtcbiAgICAgIHBhdGg6ICcvcHJlZmVyZW5jZXMnLFxuICAgICAgbWV0aG9kczogW2FwaWd3djIuSHR0cE1ldGhvZC5HRVQsIGFwaWd3djIuSHR0cE1ldGhvZC5QVVRdLFxuICAgICAgaW50ZWdyYXRpb246IHNjaWVudGlmaWNJbnRlZ3JhdGlvbixcbiAgICB9KTtcbiAgICB0aGlzLmh0dHBBcGkuYWRkUm91dGVzKHtcbiAgICAgIHBhdGg6ICcvc2ltdWxhdGUvYWZmb3JkYWJpbGl0eScsXG4gICAgICBtZXRob2RzOiBbYXBpZ3d2Mi5IdHRwTWV0aG9kLlBPU1RdLFxuICAgICAgaW50ZWdyYXRpb246IHNjaWVudGlmaWNJbnRlZ3JhdGlvbixcbiAgICB9KTtcbiAgfVxufVxuIl19