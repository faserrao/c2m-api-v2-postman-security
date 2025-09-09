#!/bin/bash

# C2M Cognito Auth App Deployment Script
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

echo -e "${GREEN}=== C2M Cognito Auth App Deployment ===${NC}"
echo "Environment: ${ENVIRONMENT}"
echo "Region: ${AWS_REGION}"
echo "Profile: ${PROFILE}"
echo ""

# Check prerequisites
echo -e "${YELLOW}Checking prerequisites...${NC}"

if ! command -v aws &> /dev/null; then
    echo -e "${RED}Error: AWS CLI is not installed${NC}"
    exit 1
fi

if ! command -v node &> /dev/null; then
    echo -e "${RED}Error: Node.js is not installed${NC}"
    exit 1
fi

if ! command -v npm &> /dev/null; then
    echo -e "${RED}Error: npm is not installed${NC}"
    exit 1
fi

if ! command -v cdk &> /dev/null; then
    echo -e "${YELLOW}CDK CLI not found. Installing globally...${NC}"
    npm install -g aws-cdk
fi

# Install dependencies
echo -e "${YELLOW}Installing dependencies...${NC}"
npm install

# Build TypeScript
echo -e "${YELLOW}Building TypeScript...${NC}"
npm run build

# Bootstrap CDK (if needed)
echo -e "${YELLOW}Bootstrapping CDK...${NC}"
if ! aws cloudformation describe-stacks \
    --stack-name CDKToolkit \
    --region "${AWS_REGION}" \
    --profile "${PROFILE}" &> /dev/null; then
    echo "CDK not bootstrapped. Running bootstrap..."
    npx cdk bootstrap "aws://${AWS_ACCOUNT_ID}/${AWS_REGION}" \
        --profile "${PROFILE}"
else
    echo "CDK already bootstrapped"
fi

# Synthesize CloudFormation template
echo -e "${YELLOW}Synthesizing CloudFormation template...${NC}"
npx cdk synth --context environment="${ENVIRONMENT}"

# Show diff
echo -e "${YELLOW}Showing changes...${NC}"
npx cdk diff --context environment="${ENVIRONMENT}" --profile "${PROFILE}" || true

# Deploy
echo -e "${YELLOW}Deploying stack...${NC}"
npx cdk deploy --context environment="${ENVIRONMENT}" \
    --profile "${PROFILE}" \
    --require-approval never \
    --outputs-file "outputs-${ENVIRONMENT}.json"

# Extract outputs
if [ -f "outputs-${ENVIRONMENT}.json" ]; then
    echo -e "${GREEN}Deployment successful!${NC}"
    echo ""
    echo "Stack outputs:"
    cat "outputs-${ENVIRONMENT}.json" | jq '.'
    
    # Extract specific values for testing
    STACK_NAME="C2MCognitoAuthStack-${ENVIRONMENT}"
    API_ENDPOINT=$(cat "outputs-${ENVIRONMENT}.json" | jq -r ".\"${STACK_NAME}\".ApiEndpoint")
    USER_POOL_ID=$(cat "outputs-${ENVIRONMENT}.json" | jq -r ".\"${STACK_NAME}\".UserPoolId")
    
    # Create test configuration
    cat > "test-config-${ENVIRONMENT}.json" <<EOF
{
  "apiEndpoint": "${API_ENDPOINT}",
  "userPoolId": "${USER_POOL_ID}",
  "environment": "${ENVIRONMENT}"
}
EOF
    
    echo ""
    echo -e "${GREEN}Test configuration saved to test-config-${ENVIRONMENT}.json${NC}"
    echo ""
    echo "To test the API, run:"
    echo "  ./scripts/test-endpoints.sh ${ENVIRONMENT}"
else
    echo -e "${RED}Deployment may have failed - no outputs file found${NC}"
    exit 1
fi