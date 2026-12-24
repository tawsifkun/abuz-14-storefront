CREATE TABLE categories(id INTEGER PRIMARY KEY, name TEXT NOT NULL UNIQUE) STRICT;
CREATE TABLE products(
 id INTEGER PRIMARY KEY, category_id INTEGER NOT NULL REFERENCES categories(id),
 name TEXT NOT NULL, description TEXT NOT NULL DEFAULT '', price_minor INTEGER NOT NULL CHECK(price_minor>=0),
 active INTEGER NOT NULL DEFAULT 1 CHECK(active IN(0,1)), sold INTEGER NOT NULL DEFAULT 0 CHECK(sold>=0),
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
) STRICT;
CREATE INDEX products_category_active ON products(category_id,active);
CREATE TABLE product_images(
 id INTEGER PRIMARY KEY, product_id INTEGER NOT NULL REFERENCES products(id),
 url TEXT NOT NULL, alt TEXT NOT NULL, position INTEGER NOT NULL DEFAULT 0, UNIQUE(product_id,position)
) STRICT;
CREATE TABLE inventory(
 product_id INTEGER PRIMARY KEY REFERENCES products(id), quantity INTEGER CHECK(quantity IS NULL OR quantity>=0),
 updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
) STRICT;
CREATE TABLE customers(id TEXT PRIMARY KEY, name TEXT NOT NULL, phone TEXT NOT NULL, created_at TEXT NOT NULL) STRICT;
CREATE INDEX customers_phone ON customers(phone);
CREATE TABLE orders(
 id TEXT PRIMARY KEY, customer_id TEXT NOT NULL REFERENCES customers(id), access_hash TEXT NOT NULL,
 request_hash TEXT NOT NULL UNIQUE, payload_hash TEXT NOT NULL,
 customer_name TEXT NOT NULL, phone TEXT NOT NULL, address TEXT NOT NULL, instructions TEXT NOT NULL DEFAULT '',
 status TEXT NOT NULL DEFAULT 'pending-confirmation' CHECK(status IN('pending-confirmation','confirmed','preparing','completed','cancelled')),
 delivery_status TEXT NOT NULL DEFAULT 'pending' CHECK(delivery_status IN('pending','out-for-delivery','delivered','cancelled')),
 subtotal_minor INTEGER NOT NULL CHECK(subtotal_minor>=0), discount_minor INTEGER NOT NULL CHECK(discount_minor>=0 AND discount_minor<=subtotal_minor),
 delivery_minor INTEGER NOT NULL CHECK(delivery_minor>=0), total_minor INTEGER NOT NULL CHECK(total_minor=subtotal_minor-discount_minor+delivery_minor),
 delivery_unconfirmed INTEGER NOT NULL CHECK(delivery_unconfirmed IN(0,1)),
 coupon_code TEXT, currency TEXT NOT NULL DEFAULT 'BDT' CHECK(currency='BDT'),
 created_at TEXT NOT NULL, updated_at TEXT NOT NULL
) STRICT;
CREATE INDEX orders_customer_created ON orders(customer_id,created_at DESC);
CREATE INDEX orders_status_created ON orders(status,created_at DESC);
CREATE TABLE order_items(
 id INTEGER PRIMARY KEY, order_id TEXT NOT NULL REFERENCES orders(id), product_id INTEGER NOT NULL REFERENCES products(id),
 product_name TEXT NOT NULL, image_url TEXT, quantity INTEGER NOT NULL CHECK(quantity BETWEEN 1 AND 20),
 reserved_quantity INTEGER NOT NULL CHECK(reserved_quantity BETWEEN 0 AND 20),
 unit_price_minor INTEGER NOT NULL CHECK(unit_price_minor>=0), total_minor INTEGER NOT NULL CHECK(total_minor=quantity*unit_price_minor),
 UNIQUE(order_id,product_id)
) STRICT;
CREATE INDEX order_items_order ON order_items(order_id);
CREATE TABLE payments(
 id TEXT PRIMARY KEY, order_id TEXT NOT NULL UNIQUE REFERENCES orders(id),
 method TEXT NOT NULL CHECK(method='confirm-with-shop'),
 status TEXT NOT NULL DEFAULT 'unpaid' CHECK(status IN('unpaid','pending','paid','failed','refunded')),
 amount_minor INTEGER NOT NULL CHECK(amount_minor>=0), reference TEXT, updated_at TEXT NOT NULL
) STRICT;
CREATE INDEX payments_status ON payments(status);
CREATE TABLE coupons(
 code TEXT PRIMARY KEY, kind TEXT NOT NULL CHECK(kind IN('percent','fixed')), value INTEGER NOT NULL CHECK(value>0),
 minimum_minor INTEGER NOT NULL DEFAULT 0 CHECK(minimum_minor>=0), max_uses INTEGER CHECK(max_uses IS NULL OR max_uses>0),
 expires_at TEXT, active INTEGER NOT NULL DEFAULT 1 CHECK(active IN(0,1)),
 CHECK(kind!='percent' OR value<=100)
) STRICT;
CREATE TABLE coupon_redemptions(
 coupon_code TEXT NOT NULL REFERENCES coupons(code), order_id TEXT NOT NULL UNIQUE REFERENCES orders(id),
 created_at TEXT NOT NULL, PRIMARY KEY(coupon_code,order_id)
) STRICT;
CREATE TABLE admin_users(id TEXT PRIMARY KEY, username TEXT NOT NULL UNIQUE, password_hash TEXT NOT NULL, enabled INTEGER NOT NULL DEFAULT 1 CHECK(enabled IN(0,1)), created_at TEXT NOT NULL) STRICT;
CREATE TABLE admin_sessions(token_hash TEXT PRIMARY KEY, admin_id TEXT NOT NULL REFERENCES admin_users(id), expires_at INTEGER NOT NULL) STRICT;
CREATE INDEX admin_sessions_expiry ON admin_sessions(expires_at);
CREATE TABLE order_status_history(
 id INTEGER PRIMARY KEY, order_id TEXT NOT NULL REFERENCES orders(id), admin_id TEXT REFERENCES admin_users(id),
 field TEXT NOT NULL CHECK(field IN('status','delivery_status','payment_status')), old_value TEXT, new_value TEXT NOT NULL,
 note TEXT NOT NULL DEFAULT '', created_at TEXT NOT NULL
) STRICT;
CREATE INDEX order_history_order ON order_status_history(order_id,id);
CREATE TABLE inventory_movements(
 id INTEGER PRIMARY KEY, product_id INTEGER NOT NULL REFERENCES products(id), order_id TEXT REFERENCES orders(id),
 admin_id TEXT REFERENCES admin_users(id), delta INTEGER, reason TEXT NOT NULL, created_at TEXT NOT NULL
) STRICT;
CREATE TABLE checkouts(
 id TEXT PRIMARY KEY, access_hash TEXT NOT NULL, status TEXT NOT NULL CHECK(status IN('started','failed','abandoned','completed')),
 order_id TEXT REFERENCES orders(id), created_at TEXT NOT NULL, updated_at TEXT NOT NULL
) STRICT;
CREATE INDEX checkouts_status_created ON checkouts(status,created_at);
CREATE TABLE settings(key TEXT PRIMARY KEY,value TEXT NOT NULL) STRICT;
INSERT INTO settings VALUES('delivery_fee_minor','0');
CREATE TRIGGER preserve_items_update BEFORE UPDATE ON order_items BEGIN SELECT RAISE(ABORT,'Order item snapshots are immutable'); END;
CREATE TRIGGER preserve_items_delete BEFORE DELETE ON order_items BEGIN SELECT RAISE(ABORT,'Order item snapshots are immutable'); END;
CREATE TRIGGER preserve_order_money BEFORE UPDATE OF subtotal_minor,discount_minor,delivery_minor,total_minor,customer_name,phone,address,instructions ON orders BEGIN SELECT RAISE(ABORT,'Order snapshots are immutable'); END;
CREATE TRIGGER preserve_history_update BEFORE UPDATE ON order_status_history BEGIN SELECT RAISE(ABORT,'History is immutable'); END;
CREATE TRIGGER preserve_history_delete BEFORE DELETE ON order_status_history BEGIN SELECT RAISE(ABORT,'History is immutable'); END;
