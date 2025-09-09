import { APIGatewayProxyEvent, APIGatewayProxyResult } from 'aws-lambda';
import { SecretsManagerClient, GetSecretValueCommand } from '@aws-sdk/client-secrets-manager';
import { CloudWatchClient, PutMetricDataCommand } from '@aws-sdk/client-cloudwatch';
import middy from '@middy/core';
import jsonBodyParser from '@middy/http-json-body-parser';
import httpErrorHandler from '@middy/http-error-handler';
import cors from '@middy/http-cors';
import { CognitoClient } from '../shared/cognito-client';
import { TokenManager } from '../shared/token-manager';
import { validateLongTokenRequest, ValidationError } from '../shared/validators';
import { Constants } from '../../lib/utils/constants';
import { AuthRequest, TokenResponse, ClientCredentials } from '../../lib/utils/types';
import * as jwt from 'jsonwebtoken';

const secretsClient = new SecretsManagerClient({});
const cloudwatchClient = new CloudWatchClient({});

async function getClientSecret(clientId: string): Promise<ClientCredentials | null> {
  try {
    const response = await secretsClient.send(
      new GetSecretValueCommand({
        SecretId: process.env[Constants.LAMBDA_ENV.CLIENT_SECRET_ARN]!,
      })
    );

    if (!response.SecretString) {
      throw new Error('No secret value found');
    }

    const allClients = JSON.parse(response.SecretString);
    const clientConfig = allClients[clientId];
    if (!clientConfig) {
      return null;
    }
    // Map to expected format
    return {
      clientId: clientConfig.client_id,
      clientSecret: clientConfig.client_secret,
      name: clientConfig.name,
      scopes: clientConfig.scopes
    };
  } catch (error) {
    console.error('Failed to retrieve client secret:', error);
    throw new Error('Internal configuration error');
  }
}

async function emitMetric(metricName: string, value: number = 1): Promise<void> {
  try {
    await cloudwatchClient.send(
      new PutMetricDataCommand({
        Namespace: Constants.METRICS.NAMESPACE,
        MetricData: [
          {
            MetricName: metricName,
            Value: value,
            Unit: 'Count',
            Timestamp: new Date(),
            Dimensions: [
              {
                Name: 'Environment',
                Value: process.env[Constants.LAMBDA_ENV.ENVIRONMENT] || 'unknown',
              },
            ],
          },
        ],
      })
    );
  } catch (error) {
    console.error('Failed to emit metric:', error);
  }
}

const handler = async (
  event: APIGatewayProxyEvent
): Promise<APIGatewayProxyResult> => {
  console.info('Received long token request', {
    requestId: event.requestContext.requestId,
    sourceIp: event.requestContext.identity.sourceIp,
  });

  try {
    // Validate request
    const request = validateLongTokenRequest(event.body);

    // Verify client credentials
    const clientCredentials = await getClientSecret(request.client_id);
    
    if (!clientCredentials) {
      await emitMetric(Constants.METRICS.METRICS.FAILED_AUTH);
      return {
        statusCode: 401,
        body: JSON.stringify({
          code: Constants.ERRORS.INVALID_GRANT,
          message: 'Invalid client credentials',
        }),
      };
    }

    // Validate based on grant type
    if (request.grant_type === 'client_credentials') {
      if (request.client_secret && request.client_secret !== clientCredentials.clientSecret) {
        await emitMetric(Constants.METRICS.METRICS.FAILED_AUTH);
        return {
          statusCode: 401,
          body: JSON.stringify({
            code: Constants.ERRORS.INVALID_GRANT,
            message: 'Invalid client credentials',
          }),
        };
      }

      // TODO: Implement OTP validation if otp_code provided
      if (request.otp_code) {
        console.warn('OTP validation not yet implemented');
      }
    } else if (request.grant_type === 'assertion') {
      // TODO: Implement assertion validation
      console.warn('Assertion grant type not yet implemented');
      return {
        statusCode: 501,
        body: JSON.stringify({
          code: Constants.ERRORS.INVALID_GRANT,
          message: 'Assertion grant type not yet implemented',
        }),
      };
    }

    // Initialize clients
    const cognitoClient = new CognitoClient(
      process.env.AWS_REGION!,
      process.env[Constants.LAMBDA_ENV.USER_POOL_ID]!,
      process.env[Constants.LAMBDA_ENV.USER_POOL_CLIENT_ID]!
    );

    const tokenManager = new TokenManager(
      process.env.AWS_REGION!,
      process.env[Constants.LAMBDA_ENV.TOKEN_TABLE_NAME]!
    );

    // Calculate token TTL
    const maxTtl = parseInt(process.env[Constants.LAMBDA_ENV.MAX_LONG_TOKEN_TTL_DAYS]!);
    const defaultTtl = parseInt(process.env[Constants.LAMBDA_ENV.LONG_TOKEN_TTL_DAYS]!);
    const requestedTtl = request.ttl_seconds ? request.ttl_seconds / 86400 : defaultTtl;
    const ttlDays = Math.min(requestedTtl, maxTtl);
    const ttlSeconds = ttlDays * 86400;

    // Create service user in Cognito
    const { username, password } = await cognitoClient.createServiceUser(
      request.client_id,
      ttlSeconds
    );

    // Authenticate to get tokens
    const authResult = await cognitoClient.authenticateUser(username, password);

    // Generate token ID
    const tokenId = tokenManager.generateTokenId('ltk');

    // Store token metadata
    await tokenManager.storeToken(
      tokenId,
      Constants.DYNAMODB.TOKEN_TYPE.LONG,
      username,
      request.client_id,
      ttlSeconds
    );

    // Update user attributes with token ID
    await cognitoClient.updateUserAttributes(username, {
      longTokenId: tokenId,
    });

    // Create response
    const expiresAt = new Date(Date.now() + ttlSeconds * 1000).toISOString();
    const response: TokenResponse = {
      token_type: 'Bearer',
      access_token: authResult.refreshToken, // Use refresh token as long-term token
      expires_in: ttlSeconds,
      expires_at: expiresAt,
      token_id: tokenId,
    };

    // Emit success metric
    await emitMetric(Constants.METRICS.METRICS.SUCCESSFUL_AUTH);
    await emitMetric(Constants.METRICS.METRICS.TOKEN_ISSUED);

    console.info('Successfully issued long-term token', {
      tokenId,
      clientId: request.client_id,
      expiresAt,
    });

    return {
      statusCode: 201,
      body: JSON.stringify(response),
    };

  } catch (error) {
    console.error('Error issuing long-term token:', error);

    if (error instanceof ValidationError) {
      return {
        statusCode: 400,
        body: JSON.stringify(error.toJSON()),
      };
    }

    await emitMetric(Constants.METRICS.METRICS.FAILED_AUTH);

    return {
      statusCode: 500,
      body: JSON.stringify({
        code: Constants.ERRORS.INTERNAL_ERROR,
        message: 'An internal error occurred',
      }),
    };
  }
};

export const lambdaHandler = middy(handler)
  .use(jsonBodyParser())
  .use(httpErrorHandler())
  .use(cors({
    credentials: true,
    origin: '*',
  }));