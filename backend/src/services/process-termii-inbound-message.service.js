import pool from "../config/database.js";

const normalizePhone = (value) => {
  const digits = String(value ?? "").replace(/\D/g, "");
  if (digits.length < 8 || digits.length > 15 || digits.startsWith("0")) {
    return null;
  }

  return `+${digits}`;
};

const finishEvent = async (client, id, result) => {
  await client.query(
    `UPDATE termii_webhook_events
     SET processing_result = $2, processed_at = NOW()
     WHERE id = $1`,
    [id, result],
  );
};

export const processTermiiInboundMessage = async ({
  eventFingerprint,
  event,
}) => {
  if (!eventFingerprint || !event || String(event.type || "").toLowerCase() !== "inbound") {
    return { result: "ignored", reason: "invalid_event" };
  }

  const providerMessageId = String(event.message_id ?? event.id ?? "").trim();
  const receiver = normalizePhone(event.receiver);
  const sender = normalizePhone(event.sender);
  const body = typeof event.message === "string" ? event.message.trim() : "";
  const status = String(event.status ?? "").trim().toLowerCase();

  if (!providerMessageId || !receiver || !sender || !body || status !== "received") {
    return { result: "ignored", reason: "invalid_inbound_payload" };
  }

  const db = await pool.connect();

  try {
    await db.query("BEGIN");

    await db.query(
      "SELECT pg_advisory_xact_lock(hashtext($1))",
      [`termii:inbound:${providerMessageId}`],
    );

    const inserted = await db.query(
      `INSERT INTO termii_webhook_events (
         event_fingerprint,
         provider_message_id,
         event_status,
         processing_result
       )
       VALUES ($1, $2, $3, 'received')
       ON CONFLICT (event_fingerprint) DO NOTHING
       RETURNING id`,
      [eventFingerprint, providerMessageId, `INBOUND:${event.status}`],
    );

    let eventRow = inserted.rows[0];

    if (!eventRow) {
      const existing = await db.query(
        `SELECT id, processing_result
         FROM termii_webhook_events
         WHERE event_fingerprint = $1
         FOR UPDATE`,
        [eventFingerprint],
      );

      eventRow = existing.rows[0];

      if (!eventRow || eventRow.processing_result !== "unmatched") {
        await db.query("COMMIT");
        return { result: "duplicate" };
      }
    }

    const channelResult = await db.query(
      `SELECT id, business_id
       FROM business_communication_channels
       WHERE channel = 'sms'
         AND provider = 'termii'
         AND inbound_address = $1
         AND connection_status = 'connected'
         AND is_active = TRUE
       LIMIT 1
       FOR UPDATE`,
      [receiver],
    );

    const channel = channelResult.rows[0];

    if (!channel) {
      await finishEvent(db, eventRow.id, "unmatched");
      await db.query("COMMIT");
      return { result: "unmatched" };
    }

    const conversationResult = await db.query(
      `INSERT INTO business_conversations (
         business_id,
         channel_connection_id,
         contact_identifier,
         contact_display_name,
         classification_status,
         conversation_status,
         last_message_at
       )
       VALUES ($1, $2, $3, $3, 'unclassified', 'open', NOW())
       ON CONFLICT (
         business_id,
         channel_connection_id,
         contact_identifier
       )
       DO UPDATE SET
         last_message_at = NOW(),
         updated_at = NOW()
       RETURNING id, classification_status`,
      [channel.business_id, channel.id, sender],
    );

    const conversation = conversationResult.rows[0];

    if (conversation.classification_status === "excluded") {
      await db.query(
        `UPDATE business_conversations
         SET last_message_at = NOW(), updated_at = NOW()
         WHERE id = $1`,
        [conversation.id],
      );

      await finishEvent(db, eventRow.id, "ignored");
      await db.query("COMMIT");
      return { result: "ignored", reason: "excluded_conversation" };
    }

    const receivedAt = event.received_at
      ? new Date(event.received_at)
      : new Date();

    const validReceivedAt = Number.isNaN(receivedAt.getTime())
      ? new Date()
      : receivedAt;

    if (conversation.classification_status === "unclassified") {
      await db.query(
        `INSERT INTO pending_conversation_messages (
           business_id,
           conversation_id,
           channel_connection_id,
           provider_message_id,
           message_type,
           body,
           received_at
         )
         VALUES ($1, $2, $3, $4, 'text', $5, $6)
         ON CONFLICT (channel_connection_id, provider_message_id)
         DO NOTHING`,
        [
          channel.business_id,
          conversation.id,
          channel.id,
          providerMessageId,
          body,
          validReceivedAt,
        ],
      );
    } else {
      await db.query(
        `INSERT INTO conversation_messages (
           business_id,
           conversation_id,
           channel_connection_id,
           direction,
           provider_message_id,
           message_type,
           body,
           delivery_status,
           received_at,
           metadata
         )
         VALUES ($1, $2, $3, 'inbound', $4, 'text', $5, 'received', $6, $7)
         ON CONFLICT (channel_connection_id, provider_message_id)
         DO NOTHING`,
        [
          channel.business_id,
          conversation.id,
          channel.id,
          providerMessageId,
          body,
          validReceivedAt,
          JSON.stringify({ provider: "termii", receiver, sender }),
        ],
      );
    }

    await db.query(
      `UPDATE business_conversations
       SET last_message_at = $2, updated_at = NOW()
       WHERE id = $1`,
      [conversation.id, validReceivedAt],
    );

    await finishEvent(db, eventRow.id, "matched");
    await db.query("COMMIT");

    return {
      result: "matched",
      conversationId: conversation.id,
      classificationStatus: conversation.classification_status,
    };
  } catch (error) {
    await db.query("ROLLBACK");
    throw error;
  } finally {
    db.release();
  }
};

export default processTermiiInboundMessage;
