# AWS Cognito Integration Guide for C2M API

This guide explains how to integrate AWS Cognito authentication directly in Postman for the C2M API.

## Overview

The C2M API uses AWS Cognito for authentication. This implementation uses the OAuth 2.0 Client Credentials grant type, which is suitable for machine-to-machine authentication.

### Client Credentials Flow Explained

The client credentials flow is designed for:
- **Machine-to-Machine (M2M) authentication** - No user context needed
- **Backend services** - The application itself is the client
- **API integrations** - Each partner/customer gets their own app client
- **No user accounts required** - Authentication is based on client ID + secret only

This is a **production-ready pattern** used by many organizations for B2B APIs.

## Prerequisites

1. AWS Cognito User Pool configured with:
   - App client with client credentials flow enabled
   - Client secret generated
   - Resource server with appropriate scopes defined
   - Custom domain configured (optional but recommended)

2. API Gateway configured to validate Cognito tokens

## Setup Instructions

### 1. Configure Postman Environment Variables

Create or update your Postman environment with these variables:

```javascript
{
  // AWS Cognito Configuration
  "cognitoDomain": "your-domain.auth.us-east-1.amazoncognito.com",
  "cognitoRegion": "us-east-1",
  "cognitoClientId": "your-app-client-id",
  "cognitoClientSecret": "your-app-client-secret",
  "cognitoScope": "c2m-api/read c2m-api/write",
  
  // API Configuration
  "apiGatewayUrl": "https://api.example.com/v1",
  "baseUrl": "{{apiGatewayUrl}}"
}
```

### 2. Add Pre-request Script to Collection

1. In Postman, select your C2M API collection
2. Go to the "Pre-request Script" tab at the collection level
3. Copy the contents of `cognito-pre-request.js` into the script editor
4. Save the collection

### 3. Configure Individual Requests

The pre-request script automatically adds the Authorization header to all requests. No additional configuration is needed for individual requests.

## How It Works

### Authentication Flow

1. **Initial Request**: When you make an API request, the pre-request script runs
2. **Token Check**: Script checks if a valid token exists in the environment
3. **Token Request**: If no valid token, script requests one from Cognito:
   ```
   POST https://{cognitoDomain}/oauth2/token
   Authorization: Basic {base64(clientId:clientSecret)}
   Content-Type: application/x-www-form-urlencoded
   
   grant_type=client_credentials&scope={scope}
   ```
4. **Token Storage**: Access token is stored with expiry time
5. **Header Injection**: Authorization header is added to your request:
   ```
   Authorization: Bearer {access_token}
   ```

### Token Management

- Tokens are automatically refreshed when expired
- 1-minute buffer before expiry to prevent edge cases
- Token expiry is tracked in Unix timestamp format

## Environment-Specific Configuration

### Development Environment
```javascript
{
  "cognitoDomain": "c2m-dev.auth.us-east-1.amazoncognito.com",
  "cognitoClientId": "dev-client-id",
  "cognitoClientSecret": "dev-client-secret",
  "apiGatewayUrl": "https://api-dev.c2m.example.com/v1"
}
```

### Production Environment
```javascript
{
  "cognitoDomain": "c2m-prod.auth.us-east-1.amazoncognito.com",
  "cognitoClientId": "prod-client-id",
  "cognitoClientSecret": "prod-client-secret",
  "apiGatewayUrl": "https://api.c2m.example.com/v1"
}
```

## Troubleshooting

### Common Issues

1. **401 Unauthorized from Cognito**
   - Check client ID and secret are correct
   - Verify client credentials grant is enabled in Cognito
   - Ensure the app client has a secret generated

2. **403 Forbidden from API**
   - Verify the scope requested matches what's configured in Cognito
   - Check API Gateway is configured to validate the correct user pool
   - Ensure the resource server has the required scopes

3. **Invalid_scope error**
   - Check that scopes are defined in Cognito resource server
   - Format: `{resource-server-identifier}/{scope-name}`

### Debug Commands

Run these in Postman's console:

```javascript
// Check current token status
pm.globals.get('debugCognitoAuth')();

// Manually refresh token
await pm.globals.get('refreshCognitoToken')();

// Clear all tokens
pm.globals.get('clearCognitoTokens')();
```

### Manual Token Test

Test Cognito directly with curl:

