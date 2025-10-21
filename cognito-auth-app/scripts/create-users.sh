#!/bin/bash
# Create users in the unified Cognito User Pool

set -e

# Colors for output
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
RED='\033[0;31m'
NC='\033[0m' # No Color

# Get User Pool ID from CDK output or environment variable
USER_POOL_ID="${USER_POOL_ID:-}"

if [ -z "$USER_POOL_ID" ]; then
    echo -e "${YELLOW}Fetching User Pool ID from CDK outputs...${NC}"
    USER_POOL_ID=$(aws cloudformation describe-stacks \
        --stack-name C2MUnifiedAuthStack-dev \
        --query 'Stacks[0].Outputs[?OutputKey==`UserPoolId`].OutputValue' \
        --output text 2>/dev/null || echo "")
fi

if [ -z "$USER_POOL_ID" ]; then
    echo -e "${RED}Error: Could not find User Pool ID${NC}"
    echo "Please set USER_POOL_ID environment variable or ensure stack is deployed"
    exit 1
fi

echo -e "${GREEN}Using User Pool ID: $USER_POOL_ID${NC}"
echo ""

# Function to create a user
create_user() {
    local username=$1
    local email=$2
    local temp_password=$3
    local permanent_password=$4
    local groups=$5

    echo -e "${YELLOW}Creating user: $username${NC}"

    # Check if user already exists
    if aws cognito-idp admin-get-user \
        --user-pool-id "$USER_POOL_ID" \
        --username "$username" >/dev/null 2>&1; then
        echo -e "${YELLOW}User $username already exists, skipping creation${NC}"
    else
        # Create user
        aws cognito-idp admin-create-user \
            --user-pool-id "$USER_POOL_ID" \
            --username "$username" \
            --user-attributes \
                Name=email,Value="$email" \
                Name=email_verified,Value=true \
            --temporary-password "$temp_password" \
            --message-action SUPPRESS \
            --no-cli-pager

        echo -e "${GREEN}✓ User $username created${NC}"
    fi

    # Set permanent password
    aws cognito-idp admin-set-user-password \
        --user-pool-id "$USER_POOL_ID" \
        --username "$username" \
        --password "$permanent_password" \
        --permanent \
        --no-cli-pager

    echo -e "${GREEN}✓ Password set for $username${NC}"

    # Add user to groups
    IFS=',' read -ra GROUP_ARRAY <<< "$groups"
    for group in "${GROUP_ARRAY[@]}"; do
        aws cognito-idp admin-add-user-to-group \
            --user-pool-id "$USER_POOL_ID" \
            --username "$username" \
            --group-name "$group" \
            --no-cli-pager 2>/dev/null || echo -e "${YELLOW}Note: Group $group may not exist yet${NC}"
        echo -e "${GREEN}✓ Added $username to group: $group${NC}"
    done

    echo ""
}

# Create users
echo -e "${GREEN}=====================================${NC}"
echo -e "${GREEN}Creating Users in Cognito User Pool${NC}"
echo -e "${GREEN}=====================================${NC}"
echo ""

# Frank (Admin + Developer)
create_user "frank" "frank@c2m.local" "TempPass123!@" "TempPass123!@" "Admins,Developers"

# Developer (Developer only)
create_user "developer" "developer@c2m.local" "DevPass123!@" "DevPass123!@" "Developers"

# Tester (Tester only)
create_user "tester" "tester@c2m.local" "TestPass123!@" "TestPass123!@" "Testers"

# Postman CI (Service account)
create_user "postman-ci" "postman-ci@c2m.local" "PostmanCI123!@" "PostmanCI123!@" "Services"

echo -e "${GREEN}=====================================${NC}"
echo -e "${GREEN}All users created successfully!${NC}"
echo -e "${GREEN}=====================================${NC}"
echo ""
echo "User Credentials:"
echo "  frank:       TempPass123!@  (Groups: Admins, Developers)"
echo "  developer:   DevPass123!@   (Groups: Developers)"
echo "  tester:      TestPass123!@  (Groups: Testers)"
echo "  postman-ci:  PostmanCI123!@ (Groups: Services)"
echo ""
echo -e "${YELLOW}Note: Save these credentials securely!${NC}"
