-- Idempotency key for customers created by offline-capable clients.
ALTER TABLE customers
  ADD COLUMN IF NOT EXISTS client_request_id UUID;

CREATE UNIQUE INDEX IF NOT EXISTS customers_business_client_request_uidx
  ON customers (business_id, client_request_id)
  WHERE client_request_id IS NOT NULL;
