"""Member 3 (Deon) — API Gateway HTTP API construct for AeroGuard v2.

Routes
------
Room management (backend workflow):
POST   /rooms          → put_room
PUT    /rooms/{id}     → put_room
GET    /rooms/{id}/plan → get_plan
POST   /rooms/{id}/feedback → feedback
POST   /rooms/parse    → parse_room

Scientific endpoints (mobile app direct):
GET    /forecast       → forecast
POST   /plan           → plan
POST   /simulate       → simulate
POST   /validate       → validate

Authorization
-------------
For the hackathon dev environment, no authorizer is configured. Production
would add a JWT authorizer (Cognito or Auth0).

CORS
----
Enabled for all origins (*) for hackathon frontend development.
"""

from __future__ import annotations

import aws_cdk as cdk
from aws_cdk import aws_apigatewayv2 as apigwv2
from aws_cdk import aws_apigatewayv2_integrations as integrations
from aws_cdk import aws_lambda as lambda_
from constructs import Construct


class ApiConstruct(Construct):
    """HTTP API Gateway for AeroGuard v2 REST endpoints."""

    def __init__(
        self,
        scope: Construct,
        construct_id: str,
        put_room_function: lambda_.IFunction,
        get_plan_function: lambda_.IFunction,
        feedback_function: lambda_.IFunction,
        parse_room_function: lambda_.IFunction,
        forecast_function: lambda_.IFunction,
        plan_function: lambda_.IFunction,
        simulate_function: lambda_.IFunction,
        validate_function: lambda_.IFunction,
        **kwargs,
    ) -> None:
        super().__init__(scope, construct_id, **kwargs)

        # --- HTTP API ---
        self.http_api = apigwv2.HttpApi(
            self,
            "HttpApi",
            api_name="aeroguard-v2-api",
            description="AeroGuard v2 — Member 3 (Deon) HTTP API",
            cors_preflight=apigwv2.CorsPreflightOptions(
                allow_origins=["*"],
                allow_methods=[
                    apigwv2.CorsHttpMethod.GET,
                    apigwv2.CorsHttpMethod.POST,
                    apigwv2.CorsHttpMethod.PUT,
                    apigwv2.CorsHttpMethod.OPTIONS,
                ],
                allow_headers=["Content-Type", "Authorization", "X-Owner-Id"],
                max_age=cdk.Duration.days(1),
            ),
        )

        # --- Integrations ---
        put_room_integration = integrations.HttpLambdaIntegration(
            "PutRoomIntegration",
            put_room_function,
        )
        get_plan_integration = integrations.HttpLambdaIntegration(
            "GetPlanIntegration",
            get_plan_function,
        )
        feedback_integration = integrations.HttpLambdaIntegration(
            "FeedbackIntegration",
            feedback_function,
        )
        parse_room_integration = integrations.HttpLambdaIntegration(
            "ParseRoomIntegration",
            parse_room_function,
        )
        forecast_integration = integrations.HttpLambdaIntegration(
            "ForecastIntegration",
            forecast_function,
        )
        plan_integration = integrations.HttpLambdaIntegration(
            "PlanIntegration",
            plan_function,
        )
        simulate_integration = integrations.HttpLambdaIntegration(
            "SimulateIntegration",
            simulate_function,
        )
        validate_integration = integrations.HttpLambdaIntegration(
            "ValidateIntegration",
            validate_function,
        )

        # --- Routes ---
        # POST /rooms
        self.http_api.add_routes(
            path="/rooms",
            methods=[apigwv2.HttpMethod.POST],
            integration=put_room_integration,
        )

        # PUT /rooms/{id}
        self.http_api.add_routes(
            path="/rooms/{id}",
            methods=[apigwv2.HttpMethod.PUT],
            integration=put_room_integration,
        )

        # GET /rooms/{id}/plan
        self.http_api.add_routes(
            path="/rooms/{id}/plan",
            methods=[apigwv2.HttpMethod.GET],
            integration=get_plan_integration,
        )

        # POST /rooms/{id}/feedback
        self.http_api.add_routes(
            path="/rooms/{id}/feedback",
            methods=[apigwv2.HttpMethod.POST],
            integration=feedback_integration,
        )

        # POST /rooms/parse
        self.http_api.add_routes(
            path="/rooms/parse",
            methods=[apigwv2.HttpMethod.POST],
            integration=parse_room_integration,
        )

        # --- Scientific endpoints (mobile app direct) ---
        
        # GET /forecast
        self.http_api.add_routes(
            path="/forecast",
            methods=[apigwv2.HttpMethod.GET],
            integration=forecast_integration,
        )

        # POST /plan
        self.http_api.add_routes(
            path="/plan",
            methods=[apigwv2.HttpMethod.POST],
            integration=plan_integration,
        )

        # POST /simulate
        self.http_api.add_routes(
            path="/simulate",
            methods=[apigwv2.HttpMethod.POST],
            integration=simulate_integration,
        )

        # POST /validate
        self.http_api.add_routes(
            path="/validate",
            methods=[apigwv2.HttpMethod.POST],
            integration=validate_integration,
        )
