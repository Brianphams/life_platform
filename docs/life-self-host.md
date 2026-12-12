# Life on this Windows PC

Current target: local production preview, http://127.0.0.1:3200. A temporary Quick Tunnel can expose this preview, but no public domain or persistent tunnel has been configured yet.

## Start

Build with `npm run build`, then run `node scripts/host-life.mjs` from the repository. The supervisor starts the existing local MariaDB if necessary and restarts the API and web process after an exit. It uses the existing local database credentials in `apps/api/.env`, refuses a remote database, binds web/API to loopback and writes logs under `.local/life-logs`.

Apply `database/007_appearance.sql` to the local database before testing account theme synchronization. Existing production data on Aiven has not been copied or replaced. The local and Vercel deployments currently have separate data.

The private Life release requires sign-in before any content page. Search engines are disallowed by `robots.txt` and page metadata; the sitemap is empty. Run `node scripts/upgrade-life-admin.mjs` once on an existing local database. The first admin is bootstrapped locally with `node scripts/bootstrap-life-admin.mjs <owner-email>`; public registration cannot create an admin. If the account does not already exist, a random first-login password is written under `.local/private/life-admin-first-login.txt`. After login, change it at `/settings/security` and remove the temporary credential file. Admin activity is recorded in `admin_audit_log`.

## Temporary public preview

Start a Quick Tunnel with `cloudflared tunnel --url http://127.0.0.1:3200`, copy its generated `https://...trycloudflare.com` URL, then launch the app supervisor in a separate PowerShell window with `$env:LIFE_PUBLIC_URL='https://...trycloudflare.com'; node scripts/host-life.mjs`. Keep both processes running. When the tunnel restarts it receives a new URL, so update `LIFE_PUBLIC_URL` and restart the app supervisor. Quick Tunnels are for development previews and do not guarantee uptime.

## Public launch checklist

- Register a domain and connect it to Cloudflare.
- Configure a persistent named Tunnel to `http://127.0.0.1:3200`; do not expose MySQL or the API port.
- Set `LIFE_PUBLIC_URL=https://<your-domain>` before launching the supervisor. This configures both the frontend URL and the API's CSRF origin.
- Register the application and tunnel as Windows startup tasks/services under a dedicated limited account. Verify they start after reboot without interactive sign-in. This is not installed by the supervisor.
- Review a backup/export of Aiven before migrating its data locally. Preserve identities and stored files, verify record counts and uploads, and retain rollback access.
- Schedule encrypted backups to another device/location and test restoring them.
- Verify login, image upload, post visibility and profile themes from a separate network.
- Disable sleep while hosting and plan Windows update/restart windows. Power or Internet loss makes the site unavailable.

This initial native host starts the web/API and database. AI service, worker scheduling, startup registration, external backups and the public tunnel still require configuration before calling this a continuous public host. Keep the current Vercel deployment available until that validation is complete.
