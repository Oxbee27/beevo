import pool from "../config/database.js";
import { sendBusinessConversationReply } from "./send-business-conversation-reply.service.js";

export async function composeBusinessEmail({
  businessId,
  customerId,
  userId,
  subject,
  body,
  idempotencyKey,
}) {
  const normalizedSubject = String(subject || "").trim();
  const normalizedBody = String(body || "").trim();

  if (!businessId || !customerId || !userId) {
    throw Object.assign(new Error("A valid business, customer and user are required."), { status: 400 });
  }

  if (!normalizedSubject || normalizedSubject.length > 255) {
    throw Object.assign(new Error("Enter an email subject of no more than 255 characters."), { status: 400 });
  }

  if (!normalizedBody || normalizedBody.length > 5000) {
    throw Object.assign(new Error("Enter an email message of no more than 5,000 characters."), { status: 400 });
  }

  if (!idempotencyKey || String(idempotencyKey).length > 200) {
    throw Object.assign(new Error("A valid message request key is required."), { status: 400 });
  }

  const customerResult = await pool.query(
    `SELECT id, name, email
     FROM customers
     WHERE business_id = $1 AND id = $2
     LIMIT 1`,
    [businessId, customerId],
  );

  if (!customerResult.rowCount || !customerResult.rows[0].email) {
    throw Object.assign(new Error("The selected customer does not have an email address."), { status: 404 });
  }

  const customer = customerResult.rows[0];
  const recipient = String(customer.email).trim().toLowerCase();

  const channelResult = await pool.query(
    `SELECT channel.id
     FROM business_communication_channels channel
     LEFT JOIN business_communication_profiles profile
       ON profile.business_id = channel.business_id
     WHERE channel.business_id = $1
       AND channel.channel = 'email'
       AND channel.connection_status = 'connected'
       AND channel.is_active = TRUE
       AND COALESCE(channel.metadata->>'purpose', '') <> 'inbound_only'
       AND (
         (
           channel.provider = 'resend'
           AND profile.email_status = 'verified'
           AND LOWER(SPLIT_PART(profile.email_sender_address, '@', 2)) =
               LOWER(profile.email_domain)
         )
         OR
         (
           channel.provider = 'google_gmail'
           AND COALESCE(profile.email_status, '') <> 'verified'
         )
       )
     ORDER BY
       CASE WHEN channel.provider = 'resend' THEN 0 ELSE 1 END,
       channel.id DESC
     LIMIT 1`,
    [businessId],
  );

  if (!channelResult.rowCount) {
    throw Object.assign(
      new Error("Connect Gmail or verify your business email domain in Communication Settings before sending email."),
      { status: 409 },
    );
  }

  const consentResult = await pool.query(
    `SELECT consent_status
     FROM customer_communication_preferences
     WHERE business_id = $1
       AND customer_id = $2
       AND channel = 'email'
     LIMIT 1`,
    [businessId, customerId],
  );

  if (consentResult.rows[0]?.consent_status !== "granted") {
    throw Object.assign(new Error("Email consent must be granted for this customer before sending."), { status: 409 });
  }

  const channelId = channelResult.rows[0].id;
  const existing = await pool.query(
    `SELECT id, classification_status, customer_id
     FROM business_conversations
     WHERE business_id = $1
       AND channel_connection_id = $2
       AND LOWER(contact_identifier) = $3
     LIMIT 1`,
    [businessId, channelId, recipient],
  );

  let conversationId;

  if (existing.rowCount) {
    const conversation = existing.rows[0];

    if (conversation.classification_status !== "business") {
      throw Object.assign(
        new Error("An incoming conversation from this email address is awaiting review. Review it before sending."),
        { status: 409 },
      );
    }

    if (conversation.customer_id && String(conversation.customer_id) !== String(customerId)) {
      throw Object.assign(
        new Error("This email conversation is already linked to another customer."),
        { status: 409 },
      );
    }

    conversationId = conversation.id;

    await pool.query(
      `UPDATE business_conversations
       SET customer_id = $3,
           subject = $4,
           conversation_status = 'open',
           updated_at = NOW()
       WHERE business_id = $1 AND id = $2`,
      [businessId, conversationId, customerId, normalizedSubject],
    );
  } else {
    const created = await pool.query(
      `INSERT INTO business_conversations (
         business_id,
         channel_connection_id,
         customer_id,
         contact_identifier,
         contact_display_name,
         classification_status,
         conversation_status,
         subject,
         classified_at,
         classified_by,
         last_message_at
       )
       VALUES ($1, $2, $3, $4, $5, 'business', 'open', $6, NOW(), $7, NOW())
       RETURNING id`,
      [
        businessId,
        channelId,
        customerId,
        recipient,
        customer.name || recipient,
        normalizedSubject,
        userId,
      ],
    );

    conversationId = created.rows[0].id;
  }

  const result = await sendBusinessConversationReply({
    businessId,
    conversationId,
    userId,
    subject: normalizedSubject,
    body: normalizedBody,
    idempotencyKey: String(idempotencyKey),
  });

  if (result?.conflict) {
    throw Object.assign(new Error(result.reason || "Unable to queue this email."), { status: 409 });
  }

  return {
    conversationId,
    recipient,
    subject: normalizedSubject,
    queued: true,
  };
}
