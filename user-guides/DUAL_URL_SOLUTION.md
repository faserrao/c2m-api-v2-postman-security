# Dual URL Solution for Mock Testing with Authentication

## Problem Solved

When testing with a mock server, we need TWO different base URLs:
1. **Auth URL** - To get JWT tokens from the real authentication API
2. **Mock URL** - To send test requests to the mock server

Postman only allows ONE active environment at a time, so we can't use separate environments.

## Solution Implemented

### 1. Updated JWT Auth Provider Script
- Now uses `authUrl` for authentication endpoints
- Falls back to `baseUrl` for backward compatibility
- Authentication calls go to: `{{authUrl}}/auth/tokens/long` etc.

### 2. Created Unified Environments

#### Local Prism Mock Environment
- **Name**: C2M API - Mock Unified
- **ID**: 46321051-3ede35b5-ef85-409d-92de-4d79c4efabd3
- **baseUrl**: http://127.0.0.1:4010 (local Prism mock)
- **authUrl**: https://j0dos52r5e.execute-api.us-east-1.amazonaws.com/dev
- **Credentials**: Included

#### Postman Mock Server Environment  
- **Name**: C2M API - Postman Mock Unified
- **ID**: 46321051-4bed7e0d-0c89-4378-9639-b9ec28eb4d38
- **baseUrl**: https://4e4b9d7c-8adc-408a-865d-e78cfef5fddf.mock.pstmn.io
- **authUrl**: https://j0dos52r5e.execute-api.us-east-1.amazonaws.com/dev
- **Credentials**: Included

#### Production/Real API Environment
- **Name**: C2M API - Auto-Generated
- **ID**: 46321051-28e7119a-1ee7-4d89-82f6-00645ac3047e
- **baseUrl**: https://j0dos52r5e.execute-api.us-east-1.amazonaws.com/dev
- **authUrl**: https://j0dos52r5e.execute-api.us-east-1.amazonaws.com/dev
- **Credentials**: Included

## How It Works

1. **Pre-request Script**:
   - Calls `{{authUrl}}/auth/tokens/long` to get long-term token
   - Calls `{{authUrl}}/auth/tokens/short` to get short-term token
   - Adds Bearer token to request header

2. **API Request**:
   - Uses `{{baseUrl}}` for the actual API call
   - This can be mock server URL or real API URL

3. **Flow Example**:
   ```
   1. Pre-request: POST https://j0dos52r5e.execute-api.us-east-1.amazonaws.com/dev/auth/tokens/long
      → Get long-term token
   
   2. Pre-request: POST https://j0dos52r5e.execute-api.us-east-1.amazonaws.com/dev/auth/tokens/short
      → Get short-term token
   
   3. API Request: POST https://4e4b9d7c-8adc-408a-865d-e78cfef5fddf.mock.pstmn.io/jobs/single-doc
      → With Bearer token in header
   ```

## Usage in Postman

1. Select the appropriate environment:
   - **Local testing**: C2M API - Mock Unified
   - **Postman mock testing**: C2M API - Postman Mock Unified
   - **Real API testing**: C2M API - Auto-Generated

2. Run any request - authentication happens automatically

3. The pre-request script will:
   - Get real JWT tokens from the auth API
   - Add them to your request headers
   - Send the request to the mock or real API

## New Makefile Commands

```bash
# Generate unified mock environment
make postman-env-generate-mock-unified

# Upload unified mock environment
make postman-env-upload-mock-unified

# Test with unified mock environment
make postman-test-mock-unified
```

## Benefits

- ✅ Real JWT tokens for mock testing
- ✅ No manual token management
- ✅ Switch between mock and real API by changing environment
- ✅ Backward compatible with existing scripts