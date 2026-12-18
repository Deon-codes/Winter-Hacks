"""Member 3 (Deon) — DynamoDB tables construct for AeroGuard v2."""

from __future__ import annotations

import aws_cdk as cdk
from aws_cdk import aws_dynamodb as dynamodb
from constructs import Construct


class DatabaseConstruct(Construct):
    """Four DynamoDB tables for AeroGuard v2: Rooms, Outdoor, Plans, Events.

    All tables use:
    - On-demand billing (no provisioned capacity)
    - Point-in-time recovery: DISABLED (cost saving for dev)
    - Encryption: AWS_MANAGED (no KMS CMK cost)
    - Removal policy: DESTROY (dev environment)
    """

    def __init__(self, scope: Construct, construct_id: str, **kwargs) -> None:
        super().__init__(scope, construct_id, **kwargs)

        # --- Rooms table ---
        self.rooms_table = dynamodb.Table(
            self,
            "RoomsTable",
            table_name="aeroguard-rooms",
            partition_key=dynamodb.Attribute(
                name="PK",
                type=dynamodb.AttributeType.STRING,
            ),
            sort_key=dynamodb.Attribute(
                name="SK",
                type=dynamodb.AttributeType.STRING,
            ),
            billing_mode=dynamodb.BillingMode.PAY_PER_REQUEST,
            point_in_time_recovery=False,
            encryption=dynamodb.TableEncryption.AWS_MANAGED,
            removal_policy=cdk.RemovalPolicy.DESTROY,
        )

        # --- Outdoor table ---
        # TTL on 'expires_at' attribute (25 h after fetch).
        self.outdoor_table = dynamodb.Table(
            self,
            "OutdoorTable",
            table_name="aeroguard-outdoor",
            partition_key=dynamodb.Attribute(
                name="PK",
                type=dynamodb.AttributeType.STRING,
            ),
            sort_key=dynamodb.Attribute(
                name="SK",
                type=dynamodb.AttributeType.STRING,
            ),
            billing_mode=dynamodb.BillingMode.PAY_PER_REQUEST,
            point_in_time_recovery=False,
            encryption=dynamodb.TableEncryption.AWS_MANAGED,
            removal_policy=cdk.RemovalPolicy.DESTROY,
            time_to_live_attribute="expires_at",
        )

        # --- Plans table ---
        self.plans_table = dynamodb.Table(
            self,
            "PlansTable",
            table_name="aeroguard-plans",
            partition_key=dynamodb.Attribute(
                name="PK",
                type=dynamodb.AttributeType.STRING,
            ),
            sort_key=dynamodb.Attribute(
                name="SK",
                type=dynamodb.AttributeType.STRING,
            ),
            billing_mode=dynamodb.BillingMode.PAY_PER_REQUEST,
            point_in_time_recovery=False,
            encryption=dynamodb.TableEncryption.AWS_MANAGED,
            removal_policy=cdk.RemovalPolicy.DESTROY,
        )

        # --- Events table ---
        self.events_table = dynamodb.Table(
            self,
            "EventsTable",
            table_name="aeroguard-events",
            partition_key=dynamodb.Attribute(
                name="PK",
                type=dynamodb.AttributeType.STRING,
            ),
            sort_key=dynamodb.Attribute(
                name="SK",
                type=dynamodb.AttributeType.STRING,
            ),
            billing_mode=dynamodb.BillingMode.PAY_PER_REQUEST,
            point_in_time_recovery=False,
            encryption=dynamodb.TableEncryption.AWS_MANAGED,
            removal_policy=cdk.RemovalPolicy.DESTROY,
        )
