# Customer Onboarding and App Client Management Guide

## Overview

Each customer in the C2M API system gets their own Cognito app client with unique credentials. This ensures complete isolation between customers and enables customer-specific configuration.

## Customer → App Client Association Flow

```
┌─────────────────┐     ┌──────────────────┐     ┌─────────────────┐
│ New Customer    │     │ Onboarding       │     │ AWS Cognito     │
│ Signs Up        ├────>│ Service          ├────>│ User Pool       │
└─────────────────┘     └────────┬─────────┘     └─────────────────┘
                                 │                         │
                                 │ Creates App Client      │
                                 │ c2m-acme-corp-prod     │
                                 │                         │
                                 ▼                         ▼
                        ┌─────────────────┐      ┌─────────────────┐
                        │ Customer DB     │      │ Metadata Table  │
                        │ customerId      │      │ clientId →      │
                        │ → clientId      │      │ customerId      │
                        └─────────────────┘      └─────────────────┘
```

## Implementation Options

### Option 1: Manual Process (Good for < 10 customers)

1. **Create App Client**
   ```bash
   # Run for each new customer
   ./scripts/create-customer-app-client.sh \
     --customer-name "Acme Corp" \
     --customer-id "acme-corp" \
     --plan "premium"
   ```

2. **Share Credentials**
   - Email secure link
   - Customer portal
   - Encrypted file transfer

3. **Track in Spreadsheet**
   | Customer | Customer ID | Client ID | Plan | Created |
   |----------|-------------|-----------|------|---------|
   | Acme Corp | acme-corp | 7abc... | Premium | 2024-01-15 |

### Option 2: Automated API (Good for 10-1000 customers)

Use the `customer-onboarding-example.js` implementation:

```javascript
// POST /api/customers/onboard
{
  "name": "Acme Corp",
  "email": "admin@acmecorp.com",
  "plan": "premium",
  "industry": "manufacturing",
  "region": "us-east"
}

// Response
{
  "customerId": "CUST-acme-corp-a1b2c3",
  "message": "Credentials sent to admin@acmecorp.com"
}
```

### Option 3: Self-Service Portal (Good for > 1000 customers)

1. **Customer Portal Features**:
   - Sign up with company details
   - Choose plan
   - Automatic app client creation
   - Download credentials
   - Manage multiple app clients
   - View usage statistics

2. **Portal Architecture**:
   ```
   Customer Portal (React/Vue)
         ↓
   Portal API (Node.js/Lambda)
         ↓
   ┌─────────────┬──────────────┬─────────────┐
   │ Cognito API │ Customer DB  │ Billing API │
   └─────────────┴──────────────┴─────────────┘
   ```

## Database Schema

### Customers Table
```sql
CREATE TABLE customers (
    customer_id VARCHAR(50) PRIMARY KEY,
    company_name VARCHAR(100) NOT NULL,
    email VARCHAR(100) UNIQUE NOT NULL,
    plan VARCHAR(20) NOT NULL,
    status VARCHAR(20) DEFAULT 'active',
    created_at TIMESTAMP DEFAULT NOW(),
    metadata JSONB
);

-- Index for email lookups
CREATE INDEX idx_customers_email ON customers(email);
```

### App Clients Table
```sql
CREATE TABLE app_clients (
    client_id VARCHAR(100) PRIMARY KEY,
    customer_id VARCHAR(50) NOT NULL REFERENCES customers(customer_id),
    environment VARCHAR(20) NOT NULL,
    status VARCHAR(20) DEFAULT 'active',
    created_at TIMESTAMP DEFAULT NOW(),
    rotated_at TIMESTAMP,
    expires_at TIMESTAMP,
    UNIQUE(customer_id, environment)
);

-- Index for customer lookups
CREATE INDEX idx_app_clients_customer ON app_clients(customer_id);
```

## Credential Management

### Initial Delivery

1. **Secure Email**:
   ```javascript
   // Send via AWS SES with encryption
   await sendSecureEmail({
     to: customer.email,
     subject: 'Your C2M API Credentials',
     template: 'credential-delivery',
     data: {
       portalUrl: `https://portal.c2m-api.com/credentials/${token}`,
       expiresIn: '24 hours'
     }
   });
   ```

2. **Secrets Manager**:
   ```javascript
   // Store in AWS Secrets Manager
   await secretsManager.createSecret({
     Name: `c2m/customers/${customerId}/api-credentials`,
     SecretString: JSON.stringify({
       clientId,
       clientSecret,
       apiEndpoint
     })
   });
   ```

### Rotation Policy

```javascript
// Automated rotation every 90 days
const rotationSchedule = {
  basic: 180,    // days
  premium: 90,   
  enterprise: 90 
};

