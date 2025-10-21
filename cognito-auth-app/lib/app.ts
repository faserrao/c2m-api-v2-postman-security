#!/usr/bin/env node
import 'source-map-support/register';
import * as cdk from 'aws-cdk-lib';
import { UnifiedAuthStack } from './unified-auth-stack';

const app = new cdk.App();

// Get environment from context
const environment = app.node.tryGetContext('environment') || 'dev';

// Stack configuration
const stackProps = {
  env: {
    account: process.env.AWS_ACCOUNT_ID || process.env.CDK_DEFAULT_ACCOUNT,
    region: process.env.AWS_REGION || process.env.CDK_DEFAULT_REGION || 'us-east-1',
  },
  description: 'C2M API Unified Authentication (Single User Pool)',
  tags: {
    Environment: environment,
    Project: 'C2M-API',
    Component: 'UnifiedAuth',
    ManagedBy: 'CDK',
    Architecture: 'SingleUserPool'
  }
};

// Create the unified auth stack
new UnifiedAuthStack(app, `C2MUnifiedAuthStack-${environment}`, {
  ...stackProps,
  environment
});

app.synth();