```bash
curl -X POST https://your-domain.auth.us-east-1.amazoncognito.com/oauth2/token \
  -H "Authorization: Basic $(echo -n 'client-id:client-secret' | base64)" \
  -H "Content-Type: application/x-www-form-urlencoded" \
  -d "grant_type=client_credentials&scope=c2m-api/read+c2m-api/write"
```

## Security Best Practices

1. **Environment Security**
   - Never commit client secrets to version control
   - Use Postman's environment secrets feature
   - Rotate client secrets regularly

2. **Scope Management**
   - Request only necessary scopes
   - Use separate clients for different access levels
   - Implement least-privilege principle

3. **Token Handling**
   - Tokens are stored in Postman environment (memory)
   - Clear tokens after testing sessions
   - Don't log tokens in production

## AWS Cognito Configuration Checklist

- [ ] User Pool created
- [ ] App client created with:
  - [ ] Client secret generated
  - [ ] Client credentials grant enabled
  - [ ] No user pool auth flows enabled (for M2M)
- [ ] Resource server created with:
  - [ ] Identifier: `c2m-api`
  - [ ] Scopes: `read`, `write`, etc.
- [ ] App client has resource server scopes assigned
- [ ] Custom domain configured (optional)
- [ ] API Gateway authorizer configured

## Integration with CI/CD

For automated testing:

```javascript
// Set environment variables in CI
process.env.COGNITO_DOMAIN = 'your-domain.auth.region.amazoncognito.com';
process.env.COGNITO_CLIENT_ID = 'your-client-id';
process.env.COGNITO_CLIENT_SECRET = secrets.COGNITO_CLIENT_SECRET;

// Run Newman with environment
newman run collection.json \
  --environment cognito-env.json \
  --env-var "cognitoClientSecret=$COGNITO_CLIENT_SECRET"
```

## Migration from API Auth Endpoints

If migrating from the previous setup that used `/auth/tokens/*` endpoints:

1. Update environment variables (add Cognito-specific ones)
2. Replace the pre-request script with `cognito-pre-request.js`
3. Remove any auth-specific request configurations
4. Test all endpoints to ensure proper authentication

## Customer Data Isolation and Multi-Tenancy

### The Challenge

With client credentials flow, the token represents the app client, not a user. You need additional mechanisms to ensure customers can only access their own data.

### Solution Patterns

#### 1. **Customer-Specific App Clients** (Recommended)

Create separate app clients for each customer with custom attributes:

```bash
# Customer A
Client ID: c2m-customer-a-prod
Custom Claims: { customerId: "CUST-A-12345", customerName: "Acme Corp" }

# Customer B  
Client ID: c2m-customer-b-prod
Custom Claims: { customerId: "CUST-B-67890", customerName: "Widget Inc" }
```

#### 2. **Pre-Token Generation Lambda**

Add customer context to tokens automatically:

```javascript
// Lambda function triggered before token generation
exports.handler = async (event) => {
    const clientMetadata = await getClientMetadata(event.request.clientId);
    
    event.response = {
        claimsOverrideDetails: {
            claimsToAddOrOverride: {
                'custom:customerId': clientMetadata.customerId,
                'custom:customerName': clientMetadata.customerName,
                'custom:allowedScopes': clientMetadata.allowedScopes
            }
        }
    };
    
    return event;
};
```

#### 3. **API-Level Enforcement**

The API must validate customer context on every request:

```javascript
// API Gateway Lambda Authorizer
exports.handler = async (event) => {
    const token = await validateCognitoToken(event.authorizationToken);
    
    // Extract customer context from token
    const customerId = token['custom:customerId'];
    
    if (!customerId) {
        throw new Error('No customer context in token');
    }
    
    return {
        principalId: token.client_id,
        policyDocument: generatePolicy('Allow', event.methodArn),
        context: {
            customerId: customerId,
            clientId: token.client_id,
            scopes: token.scope
        }
    };
};
```

```javascript
// In your API endpoints
app.post('/jobs/submit/*', authenticate, async (req, res) => {
    const customerId = req.auth.customerId; // From authorizer context
    
    // Validate document ownership
    if (req.body.documentId) {
        const doc = await getDocument(req.body.documentId);
        if (doc.customerId !== customerId) {
            return res.status(403).json({ error: 'Access denied to this resource' });
        }
    }
    
    // Auto-tag all created resources
    req.body.customerId = customerId;
    req.body.createdBy = req.auth.clientId;
    
    // Process request...
});
```

