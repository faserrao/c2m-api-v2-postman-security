# c2m-api-v2-security - Complete Repository Guide

**Repository**: c2m-api-v2-security (Authentication Service)
**Purpose**: JWT authentication infrastructure for C2M API V2 using AWS Cognito
**Last Updated**: 2025-10-08

---

## 📖 Cliff Notes - Quick Reference

### Essential Information

**Purpose**: Isolated authentication service providing JWT token management for the C2M API V2 ecosystem using AWS managed services.

**GitHub**: https://github.com/faserrao/c2m-api-v2-security (Private)

**Architecture**: Two-token JWT system
- Long-term tokens: 30-90 days (Cognito refresh tokens)
- Short-term tokens: 15 minutes (custom JWT signed with RS256)

**Deployed Stack**: C2MCognitoAuthStack-dev
**API URL**: https://j0dos52r5e.execute-api.us-east-1.amazonaws.com/dev/auth/

**Production M2M Credentials** (API Access):
- Client ID: `test-client-123`
- Client Secret: `super-secret-password-123` (AWS Secrets Manager: `c2m-api/dev/client-secrets`)

**CDK Testing Credentials** (Infrastructure Testing Only):
- Client ID: `test-client-123`
- Client Secret: `test-secret-456` (`.env` file)

**⚠️ Important**: This service provides **M2M (machine-to-machine) authentication** only. It is NOT used for Click2Endpoint user logins (see [Two User Pools Architecture](#two-user-pools-architecture) section below).

### Quick Commands

```bash
# Deploy authentication stack
cd cognito-auth-app && npm install && npx cdk deploy

# Test authentication endpoints
curl -X POST https://j0dos52r5e.execute-api.us-east-1.amazonaws.com/dev/auth/tokens/long \
  -H "Content-Type: application/json" \
  -d '{"grant_type":"client_credentials","client_id":"test-client-123","client_secret":"test-secret-456"}'

# View logs
aws logs tail /aws/lambda/issueLongToken-dev --follow

# Check token status in DynamoDB
aws dynamodb get-item --table-name c2m-token-store-dev \
  --key '{"tokenId":{"S":"tok_xxxxx"}}'
```

### Integration with Main Repo

This security repo is referenced by c2m-api-repo during:
- Postman collection builds (provides `jwt-pre-request.js` script)
- CI/CD workflows (GitHub Actions checks out this repo)
- Local development (expected at `../c2m-api-v2-security`)

### Key Files

| File | Purpose |
|------|---------|
| `cognito-auth-app/` | AWS CDK infrastructure code |
| `cognito-auth-app/lib/cognito-auth-stack.ts` | Main CDK stack definition |
| `cognito-auth-app/lambda/` | Lambda function implementations |
| `postman/scripts/jwt-auth-provider.js` | Postman pre-request script |
| `REPOSITORY_GUIDE.md` | This comprehensive guide |

---

## Table of Contents

1. [Two User Pools Architecture](#two-user-pools-architecture) ⚠️ **Important**
2. [Repository Overview](#repository-overview)
3. [Architecture & Design](#architecture--design)
4. [Authentication Flow](#authentication-flow)
5. [Deployment Guide](#deployment-guide)
6. [API Endpoints](#api-endpoints)
7. [Integration Guide](#integration-guide)
8. [Security Implementation](#security-implementation)
9. [Testing & Validation](#testing--validation)
10. [Monitoring & Operations](#monitoring--operations)
11. [Troubleshooting](#troubleshooting)
12. [Multi-Tenancy & Customer Isolation](#multi-tenancy--customer-isolation)

---

## Two User Pools Architecture

### ⚠️ Critical Clarification: This Service vs Click2Endpoint Authentication

The C2M API V2 system uses **TWO SEPARATE authentication systems** that serve different purposes. **Understanding this distinction is critical.**

---

### 1. This Service: c2m-api-v2-security (M2M Authentication)

**Purpose:** Machine-to-machine API access
**Type:** Client Credentials (OAuth2)
**Used By:**
- Postman pre-request scripts
- Generated code examples (Python, JavaScript, cURL)
- Programmatic API clients
- Frontend code generation in Click2Endpoint

**Credentials:**
- Client ID: `test-client-123`
- Client Secret: `super-secret-password-123` (AWS Secrets Manager: `c2m-api/dev/client-secrets`)

**Endpoints:**
- Base URL: `https://j0dos52r5e.execute-api.us-east-1.amazonaws.com/dev/auth/`
- Long-term token: `POST /auth/tokens/long` (30-90 days)
- Short-term token: `POST /auth/tokens/short` (15 minutes)
- Revoke token: `POST /auth/tokens/revoke`

**Architecture:**
- **NOT a Cognito User Pool** - Uses API Gateway Lambda authorizer
- Tokens stored in DynamoDB (`c2m-token-store-dev`) with TTL
- Client secrets stored in AWS Secrets Manager

---

### 2. Click2Endpoint Cognito User Pool (End-User Authentication)

**Purpose:** Interactive user login for Click2Endpoint application
**Type:** Username + Password (Standard Cognito)
**Used By:**
- Click2Endpoint React app (https://d2dodhc21bvs3s.cloudfront.net)
- End users logging into the wizard UI

**Credentials:**
| Username | Password |
|----------|----------|
| frank | TempPass123! |
| developer | TempPass123! |
| tester | TempPass123! |

**Cognito Pool:**
- Pool ID: `us-east-1_4fNSSRaag`
- Pool Name: `click2endpoint-users-dev`
- App Client ID: `70eo1uhd44j81uqgg0m8tltkbd`

**Architecture:**
- **Separate Cognito User Pool** (not managed by this repository)
- Standard Cognito authentication flow
- Managed by `click2endpoint-aws` repository

---

### Why Two Different Client Secrets?

You may encounter **TWO DIFFERENT secrets** in configuration files:

#### `super-secret-password-123` (Production M2M - This Service)
- **Purpose:** API programmatic access (M2M authentication)
- **Used in:**
  - Postman pre-request scripts
  - Frontend code generation (`VITE_DEFAULT_CLIENT_SECRET`)
  - Generated code examples
- **Storage:** AWS Secrets Manager (`c2m-api/dev/client-secrets`)
- **Authenticates to:** This service's `/auth/tokens/*` endpoints

#### `test-secret-456` (CDK Testing - This Repository)
- **Purpose:** CDK stack testing and validation ONLY
- **Used in:**
  - `.env` file in `cognito-auth-app/`
  - `TEST_CLIENT_SECRET` environment variable
  - Local development testing
- **Storage:** `.env` file (gitignored)
- **NOT used by:** Frontend, Postman, or production code

**Important:** These are intentionally different and serve completely separate purposes.

---

### Authentication Flow Comparison

```
┌─────────────────────────────────────────────────────────────┐
│  M2M Authentication (This Service)                          │
│                                                             │
│  Client → POST /auth/tokens/long                           │
│           (client_id + client_secret)                       │
│           ↓                                                  │
│           Long-term Token (30-90 days) → DynamoDB           │
│           ↓                                                  │
│           POST /auth/tokens/short                           │
│           (with long-term token)                            │
│           ↓                                                  │
│           Short-term Token (15 min) → Use for API calls    │
└─────────────────────────────────────────────────────────────┘

┌─────────────────────────────────────────────────────────────┐
│  Click2Endpoint User Login (Separate System)               │
│                                                             │
│  User → Cognito User Pool (us-east-1_4fNSSRaag)           │
│         (username + password: frank / TempPass123!)         │
│         ↓                                                    │
│         Access/ID/Refresh Tokens                            │
│         ↓                                                    │
│         Click2Endpoint React App                            │
└─────────────────────────────────────────────────────────────┘
```

---

### Common Confusion Points

1. **"Why doesn't my Click2Endpoint password work in Postman?"**
   - Click2Endpoint uses username/password (frank / TempPass123!)
   - Postman uses client credentials (test-client-123 / super-secret-password-123)
   - These are completely different authentication systems

2. **"Why are there two different client secrets?"**
   - `super-secret-password-123` = Production API access (stored in AWS Secrets Manager)
   - `test-secret-456` = CDK testing only (stored in `.env` file)
   - This is intentional - they serve different purposes

3. **"Which Cognito User Pool does this service use?"**
   - **It doesn't use a Cognito User Pool** - it uses API Gateway Lambda authorizer
   - Click2Endpoint has its own separate Cognito User Pool (`us-east-1_4fNSSRaag`)
   - This service's architecture allows provider-agnostic token management

---

## Repository Overview

### Purpose & Scope

The c2m-api-v2-security repository provides:
- **Isolated Authentication System**: Separate from main API logic for security and modularity
- **AWS-Managed Infrastructure**: Leverages Cognito, Lambda, API Gateway, and DynamoDB
- **Provider-Agnostic Design**: Can switch auth providers without changing client code
- **Two-Token Architecture**: Balance between security and convenience

### Why a Separate Repository?

1. **Security Isolation**: Authentication logic separate from business logic
2. **Independent Deployment**: Can update auth without touching main API
3. **Reusability**: Can be used by multiple applications
4. **Team Separation**: Security team can manage independently
5. **Compliance**: Easier to audit and certify

### Repository Structure

```
c2m-api-v2-security/
├── REPOSITORY_GUIDE.md          # This file (replaces 22+ scattered docs)
├── CLAUDE.md                    # AI assistant guidance
├── cognito-auth-app/            # AWS CDK application
│   ├── lib/
│   │   ├── cognito-auth-stack.ts    # Main CDK stack
│   │   ├── constructs/              # Reusable CDK constructs
│   │   └── utils/                   # Helper utilities
│   ├── lambda/
│   │   ├── auth/                    # Auth endpoint functions
│   │   │   ├── issue-long-token.ts
│   │   │   ├── issue-short-token.ts
│   │   │   └── revoke-token.ts
│   │   ├── authorizers/             # JWT validation
│   │   └── shared/                  # Common utilities
│   ├── test/                        # Unit and integration tests
│   └── scripts/                     # Deployment and testing scripts
├── postman/
│   └── scripts/
│       └── jwt-auth-provider.js     # Postman pre-request script
└── user-guides/                     # Legacy docs (consolidated here)
```

---

## Architecture & Design

### High-Level Architecture

```
┌─────────────────────────────────────────────────────────────────┐
│                        C2M API Ecosystem                        │
├─────────────────────────────────────────────────────────────────┤
│                                                                 │
│  ┌──────────────┐      ┌──────────────┐      ┌──────────────┐ │
│  │   Postman    │      │   SDK Client │      │  Web App     │ │
│  │  Collection  │      │              │      │  (React)     │ │
│  └──────┬───────┘      └──────┬───────┘      └──────┬───────┘ │
│         │                     │                     │          │
│         └─────────────────────┴─────────────────────┘          │
│                               │                                │
│                 1. Request Long-Term Token                     │
│                               ▼                                │
│                    ┌─────────────────────┐                     │
│                    │   API Gateway       │                     │
│                    │  /auth/tokens/long  │                     │
│                    └──────────┬──────────┘                     │
│                               │                                │
│                               ▼                                │
│                    ┌─────────────────────┐                     │
│                    │  Lambda Function    │                     │
│                    │  issueLongToken     │                     │
│                    └──────────┬──────────┘                     │
│                               │                                │
│              ┌────────────────┼────────────────┐               │
│              ▼                ▼                ▼               │
│    ┌──────────────┐  ┌──────────────┐  ┌──────────────┐      │
│    │   Secrets    │  │   Cognito    │  │   DynamoDB   │      │
│    │   Manager    │  │  User Pool   │  │  Token Store │      │
│    └──────────────┘  └──────────────┘  └──────────────┘      │
│                                                                 │
│  ┌─────────────────────────────────────────────────────────┐  │
│  │            2. Exchange for Short-Term Token             │  │
│  └─────────────────────────────────────────────────────────┘  │
│                               │                                │
│                               ▼                                │
│                    ┌─────────────────────┐                     │
│                    │   API Gateway       │                     │
│                    │  /auth/tokens/short │                     │
│                    └──────────┬──────────┘                     │
│                               │                                │
│                               ▼                                │
│                    ┌─────────────────────┐                     │
│                    │  JWT Authorizer     │                     │
│                    │  (Validates Token)  │                     │
│                    └──────────┬──────────┘                     │
│                               │                                │
│                               ▼                                │
│                    ┌─────────────────────┐                     │
│                    │  Lambda Function    │                     │
│                    │  issueShortToken    │                     │
│                    └──────────┬──────────┘                     │
│                               │                                │
│                               ▼                                │
│                    Returns Custom JWT (RS256)                  │
│                                                                 │
│  ┌─────────────────────────────────────────────────────────┐  │
│  │              3. Use Short-Term Token for API            │  │
│  └─────────────────────────────────────────────────────────┘  │
│                               │                                │
│                               ▼                                │
│                    ┌─────────────────────┐                     │
│                    │   C2M API           │                     │
│                    │   (Main Service)    │                     │
│                    └─────────────────────┘                     │
│                                                                 │
└─────────────────────────────────────────────────────────────────┘
```

### Key Architecture Decisions

#### 1. Two-Token System

**Why?**
- **Long-term tokens** (30-90 days): Convenience for users, don't need to re-authenticate frequently
- **Short-term tokens** (15 min): Security - if compromised, limited window of exposure
- **Refresh pattern**: Client holds long-term, exchanges for short-term as needed

**Implementation**:
- Long-term: Cognito refresh tokens stored in DynamoDB
- Short-term: Custom JWT signed with RS256

#### 2. API-Managed Authentication (Not Direct Cognito)

**Why?**
- **Provider Agnostic**: Can switch from Cognito to Auth0, Okta, or custom auth without changing clients
- **Abstraction Layer**: Clients call `/auth/tokens/*`, not Cognito directly
- **Custom Logic**: Add rate limiting, audit logging, customer context
- **Migration Friendly**: Easier to move existing customers to new system

**Benefits**:
```
Clients → C2M API Auth Endpoints → AWS Cognito (internal)
                ↑
      (Cognito is hidden implementation detail)
```

#### 3. Infrastructure as Code (AWS CDK)

**Why CDK over CloudFormation/Terraform?**
- **Type Safety**: TypeScript catches errors before deployment
- **Reusable Constructs**: Build composable infrastructure components
- **AWS-Native**: Best support for latest AWS services
- **Testing**: Can unit test infrastructure code

#### 4. Serverless Architecture

**Components**:
- **API Gateway**: Managed REST API, auto-scaling
- **Lambda**: Serverless compute, pay-per-request
- **Cognito**: Managed user pool, no servers to maintain
- **DynamoDB**: Serverless database with auto-scaling

**Benefits**:
- Zero server maintenance
- Automatic scaling (0 to millions of requests)
- Pay only for what you use
- Built-in high availability

### AWS Services Overview

| Service | Purpose | Configuration |
|---------|---------|---------------|
| **API Gateway** | REST API endpoints | `/auth/tokens/*` routes |
| **Lambda** | Auth logic execution | Node.js 20.x, 512MB memory |
| **Cognito User Pool** | User authentication | Custom attributes for client metadata |
| **DynamoDB** | Token storage | Partition key: tokenId, TTL enabled |
| **Secrets Manager** | Credential storage | Client secrets, JWT signing keys |
| **CloudWatch** | Logging & monitoring | 90-day retention, dashboards, alarms |
| **WAF** (Optional) | Rate limiting | 10 req/min per IP on auth endpoints |

---

## Authentication Flow

### Complete Flow Diagrams

#### Sequence Diagram: Initial Authentication

```
Client                API Gateway         Lambda              Secrets Mgr         Cognito             DynamoDB
  │                       │                  │                    │                  │                    │
  │ 1. POST /auth/tokens/long                                                                            │
  │ (client_id, secret)   │                  │                    │                  │                    │
  ├──────────────────────>│                  │                    │                  │                    │
  │                       │                  │                    │                  │                    │
  │                       │ 2. Invoke        │                    │                  │                    │
  │                       ├─────────────────>│                    │                  │                    │
  │                       │                  │                    │                  │                    │
  │                       │                  │ 3. Get secrets     │                  │                    │
  │                       │                  ├───────────────────>│                  │                    │
  │                       │                  │<───────────────────┤                  │                    │
  │                       │                  │                    │                  │                    │
  │                       │                  │ 4. Validate credentials                │                    │
  │                       │                  ├────────────────────────────────────────>│                    │
  │                       │                  │<────────────────────────────────────────┤                    │
  │                       │                  │                    │                  │                    │
  │                       │                  │ 5. Store token metadata               │                    │
  │                       │                  ├────────────────────────────────────────────────────────────>│
  │                       │                  │<────────────────────────────────────────────────────────────┤
  │                       │                  │                    │                  │                    │
  │                       │ 6. Return token  │                    │                  │                    │
  │                       │<─────────────────┤                    │                  │                    │
  │                       │                  │                    │                  │                    │
  │ 7. 201 Created        │                  │                    │                  │                    │
  │ {access_token, ...}   │                  │                    │                  │                    │
  │<──────────────────────┤                  │                    │                  │                    │
  │                       │                  │                    │                  │                    │
```

#### Sequence Diagram: Token Exchange

```
Client                API Gateway         JWT Authorizer      Lambda              DynamoDB
  │                       │                  │                    │                    │
  │ 1. POST /auth/tokens/short                                                        │
  │ Authorization: Bearer <long-token>       │                    │                    │
  ├──────────────────────>│                  │                    │                    │
  │                       │                  │                    │                    │
  │                       │ 2. Authorize     │                    │                    │
  │                       ├─────────────────>│                    │                    │
  │                       │                  │                    │                    │
  │                       │                  │ 3. Check revocation│                    │
  │                       │                  ├────────────────────────────────────────>│
  │                       │                  │<────────────────────────────────────────┤
  │                       │                  │                    │                    │
  │                       │ 4. Allow + ctx   │                    │                    │
  │                       │<─────────────────┤                    │                    │
  │                       │                  │                    │                    │
  │                       │ 5. Invoke Lambda │                    │                    │
  │                       ├─────────────────────────────────────>│                    │
  │                       │                  │                    │                    │
  │                       │                  │                    │ 6. Sign JWT        │
  │                       │                  │                    │ (RS256)            │
  │                       │                  │                    │                    │
  │                       │                  │                    │ 7. Store metadata  │
  │                       │                  │                    ├───────────────────>│
  │                       │                  │                    │<───────────────────┤
  │                       │                  │                    │                    │
  │                       │ 8. Return token  │                    │                    │
  │                       │<────────────────────────────────────┤                    │
  │                       │                  │                    │                    │
  │ 9. 201 Created        │                  │                    │                    │
  │ {access_token, ...}   │                  │                    │                    │
  │<──────────────────────┤                  │                    │                    │
  │                       │                  │                    │                    │
```

### Token Lifecycle

#### Long-Term Token

**Creation**:
1. Client sends credentials to `/auth/tokens/long`
2. Lambda validates against Secrets Manager
3. Creates/authenticates Cognito user
4. Stores metadata in DynamoDB with TTL
5. Returns Cognito refresh token

**Characteristics**:
- **Lifespan**: 30-90 days (configurable)
- **Format**: Cognito refresh token (opaque)
- **Storage**: Client must store securely (like a password)
- **Usage**: Only for obtaining short-term tokens
- **Revocation**: Stored in DynamoDB, checked on each use

#### Short-Term Token

**Creation**:
1. Client sends long-term token to `/auth/tokens/short`
2. JWT Authorizer validates long-term token
3. Lambda generates custom JWT signed with RS256
4. Stores metadata in DynamoDB with TTL
5. Returns signed JWT

**Characteristics**:
- **Lifespan**: 15 minutes
- **Format**: JWT (JSON Web Token)
- **Structure**:
  ```json
  {
    "header": {
      "alg": "RS256",
      "typ": "JWT"
    },
    "payload": {
      "sub": "client-123",
      "iss": "c2m-api",
      "aud": "c2m-api",
      "exp": 1640995200,
      "iat": 1640991600,
      "jti": "tok_short_xyz123",
      "scopes": ["jobs:submit", "templates:read"],
      "token_use": "access",
      "custom:customerId": "CUST-ABC-123"
    },
    "signature": "..."
  }
  ```
- **Usage**: All C2M API requests
- **Revocation**: DynamoDB check (cached for performance)

### Authentication Methods

#### 1. Client Credentials Flow (Primary)

**Use Case**: Machine-to-machine authentication (APIs, SDKs, integrations)

**Flow**:
```http
POST /auth/tokens/long
{
  "grant_type": "client_credentials",
  "client_id": "your-client-id",
  "client_secret": "your-secret",
  "scopes": ["jobs:submit", "templates:read"]
}
```

**Benefits**:
- No user accounts needed
- Each partner/customer gets own credentials
- Suitable for B2B API integrations

#### 2. OTP Flow (Future)

**Use Case**: User authentication with one-time passwords

**Flow** (not yet implemented):
```http
POST /auth/tokens/long
{
  "grant_type": "otp",
  "email": "user@example.com",
  "otp_code": "123456"
}
```

#### 3. Assertion-Based Flow (Future)

**Use Case**: Trust relationships between systems (SAML, OAuth2)

**Flow** (not yet implemented):
```http
POST /auth/tokens/long
{
  "grant_type": "assertion",
  "assertion_type": "urn:ietf:params:oauth:grant-type:jwt-bearer",
  "assertion": "eyJ..."
}
```

---

## Deployment Guide

### Prerequisites

#### AWS Account Requirements

- AWS CLI configured (`aws configure`)
- IAM permissions for:
  - CloudFormation (create/update/delete stacks)
  - API Gateway (create/update/delete)
  - Lambda (create/update/delete functions)
  - Cognito (create/update user pools)
  - DynamoDB (create/update tables)
  - Secrets Manager (create/update secrets)
  - CloudWatch (create log groups, alarms)
  - IAM (create/update roles and policies)

#### Local Development Requirements

- Node.js 18.x or later
- npm or yarn
- AWS CDK CLI: `npm install -g aws-cdk`
- Git

### Initial Setup

#### 1. Clone and Install

```bash
# Clone the repository
git clone https://github.com/faserrao/c2m-api-v2-security.git
cd c2m-api-v2-security/cognito-auth-app

# Install dependencies
npm install

# Verify CDK version
npx cdk --version
```

#### 2. Configure Environment

```bash
# Copy environment template
cp .env.example .env

# Edit with your settings
nano .env
```

**Environment Variables**:
```bash
# Required
AWS_REGION=us-east-1
ENVIRONMENT=dev  # dev, staging, or prod
CLIENT_ID_SECRET_NAME=c2m-api/dev/client-secrets

# Optional
LONG_TOKEN_TTL=2592000    # 30 days in seconds
SHORT_TOKEN_TTL=900       # 15 minutes in seconds
ENABLE_WAF=true
LOG_RETENTION_DAYS=90
ALARM_EMAIL=security@example.com
```

#### 3. Bootstrap CDK (First Time Only)

```bash
# Bootstrap CDK in your AWS account/region
npm run cdk:bootstrap

# Or manually
npx cdk bootstrap aws://ACCOUNT-ID/us-east-1
```

**What gets created**:
- S3 bucket for CDK assets
- IAM roles for deployment
- CloudFormation stack: `CDKToolkit`

### Deployment Steps

#### Development Environment

```bash
# Synthesize CloudFormation template (verify)
npm run synth

# Deploy to development
npm run deploy

# Deploy with approval prompts (safer)
npx cdk deploy

# Deploy without confirmation (CI/CD)
npx cdk deploy --require-approval never
```

#### Production Environment

```bash
# Deploy to production with specific context
npx cdk deploy -c environment=prod

# Or set environment variable
ENVIRONMENT=prod npm run deploy
```

### Post-Deployment Configuration

#### 1. Capture Outputs

```bash
# Get API Gateway URL
aws cloudformation describe-stacks \
  --stack-name C2MCognitoAuthStack-dev \
  --query 'Stacks[0].Outputs[?OutputKey==`ApiUrl`].OutputValue' \
  --output text

# Get all stack outputs
aws cloudformation describe-stacks \
  --stack-name C2MCognitoAuthStack-dev \
  --query 'Stacks[0].Outputs' \
  --output table
```

**Sample Output**:
```
-------------------------------------------------------------------
|                         DescribeStacks                          |
+-----------------+-----------------------------------------------+
|  OutputKey      | OutputValue                                   |
+-----------------+-----------------------------------------------+
|  ApiUrl         | https://abc123.execute-api.us-east-1.amazo...|
|  UserPoolId     | us-east-1_AbCdEfGhI                           |
|  UserPoolClientId| 1234567890abcdefghijklmnop                   |
|  TokenTableName | c2m-token-store-dev                           |
+-----------------+-----------------------------------------------+
```

#### 2. Configure Client Secrets

```bash
# Add first client to Secrets Manager
aws secretsmanager put-secret-value \
  --secret-id c2m-api/dev/client-secrets \
  --secret-string '{
    "test-client-123": {
      "client_id": "test-client-123",
      "client_secret": "test-secret-456",
      "name": "Test Client",
      "scopes": ["jobs:submit", "templates:read", "tokens:revoke"],
      "customerId": "CUST-TEST-001"
    }
  }'
```

#### 3. Test Deployment

```bash
# Run test script
./scripts/test-endpoints.sh

# Or manually test
curl -X POST https://your-api-url/dev/auth/tokens/long \
  -H "Content-Type: application/json" \
  -d '{
    "grant_type": "client_credentials",
    "client_id": "test-client-123",
    "client_secret": "test-secret-456"
  }'
```

### Environment-Specific Configurations

#### Development

- **Auto-delete**: Resources deleted on stack destruction
- **Logging**: DEBUG level enabled
- **Costs**: Minimal (mostly free tier)
- **Rate Limits**: Relaxed
- **Monitoring**: Basic CloudWatch

#### Staging

- **Retention**: Resources retained for 30 days
- **Logging**: INFO level
- **Costs**: Low ($5-20/month estimated)
- **Rate Limits**: Production-like
- **Monitoring**: Full CloudWatch with alarms

#### Production

- **Retention**: Resources retained permanently (RETAIN policy)
- **Logging**: WARN and ERROR only
- **Costs**: Variable based on usage ($50-500/month)
- **Rate Limits**: Strict (enforced by WAF)
- **Monitoring**: Full CloudWatch + third-party APM
- **Backup**: DynamoDB point-in-time recovery enabled
- **Encryption**: Additional KMS encryption

### Updating the Stack

```bash
# View changes before deploying (recommended)
npx cdk diff

# Deploy updates
npm run deploy

# Rollback to previous version
aws cloudformation rollback-stack --stack-name C2MCognitoAuthStack-dev
```

### Destroying Resources

```bash
# Development environment (safe to delete)
npx cdk destroy

# Production environment (requires manual confirmation)
npx cdk destroy -c environment=prod
```

**⚠️ Warning**: Production resources with RETAIN policy must be manually deleted from AWS Console.

---

## API Endpoints

### Endpoint Overview

| Endpoint | Method | Auth Required | Purpose |
|----------|--------|---------------|---------|
| `/auth/tokens/long` | POST | No | Issue long-term token |
| `/auth/tokens/short` | POST | Yes (Long Token) | Exchange for short-term token |
| `/auth/tokens/{tokenId}/revoke` | POST | Yes (Any Token) | Revoke token |

### 1. Issue Long-Term Token

**Endpoint**: `POST /auth/tokens/long`

**Purpose**: Authenticate with client credentials and receive a long-term token

**Request**:
```http
POST /auth/tokens/long HTTP/1.1
Host: j0dos52r5e.execute-api.us-east-1.amazonaws.com
Content-Type: application/json
X-Client-Id: test-client-123

{
  "grant_type": "client_credentials",
  "client_id": "test-client-123",
  "client_secret": "test-secret-456",
  "scopes": ["jobs:submit", "templates:read", "tokens:revoke"],
  "ttl_seconds": 2592000
}
```

**Request Fields**:
- `grant_type` (required): Must be `"client_credentials"`
- `client_id` (required): Client identifier
- `client_secret` (required): Client secret
- `scopes` (optional): Array of requested scopes (default: all granted scopes)
- `ttl_seconds` (optional): Token lifetime in seconds (default: 2592000 = 30 days, max: 7776000 = 90 days)

**Response** (201 Created):
```json
{
  "access_token": "eyJraWQiOiJDb2duaXRvLVJlZnJlc2hUb2tlbi4uLg==...",
  "token_type": "Bearer",
  "expires_in": 2592000,
  "expires_at": "2024-02-29T12:00:00Z",
  "token_id": "tok_1234567890abcdef",
  "scopes": ["jobs:submit", "templates:read", "tokens:revoke"]
}
```

**Error Responses**:

| Status | Error | Cause |
|--------|-------|-------|
| 400 | `invalid_request` | Missing or invalid fields |
| 401 | `invalid_client` | Invalid client_id or client_secret |
| 403 | `access_denied` | Client not allowed to request scopes |
| 429 | `too_many_requests` | Rate limit exceeded |
| 500 | `server_error` | Internal server error |

**Example**:
```bash
curl -X POST https://j0dos52r5e.execute-api.us-east-1.amazonaws.com/dev/auth/tokens/long \
  -H "Content-Type: application/json" \
  -H "X-Client-Id: test-client-123" \
  -d '{
    "grant_type": "client_credentials",
    "client_id": "test-client-123",
    "client_secret": "test-secret-456",
    "scopes": ["jobs:submit", "templates:read"],
    "ttl_seconds": 2592000
  }' | jq .
```

### 2. Exchange for Short-Term Token

**Endpoint**: `POST /auth/tokens/short`

**Purpose**: Exchange a long-term token for a short-term access token

**Request**:
```http
POST /auth/tokens/short HTTP/1.1
Host: j0dos52r5e.execute-api.us-east-1.amazonaws.com
Authorization: Bearer eyJraWQiOiJDb2duaXRvLVJlZnJlc2hUb2tlbi4uLg==...
Content-Type: application/json

{
  "scopes": ["jobs:submit"]
}
```

**Request Fields**:
- Authorization header (required): `Bearer <long-term-token>`
- `scopes` (optional): Array of requested scopes (must be subset of long-term token scopes)

**Response** (201 Created):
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

**Error Responses**:

| Status | Error | Cause |
|--------|-------|-------|
| 400 | `invalid_request` | Missing or invalid scopes |
| 401 | `invalid_token` | Invalid or expired long-term token |
| 403 | `insufficient_scope` | Requested scope not in long-term token |
| 429 | `too_many_requests` | Rate limit exceeded |
| 500 | `server_error` | Internal server error |

**Example**:
```bash
# Store long-term token
LONG_TOKEN="eyJraWQiOiJDb2duaXRvLVJlZnJlc2hUb2tlbi4uLg==..."

# Exchange for short-term token
curl -X POST https://j0dos52r5e.execute-api.us-east-1.amazonaws.com/dev/auth/tokens/short \
  -H "Authorization: Bearer $LONG_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"scopes": ["jobs:submit"]}' | jq .
```

### 3. Revoke Token

**Endpoint**: `POST /auth/tokens/{tokenId}/revoke`

**Purpose**: Revoke a token (both long-term and short-term)

**Request**:
```http
POST /auth/tokens/tok_1234567890abcdef/revoke HTTP/1.1
Host: j0dos52r5e.execute-api.us-east-1.amazonaws.com
Authorization: Bearer eyJhbGciOiJSUzI1NiIsInR5cCI6IkpXVCJ9...
```

**Request Fields**:
- Authorization header (required): `Bearer <token-with-revoke-permission>`
- `tokenId` (path parameter): Token ID to revoke

**Response** (204 No Content):
```
(empty body)
```

**Error Responses**:

| Status | Error | Cause |
|--------|-------|-------|
| 401 | `invalid_token` | Invalid or expired authorization token |
| 403 | `insufficient_scope` | Token lacks `tokens:revoke` scope |
| 403 | `access_denied` | Cannot revoke other customer's tokens |
| 404 | `not_found` | Token not found (already revoked or doesn't exist) |
| 500 | `server_error` | Internal server error |

**Notes**:
- Revoking a long-term token also revokes all its child short-term tokens
- Endpoint is idempotent (revoking already-revoked token returns 204)
- Requires `tokens:revoke` scope in authorization token

**Example**:
```bash
# Get a short-term token (with tokens:revoke scope)
SHORT_TOKEN="eyJhbGciOiJSUzI1NiIsInR5cCI6IkpXVCJ9..."

# Revoke a token
curl -X POST https://j0dos52r5e.execute-api.us-east-1.amazonaws.com/dev/auth/tokens/tok_1234567890abcdef/revoke \
  -H "Authorization: Bearer $SHORT_TOKEN" \
  -w "\nHTTP Status: %{http_code}\n"
```

---

## Integration Guide

### Integrating with c2m-api-repo

#### 1. Postman Pre-Request Script

The security repo provides `jwt-auth-provider.js` which automatically manages tokens in Postman.

**Location**: `c2m-api-v2-security/postman/scripts/jwt-auth-provider.js`

**How it's used**:
1. c2m-api-repo copies this script during build
2. Injected into generated Postman collections
3. Runs before every API request to ensure fresh token

**What it does**:
- Checks if token exists and is valid
- Requests long-term token if needed
- Exchanges for short-term token
- Adds Authorization header automatically
- Refreshes tokens before expiry (1-minute buffer)

#### 2. CI/CD Integration

**GitHub Actions Workflow** (in c2m-api-repo):
```yaml
name: API CI/CD

on:
  push:
    branches: [main]

jobs:
  build-and-publish:
    runs-on: ubuntu-latest
    steps:
      - name: Checkout main repo
        uses: actions/checkout@v3
        with:
          path: c2m-api-repo

      - name: Checkout security repo
        uses: actions/checkout@v3
        with:
          repository: faserrao/c2m-api-v2-security
          path: c2m-api-v2-security
          token: ${{ secrets.SECURITY_REPO_TOKEN }}

      - name: Build with authentication
        run: |
          cd c2m-api-repo
          make postman-collection-build
```

**Required Secret**: `SECURITY_REPO_TOKEN` (GitHub PAT with repo access)

#### 3. Local Development Setup

```bash
# Clone both repositories side-by-side
cd /path/to/projects/c2m-api/C2M_API_v2/

# Clone main repo
git clone https://github.com/faserrao/c2m-api-repo.git

# Clone security repo
git clone https://github.com/faserrao/c2m-api-v2-security.git

# Directory structure:
# C2M_API_v2/
# ├── c2m-api-repo/
# └── c2m-api-v2-security/
```

**Makefile integration** (c2m-api-repo checks for `../c2m-api-v2-security`):
```makefile
# Check if security repo exists
ifeq ($(wildcard ../c2m-api-v2-security/postman/scripts/jwt-auth-provider.js),)
  $(warning Security repo not found at ../c2m-api-v2-security)
  $(warning Authentication features will be limited)
endif
```

### Integrating with Other Applications

#### 1. Web Applications (React, Vue, Angular)

**Example**: Using with click2endpoint-aws

```typescript
// src/services/authService.ts
import axios from 'axios';

const AUTH_BASE_URL = 'https://j0dos52r5e.execute-api.us-east-1.amazonaws.com/dev/auth';
const CLIENT_ID = process.env.REACT_APP_CLIENT_ID;
const CLIENT_SECRET = process.env.REACT_APP_CLIENT_SECRET;

class AuthService {
  private longTermToken: string | null = null;
  private shortTermToken: string | null = null;
  private tokenExpiry: number = 0;

  async getLongTermToken(): Promise<string> {
    if (this.longTermToken) return this.longTermToken;

    const response = await axios.post(`${AUTH_BASE_URL}/tokens/long`, {
      grant_type: 'client_credentials',
      client_id: CLIENT_ID,
      client_secret: CLIENT_SECRET,
      scopes: ['jobs:submit', 'templates:read']
    });

    this.longTermToken = response.data.access_token;
    return this.longTermToken;
  }

  async getShortTermToken(): Promise<string> {
    // Check if current token is still valid (with 1-minute buffer)
    if (this.shortTermToken && Date.now() < this.tokenExpiry - 60000) {
      return this.shortTermToken;
    }

    const longToken = await this.getLongTermToken();

    const response = await axios.post(
      `${AUTH_BASE_URL}/tokens/short`,
      { scopes: ['jobs:submit'] },
      { headers: { Authorization: `Bearer ${longToken}` } }
    );

    this.shortTermToken = response.data.access_token;
    this.tokenExpiry = Date.now() + (response.data.expires_in * 1000);

    return this.shortTermToken;
  }

  async makeAuthenticatedRequest(url: string, options: any) {
    const token = await this.getShortTermToken();
    return axios({
      ...options,
      url,
      headers: {
        ...options.headers,
        Authorization: `Bearer ${token}`
      }
    });
  }
}

export default new AuthService();
```

**Usage**:
```typescript
import authService from './services/authService';

// Make authenticated API call
const response = await authService.makeAuthenticatedRequest(
  'https://api.c2m.com/jobs/submit/single/doc',
  {
    method: 'POST',
    data: { /* job data */ }
  }
);
```

#### 2. Python SDKs

```python
# c2m_api_client/auth.py
import requests
import time
from typing import Optional

class AuthClient:
    def __init__(self, auth_base_url: str, client_id: str, client_secret: str):
        self.auth_base_url = auth_base_url
        self.client_id = client_id
        self.client_secret = client_secret
        self.long_term_token: Optional[str] = None
        self.short_term_token: Optional[str] = None
        self.token_expiry: float = 0

    def get_long_term_token(self) -> str:
        if self.long_term_token:
            return self.long_term_token

        response = requests.post(
            f"{self.auth_base_url}/tokens/long",
            json={
                "grant_type": "client_credentials",
                "client_id": self.client_id,
                "client_secret": self.client_secret,
                "scopes": ["jobs:submit", "templates:read"]
            }
        )
        response.raise_for_status()

        self.long_term_token = response.json()["access_token"]
        return self.long_term_token

    def get_short_term_token(self) -> str:
        # Check if current token is still valid (with 1-minute buffer)
        if self.short_term_token and time.time() < self.token_expiry - 60:
            return self.short_term_token

        long_token = self.get_long_term_token()

        response = requests.post(
            f"{self.auth_base_url}/tokens/short",
            json={"scopes": ["jobs:submit"]},
            headers={"Authorization": f"Bearer {long_token}"}
        )
        response.raise_for_status()

        data = response.json()
        self.short_term_token = data["access_token"]
        self.token_expiry = time.time() + data["expires_in"]

        return self.short_term_token

    def get_auth_headers(self) -> dict:
        token = self.get_short_term_token()
        return {"Authorization": f"Bearer {token}"}

# Usage
auth = AuthClient(
    auth_base_url="https://j0dos52r5e.execute-api.us-east-1.amazonaws.com/dev/auth",
    client_id="test-client-123",
    client_secret="test-secret-456"
)

# Make authenticated request
response = requests.post(
    "https://api.c2m.com/jobs/submit/single/doc",
    json={/* job data */},
    headers=auth.get_auth_headers()
)
```

#### 3. cURL / Shell Scripts

```bash
#!/bin/bash
# c2m-api-auth.sh - Helper script for authenticated API calls

AUTH_BASE_URL="https://j0dos52r5e.execute-api.us-east-1.amazonaws.com/dev/auth"
CLIENT_ID="test-client-123"
CLIENT_SECRET="test-secret-456"

# File to store tokens
TOKEN_FILE="${HOME}/.c2m-api-tokens"

# Get long-term token
get_long_term_token() {
  curl -s -X POST "${AUTH_BASE_URL}/tokens/long" \
    -H "Content-Type: application/json" \
    -d "{
      \"grant_type\": \"client_credentials\",
      \"client_id\": \"${CLIENT_ID}\",
      \"client_secret\": \"${CLIENT_SECRET}\"
    }" | jq -r '.access_token'
}

# Get short-term token
get_short_term_token() {
  local long_token="$1"
  curl -s -X POST "${AUTH_BASE_URL}/tokens/short" \
    -H "Authorization: Bearer ${long_token}" \
    -H "Content-Type: application/json" \
    -d '{"scopes": ["jobs:submit"]}' | jq -r '.access_token'
}

# Main: Get fresh short-term token
LONG_TOKEN=$(get_long_term_token)
SHORT_TOKEN=$(get_short_term_token "$LONG_TOKEN")

# Make authenticated API call
curl -X POST "https://api.c2m.com/jobs/submit/single/doc" \
  -H "Authorization: Bearer ${SHORT_TOKEN}" \
  -H "Content-Type: application/json" \
  -d @job-data.json
```

---

## Security Implementation

### JWT Signature Algorithms

#### Why RS256 over HS256?

**HS256 (Symmetric)**:
- Single secret key used for both signing and verification
- If key leaks, anyone can forge tokens
- Key must be shared with all verifiers

**RS256 (Asymmetric)** ✅ (Used by this repo):
- Private key for signing (kept secure)
- Public key for verification (can be shared)
- Key leak doesn't allow token forgery
- Industry best practice for distributed systems

**Implementation**:
```typescript
// Lambda: issueShortToken
import jwt from 'jsonwebtoken';

const privateKey = await getSigningKeyFromSecretsManager();

const token = jwt.sign(
  {
    sub: clientId,
    iss: 'c2m-api',
    aud: 'c2m-api',
    exp: Math.floor(Date.now() / 1000) + 900, // 15 min
    scopes: ['jobs:submit']
  },
  privateKey,
  { algorithm: 'RS256' }
);
```

### Token Storage & Management

#### DynamoDB Schema

**Table**: `c2m-token-store-{environment}`

```
Partition Key: tokenId (String)
TTL Attribute: ttl (Number, Unix timestamp)

Item Structure:
{
  "tokenId": "tok_1234567890abcdef",
  "tokenType": "long", // or "short"
  "clientId": "test-client-123",
  "customerId": "CUST-ABC-123",
  "status": "active", // or "revoked"
  "issuedAt": 1640991600,
  "expiresAt": 1643583600,
  "ttl": 1643583600, // DynamoDB auto-deletes after this
  "scopes": ["jobs:submit", "templates:read"],
  "parentToken": "tok_parent123" // for short tokens
}
```

**Benefits**:
- Automatic cleanup via TTL
- Fast lookups by tokenId
- Can track token hierarchies (parent-child)
- Supports revocation checks

#### Secrets Manager

**Secrets Stored**:

1. **Client Credentials**: `c2m-api/{env}/client-secrets`
```json
{
  "client-123": {
    "client_id": "client-123",
    "client_secret": "hashed-secret",
    "name": "Test Client",
    "scopes": ["jobs:submit", "templates:read"],
    "customerId": "CUST-ABC-123",
    "createdAt": "2024-01-01T00:00:00Z"
  }
}
```

2. **JWT Signing Keys**: `c2m-api/{env}/jwt-signing-key`
```json
{
  "privateKey": "-----BEGIN RSA PRIVATE KEY-----\n...",
  "publicKey": "-----BEGIN PUBLIC KEY-----\n...",
  "algorithm": "RS256",
  "keySize": 2048,
  "createdAt": "2024-01-01T00:00:00Z",
  "rotateBy": "2024-04-01T00:00:00Z"
}
```

**Best Practices**:
- Rotate secrets quarterly (90 days)
- Use AWS Secrets Manager rotation (automatic)
- Never log secrets
- Use IAM roles for access (no hardcoded credentials)

### Rate Limiting & DDoS Protection

#### AWS WAF Rules

**Rule 1: Auth Endpoint Rate Limit**
```json
{
  "Name": "AuthRateLimit",
  "Priority": 1,
  "Statement": {
    "RateBasedStatement": {
      "Limit": 10,
      "AggregateKeyType": "IP",
      "ScopeDownStatement": {
        "ByteMatchStatement": {
          "FieldToMatch": {"UriPath": {}},
          "TextTransformations": [{"Type": "NONE", "Priority": 0}],
          "SearchString": "/auth/tokens/long"
        }
      }
    }
  },
  "Action": {"Block": {}}
}
```

**Effect**: Max 10 requests per IP per minute to `/auth/tokens/long`

**Rule 2: Geographic Restrictions** (Optional)
```json
{
  "Name": "GeoBlock",
  "Statement": {
    "GeoMatchStatement": {
      "CountryCodes": ["CN", "RU", "KP"] // Example: block these countries
    }
  },
  "Action": {"Block": {}}
}
```

#### API Gateway Throttling

**Default Limits**:
- **Burst**: 2000 requests
- **Rate**: 1000 requests/second

**Per-Method Overrides** (applied in CDK):
```typescript
const authEndpoint = api.root.addResource('auth');
authEndpoint.addMethod('POST', {
  throttle: {
    rateLimit: 100,  // 100 requests/sec
    burstLimit: 200  // 200 burst
  }
});
```

### Input Validation

#### Schema Validation (API Gateway)

**Example**: `/auth/tokens/long` request validation
```json
{
  "$schema": "http://json-schema.org/draft-04/schema#",
  "type": "object",
  "required": ["grant_type", "client_id", "client_secret"],
  "properties": {
    "grant_type": {
      "type": "string",
      "enum": ["client_credentials"]
    },
    "client_id": {
      "type": "string",
      "minLength": 5,
      "maxLength": 100,
      "pattern": "^[a-zA-Z0-9-_]+$"
    },
    "client_secret": {
      "type": "string",
      "minLength": 20,
      "maxLength": 200
    },
    "scopes": {
      "type": "array",
      "items": {
        "type": "string",
        "pattern": "^[a-z:]+$"
      },
      "maxItems": 10
    },
    "ttl_seconds": {
      "type": "integer",
      "minimum": 900,
      "maximum": 7776000
    }
  },
  "additionalProperties": false
}
```

**Benefits**:
- API Gateway rejects invalid requests before hitting Lambda
- Consistent error messages
- Prevents malformed data from reaching business logic

#### Lambda Input Sanitization

```typescript
// lambda/shared/validators.ts
export function validateClientId(clientId: string): void {
  if (!/^[a-zA-Z0-9-_]+$/.test(clientId)) {
    throw new Error('Invalid client_id format');
  }
  if (clientId.length < 5 || clientId.length > 100) {
    throw new Error('client_id length must be between 5 and 100');
  }
}

export function validateScopes(scopes: string[]): void {
  if (!Array.isArray(scopes)) {
    throw new Error('scopes must be an array');
  }
  if (scopes.length > 10) {
    throw new Error('Maximum 10 scopes allowed');
  }
  for (const scope of scopes) {
    if (!/^[a-z:]+$/.test(scope)) {
      throw new Error(`Invalid scope format: ${scope}`);
    }
  }
}
```

### Security Headers

#### CORS Configuration

```typescript
// CDK Stack
const api = new apigateway.RestApi(this, 'AuthApi', {
  defaultCorsPreflightOptions: {
    allowOrigins: process.env.ALLOWED_ORIGINS?.split(',') || ['*'],
    allowMethods: ['POST', 'OPTIONS'],
    allowHeaders: [
      'Content-Type',
      'Authorization',
      'X-Api-Key',
      'X-Client-Id'
    ],
    maxAge: Duration.hours(1)
  }
});
```

#### Response Headers (Lambda)

```typescript
const headers = {
  'Content-Type': 'application/json',
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'X-XSS-Protection': '1; mode=block',
  'Strict-Transport-Security': 'max-age=31536000; includeSubDomains',
  'Cache-Control': 'no-store, no-cache, must-revalidate',
  'Pragma': 'no-cache'
};

return {
  statusCode: 201,
  headers,
  body: JSON.stringify(response)
};
```

### Audit Logging

#### CloudWatch Structured Logging

```typescript
// lambda/shared/logger.ts
export function logAuthEvent(event: {
  action: string;
  clientId: string;
  customerId?: string;
  tokenId?: string;
  scopes?: string[];
  ipAddress?: string;
  userAgent?: string;
  success: boolean;
  errorCode?: string;
  errorMessage?: string;
}) {
  console.log(JSON.stringify({
    timestamp: new Date().toISOString(),
    level: event.success ? 'INFO' : 'WARN',
    category: 'AUTH',
    ...event
  }));
}

// Usage
logAuthEvent({
  action: 'issue_long_token',
  clientId: 'test-client-123',
  customerId: 'CUST-ABC-123',
  scopes: ['jobs:submit'],
  ipAddress: '192.168.1.1',
  userAgent: 'PostmanRuntime/7.26.8',
  success: true
});
```

#### CloudWatch Insights Queries

**Query 1: Failed authentication attempts**
```sql
fields @timestamp, clientId, ipAddress, errorCode, errorMessage
| filter category = "AUTH" and success = false
| sort @timestamp desc
| limit 100
```

**Query 2: Token issuance by client**
```sql
fields @timestamp, clientId, action
| filter category = "AUTH" and action like /issue_/
| stats count() by clientId
| sort count() desc
```

**Query 3: Unusual activity detection**
```sql
fields @timestamp, ipAddress, clientId
| filter category = "AUTH"
| stats count() by ipAddress, bin(5m)
| filter count() > 50
```

---

## Testing & Validation

### Unit Testing

#### Lambda Function Tests

**File**: `cognito-auth-app/test/unit/issue-long-token.test.ts`

```typescript
import { handler } from '../../lambda/auth/issue-long-token';

describe('issueLongToken', () => {
  beforeEach(() => {
    // Mock AWS SDK
    jest.mock('aws-sdk', () => ({
      SecretsManager: jest.fn(() => ({
        getSecretValue: jest.fn().mockReturnValue({
          promise: () => Promise.resolve({
            SecretString: JSON.stringify({
              'test-client': {
                client_secret: 'hashed-secret'
              }
            })
          })
        })
      })),
      CognitoIdentityServiceProvider: jest.fn(() => ({
        adminInitiateAuth: jest.fn().mockReturnValue({
          promise: () => Promise.resolve({
            AuthenticationResult: {
              RefreshToken: 'mock-token'
            }
          })
        })
      })),
      DynamoDB: jest.fn(() => ({
        putItem: jest.fn().mockReturnValue({
          promise: () => Promise.resolve({})
        })
      }))
    }));
  });

  test('should issue long-term token with valid credentials', async () => {
    const event = {
      body: JSON.stringify({
        grant_type: 'client_credentials',
        client_id: 'test-client',
        client_secret: 'valid-secret'
      })
    };

    const response = await handler(event);

    expect(response.statusCode).toBe(201);
    const body = JSON.parse(response.body);
    expect(body).toHaveProperty('access_token');
    expect(body).toHaveProperty('token_type', 'Bearer');
    expect(body).toHaveProperty('expires_in');
  });

  test('should reject invalid credentials', async () => {
    const event = {
      body: JSON.stringify({
        grant_type: 'client_credentials',
        client_id: 'test-client',
        client_secret: 'wrong-secret'
      })
    };

    const response = await handler(event);

    expect(response.statusCode).toBe(401);
    const body = JSON.parse(response.body);
    expect(body.error).toBe('invalid_client');
  });

  test('should validate required fields', async () => {
    const event = {
      body: JSON.stringify({
        grant_type: 'client_credentials'
        // Missing client_id and client_secret
      })
    };

    const response = await handler(event);

    expect(response.statusCode).toBe(400);
    const body = JSON.parse(response.body);
    expect(body.error).toBe('invalid_request');
  });
});
```

**Run tests**:
```bash
cd cognito-auth-app
npm test
```

### Integration Testing

#### End-to-End Auth Flow Test

**File**: `cognito-auth-app/test/integration/auth-flow.test.ts`

```typescript
import axios from 'axios';

const API_URL = process.env.API_URL || 'https://j0dos52r5e.execute-api.us-east-1.amazonaws.com/dev';

describe('Authentication Flow Integration Tests', () => {
  let longTermToken: string;
  let shortTermToken: string;
  let tokenId: string;

  test('should complete full authentication flow', async () => {
    // Step 1: Get long-term token
    const longTokenResponse = await axios.post(`${API_URL}/auth/tokens/long`, {
      grant_type: 'client_credentials',
      client_id: 'test-client-123',
      client_secret: 'test-secret-456'
    });

    expect(longTokenResponse.status).toBe(201);
    expect(longTokenResponse.data).toHaveProperty('access_token');
    longTermToken = longTokenResponse.data.access_token;
    tokenId = longTokenResponse.data.token_id;

    // Step 2: Exchange for short-term token
    const shortTokenResponse = await axios.post(
      `${API_URL}/auth/tokens/short`,
      { scopes: ['jobs:submit'] },
      { headers: { Authorization: `Bearer ${longTermToken}` } }
    );

    expect(shortTokenResponse.status).toBe(201);
    expect(shortTokenResponse.data).toHaveProperty('access_token');
    shortTermToken = shortTokenResponse.data.access_token;

    // Step 3: Verify short token is valid JWT
    const tokenParts = shortTermToken.split('.');
    expect(tokenParts).toHaveLength(3);
    const payload = JSON.parse(Buffer.from(tokenParts[1], 'base64').toString());
    expect(payload).toHaveProperty('sub');
    expect(payload).toHaveProperty('scopes');

    // Step 4: Revoke token
    const revokeResponse = await axios.post(
      `${API_URL}/auth/tokens/${tokenId}/revoke`,
      {},
      { headers: { Authorization: `Bearer ${shortTermToken}` } }
    );

    expect(revokeResponse.status).toBe(204);

    // Step 5: Verify revoked token is rejected
    try {
      await axios.post(
        `${API_URL}/auth/tokens/short`,
        {},
        { headers: { Authorization: `Bearer ${longTermToken}` } }
      );
      fail('Should have rejected revoked token');
    } catch (error) {
      expect(error.response.status).toBe(401);
    }
  });

  test('should enforce rate limiting', async () => {
    const requests = Array(15).fill(null).map(() =>
      axios.post(`${API_URL}/auth/tokens/long`, {
        grant_type: 'client_credentials',
        client_id: 'test-client-123',
        client_secret: 'test-secret-456'
      }).catch(err => err.response)
    );

    const responses = await Promise.all(requests);
    const rateLimitedResponses = responses.filter(r => r.status === 429);

    expect(rateLimitedResponses.length).toBeGreaterThan(0);
  });
});
```

**Run tests**:
```bash
cd cognito-auth-app
API_URL=https://your-api-url npm run test:integration
```

### Security Testing

#### Automated Security Tests

**File**: `cognito-auth-app/test/security/security.test.ts`

```typescript
describe('Security Tests', () => {
  test('should prevent SQL injection in client_id', async () => {
    const response = await axios.post(`${API_URL}/auth/tokens/long`, {
      grant_type: 'client_credentials',
      client_id: "test'; DROP TABLE users; --",
      client_secret: 'test-secret'
    }).catch(err => err.response);

    expect(response.status).toBe(400);
  });

  test('should prevent XSS in client_id', async () => {
    const response = await axios.post(`${API_URL}/auth/tokens/long`, {
      grant_type: 'client_credentials',
      client_id: '<script>alert("xss")</script>',
      client_secret: 'test-secret'
    }).catch(err => err.response);

    expect(response.status).toBe(400);
  });

  test('should enforce HTTPS only', async () => {
    try {
      await axios.post(API_URL.replace('https://', 'http://') + '/auth/tokens/long', {
        grant_type: 'client_credentials',
        client_id: 'test-client',
        client_secret: 'test-secret'
      });
      fail('Should not allow HTTP');
    } catch (error) {
      expect(error.message).toMatch(/https/i);
    }
  });

  test('should include security headers in responses', async () => {
    const response = await axios.post(`${API_URL}/auth/tokens/long`, {
      grant_type: 'client_credentials',
      client_id: 'test-client-123',
      client_secret: 'test-secret-456'
    }).catch(err => err.response);

    expect(response.headers).toHaveProperty('x-content-type-options', 'nosniff');
    expect(response.headers).toHaveProperty('x-frame-options', 'DENY');
    expect(response.headers).toHaveProperty('strict-transport-security');
  });

  test('should not leak sensitive information in error messages', async () => {
    const response = await axios.post(`${API_URL}/auth/tokens/long`, {
      grant_type: 'client_credentials',
      client_id: 'test-client-123',
      client_secret: 'wrong-secret'
    }).catch(err => err.response);

    expect(response.status).toBe(401);
    expect(response.data.error_description).not.toMatch(/hash|bcrypt|database/i);
  });
});
```

### Manual Testing Procedures

#### Postman Collection for Testing

**Import this collection**: `cognito-auth-app/test/postman/auth-api-tests.postman_collection.json`

**Test Scenarios**:
1. ✅ Valid client credentials → 201 with token
2. ✅ Invalid client_id → 401 error
3. ✅ Invalid client_secret → 401 error
4. ✅ Missing required fields → 400 error
5. ✅ Invalid grant_type → 400 error
6. ✅ Token exchange with valid long token → 201 with short token
7. ✅ Token exchange with invalid token → 401 error
8. ✅ Token exchange with expired token → 401 error
9. ✅ Scope narrowing in token exchange → 201 with subset scopes
10. ✅ Token revocation → 204 No Content
11. ✅ Using revoked token → 401 error
12. ✅ Rate limiting enforcement → 429 error after threshold

#### CLI Testing Script

**File**: `cognito-auth-app/scripts/test-endpoints.sh`

```bash
#!/bin/bash
set -e

API_URL="https://j0dos52r5e.execute-api.us-east-1.amazonaws.com/dev"
CLIENT_ID="test-client-123"
CLIENT_SECRET="test-secret-456"

echo "=== C2M Authentication API Test Suite ==="
echo

# Test 1: Get long-term token
echo "Test 1: Get long-term token"
LONG_TOKEN_RESPONSE=$(curl -s -w "\nHTTP_STATUS:%{http_code}" \
  -X POST "${API_URL}/auth/tokens/long" \
  -H "Content-Type: application/json" \
  -d "{
    \"grant_type\": \"client_credentials\",
    \"client_id\": \"${CLIENT_ID}\",
    \"client_secret\": \"${CLIENT_SECRET}\"
  }")

HTTP_STATUS=$(echo "$LONG_TOKEN_RESPONSE" | tr -d '\n' | sed -e 's/.*HTTP_STATUS://')
LONG_TOKEN_BODY=$(echo "$LONG_TOKEN_RESPONSE" | sed -e 's/HTTP_STATUS:.*//')

if [ "$HTTP_STATUS" -eq 201 ]; then
  echo "✅ PASS: Got long-term token"
  LONG_TOKEN=$(echo "$LONG_TOKEN_BODY" | jq -r '.access_token')
  TOKEN_ID=$(echo "$LONG_TOKEN_BODY" | jq -r '.token_id')
else
  echo "❌ FAIL: Expected 201, got $HTTP_STATUS"
  echo "$LONG_TOKEN_BODY"
  exit 1
fi
echo

# Test 2: Exchange for short-term token
echo "Test 2: Exchange for short-term token"
SHORT_TOKEN_RESPONSE=$(curl -s -w "\nHTTP_STATUS:%{http_code}" \
  -X POST "${API_URL}/auth/tokens/short" \
  -H "Authorization: Bearer ${LONG_TOKEN}" \
  -H "Content-Type: application/json" \
  -d '{"scopes": ["jobs:submit"]}')

HTTP_STATUS=$(echo "$SHORT_TOKEN_RESPONSE" | tr -d '\n' | sed -e 's/.*HTTP_STATUS://')
SHORT_TOKEN_BODY=$(echo "$SHORT_TOKEN_RESPONSE" | sed -e 's/HTTP_STATUS:.*//')

if [ "$HTTP_STATUS" -eq 201 ]; then
  echo "✅ PASS: Got short-term token"
  SHORT_TOKEN=$(echo "$SHORT_TOKEN_BODY" | jq -r '.access_token')
else
  echo "❌ FAIL: Expected 201, got $HTTP_STATUS"
  echo "$SHORT_TOKEN_BODY"
  exit 1
fi
echo

# Test 3: Verify JWT structure
echo "Test 3: Verify JWT structure"
JWT_PARTS=$(echo "$SHORT_TOKEN" | tr '.' '\n' | wc -l)
if [ "$JWT_PARTS" -eq 3 ]; then
  echo "✅ PASS: JWT has 3 parts (header.payload.signature)"
  PAYLOAD=$(echo "$SHORT_TOKEN" | cut -d'.' -f2 | base64 -d 2>/dev/null | jq .)
  echo "Payload:"
  echo "$PAYLOAD"
else
  echo "❌ FAIL: JWT should have 3 parts, has $JWT_PARTS"
  exit 1
fi
echo

# Test 4: Revoke token
echo "Test 4: Revoke token"
REVOKE_RESPONSE=$(curl -s -w "\nHTTP_STATUS:%{http_code}" \
  -X POST "${API_URL}/auth/tokens/${TOKEN_ID}/revoke" \
  -H "Authorization: Bearer ${SHORT_TOKEN}")

HTTP_STATUS=$(echo "$REVOKE_RESPONSE" | tr -d '\n' | sed -e 's/.*HTTP_STATUS://')

if [ "$HTTP_STATUS" -eq 204 ]; then
  echo "✅ PASS: Token revoked"
else
  echo "❌ FAIL: Expected 204, got $HTTP_STATUS"
  exit 1
fi
echo

# Test 5: Verify revoked token is rejected
echo "Test 5: Verify revoked token is rejected"
REVOKED_TEST_RESPONSE=$(curl -s -w "\nHTTP_STATUS:%{http_code}" \
  -X POST "${API_URL}/auth/tokens/short" \
  -H "Authorization: Bearer ${LONG_TOKEN}" \
  -H "Content-Type: application/json" \
  -d '{}')

HTTP_STATUS=$(echo "$REVOKED_TEST_RESPONSE" | tr -d '\n' | sed -e 's/.*HTTP_STATUS://')

if [ "$HTTP_STATUS" -eq 401 ]; then
  echo "✅ PASS: Revoked token rejected"
else
  echo "❌ FAIL: Expected 401, got $HTTP_STATUS"
  exit 1
fi
echo

echo "=== All tests passed! ==="
```

**Run script**:
```bash
chmod +x scripts/test-endpoints.sh
./scripts/test-endpoints.sh
```

---

## Monitoring & Operations

### CloudWatch Dashboards

#### Authentication Dashboard

**What's Monitored**:
- Token issuance rates (long-term, short-term)
- Token revocation rates
- Failed authentication attempts
- API Gateway latency (p50, p90, p99)
- Lambda duration and errors
- DynamoDB read/write capacity
- Rate limit violations

**CDK Configuration**:
```typescript
const dashboard = new cloudwatch.Dashboard(this, 'AuthDashboard', {
  dashboardName: 'C2M-Auth-Dashboard'
});

dashboard.addWidgets(
  new cloudwatch.GraphWidget({
    title: 'Token Issuance Rate',
    left: [
      new cloudwatch.Metric({
        namespace: 'AWS/Lambda',
        metricName: 'Invocations',
        dimensionsMap: {
          FunctionName: issueLongTokenFunction.functionName
        },
        statistic: 'Sum',
        period: Duration.minutes(5)
      })
    ]
  }),
  new cloudwatch.GraphWidget({
    title: 'Authentication Errors',
    left: [
      new cloudwatch.Metric({
        namespace: 'AWS/Lambda',
        metricName: 'Errors',
        dimensionsMap: {
          FunctionName: issueLongTokenFunction.functionName
        },
        statistic: 'Sum',
        period: Duration.minutes(5)
      })
    ]
  })
);
```

### CloudWatch Alarms

#### Critical Alarms

**1. High Authentication Error Rate**
```typescript
new cloudwatch.Alarm(this, 'HighAuthErrorRate', {
  metric: issueLongTokenFunction.metricErrors({
    period: Duration.minutes(5)
  }),
  threshold: 10,
  evaluationPeriods: 2,
  alarmDescription: 'Authentication errors exceed threshold',
  actionsEnabled: true,
  alarmActions: [snsTopicForAlerts]
});
```

**2. Lambda Timeout**
```typescript
new cloudwatch.Alarm(this, 'LambdaTimeout', {
  metric: issueLongTokenFunction.metricDuration({
    period: Duration.minutes(5),
    statistic: 'Maximum'
  }),
  threshold: 25000, // 25 seconds (close to 30s timeout)
  evaluationPeriods: 1,
  alarmDescription: 'Lambda function nearing timeout',
  actionsEnabled: true,
  alarmActions: [snsTopicForAlerts]
});
```

**3. DynamoDB Throttling**
```typescript
new cloudwatch.Alarm(this, 'DynamoDBThrottling', {
  metric: tokenTable.metricUserErrors({
    period: Duration.minutes(5)
  }),
  threshold: 10,
  evaluationPeriods: 2,
  alarmDescription: 'DynamoDB throttling detected',
  actionsEnabled: true,
  alarmActions: [snsTopicForAlerts]
});
```

### Operational Runbook

#### Incident Response

**1. High Error Rate Alert**

**Diagnosis**:
```bash
# Check CloudWatch Logs for recent errors
aws logs tail /aws/lambda/issueLongToken-dev --since 15m --filter-pattern "ERROR"

# Check DynamoDB metrics
aws cloudwatch get-metric-statistics \
  --namespace AWS/DynamoDB \
  --metric-name UserErrors \
  --dimensions Name=TableName,Value=c2m-token-store-dev \
  --start-time $(date -u -d '15 minutes ago' +%Y-%m-%dT%H:%M:%S) \
  --end-time $(date -u +%Y-%m-%dT%H:%M:%S) \
  --period 300 \
  --statistics Sum
```

**Common Causes**:
- Secrets Manager unavailable → Check AWS Service Health Dashboard
- Cognito throttling → Increase rate limits or implement backoff
- DynamoDB capacity exceeded → Increase provisioned capacity or use on-demand

**Resolution**:
- Scale resources if capacity issue
- Fix code if logic error
- Engage AWS Support if service issue

**2. Token Validation Failures**

**Diagnosis**:
```bash
# Check authorizer logs
aws logs tail /aws/lambda/jwtAuthorizer-dev --since 15m --filter-pattern "FAIL"

# Check token in DynamoDB
aws dynamodb get-item \
  --table-name c2m-token-store-dev \
  --key '{"tokenId": {"S": "tok_xxxxx"}}'
```

**Common Causes**:
- Token revoked → Expected behavior
- Token expired → Check TTL settings
- Signing key rotated → Ensure old keys still valid during transition
- Clock skew → Check Lambda/client time sync

**Resolution**:
- If key rotation issue, rollback or ensure both keys work
- If clock skew, add buffer to expiry checks
- If genuine expiry, client needs to refresh

**3. Rate Limit Exceeded**

**Diagnosis**:
```bash
# Check WAF logs
aws wafv2 list-web-acls --scope REGIONAL --region us-east-1

# View blocked requests
aws logs tail /aws/wafv2/regional/web-acl-name --since 15m --filter-pattern "BLOCK"
```

**Common Causes**:
- Legitimate traffic spike → Increase rate limits
- DDoS attack → Investigate IP addresses, add blocks
- Misbehaving client → Contact customer

**Resolution**:
- Temporarily increase rate limits if legitimate
- Add IP-specific blocks for attacks
- Work with customer to fix client code

#### Maintenance Procedures

**1. Rotate JWT Signing Keys**

```bash
# Generate new RSA key pair
openssl genrsa -out private_new.pem 2048
openssl rsa -in private_new.pem -pubout -out public_new.pem

# Update Secrets Manager
aws secretsmanager update-secret \
  --secret-id c2m-api/prod/jwt-signing-key \
  --secret-string "{
    \"privateKey\": \"$(cat private_new.pem | sed 's/$/\\n/' | tr -d '\n')\",
    \"publicKey\": \"$(cat public_new.pem | sed 's/$/\\n/' | tr -d '\n')\",
    \"algorithm\": \"RS256\",
    \"createdAt\": \"$(date -u +%Y-%m-%dT%H:%M:%SZ)\"
  }"

# Keep old key for validation during transition (7 days)
# Update Lambda functions to use new key for signing
# After 7 days, remove old key
```

**2. Add New Client**

```bash
# Retrieve current secrets
CURRENT_SECRETS=$(aws secretsmanager get-secret-value \
  --secret-id c2m-api/prod/client-secrets \
  --query SecretString --output text)

# Add new client
NEW_SECRETS=$(echo "$CURRENT_SECRETS" | jq '. + {
  "new-client-456": {
    "client_id": "new-client-456",
    "client_secret": "'$(openssl rand -base64 32)'",
    "name": "New Customer Inc",
    "scopes": ["jobs:submit", "templates:read"],
    "customerId": "CUST-NEW-456",
    "createdAt": "'$(date -u +%Y-%m-%dT%H:%M:%SZ)'"
  }
}')

# Update secrets
aws secretsmanager put-secret-value \
  --secret-id c2m-api/prod/client-secrets \
  --secret-string "$NEW_SECRETS"
```

**3. Revoke All Tokens for a Client**

```bash
# Query all tokens for client
aws dynamodb query \
  --table-name c2m-token-store-prod \
  --index-name clientId-index \
  --key-condition-expression "clientId = :cid" \
  --expression-attribute-values '{":cid": {"S": "compromised-client-123"}}' \
  --projection-expression "tokenId" \
  --output json > tokens_to_revoke.json

# Revoke each token
cat tokens_to_revoke.json | jq -r '.Items[].tokenId.S' | while read TOKEN_ID; do
  aws dynamodb update-item \
    --table-name c2m-token-store-prod \
    --key "{\"tokenId\": {\"S\": \"$TOKEN_ID\"}}" \
    --update-expression "SET #status = :revoked" \
    --expression-attribute-names '{"#status": "status"}' \
    --expression-attribute-values '{":revoked": {"S": "revoked"}}'
  echo "Revoked $TOKEN_ID"
done
```

### Cost Optimization

#### Current Costs (Estimated)

| Service | Usage | Cost/Month |
|---------|-------|------------|
| API Gateway | 1M requests | $3.50 |
| Lambda | 1M invocations, 512MB, avg 1s | $8.35 |
| Cognito | 10,000 MAU | Free (under 50k) |
| DynamoDB | 25GB storage, on-demand | $6.25 |
| Secrets Manager | 3 secrets | $1.20 |
| CloudWatch Logs | 5GB logs, 90-day retention | $2.50 |
| CloudWatch Alarms | 10 alarms | $1.00 |
| **Total** | | **~$23/month** |

#### Cost Optimization Strategies

**1. Reduce Lambda Duration**
- Optimize code (reduce cold starts)
- Increase memory (more CPU = faster execution)
- Use Lambda Provisioned Concurrency for critical functions

**2. Optimize DynamoDB**
- Use on-demand billing for variable workloads
- Use provisioned billing for predictable workloads (cheaper)
- Enable DynamoDB auto-scaling

**3. Reduce CloudWatch Logs**
- Log only WARN and ERROR in production
- Reduce retention to 30 days for non-critical logs
- Use metric filters instead of storing all logs

**4. API Gateway Caching**
- Cache JWT authorizer results (5 minutes)
- Reduces Lambda invocations by ~80%

---

## Troubleshooting

### Common Issues

#### 1. "Invalid client" Error

**Symptom**:
```json
{
  "error": "invalid_client",
  "error_description": "Client authentication failed"
}
```

**Causes**:
- Wrong client_id or client_secret
- Client not configured in Secrets Manager
- Environment mismatch (dev credentials on prod)

**Diagnosis**:
```bash
# Check if client exists in Secrets Manager
aws secretsmanager get-secret-value \
  --secret-id c2m-api/dev/client-secrets \
  --query SecretString --output text | jq .

# Verify client_id in request matches secret
```

**Resolution**:
- Use correct credentials for environment
- Add client to Secrets Manager if missing
- Regenerate client_secret if compromised

#### 2. "Token expired" Error

**Symptom**:
```json
{
  "error": "invalid_token",
  "error_description": "Token has expired"
}
```

**Causes**:
- Token genuinely expired (15 min for short, 30-90 days for long)
- Clock skew between client and server
- Incorrect expiry calculation

**Diagnosis**:
```bash
# Decode JWT and check expiry
echo "eyJhbGciOiJSUzI1NiI..." | cut -d'.' -f2 | base64 -d | jq .exp

# Compare to current time
date +%s
```

**Resolution**:
- Refresh token before expiry (use 1-minute buffer)
- Fix clock skew (use NTP)
- Increase token TTL if too short

#### 3. "Unauthorized" on API Calls

**Symptom**:
```json
{
  "message": "Unauthorized"
}
```

**Causes**:
- Token not in Authorization header
- Wrong token format (not `Bearer <token>`)
- Token revoked
- Signature verification failed

**Diagnosis**:
```bash
# Check Authorization header format
curl -v https://api.c2m.com/jobs -H "Authorization: Bearer <token>"

# Check token in DynamoDB
aws dynamodb get-item \
  --table-name c2m-token-store-dev \
  --key '{"tokenId": {"S": "tok_xxxxx"}}'

# Check JWT signature
# (Use jwt.io or jwt-cli tool)
```

**Resolution**:
- Ensure header is `Authorization: Bearer <token>`
- Get new token if revoked
- Check signing key hasn't changed

#### 4. Rate Limiting (429 Too Many Requests)

**Symptom**:
```json
{
  "message": "Too Many Requests"
}
```

**Causes**:
- Exceeded WAF rate limit (10 req/min for auth endpoints)
- Exceeded API Gateway throttle limit
- Lambda concurrent execution limit reached

**Diagnosis**:
```bash
# Check WAF logs
aws logs tail /aws/wafv2/... --filter-pattern "BLOCK"

# Check API Gateway metrics
aws cloudwatch get-metric-statistics \
  --namespace AWS/ApiGateway \
  --metric-name Count \
  --dimensions Name=ApiName,Value=c2m-auth-api-dev \
  --start-time $(date -u -d '15 minutes ago' +%Y-%m-%dT%H:%M:%S) \
  --end-time $(date -u +%Y-%m-%dT%H:%M:%S) \
  --period 60 \
  --statistics Sum
```

**Resolution**:
- Implement exponential backoff in client
- Request rate limit increase (contact admin)
- Cache tokens to reduce auth requests

#### 5. CORS Issues

**Symptom**:
```
Access to fetch at 'https://api...' from origin 'https://app...' has been blocked by CORS policy
```

**Causes**:
- Origin not in allowed origins list
- Missing preflight OPTIONS handling
- Wrong CORS headers in response

**Diagnosis**:
```bash
# Check CORS preflight
curl -X OPTIONS https://api.../auth/tokens/long \
  -H "Origin: https://your-app.com" \
  -H "Access-Control-Request-Method: POST" \
  -v
```

**Resolution**:
- Add origin to allowed origins in API Gateway CORS config
- Ensure OPTIONS method is configured
- Check response headers include correct CORS headers

### Debugging Tools

#### 1. CloudWatch Logs Insights

**Query**: Find failed auth attempts by client
```sql
fields @timestamp, clientId, ipAddress, errorCode, errorMessage
| filter category = "AUTH" and success = false
| stats count() by clientId
| sort count() desc
```

**Query**: Track token lifecycle
```sql
fields @timestamp, tokenId, action, status
| filter tokenId = "tok_1234567890abcdef"
| sort @timestamp asc
```

**Query**: Detect unusual patterns
```sql
fields @timestamp, ipAddress, clientId
| filter category = "AUTH"
| stats count() by ipAddress, bin(5m)
| filter count() > 50
| sort @timestamp desc
```

#### 2. AWS X-Ray

**Enable tracing**:
```typescript
// CDK Stack
const api = new apigateway.RestApi(this, 'AuthApi', {
  deployOptions: {
    tracingEnabled: true
  }
});

const lambdaFunction = new lambda.Function(this, 'IssueLongToken', {
  tracing: lambda.Tracing.ACTIVE
});
```

**View traces**:
- Go to AWS X-Ray Console
- Filter by service: `c2m-auth-api`
- Analyze latency breakdown

#### 3. Local Testing with SAM CLI

```bash
# Install SAM CLI
brew install aws-sam-cli

# Start local API
sam local start-api --template-file cdk.out/CognitoAuthStack.template.json

# Test locally
curl -X POST http://localhost:3000/auth/tokens/long \
  -H "Content-Type: application/json" \
  -d '{"grant_type":"client_credentials",...}'
```

### Getting Help

#### 1. Check Documentation
- This guide (REPOSITORY_GUIDE.md)
- c2m-api-repo documentation
- AWS service documentation

#### 2. Review Logs
- CloudWatch Logs for Lambda functions
- API Gateway access logs
- CloudWatch Insights queries

#### 3. Check Status
- AWS Service Health Dashboard
- GitHub Issues (if applicable)

#### 4. Contact Support
- Internal: Security team
- External: AWS Support (if infrastructure issue)

---

## Multi-Tenancy & Customer Isolation

### The Challenge

With client credentials flow, the JWT token represents the **application client**, not a specific user. This creates a challenge:
- How do we ensure customers can only access their own data?
- How do we prevent cross-customer data leaks?
- How do we track which customer made which request?

### Solution Architecture

#### 1. Customer-Specific App Clients (Recommended)

**Approach**: Create separate Cognito app clients for each customer with custom metadata

**Implementation**:
```bash
# Create app client for Customer A
aws cognito-idp create-user-pool-client \
  --user-pool-id us-east-1_xxxxx \
  --client-name "c2m-acme-corp-prod" \
  --generate-secret \
  --allowed-oauth-flows "client_credentials" \
  --allowed-oauth-scopes "c2m-api/read" "c2m-api/write" \
  --client-metadata "customerId=CUST-A-12345" "customerName=Acme Corp"
```

**Benefits**:
- Each customer gets unique credentials
- Credentials can be revoked independently
- Customer context automatically in token
- Easy to track usage per customer

#### 2. Pre-Token Generation Lambda

**Purpose**: Automatically add customer context to JWT tokens

**CDK Configuration**:
```typescript
const preTokenLambda = new lambda.Function(this, 'PreTokenGeneration', {
  runtime: lambda.Runtime.NODEJS_20_X,
  handler: 'index.handler',
  code: lambda.Code.fromAsset('lambda/triggers/pre-token-generation')
});

userPool.addTrigger(
  cognito.UserPoolOperation.PRE_TOKEN_GENERATION,
  preTokenLambda
);
```

**Lambda Function**:
```typescript
// lambda/triggers/pre-token-generation/index.ts
export async function handler(event: any) {
  const clientId = event.request.userAttributes['custom:client_id'];

  // Fetch customer metadata from database or Secrets Manager
  const customerMetadata = await getCustomerMetadata(clientId);

  // Add custom claims to token
  event.response = {
    claimsOverrideDetails: {
      claimsToAddOrOverride: {
        'custom:customerId': customerMetadata.customerId,
        'custom:customerName': customerMetadata.customerName,
        'custom:allowedScopes': JSON.stringify(customerMetadata.scopes)
      }
    }
  };

  return event;
}
```

**Result**: JWT tokens contain customer context
```json
{
  "sub": "client-123",
  "iss": "c2m-api",
  "exp": 1640995200,
  "custom:customerId": "CUST-A-12345",
  "custom:customerName": "Acme Corp",
  "scopes": ["jobs:submit", "templates:read"]
}
```

#### 3. API-Level Enforcement

**JWT Authorizer**:
```typescript
// lambda/authorizers/jwt-authorizer.ts
export async function handler(event: any) {
  try {
    const token = extractToken(event.authorizationToken);
    const decoded = verifyJWT(token);

    // Extract customer context
    const customerId = decoded['custom:customerId'];

    if (!customerId) {
      throw new Error('No customer context in token');
    }

    // Generate IAM policy
    return {
      principalId: decoded.sub,
      policyDocument: generatePolicy('Allow', event.methodArn),
      context: {
        customerId: customerId,
        customerName: decoded['custom:customerName'],
        clientId: decoded.sub,
        scopes: JSON.stringify(decoded.scopes)
      }
    };
  } catch (error) {
    throw new Error('Unauthorized');
  }
}
```

**API Endpoint Validation**:
```typescript
// lambda/api/submit-job.ts
export async function handler(event: any) {
  // Customer ID is injected by authorizer
  const customerId = event.requestContext.authorizer.customerId;

  // Validate document ownership
  if (event.body.documentId) {
    const document = await dynamodb.get({
      TableName: 'documents',
      Key: { documentId: event.body.documentId }
    }).promise();

    if (document.Item.customerId !== customerId) {
      return {
        statusCode: 403,
        body: JSON.stringify({
          error: 'forbidden',
          error_description: 'Access denied to this resource'
        })
      };
    }
  }

  // Auto-tag all created resources with customer ID
  const job = {
    ...event.body,
    customerId: customerId,
    createdBy: event.requestContext.authorizer.clientId,
    createdAt: new Date().toISOString()
  };

  await dynamodb.put({
    TableName: 'jobs',
    Item: job
  }).promise();

  return {
    statusCode: 201,
    body: JSON.stringify({ jobId: job.jobId })
  };
}
```

### Database-Level Security

#### DynamoDB

**Schema Design**:
```typescript
{
  "PK": "CUST#CUST-A-12345",
  "SK": "JOB#job-123",
  "customerId": "CUST-A-12345",
  "jobData": { /* ... */ }
}
```

**Query Pattern**:
```typescript
// Always include customerId in queries
const result = await dynamodb.query({
  TableName: 'jobs',
  KeyConditionExpression: 'PK = :pk',
  ExpressionAttributeValues: {
    ':pk': `CUST#${customerId}`
  }
}).promise();
```

#### PostgreSQL Row-Level Security

```sql
-- Enable RLS
ALTER TABLE jobs ENABLE ROW LEVEL SECURITY;

-- Create policy
CREATE POLICY customer_isolation ON jobs
FOR ALL TO api_user
USING (customer_id = current_setting('app.current_customer_id'));

-- Set customer ID before queries
SET app.current_customer_id = 'CUST-A-12345';

-- Now queries automatically filtered
SELECT * FROM jobs; -- Only returns this customer's jobs
```

### Audit Logging

**Log Every Request**:
```typescript
// lambda/shared/audit-logger.ts
export function logAPIRequest(event: any) {
  const log = {
    timestamp: new Date().toISOString(),
    level: 'INFO',
    category: 'API',
    customerId: event.requestContext.authorizer.customerId,
    clientId: event.requestContext.authorizer.clientId,
    action: `${event.httpMethod} ${event.path}`,
    resourceId: extractResourceId(event),
    ipAddress: event.requestContext.identity.sourceIp,
    userAgent: event.requestContext.identity.userAgent,
    requestId: event.requestContext.requestId
  };

  console.log(JSON.stringify(log));
}
```

**Query Audit Logs**:
```sql
fields @timestamp, customerId, action, resourceId
| filter category = "API"
| filter customerId = "CUST-A-12345"
| sort @timestamp desc
```

### Testing Multi-Tenancy

**Test Cases**:

```typescript
describe('Multi-Tenancy Security', () => {
  test('Customer A cannot access Customer B data', async () => {
    // Get token for Customer A
    const tokenA = await getToken('customer-a-client-id', 'customer-a-secret');

    // Try to access Customer B's job
    const response = await axios.get('https://api.c2m.com/jobs/job-belonging-to-b', {
      headers: { Authorization: `Bearer ${tokenA}` }
    }).catch(err => err.response);

    expect(response.status).toBe(403);
    expect(response.data.error).toBe('forbidden');
  });

  test('Customer ID in token matches database records', async () => {
    const token = await getToken('customer-a-client-id', 'customer-a-secret');

    // Create job
    const createResponse = await axios.post('https://api.c2m.com/jobs', jobData, {
      headers: { Authorization: `Bearer ${token}` }
    });

    const jobId = createResponse.data.jobId;

    // Verify job in database has correct customer ID
    const dbRecord = await dynamodb.get({
      TableName: 'jobs',
      Key: { jobId }
    }).promise();

    // Extract customer ID from token
    const decoded = jwt.decode(token);
    expect(dbRecord.Item.customerId).toBe(decoded['custom:customerId']);
  });
});
```

### Best Practices

#### 1. Never Trust Client-Provided IDs

```typescript
// ❌ BAD - Client can forge customer ID
async function getJob(req: Request) {
  const customerId = req.body.customerId || req.headers['x-customer-id'];
  return await db.getJob(customerId, req.params.jobId);
}

// ✅ GOOD - Extract from validated token
async function getJob(req: Request) {
  const customerId = req.auth.customerId; // From authorizer
  return await db.getJob(customerId, req.params.jobId);
}
```

#### 2. Validate Every Access

```typescript
// ❌ BAD - Assumes caller owns resource
async function updateJob(req: Request) {
  return await db.updateJob(req.params.jobId, req.body);
}

// ✅ GOOD - Verify ownership first
async function updateJob(req: Request) {
  const job = await db.getJob(req.params.jobId);

  if (job.customerId !== req.auth.customerId) {
    throw new ForbiddenError('Access denied to this resource');
  }

  return await db.updateJob(req.params.jobId, req.body);
}
```

#### 3. Auto-Tag All Resources

```typescript
// ✅ GOOD - Always set customer ID on create
async function createJob(req: Request) {
  const job = {
    ...req.body,
    customerId: req.auth.customerId, // From token
    createdBy: req.auth.clientId,
    createdAt: new Date().toISOString()
  };

  return await db.createJob(job);
}
```

#### 4. Audit Everything

```typescript
// ✅ GOOD - Log all access attempts
async function accessResource(req: Request) {
  logger.audit({
    action: 'resource.access',
    customerId: req.auth.customerId,
    resourceId: req.params.id,
    allowed: true
  });

  return await db.getResource(req.params.id);
}
```

---

## Summary

This comprehensive guide consolidates all 22+ documentation files from the c2m-api-v2-security repository into a single authoritative reference.

**Key Takeaways**:
1. **Two-token JWT system** balances security and convenience
2. **Provider-agnostic architecture** allows swapping auth providers
3. **AWS-managed infrastructure** reduces operational burden
4. **Multi-tenancy support** through customer-specific tokens
5. **Comprehensive monitoring** with CloudWatch dashboards and alarms

**Next Steps**:
- Review cliff notes for quick reference
- Follow deployment guide for new environments
- Integrate with c2m-api-repo using provided scripts
- Implement customer isolation for multi-tenant applications

**For Questions**:
- Check this guide first
- Review CloudWatch Logs for errors
- Consult AWS documentation for service-specific issues
- Contact security team for complex issues

---

**Document Version**: 1.0
**Last Updated**: 2025-10-08
**Maintained By**: Security Team
**Repository**: https://github.com/faserrao/c2m-api-v2-security
