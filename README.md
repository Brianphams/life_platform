# TalentFlow

TalentFlow is a Vietnamese career platform built with Next.js, React, NestJS, TypeScript, MySQL, and a Python AI service. The product includes public job pages and SEO, account/profile and CV tools, recruiter workflows, applications and offers, networking, a social feed, messages, notifications, moderation, career goals, and external job discovery.

## Local setup

Requires Node.js 22.12+, npm, MySQL 8, and the Python AI service. Create local configuration files and install dependencies:

```powershell
npm.cmd ci
Copy-Item apps/api/.env.example apps/api/.env
Copy-Item apps/web/.env.example apps/web/.env.local
```

Set `DATABASE_URL`, a random `AUTH_SECRET` of at least 32 characters, and an absolute private `STORAGE_ROOT` in `apps/api/.env`. Apply base SQL `database/001_domain.sql` through `database/003_auth_limits.sql`, then apply the additive TypeScript migrations `database/004_typescript_identity.sql` and `database/005_career_goals.sql` once. Confirm the target database before running any migration.

Start the API, web app, AI service, and queue worker in separate terminals:

```powershell
npm.cmd run build
npm.cmd run dev:api
npm.cmd run dev:web
npm.cmd run worker -w @talentflow/api
```

Install Python dependencies with `python -m pip install -r requirements.txt` from `apps/ai-service`, then run `python -m uvicorn app.main:app --reload --port 8000` there for local AI parsing and screening. The app listens on ports 3000 (web), 3001 (API), and 8000 (AI service).

## Docker

Copy `.env.example` to `.env`, replace every secret with a unique value, then run:

```sh
docker compose up --build
```

The MySQL initialization scripts run only when the database volume is first created. For an existing database, apply outstanding migrations manually after verifying the database and taking a backup. No application service publishes MySQL or the AI service to the host.

## Verification

```sh
npm run typecheck
npm test
npm run test:web
```

The web suite builds production pages and checks SEO behavior, API forwarding, and responsive layouts. The disposable MySQL integration journey is opt-in through `IDENTITY_TEST_SERVER`; it was not run unless that variable points to a test-only MySQL server. Never point it to production.

## Project docs

- [SDD 002: full TypeScript platform](specs/002-full-typescript/spec.md)
- [Implementation checklist](specs/002-full-typescript/tasks.md)
- [TypeScript development guide](docs/typescript-development.md)
- [SEO and platform audit](docs/audit-2026-10-18/)
