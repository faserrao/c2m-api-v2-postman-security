#!/bin/bash

# C2M Cognito Auth App Cleanup Script
set -euo pipefail

# Colors for output
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
NC='\033[0m' # No Color

# Default values
ENVIRONMENT="${1:-dev}"
AWS_REGION="${AWS_REGION:-us-east-1}"
PROFILE="${AWS_PROFILE:-default}"

echo -e "${YELLOW}=== C2M Cognito Auth App Cleanup ===${NC}"
echo "Environment: ${ENVIRONMENT}"
echo "Region: ${AWS_REGION}"
echo "Profile: ${PROFILE}"
echo ""

# Confirmation
read -p "Are you sure you want to delete all resources for ${ENVIRONMENT}? (yes/no): " -n 1 -r
echo
if [[ ! $REPLY =~ ^[Yy]$ ]]; then
    echo -e "${GREEN}Cleanup cancelled${NC}"
    exit 0
fi

# Delete the stack
echo -e "${YELLOW}Deleting CDK stack...${NC}"
npx cdk destroy "C2MCognitoAuthStack-${ENVIRONMENT}" \
    --context environment="${ENVIRONMENT}" \
    --profile "${PROFILE}" \
    --force

# Clean up local files
echo -e "${YELLOW}Cleaning up local files...${NC}"
rm -f "outputs-${ENVIRONMENT}.json"
rm -f "test-config-${ENVIRONMENT}.json"
rm -rf cdk.out

echo -e "${GREEN}Cleanup complete!${NC}"