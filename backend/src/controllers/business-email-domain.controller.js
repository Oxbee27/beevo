import { Resend } from "resend";
import pool from "../config/database.js";

function getResend() {
  const key = process.env.RESEND_API_KEY?.trim();
  return key ? new Resend(key) : null;
}

function normalizeRecords(records) {
  if (!Array.isArray(records)) return [];

  const allowed = [
    "record",
    "name",
    "type",
    "value",
    "ttl",
    "status",
    "priority",
    "proxy_status",
  ];

  return records.map((record) =>
    Object.fromEntries(
      allowed
        .filter((key) => record?.[key] !== undefined)
        .map((key) => [key, record[key]]),
    ),
  );
}

function localEmailStatus(providerStatus) {
  if (providerStatus === "verified") return "verified";
  if (["failed", "partially_failed"].includes(providerStatus)) {
    return "rejected";
  }
  return "pending";
}

async function saveDomainState(businessId, domainId, domainName, data) {
  const providerStatus = data.status || "pending";
  const records = normalizeRecords(data.records);

  const result = await pool.query(
    `UPDATE business_communication_profiles
     SET email_resend_domain_id = $2,
         email_domain = $3,
         email_domain_records = $4::jsonb,
         email_domain_provider_status = $5,
         email_status = $6,
         updated_at = NOW()
     WHERE business_id = $1
     RETURNING email_domain, email_domain_records,
               email_domain_provider_status, email_status`,
    [
      businessId,
      domainId,
      domainName,
      JSON.stringify(records),
      providerStatus,
      localEmailStatus(providerStatus),
    ],
  );

  const profile = result.rows[0];
  const senderAddress = profile?.email_sender_address?.trim();

  if (
    profile?.email_status === "verified" &&
    senderAddress &&
    senderAddress.split("@").pop()?.toLowerCase() === domainName.toLowerCase()
  ) {
    await pool.query(
      `INSERT INTO business_communication_channels (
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
       VALUES ($1, 'email', 'resend', $2, $3, 'connected', TRUE, NOW(), $4::jsonb)
       ON CONFLICT (business_id, channel, provider, address)
       DO UPDATE SET
         display_name = EXCLUDED.display_name,
         connection_status = 'connected',
         is_active = TRUE,
         verified_at = NOW(),
         metadata = EXCLUDED.metadata,
         updated_at = NOW()`,
      [
        businessId,
        profile.email_sender_name || senderAddress,
        senderAddress,
        JSON.stringify({ domain: domainName }),
      ],
    );
  } else {
    await pool.query(
      `UPDATE business_communication_channels
       SET connection_status = 'disconnected',
           is_active = FALSE,
           updated_at = NOW()
       WHERE business_id = $1
         AND channel = 'email'
         AND provider = 'resend'`,
      [businessId],
    );
  }

  return profile;
}

async function refreshDomain(businessId, domainId, domainName) {
  const resend = getResend();
  if (!resend) {
    const error = new Error("Email domain verification is not configured.");
    error.statusCode = 503;
    throw error;
  }

  const response = await resend.domains.get(domainId);
  if (response.error || !response.data) {
    throw new Error("Resend could not retrieve the email domain status.");
  }

  const saved = await saveDomainState(
    businessId,
    domainId,
    domainName,
    response.data,
  );

  return saved;
}

export async function getBusinessEmailDomainController(req, res) {
  try {
    const result = await pool.query(
      `SELECT email_resend_domain_id, email_domain,
              email_domain_records, email_domain_provider_status,
              email_status
       FROM business_communication_profiles
       WHERE business_id = $1
       LIMIT 1`,
      [req.user.businessId],
    );

    const profile = result.rows[0];

    if (!profile?.email_resend_domain_id) {
      return res.status(200).json({
        success: true,
        data: {
          email_domain: null,
          email_domain_records: [],
          email_domain_provider_status: null,
          email_status: profile?.email_status || "not_configured",
        },
      });
    }

    const data = await refreshDomain(
      req.user.businessId,
      profile.email_resend_domain_id,
      profile.email_domain,
    );

    return res.status(200).json({ success: true, data });
  } catch (error) {
    return res.status(error.statusCode || 502).json({
      success: false,
      message: error.message || "Unable to retrieve email domain status.",
    });
  }
}

