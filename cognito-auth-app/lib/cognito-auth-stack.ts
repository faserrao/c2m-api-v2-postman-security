import * as cdk from 'aws-cdk-lib';
import * as cognito from 'aws-cdk-lib/aws-cognito';
import * as apigateway from 'aws-cdk-lib/aws-apigateway';
import * as lambda from 'aws-cdk-lib/aws-lambda';
import * as dynamodb from 'aws-cdk-lib/aws-dynamodb';
import * as secretsmanager from 'aws-cdk-lib/aws-secretsmanager';
import * as iam from 'aws-cdk-lib/aws-iam';
import * as logs from 'aws-cdk-lib/aws-logs';
import * as cloudwatch from 'aws-cdk-lib/aws-cloudwatch';
import * as waf from 'aws-cdk-lib/aws-wafv2';
import { Construct } from 'constructs';
import { AuthApi } from './constructs/auth-api';
import { CognitoUserPool } from './constructs/cognito-pool';
import { LambdaFunctions } from './constructs/lambda-functions';

export interface CognitoAuthStackProps extends cdk.StackProps {
  environment: string;
}

export class CognitoAuthStack extends cdk.Stack {
  public readonly userPool: cognito.UserPool;
  public readonly api: apigateway.RestApi;
  public readonly tokenTable: dynamodb.Table;

  constructor(scope: Construct, id: string, props: CognitoAuthStackProps) {
    super(scope, id, props);

    // Get configuration from context
    const config = this.node.tryGetContext('token_config') || {};
    const enableWaf = this.node.tryGetContext('enable_waf') || false;
    const enableMonitoring = this.node.tryGetContext('enable_monitoring') || false;

    // Create Secrets for client credentials
    const clientSecret = new secretsmanager.Secret(this, 'ClientSecrets', {
      secretName: `c2m-api/${props.environment}/client-secrets`,
      description: 'Client credentials for C2M API authentication',
      generateSecretString: {
        secretStringTemplate: JSON.stringify({
          clientId: 'c2m-api-client',
        }),
        generateStringKey: 'clientSecret',
        excludeCharacters: ' %+~`#$&*()|[]{}:;<>?!\'/@"\\',
        passwordLength: 32,
      },
    });

    // Create DynamoDB table for token tracking
    this.tokenTable = new dynamodb.Table(this, 'TokenStore', {
      tableName: `c2m-token-store-${props.environment}`,
      partitionKey: {
        name: 'tokenId',
        type: dynamodb.AttributeType.STRING,
      },
      sortKey: {
        name: 'tokenType',
        type: dynamodb.AttributeType.STRING,
      },
      billingMode: dynamodb.BillingMode.PAY_PER_REQUEST,
      encryption: dynamodb.TableEncryption.AWS_MANAGED,
      pointInTimeRecovery: true,
      removalPolicy: props.environment === 'prod' 
        ? cdk.RemovalPolicy.RETAIN 
        : cdk.RemovalPolicy.DESTROY,
      timeToLiveAttribute: 'ttl',
    });

    // Add GSI for userId lookups
    this.tokenTable.addGlobalSecondaryIndex({
      indexName: 'userId-index',
      partitionKey: {
        name: 'userId',
        type: dynamodb.AttributeType.STRING,
      },
      sortKey: {
        name: 'createdAt',
        type: dynamodb.AttributeType.NUMBER,
      },
      projectionType: dynamodb.ProjectionType.ALL,
    });

    // Create Cognito User Pool
    const cognitoConstruct = new CognitoUserPool(this, 'CognitoPool', {
      environment: props.environment,
      tokenConfig: config,
    });
    this.userPool = cognitoConstruct.userPool;

    // Create Lambda functions
    const lambdaConstruct = new LambdaFunctions(this, 'AuthLambdas', {
      environment: props.environment,
      userPool: this.userPool,
      userPoolClient: cognitoConstruct.userPoolClient,
      tokenTable: this.tokenTable,
      clientSecret: clientSecret,
      tokenConfig: config,
    });

    // Create API Gateway with endpoints
    const authApi = new AuthApi(this, 'AuthApi', {
      environment: props.environment,
      lambdaFunctions: lambdaConstruct,
      userPool: this.userPool,
      enableWaf: enableWaf,
    });
    this.api = authApi.api;

    // Create CloudWatch Dashboard if monitoring enabled
    if (enableMonitoring) {
      this.createMonitoringDashboard(lambdaConstruct, authApi);
    }

    // Create alarms
    this.createAlarms(lambdaConstruct);

    // Output important values
    new cdk.CfnOutput(this, 'ApiEndpoint', {
      value: this.api.url,
      description: 'API Gateway endpoint URL',
    });

    new cdk.CfnOutput(this, 'UserPoolId', {
      value: this.userPool.userPoolId,
      description: 'Cognito User Pool ID',
    });

    new cdk.CfnOutput(this, 'UserPoolClientId', {
      value: cognitoConstruct.userPoolClient.userPoolClientId,
      description: 'Cognito User Pool Client ID',
    });

    new cdk.CfnOutput(this, 'TokenTableName', {
      value: this.tokenTable.tableName,
      description: 'DynamoDB token store table name',
    });

    new cdk.CfnOutput(this, 'ClientSecretArn', {
      value: clientSecret.secretArn,
      description: 'ARN of the client secrets in Secrets Manager',
    });
  }

