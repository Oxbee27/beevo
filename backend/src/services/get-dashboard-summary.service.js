import pool from "../config/database.js";
import { trackDatabaseQuery } from "../utils/performance-metrics.js";

export async function getDashboardSummary(businessId) {
  const result = await trackDatabaseQuery(pool.query(
    `WITH customer_summary AS (
       SELECT COUNT(*)::int AS total_customers
       FROM customers
       WHERE business_id = $1
     ),
     enquiry_summary AS (
       SELECT
         COUNT(*)::int AS total_enquiries,
         COUNT(*) FILTER (WHERE status = 'new')::int AS new_enquiries,
         COUNT(*) FILTER (WHERE status = 'contacted')::int AS contacted_enquiries,
         COUNT(*) FILTER (WHERE status = 'qualified')::int AS qualified_enquiries,
         COUNT(*) FILTER (WHERE status = 'converted')::int AS converted_enquiries,
         COUNT(*) FILTER (WHERE status = 'lost')::int AS lost_enquiries,
         COALESCE(
           SUM(estimated_value) FILTER (WHERE status = 'converted'),
           0
         ) AS converted_estimated_value
       FROM enquiries
       WHERE business_id = $1
     ),
     follow_up_summary AS (
       SELECT
         COUNT(*) FILTER (WHERE status = 'pending')::int AS pending_follow_ups,
         COUNT(*) FILTER (
           WHERE status = 'pending' AND due_at < CURRENT_TIMESTAMP
         )::int AS overdue_follow_ups
       FROM follow_ups
       WHERE business_id = $1
     )
     SELECT
       customer_summary.total_customers,
       enquiry_summary.total_enquiries,
       enquiry_summary.new_enquiries,
       enquiry_summary.contacted_enquiries,
       enquiry_summary.qualified_enquiries,
       enquiry_summary.converted_enquiries,
       enquiry_summary.lost_enquiries,
       follow_up_summary.pending_follow_ups,
       follow_up_summary.overdue_follow_ups,
       enquiry_summary.converted_estimated_value
     FROM customer_summary
     CROSS JOIN enquiry_summary
     CROSS JOIN follow_up_summary`,
    [businessId]
  ));

  const summary = result.rows[0];

  return {
    totalCustomers: summary.total_customers,
    totalEnquiries: summary.total_enquiries,
    enquiriesByStatus: {
      new: summary.new_enquiries,
      contacted: summary.contacted_enquiries,
      qualified: summary.qualified_enquiries,
      converted: summary.converted_enquiries,
      lost: summary.lost_enquiries,
    },
    pendingFollowUps: summary.pending_follow_ups,
    overdueFollowUps: summary.overdue_follow_ups,
    convertedEstimatedValue: summary.converted_estimated_value,
  };
}
