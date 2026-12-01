import { createHash, randomBytes } from "node:crypto";
import { OAuth2Client } from "google-auth-library";
import pool from "../config/database.js";
import {
  decryptGmailRefreshToken,
  encryptGmailRefreshToken,
} from "../utils/gmail-token-encryption.js";

const STATE_TTL_MINUTES = 10;
const GMAIL_SCOPES = [
  "openid",
  "email",
  "profile",
  "https://www.googleapis.com/auth/gmail.send",
  "https://www.googleapis.com/auth/gmail.readonly",
];

function getOAuthClient() {
  const { GOOGLE_OAUTH_CLIENT_ID, GOOGLE_OAUTH_CLIENT_SECRET, GOOGLE_OAUTH_REDIRECT_URI } =
    process.env;

  if (
    !GOOGLE_OAUTH_CLIENT_ID?.trim() ||
    !GOOGLE_OAUTH_CLIENT_SECRET?.trim() ||
    !GOOGLE_OAUTH_REDIRECT_URI?.trim()
  ) {
    throw new Error("Gmail OAuth is not configured.");
  }

  return new OAuth2Client(
    GOOGLE_OAUTH_CLIENT_ID,
    GOOGLE_OAUTH_CLIENT_SECRET,
    GOOGLE_OAUTH_REDIRECT_URI,
  );
}

function hashState(state) {
  return createHash("sha256").update(state).digest("hex");
}

function validateId(value, label) {
  if (value === undefined || value === null || !/^[1-9]\d*$/.test(String(value))) {
    throw new Error(`A valid ${label} is required.`);
  }
}

export async function createBusinessGmailAuthorization(businessId, userId, db = pool) {
  validateId(businessId, "business ID");
  validateId(userId, "user ID");

  const state = randomBytes(32).toString("hex");

  const result = await db.query(
    `
      INSERT INTO business_gmail_oauth_states (
        state_hash,
        business_id,
        user_id,
        expires_at
      )
      SELECT $1, $2, $3, NOW() + INTERVAL '${STATE_TTL_MINUTES} minutes'
      FROM users
      WHERE id = $3
        AND business_id = $2
        AND role = 'owner'
        AND is_active = TRUE
      RETURNING expires_at
    `,
    [hashState(state), String(businessId), String(userId)],
  );

  if (!result.rowCount) {
    throw new Error("Business owner account could not be verified.");
  }

  const authorizationUrl = getOAuthClient().generateAuthUrl({
    access_type: "offline",
    prompt: "consent",
    include_granted_scopes: true,
    scope: GMAIL_SCOPES,
    state,
  });

  return {
    authorizationUrl,
    expiresAt: new Date(result.rows[0].expires_at).toISOString(),
  };
}

