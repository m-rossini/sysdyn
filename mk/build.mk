# Image and package builds, registry push, cleanup.

##@ Setup

.PHONY: init install

init: ## create local directories (outcomes)
	@mkdir -p outcomes
	@echo "outcomes/ ready"

install: build ## install workspace dependencies in the container
	$(RUN_BASE) npm ci

##@ Build

.PHONY: build push build-core build-cli build-mcp push-mcp pull

pull: check-runtime ## pull the newest base image
	$(CONTAINER_RUNTIME) pull node:22-slim

build-mcp: check-runtime ## build the MCP server image (Containerfile.mcp)
	$(CONTAINER_RUNTIME) build -t $(IMAGE_MCP) -f Containerfile.mcp .

push-mcp: build-mcp ## push the MCP server image to the local registry
	$(CONTAINER_RUNTIME) tag $(IMAGE_MCP) $(REGISTRY)/sysdyn/mcp:$(TAG)
	$(CONTAINER_RUNTIME) push $(REGISTRY)/sysdyn/mcp:$(TAG)

build: check-runtime ## build the dev image from Containerfile
	$(CONTAINER_RUNTIME) build -t $(IMAGE) -f Containerfile .

push: build ## push the sysdyn image to the local registry
	$(CONTAINER_RUNTIME) tag $(IMAGE) $(REGISTRY)/sysdyn/sysdyn:$(TAG)
	$(CONTAINER_RUNTIME) push $(REGISTRY)/sysdyn/sysdyn:$(TAG)

build-core: build ## build the core package in container
	$(RUN_BASE) npm run build -w packages/sysdyn-core

build-cli: build ## build core + CLI packages in container
	$(RUN_BASE) npm run build -w packages/sysdyn-core
	$(RUN_BASE) npm run build -w packages/sysdyn-cli

##@ Cleanup

.PHONY: clean backup

clean: check-runtime ## remove the dev image and demo container
	-$(CONTAINER_RUNTIME) rmi -f $(IMAGE) >/dev/null 2>&1 || true
	-$(CONTAINER_RUNTIME) rm -f sysdyn-demo >/dev/null 2>&1 || true

backup: ## archive outcomes/ into backups/
	@mkdir -p backups
	@tar czf backups/outcomes-$$(date +%Y%m%d-%H%M%S).tar.gz outcomes
	@ls -t backups/*.tar.gz | head -1
