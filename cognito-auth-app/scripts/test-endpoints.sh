#!/bin/bash

# C2M Cognito Auth App Endpoint Testing Script
set -euo pipefail

# Colors for output
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
BLUE='\033[0;34m'
NC='\033[0m' # No Color

# Default values
ENVIRONMENT="${1:-dev}"
CONFIG_FILE="test-config-${ENVIRONMENT}.json"

echo -e "${GREEN}=== C2M Cognito Auth API Testing ===${NC}"
echo "Environment: ${ENVIRONMENT}"
echo ""

# Check if config file exists
if [ ! -f "${CONFIG_FILE}" ]; then
    echo -e "${RED}Error: Configuration file ${CONFIG_FILE} not found${NC}"
    echo "Run ./scripts/deploy.sh ${ENVIRONMENT} first"
    exit 1
fi

# Read configuration
API_ENDPOINT=$(jq -r '.apiEndpoint' "${CONFIG_FILE}")
USER_POOL_ID=$(jq -r '.userPoolId' "${CONFIG_FILE}")

echo "API Endpoint: ${API_ENDPOINT}"
echo "User Pool ID: ${USER_POOL_ID}"
echo ""

# Test credentials (in production, these would be secured)
CLIENT_ID="test-client-123"
CLIENT_SECRET="test-secret-456"

# Function to make API request
api_request() {
    local method=$1
    local path=$2
    local data=$3
    local auth_header=${4:-""}
    
    echo -e "${BLUE}${method} ${path}${NC}"
    
    local curl_args=(
        -X "${method}"
        "${API_ENDPOINT}${path}"
        -H "Content-Type: application/json"
        -s
        -w "\nHTTP_STATUS:%{http_code}"
    )
    
    if [ -n "${auth_header}" ]; then
        curl_args+=(-H "Authorization: ${auth_header}")
    fi
    
    if [ -n "${data}" ]; then
        curl_args+=(-d "${data}")
    fi
    
    local response=$(curl "${curl_args[@]}")
    local http_status=$(echo "${response}" | grep -o "HTTP_STATUS:[0-9]*" | cut -d: -f2)
    local body=$(echo "${response}" | sed -n '1,/HTTP_STATUS:/p' | sed '$d')
    
    echo "Status: ${http_status}"
    echo "Response: ${body}" | jq '.' 2>/dev/null || echo "${body}"
    echo ""
    
    # Return status code for checking
    return "${http_status}"
}

# Test 1: Issue long-term token with client credentials
echo -e "${YELLOW}Test 1: Issue long-term token${NC}"
LONG_TOKEN_REQUEST='{
  "grant_type": "client_credentials",
  "client_id": "'${CLIENT_ID}'",
  "client_secret": "'${CLIENT_SECRET}'",
  "ttl_seconds": 3600
}'

if LONG_TOKEN_RESPONSE=$(api_request "POST" "/auth/tokens/long" "${LONG_TOKEN_REQUEST}"); then
    LONG_TOKEN=$(echo "${LONG_TOKEN_RESPONSE}" | grep -v "HTTP_STATUS" | jq -r '.access_token' 2>/dev/null || echo "")
    LONG_TOKEN_ID=$(echo "${LONG_TOKEN_RESPONSE}" | grep -v "HTTP_STATUS" | jq -r '.token_id' 2>/dev/null || echo "")
    
    if [ -n "${LONG_TOKEN}" ]; then
        echo -e "${GREEN}✓ Successfully obtained long-term token${NC}"
        echo "Token ID: ${LONG_TOKEN_ID}"
    else
        echo -e "${RED}✗ Failed to obtain long-term token${NC}"
        exit 1
    fi
else
    echo -e "${RED}✗ Request failed${NC}"
fi

# Test 2: Exchange for short-term token
echo -e "${YELLOW}Test 2: Exchange for short-term token${NC}"
if [ -n "${LONG_TOKEN}" ]; then
    SHORT_TOKEN_REQUEST='{
      "scopes": ["jobs:submit", "templates:read"]
    }'
    
    if SHORT_TOKEN_RESPONSE=$(api_request "POST" "/auth/tokens/short" "${SHORT_TOKEN_REQUEST}" "Bearer ${LONG_TOKEN}"); then
        SHORT_TOKEN=$(echo "${SHORT_TOKEN_RESPONSE}" | grep -v "HTTP_STATUS" | jq -r '.access_token' 2>/dev/null || echo "")
        SHORT_TOKEN_ID=$(echo "${SHORT_TOKEN_RESPONSE}" | grep -v "HTTP_STATUS" | jq -r '.token_id' 2>/dev/null || echo "")
        
        if [ -n "${SHORT_TOKEN}" ]; then
            echo -e "${GREEN}✓ Successfully obtained short-term token${NC}"
            echo "Token ID: ${SHORT_TOKEN_ID}"
        else
            echo -e "${RED}✗ Failed to obtain short-term token${NC}"
        fi
    else
        echo -e "${RED}✗ Request failed${NC}"
    fi
else
    echo -e "${YELLOW}Skipping - no long-term token available${NC}"
fi

# Test 3: Revoke short-term token
echo -e "${YELLOW}Test 3: Revoke short-term token${NC}"
if [ -n "${SHORT_TOKEN}" ] && [ -n "${SHORT_TOKEN_ID}" ]; then
    if api_request "POST" "/auth/tokens/${SHORT_TOKEN_ID}/revoke" "" "Bearer ${SHORT_TOKEN}"; then
        echo -e "${GREEN}✓ Successfully revoked short-term token${NC}"
    else
        echo -e "${RED}✗ Failed to revoke token${NC}"
    fi
else
    echo -e "${YELLOW}Skipping - no short-term token available${NC}"
fi

# Test 4: Try to use revoked token (should fail)
echo -e "${YELLOW}Test 4: Verify revoked token is rejected${NC}"
if [ -n "${SHORT_TOKEN}" ] && [ -n "${SHORT_TOKEN_ID}" ]; then
    echo "Attempting to exchange with revoked token..."
    if api_request "POST" "/auth/tokens/short" '{}' "Bearer ${SHORT_TOKEN}" 2>/dev/null; then
        echo -e "${RED}✗ Revoked token was accepted (security issue!)${NC}"
    else
        echo -e "${GREEN}✓ Revoked token was properly rejected${NC}"
    fi
else
    echo -e "${YELLOW}Skipping - no revoked token to test${NC}"
fi

# Test 5: Invalid credentials
echo -e "${YELLOW}Test 5: Test invalid credentials${NC}"
INVALID_REQUEST='{
  "grant_type": "client_credentials",
  "client_id": "invalid-client",
  "client_secret": "wrong-secret"
}'

if api_request "POST" "/auth/tokens/long" "${INVALID_REQUEST}" 2>/dev/null; then
    echo -e "${RED}✗ Invalid credentials were accepted (security issue!)${NC}"
else
    echo -e "${GREEN}✓ Invalid credentials were properly rejected${NC}"
fi

# Test 6: Missing authorization header
echo -e "${YELLOW}Test 6: Test missing authorization${NC}"
if api_request "POST" "/auth/tokens/short" '{}' "" 2>/dev/null; then
    echo -e "${RED}✗ Request without auth was accepted (security issue!)${NC}"
else
    echo -e "${GREEN}✓ Request without auth was properly rejected${NC}"
fi

# Summary
echo ""
echo -e "${GREEN}=== Test Summary ===${NC}"
echo "API Endpoint: ${API_ENDPOINT}"
echo "Environment: ${ENVIRONMENT}"
echo ""
echo "Note: In production, implement proper test credentials and"
echo "secret management. Never hardcode credentials."