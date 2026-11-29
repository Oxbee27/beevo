import pool from "../config/database.js";

export async function listFollowUps(businessId) {
  const result = await pool.query(
    `SELECT
       f.*,
       e.subject AS enquiry_subject,
       c.name AS customer_name,
       u.name AS assigned_to_name,
       message_counts.message_count,
       latest_message.channel AS latest_message_channel,
       latest_message.status AS latest_message_status
     FROM follow_ups f
     JOIN enquiries e
       ON e.id = f.enquiry_id
      AND e.business_id = f.business_id
     JOIN customers c
       ON c.id = e.customer_id
      AND c.business_id = e.business_id
     LEFT JOIN users u
       ON u.id = f.assigned_to
      AND u.business_id = f.business_id
     LEFT JOIN LATERAL (
       SELECT COUNT(*)::int AS message_count
       FROM follow_up_messages m
       WHERE m.business_id = f.business_id
         AND m.follow_up_id = f.id
     ) message_counts ON TRUE
     LEFT JOIN LATERAL (
       SELECT m.channel, m.status
       FROM follow_up_messages m
       WHERE m.business_id = f.business_id
         AND m.follow_up_id = f.id
       ORDER BY m.created_at DESC, m.id DESC
       LIMIT 1
     ) latest_message ON TRUE
     WHERE f.business_id = $1
     ORDER BY
       CASE WHEN f.status = 'pending' THEN 0 ELSE 1 END,
       f.due_at ASC,
       f.id ASC`,
    [businessId]
  );

  return result.rows;
}
