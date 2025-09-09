import * as cdk from 'aws-cdk-lib';
import * as lambda from 'aws-cdk-lib/aws-lambda';
import * as lambdaNodejs from 'aws-cdk-lib/aws-lambda-nodejs';
import * as iam from 'aws-cdk-lib/aws-iam';
import * as cognito from 'aws-cdk-lib/aws-cognito';
import * as dynamodb from 'aws-cdk-lib/aws-dynamodb';
import * as secretsmanager from 'aws-cdk-lib/aws-secretsmanager';
import * as logs from 'aws-cdk-lib/aws-logs';
import { Construct } from 'constructs';
import { Constants } from '../utils/constants';
import { TokenConfig } from '../utils/types';
import * as path from 'path';

export interface LambdaFunctionsProps {
  environment: string;
  userPool: cognito.UserPool;
  userPoolClient: cognito.UserPoolClient;
  tokenTable: dynamodb.Table;
  clientSecret: secretsmanager.Secret;
  tokenConfig: Partial<TokenConfig>;
}

export class LambdaFunctions extends Construct {
  public readonly issueLongTokenFn: lambda.Function;
  public readonly issueShortTokenFn: lambda.Function;
  public readonly revokeTokenFn: lambda.Function;
  public readonly jwtAuthorizerFn: lambda.Function;

