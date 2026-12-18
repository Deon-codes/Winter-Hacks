#!/usr/bin/env node
/**
 * Member 3 (Deon) — AWS CDK application entry point for AeroGuard v2.
 *
 * This app creates a single stack (`aeroguard-v2-dev`) in ap-south-1.
 */

import 'source-map-support/register';
import * as cdk from 'aws-cdk-lib';
import { AeroGuardStack } from '../lib/aeroguard-stack';

const app = new cdk.App();

new AeroGuardStack(app, 'aeroguard-v2-dev', {
  env: {
    account: '709476087672',
    region: 'ap-south-1',
  },
  stackName: 'aeroguard-v2-dev',
  description: 'AeroGuard v2 — Member 3 (Deon) infrastructure for Winter Hacks 2026',
  tags: {
    project: 'aeroguard-v2',
    env: 'dev',
    member: '3',
  },
});

app.synth();
