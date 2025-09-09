import { describe, test, expect, beforeAll, afterAll } from '@jest/globals';
import axios, { AxiosInstance } from 'axios';

describe('Authentication Flow Integration Tests', () => {
  let apiClient: AxiosInstance;
  let apiEndpoint: string;
  let longTermToken: string;
  let longTermTokenId: string;
  let shortTermToken: string;
  let shortTermTokenId: string;

  beforeAll(() => {
    // Get API endpoint from environment or use local
    apiEndpoint = process.env.API_ENDPOINT || 'http://localhost:3000';
    
    apiClient = axios.create({
      baseURL: apiEndpoint,
      validateStatus: () => true, // Don't throw on any status
    });
  });

  describe('POST /auth/tokens/long', () => {
    test('should issue long-term token with valid credentials', async () => {
      const response = await apiClient.post('/auth/tokens/long', {
        grant_type: 'client_credentials',
        client_id: process.env.TEST_CLIENT_ID || 'test-client-123',
        client_secret: process.env.TEST_CLIENT_SECRET || 'test-secret-456',
        ttl_seconds: 3600,
      });

      expect(response.status).toBe(201);
      expect(response.data).toHaveProperty('token_type', 'Bearer');
      expect(response.data).toHaveProperty('access_token');
      expect(response.data).toHaveProperty('expires_in', 3600);
      expect(response.data).toHaveProperty('expires_at');
      expect(response.data).toHaveProperty('token_id');

      // Save for subsequent tests
      longTermToken = response.data.access_token;
      longTermTokenId = response.data.token_id;
    });

    test('should reject invalid client credentials', async () => {
      const response = await apiClient.post('/auth/tokens/long', {
        grant_type: 'client_credentials',
        client_id: 'invalid-client',
        client_secret: 'wrong-secret',
      });

      expect(response.status).toBe(401);
      expect(response.data).toHaveProperty('code', 'invalid_grant');
    });

    test('should validate required fields', async () => {
      const response = await apiClient.post('/auth/tokens/long', {
        grant_type: 'client_credentials',
        // Missing client_id
      });

      expect(response.status).toBe(400);
      expect(response.data).toHaveProperty('code', 'validation_error');
    });

    test('should enforce TTL limits', async () => {
      const response = await apiClient.post('/auth/tokens/long', {
        grant_type: 'client_credentials',
        client_id: process.env.TEST_CLIENT_ID || 'test-client-123',
        client_secret: process.env.TEST_CLIENT_SECRET || 'test-secret-456',
        ttl_seconds: 10000000, // > 90 days
      });

      expect(response.status).toBe(201);
      // Should be clamped to max TTL
      expect(response.data.expires_in).toBeLessThanOrEqual(7776000); // 90 days
    });
  });

  describe('POST /auth/tokens/short', () => {
    test('should exchange long token for short token', async () => {
      const response = await apiClient.post(
        '/auth/tokens/short',
        {
          scopes: ['jobs:submit', 'templates:read'],
        },
        {
          headers: {
            Authorization: `Bearer ${longTermToken}`,
          },
        }
      );

      expect(response.status).toBe(201);
      expect(response.data).toHaveProperty('token_type', 'Bearer');
      expect(response.data).toHaveProperty('access_token');
      expect(response.data).toHaveProperty('expires_in', 900); // 15 minutes
      expect(response.data).toHaveProperty('expires_at');
      expect(response.data).toHaveProperty('token_id');
      expect(response.data).toHaveProperty('scopes');

      // Save for subsequent tests
      shortTermToken = response.data.access_token;
      shortTermTokenId = response.data.token_id;
    });

    test('should reject request without authorization', async () => {
      const response = await apiClient.post('/auth/tokens/short', {});

      expect(response.status).toBe(401);
    });

    test('should reject invalid token', async () => {
      const response = await apiClient.post(
        '/auth/tokens/short',
        {},
        {
          headers: {
            Authorization: 'Bearer invalid-token',
          },
        }
      );

      expect(response.status).toBe(401);
    });
  });

  describe('POST /auth/tokens/{tokenId}/revoke', () => {
    test('should revoke short-term token', async () => {
      const response = await apiClient.post(
        `/auth/tokens/${shortTermTokenId}/revoke`,
        {},
        {
          headers: {
            Authorization: `Bearer ${shortTermToken}`,
          },
        }
      );

      expect(response.status).toBe(200);
      expect(response.data).toHaveProperty('status', 'revoked');
      expect(response.data).toHaveProperty('token_id', shortTermTokenId);
    });

    test('should be idempotent when revoking already revoked token', async () => {
      const response = await apiClient.post(
        `/auth/tokens/${shortTermTokenId}/revoke`,
        {},
        {
          headers: {
            Authorization: `Bearer ${longTermToken}`, // Use long token
          },
        }
      );

      expect(response.status).toBe(200);
      expect(response.data).toHaveProperty('status', 'revoked');
    });

    test('should reject revoked token for new requests', async () => {
      const response = await apiClient.post(
        '/auth/tokens/short',
        {},
        {
          headers: {
            Authorization: `Bearer ${shortTermToken}`, // Revoked token
          },
        }
      );

      expect(response.status).toBe(401);
    });

    test('should return 404 for non-existent token', async () => {
      const response = await apiClient.post(
        '/auth/tokens/stk_nonexistent123456789012345678901234/revoke',
        {},
        {
          headers: {
            Authorization: `Bearer ${longTermToken}`,
          },
        }
      );

      expect(response.status).toBe(404);
    });
  });

  describe('Security Tests', () => {
    test('should not expose sensitive information in errors', async () => {
      const response = await apiClient.post('/auth/tokens/long', {
        grant_type: 'invalid_grant_type',
        client_id: 'test',
      });

      expect(response.status).toBe(400);
      expect(JSON.stringify(response.data)).not.toContain('secret');
      expect(JSON.stringify(response.data)).not.toContain('password');
    });

    test('should handle malformed JSON', async () => {
      const response = await apiClient.post(
        '/auth/tokens/long',
        'invalid-json',
        {
          headers: {
            'Content-Type': 'application/json',
          },
        }
      );

      expect(response.status).toBe(400);
    });

    test('should handle SQL injection attempts', async () => {
      const response = await apiClient.post('/auth/tokens/long', {
        grant_type: 'client_credentials',
        client_id: "'; DROP TABLE users; --",
        client_secret: 'test',
      });

      expect(response.status).toBe(401);
      // System should still be functional
      const validResponse = await apiClient.post('/auth/tokens/long', {
        grant_type: 'client_credentials',
        client_id: process.env.TEST_CLIENT_ID || 'test-client-123',
        client_secret: process.env.TEST_CLIENT_SECRET || 'test-secret-456',
      });
      expect(validResponse.status).toBe(201);
    });
  });
});