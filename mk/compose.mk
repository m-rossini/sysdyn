# Compose lifecycle for the demo stack.

##@ Compose

.PHONY: up down logs status

status: check-compose ## show compose service status
	SYSDYN_ROOT=$(PWD) PORT=$(PORT) $(COMPOSE) ps

up: check-compose ## start the demo via compose (detached, PORT)
	SYSDYN_ROOT=$(PWD) PORT=$(PORT) $(COMPOSE) up -d --build

down: check-compose ## stop/remove compose demo containers
	SYSDYN_ROOT=$(PWD) PORT=$(PORT) $(COMPOSE) down --remove-orphans
	-$(CONTAINER_RUNTIME) rm -f sysdyn-demo >/dev/null 2>&1 || true

logs: check-compose ## follow compose demo logs
	SYSDYN_ROOT=$(PWD) PORT=$(PORT) $(COMPOSE) logs -f demo
