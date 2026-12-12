# TalentFlow on Vercel

The web project runs `apps/web` (Next.js) and the API project runs `apps/api` (NestJS). They are separate Vercel projects from the same monorepo. A hosted MySQL-compatible database is required for account and application data. On Vercel, set `FILE_STORAGE=database` so private CV bytes persist in the database rather than a function's temporary filesystem.

## Project settings

- Root directory: `apps/web`.
- Include source files outside the root directory: enabled.
- Framework: Next.js.
- Node: 22.x.
- Build and install commands: defined in `apps/web/vercel.json`; contracts compile before the web app.
- Output directory: framework default.

For the API project, use root directory `apps/api`, framework NestJS, Node 22.x, and the commands in `apps/api/vercel.json`. Deploy it only after setting `AUTH_SECRET` (at least 32 random characters), `APP_URL` (the exact HTTPS web origin), `DATABASE_URL`, `DB_TLS=true` for a TLS-enabled cloud MySQL service, and `FILE_STORAGE=database`. For Aiven MySQL, download the service CA certificate and set `DB_CA_CERT_BASE64` to the base64 encoding of its PEM contents; the API verifies the server certificate with that CA. Never set `DATABASE_URL` to a local address on Vercel. `STORAGE_ROOT` is used only by the local disk mode.

Create an empty cloud database first, then apply `database/001_domain.sql` through `database/006_private_file_contents.sql` in order. The guarded `scripts/migrate-cloud-db.mjs` script does this when `CLOUD_DATABASE_URL` is set to a non-local database URL; run it only against an empty or reviewed target database. Do not put the connection URL into a tracked file. Verify `GET /health/ready` returns 200 before connecting the web project. For an existing database, review the migration statements and take a backup before applying them.

For Aiven MySQL, create a Free MySQL service and a separate `talentflow_prod` database in its Console. Download the service CA certificate from Connection information, then base64-encode the PEM file and put that value in `DB_CA_CERT_BASE64`. Use the service URI with its database path changed to `/talentflow_prod` as `DATABASE_URL` on the API and as `CLOUD_DATABASE_URL` only while running the migration script locally. Set `DB_TLS=true`; keep the CA and connection URL out of Git. Aiven's free service has 1 GB of storage, so database-backed CV uploads are suitable only for a small test deployment until file storage is moved to an object store or the database plan is upgraded.

Set `SITE_URL` to the final HTTPS frontend origin and `SEO_INDEXABLE=false` while testing. Set `PUBLIC_API_ORIGIN` to the API project's HTTPS origin, without `/api`. The API's `APP_URL` must match the frontend origin exactly for CSRF validation. Redeploy after environment changes. Test registration, sign-in, profile save, CV upload/download, and sign-out through the web URL; API health alone does not confirm the account workflow.

Do not reuse local `127.0.0.1` addresses on Vercel. Frontend-only deployments can show the landing and authentication UI, but cannot register users, log in, or retrieve live data without a reachable API. CV parsing and AI screening also require a separately reachable AI service (`AI_SERVICE_URL`); account and CV storage remain functional without it, but analysis endpoints will not.

The current JSON/base64 CV upload is limited to 3 MB so the encoded request and the private download remain below Vercel's 4.5 MB Function payload limit. Profile and post images are resized in the browser, uploaded as WebP, limited to 2 MB each and 80 MB per account, and stored in `stored_file_contents` with ownership and post/profile visibility checks. Unattached images can be deleted to recover storage. The 1 GB Aiven Free database is suitable for a small pilot only; move media to private object storage before a larger launch. Larger uploads require a direct-to-storage transfer flow before raising these limits.

## Local source deployment

Authenticate Vercel CLI, select the intended account/team and project, and configure its root directory before uploading the repository. The CLI sends current files, including uncommitted changes. Review its `deploy --dry --json` output first. `.vercelignore` excludes local secrets, database files, caches and test artifacts. Never copy `.env.local` into deployment source.

After deployment, verify the landing page, auth page, guest/service-unavailable state and `robots.txt`. Keep the deployment URL and project name with the release notes. A successful local build alone does not confirm a successful cloud deployment.
