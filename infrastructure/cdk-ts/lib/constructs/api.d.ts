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
import * as apigwv2 from 'aws-cdk-lib/aws-apigatewayv2';
import * as lambda from 'aws-cdk-lib/aws-lambda';
import { Construct } from 'constructs';
export interface ApiConstructProps {
    putRoomFunction: lambda.IFunction;
    getPlanFunction: lambda.IFunction;
    feedbackFunction: lambda.IFunction;
    parseRoomFunction: lambda.IFunction;
    forecastFunction: lambda.IFunction;
    plannerFunction: lambda.IFunction;
}
export declare class ApiConstruct extends Construct {
    readonly httpApi: apigwv2.HttpApi;
    constructor(scope: Construct, id: string, props: ApiConstructProps);
}
