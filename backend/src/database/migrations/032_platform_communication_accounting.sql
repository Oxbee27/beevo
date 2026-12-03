-- Platform communication accounting.
-- Monetary amounts are NGN kobo.
-- Historical reservations deliberately retain NULL provider-cost snapshots.

ALTER TABLE wallet_reservations
  ADD COLUMN IF NOT EXISTS provider_unit_rate_kobo BIGINT,
  ADD COLUMN IF NOT EXISTS markup_unit_rate_kobo BIGINT;

ALTER TABLE wallet_reservations
  ADD CONSTRAINT wallet_reservations_provider_unit_rate_check
    CHECK (
      provider_unit_rate_kobo IS NULL
      OR provider_unit_rate_kobo > 0
    ),
  ADD CONSTRAINT wallet_reservations_markup_unit_rate_check
    CHECK (
      markup_unit_rate_kobo IS NULL
      OR markup_unit_rate_kobo >= 0
    );

CREATE TABLE IF NOT EXISTS platform_communication_ledger (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,

  reservation_id BIGINT NOT NULL UNIQUE
    REFERENCES wallet_reservations(id) ON DELETE RESTRICT,

  wallet_transaction_id BIGINT NOT NULL UNIQUE
    REFERENCES wallet_transactions(id) ON DELETE RESTRICT,

  business_id BIGINT NOT NULL
    REFERENCES businesses(id) ON DELETE RESTRICT,

  channel VARCHAR(20) NOT NULL
    CHECK (channel IN ('email', 'sms', 'whatsapp')),

  unit_count INTEGER NOT NULL
    CHECK (unit_count > 0),

  gross_revenue_kobo BIGINT NOT NULL
    CHECK (gross_revenue_kobo >= 0),

  estimated_provider_cost_kobo BIGINT
    CHECK (
      estimated_provider_cost_kobo IS NULL
      OR estimated_provider_cost_kobo >= 0
    ),

  estimated_gross_margin_kobo BIGINT,

  cost_basis VARCHAR(30) NOT NULL
    CHECK (cost_basis IN ('configured_rate', 'unavailable')),

  metadata JSONB NOT NULL DEFAULT '{}'::JSONB,

  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

  CONSTRAINT platform_communication_ledger_cost_consistency
    CHECK (
      (
        cost_basis = 'unavailable'
        AND estimated_provider_cost_kobo IS NULL
        AND estimated_gross_margin_kobo IS NULL
      )
      OR
      (
        cost_basis = 'configured_rate'
        AND estimated_provider_cost_kobo IS NOT NULL
        AND estimated_gross_margin_kobo IS NOT NULL
      )
    )
);

CREATE INDEX IF NOT EXISTS platform_communication_ledger_created_idx
  ON platform_communication_ledger (created_at DESC);

CREATE INDEX IF NOT EXISTS platform_communication_ledger_business_idx
  ON platform_communication_ledger (business_id, created_at DESC);

-- Platform communication accounting is an immutable audit ledger.
CREATE OR REPLACE FUNCTION prevent_platform_communication_ledger_mutation()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  RAISE EXCEPTION 'Platform communication accounting records are append-only.'
    USING ERRCODE = '55000';
END;
$$;

DROP TRIGGER IF EXISTS platform_communication_ledger_no_row_mutation
  ON platform_communication_ledger;

CREATE TRIGGER platform_communication_ledger_no_row_mutation
  BEFORE UPDATE OR DELETE ON platform_communication_ledger
  FOR EACH ROW
  EXECUTE FUNCTION prevent_platform_communication_ledger_mutation();

DROP TRIGGER IF EXISTS platform_communication_ledger_no_truncate
  ON platform_communication_ledger;

CREATE TRIGGER platform_communication_ledger_no_truncate
  BEFORE TRUNCATE ON platform_communication_ledger
  FOR EACH STATEMENT
  EXECUTE FUNCTION prevent_platform_communication_ledger_mutation();
