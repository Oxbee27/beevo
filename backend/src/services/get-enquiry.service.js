
import pool from "../config/database.js";

export async function getEnquiry(businessId, enquiryId) {
  const result = await pool.query(
    `SELECT
       e.*,
       c.name AS customer_name,
        c.email AS customer_email
     FROM enquiries e
     JOIN customers c
       ON c.id = e.customer_id
      AND c.business_id = e.business_id
     WHERE e.business_id = $1
       AND e.id = $2`,
    [businessId, enquiryId]
  );

  return result.rows[0] || null;
}
