export const Constants = {
  // Token expiration times
  TOKEN_EXPIRY: {
    LONG_TOKEN_DEFAULT_DAYS: 30,
    LONG_TOKEN_MAX_DAYS: 90,
    SHORT_TOKEN_MINUTES: 15,
  },

  // API paths
  API_PATHS: {
    AUTH_BASE: 'auth',
    TOKENS: 'tokens',
    LONG: 'long',
    SHORT: 'short',
    REVOKE: 'revoke',
  },

  // DynamoDB
  DYNAMODB: {
    TOKEN_TYPE: {
      LONG: 'LONG',
      SHORT: 'SHORT',
    },
    TOKEN_STATUS: {
      ACTIVE: 'ACTIVE',
      REVOKED: 'REVOKED',
      EXPIRED: 'EXPIRED',
    },
  },

  // Lambda environment variables
  LAMBDA_ENV: {
    USER_POOL_ID: 'USER_POOL_ID',
    USER_POOL_CLIENT_ID: 'USER_POOL_CLIENT_ID',
    TOKEN_TABLE_NAME: 'TOKEN_TABLE_NAME',
    CLIENT_SECRET_ARN: 'CLIENT_SECRET_ARN',
    LONG_TOKEN_TTL_DAYS: 'LONG_TOKEN_TTL_DAYS',
    SHORT_TOKEN_TTL_MINUTES: 'SHORT_TOKEN_TTL_MINUTES',
    MAX_LONG_TOKEN_TTL_DAYS: 'MAX_LONG_TOKEN_TTL_DAYS',
    ENVIRONMENT: 'ENVIRONMENT',
    AWS_REGION: 'AWS_REGION',
  },

  // Error messages
  ERRORS: {
    INVALID_GRANT: 'invalid_grant',
    INVALID_REQUEST: 'invalid_request',
    INVALID_TOKEN: 'invalid_token',
    INSUFFICIENT_SCOPE: 'insufficient_scope',
    RATE_LIMITED: 'rate_limited',
    INTERNAL_ERROR: 'internal_error',
  },

  // CloudWatch metrics
  METRICS: {
    NAMESPACE: 'C2M/Auth',
    METRICS: {
      SUCCESSFUL_AUTH: 'SuccessfulAuthentications',
      FAILED_AUTH: 'FailedAuthentications',
      TOKEN_ISSUED: 'TokensIssued',
      TOKEN_REVOKED: 'TokensRevoked',
      TOKEN_EXCHANGE: 'TokenExchanges',
    },
  },

  // Rate limiting
  RATE_LIMITS: {
    AUTH_ENDPOINTS: {
      REQUESTS_PER_MINUTE: 10,
      BURST_LIMIT: 20,
    },
    API_ENDPOINTS: {
      REQUESTS_PER_MINUTE: 60,
      BURST_LIMIT: 100,
    },
  },

  // Lambda configuration
  LAMBDA: {
    MEMORY_SIZE: 512,
    TIMEOUT_SECONDS: 30,
    RESERVED_CONCURRENT: 10,
  },

  // Log retention
  LOG_RETENTION_DAYS: 90,
} as const;