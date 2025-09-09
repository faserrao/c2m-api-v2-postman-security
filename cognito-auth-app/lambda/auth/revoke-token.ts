import { APIGatewayProxyEvent, APIGatewayProxyResult } from 'aws-lambda';
import { CloudWatchClient, PutMetricDataCommand } from '@aws-sdk/client-cloudwatch';
import middy from '@middy/core';
import httpErrorHandler from '@middy/http-error-handler';
import cors from '@middy/http-cors';
import { TokenManager } from '../shared/token-manager';
import { validateRevokeTokenParams, ValidationError } from '../shared/validators';
import { Constants } from '../../lib/utils/constants';
import * as jwt from 'jsonwebtoken';

const cloudwatchClient = new CloudWatchClient({});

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
  console.info('Received revoke token request', {
    requestId: event.requestContext.requestId,
    sourceIp: event.requestContext.identity.sourceIp,
    authorizer: event.requestContext.authorizer,
  });

  try {
    // Validate path parameters
    const params = validateRevokeTokenParams({
      tokenId: event.pathParameters?.tokenId,
    });

    // Get user info from authorizer context
    const revokedBy = event.requestContext.authorizer?.principalId || 'unknown';

    // Initialize token manager
    const tokenManager = new TokenManager(
      process.env.AWS_REGION!,
      process.env[Constants.LAMBDA_ENV.TOKEN_TABLE_NAME]!
    );

    // Determine token type from token ID prefix
    const tokenType = params.tokenId.startsWith('ltk_')
      ? Constants.DYNAMODB.TOKEN_TYPE.LONG
      : Constants.DYNAMODB.TOKEN_TYPE.SHORT;

    // Check if token exists and get metadata
    const tokenMetadata = await tokenManager.getToken(params.tokenId, tokenType);

    if (!tokenMetadata) {
      return {
        statusCode: 404,
        body: JSON.stringify({
          code: Constants.ERRORS.INVALID_TOKEN,
          message: 'Token not found',
        }),
      };
    }

    // Check if token is already revoked
    if (tokenMetadata.status === Constants.DYNAMODB.TOKEN_STATUS.REVOKED) {
      // Idempotent - return success
      return {
        statusCode: 200,
        body: JSON.stringify({
          status: 'revoked',
          token_id: params.tokenId,
          message: 'Token already revoked',
        }),
      };
    }

    // Check authorization - user can only revoke their own tokens
    // In production, implement proper scope checking
    const userHasPermission = true; // TODO: Implement proper authorization

    if (!userHasPermission) {
      return {
        statusCode: 403,
        body: JSON.stringify({
          code: Constants.ERRORS.INSUFFICIENT_SCOPE,
          message: 'Insufficient permissions to revoke this token',
        }),
      };
    }

    // Revoke the token
    await tokenManager.revokeToken(params.tokenId, tokenType, revokedBy);

    // If revoking a long token, also revoke all associated short tokens
    if (tokenType === Constants.DYNAMODB.TOKEN_TYPE.LONG) {
      console.info('Revoking all short tokens associated with long token', {
        longTokenId: params.tokenId,
      });

      // Get all tokens for this user and revoke short tokens with this parent
      const userTokens = await tokenManager.getUserTokens(tokenMetadata.userId);
      const shortTokensToRevoke = userTokens.filter(
        token =>
          token.tokenType === Constants.DYNAMODB.TOKEN_TYPE.SHORT &&
          token.parentTokenId === params.tokenId &&
          token.status === Constants.DYNAMODB.TOKEN_STATUS.ACTIVE
      );

      // Revoke all associated short tokens
      await Promise.all(
        shortTokensToRevoke.map(token =>
          tokenManager.revokeToken(token.tokenId, token.tokenType, revokedBy)
        )
      );

      console.info(`Revoked ${shortTokensToRevoke.length} associated short tokens`);
    }

    // Emit success metric
    await emitMetric(Constants.METRICS.METRICS.TOKEN_REVOKED);

    console.info('Successfully revoked token', {
      tokenId: params.tokenId,
      tokenType,
      revokedBy,
    });

    return {
      statusCode: 200,
      body: JSON.stringify({
        status: 'revoked',
        token_id: params.tokenId,
      }),
    };

  } catch (error) {
    console.error('Error revoking token:', error);

    if (error instanceof ValidationError) {
      return {
        statusCode: 400,
        body: JSON.stringify(error.toJSON()),
      };
    }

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
  .use(httpErrorHandler())
  .use(cors({
    credentials: true,
    origin: '*',
  }));