#!/usr/bin/env python3
"""Member 3 (Deon) — AWS CDK application entry point for AeroGuard v2.

This app creates a single stack (`aeroguard-v2-dev`) in ap-south-1.
"""

import aws_cdk as cdk

from infrastructure.cdk.aeroguard_stack import AeroGuardStack

app = cdk.App()

AeroGuardStack(
    app,
    "aeroguard-v2-dev",
    env=cdk.Environment(
        account="709476087672",
        region="ap-south-1",
    ),
    stack_name="aeroguard-v2-dev",
    description="AeroGuard v2 — Member 3 (Deon) infrastructure for Winter Hacks 2026",
)

app.synth()
