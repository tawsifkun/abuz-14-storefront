# SSLCOMMERZ integration and activation

The existing Node 24 / SQLite architecture is preserved. There are no new npm
dependencies. Hosted checkout means the customer's card, CVV, bKash PIN and
banking login are entered on SSLCOMMERZ, never on this website.

## Current state

The integration is implemented, but no merchant account or credentials have
been configured. SSLCOMMERZ_ENABLED=false is the default. The local shop
continues to offer payment arranged directly with the owner.

Automated tests use isolated temporary databases and a test-only transport
based on official response schemas. These are not successful real gateway
transactions. Sandbox end-to-end acceptance remains required after credentials
and a public HTTPS staging address are available. Live payments must stay off
until the merchant is approved and that acceptance is complete.

## Official API reference

Source checked on 2026-11-03:
[SSLCOMMERZ v4 documentation](https://developer.sslcommerz.com/doc/v4/index.html).

| Purpose | Method and documented path |
| --- | --- |
| Hosted session | POST /gwprocess/v4/api.php |
| Transaction validation | GET /validator/api/validationserverAPI.php |
| Transaction query | GET /validator/api/merchantTransIDvalidationAPI.php |
| Refund initiation and status | GET /validator/api/merchantTransIDvalidationAPI.php |

The hardcoded origins are https://sandbox.sslcommerz.com and
https://securepay.sslcommerz.com. Request redirects are refused and normal TLS
certificate verification stays enabled. Refund initiation includes the
documented refund_trans_id parameter introduced in February 2025.

No channel filter is imposed. Visa, Mastercard, bKash and any other channels
enabled by the merchant are displayed by hosted checkout. Their actual
availability depends on the merchant account.

## Configure sandbox later

1. Obtain a sandbox account through the official
   [sandbox registration page](https://developer.sslcommerz.com/registration/).
   Use credentials issued to that account; don't deploy a shared sample store.
2. Deploy this Node service behind HTTPS with a persistent private SQLite
   volume. Static hosting alone cannot run payment endpoints. Use a separate
   staging database for sandbox transactions, never the live order database.
3. Copy .env.example to .env on the server, restrict file permissions, and
   enter SSLCOMMERZ_STORE_ID and SSLCOMMERZ_STORE_PASSWORD privately, or use
   your host's secret manager. Environment files are Git-ignored.
4. Set SSLCOMMERZ_MODE=sandbox, SSLCOMMERZ_ENABLED=true,
   SSLCOMMERZ_PUBLIC_ORIGIN=https://your-staging-host and the identical
   ABUZ14_ORIGIN. Set NODE_ENV=production for HTTPS-only admin cookies.
5. Log into Admin and save a delivery fee. Saving zero explicitly confirms
   free delivery; an unconfirmed fee blocks online checkout.
6. In the SSLCOMMERZ merchant panel, set the IPN listener to:
   https://your-staging-host/api/payments/sslcommerz/ipn.
   The session request also includes this URL.
7. Restart the service and complete the acceptance tests below. Backend secret
   changes require a restart.

The callback URLs supplied by the server are:

- /api/payments/sslcommerz/success
- /api/payments/sslcommerz/fail
- /api/payments/sslcommerz/cancel
- /api/payments/sslcommerz/ipn

These exact POST endpoints accept bounded URL-encoded form data without a
customer session or CSRF header. All other write endpoints retain the existing
origin/CSRF checks. Callback bodies never determine whether an order is paid.

## Payment lifecycle and guarantees

- Order creation calculates prices, discounts, quantities and delivery in a
  SQLite transaction and preserves those amounts as an immutable snapshot.
- Payment creation requires the private order receipt token. The backend
  reads the stored BDT total; frontend amounts and currencies are ignored.
- Each attempt has a cryptographically random transaction ID of 27 characters.
  A unique request key and a database constraint prevent concurrent active
  sessions for the same order.
- Session initiation is never automatically repeated after a timeout or
  process crash. That attempt remains uncertain and is queried by its original
  transaction ID. This avoids accidentally charging twice.
- Both IPNs and browser returns invoke server verification. Successful
  transactions must have VALID or VALIDATED from the validation API, match
  the exact transaction ID, amount in integer poisha, BDT currency and
  validation ID, and have a unique bank transaction ID. Original currency
  fields and store ID are checked when returned.
- Failure/cancellation is accepted only from an authenticated gateway query,
  never from a customer's redirect. An invalid or unverifiable result remains
  unpaid/pending.
- Notification jobs are durable. A worker runs every 30 seconds with leases
  and bounded batches; transient errors back off. Unresolved attempts are
  queried at increasing intervals, capped at one hour, even if the shopper
  never returns. Failed/cancelled attempts also remain reconcilable for late
  success. The Node service must remain running.
- Payment confirmation doesn't alter delivery or reserve stock a second time.
  An unpaid/reviewed online order cannot move into preparation or dispatch.
- A risky or missing risk assessment holds fulfilment for owner verification.
  The owner must re-enter their password and record a review before releasing
  that hold. No identity documents are stored by this implementation.
- Payment received after an order cancellation, or more than one successful
  attempt for an order, is held for refund review. It never revives the order
  or changes inventory.
- Stock remains reserved for pending/uncertain payments. There is deliberately
  no blind time-based stock release while a bank may still confirm payment.
  The owner can cancel an abandoned order; any later payment is held for refund.
- Disabling new checkout leaves verification available for existing payments
  while matching merchant credentials remain configured. Don't rotate to a
  different merchant or environment while attempts are unresolved.

## Owner refund workflow

Open **Admin → Orders**, locate the SSLCOMMERZ order and expand **Issue a
refund**. Enter an amount, reason, current admin password and explicit
confirmation. The server rechecks authorization and the remaining refundable
balance, including outstanding refunds. Partial refunds are supported.

Refund initiation creates a durable request before contacting SSLCOMMERZ.
The request has its own unique ID and retries return that same request.
Initiation success means processing, not refunded. Only the refund status
API, with matching bank/transaction/refund identifiers, can mark it complete.
Payment and delivery statuses remain independent. Revenue deducts confirmed
refunds; payments on review hold are excluded.

If the initiation response is lost, the refund remains **unknown** and blocks
another request. Check the merchant portal/contact SSLCOMMERZ; do not reissue
it. The published query API requires a refund reference, so the application
does not invent a query-by-request-ID endpoint or guess that the refund failed.
The owner dashboard shows this condition explicitly.

Enable SSLCOMMERZ_REFUNDS_ENABLED=true only after confirming refund API
access. Official documentation requires server public-IP registration for
live refund requests. No live refund is attempted during setup.

## Security, logging and operations

Migration 003_sslcommerz.sql preserves existing payment data and adds attempts,
notification jobs, refunds and append-only payment logs. It protects payment
amounts and order contact/currency snapshots from modification.

Logs contain only internal IDs, event names, safe error codes, timestamps and
the acting administrator. Raw gateway responses, callback bodies, credentials,
card numbers (including masked ones), bank account details and full request
URLs are never persisted. Configure the host/proxy/APM to redact outbound
gateway query strings: official validation/refund APIs put credentials in GET
parameters. Do not enable HTTP body logging on callbacks or admin refund forms.

Only fixed official gateway origins are contacted. Checkout redirect URLs must
use the selected official origin. No secret is returned by public configuration
or included in browser code. Private payment records require the order token
or owner session. All refund/review operations require owner authentication
and password confirmation; manual status overrides of SSLCOMMERZ payments are
blocked server-side.

Backups already include the payment tables and retry queue. Protect backup
files as customer records. After restoring a backup, reconcile all pending
transactions and compare merchant statements before fulfilling orders or
issuing new refunds. Keep one active deployment per SQLite volume; do not
deploy to ephemeral storage or horizontally copy the database.

## Tests and launch acceptance

Run automated checks from this folder: node --test tests/*.test.mjs

They cover server-side totals, authorization, concurrent session requests,
success, failure, cancellation, duplicate notifications, invalid IDs, amount
and currency mismatches, reused bank IDs, delayed IPNs, queue retries, missed
notifications, risk holds, cancelled orders, duplicate captures, partial/full
refunds, uncertain refunds, audit history and secret/data exposure.

Using an isolated HTTPS staging deployment and the merchant's official sandbox
credentials, record evidence for each item before live activation:

1. Complete Visa, Mastercard and bKash sandbox checkout using the test
   credentials displayed by the official sandbox. Check the database and
   merchant dashboard agree on order, amount and currency.
2. Use the sandbox's failure and cancel flows. Verify no paid state appears.
3. Leave the browser before returning. Confirm IPN alone updates the order.
4. Repeat an official notification. Confirm no second order, stock decrement
   or payment entry.
5. Submit invalid IDs and altered notification amounts. Only a matching
   official validation response may settle the immutable order amount.
6. Temporarily interrupt validation access on staging, then restore it. Verify
   queued jobs and restart recovery without duplicate session creation.
7. Test partial/full refunds if enabled for the sandbox store. Confirm both
   the merchant statement and local status; repeating a request must not
   issue another refund.
8. Verify admin logout, wrong-password refunds, guest isolation, HTTPS cookies,
   host/origin rules, backups and log redaction on the actual deployment.

Live activation is a separate step: approved merchant account, securely stored
live credentials, matching live origin, completed acceptance, operational
monitoring and refund IP registration where needed. Only then set
SSLCOMMERZ_MODE=live, SSLCOMMERZ_LIVE_APPROVED=true and enable payments.
