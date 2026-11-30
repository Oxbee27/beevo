-- Platform-managed communication pricing.
-- All monetary values are integer NGN kobo. New rates remain disabled.

ALTER TABLE communication_channel_rates
  ADD COLUMN IF NOT EXISTS provider_rate_kobo BIGINT,
  ADD COLUMN IF NOT EXISTS markup_kobo BIGINT NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS updated_by BIGINT;

UPDATE communication_channel_rates
SET provider_rate_kobo = rate_kobo
WHERE provider_rate_kobo IS NULL
  AND rate_kobo IS NOT NULL;

ALTER TABLE communication_channel_rates
  ADD CONSTRAINT communication_channel_rates_provider_rate_check
    CHECK (provider_rate_kobo IS NULL OR provider_rate_kobo > 0),
  ADD CONSTRAINT communication_channel_rates_markup_check
    CHECK (markup_kobo >= 0);

ALTER TABLE follow_up_messages
  ADD COLUMN IF NOT EXISTS whatsapp_category VARCHAR(20);

ALTER TABLE follow_up_messages
  ADD CONSTRAINT follow_up_messages_whatsapp_category_check
  CHECK (
    whatsapp_category IS NULL
    OR whatsapp_category IN ('marketing', 'utility', 'authentication')
  );

ALTER TABLE wallet_reservations
  ADD COLUMN IF NOT EXISTS rate_category VARCHAR(20);

ALTER TABLE wallet_reservations
  ADD CONSTRAINT wallet_reservations_rate_category_check
  CHECK (
    rate_category IS NULL
    OR rate_category IN ('marketing', 'utility', 'authentication')
  );

CREATE TABLE IF NOT EXISTS communication_whatsapp_category_rates (
  category VARCHAR(20) PRIMARY KEY
    CHECK (category IN ('marketing', 'utility', 'authentication')),
  provider_rate_kobo BIGINT
    CHECK (provider_rate_kobo IS NULL OR provider_rate_kobo > 0),
  markup_kobo BIGINT NOT NULL DEFAULT 0
    CHECK (markup_kobo >= 0),
  rate_kobo BIGINT
    CHECK (rate_kobo IS NULL OR rate_kobo > 0),
  enabled BOOLEAN NOT NULL DEFAULT FALSE,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_by BIGINT,
  CONSTRAINT communication_whatsapp_category_rate_enabled_check
    CHECK (
      enabled = FALSE
      OR (
        provider_rate_kobo IS NOT NULL
        AND rate_kobo IS NOT NULL
        AND rate_kobo = provider_rate_kobo + markup_kobo
      )
    )
);

INSERT INTO communication_whatsapp_category_rates (category)
VALUES ('marketing'), ('utility'), ('authentication')
ON CONFLICT (category) DO NOTHING;

CREATE TABLE IF NOT EXISTS communication_pricing_audit (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  channel VARCHAR(20) NOT NULL
    CHECK (channel IN ('email', 'sms', 'whatsapp')),
  category VARCHAR(20),
  before_state JSONB,
  after_state JSONB NOT NULL,
  changed_by BIGINT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS communication_pricing_audit_created_idx
  ON communication_pricing_audit (created_at DESC, id DESC);
