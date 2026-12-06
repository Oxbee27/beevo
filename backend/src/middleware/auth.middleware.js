import jwt from "jsonwebtoken";
import pool from "../config/database.js";
import { getAuthCookie } from "../utils/auth-cookie.js";
import { trackDatabaseQuery } from "../utils/performance-metrics.js";

export async function authenticateToken(req, res, next) {
  const authorization = req.headers.authorization;
  const bearerToken = authorization?.startsWith("Bearer ")
    ? authorization.slice(7)
    : null;
  const token = bearerToken || getAuthCookie(req);

  if (!token) {
    return res.status(401).json({
      success: false,
      message: "Please log in to continue.",
    });
  }

  try {
    const payload = jwt.verify(token, process.env.JWT_SECRET, {
      algorithms: ["HS256"],
    });

    if (
      typeof payload === "string" ||
      !payload.sub ||
      !payload.businessId ||
      !payload.role ||
      !Number.isInteger(payload.tokenVersion ?? 0) ||
      (payload.tokenVersion ?? 0) < 0
    ) {
      return res.status(401).json({
        success: false,
        message: "Your session is invalid or has expired. Please log in again.",
      });
    }

    const result = await trackDatabaseQuery(pool.query(
      `
      SELECT
        u.id,
        u.business_id,
        u.name,
        u.email,
        u.role,
        u.is_active,
        u.token_version,
        b.name AS business_name
      FROM users u
      JOIN businesses b
        ON b.id = u.business_id
      WHERE u.id = $1
        AND u.business_id = $2
      `,
      [payload.sub, payload.businessId]
    ));

    if (
      result.rowCount === 0 ||
      !result.rows[0].is_active
    ) {
      return res.status(401).json({
        success: false,
        message: "Your account is currently unavailable. Please contact your business owner.",
      });
    }

    const user = result.rows[0];

    if (
      Number(payload.tokenVersion ?? 0) !==
      Number(user.token_version)
    ) {
      return res.status(401).json({
        success: false,
        message: "Your session has expired. Please log in again.",
      });
    }

    req.user = {
      id: String(user.id),
      businessId: String(user.business_id),
      name: user.name,
      email: user.email,
      business_name: user.business_name,
      role: user.role,
    };
    req.authenticatedRole = user.role;

    return next();
  } catch (error) {
    if (
      error.name === "JsonWebTokenError" ||
      error.name === "TokenExpiredError" ||
      error.name === "NotBeforeError"
    ) {
      return res.status(401).json({
        success: false,
        message: "Your session is invalid or has expired. Please log in again.",
      });
    }

    return next(error);
  }
}