### Production Architecture Options

#### Option 1: Shared Infrastructure (Most Common)
```
┌─────────────────┐     ┌─────────────────┐     ┌─────────────────┐
│   Customer A    │     │   Customer B    │     │   Customer C    │
│ Client: c2m-a   │     │ Client: c2m-b   │     │ Client: c2m-c   │
└────────┬────────┘     └────────┬────────┘     └────────┬────────┘
         │                       │                       │
         └───────────────────────┴───────────────────────┘
                                 │
                         ┌───────▼────────┐
                         │ AWS Cognito    │
                         │ User Pool      │
                         └───────┬────────┘
                                 │
                         ┌───────▼────────┐
                         │ API Gateway    │
                         │ + Authorizer   │
                         └───────┬────────┘
                                 │
                         ┌───────▼────────┐
                         │   Your API     │
                         │ (Validates     │
                         │  customerId)   │
                         └───────┬────────┘
                                 │
                         ┌───────▼────────┐
                         │   Database     │
                         │ (Row-level     │
                         │  security)     │
                         └────────────────┘
```

#### Option 2: Isolated Resources per Customer
- Separate API Gateway deployments
- Separate databases or schemas
- Higher cost but complete isolation

### Best Practices for Multi-Tenant Security

1. **Never Trust Client-Provided IDs**
   ```javascript
   // ❌ BAD - Client can forge customer ID
   const customerId = req.body.customerId || req.headers['x-customer-id'];
   
   // ✅ GOOD - Extract from validated token
   const customerId = req.auth.customerId; // From authorizer
   ```

2. **Database-Level Security**
   ```sql
   -- PostgreSQL Row Level Security
   CREATE POLICY customer_isolation ON documents
   FOR ALL TO api_user
   USING (customer_id = current_setting('app.current_customer_id'));
   ```

3. **Audit Everything**
   ```javascript
   logger.info('API Request', {
       customerId: req.auth.customerId,
       clientId: req.auth.clientId,
       action: 'document.create',
       resource: req.body.documentId,
       ip: req.ip,
       timestamp: new Date().toISOString()
   });
   ```

4. **Separate Scopes per Customer Type**
   ```
   # Standard Customer
   Scopes: c2m-api/read, c2m-api/write
   
   # Premium Customer  
   Scopes: c2m-api/read, c2m-api/write, c2m-api/bulk, c2m-api/analytics
   
   # Partner Integration
   Scopes: c2m-api/read, c2m-api/write, c2m-api/admin
   ```

### Setting Up Customer Isolation in Cognito

1. **Create App Client with Metadata**
   ```bash
   aws cognito-idp create-user-pool-client \
     --user-pool-id us-east-1_xxxxx \
     --client-name "c2m-acme-corp-prod" \
     --generate-secret \
     --allowed-oauth-flows "client_credentials" \
     --allowed-oauth-scopes "c2m-api/read" "c2m-api/write" \
     --client-metadata "customerId=CUST-A-12345" "customerName=Acme Corp"
   ```

2. **Configure Pre-Token Lambda**
   ```bash
   aws cognito-idp update-user-pool \
     --user-pool-id us-east-1_xxxxx \
     --lambda-config '{
       "PreTokenGeneration": "arn:aws:lambda:region:account:function:AddCustomerClaims"
     }'
   ```

3. **Update API Gateway Authorizer**
   - Extract and validate customer claims
   - Pass customer context to Lambda/API
   - Cache authorization results by customer

### Testing Customer Isolation

Add to your Postman tests:

```javascript
// Test: Verify customer context is present
pm.test("Token contains customer ID", function () {
    const token = pm.environment.get('cognitoAccessToken');
    const payload = JSON.parse(atob(token.split('.')[1]));
    
    pm.expect(payload).to.have.property('custom:customerId');
    console.log('Customer ID:', payload['custom:customerId']);
});

// Test: Cannot access other customer's data
pm.test("403 when accessing other customer data", function () {
    // Attempt to access document with different customer ID
    pm.expect(pm.response.code).to.equal(403);
});
```

## Next Steps

1. Test authentication with a simple GET request
2. Verify token refresh works correctly
3. Test with your actual API endpoints
4. Set up separate environments for dev/staging/prod
5. Configure customer-specific app clients
6. Implement and test customer data isolation
7. Document your specific Cognito configuration