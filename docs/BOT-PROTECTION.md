# Bot and spam protection

The existing Node/SQLite service now enforces durable limits, adaptive Turnstile,
phone validation, order duplicate/velocity checks, honeypots and bounded bodies.
No dependencies or paid services were added. Cloudflare account/domain settings
have not been changed: no domain or account access has been supplied.

## Active origin protections

Limits survive process restarts and multiple processes sharing this SQLite DB.
Counters and log identities use a persistent HMAC key stored privately in settings;
no raw IPs, form contents, phone numbers, tokens or passwords enter abuse logs.
Logs are retained seven days and counters are pruned on traffic every minute.
Owner-only recent events appear in Admin → Activity and /api/admin/abuse.

| Scope | Limit |
| --- | --- |
| All ordinary API traffic per IP | 300/minute |
| Login per IP | 10/15 minutes |
| Checkout creation per IP | 60/hour |
| Order creation per IP | 30/hour, also 20 form attempts/10 minutes |
| Same normalized mobile number | 5 orders/hour |
| Coupon-bearing quotes or order attempts per IP | 8/minute |
| Ordinary quotes per IP | 60/minute |
| Payment actions per customer IP | 30/minute |
| Individual order payment initialization/check per IP | 8/minute |
| Gateway callbacks per IP | 90/minute; no CAPTCHA |

429 responses supply Retry-After. Repeated checkout openings and price quotes are
not CAPTCHA-gated. Same phone, address, item quantities and payment method cannot
create another order within two minutes, even with a new request key. Existing
idempotent retries with the matching private order token return the saved order.
Order checks run inside the order transaction; rejected requests reserve no stock.
Phone formats 01[3-9]XXXXXXXX, +8801[3-9]XXXXXXXX and 8801[3-9]XXXXXXXX
normalize to the same Bangladesh mobile number. A format check does not verify
ownership of a phone number; SMS verification is not configured.

Bodies are limited to 50 KB JSON, 16 KB gateway form data, and 8 MB for authorized
image requests (decoded image maximum 5 MB). Request/header timeouts remain active.
Payment validation, immutable totals and refund authorization remain mandatory.

Checkout and login have inaccessible-to-keyboard honeypots, also checked by the
backend. There is currently no contact submission endpoint; no fake contact
service was added. The reusable frontend selector supports future forms marked
with data-contact, but their future backend must call the same server form guard.

## Optional Turnstile

Use a Cloudflare Managed widget restricted to the real shop hostname. Store its
public site key and private secret in the server environment:

- TURNSTILE_ENABLED=true
- TURNSTILE_SITE_KEY: public widget key
- TURNSTILE_SECRET_KEY: private key; never in dist or Git
- TURNSTILE_HOSTNAME: exact hostname, without https:// or paths

Restart after configuration. With complete configuration, the fourth and later
order/login attempts from one IP in ten minutes require verification. Browsing
never requires it. The widget script loads only when the server asks for a
challenge. The backend checks success, hostname and action through the official
Siteverify API with a timeout and TLS; temporary failure does not bypass checks.
Expired/replayed tokens are rejected by Cloudflare's single-use validation.
The user's order details and idempotency key are retained during a challenge.
Keys are not yet supplied, so Turnstile is currently off; other layers are active.

[Official validation documentation](https://developers.cloudflare.com/turnstile/get-started/server-side-validation/)
[Official widget documentation](https://developers.cloudflare.com/turnstile/get-started/client-side-rendering/)
[Free plan limits](https://developers.cloudflare.com/turnstile/plans/)

Cloudflare offers a free Turnstile plan suitable for this scope. No subscription
has been purchased, nor any paid WAF/Bot Management functionality enabled.

## Cloudflare deployment

Use proxied DNS and HTTPS with Full (strict) origin TLS, or Cloudflare Tunnel.
Restrict origin ingress to Cloudflare/the tunnel so visitors cannot bypass the
edge. Do not set ABUZ14_TRUSTED_PROXIES on direct/public hosting. It is an exact
allowlist of immediate proxy IPs, never a wildcard and never X-Forwarded-For.
Only an allowlisted peer may supply CF-Connecting-IP. Your reverse proxy MUST
strip visitor-supplied CF-Connecting-IP and accept trusted Cloudflare traffic
only. With a tunnel, keep the origin bound to loopback and identify that tunnel
peer explicitly. Otherwise leave the setting empty and count socket IPs.

Review edge managed rules and rate limits on staging before enabling them.
Do not put interactive challenges on /api/payments/sslcommerz/ipn, success, fail
or cancel callbacks: gateway servers cannot solve them. Do not exempt those
callbacks from server-side SSLCOMMERZ transaction validation. Avoid blanket
Under Attack mode, country blocking or low global limits that affect shoppers
sharing a mobile-network address. Existing origin limits continue without any
Cloudflare account. Edge configuration still needs the actual domain/account.

## Verification

Run node --test tests/*.test.mjs. Tests use isolated databases and a stubbed
Siteverify transport; there are no real attacks or production orders. Coverage
includes persistent/spoof-resistant limits, valid phone variants, honeypots,
duplicate orders with safe retries, phone velocity, adaptive challenge policy,
invalid tokens/action/hostname, provider failure, body limits, coupon throttling,
and private log access. Existing payment verification tests must still pass.
Other business/payment test fixtures intentionally lift duplicate/phone velocity
thresholds because those suites create repeated identical fixtures; the abuse
suite uses the production defaults and verifies their enforcement separately.
Real Turnstile browser/provider acceptance and Cloudflare edge verification are
pending keys and hosting setup. Check shared-IP customer behavior after launch
and adjust limits based on actual logs rather than broad blocking rules.
