import { DynamoDBClient } from '@aws-sdk/client-dynamodb';
import {
  DynamoDBDocumentClient,
  PutCommand,
  GetCommand,
  UpdateCommand,
  QueryCommand,
  ScanCommand,
} from '@aws-sdk/lib-dynamodb';
import { v4 as uuidv4 } from 'uuid';
import { TokenMetadata } from '../../lib/utils/types';
import { Constants } from '../../lib/utils/constants';

export class TokenManager {
  private docClient: DynamoDBDocumentClient;
  private tableName: string;

  constructor(region: string, tableName: string) {
    const client = new DynamoDBClient({ region });
    this.docClient = DynamoDBDocumentClient.from(client);
    this.tableName = tableName;
  }

  /**
   * Store token metadata in DynamoDB
   */
  async storeToken(
    tokenId: string,
    tokenType: 'LONG' | 'SHORT',
    userId: string,
    clientId: string,
    expiresIn: number,
    parentTokenId?: string
  ): Promise<TokenMetadata> {
    const now = Date.now();
    const expiresAt = now + expiresIn * 1000;
    const ttl = Math.floor(expiresAt / 1000); // DynamoDB TTL expects seconds

    const tokenMetadata: TokenMetadata = {
      tokenId,
      tokenType,
      userId,
      clientId,
      createdAt: now,
      expiresAt,
      ttl,
      status: Constants.DYNAMODB.TOKEN_STATUS.ACTIVE,
      ...(parentTokenId && { parentTokenId }),
    };

    try {
      await this.docClient.send(
        new PutCommand({
          TableName: this.tableName,
          Item: tokenMetadata,
          ConditionExpression: 'attribute_not_exists(tokenId)',
        })
      );

      return tokenMetadata;
    } catch (error) {
      console.error('Failed to store token:', error);
      throw new Error('Failed to store token');
    }
  }

  /**
   * Get token metadata
   */
  async getToken(tokenId: string, tokenType: 'LONG' | 'SHORT'): Promise<TokenMetadata | null> {
    try {
      const response = await this.docClient.send(
        new GetCommand({
          TableName: this.tableName,
          Key: {
            tokenId,
            tokenType,
          },
        })
      );

      return response.Item as TokenMetadata || null;
    } catch (error) {
      console.error('Failed to get token:', error);
      return null;
    }
  }

  /**
   * Revoke a token
   */
  async revokeToken(tokenId: string, tokenType: 'LONG' | 'SHORT', revokedBy: string): Promise<void> {
    try {
      await this.docClient.send(
        new UpdateCommand({
          TableName: this.tableName,
          Key: {
            tokenId,
            tokenType,
          },
          UpdateExpression: 'SET #status = :status, revokedAt = :revokedAt, revokedBy = :revokedBy',
          ExpressionAttributeNames: {
            '#status': 'status',
          },
          ExpressionAttributeValues: {
            ':status': Constants.DYNAMODB.TOKEN_STATUS.REVOKED,
            ':revokedAt': Date.now(),
            ':revokedBy': revokedBy,
          },
          ConditionExpression: 'attribute_exists(tokenId)',
        })
      );
    } catch (error) {
      console.error('Failed to revoke token:', error);
      throw new Error('Failed to revoke token');
    }
  }

  /**
   * Check if token is valid (exists and not revoked/expired)
   */
  async isTokenValid(tokenId: string, tokenType: 'LONG' | 'SHORT'): Promise<boolean> {
    const token = await this.getToken(tokenId, tokenType);
    
    if (!token) {
      return false;
    }

    if (token.status !== Constants.DYNAMODB.TOKEN_STATUS.ACTIVE) {
      return false;
    }

    if (token.expiresAt < Date.now()) {
      // Mark as expired
      await this.markTokenExpired(tokenId, tokenType);
      return false;
    }

    return true;
  }

  /**
   * Mark token as expired
   */
  private async markTokenExpired(tokenId: string, tokenType: 'LONG' | 'SHORT'): Promise<void> {
    try {
      await this.docClient.send(
        new UpdateCommand({
          TableName: this.tableName,
          Key: {
            tokenId,
            tokenType,
          },
          UpdateExpression: 'SET #status = :status',
          ExpressionAttributeNames: {
            '#status': 'status',
          },
          ExpressionAttributeValues: {
            ':status': Constants.DYNAMODB.TOKEN_STATUS.EXPIRED,
          },
        })
      );
    } catch (error) {
      console.error('Failed to mark token as expired:', error);
    }
  }

  /**
   * Get all tokens for a user
   */
  async getUserTokens(userId: string, limit: number = 100): Promise<TokenMetadata[]> {
    try {
      const response = await this.docClient.send(
        new QueryCommand({
          TableName: this.tableName,
          IndexName: 'userId-index',
          KeyConditionExpression: 'userId = :userId',
          ExpressionAttributeValues: {
            ':userId': userId,
          },
          Limit: limit,
          ScanIndexForward: false, // Sort by createdAt descending
        })
      );

      return (response.Items as TokenMetadata[]) || [];
    } catch (error) {
      console.error('Failed to get user tokens:', error);
      return [];
    }
  }

  /**
   * Revoke all tokens for a user
   */
  async revokeAllUserTokens(userId: string, revokedBy: string): Promise<void> {
    const tokens = await this.getUserTokens(userId);
    
    const revokePromises = tokens
      .filter(token => token.status === Constants.DYNAMODB.TOKEN_STATUS.ACTIVE)
      .map(token => this.revokeToken(token.tokenId, token.tokenType, revokedBy));

    await Promise.all(revokePromises);
  }

  /**
   * Generate a unique token ID
   */
  generateTokenId(prefix: 'ltk' | 'stk' = 'ltk'): string {
    return `${prefix}_${uuidv4().replace(/-/g, '')}`;
  }

  /**
   * Count active tokens for rate limiting
   */
  async countActiveTokensForClient(clientId: string, since: number): Promise<number> {
    try {
      const response = await this.docClient.send(
        new QueryCommand({
          TableName: this.tableName,
          IndexName: 'clientId-createdAt-index',
          KeyConditionExpression: 'clientId = :clientId AND createdAt > :since',
          FilterExpression: '#status = :status',
          ExpressionAttributeNames: {
            '#status': 'status',
          },
          ExpressionAttributeValues: {
            ':clientId': clientId,
            ':since': since,
            ':status': Constants.DYNAMODB.TOKEN_STATUS.ACTIVE,
          },
          Select: 'COUNT',
        })
      );

      return response.Count || 0;
    } catch (error) {
      console.error('Failed to count tokens:', error);
      return 0;
    }
  }

  /**
   * Get all active tokens of a specific type (for POC/demo purposes)
   */
  async getAllActiveTokens(tokenType: 'LONG' | 'SHORT'): Promise<TokenMetadata[]> {
    try {
      // This is not scalable - scanning the entire table
      // In production, we'd have a better index or mapping strategy
      const response = await this.docClient.send(
        new ScanCommand({
          TableName: this.tableName,
          FilterExpression: 'tokenType = :tokenType AND #status = :status',
          ExpressionAttributeNames: {
            '#status': 'status',
          },
          ExpressionAttributeValues: {
            ':tokenType': tokenType,
            ':status': Constants.DYNAMODB.TOKEN_STATUS.ACTIVE,
          },
          Limit: 10, // Just get recent tokens for demo
        })
      );

      return (response.Items as TokenMetadata[]) || [];
    } catch (error) {
      console.error('Failed to get all active tokens:', error);
      return [];
    }
  }
}