// Grace period for old credentials
const gracePeriod = 7; // days
```

## Multi-Environment Setup

Each customer can have different app clients per environment:

```
Customer: Acme Corp
├── c2m-acme-corp-dev     (Development)
├── c2m-acme-corp-test    (Testing/Staging)
└── c2m-acme-corp-prod    (Production)
```

### Environment Creation Script
```bash
#!/bin/bash
# create-customer-environments.sh

CUSTOMER_ID=$1
CUSTOMER_NAME=$2

for ENV in dev test prod; do
  aws cognito-idp create-user-pool-client \
    --user-pool-id $USER_POOL_ID \
    --client-name "c2m-${CUSTOMER_ID}-${ENV}" \
    --generate-secret \
    --allowed-oauth-flows "client_credentials" \
    --allowed-oauth-scopes "c2m-api/read" "c2m-api/write"
done
```

## Plan-Based Configuration

### During Onboarding
```javascript
function determineConfiguration(plan) {
  const configs = {
    basic: {
      scopes: ['c2m-api/read', 'c2m-api/write'],
      rateLimit: '100/hour',
      maxRecipientsPerRequest: 100
    },
    premium: {
      scopes: ['c2m-api/read', 'c2m-api/write', 'c2m-api/bulk'],
      rateLimit: '1000/hour',
      maxRecipientsPerRequest: 1000
    },
    enterprise: {
      scopes: ['c2m-api/read', 'c2m-api/write', 'c2m-api/bulk', 'c2m-api/admin'],
      rateLimit: 'unlimited',
      maxRecipientsPerRequest: 10000
    }
  };
  
  return configs[plan];
}
```

## Monitoring and Auditing

### Track Customer Onboarding
```javascript
// CloudWatch Custom Metrics
await cloudwatch.putMetricData({
  Namespace: 'C2M/Customers',
  MetricData: [{
    MetricName: 'NewCustomerOnboarded',
    Value: 1,
    Dimensions: [
      { Name: 'Plan', Value: customer.plan },
      { Name: 'Region', Value: customer.region }
    ]
  }]
}).promise();
```

### Audit Log
```javascript
await auditLogger.log({
  action: 'CUSTOMER_ONBOARDED',
  customerId: customer.id,
  actor: 'system',
  metadata: {
    plan: customer.plan,
    appClientId: appClient.ClientId
  }
});
```

## Common Issues and Solutions

### Issue: Customer Lost Credentials
```bash
# Rotate credentials
aws cognito-idp update-user-pool-client \
  --user-pool-id $USER_POOL_ID \
  --client-id $CLIENT_ID \
  --generate-secret
```

### Issue: Need to Change Customer Plan
1. Update database record
2. Update Pre-Token Lambda metadata
3. Optional: Create new app client with new scopes

### Issue: Customer Acquisition/Merger
```javascript
// Transfer app clients to new parent customer
async function transferCustomer(fromCustomerId, toCustomerId) {
  // Update all app clients
  await db.update({
    TableName: 'app_clients',
    UpdateExpression: 'SET customer_id = :newId',
    ConditionExpression: 'customer_id = :oldId',
    ExpressionAttributeValues: {
      ':newId': toCustomerId,
      ':oldId': fromCustomerId
    }
  });
}
```

## Security Considerations

1. **Never Share Root Credentials**
   - Each customer gets their own isolated credentials
   - No shared secrets between customers

2. **Implement IP Whitelisting** (Optional)
   ```javascript
   // In Pre-Token Lambda
   if (metadata.allowedIPs?.length > 0) {
     const clientIP = event.request.userContextData?.sourceIp;
     if (!metadata.allowedIPs.includes(clientIP)) {
       throw new Error('IP not whitelisted');
     }
   }
   ```

3. **Monitor for Anomalies**
   - Unusual request patterns
   - Failed authentication attempts
   - Credential sharing indicators

## Next Steps

1. Choose your onboarding approach based on scale
2. Set up the database tables
3. Deploy the Pre-Token Generation Lambda
4. Create your first customer app client
5. Test the complete flow with Postman