  private createMonitoringDashboard(
    lambdaConstruct: LambdaFunctions,
    authApi: AuthApi
  ): void {
    const dashboard = new cloudwatch.Dashboard(this, 'AuthDashboard', {
      dashboardName: `c2m-auth-${this.stackName}`,
    });

    // Lambda metrics
    dashboard.addWidgets(
      new cloudwatch.GraphWidget({
        title: 'Lambda Invocations',
        left: [
          lambdaConstruct.issueLongTokenFn.metricInvocations(),
          lambdaConstruct.issueShortTokenFn.metricInvocations(),
          lambdaConstruct.revokeTokenFn.metricInvocations(),
        ],
        width: 12,
      }),
      new cloudwatch.GraphWidget({
        title: 'Lambda Errors',
        left: [
          lambdaConstruct.issueLongTokenFn.metricErrors(),
          lambdaConstruct.issueShortTokenFn.metricErrors(),
          lambdaConstruct.revokeTokenFn.metricErrors(),
        ],
        width: 12,
      })
    );

    // API Gateway metrics
    dashboard.addWidgets(
      new cloudwatch.GraphWidget({
        title: 'API Requests',
        left: [authApi.api.metricCount()],
        right: [authApi.api.metricClientError(), authApi.api.metricServerError()],
        width: 12,
      }),
      new cloudwatch.GraphWidget({
        title: 'API Latency',
        left: [
          authApi.api.metricLatency({
            statistic: 'Average',
          }),
          authApi.api.metricLatency({
            statistic: 'p99',
          }),
        ],
        width: 12,
      })
    );

    // DynamoDB metrics
    dashboard.addWidgets(
      new cloudwatch.GraphWidget({
        title: 'DynamoDB Operations',
        left: [
          this.tokenTable.metricUserErrors(),
          this.tokenTable.metricSystemErrorsForOperations({
            operations: [dynamodb.Operation.PUT_ITEM, dynamodb.Operation.GET_ITEM],
          }),
        ],
        width: 12,
      }),
      new cloudwatch.GraphWidget({
        title: 'DynamoDB Consumed Capacity',
        left: [
          this.tokenTable.metricConsumedReadCapacityUnits(),
          this.tokenTable.metricConsumedWriteCapacityUnits(),
        ],
        width: 12,
      })
    );
  }

  private createAlarms(lambdaConstruct: LambdaFunctions): void {
    // Lambda error alarm
    new cloudwatch.Alarm(this, 'LambdaErrorAlarm', {
      metric: new cloudwatch.MathExpression({
        expression: 'm1 + m2 + m3',
        usingMetrics: {
          m1: lambdaConstruct.issueLongTokenFn.metricErrors(),
          m2: lambdaConstruct.issueShortTokenFn.metricErrors(),
          m3: lambdaConstruct.revokeTokenFn.metricErrors(),
        },
      }),
      threshold: 10,
      evaluationPeriods: 2,
      treatMissingData: cloudwatch.TreatMissingData.NOT_BREACHING,
      alarmDescription: 'Lambda function errors exceeded threshold',
    });

    // Failed authentication spike alarm
    new cloudwatch.Alarm(this, 'FailedAuthAlarm', {
      metric: new cloudwatch.Metric({
        namespace: 'C2M/Auth',
        metricName: 'FailedAuthentications',
        dimensionsMap: {
          Environment: this.stackName,
        },
      }),
      threshold: 50,
      evaluationPeriods: 1,
      treatMissingData: cloudwatch.TreatMissingData.NOT_BREACHING,
      alarmDescription: 'Failed authentication attempts spike detected',
    });

    // DynamoDB throttle alarm
    new cloudwatch.Alarm(this, 'DynamoThrottleAlarm', {
      metric: this.tokenTable.metricUserErrors({
        statistic: 'Sum',
      }),
      threshold: 5,
      evaluationPeriods: 2,
      treatMissingData: cloudwatch.TreatMissingData.NOT_BREACHING,
      alarmDescription: 'DynamoDB throttling detected',
    });
  }
}