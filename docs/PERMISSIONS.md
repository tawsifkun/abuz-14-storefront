# Access rules and verification

SQLite has no PostgreSQL-style database users or Row Level Security. No RLS configuration is claimed. The server enforces explicit access rules; the operating system grants database access to the server account. Database/WAL files and backups are outside the HTTP allowlist. The database directory has mode 0700 and files mode 0600.

| Actor | Allowed | Denied |
| --- | --- | --- |
| Public visitor | Read catalogue, request server quotes, create a checkout/order | List orders/customers/checkouts; modify products, stock, coupons, fees, statuses or payments |
| Guest with order token | Retrieve that one order and start/check its hosted payment | Retrieve a different customer's order; list orders; administer the shop |
| Guest with checkout token | Mark that checkout failed/abandoned | Modify another checkout or a completed checkout |
| Signed-in enabled admin | Read orders, manage stock/prices/fees/coupons, change allowed statuses | Bypass state rules, alter snapshots or erase history through the API |
| Signed-out/expired/disabled admin | Public visitor access | Administrative operations |

Phone numbers and order IDs alone never authorize access. Browser receipt tokens use cryptographic randomness; the server stores SHA-256 hashes only. Admin passwords use random salts and scrypt. Session tokens are random, hashed in the database, sent in HttpOnly cookies and revoked at logout.

Host and Origin allowlists reject foreign browser requests. Ordinary mutations require JSON and a valid Origin or explicit CLI request header. Only the four exact SSLCOMMERZ POST callback paths accept bounded form data without CSRF credentials; they validate transactions against the official API before changing payment status. Login and order endpoints are rate-limited. No CORS access is granted to other origins.

## Verification

Run npm test to repeat these checks against fresh temporary databases:

1. Real catalogue import only; private/admin endpoints and source/database downloads denied.
2. Matching guest receipt allowed; absent/another guest's token denied.
3. Admin login/logout, revoked session, foreign Origin, invalid input and an injection-shaped username.
4. Authoritative prices, quantity/availability validation and unsupported payment rejection.
5. Persisted duplicate protection, payload conflict and token mismatch.
6. Concurrent last-unit purchases, multi-item rollback and aggregated quantities.
7. Atomic final-use coupon limit and delivery/discount totals.
8. Separate payment/delivery states, transitions, snapshots and immutable history.
9. One-time cancellation restock and retained order items.
10. Checkout-token isolation, filesystem permissions, foreign keys and backup recovery.

The original eleven backend/dashboard checks and eighteen payment checks passed (29 checks total). Test data stays in temporary databases. The installed shop database contains only the supplied catalogue until real customers order; an admin must create their private account.

## Boundaries

The server account and operating-system administrator can access the database. File permissions are not encryption at rest; use a protected/encrypted host disk and backup storage. A stolen guest receipt token authorizes that order, so keep receipt tokens and browser profiles private.

Verification covers this local server and SQLite permission boundary. A future hosting provider, cloud account or payment gateway needs deployment-specific checks.

## Owner dashboard extension

All /api/admin routes require a current enabled admin session, including catalog management, image uploads, reporting and export. The extra check exercises unauthenticated denial on the new routes, product/category/image management, payment and processing status, filtered orders, real aggregate totals and CSV formula protection. CSV exports are private and recorded in the audit trail. Uploaded image bytes are limited to 5 MB, validated as PNG/JPEG/WebP and stored with generated IDs; SVG and arbitrary file paths are rejected. Audit records are append-only.

Browser checks used a temporary database and temporary account: sign-in, dashboard overview, product/photo controls, discount saving and sign-out succeeded. No test account was created in the actual shop.

## SSLCOMMERZ permissions

New payment sessions require the matching private order token. All owner payment/refund routes require an enabled admin session; initiating refunds or releasing risk holds also requires the current password. Online payment status cannot be changed through the manual bookkeeping endpoint. Pending/risky payments block preparation and dispatch. Gateway callbacks expose no customer records and never trust posted amounts or success labels. Credentials and banking/card fields are excluded from stored logs and public responses. See SSLCOMMERZ.md for the real sandbox acceptance still required.

Browser checks used an isolated database with all external gateway calls deliberately blocked. Checkout showed the sandbox notice, the outage preserved an unpaid receipt, the owner view showed verification instead of a manual paid override, and mobile controls fit at 390px. These checks are not real sandbox transactions.
