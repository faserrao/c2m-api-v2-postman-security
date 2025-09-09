# C2M API Authentication Endpoints Implementation Guide

## Overview

This guide describes how to implement the C2M API authentication endpoints that handle JWT token management. These endpoints provide an abstraction layer over your chosen authentication provider (Cognito, Auth0, etc.).

## Required Endpoints

### 1. POST /auth/tokens/long

Issues a long-term token (30-90 days) for API authentication.

**Request:**
```http
POST /auth/tokens/long
Content-Type: application/json
X-Client-Id: c2m_client_123

{
  "grant_type": "client_credentials",
  "client_id": "c2m_client_123",
  "client_secret": "super-secret-key",
  "scopes": ["jobs:submit", "templates:read", "tokens:revoke"],
  "ttl_seconds": 2592000  // 30 days
}
```

**Response:**
```json
{
  "access_token": "c2m_ltk_abc123...",
  "token_type": "Bearer",
  "expires_in": 2592000,
  "expires_at": "2024-02-15T10:30:00Z",
  "token_id": "tok_abc123",
  "scopes": ["jobs:submit", "templates:read", "tokens:revoke"]
}
```

### 2. POST /auth/tokens/short

Exchanges a long-term token for a short-term token (15 minutes).

**Request:**
```http
POST /auth/tokens/short
Authorization: Bearer {long-term-token}
Content-Type: application/json

{
  "scopes": ["jobs:submit"]  // Optional: narrow scopes
}
```

**Response:**
```json
{
  "access_token": "c2m_stk_xyz789...",
  "token_type": "Bearer",
  "expires_in": 900,
  "expires_at": "2024-01-15T10:45:00Z",
  "token_id": "stk_xyz789"
}
```

### 3. POST /auth/tokens/{tokenId}/revoke

Revokes a token (both long-term and short-term).

**Request:**
```http
POST /auth/tokens/tok_abc123/revoke
Authorization: Bearer {token-with-revoke-permission}
```

**Response:**
```http
204 No Content
```

## Implementation Examples

### Node.js/Express with Cognito

