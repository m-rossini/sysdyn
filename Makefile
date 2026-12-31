# sysdyn Makefile - thin entry point: settings, modules and help.
# Verbs live per subject in mk/*.mk:
#   vars.mk    = runtime/compose detection, paths, shared variables, guards
#   build.mk   = image build/push, package builds, cleanup
#   test.mk    = test suites
#   run.mk     = CLI, demo and shell
#   compose.mk = compose lifecycle (up/down/logs)

SHELL := /bin/bash
.DEFAULT_GOAL := help

-include mk/vars.mk
-include mk/build.mk
-include mk/test.mk
-include mk/run.mk
-include mk/compose.mk

##@ Help

.PHONY: help

help: ## list targets and current settings
	@awk 'BEGIN{FS=":.*?## "} /^##@ /{printf "\n\033[1m%s\033[0m\n", substr($$0, 5)} /^[a-z][a-z-]*:.*?## /{printf "  \033[36m%-16s\033[0m %s\n", $$1, $$2}' $(MAKEFILE_LIST)
	@echo ""
	@echo "  CONTAINER_RUNTIME=$(CONTAINER_RUNTIME)  COMPOSE=$(COMPOSE)"
	@echo "  IMAGE=$(IMAGE)  TAG=$(TAG)  PORT=$(PORT)  ARGS=$(ARGS)"
