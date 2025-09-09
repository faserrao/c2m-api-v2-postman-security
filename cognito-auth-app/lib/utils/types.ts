export interface TokenConfig {
  long_token_ttl_days: number;
  short_token_ttl_minutes: number;
  max_long_token_ttl_days: number;
}

export interface RateLimitConfig {
  requests_per_minute: number;
  burst_limit: number;
}

export interface ClientCredentials {
  clientId: string;
  clientSecret: string;
  name?: string;
  scopes?: string[];
}

export interface TokenMetadata {
  tokenId: string;
  tokenType: 'LONG' | 'SHORT';
  userId: string;
  clientId: string;
  createdAt: number;
  expiresAt: number;
  ttl: number;
  status: 'ACTIVE' | 'REVOKED' | 'EXPIRED';
  revokedAt?: number;
  revokedBy?: string;
  parentTokenId?: string;  // For short tokens, reference to long token
}

export interface AuthRequest {
  grant_type: 'client_credentials' | 'assertion';
  client_id: string;
  client_secret?: string;
  otp_code?: string;
  assertion_type?: string;
  assertion?: string;
  ttl_seconds?: number;
}

export interface TokenResponse {
  token_type: 'Bearer';
  access_token: string;
  expires_in: number;
  expires_at: string;
  token_id: string;
  scopes?: string[];
}

export interface ErrorResponse {
  code: string;
  message: string;
  details?: any;
}