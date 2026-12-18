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
    }
}
exports.ApiConstruct = ApiConstruct;
//# sourceMappingURL=data:application/json;base64,eyJ2ZXJzaW9uIjozLCJmaWxlIjoiYXBpLmpzIiwic291cmNlUm9vdCI6IiIsInNvdXJjZXMiOlsiYXBpLnRzIl0sIm5hbWVzIjpbXSwibWFwcGluZ3MiOiI7QUFBQTs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7OztHQTRCRzs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7O0FBRUgsaURBQW1DO0FBQ25DLHNFQUF3RDtBQUN4RCxnR0FBa0Y7QUFFbEYsMkNBQXVDO0FBU3ZDLE1BQWEsWUFBYSxTQUFRLHNCQUFTO0lBQ3pCLE9BQU8sQ0FBa0I7SUFFekMsWUFBWSxLQUFnQixFQUFFLEVBQVUsRUFBRSxLQUF3QjtRQUNoRSxLQUFLLENBQUMsS0FBSyxFQUFFLEVBQUUsQ0FBQyxDQUFDO1FBRWpCLG1CQUFtQjtRQUNuQixJQUFJLENBQUMsT0FBTyxHQUFHLElBQUksT0FBTyxDQUFDLE9BQU8sQ0FBQyxJQUFJLEVBQUUsU0FBUyxFQUFFO1lBQ2xELE9BQU8sRUFBRSxrQkFBa0I7WUFDM0IsV0FBVyxFQUFFLG9FQUFvRTtZQUNqRixhQUFhLEVBQUU7Z0JBQ2IsWUFBWSxFQUFFLENBQUMsR0FBRyxDQUFDO2dCQUNuQixZQUFZLEVBQUU7b0JBQ1osT0FBTyxDQUFDLGNBQWMsQ0FBQyxHQUFHO29CQUMxQixPQUFPLENBQUMsY0FBYyxDQUFDLElBQUk7b0JBQzNCLE9BQU8sQ0FBQyxjQUFjLENBQUMsR0FBRztvQkFDMUIsT0FBTyxDQUFDLGNBQWMsQ0FBQyxPQUFPO2lCQUMvQjtnQkFDRCxZQUFZLEVBQUUsQ0FBQyxjQUFjLEVBQUUsZUFBZSxFQUFFLFlBQVksQ0FBQztnQkFDN0QsTUFBTSxFQUFFLEdBQUcsQ0FBQyxRQUFRLENBQUMsSUFBSSxDQUFDLENBQUMsQ0FBQzthQUM3QjtTQUNGLENBQUMsQ0FBQztRQUVILHVCQUF1QjtRQUN2QixNQUFNLGtCQUFrQixHQUFHLElBQUksb0JBQW9CLENBQUMscUJBQXFCLENBQ3ZFLG9CQUFvQixFQUNwQixLQUFLLENBQUMsZUFBZSxDQUN0QixDQUFDO1FBQ0YsTUFBTSxrQkFBa0IsR0FBRyxJQUFJLG9CQUFvQixDQUFDLHFCQUFxQixDQUN2RSxvQkFBb0IsRUFDcEIsS0FBSyxDQUFDLGVBQWUsQ0FDdEIsQ0FBQztRQUNGLE1BQU0sbUJBQW1CLEdBQUcsSUFBSSxvQkFBb0IsQ0FBQyxxQkFBcUIsQ0FDeEUscUJBQXFCLEVBQ3JCLEtBQUssQ0FBQyxnQkFBZ0IsQ0FDdkIsQ0FBQztRQUNGLE1BQU0sb0JBQW9CLEdBQUcsSUFBSSxvQkFBb0IsQ0FBQyxxQkFBcUIsQ0FDekUsc0JBQXNCLEVBQ3RCLEtBQUssQ0FBQyxpQkFBaUIsQ0FDeEIsQ0FBQztRQUVGLGlCQUFpQjtRQUNqQixjQUFjO1FBQ2QsSUFBSSxDQUFDLE9BQU8sQ0FBQyxTQUFTLENBQUM7WUFDckIsSUFBSSxFQUFFLFFBQVE7WUFDZCxPQUFPLEVBQUUsQ0FBQyxPQUFPLENBQUMsVUFBVSxDQUFDLElBQUksQ0FBQztZQUNsQyxXQUFXLEVBQUUsa0JBQWtCO1NBQ2hDLENBQUMsQ0FBQztRQUVILGtCQUFrQjtRQUNsQixJQUFJLENBQUMsT0FBTyxDQUFDLFNBQVMsQ0FBQztZQUNyQixJQUFJLEVBQUUsYUFBYTtZQUNuQixPQUFPLEVBQUUsQ0FBQyxPQUFPLENBQUMsVUFBVSxDQUFDLEdBQUcsQ0FBQztZQUNqQyxXQUFXLEVBQUUsa0JBQWtCO1NBQ2hDLENBQUMsQ0FBQztRQUVILHVCQUF1QjtRQUN2QixJQUFJLENBQUMsT0FBTyxDQUFDLFNBQVMsQ0FBQztZQUNyQixJQUFJLEVBQUUsa0JBQWtCO1lBQ3hCLE9BQU8sRUFBRSxDQUFDLE9BQU8sQ0FBQyxVQUFVLENBQUMsR0FBRyxDQUFDO1lBQ2pDLFdBQVcsRUFBRSxrQkFBa0I7U0FDaEMsQ0FBQyxDQUFDO1FBRUgsNEJBQTRCO1FBQzVCLElBQUksQ0FBQyxPQUFPLENBQUMsU0FBUyxDQUFDO1lBQ3JCLElBQUksRUFBRSxzQkFBc0I7WUFDNUIsT0FBTyxFQUFFLENBQUMsT0FBTyxDQUFDLFVBQVUsQ0FBQyxJQUFJLENBQUM7WUFDbEMsV0FBVyxFQUFFLG1CQUFtQjtTQUNqQyxDQUFDLENBQUM7UUFFSCxvQkFBb0I7UUFDcEIsSUFBSSxDQUFDLE9BQU8sQ0FBQyxTQUFTLENBQUM7WUFDckIsSUFBSSxFQUFFLGNBQWM7WUFDcEIsT0FBTyxFQUFFLENBQUMsT0FBTyxDQUFDLFVBQVUsQ0FBQyxJQUFJLENBQUM7WUFDbEMsV0FBVyxFQUFFLG9CQUFvQjtTQUNsQyxDQUFDLENBQUM7SUFDTCxDQUFDO0NBQ0Y7QUE3RUQsb0NBNkVDIiwic291cmNlc0NvbnRlbnQiOlsiLyoqXG4gKiBNZW1iZXIgMyAoRGVvbikg4oCUIEFQSSBHYXRld2F5IEhUVFAgQVBJIGNvbnN0cnVjdCBmb3IgQWVyb0d1YXJkIHYyLlxuICogXG4gKiBSb3V0ZXNcbiAqIC0tLS0tLVxuICogUE9TVCAgIC9yb29tcyAgICAgICAgICDihpIgcHV0X3Jvb21cbiAqIFBVVCAgICAvcm9vbXMve2lkfSAgICAg4oaSIHB1dF9yb29tXG4gKiBHRVQgICAgL3Jvb21zL3tpZH0vcGxhbiDihpIgZ2V0X3BsYW5cbiAqIFBPU1QgICAvcm9vbXMve2lkfS9mZWVkYmFjayDihpIgZmVlZGJhY2tcbiAqIFBPU1QgICAvcm9vbXMvcGFyc2UgICAg4oaSIHBhcnNlX3Jvb21cbiAqIFxuICogQXV0aG9yaXphdGlvbiAoREVWRUxPUE1FTlQpXG4gKiAtLS0tLS0tLS0tLS0tLS0tLS0tLS0tLS0tLS1cbiAqIEZvciB0aGUgaGFja2F0aG9uIGRldiBlbnZpcm9ubWVudCwgbm8gYXV0aG9yaXplciBpcyBjb25maWd1cmVkLlxuICogXG4gKiBQcm9kdWN0aW9uIHdvdWxkIHVzZSBBbWF6b24gQ29nbml0byBVc2VyIFBvb2wgSldUIGF1dGhvcml6ZXI6XG4gKiAtIFVzZXIgc2lnbnVwL3NpZ24taW4gdmlhIENvZ25pdG8gaG9zdGVkIFVJXG4gKiAtIE1vYmlsZSBhcHAgb2J0YWlucyBJRCB0b2tlbiBhbmQgYWNjZXNzIHRva2VuXG4gKiAtIEFQSSBHYXRld2F5IHZhbGlkYXRlcyBKV1Qgc2lnbmF0dXJlIGFuZCBjbGFpbXNcbiAqIC0gWC1Pd25lci1JZCBoZWFkZXIgZGVyaXZlZCBmcm9tIHRva2VuJ3MgYHN1YmAgY2xhaW1cbiAqIC0gTm8gc2hhcmVkIEFQSSBzZWNyZXRzIGluIG1vYmlsZSBhcHBcbiAqIFxuICogU2VlIEFVVEhFTlRJQ0FUSU9OX0RFU0lHTi5tZCBmb3IgZnVsbCBwcm9kdWN0aW9uIGRlc2lnbi5cbiAqIFxuICogQ09SU1xuICogLS0tLVxuICogRW5hYmxlZCBmb3IgYWxsIG9yaWdpbnMgKCopIGZvciBoYWNrYXRob24gZnJvbnRlbmQgZGV2ZWxvcG1lbnQuXG4gKiBQcm9kdWN0aW9uIHdvdWxkIHJlc3RyaWN0IHRvIHNwZWNpZmljIG1vYmlsZSBhcHAgb3JpZ2lucy5cbiAqL1xuXG5pbXBvcnQgKiBhcyBjZGsgZnJvbSAnYXdzLWNkay1saWInO1xuaW1wb3J0ICogYXMgYXBpZ3d2MiBmcm9tICdhd3MtY2RrLWxpYi9hd3MtYXBpZ2F0ZXdheXYyJztcbmltcG9ydCAqIGFzIGFwaWd3djJfaW50ZWdyYXRpb25zIGZyb20gJ2F3cy1jZGstbGliL2F3cy1hcGlnYXRld2F5djItaW50ZWdyYXRpb25zJztcbmltcG9ydCAqIGFzIGxhbWJkYSBmcm9tICdhd3MtY2RrLWxpYi9hd3MtbGFtYmRhJztcbmltcG9ydCB7IENvbnN0cnVjdCB9IGZyb20gJ2NvbnN0cnVjdHMnO1xuXG5leHBvcnQgaW50ZXJmYWNlIEFwaUNvbnN0cnVjdFByb3BzIHtcbiAgcHV0Um9vbUZ1bmN0aW9uOiBsYW1iZGEuSUZ1bmN0aW9uO1xuICBnZXRQbGFuRnVuY3Rpb246IGxhbWJkYS5JRnVuY3Rpb247XG4gIGZlZWRiYWNrRnVuY3Rpb246IGxhbWJkYS5JRnVuY3Rpb247XG4gIHBhcnNlUm9vbUZ1bmN0aW9uOiBsYW1iZGEuSUZ1bmN0aW9uO1xufVxuXG5leHBvcnQgY2xhc3MgQXBpQ29uc3RydWN0IGV4dGVuZHMgQ29uc3RydWN0IHtcbiAgcHVibGljIHJlYWRvbmx5IGh0dHBBcGk6IGFwaWd3djIuSHR0cEFwaTtcblxuICBjb25zdHJ1Y3RvcihzY29wZTogQ29uc3RydWN0LCBpZDogc3RyaW5nLCBwcm9wczogQXBpQ29uc3RydWN0UHJvcHMpIHtcbiAgICBzdXBlcihzY29wZSwgaWQpO1xuXG4gICAgLy8gLS0tIEhUVFAgQVBJIC0tLVxuICAgIHRoaXMuaHR0cEFwaSA9IG5ldyBhcGlnd3YyLkh0dHBBcGkodGhpcywgJ0h0dHBBcGknLCB7XG4gICAgICBhcGlOYW1lOiAnYWVyb2d1YXJkLXYyLWFwaScsXG4gICAgICBkZXNjcmlwdGlvbjogJ0Flcm9HdWFyZCB2MiDigJQgTWVtYmVyIDMgKERlb24pIEhUVFAgQVBJIChkZXYgZW52aXJvbm1lbnQsIG5vIGF1dGgpJyxcbiAgICAgIGNvcnNQcmVmbGlnaHQ6IHtcbiAgICAgICAgYWxsb3dPcmlnaW5zOiBbJyonXSxcbiAgICAgICAgYWxsb3dNZXRob2RzOiBbXG4gICAgICAgICAgYXBpZ3d2Mi5Db3JzSHR0cE1ldGhvZC5HRVQsXG4gICAgICAgICAgYXBpZ3d2Mi5Db3JzSHR0cE1ldGhvZC5QT1NULFxuICAgICAgICAgIGFwaWd3djIuQ29yc0h0dHBNZXRob2QuUFVULFxuICAgICAgICAgIGFwaWd3djIuQ29yc0h0dHBNZXRob2QuT1BUSU9OUyxcbiAgICAgICAgXSxcbiAgICAgICAgYWxsb3dIZWFkZXJzOiBbJ0NvbnRlbnQtVHlwZScsICdBdXRob3JpemF0aW9uJywgJ1gtT3duZXItSWQnXSxcbiAgICAgICAgbWF4QWdlOiBjZGsuRHVyYXRpb24uZGF5cygxKSxcbiAgICAgIH0sXG4gICAgfSk7XG5cbiAgICAvLyAtLS0gSW50ZWdyYXRpb25zIC0tLVxuICAgIGNvbnN0IHB1dFJvb21JbnRlZ3JhdGlvbiA9IG5ldyBhcGlnd3YyX2ludGVncmF0aW9ucy5IdHRwTGFtYmRhSW50ZWdyYXRpb24oXG4gICAgICAnUHV0Um9vbUludGVncmF0aW9uJyxcbiAgICAgIHByb3BzLnB1dFJvb21GdW5jdGlvbixcbiAgICApO1xuICAgIGNvbnN0IGdldFBsYW5JbnRlZ3JhdGlvbiA9IG5ldyBhcGlnd3YyX2ludGVncmF0aW9ucy5IdHRwTGFtYmRhSW50ZWdyYXRpb24oXG4gICAgICAnR2V0UGxhbkludGVncmF0aW9uJyxcbiAgICAgIHByb3BzLmdldFBsYW5GdW5jdGlvbixcbiAgICApO1xuICAgIGNvbnN0IGZlZWRiYWNrSW50ZWdyYXRpb24gPSBuZXcgYXBpZ3d2Ml9pbnRlZ3JhdGlvbnMuSHR0cExhbWJkYUludGVncmF0aW9uKFxuICAgICAgJ0ZlZWRiYWNrSW50ZWdyYXRpb24nLFxuICAgICAgcHJvcHMuZmVlZGJhY2tGdW5jdGlvbixcbiAgICApO1xuICAgIGNvbnN0IHBhcnNlUm9vbUludGVncmF0aW9uID0gbmV3IGFwaWd3djJfaW50ZWdyYXRpb25zLkh0dHBMYW1iZGFJbnRlZ3JhdGlvbihcbiAgICAgICdQYXJzZVJvb21JbnRlZ3JhdGlvbicsXG4gICAgICBwcm9wcy5wYXJzZVJvb21GdW5jdGlvbixcbiAgICApO1xuXG4gICAgLy8gLS0tIFJvdXRlcyAtLS1cbiAgICAvLyBQT1NUIC9yb29tc1xuICAgIHRoaXMuaHR0cEFwaS5hZGRSb3V0ZXMoe1xuICAgICAgcGF0aDogJy9yb29tcycsXG4gICAgICBtZXRob2RzOiBbYXBpZ3d2Mi5IdHRwTWV0aG9kLlBPU1RdLFxuICAgICAgaW50ZWdyYXRpb246IHB1dFJvb21JbnRlZ3JhdGlvbixcbiAgICB9KTtcblxuICAgIC8vIFBVVCAvcm9vbXMve2lkfVxuICAgIHRoaXMuaHR0cEFwaS5hZGRSb3V0ZXMoe1xuICAgICAgcGF0aDogJy9yb29tcy97aWR9JyxcbiAgICAgIG1ldGhvZHM6IFthcGlnd3YyLkh0dHBNZXRob2QuUFVUXSxcbiAgICAgIGludGVncmF0aW9uOiBwdXRSb29tSW50ZWdyYXRpb24sXG4gICAgfSk7XG5cbiAgICAvLyBHRVQgL3Jvb21zL3tpZH0vcGxhblxuICAgIHRoaXMuaHR0cEFwaS5hZGRSb3V0ZXMoe1xuICAgICAgcGF0aDogJy9yb29tcy97aWR9L3BsYW4nLFxuICAgICAgbWV0aG9kczogW2FwaWd3djIuSHR0cE1ldGhvZC5HRVRdLFxuICAgICAgaW50ZWdyYXRpb246IGdldFBsYW5JbnRlZ3JhdGlvbixcbiAgICB9KTtcblxuICAgIC8vIFBPU1QgL3Jvb21zL3tpZH0vZmVlZGJhY2tcbiAgICB0aGlzLmh0dHBBcGkuYWRkUm91dGVzKHtcbiAgICAgIHBhdGg6ICcvcm9vbXMve2lkfS9mZWVkYmFjaycsXG4gICAgICBtZXRob2RzOiBbYXBpZ3d2Mi5IdHRwTWV0aG9kLlBPU1RdLFxuICAgICAgaW50ZWdyYXRpb246IGZlZWRiYWNrSW50ZWdyYXRpb24sXG4gICAgfSk7XG5cbiAgICAvLyBQT1NUIC9yb29tcy9wYXJzZVxuICAgIHRoaXMuaHR0cEFwaS5hZGRSb3V0ZXMoe1xuICAgICAgcGF0aDogJy9yb29tcy9wYXJzZScsXG4gICAgICBtZXRob2RzOiBbYXBpZ3d2Mi5IdHRwTWV0aG9kLlBPU1RdLFxuICAgICAgaW50ZWdyYXRpb246IHBhcnNlUm9vbUludGVncmF0aW9uLFxuICAgIH0pO1xuICB9XG59XG4iXX0=