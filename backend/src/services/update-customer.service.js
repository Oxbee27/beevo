import pool from "../config/database.js";

const ALLOWED_FIELDS = new Set(["name", "email", "phone", "notes"]);

export async function updateCustomer(businessId, customerId, data) {
  const fields = Object.keys(data).filter((field) =>
    ALLOWED_FIELDS.has(field)
  );

  if (fields.length === 0) {
    throw new Error("No valid customer fields provided.");
  }

  const values = fields.map((field) => {
    if (field === "email" || field === "phone") {
      return data[field] === "" ? null : data[field];
    }

    return data[field];
  });

  const client = await pool.connect();

  try {
    await client.query("BEGIN");

    // Lock the customer so scheduling cannot read stale contact details
    // while this update and pending-message synchronization are in progress.
    const customerResult = await client.query(
      `SELECT id, email, phone
       FROM customers
       WHERE business_id = $1 AND id = $2
       FOR UPDATE`,
      [businessId, customerId]
    );

    const currentCustomer = customerResult.rows[0];

    if (!currentCustomer) {
      await client.query("COMMIT");
      return null;
    }

    const assignments = fields.map(
      (field, index) => `${field} = $${index + 3}`
    );

    const updatedResult = await client.query(
      `UPDATE customers
       SET ${assignments.join(", ")},
           updated_at = CURRENT_TIMESTAMP
       WHERE business_id = $1 AND id = $2
       RETURNING id, business_id, name, email, phone, notes,
         created_at, updated_at`,
      [businessId, customerId, ...values]
    );

    const updatedCustomer = updatedResult.rows[0];

    if (!updatedCustomer) {
      await client.query("COMMIT");
      return null;
    }

    const emailChanged =
      fields.includes("email") &&
      (currentCustomer.email || null) !== (updatedCustomer.email || null);

    const phoneChanged =
      fields.includes("phone") &&
      (currentCustomer.phone || null) !== (updatedCustomer.phone || null);

    if (emailChanged && updatedCustomer.email) {
      await client.query(
        `UPDATE follow_up_messages
         SET recipient = $3,
             updated_at = CURRENT_TIMESTAMP
         WHERE business_id = $1
           AND customer_id = $2
           AND channel = 'email'
           AND status = 'pending'`,
        [businessId, customerId, updatedCustomer.email]
      );
    } else if (emailChanged) {
      await client.query(
        `UPDATE follow_up_messages
         SET status = 'cancelled',
             last_error = 'Message cancelled because the customer email address was removed.',
             updated_at = CURRENT_TIMESTAMP
         WHERE business_id = $1
           AND customer_id = $2
           AND channel = 'email'
           AND status = 'pending'`,
        [businessId, customerId]
      );
    }

    if (phoneChanged && updatedCustomer.phone) {
      await client.query(
        `UPDATE follow_up_messages
         SET recipient = $3,
             updated_at = CURRENT_TIMESTAMP
         WHERE business_id = $1
           AND customer_id = $2
           AND channel IN ('sms', 'whatsapp')
           AND status = 'pending'`,
        [businessId, customerId, updatedCustomer.phone]
      );
    } else if (phoneChanged) {
      await client.query(
        `UPDATE follow_up_messages
         SET status = 'cancelled',
             last_error = 'Message cancelled because the customer phone number was removed.',
             updated_at = CURRENT_TIMESTAMP
         WHERE business_id = $1
           AND customer_id = $2
           AND channel IN ('sms', 'whatsapp')
           AND status = 'pending'`,
        [businessId, customerId]
      );
    }

    await client.query("COMMIT");
    return updatedCustomer;
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}
