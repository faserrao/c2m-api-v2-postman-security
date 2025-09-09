# C2M Authentication API Testing Guide

## Overview

This document provides a comprehensive guide to the C2M API v2 authentication system, including detailed API flows, testing results, and architectural notes.

## System Architecture

The C2M authentication system implements a two-tier token approach:
- **Long-lived tokens (30 days)**: Cognito refresh tokens for extended authentication
- **Short-lived tokens (15 minutes)**: Custom JWT tokens for API access with specific scopes

### Key Components
- **AWS Cognito User Pool**: User management and long token generation
- **AWS Lambda Functions**: Handle authentication logic
- **AWS API Gateway**: REST API endpoints with JWT authorization
- **Amazon DynamoDB**: Token metadata storage and revocation tracking
- **AWS Secrets Manager**: Client credentials and JWT signing keys

## API Endpoints

### 1. POST /auth/tokens/long - Issue Long-term Token

**Purpose**: Authenticate client and issue a long-lived token (30 days)

**Request**:
```bash
POST https://j0dos52r5e.execute-api.us-east-1.amazonaws.com/dev/auth/tokens/long
Content-Type: application/json

{
  "grant_type": "client_credentials",
  "client_id": "test-client-123",
  "client_secret": "super-secret-password-123",
  "ttl_seconds": 2592000  // Optional, defaults to 30 days
}
```

**Response**:
```json
{
  "token_type": "Bearer",
  "access_token": "eyJjdHkiOiJKV1QiLCJlbmMiOiJBMjU2R0NNIiwiYWxnIjoiUlNBLU9BRVAifQ...",
  "expires_in": 2592000,
  "expires_at": "2025-10-05T01:27:40.939Z",
  "token_id": "ltk_df9e60da651d481d96c105dd99d39011"
}
```

**Flow**:
1. API Gateway receives request (no authorization required)
2. Lambda validates client credentials against AWS Secrets Manager
3. Creates a service user in Cognito User Pool (if not exists)
4. Authenticates user with Cognito using `AdminInitiateAuth`
5. Stores token metadata in DynamoDB with TTL
6. Updates Cognito user attributes with token ID
7. Returns Cognito refresh token as the long-lived token

**Testing Result**: ✅ Working

### 2. POST /auth/tokens/short - Exchange for Short-term Token

**Purpose**: Exchange a long-lived token for a short-lived JWT with specific scopes

**Request**:
```bash
POST https://j0dos52r5e.execute-api.us-east-1.amazonaws.com/dev/auth/tokens/short
Authorization: Bearer {long_token}
Content-Type: application/json

{
  "scopes": ["jobs:submit", "templates:read"]  // Optional
}
```

**Response**:
```json
{
  "token_type": "Bearer",
  "access_token": "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...",
  "expires_in": 900,
  "expires_at": "2025-09-05T02:08:13.019Z",
  "token_id": "stk_5c07f67d25154c5698524bcaf26c858c",
  "scopes": ["jobs:submit", "templates:read"]
}
```

**Flow**:
1. API Gateway receives request (no JWT authorization on this endpoint)
2. Lambda extracts the long token from Authorization header
3. Validates the long token by looking up active tokens in DynamoDB
   - Note: Currently uses table scan as a workaround - not scalable
4. Retrieves user information and validates token status
5. Generates a new short-term JWT token with:
   - User identity (sub claim)
   - Client ID
   - Token ID
   - Parent token ID (reference to long token)
   - Requested scopes
   - 15-minute expiration
6. Stores short token metadata in DynamoDB
7. Returns the signed JWT token

**JWT Payload Structure**:
```json
{
  "sub": "svc_test-client-123_5e55be99-d15a-49eb-ac03-4ff1fb7a3870",
  "client_id": "test-client-123",
  "token_id": "stk_5c07f67d25154c5698524bcaf26c858c",
  "token_type": "short",
  "parent_token_id": "ltk_43c7a6cb2ac34a6595bd9c8a4bba2cd8",
  "scopes": ["jobs:submit", "templates:read"],
  "iat": 1757037192,
  "exp": 1757038092,
  "aud": "c2m-api-clients",
  "iss": "c2m-api-v2",
  "jti": "stk_5c07f67d25154c5698524bcaf26c858c"
}
```

**Testing Result**: ✅ Working

### 3. POST /auth/tokens/{tokenId}/revoke - Revoke Token

**Purpose**: Revoke an active token (long or short)

**Request**:
```bash
POST https://j0dos52r5e.execute-api.us-east-1.amazonaws.com/dev/auth/tokens/{tokenId}/revoke
Authorization: Bearer {short_token}
Content-Type: application/json
```

**Response**:
```json
{
  "status": "revoked",
  "token_id": "stk_5c07f67d25154c5698524bcaf26c858c"
}
```

**Flow**:
1. API Gateway receives request
2. JWT Authorizer Lambda validates the bearer token:
   - For custom JWTs: Verifies signature and checks revocation in DynamoDB
   - For Cognito tokens: Currently allows without revocation check
