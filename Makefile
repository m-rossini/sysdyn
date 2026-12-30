SHELL := /bin/bash

CONTAINER_RUNTIME := $(shell command -v podman 2>/dev/null || command -v docker 2>/dev/null || echo "")
COMPOSE := $(shell \
	if command -v docker >/dev/null 2>&1 && docker compose version >/dev/null 2>&1; then echo "docker compose"; \
	elif command -v podman >/dev/null 2>&1 && podman compose version >/dev/null 2>&1; then echo "podman compose"; \
	elif command -v podman-compose >/dev/null 2>&1; then echo "podman-compose"; \
	elif command -v docker-compose >/dev/null 2>&1; then echo "docker-compose"; \
	else echo ""; fi)
# Shared cross-project port allocation (sibling workspace hub).
-include ../workspace/ports.mk

IMAGE := sysdyn:dev
REGISTRY ?= 192.168.1.114:5000
TAG ?= $(shell git rev-parse --short HEAD 2>/dev/null || echo latest)
APP_DIR := /app
PORT ?= $(or $(SYSDYN_PORT_DEMO),5173)
VOLUME_FLAGS := $(shell [ "$(CONTAINER_RUNTIME)" = "podman" ] && echo ":Z" || echo "")
# Keep container-installed dependencies when mounting source from host
NODE_MODULE_VOLUMES := -v $(APP_DIR)/node_modules -v $(APP_DIR)/packages/sysdyn-core/node_modules -v $(APP_DIR)/packages/sysdyn-demo/node_modules -v $(APP_DIR)/packages/sysdyn-cli/node_modules
RUN_BASE := $(CONTAINER_RUNTIME) run --rm $(NODE_MODULE_VOLUMES) -v "$(PWD)":$(APP_DIR)$(VOLUME_FLAGS) -w $(APP_DIR) $(IMAGE)
RUN_IT := $(CONTAINER_RUNTIME) run --rm -it $(NODE_MODULE_VOLUMES) -v "$(PWD)":$(APP_DIR)$(VOLUME_FLAGS) -w $(APP_DIR) $(IMAGE)

.PHONY: help build test test-core build-core build-cli cli demo demo-image push up down logs shell clean

help:
	@echo ""
	@echo "  sysdyn (container-only interface)"
	@echo "  ---------------------------------"
	@echo "  make build        Build dev image"
	@echo "  make test         Run all tests in container"
	@echo "  make test-core    Run core tests in container"
	@echo "  make build-core   Build core package in container"
	@echo "  make build-cli    Build core + CLI packages in container"
	@echo "  make cli          Run the Monte Carlo CLI (pass ARGS=\"...\")"
	@echo "  make demo         Run interactive demo (foreground, live source, http://localhost:$(PORT))"
	@echo "  make demo-image   Run interactive demo from image contents (foreground)"
	@echo "  make up           Start demo via compose (detached, http://localhost:$(PORT))"
	@echo "  make down         Stop/remove compose demo containers"
	@echo "  make logs         Follow compose demo logs"
	@echo "  make shell        Open shell in container"
	@echo "  make clean        Remove image"
	@echo ""

check-runtime:
	@if [ -z "$(CONTAINER_RUNTIME)" ]; then \
		echo "Error: no container runtime (podman/docker) found."; \
		exit 1; \
	fi

build: check-runtime
	$(CONTAINER_RUNTIME) build -t $(IMAGE) -f Containerfile .

push: build ## push sysdyn image to the local registry
	$(CONTAINER_RUNTIME) tag $(IMAGE) $(REGISTRY)/sysdyn/sysdyn:$(TAG)
	$(CONTAINER_RUNTIME) push $(REGISTRY)/sysdyn/sysdyn:$(TAG)

test: build
	$(RUN_BASE) npm test

test-core: build
	$(RUN_BASE) npm run test -w packages/sysdyn-core

build-core: build
	$(RUN_BASE) npm run build -w packages/sysdyn-core

build-cli: build
	$(RUN_BASE) npm run build -w packages/sysdyn-core
	$(RUN_BASE) npm run build -w packages/sysdyn-cli

# Run the Monte Carlo CLI. Example:
#   make cli ARGS="run plans/hp-teams-sweep.yaml"
#   make cli ARGS="to-csv outcomes/hp-teams-sweep.json"
cli: build-cli
	$(RUN_BASE) node packages/sysdyn-cli/dist/cli.js $(ARGS)

demo: build
	$(CONTAINER_RUNTIME) run --rm -it -p $(PORT):5173 $(NODE_MODULE_VOLUMES) -v "$(PWD)":$(APP_DIR)$(VOLUME_FLAGS) -w $(APP_DIR) $(IMAGE) npm run dev:demo -- --host 0.0.0.0

# Runs the app using code baked into the image (no bind mount) - useful for container-only execution
demo-image: build
	$(CONTAINER_RUNTIME) run --rm -it -p $(PORT):5173 -w $(APP_DIR) $(IMAGE)

check-compose:
	@if [ -z "$(COMPOSE)" ]; then \
		echo "Error: no compose command found (docker compose / podman compose / podman-compose / docker-compose)."; \
		exit 1; \
	fi

up: check-compose
	SYSDYN_ROOT=$(PWD) PORT=$(PORT) $(COMPOSE) up -d --build

down: check-compose
	SYSDYN_ROOT=$(PWD) PORT=$(PORT) $(COMPOSE) down --remove-orphans
	-$(CONTAINER_RUNTIME) rm -f sysdyn-demo >/dev/null 2>&1 || true

logs: check-compose
	SYSDYN_ROOT=$(PWD) PORT=$(PORT) $(COMPOSE) logs -f demo

shell: build
	$(RUN_IT) bash

clean: check-runtime
	-$(CONTAINER_RUNTIME) rmi -f $(IMAGE) >/dev/null 2>&1 || true
	-$(CONTAINER_RUNTIME) rm -f sysdyn-demo >/dev/null 2>&1 || true
