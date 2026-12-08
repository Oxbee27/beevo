import pool from "../config/database.js";

const EDITABLE_FIELDS = {
  email_sender_name: { max: 150 },
  email_sender_address: { max: 255 },
  email_reply_to: { max: 255 },
  sms_sender_id: {
    max: 11,
    pattern: /^[A-Za-z0-9]{3,11}$/,
  },
  sms_inbound_number: {
    max: 16,
    pattern: /^\+[1-9][0-9]{7,14}$/,
  },
  whatsapp_business_account_id: { max: 100 },
  whatsapp_phone_number_id: { max: 100 },
  whatsapp_display_number: { max: 30 },
};

const STATUS_FIELDS = [
  "email_status",
  "sms_status",
  "whatsapp_status",
];

const EDITABLE_NAMES = Object.keys(EDITABLE_FIELDS);
const DOMAIN_FIELDS = [
  "email_domain",
  "email_domain_records",
  "email_domain_provider_status",
];

const SELECT_FIELDS = [
  ...EDITABLE_NAMES,
  ...STATUS_FIELDS,
  ...DOMAIN_FIELDS,
].join(", ");

const DEFAULT_SETTINGS = {
  email_sender_name: null,
  email_sender_address: null,
  email_reply_to: null,
  email_status: "not_configured",
  email_domain: null,
  email_domain_records: [],
  email_domain_provider_status: null,
  sms_sender_id: null,
  sms_inbound_number: null,
  sms_status: "not_configured",
  whatsapp_business_account_id: null,
  whatsapp_phone_number_id: null,
  whatsapp_display_number: null,
  whatsapp_status: "not_configured",
};

function isValidEmail(value) {
  return typeof value === "string" &&
    /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
}

export async function getBusinessCommunicationSettingsController(req, res) {
  try {
    const result = await pool.query(
      `SELECT ${SELECT_FIELDS}
       FROM business_communication_profiles
       WHERE business_id = $1`,
      [req.user.businessId],
    );

    return res.status(200).json({
      success: true,
      message: "Business communication settings retrieved.",
      data: {
        ...DEFAULT_SETTINGS,
        ...(result.rows[0] ?? {}),
      },
    });
  } catch {
    return res.status(500).json({
      success: false,
      message: "Unable to retrieve business communication settings.",
    });
  }
}

