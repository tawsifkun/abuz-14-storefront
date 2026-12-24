# Maintenance and monitoring — Abu’z 14

## What is active and what is pending
The app can back up and monitor itself while its server runs. It does not run while this laptop is asleep or off. No public deployment, domain, owner GitHub repository, notification email sender or offsite backup service is connected yet. No paid monitoring/backup service has been purchased. External monitoring workflows are prepared but cannot operate until the owner supplies the repository and public origin. This document is an operating guide, not a claim of live 24/7 coverage.

## Schedule and retention

| Check | Schedule | Result / action |
| --- | --- | --- |
| Verified SQLite backup | Startup, then every 6 hours | Private backup directory; alert on failure |
| Local backup retention | After every successful backup | Keep 14 days by default; never delete newest snapshot |
| Database integrity / latency, storage and backup age | Every minute while server runs | Private structured logs and admin endpoint |
| Backend, checkout, payment and email failure aggregates | Every minute | State-change logs; deduplicated admin alert queue |
| External homepage / health / HTTPS certificate | Hourly GitHub workflow once configured | Failed Actions job; owner enables Actions failure emails |
| Domain renewal | Hourly using owner-supplied expiry date | Failure at 30 days remaining; missing date explicitly reported |
| CI validation and tests | Every PR/push; weekly scheduled workflow | Failed GitHub check, blocks protected release branches |
| Runtime/container/Actions updates | Weekly Dependabot PR review | Human review, tests, staging before production |
| Backup restoration drill | Monthly and before risky releases | `npm run backup:verify`, isolated copy only |
| Hosting billing/quotas, offsite backup health | Weekly owner/developer review | Provider dashboards; escalate before limits are reached |
| Dependency and database performance review | Monthly | Node release notes, query plans, size/growth, traffic trends |

Set ABUZ14_BACKUP_HOURS=6 and ABUZ14_BACKUP_RETENTION_DAYS=14. ABUZ14_BACKUP_MAX_AGE_HOURS=8 warns if a scheduled snapshot is missed. Backups use SQLite's online backup API; copying only the active database file can omit WAL data. A backup is published as .sqlite only after integrity verification; incomplete .partial files are excluded from health checks. Concurrent backup calls in the server are coalesced. Schedule is elapsed time since startup, not a fixed wall-clock hour. Maximum ordinary data-loss exposure is roughly six hours plus any outage; tighten the schedule after owner review if orders need a smaller recovery window.

Private backups include customer details and uploaded photos, so protect them like the live database: directories 0700, files 0600, owner-restricted storage access and encrypted offsite transport/storage. Same-volume backups help recovery from mistakes but cannot survive host/disk loss. Owner must choose an offsite destination and retention policy. No upload destination or credentials were invented. Verify the offsite copy separately, restrict deletions and test downloading/restoring it monthly. Do not put databases/backups in GitHub or public web storage.

## Alerts and privacy
The in-process monitor emits only fixed check names/states and aggregate counts. It does not collect customer names, phones, emails, addresses, payment bodies, receipt tokens or URLs. Server error logs contain generated request references and error types. Admin system alerts normalize paths to fixed categories and discard raw request paths, queries and tokens. Payment logs already store fixed event codes, not card numbers or banking credentials. Host access logging must also omit queries, authorization headers, cookies and request/response bodies; configure this in the selected host before launch. Keep host application logs for 14 days initially, with owner-only access; host retention is pending provider selection. Business payment/audit records are distinct from monitoring logs and must not be automatically deleted without the approved retention policy.

An unhealthy state is logged once on change; recovery is logged as ok. Admin alerts use the existing outbox, deduplicated by category per 15-minute window. Existing sender configuration (ABUZ14_RESEND_KEY, ABUZ14_EMAIL_FROM, ABUZ14_ADMIN_EMAIL) is needed for actual email delivery. Until configured, alerts queue privately; no email has been sent. A failed database or an offline process may be unable to queue/send its own alert. External checks and host notifications are therefore required. Configure GitHub Actions notifications on the owner/developer accounts and provider deployment-failure notifications before launch. No new email or monitoring service is installed.

## Thresholds and diagnosis
Authenticated admins can GET /api/admin/maintenance for the latest aggregate snapshot; it contains no customer records. Public /api/health reports only basic database/backup health. This is not a public metrics dump.

- Database: PRAGMA quick_check must pass. A check slower than 250 ms is flagged for investigation, not automatically repaired. At scale, tune integrity-check frequency and inspect query plans rather than adding indexes blindly.
- Backup: no verified file, age over 8 hours, or a failed backup is actionable. Check permissions, mount availability, free space and backup logs. Never delete the last good backup to clear space.
- Disk: less than 15% free on the backup volume is flagged. Check database/WAL/upload/log growth and provider storage quota. CPU, RAM, bandwidth and billing limits still require the host dashboard.
- Checkout: 5 failed checkout records or 5 server checkout exceptions within an hour triggers attention. Customer validation mistakes and normal abandoned carts do not by themselves trigger a system error alert.
- Backend: 3 server exceptions within an hour triggers attention. Runtime counters reset on restart; the host log store is the investigation source for earlier failures.
- Payments: 3 failed/unknown recent attempts, any unresolved review/unknown attempt, or a pending/creating attempt unchanged for 30 minutes triggers attention. These findings do not change payment status or bypass SSLCOMMERZ verification. Inspect Admin Payments and the merchant dashboard; never replay a charge/refund to test it.
- Notification failures: failed/uncertain outbox messages need provider review. An uncertain send must not be resent automatically because the first delivery may have succeeded.

