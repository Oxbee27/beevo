import pool from "../config/database.js";
import { sendBusinessGmailEmail } from "./business-gmail-connection.service.js";
import { sendFollowUpEmail } from "../utils/send-follow-up-email.js";

export async function sendBusinessEmail({
  businessId,
  to,
  subject,
  body,
}) {
  const result = await pool.query(
    `SELECT email_sender_name,
            email_sender_address,
            email_reply_to,
            email_domain,
            email_status
     FROM business_communication_profiles
     WHERE business_id = $1
     LIMIT 1`,
    [businessId],
  );

  const profile = result.rows[0];

  if (profile?.email_status === "verified") {
    const senderAddress = profile.email_sender_address?.trim();
    const senderDomain = senderAddress?.split("@").at(-1)?.toLowerCase();
    const verifiedDomain = profile.email_domain?.trim().toLowerCase();

    if (
      !profile.email_sender_name?.trim() ||
      !senderAddress ||
      !verifiedDomain ||
      senderDomain !== verifiedDomain
    ) {
      const error = new Error(
        "The verified email domain does not match this business's sender address. Update the sender identity or verify its domain again.",
      );
      error.deliveryOutcome = "rejected";
      throw error;
    }

    return sendFollowUpEmail({
      to,
      subject,
      body,
      senderName: profile.email_sender_name,
      senderAddress,
      replyTo: profile.email_reply_to,
    });
  }

  return sendBusinessGmailEmail({
    businessId,
    to,
    subject,
    body,
  });
}
