# Test suites (all run inside the dev container).

##@ Test

.PHONY: test test-core coverage

test: build ## run all tests in container
	$(RUN_BASE) npm test

test-core: build ## run core tests in container
	$(RUN_BASE) npm run test -w packages/sysdyn-core

coverage: build ## run core tests with coverage in container
	$(RUN_BASE) npm run test -w packages/sysdyn-core -- --coverage
