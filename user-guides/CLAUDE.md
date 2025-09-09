# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project Overview

This is the C2M API V2 Security subdirectory - a dedicated space for security-related development, documentation, and testing for the C2M API project. The main API project is located in the parent directory at `../c2m-api-repo/`.

## Main Project Context

The C2M API V2 is a comprehensive document submission and mail processing API that follows this pipeline:
EBNF Data Dictionary → OpenAPI Specification → Postman Collection → Mock Server → API Documentation

Key features:
- JWT-based two-token authentication system
- Template-based endpoints for common use cases
- Support for 11 SDK languages
- Automated testing with Newman and Postman

## Common Security-Related Commands

### From Main Project Directory (`../c2m-api-repo/`)

```bash
# JWT Authentication Testing
make jwt-test                    # Run JWT authentication tests

# Test Security Headers and Authentication
make postman-collection-build-and-test  # Full pipeline including auth tests

# View JWT Implementation
cat tests/jwt-auth-tests.js     # JWT test implementation
cat JWT_AUTHENTICATION_README.md # JWT authentication guide
```

### Security Analysis Commands

```bash
# Analyze OpenAPI spec for security definitions
cd ../c2m-api-repo && grep -n "security\|bearer\|jwt" openapi/c2mapiv2-openapi-spec-final.yaml

# Check for sensitive data in environment files
cd ../c2m-api-repo && grep -E "(KEY|TOKEN|SECRET)" .env.example

# Review authentication endpoints
cd ../c2m-api-repo && grep -r "auth\|login\|token" postman/generated/
```

## Security Architecture

### JWT Authentication Flow
1. **Login**: `POST /auth/login` → Returns access token + refresh token
2. **Access**: Use access token in `Authorization: Bearer <token>` header
3. **Refresh**: `POST /auth/refresh` with refresh token → New access token
4. **Logout**: `POST /auth/logout` → Invalidates tokens

### Security Headers
- All API requests require JWT bearer token (except auth endpoints)
- CORS headers configured for allowed origins
- Rate limiting applied to prevent abuse

### Template Endpoints Security
Template endpoints inherit security settings:
- `/jobs/single-doc-job-template`
- `/jobs/multi-docs-job-template`
- `/jobs/multi-doc-merge-job-template`

## Security Testing Workflow

1. **Run security-focused tests**:
   ```bash
   cd ../c2m-api-repo
   make jwt-test
   make prism-mock-test  # Tests with mock including auth
   ```

2. **Review OpenAPI security definitions**:
   ```bash
   cd ../c2m-api-repo
   cat openapi/c2mapiv2-openapi-spec-final.yaml | grep -A10 "securitySchemes"
   ```

3. **Check Postman collection auth**:
   ```bash
   cd ../c2m-api-repo
   jq '.auth' postman/generated/C2M-API-V2.postman_collection.json
   ```

## Important Security Notes

1. **Never commit secrets**: Use `.env` files (gitignored) for API keys
2. **JWT tokens expire**: Access tokens are short-lived (15 min default)
3. **Refresh token rotation**: New refresh token issued on each refresh
4. **Environment segregation**: Separate Postman workspaces for dev/prod
5. **Mock server limitations**: Prism mock doesn't validate JWT signatures

## Security Development Guidelines

- Always validate JWT tokens on protected endpoints
- Use HTTPS for all API communications
- Implement proper CORS policies
- Follow OWASP API Security Top 10 guidelines
- Regular security audits of dependencies

## Quick Security Checks

```bash
# Check for hardcoded secrets
cd ../c2m-api-repo && grep -r "POSTMAN_.*_API_KEY\|JWT_SECRET" --exclude-dir=node_modules --exclude=".env*"

# Audit npm packages
cd ../c2m-api-repo && npm audit

# Review auth test coverage
cd ../c2m-api-repo && grep -c "describe\|it\|test" tests/jwt-auth-tests.js
```

## Related Documentation

From main project (`../c2m-api-repo/`):
- `JWT_AUTHENTICATION_README.md` - Complete JWT implementation guide
- `CONTRIBUTING.md` - Security contribution guidelines
- `tests/jwt-auth-tests.js` - JWT test implementation
- `.env.example` - Environment variable template