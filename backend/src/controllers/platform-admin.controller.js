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
