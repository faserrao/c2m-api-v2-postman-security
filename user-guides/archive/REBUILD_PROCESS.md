# Complete Postman Authentication Rebuild Process

## Prerequisites
1. Access to main c2m-api-repo
2. Postman installed and configured
3. Environment variables set (baseUrl, clientId, clientSecret)

## Step 1: Clean existing setup
- Delete any existing authProviderScript global variable in Postman
- Remove any temporary auth setup collections

## Step 2: Add to main repo Makefile
```bash
# Copy content from postman-auth-setup-makefile-addition.txt
```

## Step 3: Run setup command
```bash
cd /path/to/c2m-api-repo
make postman-auth-setup
```

## Step 4: Import and run setup collection
1. Import the generated setup collection into Postman
2. Run any request in the collection once
3. Verify authProviderScript global is set
4. Delete the temporary setup collection

## Step 5: Test authentication
1. Import test-auth-verification-collection.json
2. Run all tests to verify:
   - Global variable exists
   - Auth tokens are acquired
   - Headers are injected properly

## Verification Checklist
- [ ] authProviderScript global variable is set
- [ ] Pre-request scripts execute without errors
- [ ] Authorization header is added to requests
- [ ] Tokens refresh automatically
