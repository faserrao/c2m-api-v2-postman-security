# Postman Rebuild Summary - September 5, 2025

## What Was Rebuilt

### 1. API Definition
- **API ID**: 72171f42-24f4-4436-aeca-ff115bf5f8dd
- **Name**: C2mApiV2
- **Location**: APIs tab in Postman

### 2. Collections

#### Linked Collection (under API)
- **UID**: 46321051-20f03116-7068-4232-bcc4-e42b82f6e73d
- **Type**: API-linked collection
- **Purpose**: Reference collection linked to API definition

#### Test Collection (Standalone)
- **UID**: 46321051-ffd1a734-64f0-414f-82cf-3192ad453289
- **Type**: Standalone test collection
- **Features**: 
  - ✅ JWT Authentication pre-request script
  - ✅ Test assertions for all endpoints
  - ✅ Example data for all requests

### 3. Mock Server
- **Mock ID**: 6480522b-e3b9-4968-8ed8-4193fd0b58af
- **URL**: https://6480522b-e3b9-4968-8ed8-4193fd0b58af.mock.pstmn.io
- **Status**: Active

### 4. Environment
- **UID**: 46321051-2b02180d-bdb7-479c-a08f-79c0c32c5957
- **Name**: c2mapiv2-mock-env
- **Variables**:
  - `baseUrl`: Mock server URL (for testing)
  - `clientId`: (empty - needs to be set)
  - `clientSecret`: (empty - needs to be set)

## Authentication Configuration

The test collection includes JWT authentication that:
1. Automatically obtains long-term tokens
2. Exchanges them for short-term tokens
3. Adds `Authorization: Bearer <token>` to all requests
4. Skips auth for `/auth/*` endpoints

## Next Steps

### For Testing with Mock Server
1. In Postman, select the test collection
2. Select the mock environment
3. Run any request - it will use the mock server

### For Testing with Real Auth Endpoints
1. Import `postman/environments/c2m-api-dev.json`
2. This environment has:
   - Real auth endpoint URL: https://j0dos52r5e.execute-api.us-east-1.amazonaws.com/dev
   - Test credentials configured
3. Select this environment instead of the mock environment
4. The pre-request script will authenticate against real endpoints

## Files to Import into Postman

1. **Collection**: `postman/generated/c2mapiv2-test-collection-fixed.json`
2. **Dev Environment**: `postman/environments/c2m-api-dev.json`
3. **Mock Environment**: Already uploaded (select from environment dropdown)

## Important Notes

- The main API endpoints (jobs, templates, etc.) are NOT deployed yet
- Only authentication endpoints are live
- Mock server can be used to test the collection structure
- Real authentication can be tested with the dev environment