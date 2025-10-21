# C2M API V2 Authentication Architecture Summary

## Overview

The C2M API V2 uses a **two-tier authentication architecture** that provides both security and flexibility:

```
Clients (Postman, SDKs) → C2M API Auth Endpoints → AWS Cognito (or any provider)
```

## Key Architecture Decisions

### 1. API-Managed Authentication
- Clients call C2M API endpoints (`/auth/tokens/*`), NOT Cognito directly
- API handles all complexity of auth provider integration
- Allows switching auth providers without changing client code

### 2. Two-Token System
- **Long-term tokens** (30-90 days): For persistent authentication
- **Short-term tokens** (15 minutes): For actual API calls
- Reduces risk if short-term token is compromised

### 3. Provider Agnostic
- Currently uses AWS Cognito internally
- Can switch to Auth0, Okta, or custom auth without client changes
- Cognito is an implementation detail, not part of the API contract

## For API Users (Frontend)

### What You Need to Know
1. Use the pre-request script in Postman (`jwt-pre-request.js`)
2. Configure three environment variables:
   - `baseUrl`: API endpoint
   - `clientId`: Your client ID
   - `clientSecret`: Your client secret
3. The script handles everything else automatically

### What Happens
1. Script calls `POST /auth/tokens/long` with your credentials
2. Gets long-term token from API
3. Exchanges for short-term token via `POST /auth/tokens/short`
4. Adds token to all your API requests
5. Refreshes automatically before expiry

## For API Implementers (Backend)

### Your Responsibilities
1. Implement the three auth endpoints:
   - `POST /auth/tokens/long`
   - `POST /auth/tokens/short`
   - `POST /auth/tokens/{id}/revoke`

2. Internally integrate with Cognito (or chosen provider)
3. Issue your own JWT tokens (don't pass through Cognito tokens)
4. Track token lifecycle and customer context

### Cognito Integration (Internal Only)
```javascript
// This happens inside your API, hidden from clients
async function getLongTermToken(clientId, clientSecret) {
  // 1. Validate against your database
  const client = await validateClient(clientId, clientSecret);
  
  // 2. Get token from Cognito (internal step)
  const cognitoToken = await cognito.authenticate(clientId, clientSecret);
  
  // 3. Create YOUR token (not Cognito's)
  const c2mToken = createJWT({
    customerId: client.customerId,
    scopes: client.scopes
  });
  
  // 4. Return YOUR token to client
  return c2mToken;
}
```

## Benefits of This Architecture

1. **Flexibility**: Change auth providers without breaking clients
2. **Security**: Short-lived tokens for API calls
3. **Control**: Add custom logic, rate limiting, audit trails
4. **Migration**: Easy to move existing customers to new system
5. **Testing**: Can mock auth endpoints for development

## Common Misconceptions

### ❌ Wrong: "Postman calls Cognito directly"
✅ **Right**: Postman calls your API auth endpoints, which internally use Cognito

### ❌ Wrong: "We return Cognito tokens to clients"
✅ **Right**: API creates its own tokens, Cognito tokens stay internal

### ❌ Wrong: "Clients need to know about Cognito"
✅ **Right**: Cognito is hidden behind API endpoints

## Quick Reference

### Client Setup (Postman)
```javascript
// Environment variables
{
  "baseUrl": "https://api.c2m.com/v2",
  "clientId": "your-client-id",
  "clientSecret": "your-secret"
}
```

### API Endpoints
```
POST /auth/tokens/long    → Get long-term token
POST /auth/tokens/short   → Exchange for short-term token
POST /auth/tokens/{id}/revoke → Revoke any token
```

### Internal Flow
```
1. Client credentials → Your API
2. Your API → Validates client
3. Your API → Gets Cognito token (internal)
4. Your API → Issues C2M token
5. C2M token → Back to client
```

This architecture provides the best of both worlds: enterprise-grade security (Cognito) with complete control and flexibility (your API layer).