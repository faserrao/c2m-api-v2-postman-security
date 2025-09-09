import * as cdk from 'aws-cdk-lib';
import * as apigateway from 'aws-cdk-lib/aws-apigateway';
import * as cognito from 'aws-cdk-lib/aws-cognito';
import * as waf from 'aws-cdk-lib/aws-wafv2';
import * as logs from 'aws-cdk-lib/aws-logs';
import { Construct } from 'constructs';
import { LambdaFunctions } from './lambda-functions';
import { Constants } from '../utils/constants';

export interface AuthApiProps {
  environment: string;
  lambdaFunctions: LambdaFunctions;
  userPool: cognito.UserPool;
  enableWaf: boolean;
}

export class AuthApi extends Construct {
  public readonly api: apigateway.RestApi;

  constructor(scope: Construct, id: string, props: AuthApiProps) {
    super(scope, id);

    // Create API Gateway
    this.api = new apigateway.RestApi(this, 'AuthApi', {
      restApiName: `c2m-auth-api-${props.environment}`,
      description: 'C2M Authentication API with Cognito',
      deployOptions: {
        stageName: props.environment,
        // loggingLevel: apigateway.MethodLoggingLevel.INFO,
        // dataTraceEnabled: true,
        tracingEnabled: true,
        metricsEnabled: true,
        throttlingRateLimit: 1000,
        throttlingBurstLimit: 2000,
      },
      defaultCorsPreflightOptions: {
        allowOrigins: apigateway.Cors.ALL_ORIGINS,
        allowMethods: ['GET', 'POST', 'OPTIONS'],
        allowHeaders: [
          'Content-Type',
          'Authorization',
          'X-Amz-Date',
          'X-Api-Key',
          'X-Amz-Security-Token',
        ],
        allowCredentials: true,
      },
      endpointTypes: [apigateway.EndpointType.REGIONAL],
    });

    // Create request validator
    const requestValidator = new apigateway.RequestValidator(this, 'RequestValidator', {
      restApi: this.api,
      requestValidatorName: 'ValidateBodyAndParams',
      validateRequestBody: true,
      validateRequestParameters: true,
    });

    // Create custom authorizer using Lambda
    const authorizer = new apigateway.TokenAuthorizer(this, 'JwtAuthorizer', {
      handler: props.lambdaFunctions.jwtAuthorizerFn,
      authorizerName: 'JwtAuthorizer',
      identitySource: 'method.request.header.Authorization',
      validationRegex: '^Bearer [-0-9a-zA-z\.]*$',
      resultsCacheTtl: cdk.Duration.minutes(5),
    });

    // Create API models
    const errorModel = new apigateway.Model(this, 'ErrorModel', {
      restApi: this.api,
      contentType: 'application/json',
      schema: {
        type: apigateway.JsonSchemaType.OBJECT,
        properties: {
          code: { type: apigateway.JsonSchemaType.STRING },
          message: { type: apigateway.JsonSchemaType.STRING },
          details: { type: apigateway.JsonSchemaType.OBJECT },
        },
        required: ['code', 'message'],
      },
    });

    const longTokenRequestModel = new apigateway.Model(this, 'LongTokenRequestModel', {
      restApi: this.api,
      contentType: 'application/json',
      schema: {
        type: apigateway.JsonSchemaType.OBJECT,
        properties: {
          grant_type: {
            type: apigateway.JsonSchemaType.STRING,
            enum: ['client_credentials', 'assertion'],
          },
          client_id: { type: apigateway.JsonSchemaType.STRING },
          client_secret: { type: apigateway.JsonSchemaType.STRING },
          otp_code: { type: apigateway.JsonSchemaType.STRING },
          assertion_type: { type: apigateway.JsonSchemaType.STRING },
          assertion: { type: apigateway.JsonSchemaType.STRING },
          ttl_seconds: {
            type: apigateway.JsonSchemaType.NUMBER,
            minimum: 3600,
            maximum: 7776000,
          },
        },
        required: ['grant_type', 'client_id'],
      },
    });

    const tokenResponseModel = new apigateway.Model(this, 'TokenResponseModel', {
      restApi: this.api,
      contentType: 'application/json',
      schema: {
        type: apigateway.JsonSchemaType.OBJECT,
        properties: {
          token_type: { type: apigateway.JsonSchemaType.STRING },
          access_token: { type: apigateway.JsonSchemaType.STRING },
          expires_in: { type: apigateway.JsonSchemaType.NUMBER },
          expires_at: { type: apigateway.JsonSchemaType.STRING },
          token_id: { type: apigateway.JsonSchemaType.STRING },
          scopes: {
            type: apigateway.JsonSchemaType.ARRAY,
            items: { type: apigateway.JsonSchemaType.STRING },
          },
        },
        required: ['token_type', 'access_token', 'expires_in', 'expires_at', 'token_id'],
      },
    });

    // Create API resources
    const authResource = this.api.root.addResource(Constants.API_PATHS.AUTH_BASE);
    const tokensResource = authResource.addResource(Constants.API_PATHS.TOKENS);
    const longTokenResource = tokensResource.addResource(Constants.API_PATHS.LONG);
    const shortTokenResource = tokensResource.addResource(Constants.API_PATHS.SHORT);
    const tokenIdResource = tokensResource.addResource('{tokenId}');
    const revokeResource = tokenIdResource.addResource(Constants.API_PATHS.REVOKE);

    // Configure method responses
    const methodResponses: apigateway.MethodResponse[] = [
      {
        statusCode: '200',
        responseModels: {
          'application/json': tokenResponseModel,
        },
      },
      {
        statusCode: '201',
        responseModels: {
          'application/json': tokenResponseModel,
        },
      },
      {
        statusCode: '400',
        responseModels: {
          'application/json': errorModel,
        },
      },
      {
        statusCode: '401',
        responseModels: {
          'application/json': errorModel,
        },
      },
      {
        statusCode: '403',
        responseModels: {
          'application/json': errorModel,
        },
      },
      {
        statusCode: '429',
        responseModels: {
          'application/json': errorModel,
        },
      },
      {
        statusCode: '500',
        responseModels: {
          'application/json': errorModel,
        },
      },
    ];

    // POST /auth/tokens/long - Issue long-term token (no auth required)
    longTokenResource.addMethod(
      'POST',
      new apigateway.LambdaIntegration(props.lambdaFunctions.issueLongTokenFn),
      {
        requestValidator,
        requestModels: {
          'application/json': longTokenRequestModel,
        },
        methodResponses,
      }
    );

    // POST /auth/tokens/short - Exchange for short-term token (requires long token)
    // Note: This endpoint accepts Cognito tokens directly, not custom JWTs
    shortTokenResource.addMethod(
      'POST',
      new apigateway.LambdaIntegration(props.lambdaFunctions.issueShortTokenFn),
      {
        requestValidator,
        methodResponses,
      }
    );

    // POST /auth/tokens/{tokenId}/revoke - Revoke token (requires auth)
    revokeResource.addMethod(
      'POST',
      new apigateway.LambdaIntegration(props.lambdaFunctions.revokeTokenFn),
      {
        authorizer,
        requestValidator,
        requestParameters: {
          'method.request.path.tokenId': true,
        },
        methodResponses,
      }
    );

    // Add WAF if enabled
    if (props.enableWaf) {
      this.createWafRules();
    }

    // Create CloudWatch Logs for API Gateway
    const logGroup = new logs.LogGroup(this, 'ApiLogGroup', {
      logGroupName: `/aws/apigateway/${this.api.restApiId}/${props.environment}`,
      retention: logs.RetentionDays.ONE_MONTH,
      removalPolicy: cdk.RemovalPolicy.DESTROY,
    });

    // Enable access logging
    const accessLogFormat = apigateway.AccessLogFormat.jsonWithStandardFields({
      caller: true,
      httpMethod: true,
      ip: true,
      protocol: true,
      requestTime: true,
      resourcePath: true,
      responseLength: true,
      status: true,
      user: true,
    });

    // const stage = this.api.deploymentStage;
    // stage.accessLogDestination = new apigateway.LogGroupLogDestination(logGroup);
    // stage.accessLogFormat = accessLogFormat;
    // TODO: Fix stage access log configuration
  }

