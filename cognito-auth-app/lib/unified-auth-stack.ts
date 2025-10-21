import * as cdk from 'aws-cdk-lib';
import * as cognito from 'aws-cdk-lib/aws-cognito';
import * as apigateway from 'aws-cdk-lib/aws-apigateway';
import * as lambda from 'aws-cdk-lib/aws-lambda';
import * as iam from 'aws-cdk-lib/aws-iam';
import * as logs from 'aws-cdk-lib/aws-logs';
import { Construct } from 'constructs';

export interface UnifiedAuthStackProps extends cdk.StackProps {
  environment: string;
}

export class UnifiedAuthStack extends cdk.Stack {
  public readonly userPool: cognito.UserPool;
  public readonly webClient: cognito.UserPoolClient;
  public readonly serviceClient: cognito.UserPoolClient;
  public readonly api: apigateway.RestApi;

  constructor(scope: Construct, id: string, props: UnifiedAuthStackProps) {
    super(scope, id, props);

    // ========================================
    // COGNITO USER POOL (Single Pool for All)
    // ========================================

    this.userPool = new cognito.UserPool(this, 'UnifiedUserPool', {
      userPoolName: `c2m-unified-users-${props.environment}`,
      signInAliases: {
        username: true,
        email: true,
      },
      selfSignUpEnabled: false, // Admin creates users
      passwordPolicy: {
        minLength: 12,
        requireLowercase: true,
        requireUppercase: true,
        requireDigits: true,
        requireSymbols: true,
        tempPasswordValidity: cdk.Duration.days(7),
      },
      accountRecovery: cognito.AccountRecovery.EMAIL_ONLY,
      removalPolicy: props.environment === 'prod'
        ? cdk.RemovalPolicy.RETAIN
        : cdk.RemovalPolicy.DESTROY,
    });

    // ========================================
    // RESOURCE SERVER (Defines OAuth2 Scopes)
    // ========================================

    const resourceServer = this.userPool.addResourceServer('ApiResourceServer', {
      identifier: 'c2m-api',
      scopes: [
        {
          scopeName: 'read',
          scopeDescription: 'Read jobs, templates, and documents',
        },
        {
          scopeName: 'write',
          scopeDescription: 'Submit jobs and create templates',
        },
        {
          scopeName: 'execute',
          scopeDescription: 'Process jobs and update status',
        },
        {
          scopeName: 'test',
          scopeDescription: 'Run tests and access test endpoints',
        },
        {
          scopeName: 'admin',
          scopeDescription: 'User management and system configuration',
        },
      ],
    });

    // ========================================
    // USER POOL GROUPS
    // ========================================

    const adminsGroup = new cognito.CfnUserPoolGroup(this, 'AdminsGroup', {
      userPoolId: this.userPool.userPoolId,
      groupName: 'Admins',
      description: 'Full system access',
      precedence: 1,
    });

    const developersGroup = new cognito.CfnUserPoolGroup(this, 'DevelopersGroup', {
      userPoolId: this.userPool.userPoolId,
      groupName: 'Developers',
      description: 'Development and execution access',
      precedence: 2,
    });

    const testersGroup = new cognito.CfnUserPoolGroup(this, 'TestersGroup', {
      userPoolId: this.userPool.userPoolId,
      groupName: 'Testers',
      description: 'Testing access',
      precedence: 3,
    });

    const servicesGroup = new cognito.CfnUserPoolGroup(this, 'ServicesGroup', {
      userPoolId: this.userPool.userPoolId,
      groupName: 'Services',
      description: 'Service accounts for CI/CD',
      precedence: 4,
    });

    const businessUsersGroup = new cognito.CfnUserPoolGroup(this, 'BusinessUsersGroup', {
      userPoolId: this.userPool.userPoolId,
      groupName: 'BusinessUsers',
      description: 'Business users with AI-powered interface access',
      precedence: 5,
    });

    // ========================================
    // USER POOL CLIENTS
    // ========================================

    // Web Client (for Click2Endpoint and other web apps)
    this.webClient = this.userPool.addClient('WebClient', {
      userPoolClientName: `c2m-web-client-${props.environment}`,
      authFlows: {
        userPassword: true,
        userSrp: true,
      },
      generateSecret: false, // Public client (browser)
      accessTokenValidity: cdk.Duration.hours(1),
      idTokenValidity: cdk.Duration.hours(1),
      refreshTokenValidity: cdk.Duration.days(30),
      preventUserExistenceErrors: true,
      readAttributes: new cognito.ClientAttributes()
        .withStandardAttributes({
          email: true,
          emailVerified: true,
          givenName: true,
          familyName: true,
        }),
      writeAttributes: new cognito.ClientAttributes()
        .withStandardAttributes({
          email: true,
          givenName: true,
          familyName: true,
        }),
    });

    // Service Client (for Postman, CI/CD)
    this.serviceClient = this.userPool.addClient('ServiceClient', {
      userPoolClientName: `c2m-service-client-${props.environment}`,
      authFlows: {
        userPassword: true,
      },
      generateSecret: false, // Service accounts use username/password
      accessTokenValidity: cdk.Duration.hours(1),
      refreshTokenValidity: cdk.Duration.days(30),
      preventUserExistenceErrors: true,
    });

    // ========================================
    // LAMBDA FUNCTIONS (Business Logic)
    // ========================================

    // Common Lambda execution role
    const lambdaRole = new iam.Role(this, 'LambdaExecutionRole', {
      assumedBy: new iam.ServicePrincipal('lambda.amazonaws.com'),
      managedPolicies: [
        iam.ManagedPolicy.fromAwsManagedPolicyName('service-role/AWSLambdaBasicExecutionRole'),
      ],
    });

    // Submit Job Lambda
    const submitJobFn = new lambda.Function(this, 'SubmitJobFunction', {
      functionName: `c2m-submit-job-${props.environment}`,
      runtime: lambda.Runtime.PYTHON_3_12,
      handler: 'submit_job.handler',
      code: lambda.Code.fromAsset('lambda/jobs'),
      role: lambdaRole,
      timeout: cdk.Duration.seconds(30),
      memorySize: 512,
      environment: {
        ENVIRONMENT: props.environment,
      },
      logRetention: logs.RetentionDays.ONE_WEEK,
    });

    // Get Job Lambda
    const getJobFn = new lambda.Function(this, 'GetJobFunction', {
      functionName: `c2m-get-job-${props.environment}`,
      runtime: lambda.Runtime.PYTHON_3_12,
      handler: 'get_job.handler',
      code: lambda.Code.fromAsset('lambda/jobs'),
      role: lambdaRole,
      timeout: cdk.Duration.seconds(10),
      memorySize: 256,
      environment: {
        ENVIRONMENT: props.environment,
      },
      logRetention: logs.RetentionDays.ONE_WEEK,
    });

    // List Jobs Lambda
    const listJobsFn = new lambda.Function(this, 'ListJobsFunction', {
      functionName: `c2m-list-jobs-${props.environment}`,
      runtime: lambda.Runtime.PYTHON_3_12,
      handler: 'list_jobs.handler',
      code: lambda.Code.fromAsset('lambda/jobs'),
      role: lambdaRole,
      timeout: cdk.Duration.seconds(10),
      memorySize: 256,
      environment: {
        ENVIRONMENT: props.environment,
      },
      logRetention: logs.RetentionDays.ONE_WEEK,
    });

    // ========================================
    // API GATEWAY with COGNITO AUTHORIZER
    // ========================================

    this.api = new apigateway.RestApi(this, 'C2MApi', {
      restApiName: `c2m-api-${props.environment}`,
      description: 'C2M API with Cognito authentication',
      deployOptions: {
        stageName: props.environment,
        metricsEnabled: true,
      },
      defaultCorsPreflightOptions: {
        allowOrigins: apigateway.Cors.ALL_ORIGINS,
        allowMethods: apigateway.Cors.ALL_METHODS,
        allowHeaders: [
          'Content-Type',
          'X-Amz-Date',
          'Authorization',
          'X-Api-Key',
          'X-Amz-Security-Token',
        ],
      },
    });

    // Cognito Authorizer (replaces Lambda authorizer)
    const authorizer = new apigateway.CognitoUserPoolsAuthorizer(this, 'CognitoAuthorizer', {
      cognitoUserPools: [this.userPool],
      authorizerName: 'CognitoAuthorizer',
      identitySource: 'method.request.header.Authorization',
    });

    // ========================================
    // API ENDPOINTS
    // ========================================

    // /jobs resource
    const jobs = this.api.root.addResource('jobs');

    // POST /jobs/single-doc
    const singleDoc = jobs.addResource('single-doc');
    singleDoc.addMethod('POST', new apigateway.LambdaIntegration(submitJobFn), {
      authorizer,
      authorizationType: apigateway.AuthorizationType.COGNITO,
      authorizationScopes: ['c2m-api/write'],
    });

    // POST /jobs/multi-doc-merge
    const multiDocMerge = jobs.addResource('multi-doc-merge');
    multiDocMerge.addMethod('POST', new apigateway.LambdaIntegration(submitJobFn), {
      authorizer,
      authorizationType: apigateway.AuthorizationType.COGNITO,
      authorizationScopes: ['c2m-api/write'],
    });

    // POST /jobs/multi-docs
    const multiDocs = jobs.addResource('multi-docs');
    multiDocs.addMethod('POST', new apigateway.LambdaIntegration(submitJobFn), {
      authorizer,
      authorizationType: apigateway.AuthorizationType.COGNITO,
      authorizationScopes: ['c2m-api/write'],
    });

    // GET /jobs/{jobId}
    const jobId = jobs.addResource('{jobId}');
    jobId.addMethod('GET', new apigateway.LambdaIntegration(getJobFn), {
      authorizer,
      authorizationType: apigateway.AuthorizationType.COGNITO,
      authorizationScopes: ['c2m-api/read'],
    });

    // GET /jobs (list all jobs for user)
    jobs.addMethod('GET', new apigateway.LambdaIntegration(listJobsFn), {
      authorizer,
      authorizationType: apigateway.AuthorizationType.COGNITO,
      authorizationScopes: ['c2m-api/read'],
    });

    // ========================================
    // OUTPUTS
    // ========================================

    new cdk.CfnOutput(this, 'UserPoolId', {
      value: this.userPool.userPoolId,
      description: 'Cognito User Pool ID',
      exportName: `${props.environment}-UserPoolId`,
    });

    new cdk.CfnOutput(this, 'UserPoolArn', {
      value: this.userPool.userPoolArn,
      description: 'Cognito User Pool ARN',
    });

    new cdk.CfnOutput(this, 'WebClientId', {
      value: this.webClient.userPoolClientId,
      description: 'Web Client ID (for Click2Endpoint)',
      exportName: `${props.environment}-WebClientId`,
    });

    new cdk.CfnOutput(this, 'ServiceClientId', {
      value: this.serviceClient.userPoolClientId,
      description: 'Service Client ID (for Postman)',
      exportName: `${props.environment}-ServiceClientId`,
    });

    new cdk.CfnOutput(this, 'ApiEndpoint', {
      value: this.api.url,
      description: 'API Gateway endpoint URL',
      exportName: `${props.environment}-ApiEndpoint`,
    });

    new cdk.CfnOutput(this, 'Region', {
      value: this.region,
      description: 'AWS Region',
    });
  }
}