3. If authorized, forwards to revoke token Lambda
4. Lambda updates token status to "REVOKED" in DynamoDB
5. Sets revocation timestamp and who revoked it
6. Returns confirmation

**Testing Result**: ✅ Working

## JWT Authorization Flow

For protected endpoints (like /revoke), the JWT authorizer:

1. Extracts token from Authorization header
2. Attempts to verify as Cognito token first
3. If not Cognito, verifies as custom JWT
4. For custom JWTs:
   - Validates signature (currently using hardcoded key)
   - Extracts token ID from payload
   - Checks revocation status in DynamoDB
   - Denies access if token is revoked or expired
5. Generates IAM policy to allow/deny API access
6. Passes user context to the target Lambda function

## Security Considerations

### Current Implementation
- Client credentials stored in AWS Secrets Manager
- Token metadata stored in DynamoDB with TTL for automatic cleanup
- JWT tokens signed with HS256 (symmetric key)
- Token revocation tracked in real-time
- Service users created in Cognito are isolated per client

### Known Limitations
1. **JWT Signing Key**: Currently hardcoded as "temporary-signing-key" - should use AWS Secrets Manager
2. **Token Validation**: Short token endpoint uses table scan to find active tokens (not scalable)
3. **Cognito Token Format**: Cognito returns encrypted JWE tokens that cannot be validated outside AWS
4. **Token Mapping**: No direct mapping between Cognito refresh tokens and our token IDs
5. **Revocation Check**: Cognito tokens bypass revocation check in the authorizer

## Testing with Postman

### Setting Up Postman Collection

1. **Create a new Collection** named "C2M Auth API"
2. **Add Collection Variables**:
   - `baseUrl`: `https://j0dos52r5e.execute-api.us-east-1.amazonaws.com/dev`
   - `clientId`: `test-client-123`
   - `clientSecret`: `super-secret-password-123`
   - `longToken`: (will be set by script)
   - `shortToken`: (will be set by script)
   - `tokenId`: (will be set by script)

### 1. Get Long Token Request

**Configuration**:
- Method: `POST`
- URL: `{{baseUrl}}/auth/tokens/long`
- Headers:
  - `Content-Type`: `application/json`
- Body (raw JSON):
```json
{
    "grant_type": "client_credentials",
    "client_id": "{{clientId}}",
    "client_secret": "{{clientSecret}}"
}
```

**Tests Script** (to save the token):
```javascript
if (pm.response.code === 201) {
    const response = pm.response.json();
    pm.collectionVariables.set("longToken", response.access_token);
    pm.collectionVariables.set("longTokenId", response.token_id);
    console.log("Long token saved:", response.token_id);
}
```

### 2. Exchange for Short Token Request

**Configuration**:
- Method: `POST`
- URL: `{{baseUrl}}/auth/tokens/short`
- Headers:
  - `Authorization`: `Bearer {{longToken}}`
  - `Content-Type`: `application/json`
- Body (raw JSON):
```json
{
    "scopes": ["jobs:submit", "templates:read"]
}
```

**Tests Script** (to save the short token):
```javascript
if (pm.response.code === 201) {
    const response = pm.response.json();
    pm.collectionVariables.set("shortToken", response.access_token);
    pm.collectionVariables.set("shortTokenId", response.token_id);
    console.log("Short token saved:", response.token_id);
    
    // Decode and log the JWT payload
    const payload = JSON.parse(atob(response.access_token.split('.')[1]));
    console.log("JWT Payload:", payload);
}
```

### 3. Revoke Token Request

**Configuration**:
- Method: `POST`
- URL: `{{baseUrl}}/auth/tokens/{{shortTokenId}}/revoke`
- Headers:
  - `Authorization`: `Bearer {{shortToken}}`
  - `Content-Type`: `application/json`
- Body: none (or empty JSON `{}`)

**Tests Script**:
```javascript
if (pm.response.code === 200) {
    console.log("Token revoked successfully");
}
```

### Postman Pre-request Script Integration

To integrate with the C2M API Postman collection's existing pre-request scripts, you can add this authentication flow:

