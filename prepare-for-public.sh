#!/bin/bash

echo "🔒 Preparing repository for public visibility..."

# Backup current .env
cp cognito-auth-app/.env cognito-auth-app/.env.private.backup

# Replace .env with sanitized version
echo "# AWS Configuration
AWS_REGION=us-east-1
AWS_ACCOUNT_ID=YOUR_AWS_ACCOUNT_ID

# Environment
ENVIRONMENT=dev
STACK_NAME=C2MCognitoAuthStack

# Cognito Configuration
USER_POOL_NAME=c2m-api-users
APP_CLIENT_NAME=c2m-api-client

# Token Configuration (seconds)
LONG_TOKEN_TTL=2592000  # 30 days
SHORT_TOKEN_TTL=900     # 15 minutes
MAX_LONG_TOKEN_TTL=7776000  # 90 days

# Security Configuration
ENABLE_WAF=true
ENABLE_XRAY=true
ENABLE_MONITORING=true

# Rate Limiting
AUTH_RATE_LIMIT_PER_MINUTE=10
AUTH_BURST_LIMIT=20
API_RATE_LIMIT_PER_MINUTE=60
API_BURST_LIMIT=100

# Secrets Manager
CLIENT_SECRETS_NAME=c2m-api/client-secrets
JWT_SIGNING_KEY_SECRET=c2m-api/jwt-signing-key

# DynamoDB Configuration
TOKEN_TABLE_NAME=c2m-token-store
TOKEN_TABLE_TTL_ATTRIBUTE=ttl

# CloudWatch Configuration
LOG_RETENTION_DAYS=90
ALARM_EMAIL=your-email@example.com

# API Configuration
API_DOMAIN_NAME=auth.c2m-api.example.com
API_CERTIFICATE_ARN=arn:aws:acm:us-east-1:123456789012:certificate/abc123

# Lambda Configuration
LAMBDA_MEMORY_SIZE=512
LAMBDA_TIMEOUT=30
LAMBDA_RESERVED_CONCURRENT_EXECUTIONS=10

# Testing Configuration
TEST_CLIENT_ID=test-client-123
TEST_CLIENT_SECRET=test-secret-456" > cognito-auth-app/.env

# Update .gitignore to exclude private files
echo "
# Private backups
*.private.backup
.env.private
" >> .gitignore

echo "✅ Repository prepared for public visibility"
echo ""
echo "⚠️  The following changes were made:"
echo "   - Replaced AWS Account ID with placeholder"
echo "   - Replaced email address with placeholder"
echo "   - Original .env backed up to .env.private.backup"
echo ""
echo "📋 Next steps:"
echo "   1. Review the changes"
echo "   2. Commit the sanitized .env file"
echo "   3. Make the repository public"