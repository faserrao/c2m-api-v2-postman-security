# C2M API V2 Authentication Flow - Complete Guide

## Table of Contents
1. [Overview](#overview)
2. [Phase 1: AWS Infrastructure Deployment](#phase-1-aws-infrastructure-deployment)
3. [Phase 2: Runtime Service Configuration](#phase-2-runtime-service-configuration)
4. [Phase 3: Client Authentication Flow](#phase-3-client-authentication-flow)
5. [Phase 4: API Request Flow](#phase-4-api-request-flow)
6. [Service Interaction Diagrams](#service-interaction-diagrams)
7. [Troubleshooting Guide](#troubleshooting-guide)

## Overview

The C2M API V2 uses a sophisticated two-tier JWT authentication system built on AWS services. This document provides a complete walkthrough from infrastructure deployment to client API calls.

### Architecture Components
- **AWS CDK**: Infrastructure as Code for deployment
- **API Gateway**: REST API endpoint management
- **Lambda Functions**: Serverless compute for auth logic
- **Cognito User Pool**: User authentication and management
- **DynamoDB**: Token metadata and revocation tracking
- **Secrets Manager**: Secure credential storage
- **CloudWatch**: Logging and monitoring
- **WAF (Optional)**: Web Application Firewall for protection

## Phase 1: AWS Infrastructure Deployment

### Step 1: Environment Setup

```bash
# Clone the repository
cd /path/to/c2m-api-v2-security/cognito-auth-app

# Install dependencies
npm install

# Configure environment
cp .env.example .env
# Edit .env with your AWS account ID and preferences

# Set up AWS credentials
aws configure --profile your-profile-name
export AWS_PROFILE=your-profile-name
```

### Step 2: CDK Bootstrap (First Time Only)

```bash
# Bootstrap CDK in your AWS account/region
npm run cdk:bootstrap

# This creates:
# - S3 bucket for CDK assets
# - IAM roles for deployment
# - CloudFormation stack: CDKToolkit
```

### Step 3: Deploy Infrastructure

```bash
# Deploy the stack
npm run deploy

# This executes:
# 1. TypeScript compilation
# 2. CDK synthesis (creates CloudFormation template)
# 3. CloudFormation deployment
```

### What Gets Created

#### 3.1 Secrets Manager Resources
```
- c2m-api/{environment}/client-secrets
  └── Stores client credentials for authentication
- c2m-api/{environment}/jwt-signing-key
  └── RSA key pair for signing JWT tokens
```

#### 3.2 Cognito Resources
```
- User Pool: c2m-api-users-{environment}
  └── Custom attributes: client_id, token_type, ttl_seconds
  └── Password policy enforced
  └── No email/SMS (service accounts only)
- App Client: c2m-api-client-{environment}
  └── ALLOW_ADMIN_USER_PASSWORD_AUTH flow
  └── No client secret (managed programmatically)
```

#### 3.3 DynamoDB Table
```
- Table: c2m-token-store-{environment}
  └── Partition Key: tokenId (String)
  └── TTL attribute: ttl
  └── Encryption: AWS managed
  └── Stores: token metadata, revocation status
```

#### 3.4 Lambda Functions
```
- issueLongToken
  └── Runtime: Node.js 20.x
  └── Memory: 512 MB
  └── Timeout: 30 seconds
  └── IAM permissions: Cognito, Secrets, DynamoDB

- issueShortToken
  └── Same specs as above
  └── Additional: JWT signing permissions

- revokeToken
  └── Same specs as above
  └── Updates token status in DynamoDB

- jwtAuthorizer
  └── Custom authorizer for API Gateway
  └── Validates both Cognito and custom JWTs
  └── 5-minute result caching
```

#### 3.5 API Gateway
```
- REST API: c2m-auth-api-{environment}
  └── Stage: {environment}
  └── Throttling: 1000 req/s, burst 2000
  └── CORS enabled
  └── CloudWatch logging enabled
  
Endpoints:
- POST /auth/tokens/long
  └── No authorization required
  └── Integration: issueLongToken Lambda
  
- POST /auth/tokens/short
  └── Authorization: JWT (long token)
  └── Integration: issueShortToken Lambda
  
- POST /auth/tokens/{tokenId}/revoke
  └── Authorization: JWT
  └── Integration: revokeToken Lambda
```

#### 3.6 CloudWatch Resources
```
- Log Groups (90-day retention):
  └── /aws/lambda/issueLongToken-{environment}
  └── /aws/lambda/issueShortToken-{environment}
  └── /aws/lambda/revokeToken-{environment}
  └── /aws/lambda/jwtAuthorizer-{environment}
  └── /aws/apigateway/{api-id}/{environment}

- Metrics Dashboard: C2MAuthDashboard-{environment}
  └── API call counts
  └── Lambda duration/errors
  └── Token issuance rates
  
- Alarms (if email configured):
  └── High error rates
  └── Throttling detection
  └── Lambda timeouts
```

#### 3.7 WAF Rules (Optional)
```
If ENABLE_WAF=true:
- Rate limiting rule: 10 req/min per IP on /auth/tokens/long
- SQL injection protection
- Cross-site scripting protection
- Geographic restrictions (configurable)
```

### Step 4: Post-Deployment Configuration

```bash
# Get API Gateway URL from CloudFormation outputs
aws cloudformation describe-stacks \
  --stack-name C2MCognitoAuthStack-dev \
  --query 'Stacks[0].Outputs[?OutputKey==`ApiUrl`].OutputValue' \
  --output text

# Outputs: https://abc123xyz.execute-api.us-east-1.amazonaws.com/dev
```

## Phase 2: Runtime Service Configuration

### Initial Secrets Setup

When first deployed, AWS Secrets Manager needs to be populated with client credentials:

```bash
# Example: Add a client to Secrets Manager
aws secretsmanager put-secret-value \
  --secret-id c2m-api/dev/client-secrets \
  --secret-string '{
    "client-123": {
      "client_id": "client-123",
      "client_secret": "super-secret-password-here",
      "name": "Test Client",
      "scopes": ["jobs:submit", "templates:read"]
    }
  }'
```

### JWT Signing Key Generation

The CDK automatically generates an RSA key pair for JWT signing:
- Algorithm: RS256
- Key size: 2048 bits
- Stored in: Secrets Manager
- Rotation: Manual (recommended: 90 days)

## Phase 3: Client Authentication Flow

### Step 1: Client Obtains Long-Term Token

**Request:**
```http
POST https://api-gateway-url/dev/auth/tokens/long
Content-Type: application/json
X-Client-Id: client-123

{
  "grant_type": "client_credentials",
  "client_id": "client-123",
  "client_secret": "super-secret-password-here",
  "scopes": ["jobs:submit", "templates:read", "tokens:revoke"],
  "ttl_seconds": 2592000  // 30 days
}
```

**What Happens:**

1. **API Gateway receives request**
   - No authorization required (public endpoint)
   - Request validation against schema
   - Rate limiting check (if WAF enabled)

2. **Lambda: issueLongToken executes**
   ```
   a. Retrieve client secrets from Secrets Manager
   b. Validate client_id and client_secret
   c. Check if Cognito user exists:
      - If not: Create user with AdminCreateUser
      - Set custom attributes (client_id, ttl)
   d. Authenticate with AdminInitiateAuth
   e. Store token metadata in DynamoDB:
      - tokenId: Unique identifier
      - clientId: client-123
      - tokenType: "long"
      - issuedAt: timestamp
      - expiresAt: timestamp + TTL
      - status: "active"
   f. Return Cognito refresh token as long-term token
   ```

**Response:**
```json
{
  "access_token": "eyJraWQiOiJDb2duaXRvLVJlZnJlc2hUb2tlbi4uLg==",
  "token_type": "Bearer",
  "expires_in": 2592000,
  "expires_at": "2024-02-29T12:00:00Z",
  "token_id": "tok_1234567890abcdef",
  "scopes": ["jobs:submit", "templates:read", "tokens:revoke"]
}
```

### Step 2: Client Exchanges for Short-Term Token

**Request:**
```http
POST https://api-gateway-url/dev/auth/tokens/short
Authorization: Bearer eyJraWQiOiJDb2duaXRvLVJlZnJlc2hUb2tlbi4uLg==
Content-Type: application/json

{
  "scopes": ["jobs:submit"]  // Narrowed scope
}
```

**What Happens:**

1. **API Gateway authorization**
   ```
   a. Extract Bearer token from Authorization header
   b. Invoke jwtAuthorizer Lambda
   c. Authorizer validates token:
      - Check if Cognito token format
      - Verify with Cognito User Pool
      - Check revocation in DynamoDB
      - Generate IAM policy: Allow
   d. Cache authorization result (5 minutes)
   e. Pass user context to Lambda
   ```

2. **Lambda: issueShortToken executes**
   ```
   a. Receive user context from authorizer
   b. Retrieve JWT signing key from Secrets Manager
   c. Generate custom JWT:
      - Header: { "alg": "RS256", "typ": "JWT" }
      - Payload: {
          "sub": "client-123",
          "iss": "c2m-api",
          "aud": "c2m-api",
          "exp": now + 900,  // 15 minutes
          "iat": now,
          "jti": "tok_short_xyz123",
          "scopes": ["jobs:submit"],
          "token_use": "access"
        }
      - Signature: RSA-SHA256
   d. Store in DynamoDB with TTL
   e. Return signed JWT
   ```

**Response:**
```json
{
  "access_token": "eyJhbGciOiJSUzI1NiIsInR5cCI6IkpXVCJ9...",
  "token_type": "Bearer",
  "expires_in": 900,
  "expires_at": "2024-01-29T10:15:00Z",
  "token_id": "tok_short_xyz123",
  "scopes": ["jobs:submit"]
}
```

## Phase 4: API Request Flow

### Making Authenticated API Calls

**Client Request (e.g., Postman):**
```http
POST https://c2m-api.example.com/jobs
Authorization: Bearer eyJhbGciOiJSUzI1NiIsInR5cCI6IkpXVCJ9...
Content-Type: application/json

{
  "template": "single-doc",
  "data": { ... }
}
```

**Authorization Flow:**

1. **C2M API Gateway**
   - Configured with same JWT authorizer
   - Validates short-term token
   - Checks scopes match endpoint requirements

2. **Token Validation Process**
   ```
   a. Parse JWT and extract claims
   b. Verify signature with public key
   c. Check expiration (exp claim)
   d. Verify issuer (iss) and audience (aud)
   e. Check token not revoked in DynamoDB
   f. Validate required scopes
   g. Generate IAM policy and user context
   ```

3. **Backend Lambda/Service**
   - Receives validated user context
   - Processes API request
   - Returns response

### Token Revocation Flow

**Request:**
```http
POST https://api-gateway-url/dev/auth/tokens/tok_short_xyz123/revoke
Authorization: Bearer eyJhbGciOiJSUzI1NiIsInR5cCI6IkpXVCJ9...
```

**Process:**
1. Authorizer validates the bearer token
2. Lambda updates DynamoDB: `status: "revoked"`
3. Future requests with this token fail authorization
4. Response: 204 No Content

## Service Interaction Diagrams

### Authentication Flow Sequence

```mermaid
sequenceDiagram
    participant C as Client
    participant AG as API Gateway
    participant LA as Lambda Auth
    participant SM as Secrets Manager
    participant COG as Cognito
    participant DB as DynamoDB
    
    C->>AG: POST /auth/tokens/long
    AG->>LA: Invoke issueLongToken
    LA->>SM: Get client secrets
    SM-->>LA: Return secrets
    LA->>COG: AdminInitiateAuth
    COG-->>LA: Return tokens
    LA->>DB: Store token metadata
    LA-->>AG: Return long token
    AG-->>C: 201 Created
    
    C->>AG: POST /auth/tokens/short
    AG->>LA: Authorize with JWT
    LA->>COG: Verify token
    LA->>DB: Check revocation
    LA-->>AG: Allow + context
    AG->>LA: Invoke issueShortToken
    LA->>SM: Get signing key
    LA->>DB: Store token metadata
    LA-->>AG: Return short token
    AG-->>C: 201 Created
```

### API Request Flow

```mermaid
sequenceDiagram
    participant C as Client
    participant API as C2M API
    participant AUTH as JWT Authorizer
    participant DB as DynamoDB
    participant SVC as Backend Service
    
    C->>API: API Request + Bearer Token
    API->>AUTH: Validate JWT
    AUTH->>AUTH: Verify signature
    AUTH->>DB: Check revocation
    AUTH-->>API: IAM Policy + Context
    API->>SVC: Forward request
    SVC-->>API: Process & respond
    API-->>C: API Response
```

## Troubleshooting Guide

### Common Issues and Solutions

#### 1. "Invalid client credentials" Error
- **Check**: Client ID/secret in Secrets Manager
- **Verify**: Correct environment (dev/staging/prod)
- **Solution**: Update secrets or use correct credentials

#### 2. "Token expired" Error
- **Check**: Token expiration time
- **Solution**: Refresh tokens before expiry
- **Note**: Short tokens: 15 min, Long tokens: 30-90 days

#### 3. "Unauthorized" on API calls
- **Check**: Authorization header format
- **Verify**: Token not revoked
- **Solution**: Use fresh short-term token

#### 4. Rate Limiting (429 Too Many Requests)
- **Check**: Request frequency
- **Solution**: Implement exponential backoff
- **Note**: Limits: 10/min for auth, 60/min for API

#### 5. CORS Issues
- **Check**: Origin header in request
- **Verify**: CORS configuration in API Gateway
- **Solution**: Ensure client domain is allowed

### Monitoring and Debugging

#### CloudWatch Logs
```bash
# View Lambda logs
aws logs tail /aws/lambda/issueLongToken-dev --follow

# Search for errors
aws logs filter-log-events \
  --log-group-name /aws/lambda/issueShortToken-dev \
  --filter-pattern "ERROR"
```

#### DynamoDB Token Status
```bash
# Check token status
aws dynamodb get-item \
  --table-name c2m-token-store-dev \
  --key '{"tokenId": {"S": "tok_1234567890abcdef"}}'
```

#### API Gateway Logs
- Request ID tracking
- Integration latency metrics
- Authorization cache hits/misses

### Security Best Practices

1. **Credential Rotation**
   - Rotate client secrets quarterly
   - Update JWT signing keys every 90 days
   - Use AWS Secrets Manager rotation

2. **Token Management**
   - Keep long tokens secure (like passwords)
   - Use short tokens for API calls only
   - Implement token refresh logic

3. **Monitoring**
   - Set up CloudWatch alarms
   - Monitor failed auth attempts
   - Track token usage patterns

4. **Network Security**
   - Always use HTTPS
   - Implement IP allowlisting if needed
   - Use WAF for additional protection

## Conclusion

This authentication system provides a secure, scalable solution for the C2M API with:
- Two-tier token system for enhanced security
- Fully managed AWS services
- Automatic scaling and high availability
- Comprehensive audit logging
- Easy integration with existing applications

For additional support or questions, consult the main README.md or contact the security team.