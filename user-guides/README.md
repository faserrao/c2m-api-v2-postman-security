# C2M API V2 Security - User Guides

**📖 For comprehensive documentation, see [REPOSITORY_GUIDE.md](../REPOSITORY_GUIDE.md)**

This directory contains documentation for the C2M API V2 JWT authentication service.

---

## 🚀 Quick Start

**New to C2M API Security?** Start here:

1. **Read [REPOSITORY_GUIDE.md](../REPOSITORY_GUIDE.md)** - Comprehensive guide with Cliff Notes section
2. **Configure AWS credentials** - Ensure AWS CLI is set up
3. **Deploy authentication service** - Run `npx cdk deploy` from `cognito-auth-app/`
4. **Test authentication endpoints** - Use provided test scripts

---

## 📚 Primary Documentation

### [REPOSITORY_GUIDE.md](../REPOSITORY_GUIDE.md) ⭐ **START HERE**

**Complete authentication service guide:**
- 📖 **Cliff Notes** (2-page quick reference)
- Two-token JWT system (long-term + short-term)
- AWS Cognito + Lambda + DynamoDB architecture
- CDK deployment procedures
- Postman integration
- Testing strategies
- Troubleshooting

---

## 🔧 Essential Commands

```bash
# Deploy authentication stack
cd cognito-auth-app
npx cdk deploy

# Test authentication
./scripts/test-endpoints.sh

# Get long-term token
curl -X POST https://j0dos52r5e.execute-api.us-east-1.amazonaws.com/dev/auth/tokens/long \
  -H "Content-Type: application/json" \
  -d '{"grant_type": "client_credentials", "client_id": "test-client-123", "client_secret": "test-secret-456"}'

# Exchange for short-term token
curl -X POST https://j0dos52r5e.execute-api.us-east-1.amazonaws.com/dev/auth/tokens/short \
  -H "Content-Type: application/json" \
  -d '{"longTermToken": "your-long-term-token"}'
```

See [REPOSITORY_GUIDE.md](../REPOSITORY_GUIDE.md) for complete command reference.

---

## 🏗️ Architecture

Two-token JWT authentication system:

```
Client Credentials → Long-Term Token (30-90 days) → Short-Term Token (15 min) → API Access
                            ↓                               ↓
                       DynamoDB Storage               Used for API requests
```

**Key Components:**
- AWS Cognito User Pool (client management)
- API Gateway (auth endpoints)
- Lambda functions (token operations)
- DynamoDB (token storage with TTL)

See [REPOSITORY_GUIDE.md](../REPOSITORY_GUIDE.md) for detailed architecture documentation.

---

## 🗂️ Archive

Previous versions of documentation are preserved in the `archive/` subdirectory for historical reference.

---

## 🆘 Getting Help

1. **Check [REPOSITORY_GUIDE.md](../REPOSITORY_GUIDE.md)** - Comprehensive troubleshooting section
2. **Review CloudWatch logs** - Lambda function diagnostics
3. **Test with curl** - Verify endpoints directly
4. **Check AWS Secrets Manager** - Test credentials storage

---

*Last Updated: 2025-10-08*
*Version: 2.0 - Consolidated into REPOSITORY_GUIDE.md*
