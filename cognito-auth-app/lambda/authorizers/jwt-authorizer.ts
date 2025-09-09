import { APIGatewayTokenAuthorizerEvent, APIGatewayAuthorizerResult, Context } from 'aws-lambda';
import { CognitoJwtVerifier } from 'aws-jwt-verify';
import { TokenManager } from '../shared/token-manager';
import { Constants } from '../../lib/utils/constants';
import * as jwt from 'jsonwebtoken';

// Create verifier for Cognito tokens
const cognitoVerifier = CognitoJwtVerifier.create({
  userPoolId: process.env[Constants.LAMBDA_ENV.USER_POOL_ID]!,
  tokenUse: 'access',
  clientId: process.env[Constants.LAMBDA_ENV.USER_POOL_CLIENT_ID]!,
});

// Helper to extract token from Authorization header
function extractToken(authorizationToken: string): string | null {
  const match = authorizationToken.match(/^Bearer (.*)$/);
  return match ? match[1] : null;
}

// Generate IAM policy
function generatePolicy(
  principalId: string,
  effect: 'Allow' | 'Deny',
  resource: string,
  context?: Record<string, any>
): APIGatewayAuthorizerResult {
  const authResponse: APIGatewayAuthorizerResult = {
    principalId,
    policyDocument: {
      Version: '2012-10-17',
      Statement: [
        {
          Action: 'execute-api:Invoke',
          Effect: effect,
          Resource: resource,
        },
      ],
    },
  };

  if (context) {
    authResponse.context = context;
  }

  return authResponse;
}

export const handler = async (
  event: APIGatewayTokenAuthorizerEvent,
  context: Context
): Promise<APIGatewayAuthorizerResult> => {
  console.info('JWT Authorizer invoked', {
    methodArn: event.methodArn,
    requestId: context.awsRequestId,
  });

  try {
    // Extract token from Authorization header
    const token = extractToken(event.authorizationToken);
    
    if (!token) {
      console.warn('No token found in Authorization header');
      throw new Error('Unauthorized');
    }

    // First, try to verify as a Cognito token
    let payload: any;
    let tokenType: 'cognito' | 'custom' = 'cognito';
    
    try {
      // Verify Cognito access token
      payload = await cognitoVerifier.verify(token);
      console.info('Successfully verified Cognito token');
    } catch (cognitoError) {
      console.info('Not a Cognito token, trying custom JWT verification');
      
      // If not a Cognito token, try custom JWT verification (for short-term tokens)
      try {
        payload = jwt.verify(token, 'temporary-signing-key', {
          issuer: 'c2m-api-v2',
          audience: 'c2m-api-clients',
        }) as any;
        tokenType = 'custom';
        console.info('Successfully verified custom JWT token');
      } catch (jwtError) {
        console.error('Token verification failed:', jwtError);
        throw new Error('Unauthorized');
      }
    }

    // Initialize token manager to check revocation status
    const tokenManager = new TokenManager(
      process.env.AWS_REGION!,
      process.env[Constants.LAMBDA_ENV.TOKEN_TABLE_NAME]!
    );

    // Determine token ID and type
    let tokenId: string;
    let dbTokenType: 'LONG' | 'SHORT';
    
    if (tokenType === 'custom' && payload.token_id) {
      // Custom short-term token
      tokenId = payload.token_id;
      dbTokenType = Constants.DYNAMODB.TOKEN_TYPE.SHORT;
    } else {
      // Cognito token - need to look up by user
      const username = payload.sub || payload.username;
      if (!username) {
        throw new Error('Unable to identify user from token');
      }
      
      // For Cognito tokens, we need to get the token ID from user attributes
      // This is a limitation in this demo - in production, store mapping separately
      console.warn('Cognito token revocation check not fully implemented');
      
      // Allow Cognito tokens for now
      return generatePolicy(
        username,
        'Allow',
        event.methodArn,
        {
          username,
          clientId: payload['custom:clientId'] || payload.client_id,
          tokenType: 'cognito',
        }
      );
    }

    // Check if token is revoked
    const isValid = await tokenManager.isTokenValid(tokenId, dbTokenType);
    
    if (!isValid) {
      console.warn('Token is revoked or expired', { tokenId });
      throw new Error('Unauthorized');
    }

    // Extract principal ID and additional context
    const principalId = payload.sub || payload.username || 'unknown';
    const authContext = {
      username: principalId,
      clientId: payload.client_id || payload['custom:clientId'],
      tokenId: tokenId,
      tokenType: dbTokenType,
      parentTokenId: payload.parent_token_id,
      scopes: payload.scopes ? payload.scopes.join(',') : '',
    };

    console.info('Authorization successful', {
      principalId,
      tokenType: dbTokenType,
    });

    return generatePolicy(principalId, 'Allow', event.methodArn, authContext);

  } catch (error) {
    console.error('Authorization failed:', error);
    
    // Return explicit deny
    return generatePolicy('user', 'Deny', event.methodArn);
  }
};