  private createWafRules(): void {
    // Get rate limit configuration from context
    const rateLimitConfig = this.node.tryGetContext('rate_limit_rules') || {};
    const authLimits = rateLimitConfig.auth_endpoints || Constants.RATE_LIMITS.AUTH_ENDPOINTS;

    // Create WAF Web ACL
    const webAcl = new waf.CfnWebACL(this, 'ApiWafAcl', {
      scope: 'REGIONAL',
      defaultAction: { allow: {} },
      rules: [
        {
          name: 'RateLimitAuthEndpoints',
          priority: 1,
          action: { block: {} },
          statement: {
            rateBasedStatement: {
              limit: authLimits.requests_per_minute * 5, // 5-minute window
              aggregateKeyType: 'IP',
              scopeDownStatement: {
                byteMatchStatement: {
                  searchString: '/auth/tokens/long',
                  fieldToMatch: { uriPath: {} },
                  textTransformations: [{ priority: 0, type: 'NONE' }],
                  positionalConstraint: 'CONTAINS',
                },
              },
            },
          },
          visibilityConfig: {
            sampledRequestsEnabled: true,
            cloudWatchMetricsEnabled: true,
            metricName: 'RateLimitAuthEndpoints',
          },
        },
        {
          name: 'BlockSQLInjection',
          priority: 2,
          action: { block: {} },
          statement: {
            orStatement: {
              statements: [
                {
                  sqliMatchStatement: {
                    fieldToMatch: { body: {} },
                    textTransformations: [
                      { priority: 0, type: 'URL_DECODE' },
                      { priority: 1, type: 'HTML_ENTITY_DECODE' },
                    ],
                  },
                },
                {
                  sqliMatchStatement: {
                    fieldToMatch: { queryString: {} },
                    textTransformations: [
                      { priority: 0, type: 'URL_DECODE' },
                      { priority: 1, type: 'HTML_ENTITY_DECODE' },
                    ],
                  },
                },
              ],
            },
          },
          visibilityConfig: {
            sampledRequestsEnabled: true,
            cloudWatchMetricsEnabled: true,
            metricName: 'BlockSQLInjection',
          },
        },
        {
          name: 'BlockXSS',
          priority: 3,
          action: { block: {} },
          statement: {
            xssMatchStatement: {
              fieldToMatch: { body: {} },
              textTransformations: [
                { priority: 0, type: 'URL_DECODE' },
                { priority: 1, type: 'HTML_ENTITY_DECODE' },
              ],
            },
          },
          visibilityConfig: {
            sampledRequestsEnabled: true,
            cloudWatchMetricsEnabled: true,
            metricName: 'BlockXSS',
          },
        },
      ],
      visibilityConfig: {
        sampledRequestsEnabled: true,
        cloudWatchMetricsEnabled: true,
        metricName: 'ApiWafAcl',
      },
    });

    // Associate WAF with API Gateway
    new waf.CfnWebACLAssociation(this, 'WafAssociation', {
      webAclArn: webAcl.attrArn,
      resourceArn: this.api.deploymentStage.stageArn,
    });
  }
}