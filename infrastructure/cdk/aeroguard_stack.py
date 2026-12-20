"""Member 3 (Deon) — Main CDK stack for AeroGuard v2.

Constructs
----------
- DynamoDB tables (Rooms, Outdoor, Plans, Events)
- API Gateway HTTP API (REST-style paths, JWT authorizer later)
- Lambda handlers (put_room, get_plan, feedback, parse_room, refresh_outdoor, notify)
- Planner Lambda (container image, calls Member 1's lambda_handler)
- Step Functions state machine (planner → notify workflow)
- EventBridge Scheduler (hourly outdoor refresh, per-room schedules)
- CloudWatch Logs (7-day retention)

Cost safety
-----------
- DynamoDB: on-demand, no PITR, no KMS, no backups
- Lambda: ARM64, 20-room cap, no reserved concurrency, 60 s timeouts
- API Gateway: no custom domain, no WAF
- Step Functions: Express workflows for lower cost per execution
- EventBridge Scheduler: pay-per-invoke only
- Logs: 7-day retention, no cross-account, no KMS
"""

from __future__ import annotations

from pathlib import Path

import aws_cdk as cdk
from aws_cdk import (
    Stack,
    Tags,
)
from constructs import Construct

from infrastructure.cdk.constructs.api import ApiConstruct
from infrastructure.cdk.constructs.database import DatabaseConstruct
from infrastructure.cdk.constructs.lambdas import LambdasConstruct
from infrastructure.cdk.constructs.planner import PlannerConstruct
from infrastructure.cdk.constructs.scheduler import SchedulerConstruct
from infrastructure.cdk.constructs.step_functions import StepFunctionsConstruct


class AeroGuardStack(Stack):
    """Single stack for the AeroGuard v2 development environment.

    Parameters
    ----------
    scope : Construct
        CDK app or parent construct.
    construct_id : str
        Logical ID for this stack.
    **kwargs
        Additional stack properties (env, stack_name, etc.).
    """

    def __init__(self, scope: Construct, construct_id: str, **kwargs) -> None:
        super().__init__(scope, construct_id, **kwargs)

        # --- Tags ---
        Tags.of(self).add("project", "aeroguard-v2")
        Tags.of(self).add("env", "dev")
        Tags.of(self).add("member", "3")

        # --- DynamoDB Tables ---
        self.database = DatabaseConstruct(self, "Database")

        # --- Planner Lambda (container image, calls Member 1's code) ---
        self.planner = PlannerConstruct(
            self,
            "Planner",
            plans_table=self.database.plans_table,
        )

        # --- Backend Lambdas (put_room, get_plan, feedback, parse_room, refresh_outdoor, notify) ---
        self.lambdas = LambdasConstruct(
            self,
            "Lambdas",
            rooms_table=self.database.rooms_table,
            outdoor_table=self.database.outdoor_table,
            plans_table=self.database.plans_table,
            events_table=self.database.events_table,
            planner_function=self.planner.function,
        )

        # --- Step Functions (planner → notify workflow) ---
        self.step_functions = StepFunctionsConstruct(
            self,
            "StepFunctions",
            planner_function=self.planner.function,
            notify_function=self.lambdas.notify_function,
        )

        # --- API Gateway HTTP API ---
        self.api = ApiConstruct(
            self,
            "Api",
            put_room_function=self.lambdas.put_room_function,
            get_plan_function=self.lambdas.get_plan_function,
            feedback_function=self.lambdas.feedback_function,
            parse_room_function=self.lambdas.parse_room_function,
            forecast_function=self.lambdas.forecast_function,
            plan_function=self.lambdas.plan_function,
            simulate_function=self.lambdas.simulate_function,
            validate_function=self.lambdas.validate_function,
        )

        # --- EventBridge Scheduler (hourly outdoor refresh, per-room schedules) ---
        self.scheduler = SchedulerConstruct(
            self,
            "Scheduler",
            refresh_outdoor_function=self.lambdas.refresh_outdoor_function,
            step_functions_state_machine=self.step_functions.state_machine,
        )

        # --- Outputs ---
        cdk.CfnOutput(
            self,
            "ApiUrl",
            value=self.api.http_api.url or "",
            description="AeroGuard v2 API base URL",
        )
        cdk.CfnOutput(
            self,
            "RoomsTableName",
            value=self.database.rooms_table.table_name,
            description="DynamoDB Rooms table name",
        )
        cdk.CfnOutput(
            self,
            "OutdoorTableName",
            value=self.database.outdoor_table.table_name,
            description="DynamoDB Outdoor table name",
        )
        cdk.CfnOutput(
            self,
            "PlansTableName",
            value=self.database.plans_table.table_name,
            description="DynamoDB Plans table name",
        )
        cdk.CfnOutput(
            self,
            "EventsTableName",
            value=self.database.events_table.table_name,
            description="DynamoDB Events table name",
        )
        cdk.CfnOutput(
            self,
            "PlannerFunctionName",
            value=self.planner.function.function_name,
            description="Planner Lambda function name",
        )
        cdk.CfnOutput(
            self,
            "StateMachineArn",
            value=self.step_functions.state_machine.state_machine_arn,
            description="Step Functions state machine ARN",
        )
