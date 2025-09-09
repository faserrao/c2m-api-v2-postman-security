# Makefile target for setting up Postman authentication
# This should be added to the main c2m-api-repo/Makefile

# Setup Postman authentication by injecting the auth provider script
.PHONY: postman-auth-setup
postman-auth-setup:
	@echo "Setting up Postman authentication provider..."
	@echo "This command should:"
	@echo "1. Read the JWT auth provider script from postman/scripts/jwt-auth-provider.js"
	@echo "2. Use Newman or Postman API to set the 'authProviderScript' global variable"
	@echo "3. The global variable should contain the entire JWT auth provider script"
	@echo ""
	@echo "Implementation options:"
	@echo ""
	@echo "Option 1 - Using Postman API (requires POSTMAN_API_KEY):"
	@echo "  curl -X PUT https://api.postman.com/globals \\"
	@echo "    -H 'X-Api-Key: $${POSTMAN_API_KEY}' \\"
	@echo "    -H 'Content-Type: application/json' \\"
	@echo "    -d '{\"values\": [{\"key\": \"authProviderScript\", \"value\": \"<escaped-js-content>\"}]}'"
	@echo ""
	@echo "Option 2 - Using Newman with a setup collection:"
	@echo "  newman run postman/setup/auth-setup-collection.json"
	@echo ""
	@echo "Option 3 - Direct collection modification:"
	@echo "  Update the collection's pre-request script to include the JWT provider directly"
	@echo ""
	@echo "For now, manually set the global variable in Postman:"
	@echo "1. Open Postman and go to Environments > Globals"
	@echo "2. Add a new variable named 'authProviderScript'"
	@echo "3. Set its value to the content of postman/scripts/jwt-auth-provider.js"

# Alternative: Build a collection with the auth script embedded
.PHONY: postman-collection-build-with-auth
postman-collection-build-with-auth:
	@echo "Building Postman collection with embedded auth..."
	@if [ -f postman/generated/C2M-API-V2.postman_collection.json ]; then \
		echo "Injecting JWT auth provider into collection pre-request script..."; \
		node -e " \
			const fs = require('fs'); \
			const collection = JSON.parse(fs.readFileSync('postman/generated/C2M-API-V2.postman_collection.json', 'utf8')); \
			const authScript = fs.readFileSync('postman/scripts/jwt-auth-provider.js', 'utf8'); \
			if (!collection.event) collection.event = []; \
			const preRequestEvent = collection.event.find(e => e.listen === 'prerequest') || {listen: 'prerequest', script: {}}; \
			preRequestEvent.script.exec = authScript.split('\\n'); \
			if (!collection.event.find(e => e.listen === 'prerequest')) collection.event.push(preRequestEvent); \
			fs.writeFileSync('postman/generated/C2M-API-V2-with-auth.postman_collection.json', JSON.stringify(collection, null, 2)); \
			console.log('Created: postman/generated/C2M-API-V2-with-auth.postman_collection.json'); \
		"; \
	else \
		echo "Error: Collection file not found at postman/generated/C2M-API-V2.postman_collection.json"; \
		exit 1; \
	fi