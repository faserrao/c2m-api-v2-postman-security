# Claude Code Context - C2M API V2 Security Repository

## Overview
This is the security repository for the C2M API V2 project, containing JWT authentication infrastructure and security components.

**STATUS UPDATE (2025-10-11):** This repository will become THE unified authentication service for the entire C2M API V2 ecosystem, handling both M2M (machine-to-machine) and User (human) authentication.

## Repository Purpose

### Current (M2M Authentication)
- AWS CDK infrastructure for authentication system
- JWT two-token authentication system (long-term 30-90 days + short-term 15 min)
- Client credentials flow for API integrations
- Postman pre-request scripts for automatic token refresh
- Used by: Postman collections, future production M2M integrations

### Planned (Unified Authentication Service)
**Will be extended to include:**
- ➕ User authentication (username/password for human users)
- ➕ User-to-credentials mapping (each user gets unique clientId/clientSecret)
- ➕ User management endpoints (login, logout, get credentials, rotate credentials)
- ➕ Cognito User Pool for human accounts (in addition to existing M2M pool)
- ➕ UserCredentials DynamoDB table (user→client mapping)

**Will serve:**
- ✅ c2m-api-v2-postman Postman collections (M2M auth - existing)
- ➕ c2m-api-v2-click2endpoint-developers (User auth - planned)
- ➕ c2m-api-v2-click2endpoint-business (User auth - planned)
- ➕ Future applications requiring authentication

**See:** `AUTHENTICATION_CONSOLIDATION_PLAN.md` in C2M_API_v2 root for full implementation plan

## GitHub Repository
- URL: https://github.com/click2mail/c2m-api-v2-postman-security
- Status: Private repository
- Created: 2025-09-09
- Migrated to click2mail organization: 2025-10-25

## Key Components

### AWS Infrastructure (CDK)
- **Stack**: C2MCognitoAuthStack-dev
- **API Gateway**: https://j0dos52r5e.execute-api.us-east-1.amazonaws.com/dev/
- **Components**:
  - Cognito User Pool for client management
  - API Gateway for auth endpoints
  - Lambda functions for token operations
  - DynamoDB for token storage with TTL

### Authentication Endpoints
- `POST /auth/tokens/long` - Issue long-term token (30-90 days)
- `POST /auth/tokens/short` - Exchange long-term for short-term token (15 min)
- `POST /auth/tokens/revoke` - Revoke tokens

### Postman Integration
- Pre-request script: `postman/scripts/jwt-auth-provider.js`
- Automatically manages token refresh
- Supports provider switching (can replace with CloudFlare, Auth0, etc.)

## Deployment
```bash
cd cognito-auth-app
npm install
npx cdk deploy
```

## Testing
```bash
# Test authentication flow
cd cognito-auth-app
./scripts/test-endpoints.sh

# Test with curl
curl -X POST https://j0dos52r5e.execute-api.us-east-1.amazonaws.com/dev/auth/tokens/long \
  -H "Content-Type: application/json" \
  -d '{"grant_type": "client_credentials", "client_id": "test-client-123", "client_secret": "super-secret-password-123"}'
```

## Integration with Main Repository
This security repo is used by the main C2M API repository during:
- Postman collection builds (provides auth pre-request scripts)
- CI/CD workflows (GitHub Actions checks out this repo)
- Local development (expects this repo at `../c2m-api-v2-security`)

## Important Notes
- Keep this repository separate for security isolation
- The JWT provider script allows switching auth providers without changing main API
- Test credentials are stored in AWS Secrets Manager
- Token storage uses DynamoDB with automatic TTL cleanup

## Session History
- 2025-10-11: **Authentication Consolidation Decision** - Repository designated as unified auth service
  - Decision made to extend this repo to handle ALL authentication (M2M + User)
  - Will add Cognito User Pool for human users (username/password)
  - Will add UserCredentials DynamoDB table (user→clientId/secret mapping)
  - Will add new endpoints: /auth/user/login, /auth/user/credentials, /auth/user/me
  - Keep existing M2M endpoints unchanged
  - Timeline: 5-week implementation (Infrastructure→Migration→Integration→Testing→Deployment)
  - Benefits: Single source of truth, per-user credential isolation, auto-fetch credentials, production-ready
  - Documents created: AUTHENTICATION_CONSOLIDATION_PLAN.md, CURRENT_AUTHENTICATION_FLOW_DIAGRAM.md
  - Next: Get approval, start Phase 1 (add Cognito User Pool + user Lambda functions)
- 2025-09-09: Repository created and pushed to GitHub
- 2025-09-05: Initial deployment to AWS
- 2025-09-04: Architecture designed with provider-agnostic approach