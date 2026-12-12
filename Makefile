SHELL := /bin/sh
COMPOSE := docker compose

.PHONY: dev build test down logs migrate db-reset smoke

dev:
	$(COMPOSE) up --build

build:
	$(COMPOSE) build

test:
	npm test
	npm run test:web
	python -m pytest apps/ai-service/tests -q

down:
	$(COMPOSE) down

logs:
	$(COMPOSE) logs -f

# Migrations run only against a database that the operator has verified.
migrate:
	@echo "Apply database/004_typescript_identity.sql and database/005_career_goals.sql once to the verified application database."

db-reset:
	@echo "Use a separate database for reset/testing; back up data before replacement."

# Quick smoke-test for the public web container
smoke:
	curl -sf http://localhost:3000/robots.txt
	@echo "\n==> All checks passed"