export async function createBusinessEmailDomainController(req, res) {
  const resend = getResend();

  if (!resend) {
    return res.status(503).json({
      success: false,
      message: "Email domain verification is not configured.",
    });
  }

  try {
    const profileResult = await pool.query(
      `SELECT email_sender_name, email_sender_address,
              email_resend_domain_id
       FROM business_communication_profiles
       WHERE business_id = $1
       LIMIT 1`,
      [req.user.businessId],
    );

    const profile = profileResult.rows[0];
    const senderAddress = profile?.email_sender_address?.trim();

    if (!profile?.email_sender_name?.trim() || !senderAddress) {
      return res.status(400).json({
        success: false,
        message: "Save your sender name and email address before verifying a domain.",
      });
    }

    if (profile.email_resend_domain_id) {
      return res.status(409).json({
        success: false,
        message: "An email domain is already registered for this business. Refresh its status instead.",
      });
    }

    const domainName = senderAddress.split("@").pop()?.toLowerCase();

    if (!domainName || !domainName.includes(".")) {
      return res.status(400).json({
        success: false,
        message: "Enter a valid business email address before creating its domain.",
      });
    }

    const consumerMailboxDomains = new Set([
      "gmail.com", "googlemail.com",
      "yahoo.com", "yahoo.co.uk", "ymail.com", "rocketmail.com",
      "outlook.com", "hotmail.com", "hotmail.co.uk", "live.com", "msn.com",
      "icloud.com", "me.com", "mac.com",
      "aol.com", "proton.me", "protonmail.com",
      "gmx.com", "mail.com",
    ]);

    if (consumerMailboxDomains.has(domainName)) {
      return res.status(400).json({
        success: false,
        message: "Resend requires a domain you own. Connect Gmail for a personal mailbox, or use an email address on your business domain.",
      });
    }

    const response = await resend.domains.create({ name: domainName });

    if (response.error || !response.data?.id) {
      return res.status(502).json({
        success: false,
        message: "Resend could not create this email domain. Check the domain and try again.",
      });
    }

    const data = await saveDomainState(
      req.user.businessId,
      response.data.id,
      domainName,
      response.data,
    );

    return res.status(201).json({
      success: true,
      message: "Email domain created. Add the DNS records below, then verify the domain.",
      data,
    });
  } catch (error) {
    if (error.code === "23505") {
      return res.status(409).json({
        success: false,
        message: "This email domain is already associated with another Beevo business.",
      });
    }

    return res.status(502).json({
      success: false,
      message: "Unable to create the email domain with Resend.",
    });
  }
}

export async function verifyBusinessEmailDomainController(req, res) {
  const resend = getResend();

  if (!resend) {
    return res.status(503).json({
      success: false,
      message: "Email domain verification is not configured.",
    });
  }

  try {
    const result = await pool.query(
      `SELECT email_resend_domain_id, email_domain
       FROM business_communication_profiles
       WHERE business_id = $1
       LIMIT 1`,
      [req.user.businessId],
    );

    const profile = result.rows[0];

    if (!profile?.email_resend_domain_id || !profile.email_domain) {
      return res.status(404).json({
        success: false,
        message: "Create an email domain before requesting verification.",
      });
    }

    const verification = await resend.domains.verify(
      profile.email_resend_domain_id,
    );

    if (verification.error) {
      return res.status(502).json({
        success: false,
        message: "Resend could not start domain verification. Check your DNS records and try again.",
      });
    }

    const data = await refreshDomain(
      req.user.businessId,
      profile.email_resend_domain_id,
      profile.email_domain,
    );

    return res.status(200).json({
      success: true,
      message: data.email_status === "verified"
        ? "Your email domain is verified."
        : "Verification has been requested. DNS changes may take time to propagate.",
      data,
    });
  } catch {
    return res.status(502).json({
      success: false,
      message: "Unable to verify the email domain with Resend.",
    });
  }
}
