# Full TypeScript migration

Status: implementing. Supersedes the temporary PHP bridge in 001.

## Requirements

- FULL-01: Replace all account, profile, CV, ATS, company, social, messaging, notification, moderation, external-job and worker workflows with TypeScript implementations. Remove PHP source, dependencies, containers and proxy configuration after parity verification.
- AUTH-01: Existing bcrypt passwords remain valid. New passwords use a slow salted hash. Sessions are revocable, rotate atomically and never expose password hashes. Registration cannot grant ADMIN.
- AUTH-02: Cookie mutations require CSRF and an allowed Origin. Password recovery and email verification use expiring, hashed, single-use tokens delivered through a configured mail transport, never API responses. Reset revokes every prior session.
- DATA-01: Preserve UUIDs and existing MySQL data. Use additive migrations, transactions and explicit DTOs. Never initialize or reset an unidentified database.
- ATS-01: Candidate ownership, company membership, application transition rules and expiry are enforced server-side. Concurrent apply and offer acceptance are transactional.
- PRIV-01: Profile visibility, blocks, conversation membership and private file access are enforced on every read and mutation.
- AI-01: Missing evidence remains unknown; screening assists humans and does not automatically reject candidates. Parsing and screening tasks expose real status and failures.
- UI-01: Preserve public URL paths, wordmark and primary navigation. Apply taste-skill typography, spacing, accessible contrast, responsive layouts and complete form states. Private pages are noindex.
- CUT-01: No PHP files or PHP runtime dependency remain at completion. Build, types, contract tests, actual DB integration and browser journeys must pass before claiming completion.

## Acceptance scenarios

1. A legacy bcrypt user logs in; a logged-out session cannot be reused; concurrent refresh permits only one successor.
2. A request from another origin cannot mutate via cookies. Invalid CSRF, unknown users and expired sessions fail safely.
3. Recovery returns the same response for known and unknown email. Reset tokens cannot be replayed and old sessions become invalid.
4. Candidate A cannot read candidate B's CV, applications or conversations. Recruiter outside the company cannot mutate its jobs or offers.
5. Expired jobs reject both apply and reapply. Concurrent requests do not create duplicate applications or contradictory statuses.
6. Existing public routes render server-side with consistent canonical/sitemap rules. Every private navigation entry opens a working React workflow.
7. A clean checkout starts without PHP; migrations against an isolated database preserve existing records.

## Design audit

Existing: dark navy #151b27 / #1e293b, blue accent, TalentFlow wordmark, Segoe UI, 8px controls. Public IA: home, jobs, job detail, company; private routes mapped in legacy Pages controller. Preserve these routes and navigation labels. Retire oversized repetitive containers, inconsistent form states and PHP-only links. Baseline public SEO is spec 001; no measured production ranking or field CWV data is available.

Direction: preserve brand, refine typography and spacing, one blue accent, consistent 8px controls / 16px grouped panels, semantic light/dark tokens. Dials 4/3/5. Marketing composition uses taste-skill; dense product workflows prioritize labeled forms and accessible data navigation.
