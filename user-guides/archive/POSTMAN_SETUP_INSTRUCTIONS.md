# Postman Setup Instructions for Cognito Authentication

## Step 1: Import Environment Variables

1. Open Postman
2. Click the **Environments** icon (gear) in the top right
3. Click **Import** 
4. Select the file: `postman-cognito-environment.json`
5. After import, click on the environment to edit values:

```
cognitoDomain: [YOUR-DOMAIN].auth.[REGION].amazoncognito.com
cognitoClientId: [YOUR-CLIENT-ID]
cognitoClientSecret: [YOUR-CLIENT-SECRET]
apiGatewayUrl: https://[YOUR-API-GATEWAY].execute-api.[REGION].amazonaws.com/prod
```

## Step 2: Add Pre-request Script to Collection

1. In Postman, select your **C2M API V2** collection
2. Click the **...** menu → **Edit**
3. Go to **Pre-request Script** tab
4. Copy the entire contents of `cognito-pre-request.js`
5. Paste into the script editor
6. Click **Save**

## Step 3: Remove Old Authentication

1. Still in Collection settings
2. Go to **Authorization** tab  
3. Set Type to **No Auth**
4. Click **Save**

> The pre-request script will handle all authentication automatically

## Step 4: Test Authentication

### Quick Test
1. Create a new request in the collection
2. Set method: **GET**
3. URL: `{{baseUrl}}/health` (or any test endpoint)
4. Click **Send**
5. Check the **Console** (View → Show Postman Console)

You should see:
```
Obtaining new token from AWS Cognito...
Cognito token obtained, expires in 3600 seconds
=== Customer Context ===
Customer ID: YOUR-CUSTOMER-ID
Authentication complete, Authorization header set
```

### Verify Headers
1. After sending, click **Headers** tab in the request
2. You should see:
   - `Authorization: Bearer eyJhbG...` (auto-added)
   - `X-Client-Id: your-client-id` (auto-added)

## Step 5: Collection-Wide Testing

Test that all requests now authenticate automatically:

### Test 1: Submit Single Document
```
POST {{baseUrl}}/jobs/submit/single/doc
Body: 
{
  "documentSourceIdentifier": {
    "documentId": "test-doc-123"
  },
  "jobOptions": {
    "documentClass": "businessLetter"
  },
  "recipientAddresses": [{
    "firstName": "Test",
    "lastName": "User",
    "address1": "123 Test St",
    "city": "Test City",
    "state": "CA",
    "zip": "12345"
  }]
}
```

### Test 2: Get Job Status
```
GET {{baseUrl}}/jobs/{jobId}/status
```

## Step 6: Debugging Tools

### Check Auth Status
Create a request with this Pre-request Script:
```javascript
pm.globals.get('debugCognitoAuth')();
```

### Force Token Refresh
```javascript
await pm.globals.get('refreshCognitoToken')();
```

### Clear All Tokens
```javascript
pm.globals.get('clearCognitoTokens')();
```

## Common Issues and Fixes

### Issue: "No authorization header"
**Fix**: Make sure environment is selected (top right dropdown)

### Issue: "401 Unauthorized" from Cognito
**Fix**: Verify credentials in environment:
- Client ID is correct
- Client Secret is correct (check for extra spaces)
- Domain doesn't include `https://`

### Issue: "403 Forbidden" from API
**Fix**: Token is valid but lacks permissions
- Check Cognito app client has correct scopes
- Verify API Gateway authorizer is configured

### Issue: Token not refreshing
**Fix**: Clear tokens and retry:
```javascript
pm.globals.get('clearCognitoTokens')();
```

## Environment Configuration Reference

### Development
```json
{
  "cognitoDomain": "c2m-dev.auth.us-east-1.amazoncognito.com",
  "cognitoClientId": "dev-client-id",
  "cognitoClientSecret": "dev-secret",
  "apiGatewayUrl": "https://dev-api.c2m.example.com"
}
```

### Production
```json
{
  "cognitoDomain": "c2m-prod.auth.us-east-1.amazoncognito.com",
  "cognitoClientId": "prod-client-id",
  "cognitoClientSecret": "prod-secret",
  "apiGatewayUrl": "https://api.c2m.example.com"
}
```

## Advanced Configuration

### Custom Scopes
Edit the pre-request script line 11:
```javascript
scope: pm.environment.get('cognitoScope') || 'c2m-api/read c2m-api/write c2m-api/bulk',
```

### Skip Auth for Specific Requests
Add to a request's Pre-request Script:
```javascript
pm.variables.set('skipAuth', true);
```

### Different Auth per Folder
1. Create folder in collection
2. Add folder-level Pre-request Script
3. Override specific auth behavior

## Monitoring Token Lifecycle

The Console shows full token lifecycle:
1. Initial token request
2. Token received with expiry
3. Customer context extracted
4. Automatic refresh before expiry
5. New token obtained

## Next Steps

1. ✅ Environment configured with Cognito credentials
2. ✅ Pre-request script added to collection
3. ✅ Test basic authentication working
4. ✅ Verify all API endpoints authenticate properly
5. 🔄 Set up multiple environments (dev/test/prod)
6. 🔄 Share collection with team members