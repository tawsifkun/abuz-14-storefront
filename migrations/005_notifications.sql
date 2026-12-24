CREATE TABLE notification_outbox(
 id INTEGER PRIMARY KEY,
 event_key TEXT NOT NULL UNIQUE,
 kind TEXT NOT NULL,
 recipient TEXT NOT NULL CHECK(recipient IN('customer','admin')),
 order_id TEXT REFERENCES orders(id),
 product_id INTEGER REFERENCES products(id),
 contact_id TEXT,
 detail TEXT NOT NULL DEFAULT '',
 status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN('pending','sending','sent','failed','uncertain','skipped')),
 attempts INTEGER NOT NULL DEFAULT 0,
 next_attempt_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 provider_id TEXT,
 last_error TEXT NOT NULL DEFAULT '',
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 sent_at TEXT
) STRICT;
CREATE INDEX notification_due ON notification_outbox(status,next_attempt_at,id);
CREATE INDEX notification_order ON notification_outbox(order_id,id);

CREATE TABLE contact_messages(
 id TEXT PRIMARY KEY,
 name TEXT NOT NULL,
 email TEXT NOT NULL DEFAULT '',
 phone TEXT NOT NULL DEFAULT '',
 message TEXT NOT NULL,
 created_at TEXT NOT NULL
) STRICT;
CREATE INDEX contact_messages_created ON contact_messages(created_at DESC);
INSERT OR IGNORE INTO settings(key,value) VALUES('low_stock_threshold','3');

CREATE TRIGGER notify_order_customer AFTER INSERT ON order_status_history BEGIN
 INSERT OR IGNORE INTO notification_outbox(event_key,kind,recipient,order_id)
 SELECT 'history:'||NEW.id||':customer',
 CASE WHEN NEW.field='status' AND NEW.new_value='pending-confirmation' THEN 'order_confirmation'
      WHEN NEW.field='payment_status' AND NEW.new_value='paid' THEN 'payment_confirmation'
      WHEN NEW.field='payment_status' AND NEW.new_value IN('failed','cancelled') THEN 'payment_failure'
      WHEN NEW.field='status' AND NEW.new_value='preparing' THEN 'order_processing'
      WHEN NEW.field='delivery_status' AND NEW.new_value='out-for-delivery' THEN 'out_for_delivery'
      WHEN NEW.field='delivery_status' AND NEW.new_value='delivered' THEN 'delivery_confirmation' END,
 'customer',NEW.order_id
 WHERE EXISTS(SELECT 1 FROM orders WHERE id=NEW.order_id AND contact_email!='')
 AND ((NEW.field='status' AND NEW.new_value IN('pending-confirmation','preparing'))
 OR (NEW.field='payment_status' AND NEW.new_value IN('paid','failed','cancelled'))
 OR (NEW.field='delivery_status' AND NEW.new_value IN('out-for-delivery','delivered')));
END;

CREATE TRIGGER notify_order_admin AFTER INSERT ON order_status_history BEGIN
 INSERT OR IGNORE INTO notification_outbox(event_key,kind,recipient,order_id)
 SELECT 'history:'||NEW.id||':admin',
 CASE WHEN NEW.field='status' AND NEW.new_value='pending-confirmation' THEN 'new_order'
      WHEN NEW.field='payment_status' AND NEW.new_value='paid' THEN 'payment_success'
      WHEN NEW.field='payment_status' AND NEW.new_value IN('failed','cancelled') THEN 'payment_failed' END,
 'admin',NEW.order_id
 WHERE (NEW.field='status' AND NEW.new_value='pending-confirmation')
 OR (NEW.field='payment_status' AND NEW.new_value IN('paid','failed','cancelled'));
END;

CREATE TRIGGER notify_low_stock AFTER UPDATE OF quantity ON inventory
 WHEN OLD.quantity IS NOT NULL AND NEW.quantity IS NOT NULL
 AND OLD.quantity>CAST((SELECT value FROM settings WHERE key='low_stock_threshold') AS INTEGER)
 AND NEW.quantity<=CAST((SELECT value FROM settings WHERE key='low_stock_threshold') AS INTEGER)
 BEGIN
 INSERT OR IGNORE INTO notification_outbox(event_key,kind,recipient,product_id,detail)
 VALUES('stock:'||NEW.product_id||':'||NEW.updated_at,'low_stock','admin',NEW.product_id,CAST(NEW.quantity AS TEXT));
END;

CREATE TRIGGER notify_contact AFTER INSERT ON contact_messages BEGIN
 INSERT OR IGNORE INTO notification_outbox(event_key,kind,recipient,contact_id)
 VALUES('contact:'||NEW.id,'contact_message','admin',NEW.id);
END;