export async function updateBusinessCommunicationSettingsController(req, res) {
  const input = req.body ?? {};
  const keys = Object.keys(input);

  if (
    !keys.length ||
    keys.some((key) => !Object.hasOwn(EDITABLE_FIELDS, key))
  ) {
    return res.status(400).json({
      success: false,
      message: "The communication settings provided are invalid.",
    });
  }

  for (const key of keys) {
    const rule = EDITABLE_FIELDS[key];
    const value = input[key];

    if (
      value !== null &&
      (
        typeof value !== "string" ||
        value.length > rule.max ||
        (rule.pattern && !rule.pattern.test(value))
      )
    ) {
      return res.status(400).json({
        success: false,
        message: `The ${key.replaceAll("_", " ")} value is invalid.`,
      });
    }
  }

  for (const field of ["email_sender_address", "email_reply_to"]) {
    if (input[field] !== undefined &&
        input[field] !== null &&
        !isValidEmail(input[field])) {
      return res.status(400).json({
        success: false,
        message: "Enter a valid email address.",
      });
    }
  }

  let client;
  let transactionStarted = false;

  try {
    const businessId = req.user.businessId;
    const usesInboundNumber = Object.hasOwn(input, "sms_inbound_number");

    if (usesInboundNumber) {
      client = await pool.connect();
      await client.query("BEGIN");
      transactionStarted = true;
    }

    const db = client ?? pool;

    const existing = await db.query(
      `SELECT ${SELECT_FIELDS}
       FROM business_communication_profiles
       WHERE business_id = $1`,
      [businessId],
    );

    const current = {
      ...DEFAULT_SETTINGS,
      ...(existing.rows[0] ?? {}),
    };

    const merged = { ...current };

    for (const key of keys) {
      merged[key] = input[key];
    }

    if (
      Object.hasOwn(input, "sms_sender_id") &&
      input.sms_sender_id !== current.sms_sender_id
    ) {
      merged.sms_status = input.sms_sender_id ? "pending" : "not_configured";
    }

    const columns = [...EDITABLE_NAMES, "sms_status"].join(", ");
    const placeholders = [...EDITABLE_NAMES, "sms_status"]
      .map((_, index) => `$${index + 2}`)
      .join(", ");

    const updates = [
      ...EDITABLE_NAMES.map((field) => `${field} = EXCLUDED.${field}`),
      `sms_status = CASE
        WHEN business_communication_profiles.sms_sender_id
          IS DISTINCT FROM EXCLUDED.sms_sender_id
        THEN CASE
          WHEN EXCLUDED.sms_sender_id IS NULL OR BTRIM(EXCLUDED.sms_sender_id) = ''
          THEN 'not_configured'
          ELSE 'pending'
        END
        ELSE business_communication_profiles.sms_status
      END`,
    ].join(", ");

    const oldDomain = current.email_sender_address?.split("@").pop()?.toLowerCase() || null;
    const newDomain = merged.email_sender_address?.split("@").pop()?.toLowerCase() || null;
    const domainChanged = oldDomain !== newDomain;

    const domainReset = domainChanged
      ? `,
         email_status = 'not_configured',
         email_resend_domain_id = NULL,
         email_domain = NULL,
         email_domain_records = NULL,
         email_domain_provider_status = NULL`
      : "";

    const values = [
      ...EDITABLE_NAMES.map((field) => merged[field]),
      merged.sms_status,
    ];

    const result = await db.query(
      `INSERT INTO business_communication_profiles (
         business_id, ${columns}
       )
       VALUES ($1, ${placeholders})
       ON CONFLICT (business_id) DO UPDATE SET
         ${updates}
         ${domainReset},
         updated_at = NOW()
       RETURNING ${SELECT_FIELDS}`,
      [businessId, ...values],
    );

    if (usesInboundNumber) {
      const inboundNumber = merged.sms_inbound_number;

      if (inboundNumber) {
        const conflict = await client.query(
          `SELECT business_id
           FROM business_communication_channels
           WHERE channel = 'sms'
             AND provider = 'termii'
             AND inbound_address = $1
             AND business_id <> $2
           LIMIT 1`,
          [inboundNumber, businessId],
        );

        if (conflict.rowCount > 0) {
          await client.query("ROLLBACK");
          transactionStarted = false;

          return res.status(409).json({
            success: false,
            message: "This SMS receiving number is already connected to another business.",
          });
        }
      }

      // Remove the previous inbound assignment without disconnecting
      // the Termii channel used for outbound SMS.
      await client.query(
        `UPDATE business_communication_channels
         SET inbound_address = NULL,
             updated_at = NOW()
         WHERE business_id = $1
           AND channel = 'sms'
           AND provider = 'termii'
           AND inbound_address IS NOT NULL`,
        [businessId],
      );

      if (inboundNumber) {
        await client.query(
          `INSERT INTO business_communication_channels (
             business_id,
             channel,
             provider,
             connection_mode,
             display_name,
             address,
             inbound_address,
             connection_status,
             is_active
           )
           VALUES (
             $1,
             'sms',
             'termii',
             'dedicated',
             'Termii SMS',
             $2,
             $2,
             'connected',
             TRUE
           )
           ON CONFLICT (business_id, channel, provider, address)
           DO UPDATE SET
             inbound_address = EXCLUDED.inbound_address,
             connection_status = 'connected',
             is_active = TRUE,
             updated_at = NOW()`,
          [businessId, inboundNumber],
        );
      }
    }

    if (transactionStarted) {
      await client.query("COMMIT");
      transactionStarted = false;
    }

    return res.status(200).json({
      success: true,
      message: "Business communication settings updated.",
      data: result.rows[0],
    });
  } catch (error) {
    if (transactionStarted && client) {
      try {
        await client.query("ROLLBACK");
      } catch {
        // Preserve the original error.
      }
    }

    if (
      error?.code === "23505" &&
      Object.hasOwn(input, "sms_inbound_number")
    ) {
      return res.status(409).json({
        success: false,
        message: "This SMS receiving number is already connected to another business.",
      });
    }

    return res.status(500).json({
      success: false,
      message: "Unable to update business communication settings.",
    });
  } finally {
    client?.release();
  }
}
