-- Gmail mailbox connections are isolated per business.
-- OAuth refresh tokens are encrypted by the application before storage.

CREATE TABLE business_gmail_connections (
    id BIGSERIAL PRIMARY KEY,
    business_id BIGINT NOT NULL
        REFERENCES businesses(id) ON DELETE CASCADE,
    channel_connection_id BIGINT NOT NULL,
    google_email VARCHAR(320) NOT NULL,
    refresh_token_ciphertext TEXT NOT NULL,
    refresh_token_iv VARCHAR(100) NOT NULL,
    refresh_token_auth_tag VARCHAR(100) NOT NULL,
    encryption_key_version SMALLINT NOT NULL DEFAULT 1
        CHECK (encryption_key_version > 0),
    history_id VARCHAR(100),
    last_sync_at TIMESTAMPTZ,
    last_sync_error VARCHAR(500),
    sync_started_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT business_gmail_connections_channel_fk
        FOREIGN KEY (business_id, channel_connection_id)
        REFERENCES business_communication_channels (business_id, id)
        ON DELETE CASCADE,

    CONSTRAINT business_gmail_connections_business_unique
        UNIQUE (business_id),

    CONSTRAINT business_gmail_connections_channel_unique
        UNIQUE (channel_connection_id)
);

CREATE TABLE business_gmail_oauth_states (
    state_hash CHAR(64) PRIMARY KEY,
    business_id BIGINT NOT NULL
        REFERENCES businesses(id) ON DELETE CASCADE,
    user_id BIGINT NOT NULL
        REFERENCES users(id) ON DELETE CASCADE,
    redirect_path VARCHAR(500) NOT NULL DEFAULT '/app/communication/settings',
    expires_at TIMESTAMPTZ NOT NULL,
    consumed_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_business_gmail_oauth_states_expiry
    ON business_gmail_oauth_states (expires_at)
    WHERE consumed_at IS NULL;

CREATE INDEX idx_business_gmail_connections_sync
    ON business_gmail_connections (last_sync_at);
