# CLI, demo app and interactive shell.

##@ Run

.PHONY: cli demo demo-image shell

# Run the Monte Carlo CLI. Example:
#   make cli ARGS="run plans/hp-teams-sweep.yaml"
#   make cli ARGS="to-csv outcomes/hp-teams-sweep.json"
cli: build-cli ## run the Monte Carlo CLI (ARGS="...")
	$(RUN_BASE) node packages/sysdyn-cli/dist/cli.js $(ARGS)

demo: build ## run the interactive demo in the foreground (PORT)
	$(CONTAINER_RUNTIME) run --rm -it -p $(PORT):5173 $(NODE_MODULE_VOLUMES) -v "$(PWD)":$(APP_DIR)$(VOLUME_FLAGS) -w $(APP_DIR) $(IMAGE) npm run dev:demo -- --host 0.0.0.0

# Runs the app using code baked into the image (no bind mount) - useful for container-only execution
demo-image: build ## run the demo from image contents (foreground, no bind mount)
	$(CONTAINER_RUNTIME) run --rm -it -p $(PORT):5173 -w $(APP_DIR) $(IMAGE)

shell: build ## open a shell in the dev container
	$(RUN_IT) bash