export async function completeBusinessGmailAuthorization({ code, state }, db = pool) {
  if (
    typeof code !== "string" ||
    !code.trim() ||
    typeof state !== "string" ||
    !/^[a-f0-9]{64}$/.test(state)
  ) {
    throw new Error("The Gmail authorization response is invalid or incomplete.");
  }

  const stateResult = await db.query(
    `
      UPDATE business_gmail_oauth_states s
      SET consumed_at = NOW()
      WHERE s.state_hash = $1
        AND s.expires_at > NOW()
        AND s.consumed_at IS NULL
        AND EXISTS (
          SELECT 1
          FROM users u
          WHERE u.id = s.user_id
            AND u.business_id = s.business_id
            AND u.role = 'owner'
            AND u.is_active = TRUE
        )
      RETURNING s.business_id, s.user_id
    `,
    [hashState(state)],
  );

  if (!stateResult.rowCount) {
    throw new Error("This Gmail connection session has expired or has already been used.");
  }

  const { business_id: businessId } = stateResult.rows[0];
  const oauthClient = getOAuthClient();
  const { tokens } = await oauthClient.getToken(code);

  if (!tokens.access_token) {
    throw new Error("Google did not return an access token.");
  }

  oauthClient.setCredentials(tokens);

  const profileResponse = await fetch(
    "https://gmail.googleapis.com/gmail/v1/users/me/profile",
    {
      headers: { Authorization: `Bearer ${tokens.access_token}` },
    },
  );

  if (!profileResponse.ok) {
    throw new Error("Unable to verify the authorized Gmail mailbox.");
  }

  const profile = await profileResponse.json();
  const googleEmail = String(profile.emailAddress || "").trim().toLowerCase();

  if (!googleEmail || !googleEmail.includes("@")) {
    throw new Error("Google returned an invalid Gmail address.");
  }

  let refreshToken = tokens.refresh_token;

  if (!refreshToken) {
    const existing = await db.query(
      `
        SELECT
          refresh_token_ciphertext,
          refresh_token_iv,
          refresh_token_auth_tag,
          encryption_key_version
        FROM business_gmail_connections
        WHERE business_id = $1
          AND LOWER(google_email) = $2
      `,
      [businessId, googleEmail],
    );

    if (!existing.rowCount) {
      throw new Error(
        "Google did not provide a refresh token. Disconnect the existing Google authorization and try again.",
      );
    }

    refreshToken = decryptGmailRefreshToken({
      refreshTokenCiphertext: existing.rows[0].refresh_token_ciphertext,
      refreshTokenIv: existing.rows[0].refresh_token_iv,
      refreshTokenAuthTag: existing.rows[0].refresh_token_auth_tag,
      encryptionKeyVersion: Number(existing.rows[0].encryption_key_version),
    });
  }

  const encrypted = encryptGmailRefreshToken(refreshToken);
  const client = await db.connect();

  try {
    await client.query("BEGIN");

    const channelResult = await client.query(
      `
        INSERT INTO business_communication_channels (
          business_id,
          channel,
          provider,
          display_name,
          address,
          connection_status,
          is_active,
          verified_at,
          metadata
        )
        VALUES ($1, 'email', 'google_gmail', $2, $3, 'connected', TRUE, NOW(), $4)
        ON CONFLICT (business_id, channel, provider, address)
        DO UPDATE SET
          display_name = EXCLUDED.display_name,
          connection_status = 'connected',
          is_active = TRUE,
          verified_at = NOW(),
          updated_at = NOW()
        RETURNING id
      `,
      [
        businessId,
        googleEmail,
        googleEmail,
        JSON.stringify({ provider: "google_gmail" }),
      ],
    );

    await client.query(
      `
        UPDATE business_communication_channels
        SET connection_status = 'disconnected',
            is_active = FALSE,
            updated_at = NOW()
        WHERE business_id = $1
          AND channel = 'email'
          AND provider = 'google_gmail'
          AND id <> $2
      `,
      [businessId, channelResult.rows[0].id],
    );

    await client.query(
      `
        INSERT INTO business_gmail_connections (
          business_id,
          channel_connection_id,
          google_email,
          refresh_token_ciphertext,
          refresh_token_iv,
          refresh_token_auth_tag,
          encryption_key_version,
          history_id
        )
        VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
        ON CONFLICT (business_id)
        DO UPDATE SET
          channel_connection_id = EXCLUDED.channel_connection_id,
          google_email = EXCLUDED.google_email,
          refresh_token_ciphertext = EXCLUDED.refresh_token_ciphertext,
          refresh_token_iv = EXCLUDED.refresh_token_iv,
          refresh_token_auth_tag = EXCLUDED.refresh_token_auth_tag,
          encryption_key_version = EXCLUDED.encryption_key_version,
          history_id = EXCLUDED.history_id,
          last_sync_at = NULL,
          last_sync_error = NULL,
          sync_started_at = NULL,
          updated_at = NOW()
      `,
      [
        businessId,
        channelResult.rows[0].id,
        googleEmail,
        encrypted.refreshTokenCiphertext,
        encrypted.refreshTokenIv,
        encrypted.refreshTokenAuthTag,
        encrypted.encryptionKeyVersion,
        profile.historyId || null,
      ],
    );

    await client.query("COMMIT");

    return { email: googleEmail };
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

export async function getBusinessGmailConnection(businessId, db = pool) {
  validateId(businessId, "business ID");

  const result = await db.query(
    `
      SELECT
        c.google_email,
        c.last_sync_at,
        c.last_sync_error,
        ch.connection_status,
        ch.is_active
      FROM business_gmail_connections c
      JOIN business_communication_channels ch
        ON ch.business_id = c.business_id
       AND ch.id = c.channel_connection_id
      WHERE c.business_id = $1
      LIMIT 1
    `,
    [String(businessId)],
  );

  if (!result.rowCount) {
    return { connected: false, email: null, lastSyncAt: null, lastSyncError: null };
  }

  const row = result.rows[0];

  return {
    connected: row.connection_status === "connected" && row.is_active === true,
    email: row.google_email,
    lastSyncAt: row.last_sync_at,
    lastSyncError: row.last_sync_error,
  };
}

export async function disconnectBusinessGmail(businessId, db = pool) {
  validateId(businessId, "business ID");

  const client = await db.connect();

  try {
    await client.query("BEGIN");

    const result = await client.query(
      `
        DELETE FROM business_gmail_connections
        WHERE business_id = $1
        RETURNING channel_connection_id
      `,
      [String(businessId)],
    );

    if (result.rowCount) {
      await client.query(
        `
          UPDATE business_communication_channels
          SET connection_status = 'disconnected',
              is_active = FALSE,
              updated_at = NOW()
          WHERE business_id = $1
            AND id = $2
            AND provider = 'google_gmail'
        `,
        [String(businessId), result.rows[0].channel_connection_id],
      );
    }

    await client.query("COMMIT");
    return { disconnected: result.rowCount > 0 };
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}


function createGmailDeliveryError(message, outcome, cause) {
  const error = new Error(message);
  error.deliveryOutcome = outcome;
  if (cause) error.cause = cause;
  return error;
}

function isValidGmailRecipient(value) {
  return typeof value === "string" &&
    /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.trim()) &&
    !/[\r\n]/.test(value);
}

function encodeMimeSubject(subject) {
  return `=?UTF-8?B?${Buffer.from(subject, "utf8").toString("base64")}?=`;
}

function wrapBase64(value) {
  return value.match(/.{1,76}/g)?.join("\r\n") || "";
}

export async function sendBusinessGmailEmail({
  businessId,
  to,
  subject,
  body,
}) {
  if (!/^[1-9]\d*$/.test(String(businessId ?? ""))) {
    throw createGmailDeliveryError(
      "A valid business is required for Gmail delivery.",
      "rejected",
    );
  }

  if (
    !isValidGmailRecipient(to) ||
    typeof subject !== "string" ||
    !subject.trim() ||
    /[\r\n]/.test(subject) ||
    typeof body !== "string" ||
    !body.trim()
  ) {
    throw createGmailDeliveryError(
      "The email recipient, subject, or message body is invalid.",
      "rejected",
    );
  }

  const connectionResult = await pool.query(
    `
      SELECT
        c.google_email,
        c.refresh_token_ciphertext,
        c.refresh_token_iv,
        c.refresh_token_auth_tag,
        c.encryption_key_version
      FROM business_gmail_connections c
      JOIN business_communication_channels ch
        ON ch.business_id = c.business_id
       AND ch.id = c.channel_connection_id
      WHERE c.business_id = $1
        AND ch.provider = 'google_gmail'
        AND ch.channel = 'email'
        AND ch.connection_status = 'connected'
        AND ch.is_active = TRUE
      LIMIT 1
    `,
    [String(businessId)],
  );

  if (!connectionResult.rowCount) {
    throw createGmailDeliveryError(
      "Connect a Gmail mailbox in Communication Settings before sending business email.",
      "rejected",
    );
  }

  const connection = connectionResult.rows[0];
  const refreshToken = decryptGmailRefreshToken({
    refreshTokenCiphertext: connection.refresh_token_ciphertext,
    refreshTokenIv: connection.refresh_token_iv,
    refreshTokenAuthTag: connection.refresh_token_auth_tag,
    encryptionKeyVersion: Number(connection.encryption_key_version),
  });

  const oauthClient = getOAuthClient();
  oauthClient.setCredentials({ refresh_token: refreshToken });

  let accessToken;
  try {
    const tokenResult = await oauthClient.getAccessToken();
    accessToken = typeof tokenResult === "string"
      ? tokenResult
      : tokenResult?.token;
  } catch (cause) {
    throw createGmailDeliveryError(
      "Beevo could not refresh the connected Gmail authorization. Reconnect the mailbox in Communication Settings.",
      "rejected",
      cause,
    );
  }

  if (!accessToken) {
    throw createGmailDeliveryError(
      "Google did not provide an access token for the connected mailbox.",
      "rejected",
    );
  }

  const mimeMessage = [
    `To: ${to.trim()}`,
    `Subject: ${encodeMimeSubject(subject.trim())}`,
    "MIME-Version: 1.0",
    "Content-Type: text/plain; charset=UTF-8",
    "Content-Transfer-Encoding: base64",
    "",
    wrapBase64(Buffer.from(body, "utf8").toString("base64")),
  ].join("\r\n");

  let response;
  try {
    response = await fetch(
      "https://gmail.googleapis.com/gmail/v1/users/me/messages/send",
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${accessToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          raw: Buffer.from(mimeMessage, "utf8").toString("base64url"),
        }),
      },
    );
  } catch (cause) {
    throw createGmailDeliveryError(
      "The Gmail delivery outcome could not be confirmed.",
      "unknown",
      cause,
    );
  }

  if (!response.ok) {
    const definiteRejection = response.status >= 400 && response.status < 500;
    throw createGmailDeliveryError(
      definiteRejection
        ? "Gmail rejected the email delivery request. Check the connected mailbox and try again."
        : "The Gmail delivery outcome could not be confirmed.",
      definiteRejection ? "rejected" : "unknown",
    );
  }

  let result;
  try {
    result = await response.json();
  } catch (cause) {
    throw createGmailDeliveryError(
      "Gmail accepted the request but Beevo could not confirm its message ID.",
      "unknown",
      cause,
    );
  }

  if (!result?.id) {
    throw createGmailDeliveryError(
      "Gmail did not return a message ID; delivery outcome is unknown.",
      "unknown",
    );
  }

  return {
    provider: "gmail",
    providerMessageId: result.id,
  };
}
