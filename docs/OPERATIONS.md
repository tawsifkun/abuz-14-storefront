# Operations guide

SEO routes, page metadata, structured data, robots rules, and the generated sitemap are documented in [docs/SEO.md](SEO.md). Local previews are deliberately excluded from indexing; Search Console setup requires a public HTTPS domain and owner verification.


Open **http://127.0.0.1:4175/#home** after starting the server with start.command. This is the updated database-backed version. An older preview may still be running on port 4174.

The original HTML, CSS and JavaScript storefront now uses a Node server and SQLite database. No external package dependencies are required. Use Node 24.13 or newer in the Node 24 series.

## Start and configure

- Double-click start.command, or run npm start here.
- The database and migrations are created automatically on startup.
- Run Create Admin.command to choose your username and password, then use Admin on the site. No default account or password exists.
- To configure deployment, copy .env.example to .env and edit it. Passwords and private database files must stay outside dist/.
- Orders are saved to data/shop.sqlite. The server serves only the storefront and approved product image files.

The database was initialized with the owner's sixteen supplied products, descriptions, prices and images. It contains no sample orders, customers, payments, coupons or admin accounts. Old browser/demo orders and abandoned JSON checkouts were not imported. The original JSON file is retained but is no longer used by this server.

## Orders and payments

Customers can save an order request and retrieve their own request using a random private token saved in their browser. Losing that browser/token requires contacting the shop. There is no unverified phone-number lookup.

Order items and delivery information are snapshots. Prices, discounts and delivery charges are calculated by the server. Inventory changes, coupon redemption and order creation commit together or roll back together. Duplicate retries reuse the same order; changing the request with the same key is rejected.

Payment status is separate from order and delivery status. SSLCOMMERZ hosted checkout, verified IPNs, reconciliation and refunds are implemented but disabled pending merchant configuration and real sandbox acceptance. Manual external payments still require an authenticated admin and a reference. Online payments can only be confirmed through server-side gateway validation. See [payment setup and testing](SSLCOMMERZ.md).

Admin can manage stock, prices, availability, delivery fees, coupon records and order/payment/delivery status. Status changes create an immutable history. Cancelling an undispatched order returns its reserved stock once.

## Backups and recovery

The server makes a verified SQLite backup at startup and every 6 hours while running. Backups are retained for 14 days by default and are owner-readable only. A stopped laptop cannot run scheduled backups.

- Manual backup: npm run backup
- Migrations: npm run migrate
- Permission and transaction checks: npm test (isolated temporary databases only)
- Restore: stop every shop server first, then run: node scripts/restore.mjs --confirm-server-stopped /absolute/path/to/backup.sqlite

Set ABUZ14_BACKUPS to a protected backup volume for recovery after disk loss. Current backups are local; no offsite destination has been connected.

## Hosting

Use one persistent Node server and a persistent disk. Static website hosts and ephemeral serverless filesystems cannot host this backend. Put the server behind HTTPS; set NODE_ENV=production, ABUZ14_HOST=0.0.0.0 and the exact HTTPS ABUZ14_ORIGIN; mount private persistent database/backup directories. Admin cookies require HTTPS in production.

The site is currently local. Live deployment, a shop notification destination, a payment gateway and offsite backups have not been connected.

See docs/ARCHITECTURE.md and docs/PERMISSIONS.md for details and verification.

## Owner dashboard

Open Admin in the website and sign in with your private account. The dashboard has Overview, Orders, Products, Categories, Discounts, Delivery fees, Payments, and Activity screens.

- Overview shows sales value, paid revenue, low-stock alerts, daily sales and monthly sales in Bangladesh time.
- Orders supports search, date/delivery/payment filters, paging through every order, customer delivery details, product quantities, and CSV export of the current filters.
- Delivery progresses from Pending to Processing to Out for delivery to Delivered. Cancellation before dispatch releases reserved stock once.
- Products supports adding/editing names, descriptions, categories, prices, stock and availability. Delete removes the listing while preserving historical order records.
- Edit / photos uploads actual PNG, JPEG and WebP files up to 5 MB. Choose a cover, edit photo descriptions or remove images. Uploaded photos live in the database and are included in backups.
- Categories can be renamed or removed when no products reference them.
- Discounts supports fixed amounts, percentages, minimum spend, expiry dates, usage limits, editing and disabling codes.
- Activity records successful sign-in/out, exports, and product/category/photo/coupon/fee/order changes. Audit records cannot be edited through the dashboard.

Offline payment records describe actual external payments. Once securely configured, online orders use SSLCOMMERZ hosted checkout. The owner can verify payments, review flagged transactions, and request refunds with password confirmation. Revenue deducts confirmed refunds and excludes payments on review hold; it is not a bank balance.

Delete is archival for products. Removing product photos removes them from the listing; uploaded bytes remain in private backup/database storage to preserve history.

## Bot and spam protection

Persistent request limits, Bangladesh mobile validation, duplicate-order and phone-velocity checks, coupon/payment throttling, honeypots and private abuse logs are active. Admin Activity shows recent protection events. Adaptive Turnstile is implemented but awaits optional keys. Cloudflare account/edge settings have not been changed. No paid service was added. See [configuration and limits](BOT-PROTECTION.md).

## Performance

The storefront uses responsive WebP product images, lazy loading, reserved image dimensions, gzip, static image caching and a single image query for catalog data. See [the performance review](PERFORMANCE.md) for measured file sizes and the remaining public Lighthouse/PageSpeed checks.

## Notifications and support

Customer and owner notices are queued from committed backend events. Email sending remains disabled until the owner supplies a verified sender and private Resend configuration. The owner dashboard shows notification states and contact messages. See [notification setup](NOTIFICATIONS.md).

## Deployment preparation

See [deployment, rollback and handover](DEPLOYMENT.md). Run `npm run check:release`, `npm run build`, then `npm test` before a release. The GitHub workflow and portable container are prepared; live account setup, domain and hosting are pending owner information.

## Maintenance

See [monitoring, backup retention, restoration and maintenance](MAINTENANCE.md). `npm run backup:verify` restores a verified backup into a private temporary database; it never replaces the live database. `npm run monitor` needs the public HTTPS origin. External monitoring remains pending the owner’s GitHub repository and host.
