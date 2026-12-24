ALTER TABLE products ADD COLUMN archived INTEGER NOT NULL DEFAULT 0 CHECK(archived IN(0,1));
CREATE TABLE image_uploads(id TEXT PRIMARY KEY,mime TEXT NOT NULL,data BLOB NOT NULL,created_at TEXT NOT NULL) STRICT;
CREATE TABLE admin_audit(id INTEGER PRIMARY KEY,admin_id TEXT REFERENCES admin_users(id),action TEXT NOT NULL,target TEXT NOT NULL,details TEXT NOT NULL DEFAULT '{}',created_at TEXT NOT NULL) STRICT;
CREATE INDEX audit_created ON admin_audit(created_at DESC);
CREATE TRIGGER audit_immutable_update BEFORE UPDATE ON admin_audit BEGIN SELECT RAISE(ABORT,'Audit records are immutable'); END;
CREATE TRIGGER audit_immutable_delete BEFORE DELETE ON admin_audit BEGIN SELECT RAISE(ABORT,'Audit records are immutable'); END;
CREATE INDEX orders_delivery_created ON orders(delivery_status,created_at DESC);
