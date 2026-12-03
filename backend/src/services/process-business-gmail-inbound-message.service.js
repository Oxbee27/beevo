import pool from "../config/database.js";

const MESSAGE_TYPES = new Set(["text", "other"]);

function validDate(value) {
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

function validEmail(value) {
  return typeof value === "string" &&
    /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.trim()) &&
    !/[\r\n]/.test(value);
}

export async function processBusinessGmailInboundMessage({
  businessId,
  channelConnectionId,
  senderEmail,
  senderDisplayName = null,
  providerMessageId,
  subject = null,
  body = null,
  messageType = "text",
  receivedAt,
  metadata = {},
  provider = "google_gmail",
  db = pool,
}) {
  if (
    !/^[1-9]\d*$/.test(String(businessId ?? "")) ||
    !/^[1-9]\d*$/.test(String(channelConnectionId ?? "")) ||
    !validEmail(senderEmail) ||
    !["google_gmail", "resend"].includes(provider) ||
    typeof providerMessageId !== "string" ||
    !providerMessageId.trim()
  ) {
    return { processed: false, reason: "invalid_message" };
  }

  const receivedDate = validDate(receivedAt) || new Date();
  const safeSubject = typeof subject === "string"
    ? subject.trim().slice(0, 255) || null
    : null;
  const safeBody = typeof body === "string" ? body : null;
  const safeMessageType = MESSAGE_TYPES.has(messageType)
    ? messageType
    : "other";
  const safeMetadata = metadata && typeof metadata === "object" &&
    !Array.isArray(metadata)
    ? metadata
    : {};

  const client = await db.connect();

  try {
    await client.query("BEGIN");

    const channelResult = await client.query(
      `SELECT id, business_id
       FROM business_communication_channels
       WHERE id = $1
         AND business_id = $2
         AND channel = 'email'
         AND provider = $3
         AND connection_status = 'connected'
         AND is_active = TRUE
       FOR SHARE`,
      [String(channelConnectionId), String(businessId), provider],
    );

    if (channelResult.rowCount === 0) {
      await client.query("COMMIT");
      return { processed: false, reason: "channel_not_connected" };
    }

    const channel = channelResult.rows[0];

    const conversationResult = await client.query(
      `INSERT INTO business_conversations (
         business_id,
         channel_connection_id,
         contact_identifier,
         contact_display_name,
         subject,
         last_message_at
       )
       VALUES ($1, $2, $3, $4, $5, $6)
       ON CONFLICT (
         business_id,
         channel_connection_id,
         contact_identifier
       )
       DO UPDATE SET
         contact_display_name = COALESCE(
           EXCLUDED.contact_display_name,
           business_conversations.contact_display_name
         ),
         subject = COALESCE(
           EXCLUDED.subject,
           business_conversations.subject
         ),
         updated_at = NOW()
       RETURNING id, classification_status`,
      [
        channel.business_id,
        channel.id,
        senderEmail.trim().toLowerCase(),
        typeof senderDisplayName === "string"
          ? senderDisplayName.trim().slice(0, 150) || null
          : null,
        safeSubject,
        receivedDate,
      ],
    );

    const conversation = conversationResult.rows[0];

    if (conversation.classification_status === "excluded") {
      await client.query(
        `UPDATE business_conversations
         SET last_message_at = GREATEST(
               COALESCE(last_message_at, $2), $2
             ),
             updated_at = NOW()
         WHERE business_id = $1 AND id = $3`,
        [channel.business_id, receivedDate, conversation.id],
      );

      await client.query("COMMIT");

      return {
        processed: true,
        stored: false,
        reason: "excluded",
        conversationId: conversation.id,
      };
    }

    const pending = conversation.classification_status === "unclassified";
    const insertResult = pending
      ? await client.query(
          `INSERT INTO pending_conversation_messages (
             business_id,
             conversation_id,
             channel_connection_id,
             provider_message_id,
             message_type,
             body,
             received_at
           )
           VALUES ($1, $2, $3, $4, $5, $6, $7)
           ON CONFLICT (channel_connection_id, provider_message_id)
           DO NOTHING
           RETURNING id`,
          [
            channel.business_id,
            conversation.id,
            channel.id,
            providerMessageId.trim(),
            safeMessageType,
            safeBody,
            receivedDate,
          ],
        )
      : await client.query(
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
           VALUES ($1, $2, $3, 'inbound', $4, $5, $6, 'received', $7, $8::jsonb)
           ON CONFLICT (channel_connection_id, provider_message_id)
           WHERE provider_message_id IS NOT NULL
           DO NOTHING
           RETURNING id`,
          [
            channel.business_id,
            conversation.id,
            channel.id,
            providerMessageId.trim(),
            safeMessageType,
            safeBody,
            receivedDate,
            JSON.stringify(safeMetadata),
          ],
        );

    const inserted = insertResult.rowCount > 0;

    if (inserted) {
      await client.query(
        `UPDATE business_conversations
         SET last_message_at = GREATEST(
               COALESCE(last_message_at, $2), $2
             ),
             updated_at = NOW()
         WHERE business_id = $1 AND id = $3`,
        [channel.business_id, receivedDate, conversation.id],
      );
    }

    await client.query("COMMIT");

    return {
      processed: true,
      stored: inserted,
      pending,
      duplicate: !inserted,
      reason: inserted
        ? pending ? "pending_review" : "stored"
        : "duplicate",
      conversationId: conversation.id,
      messageId: insertResult.rows[0]?.id ?? null,
    };
  } catch (error) {
    await client.query("ROLLBACK").catch(() => {});
    throw error;
  } finally {
    client.release();
  }
}
