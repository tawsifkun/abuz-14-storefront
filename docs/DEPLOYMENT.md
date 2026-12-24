# Deployment preparation and operating guide

## Current state
The app is vanilla browser JavaScript + Node 24 + SQLite, with no external runtime dependencies. Deploy the contents of this project directory as the repository root. `dist/` is the served frontend and must be committed; root `index.html` and `app.js` are older reference files. The canonical local project is `outputs/abuz14-demo`, not the older `work/abuz14-site` checkout.

No GitHub repository, domain or target hosting account has been supplied. No remote push, live deployment, billable service creation or DNS modification has been performed. The owner selected another host to be named later. The optional Render example is NOT an approved deployment target.

## Hosting decision
Use a single persistent Node 24 process with a private persistent filesystem mounted at `/var/lib/abuz14`. This preserves the current SQLite architecture. GitHub Pages and ordinary static-only hosting cannot run the backend. An ephemeral function filesystem cannot preserve orders. Dockerfile is a portable option for a VM or container host that supports persistent volumes. Keep exactly one application instance writing the SQLite database; do not enable autoscaling or overlapping replicas.

A managed service with a persistent disk can reduce maintenance; Render is an evaluated example, not selected. It requires paid compute plus a disk for EACH environment. `deploy/examples/render.yaml` is a configuration reference and must not be applied without owner cost approval. Its branch deploys wait for CI. Confirm pricing at https://render.com/pricing. A VM is another option, but the owner/developer then maintains OS updates, firewall, reverse proxy, HTTPS and monitoring. A move to serverless would require a database architecture change.

## Repository and branch setup
The owner creates a PRIVATE GitHub repository under an account or organization they control. The developer is invited with Write access; do not share passwords or transfer the owner's recovery codes. Do not reuse/overwrite the old Sites repository.

Local branches created: `main` = verified initial baseline, `staging` = integration, `deployment-prep` = current working branch. No remote is configured. The initial local commit uses the Codex automation identity; set the developer’s Git author identity for subsequent work. The older checkout remote is a Sites service, not the owner’s GitHub repository, and was left untouched. Connect `origin` only after the owner provides the exact repository URL. If the remote already has commits, fetch/review it before merging; never force-push or overwrite its history.

Before the first push, inspect the staged file names and run `npm run check:release`, `npm run build`, `npm test`. Exclude `.env`, databases, backups, uploaded/customer data, tokens and private keys. `.env.example` contains names and empty/default values only. Enable GitHub secret scanning/push protection where available. The local scan is an additional check, not proof that no secret can exist.

In GitHub protect `main` and `staging`: require PRs, require the `Build, security and tests` check, require a reviewer, block force pushes and deletion, dismiss stale reviews, and restrict bypass. These repository settings are pending owner account access. Feature branch PR -> staging -> staging acceptance -> release PR -> main. No direct production push. Keep fixes small and commit descriptions focused on the behavior changed.

## Build and CI
No transpiler is needed. `npm run build` checks server/browser/inline JavaScript syntax and required assets without changing the design. `.github/workflows/ci.yml` runs release scanning, build and isolated database/HTTP tests for PRs and pushes to main/staging. It needs no production secrets. No production customer database is used by tests. Enable Actions in the owner repository. Confirm branch protection lists the check after its first run.

## Staging and production
Create TWO services with separate volumes, origins, admin accounts, secrets and backups. Never mount the production database in staging or copy real customer data into tests. Set NODE_ENV=production in both for secure cookies; set ABUZ14_ENV=staging in staging (noindex), production in production. Protect staging with host-level access control if supported. Its noindex rule is not access control.

The Docker image runs as the unprivileged node user. Persistent storage must be writable by that user (UID 1000); set ownership through the host, not world-writable permissions. Map the host's assigned PORT to the service; PORT overrides ABUZ14_PORT. Set ABUZ14_HOST=0.0.0.0 and the exact HTTPS ABUZ14_ORIGIN. Use the reverse proxy to preserve the configured host. Mount ABUZ14_DB and ABUZ14_BACKUPS on private persistent storage. Run one instance; expect a brief maintenance window during deployments with SQLite disks.

For example after owner chooses a Docker host: build `docker build -t abuz14:COMMIT_SHA .`; run the image with the private environment file and persistent volume. Pass ABUZ14_ORIGIN, ABUZ14_ENV and the storage paths from the host secret/configuration manager. Do not put environment values in image build arguments. Configure the host's health check to GET /api/health; it checks database and backup health. The database migrates at runtime startup, when storage is mounted; build steps must not touch production data.

