import pool from "../config/database.js";
import { trackDatabaseQuery } from "../utils/performance-metrics.js";

export async function listCustomerDirectory(
  businessId,
  { page = 1, limit = 25, search = "" } = {}
) {
  const normalizedSearch = search.trim();
  const offset = (page - 1) * limit;
  const pattern = `%${normalizedSearch}%`;

  const searchCondition = normalizedSearch
    ? `AND (
         name ILIKE $2
         OR COALESCE(email, '') ILIKE $2
         OR COALESCE(phone, '') ILIKE $2
       )`
    : "";

  const pageValues = normalizedSearch
    ? [businessId, pattern, limit, offset]
    : [businessId, limit, offset];

  const limitPosition = normalizedSearch ? "$3" : "$2";
  const offsetPosition = normalizedSearch ? "$4" : "$3";

  const customersQuery = trackDatabaseQuery(pool.query(
    `SELECT
       id, business_id, name, email, phone, notes,
       created_at, updated_at
     FROM customers
     WHERE business_id = $1
     ${searchCondition}
     ORDER BY created_at DESC, id DESC
     LIMIT ${limitPosition}
     OFFSET ${offsetPosition}`,
    pageValues
  ));

  const totalCountQuery = trackDatabaseQuery(pool.query(
    `SELECT COUNT(*)::int AS count
     FROM customers
     WHERE business_id = $1`,
    [businessId]
  ));

  const matchingCountQuery = normalizedSearch
    ? trackDatabaseQuery(pool.query(
        `SELECT COUNT(*)::int AS count
         FROM customers
         WHERE business_id = $1
         ${searchCondition}`,
        [businessId, pattern]
      ))
    : totalCountQuery;

  const [customersResult, matchingCountResult, totalCountResult] =
    await Promise.all([
      customersQuery,
      matchingCountQuery,
      totalCountQuery,
    ]);

  const count = matchingCountResult.rows[0].count;
  const totalCount = totalCountResult.rows[0].count;

  return {
    customers: customersResult.rows,
    count,
    totalCount,
    page,
    limit,
    totalPages: Math.max(1, Math.ceil(count / limit)),
  };
}
