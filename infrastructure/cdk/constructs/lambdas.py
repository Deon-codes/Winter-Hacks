"""Member 3 (Deon) — Lambda functions construct for AeroGuard v2 backend handlers."""

from __future__ import annotations

import aws_cdk as cdk
from aws_cdk import (
    Duration,
    aws_dynamodb as dynamodb,
    aws_lambda as lambda_,
    aws_logs as logs,
)
from constructs import Construct


class LambdasConstruct(Construct):
    """Backend Lambda handlers for AeroGuard v2 API and workflows.

    Functions
    ---------
    - put_room: POST /rooms, PUT /rooms/{id}
    - get_plan: GET /rooms/{id}/plan
    - feedback: POST /rooms/{id}/feedback
    - parse_room: POST /rooms/parse
    - refresh_outdoor: EventBridge Scheduler hourly trigger
    - notify: Step Functions notification delivery
    - forecast: GET /forecast (outdoor weather + PM2.5)
    - plan: POST /plan (scientific engine integration)
    - simulate: POST /simulate (scientific engine integration)
    - validate: POST /validate (scientific engine integration)

    All functions use:
    - Python 3.12 runtime
    - ARM64 architecture
    - 60 s timeout (cost-effective for dev, no long-running work)
    - 512 MB memory (Member 1's planner uses more, these are lightweight)
    - 7-day CloudWatch log retention
    """

    def __init__(
        self,
        scope: Construct,
        construct_id: str,
        rooms_table: dynamodb.Table,
        outdoor_table: dynamodb.Table,
        plans_table: dynamodb.Table,
        events_table: dynamodb.Table,
        planner_function: lambda_.IFunction,
        **kwargs,
    ) -> None:
        super().__init__(scope, construct_id, **kwargs)

        # Shared Lambda properties.
        common_props = {
            "runtime": lambda_.Runtime.PYTHON_3_12,
            "architecture": lambda_.Architecture.ARM_64,
            "timeout": Duration.seconds(60),
            "memory_size": 512,
            "log_retention": logs.RetentionDays.ONE_WEEK,
            "environment": {
                "ROOMS_TABLE_NAME": rooms_table.table_name,
                "OUTDOOR_TABLE_NAME": outdoor_table.table_name,
                "PLANS_TABLE_NAME": plans_table.table_name,
                "EVENTS_TABLE_NAME": events_table.table_name,
                "PLANNER_FUNCTION_NAME": planner_function.function_name,
            },
        }

        # --- put_room ---
        self.put_room_function = lambda_.Function(
            self,
            "PutRoomFunction",
            function_name="aeroguard-put-room",
            code=lambda_.Code.from_asset(".", exclude=["cdk.out", "node_modules", ".git", ".venv", "tests"]),
            handler="infrastructure.backend.handlers.put_room.handler",
            description="AeroGuard v2 — PUT /rooms (create/update room profile)",
            **common_props,
        )
        rooms_table.grant_read_write_data(self.put_room_function)

        # --- get_plan ---
        self.get_plan_function = lambda_.Function(
            self,
            "GetPlanFunction",
            function_name="aeroguard-get-plan",
            code=lambda_.Code.from_asset(".", exclude=["cdk.out", "node_modules", ".git", ".venv", "tests"]),
            handler="infrastructure.backend.handlers.get_plan.handler",
            description="AeroGuard v2 — GET /rooms/{id}/plan",
            **common_props,
        )
        rooms_table.grant_read_data(self.get_plan_function)
        plans_table.grant_read_data(self.get_plan_function)

        # --- feedback ---
        self.feedback_function = lambda_.Function(
            self,
            "FeedbackFunction",
            function_name="aeroguard-feedback",
            code=lambda_.Code.from_asset(".", exclude=["cdk.out", "node_modules", ".git", ".venv", "tests"]),
            handler="infrastructure.backend.handlers.feedback.handler",
            description="AeroGuard v2 — POST /rooms/{id}/feedback",
            **common_props,
        )
        rooms_table.grant_read_data(self.feedback_function)
        events_table.grant_write_data(self.feedback_function)

        # --- parse_room ---
        self.parse_room_function = lambda_.Function(
            self,
            "ParseRoomFunction",
            function_name="aeroguard-parse-room",
            code=lambda_.Code.from_asset(".", exclude=["cdk.out", "node_modules", ".git", ".venv", "tests"]),
            handler="infrastructure.backend.handlers.parse_room.handler",
            description="AeroGuard v2 — POST /rooms/parse (deterministic keyword extraction)",
            **common_props,
        )
        # parse_room does not access DynamoDB — it's a pure function.

        # --- refresh_outdoor ---
        self.refresh_outdoor_function = lambda_.Function(
            self,
            "RefreshOutdoorFunction",
            function_name="aeroguard-refresh-outdoor",
            code=lambda_.Code.from_asset(".", exclude=["cdk.out", "node_modules", ".git", ".venv", "tests"]),
            handler="infrastructure.backend.handlers.refresh_outdoor.handler",
            description="AeroGuard v2 — EventBridge Scheduler hourly outdoor refresh",
            **common_props,
        )
        rooms_table.grant_read_data(self.refresh_outdoor_function)
        outdoor_table.grant_read_write_data(self.refresh_outdoor_function)

        # --- notify ---
        self.notify_function = lambda_.Function(
            self,
            "NotifyFunction",
            function_name="aeroguard-notify",
            code=lambda_.Code.from_asset(".", exclude=["cdk.out", "node_modules", ".git", ".venv", "tests"]),
            handler="infrastructure.backend.handlers.notify.handler",
            description="AeroGuard v2 — Step Functions notification delivery",
            **common_props,
        )
        rooms_table.grant_read_data(self.notify_function)
        events_table.grant_write_data(self.notify_function)

        # --- forecast ---
        self.forecast_function = lambda_.Function(
            self,
            "ForecastFunction",
            function_name="aeroguard-forecast",
            code=lambda_.Code.from_asset(".", exclude=["cdk.out", "node_modules", ".git", ".venv", "tests"]),
            handler="infrastructure.backend.handlers.forecast.handler",
            description="AeroGuard v2 — GET /forecast (Open-Meteo outdoor data)",
            **common_props,
        )
        # forecast does not access DynamoDB — it fetches from Open-Meteo API

        # --- plan ---
        self.plan_function = lambda_.Function(
            self,
            "PlanFunction",
            function_name="aeroguard-plan",
            code=lambda_.Code.from_asset(".", exclude=["cdk.out", "node_modules", ".git", ".venv", "tests"]),
            handler="infrastructure.backend.handlers.plan.handler",
            description="AeroGuard v2 — POST /plan (scientific engine integration)",
            **common_props,
        )
        # plan calls the scientific engine directly — no DynamoDB access

        # --- simulate ---
        self.simulate_function = lambda_.Function(
            self,
            "SimulateFunction",
            function_name="aeroguard-simulate",
            code=lambda_.Code.from_asset(".", exclude=["cdk.out", "node_modules", ".git", ".venv", "tests"]),
            handler="infrastructure.backend.handlers.simulate.handler",
            description="AeroGuard v2 — POST /simulate (scientific engine integration)",
            **common_props,
        )
        # simulate calls the scientific engine directly — no DynamoDB access

        # --- validate ---
        self.validate_function = lambda_.Function(
            self,
            "ValidateFunction",
            function_name="aeroguard-validate",
            code=lambda_.Code.from_asset(".", exclude=["cdk.out", "node_modules", ".git", ".venv", "tests"]),
            handler="infrastructure.backend.handlers.validate.handler",
            description="AeroGuard v2 — POST /validate (scientific engine integration)",
            **common_props,
        )
        # validate calls the scientific engine directly — no DynamoDB access
