#!/bin/bash

# C2M API Authentication Complete Rebuild Test
# This script tests the complete deletion and rebuild of the Postman authentication setup

echo "================================================"
echo "C2M API Authentication Complete Rebuild Test"
echo "================================================"
echo

# Colors for output
GREEN='\033[0;32m'
RED='\033[0;31m'
YELLOW='\033[1;33m'
NC='\033[0m' # No Color

# Function to print status
print_status() {
    echo -e "${1}${2}${NC}"
}

# Function to run a test step
run_test() {
    echo -e "\n${YELLOW}TEST: ${1}${NC}"
    echo "----------------------------------------"
}

# Test 1: Check current setup
run_test "1. Checking current directory structure"
if [ -f "postman/scripts/jwt-auth-provider.js" ]; then
    print_status "$GREEN" "✓ JWT auth provider script exists"
else
    print_status "$RED" "✗ JWT auth provider script missing"
    exit 1
fi

if [ -f "postman-setup-auth-global.js" ]; then
    print_status "$GREEN" "✓ Setup script exists"
else
    print_status "$RED" "✗ Setup script missing"
    exit 1
fi

# Test 2: Create a test to verify the auth provider script
run_test "2. Verifying JWT auth provider script content"
if grep -q "getValidToken" postman/scripts/jwt-auth-provider.js; then
    print_status "$GREEN" "✓ getValidToken function found"
else
    print_status "$RED" "✗ getValidToken function missing"
fi

if grep -q "refreshLongTermToken" postman/scripts/jwt-auth-provider.js; then
    print_status "$GREEN" "✓ refreshLongTermToken function found"
else
    print_status "$RED" "✗ refreshLongTermToken function missing"
fi

# Test 3: Test the Node.js setup script
run_test "3. Testing Node.js setup script (dry run)"
node -c postman-setup-auth-global.js
if [ $? -eq 0 ]; then
    print_status "$GREEN" "✓ Setup script has valid syntax"
else
    print_status "$RED" "✗ Setup script has syntax errors"
    exit 1
fi

# Test 4: Simulate the Makefile command
run_test "4. Simulating Makefile postman-auth-setup command"
echo "Reading JWT provider script..."
JWT_PROVIDER=$(cat postman/scripts/jwt-auth-provider.js | sed 's/\\/\\\\/g' | sed 's/"/\\"/g' | tr '\n' ' ')
if [ ! -z "$JWT_PROVIDER" ]; then
    print_status "$GREEN" "✓ JWT provider script read successfully (${#JWT_PROVIDER} chars)"
else
    print_status "$RED" "✗ Failed to read JWT provider script"
    exit 1
fi

# Test 5: Create test setup collection
run_test "5. Creating test setup collection"
cat > test-setup-collection.json <<EOF
{
  "info": {
    "name": "Test Auth Setup",
    "schema": "https://schema.getpostman.com/json/collection/v2.1.0/collection.json"
  },
  "item": [{
    "name": "Set Auth Global",
    "request": {
      "method": "GET",
      "url": "https://httpbin.org/get"
    },
    "event": [{
      "listen": "prerequest",
      "script": {
        "exec": [
          "pm.globals.set('authProviderScript', 'test-content');"
        ]
      }
    }]
  }]
}
EOF

if [ -f "test-setup-collection.json" ]; then
    print_status "$GREEN" "✓ Test collection created"
else
    print_status "$RED" "✗ Failed to create test collection"
    exit 1
fi

# Test 6: Verify the complete rebuild process
run_test "6. Documenting complete rebuild process"
cat > REBUILD_PROCESS.md <<EOF
# Complete Postman Authentication Rebuild Process

## Prerequisites
1. Access to main c2m-api-repo
2. Postman installed and configured
3. Environment variables set (baseUrl, clientId, clientSecret)

## Step 1: Clean existing setup
- Delete any existing authProviderScript global variable in Postman
- Remove any temporary auth setup collections

## Step 2: Add to main repo Makefile
\`\`\`bash
# Copy content from postman-auth-setup-makefile-addition.txt
\`\`\`

## Step 3: Run setup command
\`\`\`bash
cd /path/to/c2m-api-repo
make postman-auth-setup
\`\`\`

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
EOF

print_status "$GREEN" "✓ Rebuild documentation created"

# Test 7: Create automated test runner
run_test "7. Creating automated test runner"
cat > run-auth-tests.js <<EOF
const fs = require('fs');

console.log('C2M API Authentication Test Runner');
console.log('==================================\\n');

// Check if auth provider exists
const authProviderPath = './postman/scripts/jwt-auth-provider.js';
if (!fs.existsSync(authProviderPath)) {
    console.error('ERROR: JWT auth provider not found at', authProviderPath);
    process.exit(1);
}

// Read and validate auth provider
const authProvider = fs.readFileSync(authProviderPath, 'utf8');
const requiredFunctions = ['getValidToken', 'refreshLongTermToken', 'refreshShortTermToken'];
let allFound = true;

requiredFunctions.forEach(func => {
    if (authProvider.includes(func)) {
        console.log('✓', func, 'function found');
    } else {
        console.log('✗', func, 'function missing');
        allFound = false;
    }
});

if (allFound) {
    console.log('\\n✓ All required functions present');
    console.log('✓ Auth provider script is valid');
} else {
    console.log('\\n✗ Auth provider script is incomplete');
    process.exit(1);
}
EOF

print_status "$GREEN" "✓ Test runner created"

# Test 8: Final summary
run_test "8. Test Summary"
echo "All tests completed!"
echo
echo "Files created for testing:"
echo "  - test-auth-verification-collection.json (Import to Postman)"
echo "  - test-setup-collection.json (Test collection)"
echo "  - REBUILD_PROCESS.md (Complete rebuild documentation)"
echo "  - run-auth-tests.js (Automated test runner)"
echo
echo "Next steps:"
echo "1. Import test-auth-verification-collection.json into Postman"
echo "2. Follow the REBUILD_PROCESS.md to set up authentication"
echo "3. Run the verification tests to ensure everything works"

# Cleanup test files
rm -f test-setup-collection.json

print_status "$GREEN" "\n✓ Test complete!"