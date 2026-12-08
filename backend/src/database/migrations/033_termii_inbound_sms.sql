ALTER TABLE business_communication_profiles
ADD COLUMN IF NOT EXISTS sms_inbound_number VARCHAR(16);

ALTER TABLE business_communication_channels
ADD COLUMN IF NOT EXISTS inbound_address VARCHAR(16);

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'business_channels_inbound_address_format'
  ) THEN
    ALTER TABLE business_communication_channels
    ADD CONSTRAINT business_channels_inbound_address_format
    CHECK (
      inbound_address IS NULL
      OR inbound_address ~ '^\+[1-9][0-9]{7,14}$'
    );
  END IF;
END $$;

CREATE UNIQUE INDEX IF NOT EXISTS uq_termii_sms_inbound_address
ON business_communication_channels (inbound_address)
WHERE channel = 'sms'
  AND provider = 'termii'
  AND inbound_address IS NOT NULL;
