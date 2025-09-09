# AWS Cognito Authentication App for C2M API

## Overview

This AWS CDK application implements the C2M API's two-tier JWT authentication system using AWS Cognito, Lambda, and API Gateway. It provides the same security endpoints as the original API but leverages AWS managed services for enhanced security and scalability.

## Architecture

```
┌─────────────────┐     ┌──────────────────┐     ┌─────────────────┐
│   API Gateway   │────▶│  Lambda Functions │────▶│  AWS Cognito    │
│                 │     │                  │     │  User Pool      │
└─────────────────┘     └──────────────────┘     └─────────────────┘
         │                       │                         │
         │                       │                         │
         ▼                       ▼                         ▼
┌─────────────────┐     ┌──────────────────┐     ┌─────────────────┐
│ Cognito         │     │  DynamoDB        │     │  CloudWatch     │
│ Authorizer      │     │  (Token Store)   │     │  Logs           │
└─────────────────┘     └──────────────────┘     └─────────────────┘
```

## Features

- **Two-tier token system**: Long-term (30-90 days) and short-term (15 minutes) tokens
- **Multiple authentication methods**: Client credentials, OTP, and assertion-based
- **Token management**: Issue, exchange, and revoke tokens
- **Rate limiting**: Built-in AWS WAF integration
- **Audit logging**: CloudWatch Logs with encryption
- **Secure by default**: All AWS security best practices

## Token Architecture

### Long-term Tokens
- Stored as Cognito custom attributes
- 30-90 day expiration (configurable)
- Used to obtain short-term tokens
- Revocable through DynamoDB tracking

### Short-term Tokens
- Standard Cognito access tokens
- 15-minute expiration
- Used for API access
- Automatically validated by API Gateway

## Project Structure

```
cognito-auth-app/
├── README.md                    # This file
├── package.json                 # Node.js dependencies
├── tsconfig.json               # TypeScript configuration
├── cdk.json                    # CDK configuration
├── .env.example                # Environment variables template
├── lib/
│   ├── cognito-auth-stack.ts  # Main CDK stack
│   ├── constructs/
│   │   ├── auth-api.ts         # API Gateway construct
│   │   ├── cognito-pool.ts    # Cognito User Pool construct
│   │   └── lambda-functions.ts # Lambda functions construct
│   └── utils/
│       ├── constants.ts        # Configuration constants
│       └── types.ts            # TypeScript types
├── lambda/
│   ├── auth/
│   │   ├── issue-long-token.ts    # POST /auth/tokens/long
│   │   ├── issue-short-token.ts   # POST /auth/tokens/short
│   │   └── revoke-token.ts        # POST /auth/tokens/{tokenId}/revoke
│   ├── authorizers/
│   │   └── jwt-authorizer.ts      # Custom JWT authorizer
│   └── shared/
│       ├── cognito-client.ts      # Cognito SDK wrapper
│       ├── token-manager.ts       # Token management utilities
│       └── validators.ts          # Input validators
├── test/
│   ├── unit/                   # Unit tests
│   ├── integration/            # Integration tests
│   └── security/              # Security tests
└── scripts/
    ├── deploy.sh              # Deployment script
    ├── test-endpoints.sh      # Endpoint testing
    └── cleanup.sh             # Resource cleanup
```

## Quick Start

### Prerequisites

- AWS CLI configured with appropriate credentials
- Node.js 18.x or later
- AWS CDK CLI: `npm install -g aws-cdk`
- An AWS account with appropriate permissions

### Installation

```bash
# Clone the repository
cd cognito-auth-app

# Install dependencies
npm install

# Copy environment variables
cp .env.example .env

# Edit .env with your configuration
nano .env
```

### Deployment

```bash
# Bootstrap CDK (first time only)
npm run cdk:bootstrap

# Deploy the stack
npm run deploy

# Deploy with specific environment
npm run deploy:prod
```

### Testing

```bash
# Run all tests
npm test

# Run security tests only
npm run test:security

# Test endpoints
npm run test:endpoints
```

## API Endpoints

