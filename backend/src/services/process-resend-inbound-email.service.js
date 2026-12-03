import { Resend } from "resend";
import pool from "../config/database.js";
import { processBusinessGmailInboundMessage } from "./process-business-gmail-inbound-message.service.js";

function extractEmail(value) {
  if (typeof value !== "string") return null;

  const match = value.match(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i);
  return match ? match[0].trim().toLowerCase() : null;
}

function normalizeAddresses(value) {
  const values = Array.isArray(value) ? value : [value];

  return [...new Set(values.map(extractEmail).filter(Boolean))];
}

function stripHtml(value) {
  if (typeof value !== "string") return null;

  return value
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, " ")
    .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, " ")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/(p|div|li|tr|h[1-6])>/gi, "\n")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/[ \t]+\n/g, "\n")
    .trim();
}

function extractDisplayName(value) {
  if (typeof value !== "string") return null;

  const match = value.match(/^\s*(.*?)\s*<[^>]+>\s*$/);
  if (!match) return null;

  return match[1].replace(/^["']|["']$/g, "").trim().slice(0, 150) || null;
}

export async function processResendInboundEmail({
  providerEmailId,
  db = pool,
  resendClient,
} = {}) {
  if (
    typeof providerEmailId !== "string" ||
    !providerEmailId.trim()
  ) {
    throw new Error("A valid Resend received email ID is required.");
  }

  const client = resendClient || new Resend(
    process.env.RESEND_API_KEY,
  );

  const response = await client.emails.receiving.get(
    providerEmailId.trim(),
  );

  if (response.error) {
    throw new Error(
      response.error.message || "Resend could not retrieve the received email.",
    );
  }

  const email = response.data;

  if (!email) {
    throw new Error("Resend returned no received email data.");
  }

  const senderEmail = extractEmail(email.from);
  const recipients = normalizeAddresses(email.to);

  if (!senderEmail || recipients.length === 0) {
    throw new Error("The received email has no valid sender or recipient.");
  }

  const channelResult = await db.query(
    `SELECT id, business_id, address
     FROM business_communication_channels
     WHERE channel = 'email'
       AND provider = 'resend'
       AND connection_status = 'connected'
       AND is_active = TRUE
       AND LOWER(address) = ANY($1::text[])
     ORDER BY id DESC
     LIMIT 1`,
    [recipients],
  );

  if (!channelResult.rowCount) {
    return {
      status: "unmatched",
      reason: "no_matching_business",
    };
  }

  const channel = channelResult.rows[0];
  const body = typeof email.text === "string" && email.text.trim()
    ? email.text
    : stripHtml(email.html);

  const received = await processBusinessGmailInboundMessage({
    businessId: channel.business_id,
    channelConnectionId: channel.id,
    senderEmail,
    senderDisplayName: extractDisplayName(email.from),
    providerMessageId: providerEmailId.trim(),
    subject: email.subject || null,
    body,
    messageType: body ? "text" : "other",
    receivedAt: email.created_at || new Date(),
    provider: "resend",
    metadata: {
      provider: "resend",
      providerEmailId: providerEmailId.trim(),
      providerMessageId: email.message_id || null,
      recipients,
      cc: normalizeAddresses(email.cc),
    },
    db,
  });

  if (!received.processed && received.reason === "channel_not_connected") {
    return {
      status: "unmatched",
      reason: "channel_not_connected",
    };
  }

  return {
    status: received.stored ? "received" : received.reason,
    ...received,
  };
}
