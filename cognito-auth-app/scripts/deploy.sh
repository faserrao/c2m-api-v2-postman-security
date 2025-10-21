#!/bin/bash
# Deploy the Cognito Auth Stack and create users

set -e

SCRIPT_DIR="$( cd "$( dirname "${BASH_SOURCE[0]}" )" && pwd )"
CDK_DIR="$(dirname "$SCRIPT_DIR")"

# Colors
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
NC='\033[0m'

echo -e "${GREEN}=====================================${NC}"
echo -e "${GREEN}Deploying C2M Unified Auth Stack${NC}"
echo -e "${GREEN}=====================================${NC}"
echo ""

# Deploy CDK stack
cd "$CDK_DIR"
npx cdk deploy --require-approval never

echo ""
echo -e "${GREEN}=====================================${NC}"
echo -e "${GREEN}CDK Deployment Complete${NC}"
echo -e "${GREEN}=====================================${NC}"
echo ""

# Create users
echo -e "${YELLOW}Creating Cognito users...${NC}"
"$SCRIPT_DIR/create-users.sh"

echo ""
echo -e "${GREEN}=====================================${NC}"
echo -e "${GREEN}Deployment Complete!${NC}"
echo -e "${GREEN}=====================================${NC}"
echo ""
echo "Next steps:"
echo "  1. Update frontend .env.local files with new User Pool ID and Client ID"
echo "  2. Test authentication with credentials shown above"
echo ""
