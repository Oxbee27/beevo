import pool from "../config/database.js";

export async function requirePlatformAdmin(req, res, next) {
  try {
    const result = await pool.query(
      `
      SELECT user_id
      FROM platform_admins
      WHERE user_id = $1
        AND revoked_at IS NULL
      `,
      [req.user.id],
    );

    if (result.rowCount === 0) {
      return res.status(403).json({
        success: false,
        message: "You do not have permission to access Beevo platform administration.",
      });
    }

    req.user.platformAdmin = true;
    return next();
  } catch (error) {
    return next(error);
  }
}
