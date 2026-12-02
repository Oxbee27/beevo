import { OAuth2Client } from "google-auth-library";
import pool from "../config/database.js";
import { decryptGmailRefreshToken } from "../utils/gmail-token-encryption.js";
import { processBusinessGmailInboundMessage } from "./process-business-gmail-inbound-message.service.js";

const GMAIL_API = "https://gmail.googleapis.com/gmail/v1/users/me";
const SYNC_INTERVAL_MINUTES = 1;
const STALE_LOCK_MINUTES = 10;

function decodeBase64Url(value) {
  if (!value) return "";
  return Buffer.from(
    value.replace(/-/g, "+").replace(/_/g, "/"),
    "base64",
  ).toString("utf8");
}

function decodeHtml(value) {
  return value
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, " ")
    .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, " ")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/(p|div|li|h[1-6])>/gi, "\n")
    .replace(/<[^>]*>/g, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

function collectMimeBodies(part, result = { plain: "", html: "" }) {
  if (!part || typeof part !== "object") return result;

  const mimeType = String(part.mimeType || "").toLowerCase();
  const data = part.body?.data;

  if (data && mimeType === "text/plain" && !result.plain) {
    result.plain = decodeBase64Url(data);
  } else if (data && mimeType === "text/html" && !result.html) {
    result.html = decodeHtml(decodeBase64Url(data));
  }

  for (const child of part.parts || []) {
    collectMimeBodies(child, result);
  }

  return result;
}

function parseSender(value) {
  if (typeof value !== "string" || /[\r\n]/.test(value)) return null;

  const match = value.match(/^(?:"?([^"<]*)"?\s*)?<([^<>]+)>$/);
  const email = (match?.[2] || value).trim().toLowerCase();

  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return null;

  return {
    email,
    name: match?.[1]?.trim().replace(/^"|"$/g, "") || null,
  };
}

function getHeader(headers, name) {
  return headers?.find(
    (header) => String(header.name).toLowerCase() === name.toLowerCase(),
  )?.value || null;
}

async function getAccessToken(connection) {
  const refreshToken = decryptGmailRefreshToken({
    refreshTokenCiphertext: connection.refresh_token_ciphertext,
    refreshTokenIv: connection.refresh_token_iv,
    refreshTokenAuthTag: connection.refresh_token_auth_tag,
    encryptionKeyVersion: Number(connection.encryption_key_version),
  });

  const oauth = new OAuth2Client(
    process.env.GOOGLE_OAUTH_CLIENT_ID,
    process.env.GOOGLE_OAUTH_CLIENT_SECRET,
    process.env.GOOGLE_OAUTH_REDIRECT_URI,
  );

  oauth.setCredentials({ refresh_token: refreshToken });

  const tokenResult = await oauth.getAccessToken();
  const accessToken = typeof tokenResult === "string"
    ? tokenResult
    : tokenResult?.token;

  if (!accessToken) throw new Error("Gmail access token refresh failed.");

  return accessToken;
}

async function gmailRequest(accessToken, path, { notFoundIsNull = false } = {}) {
  let response;

  try {
    response = await fetch(`${GMAIL_API}/${path}`, {
      headers: { Authorization: `Bearer ${accessToken}` },
    });
  } catch {
    throw new Error("Gmail could not be reached during mailbox synchronization.");
  }

  if (!response.ok) {
    if (response.status === 404) {
      if (notFoundIsNull) return null;
      throw new Error(
        "The Gmail history cursor has expired. Reconnect the mailbox to resume synchronization.",
      );
    }

    if (response.status === 401 || response.status === 403) {
      throw new Error(
        "Gmail authorization failed. Reconnect the mailbox in Communication Settings.",
      );
    }

    throw new Error(`Gmail synchronization request failed (${response.status}).`);
  }

  return response.json();
}

async function fetchMessage(accessToken, messageId) {
  const result = await gmailRequest(
    accessToken,
    `messages/${encodeURIComponent(messageId)}?format=full`,
    { notFoundIsNull: true },
  );

  if (!result) return null;

  const headers = result.payload?.headers || [];
  const sender = parseSender(getHeader(headers, "From"));
  const labels = new Set(result.labelIds || []);

  if (
    !sender ||
    !labels.has("INBOX") ||
    labels.has("SENT") ||
    labels.has("DRAFT") ||
    labels.has("SPAM") ||
    labels.has("TRASH")
  ) {
    return null;
  }

  const bodies = collectMimeBodies(result.payload);
  const body = bodies.plain || bodies.html || null;
  const subject = getHeader(headers, "Subject");
  const receivedAt = result.internalDate
    ? new Date(Number(result.internalDate))
    : new Date();

  return {
    sender,
    subject,
    body,
    receivedAt,
    providerMessageId: result.id,
    threadId: result.threadId || null,
    messageType: body ? "text" : "other",
  };
}

async function syncConnection(connection) {
  const accessToken = await getAccessToken(connection);
  let pageToken = null;
  let latestHistoryId = connection.history_id;
  const messageIds = new Set();

  do {
    const params = new URLSearchParams({
      startHistoryId: String(connection.history_id),
      historyTypes: "messageAdded",
      labelId: "INBOX",
      maxResults: "100",
    });

    if (pageToken) params.set("pageToken", pageToken);

    const history = await gmailRequest(
      accessToken,
      `history?${params.toString()}`,
    );

    if (history.historyId) latestHistoryId = history.historyId;

    for (const entry of history.history || []) {
      for (const added of entry.messagesAdded || []) {
        if (added.message?.id) messageIds.add(added.message.id);
      }
    }

    pageToken = history.nextPageToken || null;
  } while (pageToken);

  let processed = 0;
  let stored = 0;
  let ignored = 0;

  for (const messageId of messageIds) {
    const message = await fetchMessage(accessToken, messageId);

    if (!message) {
      ignored += 1;
      continue;
    }

    if (
      message.sender.email.toLowerCase() ===
      connection.google_email.toLowerCase()
    ) {
      ignored += 1;
      continue;
    }

    const result = await processBusinessGmailInboundMessage({
      businessId: connection.business_id,
      channelConnectionId: connection.channel_connection_id,
      senderEmail: message.sender.email,
      senderDisplayName: message.sender.name,
      providerMessageId: message.providerMessageId,
      subject: message.subject,
      body: message.body,
      messageType: message.messageType,
      receivedAt: message.receivedAt,
      metadata: {
        provider: "google_gmail",
        threadId: message.threadId,
      },
    });

    if (!result.processed && result.reason === "channel_not_connected") {
      throw new Error("The connected Gmail channel is no longer active.");
    }

    processed += 1;
    if (result.stored) stored += 1;
  }

  if (latestHistoryId) {
    const cursorResult = await pool.query(
      `UPDATE business_gmail_connections
       SET history_id = $2,
           last_sync_at = NOW(),
           last_sync_error = NULL,
           sync_started_at = NULL,
           updated_at = NOW()
       WHERE id = $1
         AND history_id = $3
         AND sync_started_at = $4`,
      [
        connection.id,
        latestHistoryId,
        connection.history_id,
        connection.sync_started_at,
      ],
    );

    if (cursorResult.rowCount !== 1) {
      throw new Error(
        "Gmail synchronization lease expired before the cursor could be saved.",
      );
    }
  } else {
    throw new Error("Gmail did not return a valid history cursor.");
  }

  return { processed, stored, ignored };
}

export async function processDueBusinessGmailSyncs({ batchSize = 5 } = {}) {
  const limit = Math.max(1, Math.min(20, Number(batchSize) || 5));
  const claimClient = await pool.connect();
  let connections = [];

  try {
    await claimClient.query("BEGIN");

    const result = await claimClient.query(
      `WITH due AS (
         SELECT c.id
         FROM business_gmail_connections c
         JOIN business_communication_channels ch
           ON ch.business_id = c.business_id
          AND ch.id = c.channel_connection_id
         WHERE ch.connection_status = 'connected'
           AND ch.is_active = TRUE
           AND c.history_id IS NOT NULL
           AND (
             c.sync_started_at IS NULL
             OR c.sync_started_at < NOW() - INTERVAL '${STALE_LOCK_MINUTES} minutes'
           )
           AND (
             c.last_sync_at IS NULL
             OR c.last_sync_at < NOW() - INTERVAL '${SYNC_INTERVAL_MINUTES} minutes'
           )
         ORDER BY c.last_sync_at NULLS FIRST, c.id
         LIMIT $1
         FOR UPDATE OF c SKIP LOCKED
       )
       UPDATE business_gmail_connections c
       SET sync_started_at = NOW(),
           updated_at = NOW()
       FROM due
       WHERE c.id = due.id
       RETURNING
         c.id,
         c.business_id,
         c.channel_connection_id,
         c.google_email,
         c.history_id,
         c.refresh_token_ciphertext,
         c.refresh_token_iv,
         c.refresh_token_auth_tag,
         c.encryption_key_version,
         c.sync_started_at::text AS sync_started_at`,
      [limit],
    );

    connections = result.rows;
    await claimClient.query("COMMIT");
  } catch (error) {
    await claimClient.query("ROLLBACK").catch(() => {});
    throw error;
  } finally {
    claimClient.release();
  }

  const summary = { processed: 0, stored: 0, ignored: 0, failed: 0 };

  for (const connection of connections) {
    try {
      const result = await syncConnection(connection);
      summary.processed += result.processed;
      summary.stored += result.stored;
      summary.ignored += result.ignored;
    } catch (error) {
      summary.failed += 1;

      await pool.query(
        `UPDATE business_gmail_connections
         SET last_sync_error = $2,
             sync_started_at = NULL,
             updated_at = NOW()
         WHERE id = $1
           AND sync_started_at = $3`,
        [
          connection.id,
          String(error.message || "Gmail synchronization failed.").slice(0, 500),
          connection.sync_started_at,
        ],
      );
    }
  }

  summary.connections = connections.length;
  return summary;
}
