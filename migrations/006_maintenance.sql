CREATE INDEX IF NOT EXISTS checkout_status_updated ON checkouts(status,updated_at);
CREATE INDEX IF NOT EXISTS payment_state_updated ON payment_attempts(state,updated_at);
CREATE INDEX IF NOT EXISTS notification_status ON notification_outbox(status);