```javascript
const express = require('express');
const jwt = require('jsonwebtoken');
const AWS = require('aws-sdk');
const crypto = require('crypto');

const cognito = new AWS.CognitoIdentityServiceProvider();
const app = express();

// Token storage (use Redis/DynamoDB in production)
const tokenStore = new Map();

// POST /auth/tokens/long
app.post('/auth/tokens/long', async (req, res) => {
  try {
    const { client_id, client_secret, scopes, ttl_seconds } = req.body;
    
    // 1. Validate client credentials
    const client = await validateClient(client_id, client_secret);
    if (!client) {
      return res.status(401).json({ error: 'Invalid credentials' });
    }
    
    // 2. Get token from Cognito (internal)
    const cognitoToken = await getCognitoToken(client_id, client_secret);
    
    // 3. Create your own long-term token
    const tokenId = `tok_${crypto.randomBytes(16).toString('hex')}`;
    const expiresIn = ttl_seconds || 2592000; // 30 days default
    const expiresAt = new Date(Date.now() + expiresIn * 1000);
    
    const tokenData = {
      jti: tokenId,
      sub: client_id,
      customer_id: client.customer_id,
      scopes: scopes || client.default_scopes,
      type: 'long_term',
      expires_at: expiresAt,
      cognito_token: encrypt(cognitoToken) // Store encrypted
    };
    
    // 4. Generate JWT
    const token = jwt.sign(
      {
        jti: tokenId,
        sub: client_id,
        customer_id: client.customer_id,
        scopes: tokenData.scopes,
        type: 'long_term'
      },
      process.env.JWT_SECRET,
      { expiresIn: `${expiresIn}s` }
    );
    
    // 5. Store token metadata
    tokenStore.set(tokenId, tokenData);
    
    // 6. Return response
    res.status(201).json({
      access_token: token,
      token_type: 'Bearer',
      expires_in: expiresIn,
      expires_at: expiresAt.toISOString(),
      token_id: tokenId,
      scopes: tokenData.scopes
    });
    
  } catch (error) {
    console.error('Token issuance failed:', error);
    res.status(500).json({ error: 'Token issuance failed' });
  }
});

// POST /auth/tokens/short
app.post('/auth/tokens/short', authenticateLongTermToken, async (req, res) => {
  try {
    const longTermToken = req.auth;
    const { scopes } = req.body;
    
    // 1. Create short-term token
    const tokenId = `stk_${crypto.randomBytes(16).toString('hex')}`;
    const expiresIn = 900; // 15 minutes
    const expiresAt = new Date(Date.now() + expiresIn * 1000);
    
    // 2. Narrow scopes if requested
    const tokenScopes = scopes || longTermToken.scopes.filter(s => s !== 'tokens:revoke');
    
    const tokenData = {
      jti: tokenId,
      sub: longTermToken.sub,
      customer_id: longTermToken.customer_id,
      scopes: tokenScopes,
      type: 'short_term',
      parent_token: longTermToken.jti,
      expires_at: expiresAt
    };
    
    // 3. Generate JWT
    const token = jwt.sign(
      {
        jti: tokenId,
        sub: longTermToken.sub,
        customer_id: longTermToken.customer_id,
        scopes: tokenScopes,
        type: 'short_term'
      },
      process.env.JWT_SECRET,
      { expiresIn: `${expiresIn}s` }
    );
    
    // 4. Store token metadata
    tokenStore.set(tokenId, tokenData);
    
    // 5. Return response
    res.status(201).json({
      access_token: token,
      token_type: 'Bearer',
      expires_in: expiresIn,
      expires_at: expiresAt.toISOString(),
      token_id: tokenId
    });
    
  } catch (error) {
    console.error('Short token issuance failed:', error);
    res.status(500).json({ error: 'Token issuance failed' });
  }
});

// POST /auth/tokens/:tokenId/revoke
app.post('/auth/tokens/:tokenId/revoke', authenticateAnyToken, async (req, res) => {
  try {
    const { tokenId } = req.params;
    const requestingToken = req.auth;
    
    // 1. Check permissions
    if (!requestingToken.scopes.includes('tokens:revoke')) {
      return res.status(403).json({ error: 'Insufficient permissions' });
    }
    
    // 2. Get token to revoke
    const tokenToRevoke = tokenStore.get(tokenId);
    if (!tokenToRevoke) {
      // Already revoked or doesn't exist - idempotent
      return res.status(204).send();
    }
    
    // 3. Check ownership
    if (tokenToRevoke.customer_id !== requestingToken.customer_id) {
      return res.status(403).json({ error: 'Cannot revoke other customer tokens' });
    }
    
    // 4. Revoke token
    tokenStore.delete(tokenId);
    
    // 5. If it's a long-term token, revoke all child short-term tokens
    if (tokenToRevoke.type === 'long_term') {
      for (const [id, token] of tokenStore.entries()) {
        if (token.parent_token === tokenId) {
          tokenStore.delete(id);
        }
      }
    }
    
    res.status(204).send();
    
  } catch (error) {
    console.error('Token revocation failed:', error);
    res.status(500).json({ error: 'Token revocation failed' });
  }
});

// Helper: Validate client credentials
async function validateClient(clientId, clientSecret) {
  // In production, look up from database
  const clients = {
    'c2m_client_123': {
      secret: 'hashed-secret',
      customer_id: 'CUST-ABC-123',
      default_scopes: ['jobs:submit', 'templates:read', 'tokens:revoke']
    }
  };
  
  const client = clients[clientId];
  if (!client || !validateSecret(clientSecret, client.secret)) {
    return null;
  }
  
  return client;
}

// Helper: Get token from Cognito (or other provider)
async function getCognitoToken(clientId, clientSecret) {
  // This is where you integrate with your auth provider
  // For Cognito:
  const params = {
    AuthFlow: 'ADMIN_NO_SRP_AUTH',
    ClientId: process.env.COGNITO_CLIENT_ID,
    UserPoolId: process.env.COGNITO_USER_POOL_ID,
    AuthParameters: {
      USERNAME: clientId,
      PASSWORD: clientSecret
    }
  };
  
  const result = await cognito.adminInitiateAuth(params).promise();
  return result.AuthenticationResult.IdToken;
}

// Middleware: Authenticate long-term token
function authenticateLongTermToken(req, res, next) {
  try {
    const authHeader = req.headers.authorization;
    if (!authHeader?.startsWith('Bearer ')) {
      return res.status(401).json({ error: 'Missing bearer token' });
    }
    
    const token = authHeader.slice(7);
    const decoded = jwt.verify(token, process.env.JWT_SECRET);
    
    if (decoded.type !== 'long_term') {
      return res.status(401).json({ error: 'Long-term token required' });
    }
    
    // Check if token is revoked
    if (!tokenStore.has(decoded.jti)) {
      return res.status(401).json({ error: 'Token revoked' });
    }
    
    req.auth = decoded;
    next();
  } catch (error) {
    res.status(401).json({ error: 'Invalid token' });
  }
}
```

### Python/FastAPI Implementation

