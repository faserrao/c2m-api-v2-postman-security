import * as cdk from 'aws-cdk-lib';
import * as cognito from 'aws-cdk-lib/aws-cognito';
import * as lambda from 'aws-cdk-lib/aws-lambda';
import { Construct } from 'constructs';
import { TokenConfig } from '../utils/types';
import { Constants } from '../utils/constants';

export interface CognitoUserPoolProps {
  environment: string;
  tokenConfig: Partial<TokenConfig>;
}

export class CognitoUserPool extends Construct {
  public readonly userPool: cognito.UserPool;
  public readonly userPoolClient: cognito.UserPoolClient;

  constructor(scope: Construct, id: string, props: CognitoUserPoolProps) {
    super(scope, id);

    // Create User Pool
    this.userPool = new cognito.UserPool(this, 'UserPool', {
      userPoolName: `c2m-api-users-${props.environment}`,
      selfSignUpEnabled: false,
      signInAliases: {
        username: true,
        email: false,
      },
      standardAttributes: {
        email: {
          required: false,
          mutable: true,
        },
      },
      customAttributes: {
        clientId: new cognito.StringAttribute({
          minLen: 1,
          maxLen: 256,
        }),
        longTokenId: new cognito.StringAttribute({
          minLen: 1,
          maxLen: 256,
        }),
        tokenType: new cognito.StringAttribute({
          minLen: 1,
          maxLen: 50,
        }),
        maxTokenTtl: new cognito.NumberAttribute({
          min: 0,
          max: 7776000, // 90 days in seconds
        }),
      },
      passwordPolicy: {
        minLength: 12,
        requireLowercase: true,
        requireUppercase: true,
        requireDigits: true,
        requireSymbols: true,
        tempPasswordValidity: cdk.Duration.days(1),
      },
      accountRecovery: cognito.AccountRecovery.NONE,
      removalPolicy: props.environment === 'prod'
        ? cdk.RemovalPolicy.RETAIN
        : cdk.RemovalPolicy.DESTROY,
      deletionProtection: props.environment === 'prod',
    });

    // Add custom attributes for our two-tier token system
    // TODO: Fix CfnUserPoolUserAttributeUpdateSettings
    // new cognito.CfnUserPoolUserAttributeUpdateSettings(this, 'AttributeUpdateSettings', {
    //   userPoolId: this.userPool.userPoolId,
    //   attributesRequireVerificationBeforeUpdate: [],
    // });

    // Create resource server for OAuth2 scopes BEFORE creating the client
    const resourceServer = new cognito.UserPoolResourceServer(this, 'ResourceServer', {
      userPool: this.userPool,
      identifier: 'c2m-api',
      userPoolResourceServerName: 'C2M API Resource Server',
      scopes: [
        {
          scopeName: 'jobs:submit',
          scopeDescription: 'Submit print/mail jobs',
        },
        {
          scopeName: 'templates:read',
          scopeDescription: 'Read job templates',
        },
        {
          scopeName: 'tokens:write',
          scopeDescription: 'Issue new tokens',
        },
        {
          scopeName: 'tokens:revoke',
          scopeDescription: 'Revoke existing tokens',
        },
      ],
    });

    // Create App Client for programmatic access
    this.userPoolClient = new cognito.UserPoolClient(this, 'UserPoolClient', {
      userPool: this.userPool,
      userPoolClientName: `c2m-api-client-${props.environment}`,
      generateSecret: false,
      authFlows: {
        adminUserPassword: true,
        custom: true,
      },
      accessTokenValidity: cdk.Duration.minutes(
        props.tokenConfig.short_token_ttl_minutes || Constants.TOKEN_EXPIRY.SHORT_TOKEN_MINUTES
      ),
      idTokenValidity: cdk.Duration.minutes(
        props.tokenConfig.short_token_ttl_minutes || Constants.TOKEN_EXPIRY.SHORT_TOKEN_MINUTES
      ),
      refreshTokenValidity: cdk.Duration.days(
        props.tokenConfig.long_token_ttl_days || Constants.TOKEN_EXPIRY.LONG_TOKEN_DEFAULT_DAYS
      ),
      enableTokenRevocation: true,
      preventUserExistenceErrors: true,
    });
    
    // Ensure client is created after resource server
    this.userPoolClient.node.addDependency(resourceServer);


    // Add CloudWatch Logs for user pool
    const logGroup = new cdk.aws_logs.LogGroup(this, 'UserPoolLogGroup', {
      logGroupName: `/aws/cognito/${this.userPool.userPoolId}`,
      retention: cdk.aws_logs.RetentionDays.THREE_MONTHS,
      removalPolicy: props.environment === 'prod'
        ? cdk.RemovalPolicy.RETAIN
        : cdk.RemovalPolicy.DESTROY,
    });

    // Enable advanced security features
    const cfnUserPool = this.userPool.node.defaultChild as cognito.CfnUserPool;
    cfnUserPool.userPoolAddOns = {
      advancedSecurityMode: 'ENFORCED',
    };

    // Set up risk configuration
    new cognito.CfnUserPoolRiskConfigurationAttachment(this, 'RiskConfiguration', {
      userPoolId: this.userPool.userPoolId,
      clientId: 'ALL',
      accountTakeoverRiskConfiguration: {
        actions: {
          lowAction: {
            eventAction: 'BLOCK',
            notify: false,
          },
          mediumAction: {
            eventAction: 'MFA_IF_CONFIGURED',
            notify: true,
          },
          highAction: {
            eventAction: 'BLOCK',
            notify: true,
          },
        },
      },
      compromisedCredentialsRiskConfiguration: {
        actions: {
          eventAction: 'BLOCK',
        },
      },
      // riskExceptionConfiguration: {
      //   blockedIPRangeList: [],
      //   skippedIPRangeList: [],
      // },
    });

    // Output the User Pool details
    new cdk.CfnOutput(this, 'UserPoolIdOutput', {
      value: this.userPool.userPoolId,
      exportName: `${cdk.Stack.of(this).stackName}-UserPoolId`,
    });

    new cdk.CfnOutput(this, 'UserPoolArnOutput', {
      value: this.userPool.userPoolArn,
      exportName: `${cdk.Stack.of(this).stackName}-UserPoolArn`,
    });
  }
}