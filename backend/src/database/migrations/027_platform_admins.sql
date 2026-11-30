-- Platform administration is independent of business-level roles.
CREATE TABLE platform_admins (
    user_id BIGINT PRIMARY KEY
        REFERENCES users(id) ON DELETE CASCADE,
    granted_by BIGINT
        REFERENCES users(id) ON DELETE SET NULL,
    reason TEXT,
    granted_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    revoked_at TIMESTAMPTZ,
    CONSTRAINT platform_admins_revocation_check
        CHECK (revoked_at IS NULL OR revoked_at >= granted_at)
);

CREATE INDEX platform_admins_active_idx
    ON platform_admins (user_id)
    WHERE revoked_at IS NULL;