```python
from fastapi import FastAPI, HTTPException, Depends, Header
from datetime import datetime, timedelta
import jwt
import secrets
from typing import Optional, List
import boto3

app = FastAPI()
cognito = boto3.client('cognito-idp')

# Token storage (use Redis/DynamoDB in production)
token_store = {}

@app.post("/auth/tokens/long")
async def issue_long_term_token(
    client_id: str,
    client_secret: str,
    scopes: List[str] = ["jobs:submit", "templates:read"],
    ttl_seconds: int = 2592000
):
    # 1. Validate client
    client = await validate_client(client_id, client_secret)
    if not client:
        raise HTTPException(status_code=401, detail="Invalid credentials")
    
    # 2. Get Cognito token (internal)
    cognito_token = await get_cognito_token(client_id, client_secret)
    
    # 3. Create token
    token_id = f"tok_{secrets.token_hex(16)}"
    expires_at = datetime.utcnow() + timedelta(seconds=ttl_seconds)
    
    token_data = {
        "jti": token_id,
        "sub": client_id,
        "customer_id": client["customer_id"],
        "scopes": scopes,
        "type": "long_term",
        "exp": expires_at.timestamp()
    }
    
    # 4. Generate JWT
    token = jwt.encode(
        token_data,
        settings.JWT_SECRET,
        algorithm="HS256"
    )
    
    # 5. Store token
    token_store[token_id] = {
        **token_data,
        "cognito_token": encrypt(cognito_token)
    }
    
    return {
        "access_token": token,
        "token_type": "Bearer",
        "expires_in": ttl_seconds,
        "expires_at": expires_at.isoformat(),
        "token_id": token_id,
        "scopes": scopes
    }

@app.post("/auth/tokens/short")
async def issue_short_term_token(
    authorization: str = Header(...),
    scopes: Optional[List[str]] = None
):
    # 1. Validate long-term token
    long_term_token = await validate_long_term_token(authorization)
    
    # 2. Create short-term token
    token_id = f"stk_{secrets.token_hex(16)}"
    expires_at = datetime.utcnow() + timedelta(minutes=15)
    
    # 3. Narrow scopes
    token_scopes = scopes or [s for s in long_term_token["scopes"] if s != "tokens:revoke"]
    
    token_data = {
        "jti": token_id,
        "sub": long_term_token["sub"],
        "customer_id": long_term_token["customer_id"],
        "scopes": token_scopes,
        "type": "short_term",
        "parent_token": long_term_token["jti"],
        "exp": expires_at.timestamp()
    }
    
    # 4. Generate JWT
    token = jwt.encode(
        token_data,
        settings.JWT_SECRET,
        algorithm="HS256"
    )
    
    # 5. Store token
    token_store[token_id] = token_data
    
    return {
        "access_token": token,
        "token_type": "Bearer",
        "expires_in": 900,
        "expires_at": expires_at.isoformat(),
        "token_id": token_id
    }
```

## Best Practices

### 1. Token Storage
- Use persistent storage (Redis, DynamoDB) for production
- Store tokens encrypted at rest
- Implement TTL-based cleanup

### 2. Security
- Validate client credentials against secure storage
- Use strong JWT secrets (rotate regularly)
- Implement rate limiting on auth endpoints
- Log all authentication events

### 3. Customer Isolation
- Always include customer_id in tokens
- Validate customer context on every request
- Prevent cross-customer token usage

### 4. Token Hierarchy
- Long-term tokens can create short-term tokens
- Revoking long-term token revokes all children
- Track parent-child relationships

### 5. Monitoring
- Track token issuance rates
- Monitor failed authentication attempts
- Alert on unusual patterns

## Testing the Endpoints

### With cURL
```bash
# Get long-term token
LONG_TOKEN=$(curl -X POST http://localhost:4010/auth/tokens/long \
  -H "Content-Type: application/json" \
  -H "X-Client-Id: c2m_client_123" \
  -d '{
    "grant_type": "client_credentials",
    "client_id": "c2m_client_123",
    "client_secret": "test-secret",
    "scopes": ["jobs:submit", "templates:read"],
    "ttl_seconds": 2592000
  }' | jq -r '.access_token')

# Get short-term token
SHORT_TOKEN=$(curl -X POST http://localhost:4010/auth/tokens/short \
  -H "Authorization: Bearer $LONG_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"scopes": ["jobs:submit"]}' | jq -r '.access_token')

# Use short-term token for API call
curl -X POST http://localhost:4010/jobs/submit/single/doc \
  -H "Authorization: Bearer $SHORT_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{...}'
```

## Migration Path

To migrate from direct auth provider (Cognito) to API endpoints:

1. Implement these endpoints in your API
2. Update Postman pre-request script to use endpoints
3. Gradually migrate clients
4. Monitor both paths during transition
5. Deprecate direct auth provider access