import pool from "../config/database.js";
import { resolveBusinessWhatsAppCredentials } from "./resolve-business-whatsapp-credentials.service.js";

const CHANNEL_REQUIREMENTS = {
  sms: ["TERMII_API_KEY", "TERMII_BASE_URL", "TERMII_SMS_CHANNEL"],
};

function getChannelStatus(requiredVariables) {
  const missing = requiredVariables.filter(
    (variable) => !process.env[variable]?.trim(),
  );

  return {
    configured: missing.length === 0,
    status: missing.length === 0 ? "configured" : "not_configured",
    missing,
  };
}

function getWhatsAppReadinessStatus(resolution) {
  if (resolution?.status === "ready" && resolution.credentials) {
    return { configured: true, status: "configured", missing: [] };
  }

  const missingByStatus = {
    not_connected: ["CONNECTED_WHATSAPP_BUSINESS_ACCOUNT"],
    ambiguous: ["A_SINGLE_ACTIVE_WHATSAPP_CONNECTION"],
    credentials_unavailable: ["VALID_WHATSAPP_CONNECTION_CREDENTIALS"],
  };

  return {
    configured: false,
    status: "not_configured",
    missing: missingByStatus[resolution?.status] ?? [
      "CONNECTED_WHATSAPP_BUSINESS_ACCOUNT",
    ],
  };
}

async function getBusinessEmailReadiness(businessId) {
  const profileResult = await pool.query(
    `SELECT
       to_jsonb(profile)->>'email_status' AS email_status,
       to_jsonb(profile)->>'email_domain' AS email_domain,
       to_jsonb(profile)->>'email_sender_address' AS email_sender_address
     FROM business_communication_profiles profile
     WHERE profile.business_id = $1
     LIMIT 1`,
    [businessId],
  );

  const profile = profileResult.rows[0] || {};
  let gmailConnected = false;

  try {
    const gmailResult = await pool.query(
      `SELECT EXISTS (
         SELECT 1
         FROM business_gmail_connections gmail
         INNER JOIN business_communication_channels channel
           ON channel.business_id = gmail.business_id
          AND channel.id = gmail.channel_connection_id
         WHERE gmail.business_id = $1
           AND channel.channel = 'email'
           AND channel.provider = 'google_gmail'
           AND channel.connection_status = 'connected'
           AND channel.is_active = TRUE
       ) AS gmail_connected`,
      [businessId],
    );

    gmailConnected = gmailResult.rows[0]?.gmail_connected === true;
  } catch (error) {
    // Gmail is optional in environments where its schema has not been applied.
    if (error.code !== "42P01") {
      throw error;
    }
  }

  const senderDomain = profile.email_sender_address
    ?.trim()
    .split("@")
    .at(-1)
    ?.toLowerCase();
  const verifiedDomain = profile.email_domain?.trim().toLowerCase();

  const resendReady = Boolean(
    process.env.RESEND_API_KEY?.trim() &&
    profile.email_status === "verified" &&
    senderDomain &&
    verifiedDomain &&
    senderDomain === verifiedDomain
  );

  const missing = [];
  const resendApiKeyConfigured = Boolean(process.env.RESEND_API_KEY?.trim());

  if (!gmailConnected && !resendReady) {
    if (!resendApiKeyConfigured) {
      missing.push("RESEND_API_KEY");
    } else {
      missing.push("A verified Resend sending domain");
    }

    return {
      configured: false,
      status: "not_configured",
      missing,
    };
  }

  return {
    configured: true,
    status: "configured",
    missing: [],
  };
}

export async function getCommunicationChannelReadiness({
  businessId,
  resolveWhatsAppCredentials = resolveBusinessWhatsAppCredentials,
} = {}) {
  let whatsappResolution = null;

  const validBusinessId =
    Number.isSafeInteger(Number(businessId)) && Number(businessId) > 0;

  if (validBusinessId) {
    whatsappResolution = await resolveWhatsAppCredentials({
      businessId: Number(businessId),
    });
  }

  // Preserve environment-only reporting for callers without a business context.
  const email = validBusinessId
    ? await getBusinessEmailReadiness(Number(businessId))
    : getChannelStatus(["RESEND_API_KEY", "RESEND_FROM_EMAIL"]);

  return {
    channels: {
      email,
      ...Object.fromEntries(
        Object.entries(CHANNEL_REQUIREMENTS).map(([channel, variables]) => [
          channel,
          getChannelStatus(variables),
        ]),
      ),
      whatsapp: getWhatsAppReadinessStatus(whatsappResolution),
    },
    webhooks: {
      resend: Boolean(process.env.RESEND_WEBHOOK_SECRET?.trim()),
      termii: Boolean(process.env.TERMII_WEBHOOK_SECRET?.trim()),
      whatsapp: Boolean(
        process.env.WHATSAPP_APP_SECRET?.trim() &&
        process.env.WHATSAPP_VERIFY_TOKEN?.trim()
      ),
    },
  };
}
