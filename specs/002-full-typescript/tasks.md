# Implementation checklist

- [x] Inventory legacy functions, database tables, and public routes.
- [x] Build the TypeScript database/API foundation and additive migrations for identity and career goals.
- [x] Implement auth/session rotation, CSRF, verification/reset flows, profile/privacy, CV storage, extraction, selected CV autofill, and generated CV editor.
- [x] Implement company/job management, candidate applications, offer creation/response, notifications, recruiter dashboard, analytics, and job creation UI.
- [x] Implement social feed, connections, reactions/comments, moderation APIs/UI, private messaging, search, and public profile visibility.
- [x] Implement AI screening/alerts worker, external job browse/save/screen, bounded fixed-source crawl scheduling, onboarding, recommendations, and persistent career goals.
- [x] Replace inventoried PHP page routes with React routes and taste-skill responsive styling; smoke checks cover 1365/390/360px.
- [x] Remove PHP source, Composer dependencies, PHP containers, PHP launch/test scripts, Apache config, and unrestricted PHP proxy. Retain additive SQL migrations and historical audit documents.
- [x] Update local setup, Docker Compose, nginx config, Makefile, and TypeScript runbooks for the React/NestJS/Python runtime.
- [x] Run typecheck, 10 API tests, format checks, and 108 browser smoke checks.
- [ ] Run disposable MySQL integration journeys, including identity, CV extraction/autofill, applications/offers, worker state, social, goals, and authorization boundaries. `IDENTITY_TEST_SERVER` is not configured in this workspace.
- [ ] Verify a full database backup/restore and apply migrations against a representative copy of existing data before production cutover.
- [ ] Complete server-generated PDF export and remaining production integrations (mail delivery, OAuth credentials, and source-specific crawler reliability); current CV export uses the browser print dialog.

The implementation now runs without PHP. The full production-equivalence gate remains open until the database migration/integration checks and listed external integrations are verified.
