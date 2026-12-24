CREATE TABLE abuse_counters(key TEXT PRIMARY KEY,hits INTEGER NOT NULL,expires_at INTEGER NOT NULL) STRICT;
CREATE INDEX abuse_counters_expiry ON abuse_counters(expires_at);
CREATE TABLE abuse_events(id INTEGER PRIMARY KEY,actor_hash TEXT NOT NULL,event TEXT NOT NULL,created_at TEXT NOT NULL) STRICT;
CREATE INDEX abuse_events_created ON abuse_events(created_at);
CREATE TABLE order_guard(fingerprint TEXT PRIMARY KEY,created_at INTEGER NOT NULL) STRICT;
CREATE INDEX order_guard_created ON order_guard(created_at);
CREATE INDEX orders_phone_velocity ON orders(phone,created_at);
