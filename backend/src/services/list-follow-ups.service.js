import pool from "../config/database.js";
import { trackDatabaseQuery } from "../utils/performance-metrics.js";

export async function listFollowUps(businessId) {
  const result = await trackDatabaseQuery(pool.query(
    `SELECT
       f.*,
       e.subject AS enquiry_subject,
       c.name AS customer_name,
       u.name AS assigned_to_name,
       COALESCE(message_summary.message_count, 0) AS message_count,
       message_summary.latest_message_channel,
       message_summary.latest_message_status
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
     LEFT JOIN (
       SELECT
         m.business_id,
         m.follow_up_id,
         COUNT(*)::int AS message_count,
         (ARRAY_AGG(
           m.channel ORDER BY m.created_at DESC, m.id DESC
         ))[1] AS latest_message_channel,
         (ARRAY_AGG(
           m.status ORDER BY m.created_at DESC, m.id DESC
         ))[1] AS latest_message_status
       FROM follow_up_messages m
       WHERE m.business_id = $1
       GROUP BY m.business_id, m.follow_up_id
     ) message_summary
       ON message_summary.business_id = f.business_id
      AND message_summary.follow_up_id = f.id
     WHERE f.business_id = $1
     ORDER BY
       CASE WHEN f.status = 'pending' THEN 0 ELSE 1 END,
       f.due_at ASC,
       f.id ASC`,
    [businessId]
  ));

  return result.rows;
}
