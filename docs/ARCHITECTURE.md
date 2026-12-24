# Backend architecture

## Existing project and choice

The storefront uses plain HTML/CSS/JavaScript with the real supplied product images. Before this phase, a Node HTTP server wrote one JSON file. It exposed orders and administrative mutations without sign-in.

The existing server is retained and storage is upgraded to relational SQLite through Node's built-in node:sqlite API. This avoids a second application framework, cloud account or external package. The database lives outside the served directories.

This fits a small store running locally or on one persistent Node host. No cloud host is provisioned. If multiple application instances, managed database operations or serverless hosting become necessary, migrate the relational model to managed PostgreSQL (such as Supabase) and its authenticated policies. No Supabase/Lovable Cloud project, service key or RLS policy is claimed to be configured here.

API reference: https://nodejs.org/docs/latest-v24.x/api/sqlite.html

## Data model

| Structure | Purpose |
| --- | --- |
| products, categories, product_images | Actual product listings and photos |
| inventory, inventory_movements | Available quantities and reservations/adjustments |
| customers | Guest customer records; no merging by unverified phone number |
| orders, order_items | Immutable customer/delivery and line-item price snapshots |
| payments | Separate payment status, immutable total, refund total and review holds |
| payment_attempts, payment_notifications | Unique gateway transactions and durable verification queue |
| payment_refunds, payment_log | Idempotent refund requests and append-only payment events |
| coupons, coupon_redemptions | Server-validated discounts and atomic use limits |
| admin_users, admin_sessions | Salted scrypt password hashes and hashed expiring session tokens |
| order_status_history | Append-only order, delivery and payment changes |
| checkouts | Private abandoned/failed/completed checkout states |
| settings, schema_migrations | Delivery configuration and checksummed migration history |

Money is stored as integer poisha. APIs display BDT amounts. Unknown inventory stays explicitly untracked rather than inventing stock counts; those requests need shop confirmation.

## Reliability

Foreign keys, WAL journaling, full synchronization, constraints, unique keys and immediate transactions are enabled. Order creation atomically validates/decrements stock, stores item/delivery snapshots, reserves coupon usage and creates an unpaid payment record. Failure leaves no customer, partial order or inventory change.

The idempotency key hash, payload digest and receipt token hash persist in the database. Retries require the same token and payload. Raw keys and tokens never appear in administrative responses.

Cancellation is allowed only before dispatch and from permitted order states. It returns the quantity actually reserved, once. An order initially placed against untracked stock cannot create new stock on cancellation. Snapshot and history triggers preserve historical information.

## Administration

Only the local account-creation command creates administrators. No public registration or default admin password exists. Sessions expire after eight hours; disabling an account invalidates sessions. Production cookies are Secure, HttpOnly and SameSite=Strict.

The backend does not yet send email/WhatsApp. SSLCOMMERZ hosted checkout and server-verified payment/refund handling are implemented, disabled until merchant configuration and sandbox acceptance. Browser redirects cannot confirm payment. Manual bookkeeping is restricted to offline orders; online payment overrides are blocked. See [payment architecture and activation](SSLCOMMERZ.md).

## Migrations, errors and backups

SQL migrations run in order and transactionally. Checksums reject edits of an applied migration. Database failures return a generic message and request ID. Logs omit customer data, passwords, tokens and SQL details.

Backups use SQLite's online backup API, pass integrity_check and follow a configured retention period. Startup/scheduled failures affect health status without exposing paths. Restore preserves the prior database and validates the backup.

A persistent disk and offsite backup location are deployment requirements. A backup on the same laptop is not protection from losing that laptop.
