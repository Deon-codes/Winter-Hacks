"""Member 3 (Deon) — Step Functions construct for AeroGuard v2.

Workflow: Plan Generation → Notification
-----------------------------------------
1. Invoke planner Lambda (Member 1's code)
2. If plan generated successfully, invoke notify Lambda
3. Record success/failure in CloudWatch Logs

This uses Express Workflows (lower cost per execution, 5 min max duration).
"""

from __future__ import annotations

import aws_cdk as cdk
from aws_cdk import (
    aws_iam as iam,
    aws_lambda as lambda_,
    aws_logs as logs,
    aws_stepfunctions as sfn,
    aws_stepfunctions_tasks as tasks,
)
from constructs import Construct


class StepFunctionsConstruct(Construct):
    """Step Functions state machine for planner → notify workflow."""

    def __init__(
        self,
        scope: Construct,
        construct_id: str,
        planner_function: lambda_.IFunction,
        notify_function: lambda_.IFunction,
        **kwargs,
    ) -> None:
        super().__init__(scope, construct_id, **kwargs)

        # --- Step 1: Invoke planner ---
        planner_task = tasks.LambdaInvoke(
            self,
            "InvokePlanner",
            lambda_function=planner_function,
            payload=sfn.TaskInput.from_object({
                "room_id": sfn.JsonPath.string_at("$.room_id"),
                "owner_id": sfn.JsonPath.string_at("$.owner_id"),
                "reference_time": sfn.JsonPath.string_at("$.reference_time"),
            }),
            result_path="$.plannerResult",
            retry_on_service_exceptions=False,
        )

        # --- Step 2: Invoke notify (if planner succeeded) ---
        notify_task = tasks.LambdaInvoke(
            self,
            "InvokeNotify",
            lambda_function=notify_function,
            payload=sfn.TaskInput.from_object({
                "room_id": sfn.JsonPath.string_at("$.room_id"),
                "owner_id": sfn.JsonPath.string_at("$.owner_id"),
                "plan": sfn.JsonPath.string_at("$.plannerResult.Payload.plan"),
                "generated_at": sfn.JsonPath.string_at("$.plannerResult.Payload.generated_at"),
            }),
            result_path="$.notifyResult",
        )

        # --- Failure state ---
        fail_state = sfn.Fail(
            self,
            "PlanGenerationFailed",
            cause="Planner invocation failed",
            error="PlannerError",
        )

        # --- Success state ---
        success_state = sfn.Succeed(
            self,
            "WorkflowComplete",
        )

        # --- Chain ---
        # If planner succeeds, invoke notify. If notify succeeds, end. Otherwise fail.
        definition = (
            planner_task
            .add_catch(fail_state, errors=["States.ALL"], result_path="$.error")
            .next(notify_task)
            .next(success_state)
        )

        # --- CloudWatch log group ---
        log_group = logs.LogGroup(
            self,
            "StateMachineLogGroup",
            log_group_name="/aws/vendedlogs/states/aeroguard-planner-notify",
            retention=logs.RetentionDays.ONE_WEEK,
            removal_policy=cdk.RemovalPolicy.DESTROY,
        )

        # --- State machine ---
        self.state_machine = sfn.StateMachine(
            self,
            "PlannerNotifyStateMachine",
            state_machine_name="aeroguard-planner-notify",
            definition_body=sfn.DefinitionBody.from_chainable(definition),
            state_machine_type=sfn.StateMachineType.EXPRESS,
            logs=sfn.LogOptions(
                destination=log_group,
                level=sfn.LogLevel.ALL,
            ),
            tracing_enabled=False,  # X-Ray tracing disabled for cost saving
        )
