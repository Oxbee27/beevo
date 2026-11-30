import pool from "../config/database.js";

export async function createCustomer(businessId, data) {
  const { name, email, phone, notes, clientRequestId } = data;

  const result = await pool.query(
    `INSERT INTO customers
       (business_id, name, email, phone, notes, client_request_id)
     VALUES ($1, $2, $3, $4, $5, $6)
     ON CONFLICT (business_id, client_request_id)
       WHERE client_request_id IS NOT NULL
     DO NOTHING
     RETURNING
       id, business_id, name, email, phone, notes,
       created_at, updated_at`,
    [
      businessId,
      name,
      email || null,
      phone || null,
      notes || null,
      clientRequestId || null,
    ]
  );

  if (result.rows[0]) {
    return result.rows[0];
  }

  const existing = await pool.query(
    `SELECT
       id, business_id, name, email, phone, notes,
       created_at, updated_at
     FROM customers
     WHERE business_id = $1
       AND client_request_id = $2
     LIMIT 1`,
    [businessId, clientRequestId]
  );

  if (existing.rows[0]) {
    return existing.rows[0];
  }

  throw new Error("We could not confirm the customer save. Please retry.");
}
