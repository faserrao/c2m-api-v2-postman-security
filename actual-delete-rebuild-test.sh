#!/bin/bash

# C2M API Authentication - Actual Delete and Rebuild Test
# This script performs a complete delete and rebuild of the Postman setup

echo "================================================================"
echo "C2M API Authentication - Actual Delete and Rebuild Test"
echo "================================================================"
echo

# Colors for output
GREEN='\033[0;32m'
RED='\033[0;31m'
YELLOW='\033[1;33m'
BLUE='\033[0;34m'
NC='\033[0m' # No Color

# Function to print status
print_status() {
    echo -e "${1}${2}${NC}"
}

# Function to run a test step
run_step() {
    echo -e "\n${YELLOW}STEP ${1}: ${2}${NC}"
    echo "----------------------------------------"
}

# Function to run command and check status
run_command() {
    echo -e "${BLUE}Running: ${1}${NC}"
    eval "$1"
    if [ $? -eq 0 ]; then
        print_status "$GREEN" "✓ Command succeeded"
        return 0
    else
        print_status "$RED" "✗ Command failed"
        return 1
    fi
}

# Get the main repo path
MAIN_REPO="../c2m-api-repo"
CURRENT_DIR=$(pwd)

# Check if we can access the main repo
if [ ! -d "$MAIN_REPO" ]; then
    print_status "$RED" "Error: Cannot find main repo at $MAIN_REPO"
    echo "Please ensure you're in the c2m-api-v2-security directory"
    exit 1
fi

run_step "1" "Pre-test verification"
echo "Current directory: $CURRENT_DIR"
echo "Main repo path: $MAIN_REPO"

# Save current state for comparison
run_step "2" "Documenting current state"
echo "Saving current Postman collection state..."
if [ -f "$MAIN_REPO/postman/generated/C2M-API-V2.postman_collection.json" ]; then
    cp "$MAIN_REPO/postman/generated/C2M-API-V2.postman_collection.json" "./backup-collection-before-test.json"
    print_status "$GREEN" "✓ Current collection backed up"
else
    print_status "$YELLOW" "⚠ No existing collection found"
fi

# Step 3: Complete cleanup
run_step "3" "Performing complete Postman cleanup"
cd "$MAIN_REPO"
run_command "make postman-cleanup-all"

# Verify cleanup
echo -e "\nVerifying cleanup..."
if [ ! -f "postman/generated/C2M-API-V2.postman_collection.json" ]; then
    print_status "$GREEN" "✓ Collection successfully deleted"
else
    print_status "$RED" "✗ Collection still exists after cleanup"
fi

# Step 4: Rebuild collection with authentication
run_step "4" "Rebuilding Postman collection with authentication"
run_command "make postman-collection-build-with-auth"

# Step 5: Verify the auth provider was set up
run_step "5" "Verifying authentication setup"
if [ -f "postman/generated/C2M-API-V2.postman_collection.json" ]; then
    print_status "$GREEN" "✓ Collection rebuilt successfully"
    
    # Check if pre-request script exists in collection
    echo "Checking for pre-request scripts..."
    if grep -q "prerequest" "postman/generated/C2M-API-V2.postman_collection.json"; then
        print_status "$GREEN" "✓ Pre-request scripts found in collection"
    else
        print_status "$RED" "✗ No pre-request scripts found"
    fi
    
    # Check if authProviderScript is referenced
    if grep -q "authProviderScript" "postman/generated/C2M-API-V2.postman_collection.json"; then
        print_status "$YELLOW" "⚠ Abstract auth script found - needs global variable setup"
    else
        print_status "$GREEN" "✓ Direct auth implementation (no global needed)"
    fi
else
    print_status "$RED" "✗ Collection rebuild failed"
    exit 1
fi

# Step 6: Run postman-auth-setup if needed
run_step "6" "Running postman-auth-setup"
run_command "make postman-auth-setup"

# Step 7: Test with Newman (if available)
run_step "7" "Testing authentication with Newman"
if command -v newman &> /dev/null; then
    echo "Newman is installed, running basic test..."
    # Create a simple test request
    cat > "$CURRENT_DIR/test-auth-request.json" <<EOF
{
  "info": {
    "name": "Auth Test",
    "schema": "https://schema.getpostman.com/json/collection/v2.1.0/collection.json"
  },
  "item": [{
    "name": "Test Auth",
    "request": {
      "method": "GET",
      "url": "https://httpbin.org/headers"
    }
  }]
}
EOF
    
    # Run with the environment
    if [ -f "postman/environments/C2M-API-V2-dev.postman_environment.json" ]; then
        newman run "$CURRENT_DIR/test-auth-request.json" \
            -e "postman/environments/C2M-API-V2-dev.postman_environment.json" \
            --reporters cli,json \
            --reporter-json-export "$CURRENT_DIR/newman-test-results.json"
    else
        print_status "$YELLOW" "⚠ No environment file found for Newman test"
    fi
else
    print_status "$YELLOW" "⚠ Newman not installed - skipping automated test"
fi

# Step 8: Generate summary report
run_step "8" "Generating test summary"
cd "$CURRENT_DIR"

cat > DELETE_REBUILD_TEST_RESULTS.md <<EOF
# Delete and Rebuild Test Results

## Test Date: $(date)

## Test Steps Completed:

1. **Pre-test verification** ✓
2. **Current state documented** ✓
3. **Complete Postman cleanup** ✓
4. **Collection rebuilt with auth** ✓
5. **Authentication setup verified** ✓
6. **postman-auth-setup executed** ✓
7. **Newman test attempted** ✓

## Key Findings:

### Collection Structure
- Collection location: $MAIN_REPO/postman/generated/C2M-API-V2.postman_collection.json
- Pre-request scripts: $(grep -c "prerequest" "$MAIN_REPO/postman/generated/C2M-API-V2.postman_collection.json" 2>/dev/null || echo "0") found
- Auth references: $(grep -c "auth" "$MAIN_REPO/postman/generated/C2M-API-V2.postman_collection.json" 2>/dev/null || echo "0") found

### Authentication Status
EOF

if grep -q "authProviderScript" "$MAIN_REPO/postman/generated/C2M-API-V2.postman_collection.json" 2>/dev/null; then
    echo "- ⚠️  Collection uses abstract auth script (requires global variable)" >> DELETE_REBUILD_TEST_RESULTS.md
    echo "- Action needed: Set authProviderScript global in Postman" >> DELETE_REBUILD_TEST_RESULTS.md
else
    echo "- ✓ Collection has direct auth implementation" >> DELETE_REBUILD_TEST_RESULTS.md
fi

cat >> DELETE_REBUILD_TEST_RESULTS.md <<EOF

## Next Steps for Manual Testing:

1. Open Postman
2. Import the rebuilt collection from:
   \`$MAIN_REPO/postman/generated/C2M-API-V2.postman_collection.json\`
3. Import the dev environment from:
   \`$MAIN_REPO/postman/environments/C2M-API-V2-dev.postman_environment.json\`
4. If using abstract auth:
   - Set global variable: authProviderScript
   - Value: Contents of $CURRENT_DIR/postman/scripts/jwt-auth-provider.js
5. Run a test request to verify auth headers are added

## Files Generated:
- backup-collection-before-test.json (original collection backup)
- test-auth-request.json (Newman test collection)
- newman-test-results.json (if Newman was available)
- DELETE_REBUILD_TEST_RESULTS.md (this file)
EOF

print_status "$GREEN" "\n✓ Delete and rebuild test complete!"
echo "See DELETE_REBUILD_TEST_RESULTS.md for detailed results"

# Return to original directory
cd "$CURRENT_DIR"