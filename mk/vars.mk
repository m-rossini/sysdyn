# Shared variables, container runtime detection and guards.

CONTAINER_RUNTIME ?= $(shell command -v podman 2>/dev/null || command -v docker 2>/dev/null || echo "")
COMPOSE ?= $(shell \
	if command -v docker >/dev/null 2>&1 && docker compose version >/dev/null 2>&1; then echo "docker compose"; \
	elif command -v podman >/dev/null 2>&1 && podman compose version >/dev/null 2>&1; then echo "podman compose"; \
	elif command -v podman-compose >/dev/null 2>&1; then echo "podman-compose"; \
	elif command -v docker-compose >/dev/null 2>&1; then echo "docker-compose"; \
	else echo ""; fi)

# Shared cross-project port allocation (sibling workspace hub).
-include ../workspace/ports.mk

IMAGE ?= sysdyn:dev
IMAGE_MCP ?= sysdyn-mcp:dev
REGISTRY ?= 192.168.1.114:5000
TAG ?= $(shell git rev-parse --short HEAD 2>/dev/null || echo latest)
APP_DIR := /app
PORT ?= $(or $(SYSDYN_PORT_DEMO),5173)
ARGS ?=
VOLUME_FLAGS := $(shell [ "$(CONTAINER_RUNTIME)" = "podman" ] && echo ":Z" || echo "")
# Keep container-installed dependencies when mounting source from host
NODE_MODULE_VOLUMES := -v $(APP_DIR)/node_modules -v $(APP_DIR)/packages/sysdyn-core/node_modules -v $(APP_DIR)/packages/sysdyn-demo/node_modules -v $(APP_DIR)/packages/sysdyn-cli/node_modules
RUN_BASE := $(CONTAINER_RUNTIME) run --rm $(NODE_MODULE_VOLUMES) -v "$(PWD)":$(APP_DIR)$(VOLUME_FLAGS) -w $(APP_DIR) $(IMAGE)
RUN_IT := $(CONTAINER_RUNTIME) run --rm -it $(NODE_MODULE_VOLUMES) -v "$(PWD)":$(APP_DIR)$(VOLUME_FLAGS) -w $(APP_DIR) $(IMAGE)

##@ Diagnostics

.PHONY: check-runtime check-compose doctor

doctor: ## report the container toolchain and current settings
	@echo "container runtime: $(or $(CONTAINER_RUNTIME),MISSING)"
	@echo "compose:           $(or $(COMPOSE),MISSING)"
	@echo "image:             $(IMAGE)"
	@echo "registry:          $(REGISTRY)"
	@echo "port:              $(PORT)"

check-runtime: ## fail if no container runtime (podman/docker) is available
	@if [ -z "$(CONTAINER_RUNTIME)" ]; then \
		echo "Error: no container runtime (podman/docker) found."; \
		exit 1; \
	fi

check-compose: ## fail if no compose command is available
	@if [ -z "$(COMPOSE)" ]; then \
		echo "Error: no compose command found (docker compose / podman compose / podman-compose / docker-compose)."; \
		exit 1; \
	fi
