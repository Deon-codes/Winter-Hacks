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

import * as cdk from 'aws-cdk-lib';
import * as apigwv2 from 'aws-cdk-lib/aws-apigatewayv2';
import * as apigwv2_integrations from 'aws-cdk-lib/aws-apigatewayv2-integrations';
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

export class ApiConstruct extends Construct {
  public readonly httpApi: apigwv2.HttpApi;

  constructor(scope: Construct, id: string, props: ApiConstructProps) {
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
    const putRoomIntegration = new apigwv2_integrations.HttpLambdaIntegration(
      'PutRoomIntegration',
      props.putRoomFunction,
    );
    const getPlanIntegration = new apigwv2_integrations.HttpLambdaIntegration(
      'GetPlanIntegration',
      props.getPlanFunction,
    );
    const feedbackIntegration = new apigwv2_integrations.HttpLambdaIntegration(
      'FeedbackIntegration',
      props.feedbackFunction,
    );
    const parseRoomIntegration = new apigwv2_integrations.HttpLambdaIntegration(
      'ParseRoomIntegration',
      props.parseRoomFunction,
    );
    const forecastIntegration = new apigwv2_integrations.HttpLambdaIntegration(
      'ForecastIntegration',
      props.forecastFunction,
    );
    const scientificIntegration = new apigwv2_integrations.HttpLambdaIntegration(
      'ScientificEngineIntegration',
      props.plannerFunction,
    );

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
