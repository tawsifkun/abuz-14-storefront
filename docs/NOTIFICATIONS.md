# Customer and owner notifications

## What is ready

The database queues notices only after a saved order, verified payment change, owner status change, low-stock threshold crossing, contact message, or important server error. Customer notices cover order receipt, verified payment, failed/cancelled payment, preparation, dispatch, and delivery. Owner notices cover new orders, verified/failed payments, low stock, new contact messages, and system errors. Orders without a customer email remain visible through My orders; no email is invented.

Each event has a unique database key. Online payment events come from `order_status_history` only after the payment backend verifies the gateway result; a redirect alone cannot create a payment-confirmation email. For direct arrangements, only an authenticated owner can record a payment change and reference. The separate notification worker reads committed events. Email delays or provider failures cannot change payment or delivery status.

Owner dashboard → Notifications shows the saved event and delivery state. Messages shows contact form submissions. Both require owner authentication. Contact submissions have a honeypot, rate limit, size limit, validation and adaptive Turnstile when configured. The public API never returns private messages or notice records.

## Email setup

Email delivery is **off** until `ABUZ14_RESEND_KEY`, `ABUZ14_EMAIL_FROM`, and `ABUZ14_ADMIN_EMAIL` are all set as private server environment variables. The sender must use a domain the owner verifies with Resend. No API key belongs in browser code, chat, GitHub, or the example file. The site uses Resend's documented HTTPS email endpoint directly, so no SDK or paid package is installed.

Resend currently lists a free transactional tier of **3,000 emails/month and 100/day**, and paid plans beginning at **$20/month**; confirm current limits before signup or upgrade: https://resend.com/pricing?product=transactional. Do not enable a paid subscription or overages without the owner's approval. Automated WhatsApp messages are not configured; the existing WhatsApp link opens a direct customer conversation.

The worker sends a stable `Idempotency-Key` with every email. It retries only a definite rate-limit rejection. A network timeout or server error is marked **uncertain** and stops automatic retries, since the provider might already have accepted the email. Check the provider's delivery log before resending an uncertain notice. A successful provider response means the provider accepted the message, not that it reached the inbox. In production, monitor bounces and suppression in the provider dashboard.

## Content and privacy

Order email templates include order ID, purchased items and quantities, total, and delivery address. The owner copy also includes the customer's phone. Contact and error alerts contain only the information necessary to act; raw request bodies, card data, gateway credentials, and private tokens are never emailed. The provider will process email addresses and message content only after the owner configures it.

## Launch check

1. Confirm the real support phone and owner alert email.
2. Verify the sender domain and set private environment variables on the host.
3. Place a sandbox/test order with a consenting test address and verify one customer and one owner email.
4. Exercise verified payment success/failure and delivery status changes; check duplicate callbacks produce no duplicate email.
5. Review Notifications in Admin for `failed` or `uncertain` rows and check provider logs.
