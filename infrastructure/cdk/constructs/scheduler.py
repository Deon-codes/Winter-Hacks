"""Member 3 (Deon) — EventBridge Scheduler construct for AeroGuard v2.

Schedules
---------
1. Hourly outdoor refresh (top of every hour, invokes refresh_outdoor Lambda)
2. Per-room plan generation schedules (created dynamically via API, not in CDK)

For the hackathon, only the outdoor refresh schedule is created by CDK.
Per-room schedules are created by the backend when a room is registered,
using the EventBridge Scheduler API directly (not covered by this construct).
"""

from __future__ import annotations

import aws_cdk as cdk
from aws_cdk import (
    aws_events as events,
    aws_events_targets as targets,
    aws_iam as iam,
    aws_lambda as lambda_,
    aws_stepfunctions as sfn,
)
from constructs import Construct


class SchedulerConstruct(Construct):
    """EventBridge Scheduler for hourly outdoor refresh.

    Per-room schedules are created dynamically by the backend API (not in CDK).
    """

    def __init__(
        self,
        scope: Construct,
        construct_id: str,
        refresh_outdoor_function: lambda_.IFunction,
        step_functions_state_machine: sfn.IStateMachine,
        **kwargs,
    ) -> None:
        super().__init__(scope, construct_id, **kwargs)

        # --- Hourly outdoor refresh rule ---
        # Runs at the top of every hour (e.g. 00:00, 01:00, 02:00, ...).
        outdoor_refresh_rule = events.Rule(
            self,
            "OutdoorRefreshRule",
            rule_name="aeroguard-outdoor-refresh-hourly",
            description="AeroGuard v2 — hourly outdoor data refresh",
            schedule=events.Schedule.cron(minute="0"),
        )
        outdoor_refresh_rule.add_target(
            targets.LambdaFunction(refresh_outdoor_function)
        )

        # --- IAM role for EventBridge Scheduler to invoke Step Functions ---
        # This role is used by per-room schedules created dynamically via API.
        # The backend will reference this role ARN when creating schedules.
        self.scheduler_execution_role = iam.Role(
            self,
            "SchedulerExecutionRole",
            role_name="aeroguard-scheduler-execution",
            assumed_by=iam.ServicePrincipal("scheduler.amazonaws.com"),
            description="AeroGuard v2 — EventBridge Scheduler execution role for per-room plan generation",
        )

        # Grant the scheduler role permission to start Step Functions executions.
        step_functions_state_machine.grant_start_execution(self.scheduler_execution_role)

        # Export the role ARN so the backend can reference it when creating schedules.
        cdk.CfnOutput(
            scope,
            "SchedulerExecutionRoleArn",
            value=self.scheduler_execution_role.role_arn,
            description="IAM role ARN for EventBridge Scheduler to invoke Step Functions",
            export_name="aeroguard-v2-dev-scheduler-role-arn",
        )