  constructor(scope: Construct, id: string, props: LambdaFunctionsProps) {
    super(scope, id);

    // Common Lambda environment variables
    const commonEnv = {
      [Constants.LAMBDA_ENV.USER_POOL_ID]: props.userPool.userPoolId,
      [Constants.LAMBDA_ENV.USER_POOL_CLIENT_ID]: props.userPoolClient.userPoolClientId,
      [Constants.LAMBDA_ENV.TOKEN_TABLE_NAME]: props.tokenTable.tableName,
      [Constants.LAMBDA_ENV.CLIENT_SECRET_ARN]: props.clientSecret.secretArn,
      [Constants.LAMBDA_ENV.ENVIRONMENT]: props.environment,
      [Constants.LAMBDA_ENV.LONG_TOKEN_TTL_DAYS]: String(
        props.tokenConfig.long_token_ttl_days || Constants.TOKEN_EXPIRY.LONG_TOKEN_DEFAULT_DAYS
      ),
      [Constants.LAMBDA_ENV.SHORT_TOKEN_TTL_MINUTES]: String(
        props.tokenConfig.short_token_ttl_minutes || Constants.TOKEN_EXPIRY.SHORT_TOKEN_MINUTES
      ),
      [Constants.LAMBDA_ENV.MAX_LONG_TOKEN_TTL_DAYS]: String(
        props.tokenConfig.max_long_token_ttl_days || Constants.TOKEN_EXPIRY.LONG_TOKEN_MAX_DAYS
      ),
    };

    // Common Lambda props
    const commonProps = {
      runtime: lambda.Runtime.NODEJS_18_X,
      memorySize: Constants.LAMBDA.MEMORY_SIZE,
      timeout: cdk.Duration.seconds(Constants.LAMBDA.TIMEOUT_SECONDS),
      environment: commonEnv,
      tracing: lambda.Tracing.ACTIVE,
      logRetention: logs.RetentionDays.THREE_MONTHS,
      bundling: {
        minify: true,
        sourceMap: true,
        target: 'es2022',
        loader: {
          '.json': 'json',
        },
        externalModules: [
          '@aws-sdk/*', // AWS SDK v3 is included in Lambda runtime
        ],
      },
    };

    // Lambda execution role with necessary permissions
    const lambdaRole = new iam.Role(this, 'LambdaExecutionRole', {
      assumedBy: new iam.ServicePrincipal('lambda.amazonaws.com'),
      managedPolicies: [
        iam.ManagedPolicy.fromAwsManagedPolicyName('service-role/AWSLambdaBasicExecutionRole'),
        iam.ManagedPolicy.fromAwsManagedPolicyName('AWSXRayDaemonWriteAccess'),
      ],
    });

    // Add permissions for Cognito
    lambdaRole.addToPolicy(new iam.PolicyStatement({
      actions: [
        'cognito-idp:AdminCreateUser',
        'cognito-idp:AdminSetUserPassword',
        'cognito-idp:AdminUpdateUserAttributes',
        'cognito-idp:AdminGetUser',
        'cognito-idp:AdminDeleteUser',
        'cognito-idp:AdminInitiateAuth',
        'cognito-idp:AdminRespondToAuthChallenge',
      ],
      resources: [props.userPool.userPoolArn],
    }));

    // Create Lambda functions
    this.issueLongTokenFn = new lambdaNodejs.NodejsFunction(this, 'IssueLongToken', {
      functionName: `c2m-auth-issue-long-token-${props.environment}`,
      entry: path.join(__dirname, '../../lambda/auth/issue-long-token.ts'),
      handler: 'lambdaHandler',
      role: lambdaRole,
      ...commonProps,
      reservedConcurrentExecutions: Constants.LAMBDA.RESERVED_CONCURRENT,
    });

    this.issueShortTokenFn = new lambdaNodejs.NodejsFunction(this, 'IssueShortToken', {
      functionName: `c2m-auth-issue-short-token-${props.environment}`,
      entry: path.join(__dirname, '../../lambda/auth/issue-short-token.ts'),
      handler: 'lambdaHandler',
      role: lambdaRole,
      ...commonProps,
      reservedConcurrentExecutions: Constants.LAMBDA.RESERVED_CONCURRENT * 2, // Higher for token exchange
    });

    this.revokeTokenFn = new lambdaNodejs.NodejsFunction(this, 'RevokeToken', {
      functionName: `c2m-auth-revoke-token-${props.environment}`,
      entry: path.join(__dirname, '../../lambda/auth/revoke-token.ts'),
      handler: 'lambdaHandler',
      role: lambdaRole,
      ...commonProps,
    });

    this.jwtAuthorizerFn = new lambdaNodejs.NodejsFunction(this, 'JwtAuthorizer', {
      functionName: `c2m-auth-jwt-authorizer-${props.environment}`,
      entry: path.join(__dirname, '../../lambda/authorizers/jwt-authorizer.ts'),
      handler: 'handler',
      role: lambdaRole,
      ...commonProps,
      environment: {
        ...commonEnv,
        JWKS_URI: `https://cognito-idp.${cdk.Stack.of(this).region}.amazonaws.com/${props.userPool.userPoolId}/.well-known/jwks.json`,
      },
    });

    // Grant permissions to Lambda functions
    props.tokenTable.grantReadWriteData(this.issueLongTokenFn);
    props.tokenTable.grantReadWriteData(this.issueShortTokenFn);
    props.tokenTable.grantReadWriteData(this.revokeTokenFn);
    props.tokenTable.grantReadData(this.jwtAuthorizerFn);

    props.clientSecret.grantRead(this.issueLongTokenFn);
    props.clientSecret.grantRead(this.issueShortTokenFn);

    // Add CloudWatch Logs permissions
    const logsPolicy = new iam.PolicyStatement({
      actions: [
        'logs:CreateLogGroup',
        'logs:CreateLogStream',
        'logs:PutLogEvents',
      ],
      resources: ['*'],
    });

    lambdaRole.addToPolicy(logsPolicy);

    // Add CloudWatch Metrics permissions
    const metricsPolicy = new iam.PolicyStatement({
      actions: ['cloudwatch:PutMetricData'],
      resources: ['*'],
      conditions: {
        StringEquals: {
          'cloudwatch:namespace': Constants.METRICS.NAMESPACE,
        },
      },
    });

    lambdaRole.addToPolicy(metricsPolicy);

    // Create CloudWatch Log Groups explicitly
    this.createLogGroup('IssueLongTokenLogs', this.issueLongTokenFn);
    this.createLogGroup('IssueShortTokenLogs', this.issueShortTokenFn);
    this.createLogGroup('RevokeTokenLogs', this.revokeTokenFn);
    this.createLogGroup('JwtAuthorizerLogs', this.jwtAuthorizerFn);
  }

  private createLogGroup(id: string, lambdaFn: lambda.Function): logs.LogGroup {
    return new logs.LogGroup(this, id, {
      logGroupName: `/aws/lambda/${lambdaFn.functionName}`,
      retention: logs.RetentionDays.THREE_MONTHS,
      removalPolicy: cdk.RemovalPolicy.DESTROY,
    });
  }
}