For an incident, record time, deployed commit and the generated request reference. Inspect the private check state and fixed error category. Check health, last deploy, storage, database integrity and provider status. Reproduce with synthetic data in staging. Do not paste raw orders, email payloads, keys or database contents into monitoring tickets. Restore service before performing a deeper analysis and record the fix. Database and host failure alerts must be investigated even if a provider health check is green.

## External checks and deployment failures
`npm run monitor` requires ABUZ14_MONITOR_URL containing only the canonical public HTTPS origin, e.g. https://shop.example.com (placeholder only). It checks homepage and /api/health, validates TLS normally and fails at 14 days remaining. Optional ABUZ14_DOMAIN_RENEWAL_DATE is supplied by the owner from their registrar; it is not inferred from the certificate. The script emits fixed outcome labels only and exits nonzero on failure.

Set `ABUZ14_MONITOR_URL` and `ABUZ14_DOMAIN_RENEWAL_DATE`, then run `npm run monitor` from a scheduler of your choice. Scheduled GitHub workflows are not included in this repository.

CI build/test failures are covered by the existing required PR workflow. Actual host deployment failures require the selected host's deployment notifications and health-check gate. Its integration remains pending. Confirm production is still on the last successful version after a failed rollout; CI alone cannot prove a deployment succeeded. See DEPLOYMENT.md for branch protection, release approval and host setup.

## Safe restoration drill
Run `npm run backup` to create a new verified snapshot, then `npm run backup:verify` (or pass a known backup path). The verifier opens the backup read-only, restores it through SQLite's backup API into a NEW private temporary directory, verifies integrity, foreign keys and table row counts, and removes the temporary copy. It never substitutes the live database, changes payment status or sends notifications. Output contains only success and the number of tables verified. Also drill an encrypted offsite copy once the owner connects storage.

The automated test suite tests this process using isolated product data, expired-backup rotation and corrupt-backup rejection. A successful drill means the tested snapshot can be restored; it does not prove every offsite copy or the entire hosting account is recoverable.

## Actual website recovery
Follow DEPLOYMENT.md for compatible-code rollback to a known good commit/image. For a damaged database, obtain owner approval because restoring an older snapshot can discard newer orders. Stop ALL servers, workers and checkout traffic. Preserve the failed database/WAL and a safety backup privately. Validate the chosen backup with the isolated drill first. Set ABUZ14_DB and ABUZ14_BACKUPS for the correct environment, then run:

`node --env-file-if-exists=.env scripts/restore.mjs --confirm-server-stopped /absolute/path/to/verified-backup.sqlite`

This command replaces the configured database after creating a safety copy. Never point it at another environment accidentally. Restart one instance, check health, Admin and catalog, then reconcile orders and payments recorded since the snapshot with the merchant dashboard before reopening checkout. Never infer payment from a browser redirect or blindly resend refunds. Record the backup time, restored commit and any transactions requiring manual follow-up.

## Updates and manual intervention
There are currently no third-party runtime npm dependencies. Node/OpenSSL/SQLite and the container OS still need updates. The deployment runtime pins have been moved to Node 24.22.2, with the official archive checksum verified for local tests. Official release reference: https://nodejs.org/en/blog/release/v24.22.2. Review Node release/security notices monthly and urgent patches promptly. Keep deployment pins aligned, run build/scans/tests, check staging and deploy through review. Dependabot prepares Docker and Actions PRs; it does not auto-merge or deploy security updates. Rebuild container OS layers after base-image updates. Docker execution is pending a host with Docker.

Manual owner/developer work: host/domain purchase and renewals, payment merchant/sender secrets, backup offsite setup, Actions/host alert recipients, domain expiry date updates, host restart policy, quotas/billing, low disk cleanup, review-held payments/refunds, uncertain notifications, actual database restores and post-backup payment reconciliation. Confirm registrar auto-renew and payment method, host HTTPS auto-renew, renewal notifications, MFA and named developer access. Use separate owner-controlled accounts and never share passwords. No domain, DNS, banking or payment changes were made for this maintenance setup.

## Verification results

Build and source-release checks passed. All 45 tests passed using the checksum-verified official Node 24.22.2 runtime. A fresh backup of the existing local shop database was restored only into an isolated temporary database: integrity and foreign-key checks passed and row counts matched across all 28 tables. Temporary restored files were removed. The live database was not replaced.

Local preview restarted on port 4176 with maintenance enabled. Initial database, backup, checkout, payment, backend and notification checks were healthy. The storage check flagged less than 15% free space on the local backup volume; inspect disk use before relying on long-term local retention. No files were deleted to resolve it.

Public HTTP/TLS uptime checks, registrar expiry, offsite recovery and deployment-failure notifications remain unverified until the public host/domain/repository and alert destinations are connected.
