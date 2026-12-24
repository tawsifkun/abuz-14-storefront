-- Preserve all existing offline payment records while extending payment methods.
CREATE TABLE payments_new(
 id TEXT PRIMARY KEY, order_id TEXT NOT NULL UNIQUE REFERENCES orders(id),
 method TEXT NOT NULL CHECK(method IN('confirm-with-shop','sslcommerz')),
 status TEXT NOT NULL DEFAULT 'unpaid' CHECK(status IN('unpaid','pending','paid','failed','cancelled','refunded','review-required')),
 amount_minor INTEGER NOT NULL CHECK(amount_minor>=0), reference TEXT, updated_at TEXT NOT NULL,
 refunded_minor INTEGER NOT NULL DEFAULT 0 CHECK(refunded_minor>=0),
 hold_reason TEXT
) STRICT;
INSERT INTO payments_new(id,order_id,method,status,amount_minor,reference,updated_at)
 SELECT id,order_id,method,status,amount_minor,reference,updated_at FROM payments;
DROP TABLE payments;
ALTER TABLE payments_new RENAME TO payments;
CREATE INDEX payments_status ON payments(status);
CREATE TRIGGER preserve_payment_amount BEFORE UPDATE OF id,order_id,method,amount_minor ON payments
 BEGIN SELECT RAISE(ABORT,'Payment snapshots are immutable'); END;
ALTER TABLE orders ADD COLUMN contact_email TEXT NOT NULL DEFAULT '';
ALTER TABLE orders ADD COLUMN delivery_city TEXT NOT NULL DEFAULT '';
ALTER TABLE orders ADD COLUMN delivery_postcode TEXT NOT NULL DEFAULT '';
CREATE TRIGGER preserve_order_contact BEFORE UPDATE OF contact_email,delivery_city,delivery_postcode,currency,delivery_unconfirmed ON orders
 BEGIN SELECT RAISE(ABORT,'Order snapshots are immutable'); END;
INSERT INTO settings(key,value) SELECT 'delivery_fee_confirmed',CASE WHEN CAST(value AS INTEGER)>0 THEN '1' ELSE '0' END
 FROM settings WHERE key='delivery_fee_minor';
CREATE TABLE payment_attempts(
 id TEXT PRIMARY KEY CHECK(length(id)<=30), order_id TEXT NOT NULL REFERENCES orders(id),
 request_hash TEXT NOT NULL, mode TEXT NOT NULL CHECK(mode IN('sandbox','live')), store_hash TEXT NOT NULL,
 amount_minor INTEGER NOT NULL CHECK(amount_minor>0), currency TEXT NOT NULL CHECK(currency='BDT'),
 state TEXT NOT NULL CHECK(state IN('creating','pending','unknown','paid','failed','cancelled','review-required')),
 session_key TEXT, gateway_url TEXT, validation_id TEXT UNIQUE, bank_transaction_id TEXT UNIQUE,
 risk_level INTEGER, captured INTEGER NOT NULL DEFAULT 0 CHECK(captured IN(0,1)),
 review_reason TEXT, created_at TEXT NOT NULL, updated_at TEXT NOT NULL,
 next_check_at INTEGER NOT NULL, check_count INTEGER NOT NULL DEFAULT 0,
 UNIQUE(order_id,request_hash)
) STRICT;
CREATE UNIQUE INDEX payment_one_open ON payment_attempts(order_id) WHERE state IN('creating','pending','unknown');
CREATE INDEX payment_attempts_due ON payment_attempts(next_check_at);
CREATE INDEX payment_attempts_order ON payment_attempts(order_id,created_at);
CREATE TRIGGER preserve_payment_identity BEFORE UPDATE OF id,order_id,amount_minor,currency,mode,store_hash ON payment_attempts
 BEGIN SELECT RAISE(ABORT,'Payment identity is immutable'); END;
CREATE TABLE payment_notifications(
 id INTEGER PRIMARY KEY, event_key TEXT NOT NULL UNIQUE, attempt_id TEXT NOT NULL REFERENCES payment_attempts(id),
 validation_id TEXT, observed_status TEXT NOT NULL, source TEXT NOT NULL,
 state TEXT NOT NULL DEFAULT 'queued' CHECK(state IN('queued','processed','rejected')),
 retries INTEGER NOT NULL DEFAULT 0, next_try_at INTEGER NOT NULL, last_code TEXT,
 created_at TEXT NOT NULL, processed_at TEXT
) STRICT;
CREATE INDEX payment_notifications_due ON payment_notifications(state,next_try_at);
CREATE TABLE payment_refunds(
 id TEXT PRIMARY KEY CHECK(length(id)<=30), attempt_id TEXT NOT NULL REFERENCES payment_attempts(id),
 request_hash TEXT NOT NULL, amount_minor INTEGER NOT NULL CHECK(amount_minor>0), reason TEXT NOT NULL,
 admin_id TEXT NOT NULL REFERENCES admin_users(id), refund_reference TEXT UNIQUE,
 state TEXT NOT NULL CHECK(state IN('requesting','processing','unknown','refunded','failed','cancelled')),
 created_at TEXT NOT NULL, updated_at TEXT NOT NULL, next_check_at INTEGER NOT NULL,
 UNIQUE(attempt_id,request_hash)
) STRICT;
CREATE UNIQUE INDEX refund_one_open ON payment_refunds(attempt_id) WHERE state IN('requesting','processing','unknown');
CREATE INDEX payment_refunds_due ON payment_refunds(next_check_at);
CREATE TRIGGER preserve_refund_identity BEFORE UPDATE OF id,attempt_id,amount_minor,reason,admin_id,request_hash ON payment_refunds
 BEGIN SELECT RAISE(ABORT,'Refund identity is immutable'); END;
CREATE TABLE payment_log(
 id INTEGER PRIMARY KEY, attempt_id TEXT REFERENCES payment_attempts(id),
 refund_id TEXT REFERENCES payment_refunds(id), event TEXT NOT NULL, code TEXT NOT NULL,
 admin_id TEXT REFERENCES admin_users(id), created_at TEXT NOT NULL
) STRICT;
CREATE INDEX payment_log_attempt ON payment_log(attempt_id,id);
CREATE TRIGGER preserve_payment_log_update BEFORE UPDATE ON payment_log BEGIN SELECT RAISE(ABORT,'Payment log is immutable'); END;
CREATE TRIGGER preserve_payment_log_delete BEFORE DELETE ON payment_log BEGIN SELECT RAISE(ABORT,'Payment log is immutable'); END;