### 1. Issue Long-term Token
```bash
POST /auth/tokens/long

# Client credentials
{
  "grant_type": "client_credentials",
  "client_id": "your-client-id",
  "client_secret": "your-secret"
}

# Response
{
  "token_type": "Bearer",
  "access_token": "eyJ...",
  "expires_in": 2592000,
  "expires_at": "2024-02-01T00:00:00Z",
  "token_id": "tok_abc123"
}
```

### 2. Exchange for Short-term Token
```bash
POST /auth/tokens/short
Authorization: Bearer <long-term-token>

# Response
{
  "token_type": "Bearer",
  "access_token": "eyJ...",
  "expires_in": 900,
  "expires_at": "2024-01-01T12:15:00Z",
  "token_id": "tok_xyz789"
}
```

### 3. Revoke Token
```bash
POST /auth/tokens/{tokenId}/revoke
Authorization: Bearer <token-with-revoke-permission>

# Response
{
  "status": "revoked",
  "token_id": "tok_abc123"
}
```

## Security Features

### Built-in Protection
- **Rate limiting**: AWS WAF rules prevent brute force
- **DDoS protection**: AWS Shield Standard included
- **Encryption**: All data encrypted at rest and in transit
- **Audit logging**: Every authentication attempt logged
- **Token rotation**: Automatic key rotation for signing

### Compliance
- **HIPAA eligible**: When deployed with appropriate controls
- **PCI DSS**: No payment data stored
- **SOC 2**: Audit trails and access controls
- **GDPR**: Data residency and retention controls

## Configuration

### Environment Variables

```bash
# Required
AWS_REGION=us-east-1
ENVIRONMENT=production
CLIENT_ID_SECRET_NAME=c2m-api/client-secrets

# Optional
LONG_TOKEN_TTL=2592000  # 30 days in seconds
SHORT_TOKEN_TTL=900     # 15 minutes in seconds
ENABLE_WAF=true
LOG_RETENTION_DAYS=90
```

### CDK Context

```json
{
  "availability_zones": ["us-east-1a", "us-east-1b"],
  "enable_monitoring": true,
  "enable_xray": true,
  "rate_limit_rules": {
    "auth_endpoints": {
      "requests_per_minute": 10,
      "burst_limit": 20
    }
  }
}
```

## Monitoring

### CloudWatch Dashboards
- Authentication success/failure rates
- Token issuance metrics
- API latency and errors
- Rate limit violations

### Alarms
- Failed authentication spike
- High error rates
- DynamoDB throttling
- Lambda cold starts

## Cost Estimation

| Service | Free Tier | Estimated Monthly Cost |
|---------|-----------|----------------------|
| Cognito | 50,000 MAU | $0.00 - $275 |
| Lambda | 1M requests | $0.20 per 1M |
| API Gateway | 1M calls | $3.50 per 1M |
| DynamoDB | 25 GB | $0.25 per GB |
| CloudWatch | 5 GB logs | $0.50 per GB |

**Estimated total**: $5-50/month for moderate usage

## Development

### Local Testing

```bash
# Start local API Gateway
npm run start:local

# Run DynamoDB Local
npm run dynamodb:local

# Test with SAM CLI
sam local start-api
```

### Adding New Endpoints

1. Create Lambda function in `lambda/` directory
2. Add function to CDK stack
3. Configure API Gateway route
4. Add tests
5. Update documentation

## Troubleshooting

### Common Issues

1. **"Invalid client" error**
   - Verify client credentials in Secrets Manager
   - Check Cognito app client configuration

2. **"Token expired" error**
   - Tokens expire after configured TTL
   - Exchange long-term token for new short-term token

3. **Rate limit errors**
   - Implement exponential backoff
   - Contact admin to increase limits

### Debug Mode

```bash
# Enable debug logging
export DEBUG=true
npm run deploy

# View logs
aws logs tail /aws/lambda/auth-issue-long-token --follow
```

## Security Best Practices

1. **Never commit secrets** - Use AWS Secrets Manager
2. **Rotate credentials** - Implement automatic rotation
3. **Monitor usage** - Set up CloudWatch alarms
4. **Regular updates** - Keep dependencies current
5. **Least privilege** - Use minimal IAM permissions

## Support

For issues or questions:
1. Check CloudWatch Logs
2. Review the troubleshooting guide
3. Examine the test suite for examples
4. Contact the security team

## License

This implementation is part of the C2M API security project.