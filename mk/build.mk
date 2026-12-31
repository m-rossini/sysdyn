# Image and package builds, registry push, cleanup.

##@ Build

.PHONY: build push build-core build-cli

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

.PHONY: clean

clean: check-runtime ## remove the dev image and demo container
	-$(CONTAINER_RUNTIME) rmi -f $(IMAGE) >/dev/null 2>&1 || true
	-$(CONTAINER_RUNTIME) rm -f sysdyn-demo >/dev/null 2>&1 || true
