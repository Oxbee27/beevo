import { randomBytes } from "node:crypto";
import pool from "../config/database.js";

function getReceivingDomain() {
  const domain = String(
    process.env.RESEND_RECEIVING_DOMAIN || "irkountaut.resend.app",
  ).trim().toLowerCase();

  // Only allow the Resend-managed receiving domain, not a business sender domain.
  return /^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.resend\.app$/.test(domain)
    ? domain
    : null;
}

function connectionPayload(row) {
  return {
    connected: Boolean(row),
    address: row?.address || null,
    provider: "resend",
    receiveOnly: true,
    status: row ? "connected" : "not_connected",
  };
}

export async function getBusinessResendInboxController(req, res) {
  const receivingDomain = getReceivingDomain();

  if (!receivingDomain) {
    return res.status(503).json({
      success: false,
      message: "The Beevo Resend receiving domain is not configured.",
    });
  }

  try {
    const result = await pool.query(
      `SELECT id, address
       FROM business_communication_channels
       WHERE business_id = $1
         AND channel = 'email'
         AND provider = 'resend'
         AND connection_status = 'connected'
         AND is_active = TRUE
         AND metadata->>'purpose' = 'inbound_only'
         AND metadata->>'receiving_domain' = $2
       ORDER BY id DESC
       LIMIT 1`,
      [req.user.businessId, receivingDomain],
    );

    return res.status(200).json({
      success: true,
      message: "Beevo receiving address retrieved.",
      data: connectionPayload(result.rows[0]),
    });
  } catch {
    return res.status(500).json({
      success: false,
      message: "Unable to retrieve the Beevo receiving address.",
    });
  }
}

export async function connectBusinessResendInboxController(req, res) {
  const receivingDomain = getReceivingDomain();

  if (!receivingDomain) {
    return res.status(503).json({
      success: false,
      message: "The Beevo Resend receiving domain is not configured.",
    });
  }

  const businessId = String(req.user.businessId);
  const address = `beevo-${randomBytes(12).toString("hex")}@${receivingDomain}`;
  const metadata = JSON.stringify({
    purpose: "inbound_only",
    provider: "resend",
    receiving_domain: receivingDomain,
  });

  let client;

  try {
    client = await pool.connect();
    await client.query("BEGIN");

    await client.query(
      "SELECT pg_advisory_xact_lock(hashtextextended($1, 0))",
      [`beevo-resend-inbox:${businessId}`],
    );

    const existing = await client.query(
      `SELECT id, address
       FROM business_communication_channels
       WHERE business_id = $1
         AND channel = 'email'
         AND provider = 'resend'
         AND connection_status = 'connected'
         AND is_active = TRUE
         AND metadata->>'purpose' = 'inbound_only'
         AND metadata->>'receiving_domain' = $2
       ORDER BY id DESC
       LIMIT 1`,
      [businessId, receivingDomain],
    );

    let row = existing.rows[0];

    if (!row) {
      const created = await client.query(
        `INSERT INTO business_communication_channels (
           business_id,
           channel,
           provider,
           display_name,
           address,
           connection_status,
           is_active,
           metadata
         )
         VALUES ($1, 'email', 'resend', 'Beevo receiving address', $2, 'connected', TRUE, $3::jsonb)
         RETURNING id, address`,
        [businessId, address, metadata],
      );

      row = created.rows[0];
    }

    if (!row) {
      throw new Error("Beevo could not create or retrieve the receiving address.");
    }

    await client.query("COMMIT");

    return res.status(200).json({
      success: true,
      message: "Your Beevo receiving address is ready.",
      data: connectionPayload(row),
    });
  } catch {
    if (client) {
      await client.query("ROLLBACK").catch(() => {});
    }

    return res.status(500).json({
      success: false,
      message: "Unable to create the Beevo receiving address. Please try again.",
    });
  } finally {
    client?.release();
  }
}
