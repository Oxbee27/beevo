ALTER TABLE business_communication_profiles
  ADD COLUMN email_resend_domain_id VARCHAR(100),
  ADD COLUMN email_domain VARCHAR(255),
  ADD COLUMN email_domain_records JSONB,
  ADD COLUMN email_domain_provider_status VARCHAR(30);

CREATE UNIQUE INDEX business_communication_profiles_email_domain_unique
  ON business_communication_profiles (LOWER(email_domain))
  WHERE email_domain IS NOT NULL;

CREATE UNIQUE INDEX business_communication_profiles_resend_domain_id_unique
  ON business_communication_profiles (email_resend_domain_id)
  WHERE email_resend_domain_id IS NOT NULL;
