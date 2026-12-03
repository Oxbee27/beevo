import pool from "../config/database.js";

export async function getPlatformOverviewController(req, res, next) {
  try {
    const result = await pool.query(`
      SELECT
        (SELECT COUNT(*)::TEXT FROM businesses) AS total_businesses,
        (SELECT COUNT(*)::TEXT FROM users WHERE is_active = TRUE) AS active_users,
        (
          SELECT COUNT(*)::TEXT
          FROM platform_admins
          WHERE revoked_at IS NULL
        ) AS platform_administrators
    `);

    return res.status(200).json({
      success: true,
      data: {
        overview: result.rows[0],
        administrator: {
          userId: req.user.id,
          platformAdmin: true,
        },
      },
    });
  } catch (error) {
    return next(error);
  }
}


export async function getPlatformFinancialOverviewController(req, res, next) {
  try {
    const result = await pool.query(`
      SELECT
        (
          SELECT COALESCE(SUM(gross_revenue_kobo), 0)::TEXT
          FROM platform_communication_ledger
        ) AS communication_revenue_kobo,

        (
          SELECT COALESCE(SUM(estimated_provider_cost_kobo), 0)::TEXT
          FROM platform_communication_ledger
        ) AS estimated_provider_cost_kobo,

        (
          SELECT COALESCE(SUM(estimated_gross_margin_kobo), 0)::TEXT
          FROM platform_communication_ledger
        ) AS estimated_gross_margin_kobo,

        (
          SELECT COUNT(*)::TEXT
          FROM platform_communication_ledger
        ) AS captured_communications,

        (
          SELECT COUNT(*)::TEXT
          FROM platform_communication_ledger
          WHERE cost_basis = 'configured_rate'
        ) AS cost_estimate_count,

        (
          SELECT COUNT(*)::TEXT
          FROM platform_communication_ledger
          WHERE cost_basis = 'unavailable'
        ) AS unestimated_cost_count,

        (
          SELECT COALESCE(SUM(balance_kobo), 0)::TEXT
          FROM business_wallets
        ) AS outstanding_wallet_balance_kobo,

        (
          SELECT COALESCE(SUM(amount_kobo), 0)::TEXT
          FROM wallet_reservations
          WHERE status = 'reserved'
        ) AS reserved_communication_funds_kobo
    `);

    return res.status(200).json({
      success: true,
      data: result.rows[0],
    });
  } catch (error) {
    return next(error);
  }
}

const PRICING_CATEGORIES = new Set([
  "marketing",
  "utility",
  "authentication",
]);

function parseKobo(value, { allowZero = false } = {}) {
  if (
    (typeof value !== "string" && typeof value !== "number") ||
    (typeof value === "number" && !Number.isSafeInteger(value)) ||
    !/^\d+$/.test(String(value))
  ) {
    return null;
  }

  try {
    const parsed = BigInt(value);
    if ((!allowZero && parsed <= 0n) || parsed > 9223372036854775807n) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

function pricingError(res, status, message) {
  return res.status(status).json({
    success: false,
    message,
  });
}

export async function getCommunicationPricingController(req, res, next) {
  try {
    const [channelResult, whatsappResult, auditResult] = await Promise.all([
      pool.query(`
        SELECT
          channel,
          unit_name,
          provider_rate_kobo,
          markup_kobo,
          rate_kobo,
          enabled,
          updated_at
        FROM communication_channel_rates
        WHERE channel IN ('email', 'sms')
        ORDER BY channel
      `),
      pool.query(`
        SELECT
          category,
          provider_rate_kobo,
          markup_kobo,
          rate_kobo,
          enabled,
          updated_at
        FROM communication_whatsapp_category_rates
        ORDER BY CASE category
          WHEN 'marketing' THEN 1
          WHEN 'utility' THEN 2
          ELSE 3
        END
      `),
      pool.query(`
        SELECT id, channel, category, before_state, after_state,
               changed_by, created_at
        FROM communication_pricing_audit
        ORDER BY created_at DESC, id DESC
        LIMIT 30
      `),
    ]);

    return res.status(200).json({
      success: true,
      data: {
        channels: channelResult.rows,
        whatsappCategories: whatsappResult.rows,
        history: auditResult.rows,
      },
    });
  } catch (error) {
    return next(error);
  }
}

export async function updateCommunicationPricingController(req, res, next) {
  const body = req.body || {};
  const channel = body.channel;
  const category = body.category ?? null;
  const providerRate = parseKobo(body.providerRateKobo);
  const markup = parseKobo(body.markupKobo, { allowZero: true });

  if (!["email", "sms", "whatsapp"].includes(channel)) {
    return pricingError(res, 400, "Choose a supported communication channel.");
  }

  if (
    (channel === "whatsapp" &&
      !PRICING_CATEGORIES.has(category)) ||
    (channel !== "whatsapp" && category !== null)
  ) {
    return pricingError(res, 400, "Choose a valid pricing category.");
  }

  if (providerRate === null || markup === null) {
    return pricingError(
      res,
      400,
      "Enter a valid provider rate and Beevo markup in NGN kobo.",
    );
  }

  const finalRate = providerRate + markup;
  if (finalRate > 9223372036854775807n) {
    return pricingError(res, 400, "The final communication rate is too large.");
  }

  if (typeof body.enabled !== "boolean") {
    return pricingError(res, 400, "Choose whether this rate should be enabled.");
  }

  const client = await pool.connect();

  try {
    await client.query("BEGIN");

    const table = channel === "whatsapp"
      ? "communication_whatsapp_category_rates"
      : "communication_channel_rates";

    const where = channel === "whatsapp"
      ? "category = $1"
      : "channel = $1";

    const key = channel === "whatsapp" ? category : channel;

    const currentResult = await client.query(
      `SELECT * FROM ${table} WHERE ${where} FOR UPDATE`,
      [key],
    );

    if (currentResult.rowCount !== 1) {
      await client.query("ROLLBACK");
      return pricingError(res, 404, "The pricing configuration was not found.");
    }

    const before = currentResult.rows[0];

    const updatedResult = channel === "whatsapp"
      ? await client.query(
          `
            UPDATE communication_whatsapp_category_rates
            SET provider_rate_kobo = $2,
                markup_kobo = $3,
                rate_kobo = $4,
                enabled = $5,
                updated_at = NOW(),
                updated_by = $6
            WHERE category = $1
            RETURNING *
          `,
          [
            category,
            providerRate.toString(),
            markup.toString(),
            finalRate.toString(),
            body.enabled,
            req.user.id,
          ],
        )
      : await client.query(
          `
            UPDATE communication_channel_rates
            SET provider_rate_kobo = $2,
                markup_kobo = $3,
                rate_kobo = $4,
                enabled = $5,
                updated_at = NOW(),
                updated_by = $6
            WHERE channel = $1
            RETURNING *
          `,
          [
            channel,
            providerRate.toString(),
            markup.toString(),
            finalRate.toString(),
            body.enabled,
            req.user.id,
          ],
        );

    const after = updatedResult.rows[0];

    await client.query(
      `
        INSERT INTO communication_pricing_audit (
          channel, category, before_state, after_state, changed_by
        )
        VALUES ($1, $2, $3::JSONB, $4::JSONB, $5)
      `,
      [
        channel,
        category,
        JSON.stringify(before),
        JSON.stringify(after),
        req.user.id,
      ],
    );

    await client.query("COMMIT");

    return res.status(200).json({
      success: true,
      message: "Communication pricing updated successfully.",
      data: after,
    });
  } catch (error) {
    await client.query("ROLLBACK").catch(() => {});
    return next(error);
  } finally {
    client.release();
  }
}