**Collection Pre-request Script**:
```javascript
// Check if we have a valid short token
const shortToken = pm.collectionVariables.get("shortToken");
const tokenExpiry = pm.collectionVariables.get("tokenExpiry");

if (!shortToken || !tokenExpiry || new Date(tokenExpiry) <= new Date()) {
    console.log("Token expired or missing, getting new tokens...");
    
    // First, get long token
    const longTokenRequest = {
        url: pm.collectionVariables.get("baseUrl") + "/auth/tokens/long",
        method: 'POST',
        header: {
            'Content-Type': 'application/json'
        },
        body: {
            mode: 'raw',
            raw: JSON.stringify({
                grant_type: "client_credentials",
                client_id: pm.collectionVariables.get("clientId"),
                client_secret: pm.collectionVariables.get("clientSecret")
            })
        }
    };
    
    pm.sendRequest(longTokenRequest, (err, res) => {
        if (err || res.code !== 201) {
            console.error("Failed to get long token:", err || res.code);
            return;
        }
        
        const longTokenResponse = res.json();
        pm.collectionVariables.set("longToken", longTokenResponse.access_token);
        
        // Now get short token
        const shortTokenRequest = {
            url: pm.collectionVariables.get("baseUrl") + "/auth/tokens/short",
            method: 'POST',
            header: {
                'Authorization': 'Bearer ' + longTokenResponse.access_token,
                'Content-Type': 'application/json'
            },
            body: {
                mode: 'raw',
                raw: JSON.stringify({
                    scopes: ["jobs:submit", "templates:read"]
                })
            }
        };
        
        pm.sendRequest(shortTokenRequest, (err, res) => {
            if (err || res.code !== 201) {
                console.error("Failed to get short token:", err || res.code);
                return;
            }
            
            const shortTokenResponse = res.json();
            pm.collectionVariables.set("shortToken", shortTokenResponse.access_token);
            pm.collectionVariables.set("tokenExpiry", shortTokenResponse.expires_at);
            
            // Set the Authorization header for the actual request
            pm.request.headers.upsert({
                key: "Authorization",
                value: "Bearer " + shortTokenResponse.access_token
            });
            
            console.log("New tokens obtained successfully");
        });
    });
}
```

### Using Environment Variables

Instead of collection variables, you can use Postman environments:

1. Create a new environment called "C2M Dev"
2. Add variables:
   - `baseUrl`: `https://j0dos52r5e.execute-api.us-east-1.amazonaws.com/dev`
   - `clientId`: `test-client-123`
   - `clientSecret`: `super-secret-password-123` (set as secret type)

## Testing Commands (cURL)

### Get Long Token
```bash
curl -X POST https://j0dos52r5e.execute-api.us-east-1.amazonaws.com/dev/auth/tokens/long \
  -H "Content-Type: application/json" \
  -d '{
    "grant_type": "client_credentials",
    "client_id": "test-client-123",
    "client_secret": "super-secret-password-123"
  }'
```

### Exchange for Short Token
```bash
# First, get a long token
LONG_TOKEN=$(curl -X POST https://j0dos52r5e.execute-api.us-east-1.amazonaws.com/dev/auth/tokens/long \
  -H "Content-Type: application/json" \
  -d '{
    "grant_type": "client_credentials",
    "client_id": "test-client-123",
    "client_secret": "super-secret-password-123"
  }' -s | jq -r '.access_token')

# Then exchange for short token
curl -X POST https://j0dos52r5e.execute-api.us-east-1.amazonaws.com/dev/auth/tokens/short \
  -H "Authorization: Bearer $LONG_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"scopes": ["jobs:submit", "templates:read"]}'
```

### Revoke Token
```bash
# Use the short token to revoke itself
curl -X POST https://j0dos52r5e.execute-api.us-east-1.amazonaws.com/dev/auth/tokens/{tokenId}/revoke \
  -H "Authorization: Bearer {short_token}" \
  -H "Content-Type: application/json"
```

## Deployment Information

### Stack Outputs
- **API Endpoint**: https://j0dos52r5e.execute-api.us-east-1.amazonaws.com/dev/
- **User Pool ID**: us-east-1_udCKK3qGt
- **User Pool Client ID**: 5j4koutca64odfk6c1h9s8b1le
- **Token Table**: c2m-token-store-dev
- **Client Secrets**: arn:aws:secretsmanager:us-east-1:682033482049:secret:c2m-api/dev/client-secrets-vypH71

### Lambda Functions
- `c2m-auth-issue-long-token-dev`: Handles long token issuance
- `c2m-auth-issue-short-token-dev`: Handles short token exchange
- `c2m-auth-revoke-token-dev`: Handles token revocation
- `c2m-auth-jwt-authorizer-dev`: Validates JWT tokens for protected endpoints

## Recommendations for Production

1. **JWT Signing**: Implement proper key rotation using AWS Secrets Manager or AWS KMS
2. **Token Mapping**: Create a proper index or mapping service for Cognito tokens
3. **Rate Limiting**: Implement rate limiting using AWS WAF rules (partially configured)
4. **Monitoring**: Enable CloudWatch dashboards and alarms (partially configured)
5. **Token Storage**: Consider using Redis/ElastiCache for token metadata instead of DynamoDB scans
6. **API Keys**: Add API key requirement for additional security layer
7. **Scope Validation**: Implement proper scope validation in the JWT authorizer
8. **Token Refresh**: Implement automatic token refresh logic in client SDKs

## Conclusion

The C2M Authentication API successfully implements a two-tier token system with:
- ✅ Client credential authentication
- ✅ Long-lived token issuance (30 days)
- ✅ Short-lived JWT token exchange (15 minutes)
- ✅ Token revocation capability
- ✅ JWT-based authorization for protected endpoints

The system is functional for proof of concept and demonstrates the requested authentication architecture. With the recommended improvements, it can be made production-ready for high-scale usage.