## Automatic deployment gate (pending host selection)
Connect the approved repository using the host's official GitHub integration. Staging watches staging; production watches main. Deploy only AFTER all CI checks pass, and after PR review/merge. If the host cannot wait for CI, disable automatic deploys and use an approved, protected GitHub environment release job that triggers the host after successful CI. Do not use an on-push deploy hook that races the tests. Create GitHub staging/production environments, limit allowed branches and require a production reviewer where the account plan supports it. Actual host jobs cannot be finalized until the owner names the host and grants access.

## Secrets and integrations
Store private variables in separate host secret stores. No live credentials are configured here. Keep SSLCOMMERZ_ENABLED=false and SSLCOMMERZ_LIVE_APPROVED=false until merchant approval, sandbox callback tests and explicit launch approval. Staging uses sandbox credentials only. Production and staging never share live payment/notification keys. Configure merchant callback origins to their matching server. Configure notification sender, admin destination and Turnstile only after owner supplies them. Trust proxy headers only for verified immediate proxies that strip spoofed headers; don't set wildcard trust. See .env.example and the existing integration guides.

## Domain, DNS and HTTPS — owner approval required
Owner purchases/owns the domain and registrar account. Record existing DNS (including mail records), choose canonical apex or www, and review the exact proposed changes before requesting approval. Add the domain to the selected host; use ONLY the DNS target it provides, not a guessed IP. Preserve unrelated records. Configure HTTPS certificate issuance/renewal and HTTP-to-HTTPS redirect through the host/reverse proxy. Adjust ABUZ14_ORIGIN to the canonical URL and test Host and Origin validation, admin cookies and callbacks. Changing the origin may require a coordinated rollout. Do not redirect payment POST callbacks through an untested hostname. No DNS records have been changed.

## Launch checks
On staging verify /api/health, all seven policy URLs, products/images/categories/search, cart persistence, order requests, private receipts, admin sign-in/out and permissions. Use synthetic fixtures only in staging. Confirm payment sandbox success/fail/cancel/IPN/idempotency before live enablement. Confirm notification delivery and that no customer data or secrets appear publicly. Review legal placeholders and business contact information with owner. Verify backups offsite and restore drill. Verify HTTPS, canonical host, robots/sitemap and mobile pages at the final origin. Record commit SHA, host deployment ID, timestamp and reviewer. Only then promote the reviewed commit to production and repeat read-only public checks. No public deployment verification can occur yet.

## Rollback
1. Record the failed release and disable automatic retries/deploys. Preserve logs without customer details.
2. Before EACH release, take a verified SQLite backup (`npm run backup` with the service's private environment) and copy it to owner-controlled encrypted offsite storage. Local same-disk backups do not protect against disk/host loss.
3. For a compatible code issue, redeploy the last tested commit/image through the host rollback control, preserving the current volume. Then revert the bad commit with a PR so the next deploy cannot reintroduce it. Never reset/force-push shared branches.
4. Inspect migration compatibility before rolling back code. Migrations run at startup and are forward-only. If schema changed, prefer a forward fix; an old binary may not read the newer schema.
5. Database restore is a separate, potentially data-losing operation: obtain owner approval, stop ALL instances/workers, take a safety copy and use `node scripts/restore.mjs --confirm-server-stopped /path/to/verified-backup.sqlite` with the correct database path. Reconcile orders/payments received after the backup with merchant records before reopening checkout. Never restore production over staging or vice versa.
6. Verify health, admin access, catalog, receipts, callbacks and reconciliation after recovery. Record the restored backup and recovered release.

## Ownership and handover
Owner controls GitHub organization/repository, domain/DNS, hosting billing, database volume/offsite backups, email sender and SSLCOMMERZ merchant account. Invite developer with the minimum service/repository access needed; use individual accounts and MFA. Owner retains recovery and billing access.

Handover to another developer: provide repository and branch rules; documented build/deploy/rollback steps; service names/volume mount paths; DNS records; variable NAMES and secret-manager locations (never chat/export secret values); backup schedule, offsite retention and last successful restore drill; merchant callback setup; notification setup; outstanding legal/client checklist; incident notes and release history. Verify the successor can stage/deploy/restore in isolation. Rotate integration tokens and revoke outgoing developer access after owner confirms continuity.

## Verification record — 5 November 2026

- Local build validation passed.
- Source release scan passed without printing candidate secret values.
- 43 automated tests passed, including isolated HTTP checks for all seven policy pages, HEAD responses, private-file denial and staging robots rules.
- Initial repository commit: 328463e61f22139d06b2fcc5580711bf3544d854.
- Docker is not installed on this laptop, so image build/runtime verification remains pending on the selected host or a machine with Docker. The Node application build and tests have been run locally.
- GitHub Actions, repository protection, host-triggered deployment, persistent-volume restore on the host, DNS, public HTTPS and public smoke tests remain pending account/host setup. Do not treat this preparation as a completed production launch.
